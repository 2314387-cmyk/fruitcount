// Quản lý vườn và lô.
import { $, esc, toast, formDialog, confirmDialog } from '../core/dom.js';
import { num, pct, d, ago } from '../core/format.js';
import * as db from '../services/db.js';
import { CROPS, HARVEST_TARGET } from '../services/config.js';
import { plotTrends, totals, plotEstimate } from '../services/stats.js';
import { addLog, logIcon, LOG_TYPES } from './journal.js';
import { kg } from '../core/format.js';
import { cropIcon } from '../components/glyph.js';
import { fruitArt } from '../components/fruit-art.js';
import { trendLine } from '../components/charts.js';
import { go } from '../core/router.js';

const farmFields = (f = {}) => [
  { name: 'name', label: 'Tên vườn', value: f.name, required: true, placeholder: 'Ví dụ: Vườn hồng Đà Lạt' },
  { name: 'address', label: 'Địa chỉ', value: f.address, placeholder: 'Xã, huyện, tỉnh' },
  { name: 'areaHa', label: 'Diện tích (ha)', type: 'number', step: '0.01', min: 0, value: f.areaHa },
  { name: 'lat', label: 'Vĩ độ', type: 'number', step: 'any', value: f.lat, hint: 'Không bắt buộc. Bấm "Dùng vị trí hiện tại" ở trang vườn để điền tự động.' },
  { name: 'lng', label: 'Kinh độ', type: 'number', step: 'any', value: f.lng },
];
const plotFields = (p = {}, farms = []) => [
  ...(farms.length ? [{ name: 'farmId', label: 'Thuộc vườn', type: 'select', value: p.farmId, options: farms.map((f) => ({ value: f.id, label: f.name })) }] : []),
  { name: 'name', label: 'Tên lô', value: p.name, required: true, placeholder: 'Ví dụ: Lô A1' },
  { name: 'crop', label: 'Loại cây', type: 'select', value: p.crop || 'hong', options: Object.entries(CROPS).map(([value, label]) => ({ value, label })) },
  { name: 'areaM2', label: 'Diện tích (m²)', type: 'number', min: 0, value: p.areaM2 },
  { name: 'trees', label: 'Số cây / số luống', type: 'number', min: 0, value: p.trees, hint: 'Dùng để quy đổi sản lượng cả lô từ số quả trung bình mỗi cây.' },
  { name: 'plantedAt', label: 'Ngày trồng', type: 'date', value: p.plantedAt },
  { name: 'note', label: 'Ghi chú', type: 'textarea', value: p.note },
];
const numOr = (v) => (v === '' || v == null ? null : +v);

