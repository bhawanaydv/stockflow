import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { createCatalogueApp } from '../support/catalogue.js';

let api;
beforeAll(async () => { api = await createCatalogueApp(inject('testDatabase')); });
afterAll(() => api?.stop());
beforeEach(() => api.clear());

const errorOf = (res) => [res.status, res.body.error?.code];

describe('categories', () => {
  it('creates, lists with product counts, renames without changing the slug, and deletes', async () => {
    const category = await api.createCategory('Home & Kitchen');
    expect(category).toMatchObject({ slug: 'home-kitchen', isActive: true });
    await api.createProduct({ categoryId: category.id });
    const empty = await api.createCategory('Books');
    const { categories } = (await api.send('get', '/categories')).body.data;
    expect(categories.map((c) => [c.name, c.productCount])).toEqual([['Books', 0], ['Home & Kitchen', 1]]);

    const renamed = await api.send('patch', `/categories/${category.id}`, { name: 'Kitchen' });
    expect(renamed.body.data.category).toMatchObject({ name: 'Kitchen', slug: 'home-kitchen' });
    expect((await api.send('delete', `/categories/${empty.id}`)).status).toBe(200);
    expect(await api.prisma.category.count()).toBe(1);
  });

  it('rejects a name that exists in other letter case, but a category may keep its own name', async () => {
    const category = await api.createCategory('Clothing');
    const other = await api.createCategory('Books');
    expect(errorOf(await api.send('post', '/categories', { name: 'cLOTHING' }))).toEqual([409, 'CATEGORY_TAKEN']);
    expect(errorOf(await api.send('patch', `/categories/${other.id}`, { name: 'clothing' }))).toEqual([409, 'CATEGORY_TAKEN']);
    expect((await api.send('patch', `/categories/${category.id}`, { name: 'CLOTHING' })).status).toBe(200);
  });

  it('reusing the old name of a renamed category gets a new slug', async () => {
    const category = await api.createCategory('Clothing');
    await api.send('patch', `/categories/${category.id}`, { name: 'Apparel' });
    expect((await api.createCategory('Clothing')).slug).toBe('clothing-2');
  });

  it('two requests cannot create the same name at the same time', async () => {
    const create = (name) => () => api.send('post', '/categories', { name });
    // This lock allows reading but not saving: the first request stops after its name check.
    const results = await api.runBehindLock('LOCK TABLE categories IN SHARE MODE', [create('Toys'), create('toys')]);
    expect(results.map(({ value }) => value.status)).toEqual([201, 409]);
  });

  it.each([['delete', undefined, 409], ['patch', { isActive: false }, 200]])(
    '%s waits for a product that is just being added', async (method, body, status) => {
      const { id } = await api.createCategory('Clothing');
      const results = await api.runBehindLock('LOCK TABLE products IN SHARE MODE', [
        () => api.send('post', '/products', { categoryId: id, name: 'X', description: 'Text', variant: api.variantInput() }),
        () => api.send(method, `/categories/${id}`, body),
      ]);
      expect(results.map(({ value }) => value.status)).toEqual([201, status]);
    },
  );

  it('with products it cannot be deleted, only deactivated, and products keep their own flag', async () => {
    const category = await api.createCategory('Clothing');
    const product = await api.createProduct({ categoryId: category.id });
    const res = await api.send('delete', `/categories/${category.id}`);
    expect(errorOf(res)).toEqual([409, 'CATEGORY_IN_USE']);
    expect(res.body.error.message).toContain('deactivate');
    expect((await api.send('patch', `/categories/${category.id}`, { isActive: false })).status).toBe(200);
    const after = (await api.send('get', `/products/${product.id}`)).body.data.product;
    expect(after).toMatchObject({ isActive: true, category: { isActive: false } });
  });

  it.each(['patch', 'delete'])('%s answers 404 for an unknown category', async (method) => {
    expect(errorOf(await api.send(method, '/categories/999999', { isActive: false }))).toEqual([404, 'CATEGORY_NOT_FOUND']);
  });
});
