// Client name auto-complete. Only registered clients can be chosen.
import { state, getClient, clientName } from './store.js';
import { esc, $, $$, setFieldError } from './ui.js';

export function clientPickerHTML(clientId, returnTo = 'work') {
  const c = getClient(clientId);
  return `<div class="field ac">
      <label for="f-client">Client Name *</label>
      <input id="f-client" autocomplete="off" placeholder="Start typing a name, nickname or mobile…" value="${esc(c ? clientName(c) : '')}" role="combobox" aria-expanded="false" aria-controls="ac-list">
      <input type="hidden" name="clientId" value="${esc(c ? c.id : '')}">
      <div class="ac-list" id="ac-list" role="listbox" hidden></div>
      <div class="ac-selected small muted">${c ? `${esc(c.location)} · ${esc(c.mobile)}` : ''}</div>
    </div>
    <p class="small muted">Client not registered yet? <a href="#/clients/new?return=${returnTo}">Add a new client first</a>.</p>`;
}

export function wireClientPicker(root, form) {
  const input = $('#f-client', root), list = $('#ac-list', root), hidden = form.elements.clientId, info = $('.ac-selected', root);
  let idx = -1, items = [];
  const pick = c => {
    hidden.value = c.id; input.value = clientName(c);
    info.textContent = `${c.location || ''} · ${c.mobile}`;
    list.hidden = true; input.setAttribute('aria-expanded', 'false'); setFieldError(form, 'clientId', '');
  };
  const render = () => {
    const q = input.value.trim().toLowerCase();
    hidden.value = ''; info.textContent = '';
    if (!q) { list.hidden = true; return; }
    items = state.clients.filter(c => [c.firstName, c.lastName, c.nickName, c.mobile].join(' ').toLowerCase().includes(q)).slice(0, 8);
    idx = items.length ? 0 : -1;
    list.innerHTML = items.length ? items.map((c, i) => `<div class="ac-item ${i === idx ? 'active' : ''}" role="option" data-i="${i}">
        <b>${esc(clientName(c))}</b>${c.nickName ? ` <span class="muted">(${esc(c.nickName)})</span>` : ''}<div class="small muted">${esc(c.location)} · ${esc(c.mobile)}</div></div>`).join('')
      : `<div class="ac-empty">No client found. <a href="#/clients/new?return=work">Add new client</a></div>`;
    list.hidden = false; input.setAttribute('aria-expanded', 'true');
    $$('.ac-item', list).forEach(it => it.onmousedown = e => { e.preventDefault(); pick(items[+it.dataset.i]); });
  };
  input.addEventListener('input', render);
  input.addEventListener('keydown', e => {
    if (list.hidden || !items.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); idx = (idx + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      $$('.ac-item', list).forEach((it, i) => it.classList.toggle('active', i === idx));
    } else if (e.key === 'Enter') { e.preventDefault(); pick(items[idx]); }
    else if (e.key === 'Escape') list.hidden = true;
  });
  input.addEventListener('blur', () => setTimeout(() => { list.hidden = true; }, 150));
}
