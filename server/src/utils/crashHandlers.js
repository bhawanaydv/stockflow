// Import this first in the entry point, so it also covers errors while other modules load.
import { logError } from './safeError.js';

// After an error that nobody handled, the state of the process is unknown. It stops at once
// instead of serving more requests; the hosting platform starts a fresh one. PostgreSQL rolls
// back open transactions when their connection closes.
function crash(context, err) {
  try {
    logError(context, err);
  } catch {
    console.error(`${context}: the error could not be described`);
  } finally {
    process.exit(1);
  }
}

// Without these, Node prints the full error, including its message and data.
process.on('uncaughtException', (err) => crash('Uncaught exception', err));
process.on('unhandledRejection', (reason) => crash('Unhandled rejection', reason));
