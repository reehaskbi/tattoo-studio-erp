// Reports: billed vs collected, payment-mode totals, advances, receivables, the pending balances
// ledger (with WhatsApp reminder and record payment), the enquiry → completion funnel with
// cancellations, and the chronological transaction log.
import {
  getClient, clientName, getWork, ledger, billedBetween, receivable, pendingWorks, balanceOf, isOverdue, workTitle, billedOn,
  addPayment, todayISO, addDaysISO, monthRange, paymentModes, normalizeMode, funnelBetween, payStage, PAY_STAGES, waNumberOf,
} from '../store.js';
import { $, $$, esc, money, fmtDate, pageHead, emptyState, modal, toast, setFieldError, seg, avatar, downloadFile } from '../ui.js';
import { icon } from '../icons.js';
import { waLink, reminderText } from '../whatsapp.js';

const ui = { range: 'month', from: '', to: '' };
/** The transaction log has its own search and period, separate from the report period above. */
const log = { range: 'month', from: '', to: '', q: '', mode: '', stage: '' };

function logRange() {
  const t = todayISO(), d = new Date();
  if (log.range === 'today') return [t, t];
  if (log.range === 'week') { const mon = addDaysISO(t, -((d.getDay() + 6) % 7)); return [mon, addDaysISO(mon, 6)]; }
  if (log.range === 'custom') {
    const [mf, mt] = monthRange(d.getFullYear(), d.getMonth());
    log.from ||= mf; log.to ||= mt;
    if (log.to < log.from) [log.from, log.to] = [log.to, log.from];
    return [log.from, log.to];
  }
  return monthRange(d.getFullYear(), d.getMonth());
}

/** One flat row per payment, with everything the search, table and exports need. */
const txRow = p => {
  const c = getClient(p.work.clientId), w = p.work;
  return {
    date: p.date, client: clientName(c), mobile: c?.mobile || '', work: workTitle(w), category: w.category || '',
    ref: w.invoiceNo || w.bookingNo || w.estimateNo || '', stage: payStage(p, w), mode: normalizeMode(p.mode),
    signed: p.signed, workId: w.id, demo: !!w.demo, at: w.updatedAt || '',
  };
};

/** Every word of the query must match the client, work, mode, stage, reference or amount. */
function matches(r, q) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const amount = String(Math.abs(r.signed));
  const hay = [r.client, r.mobile, r.work, r.category, r.ref, r.mode, r.stage, amount, money(Math.abs(r.signed))].join(' ').toLowerCase();
  return words.every(w => { const n = w.replace(/[₹,]/g, ''); return hay.includes(w) || (n && /^\d+$/.test(n) && amount.includes(n)); });
}

function logRows() {
  const [from, to] = logRange();
  const rows = ledger().filter(p => p.date >= from && p.date <= to).map(txRow)
    .filter(r => (!log.mode || r.mode === log.mode) && (!log.stage || r.stage === log.stage) && matches(r, log.q))
    .sort((a, b) => b.date.localeCompare(a.date) || b.at.localeCompare(a.at));
  return { rows, from, to };
}
const periodText = (from, to) => from === to ? fmtDate(from) : `${fmtDate(from)} – ${fmtDate(to)}`;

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

const MODE_ICON = { upi: 'phone', cash: 'wallet', card: 'receipt', 'bank transfer': 'building', 'account transfer': 'building' };

