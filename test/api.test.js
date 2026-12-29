import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { createApp } from '../server/app.js';

let server, base, owner, worker, workerId, sectionId, productId;

async function call(method, path, { body, cookie } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { ...(body && { 'content-type': 'application/json' }), ...(cookie && { cookie }) },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, data: await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0], raw: res.headers.get('set-cookie') };
}

before(async () => {
  server = createApp(openDb(':memory:')).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(() => server.close());

test('the first visit asks for an owner account, once', async () => {
  assert.equal((await call('GET', '/session')).data.needsSetup, true);
  assert.equal((await call('POST', '/setup', { body: { name: 'Owner', password: 'short' } })).status, 400);
  const made = await call('POST', '/setup', { body: { name: 'Owner', password: 'test-pass-1' } });
  assert.equal(made.status, 201);
  assert.match(made.raw, /HttpOnly/i);
  assert.match(made.raw, /SameSite=Strict/i);
  owner = made.cookie;
  assert.equal((await call('POST', '/setup', { body: { name: 'Thief', password: 'test-pass-1' } })).status, 403);
});

test('nothing is readable without signing in', async () => {
  for (const path of ['/products', '/sections', '/movements', '/summary', '/employees'])
    assert.equal((await call('GET', path)).status, 401, path);
});

test('the owner adds an employee, who can sign in', async () => {
  const made = await call('POST', '/employees', { cookie: owner, body: { name: 'Ali', password: 'test-pass-2' } });
  assert.equal(made.status, 201);
  assert.equal(made.data.password_hash, undefined);
  workerId = made.data.id;
  assert.equal((await call('POST', '/login', { body: { name: 'Ali', password: 'wrong-pass' } })).status, 401);
  worker = (await call('POST', '/login', { body: { name: 'ali', password: 'test-pass-2' } })).cookie;
  assert.equal((await call('GET', '/session', { cookie: worker })).data.employee.name, 'Ali');
});

test('only the owner manages sections and employees', async () => {
  assert.equal((await call('POST', '/sections', { cookie: worker, body: { name: 'A' } })).status, 403);
  assert.equal((await call('GET', '/employees', { cookie: worker })).status, 403);
  const made = await call('POST', '/sections', { cookie: owner, body: { name: 'Section A' } });
  assert.equal(made.status, 201);
  sectionId = made.data.id;
});

test('an employee adds a product, stocks it, sells it and finds it', async () => {
  const body = { code: 'T1', brand: 'Toyota', model: 'Camry', year: 2020, position: 'rear' };
  productId = (await call('POST', '/products', { cookie: worker, body })).data.id;
  const stock = (b) => call('POST', `/products/${productId}/stock`, { cookie: worker, body: b });
  await stock({ action: 'add', toSectionId: sectionId, quantity: 5, requestId: 'a' });
  const sold = await stock({ action: 'sell', fromSectionId: sectionId, quantity: 2, requestId: 'b' });
  assert.equal(sold.data.total, 3);
  assert.equal((await stock({ action: 'sell', fromSectionId: sectionId, quantity: 9, requestId: 'c' })).status, 409);
  const found = await call('GET', '/products?q=camry%202020%20rear', { cookie: worker });
  assert.equal(found.data.items[0].total, 3);
  const history = await call('GET', `/movements?productId=${productId}`, { cookie: worker });
  assert.equal(history.data[0].employee, 'Ali');
});

test('an employee never receives a cost or the reports', async () => {
  const body = { code: 'P1', brand: 'Kia', model: 'Rio', year: 2020, position: 'rear', price: 500, cost: 300 };
  const made = (await call('POST', '/products', { cookie: owner, body })).data;
  const stock = (b) => call('POST', `/products/${made.id}/stock`, { cookie: worker, body: b });
  await stock({ action: 'add', toSectionId: sectionId, quantity: 5, requestId: 'p1' });
  await stock({ action: 'sell', fromSectionId: sectionId, quantity: 1, requestId: 'p2' });
  const supplier = (await call('POST', '/suppliers', { cookie: owner, body: { name: 'Glass Co' } })).data;
  const items = [{ productId: made.id, quantity: 1, unitCost: 777 }];
  assert.equal((await call('POST', '/orders', { cookie: worker, body: { supplierId: supplier.id, items, requestId: 'o1' } })).status, 403);
  assert.equal((await call('POST', '/orders', { cookie: owner, body: { supplierId: supplier.id, items, requestId: 'o1' } })).status, 201);
  for (const path of [`/products/${made.id}`, '/products', '/movements', '/orders', '/reservations', '/customers', '/summary', '/reorder'])
    assert.doesNotMatch(JSON.stringify((await call('GET', path, { cookie: worker })).data), /cost|profit/i, path);
  assert.equal((await call('GET', `/products/${made.id}`, { cookie: owner })).data.cost, 300);
  for (const path of ['/reports', '/settings/backups', '/backup']) assert.equal((await call('GET', path, { cookie: worker })).status, 403, path);
  assert.equal((await call('POST', '/import', { cookie: worker, body: {} })).status, 403);
  await call('PUT', `/products/${made.id}`, { cookie: worker, body: { ...body, price: 1, cost: 1 } });
  const kept = (await call('GET', `/products/${made.id}`, { cookie: owner })).data;
  assert.deepEqual([kept.price, kept.cost], [500, 300]);
  assert.equal((await call('GET', '/reports', { cookie: owner })).data.totals.profit, 200);
});

test('photos are checked, limited, and only shown to signed-in people', async () => {
  const send = (bytes, type) => fetch(`${base}/products/${productId}/photos`, { method: 'POST', headers: { cookie: worker, 'content-type': type }, body: bytes });
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(50)]);
  assert.equal((await send(Buffer.from('<svg onload=alert(1)>'), 'image/jpeg')).status, 400);
  const res = await send(jpeg, 'image/jpeg');
  assert.equal(res.status, 201);
  const [photo] = (await res.json()).photos;
  const shown = await fetch(`${base}/photos/${photo}`, { headers: { cookie: worker } });
  assert.equal(shown.headers.get('content-type'), 'image/jpeg');
  assert.equal(shown.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(Buffer.from(await shown.arrayBuffer()), jpeg);
  assert.equal((await fetch(`${base}/photos/${photo}`)).status, 401);
  for (let i = 0; i < 3; i++) await send(jpeg, 'image/jpeg');
  assert.equal((await send(jpeg, 'image/jpeg')).status, 400);
  assert.equal((await call('DELETE', `/photos/${photo}`, { cookie: worker })).data.photos.length, 3);
});

test('any employee can add a car with a photo, which only signed-in people see', async () => {
  const { status, data: car } = await call('POST', '/cars', { cookie: worker, body: { brand: 'Lexus', model: 'LX 570' } });
  assert.equal(status, 201);
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(50)]);
  const saved = await fetch(`${base}/cars/${car.id}/photo`, { method: 'PUT', headers: { cookie: worker, 'content-type': 'image/jpeg' }, body: jpeg });
  assert.ok((await saved.json()).photo);
  const shown = await fetch(`${base}/cars/${car.id}/photo`, { headers: { cookie: worker } });
  assert.deepEqual(Buffer.from(await shown.arrayBuffer()), jpeg);
  assert.equal((await fetch(`${base}/cars/${car.id}/photo`)).status, 401);
  assert.equal((await call('GET', '/cars')).status, 401);
  assert.equal((await call('DELETE', `/cars/${car.id}`, { cookie: worker })).status, 200);
});

