import { isDeepStrictEqual } from 'node:util';

// Writes one audit entry. Pass the transaction of the change itself (tx), so the change and
// its entry are saved together or not at all. Audit data must never contain passwords,
// tokens, costs or text that a user typed.
export function audit(tx, { userId, action, entityType, entityId, oldData, newData }) {
  return tx.auditLog.create({ data: { userId, action, entityType, entityId, oldData, newData } });
}

// The only catalogue values that may enter the audit log. Names, SKUs, descriptions, attributes
// and image URLs may not: people can type or paste anything there, even a password or an
// access key. The same goes for slugs, because they are made from names. The entry's
// entityId says which row it is about.
const SAFE_CATALOGUE_FIELDS = ['categoryId', 'productId', 'price', 'isActive'];

function pickSafe(row, safeFields) {
  return Object.fromEntries(safeFields.filter((field) => row[field] !== undefined).map((field) => [field, row[field]]));
}

function safeCatalogueData(row) {
  const data = pickSafe(row, SAFE_CATALOGUE_FIELDS);
  if (row.images) data.imageCount = row.images.length;
  if (row.attributes) data.attributeCount = Object.keys(row.attributes).length;
  return data;
}

// The audit entry of a catalogue change. Pass `after` for a new row, `before` for a deleted
// one, and the result of findChanges() for an update. An update also lists the names of all
// changed fields, so a new description is visible as a change without its text.
export function auditCatalogue(tx, entry) {
  return auditChange(tx, entry, safeCatalogueData);
}

// The same for other tables. Only the values of `safeFields` are saved.
export function auditSafely(tx, safeFields, entry) {
  return auditChange(tx, entry, (row) => pickSafe(row, safeFields));
}

function auditChange(tx, { before, after, ...entry }, toSafeData) {
  return audit(tx, {
    ...entry,
    oldData: before && toSafeData(before),
    newData: after && { ...(before && { changedFields: Object.keys(after) }), ...toSafeData(after) },
  });
}

// The fields that really differ, as { before, after }. Returns null if nothing changes.
export function findChanges(row, input) {
  const fields = Object.keys(input).filter((field) => !isDeepStrictEqual(row[field], input[field]));
  if (fields.length === 0) return null;
  const pick = (source) => Object.fromEntries(fields.map((field) => [field, source[field]]));
  return { before: pick(row), after: pick(input) };
}
