import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { DatabaseSync, backup } from 'node:sqlite';
import { getSetting, setSetting } from './db.js';
import { Problem } from './problem.js';

const KEEP_DAYS = 30;
const KEEP_MONTHS = 12;
const NAME = /^stock-(\d{4}-\d\d)-\d\d\.db$/;
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const isFolder = (path) => Boolean(statSync(path, { throwIfNoEntry: false })?.isDirectory());

/** Copies while the shop keeps working, then opens the copy to prove it is whole before giving it its name. */
async function copyTo(db, target) {
  const half = `${target}.part`;
  rmSync(half, { force: true });
  await backup(db, half, { rate: 2000 });
  const copy = new DatabaseSync(half, { readOnly: true });
  try {
    if (copy.prepare('PRAGMA quick_check').get().quick_check !== 'ok') throw new Error('The backup is damaged.');
  } finally {
    copy.close();
  }
  renameSync(half, target);
}

/** Keeps the newest 30 days and the last copy of each of the 12 months before. Touches only its own files. */
function clearOld(folder) {
  const names = readdirSync(folder).filter((f) => NAME.test(f)).sort().reverse();
  const months = new Set();
  for (const name of names.slice(KEEP_DAYS)) {
    const month = name.match(NAME)[1];
    if (months.has(month) || months.size >= KEEP_MONTHS) rmSync(join(folder, name));
    else months.add(month);
  }
}

/** Daily copies of the stock file. `file` is null when the stock is only in memory, as in the demo. */
export function createBackups(db, file) {
  const main = file && join(dirname(resolve(file)), 'backups');
  let running = null;

  async function work() {
    if (!main) return;
    mkdirSync(main, { recursive: true });
    const name = `stock-${today()}.db`;
    await copyTo(db, join(main, name));
    setSetting(db, 'backupLast', new Date().toISOString());
    clearOld(main);
    const second = getSetting(db, 'backupFolder');
    if (!second) return setSetting(db, 'backupProblem', '');
    try {
      // The folder itself must exist: a missing USB drive must not be replaced by a new folder on this computer.
      if (!isFolder(second)) throw new Error(`Cannot find ${second}`);
      copyFileSync(join(main, name), join(second, `${name}.part`));
      renameSync(join(second, `${name}.part`), join(second, name));
      setSetting(db, 'backupCopied', new Date().toISOString());
      setSetting(db, 'backupProblem', '');
      clearOld(second);
    } catch (error) {
      console.error('Second backup copy failed:', error.message);
      setSetting(db, 'backupProblem', '1');
    }
  }
  /** Makes today's copy now, replacing an earlier one from today. */
  const run = () => (running ??= work().finally(() => (running = null)));

  /** Makes today's copy if there is none, and retries a second copy that failed. */
  async function daily() {
    if (!main) return;
    if (!existsSync(join(main, `stock-${today()}.db`)) || getSetting(db, 'backupProblem')) await run();
  }

  return {
    run,
    daily,
    start() {
      const check = () => daily().catch((error) => console.error('Backup failed:', error));
      check();
      return setInterval(check, 60 * 60 * 1000).unref();
    },
    setFolder(value) {
      const folder = typeof value === 'string' ? value.trim().replace(/^"|"$/g, '') : '';
      if (folder && (!isAbsolute(folder) || !isFolder(folder) || resolve(folder) === main)) throw new Problem(400, 'backupFolder');
      setSetting(db, 'backupFolder', folder);
      setSetting(db, 'backupCopied', '');
      setSetting(db, 'backupProblem', '');
    },
    status() {
      return {
        on: Boolean(main),
        folder: main ?? '',
        copies: main && existsSync(main) ? readdirSync(main).filter((f) => NAME.test(f)).length : 0,
        last: getSetting(db, 'backupLast') || null,
        second: getSetting(db, 'backupFolder'),
        copied: getSetting(db, 'backupCopied') || null,
        problem: getSetting(db, 'backupProblem') === '1',
      };
    },
    /** A fresh copy for sending to the owner's device. The caller removes it. */
    async download() {
      const path = join(tmpdir(), `hamid-${process.pid}-${Date.now()}.db`);
      await copyTo(db, path);
      return { path, name: `stock-${today()}.db` };
    },
  };
}
