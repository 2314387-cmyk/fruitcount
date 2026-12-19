package com.dnthach.fruitcount.ai;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/** Hình học khung: IoU, chia ô ảnh, gộp khung trùng — chép đúng backend/app/tiling.py. */
public final class Geo {
    private Geo() {
    }

    private static float inter(Det a, Det b) {
        float w = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1);
        float h = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1);
        return w <= 0 || h <= 0 ? 0f : w * h;
    }

    public static float iou(Det a, Det b) {
        float i = inter(a, b);
        return i / (a.area() + b.area() - i + 1e-9f);
    }

    /** Phần giao chia cho khung nhỏ hơn: gần 1 nghĩa là khung này nằm gọn trong khung kia. */
    public static float ios(Det a, Det b) {
        return inter(a, b) / (Math.min(a.area(), b.area()) + 1e-9f);
    }

    /** Các ô vuông size×size phủ ảnh, chồng nhau một phần (overlap). Trả [x1, y1, x2, y2]. */
    public static List<int[]> tiles(int w, int h, int size, double overlap) {
        int step = (int) (size * (1 - overlap));
        List<Integer> xs = new ArrayList<>(), ys = new ArrayList<>();
        for (int x = 0; x <= Math.max(w - size, 0); x += step) xs.add(x);
        for (int y = 0; y <= Math.max(h - size, 0); y += step) ys.add(y);
        if (xs.isEmpty()) xs.add(0);
        if (ys.isEmpty()) ys.add(0);
        if (xs.get(xs.size() - 1) + size < w) xs.add(w - size);
        if (ys.get(ys.size() - 1) + size < h) ys.add(h - size);
        List<int[]> out = new ArrayList<>();
        for (int y : ys) for (int x : xs) out.add(new int[]{Math.max(x, 0), Math.max(y, 0), Math.min(x + size, w), Math.min(y + size, h)});
        return out;
    }

    private static List<Det> byScore(List<Det> in) {
        List<Det> s = new ArrayList<>(in);
        Collections.sort(s, (a, b) -> Float.compare(b.score, a.score));
        return s;
    }

    /** Gộp khung trùng giữa các ô: giữ khung điểm cao, bỏ khung có IoU ≥ iouTh hoặc nằm gọn ≥ iosTh. */
    public static List<Det> merge(List<Det> boxes, float iouTh, float iosTh) {
        List<Det> order = byScore(boxes), keep = new ArrayList<>();
        boolean[] gone = new boolean[order.size()];
        for (int i = 0; i < order.size(); i++) {
            if (gone[i]) continue;
            Det a = order.get(i);
            keep.add(a);
            for (int j = i + 1; j < order.size(); j++) {
                if (gone[j]) continue;
                Det b = order.get(j);
                if (iou(a, b) >= iouTh || ios(a, b) >= iosTh) gone[j] = true;
            }
        }
        return keep;
    }

    /** NMS gộp mọi lớp (agnostic) như Ultralytics: bỏ khung có IoU > iouTh với khung điểm cao hơn. */
    public static List<Det> nms(List<Det> boxes, float iouTh, int maxDet) {
        List<Det> order = byScore(boxes), keep = new ArrayList<>();
        boolean[] gone = new boolean[order.size()];
        for (int i = 0; i < order.size() && keep.size() < maxDet; i++) {
            if (gone[i]) continue;
            Det a = order.get(i);
            keep.add(a);
            for (int j = i + 1; j < order.size(); j++) {
                if (!gone[j] && iou(a, order.get(j)) > iouTh) gone[j] = true;
            }
        }
        return keep;
    }
}
