// Data model + in-memory cache over IndexedDB. Everything stays on this device.
// Solo-artist model: clients, works (Estimate → Scheduled → Completed) with advance and
// split payments, needles & colours (inventory), studio expenses, and editable master lists.
import { db, uid, STORES } from './db.js';

export const state = { clients: [], works: [], inventory: [], expenses: [], settings: {} };

export const DEFAULT_SETTINGS = {
  studioName: 'VICEROY TATTOOS',
  ownerName: 'Studio Owner',
  currency: '₹',
  monthlyTarget: 150000,
  dailyRate: 6000,
  // area-based estimate calculator (Works → Enquiry / Estimate)
  areaUnit: 'sq. in',
  areaRate: 0,
  workdayHours: 8,
  lowStockLevel: 5,
  colourLowLevel: 1,
  studioAddress: '',
  studioPhone: '',
  waCountryCode: '91',
  invoiceSeq: 0,
  estimateSeq: 0,
  bookingSeq: 0,
  // Studio profile (printed on estimate, booking & invoice PDFs)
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

/** The three workflow stages. A work can also be 'cancelled' (from Estimate or Scheduled); see cancelWork. */
export const STATUSES = ['estimate', 'scheduled', 'completed'];
export const STATUS_LABEL = { estimate: 'Estimate', scheduled: 'Scheduled', completed: 'Completed', cancelled: 'Cancelled' };
export const STATUS_LONG = { estimate: 'Enquiry / Estimate', scheduled: 'Scheduled', completed: 'Completed', cancelled: 'Cancelled' };
export const CANCEL_BY = { party: 'Cancelled by Party (Client)', owner: 'Cancelled by Owner (Studio)' };
export const CANCEL_SHORT = { party: 'Party', owner: 'Owner' };
/** Payment methods come from Settings → Custom masters (UPI and Cash are built in). */
export const paymentModes = () => master('paymentModes');
/** Expenses use the same three modes as client payments. */
/** A stored mode in the master list's spelling ("CASH" → "Cash"). A mode no longer in the list
 *  (for example "Account Transfer" on older payments) is kept as it is, so no money is relabelled. */
export const normalizeMode = m => {
  const s = String(m || '').trim(), list = paymentModes();
  if (!s) return list[0];
  return list.find(x => x.toLowerCase() === s.toLowerCase()) || s;
};
/** Choices for a payment-mode picker: the master list, plus the record's own mode if it was removed from the list. */
export const modeChoices = cur => {
  const list = paymentModes(), c = cur ? normalizeMode(cur) : '';
  return c && !list.includes(c) ? [...list, c] : list;
};
/** Old schema mode names → the names used from v6 (only for upgrading very old records). */
const legacyMode = m => {
  const u = String(m || '').trim().toUpperCase();
  return ['CASH', 'CARD'].includes(u) ? 'Cash'
    : ['EMI', 'BANK', 'ACCOUNT TRANSFER', 'NEFT', 'IMPS'].includes(u) ? 'Account Transfer'
    : 'UPI';
};
/** Expense categories with their own form and summary card. They cannot be removed. */
export const EXP = { elec: 'Electricity Bill', rent: 'Studio Rent', stock: 'Consumables & Stock' };
export const STOCK_TYPES = ['Needle', 'Colour', 'General Consumable'];

// ---------- Master lists (editable in Settings → Custom masters) ----------
export const MASTER_DEFAULTS = {
  tattooCategories: ['Colour Tattoo', 'Line Tattoo', 'Shading Tattoo', 'Portrait Tattoo'],
  expenseCategories: [EXP.elec, EXP.rent, EXP.stock, 'Maintenance', 'Other'],
  needleConfigs: ['RL', 'RS', 'RM', 'M'],
  needleGauges: ['06', '08', '10', '12', '14'],
  needleCounts: Array.from({ length: 15 }, (_, i) => String(i + 1).padStart(2, '0')),
  paymentModes: ['UPI', 'Cash'],
};
export const LOCKED_MASTERS = { expenseCategories: [EXP.elec, EXP.rent, EXP.stock], paymentModes: ['UPI', 'Cash'] };
export const master = key => {
  const v = state.settings[key];
  return Array.isArray(v) && v.length ? v : MASTER_DEFAULTS[key];
};
/** Add a value to a master list (case-insensitive de-duplication). Returns the stored spelling. */
export async function addMasterValue(key, value) {
  value = String(value || '').trim();
  if (!value) return '';
  const list = master(key), hit = list.find(x => x.toLowerCase() === value.toLowerCase());
  if (hit) return hit;
  const next = [...list, value];
  if (key === 'needleGauges' || key === 'needleCounts') next.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  await saveSetting(key, next);
  return value;
}
/** Rename a custom payment method in the list and on every payment and expense that uses it. */
export async function renamePaymentMode(from, to) {
  to = String(to || '').trim();
  const list = paymentModes();
  if (!to || to === from || (LOCKED_MASTERS.paymentModes || []).includes(from)) return from;
  const clash = list.find(x => x !== from && x.toLowerCase() === to.toLowerCase());
  if (clash) throw new Error(`“${clash}” is already in the list.`);
  await saveSetting('paymentModes', list.map(x => x === from ? to : x));
  const same = m => String(m || '').trim().toLowerCase() === from.toLowerCase();
  for (const w of state.works) {
    if (!(w.payments || []).some(p => same(p.mode)) && !(w.voidedPayments || []).some(p => same(p.mode))) continue;
    const rec = { ...w, payments: (w.payments || []).map(p => same(p.mode) ? { ...p, mode: to } : p) };
    if (w.voidedPayments) rec.voidedPayments = w.voidedPayments.map(p => same(p.mode) ? { ...p, mode: to } : p);
    await db.put('works', rec); Object.assign(w, rec);
  }
  for (const e of state.expenses.filter(e => same(e.mode))) { const rec = { ...e, mode: to }; await db.put('expenses', rec); Object.assign(e, rec); }
  return to;
}
export async function removeMasterValue(key, value) {
  if ((LOCKED_MASTERS[key] || []).includes(value)) return;
  const next = master(key).filter(x => x !== value);
  if (next.length) await saveSetting(key, next);
}

const SCHEMA = 6;
const byCreatedDesc = (a, b) => (b.createdAt || '').localeCompare(a.createdAt || '');
const byName = (a, b) => (a.name || '').localeCompare(b.name || '', undefined, { numeric: true });
const now = () => new Date().toISOString();
export const todayISO = () => isoOf(new Date());
export const isoOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const addDaysISO = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return isoOf(new Date(y, m - 1, d + n)); };
export const daysBetween = (a, b) => { const p = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); }; return Math.round((p(b) - p(a)) / 86400000); };

