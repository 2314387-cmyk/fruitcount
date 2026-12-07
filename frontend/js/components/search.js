// Tìm nhanh toàn ứng dụng (Ctrl+K hoặc phím /): vườn, lô, lần phân tích, nhật ký, trang và thao tác.
// Gõ không dấu vẫn ra ("hong gion" khớp "Hồng giòn"); phần khớp được tô sáng.
import { esc } from '../core/dom.js';
import { go } from '../core/router.js';
import * as db from '../services/db.js';
import { CROPS, saveSettings } from '../services/config.js';
import { num, d } from '../core/format.js';

// ---------- So khớp không dấu ----------
const fold1 = (c) => {
  if (c === 'đ' || c === 'Đ') return 'd';
  const f = c.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  return f.length === 1 ? f : '\u0000';
};
export const fold = (s) => [...String(s ?? '')].map(fold1).join('');
export const tokens = (q) => fold(q).split(/\s+/).filter(Boolean);
export const matches = (hay, T) => { const h = fold(hay); return T.every((t) => h.includes(t)); };

// Tô sáng các đoạn khớp, giữ nguyên chữ có dấu
export function hl(text, T) {
  const chars = [...String(text ?? '')];
  if (!T || !T.length) return esc(chars.join(''));
  const f = chars.map(fold1).join(''), on = new Array(chars.length).fill(false);
  for (const t of T) { let i = f.indexOf(t); while (i >= 0) { for (let k = i; k < i + t.length; k++) on[k] = true; i = f.indexOf(t, i + 1); } }
  let out = '', open = false;
  chars.forEach((c, i) => { if (on[i] !== open) { out += on[i] ? '<mark>' : '</mark>'; open = on[i]; } out += esc(c); });
  return out + (open ? '</mark>' : '');
}

// ---------- Nguồn dữ liệu ----------
const I = {
  page: '<path d="M7 3h7l5 5v13H7zM14 3v5h5"/>',
  act: '<path d="M13 3 4 14h7l-1 7 9-11h-7z"/>',
  farm: '<path d="M3 20h18M5 20V10l7-5 7 5v10M10 20v-5h4v5"/>',
  plot: '<path d="M4 5h7v6H4zM13 5h7v6h-7zM4 13h7v6H4zM13 13h7v6h-7z"/>',
  log: '<path d="M6 3h11a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6zM9 8h6M9 12h6M9 16h3"/>',
  recent: '<path d="M12 7v5l3 2"/><circle cx="12" cy="12" r="8.5"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
};
const svg = (p) => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
const KIND = { farm: 'Vườn', plot: 'Lô', analysis: 'Lần phân tích', log: 'Nhật ký', page: 'Trang', act: 'Thao tác' };
const SCOPES = [['', 'Tất cả'], ['farm', 'Vườn'], ['plot', 'Lô'], ['analysis', 'Phân tích'], ['log', 'Nhật ký'], ['page', 'Trang']];

