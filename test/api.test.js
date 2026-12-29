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
