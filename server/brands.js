import { brandKey, findBrand } from '../locales/brands.js';
import { refuseDuplicates, text } from './check.js';
import { transaction } from './db.js';
import { photoType } from './photos.js';
import { Problem } from './problem.js';

// Brands added in the shop, besides the built-in ones in locales/brands.js.
// A built-in brand is only here when the shop gave it a logo before it came with one.

const USED = 'SELECT brand FROM window_products UNION SELECT brand FROM product_cars UNION SELECT brand FROM car_models';

/** `logo` is a number that changes with each new logo, or null. */
export const listAdded = (db) =>
  db
    .prepare(`SELECT id, name, name_ar AS nameAr, logo_number AS logo, name IN (${USED}) AS used FROM brands ORDER BY name`)
    .all()
    .map((b) => ({ ...b, used: b.used === 1 }));

const findAdded = (db, name) => {
  const key = brandKey(name);
  return db.prepare('SELECT id, name, name_ar AS nameAr FROM brands').all().find((b) => key && [b.name, b.nameAr].some((n) => brandKey(n) === key));
};

/** The one spelling a brand is saved with, whichever language it was typed in. */
export const brandOf = (db, name) => findBrand(name)?.en ?? findAdded(db, name)?.name ?? name;

/** Gives every window and car saved under another spelling of a known brand the usual one, so they are counted together. */
export function tidyBrands(db) {
  for (const { brand } of db.prepare(USED).all()) {
    const name = brandOf(db, brand);
    if (name === brand) continue;
    for (const table of ['window_products', 'product_cars']) db.prepare(`UPDATE ${table} SET brand = ? WHERE brand = ?`).run(name, brand);
    db.prepare('UPDATE OR IGNORE car_models SET brand = ? WHERE brand = ?').run(name, brand);
    if (name.toLowerCase() === brand.toLowerCase()) continue;
    // What is left is a car that was in the list under both spellings. Its photo is kept when the other has none.
    db.prepare(
      `UPDATE car_models AS c SET (photo, photo_type, photo_number) = (SELECT photo, photo_type, photo_number FROM car_models WHERE brand = ?2 AND model = c.model)
       WHERE brand = ?1 AND photo IS NULL AND model IN (SELECT model FROM car_models WHERE brand = ?2)`,
    ).run(name, brand);
    db.prepare('DELETE FROM car_models WHERE brand = ?').run(brand);
  }
}

function getAdded(db, id) {
  const brand = listAdded(db).find((b) => b.id === id);
  if (!brand) throw new Problem(404, 'noBrand');
  return brand;
}

/** The names to save, refusing any that already belong to another brand. */
function readBrand(db, input, id) {
  const name = text(input.name, 'brand');
  const nameAr = text(input.nameAr, 'brand', { required: false });
  if (!brandKey(name)) throw new Problem(400, 'required', { field: 'brand' });
  const known = findBrand(name);
  if (known && id && findAdded(db, name)?.id === id) return [known.en, known.ar];
  for (const n of [name, nameAr]) {
    const other = findAdded(db, n);
    if (findBrand(n) || (other && other.id !== id)) throw new Problem(409, 'brandExists');
  }
  return [name, nameAr];
}

export function addBrand(db, input) {
  return transaction(db, () => {
    const names = readBrand(db, input);
    const { lastInsertRowid } = refuseDuplicates(() => db.prepare('INSERT INTO brands (name, name_ar) VALUES (?, ?)').run(...names), 'brandExists');
    tidyBrands(db);
    return getAdded(db, Number(lastInsertRowid));
  });
}

/** Windows keep the name they were saved with, so a brand in use can change only its Arabic name and logo. */
export function changeBrand(db, id, input) {
  return transaction(db, () => {
    const old = getAdded(db, id);
    const [name, nameAr] = readBrand(db, input, id);
    if (old.used && name !== old.name) throw new Problem(409, 'brandInUse');
    refuseDuplicates(() => db.prepare('UPDATE brands SET name = ?, name_ar = ? WHERE id = ?').run(name, nameAr, id), 'brandExists');
    tidyBrands(db);
    return getAdded(db, id);
  });
}

export function removeBrand(db, id) {
  transaction(db, () => {
    const { name, used } = getAdded(db, id);
    // A built-in brand is still known afterwards, and shows its own logo again.
    if (used && !findBrand(name)) throw new Problem(409, 'brandInUse');
    db.prepare('DELETE FROM brands WHERE id = ?').run(id);
  });
}

export function setBrandLogo(db, id, data) {
  const { logo } = getAdded(db, id);
  const type = photoType(data);
  if (!type) throw new Problem(400, 'photo');
  // Based on the time, so a number is never used again even if the brand is removed and another takes its place.
  db.prepare('UPDATE brands SET logo = ?, logo_type = ?, logo_number = ? WHERE id = ?').run(data, type, Math.max(Date.now(), (logo ?? 0) + 1), id);
  return getAdded(db, id);
}

export function getBrandLogo(db, id) {
  const row = db.prepare('SELECT logo_type AS type, logo AS data FROM brands WHERE id = ? AND logo IS NOT NULL').get(id);
  if (!row) throw new Problem(404, 'notFound');
  return row;
}
