// Page: Loan. Every computed figure is an estimate; the lender's statement is the source of truth.
(function () {
  'use strict';
  const PA = window.PA;
  const h = PA.h, C = PA.pcalc, U = PA.pui, O = PA.opts, V = PA.views;
  const M = U.M, MC = U.MC, num = C.num;

  // EMI start used for projections: the recorded one, else the expected or promised possession.
  function assumedEmiStart(d) {
    if (d.loan.phase === 'emi') return { date: '', assumed: false };
    if (d.loan.emiStart) return { date: d.loan.emiStart, assumed: false };
    const p = d.home.expectedPossession || d.home.promisedPossession;
    return { date: p || '', assumed: !!p };
  }

  function openLoan() {
    const d = U.d();
    const L = d.loan;
    const owners = d.home.owners;
    PA.openForm({
      title: 'Loan details',
      note: 'From the sanction letter. Only the last 4 characters of the loan account.',
      fields: [
        { key: 'lender', label: 'Lender' },
        { key: 'ref', label: 'Loan account (last 4 only)' },
        { key: 'sanctioned', label: 'Sanctioned amount', type: 'money', min: 0 },
        { key: 'sanctionDate', label: 'Sanctioned on', type: 'date' },
        { key: 'sanctionValidTill', label: 'Sanction valid until', type: 'date', hint: 'Undisbursed money may need a fresh sanction after this' },
        { key: 'tenureMonths', label: 'Tenure (months)', type: 'number', min: 1, hint: 'Counted from the first pay-out in this desk' },
        { key: 'emiDay', label: 'EMI day of the month', type: 'number', min: 1, max: 31 },
        { key: 'phase', label: 'Repayment', type: 'select', options: O.loanPhase },
        { key: 'emiStart', label: 'Full EMI starts on', type: 'date', hint: 'For pre-EMI: usually after the last pay-out or at possession' },
        { key: 'benchmark', label: 'Rate linked to', placeholder: 'e.g. repo rate' },
        { key: 'spread', label: 'Spread over the benchmark (%)', type: 'percent' },
        { key: 'resetEvery', label: 'Rate reset', placeholder: 'e.g. every 3 months' },
        { key: 'onRateChange', label: 'When the rate changes', type: 'select', options: O.onRateChange },
        { key: 'insurance', label: 'Loan insurance', full: true },
        { key: 'notes', label: 'Notes', type: 'textarea' },
      ].concat(owners.map((o) => ({ key: 'b_' + o.id, label: 'Borrower: ' + o.name, type: 'checkbox' }))),
      values: Object.assign({}, L, Object.fromEntries(owners.map((o) => ['b_' + o.id, (L.borrowerIds || []).includes(o.id)]))),
      validate: (v) => (v.ref && !/^[A-Za-z0-9]{1,4}$/.test(v.ref) ? 'Loan account: keep only the last 4 characters.' : null),
      onSubmit: (v) => PA.update((dd) => {
        const x = dd.loan;
        ['lender', 'ref', 'sanctioned', 'sanctionDate', 'sanctionValidTill', 'tenureMonths', 'emiDay', 'phase', 'emiStart', 'benchmark', 'spread', 'resetEvery', 'onRateChange', 'insurance', 'notes']
          .forEach((k) => { x[k] = v[k]; });
        x.borrowerIds = owners.filter((o) => v['b_' + o.id]).map((o) => o.id);
      }),
    });
  }

  V.loan = function () {
    const d = U.d();
    const L = d.loan;
    const start = assumedEmiStart(d);
    const model = C.loanModel(d, { emiStart: start.date });
    const paidOut = C.loanPaidOut(d);
    const lenderLinks = d.links.filter((l) => l.group === 'loan' && /lender|bank|login|net ?banking/i.test(l.title));
    const root = h('div', { class: 'page' },
      PA.pageHead('Loan', (L.lender ? L.lender + (L.ref ? ' · …' + L.ref : '') + ' · ' : '') + 'Figures here are estimates. The lender’s statement is the one that counts.',
        lenderLinks.map((l) => U.linkButton(l)),
        h('button', { 'data-edit': '', class: 'btn', type: 'button', onclick: openLoan }, 'Loan details')));

    if (!L.sanctioned && !paidOut) {
      root.append(PA.card('No loan yet',
        h('p', { class: 'muted', text: 'Enter the sanction letter details. Each pay-out by the bank to the builder is added on the Payments page with “Paid from: Home loan”.' }),
        h('div', { class: 'row' }, h('button', { 'data-edit': '', class: 'btn primary', type: 'button', onclick: openLoan }, 'Enter loan details'))));
      return root;
    }

    const lastPast = model.rows.filter((r) => !r.future).pop();
    root.append(h('div', { class: 'grid cols-4' },
      PA.stat({ label: 'Balance today', value: MC(model.balanceToday), sub: h('span', null, model.anchor ? 'From the lender’s statement of ' + PA.fmtDate(model.anchor.asOf) + ' ' : '', U.est()) }),
      PA.stat({ label: 'Paid out', value: MC(paidOut), sub: 'of ' + MC(L.sanctioned) + ' sanctioned', meter: num(L.sanctioned) ? paidOut / num(L.sanctioned) : null }),
      PA.stat({
        label: model.emiNow ? 'EMI' : 'Pre-EMI this month', value: model.emiNow ? M(model.emiNow) : lastPast ? M(lastPast.interest) : '—',
        sub: h('span', null, model.rateNow != null ? 'Rate ' + PA.fix(model.rateNow, 2) + '% ' : '', U.est()),
      }),
      PA.stat({
        label: 'Paid so far', value: MC(model.interestToDate + model.principalToDate),
        sub: 'Interest ' + MC(model.interestToDate) + ' · principal ' + MC(model.principalToDate),
      })));

    const warn = model.warnings.filter((w) => w.kind);
    if (warn.length) root.append(h('div', { class: 'problems' }, warn.map((w) => PA.chip('warning', w.text))));

    root.append(PA.tabs('loan', [
      { id: 'overview', label: 'Balance', render: () => balanceTab(d, model, start) },
      { id: 'terms', label: 'Rate & EMI', render: () => termsTab(d) },
      { id: 'entries', label: 'Paid to the bank', render: () => entriesTab(d) },
      { id: 'tranches', label: 'Pay-outs', render: () => tranchesTab(d) },
      { id: 'whatif', label: 'What if', render: () => whatIfTab(d, model, start) },
    ], 'overview'));
    return root;
  };

  function balanceTab(d, model, start) {
    const L = d.loan;
    const past = model.rows.filter((r) => !r.future);
    const ahead = model.rows.filter((r) => r.future);
    const pt = (r) => ({ t: r.month + '-01', y: Math.round(r.closing) });
    const series = [{ name: 'So far', color: 'var(--series-1)', points: past.map(pt) }];
    if (ahead.length) series.push({ name: 'Ahead (estimate)', color: 'var(--series-2)', points: (past.length ? [pt(past[past.length - 1])] : []).concat(ahead.map(pt)) });
    // One row per financial year end (March), plus today.
    const yearRows = model.rows.filter((r, i, all) => r.month.endsWith('-03') || i === all.length - 1 || (!r.future && (all[i + 1] || {}).future));
    const fy = Object.values(model.byFY);
    const pastFy = fy.filter((f) => f.fy <= C.fy(PA.today()));
    return h('div', null,
      PA.card('Sanctioned: paid out and not yet',
        PA.segBar([
          { name: 'Paid out', value: C.loanPaidOut(d), slot: 3 },
          { name: 'Not paid out yet', value: C.undisbursed(d), neutral: true },
        ], { fmt: MC, label: 'Sanctioned amount split into paid out and not paid out' })),
      PA.card('Balance over time',
        start.assumed ? PA.note('Assumes full EMI starts on ' + PA.fmtDate(start.date) + ' (the expected or promised possession date). Set the real date in Loan details.') : null,
        !start.date && d.loan.phase !== 'emi' ? PA.note('Pre-EMI with no EMI start date: the line runs one year ahead. Set the EMI start in Loan details for the full picture.') : null,
        PA.lineChart({
          series, yFmt: (v) => MC(v), target: num(L.sanctioned) || null, targetLabel: 'Sanctioned ' + MC(L.sanctioned),
          label: 'Loan balance over time', xFmt: (t) => new Date(t).toLocaleDateString('en-GB', { month: 'short', year: '2-digit' }),
          tipFmt: (t) => new Date(t).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }),
        }),
        PA.note('Month by month, interest = balance × rate ÷ 12. Lenders count daily, so small differences are normal. Months with lender figures (Paid to the bank tab) use those; the latest lender statement resets the balance.'),
        PA.chartTable([
          { label: 'Month end', get: (r) => PA.fmtMonth(r.month, true) },
          { label: 'Balance', num: true, get: (r) => M(r.closing) },
          { label: 'Rate', num: true, get: (r) => PA.fix(r.rate, 2) + '%' },
          { label: 'Monthly', num: true, get: (r) => M(r.emi || r.interest) },
          { label: '', get: (r) => (r.future ? 'ahead' : r.source === 'actual' ? 'lender figures' : 'estimate') },
        ], yearRows)),
      PA.card('Interest and principal per financial year',
        PA.stackCols(pastFy.map((f) => ({ label: f.fy, parts: [{ name: 'Interest', value: Math.round(f.interest), slot: 2 }, { name: 'Principal', value: Math.round(f.principal + f.prepay), slot: 3 }] })),
          { fmt: MC, label: 'Interest and principal paid per financial year', empty: 'Nothing paid yet.' }),
        pastFy.length ? PA.chartTable([
          { label: 'Year', get: (f) => f.fy },
          { label: 'Interest', num: true, get: (f) => M(f.interest) },
          { label: 'Principal', num: true, get: (f) => M(f.principal) },
          { label: 'Prepaid', num: true, get: (f) => M(f.prepay) },
          { label: '', get: (f) => (f.estimate ? 'estimate' : 'lender figures') },
        ], pastFy) : null,
        PA.note('Up to today. For tax, use the lender’s yearly interest certificate; this is only to check it.')));
  }

  function termsTab(d) {
    return PA.card('Rate and EMI over time',
      PA.note('Add a line each time the lender changes the rate or the EMI. Leave EMI blank if it did not change, or if the tenure changed instead.'),
      PA.crud({
        id: 'terms', noun: 'rate change', rows: d.loanTerms, sort: (a, b) => (a.date < b.date ? -1 : 1),
        fields: [
          { key: 'date', label: 'From', type: 'date', required: true },
          { key: 'rate', label: 'Rate (% a year)', type: 'percent', min: 0 },
          { key: 'emi', label: 'EMI from this date', type: 'money', min: 0, hint: 'Blank = unchanged or computed' },
          { key: 'notes', label: 'Notes', type: 'textarea' },
        ],
        columns: [
          { label: 'From', get: (x) => PA.fmtDate(x.date) },
          { label: 'Rate', num: true, get: (x) => (x.rate == null ? null : PA.fix(x.rate, 2) + '%') },
          { label: 'EMI', num: true, get: (x) => (x.emi ? M(x.emi) : null) },
        ],
      }));
  }

  function entriesTab(d) {
    return PA.card('Paid to the bank',
      PA.note('Optional: copy pre-EMI, EMI and prepayments from the loan statement. Months with entries use them instead of the estimate.'),
      PA.crud({
        id: 'lentries', noun: 'entry', rows: d.loanEntries, limit: 24, sort: (a, b) => (a.date < b.date ? 1 : -1),
        defaults: { kind: 'emi', date: PA.today() },
        fields: [
          { key: 'date', label: 'Date', type: 'date', required: true },
          { key: 'kind', label: 'Kind', type: 'select', options: O.loanEntryKind },
          { key: 'amount', label: 'Amount', type: 'money', min: 0 },
          { key: 'interest', label: 'Of which interest', type: 'money', min: 0, hint: 'From the statement, if shown' },
          { key: 'principal', label: 'Of which principal', type: 'money', min: 0 },
          { key: 'bankVerified', label: 'Seen in the bank statement', type: 'checkbox' },
          { key: 'notes', label: 'Notes', type: 'textarea' },
        ],
        columns: [
          { label: 'Date', get: (x) => PA.fmtDate(x.date) },
          { label: 'Kind', get: (x) => PA.optLabel(O.loanEntryKind, x.kind) },
          { label: 'Amount', num: true, get: (x) => M(x.amount) },
          { label: 'Interest', num: true, get: (x) => (x.interest == null ? null : M(x.interest)) },
          { label: 'Principal', num: true, get: (x) => (x.principal == null ? null : M(x.principal)) },
        ],
      }));
  }

  function tranchesTab(d) {
    const rows = d.payments.filter(C.isLoan).sort((a, b) => (a.date < b.date ? -1 : 1));
    let run = 0;
    return PA.card('Pay-outs by the bank',
      PA.note('Each pay-out is a payment on the Payments page with “Paid from: Home loan”, so cost, matching and loan always agree.'),
      rows.length
        ? h('div', { class: 'table-wrap' }, h('table', { class: 'stack' },
            h('thead', null, h('tr', null, ['Date', 'For', 'Amount', 'Paid out so far'].map((t, i) => h('th', { class: i > 1 ? 'num' : null, text: t })))),
            h('tbody', null, rows.map((p) => {
              run += num(p.amount);
              return h('tr', { class: 'clickable', onclick: () => PA.pui.openPaymentPage(p.id) },
                h('td', { 'data-label': 'Date', text: PA.fmtDate(p.date) }),
                h('td', { 'data-label': 'For', text: (p.allocations || []).map((a) => U.targetName(d, a).replace(/^(Demand|Cost head): /, '')).join(', ') || '—' }),
                h('td', { class: 'num', 'data-label': 'Amount', text: M(p.amount) }),
                h('td', { class: 'num', 'data-label': 'Paid out so far', text: M(run) }));
            }))))
        : h('p', { class: 'muted', text: 'No pay-outs yet.' }),
      h('div', { class: 'row' }, h('button', { 'data-edit': '', class: 'btn', type: 'button', onclick: () => U.openPayment(null, { from: 'loan', mode: 'loan' }) }, '+ Add a pay-out')));
  }

  // ---------- what if ----------
  function whatIfTab(d, base, start) {
    const w = (PA.ui.loanWhatIf = PA.ui.loanWhatIf || { extra: null, lumpMonth: '', lumpAmount: null, rateDelta: null, mode: d.loan.onRateChange || 'tenure' });
    const input = (key, attrs) => h('input', Object.assign({
      'data-fid': 'wi:' + key, value: w[key] == null ? '' : w[key],
      onchange: (e) => { const v = e.target.value; w[key] = attrs.type === 'month' ? v : v === '' ? null : Number(v); PA.render(); },
    }, attrs));
    const field = (label, el, hint) => h('label', { class: 'field' }, h('span', { class: 'field-label', text: label }), el, hint ? h('span', { class: 'field-hint', text: hint }) : null);
    const modelled = !!(start.date || d.loan.phase === 'emi');
    const opts = { emiStart: start.date, extra: w.extra, rateDelta: w.rateDelta, onRateChange: w.mode, lump: w.lumpMonth && w.lumpAmount ? { month: w.lumpMonth, amount: w.lumpAmount } : null };
    const alt = C.loanModel(d, opts);
    const firstEmi = (m) => (m.rows.find((r) => r.future && r.emi) || {}).emi || 0;
    const changed = w.extra || w.rateDelta || (w.lumpMonth && w.lumpAmount);

    const out = [PA.card('Try a change',
      PA.note('A calculator, not advice. Ask the lender for the actual schedule before you decide.'),
      h('div', { class: 'form-grid' },
        field('Extra each month (after today, in EMI months)', input('extra', { type: 'number', min: 0, step: 'any', inputmode: 'decimal' })),
        field('One-time prepayment: month', input('lumpMonth', { type: 'month' })),
        field('One-time prepayment: amount', input('lumpAmount', { type: 'number', min: 0, step: 'any', inputmode: 'decimal' })),
        field('Rate change (± % points)', input('rateDelta', { type: 'number', step: 'any', inputmode: 'decimal' }), 'e.g. 0.5 or -0.25, applied to every month'),
        field('If the rate changes', h('select', { 'data-fid': 'wi:mode', value: w.mode, onchange: (e) => { w.mode = e.target.value; PA.render(); } },
          O.onRateChange.map((o) => h('option', { value: o[0] }, o[1]))))),
      !modelled ? PA.note('Set the EMI start date (or the expected possession date) to see full results; pre-EMI alone has no end date.') : null,
      changed && modelled ? h('div', { class: 'table-wrap' }, h('table', null,
        h('thead', null, h('tr', null, h('th', { text: '' }), h('th', { class: 'num', text: 'As now' }), h('th', { class: 'num', text: 'With the change' }))),
        h('tbody', null,
          compareRow('Loan ends', base.endMonth ? PA.fmtMonth(base.endMonth, true) : '—', alt.endMonth ? PA.fmtMonth(alt.endMonth, true) : '—'),
          compareRow('Total interest', M(base.totalInterest), M(alt.totalInterest)),
          compareRow('Interest saved', '', M(base.totalInterest - alt.totalInterest)),
          compareRow('EMI after today', M(firstEmi(base)), M(firstEmi(alt)))))) : null,
      changed && modelled ? h('p', { class: 'small muted' }, 'All figures ', U.est(), '.') : null)];

    // Pre-EMI against tranche EMI on the same pay-out dates.
    const tranches = d.payments.filter(C.isLoan).map((p) => ({ month: C.month(p.date), amount: num(p.amount) })).sort((a, b) => (a.month < b.month ? -1 : 1));
    if (tranches.length && start.date && C.month(start.date) > tranches[0].month) {
      const cmp = C.compareEmiPlans({ tranches, ratePct: base.rateNow || 0, tenure: num(d.loan.tenureMonths) || 240, emiStart: C.month(start.date) });
      out.push(PA.card('Pre-EMI or EMI from each pay-out',
        PA.note('Same pay-outs so far, today’s rate for the whole loan, EMI from ' + PA.fmtMonth(C.month(start.date), true) + ' in the pre-EMI case. Future pay-outs are not included.'),
        h('div', { class: 'table-wrap' }, h('table', null,
          h('thead', null, h('tr', null, h('th', { text: '' }), h('th', { class: 'num', text: 'Pre-EMI' }), h('th', { class: 'num', text: 'EMI from each pay-out' }))),
          h('tbody', null,
            compareRow('Paid during construction', M(cmp.preEmi.constructionOutgo), M(cmp.trancheEmi.constructionOutgo)),
            compareRow('Highest monthly during construction', M(cmp.preEmi.maxMonthlyDuring), M(cmp.trancheEmi.maxMonthlyDuring)),
            compareRow('EMI after construction', M(cmp.preEmi.emiAfter), M(cmp.trancheEmi.emiAfter)),
            compareRow('Total interest', M(cmp.preEmi.totalInterest), M(cmp.trancheEmi.totalInterest))))),
        h('p', { class: 'small muted' }, 'Difference in total interest: ' + M(cmp.saving) + '. EMI from each pay-out costs more each month during construction. ', U.est())));
    }
    return h('div', null, out);
  }
  const compareRow = (label, a, b) => h('tr', null, h('td', { text: label }), h('td', { class: 'num', text: a }), h('td', { class: 'num', text: b }));
})();
