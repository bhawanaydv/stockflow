import * as queries from './inventory.queries.js';
import * as inventoryService from './inventory.service.js';

export async function list(req, res) {
  res.json({ success: true, data: await queries.listInventory(req.user, req.valid.query) });
}

export async function listMovements(req, res) {
  res.json({ success: true, data: await queries.listMovements(req.user, req.valid.query) });
}

export async function listMismatches(req, res) {
  res.json({ success: true, data: { mismatches: await queries.findMismatches() } });
}

export async function count(req, res) {
  res.json({ success: true, data: await inventoryService.countStock(req.user, req.valid.body) });
}

export async function reportDamage(req, res) {
  res.json({ success: true, data: await inventoryService.reportDamage(req.user, req.valid.body) });
}

export async function writeOff(req, res) {
  res.json({ success: true, data: await inventoryService.writeOff(req.user, req.valid.body) });
}

export async function updateThreshold(req, res) {
  const inventory = await inventoryService.updateThreshold(req.user, req.valid.params.id, req.valid.body);
  res.json({ success: true, data: { inventory } });
}
