# Hamid Service

Car window stock for the shop: find any window as you type, see every section that holds it, and sell or move pieces with a permanent history.

## Start it

1. Install [Node.js](https://nodejs.org) 24 or newer on the shop computer.
2. Double-click `start.bat`. The first start takes a minute to set up, then opens `http://localhost:4000`.
3. Create the owner account. This only works on the shop computer itself.
4. As the owner, add your sections and employees.

Leave the window open while the shop is working. Other computers and phones on the same network open the "Other devices" address it prints. If Windows asks about network access, allow it for **private networks only**. Traffic is not encrypted, so use a trusted, password-protected Wi-Fi and do not open the port to the internet.

## Back it up

All stock is in one file: `data/stock.db`. Close the system, copy that file somewhere safe, then start it again. It is never uploaded to GitHub.

## Update it

After getting new code, run `npm install` and `npm run build`, then start it again.

## For developers

| Command | What it does |
|---|---|
| `npm run demo` | Runs with example stock kept only in memory, on port 4001 (run `npm run build` first) |
| `npm test` | Runs the tests |
| `npm run test:speed` | Times searches against 20,000 products |
| `npm run dev` | Live-reloading website, alongside `npm start` |

`PORT` and `HAMID_DB` change the port and the stock file. The design is in [docs/superpowers/specs](docs/superpowers/specs/2026-12-29-window-inventory-design.md).
