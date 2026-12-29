# Hamid Service

Car window stock for the shop: find any window as you type, see every section that holds it, and sell or move pieces with a permanent history.

## Start it

1. Install [Node.js](https://nodejs.org) 24 or newer on the shop computer.
2. Double-click `start.bat`. The first start takes a minute to set up, then opens `http://localhost:4300`.
3. Create the owner account. This only works on the shop computer itself.
4. As the owner, add your sections and employees.

Leave the window open while the shop is working. Other computers and phones on the same network open the "Other devices" address it prints. If Windows asks about network access, allow it for **private networks only**. Traffic is not encrypted, so use a trusted, password-protected Wi-Fi and do not open the port to the internet.

## What it does

| Page | Use it to |
|---|---|
| Inventory | Find, add, sell, move and photograph windows. One window can cover several years (2018-2024) and several cars |
| Cars | See every car brand with its logo and add your own, and keep the list of cars to pick from when adding a window. Car photos are optional |
| Customers | See what each customer bought and still owes, and record payments |
| Reservations | Hold pieces for a customer, so nobody else can sell them |
| Orders | See what to reorder, order it from a supplier, and receive it into a section |
| History | See every movement, and take back a sold window |
| Reports (owner) | Sales and profit by day, month and employee, best sellers and stock that does not move |
| Settings (owner) | Choose the currency, set up backups, and import a stock list from Excel or CSV |

Only the owner sees cost and profit, and only the owner can change prices and costs on a window. Employees can change the price of a single sale.

## Arabic and English

The language button switches between them (in the side menu, or at the top on phones), and each device remembers its own choice. Search works in both: `تويوتا كامري 2020 خلفي` finds a window saved as Toyota Camry 2020 rear. Car brands are listed in `locales/brands.js` and Arabic model names in `server/arabic-names.js`; after changing either, raise `VERSION` in `server/db.js`.

## Brands and low stock

More than 130 brands come with their logo. If one is missing, press **Add brand** on the Cars page or while adding a window, and give it a name and a logo (JPEG, PNG, WebP or SVG). It appears on every device and is kept in the stock file, so backups include it. A few brands, such as GAC and Hino, are listed without a logo; press them on the Cars page to add it.

To build a brand in, put its logo in `web/public/brands` as a `.webp` and add it to the list with logos in `locales/brands.js`. Logos are trademarks of their owners, see `web/public/brands/LICENSES.txt`.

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

The system saves a copy every day while it is running, in `data/backups`. It keeps the last 30 days, and one copy a month for a year.

Those copies are on the same computer. In **Settings**, also enter a folder on a USB drive or in OneDrive or Google Drive, so the stock survives if the computer breaks. **Back up now** and **Download a copy** are there too. Nothing is uploaded to GitHub.

To go back to a copy:

1. Close the system.
2. In the `data` folder, move `stock.db` somewhere else, with `stock.db-wal` and `stock.db-shm` if they are there.
3. Copy the backup you want into `data` and rename it to `stock.db`.
4. Start the system.

## Update it

After getting new code, close the system, run `npm install`, then start it again. Your stock is kept, and a copy from before the update is saved in `data/backups`.

## For developers

| Command | What it does |
|---|---|
| `npm run demo` | Runs with example stock kept only in memory, on port 4001 (run `npm run build` first) |
| `npm test` | Runs the tests |
| `npm run test:speed` | Times searches against 20,000 products |
| `npm run dev` | Live-reloading website, alongside `npm start` |

`PORT` and `HAMID_DB` change the port and the stock file. The designs are in [docs/superpowers/specs](docs/superpowers/specs).
