import { CROPS, RIPENESS, ripeName } from './config.js';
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
  const rows = items.map((d) => isVideo ? [order.get(d.id) ?? d.id, CROPS[d.crop] || d.crop, ripeName(d.crop, d.ripeness), d.stage ?? '', d.frames, d.first, d.last, d.vote_share]
    : [order.get(d.id) ?? d.id, CROPS[d.crop] || d.crop, ripeName(d.crop, d.ripeness), d.stage ?? '', d.conf, ...d.box, d.w, d.h]);
  downloadCsv(name.replace(/\.[^.]+$/, '') + '_ket_qua.csv', head, rows);
}
export function reportHtml(title, subtitle, sections, opts = {}) {
  const now = new Date(), code = `FC-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
  const K = opts.kpis || [], D = opts.dist;
  const dn = D ? (D.chin + D.chua_chin + D.hong) || 1 : 1;
  const dist = D ? `<div class="dist"><div class="dist-bar"><i style="width:${D.chin / dn * 100}%;background:#E8731E"></i><i style="width:${D.chua_chin / dn * 100}%;background:#5E9E35"></i><i style="width:${D.hong / dn * 100}%;background:#8E3D60"></i></div>
    <div class="dist-key"><span><i style="background:#E8731E"></i>Chín ${Math.round(D.chin / dn * 100)}%</span><span><i style="background:#5E9E35"></i>Chưa chín ${Math.round(D.chua_chin / dn * 100)}%</span><span><i style="background:#8E3D60"></i>Hỏng ${Math.round(D.hong / dn * 100)}%</span></div></div>` : '';
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>${esc(title)}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700;800&display=swap">
<style>
@page{size:A4;margin:12mm 11mm}
*{box-sizing:border-box}html{background:#DDE3DA}
body{font:12.5px/1.55 "Be Vietnam Pro",system-ui,sans-serif;color:#15241B;margin:0;font-variant-numeric:tabular-nums}
.sheet{max-width:840px;margin:22px auto;background:#fff;box-shadow:0 10px 40px -12px rgba(10,30,18,.35);border-radius:6px;overflow:hidden}
.cover{position:relative;padding:26px 34px 22px;color:#fff;background:radial-gradient(520px 220px at 100% 0,rgba(255,170,90,.38),transparent 65%),linear-gradient(120deg,#0F2E1E 0%,#1B4A2F 55%,#2D6A3E 100%)}
.cover .top{display:flex;justify-content:space-between;align-items:center;font-size:11px;color:#BFD6C6;letter-spacing:.04em}
.brand{display:flex;align-items:center;gap:8px;font-weight:800;font-size:14px;color:#fff;letter-spacing:0}.brand svg{width:24px;height:24px}
.cover h1{margin:18px 0 4px;font-size:26px;font-weight:800;letter-spacing:-.01em}
.cover p{margin:0;color:#D6E6DA;font-size:12.5px;max-width:640px;overflow-wrap:anywhere}
.cover .meta{display:flex;gap:18px;margin-top:14px;font-size:11px;color:#BFD6C6}.cover .meta b{color:#fff;font-weight:600}
.body{padding:22px 34px 8px}
.kpis{display:grid;grid-template-columns:repeat(${Math.min(K.length || 1, 5)},1fr);gap:10px;margin:0 0 14px}
.kpi{position:relative;border:1px solid #DCE4DA;border-radius:10px;padding:12px 12px 10px;overflow:hidden;background:#FBFCFA}
.kpi::before{content:'';position:absolute;left:0;right:0;top:0;height:3px;background:var(--c)}
.kpi span{display:block;color:#5B6B60;font-size:10.5px;font-weight:600;text-transform:uppercase;letter-spacing:.04em}
.kpi b{display:block;font-size:21px;font-weight:800;margin-top:2px;letter-spacing:-.01em}
.dist{margin:4px 0 6px}.dist-bar{display:flex;height:12px;border-radius:999px;overflow:hidden;background:#EEF2EC}.dist-bar i{display:block;height:100%}
.dist-key{display:flex;gap:16px;margin-top:6px;font-size:11px;color:#45564B}.dist-key i{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:5px;vertical-align:-1px}
h2{display:flex;align-items:center;gap:10px;font-size:14.5px;margin:24px 0 10px;color:#0F2E1E}
h2 .n{display:inline-grid;place-items:center;min-width:26px;height:26px;border-radius:8px;background:#0F2E1E;color:#FFC48A;font-size:11.5px;font-weight:800}
h2::after{content:'';flex:1;height:1px;background:#DCE4DA}
table{border-collapse:separate;border-spacing:0;width:100%;margin:2px 0;table-layout:auto;border:1px solid #DCE4DA;border-radius:10px;overflow:hidden}
td,th{padding:7px 10px;text-align:right;border-bottom:1px solid #E7ECE5;max-width:280px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
tr:last-child td{border-bottom:0}
td:first-child,th:first-child{text-align:left}
th{color:#40523F;font-weight:700;font-size:10.5px;text-transform:uppercase;letter-spacing:.04em;background:#F0F4EE}
tr:nth-child(even) td{background:#FAFBF9}
td b{color:#0F2E1E}
figure{margin:0;border:1px solid #DCE4DA;border-radius:10px;overflow:hidden;background:#0B1510}
img{width:100%;display:block}figcaption{color:#5B6B60;font-size:11px;padding:8px 12px;background:#fff;border-top:1px solid #DCE4DA}
svg.chart{max-width:100%}.chartbox{border:1px solid #DCE4DA;border-radius:10px;padding:10px 12px}
.sign{display:grid;grid-template-columns:1fr 1fr;gap:30px;margin:34px 0 6px;text-align:center;font-size:12px}
.sign b{display:block;margin-bottom:56px}.sign span{color:#7A887E;font-size:11px}
.foot{display:flex;justify-content:space-between;gap:16px;padding:12px 34px;margin-top:18px;color:#7A887E;font-size:10.5px;border-top:1px solid #E3E8E0;background:#F7F9F6}
@media print{html,body{background:#fff}.sheet{box-shadow:none;margin:0;max-width:none;border-radius:0}h2{break-after:avoid}table,figure,svg,.kpis,.sign,.chartbox{break-inside:avoid}
  .cover,.kpi::before,th,tr:nth-child(even) td,.dist-bar i,h2 .n,.foot,figure{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
</style></head><body><div class="sheet">
<header class="cover"><div class="top"><div class="brand"><svg viewBox="0 0 32 32"><circle cx="16" cy="18" r="11" fill="#F08A3C"/><path d="M16 7c2-4 6-4 8-3-2 3-5 4-8 3z" fill="#8CCB5C"/></svg>FruitCount</div><span>MÃ BÁO CÁO ${code}</span></div>
<h1>${esc(title)}</h1><p>${subtitle}</p>
<div class="meta"><span>Ngày lập <b>${now.toLocaleDateString('vi-VN')}</b></span><span>Giờ <b>${now.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</b></span>${opts.by ? `<span>Người lập <b>${esc(opts.by)}</b></span>` : ''}</div></header>
<div class="body">
${K.length ? `<div class="kpis">${K.map(([l, v], i) => `<div class="kpi" style="--c:${['linear-gradient(90deg,#FFB347,#E4512C)', 'linear-gradient(90deg,#B6E07A,#4FB06C)', 'linear-gradient(90deg,#FFD66B,#E9A21F)', 'linear-gradient(90deg,#E58BB0,#9B3F6B)', 'linear-gradient(90deg,#8FC3F0,#3D7CC9)'][i % 5]}"><span>${esc(l)}</span><b>${v}</b></div>`).join('')}</div>` : ''}
${dist}
${sections.map((s, i) => `<h2><span class="n">${String(i + 1).padStart(2, '0')}</span>${esc(s.title)}</h2>${s.html}`).join('')}
${opts.sign === false ? '' : `<div class="sign"><div><b>Người lập báo cáo</b><span>(Ký, ghi rõ họ tên)</span></div><div><b>Xác nhận của chủ vườn</b><span>(Ký, ghi rõ họ tên)</span></div></div>`}
</div>
<footer class="foot"><span>FruitCount · Báo cáo tạo tự động</span><span>${now.toLocaleString('vi-VN')}</span></footer>
</div></body></html>`;
}

