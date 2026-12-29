import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { tidyBrands } from './brands.js';
import { searchWords } from './words.js';

const NOW = "(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))";

// The two tables that changed since the first version, so an old file can be rebuilt with them.
const PRODUCTS = `(
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL COLLATE NOCASE UNIQUE,
  brand TEXT NOT NULL COLLATE NOCASE,
  model TEXT NOT NULL COLLATE NOCASE,
  year INTEGER NOT NULL,
  year_to INTEGER NOT NULL,
  position TEXT NOT NULL CHECK (position IN ('front', 'rear', 'door', 'quarter', 'sunroof')),
  corner TEXT NOT NULL DEFAULT '' CHECK (corner IN ('', 'front-left', 'front-right', 'rear-left', 'rear-right')),
  variant TEXT NOT NULL DEFAULT '' COLLATE NOCASE,
  tint TEXT NOT NULL DEFAULT '',
  features TEXT NOT NULL DEFAULT '',
  price INTEGER CHECK (price >= 0),
  cost INTEGER CHECK (cost >= 0),
  created_at TEXT NOT NULL DEFAULT ${NOW},
  CHECK (year_to >= year)
) STRICT`;
const MOVEMENTS = `(
  id INTEGER PRIMARY KEY,
  request_id TEXT NOT NULL UNIQUE,
  product_id INTEGER NOT NULL REFERENCES window_products(id),
  action TEXT NOT NULL CHECK (action IN ('add', 'sell', 'transfer', 'remove', 'return')),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  from_section_id INTEGER REFERENCES sections(id),
  to_section_id INTEGER REFERENCES sections(id),
  employee_id INTEGER NOT NULL REFERENCES employees(id),
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT ${NOW},
  -- Sales and returns only. Kept here so later price changes never alter an old sale.
  unit_price INTEGER CHECK (unit_price >= 0),
  unit_cost INTEGER CHECK (unit_cost >= 0),
  customer_id INTEGER REFERENCES customers(id),
  sale_id INTEGER REFERENCES movements(id),
  CHECK ((action = 'return') = (sale_id IS NOT NULL))
) STRICT`;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;

CREATE TABLE IF NOT EXISTS employees (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner', 'employee')),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
) STRICT;

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
) STRICT;

-- The car and window only. Quantities and sections never belong here.
CREATE TABLE IF NOT EXISTS window_products ${PRODUCTS};

-- Other cars the same window fits. Numbered 1 to 20 within each window.
CREATE TABLE IF NOT EXISTS product_cars (
  product_id INTEGER NOT NULL REFERENCES window_products(id),
  n INTEGER NOT NULL CHECK (n BETWEEN 1 AND 20),
  brand TEXT NOT NULL COLLATE NOCASE,
  model TEXT NOT NULL COLLATE NOCASE,
  year INTEGER NOT NULL,
  year_to INTEGER NOT NULL CHECK (year_to >= year),
  PRIMARY KEY (product_id, n)
) STRICT, WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS product_cars_by_car ON product_cars (brand, model);
CREATE INDEX IF NOT EXISTS window_products_by_car ON window_products (brand, model);

