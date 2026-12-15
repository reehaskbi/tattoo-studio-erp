// Home: quick actions, four essential KPIs, revenue vs target chart, bookings calendar / list.
import {
  state, getClient, clientName, ledger, collectedBetween, billedBetween, receivable, pendingWorks, isOverdue, expensesBetween, monthRange,
  dayInfo, upcomingBookings, workTitle, workEnd, workDays, slotEnd, amountOf, fmtHours, todayISO, isoOf,
} from '../store.js';
import { $, $$, esc, money, shortMoney, fmtDay, fmtTime, avatar, seg, pageHead, modal, statusPill, emptyState } from '../ui.js';
import { icon } from '../icons.js';
import { drawBarLineChart } from '../chart.js';
import { openClientForm } from '../clientform.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const now0 = new Date();
const ui = { view: 'monthly', year: now0.getFullYear(), month: now0.getMonth(), book: 'calendar', calY: now0.getFullYear(), calM: now0.getMonth() };

export function renderDashboard(root) {
  const s = state.settings, d0 = new Date();
  const [mFrom, mTo] = monthRange(d0.getFullYear(), d0.getMonth());
  const rev = collectedBetween(mFrom, mTo), billed = billedBetween(mFrom, mTo);
  const exp = expensesBetween(mFrom, mTo), net = rev - exp;
  const pct = billed ? Math.round(rev / billed * 100) : 0;
  const recv = receivable(), pend = pendingWorks(), overdue = pend.filter(isOverdue).length;
  const up = upcomingBookings(7);
  const hr = d0.getHours(), greet = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';

  root.innerHTML = `
    ${pageHead('Home', {
      sub: `${greet}, ${esc(s.ownerName)} · ${d0.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}`,
      actions: `<button class="btn" data-add-client>${icon('plus', 16)} Add Client</button><a class="btn btn-primary" href="#/works/new">${icon('plus', 16)} Add Work</a>`,
    })}
    <div class="kpis kpis-4">
      <section class="kpi">
        <div class="kpi-top"><span class="kpi-ic">${icon('wallet', 18)}</span><span class="kpi-label">Billed &amp; collected · ${d0.toLocaleDateString('en-IN', { month: 'short' })}</span></div>
        <div class="kpi-pair"><div><span>Billed</span><b>${money(billed)}</b></div><div><span>Collected</span><b>${money(rev)}</b></div></div>
        <div class="meter" role="img" aria-label="${pct}% of billed amount collected"><i style="width:${Math.min(100, pct)}%"></i></div>
        <div class="kpi-sub">${rev > billed ? 'Collected includes booking advances' : billed ? `<b>${pct}%</b> of this month’s bills collected` : 'No bills yet this month'}</div>
      </section>
      <a class="kpi kpi-link" href="#/reports?view=pending">
        <div class="kpi-top"><span class="kpi-ic warn">${icon('receipt', 18)}</span><span class="kpi-label">Receivable balance</span>${icon('right', 16)}</div>
        <div class="kpi-value ${recv ? 'warn-t' : ''}">${money(recv)}</div>
        <div class="kpi-sub">${pend.length ? `${pend.length} pending bill${pend.length > 1 ? 's' : ''}${overdue ? ` · <b class="neg">${overdue} overdue</b>` : ''}` : 'Nothing pending'}</div>
      </a>
      <section class="kpi">
        <div class="kpi-top"><span class="kpi-ic">${icon('calendar', 18)}</span><span class="kpi-label">Upcoming bookings · 7 days</span></div>
        <div class="kpi-value">${up.length}</div>
        <div class="kpi-sub">${up.length ? `Next: <b>${esc(clientName(getClient(up[0].clientId)))}</b> · ${fmtDay(up[0].startDate)}${up[0].startTime ? ` ${fmtTime(up[0].startTime)}` : ''}` : 'No sessions scheduled'}</div>
      </section>
      <section class="kpi">
        <div class="kpi-top"><span class="kpi-ic">${icon('trend', 18)}</span><span class="kpi-label">Net profit (after expenses)</span></div>
        <div class="kpi-value ${net < 0 ? 'neg' : ''}">${money(net)}</div>
        <div class="kpi-sub">${money(rev)} collected − <a href="#/expenses">${money(exp)} expenses</a></div>
      </section>
    </div>

    <section class="card">
      <div class="card-head wrap">
        <div><h2>Sales revenue vs. target</h2><div class="sub" data-chart-sum></div></div>
        <div class="chart-ctrls">
          ${seg([['yearly', 'Yearly'], ['monthly', 'Monthly'], ['weekly', 'Weekly'], ['daily', 'Daily']], ui.view, 'view')}
          <select data-year aria-label="Year">${yearOptions()}</select>
          ${ui.view === 'daily' ? `<select data-month aria-label="Month">${MONTHS.map((m, i) => `<option value="${i}" ${i === ui.month ? 'selected' : ''}>${m}</option>`).join('')}</select>` : ''}
        </div>
      </div>
      <div class="legend"><span><i class="lg-bar"></i>Collected revenue</span><span><i class="lg-line"></i>Sales target</span></div>
      <div class="chart-box"><canvas data-chart aria-label="Collected revenue compared with the sales target"></canvas></div>
    </section>

    <section class="card">
      <div class="card-head wrap">
        <div><h2>Bookings overview</h2><div class="sub">Tap a day to see or add work.</div></div>
        ${seg([['calendar', `${icon('calendar', 15)} Calendar`], ['list', `${icon('list', 15)} List`]], ui.book, 'book')}
      </div>
      <div data-bookings></div>
    </section>`;

  $('[data-add-client]', root).onclick = () => openClientForm({ onSaved: () => renderDashboard(root) });
  $$('[data-view]', root).forEach(b => b.onclick = () => { ui.view = b.dataset.view; renderDashboard(root); });
  $('[data-year]', root).onchange = e => { ui.year = +e.target.value; drawChart(root); };
  const ms = $('[data-month]', root); if (ms) ms.onchange = e => { ui.month = +e.target.value; drawChart(root); };
  $$('button[data-book]', root).forEach(b => b.onclick = () => { ui.book = b.dataset.book; renderDashboard(root); });
  drawChart(root);
  renderBookings(root);
  window.onresize = () => { if ($('[data-chart]')) drawChart(document.getElementById('view')); };
}

