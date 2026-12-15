// Reports: billed vs collected, payment-mode totals, advances, receivables, the pending balances
// ledger (with WhatsApp reminder and record payment) and the chronological transaction log.
import {
  getClient, clientName, getWork, ledger, billedBetween, receivable, pendingWorks, balanceOf, isOverdue, workTitle, billedOn,
  addPayment, todayISO, addDaysISO, monthRange, PAYMENT_MODES,
} from '../store.js';
import { $, $$, esc, money, fmtDate, pageHead, emptyState, modal, toast, setFieldError, seg, avatar } from '../ui.js';
import { icon } from '../icons.js';
import { waLink, reminderText } from '../whatsapp.js';

const ui = { range: 'month', from: '', to: '' };

function rangeOf() {
  const t = todayISO(), d = new Date();
  if (ui.range === 'today') return [t, t, 'Today'];
  if (ui.range === 'week') { const mon = addDaysISO(t, -((d.getDay() + 6) % 7)); return [mon, addDaysISO(mon, 6), 'This week']; }
  if (ui.range === 'year') return [`${d.getFullYear()}-01-01`, `${d.getFullYear()}-12-31`, String(d.getFullYear())];
  if (ui.range === 'custom') {
    const [mf, mt] = monthRange(d.getFullYear(), d.getMonth());
    ui.from ||= mf; ui.to ||= mt;
    if (ui.to < ui.from) [ui.from, ui.to] = [ui.to, ui.from];
    return [ui.from, ui.to, `${fmtDate(ui.from)} – ${fmtDate(ui.to)}`];
  }
  const [mf, mt] = monthRange(d.getFullYear(), d.getMonth());
  return [mf, mt, d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })];
}

