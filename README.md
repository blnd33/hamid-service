# Hamid Service

Car window stock for the shop: find any window as you type, see every section that holds it, and sell or move pieces with a permanent history.

## Start it

1. Install [Node.js](https://nodejs.org) 24 or newer on the shop computer.
2. Double-click `start.bat`. The first start takes a minute to set up, then opens `http://localhost:4300`.
3. Create the owner account. This only works on the shop computer itself.
4. As the owner, add your sections and employees.

Leave the window open while the shop is working. Other computers and phones on the same network open the "Other devices" address it prints. If Windows asks about network access, allow it for **private networks only**. Traffic is not encrypted, so use a trusted, password-protected Wi-Fi and do not open the port to the internet.

## Arabic and English

The button at the top switches language, and each device remembers its own choice. Search works in both: `تويوتا كامري 2020 خلفي` finds a window saved as Toyota Camry 2020 rear. Car brands are listed in `locales/brands.js` and Arabic model names in `server/arabic-names.js`; add any that are missing, then raise `SEARCH_VERSION` in `server/db.js`.

## Brands and low stock

Known brands show their logo; the rest show their first letters. To add a logo, put a square `.webp` in `web/public/brands` and move the brand to the list with logos in `locales/brands.js`. Logos are trademarks of their owners, see `web/public/brands/LICENSES.txt`.

A window counts as running low at 2 pieces or fewer. Change `LOW_STOCK` in `server/search.js` for a different number.

## Install it as an app

Press **Install app** (تثبيت التطبيق).

| Device | What happens |
|---|---|
| The shop computer (Chrome or Edge) | Installs as a full app |
| iPhone and iPad | Share, then Add to Home Screen: opens full screen with the logo |
| Android and other computers | A shortcut with the site, because browsers only install full apps from a secure `https` address |

The app always needs the shop computer to be on. Stock is never stored on the device, so nobody can sell from an old count.

## Back it up

All stock is in one file: `data/stock.db`. Close the system, copy that file somewhere safe, then start it again. It is never uploaded to GitHub.

## Update it

After getting new code, close the system, run `npm install`, then start it again. Your stock is kept.

## For developers

| Command | What it does |
|---|---|
| `npm run demo` | Runs with example stock kept only in memory, on port 4001 (run `npm run build` first) |
| `npm test` | Runs the tests |
| `npm run test:speed` | Times searches against 20,000 products |
| `npm run dev` | Live-reloading website, alongside `npm start` |

`PORT` and `HAMID_DB` change the port and the stock file. The design is in [docs/superpowers/specs](docs/superpowers/specs/2026-12-29-window-inventory-design.md).
