// Client auto-complete. Only registered clients can be chosen; new ones are added inline.
import { state, getClient, clientName } from './store.js';
import { esc, $, $$, setFieldError, avatar } from './ui.js';
import { openClientDrawer } from './clientform.js';
import { icon } from './icons.js';

export function clientPickerHTML(clientId) {
  const c = getClient(clientId);
  return `<div class="field ac">
      <label for="f-client">Client <span class="req">*</span></label>
      <div class="input-ic">${icon('search', 16)}<input id="f-client" autocomplete="off" placeholder="Search name, nickname or mobile…" value="${esc(c ? clientName(c) : '')}" role="combobox" aria-expanded="false" aria-controls="ac-list" aria-autocomplete="list"></div>
      <input type="hidden" name="clientId" value="${esc(c ? c.id : '')}">
      <div class="ac-list" id="ac-list" role="listbox" hidden></div>
      <div class="ac-selected small muted">${c ? `${esc(c.location)} · ${esc(c.mobile)}` : ''}</div>
      <button type="button" class="link-btn small" data-newclient>${icon('plus', 14)} New client</button>
    </div>`;
}

export function wireClientPicker(root, form, onPick) {
  const input = $('#f-client', root), list = $('#ac-list', root), hidden = form.elements.clientId, info = $('.ac-selected', root);
  let idx = -1, items = [];
  const pick = c => {
    hidden.value = c.id; input.value = clientName(c);
    info.textContent = `${c.location || ''} · ${c.mobile}`;
    list.hidden = true; input.setAttribute('aria-expanded', 'false'); setFieldError(form, 'clientId', '');
    onPick && onPick(c);
  };
  const addNew = () => {
    const q = input.value.trim();
    const prefill = /^\d{6,}$/.test(q.replace(/\s/g, '')) ? { mobile: q } : { firstName: q.split(' ')[0] || '', lastName: q.split(' ').slice(1).join(' ') };
    openClientDrawer({ prefill, onSaved: pick });
  };
  const render = () => {
    const q = input.value.trim().toLowerCase();
    hidden.value = ''; info.textContent = '';
    if (!q) { list.hidden = true; return; }
    const digits = q.replace(/\D/g, '');
    items = state.clients.filter(c => [c.firstName, c.lastName, c.nickName].join(' ').toLowerCase().includes(q) || (digits.length >= 3 && c.mobile.includes(digits))).slice(0, 8);
    idx = items.length ? 0 : -1;
    list.innerHTML = (items.length ? items.map((c, i) => `<div class="ac-item ${i === idx ? 'active' : ''}" role="option" data-i="${i}">
        ${avatar(clientName(c), '', 28)}<div><b>${esc(clientName(c))}</b>${c.nickName ? ` <span class="muted">“${esc(c.nickName)}”</span>` : ''}<div class="small muted">${esc(c.location)} · ${esc(c.mobile)}</div></div></div>`).join('')
      : `<div class="ac-empty">No registered client matches “${esc(input.value.trim())}”.</div>`)
      + `<div class="ac-item ac-add" data-add>${icon('plus', 16)} Add “${esc(input.value.trim())}” as a new client</div>`;
    list.hidden = false; input.setAttribute('aria-expanded', 'true');
    $$('.ac-item[data-i]', list).forEach(it => it.onmousedown = e => { e.preventDefault(); pick(items[+it.dataset.i]); });
    $('[data-add]', list).onmousedown = e => { e.preventDefault(); list.hidden = true; addNew(); };
  };
  input.addEventListener('input', render);
  input.addEventListener('keydown', e => {
    if (list.hidden || !items.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); idx = (idx + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      $$('.ac-item[data-i]', list).forEach((it, i) => it.classList.toggle('active', i === idx));
    } else if (e.key === 'Enter') { e.preventDefault(); pick(items[idx]); }
    else if (e.key === 'Escape') { e.stopPropagation(); list.hidden = true; }
  });
  input.addEventListener('blur', () => setTimeout(() => { list.hidden = true; }, 150));
  $('[data-newclient]', root).onclick = addNew;
}
