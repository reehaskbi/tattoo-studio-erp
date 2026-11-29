import {
  state, saveItem, deleteItem, getItem, recordStock, itemTx, isLow, itemValue, needleName, getWork, projectTitle,
  INVENTORY_CATEGORIES, NEEDLE_CONFIGS, NEEDLE_GAUGES, NEEDLE_COUNTS,
} from '../store.js';
import {
  esc, $, $$, toast, confirmDialog, modal, setFieldError, formData, money, fmtDate, todayISO, pageHead, emptyState, iconBtn, demoTag,
} from '../ui.js';
import { icon } from '../icons.js';
import { refreshShell } from '../app.js';

const ui = { cat: '', search: '', low: false };
const CAT_ICON = { Ink: 'droplet', Needles: 'pen', Consumables: 'layers', Equipment: 'settings', 'Safety Products': 'lock', 'Aftercare Products': 'heart' };
const TX_LABEL = { opening: 'Opening stock', purchase: 'Purchase', used: 'Used on project', returned: 'Returned from project', damaged: 'Damaged / expired', correction: 'Stock count correction' };

export function renderAccessories(root) {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  if (params.get('filter') === 'low') { ui.low = true; ui.cat = ''; }
  const openItem = params.get('item');
  if (params.toString()) history.replaceState(null, '', '#/accessories');

  const all = state.inventory;
  const low = all.filter(isLow);
  const value = all.reduce((s, i) => s + itemValue(i), 0);
  const monthStart = todayISO().slice(0, 7);
  const spentMonth = state.stockTx.filter(t => t.type === 'purchase' && (t.date || '').startsWith(monthStart)).reduce((s, t) => s + (+t.qty || 0) * (+t.unitPrice || 0), 0);
  const q = ui.search.trim().toLowerCase();
  let list = all;
  if (ui.cat) list = list.filter(i => i.category === ui.cat);
  if (ui.low) list = list.filter(isLow);
  if (q) list = list.filter(i => [i.name, i.category, i.description, i.supplier].join(' ').toLowerCase().includes(q));
  const count = c => all.filter(i => i.category === c).length;

  root.innerHTML = `
    ${pageHead('Accessories', { sub: 'Inventory of inks, needles, consumables and equipment, linked to every tattoo project.',
      actions: `<button class="btn" data-history>${icon('history', 16)} Stock movements</button><button class="btn btn-accent" data-add>${icon('plus', 16)} Add item</button>` })}
    <div class="kpis">
      ${kpi('Total inventory items', all.length, 'package', '', `${INVENTORY_CATEGORIES.filter(count).length} categories · ${all.reduce((s, i) => s + Math.max(0, +i.quantity || 0), 0).toLocaleString('en-IN')} units`)}
      ${kpi('Low stock alerts', low.length, 'alert', low.length ? 'warn' : 'sage', low.length ? `<button class="link-btn small" data-showlow>${low.slice(0, 2).map(i => esc(i.name)).join(', ')}${low.length > 2 ? '…' : ''}</button>` : 'Everything above minimum')}
      ${kpi('Total inventory value', money(value), 'wallet', 'accent', 'quantity × unit price')}
      ${kpi('Purchases this month', money(spentMonth), 'receipt', 'info', 'inventory expenditure')}
    </div>
    <section class="card card-flush">
      <div class="card-head">
        <div class="chips">
          <button class="chip ${!ui.cat && !ui.low ? 'on' : ''}" data-cat="">All <span class="count">${all.length}</span></button>
          ${INVENTORY_CATEGORIES.map(c => `<button class="chip ${ui.cat === c ? 'on' : ''}" data-cat="${c}">${icon(CAT_ICON[c], 13)}${c} <span class="count">${count(c)}</span></button>`).join('')}
          <button class="chip ${ui.low ? 'on' : ''}" data-lowf>${icon('alert', 13)} Low stock <span class="count">${low.length}</span></button>
        </div>
        <div class="input-ic">${icon('search', 15)}<input type="search" class="search" placeholder="Search items, suppliers…" value="${esc(ui.search)}" aria-label="Search inventory"></div>
      </div>
      <div class="mt">
      ${list.length ? `<div class="table-wrap"><table class="table stack">
        <thead><tr><th>Item</th><th>Category</th><th class="num">Quantity</th><th class="num">Unit price</th><th class="num">Value</th><th>Supplier</th><th>Last purchase</th><th class="opts">Options</th></tr></thead>
        <tbody>${list.map(i => `<tr>
          <td><div class="cell-main">${i.category === 'Ink' ? `<span class="swatch" style="background:${esc(i.hex || '#333')}"></span>` : `<span class="kpi-ic">${icon(CAT_ICON[i.category] || 'package', 14)}</span>`}
            <div><b>${esc(i.name)}</b>${demoTag(i)}<div class="cell-sub">${esc(i.description || (i.category === 'Needles' ? `${i.gauge} gauge · ${i.count} · ${i.config}` : ''))}</div></div></div></td>
          <td data-label="Category">${esc(i.category)}</td>
          <td class="num" data-label="Qty"><b class="${isLow(i) ? 'due' : ''}">${esc(i.quantity)}</b>${isLow(i) ? ' <span class="pill low">Low</span>' : ''}<div class="cell-sub">min ${esc(i.minStock || 0)}</div></td>
          <td class="num" data-label="Unit price">${i.unitPrice ? money(i.unitPrice) : '—'}</td>
          <td class="num" data-label="Value">${money(itemValue(i))}</td>
          <td data-label="Supplier">${esc(i.supplier || '—')}</td>
          <td class="nowrap" data-label="Last purchase">${i.purchaseDate ? fmtDate(i.purchaseDate) : '—'}</td>
          <td class="opts">${iconBtn('sliders', 'Adjust stock', `data-stock="${i.id}"`)}${iconBtn('history', 'Purchase history', `data-tx="${i.id}"`)}${iconBtn('edit', 'Edit item', `data-edit="${i.id}"`)}${iconBtn('trash', 'Delete item', `data-del="${i.id}"`, 'danger')}</td></tr>`).join('')}
        </tbody></table></div>`
        : emptyState(all.length ? 'No items match' : 'No inventory yet', all.length ? 'Try another category or search.' : 'Add your inks, needles and supplies to track stock.', all.length ? '' : '<button class="btn btn-sm btn-primary" data-add>Add item</button>')}
      </div>
    </section>`;

  const re = () => { renderAccessories(root); refreshShell(); };
  $$('[data-cat]', root).forEach(b => b.onclick = () => { ui.cat = b.dataset.cat; ui.low = false; renderAccessories(root); });
  $('[data-lowf]', root).onclick = () => { ui.low = !ui.low; ui.cat = ''; renderAccessories(root); };
  const sl = $('[data-showlow]', root); if (sl) sl.onclick = () => { ui.low = true; ui.cat = ''; renderAccessories(root); };
  const input = $('.search', root);
  input.oninput = () => { ui.search = input.value; renderAccessories(root); const i = $('.search', root); i.focus(); i.setSelectionRange(i.value.length, i.value.length); };
  $$('[data-add]', root).forEach(b => b.onclick = () => itemDrawer(null, re));
  $$('[data-edit]', root).forEach(b => b.onclick = () => itemDrawer(b.dataset.edit, re));
  $$('[data-stock]', root).forEach(b => b.onclick = () => stockDrawer(b.dataset.stock, re));
  $$('[data-tx]', root).forEach(b => b.onclick = () => historyDrawer(b.dataset.tx));
  $('[data-history]', root).onclick = () => historyDrawer(null);
  $$('[data-del]', root).forEach(b => b.onclick = async () => {
    const it = getItem(b.dataset.del);
    const used = state.works.filter(w => (w.itemQty && w.itemQty[it.id]) || (w.colours || []).includes(it.id)).length;
    if (await confirmDialog(`Delete ${it.name}? Its stock history is removed too.${used ? ` It is recorded on ${used} project(s); they will no longer show it.` : ''}`, { okText: 'Delete item' })) {
      await deleteItem(it.id); toast('Item deleted'); re();
    }
  });
  if (openItem && getItem(openItem)) historyDrawer(openItem);
}

