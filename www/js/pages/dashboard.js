import {
  state, getClient, clientName, artistName, getArtist, projectTitle, isSale, isOpen, calStatus, paidOf, balanceOf, depositDue,
  saveWork, getWork, SLOTS, hasDemo, lowStockItems,
} from '../store.js';
import {
  esc, money, fmtDate, fmtDay, fmtTime, parseDate, toISODate, todayISO, addDays, $, $$, statusPill, avatar, delta, pageHead,
  emptyState, iconBtn, iconLink, confirmDialog, toast, demoTag, seg,
} from '../ui.js';
import { drawBarLineChart } from '../chart.js';
import { openAppointment } from '../booking.js';
import { sendReminder } from '../messages.js';
import { icon } from '../icons.js';
import { refreshShell } from '../app.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const now0 = new Date();
const ui = {
  view: 'monthly', year: now0.getFullYear(), month: now0.getMonth(),
  calYear: now0.getFullYear(), calMonth: now0.getMonth(), bookingsTab: 'calendar', listFilter: 'upcoming', selectedDay: null,
};

const daysBetween = (a, b) => Math.round((parseDate(b) - parseDate(a)) / 86400000) + 1;
const workDays = w => Math.max(1, Number(w.totalDays) || daysBetween(w.startDate, w.endDate || w.startDate));
const sum = (list, f) => list.reduce((s, x) => s + (f(x) || 0), 0);
const monthKey = d => toISODate(d).slice(0, 7);
const onDay = iso => w => w.status !== 'Cancelled' && w.startDate && w.startDate <= iso && (w.endDate || w.startDate) >= iso;
const byWhen = (a, b) => (a.startDate || '').localeCompare(b.startDate || '') || (a.startTime || '99').localeCompare(b.startTime || '99');

