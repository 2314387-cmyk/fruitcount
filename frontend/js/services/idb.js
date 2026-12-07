// IndexedDB tối giản: lưu dữ liệu ở chế độ máy cục bộ (nhiều hơn localStorage, chứa được ảnh thu nhỏ).
const NAME = 'fruitcount', VER = 2, STORES = ['users', 'farms', 'plots', 'analyses', 'logs'];
let dbp;
function open() {
  return (dbp ||= new Promise((ok, no) => {
    const r = indexedDB.open(NAME, VER);
    r.onupgradeneeded = () => STORES.forEach((s) => r.result.objectStoreNames.contains(s) || r.result.createObjectStore(s, { keyPath: 'id' }));
    r.onsuccess = () => { const db = r.result; db.onversionchange = () => { db.close(); dbp = null; }; ok(db); }; // nhường khi tab khác cần nâng cấp
    r.onerror = () => { dbp = null; no(r.error); };
    r.onblocked = () => { dbp = null; no(new Error('FruitCount đang mở bản cũ ở một tab khác. Hãy đóng các tab FruitCount khác rồi tải lại trang này.')); };
  }));
}
async function tx(store, mode, fn) {
  const db = await open();
  return new Promise((ok, no) => {
    const t = db.transaction(store, mode); const s = t.objectStore(store); const req = fn(s);
    t.oncomplete = () => ok(req?.result); t.onerror = () => no(t.error); t.onabort = () => no(t.error || new Error('Bộ nhớ trình duyệt đầy.'));
  });
}
export const idb = {
  get: (s, id) => tx(s, 'readonly', (st) => st.get(id)),
  all: (s) => tx(s, 'readonly', (st) => st.getAll()),
  put: (s, v) => tx(s, 'readwrite', (st) => st.put(v)),
  del: (s, id) => tx(s, 'readwrite', (st) => st.delete(id)),
};
