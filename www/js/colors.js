// Colour names ↔ hex for the Add Colour form. Typing a name ("Deep Red", "Sky Blue", "Triple Black")
// fills the colour picker; picking a colour suggests the nearest name.

/** Tattoo-ink and common colour names, in the spelling the studio sees. */
const NAMED = [
  ['Triple Black', '#0B0B0B'], ['Lining Black', '#141414'], ['Black', '#000000'], ['Jet Black', '#0A0A0A'],
  ['Opaque White', '#F7F5F0'], ['White', '#FFFFFF'], ['Ivory', '#FFFFF0'], ['Cream', '#FFF5D6'],
  ['Light Grey', '#C8C5C0'], ['Grey Wash', '#8A8580'], ['Grey', '#808080'], ['Silver', '#C0C0C0'], ['Charcoal', '#36454F'],
  ['Red', '#E02424'], ['Deep Red', '#A61B29'], ['Blood Red', '#8A0303'], ['Crimson', '#DC143C'], ['Scarlet', '#FF2400'], ['Cherry Red', '#C2183A'],
  ['Maroon', '#800000'], ['Burgundy', '#800020'], ['Wine', '#722F37'], ['Brick Red', '#B33A3A'],
  ['Pink', '#F7A1C4'], ['Hot Pink', '#FF69B4'], ['Baby Pink', '#F4C2C2'], ['Magenta', '#D01C8B'], ['Fuchsia', '#E81E8C'], ['Rose', '#E8577A'],
  ['Orange', '#E8731A'], ['Bright Orange', '#FF7A00'], ['Burnt Orange', '#CC5500'], ['Peach', '#FFC8A2'], ['Coral', '#FF7F50'], ['Salmon', '#FA8072'], ['Rust', '#B7410E'],
  ['Yellow', '#F5D000'], ['Sunflower Yellow', '#F2C230'], ['Lemon Yellow', '#FFF44F'], ['Golden Yellow', '#FFC000'], ['Mustard', '#D6A21E'], ['Gold', '#D4AF37'], ['Ochre', '#CC7722'],
  ['Green', '#2E7D4F'], ['Light Green', '#90D58A'], ['Lime Green', '#7ED321'], ['Lime', '#BFFF00'], ['Mint', '#98E6C3'], ['Emerald', '#0F9D58'],
  ['Forest Green', '#228B22'], ['Dark Green', '#0B4D2C'], ['Olive', '#708238'], ['Olive Green', '#6B7F2A'], ['Sage', '#9CAF88'], ['Jade', '#00A86B'],
  ['Teal', '#008080'], ['Turquoise', '#30D5C8'], ['Aqua', '#3FE0D0'], ['Cyan', '#00B7EB'],
  ['Blue', '#1E5BD8'], ['Sky Blue', '#87CEEB'], ['Light Blue', '#9CC9F0'], ['Baby Blue', '#A1CAF1'], ['Royal Blue', '#1F4FA8'], ['Navy Blue', '#1B2A4A'], ['Navy', '#000080'],
  ['Cobalt Blue', '#0047AB'], ['Electric Blue', '#2E5BFF'], ['Ocean Blue', '#1C6EA4'], ['Steel Blue', '#4682B4'], ['Denim', '#1560BD'],
  ['Purple', '#6A2C91'], ['Violet', '#8F00FF'], ['Lavender', '#B57EDC'], ['Lilac', '#C8A2C8'], ['Plum', '#8E4585'], ['Indigo', '#3F0E8C'], ['Deep Purple', '#4B1670'],
  ['Brown', '#7B4A2A'], ['Dark Brown', '#4A2C17'], ['Light Brown', '#B5835A'], ['Chocolate', '#5C3317'], ['Tan', '#D2B48C'], ['Beige', '#E8D8B9'], ['Sepia', '#704214'],
  ['Skin Tone', '#E0AC8A'], ['Flesh', '#F1C8A8'], ['Bronze', '#B47B56'], ['Copper', '#B87333'],
];
const byName = new Map(NAMED.map(([n, h]) => [key(n), h]));

function key(s) { return String(s || '').toLowerCase().replace(/[^a-z]/g, ''); }
const clamp = v => Math.max(0, Math.min(255, Math.round(v)));
const toHex = ([r, g, b]) => '#' + [r, g, b].map(v => clamp(v).toString(16).padStart(2, '0')).join('').toUpperCase();
export const hexToRgb = h => { const m = /^#?([0-9a-f]{6})$/i.exec(String(h || '').trim()); if (!m) return null; const n = parseInt(m[1], 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const mix = (rgb, to, k) => rgb.map((v, i) => v + (to[i] - v) * k);

/** A browser CSS colour name such as "skyblue" → hex, or null. */
function cssColour(name) {
  const k = key(name);
  if (!k || k.length < 3) return null;
  const ctx = document.createElement('canvas').getContext('2d');
  ctx.fillStyle = '#010203';
  ctx.fillStyle = k;
  const v = ctx.fillStyle;
  return v !== '#010203' && /^#[0-9a-f]{6}$/i.test(v) ? v.toUpperCase() : null;
}

const MODIFIERS = [
  [/^(deep|dark|darker|dull)\s+/i, rgb => mix(rgb, [0, 0, 0], 0.35)],
  [/^(very dark)\s+/i, rgb => mix(rgb, [0, 0, 0], 0.55)],
  [/^(light|lighter|pale|soft|pastel|baby)\s+/i, rgb => mix(rgb, [255, 255, 255], 0.45)],
  [/^(bright|neon|vivid)\s+/i, rgb => { const mx = Math.max(...rgb); return mx ? rgb.map(v => v * 255 / mx) : rgb; }],
];

/** Hex for a colour name, or null when the name is not recognised. */
export function colourFromName(name) {
  name = String(name || '').trim();
  if (!name) return null;
  const direct = byName.get(key(name)) || cssColour(name);
  if (direct) return direct.toUpperCase();
  for (const [re, fn] of MODIFIERS) {
    if (!re.test(name)) continue;
    const base = colourFromName(name.replace(re, ''));
    if (base) return toHex(fn(hexToRgb(base)));
  }
  // last word wins: "Dragon Scale Green" → green
  const words = name.split(/\s+/);
  if (words.length > 1) return colourFromName(words.at(-1));
  return null;
}

/** Nearest known name for a hex colour. */
export function nameFromColour(hex) {
  const c = hexToRgb(hex);
  if (!c) return '';
  let best = '', bd = Infinity;
  for (const [n, h] of NAMED) {
    const o = hexToRgb(h);
    // weighted RGB distance (closer to how the eye sees it)
    const rm = (c[0] + o[0]) / 2, dr = c[0] - o[0], dg = c[1] - o[1], db = c[2] - o[2];
    const d = (2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db;
    if (d < bd) { bd = d; best = n; }
  }
  return best;
}
