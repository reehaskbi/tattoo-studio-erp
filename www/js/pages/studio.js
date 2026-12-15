// Studio Profile: logo, identity, address, contact, payment details and the text printed on PDFs.
import { state, saveSetting, todayISO, addDaysISO, coloursList, needlesList } from '../store.js';
import { esc, $, $$, toast, confirmDialog, alertDialog, pageHead, brandMark, setFieldError } from '../ui.js';
import { icon } from '../icons.js';
import { refreshShell } from '../app.js';
import { openDocument } from '../whatsapp.js';

const FIELDS = ['studioName', 'tagline', 'ownerName', 'addrStreet', 'addrCity', 'addrDistrict', 'addrState', 'addrPin',
  'studioPhone', 'waCountryCode', 'instagram', 'upiId', 'paymentNote', 'estimateValidDays', 'estimateTerms', 'aftercareText',
  'estimateClosingTitle', 'estimateClosingNote', 'invoiceClosingTitle', 'invoiceClosingNote'];

export function renderStudio(root) {
  const s = state.settings;
  // first visit after upgrading: the old single address box seeds the street line
  const street = s.addrStreet || (!s.addrCity && !s.addrPin ? s.studioAddress || '' : '');
  const f = (name, labelText, { type = 'text', ph = '', hint = '', attrs = '', value = s[name] } = {}) =>
    `<div class="field"><label for="sp-${name}">${labelText}</label><input id="sp-${name}" name="${name}" type="${type}" value="${esc(value ?? '')}" placeholder="${esc(ph)}" ${attrs}>${hint ? `<span class="hint-text">${hint}</span>` : ''}</div>`;

  root.innerHTML = `
    ${pageHead('Studio Profile', { sub: 'Your studio identity. It is printed on every estimate and invoice PDF.',
      actions: `<button class="btn" data-sample="estimate">${icon('eye', 16)} Sample estimate</button><button class="btn" data-sample="booking">${icon('calendar', 16)} Sample booking</button><button class="btn" data-sample="invoice">${icon('receipt', 16)} Sample invoice</button>` })}
    <form class="stack" novalidate data-studio-form>
      <section class="card">
        <div class="card-head"><div><h2>Logo & name</h2><div class="sub">Shown in the app, at the top of PDFs and on the lock screen.</div></div></div>
        <div class="form">
          <div class="logo-pick">
            <div class="logo-prev">${brandMark(72)}</div>
            <div class="logo-acts">
              <div class="form-actions left">
                <label class="btn btn-sm">${icon('upload', 15)} ${s.logo ? 'Change logo' : 'Upload logo'}<input type="file" accept="image/png,image/jpeg" hidden data-logo-file></label>
                <button type="button" class="btn btn-sm btn-danger-ghost" data-logo-rm ${s.logo ? '' : 'disabled title="Already using the default VICEROY logo"'}>${icon('trash', 15)} Use default logo</button>
              </div>
              <span class="hint-text">PNG or JPEG, square works best. ${s.logo ? 'Using your uploaded logo.' : 'Using the default VICEROY TATTOOS logo.'}</span>
            </div>
          </div>
          <div class="grid-2">
            ${f('studioName', 'Studio name', { ph: 'VICEROY TATTOOS' })}
            ${f('ownerName', 'Your name (signatory)', { ph: 'Name printed on invoices' })}
          </div>
          ${f('tagline', 'Tagline / subtitle', { ph: 'Custom Fine Line, Realism & Bespoke Body Art' })}
        </div>
      </section>

      <section class="card">
        <div class="card-head"><div><h2>Studio address</h2><div class="sub">Printed in the PDF header.</div></div></div>
        <div class="form">
          ${f('addrStreet', 'Street / building', { value: street, ph: '2nd Floor, Marine Drive Arcade' })}
          <div class="grid-2">
            ${f('addrCity', 'Town / city', { ph: 'Kochi' })}
            ${f('addrDistrict', 'District', { ph: 'Ernakulam' })}
            ${f('addrState', 'State', { ph: 'Kerala' })}
            ${f('addrPin', 'PIN code', { ph: '682031', attrs: 'inputmode="numeric" maxlength="6"' })}
          </div>
        </div>
      </section>

      <section class="card">
        <div class="card-head"><div><h2>Contact & payments</h2><div class="sub">How clients reach and pay you.</div></div></div>
        <div class="form">
          <div class="grid-2">
            ${f('studioPhone', 'Primary phone / WhatsApp', { type: 'tel', ph: '98470 12345', attrs: 'inputmode="tel"' })}
            ${f('waCountryCode', 'WhatsApp country code', { ph: '91', attrs: 'inputmode="numeric" maxlength="4"', hint: 'Added to 10-digit client numbers.' })}
            ${f('instagram', 'Instagram handle', { ph: '@inkcraft.studio' })}
            ${f('upiId', 'UPI ID', { ph: 'inkcraft@okhdfcbank', hint: 'Printed in the invoice payment section.' })}
          </div>
          <div class="field"><label for="sp-paymentNote">Other payment details (optional)</label><textarea id="sp-paymentNote" name="paymentNote" rows="2" placeholder="Bank: HDFC · A/C 5010… · IFSC HDFC0001234">${esc(s.paymentNote)}</textarea></div>
        </div>
      </section>

      <section class="card">
        <div class="card-head"><div><h2>Text on PDFs</h2><div class="sub">Defaults printed on every estimate and invoice. One point per line.</div></div></div>
        <div class="form">
          <div class="grid-2">${f('estimateValidDays', 'Estimate valid for (days)', { type: 'number', attrs: 'min="1" max="365" inputmode="numeric"' })}</div>
          <div class="field"><label for="sp-estimateTerms">Estimate terms</label><textarea id="sp-estimateTerms" name="estimateTerms" rows="5">${esc(s.estimateTerms)}</textarea></div>
          <div class="field"><label for="sp-aftercareText">Aftercare instructions (on invoices)</label><textarea id="sp-aftercareText" name="aftercareText" rows="6">${esc(s.aftercareText)}</textarea></div>
          <div class="closing-group">
            <span class="lbl">Closing note on estimates</span>
            ${f('estimateClosingTitle', 'Heading', { ph: 'We look forward to creating your piece.' })}
            <div class="field"><label for="sp-estimateClosingNote">Message</label><textarea id="sp-estimateClosingNote" name="estimateClosingNote" rows="2">${esc(s.estimateClosingNote)}</textarea></div>
          </div>
          <div class="closing-group">
            <span class="lbl">Closing note on invoices</span>
            ${f('invoiceClosingTitle', 'Heading', { ph: 'Thank you for trusting us with your skin.' })}
            <div class="field"><label for="sp-invoiceClosingNote">Message</label><textarea id="sp-invoiceClosingNote" name="invoiceClosingNote" rows="2">${esc(s.invoiceClosingNote)}</textarea></div>
          </div>
          <span class="hint-text">Shortcuts in any closing note: <code>{instagram}</code> becomes your Instagram handle, <code>{studio}</code> the studio name, <code>{owner}</code> your name and <code>{phone}</code> the studio phone. Leave a heading and message empty to leave that note out.</span>
        </div>
      </section>

      <div class="form-actions sticky-save"><button class="btn btn-primary" type="submit">${icon('check', 16)} Save studio profile</button></div>
    </form>`;

  const form = $('[data-studio-form]', root);
  form.onsubmit = async e => {
    e.preventDefault();
    const el = form.elements, days = +el.estimateValidDays.value;
    setFieldError(form, 'estimateValidDays', days >= 1 && days <= 365 ? '' : 'Enter 1 to 365 days');
    setFieldError(form, 'addrPin', !el.addrPin.value.trim() || /^\d{6}$/.test(el.addrPin.value.trim()) ? '' : 'PIN code has 6 digits');
    if (!(days >= 1 && days <= 365) || (el.addrPin.value.trim() && !/^\d{6}$/.test(el.addrPin.value.trim()))) return;
    for (const k of FIELDS) {
      let v = el[k].value.trim();
      if (k === 'studioName') v ||= 'VICEROY TATTOOS';
      if (k === 'waCountryCode') v = v.replace(/\D/g, '') || '91';
      if (k === 'instagram') v = v.replace(/^@+/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/\/.*$/, '');
      if (k === 'estimateValidDays') v = days;
      await saveSetting(k, v);
    }
    refreshShell();
    toast('Studio profile saved');
    renderStudio(root);
  };

  $('[data-logo-file]', root).onchange = async e => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg'].includes(file.type)) return alertDialog('Unsupported file', 'Choose a PNG or JPEG image.');
    if (file.size > 10 * 1048576) return alertDialog('File too large', 'Choose an image under 10 MB.');
    try {
      await saveSetting('logo', await logoDataURL(file));
      toast('Logo saved'); refreshShell(); renderStudio(root);
    } catch { alertDialog('Could not read the image', 'Try another PNG or JPEG file.'); }
  };
  $('[data-logo-rm]', root).onclick = async () => {
    if (!s.logo) return;
    if (!(await confirmDialog('Remove the uploaded logo and go back to the default VICEROY TATTOOS logo? You can upload a logo again at any time.', { okText: 'Use default logo', title: 'Remove uploaded logo' }))) return;
    await saveSetting('logo', null); toast('Default logo restored'); refreshShell(); renderStudio(root);
  };

  $$('[data-sample]', root).forEach(b => b.onclick = () => openDocument(sampleWork(b.dataset.sample), b.dataset.sample, { sample: true }));
}