test('any employee can add a brand with its logo, which only signed-in people see', async () => {
  const { status, data: brand } = await call('POST', '/added-brands', { cookie: worker, body: { name: 'Zimmer', nameAr: 'زيمر' } });
  assert.equal(status, 201);
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(50)]);
  const saved = await fetch(`${base}/added-brands/${brand.id}/logo`, { method: 'PUT', headers: { cookie: worker, 'content-type': 'image/png' }, body: png });
  assert.ok((await saved.json()).logo);
  const shown = await fetch(`${base}/added-brands/${brand.id}/logo`, { headers: { cookie: worker } });
  assert.equal(shown.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await shown.arrayBuffer()), png);
  assert.equal((await fetch(`${base}/added-brands/${brand.id}/logo`)).status, 401);
  assert.equal((await call('GET', '/session', { cookie: worker })).data.brands[0].name, 'Zimmer');
  assert.deepEqual((await call('GET', '/session')).data.brands, []);
  assert.equal((await call('DELETE', `/added-brands/${brand.id}`, { cookie: worker })).status, 200);
});

test('the owner chooses the currency everyone sees', async () => {
  assert.equal((await call('PUT', '/settings', { cookie: worker, body: { currency: 'IQD' } })).status, 403);
  assert.equal((await call('PUT', '/settings', { cookie: owner, body: { currency: 'Gold' } })).status, 400);
  await call('PUT', '/settings', { cookie: owner, body: { currency: 'IQD' } });
  assert.equal((await call('GET', '/session', { cookie: worker })).data.currency, 'IQD');
});

test('the owner can download a working copy of the stock', async () => {
  const res = await fetch(`${base}/backup`, { headers: { cookie: owner } });
  assert.match(res.headers.get('content-disposition'), /attachment; filename="?stock-.*\.db"?$/);
  assert.equal(Buffer.from(await res.arrayBuffer()).subarray(0, 15).toString(), 'SQLite format 3');
});

test('mistakes get a clear status and message', async () => {
  assert.equal((await call('GET', '/products/9999', { cookie: worker })).status, 404);
  assert.equal((await call('GET', '/nothing', { cookie: worker })).status, 404);
  const dup = await call('POST', '/sections', { cookie: owner, body: { name: 'Section A' } });
  assert.equal(dup.status, 409);
  assert.match(dup.data.error, /already exists/);
  assert.equal(dup.data.code, 'sectionExists');
  const bad = await fetch(`${base}/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{' });
  assert.equal(bad.status, 400);
});

test('switching an employee off signs them out at once', async () => {
  await call('PUT', `/employees/${workerId}`, { cookie: owner, body: { active: false } });
  assert.equal((await call('GET', '/products', { cookie: worker })).status, 401);
  assert.equal((await call('POST', '/login', { body: { name: 'Ali', password: 'test-pass-2' } })).status, 401);
});

test('the owner cannot switch themselves off', async () => {
  const me = (await call('GET', '/session', { cookie: owner })).data.employee.id;
  assert.equal((await call('PUT', `/employees/${me}`, { cookie: owner, body: { active: false } })).status, 400);
});

test('repeated wrong passwords are slowed down', async () => {
  let last;
  for (let i = 0; i < 11; i++) last = await call('POST', '/login', { body: { name: 'Ghost', password: 'wrong-pass' } });
  assert.equal(last.status, 429);
});

test('signing out ends the session', async () => {
  await call('POST', '/logout', { cookie: owner });
  assert.equal((await call('GET', '/products', { cookie: owner })).status, 401);
});
