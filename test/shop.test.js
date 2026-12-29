import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import * as brands from '../server/brands.js';
import * as cars from '../server/cars.js';
import * as shop from '../server/customers.js';
import { importRows } from '../server/import.js';
import * as inv from '../server/inventory.js';
import * as orders from '../server/orders.js';
import { report } from '../server/reports.js';
import { findProducts } from '../server/search.js';

let db, A, B, camry, ali, n;
const id = () => `r${n++}`;
const move = (fields) => inv.moveStock(db, { productId: camry.id, employeeId: 1, requestId: id(), ...fields });
const sell = (fields) => {
  move({ action: 'sell', fromSectionId: A, quantity: 1, ...fields });
  return inv.listMovements(db, { limit: 1 })[0];
};
const giveBack = (sale, fields) => move({ action: 'return', saleId: sale.id, toSectionId: B, quantity: 1, ...fields });
const balance = () => shop.getCustomer(db, ali.id).balance;
const total = () => inv.getProduct(db, camry.id).total;
const window = (fields) => ({ code: `W${n++}`, brand: 'Toyota', model: 'Camry', year: 2018, yearTo: 2024, position: 'front', ...fields });
const codes = (q) => findProducts(db, { q }).items.map((p) => p.code).sort();

beforeEach(() => {
  n = 0;
  db = openDb(':memory:');
  db.exec("INSERT INTO employees (id, name, password_hash, role) VALUES (1, 'Sara', 'x', 'owner'), (2, 'Omar', 'x', 'employee')");
  [A, B] = ['A', 'B'].map((name) => inv.createSection(db, { name }).id);
  camry = inv.createProduct(db, window({ code: 'CAM', price: 10000, cost: 6000 }));
  move({ action: 'add', toSectionId: A, quantity: 10 });
  ali = shop.createCustomer(db, { name: 'Ali', phone: '0750 000 0000' });
});

// Windows

test('a window is found by every year in its range and no other', () => {
  for (const year of [2018, 2021, 2024]) assert.deepEqual(codes(`camry ${year}`), ['CAM']);
  for (const year of [2017, 2025]) assert.deepEqual(codes(`camry ${year}`), []);
});

test('a year range cannot run backwards or be absurdly long', () => {
  assert.throws(() => inv.createProduct(db, window({ model: 'X', year: 2020, yearTo: 2019 })), /last year/i);
  assert.throws(() => inv.createProduct(db, window({ model: 'X', year: 1950, yearTo: 2020 })), /last year/i);
});

test('a window that also fits another car is found by it, with that car\'s own years', () => {
  const p = inv.createProduct(db, window({ code: 'ES', model: 'Avalon', cars: [{ brand: 'لكزس', model: 'ES', year: 2013, yearTo: 2015 }] }));
  assert.deepEqual(p.cars, [{ brand: 'Lexus', model: 'ES', year: 2013, yearTo: 2015 }]);
  assert.deepEqual(codes('lexus es 2014'), ['ES']);
  assert.deepEqual(codes('lexus es 2020'), []);
  assert.deepEqual(codes('lexus 2014 ES'), ['ES']);
  assert.equal(findProducts(db, { brand: 'Lexus' }).total, 1);
  assert.ok(inv.listBrands(db).some((b) => b.brand === 'Lexus'));
  inv.updateProduct(db, p.id, { ...p, cars: [] });
  assert.deepEqual(codes('lexus'), []);
});

test('the same glass for overlapping years is refused, but different glass is not', () => {
  assert.throws(() => inv.createProduct(db, window({ year: 2024, yearTo: 2026 })), /already exists/);
  assert.throws(() => inv.createProduct(db, window({ model: 'Other', cars: [{ brand: 'toyota', model: 'CAMRY', year: 2020 }] })), /already exists/);
  inv.createProduct(db, window({ year: 2025, yearTo: 2026 }));
  inv.createProduct(db, window({ features: ['sensor'] }));
  inv.createProduct(db, window({ tint: 'green' }));
  inv.createProduct(db, window({ position: 'rear' }));
});

test('door and quarter glass need a corner of the car', () => {
  assert.throws(() => inv.createProduct(db, window({ position: 'door' })), /which side/i);
  inv.createProduct(db, window({ code: 'D1', position: 'door', corner: 'front-left' }));
  inv.createProduct(db, window({ code: 'D2', position: 'door', corner: 'rear-right' }));
  assert.equal(inv.createProduct(db, window({ code: 'S', position: 'sunroof', corner: 'front-left' })).corner, '');
  assert.deepEqual(codes('camry door left'), ['D1']);
  assert.deepEqual(codes('كامري باب يمين'), ['D2']);
  assert.deepEqual(codes('sunroof'), ['S']);
});

