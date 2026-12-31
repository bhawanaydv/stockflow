import { AppError } from '../../utils/AppError.js';
import { applyStockChange } from './stockChange.js';

// Reserving and releasing stock for a customer order. There is no endpoint for this: checkout
// and cancellation (Phase 8) call it inside their own transaction. If it throws, that whole
// transaction must fail.

const inconsistent = () =>
  new AppError(409, 'RESERVATION_INCONSISTENT', 'The stock reservations of this order do not match its items');

// Makes everything that happens to one order take turns. Comes before the stock locks; see
// the lock order in stockChange.js.
async function lockOrder(tx, id) {
  const [order] = await tx.$queryRaw`
    SELECT id, status, warehouse_id AS "warehouseId" FROM orders WHERE id = ${id} FOR NO KEY UPDATE`;
  if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found');
  return order;
}

// Reserves every item of an order that waits for payment, or none.
// Returns { alreadyReserved: true } only if every single item already has a correct
// reservation. Anything in between cannot come from this code, so it is reported and not
// quietly repaired: releaseOrder() clears it, and then the order can be reserved again.
export async function reserveOrder(tx, orderId, { actorId = null, expiresAt = null } = {}) {
  const order = await lockOrder(tx, orderId);
  if (order.status !== 'PENDING_PAYMENT') {
    throw new AppError(409, 'ORDER_NOT_RESERVABLE', 'Only an order that waits for payment can reserve stock');
  }
  const items = await tx.orderItem.findMany({ where: { orderId }, include: { reservations: true } });
  if (items.length === 0) throw inconsistent();

  const isReserved = (item) => item.reservations.some((r) =>
    r.status === 'ACTIVE' && r.quantity === item.quantity && r.warehouseId === order.warehouseId);
  const isFulfilled = (item) => item.reservations.some((r) => r.status === 'FULFILLED');
  const isUntouched = (item) => item.reservations.every((r) => r.status === 'RELEASED');

  if (items.every((item) => isReserved(item) && !isFulfilled(item))) return { alreadyReserved: true };
  if (!items.every(isUntouched)) throw inconsistent();

  await applyStockChange(tx, {
    lines: items.map(({ variantId, quantity }) => ({ warehouseId: order.warehouseId, variantId, quantity })),
    deltasFor: ({ quantity }) => ({ reservedDelta: quantity }),
    movement: { type: 'RESERVE', orderId, createdById: actorId },
  });
  await tx.stockReservation.createMany({
    data: items.map(({ id, quantity }) => ({
      orderItemId: id, warehouseId: order.warehouseId, quantity, expiresAt,
    })),
  });
  return { alreadyReserved: false };
}

// Gives back whatever is still reserved for an order. Safe to call twice: the second call
// finds no ACTIVE reservation. Uses the quantity and warehouse of the reservation, because
// that is what was taken from the stock. Works in an inactive warehouse too.
export async function releaseOrder(tx, orderId, { actorId = null } = {}) {
  await lockOrder(tx, orderId);
  const active = await tx.stockReservation.findMany({
    where: { status: 'ACTIVE', orderItem: { orderId } },
    select: { id: true, quantity: true, warehouseId: true, orderItem: { select: { variantId: true } } },
  });
  if (active.length === 0) return { released: 0 };

  await applyStockChange(tx, {
    lines: active.map(({ quantity, warehouseId, orderItem }) => ({ quantity, warehouseId, variantId: orderItem.variantId })),
    deltasFor: ({ quantity }) => ({ reservedDelta: -quantity }),
    movement: { type: 'RELEASE', orderId, createdById: actorId },
    mustBeActive: false,
  });
  const { count } = await tx.stockReservation.updateMany({
    where: { id: { in: active.map(({ id }) => id) }, status: 'ACTIVE' }, data: { status: 'RELEASED', expiresAt: null },
  });
  if (count !== active.length) throw inconsistent();
  return { released: count };
}
