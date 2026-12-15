// Demonstration data for a solo studio. Every record carries demo: true and can be removed in one step.
import { db, uid } from './db.js';
import { needleName, isoOf, addDaysISO, todayISO, CATEGORIES } from './store.js';

const FIRST = ['Arjun', 'Meera', 'Rahul', 'Ananya', 'Vishnu', 'Diya', 'Nikhil', 'Sneha', 'Aditya', 'Fathima', 'Kiran', 'Riya', 'Jithin', 'Aparna', 'Sameer', 'Neha', 'Rohan', 'Lakshmi'];
const LAST = ['Menon', 'Nair', 'Thomas', 'Pillai', 'Varghese', 'Iyer', 'Joseph', 'Kurian', 'Das', 'Rahman', 'George', 'Shenoy'];
const NICK = ['', '', 'Appu', '', 'Kichu', '', '', 'Chinnu', '', '', 'KD', '', '', '', 'Sam', '', '', ''];
const PLACES = ['Kochi', 'Kakkanad', 'Edappally', 'Thrissur', 'Aluva', 'Kottayam', 'Palarivattom', 'Fort Kochi', 'Kozhikode', 'Thiruvananthapuram'];
const DESIGNS = {
  'Colour Tattoo': ['Koi fish with cherry blossoms — right forearm', 'Watercolour hummingbird — shoulder blade', 'Neo-traditional rose — upper arm', 'Japanese wave sleeve, session', 'Tiger head — calf'],
  'Line Tattoo': ['Fine-line mountain range — inner wrist', 'Minimal compass — ankle', 'Script “Amma” with heartbeat line — forearm', 'Geometric deer — forearm', 'Constellation — collarbone'],
  'Shading Tattoo': ['Black & grey lion — outer forearm', 'Mandala with dotwork — back', 'Clock and compass realism — upper arm', 'Feather to birds — side ribs', 'Angel wings — upper back'],
  'Portrait Tattoo': ['Father portrait — forearm', 'Pet dog portrait — calf', 'Grandmother portrait — upper arm', 'Couple portrait — chest'],
};
const NEEDLES = [['08', '03', 'RL', 40], ['08', '05', 'RL', 32], ['08', '07', 'RL', 18], ['10', '03', 'RL', 25], ['10', '05', 'RL', 3], ['10', '04', 'RS', 14], ['10', '07', 'RM', 22], ['10', '09', 'RM', 12], ['10', '11', 'RM', 0], ['12', '05', 'M', 9], ['12', '13', 'RM', 16]];
const COLOURS = [['Lining Black', '#141414', 6], ['Deep Red', '#A61B29', 3], ['Orange', '#E8731A', 2], ['Green', '#2E7D4F', 1], ['Royal Blue', '#1F4FA8', 2], ['Sunflower Yellow', '#F2C230', 0], ['Opaque White', '#F7F5F0', 4], ['Grey Wash', '#8A8580', 5]];

let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const pick = a => a[Math.floor(rnd() * a.length)];
const between = (a, b) => Math.round(a + rnd() * (b - a));

