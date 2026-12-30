import { brandOf } from './brands.js';
import { amount, count, refuseDuplicates, requestKey, text } from './check.js';
import { customerBalance, getCustomer } from './customers.js';
import { transaction } from './db.js';
import { CORNERS, FEATURES, NEEDS_CORNER, POSITIONS, TINTS } from '../locales/glass.js';
import { Problem } from './problem.js';
import { HOLDING, PRODUCT_FIELDS, STOCK_LEVEL, toProduct, withLocations } from './search.js';

const MAX_YEARS = 40;
const MAX_CARS = 20;
const ACTIONS = {
  add: { to: true },
  sell: { from: true },
  transfer: { from: true, to: true },
  remove: { from: true, needsReason: true },
  return: { to: true },
};

// Products

function checkCar(db, input) {
  const year = Number(input?.year);
  const yearTo = input.yearTo === undefined || input.yearTo === null || input.yearTo === '' ? year : Number(input.yearTo);
  if (!Number.isInteger(year) || year < 1900 || year > 2100) throw new Problem(400, 'year');
  if (!Number.isInteger(yearTo) || yearTo < year || yearTo > 2100 || yearTo - year >= MAX_YEARS) throw new Problem(400, 'yearTo', { max: MAX_YEARS });
  return { brand: brandOf(db, text(input.brand, 'brand')), model: text(input.model, 'model'), year, yearTo };
}

function checkProduct(db, input) {
  const car = checkCar(db, input);
  if (!Object.hasOwn(POSITIONS, input.position)) throw new Problem(400, 'position');
  const needsCorner = NEEDS_CORNER.includes(input.position);
  if (needsCorner && !Object.hasOwn(CORNERS, input.corner ?? '')) throw new Problem(400, 'corner');
  const features = input.features ?? [];
  if (!Array.isArray(features) || features.some((f) => !Object.hasOwn(FEATURES, f)) || (input.tint && !Object.hasOwn(TINTS, input.tint)))
    throw new Problem(400, 'detail');
  const cars = input.cars ?? [];
  if (!Array.isArray(cars) || cars.length > MAX_CARS) throw new Problem(400, 'cars', { max: MAX_CARS });
  return {
    code: text(input.code, 'code', { required: false }),
    ...car,
    position: input.position,
    corner: needsCorner ? input.corner : '',
    variant: text(input.variant, 'variant', { required: false }),
    tint: input.tint ?? '',
    features: Object.keys(FEATURES).filter((f) => features.includes(f)).join(' '),
    cars: cars.map((c) => checkCar(db, c)),
    price: amount(input.price),
    cost: amount(input.cost),
  };
}

/** The window that is already this same glass for any of the same cars and years, if there is one. */
function findSame(db, product, ignoreId = 0) {
  const find = db.prepare(
    `SELECT id, code FROM window_products
     WHERE id <> ?5 AND position = ?6 AND corner = ?7 AND variant = ?8 AND tint = ?9 AND features = ?10
     AND id IN (SELECT id FROM window_products WHERE brand = ?1 AND model = ?2 AND year <= ?4 AND year_to >= ?3
                UNION ALL SELECT product_id FROM product_cars WHERE brand = ?1 AND model = ?2 AND year <= ?4 AND year_to >= ?3) LIMIT 1`,
  );
  for (const car of [product, ...product.cars]) {
    const same = find.get(car.brand, car.model, car.year, car.yearTo, ignoreId, product.position, product.corner, product.variant, product.tint, product.features);
    if (same) return same;
  }
}