const PAGES = [
  ['/', 'Tổng quan', 'trang chu dashboard so lieu'],
  ['/analyze', 'Phân tích', 'dem qua anh video tai len upload nhan dien'],
  ['/history', 'Lịch sử phân tích', 'ket qua cu lan dem truoc'],
  ['/farms', 'Vườn và lô', 'tao vuon them lo quan ly'],
  ['/journal', 'Nhật ký vườn', 'tuoi bon phan phun thuoc thu hoach chi phi'],
  ['/reports', 'Báo cáo', 'du bao thu hoach xuat csv pdf'],
  ['/model', 'Mô hình AI', 'yolo map do chinh xac huan luyen'],
  ['/label', 'Đánh dấu quả', 'dap an chuan gold gan nhan'],
  ['/map', 'Bản đồ', 'gps vi tri toa do'],
  ['/help', 'Hướng dẫn', 'cach dung hoi dap chup anh'],
  ['/settings', 'Cài đặt', 'api firebase giao dien sao luu'],
  ['/profile', 'Hồ sơ tài khoản', 'doi mat khau ten email'],
];
function actions() {
  const dark = document.documentElement.dataset.theme === 'dark' || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);
  return [
    { kind: 'act', title: 'Phân tích ảnh hoặc video mới', sub: 'Tải lên và đếm quả', kw: 'dem moi upload', href: '#/analyze' },
    { kind: 'act', title: 'Thêm vườn mới', sub: 'Tạo vườn, rồi chia lô', kw: 'tao vuon', href: '#/farms?new=1' },
    { kind: 'act', title: 'Ghi nhật ký vườn', sub: 'Tưới, bón phân, thu hoạch…', kw: 'them nhat ky', href: '#/journal' },
    { kind: 'act', title: dark ? 'Chuyển giao diện sáng' : 'Chuyển giao diện tối', sub: 'Đổi màu toàn ứng dụng', kw: 'theme sang toi dark light mau', run: () => saveSettings({ theme: dark ? 'light' : 'dark' }) },
  ];
}
async function collect() {
  const S = await db.snapshot(), out = [];
  for (const f of S.farms) {
    const n = S.plots.filter((p) => p.farmId === f.id).length;
    out.push({ kind: 'farm', title: f.name, sub: [f.address || 'Chưa có địa chỉ', `${n} lô`, f.areaHa ? `${f.areaHa} ha` : ''].filter(Boolean).join(' · '), kw: '', href: `#/farms/${f.id}` });
  }
  for (const p of S.plots) {
    const f = S.farmById[p.farmId];
    out.push({ kind: 'plot', crop: p.crop, title: p.name, sub: [CROPS[p.crop], f?.name, p.trees ? `${num(p.trees)} cây` : ''].filter(Boolean).join(' · '), kw: `${p.note || ''}`, href: `#/farms/${p.farmId}` });
  }
  for (const a of S.analyses.slice(0, 400)) {
    const p = S.plotById[a.plotId], cs = Object.keys(a.summary || {}).filter((c) => CROPS[c]);
    const sum = (k) => cs.reduce((n, c) => n + (a.summary[c]?.[k] || 0), 0);
    out.push({ kind: 'analysis', thumb: a.thumb, crop: cs[0], title: a.fileName || 'Lần phân tích',
      sub: [`${num(a.total)} quả`, cs.map((c) => CROPS[c]).join(', '), p?.name || 'Chưa gắn lô', d(a.takenAt || a.createdAt)].filter(Boolean).join(' · '),
      kw: [a.kind === 'video' || a.video ? 'video' : 'anh', a.note, S.farmById[a.farmId]?.name, sum('chin') ? 'chin' : '', sum('chua_chin') ? 'chua chin xanh' : '', sum('hong') ? 'qua hu' : ''].filter(Boolean).join(' '),
      href: `#/analysis/${a.id}` });
  }
  const { LOG_TYPES } = await import('../pages/journal.js');
  for (const l of S.logs.slice(0, 400)) {
    const p = S.plotById[l.plotId];
    out.push({ kind: 'log', title: `${LOG_TYPES[l.type]?.label || 'Nhật ký'}${l.note ? ` – ${l.note}` : ''}`, sub: [p?.name || 'Cả vườn', d(l.date), l.qtyKg ? `${num(l.qtyKg, 1)} kg` : ''].filter(Boolean).join(' · '), kw: '', href: '#/journal' });
  }
  for (const [h, t, kw] of PAGES) out.push({ kind: 'page', title: t, sub: `Mở trang ${t.toLowerCase()}`, kw, href: `#${h}` });
  return out;
}

function score(it, T, q) {
  const t = fold(it.title), qq = fold(q.trim());
  let s = t === qq ? 120 : t.startsWith(qq) ? 90 : 0;
  for (const k of T) { if (t.split(/\s+/).some((w) => w.startsWith(k))) s += 25; else if (t.includes(k)) s += 12; else s += 2; }
  return s + ({ act: 4, page: 3, farm: 6, plot: 5, analysis: 2, log: 1 }[it.kind] || 0);
}

// ---------- Gần đây ----------
const RK = 'fc.searchRecent';
const recentGet = () => { try { return JSON.parse(localStorage.getItem(RK) || '[]'); } catch { return []; } };
const recentAdd = (it) => { if (!it.href) return; try { const r = recentGet().filter((x) => x.href !== it.href || x.title !== it.title); r.unshift({ kind: it.kind, title: it.title, sub: it.sub, href: it.href, crop: it.crop }); localStorage.setItem(RK, JSON.stringify(r.slice(0, 6))); } catch { /* bộ nhớ trình duyệt bị chặn */ } };