/** Erase every record on this device. The app-lock PIN is kept so the device stays protected. */
export async function eraseAllData() {
  const keep = ['pinHash', 'pinSalt', 'pinLength'].map(key => ({ key, value: state.settings[key] })).filter(x => x.value != null);
  for (const s of STORES) await db.clear(s);
  if (keep.length) await db.bulkPut('settings', keep);
  await loadAll();
}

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
 * Bring records from earlier versions into the current model:
 *  - v1 needles/colours stores → inventory (same ids)
 *  - multi-artist projects → works (v3), then v3 → v4: quoted vs final charge, discount,
 *    advance vs final payments, estimated vs final materials, reschedule history
 *  - expenses get a title; "Consumables / Maintenance" becomes "Consumables & Stock"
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
  const MODE = m => (m === 'CASH' || m === 'CARD' || m === 'BANK') ? 'Cash' : legacyMode(m);
  for (const w of state.works.filter(w => w.v !== SCHEMA)) {
    let rec = { ...w };
    if ((+rec.v || 0) < 4) {
    if (rec.v !== 3) { // multi-artist version → v3
      const payments = Array.isArray(w.payments) ? w.payments
        : (+w.paidAmount ? [{ id: uid(), date: w.startDate || (w.createdAt || now()).slice(0, 10), amount: +w.paidAmount, mode: w.paymentMode || 'CASH', type: 'payment' }] : []);
      const qtyIds = Object.keys(w.itemQty || w.needleQty || {}).concat(w.needles || []);
      rec = {
        ...w,
        status: STATUSES.includes(w.status) ? w.status : (STATUS[w.status] || 'scheduled'),
        charge: +(w.charge ?? w.serviceCharge) || 0,
        estHours: +(w.estHours ?? w.duration) || '',
        actualMins: +w.actualMins || '',
        needles: [...new Set(qtyIds)].filter(id => getItem(id)?.category === 'Needles'),
        colours: (w.colours || []).filter(id => getItem(id)),
        payments,
        paymentMode: MODE(w.paymentMode || payments.at(-1)?.mode),
        invoiceNo: w.invoiceNo || w.receiptNo || '',
        note: [w.note || w.notes || '', w.status === 'Cancelled' ? '(Marked cancelled in an earlier version)' : ''].filter(Boolean).join('\n'),
        description: [w.projectName, w.description, w.placement ? `Placement: ${w.placement}` : ''].filter(Boolean).join(' — '),
        stockDeducted: w.stockDeducted || {},
      };
      for (const k of ['serviceCharge', 'duration', 'itemQty', 'needleQty', 'slot', 'artistId', 'gallery', 'receiptNo', 'notes', 'projectName', 'placement', 'paidAmount', 'balance']) delete rec[k];
    }
    // v3 → v4
    const raw = (rec.payments || []).map(p => ({ id: p.id || uid(), date: p.date || (rec.createdAt || now()).slice(0, 10), amount: Math.abs(+p.amount || 0), mode: MODE(p.mode), type: p.type || 'payment' }));
    const isAdvance = p => rec.status !== 'completed' || (rec.startDate && p.date < rec.startDate);
    let pays = raw.map(p => p.type === 'refund' ? p : { ...p, type: isAdvance(p) ? 'advance' : 'payment' });
    if (pays.some(p => p.type === 'refund')) { // fold corrections into one final entry
      const adv = pays.filter(p => p.type === 'advance');
      const rest = pays.filter(p => p.type !== 'advance');
      const net = rest.reduce((s, p) => s + (p.type === 'refund' ? -1 : 1) * p.amount, 0);
      pays = [...adv, ...(net > 0 ? [{ id: uid(), date: rest.at(-1).date, amount: net, mode: rest.filter(p => p.type === 'payment').at(-1)?.mode || 'CASH', type: 'payment' }] : [])];
    }
    rec = {
      ...rec,
      v: SCHEMA,
      payments: pays,
      estCharge: rec.estCharge ?? (+rec.charge || 0),
      discount: +rec.discount || 0,
      estNeedles: rec.estNeedles || [...(rec.needles || [])],
      estColours: rec.estColours || [...(rec.colours || [])],
      reschedules: rec.reschedules || [],
      endTime: rec.endTime || '',
      balanceDueDate: rec.balanceDueDate || '',
    };
    delete rec.paid; delete rec.paymentMode;
    }
    // v4 → v6: old mode names folded into UPI / Cash / Account Transfer (EMI removed, GPAY labels → UPI)
    rec = { ...rec, v: SCHEMA, payments: (rec.payments || []).map(p => ({ ...p, mode: legacyMode(p.mode) })) };
    if (rec.voidedPayments) rec.voidedPayments = rec.voidedPayments.map(p => ({ ...p, mode: legacyMode(p.mode) }));
    await db.put('works', rec);
    Object.keys(w).forEach(k => delete w[k]); Object.assign(w, rec);
  }

  for (const e of state.expenses.filter(e => (+e.v || 0) < 4)) {
    const rec = { ...e, v: 4 };
    if (rec.mode) rec.mode = legacyMode(rec.mode);
    if (rec.category === 'Consumables / Maintenance') { rec.category = EXP.stock; rec.stockType = 'General Consumable'; }
    rec.title ||= rec.category === EXP.elec ? 'Electricity bill' : rec.category === EXP.rent ? 'Studio rent' : (rec.note || rec.category);
    if (rec.category === EXP.rent && !rec.rentMonth) rec.rentMonth = (rec.date || todayISO()).slice(0, 7);
    await db.put('expenses', rec);
    Object.assign(e, rec);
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
/** Number for WhatsApp chats and PDF sharing: the WhatsApp number when one is set, else the mobile. */
export const waNumberOf = c => (c && (c.waSame === false ? normalizeMobile(c.whatsapp) : '')) || normalizeMobile(c?.mobile);
/**
 * Estimate pricing: actual price = area × rate; the offer is a % of it or a flat amount;
 * calculated charge = actual − offer. w.estCharge may differ when the artist typed their own quote.
 */
export function estimateBreakdown(w) {
  const area = +w.area || 0, rate = +w.areaRate || 0;
  const actual = area > 0 && rate > 0 ? Math.round(area * rate) : 0;
  const d = Math.max(0, +w.estDiscount || 0), pct = (w.estDiscountType || 'pct') === 'pct';
  const discount = actual ? Math.min(actual, Math.round(pct ? actual * Math.min(d, 100) / 100 : d)) : 0;
  const offerLabel = d > 0 ? (pct ? `${+d.toFixed(2)}%` : `₹${Math.round(d).toLocaleString('en-IN')}`) : '';
  return { area, rate, unit: w.areaUnit || 'sq. in', actual, discount, offerLabel, pct, calc: actual ? Math.max(0, actual - discount) : 0 };
}
export const saveClient = c => {
  const mobile = normalizeMobile(c.mobile), waSame = c.waSame !== false;
  return upsert('clients', state.clients, { ...c, mobile, waSame, whatsapp: waSame ? mobile : normalizeMobile(c.whatsapp), age: c.age === '' || c.age == null ? '' : +c.age });
};
export const deleteClient = id => remove('clients', state.clients, id);
export const clientWorks = id => state.works.filter(w => w.clientId === id);

// ---------- Works ----------
export const getWork = id => state.works.find(w => w.id === id);
const sign = p => (p.type === 'refund' ? -1 : 1) * (+p.amount || 0);
/** Advance collected while the work was being booked (Stage 2). */
export const advanceOf = w => (w.payments || []).filter(p => p.type === 'advance').reduce((s, p) => s + sign(p), 0);
/** Split payments recorded on the final bill (Stage 3 and later). */
export const finalPayments = w => (w.payments || []).filter(p => p.type !== 'advance');
export const paidOf = w => (w.payments || []).reduce((s, p) => s + sign(p), 0);
/** Final bill after discount (completed works). */
export const netChargeOf = w => Math.max(0, (+w.charge || 0) - (+w.discount || 0));
/** The headline amount of a work: the final bill once completed, otherwise the quote. */
export const amountOf = w => w.status === 'completed' ? netChargeOf(w) : (+w.estCharge || 0);
/** Money still owed on a completed work. Estimates and bookings are not billed yet. */
export const balanceOf = w => w.status === 'completed' ? Math.max(0, netChargeOf(w) - paidOf(w)) : 0;
export const isOverdue = w => balanceOf(w) > 0 && w.balanceDueDate && w.balanceDueDate < todayISO();
export const workTitle = w => w.category || 'Tattoo work';
export const workEnd = w => w.endDate && w.endDate >= w.startDate ? w.endDate : w.startDate;
export const workDays = w => w.startDate ? daysBetween(w.startDate, workEnd(w)) + 1 : 0;
/** The day a completed work is billed on. */
export const billedOn = w => workEnd(w) || (w.completedAt || w.updatedAt || w.createdAt || now()).slice(0, 10);
/** Hours this work blocks on each of its days. */
export const hoursPerDay = w => {
  const wd = +state.settings.workdayHours || 8;
  return +w.estHours > 0 ? Math.min(wd, +w.estHours / Math.max(1, workDays(w))) : wd;
};
export const fmtMins = m => { m = Math.round(+m || 0); if (!m) return ''; const h = Math.floor(m / 60), r = m % 60; return [h ? `${h} hr${h > 1 ? 's' : ''}` : '', r ? `${r} min${r > 1 ? 's' : ''}` : ''].filter(Boolean).join(' '); };
export const fmtHours = h => { h = +h || 0; return h ? fmtMins(h * 60) : ''; };
/** End of the appointment: the saved end time, or start + planned hours for one day. */
export function slotEnd(w) {
  if (w.endTime) return w.endTime;
  if (!w.startTime) return '';
  const [h, m] = w.startTime.split(':').map(Number), end = h * 60 + m + Math.round(hoursPerDay(w) * 60);
  return `${String(Math.floor(end / 60) % 24).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`;
}

/**
 * Save a work. work.payments is the full list (advance + split payments).
 * images: { ref, final } — each undefined = unchanged, null = remove, dataURL = replace.
 */
export async function saveWork(work, images = {}) {
  const prev = work.id ? getWork(work.id) : null;
  const base = { needles: [], colours: [], estNeedles: [], estColours: [], reschedules: [], ...work, v: SCHEMA };
  base.payments = (base.payments || []).filter(p => +p.amount > 0).map(p => ({ id: p.id || uid(), date: p.date || todayISO(), amount: Math.round(+p.amount), mode: normalizeMode(p.mode), type: p.type || 'payment' }));
  base.charge = Math.max(0, Math.round(+base.charge || 0));
  base.estCharge = Math.max(0, Math.round(+base.estCharge || 0));
  base.discount = Math.max(0, Math.round(+base.discount || 0));
  if (base.status === 'completed' && !prev?.completedAt) base.completedAt = now();
  if (balanceOf(base) === 0) base.balanceDueDate = '';

  // Needles: one of each final needle is taken from stock when the work is completed.
  const same = (a, b) => a.length === b.length && a.every(x => b.includes(x));
  let want = {};
  if (base.status === 'completed') {
    want = prev && prev.status === 'completed' && same(prev.needles || [], base.needles) ? { ...(prev.stockDeducted || {}) }
      : Object.fromEntries(base.needles.map(id => [id, 1]));
  }
  const rec = await upsert('works', state.works, { ...base, stockDeducted: want });
  await applyStockDelta(prev?.stockDeducted || {}, want);
  for (const [kind, data] of Object.entries(images)) {
    if (data === undefined) continue;
    const key = imageKey(rec.id, kind);
    if (data) await db.put('images', { id: key, data }); else await db.delete('images', key);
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
  await db.delete('images', imageKey(id, 'ref'));
  await db.delete('images', imageKey(id, 'final'));
}
const imageKey = (id, kind) => kind === 'final' ? `${id}:final` : id;
/** Full-size image: kind 'ref' (reference design) or 'final' (finished tattoo photo). */
export const getImage = (id, kind = 'ref') => db.get('images', imageKey(id, kind)).then(r => r ? r.data : null);
/** Thumbnail for lists: the final photo once there is one, otherwise the reference. */
export const thumbOf = w => w.finalThumb || w.thumb || null;

/** Move a scheduled work to a new date / time and keep the old one in its history. */
export async function rescheduleWork(id, { startDate, endDate, startTime, endTime, reason }) {
  const w = getWork(id);
  const hist = [...(w.reschedules || []), { startDate: w.startDate, endDate: workEnd(w), startTime: w.startTime || '', endTime: w.endTime || '', at: now(), reason: reason || '' }];
  return saveWork({ ...w, startDate, endDate: endDate && endDate >= startDate ? endDate : startDate, startTime, endTime, reschedules: hist });
}

/**
 * Cancel an Estimate or Scheduled work. The booked slot is released (cancelled works never
 * count on the calendar); the old dates stay on the record for history.
 * by: 'party' (client) or 'owner' (studio).
 */
export async function cancelWork(id, { by, note }) {
  const w = getWork(id);
  if (!w || !['estimate', 'scheduled'].includes(w.status)) return w;
  return saveWork({ ...w, status: 'cancelled', cancel: { by: by === 'owner' ? 'owner' : 'party', note: note || '', at: now(), from: w.status } });
}
/** Undo a cancellation: the work goes back to the stage it was cancelled from. */
export async function restoreWork(id) {
  const w = getWork(id);
  if (!w || w.status !== 'cancelled') return w;
  const { cancel, ...rest } = w;
  return saveWork({ ...rest, status: cancel?.from || 'estimate', cancelHistory: [...(w.cancelHistory || []), { ...cancel, restoredAt: now() }] });
}
export const cancelBadge = w => w.status === 'cancelled' ? `Cancelled (${CANCEL_SHORT[w.cancel?.by] || 'Party'})` : '';

/**
 * What a payment was for: 'Advance' (at booking), 'Final' (on the bill date), 'Balance Collection'
 * (collected after the bill date against a pending balance) or 'Refund'.
 */
export function payStage(p, w) {
  if (p.type === 'advance') return 'Advance';
  if (p.type === 'refund') return 'Refund';
  return w && w.status === 'completed' && p.date > billedOn(w) ? 'Balance Collection' : 'Final';
}
export const PAY_STAGES = ['Advance', 'Final', 'Balance Collection'];

/**
 * Void a saved payment. Saved payments are never edited in place; a wrong entry is removed here
 * with a reason, and kept in work.voidedPayments so the change can be traced later.
 */
export async function voidPayment(workId, paymentId, reason) {
  const w = getWork(workId);
  const p = (w?.payments || []).find(x => x.id === paymentId);
  if (!p) return w;
  return saveWork({
    ...w,
    payments: w.payments.filter(x => x.id !== paymentId),
    voidedPayments: [...(w.voidedPayments || []), { ...p, stage: payStage(p, w), voidedAt: now(), reason: String(reason || '').trim() }],
  });
}

/**
 * Change a saved payment's amount, mode or date (after the owner confirms). The previous values are
 * kept in work.paymentEdits so the change can be traced later.
 */
export async function editPayment(workId, paymentId, { amount, mode, date }) {
  const w = getWork(workId);
  const p = (w?.payments || []).find(x => x.id === paymentId);
  if (!p) return w;
  const after = { amount: Math.round(+amount || 0), mode: normalizeMode(mode), date: date || p.date };
  return saveWork({
    ...w,
    payments: w.payments.map(x => x.id === paymentId ? { ...x, ...after } : x),
    paymentEdits: [...(w.paymentEdits || []), { id: p.id, type: p.type, before: { amount: p.amount, mode: p.mode, date: p.date }, after, at: now() }],
  });
}

/** Record a payment against a work's balance (Reports → Record payment). */
export async function addPayment(id, { amount, mode, date }) {
  const w = getWork(id);
  return saveWork({ ...w, payments: [...(w.payments || []), { amount, mode, date, type: 'payment' }] });
}

/** Studio address as print lines; falls back to the single address box from earlier versions. */
export function studioAddressLines() {
  const s = state.settings;
  const cityLine = [s.addrCity, s.addrDistrict].filter(Boolean).join(', ');
  const stateLine = [s.addrState, s.addrPin].filter(Boolean).join(' – ');
  const lines = [s.addrStreet, cityLine, stateLine].filter(Boolean);
  return lines.length ? lines : String(s.studioAddress || '').split('\n').map(l => l.trim()).filter(Boolean);
}

/** Document kind for each stage. */
export const DOC_FOR = { estimate: 'estimate', scheduled: 'booking', completed: 'invoice', cancelled: 'estimate' };
const DOC_NUM = {
  estimate: { field: 'estimateNo', date: 'estimateDate', seq: 'estimateSeq', prefix: 'EST-' },
  booking: { field: 'bookingNo', date: 'bookingDate', seq: 'bookingSeq', prefix: 'BKG-' },
  invoice: { field: 'invoiceNo', date: 'invoiceDate', seq: 'invoiceSeq', prefix: 'INV-' },
};
/** Give a work its EST- / BKG- / INV- number (once) and stamp when the document was issued. */
export async function issueDoc(work, kind) {
  const d = DOC_NUM[kind];
  let rec = getWork(work.id) || work;
  if (!rec[d.field]) {
    const seq = (+state.settings[d.seq] || 0) + 1;
    await saveSetting(d.seq, seq);
    rec = { ...rec, [d.field]: d.prefix + String(seq).padStart(4, '0'), [d.date]: todayISO() };
  }
  if (kind === 'invoice') rec = { ...rec, invoicedAt: now() };
  if (rec.id) {
    await db.put('works', rec);
    const i = state.works.findIndex(x => x.id === rec.id);
    if (i >= 0) state.works[i] = rec;
  }
  return rec;
}

// ---------- Money ----------
/** Every payment across all works, with its work attached. */
export const ledger = () => state.works.flatMap(w => (w.payments || []).map(p => ({ ...p, signed: sign(p), work: w })));
export const collectedBetween = (from, to) => ledger().filter(p => p.date >= from && p.date <= to).reduce((s, p) => s + p.signed, 0);
/** Final bills of works completed in the period. */
export const billedBetween = (from, to) => state.works.filter(w => w.status === 'completed' && billedOn(w) >= from && billedOn(w) <= to).reduce((s, w) => s + netChargeOf(w), 0);
export const receivable = () => state.works.reduce((s, w) => s + balanceOf(w), 0);
export const pendingWorks = () => state.works.filter(w => balanceOf(w) > 0)
  .sort((a, b) => (a.balanceDueDate || '9999').localeCompare(b.balanceDueDate || '9999') || billedOn(a).localeCompare(billedOn(b)));
export const expensesBetween = (from, to, cat) => state.expenses.filter(e => e.date >= from && e.date <= to && (!cat || e.category === cat)).reduce((s, e) => s + (+e.amount || 0), 0);
export const monthRange = (y, m) => [isoOf(new Date(y, m, 1)), isoOf(new Date(y, m + 1, 0))];

/**
 * Enquiry → booking → completion funnel for works created (enquired) in the period,
 * each counted at the stage it is at now.
 */
export function funnelBetween(from, to) {
  const ws = state.works.filter(w => { const d = (w.createdAt || '').slice(0, 10); return d >= from && d <= to; });
  const n = st => ws.filter(w => w.status === st).length;
  const cancelled = ws.filter(w => w.status === 'cancelled');
  const total = ws.length, completed = n('completed');
  return {
    total, pending: n('estimate'), scheduled: n('scheduled'), completed,
    cancelled: cancelled.length,
    cancelledParty: cancelled.filter(w => w.cancel?.by !== 'owner').length,
    cancelledOwner: cancelled.filter(w => w.cancel?.by === 'owner').length,
    conversion: total ? Math.round(completed / total * 1000) / 10 : 0,
  };
}

// ---------- Calendar ----------
/** What a calendar day looks like: hours booked (scheduled/completed) and pending (estimates), and its works. */
export function dayInfo(iso) {
  const works = state.works.filter(w => w.status !== 'cancelled' && w.startDate && w.startDate <= iso && workEnd(w) >= iso);
  let booked = 0, pending = 0, value = 0;
  for (const w of works) {
    const h = hoursPerDay(w);
    if (w.status === 'estimate') pending += h; else booked += h;
    value += amountOf(w) / Math.max(1, workDays(w));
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
export const itemInUse = id => state.works.filter(w => [w.needles, w.colours, w.estNeedles, w.estColours].some(l => (l || []).includes(id))).length;
async function adjustStock(id, delta) {
  const it = getItem(id);
  if (it && delta) await saveItem({ ...it, quantity: Math.max(0, (+it.quantity || 0) + delta) });
}

// ---------- Expenses ----------
/**
 * Save an expense. A "Consumables & Stock" purchase of a needle or colour adds its quantity
 * to that item's stock in Accessories; editing or deleting the expense moves the stock back.
 */
export async function saveExpense(e) {
  const prev = e.id ? state.expenses.find(x => x.id === e.id) : null;
  const sync = e.category === EXP.stock && e.itemId && +e.qty > 0 && ['Needle', 'Colour'].includes(e.stockType) ? { itemId: e.itemId, qty: Math.round(+e.qty) } : null;
  const r = await upsert('expenses', state.expenses, { ...e, v: 4, mode: e.mode ? normalizeMode(e.mode) : e.mode, amount: Math.round(+e.amount || 0), stockSync: sync });
  if (prev?.stockSync) await adjustStock(prev.stockSync.itemId, -prev.stockSync.qty);
  if (sync) await adjustStock(sync.itemId, sync.qty);
  state.expenses.sort(byExpense);
  return r;
}
export async function deleteExpense(id) {
  const e = state.expenses.find(x => x.id === id);
  if (e?.stockSync) await adjustStock(e.stockSync.itemId, -e.stockSync.qty);
  await remove('expenses', state.expenses, id);
}

// ---------- Leftover demo records (old Demo data tool; removed automatically on start) ----------
export const hasDemo = () => ['clients', 'works', 'inventory', 'expenses'].some(k => state[k].some(r => r.demo));
export async function removeDemo() {
  for (const w of state.works.filter(w => w.demo)) { await db.delete('images', w.id); await db.delete('images', `${w.id}:final`); }
  for (const k of ['works', 'clients', 'inventory', 'expenses']) {
    for (const r of state[k].filter(r => r.demo)) await db.delete(k, r.id);
    state[k] = state[k].filter(r => !r.demo);
  }
}
