// Works: enquiry → estimate → scheduled → completed, with WhatsApp estimate / invoice.
import {
  state, getClient, clientName, getWork, saveWork, deleteWork, getImage, paidOf, balanceOf, workTitle, workEnd, workDays,
  needlesList, coloursList, stockState, daysBetween,
  STATUSES, STATUS_LONG, CATEGORIES, PAYMENT_MODES,
} from '../store.js';
import { $, $$, esc, money, fmtDay, fmtTime, pageHead, iconBtn, emptyState, confirmDialog, toast, statusPill, seg, setFieldError, avatar } from '../ui.js';
import { icon } from '../icons.js';
import { cropImage } from '../cropper.js';
import { openWhatsApp } from '../whatsapp.js';
import { openClientForm } from '../clientform.js';

const ui = { scope: 'latest', status: 'all', cat: 'all' };

// ====================== List ======================
export function renderWorks(root) {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  if (params.get('status')) { ui.status = params.get('status'); ui.scope = 'all'; history.replaceState(null, '', '#/works'); }
  const done = state.works.filter(w => w.status === 'completed').length;
  root.innerHTML = `
    ${pageHead('Works', { sub: 'Estimates, appointments and finished tattoos.', actions: `<a class="btn btn-primary" href="#/works/new">${icon('plus', 16)} Add Work</a>` })}
    <div class="strip">
      <div class="strip-kpi"><span class="kpi-ic">${icon('brush', 18)}</span><div><b>${done.toLocaleString('en-IN')}</b><span>Total works done</span></div></div>
      <div class="strip-kpi"><span class="kpi-ic">${icon('calendar', 18)}</span><div><b>${state.works.filter(w => w.status === 'scheduled').length}</b><span>Scheduled</span></div></div>
      <div class="strip-kpi"><span class="kpi-ic">${icon('receipt', 18)}</span><div><b>${state.works.filter(w => w.status === 'estimate').length}</b><span>Estimates</span></div></div>
    </div>
    <div class="filters">
      ${seg([['latest', 'Latest 10'], ['all', 'All Works']], ui.scope, 'scope')}
      <div class="chips-scroll" role="group" aria-label="Status">${[['all', 'All'], ['estimate', 'Enquiry / Estimate'], ['scheduled', 'Scheduled'], ['completed', 'Completed']]
        .map(([k, l]) => `<button type="button" class="fchip ${ui.status === k ? 'on' : ''}" data-status="${k}" aria-pressed="${ui.status === k}">${l}</button>`).join('')}</div>
      <select data-cat aria-label="Category"><option value="all">All categories</option>${CATEGORIES.map(c => `<option ${ui.cat === c ? 'selected' : ''}>${c}</option>`).join('')}</select>
    </div>
    <div class="work-list" data-list></div>`;

  const paint = () => {
    let list = state.works.filter(w => (ui.status === 'all' || w.status === ui.status) && (ui.cat === 'all' || w.category === ui.cat));
    const total = list.length;
    if (ui.scope === 'latest') list = list.slice(0, 10);
    $('[data-list]', root).innerHTML = list.length
      ? list.map(card).join('') + (ui.scope === 'latest' && total > 10 ? `<button class="btn btn-block" data-more>Show all ${total} works</button>` : '')
      : emptyState(state.works.length ? 'No works match these filters' : 'No works yet', state.works.length ? 'Try another status or category.' : 'Add an enquiry, estimate or booking.',
        `<a class="btn btn-primary btn-sm" href="#/works/new">${icon('plus', 15)} Add Work</a>`);
    $$('[data-wa]', root).forEach(b => b.onclick = () => openWhatsApp(getWork(b.dataset.wa), { onDone: paint }));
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

function card(w) {
  const c = getClient(w.clientId), bal = balanceOf(w);
  const when = w.startDate ? `${fmtDay(w.startDate)}${workDays(w) > 1 ? ` → ${fmtDay(workEnd(w))}` : ''}${w.startTime ? ` · ${fmtTime(w.startTime)}` : ''}` : 'Not scheduled';
  return `<article class="wcard">
    <a class="wthumb" href="#/works/edit/${w.id}" aria-label="Open work">${w.thumb ? `<img src="${w.thumb}" alt="" loading="lazy">` : icon('image', 22)}</a>
    <div class="wmain">
      <a class="wtitle" href="#/works/edit/${w.id}">${esc(workTitle(w))}</a>
      ${w.description ? `<div class="wdesc">${esc(w.description)}</div>` : ''}
      <div class="wmeta"><span>${icon('user', 13)}${esc(clientName(c))}${c?.location ? ` · ${esc(c.location)}` : ''}</span><span>${icon('calendar', 13)}${when}</span></div>
      <div class="wfoot-m">${statusPill(w.status)}</div>
    </div>
    <div class="wside">
      <div class="wamt"><b>${money(w.charge)}</b>${w.charge ? (bal ? `<span class="badge warn">Bal ${money(bal)}</span>` : '<span class="badge ok">Paid</span>') : ''}</div>
      <div class="wact">
        <button type="button" class="btn btn-sm btn-wa" data-wa="${w.id}" title="${w.status === 'completed' ? 'WhatsApp invoice' : 'WhatsApp estimate'}">${icon('whatsapp', 15)}<span>${w.status === 'completed' ? 'Invoice' : 'Estimate'}</span></button>
        <a class="icon-btn" href="#/works/edit/${w.id}" aria-label="Edit work" title="Edit">${icon('edit', 16)}</a>
        ${iconBtn('trash', 'Delete work', `data-del="${w.id}"`, 'danger')}
      </div>
    </div>
  </article>`;
}

// ====================== Form ======================
export async function renderWorkForm(root, id) {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  const existing = id ? getWork(id) : null;
  if (id && !existing) { location.replace('#/works'); return; }
  const date = params.get('date') || '';
  const v = existing ? { ...existing } : {
    clientId: params.get('client') || '', status: date ? 'scheduled' : 'estimate', category: '', description: '',
    startDate: date, endDate: date, startTime: '', estHours: '', actualMins: '', needles: [], colours: [],
    charge: '', paid: 0, paymentMode: 'GPAY', note: '',
  };
  const am = +v.actualMins || 0;
  let image; // undefined = unchanged, null = removed, dataURL = new
  let thumb = v.thumb || null;

  root.innerHTML = `
    ${pageHead(existing ? 'Edit work' : 'Add work', { sub: existing ? `${esc(workTitle(v))} · ${esc(clientName(getClient(v.clientId)))}` : 'Enquiry, estimate or booking for a registered client.',
      actions: `<a class="btn" href="#/works">${icon('left', 16)} Back</a>` })}
    <form class="work-form" novalidate data-form>
      <section class="card form-sec">
        <h3><span class="step">1</span>Client & workflow</h3>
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
          <label>Workflow status</label>
          <div class="flow" role="radiogroup" aria-label="Workflow status">${STATUSES.map((s, i) => `
            <label class="flow-step ${s}"><input type="radio" name="status" value="${s}" ${v.status === s ? 'checked' : ''}><span><em>${i + 1}</em>${STATUS_LONG[s]}</span></label>`).join('<span class="flow-arrow" aria-hidden="true">→</span>')}
          </div>
        </div>
        <div class="grid-2">
          <div class="field"><label for="f-cat">Category</label><select id="f-cat" name="category"><option value="">Choose…</option>${CATEGORIES.map(c => `<option ${v.category === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
        </div>
        <div class="field"><label for="f-desc">Description</label><textarea id="f-desc" name="description" rows="3" placeholder="Design details, size and placement…">${esc(v.description)}</textarea></div>
      </section>

      <section class="card form-sec">
        <h3><span class="step">2</span>Schedule & time tracking</h3>
        <div class="grid-3">
          <div class="field"><label for="f-start">Start date</label><input id="f-start" type="date" name="startDate" value="${esc(v.startDate)}"></div>
          <div class="field"><label for="f-end">End date</label><input id="f-end" type="date" name="endDate" value="${esc(v.endDate || v.startDate)}"></div>
          <div class="field"><label>Total days</label><output class="out" data-days>—</output></div>
        </div>
        <div class="time-split">
          <div class="time-box plan">
            <div class="tb-head">${icon('calendar', 15)} Planning <span class="small muted">blocks the calendar</span></div>
            <div class="grid-2">
              <div class="field"><label for="f-time">Appointment start time</label><input id="f-time" type="time" name="startTime" value="${esc(v.startTime)}"></div>
              <div class="field"><label for="f-est">Estimated duration (hrs)</label><input id="f-est" type="number" inputmode="decimal" min="0" step="0.5" name="estHours" value="${esc(v.estHours)}" placeholder="e.g. 3"></div>
            </div>
          </div>
          <div class="time-box actual" data-actual>
            <div class="tb-head">${icon('clock', 15)} Actual time taken <span class="small muted">log after the session</span></div>
            <div class="grid-2">
              <div class="field"><label for="f-ah">Hours</label><input id="f-ah" type="number" inputmode="numeric" min="0" step="1" name="actH" value="${am ? Math.floor(am / 60) : ''}" placeholder="3"></div>
              <div class="field"><label for="f-am">Minutes</label><input id="f-am" type="number" inputmode="numeric" min="0" max="59" step="5" name="actM" value="${am ? am % 60 : ''}" placeholder="45"></div>
            </div>
          </div>
        </div>
      </section>

      <section class="card form-sec">
        <h3><span class="step">3</span>Materials used <a class="small" href="#/accessories">Manage stock</a></h3>
        <div class="field"><label>Needles used</label>
          <div class="chips" data-needles>${needlesList().length ? needlesList().map(n => `<button type="button" class="chip ${v.needles?.includes(n.id) ? 'on' : ''}" data-id="${n.id}" aria-pressed="${!!v.needles?.includes(n.id)}">${esc(n.name)}<small class="q-${stockState(n)}">${+n.quantity || 0}</small></button>`).join('')
            : '<span class="small muted">No needles yet. Add them in Accessories.</span>'}</div>
          <span class="hint-text">One of each selected needle is taken from stock when the work is marked Completed.</span></div>
        <div class="field"><label>Colours used</label>
          <div class="chips" data-colours>${coloursList().length ? coloursList().map(c => `<button type="button" class="chip ${v.colours?.includes(c.id) ? 'on' : ''}" data-id="${c.id}" aria-pressed="${!!v.colours?.includes(c.id)}"><i class="sw" style="background:${esc(c.hex || '#333')}"></i>${esc(c.name)}</button>`).join('')
            : '<span class="small muted">No colours yet. Add them in Accessories.</span>'}</div></div>
      </section>

      <section class="card form-sec">
        <h3><span class="step">4</span>Tattoo image</h3>
        <div class="img-pick">
          <div class="img-square" data-drop>${thumb ? `<img src="${thumb}" alt="Tattoo image">` : `<span>${icon('image', 26)}<br>Reference or final artwork</span>`}</div>
          <div class="img-actions">
            <label class="btn">${icon('upload', 16)} <span data-up-label>${thumb ? 'Replace image' : 'Upload image'}</span><input type="file" accept="image/*" data-file hidden></label>
            <button type="button" class="btn btn-ghost danger" data-rm-img ${thumb ? '' : 'hidden'}>${icon('trash', 15)} Remove</button>
            <span class="hint-text">You can crop it to a square before saving. Drag & drop works too.</span>
          </div>
        </div>
      </section>

      <section class="card form-sec">
        <h3><span class="step">5</span>Billing</h3>
        <div class="grid-3">
          <div class="field"><label for="f-charge">Service / estimated charge (₹)</label><input id="f-charge" type="number" inputmode="numeric" min="0" name="charge" value="${esc(v.charge)}" placeholder="0"></div>
          <div class="field"><label for="f-paid">Paid amount (₹)</label><input id="f-paid" type="number" inputmode="numeric" min="0" name="paid" value="${esc(paidOf(v) || '')}" placeholder="0"></div>
          <div class="field"><label>Balance (₹)</label><output class="out bal" data-bal>₹0</output></div>
        </div>
        <div class="field"><label>Payment mode</label>
          <div class="pills" role="radiogroup" aria-label="Payment mode">${PAYMENT_MODES.map(p => `<label class="pill-radio"><input type="radio" name="paymentMode" value="${p}" ${(v.paymentMode || 'GPAY') === p ? 'checked' : ''}><span>${p}</span></label>`).join('')}</div></div>
        <div class="field"><label for="f-note">Note</label><textarea id="f-note" name="note" rows="2" placeholder="Aftercare or session notes…">${esc(v.note)}</textarea></div>
      </section>

      <div class="form-bar">
        <a class="btn" href="#/works">Cancel</a>
        <button type="submit" class="btn" data-save>${icon('check', 16)} Save</button>
        <button type="button" class="btn btn-primary" data-save-send></button>
      </div>
    </form>`;

  const form = $('[data-form]', root), el = n => form.elements[n];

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
    const hits = state.clients.filter(c => !q || [c.firstName, c.lastName, c.nickName, c.location].join(' ').toLowerCase().includes(q) || (digits.length >= 3 && (c.mobile || '').includes(digits))).slice(0, 8);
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

  // ---- live calculations ----
  const recalc = () => {
    const s = el('startDate').value, en = el('endDate').value;
    if (s && (!en || en < s)) el('endDate').value = s;
    $('[data-days]', root).textContent = s ? `${daysBetween(s, el('endDate').value || s) + 1} day${el('endDate').value > s ? 's' : ''}` : '—';
    const bal = Math.max(0, (+el('charge').value || 0) - (+el('paid').value || 0));
    $('[data-bal]', root).textContent = money(bal);
    $('[data-bal]', root).classList.toggle('due', bal > 0);
    const st = form.querySelector('[name=status]:checked')?.value;
    $('[data-actual]', root).classList.toggle('emph', st === 'completed');
    $('[data-save-send]', root).innerHTML = st === 'completed' ? `${icon('receipt', 16)} Save & Generate Invoice` : `${icon('whatsapp', 16)} Save & Send Estimate`;
  };
  form.addEventListener('input', recalc);
  form.addEventListener('change', recalc);
  recalc();

  // ---- chips ----
  $$('[data-needles] .chip, [data-colours] .chip', root).forEach(ch => ch.onclick = () => { ch.classList.toggle('on'); ch.setAttribute('aria-pressed', ch.classList.contains('on')); });

  // ---- image ----
  const sq = $('[data-drop]', root), rm = $('[data-rm-img]', root);
  const setImg = (full, th) => {
    image = full; thumb = th;
    sq.innerHTML = th ? `<img src="${full || th}" alt="Tattoo image">` : `<span>${icon('image', 26)}<br>Reference or final artwork</span>`;
    rm.hidden = !th; $('[data-up-label]', root).textContent = th ? 'Replace image' : 'Upload image';
  };
  const takeFile = async f => {
    if (!f || !f.type.startsWith('image/')) return;
    const r = await cropImage(f, { square: true });
    if (r) setImg(r.full, r.thumb);
  };
  $('[data-file]', root).onchange = e => { takeFile(e.target.files[0]); e.target.value = ''; };
  rm.onclick = () => setImg(null, null);
  sq.ondragover = e => { e.preventDefault(); sq.classList.add('drag'); };
  sq.ondragleave = () => sq.classList.remove('drag');
  sq.ondrop = e => { e.preventDefault(); sq.classList.remove('drag'); takeFile(e.dataTransfer.files[0]); };
  if (existing && thumb) getImage(existing.id).then(full => { if (full && image === undefined) sq.querySelector('img')?.setAttribute('src', full); });

  // ---- save ----
  const submit = async send => {
    const st = form.querySelector('[name=status]:checked')?.value || 'estimate';
    const d = {
      clientId: el('clientId').value, status: st, category: el('category').value, description: el('description').value.trim(),
      startDate: el('startDate').value, endDate: el('endDate').value || el('startDate').value, startTime: el('startTime').value,
      estHours: el('estHours').value ? +el('estHours').value : '',
      actualMins: (+el('actH').value || 0) * 60 + (+el('actM').value || 0) || '',
      needles: $$('[data-needles] .chip.on', root).map(c => c.dataset.id),
      colours: $$('[data-colours] .chip.on', root).map(c => c.dataset.id),
      charge: +el('charge').value || 0, paid: +el('paid').value || 0,
      paymentMode: form.querySelector('[name=paymentMode]:checked')?.value || 'GPAY', note: el('note').value.trim(),
    };
    const errs = {
      clientId: d.clientId && getClient(d.clientId) ? '' : 'Choose a registered client from the list',
      startDate: st !== 'estimate' && !d.startDate ? 'A scheduled or completed work needs a start date' : '',
      paid: d.paid > d.charge ? 'Paid amount cannot be more than the charge' : '',
      actM: (+el('actM').value || 0) > 59 ? 'Minutes must be 0–59' : '',
    };
    Object.entries(errs).forEach(([k, m]) => setFieldError(form, k, m));
    const bad = Object.values(errs).some(Boolean);
    if (bad) { $('.has-error', root)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); toast('Please fix the highlighted fields', 'err'); return; }
    const btns = $$('.form-bar button', root); btns.forEach(b => b.disabled = true);
    try {
      const rec = await saveWork({ ...(existing || {}), ...d, thumb }, image);
      toast(existing ? 'Work updated' : 'Work added');
      location.hash = '#/works';
      if (send) setTimeout(() => openWhatsApp(rec, { onDone: () => window.dispatchEvent(new HashChangeEvent('hashchange')) }), 60);
    } catch (e) {
      btns.forEach(b => b.disabled = false);
      toast('Could not save: ' + (e.message || e), 'err');
    }
  };
  form.addEventListener('submit', e => { e.preventDefault(); submit(false); });
  $('[data-save-send]', root).onclick = () => submit(true);
}

