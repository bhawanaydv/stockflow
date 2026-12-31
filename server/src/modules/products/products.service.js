import { prisma } from '../../config/database.js';
import { AppError } from '../../utils/AppError.js';
import { auditCatalogue, findChanges } from '../../utils/audit.js';
import { containsText } from '../../utils/search.js';
import { createSlug } from '../../utils/slug.js';
import {
  canSeeCost, productDetailFields, productListFields, toProductDetail, toProductListItem, toVariant, variantFields,
} from './products.fields.js';

const UNIQUE_VIOLATION = 'P2002';
const WITH_COST = { withCost: true }; // everyone who may change products may see the cost

const SORT_ORDERS = {
  newest: [{ createdAt: 'desc' }, { id: 'desc' }],
  name: [{ name: 'asc' }, { id: 'asc' }], // id: a fixed order for equal names, so pages do not overlap
};

// Everything that can refer to a variant, with the words used in the error message.
const VARIANT_REFERENCES = {
  inventoryBalances: 'stock',
  stockMovements: 'stock history',
  transferItems: 'transfers',
  purchaseOrderItems: 'purchase orders',
  orderItems: 'customer orders',
  cartItems: 'customer carts',
  suppliers: 'supplier lists',
};

const auditProduct = (tx, userId, action, entityId, data) =>
  auditCatalogue(tx, { userId, action, entityType: 'Product', entityId, ...data });
const auditVariant = (tx, userId, action, entityId, data) =>
  auditCatalogue(tx, { userId, action, entityType: 'ProductVariant', entityId, ...data });

// Every change to a product or its variants locks the product first. Changes to one product
// therefore take turns, and checks such as "is this the last variant?" stay true.
async function lockProduct(tx, id) {
  await tx.$queryRaw`SELECT id FROM products WHERE id = ${id} FOR NO KEY UPDATE`;
  return findProduct(tx, id, WITH_COST);
}

async function findProduct(tx, id, options) {
  const product = await tx.product.findUnique({ where: { id }, select: productDetailFields(options) });
  if (!product) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Product not found');
  return toProductDetail(product);
}

function findVariant(product, variantId) {
  const variant = product.variants.find(({ id }) => id === variantId);
  if (!variant) throw new AppError(404, 'VARIANT_NOT_FOUND', 'Variant not found');
  return variant;
}

// FOR SHARE: the category cannot be deactivated or deleted until this product is saved.
async function checkCategory(tx, id) {
  const [category] = await tx.$queryRaw`SELECT is_active FROM categories WHERE id = ${id} FOR SHARE`;
  if (!category?.is_active) throw new AppError(400, 'INVALID_CATEGORY', 'Choose an active category');
}

// The same for { color: "Blue", size: "M" } and { Size: "m", Color: "blue" }.
function attributesKey(attributes) {
  const entries = Object.entries(attributes).map((pair) => pair.map((part) => String(part).trim().toLowerCase()));
  return JSON.stringify(entries.sort(([a], [b]) => (a < b ? -1 : 1)));
}

function checkAttributesAreNew(otherVariants, attributes) {
  const key = attributesKey(attributes);
  const same = otherVariants.find((variant) => attributesKey(variant.attributes) === key);
  if (same) {
    throw new AppError(409, 'DUPLICATE_VARIANT', `Variant ${same.sku} of this product already has these attributes`);
  }
}

async function insertVariant(tx, actorId, productId, input) {
  let row;
  try {
    row = await tx.productVariant.create({ data: { ...input, productId }, select: variantFields(WITH_COST) });
  } catch (err) {
    if (err.code === UNIQUE_VIOLATION) throw new AppError(409, 'SKU_TAKEN', 'This SKU is already in use');
    throw err;
  }
  const variant = toVariant(row);
  await auditVariant(tx, actorId, 'VARIANT_CREATED', variant.id, { after: { ...variant, productId } });
  return variant;
}

// Throws if anything refers to these variants. The database itself would delete cart items
// and supplier links together with a variant, so they have to be checked here.
// FOR UPDATE comes first: adding a variant to a cart needs a lock on the variant too, so
// nothing can be added between this check and the delete.
async function checkVariantsAreUnused(tx, ids, { code, thing }) {
  await tx.$queryRaw`SELECT id FROM product_variants WHERE id = ANY(${ids}) ORDER BY id FOR UPDATE`;
  const variants = await tx.productVariant.findMany({
    where: { id: { in: ids } },
    select: { _count: { select: Object.fromEntries(Object.keys(VARIANT_REFERENCES).map((name) => [name, true])) } },
  });
  const usedIn = Object.entries(VARIANT_REFERENCES)
    .filter(([relation]) => variants.some(({ _count }) => _count[relation] > 0))
    .map(([, words]) => words);
  if (usedIn.length > 0) {
    throw new AppError(
      409, code, `This ${thing} is used in ${usedIn.join(', ')}, so it cannot be deleted. Deactivate it instead.`,
    );
  }
}

