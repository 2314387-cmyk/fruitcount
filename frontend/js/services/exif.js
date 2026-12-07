// Đọc toạ độ GPS và thời điểm chụp trong ảnh JPEG (EXIF) — không cần thư viện ngoài.
export async function readExif(file) {
  if (!/jpe?g$/i.test(file.type.split('/')[1] || '')) return {};
  const buf = await file.slice(0, 256 * 1024).arrayBuffer();
  const v = new DataView(buf);
  if (v.getUint16(0) !== 0xffd8) return {};
  let off = 2;
  while (off < v.byteLength - 4) {
    const marker = v.getUint16(off); const len = v.getUint16(off + 2);
    if (marker === 0xffe1 && v.getUint32(off + 4) === 0x45786966) return parseTiff(v, off + 10);
    off += 2 + len;
  }
  return {};
}
function parseTiff(v, t) {
  const le = v.getUint16(t) === 0x4949;
  const u16 = (o) => v.getUint16(o, le), u32 = (o) => v.getUint32(o, le);
  const ifd = (o) => { const n = u16(o), m = {}; for (let i = 0; i < n; i++) { const e = o + 2 + i * 12; m[u16(e)] = e; } return m; };
  const rat = (o) => u32(t + o) / (u32(t + o + 4) || 1);
  const str = (e) => { const n = u32(e + 4), p = n > 4 ? t + u32(e + 8) : e + 8; let s = ''; for (let i = 0; i < n - 1; i++) s += String.fromCharCode(v.getUint8(p + i)); return s; };
  try {
    const out = {}; const ifd0 = ifd(t + u32(t + 4));
    if (ifd0[0x8769]) { const ex = ifd(t + u32(ifd0[0x8769] + 8)); if (ex[0x9003]) out.takenAt = str(ex[0x9003]); }
    if (ifd0[0x8825]) {
      const g = ifd(t + u32(ifd0[0x8825] + 8));
      const dms = (e) => { const o = u32(e + 8); return rat(o) + rat(o + 8) / 60 + rat(o + 16) / 3600; };
      if (g[2] && g[4]) {
        let lat = dms(g[2]), lng = dms(g[4]);
        if (String.fromCharCode(v.getUint8(g[1] + 8)) === 'S') lat = -lat;
        if (String.fromCharCode(v.getUint8(g[3] + 8)) === 'W') lng = -lng;
        if (isFinite(lat) && isFinite(lng) && (lat || lng)) out.gps = { lat: +lat.toFixed(6), lng: +lng.toFixed(6) };
      }
    }
    return out;
  } catch { return {}; }
}
