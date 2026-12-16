// Accessories: needles and ink colours with stock levels. Stock also goes up with
// Expenses → Consumables & Stock purchases, and needles come off when a work is completed.
import {
  state, needlesList, coloursList, saveItem, deleteItem, getItem, itemInUse, stockState, minOf, needleName, master, lowNeedles, lowColours,
} from '../store.js';
import { colourFromName, nameFromColour } from '../colors.js';
import { $, $$, esc, pageHead, iconBtn, emptyState, modal, confirmDialog, toast, setFieldError } from '../ui.js';
import { icon } from '../icons.js';

const ui = { tab: 'needles' };
const STOCK_TEXT = { ok: 'In stock', low: 'Low stock', out: 'Out of stock' };

export function renderAccessories(root) {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  if (params.get('tab')) { ui.tab = params.get('tab'); history.replaceState(null, '', '#/accessories'); }
  const ln = lowNeedles().length, lc = lowColours().length;
  const isN = ui.tab === 'needles';
  const list = isN ? needlesList() : coloursList();
  root.innerHTML = `
    ${pageHead('Accessories', { sub: 'Needles and ink colours in your studio.', actions: `<button class="btn btn-primary" data-add>${icon('plus', 16)} Add ${isN ? 'Needle' : 'Colour'}</button>` })}
    <div class="tabs" role="tablist">
      <button role="tab" class="tab ${isN ? 'active' : ''}" aria-selected="${isN}" data-tab="needles">${icon('needle', 16)} Needles <span class="tab-n">${needlesList().length}</span>${ln ? `<span class="tab-alert" title="${ln} low on stock">${icon('alert', 12)} ${ln}</span>` : ''}</button>
      <button role="tab" class="tab ${!isN ? 'active' : ''}" aria-selected="${!isN}" data-tab="colours">${icon('palette', 16)} Colours <span class="tab-n">${coloursList().length}</span>${lc ? `<span class="tab-alert" title="${lc} low on stock">${icon('alert', 12)} ${lc}</span>` : ''}</button>
    </div>
    ${(isN ? ln : lc) ? `<div class="notice warn">${icon('alert', 16)} ${isN ? ln : lc} ${isN ? 'needle' : 'colour'}${(isN ? ln : lc) > 1 ? 's are' : ' is'} low on stock: ${(isN ? lowNeedles() : lowColours()).map(i => `<b>${esc(i.name)}</b>`).join(', ')}</div>` : ''}
    ${list.length ? `
      <div class="inv-grid">${list.map(it => isN ? needleCard(it) : colourCard(it)).join('')}</div>
      <table class="table inv-table"><thead><tr>${isN ? '<th>Needle code</th><th>Configuration</th><th>Stock qty</th><th>Status</th><th></th>' : '<th>Colour</th><th>Hex</th><th>Stock</th><th>Status</th><th></th>'}</tr></thead>
        <tbody>${list.map(it => isN ? needleRow(it) : colourRow(it)).join('')}</tbody></table>`
      : emptyState(isN ? 'No needles yet' : 'No colours yet', isN ? 'Add the needle groupings you use, e.g. 0803RL.' : 'Add your ink colours so you can tag them on works.',
        `<button class="btn btn-primary btn-sm" data-add>${icon('plus', 15)} Add ${isN ? 'Needle' : 'Colour'}</button>`)}`;

  const again = () => renderAccessories(root);
  $$('[data-tab]', root).forEach(b => b.onclick = () => { ui.tab = b.dataset.tab; again(); });
  $$('[data-add]', root).forEach(b => b.onclick = () => isN ? needleForm(null, again) : colourForm(null, again));
  $$('[data-stock]', root).forEach(b => b.onclick = () => stockForm(getItem(b.dataset.stock), again));
  $$('[data-edit]', root).forEach(b => b.onclick = () => { const it = getItem(b.dataset.edit); it.category === 'Needles' ? needleForm(it, again) : colourForm(it, again); });
  $$('[data-del]', root).forEach(b => b.onclick = async () => {
    const it = getItem(b.dataset.del), used = itemInUse(it.id);
    if (!(await confirmDialog(`Delete ${it.name}?${used ? ` It is tagged on ${used} work${used > 1 ? 's' : ''}; those works will no longer show it.` : ''}`))) return;
    await deleteItem(it.id); toast(`${it.name} deleted`); again();
  });
}

