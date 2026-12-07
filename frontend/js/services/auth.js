// Tài khoản người dùng. Chế độ "firebase" khi có cấu hình, ngược lại "local" (lưu trên trình duyệt, để chạy thử).
import { firebase } from './firebase.js';
import { idb } from './idb.js';

const SESSION = 'fruitcount.session';
let user = null, mode = 'local';
const subs = new Set();
const emit = () => subs.forEach((f) => f(user));
export const onChange = (f) => (subs.add(f), () => subs.delete(f));
export const current = () => user;
export const authMode = () => mode;

const FB_ERR = {
  'auth/email-already-in-use': 'Email này đã có tài khoản. Hãy đăng nhập hoặc dùng "Quên mật khẩu".',
  'auth/invalid-email': 'Email chưa đúng định dạng.',
  'auth/weak-password': 'Mật khẩu cần ít nhất 6 ký tự.',
  'auth/invalid-credential': 'Email hoặc mật khẩu không đúng.',
  'auth/wrong-password': 'Email hoặc mật khẩu không đúng.',
  'auth/user-not-found': 'Không có tài khoản với email này.',
  'auth/too-many-requests': 'Thử sai quá nhiều lần. Đợi vài phút rồi thử lại.',
  'auth/popup-closed-by-user': 'Cửa sổ đăng nhập Google đã bị đóng.',
  'auth/network-request-failed': 'Mất kết nối mạng.',
  'auth/requires-recent-login': 'Vì an toàn, hãy đăng xuất rồi đăng nhập lại trước khi đổi mật khẩu.',
};
const fail = (e) => { throw new Error(FB_ERR[e?.code] || e?.message || 'Có lỗi xảy ra.'); };

// ---------- băm mật khẩu cho chế độ cục bộ (PBKDF2) ----------
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
async function hash(pw, salt) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 120000 }, k, 256));
}
const pub = (u) => ({ uid: u.uid, email: u.email, name: u.name, role: u.role, org: u.org || '', phone: u.phone || '', provider: u.provider || 'password', verified: u.verified ?? true, createdAt: u.createdAt });

export function validatePassword(pw) {
  if (pw.length < 8) return 'Mật khẩu cần ít nhất 8 ký tự.';
  if (!/[A-Za-zÀ-ỹ]/.test(pw) || !/\d/.test(pw)) return 'Mật khẩu cần có cả chữ và số.';
  return '';
}
export function passwordScore(pw) {
  let s = 0; if (pw.length >= 8) s++; if (pw.length >= 12) s++; if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++; if (/\d/.test(pw)) s++; if (/[^\w\s]/.test(pw)) s++;
  return Math.min(4, s);
}

// ---------- khởi động ----------
export async function init() {
  let fb = null;
  try { fb = await firebase(); } catch { fb = null; }
  if (fb) {
    mode = 'firebase';
    await new Promise((ok) => {
      let first = true;
      fb.A.onAuthStateChanged(fb.auth, async (u) => {
        user = u ? await loadProfile(fb, u) : null;
        if (first) { first = false; ok(); } else emit();
      });
    });
  } else {
    mode = 'local';
    const uid = localStorage.getItem(SESSION);
    const all = uid ? await idb.all('users') : [];
    const u = all.find((x) => x.uid === uid);
    user = u ? pub(u) : null;
  }
  return user;
}
async function loadProfile(fb, u) {
  const ref = fb.F.doc(fb.db, 'users', u.uid);
  let p = {};
  try { const s = await fb.F.getDoc(ref); p = s.exists() ? s.data() : {}; } catch { /* quy tắc Firestore chưa bật */ }
  if (!p.createdAt) {
    p = { name: u.displayName || u.email.split('@')[0], role: 'owner', org: '', phone: '', createdAt: new Date().toISOString(), ...p };
    fb.F.setDoc(ref, p, { merge: true }).catch(() => {});
  }
  return pub({ ...p, uid: u.uid, email: u.email, provider: u.providerData[0]?.providerId === 'google.com' ? 'google' : 'password', verified: u.emailVerified });
}

