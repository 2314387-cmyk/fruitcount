import { settings } from './config.js';
import { hasNative, nativeAnalyze } from './app.js';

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
  catch { throw Object.assign(new Error(`Không kết nối được máy chủ phân tích (${base() || location.origin}). Hãy chạy chay_api.bat, hoặc sửa địa chỉ trong Cài đặt.`), { status: 0 }); }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(typeof body.detail === 'string' && body.detail !== 'Not Found' ? body.detail : `Máy chủ trả lỗi ${res.status}.`), { status: res.status });
  return body;
}
// Trong app Android: chưa có máy chủ (hoặc không kết nối được) thì AI chạy ngay trên điện thoại
const DEVICE = { ok: true, device: true, model: 'AI trên điện thoại', classes: 10, task: 'detect', detail: '' };
let probe = { url: '', ok: false, at: 0 };
/** Máy chủ có trả lời trong 2,5 giây không (nhớ kết quả 30 giây) — tránh treo lâu khi địa chỉ cũ không còn. */
async function serverUp() {
  const u = base(); if (!u) return false;
  if (probe.url === u && Date.now() - probe.at < 30000) return probe.ok;
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), 2500);
  let ok = false;
  try { ok = (await fetch(u + '/api/health', { signal: ac.signal })).ok; } catch {}
  clearTimeout(t); probe = { url: u, ok, at: Date.now() };
  return ok;
}
const useDevice = async () => hasNative() && !(await serverUp());
/** Đang dùng bộ đếm trên điện thoại (app Android, chưa có / không kết nối được máy chủ). */
export const usingDevice = () => hasNative() && (!base() || (probe.url === base() && !probe.ok));
const offline = (e) => hasNative() && (e.status === 0 || e.status === 503);
export async function health() {
  if (await useDevice()) return DEVICE;
  try { return await call('/api/health'); } catch (e) { if (offline(e)) return DEVICE; throw e; }
}
export const classes = () => call('/api/classes');
export async function analyzeImage(file, o) {
  if (await useDevice()) return nativeAnalyze(file, 'image', o);
  try { return await serverImage(file, o); } catch (e) { if (offline(e)) return nativeAnalyze(file, 'image', o); throw e; }
}
function serverImage(file, o) {
  const fd = new FormData(); fd.append('file', file); fd.append('conf', o.conf); fd.append('tiled', o.tiled ? 'auto' : 'off'); fd.append('imgsz', o.tiled ? 1280 : 960); fd.append('crop', o.crop || 'auto');
  return call('/api/analyze/image', { method: 'POST', body: fd });
}
export async function analyzeVideo(file, o, onProgress) {
  if (await useDevice()) return nativeAnalyze(file, 'video', o, onProgress);
  try { return await serverVideo(file, o, onProgress); } catch (e) { if (offline(e)) return nativeAnalyze(file, 'video', o, onProgress); throw e; }
}
async function serverVideo(file, o, onProgress) {
  const fd = new FormData(); fd.append('file', file);
  for (const [k, v] of Object.entries({ crop: o.crop || 'auto', conf: o.conf, tracker: o.tracker, min_hits: o.minHits, line: o.line || '', stride: 0 })) fd.append(k, v);
  let job;
  try { job = (await call('/api/video/start', { method: 'POST', body: fd })).job; }
  catch (e) { if (!/404|Not Found/.test(e.message)) throw e; return call('/api/analyze/video', { method: 'POST', body: fd }); }
  for (;;) {
    await new Promise((r) => setTimeout(r, 800));
    const j = await call(`/api/video/${job}`);
    if (onProgress && j.progress) onProgress(j.progress);
    if (j.status === 'done') return j.result;
    if (j.status === 'err') throw new Error(j.error || 'Phân tích video thất bại.');
  }
}
export const thresholds = () => call('/api/thresholds');
export const learnStatus = () => call('/api/learn/status');
export function learnTrain(epochs = 12, target = '') { const fd = new FormData(); fd.append('epochs', epochs); if (target) fd.append('target', target); return call('/api/learn/train', { method: 'POST', body: fd }); }
export function learnSample(blob, labels, sid) { const fd = new FormData(); fd.append('file', blob, `${sid}.jpg`); fd.append('labels', JSON.stringify(labels)); fd.append('sid', sid); return call('/api/learn/sample', { method: 'POST', body: fd }); }
