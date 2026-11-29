# Tattoo Studio ERP (Web app + PWA)

Offline-first studio manager: Home (revenue chart + bookings calendar/list), Clients, Works, Accessories (needles, colours), Backup & Restore.
All data is stored **on the device** (IndexedDB in the browser). Nothing is sent to a server.

No build step and no dependencies. The app is plain HTML/CSS/JavaScript in `www/`.

## Run locally

```
node serve.js
```
Open http://localhost:5173. Use the **Install app** button in the sidebar (or the browser's install icon) to install it as a PWA.

## Live site

**https://erp.mhaanvia.tech** — GitHub Pages, served from the `gh-pages` branch of
[reehaskbi/tattoo-studio-erp](https://github.com/reehaskbi/tattoo-studio-erp) (public repo; it holds code only, never studio data).
DNS: a `CNAME` record `erp` → `reehaskbi.github.io` in Hostinger.

To publish changes (run in this folder; bump `VERSION` in `www/sw.js` first so installed apps update):

```
git add -A
git commit -m "Describe the change"
git push origin main
git subtree split --prefix www -b gh-pages
git push origin gh-pages
```
If `git subtree split` complains the branch exists, delete it first with `git branch -D gh-pages`.

## Put it on phones (PWA)

A PWA must be served over **HTTPS**. Upload the contents of `www/` to any static host (Netlify, GitHub Pages, Firebase Hosting, Hostinger, etc.).
Open the URL in Chrome on Android, then choose **Add to Home screen / Install app**. After the first load it works fully offline.

When you change app files, bump `VERSION` in `www/sw.js` so installed copies pick up the update.

## Data, backup & restore

- Data lives in the browser's storage for that device and site. Clearing the site's data or uninstalling deletes it, so **back up regularly**.
- **Backup** (Backup tab) makes a `.tsbak` file with every client, work, tattoo image, needle, colour and setting. On Android it opens the share sheet (save to Drive, WhatsApp, etc.).
- **Restore** checks the whole file first, then **replaces** all data on the device with the backup.
- The Home screen shows a reminder when the last backup is more than 7 days old.

Backup format: JSON Lines. Line 1 is a header (`app`, `format`, `createdAt`, `counts`) and each later line is `{"s": "<store>", "v": {record}}`.

## Behaviour notes

- **Bookings** are Works. A work's start→end dates fill the calendar. Its *Booking Status* controls the colour: **Booked** / **Completed** = red, **Pending** = orange, and days with no work = green (Available).
- **Half days:** each work has a *Day slot* (Full day / First half / Second half). A day whose halves differ is drawn as a split cell: top-left = first half, bottom-right = second half. Legend counts are in days, so half days show as .5.
- **Quick Booking** (Home, or "Book this day" in the calendar) saves a work with just client, date, slot, estimated charge and advance. Category and tattoo details can be filled in later from Works → Edit. Category is only required once a work is **Completed**.
- The calendar shows each booked day's rate (service charge ÷ total days). Free days (or free halves) use the **default daily rate** from Settings.
- **Sales revenue** = service charge of non-pending works, by start date. **Sales target** comes from the monthly target in Settings: ×12 per year, ×12/52 per week, ÷ days per day. Tick **Cumulative (YTD)** for the running-total view.
- **Total Works Done** counts works with status Completed. New works default to Completed for past/today dates and Booked for future dates.
- **Needle stock** goes down by the quantities chosen on a work when it is **Completed**. Editing the quantities, changing the status away from Completed, or deleting the work puts the stock back. Home shows an alert when a needle is at or below the low-stock level (Settings).
- A client who still has works cannot be deleted. Delete the works first.
- Needle names are built as Gauge + Count + Configuration (e.g. 08 + 03 + RL = `0803RL`). Duplicates are blocked.
- **Client history** (click a client's name): contact details, totals charged/paid/due, and every work with its receipt.
- **Receipts** (Works list, client history, or Edit Work): numbered R-0001, R-0002… on first open. *Print / Save PDF* uses the browser's print dialog; *WhatsApp* opens a chat with the client and the receipt text (country code from Settings is added to 10-digit numbers).
- **Reports**: pick a period to see sales by category, payments by mode, needles used, and balance due by client. *Export to Excel* creates an .xlsx with Works (for the period), Balance Due, Clients, Needles and Colours sheets.
- **PIN lock** (Backup tab): 4–6 digit PIN, asked when the app opens and after it has been in the background for the chosen time. 5 wrong tries block entry for 30 seconds. The PIN is stored as a salted hash and is never included in backups. It keeps people out of the app but does **not** encrypt the data. A forgotten PIN can only be cleared by erasing the device's data and restoring a backup.

## Android app later

`www/` is a ready web bundle for [Capacitor](https://capacitorjs.com):

```
npm init -y
npm i @capacitor/core @capacitor/cli @capacitor/android
npx cap init "Tattoo Studio ERP" com.yourstudio.tattooerp --web-dir www
npx cap add android
npx cap open android
```
IndexedDB keeps working inside the Android WebView. For backups in the native app, replace the download/share code in `www/js/backup.js` with `@capacitor/filesystem` + `@capacitor/share`.

## Project layout

```
www/
  index.html, manifest.webmanifest, sw.js, icons/
  css/styles.css
  js/app.js        router, PWA install, service worker registration
  js/db.js         IndexedDB wrapper
  js/store.js      data model + in-memory cache
  js/backup.js     backup / restore
  js/booking.js    quick booking form
  js/clientpicker.js client name auto-complete
  js/lock.js       PIN lock screen
  js/receipt.js    receipt print + WhatsApp
  js/xlsx.js       Excel (.xlsx) writer
  js/chart.js      bar + line chart (canvas)
  js/cropper.js    image crop tool
  js/pages/*.js    dashboard, clients, works, accessories, reports, settings
serve.js           local static server
tools/make-icons.js regenerates the PNG app icons
```