function kpi(label, value, ic, cls, foot) {
  return `<div class="kpi"><div class="kpi-top"><span>${label}</span><span class="kpi-ic ${cls}">${icon(ic, 15)}</span></div>
    <div class="kpi-value">${value}</div><div class="kpi-foot">${foot}</div></div>`;
}

// ---------------- Add / edit item ----------------
function itemDrawer(id, done) {
  const it = id ? getItem(id) : { category: ui.cat || 'Needles', gauge: '10', count: '07', config: 'RL', minStock: state.settings.lowStockLevel, hex: '#17191D' };
  const sel = (name, label, opts, val) => `<div class="field"><label for="i-${name}">${label}</label><select id="i-${name}" name="${name}">${opts.map(o => `<option ${o === val ? 'selected' : ''}>${o}</option>`).join('')}</select></div>`;
  const suppliers = [...new Set(state.inventory.map(i => i.supplier).filter(Boolean))];
  const m = modal({
    title: id ? `Edit ${it.name}` : 'Add inventory item', drawer: true,
    subtitle: id ? 'Change quantity with Adjust stock so the change is recorded.' : 'Opening quantity is recorded as the first stock transaction.',
    body: `<form class="form" id="itemForm" novalidate>
      ${sel('category', 'Category', INVENTORY_CATEGORIES, it.category)}
      <div data-needle class="form" style="gap:14px">
        <div class="grid-3">${sel('config', 'Configuration', NEEDLE_CONFIGS, it.config)}${sel('gauge', 'Gauge', NEEDLE_GAUGES, it.gauge)}${sel('count', 'Count', NEEDLE_COUNTS, it.count)}</div>
        <div class="needle-preview">Needle name: <b data-nname></b></div>
      </div>
      <div class="field" data-namefield><label for="i-name">Item name <span class="req">*</span></label><input id="i-name" name="name" value="${esc(it.name)}" autocomplete="off"></div>
      <div class="field" data-hexfield><label for="i-hex">Ink colour</label><div style="display:flex;gap:10px;align-items:center"><input id="i-hex" type="color" name="hex" value="${esc(it.hex || '#17191D')}"><code class="small muted" data-hex>${esc(it.hex || '#17191D')}</code></div></div>
      <div class="field"><label for="i-desc">Description</label><input id="i-desc" name="description" value="${esc(it.description)}" placeholder="Brand, size, pack details…"></div>
      <div class="grid-2">
        ${id ? `<div class="field"><label>Quantity</label><input type="text" readonly value="${esc(it.quantity)}"><span class="hint-text">Use Adjust stock to change.</span></div>` : `<div class="field"><label for="i-qty">Opening quantity</label><input id="i-qty" type="number" min="0" inputmode="numeric" name="quantity" value="0"></div>`}
        <div class="field"><label for="i-min">Minimum stock threshold</label><input id="i-min" type="number" min="0" inputmode="numeric" name="minStock" value="${esc(it.minStock ?? 0)}"></div>
        <div class="field"><label for="i-price">Unit price</label><input id="i-price" type="number" min="0" step="any" inputmode="decimal" name="unitPrice" value="${esc(it.unitPrice ?? '')}"></div>
        <div class="field"><label for="i-date">Purchase date</label><input id="i-date" type="date" name="purchaseDate" value="${esc(it.purchaseDate || (id ? '' : todayISO()))}"></div>
      </div>
      <div class="field"><label for="i-sup">Supplier</label><input id="i-sup" name="supplier" value="${esc(it.supplier)}" list="i-sups" autocomplete="off"><datalist id="i-sups">${suppliers.map(s => `<option value="${esc(s)}">`).join('')}</datalist></div>
    </form>`,
    footer: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" type="submit" form="itemForm">${id ? 'Save changes' : 'Add item'}</button>`,
  });
  const f = $('#itemForm', m.el), el = n => f.elements[n];
  const sync = () => {
    const cat = el('category').value;
    $('[data-needle]', f).hidden = cat !== 'Needles';
    $('[data-namefield]', f).hidden = cat === 'Needles';
    $('[data-hexfield]', f).hidden = cat !== 'Ink';
    if (cat === 'Needles') {
      const name = needleName(el('gauge').value, el('count').value, el('config').value);
      $('[data-nname]', f).textContent = name;
      const dup = state.inventory.find(i => i.category === 'Needles' && i.name === name && i.id !== id);
      setFieldError(f, 'config', dup ? `Needle ${esc(name)} already exists (${dup.quantity} in stock).` : '');
      return !dup;
    }
    setFieldError(f, 'config', '');
    return true;
  };
  ['category', 'gauge', 'count', 'config'].forEach(k => el(k).addEventListener('change', sync));
  el('hex').addEventListener('input', () => { $('[data-hex]', f).textContent = el('hex').value; });
  sync();
  f.onsubmit = async e => {
    e.preventDefault();
    if (!sync()) return;
    const d = formData(f);
    const isNeedle = d.category === 'Needles';
    if (!isNeedle) {
      const dup = state.inventory.find(i => i.name.toLowerCase() === d.name.toLowerCase() && i.category === d.category && i.id !== id);
      const err = !d.name ? 'Item name is required.' : dup ? `“${esc(d.name)}” already exists in ${esc(d.category)}.` : '';
      setFieldError(f, 'name', err);
      if (err) return;
    }
    const rec = {
      ...(id ? it : {}), category: d.category, description: d.description, supplier: d.supplier, purchaseDate: d.purchaseDate,
      minStock: Math.max(0, +d.minStock || 0), unitPrice: d.unitPrice === '' ? 0 : Math.max(0, +d.unitPrice),
      ...(isNeedle ? { gauge: d.gauge, count: d.count, config: d.config } : { name: d.name }),
      ...(d.category === 'Ink' ? { hex: d.hex } : {}),
    };
    if (!id) rec.quantity = 0;
    const saved = await saveItem(rec);
    const opening = Math.max(0, Math.floor(+d.quantity || 0));
    if (!id && opening) await recordStock(saved, { type: 'opening', qty: opening, date: d.purchaseDate || todayISO(), unitPrice: rec.unitPrice, supplier: d.supplier, note: 'Opening stock' });
    m.close(); toast(id ? 'Item updated' : 'Item added'); done();
  };
}

