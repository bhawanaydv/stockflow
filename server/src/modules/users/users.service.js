import { prisma } from '../../config/database.js';
import { AppError } from '../../utils/AppError.js';
import { audit as writeAudit } from '../../utils/audit.js';
import { hashPassword, verifyPassword } from '../../utils/password.js';
import { containsText } from '../../utils/search.js';
import { publicUserFields } from './users.fields.js';

const UNIQUE_VIOLATION = 'P2002';
const FIRST_ADMIN_LOCK = 'stockflow-first-admin';

const accessOf = ({ role, warehouseId, isActive }) => ({ role, warehouseId, isActive });

function audit(tx, userId, action, entityId, changes = {}) {
  return writeAudit(tx, { userId, action, entityType: 'User', entityId, ...changes });
}

// Creates a user and turns a duplicate email into a clear error.
export async function insertUser(tx, data) {
  try {
    return await tx.user.create({ data, select: { ...publicUserFields, tokenVersion: true } });
  } catch (err) {
    if (err.code === UNIQUE_VIOLATION) {
      throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists');
    }
    throw err;
  }
}

// Warehouse staff must have an active warehouse; other roles must not have one.
// FOR SHARE: the warehouse cannot be deactivated or deleted until this user is saved. Lock
// users before the warehouse, never after it (see inventory/stockChange.js).
async function checkWarehouse(tx, role, warehouseId) {
  if (role !== 'WAREHOUSE_STAFF') {
    if (warehouseId) {
      throw new AppError(400, 'INVALID_WAREHOUSE', 'Only warehouse staff can be assigned to a warehouse');
    }
    return null;
  }
  const [warehouse] = warehouseId
    ? await tx.$queryRaw`SELECT id, is_active FROM warehouses WHERE id = ${warehouseId} FOR SHARE`
    : [];
  if (!warehouse?.is_active) {
    throw new AppError(400, 'INVALID_WAREHOUSE', 'Warehouse staff need an active warehouse');
  }
  return warehouse.id;
}

async function findUser(tx, id) {
  const user = await tx.user.findUnique({ where: { id }, select: publicUserFields });
  if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
  return user;
}

export async function listUsers({ page, pageSize, search, role, isActive }) {
  const where = { role, isActive };
  if (search) {
    where.OR = [{ name: containsText(search) }, { email: containsText(search) }];
  }
  const [users, total] = await prisma.$transaction([
    prisma.user.findMany({
      where, select: publicUserFields, orderBy: { id: 'asc' }, skip: (page - 1) * pageSize, take: pageSize,
    }),
    prisma.user.count({ where }),
  ]);
  return { users, page, pageSize, total };
}

export function updateMe(userId, changes) {
  return prisma.user.update({ where: { id: userId }, data: changes, select: publicUserFields });
}

// Returns the user with the new tokenVersion. Every older token stops working.
export async function changeOwnPassword({ id, tokenVersion }, { currentPassword, newPassword }) {
  const { passwordHash } = await prisma.user.findUniqueOrThrow({ where: { id }, select: { passwordHash: true } });
  if (!(await verifyPassword(currentPassword, passwordHash))) {
    throw new AppError(400, 'WRONG_PASSWORD', 'Current password is not correct');
  }
  if (currentPassword === newPassword) {
    throw new AppError(400, 'SAME_PASSWORD', 'New password must be different from the current one');
  }

  const newHash = await hashPassword(newPassword);
  // Matching the old hash and version means an admin reset made meanwhile is not overwritten.
  const { count } = await prisma.user.updateMany({
    where: { id, tokenVersion, passwordHash, isActive: true },
    data: { passwordHash: newHash, mustChangePassword: false, tokenVersion: { increment: 1 } },
  });
  if (count === 0) throw new AppError(401, 'UNAUTHENTICATED', 'Please log in');
  return { id, tokenVersion: tokenVersion + 1 };
}

