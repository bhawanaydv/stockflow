import { prisma } from '../../config/database.js';
import { AppError } from '../../utils/AppError.js';
import { auditSafely, findChanges } from '../../utils/audit.js';

const UNIQUE_VIOLATION = 'P2002';
const warehouseFields = {
  id: true, code: true, name: true, addressLine: true, city: true, state: true, pincode: true,
  isActive: true, createdAt: true,
};

const OPEN_PURCHASE_ORDER = ['DRAFT', 'ORDERED', 'PARTIALLY_RECEIVED'];
const OPEN_TRANSFER = ['DRAFT', 'IN_TRANSIT'];
const OPEN_ORDER = ['PENDING_PAYMENT', 'CONFIRMED', 'PICKING', 'PACKED', 'DISPATCHED'];
const OPEN_RETURN = ['REQUESTED', 'APPROVED', 'RECEIVED', 'INSPECTED'];

// Everything that can refer to a warehouse, with the words used in the error message.
const REFERENCES = {
  staff: 'staff accounts',
  inventoryBalances: 'stock',
  stockMovements: 'stock history',
  transfersOut: 'transfers',
  transfersIn: 'transfers',
  purchaseOrders: 'purchase orders',
  orders: 'customer orders',
  reservations: 'reservations',
};

// Names and addresses are typed by people, so only the names of changed fields are logged.
const auditWarehouse = (tx, userId, action, entityId, data) =>
  auditSafely(tx, ['isActive'], { userId, action, entityType: 'Warehouse', entityId, ...data });

// FOR UPDATE waits for running stock changes and staff assignments, which hold FOR SHARE on
// the warehouse, and makes new ones wait. This is the only lock taken here. Never lock user
// rows after it: a staff assignment locks the user first and would wait for us forever.
async function lockWarehouse(tx, id) {
  await tx.$queryRaw`SELECT id FROM warehouses WHERE id = ${id} FOR UPDATE`;
  // A separate query, so it sees everything that was saved while we waited for the lock.
  const warehouse = await tx.warehouse.findUnique({ where: { id }, select: warehouseFields });
  if (!warehouse) throw new AppError(404, 'WAREHOUSE_NOT_FOUND', 'Warehouse not found');
  return warehouse;
}

const inUse = (reasons, advice) =>
  new AppError(409, 'WAREHOUSE_IN_USE', `This warehouse still has ${reasons.join(', ')}. ${advice}`);

// Call only while holding the lock on the warehouse.
async function checkCanBeDeactivated(tx, warehouseId) {
  const checks = {
    stock: tx.inventoryBalance.count({ where: { warehouseId, onHand: { gt: 0 } } }),
    'active staff': tx.user.count({ where: { warehouseId, isActive: true } }),
    'open purchase orders': tx.purchaseOrder.count({ where: { warehouseId, status: { in: OPEN_PURCHASE_ORDER } } }),
    'open transfers': tx.stockTransfer.count({
      where: {
        status: { in: OPEN_TRANSFER },
        OR: [{ sourceWarehouseId: warehouseId }, { destinationWarehouseId: warehouseId }],
      },
    }),
    'open customer orders': tx.order.count({ where: { warehouseId, status: { in: OPEN_ORDER } } }),
    'open returns': tx.return.count({ where: { order: { warehouseId }, status: { in: OPEN_RETURN } } }),
  };
  const reasons = [];
  for (const [words, count] of Object.entries(checks)) {
    if ((await count) > 0) reasons.push(words);
  }
  if (reasons.length > 0) throw inUse(reasons, 'Finish or move them first.');
}

export function listWarehouses() {
  return prisma.warehouse.findMany({ select: warehouseFields, orderBy: { code: 'asc' } });
}

export async function createWarehouse(actorId, input) {
  return prisma.$transaction(async (tx) => {
    let warehouse;
    try {
      warehouse = await tx.warehouse.create({ data: input, select: warehouseFields });
    } catch (err) {
      if (err.code === UNIQUE_VIOLATION) {
        throw new AppError(409, 'WAREHOUSE_TAKEN', 'A warehouse with this code already exists');
      }
      throw err;
    }
    await auditWarehouse(tx, actorId, 'WAREHOUSE_CREATED', warehouse.id, { after: warehouse });
    return warehouse;
  });
}

export async function updateWarehouse(actorId, id, input) {
  return prisma.$transaction(async (tx) => {
    const before = await lockWarehouse(tx, id);
    const changes = findChanges(before, input);
    if (!changes) return before;
    if (changes.after.isActive === false) await checkCanBeDeactivated(tx, id);

    const warehouse = await tx.warehouse.update({ where: { id }, data: changes.after, select: warehouseFields });
    await auditWarehouse(tx, actorId, 'WAREHOUSE_UPDATED', id, changes);
    return warehouse;
  });
}

// Only for a warehouse that was created by mistake and never used.
export async function deleteWarehouse(actorId, id) {
  await prisma.$transaction(async (tx) => {
    const warehouse = await lockWarehouse(tx, id);
    const { _count } = await tx.warehouse.findUnique({
      where: { id },
      select: { _count: { select: Object.fromEntries(Object.keys(REFERENCES).map((name) => [name, true])) } },
    });
    const reasons = Object.entries(REFERENCES).filter(([relation]) => _count[relation] > 0).map(([, words]) => words);
    if (reasons.length > 0) throw inUse([...new Set(reasons)], 'It cannot be deleted. Deactivate it instead.');

    await tx.warehouse.delete({ where: { id } });
    await auditWarehouse(tx, actorId, 'WAREHOUSE_DELETED', id, { before: warehouse });
  });
}
