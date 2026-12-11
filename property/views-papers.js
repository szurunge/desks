// Pages: Documents, People & links, Tasks / log / notes.
(function () {
  'use strict';
  const PA = window.PA;
  const h = PA.h, C = PA.pcalc, U = PA.pui, O = PA.opts, V = PA.views;
  const M = U.M;
  const has = (s, q) => String(s == null ? '' : s).toLowerCase().includes(q);

  // A small filter box; the text lives in PA.ui so it survives re-renders.
  U.filterBox = function (key, placeholder) {
    return h('input', {
      type: 'search', class: 'filter', placeholder, 'aria-label': placeholder, 'data-fid': 'filter:' + key, value: PA.ui['q:' + key] || '',
      oninput: (e) => { PA.ui['q:' + key] = e.target.value; PA.render(); },
    });
  };
  const query = (key) => String(PA.ui['q:' + key] || '').trim().toLowerCase();

  const starterButton = (d, key, label) => (d.meta.starter[key] || PA.readOnly ? null
    : h('button', { 'data-edit': '', class: 'btn', type: 'button', onclick: () => U.addStarter(key) }, label));

  // ---------- Documents ----------
  // A document may point at the payment or demand it belongs to.
  function linkOptions(d) {
    return [['', 'Nothing']]
      .concat(d.payments.slice().sort((a, b) => (a.date < b.date ? 1 : -1)).map((p) => ['p:' + p.id, 'Payment ' + PA.fmtDate(p.date) + ' · ' + M(p.amount)]))
      .concat(d.demands.map((dm) => ['d:' + dm.id, 'Demand: ' + dm.name]));
  }
  function linkName(d, l) {
    if (!l || !l.id) return null;
    if (l.type === 'payment') { const p = d.payments.find((x) => x.id === l.id); return p ? 'Payment ' + PA.fmtDate(p.date) : null; }
    const dm = d.demands.find((x) => x.id === l.id);
    return dm ? dm.name : null;
  }
  function linkCell(d, x) {
    const name = linkName(d, x.link);
    if (!name) return null;
    return h('button', {
      class: 'btn-link', type: 'button',
      onclick: () => (x.link.type === 'payment' ? U.openPaymentPage(x.link.id) : U.openDemandPage(x.link.id)),
    }, name);
  }
  const DOC_STATUS = { have: 'good', copy: 'good', pending: 'warning', na: 'neutral' };

  V.documents = function () {
    const d = U.d();
    const q = query('docs');
    const prog = C.docProgress(d);
    const fields = [
      { key: 'name', label: 'Document', required: true, full: true },
      { key: 'category', label: 'Group', type: 'select', options: O.docCat },
      { key: 'status', label: 'Status', type: 'select', options: O.docStatus },
      { key: 'originalWith', label: 'Original kept with / where', placeholder: 'e.g. home file, bank (loan)' },
      { key: 'date', label: 'Date on the document', type: 'date' },
      { key: 'expiry', label: 'Valid until', type: 'date', hint: 'Shown on the calendar and in alerts' },
      { key: 'linkTo', label: 'Belongs to', type: 'select', options: linkOptions(d) },
      { key: 'files', label: 'Files (photo or PDF)', type: 'files', kind: 'paper' },
      { key: 'notes', label: 'Notes', type: 'textarea' },
    ];
    return h('div', { class: 'page' },
      PA.pageHead('Documents', 'Every paper for this home, with its file. An index, not legal advice: a lawyer checks the title.'),
      prog.length ? PA.card('In hand', h('div', { class: 'doc-progress' }, prog.map((p) => h('div', { class: 'doc-progress-row' },
        h('span', { class: 'doc-progress-label', text: PA.optLabel(O.docCat, p.category) }),
        PA.meter(p.ratio, { label: PA.optLabel(O.docCat, p.category) + ': ' + p.have + ' of ' + p.total + ' in hand' }),
        h('span', { class: 'num small', text: p.have + ' of ' + p.total + (p.files ? ' · ' + p.files + (p.files === 1 ? ' file' : ' files') : '') }))))) : null,
      PA.cardWith('All documents', d.docs.length ? U.filterBox('docs', 'Filter documents') : null,
        docTable(d, fields, q)),
      PA.note('Files stay on this device and in your encrypted backup. Receipts, demand letters, TDS proofs and statements attached on other pages stay with those records.'));
  };
  const linkValue = (l) => (l && l.id ? (l.type === 'payment' ? 'p:' : 'd:') + l.id : '');
  const linkFrom = (v) => (v ? { type: v[0] === 'p' ? 'payment' : 'demand', id: v.slice(2) } : null);
  function editDoc(d, fields, x) {
    PA.openForm({
      title: x ? 'Edit document' : 'Add document',
      note: 'Never type full ID, PAN or account numbers here; a photo in the file is enough.',
      fields,
      values: x ? Object.assign({}, x, { linkTo: linkValue(x.link) }) : { category: 'booking', status: 'pending', files: [] },
      onSubmit: (v) => PA.update((dd) => {
        v.link = linkFrom(v.linkTo);
        delete v.linkTo;
        if (x) Object.assign(x, v); else dd.docs.push(Object.assign({ id: PA.uid() }, v));
      }),
      onDelete: x ? () => PA.update((dd) => { dd.docs = dd.docs.filter((y) => y !== x); }) : null,
    });
  }
  function docTable(d, fields, q) {
    const add = PA.readOnly ? null : h('button', { 'data-edit': '', class: 'btn', type: 'button', onclick: () => editDoc(d, fields, null) }, '+ Add document');
    if (!d.docs.length) {
      return h('div', { class: 'empty' }, h('p', { text: 'No documents yet. Start from the checklist of usual papers, or add your own.' }),
        h('div', { class: 'row' }, add, starterButton(d, 'docs', 'Add the usual documents')));
    }
    const rank = (c) => { const i = O.docCat.findIndex((x) => x[0] === c); return i < 0 ? 99 : i; };
    const rows = d.docs.filter((x) => !q || has(x.name, q) || has(x.notes, q) || has(x.originalWith, q) || has(PA.optLabel(O.docCat, x.category), q))
      .sort((a, b) => (rank(a.category) - rank(b.category)) || String(a.name).localeCompare(String(b.name)));
    const cols = ['Document', 'Group', 'Status', 'Belongs to', 'Valid until', 'Files'];
    return h('div', { class: 'crud' },
      rows.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'stack' },
        h('thead', null, h('tr', null, cols.map((c) => h('th', { text: c })), h('th', { class: 'act' }, h('span', { class: 'sr-only', text: 'Actions' })))),
        h('tbody', null, rows.map((x) => h('tr', {
          class: (PA.readOnly ? '' : 'clickable') + (x.status === 'na' ? ' muted-row' : ''),
          onclick: PA.readOnly ? null : (e) => { if (!e.target.closest('button, a, input, label')) editDoc(d, fields, x); },
        },
          h('td', { 'data-label': 'Document' }, h('strong', { text: x.name }), x.notes ? h('span', { class: 'muted small block', text: x.notes }) : null),
          h('td', { 'data-label': 'Group', text: PA.optLabel(O.docCat, x.category) }),
          h('td', { 'data-label': 'Status' }, PA.chip(DOC_STATUS[x.status] || 'neutral', PA.optLabel(O.docStatus, x.status))),
          h('td', { 'data-label': 'Belongs to' }, linkCell(d, x) || h('span', { class: 'muted', text: '—' })),
          h('td', { 'data-label': 'Valid until', text: x.expiry ? PA.fmtDate(x.expiry) : '—' }),
          h('td', { 'data-label': 'Files' }, U.fileCount(x.files) || h('span', { class: 'muted', text: '—' })),
          h('td', { class: 'act' }, PA.readOnly ? null : h('button', { class: 'btn-link', type: 'button', onclick: () => editDoc(d, fields, x) }, 'Edit')))))))
        : h('p', { class: 'muted', text: 'No document matches the filter.' }),
      h('div', { class: 'crud-foot' }, add, starterButton(d, 'docs', 'Add the usual documents')));
  }

  // ---------- People & links ----------
  V.people = function () {
    const d = U.d();
    const q = query('links');
    const groups = O.linkGroup.filter((g) => d.links.some((l) => (l.group || 'other') === g[0]));
    const shown = (l) => !q || has(l.title, q) || has(l.note, q) || has(l.url, q);
    const pinned = d.links.filter((l) => l.pinned);
    return h('div', { class: 'page' },
      PA.pageHead('People & links', 'Who to call, and the portals used for this home.'),
      pinned.length ? h('div', { class: 'quick-actions' }, pinned.map((l) => U.linkButton(l, 'btn primary'))) : null,
      PA.cardWith('Portal links', h('div', { class: 'row' }, d.links.length ? U.filterBox('links', 'Filter links') : null),
        d.links.length ? h('div', null, groups.map((g) => {
          const list = d.links.filter((l) => (l.group || 'other') === g[0] && shown(l));
          return list.length ? h('div', { class: 'link-group' },
            h('h4', { text: g[1] }),
            h('ul', { class: 'list' }, list.map((l) => h('li', { class: 'list-row' },
              h('span', { class: 'list-main grow' },
                h('a', { href: PA.safeUrl(l.url), target: '_blank', rel: 'noopener noreferrer', text: l.title }),
                h('span', { class: 'muted small', text: (l.note ? l.note + ' · ' : '') + PA.safeUrl(l.url).replace(/^https?:\/\//, '').replace(/\/$/, '') })),
              l.checkedOn ? h('span', { class: 'muted small', title: 'You opened it and it worked', text: 'Checked ' + PA.fmtDate(l.checkedOn) })
                : PA.readOnly ? null : h('button', { 'data-edit': '', class: 'btn small', type: 'button', title: 'Open the link first, then mark it as working', onclick: () => PA.update(() => { l.checkedOn = PA.today(); }) }, 'Works'),
              PA.readOnly ? null : h('button', { class: 'btn-link', type: 'button', onclick: () => editLink(l) }, 'Edit'))))) : null;
        })) : h('p', { class: 'muted', text: 'No links yet.' }),
        h('div', { class: 'row' },
          PA.readOnly ? null : h('button', { 'data-edit': '', class: 'btn', type: 'button', onclick: () => editLink(null) }, '+ Add link'),
          starterButton(d, 'links', 'Add the Maharashtra portal links')),
        PA.note('Links checked on 11 Dec 2026. Government sites move pages: if one breaks, search the site’s home page and update the link here.')),
      PA.card('People',
        PA.crud({
          id: 'people', noun: 'person', rows: d.people,
          empty: 'Builder’s CRM contact, loan officer, CA, lawyer, society secretary.',
          sort: (a, b) => String(a.role || '').localeCompare(String(b.role || '')),
          fields: [
            { key: 'name', label: 'Name', required: true },
            { key: 'role', label: 'Role', placeholder: 'e.g. Builder CRM, Loan officer, CA' },
            { key: 'phone', label: 'Phone', type: 'text', inputmode: 'tel' },
            { key: 'email', label: 'Email', type: 'text', inputmode: 'email' },
            { key: 'notes', label: 'Notes', type: 'textarea' },
          ],
          columns: [
            { label: 'Name', key: 'name' },
            { label: 'Role', key: 'role' },
            { label: 'Phone', get: (p) => (p.phone ? h('a', { href: 'tel:' + String(p.phone).replace(/[^\d+]/g, ''), text: p.phone }) : null) },
            { label: 'Email', get: (p) => (p.email ? h('a', { href: 'mailto:' + p.email, text: p.email }) : null) },
          ],
        })));
  };
  function editLink(l) {
    PA.openForm({
      title: l ? 'Edit link' : 'Add link',
      fields: [
        { key: 'title', label: 'Name', required: true },
        { key: 'url', label: 'Address', type: 'url', required: true },
        { key: 'group', label: 'Group', type: 'select', options: O.linkGroup },
        { key: 'note', label: 'How to use it', full: true },
        { key: 'pinned', label: 'Show as a button on Overview', type: 'checkbox' },
      ],
      values: l || { group: 'other' },
      onSubmit: (v) => PA.update((dd) => {
        if (l) { if (v.url !== l.url) v.checkedOn = ''; Object.assign(l, v); } else dd.links.push(Object.assign({ id: PA.uid(), checkedOn: '' }, v));
      }),
      onDelete: l ? () => PA.update((dd) => { dd.links = dd.links.filter((x) => x !== l); }) : null,
    });
  }

  // ---------- Tasks, log & notes ----------
  V.tasks = function () {
    const d = U.d();
    return h('div', { class: 'page' },
      PA.pageHead('Tasks, log & notes', 'Next actions, what was said with the builder and the bank, and notes.',
        h('button', { class: 'btn', type: 'button', title: 'Demands, TDS dates, tasks, sanction expiry and possession, as a calendar file', onclick: () => PA.ics(C.dates(d), 'property-dates.ics') }, 'Add dates to calendar')),
      PA.tabs('tasks', [
        { id: 'tasks', label: 'Tasks', render: () => tasksTab(d) },
        { id: 'log', label: 'Log', render: () => logTab(d) },
        { id: 'notes', label: 'Notes', render: () => notesTab(d) },
      ], 'tasks'));
  };

  function tasksTab(d) {
    const open = d.tasks.filter((t) => !t.done).sort((a, b) => (String(a.due || '9999') < String(b.due || '9999') ? -1 : 1));
    const done = d.tasks.filter((t) => t.done).sort((a, b) => (String(a.doneOn) < String(b.doneOn) ? 1 : -1));
    const row = (t) => {
      const k = t.due ? C.daysBetween(PA.today(), t.due) : null;
      return h('li', { class: 'task' + (t.done ? ' done' : '') },
        h('input', {
          type: 'checkbox', checked: !!t.done, disabled: !!PA.readOnly, 'aria-label': 'Done: ' + t.title, 'data-fid': 'ptask:' + t.id,
          onchange: (e) => PA.update(() => { t.done = e.target.checked; t.doneOn = t.done ? PA.today() : ''; }),
        }),
        h('span', { class: 'list-main' },
          PA.readOnly ? h('strong', { text: t.title }) : h('button', { class: 'list-title', type: 'button', onclick: () => editTask(t) }, t.title),
          t.notes ? h('span', { class: 'muted small', text: t.notes }) : null),
        t.done ? h('span', { class: 'muted small', text: t.doneOn ? 'Done ' + PA.fmtDate(t.doneOn) : 'Done' })
          : k == null ? null : k < 0 ? PA.chip('critical', 'Overdue ' + -k + 'd') : k <= 7 ? PA.chip('warning', PA.relDays(k)) : h('span', { class: 'muted small', text: PA.fmtDate(t.due) }));
    };
    return h('div', null,
      PA.card('To do',
        open.length ? h('ul', { class: 'list tasks' }, open.map(row)) : h('p', { class: 'muted', text: 'Nothing open.' }),
        h('div', { class: 'row' },
          PA.readOnly ? null : h('button', { 'data-edit': '', class: 'btn', type: 'button', onclick: () => editTask(null) }, '+ Add task'),
          starterButton(d, 'tasks', 'Add the starter tasks'))),
      done.length ? PA.card('Done', h('ul', { class: 'list tasks' }, done.slice(0, 20).map(row))) : null);
  }
  function editTask(t) {
    PA.openForm({
      title: t ? 'Edit task' : 'Add task',
      fields: [
        { key: 'title', label: 'Task', required: true, full: true },
        { key: 'due', label: 'Due date', type: 'date' },
        { key: 'notes', label: 'Notes', type: 'textarea' },
      ],
      values: t || {},
      onSubmit: (v) => PA.update((dd) => { if (t) Object.assign(t, v); else dd.tasks.push(Object.assign({ id: PA.uid(), done: false, doneOn: '' }, v)); }),
      onDelete: t ? () => PA.update((dd) => { dd.tasks = dd.tasks.filter((x) => x !== t); }) : null,
    });
  }

  function logTab(d) {
    const q = query('log');
    return PA.cardWith('Talks and letters', d.log.length ? U.filterBox('log', 'Filter the log') : null,
      PA.note('Write down every promise with its date: possession date, a waived charge, a fixed defect. It helps if there is a dispute later.'),
      PA.crud({
        id: 'log', noun: 'entry', rows: d.log, limit: 30,
        filter: q ? (x) => has(x.with, q) || has(x.summary, q) : null,
        sort: (a, b) => (a.date < b.date ? 1 : -1),
        defaults: () => ({ date: PA.today(), channel: 'call', files: [] }),
        empty: 'Nothing logged yet.',
        fields: [
          { key: 'date', label: 'Date', type: 'date', required: true },
          { key: 'with', label: 'With', placeholder: 'e.g. Builder CRM, bank' },
          { key: 'channel', label: 'How', type: 'select', options: O.channel },
          { key: 'summary', label: 'What was said or agreed', type: 'textarea', required: true },
          { key: 'files', label: 'Letter, email or screenshot', type: 'files', kind: 'paper' },
        ],
        columns: [
          { label: 'Date', get: (x) => PA.fmtDate(x.date) },
          { label: 'With', get: (x) => [x.with, PA.optLabel(O.channel, x.channel)].filter(Boolean).join(' · ') },
          { label: 'What', get: (x) => h('span', { class: 'pre', text: x.summary }) },
          { label: 'Files', get: (x) => U.fileCount(x.files) },
        ],
      }));
  }

  function notesTab(d) {
    const notes = d.notes.slice().sort((a, b) => (!!b.pinned - !!a.pinned) || (String(a.updated) < String(b.updated) ? 1 : -1));
    const add = PA.readOnly ? null : h('div', { class: 'row' }, h('button', { 'data-edit': '', class: 'btn', type: 'button', onclick: () => editNote(null) }, '+ New note'));
    if (!notes.length) return PA.card('Notes', h('p', { class: 'muted', text: 'Decisions, questions for the builder, what the CA or lawyer said.' }), add);
    return h('div', null, add, h('div', { class: 'grid cols-3' }, notes.map((n) => h('section', { class: 'card note-card' },
      h('div', { class: 'card-head' }, h('h3', null, n.title, n.pinned ? ' ' : null, n.pinned ? h('span', { class: 'tag', text: 'pinned' }) : null),
        PA.readOnly ? null : h('button', { class: 'btn-link', type: 'button', onclick: () => editNote(n) }, 'Edit')),
      h('div', { class: 'note-body', text: n.body || '' }),
      h('span', { class: 'muted small', text: 'Updated ' + PA.fmtDate(n.updated) })))));
  }
  function editNote(n) {
    PA.openForm({
      title: n ? 'Edit note' : 'New note',
      fields: [
        { key: 'title', label: 'Title', required: true, full: true },
        { key: 'body', label: 'Note', type: 'textarea', rows: 10 },
        { key: 'pinned', label: 'Pin to the top', type: 'checkbox' },
      ],
      values: n || {},
      onSubmit: (v) => PA.update((dd) => { v.updated = PA.today(); if (n) Object.assign(n, v); else dd.notes.push(Object.assign({ id: PA.uid() }, v)); }),
      onDelete: n ? () => PA.update((dd) => { dd.notes = dd.notes.filter((x) => x !== n); }) : null,
    });
  }
})();
