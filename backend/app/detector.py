import os, time, json, glob
import numpy as np, cv2
from .classes import parse_class
from .tiling import tiles, merge, iou_matrix, ios_matrix
from .outline import outlines
from .counting import TrackCounter

MODEL_PATH = os.getenv("MODEL_PATH", os.path.join(os.path.dirname(__file__), "..", "weights", "best.pt"))
DEFAULT_THR = {"cacao": 0.20, "dau": 0.20, "hong": 0.50, "carot": 0.30}
BIG_CROPS = {"carot"}   # quả to, ít quả mỗi ảnh: chạy nguyên ảnh ở 640, không phóng to, không cắt ô
EXTRA_DIR = os.getenv("EXTRA_DIR", os.path.join(os.path.dirname(MODEL_PATH), "extra"))
RIPE_PATH = os.getenv("RIPE_PATH", os.path.join(os.path.dirname(MODEL_PATH), "ripeness.pt"))


def _probe_fps(path, n=40):
    """Đo FPS thật từ dấu thời gian các khung đầu (video quay bằng trình duyệt thường ghi FPS = 1000 hoặc 0)."""
    c = cv2.VideoCapture(path); t = []
    for _ in range(n):
        if not c.grab(): break
        t.append(c.get(cv2.CAP_PROP_POS_MSEC))
    c.release()
    if len(t) >= 3 and t[-1] > t[0]:
        return max(1.0, min(120.0, (len(t) - 1) * 1000.0 / (t[-1] - t[0])))
    return 30.0


