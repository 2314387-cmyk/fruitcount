import { $, esc, toast, confirmDialog, formDialog } from '../core/dom.js';
import { num, pct, kg, dt, shortName } from '../core/format.js';
import * as db from '../services/db.js';
import { CROPS, RIPENESS, ripeName, ripeHeads, settings } from '../services/config.js';
import { sumTotal, summarize, yieldG } from '../services/stats.js';
import { Viewer } from '../components/viewer.js';
import { glyph, color } from '../components/glyph.js';
import { printable, downloadCsv } from '../services/report.js';
import { media } from '../services/media.js';
import * as api from '../services/api.js';
import { go } from '../core/router.js';

const toItems = (a) => (a.dets || []).map((d, i) => Array.isArray(d) ? { id: i + 1, box: d.slice(0, 4), crop: d[4], ripeness: d[5], conf: d[6], stage: d[7] }
  : { id: i + 1, box: [d.x1, d.y1, d.x2, d.y2], crop: d.crop, ripeness: d.rip, conf: d.conf, stage: d.stage, manual: !!d.manual,
      ...(d.poly?.length ? { poly: Array.isArray(d.poly[0]) ? d.poly : Array.from({ length: d.poly.length >> 1 }, (_, j) => [d.poly[2 * j], d.poly[2 * j + 1]]) } : {}) });

