// Quick checks before sending. The API repeats them and has the final word.
const MAX_UNITS = 1_000_000;

const isUnits = (value, min) => /^\d{1,7}$/.test(value.trim()) && Number(value) >= min && Number(value) <= MAX_UNITS;

// minimums: { inputName: smallest allowed number }
function checkUnits(values, minimums) {
  const wrong = Object.entries(minimums).filter(([name, min]) => !isUnits(values[name], min));
  return Object.fromEntries(wrong.map(([name, min]) => [name, `must be a whole number from ${min} to ${MAX_UNITS}`]));
}

const checkReason = ({ reason }) => (reason ? {} : { reason: 'is required' });

export function checkCount(values) {
  const errors = { ...checkUnits(values, { countedOnHand: 0, countedDamaged: 0 }), ...checkReason(values) };
  if (!errors.countedOnHand && !errors.countedDamaged && Number(values.countedDamaged) > Number(values.countedOnHand)) {
    errors.countedDamaged = 'cannot be more than all units counted';
  }
  return errors;
}

export const checkQuantity = (values) => ({ ...checkUnits(values, { quantity: 1 }), ...checkReason(values) });
export const checkThreshold = (values) => checkUnits(values, { reorderThreshold: 0 });
