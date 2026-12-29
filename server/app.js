import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import * as auth from './auth.js';
import * as inventory from './inventory.js';
import { Problem } from './problem.js';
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

export function createApp(db) {
  const app = express();
  const api = express.Router();
  const failures = new Map();
  app.disable('x-powered-by');
  app.use('/api', express.json({ limit: '20kb' }), (req, res, next) => {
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
    res.json({ employee: auth.sessionEmployee(db, readToken(req)), needsSetup: auth.needsSetup(db) });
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
    const { q, sectionId, brand, stock, limit, offset } = req.query;
    res.json(findProducts(db, {
      q: typeof q === 'string' ? q : '',
      sectionId: whole(sectionId),
      brand: typeof brand === 'string' ? brand : undefined,
      stock: typeof stock === 'string' ? stock : undefined,
      limit: whole(limit, 20, 100),
      offset: whole(offset, 0),
    }));
  });
  api.post('/products', (req, res) => res.status(201).json(inventory.createProduct(db, req.body)));
  api.get('/products/:id', (req, res) => res.json(inventory.getProduct(db, whole(req.params.id, 0))));
  api.put('/products/:id', (req, res) => res.json(inventory.updateProduct(db, whole(req.params.id, 0), req.body)));
  api.post('/products/:id/stock', (req, res) => {
    res.json(inventory.moveStock(db, { ...req.body, productId: whole(req.params.id, 0), employeeId: req.employee.id }));
  });
  api.get('/sections', (_req, res) => res.json(inventory.listSections(db)));
  api.get('/movements', (req, res) => {
    const { productId, before, limit } = req.query;
    res.json(inventory.listMovements(db, { productId: whole(productId), before: whole(before), limit: whole(limit, 50, 100) }));
  });
  api.get('/brands', (_req, res) => res.json(inventory.listBrands(db)));
  api.get('/summary', (_req, res) => res.json(inventory.summary(db)));

  // Owner only

  const ownerOnly = (req, _res, next) => {
    if (req.employee.role !== 'owner') throw new Problem(403, 'ownerOnly');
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