test('details are searchable and unknown ones are refused', () => {
  inv.createProduct(db, window({ code: 'SEN', features: ['heating', 'sensor', 'sensor'], tint: 'green' }));
  assert.deepEqual(findProducts(db, { q: 'SEN' }).items[0].features, ['sensor', 'heating']);
  assert.deepEqual(codes('camry sensor green'), ['SEN']);
  assert.deepEqual(codes('حساس'), ['SEN']);
  assert.throws(() => inv.createProduct(db, window({ features: ['wings'] })), /detail/i);
  assert.throws(() => inv.createProduct(db, window({ tint: 'plaid' })), /detail/i);
});

test('cost is only given when asked for, and employees cannot change prices', () => {
  assert.equal('cost' in inv.getProduct(db, camry.id), false);
  assert.equal('cost' in findProducts(db, {}).items[0], false);
  assert.equal(inv.getProduct(db, camry.id, { withCost: true }).cost, 6000);
  inv.updateProduct(db, camry.id, { ...camry, price: 1, cost: 1 }, { prices: false });
  const after = inv.getProduct(db, camry.id, { withCost: true });
  assert.deepEqual([after.price, after.cost], [10000, 6000]);
  for (const price of [-1, 1.5, '5', NaN]) assert.throws(() => inv.createProduct(db, window({ model: 'X', price })), /amount/i);
});

// Sales, balances and returns

test('a sale keeps its own price and cost when the window changes later', () => {
  sell({ quantity: 2, unitPrice: 9000 });
  inv.updateProduct(db, camry.id, { ...camry, price: 50000, cost: 40000 });
  const { totals } = report(db, {});
  assert.deepEqual([totals.pieces, totals.sales, totals.profit], [2, 18000, 6000]);
});

test('a sale uses the window price unless another is given', () => assert.equal(sell({}).unitPrice, 10000));

test('typing the name of a known customer while selling does not add them twice', () => {
  const named = (fields) => shop.customerNamed(db, fields).id;
  assert.equal(named({ name: ' ali ' }), ali.id);
  assert.equal(named({ name: 'Ali', phone: '07500000000' }), ali.id);
  const other = named({ name: 'Ali', phone: '0770 111 1111' });
  assert.notEqual(other, ali.id, 'another phone is another Ali');
  assert.throws(() => named({ name: 'Ali' }), /more than one/i);
  assert.notEqual(named({ name: 'Alia' }), ali.id);
});

test('an unpaid sale needs a customer', () => {
  assert.throws(() => sell({ paid: 4000 }), /customer/i);
  assert.equal(total(), 10);
  sell({ paid: 10000 });
});

test('what a customer owes is sales minus payments', () => {
  sell({ quantity: 2, customerId: ali.id, paid: 5000 });
  assert.equal(balance(), 15000);
  shop.addPayment(db, { customerId: ali.id, amount: 6000, requestId: 'pay', employeeId: 1 });
  shop.addPayment(db, { customerId: ali.id, amount: 6000, requestId: 'pay', employeeId: 1 });
  assert.equal(balance(), 9000);
  assert.deepEqual(shop.listCustomers(db, { owing: true }).items.map((c) => [c.name, c.balance]), [['Ali', 9000]]);
  assert.equal(shop.listCustomers(db, {}).owed, 9000);
  assert.throws(() => shop.addPayment(db, { customerId: ali.id, amount: 9001, requestId: id(), employeeId: 1 }), /owes only/i);
});

test('a sale to a customer is paid in full unless told otherwise, and never overpaid', () => {
  sell({ customerId: ali.id });
  assert.equal(balance(), 0);
  assert.throws(() => sell({ customerId: ali.id, paid: 10001 }), /more than/i);
});

test('payments cannot be edited or deleted', () => {
  sell({ customerId: ali.id });
  assert.throws(() => db.exec('UPDATE payments SET amount = 1'), /permanent/);
  assert.throws(() => db.exec('DELETE FROM payments'), /permanent/);
});

