import { state, saveNeedle, deleteNeedle, saveColour, deleteColour, needleName, NEEDLE_CONFIGS, NEEDLE_GAUGES, NEEDLE_COUNTS } from '../store.js';
import { esc, $, $$, toast, confirmDialog, modal, setFieldError } from '../ui.js';

export function renderAccessories(root, tab = 'needles') {
  root.innerHTML = `
    <div class="page-head"><h1>Accessories</h1></div>
    <div class="tabs" role="tablist">
      <a role="tab" class="tab ${tab === 'needles' ? 'active' : ''}" href="#/accessories/needles">Needles</a>
      <a role="tab" class="tab ${tab === 'colours' ? 'active' : ''}" href="#/accessories/colours">Colours</a></div>
    <div id="acc"></div>`;
  (tab === 'colours' ? renderColours : renderNeedles)($('#acc', root));
}

const usedIn = (key, id) => state.works.filter(w => (w[key] || []).includes(id)).length;

// ---------------- Needles ----------------
function needleFields(n = {}) {
  const sel = (name, label, opts, val) => `<div class="field"><label>${label}</label><select name="${name}">
    ${opts.map(o => `<option ${o === val ? 'selected' : ''}>${o}</option>`).join('')}</select></div>`;
  return `<div class="grid-4">
    ${sel('config', 'Configuration', NEEDLE_CONFIGS, n.config)}
    ${sel('gauge', 'Gauge', NEEDLE_GAUGES, n.gauge)}
    ${sel('count', 'Count', NEEDLE_COUNTS, n.count)}
    <div class="field"><label>Stock</label><input name="stock" type="number" min="0" inputmode="numeric" value="${esc(n.stock ?? 0)}"></div>
  </div>
  <div class="needle-preview">Needle name: <b data-name></b></div>`;
}

function wireNeedleForm(form, exceptId) {
  const upd = () => {
    const name = needleName(form.elements.gauge.value, form.elements.count.value, form.elements.config.value);
    $('[data-name]', form).textContent = name;
    const dup = state.needles.find(n => n.name === name && n.id !== exceptId);
    setFieldError(form, 'config', dup ? `Needle ${esc(name)} already exists (stock ${dup.stock}).` : '');
    return !dup;
  };
  ['config', 'gauge', 'count'].forEach(k => form.elements[k].addEventListener('change', upd));
  upd();
  return upd;
}

function renderNeedles(host) {
  host.innerHTML = `
    <section class="card"><h2>Add Needle</h2>
      <form class="form" novalidate>${needleFields()}
        <div class="form-actions"><button class="btn btn-primary" type="submit">Add Needle</button></div></form></section>
    <section class="card"><div class="card-head"><h2>All Needles (${state.needles.length})</h2></div>
      ${state.needles.length ? `<div class="table-wrap"><table class="table">
        <thead><tr><th>Name</th><th class="num">Stock</th><th class="opts">Options</th></tr></thead>
        <tbody>${state.needles.map(n => `<tr>
          <td><b>${esc(n.name)}</b> <span class="muted small">${esc(n.gauge)} gauge · ${esc(n.count)} · ${esc(n.config)}</span></td>
          <td class="num ${+n.stock <= (+state.settings.lowStockLevel || 0) ? 'low' : ''}" data-label="Stock">${esc(n.stock)}</td>
          <td class="opts"><button class="btn btn-sm" data-edit="${n.id}">Edit</button>
            <button class="btn btn-sm btn-danger-ghost" data-del="${n.id}">Delete</button>
            <button class="btn btn-sm btn-primary-ghost" data-stock="${n.id}">Update Stock</button></td></tr>`).join('')}</tbody></table></div>`
        : '<p class="empty">No needles yet.</p>'}</section>`;

  const form = $('form', host);
  const valid = wireNeedleForm(form);
  form.onsubmit = async e => {
    e.preventDefault();
    if (!valid()) return;
    const f = form.elements;
    await saveNeedle({ config: f.config.value, gauge: f.gauge.value, count: f.count.value, stock: Math.max(0, +f.stock.value || 0) });
    toast('Needle added'); renderNeedles(host);
  };

  $$('[data-stock]', host).forEach(b => b.onclick = () => {
    const n = state.needles.find(x => x.id === b.dataset.stock);
    const m = modal({
      title: `Update stock — ${n.name}`,
      body: `<form class="form" id="stockForm"><div class="field"><label for="ns">New stock quantity</label>
        <input id="ns" name="stock" type="number" min="0" inputmode="numeric" value="${esc(n.stock)}"></div>
        <p class="small muted">Current stock: ${esc(n.stock)}</p></form>`,
      footer: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" type="submit" form="stockForm">Update</button>`,
    });
    const f = $('#stockForm', m.el); $('input', f).select();
    f.onsubmit = async e => {
      e.preventDefault();
      const v = $('input', f).value;
      if (v === '' || +v < 0) return setFieldError(f, 'stock', 'Enter a stock quantity of 0 or more.');
      await saveNeedle({ ...n, stock: Math.floor(+v) });
      m.close(); toast('Stock updated'); renderNeedles(host);
    };
  });

  $$('[data-edit]', host).forEach(b => b.onclick = () => {
    const n = state.needles.find(x => x.id === b.dataset.edit);
    const m = modal({
      title: `Edit needle — ${n.name}`, wide: true,
      body: `<form class="form" id="needleEdit">${needleFields(n)}</form>`,
      footer: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" type="submit" form="needleEdit">Save</button>`,
    });
    const f = $('#needleEdit', m.el);
    const ok = wireNeedleForm(f, n.id);
    f.onsubmit = async e => {
      e.preventDefault();
      if (!ok()) return;
      await saveNeedle({ ...n, config: f.elements.config.value, gauge: f.elements.gauge.value, count: f.elements.count.value, stock: Math.max(0, +f.elements.stock.value || 0) });
      m.close(); toast('Needle updated'); renderNeedles(host);
    };
  });

  $$('[data-del]', host).forEach(b => b.onclick = async () => {
    const n = state.needles.find(x => x.id === b.dataset.del);
    const used = usedIn('needles', n.id);
    if (await confirmDialog(`Delete needle ${n.name}?${used ? ` It is recorded in ${used} work(s); those works will no longer show it.` : ''}`)) {
      await deleteNeedle(n.id); toast('Needle deleted'); renderNeedles(host);
    }
  });
}

