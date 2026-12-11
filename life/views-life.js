// Pages: Baby & pregnancy, Health & diet, Planner, Documents / links / notes, Career & credit.
(function () {
  'use strict';
  const PA = window.PA;
  const h = PA.h, C = PA.calc, O = PA.opts, V = PA.views;
  const num = C.num, sum = C.sum;
  const dash = '—';

  // Text box bound straight to a data field. Saves on change without redrawing the page.
  function bound(obj, key, attrs, tag) {
    return h(tag || 'input', Object.assign({ type: tag ? null : 'text', value: obj[key] == null ? '' : obj[key],
      onchange: (e) => PA.update(() => { obj[key] = e.target.value; }, { silent: true }) }, attrs));
  }

  // ---------- shared: habits and tasks ----------
  PA.toggleHabit = (date, id, on) => PA.update((d) => {
    const day = d.habitLog[date] || (d.habitLog[date] = {});
    if (on) day[id] = true; else delete day[id];
    if (!Object.keys(day).length) delete d.habitLog[date];
  });

  PA.openTasks = (d) => d.tasks.filter((t) => !t.done).sort((a, b) => String(a.due || '9999') < String(b.due || '9999') ? -1 : 1);

  function editTask(task) {
    PA.openForm({
      title: task ? 'Edit task' : 'Add task',
      fields: [
        { key: 'title', label: 'Task', required: true, full: true },
        { key: 'due', label: 'Due date', type: 'date' },
        { key: 'area', label: 'Area', type: 'select', options: O.area },
        { key: 'notes', label: 'Notes', type: 'textarea' },
      ],
      values: task || { area: 'other' },
      onSubmit: (v) => PA.update((d) => { if (task) Object.assign(task, v); else d.tasks.push(Object.assign({ id: PA.uid(), done: false }, v)); }),
      onDelete: task ? () => PA.update((d) => { d.tasks = d.tasks.filter((t) => t !== task); }) : null,
    });
  }

  PA.taskRow = function (t, prefix) {
    const k = t.due ? PA.daysUntil(t.due) : null;
    const due = t.done || k == null ? null
      : k < 0 ? PA.chip('critical', 'Overdue ' + -k + 'd')
      : k <= 1 ? PA.chip('warning', PA.relDays(k))
      : h('span', { class: 'muted small', text: PA.fmtDate(t.due, { year: undefined }) });
    return h('div', { class: 'task' + (t.done ? ' done' : '') },
      h('input', { type: 'checkbox', checked: !!t.done, 'aria-label': 'Done: ' + t.title, 'data-fid': prefix + ':' + t.id,
        onchange: (e) => PA.update(() => { t.done = e.target.checked; t.doneAt = e.target.checked ? PA.today() : null; }) }),
      h('span', { class: 'list-main' },
        h('button', { class: 'list-title', type: 'button', onclick: () => editTask(t) }, t.title),
        h('span', { class: 'muted', text: PA.optLabel(O.area, t.area) + (t.done && t.doneAt ? ' · done ' + PA.fmtDate(t.doneAt, { year: undefined }) : '') })),
      due);
  };

  PA.quickTask = function (key) {
    const title = h('input', { type: 'text', placeholder: 'Add a task', 'aria-label': 'New task', 'data-fid': 'qt:' + key });
    const due = h('input', { type: 'date', 'aria-label': 'Due date', style: { flex: '0 1 150px' } });
    return h('form', { class: 'inline-form',
      onsubmit: (e) => {
        e.preventDefault();
        const t = title.value.trim();
        if (!t) { title.focus(); return; }
        title.focus();
        PA.update((d) => d.tasks.push({ id: PA.uid(), title: t, due: due.value, area: 'other', done: false }));
      } }, title, due, h('button', { class: 'btn', type: 'submit' }, 'Add'));
  };

  // ---------- Baby & pregnancy ----------
  function editBaby() {
    const d = PA.store.data;
    PA.openForm({
      title: 'Pregnancy details',
      fields: [
        { key: 'dueDate', label: 'Due date', type: 'date', hint: 'As given by the doctor' },
        { key: 'lmp', label: 'Or: first day of last period', type: 'date', hint: 'Used only when the due date is blank' },
        { key: 'hospital', label: 'Hospital' },
        { key: 'doctor', label: 'Doctor' },
        { key: 'emergency', label: 'Emergency contacts', type: 'textarea', hint: 'Doctor, hospital desk, ambulance, family' },
        { key: 'birthDate', label: 'Baby’s date of birth', type: 'date', hint: 'Fill this in after the baby arrives', full: true },
      ],
      values: d.baby,
      onSubmit: (v) => PA.update((dd) => Object.assign(dd.baby, v)),
    });
  }

  // ---------- Hospital day (A7.3) ----------
  // Everything needed at admission on one screen: contacts, health cover, and the papers
  // (reports, prescriptions, policy) with their files. Files open offline once they are
  // on this device; "Keep all on this device" fetches any that came from another device.
  PA.hospitalDay = function () {
    const d = PA.store.data, b = d.baby;
    const p = C.pregnancy(d);
    const health = d.policies.filter((x) => x.type === 'health');
    const papers = C.hospitalPapers(d);
    const ids = Array.from(new Set(papers.flatMap((x) => x.files)));
    const status = h('p', { class: 'field-hint', role: 'status' });
    const keepAll = async () => {
      let ok = 0, missing = 0;
      for (const id of ids) {
        status.textContent = 'Checking ' + (ok + missing + 1) + ' of ' + ids.length + '…';
        if (await PA.files.blob(id)) ok++; else missing++;
      }
      status.textContent = missing ? ok + ' files are on this device; ' + missing + ' could not be fetched. Try again while online.' : 'All ' + ok + ' files are on this device and open offline.';
    };
    const line = (label, value) => (value ? h('div', null, h('div', { class: 'small muted', text: label }), h('div', { class: 'pre', text: value })) : null);
    const dlg = h('dialog', { class: 'modal hospital-day', 'aria-label': 'Hospital day' },
      h('form', { onsubmit: (e) => { e.preventDefault(); dlg.close(); } },
        h('h2', { text: 'Hospital day' }),
        p && !p.born ? h('p', { class: 'muted', text: 'Week ' + p.week + ' + ' + p.day + ' days · due ' + PA.fmtDate(p.due) }) : null,
        h('section', null, h('h3', { text: 'Who and where' }),
          line('Hospital', b.hospital), line('Doctor', b.doctor), line('Emergency contacts', b.emergency),
          !b.hospital && !b.doctor && !b.emergency ? h('p', { class: 'muted', text: 'Add the hospital, doctor and emergency contacts with “Edit details” on the Baby page.' }) : null),
        h('section', null, h('h3', { text: 'Health cover' }),
          health.length ? health.map((x) => h('div', { class: 'list-row' },
            h('span', { class: 'list-main' },
              h('span', { class: 'list-title', text: (x.insurer || 'Health policy') + (x.ref ? ' · policy …' + x.ref : '') }),
              h('span', { class: 'muted', text: [x.covers, num(x.cover) ? 'cover ' + PA.money(x.cover) : null, x.notes].filter(Boolean).join(' · ') })),
            PA.files.chips(x.files)))
            : h('p', { class: 'muted', text: 'No health policy listed. Add it on the Insurance page, with the policy PDF.' })),
        h('section', null, h('h3', { text: 'Papers' }),
          papers.length ? h('div', { class: 'list' }, papers.map((x) => h('div', { class: 'list-row' },
            h('span', { class: 'list-main' }, h('span', { class: 'list-title', text: x.title }), h('span', { class: 'muted', text: x.sub })),
            PA.files.chips(x.files))))
            : h('p', { class: 'muted', text: 'No files yet. Attach reports and prescriptions to appointments, and medical papers on the Documents page.' }),
          ids.length ? h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onclick: keepAll }, 'Keep all ' + ids.length + ' files on this device')) : null,
          status),
        PA.note('Identity papers are not kept here; carry the originals, or show them from DigiLocker.'),
        h('div', { class: 'form-foot' }, h('span', { class: 'spacer' }), h('button', { class: 'btn primary', type: 'submit' }, 'Close'))));
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
  };

  // ---------- after the birth (A7.5) ----------
  // Growth log and vaccination card. Dates come from the paediatrician's card; the desk
  // does not suggest a schedule or judge the growth figures.
  function afterBirthCards(d) {
    const b = d.baby;
    const log = b.growth.slice().sort((x, y) => (x.date < y.date ? -1 : 1));
    const chart = (key, name, unit, slot) => {
      const pts = log.filter((g) => num(g[key]) > 0).map((g) => ({ t: g.date, y: num(g[key]) }));
      return pts.length >= 2
        ? PA.lineChart({ label: name + ' by date', series: [{ name, color: 'var(--series-' + slot + ')', points: pts }],
            yFmt: (v) => PA.fix(v, 1) + ' ' + unit, xFmt: (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) })
        : null;
    };
    const charts = [chart('weightKg', 'Weight', 'kg', 1), chart('heightCm', 'Length', 'cm', 2)].filter(Boolean);
    const growth = PA.card('Growth log',
      charts.length ? h('div', { class: 'grid cols-2' }, charts) : h('p', { class: 'muted', text: 'The charts appear after two entries. Copy the figures from each check-up.' }),
      PA.crud({
        id: 'growth', noun: 'measurement', rows: b.growth, limit: 6,
        sort: (x, y) => (x.date < y.date ? 1 : -1),
        empty: 'No measurements yet.',
        defaults: () => ({ date: PA.today() }),
        columns: [
          { label: 'Date', get: (r) => PA.fmtDate(r.date) },
          { label: 'Weight', num: true, get: (r) => (num(r.weightKg) ? PA.fix(r.weightKg, 2) + ' kg' : null) },
          { label: 'Length', num: true, get: (r) => (num(r.heightCm) ? PA.fix(r.heightCm, 1) + ' cm' : null) },
          { label: 'Head', num: true, get: (r) => (num(r.headCm) ? PA.fix(r.headCm, 1) + ' cm' : null) },
          { label: 'Note', get: (r) => r.note },
        ],
        fields: [
          { key: 'date', label: 'Date', type: 'date', required: true },
          { key: 'weightKg', label: 'Weight (kg)', type: 'number', min: 0, step: 0.01 },
          { key: 'heightCm', label: 'Length (cm)', type: 'number', min: 0, step: 0.1 },
          { key: 'headCm', label: 'Head (cm)', type: 'number', min: 0, step: 0.1 },
          { key: 'note', label: 'Note', full: true, placeholder: 'What the doctor said' },
        ],
      }),
      PA.note('A log, not an assessment. The paediatrician reads the growth chart.'));

    const vacc = PA.card('Vaccination card',
      PA.crud({
        id: 'vaccines', noun: 'vaccine', rows: b.vaccines,
        sort: (x, y) => (!!x.given - !!y.given) || (String(x.due) < String(y.due) ? -1 : 1),
        rowClass: (r) => (r.given ? 'dim' : ''),
        empty: 'Copy the vaccines and due dates from the card the paediatrician gives you.',
        extra: C.vaccinesDue(d).length ? PA.calButton(['baby'], 'Add vaccine and paperwork dates to calendar', 'baby-dates.ics') : null,
        columns: [
          { label: 'Vaccine', get: (r) => r.name },
          { label: 'Due', get: (r) => PA.fmtDate(r.due) },
          { label: 'Given', get: (r) => (r.given ? PA.chip('good', PA.fmtDate(r.given)) : (r.due && PA.daysUntil(r.due) < 0 ? PA.chip('warning', 'Due date passed') : null)) },
          { label: 'Note', get: (r) => r.note },
        ],
        fields: [
          { key: 'name', label: 'Vaccine (as written on the card)', required: true, full: true },
          { key: 'due', label: 'Due date (from the card)', type: 'date' },
          { key: 'given', label: 'Date given', type: 'date' },
          { key: 'note', label: 'Note', full: true, placeholder: 'Batch, clinic, reaction' },
        ],
      }),
      PA.note('This desk does not suggest a vaccine schedule. Follow the paediatrician’s card.'));

    const after = C.afterBirthDates(d);
    const paper = PA.card('After-birth paperwork dates',
      after.length
        ? h('div', { class: 'list' }, after.map((x) => { const k = PA.daysUntil(x.date); return h('div', { class: 'list-row' },
            h('span', { class: 'list-main' }, h('span', { class: 'list-title', text: x.text }), h('span', { class: 'muted', text: 'By ' + PA.fmtDate(x.date) })),
            k < 0 ? PA.chip('critical', 'Overdue ' + -k + 'd') : k <= 7 ? PA.chip('warning', PA.relDays(k)) : h('span', { class: 'muted small', text: PA.relDays(k) })); }))
        : h('p', { class: 'muted', text: 'All the after-birth paperwork is ticked.' }),
      after.length ? h('div', { class: 'row' }, PA.calButton(['baby'], 'Add these dates to calendar', 'baby-dates.ics')) : null,
      PA.note('Tick them in the “After birth” checklist below. Birth registration is due within 21 days in India; the other dates are reminders to check with the insurer, employer or bank.'));
    return [h('div', { class: 'grid cols-2' }, growth, vacc), paper];
  }

  V.baby = function () {
    const d = PA.store.data, b = d.baby;
    const p = C.pregnancy(d);
    const root = h('div', { class: 'page' },
      PA.pageHead('Baby & pregnancy', 'Dates, checklists, appointments and the baby budget in one place.',
        h('button', { class: 'btn primary', type: 'button', onclick: () => PA.hospitalDay() }, 'Hospital day'),
        h('button', { class: 'btn', type: 'button', onclick: editBaby }, 'Edit details')));

    const est = sum(b.budget, (x) => x.est), actual = sum(b.budget, (x) => x.actual);
    const cl = C.babyChecklist(d);
    const budgetTile = PA.stat({ label: 'Baby budget', value: b.budget.length ? PA.money(actual, true) : dash,
      meter: est ? actual / est : null, meterOpts: { status: actual > est ? 'critical' : null, label: 'Spent against estimate' },
      sub: est ? 'Spent of ' + PA.money(est, true) + ' estimated' : 'Add items below' });
    const listTile = PA.stat({ label: 'Checklist so far', value: cl.done + ' / ' + cl.total,
      meter: cl.total ? cl.done / cl.total : 0, meterOpts: { label: 'Checklist progress' }, sub: 'Items up to the current stage' });

    if (!p) {
      root.append(h('section', { class: 'card callout' }, h('h2', { text: 'Add the due date' }),
        h('p', { text: 'The week counter, trimester and the right checklist all work from the due date. If you only know the first day of the last period, enter that instead.' }),
        h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', onclick: editBaby }, 'Add dates'))));
    } else if (p.born) {
      const w = Math.floor(p.ageDays / 7);
      root.append(h('div', { class: 'grid cols-4' },
        PA.stat({ label: 'Baby’s age', value: w < 12 ? String(w) : String(Math.floor(p.ageDays / 30.44)), unit: w < 12 ? ' weeks' : ' months', sub: 'Born ' + PA.fmtDate(p.birthDate) }),
        PA.stat({ label: 'Birth registration', value: b.checks['a-cert'] ? 'Done' : Math.max(0, 21 - p.ageDays) + ' days',
          sub: b.checks['a-cert'] ? 'Birth certificate ticked' : 'Left of the 21-day window in India' }),
        listTile, budgetTile));
    } else {
      root.append(h('div', { class: 'grid cols-4' },
        PA.stat({ label: 'Pregnancy', value: 'Week ' + p.week, unit: ' + ' + p.day + ' days', sub: 'Trimester ' + p.tri + ' of 3' }),
        PA.stat({ label: p.daysLeft >= 0 ? 'Days to go' : 'Days past due date', value: String(Math.abs(p.daysLeft)), sub: 'Due ' + PA.fmtDate(p.due) }),
        listTile, budgetTile));
      root.append(h('section', { class: 'card' }, h('h2', { text: 'Timeline' }),
        p.tooFar ? h('p', null, PA.chip('warning', 'The due date is more than 40 weeks away. Please check it.')) : null,
        h('div', null, PA.meter(p.gest / 280, { label: 'Pregnancy progress' }),
          h('div', { class: 'timeline-scale' },
            h('span', { style: { flex: '14' }, text: 'Trimester 1 · weeks 1–13' }),
            h('span', { style: { flex: '14' }, text: 'Trimester 2 · weeks 14–27' }),
            h('span', { style: { flex: '12' }, text: 'Trimester 3 · weeks 28–40' })))));
    }

    if (p && p.born) root.append(...afterBirthCards(d));

    // details + checklist
    const details = PA.cardWith('Key details', h('button', { class: 'btn-link', type: 'button', onclick: editBaby }, 'Edit'),
      h('dl', { class: 'kv' }, [['Hospital', b.hospital], ['Doctor', b.doctor], ['Emergency contacts', b.emergency]].map((r) =>
        [h('dt', { text: r[0] }), h('dd', { style: { whiteSpace: 'pre-wrap' } }, r[1] || h('span', { class: 'muted', text: 'Not set' }))])));

    const phaseTabs = PA.seed.babyPhases.map((ph) => {
      const custom = b.custom.filter((c) => c.phase === ph.id);
      const pr = PA.checkProgress(ph.items, b.checks, custom);
      return { id: ph.id, label: ph.label + ' · ' + pr.done + '/' + pr.total,
        render: () => PA.checklist({ id: 'bc-' + ph.id, items: ph.items, state: b.checks, custom,
          onAdd: (text) => b.custom.push({ id: 'c-' + PA.uid(), text, phase: ph.id }),
          onRemove: (c) => b.custom.splice(b.custom.indexOf(c), 1) }) };
    });
    const checklist = h('section', { class: 'card' }, h('h2', { text: 'Checklist by stage' }), PA.tabs('baby', phaseTabs, p ? p.phase : 'now'));
    root.append(h('div', { class: 'grid', style: { gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 2fr)' } }, details, checklist));

    // appointments
    root.append(PA.card('Appointments, scans and tests',
      PA.crud({
        id: 'appts', noun: 'appointment', rows: b.appointments, limit: 8,
        sort: (x, y) => (!!x.done - !!y.done) || (String(x.date) < String(y.date) ? -1 : 1) * (x.done ? -1 : 1),
        rowClass: (r) => (r.done ? 'dim' : ''),
        empty: 'Add the next visit and scan dates the doctor gives you. They will show up in “Next 30 days”.',
        extra: b.appointments.some((a) => !a.done && a.date >= PA.today()) ? PA.calButton(['appointment'], 'Add appointments to calendar', 'appointments.ics') : null,
        defaults: () => ({ date: PA.today(), type: 'visit' }),
        columns: [
          { label: 'Date', get: (r) => PA.fmtDate(r.date) },
          { label: 'What', get: (r) => r.title },
          { label: 'Type', get: (r) => PA.optLabel(O.apptType, r.type) },
          { label: 'Notes', get: (r) => r.notes },
          { label: 'Reports', get: (r) => PA.files.chips(r.files) },
          { label: 'Status', get: (r) => { const k = PA.daysUntil(r.date); return r.done ? PA.chip('good', 'Done') : k < 0 ? PA.chip('critical', 'Date passed') : k <= 3 ? PA.chip('warning', PA.relDays(k)) : PA.relDays(k); } },
        ],
        fields: [
          { key: 'title', label: 'What', required: true, placeholder: 'e.g. Anomaly scan', full: true },
          { key: 'date', label: 'Date', type: 'date', required: true },
          { key: 'type', label: 'Type', type: 'select', options: O.apptType },
          { key: 'notes', label: 'Notes', type: 'textarea', hint: 'Questions to ask, what the doctor said, reports to carry.' },
          { key: 'files', label: 'Reports, prescriptions, bills', type: 'files', kind: 'paper' },
          { key: 'done', label: 'Done', type: 'checkbox' },
        ],
      })));

    // bag + budget
    const bagP = C.bagProgress(d);
    const bag = h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', { text: 'Hospital bag' }), h('span', { class: 'muted', text: bagP.done + ' of ' + bagP.total + ' packed' })),
      PA.meter(bagP.total ? bagP.done / bagP.total : 0, { label: 'Hospital bag packed' }),
      PA.seed.hospitalBag.map((g, i) => [h('div', { class: 'group-title', text: g.title }), PA.checklist({ id: 'bag' + i, items: g.items, state: b.bag })]),
      h('div', { class: 'group-title', text: 'Your own items' }),
      PA.checklist({ id: 'bagx', items: [], state: b.bag, custom: b.bagCustom,
        onAdd: (text) => b.bagCustom.push({ id: 'x-' + PA.uid(), text }),
        onRemove: (c) => b.bagCustom.splice(b.bagCustom.indexOf(c), 1) }));

    const budget = PA.card('Baby budget',
      PA.crud({
        id: 'bbudget', noun: 'item', rows: b.budget,
        empty: 'List what you expect to spend, then fill in the actual amount as you pay.',
        extra: b.budget.length ? null : h('button', { class: 'btn primary', type: 'button',
          onclick: () => PA.update(() => PA.seed.babyBudget.forEach((x) => b.budget.push({ id: PA.uid(), item: x[0], group: x[1], est: null, actual: null, bought: false }))) },
          'Use starter list'),
        rowClass: (r) => (r.bought ? 'dim' : ''),
        columns: [
          { label: 'Item', get: (r) => r.item },
          { label: 'Group', get: (r) => PA.optLabel(O.babyGroup, r.group) },
          { label: 'Estimate', num: true, get: (r) => (r.est == null ? null : PA.money(r.est)) },
          { label: 'Actual', num: true, get: (r) => (r.actual == null ? null : PA.money(r.actual)) },
          { label: 'Paid', get: (r) => (r.bought ? PA.chip('good', 'Yes') : null) },
        ],
        fields: [
          { key: 'item', label: 'Item', required: true, full: true },
          { key: 'group', label: 'Group', type: 'select', options: O.babyGroup },
          { key: 'est', label: 'Estimate', type: 'money', min: 0 },
          { key: 'actual', label: 'Actual', type: 'money', min: 0 },
          { key: 'bought', label: 'Paid or bought', type: 'checkbox' },
        ],
        totalRow: () => h('tr', { class: 'total' }, h('td', { text: 'Total' }), h('td'), h('td', { class: 'num', text: PA.money(est) }), h('td', { class: 'num', text: PA.money(actual) }), h('td'), h('td')),
      }));
    root.append(h('div', { class: 'grid cols-2' }, bag, budget));

    root.append(h('div', { class: 'grid cols-2' },
      PA.card('Name ideas', bound(b, 'names', { rows: 5, placeholder: 'One per line', 'aria-label': 'Name ideas' }, 'textarea')),
      PA.card('Her care notes', bound(b, 'careNotes', { rows: 5, placeholder: 'Diet advised by the doctor, supplements and timings, things to avoid, how she is feeling', 'aria-label': 'Care notes' }, 'textarea'))));
    root.append(PA.note('A general planning checklist, not medical advice. Scan and test timings differ from one pregnancy to another, so follow the schedule your doctor gives you. Call the doctor or hospital straight away for any warning sign they have told you about.'));
    return root;
  };

  // ---------- Health & diet ----------
  const DAYS = [['mon', 'Monday'], ['tue', 'Tuesday'], ['wed', 'Wednesday'], ['thu', 'Thursday'], ['fri', 'Friday'], ['sat', 'Saturday'], ['sun', 'Sunday']];
  const MEALS = [['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['snack', 'Snack'], ['dinner', 'Dinner']];
  const todayKey = () => DAYS[(new Date().getDay() + 6) % 7][0];

  function bodyTab(d) {
    const H = d.health, B = C.body(d);
    const editBody = () => PA.openForm({
      title: 'Body details',
      fields: [
        { key: 'heightCm', label: 'Height (cm)', type: 'number', min: 50, max: 250 },
        { key: 'age', label: 'Age', type: 'number', min: 10, max: 110, step: 1 },
        { key: 'sex', label: 'Sex', type: 'select', options: O.sex },
        { key: 'activity', label: 'Activity level', type: 'select', options: O.activity },
        { key: 'goal', label: 'Goal', type: 'select', options: O.bodyGoal },
        { key: 'targetWeight', label: 'Target weight (kg)', type: 'number', min: 20, max: 300 },
      ],
      values: H,
      onSubmit: (v) => PA.update((dd) => Object.assign(dd.health, v)),
    });
    const first = B.log[0];
    const delta = B.last && first && first !== B.last ? B.weight - num(first.weight) : null;

    const fDate = h('input', { type: 'date', value: PA.today(), 'aria-label': 'Date' });
    const fW = h('input', { type: 'number', min: 20, max: 300, step: 'any', placeholder: 'Weight in kg', 'aria-label': 'Weight in kg', 'data-fid': 'w-add' });
    const quick = h('form', { class: 'inline-form',
      onsubmit: (e) => {
        e.preventDefault();
        const w = Number(fW.value);
        if (!w) { fW.focus(); return; }
        fW.focus();
        PA.update((dd) => {
          const date = fDate.value || PA.today();
          const hit = dd.health.log.find((x) => x.date === date);
          if (hit) hit.weight = w; else dd.health.log.push({ id: PA.uid(), date, weight: w });
        });
      } }, fDate, fW, h('button', { class: 'btn primary', type: 'submit' }, 'Log weight'));

    return [
      h('div', { class: 'grid cols-4' },
        PA.stat({ label: 'Weight', value: B.weight ? PA.fix(B.weight) : dash, unit: B.weight ? ' kg' : null,
          sub: delta == null ? (H.targetWeight ? 'Target ' + H.targetWeight + ' kg' : 'Log it once a week') : (delta > 0 ? '+' : '') + PA.fix(delta) + ' kg since ' + PA.fmtDate(first.date) + (H.targetWeight ? ' · target ' + H.targetWeight + ' kg' : '') }),
        PA.stat({ label: 'BMI', value: B.bmi ? PA.fix(B.bmi) : dash, sub: B.bmi ? 'WHO healthy range 18.5–24.9; Indian guidelines often use 18.5–22.9' : 'Needs height and a weight entry' }),
        PA.stat({ label: 'Maintenance energy', value: B.tdee ? String(Math.round(B.tdee / 10) * 10) : dash, unit: B.tdee ? ' kcal a day' : null, sub: B.tdee ? 'Estimate for your size and activity' : 'Needs height, age and weight' }),
        PA.stat({ label: 'Daily range for your goal', value: B.range ? B.range[0] + '–' + B.range[1] : dash, unit: B.range ? ' kcal' : null,
          sub: B.protein ? 'Protein about ' + B.protein[0] + '–' + B.protein[1] + ' g a day' : PA.optLabel(O.bodyGoal, H.goal) })),
      h('section', { class: 'card' },
        h('div', { class: 'card-head' }, h('h2', { text: 'Weight' }), h('button', { class: 'btn', type: 'button', onclick: editBody }, 'Edit body details')),
        quick,
        B.log.length >= 2
          ? PA.lineChart({ label: 'Weight over time', series: [{ name: 'Weight', color: 'var(--series-1)', points: B.log.map((x) => ({ t: x.date, y: num(x.weight) })) }],
              yFmt: (v) => PA.fix(v) + ' kg', target: num(H.targetWeight) || null, targetLabel: 'Target ' + H.targetWeight + ' kg' })
          : h('p', { class: 'muted', text: 'The chart appears after two entries. Same day and time each week gives the cleanest line.' }),
        PA.crud({
          id: 'wlog', noun: 'entry', rows: H.log, limit: 6,
          sort: (a, b) => (a.date < b.date ? 1 : -1),
          empty: 'No weight entries yet.',
          defaults: () => ({ date: PA.today() }),
          columns: [
            { label: 'Date', get: (r) => PA.fmtDate(r.date) },
            { label: 'Weight', num: true, get: (r) => PA.fix(r.weight) + ' kg' },
            { label: 'Waist', num: true, get: (r) => (r.waist ? PA.fix(r.waist) + ' cm' : null) },
            { label: 'Note', get: (r) => r.note },
          ],
          fields: [
            { key: 'date', label: 'Date', type: 'date', required: true },
            { key: 'weight', label: 'Weight (kg)', type: 'number', min: 20, max: 300, required: true },
            { key: 'waist', label: 'Waist (cm)', type: 'number', min: 30, max: 250 },
            { key: 'note', label: 'Note' },
          ],
        })),
      PA.note('Estimates from the standard Mifflin-St Jeor formula, for a healthy adult. They are not medical advice and must not be used for pregnancy nutrition. If you have a health condition, check with a doctor before changing diet or exercise.'),
    ];
  }

  function habitsTab(d) {
    const days = [];
    for (let i = 6; i >= 0; i--) days.push(PA.addDays(PA.today(), -i));
    const input = h('input', { type: 'text', placeholder: 'New habit, e.g. Walk 8,000 steps', 'aria-label': 'New habit', 'data-fid': 'hb-add' });
    const addForm = h('form', { class: 'inline-form',
      onsubmit: (e) => { e.preventDefault(); const t = input.value.trim(); if (t) PA.update((dd) => dd.habits.push({ id: PA.uid(), name: t })); } },
      input, h('button', { class: 'btn', type: 'submit' }, 'Add habit'),
      d.habits.length ? null : h('button', { class: 'btn primary', type: 'button',
        onclick: () => PA.update((dd) => PA.seed.habits.forEach((n) => dd.habits.push({ id: PA.uid(), name: n }))) }, 'Use starter habits'));

    if (!d.habits.length) return [PA.card('Daily habits', h('p', { class: 'muted', text: 'Pick three or four small things you can do every day. Small and daily beats big and rare.' }), addForm)];
    return [PA.card('Daily habits — last 7 days',
      h('div', { class: 'table-wrap' }, h('table', null,
        h('thead', null, h('tr', null, h('th', { text: 'Habit' }),
          days.map((dt) => h('th', { class: 'check-cell', text: PA.parseDate(dt).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' }) })),
          h('th', { class: 'num', text: 'Streak' }), h('th', { class: 'act' }))),
        h('tbody', null, d.habits.map((hb) => h('tr', null,
          h('td', { text: hb.name }),
          days.map((dt) => h('td', { class: 'check-cell' }, h('input', { type: 'checkbox', checked: !!(d.habitLog[dt] && d.habitLog[dt][hb.id]),
            'aria-label': hb.name + ' on ' + PA.fmtDate(dt), 'data-fid': 'hb:' + hb.id + ':' + dt,
            onchange: (e) => PA.toggleHabit(dt, hb.id, e.target.checked) }))),
          h('td', { class: 'num', text: C.streak(d, hb.id) + ' days' }),
          h('td', { class: 'act' }, h('button', { class: 'btn-x', type: 'button', title: 'Remove habit', 'aria-label': 'Remove ' + hb.name,
            onclick: () => PA.update((dd) => { dd.habits = dd.habits.filter((x) => x.id !== hb.id); }) }, '×'))))))),
      addForm)];
  }

  function workoutsTab(d) {
    const H = d.health;
    const weekStart = PA.addDays(PA.today(), -((new Date().getDay() + 6) % 7));
    const week = H.workouts.filter((w) => w.date >= weekStart);
    return [
      h('div', { class: 'grid cols-2' },
        PA.card('Weekly plan',
          h('table', { class: 'grid-table' }, h('tbody', null, DAYS.map((dy) =>
            h('tr', { class: dy[0] === todayKey() ? 'today-row' : null }, h('td', { text: dy[1] }),
              h('td', null, bound(H.workoutPlan, dy[0], { placeholder: 'e.g. 30 min walk + stretches', 'aria-label': dy[1] + ' plan' }))))))),
        PA.card('This week',
          h('div', { class: 'result-row' },
            h('div', { class: 'result' }, h('div', { class: 'label', text: 'Sessions' }), h('div', { class: 'value', text: String(week.length) })),
            h('div', { class: 'result' }, h('div', { class: 'label', text: 'Minutes' }), h('div', { class: 'value', text: String(sum(week, (w) => w.mins)) }))),
          PA.note('General guidance for adults is at least 150 minutes of moderate activity a week, plus strength work on two days. Start where you are.'))),
      PA.card('Workout log',
        PA.crud({
          id: 'workouts', noun: 'workout', rows: H.workouts, limit: 8,
          sort: (a, b) => (a.date < b.date ? 1 : -1),
          empty: 'Nothing logged yet.',
          defaults: () => ({ date: PA.today() }),
          columns: [
            { label: 'Date', get: (r) => PA.fmtDate(r.date) },
            { label: 'What', get: (r) => r.type },
            { label: 'Minutes', num: true, get: (r) => r.mins },
            { label: 'Note', get: (r) => r.note },
          ],
          fields: [
            { key: 'date', label: 'Date', type: 'date', required: true },
            { key: 'type', label: 'What', required: true, placeholder: 'Walk, gym, yoga, cricket' },
            { key: 'mins', label: 'Minutes', type: 'number', min: 0, step: 1 },
            { key: 'note', label: 'Note' },
          ],
        })),
    ];
  }

  function mealsTab(d) {
    const H = d.health;
    const item = h('input', { type: 'text', placeholder: 'Add to the grocery list', 'aria-label': 'Grocery item', 'data-fid': 'gr-add' });
    return [
      PA.card('Meal plan for the week',
        h('div', { class: 'table-wrap' }, h('table', { class: 'grid-table' },
          h('thead', null, h('tr', null, h('th'), MEALS.map((m) => h('th', { text: m[1] })))),
          h('tbody', null, DAYS.map((dy) => {
            const row = H.meals[dy[0]] || (H.meals[dy[0]] = {});
            return h('tr', { class: dy[0] === todayKey() ? 'today-row' : null }, h('td', { text: dy[1] }),
              MEALS.map((m) => h('td', null, bound(row, m[0], { 'aria-label': dy[1] + ' ' + m[1] }))));
          })))),
        PA.note('Plan your own meals here. For her diet during pregnancy, follow what the doctor or dietitian advises and keep it in “Her care notes” on the Baby page.')),
      PA.card('Grocery list',
        H.grocery.length
          ? h('ul', { class: 'checklist' }, H.grocery.map((g) => h('li', { class: g.done ? 'done' : null },
              h('label', null, h('input', { type: 'checkbox', checked: !!g.done, 'data-fid': 'gr:' + g.id, onchange: (e) => PA.update(() => { g.done = e.target.checked; }) }),
                h('span', { class: 'check-text', text: g.text })),
              h('button', { class: 'btn-x', type: 'button', title: 'Remove', 'aria-label': 'Remove ' + g.text,
                onclick: () => PA.update((dd) => { dd.health.grocery = dd.health.grocery.filter((x) => x !== g); }) }, '×'))))
          : h('p', { class: 'muted', text: 'Empty. Add items as you plan the week.' }),
        h('form', { class: 'inline-form',
          onsubmit: (e) => { e.preventDefault(); const t = item.value.trim(); if (t) PA.update((dd) => dd.health.grocery.push({ id: PA.uid(), text: t, done: false })); } },
          item, h('button', { class: 'btn', type: 'submit' }, 'Add'),
          H.grocery.some((g) => g.done) ? h('button', { class: 'btn-link', type: 'button', onclick: () => PA.update((dd) => { dd.health.grocery = dd.health.grocery.filter((g) => !g.done); }) }, 'Clear ticked items') : null)),
    ];
  }

  V.health = function () {
    const d = PA.store.data;
    return h('div', { class: 'page' },
      PA.pageHead('Health & diet', 'Weight, daily habits, workouts and meals.'),
      PA.tabs('health', [
        { id: 'body', label: 'Body', render: () => bodyTab(d) },
        { id: 'habits', label: 'Habits', render: () => habitsTab(d) },
        { id: 'workouts', label: 'Workouts', render: () => workoutsTab(d) },
        { id: 'meals', label: 'Meals', render: () => mealsTab(d) },
      ]));
  };

  // ---------- Planner ----------
  // Reminders come from the phone's own calendar: this app sends no notifications.
  const WEEKDAYS = [['0', 'Sunday'], ['1', 'Monday'], ['2', 'Tuesday'], ['3', 'Wednesday'], ['4', 'Thursday'], ['5', 'Friday'], ['6', 'Saturday']];
  function calendarCard(d) {
    const n = C.calendarEvents(d).length;
    const day = h('select', { 'aria-label': 'Weekly review day', 'data-fid': 'review-day', disabled: !!PA.readOnly, value: String(d.settings.reviewDay || 0),
      onchange: (e) => PA.update((dd) => { dd.settings.reviewDay = Number(e.target.value); }) },
      WEEKDAYS.map((w) => h('option', { value: w[0] }, w[1])));
    return PA.card('Reminders in your phone’s calendar',
      h('p', { text: 'This app sends no notifications. Save the dates as a calendar file and open it with your calendar app: the calendar then reminds you at 9:00 the day before, even offline.' }),
      h('div', { class: 'row' },
        PA.calButton(null, 'Export all dates (' + n + ')', 'life-desk-dates.ics'),
        h('label', { class: 'small muted row' }, 'Weekly review on ', day)),
      PA.note('Covers premium dates, EMI days, appointments, the weekly and monthly reviews, and document expiry (a month before). Export again after you change dates; most calendar apps update the same events instead of adding copies.'));
  }

  function reviewCard(d, kind, title, items) {
    const key = kind === 'weekly' ? C.weekKey() : PA.today().slice(0, 7);
    const all = d.reviews[kind];
    const state = all[key] || (all[key] = {});
    Object.keys(all).sort().slice(0, -12).forEach((k) => { delete all[k]; }); // keep the last 12 periods
    const pr = PA.checkProgress(items, state);
    return h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', null, title, pr.done === pr.total ? PA.chip('good', 'Done') : null),
        h('span', { class: 'muted', text: (kind === 'weekly' ? 'Week ' + key.slice(-2) : PA.fmtMonth(key, true)) + ' · ' + pr.done + ' of ' + pr.total })),
      PA.checklist({ id: 'rv-' + kind, items, state }));
  }

  V.planner = function () {
    const d = PA.store.data;
    const open = PA.openTasks(d);
    const done = d.tasks.filter((t) => t.done).sort((a, b) => (String(a.doneAt) < String(b.doneAt) ? 1 : -1));
    const up = C.upcoming(d, 60, PA.ui.home);
    const showDone = PA.ui.showDone;

    return h('div', { class: 'page' },
      PA.pageHead('Planner', 'Tasks, dates coming up, and the weekly and monthly reviews.'),
      h('div', { class: 'grid cols-2' },
        h('section', { class: 'card' },
          h('div', { class: 'card-head' }, h('h2', { text: 'Tasks' }), h('span', { class: 'muted', text: open.length + ' open' })),
          PA.quickTask('planner'),
          open.length ? h('div', null, open.map((t) => PA.taskRow(t, 'pt'))) : h('p', { class: 'muted', text: 'No open tasks. Add the next thing you need to do.' }),
          done.length
            ? h('div', null,
                h('button', { class: 'btn-link', type: 'button', 'data-fid': 'done-toggle', onclick: () => { PA.ui.showDone = !showDone; PA.render(); } },
                  (showDone ? 'Hide' : 'Show') + ' done tasks (' + done.length + ')'),
                showDone ? h('div', null, done.slice(0, 30).map((t) => PA.taskRow(t, 'pd'))) : null)
            : null),
        h('section', { class: 'card' }, h('h2', { text: 'Next 60 days' }),
          up.length ? h('div', { class: 'list' }, up.map(PA.upcomingRow))
            : h('p', { class: 'muted', text: 'Nothing with a date yet. Premium renewals, EMI days, appointments, document expiries and tasks with a due date collect here.' }))),
      h('div', { class: 'grid cols-2' },
        reviewCard(d, 'weekly', 'Weekly review (10 minutes)', PA.seed.weeklyReview),
        reviewCard(d, 'monthly', 'Monthly money review (30 minutes)', PA.seed.monthlyReview)),
      calendarCard(d));
  };

  // ---------- Documents, links, notes ----------
  function docsTab(d) {
    return [PA.card('Where every important document is',
      PA.crud({
        id: 'docs', noun: 'document', rows: d.documents,
        empty: 'An index of where things are kept, so either of you can find them in an emergency.',
        extra: d.documents.length ? (d.documents.some((x) => x.expiry && x.expiry >= PA.today()) ? PA.calButton(['expiry'], 'Add expiry dates to calendar', 'document-expiry.ics') : null) : h('button', { class: 'btn primary', type: 'button',
          onclick: () => PA.update((dd) => PA.seed.documents.forEach((n) => dd.documents.push({ id: PA.uid(), name: n, cat: PA.docCatGuess(n), where: '', status: 'find', expiry: '', notes: '', files: [] }))) },
          'Use common list'),
        formNote: 'Write where the document is kept. Do not type ID numbers, passwords or PINs here.',
        defaults: { cat: 'other', status: 'find', files: [] },
        columns: [
          { label: 'Document', get: (r) => r.name },
          { label: 'Where it is', get: (r) => r.where },
          { label: 'Status', get: (r) => (r.status === 'have' ? PA.chip('good', 'Have it') : PA.chip('warning', PA.optLabel(O.docStatus, r.status))) },
          { label: 'Expires', get: (r) => { if (!r.expiry) return null; const k = PA.daysUntil(r.expiry); return h('span', { class: 'row' }, PA.fmtDate(r.expiry), k < 0 ? PA.chip('critical', 'Expired') : k <= 90 ? PA.chip('warning', PA.relDays(k)) : null); } },
          { label: 'Files', get: (r) => PA.files.chips(r.files) },
          { label: 'Notes', get: (r) => r.notes },
        ],
        fields: [
          { key: 'name', label: 'Document', required: true, full: true },
          { key: 'cat', label: 'Kind', type: 'select', options: O.docCat },
          { key: 'where', label: 'Where it is kept', placeholder: 'e.g. Blue file, bedroom cupboard; copy in DigiLocker', full: true },
          { key: 'status', label: 'Status', type: 'select', options: O.docStatus },
          { key: 'expiry', label: 'Expiry date', type: 'date' },
          { key: 'notes', label: 'Notes', type: 'textarea' },
          { key: 'files', label: 'Files (photos or PDFs of the paper)', type: 'files', kind: 'paper',
            block: (v) => (v.cat === 'identity' ? 'Identity papers (Aadhaar, PAN, passport and the like) are tracked by status only. Keep their copies in DigiLocker, not here.' : null) },
        ],
      }),
      PA.note('This is an index, not a vault. Keep originals in one file at home, scans in DigiLocker or an encrypted drive, and make sure your wife can reach both.'))];
  }

  function editLink(link) {
    PA.openForm({
      title: link ? 'Edit link' : 'Add link',
      fields: [
        { key: 'title', label: 'Name', required: true },
        { key: 'cat', label: 'Group', type: 'select', options: O.linkCat },
        { key: 'url', label: 'Web address', required: true, placeholder: 'https://', full: true },
        { key: 'note', label: 'Note', full: true },
      ],
      values: link || { cat: 'other' },
      onSubmit: (v) => PA.update((d) => { if (link) Object.assign(link, v); else d.links.push(Object.assign({ id: PA.uid() }, v)); }),
      onDelete: link ? () => PA.update((d) => { d.links = d.links.filter((x) => x !== link); }) : null,
    });
  }
  function linksTab(d) {
    const groups = O.linkCat.map((c) => ({ label: c[1], items: d.links.filter((l) => (l.cat || 'other') === c[0]) })).filter((g) => g.items.length);
    const actions = h('div', { class: 'row' },
      h('button', { class: 'btn', type: 'button', onclick: () => editLink(null) }, '+ Add link'),
      d.links.length ? null : h('button', { class: 'btn primary', type: 'button',
        onclick: () => PA.update((dd) => PA.seed.links.forEach((l) => dd.links.push({ id: PA.uid(), title: l[0], url: l[1], cat: l[2], note: '' }))) },
        'Add India starter links'));
    if (!groups.length) return [PA.card('Links', h('p', { class: 'muted', text: 'Keep the sites you log in to for money, insurance, tax and health in one place.' }), actions)];
    return [h('div', { class: 'grid cols-2' }, groups.map((g) => PA.card(g.label,
      h('div', { class: 'list link-list' }, g.items.map((l) => h('div', { class: 'list-row' },
        h('span', { class: 'list-main' }, h('a', { href: PA.safeUrl(l.url), target: '_blank', rel: 'noopener noreferrer', text: l.title }),
          h('span', { class: 'muted', text: l.note || PA.safeUrl(l.url).replace(/^https?:\/\//, '') })),
        h('button', { class: 'btn-link', type: 'button', onclick: () => editLink(l) }, 'Edit'))))))), actions];
  }

  function editNote(note) {
    PA.openForm({
      title: note ? 'Edit note' : 'New note',
      fields: [
        { key: 'title', label: 'Title', required: true, full: true },
        { key: 'body', label: 'Note', type: 'textarea', rows: 10 },
        { key: 'pinned', label: 'Pin to the top', type: 'checkbox' },
      ],
      values: note || {},
      onSubmit: (v) => PA.update((d) => {
        v.updated = PA.today();
        if (note) Object.assign(note, v); else d.notes.push(Object.assign({ id: PA.uid() }, v));
      }),
      onDelete: note ? () => PA.update((d) => { d.notes = d.notes.filter((x) => x !== note); }) : null,
    });
  }
  function notesTab(d) {
    const notes = d.notes.slice().sort((a, b) => (!!b.pinned - !!a.pinned) || (String(a.updated) < String(b.updated) ? 1 : -1));
    const add = h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', onclick: () => editNote(null) }, '+ New note'));
    if (!notes.length) return [PA.card('Notes', h('p', { class: 'muted', text: 'Decisions, things an adviser or doctor told you, questions to ask next time.' }), add)];
    return [add, h('div', { class: 'grid cols-3' }, notes.map((n) => h('section', { class: 'card note-card' },
      h('div', { class: 'card-head' }, h('h3', null, n.title, n.pinned ? ' ' : null, n.pinned ? h('span', { class: 'tag', text: 'pinned' }) : null),
        h('button', { class: 'btn-link', type: 'button', onclick: () => editNote(n) }, 'Edit')),
      h('div', { class: 'note-body', text: n.body || '' }),
      h('span', { class: 'muted small', text: 'Updated ' + PA.fmtDate(n.updated) }))))];
  }

  V.vault = function () {
    const d = PA.store.data;
    return h('div', { class: 'page' },
      PA.pageHead('Documents, links, notes', 'Where things are, where to log in, and what you decided.'),
      PA.tabs('vault', [
        { id: 'docs', label: 'Documents · ' + d.documents.length, render: () => docsTab(d) },
        { id: 'links', label: 'Links · ' + d.links.length, render: () => linksTab(d) },
        { id: 'notes', label: 'Notes · ' + d.notes.length, render: () => notesTab(d) },
        { id: 'tax', label: 'Tax papers · ' + C.taxProgress(d, PA.ui.taxFy || C.fyOf(PA.today())).done + '/' + C.taxProgress(d, PA.ui.taxFy || C.fyOf(PA.today())).total, render: () => PA.taxTab(d) },
      ]));
  };

  // ---------- Career & credit ----------
  V.growth = function () {
    const d = PA.store.data, G = d.growth;
    const credit = G.credit.slice().sort((a, b) => (a.date < b.date ? -1 : 1));
    const last = credit[credit.length - 1];
    const age = last ? -PA.daysUntil(last.date) : null;
    const openGoals = G.goals.filter((g) => g.status !== 'done').length;

    return h('div', { class: 'page' },
      PA.pageHead('Career & credit', 'Your earning power and your credit record: the two things lenders and employers look at.'),
      h('div', { class: 'grid cols-3' },
        PA.stat({ label: 'Credit score', value: last ? String(last.score) : dash,
          sub: last ? 'Checked ' + PA.relDays(-age) + (last.source ? ' · ' + last.source : '') : 'Log it after each check' }),
        PA.stat({ label: 'Next check', value: last ? (age >= 90 ? 'Due now' : 'In ' + (90 - age) + ' days') : dash, sub: 'A check every three months is enough' }),
        PA.stat({ label: 'Career goals', value: String(openGoals), unit: ' open', sub: G.goals.length - openGoals + ' done' })),
      PA.card('Credit score log',
        credit.length >= 2
          ? PA.lineChart({ label: 'Credit score over time', series: [{ name: 'Credit score', color: 'var(--series-1)', points: credit.map((c) => ({ t: c.date, y: num(c.score) })) }], yFmt: (v) => String(Math.round(v)) })
          : null,
        PA.crud({
          id: 'credit', noun: 'score', rows: G.credit, limit: 6,
          sort: (a, b) => (a.date < b.date ? 1 : -1),
          empty: 'Log your score each time you check your own report. Checking your own report does not lower the score.',
          defaults: () => ({ date: PA.today() }),
          columns: [
            { label: 'Date', get: (r) => PA.fmtDate(r.date) },
            { label: 'Score', num: true, get: (r) => r.score },
            { label: 'Source', get: (r) => r.source },
            { label: 'Note', get: (r) => r.note },
          ],
          fields: [
            { key: 'date', label: 'Date', type: 'date', required: true },
            { key: 'score', label: 'Score', type: 'number', min: 300, max: 900, step: 1, required: true },
            { key: 'source', label: 'Source', placeholder: 'CIBIL, Experian, bank app' },
            { key: 'note', label: 'Note', hint: 'Anything wrong on the report to dispute?' },
          ],
        }),
        PA.note('What usually helps a score: paying every EMI and card bill on time, keeping card use well below the limit, and not applying for several loans at once.')),
      PA.card('Career and skill goals',
        PA.crud({
          id: 'growth', noun: 'goal', rows: G.goals,
          sort: (a, b) => (a.status === 'done') - (b.status === 'done') || (String(a.date || '9999') < String(b.date || '9999') ? -1 : 1),
          rowClass: (r) => (r.status === 'done' ? 'dim' : ''),
          empty: 'One skill, one certification or one role to aim for this year is a good start.',
          columns: [
            { label: 'Goal', get: (r) => r.title },
            { label: 'Kind', get: (r) => PA.optLabel(O.growthKind, r.kind) },
            { label: 'Target date', get: (r) => PA.fmtDate(r.date) },
            { label: 'Status', get: (r) => (r.status === 'done' ? PA.chip('good', 'Done') : r.status === 'doing' ? PA.chip('info', 'In progress') : 'Not started') },
            { label: 'Next step', get: (r) => r.next },
          ],
          fields: [
            { key: 'title', label: 'Goal', required: true, full: true },
            { key: 'kind', label: 'Kind', type: 'select', options: O.growthKind },
            { key: 'status', label: 'Status', type: 'select', options: O.progress },
            { key: 'date', label: 'Target date', type: 'date' },
            { key: 'next', label: 'Next small step' },
            { key: 'notes', label: 'Notes', type: 'textarea' },
          ],
        })));
  };
})();
