// Generates the PWA PNG icons with no dependencies: node tools/make-icons.js
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const OUT = path.join(__dirname, '..', 'www', 'icons');
fs.mkdirSync(OUT, { recursive: true });

// INKHOUSE palette: graphite background, copper ink drop, ivory needle line
const BG = [23, 25, 29], COPPER = [183, 121, 93], IVORY = [233, 227, 218];

function crcTable() { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; }
const CRC = crcTable();
const crc32 = buf => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, px) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) { raw[y * (size * 4 + 1)] = 0; px.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

// signed distance helpers in unit space (0..1)
const sdCircle = (x, y, cx, cy, r) => Math.hypot(x - cx, y - cy) - r;
function sdSegment(x, y, ax, ay, bx, by, r) {
  const pax = x - ax, pay = y - ay, bax = bx - ax, bay = by - ay;
  const h = Math.max(0, Math.min(1, (pax * bax + pay * bay) / (bax * bax + bay * bay)));
  return Math.hypot(pax - bax * h, pay - bay * h) - r;
}
function sdTriangle(px, py, a, b, c) {
  const e = [[b[0] - a[0], b[1] - a[1]], [c[0] - b[0], c[1] - b[1]], [a[0] - c[0], a[1] - c[1]]];
  const v = [[px - a[0], py - a[1]], [px - b[0], py - b[1]], [px - c[0], py - c[1]]];
  const q = e.map((ei, k) => { const h = Math.max(0, Math.min(1, (v[k][0] * ei[0] + v[k][1] * ei[1]) / (ei[0] * ei[0] + ei[1] * ei[1]))); return [v[k][0] - ei[0] * h, v[k][1] - ei[1] * h]; });
  const sgn = Math.sign(e[0][0] * e[2][1] - e[0][1] * e[2][0]);
  let d = Infinity, sv = Infinity;
  q.forEach((qi, k) => { d = Math.min(d, qi[0] * qi[0] + qi[1] * qi[1]); sv = Math.min(sv, sgn * (v[k][0] * e[k][1] - v[k][1] * e[k][0])); });
  return -Math.sqrt(d) * Math.sign(sv);
}
function sdRoundRect(x, y, r) { const qx = Math.abs(x - .5) - (.5 - r), qy = Math.abs(y - .5) - (.5 - r); return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r; }

function render(size, maskable) {
  const px = Buffer.alloc(size * size * 4);
  const aa = 1.2 / size;
  const cov = d => Math.max(0, Math.min(1, 0.5 - d / aa));
  const s = maskable ? 0.78 : 1; // keep artwork inside the maskable safe zone
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const X = (i + .5) / size, Y = (j + .5) / size;
    const x = (X - .5) / s + .5, y = (Y - .5) / s + .5;
    let col = [0, 0, 0], a = 0;
    const blend = (c, k) => { col = col.map((v, n) => v * (1 - k) + c[n] * k); a = a + k * (1 - a); };
    blend(BG, maskable ? 1 : cov(sdRoundRect(X, Y, .22)));
    // ink drop outline = outer drop minus inner drop (both with tangent sides, so the outline stays smooth)
    const drop = (r, apexY) => {
      const cy = .585, k = r / (cy - apexY); // sine of the half-angle at the apex
      const tx = r * Math.sqrt(1 - k * k), ty = cy - r * k;
      return Math.min(sdCircle(x, y, .5, cy, r), sdTriangle(x, y, [.5, apexY], [.5 - tx, ty], [.5 + tx, ty]));
    };
    const t = .028, sinA = .2 / (.585 - .18);
    blend(COPPER, cov(Math.max(drop(.2 + t, .18 - t / sinA), -drop(.2 - t, .18 + t / sinA))));
    // needle line
    blend(IVORY, cov(sdSegment(x, y, .5, .44, .5, .70, .026)));
    const o = (j * size + i) * 4;
    px[o] = Math.round(col[0]); px[o + 1] = Math.round(col[1]); px[o + 2] = Math.round(col[2]); px[o + 3] = Math.round(a * 255);
  }
  return png(size, px);
}

fs.writeFileSync(path.join(OUT, 'icon-192.png'), render(192, false));
fs.writeFileSync(path.join(OUT, 'icon-512.png'), render(512, false));
fs.writeFileSync(path.join(OUT, 'icon-maskable-512.png'), render(512, true));
console.log('Icons written to', OUT);
