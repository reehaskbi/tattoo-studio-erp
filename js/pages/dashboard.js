import { state, getClient, clientName, lowStockNeedles, SLOTS, isBookingOnly } from '../store.js';
import { esc, money, fmtDate, parseDate, toISODate, $, $$ } from '../ui.js';
import { drawBarLineChart } from '../chart.js';
import { openQuickBooking } from '../booking.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const ui = {
  view: 'monthly', year: new Date().getFullYear(), month: new Date().getMonth(), cumulative: false,
  calYear: new Date().getFullYear(), calMonth: new Date().getMonth(), bookingsTab: 'calendar', listFilter: 'upcoming',
  selectedDay: null,
};

const revenueWorks = () => state.works.filter(w => w.status !== 'Pending' && w.startDate);
const daysBetween = (a, b) => Math.round((parseDate(b) - parseDate(a)) / 86400000) + 1;
const workDays = w => Math.max(1, Number(w.totalDays) || daysBetween(w.startDate, w.endDate || w.startDate));

export function renderDashboard(root) {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  const today = new Date();
  const todayIso = toISODate(today);
  const thisMonth = todayIso.slice(0, 7);
  const monthRevenue = revenueWorks().filter(w => w.startDate.startsWith(thisMonth)).reduce((s, w) => s + (+w.serviceCharge || 0), 0);
  const totalBalance = state.works.reduce((s, w) => s + Math.max(0, (+w.serviceCharge || 0) - (+w.paidAmount || 0)), 0);
  const upcoming = state.works.filter(w => w.startDate >= todayIso && w.status !== 'Completed').length;
  const target = +state.settings.monthlyTarget || 0;

  const lb = state.settings.lastBackup;
  const backupDays = lb ? Math.floor((Date.now() - new Date(lb)) / 86400000) : null;
  const needBackup = (state.clients.length || state.works.length) && (backupDays === null || backupDays >= 7);
  const low = lowStockNeedles();

  root.innerHTML = `
    <div class="page-head"><h1>Home</h1><div class="actions">
      <a class="btn" href="#/clients/new">+ Client</a>
      <button class="btn" data-quick>+ Quick Booking</button>
      <a class="btn btn-primary" href="#/works/new">+ Add Work</a></div></div>
    ${needBackup ? `<div class="banner">⚠ ${backupDays === null ? 'You have never made a backup.' : `Last backup was ${backupDays} days ago.`}
       Your data is stored only on this device. <a href="#/settings">Back up now</a></div>` : ''}
    ${low.length ? `<div class="banner banner-danger">🧷 Low needle stock (${state.settings.lowStockLevel} or less):
       ${low.map(n => `<b>${esc(n.name)}</b> (${esc(n.stock)})`).join(', ')}. <a href="#/accessories">Update stock</a></div>` : ''}
    <div class="kpis">
      <div class="kpi"><span>Revenue this month</span><b>${money(monthRevenue)}</b><small>${target ? Math.round(monthRevenue / target * 100) + '% of ' + money(target) + ' target' : ''}</small></div>
      <div class="kpi"><span>Balance to collect</span><b>${money(totalBalance)}</b><small><a href="#/reports">see who owes</a></small></div>
      <div class="kpi"><span>Upcoming bookings</span><b>${upcoming}</b><small>from today</small></div>
      <div class="kpi"><span>Clients / Works</span><b>${state.clients.length} / ${state.works.length}</b><small>total</small></div>
    </div>

    <section class="card">
      <div class="card-head"><h2>Sales Revenue vs Target</h2>
        <div class="toolbar">
          <div class="seg" role="group" aria-label="Period">${['yearly', 'monthly', 'weekly', 'daily'].map(v =>
            `<button class="seg-btn ${ui.view === v ? 'active' : ''}" data-view="${v}">${v[0].toUpperCase() + v.slice(1)}</button>`).join('')}</div>
          <select data-year aria-label="Year">${yearOptions()}</select>
          ${ui.view === 'daily' ? `<select data-month aria-label="Month">${MONTHS.map((m, i) => `<option value="${i}" ${i === ui.month ? 'selected' : ''}>${m}</option>`).join('')}</select>` : ''}
          <label class="check"><input type="checkbox" data-cum ${ui.cumulative ? 'checked' : ''}> Cumulative (YTD)</label>
        </div></div>
      <div class="chart-wrap"><canvas id="revChart"></canvas></div>
      <div class="legend"><span><i class="lg-bar"></i>Sales Revenue</span><span><i class="lg-line"></i>Sales Target</span><span class="muted" id="chartTotals"></span></div>
    </section>

    <section class="card">
      <div class="card-head"><h2>Bookings</h2>
        <div class="seg" role="group" aria-label="Bookings view">
          <button class="seg-btn ${ui.bookingsTab === 'calendar' ? 'active' : ''}" data-btab="calendar">Calendar</button>
          <button class="seg-btn ${ui.bookingsTab === 'list' ? 'active' : ''}" data-btab="list">List</button></div></div>
      <div id="bookings"></div>
    </section>`;

  const rerender = () => renderDashboard(root);
  $$('[data-view]', root).forEach(b => b.onclick = () => { ui.view = b.dataset.view; rerender(); });
  $('[data-year]', root).onchange = e => { ui.year = +e.target.value; drawChart(); };
  const ms = $('[data-month]', root); if (ms) ms.onchange = e => { ui.month = +e.target.value; drawChart(); };
  $('[data-cum]', root).onchange = e => { ui.cumulative = e.target.checked; drawChart(); };
  $$('[data-btab]', root).forEach(b => b.onclick = () => { ui.bookingsTab = b.dataset.btab; rerender(); });
  $('[data-quick]', root).onclick = () => openQuickBooking({ date: ui.selectedDay && ui.selectedDay >= todayIso ? ui.selectedDay : todayIso, onSaved: rerender });

  drawChart();
  renderBookings($('#bookings', root), rerender);
  const onResize = () => { if (document.getElementById('revChart')) drawChart(); else window.removeEventListener('resize', onResize); };
  window.addEventListener('resize', onResize);

  // Coming back from "Add client" inside a quick booking
  if (params.get('book')) {
    history.replaceState(null, '', '#/home');
    openQuickBooking({ clientId: params.get('book'), date: todayIso, onSaved: rerender });
  }
}

