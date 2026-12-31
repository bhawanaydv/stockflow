import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { createCatalogueApp } from '../support/catalogue.js';

let api;
let category;
beforeAll(async () => { api = await createCatalogueApp(inject('testDatabase')); });
afterAll(() => api?.stop());
beforeEach(async () => {
  await api.clear();
  category = await api.createCategory('Clothing');
});

const errorOf = (res) => [res.status, res.body.error?.code];
const createProduct = (values) => api.createProduct({ categoryId: category.id, ...values });
const getProduct = async (id) => (await api.send('get', `/products/${id}`)).body.data.product;

describe('products', () => {
  it('creates a product with its first variant', async () => {
    const product = await createProduct({ name: 'Cotton T-Shirt', variant: api.variantInput({ sku: 'tsh-1', price: '499' }) });
    expect(product).toMatchObject({ slug: 'cotton-t-shirt', isActive: true, images: [], category: { name: 'Clothing' } });
    expect(product.variants).toEqual([expect.objectContaining({ sku: 'TSH-1', price: '499.00', averageCost: '0.0000', isActive: true })]);
    expect(await getProduct(product.id)).toEqual(product);
  });

  it('equal names get different slugs, also at the same time, and a rename keeps the slug', async () => {
    const create = () => createProduct({ name: 'Mug' });
    // This lock allows reading but not saving: the first request stops after choosing its slug.
    const results = await api.runBehindLock('LOCK TABLE products IN SHARE MODE', [create, create]);
    const products = results.map(({ value }) => value);
    expect(products.map((p) => p.slug)).toEqual(['mug', 'mug-2']);
    expect((await create()).slug).toBe('mug-3');
    const res = await api.send('patch', `/products/${products[0].id}`, { name: 'Cup' });
    expect(res.body.data.product).toMatchObject({ name: 'Cup', slug: products[0].slug });
  });

  it('a taken SKU saves nothing', async () => {
    await createProduct({ variant: api.variantInput({ sku: 'SAME-1' }) });
    const body = { categoryId: category.id, name: 'Other', description: 'Text', variant: api.variantInput({ sku: 'same-1' }) };
    expect(errorOf(await api.send('post', '/products', body))).toEqual([409, 'SKU_TAKEN']);
    expect(await api.prisma.product.count()).toBe(1);
    expect(await api.prisma.auditLog.count({ where: { action: 'PRODUCT_CREATED' } })).toBe(1);
  });

  it('needs an active category when created or moved, but can be edited in an inactive one', async () => {
    const product = await createProduct();
    const inactive = await api.createCategory('Old');
    await api.send('patch', `/categories/${inactive.id}`, { isActive: false });
    for (const categoryId of [inactive.id, 999999]) {
      const body = { categoryId, name: 'X', description: 'Text', variant: api.variantInput() };
      expect(errorOf(await api.send('post', '/products', body))).toEqual([400, 'INVALID_CATEGORY']);
      expect(errorOf(await api.send('patch', `/products/${product.id}`, { categoryId }))).toEqual([400, 'INVALID_CATEGORY']);
    }
    await api.send('patch', `/categories/${category.id}`, { isActive: false });
    const edit = { categoryId: category.id, description: 'New text' };
    expect((await api.send('patch', `/products/${product.id}`, edit)).status).toBe(200);
  });

  it('replaces the image list and keeps its order', async () => {
    const product = await createProduct();
    const put = (images) => api.send('put', `/products/${product.id}/images`, { images });
    const [a, b, c] = ['a', 'b', 'c'].map((name) => `https://example.com/${name}.png`);
    expect((await put([a, b])).body.data.product.images).toEqual([a, b]);
    expect((await put([c, a])).body.data.product.images).toEqual([c, a]);
    expect((await api.send('get', '/products')).body.data.products[0].imageUrl).toBe(c);
    expect((await put([])).body.data.product.images).toEqual([]);
  });

  it('answers 404 for unknown products and for a variant of another product', async () => {
    const [one, two] = [await createProduct(), await createProduct()];
    const wrong = `/products/${one.id}/variants/${two.variants[0].id}`;
    expect(errorOf(await api.send('get', '/products/999999'))).toEqual([404, 'PRODUCT_NOT_FOUND']);
    expect(errorOf(await api.send('patch', wrong, { price: '1' }))).toEqual([404, 'VARIANT_NOT_FOUND']);
    expect(errorOf(await api.send('delete', wrong))).toEqual([404, 'VARIANT_NOT_FOUND']);
  });
});

