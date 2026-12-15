// PIN lock screen. The PIN is stored only as a salted SHA-256 hash on this device.
// Note: this keeps casual users out of the app; it does not encrypt the stored data.
import { state, saveSetting } from './store.js';
import { db, STORES } from './db.js';
import { $, $$, confirmDialog } from './ui.js';
import { logoMark } from './icons.js';

let locked = false;
let hiddenAt = null;

export const hasPin = () => !!state.settings.pinHash;

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function checkPin(pin) {
  return hasPin() && (await sha256(state.settings.pinSalt + ':' + pin)) === state.settings.pinHash;
}

export async function setPin(pin) {
  const salt = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
  await saveSetting('pinSalt', salt);
  await saveSetting('pinLength', pin.length);
  await saveSetting('pinHash', await sha256(salt + ':' + pin));
}

export async function removePin() {
  await saveSetting('pinHash', null);
  await saveSetting('pinSalt', null);
  await saveSetting('pinLength', null);
}

/** Show the lock screen; resolves once the right PIN is entered. */
export function lockNow() {
  if (!hasPin() || locked) return Promise.resolve();
  locked = true;
  $$('.modal-backdrop').forEach(m => m.remove());
  const len = +state.settings.pinLength || 4;
  return new Promise(resolve => {
    const el = document.createElement('div');
    el.className = 'lock';
    el.innerHTML = `
      <div class="lock-box">
        ${logoMark(64)}
        <h2>${state.settings.studioName}</h2>
        <p class="muted">Enter your PIN</p>
        <div class="pin-dots" aria-hidden="true"></div>
        <input class="pin-input" type="password" inputmode="numeric" autocomplete="off" maxlength="6" aria-label="PIN">
        <div class="pin-err" role="alert"></div>
        <div class="keypad">${[1, 2, 3, 4, 5, 6, 7, 8, 9, '', 0, '⌫'].map(k =>
          k === '' ? '<span></span>' : `<button type="button" data-k="${k}">${k}</button>`).join('')}</div>
        <button type="button" class="link-btn" data-forgot>Forgot PIN?</button>
      </div>`;
    document.body.appendChild(el);
    document.body.classList.add('is-locked');
    const input = $('.pin-input', el), dots = $('.pin-dots', el), err = $('.pin-err', el);
    let fails = 0, blockedUntil = 0;
    const paint = () => { dots.innerHTML = Array.from({ length: len }, (_, i) => `<i class="${i < input.value.length ? 'on' : ''}"></i>`).join(''); };
    const tryPin = async () => {
      if (Date.now() < blockedUntil) { input.value = ''; paint(); return; }
      if (input.value.length < len) return;
      if (await checkPin(input.value)) {
        el.remove(); document.body.classList.remove('is-locked'); locked = false; resolve(); return;
      }
      fail();
    };
    const fail = () => {
      fails++; input.value = ''; paint();
      el.querySelector('.lock-box').classList.add('shake'); setTimeout(() => el.querySelector('.lock-box')?.classList.remove('shake'), 400);
      if (fails % 5 === 0) {
        blockedUntil = Date.now() + 30000;
        err.textContent = 'Too many wrong attempts. Try again in 30 seconds.';
        setTimeout(() => { err.textContent = ''; }, 30000);
      } else err.textContent = 'Wrong PIN';
    };
    input.maxLength = len;
    input.addEventListener('input', () => { input.value = input.value.replace(/\D/g, '').slice(0, len); if (Date.now() >= blockedUntil) err.textContent = ''; paint(); tryPin(); });
    $$('[data-k]', el).forEach(b => b.onclick = () => {
      const k = b.dataset.k;
      input.value = k === '⌫' ? input.value.slice(0, -1) : (input.value + k).slice(0, len);
      input.dispatchEvent(new Event('input'));
    });
    $('[data-forgot]', el).onclick = async () => {
      const ok = await confirmDialog('The PIN cannot be recovered. The only way in is to ERASE ALL DATA on this device and then restore your latest backup file. Erase everything now?', { okText: 'Erase all data' });
      if (!ok) return;
      const sure = await confirmDialog('This permanently deletes every client, work, image, needle, colour and expense on this device. Continue?', { okText: 'Yes, erase' });
      if (!sure) return;
      for (const s of STORES) await db.clear(s);
      location.hash = '#/settings'; location.reload();
    };
    paint();
    setTimeout(() => input.focus(), 50);
  });
}

/** Lock again after the app has been in the background for the configured minutes. */
export function initAutoLock() {
  document.addEventListener('visibilitychange', () => {
    if (!hasPin()) return;
    if (document.hidden) hiddenAt = Date.now();
    else if (hiddenAt && Date.now() - hiddenAt >= (+state.settings.lockMinutes || 0) * 60000) lockNow();
  });
}
