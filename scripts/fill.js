import { createEmployee } from '../server/auth.js';
import { addPayment, createCustomer, getCustomer, reserve } from '../server/customers.js';
import { setSetting } from '../server/db.js';
import { createProduct, createSection, moveStock } from '../server/inventory.js';
import { createOrder, reorderList, saveSupplier } from '../server/orders.js';
import { findProducts } from '../server/search.js';

const CARS = {
  Toyota: ['Camry', 'Corolla', 'Land Cruiser', 'Hilux', 'RAV4', 'Yaris'],
  Hyundai: ['Elantra', 'Tucson', 'Sonata', 'Santa Fe', 'Accent'],
  Kia: ['Sportage', 'Cerato', 'Sorento', 'Rio', 'Optima'],
  Nissan: ['Patrol', 'Sunny', 'Altima', 'X-Trail'],
  Honda: ['CR-V', 'Civic', 'Accord'],
  Chevrolet: ['Malibu', 'Tahoe', 'Cruze'],
  Ford: ['F-150', 'Explorer', 'Edge'],
  Mercedes: ['C-Class', 'E-Class'],
};

/** Creates `count` example windows, including the 2020 Camry from the brief. */
export async function fill(db, count, password) {
  const owner = await createEmployee(db, { name: 'Demo', password }, 'owner');
  const sections = ['A', 'B', 'C', 'D', 'E'].map((x) => createSection(db, { name: `Section ${x}` }).id);
  let request = 0;
  const add = (productId, section, quantity) =>
    moveStock(db, { productId, action: 'add', toSectionId: sections[section], quantity, employeeId: owner.id, requestId: `demo-${request++}` });

  const windows = [];
  const cars = Object.entries(CARS).flatMap(([brand, models]) => models.map((model) => [brand, model]));
  for (let i = 0; windows.length < count; i++) {
    const [brand, model] = cars[i % cars.length];
    const age = Math.floor(i / cars.length);
    for (const position of ['front', 'rear'])
      windows.push({ brand, model, year: 2024 - ((age * 2) % 24), position, variant: age < 12 ? '' : `Type ${Math.floor(age / 12)}` });
  }
  const code = (w, i) => `${w.brand.slice(0, 3)}-${w.model.replace(/\W/g, '').slice(0, 3)}-${w.year % 100}-${w.position[0]}${w.variant ? `-${i}` : ''}`.toUpperCase();
  for (const [i, w] of windows.entries()) {
    const isBrief = w.model === 'Camry' && w.year === 2020 && !w.variant;
    const { id } = createProduct(db, { ...w, code: code(w, i) });
    if (isBrief) [[0, 2], [2, 3], [3, 1]].forEach(([s, n]) => add(id, s, n));
    else if (i % 9) for (let k = 0; k <= i % 3; k++) add(id, (i + k * 2) % 5, 1 + ((i + k) % 4));
  }
}

/** Prices, customers, and three months of sales, so the demo's reports and lists have something to show. */
export function addActivity(db) {
  const now = Date.now();
  const at = (daysAgo) => new Date(now - daysAgo * 86_400_000).toISOString();
  db.exec('UPDATE window_products SET cost = (30 + id % 7 * 5) * 100000, price = (45 + id % 7 * 8) * 100000');
  setSetting(db, 'currency', 'IQD');
  const names = [['Ahmed Karim', '0750 111 2233'], ['Sara Hassan', '0770 222 3344'], ['Garage Al-Noor', '0780 333 4455'], ['Omar Ali', '0751 444 5566']];
  const customers = names.map(([name, phone]) => createCustomer(db, { name, phone }).id);
  db.exec("INSERT INTO employees (name, password_hash, role, active) VALUES ('Yusuf', 'none', 'employee', 0)");
  const staff = db.prepare('SELECT id FROM employees ORDER BY id').all().map((e) => e.id);
  const products = db.prepare('SELECT id, price, cost FROM window_products').all();
  const sale = db.prepare(
    `INSERT INTO movements (request_id, product_id, action, quantity, from_section_id, employee_id, created_at, unit_price, unit_cost, customer_id)
     VALUES (?, ?, 'sell', ?, 1, ?, ?, ?, ?, ?)`,
  );
  for (let i = 0; i < 160; i++) {
    const p = products[(i * i + 3 * i) % 40];
    sale.run(`past-${i}`, p.id, 1 + (i % 7 === 0), staff[i % 3 ? 0 : 1], at(90 - i * 0.55), p.price, p.cost, i % 5 ? null : customers[(i / 5) % 4]);
  }
  for (const [i, id] of customers.entries()) {
    const { balance } = getCustomer(db, id);
    addPayment(db, { customerId: id, amount: i === 1 ? balance : Math.round(balance * 0.8), requestId: `past-pay-${i}`, employeeId: staff[0] });
  }
  const camry = findProducts(db, { q: 'camry 2020 rear' }).items[0];
  reserve(db, { productId: camry.id, customerId: customers[2], quantity: 2, requestId: 'demo-reserve', employeeId: staff[0] });
  const supplier = saveSupplier(db, null, { name: 'Baghdad Glass', phone: '0790 555 6677' });
  const items = reorderList(db).slice(0, 3).map((p) => ({ productId: p.id, quantity: p.suggested, unitCost: 3500000 }));
  createOrder(db, { supplierId: supplier.id, items, requestId: 'demo-order', employeeId: staff[0] });
}