test('a return puts the piece back and reverses the sale', () => {
  const sale = sell({ quantity: 2 });
  giveBack(sale);
  assert.equal(total(), 9);
  assert.deepEqual(inv.getProduct(db, camry.id).locations.map((l) => [l.section, l.quantity]), [['A', 8], ['B', 1]]);
  const { totals } = report(db, {});
  assert.deepEqual([totals.pieces, totals.returned, totals.sales, totals.profit], [1, 1, 10000, 4000]);
  assert.equal(inv.listMovements(db, {}).find((m) => m.id === sale.id).returned, 1);
  assert.equal(inv.summary(db).soldToday, 1);
});

test('no more can be returned than was sold', () => {
  const sale = sell({ quantity: 2 });
  giveBack(sale);
  assert.throws(() => giveBack(sale, { quantity: 2 }), /only 1/i);
  assert.throws(() => giveBack({ id: 999 }), /sale/i);
  assert.throws(() => giveBack(inv.listMovements(db, {}).find((m) => m.action === 'add')), /sale/i);
  assert.equal(total(), 9);
});

test('returning an unpaid piece clears the debt before any money goes back', () => {
  const sale = sell({ quantity: 2, customerId: ali.id, paid: 5000 });
  giveBack(sale);
  assert.equal(balance(), 5000);
  giveBack(sale);
  assert.equal(balance(), 0); // 10000 returned: 5000 cleared the debt, 5000 was handed back.
  assert.throws(() => giveBack(sell({ customerId: ali.id }), { refund: 10001 }), /more than/i);
});

// Reservations

const reserve = (fields) => shop.reserve(db, { productId: camry.id, customerId: ali.id, quantity: 8, requestId: id(), employeeId: 1, ...fields });

test('reserved pieces cannot be sold to anyone else', () => {
  reserve();
  assert.equal(inv.getProduct(db, camry.id).reserved, 8);
  sell({ quantity: 2 });
  assert.throws(() => sell({}), /reserved/i);
  assert.equal(inv.getProduct(db, camry.id).level, 'reserved');
  move({ action: 'transfer', fromSectionId: A, toSectionId: B, quantity: 1 });
  move({ action: 'remove', fromSectionId: A, quantity: 1, note: 'Broken' });
});

test('selling to a reservation uses it up', () => {
  const r = reserve({ quantity: 3 });
  sell({ quantity: 2, reservationId: r.id });
  assert.equal(shop.listReservations(db, {})[0].quantity, 1);
  assert.equal(inv.listMovements(db, { limit: 1 })[0].customer, 'Ali');
  sell({ quantity: 1, reservationId: r.id });
  assert.deepEqual(shop.listReservations(db, {}), []);
  assert.throws(() => sell({ reservationId: r.id }), /reservation/i);
});

test('only free pieces can be reserved, and cancelling frees them', () => {
  const r = reserve();
  assert.throws(() => reserve({ quantity: 3 }), /only 2/i);
  shop.cancelReservation(db, r.id);
  assert.equal(inv.getProduct(db, camry.id).reserved, 0);
  reserve({ quantity: 10 });
});

test('a reservation past its date no longer holds stock', () => {
  reserve({ until: '2999-01-01' });
  assert.throws(() => reserve({ until: '2020-01-01' }), /date/i);
  db.exec("UPDATE reservations SET until = '2020-01-01'");
  assert.equal(inv.getProduct(db, camry.id).reserved, 0);
  assert.equal(shop.listReservations(db, {})[0].expired, true);
  sell({ quantity: 10 });
});

// Suppliers and orders

const order = (fields) => {
  const supplier = orders.saveSupplier(db, null, { name: `Glass Co ${n++}` });
  return orders.createOrder(db, { supplierId: supplier.id, items: [{ productId: camry.id, quantity: 5, unitCost: 7000 }], requestId: id(), employeeId: 1, ...fields });
};

test('an order is on the way until it is received into a section', () => {
  const o = order();
  assert.equal(inv.getProduct(db, camry.id).onOrder, 5);
  const part = orders.receive(db, { orderId: o.id, itemId: o.items[0].id, quantity: 2, toSectionId: B, requestId: 'x', employeeId: 2 });
  orders.receive(db, { orderId: o.id, itemId: o.items[0].id, quantity: 2, toSectionId: B, requestId: 'x', employeeId: 2 });
  assert.equal(part.items[0].received, 2);
  assert.equal(total(), 12);
  assert.equal(inv.getProduct(db, camry.id, { withCost: true }).cost, 7000);
  assert.throws(() => orders.receive(db, { orderId: o.id, itemId: o.items[0].id, quantity: 4, toSectionId: B, requestId: id(), employeeId: 2 }), /only 3/i);
  orders.receive(db, { orderId: o.id, itemId: o.items[0].id, quantity: 3, toSectionId: B, requestId: id(), employeeId: 2 });
  assert.equal(inv.getProduct(db, camry.id).onOrder, 0);
  assert.equal(orders.listOrders(db, {})[0].status, 'received');
});

