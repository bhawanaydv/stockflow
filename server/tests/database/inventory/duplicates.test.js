import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { codeOf, createInventoryApp } from '../support/inventory.js';

let api;
beforeAll(async () => { api = await createInventoryApp(inject('testDatabase')); });
afterAll(() => api?.stop());
afterEach(() => api.expectLedgerToMatch());

const lockBalance = (variantId) => `SELECT id FROM inventory_balances WHERE variant_id = ${variantId} FOR UPDATE`;

describe('the same request again', () => {
  it.each([
    ['count', { countedOnHand: 8, countedDamaged: 3 }, [8, 0, 3]],
    ['damage', { quantity: 2 }, [10, 0, 4]],
    ['writeOff', { quantity: 2 }, [8, 0, 0]],
  ])('%s is applied once', async (action, input, expected) => {
    const { variantId, version } = await api.createStock(10, { countedDamaged: 2 });
    const send = () => api[action]({ variantId, expectedVersion: version, ...input });
    const first = (await send()).body.data;
    const second = (await send()).body.data;
    expect(first).toMatchObject({ changed: true, alreadyApplied: false });
    expect(second).toEqual({ ...first, changed: false, alreadyApplied: true });
    expect(await api.stockOf(variantId)).toEqual(expected);
  });

  it('is applied once when both arrive together', async () => {
    const { variantId, version } = await api.createStock(10);
    const send = () => api.damage({ variantId, quantity: 2, expectedVersion: version });
    const results = await api.runBehindLock(lockBalance(variantId), [send, send, send]);
    expect(results.map((r) => r.value.body.data.alreadyApplied).sort()).toEqual([false, true, true]);
    expect(await api.stockOf(variantId)).toEqual([10, 0, 2]);
  });

  it('is recognised after somebody else changed the stock, and answers with the current stock', async () => {
    const { variantId, version } = await api.createStock(10);
    const send = () => api.damage({ variantId, quantity: 2, expectedVersion: version });
    const first = (await send()).body.data;
    const other = await api.count({ variantId, countedOnHand: 30, countedDamaged: 0, expectedVersion: first.movementId }, 'ADMIN');
    const retry = (await send()).body.data;
    expect(retry).toMatchObject({ alreadyApplied: true, movementId: first.movementId, stock: { onHand: 30, damaged: 0 } });
    expect(retry.stock.stockVersion).toBe(other.body.data.movementId);
    expect(await api.stockOf(variantId)).toEqual([30, 0, 0]);
  });

  it('a count is compared with the stock at that time, not with the current stock', async () => {
    const { variantId, version } = await api.createStock(10);
    const send = () => api.count({ variantId, countedOnHand: 7, expectedVersion: version });
    const first = (await send()).body.data;
    await api.count({ variantId, countedOnHand: 25, expectedVersion: first.movementId }, 'ADMIN');
    expect((await send()).body.data.alreadyApplied).toBe(true);
    expect(await api.stockOf(variantId)).toEqual([25, 0, 0]);
  });
});

describe('reservations in between', () => {
  it.each(['reserve', 'release'])('version, damage, %s, retry: recognised, applied once', async (last) => {
    const { variantId, version } = await api.createStock(10);
    const order = await api.createOrder([[variantId, 3]]);
    if (last === 'release') await api.reserve(order);
    const send = () => api.damage({ variantId, quantity: 2, expectedVersion: version });

    const first = (await send()).body.data;
    await api[last](order);
    const reserved = last === 'reserve' ? 3 : 0;
    expect((await api.entriesOf(variantId)).at(-1).type).toBe(last.toUpperCase());

    const retry = (await send()).body.data;
    expect(retry).toMatchObject({ alreadyApplied: true, changed: false, movementId: first.movementId });
    expect(retry.stock.stockVersion).toBe(first.movementId); // not the id of the reservation entry
    expect(await api.stockOf(variantId)).toEqual([10, reserved, 2]);
  });

  it('version, reserve, damage: applied, because a reservation is no new version', async () => {
    const { variantId, version } = await api.createStock(10);
    await api.reserve(await api.createOrder([[variantId, 3]]));
    const { inventory: [row] } = (await api.send('get', `/inventory?variantId=${variantId}`)).body.data;
    expect(row).toMatchObject({ reserved: 3, stockVersion: version });
    const send = () => api.damage({ variantId, quantity: 2, expectedVersion: version });
    expect((await send()).body.data.changed).toBe(true);
    expect((await send()).body.data.alreadyApplied).toBe(true);
    expect(await api.stockOf(variantId)).toEqual([10, 3, 2]);
  });
});

