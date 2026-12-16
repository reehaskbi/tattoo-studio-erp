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
- **Themes:** *Studio Light* (above) and *Ember Dark*: warm black with a brown glow at the top, `#1C1715` cards, ember orange `#FF6B1A` for primary actions and the chart, and Plus Jakarta Sans for all text. Switch with the sun/moon button in the header or Settings → Appearance (Light, Dark or Match device). The choice is saved per device. Dark values are the `[data-theme="dark"]` block in `styles.css`.
- **Layout:** a two-row header on phones (brand + full-width search that is never cut off), bottom bar with a More drawer; fixed sidebar from 900px.

## Modules (7)

Phones (under 768px): bottom bar with Home, Clients, Works and **Accounts** (a slide-up sheet with Expenses, Reports and Accessories); Settings is the gear at the top right, which opens a 3 × 2 panel sliding down from the header. Tablets (768–899px): Home, Clients, Works, Expenses and **More**. Desktop: fixed sidebar with all seven, Studio Profile below.

- **Home:** `+ Add Client` and `+ Add Work`; four KPIs: billed & collected this month, receivable balance (opens the pending list in Reports), upcoming bookings (7 days), net profit after expenses; Sales Revenue vs. Target chart (Yearly / Monthly / Weekly / Daily); bookings in calendar view (green free / red booked / orange estimate, diagonal split) or list view.
- **Clients:** total + search, Latest 10 / All, compact rows (initials, name, mobile, location, projects) with view / edit / delete. The form is a 2-column grid of 6 fields (first / last name, mobile / WhatsApp number with "Same as Mobile", location / age). WhatsApp chats and PDFs go to the WhatsApp number. It blocks a mobile number that is already registered, showing that client's name and location.
- **Works:** works-done counter; Latest 10 / All Works / Balance Due; status and category filters (custom categories included). Cards show the final photo (or the reference), status, `Rescheduled Nx`, `Due: ₹X (date)`, the amount, **Preview & Share PDF**, **Reschedule** (scheduled works), edit and delete.
  The form is a 3-stage stepper and the work is saved under the active stage. Earlier stages fold into a summary; later stages are hidden.
  1. **Enquiry / Estimate:** registered client, category (+ add custom), description & placement, reference image, estimated needles & colours, estimated hours, estimated charge.
  2. **Scheduled:** start / end date, total days, slot start / end time, optional advances (amount, UPI / CASH / Account Transfer, date). **Reschedule** is a separate action: new date / time and an optional reason. It increments the counter and keeps the old dates in a history.
  3. **Completed:** final photo (square crop), actual time, needles & colours used (pre-filled from the estimate), service charge, discount, advance paid (shown only if one was taken), split payments (`+ Add Payment`, each with amount, mode and date), live balance due, and a promised date while a balance remains. There is also an aftercare / session note.
- **Accessories:** Needles and Colours tabs (2-column cards on phones, a table on desktop), low-stock badges, Update Stock. Needle codes are built from the configuration / gauge / count masters. The colour form syncs name and colour both ways: typing "Deep Red", "Sky Blue" or "Triple Black" sets the picker, and picking a colour suggests the closest name (`js/colors.js`).
- **Expenses:** month navigator; totals for the month, electricity, rent and stock purchases. The form changes with the category:
  - Electricity: billing period and consumer no.
  - Studio Rent: rent month and UPI / CASH / Account Transfer.
  - Consumables & Stock: Needle / Colour / General. A needle or colour can be picked or created inline, and its quantity is **added to Accessories stock** when the expense is saved. Editing or deleting the expense moves the stock back.
  - Maintenance, Other and custom categories: note and `+ Add Custom Field` key/value pairs.
  The ledger has category filters and a short detail line for each expense.
- **Reports:** Today / This Week / This Month / This Year / Custom Range; total billed, total collected, UPI, CASH and Account Transfer totals, advances, total receivable; pending balances ledger (promised date, overdue flag, WhatsApp reminder, Record payment); transaction log (date, client, work, Advance / Final, mode, amount).
- **Settings:** business rules, **Custom masters** (needle configurations, gauges, counts, tattoo categories, expense categories; the three expense categories with their own forms are locked), appearance, app lock, backup, demo data. **Studio Profile** holds the logo, address, contact, UPI and the text printed on PDFs.

## Behaviour notes

- **Money:** each work keeps a list of payments, each marked `advance` or `payment`. Billed = service charge − discount of works completed in the period, dated on the work's end date. Collected = all payments by their date, advances included. Balance due = billed − advance − split payments. Net profit = collected − expenses in the month.
- **PDFs** (A4, drawn on canvas by `js/docs.js` and packed by `js/pdf.js`, no libraries, offline):
  - **Estimate** `EST-0001` shows the quote.
  - **Booking** `BKG-0001` shows the slot, est. duration and est. charge. It becomes an **Advance Receipt** with an itemised advance section only when an advance was collected.
  - **Invoice** `INV-0001` shows a PAID IN FULL / BALANCE DUE stamp, actual time and equipment used. Discount and advance rows appear only when non-zero, then each split payment, a UPI / CASH split summary, the balance and its promised date, the aftercare guide and a signatory line.
  The work's stage picks which document opens.
- **Sending:** *Send PDF on WhatsApp* uses the share sheet with the file on phones (`navigator.share({ files })`). On computers it downloads the PDF and opens `wa.me` with the message.
- **Stock:** completing a work takes one of each needle used from stock (reversed if the stage goes back or the work is deleted). Stock purchases in Expenses add to it.
- **Upgrading:** older works are converted when the app opens. Payments before the session date become advances, refund corrections are merged into one final payment, the old charge becomes the estimated charge, and the tagged needles / colours become the estimated materials. "Consumables / Maintenance" expenses become "Consumables & Stock → General Consumable". Totals are unchanged.

## Data, backup & restore

- Data lives in this browser's storage on this device. Clearing the site's data or uninstalling deletes it, so **back up regularly** (Settings & backup).
- **Backup** makes a `.tsbak` file with every record, image and setting (never the PIN). On Android it opens the share sheet.
- **Restore** checks the whole file first, then **replaces** all data on the device. Backups from older versions still restore and are migrated on load.
- Format: JSON Lines. Line 1 is a header (`app`, `format`, `createdAt`, `counts`), and each later line is `{"s": "<store>", "v": {record}}`. Format 3 adds the `expenses` store; format 4 adds advance / split payments, master lists and expense details.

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
  js/docs.js            estimate / booking / invoice PDF pages
  js/colors.js          colour name ↔ hex for the Add Colour form
  js/pages/*.js         dashboard, clients, works, accessories, expenses, reports, settings, studio
serve.js                local static server
tools/make-icons.js     regenerates the PNG app icons
```
