import { z } from 'zod';
import { id, notEmpty, text } from '../../utils/schemas.js';

const code = z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,10}$/, 'must have 2 to 10 letters A-Z or digits');
const details = {
  name: text(100),
  addressLine: text(200),
  city: text(100),
  state: text(100),
  pincode: z.string().trim().regex(/^[1-9]\d{5}$/, 'must have 6 digits'),
};

export const warehouseIdSchema = z.object({ id });
export const createWarehouseSchema = z.strictObject({ code, ...details });
// No code here: it is printed on labels and documents, so it never changes.
export const updateWarehouseSchema = z
  .strictObject({ ...details, isActive: z.boolean() }).partial().refine(...notEmpty);
