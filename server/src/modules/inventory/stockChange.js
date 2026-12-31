import { Prisma } from '@prisma/client';
import { AppError } from '../../utils/AppError.js';
import { auditSafely } from '../../utils/audit.js';

// The only file that writes inventory_balances and stock_movements. Every stock change goes
// through applyStockChange(), so the balance and its history always change together.
//
// Lock order for the whole application. A transaction may skip steps, but never go back:
//   1. users  2. order  3. warehouses  4. variants  5. balances  6. then write
//
// This relies on PostgreSQL's default isolation level (READ COMMITTED): a query that starts
// after a lock was granted sees everything the previous holder saved.

// A stock entry is a ledger entry that changes on hand or damaged. RESERVE and RELEASE do
// not. stockVersion is the id of the newest stock entry of a variant in a warehouse, or 0.
const STOCK_ENTRY = { OR: [{ onHandDelta: { not: 0 } }, { damagedDelta: { not: 0 } }] };
export const isStockEntrySql = Prisma.sql`(m.on_hand_delta <> 0 OR m.damaged_delta <> 0)`;

const NOT_ENOUGH = {
  ADJUSTMENT: 'The count is too low: more units than that are reserved for orders or damaged',
  WRITE_OFF: 'There are not that many damaged units',
};

const stockChanged = () =>
  new AppError(409, 'STOCK_CHANGED', 'The stock has changed in the meantime. Check the current stock and try again.');
const notEnough = (type) =>
  new AppError(409, 'INSUFFICIENT_STOCK', NOT_ENOUGH[type] ?? 'There is not enough available stock');

const availableOf = ({ onHand, reserved, damaged }) => onHand - reserved - damaged;

function addDeltas(balance, { onHandDelta = 0, reservedDelta = 0, damagedDelta = 0 }) {
  return {
    ...balance,
    onHand: balance.onHand + onHandDelta,
    reserved: balance.reserved + reservedDelta,
    damaged: balance.damaged + damagedDelta,
  };
}

// FOR SHARE: many stock changes can run at once, but the warehouse cannot be deactivated or
// deleted until they are finished.
async function lockWarehouses(tx, ids, mustBeActive) {
  const rows = await tx.$queryRaw`
    SELECT id, is_active AS "isActive" FROM warehouses WHERE id = ANY(${ids}) ORDER BY id FOR SHARE`;
  if (rows.length < ids.length) throw new AppError(404, 'WAREHOUSE_NOT_FOUND', 'Warehouse not found');
  if (mustBeActive && rows.some((row) => !row.isActive)) {
    throw new AppError(409, 'WAREHOUSE_INACTIVE', 'This warehouse is not active');
  }
}

// KEY SHARE: the variants cannot be deleted, but can still be edited. New balances and ledger
// entries need this lock anyway; taking it before the balances keeps the lock order.
async function lockVariants(tx, ids) {
  const rows = await tx.$queryRaw`
    SELECT id FROM product_variants WHERE id = ANY(${ids}) ORDER BY id FOR KEY SHARE`;
  if (rows.length < ids.length) throw new AppError(404, 'VARIANT_NOT_FOUND', 'Variant not found');
}

