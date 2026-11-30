# INKHOUSE: Tattoo Studio Management (Web app + PWA)

One workspace for a single tattoo studio with several artists. It covers clients, appointments, tattoo projects, payments, artists, inventory and reports.
All data is stored **on the device** (IndexedDB in the browser). Nothing is sent to a server.

No build step and no dependencies. The app is plain HTML/CSS/JavaScript in `www/`. The only network requests are for Google Fonts (Inter and Fraunces), which are cached for offline use.

## Run locally

```
node serve.js
```
Open http://localhost:5173. To explore, go to **Settings → Demo data → Load demo data**. Every sample record is tagged "Demo", and they can all be removed in one step.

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

- **Palette:** Graphite `#17191D`, Charcoal `#292C31`, Warm Copper `#B7795D`, Ivory `#E9E3DA`, Muted Sage `#899A87`. All colours are CSS variables in `www/css/styles.css`, with a `[data-theme="dark"]` override.
- **Typography:** Inter for the interface, Fraunces for headings, and tabular numerals for money.
- **Light and dark themes:** use the top-bar switch or Settings → Appearance. It follows the system setting by default.
- **Layout:** the sidebar collapses to icons on desktop and becomes a drawer below 960px. Tables turn into stacked cards below 680px.
- **Keyboard:** Ctrl/⌘ K opens global search. Dialogs trap focus and close with Esc. The chart can be inspected with the arrow keys.

## Modules

- **Home dashboard:**
  - KPIs: revenue this month (compared with last month), upcoming bookings, pending deposits and active clients.
  - Sales Revenue vs. Target chart with Yearly, Monthly, Weekly and Daily views. Collected and outstanding amounts are stacked, and the target is drawn as a line.
  - Studio activity: today's appointments, consultations, payments collected, and artist availability and workload.
  - Upcoming appointments, each with edit/reschedule, WhatsApp reminder and cancel.
  - Booking calendar, in calendar and list views.
- **Clients:**
  - Overview: total, recently added, returning, and clients with a balance.
  - Directory showing the latest 10 or all clients, with search, filters and sorting.
  - Add/edit drawer that blocks duplicate mobile numbers and shows the existing client's name and location.
  - **Client profile** with overview and notes, projects, appointments, payments, images and aftercare.
- **Works (tattoo projects):**
  - Overview: works done, ongoing, completed and recent.
  - Table or gallery view, filtered by status, artist or category.
  - Project form covering:
    - client, category, project name, placement, size, artist and status;
    - date, time and duration;
    - tattoo image (drag and drop, crop, replace) plus reference/before/after photos;
    - equipment from inventory with quantities, and colours;
    - a payment ledger (deposit, part payment, final payment, refund, method, UPI reference) and a balance summary.
- **Accessories (inventory):**
  - Categories: Ink, Needles, Consumables, Equipment, Safety and Aftercare.
  - Each item has quantity, unit price, supplier, purchase date and minimum stock. Needle names are built from gauge, count and configuration (e.g. 0803RL).
  - Stock adjustment (purchase, remove, set count), purchase history, stock movements, low-stock alerts and inventory value.
- **Artists:** profile, specialty, commission %, weekly capacity, schedule, workload, revenue this month, commission and completed projects.
- **Reports:**
  - Revenue by day, month or year; revenue and commission per artist; booking conversion; client retention.
  - Sales by category, payments by method, inventory expenditure, most-used items and outstanding payments.
  - Excel export with Works, Payments, Outstanding, Clients, Inventory, Stock movements and Artists sheets.
- **Settings:** studio profile, administrator name, business rules (monthly target, daily rate, deposit %, default minimum stock), appearance, PIN lock, backup/restore and demo data.

## Behaviour notes

- **One record per project:**
  - An appointment *is* a Works record, so the client, schedule, equipment and payments stay connected and client details are never copied.
  - Status flow: Consultation → Design Pending → Scheduled → In Progress → Completed, or Cancelled.
- **Calendar colours:**
  - Scheduled, In Progress and Completed are **red** (booked). Consultation and Design Pending are **orange** (pending). Free days are **green**. Cancelled bookings are hidden.
  - Half-day slots appear as a diagonal split.
  - Each day's rate is the project price divided by its days, and free halves use the default daily rate.
- **Revenue:**
  - Revenue counts the price of Scheduled, In Progress and Completed projects, by session date.
  - Collected = payments minus refunds. Outstanding = price minus collected.
- **Deposits:** a booking is flagged "deposit pending" while the amount paid is below the deposit % (Settings) of its price.
- **Stock:**
  - Equipment quantities are deducted, through a recorded "Used on project" stock movement, when a project is marked **Completed**.
  - Changing the status back, editing quantities or deleting the project returns the stock.
  - Low stock means quantity is at or below the item's minimum.
- **Aftercare:** completing a project schedules two check-ins (day 3, and day 21). Due check-ins appear in notifications and on the client's Aftercare tab, with a WhatsApp shortcut.
- **WhatsApp:** booking confirmations, reminders, receipts and aftercare messages open `wa.me` with the text ready. Nothing is sent automatically.
- **Receipts:** numbered R-0001 and onwards. They list every payment, and Print / Save PDF uses the browser's print dialog. Receipts for demo records say they are not real transactions.
- **PIN lock:** a 4–6 digit PIN, stored as a salted hash and never included in backups. It keeps people out of the app but does not encrypt the data.
- **Upgrading from the first version:** needles and colours move into Inventory with the same ids. Old works become projects: Booked → Scheduled, Pending → Design Pending, and the paid amount becomes a payment entry. Old backup files still restore.

## Data, backup & restore

- Data lives in this browser's storage on this device. Clearing the site's data or uninstalling deletes it, so **back up regularly**.
- **Backup** (Settings) makes a `.tsbak` file with every record, image and setting. On Android it opens the share sheet.
- **Restore** checks the whole file first, then **replaces** all data on the device.
- Format: JSON Lines. Line 1 is a header (`app`, `format`, `createdAt`, `counts`), and each later line is `{"s": "<store>", "v": {record}}`. Format 2 adds artists, inventory, stockTx and followups.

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
  css/styles.css        design tokens (light/dark) and all components
  js/app.js             shell: router, sidebar, top bar (search, notifications, theme), PWA install
  js/db.js              IndexedDB wrapper (v2 stores)
  js/store.js           data model: clients, works, artists, inventory, stock movements, follow-ups
  js/ui.js              helpers: drawers/modals, pills, avatars, formatting, page header
  js/icons.js           line icons and the INKHOUSE mark
  js/booking.js         appointment drawer
  js/clientform.js      add/edit client drawer
  js/clientpicker.js    client auto-complete with inline "new client"
  js/messages.js        WhatsApp confirmation and reminder texts
  js/receipt.js         receipt print + WhatsApp
  js/demo.js            demonstration data
  js/backup.js, lock.js, chart.js, cropper.js, xlsx.js
  js/pages/*.js         dashboard, clients, works, accessories, artists, reports, settings
serve.js                local static server
tools/make-icons.js     regenerates the PNG app icons
```

## Not included (by design, for now)

The reference brief suggests React, Supabase, cloud image storage and multi-user logins. This build keeps the original requirement that **data stays on the device**, so there are no server accounts. Artists are records with no logins of their own, and the administrator is protected by the PIN lock. Moving to a hosted backend would be a separate step.
