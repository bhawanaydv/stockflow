-- Rules that schema.prisma cannot express. Written by hand.

-- ───────────── Users and catalogue ─────────────

ALTER TABLE "users"
  ADD CONSTRAINT "users_email_lowercase" CHECK (email = lower(email)),
  ADD CONSTRAINT "users_staff_has_warehouse"
    CHECK (role <> 'WAREHOUSE_STAFF' OR warehouse_id IS NOT NULL);

ALTER TABLE "product_variants"
  ADD CONSTRAINT "product_variants_sku_uppercase" CHECK (sku = upper(sku)),
  ADD CONSTRAINT "product_variants_amounts_valid" CHECK (price >= 0 AND average_cost >= 0);

-- ───────────── Inventory balance ─────────────

-- on_hand includes damaged, so: available = on_hand - reserved - damaged.
ALTER TABLE "inventory_balances"
  ADD CONSTRAINT "inventory_balances_not_negative"
    CHECK (on_hand >= 0 AND reserved >= 0 AND damaged >= 0 AND reorder_threshold >= 0),
  ADD CONSTRAINT "inventory_balances_available_not_negative"
    CHECK (on_hand - reserved - damaged >= 0);

-- ───────────── Stock movement ledger ─────────────

-- Each movement type may only change the quantities it is meant to change.
ALTER TABLE "stock_movements"
  ADD CONSTRAINT "stock_movements_deltas_match_type" CHECK (
    CASE type
      WHEN 'GRN_RECEIPT'  THEN on_hand_delta > 0 AND reserved_delta = 0 AND damaged_delta = 0
      WHEN 'RESERVE'      THEN on_hand_delta = 0 AND reserved_delta > 0 AND damaged_delta = 0
      WHEN 'RELEASE'      THEN on_hand_delta = 0 AND reserved_delta < 0 AND damaged_delta = 0
      WHEN 'DISPATCH'     THEN on_hand_delta < 0 AND reserved_delta = on_hand_delta AND damaged_delta = 0
      WHEN 'TRANSFER_OUT' THEN on_hand_delta < 0 AND reserved_delta = 0 AND damaged_delta = 0
      WHEN 'TRANSFER_IN'  THEN on_hand_delta > 0 AND reserved_delta = 0 AND damaged_delta BETWEEN 0 AND on_hand_delta
      WHEN 'RETURN_IN'    THEN on_hand_delta > 0 AND reserved_delta = 0 AND damaged_delta BETWEEN 0 AND on_hand_delta
      WHEN 'DAMAGE'       THEN on_hand_delta = 0 AND reserved_delta = 0 AND damaged_delta > 0
      WHEN 'WRITE_OFF'    THEN on_hand_delta < 0 AND reserved_delta = 0 AND damaged_delta = on_hand_delta
      -- Corrections may touch any quantity, but must change something.
      WHEN 'ADJUSTMENT'   THEN on_hand_delta <> 0 OR reserved_delta <> 0 OR damaged_delta <> 0
      ELSE false
    END
  ),
  -- Every movement points to its source document, or explains itself.
  ADD CONSTRAINT "stock_movements_has_source" CHECK (
    CASE
      WHEN type = 'GRN_RECEIPT' THEN goods_receipt_id IS NOT NULL
      WHEN type IN ('RESERVE', 'RELEASE', 'DISPATCH') THEN order_id IS NOT NULL
      WHEN type IN ('TRANSFER_OUT', 'TRANSFER_IN') THEN transfer_id IS NOT NULL
      WHEN type = 'RETURN_IN' THEN return_id IS NOT NULL
      ELSE reason IS NOT NULL AND btrim(reason) <> ''
    END
  ),
  -- A movement comes from at most one document.
  ADD CONSTRAINT "stock_movements_single_source" CHECK (
    num_nonnulls(goods_receipt_id, order_id, transfer_id, return_id) <= 1
  );

-- Append-only: history can be added to, but not changed or removed.
CREATE FUNCTION "prevent_stock_movement_change"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'stock_movements is append-only; add an ADJUSTMENT instead';
END;
$$;

