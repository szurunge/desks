// Page: Tax & yearly costs. Figures to hand to the CA; the page does not say what is deductible.
(function () {
  'use strict';
  const PA = window.PA;
  const h = PA.h, C = PA.pcalc, U = PA.pui, O = PA.opts, V = PA.views;
  const M = U.M, num = C.num;

  // A portal link from the user's list (by host), else the starter one.
  U.portal = function (d, host, fallbackTitle) {
    const has = d.links.find((l) => String(l.url).includes(host));
    if (has) return has;
    const st = PA.starter.links().find((l) => l.url.includes(host));
    return st ? Object.assign(st, { title: fallbackTitle || st.title }) : null;
  };

  V.tax = function () {
    const d = U.d();
    return h('div', { class: 'page' },
      PA.pageHead('Tax & yearly costs', 'Figures for your CA, the TDS tracker, property tax and maintenance.',
        h('button', { class: 'btn', type: 'button', onclick: () => window.print() }, 'Print')),
      PA.tabs('tax', [
        { id: 'tds', label: 'TDS tracker', render: () => tdsTab(d) },
        { id: 'year', label: 'By financial year', render: () => yearTab(d) },
        { id: 'running', label: 'Yearly costs', render: () => runningTab(d) },
      ], 'tds'));
  };

  // ---------- TDS ----------
  function tdsTab(d) {
    const rows = d.tdsEntries.slice().sort((a, b) => (String(C.tdsDeductedOn(d, a)) < String(C.tdsDeductedOn(d, b)) ? 1 : -1));
    const pay = U.portal(d, 'incometax.gov.in/iec/foportal/', 'Pay TDS'), cert = U.portal(d, 'tdscpc.gov.in', 'Get TDS certificate');
    const f = d.settings.formNames;
    const applies = C.tdsApplies(d);
    const out = [];
    out.push(PA.card('How to pay TDS and get the certificate',
      h('div', { class: 'quick-actions' }, pay ? U.linkButton(Object.assign({}, pay, { title: 'Pay TDS' }), 'btn primary') : null, cert ? U.linkButton(Object.assign({}, cert, { title: 'Get TDS certificate' })) : null),
      h('ol', { class: 'howto' },
        h('li', { text: 'Log in at the e-filing portal with the buyer’s PAN → e-File → e-Pay Tax → New Payment → ' + f.tdsReturn + ' → Schedule B (payments before 1 Apr 2026: ' + PA.oldForms.tdsReturn + ').' }),
        h('li', { text: 'Keep ready: the builder’s name and PAN as in the agreement, the agreement and stamp-duty values, the payment date and amount, and for later instalments the first acknowledgement number.' }),
        h('li', { text: 'Each buyer pays for his or her own share. Deposit by ' + d.settings.tdsDepositDays + ' days after the end of the month of the payment.' }),
        h('li', { text: 'Attach the challan here: open the TDS entry → Payment proof.' }),
        h('li', { text: 'Then download ' + f.tdsCertificate + ' from TRACES, attach it to the entry and give it to the builder.' })),
      PA.note('General rules as of 11 Dec 2026: TDS is ' + d.settings.tdsRatePct + '% on every instalment, on the higher of the agreement value and the stamp-duty value, unless both are below ' + M(d.settings.tdsThreshold) + ' for the whole deal. The builder must be resident. ' +
        (applies == null ? 'Enter both values in Settings to see whether it applies. ' : applies ? 'It applies to this home. ' : 'Both values are below the limit for this home. ') + 'Confirm with your CA.')));
    out.push(PA.cardWith('TDS entries', h('div', { class: 'row' },
      rows.length ? h('button', { class: 'btn small', type: 'button', onclick: () => PA.ics(C.dates(d).filter((x) => x.kind === 'tdsDeposit' || x.kind === 'tdsCert'), 'tds-dates.ics') }, 'Add dates to calendar') : null,
      rows.length ? h('button', { class: 'btn small', type: 'button', onclick: () => tdsCsv(d, rows) }, 'CSV') : null,
      PA.readOnly ? null : h('button', { 'data-edit': '', class: 'btn small', type: 'button', onclick: () => U.openTds(null) }, '+ Add TDS entry')),
      rows.length
        ? h('div', { class: 'table-wrap' }, h('table', { class: 'stack' },
            h('thead', null, h('tr', null, ['Deducted', 'Buyer', 'Amount', 'Form', 'Deposit by', 'Certificate by', 'Status', ''].map((t, i) => h('th', { class: i === 2 ? 'num' : i === 7 ? 'act' : null, text: t })))),
            h('tbody', null, rows.map((t) => {
              const dt = C.tdsDates(d, t);
              const probs = C.tdsProblems(d, t);
              const forms = C.formNames(d, dt.deductedOn);
              const ow = C.owner(d, t.buyerId);
              return h('tr', { class: PA.readOnly ? null : 'clickable', onclick: PA.readOnly ? null : (e) => { if (!e.target.closest('a, button')) U.openTds(t); } },
                h('td', { 'data-label': 'Deducted', text: PA.fmtDate(dt.deductedOn) }),
                h('td', { 'data-label': 'Buyer', text: ow ? ow.name : '—' }),
                h('td', { class: 'num', 'data-label': 'Amount', text: M(t.amount) }),
                h('td', { 'data-label': 'Form', text: forms.tdsReturn + ' / ' + forms.tdsCertificate }),
                h('td', { 'data-label': 'Deposit by' }, t.depositedOn ? h('span', { text: 'Paid ' + PA.fmtDate(t.depositedOn) }) : h('span', { text: PA.fmtDate(dt.depositDue) })),
                h('td', { 'data-label': 'Certificate by' }, (t.certFiles || []).length ? PA.files.chips(t.certFiles) : h('span', { text: PA.fmtDate(dt.certDue) })),
                h('td', { 'data-label': 'Status' }, probs.length ? PA.chip(probs[0].status, probs[0].text.replace(/ \(.*$/, '').replace(/\.$/, '')) : PA.chip('good', 'Done')),
                h('td', { class: 'act keep' },
                  !t.depositedOn && pay ? U.linkButton(Object.assign({}, pay, { title: 'Pay' }), 'btn small') : null,
                  t.depositedOn && !(t.certFiles || []).length && cert ? U.linkButton(Object.assign({}, cert, { title: 'Certificate' }), 'btn small') : null));
            }))))
        : h('p', { class: 'muted', text: 'No TDS entries yet. They are added from a payment to the builder (the TDS helper), or here.' })));
    return h('div', null, out);
  }

  function tdsCsv(d, rows) {
    PA.csv(rows, [
      { label: 'Deducted on', get: (t) => C.tdsDeductedOn(d, t) },
      { label: 'Buyer', get: (t) => (C.owner(d, t.buyerId) || {}).name || '' },
      { label: 'Base', get: (t) => t.base },
      { label: 'TDS', get: (t) => t.amount },
      { label: 'Form', get: (t) => C.formNames(d, C.tdsDeductedOn(d, t)).tdsReturn },
      { label: 'Instalment', get: (t) => PA.optLabel(O.instalment, t.instalment) },
      { label: 'Deposited on', get: (t) => t.depositedOn },
      { label: 'Acknowledgement', get: (t) => t.ackRef },
      { label: 'Certificate given on', get: (t) => t.certGivenOn },
      { label: 'Credited by builder on', get: (t) => t.creditedByBuilderOn },
    ], 'tds-entries.csv');
  }

  // ---------- by financial year ----------
  const FY_COLS = [
    ['interest', 'Loan interest'], ['principal', 'Principal repaid'], ['prepay', 'Prepaid'], ['preConstructionInterest', 'Interest before possession'],
    ['stampDuty', 'Stamp duty'], ['registration', 'Registration fee'], ['tdsDeducted', 'TDS deducted'], ['tdsDeposited', 'TDS deposited'],
    ['propertyTax', 'Property tax'], ['maintenance', 'Maintenance'], ['otherRunning', 'Other yearly costs'],
  ];
  function yearTab(d) {
    const rows = C.fyView(d);
    const byOwner = C.fyByOwner(d);
    const cols = FY_COLS.filter((c) => rows.some((r) => num(r[c[0]])));
    const owners = d.home.owners.filter((o) => num(o.sharePct) > 0);
    const out = [];
    out.push(PA.cardWith('Per financial year (April to March)',
      rows.length ? h('button', { class: 'btn small', type: 'button', onclick: () => PA.csv(rows, [{ label: 'Year', get: (r) => r.fy }].concat(FY_COLS.map((c) => ({ label: c[1], get: (r) => Math.round(num(r[c[0]])) }))), 'property-by-year.csv') }, 'CSV') : null,
      rows.length
        ? h('div', { class: 'table-wrap' }, h('table', { class: 'stack' },
            h('thead', null, h('tr', null, h('th', { text: 'Year' }), cols.map((c) => h('th', { class: 'num', text: c[1] })))),
            h('tbody', null, rows.map((r) => h('tr', null,
              h('td', { 'data-label': 'Year' }, r.fy, r.interestEstimate && num(r.interest) ? [' ', U.est()] : null),
              cols.map((c) => h('td', { class: 'num', 'data-label': c[1], text: num(r[c[0]]) ? M(r[c[0]]) : '—' })))))))
        : h('p', { class: 'muted', text: 'Nothing yet.' }),
      PA.note('Loan figures are estimates from this desk; use the lender’s yearly interest certificate. “Interest before possession” is kept per year because the rules spread it over the years after completion; your CA decides what applies. Tax rules changed with the Income-tax Act, 2025 (from 1 Apr 2026), so this page names no sections.')));
    if (owners.length > 1 && byOwner.length) {
      out.push(PA.card('Split by owner',
        PA.note('Split by ownership share (TDS by the buyer it was recorded for; loan figures to the borrowers set in Loan details). Your CA decides the actual split.'),
        h('div', { class: 'table-wrap' }, h('table', { class: 'stack' },
          h('thead', null, h('tr', null, ['Year', 'Owner', 'Loan interest', 'Principal', 'Interest before possession', 'Stamp duty + registration', 'TDS deducted', 'Property tax'].map((t, i) => h('th', { class: i > 1 ? 'num' : null, text: t })))),
          h('tbody', null, byOwner.flatMap((f) => f.owners.map((o) => h('tr', null,
            h('td', { 'data-label': 'Year', text: f.fy }), h('td', { 'data-label': 'Owner', text: o.owner.name }),
            h('td', { class: 'num', 'data-label': 'Loan interest', text: M(o.interest) }),
            h('td', { class: 'num', 'data-label': 'Principal', text: M(o.principal) }),
            h('td', { class: 'num', 'data-label': 'Interest before possession', text: M(o.preConstructionInterest) }),
            h('td', { class: 'num', 'data-label': 'Stamp duty + registration', text: M(o.stampDuty + o.registration) }),
            h('td', { class: 'num', 'data-label': 'TDS deducted', text: M(o.tdsDeducted) }),
            h('td', { class: 'num', 'data-label': 'Property tax', text: M(o.propertyTax) })))))))));
    }
    out.push(PA.card('Dates your CA may ask for', U.kv(C.keyDates(d).map((k) => [k[0], k[1] ? PA.fmtDate(k[1]) : 'Not yet']))));
    return h('div', null, out);
  }

  // ---------- yearly costs ----------
  function runningTab(d) {
    const ptax = d.links.find((l) => l.group === 'propertyTax');
    return PA.cardWith('Property tax, maintenance and other yearly costs',
      ptax ? U.linkButton(Object.assign({}, ptax, { title: 'Pay property tax' }), 'btn small') : null,
      PA.crud({
        id: 'running', noun: 'cost', rows: d.running, sort: (a, b) => (a.date < b.date ? 1 : -1), limit: 20,
        defaults: () => ({ kind: 'propertyTax', date: PA.today() }),
        empty: 'Nothing yet. Property tax and maintenance usually start after possession.',
        fields: [
          { key: 'date', label: 'Paid on', type: 'date', required: true },
          { key: 'kind', label: 'Kind', type: 'select', options: O.runningKind },
          { key: 'amount', label: 'Amount', type: 'money', min: 0 },
          { key: 'period', label: 'For the period', placeholder: 'e.g. 2027-28' },
          { key: 'files', label: 'Receipt', type: 'files', kind: 'paper' },
          { key: 'notes', label: 'Notes', type: 'textarea' },
        ],
        columns: [
          { label: 'Paid on', get: (x) => PA.fmtDate(x.date) },
          { label: 'Kind', get: (x) => PA.optLabel(O.runningKind, x.kind) },
          { label: 'Period', key: 'period' },
          { label: 'Amount', num: true, get: (x) => M(x.amount) },
          { label: 'Receipt', get: (x) => U.fileCount(x.files) },
        ],
      }));
  }
})();
