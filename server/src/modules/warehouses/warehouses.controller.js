import * as warehousesService from './warehouses.service.js';

export async function list(req, res) {
  res.json({ success: true, data: { warehouses: await warehousesService.listWarehouses() } });
}

export async function create(req, res) {
  const warehouse = await warehousesService.createWarehouse(req.user.id, req.valid.body);
  res.status(201).json({ success: true, data: { warehouse } });
}

export async function update(req, res) {
  const warehouse = await warehousesService.updateWarehouse(req.user.id, req.valid.params.id, req.valid.body);
  res.json({ success: true, data: { warehouse } });
}

export async function remove(req, res) {
  await warehousesService.deleteWarehouse(req.user.id, req.valid.params.id);
  res.json({ success: true, data: null });
}