export async function detail(page, { id }) {
  const [a, S] = await Promise.all([db.analyses.get(id), db.snapshot()]);
  if (!a) { page.innerHTML = '<div class="empty-cta"><p>Không tìm thấy lần phân tích này.</p><a class="btn ghost" href="#/history">Về lịch sử</a></div>'; return; }
  if (a.deletedAt) { page.innerHTML = '<div class="empty-cta"><p>Lần phân tích này đang ở thùng rác.</p><a class="btn primary" href="#/trash">Mở thùng rác</a></div>'; return; }
  let items = toItems(a);
  const plot = S.plotById[a.plotId], farm = S.farmById[a.farmId], w = settings().weights;
  const vm = a.kind === 'video' ? await media.get(a.id) : null;
  const sumOf = (sum) => Object.entries(sum || {});
  const crops = Object.keys(a.summary || {}).filter((c) => CROPS[c]);
  const mainCrop = crops.sort((x, y) => sumTotal(a.summary[y]) - sumTotal(a.summary[x]))[0] || a.cropMode !== 'auto' && a.cropMode || 'hong';
  page.innerHTML = `
  <nav class="crumbs"><a href="#/history">Lịch sử</a> › <span title="${esc(a.fileName)}">${esc(shortName(a.fileName, 56))}</span>${a.edited ? ' <span class="tag">đã chỉnh tay</span>' : ''}</nav>
  <div class="detail">
    <section>
      <div class="edit-bar" id="ebar" hidden>
        <div class="seg" id="eRip" role="group" aria-label="Độ chín của khung">${['chin', 'chua_chin', 'hong'].map((r, i) => `<button data-r="${r}" aria-pressed="${!i}"><i style="background:${color(r)}"></i>${RIPENESS[r]}</button>`).join('')}</div>
        <select id="eCrop" aria-label="Loại quả">${Object.entries(CROPS).map(([k, v]) => `<option value="${k}" ${k === mainCrop ? 'selected' : ''}>${v}</option>`).join('')}</select>
        <button class="btn ghost small" id="eDel" disabled>Xoá khung</button>
        <span class="grow"></span><span class="eb-n" id="eN"></span>
        <button class="btn ghost small" id="eCancel">Huỷ</button><button class="btn primary small" id="eSave">Lưu thay đổi</button>
      </div>
      <div id="viewer"></div>
      ${a.kind === 'video' && !vm ? '<p class="muted small vnote">Video gốc chỉ xem lại được trên máy đã phân tích.</p>' : ''}
      <div class="tally big" id="tally"></div></section>
    <aside class="panel">
      <p class="big-count"><span id="dTotal">${num(a.total)}</span> <span>quả${a.kind === 'video' ? ', mỗi quả đếm một lần' : ''}</span></p>
      <dl class="meta">
        <dt>Tệp</dt><dd title="${esc(a.fileName)}">${esc(shortName(a.fileName, 34))}</dd>
        <dt>Lô</dt><dd>${plot ? `<a href="#/farms/${plot.farmId}">${esc(farm?.name || '')} › ${esc(plot.name)}</a>` : 'Chưa gắn lô'}</dd>
        <dt>Thời điểm</dt><dd>${dt(a.takenAt || a.createdAt)}</dd>
        <dt>Loại dữ liệu</dt><dd>${a.kind === 'video' ? `Video · ${num(a.video?.frames)} khung · ${a.video?.tracker}` : 'Ảnh'}</dd>
        <dt>Model</dt><dd>${esc(a.model || '–')}</dd>
        ${a.gps ? `<dt>Vị trí</dt><dd><a href="#/map?focus=${a.id}">${a.gps.lat}, ${a.gps.lng}</a></dd>` : ''}
        <dt>Ghi chú</dt><dd>${esc(a.note) || '<span class="muted">Không có</span>'}</dd>
      </dl>
      <table class="tbl" id="dSum"></table>
      <p id="dRipe"></p>
      <div class="actions-col">
        ${a.kind !== 'video' ? '<button class="btn primary" id="editBox">Sửa khung quả</button>' : ''}
        <button class="btn ghost" id="edit">Sửa lô và ghi chú</button>
        <button class="btn ghost" id="rep">Xuất báo cáo</button>
        <button class="btn ghost" id="csv">Tải CSV</button>
        ${plot ? `<a class="btn ghost" href="#/analyze?plot=${plot.id}">Đếm lại lô này</a>` : ''}
        <button class="btn danger" id="del">Xoá</button>
      </div>
    </aside>
  </div>`;
  const V = new Viewer($('#viewer'));
  let vurl = null;
  if (vm) { vurl = URL.createObjectURL(vm.blob); V.load(vurl, 'video'); V.set(vm.res, vm.res.tracks || []); }
  else { V.load(a.thumb, 'image'); V.set({ width: a.thumbW, height: a.thumbH }, items); }
  const list = () => a.kind === 'video' ? (vm?.res.tracks || (a.tracks || []).map((t) => (Array.isArray(t) ? { id: t[0], crop: t[1], ripeness: t[2] } : { id: t.id, crop: t.crop, ripeness: t.rip }))) : items;
  const paintSide = (sum, total) => {
    $('#dTotal').textContent = num(total);
    const hd = ripeHeads(sumOf(sum).map(([c]) => c));
    $('#dSum').innerHTML = `<thead><tr><th>Loại quả</th><th>${hd[0]}</th><th>${hd[1]}</th><th>${hd[2]}</th><th>Tổng</th></tr></thead><tbody>${sumOf(sum).map(([c, s]) => `<tr><td>${CROPS[c] || c}</td><td>${s.chin}</td><td>${s.chua_chin}</td><td>${s.hong}</td><td><b>${sumTotal(s)}</b></td></tr>`).join('') || '<tr><td colspan="5" class="muted">Chưa có quả</td></tr>'}</tbody>`;
    const ch = sumOf(sum).reduce((t, [, s]) => t + s.chin, 0), cc = sumOf(sum).reduce((t, [, s]) => t + s.chua_chin, 0);
    $('#dRipe').innerHTML = `Tỉ lệ chín <b>${pct(ch, ch + cc)}</b> · Sản lượng quả chín ước tính <b>${kg(sumOf(sum).reduce((g, [c, s]) => g + s.chin * (w[c] || 0), 0))}</b>`;
    $('#tally').innerHTML = list().map((d) => glyph(d.crop, d.ripeness, `Quả ${V.num(d.id) ?? d.id}, ${CROPS[d.crop] || d.crop} ${ripeName(d.crop, d.ripeness)}`, `data-id="${d.id}"`)).join('');
  };
  paintSide(a.summary, a.total);
  $('#tally').addEventListener('mouseover', (e) => { const s = e.target.closest('[data-id]'); if (s && a.kind !== 'video') { V.hover = +s.dataset.id; V.draw(); } });
  $('#tally').addEventListener('mouseleave', () => { V.hover = null; V.draw(); });
  $('#tally').addEventListener('click', (e) => { const s = e.target.closest('[data-id]'); if (!s || !vm) return; const t = vm.res.tracks.find((x) => x.id === +s.dataset.id); if (t) V.seekTo(t.best_frame); });

  const E = { on: false, sel: null, draft: null, rip: 'chin', snap: null };
  const nextId = () => items.reduce((m, d) => Math.max(m, d.id), 0) + 1;
  const editCount = () => { const add = items.filter((d) => d.manual).length; $('#eN').textContent = `${num(items.length)} quả${add ? ` · ${add} khung vẽ tay` : ''}`; };
  V.overlay = (ctx, P) => {
    if (!E.on) return;
    const sd = items.find((d) => d.id === E.sel);
    const box = (b, col, dash) => { const [x1, y1] = P(b[0], b[1]), [x2, y2] = P(b[2], b[3]); ctx.save(); ctx.setLineDash(dash); ctx.lineWidth = 2.5 / V.z; ctx.strokeStyle = col; ctx.strokeRect(x1, y1, x2 - x1, y2 - y1); ctx.fillStyle = col + '22'; ctx.fillRect(x1, y1, x2 - x1, y2 - y1); ctx.restore(); };
    if (sd) box(sd.box, '#FFFFFF', [6 / V.z, 4 / V.z]);
    if (E.draft) { const [x0, y0, x1, y1] = E.draft; box([Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)], color(E.rip), [5 / V.z, 3 / V.z]); }
  };
  const refresh = () => { V.set({ width: a.thumbW, height: a.thumbH }, items); const sum = summarize(items); paintSide(sum, items.length); editCount(); $('#eDel').disabled = E.sel == null; };
  const setRip = (r) => { E.rip = r; $('#eRip').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.r === r)); };
  const hitAt = (x, y) => items.filter((d) => x >= d.box[0] && x <= d.box[2] && y >= d.box[1] && y <= d.box[3]).sort((p, q) => (p.box[2] - p.box[0]) * (p.box[3] - p.box[1]) - (q.box[2] - q.box[0]) * (q.box[3] - q.box[1]))[0];
  const cv = V.canvas;
  cv.addEventListener('pointerdown', (e) => {
    if (!E.on || e.button !== 0) return;
    const [x, y] = V.toImage(e), h = hitAt(x, y);
    if (h) { E.sel = h.id; setRip(h.ripeness); $('#eCrop').value = h.crop; refresh(); return; }
    E.sel = null; E.draft = [x, y, x, y]; cv.setPointerCapture(e.pointerId); refresh();
  });
  cv.addEventListener('pointermove', (e) => { if (!E.on || !E.draft) return; const [x, y] = V.toImage(e); E.draft[2] = Math.max(0, Math.min(a.thumbW, x)); E.draft[3] = Math.max(0, Math.min(a.thumbH, y)); V.draw(); });
  cv.addEventListener('pointerup', () => {
    if (!E.on || !E.draft) return;
    const [x0, y0, x1, y1] = E.draft; E.draft = null;
    if (Math.abs(x1 - x0) >= 4 && Math.abs(y1 - y0) >= 4) {
      const d = { id: nextId(), box: [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)].map((v) => Math.round(v * 10) / 10), crop: $('#eCrop').value, ripeness: E.rip, conf: null, stage: null, manual: true };
      items.push(d); E.sel = d.id;
    }
    refresh();
  });
  $('#eRip').onclick = (e) => { const b = e.target.closest('[data-r]'); if (!b) return; setRip(b.dataset.r); const d = items.find((x) => x.id === E.sel); if (d) { d.ripeness = b.dataset.r; refresh(); } };
  $('#eCrop').onchange = () => { const d = items.find((x) => x.id === E.sel); if (d) { d.crop = $('#eCrop').value; refresh(); } };
  const delSel = () => { if (E.sel == null) return; items = items.filter((d) => d.id !== E.sel); E.sel = null; refresh(); };
  $('#eDel').onclick = delSel;
  const onKey = (e) => { if (!E.on || e.target.closest('input, select, textarea')) return; if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); delSel(); } if (e.key === 'Escape') { E.sel = null; E.draft = null; refresh(); } };
  addEventListener('keydown', onKey);
  const setEdit = (on) => {
    E.on = on; V.editing = on; $('#ebar').hidden = !on; $('#viewer').classList.toggle('editing', on);
    if ($('#editBox')) $('#editBox').hidden = on;
    V.shape = on ? 'box' : 'num'; E.sel = null; E.draft = null; refresh();
  };
  $('#editBox')?.addEventListener('click', () => go(`/review?id=${a.id}`));
  $('#eCancel').onclick = () => { items = E.snap || items; setEdit(false); };
  $('#eSave').onclick = async () => {
    const sum = summarize(items);
    try {
      await db.analyses.save({ ...a, dets: items.map((d) => ({ x1: d.box[0], y1: d.box[1], x2: d.box[2], y2: d.box[3], crop: d.crop, rip: d.ripeness, conf: d.conf ?? null, stage: d.stage ?? null, ...(d.manual ? { manual: true } : {}) })),
        summary: sum, total: items.length, ripe: Object.values(sum).reduce((t, s) => t + s.chin, 0), yieldG: yieldG(sum), edited: true });
      let L = null; try { L = await api.learnSample(await (await fetch(a.thumb)).blob(), items.map((d) => ({ box: d.box, crop: d.crop, ripeness: d.ripeness })), a.id); } catch {}
      toast(L ? `Đã lưu ${num(items.length)} quả. AI đã nhận ảnh này để học thêm (${L.count} ảnh).` : `Đã lưu: ${num(items.length)} quả.`, 'ok', 6000); detail(page, { id });
    } catch (e) { toast('Không lưu được: ' + e.message, 'err'); }
  };

  $('#del').onclick = async () => { if (await confirmDialog('Chuyển lần phân tích này vào thùng rác?', `Khôi phục được trong ${db.TRASH_DAYS} ngày.`, 'Chuyển vào thùng rác')) { await db.analyses.trash(a.id); toast('Đã chuyển vào thùng rác. Khôi phục được ở mục Thùng rác.', 'ok', 6000); go('/history'); } };
  $('#edit').onclick = async () => {
    const r = await formDialog({ title: 'Sửa lần phân tích', fields: [
      { name: 'plotId', label: 'Lô', type: 'select', value: a.plotId || '', options: [{ value: '', label: 'Không gắn lô' }, ...S.plots.map((p) => ({ value: p.id, label: `${S.farmById[p.farmId]?.name || ''} › ${p.name}` }))] },
      { name: 'takenAt', label: 'Thời điểm chụp', type: 'datetime-local', value: new Date(new Date(a.takenAt || a.createdAt).getTime() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16) },
      { name: 'note', label: 'Ghi chú', type: 'textarea', value: a.note || '' }] });
    if (!r) return;
    await db.analyses.save({ ...a, plotId: r.plotId || null, farmId: S.plotById[r.plotId]?.farmId || null, note: r.note, takenAt: r.takenAt ? new Date(r.takenAt).toISOString() : a.takenAt });
    toast('Đã lưu thay đổi.', 'ok'); detail(page, { id });
  };
  $('#csv').onclick = () => downloadCsv(a.fileName.replace(/\.[^.]+$/, '') + '_ket_qua.csv', ['so_thu_tu', 'loai_qua', 'do_chin', 'do_tin_cay', 've_tay'], list().map((d) => [V.num(d.id) ?? d.id, CROPS[d.crop] || d.crop, RIPENESS[d.ripeness], d.conf ?? '', d.manual ? 'có' : '']).sort((x, y) => x[0] - y[0]));
  $('#rep').onclick = () => {
    const sum = a.summary || {};
    const T = Object.values(sum).reduce((t, s) => ({ chin: t.chin + s.chin, chua_chin: t.chua_chin + s.chua_chin, hong: t.hong + s.hong }), { chin: 0, chua_chin: 0, hong: 0 });
    const yg = sumOf(sum).reduce((g, [c, s]) => g + s.chin * (w[c] || 0), 0);
    printable('Báo cáo đếm quả', `${esc(shortName(a.fileName, 48))} · ${esc(plot ? `${farm?.name || ''} › ${plot.name}` : 'Không gắn lô')} · ${dt(a.takenAt || a.createdAt)}`, [
      { title: a.kind === 'video' ? 'Khung hình từ video' : 'Ảnh đã đánh số từng quả', html: `<figure><img src="${V.snapshot(1600).url}" alt=""><figcaption>Màu số: cam là chín, xanh lá là chưa chín, tím mận là hỏng.${a.edited ? ' Kết quả đã được chỉnh tay.' : ''}</figcaption></figure>` },
      { title: 'Số lượng theo loại quả', html: $('#dSum').outerHTML.replace(' class="tbl"', '').replace(' id="dSum"', '') },
      { title: 'Thông tin', html: `<table>${[...page.querySelectorAll('.meta dt')].map((x) => `<tr><td>${x.textContent}</td><td>${esc(x.nextElementSibling.textContent)}</td></tr>`).join('')}</table>` },
    ], { kpis: [['Tổng số quả', num(a.total)], ['Chín', num(T.chin)], ['Chưa chín', num(T.chua_chin)], ['Hỏng', num(T.hong)], ['Sản lượng chín', kg(yg)]], dist: T });
  };
  return () => { removeEventListener('keydown', onKey); V.destroy(); if (vurl) URL.revokeObjectURL(vurl); };
}
