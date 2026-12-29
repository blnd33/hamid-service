import { findBrand } from '../locales/brands.js';
import { arabicNames } from './arabic-names.js';
import { refuseDuplicates, text } from './check.js';
import { transaction } from './db.js';
import { photoType } from './photos.js';
import { Problem } from './problem.js';

// Cars to choose from when adding a window. Cars that windows already use belong to the list by themselves;
// car_models holds only those someone added by hand or gave a photo.

const readCar = (input) => {
  const brand = text(input.brand, 'brand');
  return [findBrand(brand)?.en ?? brand, text(input.model, 'model')];
};
const keyOf = (car) => `${car.brand}\n${car.model}`.toLowerCase();

/** Every car, by brand and name. `photo` is a number that changes with each new photo, or null. */
export function listCars(db) {
  const list = new Map();
  for (const car of db.prepare('SELECT id, brand, model, photo_number AS photo FROM car_models').all()) list.set(keyOf(car), { ...car, windows: 0 });
  const used = db.prepare(
    `SELECT brand, model, count(DISTINCT id) AS windows
     FROM (SELECT id, brand, model FROM window_products UNION ALL SELECT product_id, brand, model FROM product_cars) GROUP BY brand, model`,
  );
  for (const { brand, model, windows } of used.all()) {
    const key = keyOf({ brand, model });
    const car = list.get(key) ?? { id: null, brand, model, photo: null, windows: 0 };
    car.windows += windows;
    list.set(key, car);
  }
  return [...list.values()]
    .map((car) => ({ ...car, also: arabicNames(car.model) }))
    .sort((a, b) => a.brand.localeCompare(b.brand) || a.model.localeCompare(b.model, undefined, { numeric: true }));
}

function getCar(db, id) {
  const car = listCars(db).find((c) => c.id === id);
  if (!car) throw new Problem(404, 'noCar');
  return car;
}

export function addCar(db, input) {
  const { lastInsertRowid } = refuseDuplicates(() => db.prepare('INSERT INTO car_models (brand, model) VALUES (?, ?)').run(...readCar(input)), 'carExists');
  return getCar(db, Number(lastInsertRowid));
}

/** Windows keep the name they were saved with, so a car they use cannot change its name or go away. */
function unusedCar(db, id) {
  const car = getCar(db, id);
  if (car.windows) throw new Problem(409, 'carInUse');
}

export function renameCar(db, id, input) {
  return transaction(db, () => {
    unusedCar(db, id);
    refuseDuplicates(() => db.prepare('UPDATE car_models SET brand = ?, model = ? WHERE id = ?').run(...readCar(input), id), 'carExists');
    return getCar(db, id);
  });
}

export function removeCar(db, id) {
  transaction(db, () => {
    unusedCar(db, id);
    db.prepare('DELETE FROM car_models WHERE id = ?').run(id);
  });
}

/** Null takes the photo away. */
export function setCarPhoto(db, id, data) {
  const { photo } = getCar(db, id);
  const type = data && photoType(data);
  if (data && !type) throw new Problem(400, 'photo');
  // Based on the time, so a number is never used again even if the car is removed and another takes its place.
  const number = data ? Math.max(Date.now(), (photo ?? 0) + 1) : null;
  db.prepare('UPDATE car_models SET photo = ?, photo_type = ?, photo_number = ? WHERE id = ?').run(data, type, number, id);
  return getCar(db, id);
}

export function getCarPhoto(db, id) {
  const row = db.prepare('SELECT photo_type AS type, photo AS data FROM car_models WHERE id = ? AND photo IS NOT NULL').get(id);
  if (!row) throw new Problem(404, 'notFound');
  return row;
}
