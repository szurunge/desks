// Charts: line chart (SVG), tall segmented bar, ranked horizontal bars.
// Marks carry the series color; all text uses the text tokens.
(function () {
  'use strict';
  const PA = window.PA;
  const h = PA.h, s = PA.s;

  function niceTicks(lo, hi, n) {
    if (lo === hi) { const p = Math.abs(lo) * 0.1 || 1; lo -= p; hi += p; }
    const raw = (hi - lo) / n;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const norm = raw / mag;
    const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag;
    const out = [];
    for (let v = Math.floor(lo / step) * step; v < hi + step * 0.999; v += step) out.push(+v.toFixed(10));
    return out;
  }

  // o: { series: [{name, color, points: [{t: 'YYYY-MM-DD', y}]}], yFmt, xFmt, height, target, targetLabel, label }
  PA.lineChart = function (o) {
    const H = o.height || 220;
    const series = o.series.filter((se) => se.points.length);
    const yf = o.yFmt || ((v) => String(v));
    const xf = o.xFmt || ((t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }));
    const T = (p) => +PA.parseDate(p.t);

    const wrap = h('div', { class: 'chart-wrap' });
    if (series.length > 1) {
      wrap.append(h('div', { class: 'legend' }, series.map((se) =>
        h('span', { class: 'legend-item' }, h('span', { class: 'key-line', style: { background: se.color } }), se.name))));
    }
    const host = h('div', { class: 'chart', style: { height: H + 'px' } });
    wrap.append(host);
    if (!series.length) return wrap;

    let lastW = 0;
    function draw() {
      const W = Math.floor(host.clientWidth);
      if (!W || W === lastW) return;
      lastW = W;

      const ys = [];
      const xset = new Set();
      series.forEach((se) => se.points.forEach((p) => { ys.push(p.y); xset.add(T(p)); }));
      if (o.target != null) ys.push(o.target);
      const xs = Array.from(xset).sort((a, b) => a - b);
      let x0 = xs[0], x1 = xs[xs.length - 1];
      if (x0 === x1) { x0 -= 864e5 * 15; x1 += 864e5 * 15; }

      const ticks = niceTicks(Math.min.apply(null, ys), Math.max.apply(null, ys), 4);
      const y0 = ticks[0], y1 = ticks[ticks.length - 1];
      const tickText = ticks.map(yf);
      const endText = series.map((se) => yf(se.points[se.points.length - 1].y));
      const m = {
        l: Math.max.apply(null, tickText.map((t) => t.length)) * 6.8 + 14,
        r: Math.max.apply(null, endText.map((t) => t.length)) * 7.2 + 18,
        t: 14, b: 26,
      };
      const pw = Math.max(40, W - m.l - m.r), ph = H - m.t - m.b;
      const X = (t) => m.l + ((t - x0) / (x1 - x0)) * pw;
      const Y = (v) => m.t + (1 - (v - y0) / (y1 - y0)) * ph;

      const svg = s('svg', {
        class: 'chart-svg', width: W, height: H, viewBox: '0 0 ' + W + ' ' + H,
        role: 'img', tabindex: 0,
        'aria-label': (o.label || 'Line chart') + '. Use left and right arrow keys to read values.',
      });

      ticks.forEach((tv, i) => {
        svg.append(s('line', { class: i === 0 ? 'ax' : 'gl', x1: m.l, x2: m.l + pw, y1: Y(tv), y2: Y(tv) }));
        svg.append(s('text', { class: 'tick', x: m.l - 8, y: Y(tv) + 4, 'text-anchor': 'end', text: tickText[i] }));
      });

      // x labels: first, last, and up to two in between, skipping any that would collide
      const n = xs.length;
      const picks = n <= 4 ? xs.map((_, i) => i) : [0, Math.round((n - 1) / 3), Math.round((2 * (n - 1)) / 3), n - 1];
      let lastX = -Infinity;
      picks.forEach((i, k) => {
        const px = X(xs[i]);
        const isLast = k === picks.length - 1 && k > 0;
        if (k > 0 && px - lastX < (isLast ? 96 : 64)) return;
        if (!isLast && k > 0 && X(xs[n - 1]) - px < 80) return;
        svg.append(s('text', { class: 'tick', x: px, y: H - 7, 'text-anchor': k === 0 ? 'start' : isLast ? 'end' : 'middle', text: xf(xs[i]) }));
        lastX = px;
      });

      if (o.target != null) {
        svg.append(s('line', { class: 'target', x1: m.l, x2: m.l + pw, y1: Y(o.target), y2: Y(o.target) }));
        svg.append(s('text', { class: 'tick', x: m.l + pw, y: Y(o.target) - 5, 'text-anchor': 'end', text: o.targetLabel || 'Target ' + yf(o.target) }));
      }

      const endYs = [];
      series.forEach((se) => {
        const pts = se.points.slice().sort((a, b) => T(a) - T(b));
        const d = pts.map((p, i) => (i ? 'L' : 'M') + X(T(p)).toFixed(1) + ' ' + Y(p.y).toFixed(1)).join(' ');
        if (series.length === 1 && pts.length > 1) {
          svg.append(s('path', { class: 'area', style: { fill: se.color },
            d: d + ' L' + X(T(pts[pts.length - 1])).toFixed(1) + ' ' + (m.t + ph) + ' L' + X(T(pts[0])).toFixed(1) + ' ' + (m.t + ph) + ' Z' }));
        }
        if (pts.length > 1) svg.append(s('path', { class: 'line', d, style: { stroke: se.color } }));
        const last = pts[pts.length - 1];
        const ex = X(T(last)), ey = Y(last.y);
        svg.append(s('circle', { class: 'dot', cx: ex, cy: ey, r: 4.5, style: { fill: se.color } }));
        if (!endYs.some((y) => Math.abs(y - ey) < 14)) {
          svg.append(s('text', { class: 'end-label', x: ex + 9, y: ey + 4, text: yf(last.y) }));
          endYs.push(ey);
        }
      });

      // hover layer: the crosshair finds the X, one tooltip lists every series
      const cross = s('line', { class: 'cross', y1: m.t, y2: m.t + ph, visibility: 'hidden' });
      const dots = series.map((se) => s('circle', { class: 'dot', r: 4.5, visibility: 'hidden', style: { fill: se.color } }));
      svg.append(cross, dots);
      let idx = -1;
      function showAt(i, cx, cy) {
        idx = i;
        const t = xs[i], px = X(t);
        cross.setAttribute('x1', px);
        cross.setAttribute('x2', px);
        cross.setAttribute('visibility', 'visible');
        const rows = [];
        let firstY = null;
        series.forEach((se, k) => {
          const p = se.points.find((q) => T(q) === t);
          if (!p) { dots[k].setAttribute('visibility', 'hidden'); return; }
          if (firstY == null) firstY = Y(p.y);
          dots[k].setAttribute('cx', px);
          dots[k].setAttribute('cy', Y(p.y));
          dots[k].setAttribute('visibility', 'visible');
          rows.push(h('div', { class: 'tip-row' },
            h('span', { class: 'key-line', style: { background: se.color } }),
            h('strong', { text: yf(p.y) }),
            h('span', { class: 'muted', text: se.name || '' })));
        });
        const box = svg.getBoundingClientRect();
        PA.tip.show(cx != null ? cx : box.left + px, cy != null ? cy : box.top + (firstY || m.t),
          h('div', null, h('div', { class: 'tip-title', text: (o.tipFmt || xf)(t) }), rows));
      }
      function hide() {
        idx = -1;
        cross.setAttribute('visibility', 'hidden');
        dots.forEach((c) => c.setAttribute('visibility', 'hidden'));
        PA.tip.hide();
      }
      svg.addEventListener('pointermove', (e) => {
        const mx = e.clientX - svg.getBoundingClientRect().left;
        let best = 0, bd = Infinity;
        xs.forEach((t, i) => { const dd = Math.abs(X(t) - mx); if (dd < bd) { bd = dd; best = i; } });
        showAt(best, e.clientX, e.clientY);
      });
      svg.addEventListener('pointerleave', hide);
      svg.addEventListener('blur', hide);
      svg.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          const step = e.key === 'ArrowRight' ? 1 : -1;
          showAt(idx < 0 ? xs.length - 1 : Math.max(0, Math.min(xs.length - 1, idx + step)));
        } else if (e.key === 'Escape') hide();
      });

      host.replaceChildren(svg);
    }
    new ResizeObserver(draw).observe(host);
    return wrap;
  };

  // parts: [{name, value, slot}] or {neutral: true}. One whole split into at most 6 parts.
  PA.segBar = function (parts, o) {
    o = o || {};
    const fmt = o.fmt || String;
    const live = parts.filter((p) => p.value > 0);
    const total = live.reduce((a, p) => a + p.value, 0);
    if (!total) return h('p', { class: 'muted', text: o.empty || 'Nothing to show yet.' });
    const color = (p) => (p.neutral ? 'var(--neutral-fill)' : 'var(--series-' + p.slot + ')');
    const labels = [];

    const bar = h('div', { class: 'segbar', role: 'group', 'aria-label': o.label || 'Split' }, live.map((p) => {
      const share = Math.round((p.value / total) * 100);
      const lab = h('span', { class: 'seg-label', text: share + '%' });
      labels.push(lab);
      const tip = () => h('div', null,
        h('div', { class: 'tip-row' }, h('strong', { text: fmt(p.value) }), h('span', { class: 'muted', text: p.name })),
        h('div', { class: 'muted', text: share + '% of the total' }));
      const seg = h('div', {
        class: 'seg' + (p.neutral ? ' neutral' : ''), 'data-slot': p.slot, tabindex: 0,
        'aria-label': p.name + ': ' + fmt(p.value) + ', ' + share + '%',
        style: { flexGrow: String((p.value / total) * 1000), background: color(p) },
      }, lab);
      seg.addEventListener('pointermove', (e) => PA.tip.show(e.clientX, e.clientY, tip()));
      seg.addEventListener('pointerleave', () => PA.tip.hide());
      seg.addEventListener('focus', () => { const r = seg.getBoundingClientRect(); PA.tip.show(r.left, r.bottom - 8, tip()); });
      seg.addEventListener('blur', () => PA.tip.hide());
      return seg;
    }));

    // A share is printed inside its block only when it fits; otherwise the tooltip and legend carry it.
    new ResizeObserver(() => labels.forEach((lab) => {
      lab.style.visibility = lab.parentNode.clientWidth >= lab.offsetWidth + 16 ? 'visible' : 'hidden';
    })).observe(bar);

    const legend = h('div', { class: 'legend' }, live.map((p) =>
      h('span', { class: 'legend-item' }, h('span', { class: 'key-box', style: { background: color(p) } }), p.name,
        h('span', { class: 'muted', text: fmt(p.value) }))));
    return h('div', { class: 'segbar-wrap' }, bar, legend);
  };

  // rows: [{label, value}] — ranked, one hue, value printed at the bar tip.
  PA.hbars = function (rows, o) {
    o = o || {};
    const fmt = o.fmt || String;
    const max = Math.max.apply(null, rows.map((r) => r.value).concat([0])) || 1;
    return h('div', { class: 'hbars' }, rows.map((r) =>
      h('div', { class: 'hbar', tabindex: 0, title: r.label + ': ' + fmt(r.value) },
        h('div', { class: 'hbar-label', text: r.label }),
        h('div', { class: 'hbar-track' },
          h('div', { class: 'hbar-fill', style: { width: 'calc(' + (r.value / max).toFixed(4) + ' * (100% - 96px))' } }),
          h('span', { class: 'hbar-value', text: fmt(r.value) })))));
  };
})();
