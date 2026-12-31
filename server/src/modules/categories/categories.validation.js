import { z } from 'zod';
import { id, notEmpty, text } from '../../utils/schemas.js';
import { toSlug } from '../../utils/slug.js';

const name = text(60).refine((value) => toSlug(value) !== '', 'must contain an English letter or a digit');

export const categoryIdSchema = z.object({ id });
export const createCategorySchema = z.strictObject({ name });
export const updateCategorySchema = z.strictObject({ name, isActive: z.boolean() }).partial().refine(...notEmpty);
