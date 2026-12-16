import { state, eraseAllData, saveSetting, master, addMasterValue, removeMasterValue, renamePaymentMode, LOCKED_MASTERS } from '../store.js';
import { esc, $, $$, toast, confirmDialog, alertDialog, fmtDate, modal, setFieldError, pageHead, brandMark } from '../ui.js';
import { createBackup, inspectBackup, restoreBackup } from '../backup.js';
import { installPrompt, promptInstall, refreshShell, themePref, setTheme } from '../app.js';
import { hasPin, setPin, removePin, checkPin } from '../lock.js';
import { icon } from '../icons.js';
import { APP_VERSION, RELEASES } from '../version.js';

export async function renderSettings(root) {
  const s = state.settings;
  const section = new URLSearchParams(location.hash.split('?')[1] || '').get('s');
  const lb = s.lastBackup ? new Date(s.lastBackup) : null;
  root.innerHTML = `
    ${pageHead('Settings', { sub: 'Studio profile, business rules, custom lists, appearance, security and your data.', actions: `<a class="version-badge" href="#st-about" data-jump title="Release notes">v${APP_VERSION}</a>` })}
    <div class="settings-grid">
      <nav class="settings-nav" aria-label="Settings sections">
        <a href="#/studio">${icon('building', 15)} Studio profile ${icon('right', 13)}</a>
        <a href="#st-rules" data-jump>${icon('sliders', 15)} Business rules</a>
        <a href="#st-masters" data-jump>${icon('list', 15)} Custom masters</a>
        <a href="#st-look" data-jump>${icon('sun', 15)} Appearance</a>
        <a href="#st-lock" data-jump>${icon('lock', 15)} App lock</a>
        <a href="#st-backup" data-jump>${icon('database', 15)} Backup & restore</a>
        <a href="#st-about" data-jump>${icon('list', 15)} Release notes <span class="version-badge sm">v${APP_VERSION}</span></a>
      </nav>
      <div class="stack">
        <form class="stack" novalidate data-settings>
          <a class="card studio-link" href="#/studio">
            <span class="studio-link-logo">${brandMark(48)}</span>
            <span class="studio-link-text"><b>${esc(s.studioName)}</b><span class="small muted">Studio profile · logo, address, contact, UPI and the text printed on estimate &amp; invoice PDFs</span></span>
            ${icon('right', 18)}
          </a>
          <section class="card settings-section" id="st-rules"><div class="card-head"><div><h2>Business rules</h2><div class="sub">Targets, rates and thresholds used across the dashboard.</div></div></div>
            <div class="form"><div class="grid-2">
              <div class="field"><label for="s-target">Monthly sales target (${esc(s.currency)})</label><input id="s-target" name="monthlyTarget" type="number" min="0" value="${esc(s.monthlyTarget)}"><span class="hint-text">Target line on the revenue chart.</span></div>
              <div class="field"><label for="s-rate">Default daily rate (${esc(s.currency)})</label><input id="s-rate" name="dailyRate" type="number" min="0" value="${esc(s.dailyRate)}"><span class="hint-text">Shown on free calendar days.</span></div>
              <div class="field"><label for="s-wd">Working hours per day</label><input id="s-wd" name="workdayHours" type="number" min="1" max="24" step="0.5" value="${esc(s.workdayHours)}"><span class="hint-text">A day is fully booked when this many hours are taken.</span></div>
              <div class="field"><label for="s-low">Needle low-stock alert at</label><input id="s-low" name="lowStockLevel" type="number" min="0" value="${esc(s.lowStockLevel)}"><span class="hint-text">Unless a needle has its own level.</span></div>
              <div class="field"><label for="s-clow">Colour low-stock alert at (bottles)</label><input id="s-clow" name="colourLowLevel" type="number" min="0" value="${esc(s.colourLowLevel)}"></div>
              <div class="field"><label for="s-cur">Currency symbol</label><input id="s-cur" name="currency" value="${esc(s.currency)}" maxlength="4"></div>
              <div class="field"><label for="s-aunit">Tattoo area unit</label><select id="s-aunit" name="areaUnit">${['sq. in', 'sq. cm'].map(u => `<option ${(s.areaUnit || 'sq. in') === u ? 'selected' : ''}>${u}</option>`).join('')}</select><span class="hint-text">Used by the estimate calculator on new works.</span></div>
              <div class="field"><label for="s-arate">Default rate per area (${esc(s.currency)})</label><input id="s-arate" name="areaRate" type="number" min="0" value="${esc(+s.areaRate || '')}" placeholder="e.g. 500"><span class="hint-text">Fills Rate per area on new works; change it per work.</span></div>
            </div></div></section>
          <div class="form-actions"><button class="btn btn-primary" type="submit">Save settings</button></div>
        </form>


        <section class="card settings-section" id="st-masters"><div class="card-head"><div><h2>Custom masters</h2><div class="sub">Lists used in the Works, Accessories, Expenses and Reports screens. Removing a value does not change records that already use it.</div></div></div>
          <div class="masters" data-masters></div></section>

        <section class="card settings-section" id="st-look"><div class="card-head"><div><h2>Appearance</h2><div class="sub">Saved on this device.</div></div></div>
          <div class="theme-pick" role="radiogroup" aria-label="Theme">${[['light', 'Studio Light', 'Warm stone, charcoal & bronze'], ['dark', 'Ember Dark', 'Warm black, ember orange'], ['system', 'Match device', 'Follows the phone or PC setting']].map(([k, l, d]) =>
            `<label class="theme-opt t-${k}"><input type="radio" name="theme" value="${k}" ${themePref() === k ? 'checked' : ''}><span><i class="theme-sw"></i><b>${l}</b><small>${d}</small></span></label>`).join('')}</div></section>

        <section class="card settings-section" id="st-lock"><div class="card-head"><div><h2>App lock (PIN)</h2><div class="sub">Keeps people out of the app on a shared device. It does not encrypt the data.</div></div>
          <span class="pill ${hasPin() ? 'ok' : 'neutral'}">${hasPin() ? 'On' : 'Off'}</span></div>
          <p>${hasPin() ? 'The app asks for the PIN when it opens' + (+s.lockMinutes ? ` and after ${s.lockMinutes} minute(s) in the background.` : ' and whenever you switch back to it.') : 'Anyone holding this device can open the app.'}</p>
          <div class="form-actions left">
            <button class="btn btn-primary" data-setpin>${hasPin() ? 'Change PIN' : 'Set a PIN'}</button>
            ${hasPin() ? '<button class="btn btn-danger-ghost" data-rmpin>Turn off PIN</button>' : ''}
            <label class="small muted" style="display:flex;gap:8px;align-items:center">Lock again after
              <select data-lockmin style="width:auto">${[0, 1, 5, 15, 30, 60].map(m => `<option value="${m}" ${+s.lockMinutes === m ? 'selected' : ''}>${m ? m + ' min' : 'immediately'}</option>`).join('')}</select> in background</label>
          </div>
          <p class="small muted" style="margin-top:10px">Forgot the PIN? The only way back in is to erase this device's data and restore a backup.</p></section>

        <section class="card settings-section" id="st-backup"><div class="card-head"><div><h2>Backup & restore</h2><div class="sub">All data lives only on this device. Back up regularly.</div></div>
          <span class="pill ${lb && Date.now() - lb < 7 * 864e5 ? 'ok' : 'warn'}">${lb ? `Last backup ${fmtDate(lb.toISOString().slice(0, 10))}` : 'Never backed up'}</span></div>
          <p>The backup file holds every client, work, payment, image, needle, colour, expense and setting. Keep it on Google Drive, email or a PC. Your PIN is never included.</p>
          <p class="small muted">${state.clients.length} clients · ${state.works.length} works · ${state.inventory.length} needles & colours · ${state.expenses.length} expenses</p>
          <div class="form-actions left">
            <button class="btn btn-primary" data-backup>${icon('download', 15)} Create backup file</button>
            <label class="btn">${icon('upload', 15)} Restore from backup…<input type="file" accept=".tsbak,.json,application/octet-stream" hidden data-restore></label>
            <button class="btn btn-danger-ghost" data-erase>${icon('trash', 15)} Erase all data</button>
          </div>
          <div id="storageInfo" class="small muted" style="margin-top:10px"></div></section>


        ${aboutCard()}

        <section class="card" id="installCard" ${installPrompt() ? '' : 'hidden'}><div class="card-head"><h2>Install app</h2></div>
          <p>Install ${esc(s.studioName)} on this device so it opens like a normal app and works offline.</p>
          <button class="btn btn-primary" data-install>Install</button></section>
      </div>
    </div>`;

  $$('[data-jump]', root).forEach(a => a.onclick = e => { e.preventDefault(); $(a.getAttribute('href'), root).scrollIntoView({ behavior: 'smooth' }); });
  if (section) { history.replaceState(null, '', '#/settings'); setTimeout(() => $(`#st-${section}`, root)?.scrollIntoView({ behavior: 'smooth' }), 60); }

  $('[data-settings]', root).onsubmit = async e => {
    e.preventDefault();
    const f = e.target.elements;
    const wd = +f.workdayHours.value;
    if (!(wd >= 1 && wd <= 24)) return setFieldError(e.target, 'workdayHours', 'Enter 1 to 24 hours.');
    setFieldError(e.target, 'workdayHours', '');
    await saveSetting('currency', f.currency.value.trim());
    await saveSetting('monthlyTarget', Math.max(0, +f.monthlyTarget.value || 0));
    await saveSetting('dailyRate', Math.max(0, +f.dailyRate.value || 0));
    await saveSetting('areaUnit', f.areaUnit.value === 'sq. cm' ? 'sq. cm' : 'sq. in');
    await saveSetting('areaRate', Math.max(0, +f.areaRate.value || 0));
    await saveSetting('workdayHours', wd);
    await saveSetting('colourLowLevel', Math.max(0, +f.colourLowLevel.value || 0));
    await saveSetting('lowStockLevel', Math.max(0, +f.lowStockLevel.value || 0));
    refreshShell();
    toast('Settings saved');
  };


  paintMasters($('[data-masters]', root));

  $$('input[name=theme]', root).forEach(r => r.onchange = () => setTheme(r.value));

  $('[data-lockmin]', root).onchange = async e => { await saveSetting('lockMinutes', +e.target.value); toast('Saved'); renderSettings(root); };
  $('[data-setpin]', root).onclick = () => pinDialog(() => renderSettings(root));
  const rm = $('[data-rmpin]', root);
  if (rm) rm.onclick = () => pinDialog(() => renderSettings(root), true);

  $('[data-backup]', root).onclick = async e => {
    const btn = e.currentTarget; btn.disabled = true; btn.textContent = 'Preparing…';
    try {
      const r = await createBackup();
      if (r) { toast(`Backup saved (${(r.size / 1048576).toFixed(2)} MB)`); renderSettings(root); refreshShell(); return; }
    } catch (err) { alertDialog('Backup failed', err.message); }
    btn.disabled = false; btn.innerHTML = `${icon('download', 15)} Create backup file`;
  };

  $('[data-restore]', root).onchange = async e => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    let info;
    try { info = await inspectBackup(file); }
    catch (err) { return alertDialog('Cannot restore', err instanceof SyntaxError ? 'The file is not a valid backup.' : err.message); }
    const c = info.counts || {};
    const ok = await confirmDialog(
      `Restore the backup from ${new Date(info.createdAt).toLocaleString('en-IN')}? It contains ${c.clients || 0} clients and ${c.works || 0} works. ALL data currently on this device will be replaced.`,
      { okText: 'Replace & restore', title: 'Restore backup' });
    if (!ok) return;
    try {
      const n = await restoreBackup(file);
      toast(`Restored ${n} records`);
      renderSettings(root); refreshShell();
    } catch (err) { alertDialog('Restore failed', err.message); }
  };


  $('[data-erase]', root).onclick = () => {
    const m = modal({
      title: 'Erase all data',
      body: `<p>This permanently deletes every client, work, payment, image, needle, colour, expense and setting on this device. It cannot be undone. Create a backup first if you may need any of it.</p>
        <p class="small muted">${state.clients.length} clients · ${state.works.length} works · ${state.inventory.length} needles & colours · ${state.expenses.length} expenses will be deleted. The app-lock PIN is kept.</p>
        <div class="field"><label for="erase-word">Type <b>ERASE</b> to confirm</label><input id="erase-word" data-erase-word autocomplete="off" autocapitalize="characters" spellcheck="false"></div>`,
      footer: `<button class="btn" data-close>Cancel</button><button class="btn btn-danger" data-erase-ok disabled>Erase everything</button>`,
    });
    const word = $('[data-erase-word]', m.el), ok = $('[data-erase-ok]', m.el);
    word.oninput = () => { ok.disabled = word.value.trim().toUpperCase() !== 'ERASE'; };
    word.focus();
    ok.onclick = async () => {
      ok.disabled = true; ok.textContent = 'Erasing…';
      try { await eraseAllData(); m.close(); toast('All data erased'); renderSettings(root); refreshShell(); }
      catch (err) { m.close(); alertDialog('Erase failed', err.message); }
    };
  };

  const inst = $('[data-install]', root);
  if (inst) inst.onclick = async () => { await promptInstall(); $('#installCard', root).hidden = true; };

  if (navigator.storage && navigator.storage.estimate) {
    const est = await navigator.storage.estimate();
    const persisted = navigator.storage.persisted ? await navigator.storage.persisted() : false;
    const el = $('#storageInfo', root);
    if (el) el.textContent = `Storage used: ${(est.usage / 1048576).toFixed(1)} MB · Protected from automatic clean-up: ${persisted ? 'yes' : 'no'}`;
  }
}

