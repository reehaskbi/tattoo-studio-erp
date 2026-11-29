// Receipt for a work: print (or save as PDF from the print dialog) and send on WhatsApp.
import { state, getWork, getClient, clientName, nextReceiptNo, getItem, artistName, projectTitle, paidOf, balanceOf, PAYMENT_TYPES, SLOTS } from './store.js';
import { esc, money, fmtDate, modal, $, toast, toISODate } from './ui.js';
import { icon } from './icons.js';
import { openWhatsApp } from './messages.js';

export async function openReceipt(workId) {
  let w = getWork(workId);
  if (!w) return;
  const no = await nextReceiptNo(w);
  w = getWork(workId);
  const c = getClient(w.clientId);
  const s = state.settings;
  const paid = paidOf(w), bal = balanceOf(w);
  const items = Object.entries(w.itemQty || {}).map(([id, q]) => { const i = getItem(id); return i ? `${i.name}${q > 1 ? ' ×' + q : ''}` : null; }).filter(Boolean);
  const colours = (w.colours || []).map(id => getItem(id)?.name).filter(Boolean);
  const dates = w.startDate ? fmtDate(w.startDate) + (w.endDate && w.endDate !== w.startDate ? ' – ' + fmtDate(w.endDate) : '') : '—';
  const pays = [...(w.payments || [])].sort((a, b) => (a.date || '').localeCompare(b.date || ''));

  const html = `
    <div class="receipt">
      ${w.demo ? '<p style="margin:0 0 10px;padding:6px 10px;background:#E8ECF3;border-radius:6px;font-size:12px"><b>DEMONSTRATION RECORD</b>: sample data, not a real transaction.</p>' : ''}
      <div class="r-head"><div><h2>${esc(s.studioName)}</h2>
        ${s.studioAddress ? `<div class="small">${esc(s.studioAddress).replace(/\n/g, '<br>')}</div>` : ''}
        ${s.studioPhone ? `<div class="small">Phone: ${esc(s.studioPhone)}</div>` : ''}</div>
        <div class="r-meta"><b>RECEIPT</b><div>No: ${esc(no)}</div><div>Date: ${fmtDate(toISODate(new Date()))}</div></div></div>
      <div class="r-to"><span class="small" style="color:#666">Billed to</span><div><b>${esc(clientName(c))}</b></div>
        <div class="small">${esc(c?.mobile || '')}${c?.location ? ' · ' + esc(c.location) : ''}</div></div>
      <table class="r-table">
        <tr><th>Project</th><td>${esc(projectTitle(w))}${w.category && w.projectName ? `<div class="small">${esc(w.category)}</div>` : ''}${w.placement ? `<div class="small">${esc(w.placement)}${w.size ? ', ' + esc(w.size) : ''}</div>` : ''}</td></tr>
        <tr><th>Artist</th><td>${esc(artistName(w.artistId))}</td></tr>
        <tr><th>Date(s)</th><td>${dates}${w.slot && w.slot !== 'full' ? ` (${SLOTS[w.slot]})` : ''}${w.totalTime ? ` · ${esc(w.totalTime)}` : ''}</td></tr>
        ${items.length ? `<tr><th>Equipment</th><td>${esc(items.join(', '))}</td></tr>` : ''}
        ${colours.length ? `<tr><th>Colours</th><td>${esc(colours.join(', '))}</td></tr>` : ''}
        <tr class="r-sum"><th>Project price</th><td>${money(w.serviceCharge)}</td></tr>
        ${pays.map(p => `<tr><th>${esc(PAYMENT_TYPES[p.type] || 'Payment')} · ${fmtDate(p.date)}<div class="small">${esc(p.mode)}${p.ref ? ' · ' + esc(p.ref) : ''}</div></th><td>${p.type === 'refund' ? '−' : ''}${money(p.amount)}</td></tr>`).join('')}
        <tr class="r-sum"><th>Total paid</th><td>${money(paid)}</td></tr>
        <tr class="r-sum r-total"><th>Balance due</th><td>${money(bal)}</td></tr>
      </table>
      ${w.note ? `<p class="small"><b>Note:</b> ${esc(w.note)}</p>` : ''}
      <p class="r-thanks">Thank you for choosing ${esc(s.studioName)}. Keep it clean, moisturised and out of the sun while it heals.</p>
    </div>`;

  const m = modal({
    title: `Receipt ${no}`, wide: true, body: html,
    footer: `<button class="btn" data-close>Close</button>
      <button class="btn" data-wa ${c?.mobile ? '' : 'disabled title="Client has no mobile number"'}>${icon('message', 15)} WhatsApp</button>
      <button class="btn btn-primary" data-print>${icon('download', 15)} Print / Save PDF</button>`,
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
      `*${s.studioName}* · Receipt ${no}`,
      `Client: ${clientName(c)}`,
      `Project: ${projectTitle(w)}`,
      `Artist: ${artistName(w.artistId)}`,
      `Date: ${dates}`,
      `Price: ${money(w.serviceCharge)}`,
      `Paid: ${money(paid)}`,
      `Balance due: ${money(bal)}`,
      '', 'Thank you!',
    ].join('\n');
    openWhatsApp(c, text);
    toast('Opening WhatsApp…');
  };
}