// ---------------- Chart ----------------
function yearOptions() {
  const years = new Set([now0.getFullYear(), ui.year]);
  ledger().forEach(p => p.date && years.add(+p.date.slice(0, 4)));
  return [...years].sort((a, b) => b - a).map(y => `<option ${y === ui.year ? 'selected' : ''}>${y}</option>`).join('');
}

function chartData(view, year, month) {
  let labels, titles, keyFn;
  if (view === 'yearly') {
    const years = Array.from({ length: 5 }, (_, i) => year - 4 + i);
    labels = years.map(String); titles = labels;
    keyFn = iso => years.indexOf(+iso.slice(0, 4));
  } else if (view === 'monthly') {
    labels = MONTHS.slice(); titles = MONTHS.map(m => `${m} ${year}`);
    keyFn = iso => iso.startsWith(year + '-') ? +iso.slice(5, 7) - 1 : -1;
  } else if (view === 'weekly') {
    const jan1 = Date.UTC(year, 0, 1);
    const weeks = Math.ceil((Date.UTC(year, 11, 31) - jan1) / 86400000 / 7);
    labels = Array.from({ length: weeks }, (_, i) => `W${i + 1}`);
    titles = labels.map((l, i) => `${l} · from ${new Date(year, 0, 1 + i * 7).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`);
    keyFn = iso => { if (!iso.startsWith(year + '-')) return -1; const [y, m, d] = iso.split('-').map(Number); return Math.min(weeks - 1, Math.floor((Date.UTC(y, m - 1, d) - jan1) / 86400000 / 7)); };
  } else {
    const dim = new Date(year, month + 1, 0).getDate();
    labels = Array.from({ length: dim }, (_, i) => String(i + 1));
    titles = labels.map(l => `${l} ${MONTHS[month]} ${year}`);
    const prefix = `${year}-${String(month + 1).padStart(2, '0')}-`;
    keyFn = iso => iso.startsWith(prefix) ? +iso.slice(8, 10) - 1 : -1;
  }
  const n = labels.length, bars = new Array(n).fill(0);
  for (const p of ledger()) { const k = p.date ? keyFn(p.date) : -1; if (k >= 0 && k < n) bars[k] += p.signed; }
  const t = +state.settings.monthlyTarget || 0;
  const per = view === 'yearly' ? t * 12 : view === 'monthly' ? t : view === 'weekly' ? t * 12 / 52 : t / n;
  return { labels, titles, bars, line: new Array(n).fill(Math.round(per)) };
}

