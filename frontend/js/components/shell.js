import { $, esc } from '../core/dom.js';
import { current, logout, authMode } from '../services/auth.js';
import { ROLES } from '../services/config.js';
import * as api from '../services/api.js';
import { go } from '../core/router.js';
import * as db from '../services/db.js';
import { alerts } from '../services/alerts.js';
import { searchTrigger, openSearch } from './search.js';
import { navPill, titleIn } from '../core/motion.js';
import { hasNative } from '../services/app.js';

const NAV = [
  ['/', 'Tổng quan', '<path d="M4 13h6V4H4zm0 7h6v-5H4zm10 0h6v-9h-6zm0-16v5h6V4z"/>'],
  ['/analyze', 'Phân tích', '<path d="M4 7V5a1 1 0 0 1 1-1h2M17 4h2a1 1 0 0 1 1 1v2M20 17v2a1 1 0 0 1-1 1h-2M7 20H5a1 1 0 0 1-1-1v-2"/><circle cx="12" cy="12" r="4"/>', true],
  ['/history', 'Lịch sử', '<path d="M12 7v5l3 2"/><circle cx="12" cy="12" r="8.5"/>', true],
  ['/review', 'Sửa và cải thiện nhận diện AI', '<path d="M4 20h4L18.5 9.5a2.1 2.1 0 0 0-3-3L5 17zM14 7l3 3"/><path d="M19 15v4m-2-2h4"/>', true],
  ['/farms', 'Vườn và lô', '<path d="M3 20h18M5 20V10l7-5 7 5v10M10 20v-5h4v5"/>', true],
  ['/journal', 'Nhật ký vườn', '<path d="M6 3h11a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6zM6 3a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2M9 8h6M9 12h6M9 16h3"/>', true],
  ['/reports', 'Báo cáo', '<path d="M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6"/>', true],
  ['/model', 'Mô hình AI', '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M10 10h4v4h-4zM9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3"/>', true],
  ['/map', 'Bản đồ', '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14"/>', true],
];
const ico = (p, stroke) => `<svg viewBox="0 0 24 24" aria-hidden="true" class="${stroke ? 'st' : 'fl'}">${p}</svg>`;

