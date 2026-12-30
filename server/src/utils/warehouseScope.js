import { AppError } from './AppError.js';

// Prisma filter for the warehouse data a user may see or change.
// `user` must be req.user, which authenticate() loads from the database.
//
// Always combine it with AND, so a filter sent by the client cannot replace it:
//   where: { AND: [clientFilters, warehouseScope(req.user)] }
export function warehouseScope(user) {
  if (user.role === 'ADMIN' || user.role === 'INVENTORY_MANAGER') return {};
  // Check the id: Prisma treats { warehouseId: undefined } as "no filter" and returns everything.
  if (user.role === 'WAREHOUSE_STAFF' && Number.isInteger(user.warehouseId)) {
    return { warehouseId: user.warehouseId };
  }
  throw new AppError(403, 'FORBIDDEN', 'You do not have access to warehouse data');
}
