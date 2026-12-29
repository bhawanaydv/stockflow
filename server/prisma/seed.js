// Sample data for development. Safe to run again: existing rows are left unchanged.
// Details: docs/database/README.md#seed-data
import { prisma } from '../src/config/database.js';
import { env } from '../src/config/env.js';

const OPENING_STOCK_REASON = 'Opening stock';

const warehouses = [
  { code: 'DEL', name: 'Delhi Warehouse', addressLine: 'Plot 12, Okhla Industrial Area', city: 'New Delhi', state: 'Delhi', pincode: '110020' },
  { code: 'BOM', name: 'Mumbai Warehouse', addressLine: 'Unit 5, Andheri East', city: 'Mumbai', state: 'Maharashtra', pincode: '400069' },
  { code: 'BLR', name: 'Bengaluru Warehouse', addressLine: 'Shed 8, Peenya Industrial Area', city: 'Bengaluru', state: 'Karnataka', pincode: '560058' },
];

const categories = [
  { name: 'Clothing', slug: 'clothing' },
  { name: 'Electronics', slug: 'electronics' },
  { name: 'Home & Kitchen', slug: 'home-kitchen' },
  { name: 'Stationery', slug: 'stationery' },
];

// stock = opening units per warehouse. A warehouse that is not listed has none.
const products = [
  {
    category: 'clothing', slug: 'cotton-t-shirt', name: 'Cotton T-Shirt',
    description: 'Soft, regular-fit cotton t-shirt for everyday wear.',
    variants: [
      { sku: 'TSH-BLU-M', name: 'Blue / M', attributes: { color: 'Blue', size: 'M' }, price: '499.00', cost: '220.00', stock: { DEL: 50, BOM: 30, BLR: 20 } },
      { sku: 'TSH-BLU-L', name: 'Blue / L', attributes: { color: 'Blue', size: 'L' }, price: '499.00', cost: '220.00', stock: { DEL: 40, BOM: 25 } },
      { sku: 'TSH-RED-M', name: 'Red / M', attributes: { color: 'Red', size: 'M' }, price: '499.00', cost: '220.00', stock: { DEL: 5, BLR: 35 } },
    ],
  },
  {
    category: 'clothing', slug: 'denim-jeans', name: 'Denim Jeans',
    description: 'Straight-fit stretch denim jeans.',
    variants: [
      { sku: 'JNS-BLK-32', name: 'Black / 32', attributes: { color: 'Black', waist: '32' }, price: '1499.00', cost: '780.00', stock: { DEL: 20, BOM: 15, BLR: 12 } },
      { sku: 'JNS-BLK-34', name: 'Black / 34', attributes: { color: 'Black', waist: '34' }, price: '1499.00', cost: '780.00', stock: { BOM: 18, BLR: 8 } },
    ],
  },
  {
    category: 'electronics', slug: 'wireless-mouse', name: 'Wireless Mouse',
    description: '2.4 GHz wireless mouse with a USB receiver.',
    variants: [
      { sku: 'MSE-BLK', name: 'Black', attributes: { color: 'Black' }, price: '799.00', cost: '420.00', stock: { DEL: 60, BOM: 45, BLR: 70 } },
      { sku: 'MSE-WHT', name: 'White', attributes: { color: 'White' }, price: '799.00', cost: '420.00', stock: { BLR: 25 } },
    ],
  },
  {
    // One unit in total: useful for trying the "last item" case.
    category: 'electronics', slug: 'bluetooth-earphones', name: 'Bluetooth Earphones',
    description: 'In-ear Bluetooth earphones with a charging case.',
    variants: [
      { sku: 'EAR-BLK', name: 'Black', attributes: { color: 'Black' }, price: '1299.00', cost: '690.00', stock: { DEL: 1 } },
    ],
  },
  {
    category: 'home-kitchen', slug: 'steel-water-bottle', name: 'Steel Water Bottle',
    description: 'Insulated stainless steel water bottle.',
    variants: [
      { sku: 'BTL-500ML', name: '500 ml', attributes: { capacity: '500 ml' }, price: '599.00', cost: '310.00', stock: { DEL: 35, BOM: 40, BLR: 30 } },
      { sku: 'BTL-1L', name: '1 litre', attributes: { capacity: '1 litre' }, price: '849.00', cost: '455.50', stock: { DEL: 22, BOM: 9 } },
    ],
  },
  {
    category: 'home-kitchen', slug: 'ceramic-coffee-mug', name: 'Ceramic Coffee Mug',
    description: 'Glazed ceramic mug, 350 ml.',
    variants: [
      { sku: 'MUG-WHT', name: 'White', attributes: { color: 'White' }, price: '249.00', cost: '95.00', stock: { DEL: 80, BOM: 60, BLR: 55 } },
      { sku: 'MUG-BLU', name: 'Blue', attributes: { color: 'Blue' }, price: '249.00', cost: '95.00', stock: { BOM: 30 } },
    ],
  },
  {
    category: 'stationery', slug: 'ruled-notebook', name: 'Ruled Notebook',
    description: 'Ruled notebook with 200 pages.',
    variants: [
      { sku: 'NTB-A5', name: 'A5', attributes: { size: 'A5' }, price: '120.00', cost: '48.00', stock: { DEL: 150, BOM: 120, BLR: 100 } },
      { sku: 'NTB-A4', name: 'A4', attributes: { size: 'A4' }, price: '180.00', cost: '74.25', stock: { DEL: 90, BLR: 65 } },
    ],
  },
  {
    category: 'stationery', slug: 'gel-pen-set', name: 'Gel Pen Set',
    description: 'Pack of 10 blue gel pens.',
    variants: [
      { sku: 'PEN-BLU-10', name: 'Pack of 10', attributes: { color: 'Blue', packSize: 10 }, price: '199.00', cost: '82.00', stock: { DEL: 75, BOM: 6, BLR: 40 } },
    ],
  },
];

