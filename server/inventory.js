import { findBrand } from '../locales/brands.js';
import { transaction } from './db.js';
import { Problem } from './problem.js';
import { STOCK_LEVEL, withLocations } from './search.js';

const MAX_QUANTITY = 100_000;
const ACTIONS = {
  add: { to: true },
  sell: { from: true },
  transfer: { from: true, to: true },
  remove: { from: true, needsReason: true },
};

function text(value, field, { required = true, max = 80 } = {}) {
  const clean = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  if (required && !clean) throw new Problem(400, 'required', { field });
  if (clean.length > max) throw new Problem(400, 'tooLong', { field, max });
  return clean;
}

function refuseDuplicates(work, codeFor) {
  try {
    return work();
  } catch (error) {
    if (/UNIQUE constraint failed/.test(error.message)) throw new Problem(409, codeFor(error.message));
    throw error;
  }
}

// Products

function checkProduct(input) {
  const year = Number(input.year);
  if (!Number.isInteger(year) || year < 1900 || year > 2100) throw new Problem(400, 'year');
  if (!['front', 'rear'].includes(input.position)) throw new Problem(400, 'position');
  const code = text(input.code, 'code');
  const brand = text(input.brand, 'brand');
  return [
    code,
    findBrand(brand)?.en ?? brand,
    text(input.model, 'model'),
    year,
    input.position,
    text(input.variant, 'variant', { required: false }),
  ];
}

const productClash = (detail) =>
  detail.includes('window_products.code')
    ? 'codeTaken'
    : 'productExists';

export function createProduct(db, input) {
  const values = checkProduct(input);
  const { lastInsertRowid } = refuseDuplicates(
    () => db.prepare('INSERT INTO window_products (code, brand, model, year, position, variant) VALUES (?, ?, ?, ?, ?, ?)').run(...values),
    productClash,
  );
  return getProduct(db, Number(lastInsertRowid));
}

export function updateProduct(db, id, input) {
  const values = checkProduct(input);
  refuseDuplicates(
    () => db.prepare('UPDATE window_products SET code = ?, brand = ?, model = ?, year = ?, position = ?, variant = ? WHERE id = ?').run(...values, id),
    productClash,
  );
  return getProduct(db, id);
}

export function getProduct(db, id) {
  const row = db.prepare('SELECT id, code, brand, model, year, position, variant FROM window_products WHERE id = ?').get(id);
  if (!row) throw new Problem(404, 'noProduct');
  return withLocations(db, [row])[0];
}

export function listBrands(db) {
  return db
    .prepare(
      `SELECT p.brand, count(DISTINCT p.id) AS windows, coalesce(sum(l.quantity), 0) AS pieces
       FROM window_products p LEFT JOIN inventory_locations l ON l.product_id = p.id
       GROUP BY p.brand ORDER BY windows DESC, p.brand`,
    )
    .all();
}

// Sections

const sectionClash = () => 'sectionExists';

export function createSection(db, input) {
  const name = text(input.name, 'section', { max: 40 });
  const { lastInsertRowid } = refuseDuplicates(() => db.prepare('INSERT INTO sections (name) VALUES (?)').run(name), sectionClash);
  return { id: Number(lastInsertRowid), name };
}

export function renameSection(db, id, input) {
  const name = text(input.name, 'section', { max: 40 });
  const { changes } = refuseDuplicates(() => db.prepare('UPDATE sections SET name = ? WHERE id = ?').run(name, id), sectionClash);
  if (!changes) throw new Problem(404, 'noSection');
  return { id, name };
}

export function listSections(db) {
  return db
    .prepare(
      `SELECT s.id, s.name, coalesce(sum(l.quantity), 0) AS pieces, count(l.product_id) AS products
       FROM sections s LEFT JOIN inventory_locations l ON l.section_id = s.id AND l.quantity > 0
       GROUP BY s.id ORDER BY s.name`,
    )
    .all();
}

// Stock

function sectionName(db, id, missing) {
  const row = Number.isInteger(id) && db.prepare('SELECT name FROM sections WHERE id = ?').get(id);
  if (!row) throw new Problem(400, missing);
  return row.name;
}

/**
 * The only way stock changes. Updates the section quantities and writes the history
 * entry as one unit. Repeating a requestId has no further effect.
 */
