import { loadAll, state } from './store.js';
import { requestPersistence } from './db.js';
import { $$ } from './ui.js';
import { renderDashboard } from './pages/dashboard.js';
import { renderClients, renderClientForm, renderClientView } from './pages/clients.js';
import { renderWorks, renderWorkForm } from './pages/works.js';
import { renderAccessories } from './pages/accessories.js';
import { renderSettings } from './pages/settings.js';
import { renderReports } from './pages/reports.js';
import { lockNow, initAutoLock } from './lock.js';

const routes = [
  [/^#\/clients\/new$/, r => renderClientForm(r)],
  [/^#\/clients\/edit\/(.+)$/, (r, id) => renderClientForm(r, id)],
  [/^#\/clients\/view\/(.+)$/, (r, id) => renderClientView(r, id)],
  [/^#\/reports$/, r => renderReports(r)],
  [/^#\/clients$/, r => renderClients(r)],
  [/^#\/works\/new$/, r => renderWorkForm(r)],
  [/^#\/works\/edit\/(.+)$/, (r, id) => renderWorkForm(r, id)],
  [/^#\/works$/, r => renderWorks(r)],
  [/^#\/accessories(?:\/(needles|colours))?$/, (r, tab) => renderAccessories(r, tab || 'needles')],
  [/^#\/settings$/, r => renderSettings(r)],
  [/^#\/home$/, r => renderDashboard(r)],
];

export function navigate(hash) {
  if (location.hash === hash) route(); else location.hash = hash;
}

function route() {
  const hash = location.hash || '#/home';
  const path = hash.split('?')[0];
  const root = document.getElementById('view');
  for (const [re, fn] of routes) {
    const m = path.match(re);
    if (m) {
      const section = path.split('/')[1];
      $$('[data-nav]').forEach(a => a.classList.toggle('active', a.dataset.nav === section));
      window.scrollTo(0, 0);
      fn(root, m[1]);
      return;
    }
  }
  location.replace('#/home');
}

// ---- PWA install
let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault(); deferredPrompt = e;
  document.getElementById('installBtn')?.removeAttribute('hidden');
});
window.addEventListener('appinstalled', () => { deferredPrompt = null; document.getElementById('installBtn')?.setAttribute('hidden', ''); });
export const installPrompt = () => deferredPrompt;
export async function promptInstall() {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  await deferredPrompt.userChoice;
  deferredPrompt = null;
  document.getElementById('installBtn')?.setAttribute('hidden', '');
}

async function start() {
  await loadAll();
  document.querySelectorAll('[data-studio]').forEach(el => { el.textContent = state.settings.studioName; });
  document.getElementById('installBtn').onclick = promptInstall;
  await lockNow();
  initAutoLock();
  window.addEventListener('hashchange', route);
  route();
  requestPersistence();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('./sw.js').catch(err => console.warn('SW registration failed', err));
  }
}

start().catch(err => {
  document.getElementById('view').innerHTML = `<div class="card"><h2>Could not open the database</h2><p>${String(err.message || err)}</p></div>`;
  console.error(err);
});
