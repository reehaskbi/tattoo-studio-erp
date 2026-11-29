import {
  state, saveWork, deleteWork, getWork, getClient, clientName, getArtist, artistName, projectTitle, getImage, paidOf, balanceOf, depositDue,
  isOpen, isLow, inks, CATEGORIES, PROJECT_STATUSES, PAYMENT_MODES, PAYMENT_TYPES, GALLERY_KINDS, SLOTS, INVENTORY_CATEGORIES,
} from '../store.js';
import {
  esc, $, $$, toast, confirmDialog, modal, formData, setFieldError, money, fmtDate, fmtDay, fmtTime, parseDate, todayISO, addDays,
  pagerHTML, wirePager, pageHead, statusPill, avatar, emptyState, iconBtn, iconLink, demoTag, seg, setCrumbs,
} from '../ui.js';
import { icon } from '../icons.js';
import { cropImage } from '../cropper.js';
import { clientPickerHTML, wireClientPicker } from '../clientpicker.js';
import { openReceipt } from '../receipt.js';
import { sendConfirmation } from '../messages.js';
import { navigate, refreshShell } from '../app.js';
import { uid } from '../db.js';

const PAGE = 24;
const ui = { search: '', status: '', artist: '', category: '', mode: 'recent', layout: 'table', sort: 'newest', page: 1 };
const SORTS = {
  newest: ['Newest added', (a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')],
  date: ['Session date (latest)', (a, b) => (b.startDate || '').localeCompare(a.startDate || '')],
  dateAsc: ['Session date (oldest)', (a, b) => (a.startDate || '').localeCompare(b.startDate || '')],
  balance: ['Balance due', (a, b) => balanceOf(b) - balanceOf(a)],
  value: ['Project value', (a, b) => (+b.serviceCharge || 0) - (+a.serviceCharge || 0)],
};

export function renderWorks(root) {
  const t = todayISO(), since30 = addDays(t, -30);
  const done = state.works.filter(w => w.status === 'Completed');
  const ongoing = state.works.filter(isOpen);
  const recent = state.works.filter(w => (w.createdAt || '').slice(0, 10) >= since30);
  const q = ui.search.trim().toLowerCase();
  let list = state.works;
  if (q) list = list.filter(w => { const c = getClient(w.clientId); return [clientName(c), c?.nickName, c?.location, c?.mobile, w.projectName, w.category, w.description, w.placement, w.receiptNo, artistName(w.artistId)].join(' ').toLowerCase().includes(q); });
  if (ui.status === 'open') list = list.filter(isOpen); else if (ui.status) list = list.filter(w => w.status === ui.status);
  if (ui.artist) list = list.filter(w => (w.artistId || '') === (ui.artist === 'none' ? '' : ui.artist));
  if (ui.category) list = list.filter(w => w.category === ui.category);
  const filtered = q || ui.status || ui.artist || ui.category || ui.mode === 'all';
  let shown;
  if (filtered) {
    list = [...list].sort(SORTS[ui.sort][1]);
    ui.page = Math.min(ui.page, Math.max(1, Math.ceil(list.length / PAGE)));
    shown = list.slice((ui.page - 1) * PAGE, ui.page * PAGE);
  } else shown = list.slice(0, 10);

  root.innerHTML = `
    ${pageHead('Works', { sub: 'Tattoo projects from consultation to healed result.', actions: `<a class="btn btn-accent" href="#/works/new">${icon('plus', 16)} Add work</a>` })}
    <div class="kpis">
      ${kpi('Total works done', done.length.toLocaleString('en-IN'), 'check', 'sage', `${money(done.reduce((s, w) => s + (+w.serviceCharge || 0), 0))} lifetime value`, 'Completed')}
      ${kpi('Ongoing projects', ongoing.length, 'layers', 'accent', `${ongoing.filter(w => w.status === 'In Progress').length} in progress · ${ongoing.filter(w => w.status === 'Design Pending').length} in design`, 'open')}
      ${kpi('Completed projects', done.filter(w => (w.endDate || w.startDate || '') >= since30).length, 'sparkles', 'info', 'finished in the last 30 days', 'Completed')}
      ${kpi('Recent projects', recent.length, 'brush', '', 'added in the last 30 days', '')}
    </div>
    <section class="card card-flush">
      <div class="card-head">
        <div class="toolbar">
          ${seg([['recent', 'Latest 10'], ['all', 'All works']], filtered && ui.mode !== 'all' ? '' : ui.mode, 'mode')}
          <select data-status aria-label="Filter by status"><option value="">All statuses</option><option value="open" ${ui.status === 'open' ? 'selected' : ''}>Ongoing (not done)</option>${PROJECT_STATUSES.map(s => `<option ${s === ui.status ? 'selected' : ''}>${s}</option>`).join('')}</select>
          <select data-artist aria-label="Filter by artist"><option value="">All artists</option>${state.artists.map(a => `<option value="${a.id}" ${a.id === ui.artist ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}<option value="none" ${ui.artist === 'none' ? 'selected' : ''}>Unassigned</option></select>
          <select data-category aria-label="Filter by category"><option value="">All categories</option>${CATEGORIES.map(c => `<option ${c === ui.category ? 'selected' : ''}>${c}</option>`).join('')}</select>
        </div>
        <div class="toolbar">
          ${filtered ? `<select data-sort aria-label="Sort">${Object.entries(SORTS).map(([k, [l]]) => `<option value="${k}" ${k === ui.sort ? 'selected' : ''}>${l}</option>`).join('')}</select>` : ''}
          <div class="input-ic">${icon('search', 15)}<input type="search" class="search" placeholder="Search client, project, receipt…" value="${esc(ui.search)}" aria-label="Search works"></div>
          ${seg([['table', icon('list', 15)], ['grid', icon('grid', 15)]], ui.layout, 'layout')}
        </div>
      </div>
      <div class="mt">
        ${filtered ? `<p class="small muted" style="padding:0 20px">${list.length} project${list.length === 1 ? '' : 's'}${ui.status || ui.artist || ui.category ? ` · <button class="link-btn small" data-clear>Clear filters</button>` : ''}</p>` : ''}
        ${shown.length ? (ui.layout === 'grid' ? gridHTML(shown) : tableHTML(shown)) : emptyState(filtered ? 'No works match' : 'No works yet', filtered ? 'Try different filters.' : 'Add a tattoo project or book an appointment.', filtered ? '' : '<a class="btn btn-sm btn-primary" href="#/works/new">Add work</a>')}
        ${filtered ? pagerHTML(list.length, ui.page, PAGE) : state.works.length > 10 ? `<div class="pager"><span class="small muted">Showing the 10 most recent of ${state.works.length}</span><button class="link-btn small" data-mode="all">View all works</button></div>` : ''}
      </div>
    </section>`;

  const re = () => { renderWorks(root); refreshShell(); };
  const input = $('.search', root);
  input.oninput = () => { ui.search = input.value; ui.page = 1; renderWorks(root); const i = $('.search', root); i.focus(); i.setSelectionRange(i.value.length, i.value.length); };
  $$('[data-mode]', root).forEach(b => b.onclick = () => { ui.mode = b.dataset.mode; ui.page = 1; if (ui.mode === 'recent') { ui.search = ''; ui.status = ui.artist = ui.category = ''; } renderWorks(root); });
  $$('[data-layout]', root).forEach(b => b.onclick = () => { ui.layout = b.dataset.layout; renderWorks(root); });
  for (const k of ['status', 'artist', 'category', 'sort']) { const s = $(`[data-${k}]`, root); if (s && s.tagName === 'SELECT') s.onchange = () => { ui[k] = s.value; ui.page = 1; renderWorks(root); }; }
  const clr = $('[data-clear]', root); if (clr) clr.onclick = () => { ui.status = ui.artist = ui.category = ''; renderWorks(root); };
  $$('.kpi[data-kfilter]', root).forEach(k => {
    k.onclick = () => { ui.status = k.dataset.kfilter; ui.mode = 'all'; ui.page = 1; renderWorks(root); };
    k.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); k.click(); } };
  });
  wirePager(root, p => { ui.page = p; renderWorks(root); window.scrollTo(0, 0); });
  $$('[data-img]', root).forEach(b => b.onclick = e => { e.preventDefault(); showImage(b.dataset.img); });
  $$('[data-receipt]', root).forEach(b => b.onclick = () => openReceipt(b.dataset.receipt));
  $$('[data-del]', root).forEach(b => b.onclick = () => removeWork(b.dataset.del, re));
}

function kpi(label, value, ic, cls, foot, filter) {
  return `<div class="kpi" ${filter ? `data-kfilter="${filter}" role="button" tabindex="0" style="cursor:pointer" title="Show these works"` : ''}><div class="kpi-top"><span>${label}</span><span class="kpi-ic ${cls}">${icon(ic, 15)}</span></div>
    <div class="kpi-value">${value}</div><div class="kpi-foot">${foot}</div></div>`;
}

function tableHTML(list) {
  return `<div class="table-wrap"><table class="table stack">
    <thead><tr><th>Client name</th><th>Project</th><th>Location</th><th>Tattoo image</th><th>Category</th><th>Artist</th><th>Status</th><th class="opts">Options</th></tr></thead>
    <tbody>${list.map(w => {
      const c = getClient(w.clientId), a = getArtist(w.artistId);
      return `<tr>
        <td><div class="cell-main">${avatar(clientName(c), '', 30)}<div><a class="link" href="#/clients/view/${w.clientId}">${esc(clientName(c))}</a>${demoTag(w)}<div class="cell-sub">${w.startDate ? fmtDay(w.startDate) : 'Not scheduled'}</div></div></div></td>
        <td data-label="Project"><b style="font-weight:500">${esc(projectTitle(w))}</b><div class="cell-sub">${money(w.serviceCharge)}${balanceOf(w) ? ` · <span class="due">${money(balanceOf(w))} due</span>` : ''}</div></td>
        <td data-label="Location">${esc(c?.location || '—')}</td>
        <td class="hide-sm">${w.thumb ? `<button class="thumb-btn" data-img="${w.id}" aria-label="View image"><img class="thumb" src="${w.thumb}" alt="Tattoo"></button>` : `<span class="no-img">${icon('image', 16)}</span>`}</td>
        <td data-label="Category">${esc(w.category || '—')}</td>
        <td data-label="Artist">${a ? `<span class="cell-main">${avatar(a.name, a.colour, 22)}${esc(a.name)}</span>` : '<span class="muted">Unassigned</span>'}</td>
        <td>${statusPill(w.status)}</td>
        <td class="opts">${iconBtn('receipt', 'Receipt', `data-receipt="${w.id}"`)}${iconLink('edit', 'Edit work', `#/works/edit/${w.id}`)}${iconBtn('trash', 'Delete work', `data-del="${w.id}"`, 'danger')}</td></tr>`;
    }).join('')}</tbody></table></div>`;
}

function gridHTML(list) {
  return `<div class="proj-grid" style="padding:0 20px 20px">${list.map(w => {
    const c = getClient(w.clientId);
    return `<div class="proj-card">
      <a class="proj-img" href="#/works/edit/${w.id}">${w.thumb ? `<img src="${w.thumb}" alt="">` : icon('image', 26)}${statusPill(w.status)}</a>
      <div class="proj-body"><b>${esc(projectTitle(w))}</b>${demoTag(w)}<span class="cell-sub">${esc(clientName(c))} · ${esc(c?.location || '')}</span>
        <span class="cell-sub">${esc(w.category || 'Category pending')} · ${esc(artistName(w.artistId))}</span></div>
      <div class="proj-foot"><span><b class="num">${money(w.serviceCharge)}</b>${balanceOf(w) ? ` <span class="due small">· ${money(balanceOf(w))} due</span>` : ''}</span>
        <span>${iconBtn('receipt', 'Receipt', `data-receipt="${w.id}"`)}${iconLink('edit', 'Edit', `#/works/edit/${w.id}`)}</span></div></div>`;
  }).join('')}</div>`;
}

async function removeWork(id, after) {
  const w = getWork(id);
  const used = Object.keys(w.stockDeducted || {}).length, paid = paidOf(w);
  if (await confirmDialog(`Delete "${projectTitle(w)}" for ${clientName(getClient(w.clientId))}? This removes its images${paid ? ` and ${money(paid)} of payment records` : ''} and cannot be undone.${used ? ' Items it used are returned to stock.' : ''}`, { okText: 'Delete work' })) {
    await deleteWork(w.id); toast('Work deleted'); after();
  }
}

async function showImage(id) {
  const data = await getImage(id) || getWork(id)?.thumb;
  if (data) modal({ title: 'Tattoo image', wide: true, body: `<img class="full-img" src="${data}" alt="Tattoo">` });
}

// ---------------- Add / edit work ----------------
export async function renderWorkForm(root, id) {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  const w = id ? getWork(id) : null;
  if (id && !w) { setCrumbs([['Works', '#/works'], ['Not found']]); root.innerHTML = emptyState('Work not found', '', '<a class="btn btn-sm" href="#/works">Back to works</a>'); return; }
  const t = todayISO();
  const v = w ? JSON.parse(JSON.stringify(w)) : {
    clientId: params.get('client') || '', startDate: params.get('date') || '', endDate: params.get('date') || '', startTime: '', duration: '',
    status: 'Scheduled', slot: 'full', colours: [], itemQty: {}, payments: [], gallery: [], category: '', artistId: state.artists.find(a => a.active !== false)?.id || '',
  };
  let payments = v.payments || [];
  let gallery = v.gallery || [];
  const galleryPut = [], galleryDel = [];
  let main = { thumb: v.thumb || null, full: undefined };
  let statusTouched = !!w;
  const prevDeducted = w ? (w.stockDeducted || {}) : {};
  const equipItems = state.inventory.filter(i => i.category !== 'Ink');
  const groups = INVENTORY_CATEGORIES.filter(c => c !== 'Ink').map(c => [c, equipItems.filter(i => i.category === c)]).filter(([, l]) => l.length);
  const artists = state.artists.filter(a => a.active !== false || a.id === v.artistId);

  setCrumbs([['Works', '#/works'], [id ? projectTitle(w) : 'New work']]);
  root.innerHTML = `
    <a class="back-link" href="#/works">${icon('left', 14)} All works</a>
    <header class="page-head"><div><h1>${id ? esc(projectTitle(w)) : 'New tattoo work'}</h1>
      <p class="page-sub">${id ? `${esc(clientName(getClient(w.clientId)))} · created ${fmtDate((w.createdAt || '').slice(0, 10))}${w.receiptNo ? ` · Receipt ${esc(w.receiptNo)}` : ''}` : 'Client, design, schedule, equipment and payments in one record.'}</p></div>
      ${id ? `<div class="actions"><button class="btn" type="button" data-confirm>${icon('message', 16)} Send confirmation</button><button class="btn" type="button" data-receipt>${icon('receipt', 16)} Receipt</button></div>` : ''}</header>
    <form class="form" novalidate id="workForm">
    <div class="form-layout">
      <div class="stack">
        <section class="form-section"><header><span class="step">${icon('user', 15)}</span><div><h2>Client & project</h2><p>Connected to the client's profile and history.</p></div></header>
          <div class="body">
            ${clientPickerHTML(v.clientId)}
            <div class="grid-2">
              <div class="field"><label for="f-proj">Project name</label><input id="f-proj" name="projectName" value="${esc(v.projectName)}" placeholder="e.g. Koi & peony half sleeve"></div>
              <div class="field"><label for="f-cat">Category <span class="req" data-catreq></span></label><select id="f-cat" name="category"><option value="">Select category</option>${CATEGORIES.map(c => `<option ${v.category === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
              <div class="field"><label for="f-place">Tattoo placement</label><input id="f-place" name="placement" value="${esc(v.placement)}" list="placements" placeholder="e.g. Left forearm">
                <datalist id="placements">${['Forearm', 'Upper arm', 'Full sleeve', 'Half sleeve', 'Shoulder', 'Chest', 'Back', 'Ribs', 'Thigh', 'Calf', 'Ankle', 'Wrist', 'Hand', 'Neck', 'Behind ear'].map(p => `<option value="${p}">`).join('')}</datalist></div>
              <div class="field"><label for="f-size">Tattoo size</label><input id="f-size" name="size" value="${esc(v.size)}" placeholder="e.g. 12 × 8 cm"></div>
            </div>
            <div class="field"><label for="f-desc">Description</label><textarea id="f-desc" name="description" rows="3" placeholder="Design brief, style, colour palette, references discussed…">${esc(v.description)}</textarea></div>
          </div></section>

        <section class="form-section"><header><span class="step">${icon('image', 15)}</span><div><h2>Images</h2><p>Crop and reposition before saving. Drag and drop works too.</p></div></header>
          <div class="body">
            <div class="main-img">
              <div class="preview" id="mainPreview">${main.thumb ? `<img src="${main.thumb}" alt="Tattoo">` : icon('image', 28)}</div>
              <div class="tools">
                <span class="label">Tattoo image</span>
                <label class="dropzone" data-drop="main"><span class="dz-ic">${icon('upload', 18)}</span><span><b>${main.thumb ? 'Replace image' : 'Upload tattoo image'}</b><span class="small muted">Drop a photo here, or click to choose / use the camera</span></span>
                  <input type="file" accept="image/*" hidden data-file="main"></label>
                <div class="actions"><button type="button" class="btn btn-sm" data-recrop ${main.thumb ? '' : 'hidden'}>${icon('crop', 14)} Crop again</button>
                  <button type="button" class="btn btn-sm btn-danger-ghost" data-rmmain ${main.thumb ? '' : 'hidden'}>${icon('trash', 14)} Remove</button></div>
              </div>
            </div>
            <div><div class="label" style="margin-bottom:8px">Reference & before/after photos</div><div class="gallery" id="gallery"></div></div>
          </div></section>

        <section class="form-section"><header><span class="step">${icon('package', 15)}</span><div><h2>Equipment used</h2><p>Linked to Accessories inventory. Stock is deducted when the work is Completed.</p></div></header>
          <div class="body">
            ${groups.length ? `<div class="equip">${groups.map(([g, items]) => `<div class="equip-group"><h4>${g}</h4><div class="equip-list">${items.map(i => {
              const on = (+v.itemQty?.[i.id] || 0) > 0;
              return `<div class="equip-row ${on ? 'on' : ''}" data-item="${i.id}" role="checkbox" aria-checked="${on}" tabindex="0">
                <input type="checkbox" ${on ? 'checked' : ''} tabindex="-1" aria-hidden="true">
                <span class="name">${esc(i.name)}<span class="stock-tag ${isLow(i) ? 'low' : ''}">${esc(i.quantity)} in stock</span></span>
                <input class="qty" type="number" min="1" value="${esc(v.itemQty?.[i.id] || 1)}" aria-label="Quantity of ${esc(i.name)}" ${on ? '' : 'hidden'}></div>`;
            }).join('')}</div></div>`).join('')}</div>` : `<p class="muted small">No equipment in inventory yet. <a class="link" href="#/accessories">Add items in Accessories</a>.</p>`}
            <div class="note-info" data-stockmsg></div>
            <div class="field"><label>Colours used</label><div class="chips" data-colours>${inks().length ? inks().map(c => `<button type="button" class="chip ${v.colours?.includes(c.id) ? 'on' : ''}" data-id="${c.id}" aria-pressed="${!!v.colours?.includes(c.id)}"><i class="sw" style="background:${esc(c.hex || '#333')}"></i>${esc(c.name)}</button>`).join('')
              : '<span class="muted small">No inks yet. Add them in Accessories (category Ink).</span>'}</div></div>
          </div></section>

        <section class="form-section"><header><span class="step">${icon('wallet', 15)}</span><div><h2>Pricing & payments</h2><p>Deposits, part payments, final payment and refunds with UPI references.</p></div></header>
          <div class="body">
            <div class="grid-3">
              <div class="field"><label for="f-charge">Project price (estimate)</label><input id="f-charge" type="number" min="0" step="any" inputmode="decimal" name="serviceCharge" value="${esc(v.serviceCharge)}"></div>
              <div class="field"><label>Required deposit</label><input type="text" readonly tabindex="-1" data-depreq></div>
              <div class="field"><label>Balance</label><input type="text" readonly tabindex="-1" data-bal></div>
            </div>
            <div id="ledger"></div>
            <div class="grid-4" id="payRow">
              <div class="field"><label for="p-type">Type</label><select id="p-type" data-p="type">${Object.entries(PAYMENT_TYPES).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></div>
              <div class="field"><label for="p-amt">Amount</label><input id="p-amt" type="number" min="0" step="any" inputmode="decimal" data-p="amount"></div>
              <div class="field"><label for="p-mode">Method</label><select id="p-mode" data-p="mode">${PAYMENT_MODES.map(p => `<option>${p}</option>`).join('')}</select></div>
              <div class="field"><label for="p-date">Date</label><input id="p-date" type="date" data-p="date" value="${t}"></div>
            </div>
            <div class="grid-2" style="align-items:end">
              <div class="field"><label for="p-ref">UPI / transaction reference</label><input id="p-ref" data-p="ref" placeholder="Optional, e.g. UPI ref 4127…" autocomplete="off"></div>
              <div><button type="button" class="btn" data-addpay>${icon('plus', 15)} Add payment</button></div>
            </div>
          </div></section>

        <section class="form-section"><header><span class="step">${icon('edit', 15)}</span><div><h2>Notes</h2></div></header>
          <div class="body"><div class="field"><label for="f-note" class="sr-only">Note</label><textarea id="f-note" name="note" rows="3" placeholder="Aftercare given, touch-up plan, anything to remember…">${esc(v.note)}</textarea></div></div></section>
      </div>

      <aside class="aside">
        <section class="form-section"><header><span class="step">${icon('calendar', 15)}</span><div><h2>Status & schedule</h2></div></header>
          <div class="body">
            <div class="field"><label for="f-status">Project status</label><select id="f-status" name="status">${PROJECT_STATUSES.map(s => `<option ${v.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
            <div class="field"><label for="f-artist">Assigned artist</label><select id="f-artist" name="artistId"><option value="">Unassigned</option>${artists.map(a => `<option value="${a.id}" ${a.id === v.artistId ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></div>
            <div class="grid-2">
              <div class="field"><label for="f-start">Start date <span class="req">*</span></label><input id="f-start" type="date" name="startDate" value="${esc(v.startDate)}"></div>
              <div class="field"><label for="f-time">Time</label><input id="f-time" type="time" name="startTime" value="${esc(v.startTime)}"></div>
              <div class="field"><label for="f-end">End date</label><input id="f-end" type="date" name="endDate" value="${esc(v.endDate)}"></div>
              <div class="field"><label for="f-days">Total days</label><input id="f-days" type="number" min="1" name="totalDays" value="${esc(v.totalDays)}"></div>
              <div class="field"><label for="f-dur">Duration (hrs)</label><input id="f-dur" type="number" min="0.5" step="0.5" name="duration" value="${esc(v.duration)}"></div>
              <div class="field"><label for="f-slot">Day slot</label><select id="f-slot" name="slot">${Object.entries(SLOTS).map(([k, l]) => `<option value="${k}" ${(v.slot || 'full') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
            </div>
            <div class="field"><label for="f-ttime">Total time taken</label><input id="f-ttime" name="totalTime" placeholder="e.g. 6 hrs 30 min" value="${esc(v.totalTime)}"></div>
          </div></section>
        <section class="form-section"><header><span class="step">${icon('receipt', 15)}</span><div><h2>Summary</h2></div></header>
          <div class="body" id="summary" style="gap:0"></div></section>
      </aside>
    </div>
    <div class="sticky-bar"><span class="muted small" data-dirty></span><a class="btn" href="${id ? '#/works' : '#/works'}">Cancel</a>${id ? `<button type="button" class="btn btn-danger-ghost" data-delete>${icon('trash', 15)} Delete</button>` : ''}<button class="btn btn-primary" type="submit">${id ? 'Save changes' : 'Save work'}</button></div>
    </form>`;

  const form = $('#workForm', root);
  const el = n => form.elements[n];
  wireClientPicker(root, form);
  if (id) {
    $('[data-receipt]', root).onclick = () => openReceipt(id);
    $('[data-confirm]', root).onclick = () => sendConfirmation(getWork(id));
    $('[data-delete]', root).onclick = () => removeWork(id, () => navigate('#/works'));
  }

  // ---- status / category
  const syncStatus = () => { $('[data-catreq]', root).textContent = el('status').value === 'Completed' ? '*' : ''; checkStock(); summary(); };
  el('status').addEventListener('change', () => { statusTouched = true; syncStatus(); });

  // ---- equipment
  const readQty = () => Object.fromEntries($$('.equip-row.on', root).map(r => [r.dataset.item, Math.max(1, Math.floor(+$('.qty', r).value || 1))]));
  function checkStock() {
    const msg = $('[data-stockmsg]', root);
    const q = readQty(), n = Object.keys(q).length;
    if (el('status').value !== 'Completed') { msg.textContent = n ? `${n} item${n > 1 ? 's' : ''} selected. Stock will be deducted when this work is marked Completed.` : 'Select the needles, consumables and equipment used.'; msg.className = 'note-info'; return; }
    const short = Object.entries(q).map(([iid, qty]) => {
      const it = state.inventory.find(x => x.id === iid);
      const avail = (+it.quantity || 0) + (+prevDeducted[iid] || 0);
      return qty > avail ? `${it.name} (need ${qty}, have ${avail})` : null;
    }).filter(Boolean);
    msg.textContent = short.length ? `Not enough stock: ${short.join(', ')}. You can still save; stock will go below zero.` : n ? 'Saving will record a stock transaction and deduct these quantities.' : 'No equipment selected.';
    msg.className = short.length ? 'note-warn' : 'note-info';
  }
  $$('.equip-row', root).forEach(r => {
    const qty = $('.qty', r), cb = $('input[type=checkbox]', r);
    const toggle = () => { const on = !r.classList.contains('on'); r.classList.toggle('on', on); cb.checked = on; r.setAttribute('aria-checked', on); qty.hidden = !on; if (on) qty.focus(); checkStock(); };
    r.addEventListener('click', e => { if (e.target !== qty) toggle(); });
    r.addEventListener('keydown', e => { if ((e.key === ' ' || e.key === 'Enter') && e.target === r) { e.preventDefault(); toggle(); } });
    qty.addEventListener('input', checkStock);
  });
  $$('[data-colours] .chip', root).forEach(ch => ch.onclick = () => { ch.classList.toggle('on'); ch.setAttribute('aria-pressed', ch.classList.contains('on')); });

  // ---- schedule
  const calcDays = () => { const s = el('startDate').value, e = el('endDate').value; if (s && e && e >= s) el('totalDays').value = Math.round((parseDate(e) - parseDate(s)) / 86400000) + 1; };
  el('startDate').addEventListener('change', () => {
    if (!el('endDate').value || el('endDate').value < el('startDate').value) el('endDate').value = el('startDate').value;
    calcDays();
    if (!statusTouched && el('startDate').value) { el('status').value = el('startDate').value < t ? 'Completed' : 'Scheduled'; syncStatus(); }
  });
  el('endDate').addEventListener('change', calcDays);

  // ---- payments
  const total = () => +el('serviceCharge').value || 0;
  function renderLedger() {
    const host = $('#ledger', root);
    host.innerHTML = payments.length ? `<table class="ledger"><thead><tr><th>Date</th><th>Type</th><th>Method</th><th>Reference</th><th class="num">Amount</th><th></th></tr></thead>
      <tbody>${[...payments].sort((a, b) => (a.date || '').localeCompare(b.date || '')).map(p => `<tr class="${p.type === 'refund' ? 'refund' : ''}"><td class="nowrap">${fmtDate(p.date)}</td><td>${esc(PAYMENT_TYPES[p.type] || p.type)}</td><td>${esc(p.mode)}</td>
        <td class="small muted">${esc(p.ref || '—')}</td><td class="num">${p.type === 'refund' ? '−' : ''}${money(p.amount)}</td><td>${iconBtn('x', 'Remove payment', `data-rmpay="${p.id}"`, 'danger')}</td></tr>`).join('')}</tbody></table>`
      : '<div class="note-info">No payments recorded yet.</div>';
    $$('[data-rmpay]', host).forEach(b => b.onclick = () => { payments = payments.filter(p => p.id !== b.dataset.rmpay); renderLedger(); summary(); });
  }
  $('[data-addpay]', root).onclick = () => {
    const get = k => $(`[data-p="${k}"]`, root);
    const amount = +get('amount').value;
    if (!(amount > 0)) { get('amount').focus(); get('amount').closest('.field').classList.add('has-error'); return; }
    get('amount').closest('.field').classList.remove('has-error');
    payments.push({ id: uid(), type: get('type').value, amount, mode: get('mode').value, date: get('date').value || t, ref: get('ref').value.trim() });
    get('amount').value = ''; get('ref').value = '';
    if (get('type').value === 'deposit') get('type').value = 'payment';
    renderLedger(); summary(); toast('Payment added. Save the work to keep it.');
  };
  el('serviceCharge').addEventListener('input', summary);

  function summary() {
    const rec = { serviceCharge: total(), payments, status: el('status').value };
    const paid = paidOf(rec), bal = balanceOf(rec), dep = depositDue(rec);
    $('[data-depreq]', root).value = `${money(dep)} (${state.settings.depositPercent}%)`;
    $('[data-bal]', root).value = money(bal);
    const refunds = payments.filter(p => p.type === 'refund').reduce((s, p) => s + (+p.amount || 0), 0);
    $('#summary', root).innerHTML = `
      <div class="summary-row"><span class="muted">Status</span>${statusPill(el('status').value)}</div>
      <div class="summary-row"><span class="muted">Project price</span><b>${money(total())}</b></div>
      <div class="summary-row"><span class="muted">Deposit required</span><b>${money(dep)}</b></div>
      <div class="summary-row"><span class="muted">Paid</span><b class="ok-text">${money(paid + refunds)}</b></div>
      ${refunds ? `<div class="summary-row"><span class="muted">Refunded</span><b class="due">−${money(refunds)}</b></div>` : ''}
      <div class="summary-row total"><span>Balance due</span><b class="${bal ? 'due' : 'ok-text'}">${money(bal)}</b></div>
      ${dep > paid && el('status').value !== 'Completed' && el('status').value !== 'Cancelled' ? `<div class="note-warn" style="margin-top:10px">${money(dep - paid)} deposit still needed to confirm this booking.</div>` : ''}`;
  }

  // ---- images
  const mainPreview = $('#mainPreview', root);
  const setMain = r => {
    main = r;
    mainPreview.innerHTML = r.thumb ? `<img src="${r.full || r.thumb}" alt="Tattoo">` : icon('image', 28);
    $('[data-rmmain]', root).hidden = $('[data-recrop]', root).hidden = !r.thumb;
    $('[data-drop="main"] b', root).textContent = r.thumb ? 'Replace image' : 'Upload tattoo image';
    const img = $('img', mainPreview); if (img) img.onclick = () => modal({ title: 'Tattoo image', wide: true, body: `<img class="full-img" src="${img.src}" alt="">` });
  };
  if (w && w.thumb) getImage(w.id).then(d => { if (d && main.full === undefined) { const p = $('img', mainPreview); if (p) p.src = d; } });
  const pickMain = async file => { const r = await cropImage(file); if (r) setMain(r); };
  $('[data-rmmain]', root).onclick = () => setMain({ thumb: null, full: null });
  $('[data-recrop]', root).onclick = async () => {
    const src = $('img', mainPreview)?.src; if (!src) return;
    const blob = await (await fetch(src)).blob();
    pickMain(new File([blob], 'image.jpg', { type: blob.type }));
  };
  setMain(main);

  function renderGallery() {
    const host = $('#gallery', root);
    host.innerHTML = gallery.map(g => `<div class="g-item"><img src="${g.thumb}" alt="${esc(GALLERY_KINDS[g.kind])} photo" data-gimg="${g.id}"><span class="g-kind">${esc(GALLERY_KINDS[g.kind])}</span>
        <button type="button" class="g-del" data-gdel="${g.id}" aria-label="Remove photo">${icon('x', 14)}</button></div>`).join('')
      + Object.entries(GALLERY_KINDS).map(([k, l]) => `<label class="g-add" data-drop="${k}">${icon('plus', 18)}<span>Add ${l.toLowerCase()}</span><input type="file" accept="image/*" multiple hidden data-file="${k}"></label>`).join('');
    $$('[data-gdel]', host).forEach(b => b.onclick = () => { const gid = b.dataset.gdel; gallery = gallery.filter(g => g.id !== gid); const i = galleryPut.findIndex(x => x.id === gid); if (i >= 0) galleryPut.splice(i, 1); else galleryDel.push(gid); renderGallery(); });
    $$('[data-gimg]', host).forEach(img => img.onclick = async () => {
      const data = galleryPut.find(x => x.id === img.dataset.gimg)?.data || await getImage(img.dataset.gimg) || img.src;
      modal({ title: img.alt, wide: true, body: `<img class="full-img" src="${data}" alt="">` });
    });
    wireDrops(host);
  }
  async function addGallery(kind, files) {
    for (const f of files) {
      const r = await cropImage(f);
      if (!r) continue;
      const gid = uid();
      gallery.push({ id: gid, kind, thumb: r.thumb }); galleryPut.push({ id: gid, data: r.full });
    }
    renderGallery();
  }
  function wireDrops(scope) {
    $$('[data-drop]', scope).forEach(z => {
      const kind = z.dataset.drop;
      const input = $('input[type=file]', z);
      input.onchange = () => { const files = [...input.files]; input.value = ''; if (!files.length) return; kind === 'main' ? pickMain(files[0]) : addGallery(kind, files); };
      z.ondragover = e => { e.preventDefault(); z.classList.add('drag'); };
      z.ondragleave = () => z.classList.remove('drag');
      z.ondrop = e => {
        e.preventDefault(); z.classList.remove('drag');
        const files = [...e.dataTransfer.files].filter(f => f.type.startsWith('image/'));
        if (!files.length) return toast('Drop an image file', 'err');
        kind === 'main' ? pickMain(files[0]) : addGallery(kind, files);
      };
    });
  }
  wireDrops($('.main-img', root));
  renderGallery();
  renderLedger();
  syncStatus();
  if (!id && v.startDate) el('startDate').dispatchEvent(new Event('change'));

  // ---- submit
  form.onsubmit = async e => {
    e.preventDefault();
    const d = formData(form);
    let ok = true;
    if (!d.clientId) { setFieldError(form, 'clientId', 'Choose a registered client, or add a new one.'); ok = false; }
    const needCat = d.status === 'Completed' && !d.category;
    setFieldError(form, 'category', needCat ? 'Choose a category to complete the work.' : ''); ok &&= !needCat;
    const needDate = !d.startDate && !['Consultation', 'Design Pending', 'Cancelled'].includes(d.status);
    setFieldError(form, 'startDate', needDate ? 'Start date is required for scheduled work.' : ''); ok &&= !needDate;
    if (d.endDate && d.startDate && d.endDate < d.startDate) { setFieldError(form, 'endDate', 'End date is before start date.'); ok = false; }
    else setFieldError(form, 'endDate', '');
    if (!ok) { $('.has-error input, .has-error select', form)?.focus(); toast('Please fix the highlighted fields', 'err'); return; }
    const rec = {
      ...(w || {}), ...d,
      endDate: d.endDate || d.startDate,
      serviceCharge: +d.serviceCharge || 0,
      totalDays: d.totalDays ? +d.totalDays : '',
      duration: d.duration ? +d.duration : '',
      itemQty: readQty(),
      colours: $$('[data-colours] .chip.on', root).map(c => c.dataset.id),
      payments, gallery, thumb: main.thumb,
    };
    const saved = await saveWork(rec, { main: main.full, put: galleryPut, del: galleryDel });
    toast(id ? 'Work updated' : 'Work saved');
    if (saved.status === 'Completed' && w?.status !== 'Completed') toast('Aftercare check-ins scheduled');
    navigate(params.get('from') === 'client' ? `#/clients/view/${saved.clientId}` : '#/works');
  };
}

