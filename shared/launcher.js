// The launcher page (site/index.html): register its small service worker so
// "All desks" also opens offline. Off on localhost unless the URL has ?sw=1.
(function () {
  'use strict';
  if (!('serviceWorker' in navigator)) return;
  const local = (['127.0.0.1', '[::1]'].includes(location.hostname) || /(^|\.)localhost$/.test(location.hostname));
  if (local && !new URLSearchParams(location.search).has('sw')) return;
  navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Service worker not registered:', e));
})();
