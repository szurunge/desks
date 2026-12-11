// Core: DOM helper, formatting, small UI pieces, forms, tables, checklists.
// Shared by every desk. Desk-specific values come from PA.desk (set by PA.start in shell.js).
(function () {
  'use strict';

  const PA = (window.PA = { ui: { tabs: {} }, views: {}, seed: {}, opts: {}, desk: null });
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const PROPS = ['checked', 'disabled', 'hidden', 'open', 'required', 'selected'];

  // ---------- DOM ----------
  function add(el, kids) {
    for (const kid of kids) {
      if (kid == null || kid === false) continue;
      if (Array.isArray(kid)) add(el, kid);
      else el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    }
  }
  function build(el, attrs, kids, svg) {
    let value;
    for (const k in attrs || {}) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') el.setAttribute('class', v);
      else if (k === 'text') el.textContent = v;
      else if (k === 'style' && typeof v === 'object') {
        for (const p in v) {
          if (v[p] == null) continue;
          if (p.startsWith('--')) el.style.setProperty(p, v[p]);
          else el.style[p] = v[p];
        }
      } else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'value' && !svg) value = v;
      else if (!svg && PROPS.includes(k)) el[k] = !!v;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
    add(el, kids);
    if (value !== undefined) el.value = value; // after children, so <select> can match an option
    return el;
  }
  // All text goes in through textContent / text nodes, never innerHTML.
  PA.h = (tag, attrs, ...kids) => build(document.createElement(tag), attrs, kids, false);
  PA.s = (tag, attrs, ...kids) => build(document.createElementNS(SVG_NS, tag), attrs, kids, true);
  const h = PA.h;

  // ---------- formatting ----------
  const pad = (x) => String(x).padStart(2, '0');
  const trimNum = (x) => String(+x.toFixed(2));

  PA.money = function (v, compact) {
    const n = Number(v) || 0;
    const d = PA.store && PA.store.data;
    const cur = (d && d.settings && d.settings.currency) || 'INR';
    if (compact && cur === 'INR') {
      const a = Math.abs(n);
      const sign = n < 0 ? '-' : '';
      if (a >= 1e7) return sign + '₹' + trimNum(a / 1e7) + ' Cr';
      if (a >= 1e5) return sign + '₹' + trimNum(a / 1e5) + ' L';
    }
    try {
      return new Intl.NumberFormat(cur === 'INR' ? 'en-IN' : undefined, {
        style: 'currency', currency: cur, maximumFractionDigits: 0,
        notation: compact && cur !== 'INR' ? 'compact' : 'standard',
      }).format(n);
    } catch (e) {
      return cur + ' ' + Math.round(n).toLocaleString();
    }
  };
  PA.pct = (r, digits) => (r == null || !isFinite(r) ? '—' : (r * 100).toFixed(digits || 0) + '%');
  PA.fix = (v, digits) => (v == null || !isFinite(v) ? '—' : String(+Number(v).toFixed(digits == null ? 1 : digits)));

  PA.iso = (dt) => dt.getFullYear() + '-' + pad(dt.getMonth() + 1) + '-' + pad(dt.getDate());
  PA.today = () => PA.iso(new Date());
  PA.parseDate = function (s) {
    if (!s) return null;
    const p = String(s).split('-').map(Number);
    if (!p[0] || !p[1]) return null;
    const dt = new Date(p[0], p[1] - 1, p[2] || 1);
    return isNaN(dt) ? null : dt;
  };
  PA.addDays = function (s, k) {
    const dt = PA.parseDate(s);
    dt.setDate(dt.getDate() + k);
    return PA.iso(dt);
  };
  PA.daysUntil = function (s) {
    const a = PA.parseDate(s);
    return a ? Math.round((a - PA.parseDate(PA.today())) / 864e5) : null;
  };
  PA.fmtDate = function (s, opts) {
    const dt = PA.parseDate(s);
    return dt ? dt.toLocaleDateString('en-GB', Object.assign({ day: 'numeric', month: 'short', year: 'numeric' }, opts)) : '';
  };
  PA.fmtMonth = function (mk, long) {
    const dt = PA.parseDate(mk + '-01');
    return dt ? dt.toLocaleDateString('en-GB', { month: long ? 'long' : 'short', year: 'numeric' }) : mk;
  };
  PA.shiftMonth = function (mk, k) {
    const p = mk.split('-').map(Number);
    const dt = new Date(p[0], p[1] - 1 + k, 1);
    return dt.getFullYear() + '-' + pad(dt.getMonth() + 1);
  };
  PA.relDays = (k) =>
    k === 0 ? 'today' : k === 1 ? 'tomorrow' : k === -1 ? 'yesterday' : k > 0 ? 'in ' + k + ' days' : -k + ' days ago';
  PA.fmtMonths = function (m) {
    if (m == null) return '—';
    const y = Math.floor(m / 12), r = m % 12;
    return y ? y + 'y' + (r ? ' ' + r + 'm' : '') : r + 'm';
  };
  PA.uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  PA.optLabel = function (list, v) {
    const f = list.find((o) => o[0] === v);
    return f ? f[1] : v || '';
  };
  PA.safeUrl = function (u) {
    u = String(u || '').trim();
    return /^https?:\/\//i.test(u) ? u : 'https://' + u.replace(/^[a-z][a-z0-9+.-]*:/i, '');
  };

  // The data store (PA.store, PA.update, PA.withDefaults) is in store.js.

  // ---------- tooltip ----------
  PA.tip = {
    el: null,
    show(x, y, content) {
      const el = this.el || (this.el = document.getElementById('tooltip'));
      el.replaceChildren(content);
      el.hidden = false;
      const r = el.getBoundingClientRect();
      let left = x + 14, top = y + 14;
      if (left + r.width > innerWidth - 8) left = x - r.width - 14;
      if (top + r.height > innerHeight - 8) top = y - r.height - 14;
      el.style.left = Math.max(8, left) + 'px';
      el.style.top = Math.max(8, top) + 'px';
    },
    hide() { if (this.el) this.el.hidden = true; },
  };

  // ---------- small UI pieces ----------
  const CHIP_ICON = { good: '✓', warning: '!', critical: '!', info: 'i' };
  PA.chip = (status, text) =>
    h('span', { class: 'chip ' + status }, h('span', { class: 'chip-ico', 'aria-hidden': 'true', text: CHIP_ICON[status] || '•' }), text);

  PA.meter = function (ratio, o) {
    const r = Math.max(0, Math.min(1, Number(ratio) || 0));
    return h('div', {
      class: 'meter' + (o && o.status ? ' ' + o.status : ''), role: 'meter',
      'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(r * 100),
      'aria-label': (o && o.label) || 'Progress',
    }, h('div', { class: 'meter-fill', style: { width: r * 100 + '%' } }));
  };

  PA.stat = (o) =>
    h('section', { class: 'card stat' },
      h('div', { class: 'label', text: o.label }),
      h('div', { class: 'value' }, o.value, o.unit ? h('span', { class: 'unit', text: o.unit }) : null),
      o.meter != null ? PA.meter(o.meter, o.meterOpts) : null,
      o.sub ? h('div', { class: 'sub' }, o.sub) : null);

  PA.card = (title, ...kids) => h('section', { class: 'card' }, title ? h('h2', { text: title }) : null, kids);
  PA.cardWith = (title, action, ...kids) =>
    h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', { text: title }), action), kids);

  PA.pageHead = (title, sub, ...actions) =>
    h('header', { class: 'page-head' },
      h('div', null, h('h1', { text: title }), sub ? h('p', { class: 'muted', text: sub }) : null),
      actions.length ? h('div', { class: 'head-actions' }, actions) : null);

  PA.note = (text) => h('p', { class: 'note', text });
  PA.link = (page, text) => h('a', { class: 'link', href: '#/' + page, text });
  PA.go = (page) => { location.hash = '#/' + page; };

  PA.tabs = function (key, tabs, defaultId) {
    const want = PA.ui.tabs[key] || defaultId;
    const active = tabs.find((t) => t.id === want) || tabs[0];
    return h('div', null,
      h('div', { class: 'tabs', role: 'tablist' }, tabs.map((t) =>
        h('button', {
          type: 'button', role: 'tab', class: 'tab' + (t === active ? ' active' : ''),
          'aria-selected': t === active ? 'true' : 'false', 'data-fid': 'tab:' + key + ':' + t.id,
          onclick: () => { PA.ui.tabs[key] = t.id; PA.render(); },
        }, t.label))),
      h('div', { class: 'tab-panel', role: 'tabpanel' }, active.render()));
  };

  // ---------- modal form ----------
  const NUMERIC = ['number', 'money', 'percent'];
  const optVal = (op) => (Array.isArray(op) ? op[0] : op);
  const optText = (op) => (Array.isArray(op) ? op[1] : op);

  PA.openForm = function (o) {
    if (PA.readOnly && !o.allowReadOnly) {
      if (PA.toast) PA.toast('This device can only view. Changes are made on an owner device.');
      return;
    }
    const vals = o.values || {};
    const inputs = {};
    const fileState = {};
    const grid = h('div', { class: 'form-grid' });

    for (const f of o.fields) {
      const id = 'f-' + f.key;
      const v = vals[f.key];
      let input;
      if (f.type === 'select') {
        input = h('select', { id, value: v == null || v === '' ? optVal(f.options[0]) : v },
          f.options.map((op) => h('option', { value: optVal(op) }, optText(op))));
      } else if (f.type === 'textarea') {
        input = h('textarea', { id, rows: f.rows || 3, placeholder: f.placeholder, value: v == null ? '' : v });
      } else if (f.type === 'checkbox') {
        input = h('input', { id, type: 'checkbox', checked: !!v });
      } else if (f.type === 'files') {
        fileState[f.key] = { ids: Array.isArray(v) ? v.slice() : [], added: [], removed: [] };
        input = PA.files.field(f, fileState[f.key], () => collect());
      } else {
        const numeric = NUMERIC.includes(f.type);
        input = h('input', {
          id, type: numeric ? 'number' : f.type || 'text',
          step: numeric ? f.step || 'any' : null, min: f.min, max: f.max,
          inputmode: numeric ? 'decimal' : null, placeholder: f.placeholder,
          required: f.required, value: v == null ? '' : v, autocomplete: f.autocomplete || null,
          spellcheck: f.type === 'password' ? 'false' : null,
        });
      }
      inputs[f.key] = input;
      if (f.type === 'checkbox') {
        grid.append(h('label', { class: 'field check', for: id }, input, h('span', null, f.label,
          f.hint ? h('span', { class: 'field-hint', text: ' — ' + f.hint }) : null)));
      } else {
        const wide = f.full || f.type === 'textarea' || f.type === 'files';
        grid.append(h(f.type === 'files' ? 'div' : 'label', { class: 'field' + (wide ? ' full' : ''), for: f.type === 'files' ? null : id },
          h('span', { class: 'field-label', text: f.label }), input,
          f.hint ? h('span', { class: 'field-hint', text: f.hint }) : null));
      }
    }

    function collect() {
      const out = {};
      for (const f of o.fields) {
        const el = inputs[f.key];
        if (f.type === 'checkbox') out[f.key] = el.checked;
        else if (f.type === 'files') out[f.key] = fileState[f.key].ids.slice();
        else if (NUMERIC.includes(f.type)) out[f.key] = el.value === '' ? null : Number(el.value);
        else out[f.key] = el.value.trim();
      }
      return out;
    }

    let armed = false;
    const del = o.onDelete
      ? h('button', {
          type: 'button', class: 'btn',
          onclick: (e) => {
            if (!armed) { armed = true; e.target.textContent = 'Click again to delete'; e.target.classList.add('danger'); return; }
            submitted = true;
            finish();
            o.onDelete();
            cleanupFiles(true);
          },
        }, 'Delete')
      : null;

    const errorLine = h('p', { class: 'form-error', role: 'alert' });
    const dlg = h('dialog', { class: 'modal' },
      h('form', {
        novalidate: null,
        onsubmit: async (e) => {
          e.preventDefault();
          const vals = collect();
          if (o.validate) {
            errorLine.textContent = o.validateBusy || '';
            const problem = await o.validate(vals); // may be async, e.g. checking a passphrase
            errorLine.textContent = problem || '';
            if (problem) return;
          }
          submitted = true;
          finish();
          o.onSubmit(vals);
          cleanupFiles(false);
        },
      },
        h('h2', { text: o.title }),
        o.note ? h('p', { class: 'note', text: o.note }) : null,
        grid,
        errorLine,
        h('div', { class: 'form-foot' }, del, h('span', { class: 'spacer' }),
          h('button', { type: 'button', class: 'btn', onclick: () => finish() }, 'Cancel'),
          h('button', { type: 'submit', class: 'btn primary' }, o.submitLabel || 'Save'))));
    // Files added in a cancelled form, or taken off a saved record, are removed if nothing else uses them.
    let submitted = false, cleaned = false;
    function cleanupFiles(all) {
      if (cleaned) return;
      cleaned = true;
      const ids = [];
      for (const k in fileState) {
        const st = fileState[k];
        ids.push(...(all ? st.ids.concat(st.removed) : submitted ? st.removed : st.added));
      }
      if (ids.length) PA.files.cleanup(ids);
    }
    function finish() { if (dlg.open) dlg.close(); dlg.remove(); }
    dlg.addEventListener('close', () => { dlg.remove(); if (!submitted) cleanupFiles(false); });
    document.body.append(dlg);
    dlg.showModal();
  };

  // ---------- editable table ----------
  PA.crud = function (o) {
    const rows = o.rows;
    let view = o.filter ? rows.filter(o.filter) : rows.slice();
    if (o.sort) view.sort(o.sort);
    const total = view.length;
    const showAll = PA.ui['all:' + o.id];
    if (o.limit && total > o.limit && !showAll) view = view.slice(0, o.limit);

    function edit(row) {
      const defaults = typeof o.defaults === 'function' ? o.defaults() : o.defaults;
      PA.openForm({
        title: (row ? 'Edit ' : 'Add ') + o.noun,
        note: o.formNote,
        fields: o.fields,
        values: row || defaults || {},
        validate: o.validate,
        onSubmit: (vals) => PA.update(() => {
          if (row) Object.assign(row, vals);
          else rows.push(Object.assign({ id: PA.uid() }, vals));
        }),
        onDelete: row ? () => PA.update(() => { const i = rows.indexOf(row); if (i >= 0) rows.splice(i, 1); }) : null,
      });
    }

    const ro = !!PA.readOnly; // viewer device: no add, edit or delete
    const addBtn = ro ? null : h('button', { class: 'btn', type: 'button', onclick: () => edit(null) }, '+ Add ' + o.noun);
    if (!total) {
      return h('div', { class: 'empty' }, h('p', { text: o.empty || 'Nothing here yet.' }), h('div', { class: 'row' }, addBtn, o.extra));
    }

    const table = h('table', { class: 'stack' },
      h('thead', null, h('tr', null,
        o.columns.map((c) => h('th', { class: c.num ? 'num' : null, text: c.label })),
        h('th', { class: 'act' }, h('span', { class: 'sr-only', text: 'Actions' })))),
      h('tbody', null,
        view.map((row) => h('tr', {
          class: (ro ? '' : 'clickable') + (o.rowClass ? ' ' + (o.rowClass(row) || '') : ''),
          onclick: ro ? null : (e) => { if (!e.target.closest('button, a, input, label')) edit(row); },
        },
          o.columns.map((c) => {
            const val = c.get ? c.get(row) : row[c.key];
            const blank = val == null || val === '';
            return h('td', { class: c.num ? 'num' : null, 'data-label': c.label || '' }, blank ? (c.label ? h('span', { class: 'muted', text: '—' }) : null) : val);
          }),
          h('td', { class: 'act' }, ro ? null : h('button', { class: 'btn-link', type: 'button', onclick: () => edit(row) }, 'Edit')))),
        o.totalRow ? o.totalRow() : null));

    return h('div', { class: 'crud' },
      h('div', { class: 'table-wrap' }, table),
      h('div', { class: 'crud-foot' }, addBtn, o.extra,
        o.limit && total > o.limit
          ? h('button', { class: 'btn-link', type: 'button', onclick: () => { PA.ui['all:' + o.id] = !showAll; PA.render(); } },
              showAll ? 'Show fewer' : 'Show all ' + total)
          : null));
  };

  // ---------- checklist ----------
  // items: [{id, text, hint}], state: {id: dateDone}, custom: [{id, text}] with onAdd / onRemove.
  PA.checklist = function (o) {
    const all = o.items.concat((o.custom || []).map((c) => ({ id: c.id, text: c.text, custom: c })));
    const list = h('ul', { class: 'checklist' }, all.map((it) =>
      h('li', { class: o.state[it.id] ? 'done' : null },
        h('label', null,
          h('input', {
            type: 'checkbox', checked: !!o.state[it.id], 'data-fid': o.id + ':' + it.id, disabled: !!PA.readOnly,
            onchange: (e) => PA.update(() => { if (e.target.checked) o.state[it.id] = PA.today(); else delete o.state[it.id]; }),
          }),
          h('span', { class: 'check-text' }, it.text, it.hint ? h('span', { class: 'check-hint', text: it.hint }) : null)),
        it.custom && o.onRemove && !PA.readOnly
          ? h('button', { class: 'btn-x', type: 'button', title: 'Remove', 'aria-label': 'Remove ' + it.text,
              onclick: () => PA.update(() => { delete o.state[it.id]; o.onRemove(it.custom); }) }, '×')
          : null)));
    if (!o.onAdd || PA.readOnly) return list;
    const input = h('input', { type: 'text', placeholder: o.addPlaceholder || 'Add your own item', 'aria-label': 'New item', 'data-fid': o.id + ':add' });
    return h('div', null, list,
      h('form', { class: 'inline-form', style: { marginTop: '10px' },
        onsubmit: (e) => { e.preventDefault(); const t = input.value.trim(); if (t) PA.update(() => o.onAdd(t)); } },
        input, h('button', { class: 'btn', type: 'submit' }, 'Add')));
  };
  PA.checkProgress = function (items, state, custom) {
    const ids = items.map((i) => i.id).concat((custom || []).map((c) => c.id));
    return { done: ids.filter((id) => state[id]).length, total: ids.length };
  };
})();
