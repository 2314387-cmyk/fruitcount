// Nhật ký vườn: ghi việc chăm sóc và thu hoạch thực tế; đối chiếu với sản lượng ước tính.
import { $, esc, toast, formDialog, confirmDialog } from '../core/dom.js';
import { num, d, kg, dayKey } from '../core/format.js';
import * as db from '../services/db.js';
import { CROPS, settings, saveSettings } from '../services/config.js';
import { yieldCheck } from '../services/stats.js';
import { cropIcon } from '../components/glyph.js';
import { downloadCsv } from '../services/report.js';

export const LOG_TYPES = {
  thu_hoach: { label: 'Thu hoạch', ic: '<path d="M4 20h16M6 20l2-9h8l2 9M9 11V7a3 3 0 0 1 6 0v4"/>' },
  tuoi: { label: 'Tưới nước', ic: '<path d="M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z"/>' },
  bon_phan: { label: 'Bón phân', ic: '<path d="M6 21V9l6-5 6 5v12zM10 21v-6h4v6"/>' },
  phun_thuoc: { label: 'Phun thuốc', ic: '<path d="M8 3h5v4H8zM10 7v3M6 10h9v11H6zM18 6l3-1M18 9h3M18 12l3 1"/>' },
  tia_canh: { label: 'Tỉa cành, tỉa quả', ic: '<circle cx="6" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M8.5 7.5 20 18M8.5 16.5 20 6"/>' },
  khac: { label: 'Việc khác', ic: '<circle cx="12" cy="12" r="8.5"/><path d="M8 12h8M12 8v8"/>' },
};
export const logIcon = (t) => `<svg viewBox="0 0 24 24" class="log-ic t-${t}" aria-hidden="true">${(LOG_TYPES[t] || LOG_TYPES.khac).ic}</svg>`;
const money = (v) => (v ? `${num(v)} đ` : '');

export async function addLog(S, preset = {}) {
  if (!S.plots.length) { toast('Hãy tạo vườn và lô trước khi ghi nhật ký.'); location.hash = '/farms'; return null; }
  const r = await formDialog({ title: preset.id ? 'Sửa nhật ký' : 'Ghi nhật ký', submit: 'Lưu', fields: [
    { name: 'date', label: 'Ngày', type: 'date', value: preset.date || dayKey(Date.now()), required: true },
    { name: 'plotId', label: 'Lô', type: 'select', value: preset.plotId || S.plots[0].id, options: S.plots.map((p) => ({ value: p.id, label: `${S.farmById[p.farmId]?.name || ''} › ${p.name}` })) },
    { name: 'type', label: 'Công việc', type: 'select', value: preset.type || 'thu_hoach', options: Object.entries(LOG_TYPES).map(([value, x]) => ({ value, label: x.label })) },
    { name: 'qtyKg', label: 'Sản lượng thu hoạch (kg)', type: 'number', step: '0.1', min: 0, value: preset.qtyKg, hint: 'Chỉ điền khi thu hoạch. Dùng để đối chiếu với sản lượng FruitCount ước tính.' },
    { name: 'fruits', label: 'Số quả thu hoạch (không bắt buộc)', type: 'number', min: 0, value: preset.fruits, hint: 'Có số quả và số kg thì FruitCount tính được khối lượng TB một quả thực tế.' },
    { name: 'cost', label: 'Chi phí (đồng)', type: 'number', min: 0, step: '1000', value: preset.cost },
    { name: 'note', label: 'Ghi chú', type: 'textarea', value: preset.note, placeholder: 'Ví dụ: NPK 16-16-8, 2 kg/cây' },
  ] });
  if (!r) return null;
  const rec = await db.logs.save({ ...preset, ...r, qtyKg: r.qtyKg === '' ? null : +r.qtyKg, fruits: r.fruits === '' ? null : +r.fruits, cost: r.cost === '' ? null : +r.cost, farmId: S.plotById[r.plotId]?.farmId || null });
  toast('Đã lưu nhật ký.', 'ok');
  if (rec.type === 'thu_hoach' && rec.qtyKg > 0 && rec.fruits > 0) {
    const crop = S.plotById[rec.plotId]?.crop, g = Math.round(rec.qtyKg * 1000 / rec.fruits);
    if (crop && g > 0 && g !== settings().weights[crop] && await confirmDialog(`Cập nhật khối lượng TB ${CROPS[crop]}?`, `Theo lần thu hoạch này, một quả nặng trung bình ${g} g (đang dùng ${settings().weights[crop]} g). Dùng số mới để ước tính sản lượng chính xác hơn?`, 'Cập nhật')) {
      saveSettings({ weights: { ...settings().weights, [crop]: g } }); toast(`Đã cập nhật: ${CROPS[crop]} ${g} g/quả.`, 'ok');
    }
  }
  return rec;
}

