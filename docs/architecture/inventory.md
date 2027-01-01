# Inventory: warehouses, stock and reservations

Each variant has one **balance** per warehouse, and every change to it is written to the **ledger** (`stock_movements`), which can only be added to.

```text
available = on hand - reserved - damaged
```

`on hand` includes damaged units. `available` is calculated, never stored.

These endpoints are for staff. Customers never see them.

## Endpoints

| Endpoint | Admin | Inventory Manager | Warehouse Staff |
|---|---|---|---|
| `GET /api/warehouses` | yes | yes | no |
| `POST /api/warehouses`, `PATCH` and `DELETE /api/warehouses/:id` | yes | no | no |
| `GET /api/inventory` | yes | yes | own warehouse |
| `GET /api/stock-movements` | yes | yes | own warehouse |
| `POST /api/inventory/damage` | yes | yes | own warehouse |
| `POST /api/inventory/counts` | yes | yes | no |
| `POST /api/inventory/write-offs` | yes | yes | no |
| `PATCH /api/inventory/:id` | yes | yes | no |
| `GET /api/inventory/mismatches` | yes | no | no |

| Request | Body or query |
|---|---|
| Create a warehouse | `{ code, name, addressLine, city, state, pincode }`; the code never changes |
| Change a warehouse | `{ name?, addressLine?, city?, state?, pincode?, isActive? }` |
| Stock list | `search` (product name or SKU), `warehouseId`, `variantId`, `lowStock`, `page`, `pageSize` |
| History | `warehouseId`, `variantId`, `type`, `from` (included), `to` (not included), `page`, `pageSize`; times need an offset, such as `2026-12-31T00:00:00+05:30` |
| Count | `{ warehouseId, variantId, expectedVersion, countedOnHand, countedDamaged, reason }` |
| Damage, write-off | `{ warehouseId, variantId, expectedVersion, quantity, reason }` |
| Low-stock level | `{ reorderThreshold }`; low means `available < reorderThreshold` |

Count, damage and write-off answer with `{ stock, movementId, changed, alreadyApplied }`.

**Staff and warehouses.** The warehouse of a staff member always comes from `req.user`, which is read from the database for every request. A staff member who sends a `warehouseId` with a damage report gets `400`. In lists their own warehouse is always added as a condition, so asking for another one gives an empty list.

## Admin pages

| Page | Who | What |
|---|---|---|
| `/admin/stock` | All staff; warehouse staff see their own warehouse | Count, damage, write-off, low-stock level |
| `/admin/stock-history` | The same | The ledger, newest first. Nothing can be changed here |
| `/admin/products/:id` | Admin, Inventory Manager | "Count stock" on a variant: the only way to enter stock where there is none yet, because the stock list shows only existing balances |

- **Current numbers:** a dialog loads the stock when it opens, and sends that `stockVersion`. After `STOCK_CHANGED` or `INSUFFICIENT_STOCK` it shows the new numbers and keeps what was typed. Nothing is sent again without a click.
- **No answer from the server:** the dialog keeps the old `stockVersion`, so sending the same numbers again is not applied twice. Closing it instead shows a hint to check the history.
- **Days** in the history are Indian days (`+05:30`), wherever the browser is. The chosen "To" day is included.
- `GET /api/inventory/mismatches` has no page. It should always be empty.

## Stock changes

- **Count:** a person enters what they counted (all units, and the damaged ones among them). The server calculates the difference from the locked balance and changes both numbers in one update. Reserved units are never touched. If fewer units would remain than are reserved, the answer is `409 INSUFFICIENT_STOCK`. Counting 0 units of a variant that has no balance here saves nothing: the answer has `changed: false` and `stock.id: null`, and the product can still be deleted.
- **Damage:** the units stay on hand but can no longer be sold.
- **Write-off:** damaged units leave the warehouse. Available stock does not change a second time.
- **Reasons** come from a fixed list (`reasons.js`). The ledger can never be cleaned, so free text could keep a password forever.
- A wrong entry is corrected with a new count. Both stay in the history.

The ledger is the audit log of stock: who, when, how much and why. Warehouses and low-stock levels are recorded in `audit_logs`, without names or addresses.

### One way in

`applyStockChange()` in `stockChange.js` is the only code that writes balances and ledger entries. Goods receipts, dispatch, transfers and returns must use it too. Call it once per transaction with all lines: a second call would take warehouse locks after balance locks. The database cannot enforce this rule, so `tests/unit/stockWriters.test.js` looks for writes in other files, and `GET /api/inventory/mismatches` lists balances that differ from their history. The seed script is the one exception: it only creates missing balances, together with their ledger entries.

The writer test finds mistakes; it is **not a security boundary**. It searches the text of `src` and `scripts` for writes through Prisma (also through an alias, `tx[model]` or `?.`), nested writes, and SQL (`INSERT`, `UPDATE`, `DELETE`, `MERGE`, `TRUNCATE`, `COPY`, also with `ONLY` or a schema name). It cannot see:

- SQL or table names that are put together from pieces, or that come from outside;
- a whole nested object passed as a variable (`stockMovements: data`);
- `tx[model]` where the client has another name than `tx`, `prisma`, `client` or `db`, unless a write method follows directly;
- database functions, triggers, and anybody who connects to the database directly.

## stockVersion

