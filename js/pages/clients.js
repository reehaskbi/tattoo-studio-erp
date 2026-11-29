import { state, saveClient, deleteClient, getClient, findClientByMobile, clientName, normalizeMobile, isBookingOnly } from '../store.js';
import { esc, $, $$, toast, confirmDialog, alertDialog, formData, setFieldError, pagerHTML, wirePager, money, fmtDate } from '../ui.js';
import { openReceipt } from '../receipt.js';
import { navigate } from '../app.js';

const PAGE = 25;
const ui = { search: '', mode: 'recent', sort: 'newest', page: 1 };

const SORTS = {
  newest: ['Newest first', (a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')],
  name: ['Name A–Z', (a, b) => clientName(a).localeCompare(clientName(b))],
  location: ['Location', (a, b) => (a.location || '').localeCompare(b.location || '') || clientName(a).localeCompare(clientName(b))],
};

export function renderClients(root) {
  const q = ui.search.toLowerCase();
  let list = q
    ? state.clients.filter(c => [c.firstName, c.lastName, c.nickName, c.location, c.mobile].join(' ').toLowerCase().includes(q))
    : state.clients;
  const showAll = q || ui.mode === 'all';
  let shown;
  if (showAll) {
    list = [...list].sort(SORTS[ui.sort][1]);
    const pages = Math.max(1, Math.ceil(list.length / PAGE));
    ui.page = Math.min(ui.page, pages);
    shown = list.slice((ui.page - 1) * PAGE, ui.page * PAGE);
  } else shown = list.slice(0, 10);

  root.innerHTML = `
    <div class="page-head"><h1>Clients</h1><div class="actions"><a class="btn btn-primary" href="#/clients/new">+ Add Client</a></div></div>
    <div class="counter"><span>Total Clients</span><b>${state.clients.length.toLocaleString('en-IN')}</b></div>
    <section class="card">
      <div class="card-head">
        <div class="seg" role="group" aria-label="List">
          <button class="seg-btn ${!q && ui.mode === 'recent' ? 'active' : ''}" data-mode="recent">Last 10</button>
          <button class="seg-btn ${showAll ? 'active' : ''}" data-mode="all">All clients</button></div>
        <div class="toolbar">
          ${showAll ? `<select data-sort aria-label="Sort">${Object.entries(SORTS).map(([k, [l]]) => `<option value="${k}" ${k === ui.sort ? 'selected' : ''}>${l}</option>`).join('')}</select>` : ''}
          <input type="search" class="search" placeholder="Search name, mobile, location…" value="${esc(ui.search)}" aria-label="Search clients"></div></div>
      ${q ? `<p class="small muted">${list.length} match${list.length === 1 ? '' : 'es'}</p>` : ''}
      ${shown.length ? `<div class="table-wrap"><table class="table">
        <thead><tr><th>Name</th><th>Mobile</th><th>Location</th><th class="opts">Options</th></tr></thead>
        <tbody>${shown.map(c => `<tr>
          <td><a class="link" href="#/clients/view/${c.id}">${esc(clientName(c))}</a>${c.nickName ? ` <span class="muted">(${esc(c.nickName)})</span>` : ''}</td>
          <td><a class="link" href="tel:${esc(c.mobile)}">${esc(c.mobile)}</a></td><td>${esc(c.location)}</td>
          <td class="opts"><a class="btn btn-sm" href="#/clients/view/${c.id}">History</a>
            <a class="btn btn-sm" href="#/clients/edit/${c.id}">Edit</a>
            <button class="btn btn-sm btn-danger-ghost" data-del="${c.id}">Delete</button></td></tr>`).join('')}</tbody></table></div>`
        : `<p class="empty">${q ? 'No clients match your search.' : 'No clients yet. <a href="#/clients/new">Add your first client</a>.'}</p>`}
      ${showAll ? pagerHTML(list.length, ui.page, PAGE) : ''}
    </section>`;

  const input = $('.search', root);
  input.oninput = () => { ui.search = input.value; ui.page = 1; renderClients(root); const i = $('.search', root); i.focus(); i.setSelectionRange(i.value.length, i.value.length); };
  $$('[data-mode]', root).forEach(b => b.onclick = () => { ui.mode = b.dataset.mode; ui.search = ''; ui.page = 1; renderClients(root); });
  const sort = $('[data-sort]', root); if (sort) sort.onchange = () => { ui.sort = sort.value; ui.page = 1; renderClients(root); };
  wirePager(root, p => { ui.page = p; renderClients(root); window.scrollTo(0, 0); });
  $$('[data-del]', root).forEach(b => b.onclick = () => removeClient(b.dataset.del, () => renderClients(root)));
}

async function removeClient(id, after) {
  const c = getClient(id);
  const works = state.works.filter(w => w.clientId === c.id).length;
  if (works) return alertDialog('Cannot delete', `${clientName(c)} has ${works} work(s). Delete those works first.`);
  if (await confirmDialog(`Delete client "${clientName(c)}"? This cannot be undone.`)) {
    await deleteClient(c.id); toast('Client deleted'); after();
  }
}

// ---------------- Client history ----------------
export function renderClientView(root, id) {
  const c = getClient(id);
  if (!c) { root.innerHTML = '<p class="empty">Client not found.</p>'; return; }
  const works = state.works.filter(w => w.clientId === id).sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''));
  const charged = works.reduce((s, w) => s + (+w.serviceCharge || 0), 0);
  const paid = works.reduce((s, w) => s + (+w.paidAmount || 0), 0);
  const done = works.filter(w => w.status === 'Completed').length;

  root.innerHTML = `
    <div class="page-head"><div><a class="link small" href="#/clients">‹ Clients</a><h1>${esc(clientName(c))}${c.nickName ? ` <span class="muted h-sub">(${esc(c.nickName)})</span>` : ''}</h1></div>
      <div class="actions"><a class="btn" href="#/clients/edit/${c.id}">Edit client</a><a class="btn btn-primary" href="#/works/new?client=${c.id}">+ Add Work</a></div></div>
    <section class="card client-card">
      <div><span class="muted small">Mobile</span><b><a class="link" href="tel:${esc(c.mobile)}">${esc(c.mobile)}</a></b></div>
      <div><span class="muted small">Location</span><b>${esc(c.location || '—')}</b></div>
      <div><span class="muted small">Age</span><b>${esc(c.age || '—')}</b></div>
      <div><span class="muted small">Client since</span><b>${c.createdAt ? fmtDate(c.createdAt.slice(0, 10)) : '—'}</b></div>
    </section>
    <div class="kpis">
      <div class="kpi"><span>Works</span><b>${works.length}</b><small>${done} completed</small></div>
      <div class="kpi"><span>Total charged</span><b>${money(charged)}</b><small></small></div>
      <div class="kpi"><span>Total paid</span><b>${money(paid)}</b><small></small></div>
      <div class="kpi"><span>Balance due</span><b class="${charged - paid > 0 ? 'due' : ''}">${money(charged - paid)}</b><small></small></div>
    </div>
    <section class="card"><h2>Work history</h2>
      ${works.length ? `<div class="table-wrap"><table class="table">
        <thead><tr><th>Date</th><th>Image</th><th>Work</th><th>Status</th><th class="num">Charge</th><th class="num">Paid</th><th class="num">Balance</th><th class="opts">Options</th></tr></thead>
        <tbody>${works.map(w => `<tr>
          <td class="nowrap">${fmtDate(w.startDate)}</td>
          <td>${w.thumb ? `<img class="thumb" src="${w.thumb}" alt="Tattoo">` : '<span class="muted">—</span>'}</td>
          <td>${isBookingOnly(w) ? '<span class="muted">Booking — details pending</span>' : esc(w.category)}<div class="small muted">${esc((w.description || '').slice(0, 80))}</div></td>
          <td><span class="pill pill-${(w.status || 'Booked').toLowerCase()}">${esc(w.status || 'Booked')}</span></td>
          <td class="num" data-label="Charge">${money(w.serviceCharge)}</td><td class="num" data-label="Paid">${money(w.paidAmount)}</td>
          <td class="num" data-label="Balance">${money((+w.serviceCharge || 0) - (+w.paidAmount || 0))}</td>
          <td class="opts"><button class="btn btn-sm" data-receipt="${w.id}">Receipt</button><a class="btn btn-sm" href="#/works/edit/${w.id}">Edit</a></td></tr>`).join('')}
        </tbody></table></div>` : '<p class="empty">No works for this client yet.</p>'}
    </section>`;
  $$('[data-receipt]', root).forEach(b => b.onclick = () => openReceipt(b.dataset.receipt));
}

