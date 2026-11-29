import { state, saveSetting } from '../store.js';
import { esc, $, toast, confirmDialog, alertDialog, fmtDate, modal, setFieldError } from '../ui.js';
import { createBackup, inspectBackup, restoreBackup } from '../backup.js';
import { installPrompt, promptInstall } from '../app.js';
import { hasPin, setPin, removePin, checkPin } from '../lock.js';

export async function renderSettings(root) {
  const s = state.settings;
  const lb = s.lastBackup ? new Date(s.lastBackup) : null;
  root.innerHTML = `
    <div class="page-head"><h1>Settings &amp; Backup</h1></div>

    <section class="card"><h2>Backup &amp; Restore</h2>
      <p>All data is stored <b>only on this device</b>. Make a backup regularly and keep the file somewhere safe
        (Google Drive, email, PC). Images are included in the backup. Your PIN is not.</p>
      <p class="small muted">Last backup: ${lb ? `${fmtDate(lb.toISOString().slice(0, 10))} ${lb.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}` : 'never'}
        · ${state.clients.length} clients · ${state.works.length} works · ${state.needles.length} needles · ${state.colours.length} colours</p>
      <div class="form-actions left">
        <button class="btn btn-primary" data-backup>⬇ Create backup file</button>
        <label class="btn">⬆ Restore from backup…<input type="file" accept=".tsbak,.json,application/octet-stream" hidden data-restore></label>
      </div>
      <div id="storageInfo" class="small muted"></div>
    </section>

    <section class="card"><h2>App lock (PIN)</h2>
      <p>${hasPin() ? '🔒 PIN lock is <b>on</b>. The app asks for the PIN when it opens' + (+s.lockMinutes ? ` and after ${s.lockMinutes} minute(s) in the background.` : ' and whenever you switch back to it.')
        : 'PIN lock is <b>off</b>. Anyone holding this device can open the app.'}</p>
      <div class="form-actions left">
        <button class="btn btn-primary" data-setpin>${hasPin() ? 'Change PIN' : 'Set a PIN'}</button>
        ${hasPin() ? '<button class="btn btn-danger-ghost" data-rmpin>Turn off PIN</button>' : ''}
        <label class="small">Lock again after
          <select data-lockmin>${[0, 1, 5, 15, 30, 60].map(m => `<option value="${m}" ${+s.lockMinutes === m ? 'selected' : ''}>${m ? m + ' min' : 'immediately'}</option>`).join('')}</select>
          in background</label>
      </div>
      <p class="small muted">If you forget the PIN, the only way back in is to erase the data on this device and restore a backup.</p>
    </section>

    <section class="card"><h2>Studio settings</h2>
      <form class="form" novalidate data-settings>
        <div class="grid-4">
          <div class="field"><label for="s-name">Studio name</label><input id="s-name" name="studioName" value="${esc(s.studioName)}"></div>
          <div class="field"><label for="s-phone">Studio phone</label><input id="s-phone" name="studioPhone" type="tel" value="${esc(s.studioPhone)}"></div>
          <div class="field"><label for="s-cur">Currency symbol</label><input id="s-cur" name="currency" value="${esc(s.currency)}" maxlength="4"></div>
          <div class="field"><label for="s-cc">WhatsApp country code</label><input id="s-cc" name="waCountryCode" inputmode="numeric" value="${esc(s.waCountryCode)}" maxlength="4"></div>
        </div>
        <div class="field"><label for="s-addr">Studio address (printed on receipts)</label><textarea id="s-addr" name="studioAddress" rows="2">${esc(s.studioAddress)}</textarea></div>
        <div class="grid-4">
          <div class="field"><label for="s-target">Monthly sales target</label><input id="s-target" name="monthlyTarget" type="number" min="0" value="${esc(s.monthlyTarget)}"></div>
          <div class="field"><label for="s-rate">Default daily rate</label><input id="s-rate" name="dailyRate" type="number" min="0" value="${esc(s.dailyRate)}"></div>
          <div class="field"><label for="s-low">Low needle stock alert at</label><input id="s-low" name="lowStockLevel" type="number" min="0" value="${esc(s.lowStockLevel)}"></div>
        </div>
        <p class="small muted">Monthly target → target line on the Home chart. Daily rate → shown on free days in the bookings calendar. Low stock → alert on Home when a needle's stock is at or below this.</p>
        <div class="form-actions"><button class="btn btn-primary" type="submit">Save settings</button></div>
      </form>
    </section>

    <section class="card" id="installCard" ${installPrompt() ? '' : 'hidden'}><h2>Install app</h2>
      <p>Install Tattoo Studio ERP on this device so it opens like a normal app and works offline.</p>
      <button class="btn btn-primary" data-install>Install</button></section>`;

  $('[data-settings]', root).onsubmit = async e => {
    e.preventDefault();
    const f = e.target.elements;
    await saveSetting('studioName', f.studioName.value.trim() || 'Tattoo Studio');
    await saveSetting('studioPhone', f.studioPhone.value.trim());
    await saveSetting('studioAddress', f.studioAddress.value.trim());
    await saveSetting('currency', f.currency.value.trim());
    await saveSetting('waCountryCode', f.waCountryCode.value.replace(/\D/g, ''));
    await saveSetting('monthlyTarget', Math.max(0, +f.monthlyTarget.value || 0));
    await saveSetting('dailyRate', Math.max(0, +f.dailyRate.value || 0));
    await saveSetting('lowStockLevel', Math.max(0, +f.lowStockLevel.value || 0));
    document.querySelectorAll('[data-studio]').forEach(el => { el.textContent = state.settings.studioName; });
    toast('Settings saved');
  };

  $('[data-lockmin]', root).onchange = async e => { await saveSetting('lockMinutes', +e.target.value); toast('Saved'); renderSettings(root); };
  $('[data-setpin]', root).onclick = () => pinDialog(() => renderSettings(root));
  const rm = $('[data-rmpin]', root);
  if (rm) rm.onclick = () => pinDialog(() => renderSettings(root), true);

  $('[data-backup]', root).onclick = async e => {
    const btn = e.currentTarget; btn.disabled = true; btn.textContent = 'Preparing…';
    try {
      const r = await createBackup();
      if (r) { toast(`Backup saved (${(r.size / 1048576).toFixed(2)} MB)`); renderSettings(root); }
    } catch (err) { alertDialog('Backup failed', err.message); }
    finally { btn.disabled = false; btn.textContent = '⬇ Create backup file'; }
  };

  $('[data-restore]', root).onchange = async e => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    let info;
    try { info = await inspectBackup(file); }
    catch (err) { return alertDialog('Cannot restore', err instanceof SyntaxError ? 'The file is not a valid backup.' : err.message); }
    const c = info.counts || {};
    const ok = await confirmDialog(
      `Restore backup from ${new Date(info.createdAt).toLocaleString('en-IN')}? It contains ${c.clients || 0} clients and ${c.works || 0} works. ` +
      `ALL data currently on this device will be replaced.`, { okText: 'Replace & restore' });
    if (!ok) return;
    try {
      const n = await restoreBackup(file);
      document.querySelectorAll('[data-studio]').forEach(el => { el.textContent = state.settings.studioName; });
      toast(`Restored ${n} records`);
      renderSettings(root);
    } catch (err) { alertDialog('Restore failed', err.message); }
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