export function renderDashboard(root) {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  const t = todayISO(), d0 = new Date();
  const thisM = monthKey(d0), prevM = monthKey(new Date(d0.getFullYear(), d0.getMonth() - 1, 1));
  const sales = state.works.filter(w => isSale(w) && w.startDate);
  const revM = sum(sales.filter(w => w.startDate.startsWith(thisM)), w => +w.serviceCharge);
  const revP = sum(sales.filter(w => w.startDate.startsWith(prevM)), w => +w.serviceCharge);
  const collectedM = sum(sales.filter(w => w.startDate.startsWith(thisM)), paidOf);
  const upcoming = state.works.filter(w => isOpen(w) && w.startDate >= t).sort(byWhen);
  const next7 = upcoming.filter(w => w.startDate <= addDays(t, 6)).length;
  const depPending = upcoming.filter(w => depositDue(w) > paidOf(w));
  const depAmount = sum(depPending, w => depositDue(w) - paidOf(w));
  const since90 = addDays(t, -90);
  const active = new Set(state.works.filter(w => w.status !== 'Cancelled' && w.startDate >= since90).map(w => w.clientId));
  const activePrev = new Set(state.works.filter(w => w.status !== 'Cancelled' && w.startDate >= addDays(t, -180) && w.startDate < since90).map(w => w.clientId));
  const newThisMonth = state.clients.filter(c => (c.createdAt || '').startsWith(thisM)).length;
  const target = +state.settings.monthlyTarget || 0;

  const hour = d0.getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const first = (state.settings.ownerName || '').split(' ')[0];

  root.innerHTML = `
    ${pageHead(`${greet}${first && first !== 'Studio' ? ', ' + first : ''}`, {
      sub: `${d0.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} · here is the studio at a glance.`,
      crumbs: [['Dashboard']],
      actions: `<button class="btn" data-newclient>${icon('user', 16)} Add client</button>
        <a class="btn" href="#/works/new">${icon('brush', 16)} Add work</a>
        <button class="btn btn-accent" data-quick>${icon('plus', 16)} New appointment</button>`,
    })}
    ${hasDemo() ? `<div class="banner banner-demo">${icon('sparkles', 16)}<span><b>Demonstration data.</b> Records marked “Demo” are samples, not real clients or payments.</span><span class="spacer"></span><a href="#/settings?s=data">Manage demo data</a></div>` : ''}
    ${!state.clients.length && !state.works.length ? `<div class="banner">${icon('sparkles', 16)}<span>Your studio is empty. Add your first client, or load sample data to explore INKHOUSE.</span><span class="spacer"></span><a href="#/settings?s=data">Load demo data</a></div>` : ''}

    <div class="kpis">
      ${kpi('Revenue this month', money(revM), 'wallet', 'accent', `${delta(revM, revP, 'vs last month')}`, target ? `${Math.round(revM / target * 100)}% of ${money(target)} target · ${money(collectedM)} collected` : '')}
      ${kpi('Upcoming bookings', upcoming.length, 'calendar', 'info', `<span class="delta">${next7} in 7 days</span>`, `${upcoming.filter(w => w.status === 'Consultation').length} consultations`)}
      ${kpi('Pending deposits', money(depAmount), 'alert', 'warn', `<span class="delta ${depPending.length ? 'down' : 'up'}">${depPending.length} booking${depPending.length === 1 ? '' : 's'}</span>`, `${state.settings.depositPercent}% advance required`)}
      ${kpi('Active clients', active.size, 'users', 'sage', delta(active.size, activePrev.size, 'vs prior 90 days'), `${newThisMonth} new this month · ${state.clients.length} total`)}
    </div>

    <div class="grid-main">
      <div class="stack">
        <section class="card">
          <div class="card-head">
            <div><h2 class="card-title-serif">Sales Revenue vs. Target</h2><div class="sub">Bars: booked revenue by session date, split into collected and outstanding</div></div>
            <div class="toolbar">
              ${seg([['yearly', 'Yearly'], ['monthly', 'Monthly'], ['weekly', 'Weekly'], ['daily', 'Daily']], ui.view, 'view')}
              ${ui.view !== 'yearly' ? `<select data-year aria-label="Year">${yearOptions()}</select>` : ''}
              ${ui.view === 'daily' ? `<select data-month aria-label="Month">${MONTHS.map((m, i) => `<option value="${i}" ${i === ui.month ? 'selected' : ''}>${m}</option>`).join('')}</select>` : ''}
            </div>
          </div>
          <div class="chart-meta" id="chartMeta"></div>
          <div class="chart-wrap"><canvas id="revChart" aria-label="Revenue versus target chart. Use arrow keys to inspect values."></canvas></div>
          <div class="legend"><span><i class="lg-bar"></i>Collected</span><span><i class="lg-bar2"></i>Outstanding</span><span><i class="lg-line"></i>Target</span></div>
        </section>
        <section class="card card-flush">
          <div class="card-head"><h2 class="card-title-serif">Upcoming appointments</h2>
            <a class="btn btn-sm btn-ghost" href="#/works">View all works ${icon('right', 14)}</a></div>
          <div class="mt" id="upcoming"></div>
        </section>
      </div>
      <section class="card" id="activity"></section>
    </div>

    <section class="card mt">
      <div class="card-head"><div><h2 class="card-title-serif">Booking calendar</h2><div class="sub">Daily rates, availability and bookings</div></div>
        ${seg([['calendar', `${icon('calendar', 14)} Calendar`], ['list', `${icon('list', 14)} List`]], ui.bookingsTab, 'btab')}</div>
      <div id="bookings"></div>
    </section>`;

  const rerender = () => { renderDashboard(root); refreshShell(); };
  $$('[data-view]', root).forEach(b => b.onclick = () => { ui.view = b.dataset.view; rerender(); });
  const ys = $('[data-year]', root); if (ys) ys.onchange = e => { ui.year = +e.target.value; drawChart(); };
  const ms = $('[data-month]', root); if (ms) ms.onchange = e => { ui.month = +e.target.value; drawChart(); };
  $$('[data-btab]', root).forEach(b => b.onclick = () => { ui.bookingsTab = b.dataset.btab; rerender(); });
  $('[data-quick]', root).onclick = () => openAppointment({ date: ui.selectedDay && ui.selectedDay >= t ? ui.selectedDay : t, onSaved: rerender });
  $('[data-newclient]', root).onclick = () => import('../clientform.js').then(m => m.openClientDrawer({ onSaved: c => { location.hash = `#/clients/view/${c.id}`; } }));

  drawChart();
  renderUpcoming($('#upcoming', root), upcoming, rerender);
  renderActivity($('#activity', root), rerender);
  renderBookings($('#bookings', root), rerender);
  const onResize = () => { if (document.getElementById('revChart')) drawChart(); else window.removeEventListener('resize', onResize); };
  window.addEventListener('resize', onResize);

  if (params.get('book')) {
    history.replaceState(null, '', '#/home');
    openAppointment({ clientId: params.get('book'), date: t, onSaved: rerender });
  }
}