const MASTERS = [
  ['tattooCategories', 'Tattoo categories', 'e.g. Dotwork Tattoo'],
  ['expenseCategories', 'Expense categories', 'e.g. Internet / Wi-Fi'],
  ['needleConfigs', 'Needle configurations', 'e.g. CM'],
  ['needleGauges', 'Needle gauges', 'e.g. 07'],
  ['needleCounts', 'Needle counts', 'e.g. 18'],
  ['paymentModes', 'Payment methods', 'e.g. Card, Bank Transfer'],
];
const LOCK_NOTE = { expenseCategories: 'Built in: it has its own form and summary', paymentModes: 'Built in payment method' };

/** Chip lists with remove buttons and an add box, one per master list. */
function paintMasters(host) {
  host.innerHTML = MASTERS.map(([key, label, ph]) => {
    const locked = LOCKED_MASTERS[key] || [], list = master(key);
    return `<div class="master" data-key="${key}">
      <div class="master-head"><b>${label}</b><span class="small muted">${list.length}</span></div>
      <div class="master-chips">${list.map(v => `<span class="mchip">${esc(v)}${locked.includes(v) ? `<span class="mlock" title="${LOCK_NOTE[key] || 'Built in'}">${icon('lock', 12)}</span>`
        : (key === 'paymentModes' ? `<button type="button" class="mchip-edit" aria-label="Rename ${esc(v)}" data-ren="${esc(v)}">${icon('edit', 12)}</button>` : '')
          + (list.length > 1 ? `<button type="button" aria-label="Remove ${esc(v)}" data-rm="${esc(v)}">${icon('x', 13)}</button>` : '')}</span>`).join('')}</div>
      <form class="master-add" novalidate><input name="v" placeholder="${ph}" aria-label="Add to ${label}" autocomplete="off" maxlength="${key.startsWith('needle') ? 4 : 40}"><button class="btn btn-sm" type="submit">${icon('plus', 14)} ${key === 'paymentModes' ? 'Add Payment Method' : 'Add'}</button></form>
    </div>`;
  }).join('');
  $$('.master', host).forEach(box => {
    const key = box.dataset.key;
    $$('[data-rm]', box).forEach(b => b.onclick = async () => { await removeMasterValue(key, b.dataset.rm); toast(`“${b.dataset.rm}” removed`); paintMasters(host); });
    $$('[data-ren]', box).forEach(b => b.onclick = () => renameModeDialog(b.dataset.ren, () => paintMasters(host)));
    $('form', box).onsubmit = async e => {
      e.preventDefault();
      let v = e.target.elements.v.value.trim();
      if (!v) return;
      if (key === 'needleGauges' || key === 'needleCounts') {
        if (!/^\d{1,2}$/.test(v)) return toast('Use a 1–2 digit number', 'err');
        v = v.padStart(2, '0');
      }
      if (key === 'needleConfigs') v = v.toUpperCase();
      const had = master(key).find(x => x.toLowerCase() === v.toLowerCase());
      if (had) { toast(`“${had}” is already in the list`); return; }
      const saved = await addMasterValue(key, v);
      toast(`“${saved}” added`); paintMasters(host);
      $(`[data-key="${key}"] input`, host)?.focus();
    };
  });
}

