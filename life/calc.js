// Calculations. Pure functions over the data object; no DOM here.
(function () {
  'use strict';
  const PA = window.PA;
  const C = (PA.calc = {});

  const num = (v) => Number(v) || 0;
  const clamp = (v) => Math.max(0, Math.min(1, v));
  const sum = (arr, f) => arr.reduce((a, x) => a + num(f(x)), 0);
  C.num = num;
  C.sum = sum;

  // ---------- income, budget, spending ----------
  C.income = (d) => num(d.profile.income) + num(d.profile.partnerIncome) + num(d.profile.otherIncome);
  C.plannedByType = function (d) {
    const o = { need: 0, want: 0, saving: 0 };
    d.budget.forEach((b) => { o[b.type in o ? b.type : 'want'] += num(b.planned); });
    return o;
  };
  // Budget (needs + wants) when one is set, otherwise the rough figure from setup.
  C.monthlyExpenses = function (d) {
    const p = C.plannedByType(d);
    return p.need + p.want || num(d.profile.monthlyExpenses);
  };
  C.savingsRate = function (d) {
    const inc = C.income(d), exp = C.monthlyExpenses(d);
    return inc > 0 && exp > 0 ? (inc - exp) / inc : null;
  };
  C.txInMonth = (d, mk) => d.transactions.filter((t) => String(t.date || '').slice(0, 7) === mk);

  // ---------- assets & loans ----------
  C.assetsTotal = (d) => sum(d.assets, (a) => a.value);
  C.debtTotal = (d) => sum(d.loans, (l) => l.outstanding);
  C.emergencyFund = (d) => sum(d.assets.filter((a) => a.emergency), (a) => a.value);
  C.efMonths = function (d) {
    const e = C.monthlyExpenses(d);
    return e > 0 ? C.emergencyFund(d) / e : null;
  };
  // Fixed bucket -> color slot, so a bucket keeps its color whatever else is present.
  const BUCKETS = [
    ['Cash & deposits', ['cash', 'fd'], 1],
    ['Retirement & debt', ['retirement', 'debt'], 2],
    ['Equity', ['equity_mf', 'stocks'], 3],
    ['Gold', ['gold'], 4],
    ['Property', ['property'], 5],
  ];
  C.allocation = function (d) {
    const known = BUCKETS.reduce((a, b) => a.concat(b[1]), []);
    const out = BUCKETS.map((b) => ({ name: b[0], slot: b[2], value: sum(d.assets.filter((a) => b[1].includes(a.cls)), (a) => a.value) }));
    out.push({ name: 'Other', slot: 6, value: sum(d.assets.filter((a) => !known.includes(a.cls)), (a) => a.value) });
    return out;
  };

  C.emiTotal = (d) => sum(d.loans, (l) => l.emi);
  C.loansKnown = (d) => d.loans.length > 0 || !!d.roadmap.debtListed;
  C.payoff = function (principal, rate, emi, extra, lump) {
    let bal = Math.max(0, num(principal) - num(lump));
    const r = num(rate) / 1200;
    const pay = num(emi) + num(extra);
    if (bal <= 0) return { months: 0, interest: 0 };
    if (pay <= 0 || pay <= bal * r) return { never: true };
    let months = 0, interest = 0;
    while (bal > 0.5 && months < 1200) {
      const i = bal * r;
      interest += i;
      bal = bal + i - pay;
      months++;
    }
    return { months, interest };
  };

  // ---------- insurance ----------
  const PER_YEAR = { yearly: 1, half: 2, quarterly: 4, monthly: 12, single: 0 };
  C.lifeCover = (d) => sum(d.policies.filter((p) => p.type === 'term' || p.type === 'life'), (p) => p.cover);
  C.healthCover = (d) => sum(d.policies.filter((p) => p.type === 'health'), (p) => p.cover);
  C.lifeTarget = (d) => num(d.settings.termMultiple) * num(d.profile.income) * 12;
  C.premiumYearly = (d) => sum(d.policies, (p) => num(p.premium) * (PER_YEAR[p.freq] == null ? 1 : PER_YEAR[p.freq]));

  // ---------- goals ----------
  C.monthsUntil = function (iso) {
    const a = new Date(), b = PA.parseDate(iso);
    if (!b) return 0;
    const m = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth()) - (b.getDate() < a.getDate() ? 1 : 0);
    return Math.max(0, m);
  };
  C.futureValue = function (monthly, annualPct, months) {
    const r = num(annualPct) / 1200;
    return r > 0 ? (num(monthly) * (Math.pow(1 + r, months) - 1)) / r : num(monthly) * months;
  };
  C.goal = function (d, g) {
    const months = C.monthsUntil(g.date);
    const infl = g.inflate ? num(d.settings.inflation) / 100 : 0;
    const target = num(g.target) * Math.pow(1 + infl, months / 12);
    const ret = g.ret == null || g.ret === '' ? num(d.settings.expectedReturn) : num(g.ret);
    const r = ret / 1200;
    const growth = Math.pow(1 + r, months);
    const savedThen = num(g.saved) * growth;
    const annuity = r > 0 ? (growth - 1) / r : months;
    const projected = savedThen + num(g.monthly) * annuity;
    const gap = Math.max(0, target - savedThen);
    const required = months > 0 ? gap / annuity : gap;
    const past = (PA.daysUntil(g.date) || 0) < 0;
    return {
      months, target, ret, projected, required, past,
      reached: target > 0 && num(g.saved) >= target,
      onTrack: target > 0 && projected >= target * 0.995,
    };
  };

  // ---------- pregnancy ----------
  C.pregnancy = function (d) {
    const b = d.baby;
    if (b.birthDate) {
      const age = -PA.daysUntil(b.birthDate);
      return { born: true, birthDate: b.birthDate, ageDays: age, phase: 'after' };
    }
    const due = b.dueDate || (b.lmp ? PA.addDays(b.lmp, 280) : '');
    if (!due) return null;
    const daysLeft = PA.daysUntil(due);
    const gest = 280 - daysLeft;
    const week = Math.floor(Math.max(0, gest) / 7);
    const tri = week < 14 ? 1 : week < 28 ? 2 : 3;
    return { due, daysLeft, gest, week, day: Math.max(0, gest) % 7, tri, phase: 't' + tri, tooFar: gest < 0 };
  };
  C.babyChecklist = function (d) {
    const p = C.pregnancy(d);
    const order = ['now', 't1', 't2', 't3', 'after'];
    const upto = p ? order.indexOf(p.phase) : 0;
    let done = 0, total = 0;
    PA.seed.babyPhases.forEach((ph, i) => {
      if (i > upto) return;
      const pr = PA.checkProgress(ph.items, d.baby.checks, d.baby.custom.filter((c) => c.phase === ph.id));
      done += pr.done;
      total += pr.total;
    });
    return { done, total };
  };
  C.bagProgress = function (d) {
    const items = PA.seed.hospitalBag.reduce((a, g) => a.concat(g.items), []);
    return PA.checkProgress(items, d.baby.bag, d.baby.bagCustom);
  };

  // ---------- body ----------
  const ACTIVITY = { sedentary: 1.2, light: 1.375, moderate: 1.55, active: 1.725 };
  C.body = function (d) {
    const H = d.health;
    const log = H.log.slice().sort((a, b) => (a.date < b.date ? -1 : 1));
    const last = log[log.length - 1];
    const w = last ? num(last.weight) : 0;
    const cm = num(H.heightCm), age = num(H.age);
    const bmi = w && cm ? w / Math.pow(cm / 100, 2) : null;
    // Mifflin-St Jeor resting energy, times an activity factor.
    const bmr = w && cm && age ? 10 * w + 6.25 * cm - 5 * age + (H.sex === 'female' ? -161 : 5) : null;
    const tdee = bmr ? bmr * (ACTIVITY[H.activity] || 1.375) : null;
    const r50 = (x) => Math.round(x / 50) * 50;
    let range = null;
    if (tdee) {
      range = H.goal === 'lose' ? [r50(tdee - 500), r50(tdee - 300)]
        : H.goal === 'gain' ? [r50(tdee + 250), r50(tdee + 400)]
        : [r50(tdee - 100), r50(tdee + 100)];
    }
    return { log, last, weight: w, bmi, tdee, range, protein: w ? [Math.round(w * 1.2), Math.round(w * 1.6)] : null };
  };

  // ---------- habits & reviews ----------
  C.streak = function (d, id) {
    let k = 0, day = PA.today();
    if (!(d.habitLog[day] && d.habitLog[day][id])) day = PA.addDays(day, -1);
    while (d.habitLog[day] && d.habitLog[day][id]) { k++; day = PA.addDays(day, -1); }
    return k;
  };
  C.habitRate = function (d, days) {
    if (!d.habits.length) return 0;
    let done = 0;
    for (let i = 0; i < days; i++) {
      const log = d.habitLog[PA.addDays(PA.today(), -i)] || {};
      done += d.habits.filter((hb) => log[hb.id]).length;
    }
    return done / (d.habits.length * days);
  };
  C.weekKey = function (iso) {
    const dt = PA.parseDate(iso || PA.today());
    const t = new Date(Date.UTC(dt.getFullYear(), dt.getMonth(), dt.getDate()));
    const day = t.getUTCDay() || 7;
    t.setUTCDate(t.getUTCDate() + 4 - day);
    const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
    return t.getUTCFullYear() + '-W' + String(Math.ceil(((t - y0) / 864e5 + 1) / 7)).padStart(2, '0');
  };
  C.reviewDone = function (d, kind) {
    const key = kind === 'weekly' ? C.weekKey() : PA.today().slice(0, 7);
    const items = kind === 'weekly' ? PA.seed.weeklyReview : PA.seed.monthlyReview;
    const st = d.reviews[kind][key] || {};
    return items.every((i) => st[i.id]);
  };

  // ---------- dates coming up ----------
  C.nextDayOfMonth = function (day) {
    const now = new Date();
    const y = now.getFullYear();
    let m = now.getMonth();
    const last = (mm) => new Date(y, mm + 1, 0).getDate();
    let dd = Math.min(day, last(m));
    if (dd < now.getDate()) { m++; dd = Math.min(day, last(m)); }
    return PA.iso(new Date(y, m, dd));
  };
  // home: Property Desk's summary (platform.md 9), or null. Its next demand is listed too.
  C.upcoming = function (d, days, home) {
    const out = [];
    const push = (date, title, kind, page, href) => {
      const k = PA.daysUntil(date);
      if (k == null || k > days || k < -45) return;
      out.push({ date, title, kind, page, days: k, href: href || null });
    };
    const nd = home && home.nextDemand;
    if (nd && nd.due) push(nd.due, 'House: ' + (nd.name || 'next payment') + (num(nd.amount) ? ' · ' + PA.money(nd.amount) : ''), 'Home', null, '../property/#/payments');
    d.tasks.forEach((t) => { if (!t.done && t.due) push(t.due, t.title, 'Task', 'planner'); });
    d.policies.forEach((p) => {
      if (p.renewal) push(p.renewal, (p.insurer || PA.optLabel(PA.opts.policyType, p.type)) + ' premium / renewal', 'Insurance', 'insurance');
    });
    d.loans.forEach((l) => {
      if (num(l.dueDay) && num(l.emi)) push(C.nextDayOfMonth(num(l.dueDay)), l.name + ' EMI', 'Loan', 'loans');
    });
    d.baby.appointments.forEach((a) => { if (!a.done && a.date) push(a.date, a.title || 'Appointment', 'Appointment', 'baby'); });
    d.documents.forEach((x) => { if (x.expiry) push(x.expiry, x.name + ' expires', 'Document', 'vault'); });
    const p = C.pregnancy(d);
    if (p && !p.born) push(p.due, 'Baby due date', 'Baby', 'baby');
    return out.sort((a, b) => a.days - b.days);
  };

  // ---------- the home, from Property Desk (platform.md 9) ----------
  // home = the summary Property Desk saves with its data. Figures there are estimates.
  // A home loan or a "Property" asset typed into Life Desk as well would count the home
  // twice, so the combined figures are left out until that entry is removed.
  C.homeLink = function (d, home) {
    if (!home || !home.version) return null;
    const loan = home.loan || null;
    const loanBalance = loan ? num(loan.balance) : 0;
    const paid = num(home.paid);
    const loanTwice = !!loan && d.loans.some((l) => l.type === 'home' && num(l.outstanding) > 0);
    const assetTwice = d.assets.some((a) => a.cls === 'property');
    const twice = loanTwice || assetTwice;
    const equity = paid - loanBalance;
    const monthly = loan ? num(loan.monthly) : 0;
    const income = C.income(d);
    return {
      paid, loanBalance, equity, monthly, loanTwice, assetTwice, twice,
      netWorthWithHome: twice ? null : C.assetsTotal(d) - C.debtTotal(d) + equity,
      emiWithHome: twice ? null : C.emiTotal(d) + monthly,
      emiShareWithHome: twice || !income ? null : (C.emiTotal(d) + monthly) / income,
      own6: num(home.ownMoneyNext6),
    };
  };

  // ---------- roadmap ----------
  C.roadmap = function (d) {
    let currentSet = false;
    return PA.seed.roadmap.map((st) => {
      const steps = st.steps.map((sp) => {
        const a = sp.auto ? sp.auto(d) : null;
        return {
          id: sp.id, page: sp.page, auto: a != null,
          text: typeof sp.text === 'function' ? sp.text(d) : sp.text,
          done: a != null ? !!a : !!d.roadmap[sp.id],
          hint: sp.hint ? sp.hint(d) : null,
        };
      });
      const done = steps.filter((x) => x.done).length;
      const complete = done === steps.length;
      const current = !complete && !currentSet;
      if (current) currentSet = true;
      return { id: st.id, title: st.title, why: st.why, steps, done, total: steps.length, complete, current };
    });
  };
  C.nextSteps = function (d, k) {
    const out = [];
    C.roadmap(d).forEach((st) => st.steps.forEach((sp) => {
      if (!sp.done && out.length < k) out.push(Object.assign({ stage: st.title }, sp));
    }));
    return out;
  };

  // ---------- readiness score ----------
  // A plain progress score out of 100 from what has been entered. Weights add up to 100.
  C.score = function (d) {
    const inc = C.income(d), exp = C.monthlyExpenses(d), S = d.settings;
    const areas = [];
    const frac = (flags) => flags.filter(Boolean).length / flags.length;

    areas.push({ label: 'Know your numbers', weight: 10, page: 'money',
      score: frac([inc > 0, exp > 0, d.assets.length > 0, d.budget.some((b) => num(b.planned) > 0)]) });

    const ef = C.efMonths(d);
    areas.push({ label: 'Emergency fund', weight: 20, page: 'networth',
      score: ef == null || !num(S.efMonths) ? 0 : clamp(ef / S.efMonths) });

    const lifeT = C.lifeTarget(d), life = C.lifeCover(d);
    const healthT = num(S.healthTarget), health = C.healthCover(d);
    const lifeS = lifeT ? clamp(life / lifeT) : life > 0 ? 1 : 0;
    const healthS = healthT ? clamp(health / healthT) : health > 0 ? 1 : 0;
    areas.push({ label: 'Insurance cover', weight: 20, page: 'insurance', score: (lifeS + healthS) / 2 });

    let debtS = 0;
    if (inc > 0 && C.loansKnown(d)) {
      const ratio = C.emiTotal(d) / inc, lim = num(S.emiLimit) / 100 || 0.4;
      debtS = ratio <= lim ? 1 : clamp(1 - (ratio - lim) / lim);
    }
    areas.push({ label: 'Debt load', weight: 15, page: 'loans', score: debtS });

    const sr = C.savingsRate(d);
    const srS = sr == null ? 0 : clamp(sr / (num(S.savingsTarget) / 100 || 0.2));
    const goals = d.goals.map((g) => C.goal(d, g));
    const goalS = goals.length ? goals.filter((g) => g.onTrack || g.reached).length / goals.length : 0;
    areas.push({ label: 'Saving & goals', weight: 15, page: 'goals', score: (srS + goalS) / 2 });

    const bc = C.babyChecklist(d);
    areas.push({ label: 'Baby readiness', weight: 10, page: 'baby',
      score: C.pregnancy(d) && bc.total ? bc.done / bc.total : 0 });

    const lastW = d.health.log.reduce((m, e) => (e.date > m ? e.date : m), '');
    const fresh = lastW && -PA.daysUntil(lastW) <= 14 ? 1 : 0;
    areas.push({ label: 'Health habits', weight: 5, page: 'health', score: (fresh + C.habitRate(d, 7)) / 2 });

    const located = d.documents.filter((x) => String(x.where || '').trim()).length;
    areas.push({ label: 'Paperwork', weight: 5, page: 'vault',
      score: clamp(located / 8) * 0.5 + (d.roadmap.nominees ? 0.25 : 0) + (d.roadmap.will ? 0.25 : 0) });

    return { areas, total: Math.round(areas.reduce((a, x) => a + x.score * x.weight, 0)) };
  };
})();