export async function journal(page, q) {
  const S = await db.snapshot();
  const st = { plot: q.get('plot') || '', type: '' };
  page.innerHTML = `
  <div class="page-actions"><div class="filters">
    <select id="jp" aria-label="Lô"><option value="">Tất cả lô</option>${S.plots.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select>
    <select id="jt" aria-label="Công việc"><option value="">Mọi công việc</option>${Object.entries(LOG_TYPES).map(([k, x]) => `<option value="${k}">${x.label}</option>`).join('')}</select></div>
    <div class="btn-row"><button class="btn ghost small" id="jcsv">Xuất CSV</button><button class="btn primary" id="jadd">Ghi nhật ký</button></div></div>
  <div class="journal"><section id="jlist"></section><aside id="jside"></aside></div>`;
  $('#jp').value = st.plot;
  const render = () => {
    const L = S.logs.filter((l) => (!st.plot || l.plotId === st.plot) && (!st.type || l.type === st.type)).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
    const checks = Object.fromEntries(yieldCheck(S).map((c) => [c.log.id, c]));
    let lastDay = '';
    $('#jlist').innerHTML = L.length ? `<ol class="timeline">${L.map((l) => {
      const p = S.plotById[l.plotId], c = checks[l.id]; const day = l.date !== lastDay ? `<li class="tl-day">${d(l.date)}</li>` : ''; lastDay = l.date;
      return `${day}<li class="tl-item t-${l.type}">${logIcon(l.type)}<div><p><b>${LOG_TYPES[l.type]?.label || l.type}</b> · ${p ? `${cropIcon(p.crop)} ${esc(p.name)}` : 'Lô đã xoá'}${l.qtyKg ? ` · <b>${num(l.qtyKg, 1)} kg</b>` : ''}${l.fruits ? ` · ${num(l.fruits)} quả` : ''}${l.cost ? ` · ${money(l.cost)}` : ''}</p>
        ${l.note ? `<p class="muted small">${esc(l.note)}</p>` : ''}
        ${c ? `<p class="cmp ${c.err == null ? '' : Math.abs(c.err) <= 0.15 ? 'good' : 'off'}">${c.est != null ? `FruitCount ước tính ${num(c.est, 1)} kg · sai số ${c.err > 0 ? '+' : ''}${Math.round(c.err * 100)}%` : c.e ? 'Chưa ước tính được cả lô: hãy nhập số cây cho lô.' : 'Không có lần đếm nào trong 10 ngày trước thu hoạch để đối chiếu.'}</p>` : ''}</div>
        <div class="tl-act"><button class="linkish small" data-e="${l.id}">Sửa</button> <button class="linkish small" data-x="${l.id}">Xoá</button></div></li>`; }).join('')}</ol>`
      : `<div class="empty-cta"><p>Chưa có nhật ký nào.</p><p class="muted">Ghi lại tưới, bón phân, phun thuốc và đặc biệt là <b>số kg thu hoạch thực tế</b> để FruitCount đối chiếu với sản lượng đã ước tính.</p></div>`;
    const harvest = L.filter((l) => l.type === 'thu_hoach').reduce((s, l) => s + (+l.qtyKg || 0), 0), cost = L.reduce((s, l) => s + (+l.cost || 0), 0);
    const C = Object.values(checks).filter((c) => c.err != null && (!st.plot || c.plot.id === st.plot));
    const mape = C.length ? C.reduce((s, c) => s + Math.abs(c.err), 0) / C.length : null;
    $('#jside').innerHTML = `<div class="panel"><h3>Tổng hợp</h3><dl class="meta"><dt>Đã thu hoạch</dt><dd><b>${kg(harvest * 1000)}</b></dd><dt>Chi phí ghi nhận</dt><dd>${cost ? money(cost) : '–'}</dd><dt>Số mục</dt><dd>${L.length}</dd></dl></div>
      <div class="panel"><h3>Độ chính xác ước tính</h3>${C.length ? `<p class="big-num">${Math.round(mape * 100)}%</p><p class="muted small">Sai số trung bình (MAPE) giữa sản lượng FruitCount ước tính và thực tế, qua ${C.length} lần thu hoạch. Càng thấp càng tốt.</p>`
        : '<p class="muted small">Ghi một lần thu hoạch (có số kg) cho lô đã được đếm trong 10 ngày trước đó và đã nhập số cây để xem sai số.</p>'}</div>`;
  };
  $('#jp').onchange = (e) => { st.plot = e.target.value; render(); };
  $('#jt').onchange = (e) => { st.type = e.target.value; render(); };
  $('#jadd').onclick = async () => { const r = await addLog(S, { plotId: st.plot || undefined }); if (r) { S.logs = await db.logs.list(); render(); } };
  $('#jlist').addEventListener('click', async (e) => {
    const ed = e.target.closest('[data-e]'), x = e.target.closest('[data-x]');
    if (ed) { const r = await addLog(S, S.logs.find((l) => l.id === ed.dataset.e)); if (r) { S.logs = await db.logs.list(); render(); } }
    if (x && await confirmDialog('Xoá mục nhật ký này?', 'Không hoàn tác được.')) { await db.logs.remove(x.dataset.x); S.logs = S.logs.filter((l) => l.id !== x.dataset.x); render(); }
  });
  $('#jcsv').onclick = () => downloadCsv(`nhat_ky_vuon_${dayKey(Date.now())}.csv`, ['ngay', 'vuon', 'lo', 'cong_viec', 'san_luong_kg', 'so_qua', 'chi_phi', 'ghi_chu'],
    S.logs.map((l) => [l.date, S.farmById[l.farmId]?.name || '', S.plotById[l.plotId]?.name || '', LOG_TYPES[l.type]?.label || l.type, l.qtyKg ?? '', l.fruits ?? '', l.cost ?? '', l.note || '']));
  render();
  if (q.get('type')) { const r = await addLog(S, { plotId: st.plot || undefined, type: q.get('type') }); if (r) { S.logs = await db.logs.list(); render(); } }
}