// ---------------- Form ----------------
export function renderClientForm(root, id) {
  const c = id ? getClient(id) : {};
  if (id && !c) { root.innerHTML = '<p class="empty">Client not found.</p>'; return; }
  const returnTo = new URLSearchParams(location.hash.split('?')[1] || '').get('return');

  root.innerHTML = `
    <div class="page-head"><h1>${id ? 'Edit Client' : 'Add Client'}</h1></div>
    <form class="card form" novalidate>
      <div class="grid-2">
        <div class="field"><label for="f-first">First Name *</label><input id="f-first" name="firstName" required value="${esc(c.firstName)}" autocomplete="off"></div>
        <div class="field"><label for="f-last">Last Name</label><input id="f-last" name="lastName" value="${esc(c.lastName)}" autocomplete="off"></div>
        <div class="field"><label for="f-nick">Nick Name</label><input id="f-nick" name="nickName" value="${esc(c.nickName)}" autocomplete="off"></div>
        <div class="field"><label for="f-loc">Location *</label><input id="f-loc" name="location" required value="${esc(c.location)}" list="locations" autocomplete="off">
          <datalist id="locations">${[...new Set(state.clients.map(x => x.location).filter(Boolean))].map(l => `<option value="${esc(l)}">`).join('')}</datalist></div>
        <div class="field"><label for="f-mob">Mobile *</label><input id="f-mob" name="mobile" type="tel" inputmode="numeric" required value="${esc(c.mobile)}" autocomplete="off"></div>
        <div class="field"><label for="f-age">Age</label><input id="f-age" name="age" type="number" min="1" max="120" value="${esc(c.age)}"></div>
      </div>
      <div class="form-actions"><a class="btn" href="#/clients">Cancel</a><button class="btn btn-primary" type="submit">${id ? 'Save changes' : 'Add Client'}</button></div>
    </form>`;

  const form = $('form', root);
  const checkMobile = () => {
    const dup = findClientByMobile(form.elements.mobile.value, id);
    setFieldError(form, 'mobile', dup
      ? `This mobile number already belongs to <b>${esc(clientName(dup))}</b> (${esc(dup.location || 'no location')}). <a href="#/clients/view/${dup.id}">Open client</a>`
      : '');
    return !dup;
  };
  form.elements.mobile.addEventListener('input', checkMobile);

  form.onsubmit = async e => {
    e.preventDefault();
    const d = formData(form);
    let ok = true;
    setFieldError(form, 'firstName', d.firstName ? '' : 'First name is required.'); ok &&= !!d.firstName;
    setFieldError(form, 'location', d.location ? '' : 'Location is required.'); ok &&= !!d.location;
    const m = normalizeMobile(d.mobile);
    if (m.length < 10 || m.length > 15) { setFieldError(form, 'mobile', 'Enter a valid mobile number (10–15 digits).'); ok = false; }
    else if (!checkMobile()) ok = false;
    if (!ok) { $('.has-error input', form)?.focus(); return; }
    const saved = await saveClient({ ...c, ...d });
    toast(id ? 'Client updated' : 'Client added');
    if (returnTo === 'work') navigate(`#/works/new?client=${saved.id}`);
    else if (returnTo === 'booking') navigate(`#/home?book=${saved.id}`);
    else navigate(id ? `#/clients/view/${saved.id}` : '#/clients');
  };
}
