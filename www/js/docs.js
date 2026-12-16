// Editorial A4 estimate & invoice, drawn on canvas pages (≈216 dpi) and packed into a PDF by pdf.js.
// Always uses the light studio palette, whatever theme the app is in.
import {
  state, getClient, clientName, getItem, paidOf, advanceOf, finalPayments, balanceOf, billedOn, workTitle, workEnd, workDays,
  fmtHours, fmtMins, studioAddressLines, addDaysISO, todayISO, slotEnd, normalizeMode, estimateBreakdown,
} from './store.js';
import { money, fmtDate, fmtTime, logoSrc } from './ui.js';
import { A4, pagesToPdf } from './pdf.js';

const S = 3;                      // pixels per point
const W = A4.w, H = A4.h, M = 42; // page size and margin in points
const FOOT = 24;                  // space kept for the page footer
const C = {
  ink: '#1C1917', ink2: '#44403C', muted: '#78716C', faint: '#A8A29E', line: '#E7E5E4', stone: '#FAF8F5',
  bronze: '#B47B56', bronzeSoft: '#F7EFE8', emerald: '#047857', emeraldSoft: '#ECFDF5', amber: '#B45309', amberSoft: '#FFFBEB',
};
const SANS = 'Inter, "Segoe UI", Arial, sans-serif';
const SERIF = 'Fraunces, Georgia, "Times New Roman", serif';

// ---------------- drawing helpers ----------------
function font(ctx, size, weight = 400, family = SANS, style = '') { ctx.font = `${style} ${weight} ${size}px ${family}`.trim(); }
function txt(ctx, s, x, y, { size = 9, weight = 400, family = SANS, color = C.ink, align = 'left', ls = 0, style = '' } = {}) {
  font(ctx, size, weight, family, style);
  ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'alphabetic';
  if ('letterSpacing' in ctx) ctx.letterSpacing = ls ? `${ls}px` : '0px';
  ctx.fillText(String(s ?? ''), x, y);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
}
function wrap(ctx, s, maxW, opts = {}) {
  font(ctx, opts.size || 9, opts.weight || 400, opts.family || SANS, opts.style || '');
  const out = [];
  for (const para of String(s ?? '').split('\n')) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) { out.push(''); continue; }
    let line = '';
    for (const w of words) {
      const t = line ? line + ' ' + w : w;
      if (ctx.measureText(t).width <= maxW || !line) line = t; else { out.push(line); line = w; }
    }
    out.push(line);
  }
  return out;
}
function rrect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function box(ctx, x, y, w, h, { fill = null, stroke = null, r = 8, lw = 0.8 } = {}) {
  rrect(ctx, x, y, w, h, r);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}
function hline(ctx, x1, x2, y, color = C.line, lw = 0.8) { ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(x2, y); ctx.stroke(); }
const label = (ctx, s, x, y, color = C.bronze, align = 'left') => txt(ctx, s.toUpperCase(), x, y, { size: 6.8, weight: 700, color, ls: 1.4, align });
const initialsOf = name => String(name || 'S').split(/\s+/).filter(w => /[A-Za-z0-9]/.test(w)).slice(0, 2).map(w => w[0]).join('').toUpperCase() || 'S';
const loadImage = src => new Promise(res => { if (!src) return res(null); const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });

class Sheet {
  constructor(head) { this.pages = []; this.head = head; this.add(); }
  add() {
    const c = document.createElement('canvas');
    c.width = Math.round(W * S); c.height = Math.round(H * S);
    const ctx = c.getContext('2d');
    ctx.scale(S, S);
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = C.bronze; ctx.fillRect(0, 0, W, 3.5);
    this.pages.push(c); this.ctx = ctx; this.y = M;
    if (this.pages.length > 1) { // continuation header
      txt(ctx, this.head.studio, M, M, { size: 11, weight: 600, family: SERIF });
      txt(ctx, `${this.head.kind} ${this.head.no} · continued`, W - M, M, { size: 8, color: C.muted, align: 'right' });
      hline(ctx, M, W - M, M + 10);
      this.y = M + 30;
    }
  }
  ensure(h) { if (this.y + h > H - M - FOOT) this.add(); return this.ctx; }
}

