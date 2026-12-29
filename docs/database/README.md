# StockFlow database design

PostgreSQL (Neon) with Prisma. Tables and columns: [`schema.prisma`](../../server/prisma/schema.prisma). CHECK constraints, the partial unique index and the ledger trigger: the `integrity_rules` migration in [`server/prisma/migrations`](../../server/prisma/migrations).

## Entity relationship diagram

```mermaid
erDiagram
  Category ||--o{ Product : groups
  Product ||--o{ ProductImage : has
  Product ||--o{ ProductVariant : "sold as"
  ProductVariant ||--o{ InventoryBalance : "stocked as"
  Warehouse ||--o{ InventoryBalance : holds
  ProductVariant ||--o{ StockMovement : "history of"
  Warehouse ||--o{ StockMovement : "happens in"
  GoodsReceipt |o--o{ StockMovement : causes
  Order |o--o{ StockMovement : causes
  StockTransfer |o--o{ StockMovement : causes
  Return |o--o{ StockMovement : causes
  Warehouse ||--o{ StockTransfer : "source of"
  Warehouse ||--o{ StockTransfer : "destination of"
  StockTransfer ||--o{ StockTransferItem : contains
  ProductVariant ||--o{ StockTransferItem : moved

  Supplier ||--o{ SupplierVariant : offers
  ProductVariant ||--o{ SupplierVariant : "supplied by"
  Supplier ||--o{ PurchaseOrder : receives
  Warehouse ||--o{ PurchaseOrder : "delivered to"
  PurchaseOrder ||--o{ PurchaseOrderItem : contains
  ProductVariant ||--o{ PurchaseOrderItem : ordered
  PurchaseOrder ||--o{ GoodsReceipt : "delivered in"
  GoodsReceipt ||--o{ GoodsReceiptItem : contains
  PurchaseOrderItem ||--o{ GoodsReceiptItem : "received as"

  Warehouse |o--o{ User : employs
  User ||--o{ Address : saves
  User |o--o{ AuditLog : performs
  User ||--o| Cart : owns
  Cart ||--o{ CartItem : contains
  ProductVariant ||--o{ CartItem : "added to"
  User ||--o{ Order : places
  Warehouse ||--o{ Order : fulfils
  Order ||--o{ OrderItem : contains
  ProductVariant ||--o{ OrderItem : sold
  Order ||--o{ OrderStatusHistory : tracks
  OrderItem ||--o{ StockReservation : reserves
  Warehouse ||--o{ StockReservation : "reserved in"
  Order ||--o{ Payment : "paid by"
  Payment ||--o{ Refund : "refunded by"
  Return |o--o{ Refund : triggers
  Order ||--o{ Return : "returned by"
  Return ||--o{ ReturnItem : contains
  OrderItem ||--o{ ReturnItem : returned
```

`WebhookEvent` stands alone. Links from `User` to documents they created or handled are left out for readability.

## Stock quantities

| Term | Meaning |
|---|---|
| `onHand` | All units physically in the warehouse, **including damaged ones** |
| `reserved` | Units allocated to orders that have not been dispatched |
| `damaged` | The unsellable part of `onHand` |
| available | `onHand - reserved - damaged`; calculated, never stored |

Example: `50 - 5 - 3 = 42`. Because `onHand` includes damaged units, damaged is subtracted once, in this formula only. Marking 3 units as damaged changes `damaged` by +3 and leaves `onHand` alone. Throwing them away reduces both by 3, so available does not drop a second time.

## Balance and ledger

- `InventoryBalance` is the current stock. It is fast to read and lock.
- `StockMovement` is the append-only history. A trigger rejects UPDATE and DELETE. Mistakes are corrected with an `ADJUSTMENT`.
- Every stock change writes both in one transaction. For each variant and warehouse, the sum of the ledger deltas must equal the balance.

The database does not check that last rule by itself. All stock changes must go through the inventory service, and tests compare the two.

| Movement | onHand | reserved | damaged |
|---|---|---|---|
| `GRN_RECEIPT` | + | | |
| `RESERVE` / `RELEASE` | | + / - | |
| `DISPATCH` | - | - (same) | |
| `TRANSFER_OUT` | - | | |
| `TRANSFER_IN`, `RETURN_IN` | + | | + (damaged part) |
| `DAMAGE` | | | + |
| `WRITE_OFF` | - | | - (same) |
| `ADJUSTMENT` | any | any | any |

## Price snapshots

`OrderItem.unitPrice` is copied from `ProductVariant.price` when the order is placed. If the price later changes from ₹500 to ₹700, the old order must still show, total and refund ₹500. `productName`, `sku` and the order's shipping address are snapshots for the same reason. A cart has no price, because it always shows the current one.

## Transfers

A transfer has one dispatch and one receipt. Requested, dispatched, received (good) and damaged quantities are separate columns. Dispatched, received and damaged stay `NULL` until counted, so "not counted yet" differs from "0 arrived".

Example: 20 requested, 18 dispatched, 15 received, 1 damaged. Missing is `18 - 15 - 1 = 2`. The source loses 18, the destination gains 16 on hand (1 of them damaged), and a discrepancy reason is required.

## Seed data

`server/prisma/seed.js` adds sample data for development. Apply the migrations first, then run this in `server/`:

```bash
npm run db:seed
```

It writes to the database in `DATABASE_URL` (from `server/.env`, unless the variable is already set in the shell).

| Data | Count |
|---|---|
| Warehouses | 3: Delhi (`DEL`), Mumbai (`BOM`), Bengaluru (`BLR`) |
| Categories | 4 |
| Products / variants | 8 / 15 |
| Suppliers / supplier-variant links | 2 / 17 |
| Opening balances, each with one ledger entry | 34 |

- **Safe to repeat.** Existing rows are left as they are, including edited prices and stock that has since changed. The seed is not a reset.
- **Opening stock** is an `ADJUSTMENT` with the reason "Opening stock". A variant with no stock in a warehouse has no balance row there.
- **All or nothing.** Everything runs in one transaction, so a failure saves nothing.
- **No users.** Accounts are not part of the seed.
- **Not for production.** It stops if `NODE_ENV` is `production`.

Useful cases: `EAR-BLK` has one unit in total (last item), and `TSH-RED-M` in Delhi, `JNS-BLK-34` in Bengaluru, `BTL-1L` and `PEN-BLU-10` in Mumbai are below the default reorder threshold of 10.

## V1 limitations

- **Costing:** `averageCost` is one weighted average for the whole company, so inventory valuation ignores cost differences between warehouses.
- **GST:** prices are GST-inclusive. GST breakup, HSN codes and tax invoices are out of scope.
- **Shipments:** one warehouse fulfils the whole order.
- **Transfers:** a second receipt against the same transfer is not supported.
