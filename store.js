/* Saves everything on this phone (IndexedDB). Nothing here talks to a server. */
const Store = (() => {
  'use strict';
  const NAMES = ['items', 'events', 'bans', 'meta'], ALL = [...NAMES, 'photos']; // photos: diary selfies, opened one at a time
  const shelf = new Map(); // stands in for photos when nothing can be saved
  let db = null, memory = null;
  const open = () => new Promise((yes, no) => {
    const r = indexedDB.open('padan', 2);
    r.onupgradeneeded = () => ALL.forEach(n => r.result.objectStoreNames.contains(n) || r.result.createObjectStore(n, { keyPath: 'id' }));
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
    photo: id => memory ? Promise.resolve(shelf.get(id)) : new Promise((y, n) => { let v; tx(['photos'], 'readonly', s => { s('photos').get(id).onsuccess = e => { v = e.target.result && e.target.result.img; }; }).then(() => y(v), n); }),
    photos: () => memory ? Promise.resolve([...shelf].map(([id, img]) => ({ id, img }))) : new Promise((y, n) => { let v = []; tx(['photos'], 'readonly', s => { s('photos').getAll().onsuccess = e => { v = e.target.result; }; }).then(() => y(v), n); }),
    // The picture and its little preview are saved together.
    setPhoto: (event, img) => { if (memory) { img ? shelf.set(event.id, img) : shelf.delete(event.id); return Promise.resolve(); } return tx(['photos', 'events'], 'readwrite', s => { s('events').put(event); img ? s('photos').put({ id: event.id, img }) : s('photos').delete(event.id); }); },
    prune: keep => memory ? Promise.resolve() : tx(['photos'], 'readwrite', s => { s('photos').getAllKeys().onsuccess = e => e.target.result.forEach(k => { if (!keep.has(k)) s('photos').delete(k); }); }),
    write: (data, replace) => memory ? Promise.resolve() : tx(ALL, 'readwrite', s => {
      if (replace) ALL.forEach(n => s(n).clear());
      ['items', 'events', 'bans', 'photos'].forEach(n => (data[n] || []).forEach(row => s(n).put(row)));
      if (data.trips && data.trips.length) s('meta').put({ id: 'trips', value: data.trips });
    })
  };
})();
