import { readId, readPage, toQuery } from '../catalogue/productFilters.js';
import { MOVEMENT_LABELS } from './options.js';

// The filters of the stock list and the history, kept in the address like those of the products.

export function readStockFilters(params) {
  return {
    search: (params.get('search') ?? '').trim().slice(0, 100),
    warehouseId: readId(params, 'warehouseId'),
    variantId: readId(params, 'variantId'),
    lowStock: params.get('lowStock') === 'true' ? 'true' : '',
    page: readPage(params),
  };
}

// A real day from 2000 on, such as "2026-12-31". While a year is typed, browsers report
// "0002" and "0020" first.
export function isDay(value) {
  const date = new Date(`${value}T00:00:00Z`);
  return /^20\d\d-\d\d-\d\d$/.test(value) && !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

export function readHistoryFilters(params) {
  const readDay = (name) => (isDay(params.get(name) ?? '') ? params.get(name) : '');
  const type = params.get('type') ?? '';
  return {
    type: Object.hasOwn(MOVEMENT_LABELS, type) ? type : '',
    warehouseId: readId(params, 'warehouseId'),
    variantId: readId(params, 'variantId'),
    from: readDay('from'),
    to: readDay('to'),
    page: readPage(params),
  };
}

export const isWrongOrder = ({ from, to }) => Boolean(from && to && to < from);

function dayAfter(day) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

// The API wants times with an offset and does not include `to`; people expect the day they
// chose to be included.
export function toHistoryQuery(filters) {
  const startOf = (day) => `${day}T00:00:00+05:30`;
  return toQuery({
    ...filters,
    from: filters.from && startOf(filters.from),
    to: filters.to && !isWrongOrder(filters) ? startOf(dayAfter(filters.to)) : '',
  });
}
