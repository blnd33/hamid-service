import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openDb } from '../server/db.js';
import * as inv from '../server/inventory.js';
import { findProducts } from '../server/search.js';

let db, A, rear;
const codes = (q, more) => findProducts(db, { q, ...more }).items.map((p) => p.code).sort();

before(() => {
  db = openDb(':memory:');
  db.exec("INSERT INTO employees (id, name, password_hash, role) VALUES (1, 'Sara', 'x', 'owner')");
  const add = (code, brand, model, year, position) => inv.createProduct(db, { code, brand, model, year, position });
  rear = add('TOY-CAM-20-R', 'Toyota', 'Camry', 2020, 'rear');
  add('TOY-CAM-20-F', 'Toyota', 'Camry', 2020, 'front');
  add('TOY-CAM-19-R', 'Toyota', 'Camry', 2019, 'rear');
  add('HON-1', 'Honda', 'CR-V', 2020, 'rear');
  add('FRD-1', 'Ford', 'F150', 2018, 'front');
  add('KUR-1', 'تويوتا', 'کامری', 2020, 'front');
  const [a, c, d] = ['Section A', 'Section C', 'Section D'].map((name) => inv.createSection(db, { name }).id);
  A = a;
  [[a, 2], [c, 3], [d, 1]].forEach(([toSectionId, quantity], i) =>
    inv.moveStock(db, { productId: rear.id, action: 'add', toSectionId, quantity, employeeId: 1, requestId: `s${i}` }));
});

test('"Toyota Camry 2020 Rear" gives the window, total and every section', () => {
  const { items, total } = findProducts(db, { q: 'Toyota Camry 2020 Rear' });
  assert.equal(total, 1);
  assert.equal(items[0].total, 6);
  assert.deepEqual(items[0].locations.map((l) => [l.section, l.quantity]), [['Section A', 2], ['Section C', 3], ['Section D', 1]]);
});

test('word order, capitals and unfinished words do not matter', () => {
  assert.deepEqual(codes('rear 2020 cam TOY'), ['TOY-CAM-20-R']);
});

test('finds by each field alone', () => {
  assert.equal(codes('toyota').length, 4); // One of them was typed as تويوتا.
  assert.equal(codes('camry').length, 3);
  assert.deepEqual(codes('2018'), ['FRD-1']);
  assert.deepEqual(codes('front'), ['FRD-1', 'KUR-1', 'TOY-CAM-20-F']);
});

test('product codes match with or without hyphens', () => {
  assert.deepEqual(codes('TOY-CAM-20-R'), ['TOY-CAM-20-R']);
  assert.deepEqual(codes('toycam20r'), ['TOY-CAM-20-R']);
});

test('models match with or without hyphens', () => {
  for (const q of ['CR-V', 'crv']) assert.deepEqual(codes(q), ['HON-1']);
  for (const q of ['F-150', 'f150']) assert.deepEqual(codes(q), ['FRD-1']);
});

test('everyday words for the window work', () => {
  assert.deepEqual(codes('camry 2020 front windshield'), ['TOY-CAM-20-F']);
  assert.deepEqual(codes('camry 2020 back window'), ['TOY-CAM-20-R']);
});

test('Camry in Arabic or Kurdish letters finds it however it was saved', () => {
  for (const q of ['کامری', 'كامري']) assert.deepEqual(codes(q), ['KUR-1', 'TOY-CAM-19-R', 'TOY-CAM-20-F', 'TOY-CAM-20-R']);
});

test('punctuation never breaks the search', () => {
  for (const q of ['"', '*', "' OR 1=1 --", 'NEAR(', '-', 'a"b*c:d']) assert.ok(Array.isArray(codes(q)));
  assert.deepEqual(codes('---'), []);
});

test('AND, OR and NOT are ordinary words', () => assert.deepEqual(codes('camry OR honda'), []));

test('an empty search lists everything, page by page', () => {
  const page = findProducts(db, { q: '', limit: 4, offset: 4 });
  assert.equal(page.total, 6);
  assert.equal(page.items.length, 2);
});

test('can be limited to one section', () => assert.deepEqual(codes('', { sectionId: A }), ['TOY-CAM-20-R']));

test('edited products are found by their new details only', () => {
  const p = inv.createProduct(db, { code: 'ED-1', brand: 'Mazda', model: 'Axela', year: 2015, position: 'rear' });
  inv.updateProduct(db, p.id, { ...p, model: 'Atenza' });
  assert.deepEqual(codes('atenza'), ['ED-1']);
  assert.deepEqual(codes('axela'), []);
});

test('Arabic words find windows saved in English', () => {
  assert.deepEqual(codes('تويوتا كامري 2020 خلفي'), ['TOY-CAM-20-R']);
  assert.deepEqual(codes('زجاج كامري الخلفي ٢٠٢٠'), ['TOY-CAM-20-R']);
  assert.deepEqual(codes('هوندا'), ['HON-1']);
});

test('Arabic spelling differences do not matter', () => {
  for (const q of ['امامي', 'أمامي', 'أَمامية', 'الأمامي']) assert.deepEqual(codes(`كامري ${q} 2020`), ['KUR-1', 'TOY-CAM-20-F'], q);
});

test('a stock file from the first version keeps its data and gains Arabic search', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'hamid-')), 'old.db');
  const old = new DatabaseSync(file);
  old.exec(readFileSync(new URL('./version-1.sql', import.meta.url), 'utf8'));
  old.close();
  const upgraded = openDb(file);
  const { items } = findProducts(upgraded, { q: 'تويوتا خلفي' });
  assert.deepEqual(items.map((p) => [p.code, p.total]), [['OLD-1', 4]]);
  inv.updateProduct(upgraded, items[0].id, { ...items[0], brand: 'Kia' });
  assert.equal(findProducts(upgraded, { q: 'تويوتا' }).total, 0);
  upgraded.close();
  assert.equal(findProducts(openDb(file), { q: 'كيا' }).total, 1);
});

test('can be limited to one brand', () => {
  assert.deepEqual(codes('', { brand: 'honda' }), ['HON-1']);
  assert.deepEqual(codes('2020', { brand: 'Honda' }), ['HON-1']);
});

test('can be limited by stock level', () => {
  assert.deepEqual(codes('', { stock: 'available' }), ['TOY-CAM-20-R']);
  assert.deepEqual(codes('', { stock: 'low' }), []);
  assert.ok(codes('', { stock: 'out' }).includes('HON-1'));
  assert.equal(codes('', { stock: 'nonsense' }).length, codes('').length);
});