CREATE TABLE IF NOT EXISTS product_photos (
  id INTEGER PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES window_products(id),
  type TEXT NOT NULL,
  data BLOB NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS product_photos_by_product ON product_photos (product_id, id);

-- Cars added by hand, to choose from when adding a window. A window keeps its own copy of the name.
CREATE TABLE IF NOT EXISTS car_models (
  id INTEGER PRIMARY KEY,
  brand TEXT NOT NULL COLLATE NOCASE,
  model TEXT NOT NULL COLLATE NOCASE,
  photo BLOB,
  photo_type TEXT,
  photo_number INTEGER,
  UNIQUE (brand, model)
) STRICT;

-- Brands added in the shop, besides the built-in ones. Windows and cars refer to them by name.
CREATE TABLE IF NOT EXISTS brands (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE,
  name_ar TEXT NOT NULL DEFAULT '',
  logo BLOB,
  logo_type TEXT,
  logo_number INTEGER
) STRICT;

CREATE TABLE IF NOT EXISTS sections (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE
) STRICT;

-- One row per product and section. Total stock is always the sum of these rows.
CREATE TABLE IF NOT EXISTS inventory_locations (
  product_id INTEGER NOT NULL REFERENCES window_products(id),
  section_id INTEGER NOT NULL REFERENCES sections(id),
  quantity INTEGER NOT NULL CHECK (quantity >= 0),
  PRIMARY KEY (product_id, section_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS inventory_locations_by_section ON inventory_locations (section_id, product_id, quantity);

CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL COLLATE NOCASE,
  phone TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  UNIQUE (name, phone)
) STRICT;

CREATE TABLE IF NOT EXISTS movements ${MOVEMENTS};
CREATE INDEX IF NOT EXISTS movements_by_product ON movements (product_id, id);
CREATE INDEX IF NOT EXISTS movements_by_time ON movements (created_at);
CREATE INDEX IF NOT EXISTS movements_by_customer ON movements (customer_id, id) WHERE customer_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS movements_by_sale ON movements (sale_id) WHERE sale_id IS NOT NULL;

CREATE TRIGGER IF NOT EXISTS movements_no_update BEFORE UPDATE ON movements
BEGIN SELECT RAISE(ABORT, 'Movement history is permanent'); END;
CREATE TRIGGER IF NOT EXISTS movements_no_delete BEFORE DELETE ON movements
BEGIN SELECT RAISE(ABORT, 'Movement history is permanent'); END;

-- Money from a customer. Below zero is money handed back for a return.
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY,
  request_id TEXT NOT NULL UNIQUE,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  amount INTEGER NOT NULL CHECK (amount <> 0),
  movement_id INTEGER REFERENCES movements(id),
  employee_id INTEGER NOT NULL REFERENCES employees(id),
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT ${NOW}
) STRICT;
CREATE INDEX IF NOT EXISTS payments_by_customer ON payments (customer_id, id);
CREATE TRIGGER IF NOT EXISTS payments_no_update BEFORE UPDATE ON payments
BEGIN SELECT RAISE(ABORT, 'Payment history is permanent'); END;
CREATE TRIGGER IF NOT EXISTS payments_no_delete BEFORE DELETE ON payments
BEGIN SELECT RAISE(ABORT, 'Payment history is permanent'); END;

-- quantity is what is still held. Zero means it was sold or cancelled.
CREATE TABLE IF NOT EXISTS reservations (
  id INTEGER PRIMARY KEY,
  request_id TEXT NOT NULL UNIQUE,
  product_id INTEGER NOT NULL REFERENCES window_products(id),
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  quantity INTEGER NOT NULL CHECK (quantity >= 0),
  until TEXT,
  note TEXT NOT NULL DEFAULT '',
  employee_id INTEGER NOT NULL REFERENCES employees(id),
  created_at TEXT NOT NULL DEFAULT ${NOW}
) STRICT;
CREATE INDEX IF NOT EXISTS reservations_open ON reservations (product_id) WHERE quantity > 0;

CREATE TABLE IF NOT EXISTS suppliers (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE,
  phone TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT ''
) STRICT;
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY,
  request_id TEXT NOT NULL UNIQUE,
  supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
  expected TEXT,
  note TEXT NOT NULL DEFAULT '',
  cancelled INTEGER NOT NULL DEFAULT 0 CHECK (cancelled IN (0, 1)),
  employee_id INTEGER NOT NULL REFERENCES employees(id),
  created_at TEXT NOT NULL DEFAULT ${NOW}
) STRICT;
CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  product_id INTEGER NOT NULL REFERENCES window_products(id),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  received INTEGER NOT NULL DEFAULT 0 CHECK (received BETWEEN 0 AND quantity),
  unit_cost INTEGER CHECK (unit_cost >= 0)
) STRICT;
CREATE INDEX IF NOT EXISTS order_items_by_order ON order_items (order_id);
CREATE INDEX IF NOT EXISTS order_items_open ON order_items (product_id) WHERE received < quantity;
`;

// Raise this whenever a table, server/words.js, locales/glass.js, locales/brands.js or the index changes.
const VERSION = 6;
const DROP_SEARCH = `
DROP TRIGGER IF EXISTS product_search_insert;
DROP TRIGGER IF EXISTS product_search_update;
DROP TRIGGER IF EXISTS product_search_delete;
DROP TRIGGER IF EXISTS product_search_car_insert;
DROP TRIGGER IF EXISTS product_search_car_delete;
DROP TRIGGER IF EXISTS product_search_car_update;
DROP TRIGGER IF EXISTS product_search_brand_insert;
DROP TRIGGER IF EXISTS product_search_brand_update;
DROP TABLE IF EXISTS product_search;
DROP VIEW IF EXISTS product_words;
`;
// One index row per car, numbered product × 100 + car, so the years of one car never match the name of another.
const SEARCH = `
${DROP_SEARCH}
CREATE VIEW product_words AS
SELECT id AS product_id, id * 100 AS row, brand,
  search_words(code, brand, model, year, year_to, position, corner, variant, tint, features, (SELECT name_ar FROM brands WHERE name = brand)) AS words
FROM window_products
UNION ALL
SELECT p.id, p.id * 100 + c.n, c.brand,
  search_words(p.code, c.brand, c.model, c.year, c.year_to, p.position, p.corner, p.variant, p.tint, p.features, (SELECT name_ar FROM brands WHERE name = c.brand))
FROM product_cars c JOIN window_products p ON p.id = c.product_id;
CREATE VIRTUAL TABLE product_search USING fts5(words, prefix = '1 2 3 4');
INSERT INTO product_search (rowid, words) SELECT row, words FROM product_words;

