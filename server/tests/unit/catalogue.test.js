import { describe, expect, it } from 'vitest';
import {
  createProductSchema, createVariantSchema, imageUrl, listProductsSchema, price, replaceImagesSchema, sku,
  updateProductSchema, updateVariantSchema,
} from '../../src/modules/products/products.validation.js';
import { createCategorySchema } from '../../src/modules/categories/categories.validation.js';
import { auditCatalogue, findChanges } from '../../src/utils/audit.js';
import { containsText } from '../../src/utils/search.js';
import { toSlug } from '../../src/utils/slug.js';

const accepts = (schema, value) => schema.safeParse(value).success;
const variant = { sku: 'TSH-1', name: 'One', price: '499.00' };
const product = { categoryId: 1, name: 'Shirt', description: 'Text', variant };

describe('price', () => {
  it.each([['499', '499.00'], ['499.5', '499.50'], ['0499.05', '499.05'], ['0.01', '0.01'], ['9999999.99', '9999999.99']])(
    '%s becomes %s', (input, output) => expect(price.parse(input)).toBe(output),
  );
  it.each(['0', '0.00', '-1', '1.999', '10000000', '1e3', '1,000', '', 'abc', '.5', 499, null])(
    'rejects %j', (value) => expect(accepts(price, value)).toBe(false),
  );
});

describe('SKU', () => {
  it('is trimmed and uppercase', () => expect(sku.parse(' tsh-blu-m ')).toBe('TSH-BLU-M'));
  it.each(['AB', 'A'.repeat(41), 'TSH BLU', 'TSH_BLU', 'टी-शर्ट', ''])(
    'rejects %j', (value) => expect(accepts(sku, value)).toBe(false),
  );
  it('cannot be changed', () => expect(accepts(updateVariantSchema, { sku: 'NEW-1' })).toBe(false));
});

describe('attributes', () => {
  const withAttributes = (attributes) => accepts(createVariantSchema, { ...variant, attributes });
  it('may be left out', () => expect(createVariantSchema.parse(variant).attributes).toEqual({}));
  it('accepts names and values', () => expect(withAttributes({ color: 'Blue', packSize: '10' })).toBe(true));
  it.each([
    [{ color: '' }], [{ '': 'x' }], [{ color: 5 }], [{ color: { a: 'b' } }], [{ color: 'x'.repeat(51) }],
    [{ Color: 'Blue', color: 'Red' }], [{ a: '1', b: '2', c: '3', d: '4', e: '5', f: '6' }], [['Blue']],
  ])('rejects %j', (value) => expect(withAttributes(value)).toBe(false));
  it('drops __proto__', () => {
    const attributes = JSON.parse('{"__proto__": {"a": "b"}, "color": "Blue"}');
    const parsed = createVariantSchema.parse({ ...variant, attributes }).attributes;
    expect(Object.keys(parsed)).toEqual(['color']);
    expect(parsed.a).toBeUndefined();
  });
});

describe('image URL', () => {
  it('accepts https', () => expect(imageUrl.parse('https://cdn.example.com/a.png?w=400')).toBe('https://cdn.example.com/a.png?w=400'));
  it.each([
    'http://example.com/a.png', 'javascript:alert(1)', 'data:image/png;base64,AAAA', '//example.com/a.png', 'https://',
    'https://user:pass@example.com/a.png', 'https://user@example.com/a.png', '',
    `https://example.com/${'a'.repeat(2048)}`,
  ])('rejects %s', (value) => expect(accepts(imageUrl, value)).toBe(false));

  const urls = (count) => Array.from({ length: count }, (_, i) => `https://example.com/${i}.png`);
  it.each([[0, true], [6, true], [7, false]])('%i images: %s', (count, allowed) => {
    expect(accepts(replaceImagesSchema, { images: urls(count) })).toBe(allowed);
  });
  it('rejects the same image twice', () => {
    expect(accepts(replaceImagesSchema, { images: ['https://example.com/a', 'https://EXAMPLE.com/a'] })).toBe(false);
  });
});

