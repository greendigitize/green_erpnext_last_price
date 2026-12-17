# Green ERPNext Last Price

**Customer-wise last selling price and supplier-wise last purchase price — for ERPNext v15 & v16.**

ERPNext keeps one global *Last Purchase Rate* per item and has no *Last Selling Rate* at all. Green ERPNext Last Price remembers what **each customer paid** and what **each supplier charged**, per item and per UOM, without touching the native layout or flow.

## Features

- **Customer-wise last selling price** — selecting an Item in a sales document silently loads the rate from the last submitted Sales Invoice to **the same customer**, in **the same UOM**
- **Supplier-wise last purchase price** — the same for purchase documents, from the last submitted Purchase Invoice, Purchase Receipt or Purchase Order of **the same supplier**
- **UOM-wise pricing** — `Kg`, `4Kg`, `13Kg` etc. each keep their own last price; no guessed conversions
- **Rate stays put** — changing Qty or a native price list refresh no longer resets the loaded rate
- **Party change aware** — changing the Customer/Supplier reloads every row with that party's own prices
- **Price change alert** — when the user edits a rate manually, a notification shows the previous price, date and invoice
- **⇅ Price History popup** in the Rate column (and a *Price History* button next to *Add Row*):
  - last 10 invoices of the item for this customer / supplier
  - last 10 invoices of the item for all customers / suppliers
  - Last Purchase Rate, Valuation Rate and current rate side by side
  - one-click **Use** button to apply any previous rate
- **Permanent UOM column** in Sales Invoice and Purchase Invoice item tables (native Property Setter, survives hard refresh)
- **Respects native pricing** — rows with an applied Pricing Rule are never overridden; first-time items keep the native Price List rate
- **Multi-currency aware** — previous rates are shown in the current document currency

**Selling:** Quotation, Sales Order, Delivery Note, Sales Invoice
**Buying:** Supplier Quotation, Purchase Order, Purchase Receipt, Purchase Invoice

## Benefits

- Every customer gets their own agreed price, every time
- Every supplier's last price is visible before you buy
- Faster invoicing — no need to open reports to check old rates
- Avoid selling below purchase/valuation cost
- Zero custom fields — fully native data, safe with HRMS and other apps

## Installation

```bash
cd ~/frappe-bench
bench get-app https://github.com/greendigitize/green_erpnext_last_price.git
bench --site your-site install-app green_erpnext_last_price
bench build --app green_erpnext_last_price
bench restart
```

## Contact

**Green Digitize** — HAFIZ SAQIB
📧 greendigitize@gmail.com

---

Made with 💝 from Pakistan