function yearOptions() {
  const years = new Set([new Date().getFullYear()]);
  state.works.forEach(w => w.startDate && years.add(+w.startDate.slice(0, 4)));
  return [...years].sort((a, b) => b - a).map(y => `<option ${y === ui.year ? 'selected' : ''}>${y}</option>`).join('');
}

function chartData() {
  const target = +state.settings.monthlyTarget || 0;
  const works = revenueWorks();
  let labels = [], bars = [], line = [];
  const add = (iso, amt, keyFn) => { const k = keyFn(iso); if (k >= 0 && k < bars.length) bars[k] += amt; };

  if (ui.view === 'yearly') {
    const start = ui.year - 5;
    labels = Array.from({ length: 6 }, (_, i) => String(start + i));
    bars = labels.map(() => 0); line = labels.map(() => target * 12);
    works.forEach(w => add(w.startDate, +w.serviceCharge || 0, iso => +iso.slice(0, 4) - start));
  } else if (ui.view === 'monthly') {
    labels = MONTHS.slice(); bars = labels.map(() => 0); line = labels.map(() => target);
    works.filter(w => w.startDate.startsWith(ui.year + '-')).forEach(w => add(w.startDate, +w.serviceCharge || 0, iso => +iso.slice(5, 7) - 1));
  } else if (ui.view === 'weekly') {
    const jan1 = new Date(ui.year, 0, 1);
    const weeks = Math.ceil((new Date(ui.year, 11, 31) - jan1) / 86400000 / 7) + 1;
    labels = Array.from({ length: weeks }, (_, i) => 'W' + (i + 1));
    bars = labels.map(() => 0); line = labels.map(() => target * 12 / 52);
    works.filter(w => w.startDate.startsWith(ui.year + '-')).forEach(w =>
      add(w.startDate, +w.serviceCharge || 0, iso => Math.floor((parseDate(iso) - jan1) / 86400000 / 7)));
  } else {
    const dim = new Date(ui.year, ui.month + 1, 0).getDate();
    labels = Array.from({ length: dim }, (_, i) => String(i + 1));
    bars = labels.map(() => 0); line = labels.map(() => target / dim);
    const prefix = `${ui.year}-${String(ui.month + 1).padStart(2, '0')}-`;
    works.filter(w => w.startDate.startsWith(prefix)).forEach(w => add(w.startDate, +w.serviceCharge || 0, iso => +iso.slice(8, 10) - 1));
  }
  if (ui.cumulative) { bars = cumsum(bars); line = cumsum(line); }
  return { labels, bars, line };
}
const cumsum = a => { let s = 0; return a.map(v => (s += v)); };

