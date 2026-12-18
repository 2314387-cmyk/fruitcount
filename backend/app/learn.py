import os, json, time, shutil, threading
import numpy as np, cv2
from .classes import parse_class

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "learn"))
IMG, LBL = os.path.join(ROOT, "images"), os.path.join(ROOT, "labels")
META = os.path.join(ROOT, "meta.json")
EXTRA = os.path.join(ROOT, "extra")      # nhãn cho model phụ (vd. extra/carot/labels): cùng ảnh, mã lớp của model đó
POLY = os.path.join(ROOT, "poly")        # viền vẽ tay (giữ lại để sau này học model khoanh viền)
STATE = {"training": False, "epoch": 0, "epochs": 0, "stage": "", "error": None}


def _meta():
    try:
        return json.load(open(META, encoding="utf-8"))
    except Exception:
        return {"history": []}


def _save_meta(m):
    os.makedirs(ROOT, exist_ok=True)
    json.dump(m, open(META, "w", encoding="utf-8"), ensure_ascii=False, indent=1)


def samples():
    if not os.path.isdir(LBL):
        return []
    return sorted(f[:-4] for f in os.listdir(LBL) if f.endswith(".txt") and os.path.exists(os.path.join(IMG, f[:-4] + ".jpg")))


def class_id(names, crop, ripeness):
    for i, n in names.items():
        p = parse_class(n)
        if p["crop"] == crop and p["ripeness"] == ripeness:
            return i
    for i, n in names.items():
        p = parse_class(n)
        if p["crop"] == crop and p["ripeness"] == "chua_chin" and ripeness != "chin":
            return i
    return None


def _lines(labels, names, w, h, used):
    out = []
    for k, L in enumerate(labels):
        c = class_id(names, L.get("crop"), L.get("ripeness"))
        if c is None: continue
        if L.get("poly") and len(L["poly"]) >= 3:     # viền vẽ tay → khung sát viền
            xs, ys = [float(q[0]) for q in L["poly"]], [float(q[1]) for q in L["poly"]]; x1, y1, x2, y2 = min(xs), min(ys), max(xs), max(ys)
        else:
            x1, y1, x2, y2 = [float(v) for v in L["box"]]
        if x2 - x1 < 2 or y2 - y1 < 2: continue
        used.add(k); cx, cy, bw, bh = (x1 + x2) / 2 / w, (y1 + y2) / 2 / h, (x2 - x1) / w, (y2 - y1) / h
        out.append(f"{c} {min(max(cx, 0), 1):.6f} {min(max(cy, 0), 1):.6f} {min(bw, 1):.6f} {min(bh, 1):.6f}")
    return out


def sub_dir(sub):
    return os.path.join(EXTRA, os.path.splitext(os.path.basename(sub["path"]))[0])


def add_sample(sid, img_bytes, labels, det):
    """Lưu ảnh đã sửa. Nhãn của mỗi loại quả ghi cho đúng model có loại đó (model chính hoặc model phụ như cà rốt);
    ảnh không có loại của model nào thì là ảnh 'không có quả' cho model đó."""
    os.makedirs(IMG, exist_ok=True); os.makedirs(LBL, exist_ok=True)
    img = cv2.imdecode(np.frombuffer(img_bytes, np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("Ảnh không hợp lệ.")
    h, w = img.shape[:2]; used = set()
    sid = "".join(ch for ch in sid if ch.isalnum() or ch in "-_")[:64] or str(int(time.time()))
    lines = _lines(labels, det.main_names, w, h, used)
    cv2.imwrite(os.path.join(IMG, sid + ".jpg"), img, [cv2.IMWRITE_JPEG_QUALITY, 92])
    open(os.path.join(LBL, sid + ".txt"), "w").write("\n".join(lines))
    extra = {}
    for sub in det.subs[1:]:
        d = os.path.join(sub_dir(sub), "labels"); os.makedirs(d, exist_ok=True)
        ln = _lines(labels, sub["names"], w, h, used); open(os.path.join(d, sid + ".txt"), "w").write("\n".join(ln))
        extra[os.path.basename(sub["path"])] = len(ln)
    if any(L.get("poly") for L in labels):
        os.makedirs(POLY, exist_ok=True); json.dump(labels, open(os.path.join(POLY, sid + ".json"), "w", encoding="utf-8"))
    boxes = len(lines) + sum(extra.values())
    return dict(count=len(samples()), boxes=boxes, skipped=len(labels) - len(used), extra=extra)


def count_error(detector, ids, lbl=LBL, crop=None):
    gt = pr = err = 0
    for sid in ids:
        img = cv2.imread(os.path.join(IMG, sid + ".jpg"))
        g = sum(1 for l in open(os.path.join(lbl, sid + ".txt")) if l.strip())
        p = len(detector.image(img, tiled="off", imgsz=960, crop=crop)["detections"])
        gt += g; pr += p; err += abs(p - g)
    return dict(error=round(err / max(gt, 1), 4), truth=gt, predicted=pr)


GOLD = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "gold"))


