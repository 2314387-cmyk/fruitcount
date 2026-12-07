// Nạp Firebase SDK từ CDN chỉ khi có cấu hình.
import { settings } from './config.js';
const V = 'https://www.gstatic.com/firebasejs/10.12.2';
let fbp = null;
export function firebase() {
  const cfg = settings().firebase;
  if (!cfg?.projectId) return Promise.resolve(null);
  return (fbp ||= (async () => {
    const [app, auth, fs] = await Promise.all([import(`${V}/firebase-app.js`), import(`${V}/firebase-auth.js`), import(`${V}/firebase-firestore.js`)]);
    const a = app.getApps().length ? app.getApp() : app.initializeApp(cfg);
    return { app: a, auth: auth.getAuth(a), db: fs.getFirestore(a), A: auth, F: fs };
  })().catch((e) => { console.warn('Firebase', e); fbp = null; throw new Error('Không tải được Firebase. Kiểm tra mạng và cấu hình.'); }));
}
