import { existsSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { CURRENCIES } from '../locales/index.js';
import * as auth from './auth.js';
import { createBackups } from './backup.js';
import * as brands from './brands.js';
import * as cars from './cars.js';
import * as shop from './customers.js';
import { getSetting, setSetting } from './db.js';
import { importRows } from './import.js';
import * as inventory from './inventory.js';
import * as orders from './orders.js';
import { addPhoto, getPhoto, removePhoto } from './photos.js';
import { Problem } from './problem.js';
import { report } from './reports.js';
import { findProducts } from './search.js';

const dist = fileURLToPath(new URL('../dist', import.meta.url));
const COOKIE = 'hamid_session';
const MAX_FAILURES = 10;
const FAILURE_WINDOW_MS = 5 * 60 * 1000;

const whole = (value, fallback, max = Number.MAX_SAFE_INTEGER) => {
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 ? Math.min(n, max) : fallback;
};
const readToken = (req) => req.headers.cookie?.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([0-9a-f]+)`))?.[1];
const isThisComputer = (req) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);

export function createApp(db, { backups = createBackups(db, null) } = {}) {
  const app = express();
  const api = express.Router();
  const failures = new Map();
  app.disable('x-powered-by');
  // Only the import may send a lot at once.
  app.use('/api/import', express.json({ limit: '5mb' }));
  app.use('/api', express.json({ limit: '100kb' }), (req, res, next) => {
    req.body ??= {};
    res.set('cache-control', 'no-store');
    next();
  }, api);

  function signIn(res, employeeId) {
    const { token, maxAge } = auth.startSession(db, employeeId);
    res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'strict', maxAge });
  }

  // Open to everyone

  api.get('/session', (req, res) => {
    const employee = auth.sessionEmployee(db, readToken(req));
    res.json({ employee, brands: employee ? brands.listAdded(db) : [], needsSetup: auth.needsSetup(db), currency: getSetting(db, 'currency') });
  });

  api.post('/setup', async (req, res) => {
    if (!isThisComputer(req)) throw new Problem(403, 'setupHere');
    if (!auth.needsSetup(db)) throw new Problem(403, 'ownerExists');
    const owner = await auth.createEmployee(db, req.body, 'owner');
    signIn(res, owner.id);
    res.status(201).json(owner);
  });

  api.post('/login', async (req, res) => {
    const key = `${req.socket.remoteAddress} ${String(req.body.name).trim().toLowerCase().slice(0, 60)}`;
    const now = Date.now();
    for (const [k, f] of failures) if (f.until < now) failures.delete(k);
    const record = failures.get(key) ?? { count: 0, until: now + FAILURE_WINDOW_MS };
    if (record.count >= MAX_FAILURES) throw new Problem(429, 'tooManyTries');
    // Counted before checking, so many simultaneous guesses cannot slip through.
    record.count++;
    failures.set(key, record);
    const id = await auth.checkPassword(db, req.body);
    failures.delete(key);
    signIn(res, id);
    res.json(auth.listEmployees(db).find((e) => e.id === id));
  });

  api.post('/logout', (req, res) => {
    const token = readToken(req);
    if (token) auth.endSession(db, token);
    res.clearCookie(COOKIE, { httpOnly: true, sameSite: 'strict' });
    res.json({});
  });

  // Signed-in employees

  api.use((req, _res, next) => {
    req.employee = auth.sessionEmployee(db, readToken(req));
    if (!req.employee) throw new Problem(401, 'signIn');
    next();
  });

  api.get('/products', (req, res) => {
    const { q, sectionId, brand, stock, position, limit, offset } = req.query;
    res.json(findProducts(db, {
      q: typeof q === 'string' ? q : '',
      sectionId: whole(sectionId),
      brand: typeof brand === 'string' ? brand : undefined,
      stock: typeof stock === 'string' ? stock : undefined,
      position: typeof position === 'string' ? position : undefined,
      limit: whole(limit, 20, 100),
      offset: whole(offset, 0),
    }));
  });
  const isOwner = (req) => req.employee.role === 'owner';
  const id = (req) => whole(req.params.id, 0);
  const product = (req, productId = id(req)) => inventory.getProduct(db, productId, { withCost: isOwner(req) });
  api.post('/products', (req, res) => {
    const made = inventory.createProduct(db, req.body, { prices: isOwner(req) });
    res.status(201).json(product(req, made.id));
  });
  api.get('/products/:id', (req, res) => res.json(product(req)));
  api.put('/products/:id', (req, res) => {
    inventory.updateProduct(db, id(req), req.body, { prices: isOwner(req) });
    res.json(product(req));
  });
  api.post('/products/:id/stock', (req, res) => {
    inventory.moveStock(db, { ...req.body, productId: id(req), employeeId: req.employee.id });
    res.json(product(req));
  });
  api.post('/products/:id/photos', express.raw({ type: () => true, limit: '4mb' }), (req, res) => {
    addPhoto(db, id(req), req.body);
    res.status(201).json(product(req));
  });
  // A photo never changes under its address, so each device may keep it.
  const sendPhoto = (res, { type, data }) =>
    res.set({ 'content-type': type, 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' }).end(data);
  api.get('/photos/:id', (req, res) => sendPhoto(res, getPhoto(db, id(req))));
  api.delete('/photos/:id', (req, res) => res.json(product(req, removePhoto(db, id(req)))));

  api.get('/cars', (_req, res) => res.json(cars.listCars(db)));
  api.post('/cars', (req, res) => res.status(201).json(cars.addCar(db, req.body)));
  api.put('/cars/:id', (req, res) => res.json(cars.renameCar(db, id(req), req.body)));
  api.delete('/cars/:id', (req, res) => {
    cars.removeCar(db, id(req));
    res.json({});
  });
  // Asked for as /cars/3/photo?n=<number>, so a new photo has a new address.
  api.get('/cars/:id/photo', (req, res) => sendPhoto(res, cars.getCarPhoto(db, id(req))));
  api.put('/cars/:id/photo', express.raw({ type: () => true, limit: '4mb' }), (req, res) => res.json(cars.setCarPhoto(db, id(req), req.body)));
  api.delete('/cars/:id/photo', (req, res) => res.json(cars.setCarPhoto(db, id(req), null)));

  api.get('/added-brands', (_req, res) => res.json(brands.listAdded(db)));
  api.post('/added-brands', (req, res) => res.status(201).json(brands.addBrand(db, req.body)));
  api.put('/added-brands/:id', (req, res) => res.json(brands.changeBrand(db, id(req), req.body)));
  api.delete('/added-brands/:id', (req, res) => {
    brands.removeBrand(db, id(req));
    res.json({});
  });
  api.get('/added-brands/:id/logo', (req, res) => sendPhoto(res, brands.getBrandLogo(db, id(req))));
  api.put('/added-brands/:id/logo', express.raw({ type: () => true, limit: '4mb' }), (req, res) => res.json(brands.setBrandLogo(db, id(req), req.body)));

  api.get('/sections', (_req, res) => res.json(inventory.listSections(db)));
  api.get('/movements', (req, res) => {
    const { productId, before, limit } = req.query;
    res.json(inventory.listMovements(db, { productId: whole(productId), before: whole(before), limit: whole(limit, 50, 100) }));
  });
  api.get('/brands', (_req, res) => res.json(inventory.listBrands(db)));
  api.get('/summary', (_req, res) => res.json(inventory.summary(db)));

  const by = (req) => ({ ...req.body, employeeId: req.employee.id });
  api.get('/customers', (req, res) => {
    const { q, owing } = req.query;
    res.json(shop.listCustomers(db, { q: typeof q === 'string' ? q : '', owing: owing === '1' }));
  });
  api.post('/customers', (req, res) => res.status(201).json((req.body.reuse ? shop.customerNamed : shop.createCustomer)(db, req.body)));
  api.get('/customers/:id', (req, res) => res.json(shop.customerPage(db, id(req))));
  api.put('/customers/:id', (req, res) => res.json(shop.updateCustomer(db, id(req), req.body)));
  api.post('/customers/:id/payments', (req, res) => res.json(shop.addPayment(db, { ...by(req), customerId: id(req) })));

  api.get('/reservations', (req, res) => res.json(shop.listReservations(db, { productId: whole(req.query.productId) })));
  api.post('/reservations', (req, res) => res.status(201).json(shop.reserve(db, by(req))));
  api.delete('/reservations/:id', (req, res) => {
    shop.cancelReservation(db, id(req));
    res.json({});
  });

  api.get('/orders', (req, res) => res.json(orders.listOrders(db, { withCost: isOwner(req) })));
  api.get('/reorder', (_req, res) => res.json(orders.reorderList(db)));
  api.get('/suppliers', (_req, res) => res.json(orders.listSuppliers(db)));
  api.post('/orders/:id/receive', (req, res) => {
    orders.receive(db, { ...by(req), orderId: id(req) });
    res.json({});
  });

  // Owner only

  const ownerOnly = (req, _res, next) => {
    if (!isOwner(req)) throw new Problem(403, 'ownerOnly');
    next();
  };
  api.post('/sections', ownerOnly, (req, res) => res.status(201).json(inventory.createSection(db, req.body)));
  api.put('/sections/:id', ownerOnly, (req, res) => res.json(inventory.renameSection(db, whole(req.params.id, 0), req.body)));
  api.get('/employees', ownerOnly, (_req, res) => res.json(auth.listEmployees(db)));
  api.post('/employees', ownerOnly, async (req, res) => res.status(201).json(await auth.createEmployee(db, req.body)));
  api.put('/employees/:id', ownerOnly, async (req, res) => {
    const id = whole(req.params.id, 0);
    if (id === req.employee.id && req.body.active === false) throw new Problem(400, 'ownAccount');
    res.json(await auth.updateEmployee(db, id, req.body));
  });

  api.post('/suppliers', ownerOnly, (req, res) => res.status(201).json(orders.saveSupplier(db, null, req.body)));
  api.put('/suppliers/:id', ownerOnly, (req, res) => res.json(orders.saveSupplier(db, id(req), req.body)));
  api.post('/orders', ownerOnly, (req, res) => res.status(201).json(orders.createOrder(db, by(req))));
  api.delete('/orders/:id', ownerOnly, (req, res) => {
    orders.cancelOrder(db, id(req));
    res.json({});
  });
  api.get('/reports', ownerOnly, (req, res) => res.json(report(db, req.query)));
  api.post('/import', ownerOnly, (req, res) => res.json(importRows(db, by(req))));

  api.put('/settings', ownerOnly, (req, res) => {
    const { currency } = req.body;
    if (currency !== '' && !CURRENCIES.includes(currency)) throw new Problem(400, 'currency');
    setSetting(db, 'currency', currency);
    res.json({});
  });
  api.get('/settings/backups', ownerOnly, (req, res) => res.json({ ...backups.status(), here: isThisComputer(req) }));
  api.post('/settings/backups', ownerOnly, async (req, res) => {
    if (req.body.second !== undefined) {
      // A folder path only makes sense to someone sitting at the shop computer.
      if (!isThisComputer(req)) throw new Problem(403, 'backupHere');
      backups.setFolder(req.body.second);
    }
    await backups.run();
    res.json({ ...backups.status(), here: isThisComputer(req) });
  });
  api.get('/backup', ownerOnly, async (_req, res) => {
    const { path, name } = await backups.download();
    res.download(path, name, () => rmSync(path, { force: true }));
  });

  api.use(() => {
    throw new Problem(404, 'notFound');
  });

  // Website

  if (existsSync(dist)) {
    app.use(express.static(dist));
    // A missing file must be a 404, never the page, or devices would store the page as that file.
    app.use(['/assets', '/icons', '/brands'], (_req, res) => res.sendStatus(404));
    app.get('/{*splat}', (_req, res) => res.sendFile('index.html', { root: dist }));
  }

  app.use((error, _req, res, _next) => {
    let problem = error;
    if (!(error instanceof Problem)) {
      const isRequestFault = error.status >= 400 && error.status < 500;
      if (!isRequestFault) console.error(error);
      problem = isRequestFault ? new Problem(error.status, 'unreadable') : new Problem(500, 'server');
    }
    res.status(problem.status).json({ error: problem.message, code: problem.code, values: problem.values });
  });
  return app;
}
