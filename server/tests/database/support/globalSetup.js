import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import pg from 'pg';
import { loadTestDatabaseUrl } from './testDatabaseUrl.js';
import { withDatabase } from './testDatabase.js';

// Runs once before all database tests: creates an empty database with our migrations.
// Each test file then works in its own copy of it.
export default async function setup(project) {
  const baseUrl = loadTestDatabaseUrl();
  const runName = `stockflow_test_${Date.now()}_${process.pid}`;
  const template = `${runName}_template`;

  const admin = new pg.Client({ connectionString: baseUrl });
  await admin.connect();

  // Drops only databases created by this run.
  async function teardown() {
    const { rows } = await admin.query(
      'SELECT datname FROM pg_database WHERE starts_with(datname, $1)',
      [`${runName}_`],
    );
    for (const { datname } of rows) {
      await admin.query(`DROP DATABASE "${datname}" WITH (FORCE)`);
    }
    await admin.end();
  }

  try {
    await admin.query(`CREATE DATABASE "${template}"`);
    const url = withDatabase(baseUrl, template);
    await promisify(execFile)('node_modules/.bin/prisma', ['migrate', 'deploy'], {
      // Set both, so Prisma cannot pick up the real URLs from .env.
      env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url },
    });
  } catch (err) {
    await teardown();
    throw err;
  }

  project.provide('testDatabase', { baseUrl, runName, template });
  return teardown;
}