function kpi(label, value, ic, cls, foot, foot2) {
  return `<div class="kpi"><div class="kpi-top"><span>${label}</span><span class="kpi-ic ${cls}">${icon(ic, 15)}</span></div>
    <div class="kpi-value">${value}</div><div class="kpi-foot">${foot}</div>${foot2 ? `<div class="kpi-foot" style="margin-top:4px">${foot2}</div>` : ''}</div>`;
}

function yearOptions() {
  const years = new Set([new Date().getFullYear()]);
  state.works.forEach(w => w.startDate && years.add(+w.startDate.slice(0, 4)));
  return [...years].sort((a, b) => b - a).map(y => `<option ${y === ui.year ? 'selected' : ''}>${y}</option>`).join('');
}

// ---------------- Chart ----------------
function chartData(view, year, month) {
  const target = +state.settings.monthlyTarget || 0;
  const works = state.works.filter(w => isSale(w) && w.startDate);
  let labels = [], titles = [], keyFn;
  if (view === 'yearly') {
    const start = year - 5;
    labels = Array.from({ length: 6 }, (_, i) => String(start + i)); titles = labels;
    keyFn = iso => +iso.slice(0, 4) - start;
  } else if (view === 'monthly') {
    labels = MONTHS.slice(); titles = MONTHS.map(m => `${m} ${year}`);
    keyFn = iso => iso.startsWith(year + '-') ? +iso.slice(5, 7) - 1 : -1;
  } else if (view === 'weekly') {
    const jan1 = new Date(year, 0, 1);
    const weeks = Math.ceil((new Date(year, 11, 31) - jan1) / 86400000 / 7);
    labels = Array.from({ length: weeks }, (_, i) => 'W' + (i + 1));
    titles = labels.map((l, i) => { const s = new Date(year, 0, 1 + i * 7); return `${l} · ${s.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`; });
    keyFn = iso => iso.startsWith(year + '-') ? Math.min(weeks - 1, Math.floor((parseDate(iso) - jan1) / 86400000 / 7)) : -1;
  } else {
    const dim = new Date(year, month + 1, 0).getDate();
    labels = Array.from({ length: dim }, (_, i) => String(i + 1));
    titles = labels.map(l => `${l} ${MONTHS[month]} ${year}`);
    const prefix = `${year}-${String(month + 1).padStart(2, '0')}-`;
    keyFn = iso => iso.startsWith(prefix) ? +iso.slice(8, 10) - 1 : -1;
  }
  const n = labels.length;
  const collected = Array(n).fill(0), outstanding = Array(n).fill(0);
  for (const w of works) {
    const k = keyFn(w.startDate);
    if (k < 0 || k >= n) continue;
    const charge = +w.serviceCharge || 0, paid = Math.min(charge, Math.max(0, paidOf(w)));
    collected[k] += paid; outstanding[k] += charge - paid;
  }
  const per = view === 'yearly' ? target * 12 : view === 'monthly' ? target : view === 'weekly' ? target * 12 / 52 : target / n;
  return { labels, titles, bars: collected, bars2: outstanding, line: Array(n).fill(per) };
}

function drawChart() {
  const canvas = document.getElementById('revChart');
  if (!canvas) return;
  const d = chartData(ui.view, ui.year, ui.month);
  drawBarLineChart(canvas, { ...d, barLabel: 'Collected', bar2Label: 'Outstanding', lineLabel: 'Target' });
  const col = sum(d.bars, x => x), out = sum(d.bars2, x => x), tgt = sum(d.line, x => x), rev = col + out;
  // comparison with the previous period of the same kind
  let prevRev = 0, prevLabel = '';
  if (ui.view === 'daily') {
    const p = new Date(ui.year, ui.month - 1, 1); const pd = chartData('daily', p.getFullYear(), p.getMonth());
    prevRev = sum(pd.bars, x => x) + sum(pd.bars2, x => x); prevLabel = `vs ${MONTHS[p.getMonth()]}`;
  } else if (ui.view === 'yearly') {
    const pd = chartData('yearly', ui.year - 1, 0);
    prevRev = sum(pd.bars, x => x) + sum(pd.bars2, x => x); prevLabel = 'vs prior 6 years';
  } else {
    const pd = chartData(ui.view, ui.year - 1, ui.month);
    prevRev = sum(pd.bars, x => x) + sum(pd.bars2, x => x); prevLabel = `vs ${ui.year - 1}`;
  }
  const scope = ui.view === 'daily' ? `${MONTHS[ui.month]} ${ui.year}` : ui.view === 'yearly' ? `${ui.year - 5}–${ui.year}` : String(ui.year);
  document.getElementById('chartMeta').innerHTML = `
    <div><div class="lbl">Revenue · ${scope}</div><div class="big">${money(rev)}</div></div>
    <div><div class="lbl"><i class="lg-bar"></i>Collected</div><div class="big">${money(col)}</div></div>
    <div><div class="lbl"><i class="lg-bar2"></i>Outstanding</div><div class="big ${out ? 'due' : ''}">${money(out)}</div></div>
    <div><div class="lbl"><i class="lg-line"></i>Target</div><div class="big">${money(Math.round(tgt))}</div></div>
    <div><div class="lbl">Period comparison</div><div style="padding-top:4px">${delta(rev, prevRev, prevLabel)}</div></div>`;
}

