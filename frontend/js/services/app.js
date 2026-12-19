// Chạy bên trong app FruitCount (Visual Studio / .NET MAUI, thư mục app/ của dự án).
// App mở web bằng địa chỉ ...index.html?app=android|windows&api=<máy chủ phân tích>.
// Trên trình duyệt bình thường tệp này không làm gì.
import { saveSettings } from './config.js';

const q = new URLSearchParams(location.search);
export const APP = q.get('app') || readApp();
function readApp() { try { return sessionStorage.getItem('fc.app') || ''; } catch { return ''; } }

if (q.has('app')) {
  try { sessionStorage.setItem('fc.app', APP); } catch {}
  if (q.get('api')) saveSettings({ apiUrl: q.get('api') });
  history.replaceState(history.state, '', location.pathname + location.hash); // bỏ ?app=… khỏi thanh địa chỉ
}

const native = async (path) => { const r = await fetch('/__native/' + path); if (!r.ok) throw new Error(await r.text()); return r.json(); };

export const FCApp = {
  /** App vừa đổi máy chủ phân tích. */
  setApi(url) { saveSettings({ apiUrl: url || '' }); },
  /** Về trang đầu của app để chọn / tìm máy chủ. */
  connect() { location.href = 'fcapp://connect'; },
  home() { location.href = 'fcapp://home'; },
  /** App Android (Java) vừa đăng nhập Firebase bằng email: đăng nhập luôn phần web, khỏi gõ lại. */
  async signIn(email, password) {
    const auth = await import('./auth.js');
    const u = auth.current();
    if (u?.email && u.email.toLowerCase() === String(email).toLowerCase()) return true;
    try {
      await auth.login(email, password);
      const h = location.hash.replace(/^#/, '');
      if (!h || h.startsWith('/login') || h.startsWith('/register')) {
        let next = '/';
        try { next = sessionStorage.getItem('fruitcount.next') || '/'; } catch {}
        location.hash = '#' + next;
      }
      return true;
    } catch (e) { console.warn('FCApp.signIn:', e.message || e); return false; }
  },
  /** Ảnh / video được "Chia sẻ" sang app (hoặc gửi từ Đếm nhanh): đưa vào hàng chờ của trang Phân tích. */
  async checkInbox() {
    if (APP !== 'android') return;
    let list = [];
    try { list = await native('inbox'); } catch { return; }
    if (!list.length) return;
    const files = await Promise.all(list.map(async (f) => {
      const blob = await (await fetch('/__native/shared/' + encodeURIComponent(f.id))).blob();
      return new File([blob], f.name, { type: f.mime || blob.type });
    }));
    window.__fcShared = (window.__fcShared || []).concat(files);
    if (location.hash.startsWith('#/analyze')) dispatchEvent(new CustomEvent('fc:shared'));
    else location.hash = '#/analyze';
  },
};

if (APP) {
  window.FCApp = FCApp;
  document.documentElement.classList.add('in-app', 'in-app-' + APP);
}

// Android WebView không tự tải tệp xuống (báo cáo CSV/HTML, ảnh kết quả, sao lưu):
// gửi tệp cho app theo từng mẩu nhỏ, app lưu vào Tải xuống/FruitCount.
if (APP === 'android') {
  const revoke = URL.revokeObjectURL.bind(URL);
  URL.revokeObjectURL = (u) => setTimeout(() => revoke(u), 60000); // giữ blob đủ lâu để kịp đọc

  const toast = (msg, kind) => import('../core/dom.js').then((m) => m.toast?.(msg, kind)).catch(() => {});
  async function save(href, name) {
    try {
      const blob = await (await fetch(href)).blob();
      const b64 = await new Promise((ok, fail) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = fail; r.readAsDataURL(blob); });
      const data = b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
      const CH = 48000;
      for (let i = 0, k = 0; i < data.length || k === 0; i += CH, k++) {
        const r = await fetch(`/__native/chunk?id=${id}&i=${k}&d=${data.slice(i, i + CH)}`);
        if (!r.ok) throw new Error(await r.text());
      }
      const res = await native(`save?id=${id}&name=${encodeURIComponent(name)}&mime=${encodeURIComponent(blob.type || 'application/octet-stream')}`);
      if (res.where && res.where !== 'share') toast('Đã lưu vào ' + res.where, 'ok');
    } catch (e) {
      toast('Không lưu được tệp: ' + (e.message || e), 'err');
    }
  }
  const isFile = (a) => a.hasAttribute('download') && /^(blob|data):/.test(a.href);
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (isFile(this)) return void save(this.href, this.download || 'fruitcount'); return click.call(this); };
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('a[download]');
    if (a && isFile(a)) { e.preventDefault(); save(a.href, a.download || 'fruitcount'); }
  }, true);

  setTimeout(() => FCApp.checkInbox(), 1500);
}
