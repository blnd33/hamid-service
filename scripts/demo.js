// Runs the system with example stock kept only in memory. Your real stock file is not touched.
import { createApp } from '../server/app.js';
import { openDb } from '../server/db.js';
import { addActivity, fill } from './fill.js';

const db = openDb(':memory:');
await fill(db, 150, 'demo-pass-1');
addActivity(db);
const server = createApp(db).listen(Number(process.env.PORT ?? 4001), '127.0.0.1', () =>
  console.log(`Demo with example stock: http://localhost:${server.address().port}\nSign in as Demo with the password demo-pass-1. Nothing here is saved.`));