/** A simple procedural "tattoo flash" tile so demo works have thumbnails. */
function art(colours, kind) {
  const c = document.createElement('canvas'); c.width = c.height = 360;
  const x = c.getContext('2d');
  x.fillStyle = pick(['#EED9C4', '#E2C2A4', '#D3A984', '#C69472', '#F3E3D3']); x.fillRect(0, 0, 360, 360);
  x.lineCap = 'round'; x.lineJoin = 'round';
  const ink = '#1d1a18';
  if (kind === 'Line Tattoo') {
    x.strokeStyle = ink; x.lineWidth = 3;
    x.beginPath(); x.moveTo(40, 250); x.lineTo(120, 140); x.lineTo(170, 200); x.lineTo(230, 110); x.lineTo(320, 250); x.stroke();
    x.beginPath(); x.arc(250, 90, 22, 0, Math.PI * 2); x.stroke();
    x.beginPath(); x.moveTo(30, 280); x.lineTo(330, 280); x.stroke();
  } else if (kind === 'Portrait Tattoo') {
    const g = x.createRadialGradient(180, 170, 20, 180, 180, 130); g.addColorStop(0, '#9b938b'); g.addColorStop(1, 'rgba(40,36,33,.9)');
    x.fillStyle = g; x.beginPath(); x.ellipse(180, 175, 85, 110, 0, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#e9e1d8'; x.beginPath(); x.ellipse(150, 160, 10, 6, 0, 0, Math.PI * 2); x.ellipse(210, 160, 10, 6, 0, 0, Math.PI * 2); x.fill();
  } else {
    const fill = kind === 'Colour Tattoo' ? colours : ['#3a3633', '#6d6762', '#9e9893'];
    for (let r = 120; r > 15; r -= 22) {
      x.fillStyle = fill[(r / 22 | 0) % fill.length]; x.strokeStyle = ink; x.lineWidth = 4;
      x.beginPath();
      for (let a = 0; a <= Math.PI * 2 + .01; a += Math.PI / 5) { const rr = r * (a / (Math.PI / 5) % 2 < 1 ? 1 : .82); x.lineTo(180 + Math.cos(a + r) * rr, 180 + Math.sin(a + r) * rr); }
      x.closePath(); x.fill(); x.stroke();
    }
  }
  return { full: c.toDataURL('image/jpeg', .82), thumb: (() => { const t = document.createElement('canvas'); t.width = t.height = 200; t.getContext('2d').drawImage(c, 0, 0, 200, 200); return t.toDataURL('image/jpeg', .8); })() };
}

export async function loadDemo(progress = () => {}) {
  seed = 7;
  const t = todayISO(), now = new Date().toISOString();
  const items = [
    ...NEEDLES.map(([gauge, count, config, quantity]) => ({ id: uid(), category: 'Needles', gauge, count, config, name: needleName(gauge, count, config), quantity, minStock: '', createdAt: now, demo: true })),
    ...COLOURS.map(([name, hex, quantity]) => ({ id: uid(), category: 'Ink', name, hex, quantity, minStock: '', createdAt: now, demo: true })),
  ];
  const needles = items.filter(i => i.category === 'Needles'), inks = items.filter(i => i.category === 'Ink');

  const clients = FIRST.map((f, i) => ({
    id: uid(), firstName: f, lastName: LAST[i % LAST.length], nickName: NICK[i], location: PLACES[i % PLACES.length],
    mobile: '900000' + String(1001 + i * 37).padStart(4, '0'), age: between(19, 46),
    createdAt: new Date(Date.now() - (FIRST.length - i) * 20 * 86400000).toISOString(), demo: true,
  }));

  const works = [], images = [];
  const add = (status, start, extra = {}) => {
    const category = pick(CATEGORIES), cl = pick(clients);
    const days = category === 'Portrait Tattoo' || rnd() < .12 ? 2 : 1;
    const est = category === 'Line Tattoo' ? pick([1.5, 2, 2.5]) : category === 'Portrait Tattoo' ? pick([8, 10, 12]) : pick([3, 4, 5, 6]);
    const charge = Math.round(est * pick([1800, 2000, 2200, 2500]) / 500) * 500;
    const cols = category === 'Colour Tattoo' ? [inks[0], pick(inks.slice(1, 6)), pick(inks.slice(1, 6))] : [inks[0], inks[7]];
    const w = {
      id: uid(), v: 3, clientId: cl.id, status, category, description: pick(DESIGNS[category]),
      startDate: start, endDate: start ? addDaysISO(start, days - 1) : '', startTime: start ? pick(['10:00', '10:30', '11:00', '14:00', '15:30']) : '',
      estHours: est, actualMins: status === 'completed' ? Math.round(est * 60 * (0.85 + rnd() * 0.35) / 5) * 5 : '',
      needles: [...new Set([pick(needles).id, pick(needles).id])], colours: [...new Set(cols.map(c => c.id))],
      charge, paymentMode: pick(['GPAY', 'GPAY', 'CASH', 'EMI']), note: status === 'completed' ? 'Keep wrapped 3 hours, wash gently, thin layer of ointment 2× a day for a week.' : '',
      payments: [], stockDeducted: {}, createdAt: new Date((start && start < t ? new Date(start + 'T09:00') : new Date(Date.now() - between(1, 9) * 86400000)).getTime() - between(2, 20) * 86400000).toISOString(), demo: true, ...extra,
    };
    if (status === 'completed') {
      const bal = rnd() < .15 ? pick([500, 1000, 1500]) : 0;
      w.payments.push({ id: uid(), date: w.endDate, amount: charge - bal, mode: w.paymentMode, type: 'payment' });
      w.invoiceNo = '';
    } else if (status === 'scheduled' && rnd() < .7) {
      const paidOn = addDaysISO(start, -between(3, 12));
      w.payments.push({ id: uid(), date: paidOn < t ? paidOn : t, amount: Math.round(charge * .3 / 100) * 100, mode: w.paymentMode, type: 'payment' });
    }
    w.paid = w.payments.reduce((s, p) => s + p.amount, 0);
    if (rnd() < .8) { const a = art(cols.map(c => c.hex), category); w.thumb = a.thumb; images.push({ id: w.id, data: a.full }); }
    works.push(w);
  };

  // ~14 months of finished work, busier recently
  for (let d = -420; d < 0; d += between(4, 9)) add('completed', addDaysISO(t, d));
  for (let d = -6; d < 0; d += 3) add('completed', addDaysISO(t, d));
  // upcoming bookings and open estimates
  for (const d of [0, 1, 2, 4, 5, 8, 11, 15, 19, 24]) add('scheduled', addDaysISO(t, d));
  for (const d of [3, 9, 13, 22]) add('estimate', addDaysISO(t, d));
  add('estimate', ''); add('estimate', '');
  progress(40);

  const expenses = [];
  const d0 = new Date();
  for (let m = 13; m >= 0; m--) {
    const first = new Date(d0.getFullYear(), d0.getMonth() - m, 1);
    const day = n => isoOf(new Date(first.getFullYear(), first.getMonth(), n));
    if (m > 0 || d0.getDate() >= 5) expenses.push({ id: uid(), category: 'Studio Rent', amount: 15000, date: day(5), note: 'Monthly studio rent', demo: true, createdAt: now });
    if (first.getMonth() % 2 === 0 && (m > 0 || d0.getDate() >= 12)) expenses.push({ id: uid(), category: 'Electricity Bill', amount: between(5200, 8400), date: day(12), note: `KSEB bi-monthly bill · Consumer No. 1155${String(4400 + m).padStart(5, '0')}`, demo: true, createdAt: now });
    if (rnd() < .7 && (m > 0 || d0.getDate() >= 18)) expenses.push({ id: uid(), category: 'Consumables / Maintenance', amount: between(1200, 4800), date: day(18), note: pick(['Gloves, wrap & green soap', 'Machine service', 'Cartridge order', 'Stencil paper & ink caps']), demo: true, createdAt: now });
  }
  expenses.push({ id: uid(), category: 'Other', amount: 2499, date: addDaysISO(t, -between(2, 10)), note: 'Instagram promotion', demo: true, createdAt: now });

  await db.bulkPut('inventory', items);
  await db.bulkPut('clients', clients);
  progress(60);
  await db.bulkPut('works', works);
  for (const im of images) await db.put('images', im);
  await db.bulkPut('expenses', expenses);
  progress(100);
  return { clients: clients.length, works: works.length };
}

