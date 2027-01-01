import { checkRequired } from '../auth/validation.js';
import { cleanLine } from '../catalogue/validation.js';

const DETAILS = ['name', 'addressLine', 'city', 'state', 'pincode'];

// Quick checks before sending. The API repeats them and has the final word.
export function checkWarehouse(values, { withCode }) {
  const errors = checkRequired(values, DETAILS);
  if (withCode && !/^[A-Z0-9]{2,10}$/i.test(values.code.trim())) errors.code = 'must have 2 to 10 letters (A-Z) or digits';
  if (!errors.pincode && !/^[1-9]\d{5}$/.test(values.pincode.trim())) errors.pincode = 'must have 6 digits';
  return errors;
}

export function toWarehouseInput(values, { withCode }) {
  return {
    ...(withCode && { code: values.code.trim().toUpperCase() }),
    ...Object.fromEntries(DETAILS.map((field) => [field, cleanLine(values[field])])),
  };
}
