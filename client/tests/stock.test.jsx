import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import * as serverReasons from '../../server/src/modules/inventory/reasons.js';
import { REASONS } from '../src/features/inventory/options.js';
import { dialog, findHeading, noteOf, shirt } from './support/catalogue.js';
import { closed, delhi, pune } from './support/people.js';
import { currentPath, fail, NETWORK_ERROR, ok, TIMEOUT } from './support/renderApp.jsx';
import { CURRENT, lowRow, openAs, row, saved, stockOf } from './support/stock.js';

const open = async (answers, { role = 'INVENTORY_MANAGER', query = '' } = {}) => {
  const app = openAs(role, `/admin/stock${query}`, answers);
  await findHeading('Stock');
  return app;
};
const click = async (name) => userEvent.click(await screen.findByRole('button', { name }));
const send = (name) => userEvent.click(dialog().getByRole('button', { name }));
const fill = async (values) => {
  for (const [label, value] of Object.entries(values)) {
    const control = await dialog().findByLabelText(label);
    if (control.tagName === 'SELECT') await userEvent.selectOptions(control, value);
    else {
      await userEvent.clear(control);
      if (value) await userEvent.type(control, value);
    }
  }
};
const numbers = (list) => within(list).getAllByRole('definition').map((cell) => cell.textContent);
const COUNT = { 'All units counted': '18', 'Damaged units among them': '2', Reason: 'Stock count' };
const DAMAGE = { 'Number of units': '2', Reason: 'Broken' };

describe('stock list', () => {
  it('shows the numbers, low stock and a link to the history', async () => {
    await open();
    const first = (await screen.findByRole('heading', { name: /Blue/ })).closest('li');
    expect(numbers(first)).toEqual(['15', '20', '3', '2']);
    expect(first.textContent).not.toContain('Low stock');
    expect(screen.getByRole('heading', { name: /Red/ }).textContent).toContain('Low stock');
    expect(screen.getByRole('link', { name: 'History: TSH-BLU-M in DEL' }).getAttribute('href'))
      .toBe('/admin/stock-history?variantId=11&warehouseId=1');
  });

  it('keeps the filters in the address', async () => {
    await open({
      'get /inventory?variantId=11&page=2': stockOf([row], { page: 2, total: 30 }),
      'get /inventory?warehouseId=2&variantId=11': stockOf([]),
      'get /inventory?warehouseId=2&variantId=11&lowStock=true': stockOf([]),
      'get /inventory?search=tsh&warehouseId=2&variantId=11&lowStock=true': stockOf([row]),
    }, { query: '?variantId=11&page=2&lowStock=maybe' });
    await screen.findByText('Only one variant is shown.');
    await userEvent.selectOptions(await screen.findByLabelText('Warehouse'), await screen.findByRole('option', { name: /PNQ/ }));
    await screen.findByText('No stock matches these filters.');
    await userEvent.selectOptions(screen.getByLabelText('Stock level'), 'Low stock only');
    await userEvent.type(screen.getByLabelText('Product or SKU'), 'tsh{Enter}');
    await screen.findByText('1 entry');
    expect(currentPath()).toBe('/admin/stock?search=tsh&warehouseId=2&variantId=11&lowStock=true');
    await userEvent.click(screen.getByRole('link', { name: 'Clear filters' }));
    await screen.findByText('2 entries');
  });

  it('offers a retry when loading fails', async () => {
    const { answers } = await open({ 'get /inventory': NETWORK_ERROR });
    await screen.findByText(/Could not reach the server/);
    answers['get /inventory'] = stockOf([]);
    await click('Try again');
    await screen.findByText('No stock yet.');
  });
});

