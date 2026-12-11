// Read another desk's saved document, read-only (platform.md 9: link between desks).
//   Laptop with server.py: GET ../api/<id>/data
//   Phone / static host:   the desk-<id> IndexedDB database, if that desk was ever opened here
// Never creates the other desk's storage and never writes to it. Resolves null when there
// is nothing to read.
(function () {
  'use strict';
  const PA = window.PA;

  function fromIdb(id) {
    return new Promise((resolve) => {
      if (!window.indexedDB) { resolve(null); return; }
      let r;
      try { r = indexedDB.open('desk-' + id); } catch (e) { resolve(null); return; }
      // The database does not exist yet: cancel, so opening it here does not create it.
      r.onupgradeneeded = () => { try { r.transaction.abort(); } catch (e) { /* ignore */ } };
      r.onerror = () => resolve(null);
      r.onblocked = () => resolve(null);
      r.onsuccess = () => {
        const db = r.result;
        const done = (v) => { db.close(); resolve(v); };
        if (!db.objectStoreNames.contains('kv')) { done(null); return; }
        try {
          const g = db.transaction(['kv'], 'readonly').objectStore('kv').get('doc');
          g.onsuccess = () => done(g.result || null);
          g.onerror = () => done(null);
        } catch (e) { done(null); }
      };
    });
  }

  PA.peek = async function (id) {
    if (!/^[a-z][a-z0-9-]*$/.test(id || '')) return null;
    if (PA.store && PA.store.mode === 'server') {
      try {
        const res = await fetch('../api/' + id + '/data', { cache: 'no-store' });
        return res.ok ? await res.json() : null;
      } catch (e) { return null; }
    }
    return fromIdb(id);
  };
})();
