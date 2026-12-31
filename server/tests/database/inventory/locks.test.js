import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { codeOf, createInventoryApp } from '../support/inventory.js';

// Two requests that need the same rows at the same moment. A deadlock would show up as a 500
// (PostgreSQL error 40P01) or as a failed transaction.
let api;
let next = 1;
beforeAll(async () => { api = await createInventoryApp(inject('testDatabase')); });
afterAll(() => api?.stop());
afterEach(async () => {
  await api.expectLedgerToMatch();
  const { rows } = await api.db.query(
    `SELECT u.id FROM users u JOIN warehouses w ON w.id = u.warehouse_id WHERE u.is_active AND NOT w.is_active`,
  );
  expect(rows, 'active staff in a closed warehouse').toEqual([]);
});

const deactivate = (warehouse) => api.send('patch', `/warehouses/${warehouse.id}`, { isActive: false });
const answer = ({ value }) => [value.status, codeOf(value)];
const newWarehouse = () => api.createWarehouse(`L${next++}`);

// Three ways to put active staff into a warehouse.
const assignments = {
  'move staff there': async (warehouse) => {
    const user = await api.createUser({ role: 'WAREHOUSE_STAFF', warehouseId: api.warehouse.id });
    return () => api.send('patch', `/users/${user.id}`, { warehouseId: warehouse.id });
  },
  'activate staff again': async (warehouse) => {
    const user = await api.createUser({ role: 'WAREHOUSE_STAFF', warehouseId: warehouse.id, isActive: false });
    return () => api.send('patch', `/users/${user.id}`, { isActive: true });
  },
  'create staff': async (warehouse) => () => api.send('post', '/users', {
    name: 'New', email: `lock${warehouse.id}@example.com`, password: 'correct-password', role: 'WAREHOUSE_STAFF', warehouseId: warehouse.id,
  }),
};

describe.each(Object.entries(assignments))('deactivate a warehouse and %s', (_, prepare) => {
  // Whoever is first stops just before its audit entry and keeps its locks; the other waits.
  it('staff first: the warehouse stays open', async () => {
    const warehouse = await newWarehouse();
    const assign = await prepare(warehouse);
    const [assigned, closed] = await api.whileTableIsLocked('audit_logs', [assign, () => deactivate(warehouse)]);
    expect(answer(assigned)[0]).toBeLessThan(300);
    expect(answer(closed)).toEqual([409, 'WAREHOUSE_IN_USE']);
    expect(closed.value.body.error.message).toContain('active staff');
  });

  it('warehouse first: the staff member is refused', async () => {
    const warehouse = await newWarehouse();
    const assign = await prepare(warehouse);
    const [closed, assigned] = await api.whileTableIsLocked('audit_logs', [() => deactivate(warehouse), assign]);
    expect(answer(closed)).toEqual([200, undefined]);
    expect(answer(assigned)).toEqual([400, 'INVALID_WAREHOUSE']);
  });

  it('20 times without control: one of the two always wins, no deadlock', async () => {
    for (let i = 0; i < 20; i += 1) {
      const warehouse = await newWarehouse();
      const assign = await prepare(warehouse);
      const actions = [async () => ['assign', await assign()], async () => ['close', await deactivate(warehouse)]];
      if (i % 2) actions.reverse();
      const statuses = Object.fromEntries((await Promise.all(actions.map((run) => run()))).map(([name, res]) => [name, res.status]));
      if (statuses.close === 200) expect(statuses.assign).toBe(400);
      else expect([statuses.close, statuses.assign < 300]).toEqual([409, true]);
    }
  });
});

