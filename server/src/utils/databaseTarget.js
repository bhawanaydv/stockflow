const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

// Says which database a connection string points to, without the user name or password.
export function describeDatabase(connectionString) {
  const url = new URL(connectionString);
  // The pg driver lets "?host=" replace the host in the address, so show that one.
  const host = url.searchParams.getAll('host').at(-1) || decodeURIComponent(url.hostname);
  const place = LOCAL_HOSTS.includes(host) ? 'LOCAL' : 'REMOTE';
  return `${place} database "${decodeURIComponent(url.pathname.slice(1))}" on host "${host || 'unknown'}"`;
}