export function renderReports(root) {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  const jump = params.get('view');
  if (params.toString()) history.replaceState(null, '', '#/reports');
  const [from, to, label] = rangeOf();
  const tx = ledger().filter(p => p.date >= from && p.date <= to).sort((a, b) => b.date.localeCompare(a.date) || (b.work.updatedAt || '').localeCompare(a.work.updatedAt || ''));
  const collected = tx.reduce((s, p) => s + p.signed, 0);
  const modes = paymentModes();
  const modeOf = p => normalizeMode(p.mode);
  const ofMode = mo => tx.filter(p => modeOf(p) === mo), sum = l => l.reduce((s, p) => s + p.signed, 0);
  const other = tx.filter(p => !modes.includes(modeOf(p)));
  const plural = n => `${n} payment${n === 1 ? '' : 's'}`;
  const fn = funnelBetween(from, to);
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
      ${modes.map(mo => tile(MODE_ICON[mo.toLowerCase()] || 'tag', `${esc(mo)} Total (₹)`, sum(ofMode(mo)), plural(ofMode(mo).length))).join('')}
      ${other.length ? tile('tag', 'Other methods (₹)', sum(other), `${plural(other.length)} · ${esc([...new Set(other.map(modeOf))].join(', '))}`) : ''}
      ${tile('calendar', 'Advance payments', adv, 'Collected at booking')}
      ${tile('alert', 'Total receivable', recv, `As of today · ${pend.length} bill${pend.length === 1 ? '' : 's'}`, recv ? 'due' : '')}
    </div>

    <section class="card" id="funnel">
      <div class="card-head"><div><h2>Enquiry &amp; conversion funnel</h2><div class="sub">${esc(label)} · works enquired in this period, by where they stand now</div></div>${fn.total ? `<span class="badge ok">${fn.conversion}% converted</span>` : ''}</div>
      ${fn.total ? funnelHTML(fn) : emptyState('No enquiries in this period', 'Estimates and bookings created in the selected range appear here.')}
    </section>

    <section class="card" id="pending">
      <div class="card-head"><div><h2>Pending balances</h2><div class="sub">Every completed work with money still due, soonest promised date first.</div></div>${recv ? `<span class="badge warn">${money(recv)}</span>` : ''}</div>
      ${pend.length ? `<div class="pend-list">${pend.map(pendRow).join('')}</div>` : emptyState('No pending balances', 'Every completed work is paid in full.')}
    </section>

    <section class="card" id="txlog">
      <div class="card-head tx-head"><div><h2>Transaction log</h2><div class="sub" data-log-sum></div></div>
        <div class="tx-exports">
          <button type="button" class="btn btn-sm" data-log-csv>${icon('download', 15)} Export Log CSV</button>
          <button type="button" class="btn btn-sm" data-log-pdf>${icon('receipt', 15)} Export Log PDF</button>
        </div></div>
      <div class="tx-tools">
        <div class="tx-search">${icon('search', 16)}<input type="search" data-log-q value="${esc(log.q)}" placeholder="Search client, work, mode, stage or amount…" aria-label="Search the transaction log" autocomplete="off"></div>
        <div class="tx-period">
          ${seg([['today', 'Today'], ['week', 'This Week'], ['month', 'This Month'], ['custom', 'Custom']], log.range, 'log-range')}
          <div class="range-in"><label class="tx-date"><span>From</span><input type="date" data-log-from aria-label="From date"></label><label class="tx-date"><span>To</span><input type="date" data-log-to aria-label="To date"></label></div>
        </div>
        <div class="tx-quick" role="group" aria-label="Filter by mode and stage">${paymentModes().map(t => `<button type="button" class="fchip" data-log-mode="${esc(t)}">${esc(t)}</button>`).join('')}<span class="tx-sep" aria-hidden="true"></span>${PAY_STAGES.map(t => `<button type="button" class="fchip" data-log-stage="${esc(t)}">${esc(t)}</button>`).join('')}</div>
      </div>
      <div data-log-body></div>
    </section>`;

  const again = () => renderReports(root);
  $$('[data-range]', root).forEach(b => b.onclick = () => { ui.range = b.dataset.range; again(); });
  const fi = $('[data-from]', root), ti = $('[data-to]', root);
  if (fi) { fi.onchange = () => { ui.from = fi.value; again(); }; ti.onchange = () => { ui.to = ti.value; again(); }; }
  $$('[data-pay]', root).forEach(b => b.onclick = () => recordPayment(getWork(b.dataset.pay), again));
  wireLog(root);
  const target = { pending: '#pending', log: '#txlog', funnel: '#funnel' }[jump];
  if (target) setTimeout(() => $(target, root)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
}

// ---------------- transaction log ----------------
function wireLog(root) {
  const q = $('[data-log-q]', root), fi = $('[data-log-from]', root), ti = $('[data-log-to]', root);
  const paint = () => {
    const { rows, from, to } = logRows();
    fi.value = from; ti.value = to;
    $$('[data-log-range]', root).forEach(b => { const on = b.dataset.logRange === log.range; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on); });
    $$('[data-log-mode]', root).forEach(b => { const on = b.dataset.logMode === log.mode; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    $$('[data-log-stage]', root).forEach(b => { const on = b.dataset.logStage === log.stage; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    const what = [log.mode, log.stage, log.q.trim() ? `“${log.q.trim()}”` : ''].filter(Boolean).join(' · ');
    const total = rows.reduce((a, r) => a + r.signed, 0);
    $('[data-log-sum]', root).innerHTML = `${esc(periodText(from, to))} · <b>${rows.length}</b> transaction${rows.length === 1 ? '' : 's'} · <b>${money(total)}</b>${what ? ` · ${esc(what)}` : ''}`;
    $('[data-log-body]', root).innerHTML = rows.length
      ? `<div class="tx-wrap"><table class="table tx-table"><thead><tr><th>Date</th><th>Client</th><th>Work</th><th>Stage</th><th>Mode</th><th class="t-right">Amount</th></tr></thead><tbody>
        ${rows.map(r => `<tr><td class="nowrap">${fmtDate(r.date)}</td><td>${esc(r.client)}</td><td><a href="#/works/edit/${r.workId}">${esc(r.work)}</a>${r.ref ? `<span class="tx-ref">${esc(r.ref)}</span>` : ''}</td>
          <td><span class="pill ${STAGE_CLS[r.stage] || 'st-done'}">${esc(r.stage)}</span></td><td><span class="mode-tag">${esc(r.mode)}</span></td>
          <td class="t-right num"><b>${r.signed < 0 ? '− ' : ''}${money(Math.abs(r.signed))}</b></td></tr>`).join('')}
        </tbody><tfoot><tr><td colspan="5"><b>Total · ${rows.length} transaction${rows.length === 1 ? '' : 's'}</b></td><td class="t-right num"><b>${money(total)}</b></td></tr></tfoot></table></div>`
      : emptyState(what ? 'No transactions match these filters' : 'No payments in this period', what ? 'Clear a filter, try another word, or widen the date range.' : 'Advances, final payments and balance collections appear here.');
    $('[data-log-csv]', root).disabled = $('[data-log-pdf]', root).disabled = !rows.length;
  };
  q.addEventListener('input', () => { log.q = q.value; paint(); });
  $$('[data-log-range]', root).forEach(b => b.onclick = () => { log.range = b.dataset.logRange; if (log.range === 'custom') { [log.from, log.to] = [fi.value, ti.value]; } paint(); });
  const custom = () => { log.range = 'custom'; log.from = fi.value; log.to = ti.value; paint(); };
  fi.onchange = custom; ti.onchange = custom;
  $$('[data-log-mode]', root).forEach(b => b.onclick = () => { log.mode = log.mode === b.dataset.logMode ? '' : b.dataset.logMode; paint(); });
  $$('[data-log-stage]', root).forEach(b => b.onclick = () => { log.stage = log.stage === b.dataset.logStage ? '' : b.dataset.logStage; paint(); });
  $('[data-log-csv]', root).onclick = () => exportCsv();
  $('[data-log-pdf]', root).onclick = () => exportPdf();
  paint();
}
const STAGE_CLS = { Advance: 'st-sched', Final: 'st-done', 'Balance Collection': 'st-bal', Refund: 'st-est' };

function filterSummary(from, to) {
  return [['Period', periodText(from, to)], ['Range', { today: 'Today', week: 'This week', month: 'This month', custom: 'Custom range' }[log.range]],
    ['Payment mode', log.mode || 'All modes'], ['Stage', log.stage || 'All stages'], ['Search', log.q.trim() || 'None']];
}

async function exportCsv() {
  const { rows, from, to } = logRows();
  const cell = v => { const t = String(v ?? ''); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  const lines = [
    ['Date', 'Client', 'Mobile', 'Work', 'Reference', 'Stage', 'Mode', 'Amount (INR)'],
    ...rows.map(r => [r.date, r.client, r.mobile, r.work, r.ref, r.stage, r.mode, r.signed]),
    [],
    ['', '', '', '', '', '', 'Total', rows.reduce((a, r) => a + r.signed, 0)],
    [],
    ['Period', `${from} to ${to}`], ['Payment mode', log.mode || 'All'], ['Stage', log.stage || 'All'], ['Search', log.q.trim() || 'None'],
  ];
  const blob = new Blob(['\ufeff' + lines.map(l => l.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  if (await downloadFile(blob, `Transaction-Log_${from}_to_${to}.csv`)) toast(`CSV exported · ${rows.length} transaction${rows.length === 1 ? '' : 's'}`);
}

async function exportPdf() {
  const { rows, from, to } = logRows();
  const modes = paymentModes(), rest = rows.filter(x => !modes.includes(x.mode));
  const byMode = modes.map(mo => { const r = rows.filter(x => x.mode === mo); return [mo, r.reduce((a, x) => a + x.signed, 0), r.length]; });
  if (rest.length) byMode.push(['Other methods', rest.reduce((a, x) => a + x.signed, 0), rest.length]);
  const m = modal({
    title: 'Transaction log PDF', subtitle: `${esc(periodText(from, to))} · ${rows.length} transaction${rows.length === 1 ? '' : 's'}`, wide: true,
    body: '<div class="pdf-stage" data-stage><div class="pdf-wait"><span class="spinner"></span>Preparing A4 PDF…</div></div>',
    footer: `<button class="btn" data-close>Close</button><button class="btn btn-primary" data-dl disabled>${icon('download', 16)} Download PDF</button>`,
  });
  try {
    const { renderTxReport } = await import('../docs.js');
    const { pages, blob, name } = await renderTxReport({ rows, from, to, filters: filterSummary(from, to), byMode });
    if (!document.body.contains(m.el)) return;
    const stage = $('[data-stage]', m.el);
    stage.innerHTML = '';
    pages.forEach(p => { p.className = 'pdf-page'; stage.appendChild(p); });
    stage.insertAdjacentHTML('beforeend', `<div class="pdf-meta small muted">${esc(name)} · A4 · ${pages.length} page${pages.length > 1 ? 's' : ''} · ${(blob.size / 1024).toFixed(0)} KB</div>`);
    const dl = $('[data-dl]', m.el);
    dl.disabled = false;
    dl.onclick = async () => { if (await downloadFile(blob, name)) toast('PDF exported'); };
  } catch (err) {
    console.error(err);
    const stage = $('[data-stage]', m.el);
    if (stage) stage.innerHTML = `<p class="muted">Could not build the PDF: ${esc(err.message || String(err))}</p>`;
  }
}

function funnelHTML(f) {
  const pct = n => f.total ? Math.round(n / f.total * 100) : 0;
  const row = (cls, ic, label, n, sub = '') => `<div class="fn-row ${cls}">
    <span class="fn-l">${icon(ic, 15)}<span>${label}${sub ? ` <small>${sub}</small>` : ''}</span></span>
    <span class="fn-bar" role="img" aria-label="${pct(n)}%"><i style="width:${pct(n)}%"></i></span>
    <span class="fn-n">${n}<small>${pct(n)}%</small></span></div>`;
  return `<div class="funnel">
    ${row('f-total', 'receipt', 'Total enquiries', f.total, 'estimates created')}
    ${row('f-pend', 'clock', 'Unconverted / pending', f.pending, 'still at Estimate')}
    ${row('f-sched', 'calendar', 'Scheduled', f.scheduled, 'booked, not done yet')}
    ${row('f-cancel', 'ban', 'Cancelled', f.cancelled)}
    ${f.cancelled ? `<div class="fn-sub"><span>${icon('user', 13)} By party (client): <b>${f.cancelledParty}</b></span><span>${icon('building', 13)} By owner (studio): <b>${f.cancelledOwner}</b></span></div>` : ''}
    ${row('f-done', 'check', 'Completed', f.completed)}
  </div>
  <div class="fn-conv"><b>${f.conversion}%</b><span class="small muted">conversion · ${f.completed} of ${f.total} enquir${f.total === 1 ? 'y' : 'ies'} completed</span></div>`;
}

function pendRow(w) {
  const c = getClient(w.clientId), od = isOverdue(w);
  return `<div class="pend-row ${od ? 'is-overdue' : ''}">
    ${avatar(clientName(c), '', 36)}
    <a class="pend-main" href="#/works/edit/${w.id}"><b>${esc(clientName(c))}</b><span>${esc(workTitle(w))} · billed ${fmtDate(billedOn(w))}${w.invoiceNo ? ` · ${esc(w.invoiceNo)}` : ''}</span></a>
    <span class="pend-due"><b>${money(balanceOf(w))}</b><span class="${od ? 'neg' : 'muted'}">${w.balanceDueDate ? `${od ? 'Overdue · ' : 'Promised '}${fmtDate(w.balanceDueDate)}` : 'No date promised'}</span></span>
    <span class="pend-acts">
      ${waNumberOf(c) ? `<a class="btn btn-sm btn-wa" href="${esc(waLink(waNumberOf(c), reminderText(w)))}" target="_blank" rel="noopener" title="Send a WhatsApp reminder">${icon('whatsapp', 15)}<span class="wide-only">Remind</span></a>` : ''}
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
      <div class="field"><label>Payment mode</label><div class="pills" role="radiogroup" aria-label="Payment mode">${paymentModes().map((p, i) => `<label class="pill-radio"><input type="radio" name="mode" value="${esc(p)}" ${i === 0 ? 'checked' : ''}><span>${esc(p)}</span></label>`).join('')}</div></div>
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
