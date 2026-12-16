// Built-in image cropper. cropImage(file) -> Promise<{ full, thumb } | null>
// full:  JPEG data URL (max 1400px) of exactly the area chosen, in any proportion.
// thumb: square JPEG data URL (240px), the centre of that area, for list tiles.
// The crop is freeform by default (drag any edge or corner); 1:1, 4:5 and 16:9 presets lock the shape.
import { modal, $, $$ } from './ui.js';

const FULL_MAX = 1400, THUMB = 240;
const RATIOS = [['0', 'Freeform'], ['1', '1:1'], ['0.8', '4:5'], [String(16 / 9), '16:9']];
const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

function loadImage(src) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
}
function readFile(file) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
}

export function resizeToDataURL(source, sx, sy, sw, sh, max, quality = 0.85) {
  const scale = Math.min(1, max / Math.max(sw, sh));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(sw * scale)); c.height = Math.max(1, Math.round(sh * scale));
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', quality);
}
/** Square thumbnail from the centre of a (possibly rectangular) area: object-fit: cover, baked in. */
function squareThumb(source, sx, sy, sw, sh) {
  const side = Math.min(sw, sh);
  return resizeToDataURL(source, sx + (sw - side) / 2, sy + (sh - side) / 2, side, side, THUMB, 0.82);
}

