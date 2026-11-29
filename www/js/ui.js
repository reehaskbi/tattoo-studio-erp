// UI helpers: escaping, formatting, toasts, modals/drawers, page headers.
import { state } from './store.js';
import { icon } from './icons.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

export function money(n) {
  const v = Number(n) || 0;
  return (state.settings.currency || '') + v.toLocaleString('en-IN', { maximumFractionDigits: 0 });
}

export function shortMoney(n) {
  const v = Number(n) || 0;
  const cur = state.settings.currency || '';
  if (Math.abs(v) >= 1e7) return cur + (v / 1e7).toFixed(1).replace(/\.0$/, '') + 'Cr';
  if (Math.abs(v) >= 1e5) return cur + (v / 1e5).toFixed(1).replace(/\.0$/, '') + 'L';
  if (Math.abs(v) >= 1e3) return cur + (v / 1e3).toFixed(1).replace(/\.0$/, '') + 'K';
  return cur + Math.round(v);
}

export function fmtDate(iso) {
  if (!iso) return '';
  return parseDate(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

/** Parse 'YYYY-MM-DD' as a local date (not UTC). */
export function parseDate(iso) {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function toISODate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export const todayISO = () => toISODate(new Date());
export const addDays = (iso, n) => { const d = parseDate(iso); d.setDate(d.getDate() + n); return toISODate(d); };

export function toast(msg, type = 'ok') {
  const host = $('#toasts');
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.innerHTML = `${icon(type === 'err' ? 'alert' : 'check', 16)}<span>${esc(msg)}</span>`;
  host.appendChild(el);
  setTimeout(() => el.classList.add('out'), 2800);
  setTimeout(() => el.remove(), 3200);
}

/** Open a modal (or a right-hand drawer with drawer:true). Returns { el, close }. */
export function modal({ title, subtitle = '', body, footer = '', wide = false, drawer = false, onClose }) {
  const wrap = document.createElement('div');
  wrap.className = 'modal-backdrop' + (drawer ? ' is-drawer' : '');
  wrap.innerHTML = `
    <div class="modal ${wide ? 'modal-wide' : ''} ${drawer ? 'drawer' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="modal-head"><div><h3>${esc(title)}</h3>${subtitle ? `<p class="muted small">${subtitle}</p>` : ''}</div>
        <button type="button" class="icon-btn" data-close aria-label="Close">${icon('x')}</button></div>
      <div class="modal-body">${body}</div>
      ${footer ? `<div class="modal-foot">${footer}</div>` : ''}
    </div>`;
  document.body.appendChild(wrap);
  requestAnimationFrame(() => wrap.classList.add('open'));
  const prevFocus = document.activeElement;
  let closed = false;
  const close = () => {
    if (closed) return; closed = true;
    wrap.classList.remove('open');
    setTimeout(() => wrap.remove(), drawer ? 220 : 120);
    document.removeEventListener('keydown', onKey);
    if (prevFocus && prevFocus.focus && document.contains(prevFocus)) prevFocus.focus();
    onClose && onClose();
  };
  const onKey = e => {
    if ([...document.querySelectorAll('.modal-backdrop')].at(-1) !== wrap) return;
    if (e.key === 'Escape') close();
    if (e.key === 'Tab') { // keep focus inside the dialog
      const f = $$('button, [href], input:not([type=hidden]), select, textarea', wrap).filter(x => !x.disabled && x.offsetParent);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f.at(-1).focus(); }
      else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0].focus(); }
    }
  };
  document.addEventListener('keydown', onKey);
  wrap.addEventListener('mousedown', e => { if (e.target === wrap) close(); });
  $$('[data-close]', wrap).forEach(b => b.addEventListener('click', close));
  const first = $('.modal-body input:not([type=hidden]):not([readonly]), .modal-body select, .modal-body textarea', wrap);
  setTimeout(() => (first || $('[data-close]', wrap)).focus(), 40);
  return { el: wrap, close };
}

export function confirmDialog(message, { okText = 'Delete', danger = true, title = 'Please confirm' } = {}) {
  return new Promise(resolve => {
    let done = false;
    const m = modal({
      title,
      body: `<p>${esc(message)}</p>`,
      footer: `<button class="btn" data-close>Cancel</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-ok>${esc(okText)}</button>`,
      onClose: () => { if (!done) resolve(false); },
    });
    $('[data-ok]', m.el).addEventListener('click', () => { done = true; resolve(true); m.close(); });
  });
}

export function alertDialog(title, message) {
  modal({ title, body: `<p>${esc(message)}</p>`, footer: `<button class="btn btn-primary" data-close>OK</button>` });
}

/**
 * Hand a generated file to the user: the share sheet on phones (Drive, WhatsApp…),
 * a normal download elsewhere. Returns false if the user cancelled the share sheet.
 */
export async function downloadFile(blob, name) {
  const file = new File([blob], name, { type: blob.type || 'application/octet-stream' });
  if (navigator.canShare && /Android|iPhone|iPad/i.test(navigator.userAgent) && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return true; }
    catch (e) { if (e.name === 'AbortError') return false; }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return true;
}

