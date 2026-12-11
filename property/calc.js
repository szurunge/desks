// Property Desk calculations. Pure functions over the data object; no DOM here.
// Every function that depends on "today" takes it as `now` (YYYY-MM-DD), so tests are fixed.
// Computed loan and tax figures are estimates: the lender's and the portal's figures win.
(function () {
  'use strict';
  const PA = window.PA;
  const C = (PA.pcalc = {});

  const num = (v) => Number(v) || 0;
  const sum = (arr, f) => (arr || []).reduce((a, x) => a + num(f ? f(x) : x), 0);
  const round = (v) => Math.round(num(v));
  const TOL = 1; // rupees: differences below this are rounding
  const today = (now) => now || PA.today();
  const month = (iso) => String(iso || '').slice(0, 7);
  const byDate = (k) => (a, b) => (String(a[k] || '') < String(b[k] || '') ? -1 : String(a[k] || '') > String(b[k] || '') ? 1 : 0);
  C.num = num;
  C.sum = sum;
  C.month = month;

  // ---------- dates ----------
  C.endOfMonth = function (iso) {
    const dt = PA.parseDate(iso);
    return PA.iso(new Date(dt.getFullYear(), dt.getMonth() + 1, 0));
  };
  C.daysBetween = (a, b) => Math.round((PA.parseDate(b) - PA.parseDate(a)) / 864e5);
  // Months between two YYYY-MM keys (b - a).
  C.monthDiff = function (a, b) {
    const p = a.split('-').map(Number), q = b.split('-').map(Number);
    return (q[0] - p[0]) * 12 + (q[1] - p[1]);
  };
  // Financial year (April to March) as '2026-27'.
  C.fy = function (iso) {
    const y = Number(String(iso).slice(0, 4)), m = Number(String(iso).slice(5, 7));
    const start = m >= 4 ? y : y - 1;
    return start + '-' + String((start + 1) % 100).padStart(2, '0');
  };
  C.addMonths = function (iso, k) {
    const dt = PA.parseDate(iso);
    const day = dt.getDate();
    const out = new Date(dt.getFullYear(), dt.getMonth() + num(k), 1);
    const last = new Date(out.getFullYear(), out.getMonth() + 1, 0).getDate();
    out.setDate(Math.min(day, last));
    return PA.iso(out);
  };

  // ---------- lookups ----------
  const find = (list, id) => (list || []).find((x) => x.id === id) || null;
  C.payer = (d, id) => find(d.payers, id);
  C.owner = (d, id) => find(d.home.owners, id);
  C.stage = (d, id) => find(d.stages, id);
  C.demand = (d, id) => find(d.demands, id);
  C.head = (d, id) => find(d.costHeads, id);
  C.payment = (d, id) => find(d.payments, id);
  C.isLoan = (p) => p.source === 'loan';
  C.payerName = function (d, p) {
    if (C.isLoan(p)) return 'Home loan';
    const py = C.payer(d, p.payerId);
    return py ? py.name : 'Not set';
  };

  // ---------- cost ----------
  C.headTotal = (hd) => num(hd.amount) + num(hd.gst);
  C.totalCost = (d) => sum(d.costHeads, C.headTotal);
  C.agreementHead = (d) => d.costHeads.find((hd) => hd.kind === 'agreement') || null;
  // The head a demand belongs to (defaults to the agreement value head).
  C.demandHeadId = function (d, dm) {
    if (dm.costHeadId && C.head(d, dm.costHeadId)) return dm.costHeadId;
    const ag = C.agreementHead(d);
    return ag ? ag.id : null;
  };
  C.demandDue = (dm) => num(dm.amount) + num(dm.gst);

  // Every allocation, flattened: { payment, demandId, costHeadId, amount }.
  C.allocations = function (d) {
    const out = [];
    d.payments.forEach((p) => (p.allocations || []).forEach((a) => {
      out.push({ payment: p, demandId: a.demandId || null, costHeadId: a.demandId ? null : a.costHeadId || null, amount: num(a.amount) });
    }));
    return out;
  };
  C.tdsFor = (d, dm) => d.tdsEntries.filter((t) => t.demandId === dm.id);
  C.demandPaid = (d, dm) => sum(C.allocations(d).filter((a) => a.demandId === dm.id), (a) => a.amount);
  // Settled = payment allocations + TDS entries for the demand.
  C.demandSettled = (d, dm) => C.demandPaid(d, dm) + sum(C.tdsFor(d, dm), (t) => t.amount);

  // Cash paid to a head (direct + through its demands), and settled (cash + TDS of its demands).
  C.headPaid = function (d, hd) {
    const ids = new Set(d.demands.filter((dm) => C.demandHeadId(d, dm) === hd.id).map((dm) => dm.id));
    const cash = sum(C.allocations(d).filter((a) => a.costHeadId === hd.id || (a.demandId && ids.has(a.demandId))), (a) => a.amount);
    const tds = sum(d.tdsEntries.filter((t) => t.demandId && ids.has(t.demandId)), (t) => t.amount);
    return { cash, tds, settled: cash + tds };
  };

  // Money that has gone towards the home: every payment plus every TDS entry.
  C.paymentsTotal = (d) => sum(d.payments, (p) => p.amount);
  C.tdsTotal = (d) => sum(d.tdsEntries, (t) => t.amount);
  C.paidTotal = (d) => C.paymentsTotal(d) + C.tdsTotal(d);
  C.loanPaidOut = (d) => sum(d.payments.filter(C.isLoan), (p) => p.amount);
  C.undisbursed = (d) => Math.max(0, num(d.loan.sanctioned) - C.loanPaidOut(d));

  // For each head that has demands: do the demands add up to the head's amount?
  C.scheduleCheck = function (d) {
    return d.costHeads.map((hd) => {
      const dms = d.demands.filter((dm) => C.demandHeadId(d, dm) === hd.id);
      if (!dms.length) return null;
      const scheduled = sum(dms, (dm) => dm.amount);
      const amount = num(hd.amount);
      return { head: hd, scheduled, amount, diff: amount - scheduled, ratio: amount ? scheduled / amount : null, ok: Math.abs(amount - scheduled) < TOL };
    }).filter(Boolean);
  };

  // Cash by payer (home loan as one group) plus TDS by who paid it.
  C.fundingSplit = function (d) {
    const groups = new Map();
    const get = (key, name, kind) => {
      if (!groups.has(key)) groups.set(key, { key, name, kind, cash: 0, tds: 0, total: 0 });
      return groups.get(key);
    };
    const payerGroup = (id) => {
      const py = C.payer(d, id);
      return py ? get(py.id, py.name, py.kind || 'own') : get('unknown', 'Not set', 'other');
    };
    d.payments.forEach((p) => {
      const g = C.isLoan(p) ? get('loan', 'Home loan', 'loan') : payerGroup(p.payerId);
      g.cash += num(p.amount);
    });
    d.tdsEntries.forEach((t) => { payerGroup(t.paidBy).tds += num(t.amount); });
    const out = Array.from(groups.values());
    out.forEach((g) => { g.total = g.cash + g.tds; });
    return out.sort((a, b) => b.total - a.total);
  };
  // The tall bar on Overview: own / family / home loan / other / still to pay.
  C.fundingBar = function (d) {
    const split = C.fundingSplit(d);
    const of = (kinds) => sum(split.filter((g) => kinds.includes(g.kind)), (g) => g.total);
    return [
      { name: 'Own money', value: of(['own']), slot: 1 },
      { name: 'Family', value: of(['familyGift', 'familyLoan']), slot: 2 },
      { name: 'Home loan', value: of(['loan']), slot: 3 },
      { name: 'Other', value: of(['other']), slot: 4 },
      { name: 'Still to pay', value: Math.max(0, C.totalCost(d) - C.paidTotal(d)), neutral: true },
    ];
  };
  C.ownContribution = function (d) {
    const needed = Math.max(0, C.totalCost(d) - num(d.loan.sanctioned));
    const paid = C.paidTotal(d) - C.loanPaidOut(d);
    return { needed, paid, left: Math.max(0, needed - paid) };
  };

  // ---------- demands ----------
  C.demandDueDate = function (d, dm) {
    if (dm.dueDate) return dm.dueDate;
    return dm.raisedOn ? PA.addDays(dm.raisedOn, num(d.settings.demandDueDays) || 15) : '';
  };
  C.DEMAND_STATUS = {
    notRaised: ['info', 'Not raised'], due: ['info', 'Due'], part: ['warning', 'Part paid'],
    paid: ['good', 'Paid'], overpaid: ['warning', 'Overpaid'], overdue: ['critical', 'Overdue'],
  };
  C.demandStatus = function (d, dm, now) {
    const due = C.demandDue(dm);
    const settled = C.demandSettled(d, dm);
    const dueDate = C.demandDueDate(d, dm);
    const late = !!dueDate && dueDate < today(now);
    let status;
    if (!dm.raisedOn) status = settled > TOL ? (settled > due + TOL ? 'overpaid' : settled >= due - TOL ? 'paid' : 'part') : 'notRaised';
    else if (settled > due + TOL) status = 'overpaid';
    else if (settled >= due - TOL) status = 'paid';
    else if (late) status = 'overdue';
    else status = settled > TOL ? 'part' : 'due';
    return { status, due, settled, short: Math.max(0, due - settled), over: Math.max(0, settled - due), dueDate };
  };

  // Flags on one demand: stage not done, bank asked but nothing paid out.
  C.demandFlags = function (d, dm, now) {
    const out = [];
    const st = C.stage(d, dm.stageId);
    if (dm.raisedOn && st && (st.status !== 'done' || (st.doneOn && st.doneOn > dm.raisedOn))) {
      out.push({ kind: 'stage', status: 'warning', text: 'Raised before stage marked complete. Check at site or ask for the stage certificate.' });
    }
    if (dm.bankRequestOn) {
      const loanPaid = C.allocations(d).some((a) => a.demandId === dm.id && C.isLoan(a.payment));
      if (!loanPaid) {
        const days = C.daysBetween(dm.bankRequestOn, today(now));
        out.push({ kind: 'bank', status: days > 14 ? 'warning' : 'info', text: 'Asked the bank ' + PA.relDays(-days) + ', not paid out yet.' });
      }
    }
    return out;
  };

  // RERA: no more than 10% of the agreement value before a registered agreement. GST on
  // that 10% is allowed on top (the GST rate is taken from the agreement-value head).
  C.advanceCheck = function (d) {
    const av = num(d.home.agreementValue);
    if (!av) return null;
    const reg = d.home.registrationDate;
    const early = d.payments.filter((p) => p.payee === 'builder' && (!reg || String(p.date) < reg));
    const ids = new Set(early.map((p) => p.id));
    const paid = sum(early, (p) => p.amount) + sum(d.tdsEntries.filter((t) => ids.has(t.paymentId)), (t) => t.amount);
    const head = d.costHeads.find((x) => x.kind === 'agreement');
    const gstRate = head && num(head.amount) ? num(head.gst) / num(head.amount) : 0;
    const limit = round(av * 0.1 * (1 + gstRate));
    return { paid, limit, over: paid > limit + TOL, registered: !!reg };
  };

  // ---------- TDS ----------
  // Applies unless both the agreement value and the stamp-duty value are below the threshold.
  // null = not known yet (no values entered).
  C.tdsApplies = function (d) {
    const av = num(d.home.agreementValue), sdv = num(d.home.stampDutyValue);
    if (!av && !sdv) return null;
    return Math.max(av, sdv) >= num(d.settings.tdsThreshold);
  };
  // The base is the higher of agreement value and stamp-duty value: scale each instalment.
  C.tdsFactor = function (d) {
    const av = num(d.home.agreementValue), sdv = num(d.home.stampDutyValue);
    return av && sdv > av ? sdv / av : 1;
  };
  C.formNames = function (d, date) {
    if (date && String(date) < PA.oldForms.since) return { tdsReturn: PA.oldForms.tdsReturn, tdsCertificate: PA.oldForms.tdsCertificate };
    return d.settings.formNames;
  };
  // A calculator, not advice. For a demand: TDS on its base, less TDS already recorded for it.
  // For a payment without a demand: TDS on the payment amount.
  C.tdsSuggest = function (d, o) {
    const rate = num(d.settings.tdsRatePct) / 100;
    const dm = o.demandId ? C.demand(d, o.demandId) : null;
    let base;
    if (dm) base = (d.settings.tdsBase === 'inclGst' ? C.demandDue(dm) : num(dm.amount)) * C.tdsFactor(d);
    else base = num(o.amount);
    const full = round(base * rate);
    const already = dm ? sum(C.tdsFor(d, dm).filter((t) => !o.exceptId || t.id !== o.exceptId), (t) => t.amount) : 0;
    return { base: round(base), rate: num(d.settings.tdsRatePct), amount: Math.max(0, full - already), already, applies: C.tdsApplies(d) };
  };
  // Split one TDS amount by ownership share. Rounding goes to the last owner.
  C.tdsSplit = function (d, amount, base) {
    const owners = d.home.owners.filter((o) => num(o.sharePct) > 0);
    if (owners.length < 2) return [{ buyerId: owners[0] ? owners[0].id : null, amount: round(amount), base: round(base) }];
    const total = sum(owners, (o) => o.sharePct);
    let restA = round(amount), restB = round(base);
    return owners.map((o, i) => {
      if (i === owners.length - 1) return { buyerId: o.id, amount: restA, base: restB };
      const a = round((amount * num(o.sharePct)) / total), b = round((base * num(o.sharePct)) / total);
      restA -= a; restB -= b;
      return { buyerId: o.id, amount: a, base: b };
    });
  };
  C.tdsDeductedOn = function (d, t) {
    if (t.date) return t.date;
    const p = C.payment(d, t.paymentId);
    return p ? p.date : '';
  };
  // Deposit due: N days after the end of the month of deduction. Certificate: M days after that.
  C.tdsDates = function (d, t) {
    const on = C.tdsDeductedOn(d, t);
    if (!on) return { deductedOn: '', depositDue: '', certDue: '' };
    const depositDue = PA.addDays(C.endOfMonth(on), num(d.settings.tdsDepositDays));
    return { deductedOn: on, depositDue, certDue: PA.addDays(depositDue, num(d.settings.tdsCertDays)) };
  };
  // Interest: a rate per month or part of a month, from deduction to deposit (or today).
  C.monthsOrPart = function (from, to) {
    if (!from || !to || to <= from) return 0;
    let k = 0;
    while (C.addMonths(from, k) < to) k++;
    return k;
  };
  C.tdsLateCost = function (d, t, now) {
    const dt = C.tdsDates(d, t);
    const until = t.depositedOn || today(now);
    const daysLate = dt.depositDue && until > dt.depositDue ? C.daysBetween(dt.depositDue, until) : 0;
    if (!daysLate) return { daysLate: 0, fee: 0, interest: 0 };
    const fee = Math.min(num(t.amount), daysLate * num(d.settings.tdsLateFeePerDay));
    const interest = round((num(t.amount) * num(d.settings.tdsInterestPct) / 100) * C.monthsOrPart(dt.deductedOn, until));
    return { daysLate, fee, interest };
  };
  C.tdsProblems = function (d, t, now) {
    const out = [];
    const n = today(now);
    const dt = C.tdsDates(d, t);
    const certs = (t.certFiles || []).length > 0;
    if (!t.depositedOn) {
      if (dt.depositDue && n > dt.depositDue) {
        const lc = C.tdsLateCost(d, t, n);
        out.push({ kind: 'depositOverdue', status: 'critical', text: 'TDS deposit overdue since ' + PA.fmtDate(dt.depositDue) + '. Late fee ' + PA.money(lc.fee) + ' and interest ' + PA.money(lc.interest) + ' so far (estimate; the portal shows the real figure).' });
      } else {
        const days = dt.deductedOn ? C.daysBetween(dt.deductedOn, n) : null;
        out.push({ kind: 'notDeposited', status: 'warning', text: 'TDS not deposited' + (days != null ? ' (' + days + ' days since the payment' + (dt.depositDue ? ', due by ' + PA.fmtDate(dt.depositDue) : '') + ')' : '') + '.' });
      }
      return out;
    }
    if (!certs) {
      if (dt.certDue && n > dt.certDue) out.push({ kind: 'certOverdue', status: 'critical', text: 'TDS certificate overdue since ' + PA.fmtDate(dt.certDue) + '.' });
      else out.push({ kind: 'noCert', status: 'warning', text: 'TDS certificate not downloaded' + (dt.certDue ? ' (due by ' + PA.fmtDate(dt.certDue) + ')' : '') + '.' });
    } else if (!t.certGivenOn) {
      out.push({ kind: 'certNotGiven', status: 'warning', text: 'TDS certificate not given to builder.' });
    }
    if (!t.creditedByBuilderOn) out.push({ kind: 'notCredited', status: 'info', text: 'Builder has not credited this TDS yet.' });
    return out;
  };

  // ---------- matching ----------
  C.paymentProblems = function (d, p) {
    const out = [];
    const amount = num(p.amount);
    const linked = sum(p.allocations, (a) => a.amount);
    if (linked < amount - TOL) out.push({ kind: 'unlinked', status: 'warning', amount: amount - linked, text: PA.money(amount - linked) + ' not linked to any demand or cost head' });
    if (linked > amount + TOL) out.push({ kind: 'overlinked', status: 'warning', amount: linked - amount, text: 'Linked ' + PA.money(linked - amount) + ' more than the payment' });
    const receipts = p.receipts || [];
    if (!receipts.length) out.push({ kind: 'noReceipt', status: 'warning', amount, text: 'Receipt missing' });
    else {
      // A receipt may show the money moved, or the money moved plus this payment's TDS.
      const got = sum(receipts, (r) => r.amount);
      const tds = sum(d.tdsEntries.filter((t) => t.paymentId === p.id), (t) => t.amount);
      if (Math.abs(got - amount) >= TOL && Math.abs(got - amount - tds) >= TOL) {
        out.push({ kind: 'receiptDiff', status: 'warning', amount: Math.abs(got - amount), text: 'Receipts differ by ' + PA.money(Math.abs(got - amount)) });
      }
    }
    if (!p.bankVerified) out.push({ kind: 'notVerified', status: 'info', amount, text: 'Not verified in statement' });
    // A top-up for a demand whose TDS was already recorded in full (on an earlier payment) needs none.
    const demandTdsDone = (p.allocations || []).length && (p.allocations || []).every((a) => {
      const dm = a.demandId && d.demands.find((x) => x.id === a.demandId);
      if (!dm) return false;
      const want = num(dm.amount) * num(d.settings.tdsRatePct) / 100;
      return want > 0 && sum(d.tdsEntries.filter((t) => t.demandId === dm.id), (t) => t.amount) >= want - TOL;
    });
    if (p.payee === 'builder' && C.tdsApplies(d) && !p.tdsDismissed && !demandTdsDone && !d.tdsEntries.some((t) => t.paymentId === p.id)) {
      out.push({ kind: 'noTds', status: 'warning', amount, text: 'No TDS recorded for this payment' });
    }
    return out;
  };
  C.PROBLEM_LABEL = {
    unlinked: 'Not linked', overlinked: 'Linked too much', noReceipt: 'Receipt missing', receiptDiff: 'Receipt differs',
    notVerified: 'Not verified', noTds: 'No TDS recorded', depositOverdue: 'TDS deposit overdue', notDeposited: 'TDS not deposited',
    certOverdue: 'Certificate overdue', noCert: 'Certificate not downloaded', certNotGiven: 'Certificate not given',
    notCredited: 'TDS not credited', short: 'Demand short', overpaid: 'Demand overpaid', unmatchedPayment: 'Paid with unmatched payment',
  };

  C.demandMatch = function (d, dm, now) {
    const st = C.demandStatus(d, dm, now);
    const out = [];
    if (dm.raisedOn && st.short >= TOL) out.push({ kind: 'short', status: st.status === 'overdue' ? 'critical' : 'warning', amount: st.short, text: 'Short by ' + PA.money(st.short) });
    if (st.over >= TOL) out.push({ kind: 'overpaid', status: 'warning', amount: st.over, text: 'Overpaid by ' + PA.money(st.over) });
    const pays = C.allocations(d).filter((a) => a.demandId === dm.id).map((a) => a.payment);
    if (pays.some((p) => C.paymentProblems(d, p).some((x) => x.kind !== 'notVerified'))) {
      out.push({ kind: 'unmatchedPayment', status: 'info', amount: 0, text: 'Paid with an unmatched payment' });
    }
    return out;
  };

  C.matching = function (d, now) {
    const payments = d.payments.slice().sort(byDate('date')).map((p) => ({ payment: p, problems: C.paymentProblems(d, p) }));
    const tds = d.tdsEntries.map((t) => ({ entry: t, dates: C.tdsDates(d, t), problems: C.tdsProblems(d, t, now) }));
    const demands = d.demands.map((dm) => ({ demand: dm, problems: C.demandMatch(d, dm, now) }));
    const total = sum(d.payments, (p) => p.amount);
    const matched = sum(payments.filter((r) => !r.problems.length), (r) => r.payment.amount);
    // Counts and amounts per problem type, biggest first.
    const types = new Map();
    [payments, tds, demands].forEach((rows) => rows.forEach((r) => r.problems.forEach((x) => {
      if (!types.has(x.kind)) types.set(x.kind, { kind: x.kind, label: C.PROBLEM_LABEL[x.kind] || x.kind, count: 0, amount: 0 });
      const ty = types.get(x.kind);
      ty.count++;
      ty.amount += num(x.amount != null ? x.amount : r.entry ? r.entry.amount : 0);
    })));
    return {
      payments, tds, demands,
      total, matched, ratio: total ? matched / total : null,
      types: Array.from(types.values()).sort((a, b) => b.amount - a.amount || b.count - a.count),
      builder: C.builderStatementCheck(d),
      lender: C.lenderStatementCheck(d, now),
    };
  };

  // Builder: their total received against our payments to the builder plus TDS they credited.
  C.builderStatementCheck = function (d) {
    const st = d.builderStatements.slice().sort(byDate('asOf')).pop();
    if (!st || !st.asOf) return null;
    const pays = d.payments.filter((p) => p.payee === 'builder');
    const ours = sum(pays.filter((p) => p.date <= st.asOf), (p) => p.amount)
      + sum(d.tdsEntries.filter((t) => t.creditedByBuilderOn && t.creditedByBuilderOn <= st.asOf), (t) => t.amount);
    const after = pays.filter((p) => p.date > st.asOf);
    return { statement: st, ours, theirs: num(st.totalReceived), diff: num(st.totalReceived) - ours, after, afterTotal: sum(after, (p) => p.amount) };
  };
  // Lender: total paid out and outstanding against ours.
  C.lenderStatementCheck = function (d, now) {
    const st = d.lenderStatements.slice().sort(byDate('asOf')).pop();
    if (!st || !st.asOf) return null;
    const ours = sum(d.payments.filter((p) => C.isLoan(p) && p.date <= st.asOf), (p) => p.amount);
    const model = C.loanModel(d, { now, noAnchor: true });
    const row = model.rows.filter((r) => r.month <= month(st.asOf)).pop();
    const est = row ? row.closing : 0;
    return {
      statement: st, disbursedOurs: ours, disbursedDiff: num(st.totalDisbursed) - ours,
      outstandingEstimate: est, outstandingDiff: st.outstanding == null ? null : num(st.outstanding) - est,
    };
  };

  // ---------- money plan ----------
  // Raised demands still short land in their due month (or this month if already due);
  // demands not raised yet land in the month their stage is expected.
  C.moneyPlan = function (d, now) {
    const n = today(now);
    const thisMonth = month(n);
    const items = [];
    const undated = [];
    d.demands.forEach((dm) => {
      const st = C.demandStatus(d, dm, n);
      if (st.short < TOL) return;
      let m;
      if (dm.raisedOn) m = st.dueDate && month(st.dueDate) > thisMonth ? month(st.dueDate) : thisMonth;
      else {
        const stg = C.stage(d, dm.stageId);
        const when = dm.dueDate || (stg && stg.expectedOn);
        if (!when) { undated.push({ demand: dm, amount: st.short }); return; }
        m = month(when) < thisMonth ? thisMonth : month(when);
      }
      items.push({ month: m, demand: dm, amount: st.short });
    });
    const unpaid = Math.max(0, C.totalCost(d) - C.paidTotal(d));
    const undisbursed = C.undisbursed(d);
    const share = d.settings.loanSharePct != null && d.settings.loanSharePct !== ''
      ? num(d.settings.loanSharePct) / 100
      : unpaid > 0 ? Math.min(1, undisbursed / unpaid) : 0;
    let left = undisbursed;
    let runsOut = null;
    const months = Array.from(new Set(items.map((x) => x.month))).sort().map((m) => {
      const its = items.filter((x) => x.month === m);
      const total = sum(its, (x) => x.amount);
      const loan = Math.min(left, round(total * share));
      left -= loan;
      if (left <= TOL && runsOut == null && undisbursed > 0) runsOut = m;
      return { month: m, items: its, total, loan, own: total - loan, loanLeft: left };
    });
    const ownWithin = (k) => sum(months.filter((r) => C.monthDiff(thisMonth, r.month) < k), (r) => r.own);
    return {
      months, undated, share, undisbursed, unpaid,
      notScheduled: C.scheduleCheck(d).filter((s) => s.diff >= TOL).reduce((a, s) => a + s.diff, 0),
      own3: ownWithin(3), own6: ownWithin(6), own12: ownWithin(12),
      runsOut,
    };
  };

  // ---------- loan ----------
  // Standard EMI for principal p, yearly rate r %, n months.
  C.emi = function (p, ratePct, n) {
    p = num(p); n = Math.max(0, Math.round(num(n)));
    if (p <= 0 || n <= 0) return 0;
    const r = num(ratePct) / 1200;
    if (!r) return p / n;
    const f = Math.pow(1 + r, n);
    return (p * r * f) / (f - 1);
  };

  // Month-by-month loan model driven by events. Conventions (an estimate; lenders work daily):
  //  - a tranche paid out in a month counts from the start of that month;
  //  - interest for a month = balance × rate / 12, paid at the month's end;
  //  - pre-EMI months pay interest only; EMI months pay interest, then principal;
  //  - the tenure counts from the first pay-out;
  //  - a prepayment cuts the balance at the end of its month;
  //  - months with entries from the lender's statement use those figures (source 'actual');
  //  - the latest lender statement resets the balance at the end of its month.
  // opts: { now, extra (per month), lump: {month, amount}, rateDelta, onRateChange, noAnchor, tranches, phase, emiStart }
  C.loanModel = function (d, opts) {
    const o = opts || {};
    const L = d.loan;
    const n = today(o.now);
    const nowM = month(n);
    const tranches = o.tranches || d.payments.filter(C.isLoan).map((p) => ({ month: month(p.date), amount: num(p.amount) }));
    const result = { rows: [], balanceToday: 0, interestToDate: 0, principalToDate: 0, totalInterest: 0, endMonth: null, byFY: {}, emiNow: 0, rateNow: null, warnings: [] };
    if (!tranches.length) return result;
    const startM = tranches.map((t) => t.month).sort()[0];
    const tenure = Math.max(1, Math.round(num(L.tenureMonths) || 240));
    const endM = PA.shiftMonth(startM, tenure - 1);
    const phase = o.phase || L.phase || 'preEmi';
    const emiStartM = phase === 'emi' ? startM : month(o.emiStart || L.emiStart) || null;
    const onRate = o.onRateChange || L.onRateChange || 'tenure';
    const terms = d.loanTerms.slice().sort(byDate('date'));
    const termAt = (m) => terms.filter((t) => month(t.date) <= m).pop() || terms[0] || null;
    const entriesIn = (m) => d.loanEntries.filter((e) => month(e.date) === m);
    const anchors = o.noAnchor ? [] : d.lenderStatements.filter((s) => s.asOf && s.outstanding != null && s.outstanding !== '');
    const lastAnchor = anchors.slice().sort(byDate('asOf')).pop();

    let bal = 0, emi = 0, prevRate = null, prevTermId = null;
    let m = startM;
    for (let i = 0; i < 1200; i++) {
      const added = sum(tranches.filter((t) => t.month === m), (t) => t.amount);
      bal += added;
      const term = termAt(m);
      const rate = Math.max(0, num(term && term.rate) + num(o.rateDelta));
      const r = rate / 1200;
      const inEmi = !!emiStartM && m >= emiStartM;
      const left = Math.max(1, C.monthDiff(m, endM) + 1);
      // EMI: the lender's figure when one is recorded, otherwise computed.
      const termChanged = term && term.id !== prevTermId;
      if (inEmi) {
        const recompute = !emi || added > 0 || (prevRate != null && rate !== prevRate && onRate === 'emi');
        if (term && term.emi && termChanged && !o.rateDelta) emi = num(term.emi);
        else if (recompute) emi = C.emi(bal, rate, left);
        if (emi <= bal * r && bal > 0) { emi = C.emi(bal, rate, left); result.warnings.push({ month: m, text: 'EMI does not cover the interest; estimate uses a new EMI.' }); }
      }
      prevRate = rate;
      prevTermId = term ? term.id : null;

      const entries = m <= nowM ? entriesIn(m) : [];
      const paidEntries = entries.filter((e) => e.kind === 'preEmi' || e.kind === 'emi');
      let interest = bal * r, principal = 0, source = 'estimate';
      if (inEmi) principal = Math.min(bal, Math.max(0, emi - interest));
      if (paidEntries.length) {
        source = 'actual';
        interest = sum(paidEntries, (e) => (e.interest != null && e.interest !== '' ? e.interest : e.kind === 'preEmi' ? e.amount : Math.min(num(e.amount), bal * r)));
        principal = sum(paidEntries, (e) => (e.principal != null && e.principal !== '' ? e.principal : e.kind === 'preEmi' ? 0 : Math.max(0, num(e.amount) - Math.min(num(e.amount), bal * r))));
      }
      let prepay = sum(entries.filter((e) => e.kind === 'prepayment'), (e) => e.amount);
      if (o.lump && o.lump.month === m) prepay += num(o.lump.amount);
      if (inEmi && o.extra && m > nowM) prepay += num(o.extra);
      const opening = bal;
      bal = Math.max(0, bal - principal - prepay);
      let anchored = false;
      const anc = anchors.find((s) => month(s.asOf) === m);
      if (anc) { bal = num(anc.outstanding); anchored = true; }
      const row = { month: m, opening: opening - added, tranche: added, rate, emi: inEmi ? emi : 0, interest, principal, prepay, closing: bal, phase: inEmi ? 'emi' : 'preEmi', source, anchored, future: m > nowM };
      result.rows.push(row);

      const fy = C.fy(m + '-01');
      if (!result.byFY[fy]) result.byFY[fy] = { fy, interest: 0, principal: 0, prepay: 0, estimate: false };
      const f = result.byFY[fy];
      f.interest += interest; f.principal += principal; f.prepay += prepay;
      if (source === 'estimate') f.estimate = true;
      result.totalInterest += interest;
      if (m <= nowM) {
        result.interestToDate += interest;
        result.principalToDate += principal + prepay;
        result.balanceToday = bal;
        result.emiNow = inEmi ? emi : 0;
        result.rateNow = rate;
      }
      // Stop when the loan is repaid, or (still in pre-EMI with no EMI start) a year after today.
      const moreTranches = tranches.some((t) => t.month > m);
      if (bal <= TOL && !moreTranches && m >= startM) { result.endMonth = m; break; }
      if (!emiStartM && m >= PA.shiftMonth(nowM, 12) && !moreTranches) break;
      m = PA.shiftMonth(m, 1);
    }
    if (lastAnchor) result.anchor = lastAnchor;
    // Alerts on the loan itself.
    const undisbursed = C.undisbursed(d);
    if (L.sanctionValidTill && undisbursed > TOL) {
      const days = C.daysBetween(n, L.sanctionValidTill);
      if (days <= 90) result.warnings.push({ kind: 'sanction', text: 'Sanction valid ' + (days < 0 ? 'until ' : 'only until ') + PA.fmtDate(L.sanctionValidTill) + ' and ' + PA.money(undisbursed) + ' is not paid out yet.' });
    }
    const t = terms[terms.length - 1], prev = terms[terms.length - 2];
    if (t && prev && num(t.rate) !== num(prev.rate) && !t.emi && emiStartM && month(t.date) >= emiStartM) {
      result.warnings.push({ kind: 'rate', text: 'Rate changed on ' + PA.fmtDate(t.date) + ' but no new EMI or tenure is recorded.' });
    }
    return result;
  };

  // Pre-EMI against tranche EMI on the same tranche dates. A comparison, not advice.
  // tranches: [{month, amount}], ratePct, tenure (from the first pay-out), emiStart (pre-EMI case).
  C.compareEmiPlans = function (o) {
    const d = {
      loan: { tenureMonths: o.tenure, onRateChange: 'tenure', sanctioned: sum(o.tranches, (t) => t.amount) },
      loanTerms: [{ id: 't', date: o.tranches[0].month + '-01', rate: o.ratePct, emi: null }],
      loanEntries: [], lenderStatements: [], payments: [],
    };
    const run = (phase) => {
      const m = C.loanModel(d, { tranches: o.tranches, phase, emiStart: o.emiStart, now: o.tranches[0].month + '-01', noAnchor: true });
      const during = m.rows.filter((r) => r.month < o.emiStart);
      return {
        totalInterest: m.totalInterest,
        totalPaid: sum(m.rows, (r) => r.interest + r.principal + r.prepay),
        constructionOutgo: sum(during, (r) => r.interest + r.principal),
        maxMonthlyDuring: Math.max(0, ...during.map((r) => r.interest + r.principal)),
        emiAfter: (m.rows.find((r) => r.month >= o.emiStart) || {}).emi || 0,
        endMonth: m.endMonth,
      };
    };
    const pre = run('preEmi'), tr = run('emi');
    return { preEmi: pre, trancheEmi: tr, saving: pre.totalInterest - tr.totalInterest };
  };

  // ---------- financial year view ----------
  C.fyView = function (d, now) {
    const n = today(now);
    const out = {};
    const get = (fy) => out[fy] || (out[fy] = {
      fy, interest: 0, principal: 0, prepay: 0, interestEstimate: false, preConstructionInterest: 0,
      stampDuty: 0, registration: 0, tdsDeducted: 0, tdsDeposited: 0, propertyTax: 0, maintenance: 0, otherRunning: 0,
    });
    const possM = month(d.home.possessionDate) || null;
    C.loanModel(d, { now: n }).rows.filter((r) => !r.future).forEach((r) => {
      const f = get(C.fy(r.month + '-01'));
      f.interest += r.interest;
      f.principal += r.principal;
      f.prepay += r.prepay;
      if (r.source === 'estimate') f.interestEstimate = true;
      if (!possM || r.month < possM) f.preConstructionInterest += r.interest;
    });
    const kindOf = {};
    d.costHeads.forEach((hd) => { kindOf[hd.id] = hd.kind; });
    d.payments.forEach((p) => (p.allocations || []).forEach((a) => {
      const hid = a.demandId ? C.demandHeadId(d, C.demand(d, a.demandId) || {}) : a.costHeadId;
      if (kindOf[hid] === 'stampDuty') get(C.fy(p.date)).stampDuty += num(a.amount);
      if (kindOf[hid] === 'registration') get(C.fy(p.date)).registration += num(a.amount);
    }));
    d.tdsEntries.forEach((t) => {
      const on = C.tdsDeductedOn(d, t);
      if (on) get(C.fy(on)).tdsDeducted += num(t.amount);
      if (t.depositedOn) get(C.fy(t.depositedOn)).tdsDeposited += num(t.amount);
    });
    d.running.forEach((x) => {
      if (!x.date) return;
      const f = get(C.fy(x.date));
      if (x.kind === 'propertyTax') f.propertyTax += num(x.amount);
      else if (x.kind === 'maintenance') f.maintenance += num(x.amount);
      else f.otherRunning += num(x.amount);
    });
    return Object.keys(out).sort().map((k) => out[k]);
  };
  // The same figures split by ownership share (TDS by the buyer it was recorded for).
  // Your CA decides the actual split; loan figures go to the borrowers when they are set.
  C.fyByOwner = function (d, now) {
    const owners = d.home.owners.filter((o) => num(o.sharePct) > 0);
    const total = sum(owners, (o) => o.sharePct) || 1;
    const borrowers = owners.filter((o) => (d.loan.borrowerIds || []).includes(o.id));
    const loanShare = (o) => (borrowers.length ? (borrowers.includes(o) ? num(o.sharePct) / sum(borrowers, (b) => b.sharePct) : 0) : num(o.sharePct) / total);
    return C.fyView(d, now).map((f) => ({
      fy: f.fy,
      owners: owners.map((o) => {
        const s = num(o.sharePct) / total;
        const tds = d.tdsEntries.filter((t) => t.buyerId === o.id);
        return {
          owner: o,
          interest: f.interest * loanShare(o),
          principal: (f.principal + f.prepay) * loanShare(o),
          preConstructionInterest: f.preConstructionInterest * loanShare(o),
          stampDuty: f.stampDuty * s,
          registration: f.registration * s,
          propertyTax: f.propertyTax * s,
          tdsDeducted: sum(tds.filter((t) => C.fy(C.tdsDeductedOn(d, t) || '1900-01-01') === f.fy), (t) => t.amount),
        };
      }),
    }));
  };
  // Plain dates a CA asks for.
  C.keyDates = function (d) {
    const loan = d.payments.filter(C.isLoan).map((p) => p.date).sort()[0] || '';
    return [
      ['Booking', d.home.bookingDate], ['Agreement', d.home.agreementDate], ['Registration', d.home.registrationDate],
      ['First loan pay-out', loan], ['Possession', d.home.possessionDate],
    ];
  };

  // ---------- progress ----------
  C.progress = function (d, now) {
    const n = today(now);
    const total = C.totalCost(d);
    const stages = d.stages.length;
    const done = d.stages.filter((s) => s.status === 'done').length;
    const promised = d.home.promisedPossession || '';
    const withGrace = promised ? C.addMonths(promised, num(d.home.graceMonths)) : '';
    const daysToPromised = promised ? C.daysBetween(n, promised) : null;
    const late = withGrace && !d.home.possessionDate && n > withGrace ? C.daysBetween(withGrace, n) : 0;
    const rera = d.home.rera || {};
    const ext = (rera.extensions || []).slice().sort(byDate('date'));
    return {
      money: total ? C.paidTotal(d) / total : null,
      construction: stages ? done / stages : null,
      stagesDone: done, stagesTotal: stages,
      promised, withGrace, daysToPromised, daysLate: late,
      reraCompletion: ext.length && ext[ext.length - 1].newCompletionDate ? ext[ext.length - 1].newCompletionDate : rera.completionDate || '',
      delayInterest: late ? C.delayInterest(d, n) : null,
    };
  };
  // RERA delay interest on the amount paid, from the promised date (with grace) to today.
  // An estimate: dates and rate are decided by the authority.
  C.delayInterest = function (d, now) {
    const promised = d.home.promisedPossession;
    if (!promised) return 0;
    const from = C.addMonths(promised, num(d.home.graceMonths));
    const to = d.home.possessionDate || today(now);
    if (to <= from) return 0;
    return round((C.paidTotal(d) * num(d.settings.delayInterestPct) / 100) * C.daysBetween(from, to) / 365);
  };
  // Builders file a progress report within 20 days of each quarter end. From the 21st, until
  // the user records what the report says, this returns the quarter to check.
  C.qprDue = function (d, now) {
    if (d.home.possessionDate) return null;
    const n = today(now);
    const y = Number(n.slice(0, 4)), mo = Number(n.slice(5, 7));
    // The latest quarter whose report date (20th of the month after the quarter) has passed.
    let qy = y, qm = Math.floor((mo - 1) / 3) * 3; // end month of the last finished quarter
    if (qm === 0) { qm = 12; qy = y - 1; }
    const reportOn = (yy, mm) => { const r = mm === 12 ? [yy + 1, 1] : [yy, mm + 1]; return r[0] + '-' + String(r[1]).padStart(2, '0') + '-20'; };
    let due = reportOn(qy, qm);
    if (n <= due) { qm -= 3; if (qm <= 0) { qm += 12; qy -= 1; } due = reportOn(qy, qm); }
    const quarter = qy + '-Q' + qm / 3;
    const seen = ((d.home.rera || {}).qpr || []).some((q) => q.quarter === quarter);
    return seen ? null : { quarter, endsOn: qy + '-' + String(qm).padStart(2, '0') + (qm === 3 || qm === 12 ? '-31' : '-30'), reportBy: due };
  };

  // ---------- dated items: alerts and calendar ----------
  // Every dated item: {date, title, kind, page}. Feeds Overview alerts and the calendar file.
  C.dates = function (d) {
    const out = [];
    d.demands.forEach((dm) => {
      const st = C.demandStatus(d, dm);
      if (dm.raisedOn && st.short >= TOL && st.dueDate) out.push({ date: st.dueDate, title: 'Demand due: ' + dm.name + ' (' + PA.money(st.short) + ')', kind: 'demand', page: 'cost', id: dm.id });
    });
    d.tdsEntries.forEach((t) => {
      const dt = C.tdsDates(d, t);
      const forms = C.formNames(d, dt.deductedOn);
      if (!t.depositedOn && dt.depositDue) out.push({ date: dt.depositDue, title: 'Deposit TDS (' + forms.tdsReturn + '): ' + PA.money(t.amount), kind: 'tdsDeposit', page: 'tax', id: t.id });
      if (!(t.certFiles || []).length && dt.certDue) out.push({ date: dt.certDue, title: 'Download TDS certificate (' + forms.tdsCertificate + ')', kind: 'tdsCert', page: 'tax', id: t.id });
    });
    if (d.loan.sanctionValidTill && C.undisbursed(d) > TOL) out.push({ date: d.loan.sanctionValidTill, title: 'Loan sanction valid until', kind: 'sanction', page: 'loan' });
    d.docs.forEach((x) => { if (x.expiry) out.push({ date: x.expiry, title: 'Document expires: ' + x.name, kind: 'doc', page: 'documents', id: x.id }); });
    d.tasks.forEach((t) => { if (!t.done && t.due) out.push({ date: t.due, title: t.title, kind: 'task', page: 'tasks', id: t.id }); });
    if (d.home.promisedPossession && !d.home.possessionDate) out.push({ date: d.home.promisedPossession, title: 'Promised possession', kind: 'possession', page: 'progress' });
    return out.sort(byDate('date'));
  };

  // Overview alerts: {status, text, page}, most serious first.
  C.alerts = function (d, now) {
    const n = today(now);
    const out = [];
    const RANK = { critical: 0, warning: 1, info: 2 };
    d.demands.forEach((dm) => {
      const st = C.demandStatus(d, dm, n);
      if (st.status === 'overdue') out.push({ status: 'critical', text: dm.name + ': ' + PA.money(st.short) + ' overdue since ' + PA.fmtDate(st.dueDate), page: 'cost' });
      else if ((st.status === 'due' || st.status === 'part') && st.dueDate && C.daysBetween(n, st.dueDate) <= 15) out.push({ status: 'warning', text: dm.name + ': ' + PA.money(st.short) + ' due ' + PA.relDays(C.daysBetween(n, st.dueDate)), page: 'cost' });
      C.demandFlags(d, dm, n).forEach((f) => { if (st.status !== 'paid') out.push({ status: f.status, text: dm.name + ': ' + f.text, page: 'cost' }); });
    });
    const adv = C.advanceCheck(d);
    if (adv && adv.over) out.push({ status: 'critical', text: 'Paid ' + PA.money(adv.paid) + ' to the builder before a registered agreement. RERA does not allow more than 10% of the agreement value (' + PA.money(adv.limit) + ' with GST) before a registered agreement.', page: 'payments' });
    const m = C.matching(d, n);
    const noReceipt = m.payments.filter((r) => r.problems.some((x) => x.kind === 'noReceipt')).length;
    if (noReceipt) out.push({ status: 'warning', text: noReceipt + (noReceipt === 1 ? ' payment has' : ' payments have') + ' no receipt', page: 'matching' });
    const noTds = m.payments.filter((r) => r.problems.some((x) => x.kind === 'noTds')).length;
    if (noTds) out.push({ status: 'warning', text: noTds + (noTds === 1 ? ' payment' : ' payments') + ' to the builder with no TDS recorded', page: 'matching' });
    m.tds.forEach((r) => r.problems.forEach((x) => {
      if (x.kind === 'depositOverdue' || x.kind === 'certOverdue') out.push({ status: 'critical', text: x.text, page: 'tax' });
      else if (x.kind === 'notDeposited' && r.dates.depositDue && C.daysBetween(n, r.dates.depositDue) <= 15) out.push({ status: 'warning', text: 'Deposit TDS of ' + PA.money(r.entry.amount) + ' by ' + PA.fmtDate(r.dates.depositDue), page: 'tax' });
    }));
    C.loanModel(d, { now: n }).warnings.filter((w) => w.kind).forEach((w) => out.push({ status: 'warning', text: w.text, page: 'loan' }));
    const q = C.qprDue(d, n);
    if (q && d.stages.length) out.push({ status: 'info', text: 'Check this quarter’s RERA progress report (quarter ending ' + PA.fmtDate(q.endsOn) + ').', page: 'progress' });
    const pending = d.docs.filter((x) => x.status === 'pending').length;
    if (pending) out.push({ status: 'info', text: pending + (pending === 1 ? ' document' : ' documents') + ' still pending', page: 'documents' });
    d.docs.forEach((x) => { if (x.expiry && C.daysBetween(n, x.expiry) <= 30) out.push({ status: 'warning', text: x.name + ' expires ' + PA.relDays(C.daysBetween(n, x.expiry)), page: 'documents' }); });
    d.tasks.forEach((t) => { if (!t.done && t.due && t.due <= n) out.push({ status: 'warning', text: 'Task due: ' + t.title, page: 'tasks' }); });
    // The same problem on several entries (TDS split per buyer) shows once, with a count.
    const seen = new Map();
    out.forEach((a) => { const k = a.status + '|' + a.text; if (seen.has(k)) seen.get(k).count++; else seen.set(k, Object.assign({ count: 1 }, a)); });
    return Array.from(seen.values()).map((a) => (a.count > 1 ? Object.assign(a, { text: a.text.replace(/\.$/, '') + ' (' + a.count + ' entries).' }) : a))
      .sort((a, b) => RANK[a.status] - RANK[b.status]);
  };

  // ---------- documents ----------
  // Per category: how many papers are in hand (original or copy) out of those needed.
  C.docProgress = function (d) {
    const cats = (PA.opts.docCat || []).map((c) => c[0]);
    d.docs.forEach((x) => { if (!cats.includes(x.category)) cats.push(x.category || 'other'); });
    return cats.map((cat) => {
      const all = d.docs.filter((x) => (x.category || 'other') === cat && x.status !== 'na');
      const have = all.filter((x) => x.status === 'have' || x.status === 'copy').length;
      const files = d.docs.filter((x) => (x.category || 'other') === cat).reduce((a, x) => a + (x.files || []).length, 0);
      return { category: cat, have, total: all.length, files, ratio: all.length ? have / all.length : null };
    }).filter((r) => r.total || r.files);
  };

  // Next demand to pay: the earliest raised demand still short, else the next expected one.
  C.nextDemand = function (d, now) {
    const rows = d.demands.map((dm) => ({ demand: dm, st: C.demandStatus(d, dm, now) })).filter((r) => r.st.short >= TOL);
    const raised = rows.filter((r) => r.demand.raisedOn).sort((a, b) => (a.st.dueDate < b.st.dueDate ? -1 : 1));
    if (raised.length) return Object.assign({ date: raised[0].st.dueDate }, raised[0]);
    const exp = rows.map((r) => { const s = C.stage(d, r.demand.stageId); return Object.assign({ date: r.demand.dueDate || (s && s.expectedOn) || '' }, r); })
      .filter((r) => r.date).sort((a, b) => (a.date < b.date ? -1 : 1));
    return exp[0] || null;
  };

  // ---------- summary for Life Desk (platform.md 9) ----------
  // Small, plain numbers, rewritten on every change. Loan figures are estimates.
  // No names of people, no refs: Life Desk only shows the home's position.
  C.summary = function (d, now) {
    const n = today(now);
    const r0 = (v) => (v == null ? null : Math.round(v));
    const total = C.totalCost(d);
    const hasLoan = !!(num(d.loan.sanctioned) || C.loanPaidOut(d));
    let loan = null;
    if (hasLoan) {
      const m = C.loanModel(d, { now: n });
      const cur = m.rows.filter((r) => !r.future).pop();
      loan = {
        balance: r0(m.balanceToday), sanctioned: r0(num(d.loan.sanctioned)), paidOut: r0(C.loanPaidOut(d)),
        phase: d.loan.phase || 'preEmi', emi: r0(m.emiNow) || null,
        monthly: r0(m.emiNow || (cur ? cur.interest : 0)), ratePct: m.rateNow, estimate: true,
      };
    }
    const nd = C.nextDemand(d, n);
    const plan = C.moneyPlan(d, n);
    const alerts = C.alerts(d, n);
    return {
      version: 1, asOf: n, name: d.home.name || d.home.project || '',
      totalCost: r0(total), paid: r0(C.paidTotal(d)), paidPct: total ? Math.round((C.paidTotal(d) / total) * 100) : null,
      loan,
      nextDemand: nd ? { name: nd.demand.name, amount: r0(nd.st.short), due: nd.date || '', raised: !!nd.demand.raisedOn } : null,
      ownMoneyNext6: r0(plan.own6),
      possession: { promised: d.home.promisedPossession || '', expected: d.home.expectedPossession || '', received: d.home.possessionDate || '' },
      alerts: { critical: alerts.filter((a) => a.status === 'critical').length, warning: alerts.filter((a) => a.status === 'warning').length },
    };
  };
})();