// ---------------- Stock adjustment ----------------
function stockDrawer(id, done) {
  const it = getItem(id);
  const m = modal({
    title: 'Adjust stock', subtitle: `${esc(it.name)} · ${esc(it.quantity)} in stock now`, drawer: true,
    body: `<form class="form" id="stockForm" novalidate>
      <div class="field"><label>Movement</label><div class="seg seg-full" role="radiogroup">${[['purchase', 'Purchase'], ['damaged', 'Remove'], ['correction', 'Set count']].map(([k, l], i) =>
        `<label class="seg-btn ${i === 0 ? 'active' : ''}"><input type="radio" name="type" value="${k}" ${i === 0 ? 'checked' : ''}>${l}</label>`).join('')}</div></div>
      <div class="field"><label for="s-qty" data-qlabel>Quantity purchased</label><input id="s-qty" type="number" min="0" inputmode="numeric" name="qty"></div>
      <div data-buy class="form" style="gap:14px">
        <div class="grid-2">
          <div class="field"><label for="s-price">Unit price</label><input id="s-price" type="number" min="0" step="any" inputmode="decimal" name="unitPrice" value="${esc(it.unitPrice || '')}"></div>
          <div class="field"><label for="s-sup">Supplier</label><input id="s-sup" name="supplier" value="${esc(it.supplier || '')}"></div>
        </div>
      </div>
      <div class="field"><label for="s-date">Date</label><input id="s-date" type="date" name="date" value="${todayISO()}"></div>
      <div class="field"><label for="s-note">Note</label><input id="s-note" name="note" placeholder="Invoice no., reason…"></div>
      <div class="note-info" data-preview></div>
    </form>`,
    footer: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" type="submit" form="stockForm">Record movement</button>`,
  });
  const f = $('#stockForm', m.el), el = n => f.elements[n];
  const type = () => $('input[name=type]:checked', f).value;
  const delta = () => { const q = Math.floor(+el('qty').value || 0); return type() === 'purchase' ? q : type() === 'damaged' ? -q : q - (+it.quantity || 0); };
  const sync = () => {
    $$('input[name=type]', f).forEach(r => r.parentElement.classList.toggle('active', r.checked));
    $('[data-qlabel]', f).textContent = { purchase: 'Quantity purchased', damaged: 'Quantity to remove (damaged, expired, lost)', correction: 'Counted quantity on hand' }[type()];
    $('[data-buy]', f).hidden = type() !== 'purchase';
    const d = delta(), after = (+it.quantity || 0) + d;
    $('[data-preview]', f).innerHTML = el('qty').value === '' ? 'Enter a quantity.' : `Stock ${esc(it.quantity)} → <b>${after}</b> (${d >= 0 ? '+' : ''}${d})${type() === 'purchase' && +el('unitPrice').value ? ` · cost ${money(d * +el('unitPrice').value)}` : ''}${after <= (+it.minStock || 0) && it.minStock ? ' · still at or below minimum' : ''}`;
  };
  f.addEventListener('input', sync); f.addEventListener('change', sync); sync();
  f.onsubmit = async e => {
    e.preventDefault();
    if (el('qty').value === '' || +el('qty').value < 0) return setFieldError(f, 'qty', 'Enter a quantity of 0 or more.');
    const d = delta();
    if (!d) { m.close(); toast('No change to stock'); return; }
    await recordStock(it, { type: type(), qty: d, date: el('date').value || todayISO(), unitPrice: type() === 'purchase' ? el('unitPrice').value : undefined, supplier: type() === 'purchase' ? el('supplier').value.trim() : '', note: el('note').value.trim() });
    m.close(); toast('Stock updated'); done();
  };
}

