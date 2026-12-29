import { mkdirSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { createBackups } from './backup.js';
import { openDb } from './db.js';

const file = resolve(process.env.HAMID_DB ?? fileURLToPath(new URL('../data/stock.db', import.meta.url)));
const port = Number(process.env.PORT ?? 4300);
mkdirSync(dirname(file), { recursive: true });

const db = openDb(file);
const backups = createBackups(db, file);
const server = createApp(db, { backups }).listen(port, (error) => {
  if (error) {
    console.error(error.code === 'EADDRINUSE' ? `Port ${port} is in use. The system may already be running.` : error.message);
    process.exit(1);
  }
  console.log(`Hamid Service is running.\n  This computer:  http://localhost:${server.address().port}`);
  for (const address of Object.values(networkInterfaces()).flat())
    if (address.family === 'IPv4' && !address.internal) console.log(`  Other devices:  http://${address.address}:${server.address().port}`);
  console.log(`  Stock file:     ${file}`);
  backups.start();
});
