"""Viền sát từng củ cho model chỉ ra khung (cà rốt): tách theo màu của chính củ trong khung.

Model cà rốt là model khoanh khung chữ nhật. Để vẽ viền theo đúng hình củ, với mỗi khung:
1. Lấy màu ở giữa khung (giữa khung gần như luôn nằm trên củ) làm màu mẫu.
2. Giữ các điểm có màu gần màu mẫu, sáng và đậm màu đủ (loại đất, nền tối, lá xanh).
3. Khung chồng nhau thì mỗi điểm thuộc về khung mà nó nằm gần tâm nhất (theo kích thước khung).
4. Lấy vùng liền lớn nhất chạm vùng giữa khung, cắt cầu nối mảnh sang củ khác, làm trơn mép rồi đổi thành đa giác.
Không tách được (vùng quá nhỏ) thì trả None và app vẫn vẽ khung như cũ.
"""
import cv2
import numpy as np


def _largest_at_core(m, core):
    n, lab, st, _ = cv2.connectedComponentsWithStats(m)
    if n < 2: return None
    a, b, c, d = core
    ids = [i for i in np.unique(lab[b:d + 1, a:c + 1]) if i > 0] or list(range(1, n))
    i = max(ids, key=lambda t: st[t, 4])
    return (lab == i).astype(np.uint8) * 255


def _main_part(m, core):
    """Vùng của củ chính: cắt các cầu nối mảnh sang củ bên cạnh (cùng màu, chạm nhau) rồi trả lại hình củ."""
    p = _largest_at_core(m, core)
    if p is None: return None
    # viền 1 điểm ảnh bằng 0: nếu vùng phủ kín cả khung, distanceTransform không có điểm nền nào và trả số khổng lồ
    dist = cv2.distanceTransform(cv2.copyMakeBorder(p, 1, 1, 1, 1, cv2.BORDER_CONSTANT, value=0), cv2.DIST_L2, 3)
    r = int(min(max(2, 0.45 * float(dist.max())), min(p.shape) // 2))   # cầu nối mảnh hơn ~nửa bề ngang củ thì bị cắt
    ker = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
    er = cv2.erode(p, ker)
    q = _largest_at_core(er, core)
    if q is None: return p
    body = cv2.bitwise_and(cv2.dilate(q, ker), p)
    # trả lại phần mảnh bị cắt nhầm là đuôi / đầu nhọn của chính củ: phần cụt, nhỏ, không chứa lõi của củ khác
    rest = cv2.bitwise_and(p, cv2.bitwise_not(body))
    n, lab, st, _ = cv2.connectedComponentsWithStats(rest)
    if n > 1:
        near = cv2.dilate(body, np.ones((3, 3), np.uint8)) > 0
        other = (er > 0) & (q == 0)
        lim = 0.35 * cv2.countNonZero(body)
        for i in range(1, n):
            if st[i, 4] > lim: continue
            r = lab == i
            if (r & near).any() and not (r & other).any(): body[r] = 255
    return body


def outlines(img, boxes, max_side=900):
    h, w = img.shape[:2]
    k = min(1.0, max_side / max(h, w))
    sm = cv2.resize(img, None, fx=k, fy=k, interpolation=cv2.INTER_AREA) if k < 1 else img
    H, W = sm.shape[:2]
    hsv = cv2.cvtColor(cv2.GaussianBlur(sm, (3, 3), 0), cv2.COLOR_BGR2HSV)
    hh, ss, vv = (hsv[..., i].astype(np.int16) for i in range(3))
    bx = []
    for b in boxes:
        x1, y1, x2, y2 = (np.asarray(b, float) * k).round().astype(int)
        bx.append((max(0, x1), max(0, y1), min(W, x2), min(H, y2)))
    best = np.full((H, W), np.inf, np.float32); own = np.full((H, W), -1, np.int32)
    for j, (x1, y1, x2, y2) in enumerate(bx):
        if x2 - x1 < 3 or y2 - y1 < 3: continue
        yy, xx = np.mgrid[y1:y2, x1:x2].astype(np.float32)
        d = np.maximum(np.abs(xx - (x1 + x2) / 2) / ((x2 - x1) / 2), np.abs(yy - (y1 + y2) / 2) / ((y2 - y1) / 2))
        reg, o = best[y1:y2, x1:x2], own[y1:y2, x1:x2]; m = d < reg; reg[m] = d[m]; o[m] = j
    out = []
    for j, (x1, y1, x2, y2) in enumerate(bx):
        bw, bh = x2 - x1, y2 - y1
        if bw < 8 or bh < 8: out.append(None); continue
        cx1, cy1, cx2, cy2 = x1 + bw * 3 // 8, y1 + bh * 3 // 8, x2 - bw * 3 // 8, y2 - bh * 3 // 8
        ch, cs, cv = hh[cy1:cy2 + 1, cx1:cx2 + 1], ss[cy1:cy2 + 1, cx1:cx2 + 1], vv[cy1:cy2 + 1, cx1:cx2 + 1]
        warm = ((ch <= 35) | (ch >= 165)) & (cs > 60) & (cv > 60)          # điểm có màu cam / đỏ ở giữa khung
        if warm.sum() < 4: out.append(None); continue
        hm = int(np.median(np.where(ch[warm] >= 165, ch[warm] - 180, ch[warm])))
        sm_, vm = float(np.median(cs[warm])), float(np.median(cv[warm]))
        rh, rs, rv = hh[y1:y2, x1:x2], ss[y1:y2, x1:x2], vv[y1:y2, x1:x2]
        dh = np.abs(((rh - hm + 90) % 180) - 90)
        m = (dh <= 12) & (rs >= max(45, 0.45 * sm_)) & (rv >= max(55, 0.5 * vm)) & (own[y1:y2, x1:x2] == j)
        m = m.astype(np.uint8) * 255
        r = max(3, min(bw, bh) // 25) | 1
        m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
        m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (r, r)))
        part = _main_part(m, (cx1 - x1, cy1 - y1, cx2 - x1, cy2 - y1))
        if part is None or cv2.countNonZero(part) < 0.12 * bw * bh: out.append(None); continue
        # làm trơn mép (viền chấm đi theo mép nên mép răng cưa nhìn rất xấu)
        sg = max(1.5, min(bw, bh) / 30)
        part = (cv2.GaussianBlur(part, (0, 0), sg) > 127).astype(np.uint8)
        cnts, _ = cv2.findContours(part, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
        if not cnts: out.append(None); continue
        c = max(cnts, key=cv2.contourArea)
        c = cv2.approxPolyDP(c, 0.006 * cv2.arcLength(c, True), True).reshape(-1, 2).astype(np.float32)
        if len(c) < 3: out.append(None); continue
        out.append((c + [x1, y1]) / k)
    return out
