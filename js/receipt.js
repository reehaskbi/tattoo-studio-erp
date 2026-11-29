// Receipt for a work: print (or save as PDF from the print dialog) and send on WhatsApp.
import { state, getWork, getClient, clientName, nextReceiptNo, needleQty, SLOTS } from './store.js';
import { esc, money, fmtDate, modal, $, toast, toISODate } from './ui.js';

export async function openReceipt(workId) {
  let w = getWork(workId);
  if (!w) return;
  const no = await nextReceiptNo(w);
  w = getWork(workId);
  const c = getClient(w.clientId);
  const s = state.settings;
  const bal = (+w.serviceCharge || 0) - (+w.paidAmount || 0);
  const needles = Object.entries(needleQty(w)).map(([id, q]) => {
    const n = state.needles.find(x => x.id === id); return n ? `${n.name}${q > 1 ? ' ×' + q : ''}` : null;
  }).filter(Boolean);
  const colours = (w.colours || []).map(id => state.colours.find(x => x.id === id)?.name).filter(Boolean);
  const dates = fmtDate(w.startDate) + (w.endDate && w.endDate !== w.startDate ? ' – ' + fmtDate(w.endDate) : '');

  const html = `
    <div class="receipt">
      <div class="r-head"><div><h2>${esc(s.studioName)}</h2>
        ${s.studioAddress ? `<div class="small">${esc(s.studioAddress).replace(/\n/g, '<br>')}</div>` : ''}
        ${s.studioPhone ? `<div class="small">Phone: ${esc(s.studioPhone)}</div>` : ''}</div>
        <div class="r-meta"><b>RECEIPT</b><div>No: ${esc(no)}</div><div>Date: ${fmtDate(toISODate(new Date()))}</div></div></div>
      <div class="r-to"><span class="muted small">Billed to</span><div><b>${esc(clientName(c))}</b></div>
        <div class="small">${esc(c?.mobile || '')}${c?.location ? ' · ' + esc(c.location) : ''}</div></div>
      <table class="r-table">
        <tr><th>Work</th><td>${esc(w.category || 'Tattoo booking')}${w.description ? `<div class="small">${esc(w.description)}</div>` : ''}</td></tr>
        <tr><th>Date(s)</th><td>${dates}${w.slot && w.slot !== 'full' ? ` (${SLOTS[w.slot]})` : ''}${w.totalTime ? ` · ${esc(w.totalTime)}` : ''}</td></tr>
        ${needles.length ? `<tr><th>Needles</th><td>${esc(needles.join(', '))}</td></tr>` : ''}
        ${colours.length ? `<tr><th>Colours</th><td>${esc(colours.join(', '))}</td></tr>` : ''}
        <tr class="r-sum"><th>Service charge</th><td>${money(w.serviceCharge)}</td></tr>
        <tr class="r-sum"><th>Paid${w.paymentMode ? ` (${esc(w.paymentMode)})` : ''}</th><td>${money(w.paidAmount)}</td></tr>
        <tr class="r-sum r-total"><th>Balance due</th><td>${money(bal)}</td></tr>
      </table>
      ${w.note ? `<p class="small"><b>Note:</b> ${esc(w.note)}</p>` : ''}
      <p class="r-thanks">Thank you! Please follow the aftercare instructions.</p>
    </div>`;

  const m = modal({
    title: `Receipt ${no}`, wide: true, body: html,
    footer: `<button class="btn" data-close>Close</button>
      <button class="btn" data-wa ${c?.mobile ? '' : 'disabled title="Client has no mobile number"'}>WhatsApp</button>
      <button class="btn btn-primary" data-print>Print / Save PDF</button>`,
  });

  $('[data-print]', m.el).onclick = () => {
    const area = document.createElement('div');
    area.id = 'printArea'; area.innerHTML = html;
    document.body.appendChild(area);
    const cleanup = () => { area.remove(); window.removeEventListener('afterprint', cleanup); };
    window.addEventListener('afterprint', cleanup);
    window.print();
    setTimeout(cleanup, 1000);
  };

  $('[data-wa]', m.el).onclick = () => {
    const text = [
      `*${s.studioName}* — Receipt ${no}`,
      `Client: ${clientName(c)}`,
      `Work: ${w.category || 'Tattoo booking'}`,
      `Date: ${dates}`,
      `Service charge: ${money(w.serviceCharge)}`,
      `Paid${w.paymentMode ? ` (${w.paymentMode})` : ''}: ${money(w.paidAmount)}`,
      `Balance due: ${money(bal)}`,
      '', 'Thank you!',
    ].join('\n');
    let phone = String(c.mobile || '').replace(/\D/g, '');
    if (phone.length === 10 && s.waCountryCode) phone = String(s.waCountryCode).replace(/\D/g, '') + phone;
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
    toast('Opening WhatsApp…');
  };
}
