"""Suy luận theo ô (tiling) cho ảnh đông quả: cắt ảnh thành các ô chồng lấn,
dự đoán từng ô, gộp lại và loại trùng. Giúp bắt được quả nhỏ ở cảnh 40–150 quả."""
import numpy as np


def tiles(w, h, size=640, overlap=0.2):
    step = int(size * (1 - overlap))
    xs = list(range(0, max(w - size, 0) + 1, step)) or [0]
    ys = list(range(0, max(h - size, 0) + 1, step)) or [0]
    if xs[-1] + size < w: xs.append(w - size)
    if ys[-1] + size < h: ys.append(h - size)
    return [(max(x, 0), max(y, 0), min(x + size, w), min(y + size, h)) for y in ys for x in xs]


def iou_matrix(a, b):
    x1 = np.maximum(a[:, None, 0], b[None, :, 0]); y1 = np.maximum(a[:, None, 1], b[None, :, 1])
    x2 = np.minimum(a[:, None, 2], b[None, :, 2]); y2 = np.minimum(a[:, None, 3], b[None, :, 3])
    inter = np.clip(x2 - x1, 0, None) * np.clip(y2 - y1, 0, None)
    area = lambda r: (r[:, 2] - r[:, 0]) * (r[:, 3] - r[:, 1])
    return inter / (area(a)[:, None] + area(b)[None, :] - inter + 1e-9)


def ios_matrix(a, b):
    """giao / diện tích khung nhỏ hơn — bắt trường hợp quả bị cắt đôi ở mép ô"""
    x1 = np.maximum(a[:, None, 0], b[None, :, 0]); y1 = np.maximum(a[:, None, 1], b[None, :, 1])
    x2 = np.minimum(a[:, None, 2], b[None, :, 2]); y2 = np.minimum(a[:, None, 3], b[None, :, 3])
    inter = np.clip(x2 - x1, 0, None) * np.clip(y2 - y1, 0, None)
    area = lambda r: (r[:, 2] - r[:, 0]) * (r[:, 3] - r[:, 1])
    return inter / (np.minimum(area(a)[:, None], area(b)[None, :]) + 1e-9)


def merge(boxes, scores, iou_th=0.5, ios_th=0.8):
    """NMS không phân lớp (một quả chỉ được đếm một lần dù model phân vân giữa 2 lớp)."""
    if len(boxes) == 0:
        return []
    boxes = np.asarray(boxes, float); order = np.argsort(-np.asarray(scores)); keep = []
    while len(order):
        i = order[0]; keep.append(i)
        if len(order) == 1: break
        rest = order[1:]
        iou = iou_matrix(boxes[[i]], boxes[rest])[0]; ios = ios_matrix(boxes[[i]], boxes[rest])[0]
        order = rest[(iou < iou_th) & (ios < ios_th)]
    return keep
