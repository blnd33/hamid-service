import { getProduct } from './inventory.js';
import { Problem } from './problem.js';

const MAX_PHOTOS = 4;

/** Reads the type from the bytes themselves, so nothing but a real photo is ever sent back to a browser. */
export function photoType(data) {
  if (!Buffer.isBuffer(data)) return null;
  const starts = (...bytes) => data.subarray(0, bytes.length).equals(Buffer.from(bytes));
  if (starts(0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (starts(0x89, 0x50, 0x4e, 0x47)) return 'image/png';
  if (data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

export function addPhoto(db, productId, data) {
  const { photos } = getProduct(db, productId);
  const type = photoType(data);
  if (!type) throw new Problem(400, 'photo');
  if (photos.length >= MAX_PHOTOS) throw new Problem(400, 'photoLimit', { max: MAX_PHOTOS });
  db.prepare('INSERT INTO product_photos (product_id, type, data) VALUES (?, ?, ?)').run(productId, type, data);
}

export function getPhoto(db, id) {
  const photo = db.prepare('SELECT type, data FROM product_photos WHERE id = ?').get(id);
  if (!photo) throw new Problem(404, 'notFound');
  return photo;
}

/** Returns the id of the window it belonged to. */
export function removePhoto(db, id) {
  const row = db.prepare('DELETE FROM product_photos WHERE id = ? RETURNING product_id').get(id);
  if (!row) throw new Problem(404, 'notFound');
  return row.product_id;
}