// ---------------- Upcoming appointments ----------------
function renderUpcoming(host, list, rerender) {
  if (!list.length) { host.innerHTML = emptyState('No upcoming appointments', 'Book a session or consultation to fill the calendar.', '<button class="btn btn-sm" data-quick2>New appointment</button>'); $('[data-quick2]', host).onclick = () => openAppointment({ onSaved: rerender }); return; }
  host.innerHTML = `<div class="table-wrap"><table class="table stack">
    <thead><tr><th>Client</th><th>Date & time</th><th>Artist</th><th>Status</th><th class="num">Est. price</th><th class="opts"><span class="sr-only">Actions</span></th></tr></thead>
    <tbody>${list.slice(0, 7).map(w => {
      const c = getClient(w.clientId), a = getArtist(w.artistId);
      return `<tr>
        <td><div class="cell-main">${avatar(clientName(c), '', 30)}<div><a class="link" href="#/clients/view/${w.clientId}">${esc(clientName(c))}</a>${demoTag(w)}<div class="cell-sub">${esc(projectTitle(w))}</div></div></div></td>
        <td class="nowrap" data-label="When">${fmtDay(w.startDate)}<div class="cell-sub">${w.startTime ? fmtTime(w.startTime) : 'Time not set'}${w.duration ? ` · ${w.duration} hr` : ''}</div></td>
        <td data-label="Artist">${a ? `<span class="cell-main">${avatar(a.name, a.colour, 22)}<span>${esc(a.name)}</span></span>` : '<span class="muted">Unassigned</span>'}</td>
        <td>${statusPill(w.status)}${depositDue(w) > paidOf(w) ? '<div class="cell-sub due">Deposit pending</div>' : ''}</td>
        <td class="num" data-label="Est. price">${money(w.serviceCharge)}</td>
        <td class="opts">${iconBtn('edit', 'Edit or reschedule', `data-resched="${w.id}"`)}${iconBtn('message', 'Send WhatsApp reminder', `data-remind="${w.id}"`)}${iconBtn('ban', 'Cancel appointment', `data-cancel="${w.id}"`, 'danger')}</td></tr>`;
    }).join('')}</tbody></table></div>
    ${list.length > 7 ? `<div class="pager"><span class="small muted">Showing 7 of ${list.length} upcoming</span><a class="link-btn small" href="#/works">See all</a></div>` : ''}`;
  wireApptActions(host, rerender);
}

export function wireApptActions(host, rerender) {
  $$('[data-resched]', host).forEach(b => b.onclick = () => openAppointment({ id: b.dataset.resched, onSaved: rerender }));
  $$('[data-remind]', host).forEach(b => b.onclick = () => sendReminder(getWork(b.dataset.remind)));
  $$('[data-cancel]', host).forEach(b => b.onclick = async () => {
    const w = getWork(b.dataset.cancel);
    const paid = paidOf(w);
    if (await confirmDialog(`Cancel the appointment for ${clientName(getClient(w.clientId))} on ${fmtDate(w.startDate)}?${paid ? ` ${money(paid)} has been paid; record a refund in the work if you return it.` : ''}`, { okText: 'Cancel appointment', title: 'Cancel appointment' })) {
      await saveWork({ ...w, status: 'Cancelled' }); toast('Appointment cancelled'); rerender();
    }
  });
}