describe('old stock', () => {
  const expectStale = async (request, variantId) => {
    const before = await api.stockOf(variantId);
    const res = await request;
    expect([res.status, codeOf(res)]).toEqual([409, 'STOCK_CHANGED']);
    expect(await api.stockOf(variantId)).toEqual(before);
  };

  it('is refused if somebody else was first', async () => {
    const { variantId, version } = await api.createStock(10);
    await api.damage({ variantId, quantity: 1, expectedVersion: version }, 'ADMIN');
    await expectStale(api.damage({ variantId, quantity: 2, expectedVersion: version }), variantId);
    await expectStale(api.damage({ variantId, quantity: 1, expectedVersion: version }), variantId); // same, but another user
    await expectStale(api.damage({ variantId, quantity: 1, expectedVersion: version, reason: 'Expired' }, 'ADMIN'), variantId);
    await expectStale(api.count({ variantId, countedOnHand: 10, countedDamaged: 1, expectedVersion: version }, 'ADMIN'), variantId);
  });

  it('is refused even if the numbers are the same again: 50, 48, 50', async () => {
    const { variantId, version } = await api.createStock(50);
    const down = await api.count({ variantId, countedOnHand: 48, expectedVersion: version }, 'ADMIN');
    await api.count({ variantId, countedOnHand: 50, expectedVersion: down.body.data.movementId }, 'ADMIN');
    await expectStale(api.damage({ variantId, quantity: 2, expectedVersion: version }), variantId);
  });

  it('is refused for a count without a difference that is sent again after a change', async () => {
    const { variantId, version } = await api.createStock(10);
    const send = () => api.count({ variantId, countedOnHand: 10, expectedVersion: version });
    expect((await send()).body.data.changed).toBe(false);
    await api.damage({ variantId, expectedVersion: version }, 'ADMIN');
    await expectStale(send(), variantId);
  });

  it('is refused for a version that is not a stock version of this variant and warehouse', async () => {
    const mine = await api.createStock(10);
    const otherVariant = await api.createStock(10);
    const res = await api.count({
      warehouseId: api.otherWarehouse.id, variantId: mine.variantId, countedOnHand: 5, expectedVersion: 0,
    });
    await api.reserve(await api.createOrder([[mine.variantId, 1]]));
    const reserveEntry = (await api.entriesOf(mine.variantId)).at(-1);
    expect(reserveEntry.type).toBe('RESERVE');
    for (const expectedVersion of [otherVariant.version, res.body.data.movementId, reserveEntry.id, 2_000_000_000]) {
      await expectStale(api.damage({ variantId: mine.variantId, expectedVersion }), mine.variantId);
    }
    // Real entries of other pairs that are older than the newest entry of this one.
    const current = (await api.damage({ variantId: mine.variantId, expectedVersion: mine.version })).body.data;
    expect(current.movementId).toBeGreaterThan(reserveEntry.id);
    for (const expectedVersion of [otherVariant.version, res.body.data.movementId, reserveEntry.id]) {
      await expectStale(api.damage({ variantId: mine.variantId, expectedVersion }), mine.variantId);
    }
  });
});

