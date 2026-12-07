import { $, esc, toast, setBusy } from '../core/dom.js';
import * as auth from '../services/auth.js';
import { ROLES } from '../services/config.js';
import { d } from '../core/format.js';
import { refreshUser } from '../components/shell.js';

export function profile(page) {
  const u = auth.current();
  page.innerHTML = `<div class="settings-grid">
  <section class="panel"><h3>Thông tin cá nhân</h3><form id="pf" novalidate>
    <div class="field"><label for="n">Họ và tên</label><input id="n" name="name" value="${esc(u.name)}" required autocomplete="name"></div>
    <div class="field"><label>Email</label><input value="${esc(u.email)}" disabled>${auth.authMode() === 'firebase' ? `<small>${u.verified ? 'Đã xác minh.' : 'Chưa xác minh. <button type="button" class="linkish" id="verify">Gửi lại email xác minh</button>'}</small>` : ''}</div>
    <div class="grid2"><div class="field"><label for="r">Vai trò</label><select id="r" name="role">${Object.entries(ROLES).map(([k, v]) => `<option value="${k}" ${u.role === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
    <div class="field"><label for="p">Số điện thoại</label><input id="p" name="phone" type="tel" value="${esc(u.phone)}" autocomplete="tel"></div></div>
    <div class="field"><label for="o">Vườn / đơn vị</label><input id="o" name="org" value="${esc(u.org)}" autocomplete="organization"></div>
    <p class="form-error" hidden></p><button class="btn primary" id="sp">Lưu thông tin</button></form>
    <p class="muted small">Tham gia ngày ${d(u.createdAt)} · đăng nhập bằng ${u.provider === 'google' ? 'Google' : 'email và mật khẩu'}.</p></section>
  ${u.provider === 'google' ? '' : `<section class="panel"><h3>Đổi mật khẩu</h3><form id="cf" novalidate>
    <div class="field"><label for="o1">Mật khẩu hiện tại</label><input id="o1" name="old" type="password" autocomplete="current-password" required></div>
    <div class="field"><label for="o2">Mật khẩu mới</label><input id="o2" name="nw" type="password" autocomplete="new-password" required><small>Ít nhất 8 ký tự, có cả chữ và số.</small></div>
    <div class="field"><label for="o3">Nhập lại mật khẩu mới</label><input id="o3" name="nw2" type="password" autocomplete="new-password" required></div>
    <p class="form-error" hidden></p><button class="btn primary" id="sc">Đổi mật khẩu</button></form></section>`}
  </div>`;
  const err = (f, m) => { const e = f.querySelector('.form-error'); e.textContent = m; e.hidden = !m; };
  $('#pf').onsubmit = async (e) => {
    e.preventDefault(); const f = e.target; if (!f.name.value.trim()) return err(f, 'Hãy nhập họ và tên.'); err(f, '');
    setBusy($('#sp'), true, 'Đang lưu…');
    try { await auth.updateProfile({ name: f.name.value.trim(), role: f.role.value, phone: f.phone.value.trim(), org: f.org.value.trim() }); refreshUser(); toast('Đã lưu thông tin.', 'ok'); }
    catch (x) { err(f, x.message); } finally { setBusy($('#sp'), false); }
  };
  $('#verify') && ($('#verify').onclick = async () => { await auth.resendVerification(); toast('Đã gửi email xác minh.', 'ok'); });
  const cf = $('#cf');
  if (cf) cf.onsubmit = async (e) => {
    e.preventDefault(); err(cf, '');
    const pe = auth.validatePassword(cf.nw.value); if (pe) return err(cf, pe);
    if (cf.nw.value !== cf.nw2.value) return err(cf, 'Hai lần nhập mật khẩu mới chưa khớp.');
    setBusy($('#sc'), true, 'Đang đổi…');
    try { await auth.changePassword(cf.old.value, cf.nw.value); cf.reset(); toast('Đã đổi mật khẩu.', 'ok'); }
    catch (x) { err(cf, x.message); } finally { setBusy($('#sc'), false); }
  };
}