// ---------------- Studio activity ----------------
function renderActivity(host, rerender) {
  const t = todayISO();
  const today = state.works.filter(onDay(t)).sort(byWhen);
  const consults = state.works.filter(w => w.status === 'Consultation' && w.startDate >= t).sort(byWhen);
  const pays = state.works.flatMap(w => (w.payments || []).filter(p => p.date === t && p.type !== 'refund').map(p => ({ ...p, w })));
  const weekStart = addDays(t, -((new Date().getDay() + 6) % 7));
  const weekEnd = addDays(weekStart, 6);
  const artists = state.artists.filter(a => a.active !== false);

  host.innerHTML = `
    <div class="card-head"><h2 class="card-title-serif">Studio activity</h2><span class="sub">${new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}</span></div>
    <div class="act-stat">
      <div><b>${today.length}</b><span>Today</span></div>
      <div><b>${consults.length}</b><span>Consultations</span></div>
      <div><b>${money(sum(pays, p => +p.amount))}</b><span>Collected today</span></div>
    </div>
    <div class="sub-h">Today's appointments <button class="link-btn small" data-booktoday>${icon('plus', 13)} Book</button></div>
    ${today.length ? `<div class="timeline">${today.map(w => `<a class="tl-item" href="#/works/edit/${w.id}">
        <span class="tl-time">${w.startTime ? fmtTime(w.startTime) : 'All day'}</span>
        <span style="min-width:0"><b>${esc(clientName(getClient(w.clientId)))}</b><span class="cell-sub">${esc(projectTitle(w))} · ${esc(artistName(w.artistId))}</span></span>
        ${statusPill(w.status)}</a>`).join('')}</div>` : '<div class="tl-empty">No appointments today. The chair is free.</div>'}
    <div class="sub-h">Next consultations</div>
    ${consults.length ? `<div class="timeline">${consults.slice(0, 3).map(w => `<a class="tl-item" href="#/works/edit/${w.id}">
        <span class="tl-time">${fmtDay(w.startDate)}</span><span style="min-width:0"><b>${esc(clientName(getClient(w.clientId)))}</b><span class="cell-sub">${w.startTime ? fmtTime(w.startTime) : ''} ${esc(w.projectName || '')}</span></span><span></span></a>`).join('')}</div>`
      : '<div class="tl-empty">No consultations booked.</div>'}
    <div class="sub-h">Payments collected today</div>
    ${pays.length ? `<div class="timeline">${pays.slice(0, 4).map(p => `<div class="tl-item"><span class="tl-time">${esc(p.mode)}</span>
        <span style="min-width:0"><b>${esc(clientName(getClient(p.w.clientId)))}</b><span class="cell-sub">${p.type === 'deposit' ? 'Advance deposit' : p.type === 'final' ? 'Final payment' : 'Part payment'}${p.ref ? ' · ' + esc(p.ref) : ''}</span></span><b class="num">${money(p.amount)}</b></div>`).join('')}</div>`
      : '<div class="tl-empty">No payments recorded today.</div>'}
    <div class="sub-h">Artist availability & workload <a href="#/artists">Manage</a></div>
    ${artists.length ? artists.map(a => {
      const mine = today.filter(w => w.artistId === a.id);
      const hrs = sum(mine, w => +w.duration || (w.slot && w.slot !== 'full' ? 4 : 8));
      const st = !mine.length ? ['free', 'Available'] : hrs >= 6 ? ['busy', 'Booked'] : ['part', 'Partly booked'];
      const weekHrs = sum(state.works.filter(w => w.artistId === a.id && w.status !== 'Cancelled' && w.startDate >= weekStart && w.startDate <= weekEnd), w => +w.duration || 4);
      const cap = +a.weeklyHours || 40, pct = Math.min(100, Math.round(weekHrs / cap * 100));
      return `<div class="artist-row">${avatar(a.name, a.colour, 30)}
        <div style="min-width:0"><b>${esc(a.name)}</b><div class="bar ${pct > 90 ? 'danger' : pct > 70 ? 'warn' : 'sage'}" title="${weekHrs} of ${cap} hrs this week"><i style="width:${pct}%"></i></div>
          <span class="cell-sub">${weekHrs} / ${cap} hrs this week</span></div>
        <span class="avail ${st[0]}">${st[1]}</span></div>`;
    }).join('') : `<div class="tl-empty">No artists yet. <a class="link" href="#/artists">Add your artists</a> to track availability.</div>`}`;
  $('[data-booktoday]', host).onclick = () => openAppointment({ date: t, onSaved: rerender });
}

