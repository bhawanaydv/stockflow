// Quick checks before sending a form. The API repeats them and has the final word.
// Messages continue the label of the input: "Price must be greater than zero".

export const MAX_ATTRIBUTES = 5;
export const MAX_IMAGES = 6;

export const cleanLine = (value) => value.replace(/\s+/g, ' ').trim();

// Turns { name: undefined, sku: 'is required' } into { sku: 'is required' }.
const onlyErrors = (checks) => Object.fromEntries(Object.entries(checks).filter(([, message]) => message));

const checkText = (value) => (value.trim() ? undefined : 'is required');

// Addresses are made from names, so a name needs something that can be used in one.
export function checkName(value) {
  if (checkText(value)) return checkText(value);
  return /[a-z0-9]/i.test(value.normalize('NFKD')) ? undefined : 'must contain an English letter or a digit';
}

const checkSku = (value) =>
  (/^[A-Z0-9-]{3,40}$/i.test(value.trim()) ? undefined : 'must have 3 to 40 letters (A-Z), digits or hyphens');

function checkPrice(value) {
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(value.trim())) return 'must be an amount such as 499.00, at most 9999999.99';
  return Number(value) > 0 ? undefined : 'must be greater than zero';
}

// "499" and "0499.0" become "499.00", like in the API.
function cleanPrice(value) {
  const [rupees, paise = ''] = value.trim().split('.');
  return `${Number(rupees)}.${paise.padEnd(2, '0')}`;
}

export function checkProduct(values) {
  return onlyErrors({
    categoryId: values.categoryId ? undefined : 'is required',
    name: checkName(values.name),
    description: checkText(values.description),
  });
}

export const toProductInput = ({ categoryId, name, description }) => ({
  categoryId: Number(categoryId), name: cleanLine(name), description: description.trim(),
});

// The attribute inputs are called "attributes.0.name", "attributes.0.value", "attributes.1.name" ...
// Rows that are left empty are ignored.
function attributeRows(values, prefix) {
  return Array.from({ length: MAX_ATTRIBUTES }, (_, i) => `${prefix}attributes.${i}`)
    .filter((row) => values[`${row}.name`]?.trim() || values[`${row}.value`]?.trim())
    .map((row) => ({ row, name: cleanLine(values[`${row}.name`]), value: cleanLine(values[`${row}.value`]) }));
}

function checkAttributes(values, prefix) {
  const errors = {};
  const seen = new Set();
  for (const { row, name, value } of attributeRows(values, prefix)) {
    if (!/^[a-z][a-z0-9 ]{0,29}$/i.test(name)) {
      errors[`${row}.name`] = 'must start with a letter and have only letters (A-Z), digits and spaces';
    } else if (seen.has(name.toLowerCase())) errors[`${row}.name`] = 'is used twice';
    if (!value) errors[`${row}.value`] = 'is required';
    seen.add(name.toLowerCase());
  }
  return errors;
}

// `prefix` is "variant." where the variant is part of a bigger form.
export function checkVariant(values, { prefix = '', withSku }) {
  return {
    ...onlyErrors({
      [`${prefix}sku`]: withSku ? checkSku(values[`${prefix}sku`]) : undefined,
      [`${prefix}name`]: checkText(values[`${prefix}name`]),
      [`${prefix}price`]: checkPrice(values[`${prefix}price`]),
    }),
    ...checkAttributes(values, prefix),
  };
}

export function toVariantInput(values, { prefix = '', withSku }) {
  return {
    ...(withSku && { sku: values[`${prefix}sku`].trim().toUpperCase() }),
    name: cleanLine(values[`${prefix}name`]),
    price: cleanPrice(values[`${prefix}price`]),
    attributes: Object.fromEntries(attributeRows(values, prefix).map(({ name, value }) => [name, value])),
  };
}

// An attribute value can be a number in older data, for example { packSize: 10 }.
const asText = (value) =>
  (value && typeof value === 'object' ? JSON.stringify(Object.entries(value).map(([name, v]) => [name, String(v)])) : value);

// Only the fields that differ from the saved row. Sending less means that a change someone
// else made to another field in the meantime is not overwritten.
export function onlyChanges(saved, input) {
  return Object.fromEntries(Object.entries(input).filter(([field, value]) => asText(value) !== asText(saved[field])));
}

export function checkImageUrl(value) {
  const address = value.trim();
  // The pattern matters: browsers would also accept "https:example.com", the API does not.
  const url = /^https:\/\//i.test(address) && URL.canParse(address) ? new URL(address) : null;
  if (!url) return 'must be a full address that starts with https://';
  return url.username || url.password ? 'must not contain a user name or password' : undefined;
}
