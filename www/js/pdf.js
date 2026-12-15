// Minimal PDF writer, no dependencies: each page is a high-resolution JPEG drawn full-bleed on an A4 page.
// pagesToPdf(canvases, { title }) -> Promise<Blob type application/pdf>

export const A4 = { w: 595.28, h: 841.89 }; // points

const canvasJpeg = (c, q) => new Promise(res => c.toBlob(b => b.arrayBuffer().then(a => res(new Uint8Array(a))), 'image/jpeg', q));

/** Escape a string for a PDF literal; non-Latin-1 characters are dropped. */
const pdfStr = t => '(' + String(t).replace(/[^\x20-\x7E\xA0-\xFF]/g, '').replace(/[\\()]/g, m => '\\' + m) + ')';

export async function pagesToPdf(canvases, { title = 'Document', author = '', quality = 0.92 } = {}) {
  const enc = new TextEncoder();
  const chunks = [];
  const offsets = [];
  let length = 0;
  const push = part => { const b = typeof part === 'string' ? enc.encode(part) : part; chunks.push(b); length += b.length; };
  const obj = (n, body) => { offsets[n] = length; push(`${n} 0 obj\n`); body(); push('\nendobj\n'); };

  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const n = canvases.length;
  // 1 catalog, 2 pages, 3 info, then 3 objects per page: page, contents, image
  const pageId = i => 4 + i * 3, contentId = i => 5 + i * 3, imageId = i => 6 + i * 3;
  obj(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, () => push(`<< /Type /Pages /Count ${n} /Kids [${canvases.map((_, i) => `${pageId(i)} 0 R`).join(' ')}] >>`));
  const d = new Date(), pad = x => String(x).padStart(2, '0');
  const stamp = `D:${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  obj(3, () => push(`<< /Title ${pdfStr(title)} /Author ${pdfStr(author)} /Creator (VICEROY TATTOOS) /Producer (VICEROY TATTOOS) /CreationDate (${stamp}) >>`));

  for (let i = 0; i < n; i++) {
    const c = canvases[i];
    const jpeg = await canvasJpeg(c, quality);
    const draw = `q ${A4.w} 0 0 ${A4.h} 0 0 cm /Im0 Do Q`;
    obj(pageId(i), () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4.w} ${A4.h}] /Resources << /XObject << /Im0 ${imageId(i)} 0 R >> >> /Contents ${contentId(i)} 0 R >>`));
    obj(contentId(i), () => push(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`));
    obj(imageId(i), () => {
      push(`<< /Type /XObject /Subtype /Image /Width ${c.width} /Height ${c.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`);
      push(jpeg);
      push('\nendstream');
    });
  }

  const total = 4 + n * 3;
  const xref = length;
  push(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let k = 1; k < total; k++) push(String(offsets[k]).padStart(10, '0') + ' 00000 n \n');
  push(`trailer\n<< /Size ${total} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(chunks, { type: 'application/pdf' });
}