export async function listProducts({ page, pageSize, search, categoryId, isActive, sort }) {
  const where = { categoryId, isActive };
  if (search) {
    where.OR = [{ name: containsText(search) }, { variants: { some: { sku: containsText(search) } } }];
  }
  const [products, total] = await prisma.$transaction([
    prisma.product.findMany({
      where, select: productListFields, orderBy: SORT_ORDERS[sort], skip: (page - 1) * pageSize, take: pageSize,
    }),
    prisma.product.count({ where }),
  ]);
  return { products: products.map(toProductListItem), page, pageSize, total };
}

export function getProduct(id, role) {
  return findProduct(prisma, id, { withCost: canSeeCost(role) });
}

export async function createProduct(actorId, { variant, ...input }) {
  return prisma.$transaction(async (tx) => {
    await checkCategory(tx, input.categoryId);
    const slug = await createSlug(tx, 'product', input.name);
    const product = await tx.product.create({ data: { ...input, slug } });
    await auditProduct(tx, actorId, 'PRODUCT_CREATED', product.id, { after: product });
    await insertVariant(tx, actorId, product.id, variant);
    return findProduct(tx, product.id, WITH_COST);
  });
}

// The slug stays the same after a rename, so links keep working.
export async function updateProduct(actorId, id, input) {
  return prisma.$transaction(async (tx) => {
    const before = await lockProduct(tx, id);
    const changes = findChanges(before, input);
    if (!changes) return before;
    if (changes.after.categoryId) await checkCategory(tx, changes.after.categoryId);

    await tx.product.update({ where: { id }, data: changes.after });
    await auditProduct(tx, actorId, 'PRODUCT_UPDATED', id, changes);
    return findProduct(tx, id, WITH_COST);
  });
}

export async function deleteProduct(actorId, id) {
  await prisma.$transaction(async (tx) => {
    const product = await lockProduct(tx, id);
    const ids = product.variants.map((variant) => variant.id);
    await checkVariantsAreUnused(tx, ids, { code: 'PRODUCT_IN_USE', thing: 'product' });

    for (const variant of product.variants) {
      await auditVariant(tx, actorId, 'VARIANT_DELETED', variant.id, { before: { ...variant, productId: id } });
    }
    await tx.productVariant.deleteMany({ where: { productId: id } });
    await tx.product.delete({ where: { id } }); // its images are deleted with it
    await auditProduct(tx, actorId, 'PRODUCT_DELETED', id, { before: product });
  });
}

export async function replaceImages(actorId, id, urls) {
  return prisma.$transaction(async (tx) => {
    const before = await lockProduct(tx, id);
    const changes = findChanges(before, { images: urls });
    if (!changes) return before;

    await tx.productImage.deleteMany({ where: { productId: id } });
    await tx.productImage.createMany({ data: urls.map((url, sortOrder) => ({ productId: id, url, sortOrder })) });
    await auditProduct(tx, actorId, 'PRODUCT_IMAGES_CHANGED', id, changes);
    return findProduct(tx, id, WITH_COST);
  });
}

export async function addVariant(actorId, productId, input) {
  return prisma.$transaction(async (tx) => {
    const product = await lockProduct(tx, productId);
    checkAttributesAreNew(product.variants, input.attributes);
    return insertVariant(tx, actorId, productId, input);
  });
}

export async function updateVariant(actorId, productId, variantId, input) {
  return prisma.$transaction(async (tx) => {
    const product = await lockProduct(tx, productId);
    const before = findVariant(product, variantId);
    const changes = findChanges(before, input);
    if (!changes) return before;
    if (changes.after.attributes) {
      checkAttributesAreNew(product.variants.filter(({ id }) => id !== variantId), changes.after.attributes);
    }

    const row = await tx.productVariant.update({
      where: { id: variantId }, data: changes.after, select: variantFields(WITH_COST),
    });
    await auditVariant(tx, actorId, 'VARIANT_UPDATED', variantId, changes);
    return toVariant(row);
  });
}

export async function deleteVariant(actorId, productId, variantId) {
  await prisma.$transaction(async (tx) => {
    const product = await lockProduct(tx, productId);
    const variant = findVariant(product, variantId);
    await checkVariantsAreUnused(tx, [variantId], { code: 'VARIANT_IN_USE', thing: 'variant' });
    if (product.variants.length === 1) {
      throw new AppError(
        409, 'LAST_VARIANT',
        'A product needs at least one variant. Deactivate this variant, or delete the whole product.',
      );
    }
    await tx.productVariant.delete({ where: { id: variantId } });
    await auditVariant(tx, actorId, 'VARIANT_DELETED', variantId, { before: { ...variant, productId } });
  });
}
