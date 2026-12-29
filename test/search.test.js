import { test, before } from 'node:test';
import assert from 'node:assert/strict';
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
  assert.equal(codes('toyota').length, 3);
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

test('Arabic and Kurdish letters work', () => assert.deepEqual(codes('کامری'), ['KUR-1']));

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
