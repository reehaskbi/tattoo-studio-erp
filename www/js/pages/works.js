// Works: 3-stage workflow (Enquiry / Estimate → Scheduled → Completed) with advance, split payments,
// discount, balance due date, rescheduling, and a stage-aware PDF (estimate / booking / invoice).
import {
  state, getClient, clientName, getWork, saveWork, deleteWork, getImage, paidOf, advanceOf, finalPayments, balanceOf, amountOf,
  workTitle, workEnd, workDays, needlesList, coloursList, stockState, daysBetween, todayISO, addDaysISO, thumbOf, isOverdue,
  rescheduleWork, master, slotEnd, STATUSES, STATUS_LONG, paymentModes, modeChoices, normalizeMode, cancelWork, restoreWork, cancelBadge, CANCEL_BY,
  payStage, voidPayment, editPayment, netChargeOf, estimateBreakdown,
} from '../store.js';
import {
  $, $$, esc, money, fmtDay, fmtDate, fmtTime, pageHead, iconBtn, emptyState, confirmDialog, toast, statusPill, seg, setFieldError,
  avatar, modal, categoryOptions, wireCustomCategory,
} from '../ui.js';
import { icon } from '../icons.js';
import { cropImage } from '../cropper.js';
import { openWhatsApp } from '../whatsapp.js';
import { openClientForm } from '../clientform.js';

const ui = { scope: 'latest', status: 'all', cat: 'all' };
const DOC_LABEL = { estimate: 'Estimate', scheduled: 'Booking', completed: 'Invoice', cancelled: 'Estimate' };

// ====================== List ======================
export function renderWorks(root) {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  if (params.get('status')) { ui.status = params.get('status'); ui.scope = 'all'; }
  if (params.get('due')) { ui.scope = 'due'; ui.status = 'all'; }
  if (params.toString()) history.replaceState(null, '', '#/works');
  const done = state.works.filter(w => w.status === 'completed').length;
  const dueCount = state.works.filter(w => balanceOf(w) > 0).length;
  const cats = [...new Set([...master('tattooCategories'), ...state.works.map(w => w.category).filter(Boolean)])];
  root.innerHTML = `
    ${pageHead('Works', { sub: 'Estimates, bookings and finished tattoos.', actions: `<a class="btn btn-primary" href="#/works/new">${icon('plus', 16)} Add Work</a>` })}
    <div class="strip">
      <div class="strip-kpi"><span class="kpi-ic">${icon('brush', 18)}</span><div><b>${done.toLocaleString('en-IN')}</b><span>Total works done</span></div></div>
      <div class="strip-kpi"><span class="kpi-ic">${icon('calendar', 18)}</span><div><b>${state.works.filter(w => w.status === 'scheduled').length}</b><span>Scheduled</span></div></div>
      <div class="strip-kpi"><span class="kpi-ic">${icon('receipt', 18)}</span><div><b>${state.works.filter(w => w.status === 'estimate').length}</b><span>Estimates</span></div></div>
    </div>
    <div class="filters">
      ${seg([['latest', 'Latest 10'], ['all', 'All Works'], ['due', `Balance Due${dueCount ? ` <span class="seg-n">${dueCount}</span>` : ''}`]], ui.scope, 'scope')}
      <div class="chips-scroll" role="group" aria-label="Status">${[['all', 'All'], ['estimate', 'Estimate'], ['scheduled', 'Scheduled'], ['completed', 'Completed'], ['cancelled', 'Cancelled']]
        .map(([k, l]) => `<button type="button" class="fchip ${ui.status === k ? 'on' : ''}" data-status="${k}" aria-pressed="${ui.status === k}">${l}</button>`).join('')}</div>
      <select data-cat aria-label="Category"><option value="all">All categories</option>${cats.map(c => `<option ${ui.cat === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
    </div>
    <div class="work-list" data-list></div>`;

  const paint = () => {
    let list = state.works.filter(w => (ui.status === 'all' || w.status === ui.status) && (ui.cat === 'all' || w.category === ui.cat));
    if (ui.scope === 'due') list = list.filter(w => balanceOf(w) > 0).sort((a, b) => (a.balanceDueDate || '9999').localeCompare(b.balanceDueDate || '9999'));
    const total = list.length;
    if (ui.scope === 'latest') list = list.slice(0, 10);
    $('[data-list]', root).innerHTML = list.length
      ? list.map(card).join('') + (ui.scope === 'latest' && total > 10 ? `<button class="btn btn-block" data-more>Show all ${total} works</button>` : '')
      : ui.scope === 'due' ? emptyState('No balances due', 'Every completed work is paid in full.')
        : emptyState(state.works.length ? 'No works match these filters' : 'No works yet', state.works.length ? 'Try another status or category.' : 'Add an enquiry, estimate or booking.',
          `<a class="btn btn-primary btn-sm" href="#/works/new">${icon('plus', 15)} Add Work</a>`);
    $$('[data-wa]', root).forEach(b => b.onclick = () => openWhatsApp(getWork(b.dataset.wa), { onDone: paint }));
    $$('[data-resched]', root).forEach(b => b.onclick = () => openReschedule(getWork(b.dataset.resched), () => renderWorks(root)));
    $$('[data-cancel-work]', root).forEach(b => b.onclick = () => openCancel(getWork(b.dataset.cancelWork), () => renderWorks(root)));
    $$('[data-del]', root).forEach(b => b.onclick = async () => {
      const w = getWork(b.dataset.del);
      const paid = paidOf(w);
      if (!(await confirmDialog(`Delete this ${workTitle(w).toLowerCase()} for ${clientName(getClient(w.clientId))}?${paid ? ` Its ${money(paid)} in payments will be removed from revenue.` : ''}`))) return;
      await deleteWork(w.id); toast('Work deleted'); renderWorks(root);
    });
    const more = $('[data-more]', root); if (more) more.onclick = () => { ui.scope = 'all'; renderWorks(root); };
  };
  $$('[data-scope]', root).forEach(b => b.onclick = () => { ui.scope = b.dataset.scope; renderWorks(root); });
  $$('[data-status]', root).forEach(b => b.onclick = () => { ui.status = b.dataset.status; renderWorks(root); });
  $('[data-cat]', root).onchange = e => { ui.cat = e.target.value; paint(); };
  paint();
}

export function dueBadge(w) {
  const bal = balanceOf(w);
  if (!bal) return '';
  return `<span class="badge ${isOverdue(w) ? 'overdue' : 'warn'}" title="${isOverdue(w) ? 'Promised date has passed' : 'Balance due'}">${icon('alert', 12)} Due: ${money(bal)}${w.balanceDueDate ? ` (${fmtDay(w.balanceDueDate)})` : ''}</span>`;
}
export const cancelledBadge = w => w.status === 'cancelled'
  ? `<span class="badge cancelled" title="${esc(CANCEL_BY[w.cancel?.by] || CANCEL_BY.party)}${w.cancel?.note ? ` · ${esc(w.cancel.note)}` : ''}">${icon('ban', 12)} ${cancelBadge(w)}</span>` : '';
export const reschedBadge = w => (w.reschedules || []).length ? `<span class="badge resched" title="Rescheduled ${w.reschedules.length} time${w.reschedules.length > 1 ? 's' : ''}">${icon('repeat', 12)} Rescheduled ${w.reschedules.length}x</span>` : '';

function card(w) {
  const c = getClient(w.clientId), th = thumbOf(w);
  const when = w.startDate ? `${fmtDay(w.startDate)}${workDays(w) > 1 ? ` → ${fmtDay(workEnd(w))}` : ''}${w.startTime ? ` · ${fmtTime(w.startTime)}${slotEnd(w) ? `–${fmtTime(slotEnd(w))}` : ''}` : ''}` : 'Not scheduled yet';
  const adv = advanceOf(w);
  const live = w.status !== 'cancelled';
  return `<article class="wcard${live ? '' : ' is-cancelled'}">
    <a class="wthumb" href="#/works/edit/${w.id}" aria-label="Open work">${th ? `<img src="${th}" alt="" loading="lazy">` : icon('image', 22)}${w.finalThumb ? '<span class="wthumb-tag">Final</span>' : ''}</a>
    <div class="wmain">
      <a class="wtitle" href="#/works/edit/${w.id}">${esc(workTitle(w))}</a>
      <div class="wmeta"><span>${icon('user', 13)}${esc(clientName(c))}${c?.location ? ` · ${esc(c.location)}` : ''}</span><span>${icon('calendar', 13)}${when}</span></div>
      <div class="wbadges">${live ? statusPill(w.status) : cancelledBadge(w)}${reschedBadge(w)}${dueBadge(w)}${w.status === 'scheduled' && adv ? `<span class="badge ok">Adv ${money(adv)}</span>` : ''}</div>
    </div>
    <div class="wside">
      <div class="wamt"><b>${money(amountOf(w))}</b>${w.status === 'completed' && amountOf(w) && !balanceOf(w) ? '<span class="badge ok">Paid</span>' : w.status !== 'completed' && amountOf(w) ? `<span class="small muted">${live ? 'quoted' : 'was quoted'}</span>` : ''}</div>
      <div class="wact">
        ${live ? `<button type="button" class="btn btn-sm btn-wa" data-wa="${w.id}" title="Preview & share the ${DOC_LABEL[w.status].toLowerCase()} PDF">${icon('whatsapp', 15)}<span><span class="wide-only">Preview &amp; </span>Share PDF</span></button>` : ''}
        ${w.status === 'scheduled' ? `<button type="button" class="btn btn-sm" data-resched="${w.id}" title="Move to a new date or time">${icon('repeat', 15)}<span class="wide-only">Reschedule</span></button>` : ''}
        ${w.status === 'estimate' || w.status === 'scheduled' ? iconBtn('ban', 'Cancel work', `data-cancel-work="${w.id}"`, 'danger') : ''}
        <a class="icon-btn" href="#/works/edit/${w.id}" aria-label="Edit work" title="Edit">${icon('edit', 16)}</a>
        ${iconBtn('trash', 'Delete work', `data-del="${w.id}"`, 'danger')}
      </div>
    </div>
  </article>`;
}

// ====================== Reschedule ======================
export function openReschedule(w, done) {
  if (!w) return;
  const days = Math.max(1, workDays(w));
  const hist = w.reschedules || [];
  const m = modal({
    title: 'Reschedule appointment',
    subtitle: `${esc(workTitle(w))} · ${esc(clientName(getClient(w.clientId)))}`,
    body: `<form class="form" data-f novalidate>
      <div class="resched-now">${icon('calendar', 16)}<div><span class="small muted">Currently</span><b>${w.startDate ? `${fmtDate(w.startDate)}${days > 1 ? ` – ${fmtDate(workEnd(w))}` : ''}` : 'No date'}${w.startTime ? ` · ${fmtTime(w.startTime)}${slotEnd(w) ? ` – ${fmtTime(slotEnd(w))}` : ''}` : ''}</b></div></div>
      <div class="grid-2">
        <div class="field"><label for="r-start">New start date <em>*</em></label><input id="r-start" type="date" name="startDate" value="${esc(w.startDate || todayISO())}"></div>
        <div class="field"><label for="r-end">New end date</label><input id="r-end" type="date" name="endDate" value="${esc(workEnd(w) || w.startDate || todayISO())}"></div>
        <div class="field"><label for="r-st">Start time</label><input id="r-st" type="time" name="startTime" value="${esc(w.startTime || '')}"></div>
        <div class="field"><label for="r-et">End time</label><input id="r-et" type="time" name="endTime" value="${esc(w.endTime || '')}"></div>
      </div>
      <div class="field"><label for="r-why">Reason (optional)</label><input id="r-why" name="reason" placeholder="Client request, studio closed…" autocomplete="off"></div>
      ${hist.length ? `<div class="resched-hist"><span class="sec-title">Previous dates · rescheduled ${hist.length}x</span>${hist.slice().reverse().map((h, i) => `<div class="rh-row"><span class="rh-n">${hist.length - i}</span><span><b>${h.startDate ? fmtDate(h.startDate) : 'No date'}${h.endDate && h.endDate !== h.startDate ? ` – ${fmtDate(h.endDate)}` : ''}${h.startTime ? ` · ${fmtTime(h.startTime)}` : ''}</b><span class="small muted">Moved on ${fmtDate(h.at.slice(0, 10))}${h.reason ? ` · ${esc(h.reason)}` : ''}</span></span></div>`).join('')}</div>` : ''}
    </form>`,
    footer: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" data-ok>${icon('repeat', 16)} Reschedule${hist.length ? ` (${hist.length + 1}x)` : ''}</button>`,
  });
  const f = $('[data-f]', m.el), el = n => f.elements[n];
  el('startDate').onchange = () => { if (el('startDate').value) el('endDate').value = addDaysISO(el('startDate').value, days - 1); };
  const ok = async () => {
    const s = el('startDate').value;
    setFieldError(f, 'startDate', s ? '' : 'Choose the new date');
    if (!s) return;
    const same = s === w.startDate && (el('startTime').value || '') === (w.startTime || '') && el('endDate').value === workEnd(w) && (el('endTime').value || '') === (w.endTime || '');
    setFieldError(f, 'startDate', same ? 'Pick a different date or time' : '');
    if (same) return;
    const rec = await rescheduleWork(w.id, { startDate: s, endDate: el('endDate').value, startTime: el('startTime').value, endTime: el('endTime').value, reason: el('reason').value.trim() });
    toast(`Rescheduled to ${fmtDate(rec.startDate)} (${rec.reschedules.length}x)`);
    m.close(); done && done(rec);
  };
  $('[data-ok]', m.el).onclick = ok;
  f.onsubmit = e => { e.preventDefault(); ok(); };
}

