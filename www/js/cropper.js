// Built-in image cropper. cropImage(file) -> Promise<{ full, thumb } | null>
// full: JPEG data URL (max 1400px), thumb: JPEG data URL (max 200px).
// The crop is square by default, with a live preview of the final square tile.
import { modal, $, $$ } from './ui.js';

const FULL_MAX = 1400, THUMB_MAX = 200;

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

export async function cropImage(file, { square = true } = {}) {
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
      title: 'Crop tattoo image',
      wide: true,
      body: `
        <div class="crop-tools">
          ${square ? '<span class="small muted">Square crop · 1:1</span>' : `<div class="seg" role="group" aria-label="Aspect ratio">
            <button type="button" class="seg-btn active" data-ratio="0">Free</button>
            <button type="button" class="seg-btn" data-ratio="1">1:1</button>
            <button type="button" class="seg-btn" data-ratio="0.8">4:5</button>
          </div>`}
          <button type="button" class="btn btn-sm" data-rotate>⟳ Rotate</button>
        </div>
        <div class="crop-wrap">
          <div class="crop-main"><div class="crop-stage"><canvas></canvas>
            <div class="crop-box"><span class="h nw" data-h="nw"></span><span class="h ne" data-h="ne"></span><span class="h sw" data-h="sw"></span><span class="h se" data-h="se"></span></div>
          </div></div>
          <div class="crop-preview"><canvas width="120" height="120" data-preview></canvas><span class="small muted">Preview</span></div>
        </div>
        <p class="hint">Drag the box to move it, drag the corners to resize.</p>`,
      footer: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" data-apply>Crop &amp; use</button>`,
      onClose: () => { if (!done) resolve(null); },
    });
    const stage = $('.crop-stage', m.el), canvas = $('canvas', stage), boxEl = $('.crop-box', stage);
    const prev = $('[data-preview]', m.el);
    let scale = 1, ratio = square ? 1 : 0, box = { x: 0, y: 0, w: 0, h: 0 }, dw = 0, dh = 0;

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
      let w = dw * 0.8, h = dh * 0.8;
      if (ratio) { if (w / h > ratio) w = h * ratio; else h = w / ratio; }
      box = { x: (dw - w) / 2, y: (dh - h) / 2, w, h };
      paint();
    }
    function paint() {
      Object.assign(boxEl.style, { left: box.x + 'px', top: box.y + 'px', width: box.w + 'px', height: box.h + 'px' });
      const pc = prev.getContext('2d'), k = Math.min(prev.width / box.w, prev.height / box.h);
      pc.fillStyle = '#fff'; pc.fillRect(0, 0, prev.width, prev.height);
      const w = box.w * k, h = box.h * k;
      pc.drawImage(src, box.x / scale, box.y / scale, box.w / scale, box.h / scale, (prev.width - w) / 2, (prev.height - h) / 2, w, h);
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
      const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy, s = drag.start, MIN = 30;
      if (!drag.handle) {
        box.x = clamp(s.x + dx, 0, dw - s.w); box.y = clamp(s.y + dy, 0, dh - s.h);
      } else {
        const h = drag.handle;
        // anchor = opposite corner
        const ax = h.includes('w') ? s.x + s.w : s.x, ay = h.includes('n') ? s.y + s.h : s.y;
        let px = h.includes('w') ? s.x + dx : s.x + s.w + dx;
        let py = h.includes('n') ? s.y + dy : s.y + s.h + dy;
        px = clamp(px, 0, dw); py = clamp(py, 0, dh);
        let w = Math.max(MIN, Math.abs(px - ax)), hh = Math.max(MIN, Math.abs(py - ay));
        if (ratio) { if (w / hh > ratio) hh = w / ratio; else w = hh * ratio; }
        const maxW = h.includes('w') ? ax : dw - ax, maxH = h.includes('n') ? ay : dh - ay;
        if (w > maxW) { w = maxW; if (ratio) hh = w / ratio; }
        if (hh > maxH) { hh = maxH; if (ratio) w = hh * ratio; }
        box = { x: h.includes('w') ? ax - w : ax, y: h.includes('n') ? ay - hh : ay, w, h: hh };
      }
      paint();
    });
    const end = () => { drag = null; };
    boxEl.addEventListener('pointerup', end);
    boxEl.addEventListener('pointercancel', end);

    $$('[data-ratio]', m.el).forEach(b => b.addEventListener('click', () => {
      $$('[data-ratio]', m.el).forEach(x => x.classList.toggle('active', x === b));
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
      const result = { full: resizeToDataURL(src, sx, sy, sw, sh, FULL_MAX, 0.85), thumb: resizeToDataURL(src, sx, sy, sw, sh, THUMB_MAX, 0.8) };
      done = true; m.close(); resolve(result);
    });
    requestAnimationFrame(layout);
  });
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
