# Shop features: design

**Goal:** run the shop's money, customers, orders and safety from the same system that holds the stock.

## Decisions

| Feature | How it works |
|---|---|
| Backups | A checked copy every day into `data/backups`, 30 days plus one per month for a year. The owner can add a second folder (USB, OneDrive) and download a copy. The stock file is also copied before any upgrade that changes its tables. |
| Year ranges and more cars | A window has a first and last year, plus up to 20 more cars it fits. Two windows for the same car, years and details are refused. Each car is indexed on its own, so a search never mixes the years of one car with the name of another. |
| Glass types | Front, rear, door, quarter, sunroof. Door and quarter glass also need a corner of the car. |
| Details and photos | Tint, and any of: rain sensor, camera, heating, antenna, soundproof. Up to 4 photos, shrunk on the device, kept inside the stock file so backups include them. |
| Prices | Cost and selling price on the window, set by the owner. The seller can change the price on each sale. Cost and profit are never sent to an employee's device. |
| Sales | Price, cost, customer and employee are written into the permanent movement, so later price changes never alter old sales. |
| Unpaid balances | Only a sale with a customer can be left unpaid. Balance = sales - returns - payments, always calculated, never stored. |
| Returns | Always against the original sale, never more than was sold. The sale's price and cost are reversed on the day of the return. |
| Reservations | Belong to a customer, optionally until a date. Other sales cannot use reserved pieces. Selling to the reservation uses it up. |
| Suppliers and orders | The owner orders; anyone can receive into a section. Receiving updates the window's cost. The reorder list is windows that are low even counting what is on the way. |
| Reports | Owner only: pieces, sales, profit by day, month and employee, best sellers, and stock not sold for 90 days. |
| Excel import | The device reads `.xlsx` or `.csv`; the server checks every row first and shows the result before saving. Windows already in the system are skipped, so importing a file twice is harmless. |

Amounts are whole hundredths of the shop's currency. The owner picks the currency label in Settings.

## Not included

Several currencies at once, printed invoices, barcode labels, supplier debts, and use over the internet.
