/* Saves everything on this phone (IndexedDB). Nothing here talks to a server. */
const Store = (() => {
  'use strict';
  const NAMES = ['items', 'events', 'bans', 'meta'];
  let db = null, memory = null;
  const open = () => new Promise((yes, no) => {
    const r = indexedDB.open('padan', 1);
    r.onupgradeneeded = () => NAMES.forEach(n => r.result.objectStoreNames.contains(n) || r.result.createObjectStore(n, { keyPath: 'id' }));
    r.onsuccess = () => { db = r.result; db.onversionchange = () => { db.close(); db = null; }; db.onclose = () => { db = null; }; yes(); };
    r.onerror = () => no(r.error); r.onblocked = () => no(new Error('blocked'));
  });
  // One transaction per change, so a change is saved completely or not at all.
  async function tx(names, mode, work) {
    if (!db) await open();
    return new Promise((yes, no) => {
      const t = db.transaction(names, mode), out = work(n => t.objectStore(n));
      t.oncomplete = () => yes(out); t.onerror = t.onabort = () => no(t.error || new Error('not saved'));
    });
  }
  return {
    get temporary() { return !!memory; },
    async load(forceMemory) {
      try {
        if (forceMemory) throw 0;
        const got = {}; await tx(NAMES, 'readonly', s => NAMES.forEach(n => { s(n).getAll().onsuccess = e => { got[n] = e.target.result; }; }));
        if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
        return got;
      } catch (e) { memory = true; return { items: [], events: [], bans: [], meta: [] }; }
    },
    put: (name, row) => memory ? Promise.resolve() : tx([name], 'readwrite', s => { s(name).put(row); }),
    del: (name, id) => memory ? Promise.resolve() : tx([name], 'readwrite', s => { s(name).delete(id); }),
    removeItem: (id, banIds) => memory ? Promise.resolve() : tx(['items', 'bans'], 'readwrite', s => { s('items').delete(id); banIds.forEach(b => s('bans').delete(b)); }),
    write: (data, replace) => memory ? Promise.resolve() : tx(NAMES, 'readwrite', s => {
      if (replace) NAMES.forEach(n => s(n).clear());
      ['items', 'events', 'bans'].forEach(n => data[n].forEach(row => s(n).put(row)));
    })
  };
})();
