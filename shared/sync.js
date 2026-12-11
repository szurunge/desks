// Sync between devices through a private repo, end-to-end sealed (platform.md 4-7).
//
// Remote layout: vault.json (salt, wrapped data key), doc.enc (sealed document),
// files/<sha256>.enc (one sealed blob per attached file).
//
// This device keeps, in IndexedDB database desk-<id>-sync (never in data/ or a file):
//   config    { repo, token, branch, role: 'owner' | 'viewer' }
//   key       the vault's data key (a non-extractable CryptoKey)
//   base      the document as of the last sync (for the three-way merge)
//   docVersion, vaultVersion, lastSync, conflicts, changes, orphans, pushes
//
// Owner cycle: list -> pull + merge if the cloud copy changed -> push if this device has
// changes (3 tries on a conflict). Viewer cycle: pull only; PA.readOnly is on.
(function () {
  'use strict';
  const PA = window.PA;
  const C = PA.crypto;

  const KEEP_CHANGES_DAYS = 30;
  const ORPHAN_DAYS = 30;
  const PUSH_QUIET_MS = 20000;
  const COMPACT_AT = 500;
  const clone = (v) => (v === undefined || v === null ? v : JSON.parse(JSON.stringify(v)));
  const daysAgo = (iso) => (Date.now() - new Date(iso).getTime()) / 86400000;

  // ---------- where this device keeps its sync settings ----------
  PA.memoryKv = function () {
    const m = new Map();
    // Plain data is copied, as IndexedDB would; a CryptoKey is kept as it is.
    const copy = (v) => (v && typeof v === 'object' && v.constructor && v.constructor.name === 'CryptoKey' ? v : clone(v));
    return { async get(k) { return copy(m.get(k)); }, async set(k, v) { m.set(k, copy(v)); }, async del(k) { m.delete(k); } };
  };
  function idbKv(name) {
    let dbp = null;
    const open = () => (dbp = dbp || new Promise((resolve, reject) => {
      const r = indexedDB.open(name, 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    }));
    const run = async (mode, fn) => {
      const db = await open();
      return new Promise((resolve, reject) => {
        const t = db.transaction(['kv'], mode);
        const r = fn(t.objectStore('kv'));
        t.oncomplete = () => resolve(r && r.result);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      });
    };
    return {
      get: (k) => run('readonly', (s) => s.get(k)),
      set: (k, v) => run('readwrite', (s) => s.put(v, k)),
      del: (k) => run('readwrite', (s) => s.delete(k)),
    };
  }

  const S = (PA.sync = {
    state: 'off', // off | syncing | idle | offline | error | locked | update-app
    message: '',
    role: null,
    lastSync: null,
    waiting: false,
    conflictsCount: 0,
  });

  let kv = null, blob = null, key = null, config = null;
  let makeStore = (cfg) => PA.githubStore(cfg);
  let iterations; // undefined = the default (600,000); tests pass a small number
  const notify = () => { if (PA.render && PA.desk && S.onChange) S.onChange(); };

  // Tests (and only tests) replace the storage and the cloud.
  S.configure = function (opts) {
    if (opts.kv) kv = opts.kv;
    if (opts.makeStore) makeStore = opts.makeStore;
    if (opts.iterations) iterations = opts.iterations;
  };

  const schemaVersion = () => (PA.defaults ? PA.defaults().version || 1 : 1);
  const mergeKeys = () => (PA.desk && PA.desk.mergeKeys) || {};

  function setState(state, message) {
    S.state = state;
    S.message = message || '';
    notify();
  }

  // ---------- start ----------
  S.init = async function () {
    if (!kv) kv = idbKv('desk-' + PA.desk.id + '-sync');
    config = await kv.get('config');
    key = await kv.get('key');
    S.lastSync = (await kv.get('lastSync')) || null;
    S.conflictsCount = ((await kv.get('conflicts')) || []).length;
    if (!config) { S.role = null; PA.readOnly = false; setState('off'); return; }
    S.role = config.role;
    PA.readOnly = config.role === 'viewer';
    blob = makeStore(config);
    if (!key) { setState('locked', 'Type the passphrase again to unlock sync on this device.'); return; }
    setState('idle');
    listen();
    S.run();
  };

  // ---------- one sync cycle ----------
  let running = null, again = false;
  S.run = function () {
    if (!config || !key || !blob) return Promise.resolve();
    if (running) { again = true; return running; }
    running = (async () => {
      do {
        again = false;
        await cycleWithRetries();
      } while (again);
    })().finally(() => { running = null; });
    return running;
  };

  async function cycleWithRetries() {
    setState('syncing');
    for (let attempt = 1; ; attempt++) {
      try {
        await cycle();
        S.lastSync = new Date().toISOString();
        await kv.set('lastSync', S.lastSync);
        S.waiting = false;
        if (S.state === 'syncing') setState('idle');
        return;
      } catch (e) {
        if (e && e.name === 'BlobConflict' && attempt < 3) continue;
        if (e && e.name === 'UpdateApp') return; // state already set, nothing is written
        S.waiting = config.role === 'owner' && !(await sameAsBase());
        if (e && e.name === 'CloudError' && e.kind === 'offline') return setState('offline');
        if (e && e.name === 'WrongKeyError') {
          key = null;
          await kv.del('key');
          return setState('locked', 'The passphrase was changed on another device. Type the new passphrase to unlock sync.');
        }
        if (e && e.name === 'BlobConflict') return setState('error', 'The cloud copy kept changing. Try "Sync now" again.');
        return setState('error', e && e.message ? e.message : String(e));
      }
    }
  }

  async function sameAsBase() {
    const base = await kv.get('base');
    return !!base && PA.deepEqual(PA.store.data, base);
  }

  async function cycle() {
    await PA.store.flush();
    const list = await blob.list();
    const remote = Object.fromEntries(list.map((x) => [x.path, x.version]));
    if (!remote['vault.json']) throw new Error('The vault is not in the repository any more. Set up sync again in Settings.');
    const docV = remote['doc.enc'] || null;
    let docVersion = (await kv.get('docVersion')) || null;
    let base = (await kv.get('base')) || null;

    if (docV && docV !== docVersion) {
      const pulled = await C.openJson(key, await blob.get('doc.enc', docV)); // WrongKeyError if the key changed
      if ((pulled.version || 1) > schemaVersion()) {
        PA.readOnly = true;
        setState('update-app', 'The data was saved by a newer version of the app. Update the app (close and open it again).');
        throw Object.assign(new Error('Update the app'), { name: 'UpdateApp' });
      }
      const remoteDoc = PA.withDefaults(pulled);
      const before = clone(PA.store.data);
      let next;
      if (config.role === 'viewer') next = remoteDoc;
      else {
        const m = PA.merge(base, before, remoteDoc, { keys: mergeKeys() });
        next = m.doc;
        if (m.conflicts.length) await logConflicts(m.conflicts);
      }
      if (!PA.deepEqual(next, before)) {
        await PA.store.replace(next);
        await logChanges(before, next);
      }
      base = remoteDoc;
      docVersion = docV;
      await kv.set('base', clone(base));
      await kv.set('docVersion', docVersion);
      await kv.set('vaultVersion', remote['vault.json']);
    }

    if (config.role !== 'owner') return;
    if (docV && PA.deepEqual(PA.store.data, base)) { await cleanOrphans(remote); return; }

    await uploadFiles(remote);
    const doc = clone(PA.store.data);
    const { version } = await blob.put('doc.enc', await C.sealJson(key, doc), docV);
    await kv.set('base', doc);
    await kv.set('docVersion', version);
    const pushes = ((await kv.get('pushes')) || 0) + 1;
    await kv.set('pushes', pushes);
    if (pushes % 50 === 0 && PA.isPhone && !PA.isPhone()) await compactIfLong();
  }

  async function uploadFiles(remote) {
    const ids = Object.keys((PA.store.data && PA.store.data.files) || {});
    for (const id of ids) {
      const path = 'files/' + id + '.enc';
      if (remote[path]) continue;
      const local = await PA.store.backend.files.get(id);
      if (!local) continue; // added on another device and not downloaded here: nothing to send
      const bytes = new Uint8Array(await local.arrayBuffer());
      try { await blob.put(path, await C.seal(key, bytes), null); }
      catch (e) { if (!(e && e.name === 'BlobConflict')) throw e; } // another device sent the same file
    }
  }

  // Files no longer used by the document are removed from the cloud 30 days later.
  async function cleanOrphans(remote) {
    const used = new Set(Object.keys((PA.store.data && PA.store.data.files) || {}));
    const orphans = (await kv.get('orphans')) || {};
    const now = new Date().toISOString();
    let changed = false;
    for (const path of Object.keys(remote)) {
      const m = path.match(/^files\/([0-9a-f]{64})\.enc$/);
      if (!m) continue;
      if (used.has(m[1])) { if (orphans[path]) { delete orphans[path]; changed = true; } continue; }
      if (!orphans[path]) { orphans[path] = now; changed = true; }
      else if (daysAgo(orphans[path]) >= ORPHAN_DAYS) {
        await blob.remove(path, remote[path]);
        delete orphans[path];
        changed = true;
      }
    }
    for (const path of Object.keys(orphans)) if (!remote[path]) { delete orphans[path]; changed = true; }
    if (changed) await kv.set('orphans', orphans);
  }

  async function compactIfLong() {
    try { if ((await blob.commitCount()) > COMPACT_AT) await blob.compact(); }
    catch (e) { console.warn('Compact cloud history skipped:', e); }
  }

  // ---------- logs ----------
  async function logConflicts(list) {
    const at = new Date().toISOString();
    const all = ((await kv.get('conflicts')) || []).concat(list.map((c) => ({ at, path: c.path, local: c.local, remote: c.remote })));
    const kept = all.slice(-100);
    await kv.set('conflicts', kept);
    S.conflictsCount = kept.length;
  }

  // Plain lines for "What changed": records added / changed / removed per collection.
  PA.describeChanges = function (before, after, describe) {
    const lines = [];
    const label = (col, r) => {
      const custom = describe && describe(col, r);
      return custom || r.name || r.title || r.label || r.what || r.month || r.id;
    };
    const keyOf = (col) => (mergeKeys()[col] || 'id');
    for (const col of Object.keys(after || {})) {
      const a = (before || {})[col], b = after[col];
      if (!Array.isArray(b) || !b.every((r) => r && typeof r === 'object' && r[keyOf(col)] !== undefined)) continue;
      const old = new Map((Array.isArray(a) ? a : []).map((r) => [r[keyOf(col)], r]));
      const now = new Map(b.map((r) => [r[keyOf(col)], r]));
      for (const [k, r] of now) {
        if (!old.has(k)) lines.push('Added (' + col + '): ' + label(col, r));
        else if (!PA.deepEqual(old.get(k), r)) lines.push('Changed (' + col + '): ' + label(col, r));
      }
      for (const [k, r] of old) if (!now.has(k)) lines.push('Removed (' + col + '): ' + label(col, r));
    }
    // Groups of single values, such as profile or settings: name the fields that changed.
    for (const col of Object.keys(after || {})) {
      const a = (before || {})[col], b = after[col];
      if (col === 'files' || !b || typeof b !== 'object' || Array.isArray(b)) continue;
      const old = a && typeof a === 'object' && !Array.isArray(a) ? a : {};
      const fields = [...new Set([...Object.keys(old), ...Object.keys(b)])]
        .filter((k) => !Array.isArray(b[k]) && !PA.deepEqual(old[k], b[k]));
      const words = (k) => k.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
      if (fields.length) lines.push('Changed (' + col + '): ' + fields.slice(0, 8).map(words).join(', ') + (fields.length > 8 ? ', …' : ''));
    }
    const added = Object.keys((after && after.files) || {}).filter((id) => !((before && before.files) || {})[id]).length;
    if (added) lines.push(added === 1 ? '1 file added' : added + ' files added');
    if (!lines.length && !PA.deepEqual(before, after)) lines.push('Settings or other details changed');
    return lines;
  };

  async function logChanges(before, after) {
    const lines = PA.describeChanges(before, after, PA.desk && PA.desk.describe);
    if (!lines.length) return;
    const list = ((await kv.get('changes')) || []).filter((c) => daysAgo(c.at) < KEEP_CHANGES_DAYS);
    list.push({ at: new Date().toISOString(), lines: lines.slice(0, 50) });
    await kv.set('changes', list);
  }
  S.changes = async () => (kv ? ((await kv.get('changes')) || []).slice().reverse() : []);
  S.conflicts = async () => (kv ? ((await kv.get('conflicts')) || []).slice().reverse() : []);
  S.clearConflicts = async () => { await kv.set('conflicts', []); S.conflictsCount = 0; notify(); };

  // ---------- set up ----------
  async function connect(repo, token) {
    const cfg = { repo: PA.parseRepo(repo), token: String(token || '').trim(), branch: 'main' };
    if (!cfg.repo) throw new Error('Repository should look like owner/name.');
    if (!cfg.token) throw new Error('Paste the access token.');
    const store = makeStore(cfg);
    const info = await store.info();
    return { cfg, store, info, list: await store.list() };
  }

  async function begin(cfg, store, role, dataKey, vaultVersion) {
    if (!kv) kv = idbKv('desk-' + PA.desk.id + '-sync');
    config = Object.assign({}, cfg, { role });
    blob = store;
    key = dataKey;
    for (const k of ['base', 'docVersion', 'conflicts', 'changes', 'orphans', 'pushes']) await kv.del(k);
    await kv.set('config', config);
    await kv.set('key', key);
    await kv.set('vaultVersion', vaultVersion);
    S.role = role;
    PA.readOnly = role === 'viewer';
    S.conflictsCount = 0;
    listen();
    await S.run();
    if (PA.render) PA.render();
  }

  // First device: a new vault in an empty repository.
  S.create = async function ({ repo, token, passphrase }) {
    if (PA.demo) PA.demo.checkRepo(repo);
    const problem = PA.passphraseProblem ? PA.passphraseProblem(passphrase) : null;
    if (problem) throw new Error(problem);
    const { cfg, store, info, list } = await connect(repo, token);
    if (!info.canWrite) throw new Error('This token can only read. A vault needs a token with "Contents: Read and write".');
    if (info.private === false) throw new Error('This repository is public. Use a private repository.');
    if (list.some((x) => x.path === 'vault.json')) throw new Error('This repository already has a vault. Use "Join existing vault".');
    const made = await C.newVault(passphrase, iterations);
    const { version } = await store.put('vault.json', C.utf8(JSON.stringify(made.vault, null, 1)), null);
    await begin(cfg, store, 'owner', made.key, version);
  };

  // Another device: same repository, same passphrase. A read-only token makes a viewer.
  S.join = async function ({ repo, token, passphrase }) {
    if (PA.demo) PA.demo.checkRepo(repo);
    const { cfg, store, info, list } = await connect(repo, token);
    const v = list.find((x) => x.path === 'vault.json');
    if (!v) throw new Error('No vault in this repository yet. Create it on the first device.');
    const vault = JSON.parse(C.text(await store.get('vault.json', v.version)));
    const dataKey = await C.openVault(passphrase, vault); // WrongKeyError on a wrong passphrase
    await begin(cfg, store, info.canWrite ? 'owner' : 'viewer', dataKey, v.version);
  };

  // Unlock again after the passphrase was changed on another device.
  S.unlock = async function (passphrase) {
    if (!config) throw new Error('Sync is not set up on this device.');
    blob = blob || makeStore(config);
    const v = (await blob.list()).find((x) => x.path === 'vault.json');
    const vault = JSON.parse(C.text(await blob.get('vault.json', v.version)));
    key = await C.openVault(passphrase, vault);
    await kv.set('key', key);
    await kv.set('vaultVersion', v.version);
    listen();
    await S.run();
  };

  // Invite code: repository + token + desk, as text. The passphrase is never in it.
  S.inviteCode = function (repo, token) {
    const r = PA.parseRepo(repo || (config && config.repo));
    if (!r || !token) throw new Error('A repository and a token are needed for the code.');
    return 'desk1.' + C.toBase64(C.utf8(JSON.stringify({ d: PA.desk.id, r, t: String(token).trim() })));
  };
  S.readInvite = function (code) {
    try {
      const o = JSON.parse(C.text(C.fromBase64(String(code).trim().replace(/^desk1\./, ''))));
      if (o.d && o.d !== PA.desk.id) throw new Error('This code is for ' + o.d + ', not for ' + PA.desk.title + '.');
      return { repo: o.r, token: o.t };
    } catch (e) {
      if (e.message && e.message.startsWith('This code is for')) throw e;
      throw new Error('This invite code is not valid. Copy it again, all of it.');
    }
  };

  S.changePassphrase = async function (oldPass, newPass) {
    if (!config || config.role !== 'owner') throw new Error('Only an owner device can change the passphrase.');
    const problem = PA.passphraseProblem ? PA.passphraseProblem(newPass) : null;
    if (problem) throw new Error(problem);
    const v = (await blob.list()).find((x) => x.path === 'vault.json');
    const vault = JSON.parse(C.text(await blob.get('vault.json', v.version)));
    const next = await C.changeVaultPassphrase(oldPass, newPass, vault, iterations);
    const { version } = await blob.put('vault.json', C.utf8(JSON.stringify(next, null, 1)), v.version);
    await kv.set('vaultVersion', version);
  };

  // Forget the token and key on this device. The data on the device stays.
  S.disconnect = async function () {
    if (!kv) return;
    for (const k of ['config', 'key', 'base', 'docVersion', 'vaultVersion', 'lastSync', 'conflicts', 'changes', 'orphans', 'pushes']) await kv.del(k);
    config = null; key = null; blob = null;
    S.role = null; S.lastSync = null; S.conflictsCount = 0;
    PA.readOnly = false;
    setState('off');
    if (PA.render) PA.render();
  };

  S.cloudInfo = async function () {
    const info = await blob.info();
    let commits = null;
    try { commits = await blob.commitCount(); } catch (e) { /* not important */ }
    return { sizeKb: info.sizeKb, commits, canWrite: info.canWrite };
  };
  S.compact = async function () {
    if (!config || config.role !== 'owner') throw new Error('Only an owner device can do this.');
    await S.run();
    await blob.compact();
  };
  S.repo = () => (config ? config.repo : null);

  // ---------- files from other devices ----------
  S.fetchFile = async function (id) {
    if (!config || !key) return null;
    const path = 'files/' + id + '.enc';
    const entry = (await blob.list()).find((x) => x.path === path);
    if (!entry) return null;
    const bytes = await C.open(key, await blob.get(path, entry.version));
    const meta = (PA.store.data.files || {})[id] || {};
    const file = new Blob([bytes], { type: meta.type || 'application/octet-stream' });
    if ((await C.sha256Hex(bytes)) !== id) throw new Error('A downloaded file did not match its check value.');
    await PA.store.backend.files.put(id, file);
    return file;
  };
  S.downloadAll = async function (onProgress) {
    const ids = Object.keys(PA.store.data.files || {});
    let done = 0;
    for (const id of ids) {
      if (!(await PA.store.backend.files.has(id))) await S.fetchFile(id);
      done += 1;
      if (onProgress) onProgress(done, ids.length);
    }
    return ids.length;
  };

  // ---------- when it runs ----------
  let pushTimer = null, listening = false;
  S.afterEdit = function () {
    if (!config || config.role !== 'owner') return;
    S.waiting = true;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => S.run(), PUSH_QUIET_MS);
  };
  function listen() {
    if (listening || typeof document === 'undefined' || !document.addEventListener) return;
    listening = true;
    window.addEventListener('online', () => S.run());
    document.addEventListener('visibilitychange', () => S.run());
  }

  // ---------- status line ----------
  S.statusText = function () {
    const ago = () => {
      if (!S.lastSync) return 'not yet';
      const min = Math.round((Date.now() - new Date(S.lastSync).getTime()) / 60000);
      return min < 1 ? 'just now' : min < 60 ? min + ' min ago' : min < 1440 ? Math.round(min / 60) + ' h ago' : PA.fmtDate(S.lastSync.slice(0, 10));
    };
    switch (S.state) {
      case 'off': return null;
      case 'syncing': return 'Syncing…';
      case 'offline': return S.waiting ? 'Offline, changes waiting' : 'Offline · synced ' + ago();
      case 'locked': return 'Sync locked: ' + S.message;
      case 'update-app': return S.message;
      case 'error': return 'Sync problem: ' + S.message;
      default: return (S.waiting ? 'Changes waiting · synced ' : 'Synced ') + ago();
    }
  };
})();
