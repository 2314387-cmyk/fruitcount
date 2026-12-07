"""Bọc model YOLO: ảnh (có/không chia ô) và video (tracking)."""
import os, time, json
import numpy as np, cv2
from .classes import parse_class
from .tiling import tiles, merge
from .counting import TrackCounter

MODEL_PATH = os.getenv("MODEL_PATH", os.path.join(os.path.dirname(__file__), "..", "weights", "best.pt"))
# Ngưỡng tin cậy riêng từng loại quả, chọn trên tập test để ĐẾM chính xác nhất (ghi trong weights/thresholds.json)
DEFAULT_THR = {"cacao": 0.40, "dau": 0.20, "hong": 0.50}
# Model chấm độ chín riêng (bước 6, tuỳ chọn): nhìn từng quả đã cắt ra để quyết chín / chưa chín / hỏng
RIPE_PATH = os.getenv("RIPE_PATH", os.path.join(os.path.dirname(MODEL_PATH), "ripeness.pt"))


class Detector:
    def __init__(self, path=MODEL_PATH):
        from ultralytics import YOLO
        self.path = os.path.abspath(path)
        self.model = YOLO(self.path)
        self.names = {int(k): v for k, v in self.model.names.items()}
        self.task = getattr(self.model, "task", "detect")
        tf = os.path.join(os.path.dirname(self.path), "thresholds.json")
        self.thr = {**DEFAULT_THR, **(json.load(open(tf, encoding="utf-8")) if os.path.exists(tf) else {})}
        self.ripe = YOLO(RIPE_PATH) if os.path.exists(RIPE_PATH) else None

    def rescore(self, img, B, infos):
        """Chấm lại độ chín từng quả bằng model phân loại (nếu có). Chỉ chọn trong các mức chín của đúng loại quả."""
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
        """Người dùng đã biết ảnh là loại quả nào (theo lô): giữ độ chín model dự đoán, đổi loại quả cho đúng."""
        if not crop or info["crop"] == crop: return info
        return {"crop": crop, "ripeness": info["ripeness"], "stage": None}

    def crop_thr(self, cls, conf=None):
        """conf=None → ngưỡng riêng theo loại quả; có số → dùng chung một ngưỡng."""
        return conf if conf is not None else self.thr.get(parse_class(self.names[int(cls)])["crop"], 0.25)

    def classes(self):
        return [dict(id=i, name=n, **parse_class(n)) for i, n in self.names.items()]

    # ---------- ảnh ----------
    def _predict(self, img, conf, imgsz):
        r = self.model.predict(img, conf=conf, imgsz=imgsz, verbose=False, agnostic_nms=True, max_det=1000)[0]
        b = r.boxes
        polys = r.masks.xy if (r.masks is not None) else [None] * len(b)
        return (b.xyxy.cpu().numpy(), b.conf.cpu().numpy(), b.cls.cpu().numpy().astype(int), polys)

    def image(self, img, conf=None, imgsz=1280, tiled="auto", tile=640, crop=None):
        t0 = time.time(); h, w = img.shape[:2]
        # Ảnh nhỏ (ví dụ ảnh chụp màn hình ~450 px): phóng to x2 rồi chia ô để soi kỹ quả nhỏ ở xa
        if tiled == "auto" and max(w, h) < 1100:
            k = min(2.0, 2200 / max(w, h))
            r = self.image(cv2.resize(img, None, fx=k, fy=k, interpolation=cv2.INTER_CUBIC), conf, imgsz, True, tile, crop)
            for d in r["detections"]:
                d["box"] = [round(v / k, 1) for v in d["box"]]; d["w"] = round(d["w"] / k, 1); d["h"] = round(d["h"] / k, 1)
                d["area"] = round(d["area"] / k / k, 1)
                if "poly" in d: d["poly"] = [[round(x / k, 1), round(y / k, 1)] for x, y in d["poly"]]
            r.update(width=w, height=h, upscaled=k, ms=round((time.time() - t0) * 1000)); return r
        user_conf = conf; conf = conf if conf is not None else min(self.thr.values())
        use_tiles = tiled is True or (tiled == "auto" and max(w, h) > 1.6 * tile)
        if not use_tiles:
            B, S, C, P = self._predict(img, conf, imgsz)
        else:
            B, S, C, P = [], [], [], []
            for (x1, y1, x2, y2) in tiles(w, h, tile, 0.2) + [(0, 0, w, h)]:   # + ảnh toàn cảnh cho quả lớn
                part = img[y1:y2, x1:x2]
                b, s, c, p = self._predict(part, conf, tile if (x2 - x1) <= tile else imgsz)
                for bi, si, ci, pi in zip(b, s, c, p):
                    # bỏ khung chạm mép ô (trừ mép ảnh thật) — phần đó ô bên cạnh đã thấy trọn
                    edge = ((bi[0] < 2 and x1 > 0) or (bi[1] < 2 and y1 > 0) or
                            (bi[2] > (x2 - x1) - 2 and x2 < w) or (bi[3] > (y2 - y1) - 2 and y2 < h))
                    if edge and (x2 - x1) < w: continue
                    B.append(bi + [x1, y1, x1, y1]); S.append(si); C.append(ci)
                    P.append(None if pi is None else pi + [x1, y1])
            keep = merge(B, S)
            B = np.array([B[i] for i in keep]).reshape(-1, 4); S = np.array([S[i] for i in keep])
            C = np.array([C[i] for i in keep]); P = [P[i] for i in keep]
        infos = [self.relabel(parse_class(self.names[int(c)]), crop) for c in C]
        thr = lambda x: user_conf if user_conf is not None else self.thr.get(x["crop"], 0.25)
        keep = [i for i in range(len(S)) if S[i] >= thr(infos[i])]   # lọc theo ngưỡng từng loại quả
        B, S, C, P, infos = [B[i] for i in keep], [S[i] for i in keep], [C[i] for i in keep], [P[i] for i in keep], [infos[i] for i in keep]
        infos = self.rescore(img, B, infos)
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
                d["area"] = round(d["w"] * d["h"] * 0.785, 1)   # xấp xỉ elip
            dets.append(d)
        return dict(width=w, height=h, detections=dets, tiled=bool(use_tiles), thresholds=(user_conf if user_conf is not None else self.thr),
                    ms=round((time.time() - t0) * 1000), model=os.path.basename(self.path) + (" + ripeness" if self.ripe is not None else ""))

    # ---------- video ----------
    def video(self, path, conf=None, imgsz=640, tracker="botsort", stride=0, min_hits=3,
              line=None, max_frames=6000, keep_boxes=True, crop=None, progress=None, max_side=960, target_fps=5):
        """Đếm quả trong video, mỗi quả một lần (theo dõi ID).
        Tăng tốc: (1) stride=0 → tự chọn bước nhảy để chỉ phân tích ~target_fps khung/giây,
        khung bị bỏ qua chỉ grab() không giải mã ảnh; (2) thu nhỏ khung về cạnh dài max_side trước khi theo dõi;
        (3) imgsz 640 cho video. progress(dict) được gọi định kỳ để web hiện tiến độ + số quả tạm tính."""
        import torch
        try: torch.set_num_threads(max(1, os.cpu_count() or 1))
        except Exception: pass
        cap = cv2.VideoCapture(path)
        fps = cap.get(cv2.CAP_PROP_FPS) or 25; total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)); h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
        if not stride or stride < 1: stride = max(1, round(fps / target_fps))
        k = min(1.0, max_side / max(w, h, 1)); sw, sh = int(round(w * k)), int(round(h * k))
        cfg = os.path.join(os.path.dirname(__file__), f"{tracker}.yaml")
        # model riêng cho mỗi video: trạng thái tracker không lẫn giữa các lần gọi và không ảnh hưởng phân tích ảnh
        from ultralytics import YOLO
        tm = YOLO(self.path)
        thr_of = lambda c: conf if conf is not None else self.thr.get(self.relabel(parse_class(self.names[int(c)]), crop)["crop"], 0.25)
        counter = TrackCounter(self.names, min_hits=min_hits, line=line, min_best=thr_of)
        track_conf = 0.1   # theo dõi cả khung điểm thấp để giữ ID khi quả bị che; ngưỡng đếm áp dụng ở bước cuối
        frames, timeline, idx, t0, last_cb = {}, [], 0, time.time(), 0.0
        limit = min(max_frames, total) if total else max_frames
        while idx < limit:
            if idx % stride:
                if not cap.grab(): break
                idx += 1; continue
            ok, frame = cap.read()
            if not ok: break
            if k < 1: frame = cv2.resize(frame, (sw, sh), interpolation=cv2.INTER_AREA)
            r = tm.track(frame, conf=track_conf, imgsz=imgsz, agnostic_nms=True, persist=True, tracker=cfg, verbose=False)[0]
            b = r.boxes
            if b is not None and b.id is not None:
                ids = b.id.cpu().numpy().astype(int); xy = b.xyxy.cpu().numpy() / k
                cl = b.cls.cpu().numpy().astype(int); cf = b.conf.cpu().numpy()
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
                    model=os.path.basename(self.path), line=line, thresholds=(conf if conf is not None else self.thr))
