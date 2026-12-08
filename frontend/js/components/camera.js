import { toast } from '../core/dom.js';

const MAX_SEC = 60;
const VTYPES = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
const pad = (n) => String(n).padStart(2, '0');
const stamp = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`; };
const clock = (s) => `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;

// Trang không chạy trên https/localhost (vd. mở bằng IP mạng LAN trên điện thoại) thì trình duyệt không cho dùng camera trực tiếp:
// mở ứng dụng camera của máy qua ô chọn tệp có thuộc tính capture.
function nativePick(mode, onFile) {
  const i = document.createElement('input');
  i.type = 'file'; i.accept = mode === 'video' ? 'video/*' : 'image/*'; i.setAttribute('capture', 'environment');
  i.onchange = () => [...i.files].forEach(onFile);
  i.click();
}

export function openCamera(mode, onFile) {
  const video = mode === 'video';
  if (!navigator.mediaDevices?.getUserMedia || (video && !window.MediaRecorder)) return nativePick(mode, onFile);
  const dlg = document.createElement('dialog'); dlg.className = 'cam-dlg';
  dlg.innerHTML = `
    <div class="cam-head"><b>${video ? 'Quay video' : 'Chụp ảnh'}</b><small class="cam-n">Hướng camera vào cây, giữ máy chắc tay.</small><span class="cam-gps">GPS…</span><button type="button" class="btn ghost small" data-x>Xong</button></div>
    <div class="cam-view"><video playsinline muted autoplay></video><span class="cam-rec" hidden><i></i><b>00:00</b></span><p class="cam-msg">Đang mở camera…</p><div class="cam-flash"></div></div>
    <div class="cam-foot"><button type="button" class="btn ghost small cam-flip" style="visibility:hidden">Đổi camera</button>
      <button type="button" class="cam-shoot${video ? ' video' : ''}" aria-label="${video ? 'Bắt đầu quay' : 'Chụp'}" disabled><i></i></button>
      <span class="cam-hint">${video ? `Bấm nút đỏ để quay, bấm lại để dừng · tối đa ${MAX_SEC} giây` : 'Bấm nút hoặc phím cách để chụp, chụp liền nhiều ảnh được'}</span></div>`;
  document.body.append(dlg); dlg.showModal();
  const $c = (q) => dlg.querySelector(q), vid = $c('video'), shoot = $c('.cam-shoot'), flip = $c('.cam-flip');
  let stream = null, cams = [], camIdx = -1, rec = null, tick = null, t0 = 0, n = 0, alive = true, gps = null, watch = null;

  // Vị trí GPS của máy lúc chụp/quay: gắn vào tệp để lần đếm hiện trên trang Bản đồ
  const gpsEl = $c('.cam-gps');
  const gpsText = (t, cls) => { gpsEl.textContent = t; gpsEl.className = `cam-gps ${cls || ''}`; };
  if (navigator.geolocation) {
    gpsText('Đang lấy vị trí GPS…');
    watch = navigator.geolocation.watchPosition(
      (p) => { gps = { lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6), acc: Math.round(p.coords.accuracy) }; gpsText(`Có GPS ±${gps.acc} m`, 'ok'); },
      (e) => { if (!gps) gpsText(e.code === 1 ? 'Chưa cho phép vị trí' : 'Chưa có GPS', 'off'); },
      { enableHighAccuracy: true, maximumAge: 30000, timeout: 20000 });
  } else gpsText('Không có GPS', 'off');
  const tag = (f) => { if (gps) f.gps = { lat: gps.lat, lng: gps.lng, acc: gps.acc }; return f; };

  const stopStream = () => { stream?.getTracks().forEach((t) => t.stop()); stream = null; };
  const msg = (t) => { const m = $c('.cam-msg'); m.hidden = !t; m.textContent = t || ''; };
  const added = (what) => { n++; $c('.cam-n').textContent = `Đã thêm ${n} ${what} vào hàng đợi`; };

  async function start(deviceId) {
    stopStream(); msg('Đang mở camera…'); shoot.disabled = true;
    const pick = deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: 'environment' } };
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { ...pick, width: { ideal: 1920 }, height: { ideal: 1080 } } });
    } catch (e) {
      msg(e.name === 'NotAllowedError' ? 'Trình duyệt đang chặn camera. Bấm biểu tượng camera hoặc ổ khoá trên thanh địa chỉ, chọn Cho phép, rồi mở lại.'
        : e.name === 'NotFoundError' || e.name === 'OverconstrainedError' ? 'Không tìm thấy camera trên máy này.'
          : e.name === 'NotReadableError' ? 'Camera đang được ứng dụng khác dùng (Zoom, Meet, Zalo…). Tắt ứng dụng đó rồi thử lại.'
            : `Không mở được camera: ${e.message}`);
      return;
    }
    if (!alive) return stopStream();
    vid.srcObject = stream; await vid.play().catch(() => {});
    msg(''); shoot.disabled = false; shoot.focus();
    if (!cams.length) cams = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
    const cur = stream.getVideoTracks()[0]?.getSettings().deviceId;
    camIdx = cams.findIndex((d) => d.deviceId === cur);
    flip.style.visibility = cams.length > 1 ? '' : 'hidden';
  }

  async function snap() {
    if (!vid.videoWidth) return;
    const c = document.createElement('canvas'); c.width = vid.videoWidth; c.height = vid.videoHeight;
    c.getContext('2d').drawImage(vid, 0, 0);
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.92));
    if (!blob) return;
    onFile(tag(new File([blob], `chup_${stamp()}_${n + 1}.jpg`, { type: 'image/jpeg', lastModified: Date.now() })));
    const f = $c('.cam-flash'); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
    added('ảnh');
  }

  function recStart() {
    const type = VTYPES.find((t) => MediaRecorder.isTypeSupported(t)) || '';
    let r;
    try { r = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: 6_000_000 }); }
    catch { toast('Trình duyệt này không quay được video. Hãy quay bằng ứng dụng camera rồi chọn tệp.', 'err', 7000); return; }
    const chunks = [];
    r.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    r.onstop = () => {
      clearInterval(tick); rec = null;
      shoot.classList.remove('on'); shoot.setAttribute('aria-label', 'Bắt đầu quay'); flip.disabled = false;
      $c('.cam-rec').hidden = true;
      const mt = (r.mimeType || type || 'video/webm').split(';')[0], sec = (Date.now() - t0) / 1000;
      if (!chunks.length || sec < 1) { toast('Video quá ngắn, hãy quay ít nhất 1 giây.'); return; }
      onFile(tag(new File(chunks, `quay_${stamp()}.${mt.includes('mp4') ? 'mp4' : 'webm'}`, { type: mt, lastModified: Date.now() })));
      added('video');
    };
    r.start(1000); rec = r; t0 = Date.now();
    shoot.classList.add('on'); shoot.setAttribute('aria-label', 'Dừng quay'); flip.disabled = true;
    const rc = $c('.cam-rec'); rc.hidden = false;
    const show = () => { const s = Math.floor((Date.now() - t0) / 1000); rc.lastElementChild.textContent = clock(s); if (s >= MAX_SEC && rec?.state === 'recording') rec.stop(); };
    show(); tick = setInterval(show, 250);
  }

  shoot.onclick = () => (video ? (rec ? rec.stop() : recStart()) : snap());
  flip.onclick = () => { if (cams.length > 1 && !rec) start(cams[(camIdx + 1) % cams.length].deviceId); };
  $c('[data-x]').onclick = () => dlg.close();
  dlg.addEventListener('close', () => {
    alive = false;
    if (watch != null) navigator.geolocation.clearWatch(watch);
    if (rec?.state === 'recording') rec.stop(); // vẫn giữ đoạn đang quay
    setTimeout(() => { stopStream(); clearInterval(tick); dlg.remove(); }, 80);
  });
  start();
}
