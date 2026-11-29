// Data model + in-memory cache over IndexedDB. Everything stays on this device.
// Full-size images live in the "images" store and are loaded only when needed.
import { db, uid } from './db.js';

export const state = {
  clients: [], works: [], artists: [], inventory: [], stockTx: [], followups: [], settings: {},
};

export const DEFAULT_SETTINGS = {
  studioName: 'INKHOUSE',
  ownerName: 'Studio Owner',
  currency: '₹',
  monthlyTarget: 150000,
  dailyRate: 6000,
  depositPercent: 30,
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
export const PROJECT_STATUSES = ['Consultation', 'Design Pending', 'Scheduled', 'In Progress', 'Completed', 'Cancelled'];
export const OPEN_STATUSES = ['Consultation', 'Design Pending', 'Scheduled', 'In Progress'];
export const PAYMENT_MODES = ['UPI', 'GPAY', 'CASH', 'CARD', 'BANK', 'EMI'];
export const PAYMENT_TYPES = { deposit: 'Advance deposit', payment: 'Part payment', final: 'Final payment', refund: 'Refund' };
export const INVENTORY_CATEGORIES = ['Ink', 'Needles', 'Consumables', 'Equipment', 'Safety Products', 'Aftercare Products'];
export const GALLERY_KINDS = { reference: 'Reference', before: 'Before', after: 'After' };
export const NEEDLE_CONFIGS = ['RL', 'RS', 'RM', 'M'];
export const NEEDLE_GAUGES = ['06', '08', '10', '12', '14'];
export const NEEDLE_COUNTS = Array.from({ length: 15 }, (_, i) => String(i + 1).padStart(2, '0'));
export const ARTIST_COLOURS = ['#B7795D', '#899A87', '#7A8CA6', '#A9788F', '#C2A15A', '#6F8F8B'];

const byCreatedDesc = (a, b) => (b.createdAt || '').localeCompare(a.createdAt || '');
const byName = (a, b) => (a.name || '').localeCompare(b.name || '');
const now = () => new Date().toISOString();
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const addDaysISO = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); const t = new Date(y, m - 1, d + n); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };

export async function loadAll() {
  const [clients, works, artists, inventory, stockTx, followups, settings] = await Promise.all(
    ['clients', 'works', 'artists', 'inventory', 'stockTx', 'followups', 'settings'].map(s => db.getAll(s)));
  state.settings = { ...DEFAULT_SETTINGS };
  for (const s of settings) state.settings[s.key] = s.value;
  state.clients = clients.sort(byCreatedDesc);
  state.works = works.sort(byCreatedDesc);
  state.artists = artists.sort(byName);
  state.inventory = inventory.sort(byName);
  state.stockTx = stockTx.sort((a, b) => (b.date || '').localeCompare(a.date || '') || byCreatedDesc(a, b));
  state.followups = followups.sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''));
  await migrateV1();
}

/** Move v1 needles/colours into inventory (same ids) and convert old works to the project model. */
async function migrateV1() {
  const [needles, colours] = await Promise.all([db.getAll('needles'), db.getAll('colours')]);
  const have = new Set(state.inventory.map(i => i.id));
  const moved = [
    ...needles.filter(n => !have.has(n.id)).map(n => ({
      id: n.id, category: 'Needles', name: n.name, gauge: n.gauge, count: n.count, config: n.config,
      quantity: +n.stock || 0, unitPrice: 0, minStock: +state.settings.lowStockLevel || 0, createdAt: n.createdAt || now(),
    })),
    ...colours.filter(c => !have.has(c.id)).map(c => ({
      id: c.id, category: 'Ink', name: c.name, hex: c.hex, quantity: 0, unitPrice: 0, minStock: 0, createdAt: c.createdAt || now(),
    })),
  ];
  if (moved.length) { await db.bulkPut('inventory', moved); state.inventory.push(...moved); state.inventory.sort(byName); }
  if (needles.length) await db.clear('needles');
  if (colours.length) await db.clear('colours');

  const STATUS = { Booked: 'Scheduled', Pending: 'Design Pending' };
  const old = state.works.filter(w => !Array.isArray(w.payments));
  for (const w of old) {
    const status = STATUS[w.status] || w.status || 'Scheduled';
    const paid = +w.paidAmount || 0;
    const rec = {
      ...w, status,
      itemQty: w.itemQty || w.needleQty || Object.fromEntries((w.needles || []).map(id => [id, 1])),
      payments: paid ? [{ id: uid(), date: w.startDate || (w.createdAt || now()).slice(0, 10), amount: paid, mode: w.paymentMode || 'CASH', type: status === 'Completed' ? 'final' : 'deposit' }] : [],
      gallery: w.gallery || [],
    };
    delete rec.needleQty; delete rec.needles;
    await db.put('works', rec);
    Object.assign(w, rec); delete w.needleQty; delete w.needles;
  }
}

