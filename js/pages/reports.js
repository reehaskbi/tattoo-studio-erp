import {
  state, getClient, clientName, artistName, getItem, projectTitle, isSale, paidOf, balanceOf, CATEGORIES, PAYMENT_MODES, SLOTS, INVENTORY_CATEGORIES,
} from '../store.js';
import { esc, $, $$, money, fmtDate, toISODate, todayISO, parseDate, downloadFile, toast, pageHead, emptyState, seg, demoTag, avatar } from '../ui.js';
import { buildXlsx } from '../xlsx.js';
import { artistStats } from './artists.js';
import { icon } from '../icons.js';

const ui = { preset: 'thisMonth', from: '', to: '' };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function presetRange(p) {
  const t = new Date(), y = t.getFullYear(), m = t.getMonth();
  const r = (a, b) => [toISODate(a), toISODate(b)];
  switch (p) {
    case 'today': return r(t, t);
    case 'thisMonth': return r(new Date(y, m, 1), new Date(y, m + 1, 0));
    case 'lastMonth': return r(new Date(y, m - 1, 1), new Date(y, m, 0));
    case 'thisYear': return r(new Date(y, 0, 1), new Date(y, 11, 31));
    case 'lastYear': return r(new Date(y - 1, 0, 1), new Date(y - 1, 11, 31));
    default: return ['', ''];
  }
}
const inRange = iso => !!iso && (!ui.from || iso >= ui.from) && (!ui.to || iso <= ui.to);
const sum = (l, f) => l.reduce((s, x) => s + (+f(x) || 0), 0);

function bars(rows, fmt = money) {
  const max = Math.max(1, ...rows.map(r => r.value));
  return rows.length ? rows.map(r => `<div class="rep-bar-row"><span class="lbl" title="${esc(r.label)}">${r.html || esc(r.label)}</span>
    <div class="bar ${r.cls || ''}"><i style="width:${Math.round(r.value / max * 100)}%"></i></div><span class="num">${fmt(r.value)}</span></div>`).join('')
    : '<p class="muted small" style="margin:0">Nothing in this period.</p>';
}

