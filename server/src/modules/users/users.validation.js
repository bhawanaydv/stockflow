import { z } from 'zod';
import { MAX_PASSWORD_BYTES } from '../../utils/password.js';

export const name = z.string().trim().min(1, 'is required').max(100);
export const email = z.string().trim().toLowerCase().max(254).pipe(z.email('is not a valid email'));
export const newPassword = z
  .string()
  .min(8, 'must have at least 8 characters')
  .refine((value) => Buffer.byteLength(value) <= MAX_PASSWORD_BYTES, `must be at most ${MAX_PASSWORD_BYTES} bytes`);
export const phone = z.string().trim().regex(/^\+?\d{10,15}$/, 'must have 10 to 15 digits');

const id = z.coerce.number().int().positive().max(2_147_483_647);
const staffRole = z.enum(['ADMIN', 'INVENTORY_MANAGER', 'WAREHOUSE_STAFF']);
const notEmpty = [(value) => Object.keys(value).length > 0, 'Send at least one field to change'];

// strictObject rejects unknown fields, so nobody can slip in "role" or "isActive".
export const updateMeSchema = z.strictObject({ name, phone: phone.nullable() }).partial().refine(...notEmpty);

export const changePasswordSchema = z.strictObject({
  currentPassword: z.string().min(1, 'is required').max(1000),
  newPassword,
});

export const userIdSchema = z.object({ id });

export const listUsersSchema = z.object({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
  role: z.enum(['ADMIN', 'INVENTORY_MANAGER', 'WAREHOUSE_STAFF', 'CUSTOMER']).optional(),
  isActive: z.stringbool().optional(),
});

export const createStaffSchema = z.strictObject({
  name,
  email,
  password: newPassword,
  phone: phone.optional(),
  role: staffRole,
  warehouseId: id.nullable().optional(),
});

export const updateUserSchema = z
  .strictObject({ role: staffRole, warehouseId: id.nullable(), isActive: z.boolean() })
  .partial()
  .refine(...notEmpty);

export const resetPasswordSchema = z.strictObject({ password: newPassword });