function drawChart(root) {
  const c = $('[data-chart]', root);
  if (!c) return;
  const d = chartData(ui.view, ui.year, ui.month);
  const got = d.bars.reduce((a, b) => a + b, 0), want = d.line.reduce((a, b) => a + b, 0);
  const scope = ui.view === 'daily' ? `${MONTHS[ui.month]} ${ui.year}` : ui.view === 'yearly' ? `${ui.year - 4}–${ui.year}` : String(ui.year);
  $('[data-chart-sum]', root).innerHTML = `<b>${money(got)}</b> collected in ${scope} · ${want ? Math.round(got / want * 100) : 0}% of ${money(want)} target`;
  drawBarLineChart(c, { labels: d.labels, titles: d.titles, bars: d.bars, line: d.line, barLabel: 'Collected', lineLabel: 'Target' });
}

// ---------------- Bookings ----------------
function renderBookings(root) {
  const host = $('[data-bookings]', root);
  if (ui.book === 'list') return renderList(host);
  const first = new Date(ui.calY, ui.calM, 1), dim = new Date(ui.calY, ui.calM + 1, 0).getDate();
  const lead = (first.getDay() + 6) % 7; // Monday first
  const t = todayISO(), rate = +state.settings.dailyRate || 0;
  let cells = '';
  for (let i = 0; i < lead; i++) cells += '<div class="cal-cell blank"></div>';
  for (let d = 1; d <= dim; d++) {
    const iso = isoOf(new Date(ui.calY, ui.calM, d)), info = dayInfo(iso), past = iso < t;
    const { cls, label } = cellState(info, past);
    const amt = info.works.length ? info.value : past ? 0 : rate;
    cells += `<button type="button" class="cal-cell ${cls} ${iso === t ? 'today' : ''} ${past ? 'past' : ''}" data-day="${iso}" aria-label="${d} ${MONTHS[ui.calM]}: ${label}${info.works.length ? `, ${info.works.length} work${info.works.length > 1 ? 's' : ''}` : ''}">
      <span class="cal-d">${d}</span>${info.works.length > 1 ? `<span class="cal-n">${info.works.length}</span>` : ''}
      ${amt ? `<span class="cal-rate">${shortMoney(amt)}</span>` : ''}</button>`;
  }
  host.innerHTML = `
    <div class="cal-nav">
      <button class="icon-btn" data-cal="-1" aria-label="Previous month">${icon('left')}</button>
      <strong>${first.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</strong>
      <button class="icon-btn" data-cal="1" aria-label="Next month">${icon('right')}</button>
    </div>
    <div class="cal-grid cal-head">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(x => `<span>${x}</span>`).join('')}</div>
    <div class="cal-grid">${cells}</div>
    <div class="cal-legend">
      <span><i class="lg free"></i>Available</span><span><i class="lg booked"></i>Booked</span>
      <span><i class="lg pending"></i>Pending / Estimate</span><span><i class="lg split"></i>Partly booked</span>
    </div>`;
  $$('[data-cal]', host).forEach(b => b.onclick = () => {
    const d = new Date(ui.calY, ui.calM + +b.dataset.cal, 1); ui.calY = d.getFullYear(); ui.calM = d.getMonth(); renderBookings(root);
  });
  $$('[data-day]', host).forEach(b => b.onclick = () => openDay(b.dataset.day));
}

