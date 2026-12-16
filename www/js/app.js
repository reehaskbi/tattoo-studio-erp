// App shell: router, sidebar / bottom nav, header search, notifications, PWA install.
import { loadAll, state, clientName, getClient, workTitle, lowNeedles, lowColours, upcomingBookings, hasDemo, removeDemo, todayISO, pendingWorks, isOverdue, balanceOf } from './store.js';
import { requestPersistence } from './db.js';
import { $, $$, esc, fmtDay, fmtTime, fmtDate, money, brandMark, modal } from './ui.js';
import { icon } from './icons.js';
import { renderDashboard } from './pages/dashboard.js';
import { renderClients } from './pages/clients.js';
import { renderWorks, renderWorkForm } from './pages/works.js';
import { renderAccessories } from './pages/accessories.js';
import { renderExpenses } from './pages/expenses.js';
import { renderSettings } from './pages/settings.js';
import { renderStudio } from './pages/studio.js';
import { renderReports } from './pages/reports.js';
import { lockNow, initAutoLock } from './lock.js';

const routes = [
  [/^#\/clients\/new$/, r => renderClients(r, { open: 'new' })],
  [/^#\/clients\/edit\/(.+)$/, (r, id) => renderClients(r, { open: id })],
  [/^#\/clients\/view\/(.+)$/, (r, id) => renderClients(r, { view: id })],
  [/^#\/clients$/, r => renderClients(r)],
  [/^#\/works\/new$/, r => renderWorkForm(r)],
  [/^#\/works\/edit\/(.+)$/, (r, id) => renderWorkForm(r, id)],
  [/^#\/works$/, r => renderWorks(r)],
  [/^#\/accessories$/, r => renderAccessories(r)],
  [/^#\/expenses$/, r => renderExpenses(r)],
  [/^#\/reports$/, r => renderReports(r)],
  [/^#\/settings$/, r => renderSettings(r)],
  [/^#\/studio$/, r => renderStudio(r)],
  [/^#\/home$/, r => renderDashboard(r)],
];

export const refresh = () => route(true);

// ---------------- Theme ----------------
export const themePref = () => localStorage.getItem('ih-theme') || 'light';
export function setTheme(pref) {
  localStorage.setItem('ih-theme', pref);
  applyTheme();
}
function applyTheme() {
  const p = themePref();
  const t = p === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : p;
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name=theme-color]').content = t === 'dark' ? '#120E0C' : '#FAF8F5';
  const b = $('#themeBtn');
  if (b) { b.innerHTML = icon(t === 'dark' ? 'sun' : 'moon'); b.setAttribute('aria-label', t === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'); b.title = b.getAttribute('aria-label'); }
  if (document.body.dataset.page) refresh(); // re-render so the chart picks up the new colours
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (themePref() === 'system') applyTheme(); });

function route(keepScroll = false) {
  const hash = location.hash || '#/home';
  const path = hash.split('?')[0];
  const root = document.getElementById('view');
  closeMenus();
  for (const [re, fn] of routes) {
    const m = path.match(re);
    if (!m) continue;
    const section = path.split('/')[1];
    const inMore = ['accessories', 'reports', 'settings', 'studio'].includes(section);
    $$('[data-more-btn]').forEach(b => b.classList.toggle('active', inMore));
    $$('[data-nav]').forEach(a => { const on = a.dataset.nav === section || (a.dataset.navAlso || '').split(' ').includes(section); a.classList.toggle('active', on); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
    // phone bar: Accounts groups Expenses, Reports and Accessories; the header gear covers Settings and Studio Profile
    $$('[data-accounts-btn]').forEach(b => b.classList.toggle('active', ACCOUNTS_GROUP.includes(section)));
    $$('[data-settings-btn]').forEach(b => b.classList.toggle('active', SETTINGS_GROUP.includes(section)));
    document.body.dataset.page = section;
    if (keepScroll !== true) { window.scrollTo(0, 0); root.classList.remove('enter'); void root.offsetWidth; root.classList.add('enter'); }
    fn(root, m[1]);
    refreshShell();
    return;
  }
  location.replace('#/home');
}

// ---------------- Shell ----------------
export function refreshShell() {
  const s = state.settings;
  $$('[data-studio]').forEach(el => { el.textContent = s.studioName; });
  $$('.lockup .brand-sub').forEach(el => { el.textContent = (s.tagline || '').trim() || 'Tattoo studio'; });
  $$('[data-logo]').forEach(el => { el.innerHTML = brandMark(32); });
  const low = lowNeedles().length + lowColours().length;
  $$('[data-count="low"]').forEach(el => { el.textContent = low; el.hidden = !low; });
  const od = pendingWorks().filter(isOverdue).length;
  $$('[data-count="due"]').forEach(el => { el.textContent = od; el.hidden = !od; });
  $$('[data-count="more"]').forEach(el => { el.textContent = low + od; el.hidden = !(low + od); });
  const list = notifications();
  const btn = $('#notifBtn');
  btn.innerHTML = icon('bell') + (list.length ? `<span class="badge-dot">${list.length > 9 ? '9+' : list.length}</span>` : '');
  btn.setAttribute('aria-label', `Notifications (${list.length})`);
}

function notifications() {
  const t = todayISO(), out = [];
  const ln = lowNeedles(), lc = lowColours();
  if (ln.length) out.push({ cls: 'danger', ic: 'needle', title: `${ln.length} needle${ln.length > 1 ? 's' : ''} low on stock`, sub: ln.slice(0, 4).map(i => `${i.name} (${+i.quantity || 0})`).join(', '), href: '#/accessories?tab=needles' });
  if (lc.length) out.push({ cls: 'danger', ic: 'palette', title: `${lc.length} colour${lc.length > 1 ? 's' : ''} low on stock`, sub: lc.slice(0, 4).map(i => i.name).join(', '), href: '#/accessories?tab=colours' });
  const today = upcomingBookings(1).filter(w => w.startDate <= t);
  if (today.length) out.push({ cls: 'info', ic: 'calendar', title: `${today.length} session${today.length > 1 ? 's' : ''} today`, sub: today.map(w => `${fmtTime(w.startTime) || 'All day'} ${clientName(getClient(w.clientId))}`).join(' · '), href: '#/home' });
  const od = pendingWorks().filter(isOverdue);
  if (od.length) out.push({ cls: 'warn', ic: 'receipt', title: `${od.length} overdue balance${od.length > 1 ? 's' : ''}`, sub: od.slice(0, 3).map(w => `${clientName(getClient(w.clientId))} ${money(balanceOf(w))} (${fmtDate(w.balanceDueDate)})`).join(', '), href: '#/reports?view=pending' });
  const lb = state.settings.lastBackup, days = lb ? Math.floor((Date.now() - new Date(lb)) / 86400000) : null;
  if ((state.clients.length || state.works.length) && (days === null || days >= 7)) out.push({ cls: 'warn', ic: 'database', title: days === null ? 'No backup yet' : `Last backup ${days} days ago`, sub: 'Your data is stored only on this device', href: '#/settings?s=backup' });
  return out;
}

function closeMenus(except) {
  for (const [dd, btn] of [['#notifDd', '#notifBtn'], ['#gsearch-dd', '#gsearch']]) {
    if (dd === except) continue;
    $(dd).hidden = true; $(btn).setAttribute('aria-expanded', 'false');
  }
}

function wireShell() {
  $$('[data-ic]').forEach(a => a.insertAdjacentHTML('afterbegin', icon(a.dataset.ic, 20)));
  $('[data-ic-search]').outerHTML = icon('search', 17);
  applyTheme();
  $('#themeBtn').onclick = () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  $('#notifBtn').onclick = e => {
    e.stopPropagation();
    if (settingsSheet) settingsSheet.close(); // the bell's dropdown would sit under the settings panel
    const dd = $('#notifDd');
    if (!dd.hidden) { closeMenus(); return; }
    closeMenus('#notifDd');
    const list = notifications();
    dd.innerHTML = `<div class="dd-head"><b>Notifications</b><span class="small muted">${list.length || 'None'}</span></div>` + (list.length
      ? list.map(n => `<a class="dd-item" href="${n.href}"><span class="notif-ic ${n.cls}">${icon(n.ic, 16)}</span><span class="dd-text"><b>${esc(n.title)}</b><span>${esc(n.sub)}</span></span></a>`).join('')
      : `<div class="dd-empty">${icon('check', 18)}<br>You're all caught up.</div>`);
    dd.hidden = false; $('#notifBtn').setAttribute('aria-expanded', 'true');
    $$('a', dd).forEach(a => a.addEventListener('click', () => closeMenus()));
  };
  document.addEventListener('click', e => { if (!e.target.closest('.notif-wrap') && !e.target.closest('.gsearch')) closeMenus(); });
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); $('#gsearch').focus(); $('#gsearch').select(); }
    if (e.key === 'Escape') closeMenus();
  });
  wireSearch();
  $$('[data-more-btn]').forEach(b => b.onclick = openMoreDrawer);
  $$('[data-accounts-btn]').forEach(b => b.onclick = openAccountsSheet);
  $$('[data-settings-btn]').forEach(b => b.onclick = e => { e.stopPropagation(); closeMenus(); openSettingsSheet(); });
}

const ACCOUNTS_GROUP = ['expenses', 'reports', 'accessories'];
const SETTINGS_GROUP = ['settings', 'studio'];

/** Phone sheet: a grid of icon + title tiles. items: [href, icon, title, badge?]. Slides up unless opts.drawer is 'top'. */
function openTileSheet(title, label, items, { drawer = true, onClose } = {}) {
  const here = (location.hash || '#/home').split('?')[0];
  const m = modal({
    title,
    drawer,
    onClose,
    body: `<nav class="tile-grid" aria-label="${label}">${items.map(([href, ic, t, badge = 0]) => {
      const on = href === here;
      return `<a class="tile ${on ? 'is-here' : ''}" href="${href}" ${on ? 'aria-current="page"' : ''}><span class="tile-ic">${icon(ic, 22)}</span><b>${t}</b>${badge ? `<em class="count alert">${badge}</em>` : ''}</a>`;
    }).join('')}</nav>`,
  });
  $$('a', m.el).forEach(a => a.addEventListener('click', () => m.close()));
  return m;
}
function openAccountsSheet() {
  const low = lowNeedles().length + lowColours().length, od = pendingWorks().filter(isOverdue).length;
  openTileSheet('Accounts', 'Accounts', [
    ['#/expenses', 'bolt', 'Expenses'],
    ['#/reports', 'chart', 'Reports', od],
    ['#/accessories', 'package', 'Accessories', low],
  ]);
}
/** Header gear (phones): a compact 3 x 2 panel that slides down from under the header.
 *  Each tile opens its Settings section directly (Settings scrolls to ?s=<section>). */
let settingsSheet = null;
function openSettingsSheet() {
  if (settingsSheet) { settingsSheet.close(); return; } // the gear toggles the panel
  const top = Math.max(0, Math.round($('.topbar').getBoundingClientRect().bottom));
  settingsSheet = openTileSheet('Settings', 'Settings sections', [
    ['#/studio', 'building', 'Studio Profile'],
    ['#/settings?s=rules', 'sliders', 'Business Rules'],
    ['#/settings?s=masters', 'list', 'Custom Masters'],
    ['#/settings?s=look', 'sun', 'Appearance'],
    ['#/settings?s=lock', 'lock', 'App Lock'],
    ['#/settings?s=backup', 'database', 'Backup & Restore'],
  ], {
    drawer: 'top',
    onClose: () => { settingsSheet = null; $('#settingsBtn').setAttribute('aria-expanded', 'false'); },
  });
  settingsSheet.el.style.top = `${top}px`; // the header (theme, bell, gear) stays visible and usable above it
  $('#settingsBtn').setAttribute('aria-expanded', 'true');
}

/** Phone drawer with every module (the bottom bar has room for four plus More). */
function openMoreDrawer() {
  const low = lowNeedles().length + lowColours().length, od = pendingWorks().filter(isOverdue).length;
  const item = (href, ic, label, sub, badge = 0) => `<a class="more-item" href="${href}">${icon(ic, 20)}<span><b>${label}</b><span>${sub}</span></span>${badge ? `<em class="count alert">${badge}</em>` : ''}</a>`;
  const m = modal({
    title: 'All modules',
    body: `<nav class="more-grid" aria-label="All modules">
      ${item('#/home', 'home', 'Home', 'Dashboard & bookings')}
      ${item('#/clients', 'users', 'Clients', 'Directory')}
      ${item('#/works', 'brush', 'Works', 'Estimate → Scheduled → Completed')}
      ${item('#/accessories', 'package', 'Accessories', 'Needles & colours', low)}
      ${item('#/expenses', 'bolt', 'Expenses', 'Bills & stock purchases')}
      ${item('#/reports', 'chart', 'Reports', 'Payments & balances due', od)}
      ${item('#/settings', 'settings', 'Settings', 'Masters, backup, app lock')}
      ${item('#/studio', 'building', 'Studio Profile', 'Logo, address & PDF text')}
    </nav>`,
  });
  $$('a', m.el).forEach(a => a.addEventListener('click', () => m.close()));
}

// ---------------- Global search ----------------
function searchAll(q) {
  q = q.trim().toLowerCase();
  if (!q) return [];
  const digits = q.replace(/\D/g, '');
  const has = (...v) => v.join(' ').toLowerCase().includes(q);
  const groups = [];
  const clients = state.clients.filter(c => has(c.firstName, c.lastName, c.location) || (digits.length >= 3 && (c.mobile || '').includes(digits))).slice(0, 5);
  if (clients.length) groups.push(['Clients', clients.map(c => ({ ic: 'user', title: clientName(c), sub: [c.mobile, c.location].filter(Boolean).join(' · '), href: `#/clients/view/${c.id}` }))]);
  const works = state.works.filter(w => has(w.category, w.description, w.invoiceNo, w.estimateNo, w.bookingNo, clientName(getClient(w.clientId)))).slice(0, 5);
  if (works.length) groups.push(['Works', works.map(w => ({ ic: 'brush', title: `${workTitle(w)} · ${clientName(getClient(w.clientId))}`, sub: `${w.status[0].toUpperCase() + w.status.slice(1)}${w.startDate ? ` · ${fmtDay(w.startDate)}` : ''}`, href: `#/works/edit/${w.id}` }))]);
  const items = state.inventory.filter(i => (i.category === 'Needles' || i.category === 'Ink') && has(i.name)).slice(0, 5);
  const exps = state.expenses.filter(e => has(e.title, e.category, e.note, e.supplier, e.consumerNo)).slice(0, 4);
  if (exps.length) groups.push(['Expenses', exps.map(e => ({ ic: 'wallet', title: `${e.title || e.category} · ${money(e.amount)}`, sub: `${e.category} · ${fmtDate(e.date)}`, href: '#/expenses' }))]);
  if (items.length) groups.push(['Accessories', items.map(i => ({ ic: i.category === 'Ink' ? 'palette' : 'needle', title: i.name, sub: `${i.category === 'Ink' ? 'Colour' : 'Needle'} · ${+i.quantity || 0} in stock`, href: `#/accessories?tab=${i.category === 'Ink' ? 'colours' : 'needles'}` }))]);
  return groups;
}

function wireSearch() {
  const input = $('#gsearch'), dd = $('#gsearch-dd');
  let idx = -1;
  const items = () => $$('.dd-item', dd);
  const paint = () => items().forEach((it, i) => it.classList.toggle('active', i === idx));
  input.addEventListener('input', () => {
    const groups = searchAll(input.value);
    idx = -1;
    if (!input.value.trim()) { dd.hidden = true; input.setAttribute('aria-expanded', 'false'); return; }
    closeMenus('#gsearch-dd');
    dd.innerHTML = groups.length ? groups.map(([g, list]) => `<div class="dd-group">${g}</div>` + list.map(r =>
      `<a class="dd-item" href="${r.href}" role="option">${icon(r.ic, 16)}<span class="dd-text"><b>${esc(r.title)}</b><span>${esc(r.sub)}</span></span></a>`).join('')).join('')
      : `<div class="dd-empty">No results for “${esc(input.value.trim())}”</div>`;
    dd.hidden = false; input.setAttribute('aria-expanded', 'true');
    items().forEach(a => a.addEventListener('click', () => { input.value = ''; closeMenus(); input.blur(); }));
  });
  input.addEventListener('keydown', e => {
    const list = items();
    if (dd.hidden || !list.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); idx = (idx + 1) % list.length; paint(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); idx = (idx - 1 + list.length) % list.length; paint(); }
    else if (e.key === 'Enter') { e.preventDefault(); const a = list[idx] || list[0]; location.hash = a.getAttribute('href'); input.value = ''; closeMenus(); input.blur(); }
  });
}

// ---------------- PWA install ----------------
let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; });
window.addEventListener('appinstalled', () => { deferredPrompt = null; });
export const installPrompt = () => deferredPrompt;
export async function promptInstall() {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  await deferredPrompt.userChoice;
  deferredPrompt = null;
}

async function start() {
  await loadAll();
  // Production: sample records from the old Demo data tool are removed; the studio's own records are never touched.
  if (hasDemo()) await removeDemo();
  wireShell();
  await lockNow();
  initAutoLock();
  window.addEventListener('hashchange', () => route());
  route();
  requestPersistence();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('./sw.js').catch(err => console.warn('SW registration failed', err));
  }
}

start().catch(err => {
  document.getElementById('view').innerHTML = `<div class="card"><h2>Could not open the database</h2><p>${esc(String(err.message || err))}</p></div>`;
  console.error(err);
});
