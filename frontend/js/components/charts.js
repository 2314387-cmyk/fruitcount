// Biểu đồ SVG tự vẽ (không phụ thuộc thư viện ngoài, chạy cả khi mất mạng).
import { num } from '../core/format.js';
const KEYS = [['chin', 'Chín'], ['chua_chin', 'Chưa chín'], ['hong', 'Hỏng']];
const niceMax = (v) => { if (v <= 5) return 5; const p = 10 ** Math.floor(Math.log10(v)); return Math.ceil(v / p) * p; };

// Cột chồng theo ngày
export function stackedBars(data, { height = 200 } = {}) {
  const W = 640, H = height, L = 36, B = 22, T = 8, n = data.length;
  const max = niceMax(Math.max(1, ...data.map((d) => d.chin + d.chua_chin + d.hong)));
  const bw = (W - L) / n, y = (v) => T + (H - T - B) * (1 - v / max);
  const ticks = [0, max / 2, max];
  let g = ticks.map((t) => `<line class="grid" x1="${L}" x2="${W}" y1="${y(t)}" y2="${y(t)}"/><text class="ax" x="${L - 6}" y="${y(t) + 4}" text-anchor="end">${num(t)}</text>`).join('');
  data.forEach((d, i) => {
    let acc = 0; const x = L + i * bw + bw * 0.18, w = bw * 0.64;
    for (const [k, lab] of KEYS) {
      const v = d[k]; if (!v) continue;
      g += `<rect class="s-${k}" x="${x}" y="${y(acc + v)}" width="${w}" height="${y(acc) - y(acc + v)}" rx="1.5"><title>${d.day.slice(8, 10)}/${d.day.slice(5, 7)}: ${lab} ${num(v)}</title></rect>`;
      acc += v;
    }
    const st = Math.ceil(n / 8); if ((i % st === 0 && n - 1 - i >= st / 2) || i === n - 1) g += `<text class="ax" x="${i === n - 1 ? W : x + w / 2}" y="${H - 6}" text-anchor="${i === n - 1 ? 'end' : 'middle'}">${d.day.slice(8, 10)}/${d.day.slice(5, 7)}</text>`;
  });
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Số quả theo ngày">${g}</svg>`;
}

// Vòng tròn tỉ lệ
export function donut(parts, { size = 150, label = '', sub = '' } = {}) {
  const tot = parts.reduce((s, p) => s + p.value, 0); const R = 60, C = 2 * Math.PI * R; let off = 0;
  const arcs = tot ? parts.filter((p) => p.value).map((p) => {
    const len = (p.value / tot) * C; const s = `<circle class="s-${p.key}" r="${R}" cx="75" cy="75" fill="none" stroke-width="18" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-off}" transform="rotate(-90 75 75)"><title>${p.label}: ${num(p.value)}</title></circle>`;
    off += len; return s; }).join('') : `<circle r="${R}" cx="75" cy="75" fill="none" stroke-width="18" class="s-empty"/>`;
  return `<svg class="donut" viewBox="0 0 150 150" width="${size}" height="${size}" role="img" aria-label="${label} ${sub}">${arcs}
    <text x="75" y="74" text-anchor="middle" class="d-big">${label}</text><text x="75" y="94" text-anchor="middle" class="d-sub">${sub}</text></svg>`;
}

// Đường xu hướng tỉ lệ chín (0..1) theo thời gian + vạch ngưỡng + điểm dự báo
export function trendLine(pts, { target = 0.8, eta = null, height = 140 } = {}) {
  const W = 420, H = height, L = 34, B = 20, T = 8;
  if (!pts?.length) return '';
  const xs = pts.map((p) => p.x); let x0 = Math.min(...xs), x1 = Math.max(...xs);
  const etaX = eta ? new Date(eta).getTime() / 864e5 : null; if (etaX) x1 = Math.max(x1, etaX);
  if (x1 - x0 < 1) { x0 -= 1; x1 += 1; }
  const X = (x) => L + (W - L - 8) * (x - x0) / (x1 - x0), Y = (v) => T + (H - T - B) * (1 - v);
  let g = [0, .5, 1].map((t) => `<line class="grid" x1="${L}" x2="${W}" y1="${Y(t)}" y2="${Y(t)}"/><text class="ax" x="${L - 5}" y="${Y(t) + 4}" text-anchor="end">${t * 100}%</text>`).join('');
  g += `<line class="target" x1="${L}" x2="${W}" y1="${Y(target)}" y2="${Y(target)}"><title>Ngưỡng thu hoạch ${target * 100}%</title></line>`;
  g += `<polyline class="ln" pathLength="1" points="${pts.map((p) => `${X(p.x)},${Y(p.y)}`).join(' ')}"/>`;
  g += pts.map((p) => `<circle class="pt" cx="${X(p.x)}" cy="${Y(p.y)}" r="3.5"><title>${new Date(p.x * 864e5).toLocaleDateString('vi-VN')}: ${Math.round(p.y * 100)}% chín</title></circle>`).join('');
  if (etaX) { const l = pts[pts.length - 1]; g += `<line class="fc" x1="${X(l.x)}" y1="${Y(l.y)}" x2="${X(etaX)}" y2="${Y(target)}"/><circle class="pt fc-pt" cx="${X(etaX)}" cy="${Y(target)}" r="4"><title>Dự kiến đạt ${target * 100}% chín: ${new Date(eta).toLocaleDateString('vi-VN')}</title></circle>`; }
  g += `<text class="ax" x="${L}" y="${H - 4}">${new Date(x0 * 864e5).toLocaleDateString('vi-VN')}</text><text class="ax" x="${W}" y="${H - 4}" text-anchor="end">${new Date(x1 * 864e5).toLocaleDateString('vi-VN')}</text>`;
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Xu hướng tỉ lệ chín">${g}</svg>`;
}

export function spark(series, { w = 300, h = 60 } = {}) {
  if (!series.length) return '';
  const mx = Math.max(1, ...series.map((t) => t[1])), last = series[series.length - 1][0] || 1;
  const pts = series.map(([f, n]) => `${(f / last * w).toFixed(1)},${(h - 2 - n / mx * (h - 6)).toFixed(1)}`);
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="Số quả thấy được theo khung"><path class="area" d="M0,${h}L${pts.join('L')}L${w},${h}Z"/><path class="ln" d="M${pts.join('L')}"/></svg>`;
}