export async function farmsPage(page, q) {
  const S = await db.snapshot(); const trends = Object.fromEntries(plotTrends(S.analyses, S.plots).map((t) => [t.plot.id, t]));
  page.innerHTML = `
  ${q.get('welcome') ? '<section class="panel welcome"><h3>Tài khoản đã sẵn sàng.</h3><p>Bước tiếp theo: tạo vườn, rồi chia vườn thành các lô theo loại cây. Mỗi lần đếm gắn vào một lô để FruitCount theo dõi tỉ lệ chín và dự báo ngày thu hoạch.</p></section>' : ''}
  <div class="page-actions"><p class="muted">${num(S.farms.length)} vườn · ${num(S.plots.length)} lô</p><button class="btn primary" id="addFarm">Thêm vườn</button></div>
  <div id="farms">${S.farms.length ? S.farms.map((f) => farmCard(f, S, trends)).join('') : '<div class="empty-cta"><p>Chưa có vườn nào.</p><p class="muted">Một vườn gồm nhiều lô. Ví dụ: vườn "Đà Lạt" có lô "Hồng A1" và lô "Dâu nhà kính 2".</p></div>'}</div>`;
  $('#addFarm').onclick = async () => {
    const r = await formDialog({ title: 'Thêm vườn', fields: farmFields(), submit: 'Tạo vườn' }); if (!r) return;
    const f = await db.farms.save({ ...r, areaHa: numOr(r.areaHa), lat: numOr(r.lat), lng: numOr(r.lng) });
    toast(`Đã tạo vườn ${f.name}. Thêm lô cho vườn này.`, 'ok'); go(`/farms/${f.id}`);
  };
  $('#farms').addEventListener('click', (e) => { const b = e.target.closest('[data-addplot]'); if (b) addPlot(b.dataset.addplot, S, () => farmsPage(page, new URLSearchParams())); });
}
function plotCard(p, S, t) {
  const last = S.analyses.find((a) => a.plotId === p.id);
  const status = t?.ready ? '<span class="tag ok">Nên thu hoạch</span>' : t?.eta ? `<span class="tag">Dự kiến ${d(t.eta)}</span>` : last ? '<span class="tag">Cần thêm lần đếm</span>' : '<span class="tag">Chưa đếm</span>';
  const r = t?.n ? t.ratio : null;
  return `<article class="plot-card c-${p.crop}">
    <div class="pc-art" aria-hidden="true">${fruitArt[p.crop]?.(r != null && r >= 0.5 ? 'chin' : 'xanh') || ''}</div>
    <div class="pc-body">
      <div class="pc-top"><h4><a href="#/farms/${p.farmId}">${esc(p.name)}</a></h4>${status}</div>
      <p class="muted small">${CROPS[p.crop] || ''}${p.areaM2 ? ` · ${num(p.areaM2)} m²` : ''}${p.trees ? ` · ${num(p.trees)} cây` : ''}</p>
      <div class="pc-ratio"><div class="meter2" role="img" aria-label="${r != null ? Math.round(r * 100) + '% chín' : 'chưa có số liệu'}"><i style="width:${(r ?? 0) * 100}%"></i><b style="left:${HARVEST_TARGET * 100}%"></b></div><span>${r != null ? Math.round(r * 100) + '% chín' : '–'}</span></div>
      <p class="muted small">${last ? `Đếm gần nhất ${ago(last.takenAt || last.createdAt)}` : 'Chưa có lần đếm nào'}</p>
      <div class="btn-row"><a class="btn primary small" href="#/analyze?plot=${p.id}">Đếm</a><a class="btn ghost small" href="#/history?plot=${p.id}">Lịch sử</a></div>
    </div></article>`;
}
function farmCard(f, S, trends) {
  const P = S.plots.filter((p) => p.farmId === f.id), t = totals(S.analyses.filter((a) => a.farmId === f.id));
  const ready = P.filter((p) => trends[p.id]?.ready).length;
  return `<section class="farm2">
    <header class="farm2-head"><div><h3><a href="#/farms/${f.id}">${esc(f.name)}</a></h3>
      <p class="muted small">${esc(f.address || 'Chưa có địa chỉ')}${f.areaHa ? ` · ${f.areaHa} ha` : ''}</p></div>
      <dl class="farm2-stats"><div><dt>Lô</dt><dd>${P.length}</dd></div><div><dt>Quả đã đếm</dt><dd>${num(t.fruits)}</dd></div><div><dt>Tỉ lệ chín</dt><dd>${pct(t.chin, t.chin + t.chua_chin)}</dd></div><div><dt>Nên thu hoạch</dt><dd>${ready} lô</dd></div></dl>
      <div class="btn-row"><button class="btn ghost small" data-addplot="${f.id}">Thêm lô</button><a class="btn ghost small" href="#/farms/${f.id}">Chi tiết vườn</a></div></header>
    ${P.length ? `<div class="plot-grid">${P.map((p) => plotCard(p, S, trends[p.id])).join('')}</div>` : '<p class="empty-note">Vườn chưa có lô. Bấm "Thêm lô" để chia vườn theo loại cây.</p>'}</section>`;
}
async function addPlot(farmId, S, done, p = {}) {
  const r = await formDialog({ title: p.id ? 'Sửa lô' : 'Thêm lô', fields: plotFields({ farmId, ...p }, S.farms), submit: p.id ? 'Lưu' : 'Tạo lô' }); if (!r) return;
  await db.plots.save({ ...p, ...r, farmId: r.farmId || farmId, areaM2: numOr(r.areaM2), trees: numOr(r.trees) });
  toast(p.id ? 'Đã lưu lô.' : `Đã tạo lô ${r.name}.`, 'ok'); done();
}