describe('variants', () => {
  it('adds and updates a variant', async () => {
    const product = await createProduct();
    const variant = await api.addVariant(product.id);
    const res = await api.send('patch', `/products/${product.id}/variants/${variant.id}`, { price: '549.5', isActive: false });
    expect(res.body.data.variant).toMatchObject({ sku: variant.sku, price: '549.50', isActive: false });
    expect((await getProduct(product.id)).variants).toHaveLength(2);
  });

  it('rejects the same attributes twice, whatever the order or letter case', async () => {
    const product = await createProduct({ variant: api.variantInput({ attributes: { color: 'Blue', size: 'M' } }) });
    const other = await api.addVariant(product.id, { attributes: { color: 'Red', size: 'M' } });
    const same = { SIZE: 'm', Color: 'blue' };
    expect(errorOf(await api.send('post', `/products/${product.id}/variants`, api.variantInput({ attributes: same }))))
      .toEqual([409, 'DUPLICATE_VARIANT']);
    expect(errorOf(await api.send('patch', `/products/${product.id}/variants/${other.id}`, { attributes: same })))
      .toEqual([409, 'DUPLICATE_VARIANT']);
  });

  it('two requests cannot add the same attributes at the same time', async () => {
    const product = await createProduct();
    const add = () => api.send('post', `/products/${product.id}/variants`, api.variantInput({ attributes: { color: 'Red' } }));
    const results = await api.runBehindLock(`SELECT id FROM products WHERE id = ${product.id} FOR UPDATE`, [add, add]);
    expect(results.map(({ value }) => value.status)).toEqual([201, 409]);
  });
});

describe('list', () => {
  const list = async (query = '') => (await api.send('get', `/products?${query}`)).body.data;
  const names = async (query) => (await list(query)).products.map((p) => p.name);

  it('shows the price range and the number of variants', async () => {
    const product = await createProduct({ variant: api.variantInput({ price: '1000' }) });
    await api.addVariant(product.id, { price: '99.90' });
    expect((await list()).products[0]).toMatchObject({ variantCount: 2, minPrice: '99.90', maxPrice: '1000.00', imageUrl: null });
  });

  it('searches names and SKUs, and treats % and _ as normal characters', async () => {
    await createProduct({ name: 'Blue Mug', variant: api.variantInput({ sku: 'MUG-BLU' }) });
    await createProduct({ name: '100% Cotton', variant: api.variantInput({ sku: 'COT-1' }) });
    expect(await names('search=mUg')).toEqual(['Blue Mug']);
    expect(await names('search=cot-1')).toEqual(['100% Cotton']);
    expect(await names('search=%25')).toEqual(['100% Cotton']);
    expect(await names('search=_')).toEqual([]);
    expect(await names('search=%5C')).toEqual([]);
  });

  it('filters by category and status, sorts, and splits into pages without overlap', async () => {
    const books = await api.createCategory('Books');
    for (const name of ['C', 'A', 'B']) await createProduct({ name });
    const book = await createProduct({ name: 'Novel', categoryId: books.id });
    await api.send('patch', `/products/${book.id}`, { isActive: false });
    expect(await names(`categoryId=${books.id}`)).toEqual(['Novel']);
    expect(await names('isActive=true&sort=name')).toEqual(['A', 'B', 'C']);
    expect(await names('isActive=false')).toEqual(['Novel']);
    expect(await names('sort=newest')).toEqual(['Novel', 'B', 'A', 'C']);
    expect(await names('sort=name&pageSize=3')).toEqual(['A', 'B', 'C']);
    expect(await list('sort=name&pageSize=3&page=2')).toMatchObject({ total: 4, page: 2, pageSize: 3, products: [{ name: 'Novel' }] });
    expect(await names('page=99')).toEqual([]);
  });
});
