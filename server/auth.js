import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { Problem } from './problem.js';

const derive = promisify(scrypt);
const SESSION_MS = 7 * 24 * 60 * 60 * 1000;
const MIN_PASSWORD = 8;
const digest = (token) => createHash('sha256').update(token).digest('hex');

async function hashPassword(password) {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD || password.length > 200)
    throw new Problem(400, `Use a password of at least ${MIN_PASSWORD} characters.`);
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await derive(password, salt, 64)).toString('hex')}`;
}

async function matches(password, stored) {
  const [salt, hash] = stored.split(':').map((part) => Buffer.from(part, 'hex'));
  return timingSafeEqual(await derive(password, salt, 64), hash);
}

const publicFields = 'id, name, role, active';

export const needsSetup = (db) => !db.prepare('SELECT 1 FROM employees LIMIT 1').get();
export const listEmployees = (db) => db.prepare(`SELECT ${publicFields} FROM employees ORDER BY name`).all();

export async function createEmployee(db, { name, password }, role = 'employee') {
  const clean = typeof name === 'string' ? name.trim() : '';
  if (!clean || clean.length > 60) throw new Problem(400, 'Enter a name of up to 60 characters.');
  const hash = await hashPassword(password);
  // Checked again after hashing so two simultaneous first visits cannot both become owner.
  if (role === 'owner' && !needsSetup(db)) throw new Problem(403, 'The owner account already exists.');
  if (db.prepare('SELECT 1 FROM employees WHERE name = ?').get(clean)) throw new Problem(409, 'An employee with this name already exists.');
  const { lastInsertRowid } = db.prepare('INSERT INTO employees (name, password_hash, role) VALUES (?, ?, ?)').run(clean, hash, role);
  return db.prepare(`SELECT ${publicFields} FROM employees WHERE id = ?`).get(lastInsertRowid);
}

/** Changes a password or switches an account on or off. Either one signs that person out. */
export async function updateEmployee(db, id, { password, active }) {
  const hash = password === undefined ? null : await hashPassword(password);
  const { changes } = db
    .prepare('UPDATE employees SET password_hash = coalesce(?, password_hash), active = coalesce(?, active) WHERE id = ?')
    .run(hash, active === undefined ? null : Number(Boolean(active)), id);
  if (!changes) throw new Problem(404, 'This employee does not exist.');
  db.prepare('DELETE FROM sessions WHERE employee_id = ?').run(id);
  return db.prepare(`SELECT ${publicFields} FROM employees WHERE id = ?`).get(id);
}

export async function checkPassword(db, { name, password }) {
  const row = typeof name === 'string' && db.prepare('SELECT * FROM employees WHERE name = ? AND active = 1').get(name.trim());
  if (!row || typeof password !== 'string' || !(await matches(password, row.password_hash)))
    throw new Problem(401, 'The name or password is wrong.');
  return row.id;
}

export function startSession(db, employeeId) {
  const token = randomBytes(32).toString('hex');
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
  db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(digest(token), employeeId, Date.now() + SESSION_MS);
  return { token, maxAge: SESSION_MS };
}

export const endSession = (db, token) => db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(digest(token));

export function sessionEmployee(db, token) {
  if (!token) return null;
  return (
    db
      .prepare(
        `SELECT e.id, e.name, e.role FROM sessions s JOIN employees e ON e.id = s.employee_id
         WHERE s.token_hash = ? AND s.expires_at > ? AND e.active = 1`,
      )
      .get(digest(token), Date.now()) ?? null
  );
}
