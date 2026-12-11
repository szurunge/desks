// Pages: Overview, Progress.
(function () {
  'use strict';
  const PA = window.PA;
  const h = PA.h, C = PA.pcalc, U = PA.pui, O = PA.opts, V = PA.views;
  const M = U.M, MC = U.MC;

  function setupCard(d) {
    const steps = [
      [!!(d.home.name || d.home.agreementValue), 'Home details: builder, unit, agreement value, dates', 'settings'],
      [d.home.owners.length > 0, 'Owners and their shares', 'settings'],
      [d.payers.length > 0, 'Who pays (own savings, family)', 'settings'],
      [d.costHeads.length > 0, 'Cost sheet', 'cost'],
      [d.demands.length > 0, 'Builder’s payment schedule', 'cost'],
      [d.payments.length > 0, 'Payments made so far', 'payments'],
    ];
    if (steps.every((x) => x[0])) return null;
    return h('section', { class: 'card callout' },
      h('h2', { text: 'Start here' }),
      h('p', { text: 'Enter the home once, then add each payment as it happens. Rough is fine; everything can be changed later.' }),
      h('ol', { class: 'next' }, steps.map((s) => h('li', null, h('a', { href: '#/' + s[2] },
        h('strong', { text: (s[0] ? '✓ ' : '') + s[1] }), h('span', { class: 'muted', text: s[0] ? 'Done' : 'Open' }))))),
      h('div', { class: 'row' }, h('button', { 'data-edit': '', class: 'btn-link', type: 'button', onclick: () => PA.update((dd) => { dd.meta.setupDone = true; }) }, 'Hide this')));
  }

  // ---------- What's new (view-only devices) ----------
  // From the sync log of this device: changes that arrived since the previous visit.
  function whatsNew() {
    if (!PA.sync || !PA.sync.changes) return null;
    const st = PA.ui.whatsNew = PA.ui.whatsNew || { loading: false, list: null, syncedAt: null };
    // Read the log again after each sync, so a change that arrives while the app is open shows.
    const syncedAt = PA.sync.lastSync || null;
    if (st.list && st.syncedAt !== syncedAt) st.list = null;
    if (!st.list && !st.loading) {
      st.loading = true;
      st.syncedAt = syncedAt;
      PA.sync.changes().then((all) => { st.list = all || []; }, () => { st.list = []; })
        .finally(() => { st.loading = false; PA.render(); });
      return null;
    }
    if (!st.list) return null;
    const since = U.lastLooked || '';
    const fresh = st.list.filter((c) => !since || String(c.at) > since);
    const lines = [].concat(...fresh.map((c) => c.lines || [])).slice(0, 12);
    const when = since ? new Date(since).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '';
    return PA.card(since ? 'What’s new since you last looked (' + when + ')' : 'What’s new',
      lines.length
        ? h('ul', { class: 'whats-new' }, lines.map((l) => h('li', { class: 'small', text: l })))
        : h('p', { class: 'muted', text: 'Nothing new' + (when ? ' since ' + when : '') + '.' }));
  }

  // ---------- Overview ----------
  V.overview = function () {
    const d = U.d();
    const total = C.totalCost(d);
    const paid = C.paidTotal(d);
    const home = d.home;
    const sub = [home.project, home.tower && 'Tower ' + home.tower, home.unit && 'Unit ' + home.unit, home.builder].filter(Boolean).join(' · ');
    const root = h('div', { class: 'page' },
      PA.pageHead(home.name || 'Your new home', sub || 'Cost, payments, loan, papers and progress in one place.',
        h('button', { 'data-edit': '', class: 'btn primary', type: 'button', onclick: () => U.openPayment(null) }, '+ Add payment')));
    if (PA.readOnly) {
      const news = whatsNew();
      if (news) root.append(news);
    } else {
      const setup = d.meta.setupDone ? null : setupCard(d);
      if (setup) root.append(setup);
      const nudge = PA.backupNudge();
      if (nudge) root.append(nudge);
    }

    root.append(h('div', { class: 'grid cols-2' },
      h('section', { class: 'card hero' },
        h('div', { class: 'label', text: 'Paid so far' }),
        h('div', { class: 'value' }, MC(paid), h('span', { class: 'unit', text: ' of ' + MC(total) })),
        PA.meter(total ? paid / total : 0, { label: 'Paid so far' }),
        h('p', { class: 'small muted', text: (total ? PA.pct(paid / total) + ' of the total cost. ' : 'Add the cost sheet to see the total. ') + 'Includes TDS paid to the government for the builder.' })),
      PA.card('How it is paid for',
        PA.segBar(C.fundingBar(d), { fmt: MC, label: 'Paid by own money, family, home loan, and still to pay', empty: 'Nothing paid yet.' }))));

    const next = C.nextDemand(d);
    const loan = C.loanModel(d);
    const m = C.matching(d);
    const pr = C.progress(d);
    const lastRow = loan.rows.filter((r) => !r.future).pop();
    root.append(h('div', { class: 'grid cols-4' },
      PA.stat({
        label: 'Next demand',
        value: next ? MC(next.st.short) : '—',
        sub: next ? next.demand.name + (next.date ? ' · ' + (next.demand.raisedOn ? 'due ' : 'expected ') + PA.fmtDate(next.date) : '') : 'Nothing to pay',
      }),
      PA.stat({
        label: 'Loan balance',
        value: d.loan.sanctioned || loan.rows.length ? MC(loan.balanceToday) : '—',
        sub: h('span', null, loan.emiNow ? 'EMI ' + M(loan.emiNow) : lastRow ? 'Pre-EMI about ' + M(lastRow.interest) + ' a month' : 'No pay-out yet', ' ', loan.rows.length ? U.est() : null),
      }),
      PA.stat({
        label: 'Matched',
        value: m.total ? PA.pct(m.ratio) : '—',
        sub: m.total ? MC(m.matched) + ' of ' + MC(m.total) + ' paid' : 'No payments yet',
        meter: m.total ? m.ratio : null,
      }),
      PA.stat({
        label: 'Possession',
        value: home.possessionDate ? 'Done' : pr.daysLate ? pr.daysLate + ' days late' : pr.daysToPromised != null ? String(pr.daysToPromised) : '—',
        unit: !home.possessionDate && !pr.daysLate && pr.daysToPromised != null ? ' days' : null,
        sub: home.possessionDate ? PA.fmtDate(home.possessionDate) : pr.promised ? 'Promised ' + PA.fmtDate(pr.promised) : 'Add the promised date in Settings',
      })));

    const pinned = d.links.filter((l) => l.pinned);
    if (pinned.length) root.append(PA.card('Quick actions', h('div', { class: 'quick-actions' }, pinned.map((l) => U.linkButton(l)))));

    const alerts = C.alerts(d);
    root.append(h('div', { class: 'grid cols-2' },
      PA.card('Needs attention' + (alerts.length ? ' (' + alerts.length + ')' : ''),
        alerts.length ? U.alertList(alerts.slice(0, 12)) : h('p', { class: 'muted', text: 'Nothing needs attention.' }),
        alerts.length > 12 ? PA.note(alerts.length - 12 + ' more on the other pages.') : null),
      latestCard(d)));
    root.append(h('button', { 'data-edit': '', class: 'fab', type: 'button', 'aria-label': 'Add payment', onclick: () => U.openPayment(null) }, '+'));
    return root;
  };

  function latestCard(d) {
    const pays = d.payments.slice().sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 5);
    return PA.cardWith('Latest payments', PA.link('payments', 'All payments'),
      pays.length
        ? h('div', { class: 'list' }, pays.map((p) => h('div', { class: 'list-row' },
            h('div', { class: 'list-main' },
              h('button', { class: 'list-title', type: 'button', onclick: () => PA.pui.openPaymentPage(p.id) }, M(p.amount) + ' · ' + C.payerName(d, p)),
              h('span', { class: 'muted', text: PA.fmtDate(p.date) + ' · ' + ((p.allocations || []).map((a) => U.targetName(d, a).replace(/^(Demand|Cost head): /, '')).join(', ') || 'not linked') })))))
        : h('p', { class: 'muted', text: 'No payments yet.' }));
  }

  // ---------- Progress: stages, site visits, RERA reports, possession checks ----------
  V.progress = function () {
    const d = U.d();
    const pr = C.progress(d);
    const root = h('div', { class: 'page' }, PA.pageHead('Progress', 'Construction stages and possession.'));
    root.append(h('div', { class: 'grid cols-3' },
      PA.stat({ label: 'Construction', value: pr.stagesTotal ? pr.stagesDone + ' of ' + pr.stagesTotal : '—', unit: pr.stagesTotal ? ' stages' : null, meter: pr.construction }),
      PA.stat({ label: 'Money', value: pr.money == null ? '—' : PA.pct(pr.money), sub: 'Paid against total cost', meter: pr.money }),
      PA.stat({
        label: 'Possession', value: d.home.possessionDate ? PA.fmtDate(d.home.possessionDate) : pr.promised ? PA.fmtDate(pr.promised) : '—',
        sub: pr.daysLate ? pr.daysLate + ' days past the promised date with grace' : pr.daysToPromised != null ? PA.relDays(pr.daysToPromised) + (pr.reraCompletion ? ' · RERA completion ' + PA.fmtDate(pr.reraCompletion) : '') : 'Add the promised date in Settings',
      })));
    if (pr.delayInterest) {
      root.append(PA.card('Delay',
        h('p', null, 'Possession is ' + pr.daysLate + ' days past the promised date (with grace). Delay interest on ' + M(C.paidTotal(d)) + ' paid at ' + d.settings.delayInterestPct + '% a year: about ' + M(pr.delayInterest) + ' ', U.est(), '.'),
        PA.note('Estimate only: the dates and rate are decided by the authority. Ask a lawyer before you claim.')));
    }
    root.append(PA.card('Stages',
      d.stages.length ? h('ol', { class: 'timeline' }, d.stages.map((s) => h('li', { class: s.status },
        h('span', { class: 'dot', 'aria-hidden': 'true' }),
        h('div', { class: 'list-main' }, h('strong', { text: s.name }),
          h('span', { class: 'muted small', text: s.status === 'done' ? 'Done ' + PA.fmtDate(s.doneOn) : (s.status === 'doing' ? 'In progress' : 'Not started') + (s.expectedOn ? ' · expected ' + PA.fmtDate(s.expectedOn) : '') })),
        h('span', null)))) : null,
      PA.crud({
        id: 'stages', noun: 'stage', rows: d.stages,
        empty: 'No stages yet. Add the usual stages, then set the expected dates: the money plan uses them.',
        extra: d.stages.length || d.meta.starter.stages ? null : h('button', { 'data-edit': '', class: 'btn', type: 'button', onclick: () => PA.pui.addStarter('stages') }, 'Add the usual stages'),
        fields: [
          { key: 'name', label: 'Stage', required: true },
          { key: 'status', label: 'Status', type: 'select', options: O.stageStatus },
          { key: 'doneOn', label: 'Done on', type: 'date' },
          { key: 'expectedOn', label: 'Expected on', type: 'date' },
          { key: 'notes', label: 'Notes', type: 'textarea' },
        ],
        defaults: { status: 'todo' },
        columns: [
          { label: 'Stage', key: 'name' },
          { label: 'Status', get: (s) => PA.chip(s.status === 'done' ? 'good' : s.status === 'doing' ? 'warning' : 'info', PA.optLabel(O.stageStatus, s.status)) },
          { label: 'Done', get: (s) => PA.fmtDate(s.doneOn) },
          { label: 'Expected', get: (s) => PA.fmtDate(s.expectedOn) },
        ],
      })));
    root.append(visitsCard(d), reraCard(d), PA.card('Before taking possession',
      PA.note('Tick each one as it is done. The date is kept.'),
      PA.checklist({ id: 'possession', items: PA.starter.possession, state: d.checks.possession })));
    return root;
  };

  function visitsCard(d) {
    const stageName = (id) => (d.stages.find((s) => s.id === id) || {}).name;
    const visits = d.visits.slice().sort((a, b) => (a.date < b.date ? 1 : -1));
    return PA.card('Site visits',
      PA.crud({
        id: 'visits', noun: 'visit', rows: d.visits, limit: 12,
        sort: (a, b) => (a.date < b.date ? 1 : -1),
        defaults: () => ({ date: PA.today(), photos: [] }),
        empty: 'No visits yet. Add dated photos at each visit: they help at the snag walk and in any dispute.',
        fields: [
          { key: 'date', label: 'Visited on', type: 'date', required: true },
          { key: 'stageId', label: 'Stage seen', type: 'select', options: [['', '—']].concat(d.stages.map((s) => [s.id, s.name])) },
          { key: 'note', label: 'What you saw', type: 'textarea' },
          { key: 'photos', label: 'Photos', type: 'files', kind: 'photo' },
        ],
        columns: [
          { label: 'Date', get: (v) => PA.fmtDate(v.date) },
          { label: 'Stage', get: (v) => stageName(v.stageId) },
          { label: 'Note', get: (v) => (v.note ? h('span', { class: 'pre', text: v.note }) : null) },
          { label: 'Photos', get: (v) => U.fileCount(v.photos) },
        ],
      }),
      visits.length && visits[0].photos && visits[0].photos.length ? PA.note('Latest photos: ' + PA.fmtDate(visits[0].date) + '.') : null);
  }

  function reraCard(d) {
    const r = d.home.rera;
    const due = C.qprDue(d);
    const page = r.link || (d.links.find((l) => /maharera/i.test(l.url)) || {}).url;
    return PA.cardWith('RERA', page ? h('a', { class: 'btn small', href: PA.safeUrl(page), target: '_blank', rel: 'noopener noreferrer' }, r.link ? 'Project page' : 'MahaRERA') : null,
      U.kv([
        ['Registration', r.no || 'Add it in Settings → Home details'],
        ['Completion date on RERA', r.completionDate ? PA.fmtDate(r.completionDate) : null],
        ['Latest extension', r.extensions.length ? PA.fmtDate(r.extensions.slice().sort((a, b) => (a.date < b.date ? 1 : -1))[0].newCompletionDate) : null],
      ]),
      due ? h('div', { class: 'problems' }, PA.chip('info', 'Quarter ' + due.quarter + ' report should be on RERA since ' + PA.fmtDate(due.reportBy) + '. Check it and add what it says below.')) : null,
      h('h4', { text: 'Quarterly progress reports' }),
      PA.crud({
        id: 'qpr', noun: 'report', rows: r.qpr, limit: 8,
        sort: (a, b) => (a.quarter < b.quarter ? 1 : -1),
        defaults: () => ({ quarter: due ? due.quarter : '', checkedOn: PA.today(), files: [] }),
        empty: 'Nothing checked yet. The builder files one within 20 days after each quarter.',
        fields: [
          { key: 'quarter', label: 'Quarter (e.g. 2026-Q3)', required: true },
          { key: 'checkedOn', label: 'Checked on', type: 'date' },
          { key: 'says', label: 'What it says about your tower', type: 'textarea' },
          { key: 'matches', label: 'Matches what the builder demanded', type: 'checkbox' },
          { key: 'files', label: 'Screenshot or PDF', type: 'files', kind: 'paper' },
        ],
        columns: [
          { label: 'Quarter', key: 'quarter' },
          { label: 'Checked', get: (q) => PA.fmtDate(q.checkedOn) },
          { label: 'Matches demands', get: (q) => (q.matches ? PA.chip('good', 'Yes') : PA.chip('warning', 'Not confirmed')) },
          { label: 'Notes', get: (q) => q.says },
          { label: 'File', get: (q) => U.fileCount(q.files) },
        ],
      }),
      h('h4', { text: 'Completion date extensions' }),
      PA.crud({
        id: 'reraExt', noun: 'extension', rows: r.extensions,
        empty: 'None recorded.',
        fields: [
          { key: 'date', label: 'Granted on', type: 'date', required: true },
          { key: 'newCompletionDate', label: 'New completion date', type: 'date', required: true },
          { key: 'note', label: 'Note', type: 'textarea' },
        ],
        columns: [
          { label: 'Granted', get: (x) => PA.fmtDate(x.date) },
          { label: 'New completion', get: (x) => PA.fmtDate(x.newCompletionDate) },
          { label: 'Note', key: 'note' },
        ],
      }));
  }
})();
