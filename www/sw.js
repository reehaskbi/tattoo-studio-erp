// Service worker: caches the app shell so it works fully offline.
// Bump VERSION whenever app files change so devices pick up the update.
const VERSION = 'v20';
const CACHE = `tattoo-erp-${VERSION}`;
const ASSETS = [
  './', './index.html', './manifest.webmanifest', './css/styles.css',
  './js/app.js', './js/db.js', './js/store.js', './js/ui.js', './js/chart.js', './js/cropper.js', './js/backup.js',
  './js/lock.js', './js/icons.js', './js/clientform.js', './js/whatsapp.js', './js/demo.js', './js/docs.js', './js/pdf.js', './js/colors.js', './js/version.js',
  './js/pages/dashboard.js', './js/pages/clients.js', './js/pages/works.js', './js/pages/accessories.js', './js/pages/expenses.js', './js/pages/settings.js', './js/pages/studio.js', './js/pages/reports.js',
  './img/logo.jpg', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('tattoo-erp-') && k !== CACHE && k !== FONTS).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const FONTS = 'tattoo-erp-fonts';
// Network-first for same-origin GETs (so updates show when online), cache fallback offline.
// Google Fonts are cached on first use so the typography also works offline.
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.open(FONTS).then(c => c.match(req).then(hit => hit || fetch(req).then(res => { if (res.ok || res.type === 'opaque') c.put(req, res.clone()); return res; }))));
    return;
  }
  if (url.origin !== location.origin) return;
  e.respondWith(
    fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('./index.html')))
  );
});
