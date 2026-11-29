// INKHOUSE app shell: router, sidebar, top bar (search, notifications, theme), PWA install.
import {
  loadAll, state, clientName, getClient, artistName, projectTitle, lowStockItems, dueFollowups, depositDue, paidOf,
  isOpen, hasDemo,
} from './store.js';
import { requestPersistence } from './db.js';
import { $, $$, esc, fmtDay, fmtTime, todayISO, addDays, money, avatar } from './ui.js';
import { icon, logoMark } from './icons.js';
import { renderDashboard } from './pages/dashboard.js';
import { renderClients, renderClientView } from './pages/clients.js';
import { renderWorks, renderWorkForm } from './pages/works.js';
import { renderAccessories } from './pages/accessories.js';
import { renderSettings } from './pages/settings.js';
import { renderReports } from './pages/reports.js';
import { renderArtists } from './pages/artists.js';
import { lockNow, initAutoLock } from './lock.js';
import { openAppointment } from './booking.js';

const routes = [
  [/^#\/clients\/new$/, r => renderClients(r, { open: 'new' })],
  [/^#\/clients\/edit\/(.+)$/, (r, id) => renderClients(r, { open: id })],
  [/^#\/clients\/view\/(.+)$/, (r, id) => renderClientView(r, id)],
  [/^#\/clients$/, r => renderClients(r)],
  [/^#\/works\/new$/, r => renderWorkForm(r)],
  [/^#\/works\/edit\/(.+)$/, (r, id) => renderWorkForm(r, id)],
  [/^#\/works$/, r => renderWorks(r)],
  [/^#\/accessories$/, r => renderAccessories(r)],
  [/^#\/artists$/, r => renderArtists(r)],
  [/^#\/reports$/, r => renderReports(r)],
  [/^#\/settings$/, r => renderSettings(r)],
  [/^#\/home$/, r => renderDashboard(r)],
];

export function navigate(hash) {
  if (location.hash === hash) route(); else location.hash = hash;
}
/** Re-render the current page (after data changes made from the shell). */
export const refresh = () => route(true);

function route(keepScroll = false) {
  const hash = location.hash || '#/home';
  const path = hash.split('?')[0];
  const root = document.getElementById('view');
  closeMenus();
  document.body.classList.remove('nav-open');
  for (const [re, fn] of routes) {
    const m = path.match(re);
    if (m) {
      const section = path.split('/')[1];
      $$('[data-nav]').forEach(a => { const on = a.dataset.nav === section; a.classList.toggle('active', on); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
      if (keepScroll !== true) { window.scrollTo(0, 0); root.classList.remove('enter'); void root.offsetWidth; root.classList.add('enter'); }
      fn(root, m[1]);
      refreshShell();
      return;
    }
  }
  location.replace('#/home');
}

// ---------------- Shell ----------------
export function refreshShell() {
  const s = state.settings;
  const setCount = (k, n) => { const el = $(`[data-count="${k}"]`); if (el) { el.textContent = n; el.hidden = !n; } };
  setCount('clients', state.clients.length);
  setCount('works', state.works.filter(isOpen).length);
  setCount('low', lowStockItems().length);
  $('[data-profile]').innerHTML = `${avatar(s.ownerName, '', 34)}<span class="hide-collapsed" style="min-width:0"><span class="profile-name">${esc(s.ownerName)}</span><span class="profile-role">Administrator · ${esc(s.studioName)}</span></span>`;
  const t = todayISO();
  const today = state.works.filter(w => w.status !== 'Cancelled' && w.startDate <= t && (w.endDate || w.startDate) >= t);
  $('[data-sidecard]').innerHTML = hasDemo()
    ? `<b>${icon('sparkles', 14)} Demo data on</b>Sample records are marked “Demo”. Remove them in Settings.`
    : `<b>${icon('calendar', 14)} Today</b>${today.length ? `${today.length} appointment${today.length > 1 ? 's' : ''} on the books.` : 'No appointments today.'}`;
  const list = notifications();
  const btn = $('#notifBtn');
  btn.innerHTML = icon('bell') + (list.length ? `<span class="badge-dot">${list.length > 9 ? '9+' : list.length}</span>` : '');
  btn.setAttribute('aria-label', `Notifications (${list.length})`);
  $('#themeBtn').innerHTML = icon(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon');
}

function notifications() {
  const t = todayISO(), wk = addDays(t, 7), out = [];
  const low = lowStockItems();
  if (low.length) out.push({ cls: 'danger', ic: 'package', title: `${low.length} item${low.length > 1 ? 's' : ''} low on stock`, sub: low.slice(0, 3).map(i => `${i.name} (${i.quantity})`).join(', '), href: '#/accessories?filter=low' });
  const today = state.works.filter(w => w.status !== 'Cancelled' && w.status !== 'Completed' && w.startDate === t);
  if (today.length) out.push({ cls: 'info', ic: 'calendar', title: `${today.length} appointment${today.length > 1 ? 's' : ''} today`, sub: today.map(w => `${fmtTime(w.startTime) || 'All day'} ${clientName(getClient(w.clientId))}`).join(' · '), href: '#/home' });
  state.works.filter(w => isOpen(w) && w.startDate >= t && w.startDate <= wk && depositDue(w) > paidOf(w)).slice(0, 4).forEach(w =>
    out.push({ cls: 'warn', ic: 'wallet', title: `Deposit pending: ${clientName(getClient(w.clientId))}`, sub: `${fmtDay(w.startDate)} · ${money(depositDue(w) - paidOf(w))} still due`, href: `#/works/edit/${w.id}` }));
  dueFollowups().slice(0, 4).forEach(f => out.push({ cls: 'sage', ic: 'heart', title: `Aftercare check-in: ${clientName(getClient(f.clientId))}`, sub: f.note, href: `#/clients/view/${f.clientId}?tab=aftercare` }));
  const lb = state.settings.lastBackup, days = lb ? Math.floor((Date.now() - new Date(lb)) / 86400000) : null;
  if ((state.clients.length || state.works.length) && (days === null || days >= 7)) out.push({ cls: 'warn', ic: 'database', title: days === null ? 'No backup yet' : `Last backup ${days} days ago`, sub: 'Data is stored only on this device', href: '#/settings?s=backup' });
  return out;
}

function closeMenus(except) {
  for (const [dd, btn] of [['#notifDd', '#notifBtn'], ['#gsearch-dd', '#gsearch']]) {
    if (dd === except) continue;
    $(dd).hidden = true; $(btn).setAttribute('aria-expanded', 'false');
  }
}

function wireShell() {
  $('[data-logo]').innerHTML = logoMark(32);
  $$('[data-ic]').forEach(a => a.insertAdjacentHTML('afterbegin', icon(a.dataset.ic, 18)));
  $('[data-ic-search]').outerHTML = icon('search', 16);
  $('[data-ic-plus]').outerHTML = icon('plus', 16);
  $('[data-menu]').innerHTML = icon('menu');
  if (document.documentElement.classList.contains('pre-collapsed')) document.body.classList.add('side-collapsed');
  const col = $('[data-collapse]');
  const paintCol = () => { col.innerHTML = icon('panel', 17); col.setAttribute('aria-label', document.body.classList.contains('side-collapsed') ? 'Expand sidebar' : 'Collapse sidebar'); };
  paintCol();
  col.onclick = () => { document.body.classList.toggle('side-collapsed'); localStorage.setItem('ih-side', document.body.classList.contains('side-collapsed') ? 'collapsed' : 'open'); paintCol(); };

  // mobile drawer
  const menu = $('[data-menu]');
  menu.onclick = () => {
    const open = !document.body.classList.contains('nav-open');
    document.body.classList.toggle('nav-open', open); menu.setAttribute('aria-expanded', open);
    $('.scrim')?.remove();
    if (open) {
      const s = document.createElement('div'); s.className = 'scrim';
      s.onclick = () => { document.body.classList.remove('nav-open'); s.remove(); };
      document.body.appendChild(s);
    }
  };
  window.addEventListener('hashchange', () => $('.scrim')?.remove());

  // theme
  $('#themeBtn').onclick = () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    localStorage.setItem('ih-theme', next);
    document.querySelector('meta[name=theme-color]').content = next === 'dark' ? '#131518' : '#17191D';
    refresh();
  };

  // appointment
  $('#apptBtn').onclick = () => openAppointment({ onSaved: refresh });

  // notifications
  $('#notifBtn').onclick = e => {
    e.stopPropagation();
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
}

// ---------------- Global search ----------------
function searchAll(q) {
  q = q.trim().toLowerCase();
  if (!q) return [];
  const digits = q.replace(/\D/g, '');
  const has = (...v) => v.join(' ').toLowerCase().includes(q);
  const groups = [];
  const clients = state.clients.filter(c => has(c.firstName, c.lastName, c.nickName, c.location, c.email) || (digits.length >= 3 && c.mobile.includes(digits))).slice(0, 5);
  if (clients.length) groups.push(['Clients', clients.map(c => ({ ic: 'user', title: clientName(c), sub: `${c.mobile} · ${c.location || ''}`, href: `#/clients/view/${c.id}` }))]);
  const works = state.works.filter(w => { const c = getClient(w.clientId); return has(w.projectName, w.category, w.description, w.placement, w.receiptNo, clientName(c), artistName(w.artistId)); }).slice(0, 5);
  if (works.length) groups.push(['Works & appointments', works.map(w => ({ ic: 'brush', title: projectTitle(w), sub: `${clientName(getClient(w.clientId))} · ${w.status} · ${fmtDay(w.startDate)}`, href: `#/works/edit/${w.id}` }))]);
  const items = state.inventory.filter(i => has(i.name, i.category, i.supplier, i.description)).slice(0, 5);
  if (items.length) groups.push(['Inventory', items.map(i => ({ ic: 'package', title: i.name, sub: `${i.category} · ${i.quantity} in stock`, href: `#/accessories?item=${i.id}` }))]);
  const artists = state.artists.filter(a => has(a.name, a.specialty)).slice(0, 3);
  if (artists.length) groups.push(['Artists', artists.map(a => ({ ic: 'pen', title: a.name, sub: a.specialty || 'Artist', href: '#/artists' }))]);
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
    items().forEach(a => a.addEventListener('click', () => { input.value = ''; closeMenus(); }));
  });
  input.addEventListener('keydown', e => {
    const list = items();
    if (dd.hidden || !list.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); idx = (idx + 1) % list.length; paint(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); idx = (idx - 1 + list.length) % list.length; paint(); }
    else if (e.key === 'Enter') { e.preventDefault(); (list[idx] || list[0]).click(); location.hash = (list[idx] || list[0]).getAttribute('href'); input.blur(); }
  });
}

// ---------------- PWA install ----------------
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
  wireShell();
  document.getElementById('installBtn').onclick = promptInstall;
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
