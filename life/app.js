// Life Desk: its pages and navigation. The shared shell (shared/shell.js) does the rest.
(function () {
  'use strict';
  window.PA.start({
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
    migrate: window.PA.lifeMigrate,
    demo: 'demo/life-demo.json', // built by tools/make_demo.py --site
    // PA.defaults comes from seed.js.
  });
})();
