// Appointment drawer: book a session or consultation with client, artist, date, time and deposit.
// Saved as a Work (project) so the client, project and payments stay connected.
import { state, saveWork, getWork, SLOTS, PAYMENT_MODES, depositDue, paidOf } from './store.js';
import { modal, $, $$, esc, formData, setFieldError, toast, parseDate, todayISO, money } from './ui.js';
import { clientPickerHTML, wireClientPicker } from './clientpicker.js';
import { sendConfirmation } from './messages.js';
import { uid } from './db.js';

export function openAppointment({ date = '', clientId = '', id = null, onSaved, consultation = false } = {}) {
  const w = id ? getWork(id) : null;
  const v = w ? { ...w } : {
    clientId, startDate: date || todayISO(), startTime: '11:00', duration: consultation ? 1 : 3, slot: consultation ? 'am' : 'full',
    status: consultation ? 'Consultation' : 'Scheduled', artistId: state.artists.find(a => a.active !== false)?.id || '',
  };
  const artists = state.artists.filter(a => a.active !== false || a.id === v.artistId);
  const m = modal({
    title: w ? 'Reschedule appointment' : 'New appointment',
    subtitle: 'Book a tattoo session or a consultation. Tattoo details can be completed later in Works.',
    drawer: true,
    body: `<form class="form" id="appt" novalidate>
      ${clientPickerHTML(v.clientId)}
      <div class="field"><label>Type</label>
        <div class="seg seg-full" role="radiogroup">${[['Consultation', 'Consultation'], ['Design Pending', 'Design pending'], ['Scheduled', 'Tattoo session']].map(([k, l]) =>
          `<label class="seg-btn ${v.status === k ? 'active' : ''}"><input type="radio" name="status" value="${k}" ${v.status === k ? 'checked' : ''}>${l}</label>`).join('')}</div></div>
      <div class="field"><label for="ap-artist">Artist</label><select id="ap-artist" name="artistId"><option value="">Unassigned</option>
        ${artists.map(a => `<option value="${a.id}" ${a.id === v.artistId ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></div>
      <div class="grid-3">
        <div class="field"><label for="ap-date">Date <span class="req">*</span></label><input id="ap-date" type="date" name="startDate" value="${esc(v.startDate)}"></div>
        <div class="field"><label for="ap-time">Time</label><input id="ap-time" type="time" name="startTime" value="${esc(v.startTime)}"></div>
        <div class="field"><label for="ap-dur">Duration (hrs)</label><input id="ap-dur" type="number" min="0.5" step="0.5" name="duration" value="${esc(v.duration)}"></div>
      </div>
      <div class="grid-2">
        <div class="field"><label for="ap-end">Until (multi-day)</label><input id="ap-end" type="date" name="endDate" value="${esc(v.endDate || v.startDate)}"></div>
        <div class="field"><label for="ap-slot">Day slot</label><select id="ap-slot" name="slot">${Object.entries(SLOTS).map(([k, l]) => `<option value="${k}" ${(v.slot || 'full') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      </div>
      <div class="field"><label for="ap-proj">Project / idea</label><input id="ap-proj" name="projectName" value="${esc(v.projectName)}" placeholder="e.g. Forearm botanical sleeve"></div>
      <div class="field" data-conflict hidden></div>
      ${w ? '' : `<div class="grid-2">
        <div class="field"><label for="ap-est">Estimated price</label><input id="ap-est" type="number" min="0" inputmode="decimal" name="serviceCharge" value="${esc(v.serviceCharge)}"></div>
        <div class="field"><label for="ap-dep">Advance deposit received</label><input id="ap-dep" type="number" min="0" inputmode="decimal" name="deposit">
          <div class="small muted" data-dephint></div></div>
      </div>
      <div class="grid-2">
        <div class="field"><label for="ap-mode">Deposit method</label><select id="ap-mode" name="mode">${PAYMENT_MODES.map(p => `<option>${p}</option>`).join('')}</select></div>
        <div class="field"><label for="ap-ref">UPI / transaction ref</label><input id="ap-ref" name="ref" autocomplete="off" placeholder="Optional"></div>
      </div>`}
      <div class="field"><label for="ap-note">Note</label><textarea id="ap-note" name="note" rows="2" placeholder="Placement, size, reference ideas…">${esc(v.note)}</textarea></div>
      <label class="check"><input type="checkbox" name="confirm" ${w ? '' : 'checked'}> Send confirmation on WhatsApp after saving</label>
    </form>`,
    footer: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" type="submit" form="appt">${w ? 'Save changes' : 'Book appointment'}</button>`,
  });
  const form = $('#appt', m.el);
  const el = n => form.elements[n];
  wireClientPicker(m.el, form);
  $$('input[name="status"]', form).forEach(r => r.onchange = () => {
    $$('input[name="status"]', form).forEach(x => x.parentElement.classList.toggle('active', x.checked));
    if (r.value === 'Consultation' && r.checked && !w) { el('duration').value = 1; el('slot').value = 'am'; }
  });
  el('startDate').addEventListener('change', () => { if (!el('endDate').value || el('endDate').value < el('startDate').value) el('endDate').value = el('startDate').value; conflict(); });
  ['artistId', 'startTime', 'duration'].forEach(n => el(n).addEventListener('change', conflict));
  const est = el('serviceCharge'), hint = $('[data-dephint]', form);
  if (est) est.addEventListener('input', () => {
    const d = depositDue({ serviceCharge: +est.value || 0 });
    hint.textContent = d ? `${state.settings.depositPercent}% deposit required: ${money(d)}` : '';
  });

  function conflict() {
    const box = $('[data-conflict]', form);
    const a = el('artistId').value, day = el('startDate').value;
    if (!a || !day) { box.hidden = true; return; }
    const same = state.works.filter(x => x.id !== id && x.artistId === a && x.status !== 'Cancelled' && x.startDate <= day && (x.endDate || x.startDate) >= day);
    const hrs = same.reduce((s, x) => s + (+x.duration || 0), 0);
    box.hidden = !same.length;
    box.innerHTML = same.length ? `<div class="note-warn">${state.artists.find(x => x.id === a)?.name || 'This artist'} already has ${same.length} booking(s) that day (${hrs} hrs)${same[0].startTime ? `, first at ${same[0].startTime}` : ''}.</div>` : '';
  }
  conflict();

  form.onsubmit = async ev => {
    ev.preventDefault();
    const d = formData(form);
    let ok = true;
    if (!d.clientId) { setFieldError(form, 'clientId', 'Choose a registered client, or add a new one.'); ok = false; }
    setFieldError(form, 'startDate', d.startDate ? '' : 'Choose the appointment date.'); ok &&= !!d.startDate;
    if (d.endDate && d.startDate && d.endDate < d.startDate) { setFieldError(form, 'endDate', 'Ends before it starts.'); ok = false; }
    else setFieldError(form, 'endDate', '');
    if (!ok) return;
    const end = d.endDate || d.startDate;
    const totalDays = Math.round((parseDate(end) - parseDate(d.startDate)) / 86400000) + 1;
    const { confirm, deposit, mode, ref, ...fields } = d;
    let rec;
    if (w) {
      rec = await saveWork({ ...w, ...fields, endDate: end, totalDays, duration: +fields.duration || '' });
    } else {
      const payments = +deposit > 0 ? [{ id: uid(), date: todayISO(), amount: +deposit, mode, ref, type: 'deposit' }] : [];
      rec = await saveWork({
        ...fields, endDate: end, totalDays, duration: +fields.duration || '', serviceCharge: +fields.serviceCharge || 0,
        category: '', description: '', itemQty: {}, colours: [], payments, gallery: [], thumb: null,
      });
    }
    m.close();
    toast(w ? 'Appointment updated' : `Appointment booked${paidOf(rec) ? ' · deposit recorded' : ''}`);
    if (confirm) sendConfirmation(rec);
    onSaved && onSaved(rec);
  };
}

export const openQuickBooking = openAppointment;