/** ratio: 0 = freeform (default), or a width / height number to start locked to that shape. */
export async function cropImage(file, { ratio: startRatio = 0, title = 'Crop tattoo image' } = {}) {
  let src = document.createElement('canvas');
  {
    const img = await loadImage(await readFile(file));
    // Downscale very large photos up front to keep the editor fast.
    const s = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight));
    src.width = Math.round(img.naturalWidth * s); src.height = Math.round(img.naturalHeight * s);
    src.getContext('2d').drawImage(img, 0, 0, src.width, src.height);
  }

  return new Promise(resolve => {
    let done = false;
    const m = modal({
      title,
      wide: true,
      body: `
        <div class="crop-tools">
          <div class="seg" role="group" aria-label="Crop shape">${RATIOS.map(([r, l]) =>
            `<button type="button" class="seg-btn ${+r === +startRatio ? 'active' : ''}" data-ratio="${r}" aria-pressed="${+r === +startRatio}">${l}</button>`).join('')}</div>
          <button type="button" class="btn btn-sm" data-rotate>⟳ Rotate</button>
        </div>
        <div class="crop-wrap">
          <div class="crop-main"><div class="crop-stage"><canvas></canvas>
            <div class="crop-box">${HANDLES.map(h => `<span class="h ${h}" data-h="${h}"></span>`).join('')}</div>
          </div></div>
          <div class="crop-preview">
            <canvas width="120" height="120" data-preview></canvas><span class="small muted" data-size>Full image</span>
            <canvas width="64" height="64" data-thumb class="crop-thumb"></canvas><span class="small muted">List tile</span>
          </div>
        </div>
        <p class="hint">Drag inside the box to move it. Drag any edge or corner to crop to any shape, or pick a preset.</p>`,
      footer: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" data-apply>Crop &amp; use</button>`,
      onClose: () => { if (!done) resolve(null); },
    });
    const stage = $('.crop-stage', m.el), canvas = $('canvas', stage), boxEl = $('.crop-box', stage);
    const prev = $('[data-preview]', m.el), tprev = $('[data-thumb]', m.el), sizeOut = $('[data-size]', m.el);
    let scale = 1, ratio = +startRatio || 0, box = { x: 0, y: 0, w: 0, h: 0 }, dw = 0, dh = 0;

    function layout() {
      const maxW = $('.crop-main', m.el).clientWidth, maxH = Math.min(window.innerHeight * 0.55, 520);
      scale = Math.min(maxW / src.width, maxH / src.height, 1);
      dw = Math.round(src.width * scale); dh = Math.round(src.height * scale);
      canvas.width = dw; canvas.height = dh; canvas.style.width = dw + 'px'; canvas.style.height = dh + 'px';
      stage.style.width = dw + 'px'; stage.style.height = dh + 'px';
      canvas.getContext('2d').drawImage(src, 0, 0, dw, dh);
      resetBox();
    }
    function resetBox() {
      let w = dw * (ratio ? 0.8 : 0.9), h = dh * (ratio ? 0.8 : 0.9);
      if (ratio) { if (w / h > ratio) w = h * ratio; else h = w / ratio; }
      box = { x: (dw - w) / 2, y: (dh - h) / 2, w, h };
      paint();
    }
    function paint() {
      Object.assign(boxEl.style, { left: box.x + 'px', top: box.y + 'px', width: box.w + 'px', height: box.h + 'px' });
      const sx = box.x / scale, sy = box.y / scale, sw = box.w / scale, sh = box.h / scale;
      // full-shape preview (letterboxed)
      const pc = prev.getContext('2d'), k = Math.min(prev.width / box.w, prev.height / box.h);
      pc.clearRect(0, 0, prev.width, prev.height);
      const w = box.w * k, h = box.h * k;
      pc.drawImage(src, sx, sy, sw, sh, (prev.width - w) / 2, (prev.height - h) / 2, w, h);
      // square list tile (centre of the crop)
      const side = Math.min(sw, sh), tc = tprev.getContext('2d');
      tc.drawImage(src, sx + (sw - side) / 2, sy + (sh - side) / 2, side, side, 0, 0, tprev.width, tprev.height);
      const fw = Math.round(sw), fh = Math.round(sh), g = gcdRatio(fw, fh);
      sizeOut.textContent = `${fw} × ${fh}${g ? ` · ${g}` : ''}`;
    }

    let drag = null;
    stage.addEventListener('pointerdown', e => {
      const handle = e.target.dataset.h;
      if (!handle && e.target !== boxEl) return;
      e.preventDefault();
      boxEl.setPointerCapture(e.pointerId);
      drag = { handle, sx: e.clientX, sy: e.clientY, start: { ...box } };
    });
    boxEl.addEventListener('pointermove', e => {
      if (!drag) return;
      const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy, s = drag.start;
      if (!drag.handle) {
        box.x = clamp(s.x + dx, 0, dw - s.w); box.y = clamp(s.y + dy, 0, dh - s.h);
      } else {
        box = resize(drag.handle, s, dx, dy);
      }
      paint();
    });
    const end = () => { drag = null; };
    boxEl.addEventListener('pointerup', end);
    boxEl.addEventListener('pointercancel', end);

    /** New box for a handle drag. Edges move one side; corners move two. A preset ratio keeps the shape. */
    function resize(h, s, dx, dy) {
      const MIN = 30;
      let L = s.x, T = s.y, R = s.x + s.w, B = s.y + s.h;
      if (h.includes('w')) L = clamp(s.x + dx, 0, R - MIN);
      if (h.includes('e')) R = clamp(R + dx, L + MIN, dw);
      if (h.includes('n')) T = clamp(s.y + dy, 0, B - MIN);
      if (h.includes('s')) B = clamp(B + dy, T + MIN, dh);
      if (!ratio) return { x: L, y: T, w: R - L, h: B - T };

      let w = R - L, hh = B - T;
      const horiz = h === 'e' || h === 'w', vert = h === 'n' || h === 's';
      if (horiz) hh = w / ratio; else if (vert) w = hh * ratio;
      else if (w / hh > ratio) hh = w / ratio; else w = hh * ratio;
      // anchor: the side(s) not being dragged; edges grow evenly across the other axis
      const cx = s.x + s.w / 2, cy = s.y + s.h / 2;
      const maxW = horiz ? (h === 'w' ? s.x + s.w : dw - s.x) : vert ? 2 * Math.min(cx, dw - cx) : (h.includes('w') ? s.x + s.w : dw - s.x);
      const maxH = vert ? (h === 'n' ? s.y + s.h : dh - s.y) : horiz ? 2 * Math.min(cy, dh - cy) : (h.includes('n') ? s.y + s.h : dh - s.y);
      if (w > maxW) { w = maxW; hh = w / ratio; }
      if (hh > maxH) { hh = maxH; w = hh * ratio; }
      const x = horiz || !vert ? (h.includes('w') ? s.x + s.w - w : s.x) : cx - w / 2;
      const y = vert || !horiz ? (h.includes('n') ? s.y + s.h - hh : s.y) : cy - hh / 2;
      return { x, y, w, h: hh };
    }

    $$('[data-ratio]', m.el).forEach(b => b.addEventListener('click', () => {
      $$('[data-ratio]', m.el).forEach(x => { x.classList.toggle('active', x === b); x.setAttribute('aria-pressed', x === b); });
      ratio = Number(b.dataset.ratio); resetBox();
    }));
    $('[data-rotate]', m.el).addEventListener('click', () => {
      const r = document.createElement('canvas');
      r.width = src.height; r.height = src.width;
      const ctx = r.getContext('2d');
      ctx.translate(r.width, 0); ctx.rotate(Math.PI / 2); ctx.drawImage(src, 0, 0);
      src = r; layout();
    });
    $('[data-apply]', m.el).addEventListener('click', () => {
      const sx = box.x / scale, sy = box.y / scale, sw = box.w / scale, sh = box.h / scale;
      const result = { full: resizeToDataURL(src, sx, sy, sw, sh, FULL_MAX, 0.85), thumb: squareThumb(src, sx, sy, sw, sh) };
      done = true; m.close(); resolve(result);
    });
    requestAnimationFrame(layout);
  });
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** "4:5"-style label when the crop is close to a common shape. */
function gcdRatio(w, h) {
  const r = w / h;
  const hit = [[1, '1:1'], [0.8, '4:5'], [16 / 9, '16:9'], [9 / 16, '9:16'], [4 / 3, '4:3'], [3 / 4, '3:4'], [1.25, '5:4']].find(([v]) => Math.abs(r - v) < 0.015);
  return hit ? hit[1] : '';
}
