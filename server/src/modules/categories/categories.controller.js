import * as categoriesService from './categories.service.js';

export async function list(req, res) {
  res.json({ success: true, data: { categories: await categoriesService.listCategories() } });
}

export async function create(req, res) {
  const category = await categoriesService.createCategory(req.user.id, req.valid.body);
  res.status(201).json({ success: true, data: { category } });
}

export async function update(req, res) {
  const category = await categoriesService.updateCategory(req.user.id, req.valid.params.id, req.valid.body);
  res.json({ success: true, data: { category } });
}

export async function remove(req, res) {
  await categoriesService.deleteCategory(req.user.id, req.valid.params.id);
  res.json({ success: true, data: null });
}