const qtyBadge = it => `<span class="qty q-${stockState(it)}">${+it.quantity || 0}</span>`;
const stPill = it => `<span class="stock-st s-${stockState(it)}">${STOCK_TEXT[stockState(it)]}</span>`;
const acts = it => `${iconBtn('edit', `Edit ${it.name}`, `data-edit="${it.id}"`)}${iconBtn('trash', `Delete ${it.name}`, `data-del="${it.id}"`, 'danger')}`;
const configText = it => it.gauge ? `${it.gauge} gauge · ${+it.count} ${it.config}` : '';

function needleCard(it) {
  return `<div class="inv-card ${stockState(it) !== 'ok' ? 'is-low' : ''}">
    <div class="inv-top"><b class="code">${esc(it.name)}</b>${qtyBadge(it)}</div>
    <span class="small muted">${esc(configText(it)) || '&nbsp;'}</span>
    <button class="btn btn-sm btn-primary btn-block" data-stock="${it.id}">Update Stock</button>
    <div class="inv-acts">${acts(it)}</div>
  </div>`;
}
function needleRow(it) {
  return `<tr><td><b class="code">${esc(it.name)}</b></td><td class="muted">${esc(configText(it))}</td><td>${qtyBadge(it)}</td><td>${stPill(it)}</td>
    <td class="t-right nowrap"><button class="btn btn-sm btn-primary" data-stock="${it.id}">Update Stock</button> ${acts(it)}</td></tr>`;
}
function colourCard(it) {
  return `<div class="inv-card ${stockState(it) !== 'ok' ? 'is-low' : ''}">
    <div class="inv-top"><span class="swatch" style="background:${esc(it.hex || '#333')}"></span>${qtyBadge(it)}</div>
    <b class="cname">${esc(it.name)}</b>${it.code ? `<span class="small muted mono">${esc(it.code)}</span>` : ''}${stPill(it)}
    <div class="inv-acts"><button class="btn btn-sm" data-stock="${it.id}">Stock</button>${acts(it)}</div>
  </div>`;
}
function colourRow(it) {
  return `<tr><td><span class="cell-sw"><span class="swatch sm" style="background:${esc(it.hex || '#333')}"></span><b>${esc(it.name)}</b>${it.code ? ` <span class="small muted mono">${esc(it.code)}</span>` : ''}</span></td><td class="muted mono">${esc((it.hex || '').toUpperCase())}</td>
    <td>${qtyBadge(it)} <span class="small muted">bottle${+it.quantity === 1 ? '' : 's'}</span></td><td>${stPill(it)}</td>
    <td class="t-right nowrap"><button class="btn btn-sm" data-stock="${it.id}">Update Stock</button> ${acts(it)}</td></tr>`;
}

function stockForm(it, done) {
  const m = modal({
    title: 'Update stock',
    subtitle: `${esc(it.name)} · ${STOCK_TEXT[stockState(it)].toLowerCase()} (alert at ${minOf(it)} or less)`,
    body: `<form class="form" data-f novalidate>
      <div class="stepper">
        <button type="button" class="icon-btn" data-step="-1" aria-label="Decrease">−</button>
        <input type="number" inputmode="numeric" min="0" name="qty" value="${+it.quantity || 0}" aria-label="Quantity in stock">
        <button type="button" class="icon-btn" data-step="1" aria-label="Increase">+</button>
      </div>
      <div class="quick">${[5, 10, 20, 50].map(n => `<button type="button" class="fchip" data-add-n="${n}">+${n}</button>`).join('')}</div>
    </form>`,
    footer: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" data-ok>${icon('check', 16)} Update</button>`,
  });
  const q = $('[name=qty]', m.el);
  $$('[data-step]', m.el).forEach(b => b.onclick = () => { q.value = Math.max(0, (+q.value || 0) + +b.dataset.step); });
  $$('[data-add-n]', m.el).forEach(b => b.onclick = () => { q.value = (+q.value || 0) + +b.dataset.addN; });
  const ok = async () => { await saveItem({ ...it, quantity: Math.max(0, Math.round(+q.value || 0)) }); toast(`${it.name}: ${Math.max(0, Math.round(+q.value || 0))} in stock`); m.close(); done(); };
  $('[data-ok]', m.el).onclick = ok;
  $('[data-f]', m.el).onsubmit = e => { e.preventDefault(); ok(); };
  setTimeout(() => q.select(), 60);
}

