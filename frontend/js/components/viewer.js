import { CROPS, RIPENESS, ripeName, unitOf } from '../services/config.js';
import { color } from './glyph.js';

export const fruitLabel = (d) => `${CROPS[d.crop] || d.crop} · ${ripeName(d.crop, d.ripeness)}${d.stage ? ` (giai đoạn ${d.stage})` : ''}`;

// Giữ Space (hoặc Alt / nút giữa chuột) + kéo để di chuyển ảnh khi đang sửa khung
let spaceDown = false;
addEventListener('keydown', (e) => {
  if (e.code !== 'Space' || e.target?.closest?.('input, textarea, select, button, [contenteditable]')) return;
  if (!document.querySelector('.viewer.editing')) return;
  e.preventDefault(); if (!spaceDown) { spaceDown = true; document.body.classList.add('v-space'); }
});
addEventListener('keyup', (e) => { if (e.code === 'Space') { spaceDown = false; document.body.classList.remove('v-space'); } });

export class Viewer {
  static get space() { return spaceDown; }
  constructor(root, { onHover } = {}) {
    this.root = root; this.onHover = onHover;
    root.classList.add('viewer');
    root.innerHTML = `<div class="v-stage"><img alt="" hidden><video controls playsinline hidden></video><canvas></canvas></div>
      <div class="v-tools" role="toolbar" aria-label="Phóng to ảnh"><button type="button" data-z="in" aria-label="Phóng to">+</button><button type="button" data-z="out" aria-label="Thu nhỏ">−</button><button type="button" data-z="fit" aria-label="Vừa khung">1:1</button><button type="button" data-z="full" aria-label="Toàn màn hình">⛶</button></div>
      <div class="v-zoomtag" hidden></div><div class="v-tip" hidden></div><div class="v-busy" hidden><i class="v-scan"></i><span></span><p></p></div>`;
    this.stage = root.firstElementChild; [this.img, this.vid, this.canvas] = this.stage.children;
    [, this.tools, this.ztag, this.tip, this.busyEl] = root.children;
    this.z = 1; this.tx = 0; this.ty = 0;
    this.tools.addEventListener('click', (e) => { const b = e.target.closest('[data-z]'); if (!b) return; const r = root.getBoundingClientRect(), c = [r.width / 2, r.height / 2];
      ({ in: () => this.zoomAt(this.z * 1.6, ...c), out: () => this.zoomAt(this.z / 1.6, ...c), fit: () => this.zoomAt(1, ...c), full: () => this.fullscreen() })[b.dataset.z](); });
    root.addEventListener('wheel', (e) => { if (this.kind !== 'image' || (!e.ctrlKey && this.z === 1)) return; e.preventDefault(); const r = root.getBoundingClientRect(); this.zoomAt(this.z * (e.deltaY < 0 ? 1.25 : 0.8), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
    this.canvas.addEventListener('dblclick', (e) => { if (this.noDblZoom?.()) return; const r = root.getBoundingClientRect(); this.zoomAt(this.z >= 4 ? 1 : this.z * 2, e.clientX - r.left, e.clientY - r.top); });
    let drag = null;
    this.canvas.addEventListener('pointerdown', (e) => { if (this.z === 1 || (this.editing && !(e.button === 1 || e.altKey || spaceDown))) return; if (e.button === 1) e.preventDefault(); drag = { x: e.clientX, y: e.clientY, tx: this.tx, ty: this.ty, moved: false }; this.canvas.setPointerCapture(e.pointerId); });
    this.canvas.addEventListener('pointermove', (e) => { if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true; this.tx = drag.tx + dx; this.ty = drag.ty + dy; this.applyT(); });
    this.canvas.addEventListener('pointerup', () => { drag = null; });
    document.addEventListener('fullscreenchange', () => { root.classList.toggle('is-full', document.fullscreenElement === root); this.zoomAt(1, 0, 0); });
    this.items = []; this.hidden = new Set(); this.shape = 'num'; this.order = new Map(); this.hover = null; this.res = null; this.kind = 'image';
    this.img.addEventListener('load', () => this.draw());
    this.vid.addEventListener('seeked', () => this.draw());
    this.vid.addEventListener('play', () => { const loop = () => { this.draw(); if (!this.vid.paused) this.raf = requestAnimationFrame(loop); }; loop(); });
    this.ro = new ResizeObserver(() => { this.applyT(); this.draw(); }); this.ro.observe(root);
    this.canvas.addEventListener('mousemove', (e) => this.move(e));
    this.canvas.addEventListener('mouseleave', () => this.setHover(null));
  }
  destroy() { this.ro.disconnect(); cancelAnimationFrame(this.raf); }
  zoomAt(nz, px, py) {
    nz = Math.max(1, Math.min(8, nz)); if (this.kind !== 'image') nz = 1;
    this.tx = px - (px - this.tx) * (nz / this.z); this.ty = py - (py - this.ty) * (nz / this.z); this.z = nz; this.applyT(); this.draw();
  }
  applyT() {
    const w = this.root.clientWidth, h = this.root.clientHeight;
    if (this.z === 1) { this.tx = 0; this.ty = 0; } else {
      this.tx = Math.min(0, Math.max(w - w * this.z, this.tx)); this.ty = Math.min(0, Math.max(h - h * this.z, this.ty)); }
    this.stage.style.transform = this.z === 1 ? '' : `translate(${this.tx}px,${this.ty}px) scale(${this.z})`;
    this.root.classList.toggle('zoomed', this.z > 1);
    this.ztag.hidden = this.z === 1; this.ztag.textContent = `${Math.round(this.z * 100)}% · ${this.editing ? 'giữ Space + kéo để di chuyển ảnh' : 'kéo để di chuyển, nhấp đúp để phóng thêm'}`;
  }
  fullscreen() { if (document.fullscreenElement) document.exitFullscreen(); else this.root.requestFullscreen?.().catch(() => {}); }
  load(src, kind) {
    this.z = 1; this.applyT(); this.tools.hidden = kind !== 'image';
    this.kind = kind; this.img.hidden = kind !== 'image'; this.vid.hidden = kind !== 'video';
    this.canvas.style.pointerEvents = kind === 'image' ? 'auto' : 'none';
    if (kind === 'image') this.img.src = src; else this.vid.src = src;
  }
  set(res, items) { this.res = res; this.items = items || []; this.order = numbering(this.items, this.kind); this.lk = null; this.draw(); }
  num(id) { return this.order.get(id); }
  busy(on, text = '', scan = true) { this.busyEl.hidden = !on; this.root.classList.toggle('scanning', !!on && scan); this.busyEl.lastElementChild.textContent = text; }
  visible(d) { return !this.hidden.has(`${d.crop}|${d.ripeness}`); }
  toImage(e) { const r = this.rect(), sr = this.stage.getBoundingClientRect(); return [((e.clientX - sr.left) / this.z - r.ox) / r.s, ((e.clientY - sr.top) / this.z - r.oy) / r.s]; }
  rect() {
    const m = this.kind === 'video' ? this.vid : this.img;
    const nw = this.res?.width || m.naturalWidth || m.videoWidth || 1, nh = this.res?.height || m.naturalHeight || m.videoHeight || 1;
    const mw = m.offsetWidth || 1, mh = m.offsetHeight || 1, s = Math.min(mw / nw, mh / nh);
    return { s, ox: m.offsetLeft + (mw - nw * s) / 2, oy: m.offsetTop + (mh - nh * s) / 2, vw: this.stage.clientWidth, vh: this.stage.clientHeight };
  }
  frameAt(t) {
    const r = this.res; if (!r?.boxes) return null; const want = Math.floor(t * r.fps), st = r.stride || 1;
    for (let k = want - (want % st), n = 0; k >= 0 && n < 8; k -= st, n++) if (r.boxes[k]) return r.boxes[k];
    return null;
  }
  draw() {
    const c = this.canvas, ctx = c.getContext('2d'), r = this.rect();
    const dpr = Math.min((devicePixelRatio || 1) * this.z, 4096 / Math.max(r.vw, r.vh, 1));
    c.width = r.vw * dpr; c.height = r.vh * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, r.vw, r.vh);
    if (!this.res || this.shape === 'none') return;
    const P = (x, y) => [r.ox + x * r.s, r.oy + y * r.s];
    if (this.kind === 'image') {
      const list = this.items.filter((d) => this.visible(d));
      const outl = (d) => !this.editing && hasOutline(d);                // cà rốt: viền chấm quanh củ, số ghi trên củ
      for (const d of list) outl(d) ? paintOutline(ctx, d, P, d.id === this.hover, this.order.get(d.id), this.z) : paint(ctx, d, P, this.shape, d.id === this.hover, false, undefined, r.s, this.z);
      if (this.shape === 'num') {
        const key = `${list.length}|${[...this.hidden]}|${r.s}|${r.ox}|${r.oy}|${r.vw}|${r.vh}|${this.z}`;
        if (this.lk !== key) { this.lk = key; this.labels = layoutLabels(ctx, list.filter((d) => !outl(d)), P, this.order, this.z, [2, 2, r.vw - 2, r.vh - 2]); }
        drawCallouts(ctx, this.labels, this.z, this.hover);
      } else this.labels = null;
      this.overlay?.(ctx, P, r);
      return;
    }
    const byId = new Map(this.items.map((t) => [t.id, t]));
    for (const [id, x1, y1, x2, y2] of this.frameAt(this.vid.currentTime) || []) {
      const t = byId.get(id); if (t && !this.visible(t)) continue;
      paint(ctx, t ? { ...t, box: [x1, y1, x2, y2], poly: null } : { box: [x1, y1, x2, y2], ripeness: 'chua_ro' }, P, this.shape === 'poly' ? 'box' : this.shape, id === this.hover, !t, t ? this.order.get(id) : undefined, r.s);
    }
    liveCounter(ctx, this, r);
  }
  move(e) {
    if (this.kind !== 'image' || !this.res) return;
    const r = this.rect(), vr = this.root.getBoundingClientRect(), sr = this.stage.getBoundingClientRect();
    const sx = (e.clientX - sr.left) / this.z, sy = (e.clientY - sr.top) / this.z;
    const x = (sx - r.ox) / r.s, y = (sy - r.oy) / r.s;
    const lab = this.labels?.find((L) => sx >= L.x && sx <= L.x + L.w && sy >= L.y && sy <= L.y + L.h);
    if (lab) return this.setHover(lab.d.id, { x: e.clientX - vr.left, y: e.clientY - vr.top });
    const inPoly = this.items.find((d) => this.visible(d) && d.poly?.length >= 3 && x >= d.box[0] && x <= d.box[2] && y >= d.box[1] && y <= d.box[3] && insidePoly(d.poly, x, y));
    if (inPoly && !this.editing) return this.setHover(inPoly.id, { x: e.clientX - vr.left, y: e.clientY - vr.top });
    const hit = this.items.filter((d) => this.visible(d) && x >= d.box[0] && x <= d.box[2] && y >= d.box[1] && y <= d.box[3])
      .sort((a, b) => (a.box[2] - a.box[0]) * (a.box[3] - a.box[1]) - (b.box[2] - b.box[0]) * (b.box[3] - b.box[1]))[0];
    this.setHover(hit?.id ?? null, hit && { x: e.clientX - vr.left, y: e.clientY - vr.top });
  }
  setHover(id, at) {
    this.hover = id; this.draw(); this.onHover?.(id);
    const d = id != null && this.items.find((x) => x.id === id);
    if (!d || !at) { this.tip.hidden = true; return; }
    this.tip.innerHTML = this.kind === 'video' ? `Quả số ${this.order.get(d.id)} · ${fruitLabel(d)}<br>${d.frames} khung · đồng thuận ${Math.round(d.vote_share * 100)}%`
      : `${unitOf(d.crop) === 'củ' ? 'Củ' : 'Quả'} số ${this.order.get(d.id)} · ${fruitLabel(d)}${d.conf != null ? `<br>tin cậy ${Math.round(d.conf * 100)}%` : ''}${d.w ? ` · ${Math.round(d.w)}×${Math.round(d.h)} px` : ''}`;
    this.tip.hidden = false;
    this.tip.style.left = Math.max(6, Math.min(at.x + 12, this.root.clientWidth - this.tip.offsetWidth - 8)) + 'px';
    this.tip.style.top = Math.max(at.y - 46, 6) + 'px';
  }
  seekTo(frame) { if (this.res) { this.vid.pause(); this.vid.currentTime = frame / this.res.fps + 0.001; } }
  snapshot(maxW, withBoxes = true) {
    const m = this.kind === 'video' ? this.vid : this.img, nw = this.res.width, nh = this.res.height, s = Math.min(1, maxW / nw);
    const c = document.createElement('canvas'); c.width = Math.round(nw * s); c.height = Math.round(nh * s);
    const ctx = c.getContext('2d'); ctx.drawImage(m, 0, 0, c.width, c.height);
    if (withBoxes) {
      const P = (x, y) => [x * s, y * s];
      const list = this.kind === 'image' ? this.items.filter((d) => this.visible(d))
        : (this.frameAt(this.vid.currentTime) || []).map(([id, a, b, e, f]) => ({ ...(this.items.find((t) => t.id === id) || { ripeness: 'chua_ro' }), box: [a, b, e, f], poly: null }));
      const sh = this.shape === 'none' ? 'num' : this.shape;
      if (this.kind === 'image') {
        const k = Math.max(1, c.width / 900), outl = hasOutline;
        for (const d of list) outl(d) ? paintOutline(ctx, d, P, false, this.order.get(d.id), 1 / k) : paint(ctx, d, P, sh, false, false, undefined, s);
        if (sh === 'num') drawCallouts(ctx, layoutLabels(ctx, list.filter((d) => !outl(d)), P, this.order, 1 / k, [2, 2, c.width - 2, c.height - 2]), 1 / k, null);
      } else for (const d of list) paint(ctx, d, P, sh, false, false, this.order.get(d.id), s);
    }
    return { url: c.toDataURL('image/jpeg', 0.8), w: c.width, h: c.height, s };
  }
}
export function numbering(items, kind) {
  const m = new Map();
  if (kind === 'video') { [...items].sort((a, b) => a.first - b.first || a.id - b.id).forEach((t, i) => m.set(t.id, i + 1)); return m; }
  if (!items.length) return m;
  const hs = items.map((d) => d.box[3] - d.box[1]).sort((a, b) => a - b), rowH = hs[Math.floor(hs.length / 2)] * 0.6 || 1;
  const byY = [...items].sort((a, b) => (a.box[1] + a.box[3]) - (b.box[1] + b.box[3]));
  const rows = []; let cur = [], y0 = null;
  for (const d of byY) { const cy = (d.box[1] + d.box[3]) / 2; if (y0 != null && cy - y0 > rowH) { rows.push(cur); cur = []; y0 = null; } if (y0 == null) y0 = cy; cur.push(d); }
  if (cur.length) rows.push(cur);
  let n = 0; for (const r of rows) r.sort((a, b) => a.box[0] - b.box[0]).forEach((d) => m.set(d.id, ++n));
  return m;
}
const hasOutline = (d) => d.poly?.length >= 3 || d.crop === 'carot';
function insidePoly(poly, x, y) {
  let on = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [x0, y0] = poly[j], [x1, y1] = poly[i]; if ((y0 > y) !== (y1 > y) && x < x0 + (y - y0) * (x1 - x0) / (y1 - y0)) on = !on; }
  return on;
}
// Đường cong kín đi qua trung điểm các cạnh (mép mềm, không gãy góc)
function smoothPath(ctx, poly, P) {
  const q = poly.map(([x, y]) => P(x, y)), n = q.length, mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  ctx.beginPath(); ctx.moveTo(...mid(q[n - 1], q[0]));
  for (let i = 0; i < n; i++) ctx.quadraticCurveTo(...q[i], ...mid(q[i], q[(i + 1) % n]));
  ctx.closePath();
}
// Điểm đặt số trên quả: trọng tâm viền; nếu rơi ra ngoài (củ cong) thì lấy giữa đoạn ngang dài nhất qua trọng tâm
function centerOf(poly) {
  let A = 0, cx = 0, cy = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [x0, y0] = poly[j], [x1, y1] = poly[i], f = x0 * y1 - x1 * y0; A += f; cx += (x0 + x1) * f; cy += (y0 + y1) * f; }
  if (!A) return poly[0];
  cx /= 3 * A; cy /= 3 * A;
  const xs = [];
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [x0, y0] = poly[j], [x1, y1] = poly[i]; if ((y0 > cy) !== (y1 > cy)) xs.push(x0 + (cy - y0) * (x1 - x0) / (y1 - y0)); }
  xs.sort((a, b) => a - b);
  let best = null; for (let k = 0; k + 1 < xs.length; k += 2) { if (cx >= xs[k] && cx <= xs[k + 1]) return [cx, cy]; if (!best || xs[k + 1] - xs[k] > best[1] - best[0]) best = [xs[k], xs[k + 1]]; }
  return best ? [(best[0] + best[1]) / 2, cy] : [cx, cy];
}
/** Quả có viền (cà rốt): tô nhẹ, viền chấm 2 lớp theo đúng hình quả, số thứ tự ghi ngay trên quả. */
export function paintOutline(ctx, d, P, hot, n, zf = 1) {
  const col = color(d.ripeness), hasP = d.poly?.length >= 3;
  ctx.save();
  if (hasP) smoothPath(ctx, d.poly, P);
  else {  // không tách được hình củ: viên nang theo khung
    const [a, b] = P(d.box[0], d.box[1]), [e, f] = P(d.box[2], d.box[3]);
    ctx.beginPath(); rrect(ctx, a, b, e - a, f - b, Math.min(e - a, f - b) / 2);
  }
  ctx.fillStyle = col + (hot ? '42' : '1C'); ctx.fill();
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.setLineDash([]); ctx.lineWidth = 4.6 / zf; ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.stroke();
  ctx.setLineDash([2.2 / zf, 5.2 / zf]); ctx.lineWidth = (hot ? 3.4 : 2.8) / zf; ctx.strokeStyle = hot ? '#fff' : col; ctx.stroke();
  if (n != null) {
    const [x, y] = hasP ? centerOf(d.poly) : [(d.box[0] + d.box[2]) / 2, (d.box[1] + d.box[3]) / 2], [cx, cy] = P(x, y), txt = String(n), fs = 13 / zf;
    ctx.setLineDash([]); ctx.font = `800 ${fs}px "Be Vietnam Pro",system-ui,sans-serif`;
    const R = Math.max(fs * 0.85, ctx.measureText(txt).width / 2 + 5 / zf);
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fillStyle = col; ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 5 / zf; ctx.fill(); ctx.shadowBlur = 0;
    ctx.lineWidth = 2 / zf; ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(txt, cx, cy + fs * 0.05);
  }
  ctx.restore();
}
const rrect = (ctx, x, y, w, h, r) => { r = Math.min(r, w / 2, h / 2); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); };
export function paint(ctx, d, P, shape, hot, ghost = false, n, scale = 1, zf = 1) {
  const col = color(d.ripeness); const [a, b] = P(d.box[0], d.box[1]), [e, f] = P(d.box[2], d.box[3]); const w = e - a, h = f - b;
  ctx.save(); ctx.setLineDash(ghost ? [4, 4] : []);
  if (shape === 'poly' && d.poly) {
    ctx.beginPath(); d.poly.forEach(([x, y], i) => (i ? ctx.lineTo(...P(x, y)) : ctx.moveTo(...P(x, y)))); ctx.closePath();
    ctx.fillStyle = col + (hot ? '66' : '33'); ctx.fill(); ctx.lineWidth = (hot ? 2.5 : 1.5) / zf; ctx.strokeStyle = col; ctx.stroke();
  } else if (shape !== 'none') {
    ctx.beginPath(); rrect(ctx, a, b, w, h, Math.min(6, w / 5));
    if (hot) { ctx.fillStyle = col + '40'; ctx.fill(); }
    ctx.lineWidth = (hot ? 2.5 : shape === 'num' ? 1.4 : 2) / zf; ctx.strokeStyle = shape === 'num' ? col + 'E6' : col; ctx.stroke();
  }
  if (n != null && !ghost && shape !== 'none') {
    const txt = String(n), fs = Math.max(9, Math.min(15, Math.min(w, h) * zf * 0.42)) / zf; ctx.font = `700 ${fs}px "Be Vietnam Pro",system-ui,sans-serif`;
    const tw = ctx.measureText(txt).width, R = Math.max(fs * 0.72, tw / 2 + 3.5);
    const cx = a + w / 2, cy = b - R - 2 / zf;
    ctx.setLineDash([]); ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill();
    ctx.lineWidth = Math.max(1.5 / zf, fs / 7); ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(txt, cx, cy + fs * 0.04);
  }
  ctx.restore();
}

