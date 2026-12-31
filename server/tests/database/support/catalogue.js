import { createTestApp } from './testApp.js';

// The test app plus shortcuts for catalogue tests.
export async function createCatalogueApp(connectionInfo) {
  const api = await createTestApp(connectionInfo);
  const warehouse = await api.createWarehouse('DEL');
  const users = {
    ADMIN: await api.createUser({ role: 'ADMIN' }),
    INVENTORY_MANAGER: await api.createUser({ role: 'INVENTORY_MANAGER' }),
    WAREHOUSE_STAFF: await api.createUser({ role: 'WAREHOUSE_STAFF', warehouseId: warehouse.id }),
    CUSTOMER: await api.createUser(),
  };
  let nextSku = 1;

  const send = (method, path, body, role = 'ADMIN') =>
    api.send(method, path, { body, token: role && api.signToken(users[role]) });
  const created = async (path, body) => {
    const res = await send('post', path, body);
    if (res.status !== 201) throw new Error(`${path}: ${res.status} ${JSON.stringify(res.body)}`);
    return res.body.data;
  };
  const variantInput = (values) => ({ sku: `SKU-${nextSku++}`, name: 'Blue', attributes: { color: 'Blue' }, price: '499.00', ...values });

  return {
    ...api,
    users,
    warehouse,
    send,
    variantInput,
    createCategory: async (name) => (await created('/categories', { name })).category,
    createProduct: async (values = {}) => (await created('/products', {
      name: 'Shirt', description: 'Text', variant: variantInput(), ...values,
    })).product,
    addVariant: async (productId, values) =>
      (await created(`/products/${productId}/variants`, variantInput({ attributes: { color: 'Red' }, ...values }))).variant,
    auditLogs: (where) => api.prisma.auditLog.findMany({ where, orderBy: { id: 'asc' } }),

    async clear() {
      for (const model of ['cartItem', 'cart', 'supplierVariant', 'supplier', 'inventoryBalance', 'productVariant', 'product', 'category', 'auditLog']) {
        await api.prisma[model].deleteMany();
      }
    },
  };
}
