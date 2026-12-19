package com.dnthach.fruitcount.ai;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import ai.onnxruntime.OrtException;

/**
 * Đếm quả ngay trên điện thoại — cùng các bước với máy chủ (backend/app/detector.py, Detector.image):
 * phóng to ảnh nhỏ, cắt ô ảnh lớn rồi gộp khung trùng; chạy song song model chính và model cà rốt;
 * ngưỡng tin cậy riêng từng loại quả; khi tự nhận diện thì quyết định ảnh là cà rốt hay quả khác;
 * vẽ viền sát củ cà rốt và bỏ khung đếm trùng.
 */
public final class Engine {
    public interface Progress {
        void on(int done, int total);
    }

    public static final Map<String, Float> DEFAULT_THR = new LinkedHashMap<>();

    static {
        DEFAULT_THR.put("cacao", 0.20f);
        DEFAULT_THR.put("dau", 0.20f);
        DEFAULT_THR.put("hong", 0.50f);
        DEFAULT_THR.put("carot", 0.30f);
    }

    public static final int IMGSZ = 1280, TILE = 640, BIG_IMGSZ = 640;
    public static final float IOU = 0.7f;

    public static final class Result {
        public final int width, height;
        public final List<Det> dets;
        public final long ms;
        public final boolean tiled;
        public final int passes;
        public final String model;

        Result(int width, int height, List<Det> dets, long ms, boolean tiled, int passes, String model) {
            this.width = width;
            this.height = height;
            this.dets = dets;
            this.ms = ms;
            this.tiled = tiled;
            this.passes = passes;
            this.model = model;
        }
    }

    private final List<FruitModel> models;
    private final Map<String, Float> thr;

    public Engine(List<FruitModel> models, Map<String, Float> thresholds) {
        this.models = models;
        this.thr = new LinkedHashMap<>(DEFAULT_THR);
        if (thresholds != null) this.thr.putAll(thresholds);
    }

    public List<FruitModel> models() {
        return models;
    }

    public float threshold(String crop) {
        Float t = thr.get(crop);
        return t == null ? 0.25f : t;
    }

    public float minThreshold() {
        float m = 1f;
        for (float v : thr.values()) m = Math.min(m, v);
        return m;
    }

    public String modelNames() {
        StringBuilder s = new StringBuilder();
        for (FruitModel m : models) s.append(s.length() > 0 ? ", " : "").append(m.key).append(".onnx");
        return s.toString();
    }

    /** Model dùng cho loại quả đã chọn; "auto" (hoặc không model nào có loại đó) → mọi model. */
    public List<FruitModel> modelsFor(String crop) {
        List<FruitModel> hit = new ArrayList<>();
        if (crop != null && !crop.isEmpty() && !"auto".equals(crop)) for (FruitModel m : models) if (m.crops.contains(crop)) hit.add(m);
        return hit.isEmpty() ? models : hit;
    }

    // ===================== kế hoạch chạy (để báo tiến độ) =====================

    private static final class Pass {
        final ImageSource img;
        final int x, y, w, h, imgsz;
        final List<FruitModel> subs;
        final boolean tilePart;

        Pass(ImageSource img, int x, int y, int w, int h, int imgsz, List<FruitModel> subs, boolean tilePart) {
            this.img = img;
            this.x = x;
            this.y = y;
            this.w = w;
            this.h = h;
            this.imgsz = imgsz;
            this.subs = subs;
            this.tilePart = tilePart;
        }
    }

    // ===================== ảnh =====================

    public Result image(ImageSource img, String crop, Progress progress) throws OrtException {
        return image(img, crop, progress, null, true);
    }