def gold_error(detector):
    import glob
    gt = err = 0
    for jf in glob.glob(os.path.join(GOLD, "*", "*.json")):
        try:
            g = json.load(open(jf, encoding="utf-8")); img = cv2.imread(os.path.join(os.path.dirname(jf), g["image"]))
        except Exception:
            continue
        if img is None:
            continue
        p = len(detector.image(img, tiled="off", imgsz=960, crop=g.get("crop"))["detections"])
        gt += g["count"]; err += abs(p - g["count"])
    return round(err / gt, 4) if gt else None


def status():
    m = _meta()
    ids = samples()
    return dict(samples=len(ids), ids=ids, **STATE, last=(m["history"][-1] if m["history"] else None))


def train(get_det, set_det, epochs=15, dry=False, only=None):
    if STATE["training"]:
        raise RuntimeError("Đang huấn luyện.")
    ids = [i for i in samples() if (only is None or i.startswith(only))]
    if len(ids) < 3:
        raise RuntimeError("Cần ít nhất 3 ảnh đã sửa để huấn luyện thêm.")
    STATE.update(training=True, epoch=0, epochs=epochs, stage="Đo độ chính xác của model hiện tại", error=None)

    def run():
        t0 = time.time(); m = _meta()
        try:
            from ultralytics import YOLO
            from .detector import Detector
            old = get_det(); before = count_error(old, ids); before["gold"] = gold_error(old)
            yaml = os.path.join(ROOT, "data.yaml")
            names = old.main_names
            open(yaml, "w", encoding="utf-8").write(
                f"path: {ROOT.replace(os.sep, '/')}\ntrain: images\nval: images\nnames:\n" + "".join(f"  {i}: {n}\n" for i, n in sorted(names.items())))
            STATE["stage"] = "Đang học từ ảnh đã sửa"
            model = YOLO(old.path)
            model.add_callback("on_train_epoch_end", lambda tr: STATE.update(epoch=tr.epoch + 1))
            model.train(data=yaml, epochs=epochs, imgsz=640, batch=4, device="cpu", workers=0, lr0=0.001, lrf=0.5,
                        freeze=10, warmup_epochs=0, mosaic=0.0, close_mosaic=0, plots=False, verbose=False, amp=False,
                        project=os.path.join(ROOT, "runs"), name="hoc_them", exist_ok=True, patience=0, val=False, save=True)
            new_path = os.path.join(ROOT, "runs", "hoc_them", "weights", "last.pt")
            STATE["stage"] = "So sánh model mới với model cũ"
            new = Detector(new_path); new.thr = dict(old.thr); after = count_error(new, ids); after["gold"] = gold_error(new)
            gold_ok = before["gold"] is None or after["gold"] is None or after["gold"] <= before["gold"] + 0.02
            swapped = after["error"] < before["error"] and gold_ok and not dry
            if swapped:
                wdir = os.path.dirname(old.path); stamp = time.strftime("%Y%m%d_%H%M%S")
                shutil.copy(old.path, os.path.join(wdir, f"best_truoc_hoc_them_{stamp}.pt"))
                shutil.copy(new_path, old.path)
                fresh = Detector(old.path); set_det(fresh)
            extra = {}
            for k in range(1, len(get_det().subs)):
                cur = get_det(); sub = cur.subs[k]; name = os.path.basename(sub["path"]); crop = sorted(sub["crops"])[0]
                ldir = os.path.join(sub_dir(sub), "labels")
                sids = [i for i in ids if os.path.exists(os.path.join(ldir, i + ".txt"))]
                if sum(1 for i in sids if open(os.path.join(ldir, i + ".txt")).read().strip()) < 3: continue   # cần ≥3 ảnh có quả loại này
                STATE.update(stage=f"Đang học: {name}", epoch=0)
                b = count_error(cur, sids, ldir, crop)
                sroot = sub_dir(sub); ylm = os.path.join(sroot, "data.yaml")
                # ultralytics tìm nhãn theo đường dẫn ảnh (images → labels), nên dựng thư mục riêng có images/labels
                di, dl = os.path.join(sroot, "ds", "images"), os.path.join(sroot, "ds", "labels")
                shutil.rmtree(os.path.join(sroot, "ds"), ignore_errors=True); os.makedirs(di); os.makedirs(dl)
                for i in sids: shutil.copy(os.path.join(IMG, i + ".jpg"), di); shutil.copy(os.path.join(ldir, i + ".txt"), dl)
                open(ylm, "w", encoding="utf-8").write(f"path: {os.path.join(sroot, 'ds').replace(os.sep, '/')}\ntrain: images\nval: images\nnames:\n"
                                                       + "".join(f"  {i}: {n}\n" for i, n in sorted(sub["names"].items())))
                mdl = YOLO(sub["path"]); mdl.add_callback("on_train_epoch_end", lambda t: STATE.update(epoch=t.epoch + 1))
                mdl.train(data=ylm, epochs=epochs, imgsz=640, batch=4, device="cpu", workers=0, lr0=0.001, lrf=0.5, freeze=10, warmup_epochs=0,
                          mosaic=0.0, close_mosaic=0, plots=False, verbose=False, amp=False, project=os.path.join(sroot, "runs"), name="hoc_them",
                          exist_ok=True, patience=0, val=False, save=True)
                npath = os.path.join(sroot, "runs", "hoc_them", "weights", "last.pt"); bak = sub["path"] + ".tam"
                shutil.copy(sub["path"], bak); shutil.copy(npath, sub["path"])
                trial = Detector(cur.path); trial.thr = dict(cur.thr); a2 = count_error(trial, sids, ldir, crop)
                ok = a2["error"] < b["error"] and not dry
                if ok:
                    old_dir = os.path.join(os.path.dirname(os.path.dirname(sub["path"])), "extra_cu"); os.makedirs(old_dir, exist_ok=True)   # không để trong extra/ (sẽ bị nạp thành model)
                    shutil.copy(bak, os.path.join(old_dir, name.replace(".pt", f"_truoc_hoc_them_{time.strftime('%Y%m%d_%H%M%S')}.pt"))); set_det(trial)
                else:
                    shutil.copy(bak, sub["path"])
                os.remove(bak)
                extra[name] = dict(samples=len(sids), before=b, after=a2, swapped=ok)
            rec = dict(when=time.strftime("%Y-%m-%dT%H:%M:%S"), samples=len(ids), epochs=epochs,
                                     before=before, after=after, swapped=swapped, seconds=round(time.time() - t0), extra=extra)
            if dry:
                STATE["dry"] = rec
            else:
                m["history"].append(rec); _save_meta(m)
        except Exception as e:
            STATE["error"] = f"{type(e).__name__}: {e}"
        finally:
            STATE.update(training=False, stage="")

    threading.Thread(target=run, daemon=True).start()
    return status()
