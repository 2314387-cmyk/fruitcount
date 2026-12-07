"""FruitCount API — đếm và phân loại độ chín ca cao, hồng giòn, dâu tây.

Chạy:  uvicorn app.main:app --reload --port 8000
Tài liệu API tự sinh: http://localhost:8000/docs
"""
import os, tempfile, uuid
import numpy as np, cv2
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(title="FruitCount API", version="1.0")
app.add_middleware(CORSMiddleware, allow_origins=os.getenv("CORS", "*").split(","),
                   allow_methods=["*"], allow_headers=["*"])
_det, _err = None, None
MAX_MB = int(os.getenv("MAX_UPLOAD_MB", "200"))


def det():
    global _det, _err
    if _det is None and _err is None:
        try:
            from .detector import Detector
            _det = Detector()
        except Exception as e:     # chưa có file trọng số
            _err = f"{type(e).__name__}: {e}"
    if _det is None:
        raise HTTPException(503, f"Chưa nạp được model. Đặt file best.pt vào backend/weights/ rồi khởi động lại. ({_err})")
    return _det


@app.get("/api/health")
def health():
    try:
        d = det(); return dict(ok=True, model=os.path.basename(d.path), task=d.task, classes=len(d.names))
    except HTTPException as e:
        return dict(ok=False, detail=e.detail)


@app.get("/api/classes")
def classes():
    return det().classes()


async def _read(f: UploadFile):
    data = await f.read()
    if len(data) > MAX_MB * 1024 * 1024:
        raise HTTPException(413, f"Tệp lớn hơn {MAX_MB} MB.")
    return data


def _conf(v: str):
    """'auto' hoặc rỗng → ngưỡng riêng từng loại quả; số → ngưỡng chung."""
    try: return None if v in ("", "auto", None) else max(0.01, min(0.99, float(v)))
    except ValueError: raise HTTPException(400, "conf phải là 'auto' hoặc số từ 0 đến 1")


def _crop(v: str):
    if v in ("", "auto", None): return None
    if v not in ("cacao", "hong", "dau"): raise HTTPException(400, "crop phải là auto, cacao, hong hoặc dau")
    return v


@app.post("/api/analyze/image")
async def analyze_image(file: UploadFile = File(...), conf: str = Form("auto"),
                        tiled: str = Form("auto"), imgsz: int = Form(1280), crop: str = Form("auto")):
    img = cv2.imdecode(np.frombuffer(await _read(file), np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        raise HTTPException(400, "Không đọc được ảnh. Hãy dùng JPG hoặc PNG.")
    t = {"auto": "auto", "on": True, "off": False}.get(tiled, "auto")
    return det().image(img, conf=_conf(conf), imgsz=imgsz, tiled=t, crop=_crop(crop))


# ---------- Video chạy nền: trả mã công việc ngay, web hỏi tiến độ mỗi giây ----------
import threading
JOBS = {}


@app.post("/api/video/start")
async def video_start(file: UploadFile = File(...), conf: str = Form("auto"), tracker: str = Form("bytetrack"),
                      stride: int = Form(0), min_hits: int = Form(3), line: str = Form(""), imgsz: int = Form(640), crop: str = Form("auto")):
    if tracker not in ("botsort", "bytetrack"): raise HTTPException(400, "tracker phải là botsort hoặc bytetrack")
    ln = None
    if line: a, _, p = line.partition(":"); ln = (a, float(p))
    d = det(); c = _conf(conf); cr = _crop(crop)
    suffix = os.path.splitext(file.filename or "")[1] or ".mp4"
    path = os.path.join(tempfile.gettempdir(), f"{uuid.uuid4().hex}{suffix}")
    open(path, "wb").write(await _read(file))
    jid = uuid.uuid4().hex[:12]; JOBS[jid] = dict(status="run", progress=dict(frac=0, count=0))
    for old in [k for k, v in JOBS.items() if v["status"] != "run" and k != jid][:-20]: JOBS.pop(old, None)   # giữ tối đa ~20 kết quả cũ

    def work():
        try:
            r = d.video(path, conf=c, imgsz=imgsz, tracker=tracker, stride=max(0, stride), min_hits=max(1, min_hits), line=ln, crop=cr,
                        progress=lambda p: JOBS[jid].update(progress=p))
            JOBS[jid].update(status="done", result=r, progress=dict(frac=1, count=len(r["tracks"])))
        except Exception as e:
            JOBS[jid].update(status="err", error=f"{type(e).__name__}: {e}")
        finally:
            try: os.remove(path)
            except OSError: pass
    threading.Thread(target=work, daemon=True).start()
    return dict(job=jid)


@app.get("/api/video/{jid}")
def video_status(jid: str):
    j = JOBS.get(jid)
    if not j: raise HTTPException(404, "Không tìm thấy công việc (máy chủ có thể vừa khởi động lại).")
    return j


@app.post("/api/analyze/video")
async def analyze_video(file: UploadFile = File(...), conf: str = Form("auto"),
                        tracker: str = Form("botsort"), stride: int = Form(0),
                        min_hits: int = Form(3), line: str = Form(""), imgsz: int = Form(640), crop: str = Form("auto")):
    if tracker not in ("botsort", "bytetrack"):
        raise HTTPException(400, "tracker phải là botsort hoặc bytetrack")
    ln = None
    if line:   # dạng "y:0.5" hoặc "x:0.5"
        a, _, p = line.partition(":"); ln = (a, float(p))
    suffix = os.path.splitext(file.filename or "")[1] or ".mp4"
    path = os.path.join(tempfile.gettempdir(), f"{uuid.uuid4().hex}{suffix}")
    open(path, "wb").write(await _read(file))
    try:
        return det().video(path, conf=_conf(conf), imgsz=imgsz, tracker=tracker, stride=max(0, stride),
                           min_hits=max(1, min_hits), line=ln, crop=_crop(crop))
    finally:
        os.remove(path)


@app.get("/api/thresholds")
def thresholds():
    return det().thr


# ---------- Phục vụ luôn giao diện web: chỉ cần mở http://localhost:8000 ----------
# (đặt cuối file để mọi đường dẫn /api/... ở trên được ưu tiên)
from fastapi.staticfiles import StaticFiles
_WEB = os.path.join(os.path.dirname(__file__), "..", "..", "frontend")
if os.path.isdir(_WEB):
    app.mount("/", StaticFiles(directory=_WEB, html=True), name="web")