// ---------- Giao diện ----------
let root, items = [], shown = [], active = 0, scope = '', data = null, lastFocus = null;

export function initSearch() {
  addEventListener('keydown', (e) => {
    const typing = e.target.closest?.('input, textarea, select, [contenteditable="true"]');
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); root ? close() : openSearch(); }
    else if (e.key === '/' && !typing && !root && document.querySelector('.shell')) { e.preventDefault(); openSearch(); }
  });
  addEventListener('hashchange', () => root && close(true));
}

export async function openSearch(q = '', sc = '') {
  if (!document.querySelector('.shell')) return;
  if (root) { input().value = q; render(); return; }
  lastFocus = document.activeElement; scope = sc;
  root = document.createElement('div'); root.className = 'cmdk'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'Tìm kiếm');
  root.innerHTML = `<div class="cmdk-back" data-close></div>
  <div class="cmdk-panel">
    <div class="cmdk-in">${svg(I.search)}<input type="text" role="combobox" aria-expanded="true" aria-controls="cmdkList" aria-autocomplete="list" autocomplete="off" spellcheck="false"
      placeholder="Tìm vườn, lô, lần phân tích, nhật ký, trang…" value="${esc(q)}"><kbd data-close>Esc</kbd></div>
    <div class="cmdk-scope" role="tablist" aria-label="Phạm vi tìm">${SCOPES.map(([k, l]) => `<button role="tab" data-scope="${k}" aria-selected="${k === scope}">${l}<i></i></button>`).join('')}</div>
    <div class="cmdk-list" id="cmdkList" role="listbox"><div class="cmdk-load"><span></span><span></span><span></span></div></div>
    <div class="cmdk-foot"><span><kbd>↑</kbd><kbd>↓</kbd> chọn</span><span><kbd>Enter</kbd> mở</span><span><kbd>Tab</kbd> đổi phạm vi</span><span class="cmdk-n"></span></div>
  </div>`;
  document.body.append(root); document.body.classList.add('cmdk-on');
  requestAnimationFrame(() => root.classList.add('in'));
  const inp = input(); inp.focus(); inp.setSelectionRange(q.length, q.length);
  inp.addEventListener('input', render);
  inp.addEventListener('keydown', onKey);
  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) return close();
    const sb = e.target.closest('[data-scope]'); if (sb) { scope = sb.dataset.scope; render(); inp.focus(); return; }
    const it = e.target.closest('.cmdk-it'); if (it) { e.preventDefault(); pick(+it.dataset.i); }
  });
  root.addEventListener('pointermove', (e) => { const it = e.target.closest('.cmdk-it'); if (it && +it.dataset.i !== active) setActive(+it.dataset.i, false); });
  try { data = await collect(); } catch (err) { console.error(err); data = []; }
  if (root) render();
}
const input = () => root.querySelector('.cmdk-in input');

function close(fast) {
  if (!root) return; const r = root; root = null; data = null;
  document.body.classList.remove('cmdk-on');
  if (fast) r.remove(); else { r.classList.remove('in'); r.classList.add('out'); setTimeout(() => r.remove(), 180); }
  if (!fast && lastFocus?.focus) lastFocus.focus();
}

function onKey(e) {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (shown.length) setActive((active + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % shown.length); }
  else if (e.key === 'Enter') { e.preventDefault(); if (shown.length) pick(active); }
  else if (e.key === 'Escape') { e.preventDefault(); input().value ? (input().value = '', render()) : close(); }
  else if (e.key === 'Tab') { e.preventDefault(); const i = SCOPES.findIndex(([k]) => k === scope); scope = SCOPES[(i + (e.shiftKey ? -1 : 1) + SCOPES.length) % SCOPES.length][0]; render(); }
}

function setActive(i, scroll = true) {
  active = i;
  root.querySelectorAll('.cmdk-it').forEach((el) => { const on = +el.dataset.i === i; el.classList.toggle('on', on); el.setAttribute('aria-selected', on); if (on && scroll) el.scrollIntoView({ block: 'nearest' }); });
  input().setAttribute('aria-activedescendant', `ck-${i}`);
}

