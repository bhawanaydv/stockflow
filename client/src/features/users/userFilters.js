import { readPage, readStatus } from '../catalogue/productFilters.js';
import { ROLE_LABELS } from '../auth/roles.js';

// The filters of the user list, kept in the address like those of the product list.
export function readUserFilters(params) {
  const role = params.get('role');
  return {
    search: (params.get('search') ?? '').trim().slice(0, 100),
    role: Object.hasOwn(ROLE_LABELS, role ?? '') ? role : '',
    isActive: readStatus(params),
    page: readPage(params),
  };
}
