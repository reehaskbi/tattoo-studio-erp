// Dependency-free combined bar + line chart on <canvas>.
import { shortMoney, money } from './ui.js';

export function drawBarLineChart(canvas, { labels, bars, line, barLabel, lineLabel }) {
  const css = getComputedStyle(document.documentElement);
  const C = {
    bar: css.getPropertyValue('--chart-bar').trim() || '#4fb3bf',
    barHover: css.getPropertyValue('--chart-bar-hover').trim() || '#3a8f99',
    line: css.getPropertyValue('--chart-line').trim() || '#e5484d',
    grid: css.getPropertyValue('--border').trim() || '#ddd',
    text: css.getPropertyValue('--muted').trim() || '#777',
  };
  const dpr = window.devicePixelRatio || 1;
  const W = canvas.clientWidth, H = canvas.clientHeight;
  canvas.width = W * dpr; canvas.height = H * dpr;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const pad = { l: 52, r: 12, t: 14, b: 30 };
  const pw = W - pad.l - pad.r, ph = H - pad.t - pad.b;
  const n = labels.length;
  const maxV = niceMax(Math.max(1, ...bars, ...line));
  const y = v => pad.t + ph - (v / maxV) * ph;
  const slot = pw / Math.max(n, 1);
  const bw = Math.max(2, Math.min(42, slot * 0.62));
  const cx = i => pad.l + slot * i + slot / 2;

  let hover = -1;

  function render() {
    ctx.clearRect(0, 0, W, H);
    ctx.font = '11px system-ui, sans-serif';
    // grid + y labels
    ctx.strokeStyle = C.grid; ctx.fillStyle = C.text; ctx.lineWidth = 1;
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (let k = 0; k <= 4; k++) {
      const v = (maxV / 4) * k, yy = Math.round(y(v)) + 0.5;
      ctx.beginPath(); ctx.moveTo(pad.l, yy); ctx.lineTo(W - pad.r, yy); ctx.stroke();
      ctx.fillText(shortMoney(v), pad.l - 6, yy);
    }
    // bars
    for (let i = 0; i < n; i++) {
      const v = bars[i] || 0, top = y(v);
      ctx.fillStyle = i === hover ? C.barHover : C.bar;
      roundRect(ctx, cx(i) - bw / 2, top, bw, pad.t + ph - top, Math.min(4, bw / 3));
    }
    // line
    ctx.strokeStyle = C.line; ctx.lineWidth = 2; ctx.beginPath();
    line.forEach((v, i) => { const px = cx(i), py = y(v); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); });
    ctx.stroke();
    ctx.fillStyle = C.line;
    line.forEach((v, i) => { ctx.beginPath(); ctx.arc(cx(i), y(v), i === hover ? 4 : 2.5, 0, Math.PI * 2); ctx.fill(); });
    // x labels (skip to avoid overlap)
    ctx.fillStyle = C.text; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    const step = Math.ceil(n / Math.max(1, Math.floor(pw / 38)));
    labels.forEach((l, i) => { if (i % step === 0 || i === hover) ctx.fillText(l, cx(i), pad.t + ph + 8); });
    // tooltip
    if (hover >= 0) {
      const lines = [labels[hover], `${barLabel}: ${money(bars[hover])}`, `${lineLabel}: ${money(line[hover])}`];
      ctx.font = '12px system-ui, sans-serif';
      const tw = Math.max(...lines.map(s => ctx.measureText(s).width)) + 16, th = lines.length * 17 + 10;
      let tx = cx(hover) + 10; if (tx + tw > W) tx = cx(hover) - tw - 10;
      const ty = pad.t + 4;
      ctx.fillStyle = 'rgba(20,20,26,.92)'; roundRect(ctx, tx, ty, tw, th, 6);
      ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      lines.forEach((s, k) => { ctx.font = (k ? '' : 'bold ') + '12px system-ui, sans-serif'; ctx.fillText(s, tx + 8, ty + 6 + k * 17); });
    }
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
  render();
}

function niceMax(v) {
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const f = v / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}

function roundRect(ctx, x, y, w, h, r) {
  if (h <= 0) return;
  r = Math.min(r, h / 2, w / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath(); ctx.fill();
}
