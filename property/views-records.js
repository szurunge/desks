// Page: Sharing & settings, and the starter content buttons used across the desk.
(function () {
  'use strict';
  const PA = window.PA;
  const h = PA.h, C = PA.pcalc, U = PA.pui, O = PA.opts, V = PA.views;
  const M = U.M;

  // ---------- starter content ----------
  const STARTERS = {
    costHeads: { label: 'Usual cost heads', add: (dd) => { dd.costHeads.push(...PA.starter.costHeads()); } },
    stages: { label: 'Usual construction stages', ask: true },
    docs: { label: 'Document checklist', add: (dd) => { dd.docs.push(...PA.starter.docs()); } },
    tasks: { label: 'Starter tasks', add: (dd) => { dd.tasks.push(...PA.starter.tasks()); } },
    links: { label: 'Portal links (Maharashtra)', add: (dd) => { dd.links.push(...PA.starter.links()); } },
  };
  U.addStarter = function (key) {
    if (key === 'stages') {
      PA.openForm({
        title: 'Add the usual stages',
        note: 'Booking, agreement, excavation, plinth, one line per slab, then finishing, occupancy certificate and possession. All editable.',
        fields: [{ key: 'floors', label: 'Number of slabs (floors)', type: 'number', min: 0, max: 80 }],
        values: { floors: 10 },
        onSubmit: (v) => PA.update((dd) => { dd.stages.push(...PA.starter.stages(v.floors)); dd.meta.starter.stages = PA.today(); }),
      });
      return;
    }
    PA.update((dd) => { STARTERS[key].add(dd); dd.meta.starter[key] = PA.today(); });
  };

  // ---------- home details ----------
  const HOME_FIELDS = [
    ['name', 'Name for this home', 'text', 'e.g. Flat 1204'],
    ['project', 'Project'], ['builder', 'Builder (brand)'],
    ['builderEntity', 'Builder entity as in the agreement', 'text', null, 'The company name the agreement and receipts are in'],
    ['builderPanLast4', 'Builder PAN, last 4 characters', 'text', null, 'Enough to check the TDS form; no full PAN needed'],
    ['builderResident', 'Builder is resident in India', 'select'],
    ['tower', 'Tower / wing'], ['unit', 'Flat number'], ['floor', 'Floor'], ['parking', 'Parking'],
    ['city', 'City'], ['state', 'State'],
    ['carpetAgreement', 'Carpet area in the agreement (sq ft)', 'number'], ['carpetRera', 'Carpet area on RERA (sq ft)', 'number'],
    ['carpetMeasured', 'Carpet area measured (sq ft)', 'number'],
    ['agreementValue', 'Agreement value', 'money', null, 'Without GST'],
    ['stampDutyValue', 'Stamp-duty (ready reckoner) value', 'money', null, 'From the registration papers; TDS is on the higher of the two'],
    ['bookingDate', 'Booked on', 'date'], ['agreementDate', 'Agreement signed on', 'date'],
    ['registrationDate', 'Agreement registered on', 'date'], ['registrationNo', 'Registration number'],
    ['promisedPossession', 'Promised possession', 'date'], ['graceMonths', 'Grace period (months)', 'number'],
    ['expectedPossession', 'Expected possession now', 'date'], ['possessionDate', 'Possession received on', 'date'],
    ['reraNo', 'RERA registration number'], ['reraLink', 'RERA project page link', 'url'],
    ['reraCompletion', 'RERA completion date', 'date'],
  ];
  function openHome() {
    const hm = U.d().home;
    const values = Object.assign({}, hm, {
      carpetAgreement: hm.carpetSqft.agreement, carpetRera: hm.carpetSqft.rera, carpetMeasured: hm.carpetSqft.measured,
      reraNo: hm.rera.no, reraLink: hm.rera.link, reraCompletion: hm.rera.completionDate,
    });
    PA.openForm({
      title: 'Home details',
      fields: HOME_FIELDS.map((f) => ({
        key: f[0], label: f[1], type: f[2] || 'text', placeholder: f[3], hint: f[4],
        options: f[0] === 'builderResident' ? [['yes', 'Yes'], ['no', 'No'], ['unknown', 'Not sure: ask your CA']] : undefined,
      })),
      values,
      validate: (v) => (v.builderPanLast4 && !/^[A-Za-z0-9]{1,4}$/.test(v.builderPanLast4) ? 'Builder PAN: keep only the last 4 characters.' : null),
      onSubmit: (v) => PA.update((dd) => {
        const x = dd.home;
        HOME_FIELDS.forEach((f) => { if (!/^(carpet|rera)/.test(f[0])) x[f[0]] = v[f[0]]; });
        x.carpetSqft = { agreement: v.carpetAgreement, rera: v.carpetRera, measured: v.carpetMeasured };
        Object.assign(x.rera, { no: v.reraNo, link: v.reraLink, completionDate: v.reraCompletion });
      }),
    });
  }

  function homeCard(d) {
    const x = d.home;
    const tdsLine = C.tdsApplies(d);
    return PA.cardWith('Home details', h('button', { 'data-edit': '', class: 'btn small', type: 'button', onclick: openHome }, 'Edit'),
      U.kv([
        ['Home', [x.name, x.project, x.tower && 'Tower ' + x.tower, x.unit && 'Flat ' + x.unit].filter(Boolean).join(' · ')],
        ['Builder', [x.builder, x.builderEntity].filter(Boolean).join(' · ')],
        ['Builder PAN', x.builderPanLast4 ? '…' + x.builderPanLast4 : ''],
        ['Where', [x.city, x.state].filter(Boolean).join(', ')],
        ['Agreement value', x.agreementValue ? M(x.agreementValue) : ''],
        ['Stamp-duty value', x.stampDutyValue ? M(x.stampDutyValue) : ''],
        ['TDS', tdsLine == null ? '' : tdsLine ? 'Applies (the higher value is ' + M(d.settings.tdsThreshold) + ' or more)' : 'Both values are below ' + M(d.settings.tdsThreshold)],
        ['Registered', [PA.fmtDate(x.registrationDate), x.registrationNo].filter(Boolean).join(' · ')],
        ['Promised possession', PA.fmtDate(x.promisedPossession) + (x.graceMonths ? ' + ' + x.graceMonths + ' months grace' : '')],
        ['RERA', [x.rera.no, x.rera.completionDate && 'completion ' + PA.fmtDate(x.rera.completionDate)].filter(Boolean).join(' · ')],
      ]),
      !x.name && !x.agreementValue ? h('p', { class: 'muted', text: 'Nothing entered yet. Start with Edit.' }) : null);
  }

  function ownersCard(d) {
    const total = C.sum(d.home.owners, (o) => o.sharePct);
    return PA.card('Owners',
      PA.note('The people named on the agreement, with their share. TDS can be split by these shares, one entry per buyer.'),
      d.home.owners.length && Math.abs(total - 100) > 0.01 ? PA.chip('warning', 'Shares add up to ' + PA.fix(total, 2) + '%, not 100%') : null,
      PA.crud({
        id: 'owners', noun: 'owner', rows: d.home.owners,
        fields: [{ key: 'name', label: 'Name', required: true }, { key: 'sharePct', label: 'Share (%)', type: 'percent', min: 0, max: 100 }],
        columns: [{ label: 'Name', key: 'name' }, { label: 'Share', num: true, get: (o) => (o.sharePct == null ? null : PA.fix(o.sharePct, 2) + '%') }],
      }));
  }

  function payersCard(d) {
    return PA.card('Who pays',
      PA.note('Where the money comes from, apart from the home loan (that one is built in). For example: own savings, a gift from parents.'),
      PA.crud({
        id: 'payers', noun: 'payer', rows: d.payers, defaults: { kind: 'own' },
        fields: [
          { key: 'name', label: 'Name', required: true, placeholder: 'e.g. Own savings' },
          { key: 'kind', label: 'Kind', type: 'select', options: O.payerKind },
          { key: 'note', label: 'Note', type: 'textarea' },
        ],
        columns: [{ label: 'Name', key: 'name' }, { label: 'Kind', get: (p) => PA.optLabel(O.payerKind, p.kind) }],
      }));
  }

  function rulesCard(d) {
    const s = d.settings;
    const open = () => PA.openForm({
      title: 'Rules and numbers',
      note: 'General rules as of 11 Dec 2026. Change them if your CA or the portal says otherwise.',
      fields: [
        { key: 'demandDueDays', label: 'Days to pay a demand', type: 'number', min: 0 },
        { key: 'tdsRatePct', label: 'TDS rate (%)', type: 'percent', min: 0 },
        { key: 'tdsBase', label: 'TDS on', type: 'select', options: O.tdsBase },
        { key: 'tdsThreshold', label: 'TDS applies from (whole deal)', type: 'money', min: 0 },
        { key: 'tdsDepositDays', label: 'TDS deposit: days after the month ends', type: 'number', min: 0 },
        { key: 'tdsCertDays', label: 'TDS certificate: days after the deposit due date', type: 'number', min: 0 },
        { key: 'tdsLateFeePerDay', label: 'Late fee a day (estimate)', type: 'money', min: 0 },
        { key: 'tdsInterestPct', label: 'Late deposit interest, % a month', type: 'percent', min: 0 },
        { key: 'tdsReturn', label: 'TDS form name (payments from 1 Apr 2026)' },
        { key: 'tdsCertificate', label: 'TDS certificate name (from 1 Apr 2026)' },
        { key: 'loanSharePct', label: 'Share of each demand the loan pays (%)', type: 'percent', min: 0, max: 100, hint: 'Blank = loan not paid out ÷ cost still to pay' },
        { key: 'delayInterestPct', label: 'RERA delay interest, % a year', type: 'percent', min: 0, hint: 'Maharashtra: SBI highest MCLR + 2 points; it changes' },
      ],
      values: Object.assign({}, s, s.formNames),
      onSubmit: (v) => PA.update((dd) => {
        const x = dd.settings;
        ['demandDueDays', 'tdsRatePct', 'tdsBase', 'tdsThreshold', 'tdsDepositDays', 'tdsCertDays', 'tdsLateFeePerDay', 'tdsInterestPct', 'loanSharePct', 'delayInterestPct']
          .forEach((k) => { x[k] = v[k]; });
        x.formNames = { tdsReturn: v.tdsReturn || 'Form 141', tdsCertificate: v.tdsCertificate || 'Form 132' };
      }),
    });
    return PA.cardWith('Rules and numbers', h('button', { 'data-edit': '', class: 'btn small', type: 'button', onclick: open }, 'Edit'),
      U.kv([
        ['Demand due', s.demandDueDays + ' days after it is raised'],
        ['TDS', s.tdsRatePct + '% of the ' + (s.tdsBase === 'inclGst' ? 'amount with GST' : 'amount without GST') + ', when the agreement or stamp-duty value is ' + M(s.tdsThreshold) + ' or more'],
        ['TDS dates', 'Deposit ' + s.tdsDepositDays + ' days after the end of the month; certificate ' + s.tdsCertDays + ' days after that'],
        ['TDS forms', s.formNames.tdsReturn + ' and ' + s.formNames.tdsCertificate + ' (before 1 Apr 2026: ' + PA.oldForms.tdsReturn + ' and ' + PA.oldForms.tdsCertificate + ')'],
        ['Loan share in the money plan', s.loanSharePct == null || s.loanSharePct === '' ? 'Automatic' : s.loanSharePct + '%'],
        ['RERA delay interest', s.delayInterestPct + '% a year'],
      ]),
      PA.note('This desk records and checks. It does not give tax, loan or legal advice: for those, ask your CA, lender or lawyer.'));
  }

  function starterCard(d) {
    const keys = Object.keys(STARTERS).filter((k) => k === 'costHeads' || k === 'stages' || PA.views[{ docs: 'documents', tasks: 'tasks', links: 'people' }[k]]);
    return PA.card('Starter content',
      PA.note('Common lists to start from. Each is added once and is fully editable.'),
      h('div', { class: 'row' }, keys.map((k) => d.meta.starter[k] || (k === 'costHeads' && d.costHeads.length) || (k === 'stages' && d.stages.length)
        ? PA.chip('good', STARTERS[k].label + ' added')
        : h('button', { 'data-edit': '', class: 'btn', type: 'button', onclick: () => U.addStarter(k) }, '+ ' + STARTERS[k].label))));
  }

  // ---------- Sharing with family ----------
  function shareCard() {
    const s = PA.sync;
    const owner = s && s.state !== 'off' && s.role === 'owner';
    return PA.card('Share with family (view only)',
      h('p', { text: 'Everything in Property Desk is visible to family you share it with. There is no hidden part: keep anything private in Life Desk.' }),
      h('ol', { class: 'howto' },
        h('li', { text: 'Turn on sync below (once), so this desk has a private repository.' }),
        h('li', { text: 'On GitHub, make a second token for the same repository with “Contents: Read-only” (see docs/setup-sync.md).' }),
        h('li', { text: 'Press “Invite code” below and paste that read-only token. Send the code to your father; tell him the passphrase in person or on a call, never in the same message.' }),
        h('li', { text: 'He follows docs/dad-iphone.md: add the app to the iPhone home screen, then “Join with invite code” inside that app.' })),
      h('div', { class: 'row' },
        h('button', { class: 'btn', type: 'button', onclick: () => U.previewDad(true) }, 'Preview as Dad'),
        owner ? null : h('span', { class: 'muted small', text: 'Sync is not on yet on this device.' })),
      PA.note('To take access away: delete the read-only token on GitHub. His app keeps what it already has but gets nothing new.'));
  }

  // On a view-only device (or in preview): sync status, download all, text size. Nothing to edit.
  function deviceView() {
    return h('div', { class: 'page' },
      PA.pageHead('This device', 'Family view: you can look at everything, changes are made on the owner’s phone.'),
      // In preview the owner's own sync card would show owner buttons Dad does not have.
      PA.ui.previewDad
        ? PA.card('Sync between devices', h('p', { class: 'muted', text: 'Here your father sees when his copy was last updated, “Sync now” and “Download all files”. Stop the preview to get your settings back.' }))
        : (PA.syncCard ? PA.syncCard() : null),
      PA.card('Reading comfort',
        h('p', { text: 'Text size: use “Text size” at the bottom of the menu (normal, large, larger).' }),
        h('p', { class: 'muted small', text: 'Files open on tap and are kept on this phone for offline use. “Download all files” in the card above saves every one now.' })));
  }

  // ---------- Sharing & settings ----------
  V.settings = function () {
    if (PA.readOnly) return deviceView();
    const d = U.d();
    return h('div', { class: 'page' },
      PA.pageHead('Sharing & settings', 'Home details, owners, payers, rules, family sharing and your data.'),
      homeCard(d),
      h('div', { class: 'grid cols-2' }, ownersCard(d), payersCard(d)),
      rulesCard(d),
      starterCard(d),
      shareCard(),
      PA.syncCard ? PA.syncCard() : null,
      PA.dataCard());
  };

})();
