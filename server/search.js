import { normalize } from './words.js';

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
export function findProducts(db, { q = '', sectionId, limit = 20, offset = 0 } = {}) {
  const where = [];
  const params = [];
  if (q.trim()) {
    const match = toMatch(q);
    if (!match) return { items: [], total: 0 };
    where.push('p.id IN (SELECT rowid FROM product_search WHERE product_search MATCH ?)');
    params.push(match);
  }
  if (sectionId) {
    where.push('p.id IN (SELECT product_id FROM inventory_locations WHERE section_id = ? AND quantity > 0)');
    params.push(sectionId);
  }
  const from = `FROM window_products p ${where.length ? `WHERE ${where.join(' AND ')}` : ''}`;
  const { total } = db.prepare(`SELECT count(*) AS total ${from}`).get(...params);
  const rows = db
    .prepare(
      `SELECT p.id, p.code, p.brand, p.model, p.year, p.position, p.variant ${from}
       ORDER BY p.code = ? DESC, p.brand, p.model, p.year DESC, p.position, p.variant LIMIT ? OFFSET ?`,
    )
    .all(...params, q.trim(), limit, offset);
  return { items: withLocations(db, rows), total };
}

/** Adds `locations` and the summed `total` to product rows. */
export function withLocations(db, products) {
  const byId = new Map(products.map((p) => [p.id, { ...p, total: 0, locations: [] }]));
  const rows = db
    .prepare(
      `SELECT l.product_id AS productId, l.section_id AS sectionId, s.name AS section, l.quantity
       FROM inventory_locations l JOIN sections s ON s.id = l.section_id
       WHERE l.quantity > 0 AND l.product_id IN (SELECT value FROM json_each(?))
       ORDER BY s.name`,
    )
    .all(JSON.stringify([...byId.keys()]));
  for (const { productId, ...location } of rows) {
    const product = byId.get(productId);
    product.locations.push(location);
    product.total += location.quantity;
  }
  return [...byId.values()];
}
