// Offline app: service worker, "Update available", install help. See docs/plan/platform.md 2.
//
// The service worker is not used on localhost unless the URL has ?sw=1, so development
// always shows the files as they are on disk.
(function () {
  'use strict';
  const PA = window.PA;
  const h = PA.h;

  const P = (PA.pwa = { waiting: null, installEvent: null });
  const LOCAL = (['127.0.0.1', '[::1]'].includes(location.hostname) || /(^|\.)localhost$/.test(location.hostname));
  const wanted = () => !LOCAL || new URLSearchParams(location.search).has('sw');

  P.standalone = () => !!((window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone);
  P.isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  let reloading = false;
  P.register = async function () {
    if (!('serviceWorker' in navigator)) return;
    if (!wanted()) {
      // Development on localhost: remove any worker left from an earlier ?sw=1 test.
      const regs = await navigator.serviceWorker.getRegistrations();
      regs.forEach((r) => r.unregister());
      return;
    }
    let reg;
    try {
      reg = await navigator.serviceWorker.register('sw.js');
    } catch (e) {
      console.warn('Service worker not registered:', e);
      return;
    }
    // The launcher's worker too, so "All desks" opens offline after this visit.
    navigator.serviceWorker.register('../sw.js', { scope: '../' }).catch(() => {});
    const offer = (worker) => { P.waiting = worker; if (PA.render) PA.render(); };
    if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      if (!w) return;
      w.addEventListener('statechange', () => {
        // installed + a controller already in place = an update (not the first install)
        if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w);
      });
    });
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloading) location.reload();
    });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  };

  P.applyUpdate = function () {
    if (!P.waiting) { location.reload(); return; }
    reloading = true;
    PA.store.flush && PA.store.flush();
    P.waiting.postMessage({ type: 'skip-waiting' });
  };

  // Android / desktop Chrome: keep the install prompt for our own button.
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    P.installEvent = e;
    if (PA.render && PA.desk) PA.render();
  });
  window.addEventListener('appinstalled', () => {
    P.installEvent = null;
    try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) { /* ignore */ }
    if (PA.render && PA.desk) PA.render();
  });

  P.install = async function () {
    const e = P.installEvent;
    if (!e) return;
    P.installEvent = null;
    e.prompt();
    await e.userChoice.catch(() => null);
    PA.render();
  };

  // Banner shown above every page when a new version is ready.
  P.updateBanner = function () {
    if (!P.waiting) return null;
    return h('div', { class: 'banner info', role: 'status' },
      h('span', { text: 'Update available.' }),
      h('button', { class: 'btn primary', type: 'button', onclick: P.applyUpdate }, 'Reload'));
  };

  // Install help for the desk's first page. Null when installed, dismissed or not possible.
  const KEY = () => 'pa-install-hint-' + PA.desk.id;
  P.installCard = function () {
    if (P.standalone() || LOCAL) return null;
    try { if (localStorage.getItem(KEY())) return null; } catch (e) { /* ignore */ }
    const dismiss = () => { try { localStorage.setItem(KEY(), PA.today()); } catch (e) { /* ignore */ } PA.render(); };
    let body;
    if (P.installEvent) {
      body = [h('p', { text: 'Install ' + PA.desk.title + ' on this phone. It then opens from the home screen and works without internet.' }),
        h('div', { class: 'row' },
          h('button', { class: 'btn primary', type: 'button', onclick: P.install }, 'Install'),
          h('button', { class: 'btn-link', type: 'button', onclick: dismiss }, 'Not now'))];
    } else if (P.isIos()) {
      body = [h('p', { text: 'To install on iPhone: tap the Share button in Safari, then “Add to Home Screen”. Open it from the home screen from then on: the home-screen app keeps its own data, separate from Safari.' }),
        h('div', { class: 'row' }, h('button', { class: 'btn-link', type: 'button', onclick: dismiss }, 'Got it'))];
    } else {
      return null;
    }
    return h('section', { class: 'card callout install-card' }, h('h2', { text: 'Install the app' }), body);
  };
})();
