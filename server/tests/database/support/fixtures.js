import { insert } from './testDatabase.js';

// Inserts one valid row into every table and returns the rows by table name.
// Tests then break one rule at a time.
export async function insertValidRows(db) {
  const updated_at = new Date();
  const rows = {};
  const add = async (table, values) => {
    rows[table] = await insert(db, table, values);
    return rows[table];
  };

  // Catalogue and warehouses
  const place = { address_line: 'Street 1', city: 'City', state: 'State', pincode: '110001', updated_at };
  const warehouse = await add('warehouses', { code: 'W1', name: 'Main', ...place });
  rows.otherWarehouse = await insert(db, 'warehouses', { code: 'W2', name: 'Other', ...place });
  const category = await add('categories', { name: 'Category', slug: 'category', updated_at });
  const product = await add('products', {
    category_id: category.id, name: 'Product', slug: 'product', description: 'Text', updated_at,
  });
  await add('product_images', { product_id: product.id, url: 'https://example.com/1.png' });
  const variant = await add('product_variants', {
    product_id: product.id, sku: 'SKU-1', name: 'One', price: '500.00', updated_at,
  });
  const ids = { variant_id: variant.id, warehouse_id: warehouse.id };

  // Users
  const user = await add('users', { name: 'User', email: 'user@example.com', password_hash: 'x', updated_at });
  await add('addresses', {
    user_id: user.id, recipient_name: 'User', phone: '1', line1: 'Street 1',
    city: 'City', state: 'State', pincode: '110001', updated_at,
  });
  await add('audit_logs', { user_id: user.id, action: 'TEST', entity_type: 'User', entity_id: user.id });

  // Inventory: 50 on hand, 5 reserved, 3 damaged
  await add('inventory_balances', { ...ids, on_hand: 50, reserved: 5, damaged: 3, updated_at });
  const transfer = await add('stock_transfers', {
    transfer_number: 'TR-1', source_warehouse_id: warehouse.id,
    destination_warehouse_id: rows.otherWarehouse.id, created_by_id: user.id, updated_at,
  });
  await add('stock_transfer_items', { transfer_id: transfer.id, variant_id: variant.id, quantity_requested: 10 });

  // Procurement
  const supplier = await add('suppliers', { name: 'Supplier', updated_at });
  await add('supplier_variants', { supplier_id: supplier.id, variant_id: variant.id, unit_cost: '200.00' });
  const purchaseOrder = await add('purchase_orders', {
    po_number: 'PO-1', supplier_id: supplier.id, warehouse_id: warehouse.id, created_by_id: user.id, updated_at,
  });
  const purchaseOrderItem = await add('purchase_order_items', {
    purchase_order_id: purchaseOrder.id, variant_id: variant.id, quantity_ordered: 100, unit_cost: '200.00',
  });
  const goodsReceipt = await add('goods_receipts', {
    grn_number: 'GRN-1', purchase_order_id: purchaseOrder.id, idempotency_key: 'grn-key', received_by_id: user.id,
  });
  await add('goods_receipt_items', {
    goods_receipt_id: goodsReceipt.id, purchase_order_item_id: purchaseOrderItem.id,
    accepted_qty: 55, damaged_qty: 3, rejected_qty: 2,
  });

  // Cart and order
  const cart = await add('carts', { user_id: user.id, updated_at });
  await add('cart_items', { cart_id: cart.id, variant_id: variant.id, quantity: 1 });
  const order = await add('orders', {
    order_number: 'ORD-1', user_id: user.id, warehouse_id: warehouse.id,
    subtotal: '1000.00', shipping_fee: '50.00', total: '1050.00',
    ship_name: 'User', ship_phone: '1', ship_line1: 'Street 1', ship_city: 'City',
    ship_state: 'State', ship_pincode: '110001', idempotency_key: 'order-key', updated_at,
  });
  const orderItem = await add('order_items', {
    order_id: order.id, variant_id: variant.id, product_name: 'Product', sku: 'SKU-1',
    unit_price: '500.00', quantity: 2,
  });
  await add('order_status_history', { order_id: order.id, status: 'PENDING_PAYMENT' });
  await add('stock_reservations', {
    order_item_id: orderItem.id, warehouse_id: warehouse.id, quantity: 2, updated_at,
  });

  // Payment and return
  const payment = await add('payments', {
    order_id: order.id, provider_order_id: 'pay-order', provider_payment_id: 'pay-1', amount: '1050.00', updated_at,
  });
  await add('webhook_events', { provider: 'RAZORPAY', event_id: 'event-1', type: 'payment', payload: {} });
  const customerReturn = await add('returns', {
    return_number: 'RET-1', order_id: order.id, reason: 'Wrong size', updated_at,
  });
  await add('return_items', { return_id: customerReturn.id, order_item_id: orderItem.id, quantity: 2 });
  await add('refunds', {
    payment_id: payment.id, return_id: customerReturn.id, amount: '500.00',
    provider_refund_id: 'refund-1', reason: 'Return', updated_at,
  });

  await add('stock_movements', {
    ...ids, type: 'GRN_RECEIPT', on_hand_delta: 55, goods_receipt_id: goodsReceipt.id,
  });
  return rows;
}