/** <option>s from a master list, keeping a value that is no longer in it. */
export const opts = (key, val) => [...new Set([...master(key), ...(val ? [val] : [])])].map(x => `<option ${val === x ? 'selected' : ''}>${esc(x)}</option>`).join('');

function needleForm(it, done) {
  const first = k => master(k).includes({ needleConfigs: 'RL', needleGauges: '08', needleCounts: '03' }[k]) ? { needleConfigs: 'RL', needleGauges: '08', needleCounts: '03' }[k] : master(k)[0];
  const v = it || { config: first('needleConfigs'), gauge: first('needleGauges'), count: first('needleCounts'), quantity: 0, minStock: '' };
  const m = modal({
    title: it ? 'Edit needle' : 'Add needle',
    body: `<form class="form" data-f novalidate>
      <div class="code-preview"><span class="small muted">Needle code</span><b data-code></b><span class="small muted" data-code-parts></span></div>
      <div class="grid-3">
        <div class="field"><label for="n-conf">Configuration</label><select id="n-conf" name="config">${opts('needleConfigs', v.config)}</select></div>
        <div class="field"><label for="n-g">Gauge</label><select id="n-g" name="gauge">${opts('needleGauges', v.gauge)}</select></div>
        <div class="field"><label for="n-c">Count</label><select id="n-c" name="count">${opts('needleCounts', v.count)}</select></div>
      </div>
      <span class="hint-text">Lists come from <a href="#/settings?s=masters" data-close>Settings → Custom masters</a>.</span>
      <div class="grid-2">
        <div class="field"><label for="n-q">Stock qty</label><input id="n-q" type="number" inputmode="numeric" min="0" name="quantity" value="${+v.quantity || 0}"></div>
        <div class="field"><label for="n-min">Low-stock alert at</label><input id="n-min" type="number" inputmode="numeric" min="0" name="minStock" value="${esc(v.minStock ?? '')}" placeholder="${state.settings.lowStockLevel}"></div>
      </div>
    </form>`,
    footer: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" data-ok>${icon('check', 16)} ${it ? 'Save' : 'Add needle'}</button>`,
  });
  const f = $('[data-f]', m.el), el = n => f.elements[n];
  const paint = () => {
    $('[data-code]', m.el).textContent = needleName(el('gauge').value, el('count').value, el('config').value);
    $('[data-code-parts]', m.el).textContent = `${el('gauge').value} + ${el('count').value} + ${el('config').value}`;
    setFieldError(f, 'config', '');
  };
  f.onchange = paint; paint();
  const ok = async () => {
    const name = needleName(el('gauge').value, el('count').value, el('config').value);
    const dup = needlesList().find(n => n.name === name && n.id !== it?.id);
    if (dup) { setFieldError(f, 'config', `${name} already exists — use Update Stock on it instead.`); return; }
    await saveItem({ ...(it || {}), category: 'Needles', config: el('config').value, gauge: el('gauge').value, count: el('count').value,
      quantity: Math.max(0, Math.round(+el('quantity').value || 0)), minStock: el('minStock').value === '' ? '' : +el('minStock').value });
    toast(it ? 'Needle updated' : `${name} added`); m.close(); done();
  };
  $('[data-ok]', m.el).onclick = ok;
  f.onsubmit = e => { e.preventDefault(); ok(); };
}

