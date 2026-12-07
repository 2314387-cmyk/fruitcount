// Kho dữ liệu theo người dùng: vườn, lô, lần phân tích. Firestore khi có Firebase, IndexedDB khi chạy cục bộ.
import { firebase } from './firebase.js';
import { idb } from './idb.js';
import { current, authMode } from './auth.js';

const uid = () => { const u = current(); if (!u) throw new Error('Chưa đăng nhập.'); return u.uid; };
async function fb() { return authMode() === 'firebase' ? firebase() : null; }
const stamp = (x) => ({ ...x, id: x.id || crypto.randomUUID(), createdAt: x.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString() });

function col(name) {
  return {
    async list() {
      const f = await fb();
      if (f) {
        const q = f.F.query(f.F.collection(f.db, 'users', uid(), name), f.F.orderBy('createdAt', 'desc'));
        return (await f.F.getDocs(q)).docs.map((d) => d.data());
      }
      const me = uid();
      return (await idb.all(name)).filter((x) => x.uid === me).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
    async get(id) {
      const f = await fb();
      if (f) { const s = await f.F.getDoc(f.F.doc(f.db, 'users', uid(), name, id)); return s.exists() ? s.data() : null; }
      const x = await idb.get(name, id); return x?.uid === uid() ? x : null;
    },
    async save(x) {
      const rec = stamp({ ...x, uid: uid() });
      const f = await fb();
      if (f) await f.F.setDoc(f.F.doc(f.db, 'users', uid(), name, rec.id), JSON.parse(JSON.stringify(rec)));
      else await idb.put(name, rec);
      return rec;
    },
    async remove(id) {
      const f = await fb();
      if (f) return f.F.deleteDoc(f.F.doc(f.db, 'users', uid(), name, id));
      return idb.del(name, id);
    },
  };
}
export const farms = col('farms');
export const plots = col('plots');
export const analyses = col('analyses');
export const logs = col('logs'); // nhật ký vườn: tưới, bón phân, phun thuốc, thu hoạch thực tế

// Gom dữ liệu một lần cho các trang thống kê
export async function snapshot() {
  const [F, P, A, G] = await Promise.all([farms.list(), plots.list(), analyses.list(), logs.list()]);
  const farmById = Object.fromEntries(F.map((x) => [x.id, x])), plotById = Object.fromEntries(P.map((x) => [x.id, x]));
  return { farms: F, plots: P, analyses: A, logs: G, farmById, plotById };
}
