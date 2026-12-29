import { createEmployee } from '../server/auth.js';
import { createProduct, createSection, moveStock } from '../server/inventory.js';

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