/** Colour of a day: green free, red booked, orange pending, diagonal split when the day is shared. */
function cellState(info, past) {
  const { booked, pending, free } = info;
  if (!booked && !pending) return { cls: past ? 'c-none' : 'c-free', label: past ? 'past' : 'available' };
  const main = booked ? 'booked' : 'pending';
  if (booked && pending) return { cls: 'c-split-bp', label: 'booked and pending' };
  if (free > 0.01) return { cls: `c-split-${main === 'booked' ? 'bf' : 'pf'}`, label: `partly ${main}, ${fmtHours(free)} free` };
  return { cls: `c-${main}`, label: main };
}

const slot = w => w.startTime ? `${fmtTime(w.startTime)} – ${fmtTime(slotEnd(w))}` : 'Time TBC';

function workRow(w) {
  const c = getClient(w.clientId);
  return `<a class="book-row" href="#/works/edit/${w.id}">
    ${avatar(clientName(c), '', 36)}
    <span class="book-main"><b>${esc(clientName(c))}</b><span>${esc(workTitle(w))}${c?.location ? ` · ${esc(c.location)}` : ''}</span></span>
    <span class="book-when"><b>${fmtDay(w.startDate)}${workDays(w) > 1 ? ` <em>+${workDays(w) - 1}d</em>` : ''}</b><span>${slot(w)}</span></span>
    <span class="book-dur">${icon('clock', 14)} ${fmtHours(w.estHours) || '—'}</span>
    <span class="book-rate">${money(amountOf(w))}</span>
  </a>`;
}

function renderList(host) {
  const t = todayISO();
  const list = state.works.filter(w => w.status === 'scheduled' && w.startDate && workEnd(w) >= t)
    .sort((a, b) => (a.startDate + (a.startTime || '')).localeCompare(b.startDate + (b.startTime || '')));
  host.innerHTML = list.length
    ? `<div class="book-list">${list.slice(0, 20).map(workRow).join('')}</div>${list.length > 20 ? `<p class="small muted center">Showing the next 20 of ${list.length}. <a href="#/works?status=scheduled">See all</a></p>` : ''}`
    : emptyState('No upcoming bookings', 'Scheduled works appear here.', `<a class="btn btn-primary btn-sm" href="#/works/new">${icon('plus', 15)} Add Work</a>`);
}

function openDay(iso) {
  const info = dayInfo(iso), past = iso < todayISO();
  const title = new Date(iso + 'T00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const m = modal({
    title,
    subtitle: info.works.length ? `${fmtHours(info.booked) || '0 hrs'} booked · ${fmtHours(info.pending) || '0 hrs'} pending · ${fmtHours(info.free) || 'no time'} free`
      : past ? 'Nothing was booked' : `Free · day rate ${money(state.settings.dailyRate)}`,
    body: info.works.length
      ? `<div class="book-list">${info.works.map(w => workRow(w).replace('</a>', `<span class="book-st">${statusPill(w.status)}</span></a>`)).join('')}</div>`
      : `<p class="muted">No works on this day.</p>`,
    footer: `<button class="btn" data-close>Close</button><a class="btn btn-primary" href="#/works/new?date=${iso}" data-add>${icon('plus', 16)} Add Work on this day</a>`,
  });
  $$('a', m.el).forEach(a => a.addEventListener('click', () => m.close()));
}
