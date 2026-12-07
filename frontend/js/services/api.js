import { settings } from './config.js';

export function base() {
  const u = (settings().apiUrl || '').trim().replace(/\/$/, '');
  if (u) return u;
  const { hostname, port } = location;
  if ((hostname === 'localhost' || hostname === '127.0.0.1') && port !== '8000') return `http://${hostname}:8000`;
  return '';
}
async function call(path, opts = {}) {
  let res;
  try { res = await fetch(base() + path, opts); }
  catch { throw new Error(`Không kết nối được máy chủ phân tích (${base() || location.origin}). Hãy chạy chay_api.bat, hoặc sửa địa chỉ trong Cài đặt.`); }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.detail || `Máy chủ trả lỗi ${res.status}.`);
  return body;
}
export const health = () => call('/api/health');
export const classes = () => call('/api/classes');
export function analyzeImage(file, o) {
  const fd = new FormData(); fd.append('file', file); fd.append('conf', o.conf); fd.append('tiled', o.tiled ? 'auto' : 'off'); fd.append('crop', o.crop || 'auto');
  return call('/api/analyze/image', { method: 'POST', body: fd });
}
// Video: gửi lên → máy chủ chạy nền → hỏi tiến độ mỗi 0,8 giây (onProgress nhận {frac, count, eta, frames_done, frames_total})
export async function analyzeVideo(file, o, onProgress) {
  const fd = new FormData(); fd.append('file', file);
  for (const [k, v] of Object.entries({ crop: o.crop || 'auto', conf: o.conf, tracker: o.tracker, min_hits: o.minHits, line: o.line || '', stride: 0 })) fd.append(k, v);
  let job;
  try { job = (await call('/api/video/start', { method: 'POST', body: fd })).job; }
  catch (e) { if (!/404|Not Found/.test(e.message)) throw e; return call('/api/analyze/video', { method: 'POST', body: fd }); }  // máy chủ cũ
  for (;;) {
    await new Promise((r) => setTimeout(r, 800));
    const j = await call(`/api/video/${job}`);
    if (onProgress && j.progress) onProgress(j.progress);
    if (j.status === 'done') return j.result;
    if (j.status === 'err') throw new Error(j.error || 'Phân tích video thất bại.');
  }
}
export const thresholds = () => call('/api/thresholds');
export const goldList = () => call('/api/gold');
export function goldSave(file, crop, points, meta) {
  const fd = new FormData(); fd.append('file', file); fd.append('crop', crop); fd.append('points', JSON.stringify(points)); fd.append('meta', JSON.stringify(meta || {}));
  return call('/api/gold', { method: 'POST', body: fd });
}
