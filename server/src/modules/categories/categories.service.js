import { prisma } from '../../config/database.js';
import { AppError } from '../../utils/AppError.js';
import { auditCatalogue, findChanges } from '../../utils/audit.js';
import { createSlug } from '../../utils/slug.js';

const NAMES_LOCK = 'stockflow-category-names';
const categoryFields = { id: true, name: true, slug: true, isActive: true, createdAt: true };

const auditCategory = (tx, userId, action, entityId, data) =>
  auditCatalogue(tx, { userId, action, entityType: 'Category', entityId, ...data });

// "clothing" and "Clothing" count as the same name. The database only rejects exact copies,
// so creating and renaming take turns; otherwise two requests could both pass this check.
async function checkNameIsFree(tx, name, ownId = 0) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${NAMES_LOCK}))`;
  const taken = await tx.$queryRaw`
    SELECT id FROM categories WHERE lower(name) = lower(${name}) AND id <> ${ownId} LIMIT 1`;
  if (taken.length > 0) throw new AppError(409, 'CATEGORY_TAKEN', 'A category with this name already exists');
}

async function findCategory(tx, id) {
  const category = await tx.category.findUnique({ where: { id }, select: categoryFields });
  if (!category) throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Category not found');
  return category;
}

export async function listCategories() {
  const rows = await prisma.category.findMany({
    select: { ...categoryFields, _count: { select: { products: true } } },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
  });
  return rows.map(({ _count, ...category }) => ({ ...category, productCount: _count.products }));
}

export async function createCategory(actorId, { name }) {
  return prisma.$transaction(async (tx) => {
    await checkNameIsFree(tx, name);
    const slug = await createSlug(tx, 'category', name);
    const category = await tx.category.create({ data: { name, slug }, select: categoryFields });
    await auditCategory(tx, actorId, 'CATEGORY_CREATED', category.id, { after: category });
    return category;
  });
}

// The slug stays the same after a rename, so links keep working.
export async function updateCategory(actorId, id, input) {
  return prisma.$transaction(async (tx) => {
    // Before the row lock: every request takes the two locks in the same order.
    if (input.name) await checkNameIsFree(tx, input.name, id);
    await tx.$queryRaw`SELECT id FROM categories WHERE id = ${id} FOR NO KEY UPDATE`;
    const before = await findCategory(tx, id);
    const changes = findChanges(before, input);
    if (!changes) return before;

    const category = await tx.category.update({ where: { id }, data: changes.after, select: categoryFields });
    await auditCategory(tx, actorId, 'CATEGORY_UPDATED', id, changes);
    return category;
  });
}

export async function deleteCategory(actorId, id) {
  await prisma.$transaction(async (tx) => {
    // FOR UPDATE makes requests that add a product to this category wait.
    await tx.$queryRaw`SELECT id FROM categories WHERE id = ${id} FOR UPDATE`;
    const category = await findCategory(tx, id);
    if ((await tx.product.count({ where: { categoryId: id } })) > 0) {
      throw new AppError(
        409, 'CATEGORY_IN_USE',
        'This category has products, so it cannot be deleted. Move the products or deactivate the category instead.',
      );
    }
    await tx.category.delete({ where: { id } });
    await auditCategory(tx, actorId, 'CATEGORY_DELETED', id, { before: category });
  });
}
