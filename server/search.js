import { normalize } from '../locales/normalize.js';

/** At this many pieces or fewer, a window counts as running low. */
export const LOW_STOCK = 2;
const HELD = '(SELECT coalesce(sum(l.quantity), 0) FROM inventory_locations l WHERE l.product_id = p.id)';
export const STOCK_LEVEL = {
  available: `${HELD} > ${LOW_STOCK}`,
  low: `${HELD} BETWEEN 1 AND ${LOW_STOCK}`,
  out: `${HELD} = 0`,
};
/** Everything about a window that any employee may see. The cost is not here on purpose. */
export const PRODUCT_FIELDS = 'p.id, p.code, p.brand, p.model, p.year, p.year_to AS yearTo, p.position, p.corner, p.variant, p.tint, p.features, p.price';
export const toProduct = (row) => ({ ...row, features: row.features ? row.features.split(' ') : [] });
/** Reservations that still hold stock: not used up, and not past their date. */
export const HOLDING = "quantity > 0 AND (until IS NULL OR until >= date('now', 'localtime'))";
const GLASS_ORDER = "CASE p.position WHEN 'front' THEN 0 WHEN 'rear' THEN 1 WHEN 'door' THEN 2 WHEN 'quarter' THEN 3 ELSE 4 END, p.corner";

/** Turns what someone typed into a safe full-text query: every word must match, in any order. */
function toMatch(q) {
  const words = [];
  for (const word of normalize(q.slice(0, 200)).split(/\s+/)) {
    const parts = word.match(/[\p{L}\p{N}\p{M}]+/gu);
    if (!parts) continue;
    // Hyphenated words match as typed (CR-V) or run together (CRV).
    const asTyped = `"${parts.join(' ')}"*`;
    words.push(parts.length > 1 ? `(${asTyped} OR "${parts.join('')}"*)` : asTyped);
  }
  return words.join(' AND ');
}

/** Finds products with their total stock and every section that holds them. */
export function findProducts(db, { q = '', sectionId, brand, stock, position, limit = 20, offset = 0 } = {}) {
  const where = [];
  const params = [];
  if (q.trim()) {
    const match = toMatch(q);
    if (!match) return { items: [], total: 0 };
    where.push('p.id IN (SELECT rowid / 100 FROM product_search WHERE product_search MATCH ?)');
    params.push(match);
  }
  if (sectionId) {
    where.push('p.id IN (SELECT product_id FROM inventory_locations WHERE section_id = ? AND quantity > 0)');
    params.push(sectionId);
  }
  if (brand) {
    where.push('(p.brand = ? OR p.id IN (SELECT product_id FROM product_cars WHERE brand = ?))');
    params.push(brand, brand);
  }
  if (position) {
    where.push('p.position = ?');
    params.push(position);
  }
  if (Object.hasOwn(STOCK_LEVEL, stock ?? '')) where.push(STOCK_LEVEL[stock]);
  const from = `FROM window_products p ${where.length ? `WHERE ${where.join(' AND ')}` : ''}`;
  const { total } = db.prepare(`SELECT count(*) AS total ${from}`).get(...params);
  const rows = db
    .prepare(
      `SELECT ${PRODUCT_FIELDS} ${from}
       ORDER BY p.code = ? DESC, p.brand, p.model, p.year DESC, ${GLASS_ORDER}, p.variant LIMIT ? OFFSET ?`,
    )
    .all(...params, q.trim(), limit, offset);
  return { items: withLocations(db, rows.map(toProduct)), total };
}

/** Adds where each product is, its other cars, what is reserved or on the way, and its stock level. */
export function withLocations(db, products) {
  const byId = new Map(products.map((p) => [p.id, { ...p, total: 0, reserved: 0, onOrder: 0, locations: [], cars: [] }]));
  const ids = JSON.stringify([...byId.keys()]);
  const each = (sql, work) => {
    for (const { productId, ...row } of db.prepare(sql).all(ids)) work(byId.get(productId), row);
  };
  const THESE = 'product_id IN (SELECT value FROM json_each(?))';
  each(
    `SELECT l.product_id AS productId, l.section_id AS sectionId, s.name AS section, l.quantity
     FROM inventory_locations l JOIN sections s ON s.id = l.section_id
     WHERE l.quantity > 0 AND l.${THESE} ORDER BY s.name`,
    (p, location) => {
      p.locations.push(location);
      p.total += location.quantity;
    },
  );
  each(`SELECT product_id AS productId, brand, model, year, year_to AS yearTo FROM product_cars WHERE ${THESE} ORDER BY n`, (p, car) => p.cars.push(car));
  each(`SELECT product_id AS productId, sum(quantity) AS n FROM reservations WHERE ${HOLDING} AND ${THESE} GROUP BY product_id`, (p, { n }) => (p.reserved = n));
  each(
    `SELECT i.product_id AS productId, sum(i.quantity - i.received) AS n FROM order_items i JOIN orders o ON o.id = i.order_id
     WHERE i.received < i.quantity AND o.cancelled = 0 AND i.${THESE} GROUP BY i.product_id`,
    (p, { n }) => (p.onOrder = n),
  );
  for (const p of byId.values()) {
    const level = !p.total ? 'out' : p.total <= LOW_STOCK ? 'low' : 'available';
    p.level = p.total && p.reserved >= p.total ? 'reserved' : level;
  }
  return [...byId.values()];
}
