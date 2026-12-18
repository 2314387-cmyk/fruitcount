import { num } from '../core/format.js';
import * as db from '../services/db.js';
import * as api from '../services/api.js';
import { CROPS, ripeName } from '../services/config.js';
import { summarize, sumTotal, yieldG } from '../services/stats.js';
import { Viewer } from './viewer.js';
import { color } from './glyph.js';

// Firestore không lưu được mảng lồng nhau → viền lưu phẳng [x1, y1, x2, y2, …], đọc ra thì ghép lại thành cặp
const pairs = (p) => (Array.isArray(p?.[0]) ? p : Array.from({ length: Math.floor((p?.length || 0) / 2) }, (_, i) => [p[2 * i], p[2 * i + 1]]));
export const toItems = (a) => (a.dets || []).map((d, i) => Array.isArray(d) ? { id: i + 1, box: d.slice(0, 4), crop: d[4], ripeness: d[5], conf: d[6], stage: d[7] }
  : { id: i + 1, box: [d.x1, d.y1, d.x2, d.y2], crop: d.crop, ripeness: d.rip, conf: d.conf, stage: d.stage, manual: !!d.manual, ...(d.poly?.length ? { poly: pairs(d.poly) } : {}) });

// ---- hình học ----
const bboxOf = (p) => { const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
const inPoly = (x, y, p) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [xi, yi] = p[i], [xj, yj] = p[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
const segDist = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy; const t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0; return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
function simplify(p, eps) {   // Douglas–Peucker
  if (p.length < 4) return p;
  let idx = 0, dmax = 0; for (let i = 1; i < p.length - 1; i++) { const d = segDist(p[i], p[0], p[p.length - 1]); if (d > dmax) { dmax = d; idx = i; } }
  if (dmax <= eps) return [p[0], p[p.length - 1]];
  return [...simplify(p.slice(0, idx + 1), eps).slice(0, -1), ...simplify(p.slice(idx), eps)];
}
const r1 = (v) => Math.round(v * 10) / 10;
const area = (d) => (d.box[2] - d.box[0]) * (d.box[3] - d.box[1]);

/** Trình sửa khung: vẽ khung chữ nhật, hoặc vẽ VIỀN sát quả (kéo chuột tô quanh quả, hoặc bấm từng điểm); kéo góc / điểm để chỉnh. */
export function boxEditor(root, a, { onChange } = {}) {
  const crops = Object.keys(a.summary || {}).filter((c) => CROPS[c]).sort((x, y) => sumTotal(a.summary[y]) - sumTotal(a.summary[x]));
  const mainCrop = crops[0] || (a.cropMode && a.cropMode !== 'auto' ? a.cropMode : 'hong');
  root.innerHTML = `<div class="edit-bar">
      <div class="seg be-tool" role="group" aria-label="Cách vẽ">
        <button data-t="poly" aria-pressed="true" title="Vẽ viền sát quả (phím V): kéo chuột tô quanh quả, hoặc bấm từng điểm rồi bấm lại điểm đầu / Enter"><i class="be-ic">✎</i>Viền<kbd>V</kbd></button>
        <button data-t="box" aria-pressed="false" title="Vẽ khung chữ nhật (phím K)"><i class="be-ic">▭</i>Khung<kbd>K</kbd></button></div>
      <div class="seg be-rip" role="group" aria-label="Độ chín">${['chin', 'chua_chin', 'hong'].map((r, i) => `<button data-r="${r}" aria-pressed="${!i}" title="Phím ${i + 1}"><i style="background:${color(r)}"></i><span></span><kbd>${i + 1}</kbd></button>`).join('')}</div>
      <select class="be-crop" aria-label="Loại quả">${Object.entries(CROPS).map(([k, v]) => `<option value="${k}" ${k === mainCrop ? 'selected' : ''}>${v}</option>`).join('')}</select>
      <button class="btn ghost small be-del" disabled title="Phím Delete">Xoá</button>
      <button class="btn ghost small be-undo" disabled title="Ctrl+Z">Hoàn tác</button>
      <span class="grow"></span><span class="eb-n"></span></div>
    <div class="be-view"></div>
    <p class="be-hint muted small"></p>`;
  const $ = (q) => root.querySelector(q);
  const V = new Viewer($('.be-view')); V.editing = true; V.shape = 'poly'; $('.be-view').classList.add('editing');
  let items = toItems(a); const hist = []; let sel = null, rip = 'chin', tool = 'poly', changed = false;
  let st = null;          // thao tác đang làm: {k:'press'|'box'|'lasso'|'move'|'corner'|'vertex', ...}
  let path = null;        // viền đang vẽ kiểu bấm từng điểm
  let hover = null;       // vị trí chuột (toạ độ ảnh) để vẽ đoạn nối tạm
  const origIds = new Set(items.map((d) => d.id));
  V.load(a.thumb, 'image');
  V.noDblZoom = () => tool === 'poly';
  const px = (n) => n / (V.z * V.rect().s);            // n điểm ảnh màn hình → đơn vị ảnh
  const snap = () => { hist.push(items.map((d) => ({ ...d, box: [...d.box], ...(d.poly ? { poly: d.poly.map((q) => [...q]) } : {}) }))); if (hist.length > 60) hist.shift(); };
  const hint = () => {
    $('.be-hint').innerHTML = path ? `Đang vẽ viền: <b>${path.length} điểm</b> · bấm lại điểm đầu, nhấp đúp hoặc <kbd>Enter</kbd> để xong · <kbd>Backspace</kbd> bỏ điểm cuối · <kbd>Esc</kbd> huỷ`
      : tool === 'poly' ? '<b>Viền:</b> giữ chuột kéo một vòng quanh quả rồi thả, hoặc bấm từng điểm quanh quả. Chọn khung rồi kéo các chấm trắng để chỉnh. AI nhận nhầm loại quả: bỏ chọn khung (<kbd>Esc</kbd>) rồi đổi ô loại quả là đổi cả ảnh. Giữ <kbd>Space</kbd> + kéo để di chuyển ảnh khi phóng to.'
      : '<b>Khung:</b> kéo chuột để vẽ khung. Chọn khung rồi kéo 4 góc để chỉnh, kéo giữa khung để dời.';
  };
  const refresh = () => {
    V.set({ width: a.thumbW, height: a.thumbH }, items);
    const add = items.filter((d) => d.manual).length, rem = [...origIds].filter((id) => !items.some((d) => d.id === id)).length;
    $('.eb-n').innerHTML = `<b>${num(items.length)} quả</b>${add ? ` <span class="eb-add">+${add} vẽ thêm</span>` : ''}${rem ? ` <span class="eb-rem">−${rem} đã xoá</span>` : ''}`;
    $('.be-del').disabled = sel == null; $('.be-undo').disabled = !hist.length;
    $('.be-rip').querySelectorAll('button').forEach((b) => { b.querySelector('span').textContent = ripeName($('.be-crop').value, b.dataset.r); });
    hint(); onChange?.(summarize(items), items.length, changed);
  };
  const setRip = (r) => { rip = r; $('.be-rip').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.r === r)); };
  const setTool = (t) => { tool = t; path = null; $('.be-tool').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.t === t)); refresh(); };
  const inside = (d, x, y) => x >= d.box[0] && x <= d.box[2] && y >= d.box[1] && y <= d.box[3] && (!d.poly || inPoly(x, y, d.poly));
  const hitAt = (x, y) => items.filter((d) => inside(d, x, y)).sort((p, q) => area(p) - area(q))[0];
  const delPos = (d) => [d.box[2] + px(16), d.box[1] - px(16)];
  const corners = (b) => [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]];
  let nextId = items.reduce((m, d) => Math.max(m, d.id), 0) + 1; const newId = () => nextId++;   // không dùng lại số của khung đã xoá
  const addItem = (box, poly) => {
    snap(); const id = newId();
    items.push({ id, box: box.map(r1), crop: $('.be-crop').value, ripeness: rip, conf: null, stage: null, manual: true, ...(poly ? { poly: poly.map(([x, y]) => [r1(x), r1(y)]) } : {}) });
    sel = id; changed = true;
  };
  const finishPath = (pts) => {
    let p = pts.map(([x, y]) => [Math.max(0, Math.min(a.thumbW, x)), Math.max(0, Math.min(a.thumbH, y))]);
    p = simplify(p, Math.max(0.6, px(1.2))); if (p.length > 2 && Math.hypot(p[0][0] - p.at(-1)[0], p[0][1] - p.at(-1)[1]) < px(4)) p.pop();
    const b = bboxOf(p);
    if (p.length >= 3 && b[2] - b[0] >= 4 && b[3] - b[1] >= 4) addItem(b, p);
    path = null; refresh();
  };

  V.overlay = (ctx, P) => {
    const z = V.z, sd = items.find((d) => d.id === sel);
    const dot = (x, y, R, fill, stroke = '#fff') => { const [cx, cy] = P(x, y); ctx.beginPath(); ctx.arc(cx, cy, R / z, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = 1.6 / z; ctx.strokeStyle = stroke; ctx.stroke(); };
    const sq = (x, y, R) => { const [cx, cy] = P(x, y), r = R / z; ctx.fillStyle = '#fff'; ctx.fillRect(cx - r, cy - r, 2 * r, 2 * r); ctx.lineWidth = 1.5 / z; ctx.strokeStyle = '#111'; ctx.strokeRect(cx - r, cy - r, 2 * r, 2 * r); };
    ctx.save();
    for (const d of items) {                         // viền đậm 2 lớp để thấy rõ cả trên quả cùng màu
      if (d.id === sel) continue;
      ctx.beginPath();
      if (d.poly) { d.poly.forEach(([x, y], i) => (i ? ctx.lineTo(...P(x, y)) : ctx.moveTo(...P(x, y)))); ctx.closePath(); }
      else { const [x1, y1] = P(d.box[0], d.box[1]), [x2, y2] = P(d.box[2], d.box[3]); ctx.rect(x1, y1, x2 - x1, y2 - y1); }
      ctx.lineWidth = 4.5 / z; ctx.strokeStyle = 'rgba(0,0,0,.65)'; ctx.stroke(); ctx.lineWidth = 2.2 / z; ctx.strokeStyle = color(d.ripeness); ctx.stroke();
    }
    if (sd) {
      ctx.setLineDash([6 / z, 4 / z]); ctx.lineWidth = 2.2 / z; ctx.strokeStyle = '#fff'; ctx.beginPath();
      if (sd.poly) { sd.poly.forEach(([x, y], i) => (i ? ctx.lineTo(...P(x, y)) : ctx.moveTo(...P(x, y)))); ctx.closePath(); }
      else { const [x1, y1] = P(sd.box[0], sd.box[1]), [x2, y2] = P(sd.box[2], sd.box[3]); ctx.rect(x1, y1, x2 - x1, y2 - y1); }
      ctx.stroke(); ctx.setLineDash([]);
      if (sd.poly) sd.poly.forEach(([x, y]) => dot(x, y, 4.5, color(sd.ripeness)));
      else corners(sd.box).forEach(([x, y]) => sq(x, y, 5));
      const [hx, hy] = delPos(sd), [cx, cy] = P(hx, hy), R = 11 / z;   // nút × xoá
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fillStyle = '#E5484D'; ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 6 / z; ctx.fill(); ctx.shadowBlur = 0;
      ctx.lineWidth = 2 / z; ctx.strokeStyle = '#fff'; ctx.stroke(); ctx.beginPath(); const k = R * 0.42; ctx.moveTo(cx - k, cy - k); ctx.lineTo(cx + k, cy + k); ctx.moveTo(cx + k, cy - k); ctx.lineTo(cx - k, cy + k); ctx.stroke();
    }
    if (st?.k === 'box') { const [x0, y0, x1, y1] = st.d, [p, q] = P(Math.min(x0, x1), Math.min(y0, y1)), [r, s] = P(Math.max(x0, x1), Math.max(y0, y1)); ctx.setLineDash([5 / z, 3 / z]); ctx.lineWidth = 2.2 / z; ctx.strokeStyle = color(rip); ctx.strokeRect(p, q, r - p, s - q); ctx.fillStyle = color(rip) + '22'; ctx.fillRect(p, q, r - p, s - q); ctx.setLineDash([]); }
    const live = st?.k === 'lasso' ? st.pts : path;
    if (live?.length) {
      ctx.beginPath(); live.forEach(([x, y], i) => (i ? ctx.lineTo(...P(x, y)) : ctx.moveTo(...P(x, y))));
      if (path && hover) ctx.lineTo(...P(...hover));
      if (st?.k === 'lasso') { ctx.closePath(); ctx.fillStyle = color(rip) + '2E'; ctx.fill(); }
      ctx.lineWidth = 2.2 / z; ctx.strokeStyle = color(rip); ctx.stroke();
      if (path) { path.forEach(([x, y], i) => dot(x, y, i ? 3.5 : 6, i ? color(rip) : '#fff', i ? '#fff' : color(rip))); }
    }
    ctx.restore();
  };

  const cv = V.canvas;
  const pan = (e) => e.button === 1 || e.altKey || Viewer.space;
  cv.addEventListener('contextmenu', (e) => { e.preventDefault(); if (path) { path = null; refresh(); return; } const [x, y] = V.toImage(e), h = hitAt(x, y); if (h) { sel = h.id; del(); } });
  cv.addEventListener('dblclick', (e) => { if (path && path.length >= 3) { e.preventDefault(); finishPath(path.slice(0, -1).length >= 3 ? path.slice(0, -1) : path); } });
  cv.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || pan(e)) return;
    const [x, y] = V.toImage(e), sd = items.find((d) => d.id === sel);
    try { cv.setPointerCapture(e.pointerId); } catch {}
    if (path) {                                     // đang bấm từng điểm
      if (path.length >= 3 && Math.hypot(x - path[0][0], y - path[0][1]) <= px(10)) return finishPath(path);
      path.push([x, y]); refresh(); return;
    }
    if (sd) {
      const [hx, hy] = delPos(sd); if (Math.hypot(x - hx, y - hy) <= px(13)) { del(); return; }
      if (sd.poly) { const i = sd.poly.findIndex(([px_, py_]) => Math.hypot(x - px_, y - py_) <= px(8)); if (i >= 0) { snap(); st = { k: 'vertex', i }; return; } }
      else { const i = corners(sd.box).findIndex(([cx, cy]) => Math.hypot(x - cx, y - cy) <= px(9)); if (i >= 0) { snap(); st = { k: 'corner', i }; return; } }
      if (inside(sd, x, y)) { st = { k: 'press', x, y, sx: e.clientX, sy: e.clientY, moveSel: true }; return; }
    }
    st = { k: 'press', x, y, sx: e.clientX, sy: e.clientY, hit: hitAt(x, y) };
  });
  cv.addEventListener('pointermove', (e) => {
    const [x, y] = V.toImage(e); hover = [x, y];
    if (!st) { if (path) V.draw(); return; }
    const sd = items.find((d) => d.id === sel);
    if (st.k === 'press' && Math.hypot(e.clientX - st.sx, e.clientY - st.sy) > 4) {
      if (st.moveSel && sd) { snap(); st = { k: 'move', x: st.x, y: st.y, box: [...sd.box], poly: sd.poly?.map((q) => [...q]) }; }
      else if (tool === 'poly') { sel = null; st = { k: 'lasso', pts: [[st.x, st.y]] }; }
      else { sel = null; st = { k: 'box', d: [st.x, st.y, st.x, st.y] }; }
    }
    const cx = Math.max(0, Math.min(a.thumbW, x)), cy = Math.max(0, Math.min(a.thumbH, y));
    if (st.k === 'box') st.d = [st.d[0], st.d[1], cx, cy];
    else if (st.k === 'lasso') { const l = st.pts.at(-1); if (Math.hypot(cx - l[0], cy - l[1]) >= px(3)) st.pts.push([cx, cy]); }
    else if (st.k === 'move' && sd) {
      let dx = x - st.x, dy = y - st.y; dx = Math.max(-st.box[0], Math.min(a.thumbW - st.box[2], dx)); dy = Math.max(-st.box[1], Math.min(a.thumbH - st.box[3], dy));
      sd.box = [st.box[0] + dx, st.box[1] + dy, st.box[2] + dx, st.box[3] + dy].map(r1); if (st.poly) sd.poly = st.poly.map(([u, v]) => [r1(u + dx), r1(v + dy)]); changed = true;
    } else if (st.k === 'corner' && sd) {
      const b = [...sd.box], i = st.i; if (i === 0 || i === 3) b[0] = cx; else b[2] = cx; if (i < 2) b[1] = cy; else b[3] = cy;
      sd.box = [Math.min(b[0], b[2]), Math.min(b[1], b[3]), Math.max(b[0], b[2]), Math.max(b[1], b[3])].map(r1);
      if (b[0] > b[2]) st.i = [1, 0, 3, 2][st.i]; if (b[1] > b[3]) st.i = [3, 2, 1, 0][st.i]; changed = true;
    } else if (st.k === 'vertex' && sd) { sd.poly[st.i] = [r1(cx), r1(cy)]; sd.box = bboxOf(sd.poly).map(r1); changed = true; }
    V.draw();
  });
  cv.addEventListener('pointerup', () => {
    const s = st; st = null; if (!s) return;
    if (s.k === 'press') {                          // bấm không kéo
      if (s.moveSel) return refresh();
      if (s.hit) { sel = s.hit.id; setRip(s.hit.ripeness); $('.be-crop').value = s.hit.crop; return refresh(); }
      sel = null; if (tool === 'poly') path = [[s.x, s.y]]; return refresh();
    }
    if (s.k === 'box') { const [x0, y0, x1, y1] = s.d; if (Math.abs(x1 - x0) >= 4 && Math.abs(y1 - y0) >= 4) addItem([Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)]); }
    else if (s.k === 'lasso') { if (s.pts.length >= 6) return finishPath(s.pts); }
    refresh();
  });
  const pickRip = (r) => { setRip(r); const d = items.find((x) => x.id === sel); if (d && d.ripeness !== r) { snap(); d.ripeness = r; changed = true; } refresh(); };
  $('.be-rip').onclick = (e) => { const b = e.target.closest('[data-r]'); if (b) pickRip(b.dataset.r); };
  $('.be-tool').onclick = (e) => { const b = e.target.closest('[data-t]'); if (b) setTool(b.dataset.t); };
  $('.be-crop').onchange = () => {   // chọn 1 khung → đổi khung đó; không chọn khung nào → đổi cả ảnh (AI nhận nhầm loại quả)
    const c = $('.be-crop').value, d = items.find((x) => x.id === sel);
    const todo = d ? [d] : items.filter((x) => x.crop !== c);
    if (todo.length) { snap(); todo.forEach((x) => { x.crop = c; }); changed = true; }
    refresh();
  };
  const del = () => { if (sel == null) return; snap(); items = items.filter((d) => d.id !== sel); sel = null; changed = true; refresh(); };
  const undo = () => { if (path) { path = null; return refresh(); } if (!hist.length) return; items = hist.pop(); sel = null; changed = true; refresh(); };
  $('.be-del').onclick = del; $('.be-undo').onclick = undo;
  const onKey = (e) => {
    if (!root.isConnected) return removeEventListener('keydown', onKey);
    if (e.target?.closest?.('input, select, textarea')) return;
    if (path && e.key === 'Backspace') { e.preventDefault(); path.pop(); if (!path.length) path = null; return refresh(); }
    if (path && e.key === 'Enter') { e.preventDefault(); if (path.length >= 3) finishPath(path); return; }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); del(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
    else if (['1', '2', '3'].includes(e.key)) pickRip(['chin', 'chua_chin', 'hong'][+e.key - 1]);
    else if (e.key.toLowerCase() === 'v' && !e.ctrlKey && !e.metaKey) setTool('poly');
    else if (e.key.toLowerCase() === 'k' && !e.ctrlKey && !e.metaKey) setTool('box');
    else if (e.key === 'Escape') { sel = null; st = null; path = null; refresh(); }
  };
  addEventListener('keydown', onKey);
  refresh();
  async function save() {
    const sum = summarize(items);
    const rec = { ...a, dets: items.map((d) => ({ x1: d.box[0], y1: d.box[1], x2: d.box[2], y2: d.box[3], crop: d.crop, rip: d.ripeness, conf: d.conf ?? null, stage: d.stage ?? null, ...(d.manual ? { manual: true } : {}), ...(d.poly ? { poly: d.poly.flat() } : {}) })),
      summary: sum, total: items.length, ripe: Object.values(sum).reduce((t, s) => t + s.chin, 0), yieldG: yieldG(sum), edited: true, reviewedAt: new Date().toISOString() };
    await db.analyses.save(rec);
    let learned = null;
    try { learned = await api.learnSample(await (await fetch(a.thumb)).blob(), items.map((d) => ({ box: d.box, crop: d.crop, ripeness: d.ripeness, ...(d.poly ? { poly: d.poly } : {}) })), a.id); } catch {}
    changed = false; return { rec, learned };
  }
  return { save, isDirty: () => changed, count: () => items.length, items: () => items, destroy: () => { removeEventListener('keydown', onKey); V.destroy(); } };
}
