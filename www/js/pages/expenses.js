// Expenses: electricity and studio bills. They are deducted from revenue for Net Profit on Home.
import { state, saveExpense, deleteExpense, expensesBetween, collectedBetween, monthRange, todayISO, EXPENSE_CATEGORIES } from '../store.js';
import { $, $$, esc, money, fmtDate, pageHead, iconBtn, emptyState, modal, confirmDialog, toast, setFieldError } from '../ui.js';
import { icon } from '../icons.js';

const CAT_ICON = { 'Electricity Bill': 'bolt', 'Studio Rent': 'building', 'Consumables / Maintenance': 'wrench', Other: 'tag' };
const CAT_CLASS = { 'Electricity Bill': 'ex-elec', 'Studio Rent': 'ex-rent', 'Consumables / Maintenance': 'ex-maint', Other: 'ex-other' };
const n0 = new Date();
const ui = { y: n0.getFullYear(), m: n0.getMonth() };

export function renderExpenses(root) {
  const [from, to] = monthRange(ui.y, ui.m);
  const label = new Date(ui.y, ui.m, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  const total = expensesBetween(from, to), elec = expensesBetween(from, to, 'Electricity Bill');
  const rev = collectedBetween(from, to);
  const list = state.expenses.filter(e => e.date >= from && e.date <= to);
  const isNow = ui.y === n0.getFullYear() && ui.m === n0.getMonth();
  const yElec = expensesBetween(`${ui.y}-01-01`, `${ui.y}-12-31`, 'Electricity Bill');

  root.innerHTML = `
    ${pageHead('Expenses', { sub: 'Electricity and studio bills. They come off revenue to give your Net Profit.', actions: `<button class="btn btn-primary" data-add>${icon('plus', 16)} Add Expense</button>` })}
    <div class="month-nav">
      <button class="icon-btn" data-mv="-1" aria-label="Previous month">${icon('left')}</button>
      <strong>${label}</strong>
      <button class="icon-btn" data-mv="1" aria-label="Next month">${icon('right')}</button>
    </div>
    <div class="kpis kpis-3">
      <section class="kpi"><div class="kpi-top"><span class="kpi-ic">${icon('wallet', 18)}</span><span class="kpi-label">Total expenses ${isNow ? 'this month' : ''}</span></div>
        <div class="kpi-value">${money(total)}</div><div class="kpi-sub">${list.length} entr${list.length === 1 ? 'y' : 'ies'}</div></section>
      <section class="kpi"><div class="kpi-top"><span class="kpi-ic elec">${icon('bolt', 18)}</span><span class="kpi-label">Electricity bill total</span></div>
        <div class="kpi-value">${money(elec)}</div><div class="kpi-sub">${money(yElec)} in ${ui.y}</div></section>
      <section class="kpi"><div class="kpi-top"><span class="kpi-ic">${icon('trend', 18)}</span><span class="kpi-label">Net profit</span></div>
        <div class="kpi-value ${rev - total < 0 ? 'neg' : ''}">${money(rev - total)}</div><div class="kpi-sub">${money(rev)} revenue − ${money(total)}</div></section>
    </div>
    <section class="card">
      <div class="card-head"><div><h2>Expense ledger</h2><div class="sub">${label}</div></div></div>
      ${list.length ? `<div class="ledger">${list.map(row).join('')}</div>`
        : emptyState('No expenses this month', 'Add your electricity bill, rent and other studio costs.', `<button class="btn btn-primary btn-sm" data-add>${icon('plus', 15)} Add Expense</button>`)}
    </section>`;

  const again = () => renderExpenses(root);
  $$('[data-mv]', root).forEach(b => b.onclick = () => { const d = new Date(ui.y, ui.m + +b.dataset.mv, 1); ui.y = d.getFullYear(); ui.m = d.getMonth(); again(); });
  $$('[data-add]', root).forEach(b => b.onclick = () => expenseForm(null, again));
  $$('[data-edit]', root).forEach(b => b.onclick = () => expenseForm(state.expenses.find(e => e.id === b.dataset.edit), again));
  $$('[data-del]', root).forEach(b => b.onclick = async () => {
    const e = state.expenses.find(x => x.id === b.dataset.del);
    if (!(await confirmDialog(`Delete this ${e.category.toLowerCase()} of ${money(e.amount)}?`))) return;
    await deleteExpense(e.id); toast('Expense deleted'); again();
  });
}

function row(e) {
  return `<div class="lrow">
    <span class="ex-ic ${CAT_CLASS[e.category] || 'ex-other'}">${icon(CAT_ICON[e.category] || 'tag', 18)}</span>
    <span class="lmain"><b>${esc(e.category)}</b><span>${fmtDate(e.date)}${e.note ? ` · ${esc(e.note)}` : ''}</span></span>
    <b class="lamt">${money(e.amount)}</b>
    <span class="row-actions">${iconBtn('edit', 'Edit expense', `data-edit="${e.id}"`)}${iconBtn('trash', 'Delete expense', `data-del="${e.id}"`, 'danger')}</span>
  </div>`;
}

function expenseForm(e, done) {
  const v = e || { category: 'Electricity Bill', amount: '', date: todayISO(), note: '' };
  const m = modal({
    title: e ? 'Edit expense' : 'Add expense',
    body: `<form class="form" data-f novalidate>
      <div class="field"><label>Expense category</label>
        <div class="cat-pick" role="radiogroup">${EXPENSE_CATEGORIES.map(c => `<label class="cat-opt ${CAT_CLASS[c]}"><input type="radio" name="category" value="${c}" ${v.category === c ? 'checked' : ''}><span>${icon(CAT_ICON[c], 18)}${c}</span></label>`).join('')}</div></div>
      <div class="grid-2">
        <div class="field"><label for="x-amt">Amount (₹) <em>*</em></label><input id="x-amt" type="number" inputmode="numeric" min="1" name="amount" value="${esc(v.amount)}" placeholder="0"></div>
        <div class="field"><label for="x-date">Billing date / month</label><input id="x-date" type="date" name="date" value="${esc(v.date)}"></div>
      </div>
      <div class="field"><label for="x-note">Reference / note</label><input id="x-note" name="note" value="${esc(v.note)}" placeholder="Consumer no., KSEB bill cycle or remarks" autocomplete="off"></div>
    </form>`,
    footer: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" data-ok>${icon('check', 16)} ${e ? 'Save' : 'Add expense'}</button>`,
  });
  const f = $('[data-f]', m.el), el = n => f.elements[n];
  setTimeout(() => el('amount').focus(), 60);
  const ok = async () => {
    const amount = +el('amount').value || 0;
    setFieldError(f, 'amount', amount > 0 ? '' : 'Enter the amount');
    setFieldError(f, 'date', el('date').value ? '' : 'Choose the billing date');
    if (!(amount > 0) || !el('date').value) return;
    const rec = await saveExpense({ ...(e || {}), category: f.querySelector('[name=category]:checked').value, amount, date: el('date').value, note: el('note').value.trim() });
    toast(e ? 'Expense updated' : `${rec.category} added`);
    const d = new Date(rec.date + 'T00:00'); ui.y = d.getFullYear(); ui.m = d.getMonth();
    m.close(); done();
  };
  $('[data-ok]', m.el).onclick = ok;
  f.onsubmit = ev => { ev.preventDefault(); ok(); };
}
