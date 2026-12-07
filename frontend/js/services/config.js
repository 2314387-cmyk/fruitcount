// Cấu hình. Khi triển khai Firebase, dán firebaseConfig vào FIREBASE_CONFIG để mọi người dùng chung.
export const FIREBASE_CONFIG = {
  "apiKey": "AIzaSyBswwTRrRjH_htjI9wRhBzQJrkRHXNBjDQ",
  "authDomain": "fruitcount.firebaseapp.com",
  "projectId": "fruitcount",
  "storageBucket": "fruitcount.firebasestorage.app",
  "messagingSenderId": "193514435909",
  "appId": "1:193514435909:web:2536aa4da2c83e72223a2c"
};
// ví dụ: { apiKey: '...', authDomain: 'ten-du-an.firebaseapp.com', projectId: 'ten-du-an', storageBucket: '...', appId: '...' }

export const CROPS = { cacao: 'Ca cao', hong: 'Hồng giòn', dau: 'Dâu tây' };
export const RIPENESS = { chin: 'Chín', chua_chin: 'Chưa chín', hong: 'Hỏng', chua_ro: 'Chưa rõ' };
export const ROLES = { owner: 'Chủ vườn', tech: 'Kỹ thuật viên', manager: 'Quản lý hợp tác xã', student: 'Sinh viên / nghiên cứu' };
export const DEFAULT_WEIGHT_G = { cacao: 500, hong: 180, dau: 20 };
export const HARVEST_TARGET = 0.8; // tỉ lệ chín coi là "nên thu hoạch"

const KEY = 'fruitcount.settings';
function read() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } }
export function settings() {
  const s = read();
  return {
    apiUrl: s.apiUrl ?? '', firebase: FIREBASE_CONFIG || s.firebase || null, theme: s.theme || 'auto',
    weights: { ...DEFAULT_WEIGHT_G, ...(s.weights || {}) }, conf: s.conf ?? 0.25, tiled: s.tiled ?? true,
    tracker: s.tracker || 'bytetrack', minHits: s.minHits ?? 3,
  };
}
export function saveSettings(patch) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...read(), ...patch })); } catch { /* bộ nhớ bị chặn */ }
  applyTheme(); return settings();
}
export function applyTheme() {
  const t = settings().theme;
  if (t === 'auto') document.documentElement.removeAttribute('data-theme'); else document.documentElement.dataset.theme = t;
}
