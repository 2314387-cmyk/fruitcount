"""Tạo dữ liệu cà rốt tổng hợp: cắt từng củ trong Carrot_Defects v4 rồi dán nhiều củ vào một ảnh
(xoay đủ góc, xếp bó sát nhau, che lấp một phần, nhiều kiểu nền) + ảnh quả khác không có cà rốt.
Chạy: python3 tao_du_lieu_ghep.py <thư mục raw Roboflow> <thư mục ảnh âm> <thư mục ra> <init.pt>"""
import cv2, numpy as np, glob, os, sys, json, random, shutil, math

SRC, NEG, DST, INIT = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
GRADE = {0: 1, 1: 2, 2: 1, 3: 0, 4: 2}            # Bends, Cracks, Green head, Healthy, Soft rot → 0 đạt, 1 chưa đạt, 2 hỏng
N_SYN = {'train': 1500, 'valid': 200, 'test': 200}
S = 640
rng = random.Random(7); np.random.seed(7)


def rs(a, dsize, fx=0, fy=0, interp=cv2.INTER_AREA):
    """cv2.resize cho ảnh nhiều hơn 4 kênh."""
    parts = [cv2.resize(np.ascontiguousarray(a[..., i:i + 4]), dsize, fx=fx, fy=fy, interpolation=interp) for i in range(0, a.shape[2], 4)]
    return np.dstack([p if p.ndim == 3 else p[..., None] for p in parts])


