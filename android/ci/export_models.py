"""Xuất model YOLO (.pt) sang ONNX để app Android tự đếm khi không có mạng.

- best.pt (ca cao, hồng, dâu) -> main.onnx ; extra/carot.pt -> carot.onnx
- Trọng số lưu dạng float16 (file nhỏ một nửa), lúc chạy ONNX Runtime đổi lại float32 nên kết quả gần như y hệt.
- Ghi models.json (tên lớp, cỡ ảnh, ngưỡng) và ref.json: kết quả của máy chủ trên ảnh thử, để kiểm tra bản Java.
"""
import json, os, shutil, sys, time, glob
import numpy as np
import onnx
from onnx import numpy_helper, helper, TensorProto

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
W = os.path.join(ROOT, "backend", "weights")
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "out_models")
os.makedirs(OUT, exist_ok=True)


def to_fp16_storage(src, dst):
    m = onnx.load(src)
    g = m.graph
    keep, casts, add = [], [], []
    for init in g.initializer:
        if init.data_type == TensorProto.FLOAT:
            arr = numpy_helper.to_array(init)
            if arr.size >= 64:
                h = numpy_helper.from_array(arr.astype(np.float16), init.name + "__fp16")
                add.append(h)
                casts.append(helper.make_node("Cast", [h.name], [init.name], to=TensorProto.FLOAT, name=init.name + "__cast"))
                continue
        keep.append(init)
    del g.initializer[:]
    g.initializer.extend(keep + add)
    nodes = list(g.node)
    del g.node[:]
    g.node.extend(casts + nodes)
    onnx.checker.check_model(m)
    onnx.save(m, dst)


def main():
    from ultralytics import YOLO
    import onnxruntime as ort
    models = [("main", os.path.join(W, "best.pt"))] + [
        (os.path.splitext(os.path.basename(p))[0], p) for p in sorted(glob.glob(os.path.join(W, "extra", "*.pt")))]
    meta = {"models": [], "thresholds": json.load(open(os.path.join(W, "thresholds.json"), encoding="utf-8"))}
    for key, pt in models:
        y = YOLO(pt)
        names = {int(k): v for k, v in y.names.items()}
        f = y.export(format="onnx", dynamic=True, simplify=True, opset=17, imgsz=640)
        dst = os.path.join(OUT, key + ".onnx")
        to_fp16_storage(f, dst)
        # so sánh bản float16 với bản gốc
        x = np.random.RandomState(0).rand(1, 3, 640, 640).astype(np.float32)
        a = ort.InferenceSession(f, providers=["CPUExecutionProvider"])
        b = ort.InferenceSession(dst, providers=["CPUExecutionProvider"])
        oa = a.run(None, {a.get_inputs()[0].name: x})[0]
        ob = b.run(None, {b.get_inputs()[0].name: x})[0]
        crops = sorted({n.split("_")[0] for n in names.values()})
        info = dict(key=key, file=key + ".onnx", names=names, crops=crops, big=crops == ["carot"],
                    input=a.get_inputs()[0].name, output_shape=list(oa.shape),
                    size_mb=round(os.path.getsize(dst) / 1e6, 1), fp32_mb=round(os.path.getsize(f) / 1e6, 1),
                    max_diff=float(np.abs(oa - ob).max()))
        print(json.dumps(info, ensure_ascii=False))
        meta["models"].append(info)
    json.dump(meta, open(os.path.join(OUT, "models.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)

    # kết quả của máy chủ (backend/app/detector.py) trên ảnh thử
    sys.path.insert(0, os.path.join(ROOT, "backend"))
    import cv2
    from app.detector import Detector
    det = Detector()
    ref = {}
    for p in sorted(glob.glob(os.path.join(ROOT, "android", "testdata", "*.jpg"))):
        img = cv2.imread(p)
        name = os.path.basename(p)
        ref[name] = {}
        for crop in [None, "cacao", "hong", "dau", "carot"]:
            t0 = time.time()
            r = det.image(img, crop=crop)
            cnt = {}
            for d in r["detections"]:
                k = d["crop"] + "_" + d["ripeness"]
                cnt[k] = cnt.get(k, 0) + 1
            ref[name][crop or "auto"] = dict(total=len(r["detections"]), counts=cnt, tiled=r["tiled"],
                                             ms=round((time.time() - t0) * 1000),
                                             boxes=[[*d["box"], round(d["conf"], 3), d["crop"], d["ripeness"]] for d in r["detections"]])
            print(name, crop, len(r["detections"]), cnt)
    json.dump(ref, open(os.path.join(OUT, "ref.json"), "w", encoding="utf-8"), ensure_ascii=False)


if __name__ == "__main__":
    main()