// ====================== Cancel ======================
/** Cancel an Estimate or Scheduled work, recording who cancelled it. A booking's slot is released. */
export function openCancel(w, done) {
  if (!w || !['estimate', 'scheduled'].includes(w.status)) return;
  const adv = advanceOf(w);
  const m = modal({
    title: 'Cancel work',
    subtitle: `${esc(workTitle(w))} · ${esc(clientName(getClient(w.clientId)))}`,
    body: `<form class="form" data-f novalidate>
      ${w.status === 'scheduled' && w.startDate ? `<div class="resched-now">${icon('calendar', 16)}<div><span class="small muted">This frees the booked slot</span><b>${fmtDate(w.startDate)}${workDays(w) > 1 ? ` – ${fmtDate(workEnd(w))}` : ''}${w.startTime ? ` · ${fmtTime(w.startTime)}` : ''}</b></div></div>` : ''}
      <div class="field"><label>Cancelled by <em>*</em></label>
        <div class="cancel-by" role="radiogroup" aria-label="Cancelled by">${Object.entries(CANCEL_BY).map(([k, l]) =>
          `<label class="pill-radio"><input type="radio" name="by" value="${k}"><span>${icon(k === 'party' ? 'user' : 'building', 15)} ${l}</span></label>`).join('')}</div></div>
      <div class="field"><label for="c-note">Note (optional)</label><input id="c-note" name="note" maxlength="140" placeholder="Changed mind, budget, studio unavailable…" autocomplete="off"></div>
      ${adv ? `<p class="small muted">${icon('wallet', 14)} The advance of ${money(adv)} stays recorded on this work. Refund it outside the app if you return it.</p>` : ''}
    </form>`,
    footer: `<button class="btn" data-close>Keep work</button><button class="btn btn-danger" data-ok>${icon('ban', 16)} Cancel work</button>`,
  });
  const f = $('[data-f]', m.el);
  const ok = async () => {
    const by = f.querySelector('[name=by]:checked')?.value;
    setFieldError(f, 'by', by ? '' : 'Choose who cancelled');
    if (!by) return;
    const rec = await cancelWork(w.id, { by, note: f.elements.note.value.trim() });
    toast(`${cancelBadge(rec)}${w.status === 'scheduled' ? ' · slot released' : ''}`);
    m.close(); done && done(rec);
  };
  $('[data-ok]', m.el).onclick = ok;
  f.onsubmit = e => { e.preventDefault(); ok(); };
}

/** Full, uncropped-to-square view of a work image. */
function viewImage(src, title) {
  if (!src) return;
  modal({ title, wide: true, body: `<div class="lightbox"><img src="${src}" alt="${esc(title)}"></div>`, footer: '<button class="btn" data-close>Close</button>' });
}

