import {
  state, deleteClient, getClient, clientName, clientWorks, lastVisit, isReturning, artistName, projectTitle, paidOf, balanceOf,
  saveClient, saveFollowup, deleteFollowup, getImage, PAYMENT_TYPES, GALLERY_KINDS, isOpen,
} from '../store.js';
import {
  esc, $, $$, toast, confirmDialog, alertDialog, pagerHTML, wirePager, money, fmtDate, fmtDay, fmtTime, todayISO, addDays,
  pageHead, avatar, statusPill, emptyState, iconBtn, iconLink, demoTag, modal, seg, setCrumbs,
} from '../ui.js';
import { icon } from '../icons.js';
import { openClientDrawer } from '../clientform.js';
import { openAppointment } from '../booking.js';
import { openReceipt } from '../receipt.js';
import { openWhatsApp } from '../messages.js';
import { navigate, refreshShell } from '../app.js';

const PAGE = 25;
const ui = { search: '', filter: 'recent', sort: 'newest', page: 1 };
const SORTS = {
  newest: ['Newest first', (a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')],
  name: ['Name A–Z', (a, b) => clientName(a).localeCompare(clientName(b))],
  visit: ['Last visit', (a, b) => lastVisit(b.id).localeCompare(lastVisit(a.id))],
  location: ['Location', (a, b) => (a.location || '').localeCompare(b.location || '') || clientName(a).localeCompare(clientName(b))],
};

export function renderClients(root, { open } = {}) {
  const t = todayISO(), since30 = addDays(t, -30);
  const recent = state.clients.filter(c => (c.createdAt || '').slice(0, 10) >= since30);
  const returning = state.clients.filter(c => isReturning(c.id));
  const owing = state.clients.filter(c => clientWorks(c.id).some(w => balanceOf(w) > 0));

  const q = ui.search.trim().toLowerCase(), digits = q.replace(/\D/g, '');
  let list = state.clients;
  if (q) list = list.filter(c => [c.firstName, c.lastName, c.nickName, c.location, c.email].join(' ').toLowerCase().includes(q) || (digits.length >= 3 && c.mobile.includes(digits)));
  if (ui.filter === 'returning') list = list.filter(c => isReturning(c.id));
  if (ui.filter === 'new') list = list.filter(c => (c.createdAt || '').slice(0, 10) >= since30);
  if (ui.filter === 'owing') list = list.filter(c => clientWorks(c.id).some(w => balanceOf(w) > 0));
  const showAll = q || ui.filter !== 'recent';
  let shown;
  if (showAll) {
    list = [...list].sort(SORTS[ui.sort][1]);
    ui.page = Math.min(ui.page, Math.max(1, Math.ceil(list.length / PAGE)));
    shown = list.slice((ui.page - 1) * PAGE, ui.page * PAGE);
  } else shown = list.slice(0, 10);

  root.innerHTML = `
    ${pageHead('Clients', { sub: 'Every client record connects their appointments, projects, payments and aftercare.',
      actions: `<button class="btn btn-accent" data-add>${icon('plus', 16)} Add client</button>` })}
    <div class="kpis">
      ${kpi('Total clients', state.clients.length.toLocaleString('en-IN'), 'users', '', `${state.clients.filter(c => clientWorks(c.id).some(isOpen)).length} with open projects`)}
      ${kpi('Recently added', recent.length, 'sparkles', 'accent', 'in the last 30 days')}
      ${kpi('Returning clients', returning.length, 'repeat', 'sage', state.clients.length ? `${Math.round(returning.length / state.clients.length * 100)}% retention` : '—')}
      ${kpi('Outstanding balances', owing.length, 'wallet', 'warn', `${money(state.works.reduce((s, w) => s + balanceOf(w), 0))} to collect`)}
    </div>
    <section class="card card-flush">
      <div class="card-head">
        <div class="toolbar">${seg([['recent', 'Latest 10'], ['all', 'All'], ['new', 'New'], ['returning', 'Returning'], ['owing', 'With balance']], q ? '' : ui.filter, 'filter')}</div>
        <div class="toolbar">
          ${showAll ? `<select data-sort aria-label="Sort clients">${Object.entries(SORTS).map(([k, [l]]) => `<option value="${k}" ${k === ui.sort ? 'selected' : ''}>${l}</option>`).join('')}</select>` : ''}
          <div class="input-ic">${icon('search', 15)}<input type="search" class="search" placeholder="Search name, mobile, location…" value="${esc(ui.search)}" aria-label="Search clients"></div>
        </div>
      </div>
      <div class="mt">
      ${q ? `<p class="small muted" style="padding:0 20px">${list.length} match${list.length === 1 ? '' : 'es'}</p>` : ''}
      ${shown.length ? `<div class="table-wrap"><table class="table stack">
        <thead><tr><th>Client name</th><th>Mobile number</th><th>Location</th><th>Last visit</th><th class="num">Projects</th><th class="opts">Options</th></tr></thead>
        <tbody>${shown.map(c => {
          const works = clientWorks(c.id), lv = lastVisit(c.id), bal = works.reduce((s, w) => s + balanceOf(w), 0);
          return `<tr>
          <td><div class="cell-main">${avatar(clientName(c), '', 34)}<div><a class="link" href="#/clients/view/${c.id}">${esc(clientName(c))}</a>${demoTag(c)}
            <div class="cell-sub">${c.nickName ? `“${esc(c.nickName)}”` : ''}${c.nickName && isReturning(c.id) ? ' · ' : ''}${isReturning(c.id) ? 'Returning' : ''}</div></div></div></td>
          <td class="nowrap" data-label="Mobile"><a class="link" href="tel:${esc(c.mobile)}">${esc(c.mobile)}</a></td>
          <td data-label="Location">${esc(c.location || '—')}</td>
          <td class="nowrap" data-label="Last visit">${lv ? fmtDay(lv) : '<span class="muted">No visits yet</span>'}</td>
          <td class="num" data-label="Projects">${works.length}${bal ? `<div class="cell-sub due">${money(bal)} due</div>` : ''}</td>
          <td class="opts">${iconLink('eye', 'View profile', `#/clients/view/${c.id}`)}${iconBtn('edit', 'Edit client', `data-edit="${c.id}"`)}${iconBtn('trash', 'Delete client', `data-del="${c.id}"`, 'danger')}</td></tr>`;
        }).join('')}</tbody></table></div>`
        : emptyState(q || ui.filter !== 'recent' ? 'No clients match' : 'No clients yet', q ? 'Try another name or number.' : 'Add your first client to start booking.', q ? '' : '<button class="btn btn-sm btn-primary" data-add>Add client</button>')}
      ${showAll ? pagerHTML(list.length, ui.page, PAGE) : state.clients.length > 10 ? `<div class="pager"><span class="small muted">Showing the 10 most recent of ${state.clients.length}</span><button class="link-btn small" data-filter="all">View all clients</button></div>` : ''}
      </div>
    </section>`;

  const rerender = () => { renderClients(root); refreshShell(); };
  const input = $('.search', root);
  input.oninput = () => { ui.search = input.value; ui.page = 1; renderClients(root); const i = $('.search', root); i.focus(); i.setSelectionRange(i.value.length, i.value.length); };
  $$('[data-filter]', root).forEach(b => b.onclick = () => { ui.filter = b.dataset.filter; ui.search = ''; ui.page = 1; renderClients(root); });
  const sort = $('[data-sort]', root); if (sort) sort.onchange = () => { ui.sort = sort.value; ui.page = 1; renderClients(root); };
  wirePager(root, p => { ui.page = p; renderClients(root); window.scrollTo(0, 0); });
  $$('[data-add]', root).forEach(b => b.onclick = () => openClientDrawer({ onSaved: rerender }));
  $$('[data-edit]', root).forEach(b => b.onclick = () => openClientDrawer({ id: b.dataset.edit, onSaved: rerender }));
  $$('[data-del]', root).forEach(b => b.onclick = () => removeClient(b.dataset.del, rerender));

  if (open) {
    const returnTo = new URLSearchParams(location.hash.split('?')[1] || '').get('return');
    history.replaceState(null, '', '#/clients');
    openClientDrawer({
      id: open === 'new' ? null : open,
      onSaved: c => returnTo === 'work' ? navigate(`#/works/new?client=${c.id}`) : returnTo === 'booking' ? navigate(`#/home?book=${c.id}`) : rerender(),
    });
  }
}

function kpi(label, value, ic, cls, foot) {
  return `<div class="kpi"><div class="kpi-top"><span>${label}</span><span class="kpi-ic ${cls}">${icon(ic, 15)}</span></div>
    <div class="kpi-value">${value}</div><div class="kpi-foot">${foot}</div></div>`;
}

async function removeClient(id, after) {
  const c = getClient(id);
  const works = clientWorks(c.id).length;
  if (works) return alertDialog('Client has projects', `${clientName(c)} has ${works} project(s) and appointment(s). Delete those first so payment history is not lost.`);
  if (await confirmDialog(`Delete client "${clientName(c)}"? This cannot be undone.`, { okText: 'Delete client' })) {
    for (const f of state.followups.filter(f => f.clientId === id)) await deleteFollowup(f.id);
    await deleteClient(c.id); toast('Client deleted'); after();
  }
}

// ---------------- Client profile ----------------
export function renderClientView(root, id) {
  const c = getClient(id);
  if (!c) { setCrumbs([['Clients', '#/clients'], ['Not found']]); root.innerHTML = emptyState('Client not found', 'This record may have been deleted.', '<a class="btn btn-sm" href="#/clients">Back to clients</a>'); return; }
  const tab = new URLSearchParams(location.hash.split('?')[1] || '').get('tab') || 'overview';
  const works = clientWorks(id).sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''));
  const billed = works.filter(w => w.status !== 'Cancelled').reduce((s, w) => s + (+w.serviceCharge || 0), 0);
  const paid = works.reduce((s, w) => s + paidOf(w), 0);
  const due = works.reduce((s, w) => s + balanceOf(w), 0);
  const payments = works.flatMap(w => (w.payments || []).map(p => ({ ...p, w }))).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const gallery = works.flatMap(w => [...(w.thumb ? [{ id: w.id, kind: 'final', thumb: w.thumb, w }] : []), ...(w.gallery || []).map(g => ({ ...g, w }))]);
  const fups = state.followups.filter(f => f.clientId === id);
  const t = todayISO();
  const tabs = [['overview', 'Overview'], ['projects', 'Projects', works.length], ['appointments', 'Appointments', works.filter(w => w.startDate).length],
    ['payments', 'Payments', payments.length], ['gallery', 'Images', gallery.length], ['aftercare', 'Aftercare', fups.filter(f => !f.done).length]];

  setCrumbs([['Clients', '#/clients'], [clientName(c)]]);
  root.innerHTML = `
    <a class="back-link" href="#/clients">${icon('left', 14)} All clients</a>
    <header class="page-head">
      <div class="profile-hero">${avatar(clientName(c), '', 64)}
        <div><h1>${esc(clientName(c))}${c.nickName ? ` <span class="muted" style="font-size:18px">“${esc(c.nickName)}”</span>` : ''}${demoTag(c)}</h1>
          <div class="meta-row"><a href="tel:${esc(c.mobile)}">${icon('phone', 14)} ${esc(c.mobile)}</a><span>${icon('pin', 14)} ${esc(c.location || '—')}</span>
            ${c.age ? `<span>${icon('user', 14)} ${esc(c.age)} yrs</span>` : ''}<span>${icon('calendar', 14)} Client since ${fmtDate((c.createdAt || '').slice(0, 10))}</span></div></div></div>
      <div class="actions">
        <button class="btn" data-wa>${icon('message', 16)} WhatsApp</button>
        <button class="btn" data-edit>${icon('edit', 16)} Edit</button>
        <button class="btn" data-book>${icon('calendar', 16)} Appointment</button>
        <a class="btn btn-accent" href="#/works/new?client=${c.id}">${icon('plus', 16)} New project</a></div>
    </header>
    <div class="kpis">
      ${kpi('Projects', works.length, 'brush', '', `${works.filter(w => w.status === 'Completed').length} completed · ${works.filter(isOpen).length} open`)}
      ${kpi('Total billed', money(billed), 'receipt', 'accent', 'excluding cancelled')}
      ${kpi('Paid', money(paid), 'wallet', 'sage', `${payments.length} transaction${payments.length === 1 ? '' : 's'}`)}
      ${kpi('Outstanding', `<span class="${due ? 'due' : ''}">${money(due)}</span>`, 'alert', due ? 'warn' : '', due ? 'balance to collect' : 'all settled')}
    </div>
    <nav class="tabs" role="tablist">${tabs.map(([k, l, n]) => `<button role="tab" class="tab ${tab === k ? 'active' : ''}" aria-selected="${tab === k}" data-tab="${k}">${l}${n ? ` <span class="count">${n}</span>` : ''}</button>`).join('')}</nav>
    <div id="tabBody"></div>`;

  const rerender = () => { renderClientView(root, id); refreshShell(); };
  $$('[data-tab]', root).forEach(b => b.onclick = () => { history.replaceState(null, '', `#/clients/view/${id}?tab=${b.dataset.tab}`); renderClientView(root, id); });
  $('[data-edit]', root).onclick = () => openClientDrawer({ id, onSaved: rerender });
  $('[data-book]', root).onclick = () => openAppointment({ clientId: id, onSaved: rerender });
  $('[data-wa]', root).onclick = () => openWhatsApp(c, `Hi ${c.firstName}, `);
  const body = $('#tabBody', root);

  const workRow = w => `<tr>
    <td><div class="cell-main">${w.thumb ? `<img class="thumb" src="${w.thumb}" alt="">` : `<span class="no-img">${icon('image', 16)}</span>`}
      <div><a class="link" href="#/works/edit/${w.id}">${esc(projectTitle(w))}</a>${demoTag(w)}<div class="cell-sub">${esc([w.category, w.placement].filter(Boolean).join(' · '))}</div></div></div></td>
    <td class="nowrap" data-label="Date">${w.startDate ? fmtDate(w.startDate) : '—'}${w.startTime ? `<div class="cell-sub">${fmtTime(w.startTime)}</div>` : ''}</td>
    <td data-label="Artist">${esc(artistName(w.artistId))}</td>
    <td>${statusPill(w.status)}</td>
    <td class="num" data-label="Price">${money(w.serviceCharge)}</td>
    <td class="num" data-label="Balance">${balanceOf(w) ? `<span class="due">${money(balanceOf(w))}</span>` : '<span class="ok-text">Paid</span>'}</td>
    <td class="opts">${iconBtn('receipt', 'Receipt', `data-receipt="${w.id}"`)}${iconLink('edit', 'Edit project', `#/works/edit/${w.id}`)}</td></tr>`;
  const workTable = list => list.length ? `<section class="card card-flush"><div class="table-wrap"><table class="table stack">
    <thead><tr><th>Project</th><th>Date</th><th>Artist</th><th>Status</th><th class="num">Price</th><th class="num">Balance</th><th class="opts"></th></tr></thead>
    <tbody>${list.map(workRow).join('')}</tbody></table></div></section>` : `<section class="card">${emptyState('Nothing here yet', '', `<a class="btn btn-sm" href="#/works/new?client=${id}">New project</a>`)}</section>`;

  if (tab === 'overview') {
    const next = works.filter(w => isOpen(w) && w.startDate >= t).sort((a, b) => a.startDate.localeCompare(b.startDate));
    body.innerHTML = `<div class="grid-halves">
      <div class="stack">
        <section class="card"><div class="card-head"><h2>Personal information</h2>${iconBtn('edit', 'Edit', 'data-edit2')}</div>
          <dl class="dl"><dt>First name</dt><dd>${esc(c.firstName)}</dd><dt>Last name</dt><dd>${esc(c.lastName || '—')}</dd>
            <dt>Nick name</dt><dd>${esc(c.nickName || '—')}</dd><dt>Age</dt><dd>${esc(c.age || '—')}</dd>
            <dt>Mobile</dt><dd><a class="link" href="tel:${esc(c.mobile)}">${esc(c.mobile)}</a></dd><dt>Email</dt><dd>${c.email ? `<a class="link" href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : '—'}</dd>
            <dt>Location</dt><dd>${esc(c.location || '—')}</dd><dt>Last visit</dt><dd>${lastVisit(id) ? fmtDate(lastVisit(id)) : '—'}</dd></dl></section>
        <section class="card"><div class="card-head"><h2>Upcoming</h2><button class="btn btn-sm" data-book2>${icon('plus', 14)} Book</button></div>
          ${next.length ? `<div class="timeline">${next.map(w => `<a class="tl-item" href="#/works/edit/${w.id}"><span class="tl-time">${fmtDay(w.startDate)}</span>
            <span style="min-width:0"><b>${esc(projectTitle(w))}</b><span class="cell-sub">${w.startTime ? fmtTime(w.startTime) + ' · ' : ''}${esc(artistName(w.artistId))}</span></span>${statusPill(w.status)}</a>`).join('')}</div>`
            : '<div class="tl-empty">No upcoming appointments.</div>'}</section>
      </div>
      <div class="stack">
        <section class="card"><div class="card-head"><h2>Tattoo preferences</h2></div>
          <textarea data-note="preferences" rows="3" placeholder="Styles, placements, colour or black & grey…" aria-label="Tattoo preferences">${esc(c.preferences)}</textarea></section>
        <section class="card"><div class="card-head"><h2>Consultation notes</h2><span class="sub">Saved automatically</span></div>
          <textarea data-note="notes" rows="6" placeholder="Skin type, allergies, design decisions, quotes discussed…" aria-label="Consultation notes">${esc(c.notes)}</textarea></section>
      </div></div>`;
    $('[data-edit2]', body).onclick = () => openClientDrawer({ id, onSaved: rerender });
    $('[data-book2]', body).onclick = () => openAppointment({ clientId: id, onSaved: rerender });
    $$('[data-note]', body).forEach(ta => ta.onchange = async () => {
      await saveClient({ ...getClient(id), [ta.dataset.note]: ta.value.trim() }); toast('Notes saved');
    });
  } else if (tab === 'projects') {
    body.innerHTML = works.length ? `<div class="proj-grid">${works.map(w => `<a class="proj-card" href="#/works/edit/${w.id}">
      <div class="proj-img">${w.thumb ? `<img src="${w.thumb}" alt="">` : icon('image', 26)}${statusPill(w.status)}</div>
      <div class="proj-body"><b>${esc(projectTitle(w))}</b><span class="cell-sub">${esc([w.category, w.placement, w.size].filter(Boolean).join(' · ') || 'Details pending')}</span>
        <span class="cell-sub">${esc(artistName(w.artistId))} · ${w.startDate ? fmtDate(w.startDate) : 'Not scheduled'}</span></div>
      <div class="proj-foot"><b class="num">${money(w.serviceCharge)}</b>${balanceOf(w) ? `<span class="due">${money(balanceOf(w))} due</span>` : '<span class="ok-text">Paid</span>'}</div></a>`).join('')}</div>`
      : `<section class="card">${emptyState('No projects yet', '', `<a class="btn btn-sm btn-primary" href="#/works/new?client=${id}">New project</a>`)}</section>`;
  } else if (tab === 'appointments') {
    body.innerHTML = workTable(works.filter(w => w.startDate));
  } else if (tab === 'payments') {
    body.innerHTML = payments.length ? `<section class="card card-flush"><div class="table-wrap"><table class="table stack">
      <thead><tr><th>Date</th><th>Project</th><th>Type</th><th>Method</th><th>Reference</th><th class="num">Amount</th></tr></thead>
      <tbody>${payments.map(p => `<tr><td class="nowrap">${fmtDate(p.date)}</td><td data-label="Project"><a class="link" href="#/works/edit/${p.w.id}">${esc(projectTitle(p.w))}</a>${demoTag(p.w)}</td>
        <td data-label="Type">${p.type === 'refund' ? '<span class="pill danger">Refund</span>' : esc(PAYMENT_TYPES[p.type] || 'Payment')}</td><td data-label="Method">${esc(p.mode || '')}</td>
        <td data-label="Ref" class="small muted">${esc(p.ref || '—')}</td><td class="num ${p.type === 'refund' ? 'due' : ''}" data-label="Amount">${p.type === 'refund' ? '−' : ''}${money(p.amount)}</td></tr>`).join('')}</tbody></table></div>
      <div class="pager"><span class="small muted">Paid ${money(paid)} of ${money(billed)} billed</span><b class="${due ? 'due' : 'ok-text'}">${due ? money(due) + ' outstanding' : 'Fully settled'}</b></div></section>`
      : `<section class="card">${emptyState('No payments recorded', 'Payments are added on each project.')}</section>`;
  } else if (tab === 'gallery') {
    body.innerHTML = gallery.length ? `<section class="card"><div class="gallery" style="grid-template-columns:repeat(auto-fill,minmax(150px,1fr))">${gallery.map(g =>
      `<div class="g-item"><img src="${g.thumb}" alt="${esc(GALLERY_KINDS[g.kind] || 'Tattoo')}" data-img="${g.id}"><span class="g-kind">${g.kind === 'final' ? 'Tattoo' : esc(GALLERY_KINDS[g.kind] || g.kind)}</span></div>`).join('')}</div>
      <p class="small muted" style="margin:12px 0 0">Reference images, before/after photos and finished tattoos from all of this client's projects.</p></section>`
      : `<section class="card">${emptyState('No images yet', 'Add reference or finished tattoo images on a project.')}</section>`;
    $$('[data-img]', body).forEach(img => img.onclick = async () => {
      const data = await getImage(img.dataset.img) || img.src;
      modal({ title: img.alt, wide: true, body: `<img class="full-img" src="${data}" alt="">` });
    });
  } else if (tab === 'aftercare') {
    body.innerHTML = `<section class="card"><div class="card-head"><div><h2>Aftercare follow-ups</h2><div class="sub">Two check-ins are scheduled automatically when a project is completed.</div></div>
        <button class="btn btn-sm" data-addfu>${icon('plus', 14)} Add follow-up</button></div>
      ${fups.length ? fups.map(f => `<div class="fu-item ${f.done ? 'done' : ''}">
        <input type="checkbox" data-done="${f.id}" ${f.done ? 'checked' : ''} aria-label="Mark done">
        <div style="min-width:0"><b>${esc(f.note)}</b>${demoTag(f)}<div class="cell-sub">${f.done ? 'Done' : f.dueDate < t ? `<span class="due">Overdue · ${fmtDate(f.dueDate)}</span>` : `Due ${fmtDay(f.dueDate)}`}${f.workId ? ` · ${esc(projectTitle(works.find(w => w.id === f.workId) || {}))}` : ''}</div></div>
        <div class="nowrap">${iconBtn('message', 'Message client', `data-fuwa="${f.id}"`)}${iconBtn('trash', 'Delete', `data-fudel="${f.id}"`, 'danger')}</div></div>`).join('')
        : emptyState('No follow-ups', 'Complete a project or add a check-in manually.')}</section>`;
    $('[data-addfu]', body).onclick = () => followupDialog(c, works, rerender);
    $$('[data-done]', body).forEach(cb => cb.onchange = async () => { const f = state.followups.find(x => x.id === cb.dataset.done); await saveFollowup({ ...f, done: cb.checked, doneAt: cb.checked ? todayISO() : null }); rerender(); });
    $$('[data-fudel]', body).forEach(b => b.onclick = async () => { if (await confirmDialog('Delete this follow-up?')) { await deleteFollowup(b.dataset.fudel); rerender(); } });
    $$('[data-fuwa]', body).forEach(b => b.onclick = () => openWhatsApp(c, `Hi ${c.firstName}, checking in on your new tattoo from ${state.settings.studioName}. How is it healing? Keep it clean, moisturised and out of direct sun. Send us a photo if anything looks unusual.`));
  }
  $$('[data-receipt]', body).forEach(b => b.onclick = () => openReceipt(b.dataset.receipt));
}

function followupDialog(c, works, done) {
  const m = modal({
    title: 'Add follow-up', drawer: false,
    body: `<form class="form" id="fuForm" novalidate>
      <div class="field"><label for="fu-date">Due date</label><input id="fu-date" type="date" name="dueDate" value="${addDays(todayISO(), 3)}"></div>
      <div class="field"><label for="fu-work">Project</label><select id="fu-work" name="workId"><option value="">General</option>${works.map(w => `<option value="${w.id}">${esc(projectTitle(w))} · ${fmtDate(w.startDate)}</option>`).join('')}</select></div>
      <div class="field"><label for="fu-note">Note</label><input id="fu-note" name="note" value="Healing check-in"></div></form>`,
    footer: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" type="submit" form="fuForm">Add</button>`,
  });
  const f = $('#fuForm', m.el);
  f.onsubmit = async e => {
    e.preventDefault();
    await saveFollowup({ clientId: c.id, workId: f.elements.workId.value, dueDate: f.elements.dueDate.value || todayISO(), note: f.elements.note.value.trim() || 'Follow-up', done: false });
    m.close(); toast('Follow-up added'); done();
  };
}
