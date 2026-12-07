export const nf = new Intl.NumberFormat('vi-VN');
export const num = (n, d = 0) => (n == null || isNaN(n) ? '–' : new Intl.NumberFormat('vi-VN', { maximumFractionDigits: d, minimumFractionDigits: d }).format(n));
export const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '–');
export const kg = (g) => (g >= 1e6 ? `${num(g / 1e6, 2)} tấn` : `${num(g / 1000, g < 10000 ? 2 : 1)} kg`);
export const dt = (iso) => (iso ? new Date(iso).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }) : '–');
export const d = (iso) => (iso ? new Date(iso).toLocaleDateString('vi-VN') : '–');
// ngày theo giờ địa phương (YYYY-MM-DD)
export const dayKey = (iso) => { const x = new Date(iso); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
export function ago(iso) {
  const s = (Date.now() - new Date(iso)) / 1000;
  if (s < 60) return 'vừa xong'; if (s < 3600) return `${Math.floor(s / 60)} phút trước`;
  if (s < 86400) return `${Math.floor(s / 3600)} giờ trước`; if (s < 86400 * 30) return `${Math.floor(s / 86400)} ngày trước`;
  return d(iso);
}
