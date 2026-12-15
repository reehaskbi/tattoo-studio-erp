// Data model + in-memory cache over IndexedDB. Everything stays on this device.
// Solo-artist model: clients, works (enquiry → estimate → scheduled → completed),
// needles & colours (inventory), and studio expenses.
import { db, uid } from './db.js';

export const state = { clients: [], works: [], inventory: [], expenses: [], settings: {} };

export const DEFAULT_SETTINGS = {
  studioName: 'VICEROY TATTOOS',
  ownerName: 'Studio Owner',
  currency: '₹',
  monthlyTarget: 150000,
  dailyRate: 6000,
  workdayHours: 8,
  lowStockLevel: 5,
  colourLowLevel: 1,
  studioAddress: '',
  studioPhone: '',
  waCountryCode: '91',
  invoiceSeq: 0,
  estimateSeq: 0,
  // Studio profile (printed on estimate & invoice PDFs)
  tagline: '',
  addrStreet: '', addrCity: '', addrDistrict: '', addrState: '', addrPin: '',
  instagram: '',
  upiId: '',
  paymentNote: '',
  estimateValidDays: 7,
  estimateTerms: 'This is an estimate, not a final bill. The final price may change if the design, size or placement changes.\nA booking advance confirms your slot and is adjusted in the final bill. It is non-refundable if the session is cancelled with less than 48 hours\' notice.\nClients must be 18 or older and carry a valid photo ID.',
  estimateClosingTitle: 'We look forward to creating your piece.',
  estimateClosingNote: 'Reply on WhatsApp to confirm your slot. Questions about the design are always welcome.',
  invoiceClosingTitle: 'Thank you for trusting us with your skin.',
  invoiceClosingNote: 'It was a pleasure to create this piece with you. Share your healed photos and tag {instagram}.',
  aftercareText: 'Keep the wrap on for 2–3 hours, then wash gently with lukewarm water and fragrance-free soap. Pat dry with a clean paper towel.\nApply a thin layer of the recommended aftercare cream 2–3 times a day for 2 weeks.\nDo not scratch or peel. Avoid swimming, saunas, the sea and direct sunlight until fully healed.\nWear loose, clean clothing over the tattoo. Message the studio if you notice unusual redness, swelling or discharge.',
  lockMinutes: 5,
  lastBackup: null,
  pinHash: null,
  pinSalt: null,
};

/** Settings that belong to this device only and never go into a backup. */
export const DEVICE_ONLY_SETTINGS = ['lastBackup', 'pinHash', 'pinSalt', 'pinLength'];

export const STATUSES = ['estimate', 'scheduled', 'completed'];
export const STATUS_LABEL = { estimate: 'Estimate', scheduled: 'Scheduled', completed: 'Completed' };
export const STATUS_LONG = { estimate: 'Enquiry / Estimate', scheduled: 'Scheduled', completed: 'Completed' };
export const CATEGORIES = ['Colour Tattoo', 'Line Tattoo', 'Shading Tattoo', 'Portrait Tattoo'];
export const PAYMENT_MODES = ['GPAY', 'EMI', 'CASH'];
export const EXPENSE_CATEGORIES = ['Electricity Bill', 'Studio Rent', 'Consumables / Maintenance', 'Other'];
export const NEEDLE_CONFIGS = ['RL', 'RS', 'RM', 'M'];
export const NEEDLE_GAUGES = ['06', '08', '10', '12', '14'];
export const NEEDLE_COUNTS = Array.from({ length: 15 }, (_, i) => String(i + 1).padStart(2, '0'));
const SCHEMA = 3;

const byCreatedDesc = (a, b) => (b.createdAt || '').localeCompare(a.createdAt || '');
const byName = (a, b) => (a.name || '').localeCompare(b.name || '', undefined, { numeric: true });
const now = () => new Date().toISOString();
export const todayISO = () => isoOf(new Date());
export const isoOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const addDaysISO = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return isoOf(new Date(y, m - 1, d + n)); };
export const daysBetween = (a, b) => { const p = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); }; return Math.round((p(b) - p(a)) / 86400000); };

export async function loadAll() {
  const [clients, works, inventory, expenses, settings] = await Promise.all(
    ['clients', 'works', 'inventory', 'expenses', 'settings'].map(s => db.getAll(s)));
  state.settings = { ...DEFAULT_SETTINGS };
  for (const s of settings) state.settings[s.key] = s.value;
  // the earlier default name becomes the studio's real name
  if (!state.settings.studioName || state.settings.studioName === 'INKHOUSE') await saveSetting('studioName', DEFAULT_SETTINGS.studioName);
  state.clients = clients.sort(byCreatedDesc);
  state.works = works.sort(byCreatedDesc);
  state.inventory = inventory.sort(byName);
  state.expenses = expenses.sort(byExpense);
  await migrate();
}
const byExpense = (a, b) => (b.date || '').localeCompare(a.date || '') || byCreatedDesc(a, b);

