// Life Desk: its pages and navigation. The shared shell (shared/shell.js) does the rest.
(function () {
  'use strict';
  const PA = window.PA;
  // The home's figures from Property Desk (platform.md 9), read again whenever the app
  // comes back to the screen, so a payment logged there shows here without a reload.
  const readHome = () => PA.peek('property').then((doc) => {
    const sm = doc && doc.summary && doc.summary.version ? doc.summary : null;
    if (JSON.stringify(sm) === JSON.stringify(PA.ui.home || null)) return;
    PA.ui.home = sm;
    PA.render();
  });
  PA.start({
    id: 'life',
    title: 'Life Desk',
    home: 'today',
    tabs: ['today', 'money', 'baby', 'health'],
    nav: [
      { items: [['today', 'Today', 'home'], ['roadmap', 'Roadmap', 'flag'], ['planner', 'Planner', 'calendar']] },
      { label: 'Money', items: [['money', 'Budget & spending', 'wallet', 'Money'], ['networth', 'Net worth', 'trend'], ['loans', 'Loans', 'bank'], ['insurance', 'Insurance', 'shield'], ['goals', 'Goals & investing', 'target']] },
      { label: 'Family & self', items: [['baby', 'Baby & pregnancy', 'baby', 'Baby'], ['health', 'Health & diet', 'pulse', 'Health'], ['growth', 'Career & credit', 'star']] },
      { label: 'Records', items: [['vault', 'Documents, links, notes', 'folder'], ['settings', 'Settings', 'sliders']] },
    ],
    migrate: PA.lifeMigrate,
    search: PA.lifeSearch,
    fab: { label: 'Add spending', onClick: () => PA.addSpending() },
    demo: 'demo/life-demo.json', // built by tools/make_demo.py --site
    // PA.defaults comes from seed.js.
  }).then(() => {
    readHome();
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') readHome(); });
  });
})();
