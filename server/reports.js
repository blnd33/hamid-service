import { day } from './check.js';
import { PRODUCT_FIELDS, toProduct } from './search.js';

const SLOW_DAYS = 90;

// Every sale counts up and every return counts down, on the day it happened. A return counts against the original seller.
const LEDGER = `
  SELECT m.product_id, m.action, coalesce(s.employee_id, m.employee_id) AS employee_id, date(m.created_at, 'localtime') AS day,
         CASE m.action WHEN 'sell' THEN m.quantity ELSE -m.quantity END AS n, m.unit_price AS price, m.unit_cost AS cost
  FROM movements m LEFT JOIN movements s ON s.id = m.sale_id
  WHERE m.action IN ('sell', 'return')`;
const SUMS = `
  coalesce(sum(n), 0) AS pieces,
  coalesce(sum(n * coalesce(price, 0)), 0) AS sales,
  coalesce(sum(n * (price - cost)), 0) AS profit`;

/** Sales between two days, both included. For the owner only: it shows profit. */
export function report(db, { from, to, by = 'day' }) {
  const days = [day(from) ?? '0000-01-01', day(to) ?? '9999-12-31'];
  const ledger = `FROM (${LEDGER}) l`;
  const inside = 'WHERE l.day BETWEEN ? AND ?';
  const all = (sql) => db.prepare(sql).all(...days);
  const period = by === 'month' ? 'substr(l.day, 1, 7)' : 'l.day';
  return {
    totals: all(
      `SELECT ${SUMS}, coalesce(sum(CASE action WHEN 'return' THEN -n END), 0) AS returned,
              coalesce(sum(CASE WHEN price IS NULL OR cost IS NULL THEN n END), 0) AS withoutCost ${ledger} ${inside}`,
    )[0],
    periods: all(`SELECT ${period} AS period, ${SUMS} ${ledger} ${inside} GROUP BY 1 ORDER BY 1 DESC LIMIT 400`),
    employees: all(`SELECT e.name, ${SUMS} ${ledger} JOIN employees e ON e.id = l.employee_id ${inside} GROUP BY e.id ORDER BY sales DESC, pieces DESC`),
    best: all(
      `SELECT ${PRODUCT_FIELDS}, b.pieces AS sold, b.sales, b.profit
       FROM (SELECT l.product_id, ${SUMS} ${ledger} ${inside} GROUP BY l.product_id) b JOIN window_products p ON p.id = b.product_id
       WHERE b.pieces > 0 ORDER BY sold DESC, b.sales DESC LIMIT 15`,
    ).map(toProduct),
    slow: slowStock(db),
    stock: db
      .prepare(
        `SELECT coalesce(sum(l.quantity), 0) AS pieces, coalesce(sum(l.quantity * p.cost), 0) AS cost, coalesce(sum(l.quantity * p.price), 0) AS price
         FROM inventory_locations l JOIN window_products p ON p.id = l.product_id`,
      )
      .get(),
  };
}

/** In stock, first stocked over 90 days ago, and none sold in the last 90. Most money tied up first. */
function slowStock(db) {
  return db
    .prepare(
      `SELECT ${PRODUCT_FIELDS}, h.total, h.total * p.cost AS value,
              (SELECT max(created_at) FROM movements WHERE product_id = p.id AND action = 'sell') AS lastSold
       FROM (SELECT product_id, sum(quantity) AS total FROM inventory_locations GROUP BY product_id HAVING total > 0) h
       JOIN window_products p ON p.id = h.product_id
       WHERE (SELECT min(created_at) FROM movements WHERE product_id = p.id) < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-${SLOW_DAYS} days')
         AND coalesce(lastSold, '') < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-${SLOW_DAYS} days')
       ORDER BY value DESC, h.total DESC LIMIT 50`,
    )
    .all()
    .map(toProduct);
}
