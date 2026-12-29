# Car window inventory: design

Approved 2026-12-29 (runs on one shop computer; other devices connect over the shop network).

**Why:** staff must find any car window, and every section it is stored in, within 2–3 seconds, and stock counts must stay correct per section.

## Goals

- One search bar on every page: brand, model, year, front/rear, product code, in any order, results while typing.
- A product exists once and may sit in any number of sections, each with its own quantity.
- Add, sell from a chosen section, and transfer between sections. Each action fully succeeds or changes nothing.
- Stock can never go below zero.
- Permanent movement history showing who did what and when.

**Not included:** prices, invoices, customers.

## Approaches

1. **One shop computer, SQLite (chosen):** works without internet, no hosting fee, one file to back up.
2. Online, MySQL: reachable anywhere and better for several branches, but stops when the internet does.

## Data

| Table | Purpose |
|---|---|
| `window_products` | Car and window information. Never holds a quantity or a section. |
| `inventory_locations` | One row per product and section, with that section's quantity (`CHECK quantity >= 0`). |
| `sections` | Storage sections. |
| `movements` | Append-only history. Triggers block edits and deletes. |
| `employees`, `sessions` | Sign-in. |
| `product_search` | Full-text index, kept in step by triggers. |

Total stock is always summed from `inventory_locations`; it is never stored.

## Calls made by the builder

- **Variant:** an optional field for windows that fit the same car but differ (for example "rain sensor"). Brand + model + year + position + variant must be unique, which blocks duplicate products.
- **Remove:** a fourth stock action for broken pieces or miscounts. It needs a reason. Without it a wrong count could only be fixed by a fake sale.
- **Roles:** everyone can search, add products and move stock. Only the owner manages sections and employees.
- **Repeat protection:** every stock action carries a request id, so a retry after a dropped connection is not counted twice.
- **First run:** the owner account can only be created from the shop computer itself.

## Added later on 2026-12-29: Arabic, English and installing

- **Languages:** all text lives in `locales/en.js` and `locales/ar.js`; a test keeps them in step. The server sends error codes and the website words them. Arabic lays out right to left and uses Western digits, to match product codes.
- **Arabic search:** brand and model names are indexed in Arabic too, with spelling differences ignored. Older stock files are re-indexed when opened; stock is untouched.
- **App:** a manifest, icons made from the front-glass logo, and a service worker that stores only the app itself, never stock.
- **Limit:** browsers require https for a full install except on the shop computer itself.
- **Port:** 4300, because 4000 was already used by another program on this computer.

## Added later on 2026-12-29: icons, alerts and brands

- **Icons:** one icon set (Lucide) rather than emoji, which look different on every device.
- **Alerts:** a message confirms every change, with a warning when a sale leaves 2 or fewer. The dashboard counts low and out-of-stock windows and links to them.
- **Brands:** 55 known brands with Arabic names, 49 with logos. A known brand is saved under its English name however it is typed, so one brand is never split in two.
- **Phones:** the menu is a tab bar at the bottom.