// ---------------- Bookings calendar / list ----------------
const coversHalf = (w, half) => !w.slot || w.slot === 'full' || w.slot === half;
const halfStatus = list => list.some(w => calStatus(w) === 'booked') ? 'booked' : list.length ? 'pending' : 'available';

function dayInfo(iso) {
  const works = state.works.filter(onDay(iso)).sort(byWhen);
  const am = halfStatus(works.filter(w => coversHalf(w, 'am')));
  const pm = halfStatus(works.filter(w => coversHalf(w, 'pm')));
  const booked = sum(works, w => (+w.serviceCharge || 0) / workDays(w));
  const freeHalves = (am === 'available') + (pm === 'available');
  return { works, am, pm, rate: booked + freeHalves / 2 * (+state.settings.dailyRate || 0) };
}
const fmtCount = n => Number.isInteger(n) ? String(n) : n.toFixed(1);

function renderBookings(host, rerender) {
  if (ui.bookingsTab === 'list') return renderBookingList(host, rerender);
  const y = ui.calYear, m = ui.calMonth;
  const first = new Date(y, m, 1), dim = new Date(y, m + 1, 0).getDate();
  const lead = (first.getDay() + 6) % 7;
  const t = todayISO();
  const counts = { available: 0, booked: 0, pending: 0 };
  let cells = '';
  for (let i = 0; i < lead; i++) cells += '<div class="cal-cell empty" aria-hidden="true"></div>';
  for (let d = 1; d <= dim; d++) {
    const iso = toISODate(new Date(y, m, d));
    const info = dayInfo(iso);
    counts[info.am] += 0.5; counts[info.pm] += 0.5;
    const split = info.am !== info.pm;
    const style = split ? ` style="background:linear-gradient(135deg, var(--st-${info.am}) 50%, var(--st-${info.pm}) 50%)"` : '';
    const label = split ? `First half ${info.am}, second half ${info.pm}` : info.am;
    cells += `<button type="button" class="cal-cell ${split ? 'split' : 'st-' + info.am} ${iso === t ? 'today' : ''} ${iso === ui.selectedDay ? 'sel' : ''} ${iso < t ? 'past' : ''}"${style} data-day="${iso}" title="${label}" aria-label="${fmtDate(iso)}: ${label}, ${info.works.length} booking(s)">
      <b>${d}</b>${info.works.length ? `<span class="dots">${info.works.slice(0, 3).map(() => '<i></i>').join('')}</span>` : ''}<small>${info.rate ? money(Math.round(info.rate)) : ''}</small></button>`;
  }
  if (!ui.selectedDay) ui.selectedDay = t;
  host.innerHTML = `<div class="cal-layout">
    <div>
      <div class="cal-nav">${iconBtn('left', 'Previous month', 'data-cal="-1"', 'bordered')}${iconBtn('right', 'Next month', 'data-cal="1"', 'bordered')}
        <strong>${first.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</strong>
        <button class="btn btn-sm" data-cal="0">Today</button></div>
      <div class="cal-grid">${['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'].map(d => `<div class="cal-dow">${d}</div>`).join('')}${cells}</div>
      <div class="cal-legend">
        <span><i class="st-available">${fmtCount(counts.available)}</i> Available</span>
        <span><i class="st-booked">${fmtCount(counts.booked)}</i> Booked</span>
        <span><i class="st-pending">${fmtCount(counts.pending)}</i> Pending</span>
        <span><span class="split-key"></span> Half day split</span>
      </div>
    </div>
    <div id="dayDetail"></div></div>`;
  $$('[data-cal]', host).forEach(b => b.onclick = () => {
    const dir = +b.dataset.cal;
    if (!dir) { ui.calYear = new Date().getFullYear(); ui.calMonth = new Date().getMonth(); ui.selectedDay = t; }
    else { const d = new Date(ui.calYear, ui.calMonth + dir, 1); ui.calYear = d.getFullYear(); ui.calMonth = d.getMonth(); }
    renderBookings(host, rerender);
  });
  $$('[data-day]', host).forEach(b => b.onclick = () => { ui.selectedDay = b.dataset.day; renderBookings(host, rerender); $(`[data-day="${ui.selectedDay}"]`, host)?.focus(); });
  renderDayDetail($('#dayDetail', host), ui.selectedDay, rerender);
}

