import { esc, toast } from '../core/dom.js';
import { num, d } from '../core/format.js';
import * as api from '../services/api.js';

export const learnHtml = (title = 'Học thêm từ ảnh bạn đã sửa', compact = false) => `<section class="panel learn${compact ? ' compact' : ''}" id="learnBox">
    <div class="ln-head"><div><h3>${esc(title)}</h3><p class="muted small">Sửa khung quả → AI học lại từ đáp án đúng.</p></div>
      <button class="btn primary" id="lnTrain" disabled>Huấn luyện thêm</button></div>
    <div class="ln-stats"><div><span>Ảnh AI đã nhận để học</span><b id="lnN">–</b></div><div><span>Lần học gần nhất</span><b id="lnLast">–</b></div><div><span>Sai số đếm trước → sau</span><b id="lnErr">–</b></div></div>
    <div class="ln-prog" id="lnProg" hidden><div class="ln-bar"><i></i></div><small id="lnStage"></small></div>
    <div id="lnRes"></div></section>`;

export function initLearn(box) {
  const $l = (q) => box.querySelector(q), P = (e) => `${Math.round(e * 100)}%`;
  async function refresh() {
    if (!box.isConnected) return;
    let s; try { s = await api.learnStatus(); } catch { $l('#lnRes').innerHTML = '<p class="muted small">Máy chủ phân tích chưa chạy.</p>'; return; }
    const last = s.last, btn = $l('#lnTrain');
    $l('#lnN').textContent = num(s.samples);
    $l('#lnLast').textContent = last ? d(last.when) : 'Chưa có';
    $l('#lnErr').innerHTML = last ? `${P(last.before.error)} → <span class="${last.swapped ? 'up' : ''}">${P(last.after.error)}</span>` : '–';
    btn.disabled = s.training || s.samples < 3;
    btn.textContent = s.training ? 'Đang học…' : s.samples < 3 ? `Cần thêm ${3 - s.samples} ảnh đã sửa` : 'Huấn luyện thêm';
    $l('#lnProg').hidden = !s.training;
    if (s.training) {
      const learning = s.stage.startsWith('Đang học');
      $l('.ln-bar i').style.width = `${learning && s.epochs ? Math.max(4, (s.epoch / s.epochs) * 100) : s.stage.startsWith('So sánh') ? 100 : 3}%`;
      $l('#lnStage').textContent = `${s.stage}${learning ? ` · vòng ${s.epoch}/${s.epochs}` : ''}…`;
      setTimeout(refresh, 2500);
    }
    $l('#lnRes').innerHTML = s.error ? `<p class="form-error">${esc(s.error)}</p>`
      : last && !s.training ? `<p class="ln-msg ${last.swapped ? 'ok' : ''}">${last.swapped
        ? `Model mới đếm đúng hơn trên ${last.samples} ảnh đã sửa (sai số ${P(last.before.error)} → ${P(last.after.error)}) và đã được đưa vào dùng.`
        : `Model mới chưa tốt hơn (sai số ${P(last.before.error)} → ${P(last.after.error)}), vẫn giữ model cũ. Sửa thêm vài ảnh rồi thử lại.`}</p>` : '';
  }
  $l('#lnTrain').onclick = async () => { try { await api.learnTrain(12); toast('Bắt đầu học thêm. Trong lúc học, phân tích sẽ chậm hơn.', 'ok', 6000); refresh(); } catch (e) { toast(e.message, 'err'); } };
  refresh();
  return { refresh };
}
