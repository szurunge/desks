// Data store: one interface, two backends. See docs/plan/platform.md 1.
//
//   Laptop with server.py: data/<desk>.json, data/<desk>.meta.json, data/<desk>-files/<id>
//   Phone / any static host: IndexedDB database desk-<id> with stores kv, meta, files, backups
//
// Backend interface (also used by sync in A4):
//   load() -> { doc, version }        save(doc, version) -> { version }  (StoreConflict if stale)
//   getMeta(key) / setMeta(key, value)
//   files: put(id, blob) / get(id) -> Blob | null / has(id) / delete(id) / list() -> [id]
//   backups (IndexedDB only): list() -> [day] / get(day) -> doc
// Views keep using PA.store.data and PA.update(fn) as before.
(function () {
  'use strict';
  const PA = window.PA;

  class StoreConflict extends Error {
    constructor() { super('The data was changed somewhere else since it was loaded.'); this.name = 'StoreConflict'; }
  }
  PA.StoreConflict = StoreConflict;

  const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  const clone = (x) => (x == null ? x : JSON.parse(JSON.stringify(x)));

  function fill(target, defaults) {
    for (const k in defaults) {
      if (target[k] === undefined || target[k] === null && isObj(defaults[k])) target[k] = defaults[k];
      else if (isObj(defaults[k]) && isObj(target[k])) fill(target[k], defaults[k]);
      else if (Array.isArray(defaults[k]) && !Array.isArray(target[k])) target[k] = defaults[k];
    }
    return target;
  }
  // Upgrade an older document (desk's migrate), then fill in any missing fields.
  // Every desk document has a `files` map: file id -> { name, type, size, added }.
  PA.withDefaults = function (raw) {
    let doc = isObj(raw) ? raw : {};
    if (PA.desk && PA.desk.migrate) doc = PA.desk.migrate(doc) || doc;
    fill(doc, PA.defaults());
    if (!isObj(doc.files)) doc.files = {};
    return doc;
  };

  // ---------- server backend ----------
  function serverBackend(id) {
    const base = '../api/' + id + '/';
    let meta = {};
    const check = (res) => { if (!res.ok) throw new Error('Server answered ' + res.status); return res; };
    return {
      kind: 'server',
      async init() {
        const res = await fetch(base + 'meta', { cache: 'no-store' });
        if (res.ok) meta = (await res.json()) || {};
      },
      async load() {
        const res = check(await fetch(base + 'data', { cache: 'no-store' }));
        return { doc: await res.json(), version: res.headers.get('ETag') };
      },
      async save(doc, version) {
        const res = await fetch(base + 'data', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', 'If-Match': version || '' },
          body: JSON.stringify(doc, null, 1),
        });
        if (res.status === 412) throw new StoreConflict();
        check(res);
        return { version: res.headers.get('ETag') };
      },
      async getMeta(key) { return clone(meta[key]); },
      async setMeta(key, value) {
        meta[key] = clone(value);
        check(await fetch(base + 'meta', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(meta) }));
      },
      files: {
        async put(fid, blob) {
          check(await fetch(base + 'files/' + fid, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: blob }));
        },
        async get(fid) {
          const res = await fetch(base + 'files/' + fid, { cache: 'no-store' });
          if (res.status === 404) return null;
          return (check(res)).blob();
        },
        async has(fid) { return (await this.list()).includes(fid); },
        async delete(fid) { check(await fetch(base + 'files/' + fid, { method: 'DELETE' })); },
        async list() {
          const res = check(await fetch(base + 'files', { cache: 'no-store' }));
          return (await res.json()).map((x) => x.id);
        },
      },
      backups: null, // the server keeps its own daily copies in data/backups/
    };
  }

  // ---------- IndexedDB backend ----------
  const KEEP_DAILY = 7;
  const req = (r) => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });

  function idbOpen(name) {
    return new Promise((resolve, reject) => {
      const r = indexedDB.open(name, 1);
      r.onupgradeneeded = () => {
        for (const s of ['kv', 'meta', 'files', 'backups']) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s);
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
      r.onblocked = () => reject(new Error('The storage is busy in another tab. Close the other tab and reload.'));
    });
  }

  // Runs fn(stores) in one transaction and resolves with fn's result once it has committed.
  function tx(db, names, mode, fn) {
    return new Promise((resolve, reject) => {
      const t = db.transaction(names, mode);
      const stores = {};
      names.forEach((n) => { stores[n] = t.objectStore(n); });
      let result, failure = null;
      Promise.resolve(fn(stores, t)).then((r) => { result = r; }, (e) => { failure = e; try { t.abort(); } catch (x) { /* already done */ } });
      t.oncomplete = () => (failure ? reject(failure) : resolve(result));
      t.onabort = () => reject(failure || t.error || new Error('Storage write was cancelled.'));
      t.onerror = () => reject(failure || t.error);
    });
  }

  async function idbBackend(id) {
    const db = await idbOpen('desk-' + id);
    return {
      kind: 'local',
      db,
      async init() {},
      async load() {
        return tx(db, ['kv'], 'readonly', async (s) => ({
          doc: (await req(s.kv.get('doc'))) || null,
          version: (await req(s.kv.get('version'))) || 0,
        }));
      },
      async save(doc, version) {
        return tx(db, ['kv', 'backups'], 'readwrite', async (s) => {
          const current = (await req(s.kv.get('version'))) || 0;
          if (current !== (version || 0)) throw new StoreConflict();
          // Daily copy: the document as it was before today's first save. Last 7 days kept.
          const day = PA.today();
          const old = await req(s.kv.get('doc'));
          if (old && !(await req(s.backups.getKey(day)))) {
            s.backups.put(old, day);
            const days = await req(s.backups.getAllKeys());
            days.sort().slice(0, Math.max(0, days.length - KEEP_DAILY)).forEach((k) => s.backups.delete(k));
          }
          s.kv.put(doc, 'doc');
          s.kv.put(current + 1, 'version');
          return { version: current + 1 };
        });
      },
      async getMeta(key) { return tx(db, ['meta'], 'readonly', (s) => req(s.meta.get(key))); },
      async setMeta(key, value) { return tx(db, ['meta'], 'readwrite', (s) => { s.meta.put(value, key); }); },
      files: {
        async put(fid, blob) { return tx(db, ['files'], 'readwrite', (s) => { s.files.put(blob, fid); }); },
        async get(fid) { return (await tx(db, ['files'], 'readonly', (s) => req(s.files.get(fid)))) || null; },
        async has(fid) { return !!(await tx(db, ['files'], 'readonly', (s) => req(s.files.getKey(fid)))); },
        async delete(fid) { return tx(db, ['files'], 'readwrite', (s) => { s.files.delete(fid); }); },
        async list() { return tx(db, ['files'], 'readonly', (s) => req(s.files.getAllKeys())); },
      },
      backups: {
        async list() { return (await tx(db, ['backups'], 'readonly', (s) => req(s.backups.getAllKeys()))).sort().reverse(); },
        async get(day) { return tx(db, ['backups'], 'readonly', (s) => req(s.backups.get(day))); },
      },
    };
  }

  // ---------- in-memory backend (tests, and the sync engine's tests in A4) ----------
  PA.memoryBackend = function () {
    let doc = null, version = 0;
    const meta = new Map(), files = new Map();
    return {
      kind: 'memory',
      async init() {},
      async load() { return { doc: clone(doc), version }; },
      async save(d, v) {
        if ((v || 0) !== version) throw new StoreConflict();
        doc = clone(d);
        version += 1;
        return { version };
      },
      async getMeta(k) { return clone(meta.get(k)); },
      async setMeta(k, v) { meta.set(k, clone(v)); },
      files: {
        async put(fid, blob) { files.set(fid, blob); },
        async get(fid) { return files.get(fid) || null; },
        async has(fid) { return files.has(fid); },
        async delete(fid) { files.delete(fid); },
        async list() { return Array.from(files.keys()); },
      },
      backups: null,
    };
  };

  // ---------- the store ----------
  const store = (PA.store = {
    data: null, mode: 'local', backend: null, version: null, state: 'saved', savedAt: null, demo: false,
    conflict: false, error: null, onChange: null,
  });
  const notify = () => store.onChange && store.onChange();
  let channel = null;

  // Picks the backend: the server if /api answers, otherwise IndexedDB.
  async function pickBackend(id) {
    if (location.protocol !== 'file:') {
      try {
        const res = await fetch('../api/' + id + '/data', { cache: 'no-store' });
        const isJson = (res.headers.get('Content-Type') || '').includes('application/json');
        if (isJson && res.status >= 500) {
          const body = await res.json().catch(() => ({}));
          return { error: body.error || 'The server could not read the data file.' };
        }
        if (isJson && res.ok) {
          store.demo = res.headers.get('X-Desk-Demo') === '1'; // python3 server.py --demo
          const backend = serverBackend(id);
          await backend.init();
          return { backend, doc: await res.json(), version: res.headers.get('ETag') };
        }
      } catch (e) { /* no server: fall through to IndexedDB */ }
    }
    if (!window.indexedDB) return { error: 'This browser cannot store data (no IndexedDB).' };
    try {
      const backend = await idbBackend(id);
      let { doc, version } = await backend.load();
      doc = doc || (await moveFromLocalStorage(backend, id));
      if (doc && !version) version = (await backend.load()).version;
      askPersistent(backend);
      return { backend, doc, version };
    } catch (e) {
      return { error: 'This browser would not open its storage: ' + (e && e.message ? e.message : e) };
    }
  }

  // Life Desk used localStorage before. Move that data into IndexedDB once.
  async function moveFromLocalStorage(backend, id) {
    const key = 'pa-' + id + '-v1';
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { raw = null; }
    if (!isObj(raw)) return null;
    await backend.save(raw, 0);
    try { localStorage.removeItem(key); } catch (e) { /* ignore */ }
    return raw;
  }

  async function askPersistent(backend) {
    try {
      if (!navigator.storage || !navigator.storage.persist) return;
      if (await backend.getMeta('persistAsked')) return;
      await backend.setMeta('persistAsked', PA.today());
      await navigator.storage.persist();
    } catch (e) { /* not important enough to stop the app */ }
  }

  // For tests and A4: use a given backend instead of picking one.
  store.useBackend = async function (backend) {
    store.backend = backend;
    store.mode = backend.kind === 'server' ? 'server' : 'local';
    const { doc, version } = await backend.load();
    store.data = PA.withDefaults(doc);
    store.version = version;
  };

  store.load = async function () {
    const picked = await pickBackend(PA.desk.id);
    if (picked.error) {
      store.mode = 'error';
      store.error = picked.error;
      store.data = PA.withDefaults(null);
      return;
    }
    store.backend = picked.backend;
    store.mode = picked.backend.kind === 'server' ? 'server' : 'local';
    store.data = PA.withDefaults(picked.doc);
    store.version = picked.version;
    listenToOtherTabs();
  };

  // Another tab of the same desk saved: take its version if nothing is waiting here.
  function listenToOtherTabs() {
    if (!window.BroadcastChannel) return;
    channel = new BroadcastChannel('desk-' + PA.desk.id);
    channel.onmessage = async (e) => {
      if (!e.data || e.data.type !== 'saved' || e.data.version === store.version) return;
      if (dirty || saving) return; // the next save here will see the conflict and show the banner
      await store.reload();
    };
  }

  store.reload = async function () {
    const { doc, version } = await store.backend.load();
    store.data = PA.withDefaults(doc);
    store.version = version;
    store.conflict = false;
    if (PA.render) PA.render();
  };

  let timer = null, saving = false, dirty = false;
  async function flush() {
    clearTimeout(timer);
    if (saving) { timer = setTimeout(flush, 200); return; }
    if (!dirty || !store.backend) return;
    dirty = false;
    saving = true;
    try {
      const res = await store.backend.save(clone(store.data), store.version);
      store.version = res.version;
      store.state = 'saved';
      store.savedAt = new Date();
      if (channel) channel.postMessage({ type: 'saved', version: store.version });
    } catch (e) {
      store.state = 'failed';
      if (e && e.name === 'StoreConflict') store.conflict = true;
      else { dirty = true; timer = setTimeout(flush, 5000); }
    }
    saving = false;
    notify();
    if (store.conflict) { if (PA.render) PA.render(); }
    else if (dirty && store.state !== 'failed') flush();
  }
  store.flush = flush;
  store.save = function () {
    if (store.mode === 'error' || store.conflict) return;
    dirty = true;
    store.state = 'pending';
    notify();
    clearTimeout(timer);
    timer = setTimeout(flush, 350);
    if (PA.sync && PA.sync.afterEdit) PA.sync.afterEdit();
  };
  // Sync pulled a newer document: take it, write it, draw it. Not an edit of this device.
  store.replace = async function (doc) {
    store.data = PA.withDefaults(clone(doc));
    dirty = true;
    await flush();
    if (PA.render) PA.render();
  };
  // Phones kill background pages without warning: write as soon as the page is hidden.
  document.addEventListener('visibilitychange', () => { if (document.hidden && dirty) flush(); });
  window.addEventListener('pagehide', () => { if (dirty) flush(); });

  PA.readOnly = false;
  PA.update = function (fn, opts) {
    if (PA.readOnly) {
      if (PA.toast) PA.toast('This device can only view. Changes are made on an owner device.');
      return;
    }
    fn(store.data);
    store.save();
    if (!opts || !opts.silent) PA.render();
  };

  // Used and available space, for Settings.
  PA.storageInfo = async function () {
    const out = { persisted: null, usage: null, quota: null };
    try {
      if (navigator.storage && navigator.storage.persisted) out.persisted = await navigator.storage.persisted();
      if (navigator.storage && navigator.storage.estimate) Object.assign(out, await navigator.storage.estimate());
    } catch (e) { /* unknown */ }
    return out;
  };

  // ---------- backup files (.deskbackup) ----------
  // A store-only ZIP. Plain: manifest.json, doc.json, files/<id>.
  // Sealed (the default): backup.json (salt, iterations; not secret) + sealed.bin = seal(plain ZIP).
  const B = (PA.backup = {});
  const utf8 = (s) => new TextEncoder().encode(s);
  const fromUtf8 = (b) => new TextDecoder().decode(b);

  B.filename = () => PA.desk.id + '-desk-' + PA.today() + '.deskbackup';

  B.build = async function (passphrase) {
    const doc = clone(store.data);
    const ids = Object.keys(doc.files || {});
    const entries = [], missing = [];
    for (const fid of ids) {
      const blob = await store.backend.files.get(fid);
      if (blob) entries.push({ name: 'files/' + fid, data: new Uint8Array(await blob.arrayBuffer()) });
      else missing.push(fid);
    }
    const manifest = { format: 'deskbackup', formatVersion: 1, desk: PA.desk.id, created: new Date().toISOString(), schema: doc.version, files: ids.length - missing.length, missing };
    entries.unshift({ name: 'manifest.json', data: utf8(JSON.stringify(manifest, null, 1)) }, { name: 'doc.json', data: utf8(JSON.stringify(doc)) });
    const plain = PA.zip.zip(entries);
    if (!passphrase) return { bytes: plain, manifest };
    const box = await PA.crypto.sealWithPassphrase(passphrase, plain);
    const head = { format: 'deskbackup', formatVersion: 1, sealed: true, desk: PA.desk.id, created: manifest.created, salt: box.salt, iterations: box.iterations };
    return { bytes: PA.zip.zip([{ name: 'backup.json', data: utf8(JSON.stringify(head, null, 1)) }, { name: 'sealed.bin', data: box.data }]), manifest };
  };

  B.save = async function (passphrase) {
    const out = await B.build(passphrase);
    const how = await PA.saveFile(new Blob([out.bytes], { type: 'application/octet-stream' }), B.filename());
    if (how !== 'cancelled') await store.backend.setMeta('lastBackup', PA.today());
    return Object.assign({ how }, out.manifest);
  };

  // Reads a backup file. Returns { sealed, desk, created } and, once open, { doc, files: Map }.
  B.read = async function (bytes, passphrase) {
    let parts = PA.zip.unzip(bytes);
    if (parts.has('backup.json')) {
      const head = JSON.parse(fromUtf8(parts.get('backup.json')));
      if (!passphrase) return { sealed: true, desk: head.desk, created: head.created };
      const plain = await PA.crypto.openWithPassphrase(passphrase, { salt: head.salt, iterations: head.iterations, data: parts.get('sealed.bin') });
      parts = PA.zip.unzip(plain);
    }
    if (!parts.has('manifest.json') || !parts.has('doc.json')) throw new Error('This is not a desk backup file.');
    const manifest = JSON.parse(fromUtf8(parts.get('manifest.json')));
    const files = new Map();
    for (const [name, data] of parts) if (name.startsWith('files/')) files.set(name.slice(6), data);
    return { sealed: false, desk: manifest.desk, created: manifest.created, manifest, doc: JSON.parse(fromUtf8(parts.get('doc.json'))), files };
  };

  // Replaces this desk's data with an opened backup.
  B.restore = async function (opened) {
    if (opened.desk !== PA.desk.id) throw new Error('This backup is from ' + (opened.desk || 'another') + ' desk, not ' + PA.desk.title + '.');
    const doc = opened.doc;
    for (const [fid, data] of opened.files) {
      if ((await PA.crypto.sha256Hex(data)) !== fid) throw new Error('A file inside the backup is damaged.');
      const meta = (doc.files || {})[fid] || {};
      await store.backend.files.put(fid, new Blob([data], { type: meta.type || 'application/octet-stream' }));
    }
    store.data = PA.withDefaults(doc);
    store.conflict = false;
    dirty = true;
    await flush();
    PA.render();
  };

  // Old Life Desk exports were plain .json files.
  B.importJson = async function (text) {
    const raw = JSON.parse(text);
    if (!isObj(raw)) throw new Error('This is not a ' + PA.desk.title + ' data file.');
    store.data = PA.withDefaults(raw);
    store.save();
    PA.render();
  };

  B.lastBackupDays = async function () {
    const last = store.backend ? await store.backend.getMeta('lastBackup') : null;
    return last ? -PA.daysUntil(last) : null;
  };
})();
