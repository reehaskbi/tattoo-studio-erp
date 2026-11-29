// Small UI helpers: escaping, formatting, toasts, modals, confirm.
import { state } from './store.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

export function money(n) {
  const v = Number(n) || 0;
  return (state.settings.currency || '') + v.toLocaleString('en-IN', { maximumFractionDigits: 2 });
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
  const d = parseDate(iso);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

/** Parse 'YYYY-MM-DD' as a local date (not UTC). */
export function parseDate(iso) {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function toISODate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function toast(msg, type = 'ok') {
  const host = $('#toasts');
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = msg;
  host.appendChild(el);
  setTimeout(() => el.classList.add('out'), 2600);
  setTimeout(() => el.remove(), 3000);
}

/** Open a modal. Returns { el, close }. `onClose` runs when dismissed. */
export function modal({ title, body, footer = '', wide = false, onClose }) {
  const wrap = document.createElement('div');
  wrap.className = 'modal-backdrop';
  wrap.innerHTML = `
    <div class="modal ${wide ? 'modal-wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="modal-head"><h3>${esc(title)}</h3><button class="icon-btn" data-close aria-label="Close">✕</button></div>
      <div class="modal-body">${body}</div>
      ${footer ? `<div class="modal-foot">${footer}</div>` : ''}
    </div>`;
  document.body.appendChild(wrap);
  const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey); onClose && onClose(); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  wrap.addEventListener('mousedown', e => { if (e.target === wrap) close(); });
  $$('[data-close]', wrap).forEach(b => b.addEventListener('click', close));
  const first = $('input, select, textarea', wrap);
  if (first) setTimeout(() => first.focus(), 30);
  return { el: wrap, close };
}

export function confirmDialog(message, { okText = 'Delete', danger = true } = {}) {
  return new Promise(resolve => {
    let done = false;
    const m = modal({
      title: 'Please confirm',
      body: `<p>${esc(message)}</p>`,
      footer: `<button class="btn" data-close>Cancel</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-ok>${esc(okText)}</button>`,
      onClose: () => { if (!done) resolve(false); },
    });
    $('[data-ok]', m.el).addEventListener('click', () => { done = true; m.close(); resolve(true); });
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
    <button class="btn btn-sm" data-page="1" ${page === 1 ? 'disabled' : ''} aria-label="First page">«</button>
    <button class="btn btn-sm" data-page="${page - 1}" ${page === 1 ? 'disabled' : ''}>‹ Prev</button>
    <span class="small">Page ${page} / ${pages}</span>
    <button class="btn btn-sm" data-page="${page + 1}" ${page === pages ? 'disabled' : ''}>Next ›</button>
    <button class="btn btn-sm" data-page="${pages}" ${page === pages ? 'disabled' : ''} aria-label="Last page">»</button></div>`;
}
export function wirePager(root, onPage) {
  $$('[data-page]', root).forEach(b => b.onclick = () => { onPage(+b.dataset.page); });
}

export function formData(form) {
  const out = {};
  for (const el of form.elements) {
    if (!el.name || el.type === 'button' || el.type === 'submit') continue;
    out[el.name] = el.value.trim();
  }
  return out;
}

export function setFieldError(form, name, msg) {
  const el = form.elements[name];
  const field = el && el.closest('.field');
  if (!field) return;
  field.classList.toggle('has-error', !!msg);
  let e = $('.field-error', field);
  if (!e) { e = document.createElement('div'); e.className = 'field-error'; field.appendChild(e); }
  e.innerHTML = msg || '';
}