function pick(i) {
  const it = shown[i]; if (!it) return;
  if (it.kind !== 'act') recentAdd(it);
  close(true);
  if (it.run) it.run(); else if (it.href) { const h = it.href.slice(1); location.hash === it.href ? dispatchEvent(new HashChangeEvent('hashchange')) : go(h); }
}

function render() {
  if (!root) return;
  const q = input().value, T = tokens(q), list = root.querySelector('#cmdkList');
  root.querySelectorAll('[data-scope]').forEach((b) => b.setAttribute('aria-selected', b.dataset.scope === scope));
  if (!data) return;
  let groups = [];
  if (!T.length) {
    const rec = recentGet().filter((x) => !scope || x.kind === scope).map((x) => ({ ...x, recent: true }));
    if (!scope) groups.push(['Thao tác nhanh', actions()]);
    if (rec.length) groups.push(['Mở gần đây', rec]);
    const pool = data.filter((x) => (scope ? x.kind === scope : x.kind === 'farm' || x.kind === 'plot'));
    if (pool.length) groups.push([scope ? KIND[scope] : 'Vườn và lô', pool.slice(0, scope ? 30 : 6)]);
    if (!scope) groups.push(['Trang', data.filter((x) => x.kind === 'page').slice(0, 6)]);
  } else {
    const pool = [...data, ...actions()].filter((x) => (!scope || x.kind === scope) && matches(`${x.title} ${x.sub} ${x.kw || ''} ${KIND[x.kind]}`, T))
      .map((x) => ({ ...x, s: score(x, T, q) })).sort((a, b) => b.s - a.s);
    const by = {}; for (const x of pool) (by[x.kind] ||= []).push(x);
    groups = Object.entries(by).sort((a, b) => b[1][0].s - a[1][0].s).map(([k, v]) => [`${KIND[k]}${v.length > 1 ? ` · ${v.length}` : ''}`, v.slice(0, scope ? 40 : 6)]);
  }
  // Đếm số kết quả theo phạm vi, hiện trên từng nút phạm vi
  root.querySelectorAll('[data-scope]').forEach((b) => {
    const k = b.dataset.scope; const n = T.length ? data.filter((x) => (!k || x.kind === k) && matches(`${x.title} ${x.sub} ${x.kw || ''} ${KIND[x.kind]}`, T)).length : null;
    b.querySelector('i').textContent = n == null ? '' : n;
  });
  shown = []; let html = '', gi = 0;
  for (const [label, arr] of groups) {
    if (!arr.length) continue;
    html += `<div class="cmdk-g" style="--g:${gi++}"><p class="cmdk-gh">${esc(label)}</p>`;
    for (const it of arr) {
      const i = shown.push(it) - 1;
      const ic = it.thumb ? `<img src="${it.thumb}" alt="" loading="lazy">` : svg(it.recent ? I.recent : I[it.kind] || I.page);
      html += `<a class="cmdk-it k-${it.kind}${it.crop ? ` c-${it.crop}` : ''}" role="option" id="ck-${i}" data-i="${i}" href="${esc(it.href || '#')}" style="--j:${Math.min(i, 12)}">
        <span class="ck-ic">${ic}</span><span class="ck-tx"><b>${hl(it.title, T)}</b><small>${hl(it.sub, T)}</small></span>
        <span class="ck-kind">${KIND[it.kind]}</span><span class="ck-go" aria-hidden="true">↵</span></a>`;
    }
    html += '</div>';
  }
  list.innerHTML = html || `<div class="cmdk-empty">${svg(I.search)}<p>Không tìm thấy “${esc(q)}”.</p><small>Thử bỏ bớt từ, hoặc đổi phạm vi sang “Tất cả”.</small></div>`;
  root.querySelector('.cmdk-n').textContent = T.length ? `${shown.length} kết quả` : '';
  setActive(0);
}

// Nút tìm kiếm trên thanh trên cùng
export const searchTrigger = () => `<button class="search-trigger" id="searchBtn" type="button" aria-label="Tìm kiếm (Ctrl+K)">${svg(I.search)}<span>Tìm vườn, lô, lần đếm…</span><kbd>Ctrl K</kbd></button>`;