describe('count, damage and write-off', () => {
  it.each([
    ['Count: TSH-BLU-M in DEL', COUNT, 'Save count', 'counts', { countedOnHand: 18, countedDamaged: 2, reason: 'Stock count' }, 'Count saved.'],
    ['Report damage: TSH-BLU-M in DEL', DAMAGE, 'Report damage', 'damage', { quantity: 2, reason: 'Broken' }, 'Damage reported.'],
    ['Write off: TSH-BLU-M in DEL', { ...DAMAGE, Reason: 'Thrown away' }, 'Write off', 'write-offs', { quantity: 2, reason: 'Thrown away' }, 'Units written off.'],
  ])('%s', async (button, values, submit, path, body, notice) => {
    const { sent } = await open({ [`post /inventory/${path}`]: saved() });
    await click(button);
    await fill(values);
    const before = sent('get /inventory').length;
    await send(submit);
    await screen.findByText(notice);
    expect(sent(`post /inventory/${path}`)).toEqual([{ warehouseId: 1, variantId: 11, expectedVersion: 10, ...body }]);
    expect(sent('get /inventory').length).toBe(before + 1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('uses the numbers of now, not those of the list', async () => {
    const { sent } = await open({ [CURRENT]: stockOf([{ ...row, onHand: 30, available: 25, stockVersion: 14 }]), 'post /inventory/counts': saved() });
    await click('Count: TSH-BLU-M in DEL');
    await fill(COUNT);
    expect(numbers(screen.getByRole('dialog'))).toEqual(['25', '30', '3', '2']);
    await send('Save count');
    await screen.findByText('Count saved.');
    expect(sent('post /inventory/counts')[0].expectedVersion).toBe(14);
  });

  it.each([
    [{ 'All units counted': '' }, 'All units counted', 'must be a whole number from 0 to 1000000'],
    [{ 'All units counted': '1.5' }, 'All units counted', 'must be a whole number from 0 to 1000000'],
    [{ 'All units counted': '1000001' }, 'All units counted', 'must be a whole number from 0 to 1000000'],
    [{ 'Damaged units among them': '19' }, 'Damaged units among them', 'cannot be more than all units counted'],
    [{ Reason: 'Choose a reason' }, 'Reason', 'is required'],
  ])('does not send a count with %j', async (wrong, label, note) => {
    const { sent } = await open();
    await click('Count: TSH-BLU-M in DEL');
    await fill({ ...COUNT, ...wrong });
    await send('Save count');
    expect(noteOf(dialog().getByLabelText(label))).toBe(`${label} ${note}`);
    expect(sent('post /inventory/counts')).toEqual([]);
  });

  it('does not send damage of 0 units', async () => {
    const { sent } = await open();
    await click('Report damage: TSH-BLU-M in DEL');
    await fill({ ...DAMAGE, 'Number of units': '0' });
    await send('Report damage');
    expect(noteOf(dialog().getByLabelText('Number of units'))).toMatch(/from 1 to/);
    expect(sent('post /inventory/damage')).toEqual([]);
  });

  it.each(['STOCK_CHANGED', 'INSUFFICIENT_STOCK'])('%s: shows the new numbers, keeps the input, sends only after a click', async (code) => {
    const { answers, sent } = await open({ 'post /inventory/damage': fail(409, code, { message: 'Not any more' }) });
    await click('Report damage: TSH-BLU-M in DEL');
    await fill(DAMAGE);
    answers[CURRENT] = stockOf([{ ...row, onHand: 9, available: 4, stockVersion: 12 }]);
    await send('Report damage');
    await dialog().findByText('Not any more');
    await waitFor(() => expect(numbers(screen.getByRole('dialog'))).toEqual(['4', '9', '3', '2']));
    expect(dialog().getByLabelText('Number of units').value).toBe('2');
    expect(sent('post /inventory/damage')).toHaveLength(1);
    answers['post /inventory/damage'] = saved();
    await send('Report damage');
    await screen.findByText('Damage reported.');
    expect(sent('post /inventory/damage').map((body) => body.expectedVersion)).toEqual([10, 12]);
  });

  it.each([TIMEOUT, NETWORK_ERROR, { status: 502, body: '<html>' }])('without an answer (%j) the same request can be sent again safely', async (lost) => {
    const { answers, sent } = await open({ 'post /inventory/damage': lost });
    await click('Report damage: TSH-BLU-M in DEL');
    await fill(DAMAGE);
    answers[CURRENT] = stockOf([{ ...row, damaged: 4, available: 13, stockVersion: 11 }]); // it did work
    await send('Report damage');
    await dialog().findByText(/It may have worked/);
    answers['post /inventory/damage'] = saved({ changed: false, alreadyApplied: true });
    await send('Report damage');
    await screen.findByText('This was already saved. It was not applied twice.');
    const [first, second] = sent('post /inventory/damage');
    expect(second).toEqual(first);
  });

  it('closing after a lost answer says to check the history, and loads the list again', async () => {
    const { sent } = await open({ 'post /inventory/damage': TIMEOUT });
    await click('Report damage: TSH-BLU-M in DEL');
    await fill(DAMAGE);
    await send('Report damage');
    await dialog().findByText(/It may have worked/);
    const before = sent('get /inventory').length;
    await send('Cancel');
    await screen.findByText(/Check the stock history before you enter it again/);
    expect(sent('get /inventory').length).toBe(before + 1);
  });

  it('closing after a clear refusal says nothing', async () => {
    await open({ 'post /inventory/damage': fail(409, 'WAREHOUSE_INACTIVE', { message: 'This warehouse is not active' }) });
    await click('Report damage: TSH-BLU-M in DEL');
    await fill(DAMAGE);
    await send('Report damage');
    await dialog().findByText('This warehouse is not active');
    await send('Cancel');
    expect(screen.queryByText(/may have worked/)).toBeNull();
  });

  it('says so if the count matches, and if the stock is gone', async () => {
    const { answers } = await open({ 'post /inventory/counts': saved({ changed: false, movementId: null }) });
    await click('Count: TSH-BLU-M in DEL');
    await fill({ ...COUNT, 'All units counted': '20' });
    await send('Save count');
    await screen.findByText('The count matches the stock. Nothing was changed.');
    answers[CURRENT] = stockOf([]);
    await click('Report damage: TSH-BLU-M in DEL');
    await dialog().findByText('There is no stock of this variant here any more.');
  });

  it('offers a write-off only where something is damaged', async () => {
    await open();
    await screen.findByRole('button', { name: 'Write off: TSH-BLU-M in DEL' });
    expect(screen.queryByRole('button', { name: 'Write off: TSH-RED-M in PNQ' })).toBeNull();
  });
});

describe('low-stock level', () => {
  it('saves a new level, and sends nothing if it is the same', async () => {
    const { sent } = await open({ 'patch /inventory/51': ok({ inventory: { id: 51, reorderThreshold: 8 } }) });
    for (const [value, count] of [['5', 0], ['8', 1]]) {
      await click('Low-stock level: TSH-BLU-M in DEL');
      await fill({ 'Low-stock level': value });
      await send('Save level');
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(sent('patch /inventory/51')).toHaveLength(count);
    }
    expect(sent('patch /inventory/51')).toEqual([{ reorderThreshold: 8 }]);
  });

  it('needs a number', async () => {
    const { sent } = await open();
    await click('Low-stock level: TSH-BLU-M in DEL');
    await fill({ 'Low-stock level': '' });
    await send('Save level');
    expect(noteOf(dialog().getByLabelText('Low-stock level'))).toMatch(/whole number/);
    expect(sent('patch /inventory/51')).toEqual([]);
  });
});

describe('first count on the product page', () => {
  const product = { 'get /products/7': ok({ product: shirt }), 'get /categories': ok({ categories: [] }) };

  it('starts at version 0, with the chosen active warehouse', async () => {
    const { sent } = openAs('ADMIN', '/admin/products/7', {
      ...product, 'get /warehouses': ok({ warehouses: [delhi, pune, closed] }),
      'get /inventory?variantId=11&warehouseId=2': stockOf([]), 'post /inventory/counts': saved(),
    });
    await click('Count stock of Blue / M');
    await dialog().findByRole('option', { name: /DEL/ });
    expect(dialog().queryByRole('option', { name: /OLD/ })).toBeNull();
    await fill({ Warehouse: '2', 'All units counted': '40', 'Damaged units among them': '0' });
    expect(dialog().getByLabelText('Reason').value).toBe('Opening stock');
    await send('Save count');
    await screen.findByText('Count saved.');
    expect(sent('post /inventory/counts')).toEqual([{
      warehouseId: 2, variantId: 11, expectedVersion: 0, countedOnHand: 40, countedDamaged: 0, reason: 'Opening stock',
    }]);
  });

  it('uses the existing stock if there already is some', async () => {
    const { sent } = openAs('ADMIN', '/admin/products/7', { ...product, 'post /inventory/counts': saved() });
    await click('Count stock of Blue / M');
    await dialog().findByRole('option', { name: /DEL/ });
    await fill({ Warehouse: '1', ...COUNT });
    await send('Save count');
    await screen.findByText('Count saved.');
    expect(sent('post /inventory/counts')[0].expectedVersion).toBe(10);
  });
});

describe('warehouse staff', () => {
  it('can only report damage, without naming a warehouse', async () => {
    const { sent } = await open({ 'post /inventory/damage': saved() }, { role: 'WAREHOUSE_STAFF' });
    await screen.findByRole('heading', { name: /Blue/ });
    expect(within(screen.getByRole('main')).getAllByRole('button').map((button) => button.textContent))
      .toEqual(['Search', 'Report damage', 'Report damage']);
    expect(screen.queryByLabelText('Warehouse')).toBeNull();
    await click('Report damage: TSH-BLU-M in DEL');
    await fill(DAMAGE);
    await send('Report damage');
    await screen.findByText('Damage reported.');
    expect(sent('post /inventory/damage')).toEqual([{ variantId: 11, expectedVersion: 10, quantity: 2, reason: 'Broken' }]);
  });
});

it.each(['/admin/stock', '/admin/stock-history'])('customers cannot open %s, and no data is requested', async (path) => {
  const { sent } = openAs('CUSTOMER', path);
  await findHeading('Access denied');
  expect([...sent('get /inventory'), ...sent('get /stock-movements')]).toEqual([]);
});

it('has the same reasons as the server', () => {
  expect(REASONS).toEqual({
    count: serverReasons.COUNT_REASONS, damage: serverReasons.DAMAGE_REASONS, writeOff: serverReasons.WRITE_OFF_REASONS,
  });
});
