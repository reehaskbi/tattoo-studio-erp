// Estimate & invoice PDFs: live preview, download, and sending to the client on WhatsApp.
// On phones the PDF file goes into WhatsApp through the share sheet; on computers the PDF is
// downloaded and WhatsApp (wa.me) opens with the message ready, so the file can be attached.
import {
  state, getClient, clientName, paidOf, balanceOf, workTitle, workEnd, fmtHours,
  issueInvoice, issueEstimate, normalizeMobile, addDaysISO, todayISO,
} from './store.js';
import { modal, esc, $, money, fmtDate, fmtTime, toast } from './ui.js';
import { icon } from './icons.js';

export function waLink(mobile, text) {
  let n = normalizeMobile(mobile);
  if (n.length === 10) n = (state.settings.waCountryCode || '91') + n;
  return `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
}

const when = w => w.startDate
  ? `${fmtDate(w.startDate)}${workEnd(w) !== w.startDate ? ` – ${fmtDate(workEnd(w))}` : ''}${w.startTime ? ` at ${fmtTime(w.startTime)}` : ''}`
  : 'to be confirmed';
const sign = () => { const s = state.settings; return `— ${s.studioName}${s.studioPhone ? `, ${s.studioPhone}` : ''}`; };
const lines = a => a.filter((l, i, arr) => l !== '' || arr[i - 1] !== '').join('\n').trim();

/** Short, polite message that goes with the PDF. */
export function estimateText(w) {
  const s = state.settings, c = getClient(w.clientId), valid = +s.estimateValidDays || 7;
  return lines([
    `Hi ${c?.nickName || c?.firstName || 'there'},`,
    `Thank you for your enquiry. Your tattoo estimate${w.estimateNo ? ' ' + w.estimateNo : ''} from ${s.studioName} is attached as a PDF.`,
    '',
    `*Design:* ${workTitle(w)}${w.description ? ` — ${w.description}` : ''}`,
    `*Estimated time:* ${fmtHours(w.estHours) || 'to be confirmed'}`,
    `*Estimated cost:* ${money(w.charge)}`,
    `*Appointment:* ${when(w)}`,
    paidOf(w) ? `*Advance received:* ${money(paidOf(w))}` : '',
    '',
    `This estimate is valid until ${fmtDate(addDaysISO(w.estimateDate || todayISO(), valid))}. ${w.status === 'scheduled' ? 'Your slot is booked; reply here if you need to change it.' : 'Reply here to confirm your slot.'}`,
    sign(),
  ]);
}

export function invoiceText(w) {
  const s = state.settings, c = getClient(w.clientId), bal = balanceOf(w);
  return lines([
    `Hi ${c?.nickName || c?.firstName || 'there'},`,
    `Thank you for getting inked with ${s.studioName}! Your invoice ${w.invoiceNo} is attached as a PDF.`,
    '',
    `*Total:* ${money(w.charge)}`,
    `*Paid:* ${money(paidOf(w))} (${w.paymentMode})`,
    `*Balance due:* ${money(bal)}${bal ? '' : ' — paid in full'}`,
    bal && s.upiId ? `You can pay the balance by UPI to *${s.upiId}*.` : '',
    '',
    'Your aftercare guide is inside the PDF. Message us any time if you have questions while it heals.',
    sign(),
  ]);
}

/** Open the right document for the work's status. */
export const openWhatsApp = (work, opts) => openDocument(work, work.status === 'completed' ? 'invoice' : 'estimate', opts);
export const openEstimate = (work, opts) => openDocument(work, 'estimate', opts);
export const openInvoice = (work, opts) => openDocument(work, 'invoice', opts);

const isPhone = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && matchMedia('(pointer: coarse)').matches);

function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}

/**
 * Live document preview. kind: 'estimate' | 'invoice'.
 * opts.sample: preview only (Studio Profile check), nothing is numbered or saved.
 */
export async function openDocument(work, kind, { onDone, sample = false } = {}) {
  const isInv = kind === 'invoice';
  const c = getClient(work.clientId) || work._client;
  const m = modal({
    title: isInv ? 'Invoice PDF' : 'Estimate PDF',
    subtitle: sample ? 'Sample with your studio branding — nothing is saved' : `For ${esc(clientName(c))}`,
    wide: true,
    body: `<div class="pdf-stage" data-stage><div class="pdf-wait"><span class="spinner"></span>Preparing A4 PDF…</div></div>
      <details class="msg-preview" data-msg hidden><summary>Message sent with the PDF</summary><pre></pre></details>`,
    footer: `<button class="btn" data-dl disabled>${icon('download', 16)} Download PDF</button>
      <button class="btn btn-wa" data-send disabled>${icon('whatsapp', 17)} Send PDF on WhatsApp</button>`,
    onClose: onDone,
  });
  try {
    let w = work;
    if (!sample) w = isInv ? await issueInvoice(work) : await issueEstimate(work);
    const { buildPdf } = await import('./docs.js');
    const { pages, blob, name } = await buildPdf(w, kind);
    if (!document.body.contains(m.el)) return;
    const stage = $('[data-stage]', m.el);
    stage.innerHTML = '';
    pages.forEach(p => { p.className = 'pdf-page'; stage.appendChild(p); });
    stage.insertAdjacentHTML('beforeend', `<div class="pdf-meta small muted">${esc(name)} · A4 · ${pages.length} page${pages.length > 1 ? 's' : ''} · ${(blob.size / 1024).toFixed(0)} KB</div>`);
    const text = isInv ? invoiceText(w) : estimateText(w);
    const msg = $('[data-msg]', m.el); msg.hidden = false; $('pre', msg).textContent = text;
    if (isInv && !sample) toast(`Invoice ${w.invoiceNo} saved · revenue synced`);

    const dl = $('[data-dl]', m.el), send = $('[data-send]', m.el);
    dl.disabled = false;
    dl.onclick = () => { saveBlob(blob, name); toast('PDF downloaded'); };
    const mobile = c?.mobile;
    send.disabled = sample || !normalizeMobile(mobile);
    if (!normalizeMobile(mobile) && !sample) send.title = 'This client has no mobile number';
    send.onclick = async () => {
      const file = new File([blob], name, { type: 'application/pdf' });
      if (isPhone() && navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: name.replace('.pdf', ''), text });
          return;
        } catch (e) {
          if (e.name === 'AbortError') return; // the user closed the share sheet
        }
      }
      // Computers (or phones without file sharing): download, then open the chat with the message.
      saveBlob(blob, name);
      window.open(waLink(mobile, text), '_blank', 'noopener');
      toast('PDF downloaded — attach it in the WhatsApp chat');
    };
  } catch (err) {
    console.error(err);
    const stage = $('[data-stage]', m.el);
    if (stage) stage.innerHTML = `<p class="muted">Could not build the PDF: ${esc(err.message || String(err))}</p>`;
  }
}