export function moveStock(db, { productId, action, quantity, fromSectionId, toSectionId, note, requestId, employeeId }) {
  const rule = Object.hasOwn(ACTIONS, action) ? ACTIONS[action] : null;
  if (!rule) throw new Problem(400, 'unknownAction');
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY)
    throw new Problem(400, 'quantity', { max: MAX_QUANTITY });
  if (typeof requestId !== 'string' || !requestId || requestId.length > 100) throw new Problem(400, 'requestId');
  const cleanNote = text(note, rule.needsReason ? 'reason' : 'note', { required: !!rule.needsReason, max: 200 });

  return transaction(db, () => {
    if (db.prepare('SELECT 1 FROM movements WHERE request_id = ?').get(requestId)) return getProduct(db, productId);
    getProduct(db, productId);
    const from = rule.from ? sectionName(db, fromSectionId, 'chooseSource') : null;
    if (rule.to) sectionName(db, toSectionId, 'chooseTarget');
    if (rule.from && rule.to && fromSectionId === toSectionId) throw new Problem(400, 'sameSection');

    if (rule.from) {
      const { changes } = db
        .prepare('UPDATE inventory_locations SET quantity = quantity - ? WHERE product_id = ? AND section_id = ? AND quantity >= ?')
        .run(quantity, productId, fromSectionId, quantity);
      if (!changes) {
        const held = db.prepare('SELECT quantity FROM inventory_locations WHERE product_id = ? AND section_id = ?').get(productId, fromSectionId);
        throw new Problem(409, held?.quantity ? 'onlyHas' : 'hasNone', { section: from, held: held?.quantity });
      }
    }
    if (rule.to) {
      db.prepare(
        `INSERT INTO inventory_locations (product_id, section_id, quantity) VALUES (?, ?, ?)
         ON CONFLICT (product_id, section_id) DO UPDATE SET quantity = quantity + excluded.quantity`,
      ).run(productId, toSectionId, quantity);
    }
    db.prepare(
      `INSERT INTO movements (request_id, product_id, action, quantity, from_section_id, to_section_id, employee_id, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(requestId, productId, action, quantity, rule.from ? fromSectionId : null, rule.to ? toSectionId : null, employeeId, cleanNote);
    return getProduct(db, productId);
  });
}

/** Newest first. Pass the last id seen as `before` to read further back. */
export function listMovements(db, { productId, before, limit = 50 }) {
  const where = [];
  const params = [];
  if (productId) where.push('m.product_id = ?') && params.push(productId);
  if (before) where.push('m.id < ?') && params.push(before);
  return db
    .prepare(
      `SELECT m.id, m.action, m.quantity, m.note, m.created_at AS createdAt, m.product_id AS productId,
              p.brand, p.model, p.year, p.position, p.variant,
              f.name AS fromSection, t.name AS toSection, e.name AS employee
       FROM movements m
       JOIN window_products p ON p.id = m.product_id
       JOIN employees e ON e.id = m.employee_id
       LEFT JOIN sections f ON f.id = m.from_section_id
       LEFT JOIN sections t ON t.id = m.to_section_id
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY m.id DESC LIMIT ?`,
    )
    .all(...params, limit);
}

export function summary(db) {
  const empty = `FROM window_products p WHERE ${STOCK_LEVEL.out}`;
  return {
    pieces: db.prepare('SELECT coalesce(sum(quantity), 0) AS n FROM inventory_locations').get().n,
    products: db.prepare('SELECT count(*) AS n FROM window_products').get().n,
    soldToday: db
      .prepare(
        `SELECT coalesce(sum(quantity), 0) AS n FROM movements
         WHERE action = 'sell' AND created_at >= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', 'localtime', 'start of day', 'utc')`,
      )
      .get().n,
    low: db.prepare(`SELECT count(*) AS n FROM window_products p WHERE ${STOCK_LEVEL.low}`).get().n,
    outOfStock: {
      total: db.prepare(`SELECT count(*) AS n ${empty}`).get().n,
      items: db.prepare(`SELECT p.id, p.code, p.brand, p.model, p.year, p.position, p.variant ${empty} ORDER BY p.brand, p.model, p.year DESC LIMIT 8`).all(),
    },
  };
}