export async function farmDetail(page, { id }) {
  const S = await db.snapshot(); const f = S.farmById[id];
  if (!f) { page.innerHTML = '<div class="empty-cta"><p>Không tìm thấy vườn.</p><a class="btn ghost" href="#/farms">Về danh sách vườn</a></div>'; return; }
  const P = S.plots.filter((p) => p.farmId === id); const T = plotTrends(S.analyses, P);
  const reload = () => farmDetail(page, { id });
  page.innerHTML = `
  <nav class="crumbs"><a href="#/farms">Vườn và lô</a> › <span>${esc(f.name)}</span></nav>
  <div class="page-actions"><div><h2>${esc(f.name)}</h2><p class="muted">${esc(f.address || 'Chưa có địa chỉ')}${f.areaHa ? ` · ${f.areaHa} ha` : ''}${f.lat ? ` · ${f.lat}, ${f.lng}` : ''}</p></div>
    <div class="btn-row"><button class="btn ghost small" id="geo">Dùng vị trí hiện tại</button><button class="btn ghost small" id="editF">Sửa vườn</button><button class="btn danger small" id="delF">Xoá vườn</button><button class="btn primary small" id="addP">Thêm lô</button></div></div>
  <div class="plots">${T.map((t) => { const p = t.plot; const n = S.analyses.filter((a) => a.plotId === p.id).length; const tt = totals(S.analyses.filter((a) => a.plotId === p.id));
    return `<section class="panel plot"><div class="panel-head"><h3>${cropIcon(p.crop)} ${esc(p.name)}</h3><div class="btn-row"><a class="btn primary small" href="#/analyze?plot=${p.id}">Đếm lô này</a><button class="btn ghost small" data-edit="${p.id}">Sửa</button><button class="btn ghost small" data-del="${p.id}">Xoá</button></div></div>
      <p class="muted small">${CROPS[p.crop] || ''}${p.areaM2 ? ` · ${num(p.areaM2)} m²` : ''}${p.trees ? ` · ${num(p.trees)} cây` : ''}${p.plantedAt ? ` · trồng ${d(p.plantedAt)}` : ''} · ${n} lần đếm · <a href="#/history?plot=${p.id}">xem lịch sử</a></p>
      ${t.n ? `<div class="plot-stats"><div><span>Tỉ lệ chín</span><b>${Math.round(t.ratio * 100)}%</b></div><div><span>Tốc độ chín</span><b>${t.slope != null ? `${t.slope >= 0 ? '+' : ''}${(t.slope * 100).toFixed(1)}%/ngày` : '–'}</b></div>
        <div><span>Thu hoạch</span><b>${t.ready ? 'Nên thu hoạch' : t.eta ? `~ ${d(t.eta)}` : '–'}</b></div><div><span>Quả đã đếm</span><b>${num(tt.fruits)}</b></div></div>
        ${trendLine(t.pts, { target: HARVEST_TARGET, eta: t.eta })}` : '<p class="empty-note">Chưa có lần đếm nào cho lô này.</p>'}
      ${(() => { const e = plotEstimate(S, p); return e ? `<p class="est">Ước tính hiện tại: <b>${num(e.ripePerTree, 1)} quả chín/cây</b>${e.kgPlot != null ? ` · cả lô khoảng <b>${kg(e.kgPlot * 1000)}</b> quả chín` : ' · <span class="muted">nhập số cây của lô để quy ra sản lượng cả lô</span>'} <span class="muted small">(${e.n} lần đếm, ${e.sampled} cây mẫu trong 10 ngày)</span></p>` : ''; })()}
      ${(() => { const L = S.logs.filter((l) => l.plotId === p.id).slice(0, 3); return `<div class="plot-logs"><div class="panel-head"><h4>Nhật ký gần đây</h4><button class="linkish small" data-log="${p.id}">Ghi nhật ký</button></div>${L.length ? `<ul>${L.map((l) => `<li>${logIcon(l.type)}<span>${d(l.date)} · ${LOG_TYPES[l.type]?.label}${l.qtyKg ? ` · ${num(l.qtyKg, 1)} kg` : ''}${l.note ? ` · <span class="muted">${esc(l.note)}</span>` : ''}</span></li>`).join('')}</ul>` : '<p class="muted small">Chưa có.</p>'}</div>`; })()}
      ${p.note ? `<p class="small">${esc(p.note)}</p>` : ''}</section>`; }).join('') || '<div class="empty-cta"><p>Vườn chưa có lô.</p></div>'}</div>`;
  $('#addP').onclick = () => addPlot(id, S, reload);
  $('#editF').onclick = async () => { const r = await formDialog({ title: 'Sửa vườn', fields: farmFields(f) }); if (!r) return; await db.farms.save({ ...f, ...r, areaHa: numOr(r.areaHa), lat: numOr(r.lat), lng: numOr(r.lng) }); toast('Đã lưu vườn.', 'ok'); reload(); };
  $('#delF').onclick = async () => {
    if (!(await confirmDialog(`Xoá vườn ${f.name}?`, `${P.length} lô của vườn cũng bị xoá. Các lần phân tích vẫn giữ trong lịch sử nhưng không còn gắn lô.`))) return;
    for (const p of P) await db.plots.remove(p.id); await db.farms.remove(f.id); toast('Đã xoá vườn.', 'ok'); go('/farms');
  };
  $('#geo').onclick = () => {
    if (!navigator.geolocation) return toast('Trình duyệt không hỗ trợ định vị.', 'err');
    navigator.geolocation.getCurrentPosition(async (pos) => { await db.farms.save({ ...f, lat: +pos.coords.latitude.toFixed(6), lng: +pos.coords.longitude.toFixed(6) }); toast('Đã lưu vị trí vườn.', 'ok'); reload(); },
      () => toast('Không lấy được vị trí. Hãy cho phép trình duyệt truy cập vị trí.', 'err'), { enableHighAccuracy: true, timeout: 10000 });
  };
  page.querySelector('.plots').addEventListener('click', async (e) => {
    const lg = e.target.closest('[data-log]'); if (lg) { if (await addLog(S, { plotId: lg.dataset.log })) reload(); return; }
    const ed = e.target.closest('[data-edit]'), de = e.target.closest('[data-del]');
    if (ed) addPlot(id, S, reload, S.plotById[ed.dataset.edit]);
    if (de) { const p = S.plotById[de.dataset.del]; if (await confirmDialog(`Xoá lô ${p.name}?`, 'Các lần phân tích của lô vẫn giữ trong lịch sử nhưng không còn gắn lô.')) { await db.plots.remove(p.id); toast('Đã xoá lô.', 'ok'); reload(); } }
  });
}