/** A new window without a code gets one made up from the car. */
function saveProduct(db, id, product) {
  const { cars, ...row } = product;
  row.code ||= makeCode(db, product);
  if (db.prepare('SELECT 1 FROM window_products WHERE code = ? AND id <> ?').get(row.code, id ?? 0)) throw new Problem(409, 'codeTaken');
  const same = findSame(db, product, id ?? 0);
  if (same) throw new Problem(409, 'productExists', { code: same.code });
  const names = ['code', 'brand', 'model', 'year', 'yearTo', 'position', 'corner', 'variant', 'tint', 'features', 'price', 'cost'];
  const columns = names.map((n) => (n === 'yearTo' ? 'year_to' : n));
  const values = names.map((n) => row[n]);
  if (id) {
    db.prepare('DELETE FROM product_cars WHERE product_id = ?').run(id);
    db.prepare(`UPDATE window_products SET ${columns.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`).run(...values, id);
  } else {
    id = Number(db.prepare(`INSERT INTO window_products (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`).run(...values).lastInsertRowid);
  }
  const add = db.prepare('INSERT INTO product_cars VALUES (?, ?, ?, ?, ?, ?)');
  cars.forEach((c, i) => add.run(id, i + 1, c.brand, c.model, c.year, c.yearTo));
  return id;
}

/** Only the owner may set prices; without `prices` any amounts sent are ignored. */
export function createProduct(db, input, { prices = true } = {}) {
  const product = checkProduct(db, prices ? input : { ...input, price: null, cost: null });
  return transaction(db, () => getProduct(db, saveProduct(db, null, product)));
}

export function updateProduct(db, id, input, { prices = true } = {}) {
  return transaction(db, () => {
    const old = getProduct(db, id, { withCost: true });
    const kept = prices ? { cost: input.cost === undefined ? old.cost : input.cost } : { price: old.price, cost: old.cost };
    const product = checkProduct(db, { ...input, ...kept });
    saveProduct(db, id, { ...product, code: product.code || old.code });
    return getProduct(db, id);
  });
}

/** For importing, inside the caller's transaction. Finds the same window or adds it. */
export function findOrAddProduct(db, input) {
  const product = checkProduct(db, input);
  const sameCode = product.code && db.prepare('SELECT id FROM window_products WHERE code = ?').get(product.code);
  const same = sameCode || findSame(db, product);
  if (same) return { id: same.id, isNew: false };
  return { id: saveProduct(db, null, product), isNew: true };
}

function makeCode(db, p) {
  const short = (s) => s.replace(/[^\p{L}\p{N}]/gu, '').slice(0, 3);
  const two = (year) => String(year).slice(-2);
  const years = p.year === p.yearTo ? [two(p.year)] : [two(p.year), two(p.yearTo)];
  const corner = p.corner.split('-').map((w) => w[0] ?? '').join('');
  const base = [short(p.brand), short(p.model), ...years, p.position[0] + corner].join('-').toUpperCase();
  for (let i = 1; ; i++) {
    const code = i === 1 ? base : `${base}-${i}`;
    if (!db.prepare('SELECT 1 FROM window_products WHERE code = ?').get(code)) return code;
  }
}

export function getProduct(db, id, { withCost = false } = {}) {
  const row = db.prepare(`SELECT ${PRODUCT_FIELDS}${withCost ? ', p.cost' : ''} FROM window_products p WHERE p.id = ?`).get(id);
  if (!row) throw new Problem(404, 'noProduct');
  const photos = db.prepare('SELECT id FROM product_photos WHERE product_id = ? ORDER BY id').all(id).map((p) => p.id);
  return { ...withLocations(db, [toProduct(row)])[0], photos };
}

export function listBrands(db) {
  return db
    .prepare(
      `SELECT b.brand, count(*) AS windows, coalesce(sum((SELECT sum(quantity) FROM inventory_locations l WHERE l.product_id = b.id)), 0) AS pieces
       FROM (SELECT id, brand FROM window_products UNION SELECT product_id, brand FROM product_cars) b
       GROUP BY b.brand ORDER BY windows DESC, b.brand`,
    )
    .all();
}

// Sections

export function createSection(db, input) {
  const name = text(input.name, 'section', { max: 40 });
  const { lastInsertRowid } = refuseDuplicates(() => db.prepare('INSERT INTO sections (name) VALUES (?)').run(name), 'sectionExists');
  return { id: Number(lastInsertRowid), name };
}