function liveCounter(ctx, v, r) {
  const fr = v.vid.currentTime * (v.res.fps || 25);
  const seen = v.items.filter((t) => v.visible(t) && t.first <= fr);
  const by = { chin: 0, chua_chin: 0, hong: 0 }; for (const t of seen) if (t.ripeness in by) by[t.ripeness]++;
  const x = Math.max(8, r.ox + 10), y = Math.max(8, r.oy + 10), W = 214, H = 64;
  ctx.save(); ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(15,22,17,.78)'; ctx.beginPath(); rrect(ctx, x, y, W, H, 10); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = '600 13px "Be Vietnam Pro",system-ui,sans-serif'; ctx.textBaseline = 'top';
  ctx.fillText('Đã đếm', x + 12, y + 9);
  ctx.font = '700 26px "Be Vietnam Pro",system-ui,sans-serif'; const nStr = String(seen.length); ctx.fillText(nStr, x + 64, y + 4);
  const nw = ctx.measureText(nStr).width; ctx.font = '500 13px "Be Vietnam Pro",system-ui,sans-serif'; ctx.fillText('quả', x + 70 + nw, y + 13);
  let cx = x + 12; ctx.font = '500 12px "Be Vietnam Pro",system-ui,sans-serif';
  for (const [k, lab] of [['chin', 'chín'], ['chua_chin', 'chưa chín'], ['hong', 'hỏng']]) {
    ctx.fillStyle = color(k); ctx.beginPath(); ctx.arc(cx + 4, y + 46, 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#E3EAE2'; const tx = `${by[k]} ${lab}`; ctx.fillText(tx, cx + 11, y + 40); cx += 18 + ctx.measureText(tx).width;
  }
  ctx.restore();
}

const FONT = (px) => `700 ${px}px "Be Vietnam Pro",system-ui,sans-serif`;
const inter = (A, B) => Math.max(0, Math.min(A[2], B[2]) - Math.max(A[0], B[0])) * Math.max(0, Math.min(A[3], B[3]) - Math.max(A[1], B[1]));
const ANG = [-90, -45, -135, 0, 180, -60, -120, -30, -150, 30, 150, 45, 135, 60, 120, 90].map((a) => (a * Math.PI) / 180);
export function layoutLabels(ctx, list, P, order, zf, bounds) {
  const fs = 11 / zf, padX = 4 / zf, padY = 2.5 / zf;
  ctx.save(); ctx.font = FONT(fs);
  const F = list.map((d) => { const [a, b] = P(d.box[0], d.box[1]), [e, f] = P(d.box[2], d.box[3]); return { d, r: [a, b, e, f], cx: (a + e) / 2, cy: (b + f) / 2, n: order.get(d.id) }; });
  const near = 46 / zf;
  for (const o of F) o.crowd = F.reduce((k, q) => k + (Math.abs(q.cx - o.cx) < near && Math.abs(q.cy - o.cy) < near ? 1 : 0), 0);
  const placed = [], out = [];
  for (const o of [...F].sort((p, q) => q.crowd - p.crowd || p.n - q.n)) {
    const txt = String(o.n ?? ''), w = ctx.measureText(txt).width + padX * 2, h = fs + padY * 2, A = w * h;
    const rad = Math.max(o.r[2] - o.r[0], o.r[3] - o.r[1]) / 2;
    let best = null;
    for (const [gi, gap] of [7, 15, 26, 40, 58, 80].entries()) {
      for (const t of ANG) {
        const dist = rad + gap / zf + Math.hypot(w * Math.cos(t), h * Math.sin(t)) / 2;
        const lx = o.cx + Math.cos(t) * dist, ly = o.cy + Math.sin(t) * dist;
        const R = [lx - w / 2, ly - h / 2, lx + w / 2, ly + h / 2];
        let cost = gi * 0.35 + (ANG.indexOf(t) / ANG.length) * 0.2;
        if (R[0] < bounds[0] || R[1] < bounds[1] || R[2] > bounds[2] || R[3] > bounds[3]) cost += 50;
        for (const q of F) { const v = inter(R, q.r); if (v) cost += (v / A) * (q === o ? 9 : 6); }
        for (const L of placed) { const v = inter([R[0] - 1.5 / zf, R[1] - 1.5 / zf, R[2] + 1.5 / zf, R[3] + 1.5 / zf], L.R); if (v) cost += (v / A) * 14 + 2; }
        for (const k of [0.35, 0.6, 0.85]) { const px = o.cx + (lx - o.cx) * k, py = o.cy + (ly - o.cy) * k; for (const q of F) if (q !== o && px > q.r[0] && px < q.r[2] && py > q.r[1] && py < q.r[3]) cost += 0.6; }
        if (!best || cost < best.cost) best = { cost, R, lx, ly, t };
      }
      if (best.cost < 1) break;
    }
    const L = { d: o.d, txt, R: best.R, x: best.R[0], y: best.R[1], w, h, fs, lx: best.lx, ly: best.ly, cx: o.cx, cy: o.cy, fr: o.r };
    placed.push(L); out.push(L);
  }
  ctx.restore();
  return out;
}
function edgePoint(r, cx, cy, tx, ty) {
  const dx = tx - cx, dy = ty - cy, hw = (r[2] - r[0]) / 2, hh = (r[3] - r[1]) / 2;
  const k = Math.min(hw / Math.abs(dx || 1e-9), hh / Math.abs(dy || 1e-9));
  return [cx + dx * Math.min(k, 1), cy + dy * Math.min(k, 1)];
}
export function drawCallouts(ctx, labels, zf, hot) {
  if (!labels?.length) return;
  ctx.save(); ctx.setLineDash([]); ctx.lineCap = 'round';
  const order = [...labels].sort((a, b) => (a.d.id === hot) - (b.d.id === hot));
  for (const L of order) {
    const col = color(L.d.ripeness), on = L.d.id === hot;
    const [ax, ay] = edgePoint(L.fr, L.cx, L.cy, L.lx, L.ly);
    const ang = Math.atan2(L.ly - ay, L.lx - ax), len = Math.hypot(L.lx - ax, L.ly - ay);
    const ex = L.lx - Math.cos(ang) * Math.min(len, Math.min(L.w, L.h) / 2), ey = L.ly - Math.sin(ang) * Math.min(len, Math.min(L.w, L.h) / 2);
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ex, ey);
    ctx.strokeStyle = 'rgba(8,14,10,.6)'; ctx.lineWidth = (on ? 4 : 3) / zf; ctx.stroke();
    ctx.strokeStyle = on ? '#fff' : col; ctx.lineWidth = (on ? 2 : 1.3) / zf; ctx.stroke();
    const ah = 5 / zf, aw = 3.2 / zf;
    ctx.beginPath(); ctx.moveTo(ax, ay);
    ctx.lineTo(ax + Math.cos(ang) * ah - Math.sin(ang) * aw, ay + Math.sin(ang) * ah + Math.cos(ang) * aw);
    ctx.lineTo(ax + Math.cos(ang) * ah + Math.sin(ang) * aw, ay + Math.sin(ang) * ah - Math.cos(ang) * aw);
    ctx.closePath(); ctx.fillStyle = on ? '#fff' : col; ctx.fill();
  }
  for (const L of order) {
    const col = color(L.d.ripeness), on = L.d.id === hot, g = on ? 1.25 : 1;
    const w = L.w * g, h = L.h * g, x = L.lx - w / 2, y = L.ly - h / 2;
    ctx.beginPath(); rrect(ctx, x, y, w, h, h / 2);
    ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 4 / zf; ctx.fillStyle = col; ctx.fill(); ctx.shadowBlur = 0;
    ctx.lineWidth = (on ? 1.8 : 1.2) / zf; ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.font = FONT(L.fs * g); ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(L.txt, L.lx, L.ly + L.fs * g * 0.05);
  }
  ctx.restore();
}
