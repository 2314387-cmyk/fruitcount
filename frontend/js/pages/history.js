import { $, esc, toast, confirmDialog, skeleton } from '../core/dom.js';
import { num, pct, kg, dt, dayKey, shortName } from '../core/format.js';
import { media } from '../services/media.js';
import { combo, initCombo } from '../components/combo.js';
import * as db from '../services/db.js';
import { CROPS } from '../services/config.js';
import { totals } from '../services/stats.js';
import { downloadCsv } from '../services/report.js';

export async function history(page, q) {
  page.innerHTML = skeleton('list');
  const S = await db.snapshot();
  const farmItems = S.farms.map((f) => ({ value: f.id, label: f.name, sub: [f.address, `${S.plots.filter((p) => p.farmId === f.id).length} lô`].filter(Boolean).join(' · ') }));
  const state = { q: '', farm: q.get('farm') || '', plot: q.get('plot') || '', crop: '', from: '', to: '', view: 'table', sel: new Set() };
  page.innerHTML = `
  <div class="filters">
    <input type="search" id="fq" placeholder="Tìm theo tên tệp hoặc ghi chú" aria-label="Tìm kiếm">
    ${combo({ id: 'ff', items: farmItems, value: state.farm, all: 'Tất cả vườn', placeholder: 'Tìm vườn…', label: 'Vườn' })}
    <select id="fp" aria-label="Lô"><option value="">Tất cả lô</option></select>
    <select id="fc" aria-label="Loại quả"><option value="">Mọi loại quả</option>${Object.entries(CROPS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
    <label class="date">Từ <input type="date" id="fd1"></label><label class="date">Đến <input type="date" id="fd2"></label>
    <div class="seg" role="group" aria-label="Kiểu xem"><button data-v="table" aria-pressed="true">Bảng</button><button data-v="grid" aria-pressed="false">Lưới ảnh</button></div>
  </div>
  <div class="filter-sum" id="fsum"></div>
  <div id="list"></div>
  <div class="bulk" id="bulk" hidden><span id="bulkN"></span><button class="btn ghost small" id="bulkCsv">Xuất CSV</button><button class="btn danger small" id="bulkDel">Chuyển vào thùng rác</button><button class="btn ghost small" id="bulkClear">Bỏ chọn</button></div>`;
  initCombo(page.querySelector('.filters'), farmItems, { all: 'Tất cả vườn' });
  const fillPlots = () => { $('#fp').innerHTML = '<option value="">Tất cả lô</option>' + S.plots.filter((p) => !state.farm || p.farmId === state.farm).map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join(''); $('#fp').value = state.plot; };
  fillPlots();
  const filtered = () => S.analyses.filter((a) => {
    const t = dayKey(a.takenAt || a.createdAt);
    return (!state.q || `${a.fileName} ${a.note || ''}`.toLowerCase().includes(state.q))
      && (!state.farm || a.farmId === state.farm) && (!state.plot || a.plotId === state.plot)
      && (!state.crop || a.summary?.[state.crop]) && (!state.from || t >= state.from) && (!state.to || t <= state.to);
  });
  function render() {
    const L = filtered(), t = totals(L);
    $('#fsum').innerHTML = `${num(L.length)} lần phân tích · ${num(t.fruits)} quả · ${pct(t.chin, t.chin + t.chua_chin)} chín · ${kg(t.yieldG)} quả chín ước tính`;
    if (!L.length) { $('#list').innerHTML = `<div class="empty-cta"><p>${S.analyses.length ? 'Không có kết quả khớp bộ lọc.' : 'Chưa có lần phân tích nào được lưu.'}</p>${S.analyses.length ? '' : '<a class="btn primary" href="#/analyze">Phân tích ngay</a>'}</div>`; return bulk(); }
    const rip = (a) => { const x = totals([a]); return pct(x.chin, x.chin + x.chua_chin); };
    $('#list').innerHTML = state.view === 'grid'
      ? `<div class="h-grid">${L.map((a) => `<a class="h-card" href="#/analysis/${a.id}" title="${esc(a.fileName)}"><img src="${a.thumb}" alt="" loading="lazy"><span><span class="hc-l1"><b>${num(a.total)} quả</b> · ${rip(a)} chín</span>${rbar(a)}<small>${esc(S.plotById[a.plotId]?.name || 'Chưa gắn lô')} · ${dt(a.takenAt || a.createdAt)}</small></span></a>`).join('')}</div>`
      : `<div class="tbl-wrap"><table class="tbl hist"><thead><tr><th><input type="checkbox" id="all" aria-label="Chọn tất cả"></th><th></th><th>Tệp</th><th>Lô</th><th>Thời điểm</th><th>Quả</th><th>Chín</th><th>Sản lượng</th></tr></thead><tbody>
        ${L.map((a) => `<tr><td><input type="checkbox" data-s="${a.id}" ${state.sel.has(a.id) ? 'checked' : ''} aria-label="Chọn ${esc(a.fileName)}"></td>
          <td><img class="mini" src="${a.thumb}" alt="" loading="lazy"></td>
          <td class="fn-cell"><a class="fn" href="#/analysis/${a.id}" title="${esc(a.fileName)}">${esc(shortName(a.fileName, 42))}</a>${a.kind === 'video' ? ' <span class="tag">video</span>' : ''}${a.sample ? ' <span class="tag">mẫu</span>' : ''}</td>
          <td>${esc(S.plotById[a.plotId]?.name || '–')}</td><td>${dt(a.takenAt || a.createdAt)}</td><td>${num(a.total)}</td><td>${rip(a)}</td><td>${kg(a.yieldG || 0)}</td></tr>`).join('')}</tbody></table></div>`;
    bulk();
  }
  function bulk() { $('#bulk').hidden = !state.sel.size; $('#bulkN').textContent = `Đã chọn ${state.sel.size}`; }
  $('#fq').oninput = (e) => { state.q = e.target.value.trim().toLowerCase(); render(); };
  $('#ff').onchange = (e) => { state.farm = e.target.value; state.plot = ''; fillPlots(); render(); };
  $('#fp').onchange = (e) => { state.plot = e.target.value; render(); };
  $('#fc').onchange = (e) => { state.crop = e.target.value; render(); };
  $('#fd1').onchange = (e) => { state.from = e.target.value; render(); };
  $('#fd2').onchange = (e) => { state.to = e.target.value; render(); };
  page.querySelectorAll('.filters .seg button').forEach((b) => (b.onclick = () => { state.view = b.dataset.v; page.querySelectorAll('.filters .seg button').forEach((x) => x.setAttribute('aria-pressed', x === b)); render(); }));
  $('#list').addEventListener('change', (e) => {
    if (e.target.id === 'all') { filtered().forEach((a) => (e.target.checked ? state.sel.add(a.id) : state.sel.delete(a.id))); render(); return; }
    const id = e.target.dataset.s; if (!id) return; e.target.checked ? state.sel.add(id) : state.sel.delete(id); bulk();
  });
  $('#bulkClear').onclick = () => { state.sel.clear(); render(); };
  $('#bulkCsv').onclick = () => exportCsv(S.analyses.filter((a) => state.sel.has(a.id)), S);
  $('#bulkDel').onclick = async () => {
    if (!(await confirmDialog(`Chuyển ${state.sel.size} lần phân tích vào thùng rác?`, `Khôi phục được trong ${db.TRASH_DAYS} ngày.`, 'Chuyển vào thùng rác'))) return;
    for (const id of state.sel) await db.analyses.trash(id);
    S.analyses = S.analyses.filter((a) => !state.sel.has(a.id)); toast(`Đã chuyển ${state.sel.size} lần phân tích vào thùng rác.`, 'ok', 6000); state.sel.clear(); render();
  };
  render();
}
function rbar(a) { const t = totals([a]), n = t.chin + t.chua_chin + t.hong || 1;
  return `<i class="rbar"><i class="s-chin" style="width:${t.chin / n * 100}%"></i><i class="s-chua_chin" style="width:${t.chua_chin / n * 100}%"></i><i class="s-hong" style="width:${t.hong / n * 100}%"></i></i>`; }
export function exportCsv(list, S) {
  const rows = [];
  for (const a of list) for (const [c, s] of Object.entries(a.summary || {})) rows.push([a.takenAt || a.createdAt, a.fileName, S.farmById[a.farmId]?.name || '', S.plotById[a.plotId]?.name || '', CROPS[c] || c, s.chin, s.chua_chin, s.hong, s.chin + s.chua_chin + s.hong + (s.chua_ro || 0), a.model || '', a.note || '']);
  downloadCsv(`lich_su_phan_tich_${new Date().toISOString().slice(0, 10)}.csv`, ['thoi_diem', 'tep', 'vuon', 'lo', 'loai_qua', 'chin', 'chua_chin', 'hong', 'tong', 'model', 'ghi_chu'], rows);
}
