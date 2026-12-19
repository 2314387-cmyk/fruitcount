package com.dnthach.fruitcount.data;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.PointF;
import android.graphics.RectF;
import android.util.Base64;

import com.dnthach.fruitcount.net.AnalyzeResult;
import com.dnthach.fruitcount.net.Detection;
import com.google.firebase.firestore.DocumentSnapshot;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Một lần phân tích lưu trên Firestore: users/{uid}/analyses/{id}.
 * Cùng cấu trúc với bản web (frontend/js/pages/analyze.js → persist), nên lần đếm từ app hiện trên web và ngược lại.
 */
public class Analysis {
    public String id;
    public String createdAt;
    public String fileName;
    public String kind;
    public String plotId;
    public String farmId;
    public String cropMode;
    public String model;
    public String source;
    public String deletedAt;
    public int total;
    public int ripe;
    public int unripe;
    public int bad;
    public double yieldG;
    public String thumb;
    public int thumbW;
    public int thumbH;
    public List<String> crops = new ArrayList<>();
    public List<Map<String, Object>> dets = new ArrayList<>();
    public List<Map<String, Object>> tracks = new ArrayList<>();
    /** "device" nếu đếm ngay trên điện thoại (offline), "server" nếu máy chủ đếm. */
    public String engine;
    public int frames;
    /** Đã lưu trên máy nhưng chưa đồng bộ lên Firebase (đang offline). */
    public boolean pending;

    @SuppressWarnings("unchecked")
    public static Analysis from(DocumentSnapshot d) {
        if (d == null || !d.exists()) return null;
        Analysis a = new Analysis();
        a.id = d.getString("id") != null ? d.getString("id") : d.getId();
        a.createdAt = str(d.get("createdAt"));
        a.fileName = str(d.get("fileName"));
        a.kind = str(d.get("kind"));
        a.plotId = str(d.get("plotId"));
        a.farmId = str(d.get("farmId"));
        a.cropMode = str(d.get("cropMode"));
        a.model = str(d.get("model"));
        a.source = str(d.get("source"));
        a.deletedAt = d.get("deletedAt") == null ? null : str(d.get("deletedAt"));
        a.total = (int) num(d.get("total"));
        a.ripe = (int) num(d.get("ripe"));
        a.yieldG = num(d.get("yieldG"));
        a.thumb = str(d.get("thumb"));
        a.thumbW = (int) num(d.get("thumbW"));
        a.thumbH = (int) num(d.get("thumbH"));
        a.engine = str(d.get("engine"));
        a.pending = d.getMetadata().hasPendingWrites();
        Object video = d.get("video");
        if (video instanceof Map) a.frames = (int) num(((Map<String, Object>) video).get("frames"));
        Object tr = d.get("tracks");
        if (tr instanceof List) {
            for (Object o : (List<Object>) tr) if (o instanceof Map) a.tracks.add((Map<String, Object>) o);
        }
        Object sum = d.get("summary");
        if (sum instanceof Map) {
            for (Map.Entry<String, Object> e : ((Map<String, Object>) sum).entrySet()) {
                a.crops.add(e.getKey());
                if (e.getValue() instanceof Map) {
                    Map<String, Object> s = (Map<String, Object>) e.getValue();
                    a.unripe += (int) num(s.get("chua_chin"));
                    a.bad += (int) num(s.get("hong"));
                }
            }
        }
        Object dets = d.get("dets");
        if (dets instanceof List) {
            for (Object o : (List<Object>) dets) if (o instanceof Map) a.dets.add((Map<String, Object>) o);
        }
        return a;
    }

    public boolean isVideo() {
        return "video".equals(kind);
    }

    /** Loại quả chính (để ghi "quả" hay "củ"). */
    public String mainCrop() {
        return crops.size() == 1 ? crops.get(0) : (cropMode != null && !cropMode.equals("auto") ? cropMode : "");
    }

    /** Ảnh thu nhỏ (data URL JPEG) → Bitmap. */
    public Bitmap thumbBitmap() {
        if (thumb == null) return null;
        int i = thumb.indexOf("base64,");
        if (i < 0) return null;
        try {
            byte[] b = Base64.decode(thumb.substring(i + 7), Base64.DEFAULT);
            return BitmapFactory.decodeByteArray(b, 0, b.length);
        } catch (Exception e) {
            return null;
        }
    }

    /** Dựng lại kết quả để vẽ trên ảnh thu nhỏ (toạ độ dets đã theo ảnh thu nhỏ). */
    public AnalyzeResult toResult(int imgW, int imgH) {
        List<Detection> items = new ArrayList<>();
        for (Map<String, Object> m : dets) {
            List<PointF> poly = null;
            Object p = m.get("poly");
            if (p instanceof List && ((List<?>) p).size() >= 6) {
                List<?> flat = (List<?>) p;
                poly = new ArrayList<>();
                for (int k = 0; k + 1 < flat.size(); k += 2) poly.add(new PointF((float) num(flat.get(k)), (float) num(flat.get(k + 1))));
            }
            RectF box = new RectF((float) num(m.get("x1")), (float) num(m.get("y1")), (float) num(m.get("x2")), (float) num(m.get("y2")));
            items.add(new Detection(items.size() + 1, box, (float) num(m.get("conf")), str(m.get("crop")), str(m.get("rip")), poly));
        }
        int w = thumbW > 0 ? thumbW : imgW, h = thumbH > 0 ? thumbH : imgH;
        AnalyzeResult r = new AnalyzeResult(w, h, 0, model, items);
        if ("video".equals(kind) && !tracks.isEmpty()) {
            List<Detection> counted = new ArrayList<>();
            for (Map<String, Object> t : tracks) {
                counted.add(new Detection((int) num(t.get("id")), new RectF(), 0f, str(t.get("crop")), str(t.get("rip")), null));
            }
            r.counted = counted;
            r.frames = frames;
        }
        if (engine != null) r.engine = engine;
        return r;
    }

    static String str(Object o) {
        return o == null ? null : String.valueOf(o);
    }

    static double num(Object o) {
        if (o instanceof Number) return ((Number) o).doubleValue();
        if (o instanceof String) {
            try {
                return Double.parseDouble((String) o);
            } catch (NumberFormatException ignored) {
            }
        }
        return 0;
    }
}
