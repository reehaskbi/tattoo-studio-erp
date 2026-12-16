// Add / edit client modal. Blocks saving when the mobile number already belongs to another client.
// "Same as Mobile" keeps the WhatsApp number in step with the mobile; WhatsApp chats and PDFs use the WhatsApp number.
import { getClient, saveClient, findClientByMobile, clientName, normalizeMobile } from './store.js';
import { modal, esc, $, formData, setFieldError, toast } from './ui.js';
import { icon } from './icons.js';

/** openClientForm({ id, prefill, onSaved(client) }) */
export function openClientForm({ id = null, prefill = {}, onSaved } = {}) {
  const c = id ? getClient(id) : null;
  const v = c || { firstName: '', lastName: '', location: '', mobile: '', whatsapp: '', age: '', ...prefill };
  // "Same as Mobile" is on for new clients and for older records saved before the WhatsApp field existed.
  const same = v.waSame !== false;
  const m = modal({
    title: c ? 'Edit client' : 'Add client',
    footClass: 'foot-2',
    body: `<form class="form" novalidate data-client>
      <div class="dup-alert" data-dup hidden role="alert"></div>
      <div class="client-grid">
        <div class="field"><label for="c-first">First name <em>*</em></label><input id="c-first" name="firstName" value="${esc(v.firstName)}" autocomplete="off" required></div>
        <div class="field"><label for="c-last">Last name</label><input id="c-last" name="lastName" value="${esc(v.lastName)}" autocomplete="off"></div>
        <div class="field"><label for="c-mob">Mobile number <em>*</em></label><input id="c-mob" name="mobile" type="tel" inputmode="tel" value="${esc(v.mobile)}" autocomplete="off" required placeholder="+91 / 10-digit number"></div>
        <div class="field"><div class="lbl-row"><label for="c-wa">WhatsApp</label><label class="same-chk"><input type="checkbox" name="waSame" ${same ? 'checked' : ''}> Same<span class="same-x"> as Mobile</span></label></div>
          <input id="c-wa" name="whatsapp" type="tel" inputmode="tel" value="${esc(same ? v.mobile : v.whatsapp)}" autocomplete="off" placeholder="WhatsApp number" ${same ? 'readonly' : ''}></div>
        <div class="field"><label for="c-loc">Location</label><input id="c-loc" name="location" value="${esc(v.location)}" autocomplete="off"></div>
        <div class="field"><label for="c-age">Age</label><input id="c-age" name="age" type="number" inputmode="numeric" min="1" max="120" value="${esc(v.age)}"></div>
      </div>
    </form>`,
    footer: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" data-save>${icon('check', 16)} ${c ? 'Save changes' : 'Add client'}</button>`,
  });
  const form = $('[data-client]', m.el), dup = $('[data-dup]', m.el), save = $('[data-save]', m.el);

  const checkDup = () => {
    const other = findClientByMobile(form.elements.mobile.value, c?.id);
    dup.hidden = !other;
    save.disabled = !!other;
    if (other) {
      dup.innerHTML = `${icon('alert', 18)}<div><b>This mobile number is already registered</b>
        <span>${esc(clientName(other))}${other.location ? ` · ${esc(other.location)}` : ''}</span></div>
        <a class="btn btn-sm" href="#/clients/view/${other.id}" data-view>View</a>`;
      $('[data-view]', dup).onclick = () => m.close();
    }
    return other;
  };
  const wa = form.elements.whatsapp, waSame = form.elements.waSame;
  const syncWa = () => { if (waSame.checked) wa.value = form.elements.mobile.value; wa.readOnly = waSame.checked; };
  waSame.addEventListener('change', () => { syncWa(); if (!waSame.checked) wa.focus(); });
  form.elements.mobile.addEventListener('input', () => { checkDup(); syncWa(); });
  checkDup();

  const submit = async () => {
    const d = formData(form);
    let ok = true;
    setFieldError(form, 'firstName', d.firstName ? '' : 'Enter a first name'); ok = ok && !!d.firstName;
    const digits = normalizeMobile(d.mobile);
    const mobErr = !digits ? 'Enter a mobile number' : digits.length < 10 ? 'Enter a valid mobile number (10 digits)' : '';
    setFieldError(form, 'mobile', mobErr); ok = ok && !mobErr;
    const waDigits = normalizeMobile(d.whatsapp);
    const waErr = !d.waSame && waDigits && waDigits.length < 10 ? 'Enter a valid WhatsApp number (10 digits)' : '';
    setFieldError(form, 'whatsapp', waErr); ok = ok && !waErr;
    if (checkDup()) ok = false;
    if (!ok) { $('.has-error input', form)?.focus(); return; }
    const rec = await saveClient({ ...(c || {}), ...d });
    toast(c ? 'Client updated' : 'Client added');
    m.close();
    onSaved && onSaved(rec);
  };
  save.onclick = submit;
  form.addEventListener('submit', e => { e.preventDefault(); submit(); });
  form.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); submit(); } });
  return m;
}