    /**
     * userConf: ngưỡng chung do người dùng chọn (null = ngưỡng riêng từng loại quả).
     * tiled: false = không phóng to / cắt ô, một lượt ở 960 (như tiled=off của máy chủ, nhanh hơn).
     */
    public Result image(ImageSource img, String crop, Progress progress, Float userConf, boolean tiled) throws OrtException {
        long t0 = System.currentTimeMillis();
        boolean auto = crop == null || crop.isEmpty() || "auto".equals(crop);
        String cropSel = auto ? null : crop;
        int w = img.width(), h = img.height();
        float conf = userConf != null ? userConf : minThreshold();
        List<FruitModel> subs = modelsFor(cropSel), small = new ArrayList<>(), big = new ArrayList<>();
        for (FruitModel m : subs) (m.big ? big : small).add(m);

        // --- kế hoạch: model quả nhỏ (phóng to ảnh nhỏ / cắt ô ảnh lớn), model quả to một lượt ở 640 ---
        List<Pass> plan = new ArrayList<>();
        float k = 1f;
        boolean useTiles = false;
        ImageSource smallImg = img;
        if (!small.isEmpty() && !tiled) {
            plan.add(new Pass(img, 0, 0, w, h, 960, small, false));
        } else if (!small.isEmpty()) {
            if (Math.max(w, h) < 1100) {
                k = Math.min(2f, 2200f / Math.max(w, h));
                smallImg = new ScaledSource(img, k);
                useTiles = true;
            } else {
                useTiles = Math.max(w, h) > 1.6 * TILE;
            }
            int sw = smallImg.width(), sh = smallImg.height();
            if (useTiles) {
                List<int[]> parts = Geo.tiles(sw, sh, TILE, 0.2);
                parts.add(new int[]{0, 0, sw, sh});
                for (int[] p : parts) {
                    int pw = p[2] - p[0], ph = p[3] - p[1];
                    plan.add(new Pass(smallImg, p[0], p[1], pw, ph, pw <= TILE ? TILE : IMGSZ, small, true));
                }
            } else {
                plan.add(new Pass(smallImg, 0, 0, sw, sh, IMGSZ, small, false));
            }
        }
        if (!big.isEmpty()) plan.add(new Pass(img, 0, 0, w, h, BIG_IMGSZ, big, false));
        int total = 0;
        for (Pass p : plan) total += p.subs.size();
        int done = 0;
        if (progress != null) progress.on(0, total);

        // --- chạy ---
        List<Det> smallRaw = new ArrayList<>(), bigRaw = new ArrayList<>();
        for (Pass p : plan) {
            for (FruitModel m : p.subs) {
                List<Det> ds = m.predict(p.img, p.x, p.y, p.w, p.h, p.imgsz, conf, IOU);
                if (m.big) {
                    bigRaw.addAll(ds);
                } else {
                    int sw = p.img.width(), sh = p.img.height();
                    for (Det d : ds) {
                        if (p.tilePart && p.w < sw) {
                            // khung chạm mép trong của ô (bị cắt dở) → bỏ, ô bên cạnh có khung đủ
                            float lx1 = d.x1 - p.x, ly1 = d.y1 - p.y, lx2 = d.x2 - p.x, ly2 = d.y2 - p.y;
                            boolean edge = (lx1 < 2 && p.x > 0) || (ly1 < 2 && p.y > 0)
                                    || (lx2 > p.w - 2 && p.x + p.w < sw) || (ly2 > p.h - 2 && p.y + p.h < sh);
                            if (edge) continue;
                        }
                        smallRaw.add(d);
                    }
                }
                done++;
                if (progress != null) progress.on(done, total);
            }
        }
        if (useTiles) smallRaw = Geo.merge(smallRaw, 0.5f, 0.8f);
        if (k != 1f) for (Det d : smallRaw) d.scale(1f / k);

        List<Det> all = new ArrayList<>(smallRaw);
        all.addAll(bigRaw);
        boolean mixed = auto && !big.isEmpty() && !small.isEmpty();
        if (!mixed) all = dedup(all);

        // --- loại quả, mức chín, ngưỡng riêng từng loại ---
        List<Det> kept = new ArrayList<>();
        for (Det d : all) {
            String[] info = Classes.parse(nameOf(d.cls));
            d.crop = cropSel != null && !info[0].equals(cropSel) ? cropSel : info[0];
            d.ripeness = info[1];
            if (d.score >= (userConf != null ? userConf : threshold(d.crop))) kept.add(d);
        }
        if (mixed) kept = arbitrate(kept, (float) w * h);

        // --- cà rốt: vẽ viền sát củ, bỏ khung đếm trùng ---
        List<Det> carrots = new ArrayList<>();
        for (Det d : kept) if ("carot".equals(d.crop) && d.poly == null) carrots.add(d);
        if (!carrots.isEmpty()) {
            List<float[]> polys;
            try {
                polys = Outline.outlines(img, carrots);
            } catch (RuntimeException e) {
                polys = null;
            }
            if (polys != null) {
                for (int i = 0; i < carrots.size(); i++) carrots.get(i).poly = polys.get(i);
                List<Det> ok = new ArrayList<>();
                for (Det d : carrots) if (d.poly != null) ok.add(d);
                if (!ok.isEmpty() && ok.size() < carrots.size()) {
                    Set<Det> dup = new HashSet<>();
                    for (Det d : carrots) {
                        if (d.poly != null) continue;
                        for (Det o : ok) if (Geo.ios(d, o) > 0.6f) {
                            dup.add(d);
                            break;
                        }
                    }
                    kept.removeAll(dup);
                }
            }
        }
        return new Result(w, h, kept, System.currentTimeMillis() - t0, useTiles, total, modelNames());
    }

    private String nameOf(int cls) {
        for (FruitModel m : models) if (cls / 100 == m.index) return m.name(cls);
        return "";
    }

