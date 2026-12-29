import { randomUUID } from 'node:crypto';
import pg from 'pg';

export function withDatabase(baseUrl, database) {
  const url = new URL(baseUrl);
  url.pathname = `/${database}`;
  return url.toString();
}

// Creates a fresh, migrated, empty database. Call drop() when finished.
export async function createTestDatabase({ baseUrl, runName, template }) {
  const name = `${runName}_${randomUUID().slice(0, 8)}`;
  const url = withDatabase(baseUrl, name);
  const clients = [];

  async function asAdmin(sql) {
    const admin = new pg.Client({ connectionString: baseUrl });
    await admin.connect();
    try {
      await admin.query(sql);
    } finally {
      await admin.end();
    }
  }

  await asAdmin(`CREATE DATABASE "${name}" TEMPLATE "${template}"`);

  return {
    url,
    async connect() {
      const client = new pg.Client({ connectionString: url });
      await client.connect();
      clients.push(client);
      return client;
    },
    async drop() {
      await Promise.all(clients.map((client) => client.end()));
      await asAdmin(`DROP DATABASE "${name}" WITH (FORCE)`);
    },
  };
}

// Runs an action that should break a rule, undoes it, and returns the rule's name.
// Returns null if the database accepted the action. Needs an open transaction.
export async function violatedRule(db, action) {
  await db.query('SAVEPOINT attempt');
  try {
    await action();
    return null;
  } catch (err) {
    return err.constraint ?? err.message;
  } finally {
    await db.query('ROLLBACK TO SAVEPOINT attempt');
  }
}

export async function insert(db, table, values) {
  const columns = Object.keys(values);
  const { rows } = await db.query(
    `INSERT INTO ${table} (${columns.join(', ')})
     VALUES (${columns.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING *`,
    Object.values(values),
  );
  return rows[0];
}

export async function updateAll(db, table, values) {
  const assignments = Object.keys(values).map((column, i) => `${column} = $${i + 1}`);
  await db.query(`UPDATE ${table} SET ${assignments.join(', ')}`, Object.values(values));
}

// Variant + warehouse pairs whose ledger total differs from the balance. Should be empty.
export async function ledgerMismatches(db) {
  const { rows } = await db.query(`
    SELECT variant_id, warehouse_id
    FROM inventory_balances b
    FULL JOIN (
      SELECT variant_id, warehouse_id, sum(on_hand_delta) AS on_hand_total,
             sum(reserved_delta) AS reserved_total, sum(damaged_delta) AS damaged_total
      FROM stock_movements GROUP BY variant_id, warehouse_id
    ) m USING (variant_id, warehouse_id)
    WHERE (b.on_hand, b.reserved, b.damaged)
      IS DISTINCT FROM (m.on_hand_total::int, m.reserved_total::int, m.damaged_total::int)`);
  return rows;
}
