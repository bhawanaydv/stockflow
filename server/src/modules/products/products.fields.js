// Which fields leave the server, and in which form.

// Average purchase cost is for these roles only. For others it is not even read.
export const canSeeCost = (role) => role === 'ADMIN' || role === 'INVENTORY_MANAGER';

export const variantFields = ({ withCost }) => ({
  id: true, sku: true, name: true, attributes: true, price: true, isActive: true, averageCost: withCost,
});

const categoryFields = { select: { id: true, name: true, isActive: true } };
const productFields = {
  id: true, name: true, slug: true, isActive: true, createdAt: true, updatedAt: true, category: categoryFields,
};
const imageOrder = [{ sortOrder: 'asc' }, { id: 'asc' }];

export const productDetailFields = (options) => ({
  ...productFields,
  categoryId: true,
  description: true,
  images: { select: { url: true }, orderBy: imageOrder },
  variants: { select: variantFields(options), orderBy: { id: 'asc' } },
});

export const productListFields = {
  ...productFields,
  images: { select: { url: true }, orderBy: imageOrder, take: 1 },
  variants: { select: { price: true }, orderBy: { price: 'asc' } },
};

// Decimals become text with a fixed number of digits: "499.00".
export function toVariant({ price, averageCost, ...variant }) {
  return {
    ...variant,
    price: price.toFixed(2),
    ...(averageCost !== undefined && { averageCost: averageCost.toFixed(4) }),
  };
}

export function toProductDetail({ images, variants, ...product }) {
  return { ...product, images: images.map((image) => image.url), variants: variants.map(toVariant) };
}

export function toProductListItem({ images, variants, ...product }) {
  return {
    ...product,
    imageUrl: images[0]?.url ?? null,
    variantCount: variants.length,
    minPrice: variants[0]?.price.toFixed(2) ?? null,
    maxPrice: variants.at(-1)?.price.toFixed(2) ?? null,
  };
}
