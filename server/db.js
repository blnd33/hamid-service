import { DatabaseSync } from 'node:sqlite';
import { searchWords } from './words.js';

const SCHEMA = `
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
CREATE TABLE IF NOT EXISTS window_products (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL COLLATE NOCASE UNIQUE,
  brand TEXT NOT NULL COLLATE NOCASE,
  model TEXT NOT NULL COLLATE NOCASE,
  year INTEGER NOT NULL,
  position TEXT NOT NULL CHECK (position IN ('front', 'rear')),
  variant TEXT NOT NULL DEFAULT '' COLLATE NOCASE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (brand, model, year, position, variant)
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

CREATE TABLE IF NOT EXISTS movements (
  id INTEGER PRIMARY KEY,
  request_id TEXT NOT NULL UNIQUE,
  product_id INTEGER NOT NULL REFERENCES window_products(id),
  action TEXT NOT NULL CHECK (action IN ('add', 'sell', 'transfer', 'remove')),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  from_section_id INTEGER REFERENCES sections(id),
  to_section_id INTEGER REFERENCES sections(id),
  employee_id INTEGER NOT NULL REFERENCES employees(id),
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;
CREATE INDEX IF NOT EXISTS movements_by_product ON movements (product_id, id);
CREATE INDEX IF NOT EXISTS movements_by_time ON movements (created_at);

CREATE TRIGGER IF NOT EXISTS movements_no_update BEFORE UPDATE ON movements
BEGIN SELECT RAISE(ABORT, 'Movement history is permanent'); END;
CREATE TRIGGER IF NOT EXISTS movements_no_delete BEFORE DELETE ON movements
BEGIN SELECT RAISE(ABORT, 'Movement history is permanent'); END;
`;

// Raise this whenever server/words.js or the index changes, so existing stock files are re-indexed.
const SEARCH_VERSION = 3;
const SEARCH = `
DROP TRIGGER IF EXISTS product_search_insert;
DROP TRIGGER IF EXISTS product_search_update;
DROP TRIGGER IF EXISTS product_search_delete;
DROP TABLE IF EXISTS product_search;
DROP VIEW IF EXISTS product_words;

CREATE VIEW product_words AS
SELECT id, search_words(code, brand, model, year, position, variant) AS words FROM window_products;
CREATE VIRTUAL TABLE product_search USING fts5(words, prefix = '1 2 3 4');
INSERT INTO product_search (rowid, words) SELECT id, words FROM product_words;

CREATE TRIGGER product_search_insert AFTER INSERT ON window_products
BEGIN
  INSERT INTO product_search (rowid, words) SELECT id, words FROM product_words WHERE id = new.id;
END;
CREATE TRIGGER product_search_update AFTER UPDATE ON window_products
BEGIN
  UPDATE product_search SET words = (SELECT words FROM product_words WHERE id = new.id) WHERE rowid = new.id;
END;
CREATE TRIGGER product_search_delete AFTER DELETE ON window_products
BEGIN
  DELETE FROM product_search WHERE rowid = old.id;
END;
PRAGMA user_version = ${SEARCH_VERSION};
`;

/** Opens the stock database, creating its tables on first use. */
export function openDb(path) {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.function('search_words', { deterministic: true }, searchWords);
  db.exec(SCHEMA);
  // The index only repeats product details, so it can be rebuilt without touching stock.
  if (db.prepare('PRAGMA user_version').get().user_version !== SEARCH_VERSION) transaction(db, () => db.exec(SEARCH));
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
