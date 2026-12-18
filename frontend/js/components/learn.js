import { esc, toast } from '../core/dom.js';
import { num, d } from '../core/format.js';
import * as api from '../services/api.js';
import * as db from '../services/db.js';

export const learnHtml = (title = 'Học thêm từ ảnh bạn đã sửa', compact = false) => `<section class="panel learn${compact ? ' compact' : ''}" id="learnBox">
    <div class="ln-head"><div><h3>${esc(title)}</h3><p class="muted small">Sửa khung quả → AI học lại từ đáp án đúng.</p></div>
      <select id="lnTarget" aria-label="Model cần học" style="width:auto"><option value="">Tất cả model</option><option value="carot">Chỉ model cà rốt (nhanh hơn)</option><option value="main">Chỉ model chính (ca cao, hồng, dâu)</option></select>
      <button class="btn primary" id="lnTrain" disabled>Huấn luyện thêm</button></div>
    <div class="ln-stats"><div><span>Ảnh AI đã nhận để học</span><b id="lnN">–</b></div><div><span>Lần học gần nhất</span><b id="lnLast">–</b></div><div><span>Sai số đếm trước → sau</span><b id="lnErr">–</b></div></div>
    <div class="ln-prog" id="lnProg" hidden><div class="ln-bar"><i></i></div><small id="lnStage"></small></div>
    <div id="lnRes"></div></section>`;

export function initLearn(box) {
  const $l = (q) => box.querySelector(q), P = (e) => `${Math.round(e * 100)}%`;
  let timer = null, syncing = false;
  const sent = new Set();
  const again = (ms) => { clearTimeout(timer); timer = setTimeout(refresh, ms); };
  function offline(e) {
    const btn = $l('#lnTrain'); btn.disabled = true; btn.textContent = 'Huấn luyện thêm';
    const msg = e.status === 404 ? 'Máy chủ đang chạy bản cũ, chưa có chức năng học thêm. Cập nhật mã nguồn mới nhất (git pull), tắt rồi chạy lại chay_api.bat.'
      : e.status ? `Máy chủ báo lỗi khi đọc trạng thái học thêm: ${e.message}`
        : `${e.message} Trang sẽ tự kết nối lại khi máy chủ chạy.`;
    $l('#lnRes').innerHTML = `<p class="form-error">${esc(msg)}</p>`;
  }
  // Ảnh sửa lúc máy chủ tắt chỉ được lưu vào lịch sử: khi kết nối lại thì gửi bù cho máy chủ
  async function resend(ids) {
    if (syncing) return;
    const have = new Set(ids);
    let list;
    try { list = (await db.analyses.live()).filter((a) => a.edited && a.kind === 'image' && a.thumb && !have.has(a.id) && !sent.has(a.id)); } catch { return; }
    if (!list.length) return;
    syncing = true; let ok = 0;
    for (const [i, a] of list.entries()) {
      if (!box.isConnected) break;
      $l('#lnRes').innerHTML = `<p class="muted small">Đang gửi ${i + 1}/${list.length} ảnh đã sửa cho máy chủ…</p>`;
      sent.add(a.id);
      try {
        const blob = await (await fetch(a.thumb)).blob();
        await api.learnSample(blob, (a.dets || []).map((x) => ({ box: [x.x1, x.y1, x.x2, x.y2], crop: x.crop, ripeness: x.rip })), a.id);
        ok++;
      } catch {}
    }
    syncing = false;
    if (ok) toast(`Đã gửi ${num(ok)} ảnh đã sửa cho máy chủ để AI học.`, 'ok', 5000);
    refresh();
  }
  async function refresh() {
    if (!box.isConnected) return;
    let s; try { s = await api.learnStatus(); } catch (e) { offline(e); again(4000); return; }
    const last = s.last, btn = $l('#lnTrain');
    $l('#lnN').textContent = num(s.samples);
    $l('#lnLast').textContent = last ? d(last.when) : 'Chưa có';
    $l('#lnErr').innerHTML = last?.before ? `${P(last.before.error)} → <span class="${last.swapped ? 'up' : ''}">${P(last.after.error)}</span>` : '–';
    btn.disabled = s.training || s.samples < 3;
    btn.textContent = s.training ? 'Đang học…' : s.samples < 3 ? `Cần thêm ${3 - s.samples} ảnh đã sửa` : 'Huấn luyện thêm';
    $l('#lnProg').hidden = !s.training;
    if (s.training) {
      const learning = s.stage.startsWith('Đang học');
      $l('.ln-bar i').style.width = `${learning && s.epochs ? Math.max(4, (s.epoch / s.epochs) * 100) : s.stage.startsWith('So sánh') ? 100 : 3}%`;
      $l('#lnStage').textContent = `${s.stage}${learning ? ` · vòng ${s.epoch}/${s.epochs}` : ''}…`;
      again(2500);
    }
    $l('#lnRes').innerHTML = s.error ? `<p class="form-error">${esc(s.error)}</p>`
      : last && !s.training ? (!last.before ? '' : `<p class="ln-msg ${last.swapped ? 'ok' : ''}">${last.swapped
        ? `Model mới đếm đúng hơn trên ${last.samples} ảnh đã sửa (sai số ${P(last.before.error)} → ${P(last.after.error)}) và đã được đưa vào dùng.`
        : `Model mới chưa tốt hơn (sai số ${P(last.before.error)} → ${P(last.after.error)}), vẫn giữ model cũ. Sửa thêm vài ảnh rồi thử lại.`}</p>`)
        + Object.entries(last.extra || {}).map(([m, r]) => `<p class="ln-msg ${r.swapped ? 'ok' : ''}">${esc(m)} (${r.samples} ảnh): sai số ${P(r.before.error)} → ${P(r.after.error)} · ${r.swapped ? 'đã dùng model mới' : 'giữ model cũ'}.</p>`).join('') : '';
    if (Array.isArray(s.ids) && !s.training) resend(s.ids);
  }
  $l('#lnTrain').onclick = async () => { try { await api.learnTrain(12, $l('#lnTarget').value); toast('Bắt đầu học thêm. Trong lúc học, phân tích sẽ chậm hơn.', 'ok', 6000); refresh(); } catch (e) { toast(e.message, 'err'); } };
  refresh();
  return { refresh };
}
