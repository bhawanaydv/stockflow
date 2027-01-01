import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { readHistoryFilters, toHistoryQuery } from '../src/features/inventory/filters.js';
import { findHeading } from './support/catalogue.js';
import { currentPath } from './support/renderApp.jsx';
import { entry, historyOf, openAs } from './support/stock.js';

const open = async (answers, { role = 'ADMIN', query = '' } = {}) => {
  const app = openAs(role, `/admin/stock-history${query}`, answers);
  await findHeading('Stock history');
  return app;
};
const read = (query) => readHistoryFilters(new URLSearchParams(query));
const apiQuery = (query) => decodeURIComponent(toHistoryQuery(read(query)));

describe('stock history', () => {
  it('shows what changed, why, who and when in Indian time', async () => {
    await open({
      'get /stock-movements': historyOf([
        { ...entry, id: 12, type: 'RESERVE', damagedDelta: 0, reservedDelta: 1, reason: null, orderId: 5, createdBy: null },
        { ...entry, id: 9, type: 'WRITE_OFF', onHandDelta: -1200, damagedDelta: -1200 },
        entry,
      ]),
    });
    await screen.findByText('Reserved +1');
    expect(screen.getByText('Order 5 · automatic')).toBeTruthy();
    expect(screen.getByText('On hand -1,200, Damaged -1,200')).toBeTruthy();
    expect(screen.getByText('Damaged +2')).toBeTruthy();
    expect(screen.getAllByText('Broken · by Ravi')).toHaveLength(2);
    expect(screen.getAllByText(/1 Jan 2027, 1:30/i)).toHaveLength(3); // 20:00 UTC on 31 December
  });

  it('keeps the filters in the address and starts at page 1', async () => {
    await open({
      'get /stock-movements?variantId=11&page=3': historyOf([entry], { page: 3, total: 60 }),
      'get /stock-movements?type=DAMAGE&variantId=11': historyOf([]),
      'get /stock-movements?type=DAMAGE&variantId=11&from=2026-12-31T00%3A00%3A00%2B05%3A30': historyOf([entry]),
    }, { query: '?variantId=11&page=3' });
    await screen.findByText('60 changes');
    await userEvent.selectOptions(screen.getByLabelText('Type'), 'Damage');
    await screen.findByText('No change matches these filters.');
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '0020-12-31' } }); // the year is half typed
    expect(currentPath()).toBe('/admin/stock-history?type=DAMAGE&variantId=11');
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-12-31' } });
    await screen.findByText('1 change');
    expect(currentPath()).toBe('/admin/stock-history?type=DAMAGE&variantId=11&from=2026-12-31');
    await userEvent.click(screen.getByRole('link', { name: 'Clear filters' }));
    expect(screen.getByLabelText('From').value).toBe('');
  });

  it('says that "To" is ignored if it is before "From"', async () => {
    await open({ 'get /stock-movements?from=2026-12-31T00%3A00%3A00%2B05%3A30': historyOf([]) }, { query: '?from=2026-12-31&to=2026-12-30' });
    await screen.findByText(/so “To” is ignored/);
  });

  it('warehouse staff can read it but get no warehouse filter', async () => {
    await open({}, { role: 'WAREHOUSE_STAFF' });
    await screen.findByText('Damaged +2');
    expect(screen.queryByLabelText('Warehouse')).toBeNull();
  });
});

describe('days', () => {
  it.each([
    ['from=2026-12-31&to=2026-12-31', '?from=2026-12-31T00:00:00+05:30&to=2027-01-01T00:00:00+05:30'], // the whole day
    ['to=2028-02-28', '?to=2028-02-29T00:00:00+05:30'],
    ['from=2026-02-30', ''], ['from=31-12-2026', ''], ['from=1999-01-01', ''], ['type=constructor&warehouseId=x', ''],
  ])('%s → %s', (query, expected) => expect(apiQuery(query)).toBe(expected));
});
