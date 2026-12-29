import { amount, count, day, refuseDuplicates, requestKey, text } from './check.js';
import { transaction } from './db.js';
import { applyMove, getProduct } from './inventory.js';
import { Problem } from './problem.js';
import { LOW_STOCK, PRODUCT_FIELDS, toProduct } from './search.js';

// Suppliers

export const listSuppliers = (db) => db.prepare('SELECT id, name, phone, note FROM suppliers ORDER BY name').all();

/** Adds a supplier, or changes the one with this id. */
export function saveSupplier(db, id, input) {
  const values = [text(input.name, 'supplier'), text(input.phone, 'phone', { required: false, max: 40 }), text(input.note, 'note', { required: false, max: 200 })];
  return refuseDuplicates(() => {
    const row = id
      ? db.prepare('UPDATE suppliers SET name = ?, phone = ?, note = ? WHERE id = ? RETURNING id, name, phone, note').get(...values, id)
      : db.prepare('INSERT INTO suppliers (name, phone, note) VALUES (?, ?, ?) RETURNING id, name, phone, note').get(...values);
    if (!row) throw new Problem(404, 'noSupplier');
    return row;
  }, 'supplierExists');
}

// Orders

export function createOrder(db, { supplierId, items, expected, note, requestId, employeeId }) {
  requestKey(requestId);
  const date = day(expected);
  const cleanNote = text(note, 'note', { required: false, max: 200 });
  if (!Array.isArray(items) || !items.length || items.length > 500) throw new Problem(400, 'orderEmpty');
  return transaction(db, () => {
    const done = db.prepare('SELECT id FROM orders WHERE request_id = ?').get(requestId);
    if (done) return getOrder(db, done.id);
    if (!db.prepare('SELECT 1 FROM suppliers WHERE id = ?').get(Number(supplierId) || 0)) throw new Problem(400, 'noSupplier');
    const id = Number(
      db.prepare('INSERT INTO orders (request_id, supplier_id, expected, note, employee_id) VALUES (?, ?, ?, ?, ?)').run(requestId, supplierId, date, cleanNote, employeeId).lastInsertRowid,
    );
    const add = db.prepare('INSERT INTO order_items (order_id, product_id, quantity, unit_cost) VALUES (?, ?, ?, ?)');
    for (const item of items) {
      getProduct(db, item?.productId);
      add.run(id, item.productId, count(item.quantity), amount(item.unitCost));
    }
    return getOrder(db, id);
  });
}

/** Newest first. Costs are only included when asked for. */
export function listOrders(db, { withCost = false, id } = {}) {
  const orders = db
    .prepare(
      `SELECT o.id, o.expected, o.note, o.cancelled, o.created_at AS createdAt, s.name AS supplier, s.phone, e.name AS employee
       FROM orders o JOIN suppliers s ON s.id = o.supplier_id JOIN employees e ON e.id = o.employee_id
       WHERE ?1 IS NULL OR o.id = ?1 ORDER BY o.id DESC LIMIT 200`,
    )
    .all(id ?? null);
  const items = db.prepare(
    `SELECT i.id AS itemId, i.quantity, i.received, i.unit_cost AS unitCost, ${PRODUCT_FIELDS}
     FROM order_items i JOIN window_products p ON p.id = i.product_id WHERE i.order_id = ? ORDER BY i.id`,
  );
  return orders.map(({ cancelled, ...order }) => {
    const lines = items.all(order.id).map(({ itemId, id: productId, unitCost, ...row }) => ({ ...toProduct(row), id: itemId, productId, ...(withCost && { unitCost }) }));
    const status = cancelled ? 'cancelled' : lines.every((l) => l.received === l.quantity) ? 'received' : lines.some((l) => l.received) ? 'part' : 'open';
    return { ...order, status, items: lines };
  });
}

function getOrder(db, id, options) {
  const [order] = listOrders(db, { ...options, id });
  if (!order) throw new Problem(404, 'noOrder');
  return order;
}

/** Puts arrived pieces into a section. The price paid becomes the window's cost. */
export function receive(db, { orderId, itemId, quantity, toSectionId, requestId, employeeId }) {
  return transaction(db, () => {
    const order = getOrder(db, orderId, { withCost: true });
    if (db.prepare('SELECT 1 FROM movements WHERE request_id = ?').get(requestKey(requestId))) return getOrder(db, orderId);
    const item = order.items.find((i) => i.id === itemId);
    if (order.status === 'cancelled' || order.status === 'received' || !item) throw new Problem(409, 'orderClosed');
    const left = item.quantity - item.received;
    if (count(quantity) > left) throw new Problem(409, 'onlyOrdered', { left });
    applyMove(db, { productId: item.productId, action: 'add', quantity, toSectionId, note: order.supplier.slice(0, 200), requestId, employeeId });
    db.prepare('UPDATE order_items SET received = received + ? WHERE id = ?').run(quantity, itemId);
    if (item.unitCost !== null) db.prepare('UPDATE window_products SET cost = ? WHERE id = ?').run(item.unitCost, item.productId);
    return getOrder(db, orderId);
  });
}

/** What has already arrived stays in stock; the rest is no longer expected. */
export function cancelOrder(db, id) {
  const { status } = getOrder(db, id);
  if (status === 'cancelled' || status === 'received') throw new Problem(409, 'orderClosed');
  db.prepare('UPDATE orders SET cancelled = 1 WHERE id = ?').run(id);
}

/** Windows that are low even counting what is on the way. Suggests enough for another 90 days like the last. */
export function reorderList(db) {
  return db
    .prepare(
      `SELECT * FROM (
         SELECT ${PRODUCT_FIELDS},
           (SELECT coalesce(sum(quantity), 0) FROM inventory_locations WHERE product_id = p.id) AS total,
           (SELECT coalesce(sum(i.quantity - i.received), 0) FROM order_items i JOIN orders o ON o.id = i.order_id
            WHERE i.product_id = p.id AND i.received < i.quantity AND o.cancelled = 0) AS onOrder,
           (SELECT coalesce(sum(CASE action WHEN 'sell' THEN quantity WHEN 'return' THEN -quantity END), 0) FROM movements
            WHERE product_id = p.id AND created_at >= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-90 days')) AS sold
         FROM window_products p
       ) WHERE total + onOrder <= ${LOW_STOCK} ORDER BY sold DESC, total, brand, model LIMIT 500`,
    )
    .all()
    .map((row) => ({ ...toProduct(row), suggested: Math.max(row.sold, LOW_STOCK + 1) - row.total - row.onOrder }));
}
