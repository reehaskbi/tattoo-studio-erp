import { state, saveArtist, deleteArtist, getArtist, getClient, clientName, projectTitle, isSale, paidOf, ARTIST_COLOURS } from '../store.js';
import { esc, $, $$, toast, confirmDialog, alertDialog, modal, formData, setFieldError, money, fmtDay, fmtTime, todayISO, addDays, pageHead, avatar, statusPill, emptyState, iconBtn, demoTag } from '../ui.js';
import { icon } from '../icons.js';
import { refreshShell } from '../app.js';

export function artistStats(a, from = '', to = '') {
  const mine = state.works.filter(w => w.artistId === a.id);
  const inRange = w => (!from || (w.startDate || '') >= from) && (!to || (w.startDate || '') <= to);
  const done = mine.filter(w => w.status === 'Completed' && inRange(w));
  const revenue = mine.filter(w => isSale(w) && inRange(w)).reduce((s, w) => s + (+w.serviceCharge || 0), 0);
  const completedRevenue = done.reduce((s, w) => s + (+w.serviceCharge || 0), 0);
  return { mine, done, revenue, completedRevenue, commission: Math.round(completedRevenue * (+a.commission || 0) / 100) };
}

export function renderArtists(root) {
  const t = todayISO(), monthStart = t.slice(0, 8) + '01';
  const monthEnd = t.slice(0, 8) + String(new Date(+t.slice(0, 4), +t.slice(5, 7), 0).getDate()).padStart(2, '0');
  const weekStart = addDays(t, -((new Date().getDay() + 6) % 7)), weekEnd = addDays(weekStart, 6);
  root.innerHTML = `
    ${pageHead('Artists', { sub: 'Profiles, schedules, workload, revenue and commission for every artist in the studio.',
      actions: `<button class="btn btn-accent" data-add>${icon('plus', 16)} Add artist</button>` })}
    ${state.artists.length ? `<div class="artist-grid">${state.artists.map(a => {
      const all = artistStats(a), month = artistStats(a, monthStart, monthEnd);
      const upcoming = all.mine.filter(w => w.status !== 'Cancelled' && w.status !== 'Completed' && w.startDate >= t).sort((x, y) => (x.startDate + (x.startTime || '')).localeCompare(y.startDate + (y.startTime || '')));
      const weekHrs = all.mine.filter(w => w.status !== 'Cancelled' && w.startDate >= weekStart && w.startDate <= weekEnd).reduce((s, w) => s + (+w.duration || 4), 0);
      const cap = +a.weeklyHours || 40, pct = Math.min(100, Math.round(weekHrs / cap * 100));
      return `<section class="card artist-card">
        <div class="artist-head">${avatar(a.name, a.colour, 46)}<div style="min-width:0"><h3>${esc(a.name)}${demoTag(a)}</h3>
          <div class="cell-sub">${esc(a.specialty || 'Tattoo artist')}${a.active === false ? ' · <span class="pill neutral">Inactive</span>' : ''}</div></div>
          ${iconBtn('edit', 'Edit artist', `data-edit="${a.id}"`)}</div>
        <div class="mini-stats">
          <div><b>${all.done.length}</b><span>Completed</span></div>
          <div><b>${money(month.revenue)}</b><span>Revenue this month</span></div>
          <div><b>${money(month.commission)}</b><span>Commission (${esc(a.commission || 0)}%)</span></div>
        </div>
        <div><div class="sub-h"><span>Workload this week</span><span>${weekHrs} / ${cap} hrs</span></div>
          <div class="bar ${pct > 90 ? 'danger' : pct > 70 ? 'warn' : 'sage'}"><i style="width:${pct}%"></i></div></div>
        <div><div class="sub-h"><span>Schedule</span><span>${upcoming.length} upcoming</span></div>
          ${upcoming.length ? `<div class="timeline" style="margin:0">${upcoming.slice(0, 4).map(w => `<a class="tl-item" href="#/works/edit/${w.id}"><span class="tl-time">${fmtDay(w.startDate)}</span>
            <span style="min-width:0"><b>${esc(clientName(getClient(w.clientId)))}</b><span class="cell-sub">${w.startTime ? fmtTime(w.startTime) + ' · ' : ''}${esc(projectTitle(w))}</span></span>${statusPill(w.status)}</a>`).join('')}</div>`
            : '<div class="tl-empty" style="margin:0">Nothing scheduled.</div>'}</div>
        <div class="small muted">${a.phone ? `${icon('phone', 13)} ${esc(a.phone)} · ` : ''}Lifetime ${money(all.revenue)} booked · ${money(all.commission)} commission on completed work</div>
      </section>`;
    }).join('')}</div>`
    : `<section class="card">${emptyState('No artists yet', 'Add the artists who work in your studio to assign appointments and track their revenue and commission.', '<button class="btn btn-sm btn-primary" data-add>Add artist</button>')}</section>`}`;

  const re = () => { renderArtists(root); refreshShell(); };
  $$('[data-add]', root).forEach(b => b.onclick = () => artistDrawer(null, re));
  $$('[data-edit]', root).forEach(b => b.onclick = () => artistDrawer(b.dataset.edit, re));
}