/** Page buttons. Wire with wirePager(root, onPage). */
export function pagerHTML(total, page, size) {
  const pages = Math.max(1, Math.ceil(total / size));
  if (pages <= 1) return '';
  const from = (page - 1) * size + 1, to = Math.min(total, page * size);
  return `<div class="pager">
    <span class="muted small">${from}–${to} of ${total.toLocaleString('en-IN')}</span>
    <div class="pager-btns">
    <button class="btn btn-sm" data-page="${page - 1}" ${page === 1 ? 'disabled' : ''}>${icon('left', 14)} Prev</button>
    <span class="small">Page ${page} of ${pages}</span>
    <button class="btn btn-sm" data-page="${page + 1}" ${page === pages ? 'disabled' : ''}>Next ${icon('right', 14)}</button></div></div>`;
}
export function wirePager(root, onPage) {
  $$('[data-page]', root).forEach(b => b.onclick = () => { onPage(+b.dataset.page); });
}

export function formData(form) {
  const out = {};
  for (const el of form.elements) {
    if (!el.name || el.type === 'button' || el.type === 'submit' || el.type === 'file') continue;
    if (el.type === 'radio') { if (el.checked) out[el.name] = el.value; continue; }
    if (el.type === 'checkbox') { out[el.name] = el.checked; continue; }
    out[el.name] = el.value.trim();
  }
  return out;
}

export function setFieldError(form, name, msg) {
  const el = form.elements[name];
  const field = el && (el.closest ? el.closest('.field') : el[0]?.closest('.field'));
  if (!field) return;
  field.classList.toggle('has-error', !!msg);
  let e = $('.field-error', field);
  if (!e) { e = document.createElement('div'); e.className = 'field-error'; e.setAttribute('role', 'alert'); field.appendChild(e); }
  e.innerHTML = msg || '';
}

// ---------- Presentation helpers ----------
export const initials = name => String(name || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase() || '?';
export function avatar(name, colour = '', size = 32) {
  return `<span class="avatar" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.36)}px;${colour ? `background:${esc(colour)};color:#fff;border-color:transparent` : ''}">${esc(initials(name))}</span>`;
}
const STATUS_CLASS = {
  'Consultation': 'st-consult', 'Design Pending': 'st-design', 'Scheduled': 'st-sched', 'In Progress': 'st-progress',
  'Completed': 'st-done', 'Cancelled': 'st-cancel',
};
export const statusPill = s => `<span class="pill ${STATUS_CLASS[s] || ''}"><i></i>${esc(s || '—')}</span>`;
export const demoTag = r => r && r.demo ? '<span class="tag-demo" title="Demonstration record, not a real transaction">Demo</span>' : '';

export function fmtTime(t) {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m || 0).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
export function fmtDay(iso) {
  if (!iso) return '';
  const d = parseDate(iso), td = parseDate(todayISO());
  const diff = Math.round((d - td) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  if (diff > 1 && diff < 7) return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: d.getFullYear() === td.getFullYear() ? undefined : 'numeric' });
}

export function delta(cur, prev, label = '') {
  if (!prev) return cur ? `<span class="delta up">New</span>${label ? ` <span class="muted">${label}</span>` : ''}` : `<span class="delta">—</span>`;
  const p = Math.round((cur - prev) / Math.abs(prev) * 100);
  return `<span class="delta ${p > 0 ? 'up' : p < 0 ? 'down' : ''}">${icon(p >= 0 ? 'up' : 'downright', 12)}${Math.abs(p)}%</span>${label ? ` <span class="muted">${label}</span>` : ''}`;
}

/** Page header: serif title, subtitle and actions. Also updates the top bar breadcrumbs. */
export function pageHead(title, { sub = '', actions = '', crumbs = null } = {}) {
  setCrumbs(crumbs || [[title]]);
  return `<header class="page-head"><div><h1>${esc(title)}</h1>${sub ? `<p class="page-sub">${sub}</p>` : ''}</div>
    ${actions ? `<div class="actions">${actions}</div>` : ''}</header>`;
}
export function setCrumbs(crumbs) {
  const el = document.getElementById('crumbs');
  if (el) {
    el.innerHTML = [['INKHOUSE', '#/home'], ...crumbs].map(([label, href], i, all) => i === all.length - 1
      ? `<span class="crumb-cur" aria-current="page">${esc(label)}</span>`
      : `<a href="${href}">${esc(label)}</a><span class="crumb-sep">${icon('right', 12)}</span>`).join('');
  }
  document.title = `${crumbs.at(-1)[0]} · INKHOUSE`;
}
export const emptyState = (title, text = '', action = '') =>
  `<div class="empty"><div class="empty-ic">${icon('sparkles', 18)}</div><b>${esc(title)}</b>${text ? `<p>${text}</p>` : ''}${action}</div>`;
export const iconBtn = (name, label, attrs = '', cls = '') =>
  `<button type="button" class="icon-btn ${cls}" aria-label="${esc(label)}" title="${esc(label)}" ${attrs}>${icon(name, 16)}</button>`;
export const iconLink = (name, label, href, cls = '') =>
  `<a class="icon-btn ${cls}" href="${href}" aria-label="${esc(label)}" title="${esc(label)}">${icon(name, 16)}</a>`;

/** Simple segmented control. */
export const seg = (items, active, attr) => `<div class="seg" role="group">${items.map(([k, l]) =>
  `<button type="button" class="seg-btn ${k === active ? 'active' : ''}" data-${attr}="${k}" aria-pressed="${k === active}">${l}</button>`).join('')}</div>`;
