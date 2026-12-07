// Bản đồ vườn và các lần đếm có GPS (Leaflet + OpenStreetMap, nạp khi cần).
import { $, esc } from '../core/dom.js';
import { num, dt, pct } from '../core/format.js';
import * as db from '../services/db.js';
import { totals } from '../services/stats.js';

async function leaflet() {
  if (window.L) return window.L;
  document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">');
  await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'; s.onload = ok; s.onerror = no; document.head.append(s); });
  return window.L;
}
export async function mapPage(page, q) {
  const S = await db.snapshot();
  const pts = S.analyses.filter((a) => a.gps), farms = S.farms.filter((f) => f.lat != null && f.lng != null);
  page.innerHTML = `<p class="muted">${num(farms.length)} vườn có toạ độ · ${num(pts.length)} lần đếm có GPS. Màu điểm: tỉ lệ chín, từ xanh (chưa chín) tới cam (chín). Ảnh chụp bằng điện thoại có bật định vị sẽ tự có GPS.</p>
    <div id="map" class="map big"></div>`;
  if (!pts.length && !farms.length) { $('#map').outerHTML = '<div class="empty-cta"><p>Chưa có vị trí nào.</p><p class="muted">Thêm toạ độ cho vườn (Vườn và lô → Chi tiết → Dùng vị trí hiện tại), hoặc phân tích ảnh chụp có bật định vị.</p></div>'; return; }
  let L; try { L = await leaflet(); } catch { $('#map').innerHTML = '<p class="empty-note">Không tải được bản đồ. Kiểm tra kết nối mạng.</p>'; return; }
  const m = L.map('map'); L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m);
  const b = [];
  for (const f of farms) { b.push([f.lat, f.lng]); L.marker([f.lat, f.lng]).addTo(m).bindPopup(`<b>${esc(f.name)}</b><br>${esc(f.address || '')}<br><a href="#/farms/${f.id}">Xem vườn</a>`); }
  const mix = (r) => `hsl(${Math.round(95 - 70 * r)} 65% 42%)`;
  for (const a of pts) {
    const t = totals([a]), r = t.chin + t.chua_chin ? t.chin / (t.chin + t.chua_chin) : 0; b.push([a.gps.lat, a.gps.lng]);
    const c = L.circleMarker([a.gps.lat, a.gps.lng], { radius: 6 + Math.sqrt(a.total), color: mix(r), fillOpacity: 0.55 }).addTo(m)
      .bindPopup(`<img src="${a.thumb}" style="width:160px;border-radius:6px"><br><b>${num(a.total)} quả</b> · ${pct(t.chin, t.chin + t.chua_chin)} chín<br>${dt(a.takenAt || a.createdAt)}<br><a href="#/analysis/${a.id}">Xem chi tiết</a>`);
    if (q.get('focus') === a.id) setTimeout(() => c.openPopup(), 300);
  }
  m.fitBounds(b, { maxZoom: 17, padding: [30, 30] });
  return () => m.remove();
}