export function renderReports(root) {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  const jump = params.get('view');
  if (params.toString()) history.replaceState(null, '', '#/reports');
  const [from, to, label] = rangeOf();
  const tx = ledger().filter(p => p.date >= from && p.date <= to).sort((a, b) => b.date.localeCompare(a.date) || (b.work.updatedAt || '').localeCompare(a.work.updatedAt || ''));
  const collected = tx.reduce((s, p) => s + p.signed, 0);
  const byMode = Object.fromEntries(PAYMENT_MODES.map(mo => [mo, tx.filter(p => p.mode === mo).reduce((s, p) => s + p.signed, 0)]));
  const adv = tx.filter(p => p.type === 'advance').reduce((s, p) => s + p.signed, 0);
  const billed = billedBetween(from, to), recv = receivable(), pend = pendingWorks();
  const tile = (ic, lbl, val, sub = '', cls = '') => `<div class="rtile ${cls}"><span class="rt-ic">${icon(ic, 16)}</span><span class="rt-l">${lbl}</span><b>${money(val)}</b>${sub ? `<span class="rt-s">${sub}</span>` : ''}</div>`;

  root.innerHTML = `
    ${pageHead('Reports', { sub: 'Billing, collections by payment mode, advances and balances due.' })}
    <div class="filters">
      ${seg([['today', 'Today'], ['week', 'This Week'], ['month', 'This Month'], ['year', 'This Year'], ['custom', 'Custom Range']], ui.range, 'range')}
      ${ui.range === 'custom' ? `<div class="range-in"><input type="date" data-from value="${esc(from)}" aria-label="From"><span class="muted">to</span><input type="date" data-to value="${esc(to)}" aria-label="To"></div>` : ''}
    </div>
    <p class="small muted range-label">${icon('calendar', 14)} ${esc(label)}</p>
    <div class="rgrid">
      ${tile('receipt', 'Total billed', billed, 'Completed works, after discount')}
      ${tile('wallet', 'Total collected', collected, `${tx.length} payment${tx.length === 1 ? '' : 's'}`, 'hi')}
      ${tile('phone', 'GPAY total', byMode.GPAY)}
      ${tile('wallet', 'CASH total', byMode.CASH)}
      ${tile('layers', 'EMI total', byMode.EMI)}
      ${tile('calendar', 'Advance payments', adv, 'Collected at booking')}
      ${tile('alert', 'Total receivable', recv, `As of today · ${pend.length} bill${pend.length === 1 ? '' : 's'}`, recv ? 'due' : '')}
    </div>

    <section class="card" id="pending">
      <div class="card-head"><div><h2>Pending balances</h2><div class="sub">Every completed work with money still due, soonest promised date first.</div></div>${recv ? `<span class="badge warn">${money(recv)}</span>` : ''}</div>
      ${pend.length ? `<div class="pend-list">${pend.map(pendRow).join('')}</div>` : emptyState('No pending balances', 'Every completed work is paid in full.')}
    </section>

    <section class="card">
      <div class="card-head"><div><h2>Transaction log</h2><div class="sub">${esc(label)} · every payment, newest first</div></div></div>
      ${tx.length ? `<div class="tx-wrap"><table class="table tx-table"><thead><tr><th>Date</th><th>Client</th><th>Work</th><th>Stage</th><th>Mode</th><th class="t-right">Amount</th></tr></thead><tbody>
        ${tx.map(p => `<tr><td class="nowrap">${fmtDate(p.date)}</td><td>${esc(clientName(getClient(p.work.clientId)))}</td><td><a href="#/works/edit/${p.work.id}">${esc(workTitle(p.work))}</a></td>
          <td><span class="pill ${p.type === 'advance' ? 'st-sched' : 'st-done'}">${p.type === 'advance' ? 'Advance' : 'Final'}</span></td><td><span class="mode-tag">${esc(p.mode)}</span></td>
          <td class="t-right num"><b>${p.signed < 0 ? '− ' : ''}${money(Math.abs(p.signed))}</b></td></tr>`).join('')}
      </tbody></table></div>` : emptyState('No payments in this period', 'Advances and final payments recorded on works appear here.')}
    </section>`;

  const again = () => renderReports(root);
  $$('[data-range]', root).forEach(b => b.onclick = () => { ui.range = b.dataset.range; again(); });
  const fi = $('[data-from]', root), ti = $('[data-to]', root);
  if (fi) { fi.onchange = () => { ui.from = fi.value; again(); }; ti.onchange = () => { ui.to = ti.value; again(); }; }
  $$('[data-pay]', root).forEach(b => b.onclick = () => recordPayment(getWork(b.dataset.pay), again));
  if (jump === 'pending') setTimeout(() => $('#pending', root)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
}

function pendRow(w) {
  const c = getClient(w.clientId), od = isOverdue(w);
  return `<div class="pend-row ${od ? 'is-overdue' : ''}">
    ${avatar(clientName(c), '', 36)}
    <a class="pend-main" href="#/works/edit/${w.id}"><b>${esc(clientName(c))}</b><span>${esc(workTitle(w))} · billed ${fmtDate(billedOn(w))}${w.invoiceNo ? ` · ${esc(w.invoiceNo)}` : ''}</span></a>
    <span class="pend-due"><b>${money(balanceOf(w))}</b><span class="${od ? 'neg' : 'muted'}">${w.balanceDueDate ? `${od ? 'Overdue · ' : 'Promised '}${fmtDate(w.balanceDueDate)}` : 'No date promised'}</span></span>
    <span class="pend-acts">
      ${c?.mobile ? `<a class="btn btn-sm btn-wa" href="${esc(waLink(c.mobile, reminderText(w)))}" target="_blank" rel="noopener" title="Send a WhatsApp reminder">${icon('whatsapp', 15)}<span class="wide-only">Remind</span></a>` : ''}
      <button class="btn btn-sm btn-primary" data-pay="${w.id}">${icon('plus', 15)} Payment</button>
    </span>
  </div>`;
}

function recordPayment(w, done) {
  const bal = balanceOf(w);
  const m = modal({
    title: 'Record payment',
    subtitle: `${esc(clientName(getClient(w.clientId)))} · ${esc(workTitle(w))} · balance ${money(bal)}`,
    body: `<form class="form" data-f novalidate>
      <div class="grid-2">
        <div class="field"><label for="rp-a">Amount (₹)</label><input id="rp-a" type="number" inputmode="numeric" min="1" name="amount" value="${bal}"></div>
        <div class="field"><label for="rp-d">Date</label><input id="rp-d" type="date" name="date" value="${todayISO()}"></div>
      </div>
      <div class="field"><label>Payment mode</label><div class="pills" role="radiogroup" aria-label="Payment mode">${PAYMENT_MODES.map((p, i) => `<label class="pill-radio"><input type="radio" name="mode" value="${p}" ${i === 0 ? 'checked' : ''}><span>${p}</span></label>`).join('')}</div></div>
    </form>`,
    footer: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" data-ok>${icon('check', 16)} Record payment</button>`,
  });
  const f = $('[data-f]', m.el), el = n => f.elements[n];
  const ok = async () => {
    const a = Math.round(+el('amount').value || 0);
    setFieldError(f, 'amount', a <= 0 ? 'Enter the amount' : a > bal ? `The balance is only ${money(bal)}` : '');
    if (a <= 0 || a > bal) return;
    await addPayment(w.id, { amount: a, mode: f.querySelector('[name=mode]:checked').value, date: el('date').value || todayISO() });
    toast(a === bal ? 'Paid in full · synced to Home & Reports' : `${money(a)} recorded · ${money(bal - a)} still due`);
    m.close(); done();
  };
  $('[data-ok]', m.el).onclick = ok;
  f.onsubmit = e => { e.preventDefault(); ok(); };
}
