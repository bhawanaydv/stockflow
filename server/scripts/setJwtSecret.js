// Fills in JWT_SECRET in server/.env without printing it: npm run jwt:secret
// An existing secret is kept, unless you add "-- --rotate" (this logs everyone out).
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import dotenv from 'dotenv';

const FILE = '.env';
const JWT_SECRET_LINE = /^\s*(export\s+)?JWT_SECRET\s*=/;

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (!fs.existsSync(FILE)) fail('server/.env does not exist. Copy .env.example to .env first.');

const content = fs.readFileSync(FILE, 'utf8');
const lines = content.split('\n');
const found = lines.flatMap((line, index) => (JWT_SECRET_LINE.test(line) ? [index] : []));

if (found.length > 1) {
  fail(`JWT_SECRET appears ${found.length} times in server/.env. Keep one line, then run this again.`);
}
if (dotenv.parse(content).JWT_SECRET && !process.argv.includes('--rotate')) {
  console.log('JWT_SECRET is already set. Nothing was changed.');
  process.exit(0);
}

const newLine = `JWT_SECRET="${randomBytes(32).toString('base64url')}"`;
if (found.length === 1) {
  lines[found[0]] = newLine;
} else {
  if (lines.at(-1) === '') lines.pop();
  lines.push(newLine, '');
}

// Write a new file and swap it in, so a crash cannot leave a half-written .env.
const temporary = `${FILE}.${process.pid}.tmp`;
fs.writeFileSync(temporary, lines.join('\n'), { mode: 0o600 });
fs.renameSync(temporary, FILE);
console.log('JWT_SECRET was saved in server/.env. Restart the server to use it.');
