// Thống kê: tổng hợp, chuỗi theo ngày, xu hướng chín và dự báo ngày thu hoạch theo lô.
import { settings, HARVEST_TARGET } from './config.js';
import { dayKey } from '../core/format.js';

export function emptySum() { return { chin: 0, chua_chin: 0, hong: 0, chua_ro: 0 }; }
export function summarize(items) {
  const s = {};
  for (const d of items) { s[d.crop] ||= emptySum(); s[d.crop][d.ripeness] = (s[d.crop][d.ripeness] || 0) + 1; }
  return s;
}
export const sumTotal = (s) => s.chin + s.chua_chin + s.hong + s.chua_ro;
export function yieldG(summary) {
  const w = settings().weights;
  return Object.entries(summary || {}).reduce((g, [c, s]) => g + (s.chin || 0) * (w[c] || 0), 0);
}
export function totals(list) {
  const t = { analyses: list.length, fruits: 0, ...emptySum(), yieldG: 0, byCrop: {} };
  for (const a of list) for (const [c, s] of Object.entries(a.summary || {})) {
    t.byCrop[c] ||= emptySum();
    for (const k of Object.keys(emptySum())) { t[k] += s[k] || 0; t.byCrop[c][k] += s[k] || 0; }
  }
  t.fruits = sumTotal(t); t.yieldG = yieldG(t.byCrop);
  return t;
}
export function daily(list, days = 30) {
  const end = new Date(); end.setHours(0, 0, 0, 0);
  const out = [];
  for (let i = days - 1; i >= 0; i--) { const d = new Date(end); d.setDate(d.getDate() - i); out.push({ day: dayKey(d), ...emptySum(), n: 0 }); }
  const idx = Object.fromEntries(out.map((x, i) => [x.day, i]));
  for (const a of list) {
    const i = idx[dayKey(a.takenAt || a.createdAt)]; if (i == null) continue;
    out[i].n++; for (const s of Object.values(a.summary || {})) for (const k of Object.keys(emptySum())) out[i][k] += s[k] || 0;
  }
  return out;
}
// Hồi quy tuyến tính tỉ lệ chín theo thời gian cho từng lô → ngày dự kiến đạt ngưỡng thu hoạch.
export function plotTrends(list, plots) {
  const res = [];
  for (const p of plots) {
    // gộp các lần đếm cùng ngày (cộng dồn số quả) để mỗi ngày là một điểm
    const byDay = {};
    for (const a of list.filter((a) => a.plotId === p.id)) {
      const t = totals([a]); const k = dayKey(a.takenAt || a.createdAt);
      byDay[k] ||= { chin: 0, n: 0 }; byDay[k].chin += t.chin; byDay[k].n += t.chin + t.chua_chin;
    }
    const pts = Object.entries(byDay).filter(([, v]) => v.n).map(([k, v]) => ({ x: new Date(k + 'T12:00:00').getTime() / 864e5, y: v.chin / v.n, n: v.n })).sort((a, b) => a.x - b.x);
    if (!pts.length) { res.push({ plot: p, n: 0 }); continue; }
    const last = pts[pts.length - 1]; let slope = null, eta = null;
    if (pts.length >= 2) {
      const mx = pts.reduce((s, q) => s + q.x, 0) / pts.length, my = pts.reduce((s, q) => s + q.y, 0) / pts.length;
      const sxx = pts.reduce((s, q) => s + (q.x - mx) ** 2, 0);
      slope = sxx ? pts.reduce((s, q) => s + (q.x - mx) * (q.y - my), 0) / sxx : 0; // tỉ lệ chín tăng mỗi ngày
      if (last.y < HARVEST_TARGET && slope > 0.002) {
        const days = (HARVEST_TARGET - (my + slope * (last.x - mx))) / slope;
        if (days < 365) eta = new Date((last.x + days) * 864e5).toISOString();
      }
    }
    res.push({ plot: p, n: pts.length, ratio: last.y, slope, eta, ready: last.y >= HARVEST_TARGET, lastAt: new Date(last.x * 864e5).toISOString(), pts });
  }
  return res;
}

// Ước tính sản lượng cả lô theo phương pháp lấy mẫu:
// (tổng quả chín trong các lần đếm) / (tổng số cây được chụp) × số cây của lô × khối lượng TB một quả.
// Dùng các lần đếm trong `windowDays` ngày trước mốc `until`.
export function plotEstimate(S, plot, until = new Date().toISOString(), windowDays = 10) {
  const end = new Date(until).getTime() + 864e5, start = end - (windowDays + 1) * 864e5;
  const L = S.analyses.filter((a) => a.plotId === plot.id && (t => t >= start && t <= end)(new Date(a.takenAt || a.createdAt).getTime()));
  if (!L.length) return null;
  const ripe = L.reduce((s, a) => s + Object.values(a.summary || {}).reduce((x, v) => x + (v.chin || 0), 0), 0);
  const sampled = L.reduce((s, a) => s + (a.trees || 1), 0);
  const perTree = ripe / sampled, g = settings().weights[plot.crop] || 0;
  const trees = plot.trees || null;
  return { n: L.length, sampled, perTree, ripePerTree: perTree, kgPerTree: perTree * g / 1000, kgPlot: trees ? perTree * trees * g / 1000 : null, trees };
}
// Đối chiếu ước tính với thu hoạch thực tế (từ nhật ký)
export function yieldCheck(S) {
  return S.logs.filter((l) => l.type === 'thu_hoach' && l.qtyKg > 0).map((l) => {
    const plot = S.plotById[l.plotId]; if (!plot) return null;
    const e = plotEstimate(S, plot, l.date);
    const est = e?.kgPlot ?? null;
    return { log: l, plot, est, actual: +l.qtyKg, err: est != null ? (est - l.qtyKg) / l.qtyKg : null, e };
  }).filter(Boolean).sort((a, b) => b.log.date.localeCompare(a.log.date));
}
