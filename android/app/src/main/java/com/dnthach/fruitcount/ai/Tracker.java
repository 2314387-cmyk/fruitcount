package com.dnthach.fruitcount.ai;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Theo dõi quả qua các khung hình video để mỗi quả chỉ đếm một lần (bản gọn của BoT-SORT/ByteTrack trên máy chủ):
 * ước lượng camera dịch chuyển bao nhiêu giữa hai khung, dự đoán vị trí mới của từng quả, ghép khung theo IoU
 * và khoảng cách tâm, quả nào xuất hiện đủ số khung thì được đếm; loại quả / mức chín lấy theo đa số phiếu.
 */
public final class Tracker {
    public static final class Track {
        public final int id;
        public Det last;
        float vx, vy;
        public int hits, misses, firstFrame, lastFrame, bestFrame, cls;
        public float bestScore;
        public float[] bestBox;
        final Map<String, Float> votes = new LinkedHashMap<>();

        Track(int id, Det d, int frame) {
            this.id = id;
            this.last = d.copy();
            this.hits = 1;
            this.firstFrame = frame;
            this.lastFrame = frame;
            this.bestFrame = frame;
            this.bestScore = d.score;
            this.bestBox = new float[]{d.x1, d.y1, d.x2, d.y2};
            this.cls = d.cls;
            vote(d);
        }

        void vote(Det d) {
            String k = d.crop + "|" + d.ripeness;
            Float v = votes.get(k);
            votes.put(k, (v == null ? 0f : v) + d.score);
        }

        /** {loại quả, mức chín, tỉ lệ phiếu}. */
        public String[] label() {
            String best = null;
            float bv = -1, sum = 0;
            for (Map.Entry<String, Float> e : votes.entrySet()) {
                sum += e.getValue();
                if (e.getValue() > bv) {
                    bv = e.getValue();
                    best = e.getKey();
                }
            }
            String[] p = best == null ? new String[]{"", "chua_ro"} : best.split("\\|", -1);
            return new String[]{p[0], p[1], String.valueOf(sum > 0 ? bv / sum : 0)};
        }
    }

    private final List<Track> active = new ArrayList<>(), all = new ArrayList<>();
    private final int maxMiss;
    private int nextId = 1;
    public int frames;

    public Tracker(int maxMiss) {
        this.maxMiss = maxMiss;
    }

