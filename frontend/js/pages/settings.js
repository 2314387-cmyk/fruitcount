import { $, esc, toast, confirmDialog, setBusy } from '../core/dom.js';
import { settings, saveSettings, CROPS } from '../services/config.js';
import { authMode } from '../services/auth.js';
import * as api from '../services/api.js';
import * as db from '../services/db.js';
import { firebaseDialog } from './auth.js';
import { checkApi } from '../components/shell.js';
import { APP, FCApp, hasNative } from '../services/app.js';

export async function settingsPage(page) {
  const s = settings();
  const inApp = hasNative();
  page.innerHTML = `<div class="settings-grid">
  ${inApp ? `<section class="panel"><h3>Bộ đếm AI</h3><p>Ảnh và video được đếm bằng AI chạy ngay trên điện thoại: không cần máy chủ, không cần mạng. Kết quả lưu vào tài khoản và tự đồng bộ khi có mạng.</p></section>` : `<section class="panel"><h3>Máy chủ phân tích</h3>
    <div class="field"><label for="api">Địa chỉ API</label><input id="api" value="${esc(s.apiUrl)}" placeholder="${esc(api.base() || location.origin)}"></div>
    <div class="btn-row"><button class="btn primary small" id="saveApi">Lưu</button><button class="btn ghost small" id="testApi">Kiểm tra kết nối</button>${APP ? '<button class="btn ghost small" id="appConnect">Tự tìm máy chủ (trong app)</button>' : ''}</div><p class="small" id="apiRes"></p></section>`}
  <section class="panel"><h3>Tài khoản và dữ liệu</h3>
    <p>${authMode() === 'firebase' ? 'Đang dùng <b>Firebase</b>: tài khoản và dữ liệu lưu trên đám mây, đăng nhập được từ mọi máy.' : 'Đang dùng <b>chế độ máy cục bộ</b>: tài khoản và dữ liệu chỉ lưu trong trình duyệt này.'}</p>
    <div class="btn-row"><button class="btn ghost small" id="fb">${authMode() === 'firebase' ? 'Đổi cấu hình Firebase' : 'Kết nối Firebase'}</button><button class="btn ghost small" id="backup">Tải bản sao lưu (JSON)</button>
    <label class="btn ghost small file-btn">Khôi phục từ bản sao lưu<input type="file" id="restore" accept="application/json" hidden></label></div></section>
  <section class="panel"><h3>Giao diện</h3>
    <div class="seg" role="group" aria-label="Chế độ màu">${[['auto', 'Theo hệ thống'], ['light', 'Sáng'], ['dark', 'Tối']].map(([k, l]) => `<button data-theme="${k}" aria-pressed="${s.theme === k}">${l}</button>`).join('')}</div></section>
  <section class="panel"><h3>Khối lượng trung bình một quả</h3>
    ${Object.entries(CROPS).map(([k, v]) => `<label class="yrow">${v} <input type="number" min="1" data-w="${k}" value="${s.weights[k]}"> g</label>`).join('')}</section>
  <section class="panel danger-zone"><h3>Xoá dữ liệu</h3><p class="muted small">Xoá toàn bộ vườn, lô và lịch sử phân tích của tài khoản này. Không hoàn tác được.</p><button class="btn danger small" id="wipe">Xoá toàn bộ dữ liệu</button></section>
  </div>`;
  if (!inApp) {
  if (APP) $('#appConnect').onclick = () => FCApp.connect();
  $('#saveApi').onclick = () => { saveSettings({ apiUrl: $('#api').value.trim() }); toast('Đã lưu địa chỉ API.', 'ok'); checkApi(); };
  $('#testApi').onclick = async (e) => {
    saveSettings({ apiUrl: $('#api').value.trim() }); setBusy(e.target, true, 'Đang kiểm tra…');
    try { const h = await api.health(); $('#apiRes').textContent = h.device ? 'Chưa kết nối máy chủ: ảnh và video được đếm bằng AI ngay trên điện thoại (không cần mạng).' : h.ok ? `Kết nối được. Model ${h.model}, ${h.classes} lớp, tác vụ ${h.task}.` : `Kết nối được nhưng chưa có model: ${h.detail}`; }
    catch (x) { $('#apiRes').textContent = x.message; } finally { setBusy(e.target, false); checkApi(); }
  };
  }
  $('#fb').onclick = firebaseDialog;
  page.querySelectorAll('[data-theme]').forEach((b) => (b.onclick = () => { saveSettings({ theme: b.dataset.theme }); page.querySelectorAll('[data-theme]').forEach((x) => x.setAttribute('aria-pressed', x === b)); }));
  page.querySelectorAll('[data-w]').forEach((i) => (i.onchange = () => { saveSettings({ weights: { ...settings().weights, [i.dataset.w]: Math.max(1, +i.value || 1) } }); toast('Đã lưu.', 'ok'); }));
  $('#backup').onclick = async () => {
    const S = await db.snapshot(); const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'fruitcount', version: 1, exportedAt: new Date().toISOString(), farms: S.farms, plots: S.plots, analyses: S.analyses })], { type: 'application/json' }));
    a.download = `fruitcount_sao_luu_${new Date().toISOString().slice(0, 10)}.json`; a.click();
  };
  $('#restore').onchange = async (e) => {
    try {
      const j = JSON.parse(await e.target.files[0].text()); if (j.app !== 'fruitcount') throw new Error('Tệp không phải bản sao lưu FruitCount.');
      for (const x of j.farms || []) await db.farms.save(x); for (const x of j.plots || []) await db.plots.save(x); for (const x of j.analyses || []) await db.analyses.save(x);
      toast(`Đã khôi phục ${j.farms?.length || 0} vườn, ${j.plots?.length || 0} lô, ${j.analyses?.length || 0} lần phân tích.`, 'ok');
    } catch (x) { toast('Không khôi phục được: ' + x.message, 'err'); }
  };
  $('#wipe').onclick = async () => {
    if (!(await confirmDialog('Xoá toàn bộ dữ liệu?', 'Mọi vườn, lô và lịch sử phân tích của tài khoản này sẽ bị xoá vĩnh viễn.', 'Xoá vĩnh viễn'))) return;
    const S = await db.snapshot();
    for (const x of S.analyses) await db.analyses.remove(x.id); for (const x of S.plots) await db.plots.remove(x.id); for (const x of S.farms) await db.farms.remove(x.id);
    toast('Đã xoá toàn bộ dữ liệu.', 'ok');
  };
}