// Returns the locked balances in lock order, each with its line. Missing balances are created
// with 0 units, because only a row can be locked. If two requests create the same one, the
// second waits and then finds it. isNew: this transaction created the row.
async function lockBalances(tx, lines) {
  const warehouseIds = lines.map((line) => line.warehouseId);
  const variantIds = lines.map((line) => line.variantId);
  const created = await tx.$queryRaw`
    INSERT INTO inventory_balances (warehouse_id, variant_id, updated_at)
    SELECT l.warehouse_id, l.variant_id, now()
    FROM unnest(${warehouseIds}::int[], ${variantIds}::int[]) AS l(warehouse_id, variant_id)
    WHERE NOT EXISTS (
      SELECT 1 FROM inventory_balances b WHERE b.warehouse_id = l.warehouse_id AND b.variant_id = l.variant_id)
    ORDER BY l.warehouse_id, l.variant_id
    ON CONFLICT DO NOTHING
    RETURNING id`;
  const balances = await tx.$queryRaw`
    SELECT b.id, b.warehouse_id AS "warehouseId", b.variant_id AS "variantId",
           b.on_hand AS "onHand", b.reserved, b.damaged
    FROM inventory_balances b
    JOIN unnest(${warehouseIds}::int[], ${variantIds}::int[]) AS l(warehouse_id, variant_id)
      ON b.warehouse_id = l.warehouse_id AND b.variant_id = l.variant_id
    ORDER BY b.warehouse_id, b.variant_id
    FOR UPDATE OF b`;
  return balances.map((balance) => ({
    balance,
    isNew: created.some(({ id }) => id === balance.id),
    line: lines.find((l) => l.warehouseId === balance.warehouseId && l.variantId === balance.variantId),
  }));
}

// Reliable only while the balance is locked. Ledger ids are given out when a row is inserted,
// not when it is committed, but the lock makes changes to one balance take turns, so for one
// variant and warehouse a later change always has a higher id.
async function readVersion(tx, { warehouseId, variantId }) {
  const { _max } = await tx.stockMovement.aggregate({
    where: { warehouseId, variantId, ...STOCK_ENTRY }, _max: { id: true },
  });
  return _max.id ?? 0;
}

// The request was made for an older version, so it must not be applied now. Finds out why:
// - the same request was already applied (a double click, or a retry after a lost answer):
//   returns its ledger entry
// - somebody else changed the stock first: throws STOCK_CHANGED
// If the request was applied at expectedVersion, its entry is the first stock entry after it.
async function findAppliedEntry(tx, { balance, movement, line, deltasFor, expectedVersion }) {
  const entries = { warehouseId: balance.warehouseId, variantId: balance.variantId, ...STOCK_ENTRY };
  // Version 0 has no entry. Any other version must be a real one of this variant and warehouse.
  if (expectedVersion !== 0 && !(await tx.stockMovement.findFirst({ where: { ...entries, id: expectedVersion } }))) {
    throw stockChanged();
  }
  const later = { ...entries, id: { gt: expectedVersion } };
  const next = await tx.stockMovement.findFirst({ where: later, orderBy: { id: 'asc' } });
  if (!next) throw stockChanged();

  // Undo the later entries to get the stock that the request was made for.
  const { _sum } = await tx.stockMovement.aggregate({ where: later, _sum: { onHandDelta: true, damagedDelta: true } });
  const stockThen = addDeltas(balance, { onHandDelta: -_sum.onHandDelta, damagedDelta: -_sum.damagedDelta });
  const { onHandDelta = 0, damagedDelta = 0 } = deltasFor(line, stockThen);
  const isSameRequest =
    next.createdById === movement.createdById && next.type === movement.type && next.reason === movement.reason &&
    next.onHandDelta === onHandDelta && next.damagedDelta === damagedDelta;
  if (!isSameRequest) throw stockChanged();
  return next;
}

async function writeChange(tx, balance, deltas, movement) {
  const after = addDeltas(balance, deltas);
  if (after.reserved < 0) {
    throw new AppError(409, 'RESERVATION_INCONSISTENT', 'Fewer units are reserved than this order should release');
  }
  if (after.onHand < 0 || after.damaged < 0 || availableOf(after) < 0) throw notEnough(movement.type);

  const { onHandDelta = 0, reservedDelta = 0, damagedDelta = 0 } = deltas;
  // The condition repeats the check above on the real row, as a second line of defence.
  const updated = await tx.$executeRaw`
    UPDATE inventory_balances
    SET on_hand = on_hand + ${onHandDelta}, reserved = reserved + ${reservedDelta},
        damaged = damaged + ${damagedDelta}, updated_at = now()
    WHERE id = ${balance.id}
      AND on_hand + ${onHandDelta} - (reserved + ${reservedDelta}) - (damaged + ${damagedDelta}) >= 0`;
  if (updated !== 1) throw notEnough(movement.type);

  const entry = await tx.stockMovement.create({
    data: {
      ...movement, warehouseId: balance.warehouseId, variantId: balance.variantId,
      onHandDelta, reservedDelta, damagedDelta,
    },
  });
  return { after, entry };
}

