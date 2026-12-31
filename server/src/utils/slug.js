// "Café Mug (Blue)" -> "cafe-mug-blue". Returns '' if there is no letter a-z or digit.
export function toSlug(name) {
  return name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '') // accents, separated from their letter by NFKD
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

// Returns the slug for a new row of `model`: "mug", or "mug-2" if "mug" is in use.
// The lock lasts until the transaction ends, so two requests cannot pick the same slug.
export async function createSlug(tx, model, name) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`stockflow-slug-${model}`}))`;
  const base = toSlug(name);
  const rows = await tx[model].findMany({ where: { slug: { startsWith: base } }, select: { slug: true } });
  const used = new Set(rows.map((row) => row.slug));
  let slug = base;
  for (let number = 2; used.has(slug); number += 1) slug = `${base}-${number}`;
  return slug;
}