export async function createStaff(actorId, { password, ...input }) {
  const passwordHash = await hashPassword(password);
  return prisma.$transaction(async (tx) => {
    const warehouseId = await checkWarehouse(tx, input.role, input.warehouseId);
    // The admin knows this password, so the new user has to replace it.
    const { tokenVersion, ...user } = await insertUser(tx, {
      ...input, warehouseId, passwordHash, mustChangePassword: true,
    });
    await audit(tx, actorId, 'USER_CREATED', user.id, { newData: accessOf(user) });
    return user;
  });
}

export async function updateUser(actorId, id, changes) {
  return prisma.$transaction(async (tx) => {
    // Locking all active admins makes two admins who remove each other take turns.
    // NO KEY: audit entries refer to the admin who acts, and a plain FOR UPDATE would block
    // them, which can end in a deadlock with a password reset.
    const admins = await tx.$queryRaw`
      SELECT id FROM users WHERE role = 'ADMIN' AND is_active ORDER BY id FOR NO KEY UPDATE`;
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${id} FOR NO KEY UPDATE`;
    const before = await findUser(tx, id);

    if (before.role === 'CUSTOMER' && (changes.role || changes.warehouseId)) {
      throw new AppError(409, 'CUSTOMER_ACCOUNT', 'A customer account cannot become a staff account');
    }

    const after = { ...accessOf(before), ...changes };
    const accessChanged = after.role !== before.role || after.warehouseId !== before.warehouseId;
    const reactivated = !before.isActive && after.isActive;
    // Also when reactivated: the warehouse may have been closed while the account was inactive.
    if (accessChanged || reactivated) {
      // Moving away from warehouse staff clears the old warehouse automatically.
      const requested = after.role === 'WAREHOUSE_STAFF' ? after.warehouseId : changes.warehouseId;
      after.warehouseId = await checkWarehouse(tx, after.role, requested);
    }

    const wasActiveAdmin = before.role === 'ADMIN' && before.isActive;
    const staysActiveAdmin = after.role === 'ADMIN' && after.isActive;
    if (wasActiveAdmin && !staysActiveAdmin && admins.length === 1) {
      throw new AppError(409, 'LAST_ADMIN', 'At least one active admin is required');
    }
    if (!accessChanged && after.isActive === before.isActive) return before;

    const deactivated = before.isActive && !after.isActive;
    const user = await tx.user.update({
      where: { id },
      // Old tokens must stay invalid even if the account is activated again later.
      data: { ...after, ...(deactivated && { tokenVersion: { increment: 1 } }) },
      select: publicUserFields,
    });
    await audit(tx, actorId, 'USER_ACCESS_CHANGED', id, { oldData: accessOf(before), newData: accessOf(user) });
    return user;
  });
}

export async function resetStaffPassword(actorId, id, password) {
  if (actorId === id) {
    throw new AppError(409, 'OWN_ACCOUNT', 'Use "change password" for your own account');
  }
  const passwordHash = await hashPassword(password);
  await prisma.$transaction(async (tx) => {
    const user = await findUser(tx, id);
    if (user.role === 'CUSTOMER') {
      throw new AppError(409, 'CUSTOMER_ACCOUNT', 'Only staff passwords can be reset');
    }
    await tx.user.update({
      where: { id },
      data: { passwordHash, mustChangePassword: true, tokenVersion: { increment: 1 } },
    });
    await audit(tx, actorId, 'USER_PASSWORD_RESET', id);
  });
}

export async function adminExists(tx = prisma) {
  return (await tx.user.count({ where: { role: 'ADMIN' } })) > 0;
}

// Used only by scripts/createAdmin.js. Never changes an account that already exists.
export async function createFirstAdmin({ name, email, password }) {
  const passwordHash = await hashPassword(password);
  return prisma.$transaction(async (tx) => {
    // If two people run the script together, the second waits here and then finds an admin.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${FIRST_ADMIN_LOCK}))`;
    if (await adminExists(tx)) {
      throw new AppError(409, 'ADMIN_EXISTS', 'An admin already exists. Nothing was changed.');
    }
    const user = await insertUser(tx, { name, email, passwordHash, role: 'ADMIN' });
    await audit(tx, null, 'FIRST_ADMIN_CREATED', user.id, { newData: accessOf(user) });
    return user;
  });
}