export async function saveSetting(key, value) {
  state.settings[key] = value;
  await db.put('settings', { key, value });
}

async function upsert(store, list, record) {
  const isNew = !record.id;
  const rec = isNew ? { ...record, id: uid(), createdAt: record.createdAt || now() } : { ...record, updatedAt: now() };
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
export const saveClient = c => upsert('clients', state.clients, { ...c, mobile: normalizeMobile(c.mobile) });
export const deleteClient = id => remove('clients', state.clients, id);
export const clientWorks = id => state.works.filter(w => w.clientId === id);
/** Most recent session date that is today or earlier. */
export function lastVisit(clientId) {
  const t = todayISO();
  return clientWorks(clientId).filter(w => w.status !== 'Cancelled' && w.startDate && w.startDate <= t)
    .reduce((m, w) => (w.startDate > m ? w.startDate : m), '');
}
export const isReturning = clientId => clientWorks(clientId).filter(w => w.status !== 'Cancelled' && w.status !== 'Consultation').length > 1;

// ---------- Artists ----------
export const getArtist = id => state.artists.find(a => a.id === id);
export const artistName = id => getArtist(id)?.name || 'Unassigned';
export async function saveArtist(a) { const r = await upsert('artists', state.artists, a); state.artists.sort(byName); return r; }
export const deleteArtist = id => remove('artists', state.artists, id);

// ---------- Works (tattoo projects + appointments) ----------
export const getWork = id => state.works.find(w => w.id === id);
export const paidOf = w => (w.payments || []).reduce((s, p) => s + (p.type === 'refund' ? -1 : 1) * (+p.amount || 0), 0);
export const balanceOf = w => w.status === 'Cancelled' ? 0 : Math.max(0, (+w.serviceCharge || 0) - paidOf(w));
export const depositDue = w => Math.round((+w.serviceCharge || 0) * (+state.settings.depositPercent || 0) / 100);
/** Works that count as sales (booked or done). */
export const isSale = w => ['Scheduled', 'In Progress', 'Completed'].includes(w.status);
/** Calendar colour group: booked / pending / null (not shown). */
export const calStatus = w => w.status === 'Cancelled' ? null : (w.status === 'Consultation' || w.status === 'Design Pending') ? 'pending' : 'booked';
export const isOpen = w => OPEN_STATUSES.includes(w.status);
export const projectTitle = w => w.projectName || w.category || (w.status === 'Consultation' ? 'Consultation' : 'Tattoo session');

/** Stock moves when a work is Completed: quantities in itemQty are deducted, and given back if that changes. */
async function applyStockDelta(oldMap, newMap, work) {
  const ids = new Set([...Object.keys(oldMap || {}), ...Object.keys(newMap || {})]);
  for (const id of ids) {
    const d = (+newMap[id] || 0) - (+oldMap[id] || 0);
    if (!d) continue;
    const it = getItem(id);
    if (!it) continue;
    await recordStock(it, {
      type: d > 0 ? 'used' : 'returned', qty: -d, date: work.endDate || work.startDate || todayISO(), workId: work.id,
      note: d > 0 ? 'Used on project' : 'Returned from project', demo: work.demo,
    });
  }
}

/**
 * Save a work. images: { main: undefined (unchanged) | null (remove) | dataURL,
 *                        put: [{id, data}], del: [ids] } for the gallery.
 */
export async function saveWork(work, images = {}) {
  const prev = work.id ? getWork(work.id) : null;
  const base = { gallery: [], payments: [], itemQty: {}, colours: [], ...work };
  base.paidAmount = paidOf(base);
  base.balance = balanceOf(base);
  const want = base.status === 'Completed' ? { ...base.itemQty } : {};
  const rec = await upsert('works', state.works, { ...base, stockDeducted: prev ? prev.stockDeducted || {} : {} });
  await applyStockDelta(prev ? prev.stockDeducted : {}, want, rec);
  if (JSON.stringify(rec.stockDeducted) !== JSON.stringify(want)) {
    rec.stockDeducted = want; await db.put('works', rec);
  }
  if (images.main !== undefined) {
    if (images.main) await db.put('images', { id: rec.id, data: images.main });
    else await db.delete('images', rec.id);
  }
  for (const g of images.put || []) await db.put('images', { id: g.id, data: g.data });
  for (const id of images.del || []) await db.delete('images', id);
  // Aftercare: completing a project schedules two healing check-ins.
  if (rec.status === 'Completed' && prev?.status !== 'Completed' && !state.followups.some(f => f.workId === rec.id)) {
    const from = rec.endDate || rec.startDate || todayISO();
    await saveFollowup({ clientId: rec.clientId, workId: rec.id, dueDate: addDaysISO(from, 3), note: 'Day 3 healing check — swelling, redness, ointment routine', done: false, demo: rec.demo });
    await saveFollowup({ clientId: rec.clientId, workId: rec.id, dueDate: addDaysISO(from, 21), note: 'Healed photo & touch-up review', done: false, demo: rec.demo });
  }
  return rec;
}
export async function deleteWork(id) {
  const w = getWork(id);
  if (w) await applyStockDelta(w.stockDeducted, {}, w);
  await remove('works', state.works, id);
  await db.delete('images', id);
  for (const g of w?.gallery || []) await db.delete('images', g.id);
  for (const f of state.followups.filter(f => f.workId === id)) await deleteFollowup(f.id);
}
export const getImage = id => db.get('images', id).then(r => r ? r.data : null);
export const getWorkImage = getImage;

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

// ---------- Inventory ----------
export const getItem = id => state.inventory.find(i => i.id === id);
export const needleName = (gauge, count, config) => `${gauge}${count}${config}`;
export const isLow = it => (+it.minStock || 0) > 0 && (+it.quantity || 0) <= (+it.minStock || 0);
export const lowStockItems = () => state.inventory.filter(isLow);
export const itemValue = it => Math.max(0, +it.quantity || 0) * (+it.unitPrice || 0);
export const inks = () => state.inventory.filter(i => i.category === 'Ink');

export async function saveItem(it) {
  const rec = await upsert('inventory', state.inventory, it.category === 'Needles' && it.gauge
    ? { ...it, name: needleName(it.gauge, it.count, it.config) } : it);
  state.inventory.sort(byName);
  return rec;
}
export async function deleteItem(id) {
  await remove('inventory', state.inventory, id);
  for (const t of state.stockTx.filter(t => t.itemId === id)) await remove('stockTx', state.stockTx, t.id);
}
/**
 * Controlled stock movement: changes the item's quantity and writes a transaction.
 * tx: { type: 'opening'|'purchase'|'used'|'returned'|'damaged'|'correction', qty (signed), date, unitPrice, supplier, note, workId }
 */
export async function recordStock(item, tx) {
  const qty = Math.round(+tx.qty || 0);
  const it = getItem(item.id) || item;
  const upd = { ...it, quantity: (+it.quantity || 0) + qty };
  if (tx.type === 'purchase') {
    if (tx.unitPrice !== undefined && tx.unitPrice !== '') upd.unitPrice = +tx.unitPrice || 0;
    if (tx.supplier) upd.supplier = tx.supplier;
    upd.purchaseDate = tx.date || todayISO();
  }
  await saveItem(upd);
  const t = await upsert('stockTx', state.stockTx, { ...tx, qty, itemId: it.id, date: tx.date || todayISO(), balance: upd.quantity });
  state.stockTx.sort((a, b) => (b.date || '').localeCompare(a.date || '') || byCreatedDesc(a, b));
  return t;
}
export const itemTx = id => state.stockTx.filter(t => t.itemId === id);

// ---------- Aftercare follow-ups ----------
export async function saveFollowup(f) {
  const r = await upsert('followups', state.followups, f);
  state.followups.sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''));
  return r;
}
export const deleteFollowup = id => remove('followups', state.followups, id);
export const dueFollowups = () => state.followups.filter(f => !f.done && f.dueDate <= todayISO());

// ---------- Demo data ----------
export const hasDemo = () => ['clients', 'works', 'artists', 'inventory'].some(k => state[k].some(r => r.demo));
export async function removeDemo() {
  for (const w of state.works.filter(w => w.demo)) {
    await db.delete('images', w.id);
    for (const g of w.gallery || []) await db.delete('images', g.id);
  }
  for (const k of ['works', 'clients', 'artists', 'inventory', 'stockTx', 'followups']) {
    const ids = state[k].filter(r => r.demo).map(r => r.id);
    for (const id of ids) await db.delete(k, id);
    state[k] = state[k].filter(r => !r.demo);
  }
}