test('a cancelled order is no longer on the way and cannot be received', () => {
  const o = order();
  orders.cancelOrder(db, o.id);
  assert.equal(inv.getProduct(db, camry.id).onOrder, 0);
  assert.throws(() => orders.receive(db, { orderId: o.id, itemId: o.items[0].id, quantity: 1, toSectionId: B, requestId: id(), employeeId: 1 }), /closed/i);
});

test('orders hide costs unless asked, and need at least one window', () => {
  order();
  assert.equal('unitCost' in orders.listOrders(db, {})[0].items[0], false);
  assert.equal(orders.listOrders(db, { withCost: true })[0].items[0].unitCost, 7000);
  assert.throws(() => order({ items: [] }), /at least one/i);
});

test('the reorder list has low windows, less what is already on the way', () => {
  assert.deepEqual(orders.reorderList(db), []);
  sell({ quantity: 9 });
  const [row] = orders.reorderList(db);
  assert.deepEqual([row.code, row.total, row.sold], ['CAM', 1, 9]);
  assert.equal(row.suggested, 8);
  order();
  assert.deepEqual(orders.reorderList(db), []);
});

// Reports

test('reports split sales by day, month and employee', () => {
  sell({ quantity: 2 });
  sell({ employeeId: 2, unitPrice: 5000 });
  const r = report(db, {});
  assert.deepEqual(r.employees.map((e) => [e.name, e.pieces, e.sales]), [['Sara', 2, 20000], ['Omar', 1, 5000]]);
  assert.deepEqual(r.periods.map((p) => [p.pieces, p.sales]), [[3, 25000]]);
  assert.match(r.periods[0].period, /^\d{4}-\d\d-\d\d$/);
  assert.match(report(db, { by: 'month' }).periods[0].period, /^\d{4}-\d\d$/);
  assert.deepEqual(r.best.map((p) => [p.code, p.sold]), [['CAM', 3]]);
  assert.equal(report(db, { from: '2020-01-01', to: '2020-12-31' }).totals.pieces, 0);
});

test('a sale without a cost counts as sales but is left out of profit', () => {
  const p = inv.createProduct(db, window({ model: 'Yaris', price: 3000 }));
  move({ productId: p.id, action: 'add', toSectionId: A, quantity: 1 });
  sell({ productId: p.id });
  const { totals } = report(db, {});
  assert.deepEqual([totals.sales, totals.profit, totals.withoutCost], [3000, 0, 1]);
});

test('slow stock is stocked long ago and not sold since', () => {
  assert.deepEqual(report(db, {}).slow, []);
  const p = inv.createProduct(db, window({ code: 'OLD', model: 'Yaris', cost: 100 }));
  db.prepare("INSERT INTO inventory_locations VALUES (?, ?, 3)").run(p.id, A);
  db.prepare("INSERT INTO movements (request_id, product_id, action, quantity, to_section_id, employee_id, created_at) VALUES ('old', ?, 'add', 3, ?, 1, '2020-01-01T00:00:00.000Z')").run(p.id, A);
  assert.deepEqual(report(db, {}).slow.map((s) => [s.code, s.total, s.value]), [['OLD', 3, 300]]);
});

// Import

const rows = [
  { brand: 'Kia', model: 'Rio', year: '2017-2020', position: 'front', section: 'Shelf 9', quantity: 4, cost: 1000, price: 2500 },
  { brand: 'كيا', model: 'Rio', year: 2017, yearTo: 2020, position: 'أمامي', section: 'B', quantity: '٢' },
  { brand: 'Toyota', model: 'Camry', year: 2020, position: 'front', section: 'A', quantity: 5 },
  { brand: '', model: 'Rio', year: 2017, position: 'front' },
  { brand: 'Kia', model: 'Rio', year: 2017, position: 'باب', corner: 'أمامي يسار', quantity: 1 },
];

test('odd quantities in a file are refused, not rounded', () => {
  const row = { ...rows[0], section: 'A' };
  const result = importRows(db, { rows: [{ ...row, quantity: 1.5 }, { ...row, quantity: -2 }, { ...row, quantity: 'many' }], requestId: 'i', employeeId: 1 });
  assert.deepEqual(result.rows.map((r) => r.code), ['quantity', 'quantity', 'quantity']);
  assert.equal(result.added, 0);
});