class Detector:
    def __init__(self, path=MODEL_PATH):
        from ultralytics import YOLO
        self.path = os.path.abspath(path)
        self.model = YOLO(self.path)
        self.main_names = {int(k): v for k, v in self.model.names.items()}
        self.task = getattr(self.model, "task", "detect")
        # Model phụ cho loại quả mới (vd. weights/extra/carot.pt): chạy song song, mã lớp cộng thêm 100, 200…
        self.subs = [dict(model=self.model, path=self.path, off=0, names=self.main_names)]
        for k, f in enumerate(sorted(glob.glob(os.path.join(EXTRA_DIR, "*.pt")))):
            m = YOLO(f); off = 100 * (k + 1)
            self.subs.append(dict(model=m, path=os.path.abspath(f), off=off, names={int(i): n for i, n in m.names.items()}))
        for s in self.subs:
            s["crops"] = {parse_class(n)["crop"] for n in s["names"].values()}
            s["big"] = bool(s["crops"]) and s["crops"] <= BIG_CROPS
            cfg = os.path.splitext(s["path"])[0] + ".json"    # tuỳ chọn riêng của model phụ, vd. extra/carot.json
            s["opts"] = json.load(open(cfg, encoding="utf-8")) if os.path.exists(cfg) else {}
        self.names = {s["off"] + i: n for s in self.subs for i, n in s["names"].items()}
        tf = os.path.join(os.path.dirname(self.path), "thresholds.json")
        self.thr = {**DEFAULT_THR, **(json.load(open(tf, encoding="utf-8")) if os.path.exists(tf) else {})}
        self.ripe = YOLO(RIPE_PATH) if os.path.exists(RIPE_PATH) else None

    def rescore(self, img, B, infos):
        if self.ripe is None or not len(B): return infos
        h, w = img.shape[:2]; crops = []
        for b in B:
            p = 0.15 * max(b[2] - b[0], b[3] - b[1])
            x1, y1, x2, y2 = int(max(0, b[0] - p)), int(max(0, b[1] - p)), int(min(w, b[2] + p)), int(min(h, b[3] + p))
            crops.append(img[y1:max(y2, y1 + 1), x1:max(x2, x1 + 1)])
        names = self.ripe.names; out = []
        for info, r in zip(infos, self.ripe.predict(crops, imgsz=224, verbose=False)):
            pr = r.probs.data.tolist()
            cand = [(v, parse_class(names[i])) for i, v in enumerate(pr) if parse_class(names[i])["crop"] == info["crop"]]
            if not cand: out.append(info); continue
            v, best = max(cand, key=lambda t: t[0]); tot = sum(c[0] for c in cand) or 1
            out.append({**info, "ripeness": best["ripeness"], "rip_conf": round(v / tot, 3)})
        return out

    @staticmethod
    def relabel(info, crop):
        if not crop or info["crop"] == crop: return info
        return {"crop": crop, "ripeness": info["ripeness"], "stage": None}

    def crop_thr(self, cls, conf=None):
        return conf if conf is not None else self.thr.get(parse_class(self.names[int(cls)])["crop"], 0.25)

    def classes(self):
        return [dict(id=i, name=n, **parse_class(n)) for i, n in self.names.items()]

    def models_for(self, crop):
        hit = [s for s in self.subs if crop and crop in s["crops"]]
        return hit or self.subs

    @staticmethod
    def _arbitrate(B, S, isbig, area):
        """Chế độ tự động khi có model quả to (cà rốt): hai model hay khoanh nhầm sang nhau (model chính gọi
        củ cà rốt là ca cao/hồng và khoanh nền tối; model cà rốt gọi quả hồng, dâu là cà rốt), nên quyết định
        cả ảnh là ảnh cà rốt hay ảnh quả khác. Trả về chỉ số các khung được giữ."""
        B = np.asarray(B, float).reshape(-1, 4); S = np.asarray(S, float); isbig = np.asarray(isbig, bool)
        ci, mi = np.where(isbig)[0], np.where(~isbig)[0]
        if not len(ci) or not len(mi): return np.arange(len(S))
        ar = (B[:, 2] - B[:, 0]) * (B[:, 3] - B[:, 1]); ov = ios_matrix(B[mi], B[ci]) > 0.5   # [khung chính, khung cà rốt]
        keepc, lost = [], np.zeros(len(mi), bool)
        for j, c in enumerate(ci):
            K = ov[:, j]
            if (K & (ar[mi] < 0.25 * ar[c])).sum() >= 3: continue        # "củ" chứa ≥3 quả nhỏ → là chùm quả khác
            if K.any() and S[mi][K].max() > S[c] + 0.35: continue        # model chính chắc chắn hơn hẳn
            keepc.append(c); lost |= K                                    # cùng một vật: tin model chuyên cà rốt
        if not keepc: return mi
        blob = (ar[mi] > 0.2 * area) & (S[mi] < 0.7)                      # khung khổng lồ, kém tự tin: nền
        return np.array(keepc) if S[keepc].sum() > 2 * S[mi][~lost & ~blob].sum() else mi

    def model_names(self):
        return ", ".join(os.path.basename(s["path"]) for s in self.subs)

    @staticmethod
    def _degreen(img):
        """Làm xám phần lá xanh (cuống, ngọn) để model cà rốt không lẫn lá với vai xanh của củ."""
        hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
        m = cv2.inRange(hsv, (35, 50, 40), (90, 255, 255)) > 0
        hsv[..., 1][m] = 0
        return cv2.cvtColor(hsv, cv2.COLOR_HSV2BGR)

    def _predict(self, img, conf, imgsz, subs, over=None):
        B, S, C, P, src = [], [], [], [], []
        for s in subs:
            o = {**s.get("opts", {}), **(over or {})} if s.get("big") else {}
            im = self._degreen(img) if o.get("degreen") else img
            r = s["model"].predict(im, conf=conf, imgsz=imgsz, verbose=False, agnostic_nms=True, max_det=1000,
                                   iou=float(o.get("iou", 0.7)), augment=bool(o.get("tta", False)))[0]
            b = r.boxes
            B.append(b.xyxy.cpu().numpy()); S.append(b.conf.cpu().numpy()); C.append(b.cls.cpu().numpy().astype(int) + s["off"])
            P.extend(list(r.masks.xy) if r.masks is not None else [None] * len(b)); src.append(np.full(len(b), s["off"]))
        return np.concatenate(B).reshape(-1, 4), np.concatenate(S), np.concatenate(C), P, np.concatenate(src)

    @staticmethod
    def _dedup(B, S, C, P, src):
        """Hai model khác nhau cùng khoanh một vật → chỉ giữ khung tự tin hơn."""
        if not len(S) or len(set(src.tolist())) < 2: return B, S, C, P
        hit = (iou_matrix(B, B) > 0.5) | (ios_matrix(B, B) > 0.6); drop = np.zeros(len(S), bool)   # trùng hoặc nằm gọn trong nhau
        for i in np.argsort(-S):
            if drop[i]: continue
            drop |= hit[i] & (src != src[i])
        keep = np.where(~drop)[0]
        return B[keep].reshape(-1, 4), S[keep], C[keep], [P[i] for i in keep]

    def _raw(self, img, conf, imgsz, tiled, tile, subs):
        """Khung thô (toạ độ ảnh gốc) của các model quả nhỏ: phóng to ảnh nhỏ, cắt ô ảnh lớn."""
        h, w = img.shape[:2]
        if tiled == "auto" and max(w, h) < 1100:
            k = min(2.0, 2200 / max(w, h))
            B, S, C, P, src, used, _ = self._raw(cv2.resize(img, None, fx=k, fy=k, interpolation=cv2.INTER_CUBIC), conf, imgsz, True, tile, subs)
            return B / k, S, C, [None if p is None else p / k for p in P], src, used, k
        use_tiles = tiled is True or (tiled == "auto" and max(w, h) > 1.6 * tile)
        if not use_tiles:
            return (*self._predict(img, conf, imgsz, subs), False, 1.0)
        B, S, C, P, src = [], [], [], [], []
        for (x1, y1, x2, y2) in tiles(w, h, tile, 0.2) + [(0, 0, w, h)]:
            part = img[y1:y2, x1:x2]
            b, s, c, p, o = self._predict(part, conf, tile if (x2 - x1) <= tile else imgsz, subs)
            for bi, si, ci, pi, oi in zip(b, s, c, p, o):
                edge = ((bi[0] < 2 and x1 > 0) or (bi[1] < 2 and y1 > 0) or
                        (bi[2] > (x2 - x1) - 2 and x2 < w) or (bi[3] > (y2 - y1) - 2 and y2 < h))
                if edge and (x2 - x1) < w: continue
                B.append(bi + [x1, y1, x1, y1]); S.append(si); C.append(ci); src.append(oi)
                P.append(None if pi is None else pi + [x1, y1])
        keep = merge(B, S)
        return (np.array([B[i] for i in keep]).reshape(-1, 4), np.array([S[i] for i in keep]), np.array([C[i] for i in keep], int),
                [P[i] for i in keep], np.array([src[i] for i in keep], int), True, 1.0)

    def image(self, img, conf=None, imgsz=1280, tiled="auto", tile=640, crop=None, over=None):
        t0 = time.time(); h, w = img.shape[:2]
        user_conf = conf; conf = conf if conf is not None else min(self.thr.values())
        subs = self.models_for(crop); small = [s for s in subs if not s["big"]]; big = [s for s in subs if s["big"]]
        parts, use_tiles, k = [], False, 1.0
        if small:
            *r, use_tiles, k = self._raw(img, conf, imgsz, tiled, tile, small); parts.append(r)
        if big:   # quả to (cà rốt): một lượt trên nguyên ảnh ở đúng cỡ lúc huấn luyện
            parts.append(self._predict(img, conf, 640, big, over))
        B = np.concatenate([p[0] for p in parts]).reshape(-1, 4); S = np.concatenate([p[1] for p in parts])
        C = np.concatenate([p[2] for p in parts]).astype(int); P = [x for p in parts for x in p[3]]
        src = np.concatenate([p[4] for p in parts]).astype(int)
        mixed = crop is None and big and small
        if not mixed: B, S, C, P = self._dedup(B, S, C, P, src)
        infos = [self.relabel(parse_class(self.names[int(c)]), crop) for c in C]
        thr = lambda x: user_conf if user_conf is not None else self.thr.get(x["crop"], 0.25)
        keep = [i for i in range(len(S)) if S[i] >= thr(infos[i])]
        if mixed:
            bigoff = {s["off"] for s in big}
            keep = [keep[i] for i in self._arbitrate([B[i] for i in keep], [S[i] for i in keep], [src[i] in bigoff for i in keep], w * h)]
            keep.sort()
        B, S, C, P, infos = [B[i] for i in keep], [S[i] for i in keep], [C[i] for i in keep], [P[i] for i in keep], [infos[i] for i in keep]
        infos = self.rescore(img, B, infos)
        bi = [i for i, info in enumerate(infos) if info["crop"] in BIG_CROPS and P[i] is None]
        if bi:   # cà rốt: model chỉ ra khung → vẽ viền sát củ theo màu (xem outline.py)
            try:
                pgs = outlines(img, [B[i] for i in bi])
            except Exception:                                   # vẽ viền chỉ để hiển thị: lỗi thì vẫn trả kết quả đếm
                pgs = [None] * len(bi)
            for i, pg in zip(bi, pgs):
                if pg is not None: P[i] = pg
            # khung không còn phần củ nào của riêng nó (phần màu đã thuộc khung khác có viền) và nằm gọn
            # trong khung đó → đếm trùng cùng một củ, bỏ. Thử 118 ảnh: sai số đếm 8,7% → 6,9%, không ảnh nào tệ hơn.
            ok = [i for i in bi if P[i] is not None]
            if ok and len(ok) < len(bi):
                ov = ios_matrix(np.asarray(B, float).reshape(-1, 4), np.asarray([B[i] for i in ok], float).reshape(-1, 4)) > 0.6
                dup = {i for i in bi if P[i] is None and ov[i].any()}
                if dup:
                    k2 = [i for i in range(len(B)) if i not in dup]
                    B, S, C, P, infos = [B[i] for i in k2], [S[i] for i in k2], [C[i] for i in k2], [P[i] for i in k2], [infos[i] for i in k2]
        dets = []
        for i, (b, s, c, p, info) in enumerate(zip(B, S, C, P, infos)):
            d = dict(id=i + 1, box=[round(float(v), 1) for v in b], conf=round(float(s), 3),
                     cls=int(c), name=f'{info["crop"]}_{info["ripeness"]}', **info,
                     w=round(float(b[2] - b[0]), 1), h=round(float(b[3] - b[1]), 1))
            if p is not None and len(p) >= 3:
                pp = np.asarray(p, np.float32)
                if len(pp) > 60: pp = pp[np.linspace(0, len(pp) - 1, 60).astype(int)]
                d["poly"] = [[round(float(x), 1), round(float(y), 1)] for x, y in pp]
                d["area"] = round(float(cv2.contourArea(pp)), 1)
            else:
                d["area"] = round(d["w"] * d["h"] * 0.785, 1)
            dets.append(d)
        out = dict(width=w, height=h, detections=dets, tiled=bool(use_tiles), thresholds=(user_conf if user_conf is not None else self.thr),
                    ms=round((time.time() - t0) * 1000), model=self.model_names() + (" + ripeness" if self.ripe is not None else ""))
        if k != 1.0: out["upscaled"] = k
        return out

    def pick_video_model(self, path, crop, imgsz=640, probes=4):
        """Video chỉ theo dõi bằng một model: theo loại quả đã chọn, hoặc model khoanh được nhiều quả hơn trên vài khung đầu."""
        subs = self.models_for(crop)
        if len(subs) == 1: return subs[0]
        cap = cv2.VideoCapture(path); n = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0); frames = []
        for i in range(probes):
            if n > 0: cap.set(cv2.CAP_PROP_POS_FRAMES, int(n * (i + 1) / (probes + 1)))
            ok, f = cap.read()
            if ok: frames.append(f)
        cap.release()
        if not frames: return subs[0]
        big = [s for s in subs if s["big"]]; small = [s for s in subs if not s["big"]]
        if crop is None and big and small:   # giống ảnh: mỗi khung thử bỏ phiếu "cà rốt" hay "quả khác"
            votes = 0
            for f in frames:
                B, S, C, P, src = self._predict(f, 0.1, imgsz, small + big)
                ok = np.array([S[i] >= self.thr.get(parse_class(self.names[int(C[i])])["crop"], 0.25) for i in range(len(S))], bool)
                bigoff = {s["off"] for s in big}; idx = np.where(ok)[0]
                kept = self._arbitrate(B[idx], S[idx], [src[i] in bigoff for i in idx], f.shape[0] * f.shape[1])
                votes += bool(len(kept)) and all(src[idx[i]] in bigoff for i in kept)
            if votes * 2 > len(frames): return big[0]
            subs = small
            if len(subs) == 1: return subs[0]
        def score(s):
            t = 0.0
            for r in s["model"].predict(frames, conf=0.1, imgsz=imgsz, verbose=False):
                for c, v in zip(r.boxes.cls.cpu().numpy().astype(int), r.boxes.conf.cpu().numpy()):
                    if v >= self.thr.get(parse_class(s["names"][int(c)])["crop"], 0.25): t += float(v)
            return t
        return max(subs, key=score)

    def video(self, path, conf=None, imgsz=640, tracker="botsort", stride=0, min_hits=3,
              line=None, max_frames=6000, keep_boxes=True, crop=None, progress=None, max_side=960, target_fps=5):
        import torch
        try: torch.set_num_threads(max(1, os.cpu_count() or 1))
        except Exception: pass
        cap = cv2.VideoCapture(path)
        fps = cap.get(cv2.CAP_PROP_FPS) or 0; total = max(0, int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0))
        if not 1 <= fps <= 120: fps = _probe_fps(path)
        if total > max_frames * 20: total = 0
        w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)); h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
        if not stride or stride < 1: stride = max(1, round(fps / target_fps))
        k = min(1.0, max_side / max(w, h, 1)); sw, sh = int(round(w * k)), int(round(h * k))
        cfg = os.path.join(os.path.dirname(__file__), f"{tracker}.yaml")
        from ultralytics import YOLO
        sub = self.pick_video_model(path, crop, imgsz)
        tm = YOLO(sub["path"]); off = sub["off"]
        thr_of = lambda c: conf if conf is not None else self.thr.get(self.relabel(parse_class(self.names[int(c)]), crop)["crop"], 0.25)
        counter = TrackCounter(self.names, min_hits=min_hits, line=line, min_best=thr_of)
        track_conf = 0.1
        frames, timeline, idx, t0, last_cb = {}, [], 0, time.time(), 0.0
        limit = min(max_frames, total) if total else max_frames
        while idx < limit:
            if idx % stride:
                if not cap.grab(): break
                idx += 1; continue
            ok, frame = cap.read()
            if not ok: break
            if k < 1: frame = cv2.resize(frame, (sw, sh), interpolation=cv2.INTER_AREA)
            o = sub.get("opts", {}) if sub.get("big") else {}
            r = tm.track(self._degreen(frame) if o.get("degreen") else frame, conf=track_conf, imgsz=imgsz, agnostic_nms=True, persist=True,
                         tracker=cfg, verbose=False, iou=float(o.get("iou", 0.7)))[0]
            b = r.boxes
            if b is not None and b.id is not None:
                ids = b.id.cpu().numpy().astype(int); xy = b.xyxy.cpu().numpy() / k
                cl = b.cls.cpu().numpy().astype(int) + off; cf = b.conf.cpu().numpy()
                counter.update(idx, ids, xy, cl, cf, w, h)
                if keep_boxes:
                    frames[idx] = [[int(i), *[round(float(v), 1) for v in bb], int(c)] for i, bb, c in zip(ids, xy, cl)]
                timeline.append([idx, len(ids)])
            else:
                timeline.append([idx, 0])
            idx += 1
            if progress and time.time() - last_cb > 0.5:
                last_cb = time.time(); el = last_cb - t0; frac = idx / limit if limit else 0
                progress(dict(frac=round(frac, 3), frames_done=idx, frames_total=limit, count=len(counter.tracks()),
                              elapsed=round(el, 1), eta=round(el / frac - el, 1) if frac > 0.02 else None))
        cap.release()
        tr = counter.tracks()
        for t in tr:
            t.update(self.relabel(parse_class(t["name"]), crop)); t["name"] = f'{t["crop"]}_{t["ripeness"]}'
        return dict(width=w, height=h, fps=fps, frames_total=total, frames_done=idx, stride=stride,
                    tracker=tracker, tracks=tr, timeline=timeline, boxes=frames,
                    raw_ids=len(counter.hits), ms=round((time.time() - t0) * 1000), imgsz=imgsz,
                    model=os.path.basename(sub["path"]), line=line, thresholds=(conf if conf is not None else self.thr))
