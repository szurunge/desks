// Pages: Cost & schedule, Payments, Matching.
(function () {
  'use strict';
  const PA = window.PA;
  const h = PA.h, C = PA.pcalc, U = PA.pui, O = PA.opts, V = PA.views;
  const M = U.M, MC = U.MC, num = C.num;

  const openPayment = (id) => { PA.ui.openPayment = id; PA.go('payments'); PA.render(); };
  const openDemand = (id) => { PA.ui.openDemand = id; PA.ui.tabs.cost = 'schedule'; PA.go('cost'); PA.render(); };
  PA.pui.openPaymentPage = openPayment;
  PA.pui.openDemandPage = openDemand;
  const fab = () => h('button', { 'data-edit': '', class: 'fab', type: 'button', 'aria-label': 'Add payment', onclick: () => U.openPayment(null) }, '+');

  // ---------- Cost & schedule ----------
  V.cost = function () {
    return h('div', { class: 'page' },
      PA.pageHead('Cost & schedule', 'What the home costs, what the builder has asked for, and what is coming.',
        h('button', { 'data-edit': '', class: 'btn', type: 'button', onclick: () => U.openDemand(null) }, '+ Add demand')),
      PA.tabs('cost', [
        { id: 'schedule', label: 'Payment schedule', render: scheduleTab },
        { id: 'sheet', label: 'Cost sheet', render: sheetTab },
        { id: 'plan', label: 'Money plan', render: planTab },
      ], 'schedule'));
  };

  function scheduleTab() {
    const d = U.d();
    const out = [];
    C.scheduleCheck(d).forEach((s) => {
      out.push(h('p', null, s.ok
        ? PA.chip('good', 'Schedule covers all of ' + s.head.name)
        : PA.chip('warning', 'Schedule covers ' + PA.pct(s.ratio) + ' of ' + s.head.name + ', ' + M(Math.abs(s.diff)) + (s.diff > 0 ? ' not scheduled' : ' more than the head'))));
    });
    const open = C.demand(d, PA.ui.openDemand);
    if (open) out.push(demandDetail(d, open));
    if (!d.demands.length) {
      out.push(PA.card('Builder’s payment schedule',
        h('p', { class: 'muted', text: 'Add one line per stage of the schedule in your agreement (for example: booking 10%, plinth 10%, each slab 5%). The percent fills the amount from the agreement value.' }),
        h('div', { class: 'row' }, h('button', { 'data-edit': '', class: 'btn primary', type: 'button', onclick: () => U.openDemand(null) }, '+ Add demand'))));
      return h('div', null, out);
    }
    const rows = d.demands.map((dm) => ({ dm, st: C.demandStatus(d, dm) }));
    out.push(PA.cardWith('Demands', h('span', { class: 'small muted', text: 'Paid against due, TDS included' }),
      h('div', { class: 'meter-list' }, rows.map((r) => {
        const status = { paid: 'good', overpaid: 'warning', overdue: 'critical', part: 'warning' }[r.st.status];
        return h('button', { class: 'meter-row demand', type: 'button', 'data-fid': 'dm:' + r.dm.id, onclick: () => { PA.ui.openDemand = r.dm.id; PA.render(); } },
          h('span', { text: r.dm.name }),
          PA.meter(r.st.due ? r.st.settled / r.st.due : 0, { status, label: r.dm.name }),
          h('span', { class: 'meter-val' }, U.statusChip(r.st), ' ', MC(r.st.settled) + ' / ' + MC(r.st.due)));
      })),
      PA.chartTable([
        { label: 'Demand', get: (r) => r.dm.name },
        { label: 'Raised', get: (r) => PA.fmtDate(r.dm.raisedOn) },
        { label: 'Due by', get: (r) => PA.fmtDate(r.st.dueDate) },
        { label: 'Due', num: true, get: (r) => M(r.st.due) },
        { label: 'Settled', num: true, get: (r) => M(r.st.settled) },
        { label: 'Status', get: (r) => U.statusChip(r.st) },
      ], rows)));
    out.push(cumulativeCard(d));
    return h('div', null, out);
  }

  function demandDetail(d, dm) {
    const st = C.demandStatus(d, dm);
    const flags = C.demandFlags(d, dm);
    const allocs = C.allocations(d).filter((a) => a.demandId === dm.id);
    const tds = C.tdsFor(d, dm);
    const stage = C.stage(d, dm.stageId);
    dm.checks = dm.checks || {};
    return h('section', { class: 'card detail' },
      h('div', { class: 'card-head' }, h('h2', null, dm.name, U.statusChip(st)),
        h('div', { class: 'row' },
          h('button', { 'data-edit': '', class: 'btn small', type: 'button', onclick: () => U.openDemand(dm) }, 'Edit'),
          st.short ? h('button', { 'data-edit': '', class: 'btn small primary', type: 'button', onclick: () => U.openPayment(null, { target: 'd:' + dm.id, amount: Math.max(0, st.short - (C.tdsApplies(d) === false ? 0 : C.tdsSuggest(d, { demandId: dm.id }).amount)) }) }, 'Add payment for it') : null,
          h('button', { class: 'btn-x', type: 'button', 'aria-label': 'Close', onclick: () => { PA.ui.openDemand = null; PA.render(); } }, '×'))),
      U.kv([
        ['Due', M(st.due) + ' (' + M(dm.amount) + ' + GST ' + M(dm.gst) + ')'],
        ['Settled', M(st.settled) + (st.short ? ' · ' + M(st.short) + ' to pay' : '')],
        ['Stage', stage ? stage.name + ' · ' + PA.optLabel(O.stageStatus, stage.status) : ''],
        ['Raised on', PA.fmtDate(dm.raisedOn)], ['Due by', PA.fmtDate(st.dueDate)], ['Asked the bank on', PA.fmtDate(dm.bankRequestOn)],
        ['Demand letter', U.fileCount(dm.files)], ['Notes', dm.notes],
      ]),
      flags.length ? h('div', { class: 'problems' }, flags.map((f) => PA.chip(f.status, f.text))) : null,
      h('h3', { text: 'Paid against it' }),
      allocs.length || tds.length
        ? h('div', { class: 'sub-list' },
            allocs.map((a) => h('div', null, h('span', { text: PA.fmtDate(a.payment.date) + ' · ' + C.payerName(d, a.payment) }),
              h('button', { class: 'btn-link', type: 'button', onclick: () => openPayment(a.payment.id) }, M(a.amount)))),
            tds.map((t) => h('div', null, h('span', { text: 'TDS' + (C.owner(d, t.buyerId) ? ' · ' + C.owner(d, t.buyerId).name : '') }), h('span', { text: M(t.amount) }))))
        : h('p', { class: 'muted', text: 'Nothing yet.' }),
      h('h3', { text: 'Check before paying' }),
      PA.checklist({ id: 'dmc-' + dm.id, items: PA.starter.demandChecks, state: dm.checks }));
  }

  // Cumulative demanded against cumulative paid, both as steps.
  function cumulativeCard(d) {
    const demanded = PA.stepPoints(d.demands.filter((dm) => dm.raisedOn).map((dm) => ({ t: dm.raisedOn, y: C.demandDue(dm) })), PA.today());
    const paidEv = C.allocations(d).filter((a) => a.demandId).map((a) => ({ t: a.payment.date, y: a.amount }))
      .concat(d.tdsEntries.filter((t) => t.demandId).map((t) => ({ t: C.tdsDeductedOn(d, t), y: num(t.amount) })));
    const paid = PA.stepPoints(paidEv, PA.today());
    if (demanded.length < 2) return null;
    const table = demanded.filter((p) => !p.step).map((p) => ({ t: p.t, demanded: p.y, paid: (paid.filter((q) => q.t <= p.t).pop() || { y: 0 }).y }));
    return PA.card('Demanded against paid, over time',
      PA.lineChart({
        series: [{ name: 'Demanded', color: 'var(--series-2)', points: demanded }, { name: 'Paid (with TDS)', color: 'var(--series-1)', points: paid }],
        yFmt: (v) => MC(v), label: 'Cumulative demanded against cumulative paid',
        tipFmt: (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }),
        xFmt: (t) => new Date(t).toLocaleDateString('en-GB', { month: 'short', year: '2-digit' }),
      }),
      PA.chartTable([
        { label: 'On', get: (r) => PA.fmtDate(r.t) },
        { label: 'Demanded so far', num: true, get: (r) => M(r.demanded) },
        { label: 'Paid so far', num: true, get: (r) => M(r.paid) },
      ], table));
  }

  function sheetTab() {
    const d = U.d();
    const total = C.totalCost(d);
    const paid = (hd) => C.headPaid(d, hd);
    return h('div', null,
      PA.card('Cost sheet',
        PA.note('Every cost of the home, each with its own GST. GST is never a head of its own, so it is not counted twice. Paid = payments linked to the head or its demands, plus TDS.'),
        PA.crud({
          id: 'heads', noun: 'cost head', rows: d.costHeads, fields: U.headFields(),
          defaults: { kind: 'other', payee: 'builder' },
          empty: 'No cost heads yet. Add the usual list and fill in the amounts from your cost sheet.',
          extra: d.costHeads.length || d.meta.starter.costHeads ? null : h('button', { 'data-edit': '', class: 'btn', type: 'button', onclick: () => PA.pui.addStarter('costHeads') }, 'Add the usual cost heads'),
          columns: [
            { label: 'Head', key: 'name' },
            { label: 'Paid to', get: (x) => PA.optLabel(O.payee, x.payee).replace(/ \(.*\)/, '') },
            { label: 'Amount', num: true, get: (x) => (x.amount == null ? null : M(x.amount)) },
            { label: 'GST', num: true, get: (x) => (x.gst ? M(x.gst) : null) },
            { label: 'Total', num: true, get: (x) => M(C.headTotal(x)) },
            { label: 'Paid', num: true, get: (x) => M(paid(x).settled) },
            { label: 'Left', num: true, get: (x) => M(C.headTotal(x) - paid(x).settled) },
          ],
          totalRow: () => h('tr', { class: 'total' },
            h('td', { 'data-label': '', text: 'Total cost' }), h('td', { 'data-label': '' }), h('td', { 'data-label': '' }), h('td', { 'data-label': '' }),
            h('td', { class: 'num', 'data-label': 'Total', text: M(total) }),
            h('td', { class: 'num', 'data-label': 'Paid', text: M(C.paidTotal(d)) }),
            h('td', { class: 'num', 'data-label': 'Left', text: M(total - C.paidTotal(d)) }), h('td', { class: 'act' })),
        })));
  }

  function planTab() {
    const d = U.d();
    const mp = C.moneyPlan(d);
    const out = [];
    out.push(h('div', { class: 'grid cols-3' },
      PA.stat({ label: 'Own money needed, next 3 months', value: M(mp.own3) }),
      PA.stat({ label: 'Next 6 months', value: M(mp.own6) }),
      PA.stat({ label: 'Next 12 months', value: M(mp.own12) })));
    const share = d.settings.loanSharePct != null && d.settings.loanSharePct !== '' ? 'your setting' : 'loan not paid out ÷ cost still to pay';
    out.push(PA.card('Coming months',
      PA.note('Raised demands still to pay count in this month; the rest in the month their stage is expected (set on the Progress page). The loan is assumed to cover ' + PA.pct(mp.share) + ' of each (' + share + '), until the sanction runs out. Estimate.'),
      mp.runsOut ? PA.chip('warning', 'The sanctioned loan runs out in ' + PA.fmtMonth(mp.runsOut, true)) : null,
      PA.stackCols(mp.months.map((r) => ({ label: PA.fmtMonth(r.month), parts: [{ name: 'Home loan', value: r.loan, slot: 3 }, { name: 'Own money', value: r.own, slot: 1 }] })),
        { fmt: MC, label: 'Money needed per month, split loan and own money', empty: 'Nothing coming. Add demands and the expected stage dates to see the plan.' }),
      mp.months.length ? PA.chartTable([
        { label: 'Month', get: (r) => PA.fmtMonth(r.month, true) },
        { label: 'Demands', get: (r) => r.items.map((x) => x.demand.name).join(', ') },
        { label: 'Total', num: true, get: (r) => M(r.total) },
        { label: 'Home loan', num: true, get: (r) => M(r.loan) },
        { label: 'Own money', num: true, get: (r) => M(r.own) },
      ], mp.months) : null,
      mp.undated.length ? PA.note('Not dated yet (no expected stage date): ' + mp.undated.map((x) => x.demand.name + ' ' + M(x.amount)).join(', ') + '.') : null,
      mp.notScheduled ? PA.note(M(mp.notScheduled) + ' of the cost sheet is not in any demand yet, so it is not in this plan.') : null));
    return h('div', null, out);
  }

  // ---------- Payments ----------
  V.payments = function () {
    const d = U.d();
    const rows = d.payments.slice().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    const open = C.payment(d, PA.ui.openPayment);
    const split = C.fundingSplit(d);
    const root = h('div', { class: 'page' },
      PA.pageHead('Payments', 'Every payment: who paid, to whom, for what, receipts and TDS.',
        h('button', { 'data-edit': '', class: 'btn primary', type: 'button', onclick: () => U.openPayment(null) }, '+ Add payment')));
    if (open) root.append(paymentDetail(d, open));
    if (!rows.length) {
      root.append(PA.card('No payments yet',
        h('p', { class: 'muted', text: 'Add each payment as it happens: booking amount, each demand, stamp duty, registration, and every loan pay-out by the bank (choose “Home loan” as paid from).' }),
        d.payers.length ? null : h('p', null, 'First add who pays (own savings, family) in ', PA.link('settings', 'Settings'), '.')));
      root.append(fab());
      return root;
    }
    root.append(PA.card('Paid by',
      PA.hbars(split.map((g) => ({ label: g.name, value: g.total })), { fmt: MC }),
      PA.chartTable([
        { label: 'Paid by', get: (g) => g.name },
        { label: 'Payments', num: true, get: (g) => M(g.cash) },
        { label: 'TDS', num: true, get: (g) => M(g.tds) },
        { label: 'Total', num: true, get: (g) => M(g.total) },
      ], split)));
    root.append(PA.card('All payments',
      h('div', { class: 'table-wrap' }, h('table', { class: 'stack' },
        h('thead', null, h('tr', null, ['Date', 'Amount', 'From', 'To', 'For', 'TDS', 'Check'].map((t, i) => h('th', { class: i === 1 || i === 5 ? 'num' : null, text: t })))),
        h('tbody', null, rows.map((p) => {
          const probs = C.paymentProblems(d, p);
          const tds = C.sum(d.tdsEntries.filter((t) => t.paymentId === p.id), (t) => t.amount);
          const fors = (p.allocations || []).map((a) => U.targetName(d, a).replace(/^(Demand|Cost head): /, ''));
          return h('tr', { class: 'clickable' + (p.id === PA.ui.openPayment ? ' today-row' : ''), onclick: () => { PA.ui.openPayment = p.id; PA.render(); window.scrollTo(0, 0); } },
            h('td', { 'data-label': 'Date', text: PA.fmtDate(p.date) }),
            h('td', { class: 'num', 'data-label': 'Amount', text: M(p.amount) }),
            h('td', { 'data-label': 'From', text: C.payerName(d, p) }),
            h('td', { 'data-label': 'To', text: PA.optLabel(O.payee, p.payee).replace(/ \(.*\)/, '') }),
            h('td', { 'data-label': 'For', text: fors.join(', ') || '—' }),
            h('td', { class: 'num', 'data-label': 'TDS', text: tds ? M(tds) : '—' }),
            h('td', { 'data-label': 'Check' }, probs.length ? PA.chip(probs.some((x) => x.status !== 'info') ? 'warning' : 'info', probs.length === 1 ? probs[0].text : probs.length + ' to check') : PA.chip('good', 'Matched')));
        }))))));
    root.append(fab());
    return root;
  };

  function paymentDetail(d, p) {
    const probs = C.paymentProblems(d, p);
    const tds = d.tdsEntries.filter((t) => t.paymentId === p.id);
    const linked = C.sum(p.allocations, (a) => a.amount);
    return h('section', { class: 'card detail' },
      h('div', { class: 'card-head' },
        h('h2', { text: M(p.amount) + ' on ' + PA.fmtDate(p.date) }),
        h('div', { class: 'row' },
          h('button', { 'data-edit': '', class: 'btn small', type: 'button', onclick: () => U.openPayment(p) }, 'Edit'),
          h('button', { class: 'btn-x', type: 'button', 'aria-label': 'Close', onclick: () => { PA.ui.openPayment = null; PA.render(); } }, '×'))),
      U.kv([
        ['From', C.payerName(d, p)], ['To', PA.optLabel(O.payee, p.payee)], ['How', PA.optLabel(O.mode, p.mode)],
        ['Reference', p.ref ? '…' + p.ref : ''], ['Seen in statement', p.bankVerified ? 'Yes' : 'Not yet'],
        ['No TDS because', p.tdsDismissed || ''], ['Notes', p.notes],
      ]),
      U.problemChips(probs),
      h('h3', { text: 'For (' + M(linked) + ' of ' + M(p.amount) + ' linked)' }),
      h('div', { class: 'sub-list' }, (p.allocations || []).map((a) => h('div', null,
        a.demandId ? h('button', { class: 'btn-link', type: 'button', onclick: () => openDemand(a.demandId) }, U.targetName(d, a)) : h('span', { text: U.targetName(d, a) }),
        h('span', { class: 'row' }, h('span', { text: M(a.amount) }), h('button', { 'data-edit': '', class: 'btn-link', type: 'button', onclick: () => U.openAllocation(p, a) }, 'Edit'))))),
      h('div', { class: 'row' }, h('button', { 'data-edit': '', class: 'btn small', type: 'button', onclick: () => U.openAllocation(p, null) }, '+ Link to a demand or cost head')),
      h('h3', { text: 'Receipts' }),
      (p.receipts || []).length
        ? h('div', { class: 'sub-list' }, p.receipts.map((r) => h('div', null,
            h('span', { text: (r.no || 'No number') + ' · ' + PA.fmtDate(r.date) + ' · ' + M(r.amount) }),
            h('span', { class: 'row' }, U.fileCount(r.files), h('button', { 'data-edit': '', class: 'btn-link', type: 'button', onclick: () => U.openReceipt(p, r) }, 'Edit')))))
        : null,
      h('div', { class: 'row' }, h('button', { 'data-edit': '', class: 'btn small', type: 'button', onclick: () => U.openReceipt(p, null) }, '+ Add receipt')),
      h('h3', { text: 'TDS' }),
      tds.length
        ? h('div', { class: 'sub-list' }, tds.map((t) => {
            const tp = C.tdsProblems(d, t);
            const ow = C.owner(d, t.buyerId);
            return h('div', null,
              h('span', { text: M(t.amount) + (ow ? ' · ' + ow.name : '') + (t.depositedOn ? ' · deposited ' + PA.fmtDate(t.depositedOn) : '') }),
              h('span', { class: 'row' }, tp.length ? PA.chip(tp[0].status, PA.pcalc.PROBLEM_LABEL[tp[0].kind]) : PA.chip('good', 'Done'),
                h('button', { 'data-edit': '', class: 'btn-link', type: 'button', onclick: () => U.openTds(t) }, 'Edit')));
          }))
        : null,
      h('div', { class: 'row' },
        h('button', { 'data-edit': '', class: 'btn small', type: 'button', onclick: () => U.tdsHelper(p) }, '+ Add TDS'),
        p.payee === 'builder' && !tds.length ? h('button', { 'data-edit': '', class: 'btn-link', type: 'button', onclick: () => U.dismissTds(p) }, p.tdsDismissed ? 'Change “no TDS” reason' : 'TDS does not apply to this payment') : null));
  }

  // ---------- Matching ----------
  V.matching = function () {
    const d = U.d();
    const m = C.matching(d);
    const root = h('div', { class: 'page' }, PA.pageHead('Matching', 'Every payment against its demand, receipt, TDS and statements.'));
    root.append(h('section', { class: 'card hero' },
      h('div', { class: 'label', text: 'Fully matched' }),
      h('div', { class: 'figure-line' }, M(m.matched) + ' of ' + M(m.total) + ' paid ', h('span', { class: 'muted', text: '(' + PA.pct(m.ratio) + ')' })),
      PA.meter(m.ratio || 0, { status: m.ratio === 1 ? 'good' : null, label: 'Matched' }),
      PA.note('A payment is matched when it is fully linked to demands or cost heads, has receipts that agree, is seen in the statement, and has its TDS recorded (when TDS applies).')));
    if (m.types.length) {
      root.append(h('div', { class: 'grid cols-4' }, m.types.slice(0, 8).map((t) =>
        PA.stat({ label: t.label, value: String(t.count), sub: t.amount ? M(t.amount) : null }))));
    }
    const ex = [];
    const RANK = { critical: 0, warning: 1, info: 2 };
    m.payments.forEach((r) => r.problems.forEach((x) => ex.push({ x, what: 'Payment ' + M(r.payment.amount) + ' on ' + PA.fmtDate(r.payment.date), go: () => openPayment(r.payment.id) })));
    m.tds.forEach((r) => r.problems.forEach((x) => ex.push({ x, what: 'TDS ' + M(r.entry.amount) + (C.owner(d, r.entry.buyerId) ? ' (' + C.owner(d, r.entry.buyerId).name + ')' : '') + (r.dates.deductedOn ? ' of ' + PA.fmtDate(r.dates.deductedOn) : ''), go: () => (r.entry.paymentId ? openPayment(r.entry.paymentId) : U.openTds(r.entry)) })));
    m.demands.forEach((r) => r.problems.forEach((x) => ex.push({ x, what: 'Demand ' + r.demand.name, go: () => openDemand(r.demand.id) })));
    ex.sort((a, b) => RANK[a.x.status] - RANK[b.x.status] || num(b.x.amount) - num(a.x.amount));
    root.append(PA.card('To check' + (ex.length ? ' (' + ex.length + ')' : ''),
      ex.length
        ? h('div', { class: 'table-wrap' }, h('table', { class: 'stack' },
            h('thead', null, h('tr', null, h('th', { text: 'What' }), h('th', { text: 'Problem' }), h('th', { class: 'act' }))),
            h('tbody', null, ex.map((e) => h('tr', { class: 'clickable', onclick: (ev) => { if (!ev.target.closest('button')) e.go(); } },
              h('td', { 'data-label': 'What', text: e.what }),
              h('td', { 'data-label': 'Problem' }, PA.chip(e.x.status, e.x.text)),
              h('td', { class: 'act keep' }, h('button', { class: 'btn-link', type: 'button', onclick: e.go }, 'Open')))))))
        : h('p', { text: d.payments.length ? 'Everything matches.' : 'Nothing to match yet. Add payments first.' })));
    root.append(h('div', { class: 'grid cols-2' }, builderCard(d, m.builder), lenderCard(d, m.lender)));
    return root;
  };

  function diffChip(diff, okText) {
    return Math.abs(diff) < 1 ? PA.chip('good', okText) : PA.chip('warning', 'They show ' + M(Math.abs(diff)) + (diff > 0 ? ' more' : ' less') + ' than this desk');
  }

  function builderCard(d, b) {
    return PA.card('Builder’s statement',
      b ? [
        U.kv([['As of', PA.fmtDate(b.statement.asOf)], ['Builder shows received', M(b.theirs)], ['This desk (payments + TDS credited)', M(b.ours)]]),
        diffChip(b.diff, 'Agrees with this desk'),
        b.after.length ? PA.note(b.after.length + ' payment(s) of ' + M(b.afterTotal) + ' came after this statement.') : null,
      ] : h('p', { class: 'muted', text: 'Ask the builder for a statement of account and record its total here.' }),
      PA.crud({
        id: 'bstat', noun: 'statement', rows: d.builderStatements, limit: 3,
        sort: (a, z) => (a.asOf < z.asOf ? 1 : -1),
        fields: [
          { key: 'asOf', label: 'As of', type: 'date', required: true },
          { key: 'totalReceived', label: 'Total received (as shown)', type: 'money', min: 0 },
          { key: 'files', label: 'Statement', type: 'files', kind: 'paper' },
        ],
        columns: [{ label: 'As of', get: (x) => PA.fmtDate(x.asOf) }, { label: 'Received', num: true, get: (x) => M(x.totalReceived) }, { label: 'File', get: (x) => U.fileCount(x.files) }],
      }));
  }

  function lenderCard(d, l) {
    return PA.card('Lender’s statement',
      l ? [
        U.kv([['As of', PA.fmtDate(l.statement.asOf)], ['Lender shows paid out', M(l.statement.totalDisbursed)], ['This desk (loan pay-outs)', M(l.disbursedOurs)]]),
        diffChip(l.disbursedDiff, 'Pay-outs agree'),
        l.outstandingDiff != null ? h('p', { class: 'small' }, 'Outstanding: lender ' + M(l.statement.outstanding) + ', this desk ' + M(l.outstandingEstimate) + ' ', U.est(), '. The lender’s figure counts; the Loan page starts from it.') : null,
      ] : h('p', { class: 'muted', text: 'Record the lender’s statement: total paid out and outstanding.' }),
      PA.crud({
        id: 'lstat', noun: 'statement', rows: d.lenderStatements, limit: 3,
        sort: (a, z) => (a.asOf < z.asOf ? 1 : -1),
        fields: [
          { key: 'asOf', label: 'As of', type: 'date', required: true },
          { key: 'totalDisbursed', label: 'Total paid out', type: 'money', min: 0 },
          { key: 'outstanding', label: 'Outstanding', type: 'money', min: 0 },
          { key: 'files', label: 'Statement', type: 'files', kind: 'paper' },
        ],
        columns: [{ label: 'As of', get: (x) => PA.fmtDate(x.asOf) }, { label: 'Paid out', num: true, get: (x) => M(x.totalDisbursed) }, { label: 'Outstanding', num: true, get: (x) => (x.outstanding == null ? null : M(x.outstanding)) }],
      }));
  }
})();
