// Expenses: the form changes with the category (electricity period, rent month, stock purchase,
// custom fields). Needle / colour purchases add to their stock in Accessories automatically.
// All expenses come off collected revenue for Net Profit on Home.
import {
  state, saveExpense, deleteExpense, expensesBetween, monthRange, todayISO, master, EXP, STOCK_TYPES, paymentModes, modeChoices, normalizeMode,
  needlesList, coloursList, getItem, saveItem, needleName,
} from '../store.js';
import { $, $$, esc, money, fmtDate, pageHead, iconBtn, emptyState, modal, confirmDialog, toast, setFieldError, categoryOptions, wireCustomCategory } from '../ui.js';
import { icon } from '../icons.js';
import { opts } from './accessories.js';
import { colourFromName } from '../colors.js';

const CAT_ICON = { [EXP.elec]: 'bolt', [EXP.rent]: 'building', [EXP.stock]: 'package', Maintenance: 'wrench', Other: 'tag' };
const CAT_CLASS = { [EXP.elec]: 'ex-elec', [EXP.rent]: 'ex-rent', [EXP.stock]: 'ex-stock', Maintenance: 'ex-maint', Other: 'ex-other' };
const kindOf = cat => cat === EXP.elec ? 'elec' : cat === EXP.rent ? 'rent' : cat === EXP.stock ? 'stock' : 'other';
const n0 = new Date();
const ui = { y: n0.getFullYear(), m: n0.getMonth(), cat: 'all' };
const monthLabel = ym => { if (!ym) return ''; const [y, m] = ym.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }); };