// ---------------- shared blocks ----------------
async function masthead(sh, d) {
  let ctx = sh.ctx, s = state.settings, y0 = M + 4;
  // Lockup: the logo is exactly as tall as the name + tagline block, from the
  // cap height of the first name line down to the baseline of the last tagline line.
  const NAME = { size: 28, weight: 600, family: SERIF }, TAG = { size: 10.5, style: 'italic' };
  const tagline = (s.tagline || '').trim() || 'Tattoo studio';
  // keep the name on one line where possible: step from 28pt down to 22pt before wrapping
  const tx0 = M + 54 + 14, room = W - M - 190 - tx0;
  for (; NAME.size > 22; NAME.size -= 1) { font(ctx, NAME.size, NAME.weight, NAME.family); if (ctx.measureText(s.studioName).width <= room) break; }
  font(ctx, NAME.size, NAME.weight, NAME.family);
  const cap = ctx.measureText('H').actualBoundingBoxAscent || NAME.size * 0.7, lead = NAME.size * 1.1;
  const block = logo => {
    const tx = M + logo + 14, maxW = W - M - 190 - tx;
    const name = wrap(ctx, s.studioName, maxW, NAME), tag = wrap(ctx, tagline, maxW, TAG);
    const h = cap + (name.length - 1) * lead + 7 + tag.length * 14;   // cap top → last tagline baseline
    return { tx, maxW, name, tag, h };
  };
  let LOGO = 56, b = block(LOGO);
  LOGO = Math.min(84, Math.max(36, b.h)); b = block(LOGO);
  if (b.h !== LOGO) { LOGO = Math.min(84, Math.max(36, b.h)); b = block(LOGO); }
  const top = y0 + Math.max(0, (LOGO - b.h) / 2);            // centre a short block against the minimum-size logo

  const img = await loadImage(logoSrc());
  if (img) {
    const k = Math.min(LOGO / img.naturalWidth, LOGO / img.naturalHeight), w = img.naturalWidth * k, h = img.naturalHeight * k;
    ctx.save(); rrect(ctx, M, y0, LOGO, LOGO, LOGO * 0.16); ctx.clip();
    ctx.drawImage(img, M + (LOGO - w) / 2, y0 + (LOGO - h) / 2, w, h); ctx.restore();
  } else {
    const cx = M + LOGO / 2, cy = y0 + LOGO / 2;
    ctx.fillStyle = C.ink; ctx.beginPath(); ctx.arc(cx, cy, LOGO / 2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = C.bronze; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.arc(cx, cy, LOGO / 2 - 4, 0, Math.PI * 2); ctx.stroke();
    txt(ctx, initialsOf(s.studioName), cx, cy + LOGO * 0.13, { size: LOGO * 0.36, weight: 600, family: SERIF, color: '#F3E3D6', align: 'center' });
  }
  const { tx, maxW } = b;
  let y = top + cap;
  b.name.forEach((l, i) => { txt(ctx, l, tx, y, NAME); if (i < b.name.length - 1) y += lead; });
  y += 7;
  for (const l of b.tag) { y += 14; txt(ctx, l, tx, y, { ...TAG, color: C.bronze }); }
  // address and contact sit under the lockup, aligned with the text
  y = Math.max(y, y0 + LOGO) + 14;
  for (const l of studioAddressLines()) for (const p of wrap(ctx, l, maxW, { size: 8 })) { txt(ctx, p, tx, y, { size: 8, color: C.ink2 }); y += 10.5; }
  const contact = [s.studioPhone ? `Tel / WhatsApp ${s.studioPhone}` : '', s.instagram ? `@${s.instagram.replace(/^@/, '')}` : ''].filter(Boolean).join('   ·   ');
  if (contact) { txt(ctx, contact, tx, y, { size: 8, weight: 500, color: C.ink2 }); y += 10.5; }
  const leftBottom = Math.max(y - 6, y0 + LOGO);

  // document badge and meta
  const R = W - M;
  font(ctx, 11.5, 700); if ('letterSpacing' in ctx) ctx.letterSpacing = '3.5px';
  const bw = ctx.measureText(d.kind).width + 26; if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  box(ctx, R - bw, y0, bw, 26, { fill: C.ink, r: 4 });
  txt(ctx, d.kind, R - bw / 2 + 1.75, y0 + 17.3, { size: 11.5, weight: 700, color: '#fff', ls: 3.5, align: 'center' });
  let my = y0 + 46;
  for (const [k, v] of d.meta) {
    txt(ctx, k, R - 172, my, { size: 7.8, color: C.muted });
    txt(ctx, v, R, my, { size: 8.6, weight: 600, align: 'right' });
    my += 13;
  }
  if (d.stamp) { // rubber stamp
    const { text, color, soft } = d.stamp;
    font(ctx, 9, 800); if ('letterSpacing' in ctx) ctx.letterSpacing = '1.6px';
    const sw = ctx.measureText(text).width + 22; if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    ctx.save(); ctx.translate(R - sw / 2 - 4, my + 14); ctx.rotate(-5 * Math.PI / 180);
    box(ctx, -sw / 2, -12, sw, 24, { fill: soft, stroke: color, r: 5, lw: 1.6 });
    box(ctx, -sw / 2 + 2.5, -9.5, sw - 5, 19, { stroke: color, r: 3.5, lw: 0.5 });
    txt(ctx, text, 0.8, 3.4, { size: 9, weight: 800, color, ls: 1.6, align: 'center' });
    ctx.restore();
    my += 34;
  }
  sh.y = Math.max(leftBottom, my) + 12;
  hline(ctx, M, R, sh.y, C.ink, 1.1);
  sh.y += 20;
}

/** Two side-by-side cards. Each: { title, lines: [{ text, bold?, big? } | { k, v }] }. */
function cards(sh, left, right) {
  let ctx = sh.ctx, gap = 14, cw = (W - 2 * M - gap) / 2, pad = 14;
  const measure = card => {
    let h = pad + 12;
    for (const l of card.lines) {
      if (l.k) h += Math.max(1, wrap(ctx, l.v, cw - 2 * pad - 92, { size: 8.6, weight: 600 }).length) * 11 + 3;
      else h += l.big ? 17 : 12;
    }
    return h + pad - 4;
  };
  const h = Math.max(measure(left), measure(right));
  ctx = sh.ensure(h + 16);
  [left, right].forEach((card, i) => {
    const x = M + i * (cw + gap), y = sh.y;
    box(ctx, x, y, cw, h, { fill: C.stone, stroke: C.line, r: 9 });
    label(ctx, card.title, x + pad, y + pad + 4);
    let cy = y + pad + 22;
    for (const l of card.lines) {
      if (l.k) {
        txt(ctx, l.k, x + pad, cy, { size: 8, color: C.muted });
        const lines = wrap(ctx, l.v, cw - 2 * pad - 92, { size: 8.6, weight: 600 });
        lines.forEach((t, j) => txt(ctx, t, x + cw - pad, cy + j * 11, { size: 8.6, weight: 600, align: 'right' }));
        cy += Math.max(1, lines.length) * 11 + 3;
      } else if (l.big) { txt(ctx, l.text, x + pad, cy + 3, { size: 12.5, weight: 600 }); cy += 17; }
      else { txt(ctx, l.text, x + pad, cy, { size: 8.6, color: C.ink2 }); cy += 12; }
    }
  });
  sh.y += h + 18;
}

/** Labelled box with bullet lines (terms, aftercare). */
function noteBox(sh, title, text, { tint = C.bronzeSoft, bar = C.bronze, extra = '' } = {}) {
  let ctx = sh.ctx, w = W - 2 * M, pad = 14, inner = w - 2 * pad - 12;
  const paras = String(text || '').split('\n').map(t => t.trim()).filter(Boolean);
  if (!paras.length && !extra) return;
  const lines = paras.map(p => wrap(ctx, p, inner, { size: 8.3 }));
  const extraLines = extra ? wrap(ctx, extra, inner + 12, { size: 8.3, style: 'italic' }) : [];
  const h = pad + 16 + lines.reduce((a, l) => a + l.length * 11 + 3, 0) + (extraLines.length ? extraLines.length * 11 + 6 : 0) + pad - 6;
  ctx = sh.ensure(h + 14);
  const y = sh.y;
  box(ctx, M, y, w, h, { fill: tint, r: 9 });
  ctx.fillStyle = bar; ctx.fillRect(M, y + 10, 2.5, h - 20);
  label(ctx, title, M + pad, y + pad + 4, bar);
  let cy = y + pad + 20;
  for (const l of lines) {
    ctx.fillStyle = bar; ctx.beginPath(); ctx.arc(M + pad + 2.5, cy - 3, 1.6, 0, Math.PI * 2); ctx.fill();
    l.forEach((t, j) => txt(ctx, t, M + pad + 12, cy + j * 11, { size: 8.3, color: C.ink2 }));
    cy += l.length * 11 + 3;
  }
  if (extraLines.length) { cy += 3; extraLines.forEach((t, j) => txt(ctx, t, M + pad, cy + j * 11, { size: 8.3, style: 'italic', color: C.ink })); }
  sh.y += h + 16;
}

function equipment(sh, w) {
  let ctx = sh.ctx;
  const needles = (w.needles || []).map(getItem).filter(Boolean), colours = (w.colours || []).map(getItem).filter(Boolean);
  if (!needles.length && !colours.length) return;
  const chips = [...needles.map(n => ({ t: n.name })), ...colours.map(c => ({ t: c.code ? `${c.name} (${c.code})` : c.name, hex: c.hex || '#999' }))];
  const maxX = W - M;
  // measure rows
  let x = M, rows = 1;
  for (const c of chips) { font(ctx, 8, 600); const cw = ctx.measureText(c.t).width + (c.hex ? 26 : 16); if (x + cw > maxX) { rows++; x = M; } x += cw + 6; }
  ctx = sh.ensure(22 + rows * 22);
  label(ctx, 'Sterile equipment used', M, sh.y);
  x = M; let y = sh.y + 9;
  for (const c of chips) {
    font(ctx, 8, 600); const cw = ctx.measureText(c.t).width + (c.hex ? 26 : 16);
    if (x + cw > maxX) { x = M; y += 22; }
    box(ctx, x, y, cw, 17, { fill: '#fff', stroke: C.line, r: 8.5 });
    if (c.hex) { ctx.fillStyle = c.hex; ctx.beginPath(); ctx.arc(x + 10, y + 8.5, 4, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,.18)'; ctx.lineWidth = 0.5; ctx.stroke(); }
    txt(ctx, c.t, x + (c.hex ? 18 : 8), y + 11.6, { size: 8, weight: 600, color: C.ink2 });
    x += cw + 6;
  }
  sh.y = y + 30;
}

function pageFooters(sh, w) {
  const s = state.settings, n = sh.pages.length;
  sh.pages.forEach((c, i) => {
    const ctx = c.getContext('2d');
    const y = H - M + 8;
    hline(ctx, M, W - M, y - 14);
    const left = [s.studioName, s.studioPhone, s.instagram ? '@' + s.instagram.replace(/^@/, '') : ''].filter(Boolean).join('  ·  ');
    txt(ctx, left, M, y, { size: 7.2, color: C.muted });
    txt(ctx, `Page ${i + 1} of ${n}`, W - M, y, { size: 7.2, color: C.muted, align: 'right' });
    if (w.demo) txt(ctx, 'DEMO RECORD — NOT A REAL TRANSACTION', W / 2, y, { size: 7.2, weight: 700, color: C.amber, align: 'center', ls: 1 });
  });
}

/** Fill {studio}, {instagram}, {owner} and {phone} in the studio's own closing text. */
function fillText(t) {
  const s = state.settings, ig = s.instagram ? '@' + s.instagram.replace(/^@/, '') : s.studioName;
  return String(t || '').replace(/\{(studio|instagram|owner|phone)\}/gi, (_, k) =>
    ({ studio: s.studioName, instagram: ig, owner: s.ownerName || s.studioName, phone: s.studioPhone || '' })[k.toLowerCase()]);
}

/** Closing note: heading + message (both editable in Studio Profile), with a sign-off or signatory line. */
function closing(sh, title, note, { sign = '', signatory = '' } = {}) {
  let ctx = sh.ctx, textW = W - 2 * M - (signatory ? 210 : 0);
  const heads = title?.trim() ? wrap(ctx, fillText(title).trim(), textW, { size: 13.5, family: SERIF, style: 'italic' }) : [];
  const notes = note?.trim() ? wrap(ctx, fillText(note).trim(), textW, { size: 8.3 }) : [];
  const h = Math.max(heads.length * 17 + notes.length * 11 + (sign ? 16 : 0), signatory ? 50 : 0);
  if (!h) return;
  ctx = sh.ensure(h + 8);
  let y = sh.y + 14;
  heads.forEach(t => { txt(ctx, t, M, y, { size: 13.5, family: SERIF, style: 'italic' }); y += 17; });
  if (heads.length) y -= 1;
  notes.forEach(t => { txt(ctx, t, M, y, { size: 8.3, color: C.muted }); y += 11; });
  if (sign) txt(ctx, sign, M, y + (notes.length ? 6 : 0), { size: 8.3, color: C.muted });
  if (signatory) {
    const ty = sh.y + 14;
    hline(ctx, W - M - 170, W - M, ty + 22, C.ink, 0.8);
    txt(ctx, 'Authorized Signatory', W - M, ty + 34, { size: 7.8, weight: 600, align: 'right' });
    txt(ctx, signatory, W - M, ty + 45, { size: 7.6, color: C.muted, align: 'right' });
  }
  sh.y += h + 18;
}

const slotText = w => w.startTime ? `${fmtTime(w.startTime)} – ${fmtTime(slotEnd(w))}` : 'To be confirmed';
const dateText = w => w.startDate ? `${fmtDate(w.startDate)}${workEnd(w) !== w.startDate ? ` – ${fmtDate(workEnd(w))}` : ''}` : 'To be confirmed';
const clientLines = c => [{ text: clientName(c), big: true }, c?.mobile ? { text: `Mobile  ${c.mobile}` } : null, c?.location ? { text: c.location } : null].filter(Boolean);

// ---------------- scope table (estimate & booking) ----------------
function scopeTable(sh, w) {
  let ctx = sh.ctx, cols = [M, M + 108, W - M - 160, W - M];
  const desc = wrap(ctx, w.description || '—', cols[2] - cols[1] - 14, { size: 8.6 });
  const cat = wrap(ctx, workTitle(w), cols[1] - cols[0] - 10, { size: 9, weight: 600 });
  const rowH = Math.max(desc.length, cat.length) * 11.5 + 18;
  ctx = sh.ensure(26 + rowH + 80);
  label(ctx, 'Scope of work', M, sh.y); sh.y += 12;
  hline(ctx, M, W - M, sh.y + 8, C.ink, 0.9);
  txt(ctx, 'CATEGORY', cols[0], sh.y + 3, { size: 6.8, weight: 700, color: C.muted, ls: 1 });
  txt(ctx, 'DESIGN DESCRIPTION & PLACEMENT', cols[1], sh.y + 3, { size: 6.8, weight: 700, color: C.muted, ls: 1 });
  txt(ctx, 'EST. TIME', cols[2] + 10, sh.y + 3, { size: 6.8, weight: 700, color: C.muted, ls: 1 });
  txt(ctx, 'EST. CHARGE', cols[3], sh.y + 3, { size: 6.8, weight: 700, color: C.muted, ls: 1, align: 'right' });
  const y = sh.y + 24;
  cat.forEach((t, j) => txt(ctx, t, cols[0], y + j * 11.5, { size: 9, weight: 600 }));
  desc.forEach((t, j) => txt(ctx, t, cols[1], y + j * 11.5, { size: 8.6, color: C.ink2 }));
  txt(ctx, fmtHours(w.estHours) || 'TBC', cols[2] + 10, y, { size: 8.6 });
  txt(ctx, money(w.estCharge), cols[3], y, { size: 9.5, weight: 600, align: 'right' });
  sh.y += 12 + rowH;
  hline(ctx, M, W - M, sh.y);
  sh.y += 18;
}

/**
 * Left: a bordered note box (title + text lines + optional itemised rows).
 * Right: a dark summary box with rows and one big total.
 */
function summaryPair(sh, left, right) {
  let ctx = sh.ctx, sumW = 228, sx = W - M - sumW, noteW = sx - M - 18;
  const textLines = (left.text || []).flatMap(t => wrap(ctx, t.s, noteW - 24, { size: 8.3, weight: t.bold ? 600 : 400 }).map(s => ({ s, bold: t.bold, color: t.color })));
  const items = left.items || [];
  const nh = 34 + items.length * 14 + (items.length && textLines.length ? 6 : 0) + textLines.length * 11 + 4;
  const rows = right.rows || [];
  const rh = 18 + rows.length * 17 + 52;
  const h = Math.max(nh, rh);
  ctx = sh.ensure(h + 16);
  const y0 = sh.y;
  box(ctx, M, y0, noteW, h, { stroke: C.line, r: 9 });
  label(ctx, left.title, M + 12, y0 + 16);
  let ly = y0 + 32;
  for (const [k, v] of items) { txt(ctx, k, M + 12, ly, { size: 8.3, color: C.ink2 }); txt(ctx, v, M + noteW - 12, ly, { size: 8.6, weight: 600, align: 'right' }); ly += 14; }
  if (items.length && textLines.length) ly += 6;
  textLines.forEach(t => { txt(ctx, t.s, M + 12, ly, { size: 8.3, weight: t.bold ? 600 : 400, color: t.color || (t.bold ? C.ink : C.ink2) }); ly += 11; });

  box(ctx, sx, y0, sumW, h, { fill: C.ink, r: 9 });
  let ry = y0 + 22;
  for (const [k, v] of rows) {
    txt(ctx, k, sx + 16, ry, { size: 8.2, color: '#D6CFC9' });
    txt(ctx, v, sx + sumW - 16, ry, { size: 9, weight: 600, color: '#fff', align: 'right' });
    ry += 17;
  }
  if (rows.length) { ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 0.7; ctx.beginPath(); ctx.moveTo(sx + 16, ry - 8); ctx.lineTo(sx + sumW - 16, ry - 8); ctx.stroke(); }
  const ty = y0 + h - 16;
  txt(ctx, right.totalLabel, sx + 16, ty - 26, { size: 7, weight: 700, color: '#D9C2B0', ls: 1.4 });
  txt(ctx, right.total, sx + sumW - 16, ty, { size: 21, weight: 700, color: '#fff', align: 'right' });
  sh.y += h + 18;
}

/** Estimate total breakdown: area, rate, actual price, offer (and any hand adjustment). Only when an area was entered. */
function areaRows(w) {
  const p = estimateBreakdown(w);
  if (!(p.area > 0)) return [];
  const rows = [['Tattoo area', `${p.area} ${p.unit}`]];
  if (!p.actual) return rows;
  rows.push([`Rate per ${p.unit}`, money(p.rate)], ['Actual price', money(p.actual)]);
  if (p.discount > 0) rows.push([`Discount / Offer${p.pct ? ` (${p.offerLabel})` : ''}`, '− ' + money(p.discount)]);
  const adj = (+w.estCharge || 0) - p.calc; // the artist rounded or changed the quote by hand
  if (adj) rows.push(['Adjustment', (adj > 0 ? '+ ' : '− ') + money(Math.abs(adj))]);
  return rows;
}

const upiLine = (s, what) => s.upiId ? [{ s: `UPI for ${what}: ${s.upiId}`, bold: true }] : [];

// ---------------- estimate ----------------
export async function renderEstimate(w) {
  await fontsReady();
  const s = state.settings, c = getClient(w.clientId) || w._client;
  const issued = w.estimateDate || todayISO(), valid = +s.estimateValidDays || 7;
  const sh = new Sheet({ studio: s.studioName, kind: 'Estimate', no: w.estimateNo });
  await masthead(sh, {
    kind: 'ESTIMATE',
    meta: [['Estimate No.', w.estimateNo || '—'], ['Date', fmtDate(issued)], ['Valid until', `${fmtDate(addDaysISO(issued, valid))} (${valid} days)`]],
  });
  cards(sh,
    { title: 'Prepared for', lines: clientLines(c) },
    { title: 'Estimate summary', lines: [{ k: 'Category', v: workTitle(w) }, { k: 'Est. duration', v: fmtHours(w.estHours) || 'To be confirmed' }, { k: 'Preferred date', v: w.startDate ? dateText(w) : 'To be scheduled' }] });
  scopeTable(sh, w);
  summaryPair(sh,
    { title: 'Booking & advance', text: [{ s: 'A booking advance confirms your appointment and is adjusted against the final bill. The final price may change if the design, size or placement changes.' }, ...upiLine(s, 'advance')] },
    { rows: areaRows(w), totalLabel: 'TOTAL ESTIMATED COST', total: money(w.estCharge) });
  noteBox(sh, 'Studio terms', s.estimateTerms);
  closing(sh, s.estimateClosingTitle, s.estimateClosingNote, { sign: `— ${s.ownerName || s.studioName}, ${s.studioName}` });
  pageFooters(sh, w);
  return sh.pages;
}

// ---------------- booking / advance receipt ----------------
export async function renderBooking(w) {
  await fontsReady();
  const s = state.settings, c = getClient(w.clientId) || w._client;
  const advs = (w.payments || []).filter(p => p.type === 'advance' && +p.amount > 0), adv = advanceOf(w);
  const issued = w.bookingDate || todayISO();
  const sh = new Sheet({ studio: s.studioName, kind: 'Booking', no: w.bookingNo });
  const meta = [['Booking No.', w.bookingNo || '—'], ['Issued', fmtDate(issued)]];
  if (w.estimateNo) meta.push(['Estimate ref.', w.estimateNo]);
  await masthead(sh, {
    kind: adv > 0 ? 'ADVANCE RECEIPT' : 'BOOKING',
    meta,
    stamp: { text: 'SLOT CONFIRMED', color: C.bronze, soft: C.bronzeSoft },
  });
  const appt = [{ k: 'Date', v: dateText(w) }, { k: 'Time slot', v: slotText(w) }, { k: 'Est. duration', v: (fmtHours(w.estHours) || 'To be confirmed') + (workDays(w) > 1 ? ` · ${workDays(w)} days` : '') }];
  const rs = w.reschedules || [];
  if (rs.length) appt.push({ k: 'Rescheduled', v: `${rs.length}x · was ${fmtDate(rs.at(-1).startDate)}` });
  cards(sh, { title: 'Booked for', lines: clientLines(c) }, { title: 'Appointment', lines: appt });
  scopeTable(sh, w);
  const rest = Math.max(0, (+w.estCharge || 0) - adv);
  if (adv > 0) {
    summaryPair(sh,
      { title: 'Advance received', items: advs.map(p => [`${normalizeMode(p.mode)} · ${fmtDate(p.date)}`, money(p.amount)]),
        text: [{ s: `The advance is adjusted against your final bill. The remaining ${money(rest)} (estimated) is payable on the day of the session.` }, ...upiLine(s, 'the balance')] },
      { rows: [['Estimated charge', money(w.estCharge)], ['Advance paid', '− ' + money(adv)]], totalLabel: 'BALANCE AT SESSION', total: money(rest) });
  } else {
    summaryPair(sh,
      { title: 'Your booking', text: [{ s: 'Your slot is reserved. The full amount is payable on the day of the session, and the final price may change if the design changes.' }, ...upiLine(s, 'payments')] },
      { rows: [], totalLabel: 'TOTAL ESTIMATED COST', total: money(w.estCharge) });
  }
  noteBox(sh, 'Before your session', 'Eat a proper meal and stay hydrated. Avoid alcohol for 24 hours before the session.\nWear comfortable clothing that gives easy access to the placement.\nPlease arrive 10 minutes early. Message us on WhatsApp if you need to change the slot.');
  noteBox(sh, 'Studio terms', s.estimateTerms);
  closing(sh, s.estimateClosingTitle, s.estimateClosingNote, { sign: `— ${s.ownerName || s.studioName}, ${s.studioName}` });
  pageFooters(sh, w);
  return sh.pages;
}

// ---------------- invoice ----------------
/** "UPI: ₹1,000 | CASH: ₹2,500" */
export function modeSplit(w) {
  const t = {};
  for (const p of w.payments || []) if (+p.amount) t[normalizeMode(p.mode)] = (t[normalizeMode(p.mode)] || 0) + (p.type === 'refund' ? -1 : 1) * +p.amount;
  return Object.entries(t).filter(([, v]) => v).map(([k, v]) => `${k}: ${money(v)}`).join(' | ');
}

export async function renderInvoice(w) {
  await fontsReady();
  const s = state.settings, c = getClient(w.clientId) || w._client, paid = paidOf(w), bal = balanceOf(w), adv = advanceOf(w);
  const billed = billedOn(w);
  const sh = new Sheet({ studio: s.studioName, kind: 'Invoice', no: w.invoiceNo });
  const split = modeSplit(w);
  await masthead(sh, {
    kind: 'INVOICE',
    meta: [['Invoice No.', w.invoiceNo || '—'], ['Billing date', fmtDate(billed)], ['Paid via', [...new Set((w.payments || []).map(p => normalizeMode(p.mode)))].join(' + ') || '—']],
    stamp: bal ? { text: 'BALANCE DUE', color: C.amber, soft: C.amberSoft } : { text: 'PAID IN FULL', color: C.emerald, soft: C.emeraldSoft },
  });
  cards(sh,
    { title: 'Billed to', lines: clientLines(c) },
    { title: 'Session summary', lines: [{ k: 'Category', v: workTitle(w) }, { k: 'Work date', v: dateText(w) }, { k: 'Actual time taken', v: fmtMins(w.actualMins) || '—' }] });
  equipment(sh, w);

  // service line
  let ctx = sh.ctx;
  const desc = wrap(ctx, w.description || 'Custom tattoo work', W - 2 * M - 150, { size: 8.6 });
  const rowH = 14 + desc.length * 11.5 + 12;
  ctx = sh.ensure(24 + rowH + 120);
  hline(ctx, M, W - M, sh.y + 8, C.ink, 0.9);
  txt(ctx, 'DESCRIPTION OF TATTOO WORK', M, sh.y + 3, { size: 6.8, weight: 700, color: C.muted, ls: 1 });
  txt(ctx, 'AMOUNT', W - M, sh.y + 3, { size: 6.8, weight: 700, color: C.muted, ls: 1, align: 'right' });
  const y = sh.y + 25;
  txt(ctx, `${workTitle(w)} — custom tattoo session`, M, y, { size: 9.2, weight: 600 });
  txt(ctx, money(w.charge), W - M, y, { size: 9.5, weight: 600, align: 'right' });
  desc.forEach((t, j) => txt(ctx, t, M, y + 14 + j * 11.5, { size: 8.6, color: C.ink2 }));
  sh.y += 12 + rowH;
  hline(ctx, M, W - M, sh.y);
  sh.y += 16;

  // payment details (left) + itemised summary (right)
  const sumW = 252, sx = W - M - sumW, pw = sx - M - 16;
  const rows = [['Total service charge', money(w.charge), '']];
  if (+w.discount > 0) rows.push(['Discount', '− ' + money(w.discount), '']);
  if (adv > 0) rows.push(['Advance paid', '− ' + money(adv), (w.payments || []).filter(p => p.type === 'advance').map(p => `${normalizeMode(p.mode)} · ${fmtDate(p.date)}`).join(', ')]);
  for (const p of finalPayments(w)) rows.push([`Payment · ${normalizeMode(p.mode)}`, (p.type === 'refund' ? '+ ' : '− ') + money(p.amount), fmtDate(p.date)]);
  const pay = [];
  if (split) pay.push(['Payment split', split]);
  pay.push(['Total paid', money(paid)]);
  if (s.upiId) pay.push(['Studio UPI ID', s.upiId]);
  const dueText = bal ? wrap(ctx, `Please pay the balance of ${money(bal)}${w.balanceDueDate ? ` by ${fmtDate(w.balanceDueDate)}` : ''}${s.upiId ? ' to the UPI ID above' : ''}.`, pw - 24, { size: 7.8, weight: 600 }) : [];
  const extra = s.paymentNote ? wrap(ctx, s.paymentNote, pw - 24, { size: 8 }) : [];
  const splitLines = split ? wrap(ctx, split, pw - 24 - 70, { size: 8.6, weight: 600 }) : [];
  const ph = 30 + (pay.length + Math.max(0, splitLines.length - 1)) * 14 + dueText.length * 11 + extra.length * 10.5 + 10;
  const rowsH = rows.reduce((a, r) => a + (r[2] ? 25 : 18), 0);
  const sumH = 12 + rowsH + 6 + 48 + (bal && w.balanceDueDate ? 16 : 0);
  ctx = sh.ensure(Math.max(ph, sumH) + 16);
  box(ctx, M, sh.y, pw, ph, { stroke: C.line, r: 9 });
  label(ctx, 'Payment details', M + 12, sh.y + 16);
  let py = sh.y + 32;
  for (const [k, v] of pay) {
    txt(ctx, k, M + 12, py, { size: 8, color: C.muted });
    const lines = k === 'Payment split' ? splitLines : [v];
    lines.forEach((t, j) => txt(ctx, t, M + pw - 12, py + j * 14, { size: 8.6, weight: 600, align: 'right' }));
    py += lines.length * 14;
  }
  dueText.forEach(t => { txt(ctx, t, M + 12, py + 2, { size: 7.8, weight: 600, color: C.amber }); py += 11; });
  if (dueText.length) py += 4;
  extra.forEach((t, j) => txt(ctx, t, M + 12, py + j * 10.5, { size: 8, color: C.ink2 }));

  let sy = sh.y + 12;
  for (const [k, v, sub] of rows) {
    txt(ctx, k, sx + 4, sy + 6, { size: 8.6, color: C.ink2 }); txt(ctx, v, W - M - 4, sy + 6, { size: 9.2, weight: 600, align: 'right' });
    if (sub) txt(ctx, sub, sx + 4, sy + 17, { size: 7.2, color: C.muted });
    sy += sub ? 25 : 18; hline(ctx, sx, W - M, sy - 4);
  }
  sy += 6;
  box(ctx, sx, sy, sumW, 44, { fill: bal ? C.ink : C.emerald, r: 9 });
  txt(ctx, 'BALANCE DUE', sx + 14, sy + 27, { size: 7.4, weight: 700, color: bal ? '#F3D9C4' : '#D1FAE5', ls: 1.4 });
  txt(ctx, money(bal), W - M - 14, sy + 30, { size: 19, weight: 700, color: '#fff', align: 'right' });
  if (bal && w.balanceDueDate) txt(ctx, `Promised by ${fmtDate(w.balanceDueDate)}`, W - M - 4, sy + 58, { size: 8, weight: 600, color: C.amber, align: 'right' });
  sh.y += Math.max(ph, sumH) + 14;

  noteBox(sh, 'Tattoo aftercare guide', s.aftercareText, { extra: w.note ? `Artist's note: ${w.note}` : '' });
  closing(sh, s.invoiceClosingTitle, s.invoiceClosingNote, { signatory: `${s.ownerName ? s.ownerName + ', ' : ''}${s.studioName}` });
  pageFooters(sh, w);
  return sh.pages;
}

// ---------------- transaction log report ----------------
/** Cut text to fit a column, with an ellipsis. */
function fit(ctx, t, maxW, opts) {
  font(ctx, opts.size || 9, opts.weight || 400);
  t = String(t ?? '');
  if (ctx.measureText(t).width <= maxW) return t;
  while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
  return t + '…';
}

/**
 * A4 report of the (filtered) transaction log.
 * d: { rows: [{ date, client, work, ref, stage, mode, signed }], from, to, periodLabel, filters: [[label, value]], byMode: [[mode, amount, count]] }
 */
export async function renderTxReport(d) {
  await fontsReady();
  const s = state.settings, total = d.rows.reduce((a, r) => a + r.signed, 0);
  const period = d.from === d.to ? fmtDate(d.from) : `${fmtDate(d.from)} – ${fmtDate(d.to)}`;
  const sh = new Sheet({ studio: s.studioName, kind: 'Transaction log', no: period });
  await masthead(sh, {
    kind: 'TRANSACTION LOG',
    meta: [['Period', period], ['Generated', fmtDate(todayISO())], ['Entries', String(d.rows.length)]],
  });

  // filter summary + totals by mode
  cards(sh,
    { title: 'Report filters', lines: d.filters.map(([k, v]) => ({ k, v })) },
    { title: 'Collected by mode', lines: d.byMode.map(([mo, amt, n]) => ({ k: `${mo} (${n})`, v: money(amt) })) });

  // table
  const cols = { date: M, client: M + 64, work: M + 186, stage: M + 318, mode: M + 402, amt: W - M };
  const widths = { client: 116, work: 126, stage: 80, mode: 70 };
  const header = () => {
    const ctx = sh.ctx;
    hline(ctx, M, W - M, sh.y + 8, C.ink, 0.9);
    const h = (t, x, align = 'left') => txt(ctx, t, x, sh.y + 3, { size: 6.8, weight: 700, color: C.muted, ls: 1, align });
    h('DATE', cols.date); h('CLIENT', cols.client); h('WORK', cols.work); h('STAGE', cols.stage); h('MODE', cols.mode); h('AMOUNT', cols.amt, 'right');
    sh.y += 22;
  };
  let ctx = sh.ensure(60);
  label(ctx, 'Transactions', M, sh.y); sh.y += 14;
  header();
  const ROW = 24;
  d.rows.forEach((r, i) => {
    if (sh.y + ROW > H - M - FOOT - 4) { sh.add(); header(); }
    ctx = sh.ctx;
    if (i % 2 === 1) { ctx.fillStyle = C.stone; ctx.fillRect(M, sh.y - 12, W - 2 * M, ROW - 2); }
    txt(ctx, fmtDate(r.date), cols.date + 2, sh.y, { size: 8.2, color: C.ink2 });
    txt(ctx, fit(ctx, r.client, widths.client - 8, { size: 8.4, weight: 600 }), cols.client, sh.y, { size: 8.4, weight: 600 });
    txt(ctx, fit(ctx, r.work, widths.work - 8, { size: 8.2 }), cols.work, sh.y, { size: 8.2, color: C.ink2 });
    if (r.ref) txt(ctx, fit(ctx, r.ref, widths.work - 8, { size: 6.8 }), cols.work, sh.y + 8.5, { size: 6.8, color: C.faint });
    txt(ctx, r.stage, cols.stage, sh.y, { size: 8, weight: 600, color: r.stage === 'Advance' ? '#3B6FB6' : r.stage === 'Refund' ? C.amber : C.emerald });
    txt(ctx, r.mode, cols.mode, sh.y, { size: 8, color: C.ink2 });
    txt(ctx, `${r.signed < 0 ? '− ' : ''}${money(Math.abs(r.signed))}`, cols.amt - 2, sh.y, { size: 8.8, weight: 600, align: 'right' });
    sh.y += ROW;
  });
  if (!d.rows.length) { txt(ctx, 'No transactions match these filters.', M, sh.y + 4, { size: 9, color: C.muted }); sh.y += 24; }
  hline(sh.ctx, M, W - M, sh.y - 10);

  // grand total
  ctx = sh.ensure(70);
  const bw = 250, bx = W - M - bw, by = sh.y + 6;
  box(ctx, bx, by, bw, 48, { fill: C.ink, r: 9 });
  txt(ctx, 'GRAND TOTAL COLLECTED', bx + 16, by + 20, { size: 7, weight: 700, color: '#D9C2B0', ls: 1.4 });
  txt(ctx, `${d.rows.length} transaction${d.rows.length === 1 ? '' : 's'}`, bx + 16, by + 34, { size: 7.6, color: '#D6CFC9' });
  txt(ctx, money(total), bx + bw - 16, by + 32, { size: 19, weight: 700, color: '#fff', align: 'right' });
  wrap(ctx, 'Amounts are payments recorded in the app for the period and filters shown. Refunds are subtracted.', bx - M - 20, { size: 7.4 })
    .forEach((l, i) => txt(ctx, l, M, by + 20 + i * 10, { size: 7.4, color: C.muted }));
  sh.y = by + 64;

  pageFooters(sh, { demo: d.rows.some(r => r.demo) });
  const pages = sh.pages;
  const name = `Transaction-Log_${d.from}_to_${d.to}.pdf`;
  const blob = await pagesToPdf(pages, { title: `${s.studioName} Transaction Log ${period}`, author: s.studioName });
  return { pages, blob, name, total };
}

let fontsLoaded = null;
function fontsReady() {
  if (!document.fonts) return Promise.resolve();
  fontsLoaded ||= Promise.all(['400 10px Inter', '500 10px Inter', '600 10px Inter', '700 10px Inter', '800 10px Inter', '600 20px Fraunces', '500 14px Fraunces']
    .map(f => document.fonts.load(f).catch(() => null))).then(() => null);
  return Promise.race([fontsLoaded, new Promise(r => setTimeout(r, 2500))]);
}

export const DOC_TITLE = { estimate: 'Estimate', booking: 'Booking', invoice: 'Invoice' };
const DOC_NO = { estimate: 'estimateNo', booking: 'bookingNo', invoice: 'invoiceNo' };
/** kind: 'estimate' | 'booking' | 'invoice' */
export async function buildPdf(w, kind) {
  const pages = kind === 'invoice' ? await renderInvoice(w) : kind === 'booking' ? await renderBooking(w) : await renderEstimate(w);
  const s = state.settings, no = w[DOC_NO[kind]], title = kind === 'booking' && advanceOf(w) > 0 ? 'Advance-Receipt' : DOC_TITLE[kind];
  const name = `${no || title}_${clientName(getClient(w.clientId) || w._client).replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'client'}.pdf`;
  const blob = await pagesToPdf(pages, { title: `${s.studioName} ${title.replace('-', ' ')} ${no || ''}`.trim(), author: s.studioName });
  return { pages, blob, name };
}