/** Rename a custom payment method; payments already recorded with it follow the new name. */
function renameModeDialog(from, done) {
  const m = modal({
    title: 'Rename payment method',
    body: `<form class="form" data-f novalidate><div class="field"><label for="pm-name">Name</label><input id="pm-name" name="name" value="${esc(from)}" maxlength="40" autocomplete="off"></div>
      <p class="small muted">Payments and expenses already recorded as “${esc(from)}” are renamed too.</p></form>`,
    footer: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" data-ok>${icon('check', 15)} Save</button>`,
  });
  const f = $('[data-f]', m.el), input = f.elements.name;
  input.focus(); input.select();
  const save = async () => {
    const to = input.value.trim();
    if (!to) return setFieldError(f, 'name', 'Enter a name');
    try { const saved = await renamePaymentMode(from, to); m.close(); if (saved !== from) toast(`Renamed to “${saved}”`); done(); }
    catch (err) { setFieldError(f, 'name', err.message); }
  };
  $('[data-ok]', m.el).onclick = save;
  f.onsubmit = e => { e.preventDefault(); save(); };
}

/** Set / change / remove the PIN. Changing or removing needs the current PIN. */
function pinDialog(done, removing = false) {
  const needOld = hasPin();
  const m = modal({
    title: removing ? 'Turn off PIN' : needOld ? 'Change PIN' : 'Set a PIN',
    body: `<form class="form" id="pinForm" novalidate>
      ${needOld ? `<div class="field"><label for="p-old">Current PIN</label><input id="p-old" name="old" type="password" inputmode="numeric" maxlength="6" autocomplete="off"></div>` : ''}
      ${removing ? '' : `<div class="field"><label for="p-new">New PIN (4–6 digits)</label><input id="p-new" name="pin" type="password" inputmode="numeric" maxlength="6" autocomplete="off"></div>
      <div class="field"><label for="p-rep">Repeat new PIN</label><input id="p-rep" name="rep" type="password" inputmode="numeric" maxlength="6" autocomplete="off"></div>`}
    </form>`,
    footer: `<button class="btn" data-close>Cancel</button><button class="btn ${removing ? 'btn-danger' : 'btn-primary'}" type="submit" form="pinForm">${removing ? 'Turn off' : 'Save PIN'}</button>`,
  });
  const f = $('#pinForm', m.el);
  f.onsubmit = async e => {
    e.preventDefault();
    const el = f.elements;
    if (needOld) {
      const ok = await checkPin(el.old.value);
      setFieldError(f, 'old', ok ? '' : 'Current PIN is wrong.');
      if (!ok) return;
    }
    if (removing) { await removePin(); m.close(); toast('PIN turned off'); done(); return; }
    const pin = el.pin.value;
    if (!/^\d{4,6}$/.test(pin)) return setFieldError(f, 'pin', 'Use 4 to 6 digits.');
    setFieldError(f, 'pin', '');
    if (pin !== el.rep.value) return setFieldError(f, 'rep', 'The two PINs do not match.');
    await setPin(pin);
    m.close(); toast('PIN saved'); done();
  };
}

/** Version badge and changelog, newest release first (open). */
function aboutCard() {
  return `<section class="card settings-section" id="st-about"><div class="card-head"><div><h2>About &amp; release notes</h2><div class="sub">VICEROY TATTOOS studio app · installed version</div></div><span class="version-badge">v${APP_VERSION}</span></div>
    <div class="releases">${RELEASES.map((r, i) => `<details class="release" ${i === 0 ? 'open' : ''}>
      <summary><span class="version-badge ${i ? 'old' : ''}">v${r.version}</span><b>${esc(r.title)}</b><span class="small muted">${fmtDate(r.date)}${i === 0 ? ' · current' : ''}</span></summary>
      <ul>${r.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul></details>`).join('')}</div></section>`;
}
