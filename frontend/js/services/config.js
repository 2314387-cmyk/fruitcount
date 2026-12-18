export const FIREBASE_CONFIG = {
  "apiKey": "AIzaSyBswwTRrRjH_htjI9wRhBzQJrkRHXNBjDQ",
  "authDomain": "fruitcount.firebaseapp.com",
  "projectId": "fruitcount",
  "storageBucket": "fruitcount.firebasestorage.app",
  "messagingSenderId": "193514435909",
  "appId": "1:193514435909:web:2536aa4da2c83e72223a2c"
};

export const CROPS = { cacao: 'Ca cao', hong: 'Hồng giòn', dau: 'Dâu tây', carot: 'Cà rốt' };
export const RIPENESS = { chin: 'Chín', chua_chin: 'Chưa chín', hong: 'Hỏng', chua_ro: 'Chưa rõ' };
// Cà rốt không "chín": ba mức là đạt chuẩn / chưa đạt (cong, vai xanh) / hỏng (nứt, thối) — lưu cùng khoá chin / chua_chin / hong
export const RIPE_BY_CROP = { carot: { chin: 'Đạt chuẩn', chua_chin: 'Chưa đạt', hong: 'Hỏng' } };
export const ripeName = (crop, r) => RIPE_BY_CROP[crop]?.[r] || RIPENESS[r] || r;
// Tiêu đề cột mức cho bảng tổng hợp: chỉ cà rốt → tên của cà rốt; có cả cà rốt lẫn quả khác → ghi cả hai
export const ripeHeads = (crops) => {
  const cs = crops.filter((c) => CROPS[c]), car = cs.includes('carot'), oth = cs.some((c) => c !== 'carot');
  return ['chin', 'chua_chin', 'hong'].map((r) => { const g = RIPENESS[r], k = ripeName('carot', r); return car && !oth ? k : car && k !== g ? `${g} / ${k.toLowerCase()}` : g; });
};
export const unitOf = (crop) => (crop === 'carot' ? 'củ' : 'quả');
export const ROLES = { owner: 'Chủ vườn', tech: 'Kỹ thuật viên', manager: 'Quản lý hợp tác xã', student: 'Sinh viên / nghiên cứu' };
export const DEFAULT_WEIGHT_G = { cacao: 500, hong: 180, dau: 20, carot: 100 };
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
  try { localStorage.setItem(KEY, JSON.stringify({ ...read(), ...patch })); } catch {}
  applyTheme(); return settings();
}
export function applyTheme() {
  const t = settings().theme;
  if (t === 'auto') document.documentElement.removeAttribute('data-theme'); else document.documentElement.dataset.theme = t;
}
