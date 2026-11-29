import { state, getClient, clientName, needleQty, CATEGORIES, PAYMENT_MODES, SLOTS } from '../store.js';
import { esc, $, $$, money, fmtDate, toISODate, downloadFile, toast } from '../ui.js';
import { buildXlsx } from '../xlsx.js';

const ui = { preset: 'thisMonth', from: '', to: '' };

function presetRange(p) {
  const t = new Date(), y = t.getFullYear(), m = t.getMonth();
  const r = (a, b) => [toISODate(a), toISODate(b)];
  switch (p) {
    case 'thisMonth': return r(new Date(y, m, 1), new Date(y, m + 1, 0));
    case 'lastMonth': return r(new Date(y, m - 1, 1), new Date(y, m, 0));
    case 'thisYear': return r(new Date(y, 0, 1), new Date(y, 11, 31));
    case 'lastYear': return r(new Date(y - 1, 0, 1), new Date(y - 1, 11, 31));
    default: return ['', ''];
  }
}

const bal = w => (+w.serviceCharge || 0) - (+w.paidAmount || 0);

function inRange(w) {
  if (!w.startDate) return false;
  if (ui.from && w.startDate < ui.from) return false;
  if (ui.to && w.startDate > ui.to) return false;
  return true;
}

function balanceDue() {
  const byClient = new Map();
  for (const w of state.works) {
    const b = bal(w);
    if (b <= 0) continue;
    const e = byClient.get(w.clientId) || { clientId: w.clientId, works: 0, due: 0, last: '' };
    e.works++; e.due += b; if ((w.startDate || '') > e.last) e.last = w.startDate;
    byClient.set(w.clientId, e);
  }
  return [...byClient.values()].sort((a, b) => b.due - a.due);
}

export function renderReports(root) {
  if (ui.preset !== 'custom') [ui.from, ui.to] = presetRange(ui.preset);
  const works = state.works.filter(inRange);
  const sales = works.filter(w => w.status !== 'Pending');
  const revenue = sales.reduce((s, w) => s + (+w.serviceCharge || 0), 0);
  const collected = works.reduce((s, w) => s + (+w.paidAmount || 0), 0);
  const balance = works.reduce((s, w) => s + Math.max(0, bal(w)), 0);

  const cats = [...CATEGORIES, ''].map(c => {
    const l = sales.filter(w => (w.category || '') === c);
    return { name: c || 'Not set (bookings)', count: l.length, total: l.reduce((s, w) => s + (+w.serviceCharge || 0), 0) };
  }).filter(r => r.count);
  const modes = [...PAYMENT_MODES, ''].map(p => {
    const l = works.filter(w => (w.paymentMode || '') === p && (+w.paidAmount || 0) > 0);
    return { name: p || 'Not set', count: l.length, total: l.reduce((s, w) => s + (+w.paidAmount || 0), 0) };
  }).filter(r => r.count);
  const usage = new Map();
  works.filter(w => w.status === 'Completed').forEach(w => Object.entries(needleQty(w)).forEach(([id, q]) => usage.set(id, (usage.get(id) || 0) + q)));
  const needleRows = [...usage.entries()].map(([id, q]) => ({ n: state.needles.find(x => x.id === id), q })).filter(r => r.n).sort((a, b) => b.q - a.q);
  const due = balanceDue();

  const table = (head, rows) => rows.length ? `<div class="table-wrap"><table class="table"><thead><tr>${head}</tr></thead><tbody>${rows.join('')}</tbody></table></div>` : '<p class="empty">Nothing in this period.</p>';

  root.innerHTML = `
    <div class="page-head"><h1>Reports</h1><div class="actions"><button class="btn btn-primary" data-export>⬇ Export to Excel</button></div></div>
    <section class="card">
      <div class="toolbar">
        <div class="seg" role="group" aria-label="Period">${[['thisMonth', 'This month'], ['lastMonth', 'Last month'], ['thisYear', 'This year'], ['lastYear', 'Last year'], ['all', 'All time'], ['custom', 'Custom']].map(([k, l]) =>
          `<button class="seg-btn ${ui.preset === k ? 'active' : ''}" data-preset="${k}">${l}</button>`).join('')}</div>
        <label class="small">From <input type="date" data-from value="${ui.from}"></label>
        <label class="small">To <input type="date" data-to value="${ui.to}"></label>
      </div>
      <p class="small muted">${ui.from || ui.to ? `Works starting ${ui.from ? 'from ' + fmtDate(ui.from) : ''} ${ui.to ? 'to ' + fmtDate(ui.to) : ''}` : 'All works'} · ${works.length} work(s)</p>
    </section>
    <div class="kpis">
      <div class="kpi"><span>Sales (excl. pending)</span><b>${money(revenue)}</b><small>${sales.length} works</small></div>
      <div class="kpi"><span>Collected</span><b>${money(collected)}</b><small></small></div>
      <div class="kpi"><span>Balance in period</span><b>${money(balance)}</b><small></small></div>
      <div class="kpi"><span>Average per work</span><b>${money(sales.length ? Math.round(revenue / sales.length) : 0)}</b><small></small></div>
    </div>
    <div class="grid-reports">
      <section class="card"><h2>Sales by category</h2>${table('<th>Category</th><th class="num">Works</th><th class="num">Sales</th>',
        cats.map(r => `<tr><td>${esc(r.name)}</td><td class="num" data-label="Works">${r.count}</td><td class="num" data-label="Sales">${money(r.total)}</td></tr>`))}</section>
      <section class="card"><h2>Payments by mode</h2>${table('<th>Mode</th><th class="num">Works</th><th class="num">Received</th>',
        modes.map(r => `<tr><td>${esc(r.name)}</td><td class="num" data-label="Works">${r.count}</td><td class="num" data-label="Received">${money(r.total)}</td></tr>`))}</section>
      <section class="card"><h2>Needles used</h2>${table('<th>Needle</th><th class="num">Used</th><th class="num">In stock</th>',
        needleRows.map(r => `<tr><td>${esc(r.n.name)}</td><td class="num" data-label="Used">${r.q}</td><td class="num" data-label="In stock">${esc(r.n.stock)}</td></tr>`))}</section>
    </div>
    <section class="card"><h2>Balance due by client <span class="muted small">(all time)</span></h2>
      ${due.length ? table('<th>Client</th><th>Mobile</th><th class="num">Works</th><th>Last work</th><th class="num">Due</th>',
        due.map(r => { const c = getClient(r.clientId); return `<tr><td><a class="link" href="#/clients/view/${r.clientId}">${esc(clientName(c))}</a></td>
          <td>${esc(c?.mobile || '')}</td><td class="num" data-label="Works">${r.works}</td><td data-label="Last">${fmtDate(r.last)}</td><td class="num due" data-label="Due">${money(r.due)}</td></tr>`; }))
        : '<p class="empty">Nobody owes anything. 🎉</p>'}
    </section>`;

  $$('[data-preset]', root).forEach(b => b.onclick = () => { ui.preset = b.dataset.preset; renderReports(root); });
  const onDate = () => { ui.preset = 'custom'; ui.from = $('[data-from]', root).value; ui.to = $('[data-to]', root).value; renderReports(root); };
  $('[data-from]', root).onchange = onDate; $('[data-to]', root).onchange = onDate;
  $('[data-export]', root).onclick = () => exportExcel(works, due);
}

