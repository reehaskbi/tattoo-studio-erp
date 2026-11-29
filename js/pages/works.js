import { state, saveWork, deleteWork, getWork, getClient, clientName, getWorkImage, needleQty, isBookingOnly, CATEGORIES, PAYMENT_MODES, BOOKING_STATUSES, SLOTS } from '../store.js';
import { esc, $, $$, toast, confirmDialog, modal, formData, setFieldError, money, fmtDate, parseDate, toISODate, pagerHTML, wirePager } from '../ui.js';
import { cropImage } from '../cropper.js';
import { clientPickerHTML, wireClientPicker } from '../clientpicker.js';
import { openReceipt } from '../receipt.js';
import { navigate } from '../app.js';

const PAGE = 25;
const ui = { search: '', mode: 'recent', sort: 'newest', status: '', page: 1 };
const SORTS = {
  newest: ['Newest added', (a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')],
  date: ['Work date (latest)', (a, b) => (b.startDate || '').localeCompare(a.startDate || '')],
  dateAsc: ['Work date (oldest)', (a, b) => (a.startDate || '').localeCompare(b.startDate || '')],
  balance: ['Balance due', (a, b) => ((+b.serviceCharge || 0) - (+b.paidAmount || 0)) - ((+a.serviceCharge || 0) - (+a.paidAmount || 0))],
};

export function renderWorks(root) {
  const q = ui.search.toLowerCase();
  let list = state.works;
  if (q) list = list.filter(w => { const c = getClient(w.clientId); return [clientName(c), c?.nickName, c?.location, c?.mobile, w.category, w.description, w.receiptNo].join(' ').toLowerCase().includes(q); });
  const showAll = q || ui.mode === 'all';
  let shown;
  if (showAll) {
    if (ui.status) list = list.filter(w => (w.status || 'Booked') === ui.status);
    list = [...list].sort(SORTS[ui.sort][1]);
    ui.page = Math.min(ui.page, Math.max(1, Math.ceil(list.length / PAGE)));
    shown = list.slice((ui.page - 1) * PAGE, ui.page * PAGE);
  } else shown = list.slice(0, 10);
  const done = state.works.filter(w => w.status === 'Completed').length;
  const open = state.works.length - done;

  root.innerHTML = `
    <div class="page-head"><h1>Works</h1><div class="actions"><a class="btn btn-primary" href="#/works/new">+ Add Work</a></div></div>
    <div class="counter"><span>Total Works Done</span><b>${done.toLocaleString('en-IN')}</b>${open ? `<span class="small">+ ${open} booked / pending</span>` : ''}</div>
    <section class="card">
      <div class="card-head">
        <div class="seg" role="group" aria-label="List">
          <button class="seg-btn ${!q && ui.mode === 'recent' ? 'active' : ''}" data-mode="recent">Last 10</button>
          <button class="seg-btn ${showAll ? 'active' : ''}" data-mode="all">All works</button></div>
        <div class="toolbar">
          ${showAll ? `<select data-status aria-label="Status"><option value="">All statuses</option>${BOOKING_STATUSES.map(s => `<option ${s === ui.status ? 'selected' : ''}>${s}</option>`).join('')}</select>
            <select data-sort aria-label="Sort">${Object.entries(SORTS).map(([k, [l]]) => `<option value="${k}" ${k === ui.sort ? 'selected' : ''}>${l}</option>`).join('')}</select>` : ''}
          <input type="search" class="search" placeholder="Search client, category, receipt no…" value="${esc(ui.search)}" aria-label="Search works"></div></div>
      ${q ? `<p class="small muted">${list.length} match${list.length === 1 ? '' : 'es'}</p>` : ''}
      ${shown.length ? `<div class="table-wrap"><table class="table">
        <thead><tr><th>Client Name</th><th>Location</th><th>Tattoo Image</th><th>Details</th><th class="opts">Options</th></tr></thead>
        <tbody>${shown.map(w => { const c = getClient(w.clientId); return `<tr>
          <td><a class="link" href="#/clients/view/${w.clientId}">${esc(clientName(c))}</a></td><td>${esc(c?.location || '')}</td>
          <td>${w.thumb ? `<button class="thumb-btn" data-img="${w.id}" aria-label="View image"><img class="thumb" src="${w.thumb}" alt="Tattoo"></button>` : '<span class="muted no-img">—</span>'}</td>
          <td><div>${isBookingOnly(w) ? '<span class="muted">Booking — details pending</span>' : esc(w.category || '')}
              <span class="pill pill-${(w.status || 'Booked').toLowerCase()}">${esc(w.status || 'Booked')}</span></div>
            <div class="muted small">${fmtDate(w.startDate)} · ${money(w.serviceCharge)}${(+w.serviceCharge || 0) - (+w.paidAmount || 0) > 0 ? ` · <span class="due">due ${money((+w.serviceCharge || 0) - (+w.paidAmount || 0))}</span>` : ''}</div></td>
          <td class="opts"><button class="btn btn-sm" data-receipt="${w.id}">Receipt</button>
            <a class="btn btn-sm" href="#/works/edit/${w.id}">Edit</a>
            <button class="btn btn-sm btn-danger-ghost" data-del="${w.id}">Delete</button></td></tr>`; }).join('')}</tbody></table></div>`
        : `<p class="empty">${q || ui.status ? 'No works match.' : 'No works yet. <a href="#/works/new">Add your first work</a>.'}</p>`}
      ${showAll ? pagerHTML(list.length, ui.page, PAGE) : ''}
    </section>`;

  const input = $('.search', root);
  input.oninput = () => { ui.search = input.value; ui.page = 1; renderWorks(root); const i = $('.search', root); i.focus(); i.setSelectionRange(i.value.length, i.value.length); };
  $$('[data-mode]', root).forEach(b => b.onclick = () => { ui.mode = b.dataset.mode; ui.search = ''; ui.page = 1; renderWorks(root); });
  const sort = $('[data-sort]', root); if (sort) sort.onchange = () => { ui.sort = sort.value; ui.page = 1; renderWorks(root); };
  const st = $('[data-status]', root); if (st) st.onchange = () => { ui.status = st.value; ui.page = 1; renderWorks(root); };
  wirePager(root, p => { ui.page = p; renderWorks(root); window.scrollTo(0, 0); });
  $$('[data-img]', root).forEach(b => b.onclick = () => showImage(b.dataset.img));
  $$('[data-receipt]', root).forEach(b => b.onclick = () => openReceipt(b.dataset.receipt));
  $$('[data-del]', root).forEach(b => b.onclick = async () => {
    const w = getWork(b.dataset.del);
    const used = Object.keys(w.stockDeducted || {}).length;
    if (await confirmDialog(`Delete this work for ${clientName(getClient(w.clientId))}? This cannot be undone.${used ? ' The needles it used will be added back to stock.' : ''}`)) {
      await deleteWork(w.id); toast('Work deleted'); renderWorks(root);
    }
  });
}

async function showImage(id) {
  const data = await getWorkImage(id) || getWork(id)?.thumb;
  if (data) modal({ title: 'Tattoo image', wide: true, body: `<img class="full-img" src="${data}" alt="Tattoo">` });
}

// ---------------- Form ----------------
export async function renderWorkForm(root, id) {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  const w = id ? getWork(id) : null;
  if (id && !w) { root.innerHTML = '<p class="empty">Work not found.</p>'; return; }
  const todayIso = toISODate(new Date());
  const v = w ? { ...w } : {
    clientId: params.get('client') || '', startDate: params.get('date') || '', endDate: params.get('date') || '',
    status: 'Completed', slot: 'full', paymentMode: 'CASH', colours: [], category: '',
  };
  const qty = w ? needleQty(w) : {};
  const prevDeducted = w ? (w.stockDeducted || {}) : {};
  let statusTouched = !!w;
  let image = { thumb: v.thumb || null, full: undefined }; // full: undefined = unchanged
  if (w && w.thumb) getWorkImage(w.id).then(d => { if (d && image.full === undefined) { const p = $('#imgPreview img', root); if (p) p.src = d; } });

  root.innerHTML = `
    <div class="page-head"><h1>${id ? 'Edit Work' : 'Add Work'}</h1>
      ${id ? `<div class="actions"><button class="btn" data-receipt>Receipt</button></div>` : ''}</div>
    <form class="form" novalidate>
      <section class="card"><h2>Client</h2>${clientPickerHTML(v.clientId)}</section>

      <section class="card"><h2>Tattoo details</h2>
        <div class="field"><label for="f-desc">Description</label><textarea id="f-desc" name="description" rows="3">${esc(v.description)}</textarea></div>
        <div class="grid-2">
          <div class="field"><label for="f-cat">Category <span class="muted" data-catreq>${v.status === 'Completed' ? '*' : '(can be added later)'}</span></label><select id="f-cat" name="category">
            <option value="">Select category</option>${CATEGORIES.map(c => `<option ${v.category === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
          <div class="field"><label for="f-status">Booking Status</label><select id="f-status" name="status">
            ${BOOKING_STATUSES.map(s => `<option ${v.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
        </div>
        <div class="field"><label>Needles used <span class="muted small">— tap to select, then set how many</span></label><div class="chips" data-multi="needles">${state.needles.length
          ? state.needles.map(n => { const on = qty[n.id] > 0; return `<span class="chip-q ${on ? 'on' : ''}" data-id="${n.id}">
              <button type="button" class="chip ${on ? 'on' : ''}" aria-pressed="${on}">${esc(n.name)} <span class="stock-tag ${(+n.stock || 0) <= (+state.settings.lowStockLevel || 0) ? 'low' : ''}">${esc(n.stock)} in stock</span></button>
              <input type="number" min="1" value="${qty[n.id] || 1}" aria-label="Quantity of ${esc(n.name)}" ${on ? '' : 'hidden'}></span>`; }).join('')
          : '<span class="muted small">No needles yet — <a href="#/accessories">add needles</a>.</span>'}</div>
          <div class="small muted" data-stockmsg>Needle stock is reduced when the work is marked Completed.</div></div>
        <div class="field"><label>Colours used</label><div class="chips" data-multi="colours">${state.colours.length
          ? state.colours.map(c => `<button type="button" class="chip ${v.colours?.includes(c.id) ? 'on' : ''}" data-id="${c.id}" aria-pressed="${!!v.colours?.includes(c.id)}"><i class="sw" style="background:${esc(c.hex)}"></i>${esc(c.name)}</button>`).join('')
          : '<span class="muted small">No colours yet — <a href="#/accessories/colours">add colours</a>.</span>'}</div></div>
        <div class="field"><label>Tattoo Image</label>
          <div class="img-field">
            <div id="imgPreview" class="img-preview">${image.thumb ? `<img src="${image.thumb}" alt="Tattoo">` : '<span class="muted small">No image</span>'}</div>
            <div class="img-actions">
              <label class="btn btn-sm"><input type="file" accept="image/*" hidden data-file> Upload / Camera</label>
              <button type="button" class="btn btn-sm btn-danger-ghost" data-rmimg ${image.thumb ? '' : 'hidden'}>Remove</button>
            </div></div></div>
      </section>

      <section class="card"><h2>Schedule</h2>
        <div class="grid-4">
          <div class="field"><label for="f-start">Work Starting Date *</label><input id="f-start" type="date" name="startDate" required value="${esc(v.startDate)}"></div>
          <div class="field"><label for="f-end">Work Ending Date</label><input id="f-end" type="date" name="endDate" value="${esc(v.endDate)}"></div>
          <div class="field"><label for="f-days">Total Days</label><input id="f-days" type="number" min="1" name="totalDays" value="${esc(v.totalDays)}"></div>
          <div class="field"><label for="f-time">Total Time</label><input id="f-time" name="totalTime" placeholder="e.g. 6 hrs 30 min" value="${esc(v.totalTime)}"></div>
          <div class="field"><label for="f-slot">Day slot</label><select id="f-slot" name="slot">${Object.entries(SLOTS).map(([k, l]) => `<option value="${k}" ${(v.slot || 'full') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        </div>
      </section>

      <section class="card"><h2>Billing &amp; notes</h2>
        <div class="grid-4">
          <div class="field"><label for="f-charge">Service Charge</label><input id="f-charge" type="number" min="0" step="any" inputmode="decimal" name="serviceCharge" value="${esc(v.serviceCharge)}"></div>
          <div class="field"><label for="f-paid">Paid Amount</label><input id="f-paid" type="number" min="0" step="any" inputmode="decimal" name="paidAmount" value="${esc(v.paidAmount)}"></div>
          <div class="field"><label for="f-bal">Balance</label><input id="f-bal" type="number" name="balance" readonly tabindex="-1" value="${esc(v.balance)}"></div>
          <div class="field"><label>Payment Mode</label><div class="seg" role="radiogroup">${PAYMENT_MODES.map(p =>
            `<label class="seg-btn ${v.paymentMode === p ? 'active' : ''}"><input type="radio" name="paymentMode" value="${p}" ${v.paymentMode === p ? 'checked' : ''} hidden>${p}</label>`).join('')}</div></div>
        </div>
        <div class="field"><label for="f-note">Note</label><textarea id="f-note" name="note" rows="3">${esc(v.note)}</textarea></div>
      </section>

      <div class="form-actions sticky"><a class="btn" href="#/works">Cancel</a><button class="btn btn-primary" type="submit">${id ? 'Save changes' : 'Add Work'}</button></div>
    </form>`;

  const form = $('form', root);
  const el = n => form.elements[n];
  wireClientPicker(root, form);
  if (id) $('[data-receipt]', root).onclick = () => openReceipt(id);

  // --- status: category is required only for completed works
  const syncStatus = () => { $('[data-catreq]', root).textContent = el('status').value === 'Completed' ? '*' : '(can be added later)'; checkStock(); };
  el('status').addEventListener('change', () => { statusTouched = true; syncStatus(); });

  // --- needles with quantity
  const readQty = () => Object.fromEntries($$('[data-multi="needles"] .chip-q.on', root).map(s => [s.dataset.id, Math.max(1, Math.floor(+$('input', s).value || 1))]));
  function checkStock() {
    const msg = $('[data-stockmsg]', root);
    if (el('status').value !== 'Completed') { msg.textContent = 'Needle stock is reduced when the work is marked Completed.'; msg.classList.remove('due'); return; }
    const short = Object.entries(readQty()).map(([nid, q]) => {
      const n = state.needles.find(x => x.id === nid);
      const available = (+n.stock || 0) + (+prevDeducted[nid] || 0);
      return q > available ? `${n.name} (need ${q}, have ${available})` : null;
    }).filter(Boolean);
    msg.textContent = short.length ? `Not enough stock: ${short.join(', ')}. You can still save; stock will go below zero.` : 'Saving will reduce needle stock by the quantities selected.';
    msg.classList.toggle('due', short.length > 0);
  }
  $$('[data-multi="needles"] .chip-q', root).forEach(s => {
    const btn = $('.chip', s), inp = $('input', s);
    btn.onclick = () => { const on = !s.classList.contains('on'); s.classList.toggle('on', on); btn.classList.toggle('on', on); btn.setAttribute('aria-pressed', on); inp.hidden = !on; if (on) inp.focus(); checkStock(); };
    inp.addEventListener('input', checkStock);
  });
  $$('[data-multi="colours"] .chip', root).forEach(ch => ch.onclick = () => {
    ch.classList.toggle('on'); ch.setAttribute('aria-pressed', ch.classList.contains('on'));
  });
  syncStatus();

  // --- payment mode segmented radio
  $$('input[name="paymentMode"]', root).forEach(r => r.onchange = () =>
    $$('input[name="paymentMode"]', root).forEach(x => x.parentElement.classList.toggle('active', x.checked)));

  // --- dates → total days (+ default status for new works); charge/paid → balance
  const calcDays = () => {
    const s = el('startDate').value, e = el('endDate').value;
    if (s && e && e >= s) el('totalDays').value = Math.round((parseDate(e) - parseDate(s)) / 86400000) + 1;
  };
  el('startDate').addEventListener('change', () => {
    if (!el('endDate').value || el('endDate').value < el('startDate').value) el('endDate').value = el('startDate').value;
    calcDays();
    if (!statusTouched && el('startDate').value) { el('status').value = el('startDate').value > todayIso ? 'Booked' : 'Completed'; syncStatus(); }
  });
  el('endDate').addEventListener('change', calcDays);
  const calcBal = () => { el('balance').value = ((+el('serviceCharge').value || 0) - (+el('paidAmount').value || 0)).toFixed(2).replace(/\.00$/, ''); };
  el('serviceCharge').addEventListener('input', calcBal); el('paidAmount').addEventListener('input', calcBal);
  if (!id) { calcDays(); calcBal(); if (v.startDate) el('startDate').dispatchEvent(new Event('change')); }

  // --- image
  const preview = $('#imgPreview', root), rm = $('[data-rmimg]', root), fileIn = $('[data-file]', root);
  fileIn.onchange = async () => {
    const f = fileIn.files[0]; fileIn.value = '';
    if (!f) return;
    const r = await cropImage(f);
    if (!r) return;
    image = r; preview.innerHTML = `<img src="${r.full}" alt="Tattoo">`; rm.hidden = false;
  };
  rm.onclick = () => { image = { thumb: null, full: null }; preview.innerHTML = '<span class="muted small">No image</span>'; rm.hidden = true; };

  // --- submit
  form.onsubmit = async e => {
    e.preventDefault();
    const d = formData(form);
    let ok = true;
    if (!d.clientId) { setFieldError(form, 'clientId', 'Select a registered client from the suggestions.'); ok = false; }
    const needCat = d.status === 'Completed' && !d.category;
    setFieldError(form, 'category', needCat ? 'Choose a category (required for completed works).' : ''); ok &&= !needCat;
    setFieldError(form, 'startDate', d.startDate ? '' : 'Starting date is required.'); ok &&= !!d.startDate;
    if (d.endDate && d.startDate && d.endDate < d.startDate) { setFieldError(form, 'endDate', 'Ending date is before starting date.'); ok = false; }
    else setFieldError(form, 'endDate', '');
    if (!ok) { $('.has-error input, .has-error select', form)?.focus(); return; }
    const pm = form.querySelector('input[name="paymentMode"]:checked');
    const nq = readQty();
    const rec = {
      ...(w || {}), ...d,
      paymentMode: pm ? pm.value : '',
      endDate: d.endDate || d.startDate,
      serviceCharge: +d.serviceCharge || 0, paidAmount: +d.paidAmount || 0,
      balance: (+d.serviceCharge || 0) - (+d.paidAmount || 0),
      totalDays: d.totalDays ? +d.totalDays : '',
      needleQty: nq, needles: Object.keys(nq), colours: $$('[data-multi="colours"] .chip.on', root).map(c => c.dataset.id),
      thumb: image.thumb,
    };
    await saveWork(rec, image.full);
    toast(id ? 'Work updated' : 'Work added');
    navigate('#/works');
  };
}
