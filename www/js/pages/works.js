// Works: 3-stage workflow (Enquiry / Estimate → Scheduled → Completed) with advance, split payments,
// discount, balance due date, rescheduling, and a stage-aware PDF (estimate / booking / invoice).
import {
  state, getClient, clientName, getWork, saveWork, deleteWork, getImage, paidOf, advanceOf, finalPayments, balanceOf, amountOf,
  workTitle, workEnd, workDays, needlesList, coloursList, stockState, daysBetween, todayISO, addDaysISO, thumbOf, isOverdue,
  rescheduleWork, master, slotEnd, STATUSES, STATUS_LONG, PAYMENT_MODES,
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
const DOC_LABEL = { estimate: 'Estimate', scheduled: 'Booking', completed: 'Invoice' };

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
      <div class="chips-scroll" role="group" aria-label="Status">${[['all', 'All'], ['estimate', 'Estimate'], ['scheduled', 'Scheduled'], ['completed', 'Completed']]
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
export const reschedBadge = w => (w.reschedules || []).length ? `<span class="badge resched" title="Rescheduled ${w.reschedules.length} time${w.reschedules.length > 1 ? 's' : ''}">${icon('repeat', 12)} Rescheduled ${w.reschedules.length}x</span>` : '';

function card(w) {
  const c = getClient(w.clientId), th = thumbOf(w);
  const when = w.startDate ? `${fmtDay(w.startDate)}${workDays(w) > 1 ? ` → ${fmtDay(workEnd(w))}` : ''}${w.startTime ? ` · ${fmtTime(w.startTime)}${slotEnd(w) ? `–${fmtTime(slotEnd(w))}` : ''}` : ''}` : 'Not scheduled yet';
  const adv = advanceOf(w);
  return `<article class="wcard">
    <a class="wthumb" href="#/works/edit/${w.id}" aria-label="Open work">${th ? `<img src="${th}" alt="" loading="lazy">` : icon('image', 22)}${w.finalThumb ? '<span class="wthumb-tag">Final</span>' : ''}</a>
    <div class="wmain">
      <a class="wtitle" href="#/works/edit/${w.id}">${esc(workTitle(w))}</a>
      <div class="wmeta"><span>${icon('user', 13)}${esc(clientName(c))}${c?.location ? ` · ${esc(c.location)}` : ''}</span><span>${icon('calendar', 13)}${when}</span></div>
      <div class="wbadges">${statusPill(w.status)}${reschedBadge(w)}${dueBadge(w)}${w.status === 'scheduled' && adv ? `<span class="badge ok">Adv ${money(adv)}</span>` : ''}</div>
    </div>
    <div class="wside">
      <div class="wamt"><b>${money(amountOf(w))}</b>${w.status === 'completed' && amountOf(w) && !balanceOf(w) ? '<span class="badge ok">Paid</span>' : w.status !== 'completed' && amountOf(w) ? '<span class="small muted">quoted</span>' : ''}</div>
      <div class="wact">
        <button type="button" class="btn btn-sm btn-wa" data-wa="${w.id}" title="Preview & share the ${DOC_LABEL[w.status].toLowerCase()} PDF">${icon('whatsapp', 15)}<span><span class="wide-only">Preview &amp; </span>Share PDF</span></button>
        ${w.status === 'scheduled' ? `<button type="button" class="btn btn-sm" data-resched="${w.id}" title="Move to a new date or time">${icon('repeat', 15)}<span class="wide-only">Reschedule</span></button>` : ''}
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

// ====================== Form ======================
const chipsHTML = (list, sel, kind) => list.length ? list.map(it => kind === 'n'
  ? `<button type="button" class="chip ${sel.includes(it.id) ? 'on' : ''}" data-id="${it.id}" aria-pressed="${sel.includes(it.id)}">${esc(it.name)}<small class="q-${stockState(it)}">${+it.quantity || 0}</small></button>`
  : `<button type="button" class="chip ${sel.includes(it.id) ? 'on' : ''}" data-id="${it.id}" aria-pressed="${sel.includes(it.id)}"><i class="sw" style="background:${esc(it.hex || '#333')}"></i>${esc(it.name)}</button>`).join('')
  : `<span class="small muted">No ${kind === 'n' ? 'needles' : 'colours'} yet. Add them in <a href="#/accessories?tab=${kind === 'n' ? 'needles' : 'colours'}">Accessories</a>.</span>`;

const imgBox = (kind, th, label) => `
  <div class="img-pick" data-img="${kind}">
    <div class="img-square" data-drop>${th ? `<img src="${th}" alt="">` : `<span>${icon('image', 26)}<br>${label}</span>`}</div>
    <div class="img-actions">
      <label class="btn">${icon('upload', 16)} <span data-up-label>${th ? 'Replace photo' : 'Upload photo'}</span><input type="file" accept="image/*" data-file hidden></label>
      <button type="button" class="btn btn-ghost danger" data-rm-img ${th ? '' : 'hidden'}>${icon('trash', 15)} Remove</button>
      <span class="hint-text">${kind === 'final' ? 'Crop it to a square. It becomes the work’s main thumbnail.' : 'The client’s reference design. Drag & drop works too.'}</span>
    </div>
  </div>`;

export async function renderWorkForm(root, id) {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  const existing = id ? getWork(id) : null;
  if (id && !existing) { location.replace('#/works'); return; }
  const date = params.get('date') || '';
  const v = existing ? { ...existing } : {
    clientId: params.get('client') || '', status: date ? 'scheduled' : 'estimate', category: '', description: '',
    startDate: date, endDate: date, startTime: '', endTime: '', estHours: '', estCharge: '', actualMins: '',
    estNeedles: [], estColours: [], needles: [], colours: [], charge: '', discount: 0, payments: [], balanceDueDate: '', note: '', reschedules: [],
  };
  const wasDone = existing?.status === 'completed';
  const finNeedles = wasDone ? (v.needles || []) : (v.needles?.length ? v.needles : v.estNeedles || []);
  const finColours = wasDone ? (v.colours || []) : (v.colours?.length ? v.colours : v.estColours || []);
  const am = +v.actualMins || 0;
  const advList = (v.payments || []).filter(p => p.type === 'advance');
  const adv0 = advanceOf(v);
  let splits = finalPayments(v).filter(p => p.type !== 'refund').map(p => ({ ...p }));
  const imgs = { ref: undefined, final: undefined }; // undefined = unchanged, null = removed, dataURL = new
  const thumbs = { ref: v.thumb || null, final: v.finalThumb || null };
  const cats = [...new Set([...master('tattooCategories'), v.category].filter(Boolean))];

  root.innerHTML = `
    ${pageHead(existing ? 'Edit work' : 'Add work', { sub: existing ? `${esc(workTitle(v))} · ${esc(clientName(getClient(v.clientId)))}` : 'Start with an enquiry, then book it and complete it.',
      actions: `<a class="btn" href="#/works">${icon('left', 16)} Back</a>` })}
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
            <label class="flow-step ${s}"><input type="radio" name="status" value="${s}" ${v.status === s ? 'checked' : ''}><span><em>${i + 1}</em>${STATUS_LONG[s]}</span></label>`).join('<span class="flow-arrow" aria-hidden="true">→</span>')}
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
          <div class="field"><label>Reference image</label>${imgBox('ref', thumbs.ref, 'Client’s reference design')}</div>
          <div class="field"><label>Estimated needles</label><div class="chips" data-est-needles>${chipsHTML(needlesList(), v.estNeedles || [], 'n')}</div></div>
          <div class="field"><label>Estimated colours</label><div class="chips" data-est-colours>${chipsHTML(coloursList(), v.estColours || [], 'c')}</div></div>
          <div class="grid-2">
            <div class="field"><label for="f-echarge">Estimated charge (₹)</label><input id="f-echarge" type="number" inputmode="numeric" min="0" name="estCharge" value="${esc(v.estCharge)}" placeholder="0"></div>
          </div>
        </div>
      </details>

      <details class="card stage-sec" data-sec="scheduled">
        <summary><span class="step">2</span><span class="ss-t"><b>Scheduled</b><span class="ss-sum" data-sum="scheduled"></span></span>${icon('down', 18)}</summary>
        <div class="stage-body">
          ${(v.reschedules || []).length ? `<div class="resched-line">${reschedBadge(v)}<span class="small muted">Last moved from ${fmtDate(v.reschedules.at(-1).startDate)}</span></div>` : ''}
          <div class="grid-3">
            <div class="field"><label for="f-start">Start date <em>*</em></label><input id="f-start" type="date" name="startDate" value="${esc(v.startDate)}"></div>
            <div class="field"><label for="f-end">End date</label><input id="f-end" type="date" name="endDate" value="${esc(v.endDate || v.startDate)}"></div>
            <div class="field"><label>Total days</label><output class="out" data-days>—</output></div>
          </div>
          <div class="grid-2">
            <div class="field"><label for="f-time">Slot start time</label><input id="f-time" type="time" name="startTime" value="${esc(v.startTime)}"></div>
            <div class="field"><label for="f-etime">Slot end time</label><input id="f-etime" type="time" name="endTime" value="${esc(v.endTime || '')}"><span class="hint-text" data-slot-hint></span></div>
          </div>
          ${existing?.status === 'scheduled' ? `<div class="resched-cta"><span class="small muted">Moving the appointment? Use Reschedule so the change is counted and the old date is kept.</span><button type="button" class="btn btn-sm" data-resched-form>${icon('repeat', 15)} Reschedule…</button></div>` : ''}
          <div class="adv-box">
            <label class="switch"><input type="checkbox" name="hasAdvance" ${adv0 > 0 ? 'checked' : ''}><span class="sw-track"></span><span><b>Advance received</b><span class="small muted">Optional. Book with or without an advance.</span></span></label>
            <div class="grid-3" data-adv-fields>
              <div class="field"><label for="f-adv">Advance amount (₹)</label><input id="f-adv" type="number" inputmode="numeric" min="0" name="advAmount" value="${adv0 || ''}" placeholder="0"></div>
              <div class="field"><label for="f-advm">Payment mode</label><select id="f-advm" name="advMode">${PAYMENT_MODES.map(p => `<option ${(advList.at(-1)?.mode || 'GPAY') === p ? 'selected' : ''}>${p}</option>`).join('')}</select></div>
              <div class="field"><label for="f-advd">Payment date</label><input id="f-advd" type="date" name="advDate" value="${esc(advList[0]?.date || todayISO())}"></div>
            </div>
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
          <div class="field"><label>Needles used</label><div class="chips" data-fin-needles>${chipsHTML(needlesList(), finNeedles, 'n')}</div>
            <span class="hint-text">One of each needle used is taken from stock when the work is saved as Completed.</span></div>
          <div class="field"><label>Colours used</label><div class="chips" data-fin-colours>${chipsHTML(coloursList(), finColours, 'c')}</div></div>

          <div class="bill">
            <div class="field bill-row"><label for="f-charge">Total service charge (₹)</label><input id="f-charge" type="number" inputmode="numeric" min="0" name="charge" value="${esc(v.status === 'completed' || existing?.charge ? v.charge : v.estCharge)}" placeholder="0"></div>
            <div class="field bill-row"><label for="f-disc">Discount (₹)</label><input id="f-disc" type="number" inputmode="numeric" min="0" name="discount" value="${+v.discount || ''}" placeholder="0"></div>
            <div class="bill-row adv" data-adv-line><span>Advance paid</span><b data-adv-out></b></div>
            <div class="splits">
              <div class="splits-head"><b>Payments</b><span class="small muted">Split across modes if needed</span></div>
              <div data-splits></div>
              <button type="button" class="btn btn-sm" data-add-pay>${icon('plus', 15)} Add Payment</button>
            </div>
            <div class="bill-total"><span>Balance due</span><output data-bal>₹0</output></div>
            <div class="field due-date" data-due-wrap><label for="f-due">Balance promised / due date</label><input id="f-due" type="date" name="balanceDueDate" value="${esc(v.balanceDueDate || '')}"><span class="hint-text">Shown on the invoice and in Reports → Pending balances.</span></div>
          </div>
          <div class="field"><label for="f-note">Aftercare / session note</label><textarea id="f-note" name="note" rows="2" placeholder="Touch-up date, healing advice for this piece…">${esc(v.note)}</textarea></div>
        </div>
      </details>

      <div class="form-bar">
        <a class="btn" href="#/works">Cancel</a>
        <button type="submit" class="btn" data-save>${icon('check', 16)} Save</button>
        <button type="button" class="btn btn-primary" data-save-send></button>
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
    $('[data-save-send]', root).innerHTML = `${icon(st === 'completed' ? 'receipt' : 'whatsapp', 16)} Save & ${DOC_LABEL[st]} PDF`;
    if (!first) secs[idx].scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };
  $$('[name=status]', form).forEach(r => r.addEventListener('change', () => {
    if (stage() === 'completed') { // carry the quote and planned materials into the final bill
      if (!el('charge').value && +el('estCharge').value) el('charge').value = el('estCharge').value;
      for (const k of ['needles', 'colours']) {
        if ($$(`[data-fin-${k}] .chip.on`, root).length) continue;
        const want = new Set($$(`[data-est-${k}] .chip.on`, root).map(c => c.dataset.id));
        $$(`[data-fin-${k}] .chip`, root).forEach(c => { const on = want.has(c.dataset.id); c.classList.toggle('on', on); c.setAttribute('aria-pressed', on); });
      }
      recalc();
    }
    showStage();
  }));

  // ---- split payments ----
  const splitHost = $('[data-splits]', root);
  const paintSplits = () => {
    splitHost.innerHTML = splits.length ? splits.map((p, i) => `<div class="split-row" data-i="${i}">
      <input type="number" inputmode="numeric" min="0" placeholder="Amount ₹" aria-label="Amount" data-k="amount" value="${esc(p.amount || '')}">
      <select aria-label="Payment mode" data-k="mode">${PAYMENT_MODES.map(m => `<option ${p.mode === m ? 'selected' : ''}>${m}</option>`).join('')}</select>
      <input type="date" aria-label="Payment date" data-k="date" value="${esc(p.date || todayISO())}">
      ${iconBtn('x', 'Remove payment', `data-rm-pay="${i}"`, 'danger')}
    </div>`).join('') : '<p class="small muted splits-empty">No payments recorded on this bill yet.</p>';
    $$('[data-rm-pay]', splitHost).forEach(b => b.onclick = () => { splits.splice(+b.dataset.rmPay, 1); paintSplits(); recalc(); });
  };
  splitHost.addEventListener('input', e => { const r = e.target.closest('[data-i]'); if (r) splits[+r.dataset.i][e.target.dataset.k] = e.target.value; });
  splitHost.addEventListener('change', e => { const r = e.target.closest('[data-i]'); if (r) splits[+r.dataset.i][e.target.dataset.k] = e.target.value; });
  $('[data-add-pay]', root).onclick = () => {
    const rest = Math.max(0, billNow().bal);
    splits.push({ amount: rest || '', mode: splits.at(-1)?.mode || 'GPAY', date: todayISO(), type: 'payment' });
    paintSplits(); recalc();
    $$('[data-k=amount]', splitHost).at(-1)?.focus();
  };

  // ---- live calculations ----
  const advNow = () => el('hasAdvance').checked ? Math.max(0, +el('advAmount').value || 0) : 0;
  const billNow = () => {
    const charge = +el('charge').value || 0, disc = +el('discount').value || 0, adv = advNow();
    const paid = splits.reduce((s, p) => s + (+p.amount || 0), 0);
    return { charge, disc, adv, paid, bal: charge - disc - adv - paid };
  };
  const recalc = () => {
    const s = el('startDate').value, en = el('endDate').value;
    if (s && (!en || en < s)) el('endDate').value = s;
    const nd = s ? daysBetween(s, el('endDate').value || s) + 1 : 0;
    $('[data-days]', root).textContent = s ? `${nd} day${nd > 1 ? 's' : ''}` : '—';
    $('[data-slot-hint]', root).textContent = !el('endTime').value && el('startTime').value && +el('estHours').value
      ? `Leave empty to use ${el('estHours').value} hrs → ${fmtTime(slotEnd({ startTime: el('startTime').value, estHours: +el('estHours').value, startDate: s, endDate: el('endDate').value }))}` : '';
    $('[data-adv-fields]', root).hidden = !el('hasAdvance').checked;
    const b = billNow();
    $('[data-adv-line]', root).hidden = !(b.adv > 0);
    $('[data-adv-out]', root).textContent = '− ' + money(b.adv);
    const out = $('[data-bal]', root);
    out.textContent = b.bal < 0 ? `${money(-b.bal)} over` : money(b.bal);
    out.closest('.bill-total').classList.toggle('due', b.bal > 0);
    out.closest('.bill-total').classList.toggle('over', b.bal < 0);
    $('[data-due-wrap]', root).hidden = !(b.bal > 0);
    // stage summaries (shown on collapsed sections)
    const est = [el('category').value === '__new' ? '' : el('category').value, el('estHours').value ? `${el('estHours').value} hrs` : '', +el('estCharge').value ? money(el('estCharge').value) : ''].filter(Boolean).join(' · ');
    $('[data-sum="estimate"]', root).textContent = est || 'Category, design, reference, quote';
    $('[data-sum="scheduled"]', root).textContent = s ? `${fmtDate(s)}${nd > 1 ? ` · ${nd} days` : ''}${el('startTime').value ? ` · ${fmtTime(el('startTime').value)}` : ''}${b.adv ? ` · Advance ${money(b.adv)}` : ''}` : 'Dates, time slot, optional advance';
    $('[data-sum="completed"]', root).textContent = b.charge ? `Bill ${money(b.charge - b.disc)} · Balance ${money(Math.max(0, b.bal))}` : 'Final photo, time, materials, payments';
  };
  form.addEventListener('input', recalc);
  form.addEventListener('change', recalc);
  paintSplits(); recalc(); showStage(true);

  const rb = $('[data-resched-form]', root);
  if (rb) rb.onclick = () => openReschedule(existing, () => renderWorkForm(root, id));

  // ---- chips ----
  $$('.chips .chip', root).forEach(ch => ch.onclick = () => { ch.classList.toggle('on'); ch.setAttribute('aria-pressed', ch.classList.contains('on')); });

  // ---- images (reference & final) ----
  for (const kind of ['ref', 'final']) {
    const box = $(`[data-img="${kind}"]`, root), sq = $('[data-drop]', box), rm = $('[data-rm-img]', box);
    const label = kind === 'final' ? 'Finished tattoo photo' : 'Client’s reference design';
    const setImg = (full, th) => {
      imgs[kind] = full; thumbs[kind] = th;
      sq.innerHTML = th ? `<img src="${full || th}" alt="">` : `<span>${icon('image', 26)}<br>${label}</span>`;
      rm.hidden = !th; $('[data-up-label]', box).textContent = th ? 'Replace photo' : 'Upload photo';
    };
    const takeFile = async f => {
      if (!f || !f.type.startsWith('image/')) return;
      const r = await cropImage(f, { square: true });
      if (r) setImg(r.full, r.thumb);
    };
    $('[data-file]', box).onchange = e => { takeFile(e.target.files[0]); e.target.value = ''; };
    rm.onclick = () => setImg(null, null);
    sq.ondragover = e => { e.preventDefault(); sq.classList.add('drag'); };
    sq.ondragleave = () => sq.classList.remove('drag');
    sq.ondrop = e => { e.preventDefault(); sq.classList.remove('drag'); takeFile(e.dataTransfer.files[0]); };
    if (existing && thumbs[kind]) getImage(existing.id, kind).then(full => { if (full && imgs[kind] === undefined) sq.querySelector('img')?.setAttribute('src', full); });
  }

  // ---- save ----
  const chosenIds = sel => $$(`${sel} .chip.on`, root).map(c => c.dataset.id);
  const submit = async send => {
    const st = stage(), idx = STATUSES.indexOf(st), b = billNow();
    let startDate = el('startDate').value;
    if (st === 'completed' && !startDate) { startDate = todayISO(); el('startDate').value = startDate; el('endDate').value = startDate; }
    const advAmt = idx >= 1 ? advNow() : 0;
    const advPay = advAmt > 0 ? [{ id: advList[0]?.id, amount: advAmt, mode: el('advMode').value, date: el('advDate').value || todayISO(), type: 'advance' }] : [];
    // estimates keep any money already taken as an advance
    const keepAdv = idx === 0 ? advList : advPay;
    const finalPays = idx === 2 ? splits.filter(p => +p.amount > 0).map(p => ({ ...p, amount: +p.amount, type: 'payment' })) : finalPayments(v);
    const d = {
      clientId: el('clientId').value, status: st, category: el('category').value === '__new' ? '' : el('category').value,
      description: el('description').value.trim(), estHours: el('estHours').value ? +el('estHours').value : '', estCharge: +el('estCharge').value || 0,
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
      advAmount: idx >= 1 && el('hasAdvance').checked && !(advAmt > 0) ? 'Enter the advance amount, or switch it off' : '',
      discount: idx === 2 && b.disc > b.charge ? 'Discount is more than the service charge' : '',
      charge: idx === 2 && b.bal < 0 ? `Payments are ${money(-b.bal)} more than the bill` : '',
      actM: (+el('actM').value || 0) > 59 ? 'Minutes must be 0–59' : '',
    };
    Object.entries(errs).forEach(([k, m]) => setFieldError(form, k, m));
    if (Object.values(errs).some(Boolean)) {
      const bad = $('.has-error', root); const sec = bad?.closest('details'); if (sec) sec.open = true;
      bad?.scrollIntoView({ behavior: 'smooth', block: 'center' }); toast('Please fix the highlighted fields', 'err'); return;
    }
    const btns = $$('.form-bar button', root); btns.forEach(x => x.disabled = true);
    try {
      const rec = await saveWork({ ...(existing || {}), ...d }, imgs);
      toast(`${existing ? 'Saved' : 'Added'} as ${STATUS_LONG[st]}${st === 'completed' ? ' · payments synced' : ''}`);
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
