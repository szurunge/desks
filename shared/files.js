// Attached files: photos of papers, PDFs, site photos. See docs/plan/platform.md 1 and 3.
//
// A file's id is the SHA-256 of its bytes. Its details live in the desk document
// (doc.files[id] = { name, type, size, added }); its bytes live in the store's file backend.
// Records hold a list of ids, e.g. { name: 'Policy', files: ['3fa4…', '9bc1…'] }.
//
//   PA.files.add(file, { kind: 'paper' | 'photo', keepOriginal }) -> id
//   PA.files.open(id)      images in the viewer; PDFs to the phone's own viewer or a new tab
//   PA.files.chip(id, { onRemove })   a small button that opens the file
//   PA.files.cleanup(ids)  removes files that no record uses any more
//   Form field: { key: 'files', label: 'Files', type: 'files', kind, block: (values) => message | null }
(function () {
  'use strict';
  const PA = window.PA;
  const h = PA.h;

  const LIMIT = 25 * 1024 * 1024;
  const WARN = 10 * 1024 * 1024;
  const SIDE = { paper: 2400, photo: 1600 };
  const RESIZABLE = /^image\/(jpeg|png|webp|heic|heif|avif)$/;

  const F = (PA.files = { LIMIT, WARN });

  F.sizeText = function (n) {
    if (n == null) return '';
    if (n >= 1024 * 1024 * 1024) return (n / 1024 / 1024 / 1024).toFixed(1) + ' GB';
    if (n >= 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + ' MB';
    return Math.max(1, Math.round(n / 1024)) + ' KB';
  };

  // Photos of papers: longest side about 2400 px, JPEG. Other photos about 1600 px.
  async function shrink(file, kind) {
    if (!RESIZABLE.test(file.type) || typeof createImageBitmap !== 'function') return file;
    let bmp;
    try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { return file; }
    const max = SIDE[kind] || SIDE.paper;
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.type === 'image/jpeg') { bmp.close && bmp.close(); return file; }
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; // transparent PNG areas would turn black in JPEG
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close && bmp.close();
    const out = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    return out && out.size < file.size ? out : file;
  }

  const jpgName = (name) => String(name || 'photo').replace(/\.[a-z0-9]+$/i, '') + '.jpg';

  // Adds a file (File or Blob). Returns { id, warning }.
  F.add = async function (file, opts) {
    const o = opts || {};
    if (file.size > LIMIT) throw new Error('“' + (file.name || 'This file') + '” is ' + F.sizeText(file.size) + '. The limit is 25 MB.');
    const ready = o.keepOriginal ? file : await shrink(file, o.kind);
    const type = ready.type || file.type || 'application/octet-stream';
    const name = ready === file ? file.name || 'file' : jpgName(file.name);
    const bytes = new Uint8Array(await ready.arrayBuffer());
    const id = await PA.crypto.sha256Hex(bytes);
    await PA.store.backend.files.put(id, new Blob([bytes], { type }));
    const files = PA.store.data.files;
    if (!files[id]) files[id] = { name, type, size: bytes.length, added: PA.today() };
    PA.store.save();
    return { id, warning: bytes.length > WARN ? 'Large file (' + F.sizeText(bytes.length) + '). It takes space on every device.' : null };
  };

  F.meta = (id) => (PA.store.data.files || {})[id] || null;

  F.blob = async function (id) {
    let blob = await PA.store.backend.files.get(id);
    // Added on another device: fetch it from the cloud once, then it is kept here.
    if (!blob && PA.sync && PA.sync.role) {
      try { blob = await PA.sync.fetchFile(id); }
      catch (e) { if (PA.toast) PA.toast(e && e.name === 'CloudError' && e.kind === 'offline' ? 'This file is not on this device yet. Open it once while online.' : 'Could not download the file: ' + e.message); }
    }
    if (!blob) return null;
    const meta = F.meta(id);
    return meta && meta.type && blob.type !== meta.type ? new Blob([blob], { type: meta.type }) : blob;
  };

  // How many places in the document (outside the files map) use this id.
  F.uses = function (id) {
    const d = PA.store.data;
    let n = 0;
    (function walk(x, top) {
      if (Array.isArray(x)) x.forEach((v) => { if (v === id) n++; else walk(v); });
      else if (x && typeof x === 'object') for (const k in x) { if (!(top && k === 'files')) walk(x[k]); }
    })(d, true);
    return n;
  };

  // Removes files no record uses any more (details and bytes).
  F.cleanup = async function (ids) {
    let changed = false;
    for (const id of ids || []) {
      if (!id || F.uses(id) > 0) continue;
      if (PA.store.data.files[id]) { delete PA.store.data.files[id]; changed = true; }
      try { await PA.store.backend.files.delete(id); } catch (e) { /* removed again on the next cleanup */ }
    }
    if (changed) PA.store.save();
  };

  // ---------- opening ----------
  let viewer = null;
  function showImage(blob, meta) {
    const url = URL.createObjectURL(blob);
    if (viewer) viewer.close();
    let zoomed = false;
    const img = h('img', { src: url, alt: meta.name, onclick: () => { zoomed = !zoomed; img.classList.toggle('zoomed', zoomed); } });
    viewer = h('dialog', { class: 'viewer', 'aria-label': meta.name },
      h('div', { class: 'viewer-bar' },
        h('span', { class: 'viewer-name', text: meta.name }),
        h('button', { class: 'btn', type: 'button', onclick: () => PA.saveFile(blob, meta.name) }, PA.isPhone() ? 'Share' : 'Download'),
        h('button', { class: 'btn', type: 'button', onclick: () => viewer.close() }, 'Close')),
      h('div', { class: 'viewer-body' }, img));
    viewer.addEventListener('close', () => { URL.revokeObjectURL(url); viewer.remove(); viewer = null; });
    viewer.addEventListener('click', (e) => { if (e.target === viewer) viewer.close(); });
    document.body.append(viewer);
    viewer.showModal();
  }

  F.open = async function (id) {
    const meta = F.meta(id) || { name: 'file', type: '' };
    const blob = await F.blob(id);
    if (!blob) {
      PA.toast('“' + meta.name + '” is not on this device yet.');
      return;
    }
    if (/^image\//.test(meta.type)) { showImage(blob, meta); return; }
    if (meta.type === 'application/pdf' && !PA.isPhone()) {
      const url = URL.createObjectURL(blob);
      const win = window.open(url, '_blank');
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      if (win) return;
    }
    // Phones: the share sheet hands the PDF to the phone's own viewer.
    await PA.saveFile(blob, meta.name);
  };

  F.chip = function (id, o) {
    const meta = F.meta(id);
    const name = meta ? meta.name : 'Missing file';
    const icon = !meta ? '?' : /^image\//.test(meta.type) ? '▣' : meta.type === 'application/pdf' ? 'PDF' : '▤';
    return h('span', { class: 'file-chip' + (meta ? '' : ' missing') },
      h('button', { class: 'file-open', type: 'button', title: 'Open ' + name, onclick: (e) => { e.stopPropagation(); F.open(id); } },
        h('span', { class: 'file-ico', 'aria-hidden': 'true', text: icon }), h('span', { class: 'file-name', text: name })),
      o && o.onRemove ? h('button', { class: 'btn-x', type: 'button', 'aria-label': 'Remove ' + name, onclick: (e) => { e.stopPropagation(); o.onRemove(id); } }, '×') : null);
  };

  // Chips for a record's files, for a table cell. Null when there are none.
  F.chips = (ids) => (ids && ids.length ? h('span', { class: 'file-chips' }, ids.map((id) => F.chip(id))) : null);

  // ---------- form field ----------
  // state = { ids: [...], added: [], removed: [] }; getValues() gives the form's current values.
  F.field = function (f, state, getValues) {
    const list = h('div', { class: 'file-chips' });
    const status = h('p', { class: 'field-hint', role: 'status' });
    const keep = h('input', { type: 'checkbox' });

    function draw() {
      list.replaceChildren(...state.ids.map((id) => F.chip(id, {
        onRemove: (rid) => { state.ids = state.ids.filter((x) => x !== rid); state.removed.push(rid); draw(); },
      })));
      if (!state.ids.length) list.append(h('span', { class: 'muted small', text: 'No files yet.' }));
    }

    async function take(fileList) {
      const notes = [];
      for (const file of Array.from(fileList || [])) {
        status.textContent = 'Adding ' + (file.name || 'photo') + '…';
        try {
          const res = await F.add(file, { kind: f.kind || 'paper', keepOriginal: keep.checked });
          if (!state.ids.includes(res.id)) { state.ids.push(res.id); state.added.push(res.id); }
          if (res.warning) notes.push(res.warning);
        } catch (e) {
          notes.push(e.message || String(e));
        }
      }
      status.textContent = notes.join(' ');
      draw();
    }

    function picker(attrs) {
      const input = h('input', Object.assign({ type: 'file', hidden: true, onchange: (e) => { take(e.target.files); e.target.value = ''; } }, attrs));
      return input;
    }
    const camera = picker({ accept: 'image/*', capture: 'environment' });
    const chooser = picker({ accept: 'image/*,application/pdf', multiple: true });
    const blocked = () => {
      const msg = f.block ? f.block(getValues()) : null;
      status.textContent = msg || '';
      return !!msg;
    };

    draw();
    return h('div', { class: 'file-field' },
      list,
      h('div', { class: 'row' },
        PA.isPhone() ? h('button', { class: 'btn', type: 'button', onclick: () => { if (!blocked()) camera.click(); } }, 'Take photo') : null,
        h('button', { class: 'btn', type: 'button', onclick: () => { if (!blocked()) chooser.click(); } }, 'Choose file'),
        h('label', { class: 'small muted keep-original' }, keep, ' Keep original size'),
        camera, chooser),
      status);
  };

  // ---------- small message at the bottom of the screen ----------
  PA.toast = function (text) {
    const el = h('div', { class: 'toast', role: 'status', text });
    document.body.append(el);
    setTimeout(() => el.remove(), 4000);
  };
})();