CREATE TRIGGER "stock_movements_append_only"
  BEFORE UPDATE OR DELETE ON "stock_movements"
  FOR EACH ROW EXECUTE FUNCTION "prevent_stock_movement_change"();

-- ───────────── Transfers ─────────────

ALTER TABLE "stock_transfers"
  ADD CONSTRAINT "stock_transfers_different_warehouses"
    CHECK (source_warehouse_id <> destination_warehouse_id),
  ADD CONSTRAINT "stock_transfers_dispatch_before_receipt"
    CHECK (received_at IS NULL OR (dispatched_at IS NOT NULL AND received_at >= dispatched_at));

ALTER TABLE "stock_transfer_items"
  ADD CONSTRAINT "stock_transfer_items_dispatched_valid"
    CHECK (quantity_requested > 0
      AND (quantity_dispatched IS NULL OR quantity_dispatched BETWEEN 0 AND quantity_requested)),
  -- Good and damaged units are counted together, only after dispatch, and never exceed it.
  ADD CONSTRAINT "stock_transfer_items_received_valid" CHECK (
    (quantity_received IS NULL AND quantity_damaged IS NULL)
    OR (quantity_received IS NOT NULL AND quantity_damaged IS NOT NULL
      AND quantity_dispatched IS NOT NULL
      AND quantity_received >= 0 AND quantity_damaged >= 0
      AND quantity_received + quantity_damaged <= quantity_dispatched)
  ),
  ADD CONSTRAINT "stock_transfer_items_discrepancy_explained" CHECK (
    quantity_received IS NULL
    OR quantity_received = quantity_dispatched
    OR (discrepancy_reason IS NOT NULL AND btrim(discrepancy_reason) <> '')
  );

-- ───────────── Procurement ─────────────

ALTER TABLE "supplier_variants"
  ADD CONSTRAINT "supplier_variants_cost_valid" CHECK (unit_cost >= 0);

ALTER TABLE "purchase_order_items"
  ADD CONSTRAINT "purchase_order_items_valid" CHECK (quantity_ordered > 0 AND unit_cost >= 0);

ALTER TABLE "goods_receipt_items"
  ADD CONSTRAINT "goods_receipt_items_valid" CHECK (
    accepted_qty >= 0 AND damaged_qty >= 0 AND rejected_qty >= 0
    AND accepted_qty + damaged_qty + rejected_qty > 0
  );

-- ───────────── Cart, orders and reservations ─────────────

ALTER TABLE "cart_items"
  ADD CONSTRAINT "cart_items_quantity_positive" CHECK (quantity > 0);

ALTER TABLE "orders"
  ADD CONSTRAINT "orders_amounts_valid"
    CHECK (subtotal >= 0 AND shipping_fee >= 0 AND total = subtotal + shipping_fee);

ALTER TABLE "order_items"
  ADD CONSTRAINT "order_items_valid" CHECK (quantity > 0 AND unit_price >= 0);

ALTER TABLE "stock_reservations"
  ADD CONSTRAINT "stock_reservations_quantity_positive" CHECK (quantity > 0);

-- Partial unique index: old RELEASED rows are fine, but only one may be ACTIVE.
CREATE UNIQUE INDEX "stock_reservations_one_active_per_item"
  ON "stock_reservations" (order_item_id) WHERE status = 'ACTIVE';

-- ───────────── Payments and returns ─────────────

ALTER TABLE "payments"
  ADD CONSTRAINT "payments_amount_positive" CHECK (amount > 0);

ALTER TABLE "refunds"
  ADD CONSTRAINT "refunds_amount_positive" CHECK (amount > 0);

ALTER TABLE "return_items"
  ADD CONSTRAINT "return_items_quantity_positive" CHECK (quantity > 0),
  ADD CONSTRAINT "return_items_inspection_valid" CHECK (
    (sellable_qty IS NULL AND damaged_qty IS NULL AND rejected_qty IS NULL)
    OR (sellable_qty IS NOT NULL AND damaged_qty IS NOT NULL AND rejected_qty IS NOT NULL
      AND sellable_qty >= 0 AND damaged_qty >= 0 AND rejected_qty >= 0
      AND sellable_qty + damaged_qty + rejected_qty <= quantity)
  );
