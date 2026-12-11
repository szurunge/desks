// Tax papers by financial year (A7.8): a record-keeping checklist of the proofs and forms
// collected for the employer and the return, with the files attached and the employer's
// deadline as a date. It says nothing about regimes or deductions.
(function () {
  'use strict';
  const PA = window.PA;
  const h = PA.h, C = PA.calc;

  function editItem(fy, item) {
    PA.openForm({
      title: item.text,
      fields: [
        { key: 'done', label: 'Collected on', type: 'date', hint: 'Leave blank until you have it' },
        { key: 'note', label: 'Note', full: true, placeholder: 'e.g. Where the original is, or what is still missing' },
        { key: 'files', label: 'Files (photos or PDFs)', type: 'files', kind: 'paper' },
      ],
      values: item,
      onSubmit: (v) => save(fy, item, v),
      onDelete: item.custom ? () => PA.update((d) => { d.taxItems = d.taxItems.filter((x) => x.id !== item.id); }) : null,
    });
  }

  // Standard items are stored only once something is changed; the id is fixed per year.
  function save(fy, item, patch) {
    PA.update((d) => {
      const at = d.taxItems.findIndex((x) => x.id === item.id);
      if (at >= 0) Object.assign(d.taxItems[at], patch);
      else d.taxItems.push(Object.assign({ id: item.id, fy, key: item.key, files: [], note: '', done: '' }, patch, item.custom ? { custom: true, text: item.text } : {}));
    });
  }

  function addOwn(fy) {
    PA.openForm({
      title: 'Add a paper to ' + fy,
      fields: [{ key: 'text', label: 'What', required: true, full: true, placeholder: 'e.g. Receipt for the courses fee' }],
      values: {},
      onSubmit: (v) => PA.update((d) => d.taxItems.push({ id: 'tx-' + fy + '-x-' + PA.uid(), fy, custom: true, text: v.text, done: '', files: [], note: '' })),
    });
  }

  function editYear(fy, year) {
    PA.openForm({
      title: 'Financial year ' + fy,
      fields: [
        { key: 'deadline', label: 'Employer’s deadline for proofs', type: 'date', hint: 'Your employer or HR announces it, often in the winter' },
        { key: 'notes', label: 'Notes', type: 'textarea' },
      ],
      values: year,
      onSubmit: (v) => PA.update((d) => {
        const at = d.taxYears.findIndex((y) => y.fy === fy);
        if (at >= 0) Object.assign(d.taxYears[at], v);
        else d.taxYears.push({ id: 'fy-' + fy, fy, deadline: v.deadline, notes: v.notes });
      }),
    });
  }

  PA.taxTab = function (d) {
    const thisFy = C.fyOf(PA.today());
    const fy = PA.ui.taxFy || thisFy;
    const set = (v) => { PA.ui.taxFy = v; PA.render(); };
    const years = [C.fyShift(thisFy, 1), thisFy, C.fyShift(thisFy, -1), C.fyShift(thisFy, -2), C.fyShift(thisFy, -3)];
    (d.taxYears || []).concat(d.taxItems || []).forEach((x) => { if (x.fy && !years.includes(x.fy)) years.push(x.fy); });
    years.sort().reverse();
    const year = C.taxYear(d, fy);
    const list = C.taxList(d, fy);
    const pr = C.taxProgress(d, fy);
    const k = year.deadline ? PA.daysUntil(year.deadline) : null;
    const ro = !!PA.readOnly;

    const head = h('div', { class: 'card-head' },
      h('h2', null, 'Financial year ', h('select', { 'aria-label': 'Financial year', 'data-fid': 'tax-fy', value: fy, onchange: (e) => set(e.target.value) },
        years.map((y) => h('option', { value: y }, y + (y === thisFy ? ' (this year)' : '')))))
      , h('span', { class: 'muted', text: pr.done + ' of ' + pr.total + ' collected · ' + pr.files + ' files' }));

    const rows = list.map((it) => h('li', { class: it.done ? 'done' : null },
      h('label', null,
        h('input', { type: 'checkbox', checked: !!it.done, disabled: ro, 'data-fid': 'tax:' + it.id,
          onchange: (e) => save(fy, it, { done: e.target.checked ? PA.today() : '' }) }),
        h('span', { class: 'check-text' }, it.text,
          it.done ? h('span', { class: 'check-hint', text: 'Collected ' + PA.fmtDate(it.done) + (it.note ? ' · ' + it.note : '') }) : it.note ? h('span', { class: 'check-hint', text: it.note }) : null)),
      PA.files.chips(it.files),
      ro ? null : h('button', { class: 'btn-link', type: 'button', onclick: () => editItem(fy, it) }, 'Files and note')));

    return [PA.card(null, head,
      h('div', { class: 'row' },
        h('span', { text: year.deadline ? 'Employer’s deadline: ' + PA.fmtDate(year.deadline) : 'Employer’s deadline not set' }),
        year.deadline ? (k < 0 ? PA.chip('critical', 'Passed ' + -k + 'd ago') : k <= 14 ? PA.chip('warning', PA.relDays(k)) : h('span', { class: 'muted small', text: PA.relDays(k) })) : null,
        ro ? null : h('button', { class: 'btn small', type: 'button', onclick: () => editYear(fy, year) }, year.deadline ? 'Change' : 'Set deadline'),
        year.deadline && year.deadline >= PA.today() ? PA.calButton(['tax'], 'Add deadline to calendar', 'tax-deadline.ics') : null),
      year.notes ? h('p', { class: 'pre muted', text: year.notes }) : null,
      h('ul', { class: 'checklist' }, rows),
      ro ? null : h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onclick: () => addOwn(fy) }, '+ Add a paper')),
      PA.note('A list of what to collect and keep, nothing more. It does not say which tax regime or deductions suit you: for that, ask your employer’s payroll team or a chartered accountant. Do not type PAN, account or card numbers here; attach the papers instead.'))];
  };
})();