it('a retry after the warehouse was closed gets WAREHOUSE_INACTIVE and changes nothing', async () => {
  const warehouse = await api.createWarehouse('CLOSE');
  const { variantId, version } = await api.createStock(3, { countedDamaged: 3, warehouseId: warehouse.id });
  const send = () => api.writeOff({ warehouseId: warehouse.id, variantId, quantity: 3, expectedVersion: version });
  const setActive = async (isActive) =>
    expect((await api.send('patch', `/warehouses/${warehouse.id}`, { isActive })).status).toBe(200);
  const first = (await send()).body.data;
  const entries = await api.entriesOf(variantId);

  await setActive(false);
  const retry = await send();
  expect([retry.status, codeOf(retry)]).toEqual([409, 'WAREHOUSE_INACTIVE']);
  expect(await api.stockOf(variantId, warehouse.id)).toEqual([0, 0, 0]);
  expect(await api.entriesOf(variantId)).toEqual(entries);

  await setActive(true);
  expect((await send()).body.data).toEqual({ ...first, changed: false, alreadyApplied: true });
});

describe('version 0', () => {
  it('the first count sent twice is applied once', async () => {
    const variantId = await api.createVariantId();
    const send = () => api.count({ variantId, countedOnHand: 12, countedDamaged: 1, expectedVersion: 0 });
    const first = (await send()).body.data;
    expect((await send()).body.data).toEqual({ ...first, changed: false, alreadyApplied: true });
    expect(await api.stockOf(variantId)).toEqual([12, 0, 1]);
  });

  it('is refused for another request once there is stock', async () => {
    const { variantId } = await api.createStock(10);
    const res = await api.count({ variantId, countedOnHand: 20, expectedVersion: 0 });
    expect(codeOf(res)).toBe('STOCK_CHANGED');
    expect(await api.stockOf(variantId)).toEqual([10, 0, 0]);
  });

  it('works after a first count of 0 units, which saves nothing', async () => {
    const variantId = await api.createVariantId();
    const countZero = async () => (await api.count({ variantId, countedOnHand: 0, expectedVersion: 0 })).body.data;
    const answer = {
      stock: { id: null, warehouseId: api.warehouse.id, variantId, onHand: 0, reserved: 0, damaged: 0, available: 0, stockVersion: 0 },
      movementId: null, changed: false, alreadyApplied: false,
    };
    expect(await countZero()).toEqual(answer);
    expect(await countZero()).toEqual(answer);
    expect(await api.stockOf(variantId)).toBeUndefined();
    expect(await api.entriesOf(variantId)).toEqual([]);
    expect((await api.count({ variantId, countedOnHand: 4, expectedVersion: 0 })).body.data).toMatchObject({ changed: true, stock: { id: expect.any(Number) } });
  });

  it('works when an empty balance exists but nothing was ever counted', async () => {
    const variantId = await api.createVariantId();
    const { id } = await api.prisma.inventoryBalance.create({ data: { variantId, warehouseId: api.warehouse.id } });
    const zero = (await api.count({ variantId, countedOnHand: 0, expectedVersion: 0 })).body.data;
    expect(zero).toMatchObject({ changed: false, stock: { id, stockVersion: 0 } });
    expect(await api.stockOf(variantId)).toEqual([0, 0, 0]); // a balance that was there before stays
    expect((await api.count({ variantId, countedOnHand: 4, expectedVersion: 0 })).body.data).toMatchObject({ changed: true, stock: { id } });
  });

  it('two people who count first at the same moment: one wins, the other gets 409', async () => {
    const variantId = await api.createVariantId();
    const count = (countedOnHand, role) => () => api.count({ variantId, countedOnHand, expectedVersion: 0 }, role);
    const results = await api.whileTableIsLocked('stock_movements', [count(10, 'ADMIN'), count(20, 'INVENTORY_MANAGER')]);
    expect(results.map((r) => [r.value.status, codeOf(r.value)])).toEqual([[200, undefined], [409, 'STOCK_CHANGED']]);
    expect(await api.stockOf(variantId)).toEqual([10, 0, 0]);
    expect(await api.entriesOf(variantId)).toHaveLength(1);
  });
});
