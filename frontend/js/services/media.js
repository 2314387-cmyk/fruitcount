const open = () => new Promise((res, rej) => {
  const r = indexedDB.open('fruitcount-media', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('videos');
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
const tx = async (mode, fn) => { const db = await open(); return new Promise((res, rej) => { const t = db.transaction('videos', mode); const q = fn(t.objectStore('videos')); t.oncomplete = () => res(q?.result); t.onerror = () => rej(t.error); }); };
export const media = {
  put: (id, v) => tx('readwrite', (s) => s.put(v, id)).catch(() => null),
  get: (id) => tx('readonly', (s) => s.get(id)).catch(() => null),
  del: (id) => tx('readwrite', (s) => s.delete(id)).catch(() => null),
};
