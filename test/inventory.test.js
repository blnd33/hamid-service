import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import * as inv from '../server/inventory.js';

let db, camry, A, C, D, employeeId, n;

const move = (fields) =>
  inv.moveStock(db, { productId: camry.id, employeeId, requestId: `r${n++}`, ...fields });
const quantities = () =>
  Object.fromEntries(inv.getProduct(db, camry.id).locations.map((l) => [l.section, l.quantity]));

beforeEach(() => {
  n = 0;
  db = openDb(':memory:');
  employeeId = Number(
    db.prepare("INSERT INTO employees (name, password_hash, role) VALUES ('Sara', 'x', 'owner')").run().lastInsertRowid,
  );
  [A, C, D] = ['Section A', 'Section C', 'Section D'].map((name) => inv.createSection(db, { name }).id);
  camry = inv.createProduct(db, { code: 'TOY-CAM-20-F', brand: 'Toyota', model: 'Camry', year: 2020, position: 'front' });
  move({ action: 'add', toSectionId: A, quantity: 2 });
  move({ action: 'add', toSectionId: C, quantity: 3 });
  move({ action: 'add', toSectionId: D, quantity: 1 });
});

test('one product in three sections totals 6', () => {
  assert.equal(inv.getProduct(db, camry.id).total, 6);
  assert.deepEqual(quantities(), { 'Section A': 2, 'Section C': 3, 'Section D': 1 });
  assert.equal(db.prepare('SELECT count(*) n FROM window_products').get().n, 1);
});

test('selling from Section A only decreases Section A', () => {
  move({ action: 'sell', fromSectionId: A, quantity: 1 });
  assert.deepEqual(quantities(), { 'Section A': 1, 'Section C': 3, 'Section D': 1 });
});

test('a transfer updates both sections and keeps the total', () => {
  move({ action: 'transfer', fromSectionId: C, toSectionId: D, quantity: 2 });
  assert.deepEqual(quantities(), { 'Section A': 2, 'Section C': 1, 'Section D': 3 });
  assert.equal(inv.getProduct(db, camry.id).total, 6);
});

test('selling more than the section holds is refused and changes nothing', () => {
  const before = inv.listMovements(db, {}).length;
  assert.throws(() => move({ action: 'sell', fromSectionId: A, quantity: 3 }), /Section A has only 2/);
  assert.deepEqual(quantities(), { 'Section A': 2, 'Section C': 3, 'Section D': 1 });
  assert.equal(inv.listMovements(db, {}).length, before);
});

test('a transfer to an unknown section leaves the source untouched', () => {
  assert.throws(() => move({ action: 'transfer', fromSectionId: A, toSectionId: 999, quantity: 1 }), /section/i);
  assert.equal(quantities()['Section A'], 2);
});

test('a transfer to the same section is refused', () => {
  assert.throws(() => move({ action: 'transfer', fromSectionId: A, toSectionId: A, quantity: 1 }), /different section/);
});

test('the database itself refuses negative stock', () => {
  assert.throws(() => db.exec('UPDATE inventory_locations SET quantity = -1'), /CHECK/);
});

for (const quantity of [0, -1, 1.5, '2', NaN, 1e9, undefined]) {
  test(`quantity ${JSON.stringify(quantity)} is refused`, () => {
    assert.throws(() => move({ action: 'add', toSectionId: A, quantity }), /whole number/);
  });
}

test('an unknown action is refused', () => {
  assert.throws(() => move({ action: 'steal', fromSectionId: A, quantity: 1 }), /action/);
});

test('removing needs a reason', () => {
  assert.throws(() => move({ action: 'remove', fromSectionId: A, quantity: 1 }), /reason/);
  move({ action: 'remove', fromSectionId: A, quantity: 1, note: 'Cracked' });
  assert.equal(quantities()['Section A'], 1);
});

test('repeating a request counts once', () => {
  const sale = { action: 'sell', fromSectionId: A, quantity: 1, requestId: 'same' };
  move(sale);
  move(sale);
  assert.equal(quantities()['Section A'], 1);
});

test('history records who, what and where, newest first', () => {
  move({ action: 'transfer', fromSectionId: C, toSectionId: A, quantity: 2 });
  const [latest] = inv.listMovements(db, { productId: camry.id });
  assert.equal(latest.action, 'transfer');
  assert.equal(latest.quantity, 2);
  assert.equal(latest.fromSection, 'Section C');
  assert.equal(latest.toSection, 'Section A');
  assert.equal(latest.employee, 'Sara');
  assert.equal(inv.listMovements(db, {}).length, 4);
});

test('history can be read page by page', () => {
  const first = inv.listMovements(db, { limit: 2 });
  const rest = inv.listMovements(db, { limit: 2, before: first[1].id });
  assert.equal(rest.length, 1);
});