// Changes the stock of one or more lines, all or nothing. If it throws, the caller must let
// the whole transaction fail.
//
// lines: [{ warehouseId, variantId, ... }], each variant and warehouse at most once
// deltasFor(line, balance): returns { onHandDelta, reservedDelta, damagedDelta }; it gets the
//   locked balance, so it can calculate with numbers that nobody else can change
// movement: { type, reason, createdById, orderId } for the ledger
// expectedVersion: the stockVersion the person saw; only for a single line
//
// Returns one result per line: { stock, movementId, changed, alreadyApplied }. Without
// expectedVersion, stock.stockVersion is only set if this change created a new version.
// stock.id is null if there is still no balance (a first count of 0 units).
//
// Call it once per transaction, with all lines: a second call would take warehouse locks
// after balance locks, which breaks the lock order.
export async function applyStockChange(tx, { lines, deltasFor, movement, expectedVersion, mustBeActive = true }) {
  const uniqueIds = (field) => [...new Set(lines.map((line) => line[field]))];
  await lockWarehouses(tx, uniqueIds('warehouseId'), mustBeActive);
  await lockVariants(tx, uniqueIds('variantId'));

  const results = [];
  for (const { balance, line, isNew } of await lockBalances(tx, lines)) {
    // Only needed to compare with what a person saw, not for orders.
    const version = expectedVersion === undefined ? undefined : await readVersion(tx, balance);
    const result = (stock, stockVersion, rest) => results.push({
      stock: { ...stock, available: availableOf(stock), stockVersion },
      movementId: null, changed: false, alreadyApplied: false, ...rest,
    });
    // Without a change no empty balance may stay behind: it would count as "in use" and keep
    // the product and the warehouse from being deleted. Nobody else has seen the new row, and
    // a request that waits for it creates its own afterwards.
    const unchanged = async (rest) => {
      if (isNew) await tx.inventoryBalance.delete({ where: { id: balance.id } });
      result({ ...balance, id: isNew ? null : balance.id }, version, rest);
    };

    if (expectedVersion !== version) {
      const applied = await findAppliedEntry(tx, { balance, movement, line, deltasFor, expectedVersion });
      await unchanged({ movementId: applied.id, alreadyApplied: true });
      continue;
    }
    const deltas = deltasFor(line, balance);
    if (Object.values(deltas).every((delta) => delta === 0)) {
      await unchanged();
      continue;
    }
    const { after, entry } = await writeChange(tx, balance, deltas, movement);
    const isStockEntry = entry.onHandDelta !== 0 || entry.damagedDelta !== 0;
    result(after, isStockEntry ? entry.id : version, { movementId: entry.id, changed: true });
  }
  return results;
}

// The low-stock level is a setting, not stock: it has no ledger entry but an audit entry.
export async function setReorderThreshold(tx, actorId, id, reorderThreshold) {
  const [before] = await tx.$queryRaw`
    SELECT reorder_threshold AS "reorderThreshold" FROM inventory_balances WHERE id = ${id} FOR UPDATE`;
  if (!before) throw new AppError(404, 'INVENTORY_NOT_FOUND', 'Stock entry not found');
  if (before.reorderThreshold === reorderThreshold) return { id, reorderThreshold };

  await tx.inventoryBalance.update({ where: { id }, data: { reorderThreshold } });
  await auditSafely(tx, ['reorderThreshold'], {
    userId: actorId, action: 'REORDER_THRESHOLD_CHANGED', entityType: 'InventoryBalance', entityId: id,
    before, after: { reorderThreshold },
  });
  return { id, reorderThreshold };
}