// ====================== Form ======================
/** Colour label for chips and search results: "Deep Red (DR-01)", or just the name when there is no code. */
const colourLabel = it => it.code ? `${it.name} (${it.code})` : it.name;
const stockText = it => { const q = +it.quantity || 0, st = stockState(it); return st === 'out' ? 'Out of stock' : `${q} in stock${st === 'low' ? ' · low' : ''}`; };
const msChip = (it, kind) => `<span class="ms-chip" data-id="${it.id}">${kind === 'c' ? `<i class="sw" style="background:${esc(it.hex || '#333')}"></i>` : ''}<span>${esc(kind === 'c' ? colourLabel(it) : it.name)}</span><button type="button" aria-label="Remove ${esc(kind === 'c' ? colourLabel(it) : it.name)}" data-ms-rm>${icon('x', 12)}</button></span>`;
/** Full-width multi-select box: chips wrap inside, a search input at the end, matches from Stock / Accessories below. */
const msBox = (kind, attr, sel, placeholder) => {
  const list = kind === 'n' ? needlesList() : coloursList();
  const chosen = sel.map(id => list.find(i => i.id === id)).filter(Boolean);
  return `<div class="ms-box" ${attr} data-kind="${kind}">
    <div class="ms-field">${chosen.map(it => msChip(it, kind)).join('')}<input class="ms-input" type="text" autocomplete="off" spellcheck="false" placeholder="${placeholder}" aria-autocomplete="list" aria-expanded="false" role="combobox"></div>
    <div class="ac-list ms-dd" role="listbox" hidden></div>
  </div>`;
};

const imgBox = (kind, th, label) => `
  <div class="img-pick" data-img="${kind}">
    <div class="img-square" data-drop>${th ? `<img src="${th}" alt="">` : `<span>${icon('image', 26)}<br>${label}</span>`}</div>
    <div class="img-actions">
      <label class="btn">${icon('upload', 16)} <span data-up-label>${th ? 'Replace photo' : 'Upload photo'}</span><input type="file" accept="image/*" data-file hidden></label>
      <button type="button" class="btn btn-ghost" data-view-img ${th ? '' : 'hidden'} title="View the full image">${icon('search', 15)} View full</button>
      <button type="button" class="btn btn-ghost danger" data-rm-img ${th ? '' : 'hidden'}>${icon('trash', 15)} Remove</button>
      <span class="hint-text">${kind === 'final' ? 'Crop to any shape. The list shows a square tile; the full crop is kept.' : 'The client’s reference design. Crop to any shape; drag & drop works too.'}</span>
    </div>
  </div>`;

