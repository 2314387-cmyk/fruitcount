// Router theo dấu # (chạy được trên Firebase Hosting và http.server, không cần cấu hình máy chủ).
const routes = [];
let notFound = null, guard = null, current = null;
export function route(pattern, handler, opts = {}) {
  const keys = []; const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '$');
  routes.push({ re, keys, handler, ...opts });
}
export const setNotFound = (h) => (notFound = h);
export const setGuard = (g) => (guard = g);
export const go = (path) => { if (location.hash !== '#' + path) location.hash = path; else resolve(); };
export const path = () => location.hash.replace(/^#/, '') || '/';
export async function resolve() {
  const p = path().split('?')[0];
  for (const r of routes) {
    const m = p.match(r.re);
    if (!m) continue;
    const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
    if (guard) { const redirect = guard(r, p); if (redirect) return go(redirect); }
    current?.cleanup?.(); current = { cleanup: null };
    const ret = await r.handler(params, new URLSearchParams(path().split('?')[1] || ''));
    if (typeof ret === 'function') current.cleanup = ret;
    return;
  }
  notFound?.();
}
export function start() { addEventListener('hashchange', resolve); resolve(); }
