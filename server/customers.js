import { amount, count, day, refuseDuplicates, requestKey, text } from './check.js';
import { transaction } from './db.js';
import { getProduct, listMovements } from './inventory.js';
import { Problem } from './problem.js';
import { HOLDING } from './search.js';

// Customers. What someone owes is always worked out from sales, returns and payments, never stored.

const BALANCE = `(
  SELECT coalesce(sum(CASE m.action WHEN 'sell' THEN 1 ELSE -1 END * m.quantity * coalesce(m.unit_price, 0)), 0)
  FROM movements m WHERE m.customer_id = c.id
) - (SELECT coalesce(sum(p.amount), 0) FROM payments p WHERE p.customer_id = c.id)`;

const readCustomer = (input) => [
  text(input.name, 'customer', { max: 80 }),
  text(input.phone, 'phone', { required: false, max: 40 }),
  text(input.note, 'note', { required: false, max: 200 }),
];

export function createCustomer(db, input) {
  const { lastInsertRowid } = refuseDuplicates(
    () => db.prepare('INSERT INTO customers (name, phone, note) VALUES (?, ?, ?)').run(...readCustomer(input)),
    'customerExists',
  );
  return getCustomer(db, Number(lastInsertRowid));
}

/** The customer someone means by a typed name: the one already on the list, or a new one. */
export function customerNamed(db, input) {
  const [name, phone] = readCustomer(input);
  const digits = (value) => value.replace(/\D/g, '');
  const same = db
    .prepare('SELECT id, phone FROM customers WHERE lower(name) = lower(?)')
    .all(name)
    .filter((c) => !phone || digits(c.phone) === digits(phone));
  if (same.length > 1) throw new Problem(409, 'whichCustomer');
  return same.length ? getCustomer(db, same[0].id) : createCustomer(db, input);
}

export function updateCustomer(db, id, input) {
  refuseDuplicates(() => db.prepare('UPDATE customers SET name = ?, phone = ?, note = ? WHERE id = ?').run(...readCustomer(input), id), 'customerExists');
  return getCustomer(db, id);
}

export function getCustomer(db, id) {
  const row = db.prepare(`SELECT c.id, c.name, c.phone, c.note, ${BALANCE} AS balance FROM customers c WHERE c.id = ?`).get(id);
  if (!row) throw new Problem(404, 'noCustomer');
  return row;
}
export const customerBalance = (db, id) => getCustomer(db, id).balance;

/** A customer with everything they bought, returned, paid and reserved. */
export function customerPage(db, id) {
  return {
    ...getCustomer(db, id),
    movements: listMovements(db, { customerId: id, limit: 100 }),
    payments: db
      .prepare(
        `SELECT p.id, p.amount, p.note, p.created_at AS createdAt, e.name AS employee
         FROM payments p JOIN employees e ON e.id = p.employee_id WHERE p.customer_id = ? ORDER BY p.id DESC LIMIT 100`,
      )
      .all(id),
    reservations: listReservations(db, { customerId: id }),
  };
}

/** Those who owe the most come first. `owed` is what everyone owes together. */
export function listCustomers(db, { q = '', owing = false, limit = 200 } = {}) {
  const all = `SELECT c.id, c.name, c.phone, c.note, ${BALANCE} AS balance FROM customers c`;
  const like = `%${q.trim().replace(/[\\%_]/g, '\\$&')}%`;
  const items = db
    .prepare(
      `SELECT * FROM (${all}) WHERE (name LIKE ?1 ESCAPE '\\' OR replace(phone, ' ', '') LIKE replace(?1, ' ', '') ESCAPE '\\') ${owing ? 'AND balance > 0' : ''}
       ORDER BY max(balance, 0) DESC, name LIMIT ?2`,
    )
    .all(like, limit);
  return { items, owed: db.prepare(`SELECT coalesce(sum(balance), 0) AS n FROM (${all}) WHERE balance > 0`).get().n };
}

export function addPayment(db, { customerId, amount: given, note, requestId, employeeId }) {
  const value = amount(given);
  if (!value) throw new Problem(400, 'amount');
  requestKey(requestId);
  const cleanNote = text(note, 'note', { required: false, max: 200 });
  return transaction(db, () => {
    const { balance } = getCustomer(db, customerId);
    if (db.prepare('SELECT 1 FROM payments WHERE request_id = ?').get(requestId)) return getCustomer(db, customerId);
    if (value > balance) throw new Problem(409, 'owesOnly', { amount: Math.max(0, balance) });
    db.prepare('INSERT INTO payments (request_id, customer_id, amount, employee_id, note) VALUES (?, ?, ?, ?, ?)').run(requestId, customerId, value, employeeId, cleanNote);
    return getCustomer(db, customerId);
  });
}

// Reservations

export function reserve(db, { productId, customerId, quantity, until, note, requestId, employeeId }) {
  count(quantity);
  requestKey(requestId);
  const lastDay = day(until);
  if (lastDay && lastDay < db.prepare("SELECT date('now', 'localtime') AS d").get().d) throw new Problem(400, 'date');
  const cleanNote = text(note, 'note', { required: false, max: 200 });
  return transaction(db, () => {
    const done = db.prepare('SELECT id FROM reservations WHERE request_id = ?').get(requestId);
    if (done) return done;
    getCustomer(db, customerId);
    const product = getProduct(db, productId);
    const free = Math.max(0, product.total - product.reserved);
    if (quantity > free) throw new Problem(409, 'onlyFree', { free });
    const { lastInsertRowid } = db
      .prepare('INSERT INTO reservations (request_id, product_id, customer_id, quantity, until, note, employee_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(requestId, productId, customerId, quantity, lastDay, cleanNote, employeeId);
    return { id: Number(lastInsertRowid) };
  });
}

/** Everything still reserved, oldest date first. Those past their date no longer hold stock. */
export function listReservations(db, { productId, customerId } = {}) {
  return db
    .prepare(
      `SELECT r.*, w.code, w.brand, w.model, w.year, w.year_to AS yearTo, w.position, w.corner, w.variant, c.name AS customer, c.phone, e.name AS employee
       FROM (SELECT id, product_id AS productId, customer_id AS customerId, employee_id, quantity, until, note, created_at AS createdAt, NOT (${HOLDING}) AS expired
             FROM reservations WHERE quantity > 0) r
       JOIN window_products w ON w.id = r.productId JOIN customers c ON c.id = r.customerId JOIN employees e ON e.id = r.employee_id
       WHERE (?1 IS NULL OR r.productId = ?1) AND (?2 IS NULL OR r.customerId = ?2) ORDER BY r.until IS NULL, r.until, r.id`,
    )
    .all(productId ?? null, customerId ?? null)
    .map(({ employee_id: _, ...r }) => ({ ...r, expired: Boolean(r.expired) }));
}

export function cancelReservation(db, id) {
  const { changes } = db.prepare('UPDATE reservations SET quantity = 0 WHERE id = ? AND quantity > 0').run(id);
  if (!changes) throw new Problem(404, 'noReservation');
}
