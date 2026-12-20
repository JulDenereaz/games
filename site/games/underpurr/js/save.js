// Saving to IndexedDB: the seed, only the tiles the player changed, the cat and its inventory.
const DB = 'underpurr', STORE = 'saves', KEY = 'world';

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx(mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const r = fn(t.objectStore(STORE));
    t.oncomplete = () => { db.close(); resolve(r && r.result); };
    t.onerror = () => { db.close(); reject(t.error); };
  });
}

export const loadSave = () => tx('readonly', (s) => s.get(KEY)).catch(() => null);
export const writeSave = (data) => tx('readwrite', (s) => s.put(data, KEY)).catch((e) => console.warn('save failed', e));
export const clearSave = () => tx('readwrite', (s) => s.delete(KEY)).catch(() => {});
