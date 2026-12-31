import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { createInventoryApp } from '../support/inventory.js';

let api;
beforeAll(async () => { api = await createInventoryApp(inject('testDatabase')); });
afterAll(() => api?.stop());
afterEach(() => api.expectLedgerToMatch());

const reservedOf = async (variantId) => (await api.stockOf(variantId))[1];
const lockOrder = (order) => `SELECT id FROM orders WHERE id = ${order.id} FOR UPDATE`;
const failsWith = (promise, code) => expect(promise).rejects.toMatchObject({ code });

// An order for 3 variants with 10 units each: 1, 2 and 3 units.
async function createOrderOfThree() {
  const variantIds = [];
  for (let i = 0; i < 3; i += 1) variantIds.push((await api.createStock(10)).variantId);
  const order = await api.createOrder(variantIds.map((id, i) => [id, i + 1]));
  return { order, variantIds, reserved: () => Promise.all(variantIds.map(reservedOf)) };
}

describe('reserve', () => {
  it('reserves every item and records it', async () => {
    const { order, variantIds, reserved } = await createOrderOfThree();
    expect(await api.reserve(order)).toEqual({ alreadyReserved: false });
    expect(await reserved()).toEqual([1, 2, 3]);
    expect((await api.reservationsOf(order)).map((r) => [r.status, r.quantity, r.warehouseId]))
      .toEqual([1, 2, 3].map((quantity) => ['ACTIVE', quantity, api.warehouse.id]));
    expect((await api.entriesOf(variantIds[2])).at(-1)).toMatchObject({ type: 'RESERVE', reservedDelta: 3, orderId: order.id, createdById: null });
  });

  it('reserves nothing if one item is short', async () => {
    const { order, reserved } = await createOrderOfThree();
    await api.prisma.orderItem.update({ where: { id: order.items[1].id }, data: { quantity: 11 } });
    await failsWith(api.reserve(order), 'INSUFFICIENT_STOCK');
    expect(await reserved()).toEqual([0, 0, 0]);
    expect(await api.reservationsOf(order)).toEqual([]);
  });

  it('a second time changes nothing', async () => {
    const { order, reserved } = await createOrderOfThree();
    await api.reserve(order);
    expect(await api.reserve(order)).toEqual({ alreadyReserved: true });
    expect(await reserved()).toEqual([1, 2, 3]);
    expect(await api.reservationsOf(order)).toHaveLength(3);
  });

  it('is only for orders that wait for payment, in an active warehouse', async () => {
    const { variantId } = await api.createStock(10);
    await failsWith(api.reserve(await api.createOrder([[variantId, 1]], { status: 'CANCELLED' })), 'ORDER_NOT_RESERVABLE');
    await failsWith(api.reserve({ id: 99999 }), 'ORDER_NOT_FOUND');
    const closed = await api.createWarehouse('SHUT', { isActive: false });
    await failsWith(api.reserve(await api.createOrder([[variantId, 1]], { warehouseId: closed.id })), 'WAREHOUSE_INACTIVE');
  });
});

// Each changes the reservations of a fully reserved order behind the back of the code.
const update = (id, data) => api.prisma.stockReservation.update({ where: { id }, data });
const brokenStates = {
  'only 1 of 3 items is reserved': ([, second, third]) =>
    api.prisma.stockReservation.deleteMany({ where: { id: { in: [second.id, third.id] } } }),
  '2 items are reserved and 1 was released': ([first]) => update(first.id, { status: 'RELEASED' }),
  'a quantity is too low': ([, second]) => update(second.id, { quantity: 1 }),
  'a quantity is too high': ([first]) => update(first.id, { quantity: 9 }),
  'an item is reserved in another warehouse': ([first]) => update(first.id, { warehouseId: api.otherWarehouse.id }),
  'an item is already fulfilled': ([first]) => update(first.id, { status: 'FULFILLED' }),
  'an item is fulfilled and reserved again': ([first]) => api.prisma.stockReservation.create({
    data: { orderItemId: first.orderItemId, warehouseId: first.warehouseId, quantity: first.quantity, status: 'FULFILLED' },
  }),
};

describe('partial and inconsistent reservations', () => {
  it.each(Object.entries(brokenStates))('%s: refused, nothing changes', async (_, breakIt) => {
    const { order, reserved } = await createOrderOfThree();
    await api.reserve(order);
    await breakIt(await api.reservationsOf(order));
    const before = await api.reservationsOf(order);
    await failsWith(api.reserve(order), 'RESERVATION_INCONSISTENT');
    expect(await api.reservationsOf(order)).toEqual(before);
    expect(await reserved()).toEqual([1, 2, 3]);
  });

  it('an order without items is refused', async () => {
    await failsWith(api.reserve(await api.createOrder([])), 'RESERVATION_INCONSISTENT');
  });

  it('a partly reserved order can be released and reserved again', async () => {
    const { order, variantIds, reserved } = await createOrderOfThree();
    await api.reserve(order);
    // Take away item 1 completely: reservation, balance and ledger.
    const [first] = await api.reservationsOf(order);
    await update(first.id, { status: 'RELEASED' });
    await api.changeStock({
      lines: [{ warehouseId: api.warehouse.id, variantId: variantIds[0] }],
      deltasFor: () => ({ reservedDelta: -1 }), movement: { type: 'RELEASE', orderId: order.id },
    });
    await failsWith(api.reserve(order), 'RESERVATION_INCONSISTENT');
    expect(await api.release(order)).toEqual({ released: 2 });
    expect(await reserved()).toEqual([0, 0, 0]);
    expect(await api.reserve(order)).toEqual({ alreadyReserved: false });
    expect(await reserved()).toEqual([1, 2, 3]);
    expect((await api.send('get', '/inventory/mismatches')).body.data.mismatches
      .filter((m) => variantIds.includes(m.variantId))).toEqual([]);
  });
});

