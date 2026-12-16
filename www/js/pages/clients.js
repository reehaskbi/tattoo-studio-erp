// Clients: total + search, Latest 10 / All, compact rows with view / edit / delete.
import { state, clientName, getClient, clientWorks, deleteClient, paidOf, balanceOf, amountOf, workTitle, waNumberOf } from '../store.js';
import { $, $$, esc, money, fmtDay, avatar, pageHead, iconBtn, emptyState, modal, confirmDialog, alertDialog, toast, statusPill, seg } from '../ui.js';
import { icon } from '../icons.js';
import { openClientForm } from '../clientform.js';
import { waLink } from '../whatsapp.js';

const ui = { tab: 'latest', q: '' };

export function renderClients(root, { open = null, view = null } = {}) {
  root.innerHTML = `
    ${pageHead('Clients', { sub: 'Everyone you have tattooed or quoted.', actions: `<button class="btn btn-primary" data-add>${icon('plus', 16)} Add Client</button>` })}
    <div class="strip">
      <div class="strip-kpi"><span class="kpi-ic">${icon('users', 18)}</span><div><b>${state.clients.length.toLocaleString('en-IN')}</b><span>Total clients</span></div></div>
      <label class="search-box">${icon('search', 16)}<input type="search" data-q placeholder="Search name, mobile, location..." value="${esc(ui.q)}" aria-label="Search clients"></label>
    </div>
    <div class="toolbar">${seg([['latest', 'Latest 10'], ['all', 'All']], ui.tab, 'tab')}<span class="small muted" data-count></span></div>
    <div class="row-list" data-list></div>`;

  const paint = () => {
    const q = ui.q.trim().toLowerCase(), digits = q.replace(/\D/g, '');
    let list = state.clients;
    if (q) list = list.filter(c => [c.firstName, c.lastName, c.location].join(' ').toLowerCase().includes(q) || (digits.length >= 3 && (c.mobile || '').includes(digits)));
    const total = list.length;
    if (ui.tab === 'latest') list = list.slice(0, 10);
    $('[data-count]', root).textContent = q ? `${total} match${total === 1 ? '' : 'es'}` : ui.tab === 'latest' && total > 10 ? `Showing 10 of ${total}` : '';
    $('[data-list]', root).innerHTML = list.length ? list.map(row).join('')
      : q ? emptyState('No matching clients', `Nothing found for “${esc(ui.q)}”.`)
        : emptyState('No clients yet', 'Add your first client to start booking work.', `<button class="btn btn-primary btn-sm" data-add>${icon('plus', 15)} Add Client</button>`);
    $$('[data-add]', root).forEach(b => b.onclick = () => openClientForm({ onSaved: () => renderClients(root) }));
    $$('[data-view-c]', root).forEach(b => b.onclick = () => openClientView(b.dataset.viewC, () => renderClients(root)));
    $$('[data-edit-c]', root).forEach(b => b.onclick = () => openClientForm({ id: b.dataset.editC, onSaved: () => renderClients(root) }));
    $$('[data-del-c]', root).forEach(b => b.onclick = () => removeClient(b.dataset.delC, () => renderClients(root)));
  };
  $('[data-q]', root).oninput = e => { ui.q = e.target.value; paint(); };
  $$('[data-tab]', root).forEach(b => b.onclick = () => { ui.tab = b.dataset.tab; $$('[data-tab]', root).forEach(x => { x.classList.toggle('active', x === b); x.setAttribute('aria-pressed', x === b); }); paint(); });
  paint();

  if (open === 'new') openClientForm({ onSaved: () => renderClients(root) });
  else if (open) openClientForm({ id: open, onSaved: () => renderClients(root) });
  if (view && getClient(view)) openClientView(view, () => renderClients(root));
  if (open || view) history.replaceState(null, '', '#/clients');
}

function row(c) {
  const n = clientWorks(c.id).length;
  return `<div class="crow">
    ${avatar(clientName(c), '', 40)}
    <button type="button" class="crow-main" data-view-c="${c.id}">
      <b>${esc(clientName(c))}</b>
      <span class="crow-meta"><span>${icon('phone', 13)}${esc(c.mobile || '—')}</span>${c.location ? `<span>${icon('pin', 13)}${esc(c.location)}</span>` : ''}<span class="badge" title="${n} project${n === 1 ? '' : 's'}">${n} project${n === 1 ? '' : 's'}</span></span>
    </button>
    <span class="row-actions">
      ${iconBtn('eye', 'View client', `data-view-c="${c.id}"`)}${iconBtn('edit', 'Edit client', `data-edit-c="${c.id}"`)}${iconBtn('trash', 'Delete client', `data-del-c="${c.id}"`, 'danger')}
    </span>
  </div>`;
}

async function removeClient(id, done) {
  const c = getClient(id), n = clientWorks(id).length;
  if (n) { alertDialog('Client has works', `${clientName(c)} has ${n} work${n > 1 ? 's' : ''} on record. Delete those works first so your revenue history stays correct.`); return; }
  if (!(await confirmDialog(`Delete ${clientName(c)}? This cannot be undone.`))) return;
  await deleteClient(id);
  toast('Client deleted');
  done();
}

export function openClientView(id, done) {
  const c = getClient(id);
  const works = clientWorks(id).sort((a, b) => (b.startDate || b.createdAt || '').localeCompare(a.startDate || a.createdAt || ''));
  const billed = works.filter(w => w.status === 'completed').reduce((s, w) => s + amountOf(w), 0), paid = works.reduce((s, w) => s + paidOf(w), 0), bal = works.reduce((s, w) => s + balanceOf(w), 0);
  const m = modal({
    title: clientName(c),
    subtitle: [c.age ? `${esc(c.age)} yrs` : '', c.location ? esc(c.location) : ''].filter(Boolean).join(' · '),
    body: `
      <div class="cv-contact">
        <span>${icon('phone', 15)} ${esc(c.mobile || '—')}</span>
        ${c.waSame === false && c.whatsapp ? `<span>${icon('whatsapp', 15)} ${esc(c.whatsapp)}</span>` : ''}
        ${waNumberOf(c) ? `<a class="btn btn-sm btn-wa" href="${esc(waLink(waNumberOf(c), `Hi ${c.firstName},`))}" target="_blank" rel="noopener">${icon('whatsapp', 15)} Chat</a>` : ''}
      </div>
      <div class="mini-kpis">
        <div><span>Projects</span><b>${works.length}</b></div><div><span>Billed</span><b>${money(billed)}</b></div>
        <div><span>Paid</span><b>${money(paid)}</b></div><div><span>Balance</span><b class="${bal ? 'warn-t' : ''}">${money(bal)}</b></div>
      </div>
      <h4 class="sec-title">Works</h4>
      ${works.length ? `<div class="mini-list">${works.map(w => `<a href="#/works/edit/${w.id}" class="mini-row">
          <span><b>${esc(workTitle(w))}</b><span class="small muted">${w.startDate ? fmtDay(w.startDate) : 'No date yet'}</span></span>
          ${statusPill(w.status)}<b class="num">${money(amountOf(w))}</b></a>`).join('')}</div>`
        : '<p class="muted small">No works yet.</p>'}`,
    footer: `<button class="btn" data-edit>${icon('edit', 15)} Edit</button><a class="btn btn-primary" href="#/works/new?client=${c.id}">${icon('plus', 16)} Add Work</a>`,
  });
  $$('a[href^="#/"]', m.el).forEach(a => a.addEventListener('click', () => m.close()));
  $('[data-edit]', m.el).onclick = () => { m.close(); openClientForm({ id, onSaved: done }); };
}
