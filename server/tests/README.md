# Backend tests

Run these in `server/`.

| Command | What it runs | Needs a database |
|---|---|---|
| `npm test` | `tests/unit` and `tests/integration` | No |
| `npm run test:db` | `tests/database` | Yes, local PostgreSQL 18 |

## Running the database tests

1. Start a local PostgreSQL server and create an empty database whose name ends with `_test`, for example `stockflow_test`. The database user must be allowed to create databases.
2. Set `TEST_DATABASE_URL` in the shell or in `server/.env`:

   ```bash
   TEST_DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/stockflow_test"
   ```

3. Run `npm run test:db`.

## How real data is protected

`support/testDatabaseUrl.js` checks the URL before anything connects. The tests refuse to start if `TEST_DATABASE_URL`:

- is missing (there is no fallback to `DATABASE_URL` or `DIRECT_URL`);
- points to the same database as `DATABASE_URL` or `DIRECT_URL`;
- is not on `localhost`, so Neon can never be used;
- has query parameters, because `?host=` could redirect the connection;
- names a database that does not end with `_test`.

`vitest.db.config.js` also sets `DATABASE_URL` and `DIRECT_URL` to an address that does not work, so application code cannot load the real ones from `server/.env`.

The tests do not write to the `TEST_DATABASE_URL` database itself. They use it only to create temporary databases named `stockflow_test_<time>_<process>_...`, and they delete only the ones created by the same run. If a run is killed, its temporary databases stay behind and can be dropped by hand.

A local tunnel or proxy that forwards `localhost` to a remote server cannot be detected.

## Files in `tests/database`

| File | Covers |
|---|---|
| `constraints.test.js` | Every CHECK and unique constraint outside the ledger |
| `foreignKeys.test.js` | All foreign keys, and what may be deleted |
| `stockMovements.test.js` | Ledger quantities, source documents, append-only trigger |
| `inventory.test.js` | Available stock, last-item race, transaction rollback |
| `seed.test.js` | Seed contents, repeat runs, rollback |
| `auth/auth.test.js` | Register, login, limits, logout, token revocation |
| `auth/users.test.js` | Permissions, own account, staff management, password reset |
| `auth/warehouseScope.test.js` | Staff cannot reach another warehouse's rows |
| `auth/firstAdmin.test.js` | First admin rules |
| `auth/connectionLost.test.js` | A lost connection is recognised as an outage |
| `catalogue/access.test.js` | Roles, and who receives the average cost |
| `catalogue/categories.test.js`, `catalogue/products.test.js` | Create, change, search, filter, pages, duplicates |
| `catalogue/deleting.test.js`, `catalogue/references.test.js` | What may be deleted, cart items are never lost |
| `catalogue/audit.test.js` | Every change and its audit entry are saved together or not at all |
| `inventory/access.test.js` | Roles, and staff limited to the warehouse stored in the database |
| `inventory/warehouses.test.js` | Create, change, deactivate, delete, audit entries |
| `inventory/stockChanges.test.js` | Count, damage, write-off, balance and ledger together, `stockVersion` |
| `inventory/duplicates.test.js` | Repeated requests, retries, old versions, version 0 |
| `inventory/reservations.test.js` | Reserve and release, partial and inconsistent reservations |
| `inventory/locks.test.js` | Requests that need the same rows at the same moment, in both orders |
| `inventory/lists.test.js` | Stock list, history, low-stock level, mismatches |
| `support/` | URL check, temporary databases, valid sample rows, test app |

`constraints.test.js` also fails if a new CHECK or unique constraint has no test. `tests/unit/stockWriters.test.js` fails if another file than `stockChange.js` writes balances or stock history.

One run opens about 50 database connections, and PostgreSQL allows 100 by default. If you see "too many clients", do not run the tests several times at once.