describe('release', () => {
  it('gives everything back, once', async () => {
    const { order, variantIds, reserved } = await createOrderOfThree();
    await api.reserve(order);
    expect(await api.release(order)).toEqual({ released: 3 });
    expect(await reserved()).toEqual([0, 0, 0]);
    expect((await api.reservationsOf(order)).map((r) => r.status)).toEqual(['RELEASED', 'RELEASED', 'RELEASED']);
    const entries = await api.entriesOf(variantIds[0]);
    expect(await api.release(order)).toEqual({ released: 0 });
    expect(await api.entriesOf(variantIds[0])).toEqual(entries);
  });

  it('uses the quantity of the reservation, not of the order item', async () => {
    const { order, reserved } = await createOrderOfThree();
    await api.reserve(order);
    await api.prisma.orderItem.update({ where: { id: order.items[2].id }, data: { quantity: 1 } });
    await api.release(order);
    expect(await reserved()).toEqual([0, 0, 0]);
  });

  it('does not touch fulfilled reservations', async () => {
    const { order, reserved } = await createOrderOfThree();
    await api.reserve(order);
    const [first] = await api.reservationsOf(order);
    await update(first.id, { status: 'FULFILLED' });
    expect(await api.release(order)).toEqual({ released: 2 });
    expect(await reserved()).toEqual([1, 0, 0]);
    expect((await api.reservationsOf(order))[0].status).toBe('FULFILLED');
  });

  it('refuses to release more than is reserved, and changes nothing', async () => {
    const { order, reserved } = await createOrderOfThree();
    await api.reserve(order);
    const [first] = await api.reservationsOf(order);
    await update(first.id, { quantity: 9 });
    await failsWith(api.release(order), 'RESERVATION_INCONSISTENT');
    expect(await reserved()).toEqual([1, 2, 3]);
    expect((await api.reservationsOf(order)).every((r) => r.status === 'ACTIVE')).toBe(true);
  });

  it('works in an inactive warehouse, so reserved stock cannot get stuck', async () => {
    const { variantId } = await api.createStock(5, { warehouseId: api.otherWarehouse.id });
    const order = await api.createOrder([[variantId, 2]], { warehouseId: api.otherWarehouse.id });
    await api.reserve(order);
    const setActive = (isActive) => api.prisma.warehouse.update({ where: { id: api.otherWarehouse.id }, data: { isActive } });
    await setActive(false);
    try {
      expect(await api.release(order)).toEqual({ released: 1 });
    } finally {
      await setActive(true);
    }
  });
});

describe('if the reservation rows cannot be saved', () => {
  it('reserve gives the stock back', async () => {
    const { order, variantIds, reserved } = await createOrderOfThree();
    await api.whileRefusing('BEFORE INSERT ON stock_reservations', () => expect(api.reserve(order)).rejects.toThrow());
    expect(await reserved()).toEqual([0, 0, 0]);
    expect(await api.reservationsOf(order)).toEqual([]);
    for (const variantId of variantIds) expect(await api.entriesOf(variantId)).toHaveLength(1); // only the opening stock
    expect(await api.reserve(order)).toEqual({ alreadyReserved: false });
  });

  it('release keeps the stock reserved', async () => {
    const { order, variantIds, reserved } = await createOrderOfThree();
    await api.reserve(order);
    await api.whileRefusing('BEFORE UPDATE ON stock_reservations', () => expect(api.release(order)).rejects.toThrow());
    expect(await reserved()).toEqual([1, 2, 3]);
    expect((await api.reservationsOf(order)).map((r) => r.status)).toEqual(['ACTIVE', 'ACTIVE', 'ACTIVE']);
    for (const variantId of variantIds) expect((await api.entriesOf(variantId)).at(-1).type).toBe('RESERVE');
    expect(await api.release(order)).toEqual({ released: 3 });
  });
});

describe('at the same moment', () => {
  it('10 orders for the last unit: one gets it', async () => {
    const { variantId } = await api.createStock(1);
    const orders = [];
    for (let i = 0; i < 10; i += 1) orders.push(await api.createOrder([[variantId, 1]]));
    const results = await Promise.allSettled(orders.map(api.reserve));
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    for (const r of results.filter((x) => x.status === 'rejected')) expect(r.reason.code).toBe('INSUFFICIENT_STOCK');
    expect(await api.stockOf(variantId)).toEqual([1, 1, 0]);
  });

  it('the same order reserved twice: once', async () => {
    const { order, reserved } = await createOrderOfThree();
    const results = await api.runBehindLock(lockOrder(order), [() => api.reserve(order), () => api.reserve(order)]);
    expect(results.map((r) => r.value.alreadyReserved).sort()).toEqual([false, true]);
    expect(await reserved()).toEqual([1, 2, 3]);
  });

  it('the same order released twice: once', async () => {
    const { order, variantIds, reserved } = await createOrderOfThree();
    await api.reserve(order);
    const results = await api.runBehindLock(lockOrder(order), [() => api.release(order), () => api.release(order)]);
    expect(results.map((r) => r.value.released).sort()).toEqual([0, 3]);
    expect(await reserved()).toEqual([0, 0, 0]);
    expect((await api.entriesOf(variantIds[0])).filter((e) => e.type === 'RELEASE')).toHaveLength(1);
  });
});
