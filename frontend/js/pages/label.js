// Đánh dấu quả: tạo bộ ĐÁP ÁN CHUẨN để đo độ chính xác đếm trên ảnh thật.
// Model chấm sẵn các quả nó thấy; người dùng bấm thêm quả bị sót, bấm vào chấm sai để bỏ. Lưu ảnh + toạ độ vào backend/gold/.
import { $, esc, toast, setBusy } from '../core/dom.js';
import * as api from '../services/api.js';
import { CROPS } from '../services/config.js';

export async function label(page) {
  let gold = {}; try { gold = await api.goldList(); } catch (e) { toast(e.message, 'err'); }
  const cnt = (c) => (gold[c] || []).length;
  page.innerHTML = `
  <div class="lb">
    <aside class="lb-side">
      <div class="field"><label for="lbCrop">Loại quả trong ảnh</label>
        <select id="lbCrop">${Object.entries(CROPS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
      <label class="drop" id="lbDrop" tabindex="0"><input type="file" id="lbFile" accept="image/*" multiple hidden>
        <svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 31V13m0 0-7 7m7-7 7 7M10 33v4a3 3 0 0 0 3 3h22a3 3 0 0 0 3-3v-4"/></svg>
        <strong>Chọn ảnh cần đánh dấu</strong><span>Chọn nhiều ảnh, làm lần lượt từng ảnh</span></label>
      <ol class="lb-help">
        <li><b>Bấm vào quả bị sót</b> → thêm chấm cam.</li>
        <li><b>Bấm vào chấm sai</b> (lá, cành, đếm trùng) → bỏ chấm.</li>
        <li>Lăn chuột để phóng to, kéo để di chuyển ảnh. Phím <b>H</b> ẩn/hiện chấm, <b>Z</b> hoàn tác.</li>
        <li>Mỗi quả nhìn thấy (kể cả bị che một phần) = <b>đúng một chấm</b>. Quả quá mờ không chắc thì bỏ qua cả ảnh.</li>
      </ol>
      <section class="lb-stat"><h3>Đã có trong bộ đáp án</h3>
        <p id="lbStat">${Object.entries(CROPS).map(([k, v]) => `${v}: <b>${cnt(k)}</b>`).join(' · ')}</p>
        <p class="muted small">Mục tiêu: 20–30 ảnh mỗi loại quả, chụp giống cách khách hàng sẽ chụp.</p></section>
    </aside>
    <section class="lb-main">
      <div class="an-empty" id="lbEmpty"><h2>Đưa ảnh vào để bắt đầu đánh dấu</h2><p class="muted">Model sẽ chấm sẵn các quả nó tìm được. Bạn chỉ sửa chỗ sai — mỗi ảnh khoảng 1–3 phút.</p></div>
      <div id="lbWork" hidden>
        <div class="lb-head"><div><p class="muted small" id="lbName"></p>
          <p class="big-count"><span id="lbCount">0</span> <span>quả</span> <small class="muted" id="lbModel"></small></p></div>
          <div class="btn-row"><button class="btn ghost small" id="lbUndo">Hoàn tác (Z)</button><button class="btn ghost small" id="lbHide">Ẩn chấm (H)</button>
            <button class="btn ghost small" id="lbFit">Vừa khung</button><button class="btn ghost small" id="lbSkip">Bỏ qua ảnh</button>
            <button class="btn primary small" id="lbSave">Lưu và sang ảnh tiếp</button></div></div>
        <div class="lb-canvas" id="lbBox"><canvas id="lbCv"></canvas><div class="lb-busy" id="lbBusy" hidden>Model đang chấm sẵn…</div></div>
        <p class="muted small" id="lbLeft"></p>
      </div>
    </section>
  </div>`;

  const cv = $('#lbCv'), box = $('#lbBox'), ctx = cv.getContext('2d');
  let queue = [], cur = null, img = null, pts = [], hist = [], hide = false, thr = {};
  let s = 1, ox = 0, oy = 0; // phóng to + dịch chuyển (toạ độ ảnh → màn hình: x*s+ox)
  try { thr = await api.thresholds(); } catch { /* API chưa chạy: báo khi phân tích */ }

  const drop = $('#lbDrop');
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); add([...e.dataTransfer.files]); });
  $('#lbFile').onchange = () => { add([...$('#lbFile').files]); $('#lbFile').value = ''; };

  function add(files) {
    queue.push(...files.filter((f) => f.type.startsWith('image/')));
    if (!cur) next();
  }
  async function next() {
    cur = queue.shift() || null; $('#lbLeft').textContent = queue.length ? `Còn ${queue.length} ảnh trong hàng đợi.` : '';
    if (!cur) { $('#lbWork').hidden = true; $('#lbEmpty').hidden = false; return; }
    $('#lbEmpty').hidden = true; $('#lbWork').hidden = false; $('#lbName').textContent = cur.name;
    img = await loadImg(cur); pts = []; hist = []; fit(); draw();
    $('#lbBusy').hidden = false; $('#lbModel').textContent = '';
    try {
      const crop = $('#lbCrop').value;
      const r = await api.analyzeImage(cur, { conf: 0.05, tiled: true, crop });   // lấy cả khung điểm thấp để sau này chọn ngưỡng
      const t = thr[crop] ?? 0.3;
      cur.cands = r.detections.map((d) => ({ box: d.box, conf: d.conf }));
      pts = r.detections.filter((d) => d.conf >= t).map((d) => ({ x: (d.box[0] + d.box[2]) / 2, y: (d.box[1] + d.box[3]) / 2, ai: true }));
      cur.modelCount = pts.length; $('#lbModel').textContent = `(model đếm được ${pts.length})`;
    } catch (e) { toast(`Model chưa chấm được: ${e.message}. Bạn vẫn có thể chấm tay toàn bộ.`, 'err'); cur.cands = []; cur.modelCount = null; }
    $('#lbBusy').hidden = true; draw();
  }
  const loadImg = (f) => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = URL.createObjectURL(f); });

  function fit() {
    const W = box.clientWidth, H = Math.max(420, Math.min(innerHeight - 220, 900));
    cv.width = W * devicePixelRatio; cv.height = H * devicePixelRatio; cv.style.height = H + 'px';
    s = Math.min(W / img.width, H / img.height); ox = (W - img.width * s) / 2; oy = (H - img.height * s) / 2;
  }
  function draw() {
    if (!img) return;
    const d = devicePixelRatio; ctx.setTransform(d, 0, 0, d, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.imageSmoothingQuality = 'high'; ctx.drawImage(img, ox, oy, img.width * s, img.height * s);
    if (!hide) for (const p of pts) {
      const x = p.x * s + ox, y = p.y * s + oy;
      ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fillStyle = p.ai ? '#3FA34D' : '#F07F32'; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke();
    }
    $('#lbCount').textContent = pts.length;
  }
  // bấm = thêm/bỏ chấm; kéo = di chuyển; lăn = phóng to quanh con trỏ
  let down = null;
  cv.addEventListener('pointerdown', (e) => { down = { x: e.offsetX, y: e.offsetY, ox, oy, moved: false }; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', (e) => {
    if (!down) return; const dx = e.offsetX - down.x, dy = e.offsetY - down.y;
    if (Math.hypot(dx, dy) > 4) down.moved = true;
    if (down.moved) { ox = down.ox + dx; oy = down.oy + dy; draw(); }
  });
  cv.addEventListener('pointerup', (e) => {
    if (!down) return; const m = down.moved; down = null; if (m || !img || hide) return;
    const x = (e.offsetX - ox) / s, y = (e.offsetY - oy) / s;
    if (x < 0 || y < 0 || x > img.width || y > img.height) return;
    const near = pts.findIndex((p) => Math.hypot((p.x - x) * s, (p.y - y) * s) <= 9);
    hist.push(pts.slice());
    if (near >= 0) pts.splice(near, 1); else pts.push({ x, y, ai: false });
    draw();
  });
  cv.addEventListener('wheel', (e) => {
    e.preventDefault(); const k = e.deltaY < 0 ? 1.2 : 1 / 1.2, ns = Math.min(Math.max(s * k, 0.05), 20);
    ox = e.offsetX - (e.offsetX - ox) * (ns / s); oy = e.offsetY - (e.offsetY - oy) * (ns / s); s = ns; draw();
  }, { passive: false });
  const undo = () => { if (hist.length) { pts = hist.pop(); draw(); } };
  const toggle = () => { hide = !hide; $('#lbHide').textContent = hide ? 'Hiện chấm (H)' : 'Ẩn chấm (H)'; draw(); };
  $('#lbUndo').onclick = undo; $('#lbHide').onclick = toggle; $('#lbFit').onclick = () => { fit(); draw(); };
  $('#lbSkip').onclick = () => next();
  const onKey = (e) => {
    if (!document.body.contains(cv)) return removeEventListener('keydown', onKey);
    if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName)) return;
    if (e.key === 'z' || e.key === 'Z') undo(); if (e.key === 'h' || e.key === 'H') toggle();
  };
  addEventListener('keydown', onKey);
  addEventListener('resize', () => { if (img && document.body.contains(cv)) { fit(); draw(); } });
  $('#lbSave').onclick = async () => {
    if (!cur) return; const b = $('#lbSave'); setBusy(b, true, 'Đang lưu…');
    try {
      gold = await api.goldSave(cur, $('#lbCrop').value, pts.map((p) => [p.x, p.y]),
        { model_count: cur.modelCount, model_thr: thr[$('#lbCrop').value] ?? null, added: pts.filter((p) => !p.ai).length,
          removed: cur.modelCount != null ? cur.modelCount - pts.filter((p) => p.ai).length : null, candidates: cur.cands, original_name: cur.name });
      $('#lbStat').innerHTML = Object.entries(CROPS).map(([k, v]) => `${v}: <b>${(gold[k] || []).length}</b>`).join(' · ');
      toast(`Đã lưu: ${pts.length} quả.`, 'ok'); next();
    } catch (e) { toast(e.message, 'err'); }
    setBusy(b, false);
  };
}
