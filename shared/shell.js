// Desk shell: page frame, navigation, routing, render loop, save status, theme.
// A desk calls PA.start(config) once, from its own app.js. See docs/plan/platform.md 8.
//
// config = {
//   id:       'life'                 data file name, storage key and API path
//   title:    'Life Desk'
//   nav:      [{ label?, items: [[pageId, label, iconName, shortLabel?], ...] }, ...]
//   home:     'today'                page shown when the URL has no page (default: first nav item)
//   tabs:     ['today', 'money', ...] up to 4 pages for the phone's bottom tab bar (plus "More")
//   icons:    { name: [[tag, d-or-attrs], ...] }  extra icons, same shape as ICONS below
//   views:    { pageId: () => Node } extra views (desks may also assign PA.views.x directly)
//   defaults: () => doc              the desk's default document (default: PA.defaults)
//   migrate:  (doc) => doc           upgrades an older document; must be deterministic
//   mergeKeys: { snapshots: 'month' } sync: arrays of records matched by a key other than id
//   describe: (collection, record) => text   sync: a record's name in the "What changed" list
//   search:   [{ label, rows, title, sub, text, open }]  sources for the search box (shared/search.js)
//   fab:      { label, onClick }     phones: a round "+" button over every page (hidden on view-only devices)
// }
(function () {
  'use strict';
  const PA = window.PA;
  const h = PA.h, s = PA.s;

  const ICONS = {
    home: [['path', 'M3 11l9-8 9 8'], ['path', 'M5 10v10h14V10']],
    flag: [['path', 'M5 21V4'], ['path', 'M5 4h11l-2 4 2 4H5']],
    calendar: [['rect', { x: 3, y: 5, width: 18, height: 16, rx: 2 }], ['path', 'M3 10h18M8 3v4M16 3v4']],
    wallet: [['rect', { x: 3, y: 6, width: 18, height: 13, rx: 2 }], ['path', 'M3 10h18M16 14.5h2']],
    trend: [['path', 'M3 17l6-6 4 4 8-8'], ['path', 'M15 7h6v6']],
    bank: [['path', 'M3 10l9-6 9 6'], ['path', 'M5 10v8M10 10v8M14 10v8M19 10v8M3 20h18']],
    shield: [['path', 'M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6z']],
    target: [['circle', { cx: 12, cy: 12, r: 9 }], ['circle', { cx: 12, cy: 12, r: 5 }], ['circle', { cx: 12, cy: 12, r: 1 }]],
    baby: [['circle', { cx: 12, cy: 12, r: 9 }], ['path', 'M8.5 14.5c1 1.2 2.2 1.8 3.5 1.8s2.5-.6 3.5-1.8M9 10h.01M15 10h.01']],
    pulse: [['path', 'M3 12h4l2-5 4 10 2-5h6']],
    star: [['path', 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.200 9.500l6.100-.9z']],
    folder: [['path', 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z']],
    sliders: [['path', 'M4 7h10M18 7h2M4 17h2M10 17h10'], ['circle', { cx: 16, cy: 7, r: 2 }], ['circle', { cx: 8, cy: 17, r: 2 }]],
    dot: [['circle', { cx: 12, cy: 12, r: 3 }]],
    search: [['circle', { cx: 11, cy: 11, r: 7 }], ['path', 'M20 20l-4-4']],
    plus: [['path', 'M12 5v14M5 12h14']],
    more: [['circle', { cx: 5, cy: 12, r: 1.4 }], ['circle', { cx: 12, cy: 12, r: 1.4 }], ['circle', { cx: 19, cy: 12, r: 1.4 }]],
  };
  PA.icon = (name) => s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' },
    (ICONS[name] || ICONS.dot).map((p) => s(p[0], typeof p[1] === 'string' ? { d: p[1] } : p[1])));

  let desk = null;
  const TITLES = {};
  const SHORT = {}; // optional 4th item of a nav entry: short label for the tab bar

  const currentPage = () => {
    const p = location.hash.replace(/^#\/?/, '');
    return PA.views[p] ? p : desk.home;
  };

  const TEXT_SIZES = [['normal', 'Normal'], ['large', 'Large'], ['larger', 'Larger']];

  function buildFrame() {
    const root = document.getElementById('app');
    root.replaceChildren(
      h('aside', { class: 'side' },
        h('div', { class: 'brand' },
          h('span', { class: 'brand-mark', 'aria-hidden': 'true' }),
          h('span', { class: 'brand-name', text: desk.title }),
          desk.search && PA.search
            ? h('button', { class: 'icon-btn brand-search', type: 'button', title: 'Search (/)', 'aria-label': 'Search', onclick: () => PA.search.open() }, PA.icon('search'))
            : null,
          h('span', { class: 'brand-status', id: 'brand-status', 'aria-hidden': 'true' })),
        h('nav', { class: 'nav', id: 'nav', 'aria-label': 'Sections' }),
        h('div', { class: 'side-foot' },
          h('div', { class: 'save-status', id: 'save-status', role: 'status' }),
          h('button', { class: 'btn-link', id: 'theme-btn', type: 'button' }),
          h('button', { class: 'btn-link', id: 'text-btn', type: 'button' }),
          h('a', { class: 'btn-link', href: '../', text: 'All desks' }))),
      h('main', { class: 'main', id: 'main', tabindex: '-1' }, h('p', { class: 'muted', text: 'Loading…' })),
      h('nav', { class: 'tabbar', id: 'tabbar', 'aria-label': 'Main pages' }),
      desk.fab
        ? h('button', { class: 'fab', id: 'fab', type: 'button', 'aria-label': desk.fab.label, title: desk.fab.label, onclick: () => desk.fab.onClick() }, PA.icon('plus'))
        : document.createComment('no fab'));
    if (!document.getElementById('tooltip')) document.body.append(h('div', { id: 'tooltip', class: 'tooltip', hidden: true }));
  }

  const navLinks = (page, onPick) => desk.nav.reduce((out, g) => {
    if (g.label) out.push(h('div', { class: 'nav-label', text: g.label }));
    g.items.forEach((it) => out.push(h('a', { href: '#/' + it[0], 'aria-current': it[0] === page ? 'page' : null, onclick: onPick }, PA.icon(it[2]), it[1])));
    return out;
  }, []);

  function drawNav() {
    const page = currentPage();
    document.getElementById('nav').replaceChildren(...navLinks(page));
    const tabs = (desk.tabs || []).slice(0, 4).filter((id) => TITLES[id]);
    const iconOf = (id) => { for (const g of desk.nav) for (const it of g.items) if (it[0] === id) return it[2]; return 'dot'; };
    const inMore = !tabs.includes(page);
    document.getElementById('tabbar').replaceChildren(
      ...tabs.map((id) => h('a', { class: 'tab-item', href: '#/' + id, 'aria-current': id === page ? 'page' : null },
        PA.icon(iconOf(id)), h('span', { text: SHORT[id] || TITLES[id] }))),
      h('button', { class: 'tab-item', type: 'button', 'aria-current': inMore ? 'page' : null, 'aria-haspopup': 'dialog', onclick: openMore },
        PA.icon('more'), h('span', { text: 'More' })));
  }

  // Phone: every page, plus theme, text size and the other desks, in a sheet from the bottom.
  function openMore() {
    const sheet = h('dialog', { class: 'sheet', 'aria-label': 'All pages' },
      h('div', { class: 'sheet-head' },
        h('strong', { text: desk.title }),
        h('button', { class: 'btn', type: 'button', onclick: () => sheet.close() }, 'Close')),
      h('nav', { class: 'nav sheet-nav' }, navLinks(currentPage(), () => sheet.close())),
      h('div', { class: 'sheet-settings' },
        h('div', { class: 'save-status', id: 'sheet-status' }),
        h('div', { class: 'row' }, h('span', { class: 'small muted', text: 'Text size' }),
          TEXT_SIZES.map((t) => h('button', { class: 'btn small' + (window.PATheme.getText() === t[0] ? ' primary' : ''), type: 'button',
            onclick: () => { window.PATheme.setText(t[0]); sheet.close(); drawTheme(); PA.render(); } }, t[1]))),
        h('div', { class: 'row' },
          h('button', { class: 'btn small', type: 'button', onclick: () => { cycleTheme(); sheet.close(); } }, 'Theme: ' + window.PATheme.get()),
          h('a', { class: 'btn small', href: '../', text: 'All desks' }))));
    sheet.addEventListener('close', () => sheet.remove());
    sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.close(); });
    document.body.append(sheet);
    sheet.showModal();
    drawStatus();
  }

  function drawStatus() {
    const st = PA.store;
    const time = st.savedAt ? st.savedAt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : null;
    let cls = '', text;
    if (st.mode === 'error') { cls = 'failed'; text = 'Not saving: data file could not be read'; }
    else if (st.conflict) { cls = 'failed'; text = 'Not saving: reload needed'; }
    else if (st.state === 'failed') { cls = 'failed'; text = st.mode === 'server' ? 'Could not save. Is the server running?' : 'Could not save on this device. Retrying…'; }
    else if (st.state === 'pending') { cls = 'pending'; text = 'Saving…'; }
    else text = (st.mode === 'server' ? 'Saved to ' + (st.demo ? 'demo/' : 'data/') + desk.id + '.json' : 'Saved on this device') + (time ? ' · ' + time : '');
    // Sync status as a second line; a sync problem turns the dot amber.
    const syncText = PA.sync && PA.sync.statusText ? PA.sync.statusText() : null;
    if (syncText && !cls && ['error', 'locked', 'update-app'].includes(PA.sync.state)) cls = 'pending';
    const line = () => [h('span', { class: 'save-dot ' + cls, 'aria-hidden': 'true' }),
      h('span', null, h('span', { text }), syncText ? h('span', { class: 'sync-status', text: syncText }) : null)];
    document.getElementById('save-status').replaceChildren(...line());
    const sheet = document.getElementById('sheet-status');
    if (sheet) sheet.replaceChildren(...line());
    const dot = document.getElementById('brand-status');
    if (dot) { dot.className = 'brand-status save-dot ' + cls; dot.title = text + (syncText ? ' · ' + syncText : ''); }
  }

  function cycleTheme() {
    window.PATheme.set({ auto: 'light', light: 'dark', dark: 'auto' }[window.PATheme.get()]);
    drawTheme();
    PA.render();
  }
  function drawTheme() {
    const btn = document.getElementById('theme-btn');
    btn.textContent = 'Theme: ' + window.PATheme.get();
    btn.onclick = cycleTheme;
    const size = window.PATheme.getText();
    const tb = document.getElementById('text-btn');
    tb.textContent = 'Text size: ' + size;
    tb.onclick = () => {
      const i = TEXT_SIZES.findIndex((t) => t[0] === size);
      window.PATheme.setText(TEXT_SIZES[(i + 1) % TEXT_SIZES.length][0]);
      drawTheme();
      PA.render();
    };
  }

  function banner() {
    const st = PA.store;
    if (st.mode === 'error') return h('div', { class: 'banner', role: 'alert' }, h('span', { text: st.error + ' Nothing will be saved until this is fixed.' }));
    if (st.conflict) {
      return h('div', { class: 'banner', role: 'alert' },
        h('span', { text: 'The data was changed in another tab or outside this page. Reload to get the latest version; your last edit here was not saved.' }),
        h('button', { class: 'btn', type: 'button', onclick: () => location.reload() }, 'Reload'));
    }
    return null;
  }

  PA.render = function () {
    const main = document.getElementById('main');
    const page = currentPage();
    const y = window.scrollY;
    const active = document.activeElement;
    const fid = active && active.dataset ? active.dataset.fid : null;
    PA.tip.hide();
    let view;
    try {
      view = PA.views[page]();
    } catch (err) {
      console.error(err);
      view = h('div', { class: 'banner', role: 'alert' }, h('span', { text: 'This page hit an error: ' + (err && err.message ? err.message : err) }));
    }
    const install = page === desk.home && PA.pwa ? PA.pwa.installCard() : null;
    const readOnly = PA.readOnlyBanner ? PA.readOnlyBanner() : null;
    const demo = PA.store.demo
      ? h('div', { class: 'banner demo', role: 'status' }, h('strong', { text: 'DEMO DATA' }),
        h('span', { text: 'Invented names and figures for trying things out. Changes stay in the demo folder; your real data is not used.' }))
      : (PA.demo ? PA.demo.banner() : null);
    main.replaceChildren(...[demo, PA.pwa ? PA.pwa.updateBanner() : null, banner(), readOnly, install, view].filter(Boolean));
    document.title = (TITLES[page] || page) + ' · ' + desk.title;
    drawNav();
    drawStatus();
    const fab = document.getElementById('fab');
    if (fab) fab.hidden = !!PA.readOnly;
    window.scrollTo(0, y);
    if (fid) {
      const el = main.querySelector('[data-fid="' + CSS.escape(fid) + '"]');
      if (el) el.focus({ preventScroll: true });
    }
  };

  PA.start = function (config) {
    if (desk) throw new Error('PA.start was called twice.');
    if (!config || !/^[a-z][a-z0-9-]*$/.test(config.id || '')) throw new Error('PA.start needs a desk id.');
    desk = PA.desk = Object.assign({ home: config.nav[0].items[0][0] }, config);
    if (config.icons) Object.assign(ICONS, config.icons);
    if (config.views) Object.assign(PA.views, config.views);
    if (config.defaults) PA.defaults = config.defaults;
    if (typeof PA.defaults !== 'function') throw new Error('Desk "' + desk.id + '" has no defaults().');
    desk.nav.forEach((g) => g.items.forEach((it) => { TITLES[it[0]] = it[1]; SHORT[it[0]] = it[3] || it[1]; }));

    buildFrame();
    window.addEventListener('hashchange', () => {
      PA.render();
      window.scrollTo(0, 0);
      document.getElementById('main').focus({ preventScroll: true });
    });
    PA.store.onChange = drawStatus;
    if (desk.search && PA.search) {
      document.addEventListener('keydown', (e) => {
        const t = e.target;
        if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
        if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
        e.preventDefault();
        PA.search.open();
      });
    }
    return PA.store.load().then(async () => {
      drawTheme();
      if (PA.sync && PA.store.mode !== 'error' && !PA.store.demo) { // never sync demo data
        PA.sync.onChange = () => { drawStatus(); if (currentPage() === 'settings') PA.render(); };
        try { await PA.sync.init(); } catch (e) { console.warn('Sync not started:', e); }
      }
      PA.render();
      if (PA.pwa) PA.pwa.register();
    });
  };
})();
