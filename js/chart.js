// Dependency-free chart on <canvas>: stacked bars (collected + outstanding) with a target line.
import { shortMoney, money } from './ui.js';

export function drawBarLineChart(canvas, { labels, bars, bars2 = null, line, barLabel, bar2Label = 'Outstanding', lineLabel, titles = null }) {
  const css = getComputedStyle(document.documentElement);
  const v = n => css.getPropertyValue(n).trim();
  const C = {
    bar: v('--chart-bar') || '#B7795D', bar2: v('--chart-bar2') || '#E3CDBF', hover: v('--chart-hover') || '#9C6249',
    line: v('--chart-line') || '#17191D', grid: v('--grid') || '#eee', text: v('--muted') || '#777',
    tipBg: v('--tip-bg') || '#17191D', tipText: v('--tip-text') || '#fff', font: v('--font-sans') || 'system-ui',
  };
  const dpr = window.devicePixelRatio || 1;
  const W = canvas.clientWidth, H = canvas.clientHeight;
  canvas.width = W * dpr; canvas.height = H * dpr;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const n = labels.length;
  const totals = bars.map((b, i) => (b || 0) + (bars2 ? bars2[i] || 0 : 0));
  const maxV = niceMax(Math.max(1, ...totals, ...line));
  ctx.font = `11px ${C.font}`;
  const pad = { l: Math.max(40, ctx.measureText(shortMoney(maxV)).width + 14), r: 8, t: 12, b: 26 };
  const pw = W - pad.l - pad.r, ph = H - pad.t - pad.b;
  const y = val => pad.t + ph - (val / maxV) * ph;
  const slot = pw / Math.max(n, 1);
  const bw = Math.max(2, Math.min(34, slot * 0.58));
  const cx = i => pad.l + slot * i + slot / 2;
  let hover = -1;

  function render() {
    ctx.clearRect(0, 0, W, H);
    ctx.font = `11px ${C.font}`;
    ctx.strokeStyle = C.grid; ctx.fillStyle = C.text; ctx.lineWidth = 1;
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (let k = 0; k <= 4; k++) {
      const val = (maxV / 4) * k, yy = Math.round(y(val)) + 0.5;
      ctx.setLineDash(k ? [3, 4] : []);
      ctx.beginPath(); ctx.moveTo(pad.l, yy); ctx.lineTo(W - pad.r, yy); ctx.stroke();
      ctx.fillText(shortMoney(val), pad.l - 8, yy);
    }
    ctx.setLineDash([]);
    for (let i = 0; i < n; i++) {
      const a = bars[i] || 0, b = bars2 ? bars2[i] || 0 : 0;
      const x = cx(i) - bw / 2, base = pad.t + ph;
      const topA = y(a), topB = y(a + b);
      if (hover >= 0 && i !== hover) ctx.globalAlpha = 0.55;
      if (b > 0) { ctx.fillStyle = C.bar2; roundRect(ctx, x, topB, bw, topA - topB + (a > 0 ? 2 : 0), Math.min(4, bw / 3), a <= 0); }
      if (a > 0) { ctx.fillStyle = i === hover ? C.hover : C.bar; roundRect(ctx, x, topA, bw, base - topA, b > 0 ? 0 : Math.min(4, bw / 3)); }
      ctx.globalAlpha = 1;
    }
    // target line
    ctx.strokeStyle = C.line; ctx.lineWidth = 1.5; ctx.setLineDash([5, 4]); ctx.beginPath();
    line.forEach((val, i) => { const px = cx(i), py = y(val); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); });
    ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = C.line;
    line.forEach((val, i) => { if (n <= 31 || i === hover) { ctx.beginPath(); ctx.arc(cx(i), y(val), i === hover ? 3.5 : 2, 0, Math.PI * 2); ctx.fill(); } });
    // x labels
    ctx.fillStyle = C.text; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    const step = Math.ceil(n / Math.max(1, Math.floor(pw / 36)));
    labels.forEach((l, i) => { if (i % step === 0 || i === hover) ctx.fillText(l, cx(i), pad.t + ph + 9); });
    if (hover >= 0) tooltip();
  }

  function tooltip() {
    const i = hover;
    const rows = [[barLabel, bars[i], C.bar]];
    if (bars2) rows.push([bar2Label, bars2[i], C.bar2]);
    rows.push([lineLabel, line[i], C.line]);
    const tot = totals[i], pct = line[i] ? Math.round(tot / line[i] * 100) : null;
    const head = titles ? titles[i] : labels[i];
    ctx.font = `600 12px ${C.font}`;
    const lines = rows.map(([l, val]) => `${l}  ${money(Math.round(val || 0))}`);
    const foot = pct !== null ? `${pct}% of target` : '';
    ctx.font = `12px ${C.font}`;
    const tw = Math.max(ctx.measureText(head).width, ...lines.map(s => ctx.measureText(s).width + 14), ctx.measureText(foot).width) + 22;
    const th = 26 + rows.length * 18 + (foot ? 18 : 0);
    let tx = cx(i) + 12; if (tx + tw > W - 4) tx = cx(i) - tw - 12;
    const ty = pad.t + 2;
    ctx.fillStyle = C.tipBg; ctx.shadowColor = 'rgba(0,0,0,.18)'; ctx.shadowBlur = 12;
    roundRect(ctx, tx, ty, tw, th, 8); ctx.shadowBlur = 0;
    ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillStyle = C.tipText; ctx.font = `600 12px ${C.font}`; ctx.fillText(head, tx + 11, ty + 9);
    ctx.font = `12px ${C.font}`;
    rows.forEach(([l, val, col], k) => {
      const yy = ty + 29 + k * 18;
      ctx.fillStyle = col; ctx.fillRect(tx + 11, yy + 3, 8, 8);
      ctx.fillStyle = C.tipText; ctx.globalAlpha = 0.75; ctx.fillText(l, tx + 25, yy); ctx.globalAlpha = 1;
      ctx.textAlign = 'right'; ctx.fillText(money(Math.round(val || 0)), tx + tw - 11, yy); ctx.textAlign = 'left';
    });
    if (foot) { ctx.globalAlpha = 0.6; ctx.fillStyle = C.tipText; ctx.fillText(foot, tx + 11, ty + 29 + rows.length * 18); ctx.globalAlpha = 1; }
  }

  const pick = e => {
    const r = canvas.getBoundingClientRect();
    const x = (e.touches ? e.touches[0].clientX : e.clientX) - r.left;
    const i = Math.floor((x - pad.l) / slot);
    const next = i >= 0 && i < n ? i : -1;
    if (next !== hover) { hover = next; render(); }
  };
  canvas.onmousemove = pick;
  canvas.ontouchstart = pick;
  canvas.onmouseleave = () => { hover = -1; render(); };
  canvas.tabIndex = 0;
  canvas.onkeydown = e => {
    if (e.key === 'ArrowRight') { hover = Math.min(n - 1, hover + 1); render(); }
    if (e.key === 'ArrowLeft') { hover = Math.max(0, hover - 1); render(); }
  };
  canvas.onblur = () => { hover = -1; render(); };
  render();
}

function niceMax(v) {
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const f = v / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}

function roundRect(ctx, x, y, w, h, r, roundTopOnly = true) {
  if (h <= 0) return;
  r = Math.min(r, h / 2, w / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath(); ctx.fill();
}
