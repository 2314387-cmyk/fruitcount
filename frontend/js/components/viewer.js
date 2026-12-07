// Khung xem ảnh/video có lớp vẽ khung quả, rê chuột hiện thông tin, dùng cho trang Phân tích và Chi tiết.
import { CROPS, RIPENESS } from '../services/config.js';
import { color } from './glyph.js';

export const fruitLabel = (d) => `${CROPS[d.crop] || d.crop} · ${RIPENESS[d.ripeness] || d.ripeness}${d.stage ? ` (giai đoạn ${d.stage})` : ''}`;

export class Viewer {
  constructor(root, { onHover } = {}) {
    this.root = root; this.onHover = onHover;
    root.classList.add('viewer');
    root.innerHTML = `<div class="v-stage"><img alt="" hidden><video controls playsinline hidden></video><canvas></canvas></div>
      <div class="v-tools" role="toolbar" aria-label="Phóng to ảnh"><button type="button" data-z="in" aria-label="Phóng to">+</button><button type="button" data-z="out" aria-label="Thu nhỏ">−</button><button type="button" data-z="fit" aria-label="Vừa khung">1:1</button><button type="button" data-z="full" aria-label="Toàn màn hình">⛶</button></div>
      <div class="v-zoomtag" hidden></div><div class="v-tip" hidden></div><div class="v-busy" hidden><span></span><p></p></div>`;
    this.stage = root.firstElementChild; [this.img, this.vid, this.canvas] = this.stage.children;
    [, this.tools, this.ztag, this.tip, this.busyEl] = root.children;
    this.z = 1; this.tx = 0; this.ty = 0;
    this.tools.addEventListener('click', (e) => { const b = e.target.closest('[data-z]'); if (!b) return; const r = root.getBoundingClientRect(), c = [r.width / 2, r.height / 2];
      ({ in: () => this.zoomAt(this.z * 1.6, ...c), out: () => this.zoomAt(this.z / 1.6, ...c), fit: () => this.zoomAt(1, ...c), full: () => this.fullscreen() })[b.dataset.z](); });
    // Ctrl + lăn chuột hoặc lăn khi đang phóng to: zoom quanh con trỏ; nhấp đúp: zoom x2; kéo: di chuyển
    root.addEventListener('wheel', (e) => { if (this.kind !== 'image' || (!e.ctrlKey && this.z === 1)) return; e.preventDefault(); const r = root.getBoundingClientRect(); this.zoomAt(this.z * (e.deltaY < 0 ? 1.25 : 0.8), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
    this.canvas.addEventListener('dblclick', (e) => { const r = root.getBoundingClientRect(); this.zoomAt(this.z >= 4 ? 1 : this.z * 2, e.clientX - r.left, e.clientY - r.top); });
    let drag = null;
    this.canvas.addEventListener('pointerdown', (e) => { if (this.z === 1) return; drag = { x: e.clientX, y: e.clientY, tx: this.tx, ty: this.ty, moved: false }; this.canvas.setPointerCapture(e.pointerId); });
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
    if (this.z === 1) { this.tx = 0; this.ty = 0; } else {   // không cho kéo ảnh ra khỏi khung
      this.tx = Math.min(0, Math.max(w - w * this.z, this.tx)); this.ty = Math.min(0, Math.max(h - h * this.z, this.ty)); }
    this.stage.style.transform = this.z === 1 ? '' : `translate(${this.tx}px,${this.ty}px) scale(${this.z})`;
    this.root.classList.toggle('zoomed', this.z > 1);
    this.ztag.hidden = this.z === 1; this.ztag.textContent = `${Math.round(this.z * 100)}% · kéo để di chuyển, nhấp đúp để phóng thêm`;
  }
  fullscreen() { if (document.fullscreenElement) document.exitFullscreen(); else this.root.requestFullscreen?.().catch(() => {}); }
  load(src, kind) {
    this.z = 1; this.applyT(); this.tools.hidden = kind !== 'image';
    this.kind = kind; this.img.hidden = kind !== 'image'; this.vid.hidden = kind !== 'video';
    this.canvas.style.pointerEvents = kind === 'image' ? 'auto' : 'none';
    if (kind === 'image') this.img.src = src; else this.vid.src = src;
  }
  set(res, items) { this.res = res; this.items = items || []; this.order = numbering(this.items, this.kind); this.draw(); }
  num(id) { return this.order.get(id); }
  busy(on, text = '') { this.busyEl.hidden = !on; this.busyEl.lastElementChild.textContent = text; }
  visible(d) { return !this.hidden.has(`${d.crop}|${d.ripeness}`); }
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
    const dpr = Math.min((devicePixelRatio || 1) * this.z, 4096 / Math.max(r.vw, r.vh, 1));   // nét chữ khi phóng to
    c.width = r.vw * dpr; c.height = r.vh * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, r.vw, r.vh);
    if (!this.res || this.shape === 'none') return;
    const P = (x, y) => [r.ox + x * r.s, r.oy + y * r.s];
    if (this.kind === 'image') { for (const d of this.items) if (this.visible(d)) paint(ctx, d, P, this.shape, d.id === this.hover, false, this.order.get(d.id), r.s, this.z); return; }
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
    const x = ((e.clientX - sr.left) / this.z - r.ox) / r.s, y = ((e.clientY - sr.top) / this.z - r.oy) / r.s;
    const hit = this.items.filter((d) => this.visible(d) && x >= d.box[0] && x <= d.box[2] && y >= d.box[1] && y <= d.box[3])
      .sort((a, b) => (a.box[2] - a.box[0]) * (a.box[3] - a.box[1]) - (b.box[2] - b.box[0]) * (b.box[3] - b.box[1]))[0];
    this.setHover(hit?.id ?? null, hit && { x: e.clientX - vr.left, y: e.clientY - vr.top });
  }
  setHover(id, at) {
    this.hover = id; this.draw(); this.onHover?.(id);
    const d = id != null && this.items.find((x) => x.id === id);
    if (!d || !at) { this.tip.hidden = true; return; }
    this.tip.innerHTML = this.kind === 'video' ? `Quả số ${this.order.get(d.id)} · ${fruitLabel(d)}<br>${d.frames} khung · đồng thuận ${Math.round(d.vote_share * 100)}%`
      : `Quả số ${this.order.get(d.id)} · ${fruitLabel(d)}${d.conf != null ? `<br>tin cậy ${Math.round(d.conf * 100)}%` : ''}${d.w ? ` · ${Math.round(d.w)}×${Math.round(d.h)} px` : ''}`;
    this.tip.hidden = false;
    this.tip.style.left = Math.max(6, Math.min(at.x + 12, this.root.clientWidth - this.tip.offsetWidth - 8)) + 'px';
    this.tip.style.top = Math.max(at.y - 46, 6) + 'px';
  }
  seekTo(frame) { if (this.res) { this.vid.pause(); this.vid.currentTime = frame / this.res.fps + 0.001; } }
  // Ảnh có khung đã vẽ sẵn (để lưu / báo cáo)
  snapshot(maxW, withBoxes = true) {
    const m = this.kind === 'video' ? this.vid : this.img, nw = this.res.width, nh = this.res.height, s = Math.min(1, maxW / nw);
    const c = document.createElement('canvas'); c.width = Math.round(nw * s); c.height = Math.round(nh * s);
    const ctx = c.getContext('2d'); ctx.drawImage(m, 0, 0, c.width, c.height);
    if (withBoxes) {
      const P = (x, y) => [x * s, y * s];
      const list = this.kind === 'image' ? this.items.filter((d) => this.visible(d))
        : (this.frameAt(this.vid.currentTime) || []).map(([id, a, b, e, f]) => ({ ...(this.items.find((t) => t.id === id) || { ripeness: 'chua_ro' }), box: [a, b, e, f], poly: null }));
      for (const d of list) paint(ctx, d, P, this.shape === 'none' ? 'num' : this.shape, false, false, this.order.get(d.id), s);
    }
    return { url: c.toDataURL('image/jpeg', 0.8), w: c.width, h: c.height, s };
  }
}
// Đánh số theo thứ tự đọc: từ trên xuống theo hàng, trong hàng từ trái sang phải (ảnh);
// theo thứ tự xuất hiện (video). Số hiển thị = số thứ tự đếm, không phải mã nội bộ.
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
const rrect = (ctx, x, y, w, h, r) => { r = Math.min(r, w / 2, h / 2); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); };
// shape: 'num' (khung mảnh + số giữa quả) | 'box' | 'poly' | 'none'
export function paint(ctx, d, P, shape, hot, ghost = false, n, scale = 1, zf = 1) {
  const col = color(d.ripeness); const [a, b] = P(d.box[0], d.box[1]), [e, f] = P(d.box[2], d.box[3]); const w = e - a, h = f - b;
  ctx.save(); ctx.setLineDash(ghost ? [4, 4] : []);
  if (shape === 'poly' && d.poly) {
    ctx.beginPath(); d.poly.forEach(([x, y], i) => (i ? ctx.lineTo(...P(x, y)) : ctx.moveTo(...P(x, y)))); ctx.closePath();
    ctx.fillStyle = col + (hot ? '66' : '33'); ctx.fill(); ctx.lineWidth = (hot ? 2.5 : 1.5) / zf; ctx.strokeStyle = col; ctx.stroke();
  } else if (shape !== 'none') {
    ctx.beginPath(); rrect(ctx, a, b, w, h, Math.min(6, w / 5));
    if (hot) { ctx.fillStyle = col + '40'; ctx.fill(); }
    ctx.lineWidth = (hot ? 3 : shape === 'num' ? 1.5 : 2) / zf; ctx.strokeStyle = shape === 'num' ? col + 'CC' : col; ctx.stroke();
  }
  if (n != null && !ghost && shape !== 'none') {
    // nhãn số: tròn đặc màu độ chín, viền trắng, cỡ theo kích thước quả
    const txt = String(n), fs = Math.max(9, Math.min(15, Math.min(w, h) * zf * 0.42)) / zf; ctx.font = `700 ${fs}px "Be Vietnam Pro",system-ui,sans-serif`;
    const tw = ctx.measureText(txt).width, R = Math.max(fs * 0.72, tw / 2 + 3.5);
    const cx = a + w / 2, cy = shape === 'num' ? b + h / 2 : b + R * 0.9;
    ctx.setLineDash([]); ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill();
    ctx.lineWidth = Math.max(1.5 / zf, fs / 7); ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(txt, cx, cy + fs * 0.04);
  }
  ctx.restore();
}

// Bộ đếm chạy trên video: số quả duy nhất đã xuất hiện tính tới thời điểm đang xem (tăng dần khi phát)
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
