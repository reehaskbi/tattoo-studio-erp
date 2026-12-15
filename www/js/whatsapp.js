// One-click WhatsApp estimate (Estimate / Scheduled) and invoice (Completed).
// Nothing is sent automatically: wa.me opens WhatsApp with the message ready to send.
import {
  state, getClient, clientName, getItem, paidOf, balanceOf, workTitle, workEnd, workDays, fmtHours, fmtMins,
  issueInvoice, normalizeMobile, todayISO,
} from './store.js';
import { modal, esc, $, money, fmtDate, fmtTime, toast, brandMark } from './ui.js';
import { icon } from './icons.js';

export function waLink(mobile, text) {
  let n = normalizeMobile(mobile);
  if (n.length === 10) n = (state.settings.waCountryCode || '91') + n;
  return `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
}

const names = ids => (ids || []).map(id => getItem(id)?.name).filter(Boolean);
const when = w => w.startDate
  ? `${fmtDate(w.startDate)}${workEnd(w) !== w.startDate ? ` – ${fmtDate(workEnd(w))}` : ''}${w.startTime ? ` at ${fmtTime(w.startTime)}` : ''}`
  : 'To be confirmed';

/** Open the right message for the work's status. */
export const openWhatsApp = (work, opts) => work.status === 'completed' ? openInvoice(work, opts) : openEstimate(work, opts);

export function estimateText(w) {
  const s = state.settings, c = getClient(w.clientId), paid = paidOf(w);
  return [
    `*${s.studioName} — Tattoo Estimate*`,
    '',
    `Hi ${c?.nickName || c?.firstName || 'there'},`,
    'Thank you for your enquiry. Here is your estimate:',
    '',
    `*Design:* ${workTitle(w)}${w.description ? ` — ${w.description}` : ''}`,
    `*Estimated time:* ${fmtHours(w.estHours) || 'To be confirmed'}${workDays(w) > 1 ? ` over ${workDays(w)} days` : ''}`,
    `*Estimated cost:* ${money(w.charge)}`,
    `*Appointment:* ${when(w)}`,
    paid ? `*Advance received:* ${money(paid)} (${w.paymentMode})` : '',
    '',
    w.status === 'scheduled' ? 'Your slot is booked. Please reply if you need to change it.' : 'Reply to confirm and we will book your slot.',
    `— ${s.studioName}${s.studioPhone ? `, ${s.studioPhone}` : ''}`,
  ].filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n');
}

export function invoiceText(w) {
  const s = state.settings, c = getClient(w.clientId), paid = paidOf(w), bal = balanceOf(w);
  const nd = names(w.needles), cl = names(w.colours);
  return [
    `*${s.studioName} — Invoice ${w.invoiceNo}*`,
    `Date: ${fmtDate(workEnd(w) || w.startDate || todayISO())}`,
    '',
    `Billed to: ${clientName(c)}`,
    '',
    `*Work:* ${workTitle(w)}${w.description ? ` — ${w.description}` : ''}`,
    w.startDate ? `*Session:* ${when(w)}` : '',
    w.actualMins ? `*Time taken:* ${fmtMins(w.actualMins)}` : '',
    nd.length ? `*Needles:* ${nd.join(', ')}` : '',
    cl.length ? `*Colours:* ${cl.join(', ')}` : '',
    '',
    `*Total:* ${money(w.charge)}`,
    `*Paid:* ${money(paid)} (${w.paymentMode})`,
    `*Balance due:* ${money(bal)}`,
    '',
    w.note ? `Aftercare: ${w.note}` : '',
    `Thank you for getting inked with ${s.studioName}!`,
  ].filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n');
}

const row = (k, v) => v ? `<div class="inv-row"><span>${k}</span><b>${v}</b></div>` : '';

export function openEstimate(w, { onDone } = {}) {
  const c = getClient(w.clientId), s = state.settings;
  const text = estimateText(w);
  const m = modal({
    title: 'Estimate',
    subtitle: `Ready to send to ${esc(clientName(c))}`,
    body: `<div class="doc">
        <div class="doc-head"><div class="doc-id">${s.logo ? brandMark(48) : ''}<div><div class="doc-brand">${esc(s.studioName)}</div><div class="small muted">Tattoo estimate</div></div></div>
          <span class="pill ${w.status === 'scheduled' ? 'st-sched' : 'st-est'}"><i></i>${w.status === 'scheduled' ? 'Scheduled' : 'Estimate'}</span></div>
        ${row('Client', esc(clientName(c)))}
        ${row('Design', esc(workTitle(w)) + (w.description ? `<span class="inv-sub">${esc(w.description)}</span>` : ''))}
        ${row('Estimated time', esc(fmtHours(w.estHours) || 'To be confirmed'))}
        ${row('Appointment', esc(when(w)))}
        <div class="doc-total"><span>Estimated cost</span><b>${money(w.charge)}</b></div>
        ${paidOf(w) ? row('Advance received', money(paidOf(w))) : ''}
      </div>
      <details class="msg-preview"><summary>Message text</summary><pre>${esc(text)}</pre></details>`,
    footer: `<button class="btn" data-close>Close</button>
      <a class="btn btn-wa" href="${esc(waLink(c?.mobile, text))}" target="_blank" rel="noopener" data-send>${icon('whatsapp', 17)} Send Estimate via WhatsApp</a>`,
    onClose: onDone,
  });
  if (!c?.mobile) $('[data-send]', m.el).classList.add('disabled');
  $('[data-send]', m.el).onclick = () => setTimeout(() => m.close(), 300);
}

export async function openInvoice(work, { onDone } = {}) {
  const w = await issueInvoice(work); // numbers the invoice; revenue is already in the payments ledger
  const c = getClient(w.clientId), s = state.settings, bal = balanceOf(w);
  const text = invoiceText(w);
  const chips = (ids, colour) => names(ids).length ? (ids || []).map(id => getItem(id)).filter(Boolean).map(it =>
    `<span class="mini-chip">${colour ? `<i style="background:${esc(it.hex || '#999')}"></i>` : ''}${esc(it.name)}</span>`).join('') : '';
  const m = modal({
    title: 'Invoice',
    subtitle: `${esc(w.invoiceNo)} · revenue synced to the dashboard`,
    body: `<div class="doc invoice" data-invoice>
        <div class="doc-head"><div class="doc-id">${s.logo ? brandMark(48) : ''}<div><div class="doc-brand">${esc(s.studioName)}</div>
          <div class="small muted">${[s.studioAddress, s.studioPhone].filter(Boolean).map(esc).join(' · ') || 'Tattoo studio'}</div></div></div>
          <div class="doc-no"><b>${esc(w.invoiceNo)}</b><span class="small muted">${fmtDate(workEnd(w) || todayISO())}</span></div></div>
        <div class="doc-bill"><span class="small muted">Billed to</span><b>${esc(clientName(c))}</b>
          <span class="small muted">${[c?.mobile, c?.location].filter(Boolean).map(esc).join(' · ')}</span></div>
        <div class="doc-items">
          <div class="inv-line"><div><b>${esc(workTitle(w))}</b>${w.description ? `<span class="inv-sub">${esc(w.description)}</span>` : ''}</div><b>${money(w.charge)}</b></div>
        </div>
        ${row('Session', w.startDate ? esc(when(w)) : '')}
        ${row('Actual time taken', esc(fmtMins(w.actualMins)))}
        ${names(w.needles).length ? `<div class="inv-row"><span>Needles used</span><div class="chip-line">${chips(w.needles)}</div></div>` : ''}
        ${names(w.colours).length ? `<div class="inv-row"><span>Colours used</span><div class="chip-line">${chips(w.colours, true)}</div></div>` : ''}
        <div class="doc-sum">
          ${row('Total amount', money(w.charge))}
          ${row('Paid amount', money(paidOf(w)))}
          ${row('Payment mode', esc(w.paymentMode || '—'))}
          <div class="doc-total ${bal ? 'due' : ''}"><span>Balance due</span><b>${money(bal)}</b></div>
        </div>
        ${w.note ? `<p class="doc-note"><b>Note:</b> ${esc(w.note)}</p>` : ''}
        <p class="doc-foot">Thank you for getting inked with ${esc(s.studioName)}.</p>
        ${w.demo ? '<p class="doc-foot">Demo record — not a real transaction.</p>' : ''}
      </div>`,
    footer: `<button class="btn" data-print>${icon('printer', 16)} Print</button>
      <a class="btn btn-wa" href="${esc(waLink(c?.mobile, text))}" target="_blank" rel="noopener" data-send>${icon('whatsapp', 17)} Send Invoice on WhatsApp</a>`,
    onClose: onDone,
  });
  toast(`Invoice ${w.invoiceNo} saved · revenue synced`);
  if (!c?.mobile) $('[data-send]', m.el).classList.add('disabled');
  $('[data-send]', m.el).onclick = () => setTimeout(() => m.close(), 300);
  $('[data-print]', m.el).onclick = () => {
    document.body.classList.add('print-invoice');
    window.print();
    setTimeout(() => document.body.classList.remove('print-invoice'), 500);
  };
}
