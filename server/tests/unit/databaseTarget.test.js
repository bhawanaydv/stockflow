import pg from 'pg';
import { expect, it } from 'vitest';
import { describeDatabase } from '../../src/utils/databaseTarget.js';

const CREDENTIALS = 'owner:p%40ss-word';

it.each([
  [`postgresql://${CREDENTIALS}@localhost:5432/shop`, 'LOCAL database "shop" on host "localhost"'],
  [`postgresql://${CREDENTIALS}@127.0.0.1/shop_test`, 'LOCAL database "shop_test" on host "127.0.0.1"'],
  [
    `postgresql://${CREDENTIALS}@ep-blue-1.region.example/shop?sslmode=verify-full`,
    'REMOTE database "shop" on host "ep-blue-1.region.example"',
  ],
  // Looks local, but the driver would connect to the other host.
  [`postgresql://${CREDENTIALS}@localhost/shop?host=ep-green-2.example`, 'REMOTE database "shop" on host "ep-green-2.example"'],
  // Looks local at first sight, but is not.
  [`postgresql://${CREDENTIALS}@localhost.example/shop`, 'REMOTE database "shop" on host "localhost.example"'],
])('names the database without credentials: %#', (url, expected) => {
  const text = describeDatabase(url);
  expect(text).toBe(expected);
  expect(text).not.toMatch(/owner|p%40ss|p@ss/);
  // The host shown is the host the driver really uses.
  const { host, database } = new pg.Client({ connectionString: url });
  expect(text).toContain(`database "${database}" on host "${host}"`);
});
