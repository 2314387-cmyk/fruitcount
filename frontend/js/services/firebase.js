import { settings } from './config.js';
const V = 'https://www.gstatic.com/firebasejs/10.12.2';
let fbp = null;
export function firebase() {
  const cfg = settings().firebase;
  if (!cfg?.projectId) return Promise.resolve(null);
  return (fbp ||= (async () => {
    const [app, auth, fs] = await Promise.all([import(`${V}/firebase-app.js`), import(`${V}/firebase-auth.js`), import(`${V}/firebase-firestore.js`)]);
    let emu = ''; try { emu = sessionStorage.getItem('fc.emu') || ''; } catch {}
    const a = app.getApps().length ? app.getApp() : app.initializeApp(emu ? { ...cfg, projectId: 'demo-fruitcount' } : cfg);
    const out = { app: a, auth: auth.getAuth(a), db: fs.getFirestore(a), A: auth, F: fs };
    if (emu) {   // kiểm thử tự động của app Android: dùng Firebase Emulator, không đụng dự án thật
      auth.connectAuthEmulator(out.auth, `http://${emu}:9099`, { disableWarnings: true });
      fs.connectFirestoreEmulator(out.db, emu, 8080);
    }
    return out;
  })().catch((e) => { console.warn('Firebase', e); fbp = null; throw new Error('Không tải được Firebase. Kiểm tra mạng và cấu hình.'); }));
}
