import { $, $$, esc, toast, confirmDialog, formDialog } from '../core/dom.js';
import { num, pct, kg, dt } from '../core/format.js';
import * as db from '../services/db.js';
import { CROPS, RIPENESS, settings } from '../services/config.js';
import { sumTotal } from '../services/stats.js';
import { Viewer } from '../components/viewer.js';
import { glyph } from '../components/glyph.js';
import { printable, downloadCsv } from '../services/report.js';
import { go } from '../core/router.js';

export async function detail(page, { id }) {
  const [a, S] = await Promise.all([db.analyses.get(id), db.snapshot()]);
  if (!a) { page.innerHTML = '<div class="empty-cta"><p>Không tìm thấy lần phân tích này. Có thể nó đã bị xoá.</p><a class="btn ghost" href="#/history">Về lịch sử</a></div>'; return; }
  // hỗ trợ cả 2 dạng lưu: mảng (bản cũ, chỉ ở máy cục bộ) và object (bản mới, Firestore)
  const items = (a.dets || []).map((d, i) => Array.isArray(d) ? { id: i + 1, box: d.slice(0, 4), crop: d[4], ripeness: d[5], conf: d[6], stage: d[7] }
    : { id: i + 1, box: [d.x1, d.y1, d.x2, d.y2], crop: d.crop, ripeness: d.rip, conf: d.conf, stage: d.stage });
  const plot = S.plotById[a.plotId], farm = S.farmById[a.farmId];
  const w = settings().weights;
  page.innerHTML = `
  <nav class="crumbs"><a href="#/history">Lịch sử</a> › <span>${esc(a.fileName)}</span></nav>
  <div class="detail">
    <section><div id="viewer"></div>${a.kind === 'video' ? '<p class="muted small">Video: ảnh đại diện lấy từ một khung hình; danh sách quả bên phải là các quả duy nhất theo ID.</p>' : ''}
      <div class="tally big" id="tally"></div></section>
    <aside class="panel">
      <p class="big-count">${num(a.total)} <span>quả${a.kind === 'video' ? ', mỗi quả đếm một lần' : ''}</span></p>
      <dl class="meta">
        <dt>Lô</dt><dd>${plot ? `<a href="#/farms/${plot.farmId}">${esc(farm?.name || '')} › ${esc(plot.name)}</a>` : 'Chưa gắn lô'}</dd>
        <dt>Thời điểm</dt><dd>${dt(a.takenAt || a.createdAt)}</dd>
        <dt>Loại dữ liệu</dt><dd>${a.kind === 'video' ? `Video · ${num(a.video?.frames)} khung · ${a.video?.tracker}` : 'Ảnh'}</dd>
        <dt>Model</dt><dd>${esc(a.model || '–')} · ngưỡng ${a.conf ?? '–'}</dd>
        ${a.gps ? `<dt>Vị trí</dt><dd><a href="#/map?focus=${a.id}">${a.gps.lat}, ${a.gps.lng}</a></dd>` : ''}
        <dt>Ghi chú</dt><dd>${esc(a.note) || '<span class="muted">Không có</span>'}</dd>
      </dl>
      <table class="tbl"><thead><tr><th>Loại quả</th><th>Chín</th><th>Chưa chín</th><th>Hỏng</th><th>Tổng</th></tr></thead><tbody>
        ${Object.entries(a.summary || {}).map(([c, s]) => `<tr><td>${CROPS[c] || c}</td><td>${s.chin}</td><td>${s.chua_chin}</td><td>${s.hong}</td><td><b>${sumTotal(s)}</b></td></tr>`).join('')}</tbody></table>
      <p>Tỉ lệ chín <b>${pct(a.ripe, Object.values(a.summary || {}).reduce((t, s) => t + s.chin + s.chua_chin, 0))}</b> · Sản lượng quả chín ước tính <b>${kg(Object.entries(a.summary || {}).reduce((g, [c, s]) => g + s.chin * (w[c] || 0), 0))}</b></p>
      <div class="actions-col">
        <button class="btn ghost" id="edit">Sửa lô và ghi chú</button>
        <button class="btn ghost" id="rep">Xuất báo cáo</button>
        <button class="btn ghost" id="csv">Tải CSV</button>
        ${plot ? `<a class="btn ghost" href="#/analyze?plot=${plot.id}">Đếm lại lô này</a>` : ''}
        <button class="btn danger" id="del">Xoá</button>
      </div>
    </aside>
  </div>`;
  const V = new Viewer($('#viewer'));
  V.load(a.thumb, 'image'); V.set({ width: a.thumbW, height: a.thumbH }, items);
  const list = a.kind === 'video' ? (a.tracks || []).map((t) => (Array.isArray(t) ? { id: t[0], crop: t[1], ripeness: t[2] } : { id: t.id, crop: t.crop, ripeness: t.rip })) : items;
  $('#tally').innerHTML = list.map((d) => glyph(d.crop, d.ripeness, `Quả ${d.id}, ${CROPS[d.crop] || d.crop} ${RIPENESS[d.ripeness]}`, `data-id="${d.id}"`)).join('');
  if (a.kind !== 'video') {
    $('#tally').addEventListener('mouseover', (e) => { const s = e.target.closest('[data-id]'); if (s) { V.hover = +s.dataset.id; V.draw(); } });
    $('#tally').addEventListener('mouseleave', () => { V.hover = null; V.draw(); });
  }
  $('#del').onclick = async () => { if (await confirmDialog('Xoá lần phân tích này?', 'Kết quả và ảnh thu nhỏ sẽ bị xoá vĩnh viễn.')) { await db.analyses.remove(a.id); toast('Đã xoá.', 'ok'); go('/history'); } };
  $('#edit').onclick = async () => {
    const r = await formDialog({ title: 'Sửa lần phân tích', fields: [
      { name: 'plotId', label: 'Lô', type: 'select', value: a.plotId || '', options: [{ value: '', label: 'Không gắn lô' }, ...S.plots.map((p) => ({ value: p.id, label: `${S.farmById[p.farmId]?.name || ''} › ${p.name}` }))] },
      { name: 'takenAt', label: 'Thời điểm chụp', type: 'datetime-local', value: new Date(new Date(a.takenAt || a.createdAt).getTime() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16) },
      { name: 'note', label: 'Ghi chú', type: 'textarea', value: a.note || '' }] });
    if (!r) return;
    await db.analyses.save({ ...a, plotId: r.plotId || null, farmId: S.plotById[r.plotId]?.farmId || null, note: r.note, takenAt: r.takenAt ? new Date(r.takenAt).toISOString() : a.takenAt });
    toast('Đã lưu thay đổi.', 'ok'); detail(page, { id });
  };
  $('#csv').onclick = () => downloadCsv(a.fileName.replace(/\.[^.]+$/, '') + '_ket_qua.csv', ['so_thu_tu', 'loai_qua', 'do_chin', 'do_tin_cay'], list.map((d) => [V.num(d.id) ?? d.id, CROPS[d.crop] || d.crop, RIPENESS[d.ripeness], d.conf ?? '']).sort((x, y) => x[0] - y[0]));
  $('#rep').onclick = () => { try {
    const T = Object.values(a.summary || {}).reduce((t, s) => ({ chin: t.chin + s.chin, chua_chin: t.chua_chin + s.chua_chin, hong: t.hong + s.hong }), { chin: 0, chua_chin: 0, hong: 0 });
    const yg = Object.entries(a.summary || {}).reduce((g, [c, s]) => g + s.chin * (w[c] || 0), 0);
    printable('Báo cáo đếm quả', `${esc(a.fileName)} · ${esc(plot?.name || 'Không gắn lô')} · ${dt(a.takenAt || a.createdAt)}`, [
      { title: a.kind === 'video' ? 'Ảnh đại diện' : 'Ảnh đã đánh số từng quả', html: `<figure><img src="${V.snapshot(1600).url}" alt=""><figcaption>Số trên quả là số thứ tự đếm. Màu: cam là chín, xanh lá là chưa chín, tím mận là hỏng.</figcaption></figure>` },
      { title: 'Số lượng theo loại quả', html: page.querySelector('aside table').outerHTML },
      { title: 'Thông tin', html: `<table>${[...page.querySelectorAll('.meta dt')].map((x) => `<tr><td>${x.textContent}</td><td>${x.nextElementSibling.textContent}</td></tr>`).join('')}</table>` },
    ], { kpis: [['Tổng số quả', num(a.total)], ['Chín', num(T.chin)], ['Chưa chín', num(T.chua_chin)], ['Hỏng', num(T.hong)], ['Sản lượng quả chín', kg(yg)]] }); } catch (e) { toast(e.message, 'err'); } };
  return () => V.destroy();
}