export function renameSection(db, id, input) {
  const name = text(input.name, 'section', { max: 40 });
  const { changes } = refuseDuplicates(() => db.prepare('UPDATE sections SET name = ? WHERE id = ?').run(name, id), 'sectionExists');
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

/** What a sale is worth, who it is for, and what they paid. Uses up the reservation it is sold to. */
function checkSale(db, product, { quantity, unitPrice, customerId, paid, reservationId }) {
  let own = 0;
  if (reservationId) {
    const r = db.prepare('SELECT product_id, customer_id, quantity FROM reservations WHERE id = ? AND quantity > 0').get(reservationId);
    if (r?.product_id !== product.id) throw new Problem(409, 'noReservation');
    customerId = r.customer_id;
    own = Math.min(quantity, r.quantity);
    db.prepare('UPDATE reservations SET quantity = quantity - ? WHERE id = ?').run(own, reservationId);
  }
  const reserved = db.prepare(`SELECT coalesce(sum(quantity), 0) AS n FROM reservations WHERE product_id = ? AND ${HOLDING}`).get(product.id).n;
  const free = Math.max(0, product.total - reserved);
  if (quantity > free && quantity <= product.total) throw new Problem(409, 'reserved', { free });
  if (customerId) getCustomer(db, customerId);
  const price = amount(unitPrice) ?? product.price;
  const value = (price ?? 0) * quantity;
  const given = amount(paid) ?? value;
  if (given > value) throw new Problem(400, 'paidTooMuch');
  if (given < value && !customerId) throw new Problem(400, 'debtNeedsCustomer');
  return { price, cost: product.cost, customerId: customerId || null, saleId: null, payment: given };
}

/** A return copies the price and cost of its sale, and clears the customer's debt before handing money back. */
function checkReturn(db, product, { quantity, saleId, refund }) {
  const sale = Number.isInteger(saleId) && db.prepare(
    `SELECT m.*, m.quantity - (SELECT coalesce(sum(quantity), 0) FROM movements r WHERE r.sale_id = m.id) AS open
     FROM movements m WHERE m.id = ? AND m.action = 'sell' AND m.product_id = ?`,
  ).get(saleId, product.id);
  if (!sale) throw new Problem(400, 'noSale');
  if (quantity > sale.open) throw new Problem(409, 'returnTooMany', { left: sale.open });
  const value = (sale.unit_price ?? 0) * quantity;
  const owed = sale.customer_id ? Math.max(0, customerBalance(db, sale.customer_id)) : 0;
  const handed = amount(refund) ?? Math.max(0, value - owed);
  if (handed > value) throw new Problem(400, 'refundTooMuch');
  return { price: sale.unit_price, cost: sale.unit_cost, customerId: sale.customer_id, saleId, payment: -handed };
}

/** Moves stock inside the caller's transaction. */
export function applyMove(db, { productId, action, quantity, fromSectionId, toSectionId, note, requestId, employeeId, ...money }) {
  const rule = Object.hasOwn(ACTIONS, action) ? ACTIONS[action] : null;
  if (!rule) throw new Problem(400, 'unknownAction');
  count(quantity);
  requestKey(requestId);
  const cleanNote = text(note, rule.needsReason ? 'reason' : 'note', { required: !!rule.needsReason, max: 200 });

  const product = getProduct(db, productId, { withCost: true });
  if (db.prepare('SELECT 1 FROM movements WHERE request_id = ?').get(requestId)) return;
  const from = rule.from ? sectionName(db, fromSectionId, 'chooseSource') : null;
  if (rule.to) sectionName(db, toSectionId, 'chooseTarget');
  if (rule.from && rule.to && fromSectionId === toSectionId) throw new Problem(400, 'sameSection');
  const deal = action === 'sell' ? checkSale(db, product, { quantity, ...money }) : action === 'return' ? checkReturn(db, product, { quantity, ...money }) : {};

  if (rule.from) {
    const { changes } = db
      .prepare('UPDATE inventory_locations SET quantity = quantity - ? WHERE product_id = ? AND section_id = ? AND quantity >= ?')
      .run(quantity, productId, fromSectionId, quantity);
    if (!changes) {
      const held = product.locations.find((l) => l.sectionId === fromSectionId)?.quantity;
      throw new Problem(409, held ? 'onlyHas' : 'hasNone', { section: from, held });
    }
  }
  if (rule.to) {
    db.prepare(
      `INSERT INTO inventory_locations (product_id, section_id, quantity) VALUES (?, ?, ?)
       ON CONFLICT (product_id, section_id) DO UPDATE SET quantity = quantity + excluded.quantity`,
    ).run(productId, toSectionId, quantity);
  }
  const { lastInsertRowid } = db.prepare(
    `INSERT INTO movements (request_id, product_id, action, quantity, from_section_id, to_section_id, employee_id, note, unit_price, unit_cost, customer_id, sale_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    requestId, productId, action, quantity, rule.from ? fromSectionId : null, rule.to ? toSectionId : null, employeeId, cleanNote,
    deal.price ?? null, deal.cost ?? null, deal.customerId ?? null, deal.saleId ?? null,
  );
  // Without a customer, a sale is always paid in full, so there is no balance to keep.
  if (deal.customerId && deal.payment)
    db.prepare('INSERT INTO payments (request_id, customer_id, amount, movement_id, employee_id) VALUES (?, ?, ?, ?, ?)')
      .run(`move:${requestId}`, deal.customerId, deal.payment, lastInsertRowid, employeeId);
}

/**
 * The only way stock changes. Updates the section quantities, writes the history entry and
 * any payment as one unit. Repeating a requestId has no further effect.
 */
export function moveStock(db, move) {
  return transaction(db, () => {
    applyMove(db, move);
    return getProduct(db, move.productId);
  });
}

/** Newest first. Pass the last id seen as `before` to read further back. */
export function listMovements(db, { productId, customerId, before, limit = 50 }) {
  const where = [];
  const params = [];
  if (productId) where.push('m.product_id = ?') && params.push(productId);
  if (customerId) where.push('m.customer_id = ?') && params.push(customerId);
  if (before) where.push('m.id < ?') && params.push(before);
  return db
    .prepare(
      `SELECT m.id, m.action, m.quantity, m.note, m.created_at AS createdAt, m.product_id AS productId, m.unit_price AS unitPrice,
              m.customer_id AS customerId, c.name AS customer, p.code,
              p.brand, p.model, p.year, p.year_to AS yearTo, p.position, p.corner, p.variant,
              f.name AS fromSection, t.name AS toSection, e.name AS employee,
              (SELECT coalesce(sum(r.quantity), 0) FROM movements r WHERE r.sale_id = m.id) AS returned
       FROM movements m
       JOIN window_products p ON p.id = m.product_id
       JOIN employees e ON e.id = m.employee_id
       LEFT JOIN customers c ON c.id = m.customer_id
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
        `SELECT coalesce(sum(quantity - (SELECT coalesce(sum(r.quantity), 0) FROM movements r WHERE r.sale_id = m.id)), 0) AS n FROM movements m
         WHERE action = 'sell' AND created_at >= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', 'localtime', 'start of day', 'utc')`,
      )
      .get().n,
    low: db.prepare(`SELECT count(*) AS n FROM window_products p WHERE ${STOCK_LEVEL.low}`).get().n,
    outOfStock: {
      total: db.prepare(`SELECT count(*) AS n ${empty}`).get().n,
      items: db.prepare(`SELECT ${PRODUCT_FIELDS} ${empty} ORDER BY p.brand, p.model, p.year DESC LIMIT 8`).all().map(toProduct),
    },
  };
}