export function renderReports(root) {
  if (ui.preset !== 'custom') [ui.from, ui.to] = presetRange(ui.preset);
  const works = state.works.filter(w => inRange(w.startDate));
  const sales = works.filter(isSale);
  const revenue = sum(sales, w => w.serviceCharge);
  const pays = state.works.flatMap(w => (w.payments || []).map(p => ({ ...p, w }))).filter(p => inRange(p.date));
  const collected = sum(pays, p => (p.type === 'refund' ? -1 : 1) * p.amount);
  const refunds = sum(pays.filter(p => p.type === 'refund'), p => p.amount);
  const outstandingAll = sum(state.works, balanceOf);
  const completed = sales.filter(w => w.status === 'Completed');
  const avg = completed.length ? Math.round(sum(completed, w => w.serviceCharge) / completed.length) : 0;

  // daily / monthly / yearly revenue series
  const span = ui.from && ui.to ? Math.round((parseDate(ui.to) - parseDate(ui.from)) / 86400000) + 1 : 9999;
  const byKey = (keyFn, labelFn) => {
    const m = new Map();
    for (const w of sales) { const k = keyFn(w.startDate); m.set(k, (m.get(k) || 0) + (+w.serviceCharge || 0)); }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([k, v]) => ({ label: labelFn(k), value: v }));
  };
  const daily = byKey(iso => iso, iso => fmtDate(iso).slice(0, 6));
  const monthly = byKey(iso => iso.slice(0, 7), k => `${MONTHS[+k.slice(5) - 1]} ${k.slice(0, 4)}`);
  const yearly = byKey(iso => iso.slice(0, 4), k => k);
  const series = span <= 45 ? ['Daily revenue', daily] : span <= 800 ? ['Monthly revenue', monthly] : ['Yearly revenue', yearly];

  // per artist
  const artistRows = [...state.artists.map(a => ({ a, ...artistStats(a, ui.from, ui.to) })),
    ...(sales.some(w => !w.artistId) ? [{ a: { name: 'Unassigned', id: '' }, revenue: sum(sales.filter(w => !w.artistId), w => w.serviceCharge), done: completed.filter(w => !w.artistId), commission: 0 }] : [])]
    .filter(r => r.revenue || r.done.length);

  // booking conversion: projects created in the period
  const created = state.works.filter(w => inRange((w.createdAt || '').slice(0, 10)));
  const reachedBooking = created.filter(w => ['Scheduled', 'In Progress', 'Completed'].includes(w.status)).length;
  const cancelled = created.filter(w => w.status === 'Cancelled').length;
  const consultsDone = state.works.filter(w => inRange(w.startDate) && w.status !== 'Cancelled').length;
  const convRate = created.length ? Math.round(reachedBooking / created.length * 100) : 0;

  // retention
  const clientsInPeriod = new Set(sales.map(w => w.clientId));
  const returning = [...clientsInPeriod].filter(cid => state.works.some(w => w.clientId === cid && isSale(w) && w.startDate < (ui.from || '0000'))).length;
  const repeatAll = state.clients.filter(c => state.works.filter(w => w.clientId === c.id && isSale(w)).length > 1).length;

  // inventory expenditure
  const buys = state.stockTx.filter(t => (t.type === 'purchase' || t.type === 'opening') && inRange(t.date));
  const spend = INVENTORY_CATEGORIES.map(c => ({ label: c, value: sum(buys.filter(t => getItem(t.itemId)?.category === c), t => (+t.qty || 0) * (+t.unitPrice || 0)) })).filter(r => r.value);
  const spendTotal = sum(spend, r => r.value);
  const used = new Map();
  state.stockTx.filter(t => t.type === 'used' && inRange(t.date)).forEach(t => used.set(t.itemId, (used.get(t.itemId) || 0) - t.qty));

  const cats = [...CATEGORIES, ''].map(c => ({ label: c || 'Not set', value: sum(sales.filter(w => (w.category || '') === c), w => w.serviceCharge) })).filter(r => r.value);
  const modes = PAYMENT_MODES.map(p => ({ label: p, value: sum(pays.filter(x => x.mode === p && x.type !== 'refund'), x => x.amount) })).filter(r => r.value);
  const due = dueByClient();

  root.innerHTML = `
    ${pageHead('Reports', { sub: 'Revenue, artists, conversion, retention, inventory and outstanding payments.', actions: `<button class="btn btn-primary" data-export>${icon('download', 16)} Export to Excel</button>` })}
    <section class="card" style="margin-bottom:16px">
      <div class="toolbar">
        ${seg([['today', 'Today'], ['thisMonth', 'This month'], ['lastMonth', 'Last month'], ['thisYear', 'This year'], ['lastYear', 'Last year'], ['all', 'All time'], ['custom', 'Custom']], ui.preset, 'preset')}
        <span class="grow"></span>
        <label class="small muted" style="display:flex;gap:6px;align-items:center">From <input type="date" data-from value="${ui.from}" style="width:auto"></label>
        <label class="small muted" style="display:flex;gap:6px;align-items:center">To <input type="date" data-to value="${ui.to}" style="width:auto"></label>
      </div>
      <p class="small muted" style="margin:10px 0 0">${ui.from || ui.to ? `${ui.from ? fmtDate(ui.from) : 'Start'} – ${ui.to ? fmtDate(ui.to) : 'today'}` : 'All time'} · ${works.length} project(s) with sessions in this period${state.works.some(w => w.demo) ? ' · includes demonstration records' : ''}</p>
    </section>
    <div class="kpis">
      ${kpi('Revenue (booked)', money(revenue), 'wallet', 'accent', `${sales.length} sessions · excludes consultations`)}
      ${kpi('Collected', money(collected), 'check', 'sage', `${pays.length} payments${refunds ? ` · ${money(refunds)} refunded` : ''}`)}
      ${kpi('Outstanding payments', money(outstandingAll), 'alert', outstandingAll ? 'warn' : 'sage', `${due.length} client${due.length === 1 ? '' : 's'} · all time`)}
      ${kpi('Average project value', money(avg), 'receipt', 'info', `${completed.length} completed projects`)}
    </div>
    <div class="grid-halves">
      <section class="card"><div class="card-head"><h2>${series[0]}</h2><span class="sub">${money(revenue)} total</span></div>${bars(series[1].slice(-24))}</section>
      <section class="card"><div class="card-head"><h2>Revenue per artist</h2><span class="sub">Commission on completed work</span></div>
        ${artistRows.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>Artist</th><th class="num">Done</th><th class="num">Revenue</th><th class="num">Commission</th></tr></thead>
          <tbody>${artistRows.map(r => `<tr><td><span class="cell-main">${avatar(r.a.name, r.a.colour, 24)}${esc(r.a.name)}</span></td><td class="num">${r.done.length}</td><td class="num">${money(r.revenue)}</td><td class="num">${money(r.commission)}</td></tr>`).join('')}</tbody></table></div>`
          : '<p class="muted small" style="margin:0">No artist revenue in this period.</p>'}</section>
      <section class="card"><div class="card-head"><h2>Booking conversion</h2><span class="sub">Projects created in this period</span></div>
        <div class="mini-stats" style="margin-bottom:14px"><div><b>${created.length}</b><span>Enquiries / projects</span></div><div><b>${reachedBooking}</b><span>Booked or done</span></div><div><b>${cancelled}</b><span>Cancelled</span></div></div>
        <div class="sub-h"><span>Conversion rate</span><span>${convRate}%</span></div><div class="bar sage"><i style="width:${convRate}%"></i></div>
        <p class="small muted" style="margin:10px 0 0">${consultsDone} session(s) held in the period. Consultation and design-pending projects count as not yet converted.</p></section>
      <section class="card"><div class="card-head"><h2>Client retention</h2></div>
        <div class="mini-stats" style="margin-bottom:14px"><div><b>${clientsInPeriod.size}</b><span>Clients served</span></div><div><b>${returning}</b><span>Came back</span></div><div><b>${state.clients.length ? Math.round(repeatAll / state.clients.length * 100) : 0}%</b><span>Repeat (all time)</span></div></div>
        <div class="sub-h"><span>Returning share this period</span><span>${clientsInPeriod.size ? Math.round(returning / clientsInPeriod.size * 100) : 0}%</span></div>
        <div class="bar"><i style="width:${clientsInPeriod.size ? Math.round(returning / clientsInPeriod.size * 100) : 0}%"></i></div></section>
      <section class="card"><div class="card-head"><h2>Sales by category</h2></div>${bars(cats)}</section>
      <section class="card"><div class="card-head"><h2>Payments by method</h2></div>${bars(modes, v => money(v))}</section>
      <section class="card"><div class="card-head"><h2>Inventory expenditure</h2><span class="sub">${money(spendTotal)} on purchases</span></div>${bars(spend)}
        ${used.size ? `<div class="sub-h" style="margin-top:16px"><span>Most used items</span></div>${bars([...used.entries()].map(([id, q]) => ({ label: getItem(id)?.name || 'Deleted item', value: q })).sort((a, b) => b.value - a.value).slice(0, 6), v => v + ' used')}` : ''}</section>
      <section class="card card-flush"><div class="card-head"><h2>Outstanding payments</h2><span class="sub">All time, by client</span></div>
        <div class="mt">${due.length ? `<div class="table-wrap"><table class="table stack"><thead><tr><th>Client</th><th class="num">Projects</th><th>Last session</th><th class="num">Due</th></tr></thead>
          <tbody>${due.slice(0, 12).map(r => { const c = getClient(r.clientId); return `<tr><td><a class="link" href="#/clients/view/${r.clientId}?tab=payments">${esc(clientName(c))}</a>${demoTag(c)}<div class="cell-sub">${esc(c?.mobile || '')}</div></td>
            <td class="num" data-label="Projects">${r.works}</td><td data-label="Last">${fmtDate(r.last)}</td><td class="num due" data-label="Due">${money(r.due)}</td></tr>`; }).join('')}</tbody></table></div>`
          : emptyState('Nothing outstanding', 'Every project is paid up.')}</div></section>
    </div>`;

  $$('[data-preset]', root).forEach(b => b.onclick = () => { ui.preset = b.dataset.preset; renderReports(root); });
  const onDate = () => { ui.preset = 'custom'; ui.from = $('[data-from]', root).value; ui.to = $('[data-to]', root).value; renderReports(root); };
  $('[data-from]', root).onchange = onDate; $('[data-to]', root).onchange = onDate;
  $('[data-export]', root).onclick = () => exportExcel(works, due, pays);
}

function kpi(label, value, ic, cls, foot) {
  return `<div class="kpi"><div class="kpi-top"><span>${label}</span><span class="kpi-ic ${cls}">${icon(ic, 15)}</span></div>
    <div class="kpi-value">${value}</div><div class="kpi-foot">${foot}</div></div>`;
}

function dueByClient() {
  const m = new Map();
  for (const w of state.works) {
    const b = balanceOf(w);
    if (b <= 0) continue;
    const e = m.get(w.clientId) || { clientId: w.clientId, works: 0, due: 0, last: '' };
    e.works++; e.due += b; if ((w.startDate || '') > e.last) e.last = w.startDate;
    m.set(w.clientId, e);
  }
  return [...m.values()].sort((a, b) => b.due - a.due);
}

async function exportExcel(works, due, pays) {
  const name = id => getItem(id)?.name;
  const sheets = [
    { name: 'Works', rows: [['Receipt No', 'Project', 'Client', 'Mobile', 'Location', 'Artist', 'Status', 'Category', 'Placement', 'Size', 'Start Date', 'Time', 'End Date', 'Day Slot', 'Duration (hrs)', 'Equipment', 'Colours', 'Price', 'Paid', 'Balance', 'Demo', 'Note'],
      ...[...works].sort((a, b) => (a.startDate || '').localeCompare(b.startDate || '')).map(w => { const c = getClient(w.clientId); return [
        w.receiptNo || '', projectTitle(w), clientName(c), c?.mobile || '', c?.location || '', artistName(w.artistId), w.status, w.category || '', w.placement || '', w.size || '',
        w.startDate || '', w.startTime || '', w.endDate || '', SLOTS[w.slot || 'full'], +w.duration || '',
        Object.entries(w.itemQty || {}).map(([id, q]) => name(id) ? `${name(id)}${q > 1 ? ' x' + q : ''}` : null).filter(Boolean).join(', '),
        (w.colours || []).map(name).filter(Boolean).join(', '), +w.serviceCharge || 0, paidOf(w), balanceOf(w), w.demo ? 'Yes' : '', w.note || '']; })] },
    { name: 'Payments', rows: [['Date', 'Client', 'Project', 'Type', 'Method', 'Reference', 'Amount', 'Demo'],
      ...pays.sort((a, b) => (a.date || '').localeCompare(b.date || '')).map(p => [p.date, clientName(getClient(p.w.clientId)), projectTitle(p.w), p.type, p.mode, p.ref || '', (p.type === 'refund' ? -1 : 1) * (+p.amount || 0), p.w.demo ? 'Yes' : ''])] },
    { name: 'Outstanding', rows: [['Client', 'Mobile', 'Location', 'Projects with balance', 'Last session', 'Amount due'],
      ...due.map(r => { const c = getClient(r.clientId); return [clientName(c), c?.mobile || '', c?.location || '', r.works, r.last, r.due]; })] },
    { name: 'Clients', rows: [['First Name', 'Last Name', 'Nick Name', 'Mobile', 'Email', 'Location', 'Age', 'Projects', 'Added on', 'Demo'],
      ...state.clients.map(c => [c.firstName || '', c.lastName || '', c.nickName || '', c.mobile || '', c.email || '', c.location || '', c.age ? +c.age : '',
        state.works.filter(w => w.clientId === c.id).length, (c.createdAt || '').slice(0, 10), c.demo ? 'Yes' : ''])] },
    { name: 'Inventory', rows: [['Item', 'Category', 'Quantity', 'Min stock', 'Unit price', 'Value', 'Supplier', 'Last purchase'],
      ...state.inventory.map(i => [i.name, i.category, +i.quantity || 0, +i.minStock || 0, +i.unitPrice || 0, (+i.quantity || 0) * (+i.unitPrice || 0), i.supplier || '', i.purchaseDate || ''])] },
    { name: 'Stock movements', rows: [['Date', 'Item', 'Type', 'Quantity', 'Balance', 'Unit price', 'Supplier', 'Note'],
      ...state.stockTx.filter(t => inRange(t.date)).map(t => [t.date, name(t.itemId) || '', t.type, t.qty, t.balance ?? '', +t.unitPrice || '', t.supplier || '', t.note || ''])] },
    { name: 'Artists', rows: [['Artist', 'Specialty', 'Commission %', 'Completed (period)', 'Revenue (period)', 'Commission (period)'],
      ...state.artists.map(a => { const s = artistStats(a, ui.from, ui.to); return [a.name, a.specialty || '', +a.commission || 0, s.done.length, s.revenue, s.commission]; })] },
  ];
  const label = ui.from || ui.to ? `${ui.from || 'start'}_to_${ui.to || todayISO()}` : 'all';
  if (await downloadFile(buildXlsx(sheets), `inkhouse-report-${label}.xlsx`)) toast('Excel file ready');
}
