// Nhắc việc tự động, tính từ dữ liệu (không cần máy chủ).
import { plotTrends, totals } from './stats.js';
import { HARVEST_TARGET } from './config.js';
import { d } from '../core/format.js';

export function alerts(S) {
  const out = []; const now = Date.now();
  for (const t of plotTrends(S.analyses, S.plots)) {
    const p = t.plot, farm = S.farmById[p.farmId]?.name || '';
    const harvested = S.logs.some((l) => l.plotId === p.id && l.type === 'thu_hoach' && t.lastAt && l.date >= t.lastAt.slice(0, 10));
    if (t.ready && !harvested) out.push({ level: 'high', plotId: p.id, title: `${p.name} nên thu hoạch`, text: `${Math.round(t.ratio * 100)}% quả chín (ngưỡng ${HARVEST_TARGET * 100}%). ${farm}`, href: `#/journal?plot=${p.id}&type=thu_hoach` });
    else if (t.eta && new Date(t.eta) - now < 4 * 864e5) out.push({ level: 'mid', plotId: p.id, title: `${p.name} sắp đến ngày thu hoạch`, text: `Dự kiến đạt ${HARVEST_TARGET * 100}% chín vào ${d(t.eta)}. ${farm}`, href: `#/farms/${p.farmId}` });
    const last = S.analyses.find((a) => a.plotId === p.id);
    const age = last ? (now - new Date(last.takenAt || last.createdAt)) / 864e5 : null;
    if (age == null) out.push({ level: 'low', plotId: p.id, title: `${p.name} chưa được đếm lần nào`, text: 'Đếm lô định kỳ để có dự báo thu hoạch.', href: `#/analyze?plot=${p.id}` });
    else if (age > 7) out.push({ level: 'low', plotId: p.id, title: `${p.name} đã ${Math.floor(age)} ngày chưa đếm`, text: 'Nên đếm lại 3–7 ngày một lần trong mùa chín.', href: `#/analyze?plot=${p.id}` });
    const recent = S.analyses.filter((a) => a.plotId === p.id).slice(0, 3); const tt = totals(recent);
    if (tt.fruits >= 20 && tt.hong / tt.fruits > 0.1) out.push({ level: 'mid', plotId: p.id, title: `${p.name} có nhiều quả hỏng`, text: `${Math.round(tt.hong / tt.fruits * 100)}% quả hỏng trong 3 lần đếm gần nhất. Kiểm tra sâu bệnh.`, href: `#/history?plot=${p.id}` });
  }
  const rank = { high: 0, mid: 1, low: 2 };
  return out.sort((a, b) => rank[a.level] - rank[b.level]);
}