describe('product and category input', () => {
  it('accepts a valid product', () => expect(accepts(createProductSchema, product)).toBe(true));
  it.each([
    [{ slug: 'x' }], [{ isActive: false }], [{ variant: undefined }], [{ variant: { ...variant, averageCost: '1' } }],
    [{ name: '' }], [{ name: 'टी-शर्ट' }], [{ name: 'a\0b' }], [{ description: '\ud800' }], [{ categoryId: 0 }],
  ])('rejects %j', (change) => expect(accepts(createProductSchema, { ...product, ...change })).toBe(false));
  it.each([[{}], [{ slug: 'x' }], [{ averageCost: '1.00' }]])('an update rejects %j', (body) => {
    expect(accepts(updateProductSchema, body)).toBe(false);
    expect(accepts(updateVariantSchema, body)).toBe(false);
  });
  it('joins repeated spaces in names', () => {
    expect(createCategorySchema.parse({ name: ' Home \n  Decor ' }).name).toBe('Home Decor');
  });
  it('has safe list defaults and limits', () => {
    expect(listProductsSchema.parse({})).toEqual({ page: 1, pageSize: 20, sort: 'newest' });
    for (const query of [{ pageSize: '101' }, { page: '0' }, { sort: 'averageCost' }, { isActive: 'maybe' }, { search: ['a', 'b'] }]) {
      expect(accepts(listProductsSchema, query), JSON.stringify(query)).toBe(false);
    }
  });
});

describe('helpers', () => {
  it.each([['Cotton T-Shirt', 'cotton-t-shirt'], ['  Café & Mug (Blue)! ', 'cafe-mug-blue'], ['टी-शर्ट', '']])(
    'slug of %j is %j', (name, slug) => expect(toSlug(name)).toBe(slug),
  );
  it('search treats %, _ and \\ as normal characters', () => {
    expect(containsText('5%_\\').contains).toBe('5\\%\\_\\\\');
  });
  it('findChanges keeps only what differs', () => {
    const before = { name: 'A', price: '1.00', attributes: { a: '1', b: '2' }, averageCost: '9' };
    expect(findChanges(before, { name: 'A', price: '2.00', attributes: { b: '2', a: '1' } }))
      .toEqual({ before: { price: '1.00' }, after: { price: '2.00' } });
    expect(findChanges(before, { name: 'A' })).toBeNull();
  });
});

describe('audit data', () => {
  const row = {
    id: 5, categoryId: 1, productId: 2, sku: 'SECRET-SKU', name: 'SECRET', slug: 'secret', description: 'SECRET',
    attributes: { SECRET: 'SECRET' }, images: ['https://example.com/SECRET.png?key=SECRET'],
    price: '499.00', averageCost: '123.4567', isActive: true,
  };
  const safe = { categoryId: 1, productId: 2, price: '499.00', isActive: true, imageCount: 1, attributeCount: 1 };
  const entry = { userId: 9, action: 'TEST', entityType: 'ProductVariant', entityId: 5 };

  // Returns what would be saved, without a database.
  function saved(change) {
    let data;
    auditCatalogue({ auditLog: { create: (query) => { data = query.data; } } }, { ...entry, ...change });
    return data;
  }

  it('of a whole row holds only the allowed values, never the SKU or other text', () => {
    expect(saved({ after: row })).toEqual({ ...entry, oldData: undefined, newData: safe });
    expect(saved({ before: row })).toEqual({ ...entry, oldData: safe, newData: undefined });
  });

  it('of an update names the changed fields without their text', () => {
    const changes = findChanges(row, { name: 'SECRET 2', description: 'SECRET 2', price: '700.00', images: [] });
    expect(saved(changes)).toEqual({
      ...entry,
      oldData: { price: '499.00', imageCount: 1 },
      newData: { changedFields: ['name', 'description', 'price', 'images'], price: '700.00', imageCount: 0 },
    });
  });
});
