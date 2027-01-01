// The filters of the product list live in the address, so reload, Back and shared links keep
// them. The API uses the same names. Anything invalid in the address counts as "not set".

const isId = (value) => /^[1-9]\d{0,8}$/.test(value ?? '');

export const readId = (params, name) => (isId(params.get(name)) ? params.get(name) : '');
export const readPage = (params) => (isId(params.get('page')) ? Math.min(Number(params.get('page')), 100_000) : 1);
export const readStatus = (params) => (['true', 'false'].includes(params.get('isActive')) ? params.get('isActive') : '');

export function readFilters(params) {
  return {
    search: (params.get('search') ?? '').trim().slice(0, 100),
    categoryId: readId(params, 'categoryId'),
    isActive: readStatus(params),
    sort: params.get('sort') === 'name' ? 'name' : '',
    page: readPage(params),
  };
}

// Returns "?search=mug&page=2", or '' if everything is at its default.
export function toQuery({ page, ...filters }) {
  const set = Object.entries(filters).filter(([, value]) => value);
  if (page > 1) set.push(['page', page]);
  return set.length > 0 ? `?${new URLSearchParams(set)}` : '';
}
