import { num } from '../core/format.js';
import * as db from '../services/db.js';
import * as api from '../services/api.js';
import { CROPS, RIPENESS } from '../services/config.js';
import { summarize, sumTotal, yieldG } from '../services/stats.js';
import { Viewer } from './viewer.js';
import { color } from './glyph.js';

export const toItems = (a) => (a.dets || []).map((d, i) => Array.isArray(d) ? { id: i + 1, box: d.slice(0, 4), crop: d[4], ripeness: d[5], conf: d[6], stage: d[7] }
  : { id: i + 1, box: [d.x1, d.y1, d.x2, d.y2], crop: d.crop, ripeness: d.rip, conf: d.conf, stage: d.stage, manual: !!d.manual });

export function boxEditor(root, a, { onChange } = {}) {
  const crops = Object.keys(a.summary || {}).filter((c) => CROPS[c]).sort((x, y) => sumTotal(a.summary[y]) - sumTotal(a.summary[x]));
  const mainCrop = crops[0] || (a.cropMode && a.cropMode !== 'auto' ? a.cropMode : 'hong');
  root.innerHTML = `<div class="edit-bar">
      <div class="seg" role="group" aria-label="Độ chín">${['chin', 'chua_chin', 'hong'].map((r, i) => `<button data-r="${r}" aria-pressed="${!i}" title="Phím ${i + 1}"><i style="background:${color(r)}"></i>${RIPENESS[r]}<kbd>${i + 1}</kbd></button>`).join('')}</div>
      <select class="be-crop" aria-label="Loại quả">${Object.entries(CROPS).map(([k, v]) => `<option value="${k}" ${k === mainCrop ? 'selected' : ''}>${v}</option>`).join('')}</select>
      <button class="btn ghost small be-del" disabled title="Phím Delete">Xoá khung</button>
      <button class="btn ghost small be-undo" disabled title="Ctrl+Z">Hoàn tác</button>
      <span class="grow"></span><span class="eb-n"></span></div>
    <div class="be-view"></div>`;
  const $ = (q) => root.querySelector(q);
  const V = new Viewer($('.be-view')); V.editing = true; V.shape = 'box';
  let items = toItems(a); const hist = []; let sel = null, draft = null, rip = 'chin', changed = false;
  const origIds = new Set(items.map((d) => d.id));
  V.load(a.thumb, 'image');
  const snap = () => { hist.push(items.map((d) => ({ ...d, box: [...d.box] }))); if (hist.length > 50) hist.shift(); };
  const refresh = () => {
    V.set({ width: a.thumbW, height: a.thumbH }, items);
    const add = items.filter((d) => d.manual).length, rem = [...origIds].filter((id) => !items.some((d) => d.id === id)).length;
    $('.eb-n').innerHTML = `<b>${num(items.length)} quả</b>${add ? ` <span class="eb-add">+${add} vẽ thêm</span>` : ''}${rem ? ` <span class="eb-rem">−${rem} đã xoá</span>` : ''}`;
    $('.be-del').disabled = sel == null; $('.be-undo').disabled = !hist.length;
    onChange?.(summarize(items), items.length, changed);
  };
  const setRip = (r) => { rip = r; $('.seg').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.r === r)); };
  const hitAt = (x, y) => items.filter((d) => x >= d.box[0] && x <= d.box[2] && y >= d.box[1] && y <= d.box[3]).sort((p, q) => (p.box[2] - p.box[0]) * (p.box[3] - p.box[1]) - (q.box[2] - q.box[0]) * (q.box[3] - q.box[1]))[0];
  V.overlay = (ctx, P) => {
    const box = (b, col, dash) => { const [x1, y1] = P(b[0], b[1]), [x2, y2] = P(b[2], b[3]); ctx.save(); ctx.setLineDash(dash); ctx.lineWidth = 2.5 / V.z; ctx.strokeStyle = col; ctx.strokeRect(x1, y1, x2 - x1, y2 - y1); ctx.fillStyle = col + '22'; ctx.fillRect(x1, y1, x2 - x1, y2 - y1); ctx.restore(); };
    const sd = items.find((d) => d.id === sel);
    if (sd) {
      box(sd.box, '#FFFFFF', [6 / V.z, 4 / V.z]);
      const [hx, hy] = P(sd.box[2], sd.box[1]), R = 11 / V.z;
      ctx.save(); ctx.beginPath(); ctx.arc(hx, hy, R, 0, Math.PI * 2); ctx.fillStyle = '#E5484D'; ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 6 / V.z; ctx.fill(); ctx.shadowBlur = 0;
      ctx.lineWidth = 2 / V.z; ctx.strokeStyle = '#fff'; ctx.stroke(); ctx.beginPath(); const k = R * 0.42; ctx.moveTo(hx - k, hy - k); ctx.lineTo(hx + k, hy + k); ctx.moveTo(hx + k, hy - k); ctx.lineTo(hx - k, hy + k); ctx.stroke(); ctx.restore();
    }
    if (draft) { const [x0, y0, x1, y1] = draft; box([Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)], color(rip), [5 / V.z, 3 / V.z]); }
  };
  const cv = V.canvas;
  const onHandle = (x, y) => { const sd = items.find((d) => d.id === sel); if (!sd) return false; const r = 13 / (V.z * V.rect().s); return Math.hypot(x - sd.box[2], y - sd.box[1]) <= r; };
  cv.addEventListener('contextmenu', (e) => { e.preventDefault(); const [x, y] = V.toImage(e), h = hitAt(x, y); if (h) { sel = h.id; del(); } });
  cv.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const [x, y] = V.toImage(e);
    if (onHandle(x, y)) { del(); return; }
    const h = hitAt(x, y);
    if (h) { sel = h.id; setRip(h.ripeness); $('.be-crop').value = h.crop; refresh(); return; }
    sel = null; draft = [x, y, x, y]; cv.setPointerCapture(e.pointerId); refresh();
  });
  cv.addEventListener('pointermove', (e) => { if (!draft) return; const [x, y] = V.toImage(e); draft[2] = Math.max(0, Math.min(a.thumbW, x)); draft[3] = Math.max(0, Math.min(a.thumbH, y)); V.draw(); });
  cv.addEventListener('pointerup', () => {
    if (!draft) return; const [x0, y0, x1, y1] = draft; draft = null;
    if (Math.abs(x1 - x0) >= 4 && Math.abs(y1 - y0) >= 4) {
      snap(); const id = items.reduce((m, d) => Math.max(m, d.id), 0) + 1;
      items.push({ id, box: [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)].map((v) => Math.round(v * 10) / 10), crop: $('.be-crop').value, ripeness: rip, conf: null, stage: null, manual: true });
      sel = id; changed = true;
    }
    refresh();
  });
  const pickRip = (r) => { setRip(r); const d = items.find((x) => x.id === sel); if (d && d.ripeness !== r) { snap(); d.ripeness = r; changed = true; } refresh(); };
  $('.seg').onclick = (e) => { const b = e.target.closest('[data-r]'); if (b) pickRip(b.dataset.r); };
  $('.be-crop').onchange = () => { const d = items.find((x) => x.id === sel); if (d) { snap(); d.crop = $('.be-crop').value; changed = true; refresh(); } };
  const del = () => { if (sel == null) return; snap(); items = items.filter((d) => d.id !== sel); sel = null; changed = true; refresh(); };
  const undo = () => { if (!hist.length) return; items = hist.pop(); sel = null; changed = true; refresh(); };
  $('.be-del').onclick = del; $('.be-undo').onclick = undo;
  const onKey = (e) => {
    if (!root.isConnected) return removeEventListener('keydown', onKey);
    if (e.target?.closest?.('input, select, textarea')) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); del(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
    else if (['1', '2', '3'].includes(e.key)) pickRip(['chin', 'chua_chin', 'hong'][+e.key - 1]);
    else if (e.key === 'Escape') { sel = null; draft = null; refresh(); }
  };
  addEventListener('keydown', onKey);
  refresh();
  async function save() {
    const sum = summarize(items);
    const rec = { ...a, dets: items.map((d) => ({ x1: d.box[0], y1: d.box[1], x2: d.box[2], y2: d.box[3], crop: d.crop, rip: d.ripeness, conf: d.conf ?? null, stage: d.stage ?? null, ...(d.manual ? { manual: true } : {}) })),
      summary: sum, total: items.length, ripe: Object.values(sum).reduce((t, s) => t + s.chin, 0), yieldG: yieldG(sum), edited: true, reviewedAt: new Date().toISOString() };
    await db.analyses.save(rec);
    let learned = null;
    try { learned = await api.learnSample(await (await fetch(a.thumb)).blob(), items.map((d) => ({ box: d.box, crop: d.crop, ripeness: d.ripeness })), a.id); } catch {}
    changed = false; return { rec, learned };
  }
  return { save, isDirty: () => changed, count: () => items.length, destroy: () => { removeEventListener('keydown', onKey); V.destroy(); } };
}