def carrot_mask(img, polys):
    h, w = img.shape[:2]
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    m = cv2.inRange(hsv, (3, 110, 90), (28, 255, 255))
    dm = np.zeros((h, w), np.uint8)
    for _, pts in polys: cv2.fillPoly(dm, [pts], 255)
    m = cv2.bitwise_or(m, dm)
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((21, 21), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(m)
    keep = [i for i in range(1, n) if st[i, 4] > 0.01 * w * h and (dm[lab == i] > 0).any()]
    if not keep and n > 1: keep = [1 + int(np.argmax(st[1:, 4]))]
    if not keep: return None
    out = np.isin(lab, keep).astype(np.uint8) * 255
    cnts, _ = cv2.findContours(out, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    out = np.zeros_like(out); cv2.drawContours(out, cnts, -1, 255, -1)      # lấp lỗ (vết thối tối màu)
    return out


def add_leaves(c):
    """Vẽ cuống lá xanh ở đầu to của củ (chỉ kênh alpha, không thuộc mặt nạ củ)."""
    h, w = c.shape[:2]; a = c[..., 3].astype(np.float32)
    right = a[:, int(w * 0.8):].sum() > a[:, :int(w * 0.2)].sum()          # đầu to = đầu cuống
    if not right: c = c[:, ::-1]
    L = int(w * rng.uniform(0.3, 0.8)); out = np.zeros((h + 2 * (L // 2), w + L, 4), np.uint8); oy = L // 2
    cm = np.zeros(out.shape[:2], np.uint8)
    ys = np.where(c[:, int(w * 0.95):, 3].max(1) > 128)[0]
    cy0, cy1 = (oy + ys.min(), oy + ys.max()) if len(ys) else (oy + h // 3, oy + 2 * h // 3)
    for _ in range(rng.randint(3, 9)):
        x0, y0 = w - 3, rng.randint(cy0, max(cy0 + 1, cy1)); ang = math.radians(rng.uniform(-35, 35)); ln = L * rng.uniform(0.5, 1.0)
        col = tuple(int(v) for v in cv2.cvtColor(np.uint8([[[rng.randint(35, 55), rng.randint(120, 230), rng.randint(110, 220)]]]), cv2.COLOR_HSV2BGR)[0, 0])
        pts = [(x0, y0)]
        for k in range(1, 6):
            pts.append((int(x0 + ln * k / 5 * math.cos(ang)), int(y0 + ln * k / 5 * math.sin(ang) + rng.uniform(-3, 3))))
        th = max(2, int(h * rng.uniform(0.04, 0.09)))
        for (p, q) in zip(pts, pts[1:]):
            cv2.line(out, p, q, col + (255,), th)
            if rng.random() < 0.6:   # lá
                ax = (max(3, int(th * 2.5)), max(2, th)); cv2.ellipse(out, q, ax, rng.uniform(0, 180), 0, 360, (int(col[0] * 0.8), int(col[1] * 0.8), int(col[2] * 0.8), 255), -1)
    k = c[..., 3] > 20; out[oy:oy + h, :w][k] = c[..., :4][k]                 # củ nằm trên cuống
    cm[oy:oy + h, :w] = c[..., 4]; out = np.dstack([out, cm])
    return out if right else np.ascontiguousarray(out[:, ::-1])


def transform(rgba, length, angle, flip):
    if flip: rgba = rgba[:, ::-1]
    h, w = rgba.shape[:2]; k = length / max(h, w)
    rgba = rs(rgba, (max(2, int(w * k)), max(2, int(h * k))))
    h, w = rgba.shape[:2]; M = cv2.getRotationMatrix2D((w / 2, h / 2), angle, 1.0)
    c, s = abs(M[0, 0]), abs(M[0, 1]); nw, nh = int(h * s + w * c) + 2, int(h * c + w * s) + 2
    M[0, 2] += nw / 2 - w / 2; M[1, 2] += nh / 2 - h / 2
    parts = [cv2.warpAffine(np.ascontiguousarray(rgba[..., i:i + 4]), M, (nw, nh), flags=cv2.INTER_LINEAR, borderValue=0) for i in range(0, rgba.shape[2], 4)]
    return np.dstack([p if p.ndim == 3 else p[..., None] for p in parts])


def cutouts(split):
    res, bgs = [], []
    for p in sorted(glob.glob(f'{SRC}/{split}/images/*')):
        stem = os.path.splitext(os.path.basename(p))[0]
        L = [l.split() for l in open(f'{SRC}/{split}/labels/{stem}.txt') if l.strip()]
        if not L: continue
        img = cv2.imread(p); h, w = img.shape[:2]
        polys = [(int(q[0]), (np.array(list(map(float, q[1:]))).reshape(-1, 2) * [w, h]).astype(np.int32)) for q in L]
        g = max(GRADE[c] for c, _ in polys)
        m = carrot_mask(img, polys)
        if m is None: continue
        ys, xs = np.where(m > 0); x1, y1, x2, y2 = xs.min(), ys.min(), xs.max() + 1, ys.max() + 1
        fill = (m[y1:y2, x1:x2] > 0).mean()
        if (x2 - x1) * (y2 - y1) < 0.01 * w * h or fill < 0.2: continue
        a = cv2.GaussianBlur(cv2.erode(m, np.ones((3, 3), np.uint8)), (5, 5), 0)
        rgba = np.dstack([img, a, a])[y1:y2, x1:x2]
        (_, _), (rw, rh), ra = cv2.minAreaRect(np.column_stack([xs, ys]).astype(np.float32))
        rot = ra if rw >= rh else ra + 90            # xoay cho trục dài nằm ngang
        rgba = transform(rgba, max(rgba.shape[:2]), rot, False)
        ys2, xs2 = np.where(rgba[..., 3] > 20); rgba = rgba[ys2.min():ys2.max() + 1, xs2.min():xs2.max() + 1]
        if rgba.shape[0] > rgba.shape[1]: rgba = np.ascontiguousarray(np.rot90(rgba))
        k = min(1.0, 560 / max(rgba.shape[:2])); rgba = rs(rgba, None, fx=k, fy=k)
        res.append((rgba, g))
        if len(bgs) < 400:   # nền kim loại: lấy dải trên hoặc dưới củ
            top, bot = img[:max(0, y1 - 30)], img[min(h, y2 + 30):]
            band = top if top.shape[0] >= bot.shape[0] else bot
            if band.shape[0] >= 120: bgs.append(band)
    return res, bgs


def procedural(hw):
    h, w = hw; t = rng.random()
    if t < 0.4:      # màu trơn + nhiễu
        c = np.array(rng.choice([(8, 8, 8), (20, 20, 20), (245, 245, 245), (230, 230, 230), (128, 128, 128), (200, 220, 235), (60, 90, 130), (40, 60, 40), (180, 180, 170)]), np.float32)
        img = np.ones((h, w, 3), np.float32) * c + np.random.randn(h, w, 1).astype(np.float32) * rng.uniform(2, 10)
    elif t < 0.6:    # vân gỗ
        base = np.array(rng.choice([(60, 100, 150), (40, 70, 110), (90, 140, 190), (30, 50, 80)]), np.float32)
        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32); ang = rng.uniform(0, math.pi)
        u = xx * math.cos(ang) + yy * math.sin(ang)
        v = np.sin(u / rng.uniform(4, 12) + np.sin((xx * math.sin(ang) - yy * math.cos(ang)) / rng.uniform(40, 120)) * 3)
        img = base[None, None] * (0.88 + 0.08 * v[..., None]) + np.random.randn(h, w, 1).astype(np.float32) * 6
    elif t < 0.8:    # chuyển màu
        a = np.array([rng.randint(0, 255) for _ in range(3)], np.float32); b = np.array([rng.randint(0, 255) for _ in range(3)], np.float32)
        g = np.linspace(0, 1, h, dtype=np.float32)[:, None, None]
        img = a * (1 - g) + b * g + np.zeros((h, w, 3), np.float32)
    else:            # vải / nhiễu thô
        g = cv2.resize(np.random.rand(h // 16 + 1, w // 16 + 1).astype(np.float32) * 255, (w, h), interpolation=cv2.INTER_CUBIC)
        tint = np.array([rng.uniform(0.5, 1.0) for _ in range(3)], np.float32)
        img = cv2.GaussianBlur(g, (0, 0), 3)[..., None] * tint * rng.uniform(0.3, 1.0)
    return np.clip(img, 0, 255).astype(np.uint8)


def background(hw, metal, photos):
    t = rng.random()
    if t < 0.3 and metal: return cv2.resize(rng.choice(metal), (hw[1], hw[0]))
    if t < 0.5 and photos:
        p = rng.choice(photos); H, W = p.shape[:2]; s = rng.uniform(0.5, 1.0)
        ch, cw = int(H * s), int(W * s); y, x = rng.randint(0, H - ch), rng.randint(0, W - cw)
        return cv2.resize(p[y:y + ch, x:x + cw], (hw[1], hw[0]))
    return procedural(hw)


def jitter(rgba):
    bgr = rgba[..., :3].astype(np.float32); a = rgba[..., 3:]
    hsv = cv2.cvtColor(bgr.astype(np.uint8), cv2.COLOR_BGR2HSV).astype(np.float32)
    hsv[..., 0] = (hsv[..., 0] + rng.uniform(-3, 3)) % 180; hsv[..., 1] *= rng.uniform(0.9, 1.15); hsv[..., 2] *= rng.uniform(0.8, 1.15)
    bgr = cv2.cvtColor(np.clip(hsv, 0, 255).astype(np.uint8), cv2.COLOR_HSV2BGR)
    return np.dstack([bgr, a])


def compose(cuts, metal, photos):
    hw = rng.choice([(S, S), (480, S), (S, 480)]); H, W = hw
    canvas = background(hw, metal, photos).astype(np.float32); ids = np.zeros(hw, np.int16); inst = []
    mode = rng.random(); m = min(H, W)
    if mode < 0.4:      # bó: các củ song song, nằm sát nhau
        n = rng.randint(2, 7); ang = rng.uniform(0, 180); L = rng.uniform(0.45, 0.85) * m
        cx, cy = rng.uniform(0.35, 0.65) * W, rng.uniform(0.35, 0.65) * H
        pick = [rng.choice(cuts) for _ in range(n)]
        th = L * max(c[0].shape[0] / c[0].shape[1] for c in pick); step = th * rng.uniform(0.7, 1.0)
        nx, ny = -math.sin(math.radians(ang)), -math.cos(math.radians(ang))   # pháp tuyến (toạ độ ảnh)
        plan = [(cx + (i - (n - 1) / 2) * step * nx + rng.uniform(-0.12, 0.12) * L * math.cos(math.radians(ang)),
                 cy + (i - (n - 1) / 2) * step * ny - rng.uniform(-0.12, 0.12) * L * math.sin(math.radians(ang)),
                 L * rng.uniform(0.85, 1.1), ang + rng.uniform(-8, 8), pick[i]) for i in range(n)]
    elif mode < 0.85:   # rải rác
        n = rng.randint(1, 10); plan = [(rng.uniform(0.1, 0.9) * W, rng.uniform(0.1, 0.9) * H, rng.uniform(0.15, 0.5) * m, rng.uniform(0, 360), rng.choice(cuts)) for _ in range(n)]
    else:               # một củ to
        plan = [(rng.uniform(0.35, 0.65) * W, rng.uniform(0.35, 0.65) * H, rng.uniform(0.35, 0.85) * m, rng.uniform(0, 360), rng.choice(cuts))]
    for (x, y, L, ang, (rgba, g)) in plan:
        c = jitter(rgba)
        if rng.random() < 0.45: c = add_leaves(c); L *= c.shape[1] / rgba.shape[1]
        t = transform(c, L, ang, rng.random() < 0.5); th, tw = t.shape[:2]
        x0, y0 = int(x - tw / 2), int(y - th / 2)
        xa, ya, xb, yb = max(0, x0), max(0, y0), min(W, x0 + tw), min(H, y0 + th)
        if xb - xa < 8 or yb - ya < 8: continue
        a = t[ya - y0:yb - y0, xa - x0:xb - x0, 3:4].astype(np.float32) / 255
        cm = t[ya - y0:yb - y0, xa - x0:xb - x0, 4] > 127                                  # pixel thuộc củ
        if cm.sum() < 0.6 * (t[..., 4] > 127).sum(): continue                              # bị cắt mép quá nhiều
        bak_c, bak_i = canvas.copy(), ids.copy()
        if rng.random() < 0.6:   # bóng đổ
            sh = cv2.GaussianBlur(a[..., 0], (0, 0), 6); dx, dy = rng.randint(2, 10), rng.randint(2, 10)
            sh = np.roll(np.roll(sh, dy, 0), dx, 1)[..., None] * 0.35
            canvas[ya:yb, xa:xb] *= 1 - sh
        canvas[ya:yb, xa:xb] = canvas[ya:yb, xa:xb] * (1 - a) + t[ya - y0:yb - y0, xa - x0:xb - x0, :3] * a
        k = len(inst) + 1; reg = ids[ya:yb, xa:xb]; reg[(a[..., 0] > 0.5) & ~cm] = 0; reg[cm] = k
        ok = all((ids == j).sum() >= 0.5 * area for j, (_, area) in enumerate(inst, 1))
        if not ok: canvas, ids = bak_c, bak_i; continue
        inst.append((g, int(cm.sum())))
    if not inst: return None
    img = np.clip(canvas, 0, 255).astype(np.uint8)
    if rng.random() < 0.3: img = cv2.GaussianBlur(img, (3, 3), 0)
    img = cv2.convertScaleAbs(img, alpha=rng.uniform(0.85, 1.15), beta=rng.uniform(-15, 15))
    lab = []
    for j, (g, _) in enumerate(inst, 1):
        ys, xs = np.where(ids == j)
        if len(xs) == 0: continue
        x1, y1, x2, y2 = xs.min(), ys.min(), xs.max() + 1, ys.max() + 1
        lab.append(f'{g} {(x1 + x2) / 2 / W:.6f} {(y1 + y2) / 2 / H:.6f} {(x2 - x1) / W:.6f} {(y2 - y1) / H:.6f}')
    return img, lab


def save(split, name, img, lab):
    cv2.imwrite(f'{DST}/{split}/images/{name}.jpg', img, [cv2.IMWRITE_JPEG_QUALITY, rng.randint(82, 92)])
    open(f'{DST}/{split}/labels/{name}.txt', 'w').write('\n'.join(lab) + ('\n' if lab else ''))


negs = sorted(glob.glob(f'{NEG}/*'))
rng.shuffle(negs); nsplit = {'train': negs[:int(len(negs) * 0.7)], 'valid': negs[int(len(negs) * 0.7):int(len(negs) * 0.85)], 'test': negs[int(len(negs) * 0.85):]}
stats = {}
for split in ['train', 'valid', 'test']:
    os.makedirs(f'{DST}/{split}/images', exist_ok=True); os.makedirs(f'{DST}/{split}/labels', exist_ok=True)
    cuts, metal = cutouts(split)
    photos = [cv2.imread(p) for p in nsplit[split]]; photos = [p for p in photos if p is not None]
    st = dict(cutouts=len(cuts), goc=0, ghep=0, cu_ghep=0, am=0)
    for p in sorted(glob.glob(f'{SRC}/{split}/images/*')):     # ảnh gốc (đã đổi nhãn khung nguyên củ), thu về 640
        stem = os.path.splitext(os.path.basename(p))[0]; lf = f'{sys.argv[5]}/{split}/labels/{stem}.txt'
        if not os.path.exists(lf): continue
        img = cv2.imread(p); k = S / max(img.shape[:2]); img = cv2.resize(img, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
        save(split, 'goc_' + stem[:40], img, [l.strip() for l in open(lf) if l.strip()]); st['goc'] += 1
    i = 0
    while st['ghep'] < N_SYN[split]:
        r = compose(cuts, metal, photos); i += 1
        if r is None: continue
        save(split, f'ghep_{st["ghep"]:05d}', *r); st['ghep'] += 1; st['cu_ghep'] += len(r[1])
    for j, p in enumerate(nsplit[split]):                       # ảnh quả khác: không có cà rốt
        img = cv2.imread(p)
        if img is None: continue
        for v in range(3 if split == 'train' else 1):
            im = img[:, ::-1] if v == 1 else img
            if v == 2: H, W = im.shape[:2]; im = im[int(H * 0.1):int(H * 0.9), int(W * 0.1):int(W * 0.9)]
            k = S / max(im.shape[:2]); im = cv2.resize(im, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
            save(split, f'am_{j:03d}_{v}', im, []); st['am'] += 1
    stats[split] = st; print(split, st, flush=True)
shutil.copy(INIT, f'{DST}/init.pt')
open(f'{DST}/data.yaml', 'w').write("train: train/images\nval: valid/images\ntest: test/images\nnc: 3\n"
    "names: ['carot_chin', 'carot_chua_chin', 'carot_hong']\n"
    "dataset_name: Carrot_Defects v4 (CarrotQualityGrading, Roboflow Universe, CC BY 4.0), khung nguyên củ + ảnh ghép nhiều củ + ảnh quả khác\n")
json.dump(stats, open(f'{DST}/thong_ke.json', 'w'))
