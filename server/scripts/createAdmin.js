// Creates the first admin account: npm run admin:create
// Works only in an interactive terminal. The password is never shown, logged or
// accepted as an argument, because arguments end up in shell history and process lists.
import readline from 'node:readline/promises';
import { Writable } from 'node:stream';

function stop(message) {
  console.error(message);
  process.exit(1);
}

if (process.argv.length > 2) stop('This command takes no arguments. It asks for everything it needs.');
if (!process.stdin.isTTY || !process.stdout.isTTY) stop('Run this command in an interactive terminal.');

const { env } = await import('../src/config/env.js');
const { prisma } = await import('../src/config/database.js');
const { adminExists, createFirstAdmin } = await import('../src/modules/users/users.service.js');
const { AppError } = await import('../src/utils/AppError.js');
const { describeDatabase } = await import('../src/utils/databaseTarget.js');
const { describeError, isDatabaseUnavailable } = await import('../src/utils/safeError.js');
const validation = await import('../src/modules/users/users.validation.js');

let muted = false;
const output = new Writable({
  write(chunk, encoding, done) {
    if (!muted) process.stdout.write(chunk, encoding);
    done();
  },
});
// historySize 0: the up arrow must not bring back a typed password.
const terminal = readline.createInterface({ input: process.stdin, output, terminal: true, historySize: 0 });
let finished = false;
terminal.on('close', () => {
  if (!finished) stop('\nCancelled. Nothing was changed.');
});

// Asks until the answer passes the same rules as the API.
async function ask(label, schema) {
  for (;;) {
    const result = schema.safeParse(await terminal.question(`${label}: `));
    if (result.success) return result.data;
    console.log(`  ${label} ${result.error.issues[0].message}`);
  }
}

async function askHidden(label) {
  process.stdout.write(`${label} (hidden): `);
  muted = true;
  const answer = await terminal.question('');
  muted = false;
  process.stdout.write('\n');
  return answer;
}

async function askNewPassword() {
  for (;;) {
    const password = await askHidden('Password');
    const result = validation.newPassword.safeParse(password);
    if (!result.success) console.log(`  Password ${result.error.issues[0].message}`);
    else if ((await askHidden('Repeat password')) !== password) console.log('  Passwords do not match');
    else return password;
  }
}

async function main() {
  // Ask first: nothing connects to the database before the user has seen which one it is.
  console.log(`This will use the ${describeDatabase(env.DATABASE_URL)}.`);
  const answer = await terminal.question('Create the first admin there? (y/N) ');
  if (answer.trim().toLowerCase() !== 'y') {
    console.log('Cancelled. Nothing was changed.');
    return;
  }

  if (await adminExists()) {
    console.log('An admin already exists. Nothing was changed.');
    return;
  }

  const name = await ask('Name', validation.name);
  const email = await ask('Email', validation.email);
  const password = await askNewPassword();
  await createFirstAdmin({ name, email, password });
  console.log('Admin created. You can now log in.');
}

try {
  await main();
} catch (err) {
  muted = false;
  // Database errors can repeat the data they were given, so their message is not shown.
  let reason = describeError(err);
  if (err instanceof AppError) reason = err.message;
  else if (isDatabaseUnavailable(err)) reason = 'the database is not reachable';
  console.error(`Could not create the admin: ${reason}`);
  process.exitCode = 1;
} finally {
  finished = true;
  terminal.close();
  await prisma.$disconnect();
}