    private boolean isBig(Det d) {
        for (FruitModel m : models) if (m.index == d.model) return m.big;
        return false;
    }

    /** Hai model khác nhau cùng khoanh một vật → chỉ giữ khung tự tin hơn. */
    static List<Det> dedup(List<Det> in) {
        Set<Integer> src = new HashSet<>();
        for (Det d : in) src.add(d.model);
        if (src.size() < 2) return in;
        List<Det> order = new ArrayList<>(in);
        Collections.sort(order, (a, b) -> Float.compare(b.score, a.score));
        Set<Det> drop = new HashSet<>();
        for (Det a : order) {
            if (drop.contains(a)) continue;
            for (Det b : order) {
                if (b == a || b.model == a.model || drop.contains(b)) continue;
                if (Geo.iou(a, b) > 0.5f || Geo.ios(a, b) > 0.6f) drop.add(b);
            }
        }
        List<Det> out = new ArrayList<>();
        for (Det d : in) if (!drop.contains(d)) out.add(d);
        return out;
    }

    /**
     * Tự nhận diện khi có cả model cà rốt: hai model hay khoanh nhầm sang nhau, nên quyết định cả ảnh
     * là ảnh cà rốt hay ảnh quả khác (chép Detector._arbitrate).
     */
    List<Det> arbitrate(List<Det> list, float area) {
        List<Integer> ci = new ArrayList<>(), mi = new ArrayList<>();
        for (int i = 0; i < list.size(); i++) (isBig(list.get(i)) ? ci : mi).add(i);
        if (ci.isEmpty() || mi.isEmpty()) return list;
        List<Integer> keepc = new ArrayList<>();
        boolean[] lost = new boolean[mi.size()];
        for (int c : ci) {
            Det dc = list.get(c);
            int smallInside = 0;
            float maxS = -1;
            boolean any = false;
            boolean[] K = new boolean[mi.size()];
            for (int a = 0; a < mi.size(); a++) {
                Det dm = list.get(mi.get(a));
                K[a] = Geo.ios(dm, dc) > 0.5f;
                if (K[a]) {
                    any = true;
                    maxS = Math.max(maxS, dm.score);
                    if (dm.area() < 0.25f * dc.area()) smallInside++;
                }
            }
            if (smallInside >= 3) continue;                     // "củ" chứa ≥3 quả nhỏ → là chùm quả khác
            if (any && maxS > dc.score + 0.35f) continue;       // model chính chắc chắn hơn hẳn
            keepc.add(c);
            for (int a = 0; a < mi.size(); a++) lost[a] |= K[a];
        }
        List<Det> mainList = new ArrayList<>();
        for (int i : mi) mainList.add(list.get(i));
        if (keepc.isEmpty()) return mainList;
        float sc = 0, sm = 0;
        for (int c : keepc) sc += list.get(c).score;
        for (int a = 0; a < mi.size(); a++) {
            Det dm = list.get(mi.get(a));
            boolean blob = dm.area() > 0.2f * area && dm.score < 0.7f;   // khung khổng lồ, kém tự tin: nền
            if (!lost[a] && !blob) sm += dm.score;
        }
        if (sc > 2 * sm) {
            List<Det> out = new ArrayList<>();
            for (int i = 0; i < list.size(); i++) if (keepc.contains(i)) out.add(list.get(i));
            return out;
        }
        return mainList;
    }

    // ===================== một khung hình video =====================

    /** Một lượt nhanh trên nguyên khung hình ở 640 (dùng cho video), đã lọc ngưỡng và gắn loại quả. */
    public List<Det> frame(ImageSource img, List<FruitModel> subs, String crop) throws OrtException {
        return frame(img, subs, crop, true);
    }

    /** mergeDup: gộp thêm khung trùng / nằm gọn trong khung khác (IoU ≥ 0,5 hoặc nằm gọn ≥ 0,8) như khi cắt ô. */
    public List<Det> frame(ImageSource img, List<FruitModel> subs, String crop, boolean mergeDup) throws OrtException {
        boolean auto = crop == null || crop.isEmpty() || "auto".equals(crop);
        float conf = minThreshold();
        List<Det> all = new ArrayList<>();
        for (FruitModel m : subs) all.addAll(m.predict(img, 0, 0, img.width(), img.height(), BIG_IMGSZ, conf, IOU));
        all = dedup(all);
        List<Det> kept = new ArrayList<>();
        for (Det d : all) {
            String[] info = Classes.parse(nameOf(d.cls));
            d.crop = !auto && !info[0].equals(crop) ? crop : info[0];
            d.ripeness = info[1];
            if (d.score >= threshold(d.crop)) kept.add(d);
        }
        return mergeDup ? Geo.merge(kept, 0.5f, 0.8f) : kept;
    }
}