describe('deactivate a warehouse and change its stock', () => {
  it('stock first: the warehouse stays open', async () => {
    const warehouse = await newWarehouse();
    const variantId = await api.createVariantId();
    const [counted, closed] = await api.whileTableIsLocked('stock_movements', [
      () => api.count({ warehouseId: warehouse.id, variantId, countedOnHand: 5, expectedVersion: 0 }), () => deactivate(warehouse),
    ]);
    expect(answer(counted)).toEqual([200, undefined]);
    expect(answer(closed)).toEqual([409, 'WAREHOUSE_IN_USE']);
  });

  it('warehouse first: the stock change is refused', async () => {
    const warehouse = await newWarehouse();
    const variantId = await api.createVariantId();
    const [closed, counted] = await api.whileTableIsLocked('audit_logs', [
      () => deactivate(warehouse), () => api.count({ warehouseId: warehouse.id, variantId, countedOnHand: 5, expectedVersion: 0 }),
    ]);
    expect(answer(closed)).toEqual([200, undefined]);
    expect(answer(counted)).toEqual([409, 'WAREHOUSE_INACTIVE']);
    expect(await api.stockOf(variantId, warehouse.id)).toBeUndefined();
  });
});

describe('delete a product and add its first stock', () => {
  const setup = async () => {
    const variantId = await api.createVariantId();
    const { productId } = await api.prisma.productVariant.findUnique({ where: { id: variantId } });
    return {
      remove: () => api.send('delete', `/products/${productId}`),
      count: () => api.count({ variantId, countedOnHand: 5, expectedVersion: 0 }),
    };
  };
  it('stock first: the product stays', async () => {
    const { remove, count } = await setup();
    const results = await api.whileTableIsLocked('stock_movements', [count, remove]);
    expect(results.map(answer)).toEqual([[200, undefined], [409, 'PRODUCT_IN_USE']]);
  });
  it('delete first: the count is refused', async () => {
    const { remove, count } = await setup();
    const results = await api.whileTableIsLocked('audit_logs', [remove, count]);
    expect(results.map(answer)).toEqual([[200, undefined], [404, 'VARIANT_NOT_FOUND']]);
  });
});

describe('count and reserve', () => {
  const setup = async () => {
    const { variantId, version } = await api.createStock(10);
    const order = await api.createOrder([[variantId, 5]]);
    return {
      variantId,
      lock: `SELECT id FROM inventory_balances WHERE variant_id = ${variantId} FOR UPDATE`,
      reserve: () => api.reserve(order),
      count: () => api.count({ variantId, countedOnHand: 3, expectedVersion: version }),
    };
  };
  it('reserve first: the count sees the new reservation', async () => {
    const { variantId, lock, reserve, count } = await setup();
    const [, counted] = await api.runBehindLock(lock, [reserve, count]);
    expect(answer(counted)).toEqual([409, 'INSUFFICIENT_STOCK']);
    expect(await api.stockOf(variantId)).toEqual([10, 5, 0]);
  });
  it('count first: there is not enough left to reserve', async () => {
    const { variantId, lock, reserve, count } = await setup();
    const [counted, reserved] = await api.runBehindLock(lock, [count, reserve]);
    expect(answer(counted)).toEqual([200, undefined]);
    expect(reserved.reason.code).toBe('INSUFFICIENT_STOCK');
    expect(await api.stockOf(variantId)).toEqual([3, 0, 0]);
  });
});

describe('a first count of 0 units and a first real count', () => {
  const line = (variantId) => ({ lines: [{ warehouseId: api.warehouse.id, variantId }], expectedVersion: 0 });

  it('0 units first: the real count waits, then creates the balance', async () => {
    const variantId = await api.createVariantId();
    let counting;
    // The count of 0 has created its row and removed it again, but is not committed yet.
    await api.prisma.$transaction(async (tx) => {
      await api.changeStock({ ...line(variantId), deltasFor: () => ({ onHandDelta: 0 }), movement: { type: 'ADJUSTMENT' } }, tx);
      counting = Promise.resolve(api.count({ variantId, countedOnHand: 5, expectedVersion: 0 }));
      await expect.poll(async () => (await api.db.query(
        `SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`,
      )).rowCount).toBe(1);
    });
    expect((await counting).body.data).toMatchObject({ changed: true, stock: { onHand: 5 } });
    expect(await api.stockOf(variantId)).toEqual([5, 0, 0]);
  });

  it('real count first: the count of 0 is refused and removes nothing', async () => {
    const variantId = await api.createVariantId();
    const count = (countedOnHand) => () => api.count({ variantId, countedOnHand, expectedVersion: 0 });
    const results = await api.whileTableIsLocked('stock_movements', [count(5), count(0)]);
    expect(results.map(answer)).toEqual([[200, undefined], [409, 'STOCK_CHANGED']]);
    expect(await api.stockOf(variantId)).toEqual([5, 0, 0]);
  });
});