function drawChart() {
  const canvas = document.getElementById('revChart');
  if (!canvas) return;
  const d = chartData();
  drawBarLineChart(canvas, { ...d, barLabel: 'Revenue', lineLabel: 'Target' });
  const totR = ui.cumulative ? d.bars.at(-1) : d.bars.reduce((a, b) => a + b, 0);
  const totT = ui.cumulative ? d.line.at(-1) : d.line.reduce((a, b) => a + b, 0);
  document.getElementById('chartTotals').textContent = `Total ${money(totR)} of ${money(Math.round(totT))}`;
}

// ---------------- Bookings ----------------
const coversHalf = (w, half) => !w.slot || w.slot === 'full' || w.slot === half;
const halfStatus = list => list.some(w => w.status !== 'Pending') ? 'booked' : list.length ? 'pending' : 'available';

/** Status of each half of a day: first half (am) and second half (pm). */
function dayInfo(iso) {
  const works = state.works.filter(w => w.startDate && w.startDate <= iso && (w.endDate || w.startDate) >= iso);
  const am = halfStatus(works.filter(w => coversHalf(w, 'am')));
  const pm = halfStatus(works.filter(w => coversHalf(w, 'pm')));
  const booked = works.reduce((s, w) => s + (+w.serviceCharge || 0) / workDays(w), 0);
  const freeHalves = (am === 'available') + (pm === 'available');
  const rate = booked + freeHalves / 2 * (+state.settings.dailyRate || 0);
  return { works, am, pm, rate };
}

const fmtCount = n => Number.isInteger(n) ? String(n) : n.toFixed(1);

function renderBookings(host, rerender) {
  if (ui.bookingsTab === 'list') return renderBookingList(host);
  const y = ui.calYear, m = ui.calMonth;
  const first = new Date(y, m, 1), dim = new Date(y, m + 1, 0).getDate();
  const lead = (first.getDay() + 6) % 7; // Monday first
  const todayIso = toISODate(new Date());
  const counts = { available: 0, booked: 0, pending: 0 };
  let cells = '';
  for (let i = 0; i < lead; i++) cells += '<div class="cal-cell empty"></div>';
  for (let d = 1; d <= dim; d++) {
    const iso = toISODate(new Date(y, m, d));
    const info = dayInfo(iso);
    counts[info.am] += 0.5; counts[info.pm] += 0.5;
    const split = info.am !== info.pm;
    const cls = split ? 'split' : `st-${info.am}`;
    const style = split ? ` style="background:linear-gradient(135deg, var(--st-${info.am}) 50%, var(--st-${info.pm}) 50%)"` : '';
    const label = split ? `First half ${info.am}, second half ${info.pm}` : info.am;
    cells += `<button class="cal-cell ${cls} ${iso === todayIso ? 'today' : ''} ${iso === ui.selectedDay ? 'sel' : ''} ${iso < todayIso ? 'past' : ''}"${style} data-day="${iso}" title="${label}" aria-label="${d}: ${label}">
      <b>${d}</b><small>${info.rate ? money(Math.round(info.rate)) : ''}</small></button>`;
  }
  if (!ui.selectedDay) ui.selectedDay = todayIso;
  host.innerHTML = `<div class="cal-layout">
    <div class="cal">
      <div class="cal-nav"><button class="icon-btn" data-cal="-1" aria-label="Previous month">‹</button>
        <strong>${first.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</strong>
        <button class="icon-btn" data-cal="1" aria-label="Next month">›</button>
        <button class="btn btn-sm" data-cal="0">Today</button></div>
      <div class="cal-grid">${['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'].map(d => `<div class="cal-dow">${d}</div>`).join('')}${cells}</div>
      <div class="cal-legend">
        <span><i class="st-available">${fmtCount(counts.available)}</i> Available</span>
        <span><i class="st-booked">${fmtCount(counts.booked)}</i> Booked</span>
        <span><i class="st-pending">${fmtCount(counts.pending)}</i> Pending</span>
        <span class="muted small">Split cell = half day (top-left: first half, bottom-right: second half)</span></div>
    </div>
    <div id="dayDetail"></div></div>`;
  $$('[data-cal]', host).forEach(b => b.onclick = () => {
    const dir = +b.dataset.cal;
    if (!dir) { ui.calYear = new Date().getFullYear(); ui.calMonth = new Date().getMonth(); }
    else { const d = new Date(ui.calYear, ui.calMonth + dir, 1); ui.calYear = d.getFullYear(); ui.calMonth = d.getMonth(); }
    renderBookings(host, rerender);
  });
  $$('[data-day]', host).forEach(b => b.onclick = () => { ui.selectedDay = b.dataset.day; renderBookings(host, rerender); });
  renderDayDetail($('#dayDetail', host), ui.selectedDay, rerender);
}

