// Demonstration data. Every record is marked demo:true, shown with a "Demo" tag, and can be removed in one step.
// Sample payments are illustrations only and are never real transactions.
import { state, saveClient, saveArtist, saveItem, saveWork, recordStock, saveFollowup, getItem, needleName } from './store.js';
import { todayISO, addDays } from './ui.js';
import { uid } from './db.js';

let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = a => a[Math.floor(rnd() * a.length)];
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));

/** Small generative "flash" artwork as an SVG data URL, so projects have images without bundling photos. */
function art(kind, i) {
  const ink = ['#17191D', '#292C31', '#3A2E2A'][i % 3], accent = ['#B7795D', '#899A87', '#A9788F', '#7A8CA6', '#C2A15A'][i % 5];
  const bg = ['#E9E3DA', '#EFE9E1', '#E4DDD2', '#F1ECE4'][i % 4];
  let g = '';
  if (kind === 0) { // mandala
    for (let k = 0; k < 12; k++) g += `<ellipse cx="100" cy="62" rx="9" ry="30" transform="rotate(${k * 30} 100 100)" fill="none" stroke="${ink}" stroke-width="2"/>`;
    g += `<circle cx="100" cy="100" r="16" fill="${accent}"/><circle cx="100" cy="100" r="58" fill="none" stroke="${ink}" stroke-width="1.5" stroke-dasharray="2 5"/>`;
  } else if (kind === 1) { // rose
    for (let k = 0; k < 5; k++) g += `<path d="M100 ${70 + k * 4} c ${22 - k * 3} -${20 - k * 2} ${46 - k * 6} ${10 + k} ${0} ${42 - k * 5} c -${46 - k * 6} -${32 - k * 4} -${22 - k * 3} -${62 - k * 4} 0 -${42 - k * 5}z" fill="${k % 2 ? accent : 'none'}" fill-opacity=".85" stroke="${ink}" stroke-width="2"/>`;
    g += `<path d="M100 130 C 96 150 104 165 98 185" stroke="${ink}" stroke-width="2.5" fill="none"/><path d="M99 150 c -20 -8 -30 0 -34 6 c 14 4 26 2 34 -6zM100 165 c 18 -10 30 -4 34 2 c -14 6 -26 4 -34 -2z" fill="#899A87" stroke="${ink}" stroke-width="1.5"/>`;
  } else if (kind === 2) { // geometric
    g += `<polygon points="100,30 160,135 40,135" fill="none" stroke="${ink}" stroke-width="2.5"/><polygon points="100,170 40,65 160,65" fill="none" stroke="${ink}" stroke-width="2.5"/>
      <circle cx="100" cy="100" r="30" fill="${accent}" fill-opacity=".9"/><circle cx="100" cy="100" r="72" fill="none" stroke="${ink}" stroke-width="1.5"/>`;
  } else if (kind === 3) { // wave lines
    for (let k = 0; k < 7; k++) g += `<path d="M30 ${60 + k * 13} q 17 -14 35 0 t 35 0 t 35 0 t 35 0" fill="none" stroke="${k === 3 ? accent : ink}" stroke-width="${k === 3 ? 4 : 2}"/>`;
    g += `<circle cx="140" cy="48" r="14" fill="none" stroke="${ink}" stroke-width="2"/>`;
  } else { // swallow / bird
    g += `<path d="M40 110 C 70 80 95 85 105 100 C 120 70 150 55 172 60 C 150 72 138 88 130 104 C 150 102 165 112 170 125 C 150 118 130 120 112 128 C 98 150 70 152 50 140 C 68 136 82 126 90 116 C 75 112 58 112 40 110Z" fill="${accent}" stroke="${ink}" stroke-width="2.5" stroke-linejoin="round"/><circle cx="112" cy="104" r="2.5" fill="${ink}"/>`;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="${bg}"/>${g}</svg>`;
  return 'data:image/svg+xml;base64,' + btoa(svg);
}

export async function loadDemo(onProgress) {
  seed = 7;
  const t = todayISO();
  const D = true;
  const artists = [];
  for (const a of [
    { name: 'Kabir Rao', specialty: 'Realism & portraits', commission: 45, colour: '#B7795D', phone: '98450 11223', weeklyHours: 40 },
    { name: 'Meera Iyer', specialty: 'Fine line & botanical', commission: 40, colour: '#899A87', phone: '98450 44556', weeklyHours: 36 },
    { name: 'Arjun Das', specialty: 'Neo-traditional colour', commission: 35, colour: '#7A8CA6', phone: '98450 77889', weeklyHours: 32 },
  ]) artists.push(await saveArtist({ ...a, active: true, demo: D }));

  const inv = {}, targets = {};
  const addItem = async (it, qty, price, supplier, daysAgo) => {
    const r = await saveItem({ ...it, quantity: 0, unitPrice: price, supplier, minStock: it.minStock ?? 5, purchaseDate: addDays(t, -daysAgo), demo: D });
    await recordStock(r, { type: 'purchase', qty, date: addDays(t, -daysAgo), unitPrice: price, supplier, note: 'Sample purchase', demo: D });
    inv[r.name] = r; targets[r.id] = { qty, price, supplier };
    return r;
  };
  for (const [g, c, cfg, q] of [['10', '03', 'RL', 40], ['10', '05', 'RL', 32], ['10', '07', 'RL', 6], ['10', '09', 'RM', 26], ['12', '11', 'RM', 18], ['10', '07', 'RS', 4], ['08', '03', 'RL', 22], ['12', '13', 'M', 12]])
    await addItem({ category: 'Needles', gauge: g, count: c, config: cfg, name: needleName(g, c, cfg), description: 'Cartridge, box of 20', minStock: 8 }, q, 38, 'Inkline Supplies, Mumbai', int(10, 60));
  for (const [n, hex, q] of [['Lining Black', '#111111', 9], ['Shader Grey Wash', '#7A7A7A', 6], ['Crimson Red', '#B0182B', 3], ['Ocean Blue', '#1F5FA8', 5], ['Leaf Green', '#2E7D4F', 4], ['Sunflower Yellow', '#E7B416', 2], ['Pure White', '#F7F7F2', 7]])
    await addItem({ category: 'Ink', name: n, hex, description: '30 ml bottle', minStock: 3 }, q, 1450, 'Dynamic Ink India', int(15, 90));
  await addItem({ category: 'Consumables', name: 'Nitrile gloves (box)', description: 'Black, size M, 100 pcs', minStock: 4 }, 12, 520, 'MedSafe Distributors', 12);
  await addItem({ category: 'Consumables', name: 'Stencil transfer paper', description: 'Thermal, 100 sheets', minStock: 2 }, 3, 1800, 'Inkline Supplies, Mumbai', 40);
  await addItem({ category: 'Consumables', name: 'Ink caps (pack)', description: 'Assorted, 1000 pcs', minStock: 2 }, 5, 450, 'Inkline Supplies, Mumbai', 25);
  await addItem({ category: 'Safety Products', name: 'Barrier film roll', description: '1200 sheets', minStock: 2 }, 4, 950, 'MedSafe Distributors', 30);
  await addItem({ category: 'Safety Products', name: 'Green soap concentrate', description: '1 litre', minStock: 2 }, 1, 1100, 'MedSafe Distributors', 70);
  await addItem({ category: 'Aftercare Products', name: 'Healing balm tin', description: '30 g, sold to clients', minStock: 10 }, 34, 210, 'Skin Aftercare Co.', 18);
  await addItem({ category: 'Aftercare Products', name: 'Second-skin film roll', description: '15 cm × 10 m', minStock: 3 }, 6, 2400, 'Skin Aftercare Co.', 22);
  await addItem({ category: 'Equipment', name: 'Wireless pen machine', description: '3.5 mm stroke', minStock: 0 }, 3, 28500, 'Pro Tattoo Gear', 200);
  await addItem({ category: 'Equipment', name: 'Power supply unit', description: 'Digital, dual output', minStock: 0 }, 2, 9800, 'Pro Tattoo Gear', 200);
  onProgress && onProgress(30);

  const first = ['Aarav', 'Diya', 'Rohan', 'Ananya', 'Vikram', 'Isha', 'Kunal', 'Sneha', 'Aditya', 'Priya', 'Nikhil', 'Tanvi', 'Siddharth', 'Riya', 'Farhan', 'Neha', 'Yash', 'Kavya', 'Rahul', 'Zara'];
  const last = ['Shah', 'Mehta', 'Kapoor', 'Nair', 'Reddy', 'Sharma', 'Pillai', 'Desai', 'Bose', 'Khan', 'Joshi', 'Menon', 'Gupta', 'Fernandes', 'Kulkarni', 'Singh', 'Rao', 'Patel', 'Verma', 'DSouza'];
  const nicks = ['', '', 'Ash', '', 'Vicky', '', 'Kay', '', 'Adi', '', 'Nik', '', 'Sid', '', '', '', '', '', 'Rahul J', ''];
  const places = ['Bandra, Mumbai', 'Koramangala, Bengaluru', 'Indiranagar, Bengaluru', 'Andheri, Mumbai', 'Kochi', 'Pune', 'Hauz Khas, Delhi', 'Anna Nagar, Chennai', 'Jubilee Hills, Hyderabad', 'Goa'];
  const prefs = ['Fine line, minimal black work', 'Colour neo-traditional, bold lines', 'Black & grey realism', 'Botanical pieces, prefers forearm and ribs', 'Geometric and dotwork', ''];
  const clients = [];
  for (let i = 0; i < 20; i++) {
    const c = await saveClient({
      firstName: first[i], lastName: last[i], nickName: nicks[i], location: pick(places), mobile: `9${int(100000000, 899999999) + 100000000}`.slice(0, 10),
      age: String(int(19, 44)), preferences: pick(prefs), notes: i % 3 ? '' : 'Sensitive skin; patch test done. Prefers weekend slots.',
      email: i % 4 ? '' : `${first[i].toLowerCase()}.${last[i].toLowerCase()}@example.com`,
      createdAt: new Date(Date.now() - int(2, 260) * 86400000).toISOString(), demo: D,
    });
    clients.push(c);
  }
  onProgress && onProgress(50);

  const projects = [
    ['Koi & peony half sleeve', 'Colour Tattoo', 'Upper arm', '25 × 15 cm', 28000, 2], ['Fine line moon phases', 'Line Tattoo', 'Spine', '18 × 3 cm', 7500, 1],
    ['Grandmother portrait', 'Portrait Tattoo', 'Forearm', '14 × 10 cm', 22000, 1], ['Geometric wolf', 'Shading Tattoo', 'Calf', '16 × 12 cm', 15000, 1],
    ['Botanical wrap', 'Line Tattoo', 'Ankle', '10 × 6 cm', 6500, 1], ['Mandala shoulder cap', 'Shading Tattoo', 'Shoulder', '20 × 20 cm', 18000, 1],
    ['Swallow pair', 'Colour Tattoo', 'Chest', '2 × 9 cm', 12000, 1], ['Script: "Still here"', 'Line Tattoo', 'Wrist', '7 × 1.5 cm', 3500, 1],
    ['Lion realism', 'Portrait Tattoo', 'Thigh', '22 × 16 cm', 32000, 2], ['Ocean wave band', 'Line Tattoo', 'Forearm', '20 × 4 cm', 8000, 1],
    ['Lotus & dotwork', 'Shading Tattoo', 'Back of neck', '8 × 8 cm', 6000, 1], ['Tiger neo-trad', 'Colour Tattoo', 'Upper arm', '18 × 12 cm', 19500, 1],
  ];
  const modes = ['UPI', 'UPI', 'GPAY', 'CASH', 'CARD'];
  const ref = () => `UPI ${int(300000, 999999)}${int(100000, 999999)}`;
  const needles = Object.values(inv).filter(i => i.category === 'Needles');
    const inkList = Object.values(inv).filter(i => i.category === 'Ink');
  const mk = async (c, p, day, status, artist, opts = {}) => {
    const [name, cat, place, size, price, days] = p;
    const startDate = addDays(t, day), endDate = addDays(startDate, days - 1);
    const pays = [];
    const dep = Math.round(price * 0.3 / 500) * 500;
    if (status !== 'Consultation' && status !== 'Cancelled' && (opts.deposit ?? true)) pays.push({ id: uid(), type: 'deposit', amount: dep, mode: pick(modes), ref: ref(), date: addDays(startDate, -int(3, 12)) });
    if (status === 'Completed') {
      if (opts.partial) pays.push({ id: uid(), type: 'payment', amount: Math.round((price - dep) / 2 / 500) * 500, mode: pick(modes), ref: ref(), date: endDate });
      else pays.push({ id: uid(), type: 'final', amount: price - dep, mode: pick(modes), ref: '', date: endDate });
    }
    if (status === 'Cancelled' && opts.refund) pays.push({ id: uid(), type: 'deposit', amount: 2000, mode: 'UPI', ref: ref(), date: addDays(startDate, -10) }, { id: uid(), type: 'refund', amount: 2000, mode: 'UPI', ref: ref(), date: addDays(startDate, -2) });
    const itemQty = {};
    if (status === 'Completed' || status === 'In Progress') {
      itemQty[pick(needles).id] = int(1, 3); itemQty[pick(needles).id] = int(1, 2);
      itemQty[inv['Healing balm tin'].id] = 1;
    }
    const kind = projects.indexOf(p) % 5;
    const thumb = status === 'Completed' || status === 'In Progress' ? art(kind, projects.indexOf(p)) : null;
    const gallery = status === 'Consultation' || status === 'Cancelled' ? [] : [{ id: uid(), kind: 'reference', thumb: art((kind + 2) % 5, projects.indexOf(p) + 3) }];
    const rec = await saveWork({
      clientId: c.id, artistId: artist.id, projectName: status === 'Consultation' ? `Consultation: ${name.toLowerCase()}` : name,
      category: status === 'Consultation' ? '' : cat, placement: place, size, description: `${cat} piece. ${place}, ${size}.`,
      status, startDate, endDate, totalDays: days, startTime: pick(['10:30', '11:00', '12:00', '14:00', '15:30', '17:00']),
      duration: status === 'Consultation' ? 1 : pick([3, 4, 5, 6]), slot: status === 'Consultation' ? pick(['am', 'pm']) : pick(['full', 'full', 'am', 'pm']),
      serviceCharge: status === 'Consultation' ? 0 : price, payments: pays, itemQty, colours: cat === 'Colour Tattoo' ? [pick(inkList).id, pick(inkList).id] : [inv['Lining Black'].id],
      thumb, gallery, note: status === 'Completed' ? 'Aftercare sheet given. Touch-up included within 6 weeks.' : '', demo: D,
      createdAt: new Date(Date.now() - (Math.max(1, -day) + int(5, 20)) * 86400000).toISOString(),
    }, { main: thumb || undefined, put: gallery.map(g => ({ id: g.id, data: g.thumb })) });
    return rec;
  };

  // history: completed work over the past ~8 months
  for (let i = 0; i < 26; i++) {
    const c = clients[i % 16], p = projects[i % projects.length], a = artists[i % 3];
    await mk(c, p, -int(4, 240), 'Completed', a, { partial: i % 7 === 3 });
  }
  // returning clients get a second recent project
  for (let i = 0; i < 5; i++) await mk(clients[i], projects[(i + 5) % projects.length], -int(1, 25), 'Completed', artists[(i + 1) % 3]);
  onProgress && onProgress(80);
  // today, upcoming and open pipeline
  await mk(clients[16], projects[0], 0, 'In Progress', artists[0]);
  await mk(clients[17], projects[7], 0, 'Scheduled', artists[1]);
  await mk(clients[6], projects[11], 1, 'Scheduled', artists[2]);
  await mk(clients[18], projects[1], 2, 'Scheduled', artists[1], { deposit: false });
  await mk(clients[9], projects[8], 4, 'Scheduled', artists[0]);
  await mk(clients[19], projects[4], 3, 'Consultation', artists[1]);
  await mk(clients[12], projects[5], 6, 'Design Pending', artists[0], { deposit: false });
  await mk(clients[3], projects[9], 9, 'Scheduled', artists[2]);
  await mk(clients[14], projects[2], 12, 'Consultation', artists[0]);
  await mk(clients[11], projects[3], 16, 'Scheduled', artists[2], { deposit: false });
  await mk(clients[15], projects[10], 21, 'Design Pending', artists[1]);
  await mk(clients[8], projects[6], -6, 'Cancelled', artists[2], { refund: true });
  // Bring stock to realistic levels after usage: restock what ran low, recount the rest.
  for (const [id, tg] of Object.entries(targets)) {
    const it = getItem(id), d = tg.qty - (+it.quantity || 0);
    if (d > 0) await recordStock(it, { type: 'purchase', qty: d, date: addDays(t, -int(2, 9)), unitPrice: tg.price, supplier: tg.supplier, note: 'Sample restock', demo: D });
    else if (d < 0) await recordStock(it, { type: 'correction', qty: d, date: addDays(t, -1), note: 'Sample stock count', demo: D });
  }
  // Older aftercare check-ins are already done.
  for (const f of state.followups.filter(f => f.demo && f.dueDate < addDays(t, -2))) await saveFollowup({ ...f, done: true, doneAt: f.dueDate });
  onProgress && onProgress(100);
}
