# Window Inventory Implementation Plan

**Goal:** Fast window search and correct per-section stock, on one shop computer.

**Architecture:** An Express server owns a SQLite file and serves a built React site. Stock rules live in one module and are also enforced by database constraints.

**Tech Stack:** Node 24 (`node:sqlite`), Express 5, React 19, React Router, Vite.

**Spec:** `docs/superpowers/specs/2026-12-29-window-inventory-design.md`

## Review Focus

- Codes and models typed with or without hyphens (`CR-V`, `CRV`) find the same product.
- Punctuation or quote characters in the search never cause an error.
- Fractions, zero, negative or huge quantities are refused.
- Pressing a stock button twice, or retrying after a dropped connection, counts once.
- Transferring to the same section is refused.

## Tasks

- [x] **1. Database and stock rules:** `server/db.js` `openDb(path)`; `server/inventory.js` `createProduct`, `updateProduct`, `getProduct`, `createSection`, `renameSection`, `listSections`, `moveStock(db, {productId, action, quantity, fromSectionId, toSectionId, note, requestId, employeeId})`, `listMovements`, `summary`. Test: `test/inventory.test.js`.
- [x] **2. Search:** `server/search.js` `findProducts(db, {q, sectionId, limit, offset}) -> {items, total}`. Test: `test/search.test.js`.
- [x] **3. Sign-in and API:** `server/auth.js`, `server/app.js` `createApp(db)`. Test: `test/api.test.js`.
- [x] **4. Website:** `web/`: global search bar, dashboard, inventory, product, sections, history, employees.
- [x] **5. Speed:** `scripts/speed.js`: 20,000 products over HTTP; the slowest search must stay well under 2 seconds.
