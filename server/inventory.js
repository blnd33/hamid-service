import { transaction } from './db.js';
import { Problem } from './problem.js';
import { withLocations } from './search.js';

const MAX_QUANTITY = 100_000;
const ACTIONS = {
  add: { to: true },
  sell: { from: true },
  transfer: { from: true, to: true },
  remove: { from: true, needsReason: true },
};

function text(value, label, { required = true, max = 80 } = {}) {
  const clean = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  if (required && !clean) throw new Problem(400, `Enter the ${label}.`);
  if (clean.length > max) throw new Problem(400, `The ${label} can be at most ${max} characters.`);
  return clean;
}

function refuseDuplicates(work, message) {
  try {
    return work();
  } catch (error) {
    if (/UNIQUE constraint failed/.test(error.message)) throw new Problem(409, message(error.message));
    throw error;
  }
}

// Products

function checkProduct(input) {
  const year = Number(input.year);
  if (!Number.isInteger(year) || year < 1900 || year > 2100) throw new Problem(400, 'Enter the year as four digits, like 2020.');
  if (!['front', 'rear'].includes(input.position)) throw new Problem(400, 'Choose front or rear.');
  return [
    text(input.code, 'product code'),
    text(input.brand, 'car brand'),
    text(input.model, 'car model'),
    year,
    input.position,
    text(input.variant, 'variant', { required: false }),
  ];
}

const productClash = (detail) =>
  detail.includes('window_products.code')
    ? 'Another product already has this code.'
    : 'This window already exists. Open it and add stock to a section instead.';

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
  if (!row) throw new Problem(404, 'This product does not exist.');
  return withLocations(db, [row])[0];
}

// Sections

const sectionClash = () => 'A section with this name already exists.';

export function createSection(db, input) {
  const name = text(input.name, 'section name', { max: 40 });
  const { lastInsertRowid } = refuseDuplicates(() => db.prepare('INSERT INTO sections (name) VALUES (?)').run(name), sectionClash);
  return { id: Number(lastInsertRowid), name };
}

export function renameSection(db, id, input) {
  const name = text(input.name, 'section name', { max: 40 });
  const { changes } = refuseDuplicates(() => db.prepare('UPDATE sections SET name = ? WHERE id = ?').run(name, id), sectionClash);
  if (!changes) throw new Problem(404, 'This section does not exist.');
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

function sectionName(db, id, label) {
  const row = Number.isInteger(id) && db.prepare('SELECT name FROM sections WHERE id = ?').get(id);
  if (!row) throw new Problem(400, `Choose the section to ${label}.`);
  return row.name;
}

/**
 * The only way stock changes. Updates the section quantities and writes the history
 * entry as one unit. Repeating a requestId has no further effect.
 */
export function moveStock(db, { productId, action, quantity, fromSectionId, toSectionId, note, requestId, employeeId }) {
  const rule = Object.hasOwn(ACTIONS, action) ? ACTIONS[action] : null;
  if (!rule) throw new Problem(400, 'Unknown stock action.');
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY)
    throw new Problem(400, `Enter the quantity as a whole number from 1 to ${MAX_QUANTITY}.`);
  if (typeof requestId !== 'string' || !requestId || requestId.length > 100) throw new Problem(400, 'The request id is missing.');
  const cleanNote = text(note, rule.needsReason ? 'reason' : 'note', { required: !!rule.needsReason, max: 200 });

  return transaction(db, () => {
    if (db.prepare('SELECT 1 FROM movements WHERE request_id = ?').get(requestId)) return getProduct(db, productId);
    getProduct(db, productId);
    const from = rule.from ? sectionName(db, fromSectionId, 'take from') : null;
    if (rule.to) sectionName(db, toSectionId, 'put it in');
    if (rule.from && rule.to && fromSectionId === toSectionId) throw new Problem(400, 'Choose a different section to transfer to.');

    if (rule.from) {
      const { changes } = db
        .prepare('UPDATE inventory_locations SET quantity = quantity - ? WHERE product_id = ? AND section_id = ? AND quantity >= ?')
        .run(quantity, productId, fromSectionId, quantity);
      if (!changes) {
        const held = db.prepare('SELECT quantity FROM inventory_locations WHERE product_id = ? AND section_id = ?').get(productId, fromSectionId);
        throw new Problem(409, held?.quantity ? `${from} has only ${held.quantity}.` : `${from} has none of this window.`);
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
  const empty = 'FROM window_products p WHERE NOT EXISTS (SELECT 1 FROM inventory_locations l WHERE l.product_id = p.id AND l.quantity > 0)';
  return {
    pieces: db.prepare('SELECT coalesce(sum(quantity), 0) AS n FROM inventory_locations').get().n,
    products: db.prepare('SELECT count(*) AS n FROM window_products').get().n,
    soldToday: db
      .prepare(
        `SELECT coalesce(sum(quantity), 0) AS n FROM movements
         WHERE action = 'sell' AND created_at >= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', 'localtime', 'start of day', 'utc')`,
      )
      .get().n,
    outOfStock: {
      total: db.prepare(`SELECT count(*) AS n ${empty}`).get().n,
      items: db.prepare(`SELECT p.id, p.code, p.brand, p.model, p.year, p.position, p.variant ${empty} ORDER BY p.brand, p.model, p.year DESC LIMIT 8`).all(),
    },
  };
}
