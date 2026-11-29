// In-memory cache over IndexedDB. Full-size tattoo images live in the
// separate "images" store and are loaded only when needed.
import { db, uid } from './db.js';

export const state = {
  clients: [],
  works: [],
  needles: [],
  colours: [],
  settings: {},
};

export const DEFAULT_SETTINGS = {
  studioName: 'Tattoo Studio',
  currency: '₹',
  monthlyTarget: 50000,
  dailyRate: 2500,
  lastBackup: null,
  lowStockLevel: 5,
  studioAddress: '',
  studioPhone: '',
  waCountryCode: '91',
  receiptSeq: 0,
  lockMinutes: 5,
  pinHash: null,
  pinSalt: null,
};

/** Settings that belong to this device only and never go into a backup. */
export const DEVICE_ONLY_SETTINGS = ['lastBackup', 'pinHash', 'pinSalt', 'pinLength'];

export const SLOTS = { full: 'Full day', am: 'First half', pm: 'Second half' };

export const CATEGORIES = ['Colour Tattoo', 'Line Tattoo', 'Shading Tattoo', 'Portrait Tattoo'];
export const PAYMENT_MODES = ['GPAY', 'EMI', 'CASH'];
export const BOOKING_STATUSES = ['Booked', 'Pending', 'Completed'];
export const NEEDLE_CONFIGS = ['RL', 'RS', 'RM', 'M'];
export const NEEDLE_GAUGES = ['06', '08', '10', '12', '14'];
export const NEEDLE_COUNTS = Array.from({ length: 15 }, (_, i) => String(i + 1).padStart(2, '0'));

const byCreatedDesc = (a, b) => (b.createdAt || '').localeCompare(a.createdAt || '');

export async function loadAll() {
  const [clients, works, needles, colours, settings] = await Promise.all([
    db.getAll('clients'), db.getAll('works'), db.getAll('needles'), db.getAll('colours'), db.getAll('settings'),
  ]);
  state.clients = clients.sort(byCreatedDesc);
  state.works = works.sort(byCreatedDesc);
  state.needles = needles.sort((a, b) => a.name.localeCompare(b.name));
  state.colours = colours.sort((a, b) => a.name.localeCompare(b.name));
  state.settings = { ...DEFAULT_SETTINGS };
  for (const s of settings) state.settings[s.key] = s.value;
}

export async function saveSetting(key, value) {
  state.settings[key] = value;
  await db.put('settings', { key, value });
}

const now = () => new Date().toISOString();

async function upsert(store, list, record) {
  const isNew = !record.id;
  const rec = isNew ? { ...record, id: uid(), createdAt: now() } : { ...record, updatedAt: now() };
  await db.put(store, rec);
  const i = list.findIndex(x => x.id === rec.id);
  if (i >= 0) list[i] = rec; else list.unshift(rec);
  return rec;
}

async function remove(store, list, id) {
  await db.delete(store, id);
  const i = list.findIndex(x => x.id === id);
  if (i >= 0) list.splice(i, 1);
}

// ---------- Clients ----------
export const normalizeMobile = m => String(m || '').replace(/\D/g, '');
export const clientName = c => c ? [c.firstName, c.lastName].filter(Boolean).join(' ') : '(deleted client)';
export const getClient = id => state.clients.find(c => c.id === id);
export function findClientByMobile(mobile, exceptId) {
  const m = normalizeMobile(mobile);
  if (!m) return null;
  return state.clients.find(c => c.mobile === m && c.id !== exceptId) || null;
}
export function saveClient(c) {
  return upsert('clients', state.clients, { ...c, mobile: normalizeMobile(c.mobile) });
}
export const deleteClient = id => remove('clients', state.clients, id);

// ---------- Works ----------
export const getWork = id => state.works.find(w => w.id === id);
export const isBookingOnly = w => !w.category && w.status !== 'Completed';

/** Needle quantities used by a work ({needleId: qty}); older records only have an id list. */
export function needleQty(w) {
  if (w.needleQty) return w.needleQty;
  return Object.fromEntries((w.needles || []).map(id => [id, 1]));
}

/** Stock is taken from needles when a work is Completed, and given back if that changes. */
async function applyStockDelta(oldMap, newMap) {
  const ids = new Set([...Object.keys(oldMap || {}), ...Object.keys(newMap || {})]);
  for (const id of ids) {
    const d = (+newMap[id] || 0) - (+oldMap[id] || 0);
    if (!d) continue;
    const n = state.needles.find(x => x.id === id);
    if (n) await saveNeedle({ ...n, stock: (+n.stock || 0) - d });
  }
}

export async function saveWork(work, fullImage) {
  const prev = work.id ? getWork(work.id) : null;
  const want = work.status === 'Completed' ? needleQty(work) : {};
  await applyStockDelta(prev ? prev.stockDeducted : {}, want);
  const rec = await upsert('works', state.works, { ...work, stockDeducted: want });
  if (fullImage !== undefined) {
    if (fullImage) await db.put('images', { id: rec.id, data: fullImage });
    else await db.delete('images', rec.id);
  }
  return rec;
}
export async function deleteWork(id) {
  const w = getWork(id);
  if (w) await applyStockDelta(w.stockDeducted, {});
  await remove('works', state.works, id);
  await db.delete('images', id);
}

export async function nextReceiptNo(work) {
  if (work.receiptNo) return work.receiptNo;
  const seq = (+state.settings.receiptSeq || 0) + 1;
  await saveSetting('receiptSeq', seq);
  const no = 'R-' + String(seq).padStart(4, '0');
  const rec = { ...work, receiptNo: no };
  await db.put('works', rec);
  const i = state.works.findIndex(x => x.id === work.id);
  if (i >= 0) state.works[i] = rec;
  return no;
}

export const lowStockNeedles = () => state.needles.filter(n => (+n.stock || 0) <= (+state.settings.lowStockLevel || 0));
export const getWorkImage = id => db.get('images', id).then(r => r ? r.data : null);

// ---------- Needles ----------
export const needleName = (gauge, count, config) => `${gauge}${count}${config}`;
export async function saveNeedle(n) {
  const rec = await upsert('needles', state.needles, { ...n, name: needleName(n.gauge, n.count, n.config) });
  state.needles.sort((a, b) => a.name.localeCompare(b.name));
  return rec;
}
export const deleteNeedle = id => remove('needles', state.needles, id);

// ---------- Colours ----------
export async function saveColour(c) {
  const rec = await upsert('colours', state.colours, c);
  state.colours.sort((a, b) => a.name.localeCompare(b.name));
  return rec;
}
export const deleteColour = id => remove('colours', state.colours, id);