test('a trial import changes nothing and explains every row', () => {
  const before = db.prepare('SELECT count(*) n FROM window_products').get().n;
  const result = importRows(db, { rows, dryRun: true, requestId: 'i', employeeId: 1 });
  assert.deepEqual(result.rows.map((r) => r.status), ['new', 'stock', 'exists', 'error', 'error']);
  assert.equal(result.rows[3].code, 'required');
  assert.equal(result.rows[4].code, 'chooseTarget');
  assert.equal(db.prepare('SELECT count(*) n FROM window_products').get().n, before);
  assert.equal(inv.listSections(db).length, 2);
});

test('an import adds windows, sections and stock, and repeating it adds nothing', () => {
  importRows(db, { rows, requestId: 'i', employeeId: 1 });
  const [rio] = findProducts(db, { q: 'kia rio 2019' }).items;
  assert.equal(rio.total, 6);
  assert.equal(rio.price, 250000); // Amounts are kept in hundredths.
  assert.match(rio.code, /^KIA-RIO-17-20-F/);
  assert.deepEqual(rio.locations.map((l) => l.section), ['B', 'Shelf 9']);
  assert.equal(total(), 10);
  const again = importRows(db, { rows, requestId: 'j', employeeId: 1 });
  assert.equal(again.added, 0);
  assert.equal(inv.getProduct(db, rio.id).total, 6);
});

// Cars

test('cars used by windows are listed without being added by hand', () => {
  inv.createProduct(db, window({ brand: 'Kia', model: 'Rio', cars: [{ brand: 'Hyundai', model: 'Accent', year: 2020 }] }));
  const list = cars.listCars(db).map((c) => [c.brand, c.model, c.windows, c.id]);
  assert.deepEqual(list, [['Hyundai', 'Accent', 1, null], ['Kia', 'Rio', 1, null], ['Toyota', 'Camry', 1, null]]);
});

test('a car added by hand joins the one its windows use, whatever the language of the brand', () => {
  const made = cars.addCar(db, { brand: 'تويوتا', model: 'camry' });
  const found = cars.listCars(db);
  assert.equal(found.length, 1);
  assert.deepEqual([found[0].id, found[0].brand, found[0].windows, found[0].photo], [made.id, 'Toyota', 1, null]);
  assert.match(found[0].also, /كامري/);
  assert.throws(() => cars.addCar(db, { brand: 'Toyota', model: 'CAMRY' }), /already/i);
  assert.throws(() => cars.addCar(db, { brand: 'Toyota', model: ' ' }), /model/i);
});

test('a car keeps its name while windows use it, and can only be removed when none do', () => {
  const used = cars.addCar(db, { brand: 'Toyota', model: 'Camry' });
  assert.throws(() => cars.renameCar(db, used.id, { brand: 'Toyota', model: 'Corolla' }), /window/i);
  assert.throws(() => cars.removeCar(db, used.id), /window/i);
  const free = cars.addCar(db, { brand: 'Kia', model: 'Rioo' });
  assert.equal(cars.renameCar(db, free.id, { brand: 'Kia', model: 'Rio' }).model, 'Rio');
  cars.removeCar(db, free.id);
  assert.equal(cars.listCars(db).length, 1);
});

test('a car photo must be a real photo, and replacing it changes its number', () => {
  const { id: car } = cars.addCar(db, { brand: 'Kia', model: 'Rio' });
  assert.throws(() => cars.setCarPhoto(db, car, Buffer.from('<script>')), /photo/i);
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 1]);
  const first = cars.setCarPhoto(db, car, jpeg).photo;
  assert.ok(first);
  assert.deepEqual(Buffer.from(cars.getCarPhoto(db, car).data), jpeg);
  assert.notEqual(cars.setCarPhoto(db, car, jpeg).photo, first);
  assert.equal(cars.setCarPhoto(db, car, null).photo, null);
  assert.throws(() => cars.getCarPhoto(db, car), /not found/i);
});

// Brands added in the shop

const logo = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