function renderDayDetail(host, iso, rerender) {
  const info = dayInfo(iso);
  const free = info.am === 'available' && info.pm === 'available' ? 'The whole day is available.'
    : info.am === 'available' ? 'First half is available.' : info.pm === 'available' ? 'Second half is available.' : 'Fully booked.';
  host.innerHTML = `<div class="day-detail">
    <div class="card-head" style="margin-bottom:4px"><div><h3>${parseDate(iso).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
      <div class="small muted">${free} Day rate ${money(Math.round(info.rate))}</div></div>
      ${iso >= todayISO() ? `<button class="btn btn-sm btn-primary" data-bookday>${icon('plus', 14)} Book</button>` : ''}</div>
    ${info.works.length ? `<div class="day-list">${info.works.map(w => {
      const c = getClient(w.clientId);
      return `<div class="day-item">${avatar(clientName(c), '', 32)}
        <div style="min-width:0"><a class="link" href="#/works/edit/${w.id}">${esc(clientName(c))}</a>${demoTag(w)}
          <div class="cell-sub">${w.startTime ? fmtTime(w.startTime) : SLOTS[w.slot || 'full']} · ${esc(artistName(w.artistId))} · ${esc(projectTitle(w))}</div>
          <div class="cell-sub">${money(w.serviceCharge)}${balanceOf(w) ? ` · <span class="due">${money(balanceOf(w))} due</span>` : ''}</div></div>
        ${statusPill(w.status)}</div>`;
    }).join('')}</div>` : emptyState('Nothing booked', 'Use Book to reserve this day for a client.')}</div>`;
  const b = $('[data-bookday]', host);
  if (b) b.onclick = () => openAppointment({ date: iso, onSaved: rerender });
}

function renderBookingList(host, rerender) {
  const t = todayISO();
  let list = state.works.filter(w => w.startDate && w.status !== 'Cancelled');
  if (ui.listFilter === 'upcoming') list = list.filter(w => (w.endDate || w.startDate) >= t);
  if (ui.listFilter === 'pending') list = list.filter(w => calStatus(w) === 'pending');
  if (ui.listFilter === 'past') list = list.filter(w => (w.endDate || w.startDate) < t);
  list.sort(ui.listFilter === 'past' ? (a, b) => byWhen(b, a) : byWhen);
  host.innerHTML = `
    <div class="toolbar" style="margin-bottom:14px">${seg([['upcoming', 'Upcoming'], ['pending', 'Pending'], ['past', 'Past'], ['all', 'All']], ui.listFilter, 'lf')}
      <span class="small muted">${list.length} booking${list.length === 1 ? '' : 's'}</span></div>
    ${list.length ? `<div class="table-wrap"><table class="table stack">
      <thead><tr><th>Client</th><th>Date</th><th>Time</th><th>Artist</th><th>Status</th><th class="num">Day rate</th><th class="opts"></th></tr></thead>
      <tbody>${list.slice(0, 100).map(w => {
        const c = getClient(w.clientId);
        return `<tr><td><div class="cell-main">${avatar(clientName(c), '', 28)}<div><a class="link" href="#/clients/view/${w.clientId}">${esc(clientName(c))}</a>${demoTag(w)}<div class="cell-sub">${esc(projectTitle(w))}</div></div></div></td>
          <td class="nowrap" data-label="Date">${fmtDate(w.startDate)}${w.endDate && w.endDate !== w.startDate ? ` – ${fmtDate(w.endDate)}` : ''}</td>
          <td class="nowrap" data-label="Time">${w.startTime ? fmtTime(w.startTime) : SLOTS[w.slot || 'full']}</td>
          <td data-label="Artist">${esc(artistName(w.artistId))}</td>
          <td>${statusPill(w.status)}</td>
          <td class="num" data-label="Day rate">${money(Math.round((+w.serviceCharge || 0) / workDays(w)))}</td>
          <td class="opts">${iconLink('edit', 'Open work', `#/works/edit/${w.id}`)}</td></tr>`;
      }).join('')}</tbody></table></div>` : emptyState('No bookings to show')}`;
  $$('[data-lf]', host).forEach(b => b.onclick = () => { ui.listFilter = b.dataset.lf; renderBookingList(host, rerender); });
}

