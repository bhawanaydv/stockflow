const UNAVAILABLE_KINDS = [
  'DatabaseNotReachable', 'ConnectionClosed', 'SocketTimeout', 'TooManyConnections', 'TlsConnectionError',
];
// Prisma: P1xxx = connection problems, P2024 = no free connection, P2028 = transaction timed out.
const UNAVAILABLE_PRISMA_CODE = /^(P1\d{3}|P2024|P2028)$/;
// PostgreSQL: 08 = connection lost, 53 = out of resources, 57P = shutting down.
const UNAVAILABLE_POSTGRES_CODE = /^(08|53|57P)/;
// Network errors. Prisma passes them on unchanged if the host has several IP addresses.
const NETWORK_CODES = [
  'ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'EAI_AGAIN', 'ETIMEDOUT', 'EHOSTUNREACH', 'ENETUNREACH', 'EPIPE',
];
// The pg driver reports these without any error code.
const UNAVAILABLE_DRIVER_MESSAGES = [
  'Connection terminated due to connection timeout',
  'Connection terminated unexpectedly',
  'Connection terminated',
  'Client has encountered a connection error and is not queryable',
  'timeout exceeded when trying to connect',
];

const databaseCause = (err) => err?.meta?.driverAdapterError?.cause;

// True if the database could not answer, as opposed to refusing a wrong query.
export function isDatabaseUnavailable(err) {
  const cause = databaseCause(err);
  return (
    UNAVAILABLE_PRISMA_CODE.test(err?.code) ||
    NETWORK_CODES.includes(err?.code) ||
    UNAVAILABLE_KINDS.includes(cause?.kind) ||
    UNAVAILABLE_POSTGRES_CODE.test(cause?.originalCode) ||
    UNAVAILABLE_DRIVER_MESSAGES.includes(err?.message)
  );
}

// Error type and codes only, for example "PrismaClientKnownRequestError P2010 22P02".
export function describeError(err) {
  return [err?.name ?? 'Unknown error', err?.code, databaseCause(err)?.originalCode].filter(Boolean).join(' ');
}

// Logs an unexpected error without its message. Prisma and PostgreSQL messages repeat the
// data of the query, which can be a password hash or an email. The stack shows where to look.
export function logError(context, err) {
  const stack = String(err?.stack ?? '');
  const message = String(err?.message ?? '');
  const frames = stack
    .slice(stack.indexOf(message) + message.length)
    .split('\n')
    .filter((line) => /^\s+at /.test(line));
  console.error([`${context}: ${describeError(err)}`, ...frames].join('\n'));
}
