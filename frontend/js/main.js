import './services/app.js'; // chạy trong app Visual Studio (.NET MAUI): nhận địa chỉ máy chủ, tải tệp, ảnh chia sẻ
import { route, setGuard, setNotFound, start, go, path } from './core/router.js';
import { applyTheme } from './services/config.js';
import * as auth from './services/auth.js';
import { mountShell, setPage } from './components/shell.js';
import { loginPage, registerPage, forgotPage } from './pages/auth.js';
import { dashboard } from './pages/dashboard.js';
import { analyze } from './pages/analyze.js';
import { history } from './pages/history.js';
import { detail } from './pages/detail.js';
import { farmsPage, farmDetail } from './pages/farms.js';
import { reports } from './pages/reports.js';
import { mapPage } from './pages/map.js';
import { settingsPage } from './pages/settings.js';
import { profile } from './pages/profile.js';
import { journal } from './pages/journal.js';
import { help } from './pages/help.js';
import { trashPage } from './pages/trash.js';
import { review } from './pages/review.js';
import { modelPage } from './pages/model.js';
import { toast, skeleton } from './core/dom.js';
import { routeStart, enterPage, initRipple, initFx, navPill } from './core/motion.js';
import { initSearch } from './components/search.js';
import { setPhotoMode } from './components/fruit-art.js';

applyTheme();
initRipple();
initSearch();
initFx();
addEventListener('resize', () => navPill());
addEventListener('hashchange', routeStart);
const page = (title, fn) => async (params, q) => {
  mountShell(); const el = setPage(path().split('?')[0], title); el.innerHTML = skeleton(/history|journal/.test(path()) ? 'list' : 'dash');
  try { const r = await fn(el, params, q); enterPage(el); return r; }
  catch (e) { console.error(e); el.innerHTML = `<div class="empty-cta"><p>Không tải được trang này.</p><p class="muted">${e.message}</p><button class="btn ghost" onclick="location.reload()">Tải lại</button></div>`; }
};
route('/login', loginPage, { public: true });
route('/register', registerPage, { public: true });
route('/forgot', forgotPage, { public: true });
route('/', page('Tổng quan', (el) => dashboard(el)));
route('/analyze', page('Phân tích', (el, p, q) => analyze(el, q)));
route('/history', page('Lịch sử phân tích', (el, p, q) => history(el, q)));
route('/analysis/:id', page('Chi tiết phân tích', (el, p) => detail(el, p)));
route('/farms', page('Vườn và lô', (el, p, q) => farmsPage(el, q)));
route('/farms/:id', page('Vườn', (el, p) => farmDetail(el, p)));
route('/reports', page('Báo cáo', (el) => reports(el)));
route('/map', page('Bản đồ', (el, p, q) => mapPage(el, q)));
route('/settings', page('Cài đặt', (el) => settingsPage(el)));
route('/journal', page('Nhật ký vườn', (el, p, q) => journal(el, q)));
route('/help', page('Hướng dẫn', (el) => help(el)));
route('/trash', page('Thùng rác', (el) => trashPage(el)));
route('/review', page('Sửa và cải thiện nhận diện AI', (el, p, q) => review(el, q)));
route('/model', page('Mô hình AI', (el) => modelPage(el)));
route('/profile', page('Hồ sơ tài khoản', (el) => profile(el)));
setNotFound(() => go('/'));
setGuard((r, p) => {
  const u = auth.current();
  if (!r.public && !u) { sessionStorage.setItem('fruitcount.next', p === '/login' ? '/' : p); return '/login'; }
  if (r.public && u) return '/';
  return null;
});
auth.onChange((u) => { if (!u && !['/login', '/register', '/forgot'].includes(path())) go('/login'); });
addEventListener('unhandledrejection', (e) => toast(e.reason?.message || 'Có lỗi xảy ra.', 'err'));
const watchdog = setTimeout(() => bootError('FruitCount khởi động quá lâu.'), 8000);
function bootError(msg) {
  document.getElementById('app').innerHTML = `<div class="boot"><div class="boot-err"><h1>Chưa mở được FruitCount</h1><p>${msg}</p>
    <ol><li>Đóng mọi tab FruitCount khác (localhost:5500).</li><li>Bấm “Tải lại” bên dưới. Nếu vẫn lỗi, nhấn Ctrl + Shift + R.</li></ol>
    <button class="btn primary" onclick="location.reload()">Tải lại</button></div></div>`;
}
Promise.all(['hong', 'cacao', 'dau', 'carot'].map((c) => fetch(`img/fruits/${c}_chin.jpg`, { method: 'HEAD', cache: 'no-store' }).then((r) => setPhotoMode(r.ok, c)).catch(() => {})))
  .then(() => auth.init()).then(() => { clearTimeout(watchdog); start(); }).catch((e) => { clearTimeout(watchdog); bootError(e.message); });