function colourForm(it, done) {
  const v = it || { name: '', hex: '#1C1917', quantity: 1, minStock: '' };
  const m = modal({
    title: it ? 'Edit colour' : 'Add colour',
    body: `<form class="form" data-f novalidate>
      <div class="field"><label for="k-name">Colour name <em>*</em></label><input id="k-name" name="name" value="${esc(v.name)}" placeholder="e.g. Deep Red, Sky Blue, Triple Black" autocomplete="off"><span class="hint-text" data-match>Type a colour name and the picker follows. Pick a colour and the name is suggested.</span></div>
      <div class="field"><label for="k-code">Colour code</label><input id="k-code" name="code" value="${esc(v.code || '')}" placeholder="e.g. DR-01 (optional)" maxlength="12" autocomplete="off" spellcheck="false"><span class="hint-text">Search works by name or code; chips show “Name (Code)”.</span></div>
      <div class="field"><label for="k-hex">Colour</label>
        <div class="picker"><input id="k-hex" type="color" name="hex" value="${esc(v.hex || '#333333')}"><span class="swatch lg" data-sw></span>
          <div><b class="mono" data-hex></b><input type="text" class="hex-in" data-hex-in maxlength="7" aria-label="Hex code" value="${esc((v.hex || '').toUpperCase())}"></div></div></div>
      <div class="grid-2">
        <div class="field"><label for="k-q">Stock (bottles)</label><input id="k-q" type="number" inputmode="numeric" min="0" name="quantity" value="${+v.quantity || 0}"></div>
        <div class="field"><label for="k-min">Low-stock alert at</label><input id="k-min" type="number" inputmode="numeric" min="0" name="minStock" value="${esc(v.minStock ?? '')}" placeholder="${state.settings.colourLowLevel}"></div>
      </div>
    </form>`,
    footer: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" data-ok>${icon('check', 16)} ${it ? 'Save' : 'Add colour'}</button>`,
  });
  const f = $('[data-f]', m.el), el = n => f.elements[n], hexIn = $('[data-hex-in]', m.el), hint = $('[data-match]', m.el);
  const paint = () => { $('[data-sw]', m.el).style.background = el('hex').value; $('[data-hex]', m.el).textContent = el('hex').value.toUpperCase(); };
  // Smart two-way sync: name → colour, colour → name (only while the name is empty or was suggested).
  let nameAuto = !v.name;
  const setHex = h => { el('hex').value = h.toLowerCase(); hexIn.value = h.toUpperCase(); paint(); };
  const fromColour = () => {
    const n = nameFromColour(el('hex').value);
    if (nameAuto && n) { el('name').value = n; setFieldError(f, 'name', ''); }
    hint.innerHTML = n ? `Closest name: <b>${esc(n)}</b>${nameAuto ? '' : ` <button type="button" class="link-btn" data-use-name>Use it</button>`}` : '';
    const use = $('[data-use-name]', hint); if (use) use.onclick = () => { el('name').value = n; nameAuto = true; fromColour(); };
  };
  el('name').oninput = () => {
    nameAuto = !el('name').value.trim();
    const h = colourFromName(el('name').value);
    if (h) { setHex(h); hint.innerHTML = `${icon('check', 13)} Colour matched to <b>${esc(el('name').value.trim())}</b> · ${h}`; }
    else hint.textContent = el('name').value.trim() ? 'Name not recognised — pick the colour below.' : 'Type a colour name and the picker follows. Pick a colour and the name is suggested.';
  };
  el('hex').oninput = () => { hexIn.value = el('hex').value.toUpperCase(); paint(); fromColour(); };
  hexIn.oninput = () => { let h = hexIn.value.trim(); if (!h.startsWith('#')) h = '#' + h; if (/^#[0-9a-f]{6}$/i.test(h)) { el('hex').value = h.toLowerCase(); paint(); fromColour(); } };
  paint();
  const ok = async () => {
    const name = el('name').value.trim();
    const dup = coloursList().find(c => c.name.toLowerCase() === name.toLowerCase() && c.id !== it?.id);
    setFieldError(f, 'name', !name ? 'Enter a colour name' : dup ? `${dup.name} already exists` : '');
    if (!name || dup) return;
    await saveItem({ ...(it || {}), category: 'Ink', name, code: el('code').value.trim().toUpperCase(), hex: el('hex').value, quantity: Math.max(0, Math.round(+el('quantity').value || 0)), minStock: el('minStock').value === '' ? '' : +el('minStock').value });
    toast(it ? 'Colour updated' : `${name} added`); m.close(); done();
  };
  $('[data-ok]', m.el).onclick = ok;
  f.onsubmit = e => { e.preventDefault(); ok(); };
}