export function mountShell() {
  const app = $('#app');
  if ($('.shell', app)) return refreshUser();
  app.innerHTML = `<div class="shell">
    <aside class="side" id="side">
      <a class="brand" href="#/"><svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="18" r="11"/><path d="M16 7c2-4 6-4 8-3-2 3-5 4-8 3z"/></svg><span>FruitCount</span></a>
      <nav class="nav">${NAV.filter(([h]) => !(hasNative() && h === '/review')).map(([h, l, p, s]) => `<a href="#${h}" data-path="${h}">${ico(p, s)}<span>${l}</span></a>`).join('')}</nav>
      <div class="side-foot">
        <a href="#/trash" data-path="/trash">${ico('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>', true)}<span>Thùng rác</span></a>
        <a href="#/help" data-path="/help">${ico('<circle cx="12" cy="12" r="8.5"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.7M12 17h.01"/>', true)}<span>Hướng dẫn</span></a>
        <a href="#/settings" data-path="/settings">${ico('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>', true)}<span>Cài đặt</span></a>
        <p class="api" id="apiDot"><i></i><span>${hasNative() ? 'AI trên điện thoại sẵn sàng' : 'Đang kiểm tra máy chủ…'}</span></p>
      </div>
    </aside>
    <div class="main-col">
      <header class="top">
        <button class="btn ghost icon menu-btn" id="menuBtn" aria-label="Mở menu" aria-expanded="false">${ico('<path d="M4 7h16M4 12h16M4 17h16"/>', true)}</button>
        <h1 class="top-title" id="topTitle"></h1>
        ${searchTrigger()}
        <a class="btn primary small" href="#/analyze" id="quickAnalyze">Phân tích mới</a>
        <div class="bell-wrap"><button class="btn ghost icon bell" id="bellBtn" aria-label="Nhắc việc" aria-expanded="false">${ico('<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20a2 2 0 0 0 4 0"/>', true)}<span class="badge" id="bellN" hidden></span></button>
          <div class="menu bell-menu" id="bellMenu" hidden><div class="menu-head"><b>Nhắc việc</b><small>Tự động từ số liệu đếm và nhật ký</small></div><div id="bellList"></div></div></div>
        <div class="user-menu">
          <button class="avatar-btn" id="userBtn" aria-haspopup="true" aria-expanded="false"></button>
          <div class="menu" id="userMenu" hidden>
            <div class="menu-head" id="menuHead"></div>
            <a href="#/profile">Hồ sơ tài khoản</a><a href="#/settings">Cài đặt</a>
            <button id="logoutBtn">Đăng xuất</button>
          </div>
        </div>
      </header>
      <div class="mode-banner" id="modeBanner" hidden>Chế độ cục bộ: dữ liệu chỉ lưu trên trình duyệt này. <a href="#/settings">Kết nối Firebase</a></div>
      <main id="page" tabindex="-1"></main>
    </div>
    <div class="scrim" id="scrim" hidden></div>
  </div>`;
  const side = $('#side'), scrim = $('#scrim'), mb = $('#menuBtn');
  const close = () => { side.classList.remove('open'); scrim.hidden = true; mb.setAttribute('aria-expanded', 'false'); };
  mb.onclick = () => { side.classList.add('open'); scrim.hidden = false; mb.setAttribute('aria-expanded', 'true'); };
  scrim.onclick = close; side.addEventListener('click', (e) => e.target.closest('a') && close());
  const ub = $('#userBtn'), um = $('#userMenu');
  ub.onclick = (e) => { e.stopPropagation(); um.hidden = !um.hidden; ub.setAttribute('aria-expanded', String(!um.hidden)); };
  document.addEventListener('click', (e) => { if (!e.target.closest('.user-menu')) { um.hidden = true; ub.setAttribute('aria-expanded', 'false'); } });
  um.addEventListener('click', (e) => e.target.closest('a') && (um.hidden = true));
  const bb = $('#bellBtn'), bm = $('#bellMenu');
  bb.onclick = (e) => { e.stopPropagation(); bm.hidden = !bm.hidden; bb.setAttribute('aria-expanded', String(!bm.hidden)); };
  document.addEventListener('click', (e) => { if (!e.target.closest('.bell-wrap')) { bm.hidden = true; bb.setAttribute('aria-expanded', 'false'); } });
  bm.addEventListener('click', (e) => e.target.closest('a') && (bm.hidden = true));
  $('#searchBtn').onclick = () => openSearch();
  $('#logoutBtn').onclick = async () => { await logout(); go('/login'); };
  refreshUser(); checkApi();
}
export function refreshUser() {
  const u = current(); if (!u) return;
  const ini = (u.name || u.email).split(/\s+/).map((w) => w[0]).slice(-2).join('').toUpperCase();
  $('#userBtn').innerHTML = `<span class="avatar">${esc(ini)}</span><span class="who"><b>${esc(u.name)}</b><small>${esc(ROLES[u.role] || '')}</small></span>`;
  $('#userBtn').setAttribute('aria-label', `Tài khoản ${u.name}`);
  $('#menuHead').innerHTML = `<b>${esc(u.name)}</b><small>${esc(u.email)}</small>`;
  $('#modeBanner').hidden = authMode() !== 'local';
}
export function setPage(path, title) {
  document.title = `${title} – FruitCount`;
  const tt = $('#topTitle'); if (tt.textContent !== title) { tt.textContent = title; titleIn(tt); }
  for (const a of document.querySelectorAll('.side a[data-path]')) {
    const on = a.dataset.path === '/' ? path === '/' : path.startsWith(a.dataset.path);
    a.classList.toggle('active', on); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  }
  navPill();
  $('#quickAnalyze').hidden = path.startsWith('/analyze');
  ['#bellMenu', '#userMenu'].forEach((s) => { const m = $(s); if (m) m.hidden = true; });
  const p = $('#page'); p.innerHTML = ''; p.scrollTop = 0; window.scrollTo(0, 0); refreshAlerts();
  return p;
}
export async function refreshAlerts() {
  const n = $('#bellN'); if (!n) return [];
  try {
    const S = await db.snapshot(); const A = alerts(S);
    n.hidden = !A.length; n.textContent = A.length > 9 ? '9+' : A.length;
    $('#bellList').innerHTML = A.length ? A.slice(0, 12).map((a) => `<a class="alert lv-${a.level}" href="${a.href}"><b>${esc(a.title)}</b><small>${esc(a.text)}</small></a>`).join('') : '<p class="muted small" style="padding:.6rem">Không có việc cần làm. Mọi lô đều ổn.</p>';
    return A;
  } catch { return []; }
}
export async function checkApi() {
  const el = $('#apiDot'); if (!el) return; el.className = 'api';
  try { const h = await api.health(); el.classList.add(h.ok ? 'ok' : 'warn'); el.lastElementChild.textContent = h.device ? 'AI trên điện thoại sẵn sàng' : h.ok ? `Máy chủ sẵn sàng (${h.model})` : 'Máy chủ chưa có model'; el.title = h.ok ? '' : h.detail; }
  catch (e) { el.classList.add('err'); el.lastElementChild.textContent = 'Chưa kết nối máy chủ'; el.title = e.message; }
}