test('history cannot be edited or deleted', () => {
  assert.throws(() => db.exec('UPDATE movements SET quantity = 9'), /permanent/);
  assert.throws(() => db.exec('DELETE FROM movements'), /permanent/);
});

test('the same window cannot be created twice', () => {
  const same = { brand: ' toyota ', model: 'CAMRY', year: 2020, position: 'front' };
  assert.throws(() => inv.createProduct(db, { ...same, code: 'OTHER' }), /already exists/);
  assert.throws(() => inv.createProduct(db, { ...same, year: 2021, code: 'toy-cam-20-f' }), /code/);
  inv.createProduct(db, { ...same, code: 'TOY-CAM-20-FS', variant: 'Rain sensor' });
});

test('product details are checked', () => {
  const ok = { code: 'X', brand: 'Kia', model: 'Rio', year: 2019, position: 'rear' };
  assert.throws(() => inv.createProduct(db, { ...ok, brand: ' ' }), /brand/i);
  assert.throws(() => inv.createProduct(db, { ...ok, year: 20 }), /year/i);
  assert.throws(() => inv.createProduct(db, { ...ok, position: 'side' }), /type of glass/i);
});

test('a window added without a code gets one of its own', () => {
  const window = { brand: 'Kia', model: 'Sportage', year: 2018, yearTo: 2022, position: 'rear' };
  const first = inv.createProduct(db, window);
  assert.equal(first.code, 'KIA-SPO-18-22-R');
  assert.equal(inv.createProduct(db, { ...window, code: '  ', variant: 'Heated' }).code, 'KIA-SPO-18-22-R-2');
  assert.throws(() => inv.createProduct(db, { ...window, code: '' }), /already exists/);
});

test('clearing the code while editing keeps the old one', () => {
  const p = inv.createProduct(db, { code: 'MY-OWN', brand: 'Kia', model: 'Sorento', year: 2020, position: 'rear' });
  assert.equal(inv.updateProduct(db, p.id, { ...p, code: ' ', year: 2021, yearTo: 2021 }).code, 'MY-OWN');
});

test('editing a product keeps its stock', () => {
  const edited = inv.updateProduct(db, camry.id, { ...camry, year: 2021, yearTo: 2021 });
  assert.equal(edited.year, 2021);
  assert.equal(edited.total, 6);
});

test('section names are unique, can change, and show their piece count', () => {
  assert.throws(() => inv.createSection(db, { name: 'section a' }), /already exists/);
  inv.renameSection(db, A, { name: 'Shelf 1' });
  const shelf = inv.listSections(db).find((s) => s.id === A);
  assert.deepEqual({ ...shelf }, { id: A, name: 'Shelf 1', pieces: 2, products: 1 });
});

test('an emptied section no longer shows on the product', () => {
  move({ action: 'sell', fromSectionId: D, quantity: 1 });
  assert.deepEqual(quantities(), { 'Section A': 2, 'Section C': 3 });
});

test('summary counts pieces, products and out-of-stock products', () => {
  inv.createProduct(db, { code: 'K', brand: 'Kia', model: 'Rio', year: 2019, position: 'rear' });
  move({ action: 'sell', fromSectionId: A, quantity: 1 });
  const s = inv.summary(db);
  assert.equal(s.pieces, 5);
  assert.equal(s.products, 2);
  assert.equal(s.outOfStock.total, 1);
  assert.equal(s.outOfStock.items[0].model, 'Rio');
  assert.equal(s.soldToday, 1);
});

test('stock level is available, low from 2 pieces down, or out', () => {
  const level = () => inv.getProduct(db, camry.id).level;
  assert.equal(level(), 'available');
  move({ action: 'sell', fromSectionId: C, quantity: 3 });
  move({ action: 'sell', fromSectionId: D, quantity: 1 });
  assert.equal(level(), 'low');
  assert.equal(inv.summary(db).low, 1);
  move({ action: 'sell', fromSectionId: A, quantity: 2 });
  assert.equal(level(), 'out');
  assert.equal(inv.summary(db).low, 0);
});

test('a known brand is saved under one name however it is typed', () => {
  const add = (brand, code) => inv.createProduct(db, { code, brand, model: 'Yaris', year: 2015 + code.length, position: 'rear' }).brand;
  assert.equal(add('تويوتا', 'a'), 'Toyota');
  assert.equal(add('TOYOTA', 'bb'), 'Toyota');
  assert.equal(add('mercedes-benz', 'ccc'), 'Mercedes');
  assert.equal(add('My Own Brand', 'dddd'), 'My Own Brand');
});

test('brands list their windows and pieces', () => {
  inv.createProduct(db, { code: 'K', brand: 'Kia', model: 'Rio', year: 2019, position: 'rear' });
  assert.deepEqual(inv.listBrands(db).map((b) => ({ ...b })), [
    { brand: 'Kia', windows: 1, pieces: 0 },
    { brand: 'Toyota', windows: 1, pieces: 6 },
  ]);
});
