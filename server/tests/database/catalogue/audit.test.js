import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { createCatalogueApp } from '../support/catalogue.js';

let api;
let db;
let category;
let product;
let variant;
beforeAll(async () => {
  api = await createCatalogueApp(inject('testDatabase'));
  db = await api.connect();
  await db.query(`CREATE FUNCTION refuse() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'refused'; END $$`);
});
afterAll(() => api?.stop());
// Every text a user can type contains this word. It must never reach the audit log.
const SECRET = 'TopSecretToken';
const image = (name) => `https://example.com/${SECRET}/${name}.png?key=${SECRET}#${SECRET}`;
const variantInput = (sku, values) => api.variantInput({
  sku, name: `${SECRET} variant`, attributes: { [`${SECRET} ${sku.length}`]: `${SECRET} ${sku}` }, ...values,
});

beforeEach(async () => {
  await api.clear();
  category = await api.createCategory(`${SECRET} category`);
  product = await api.createProduct({
    categoryId: category.id, name: `${SECRET} product`, description: `Password: ${SECRET}`, variant: variantInput('SKU-A'),
  });
  variant = await api.addVariant(product.id, variantInput('SKU-B'));
  await api.send('put', `/products/${product.id}/images`, { images: [image('old')] });
  await api.prisma.productVariant.updateMany({ data: { averageCost: '123.4567' } });
  await api.prisma.auditLog.deleteMany();
});

const variantData = { productId: expect.any(Number), price: '499.00', isActive: true, attributeCount: 1 };
// Every request that changes the catalogue, and exactly what the audit log must hold for it:
// [action, oldData, newData].
const changes = {
  'create category': [
    () => ['post', '/categories', { name: `${SECRET} new` }], () => [['CATEGORY_CREATED', null, { isActive: true }]],
  ],
  'update category': [
    () => ['patch', `/categories/${category.id}`, { name: `${SECRET} new`, isActive: false }],
    () => [['CATEGORY_UPDATED', { isActive: true }, { changedFields: ['name', 'isActive'], isActive: false }]],
  ],
  'delete category': [
    () => ['delete', `/categories/${category.id}`],
    () => [['CATEGORY_DELETED', { isActive: true }, null]],
    () => api.prisma.$transaction([api.prisma.productVariant.deleteMany(), api.prisma.product.deleteMany()]),
  ],
  'create product': [
    () => ['post', '/products', {
      categoryId: category.id, name: `${SECRET} new`, description: SECRET, variant: variantInput('SKU-C'),
    }],
    () => [
      ['PRODUCT_CREATED', null, { categoryId: category.id, isActive: true }],
      ['VARIANT_CREATED', null, variantData],
    ],
  ],
  'update product': [
    () => ['patch', `/products/${product.id}`, { name: `${SECRET} new`, description: `${SECRET} new` }],
    () => [['PRODUCT_UPDATED', {}, { changedFields: ['name', 'description'] }]],
  ],
  'replace images': [
    () => ['put', `/products/${product.id}/images`, { images: [image('a'), image('b')] }],
    () => [['PRODUCT_IMAGES_CHANGED', { imageCount: 1 }, { changedFields: ['images'], imageCount: 2 }]],
  ],
  'delete product': [
    () => ['delete', `/products/${product.id}`],
    () => [
      ['VARIANT_DELETED', variantData, null],
      ['VARIANT_DELETED', variantData, null],
      ['PRODUCT_DELETED', { categoryId: category.id, isActive: true, imageCount: 1 }, null],
    ],
  ],
  'add variant': [
    () => ['post', `/products/${product.id}/variants`, variantInput('SKU-C')],
    () => [['VARIANT_CREATED', null, variantData]],
  ],
  'update variant': [
    () => ['patch', `/products/${product.id}/variants/${variant.id}`, {
      name: `${SECRET} new`, attributes: { a: SECRET, b: SECRET }, price: '700',
    }],
    () => [[
      'VARIANT_UPDATED',
      { price: '499.00', attributeCount: 1 },
      { changedFields: ['name', 'attributes', 'price'], price: '700.00', attributeCount: 2 },
    ]],
  ],
  'delete variant': [
    () => ['delete', `/products/${product.id}/variants/${variant.id}`],
    () => [['VARIANT_DELETED', variantData, null]],
  ],
};

async function catalogue() {
  const tables = {};
  for (const table of ['categories', 'products', 'product_variants', 'product_images', 'audit_logs']) {
    tables[table] = (await db.query(`SELECT * FROM ${table} ORDER BY id`)).rows;
  }
  return tables;
}

// Two ways to fail: the audit entry cannot be saved, or everything is written, the audit
// entry included, and then the transaction fails when it is about to be committed.
const failures = {
  'the audit entry cannot be saved': {
    create: ['CREATE TRIGGER refuse BEFORE INSERT ON audit_logs FOR EACH ROW EXECUTE FUNCTION refuse()'],
    drop: ['DROP TRIGGER refuse ON audit_logs'],
  },
  'the change fails at the very end': {
    create: ['categories', 'products', 'product_variants', 'product_images'].map((table) => `
      CREATE CONSTRAINT TRIGGER refuse AFTER INSERT OR UPDATE OR DELETE ON ${table}
      DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION refuse()`),
    drop: ['categories', 'products', 'product_variants', 'product_images'].map((table) => `DROP TRIGGER refuse ON ${table}`),
  },
};

describe.each(Object.entries(changes))('%s', (_, [makeRequest, expected, prepare]) => {
  it('is saved together with its audit entry, which holds safe values only', async () => {
    await prepare?.();
    const [method, path, body] = makeRequest();
    const res = await api.send(method, path, body, 'INVENTORY_MANAGER');
    expect(res.status).toBeLessThan(300);
    const logs = await api.auditLogs();
    expect(logs.map(({ action, oldData, newData }) => [action, oldData, newData])).toEqual(expected());
    for (const log of logs) expect(log.userId).toBe(api.users.INVENTORY_MANAGER.id);
    // The slug is made from the name, so it is checked too: any letter case.
    expect(JSON.stringify(logs)).not.toMatch(new RegExp(`${SECRET}|sku|https|averageCost|123\\.4567|password`, 'i'));
  });

  it.each(Object.keys(failures))('saves nothing, not even an audit entry, if %s', async (failure) => {
    await prepare?.();
    const before = await catalogue();
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await db.query(failures[failure].create.join(';'));
    try {
      expect((await api.send(...makeRequest())).status).toBe(500);
    } finally {
      await db.query(failures[failure].drop.join(';'));
      log.mockRestore();
    }
    expect(await catalogue()).toEqual(before);
  });
});

describe('no audit entry', () => {
  it('for a request that changes nothing', async () => {
    await api.send('patch', `/products/${product.id}/variants/${variant.id}`, { price: '499' });
    await api.send('patch', `/products/${product.id}`, { name: product.name, description: `Password: ${SECRET}` });
    await api.send('patch', `/categories/${category.id}`, { isActive: true });
    await api.send('put', `/products/${product.id}/images`, { images: [image('old')] });
    expect(await api.auditLogs()).toEqual([]);
  });

  it('for a refused image URL with a login in it', async () => {
    const images = [`https://user:${SECRET}@example.com/a.png`];
    const res = await api.send('put', `/products/${product.id}/images`, { images });
    expect(res.status).toBe(400);
    expect(res.text).not.toContain(SECRET);
    expect(await api.auditLogs()).toEqual([]);
  });
});
