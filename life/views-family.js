// Page: Family file (A7.4). One printable page for the family if you cannot be reached:
// who to call, every policy, accounts by name with the last 4 digits only, loans, the home,
// where the originals are kept, and the will. Built from data already in the desk.
(function () {
  'use strict';
  const PA = window.PA;
  const h = PA.h, C = PA.calc, O = PA.opts, V = PA.views;
  const num = C.num;
  const dash = '—';

  const table = (columns, rows, empty) => (rows.length
    ? h('div', { class: 'table-wrap' }, h('table', { class: 'stack' },
        h('thead', null, h('tr', null, columns.map((c) => h('th', { class: c.num ? 'num' : null, text: c.label })))),
        h('tbody', null, rows.map((r) => h('tr', null, columns.map((c) => {
          const v = c.get(r);
          return h('td', { class: c.num ? 'num' : null, 'data-label': c.label }, v == null || v === '' ? h('span', { class: 'muted', text: dash }) : v);
        }))))))
    : h('p', { class: 'muted', text: empty }));

  function editFamily() {
    const f = PA.store.data.family;
    PA.openForm({
      title: 'Originals and will',
      fields: [
        { key: 'originals', label: 'Where the original papers are kept', type: 'textarea', placeholder: 'e.g. Blue file in the bedroom cupboard; locker at the bank, key in the kitchen drawer' },
        { key: 'will', label: 'Will', type: 'select', options: O.will },
        { key: 'willWhere', label: 'Where the will is kept, and who has a copy', full: true },
        { key: 'notes', label: 'Anything else the family should know', type: 'textarea' },
      ],
      values: f,
      onSubmit: (v) => PA.update((d) => { Object.assign(d.family, v); }),
    });
  }

  V.family = function () {
    const d = PA.store.data, f = d.family, P = d.profile;
    const gaps = C.nomineeGaps(d);
    const home = PA.ui.home;
    const lastN = (x) => (x ? '…' + x : null);

    const root = h('div', { class: 'page family-file' },
      PA.pageHead('Family file', 'One page for your family if you cannot be reached. Print it and keep it with the original papers.',
        h('button', { class: 'btn primary', type: 'button', onclick: () => window.print() }, 'Print'),
        PA.readOnly ? null : h('button', { class: 'btn', type: 'button', onclick: editFamily }, 'Originals and will')),
      h('p', { class: 'print-only muted', text: (P.name ? P.name + ' · ' : '') + 'printed ' + PA.fmtDate(PA.today()) + ' from Life Desk' }));

    // nominee check (screen only)
    root.append(h('section', { class: 'card no-print' + (gaps.length ? ' callout' : '') },
      h('h2', { text: gaps.length ? 'Nominee check: ' + gaps.length + ' without a nominee' : 'Nominee check: all recorded' }),
      gaps.length
        ? h('div', { class: 'list' }, gaps.map((g) => h('a', { class: 'list-row', href: '#/' + g.page },
            h('span', { class: 'list-main' }, h('span', { class: 'list-title', text: g.name }), h('span', { class: 'muted', text: g.kind + ' · no nominee recorded' })),
            PA.chip('warning', 'Add'))))
        : h('p', { class: 'muted', text: 'Every life policy and bank or investment account here has a nominee recorded.' }),
      PA.note('Checks life, accident and term policies, and bank, deposit, EPF/PPF/NPS, fund and share accounts. It only reads what is typed here: confirm the nominee with the bank or insurer.')));

    // who to call
    root.append(PA.card('Who to call',
      PA.crud({
        id: 'fcontacts', noun: 'contact', rows: f.contacts,
        empty: 'Add the people your family should call first: a trusted relative, your manager or HR, your CA, the insurance agent.',
        columns: [
          { label: 'Name', get: (r) => r.name },
          { label: 'Who they are', get: (r) => r.relation },
          { label: 'Phone', get: (r) => r.phone },
          { label: 'For what', get: (r) => r.note },
        ],
        fields: [
          { key: 'name', label: 'Name', required: true },
          { key: 'relation', label: 'Who they are', placeholder: 'e.g. Brother, HR at work, CA' },
          { key: 'phone', label: 'Phone', type: 'tel' },
          { key: 'note', label: 'Call them for', placeholder: 'e.g. Salary, PF and group insurance claims', full: true },
        ],
      })));

    // policies
    root.append(PA.card('Insurance',
      table([
        { label: 'Insurer', get: (p) => [p.insurer, p.plan].filter(Boolean).join(' · ') },
        { label: 'Type', get: (p) => PA.optLabel(O.policyType, p.type) },
        { label: 'Cover', num: true, get: (p) => (num(p.cover) ? PA.money(p.cover) : null) },
        { label: 'Covers', get: (p) => p.covers },
        { label: 'Nominee', get: (p) => p.nominee || (['term', 'life', 'accident'].includes(p.type) ? PA.chip('warning', 'Not recorded') : null) },
        { label: 'Policy no.', get: (p) => lastN(p.ref) },
        { label: 'Paper kept at', get: (p) => p.where || ((p.files || []).length ? 'In Life Desk (attached)' : null) },
      ], d.policies, 'No policies listed on the Insurance page.')));

    // accounts
    root.append(PA.card('Bank and investment accounts',
      table([
        { label: 'Name', get: (a) => a.name },
        { label: 'Type', get: (a) => PA.optLabel(O.assetClass, a.cls) },
        { label: 'Bank or platform', get: (a) => a.where },
        { label: 'Account no.', get: (a) => lastN(a.last4) },
        { label: 'Nominee', get: (a) => a.nominee },
        { label: 'Value', num: true, get: (a) => PA.money(a.value) },
      ], d.assets, 'No accounts listed on the Net worth page.'),
      PA.note('Last 4 digits only. The bank or platform finds the account from the name, the last digits and a death certificate; it never needs a password from you.')));

    // loans and the home
    const loanRows = d.loans.slice();
    root.append(PA.card('Loans',
      table([
        { label: 'Loan', get: (l) => l.name },
        { label: 'Lender', get: (l) => l.lender },
        { label: 'Owed', num: true, get: (l) => PA.money(l.outstanding) },
        { label: 'EMI', num: true, get: (l) => (num(l.emi) ? PA.money(l.emi) + (num(l.dueDay) ? ' on day ' + l.dueDay : '') : null) },
      ], loanRows, 'No loans listed.'),
      home && home.version
        ? h('p', null, h('strong', { text: 'Home: ' + (home.name || 'flat') }),
            h('span', { text: ' · paid ' + PA.money(home.paid) + (home.loan ? ' · home loan about ' + PA.money(home.loan.balance) : '') + '. Details are in Property Desk.' }))
        : null,
      PA.note('Ask each lender whether the loan has loan insurance; it may pay off the balance.')));

    // originals and will
    root.append(PA.card('Original papers and will',
      h('dl', { class: 'kv' },
        h('dt', { text: 'Originals kept at' }), h('dd', { class: 'pre', text: f.originals || dash }),
        h('dt', { text: 'Will' }), h('dd', { text: PA.optLabel(O.will, f.will) + (f.willWhere ? ' · ' + f.willWhere : '') }),
        f.notes ? h('dt', { text: 'Also' }) : null, f.notes ? h('dd', { class: 'pre', text: f.notes }) : null),
      f.will === 'none' ? h('p', { class: 'no-print' }, PA.chip('warning', 'No will yet'), h('span', { text: ' With a child on the way, a simple will naming a guardian is worth doing. A lawyer can help.' })) : null));

    root.append(PA.note('This page leaves out passwords, PINs and full account or ID numbers on purpose. Keep it with the originals, and tell your family where it is.'));
    return root;
  };
})();
