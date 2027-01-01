import { checkNewPassword, checkRequired } from '../auth/validation.js';

// Quick checks before sending. The API repeats them and has the final word.

export function checkAccess(values) {
  const needsWarehouse = values.role === 'WAREHOUSE_STAFF' && !values.warehouseId;
  return { ...checkRequired(values, ['role']), ...(needsWarehouse && { warehouseId: 'is required' }) };
}

// Only warehouse staff have a warehouse; the API clears it for other roles.
export const toAccessInput = ({ role, warehouseId }) =>
  ({ role, ...(role === 'WAREHOUSE_STAFF' && { warehouseId: Number(warehouseId) }) });

export function checkStaff(values) {
  const errors = { ...checkRequired(values, ['name', 'email']), ...checkAccess(values), ...checkNewPassword(values, 'password') };
  const phone = values.phone.trim();
  if (phone && !/^\+?\d{10,15}$/.test(phone)) errors.phone = 'must have 10 to 15 digits';
  return errors;
}

// The confirmation is only for this page; the API refuses unknown fields.
export function toStaffInput({ name, email, phone, password, ...access }) {
  return {
    name: name.trim(), email: email.trim(), password, ...toAccessInput(access), ...(phone.trim() && { phone: phone.trim() }),
  };
}
