import { checkDatabase } from './health.service.js';

export function getHealth(req, res) {
  res.json({ success: true, data: { status: 'ok' } });
}

// Express 5 forwards errors from async handlers to the error middleware.
export async function getDatabaseHealth(req, res) {
  res.json({ success: true, data: await checkDatabase() });
}