function renderDayDetail(host, iso, rerender) {
  const info = dayInfo(iso);
  const free = info.am === 'available' && info.pm === 'available' ? 'This day is available.'
    : info.am === 'available' ? 'First half is available.' : info.pm === 'available' ? 'Second half is available.' : '';
  host.innerHTML = `<div class="day-detail"><div class="card-head"><h3>${fmtDate(iso)}</h3>
      <button class="btn btn-sm btn-primary" data-bookday>+ Book this day</button></div>
    ${free ? `<p class="muted small">${free}</p>` : ''}
    ${info.works.length ? bookingTable(info.works) : ''}</div>`;
  $('[data-bookday]', host).onclick = () => openQuickBooking({ date: iso, onSaved: rerender });
}

function bookingTable(works) {
  return `<div class="table-wrap"><table class="table">
    <thead><tr><th>Dates</th><th>Client</th><th>Work</th><th>Status</th><th class="num">Charge</th><th class="num">Balance</th><th></th></tr></thead>
    <tbody>${works.map(w => {
      const c = getClient(w.clientId);
      const bal = (+w.serviceCharge || 0) - (+w.paidAmount || 0);
      return `<tr><td class="nowrap">${fmtDate(w.startDate)}${w.endDate && w.endDate !== w.startDate ? ' – ' + fmtDate(w.endDate) : ''}
          ${w.slot && w.slot !== 'full' ? `<div class="small muted">${SLOTS[w.slot]}</div>` : ''}</td>
        <td><a class="link" href="#/clients/view/${w.clientId}">${esc(clientName(c))}</a><div class="muted small">${esc(c?.location || '')}</div></td>
        <td>${isBookingOnly(w) ? '<span class="muted">Details pending</span>' : esc(w.category || '')}</td>
        <td><span class="pill pill-${(w.status || 'Booked').toLowerCase()}">${esc(w.status || 'Booked')}</span></td>
        <td class="num" data-label="Charge">${money(w.serviceCharge)}</td><td class="num" data-label="Balance">${money(bal)}</td>
        <td><a class="link" href="#/works/edit/${w.id}">Open</a></td></tr>`;
    }).join('')}</tbody></table></div>`;
}

function renderBookingList(host) {
  const todayIso = toISODate(new Date());
  let list = state.works.filter(w => w.startDate);
  if (ui.listFilter === 'upcoming') list = list.filter(w => (w.endDate || w.startDate) >= todayIso);
  if (ui.listFilter === 'pending') list = list.filter(w => w.status === 'Pending');
  list.sort((a, b) => ui.listFilter === 'all' ? b.startDate.localeCompare(a.startDate) : a.startDate.localeCompare(b.startDate));
  host.innerHTML = `
    <div class="seg seg-sm" role="group" aria-label="Filter">${[['upcoming', 'Upcoming'], ['pending', 'Pending'], ['all', 'All']].map(([k, l]) =>
      `<button class="seg-btn ${ui.listFilter === k ? 'active' : ''}" data-lf="${k}">${l}</button>`).join('')}</div>
    ${list.length ? bookingTable(list.slice(0, 200)) : '<p class="muted">No bookings to show.</p>'}`;
  $$('[data-lf]', host).forEach(b => b.onclick = () => { ui.listFilter = b.dataset.lf; renderBookingList(host); });
}
