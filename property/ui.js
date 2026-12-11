// Property Desk: forms and small pieces used by several pages.
(function () {
  'use strict';
  const PA = window.PA;
  const h = PA.h, C = PA.pcalc, O = PA.opts;
  const U = (PA.pui = {});
  const num = C.num;

  U.M = (v) => PA.money(v);
  U.MC = (v) => PA.money(v, true);
  U.est = () => h('span', { class: 'est', title: 'Computed by this desk. The lender’s or the portal’s figure is the one that counts.', text: 'estimate' });
  U.d = () => PA.store.data;

  // ---------- option lists from the data ----------
  U.payerOptions = (d, withLoan) => [['', 'Not set']].concat(d.payers.map((p) => [p.id, p.name])).concat(withLoan ? [['loan', 'Home loan (bank pays out)']] : []);
  U.ownerOptions = (d) => [['', 'Not set']].concat(d.home.owners.map((o) => [o.id, o.name + (o.sharePct ? ' (' + o.sharePct + '%)' : '')]));
  U.stageOptions = (d) => [['', 'None']].concat(d.stages.map((s) => [s.id, s.name]));
  U.headOptions = (d) => [['', 'Agreement value (default)']].concat(d.costHeads.map((x) => [x.id, x.name]));
  U.demandLabel = (d, dm) => {
    const st = C.demandStatus(d, dm);
    return dm.name + ' · ' + (dm.raisedOn ? (st.short ? U.M(st.short) + ' to pay' : 'paid') : 'not raised');
  };
  // "For" on a payment: a demand ('d:id') or a cost head ('h:id').
  U.targetOptions = (d) => [['', 'Not linked yet']]
    .concat(d.demands.map((dm) => ['d:' + dm.id, 'Demand: ' + U.demandLabel(d, dm)]))
    .concat(d.costHeads.map((x) => ['h:' + x.id, 'Cost head: ' + x.name]));
  U.targetOf = (a) => (a ? (a.demandId ? 'd:' + a.demandId : a.costHeadId ? 'h:' + a.costHeadId : '') : '');
  U.allocFrom = (target, amount) => {
    if (!target) return null;
    return target.startsWith('d:') ? { demandId: target.slice(2), amount } : { costHeadId: target.slice(2), amount };
  };
  U.targetName = (d, a) => {
    if (a.demandId) { const dm = C.demand(d, a.demandId); return dm ? 'Demand: ' + dm.name : 'Deleted demand'; }
    const hd = C.head(d, a.costHeadId);
    return hd ? 'Cost head: ' + hd.name : 'Deleted cost head';
  };
  const refCheck = (v) => (v.ref && !/^[A-Za-z0-9]{1,4}$/.test(v.ref) ? 'Reference: keep only the last 4 characters (no full account or card numbers).' : null);

  // ---------- small pieces ----------
  U.problemChips = (problems) => (problems.length
    ? h('div', { class: 'problems' }, problems.map((x) => PA.chip(x.status, x.text)))
    : PA.chip('good', 'Matched'));
  U.alertList = (alerts) => h('div', { class: 'alert-list' }, alerts.map((a) =>
    h('a', { href: '#/' + a.page }, PA.chip(a.status, a.status === 'critical' ? 'Act now' : a.status === 'warning' ? 'Check' : 'Note'), h('span', { text: a.text }))));
  U.linkButton = (l, cls) => h('a', { class: cls || 'btn', href: PA.safeUrl(l.url), target: '_blank', rel: 'noopener noreferrer', title: l.note || l.url, text: l.title });
  U.kv = (pairs) => h('dl', { class: 'kv' }, pairs.filter((p) => p[1] != null && p[1] !== '').map((p) => [h('dt', { text: p[0] }), h('dd', null, p[1])]));
  U.statusChip = (st) => { const s = C.DEMAND_STATUS[st.status]; return PA.chip(s[0], s[1]); };
  U.fileCount = (ids) => ((ids || []).length ? PA.files.chips(ids) : null);

  // ---------- payment ----------
  U.openPayment = function (p, preset) {
    const d = U.d();
    const one = !p || (p.allocations || []).length <= 1;
    const fields = [
      { key: 'date', label: 'Date', type: 'date', required: true },
      { key: 'amount', label: 'Amount that moved', type: 'money', min: 0, hint: 'What actually went to the payee, without TDS kept back' },
      { key: 'from', label: 'Paid from', type: 'select', options: U.payerOptions(d, true) },
      { key: 'payee', label: 'Paid to', type: 'select', options: O.payee },
    ];
    if (one) fields.push({ key: 'target', label: 'For', type: 'select', options: U.targetOptions(d), full: true });
    fields.push(
      { key: 'mode', label: 'How', type: 'select', options: O.mode },
      { key: 'ref', label: 'Reference (last 4 only)', placeholder: 'e.g. 4821', hint: 'Never the full account or card number' });
    if (!p) {
      fields.push(
        { key: 'receiptNo', label: 'Receipt number', hint: 'Leave blank if no receipt yet' },
        { key: 'receiptAmount', label: 'Receipt amount', type: 'money', min: 0, hint: 'Blank = same as the amount' },
        { key: 'receiptFiles', label: 'Receipt photo or PDF', type: 'files', kind: 'paper' });
    }
    fields.push(
      { key: 'bankVerified', label: 'Seen in the bank or loan statement', type: 'checkbox' },
      { key: 'notes', label: 'Notes', type: 'textarea' });
    const values = p
      ? Object.assign({}, p, { from: C.isLoan(p) ? 'loan' : p.payerId || '', target: U.targetOf((p.allocations || [])[0]) })
      : Object.assign({ date: PA.today(), payee: 'builder', mode: 'bank', from: (d.payers.find((x) => x.kind === 'own') || {}).id || '' }, preset || {});
    PA.openForm({
      title: p ? 'Edit payment' : 'Add payment',
      fields, values,
      validate: (v) => (!(num(v.amount) > 0) ? 'Enter the amount.' : refCheck(v)),
      onSubmit: (v) => {
        let added = null;
        PA.update((dd) => {
          const base = {
            date: v.date, amount: num(v.amount), payee: v.payee, mode: v.from === 'loan' ? 'loan' : v.mode, ref: v.ref,
            source: v.from === 'loan' ? 'loan' : null, payerId: v.from === 'loan' ? null : v.from || null,
            bankVerified: v.bankVerified, notes: v.notes,
          };
          if (p) {
            const old = num(p.amount);
            Object.assign(p, base);
            if (one) {
              const a = (p.allocations || [])[0];
              const keepAmount = a && num(a.amount) !== old;
              const next = U.allocFrom(v.target, keepAmount ? num(a.amount) : base.amount);
              p.allocations = next ? [next] : [];
            }
          } else {
            added = Object.assign({ id: PA.uid() }, base, {
              allocations: [U.allocFrom(v.target, base.amount)].filter(Boolean),
              receipts: v.receiptNo || (v.receiptFiles || []).length || v.receiptAmount
                ? [{ id: PA.uid(), no: v.receiptNo, date: v.date, amount: v.receiptAmount == null ? base.amount : num(v.receiptAmount), files: v.receiptFiles || [] }]
                : [],
            });
            dd.payments.push(added);
          }
        });
        if (added) {
          PA.ui.openPayment = added.id;
          if (added.payee === 'builder' && C.tdsApplies(U.d()) !== false) setTimeout(() => U.tdsHelper(added), 0);
        }
      },
      onDelete: p ? () => PA.update((dd) => {
        dd.payments = dd.payments.filter((x) => x !== p);
        dd.tdsEntries.forEach((t) => { if (t.paymentId === p.id) t.paymentId = null; });
      }) : null,
    });
  };

  U.openAllocation = function (p, a) {
    const d = U.d();
    const left = num(p.amount) - C.sum(p.allocations, (x) => x.amount) + (a ? num(a.amount) : 0);
    PA.openForm({
      title: a ? 'Edit link' : 'Link part of this payment',
      note: 'Split one payment over several demands or cost heads. Unlinked now: ' + U.M(Math.max(0, left)) + '.',
      fields: [
        { key: 'target', label: 'For', type: 'select', options: U.targetOptions(d).slice(1), full: true },
        { key: 'amount', label: 'Amount', type: 'money', min: 0 },
      ],
      values: a ? { target: U.targetOf(a), amount: a.amount } : { amount: Math.max(0, left) },
      validate: (v) => (!v.target ? 'Choose what it is for.' : null),
      onSubmit: (v) => PA.update(() => {
        const next = U.allocFrom(v.target, num(v.amount));
        if (a) { delete a.demandId; delete a.costHeadId; Object.assign(a, next); } else (p.allocations = p.allocations || []).push(next);
      }),
      onDelete: a ? () => PA.update(() => { p.allocations = p.allocations.filter((x) => x !== a); }) : null,
    });
  };

  U.openReceipt = function (p, r) {
    PA.openForm({
      title: r ? 'Edit receipt' : 'Add receipt',
      fields: [
        { key: 'no', label: 'Receipt number' },
        { key: 'date', label: 'Date', type: 'date' },
        { key: 'amount', label: 'Amount on the receipt', type: 'money', min: 0 },
        { key: 'files', label: 'Photo or PDF', type: 'files', kind: 'paper' },
      ],
      values: r || { date: p.date, amount: p.amount },
      onSubmit: (v) => PA.update(() => { if (r) Object.assign(r, v); else (p.receipts = p.receipts || []).push(Object.assign({ id: PA.uid() }, v)); }),
      onDelete: r ? () => PA.update(() => { p.receipts = p.receipts.filter((x) => x !== r); }) : null,
    });
  };

  U.dismissTds = function (p) {
    PA.openForm({
      title: 'No TDS for this payment',
      note: 'Use this only when TDS really does not apply to this payment (your CA can tell). The Matching page then stops asking.',
      fields: [{ key: 'reason', label: 'Why', full: true, required: true }],
      values: { reason: p.tdsDismissed || '' },
      validate: (v) => (!v.reason ? 'Write a short reason.' : null),
      onSubmit: (v) => PA.update(() => { p.tdsDismissed = v.reason; }),
      onDelete: p.tdsDismissed ? () => PA.update(() => { delete p.tdsDismissed; }) : null,
    });
  };

  // ---------- TDS ----------
  // After a payment to the builder: "TDS at 1% of ₹x = ₹y. Add a TDS entry?" A calculator, not advice.
  U.tdsHelper = function (p) {
    const d = U.d();
    const a = (p.allocations || []).find((x) => x.demandId);
    const sug = C.tdsSuggest(d, a ? { demandId: a.demandId } : { amount: p.amount });
    const forms = C.formNames(d, p.date);
    const t = C.tdsDates(d, { date: p.date });
    const earlier = d.tdsEntries.filter((x) => x.depositedOn || x.ackRef).sort((x, y) => (String(C.tdsDeductedOn(d, x)) < String(C.tdsDeductedOn(d, y)) ? -1 : 1));
    const owners = d.home.owners.filter((o) => num(o.sharePct) > 0);
    const fields = [
      { key: 'base', label: 'TDS base', type: 'money', min: 0, hint: d.settings.tdsBase === 'inclGst' ? 'Amount with GST' : 'Amount without GST' },
      { key: 'amount', label: 'TDS amount', type: 'money', min: 0 },
      { key: 'paidBy', label: 'Paid by', type: 'select', options: U.payerOptions(d, false), hint: 'For a loan pay-out the buyer usually pays the TDS' },
    ];
    if (owners.length > 1) fields.push({ key: 'split', label: 'Split by ownership share, one entry per buyer', type: 'checkbox' });
    else fields.push({ key: 'buyerId', label: 'Buyer', type: 'select', options: U.ownerOptions(d) });
    fields.push(
      { key: 'instalment', label: 'Which instalment', type: 'select', options: O.instalment },
      { key: 'firstAckRef', label: 'First instalment acknowledgement number', hint: 'Asked by the form for later instalments' },
      { key: 'depositedOn', label: 'Deposited on', type: 'date', hint: 'Blank if not paid yet' },
      { key: 'ackRef', label: 'Acknowledgement number' });
    const applies = sug.applies == null ? ' The agreement and stamp-duty values are not entered, so the desk cannot tell whether TDS applies.' : '';
    PA.openForm({
      title: 'TDS for this payment',
      note: 'TDS at ' + sug.rate + '% of ' + U.M(sug.base) + ' = ' + U.M(sug.amount) + (sug.already ? ' (' + U.M(sug.already) + ' already recorded for this demand)' : '') + '.' +
        ' Deposit with ' + forms.tdsReturn + ' by ' + PA.fmtDate(t.depositDue) + ', then download ' + forms.tdsCertificate + ' by ' + PA.fmtDate(t.certDue) + '.' + applies +
        ' This is a calculator, not advice: confirm with your CA.',
      fields,
      values: {
        base: sug.base, amount: sug.amount, paidBy: p.payerId || (d.payers.find((x) => x.kind === 'own') || {}).id || '',
        split: true, buyerId: owners[0] ? owners[0].id : '',
        instalment: earlier.length ? 'later' : 'first', firstAckRef: earlier.length ? earlier[0].ackRef || '' : '',
      },
      submitLabel: 'Add TDS entry',
      onSubmit: (v) => PA.update((dd) => {
        const parts = v.split && owners.length > 1 ? C.tdsSplit(dd, num(v.amount), num(v.base)) : [{ buyerId: v.buyerId || null, amount: num(v.amount), base: num(v.base) }];
        parts.forEach((part) => dd.tdsEntries.push({
          id: PA.uid(), paymentId: p.id, demandId: a ? a.demandId : null, buyerId: part.buyerId, paidBy: v.paidBy || null,
          base: part.base, amount: part.amount, date: '', instalment: v.instalment, firstAckRef: v.firstAckRef,
          depositedOn: v.depositedOn, ackRef: v.ackRef, proofFiles: [], certFiles: [], certGivenOn: '', creditedByBuilderOn: '', notes: '',
        }));
      }),
    });
  };

  U.openTds = function (t, preset) {
    const d = U.d();
    const payOpts = [['', 'None']].concat(d.payments.slice().sort((a, b) => (a.date < b.date ? 1 : -1)).map((p) => [p.id, PA.fmtDate(p.date) + ' · ' + U.M(p.amount) + ' · ' + C.payerName(d, p)]));
    PA.openForm({
      title: t ? 'Edit TDS entry' : 'Add TDS entry',
      note: 'TDS is paid to the government, not the builder. Deposit due: ' + d.settings.tdsDepositDays + ' days after the end of the month of deduction. Certificate: ' + d.settings.tdsCertDays + ' days after that.',
      fields: [
        { key: 'paymentId', label: 'Payment', type: 'select', options: payOpts, full: true },
        { key: 'demandId', label: 'Demand', type: 'select', options: [['', 'None']].concat(d.demands.map((dm) => [dm.id, dm.name])) },
        { key: 'date', label: 'Date of deduction', type: 'date', hint: 'Blank = the payment date' },
        { key: 'buyerId', label: 'Buyer', type: 'select', options: U.ownerOptions(d) },
        { key: 'paidBy', label: 'Paid by', type: 'select', options: U.payerOptions(d, false) },
        { key: 'base', label: 'TDS base', type: 'money', min: 0 },
        { key: 'amount', label: 'TDS amount', type: 'money', min: 0 },
        { key: 'instalment', label: 'Which instalment', type: 'select', options: O.instalment },
        { key: 'firstAckRef', label: 'First instalment acknowledgement number' },
        { key: 'depositedOn', label: 'Deposited on', type: 'date' },
        { key: 'ackRef', label: 'Acknowledgement number' },
        { key: 'proofFiles', label: 'Payment proof (challan)', type: 'files', kind: 'paper' },
        { key: 'certFiles', label: 'TDS certificate', type: 'files', kind: 'paper' },
        { key: 'certGivenOn', label: 'Certificate given to builder on', type: 'date' },
        { key: 'creditedByBuilderOn', label: 'Builder credited it on', type: 'date', hint: 'As shown in the builder’s statement' },
        { key: 'notes', label: 'Notes', type: 'textarea' },
      ],
      values: t || Object.assign({ instalment: 'later' }, preset || {}),
      validate: (v) => (!(num(v.amount) > 0) ? 'Enter the TDS amount.' : !v.paymentId && !v.date ? 'Choose the payment or enter the date of deduction.' : null),
      onSubmit: (v) => PA.update((dd) => {
        const clean = Object.assign({}, v, { paymentId: v.paymentId || null, demandId: v.demandId || null, buyerId: v.buyerId || null, paidBy: v.paidBy || null });
        if (t) Object.assign(t, clean); else dd.tdsEntries.push(Object.assign({ id: PA.uid() }, clean));
      }),
      onDelete: t ? () => PA.update((dd) => { dd.tdsEntries = dd.tdsEntries.filter((x) => x !== t); }) : null,
    });
  };

  // ---------- demands and cost heads ----------
  U.openDemand = function (dm) {
    const d = U.d();
    PA.openForm({
      title: dm ? 'Edit demand' : 'Add demand',
      note: 'One line per stage of the builder’s payment schedule. Leave “raised on” blank until the demand letter comes.',
      fields: [
        { key: 'name', label: 'Name', required: true, placeholder: 'e.g. Slab 4' },
        { key: 'stageId', label: 'Construction stage', type: 'select', options: U.stageOptions(d) },
        { key: 'costHeadId', label: 'Cost head', type: 'select', options: U.headOptions(d) },
        { key: 'pct', label: 'Percent of the head', type: 'percent', min: 0, max: 100, hint: 'Fills the amount when it is blank' },
        { key: 'amount', label: 'Amount without GST', type: 'money', min: 0 },
        { key: 'gst', label: 'GST', type: 'money', min: 0 },
        { key: 'raisedOn', label: 'Raised on', type: 'date' },
        { key: 'dueDate', label: 'Due date', type: 'date', hint: 'Blank = raised on + ' + d.settings.demandDueDays + ' days' },
        { key: 'bankRequestOn', label: 'Asked the bank to pay on', type: 'date' },
        { key: 'files', label: 'Demand letter', type: 'files', kind: 'paper' },
        { key: 'notes', label: 'Notes', type: 'textarea' },
      ],
      values: dm || {},
      validate: (v) => (!v.name ? 'Give it a name.' : null),
      onSubmit: (v) => PA.update((dd) => {
        if (v.amount == null && v.pct != null) {
          const hd = C.head(dd, v.costHeadId) || C.agreementHead(dd);
          if (hd && hd.amount) v.amount = Math.round((num(hd.amount) * num(v.pct)) / 100);
        }
        if (dm) Object.assign(dm, v); else dd.demands.push(Object.assign({ id: PA.uid(), checks: {} }, v));
      }),
      onDelete: dm ? () => PA.update((dd) => {
        dd.demands = dd.demands.filter((x) => x !== dm);
        dd.payments.forEach((p) => { p.allocations = (p.allocations || []).filter((a) => a.demandId !== dm.id); });
      }) : null,
    });
  };

  U.headFields = () => [
    { key: 'name', label: 'Name', required: true },
    { key: 'kind', label: 'Kind', type: 'select', options: O.headKind, hint: 'Used for the yearly figures' },
    { key: 'payee', label: 'Paid to', type: 'select', options: O.payee },
    { key: 'amount', label: 'Amount without GST', type: 'money', hint: 'Negative for a discount or credit note' },
    { key: 'gst', label: 'GST', type: 'money', min: 0 },
    { key: 'notes', label: 'Notes', type: 'textarea' },
  ];
})();
