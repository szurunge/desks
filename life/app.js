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
      { label: 'Records', items: [['vault', 'Documents, links, notes', 'folder'], ['family', 'Family file', 'people'], ['settings', 'Settings', 'sliders']] },
    ],
    icons: { people: [['circle', { cx: 9, cy: 8, r: 3.2 }], ['path', 'M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6'], ['circle', { cx: 17, cy: 9, r: 2.4 }], ['path', 'M16 14.2c2.8.2 5 2.5 5 5.8']] },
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
