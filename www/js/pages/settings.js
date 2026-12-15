import { state, saveSetting, hasDemo, removeDemo, loadAll } from '../store.js';
import { esc, $, $$, toast, confirmDialog, alertDialog, fmtDate, modal, setFieldError, pageHead, brandMark } from '../ui.js';
import { createBackup, inspectBackup, restoreBackup } from '../backup.js';
import { installPrompt, promptInstall, refreshShell } from '../app.js';
import { hasPin, setPin, removePin, checkPin } from '../lock.js';
import { icon } from '../icons.js';

export async function renderSettings(root) {
  const s = state.settings;
  const section = new URLSearchParams(location.hash.split('?')[1] || '').get('s');
  const lb = s.lastBackup ? new Date(s.lastBackup) : null;
  root.innerHTML = `
    ${pageHead('Settings', { sub: 'Studio profile, business rules, security and your data.' })}
    <div class="settings-grid">
      <nav class="settings-nav" aria-label="Settings sections">
        <a href="#st-studio" data-jump>${icon('home', 15)} Studio profile</a>
        <a href="#st-rules" data-jump>${icon('sliders', 15)} Business rules</a>
        <a href="#st-lock" data-jump>${icon('lock', 15)} App lock</a>
        <a href="#st-backup" data-jump>${icon('database', 15)} Backup & restore</a>
        <a href="#st-data" data-jump>${icon('sparkles', 15)} Demo data</a>
      </nav>
      <div class="stack">
        <form class="stack" novalidate data-settings>
          <section class="card settings-section" id="st-studio"><div class="card-head"><div><h2>Studio profile</h2><div class="sub">Shown in the app, on estimates and on invoices.</div></div></div>
            <div class="form">
              <div class="field"><span class="lbl">Studio logo</span>
                <div class="logo-pick">
                  <div class="logo-prev" data-logo-prev>${brandMark(72)}</div>
                  <div class="logo-acts">
                    <div class="form-actions left">
                      <label class="btn btn-sm">${icon('upload', 15)} ${s.logo ? 'Change logo' : 'Upload logo'}<input type="file" accept="image/png,image/jpeg" hidden data-logo-file></label>
                      <button type="button" class="btn btn-sm btn-danger-ghost" data-logo-rm ${s.logo ? '' : 'disabled title="No logo uploaded yet"'}>${icon('trash', 15)} Remove logo</button>
                    </div>
                    <span class="hint-text">PNG or JPEG. A square image works best; PNG keeps a transparent background. Shown in the app, on estimates, invoices and the lock screen.</span>
                  </div>
                </div>
              </div>
              <div class="grid-2">
                <div class="field"><label for="s-name">Studio name</label><input id="s-name" name="studioName" value="${esc(s.studioName)}"></div>
                <div class="field"><label for="s-owner">Your name</label><input id="s-owner" name="ownerName" value="${esc(s.ownerName)}"></div>
                <div class="field"><label for="s-phone">Studio phone</label><input id="s-phone" name="studioPhone" type="tel" value="${esc(s.studioPhone)}"></div>
                <div class="field"><label for="s-cc">WhatsApp country code</label><input id="s-cc" name="waCountryCode" inputmode="numeric" value="${esc(s.waCountryCode)}" maxlength="4"></div>
              </div>
              <div class="field"><label for="s-addr">Studio address (printed on invoices)</label><textarea id="s-addr" name="studioAddress" rows="2">${esc(s.studioAddress)}</textarea></div>
            </div></section>
          <section class="card settings-section" id="st-rules"><div class="card-head"><div><h2>Business rules</h2><div class="sub">Targets, rates and thresholds used across the dashboard.</div></div></div>
            <div class="form"><div class="grid-2">
              <div class="field"><label for="s-target">Monthly sales target (${esc(s.currency)})</label><input id="s-target" name="monthlyTarget" type="number" min="0" value="${esc(s.monthlyTarget)}"><span class="hint-text">Target line on the revenue chart.</span></div>
              <div class="field"><label for="s-rate">Default daily rate (${esc(s.currency)})</label><input id="s-rate" name="dailyRate" type="number" min="0" value="${esc(s.dailyRate)}"><span class="hint-text">Shown on free calendar days.</span></div>
              <div class="field"><label for="s-wd">Working hours per day</label><input id="s-wd" name="workdayHours" type="number" min="1" max="24" step="0.5" value="${esc(s.workdayHours)}"><span class="hint-text">A day is fully booked when this many hours are taken.</span></div>
              <div class="field"><label for="s-low">Needle low-stock alert at</label><input id="s-low" name="lowStockLevel" type="number" min="0" value="${esc(s.lowStockLevel)}"><span class="hint-text">Unless a needle has its own level.</span></div>
              <div class="field"><label for="s-clow">Colour low-stock alert at (bottles)</label><input id="s-clow" name="colourLowLevel" type="number" min="0" value="${esc(s.colourLowLevel)}"></div>
              <div class="field"><label for="s-cur">Currency symbol</label><input id="s-cur" name="currency" value="${esc(s.currency)}" maxlength="4"></div>
            </div></div></section>
          <div class="form-actions"><button class="btn btn-primary" type="submit">Save settings</button></div>
        </form>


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
          </div>
          <div id="storageInfo" class="small muted" style="margin-top:10px"></div></section>

        <section class="card settings-section" id="st-data"><div class="card-head"><div><h2>Demonstration data</h2><div class="sub">Explore INKHOUSE with realistic sample records.</div></div>
          ${hasDemo() ? '<span class="pill" style="background:var(--info-soft);color:var(--info)">Loaded</span>' : ''}</div>
          <p>Sample clients, works, needles, colours and expenses. Every sample record is tagged <span class="tag-demo" style="margin:0">Demo</span>, and invoices say they are not real transactions. Your own records are never touched.</p>
          <div class="form-actions left">
            ${hasDemo() ? `<button class="btn btn-danger-ghost" data-rmdemo>${icon('trash', 15)} Remove demo data</button>` : `<button class="btn btn-primary" data-demo>${icon('sparkles', 15)} Load demo data</button>`}
          </div></section>

        <section class="card" id="installCard" ${installPrompt() ? '' : 'hidden'}><div class="card-head"><h2>Install app</h2></div>
          <p>Install INKHOUSE on this device so it opens like a normal app and works offline.</p>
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
    await saveSetting('studioName', f.studioName.value.trim() || 'INKHOUSE');
    await saveSetting('ownerName', f.ownerName.value.trim() || 'Studio Owner');
    await saveSetting('studioPhone', f.studioPhone.value.trim());
    await saveSetting('studioAddress', f.studioAddress.value.trim());
    await saveSetting('currency', f.currency.value.trim());
    await saveSetting('waCountryCode', f.waCountryCode.value.replace(/\D/g, ''));
    await saveSetting('monthlyTarget', Math.max(0, +f.monthlyTarget.value || 0));
    await saveSetting('dailyRate', Math.max(0, +f.dailyRate.value || 0));
    await saveSetting('workdayHours', wd);
    await saveSetting('colourLowLevel', Math.max(0, +f.colourLowLevel.value || 0));
    await saveSetting('lowStockLevel', Math.max(0, +f.lowStockLevel.value || 0));
    refreshShell();
    toast('Settings saved');
  };


  $('[data-logo-file]', root).onchange = async e => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg'].includes(file.type)) return alertDialog('Unsupported file', 'Choose a PNG or JPEG image.');
    if (file.size > 10 * 1048576) return alertDialog('File too large', 'Choose an image under 10 MB.');
    try {
      await saveSetting('logo', await logoDataURL(file));
      toast('Logo saved'); refreshShell(); renderSettings(root);
    } catch { alertDialog('Could not read the image', 'Try another PNG or JPEG file.'); }
  };
  $('[data-logo-rm]', root).onclick = async () => {
    if (!s.logo) return;
    if (!(await confirmDialog('Remove the studio logo? The default INKHOUSE mark will be shown instead. You can upload a logo again at any time.', { okText: 'Remove logo', title: 'Remove logo' }))) return;
    await saveSetting('logo', null); toast('Logo removed'); refreshShell(); renderSettings(root);
  };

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

  const demo = $('[data-demo]', root);
  if (demo) demo.onclick = async () => {
    demo.disabled = true;
    const { loadDemo } = await import('../demo.js');
    try {
      await loadDemo(p => { demo.textContent = `Loading… ${p}%`; });
      await loadAll();
      toast('Demo data loaded');
      location.hash = '#/home';
    } catch (err) { console.error(err); alertDialog('Could not load demo data', err.message); demo.disabled = false; }
  };
  const rmDemo = $('[data-rmdemo]', root);
  if (rmDemo) rmDemo.onclick = async () => {
    if (!(await confirmDialog('Remove all demonstration records? Your own records are kept.', { okText: 'Remove demo data' }))) return;
    await removeDemo(); await loadAll();
    toast('Demo data removed'); renderSettings(root); refreshShell();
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
