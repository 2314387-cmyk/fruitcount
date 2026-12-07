// Phân tích: một ảnh, một video, hoặc nhiều ảnh cùng lúc (hàng đợi). Kết quả gắn với lô và lưu vào lịch sử.
import { $, $$, esc, toast } from '../core/dom.js';
import { num, pct, kg } from '../core/format.js';
import * as api from '../services/api.js';
import * as db from '../services/db.js';
import { CROPS, RIPENESS, settings, saveSettings } from '../services/config.js';
import { readExif } from '../services/exif.js';
import { summarize, sumTotal, yieldG } from '../services/stats.js';
import { detectionsCsv, printable } from '../services/report.js';
import { Viewer, fruitLabel } from '../components/viewer.js';
import { glyph } from '../components/glyph.js';
import { fruitArt } from '../components/fruit-art.js';
import { spark } from '../components/charts.js';
import { checkApi } from '../components/shell.js';
import { go } from '../core/router.js';
import { countUp } from '../core/motion.js';

const STATUS = { wait: 'Đang chờ', run: 'Đang phân tích', done: 'Xong', saved: 'Đã lưu', err: 'Lỗi' };
const key = (d) => `${d.crop}|${d.ripeness}`;

export async function analyze(page, q) {
  const S = await db.snapshot(); const st = settings();
  const plotOpts = S.plots.map((p) => `<option value="${p.id}" ${q.get('plot') === p.id ? 'selected' : ''}>${esc(S.farmById[p.farmId]?.name || '')} › ${esc(p.name)} (${CROPS[p.crop] || ''})</option>`).join('');
  page.innerHTML = `
  <div class="an">
    <aside class="an-side">
      <label class="drop" id="drop" tabindex="0">
        <input type="file" id="file" accept="image/*,video/*" multiple hidden>
        <svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 31V13m0 0-7 7m7-7 7 7M10 33v4a3 3 0 0 0 3 3h22a3 3 0 0 0 3-3v-4"/></svg>
        <strong>Chọn ảnh hoặc video</strong><span>Kéo thả nhiều ảnh để phân tích hàng loạt</span>
      </label>
      <button class="linkish" id="sample">Thử với ảnh mẫu 130 quả hồng</button>
      <div class="field"><label for="plot">Gắn kết quả vào lô</label>
        <select id="plot"><option value="">Không gắn lô</option>${plotOpts}</select>
        ${S.plots.length ? '' : '<small>Chưa có lô. <a href="#/farms">Tạo vườn và lô</a> để theo dõi theo thời gian.</small>'}</div>
      <div class="field"><label for="cropSel">Loại quả trong ảnh</label>
        <select id="cropSel"><option value="auto">Tự động nhận diện</option>${Object.entries(CROPS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
        <small>Chọn đúng loại quả để không bị lẫn (ví dụ ca cao trái đỏ bị gọi là hồng). Gắn lô thì tự chọn theo loại cây của lô.</small></div>
      <div class="field"><label for="trees">Số cây trong mỗi ảnh / video</label><input type="number" id="trees" min="1" value="1">
        <small>Dùng để quy ra sản lượng cả lô: (quả chín ÷ số cây đã chụp) × số cây của lô.</small></div>
      <label class="check"><input type="checkbox" id="autosave" ${st.autosave !== false ? 'checked' : ''}> Tự lưu vào lịch sử sau khi phân tích</label>
      <details class="adv" ${q.get('adv') ? 'open' : ''}><summary>Tuỳ chỉnh nâng cao</summary>
        <label class="check"><input type="checkbox" id="tiled" ${st.tiled ? 'checked' : ''}> Chia ô cho ảnh đông quả<small>Cắt ảnh lớn thành ô 640 px chồng lấn để bắt quả nhỏ.</small></label>
        <div class="field"><label for="tracker">Theo dõi trong video</label><select id="tracker"><option value="bytetrack" ${st.tracker !== 'botsort' ? 'selected' : ''}>ByteTrack – nhanh (khuyên dùng)</option><option value="botsort" ${st.tracker === 'botsort' ? 'selected' : ''}>BoT-SORT – chậm hơn, cho video rung lắc mạnh</option></select></div>
        <div class="field"><label>Chỉ đếm quả xuất hiện từ <output id="hitsO">${st.minHits}</output> khung</label><input type="range" id="minHits" min="1" max="15" value="${st.minHits}"></div>
        <div class="field"><label for="line">Cách đếm trong video</label><select id="line"><option value="">Mỗi quả (ID) đếm một lần</option><option value="y:0.5">Chỉ đếm khi qua vạch ngang</option><option value="x:0.5">Chỉ đếm khi qua vạch dọc</option></select></div>
      </details>
      <section class="queue" id="queueBox" hidden><h3>Hàng đợi <span id="qCount"></span></h3><ol id="queue"></ol>
        <div class="q-actions"><button class="btn ghost small" id="saveAll">Lưu tất cả</button><button class="btn ghost small" id="clearQ">Xoá hàng đợi</button></div></section>
    </aside>
    <section class="an-main">
      <div class="an-empty" id="empty"><div class="trio" aria-hidden="true">${fruitArt.hong('chin')}${fruitArt.cacao('chin')}${fruitArt.dau('chin')}</div>
        <h2>Đưa ảnh vào để bắt đầu đếm</h2>
        <p class="muted">Chụp rõ cả chùm hoặc cả cây, đủ sáng. Với video, đi chậm dọc luống và giữ máy ngang tầm quả. Mỗi quả chỉ được đếm một lần.</p></div>
      <div id="res" hidden>
        <div class="res-head">
          <div><p class="muted small" id="fname"></p><p class="big-count"><span id="total">0</span> <span id="unit">quả</span></p></div>
          <div class="toolbar">
            <div class="seg" role="group" aria-label="Kiểu hiển thị"><button data-shape="num" aria-pressed="true">Đánh số</button><button data-shape="box" aria-pressed="false">Khung</button><button data-shape="poly" aria-pressed="false">Đường viền</button><button data-shape="none" aria-pressed="false">Ẩn</button></div>
            <button class="btn ghost small" id="png">Tải ảnh</button><button class="btn ghost small" id="csv">Tải CSV</button><button class="btn ghost small" id="rep">Xuất báo cáo</button>
            <button class="btn primary small" id="save">Lưu vào lịch sử</button>
          </div>
        </div>
        <div id="viewer"></div>
        <p class="credit" id="credit" hidden></p>
        <div class="chips" id="chips"></div>
        <div class="ledger">
          <section><h3>Sổ kiểm đếm</h3><p class="muted small" id="tallyHint">Mỗi ký hiệu là một quả. Rê chuột để thấy quả đó trên ảnh.</p><div class="tally" id="tally"></div></section>
          <section><h3>Tổng hợp</h3><table class="tbl" id="sum"></table>
            <h3>Ước tính sản lượng</h3><div id="yield"></div>
            <div id="vstats" hidden><h3>Theo thời gian</h3><div id="spark"></div><p class="muted small" id="vnote"></p></div></section>
        </div>
      </div>
    </section>
  </div>`;

  const V = new Viewer($('#viewer'), { onHover: (id) => { $$('#tally svg.on').forEach((s) => s.classList.remove('on')); if (id != null) $(`#tally [data-id="${id}"]`)?.classList.add('on'); } });
  const queue = []; let sel = null, running = false;
  const confVal = () => 'auto';   // ngưỡng luôn tự động theo loại quả (thresholds.json) — người dùng không cần chỉnh
  const opt = () => ({ crop: $('#cropSel').value, conf: confVal(), tiled: $('#tiled').checked, tracker: $('#tracker').value, minHits: +$('#minHits').value, line: $('#line').value, stride: 1 });
  for (const [i, o] of [['#minHits', '#hitsO']]) $(i).addEventListener('input', () => ($(o).textContent = $(i).value));
  page.querySelector('.adv').addEventListener('change', () => saveSettings({ tiled: $('#tiled').checked, tracker: $('#tracker').value, minHits: +$('#minHits').value }));
  $('#autosave').onchange = () => saveSettings({ autosave: $('#autosave').checked });

  // ----- nhận tệp -----
  const drop = $('#drop');
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); add([...e.dataTransfer.files]); });
  drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#file').click(); } });
  $('#file').onchange = () => { add([...$('#file').files]); $('#file').value = ''; };

  function add(files) {
    const ok = files.filter((f) => /^(image|video)\//.test(f.type));
    if (ok.length < files.length) toast(`Bỏ qua ${files.length - ok.length} tệp không phải ảnh hay video.`);
    for (const f of ok) queue.push({ id: crypto.randomUUID(), file: f, name: f.name, kind: f.type.startsWith('video') ? 'video' : 'image', status: 'wait', url: URL.createObjectURL(f), plotId: $('#plot').value || null, trees: Math.max(1, +$('#trees').value || 1) });
    if (!sel && queue.length) show(queue.find((x) => x.status === 'wait') || queue[0]);
    renderQueue(); pump();
  }
  async function pump() {
    if (running) return; running = true;
    let it;
    while ((it = queue.find((x) => x.status === 'wait'))) {
      it.status = 'run'; renderQueue(); if (sel === it) show(it);
      try {
        it.exif = it.kind === 'image' ? await readExif(it.file).catch(() => ({})) : {};
        it.res = it.kind === 'video' ? await api.analyzeVideo(it.file, opt(), (p) => { it.prog = p; if (sel === it) V.busy(true, progText(p)); renderQueue(); }) : await api.analyzeImage(it.file, opt());
        it.items = it.kind === 'video' ? it.res.tracks : it.res.detections; it.status = 'done';
        renderQueue(); if (sel === it) show(it);
        if ($('#autosave').checked) await persist(it).catch((e) => toast('Không lưu được: ' + e.message, 'err'));
      } catch (e) { it.status = 'err'; it.error = e.message; if (queue.length === 1) toast(e.message, 'err', 9000); checkApi(); }
      renderQueue(); if (sel === it) show(it);
    }
    running = false;
  }
  const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, '0')}`;
  const progText = (p) => `Đang đếm video… ${Math.round((p.frac || 0) * 100)}% · đã thấy ${p.count || 0} quả${p.eta != null ? ` · còn khoảng ${mmss(p.eta)}` : ''}`;
  function renderQueue() {
    $('#queueBox').hidden = queue.length < 2;
    $('#qCount').textContent = `(${queue.filter((x) => x.status === 'done' || x.status === 'saved').length}/${queue.length})`;
    $('#queue').innerHTML = queue.map((x) => `<li class="${x === sel ? 'sel' : ''} st-${x.status}"><button data-q="${x.id}"><span class="q-name">${esc(x.name)}</span>
      <span class="q-st">${x.status === 'err' ? 'Lỗi' : x.items ? `${x.items.length} quả · ${STATUS[x.status]}` : x.status === 'run' && x.prog ? `${Math.round(x.prog.frac * 100)}% · ${x.prog.count} quả` : STATUS[x.status]}</span></button></li>`).join('');
  }
  $('#queue').addEventListener('click', (e) => { const b = e.target.closest('[data-q]'); if (b) show(queue.find((x) => x.id === b.dataset.q)); });
  $('#clearQ').onclick = () => { queue.splice(0).forEach((x) => x.url && URL.revokeObjectURL(x.url)); sel = null; renderQueue(); $('#res').hidden = true; $('#empty').hidden = false; };
  $('#saveAll').onclick = async () => { let n = 0; for (const it of queue) if (it.status === 'done') { await persist(it); n++; } renderQueue(); toast(n ? `Đã lưu ${n} kết quả.` : 'Không còn kết quả nào chưa lưu.', 'ok'); };

  $('#sample').onclick = async () => {
    const res = await fetch('sample/hong_mau.json').then((r) => r.json());
    const it = { trees: Math.max(1, +$('#trees').value || 1), id: 'sample', name: 'hong_mau.jpg', kind: 'image', status: 'done', url: 'sample/hong_mau.jpg', res, items: res.detections, exif: {}, sample: true, plotId: $('#plot').value || null };
    queue.push(it); show(it); renderQueue();
  };

  // ----- hiển thị một mục -----
  function show(it) {
    sel = it; renderQueue();
    $('#empty').hidden = true; $('#res').hidden = false;
    if (V.src !== it.url) { V.load(it.url, it.kind); V.src = it.url; }
    V.hidden = new Set(); V.set(it.res || null, it.items || []);
    V.busy(it.status === 'run' || it.status === 'wait', it.status === 'wait' ? 'Đang chờ đến lượt…' : it.kind === 'video' ? (it.prog ? progText(it.prog) : 'Đang gửi video lên máy chủ…') : 'Đang tìm và phân loại quả…');
    $('#fname').textContent = it.sample ? it.res.sample.title : it.name;
    $('#credit').hidden = !it.sample; if (it.sample) $('#credit').textContent = it.res.sample.credit;
    $('#save').textContent = it.status === 'saved' ? 'Đã lưu' : 'Lưu vào lịch sử'; $('#save').disabled = it.status !== 'done';
    if (it.status === 'err') { $('#total').textContent = '–'; $('#unit').textContent = ''; $('#chips').innerHTML = ''; $('#tally').innerHTML = `<p class="form-error">${esc(it.error)}</p>`; $('#sum').innerHTML = ''; $('#yield').innerHTML = ''; $('#vstats').hidden = true; return; }
    render();
  }
  function render() {
    const it = sel, items = it.items || [], shown = items.filter((d) => V.visible(d));
    $('#total').textContent = it.res ? num(shown.length) : '…';
    if (it.res && it._counted !== it.status) { it._counted = it.status; countUp([$('#total')], 700); }
    $('#unit').textContent = it.kind === 'video' ? 'quả, mỗi quả đếm một lần' : 'quả';
    const groups = [...new Set(items.map(key))].sort();
    $('#chips').innerHTML = groups.map((g) => { const [c, r] = g.split('|'); return `<button class="chip" data-k="${g}" aria-pressed="${!V.hidden.has(g)}">${glyph(c, r)}${CROPS[c] || c} ${(RIPENESS[r] || r).toLowerCase()} <b>${items.filter((d) => key(d) === g).length}</b></button>`; }).join('');
    let prev = null;
    $('#tally').innerHTML = [...shown].sort((a, b) => key(a).localeCompare(key(b)) || V.num(a.id) - V.num(b.id)).map((d) => { const gap = prev && prev !== key(d) ? '<span class="gap"></span>' : ''; prev = key(d); return gap + glyph(d.crop, d.ripeness, `Quả số ${V.num(d.id)}, ${fruitLabel(d)}`, `data-id="${d.id}" tabindex="0"`).replace('<svg ', `<svg data-n="${V.num(d.id)}" `); }).join('') || '<p class="muted">Chưa có quả nào.</p>';
    $('#tallyHint').textContent = it.kind === 'video' ? 'Mỗi ký hiệu là một quả duy nhất. Bấm vào để tua tới lúc quả đó rõ nhất.' : 'Mỗi ký hiệu là một quả. Rê chuột để thấy quả đó trên ảnh.';
    const sum = summarize(shown);
    $('#sum').innerHTML = `<thead><tr><th>Loại quả</th><th>Chín</th><th>Chưa chín</th><th>Hỏng</th><th>Tổng</th></tr></thead><tbody>${Object.entries(sum).map(([c, s]) => `<tr><td>${CROPS[c] || c}</td><td>${s.chin}</td><td>${s.chua_chin}</td><td>${s.hong}</td><td><b>${sumTotal(s)}</b></td></tr>`).join('') || '<tr><td colspan="5" class="muted">Chưa có quả</td></tr>'}</tbody>`;
    const w = settings().weights;
    $('#yield').innerHTML = Object.entries(sum).filter(([c]) => w[c]).map(([c, s]) => `<label class="yrow">${CROPS[c]}: ${s.chin} quả chín × <input type="number" min="1" value="${w[c]}" data-crop="${c}" aria-label="Khối lượng trung bình một quả ${CROPS[c]} (gam)"> g <b>${kg(s.chin * w[c])}</b></label>`).join('') || '<p class="muted small">Chưa có quả chín.</p>';
    $('#vstats').hidden = it.kind !== 'video' || !it.res;
    if (it.kind === 'video' && it.res) {
      const r = it.res; $('#spark').innerHTML = spark(r.timeline || []);
      $('#vnote').textContent = `${r.tracker === 'botsort' ? 'BoT-SORT' : 'ByteTrack'} tạo ${r.raw_ids} ID; giữ ${r.tracks.length} quả xuất hiện đủ số khung${r.line ? ' và đi qua vạch' : ''}. Xử lý ${num(r.frames_done)} khung trong ${num(r.ms / 1000, 1)} giây.`;
    }
    V.draw();
  }
  $('#chips').addEventListener('click', (e) => { const b = e.target.closest('.chip'); if (!b) return; V.hidden.has(b.dataset.k) ? V.hidden.delete(b.dataset.k) : V.hidden.add(b.dataset.k); render(); });
  $('#tally').addEventListener('mouseover', (e) => { const s = e.target.closest('[data-id]'); if (s) { V.hover = +s.dataset.id; V.draw(); } });
  $('#tally').addEventListener('focusin', (e) => { const s = e.target.closest('[data-id]'); if (s) { V.hover = +s.dataset.id; V.draw(); } });
  $('#tally').addEventListener('mouseleave', () => { V.hover = null; V.draw(); });
  $('#tally').addEventListener('click', (e) => { const s = e.target.closest('[data-id]'); if (!s || sel?.kind !== 'video') return; const t = sel.items.find((x) => x.id === +s.dataset.id); if (t) V.seekTo(t.best_frame); });
  $('#yield').addEventListener('change', (e) => { const i = e.target.closest('[data-crop]'); if (!i) return; saveSettings({ weights: { ...settings().weights, [i.dataset.crop]: Math.max(1, +i.value || 1) } }); render(); });
  $$('.seg button', page).forEach((b) => (b.onclick = () => { V.shape = b.dataset.shape; $$('.seg button', page).forEach((x) => x.setAttribute('aria-pressed', x === b)); V.draw(); }));
  const syncCrop = () => { const p = S.plotById[$('#plot').value]; if (p?.crop) $('#cropSel').value = p.crop; };
  syncCrop();
  $('#plot').onchange = () => { syncCrop(); if (sel && sel.status !== 'saved') sel.plotId = $('#plot').value || null; };

  // ----- lưu / xuất -----
  async function thumbOf(it, maxW = 720) {
    if (it === sel) return V.snapshot(maxW, false);
    const img = new Image(); img.src = it.url; await img.decode();
    const s = Math.min(1, maxW / img.naturalWidth); const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); return { url: c.toDataURL('image/jpeg', 0.8), w: c.width, h: c.height, s };
  }
  async function persist(it) {
    if (it.status === 'saved') return;
    if (it.kind === 'video') {
      if (it !== sel) show(it);
      const v = V.vid; if (v.readyState < 1) await new Promise((r) => v.addEventListener('loadedmetadata', r, { once: true }));
      if (v.currentTime < 0.05 && isFinite(v.duration)) { v.currentTime = v.duration / 3; await new Promise((r) => v.addEventListener('seeked', r, { once: true })); }
    }
    const th = await thumbOf(it); const sum = summarize(it.items); const r = (v) => Math.round(v * th.s * 10) / 10;
    const plot = S.plotById[it.plotId];
    const rec = await db.analyses.save({
      fileName: it.name, kind: it.kind, plotId: it.plotId || null, farmId: plot?.farmId || null,
      takenAt: it.exif?.takenAt ? exifDate(it.exif.takenAt) : new Date().toISOString(), gps: it.exif?.gps || null,
      summary: sum, total: it.items.length, ripe: Object.values(sum).reduce((a, s) => a + s.chin, 0), yieldG: yieldG(sum),
      model: it.res.model, conf: confVal(), thumb: th.url, thumbW: th.w, thumbH: th.h, sample: !!it.sample,
      // Firestore không nhận mảng lồng mảng → mỗi quả là một object
      dets: it.kind === 'image' ? it.items.map((d) => ({ x1: r(d.box[0]), y1: r(d.box[1]), x2: r(d.box[2]), y2: r(d.box[3]), crop: d.crop, rip: d.ripeness, conf: d.conf ?? null, stage: d.stage ?? null })) : [],
      tracks: it.kind === 'video' ? it.items.map((t) => ({ id: t.id, crop: t.crop, rip: t.ripeness, frames: t.frames, vote: t.vote_share })) : [],
      cropMode: $('#cropSel').value,
      video: it.kind === 'video' ? { tracker: it.res.tracker, frames: it.res.frames_done, rawIds: it.res.raw_ids, fps: it.res.fps } : null,
      note: '', trees: it.trees || Math.max(1, +$('#trees').value || 1),
    });
    it.status = 'saved'; it.recId = rec.id; renderQueue(); if (it === sel) show(it);
    return rec;
  }
  $('#save').onclick = async () => { try { const rec = await persist(sel); toast('Đã lưu vào lịch sử.', 'ok'); if (queue.length === 1) go(`/analysis/${rec.id}`); } catch (e) { toast('Không lưu được: ' + e.message, 'err'); } };
  $('#csv').onclick = () => sel?.items && detectionsCsv(sel.name, sel.items.filter((d) => V.visible(d)), sel.kind === 'video', V.order);
  $('#png').onclick = () => { if (!sel?.res) return; const a = document.createElement('a'); a.href = V.snapshot(2400).url; a.download = sel.name.replace(/\.[^.]+$/, '') + '_danh_so.jpg'; a.click(); };
  $('#rep').onclick = () => {
    if (!sel?.res) return;
    const sum = summarize(sel.items.filter((d) => V.visible(d))); const w = settings().weights;
    try {
      const T = Object.values(sum).reduce((t, s) => ({ chin: t.chin + s.chin, chua_chin: t.chua_chin + s.chua_chin, hong: t.hong + s.hong }), { chin: 0, chua_chin: 0, hong: 0 });
      const yg = Object.entries(sum).reduce((g, [c, s]) => g + s.chin * (w[c] || 0), 0);
      printable('Báo cáo đếm quả', `${esc(sel.name)} · ${esc(S.plotById[sel.plotId]?.name || 'Không gắn lô')} · ${new Date().toLocaleString('vi-VN')}`, [
        { title: 'Ảnh đã đánh số từng quả', html: `<figure><img src="${V.snapshot(1600).url}" alt=""><figcaption>Mỗi quả mang một số thứ tự, đánh từ trên xuống, trái sang phải. Màu số: cam là chín, xanh lá là chưa chín, tím mận là hỏng.</figcaption></figure>` },
        { title: 'Số lượng theo độ chín', html: `<table><tr><th>Loại quả</th><th>Chín</th><th>Chưa chín</th><th>Hỏng</th><th>Tổng</th></tr>${Object.entries(sum).map(([c, s]) => `<tr><td>${CROPS[c] || c}</td><td>${s.chin}</td><td>${s.chua_chin}</td><td>${s.hong}</td><td><b>${sumTotal(s)}</b></td></tr>`).join('')}</table>` },
        { title: 'Ước tính sản lượng quả chín', html: `<table><tr><th>Loại quả</th><th>Quả chín</th><th>KL TB/quả</th><th>Sản lượng</th></tr>${Object.entries(sum).map(([c, s]) => `<tr><td>${CROPS[c] || c}</td><td>${s.chin}</td><td>${w[c] || '–'} g</td><td><b>${kg(s.chin * (w[c] || 0))}</b></td></tr>`).join('')}</table>` },
        { title: 'Thông tin phân tích', html: `<table><tr><td>Lô</td><td>${esc(S.plotById[sel.plotId]?.name || 'Không gắn lô')}</td></tr><tr><td>Model</td><td>${esc(sel.res.model)}</td></tr><tr><td>Ngưỡng tin cậy</td><td>Tự động theo loại quả</td></tr>${sel.exif?.gps ? `<tr><td>GPS</td><td>${sel.exif.gps.lat}, ${sel.exif.gps.lng}</td></tr>` : ''}${sel.sample ? `<tr><td>Ghi chú</td><td>${esc(sel.res.sample.credit)}</td></tr>` : ''}</table>` },
      ], { kpis: [['Tổng số quả', num(T.chin + T.chua_chin + T.hong)], ['Chín', num(T.chin)], ['Chưa chín', num(T.chua_chin)], ['Hỏng', num(T.hong)], ['Sản lượng quả chín', kg(yg)]] });
    } catch (e) { toast(e.message, 'err'); }
  };
  return () => { V.destroy(); queue.forEach((x) => x.url?.startsWith('blob:') && URL.revokeObjectURL(x.url)); };
}
// EXIF "2026:11:10 08:30:12" → ISO
export const exifDate = (s) => { const m = s.match(/(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/); return m ? new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`).toISOString() : new Date().toISOString(); };
