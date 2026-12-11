// Pages: Budget & spending, Net worth, Loans, Insurance, Goals & investing.
(function () {
  'use strict';
  const PA = window.PA;
  const h = PA.h, C = PA.calc, O = PA.opts, V = PA.views;
  const num = C.num, sum = C.sum;
  const dash = '—';

  // ---------- quick "add spending" (the phone's floating + button) ----------
  // The last category used is a setting of this device only, kept outside the data.
  const LAST_CAT = 'pa-life-lastCat';
  const lastCat = () => { try { return PA.ui.lastCat || localStorage.getItem(LAST_CAT) || ''; } catch (e) { return PA.ui.lastCat || ''; } };
  const rememberCat = (id) => { PA.ui.lastCat = id; try { localStorage.setItem(LAST_CAT, id); } catch (e) { /* private mode */ } };
  const txFields = (catOptions) => [
    { key: 'amount', label: 'Amount', type: 'money', min: 0, required: true },
    { key: 'cat', label: 'Category', type: 'select', options: catOptions },
    { key: 'date', label: 'Date', type: 'date', required: true },
    { key: 'note', label: 'Note' },
    { key: 'files', label: 'Receipt (optional)', type: 'files', kind: 'receipt' },
  ];
  PA.addSpending = function () {
    const d = PA.store.data;
    const catOptions = [['', 'Uncategorised']].concat(d.budget.map((b) => [b.id, b.name]));
    const last = lastCat();
    PA.openForm({
      title: 'Add spending',
      fields: txFields(catOptions),
      values: { date: PA.today(), cat: d.budget.some((b) => b.id === last) ? last : '', files: [] },
      submitLabel: 'Add',
      validate: (v) => (num(v.amount) > 0 ? null : 'Type the amount.'),
      onSubmit: (v) => {
        rememberCat(v.cat);
        PA.update((dd) => dd.transactions.push({ id: PA.uid(), date: v.date || PA.today(), cat: v.cat, amount: v.amount, note: v.note, files: v.files }));
        if (PA.toast) PA.toast('Added ' + PA.money(v.amount) + (v.cat ? ' · ' + PA.optLabel(catOptions, v.cat) : ''));
      },
    });
  };

  // ---------- the home, from Property Desk (platform.md 9) ----------
  // PA.ui.home is Property Desk's summary, read by app.js (shared/peek.js). Read-only here.
  const PROPERTY = '../property/';
  PA.homeCard = function (d, where) {
    const home = PA.ui.home;
    const L = C.homeLink(d, home);
    if (!L) return null;
    const loan = home.loan;
    const pos = home.possession || {};
    const rows = [
      ['Total cost', num(home.totalCost) ? PA.money(home.totalCost) : null],
      ['Paid so far', PA.money(L.paid) + (home.paidPct != null ? ' (' + home.paidPct + '%)' : '')],
      loan ? ['Home loan owed', PA.money(L.loanBalance) + ' (estimate)'] : null,
      loan && L.monthly ? [loan.phase === 'emi' ? 'EMI' : 'Pre-EMI interest', PA.money(L.monthly) + ' a month'] : null,
      home.nextDemand ? ['Next payment', (home.nextDemand.name || '') + (num(home.nextDemand.amount) ? ' · ' + PA.money(home.nextDemand.amount) : '') + (home.nextDemand.due ? ' · ' + PA.fmtDate(home.nextDemand.due) : '')] : null,
      pos.received ? ['Possession', 'Received ' + PA.fmtDate(pos.received)] : pos.expected || pos.promised ? ['Possession expected', PA.fmtDate(pos.expected || pos.promised)] : null,
    ].filter((r) => r && r[1]);
    const extra = [];
    if (where === 'networth' && L.netWorthWithHome != null) {
      extra.push(h('p', null, h('strong', { text: 'Net worth with the home: ' + PA.money(L.netWorthWithHome, true) }),
        h('span', { class: 'muted', text: ' · the home counts as what is paid so far (' + PA.money(L.paid, true) + ') minus its loan.' })));
    }
    if (where === 'loans' && L.emiWithHome != null && L.monthly) {
      extra.push(h('p', null, h('strong', { text: 'All EMIs with the home: ' + PA.money(L.emiWithHome) + ' a month' }),
        L.emiShareWithHome != null ? h('span', { class: 'muted', text: ' · ' + PA.pct(L.emiShareWithHome) + ' of income (your limit: ' + d.settings.emiLimit + '%)' }) : null));
    }
    if (L.twice) {
      const what = [L.loanTwice ? 'a home loan on the Loans page' : null, L.assetTwice ? 'a “Property” entry on this Net worth page' : null].filter(Boolean).join(' and ');
      extra.push(h('p', null, PA.chip('warning', 'Counted twice?'),
        h('span', { text: ' Property Desk already tracks the home, and Life Desk also has ' + what + '. Remove that entry here so the home is counted once; the figures above then include it.' })));
    }
    return h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', { text: 'From Property Desk' + (home.name ? ': ' + home.name : '') }),
        h('a', { class: 'link', href: PROPERTY, text: 'Open Property Desk' })),
      h('dl', { class: 'kv' }, rows.map((r) => [h('dt', { text: r[0] }), h('dd', { text: r[1] })])),
      extra,
      PA.note('Read from Property Desk on this device' + (home.asOf ? ', as of ' + PA.fmtDate(home.asOf) : '') + '. Change these figures there, not here.'));
  };

  // ---------- Budget & spending ----------
  V.money = function () {
    const d = PA.store.data;
    const thisMonth = PA.today().slice(0, 7);
    const mk = PA.ui.month || thisMonth;
    const setMonth = (m) => { PA.ui.month = m === thisMonth ? null : m; PA.render(); };

    const income = C.income(d);
    const planned = C.plannedByType(d);
    const plannedSpend = planned.need + planned.want;
    const cat = {};
    d.budget.forEach((b) => { cat[b.id] = b; });
    const spentBy = {};
    let spent = 0, moved = 0;
    C.txInMonth(d, mk).forEach((t) => {
      const b = cat[t.cat], a = num(t.amount), key = b ? b.id : '';
      spentBy[key] = (spentBy[key] || 0) + a;
      if (b && b.type === 'saving') moved += a; else spent += a;
    });
    const catName = (id) => (cat[id] ? cat[id].name : 'Uncategorised');
    const catOptions = [['', 'Uncategorised']].concat(d.budget.map((b) => [b.id, b.name]));

    const root = h('div', { class: 'page' },
      PA.pageHead('Budget & spending', 'Plan the month, then log what actually goes out.'),
      h('div', { class: 'filters' },
        h('button', { class: 'btn', type: 'button', 'aria-label': 'Previous month', 'data-fid': 'm-prev', onclick: () => setMonth(PA.shiftMonth(mk, -1)) }, '‹'),
        h('span', { class: 'period', text: PA.fmtMonth(mk, true) }),
        h('button', { class: 'btn', type: 'button', 'aria-label': 'Next month', 'data-fid': 'm-next', onclick: () => setMonth(PA.shiftMonth(mk, 1)) }, '›'),
        mk !== thisMonth ? h('button', { class: 'btn-link', type: 'button', onclick: () => setMonth(thisMonth) }, 'Back to this month') : null));

    root.append(h('div', { class: 'grid cols-4' },
      PA.stat({ label: 'Monthly income', value: income ? PA.money(income) : dash,
        sub: income ? 'Take-home, set in Settings' : PA.link('settings', 'Add your income') }),
      PA.stat({ label: 'Planned spending', value: plannedSpend ? PA.money(plannedSpend) : dash,
        sub: income && plannedSpend ? PA.pct(plannedSpend / income) + ' of income' : 'Needs + wants in the plan below' }),
      PA.stat({ label: 'Spent in ' + PA.fmtMonth(mk), value: PA.money(spent),
        meter: plannedSpend ? spent / plannedSpend : null,
        meterOpts: { status: spent > plannedSpend ? 'critical' : null, label: 'Spent against plan' },
        sub: !plannedSpend ? 'No plan to compare with yet'
          : spent <= plannedSpend ? PA.money(plannedSpend - spent) + ' left in the plan' : PA.money(spent - plannedSpend) + ' over the plan' }),
      PA.stat({ label: 'Planned saving', value: income && plannedSpend ? PA.money(income - plannedSpend) : dash,
        sub: income && plannedSpend ? PA.pct((income - plannedSpend) / income) + ' of income · target ' + d.settings.savingsTarget + '%'
          : 'Income minus planned spending' })));

    // plan
    const order = { need: 0, want: 1, saving: 2 };
    const planCard = PA.card('Monthly plan',
      PA.crud({
        id: 'budget', noun: 'category', rows: d.budget,
        sort: (a, b) => order[a.type] - order[b.type] || num(b.planned) - num(a.planned),
        empty: 'No budget yet. Start from a ready list and fill in your amounts, or add your own categories.',
        extra: d.budget.length ? null : h('button', { class: 'btn primary', type: 'button',
          onclick: () => PA.update((dd) => PA.seed.budget.forEach((b) => dd.budget.push({ id: PA.uid(), name: b[0], type: b[1], planned: null }))) },
          'Use starter categories'),
        columns: [
          { label: 'Category', get: (r) => r.name },
          { label: 'Type', get: (r) => PA.optLabel(O.budgetType, r.type) },
          { label: 'Planned', num: true, get: (r) => (r.planned == null ? null : PA.money(r.planned)) },
          { label: 'In ' + PA.fmtMonth(mk), num: true, get: (r) => PA.money(spentBy[r.id] || 0) },
          { label: 'Used', get: (r) => (num(r.planned)
              ? PA.meter((spentBy[r.id] || 0) / r.planned, { label: r.name + ' used',
                  status: r.type !== 'saving' && (spentBy[r.id] || 0) > r.planned ? 'critical' : null })
              : null) },
        ],
        fields: [
          { key: 'name', label: 'Category', required: true },
          { key: 'type', label: 'Type', type: 'select', options: O.budgetType },
          { key: 'planned', label: 'Planned per month', type: 'money', min: 0, full: true },
        ],
      }));

    const unplanned = income - plannedSpend - planned.saving;
    const splitCard = PA.card('How the plan splits your income',
      PA.segBar([
        { name: 'Needs', slot: 1, value: planned.need },
        { name: 'Wants', slot: 2, value: planned.want },
        { name: 'Saving & investing', slot: 3, value: planned.saving },
        { name: 'Not planned yet', neutral: true, value: Math.max(0, unplanned) },
      ], { fmt: (v) => PA.money(v), label: 'Plan split', empty: 'Add planned amounts to see the split.' }),
      income && unplanned < 0 ? h('p', null, PA.chip('critical', 'Plan is ' + PA.money(-unplanned) + ' more than income')) : null,
      PA.note('A common starting point is about 50% needs, 30% wants and 20% saving. With a baby on the way, your own split may need to look different.'));
    root.append(planCard);
    const L = C.homeLink(d, PA.ui.home);
    if (L && L.own6 > 0) {
      const nd = PA.ui.home.nextDemand;
      root.append(PA.card('House payments ahead',
        h('p', null, h('strong', { text: PA.money(L.own6) }), h('span', { text: ' of your own money is needed for the home in the next 6 months (about ' + PA.money(L.own6 / 6) + ' a month).' })),
        nd ? h('p', { class: 'muted', text: 'Next: ' + (nd.name || 'payment') + (num(nd.amount) ? ' · ' + PA.money(nd.amount) : '') + (nd.due ? ' · ' + PA.fmtDate(nd.due) : '') }) : null,
        h('a', { class: 'link', href: PROPERTY + '#/payments', text: 'See the plan in Property Desk' }),
        PA.note('From Property Desk. Keep this money aside in savings so the budget above does not spend it.')));
    }

    // spending
    const fDate = h('input', { type: 'date', value: mk === thisMonth ? PA.today() : mk + '-01', 'aria-label': 'Date' });
    const fCat = h('select', { 'aria-label': 'Category', value: cat[lastCat()] ? lastCat() : '' },
      catOptions.map((op) => h('option', { value: op[0] }, op[1])));
    const fAmt = h('input', { type: 'number', min: 0, step: 'any', inputmode: 'decimal', placeholder: 'Amount', 'aria-label': 'Amount', 'data-fid': 'qa-amt' });
    const fNote = h('input', { type: 'text', placeholder: 'Note (optional)', 'aria-label': 'Note' });
    const quick = h('form', { class: 'quick',
      onsubmit: (e) => {
        e.preventDefault();
        const a = Number(fAmt.value);
        if (!a) { fAmt.focus(); return; }
        rememberCat(fCat.value);
        fAmt.focus();
        PA.update((dd) => dd.transactions.push({ id: PA.uid(), date: fDate.value || PA.today(), cat: fCat.value, amount: a, note: fNote.value.trim(), files: [] }));
      } }, fDate, fCat, fAmt, fNote, h('button', { class: 'btn primary', type: 'submit' }, 'Add'));

    // recurring entries (A7.2)
    const dueNow = C.recurringDue(d, mk);
    const suggest = () => PA.update((dd) => {
      const has = (src) => dd.recurring.some((r) => r.src === src);
      const catLike = (re) => { const b = dd.budget.find((x) => re.test(x.name)); return b ? b.id : ''; };
      dd.loans.forEach((l) => { if (num(l.emi) && num(l.outstanding) > 0 && !has('loan:' + l.id)) dd.recurring.push({ id: PA.uid(), src: 'loan:' + l.id, name: /emi/i.test(l.name || '') ? l.name : (l.name || 'Loan') + ' EMI', amount: num(l.emi), day: num(l.dueDay) || 5, cat: catLike(/emi|loan/i), active: true }); });
      // EPF comes out of the salary before take-home, so it is not an entry here.
      dd.assets.forEach((a) => { if (num(a.monthly) && !/\bEPF\b|provident/i.test(a.name || '') && !has('asset:' + a.id)) dd.recurring.push({ id: PA.uid(), src: 'asset:' + a.id, name: a.name || 'Investment', amount: num(a.monthly), day: 5, cat: catLike(/invest|sip|saving/i), active: true }); });
      dd.policies.forEach((p) => { if (p.freq === 'monthly' && num(p.premium) && !has('policy:' + p.id)) dd.recurring.push({ id: PA.uid(), src: 'policy:' + p.id, name: (p.insurer || 'Insurance') + ' premium', amount: num(p.premium), day: p.renewal ? Number(p.renewal.slice(8)) : 1, cat: catLike(/insurance|premium/i), active: true }); });
    });
    const recurCard = PA.card('Recurring entries',
      h('p', { class: 'muted', text: 'Rent, EMIs, SIPs, premiums and subscriptions that repeat every month. One tap adds them for the month, here or on Today.' }),
      PA.crud({
        id: 'recurring', noun: 'recurring entry', rows: d.recurring,
        sort: (a, b) => num(a.day) - num(b.day),
        empty: 'No recurring entries yet.',
        defaults: { day: 1, cat: '', active: true },
        extra: [
          dueNow.length && !PA.readOnly ? h('button', { class: 'btn primary', type: 'button', onclick: () => PA.addRecurring(mk) }, 'Add ' + PA.fmtMonth(mk) + '’s ' + dueNow.length + ' entries') : null,
          PA.readOnly ? null : h('button', { class: 'btn', type: 'button', onclick: suggest }, 'Suggest from loans, SIPs and premiums'),
        ],
        columns: [
          { label: 'Name', get: (r) => r.name },
          { label: 'Day', num: true, get: (r) => String(r.day || 1) },
          { label: 'Category', get: (r) => catName(r.cat) },
          { label: 'Amount', num: true, get: (r) => PA.money(r.amount) },
          { label: PA.fmtMonth(mk), get: (r) => (r.active === false ? h('span', { class: 'muted', text: 'Paused' }) : d.transactions.some((t) => t.id === C.recurId(r, mk)) ? PA.chip('good', 'Added') : h('span', { class: 'muted', text: 'Not yet' })) },
        ],
        fields: [
          { key: 'name', label: 'Name', required: true, placeholder: 'e.g. Rent, Car EMI, Index fund SIP', full: true },
          { key: 'amount', label: 'Amount', type: 'money', min: 0, required: true },
          { key: 'day', label: 'Day of the month', type: 'number', min: 1, max: 31, step: 1 },
          { key: 'cat', label: 'Category', type: 'select', options: catOptions },
          { key: 'active', label: 'Active', type: 'checkbox', hint: 'untick to pause it' },
        ],
      }));

    // spending export (A7.7): a CSV for a spreadsheet or the CA
    const exportCsv = (period, name) => {
      const rows = C.txInPeriod(d, period);
      if (!rows.length) { PA.toast('Nothing logged for that period.'); return; }
      PA.csv(rows, C.spendingColumns(d), 'spending-' + name + '.csv');
    };
    const thisYear = mk.slice(0, 4);
    const fyStart = Number(mk.slice(5) >= '04' ? thisYear : Number(thisYear) - 1);
    const exportRow = h('div', { class: 'row' },
      h('button', { class: 'btn small', type: 'button', onclick: () => exportCsv(mk, mk) }, 'Export ' + PA.fmtMonth(mk) + ' (CSV)'),
      h('button', { class: 'btn small', type: 'button', onclick: () => exportCsv('fy:' + fyStart, 'fy-' + fyStart + '-' + String((fyStart + 1) % 100).padStart(2, '0')) }, 'Export this financial year (CSV)'),
      h('button', { class: 'btn small', type: 'button', onclick: () => exportCsv(thisYear, thisYear) }, 'Export ' + thisYear + ' (CSV)'));

    const bars = Object.keys(spentBy).map((id) => ({ label: catName(id), value: spentBy[id] })).sort((a, b) => b.value - a.value);
    root.append(
      PA.card('Log spending', quick,
        PA.crud({
          id: 'tx', noun: 'entry', rows: d.transactions, limit: 10,
          filter: (t) => String(t.date || '').slice(0, 7) === mk,
          sort: (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0),
          empty: 'Nothing logged for ' + PA.fmtMonth(mk, true) + ' yet.',
          defaults: () => ({ date: PA.today(), cat: '', files: [] }),
          columns: [
            { label: 'Date', get: (r) => PA.fmtDate(r.date, { year: undefined }) },
            { label: 'Category', get: (r) => catName(r.cat) },
            { label: 'Note', get: (r) => r.note },
            { label: 'Receipt', get: (r) => PA.files.chips(r.files) },
            { label: 'Amount', num: true, get: (r) => PA.money(r.amount) },
          ],
          fields: txFields(catOptions),
        }),
        exportRow),
      recurCard,
      h('div', { class: 'grid cols-2' },
        PA.card('Where it went in ' + PA.fmtMonth(mk, true),
          bars.length ? PA.hbars(bars, { fmt: (v) => PA.money(v) }) : h('p', { class: 'muted', text: 'Log a few entries to see the biggest categories.' }),
          moved ? PA.note(PA.money(moved) + ' of this went into saving and investing categories.') : null),
        splitCard));
    return root;
  };

  // ---------- Net worth ----------
  V.networth = function () {
    const d = PA.store.data;
    const assets = C.assetsTotal(d), debt = C.debtTotal(d), nw = assets - debt;
    const mk = PA.today().slice(0, 7);
    const snaps = d.snapshots.slice().sort((a, b) => (a.month < b.month ? -1 : 1));
    const prev = snaps.filter((sn) => sn.month < mk).pop();
    const change = prev ? nw - (num(prev.assets) - num(prev.debt)) : null;
    const ef = C.efMonths(d);
    const has = d.assets.length || d.loans.length;

    const root = h('div', { class: 'page' },
      PA.pageHead('Net worth', 'Everything you own minus everything you owe.'),
      h('div', { class: 'grid cols-4' },
        PA.stat({ label: 'Net worth', value: has ? PA.money(nw, true) : dash,
          sub: change == null ? 'Save a snapshot each month to see the change' : (change >= 0 ? 'Up ' : 'Down ') + PA.money(Math.abs(change), true) + ' since ' + PA.fmtMonth(prev.month) }),
        PA.stat({ label: 'You own', value: d.assets.length ? PA.money(assets, true) : dash, sub: d.assets.length + ' entries' }),
        PA.stat({ label: 'You owe', value: d.loans.length ? PA.money(debt, true) : dash, sub: PA.link('loans', d.loans.length ? d.loans.length + ' loans' : 'Add loans') }),
        PA.stat({ label: 'Emergency fund', value: PA.money(C.emergencyFund(d), true),
          meter: ef == null ? null : ef / (num(d.settings.efMonths) || 6), meterOpts: { label: 'Emergency fund against target' },
          sub: ef == null ? 'Tick “emergency fund” on the accounts that hold it' : PA.fix(ef) + ' of ' + d.settings.efMonths + ' months of expenses' })));
    const homeNw = PA.homeCard(d, 'networth');
    if (homeNw) root.append(homeNw);

    root.append(PA.card('What you own',
      PA.segBar(C.allocation(d), { fmt: (v) => PA.money(v, true), label: 'Assets by type', empty: 'Add what you own to see how it is spread.' }),
      PA.crud({
        id: 'assets', noun: 'asset', rows: d.assets,
        sort: (a, b) => num(b.value) - num(a.value),
        empty: 'Start with bank balances, deposits and EPF. Add investments, gold and property after.',
        columns: [
          { label: 'Name', get: (r) => r.name },
          { label: 'Type', get: (r) => PA.optLabel(O.assetClass, r.cls) },
          { label: 'Value now', num: true, get: (r) => PA.money(r.value) },
          { label: 'Added monthly', num: true, get: (r) => (num(r.monthly) ? PA.money(r.monthly) : null) },
          { label: 'Emergency fund', get: (r) => (r.emergency ? PA.chip('good', 'Yes') : null) },
        ],
        fields: [
          { key: 'name', label: 'Name', required: true, placeholder: 'e.g. Salary account' },
          { key: 'cls', label: 'Type', type: 'select', options: O.assetClass },
          { key: 'value', label: 'Value now', type: 'money', min: 0, required: true },
          { key: 'monthly', label: 'Added every month', type: 'money', min: 0, hint: 'SIP, RD, EPF contribution' },
          { key: 'emergency', label: 'Counts as emergency fund', type: 'checkbox', hint: 'money you can reach within a day or two' },
          { key: 'where', label: 'Bank or platform', placeholder: 'e.g. SBI, Zerodha, EPFO' },
          { key: 'last4', label: 'Account no. (last 4 digits only)', inputmode: 'numeric', placeholder: '1234' },
          { key: 'nominee', label: 'Nominee', hint: 'Shown in the Family file; blank ones are listed there' },
          { key: 'notes', label: 'Notes', type: 'textarea', hint: 'Where it is held. No full account numbers or passwords.' },
        ],
        validate: PA.checkLast4,
      })));

    // trend
    const saveSnap = () => PA.update((dd) => {
      const rec = { id: 'snap-' + mk, month: mk, assets, debt }; // one snapshot per month, same id on every device
      const i = dd.snapshots.findIndex((sn) => sn.month === mk);
      if (i >= 0) dd.snapshots[i] = rec; else dd.snapshots.push(rec);
    });
    const hasNow = snaps.some((sn) => sn.month === mk);
    const trend = h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', { text: 'Net worth over time' }),
        h('button', { class: 'btn', type: 'button', onclick: saveSnap }, (hasNow ? 'Update ' : 'Save ') + PA.fmtMonth(mk) + ' snapshot')));
    if (snaps.length >= 2) {
      trend.append(PA.lineChart({
        label: 'Net worth by month',
        series: [{ name: 'Net worth', color: 'var(--series-1)', points: snaps.map((sn) => ({ t: sn.month + '-01', y: num(sn.assets) - num(sn.debt) })) }],
        yFmt: (v) => PA.money(v, true),
        xFmt: (t) => new Date(t).toLocaleDateString('en-GB', { month: 'short', year: '2-digit' }),
      }));
    } else {
      trend.append(h('p', { class: 'muted', text: 'Save one snapshot a month. The trend line appears after the second one.' }));
    }
    if (snaps.length) {
      trend.append(h('div', { class: 'table-wrap' }, h('table', { class: 'stack' },
        h('thead', null, h('tr', null, h('th', { text: 'Month' }), h('th', { class: 'num', text: 'Owned' }), h('th', { class: 'num', text: 'Owed' }), h('th', { class: 'num', text: 'Net worth' }), h('th', { class: 'act' }))),
        h('tbody', null, snaps.slice().reverse().map((sn) => h('tr', null,
          h('td', { text: PA.fmtMonth(sn.month, true) }), h('td', { class: 'num', 'data-label': 'Owned', text: PA.money(sn.assets) }),
          h('td', { class: 'num', 'data-label': 'Owed', text: PA.money(sn.debt) }), h('td', { class: 'num', 'data-label': 'Net worth', text: PA.money(num(sn.assets) - num(sn.debt)) }),
          h('td', { class: 'act keep', 'data-label': '' }, h('button', { class: 'btn-x', type: 'button', 'aria-label': 'Remove ' + PA.fmtMonth(sn.month) + ' snapshot', title: 'Remove',
            onclick: () => PA.update((dd) => { dd.snapshots = dd.snapshots.filter((x) => x.month !== sn.month); }) }, '×'))))))));
    }
    root.append(trend);
    return root;
  };

  // ---------- Loans ----------
  V.loans = function () {
    const d = PA.store.data;
    const income = C.income(d), owed = C.debtTotal(d), emi = C.emiTotal(d);
    const ratio = income ? emi / income : null;
    const limit = num(d.settings.emiLimit) / 100;
    const avg = owed ? sum(d.loans, (l) => num(l.outstanding) * num(l.rate)) / owed : null;
    const po = (l) => C.payoff(l.outstanding, l.rate, l.emi);

    const root = h('div', { class: 'page' },
      PA.pageHead('Loans', 'Every loan and card balance, what it costs, and when it ends.'),
      h('div', { class: 'grid cols-4' },
        PA.stat({ label: 'Total owed', value: d.loans.length ? PA.money(owed, true) : dash, sub: d.loans.length + ' loans' }),
        PA.stat({ label: 'EMIs per month', value: d.loans.length ? PA.money(emi) : dash }),
        PA.stat({ label: 'EMIs as share of income', value: ratio == null || !d.loans.length ? dash : PA.pct(ratio),
          meter: ratio == null || !d.loans.length ? null : ratio / (limit || 0.4),
          meterOpts: { status: ratio > limit ? 'critical' : null, label: 'EMI share against limit' },
          sub: income ? 'Your limit: ' + d.settings.emiLimit + '% of income' : PA.link('settings', 'Add your income') }),
        PA.stat({ label: 'Average interest rate', value: avg == null ? dash : PA.fix(avg, 2) + '%', sub: 'Weighted by amount owed' })));
    const homeLoans = PA.homeCard(d, 'loans');
    if (homeLoans) root.append(homeLoans);

    root.append(PA.card('Your loans',
      PA.crud({
        id: 'loans', noun: 'loan', rows: d.loans,
        sort: (a, b) => num(b.rate) - num(a.rate),
        empty: 'No loans listed. Add home, vehicle and personal loans, and any card balance you carry. If you have none, tick that step on the Roadmap.',
        columns: [
          { label: 'Loan', get: (r) => r.name },
          { label: 'Type', get: (r) => PA.optLabel(O.loanType, r.type) },
          { label: 'Owed', num: true, get: (r) => PA.money(r.outstanding) },
          { label: 'Rate', num: true, get: (r) => (r.rate == null ? null : PA.fix(r.rate, 2) + '%') },
          { label: 'EMI', num: true, get: (r) => (num(r.emi) ? PA.money(r.emi) : null) },
          { label: 'Time left', num: true, get: (r) => { const p = po(r); return p.never ? (num(r.emi) ? 'EMI below interest' : null) : PA.fmtMonths(p.months); } },
          { label: 'Interest still to pay', num: true, get: (r) => { const p = po(r); return p.never ? null : PA.money(p.interest); } },
          { label: '', get: (r) => (num(r.rate) >= num(d.settings.highRate) && num(r.outstanding) > 0 ? PA.chip('warning', 'High interest') : null) },
        ],
        fields: [
          { key: 'name', label: 'Name', required: true, placeholder: 'e.g. Home loan' },
          { key: 'type', label: 'Type', type: 'select', options: O.loanType },
          { key: 'outstanding', label: 'Amount still owed', type: 'money', min: 0, required: true },
          { key: 'rate', label: 'Interest rate (% a year)', type: 'percent', min: 0 },
          { key: 'emi', label: 'EMI per month', type: 'money', min: 0 },
          { key: 'dueDay', label: 'EMI day of month', type: 'number', min: 1, max: 31, step: 1 },
          { key: 'lender', label: 'Lender' },
          { key: 'notes', label: 'Notes', type: 'textarea', hint: 'Prepayment rules, charges. No account numbers.' },
        ],
      }),
      d.loans.some((l) => num(l.dueDay) && num(l.emi)) ? h('div', { class: 'row' }, PA.calButton(['emi'], 'Add EMI days to calendar', 'emi-days.ics')) : null,
      d.loans.length > 1 ? PA.note('Sorted by interest rate. Extra money saves the most interest when it goes to the loan at the top first.') : null));

    // prepayment calculator
    if (d.loans.length) {
      const sim = PA.ui.sim || (PA.ui.sim = { loan: '', extra: null, lump: null });
      const L = d.loans.find((l) => l.id === sim.loan) || d.loans.slice().sort((a, b) => num(b.rate) - num(a.rate))[0];
      const base = po(L), alt = C.payoff(L.outstanding, L.rate, L.emi, sim.extra, sim.lump);
      const set = (k) => (e) => { sim[k] = k === 'loan' ? e.target.value : e.target.value === '' ? null : Number(e.target.value); PA.render(); };
      const result = (label, value, sub) => h('div', { class: 'result' }, h('div', { class: 'label', text: label }), h('div', { class: 'value', text: value }), sub ? h('div', { class: 'muted small', text: sub }) : null);
      const usable = !base.never && !alt.never;
      root.append(PA.card('What if you pay extra?',
        h('div', { class: 'form-grid', style: { gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' } },
          h('label', { class: 'field' }, h('span', { class: 'field-label', text: 'Loan' }),
            h('select', { value: L.id, 'data-fid': 'sim-loan', onchange: set('loan') }, d.loans.map((l) => h('option', { value: l.id }, l.name)))),
          h('label', { class: 'field' }, h('span', { class: 'field-label', text: 'Extra every month' }),
            h('input', { type: 'number', min: 0, step: 'any', value: sim.extra == null ? '' : sim.extra, 'data-fid': 'sim-extra', onchange: set('extra') })),
          h('label', { class: 'field' }, h('span', { class: 'field-label', text: 'One-time payment now' }),
            h('input', { type: 'number', min: 0, step: 'any', value: sim.lump == null ? '' : sim.lump, 'data-fid': 'sim-lump', onchange: set('lump') }))),
        usable
          ? h('div', { class: 'result-row' },
              result('Paid off in', PA.fmtMonths(alt.months), 'Now: ' + PA.fmtMonths(base.months)),
              result('Time saved', PA.fmtMonths(base.months - alt.months)),
              result('Interest saved', PA.money(Math.max(0, base.interest - alt.interest))),
              result('Total interest', PA.money(alt.interest), 'Now: ' + PA.money(base.interest)))
          : h('p', { class: 'muted', text: 'Add the amount owed, the rate and an EMI larger than the monthly interest to use this calculator.' }),
        PA.note('A calculator, assuming a fixed rate and no charges. Check prepayment charges with the lender before paying extra.')));
    }
    return root;
  };

  // ---------- Insurance ----------
  V.insurance = function () {
    const d = PA.store.data;
    const life = C.lifeCover(d), lifeT = C.lifeTarget(d);
    const health = C.healthCover(d), healthT = num(d.settings.healthTarget);
    const yearly = C.premiumYearly(d);
    const next = d.policies.filter((p) => p.renewal && PA.daysUntil(p.renewal) >= 0).sort((a, b) => (a.renewal < b.renewal ? -1 : 1))[0];
    const mp = PA.checkProgress(PA.seed.maternity, d.baby.maternity);

    const root = h('div', { class: 'page' },
      PA.pageHead('Insurance', 'What is covered, for how much, and when each premium is due.'),
      h('div', { class: 'grid cols-4' },
        PA.stat({ label: 'Life cover', value: life ? PA.money(life, true) : dash,
          meter: lifeT ? life / lifeT : null, meterOpts: { label: 'Life cover against target' },
          sub: lifeT ? 'Your target: ' + PA.money(lifeT, true) + ' (' + d.settings.termMultiple + '× yearly income)' : PA.link('settings', 'Add your income to set a target') }),
        PA.stat({ label: 'Health cover', value: health ? PA.money(health, true) : dash,
          meter: healthT ? health / healthT : null, meterOpts: { label: 'Health cover against target' },
          sub: healthT ? 'Your target: ' + PA.money(healthT, true) : PA.link('settings', 'Set a target if you want a meter') }),
        PA.stat({ label: 'Premiums per year', value: d.policies.length ? PA.money(yearly) : dash, sub: yearly ? 'About ' + PA.money(yearly / 12) + ' a month' : null }),
        PA.stat({ label: 'Next renewal', value: next ? PA.fmtDate(next.renewal, { year: undefined }) : dash,
          sub: next ? (next.insurer || PA.optLabel(O.policyType, next.type)) + ' · ' + PA.relDays(PA.daysUntil(next.renewal)) : 'Add renewal dates to get reminders' })));

    root.append(PA.card('Your policies',
      PA.crud({
        id: 'policies', noun: 'policy', rows: d.policies,
        sort: (a, b) => String(a.renewal || '9999') < String(b.renewal || '9999') ? -1 : 1,
        empty: 'No policies listed. Add health and life cover first, including any cover from your employers.',
        extra: d.policies.some((x) => x.renewal) ? PA.calButton(['premium'], 'Add premium dates to calendar', 'premium-dates.ics') : null,
        validate: PA.checkLast4,
        formNote: 'Keep only the last 4 digits of the policy number here. Store the full policy document in DigiLocker or your files.',
        columns: [
          { label: 'Type', get: (r) => PA.optLabel(O.policyType, r.type) },
          { label: 'Insurer and plan', get: (r) => [r.insurer, r.plan].filter(Boolean).join(' · ') },
          { label: 'Covers', get: (r) => r.covers },
          { label: 'Cover amount', num: true, get: (r) => (num(r.cover) ? PA.money(r.cover, true) : null) },
          { label: 'Premium', num: true, get: (r) => (num(r.premium) ? PA.money(r.premium) + ' ' + PA.optLabel(O.freq, r.freq).toLowerCase() : null) },
          { label: 'Renewal', get: (r) => {
              if (!r.renewal) return null;
              const k = PA.daysUntil(r.renewal);
              return h('span', { class: 'row' }, PA.fmtDate(r.renewal), k < 0 ? PA.chip('critical', 'Date passed') : k <= 30 ? PA.chip('warning', PA.relDays(k)) : null);
            } },
          { label: 'Nominee', get: (r) => r.nominee },
        ],
        fields: [
          { key: 'type', label: 'Type', type: 'select', options: O.policyType },
          { key: 'insurer', label: 'Insurer', required: true },
          { key: 'plan', label: 'Plan name' },
          { key: 'covers', label: 'Who is covered', placeholder: 'e.g. Self + wife' },
          { key: 'cover', label: 'Cover amount', type: 'money', min: 0 },
          { key: 'premium', label: 'Premium', type: 'money', min: 0 },
          { key: 'freq', label: 'Paid', type: 'select', options: O.freq },
          { key: 'renewal', label: 'Next premium / renewal date', type: 'date' },
          { key: 'nominee', label: 'Nominee' },
          { key: 'ref', label: 'Policy no. (last 4 digits)' },
          { key: 'where', label: 'Where the paper is kept', placeholder: 'e.g. Blue file; PDF attached below', full: true },
          { key: 'notes', label: 'Notes', type: 'textarea', hint: 'Waiting periods, maternity limit, room rent limit, claim helpline.' },
          { key: 'files', label: 'Policy papers (PDF or photos)', type: 'files', kind: 'paper' },
        ],
      })));

    root.append(h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', { text: 'Maternity cover check' }), h('span', { class: 'muted', text: mp.done + ' of ' + mp.total })),
      h('p', { class: 'muted', text: 'Read the policy wording or call the insurer, and tick each point once you know the answer. Write the answers in the policy notes.' }),
      PA.checklist({ id: 'mat', items: PA.seed.maternity, state: d.baby.maternity })));
    root.append(PA.note('The life cover target is a rule of thumb you can change in Settings. How much cover you need, and which policy, is a decision to take with a qualified insurance adviser.'));
    return root;
  };

  // ---------- Goals ----------
  function editGoal(goal, preset) {
    const d = PA.store.data;
    PA.openForm({
      title: goal ? 'Edit goal' : 'Add goal',
      fields: [
        { key: 'name', label: 'Goal', required: true },
        { key: 'cat', label: 'Kind', type: 'select', options: O.goalCat },
        { key: 'target', label: 'Amount needed, in today’s prices', type: 'money', min: 0, required: true },
        { key: 'date', label: 'Needed by', type: 'date', required: true },
        { key: 'inflate', label: 'Grow the target with inflation', type: 'checkbox', hint: 'uses ' + d.settings.inflation + '% a year from Settings' },
        { key: 'saved', label: 'Saved so far', type: 'money', min: 0 },
        { key: 'monthly', label: 'Putting in every month', type: 'money', min: 0 },
        { key: 'ret', label: 'Assumed return (% a year)', type: 'percent', min: 0, hint: 'Blank uses ' + d.settings.expectedReturn + '% from Settings. Use a low figure for money kept in the bank.', full: true },
      ],
      values: goal || preset || { cat: 'other' },
      onSubmit: (v) => PA.update((dd) => { if (goal) Object.assign(goal, v); else dd.goals.push(Object.assign({ id: PA.uid() }, v)); }),
      onDelete: goal ? () => PA.update((dd) => { dd.goals = dd.goals.filter((g) => g !== goal); }) : null,
    });
  }

  function goalCard(d, g) {
    const s = C.goal(d, g);
    const short = s.required - num(g.monthly);
    const status = s.reached ? PA.chip('good', 'Reached')
      : s.past ? PA.chip('critical', 'Date passed')
      : s.onTrack ? PA.chip('good', 'On track')
      : PA.chip('warning', s.months > 0 ? 'Short by ' + PA.money(short) + ' a month' : 'Short by ' + PA.money(s.required));
    return h('section', { class: 'card goal' },
      h('div', { class: 'card-head' },
        h('div', null, h('h2', { text: g.name }), h('span', { class: 'muted small', text: PA.optLabel(O.goalCat, g.cat) + ' · by ' + PA.fmtDate(g.date) + ' · ' + PA.fmtMonths(s.months) + ' left' })),
        h('button', { class: 'btn-link', type: 'button', onclick: () => editGoal(g) }, 'Edit')),
      h('div', { class: 'goal-nums' }, h('strong', { text: PA.money(g.saved, true) }),
        h('span', { class: 'muted', text: ' of ' + PA.money(s.target, true) + (g.inflate ? ' after inflation' : '') })),
      PA.meter(s.target ? num(g.saved) / s.target : 0, { label: g.name + ' progress' }),
      h('div', { class: 'goal-foot' }, status,
        h('span', { class: 'muted', text: s.reached ? '' : 'Needs ' + PA.money(s.required) + (s.months > 0 ? ' a month' : ' now') + ' · you put in ' + PA.money(g.monthly) + ' a month · assumes ' + PA.fix(s.ret, 2) + '% a year' })));
  }

  V.goals = function () {
    const d = PA.store.data;
    const goals = d.goals.slice().sort((a, b) => (String(a.date) < String(b.date) ? -1 : 1));
    const stats = goals.map((g) => C.goal(d, g));
    const needed = stats.reduce((a, s) => a + (s.reached || s.months === 0 ? 0 : s.required), 0);
    const putting = sum(d.goals, (g) => g.monthly);
    const p = C.pregnancy(d);
    const plusYears = (iso, y) => { const dt = PA.parseDate(iso) || new Date(); dt.setFullYear(dt.getFullYear() + y); return PA.iso(dt); };
    const exp = C.monthlyExpenses(d);

    const presets = [
      ['Emergency fund', { name: 'Emergency fund', cat: 'emergency', target: exp ? exp * num(d.settings.efMonths) : null, date: plusYears(PA.today(), 1), inflate: false }],
      ['Baby fund', { name: 'Baby: delivery and first year', cat: 'baby', date: p && p.due ? p.due : plusYears(PA.today(), 1), inflate: false }],
      ['Child education', { name: 'Child’s higher education', cat: 'education', date: plusYears(p && (p.due || p.birthDate) ? p.due || p.birthDate : PA.today(), 18), inflate: true }],
      ['Retirement', { name: 'Retirement', cat: 'retirement', date: d.profile.dob ? plusYears(d.profile.dob, 60) : plusYears(PA.today(), 25), inflate: true }],
      ['Home', { name: 'Home down payment', cat: 'home', date: plusYears(PA.today(), 5), inflate: true }],
    ].filter((pr) => !d.goals.some((g) => g.cat === pr[1].cat));

    const root = h('div', { class: 'page' },
      PA.pageHead('Goals & investing', 'Give every goal an amount and a date. The page works out the monthly amount.',
        h('button', { class: 'btn primary', type: 'button', onclick: () => editGoal(null) }, '+ Add goal')),
      h('div', { class: 'grid cols-4' },
        PA.stat({ label: 'Goals', value: String(goals.length), sub: stats.filter((s) => s.onTrack || s.reached).length + ' on track' }),
        PA.stat({ label: 'Needed per month', value: goals.length ? PA.money(needed) : dash, sub: 'Across all goals, at your assumed returns' }),
        PA.stat({ label: 'You put in per month', value: goals.length ? PA.money(putting) : dash,
          meter: needed ? putting / needed : null, meterOpts: { label: 'Monthly amount against need' },
          sub: needed > putting ? PA.money(needed - putting) + ' short' : goals.length ? 'Covers the need' : null }),
        PA.stat({ label: 'Saved toward goals', value: goals.length ? PA.money(sum(d.goals, (g) => g.saved), true) : dash })));

    if (presets.length) {
      root.append(h('section', { class: 'card' }, h('h2', { text: 'Common goals for a growing family' }),
        h('div', { class: 'row' }, presets.map((pr) => h('button', { class: 'btn', type: 'button', onclick: () => editGoal(null, pr[1]) }, '+ ' + pr[0]))),
        PA.note('Each button opens a form with the name and date filled in. You set the amount.')));
    }
    if (goals.length) root.append(h('div', { class: 'grid cols-2' }, goals.map((g) => goalCard(d, g))));

    // calculator
    const sip = PA.ui.sip || (PA.ui.sip = { monthly: 10000, years: 10, ret: num(d.settings.expectedReturn) });
    const months = Math.round(num(sip.years) * 12);
    const fv = C.futureValue(sip.monthly, sip.ret, months), invested = num(sip.monthly) * months;
    const setSip = (k) => (e) => { sip[k] = Number(e.target.value) || 0; PA.render(); };
    const field = (label, k) => h('label', { class: 'field' }, h('span', { class: 'field-label', text: label }),
      h('input', { type: 'number', min: 0, step: 'any', value: sip[k], 'data-fid': 'sip-' + k, onchange: setSip(k) }));
    const res = (label, value) => h('div', { class: 'result' }, h('div', { class: 'label', text: label }), h('div', { class: 'value', text: value }));
    root.append(PA.card('Monthly investing calculator',
      h('div', { class: 'form-grid', style: { gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' } },
        field('Amount every month', 'monthly'), field('For how many years', 'years'), field('Assumed return (% a year)', 'ret')),
      h('div', { class: 'result-row' }, res('You put in', PA.money(invested, true)), res('Could grow to', PA.money(fv, true)), res('Growth', PA.money(Math.max(0, fv - invested), true))),
      PA.note('Arithmetic only. Real returns go up and down and are never guaranteed. This page does not recommend any fund, stock or product; for that, talk to a SEBI-registered investment adviser.')));
    return root;
  };
})();
