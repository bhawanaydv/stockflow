import { StockMovementType } from '@prisma/client';
import { z } from 'zod';
import { id, pageFields, searchText } from '../../utils/schemas.js';
import { COUNT_REASONS, DAMAGE_REASONS, WRITE_OFF_REASONS } from './reasons.js';

const MAX_UNITS = 1_000_000;

// Request bodies need real numbers: with coercion, an empty field would silently become 0.
const bodyId = z.int().positive().max(2_147_483_647);
const units = z.int().min(0).max(MAX_UNITS);
const quantity = z.int().min(1).max(MAX_UNITS);

const target = {
  warehouseId: bodyId,
  variantId: bodyId,
  // The stockVersion that was on the screen. 0 = this variant never had stock here.
  expectedVersion: z.int().min(0).max(2_147_483_647),
};

export const countSchema = z
  .strictObject({ ...target, countedOnHand: units, countedDamaged: units, reason: z.enum(COUNT_REASONS) })
  .refine((count) => count.countedDamaged <= count.countedOnHand, {
    path: ['countedDamaged'], message: 'cannot be more than the units on hand',
  });

export const damageSchema = z.strictObject({ ...target, quantity, reason: z.enum(DAMAGE_REASONS) });
// Strict, so a staff member who sends a warehouseId gets an error instead of being ignored.
export const staffDamageSchema = damageSchema.omit({ warehouseId: true });

export const writeOffSchema = z.strictObject({ ...target, quantity, reason: z.enum(WRITE_OFF_REASONS) });

export const inventoryIdSchema = z.object({ id });
export const thresholdSchema = z.strictObject({ reorderThreshold: units });

export const listInventorySchema = z.object({
  ...pageFields,
  search: searchText.optional(),
  warehouseId: id.optional(),
  variantId: id.optional(),
  lowStock: z.stringbool().optional(),
});

// Times need an offset ("2026-12-31T00:00:00+05:30"), because "a day" depends on the time zone.
const time = z.iso.datetime({ offset: true }).transform((value) => new Date(value));

export const listMovementsSchema = z
  .object({
    ...pageFields,
    warehouseId: id.optional(),
    variantId: id.optional(),
    type: z.enum(StockMovementType).optional(),
    from: time.optional(), // included
    to: time.optional(), // not included
  })
  .refine(({ from, to }) => !from || !to || from < to, { path: ['to'], message: 'must be later than from' });
