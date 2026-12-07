import { CROPS, RIPENESS } from './config.js';
import { esc } from '../core/dom.js';

export function downloadCsv(filename, header, rows) {
  const csv = '﻿' + [header, ...rows].map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
export function detectionsCsv(name, items, isVideo, order = new Map()) {
  items = [...items].sort((a, b) => (order.get(a.id) || 0) - (order.get(b.id) || 0));
  const head = isVideo ? ['so_thu_tu', 'loai_qua', 'do_chin', 'giai_doan', 'so_khung', 'khung_dau', 'khung_cuoi', 'ty_le_dong_thuan']
    : ['so_thu_tu', 'loai_qua', 'do_chin', 'giai_doan', 'do_tin_cay', 'x1', 'y1', 'x2', 'y2', 'rong_px', 'cao_px'];
  const rows = items.map((d) => isVideo ? [order.get(d.id) ?? d.id, CROPS[d.crop] || d.crop, RIPENESS[d.ripeness], d.stage ?? '', d.frames, d.first, d.last, d.vote_share]
    : [order.get(d.id) ?? d.id, CROPS[d.crop] || d.crop, RIPENESS[d.ripeness], d.stage ?? '', d.conf, ...d.box, d.w, d.h]);
  downloadCsv(name.replace(/\.[^.]+$/, '') + '_ket_qua.csv', head, rows);
}
// Mở trang báo cáo có thể in / lưu PDF. sections: [{title, html}], opts.kpis: [[nhãn, giá trị]]
export function printable(title, subtitle, sections, opts = {}) {
  const w = window.open('', '_blank');
  if (!w) throw new Error('Trình duyệt đã chặn cửa sổ mới. Hãy cho phép cửa sổ bật lên để xuất báo cáo.');
  const kpis = opts.kpis?.length ? `<div class="kpis">${opts.kpis.map(([l, v]) => `<div><span>${esc(l)}</span><b>${v}</b></div>`).join('')}</div>` : '';
  w.document.write(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>${esc(title)}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;600;800&display=swap">
<style>
@page{size:A4;margin:14mm 12mm}
*{box-sizing:border-box}body{font:12.5px/1.55 "Be Vietnam Pro",system-ui,sans-serif;color:#17251C;margin:0;background:#E9EDE6;font-variant-numeric:tabular-nums}
.sheet{max-width:820px;margin:24px auto;background:#fff;padding:0 0 28px;box-shadow:0 2px 18px rgba(0,0,0,.08)}
.band{background:#17251C;color:#E9EDE6;padding:22px 32px;display:flex;justify-content:space-between;align-items:center;gap:16px}
.brand{display:flex;align-items:center;gap:10px;font-weight:800;font-size:15px}.brand svg{width:26px;height:26px}
.band h1{margin:0;font-size:22px;font-weight:800}.band p{margin:2px 0 0;color:#A9B8AC;font-size:12px}
.body{padding:22px 32px 0}
.kpis{display:grid;grid-template-columns:repeat(${opts.kpis?.length || 1},1fr);gap:10px;margin:0 0 18px}
.kpis div{border:1px solid #D5DDD1;border-radius:8px;padding:10px 12px}.kpis span{display:block;color:#5A6A5F;font-size:11px}.kpis b{font-size:20px;font-weight:800}
h2{font-size:14px;margin:22px 0 8px;padding-bottom:6px;border-bottom:2px solid #17251C}
table{border-collapse:collapse;width:100%;margin:4px 0}td,th{border-bottom:1px solid #DDE3DA;padding:6px 8px;text-align:right}
td:first-child,th:first-child{text-align:left}th{color:#5A6A5F;font-weight:600;font-size:11.5px;background:#F3F6F1}
tr:nth-child(even) td{background:#FAFBF9}
figure{margin:0}img{width:100%;border-radius:6px;display:block}figcaption{color:#5A6A5F;font-size:11px;margin-top:6px}
svg.chart{max-width:100%}.foot{padding:18px 32px 0;color:#7A887E;font-size:10.5px;border-top:1px solid #E3E8E0;margin:26px 32px 0}
.tools{max-width:820px;margin:16px auto 0;display:flex;justify-content:flex-end;gap:8px}
.tools button{font:inherit;padding:8px 14px;border-radius:6px;border:1px solid #17251C;background:#17251C;color:#fff;cursor:pointer}
@media print{body{background:#fff}.sheet{box-shadow:none;margin:0;max-width:none}.tools{display:none}h2{break-after:avoid}table,figure,svg,.kpis{break-inside:avoid}
  .band{-webkit-print-color-adjust:exact;print-color-adjust:exact}th,tr:nth-child(even) td{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
</style></head><body>
<div class="tools"><button onclick="print()">In hoặc lưu PDF</button></div>
<div class="sheet"><header class="band"><div><div class="brand"><svg viewBox="0 0 32 32"><circle cx="16" cy="18" r="11" fill="#E46A1B"/><path d="M16 7c2-4 6-4 8-3-2 3-5 4-8 3z" fill="#5E8F2E"/></svg>FruitCount</div></div>
<div style="text-align:right"><h1>${esc(title)}</h1><p>${subtitle}</p></div></header>
<div class="body">${kpis}${sections.map((s) => `<h2>${esc(s.title)}</h2>${s.html}`).join('')}</div>
<p class="foot">Tạo bởi FruitCount lúc ${new Date().toLocaleString('vi-VN')}. Sản lượng ước tính = số quả chín × khối lượng trung bình một quả; sai số phụ thuộc độ chính xác của model và mức che khuất.</p></div>
</body></html>`);
  w.document.close();
}