async function exportExcel(works, due) {
  const nameOf = (list, ids) => (ids || []).map(id => list.find(x => x.id === id)?.name).filter(Boolean).join(', ');
  const sheets = [
    { name: 'Works', rows: [['Receipt No', 'Start Date', 'End Date', 'Day Slot', 'Total Days', 'Total Time', 'Client', 'Mobile', 'Location', 'Category', 'Status', 'Description', 'Needles', 'Colours', 'Service Charge', 'Paid', 'Balance', 'Payment Mode', 'Note'],
      ...[...works].sort((a, b) => a.startDate.localeCompare(b.startDate)).map(w => { const c = getClient(w.clientId); return [
        w.receiptNo || '', w.startDate, w.endDate || '', SLOTS[w.slot || 'full'], w.totalDays === '' ? '' : +w.totalDays || '', w.totalTime || '',
        clientName(c), c?.mobile || '', c?.location || '', w.category || '', w.status || '', w.description || '',
        Object.entries(needleQty(w)).map(([id, q]) => { const n = state.needles.find(x => x.id === id); return n ? n.name + (q > 1 ? ' x' + q : '') : null; }).filter(Boolean).join(', '),
        nameOf(state.colours, w.colours), +w.serviceCharge || 0, +w.paidAmount || 0, bal(w), w.paymentMode || '', w.note || '']; })] },
    { name: 'Balance Due', rows: [['Client', 'Mobile', 'Location', 'Works with balance', 'Last work', 'Amount due'],
      ...due.map(r => { const c = getClient(r.clientId); return [clientName(c), c?.mobile || '', c?.location || '', r.works, r.last, r.due]; })] },
    { name: 'Clients', rows: [['First Name', 'Last Name', 'Nick Name', 'Mobile', 'Location', 'Age', 'Works', 'Added on'],
      ...state.clients.map(c => [c.firstName || '', c.lastName || '', c.nickName || '', c.mobile || '', c.location || '', c.age ? +c.age : '',
        state.works.filter(w => w.clientId === c.id).length, (c.createdAt || '').slice(0, 10)])] },
    { name: 'Needles', rows: [['Needle', 'Gauge', 'Count', 'Configuration', 'Stock'], ...state.needles.map(n => [n.name, n.gauge, n.count, n.config, +n.stock || 0])] },
    { name: 'Colours', rows: [['Colour', 'Hex'], ...state.colours.map(c => [c.name, c.hex])] },
  ];
  const label = ui.from || ui.to ? `${ui.from || 'start'}_to_${ui.to || 'today'}` : 'all';
  if (await downloadFile(buildXlsx(sheets), `tattoo-studio-report-${label}.xlsx`)) toast('Excel file ready');
}
