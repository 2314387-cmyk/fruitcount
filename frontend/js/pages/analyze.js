import { $, $$, esc, toast } from '../core/dom.js';
import { num, pct, kg, shortName } from '../core/format.js';
import { media } from '../services/media.js';
import * as api from '../services/api.js';
import * as db from '../services/db.js';
import { CROPS, RIPENESS, ripeName, ripeHeads, unitOf, settings, saveSettings } from '../services/config.js';
import { readExif } from '../services/exif.js';
import { openCamera } from '../components/camera.js';
import { summarize, sumTotal, yieldG } from '../services/stats.js';
import { detectionsCsv, printable } from '../services/report.js';
import { Viewer, fruitLabel } from '../components/viewer.js';
import { glyph } from '../components/glyph.js';
import { fruitArt } from '../components/fruit-art.js';
import { spark } from '../components/charts.js';
import { checkApi } from '../components/shell.js';
import { go } from '../core/router.js';
import { countUp } from '../core/motion.js';
import { boxEditor } from '../components/boxeditor.js';

const STATUS = { ready: 'Chờ bắt đầu', wait: 'Đang chờ', run: 'Đang phân tích', done: 'Xong', saved: 'Đã lưu', err: 'Lỗi' };
const key = (d) => `${d.crop}|${d.ripeness}`;
const Q = { items: [], sel: null, running: false, ui: null, last: { plot: '', crop: 'auto', trees: 1 } };
const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, '0')}`;
const progText = (p) => `Đang đếm video… ${Math.round((p.frac || 0) * 100)}% · đã thấy ${p.count || 0} quả${p.eta != null ? ` · còn khoảng ${mmss(p.eta)}` : ''}`;

function badge() {
  const a = document.querySelector('.side a[data-path="/analyze"]'); if (!a) return;
  const n = Q.items.filter((x) => x.status === 'run' || x.status === 'wait').length;
  n ? a.setAttribute('data-run', n) : a.removeAttribute('data-run');
}
const tick = (it, prog) => { badge(); Q.ui?.update(it, prog); };

async function pump() {
  if (Q.running) return; Q.running = true; let it;
  while ((it = Q.items.find((x) => x.status === 'wait'))) {
    it.status = 'run'; tick(it);
    try {
      it.exif = it.kind === 'image' ? await readExif(it.file).catch(() => ({})) : {};
      if (!it.exif.gps && it.file?.gps) it.exif.gps = { lat: it.file.gps.lat, lng: it.file.gps.lng };
      it.res = it.kind === 'video' ? await api.analyzeVideo(it.file, it.opt, (p) => { it.prog = p; tick(it, true); }) : await api.analyzeImage(it.file, it.opt);
      it.items = it.kind === 'video' ? it.res.tracks : it.res.detections; it.status = 'done'; tick(it);
      if (it.autosave) await persist(it).catch((e) => toast('Không lưu được: ' + e.message, 'err'));
    } catch (e) { it.status = 'err'; it.error = e.message; if (Q.items.length === 1 || !Q.ui) toast(`${shortName(it.name, 28)}: ${e.message}`, 'err', 9000); checkApi(); }
    tick(it);
  }
  Q.running = false; badge();
  if (!Q.ui) { const n = Q.items.filter((x) => x.status === 'saved' || x.status === 'done').length; if (n) toast(`Đã phân tích xong ${n} tệp. Mở trang Phân tích để xem.`, 'ok', 7000); }
}

async function thumbOf(it, maxW = 720) {
  let src, w, h;
  if (it.kind === 'video') {
    const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.playsInline = true; v.src = it.url;
    await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error('Không đọc được video.')); });
    await new Promise((ok) => { v.onseeked = ok; setTimeout(ok, 2000); v.currentTime = Number.isFinite(v.duration) ? Math.min(v.duration / 3, 4) : 0.5; });
    src = v; w = v.videoWidth; h = v.videoHeight;
  } else { const img = new Image(); img.src = it.url; await img.decode(); src = img; w = img.naturalWidth; h = img.naturalHeight; }
  const s = Math.min(1, maxW / w), c = document.createElement('canvas'); c.width = Math.round(w * s); c.height = Math.round(h * s);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  return { url: c.toDataURL('image/jpeg', 0.8), w: c.width, h: c.height, s };
}

async function persist(it) {
  if (it.status === 'saved') return;
  const th = await thumbOf(it), sum = summarize(it.items), r = (v) => Math.round(v * th.s * 10) / 10;
  const rec = await db.analyses.save({
    fileName: it.name, kind: it.kind, plotId: it.plotId || null, farmId: it.farmId || null,
    takenAt: it.exif?.takenAt ? exifDate(it.exif.takenAt) : new Date().toISOString(), gps: it.exif?.gps || null,
    summary: sum, total: it.items.length, ripe: Object.values(sum).reduce((a, s) => a + s.chin, 0), yieldG: yieldG(sum),
    model: it.res.model, conf: 'auto', thumb: th.url, thumbW: th.w, thumbH: th.h, sample: !!it.sample,
    dets: it.kind === 'image' ? it.items.map((d) => ({ x1: r(d.box[0]), y1: r(d.box[1]), x2: r(d.box[2]), y2: r(d.box[3]), crop: d.crop, rip: d.ripeness, conf: d.conf ?? null, stage: d.stage ?? null,
      ...(d.poly?.length ? { poly: d.poly.flatMap(([x, y]) => [r(x), r(y)]) } : {}) })) : [],   // viền lưu phẳng (Firestore không nhận mảng lồng)
    tracks: it.kind === 'video' ? it.items.map((t) => ({ id: t.id, crop: t.crop, rip: t.ripeness, frames: t.frames, vote: t.vote_share })) : [],
    cropMode: it.opt?.crop || 'auto',
    video: it.kind === 'video' ? { tracker: it.res.tracker, frames: it.res.frames_done, rawIds: it.res.raw_ids, fps: it.res.fps } : null,
    note: '', trees: it.trees || 1,
  });
  if (it.kind === 'video') { const { width, height, fps, stride, boxes, tracker } = it.res; await media.put(rec.id, { blob: it.file, name: it.name, res: { width, height, fps, stride, boxes, tracker, tracks: it.items } }); }
  it.status = 'saved'; it.recId = rec.id; tick(it);
  return rec;
}

export async function analyze(page, q) {
  const S = await db.snapshot(); const st = settings();
  const plotSel = q.get('plot') || Q.last.plot;
  const plotOpts = S.plots.map((p) => `<option value="${p.id}" ${plotSel === p.id ? 'selected' : ''}>${esc(S.farmById[p.farmId]?.name || '')} › ${esc(p.name)} (${CROPS[p.crop] || ''})</option>`).join('');
  page.innerHTML = `
  <div class="an">
    <aside class="an-side">
      <label class="drop" id="drop" tabindex="0">
        <input type="file" id="file" accept="image/*,video/*" multiple hidden>
        <svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 31V13m0 0-7 7m7-7 7 7M10 33v4a3 3 0 0 0 3 3h22a3 3 0 0 0 3-3v-4"/></svg>
        <strong>Chọn ảnh hoặc video</strong><span>Kéo thả nhiều tệp vào đây</span>
      </label>
      <div class="cap-row">
        <button type="button" class="btn ghost" id="camPhoto"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3.2l1.6-2.5h6.4L16.8 8H20v11H4z"/><circle cx="12" cy="13.2" r="3.4"/></svg>Chụp ảnh</button>
        <button type="button" class="btn ghost" id="camVideo"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6.5" width="12.5" height="11" rx="2"/><path d="m15.5 10.5 5.5-3v9l-5.5-3z"/></svg>Quay video</button>
      </div>
      <button class="linkish" id="sample">Thử với ảnh mẫu 130 quả hồng</button>
      <div class="field"><label for="plot">Gắn kết quả vào lô</label>
        <select id="plot"><option value="">Không gắn lô</option>${plotOpts}</select>
        ${S.plots.length ? '' : '<small><a href="#/farms">Tạo vườn và lô</a></small>'}</div>
      <div class="field"><label for="cropSel">Loại quả trong ảnh</label>
        <select id="cropSel"><option value="auto">Tự động nhận diện (cả 4 loại)</option>${Object.entries(CROPS).map(([k, v]) => `<option value="${k}" ${Q.last.crop === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
      <div class="field"><label for="trees">Số cây trong mỗi ảnh / video</label><input type="number" id="trees" min="1" value="${Q.last.trees || 1}"></div>
      <label class="check"><input type="checkbox" id="autosave" ${st.autosave !== false ? 'checked' : ''}> Tự lưu vào lịch sử sau khi phân tích</label>
      <details class="adv" ${q.get('adv') ? 'open' : ''}><summary>Tuỳ chỉnh nâng cao</summary>
        <label class="check"><input type="checkbox" id="tiled" ${st.slowTiled ? 'checked' : ''}> Chia ô cho ảnh đông quả (chậm hơn nhiều)</label>
        <div class="field"><label for="tracker">Theo dõi trong video</label><select id="tracker"><option value="bytetrack" ${st.tracker !== 'botsort' ? 'selected' : ''}>ByteTrack – nhanh (khuyên dùng)</option><option value="botsort" ${st.tracker === 'botsort' ? 'selected' : ''}>BoT-SORT – cho video rung lắc mạnh</option></select></div>
        <div class="field"><label>Chỉ đếm quả xuất hiện từ <output id="hitsO">${st.minHits}</output> khung</label><input type="range" id="minHits" min="1" max="15" value="${st.minHits}"></div>
        <div class="field"><label for="line">Cách đếm trong video</label><select id="line"><option value="">Mỗi quả (ID) đếm một lần</option><option value="y:0.5">Chỉ đếm khi qua vạch ngang</option><option value="x:0.5">Chỉ đếm khi qua vạch dọc</option></select></div>
      </details>
      <button class="btn primary start-btn" id="start" disabled><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg><span>Bắt đầu phân tích</span></button>
      <section class="queue" id="queueBox" hidden><h3>Hàng đợi <span id="qCount"></span></h3><ol id="queue"></ol>
        <div class="q-actions"><button class="btn ghost small" id="saveAll">Lưu tất cả</button><button class="btn ghost small" id="clearQ">Xoá hàng đợi</button></div></section>
    </aside>
    <section class="an-main">
      <div class="an-empty" id="empty"><div class="trio" aria-hidden="true">${fruitArt.hong('chin')}${fruitArt.cacao('chin')}${fruitArt.dau('chin')}</div>
        <h2>Đưa ảnh vào để bắt đầu đếm</h2></div>
      <div id="res" hidden>
        <div class="res-head">
          <div class="res-title"><p class="muted small" id="fname"></p><p class="big-count"><span id="total">0</span> <span id="unit">quả</span></p></div>
          <div class="toolbar">
            <div class="seg" role="group" aria-label="Kiểu hiển thị"><button data-shape="num" aria-pressed="true">Đánh số</button><button data-shape="box" aria-pressed="false">Khung</button><button data-shape="poly" aria-pressed="false">Đường viền</button><button data-shape="none" aria-pressed="false">Ẩn</button></div>
            <button class="btn ghost small" id="png">Tải ảnh</button><button class="btn ghost small" id="csv">Tải CSV</button><button class="btn ghost small" id="fix">Sửa kết quả</button><button class="btn ghost small" id="rep">Xuất báo cáo</button>
            <button class="btn primary small" id="save">Lưu vào lịch sử</button>
          </div>
        </div>
        <div id="viewer"></div>
        <p class="credit" id="credit" hidden></p>
        <div class="chips" id="chips"></div>
        <div class="ledger">
          <section><h3>Sổ kiểm đếm</h3><div class="tally" id="tally"></div></section>
          <section><h3>Tổng hợp</h3><table class="tbl" id="sum"></table>
            <h3>Ước tính sản lượng</h3><div id="yield"></div>
            <div id="vstats" hidden><h3>Theo thời gian</h3><div id="spark"></div><p class="muted small" id="vnote"></p></div></section>
        </div>
      </div>
    </section>
  </div>`;

  const V = new Viewer($('#viewer'), { onHover: (id) => { $$('#tally svg.on').forEach((s) => s.classList.remove('on')); if (id != null) $(`#tally [data-id="${id}"]`)?.classList.add('on'); } });
  const opt = () => ({ crop: $('#cropSel').value, conf: 'auto', tiled: $('#tiled').checked, tracker: $('#tracker').value, minHits: +$('#minHits').value, line: $('#line').value, stride: 1 });
  $('#minHits').addEventListener('input', () => ($('#hitsO').textContent = $('#minHits').value));
  page.querySelector('.adv').addEventListener('change', () => saveSettings({ slowTiled: $('#tiled').checked, tracker: $('#tracker').value, minHits: +$('#minHits').value }));
  $('#autosave').onchange = () => saveSettings({ autosave: $('#autosave').checked });

  const drop = $('#drop');
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); add([...e.dataTransfer.files]); });
  drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#file').click(); } });
  $('#file').onchange = () => { add([...$('#file').files]); $('#file').value = ''; };
  $('#camPhoto').onclick = () => openCamera('photo', (f) => add([f]));
  $('#camVideo').onclick = () => openCamera('video', (f) => add([f]));

  function add(files) {
    const ok = files.filter((f) => /^(image|video)\//.test(f.type));
    if (ok.length < files.length) toast(`Bỏ qua ${files.length - ok.length} tệp không phải ảnh hay video.`);
    const fresh = ok.map((f) => ({ id: crypto.randomUUID(), file: f, name: f.name, kind: f.type.startsWith('video') ? 'video' : 'image', status: 'ready', url: URL.createObjectURL(f) }));
    Q.items.push(...fresh);
    if (fresh.length && (!Q.sel || Q.sel.status !== 'run')) show(fresh[0]);
    renderQueue(); updateStart();
    if (fresh.length) $('#start').classList.add('pulse');
  }
  function startAll() {
    const ready = Q.items.filter((x) => x.status === 'ready'); if (!ready.length) return;
    const o = opt(), plot = $('#plot').value || null, trees = Math.max(1, +$('#trees').value || 1), auto = $('#autosave').checked;
    for (const it of ready) Object.assign(it, { opt: o, plotId: plot, farmId: S.plotById[plot]?.farmId || null, trees, autosave: auto, status: 'wait' });
    Q.last = { plot: plot || '', crop: o.crop, trees };
    $('#start').classList.remove('pulse'); renderQueue(); updateStart(); if (Q.sel) show(Q.sel); badge(); pump();
  }
  $('#start').onclick = startAll;
  function updateStart() {
    const n = Q.items.filter((x) => x.status === 'ready').length, busy = Q.items.some((x) => x.status === 'run' || x.status === 'wait');
    $('#start').disabled = !n;
    $('#start span').textContent = n ? `Bắt đầu phân tích${n > 1 ? ` ${n} tệp` : ''}` : busy ? 'Đang phân tích…' : 'Bắt đầu phân tích';
    $('#start').classList.toggle('working', !n && busy);
  }
  const VID = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="13" height="14" rx="2"/><path d="m16 10 5-3v10l-5-3z"/></svg>';
  function renderQueue() {
    $('#queueBox').hidden = !Q.items.length;
    $('#qCount').textContent = `(${Q.items.filter((x) => x.status === 'done' || x.status === 'saved').length}/${Q.items.length})`;
    $('#queue').innerHTML = Q.items.map((x) => {
      const pc = x.status === 'run' && x.prog ? Math.round((x.prog.frac || 0) * 100) : null;
      const st = x.status === 'err' ? 'Lỗi' : x.items ? `${x.items.length} quả · ${STATUS[x.status]}` : pc != null ? `${pc}% · ${x.prog.count || 0} quả` : STATUS[x.status];
      return `<li class="qi st-${x.status}${x === Q.sel ? ' sel' : ''}"><button class="qi-main" data-q="${x.id}" title="${esc(x.name)}">
        <span class="qi-th">${x.kind === 'image' ? `<img src="${x.url}" alt="" loading="lazy">` : VID}</span>
        <span class="qi-tx"><span class="q-name">${esc(shortName(x.name, 28))}</span><span class="q-st"><i></i>${esc(st)}</span>
        ${x.status === 'run' ? `<span class="qi-bar${pc == null ? ' ind' : ''}"><i style="${pc != null ? `width:${pc}%` : ''}"></i></span>` : ''}</span></button>
        ${x.status !== 'run' ? `<button class="qi-x" data-del="${x.id}" aria-label="Bỏ ${esc(x.name)} khỏi hàng đợi" title="Bỏ khỏi hàng đợi">×</button>` : ''}</li>`;
    }).join('');
  }
  $('#queue').addEventListener('click', (e) => {
    const del = e.target.closest('[data-del]');
    if (del) { const i = Q.items.findIndex((x) => x.id === del.dataset.del); if (i < 0) return; const [x] = Q.items.splice(i, 1); if (x.url?.startsWith('blob:')) URL.revokeObjectURL(x.url); if (Q.sel === x) { Q.sel = null; Q.items[0] ? show(Q.items[0]) : empty(); } renderQueue(); updateStart(); badge(); return; }
    const b = e.target.closest('[data-q]'); if (b) show(Q.items.find((x) => x.id === b.dataset.q));
  });
  const empty = () => { $('#res').hidden = true; $('#empty').hidden = false; };
  $('#clearQ').onclick = () => { const keep = Q.items.filter((x) => x.status === 'run'); Q.items.filter((x) => x.status !== 'run').forEach((x) => x.url?.startsWith('blob:') && URL.revokeObjectURL(x.url)); Q.items = keep; Q.sel = keep[0] || null; Q.sel ? show(Q.sel) : empty(); renderQueue(); updateStart(); badge(); };
  $('#saveAll').onclick = async () => { let n = 0; for (const it of Q.items) if (it.status === 'done') { await persist(it); n++; } toast(n ? `Đã lưu ${n} kết quả.` : 'Không còn kết quả nào chưa lưu.', 'ok'); };

  $('#sample').onclick = async () => {
    const res = await fetch('sample/hong_mau.json', { cache: 'no-cache' }).then((r) => r.json());
    const it = { trees: Math.max(1, +$('#trees').value || 1), id: 'sample-' + Date.now(), name: 'hong_mau.jpg', kind: 'image', status: 'done', url: 'sample/hong_mau.jpg', res, items: res.detections, exif: {}, sample: true, plotId: $('#plot').value || null, farmId: S.plotById[$('#plot').value]?.farmId || null };
    Q.items.push(it); show(it); renderQueue();
  };

  function show(it) {
    if (!it) return; Q.sel = it; renderQueue();
    $('#empty').hidden = true; $('#res').hidden = false;
    if (V.src !== it.url) { V.load(it.url, it.kind); V.src = it.url; }
    V.hidden = new Set(); V.set(it.res || null, it.items || []);
    if (it.status === 'ready') V.busy(true, 'Chưa phân tích · bấm “Bắt đầu phân tích”', false);
    else V.busy(it.status === 'run' || it.status === 'wait', it.status === 'wait' ? 'Đang chờ đến lượt…' : it.kind === 'video' ? (it.prog ? progText(it.prog) : api.usingDevice() ? 'Đang đếm video trên điện thoại…' : 'Đang gửi video lên máy chủ…') : api.usingDevice() ? 'Đang đếm trên điện thoại…' : 'Đang tìm và phân loại quả…');
    $('#fname').textContent = it.sample ? it.res.sample.title : shortName(it.name, 60); $('#fname').title = it.name;
    $('#credit').hidden = !it.sample; if (it.sample) $('#credit').textContent = it.res.sample.credit;
    $('#save').textContent = it.status === 'saved' ? 'Đã lưu' : 'Lưu vào lịch sử'; $('#save').disabled = it.status !== 'done';
    if (it.status === 'err') { $('#total').textContent = '–'; $('#unit').textContent = ''; $('#chips').innerHTML = ''; $('#tally').innerHTML = `<p class="form-error">${esc(it.error)}</p>`; $('#sum').innerHTML = ''; $('#yield').innerHTML = ''; $('#vstats').hidden = true; return; }
    render();
  }
  function render() {
    const it = Q.sel, items = it.items || [], shown = items.filter((d) => V.visible(d));
    $('#total').textContent = it.res ? num(shown.length) : '–';
    if (it.res && it._counted !== it.status) { it._counted = it.status; countUp([$('#total')], 700); }
    $('#unit').textContent = it.kind === 'video' ? 'quả, mỗi quả đếm một lần' : 'quả';
    const groups = [...new Set(items.map(key))].sort();
    $('#chips').innerHTML = groups.map((g) => { const [c, r] = g.split('|'); return `<button class="chip" data-k="${g}" aria-pressed="${!V.hidden.has(g)}">${glyph(c, r)}${CROPS[c] || c} ${ripeName(c, r).toLowerCase()} <b>${items.filter((d) => key(d) === g).length}</b></button>`; }).join('');
    let prev = null;
    $('#tally').innerHTML = [...shown].sort((a, b) => key(a).localeCompare(key(b)) || V.num(a.id) - V.num(b.id)).map((d) => { const gap = prev && prev !== key(d) ? '<span class="gap"></span>' : ''; prev = key(d); return gap + glyph(d.crop, d.ripeness, `Quả số ${V.num(d.id)}, ${fruitLabel(d)}`, `data-id="${d.id}" tabindex="0"`).replace('<svg ', `<svg data-n="${V.num(d.id)}" `); }).join('') || `<p class="muted">${it.res ? 'Chưa có quả nào.' : '–'}</p>`;
    const sum = summarize(shown);
    const hd = ripeHeads(Object.keys(sum));
    $('#sum').innerHTML = `<thead><tr><th>Loại quả</th><th>${hd[0]}</th><th>${hd[1]}</th><th>${hd[2]}</th><th>Tổng</th></tr></thead><tbody>${Object.entries(sum).map(([c, s]) => `<tr><td>${CROPS[c] || c}</td><td>${s.chin}</td><td>${s.chua_chin}</td><td>${s.hong}</td><td><b>${sumTotal(s)}</b></td></tr>`).join('') || '<tr><td colspan="5" class="muted">Chưa có quả</td></tr>'}</tbody>`;
    const w = settings().weights;
    $('#yield').innerHTML = Object.entries(sum).filter(([c]) => w[c]).map(([c, s]) => `<label class="yrow">${CROPS[c]}: ${s.chin} ${unitOf(c)} ${ripeName(c, 'chin').toLowerCase()} × <input type="number" min="1" value="${w[c]}" data-crop="${c}" aria-label="Khối lượng trung bình một quả ${CROPS[c]} (gam)"> g <b>${kg(s.chin * w[c])}</b></label>`).join('') || '<p class="muted small">Chưa có quả chín.</p>';
    $('#vstats').hidden = it.kind !== 'video' || !it.res;
    if (it.kind === 'video' && it.res) {
      const r = it.res; $('#spark').innerHTML = spark(r.timeline || []);
      $('#vnote').textContent = `${r.tracker === 'botsort' ? 'BoT-SORT' : 'ByteTrack'} · ${r.raw_ids} ID → ${r.tracks.length} quả · ${num(r.frames_done)} khung trong ${num(r.ms / 1000, 1)} giây`;
    }
    V.draw();
  }
  Q.ui = { update(it, prog) { renderQueue(); updateStart(); if (Q.sel === it) { if (prog) V.busy(true, progText(it.prog)); else show(it); } } };
  $('#chips').addEventListener('click', (e) => { const b = e.target.closest('.chip'); if (!b) return; V.hidden.has(b.dataset.k) ? V.hidden.delete(b.dataset.k) : V.hidden.add(b.dataset.k); render(); });
  $('#tally').addEventListener('mouseover', (e) => { const s = e.target.closest('[data-id]'); if (s) { V.hover = +s.dataset.id; V.draw(); } });
  $('#tally').addEventListener('focusin', (e) => { const s = e.target.closest('[data-id]'); if (s) { V.hover = +s.dataset.id; V.draw(); } });
  $('#tally').addEventListener('mouseleave', () => { V.hover = null; V.draw(); });
  $('#tally').addEventListener('click', (e) => { const s = e.target.closest('[data-id]'); if (!s || Q.sel?.kind !== 'video') return; const t = Q.sel.items.find((x) => x.id === +s.dataset.id); if (t) V.seekTo(t.best_frame); });
  $('#yield').addEventListener('change', (e) => { const i = e.target.closest('[data-crop]'); if (!i) return; saveSettings({ weights: { ...settings().weights, [i.dataset.crop]: Math.max(1, +i.value || 1) } }); render(); });
  $$('.seg button', page).forEach((b) => (b.onclick = () => { V.shape = b.dataset.shape; $$('.seg button', page).forEach((x) => x.setAttribute('aria-pressed', x === b)); V.draw(); }));
  const syncCrop = () => { const p = S.plotById[$('#plot').value]; if (p?.crop) $('#cropSel').value = p.crop; };
  if (q.get('plot')) syncCrop();
  $('#plot').onchange = () => { syncCrop(); const it = Q.sel; if (it && (it.status === 'done') && !it.recId) { it.plotId = $('#plot').value || null; it.farmId = S.plotById[it.plotId]?.farmId || null; } };

  $('#fix').onclick = async () => {
    const it = Q.sel; if (!it?.res || it.kind !== 'image') return toast('Chỉ sửa được kết quả của ảnh.');
    try { if (it.status !== 'saved') await persist(it); } catch (e) { return toast('Không lưu được: ' + e.message, 'err'); }
    const a = await db.analyses.get(it.recId); if (!a) return;
    const dlg = document.createElement('dialog'); dlg.className = 'ed-dlg';
    dlg.innerHTML = `<div class="ed-head"><div class="ed-t"><b>Sửa kết quả</b><small title="${esc(it.name)}">${esc(shortName(it.name, 48))}</small></div>
      <div class="rv-cnt"><div><span>AI đếm</span><b>${num(a.total)}</b></div><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-5-5 5 5-5 5"/></svg><div class="now"><span>Sau khi sửa</span><b class="ed-now">${num(a.total)}</b></div></div>
      <button type="button" class="btn ghost small" data-x>Huỷ</button><button type="button" class="btn primary small" data-s>Lưu</button></div>
      <div class="ed-body"></div>
      <p class="ed-keys"><kbd>Bấm khung</kbd> chọn · <kbd>×</kbd> hoặc <kbd>Del</kbd> hoặc <kbd>chuột phải</kbd> xoá quả đếm dư · <kbd>Kéo vòng quanh quả</kbd> vẽ viền quả bị sót (<kbd>K</kbd> để vẽ khung chữ nhật) · kéo chấm trắng để chỉnh · <kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> mức · <kbd>Ctrl Z</kbd> hoàn tác · <kbd>Space</kbd>+kéo dời ảnh khi phóng to</p>`;
    document.body.append(dlg); dlg.showModal();
    const ed = boxEditor(dlg.querySelector('.ed-body'), a, { onChange: (sum, n) => { const b = dlg.querySelector('.ed-now'); b.textContent = num(n); b.parentElement.classList.toggle('diff', n !== a.total); } });
    dlg.querySelector('[data-x]').onclick = () => dlg.close();
    dlg.querySelector('[data-s]').onclick = async (ev) => {
      ev.target.disabled = true;
      try {
        const { rec, learned } = await ed.save(); const k = (it.res.width || a.thumbW) / a.thumbW;
        it.items = rec.dets.map((x, i) => ({ id: i + 1, box: [x.x1 * k, x.y1 * k, x.x2 * k, x.y2 * k], crop: x.crop, ripeness: x.rip, conf: x.conf, stage: x.stage, manual: !!x.manual, w: (x.x2 - x.x1) * k, h: (x.y2 - x.y1) * k,
          ...(x.poly?.length ? { poly: Array.from({ length: x.poly.length >> 1 }, (_, j) => [x.poly[2 * j] * k, x.poly[2 * j + 1] * k]) } : {}) }));
        it.res = { ...it.res, detections: it.items }; it._counted = null; show(it);
        toast(learned ? `Đã lưu ${num(rec.total)} quả · AI đã nhận ảnh này để học (${learned.count} ảnh).` : `Đã lưu ${num(rec.total)} quả.`, 'ok', 6000); dlg.close();
      } catch (e) { ev.target.disabled = false; toast('Không lưu được: ' + e.message, 'err'); }
    };
    dlg.addEventListener('close', () => { ed.destroy(); dlg.remove(); });
  };
  $('#save').onclick = async () => { try { const rec = await persist(Q.sel); toast('Đã lưu vào lịch sử.', 'ok'); if (Q.items.length === 1) go(`/analysis/${rec.id}`); } catch (e) { toast('Không lưu được: ' + e.message, 'err'); } };
  $('#csv').onclick = () => Q.sel?.items && detectionsCsv(Q.sel.name, Q.sel.items.filter((d) => V.visible(d)), Q.sel.kind === 'video', V.order);
  $('#png').onclick = () => { if (!Q.sel?.res) return; const a = document.createElement('a'); a.href = V.snapshot(2400).url; a.download = Q.sel.name.replace(/\.[^.]+$/, '') + '_danh_so.jpg'; a.click(); };
  $('#rep').onclick = () => {
    const sel = Q.sel; if (!sel?.res) return;
    const sum = summarize(sel.items.filter((d) => V.visible(d))); const w = settings().weights;
    const T = Object.values(sum).reduce((t, s) => ({ chin: t.chin + s.chin, chua_chin: t.chua_chin + s.chua_chin, hong: t.hong + s.hong }), { chin: 0, chua_chin: 0, hong: 0 });
    const yg = Object.entries(sum).reduce((g, [c, s]) => g + s.chin * (w[c] || 0), 0);
    const plot = S.plotById[sel.plotId];
    printable('Báo cáo đếm quả', `${esc(shortName(sel.name, 48))} · ${esc(plot?.name || 'Không gắn lô')}`, [
      { title: sel.kind === 'video' ? 'Khung hình từ video' : 'Ảnh đã đánh số từng quả', html: `<figure><img src="${V.snapshot(1600).url}" alt=""><figcaption>Màu số: cam là chín, xanh lá là chưa chín, tím mận là hỏng.</figcaption></figure>` },
      { title: 'Số lượng theo độ chín', html: `<table><tr><th>Loại quả</th><th>Chín</th><th>Chưa chín</th><th>Hỏng</th><th>Tổng</th></tr>${Object.entries(sum).map(([c, s]) => `<tr><td>${CROPS[c] || c}</td><td>${s.chin}</td><td>${s.chua_chin}</td><td>${s.hong}</td><td><b>${sumTotal(s)}</b></td></tr>`).join('')}</table>` },
      { title: 'Ước tính sản lượng quả chín', html: `<table><tr><th>Loại quả</th><th>Quả chín</th><th>KL TB/quả</th><th>Sản lượng</th></tr>${Object.entries(sum).map(([c, s]) => `<tr><td>${CROPS[c] || c}</td><td>${s.chin}</td><td>${w[c] || '–'} g</td><td><b>${kg(s.chin * (w[c] || 0))}</b></td></tr>`).join('')}</table>` },
      { title: 'Thông tin phân tích', html: `<table><tr><td>Tệp</td><td>${esc(shortName(sel.name, 60))}</td></tr><tr><td>Lô</td><td>${esc(plot ? `${S.farmById[plot.farmId]?.name || ''} › ${plot.name}` : 'Không gắn lô')}</td></tr><tr><td>Model</td><td>${esc(sel.res.model)}</td></tr><tr><td>Ngưỡng tin cậy</td><td>Theo từng loại quả</td></tr>${sel.exif?.gps ? `<tr><td>GPS</td><td>${sel.exif.gps.lat}, ${sel.exif.gps.lng}</td></tr>` : ''}${sel.sample ? `<tr><td>Nguồn ảnh</td><td>${esc(sel.res.sample.credit)}</td></tr>` : ''}</table>` },
    ], { kpis: [['Tổng số quả', num(T.chin + T.chua_chin + T.hong)], ['Chín', num(T.chin)], ['Chưa chín', num(T.chua_chin)], ['Hỏng', num(T.hong)], ['Sản lượng chín', kg(yg)]], dist: T });
  };

  renderQueue(); updateStart();
  if (Q.sel && Q.items.includes(Q.sel)) show(Q.sel);
  // Ảnh / video được "Chia sẻ" sang app FruitCount (Android) hoặc gửi từ màn hình Đếm nhanh của app
  const takeShared = () => { const f = window.__fcShared; if (f?.length) { window.__fcShared = null; add(f); } };
  addEventListener('fc:shared', takeShared); takeShared();
  return () => { removeEventListener('fc:shared', takeShared); Q.ui = null; V.destroy(); };
}
export const exifDate = (s) => { const m = s.match(/(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/); return m ? new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`).toISOString() : new Date().toISOString(); };
