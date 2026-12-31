import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createCatalogueApp } from '../support/catalogue.js';

let api;
let product;
beforeAll(async () => {
  api = await createCatalogueApp(inject('testDatabase'));
  const category = await api.createCategory('Clothing');
  product = await api.createProduct({ categoryId: category.id });
  await api.prisma.productVariant.updateMany({ data: { averageCost: '220.5' } });
});
afterAll(() => api?.stop());

const reads = [['get', '/categories'], ['get', '/products'], ['get', '/products/:id']];
// The empty body or unknown id is on purpose: 400 or 404 means "allowed in".
const writes = [
  ['post', '/categories'], ['patch', '/categories/999'], ['delete', '/categories/999'],
  ['post', '/products'], ['patch', '/products/999'], ['delete', '/products/999'], ['put', '/products/999/images'],
  ['post', '/products/999/variants'], ['patch', '/products/999/variants/999'], ['delete', '/products/999/variants/999'],
];
const statusOf = async ([method, path], role) => (await api.send(method, path.replace(':id', product.id), undefined, role)).status;

describe('catalogue access', () => {
  it.each([...reads, ...writes])('%s %s needs a login', async (...endpoint) => {
    expect(await statusOf(endpoint, null)).toBe(401);
  });

  it.each([
    ['ADMIN', true, true], ['INVENTORY_MANAGER', true, true], ['WAREHOUSE_STAFF', true, false], ['CUSTOMER', false, false],
  ])('%s: may read %s, may write %s', async (role, mayRead, mayWrite) => {
    for (const endpoint of reads) expect(await statusOf(endpoint, role), endpoint.join(' ')).toBe(mayRead ? 200 : 403);
    for (const endpoint of writes) {
      const status = await statusOf(endpoint, role);
      if (mayWrite) expect([400, 404], endpoint.join(' ')).toContain(status);
      else expect(status, endpoint.join(' ')).toBe(403);
    }
  });

  it('only Admin and Inventory Manager receive the average cost', async () => {
    const detail = async (role) => (await api.send('get', `/products/${product.id}`, undefined, role)).body.data.product;
    expect((await detail('ADMIN')).variants[0].averageCost).toBe('220.5000');
    expect((await detail('INVENTORY_MANAGER')).variants[0].averageCost).toBe('220.5000');
    const forStaff = await detail('WAREHOUSE_STAFF');
    expect(forStaff.variants[0]).toMatchObject({ sku: product.variants[0].sku, price: '499.00' });
    expect(JSON.stringify(forStaff)).not.toMatch(/cost|220\.5/i);
    for (const path of ['/products', '/categories']) {
      expect((await api.send('get', path, undefined, 'WAREHOUSE_STAFF')).text).not.toMatch(/cost|220\.5/i);
    }
  });
});
