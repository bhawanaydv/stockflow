import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { createCatalogueApp } from '../support/catalogue.js';

let api;
let product;
let variant;
beforeAll(async () => { api = await createCatalogueApp(inject('testDatabase')); });
afterAll(() => api?.stop());
beforeEach(async () => {
  await api.clear();
  const category = await api.createCategory('Clothing');
  product = await api.createProduct({ categoryId: category.id });
  variant = await api.addVariant(product.id);
});

const deleteVariant = () => api.send('delete', `/products/${product.id}/variants/${variant.id}`);
const deleteProduct = () => api.send('delete', `/products/${product.id}`);
const addToCart = async () => {
  const cart = await api.prisma.cart.create({ data: { userId: api.users.CUSTOMER.id } });
  await api.prisma.cartItem.create({ data: { cartId: cart.id, variantId: variant.id, quantity: 1 } });
};

describe('deleting', () => {
  it('unused variants and products can be deleted, with their images', async () => {
    await api.send('put', `/products/${product.id}/images`, { images: ['https://example.com/a.png'] });
    expect((await deleteVariant()).status).toBe(200);
    expect((await deleteProduct()).status).toBe(200);
    for (const model of ['product', 'productVariant', 'productImage']) expect(await api.prisma[model].count(), model).toBe(0);
  });

  it('the last variant stays', async () => {
    await deleteVariant();
    const res = await api.send('delete', `/products/${product.id}/variants/${product.variants[0].id}`);
    expect([res.status, res.body.error.code]).toEqual([409, 'LAST_VARIANT']);
  });

  it('two requests cannot delete the last two variants together', async () => {
    const remove = ({ id }) => () => api.send('delete', `/products/${product.id}/variants/${id}`);
    const results = await api.runBehindLock(
      `SELECT id FROM products WHERE id = ${product.id} FOR UPDATE`, [remove(product.variants[0]), remove(variant)],
    );
    expect(results.map(({ value }) => value.status)).toEqual([200, 409]);
  });

  const uses = {
    'stock': () => api.prisma.inventoryBalance.create({ data: { variantId: variant.id, warehouseId: api.warehouse.id } }),
    'customer carts': addToCart,
    'supplier lists': () => api.prisma.supplier.create({ data: { name: 'S', variants: { create: { variantId: variant.id } } } }),
  };
  it.each(Object.keys(uses))('a variant used in %s is kept, and so is its product', async (words) => {
    await uses[words]();
    for (const [remove, code] of [[deleteVariant, 'VARIANT_IN_USE'], [deleteProduct, 'PRODUCT_IN_USE']]) {
      const res = await remove();
      expect([res.status, res.body.error.code]).toEqual([409, code]);
      expect(res.body.error.message).toContain(`used in ${words}`);
      expect(res.body.error.message).toContain('Deactivate it instead');
    }
    expect(await api.prisma.productVariant.count()).toBe(2);
    expect(await api.prisma.auditLog.count({ where: { action: { endsWith: '_DELETED' } } })).toBe(0);
  });

  it('a refused delete keeps the cart item, and deactivating works instead', async () => {
    await addToCart();
    await deleteVariant();
    await deleteProduct();
    expect(await api.prisma.cartItem.count()).toBe(1);
    expect((await api.send('patch', `/products/${product.id}/variants/${variant.id}`, { isActive: false })).status).toBe(200);
    expect(await api.prisma.cartItem.count()).toBe(1);
  });

  it.each([['variant', deleteVariant], ['product', deleteProduct]])(
    'an item put in a cart while the %s is being deleted is not lost', async (_, remove) => {
      const cart = await api.prisma.cart.create({ data: { userId: api.users.CUSTOMER.id } });
      // The cart request has added the item but is not finished yet.
      const [result] = await api.runBehindLock(
        `INSERT INTO cart_items (cart_id, variant_id, quantity) VALUES (${cart.id}, ${variant.id}, 1)`, [remove],
      );
      expect(result.value.status).toBe(409);
      expect(await api.prisma.cartItem.count()).toBe(1);
    },
  );
});