/** A made-up work for checking the PDF layout; it is never saved. */
function sampleWork(kind) {
  const t = todayISO(), inv = kind === 'invoice', est = kind === 'estimate';
  const day = inv ? addDaysISO(t, -1) : addDaysISO(t, 6);
  return {
    id: null, clientId: null, _client: { firstName: 'Ananya', lastName: 'Menon', mobile: '9000000000', location: 'Kochi' },
    status: inv ? 'completed' : est ? 'estimate' : 'scheduled', category: 'Colour Tattoo',
    description: 'Neo-traditional rose with filigree and dotwork shading — outer right forearm, about 15 × 10 cm',
    startDate: est ? '' : day, endDate: est ? '' : day, startTime: est ? '' : '11:00', endTime: est ? '' : '15:00',
    estHours: 4, actualMins: 255, estCharge: 12000, charge: 12500, discount: inv ? 500 : 0,
    payments: est ? [] : [
      { date: addDaysISO(t, -8), amount: 3000, mode: 'GPAY', type: 'advance' },
      ...(inv ? [{ date: day, amount: 4000, mode: 'GPAY', type: 'payment' }, { date: day, amount: 3000, mode: 'CASH', type: 'payment' }] : []),
    ],
    balanceDueDate: inv ? addDaysISO(t, 10) : '',
    reschedules: [],
    needles: needlesList().slice(0, 2).map(n => n.id), colours: coloursList().slice(0, 3).map(c => c.id),
    note: inv ? 'Touch-up included free within 45 days.' : '',
    estimateNo: 'EST-0000', estimateDate: t, bookingNo: 'BKG-0000', bookingDate: t, invoiceNo: 'INV-0000',
  };
}

/** Scale the logo down to at most 512px. PNG stays PNG (transparency kept); JPEG stays JPEG. */
function logoDataURL(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const k = Math.min(1, 512 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
      const ctx = c.getContext('2d');
      const png = file.type === 'image/png';
      if (!png) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); }
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(png ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.9));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('bad image')); };
    img.src = url;
  });
}
