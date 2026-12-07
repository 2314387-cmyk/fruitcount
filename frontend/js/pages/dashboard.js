import { esc, skeleton } from '../core/dom.js';
import { num, pct, kg, ago, d } from '../core/format.js';
import * as db from '../services/db.js';
import { CROPS, HARVEST_TARGET, settings } from '../services/config.js';
import { totals, daily, plotTrends, sumTotal } from '../services/stats.js';
import { alerts } from '../services/alerts.js';
import { stackedBars, donut } from '../components/charts.js';
import { fruitArt } from '../components/fruit-art.js';
import { current } from '../services/auth.js';
import { openSearch } from '../components/search.js';

const ripeBar = (s) => { const n = s.chin + s.chua_chin + s.hong || 1; return `<div class="rbar" role="img" aria-label="${s.chin} chín, ${s.chua_chin} chưa chín, ${s.hong} hỏng"><i class="s-chin" style="width:${s.chin / n * 100}%"></i><i class="s-chua_chin" style="width:${s.chua_chin / n * 100}%"></i><i class="s-hong" style="width:${s.hong / n * 100}%"></i></div>`; };

export async function dashboard(page) {
  page.innerHTML = skeleton();
  const S = await db.snapshot();
  const since = Date.now() - 30 * 864e5;
  const recent = S.analyses.filter((a) => new Date(a.takenAt || a.createdAt) >= since);
  const t = totals(recent), all = totals(S.analyses), A = alerts(S);
  const trends = plotTrends(S.analyses, S.plots).filter((x) => x.n);
  const u = current(); const hour = new Date().getHours();
  const hello = hour < 11 ? 'Chào buổi sáng' : hour < 14 ? 'Chào buổi trưa' : hour < 18 ? 'Chào buổi chiều' : 'Chào buổi tối';
  const crops = [...new Set([...S.plots.map((p) => p.crop), ...Object.keys(t.byCrop)])]; if (!crops.length) crops.push('hong', 'cacao', 'dau');
  const w = settings().weights;
  const days = new Set(S.analyses.filter((a) => a.plotId).map((a) => a.plotId + (a.takenAt || a.createdAt).slice(0, 10)));
  const steps = [
    [S.farms.length > 0, 'Tạo vườn', 'Tên, địa chỉ, vị trí vườn.', '#/farms', 'Tạo vườn'],
    [S.plots.length > 0, 'Chia lô', 'Mỗi lô một loại cây, nhập số cây.', '#/farms', 'Thêm lô'],
    [S.analyses.length > 0, 'Đếm lần đầu', 'Tải ảnh hoặc video của lô.', '#/analyze', 'Phân tích'],
    [days.size >= 2, 'Đếm lần hai', 'Ngày khác, để có dự báo thu hoạch.', '#/analyze', 'Đếm tiếp'],
    [S.logs.some((l) => l.type === 'thu_hoach'), 'Ghi thu hoạch', 'Số kg thực tế để đối chiếu.', '#/journal', 'Ghi nhật ký'],
  ];
  const doneN = steps.filter(([ok]) => ok).length, nextI = steps.findIndex(([ok]) => !ok);
  page.innerHTML = `
  <section class="hero">
    <div class="hero-text"><h2>${hello}, ${esc(u.name.split(' ').slice(-1)[0])}.</h2>
      <p class="muted">${S.analyses.length ? `Lần đếm gần nhất ${ago(S.analyses[0].createdAt)}. Số liệu tính trong 30 ngày qua.` : 'Bắt đầu bằng việc tạo vườn và phân tích một ảnh.'}${A.length ? ` Có <a href="#" id="openBell">${A.length} việc cần chú ý</a>.` : ''}</p>
      <button class="hero-search" type="button" id="heroSearch"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg><span>Tìm vườn, lô, lần phân tích, nhật ký…</span><kbd>Ctrl K</kbd></button>
      <div class="hero-chips" aria-label="Tìm nhanh theo loại quả">${Object.entries(CROPS).map(([k, l]) => `<button type="button" class="hchip c-${k}" data-q="${esc(l)}">${l}</button>`).join('')}${S.farms.length ? `<button type="button" class="hchip" data-q="" data-scope="farm">Tất cả vườn (${S.farms.length})</button>` : ''}</div>
      <div class="btn-row"><a class="btn primary" href="#/analyze">Phân tích mới</a><a class="btn ghost" href="#/journal">Ghi nhật ký</a></div></div>
    <div class="crop-cards">${crops.map((c) => { const s = t.byCrop[c] || { chin: 0, chua_chin: 0, hong: 0, chua_ro: 0 }; const n = sumTotal(s);
      return `<a class="crop-card c-${c}" href="#/history"><div class="cc-art" aria-hidden="true">${fruitArt[c]?.('xanh') || ''}${fruitArt[c]?.('chin') || ''}</div>
        <div class="cc-body"><h3>${CROPS[c] || c}</h3><p class="cc-num"><b>${num(n)}</b> quả</p>${ripeBar(s)}
        <p class="small muted">${n ? `${pct(s.chin, s.chin + s.chua_chin)} chín · ${kg(s.chin * (w[c] || 0))}` : 'Chưa đếm trong 30 ngày'}</p></div></a>`; }).join('')}</div>
  </section>
  ${nextI >= 0 ? `<section class="setup" aria-label="Các bước thiết lập">
    <div class="setup-head"><h3>Thiết lập FruitCount</h3><span class="muted small">${doneN} trên ${steps.length} bước</span></div>
    <div class="setup-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${steps.length}" aria-valuenow="${doneN}"><i style="width:${doneN / steps.length * 100}%"></i></div>
    <ol class="setup-steps">${steps.map(([ok, t, sub, h, cta], i) => `<li class="${ok ? 'done' : i === nextI ? 'next' : ''}">
      <span class="st-n" aria-hidden="true">${ok ? '<svg viewBox="0 0 20 20"><path d="M5 10.5 8.5 14 15 7"/></svg>' : i + 1}</span>
      <div><b>${t}</b><small>${sub}</small>${ok ? '<em>Đã xong</em>' : i === nextI ? `<a class="btn primary small" href="${h}">${cta}</a>` : ''}</div></li>`).join('')}</ol></section>` : ''}
  <section class="kpis">
    <div class="kpi"><span>Quả đã đếm</span><b>${num(t.fruits)}</b><small>${num(t.analyses)} lần phân tích</small></div>
    <div class="kpi"><span>Tỉ lệ chín</span><b>${pct(t.chin, t.chin + t.chua_chin)}</b><small>${num(t.chin)} chín · ${num(t.chua_chin)} chưa chín</small></div>
    <div class="kpi"><span>Quả chín, quy ra kg</span><b>${kg(t.yieldG)}</b><small>trong các ảnh đã đếm</small></div>
    <div class="kpi"><span>Quả hỏng</span><b>${num(t.hong)}</b><small>${pct(t.hong, t.fruits)} tổng số quả</small></div>
  </section>
  <section class="dash-grid">
    <div class="panel span2"><div class="panel-head"><h3>Số quả đếm được theo ngày</h3><div class="key"><span class="k-chin">Chín</span><span class="k-chua_chin">Chưa chín</span><span class="k-hong">Hỏng</span></div></div>
      ${t.fruits ? stackedBars(daily(S.analyses, 30)) : '<p class="empty-note">Chưa có lần đếm nào trong 30 ngày qua.</p>'}</div>
    <div class="panel"><div class="panel-head"><h3>Việc cần làm</h3><span class="muted small">${A.length || ''}</span></div>
      ${A.length ? `<ul class="todo">${A.slice(0, 5).map((a) => `<li class="lv-${a.level}"><a href="${a.href}"><b>${esc(a.title)}</b><span>${esc(a.text)}</span></a></li>`).join('')}</ul>` : '<p class="empty-note">Không có việc cần chú ý.</p>'}</div>
    <div class="panel"><div class="panel-head"><h3>Dự báo thu hoạch</h3><a href="#/reports" class="small-link">Báo cáo</a></div>
      ${trends.length ? `<ul class="harvest">${trends.sort((a, b) => (b.ready - a.ready) || (a.eta || '9').localeCompare(b.eta || '9')).slice(0, 6).map((x) => `<li class="${x.ready ? 'ready' : ''}"><b>${esc(x.plot.name)}</b><span>${Math.round(x.ratio * 100)}% chín · ${x.ready ? 'nên thu hoạch' : x.eta ? `đạt ${HARVEST_TARGET * 100}% khoảng ${d(x.eta)}` : 'cần thêm lần đếm'}</span></li>`).join('')}</ul>`
        : '<p class="empty-note">Dự báo xuất hiện khi một lô được đếm từ hai ngày khác nhau.</p>'}</div>
    <div class="panel"><h3>Cơ cấu độ chín</h3><div class="donut-wrap">${donut([{ key: 'chin', label: 'Chín', value: t.chin }, { key: 'chua_chin', label: 'Chưa chín', value: t.chua_chin }, { key: 'hong', label: 'Hỏng', value: t.hong }], { label: num(t.fruits), sub: 'quả' })}
      <ul class="legend-list"><li><i class="s-chin"></i>Chín <b>${num(t.chin)}</b></li><li><i class="s-chua_chin"></i>Chưa chín <b>${num(t.chua_chin)}</b></li><li><i class="s-hong"></i>Hỏng <b>${num(t.hong)}</b></li></ul></div></div>
    <div class="panel span2"><div class="panel-head"><h3>Phân tích gần đây</h3><a href="#/history" class="small-link">Xem tất cả</a></div>
      ${S.analyses.length ? `<ul class="recent">${S.analyses.slice(0, 6).map((a) => `<li><a href="#/analysis/${a.id}"><img src="${a.thumb}" alt="" loading="lazy"><span><b>${num(a.total)} quả</b><span class="fn">${esc(a.fileName)}</span><small>${esc(S.plotById[a.plotId]?.name || 'Chưa gắn lô')} · ${ago(a.createdAt)}</small></span></a></li>`).join('')}</ul>`
      : `<div class="empty-cta"><p>Chưa có lần phân tích nào.</p><a class="btn primary" href="#/analyze">Phân tích ảnh đầu tiên</a></div>`}</div>
  </section>
  ${all.fruits ? `<p class="muted foot-note">Từ trước đến nay: ${num(all.fruits)} quả trong ${num(all.analyses)} lần phân tích · ${num(S.farms.length)} vườn · ${num(S.plots.length)} lô · ${num(S.logs.length)} mục nhật ký.</p>` : ''}`;
  page.querySelector('#heroSearch').onclick = () => openSearch();
  page.querySelectorAll('.hchip').forEach((b) => (b.onclick = () => openSearch(b.dataset.q, b.dataset.scope || '')));
  const ob = page.querySelector('#openBell'); if (ob) ob.onclick = (e) => { e.preventDefault(); e.stopPropagation(); document.getElementById('bellBtn').click(); };
}