/**
 * Bring records from earlier versions into the solo-artist model:
 *  - v1 needles/colours stores → inventory (same ids)
 *  - multi-artist projects → works with estimate / scheduled / completed, charge, paid, needles & colours.
 */
async function migrate() {
  const [needles, colours] = await Promise.all([db.getAll('needles'), db.getAll('colours')]);
  const have = new Set(state.inventory.map(i => i.id));
  const moved = [
    ...needles.filter(n => !have.has(n.id)).map(n => ({ id: n.id, category: 'Needles', name: n.name, gauge: n.gauge, count: n.count, config: n.config, quantity: +n.stock || 0, createdAt: n.createdAt || now() })),
    ...colours.filter(c => !have.has(c.id)).map(c => ({ id: c.id, category: 'Ink', name: c.name, hex: c.hex, quantity: 0, createdAt: c.createdAt || now() })),
  ];
  if (moved.length) { await db.bulkPut('inventory', moved); state.inventory.push(...moved); state.inventory.sort(byName); }
  if (needles.length) await db.clear('needles');
  if (colours.length) await db.clear('colours');

  const STATUS = { Consultation: 'estimate', 'Design Pending': 'estimate', Pending: 'estimate', Cancelled: 'estimate', Scheduled: 'scheduled', Booked: 'scheduled', 'In Progress': 'scheduled', Completed: 'completed' };
  const MODE = m => m === 'EMI' ? 'EMI' : (m === 'CASH' || m === 'CARD' || m === 'BANK') ? 'CASH' : 'GPAY';
  for (const w of state.works.filter(w => w.v !== SCHEMA)) {
    const payments = Array.isArray(w.payments) ? w.payments
      : (+w.paidAmount ? [{ id: uid(), date: w.startDate || (w.createdAt || now()).slice(0, 10), amount: +w.paidAmount, mode: w.paymentMode || 'CASH', type: 'payment' }] : []);
    const qtyIds = Object.keys(w.itemQty || w.needleQty || {}).concat(w.needles || []);
    const rec = {
      ...w,
      v: SCHEMA,
      status: STATUSES.includes(w.status) ? w.status : (STATUS[w.status] || 'scheduled'),
      charge: +(w.charge ?? w.serviceCharge) || 0,
      estHours: +(w.estHours ?? w.duration) || '',
      actualMins: +w.actualMins || '',
      needles: [...new Set(qtyIds)].filter(id => getItem(id)?.category === 'Needles'),
      colours: (w.colours || []).filter(id => getItem(id)),
      payments,
      paymentMode: PAYMENT_MODES.includes(w.paymentMode) ? w.paymentMode : MODE(payments.at(-1)?.mode),
      invoiceNo: w.invoiceNo || w.receiptNo || '',
      note: [w.note || w.notes || '', w.status === 'Cancelled' ? '(Marked cancelled in an earlier version)' : ''].filter(Boolean).join('\n'),
      description: [w.projectName, w.description, w.placement ? `Placement: ${w.placement}` : ''].filter(Boolean).join(' — '),
      stockDeducted: w.stockDeducted || {},
    };
    for (const k of ['serviceCharge', 'duration', 'itemQty', 'needleQty', 'slot', 'artistId', 'gallery', 'receiptNo', 'notes', 'projectName', 'placement', 'paidAmount', 'balance']) delete rec[k];
    rec.paid = paidOf(rec);
    await db.put('works', rec);
    Object.keys(w).forEach(k => delete w[k]); Object.assign(w, rec);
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
export const clientName = c => c ? [c.firstName, c.lastName].filter(Boolean).join(' ') || c.nickName || 'Unnamed' : '(deleted client)';
export const getClient = id => state.clients.find(c => c.id === id);
/** Compare on the last 10 digits so "+91 98…" and "98…" count as the same number. */
const mobileKey = m => normalizeMobile(m).slice(-10);
export function findClientByMobile(mobile, exceptId) {
  const m = mobileKey(mobile);
  if (m.length < 6) return null;
  return state.clients.find(c => c.id !== exceptId && mobileKey(c.mobile) === m) || null;
}
export const saveClient = c => upsert('clients', state.clients, { ...c, mobile: normalizeMobile(c.mobile), age: c.age === '' || c.age == null ? '' : +c.age });
export const deleteClient = id => remove('clients', state.clients, id);
export const clientWorks = id => state.works.filter(w => w.clientId === id);

// ---------- Works ----------
export const getWork = id => state.works.find(w => w.id === id);
export const paidOf = w => (w.payments || []).reduce((s, p) => s + (p.type === 'refund' ? -1 : 1) * (+p.amount || 0), 0);
export const balanceOf = w => Math.max(0, (+w.charge || 0) - paidOf(w));
export const workTitle = w => w.category || 'Tattoo work';
export const workEnd = w => w.endDate && w.endDate >= w.startDate ? w.endDate : w.startDate;
export const workDays = w => w.startDate ? daysBetween(w.startDate, workEnd(w)) + 1 : 0;
/** Hours this work blocks on each of its days. */
export const hoursPerDay = w => {
  const wd = +state.settings.workdayHours || 8;
  return +w.estHours > 0 ? Math.min(wd, +w.estHours / Math.max(1, workDays(w))) : wd;
};
export const fmtMins = m => { m = Math.round(+m || 0); if (!m) return ''; const h = Math.floor(m / 60), r = m % 60; return [h ? `${h} hr${h > 1 ? 's' : ''}` : '', r ? `${r} min${r > 1 ? 's' : ''}` : ''].filter(Boolean).join(' '); };
export const fmtHours = h => { h = +h || 0; return h ? fmtMins(h * 60) : ''; };

function paymentDate(work, prev) {
  const t = todayISO(), end = workEnd(work);
  // Back-filling a finished job: book the money on the day the work was done.
  if (work.status === 'completed' && end && end < t && !(prev && paidOf(prev))) return end;
  return t;
}

/**
 * Save a work. `paid` is the total paid so far; any change is written to the payments
 * ledger, which is what the revenue chart and Net Profit read.
 * image: undefined = unchanged, null = remove, dataURL = replace.
 */
export async function saveWork(work, image) {
  const prev = work.id ? getWork(work.id) : null;
  const payments = [...(prev?.payments || [])];
  const diff = Math.max(0, Math.round(+work.paid || 0)) - paidOf({ payments });
  if (diff) payments.push({ id: uid(), date: paymentDate(work, prev), amount: Math.abs(diff), mode: work.paymentMode || 'CASH', type: diff > 0 ? 'payment' : 'refund' });
  const base = { needles: [], colours: [], ...work, v: SCHEMA, payments };
  base.paid = paidOf(base);
  base.charge = Math.max(0, Math.round(+base.charge || 0));

  // Needles: one of each selected code is taken from stock when the work is completed.
  const same = (a, b) => a.length === b.length && a.every(x => b.includes(x));
  let want = {};
  if (base.status === 'completed') {
    want = prev && prev.status === 'completed' && same(prev.needles || [], base.needles) ? { ...(prev.stockDeducted || {}) }
      : Object.fromEntries(base.needles.map(id => [id, 1]));
  }
  const rec = await upsert('works', state.works, { ...base, stockDeducted: want });
  await applyStockDelta(prev?.stockDeducted || {}, want);
  if (image !== undefined) {
    if (image) await db.put('images', { id: rec.id, data: image });
    else await db.delete('images', rec.id);
  }
  return rec;
}
async function applyStockDelta(oldMap, newMap) {
  for (const id of new Set([...Object.keys(oldMap), ...Object.keys(newMap)])) {
    const d = (+newMap[id] || 0) - (+oldMap[id] || 0);
    const it = getItem(id);
    if (d && it) await saveItem({ ...it, quantity: (+it.quantity || 0) - d });
  }
}
export async function deleteWork(id) {
  const w = getWork(id);
  if (w) await applyStockDelta(w.stockDeducted || {}, {});
  await remove('works', state.works, id);
  await db.delete('images', id);
}
export const getImage = id => db.get('images', id).then(r => r ? r.data : null);

/** Studio address as print lines; falls back to the single address box from earlier versions. */
export function studioAddressLines() {
  const s = state.settings;
  const cityLine = [s.addrCity, s.addrDistrict].filter(Boolean).join(', ');
  const stateLine = [s.addrState, s.addrPin].filter(Boolean).join(' – ');
  const lines = [s.addrStreet, cityLine, stateLine].filter(Boolean);
  return lines.length ? lines : String(s.studioAddress || '').split('\n').map(l => l.trim()).filter(Boolean);
}

/** Give an estimate its EST- number (once) and stamp the date it was issued. */
export async function issueEstimate(work) {
  let rec = getWork(work.id) || work;
  if (rec.estimateNo) return rec;
  const seq = (+state.settings.estimateSeq || 0) + 1;
  await saveSetting('estimateSeq', seq);
  rec = { ...rec, estimateNo: 'EST-' + String(seq).padStart(4, '0'), estimateDate: todayISO() };
  if (rec.id) {
    await db.put('works', rec);
    const i = state.works.findIndex(x => x.id === rec.id);
    if (i >= 0) state.works[i] = rec;
  }
  return rec;
}

/** Give a completed work its invoice number (once) and stamp when the invoice was generated. */
export async function issueInvoice(work) {
  let rec = getWork(work.id) || work;
  if (!rec.invoiceNo) {
    const seq = (+state.settings.invoiceSeq || 0) + 1;
    await saveSetting('invoiceSeq', seq);
    rec = { ...rec, invoiceNo: 'INV-' + String(seq).padStart(4, '0') };
  }
  rec = { ...rec, invoicedAt: now() };
  await db.put('works', rec);
  const i = state.works.findIndex(x => x.id === rec.id);
  if (i >= 0) state.works[i] = rec;
  return rec;
}

// ---------- Money ----------
/** Every payment (and correction) across all works, with its work attached. */
export const ledger = () => state.works.flatMap(w => (w.payments || []).map(p => ({ ...p, signed: (p.type === 'refund' ? -1 : 1) * (+p.amount || 0), work: w })));
export const collectedBetween = (from, to) => ledger().filter(p => p.date >= from && p.date <= to).reduce((s, p) => s + p.signed, 0);
export const expensesBetween = (from, to, cat) => state.expenses.filter(e => e.date >= from && e.date <= to && (!cat || e.category === cat)).reduce((s, e) => s + (+e.amount || 0), 0);
export const monthRange = (y, m) => [isoOf(new Date(y, m, 1)), isoOf(new Date(y, m + 1, 0))];

// ---------- Calendar ----------
/** What a calendar day looks like: hours booked (scheduled/completed) and pending (estimates), and its works. */
export function dayInfo(iso) {
  const works = state.works.filter(w => w.startDate && w.startDate <= iso && workEnd(w) >= iso);
  let booked = 0, pending = 0, value = 0;
  for (const w of works) {
    const h = hoursPerDay(w);
    if (w.status === 'estimate') pending += h; else booked += h;
    value += (+w.charge || 0) / Math.max(1, workDays(w));
  }
  const wd = +state.settings.workdayHours || 8;
  return { works, booked, pending, value: Math.round(value), free: Math.max(0, wd - booked - pending), workday: wd };
}
export const upcomingBookings = (days = 7) => {
  const t = todayISO(), last = addDaysISO(t, days - 1);
  return state.works.filter(w => w.status === 'scheduled' && w.startDate && workEnd(w) >= t && w.startDate <= last)
    .sort((a, b) => (a.startDate + (a.startTime || '')).localeCompare(b.startDate + (b.startTime || '')));
};

// ---------- Inventory (needles & colours) ----------
export const getItem = id => state.inventory.find(i => i.id === id);
export const needleName = (gauge, count, config) => `${gauge}${count}${config}`;
export const needlesList = () => state.inventory.filter(i => i.category === 'Needles');
export const coloursList = () => state.inventory.filter(i => i.category === 'Ink');
export const minOf = it => it.minStock !== undefined && it.minStock !== '' ? +it.minStock
  : it.category === 'Ink' ? +state.settings.colourLowLevel || 0 : +state.settings.lowStockLevel || 0;
export const isLow = it => (+it.quantity || 0) <= minOf(it);
export const stockState = it => (+it.quantity || 0) <= 0 ? 'out' : isLow(it) ? 'low' : 'ok';
export const lowNeedles = () => needlesList().filter(isLow);
export const lowColours = () => coloursList().filter(isLow);

export async function saveItem(it) {
  const rec = await upsert('inventory', state.inventory, it.category === 'Needles' && it.gauge
    ? { ...it, name: needleName(it.gauge, it.count, it.config) } : it);
  state.inventory.sort(byName);
  return rec;
}
export const deleteItem = id => remove('inventory', state.inventory, id);
export const itemInUse = id => state.works.filter(w => (w.needles || []).includes(id) || (w.colours || []).includes(id)).length;

// ---------- Expenses ----------
export async function saveExpense(e) {
  const r = await upsert('expenses', state.expenses, { ...e, amount: Math.round(+e.amount || 0) });
  state.expenses.sort(byExpense);
  return r;
}
export const deleteExpense = id => remove('expenses', state.expenses, id);

// ---------- Demo data ----------
export const hasDemo = () => ['clients', 'works', 'inventory', 'expenses'].some(k => state[k].some(r => r.demo));
export async function removeDemo() {
  for (const w of state.works.filter(w => w.demo)) await db.delete('images', w.id);
  for (const k of ['works', 'clients', 'inventory', 'expenses']) {
    for (const r of state[k].filter(r => r.demo)) await db.delete(k, r.id);
    state[k] = state[k].filter(r => !r.demo);
  }
}