// ---------------- Colours ----------------
function colourFields(c = {}) {
  return `<div class="grid-colour">
    <div class="field"><label for="cn">Color Name *</label><input id="cn" name="name" value="${esc(c.name)}" autocomplete="off"></div>
    <div class="field"><label for="cp">Color</label><div class="picker"><input id="cp" name="hex" type="color" value="${esc(c.hex || '#b00020')}"><code data-hex>${esc(c.hex || '#b00020')}</code></div></div>
  </div>`;
}

function wireColourForm(form, exceptId) {
  form.elements.hex.addEventListener('input', () => { $('[data-hex]', form).textContent = form.elements.hex.value; });
  return () => {
    const name = form.elements.name.value.trim();
    let err = '';
    if (!name) err = 'Colour name is required.';
    else if (state.colours.some(c => c.name.toLowerCase() === name.toLowerCase() && c.id !== exceptId)) err = `A colour named “${esc(name)}” already exists.`;
    setFieldError(form, 'name', err);
    return err ? null : { name, hex: form.elements.hex.value };
  };
}

function renderColours(host) {
  host.innerHTML = `
    <section class="card"><h2>Add Colour</h2>
      <form class="form" novalidate>${colourFields()}
        <div class="form-actions"><button class="btn btn-primary" type="submit">Add Colour</button></div></form></section>
    <section class="card"><div class="card-head"><h2>All Colours (${state.colours.length})</h2></div>
      ${state.colours.length ? `<div class="table-wrap"><table class="table">
        <thead><tr><th>Colour</th><th class="opts">Options</th></tr></thead>
        <tbody>${state.colours.map(c => `<tr>
          <td><span class="swatch" style="background:${esc(c.hex)}"></span>${esc(c.name)} <code class="muted small">${esc(c.hex)}</code></td>
          <td class="opts"><button class="btn btn-sm" data-edit="${c.id}">Edit</button>
            <button class="btn btn-sm btn-danger-ghost" data-del="${c.id}">Delete</button></td></tr>`).join('')}</tbody></table></div>`
        : '<p class="empty">No colours yet.</p>'}</section>`;

  const form = $('form', host);
  const read = wireColourForm(form);
  form.onsubmit = async e => {
    e.preventDefault();
    const v = read(); if (!v) return;
    await saveColour(v); toast('Colour added'); renderColours(host);
  };
  $$('[data-edit]', host).forEach(b => b.onclick = () => {
    const c = state.colours.find(x => x.id === b.dataset.edit);
    const m = modal({
      title: `Edit colour — ${c.name}`,
      body: `<form class="form" id="colourEdit">${colourFields(c)}</form>`,
      footer: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" type="submit" form="colourEdit">Save</button>`,
    });
    const f = $('#colourEdit', m.el);
    const r = wireColourForm(f, c.id);
    f.onsubmit = async e => { e.preventDefault(); const v = r(); if (!v) return; await saveColour({ ...c, ...v }); m.close(); toast('Colour updated'); renderColours(host); };
  });
  $$('[data-del]', host).forEach(b => b.onclick = async () => {
    const c = state.colours.find(x => x.id === b.dataset.del);
    const used = usedIn('colours', c.id);
    if (await confirmDialog(`Delete colour ${c.name}?${used ? ` It is recorded in ${used} work(s); those works will no longer show it.` : ''}`)) {
      await deleteColour(c.id); toast('Colour deleted'); renderColours(host);
    }
  });
}