CREATE TRIGGER product_search_insert AFTER INSERT ON window_products
BEGIN
  INSERT INTO product_search (rowid, words) SELECT row, words FROM product_words WHERE product_id = new.id;
END;
CREATE TRIGGER product_search_update AFTER UPDATE OF code, brand, model, year, year_to, position, corner, variant, tint, features ON window_products
BEGIN
  DELETE FROM product_search WHERE rowid BETWEEN old.id * 100 AND old.id * 100 + 99;
  INSERT INTO product_search (rowid, words) SELECT row, words FROM product_words WHERE product_id = new.id;
END;
CREATE TRIGGER product_search_delete AFTER DELETE ON window_products
BEGIN
  DELETE FROM product_search WHERE rowid BETWEEN old.id * 100 AND old.id * 100 + 99;
END;
CREATE TRIGGER product_search_car_insert AFTER INSERT ON product_cars
BEGIN
  INSERT INTO product_search (rowid, words) SELECT row, words FROM product_words WHERE product_id = new.product_id AND row = new.product_id * 100 + new.n;
END;
CREATE TRIGGER product_search_car_update AFTER UPDATE ON product_cars
BEGIN
  DELETE FROM product_search WHERE rowid = old.product_id * 100 + old.n;
  INSERT INTO product_search (rowid, words) SELECT row, words FROM product_words WHERE product_id = new.product_id AND row = new.product_id * 100 + new.n;
END;
${['INSERT', 'UPDATE OF name, name_ar']
  .map(
    (change) => `CREATE TRIGGER product_search_brand_${change.split(' ')[0].toLowerCase()} AFTER ${change} ON brands
BEGIN
  DELETE FROM product_search WHERE rowid IN (SELECT row FROM product_words WHERE brand = new.name);
  INSERT INTO product_search (rowid, words) SELECT row, words FROM product_words WHERE brand = new.name;
END;`,
  )
  .join('\n')}
CREATE TRIGGER product_search_car_delete AFTER DELETE ON product_cars
BEGIN
  DELETE FROM product_search WHERE rowid = old.product_id * 100 + old.n;
END;
PRAGMA user_version = ${VERSION};
`;

const hasColumn = (db, table, column) => db.prepare('SELECT 1 FROM pragma_table_info(?) WHERE name = ?').get(table, column);
const hasTable = (db, table) => db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table);

/** Rebuilds the tables of an older file, following https://www.sqlite.org/lang_altertable.html#otheralter */
function upgrade(db) {
  if (!hasTable(db, 'window_products') || hasColumn(db, 'window_products', 'year_to')) return;
  db.exec(`${DROP_SEARCH}
    CREATE TABLE new_products ${PRODUCTS};
    INSERT INTO new_products (id, code, brand, model, year, year_to, position, variant, created_at)
      SELECT id, code, brand, model, year, year, position, variant, created_at FROM window_products;
    DROP TABLE window_products;
    ALTER TABLE new_products RENAME TO window_products;
    CREATE TABLE new_movements ${MOVEMENTS};
    INSERT INTO new_movements (id, request_id, product_id, action, quantity, from_section_id, to_section_id, employee_id, note, created_at)
      SELECT id, request_id, product_id, action, quantity, from_section_id, to_section_id, employee_id, note, created_at FROM movements;
    DROP TABLE movements;
    ALTER TABLE new_movements RENAME TO movements;`);
}

/** Opens the stock database, creating or upgrading its tables when needed. */
export function openDb(path) {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = OFF;');
  db.function('search_words', { deterministic: true }, searchWords);
  if (db.prepare('PRAGMA user_version').get().user_version !== VERSION) {
    if (path !== ':memory:' && hasTable(db, 'window_products')) {
      const folder = join(dirname(path), 'backups');
      mkdirSync(folder, { recursive: true });
      db.prepare('VACUUM INTO ?').run(join(folder, `before-update-${new Date().toISOString().replace(/[:.]/g, '-')}.db`));
    }
    transaction(db, () => {
      upgrade(db);
      db.exec(SCHEMA);
      db.exec(SEARCH);
      tidyBrands(db);
      if (db.prepare('PRAGMA foreign_key_check').get()) throw new Error('The stock file could not be upgraded. Nothing was changed.');
    });
  }
  db.exec('PRAGMA foreign_keys = ON;');
  return db;
}

/** Runs work as one unit: it all succeeds, or nothing changes. */
export function transaction(db, work) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw error;
  }
}

export function getSetting(db, key) {
  return db.prepare('SELECT value FROM settings WHERE key = ?').get(key)?.value ?? '';
}
export function setSetting(db, key, value) {
  db.prepare('INSERT INTO settings VALUES (?, ?) ON CONFLICT DO UPDATE SET value = excluded.value').run(key, value);
}
