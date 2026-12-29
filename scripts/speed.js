// Measures real searches over HTTP against 20,000 products. Fails if any takes over 200 ms.
import { createApp } from '../server/app.js';
import { openDb } from '../server/db.js';
import { fill } from './fill.js';

const COUNT = 20_000;
const LIMIT_MS = 200;
const db = openDb(':memory:');
await fill(db, 200, 'demo-pass-1');
// Multiply the example windows into numbered variants with the same stock.
db.exec(`
  BEGIN;
  CREATE TEMP TABLE copies AS
    WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${COUNT / 200 - 1})
    SELECT p.id AS source, p.id + i * 1000 AS id, i FROM window_products p, n;
  INSERT INTO window_products (id, code, brand, model, year, year_to, position, variant)
    SELECT c.id, code || '-V' || i, brand, model, year, year_to, position, variant || ' Type ' || i FROM copies c JOIN window_products p ON p.id = c.source;
  INSERT INTO inventory_locations SELECT c.id, section_id, quantity FROM copies c JOIN inventory_locations l ON l.product_id = c.source;
  COMMIT;`);
if (db.prepare('SELECT count(*) AS n FROM window_products').get().n !== COUNT) throw new Error('Wrong number of products.');
const server = createApp(db).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}/api`;
const login = await fetch(`${base}/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Demo', password: 'demo-pass-1' }) });
const cookie = login.headers.get('set-cookie').split(';')[0];

let slowest = 0;
for (const q of ['Toyota Camry 2020 Rear', 'تويوتا كامري 2020 خلفي', 't', 'toyota', '2020', 'rear', 'TOY-CAM-20-R', 'crv', 'nothing like this', '', '&stock=low']) {
  const times = [];
  for (let i = 0; i < 20; i++) {
    const start = performance.now();
    const res = await fetch(`${base}/products?q=${q.startsWith('&') ? q : encodeURIComponent(q)}`, { headers: { cookie } });
    var { total } = await res.json();
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  slowest = Math.max(slowest, times.at(-1));
  console.log(`${(q || '(everything)').padEnd(24)} ${String(total).padStart(6)} found   typical ${times[10].toFixed(1)} ms   slowest ${times.at(-1).toFixed(1)} ms`);
}
server.close();
console.log(`\n${COUNT} products. Slowest search: ${slowest.toFixed(1)} ms (limit ${LIMIT_MS} ms).`);
process.exitCode = slowest > LIMIT_MS ? 1 : 0;
