import { z } from 'zod';
import { id, longText, notEmpty, pageFields, searchText, text } from '../../utils/schemas.js';
import { toSlug } from '../../utils/slug.js';

const MAX_ATTRIBUTES = 5;
const MAX_IMAGES = 6;

const productName = text(120).refine((value) => toSlug(value) !== '', 'must contain an English letter or a digit');

export const sku = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9-]{3,40}$/, 'must have 3 to 40 letters (A-Z), digits or hyphens');

// Text, not a number: JavaScript numbers cannot hold every decimal amount exactly.
// "499", "499.5" and "0499.50" all become the same form, for example "499.50".
export const price = z
  .string('must be text such as "499.00"')
  .trim()
  .regex(/^\d{1,7}(\.\d{1,2})?$/, 'must be an amount such as 499.00, at most 9999999.99')
  .refine((value) => Number(value) > 0, 'must be greater than zero')
  .transform((value) => {
    const [rupees, paise = ''] = value.split('.');
    return `${Number(rupees)}.${paise.padEnd(2, '0')}`;
  });

// Example: { "color": "Blue", "size": "M" }
export const attributes = z
  .record(z.string().regex(/^[A-Za-z][A-Za-z0-9 ]{0,29}$/, 'is not a valid attribute name'), text(50))
  .refine((value) => Object.keys(value).length <= MAX_ATTRIBUTES, `must have at most ${MAX_ATTRIBUTES} entries`)
  .refine((value) => {
    const names = Object.keys(value).map((name) => name.trim().toLowerCase());
    return new Set(names).size === names.length;
  }, 'must not repeat a name');

// The server only stores the address. It never opens it, so it cannot be used to reach
// other machines in our network.
export const imageUrl = z
  .string()
  .trim()
  .max(2048)
  .regex(/^https:\/\//i, 'must start with https://')
  .transform((value, ctx) => {
    const url = URL.parse(value);
    if (url && !url.username && !url.password) return url.href;
    ctx.addIssue(url ? 'must not contain a user name or password' : 'is not a valid URL');
    return z.NEVER;
  });

const variant = { name: text(80), attributes, price };

export const productIdSchema = z.object({ id });
export const variantIdSchema = z.object({ id, variantId: id });

export const listProductsSchema = z.object({
  ...pageFields,
  search: searchText.optional(),
  categoryId: id.optional(),
  isActive: z.stringbool().optional(),
  sort: z.enum(['newest', 'name']).default('newest'),
});

// strictObject rejects unknown fields, for example "slug" or "averageCost".
export const createVariantSchema = z.strictObject({ sku, ...variant, attributes: attributes.default({}) });

export const updateVariantSchema = z
  .strictObject({ ...variant, isActive: z.boolean() })
  .partial()
  .refine(...notEmpty);

export const createProductSchema = z.strictObject({
  categoryId: id,
  name: productName,
  description: longText(5000),
  variant: createVariantSchema, // the first one; a product always has at least one
});

export const updateProductSchema = z
  .strictObject({ categoryId: id, name: productName, description: longText(5000), isActive: z.boolean() })
  .partial()
  .refine(...notEmpty);

export const replaceImagesSchema = z.strictObject({
  images: z
    .array(imageUrl)
    .max(MAX_IMAGES, `must have at most ${MAX_IMAGES} images`)
    .refine((urls) => new Set(urls).size === urls.length, 'must not contain the same image twice'),
});
