// A filter for "contains this text", ignoring upper and lower case. In LIKE, % and _ mean
// "anything", and Prisma does not escape them, so a search for "%" would find every row.
export function containsText(search) {
  return { contains: search.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' };
}
