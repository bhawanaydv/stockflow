import { Prisma } from '@prisma/client';
import { prisma } from '../../config/database.js';
import { containsText } from '../../utils/search.js';
import { warehouseScope } from '../../utils/warehouseScope.js';
import { isStockEntrySql } from './stockChange.js';

const MAX_MISMATCHES = 100;

// Stock and stockVersion are read by one query on purpose. With two, a change in between
// could pair old numbers with a new version, and a change based on old numbers would pass.
export async function listInventory(user, { page, pageSize, search, warehouseId, variantId, lowStock }) {
  const scope = warehouseScope(user);
  const conditions = [Prisma.sql`TRUE`];
  if (scope.warehouseId) conditions.push(Prisma.sql`b.warehouse_id = ${scope.warehouseId}`);
  if (warehouseId) conditions.push(Prisma.sql`b.warehouse_id = ${warehouseId}`);
  if (variantId) conditions.push(Prisma.sql`b.variant_id = ${variantId}`);
  if (search) {
    const pattern = `%${containsText(search).contains}%`;
    conditions.push(Prisma.sql`(p.name ILIKE ${pattern} OR v.sku ILIKE ${pattern})`);
  }
  if (lowStock !== undefined) {
    conditions.push(Prisma.sql`(b.on_hand - b.reserved - b.damaged < b.reorder_threshold) = ${lowStock}`);
  }
  const from = Prisma.sql`
    FROM inventory_balances b
    JOIN product_variants v ON v.id = b.variant_id
    JOIN products p ON p.id = v.product_id
    JOIN warehouses w ON w.id = b.warehouse_id
    WHERE ${Prisma.join(conditions, ' AND ')}`;

  const [inventory, [{ total }]] = await prisma.$transaction([
    prisma.$queryRaw`
      SELECT b.id, b.on_hand AS "onHand", b.reserved, b.damaged,
             b.on_hand - b.reserved - b.damaged AS available,
             b.reorder_threshold AS "reorderThreshold",
             b.on_hand - b.reserved - b.damaged < b.reorder_threshold AS "isLowStock",
             COALESCE((
               SELECT max(m.id) FROM stock_movements m
               WHERE m.variant_id = b.variant_id AND m.warehouse_id = b.warehouse_id AND ${isStockEntrySql}
             ), 0) AS "stockVersion",
             json_build_object('id', v.id, 'sku', v.sku, 'name', v.name, 'isActive', v.is_active) AS variant,
             json_build_object('id', p.id, 'name', p.name) AS product,
             json_build_object('id', w.id, 'code', w.code, 'name', w.name) AS warehouse
      ${from}
      ORDER BY p.name, v.sku, w.code
      LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`,
    prisma.$queryRaw`SELECT count(*)::int AS total ${from}`,
  ]);
  return { inventory, page, pageSize, total };
}

const movementFields = {
  id: true, type: true, onHandDelta: true, reservedDelta: true, damagedDelta: true, reason: true, createdAt: true,
  goodsReceiptId: true, orderId: true, transferId: true, returnId: true,
  variant: { select: { id: true, sku: true, name: true, product: { select: { id: true, name: true } } } },
  warehouse: { select: { id: true, code: true, name: true } },
  createdBy: { select: { id: true, name: true } },
};

export async function listMovements(user, { page, pageSize, warehouseId, variantId, type, from, to }) {
  const filters = { warehouseId, variantId, type, createdAt: { gte: from, lt: to } };
  const where = { AND: [filters, warehouseScope(user)] };
  const [movements, total] = await prisma.$transaction([
    prisma.stockMovement.findMany({
      where, select: movementFields, orderBy: { id: 'desc' }, skip: (page - 1) * pageSize, take: pageSize,
    }),
    prisma.stockMovement.count({ where }),
  ]);
  return { movements, page, pageSize, total };
}

// Balances that differ from the sum of their history, or whose reserved units differ from the
// active reservations. Always empty unless something wrote to these tables directly.
export function findMismatches() {
  return prisma.$queryRaw`
    WITH ledger AS (
      SELECT variant_id, warehouse_id, sum(on_hand_delta)::int AS on_hand,
             sum(reserved_delta)::int AS reserved, sum(damaged_delta)::int AS damaged
      FROM stock_movements GROUP BY variant_id, warehouse_id
    ), active AS (
      SELECT i.variant_id, r.warehouse_id, sum(r.quantity)::int AS quantity
      FROM stock_reservations r JOIN order_items i ON i.id = r.order_item_id
      WHERE r.status = 'ACTIVE' GROUP BY i.variant_id, r.warehouse_id
    )
    SELECT variant_id AS "variantId", warehouse_id AS "warehouseId",
           json_build_object('onHand', COALESCE(b.on_hand, 0), 'reserved', COALESCE(b.reserved, 0),
                             'damaged', COALESCE(b.damaged, 0)) AS balance,
           json_build_object('onHand', COALESCE(l.on_hand, 0), 'reserved', COALESCE(l.reserved, 0),
                             'damaged', COALESCE(l.damaged, 0)) AS ledger,
           COALESCE(a.quantity, 0) AS "activeReservations"
    FROM inventory_balances b
    FULL JOIN ledger l USING (variant_id, warehouse_id)
    FULL JOIN active a USING (variant_id, warehouse_id)
    WHERE (COALESCE(b.on_hand, 0), COALESCE(b.reserved, 0), COALESCE(b.damaged, 0))
          <> (COALESCE(l.on_hand, 0), COALESCE(l.reserved, 0), COALESCE(l.damaged, 0))
       OR COALESCE(b.reserved, 0) <> COALESCE(a.quantity, 0)
    ORDER BY warehouse_id, variant_id
    LIMIT ${MAX_MISMATCHES}`;
}