function artistDrawer(id, done) {
  const a = id ? getArtist(id) : { colour: ARTIST_COLOURS[state.artists.length % ARTIST_COLOURS.length], commission: 40, weeklyHours: 40, active: true };
  const m = modal({
    title: id ? 'Edit artist' : 'Add artist', drawer: true,
    body: `<form class="form" id="artistForm" novalidate>
      <div class="field"><label for="a-name">Name <span class="req">*</span></label><input id="a-name" name="name" value="${esc(a.name)}" autocomplete="off"></div>
      <div class="field"><label for="a-spec">Specialty</label><input id="a-spec" name="specialty" value="${esc(a.specialty)}" placeholder="e.g. Fine line, realism, black & grey"></div>
      <div class="field"><label for="a-phone">Phone</label><input id="a-phone" name="phone" type="tel" value="${esc(a.phone)}"></div>
      <div class="grid-2">
        <div class="field"><label for="a-comm">Commission %</label><input id="a-comm" name="commission" type="number" min="0" max="100" value="${esc(a.commission)}"></div>
        <div class="field"><label for="a-hrs">Weekly capacity (hrs)</label><input id="a-hrs" name="weeklyHours" type="number" min="1" max="100" value="${esc(a.weeklyHours || 40)}"></div>
      </div>
      <div class="field"><label>Colour</label><div class="chips">${ARTIST_COLOURS.map(c => `<label class="chip ${c === a.colour ? 'on' : ''}" style="padding:0 8px"><input type="radio" name="colour" value="${c}" ${c === a.colour ? 'checked' : ''} hidden><i class="sw" style="background:${c};width:16px;height:16px"></i></label>`).join('')}</div></div>
      <label class="check"><input type="checkbox" name="active" ${a.active !== false ? 'checked' : ''}> Active (can be booked)</label>
    </form>`,
    footer: `${id ? `<button class="btn btn-danger-ghost" data-delete style="margin-right:auto">${icon('trash', 15)} Delete</button>` : ''}<button class="btn" data-close>Cancel</button><button class="btn btn-primary" type="submit" form="artistForm">${id ? 'Save changes' : 'Add artist'}</button>`,
  });
  const f = $('#artistForm', m.el);
  $$('input[name=colour]', f).forEach(r => r.onchange = () => $$('input[name=colour]', f).forEach(x => x.parentElement.classList.toggle('on', x.checked)));
  f.onsubmit = async e => {
    e.preventDefault();
    const d = formData(f);
    setFieldError(f, 'name', d.name ? '' : 'Name is required.');
    if (!d.name) return;
    await saveArtist({ ...(id ? a : {}), ...d, commission: Math.min(100, Math.max(0, +d.commission || 0)), weeklyHours: Math.max(1, +d.weeklyHours || 40) });
    m.close(); toast(id ? 'Artist updated' : 'Artist added'); done();
  };
  const del = $('[data-delete]', m.el);
  if (del) del.onclick = async () => {
    const n = state.works.filter(w => w.artistId === id).length;
    if (n) { m.close(); return alertDialog('Artist has projects', `${a.name} is assigned to ${n} project(s). Mark them inactive instead, so their revenue history stays intact.`); }
    if (await confirmDialog(`Delete ${a.name}?`, { okText: 'Delete artist' })) { await deleteArtist(id); m.close(); toast('Artist deleted'); done(); }
  };
}
