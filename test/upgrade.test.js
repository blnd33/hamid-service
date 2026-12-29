import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createBackups } from '../server/backup.js';
import { openDb } from '../server/db.js';
import * as inv from '../server/inventory.js';

const folder = () => mkdtempSync(join(tmpdir(), 'hamid-'));
const stocked = (file) => {
  const db = openDb(file);
  db.exec("INSERT INTO employees (id, name, password_hash, role) VALUES (1, 'Sara', 'x', 'owner')");
  inv.createProduct(db, { code: 'K1', brand: 'Kia', model: 'Rio', year: 2019, position: 'rear' });
  return db;
};
const codesIn = (file) => {
  const db = new DatabaseSync(file, { readOnly: true });
  const found = db.prepare('SELECT code FROM window_products').all().map((r) => r.code);
  db.close();
  return found;
};

test('an old stock file is copied, then upgraded with its history intact', () => {
  const dir = folder();
  const file = join(dir, 'stock.db');
  const old = new DatabaseSync(file);
  old.exec(readFileSync(new URL('./version-1.sql', import.meta.url), 'utf8'));
  old.exec(`INSERT INTO employees (id, name, password_hash, role) VALUES (1, 'Sara', 'x', 'owner');
    INSERT INTO movements (request_id, product_id, action, quantity, to_section_id, employee_id, note) VALUES ('m1', 1, 'add', 4, 1, 1, 'First');`);
  const before = old.prepare('SELECT id, action, quantity, note, created_at FROM movements').all();
  old.close();
  const db = openDb(file);
  assert.deepEqual(db.prepare('SELECT id, action, quantity, note, created_at FROM movements').all(), before);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
  assert.equal(db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
  const p = db.prepare('SELECT * FROM window_products').get();
  assert.equal(p.year_to, p.year);
  assert.throws(() => db.exec('DELETE FROM movements'), /permanent/);
  inv.updateProduct(db, p.id, { ...inv.getProduct(db, p.id), yearTo: p.year + 3 });
  db.close();
  const copies = readdirSync(join(dir, 'backups')).filter((f) => f.startsWith('before-update'));
  assert.equal(copies.length, 1);
  assert.deepEqual(codesIn(join(dir, 'backups', copies[0])), ['OLD-1']);
  openDb(file).close();
  assert.equal(readdirSync(join(dir, 'backups')).length, 1);
});

test('a backup is made once a day, in both folders, and opens', async () => {
  const [dir, usb] = [folder(), folder()];
  const file = join(dir, 'stock.db');
  const db = stocked(file);
  const backups = createBackups(db, file);
  assert.equal(backups.status().last, null);
  backups.setFolder(usb);
  await backups.daily();
  await backups.daily();
  const names = readdirSync(join(dir, 'backups'));
  assert.equal(names.length, 1);
  assert.deepEqual(codesIn(join(dir, 'backups', names[0])), ['K1']);
  assert.deepEqual(codesIn(join(usb, names[0])), ['K1']);
  const s = backups.status();
  assert.ok(s.last && s.copied && !s.problem);
});

test('a missing second folder is reported and does not stop the first copy', async () => {
  const dir = folder();
  const file = join(dir, 'stock.db');
  const backups = createBackups(stocked(file), file);
  assert.throws(() => backups.setFolder(join(dir, 'nowhere')), /folder/i);
  assert.throws(() => backups.setFolder('relative'), /folder/i);
  const usb = folder();
  backups.setFolder(usb);
  rmSync(usb, { recursive: true });
  await backups.run();
  assert.equal(readdirSync(join(dir, 'backups')).length, 1);
  assert.equal(backups.status().problem, true);
  backups.setFolder('');
  await backups.run();
  assert.equal(backups.status().problem, false);
});

test('old backups are cleared, keeping 30 days, one a month, and anything else in the folder', async () => {
  const dir = folder();
  const file = join(dir, 'stock.db');
  const backups = createBackups(stocked(file), file);
  await backups.run();
  const kept = join(dir, 'backups');
  const day = (i) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
  for (let i = 0; i < 90; i++) writeFileSync(join(kept, `stock-${day(i)}.db`), '');
  writeFileSync(join(kept, 'my notes.txt'), '');
  await backups.run();
  const names = readdirSync(kept);
  assert.ok(names.includes('my notes.txt'));
  assert.ok(names.includes('stock-2026-01-31.db') && !names.includes('stock-2026-01-15.db'));
  assert.ok(names.length < 40, String(names.length));
});

test('brands typed in Arabic before they were known join the known brand after an update', () => {
  const file = join(folder(), 'stock.db');
  const db = stocked(file);
  db.exec("UPDATE window_products SET brand = 'فيراري'; PRAGMA user_version = 5;");
  db.close();
  const updated = openDb(file);
  assert.equal(updated.prepare('SELECT brand FROM window_products').get().brand, 'Ferrari');
  assert.equal(updated.prepare("SELECT count(*) AS n FROM product_search WHERE product_search MATCH 'ferrari'").get().n, 1);
});
