// Quick booking: reserve a date for a client with just the essentials.
// It is saved as a Work with status Booked/Pending; fill in tattoo details later via Edit.
import { saveWork, SLOTS, PAYMENT_MODES } from './store.js';
import { modal, $, formData, setFieldError, toast, parseDate } from './ui.js';
import { clientPickerHTML, wireClientPicker } from './clientpicker.js';

export function openQuickBooking({ date = '', clientId = '', onSaved } = {}) {
  const m = modal({
    title: 'Quick booking',
    wide: true,
    body: `<form class="form" id="qb" novalidate>
      ${clientPickerHTML(clientId, 'booking')}
      <div class="grid-4">
        <div class="field"><label for="qb-start">Date *</label><input id="qb-start" type="date" name="startDate" value="${date}"></div>
        <div class="field"><label for="qb-end">Until (optional)</label><input id="qb-end" type="date" name="endDate" value="${date}"></div>
        <div class="field"><label for="qb-slot">Day slot</label><select id="qb-slot" name="slot">${Object.entries(SLOTS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
        <div class="field"><label for="qb-status">Status</label><select id="qb-status" name="status"><option>Booked</option><option>Pending</option></select></div>
        <div class="field"><label for="qb-charge">Estimated charge</label><input id="qb-charge" type="number" min="0" inputmode="decimal" name="serviceCharge"></div>
        <div class="field"><label for="qb-paid">Advance paid</label><input id="qb-paid" type="number" min="0" inputmode="decimal" name="paidAmount"></div>
        <div class="field"><label for="qb-mode">Payment mode</label><select id="qb-mode" name="paymentMode">${PAYMENT_MODES.map(p => `<option>${p}</option>`).join('')}</select></div>
      </div>
      <div class="field"><label for="qb-note">Note</label><textarea id="qb-note" name="note" rows="2" placeholder="Design idea, placement, size…"></textarea></div>
      <p class="small muted">Saved as a work with status Booked/Pending. Open it later from Works to add the tattoo details.</p>
    </form>`,
    footer: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" type="submit" form="qb">Save booking</button>`,
  });
  const form = $('#qb', m.el);
  wireClientPicker(m.el, form);
  form.elements.startDate.addEventListener('change', () => {
    const s = form.elements.startDate.value, e = form.elements.endDate;
    if (!e.value || e.value < s) e.value = s;
  });
  form.onsubmit = async ev => {
    ev.preventDefault();
    const d = formData(form);
    let ok = true;
    if (!d.clientId) { setFieldError(form, 'clientId', 'Select a registered client from the suggestions.'); ok = false; }
    setFieldError(form, 'startDate', d.startDate ? '' : 'Choose the booking date.'); ok &&= !!d.startDate;
    if (d.endDate && d.startDate && d.endDate < d.startDate) { setFieldError(form, 'endDate', 'Ends before it starts.'); ok = false; }
    else setFieldError(form, 'endDate', '');
    if (!ok) return;
    const end = d.endDate || d.startDate;
    const charge = +d.serviceCharge || 0, paid = +d.paidAmount || 0;
    await saveWork({
      ...d, endDate: end, category: '', description: '', needles: [], needleQty: {}, colours: [],
      totalDays: Math.round((parseDate(end) - parseDate(d.startDate)) / 86400000) + 1,
      serviceCharge: charge, paidAmount: paid, balance: charge - paid, thumb: null,
    });
    m.close(); toast('Booking saved');
    onSaved && onSaved();
  };
}