    /** Ghép các khung của một khung hình với các quả đang theo dõi. Trả mã quả cho từng khung (cùng thứ tự). */
    public int[] update(List<Det> dets, int frame) {
        frames++;
        int n = dets.size(), m = active.size();
        int[] ids = new int[n];
        // vị trí dự đoán = vị trí cũ + vận tốc riêng
        float[][] pred = new float[m][];
        for (int t = 0; t < m; t++) {
            Track tr = active.get(t);
            pred[t] = new float[]{tr.last.x1 + tr.vx, tr.last.y1 + tr.vy, tr.last.x2 + tr.vx, tr.last.y2 + tr.vy};
        }
        // camera dịch chuyển: trung vị độ lệch từ mỗi khung tới quả gần nhất
        if (m > 0 && n > 0) {
            List<Float> dxs = new ArrayList<>(), dys = new ArrayList<>();
            for (Det d : dets) {
                float bestD = Float.MAX_VALUE, bx = 0, by = 0;
                for (float[] p : pred) {
                    float pcx = (p[0] + p[2]) / 2, pcy = (p[1] + p[3]) / 2;
                    float size = Math.max(p[2] - p[0], p[3] - p[1]);
                    float dd = (float) Math.hypot(d.cx() - pcx, d.cy() - pcy);
                    if (dd < bestD && dd < 2.5f * size) {
                        bestD = dd;
                        bx = d.cx() - pcx;
                        by = d.cy() - pcy;
                    }
                }
                if (bestD < Float.MAX_VALUE) {
                    dxs.add(bx);
                    dys.add(by);
                }
            }
            if (dxs.size() >= 2) {
                float gx = median(dxs), gy = median(dys);
                for (float[] p : pred) {
                    p[0] += gx;
                    p[2] += gx;
                    p[1] += gy;
                    p[3] += gy;
                }
            }
        }
        // ghép: IoU trước, sau đó khoảng cách tâm (quả nhỏ dịch nhanh có thể không còn chồng lên nhau)
        List<float[]> pairs = new ArrayList<>();
        for (int t = 0; t < m; t++) {
            float[] p = pred[t];
            Det pd = new Det(p[0], p[1], p[2], p[3], 0, 0, 0);
            float size = Math.max(pd.w(), pd.h());
            for (int i = 0; i < n; i++) {
                Det d = dets.get(i);
                float iou = Geo.iou(pd, d);
                float dist = (float) Math.hypot(d.cx() - pd.cx(), d.cy() - pd.cy()) / Math.max(1f, Math.max(size, Math.max(d.w(), d.h())));
                float ratio = Math.max(d.area(), pd.area()) / Math.max(1f, Math.min(d.area(), pd.area()));
                if (ratio > 4f) continue;
                float cost;
                if (iou >= 0.2f) cost = 1f - iou;
                else if (dist < 0.6f) cost = 0.8f + dist / 3f;
                else continue;
                pairs.add(new float[]{cost, t, i});
            }
        }
        Collections.sort(pairs, (a, b) -> Float.compare(a[0], b[0]));
        boolean[] tUsed = new boolean[m], dUsed = new boolean[n];
        for (float[] pr : pairs) {
            int t = (int) pr[1], i = (int) pr[2];
            if (tUsed[t] || dUsed[i]) continue;
            tUsed[t] = true;
            dUsed[i] = true;
            Track tr = active.get(t);
            Det d = dets.get(i);
            float nvx = d.cx() - tr.last.cx(), nvy = d.cy() - tr.last.cy();
            tr.vx = 0.5f * tr.vx + 0.5f * nvx;
            tr.vy = 0.5f * tr.vy + 0.5f * nvy;
            tr.last = d.copy();
            tr.hits++;
            tr.misses = 0;
            tr.vote(d);
            tr.lastFrame = frame;
            if (d.score > tr.bestScore) {
                tr.bestScore = d.score;
                tr.bestFrame = frame;
                tr.bestBox = new float[]{d.x1, d.y1, d.x2, d.y2};
                tr.cls = d.cls;
            }
            ids[i] = tr.id;
        }
        List<Track> keep = new ArrayList<>();
        for (int t = 0; t < m; t++) {
            Track tr = active.get(t);
            if (!tUsed[t]) {
                tr.misses++;
                float[] p = pred[t];
                tr.last.x1 = p[0];
                tr.last.y1 = p[1];
                tr.last.x2 = p[2];
                tr.last.y2 = p[3];
            }
            if (tr.misses <= maxMiss) keep.add(tr);
        }
        active.clear();
        active.addAll(keep);
        for (int i = 0; i < n; i++) {
            if (dUsed[i]) continue;
            Track tr = new Track(nextId++, dets.get(i), frame);
            active.add(tr);
            all.add(tr);
            ids[i] = tr.id;
        }
        return ids;
    }

    /** Các quả được đếm: xuất hiện ít nhất minHits khung. */
    public List<Track> counted(int minHits) {
        List<Track> out = new ArrayList<>();
        for (Track t : all) if (t.hits >= minHits) out.add(t);
        return out;
    }

    public int rawIds() {
        return all.size();
    }

    private static float median(List<Float> v) {
        float[] a = new float[v.size()];
        for (int i = 0; i < a.length; i++) a[i] = v.get(i);
        Arrays.sort(a);
        return a.length % 2 == 1 ? a[a.length / 2] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2f;
    }
}