test('an added brand is recognised and searched in both languages', () => {
  brands.addBrand(db, { name: 'Zimmer', nameAr: 'زيمر' });
  const p = inv.createProduct(db, window({ code: 'Z1', brand: 'زيمر', model: 'One', cars: [{ brand: 'zimmer', model: 'Two', year: 2020 }] }));
  assert.deepEqual([p.brand, p.cars[0].brand], ['Zimmer', 'Zimmer']);
  assert.equal(cars.addCar(db, { brand: 'زيمر', model: 'Three' }).brand, 'Zimmer');
  for (const q of ['zimmer', 'زيمر', 'زيمر two']) assert.deepEqual(codes(q), ['Z1'], q);
});

test('windows saved before their brand was added join it', () => {
  inv.createProduct(db, window({ code: 'Z1', brand: 'زيمر', model: 'One', cars: [{ brand: 'ZIMMER', model: 'Two', year: 2020 }] }));
  cars.addCar(db, { brand: 'زيمر', model: 'Two' });
  cars.addCar(db, { brand: 'zimmer', model: 'Two' });
  brands.addBrand(db, { name: 'Zimmer', nameAr: 'زيمر' });
  assert.deepEqual(inv.listBrands(db).map((b) => b.brand).sort(), ['Toyota', 'Zimmer']);
  assert.deepEqual(cars.listCars(db).filter((c) => c.brand === 'Zimmer').map((c) => c.model), ['One', 'Two']);
  assert.deepEqual(codes('zimmer two'), ['Z1']);
  assert.deepEqual(codes('زيمر one'), ['Z1']);
});

test('a brand cannot be added twice, in any language or spelling', () => {
  brands.addBrand(db, { name: 'Zimmer', nameAr: 'زيمر' });
  for (const name of ['zimmer', 'ZIM-MER', 'زيمر', 'Toyota', 'تويوتا']) assert.throws(() => brands.addBrand(db, { name }), /already/i, name);
  assert.throws(() => brands.addBrand(db, { name: 'Other', nameAr: 'تويوتا' }), /already/i);
  assert.throws(() => brands.addBrand(db, { name: ' ' }), /brand/i);
  assert.throws(() => brands.addBrand(db, { name: '---' }), /brand/i);
});

test('a logo the shop gave a brand before it had a built-in one stays until it is removed', () => {
  db.exec("INSERT INTO brands (id, name, name_ar) VALUES (5, 'GAC', 'جي ايه سي')");
  inv.createProduct(db, window({ brand: 'GAC', model: 'GS8' }));
  assert.equal(brands.changeBrand(db, 5, { name: 'gac' }).name, 'GAC');
  assert.ok(brands.setBrandLogo(db, 5, logo).logo);
  assert.throws(() => brands.changeBrand(db, 5, { name: 'Gacc' }), /name/i);
  assert.throws(() => brands.addBrand(db, { name: 'GAC' }), /already/i);
  brands.removeBrand(db, 5);
  assert.equal(brands.listAdded(db).length, 0);
});

test('a brand in use keeps its name, but its Arabic name can change and is searched at once', () => {
  const z = brands.addBrand(db, { name: 'Zimmer' });
  assert.equal(brands.changeBrand(db, z.id, { name: 'Zimmmer' }).name, 'Zimmmer');
  brands.changeBrand(db, z.id, { name: 'Zimmer' });
  inv.createProduct(db, window({ code: 'Z1', brand: 'Kia', model: 'One', cars: [{ brand: 'Zimmer', model: 'Two', year: 2020 }] }));
  assert.equal(brands.listAdded(db)[0].used, true);
  assert.throws(() => brands.changeBrand(db, z.id, { name: 'Other' }), /name/i);
  assert.throws(() => brands.removeBrand(db, z.id), /name/i);
  brands.changeBrand(db, z.id, { name: 'Zimmer', nameAr: 'زيمر' });
  assert.deepEqual(codes('زيمر'), ['Z1']);
  brands.changeBrand(db, z.id, { name: 'Zimmer', nameAr: 'تسيمر' });
  assert.deepEqual(codes('زيمر'), []);
});

test('a brand logo must be a real picture, and replacing it changes its number', () => {
  const { id: z } = brands.addBrand(db, { name: 'Zimmer' });
  assert.throws(() => brands.setBrandLogo(db, z, Buffer.from('<svg onload="x">')), /photo/i);
  assert.throws(() => brands.getBrandLogo(db, z), /not found/i);
  const first = brands.setBrandLogo(db, z, logo).logo;
  assert.deepEqual(Buffer.from(brands.getBrandLogo(db, z).data), logo);
  assert.notEqual(brands.setBrandLogo(db, z, logo).logo, first);
  assert.throws(() => brands.setBrandLogo(db, 99, logo), /brand/i);
});
