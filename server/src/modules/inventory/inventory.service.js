import { prisma } from '../../config/database.js';
import { warehouseScope } from '../../utils/warehouseScope.js';
import { applyStockChange, setReorderThreshold } from './stockChange.js';

// The warehouse of a staff member always comes from the database, never from the request.
function warehouseOf(user, input) {
  return warehouseScope(user).warehouseId ?? input.warehouseId;
}

async function changeStock(user, input, type, deltasFor) {
  const [result] = await prisma.$transaction((tx) => applyStockChange(tx, {
    lines: [{ warehouseId: warehouseOf(user, input), variantId: input.variantId }],
    deltasFor,
    movement: { type, reason: input.reason, createdById: user.id },
    expectedVersion: input.expectedVersion,
  }));
  return result;
}

// The person enters what they counted; the difference is calculated from the locked balance.
// Reserved units are left alone.
export function countStock(user, input) {
  return changeStock(user, input, 'ADJUSTMENT', (line, { onHand, damaged }) => ({
    onHandDelta: input.countedOnHand - onHand, damagedDelta: input.countedDamaged - damaged,
  }));
}

// Damaged units stay on hand until they are written off, but can no longer be sold.
export function reportDamage(user, input) {
  return changeStock(user, input, 'DAMAGE', () => ({ damagedDelta: input.quantity }));
}

export function writeOff(user, input) {
  return changeStock(user, input, 'WRITE_OFF', () => ({ onHandDelta: -input.quantity, damagedDelta: -input.quantity }));
}

export function updateThreshold(user, id, { reorderThreshold }) {
  return prisma.$transaction((tx) => setReorderThreshold(tx, user.id, id, reorderThreshold));
}