// ---------------- Purchase history / movements ----------------
function historyDrawer(id) {
  const it = id ? getItem(id) : null;
  const txs = id ? itemTx(id) : state.stockTx.slice(0, 150);
  const purchases = txs.filter(t => t.type === 'purchase' || t.type === 'opening');
  const spent = purchases.reduce((s, t) => s + (+t.qty || 0) * (+t.unitPrice || 0), 0);
  modal({
    title: it ? `${it.name} · history` : 'Stock movements', drawer: true,
    subtitle: it ? `${esc(it.category)} · ${esc(it.quantity)} in stock · ${purchases.length} purchase${purchases.length === 1 ? '' : 's'} · ${money(spent)} spent` : 'Latest purchases, usage on projects and corrections',
    body: txs.length ? `<div>${txs.map(t => {
      const item = getItem(t.itemId), w = t.workId ? getWork(t.workId) : null;
      return `<div class="tx-row"><div style="min-width:0"><b>${esc(TX_LABEL[t.type] || t.type)}</b>${it ? '' : ` · ${esc(item?.name || 'Deleted item')}`}${demoTag(t)}
        <div class="cell-sub">${fmtDate(t.date)}${t.supplier ? ` · ${esc(t.supplier)}` : ''}${+t.unitPrice ? ` · ${money(t.unitPrice)}/unit` : ''}${w ? ` · <a class="link" href="#/works/edit/${w.id}">${esc(projectTitle(w))}</a>` : ''}${t.note && !w ? ` · ${esc(t.note)}` : ''}</div></div>
        <div class="q ${t.qty >= 0 ? 'plus' : 'minus'}">${t.qty >= 0 ? '+' : ''}${t.qty}<div class="cell-sub" style="font-weight:400">bal ${esc(t.balance ?? '')}</div></div></div>`;
    }).join('')}</div>` : emptyState('No movements yet', 'Purchases, usage and corrections will appear here.'),
    footer: '<button class="btn" data-close>Close</button>',
  });
}