// Both suppliers offer the water bottle, so one variant can have several suppliers.
const suppliers = [
  {
    name: 'Demo Apparel & Home Supplies', contactName: 'Sales Desk', email: 'sales@apparel.example.com',
    products: ['cotton-t-shirt', 'denim-jeans', 'steel-water-bottle', 'ceramic-coffee-mug'],
  },
  {
    name: 'Demo Tech & Office Supplies', contactName: 'Sales Desk', email: 'sales@tech.example.com',
    products: ['wireless-mouse', 'bluetooth-earphones', 'steel-water-bottle', 'ruled-notebook', 'gel-pen-set'],
  },
];

const allVariants = products.flatMap((product) => product.variants);

async function idsBy(model, key, values) {
  const rows = await model.findMany({ where: { [key]: { in: values } }, select: { id: true, [key]: true } });
  return new Map(rows.map((row) => [row[key], row.id]));
}

async function seedCatalogue(tx) {
  await tx.warehouse.createMany({ data: warehouses, skipDuplicates: true });
  await tx.category.createMany({ data: categories, skipDuplicates: true });

  const categoryIds = await idsBy(tx.category, 'slug', categories.map((c) => c.slug));
  await tx.product.createMany({
    data: products.map(({ category, slug, name, description }) => ({
      categoryId: categoryIds.get(category), slug, name, description,
    })),
    skipDuplicates: true,
  });

  const productIds = await idsBy(tx.product, 'slug', products.map((p) => p.slug));
  await tx.productVariant.createMany({
    data: products.flatMap((product) =>
      product.variants.map(({ sku, name, attributes, price, cost }) => ({
        productId: productIds.get(product.slug), sku, name, attributes, price, averageCost: cost,
      })),
    ),
    skipDuplicates: true,
  });
}

async function seedSuppliers(tx, variantIds) {
  // Supplier names are not unique in the database, so check before creating.
  const names = suppliers.map((s) => s.name);
  const existing = await idsBy(tx.supplier, 'name', names);
  await tx.supplier.createMany({
    data: suppliers
      .filter((s) => !existing.has(s.name))
      .map(({ name, contactName, email }) => ({ name, contactName, email })),
  });

  const supplierIds = await idsBy(tx.supplier, 'name', names);
  await tx.supplierVariant.createMany({
    data: suppliers.flatMap((supplier) =>
      products
        .filter((product) => supplier.products.includes(product.slug))
        .flatMap((product) => product.variants)
        .map(({ sku, cost }) => ({
          supplierId: supplierIds.get(supplier.name), variantId: variantIds.get(sku), unitCost: cost,
        })),
    ),
    skipDuplicates: true,
  });
}

// Creates a balance only if it does not exist, always together with its ledger entry.
// Existing balances are never touched, so running the seed again cannot add stock.
async function seedOpeningStock(tx, variantIds) {
  const warehouseIds = await idsBy(tx.warehouse, 'code', warehouses.map((w) => w.code));
  const opening = allVariants.flatMap(({ sku, stock }) =>
    Object.entries(stock).map(([code, quantity]) => ({
      variantId: variantIds.get(sku), warehouseId: warehouseIds.get(code), quantity,
    })),
  );

  const existing = await tx.inventoryBalance.findMany({
    where: { variantId: { in: [...variantIds.values()] } },
    select: { variantId: true, warehouseId: true },
  });
  const existingKeys = new Set(existing.map((b) => `${b.variantId}-${b.warehouseId}`));
  const missing = opening.filter((o) => !existingKeys.has(`${o.variantId}-${o.warehouseId}`));

  await tx.inventoryBalance.createMany({
    data: missing.map(({ variantId, warehouseId, quantity }) => ({ variantId, warehouseId, onHand: quantity })),
  });
  await tx.stockMovement.createMany({
    data: missing.map(({ variantId, warehouseId, quantity }) => ({
      variantId, warehouseId, type: 'ADJUSTMENT', onHandDelta: quantity, reason: OPENING_STOCK_REASON,
    })),
  });
  return { created: missing.length, unchanged: opening.length - missing.length };
}

async function main() {
  if (env.NODE_ENV === 'production') {
    throw new Error('Refusing to add sample data when NODE_ENV is "production"');
  }

  // One transaction: either all sample data is saved, or none of it.
  const stock = await prisma.$transaction(
    async (tx) => {
      // If two people run the seed together, the second waits for the first.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('stockflow-seed'))`;
      await seedCatalogue(tx);
      const variantIds = await idsBy(tx.productVariant, 'sku', allVariants.map((v) => v.sku));
      await seedSuppliers(tx, variantIds);
      return seedOpeningStock(tx, variantIds);
    },
    { maxWait: 15_000, timeout: 60_000 },
  );

  console.log(`Seed complete. Opening stock: ${stock.created} created, ${stock.unchanged} already existed.`);
}

try {
  await main();
} catch (err) {
  console.error('Seed failed, nothing was saved:', err.message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
