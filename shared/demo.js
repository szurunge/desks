// "Load demo data": fills a desk with invented data, so every page can be tried on a phone.
// The data file is built by tools/make_demo.py --site and shipped with the desk. Dates are
// moved forward so the demo looks like it was made today. The document is marked
// meta.demo, so a demo device and a real vault can never be mixed by mistake.
(function () {
  'use strict';
  const PA = window.PA;
  const h = PA.h;

  const D = (PA.demo = { builtOn: null });
  const pad = (n) => String(n).padStart(2, '0');
  const isDemoDoc = (d) => !!(d && d.meta && d.meta.demo);
  D.isDemo = () => isDemoDoc(PA.store && PA.store.data);

  // ISO week key (2026-W50) of a date string, and the Monday of a week key.
  function weekKey(iso) {
    const dt = PA.parseDate(iso);
    const t = new Date(Date.UTC(dt.getFullYear(), dt.getMonth(), dt.getDate()));
    t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
    const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
    return t.getUTCFullYear() + '-W' + pad(Math.ceil(((t - y0) / 864e5 + 1) / 7));
  }
  function mondayOf(key) {
    const [y, w] = key.split('-W').map(Number);
    const jan4 = new Date(Date.UTC(y, 0, 4));
    jan4.setUTCDate(jan4.getUTCDate() - ((jan4.getUTCDay() || 7) - 1) + (w - 1) * 7);
    return jan4.getUTCFullYear() + '-' + pad(jan4.getUTCMonth() + 1) + '-' + pad(jan4.getUTCDate());
  }

  // Moves every date in a document by the time between builtOn and today: full dates by whole
  // days, months (2026-12) by whole months, weeks (2026-W50) by the same days. Keys too.
  D.shift = function (doc, builtOn, today) {
    const a = PA.parseDate(builtOn), b = PA.parseDate(today);
    const days = Math.round((b - a) / 864e5);
    const months = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
    const move = (s) => {
      let m;
      if ((m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s))) return PA.addDays(s, days);
      if ((m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(s))) { // a month, not a financial year like 2026-27
        const t = +m[1] * 12 + (+m[2] - 1) + months;
        return Math.floor(t / 12) + '-' + pad((t % 12) + 1);
      }
      if (/^\d{4}-W\d{2}$/.test(s)) return weekKey(PA.addDays(mondayOf(s), days));
      return s;
    };
    const walk = (x) => {
      if (typeof x === 'string') return move(x);
      if (Array.isArray(x)) return x.map(walk);
      if (x && typeof x === 'object') {
        const out = {};
        for (const k of Object.keys(x)) out[move(k)] = walk(x[k]);
        return out;
      }
      return x;
    };
    return walk(doc);
  };

  const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

  // Replaces everything on this device with the demo. Refused while sync is on.
  D.load = async function () {
    if (PA.sync && PA.sync.role) throw new Error('Sync is on for this device. Load demo data only on a device that is not connected to your real vault: erase this device’s data and disconnect first, or use another device.');
    if (!PA.desk.demo) throw new Error('This desk has no demo data.');
    const res = await fetch(PA.desk.demo, { cache: 'no-store' });
    if (!res.ok) throw new Error('The demo data could not be loaded (' + res.status + ').');
    const pack = await res.json();
    const doc = D.shift(pack.doc, pack.builtOn, PA.today());
    doc.meta = Object.assign({}, doc.meta, { demo: true });
    const old = Object.keys(PA.store.data.files || {});
    for (const id of Object.keys(pack.files || {})) {
      const f = pack.files[id];
      await PA.store.backend.files.put(id, new Blob([bytes(f.b64)], { type: f.type }));
    }
    PA.store.data = PA.withDefaults(doc);
    PA.store.save();
    await PA.files.cleanup(old.filter((id) => !(id in (pack.files || {}))));
    PA.go(PA.desk.home);
    PA.render();
  };

  function ask() {
    PA.openForm({
      title: 'Load demo data?',
      note: 'Replaces all data on this device with invented names and figures, so you can try every page. Nothing real is used. To go back, use “Erase all data”.' +
        (PA.sync && PA.sync.role ? ' Sync is on here, so this will be refused.' : ''),
      fields: [{ key: 'ok', label: 'Yes, replace everything on this device with demo data', type: 'checkbox' }],
      submitLabel: 'Load demo data',
      validateBusy: 'Loading…',
      validate: async (v) => {
        if (!v.ok) return 'Tick the box to confirm.';
        try { await D.load(); return null; } catch (e) { return e && e.message ? e.message : String(e); }
      },
      onSubmit: () => PA.toast('Demo data loaded.'),
    });
  }

  // A button for the "Your data" card; null when the desk has no demo file.
  D.button = function () {
    if (!PA.desk || !PA.desk.demo || (PA.store && PA.store.demo)) return null;
    return h('button', { class: 'btn', type: 'button', onclick: ask }, 'Load demo data');
  };

  // Shown on every page of a device that holds demo data.
  D.banner = function () {
    if (!D.isDemo()) return null;
    return h('div', { class: 'banner demo', role: 'status' }, h('strong', { text: 'DEMO DATA' }),
      h('span', { text: 'Invented names and figures for trying things out. Use “Erase all data” in Settings before you enter real data.' }));
  };

  // Demo data and real data must not meet. A demo device only joins a repository whose name
  // has "demo" in it, and a device with real data never does.
  function hasContent() {
    const strip = (d) => { const c = JSON.parse(JSON.stringify(d)); if (c.meta) delete c.meta.createdAt; return JSON.stringify(c); };
    return strip(PA.store.data) !== strip(PA.withDefaults(null));
  }

  D.checkRepo = function (repo) {
    const demoRepo = /demo/i.test(String(repo || ''));
    const st = PA.store.data;
    if (isDemoDoc(st) && !demoRepo) throw new Error('This device holds demo data. Use a repository with “demo” in its name, or erase this device’s data first.');
    if (!isDemoDoc(st) && demoRepo && hasContent()) throw new Error('This repository is for demo data, and this device holds real data. Use another repository.');
  };
})();
