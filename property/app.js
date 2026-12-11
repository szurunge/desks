// Property Desk: its pages and navigation. The shared shell (shared/shell.js) does the rest.
// Pages appear in the menu once their view exists, so later steps only add views.
(function () {
  'use strict';
  const PA = window.PA;
  const has = (it) => !!PA.views[it[0]];
  const nav = [
    { items: [['overview', 'Overview', 'home'], ['progress', 'Progress', 'flag']] },
    { label: 'Money', items: [['cost', 'Cost & schedule', 'calendar', 'Cost'], ['payments', 'Payments', 'wallet'], ['matching', 'Matching', 'check'], ['loan', 'Loan', 'bank'], ['tax', 'Tax & yearly costs', 'receipt', 'Tax']] },
    { label: 'Records', items: [['documents', 'Documents', 'folder', 'Papers'], ['people', 'People & links', 'link', 'Links'], ['tasks', 'Tasks, log & notes', 'list', 'Tasks'], ['settings', 'Sharing & settings', 'sliders', 'Settings']] },
  ].map((g) => Object.assign({}, g, { items: g.items.filter(has) })).filter((g) => g.items.length);

  // Keep the summary for Life Desk current: recomputed inside every edit, so it is saved
  // (and synced) with the change. Read-only devices never edit, so they keep what syncs in.
  const update = PA.update;
  PA.update = function (fn, opts) {
    return update(function (d) {
      fn(d);
      try { d.summary = PA.pcalc.summary(d); } catch (e) { /* never block an edit */ }
    }, opts);
  };

  // ---------- view-only devices and "Preview as Dad" ----------
  // Dad's device joins with a read-only token: PA.readOnly is true there (set by sync).
  // "Preview as Dad" sets it on this device until stopped (never saved, never synced).
  const U = PA.pui;
  U.previewDad = function (on) {
    if (on) {
      if (PA.readOnly) return;
      PA.ui.previewDad = true;
      PA.readOnly = true;
      PA.go('overview');
    } else {
      PA.ui.previewDad = false;
      PA.readOnly = !!(PA.sync && PA.sync.role === 'viewer');
    }
    PA.render();
  };
  const previewBar = () => (PA.ui.previewDad
    ? PA.h('div', { class: 'preview-bar', role: 'status' },
        PA.h('span', { text: 'Preview: this is what Dad sees (view only).' }),
        PA.h('button', { class: 'btn small', type: 'button', onclick: () => U.previewDad(false) }, 'Stop preview'))
    : null);
  // "Since you last looked": the time of the previous visit on this device (not in the data).
  try {
    const KEY = 'property:lastLooked';
    U.lastLooked = localStorage.getItem(KEY) || '';
    localStorage.setItem(KEY, new Date().toISOString());
  } catch (e) { U.lastLooked = ''; }
  Object.keys(PA.views).forEach((id) => {
    const view = PA.views[id];
    PA.views[id] = function () {
      document.body.classList.toggle('read-only', !!PA.readOnly);
      const bar = previewBar();
      const node = view.apply(this, arguments);
      return bar ? PA.h('div', null, bar, node) : node;
    };
  });

  PA.start({
    id: 'property',
    title: 'Property Desk',
    demo: 'demo/property-demo.json', // "Load demo data" in Your data (shared/demo.js)
    home: 'overview',
    tabs: ['overview', 'payments', 'loan', 'documents'].filter((id) => PA.views[id]),
    nav,
    icons: {
      check: [['path', 'M4 12l5 5L20 6']],
      receipt: [['path', 'M6 3h12v18l-3-2-3 2-3-2-3 2z'], ['path', 'M9 8h6M9 12h6']],
      link: [['path', 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1'], ['path', 'M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1']],
      list: [['path', 'M9 6h11M9 12h11M9 18h11'], ['path', 'M4 6h.01M4 12h.01M4 18h.01']],
    },
    migrate: (doc) => doc,
    // Sync: a record's name in the "What changed" list.
    describe: (col, r) => {
      const M = (v) => PA.money(v);
      const on = (dt) => (dt ? PA.fmtDate(dt) : '');
      switch (col) {
        case 'payments': return 'payment ' + on(r.date) + ' · ' + M(r.amount);
        case 'tdsEntries': return 'TDS ' + M(r.amount);
        case 'loanTerms': return 'rate from ' + on(r.date);
        case 'loanEntries': return 'loan entry ' + on(r.date) + ' · ' + M(r.amount);
        case 'builderStatements': case 'lenderStatements': return 'statement as of ' + on(r.asOf);
        case 'visits': return 'site visit ' + on(r.date);
        case 'log': return on(r.date) + (r.with ? ' with ' + r.with : '');
        case 'running': return on(r.date) + ' · ' + M(r.amount);
        default: return null;
      }
    },
    // PA.defaults comes from seed.js.
  });
})();
