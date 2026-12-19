package com.dnthach.fruitcount.net;

import android.graphics.PointF;
import android.graphics.RectF;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Kết quả đếm của một ảnh (kích thước ảnh + danh sách quả). */
public class AnalyzeResult {
    public final int width;
    public final int height;
    public final long ms;
    public final String model;
    /** Khung vẽ trên ảnh (với video: các quả thấy trong khung hình đại diện). */
    public final List<Detection> items;
    /** Video: mỗi quả theo dõi được (đếm một lần); null với ảnh. */
    public List<Detection> counted;
    /** "device" = AI chạy ngay trên điện thoại, "server" = máy chủ trên laptop. */
    public String engine = "server";
    public int frames, rawIds, passes;
    public double fps;
    public long durationMs;

    public AnalyzeResult(int width, int height, long ms, String model, List<Detection> items) {
        this.width = width;
        this.height = height;
        this.ms = ms;
        this.model = model == null ? "" : model;
        this.items = items;
    }

    /** Đọc JSON máy chủ trả về (/api/analyze/image). */
    public static AnalyzeResult fromServer(JSONObject o) {
        List<Detection> items = new ArrayList<>();
        JSONArray arr = o.optJSONArray("detections");
        if (arr != null) {
            for (int i = 0; i < arr.length(); i++) {
                JSONObject d = arr.optJSONObject(i);
                if (d == null) continue;
                JSONArray b = d.optJSONArray("box");
                if (b == null || b.length() < 4) continue;
                List<PointF> poly = null;
                JSONArray pa = d.optJSONArray("poly");
                if (pa != null && pa.length() >= 3) {
                    poly = new ArrayList<>();
                    for (int k = 0; k < pa.length(); k++) {
                        JSONArray xy = pa.optJSONArray(k);
                        if (xy != null && xy.length() >= 2) poly.add(new PointF((float) xy.optDouble(0), (float) xy.optDouble(1)));
                    }
                }
                RectF box = new RectF((float) b.optDouble(0), (float) b.optDouble(1), (float) b.optDouble(2), (float) b.optDouble(3));
                items.add(new Detection(items.size() + 1, box, (float) d.optDouble("conf", 0),
                        d.optString("crop"), d.optString("ripeness"), poly));
            }
        }
        return new AnalyzeResult(o.optInt("width"), o.optInt("height"), o.optLong("ms"), o.optString("model"), items);
    }

    /** Kết quả của bộ đếm chạy trên điện thoại (ảnh). */
    public static AnalyzeResult fromEngine(com.dnthach.fruitcount.ai.Engine.Result r) {
        List<Detection> items = new ArrayList<>();
        for (com.dnthach.fruitcount.ai.Det d : r.dets) items.add(toDetection(items.size() + 1, d));
        AnalyzeResult a = new AnalyzeResult(r.width, r.height, r.ms, r.model, items);
        a.engine = "device";
        a.passes = r.passes;
        return a;
    }

    /** Kết quả video đếm trên điện thoại: khung hình đại diện + danh sách quả đã theo dõi. */
    public static AnalyzeResult fromVideo(com.dnthach.fruitcount.ai.VideoAnalyzer.Out o) {
        List<Detection> items = new ArrayList<>();
        for (com.dnthach.fruitcount.ai.Det d : o.keyDets) items.add(toDetection(items.size() + 1, d));
        List<Detection> counted = new ArrayList<>();
        for (com.dnthach.fruitcount.ai.Tracker.Track t : o.tracks) {
            String[] lab = t.label();
            com.dnthach.fruitcount.ai.Det l = t.last;
            Detection d = new Detection(t.id, new RectF(l.x1, l.y1, l.x2, l.y2), t.bestScore, lab[0], lab[1], null);
            counted.add(d);
        }
        // khung vẽ theo khung hình đại diện (đã thu nhỏ), không theo kích thước video gốc
        int kw = o.keyframe != null ? o.keyframe.getWidth() : o.width, kh = o.keyframe != null ? o.keyframe.getHeight() : o.height;
        AnalyzeResult a = new AnalyzeResult(kw, kh, o.ms, o.model, items);
        a.counted = counted;
        a.engine = "device";
        a.frames = o.frames;
        a.rawIds = o.rawIds;
        a.fps = o.fps;
        a.durationMs = o.durationMs;
        return a;
    }

    private static Detection toDetection(int id, com.dnthach.fruitcount.ai.Det d) {
        List<PointF> poly = null;
        if (d.poly != null && d.poly.length >= 6) {
            poly = new ArrayList<>();
            for (int i = 0; i + 1 < d.poly.length; i += 2) poly.add(new PointF(d.poly[i], d.poly[i + 1]));
        }
        return new Detection(id, new RectF(d.x1, d.y1, d.x2, d.y2), d.score, d.crop, d.ripeness, poly);
    }

    public boolean isVideo() {
        return counted != null;
    }

    /** Danh sách dùng để đếm: video → các quả đã theo dõi, ảnh → các khung. */
    public List<Detection> countList() {
        return counted != null ? counted : items;
    }

    public int total() {
        return countList().size();
    }

    /** Các loại quả có trong kết quả (theo thứ tự xuất hiện). */
    public List<String> crops() {
        Set<String> s = new LinkedHashSet<>();
        for (Detection d : countList()) if (!d.crop.isEmpty()) s.add(d.crop);
        return new ArrayList<>(s);
    }

    public int count(String ripeness) {
        int n = 0;
        for (Detection d : countList()) if (ripeness.equals(d.ripeness)) n++;
        return n;
    }

    /** Đánh số trái → phải, trên → dưới (giống bản web). Trả id → số thứ tự. */
    public Map<Integer, Integer> numbering() {
        List<Detection> list = new ArrayList<>(items);
        float sum = 0;
        for (Detection d : list) sum += d.box.height();
        final float rowH = Math.max(1f, list.isEmpty() ? 1f : sum / list.size()) * 0.6f;
        Collections.sort(list, (a, b) -> {
            int ra = (int) (a.box.centerY() / rowH), rb = (int) (b.box.centerY() / rowH);
            return ra != rb ? Integer.compare(ra, rb) : Float.compare(a.box.centerX(), b.box.centerX());
        });
        Map<Integer, Integer> map = new HashMap<>();
        for (int i = 0; i < list.size(); i++) map.put(list.get(i).id, i + 1);
        return map;
    }
}