export function renderExpenses(root) {
  const [from, to] = monthRange(ui.y, ui.m);
  const label = new Date(ui.y, ui.m, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  const total = expensesBetween(from, to);
  const month = state.expenses.filter(e => e.date >= from && e.date <= to);
  const cats = [...new Set(month.map(e => e.category))];
  if (ui.cat !== 'all' && !cats.includes(ui.cat)) ui.cat = 'all';
  const list = month.filter(e => ui.cat === 'all' || e.category === ui.cat);
  const stockN = month.filter(e => e.stockSync).reduce((s, e) => s + e.stockSync.qty, 0);
  const kpi = (ic, cls, lbl, cat, sub) => `<section class="kpi"><div class="kpi-top"><span class="kpi-ic ${cls}">${icon(ic, 18)}</span><span class="kpi-label">${lbl}</span></div>
    <div class="kpi-value">${money(cat ? expensesBetween(from, to, cat) : total)}</div><div class="kpi-sub">${sub}</div></section>`;

  root.innerHTML = `
    ${pageHead('Expenses', { sub: 'Studio bills and stock purchases. They come off collected revenue to give your Net Profit.', actions: `<button class="btn btn-primary" data-add>${icon('plus', 16)} Add Expense</button>` })}
    <div class="month-nav">
      <button class="icon-btn" data-mv="-1" aria-label="Previous month">${icon('left')}</button>
      <strong>${label}</strong>
      <button class="icon-btn" data-mv="1" aria-label="Next month">${icon('right')}</button>
    </div>
    <div class="kpis kpis-4">
      ${kpi('wallet', '', 'Total monthly expenses', null, `${month.length} entr${month.length === 1 ? 'y' : 'ies'}`)}
      ${kpi('bolt', 'elec', 'Electricity total', EXP.elec, `${money(expensesBetween(`${ui.y}-01-01`, `${ui.y}-12-31`, EXP.elec))} in ${ui.y}`)}
      ${kpi('building', 'rent', 'Rent total', EXP.rent, `${money(expensesBetween(`${ui.y}-01-01`, `${ui.y}-12-31`, EXP.rent))} in ${ui.y}`)}
      ${kpi('package', 'stock', 'Stock purchases', EXP.stock, stockN ? `+${stockN} items added to stock` : 'Needles, colours & consumables')}
    </div>
    <section class="card">
      <div class="card-head wrap"><div><h2>Expense ledger</h2><div class="sub">${label}</div></div>
        ${cats.length > 1 ? `<div class="chips-scroll" role="group" aria-label="Category">${[['all', 'All'], ...cats.map(c => [c, c])].map(([k, l]) => `<button type="button" class="fchip ${ui.cat === k ? 'on' : ''}" data-fcat="${esc(k)}" aria-pressed="${ui.cat === k}">${esc(l)}</button>`).join('')}</div>` : ''}</div>
      ${list.length ? `<div class="ledger">${list.map(row).join('')}</div>`
        : emptyState('No expenses this month', 'Add your electricity bill, rent, stock purchases and other studio costs.', `<button class="btn btn-primary btn-sm" data-add>${icon('plus', 15)} Add Expense</button>`)}
    </section>`;

  const again = () => renderExpenses(root);
  $$('[data-mv]', root).forEach(b => b.onclick = () => { const d = new Date(ui.y, ui.m + +b.dataset.mv, 1); ui.y = d.getFullYear(); ui.m = d.getMonth(); again(); });
  $$('[data-fcat]', root).forEach(b => b.onclick = () => { ui.cat = b.dataset.fcat; again(); });
  $$('[data-add]', root).forEach(b => b.onclick = () => expenseForm(null, again));
  $$('[data-edit]', root).forEach(b => b.onclick = () => expenseForm(state.expenses.find(e => e.id === b.dataset.edit), again));
  $$('[data-del]', root).forEach(b => b.onclick = async () => {
    const e = state.expenses.find(x => x.id === b.dataset.del);
    const it = e.stockSync && getItem(e.stockSync.itemId);
    if (!(await confirmDialog(`Delete “${e.title || e.category}” (${money(e.amount)})?${it ? ` The ${e.stockSync.qty} ${it.name} added to stock will be taken off again.` : ''}`))) return;
    await deleteExpense(e.id); toast('Expense deleted'); again();
  });
}

/** One-line smart detail for the ledger. */
function meta(e) {
  const k = kindOf(e.category);
  if (k === 'elec') return [e.periodFrom && e.periodTo ? `${fmtDate(e.periodFrom)} – ${fmtDate(e.periodTo)}` : '', e.consumerNo].filter(Boolean).join(' · ');
  if (k === 'rent') return [e.rentMonth ? `Rent for ${monthLabel(e.rentMonth)}` : '', e.mode ? normalizeMode(e.mode) : ''].filter(Boolean).join(' · ');
  if (k === 'stock') {
    const it = e.stockSync && getItem(e.stockSync.itemId);
    return [e.stockSync ? `<span class="synced">${icon('check', 12)} +${e.stockSync.qty} Stock Synced${it ? ` · ${esc(it.name)}` : ''}</span>` : esc(e.stockType || ''), esc(e.supplier || '')].filter(Boolean).join(' · ');
  }
  return [...(e.fields || []).map(f => `${esc(f.label)}: ${esc(f.value)}`), esc(e.note || '')].filter(Boolean).join(' · ');
}

function row(e) {
  const m = meta(e);
  return `<div class="lrow">
    <span class="ex-ic ${CAT_CLASS[e.category] || 'ex-other'}">${icon(CAT_ICON[e.category] || 'tag', 18)}</span>
    <span class="lmain"><b>${esc(e.title || e.category)}</b>
      <span class="lmeta"><span class="cat-pill ${CAT_CLASS[e.category] || 'ex-other'}">${esc(e.category)}</span>${m ? `<span class="lmeta-t">${kindOf(e.category) === 'elec' || kindOf(e.category) === 'rent' ? esc(m) : m}</span>` : ''}</span></span>
    <span class="lend"><b class="lamt">${money(e.amount)}</b><span class="small muted">${fmtDate(e.date)}</span></span>
    <span class="row-actions">${iconBtn('edit', 'Edit expense', `data-edit="${e.id}"`)}${iconBtn('trash', 'Delete expense', `data-del="${e.id}"`, 'danger')}</span>
  </div>`;
}

const PLACEHOLDER = { elec: 'e.g. KSEB Studio Bill', rent: 'e.g. December Shop Rent', stock: 'e.g. Falcon Needles Restock', other: 'e.g. Bio-Waste Pickup' };

function expenseForm(e, done) {
  const t = todayISO();
  const v = e || { title: '', category: EXP.elec, amount: '', date: t, note: '', periodFrom: '', periodTo: '', consumerNo: '', rentMonth: t.slice(0, 7), mode: paymentModes()[0], stockType: 'Needle', itemId: '', qty: '', supplier: '', fields: [] };
  const cats = [...new Set([...master('expenseCategories'), v.category])];
  let fields = (v.fields || []).map(f => ({ ...f }));
  const itemOpts = type => {
    const list = type === 'Colour' ? coloursList() : needlesList();
    return `<option value="">Choose ${type === 'Colour' ? 'a colour' : 'a needle'}…</option>${list.map(i => `<option value="${i.id}" ${v.itemId === i.id ? 'selected' : ''}>${esc(i.name)} · ${+i.quantity || 0} in stock</option>`).join('')}<option value="__new">+ New ${type === 'Colour' ? 'colour' : 'needle'}…</option>`;
  };
  const m = modal({
    title: e ? 'Edit expense' : 'Add expense',
    body: `<form class="form" data-f novalidate>
      <div class="field"><label for="x-title">Expense name / title</label><input id="x-title" name="title" value="${esc(v.title)}" autocomplete="off" maxlength="60"></div>
      <div class="field"><label for="x-cat">Expense category</label><select id="x-cat" name="category">${categoryOptions(cats, v.category)}</select></div>

      <div class="dyn" data-k="elec">
        <div class="grid-2">
          <div class="field"><label for="x-pf">Billing period from</label><input id="x-pf" type="date" name="periodFrom" value="${esc(v.periodFrom || '')}"></div>
          <div class="field"><label for="x-pt">Billing period to</label><input id="x-pt" type="date" name="periodTo" value="${esc(v.periodTo || '')}"></div>
        </div>
      </div>
      <div class="dyn" data-k="rent">
        <div class="field"><label for="x-rm">Rent month &amp; year</label><input id="x-rm" type="month" name="rentMonth" value="${esc(v.rentMonth || t.slice(0, 7))}"><span class="hint-text" data-rm-label></span></div>
      </div>
      <div class="dyn" data-k="stock">
        <div class="field"><label for="x-st">Stock item type</label><select id="x-st" name="stockType">${STOCK_TYPES.map(s => `<option ${v.stockType === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
        <div data-item-wrap>
          <div class="grid-2">
            <div class="field"><label for="x-item" data-item-label>Item</label><select id="x-item" name="itemId"></select></div>
            <div class="field"><label for="x-qty">Quantity purchased</label><input id="x-qty" type="number" inputmode="numeric" min="1" name="qty" value="${esc(v.qty || '')}" placeholder="e.g. 20"></div>
          </div>
          <div class="new-item" data-new-needle hidden>
            <div class="grid-3">
              <div class="field"><label for="x-nc">Configuration</label><select id="x-nc" name="nConfig">${opts('needleConfigs', 'RL')}</select></div>
              <div class="field"><label for="x-ng">Gauge</label><select id="x-ng" name="nGauge">${opts('needleGauges', '08')}</select></div>
              <div class="field"><label for="x-nn">Count</label><select id="x-nn" name="nCount">${opts('needleCounts', '03')}</select></div>
            </div>
            <span class="hint-text">New needle <b class="mono" data-ncode></b> is added to Accessories.</span>
          </div>
          <div class="new-item" data-new-colour hidden>
            <div class="grid-2">
              <div class="field"><label for="x-cn">Colour name</label><input id="x-cn" name="cName" autocomplete="off" placeholder="e.g. Deep Red"></div>
              <div class="field"><label for="x-ch">Colour</label><input id="x-ch" type="color" name="cHex" value="#1C1917" class="color-in"></div>
            </div>
          </div>
          <span class="hint-text sync-hint">${icon('check', 13)} Saving adds the quantity to this item’s stock in Accessories.</span>
        </div>
      </div>

      <div class="grid-2">
        <div class="field"><label for="x-amt" data-amt-label>Amount (₹) <em>*</em></label><input id="x-amt" type="number" inputmode="numeric" min="1" name="amount" value="${esc(v.amount)}" placeholder="0"></div>
        <div class="field"><label for="x-date" data-date-label>Paid date</label><input id="x-date" type="date" name="date" value="${esc(v.date || t)}"></div>
      </div>
      <div class="dyn" data-k="rent">
        <div class="field"><label>Payment mode</label><div class="pills" role="radiogroup" aria-label="Payment mode">${modeChoices(v.mode).map(p => `<label class="pill-radio"><input type="radio" name="mode" value="${esc(p)}" ${normalizeMode(v.mode) === p ? 'checked' : ''}><span>${esc(p)}</span></label>`).join('')}</div></div>
      </div>
      <div class="dyn" data-k="elec"><div class="field"><label for="x-cno">Consumer no. / note</label><input id="x-cno" name="consumerNo" value="${esc(v.consumerNo || '')}" autocomplete="off" placeholder="e.g. 1155004412"></div></div>
      <div class="dyn" data-k="stock"><div class="field"><label for="x-sup">Supplier / note</label><input id="x-sup" name="supplier" value="${esc(v.supplier || '')}" autocomplete="off" placeholder="e.g. Falcon Tattoo Supplies"></div></div>
      <div class="dyn" data-k="other">
        <div class="field"><label for="x-note">Note</label><input id="x-note" name="note" value="${esc(v.note || '')}" autocomplete="off"></div>
        <div class="field"><label>Custom fields</label><div class="cfields" data-cfields></div>
          <button type="button" class="btn btn-sm" data-add-field>${icon('plus', 15)} Add Custom Field</button></div>
      </div>
    </form>`,
    footer: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" data-ok>${icon('check', 16)} ${e ? 'Save' : 'Add expense'}</button>`,
  });
  const f = $('[data-f]', m.el), el = n => f.elements[n];
  wireCustomCategory(el('category'), 'expenseCategories', 'expense category');

  const paintFields = () => {
    $('[data-cfields]', m.el).innerHTML = fields.map((x, i) => `<div class="cf-row" data-i="${i}">
      <input placeholder="Field label, e.g. Receipt No" aria-label="Field label" data-k="label" value="${esc(x.label)}">
      <input placeholder="Value, e.g. WM-402" aria-label="Value" data-k="value" value="${esc(x.value)}">
      ${iconBtn('x', 'Remove field', `data-rm-f="${i}"`, 'danger')}</div>`).join('');
    $$('[data-rm-f]', m.el).forEach(b => b.onclick = () => { fields.splice(+b.dataset.rmF, 1); paintFields(); });
  };
  $('[data-cfields]', m.el).addEventListener('input', ev => { const r = ev.target.closest('[data-i]'); if (r) fields[+r.dataset.i][ev.target.dataset.k] = ev.target.value; });
  $('[data-add-field]', m.el).onclick = () => { fields.push({ label: '', value: '' }); paintFields(); $$('[data-k=label]', m.el).at(-1).focus(); };
  paintFields();

  let lastType = null;
  const paint = () => {
    const cat = el('category').value, k = kindOf(cat);
    $$('.dyn', m.el).forEach(d => d.hidden = d.dataset.k !== k);
    el('title').placeholder = PLACEHOLDER[k];
    $('[data-amt-label]', m.el).innerHTML = `${k === 'rent' ? 'Rent amount' : k === 'stock' ? 'Total amount' : 'Amount'} (₹) <em>*</em>`;
    $('[data-date-label]', m.el).textContent = k === 'stock' ? 'Purchase date' : 'Paid date';
    $('[data-rm-label]', m.el).textContent = el('rentMonth').value ? monthLabel(el('rentMonth').value) : '';
    const type = el('stockType').value, synced = type !== 'General Consumable';
    $('[data-item-wrap]', m.el).hidden = !synced;
    if (synced && type !== lastType) { el('itemId').innerHTML = itemOpts(type); $('[data-item-label]', m.el).textContent = type === 'Colour' ? 'Colour' : 'Needle'; }
    lastType = type;
    $('[data-new-needle]', m.el).hidden = !(synced && type === 'Needle' && el('itemId').value === '__new');
    $('[data-new-colour]', m.el).hidden = !(synced && type === 'Colour' && el('itemId').value === '__new');
    $('[data-ncode]', m.el).textContent = needleName(el('nGauge').value, el('nCount').value, el('nConfig').value);
  };
  f.addEventListener('change', paint);
  f.addEventListener('input', ev => { if (ev.target.name === 'cName') { const h = colourFromName(ev.target.value); if (h) el('cHex').value = h.toLowerCase(); } if (ev.target.name === 'rentMonth') paint(); });
  paint();
  if (!e) setTimeout(() => el('title').focus(), 60);

  const ok = async () => {
    const cat = el('category').value, k = kindOf(cat), amount = +el('amount').value || 0;
    const type = el('stockType').value, synced = k === 'stock' && type !== 'General Consumable';
    const errs = {
      category: cat && cat !== '__new' ? '' : 'Choose a category',
      amount: amount > 0 ? '' : 'Enter the amount',
      date: el('date').value ? '' : 'Choose the date',
      periodTo: k === 'elec' && el('periodFrom').value && el('periodTo').value && el('periodTo').value < el('periodFrom').value ? 'Must be after the “from” date' : '',
      rentMonth: k === 'rent' && !el('rentMonth').value ? 'Choose the month' : '',
      itemId: synced && !el('itemId').value ? `Choose the ${type.toLowerCase()} or add a new one` : '',
      qty: synced && !(+el('qty').value > 0) ? 'Enter how many you bought' : '',
      cName: synced && type === 'Colour' && el('itemId').value === '__new' && !el('cName').value.trim() ? 'Enter the colour name' : '',
    };
    Object.entries(errs).forEach(([n, msg]) => setFieldError(f, n, msg));
    if (Object.values(errs).some(Boolean)) return;

    // create the needle / colour inline if asked
    let itemId = synced ? el('itemId').value : '';
    if (synced && itemId === '__new') {
      if (type === 'Needle') {
        const name = needleName(el('nGauge').value, el('nCount').value, el('nConfig').value);
        itemId = (needlesList().find(n => n.name === name) || await saveItem({ category: 'Needles', config: el('nConfig').value, gauge: el('nGauge').value, count: el('nCount').value, quantity: 0, minStock: '' })).id;
      } else {
        const name = el('cName').value.trim();
        itemId = (coloursList().find(c => c.name.toLowerCase() === name.toLowerCase()) || await saveItem({ category: 'Ink', name, hex: el('cHex').value, quantity: 0, minStock: '' })).id;
      }
    }
    const it = itemId && getItem(itemId);
    const defTitle = { elec: 'Electricity bill', rent: `${monthLabel(el('rentMonth').value).split(' ')[0]} rent`, stock: it ? `${it.name} restock` : 'Studio consumables', other: cat }[k];
    const rec = {
      ...(e || {}), title: el('title').value.trim() || defTitle, category: cat, amount, date: el('date').value,
      periodFrom: k === 'elec' ? el('periodFrom').value : '', periodTo: k === 'elec' ? el('periodTo').value : '', consumerNo: k === 'elec' ? el('consumerNo').value.trim() : '',
      rentMonth: k === 'rent' ? el('rentMonth').value : '', mode: k === 'rent' ? f.querySelector('[name=mode]:checked')?.value || paymentModes()[0] : '',
      stockType: k === 'stock' ? type : '', itemId: synced ? itemId : '', qty: synced ? Math.round(+el('qty').value) : '', supplier: k === 'stock' ? el('supplier').value.trim() : '',
      note: k === 'other' ? el('note').value.trim() : '', fields: k === 'other' ? fields.filter(x => x.label.trim() || x.value.trim()).map(x => ({ label: x.label.trim(), value: x.value.trim() })) : [],
    };
    const saved = await saveExpense(rec);
    toast(saved.stockSync ? `Saved · +${saved.stockSync.qty} ${getItem(saved.stockSync.itemId)?.name || ''} added to stock` : e ? 'Expense updated' : `${saved.title} added`);
    const d = new Date(saved.date + 'T00:00'); ui.y = d.getFullYear(); ui.m = d.getMonth();
    m.close(); done();
  };
  $('[data-ok]', m.el).onclick = ok;
  f.onsubmit = ev => { ev.preventDefault(); ok(); };
}
