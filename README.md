# INKHOUSE: Tattoo Studio Management (Web app + PWA)

A fast, mobile-first workspace for a **solo tattoo artist / studio owner**: enquiry & estimate → appointment → session with actual time logged → WhatsApp invoice, with revenue syncing to the dashboard automatically.
All data is stored **on the device** (IndexedDB in the browser). Nothing is sent to a server.

No build step and no dependencies. The app is plain HTML/CSS/JavaScript in `www/`. The only network requests are for Google Fonts (Inter and Fraunces), which are cached for offline use.

## Run locally

```
node serve.js
```
Open http://localhost:5173. To explore, open **Settings & backup → Demo data → Load demo data**. Every sample record is tagged "Demo", and they can all be removed in one step.

## Live site

**https://erp.mhaanvia.tech** is served by **nginx on the Hostinger VPS** `srv2214622` (189.72.185.44), the same server as money.mhaanvia.tech.
- DNS: an `A` record `erp` → `189.72.185.44` in Hostinger.
- Files: `/var/www/inkhouse/releases/<time>`, with `/var/www/inkhouse/current` pointing at the live one (the 5 newest releases are kept).
- nginx site: `/etc/nginx/sites-available/inkhouse` (source: `deploy/nginx-inkhouse.conf`; certbot added the HTTPS lines on the server).
- HTTPS: a Let's Encrypt certificate from certbot that renews automatically.

To publish changes, bump `VERSION` in `www/sw.js` first so installed apps update, then run this in Git Bash in this folder (it uses your SSH key):

```
bash deploy/deploy.sh
```
To roll back, point `current` at an older release on the server: `ln -sfn /var/www/inkhouse/releases/<time> /var/www/inkhouse/current`.

The code is also kept on GitHub at [reehaskbi/tattoo-studio-erp](https://github.com/reehaskbi/tattoo-studio-erp) (public, code only, never studio data). Commit and push `main` as usual. The old `gh-pages` branch is no longer what serves the site.

## Design

- **Palette:** warm stone surface `#FAF8F5`, white cards, charcoal ink `#1C1917` for primary actions, terracotta/bronze `#B47B56` accents. All colours are CSS variables at the top of `www/css/styles.css`.
- **Typography:** Inter for the interface, Fraunces for headings, tabular numerals for money.
- **Layout:** bottom navigation and a two-row header (brand + full-width search) on phones; sidebar from 900px. Settings & backup sit behind the gear icon, outside the five main sections.

## Modules

- **Home:** `+ Add Client` and `+ Add Work`; KPIs for revenue this month vs. target, upcoming bookings (next 7 days) and net profit after expenses; Sales Revenue vs. Target chart (Yearly / Monthly / Weekly / Daily, year and month selectors); bookings in calendar view (rates in each day, green free / red booked / orange estimate, diagonal split for shared days; tap a day to see or add work) or list view.
- **Clients:** total + search, Latest 10 / All, compact rows with view / edit / delete. The add/edit modal (first, last and nick name, location, mobile, age) blocks a mobile number that is already registered and shows that client's name and location. A client with works cannot be deleted until the works are.
- **Works:** works-done counter, Latest 10 / All Works, status and category filters, compact cards with square thumbnail, amount, balance and a WhatsApp Estimate / Invoice button. The form: registered-client autocomplete (or register a new one inline), Estimate → Scheduled → Completed, category, description, start/end dates with total days, start time, estimated hours (planning) separate from actual time taken, needles and colours from Accessories, square-cropped image, charge / paid / balance, GPAY / EMI / CASH and a note.
- **Accessories:** Needles and Colours tabs with low-stock badges. Needles: 2-column cards on phones, a table on desktop, Update Stock popup, and an add form that builds the code from gauge + count + configuration (`08` + `03` + `RL` = `0803RL`). Colours: swatch, name, bottles in stock, colour picker with hex input.
- **Expenses:** month navigator, total expenses and electricity total, add/edit modal (Electricity Bill by default, Studio Rent, Consumables / Maintenance, Other), and a ledger with category icons.

## Behaviour notes

- **Revenue = money collected.** Each work keeps a payments ledger. When you change the Paid amount, the difference is recorded on that day (or, for a newly entered work that was completed in the past, on its end date). The chart, Revenue this month and Net Profit all read this ledger, so they update as soon as a work is saved.
- **Net profit** = revenue collected in the month − expenses dated in that month.
- **Invoices:** generating the invoice of a completed work gives it a number (INV-0001 …) once and stamps the time. Print uses the browser print dialog.
- **WhatsApp:** estimates and invoices open `wa.me` with the text ready (country code from Settings). Nothing is sent automatically.
- **Calendar:** each work blocks its estimated hours spread over its days (a whole working day when no estimate is set). A day is full at the "working hours per day" setting; less than that shows a diagonal split with green. Day rate on a free day comes from Settings.
- **Stock:** marking a work Completed takes one of each selected needle from stock; changing the status back, changing the needles or deleting the work returns it. Colours are tagged on works but not counted down.
- **Low stock:** a needle or colour is low at or below its own alert level, or the default from Settings.
- **Upgrading from the multi-artist version:** existing works become Estimate (Consultation, Design Pending, Cancelled), Scheduled (Scheduled, In Progress) or Completed; price → charge, duration → estimated hours, project name / placement are folded into the description, and payment history is kept. Artists, reports, stock movements and aftercare follow-ups are no longer shown but stay in the database and in backups.

## Data, backup & restore

- Data lives in this browser's storage on this device. Clearing the site's data or uninstalling deletes it, so **back up regularly** (Settings & backup).
- **Backup** makes a `.tsbak` file with every record, image and setting (never the PIN). On Android it opens the share sheet.
- **Restore** checks the whole file first, then **replaces** all data on the device. Backups from older versions still restore and are migrated on load.
- Format: JSON Lines. Line 1 is a header (`app`, `format`, `createdAt`, `counts`), and each later line is `{"s": "<store>", "v": {record}}`. Format 3 adds the `expenses` store.

## Android app later

`www/` is a ready web bundle for [Capacitor](https://capacitorjs.com):

```
npm init -y
npm i @capacitor/core @capacitor/cli @capacitor/android
npx cap init "INKHOUSE" com.yourstudio.inkhouse --web-dir www
npx cap add android
npx cap open android
```
For backups in the native app, replace the download/share code in `www/js/ui.js` (`downloadFile`) with `@capacitor/filesystem` + `@capacitor/share`.

## Project layout

```
www/
  index.html, manifest.webmanifest, sw.js, icons/
  css/styles.css        design tokens and all components
  js/app.js             shell: router, sidebar / bottom nav, search, notifications, PWA
  js/db.js              IndexedDB wrapper (v3 stores)
  js/store.js           data model: clients, works + payments ledger, needles & colours, expenses; migration
  js/ui.js              helpers: modals, pills, avatars, formatting, page header
  js/whatsapp.js        estimate & invoice modals and wa.me messages
  js/clientform.js      add/edit client modal with duplicate-mobile check
  js/cropper.js         square image crop with live preview
  js/chart.js           revenue bars + target line (canvas)
  js/demo.js, backup.js, lock.js, icons.js
  js/pages/*.js         dashboard, clients, works, accessories, expenses, settings
serve.js                local static server
tools/make-icons.js     regenerates the PNG app icons
```
