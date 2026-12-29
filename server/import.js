import { normalize } from '../locales/normalize.js';
import { requestKey, text } from './check.js';
import { transaction } from './db.js';
import { CORNERS, POSITIONS } from '../locales/glass.js';
import { applyMove, findOrAddProduct } from './inventory.js';
import { Problem } from './problem.js';

const MAX_ROWS = 5000;
class Trial extends Error {}

const words = (value) => normalize(String(value ?? '')).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Reads "Front", "أمامي" or "front windshield" as a glass type. Door comes first, as "front door" is a door. */
function readPosition(value) {
  const typed = words(value);
  for (const position of ['door', 'quarter', 'sunroof', 'rear', 'front']) {
    const known = words(`${position} ${POSITIONS[position]}`);
    if (typed.some((w) => known.includes(w))) return position;
  }
}
function readCorner(value) {
  const typed = words(value);
  return Object.keys(CORNERS).find((corner) => typed.length > 1 && typed.every((w) => words(CORNERS[corner]).includes(w)));
}

function readNumber(value, code, scale = 1) {
  if (value === undefined || value === null || String(value).trim() === '') return undefined;
  const n = Number(normalize(String(value)).replace(/[\s,،٬]/g, '').replace('٫', '.'));
  if (!Number.isFinite(n)) throw new Problem(400, code, { max: 100_000 });
  return scale === 1 ? n : Math.round(n * scale);
}

/** "2018-2024", "2018 to 2024" and "2018" all work. */
function readYears(row) {
  const [year, yearTo] = normalize(String(row.year ?? '')).match(/\d+/g) ?? [];
  return { year: Number(year), yearTo: row.yearTo ? Number(normalize(String(row.yearTo))) : yearTo && Number(yearTo) };
}

/**
 * Adds rows from a spreadsheet: new windows, their sections and their stock. Windows that were already in the
 * system are left alone, so importing the same file twice is harmless. A trial run reports without saving.
 */
export function importRows(db, { rows, dryRun = false, requestId, employeeId }) {
  requestKey(requestId);
  if (!Array.isArray(rows) || !rows.length || rows.length > MAX_ROWS) throw new Problem(400, 'importRows', { max: MAX_ROWS });
  const result = { rows: [], added: 0, pieces: 0, skipped: 0, failed: 0 };
  const mine = new Set();

  function importRow(row, i) {
    const { id, isNew } = findOrAddProduct(db, {
      ...readYears(row),
      code: String(row.code ?? '').trim(),
      brand: String(row.brand ?? ''),
      model: String(row.model ?? ''),
      position: readPosition(row.position),
      corner: readCorner(row.corner) ?? readCorner(row.position),
      variant: String(row.variant ?? ''),
      price: readNumber(row.price, 'amount', 100),
      cost: readNumber(row.cost, 'amount', 100),
    });
    if (!isNew && !mine.has(id)) return 'exists';
    const quantity = readNumber(row.quantity, 'quantity') ?? 0;
    if (quantity) {
      const name = text(String(row.section ?? ''), 'section', { required: false, max: 40 });
      if (!name) throw new Problem(400, 'chooseTarget');
      const section = db.prepare('SELECT id FROM sections WHERE name = ?').get(name)?.id ?? Number(db.prepare('INSERT INTO sections (name) VALUES (?)').run(name).lastInsertRowid);
      applyMove(db, { productId: id, action: 'add', quantity, toSectionId: section, requestId: `import:${requestId}:${i}`, employeeId });
      result.pieces += quantity;
    }
    mine.add(id);
    return isNew ? 'new' : 'stock';
  }

  try {
    transaction(db, () => {
      rows.forEach((row, i) => {
        db.exec('SAVEPOINT import_row');
        try {
          const status = importRow(row ?? {}, i);
          if (status === 'new') result.added++;
          if (status === 'exists') result.skipped++;
          result.rows.push({ status });
        } catch (error) {
          // One bad row is undone and reported; the rest continue.
          if (!(error instanceof Problem)) throw error;
          db.exec('ROLLBACK TO import_row');
          result.failed++;
          result.rows.push({ status: 'error', code: error.code, values: error.values });
        }
        db.exec('RELEASE import_row');
      });
      if (dryRun) throw new Trial();
    });
  } catch (error) {
    if (!(error instanceof Trial)) throw error;
  }
  return result;
}
