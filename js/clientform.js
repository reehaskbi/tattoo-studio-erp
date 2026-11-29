// Add / edit client drawer with duplicate-mobile detection.
import { state, saveClient, getClient, findClientByMobile, clientName, normalizeMobile } from './store.js';
import { esc, $, modal, toast, formData, setFieldError } from './ui.js';

export function openClientDrawer({ id = null, onSaved, prefill = {} } = {}) {
  const c = id ? getClient(id) : { ...prefill };
  const locations = [...new Set(state.clients.map(x => x.location).filter(Boolean))];
  const m = modal({
    title: id ? 'Edit client' : 'Add client',
    subtitle: id ? esc(clientName(c)) : 'Mobile numbers must be unique, one record per person.',
    drawer: true,
    body: `<form class="form" id="clientForm" novalidate>
      <div class="grid-2">
        <div class="field"><label for="c-first">First name <span class="req">*</span></label><input id="c-first" name="firstName" value="${esc(c.firstName)}" autocomplete="off"></div>
        <div class="field"><label for="c-last">Last name <span class="req">*</span></label><input id="c-last" name="lastName" value="${esc(c.lastName)}" autocomplete="off"></div>
        <div class="field"><label for="c-nick">Nick name</label><input id="c-nick" name="nickName" value="${esc(c.nickName)}" autocomplete="off"></div>
        <div class="field"><label for="c-age">Age</label><input id="c-age" name="age" type="number" min="16" max="100" inputmode="numeric" value="${esc(c.age)}"></div>
      </div>
      <div class="field"><label for="c-mob">Mobile number <span class="req">*</span></label><input id="c-mob" name="mobile" type="tel" inputmode="numeric" value="${esc(c.mobile)}" autocomplete="off" placeholder="10-digit mobile"></div>
      <div class="field"><label for="c-loc">Location <span class="req">*</span></label><input id="c-loc" name="location" value="${esc(c.location)}" list="c-locs" autocomplete="off" placeholder="City or area">
        <datalist id="c-locs">${locations.map(l => `<option value="${esc(l)}">`).join('')}</datalist></div>
      <div class="field"><label for="c-email">Email</label><input id="c-email" name="email" type="email" value="${esc(c.email)}" autocomplete="off"></div>
      <div class="field"><label for="c-pref">Tattoo preferences</label><textarea id="c-pref" name="preferences" rows="2" placeholder="Styles, placements, colour or black & grey…">${esc(c.preferences)}</textarea></div>
      <div class="field"><label for="c-notes">Consultation notes</label><textarea id="c-notes" name="notes" rows="3" placeholder="Skin type, allergies, ideas discussed…">${esc(c.notes)}</textarea></div>
    </form>`,
    footer: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" type="submit" form="clientForm">${id ? 'Save changes' : 'Add client'}</button>`,
  });
  const form = $('#clientForm', m.el);
  const checkMobile = () => {
    const dup = findClientByMobile(form.elements.mobile.value, id);
    setFieldError(form, 'mobile', dup
      ? `Already registered to <b>${esc(clientName(dup))}</b>, ${esc(dup.location || 'no location')}. <a href="#/clients/view/${dup.id}" data-close-link>Open profile</a>`
      : '');
    const link = $('[data-close-link]', form); if (link) link.onclick = () => m.close();
    return !dup;
  };
  form.elements.mobile.addEventListener('input', checkMobile);
  form.onsubmit = async e => {
    e.preventDefault();
    const d = formData(form);
    let ok = true;
    for (const [k, label] of [['firstName', 'First name'], ['lastName', 'Last name'], ['location', 'Location']]) {
      setFieldError(form, k, d[k] ? '' : `${label} is required.`); ok &&= !!d[k];
    }
    const mob = normalizeMobile(d.mobile);
    if (!/^[6-9]\d{9}$/.test(mob.slice(-10)) || mob.length < 10 || mob.length > 13) { setFieldError(form, 'mobile', 'Enter a valid 10-digit mobile number.'); ok = false; }
    else if (!checkMobile()) ok = false;
    if (d.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email)) { setFieldError(form, 'email', 'Enter a valid email or leave it empty.'); ok = false; }
    else setFieldError(form, 'email', '');
    if (d.age && (+d.age < 16 || +d.age > 100)) { setFieldError(form, 'age', 'Age must be between 16 and 100.'); ok = false; }
    else setFieldError(form, 'age', '');
    if (!ok) { $('.has-error input', form)?.focus(); return; }
    const saved = await saveClient({ ...(id ? c : {}), ...d });
    m.close();
    toast(id ? 'Client updated' : 'Client added');
    onSaved && onSaved(saved);
  };
  return m;
}
