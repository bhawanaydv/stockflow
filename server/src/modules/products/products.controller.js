import * as productsService from './products.service.js';

export async function list(req, res) {
  res.json({ success: true, data: await productsService.listProducts(req.valid.query) });
}

export async function get(req, res) {
  const product = await productsService.getProduct(req.valid.params.id, req.user.role);
  res.json({ success: true, data: { product } });
}

export async function create(req, res) {
  const product = await productsService.createProduct(req.user.id, req.valid.body);
  res.status(201).json({ success: true, data: { product } });
}

export async function update(req, res) {
  const product = await productsService.updateProduct(req.user.id, req.valid.params.id, req.valid.body);
  res.json({ success: true, data: { product } });
}

export async function remove(req, res) {
  await productsService.deleteProduct(req.user.id, req.valid.params.id);
  res.json({ success: true, data: null });
}

export async function replaceImages(req, res) {
  const product = await productsService.replaceImages(req.user.id, req.valid.params.id, req.valid.body.images);
  res.json({ success: true, data: { product } });
}

export async function addVariant(req, res) {
  const variant = await productsService.addVariant(req.user.id, req.valid.params.id, req.valid.body);
  res.status(201).json({ success: true, data: { variant } });
}

export async function updateVariant(req, res) {
  const { id, variantId } = req.valid.params;
  const variant = await productsService.updateVariant(req.user.id, id, variantId, req.valid.body);
  res.json({ success: true, data: { variant } });
}

export async function removeVariant(req, res) {
  const { id, variantId } = req.valid.params;
  await productsService.deleteVariant(req.user.id, id, variantId);
  res.json({ success: true, data: null });
}
