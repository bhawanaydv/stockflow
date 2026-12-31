import { z } from 'zod';

// Validation pieces shared by several modules.

export const id = z.coerce.number().int().positive().max(2_147_483_647);

export const pageFields = {
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
};

// Usage: schema.partial().refine(...notEmpty)
export const notEmpty = [(value) => Object.keys(value).length > 0, 'Send at least one field to change'];

// PostgreSQL cannot store a NUL character or half of a surrogate pair.
const isStorable = (value) => !value.includes('\0') && value.isWellFormed();

export const longText = (max) =>
  z.string().trim().min(1, 'is required').max(max).refine(isStorable, 'contains characters that are not allowed');

// One line: line breaks and repeated spaces become one space.
export const text = (max) =>
  z.string().transform((value) => value.replace(/\s+/g, ' ')).pipe(longText(max));

export const searchText = z.string().trim().max(100).refine(isStorable, 'contains characters that are not allowed');
