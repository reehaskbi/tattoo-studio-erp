// App version and release notes (shown in Settings → About & release notes).
// When releasing: bump APP_VERSION, add an entry at the top of RELEASES, and bump VERSION in sw.js.

export const APP_VERSION = '2.9.0';

export const RELEASES = [
  {
    version: '2.9.0',
    date: '2026-12-16',
    title: 'Payment methods you control',
    notes: [
      'Account Transfer is no longer a built-in payment method. UPI and Cash are the defaults.',
      'Settings → Custom masters has a new Payment methods list. Add your own (Card, Bank Transfer, Wallet…), rename them, or remove them.',
      'Every payment picker, the Reports totals, the Transaction log filters and the log PDF follow that list.',
      'Payments recorded earlier with a method that is not in the list keep their label. Reports count them under Other methods so totals still add up.',
    ],
  },
  {
    version: '2.8.3',
    date: '2026-12-16',
    title: 'Cleaner Studio Profile',
    notes: [
      'The Sample estimate, Sample booking and Sample invoice buttons are gone from Studio Profile.',
      'The Logo & name card now starts right under the page title, on phones and computers.',
    ],
  },
  {
    version: '2.8.2',
    date: '2026-12-16',
    title: 'Tidier WhatsApp field in Add / Edit Client',
    notes: [
      'The WhatsApp label and the Same as Mobile tick box now sit on one line, level with Mobile number, on every screen size.',
      'The Mobile number and WhatsApp boxes line up exactly. Ticking Same as Mobile still copies the mobile number across.',
    ],
  },
  {
    version: '2.8.1',
    date: '2026-12-16',
    title: 'Erase all data',
    notes: [
      'Settings → Backup & restore has a new Erase all data button, next to Restore from backup.',
      'It deletes every client, work, payment, image, needle, colour, expense and setting on this device after you type ERASE to confirm. The app-lock PIN is kept.',
    ],
  },
  {
    version: '2.8.0',
    date: '2026-12-16',
    title: 'Production launch: demo data removed',
    notes: [
      'The Demo data tool is gone from Settings, and the DEMO badge is gone from the header.',
      'Any sample records left from the old Demo data tool are removed automatically when the app opens. Records you entered yourself are never touched.',
      'A new device starts completely empty, ready for real studio entries.',
    ],
  },
  {
    version: '2.7.0',
    date: '2026-12-16',
    title: 'Stages unlock in order',
    notes: [
      'A new work starts as Enquiry / Estimate. Scheduled unlocks once the estimate is saved, and Completed unlocks once the booking is saved.',
      'Locked stages show a lock icon and are greyed out. Tapping one explains what to save first.',
      'A new work started from a calendar date now begins as an estimate, with that date kept as the preferred date.',
    ],
  },
  {
    version: '2.6.1',
    date: '2026-12-16',
    title: 'Searchable needle & colour pickers on completed works',
    notes: [
      'Needles used and Colours used in the Completed stage are now the same full-width search boxes as on the estimate, with stock counts and Name (Code) colour chips.',
      'Moving a work to Completed still copies the estimated needles and colours across when nothing has been picked yet.',
      'One of each needle used is still taken from stock when the work is saved as Completed. The billing card follows directly below.',
    ],
  },
  {
    version: '2.6.0',
    date: '2026-12-16',
    title: 'Searchable needle & colour pickers on estimates',
    notes: [
      'Estimated needles and Estimated colours are now two full-width search boxes, one under the other, right below Description & placement.',
      'Type a needle code prefix such as 08 to see matching needles from Stock with their stock count; low and out-of-stock items are highlighted.',
      'Colours can be found by name, code or hex. Selected colours show as chips with the swatch and "Name (Code)". Only items saved in Accessories can be picked.',
      'Colours in Accessories have a new optional Colour code (e.g. DR-01).',
      'The pricing rows follow directly below; Reference image now sits at the end of the Enquiry / Estimate stage.',
    ],
  },
  {
    version: '2.5.0',
    date: '2026-12-16',
    title: 'Estimate pricing with discount / offer',
    notes: [
      'The pricing in Enquiry / Estimate now sits below Estimated colours, in three rows: Tattoo area | Rate per area, Actual price | Discount / Offer, then Estimated charge.',
      'Actual price is calculated as area × rate. Discount / Offer takes a percentage (e.g. 15%) or a flat ₹ amount; tap % or ₹ to switch.',
      'Estimated charge is the actual price minus the offer, with a short line showing the working. You can still type your own figure; "Use calculated" switches back.',
      'The Estimate PDF total box lists Tattoo area, Rate, Actual price and the Discount / Offer, and the total matches the charge in the scope table.',
    ],
  },
  {
    version: '2.4.0',
    date: '2026-12-16',
    title: 'Area-based estimate calculator',
    notes: [
      'Enquiry / Estimate has a new row under Description: Tattoo area (sq. in or sq. cm) and Rate per area (₹).',
      'Estimated charge fills in automatically as area × rate. Type your own figure for a flat or rounded quote; it is kept, and "Use calculated" switches back.',
      'Settings → Business rules sets the area unit and a default rate per area, which fills in on new works and can be changed per work.',
      'The Estimate PDF shows the tattoo area and rate in its total box whenever an area is entered.',
    ],
  },
  {
    version: '2.3.3',
    date: '2026-12-16',
    title: 'No duplicate Back button on the work form',
    notes: [
      'Add work and Edit work no longer show a Back button at the top, on phones or computers. Use Back in the bottom action bar, next to Cancel, Save and Share.',
      'The form now starts right under the page title and subtitle.',
    ],
  },
  {
    version: '2.3.2',
    date: '2026-12-16',
    title: 'WhatsApp number, header Settings gear & 4-tab phone bar',
    notes: [
      'Add / Edit Client is an even two-column grid: First name | Last name, Mobile number | WhatsApp number, Location | Age. Every box is the same width and height.',
      'New WhatsApp number field with a "Same as Mobile" tick box that keeps it in step with the mobile. WhatsApp chats, reminders and PDF sharing use the WhatsApp number.',
      'The client form footer is two equal buttons: Cancel and Add client.',
      'Phones: Settings is now a gear at the top right, next to the theme toggle and the bell. It opens a compact panel that slides down from under the header with six tiles: Studio Profile, Business Rules, Custom Masters, Appearance, App Lock and Backup & Restore.',
      'Phone bottom bar has four tabs: Home, Clients, Works and Accounts (Expenses, Reports, Accessories).',
    ],
  },
  {
    version: '2.3.1',
    date: '2026-12-16',
    title: 'Compact work action bar',
    notes: [
      'The Add / Edit Work bar now has four short buttons on one row: Cancel, Back, Save and Share.',
      'Cancel asks for the cancellation reason. It is greyed out on new, completed or already-cancelled works.',
      'Share saves the work, then opens the Estimate, Booking or Invoice PDF preview to send on WhatsApp, depending on the current stage.',
    ],
  },
  {
    version: '2.3.0',
    date: '2026-12-16',
    title: 'Accounts tab & icon-grid sheets',
    notes: [
      'Phone bottom bar, left to right: Home, Clients, Works, Accounts and Settings. Accounts replaces the Studio tab.',
      'Accounts opens a slide-up sheet of icon tiles: Expenses, Reports and Accessories, with alert counts for overdue balances and low stock.',
      'Settings on the bottom bar opens a matching sheet of icon tiles: Studio Profile, Business Rules, Custom Masters, Appearance, App Lock, Backup & Restore, Demo Data and Release Notes. Each tile opens that section directly.',
      'Tiles show only an icon and a short title. The desktop and tablet layout is unchanged.',
    ],
  },
  {
    version: '2.2.2',
    date: '2026-12-16',
    title: 'Cleaner saved payments with Edit & Delete',
    notes: [
      'Saved advances and payments show a ₹ badge with the amount, mode, date and stage. There are no inline edit or delete buttons on the row.',
      'Tapping a saved payment opens Payment Entry with its full details and two buttons: Edit and Delete.',
      'Edit lets you change the amount, mode or date. Save Changes asks you to confirm before anything changes.',
      'Delete asks "Are you sure you want to delete this payment entry?" first. Either way the balance due is recalculated.',
      'Edits and deletions are kept quietly on the work for reference. Deleted entries are listed under the payments.',
    ],
  },
  {
    version: '2.2.1',
    date: '2026-12-16',
    title: 'UPI payment mode label',
    notes: [
      'The digital payment mode is now just UPI, which covers GPay, PhonePe, Paytm and every other UPI app. Payment modes: UPI, CASH and Account Transfer.',
      'Reports shows UPI Total (₹), CASH Total (₹) and Account Transfer Total (₹). The transaction log filters, CSV export and every PDF (estimate, advance receipt, invoice and transaction log) say UPI.',
      'Existing digital payments were converted to UPI automatically.',
    ],
  },
  {
    version: '2.2.0',
    date: '2026-12-16',
    title: 'Phone footer navigation & complete EMI removal',
    notes: [
      'Phone bottom bar, left to right: Home, Clients, Works, Studio and Settings. The Settings gear at the top right is gone, so the header stays clean.',
      'The Studio tab opens a slide-up sheet with Expenses, Reports and Accessories. It is highlighted while you are on any of them, with alert counts for low stock and overdue balances.',
      'Settings (the rightmost tab) holds Studio Profile, masters, backup & restore and the app version. It also stays highlighted on the Studio Profile page.',
      'EMI is gone everywhere: no EMI total in Reports and no EMI option in payment lists, split payments, filters, CSV or PDF exports. Payment modes are UPI, CASH and Account Transfer.',
      'The desktop and tablet layout is unchanged.',
    ],
  },
  {
    version: '2.1.0',
    date: '2026-12-16',
    title: 'Transaction log reporting & payment entry lock protection',
    notes: [
      'Reports → Transaction log has its own search: client, work or category, payment mode, stage (Advance, Final, Balance Collection) or amount.',
      'Its own period too: Today, This Week, This Month, or any From / To dates. The count and total update as you filter.',
      'Export Log CSV and Export Log PDF save only the filtered log. The PDF is a branded A4 report with the period, filters, the transactions and the grand total collected.',
      'Saved payments (Stage 2 advances and Stage 3 payments) are locked and read-only. More money is taken by adding a new entry.',
      'Tapping a locked payment shows its amount, mode, date and stage. A payment recorded by mistake can be voided there, with a reason and a confirmation. The balance is recalculated and the voided entry stays listed on the work.',
    ],
  },
  {
    version: '2.0.0',
    date: '2026-12-16',
    title: 'Freeform cropping, booking locks, cancellations & new payment modes',
    notes: [
      'Phone layout: five direct tabs and a Settings gear at the top right (replaced in v2.2.0).',
      'Freeform image cropping with Freeform, 1:1, 4:5 and 16:9 presets. List tiles stay square; the full crop is kept and can be viewed full size.',
      'Booked works lock their dates and time slot. Changes go through Reschedule, which counts each move and keeps the old slot.',
      'Cancel work for estimates and bookings: cancelled by party (client) or by owner (studio), with a note. A cancelled booking frees its slot, and a cancelled work can be restored.',
      'Reports: enquiry & conversion funnel (enquiries, pending, scheduled, cancelled by party / owner, completed, conversion %).',
      'Payment modes standardised to UPI, CASH and Account Transfer. Older entries were converted automatically.',
    ],
  },
];