export async function renderWorkForm(root, id) {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  const existing = id ? getWork(id) : null;
  if (id && !existing) { location.replace('#/works'); return; }
  const date = params.get('date') || '';
  const v = existing ? { ...existing } : {
    clientId: params.get('client') || '', status: 'estimate', category: '', description: '',
    startDate: date, endDate: date, startTime: '', endTime: '', estHours: '', estCharge: '', actualMins: '',
    area: '', areaRate: +state.settings.areaRate || '', areaUnit: state.settings.areaUnit || 'sq. in', estDiscount: '', estDiscountType: 'pct', estManual: false,
    estNeedles: [], estColours: [], needles: [], colours: [], charge: '', discount: 0, payments: [], balanceDueDate: '', note: '', reschedules: [],
  };
  const wasDone = existing?.status === 'completed';
  const isCancelled = existing?.status === 'cancelled';
  if (isCancelled) v.status = existing.cancel?.from || 'estimate'; // show the stage it stopped at
  // Once a slot is booked, dates and times change only through Reschedule (counted + history kept).
  const locked = existing?.status === 'scheduled';
  // Stages unlock in order: a new work can only be an estimate; a saved estimate unlocks Scheduled;
  // a saved booking unlocks Completed. (Cancelled works keep the stage they stopped at.)
  const savedIdx = existing ? STATUSES.indexOf(isCancelled ? (existing.cancel?.from || 'estimate') : existing.status) : -1;
  const maxIdx = Math.max(0, savedIdx + 1);
  const LOCK_MSG = {
    scheduled: 'Save Enquiry / Estimate first to unlock Scheduled',
    completed: savedIdx < 0 ? 'Save Enquiry / Estimate, then the Scheduled booking, to unlock Completed' : 'Save Scheduled booking first to unlock Completed',
  };
  const ro = locked ? 'readonly aria-readonly="true" tabindex="-1"' : '';
  const lockIc = `<span class="lock-ic" title="Locked: use Reschedule">${icon('lock', 12)}</span>`;
  const finNeedles = wasDone ? (v.needles || []) : (v.needles?.length ? v.needles : v.estNeedles || []);
  const finColours = wasDone ? (v.colours || []) : (v.colours?.length ? v.colours : v.estColours || []);
  const am = +v.actualMins || 0;
  // Saved payments are locked: never edited in place, only voided through the protected pop-up.
  // New entries (advances in Stage 2, bill payments in Stage 3) stay editable until the work is saved.
  let saved = (v.payments || []).map(p => ({ ...p, mode: normalizeMode(p.mode) }));
  let voided = [...(v.voidedPayments || [])];
  const savedAdv = () => saved.filter(p => p.type === 'advance');
  const savedFinal = () => saved.filter(p => p.type !== 'advance');
  const advDrafts = [], splits = [];
  const imgs = { ref: undefined, final: undefined }; // undefined = unchanged, null = removed, dataURL = new
  const thumbs = { ref: v.thumb || null, final: v.finalThumb || null };
  const cats = [...new Set([...master('tattooCategories'), v.category].filter(Boolean))];
  const areaUnit = v.areaUnit || state.settings.areaUnit || 'sq. in';

  root.innerHTML = `
    ${pageHead(existing ? 'Edit work' : 'Add work', { sub: existing ? `${esc(workTitle(v))} · ${esc(clientName(getClient(v.clientId)))}` : 'Start with an enquiry, then book it and complete it.' })}
    ${isCancelled ? `<div class="cancel-banner">${icon('ban', 18)}<div><b>${esc(cancelBadge(existing))}</b><span class="small">${esc(CANCEL_BY[existing.cancel?.by] || CANCEL_BY.party)} on ${fmtDate((existing.cancel?.at || existing.updatedAt || '').slice(0, 10))}${existing.cancel?.note ? ` · ${esc(existing.cancel.note)}` : ''}. The slot is released and it is not counted on the calendar.</span></div><button type="button" class="btn btn-sm" data-restore>${icon('repeat', 15)} Restore to ${esc(STATUS_LONG[existing.cancel?.from || 'estimate'])}</button></div>` : ''}
    <form class="work-form" novalidate data-form>
      <section class="card form-sec">
        <div class="field client-pick">
          <label for="f-client">Client name <em>*</em></label>
          <div class="ac">
            <input id="f-client" type="text" autocomplete="off" placeholder="Search registered clients…" value="${esc(v.clientId ? clientName(getClient(v.clientId)) : '')}" role="combobox" aria-expanded="false" aria-controls="ac-list">
            <input type="hidden" name="clientId" value="${esc(v.clientId)}">
            <div class="ac-list" id="ac-list" role="listbox" hidden></div>
          </div>
          <div class="client-chosen" data-chosen></div>
        </div>
        <div class="field">
          <label>Stage <span class="muted small">· the work is saved under the active stage</span></label>
          <div class="flow" role="radiogroup" aria-label="Workflow stage">${STATUSES.map((s, i) => `
            <label class="flow-step ${s} ${i > maxIdx ? 'is-locked' : ''}" ${i > maxIdx ? `data-locked="${s}" title="${LOCK_MSG[s]}"` : ''}><input type="radio" name="status" value="${s}" ${v.status === s ? 'checked' : ''} ${isCancelled || i > maxIdx ? 'disabled' : ''} ${i > maxIdx ? 'aria-disabled="true"' : ''}><span><em>${i > maxIdx ? icon('lock', 11) : i + 1}</em>${STATUS_LONG[s]}</span></label>`).join('<span class="flow-arrow" aria-hidden="true">→</span>')}
          </div>
        </div>
      </section>

      <details class="card stage-sec" data-sec="estimate">
        <summary><span class="step">1</span><span class="ss-t"><b>Enquiry / Estimate</b><span class="ss-sum" data-sum="estimate"></span></span>${icon('down', 18)}</summary>
        <div class="stage-body">
          <div class="grid-2">
            <div class="field"><label for="f-cat">Category</label><select id="f-cat" name="category">${categoryOptions(cats, v.category, 'Choose…')}</select></div>
            <div class="field"><label for="f-est">Estimated duration (hrs)</label><input id="f-est" type="number" inputmode="decimal" min="0" step="0.5" name="estHours" value="${esc(v.estHours)}" placeholder="e.g. 3"></div>
          </div>
          <div class="field"><label for="f-desc">Description & placement</label><textarea id="f-desc" name="description" rows="3" placeholder="Design details, size and placement…">${esc(v.description)}</textarea></div>
          <div class="field"><label>Estimated needles</label>${msBox('n', 'data-est-needles', v.estNeedles || [], 'Add needle code e.g. 08, 1003RL…')}</div>
          <div class="field"><label>Estimated colours</label>${msBox('c', 'data-est-colours', v.estColours || [], 'Add colour name or code…')}</div>
          <div class="price-block">
            <div class="grid-2">
              <div class="field"><label for="f-area">Tattoo area</label><div class="affix"><input id="f-area" type="number" inputmode="decimal" min="0" step="0.5" name="area" value="${esc(v.area)}" placeholder="e.g. 12"><span class="affix-suf">${esc(areaUnit)}</span></div></div>
              <div class="field"><label for="f-arate">Rate per area (₹)</label><div class="affix has-pre"><span class="affix-pre">₹</span><input id="f-arate" type="number" inputmode="numeric" min="0" name="areaRate" value="${esc(v.areaRate)}" placeholder="per ${esc(areaUnit)}"></div></div>
            </div>
            <div class="grid-2">
              <div class="field"><label for="f-actual">Actual price (₹)</label><div class="affix has-pre"><span class="affix-pre">₹</span><input id="f-actual" type="text" name="actualPrice" readonly tabindex="-1" placeholder="—"><span class="affix-suf">Auto</span></div></div>
              <div class="field"><label for="f-disc">Discount / Offer</label><div class="affix has-toggle"><input id="f-disc" type="number" inputmode="decimal" min="0" name="estDiscount" value="${esc(v.estDiscount)}" placeholder="0">
                <input type="hidden" name="estDiscountType" value="${(v.estDiscountType || 'pct') === 'flat' ? 'flat' : 'pct'}">
                <span class="unit-toggle" role="group" aria-label="Discount type">${[['pct', '%'], ['flat', '₹']].map(([k, t]) => `<button type="button" data-dt="${k}" aria-pressed="${(v.estDiscountType || 'pct') === k}">${t}</button>`).join('')}</span></div></div>
            </div>
            <div class="field est-total"><label for="f-echarge">Estimated charge (₹)</label><div class="affix has-pre"><span class="affix-pre">₹</span><input id="f-echarge" type="number" inputmode="numeric" min="0" name="estCharge" value="${esc(v.estCharge)}" placeholder="0"></div>
              <p class="area-hint small muted" data-area-hint hidden></p></div>
          </div>
          <div class="field"><label>Reference image</label>${imgBox('ref', thumbs.ref, 'Client’s reference design')}</div>
        </div>
      </details>

      <details class="card stage-sec" data-sec="scheduled">
        <summary><span class="step">2</span><span class="ss-t"><b>Scheduled</b><span class="ss-sum" data-sum="scheduled"></span></span>${icon('down', 18)}</summary>
        <div class="stage-body">
          ${locked ? `<div class="lock-line"><span class="badge slot-lock">${icon('lock', 12)} Slot booked · locked</span><span class="small muted">Dates and times change only through Reschedule.</span></div>` : ''}
          ${(v.reschedules || []).length ? `<div class="resched-line">${reschedBadge(v)}<span class="small muted">Last moved from ${fmtDate(v.reschedules.at(-1).startDate)}</span></div>` : ''}
          <div class="sched-fields ${locked ? 'is-locked' : ''}">
          <div class="grid-3">
            <div class="field"><label for="f-start">Start date <em>*</em>${locked ? lockIc : ''}</label><input id="f-start" type="date" name="startDate" value="${esc(v.startDate)}" ${ro}></div>
            <div class="field"><label for="f-end">End date${locked ? lockIc : ''}</label><input id="f-end" type="date" name="endDate" value="${esc(v.endDate || v.startDate)}" ${ro}></div>
            <div class="field"><label>Total days${locked ? lockIc : ''}</label><output class="out" data-days>—</output></div>
          </div>
          <div class="grid-2">
            <div class="field"><label for="f-time">Slot start time${locked ? lockIc : ''}</label><input id="f-time" type="time" name="startTime" value="${esc(v.startTime)}" ${ro}></div>
            <div class="field"><label for="f-etime">Slot end time${locked ? lockIc : ''}</label><input id="f-etime" type="time" name="endTime" value="${esc(v.endTime || '')}" ${ro}><span class="hint-text" data-slot-hint></span></div>
          </div>
          </div>
          ${locked ? `<div class="resched-cta"><span class="small muted">Moving the appointment? Reschedule counts the change${(v.reschedules || []).length ? ` (next: ${(v.reschedules || []).length + 1}x)` : ''} and keeps the old slot in history.</span><button type="button" class="btn btn-sm btn-primary" data-resched-form>${icon('repeat', 15)} Reschedule…</button></div>` : ''}
          <div class="adv-box splits" data-field="advAmount">
            <div class="splits-head"><b>Advance payments</b><span class="small muted">Optional. Tap a saved entry to view, edit or delete it.</span></div>
            <div data-locked="adv"></div>
            <div data-drafts="adv"></div>
            <button type="button" class="btn btn-sm" data-add-adv>${icon('plus', 15)} Add Advance</button>
            <div data-voided="adv"></div>
          </div>
        </div>
      </details>

      <details class="card stage-sec" data-sec="completed">
        <summary><span class="step">3</span><span class="ss-t"><b>Completed</b><span class="ss-sum" data-sum="completed"></span></span>${icon('down', 18)}</summary>
        <div class="stage-body">
          <div class="field"><label>Final tattoo photo</label>${imgBox('final', thumbs.final, 'Finished tattoo photo')}</div>
          <div class="grid-2">
            <div class="field"><label for="f-ah">Actual time taken · hours</label><input id="f-ah" type="number" inputmode="numeric" min="0" step="1" name="actH" value="${am ? Math.floor(am / 60) : ''}" placeholder="3"></div>
            <div class="field"><label for="f-am">Minutes</label><input id="f-am" type="number" inputmode="numeric" min="0" max="59" step="5" name="actM" value="${am ? am % 60 : ''}" placeholder="45"></div>
          </div>
          <div class="field"><label>Needles used</label>${msBox('n', 'data-fin-needles', finNeedles, 'Add needle code e.g. 08, 1003RL…')}
            <span class="hint-text">One of each needle used is taken from stock when the work is saved as Completed.</span></div>
          <div class="field"><label>Colours used</label>${msBox('c', 'data-fin-colours', finColours, 'Add colour name or code…')}</div>

          <div class="bill">
            <div class="field bill-row"><label for="f-charge">Total service charge (₹)</label><input id="f-charge" type="number" inputmode="numeric" min="0" name="charge" value="${esc(v.status === 'completed' || existing?.charge ? v.charge : v.estCharge)}" placeholder="0"></div>
            <div class="field bill-row"><label for="f-disc">Discount (₹)</label><input id="f-disc" type="number" inputmode="numeric" min="0" name="discount" value="${+v.discount || ''}" placeholder="0"></div>
            <div class="bill-row adv" data-adv-line><span>Advance paid</span><b data-adv-out></b></div>
            <div class="splits">
              <div class="splits-head"><b>Payments</b><span class="small muted">Split across modes if needed · tap a saved entry to view, edit or delete it</span></div>
              <div data-locked="pay"></div>
              <div data-drafts="pay"></div>
              <button type="button" class="btn btn-sm" data-add-pay>${icon('plus', 15)} Add Payment</button>
              <div data-voided="pay"></div>
            </div>
            <div class="bill-total"><span>Balance due</span><output data-bal>₹0</output></div>
            <div class="field due-date" data-due-wrap><label for="f-due">Balance promised / due date</label><input id="f-due" type="date" name="balanceDueDate" value="${esc(v.balanceDueDate || '')}"><span class="hint-text">Shown on the invoice and in Reports → Pending balances.</span></div>
          </div>
          <div class="field"><label for="f-note">Aftercare / session note</label><textarea id="f-note" name="note" rows="2" placeholder="Touch-up date, healing advice for this piece…">${esc(v.note)}</textarea></div>
        </div>
      </details>

      <div class="form-bar work-bar">
        ${(() => { const can = existing && ['estimate', 'scheduled'].includes(existing.status);
          return `<button type="button" class="btn wb-cancel" data-cancel-form ${can ? '' : 'disabled'} title="${can ? 'Cancel this work (asks for a reason)' : existing ? (existing.status === 'cancelled' ? 'Already cancelled' : 'A completed work can’t be cancelled') : 'Save the work first'}">${icon('ban', 16)}<span>Cancel</span></button>`; })()}
        <a class="btn wb-back" href="#/works" title="Back to Works (unsaved changes on this screen are not kept)">${icon('left', 16)}<span>Back</span></a>
        <button type="submit" class="btn btn-primary wb-save" data-save title="Save in the current stage">${icon('check', 16)}<span>Save</span></button>
        <button type="button" class="btn wb-share" data-save-send>${icon('share', 16)}<span>Share</span></button>
      </div>
    </form>`;

  const form = $('[data-form]', root), el = n => form.elements[n];
  const stage = () => form.querySelector('[name=status]:checked')?.value || 'estimate';

  // ---- client autocomplete ----
  const input = $('#f-client', root), list = $('#ac-list', root), chosen = $('[data-chosen]', root);
  const showChosen = () => {
    const c = getClient(el('clientId').value);
    chosen.innerHTML = c ? `${avatar(clientName(c), '', 28)}<span><b>${esc(clientName(c))}</b><span class="small muted">${esc(c.mobile)}${c.location ? ` · ${esc(c.location)}` : ''}</span></span>` : '';
  };
  const pick = c => { el('clientId').value = c.id; input.value = clientName(c); list.hidden = true; input.setAttribute('aria-expanded', 'false'); setFieldError(form, 'clientId', ''); showChosen(); };
  let acIdx = -1;
  const acPaint = () => {
    const q = input.value.trim().toLowerCase(), digits = q.replace(/\D/g, '');
    const hits = state.clients.filter(c => !q || [c.firstName, c.lastName, c.location].join(' ').toLowerCase().includes(q) || (digits.length >= 3 && (c.mobile || '').includes(digits))).slice(0, 8);
    acIdx = -1;
    list.innerHTML = hits.map(c => `<button type="button" class="ac-item" role="option" data-cid="${c.id}">${avatar(clientName(c), '', 28)}<span><b>${esc(clientName(c))}</b><span>${esc(c.mobile)}${c.location ? ` · ${esc(c.location)}` : ''}</span></span></button>`).join('')
      + (hits.length ? '' : `<div class="ac-empty">No registered client matches.</div>`)
      + `<button type="button" class="ac-item ac-new" data-new-client>${icon('plus', 16)} Register a new client${q ? ` “${esc(input.value.trim())}”` : ''}</button>`;
    list.hidden = false; input.setAttribute('aria-expanded', 'true');
    $$('[data-cid]', list).forEach(b => b.onmousedown = e => { e.preventDefault(); pick(getClient(b.dataset.cid)); });
    $('[data-new-client]', list).onmousedown = e => {
      e.preventDefault(); list.hidden = true;
      const [firstName = '', ...rest] = /\d/.test(q) ? [] : input.value.trim().split(/\s+/);
      openClientForm({ prefill: { firstName, lastName: rest.join(' '), mobile: /\d{5,}/.test(q) ? q : '' }, onSaved: pick });
    };
  };
  input.addEventListener('focus', acPaint);
  input.addEventListener('input', () => { el('clientId').value = ''; chosen.innerHTML = ''; acPaint(); });
  input.addEventListener('blur', () => setTimeout(() => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); }, 120));
  input.addEventListener('keydown', e => {
    const items = $$('.ac-item', list);
    if (list.hidden || !items.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); acIdx = (acIdx + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; items.forEach((x, i) => x.classList.toggle('active', i === acIdx)); }
    else if (e.key === 'Enter') { e.preventDefault(); (items[acIdx] || items[0]).dispatchEvent(new MouseEvent('mousedown')); }
    else if (e.key === 'Escape') { list.hidden = true; }
  });
  showChosen();

  wireCustomCategory(el('category'), 'tattooCategories', 'tattoo category');
  $$('.ms-box', root).forEach(wireStockPicker);

  // Area × rate → Estimated charge, live. Typing a charge by hand keeps it (a flat quote or round figure);
  // "Use calculated" switches back. Area and rate are saved either way.
  let estManual = !!v.estManual;
  const pricing = () => estimateBreakdown({ area: el('area').value, areaRate: el('areaRate').value, areaUnit, estDiscount: el('estDiscount').value, estDiscountType: el('estDiscountType').value });
  const paintAreaHint = () => {
    const hint = $('[data-area-hint]', root), p = pricing();
    el('actualPrice').value = p.actual ? p.actual.toLocaleString('en-IN') : '';
    hint.hidden = !p.actual;
    $('.est-total', root).classList.toggle('is-custom', !!p.actual && estManual && +el('estCharge').value !== p.calc);
    if (!p.actual) return;
    const how = p.discount ? `${money(p.actual)} − ${p.offerLabel} offer` : `${p.area} ${esc(p.unit)} × ${money(p.rate)}`;
    hint.innerHTML = estManual && +el('estCharge').value !== p.calc
      ? `${icon('info', 13)} Custom quote · calculated ${how} = ${money(p.calc)} <button type="button" class="link-btn" data-use-calc>Use calculated</button>`
      : `${icon('info', 13)} Auto-calculated: ${how}${p.discount ? ` = ${money(p.calc)}` : ''} (editable)`;
    const use = $('[data-use-calc]', hint);
    if (use) use.onclick = () => { estManual = false; el('estCharge').value = p.calc; paintAreaHint(); el('estCharge').dispatchEvent(new Event('input', { bubbles: true })); };
  };
  const onPriceInput = () => { const p = pricing(); if (p.actual && !estManual) el('estCharge').value = p.calc; paintAreaHint(); };
  ['area', 'areaRate', 'estDiscount'].forEach(n => el(n).addEventListener('input', onPriceInput));
  $$('[data-dt]', root).forEach(b => b.onclick = () => {
    el('estDiscountType').value = b.dataset.dt;
    $$('[data-dt]', root).forEach(x => x.setAttribute('aria-pressed', x === b));
    onPriceInput(); form.dispatchEvent(new Event('input')); // refresh the stage summary
  });
  el('estCharge').addEventListener('input', e => { if (!e.isTrusted) return; estManual = !!el('estCharge').value && +el('estCharge').value !== pricing().calc; paintAreaHint(); });
  paintAreaHint();

  // ---- stage sections: active one open, earlier ones collapsed, later ones hidden ----
  const secs = $$('[data-sec]', root);
  const showStage = (first = false) => {
    const st = stage(), idx = STATUSES.indexOf(st);
    secs.forEach((s, i) => {
      s.hidden = i > idx;
      s.classList.toggle('is-active', i === idx);
      s.classList.toggle('is-done', i < idx);
      if (i === idx) s.open = true; else if (first || i < idx) s.open = false;
    });
    const sh = $('[data-save-send]', root);
    sh.title = isCancelled ? 'A cancelled work has no PDF to share' : `Save, then preview & share the ${DOC_LABEL[st]} PDF on WhatsApp`;
    sh.disabled = isCancelled;
    if (!first) secs[idx].scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };
  $$('[data-locked]', root).forEach(l => l.addEventListener('click', e => { e.preventDefault(); toast(LOCK_MSG[l.dataset.locked]); }));
  $$('[name=status]', form).forEach(r => r.addEventListener('change', () => {
    if (stage() === 'completed') { // carry the quote and planned materials into the final bill
      if (!el('charge').value && +el('estCharge').value) el('charge').value = el('estCharge').value;
      for (const [k, kind, list] of [['needles', 'n', needlesList()], ['colours', 'c', coloursList()]]) {
        const fin = $(`[data-fin-${k}]`, root);
        if ($$('.ms-chip', fin).length) continue;
        const input = $('.ms-input', fin);
        $$(`[data-est-${k}] .ms-chip`, root).forEach(c => { const it = list.find(i => i.id === c.dataset.id); if (it) input.insertAdjacentHTML('beforebegin', msChip(it, kind)); });
      }
      recalc();
    }
    showStage();
  }));

  // ---- payments: locked saved entries + editable new entries ----
  const DRAFTS = { adv: advDrafts, pay: splits };
  const stageWork = () => getWork(existing?.id) || v;
  const lockedRow = p => {
    const signed = (p.type === 'refund' ? -1 : 1) * (+p.amount || 0);
    return `<button type="button" class="pay-row" data-pid="${esc(p.id)}" title="Open payment entry" aria-haspopup="dialog">
      <span class="pl-ic" aria-hidden="true">₹</span>
      <span class="pl-main"><b>${signed < 0 ? '− ' : ''}${money(Math.abs(signed))}</b><span>${esc(p.mode)} · ${fmtDate(p.date)} · ${esc(payStage(p, stageWork()))}</span></span>
      ${icon('right', 16)}
    </button>`;
  };
  const paintPayments = () => {
    for (const k of ['adv', 'pay']) {
      const list = k === 'adv' ? savedAdv() : savedFinal(), drafts = DRAFTS[k];
      $(`[data-locked="${k}"]`, root).innerHTML = list.map(lockedRow).join('');
      $(`[data-drafts="${k}"]`, root).innerHTML = drafts.map((p, i) => `<div class="split-row is-new" data-list="${k}" data-i="${i}">
        <input type="number" inputmode="numeric" min="0" placeholder="Amount ₹" aria-label="Amount" data-k="amount" value="${esc(p.amount || '')}">
        <select aria-label="Payment mode" data-k="mode">${modeChoices(p.mode).map(m => `<option ${p.mode === m ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select>
        <input type="date" aria-label="Payment date" data-k="date" value="${esc(p.date || todayISO())}">
        ${iconBtn('x', 'Remove this new entry', `data-rm-draft="${k}:${i}"`, 'danger')}
      </div>`).join('') + (drafts.length ? `<p class="hint-text draft-hint">New entr${drafts.length > 1 ? 'ies are' : 'y is'} recorded when you save the work.</p>` : '')
        + (!list.length && !drafts.length ? `<p class="small muted splits-empty">${k === 'adv' ? 'No advance recorded.' : 'No payments recorded on this bill yet.'}</p>` : '');
      const vlist = voided.filter(p => (p.type === 'advance') === (k === 'adv'));
      $(`[data-voided="${k}"]`, root).innerHTML = vlist.length ? `<details class="voided"><summary>${vlist.length} deleted entr${vlist.length > 1 ? 'ies' : 'y'}</summary>${vlist.map(p =>
        `<div class="voided-row"><s>${money(p.amount)}</s><span>${esc(p.stage || payStage(p, stageWork()))} · ${esc(normalizeMode(p.mode))} · ${fmtDate(p.date)}</span><span class="small muted">Deleted ${fmtDate((p.voidedAt || '').slice(0, 10))}${p.reason && p.reason !== DELETED ? ` · ${esc(p.reason)}` : ''}</span></div>`).join('')}</details>` : '';
    }
    $$('[data-rm-draft]', root).forEach(b => b.onclick = () => { const [k, i] = b.dataset.rmDraft.split(':'); DRAFTS[k].splice(+i, 1); paintPayments(); recalc(); });
    $$('[data-pid]', root).forEach(b => b.onclick = () => openPaymentEntry(saved.find(p => p.id === b.dataset.pid)));
  };
  const onDraft = e => { const r = e.target.closest('[data-list]'); if (r && e.target.dataset.k) DRAFTS[r.dataset.list][+r.dataset.i][e.target.dataset.k] = e.target.value; };
  for (const k of ['adv', 'pay']) { const h = $(`[data-drafts="${k}"]`, root); h.addEventListener('input', onDraft); h.addEventListener('change', onDraft); }
  const addDraft = k => {
    const rest = k === 'pay' ? Math.max(0, billNow().bal) : 0;
    const last = DRAFTS[k].at(-1)?.mode || (k === 'adv' ? savedAdv() : savedFinal()).at(-1)?.mode || paymentModes()[0];
    DRAFTS[k].push({ amount: rest || '', mode: normalizeMode(last), date: todayISO() });
    paintPayments(); recalc();
    $$(`[data-drafts="${k}"] [data-k=amount]`, root).at(-1)?.focus();
  };
  $('[data-add-pay]', root).onclick = () => addDraft('pay');
  $('[data-add-adv]', root).onclick = () => addDraft('adv');

  /**
   * "Payment Entry" pop-up for a saved payment: details, then Edit or Delete.
   * Both are applied only after a second confirmation, and recalculate the balance due.
   */
  const DELETED = 'Deleted from Payment Entry';
  const reload = rec => {
    saved = (rec.payments || []).map(x => ({ ...x, mode: normalizeMode(x.mode) }));
    voided = [...(rec.voidedPayments || [])];
    paintPayments(); recalc();
  };
  const openPaymentEntry = p => {
    if (!p || !existing) return;
    const stg = payStage(p, stageWork()), signed = (p.type === 'refund' ? -1 : 1) * (+p.amount || 0);
    const m = modal({
      title: 'Payment Entry',
      subtitle: `${esc(workTitle(stageWork()))} · ${esc(clientName(getClient(stageWork().clientId)))}`,
      body: `<div class="pay-detail" data-view>
          <div><span>Amount</span><b>${signed < 0 ? '− ' : ''}${money(Math.abs(signed))}</b></div>
          <div><span>Payment Mode</span><b>${esc(p.mode)}</b></div>
          <div><span>Date</span><b>${fmtDate(p.date)}</b></div>
          <div><span>Stage</span><b>${esc(stg)}</b></div>
        </div>
        <form class="form pay-edit" data-f novalidate hidden>
          <div class="grid-2">
            <div class="field"><label for="pe-a">Amount (₹)</label><input id="pe-a" type="number" inputmode="numeric" min="1" name="amount" value="${+p.amount || ''}"></div>
            <div class="field"><label for="pe-d">Date</label><input id="pe-d" type="date" name="date" value="${esc(p.date)}"></div>
          </div>
          <div class="field"><label>Payment Mode</label><div class="pills" role="radiogroup" aria-label="Payment mode">${modeChoices(p.mode).map(mo =>
            `<label class="pill-radio"><input type="radio" name="mode" value="${esc(mo)}" ${mo === p.mode ? 'checked' : ''}><span>${esc(mo)}</span></label>`).join('')}</div></div>
          <p class="small muted">Stage: <b>${esc(stg)}</b></p>
        </form>`,
      footer: `<span data-acts-view class="foot-acts"><button class="btn btn-ghost danger" data-del>${icon('trash', 15)} Delete</button><button class="btn btn-primary" data-edit>${icon('edit', 15)} Edit</button></span>
        <span data-acts-edit class="foot-acts" hidden><button class="btn" data-cancel-edit>Cancel</button><button class="btn btn-primary" data-save-edit>${icon('check', 15)} Save Changes</button></span>`,
    });
    const f = $('[data-f]', m.el), view = $('[data-view]', m.el);
    const editing = on => { view.hidden = on; f.hidden = !on; $('[data-acts-view]', m.el).hidden = on; $('[data-acts-edit]', m.el).hidden = !on; if (on) f.elements.amount.focus(); };
    $('[data-edit]', m.el).onclick = () => editing(true);
    $('[data-cancel-edit]', m.el).onclick = () => editing(false);
    f.onsubmit = e => { e.preventDefault(); $('[data-save-edit]', m.el).click(); };

    $('[data-save-edit]', m.el).onclick = async () => {
      const amount = Math.round(+f.elements.amount.value || 0), date = f.elements.date.value, mode = f.querySelector('[name=mode]:checked')?.value || p.mode;
      let err = amount > 0 ? '' : 'Enter an amount above zero';
      // a bill payment must not take the work past its bill
      if (!err && p.type !== 'advance' && stageWork().status === 'completed') {
        const over = -(billNow().bal + (+p.amount || 0) - amount);
        if (over > 0) err = `That is ${money(over)} more than the bill`;
      }
      setFieldError(f, 'amount', err);
      setFieldError(f, 'date', date ? '' : 'Choose the date');
      if (err || !date) return;
      if (amount === +p.amount && mode === p.mode && date === p.date) { editing(false); return; }
      if (!(await confirmDialog('You are modifying a recorded payment entry. Do you want to save these changes?', { title: 'Save changes?', okText: 'OK / Confirm', danger: false }))) return;
      const rec = await editPayment(existing.id, p.id, { amount, mode, date });
      m.close(); reload(rec);
      toast('Payment entry updated · balance recalculated');
    };
    $('[data-del]', m.el).onclick = async () => {
      if (!(await confirmDialog('Are you sure you want to delete this payment entry?', { title: 'Delete payment entry?', okText: 'OK / Confirm' }))) return;
      const rec = await voidPayment(existing.id, p.id, DELETED);
      m.close(); reload(rec);
      toast(`Payment of ${money(Math.abs(signed))} deleted · balance recalculated`);
    };
  };

  // ---- live calculations ----
  const sumSaved = list => list.reduce((a, p) => a + (p.type === 'refund' ? -1 : 1) * (+p.amount || 0), 0);
  const sumDrafts = list => list.reduce((a, p) => a + Math.max(0, +p.amount || 0), 0);
  const advNow = () => sumSaved(savedAdv()) + sumDrafts(advDrafts);
  const billNow = () => {
    const charge = +el('charge').value || 0, disc = +el('discount').value || 0, adv = advNow();
    const paid = sumSaved(savedFinal()) + sumDrafts(splits);
    return { charge, disc, adv, paid, bal: charge - disc - adv - paid };
  };
  const recalc = () => {
    const s = el('startDate').value, en = el('endDate').value;
    if (s && (!en || en < s)) el('endDate').value = s;
    const nd = s ? daysBetween(s, el('endDate').value || s) + 1 : 0;
    $('[data-days]', root).textContent = s ? `${nd} day${nd > 1 ? 's' : ''}` : '—';
    $('[data-slot-hint]', root).textContent = !el('endTime').value && el('startTime').value && +el('estHours').value
      ? `Leave empty to use ${el('estHours').value} hrs → ${fmtTime(slotEnd({ startTime: el('startTime').value, estHours: +el('estHours').value, startDate: s, endDate: el('endDate').value }))}` : '';
    const b = billNow();
    $('[data-adv-line]', root).hidden = !(b.adv > 0);
    $('[data-adv-out]', root).textContent = '− ' + money(b.adv);
    const out = $('[data-bal]', root);
    out.textContent = b.bal < 0 ? `${money(-b.bal)} over` : money(b.bal);
    out.closest('.bill-total').classList.toggle('due', b.bal > 0);
    out.closest('.bill-total').classList.toggle('over', b.bal < 0);
    $('[data-due-wrap]', root).hidden = !(b.bal > 0);
    // stage summaries (shown on collapsed sections)
    const est = [el('category').value === '__new' ? '' : el('category').value, +el('area').value > 0 ? `${+el('area').value} ${areaUnit}` : '', el('estHours').value ? `${el('estHours').value} hrs` : '', +el('estCharge').value ? money(el('estCharge').value) : ''].filter(Boolean).join(' · ');
    $('[data-sum="estimate"]', root).textContent = est || 'Category, design, reference, quote';
    $('[data-sum="scheduled"]', root).textContent = s ? `${fmtDate(s)}${nd > 1 ? ` · ${nd} days` : ''}${el('startTime').value ? ` · ${fmtTime(el('startTime').value)}` : ''}${b.adv ? ` · Advance ${money(b.adv)}` : ''}` : 'Dates, time slot, optional advance';
    $('[data-sum="completed"]', root).textContent = b.charge ? `Bill ${money(b.charge - b.disc)} · Balance ${money(Math.max(0, b.bal))}` : 'Final photo, time, materials, payments';
  };
  form.addEventListener('input', recalc);
  form.addEventListener('change', recalc);
  paintPayments(); recalc(); showStage(true);

  const rb = $('[data-resched-form]', root);
  if (rb) rb.onclick = () => openReschedule(existing, () => renderWorkForm(root, id));
  const cb = $('[data-cancel-form]', root);
  if (cb) cb.onclick = () => openCancel(existing, () => { location.hash = '#/works'; });
  const rs = $('[data-restore]', root);
  if (rs) rs.onclick = async () => {
    if (!(await confirmDialog(`Restore this work to ${STATUS_LONG[existing.cancel?.from || 'estimate']}?${existing.cancel?.from === 'scheduled' && existing.startDate ? ` It takes back its slot on ${fmtDate(existing.startDate)}.` : ''}`))) return;
    await restoreWork(existing.id); toast('Work restored'); renderWorkForm(root, id);
  };

  // ---- chips ----

  // ---- images (reference & final) ----
  for (const kind of ['ref', 'final']) {
    const box = $(`[data-img="${kind}"]`, root), sq = $('[data-drop]', box), rm = $('[data-rm-img]', box);
    const label = kind === 'final' ? 'Finished tattoo photo' : 'Client’s reference design';
    const vb = $('[data-view-img]', box);
    let fullSrc = null;
    const setImg = (full, th) => {
      imgs[kind] = full; thumbs[kind] = th; fullSrc = full || null;
      sq.innerHTML = th ? `<img src="${full || th}" alt="">` : `<span>${icon('image', 26)}<br>${label}</span>`;
      rm.hidden = !th; vb.hidden = !th; $('[data-up-label]', box).textContent = th ? 'Replace photo' : 'Upload photo';
    };
    const openFull = () => { const src = fullSrc || sq.querySelector('img')?.getAttribute('src'); if (src) viewImage(src, label); };
    vb.onclick = openFull;
    sq.onclick = () => { if (thumbs[kind]) openFull(); };
    const takeFile = async f => {
      if (!f || !f.type.startsWith('image/')) return;
      const r = await cropImage(f, { title: kind === 'final' ? 'Crop finished tattoo photo' : 'Crop reference image' });
      if (r) setImg(r.full, r.thumb);
    };
    $('[data-file]', box).onchange = e => { takeFile(e.target.files[0]); e.target.value = ''; };
    rm.onclick = () => setImg(null, null);
    sq.ondragover = e => { e.preventDefault(); sq.classList.add('drag'); };
    sq.ondragleave = () => sq.classList.remove('drag');
    sq.ondrop = e => { e.preventDefault(); sq.classList.remove('drag'); takeFile(e.dataTransfer.files[0]); };
    if (existing && thumbs[kind]) getImage(existing.id, kind).then(full => { if (full && imgs[kind] === undefined) { fullSrc = full; sq.querySelector('img')?.setAttribute('src', full); } });
  }

  // ---- save ----
  const chosenIds = sel => $$(`${sel} .ms-chip`, root).map(c => c.dataset.id);
  const submit = async send => {
    const st = isCancelled ? (existing.cancel?.from || 'estimate') : stage(), idx = STATUSES.indexOf(st), b = billNow();
    if (!isCancelled && idx > maxIdx) { toast(LOCK_MSG[st] || 'Save the earlier stage first', 'err'); return; }
    let startDate = el('startDate').value;
    if (st === 'completed' && !startDate) { startDate = todayISO(); el('startDate').value = startDate; el('endDate').value = startDate; }
    // saved entries are kept exactly as they are; new entries are added for the active stage
    const fresh = (list, type) => list.filter(p => +p.amount > 0).map(p => ({ amount: Math.round(+p.amount), mode: p.mode, date: p.date || todayISO(), type }));
    const keepAdv = [...savedAdv(), ...(idx >= 1 ? fresh(advDrafts, 'advance') : [])];
    const finalPays = [...savedFinal(), ...(idx === 2 ? fresh(splits, 'payment') : [])];
    const d = {
      clientId: el('clientId').value, status: st, category: el('category').value === '__new' ? '' : el('category').value,
      description: el('description').value.trim(), estHours: el('estHours').value ? +el('estHours').value : '', estCharge: +el('estCharge').value || 0,
      area: +el('area').value > 0 ? +el('area').value : '', areaRate: +el('areaRate').value > 0 ? +el('areaRate').value : '', areaUnit,
      estDiscount: +el('estDiscount').value > 0 ? +el('estDiscount').value : '', estDiscountType: el('estDiscountType').value === 'flat' ? 'flat' : 'pct',
      estManual: !!pricing().actual && (+el('estCharge').value || 0) !== pricing().calc,
      estNeedles: chosenIds('[data-est-needles]'), estColours: chosenIds('[data-est-colours]'),
      startDate, endDate: el('endDate').value || startDate, startTime: el('startTime').value, endTime: el('endTime').value,
      actualMins: (+el('actH').value || 0) * 60 + (+el('actM').value || 0) || '',
      needles: idx === 2 ? chosenIds('[data-fin-needles]') : (v.needles || []), colours: idx === 2 ? chosenIds('[data-fin-colours]') : (v.colours || []),
      charge: idx === 2 ? b.charge : (+v.charge || 0), discount: idx === 2 ? b.disc : (+v.discount || 0),
      payments: [...keepAdv, ...finalPays], balanceDueDate: idx === 2 && b.bal > 0 ? el('balanceDueDate').value : '',
      note: el('note').value.trim(), thumb: thumbs.ref, finalThumb: thumbs.final,
    };
    const errs = {
      clientId: d.clientId && getClient(d.clientId) ? '' : 'Choose a registered client from the list',
      startDate: st === 'scheduled' && !d.startDate ? 'A booking needs a start date' : '',
      discount: idx === 2 && b.disc > b.charge ? 'Discount is more than the service charge' : '',
      charge: idx === 2 && b.bal < 0 ? `Payments are ${money(-b.bal)} more than the bill` : '',
      actM: (+el('actM').value || 0) > 59 ? 'Minutes must be 0–59' : '',
    };
    Object.entries(errs).forEach(([k, m]) => setFieldError(form, k, m));
    if (Object.values(errs).some(Boolean)) {
      const bad = $('.has-error', root); const sec = bad?.closest('details'); if (sec) sec.open = true;
      bad?.scrollIntoView({ behavior: 'smooth', block: 'center' }); toast('Please fix the highlighted fields', 'err'); return;
    }
    const btns = $$('.form-bar button:not(:disabled)', root); btns.forEach(x => x.disabled = true);
    try {
      // a booked slot only moves through Reschedule
      if (locked && st !== 'estimate') Object.assign(d, { startDate: existing.startDate, endDate: existing.endDate, startTime: existing.startTime, endTime: existing.endTime });
      if (isCancelled) d.status = 'cancelled';
      // start from the stored record so a payment voided on this screen stays voided
      const rec = await saveWork({ ...((existing && getWork(existing.id)) || existing || {}), ...d }, imgs);
      toast(`${existing ? 'Saved' : 'Added'} as ${STATUS_LONG[d.status]}${d.status === 'completed' ? ' · payments synced' : ''}`);
      location.hash = '#/works';
      if (send) setTimeout(() => openWhatsApp(rec, { onDone: () => window.dispatchEvent(new HashChangeEvent('hashchange')) }), 60);
    } catch (e) {
      btns.forEach(x => x.disabled = false);
      toast('Could not save: ' + (e.message || e), 'err');
    }
  };
  form.addEventListener('submit', e => { e.preventDefault(); submit(false); });
  $('[data-save-send]', root).onclick = () => submit(true);
}

/**
 * Multi-select stock picker (Estimated needles / colours). Only items saved in Stock / Accessories can be
 * chosen. Needles match by code prefix (08 → 0803RL, 0805RL); colours by name, code or hex.
 */
function wireStockPicker(box) {
  const kind = box.dataset.kind, input = $('.ms-input', box), dd = $('.ms-dd', box), fieldEl = $('.ms-field', box);
  let idx = -1, hits = [];
  const list = () => kind === 'n' ? needlesList() : coloursList();
  const chosen = () => new Set($$('.ms-chip', box).map(c => c.dataset.id));
  const label = it => kind === 'c' ? colourLabel(it) : it.name;
  const search = q => {
    q = q.trim().toLowerCase();
    const have = chosen(), pool = list().filter(it => !have.has(it.id));
    if (!q) return pool.sort((a, b) => a.name.localeCompare(b.name));
    const score = it => {
      const n = it.name.toLowerCase(), c = (it.code || '').toLowerCase(), h = (it.hex || '').toLowerCase().replace('#', '');
      if (n.startsWith(q) || (c && c.startsWith(q))) return 0;
      if (kind === 'c' && (n.split(/\s+/).some(w => w.startsWith(q)) || n.includes(q) || (c && c.includes(q)) || h.startsWith(q.replace('#', '')))) return 1;
      return kind === 'n' && n.includes(q) ? 2 : -1;
    };
    return pool.map(it => [score(it), it]).filter(([s]) => s >= 0).sort((a, b) => a[0] - b[0] || a[1].name.localeCompare(b[1].name)).map(([, it]) => it);
  };
  const paint = () => {
    const q = input.value;
    hits = search(q).slice(0, 40); idx = hits.length && q.trim() ? 0 : -1;
    const what = kind === 'n' ? 'needle' : 'colour', tab = kind === 'n' ? 'needles' : 'colours';
    dd.innerHTML = hits.length
      ? hits.map((it, i) => `<button type="button" class="ac-item ms-opt ${i === idx ? 'active' : ''}" role="option" data-id="${it.id}">${kind === 'c' ? `<i class="sw" style="background:${esc(it.hex || '#333')}"></i>` : `<span class="ms-code">${icon('needle', 15)}</span>`}<span><b>${esc(label(it))}</b></span><em class="ms-stock q-${stockState(it)}">${esc(stockText(it))}</em></button>`).join('')
      : `<div class="ms-empty small muted">${list().length ? (q.trim() ? `No ${what} matches “${esc(q.trim())}”.` : `All saved ${what}s are added.`) : `No ${what}s saved yet.`} <a href="#/accessories?tab=${tab}">Add in Accessories</a></div>`;
    dd.hidden = false; input.setAttribute('aria-expanded', 'true');
  };
  const close = () => { dd.hidden = true; input.setAttribute('aria-expanded', 'false'); idx = -1; };
  const changed = () => box.closest('form')?.dispatchEvent(new Event('input', { bubbles: true }));
  const add = id => {
    const it = list().find(i => i.id === id);
    if (!it || chosen().has(id)) return;
    input.insertAdjacentHTML('beforebegin', msChip(it, kind));
    input.value = ''; paint(); input.focus(); changed();
  };
  input.addEventListener('focus', paint);
  input.addEventListener('input', paint);
  input.addEventListener('blur', () => setTimeout(close, 150));
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); if (dd.hidden) paint(); if (!hits.length) return;
      idx = (idx + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length;
      $$('.ms-opt', dd).forEach((b, i) => b.classList.toggle('active', i === idx)); $$('.ms-opt', dd)[idx]?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault(); if (hits[idx]) add(hits[idx].id);
    } else if (e.key === 'Backspace' && !input.value) {
      const last = $$('.ms-chip', box).at(-1); if (last) { last.remove(); paint(); changed(); }
    } else if (e.key === 'Escape') close();
  });
  dd.addEventListener('mousedown', e => { const b = e.target.closest('.ms-opt'); if (b) { e.preventDefault(); add(b.dataset.id); } });
  box.addEventListener('click', e => {
    const rm = e.target.closest('[data-ms-rm]');
    if (rm) { rm.closest('.ms-chip').remove(); changed(); if (!dd.hidden) paint(); return; }
    if (e.target === fieldEl) input.focus();
  });
}