describe('reserve and release the same order', () => {
  const setup = async ({ reserved }) => {
    const { variantId } = await api.createStock(10);
    const order = await api.createOrder([[variantId, 4]]);
    if (reserved) await api.reserve(order);
    return { variantId, order, lock: `SELECT id FROM orders WHERE id = ${order.id} FOR UPDATE` };
  };
  const activeUnits = async (order) =>
    (await api.reservationsOf(order)).filter((r) => r.status === 'ACTIVE').reduce((sum, r) => sum + r.quantity, 0);

  it('reserve first: everything is given back', async () => {
    const { variantId, order, lock } = await setup({ reserved: false });
    const results = await api.runBehindLock(lock, [() => api.reserve(order), () => api.release(order)]);
    expect(results.map((r) => r.value)).toEqual([{ alreadyReserved: false }, { released: 1 }]);
    expect(await api.stockOf(variantId)).toEqual([10, 0, 0]);
    expect(await activeUnits(order)).toBe(0);
  });

  it('release first: the order is reserved again, once', async () => {
    const { variantId, order, lock } = await setup({ reserved: true });
    const results = await api.runBehindLock(lock, [() => api.release(order), () => api.reserve(order)]);
    expect(results.map((r) => r.value)).toEqual([{ released: 1 }, { alreadyReserved: false }]);
    expect(await api.stockOf(variantId)).toEqual([10, 4, 0]);
    expect(await activeUnits(order)).toBe(4);
  });

  it('many times without control: stock and reservations always agree', async () => {
    const { variantId, order } = await setup({ reserved: false });
    for (let round = 0; round < 10; round += 1) {
      await Promise.all([api.reserve(order), api.release(order), api.reserve(order), api.release(order)]);
      const units = await activeUnits(order);
      expect([0, 4]).toContain(units);
      expect(await api.stockOf(variantId)).toEqual([10, units, 0]);
    }
  });
});

it('locks balances from the lowest variant to the highest, whatever the order of the items', async () => {
  const ids = [];
  for (let i = 0; i < 3; i += 1) ids.push((await api.createStock(10)).variantId);
  const order = await api.createOrder([...ids].reverse().map((id) => [id, 1]));
  const [holder, other] = [await api.connect(), await api.connect()];
  const lock = (variantIds, options = '') =>
    `SELECT id FROM inventory_balances WHERE variant_id IN (${variantIds}) FOR UPDATE ${options}`;

  await holder.query('BEGIN');
  await holder.query(lock([ids[0]]));
  const reserving = api.reserve(order);
  try {
    await expect.poll(async () => (await other.query(
      `SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`,
    )).rowCount).toBe(1);
    // It waits for the first balance, so it must not hold any later one. NOWAIT fails if it does.
    expect((await other.query(lock(ids.slice(1), 'NOWAIT'))).rowCount).toBe(2);
  } finally {
    await holder.query('COMMIT');
  }
  expect(await reserving).toEqual({ alreadyReserved: false });
});

it('orders with the same items in opposite order do not deadlock', async () => {
  const ids = [];
  for (let i = 0; i < 4; i += 1) ids.push((await api.createStock(100)).variantId);
  for (let round = 0; round < 10; round += 1) {
    const forwards = await api.createOrder(ids.map((id) => [id, 1]));
    const backwards = await api.createOrder([...ids].reverse().map((id) => [id, 1]));
    await Promise.all([api.reserve(forwards), api.reserve(backwards)]);
    await Promise.all([api.release(backwards), api.release(forwards)]);
  }
  for (const id of ids) expect(await api.stockOf(id)).toEqual([100, 0, 0]);
});
