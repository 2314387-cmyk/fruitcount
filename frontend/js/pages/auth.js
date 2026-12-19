import { $, esc, toast, setBusy, formDialog } from '../core/dom.js';
import { APP } from '../services/app.js';
import * as auth from '../services/auth.js';
import { ROLES, saveSettings, settings } from '../services/config.js';
import { fruitArt, hasPhotos } from '../components/fruit-art.js';
import { go } from '../core/router.js';

const SCENE = [[42.2, 1.1, 25.1, 29.7], [29.2, 28.0, 29.7, 30.4], [8.9, 61.1, 31.6, 34.4], [59.1, 64.8, 31.0, 34.9]];
function scan() {
  const crops = [['hong', 'Hồng giòn'], ['cacao', 'Ca cao'], ['dau', 'Dâu tây'], ['carot', 'Cà rốt']];
  return `<div class="scan">
    <div class="scan-card">
      <div class="scan-photo"><img src="img/fruits/scene.jpg" alt="">
        ${SCENE.map(([l, t, w, h], i) => `<span class="sdet" style="left:${l}%;top:${t}%;width:${w}%;height:${h}%;--i:${i}"><i>#${i + 1} Chín</i></span>`).join('')}
        <span class="scan-line"></span></div>
      <div class="scan-bar"><div class="scan-total"><small>Đếm được</small><b>${SCENE.length} quả</b></div>
        <div class="scan-pills"><span class="sp r">${SCENE.length} chín</span><span class="sp g">0 chưa chín</span><span class="sp b">0 hỏng</span></div></div>
      <div class="scan-float"><i></i><div><b>Nên thu hoạch</b><small>Tỉ lệ chín 100%</small></div></div>
    </div>
    <div class="scan-crops">${crops.map(([k, n]) => `<span class="sc">${fruitArt[k]('chin')}${n}</span>`).join('')}</div>
  </div>`;
}
function specimen() {
  if (hasPhotos()) return scan();
  const box = (n, lab, cls) => `<span class="det ${cls}"><i>#${n} ${lab}</i></span>`;
  const group = (key, name, ripeN, greenN) => `<figure class="fg fg-${key}">
      <div class="pair"><div class="f back">${fruitArt[key]('xanh')}${box(greenN, 'Chưa chín', 'g')}</div>
      <div class="f front">${fruitArt[key]('chin')}${box(ripeN, 'Chín', 'r')}</div></div>
      <figcaption>${name}</figcaption></figure>`;
  return `<div class="specimen">${group('hong', 'Hồng giòn', 12, 13)}${group('cacao', 'Ca cao', 7, 8)}${group('dau', 'Dâu tây', 31, 32)}</div>`;
}
function layout(title, sub, body, foot) {
  document.title = `${title} – FruitCount`;
  $('#app').innerHTML = `<div class="auth">
    <section class="auth-art" aria-hidden="true">
      <a class="brand light" href="#/login"><svg viewBox="0 0 32 32"><circle cx="16" cy="18" r="11"/><path d="M16 7c2-4 6-4 8-3-2 3-5 4-8 3z"/></svg><span>FruitCount</span></a>
      ${specimen()}
      <div class="art-copy"><p class="art-big">Đếm từng quả.<br>Biết lô nào nên thu hoạch.</p>
      <ul><li>Đếm ca cao, hồng giòn, dâu tây, cà rốt từ ảnh và video</li><li>Phân loại chín, chưa chín, hỏng cho từng quả</li><li>Theo dõi tỉ lệ chín theo lô và dự báo ngày thu hoạch</li></ul></div>
    </section>
    <section class="auth-form"><div class="auth-card">
      <h1>${title}</h1><p class="muted">${sub}</p>${body}
      <div class="auth-foot">${foot}</div>
      <p class="auth-mode">${auth.authMode() === 'firebase' ? 'Đã kết nối Firebase.' : 'Chưa kết nối Firebase: tài khoản tạo ở chế độ thử, chỉ lưu trên trình duyệt này.'} <button class="linkish" id="fbBtn">${auth.authMode() === 'firebase' ? 'Đổi cấu hình' : 'Kết nối Firebase'}</button></p>
    </div></section></div>`;
  $('#fbBtn').onclick = firebaseDialog;
}
export async function firebaseDialog() {
  const cur = settings().firebase;
  const r = await formDialog({ title: 'Kết nối Firebase', submit: 'Lưu và tải lại',
    intro: 'Dán đoạn <b>firebaseConfig</b> lấy trong Firebase Console → Project settings → Your apps → SDK setup. Để trống rồi lưu để quay về chế độ máy cục bộ.',
    fields: [{ name: 'cfg', label: 'firebaseConfig', type: 'textarea', rows: 8, value: cur ? JSON.stringify(cur, null, 1) : '', placeholder: "const firebaseConfig = { apiKey: '…', authDomain: '…', projectId: '…' };" }] });
  if (!r) return;
  const cfg = parseConfig(r.cfg);
  if (r.cfg && !cfg) return toast('Không đọc được cấu hình. Hãy dán nguyên khối { … } từ Firebase Console.', 'err');
  saveSettings({ firebase: cfg }); location.reload();
}
export function parseConfig(raw) {
  if (!raw?.trim()) return null;
  raw = raw.replace(/^\s*\/\/.*$/gm, '');
  const at = raw.search(/firebaseConfig\s*=/), from = raw.indexOf('{', at >= 0 ? at : 0), to = raw.indexOf('}', from);
  const obj = from >= 0 && to > from ? raw.slice(from, to + 1) : raw;
  for (const t of [obj, obj.replace(/'/g, '"').replace(/([{,]\s*)([A-Za-z_]\w*)\s*:/g, '$1"$2":').replace(/,\s*}/, '}')]) {
    try { const c = JSON.parse(t); if (c.projectId && c.apiKey) return c; } catch {}
  }
  return null;
}
const googleBtn = `<button type="button" class="btn ghost wide" id="googleBtn"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="#4285F4" d="M22.5 12.3c0-.8-.1-1.5-.2-2.3H12v4.4h5.9a5 5 0 0 1-2.2 3.3v2.7h3.6c2-1.9 3.2-4.7 3.2-8.1z"/><path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.7c-1 .7-2.2 1-3.7 1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.8A11 11 0 0 0 12 23z"/><path fill="#FBBC05" d="M5.8 14.1a6.6 6.6 0 0 1 0-4.2V7.1H2.1a11 11 0 0 0 0 9.8z"/><path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.6l3.2-3.2A11 11 0 0 0 2.1 7.1l3.7 2.8C6.7 7.3 9.1 5.4 12 5.4z"/></svg> Tiếp tục với Google</button>`;
const err = (f, m) => { const e = f.querySelector('.form-error'); e.textContent = m; e.hidden = !m; };
const next = () => sessionStorage.getItem('fruitcount.next') || '/';

export function loginPage() {
  layout('Đăng nhập', 'Chào mừng trở lại. Đăng nhập để xem vườn và kết quả đếm của bạn.', `
    <form id="f" novalidate>
      <div class="field"><label for="em">Email</label><input id="em" name="email" type="email" autocomplete="email" required></div>
      <div class="field"><label for="pw">Mật khẩu <a class="side-link" href="#/forgot">Quên mật khẩu?</a></label>
        <div class="pw"><input id="pw" name="password" type="password" autocomplete="current-password" required><button type="button" class="pw-eye" aria-label="Hiện mật khẩu">Hiện</button></div></div>
      <p class="form-error" hidden></p>
      <button class="btn primary wide" id="sub">Đăng nhập</button>
    </form><div class="or"><span>hoặc</span></div>${googleBtn}`,
  `Chưa có tài khoản? <a href="#/register">Tạo tài khoản</a>`);
  wire(async (f) => { await auth.login(f.email.value, f.password.value); toast(`Xin chào, ${auth.current().name}.`); go(next()); });
}
export function registerPage() {
  layout('Tạo tài khoản', 'Miễn phí. Mỗi tài khoản có vườn, lô và lịch sử phân tích riêng.', `
    <form id="f" novalidate>
      <div class="field"><label for="nm">Họ và tên</label><input id="nm" name="name" autocomplete="name" required></div>
      <div class="field"><label for="em">Email</label><input id="em" name="email" type="email" autocomplete="email" required></div>
      <div class="grid2">
        <div class="field"><label for="rl">Vai trò</label><select id="rl" name="role">${Object.entries(ROLES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
        <div class="field"><label for="org">Vườn / đơn vị <span class="opt">(không bắt buộc)</span></label><input id="org" name="org" autocomplete="organization"></div>
      </div>
      <div class="field"><label for="pw">Mật khẩu</label>
        <div class="pw"><input id="pw" name="password" type="password" autocomplete="new-password" required aria-describedby="pwHint"><button type="button" class="pw-eye" aria-label="Hiện mật khẩu">Hiện</button></div>
        <div class="meter" aria-hidden="true"><i></i><i></i><i></i><i></i></div><small id="pwHint">Ít nhất 8 ký tự, có cả chữ và số.</small></div>
      <div class="field"><label for="pw2">Nhập lại mật khẩu</label><input id="pw2" name="password2" type="password" autocomplete="new-password" required></div>
      <label class="check"><input type="checkbox" name="agree" required> Tôi đồng ý cho FruitCount lưu ảnh thu nhỏ và kết quả phân tích vào tài khoản của tôi.</label>
      <p class="form-error" hidden></p>
      <button class="btn primary wide" id="sub">Tạo tài khoản</button>
    </form><div class="or"><span>hoặc</span></div>${googleBtn}`,
  `Đã có tài khoản? <a href="#/login">Đăng nhập</a>`);
  const f = $('#f'), bars = [...document.querySelectorAll('.meter i')];
  f.password.addEventListener('input', () => { const s = auth.passwordScore(f.password.value); bars.forEach((b, i) => (b.className = i < s ? `on s${s}` : '')); });
  wire(async (f) => {
    if (!f.name.value.trim()) throw new Error('Hãy nhập họ và tên.');
    if (!/^\S+@\S+\.\S+$/.test(f.email.value.trim())) throw new Error('Email chưa đúng định dạng.');
    const pe = auth.validatePassword(f.password.value); if (pe) throw new Error(pe);
    if (f.password.value !== f.password2.value) throw new Error('Hai lần nhập mật khẩu chưa khớp.');
    if (!f.agree.checked) throw new Error('Hãy đánh dấu đồng ý để tạo tài khoản.');
    await auth.register({ name: f.name.value.trim(), email: f.email.value, password: f.password.value, role: f.role.value, org: f.org.value.trim() });
    toast(auth.authMode() === 'firebase' ? 'Đã tạo tài khoản. Kiểm tra email để xác minh địa chỉ.' : 'Đã tạo tài khoản.', 'ok');
    go('/farms?welcome=1');
  });
}
export function forgotPage() {
  layout('Quên mật khẩu', 'Nhập email đã đăng ký, chúng tôi sẽ gửi đường dẫn đặt lại mật khẩu.', `
    <form id="f" novalidate>
      <div class="field"><label for="em">Email</label><input id="em" name="email" type="email" autocomplete="email" required></div>
      <p class="form-error" hidden></p><p class="form-ok" hidden></p>
      <button class="btn primary wide" id="sub">Gửi đường dẫn</button>
    </form>`, `<a href="#/login">Quay lại đăng nhập</a>`);
  wire(async (f) => {
    await auth.resetPassword(f.email.value);
    const ok = f.querySelector('.form-ok'); ok.textContent = `Đã gửi email tới ${f.email.value}. Mở hộp thư (cả mục Spam) và làm theo hướng dẫn.`; ok.hidden = false;
  });
}
function wire(onSubmit) {
  const f = $('#f'), sub = $('#sub');
  document.querySelectorAll('.pw-eye').forEach((b) => (b.onclick = () => { const i = b.previousElementSibling; const show = i.type === 'password'; i.type = show ? 'text' : 'password'; b.textContent = show ? 'Ẩn' : 'Hiện'; b.setAttribute('aria-label', show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'); }));
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); err(f, '');
    if (f.email && !f.email.value.trim()) return err(f, 'Hãy nhập email.');
    if (f.password && !f.password.value) return err(f, 'Hãy nhập mật khẩu.');
    setBusy(sub, true, 'Đang xử lý…');
    try { await onSubmit(f); } catch (x) { err(f, x.message); } finally { setBusy(sub, false); }
  });
  const g = $('#googleBtn');
  if (g) g.onclick = async () => {
    // Google chặn đăng nhập bằng cửa sổ bật lên bên trong app (WebView)
    if (APP) return err(f, 'Trong app chưa đăng nhập bằng Google được (Google chặn đăng nhập trong ứng dụng nhúng web). Hãy dùng email và mật khẩu; nếu tài khoản tạo bằng Google, bấm “Quên mật khẩu” để đặt mật khẩu cho email đó.');
    try { await auth.loginGoogle(); go(next()); } catch (x) { err(f, x.message); }
  };
  f.querySelector('input')?.focus();
}
