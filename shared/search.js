// Search box over the whole desk (platform.md 8). A desk lists what to search in
// config.search:
//   [{ label: 'Spending', rows: (doc) => [...], title: (r) => text, sub: (r) => text,
//      text: (r) => [field values...], open: (r) => { ...go to the record... } }, ...]
// PA.search.find(doc, sources, query) is pure (tested); PA.search.open() shows the box.
(function () {
  'use strict';
  const PA = window.PA;
  const h = PA.h;
  const S = (PA.search = {});
  const LIMIT = 8; // per source

  // Lower case, accents off, so "cafe" finds "Café".
  const fold = (x) => String(x == null ? '' : x).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

  // Every word of the query must appear somewhere in the record's text.
  S.find = function (doc, sources, query) {
    const words = fold(query).split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const out = [];
    for (const src of sources || []) {
      let rows = [];
      try { rows = src.rows(doc) || []; } catch (e) { rows = []; }
      const hits = [];
      for (const r of rows) {
        const hay = fold((src.text(r) || []).join(' \u0001 '));
        if (words.every((w) => hay.includes(w))) hits.push(r);
      }
      if (hits.length) {
        out.push({ source: src, label: src.label, total: hits.length,
          items: hits.slice(0, LIMIT).map((r) => ({ row: r, title: src.title(r), sub: src.sub ? src.sub(r) : '' })) });
      }
    }
    return out;
  };

  S.open = function () {
    const sources = PA.desk && PA.desk.search;
    if (!sources) return;
    const input = h('input', { type: 'search', placeholder: 'Search this desk', 'aria-label': 'Search', autocomplete: 'off', enterkeyhint: 'search' });
    const results = h('div', { class: 'search-results', role: 'region', 'aria-live': 'polite' });
    const dlg = h('dialog', { class: 'sheet search-sheet', 'aria-label': 'Search' },
      h('div', { class: 'sheet-head' }, input, h('button', { class: 'btn', type: 'button', onclick: () => dlg.close() }, 'Close')),
      results);

    function draw() {
      const q = input.value.trim();
      PA.ui.searchQuery = q;
      if (!q) { results.replaceChildren(h('p', { class: 'muted small', text: 'Searches ' + sources.map((s) => s.label.toLowerCase()).join(', ') + '.' })); return; }
      const groups = S.find(PA.store.data, sources, q);
      if (!groups.length) { results.replaceChildren(h('p', { class: 'muted', text: 'Nothing found for “' + q + '”.' })); return; }
      results.replaceChildren(...groups.map((g) => h('section', { class: 'search-group' },
        h('h3', { text: g.label + (g.total > g.items.length ? ' · first ' + g.items.length + ' of ' + g.total : ' · ' + g.total) }),
        h('div', { class: 'list' }, g.items.map((it) => h('button', { class: 'list-row search-hit', type: 'button',
          onclick: () => { dlg.close(); g.source.open(it.row); } },
          h('span', { class: 'list-main' }, h('span', { class: 'list-title', text: it.title || '(no name)' }),
            it.sub ? h('span', { class: 'muted', text: it.sub }) : null)))))));
    }

    input.addEventListener('input', draw);
    dlg.addEventListener('close', () => dlg.remove());
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    document.body.append(dlg);
    input.value = PA.ui.searchQuery || '';
    draw();
    dlg.showModal();
    input.focus();
    input.select();
  };
})();
