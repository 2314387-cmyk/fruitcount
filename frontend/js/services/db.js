import { firebase } from './firebase.js';
import { idb } from './idb.js';
import { current, authMode } from './auth.js';
import { media } from './media.js';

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
    async live() { return (await this.list()).filter((x) => !x.deletedAt); },
    async trashed() { return (await this.list()).filter((x) => x.deletedAt); },
    async trash(id, extra = {}) { const x = await this.get(id); if (x) await this.save({ ...x, ...extra, deletedAt: new Date().toISOString() }); },
    async restore(id) { const x = await this.get(id); if (x) { const { deletedAt, trashedWith, ...rest } = x; await this.save(rest); } },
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
export const logs = col('logs');

export async function snapshot() {
  if (!purged) { purged = true; purgeTrash().catch(() => {}); }
  const [F, P, A, G] = await Promise.all([farms.live(), plots.live(), analyses.live(), logs.live()]);
  const farmById = Object.fromEntries(F.map((x) => [x.id, x])), plotById = Object.fromEntries(P.map((x) => [x.id, x]));
  return { farms: F, plots: P, analyses: A, logs: G, farmById, plotById };
}

export const TRASH_DAYS = 30;
let purged = false;
export async function purgeTrash() {
  const lim = Date.now() - TRASH_DAYS * 864e5;
  for (const c of [analyses, logs, plots, farms]) for (const x of await c.trashed()) if (new Date(x.deletedAt).getTime() < lim) { await c.remove(x.id); if (c === analyses) await media.del(x.id); }
}
