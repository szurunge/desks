// Pages: Today, Roadmap, Settings.
(function () {
  'use strict';
  const PA = window.PA;
  const h = PA.h, C = PA.calc, O = PA.opts, V = PA.views;
  const num = C.num;

  // ---------- quick setup ----------
  PA.openSetup = function () {
    const d = PA.store.data;
    PA.openForm({
      title: 'Quick setup',
      note: 'Rough numbers are fine. You can change everything later, and it all stays on this device.',
      fields: [
        { key: 'name', label: 'Your name' },
        { key: 'partnerName', label: 'Wife’s name' },
        { key: 'income', label: 'Your monthly take-home', type: 'money', min: 0 },
        { key: 'partnerIncome', label: 'Her monthly take-home', type: 'money', min: 0, hint: 'Leave blank if not earning now' },
        { key: 'monthlyExpenses', label: 'Rough monthly expenses', type: 'money', min: 0, hint: 'The budget page refines this later', full: true },
        { key: 'dueDate', label: 'Baby due date', type: 'date' },
        { key: 'lmp', label: 'Or: first day of last period', type: 'date', hint: 'Used only when the due date is blank' },
      ],
      values: Object.assign({}, d.profile, { dueDate: d.baby.dueDate, lmp: d.baby.lmp }),
      onSubmit: (v) => PA.update((dd) => {
        ['name', 'partnerName', 'income', 'partnerIncome', 'monthlyExpenses'].forEach((k) => { dd.profile[k] = v[k]; });
        dd.baby.dueDate = v.dueDate;
        dd.baby.lmp = v.lmp;
        dd.meta.setupDone = true;
      }),
    });
  };

  function setupCard() {
    return h('section', { class: 'card callout' },
      h('h2', { text: 'Start here' }),
      h('p', { text: 'Four numbers and one date bring this dashboard to life. After that, follow the roadmap one step at a time.' }),
      h('div', { class: 'row' },
        h('button', { class: 'btn primary', type: 'button', onclick: PA.openSetup }, 'Quick setup'),
        h('button', { class: 'btn-link', type: 'button', onclick: () => PA.update((dd) => { dd.meta.setupDone = true; }) }, 'Skip for now')));
  }

  // ---------- Today ----------
  V.today = function () {
    const d = PA.store.data;
    const now = new Date(), hr = now.getHours();
    const first = String(d.profile.name || '').trim().split(' ')[0];
    const greet = (hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening') + (first ? ', ' + first : '');
    const root = h('div', { class: 'page' },
      PA.pageHead(greet, now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })));
    if (!d.meta.setupDone) root.append(setupCard());
    const nudge = PA.backupNudge();
    if (nudge) root.append(nudge);
    const recur = PA.recurringCard(d);
    if (recur) root.append(recur);

    // Daily things first: coming up, habit ticks and tasks are one tap away on a phone.
    const up = C.upcoming(d, 30, PA.ui.home).slice(0, 7);
    const upCard = h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', { text: 'Next 30 days' }), PA.link('planner', 'Planner')),
      up.length
        ? h('div', { class: 'list' }, up.map((u) => PA.upcomingRow(u)))
        : h('p', { class: 'muted', text: 'Nothing due. Renewals, EMIs, appointments, house payments and tasks with dates show up here.' }));

    const todayLog = d.habitLog[PA.today()] || {};
    const habitCard = h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', { text: 'Today’s habits' }), PA.link('health', 'Health')),
      d.habits.length
        ? h('ul', { class: 'checklist' }, d.habits.map((hb) =>
            h('li', { class: todayLog[hb.id] ? 'done' : null }, h('label', null,
              h('input', { type: 'checkbox', checked: !!todayLog[hb.id], 'data-fid': 'th:' + hb.id,
                onchange: (e) => PA.toggleHabit(PA.today(), hb.id, e.target.checked) }),
              h('span', { class: 'check-text', text: hb.name })),
              h('span', { class: 'muted small', text: C.streak(d, hb.id) + ' day streak' }))))
        : h('p', { class: 'muted' }, 'No habits yet. ', PA.link('health', 'Pick a few to track.')));

    const open = PA.openTasks(d).slice(0, 5);
    const taskCard = h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', { text: 'Tasks' }), PA.link('planner', 'All tasks')),
      open.length ? h('div', null, open.map((t) => PA.taskRow(t, 'tt'))) : h('p', { class: 'muted', text: 'No open tasks.' }),
      PA.quickTask('today'));

    root.append(h('div', { class: 'grid cols-3' }, upCard, habitCard, taskCard));

    // score + next steps
    const sc = C.score(d);
    const next = C.nextSteps(d, 3);
    root.append(h('div', { class: 'grid cols-2' },
      h('section', { class: 'card hero' },
        h('div', { class: 'label', text: 'Readiness score' }),
        h('div', { class: 'value' }, String(sc.total), h('span', { class: 'unit', text: ' / 100' })),
        h('p', { class: 'note', text: 'A progress meter built from what you have entered here. It is not a credit score or a financial rating.' }),
        h('div', { class: 'meter-list' }, sc.areas.map((a) =>
          h('a', { class: 'meter-row', href: '#/' + a.page },
            h('span', { text: a.label }), PA.meter(a.score, { label: a.label }),
            h('span', { class: 'meter-val', text: Math.round(a.score * 100) + '%' }))))),
      h('section', { class: 'card' },
        h('div', { class: 'card-head' }, h('h2', { text: 'What to do next' }), PA.link('roadmap', 'Full roadmap')),
        next.length
          ? h('ol', { class: 'next' }, next.map((sp) =>
              h('li', null, h('a', { href: '#/' + sp.page },
                h('strong', { text: sp.text }),
                h('span', { class: 'muted', text: sp.stage + (sp.hint ? ' · ' + sp.hint : '') })))))
          : h('p', { text: 'Every roadmap step is done. Keep the weekly and monthly reviews going.' }))));

    // headline numbers
    const inc = C.income(d);
    const nw = C.assetsTotal(d) - C.debtTotal(d);
    const sr = C.savingsRate(d);
    const ef = C.efMonths(d);
    const p = C.pregnancy(d);
    let babyTile;
    if (!p) {
      babyTile = PA.stat({ label: 'Baby', value: '—', sub: PA.link('baby', 'Add the due date') });
    } else if (p.born) {
      babyTile = PA.stat({ label: 'Baby’s age', value: String(Math.floor(p.ageDays / 7)), unit: ' weeks', sub: 'Born ' + PA.fmtDate(p.birthDate) });
    } else {
      babyTile = PA.stat({
        label: 'Pregnancy', value: 'Week ' + p.week, unit: ' + ' + p.day + ' days',
        meter: p.gest / 280, meterOpts: { label: 'Pregnancy progress' },
        sub: p.daysLeft >= 0 ? p.daysLeft + ' days to go · due ' + PA.fmtDate(p.due) : 'Due date was ' + PA.fmtDate(p.due),
      });
    }
    root.append(h('div', { class: 'grid cols-4' },
      PA.stat({ label: 'Net worth', value: d.assets.length || d.loans.length ? PA.money(nw, true) : '—',
        sub: d.assets.length ? 'Assets ' + PA.money(C.assetsTotal(d), true) + ' · loans ' + PA.money(C.debtTotal(d), true) : PA.link('networth', 'List what you own') }),
      PA.stat({ label: 'Planned savings rate', value: sr == null ? '—' : PA.pct(sr),
        sub: sr == null ? PA.link(inc ? 'money' : 'settings', inc ? 'Set a budget' : 'Add your income') : 'Target ' + d.settings.savingsTarget + '% of income' }),
      PA.stat({ label: 'Emergency fund', value: ef == null ? '—' : PA.fix(ef), unit: ef == null ? null : ' months',
        meter: ef == null ? null : ef / (num(d.settings.efMonths) || 6), meterOpts: { label: 'Emergency fund against target' },
        sub: ef == null ? PA.link('networth', 'Mark your emergency accounts') : PA.money(C.emergencyFund(d), true) + ' · target ' + d.settings.efMonths + ' months' }),
      babyTile));

    return root;
  };

  PA.upcomingRow = function (u) {
    const chip = u.days < 0 ? PA.chip('critical', 'Overdue ' + -u.days + 'd')
      : u.days <= 3 ? PA.chip('warning', PA.relDays(u.days))
      : h('span', { class: 'muted small', text: PA.relDays(u.days) });
    return h('a', { class: 'list-row', href: u.href || '#/' + u.page },
      h('span', { class: 'list-main' }, h('span', { class: 'list-title', text: u.title }),
        h('span', { class: 'muted', text: u.kind + ' · ' + PA.fmtDate(u.date, { year: undefined }) })),
      chip);
  };

  // ---------- recurring entries (A7.2) ----------
  // One tap adds this month's rent, EMIs, SIPs, premiums and subscriptions.
  PA.addRecurring = function (mk) {
    let n = 0;
    PA.update((dd) => { const add = C.recurringEntries(dd, mk); n = add.length; dd.transactions.push(...add); });
    PA.toast(n === 1 ? 'Added 1 entry.' : 'Added ' + n + ' entries.');
  };
  PA.recurringCard = function (d) {
    if (PA.readOnly) return null;
    const mk = PA.today().slice(0, 7);
    const due = C.recurringDue(d, mk);
    if (!due.length) return null;
    const total = due.reduce((a, r) => a + num(r.amount), 0);
    return h('section', { class: 'card callout' },
      h('div', { class: 'card-head' }, h('h2', { text: PA.fmtMonth(mk, true) + ': recurring entries' }), PA.link('money', 'Edit the list')),
      h('p', { class: 'muted', text: due.map((r) => r.name || 'Entry').join(', ') + ' · ' + PA.money(total) + ' in all' }),
      h('button', { class: 'btn primary', type: 'button', onclick: () => PA.addRecurring(mk) },
        'Add this month’s ' + (due.length === 1 ? 'recurring entry' : due.length + ' recurring entries')));
  };

  // ---------- phone calendar (A7.1) ----------
  // A button that saves the chosen dates as a .ics file; the phone's calendar imports it
  // and gives the reminders. kinds: see PA.calc.calendarEvents.
  PA.calButton = function (kinds, label, filename) {
    return h('button', { class: 'btn', type: 'button', onclick: () => {
      const events = C.calendarEvents(PA.store.data, kinds);
      if (!events.length) { PA.toast('No dates to add yet.'); return; }
      PA.ics(events, filename);
    } }, label || 'Add to calendar');
  };

  // ---------- search (shared/search.js) ----------
  // What the search box looks through, and where a hit takes you.
  const show = (page, ui) => () => { Object.assign(PA.ui, ui || {}); PA.go(page); PA.render(); };
  const taxName = (x) => x.text || (PA.seed.taxPapers.find((p) => p[0] === x.key) || [])[1] || 'Tax paper';
  PA.lifeSearch = [
    {
      label: 'Spending', rows: (d) => d.transactions.slice().sort((a, b) => (a.date < b.date ? 1 : -1)),
      title: (t) => t.note || PA.optLabel(PA.store.data.budget.map((b) => [b.id, b.name]), t.cat) || 'Uncategorised',
      sub: (t) => PA.fmtDate(t.date) + ' · ' + PA.money(t.amount),
      text: (t) => { const b = PA.store.data.budget.find((x) => x.id === t.cat); return [t.note, b && b.name, t.amount, t.date, PA.fmtDate(t.date)]; },
      open: (t) => { const m = String(t.date || '').slice(0, 7); show('money', { month: m && m !== PA.today().slice(0, 7) ? m : null })(); },
    },
    {
      label: 'Insurance', rows: (d) => d.policies,
      title: (p) => (p.insurer || '') + (p.plan ? ' · ' + p.plan : ''),
      sub: (p) => PA.optLabel(O.policyType, p.type) + (p.renewal ? ' · renews ' + PA.fmtDate(p.renewal) : ''),
      text: (p) => [p.insurer, p.plan, PA.optLabel(O.policyType, p.type), p.covers, p.nominee, p.ref, p.notes],
      open: show('insurance'),
    },
    {
      label: 'Documents', rows: (d) => d.documents,
      title: (x) => x.name, sub: (x) => x.where || PA.optLabel(O.docStatus, x.status),
      text: (x) => [x.name, x.where, x.notes, PA.optLabel(O.docCat, x.cat)].concat((x.files || []).map((id) => (PA.files.meta(id) || {}).name)),
      open: () => show('vault', { tabs: Object.assign(PA.ui.tabs || {}, { vault: 'docs' }) })(),
    },
    {
      label: 'Links', rows: (d) => d.links,
      title: (l) => l.title, sub: (l) => l.note || l.url,
      text: (l) => [l.title, l.url, l.note, PA.optLabel(O.linkCat, l.cat)],
      open: () => show('vault', { tabs: Object.assign(PA.ui.tabs || {}, { vault: 'links' }) })(),
    },
    {
      label: 'Notes', rows: (d) => d.notes,
      title: (n) => n.title, sub: (n) => String(n.body || '').slice(0, 80),
      text: (n) => [n.title, n.body],
      open: () => show('vault', { tabs: Object.assign(PA.ui.tabs || {}, { vault: 'notes' }) })(),
    },
    {
      label: 'Tax papers', rows: (d) => d.taxItems.filter((x) => x.done || x.note || (x.files || []).length || x.custom),
      title: (x) => taxName(x), sub: (x) => 'FY ' + x.fy + (x.done ? ' · collected' : ''),
      text: (x) => [taxName(x), x.note, x.fy].concat((x.files || []).map((id) => (PA.files.meta(id) || {}).name)),
      open: () => { PA.ui.tabs = PA.ui.tabs || {}; PA.ui.tabs.vault = 'tax'; PA.go('vault'); PA.render(); },
    },
    {
      label: 'Tasks', rows: (d) => d.tasks,
      title: (t) => t.title, sub: (t) => (t.done ? 'Done' : 'Open') + (t.due ? ' · due ' + PA.fmtDate(t.due) : ''),
      text: (t) => [t.title, t.notes, PA.optLabel(O.area, t.area)],
      open: show('planner'),
    },
  ];

  // ---------- Roadmap ----------
  V.roadmap = function () {
    const d = PA.store.data;
    const stages = C.roadmap(d);
    const done = stages.reduce((a, st) => a + st.done, 0);
    const total = stages.reduce((a, st) => a + st.total, 0);
    const root = h('div', { class: 'page' },
      PA.pageHead('Roadmap', 'Work from top to bottom. Steps marked “auto” tick themselves when your data shows they are done.'),
      h('section', { class: 'card' },
        h('div', { class: 'card-head' }, h('h2', { text: done + ' of ' + total + ' steps done' }),
          h('span', { class: 'muted', text: stages.filter((st) => st.complete).length + ' of ' + stages.length + ' stages complete' })),
        PA.meter(total ? done / total : 0, { label: 'Roadmap progress' })));

    stages.forEach((st, i) => {
      root.append(h('section', { class: 'card stage' + (st.current ? ' current' : '') },
        h('div', { class: 'card-head' },
          h('h2', null, i + 1 + '. ' + st.title, st.current ? PA.chip('info', 'You are here') : st.complete ? PA.chip('good', 'Done') : null),
          h('span', { class: 'muted', text: st.done + ' of ' + st.total })),
        h('p', { class: 'muted', text: st.why }),
        h('ul', { class: 'checklist' }, st.steps.map((sp) =>
          h('li', { class: sp.done ? 'done' : null },
            h('label', null,
              h('input', { type: 'checkbox', checked: sp.done, disabled: sp.auto, 'data-fid': 'rm:' + sp.id,
                onchange: (e) => PA.update((dd) => { if (e.target.checked) dd.roadmap[sp.id] = PA.today(); else delete dd.roadmap[sp.id]; }) }),
              h('span', { class: 'check-text' }, sp.text, sp.hint ? h('span', { class: 'check-hint', text: sp.hint }) : null)),
            sp.auto ? h('span', { class: 'tag', text: 'auto' }) : null,
            h('a', { class: 'link small', href: '#/' + sp.page, text: 'Open' }))))));
    });
    root.append(PA.note('This order is the common “protect first, then clear costly debt, then invest” sequence. It is general guidance, not advice from a licensed adviser. For product choices, talk to a SEBI-registered investment adviser or a qualified insurance adviser.'));
    return root;
  };

  // ---------- Settings ----------
  const kv = (pairs) => h('dl', { class: 'kv' }, pairs.map((p) => [h('dt', { text: p[0] }), h('dd', null, p[1] == null || p[1] === '' ? h('span', { class: 'muted', text: 'Not set' }) : p[1])]));

  V.settings = function () {
    const d = PA.store.data, P = d.profile, S = d.settings;
    const money = (v) => (v == null || v === '' ? null : PA.money(v));

    const editProfile = () => PA.openForm({
      title: 'You and your family',
      fields: [
        { key: 'name', label: 'Your name' }, { key: 'partnerName', label: 'Wife’s name' },
        { key: 'dob', label: 'Your date of birth', type: 'date' }, { key: 'city', label: 'City' },
        { key: 'income', label: 'Your monthly take-home', type: 'money', min: 0 },
        { key: 'partnerIncome', label: 'Her monthly take-home', type: 'money', min: 0 },
        { key: 'otherIncome', label: 'Other monthly income', type: 'money', min: 0, hint: 'Rent, interest, freelance' },
        { key: 'monthlyExpenses', label: 'Rough monthly expenses', type: 'money', min: 0, hint: 'Used until a budget is set' },
      ],
      values: P,
      onSubmit: (v) => PA.update((dd) => { Object.assign(dd.profile, v); dd.meta.setupDone = true; }),
    });

    const editRules = () => PA.openForm({
      title: 'Targets and assumptions',
      note: 'These start as common rules of thumb. Change them to fit your situation. They are not professional advice.',
      fields: [
        { key: 'efMonths', label: 'Emergency fund target (months of expenses)', type: 'number', min: 1 },
        { key: 'savingsTarget', label: 'Savings target (% of income)', type: 'percent', min: 0, max: 100 },
        { key: 'termMultiple', label: 'Life cover target (× your yearly income)', type: 'number', min: 0 },
        { key: 'healthTarget', label: 'Health cover target (amount)', type: 'money', min: 0, hint: 'Leave blank if you have not decided' },
        { key: 'emiLimit', label: 'EMI limit (% of income)', type: 'percent', min: 0, max: 100 },
        { key: 'highRate', label: '“High interest” means above (% a year)', type: 'percent', min: 0 },
        { key: 'inflation', label: 'Assumed inflation (% a year)', type: 'percent', min: 0 },
        { key: 'expectedReturn', label: 'Assumed investment return (% a year)', type: 'percent', min: 0, hint: 'Your assumption, not a prediction' },
        { key: 'currency', label: 'Currency', type: 'select', options: O.currency },
      ],
      values: S,
      onSubmit: (v) => PA.update((dd) => {
        for (const k in v) if (v[k] != null && v[k] !== '' || k === 'healthTarget') dd.settings[k] = v[k];
      }),
    });

    return h('div', { class: 'page' },
      PA.pageHead('Settings', 'Your details, the targets the dashboard measures against, and your data.'),
      h('div', { class: 'grid cols-2' },
        PA.cardWith('You and your family', h('button', { class: 'btn', type: 'button', onclick: editProfile }, 'Edit'),
          kv([['Your name', P.name], ['Wife’s name', P.partnerName], ['Date of birth', PA.fmtDate(P.dob)], ['City', P.city],
            ['Your monthly take-home', money(P.income)], ['Her monthly take-home', money(P.partnerIncome)],
            ['Other monthly income', money(P.otherIncome)], ['Rough monthly expenses', money(P.monthlyExpenses)]])),
        PA.cardWith('Targets and assumptions', h('button', { class: 'btn', type: 'button', onclick: editRules }, 'Edit'),
          kv([['Emergency fund target', S.efMonths + ' months of expenses'], ['Savings target', S.savingsTarget + '% of income'],
            ['Life cover target', S.termMultiple + '× yearly income'], ['Health cover target', money(S.healthTarget)],
            ['EMI limit', S.emiLimit + '% of income'], ['High interest above', S.highRate + '% a year'],
            ['Assumed inflation', S.inflation + '% a year'], ['Assumed return', S.expectedReturn + '% a year'], ['Currency', S.currency]]),
          PA.note('Common rules of thumb, used only as starting points for the meters and calculators.'))),
      PA.syncCard ? PA.syncCard() : null,
      PA.dataCard(),
      PA.note('Do not store passwords, PINs, OTPs, full card numbers or full account numbers here. Note where a document is kept, not its secrets.'),
      PA.card('About this dashboard',
        h('p', { text: 'Life Desk is a personal tracker and planner. Its calculators use standard formulas and the assumptions you set above.' }),
        PA.note('It does not give investment, tax, insurance, legal or medical advice. For decisions on specific products, talk to a registered adviser; for health and pregnancy questions, follow your doctor.')));
  };
})();