A **stock entry** is a ledger entry that changes `on hand` or `damaged`. `RESERVE` and `RELEASE` are not stock entries.

`stockVersion` is the id of the newest stock entry of a variant in a warehouse, or `0` if there is none. The list returns it, and every count, damage report and write-off sends it back as `expectedVersion`. For the first count of a variant in a warehouse, send `0`.

**Why ids can be trusted here.** PostgreSQL gives out ids when a row is inserted, not when it is committed, so in the whole table id 12 can become visible before id 11. For one variant and warehouse this cannot happen: the balance row is locked before the entry is inserted and stays locked until the commit. Three things must stay true:

- the version is read by a separate query after the lock was granted;
- transactions use the default isolation level, READ COMMITTED;
- the list reads stock and version in one query.

### The same request again

| `expectedVersion` | Result |
|---|---|
| Is the current version | The change is applied |
| Older, and the first stock entry after it has the same user, type, reason and quantities | Already applied: `200` with `alreadyApplied: true` |
| Older, and that entry is something else | `409 STOCK_CHANGED` |
| Not `0` and not a stock entry of this variant and warehouse | `409 STOCK_CHANGED` |

If a request was applied at version 10, its entry is by definition the first stock entry after 10. Later changes and reservations do not hide it:

| Ledger id | Entry | stockVersion |
|---|---|---|
| 10 | count | 10 |
| 11 | damage, sent with version 10 | 11 |
| 12 | reserve | 11 |

A retry of the damage report finds entry 11 and is not applied again. So after a timeout it is always safe to send **the same** request again.

**Limits**

- If the warehouse was closed after the first try, the retry gets `409 WAREHOUSE_INACTIVE`, not `alreadyApplied`. Nothing is applied again.
- The retry answers with the current stock, not with the original answer.
- A count without a difference writes no entry. If the stock changes before it is repeated, the answer is `409`, although nothing was lost.
- Two reports by one person that are equal and use the same version count as one, even if both were meant.
- Reloading the page and sending the form again is a new request. The dialog therefore asks to check the history first if it is closed after a timeout.

A table of idempotency keys would repeat the original answer, but needs a migration and cleanup, and does not detect old stock. V1 does without it. Checkout has its own key (`orders.idempotency_key`).

## Reservations

`reserveOrder(tx, orderId)` and `releaseOrder(tx, orderId)` in `reservations.js` have no endpoint. Checkout and cancellation (Phase 8) will call them inside their own transaction, and must let that transaction fail if they throw.

**Reserve** works for `PENDING_PAYMENT` orders: all items or none. Every item is checked against its reservations. An item counts as reserved only if it has an `ACTIVE` reservation with the same quantity, in the warehouse of the order.

| State of the order | Result |
|---|---|
| Every item is reserved | `alreadyReserved: true`, nothing changes |
| No item has an `ACTIVE` or `FULFILLED` reservation | Everything is reserved |
| Anything else, or no items | `409 RESERVATION_INCONSISTENT`, nothing changes |

The last state cannot come from this code, so it is reported and not quietly repaired. `releaseOrder()` clears active reservations, and then the order can be reserved again. An item that is already `FULFILLED` has to be looked at by a person.

**Release** gives back what the `ACTIVE` reservations say, not what the order items say. A second release finds nothing and changes nothing. It also works in an inactive warehouse, so reserved stock cannot get stuck.

## Lock order

Every transaction takes its locks in this order. It may skip steps, but never go back:

1. users
2. order
3. warehouses, by id
4. variants, by id
5. balances, by warehouse and variant
6. then write

| Action | Locks |
|---|---|
| Assign or activate staff | user, then warehouse `FOR SHARE` |
| Deactivate or delete a warehouse | warehouse `FOR UPDATE`, nothing else |
| Count, damage, write-off | warehouse `FOR SHARE`, variant `FOR KEY SHARE`, balance `FOR UPDATE` |
| Reserve, release | order, then the same as above |

**Deactivating a warehouse and assigning staff** at the same moment would deadlock if deactivation also locked users. It only counts active staff, with a plain query after its lock was granted. Whoever comes second waits and then sees the result: either `409 WAREHOUSE_IN_USE` or `400 INVALID_WAREHOUSE`.

Later phases that create purchase orders, transfers or orders must take the warehouse `FOR SHARE` and check that it is active.

## Warehouses

A warehouse can be deactivated only without stock, active staff, and open purchase orders, transfers, orders or returns. It can be deleted only if nothing ever referred to it. Staff accounts can be activated again only if their warehouse is active.

## Error codes

| Code | Meaning |
|---|---|
| `STOCK_CHANGED` | Load the stock again and check it |
| `INSUFFICIENT_STOCK` | Not enough available or damaged units |
| `WAREHOUSE_IN_USE`, `WAREHOUSE_TAKEN`, `WAREHOUSE_INACTIVE` | See above |
| `WAREHOUSE_NOT_FOUND`, `VARIANT_NOT_FOUND`, `INVENTORY_NOT_FOUND` (404) | Unknown id |
| `RESERVATION_INCONSISTENT`, `ORDER_NOT_RESERVABLE`, `ORDER_NOT_FOUND` | Only from the reservation functions |

## Known limits

- Counted stock has no purchase cost. The average cost comes from goods receipts (Phase 6).
- Requests for one very popular variant take turns. One that waits too long gets `503`, saves nothing and can be repeated.