// ---------- hành động ----------
export async function register({ name, email, password, role, org }) {
  email = email.trim().toLowerCase();
  const fb = await firebase().catch(() => null);
  if (fb) {
    try {
      const c = await fb.A.createUserWithEmailAndPassword(fb.auth, email, password);
      await fb.A.updateProfile(c.user, { displayName: name });
      await fb.F.setDoc(fb.F.doc(fb.db, 'users', c.user.uid), { name, role, org: org || '', phone: '', createdAt: new Date().toISOString() });
      fb.A.sendEmailVerification(c.user).catch(() => {});
      user = await loadProfile(fb, c.user); emit(); return user;
    } catch (e) { fail(e); }
  }
  const all = await idb.all('users');
  if (all.some((u) => u.email === email)) throw new Error('Email này đã có tài khoản trên máy này. Hãy đăng nhập.');
  const salt = crypto.randomUUID();
  const u = { id: email, uid: crypto.randomUUID(), email, name, role, org: org || '', phone: '', salt, hash: await hash(password, salt), createdAt: new Date().toISOString() };
  await idb.put('users', u);
  localStorage.setItem(SESSION, u.uid); user = pub(u); emit(); return user;
}
export async function login(email, password) {
  email = email.trim().toLowerCase();
  const fb = await firebase().catch(() => null);
  if (fb) {
    try { const c = await fb.A.signInWithEmailAndPassword(fb.auth, email, password); user = await loadProfile(fb, c.user); emit(); return user; }
    catch (e) { fail(e); }
  }
  const u = await idb.get('users', email);
  if (!u || (await hash(password, u.salt)) !== u.hash) throw new Error('Email hoặc mật khẩu không đúng.');
  localStorage.setItem(SESSION, u.uid); user = pub(u); emit(); return user;
}
export async function loginGoogle() {
  const fb = await firebase().catch(() => null);
  if (!fb) throw new Error('Đăng nhập Google cần kết nối Firebase. Mở "Kết nối Firebase" ở cuối trang.');
  try { const c = await fb.A.signInWithPopup(fb.auth, new fb.A.GoogleAuthProvider()); user = await loadProfile(fb, c.user); emit(); return user; }
  catch (e) { fail(e); }
}
export async function resetPassword(email) {
  const fb = await firebase().catch(() => null);
  if (!fb) throw new Error('Chế độ máy cục bộ không gửi được email. Hãy kết nối Firebase để dùng chức năng này.');
  try { await fb.A.sendPasswordResetEmail(fb.auth, email.trim()); } catch (e) { fail(e); }
}
export async function logout() {
  const fb = await firebase().catch(() => null);
  if (fb) await fb.A.signOut(fb.auth);
  localStorage.removeItem(SESSION); user = null; emit();
}
export async function updateProfile(patch) {
  const clean = { name: patch.name, role: patch.role, org: patch.org || '', phone: patch.phone || '' };
  const fb = await firebase().catch(() => null);
  if (fb) {
    await fb.F.setDoc(fb.F.doc(fb.db, 'users', user.uid), clean, { merge: true });
    if (fb.auth.currentUser) await fb.A.updateProfile(fb.auth.currentUser, { displayName: clean.name }).catch(() => {});
  } else {
    const u = await idb.get('users', user.email); await idb.put('users', { ...u, ...clean });
  }
  user = { ...user, ...clean }; emit(); return user;
}
export async function changePassword(oldPw, newPw) {
  const fb = await firebase().catch(() => null);
  if (fb) {
    try {
      const cu = fb.auth.currentUser;
      await fb.A.reauthenticateWithCredential(cu, fb.A.EmailAuthProvider.credential(cu.email, oldPw));
      await fb.A.updatePassword(cu, newPw);
    } catch (e) { fail(e); }
    return;
  }
  const u = await idb.get('users', user.email);
  if ((await hash(oldPw, u.salt)) !== u.hash) throw new Error('Mật khẩu hiện tại không đúng.');
  const salt = crypto.randomUUID(); await idb.put('users', { ...u, salt, hash: await hash(newPw, salt) });
}
export async function resendVerification() {
  const fb = await firebase().catch(() => null);
  if (fb?.auth.currentUser) await fb.A.sendEmailVerification(fb.auth.currentUser);
}
