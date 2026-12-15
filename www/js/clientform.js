// Add / edit client modal. Blocks saving when the mobile number already belongs to another client.
import { getClient, saveClient, findClientByMobile, clientName, normalizeMobile } from './store.js';
import { modal, esc, $, formData, setFieldError, toast } from './ui.js';
import { icon } from './icons.js';

/** openClientForm({ id, prefill, onSaved(client) }) */
export function openClientForm({ id = null, prefill = {}, onSaved } = {}) {
  const c = id ? getClient(id) : null;
  const v = c || { firstName: '', lastName: '', nickName: '', location: '', mobile: '', age: '', ...prefill };
  const m = modal({
    title: c ? 'Edit client' : 'Add client',
    body: `<form class="form" novalidate data-client>
      <div class="dup-alert" data-dup hidden role="alert"></div>
      <div class="grid-2">
        <div class="field"><label for="c-first">First name <em>*</em></label><input id="c-first" name="firstName" value="${esc(v.firstName)}" autocomplete="off" required></div>
        <div class="field"><label for="c-last">Last name</label><input id="c-last" name="lastName" value="${esc(v.lastName)}" autocomplete="off"></div>
        <div class="field"><label for="c-nick">Nick name</label><input id="c-nick" name="nickName" value="${esc(v.nickName)}" autocomplete="off"></div>
        <div class="field"><label for="c-loc">Location</label><input id="c-loc" name="location" value="${esc(v.location)}" autocomplete="off"></div>
        <div class="field"><label for="c-mob">Mobile <em>*</em></label><input id="c-mob" name="mobile" type="tel" inputmode="tel" value="${esc(v.mobile)}" autocomplete="off" required></div>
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
  form.elements.mobile.addEventListener('input', checkDup);
  checkDup();

  const submit = async () => {
    const d = formData(form);
    let ok = true;
    setFieldError(form, 'firstName', d.firstName ? '' : 'Enter a first name'); ok = ok && !!d.firstName;
    const digits = normalizeMobile(d.mobile);
    const mobErr = !digits ? 'Enter a mobile number' : digits.length < 10 ? 'Enter a valid mobile number (10 digits)' : '';
    setFieldError(form, 'mobile', mobErr); ok = ok && !mobErr;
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
