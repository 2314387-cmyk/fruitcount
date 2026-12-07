// Báo cáo theo khoảng thời gian, vườn, lô; xuất CSV và bản in PDF.
import { $, esc, toast } from '../core/dom.js';
import { num, pct, kg, d, dayKey } from '../core/format.js';
import * as db from '../services/db.js';
import { CROPS, HARVEST_TARGET, settings } from '../services/config.js';
import { totals, daily, plotTrends, sumTotal, yieldCheck } from '../services/stats.js';
import { stackedBars, trendLine, donut } from '../components/charts.js';
import { printable } from '../services/report.js';
import { exportCsv } from './history.js';

export async function reports(page) {
  const S = await db.snapshot();
  const today = dayKey(Date.now()), monthAgo = dayKey(Date.now() - 29 * 864e5);
  page.innerHTML = `
  <div class="filters">
    <label class="date">Từ <input type="date" id="d1" value="${monthAgo}"></label><label class="date">Đến <input type="date" id="d2" value="${today}"></label>
    <select id="rf" aria-label="Vườn"><option value="">Tất cả vườn</option>${S.farms.map((f) => `<option value="${f.id}">${esc(f.name)}</option>`).join('')}</select>
    <div class="btn-row"><button class="btn ghost small" data-r="7">7 ngày</button><button class="btn ghost small" data-r="30">30 ngày</button><button class="btn ghost small" data-r="90">90 ngày</button></div>
    <span class="grow"></span><button class="btn ghost small" id="csv">Xuất CSV</button><button class="btn primary small" id="pdf">Xuất báo cáo PDF</button>
  </div><div id="out"></div>`;
  const pick = () => {
    const a = $('#d1').value, b = $('#d2').value, f = $('#rf').value;
    return S.analyses.filter((x) => { const t = dayKey(x.takenAt || x.createdAt); return (!a || t >= a) && (!b || t <= b) && (!f || x.farmId === f); });
  };
  const render = () => {
    const L = pick(), t = totals(L), days = Math.max(1, Math.round((new Date($('#d2').value) - new Date($('#d1').value)) / 864e5) + 1);
    const plots = S.plots.filter((p) => !$('#rf').value || p.farmId === $('#rf').value), T = plotTrends(L, plots);
    const w = settings().weights;
    $('#out').innerHTML = !L.length ? '<div class="empty-cta"><p>Không có lần phân tích nào trong khoảng này.</p></div>' : `
    <section class="kpis">
      <div class="kpi"><span>Lần phân tích</span><b>${num(t.analyses)}</b></div><div class="kpi"><span>Quả đã đếm</span><b>${num(t.fruits)}</b></div>
      <div class="kpi"><span>Tỉ lệ chín</span><b>${pct(t.chin, t.chin + t.chua_chin)}</b></div><div class="kpi"><span>Sản lượng quả chín ước tính</span><b>${kg(t.yieldG)}</b></div>
    </section>
    <section class="dash-grid">
      <div class="panel span2" id="rChart"><div class="panel-head"><h3>Theo ngày</h3><div class="key"><span class="k-chin">Chín</span><span class="k-chua_chin">Chưa chín</span><span class="k-hong">Hỏng</span></div></div>${stackedBars(daily(L, Math.min(days, 120)))}</div>
      <div class="panel"><h3>Theo loại quả</h3><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Loại</th><th>Chín</th><th>Chưa chín</th><th>Hỏng</th><th>KL TB</th><th>Sản lượng</th></tr></thead><tbody>
        ${Object.entries(t.byCrop).map(([c, s]) => `<tr><td>${CROPS[c] || c}</td><td>${num(s.chin)}</td><td>${num(s.chua_chin)}</td><td>${num(s.hong)}</td><td>${w[c] || '–'} g</td><td><b>${kg(s.chin * (w[c] || 0))}</b></td></tr>`).join('')}</tbody></table></div>
        <div class="donut-wrap">${donut([{ key: 'chin', label: 'Chín', value: t.chin }, { key: 'chua_chin', label: 'Chưa chín', value: t.chua_chin }, { key: 'hong', label: 'Hỏng', value: t.hong }], { size: 120, label: num(t.fruits), sub: 'quả' })}</div></div>
    </section>
    <h3 class="sec-title">Theo lô và dự báo thu hoạch</h3>
    <p class="muted small">Dự báo dùng hồi quy tuyến tính tỉ lệ chín theo ngày của từng lô, ước tính ngày đạt ${HARVEST_TARGET * 100}% quả chín. Cần ít nhất hai lần đếm ở hai ngày khác nhau; càng nhiều lần đếm dự báo càng tin cậy.</p>
    <div class="tbl-wrap"><table class="tbl" id="plotTbl"><thead><tr><th>Lô</th><th>Vườn</th><th>Số lần đếm</th><th>Quả</th><th>Tỉ lệ chín gần nhất</th><th>Tốc độ chín</th><th>Dự báo</th></tr></thead><tbody>
      ${T.filter((x) => x.n).map((x) => { const tt = totals(L.filter((a) => a.plotId === x.plot.id)); return `<tr><td>${esc(x.plot.name)}</td><td>${esc(S.farmById[x.plot.farmId]?.name || '')}</td><td>${x.n}</td><td>${num(tt.fruits)}</td><td>${Math.round(x.ratio * 100)}%</td><td>${x.slope != null ? `${(x.slope * 100).toFixed(1)}%/ngày` : '–'}</td><td>${x.ready ? '<span class="tag ok">Nên thu hoạch</span>' : x.eta ? d(x.eta) : '–'}</td></tr>`; }).join('') || '<tr><td colspan="7" class="muted">Chưa có lần đếm nào gắn lô trong khoảng này.</td></tr>'}</tbody></table></div>
    ${(() => { const C = yieldCheck(S).filter((c) => (!$('#rf').value || c.plot.farmId === $('#rf').value) && c.log.date >= $('#d1').value && c.log.date <= $('#d2').value);
      const E = C.filter((c) => c.err != null); const mape = E.length ? E.reduce((s, c) => s + Math.abs(c.err), 0) / E.length : null;
      return `<h3 class="sec-title">Đối chiếu sản lượng: ước tính và thực tế</h3><p class="muted small">Thực tế lấy từ Nhật ký vườn (mục Thu hoạch). Ước tính dùng các lần đếm trong 10 ngày trước ngày thu hoạch.${mape != null ? ` Sai số trung bình (MAPE): <b>${Math.round(mape * 100)}%</b>.` : ''}</p>
      <div class="tbl-wrap"><table class="tbl" id="cmpTbl"><thead><tr><th>Ngày thu hoạch</th><th>Lô</th><th>Ước tính</th><th>Thực tế</th><th>Sai số</th></tr></thead><tbody>
      ${C.map((c) => `<tr><td>${d(c.log.date)}</td><td>${esc(c.plot.name)}</td><td>${c.est != null ? num(c.est, 1) + ' kg' : '–'}</td><td>${num(c.actual, 1)} kg</td><td>${c.err != null ? `${c.err > 0 ? '+' : ''}${Math.round(c.err * 100)}%` : '–'}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">Chưa có lần thu hoạch nào được ghi trong khoảng này. <a href="#/journal">Ghi nhật ký</a></td></tr>'}</tbody></table></div>`; })()}
    <div class="trend-grid">${T.filter((x) => x.n >= 2).map((x) => `<div class="panel"><h4>${esc(x.plot.name)}</h4>${trendLine(x.pts, { target: HARVEST_TARGET, eta: x.eta })}</div>`).join('')}</div>`;
    return { L, t, T };
  };
  ['#d1', '#d2', '#rf'].forEach((s) => ($(s).onchange = render));
  page.querySelectorAll('[data-r]').forEach((b) => (b.onclick = () => { $('#d1').value = dayKey(Date.now() - (+b.dataset.r - 1) * 864e5); $('#d2').value = today; render(); }));
  $('#csv').onclick = () => exportCsv(pick(), S);
  $('#pdf').onclick = () => {
    const { L, t, T } = render(); if (!L.length) return toast('Không có dữ liệu để xuất.');
    const f = S.farmById[$('#rf').value];
    try {
      printable('Báo cáo sản lượng và độ chín', `${f ? esc(f.name) + ' · ' : ''}${d($('#d1').value)} – ${d($('#d2').value)}`, [
        { title: 'Tổng quan', html: `<table><tr><td>Khoảng thời gian</td><td>${d($('#d1').value)} – ${d($('#d2').value)}</td></tr><tr><td>Lần phân tích</td><td>${num(t.analyses)}</td></tr><tr><td>Quả đã đếm</td><td>${num(t.fruits)}</td></tr><tr><td>Chín / chưa chín / hỏng</td><td>${num(t.chin)} / ${num(t.chua_chin)} / ${num(t.hong)}</td></tr><tr><td>Tỉ lệ chín</td><td>${pct(t.chin, t.chin + t.chua_chin)}</td></tr><tr><td>Sản lượng quả chín ước tính</td><td><b>${kg(t.yieldG)}</b></td></tr></table>` },
        { title: 'Theo ngày', html: $('#rChart svg').outerHTML.replace(/class="s-chin"/g, 'fill="#E46A1B"').replace(/class="s-chua_chin"/g, 'fill="#5E8F2E"').replace(/class="s-hong"/g, 'fill="#7A3B52"').replace(/class="grid"/g, 'stroke="#ddd"').replace(/class="ax"/g, 'font-size="10" fill="#555"') },
        { title: 'Theo loại quả', html: $('#out .dash-grid .panel:nth-child(2) table').outerHTML },
        { title: 'Theo lô và dự báo thu hoạch', html: $('#plotTbl').outerHTML.replace(/<span class="tag ok">([^<]+)<\/span>/g, '<b>$1</b>') },
        { title: 'Đối chiếu sản lượng ước tính và thực tế', html: $('#cmpTbl').outerHTML },
        { title: 'Danh sách lần phân tích', html: `<table><tr><th>Thời điểm</th><th>Lô</th><th>Tệp</th><th>Quả</th><th>Chín</th></tr>${L.map((a) => `<tr><td>${new Date(a.takenAt || a.createdAt).toLocaleString('vi-VN')}</td><td>${esc(S.plotById[a.plotId]?.name || '–')}</td><td>${esc(a.fileName)}</td><td>${a.total}</td><td>${a.ripe}</td></tr>`).join('')}</table>` },
      ], { kpis: [['Lần phân tích', num(t.analyses)], ['Quả đã đếm', num(t.fruits)], ['Tỉ lệ chín', pct(t.chin, t.chin + t.chua_chin)], ['Quả hỏng', num(t.hong)], ['Sản lượng quả chín', kg(t.yieldG)]] });
    } catch (e) { toast(e.message, 'err'); }
  };
  render();
}
