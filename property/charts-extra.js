// Extra chart types for Property Desk. Session A may move them to shared/ later.
// Same rules as shared/charts.js: marks carry the series color, text uses text colors,
// values are reachable without hover (printed or in the table twin), one axis per chart.
(function () {
  'use strict';
  const PA = window.PA;
  const h = PA.h;

  // Stacked columns. rows: [{label, parts: [{name, value, slot}]}]. o: {fmt, label, height}
  // The total is printed above each column; each part's value is in the tooltip and the table twin.
  PA.stackCols = function (rows, o) {
    o = o || {};
    const fmt = o.fmt || String;
    const totals = rows.map((r) => r.parts.reduce((a, p) => a + Math.max(0, p.value), 0));
    const max = Math.max(0, ...totals) || 1;
    if (!rows.length) return h('p', { class: 'muted', text: o.empty || 'Nothing to show yet.' });
    const names = [];
    rows.forEach((r) => r.parts.forEach((p) => { if (!names.some((n) => n.name === p.name)) names.push({ name: p.name, slot: p.slot }); }));
    const H = o.height || 180;
    const tip = (r, total) => h('div', null,
      h('div', { class: 'tip-title', text: r.label }),
      r.parts.map((p) => h('div', { class: 'tip-row' }, h('span', { class: 'key-box', style: { background: 'var(--series-' + p.slot + ')' } }),
        h('strong', { text: fmt(p.value) }), h('span', { class: 'muted', text: p.name }))),
      h('div', { class: 'muted', text: 'Total ' + fmt(total) }));
    const cols = rows.map((r, i) => {
      const total = totals[i];
      const col = h('div', { class: 'scol', tabindex: 0, role: 'img', 'aria-label': r.label + ': ' + r.parts.map((p) => p.name + ' ' + fmt(p.value)).join(', ') },
        h('div', { class: 'scol-val', text: fmt(total) }),
        h('div', { class: 'scol-bar', style: { height: Math.max(2, (total / max) * H) + 'px' } },
          r.parts.filter((p) => p.value > 0).map((p) => h('div', { class: 'scol-seg', style: { flexGrow: String(p.value), background: 'var(--series-' + p.slot + ')' } }))),
        h('div', { class: 'scol-label', text: r.label }));
      col.addEventListener('pointermove', (e) => PA.tip.show(e.clientX, e.clientY, tip(r, total)));
      col.addEventListener('pointerleave', () => PA.tip.hide());
      col.addEventListener('focus', () => { const b = col.getBoundingClientRect(); PA.tip.show(b.left, b.top, tip(r, total)); });
      col.addEventListener('blur', () => PA.tip.hide());
      return col;
    });
    return h('div', { class: 'chart-wrap' },
      names.length > 1 ? h('div', { class: 'legend' }, names.map((n) =>
        h('span', { class: 'legend-item' }, h('span', { class: 'key-box', style: { background: 'var(--series-' + n.slot + ')' } }), n.name))) : null,
      h('div', { class: 'scols', role: 'group', 'aria-label': o.label || 'Columns', style: { '--scol-h': H + 'px' } }, cols));
  };

  // Points for a step-shaped cumulative line: the value holds until the next event.
  // events: [{t: 'YYYY-MM-DD', y: amount}] -> [{t, y}] running total, with a step before each change.
  PA.stepPoints = function (events, endOn) {
    const ev = events.filter((e) => e.t).slice().sort((a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : 0));
    const out = [];
    let run = 0;
    ev.forEach((e) => {
      const prev = out[out.length - 1];
      if (prev && prev.t === e.t) { run += e.y; prev.y = run; return; }
      if (out.length) out.push({ t: PA.addDays(e.t, -1), y: run, step: true });
      run += e.y;
      out.push({ t: e.t, y: run });
    });
    if (endOn && out.length && endOn > out[out.length - 1].t) out.push({ t: endOn, y: run, step: true });
    return out;
  };

  // A plain table under a chart, so every value can be read without hover.
  PA.chartTable = function (columns, rows, caption) {
    return h('details', { class: 'chart-table' },
      h('summary', { text: caption || 'Show as a table' }),
      h('div', { class: 'table-wrap' }, h('table', { class: 'stack' },
        h('thead', null, h('tr', null, columns.map((c) => h('th', { class: c.num ? 'num' : null, text: c.label })))),
        h('tbody', null, rows.map((r) => h('tr', null, columns.map((c) => h('td', { class: c.num ? 'num' : null, 'data-label': c.label }, c.get(r)))))))));
  };
})();