export function printable(title, subtitle, sections, opts = {}) {
  const html = reportHtml(title, subtitle, sections, opts);
  const d = document.createElement('dialog'); d.className = 'rp-dlg';
  d.innerHTML = `<div class="rp-head"><div class="rp-t"><b>${esc(title)}</b><small>Xem trước báo cáo</small></div>
    <div class="rp-tools"><button type="button" class="btn ghost small" data-a="html">Tải HTML</button><button type="button" class="btn primary small" data-a="print">In / Lưu PDF</button>
    <button type="button" class="rp-x" data-a="close" aria-label="Đóng">×</button></div></div>
    <div class="rp-body"><div class="rp-load"><span></span></div><iframe title="Xem trước báo cáo"></iframe></div>`;
  document.body.append(d); d.showModal();
  const f = d.querySelector('iframe'); f.srcdoc = html;
  f.onload = () => d.querySelector('.rp-load')?.remove();
  d.addEventListener('click', (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'close' || e.target === d) d.close();
    if (a === 'print') f.contentWindow.print();
    if (a === 'html') { const l = document.createElement('a'); l.href = URL.createObjectURL(new Blob([html], { type: 'text/html' })); l.download = `${title.replace(/\s+/g, '_')}_${new Date().toISOString().slice(0, 10)}.html`; l.click(); setTimeout(() => URL.revokeObjectURL(l.href), 3000); }
  });
  d.addEventListener('close', () => d.remove());
}
