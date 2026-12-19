package com.dnthach.fruitcount;

import android.app.Activity;
import android.graphics.BitmapFactory;
import android.media.ExifInterface;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import com.dnthach.fruitcount.ai.BitmapSource;
import com.dnthach.fruitcount.ai.Det;
import com.dnthach.fruitcount.ai.Engine;
import com.dnthach.fruitcount.ai.OnDevice;
import com.dnthach.fruitcount.ai.Tracker;
import com.dnthach.fruitcount.ai.VideoAnalyzer;
import com.dnthach.fruitcount.util.ImageUtil;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Cầu nối để phần FruitCount đầy đủ (giao diện web trong app) đếm bằng AI chạy ngay trên điện thoại khi không có
 * máy chủ: trang web gửi tệp theo từng mẩu (begin / append), gọi analyze, nhận kết quả cùng dạng JSON với máy chủ
 * (/api/analyze/image, /api/analyze/video) qua window.__fcNativeDone, tiến độ qua window.__fcNativeProgress.
 */
public final class NativeAI {
    private final Activity act;
    private final WebView web;
    private final ExecutorService run = Executors.newSingleThreadExecutor();
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Map<String, File> files = new ConcurrentHashMap<>();
    private final Set<String> cancelled = ConcurrentHashMap.newKeySet();

    public NativeAI(Activity act, WebView web) {
        this.act = act;
        this.web = web;
        OnDevice.preload(act);
    }

    @JavascriptInterface
    public String info() {
        return "{\"ready\":" + OnDevice.isReady() + ",\"model\":\"main.onnx, carot.onnx (trên điện thoại)\"}";
    }

    @JavascriptInterface
    public String begin(String name, String mime) {
        String id = UUID.randomUUID().toString();
        File dir = new File(act.getCacheDir(), "web_in");
        if (!dir.exists()) dir.mkdirs();
        String ext = name != null && name.lastIndexOf('.') > 0 ? name.substring(name.lastIndexOf('.')).replaceAll("[^.A-Za-z0-9]", "") : "";
        files.put(id, new File(dir, id + ext));
        return id;
    }

    @JavascriptInterface
    public boolean append(String id, String b64) {
        File f = files.get(id);
        if (f == null) return false;
        try (FileOutputStream o = new FileOutputStream(f, true)) {
            o.write(Base64.decode(b64, Base64.DEFAULT));
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @JavascriptInterface
    public void cancel(String id) {
        cancelled.add(id);
    }

    @JavascriptInterface
    public void analyze(String id, String kind, String optsJson) {
        File f = files.get(id);
        if (f == null) {
            done(id, null, "Không tìm thấy tệp cần đếm.");
            return;
        }
        run.execute(() -> {
            try {
                JSONObject o = new JSONObject(optsJson == null ? "{}" : optsJson);
                String crop = o.optString("crop", "auto");
                Engine engine = OnDevice.engine(act);
                String json = "video".equals(kind) ? video(id, f, engine, crop, o.optInt("minHits", 3))
                        : image(f, engine, crop, o.optString("conf", "auto"), o.optBoolean("tiled", true));
                done(id, json, null);
            } catch (InterruptedException e) {
                done(id, null, "Đã huỷ.");
            } catch (OutOfMemoryError e) {
                done(id, null, "Điện thoại không đủ bộ nhớ để chạy AI. Đóng bớt ứng dụng khác rồi thử lại.");
            } catch (Throwable e) {
                done(id, null, e.getMessage() == null ? "Lỗi khi đếm trên điện thoại." : e.getMessage());
            } finally {
                files.remove(id);
                cancelled.remove(id);
                if (!f.delete()) f.deleteOnExit();
            }
        });
    }

    public void shutdown() {
        run.shutdownNow();
        for (File f : files.values()) if (!f.delete()) f.deleteOnExit();
    }

    // ---------------- ảnh ----------------

    private String image(File f, Engine engine, String crop, String conf, boolean tiled) throws Exception {
        // kích thước ảnh gốc (đã xoay theo EXIF, như trình duyệt hiển thị) để trả toạ độ đúng với ảnh trên trang
        BitmapFactory.Options b = new BitmapFactory.Options();
        b.inJustDecodeBounds = true;
        BitmapFactory.decodeFile(f.getAbsolutePath(), b);
        int ow = b.outWidth, oh = b.outHeight;
        try {
            int or = new ExifInterface(f.getAbsolutePath()).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL);
            if (or == ExifInterface.ORIENTATION_ROTATE_90 || or == ExifInterface.ORIENTATION_ROTATE_270
                    || or == ExifInterface.ORIENTATION_TRANSPOSE || or == ExifInterface.ORIENTATION_TRANSVERSE) {
                int t = ow;
                ow = oh;
                oh = t;
            }
        } catch (Exception ignored) {
        }
        ImageUtil.Prepared p = ImageUtil.prepare(act, Uri.fromFile(f));
        Float user = null;
        try {
            if (!"auto".equals(conf)) user = Float.parseFloat(conf);
        } catch (NumberFormatException ignored) {
        }
        Engine.Result r = engine.image(new BitmapSource(p.bitmap), crop, null, user, tiled);
        float k = ow > 0 ? (float) ow / p.bitmap.getWidth() : 1f;
        if (ow <= 0) {
            ow = p.bitmap.getWidth();
            oh = p.bitmap.getHeight();
        }
        JSONArray dets = new JSONArray();
        int i = 0;
        for (Det d : r.dets) {
            JSONObject j = new JSONObject();
            float x1 = d.x1 * k, y1 = d.y1 * k, x2 = d.x2 * k, y2 = d.y2 * k;
            j.put("id", ++i);
            j.put("box", arr(x1, y1, x2, y2));
            j.put("conf", round(d.score, 1000));
            j.put("cls", d.cls);
            j.put("name", d.crop + "_" + d.ripeness);
            j.put("crop", d.crop);
            j.put("ripeness", d.ripeness);
            j.put("stage", JSONObject.NULL);
            j.put("w", round(x2 - x1, 10));
            j.put("h", round(y2 - y1, 10));
            if (d.poly != null && d.poly.length >= 6) {
                JSONArray poly = new JSONArray();
                double area = 0;
                int n = d.poly.length / 2;
                for (int q = 0; q < n; q++) {
                    poly.put(arr(d.poly[2 * q] * k, d.poly[2 * q + 1] * k));
                    int r2 = (q + 1) % n;
                    area += (d.poly[2 * q] * d.poly[2 * r2 + 1] - d.poly[2 * r2] * d.poly[2 * q + 1]) * k * k;
                }
                j.put("poly", poly);
                j.put("area", round((float) Math.abs(area / 2), 10));
            } else {
                j.put("area", round((x2 - x1) * (y2 - y1) * 0.785f, 10));
            }
            dets.put(j);
        }
        JSONObject out = new JSONObject();
        out.put("width", ow);
        out.put("height", oh);
        out.put("detections", dets);
        out.put("tiled", r.tiled);
        out.put("thresholds", thresholds(engine, user));
        out.put("ms", r.ms);
        out.put("model", r.model + " (trên điện thoại)");
        out.put("device", true);
        return out.toString();
    }

    // ---------------- video ----------------

    private String video(String id, File f, Engine engine, String crop, int minHits) throws Exception {
        long t0 = System.currentTimeMillis();
        VideoAnalyzer.Out o = VideoAnalyzer.analyze(act, Uri.fromFile(f), engine, crop, minHits, new VideoAnalyzer.Progress() {
            @Override
            public void on(int done, int total, int count) {
                try {
                    double frac = total > 0 ? (double) done / total : 0;
                    double el = (System.currentTimeMillis() - t0) / 1000.0;
                    JSONObject p = new JSONObject();
                    p.put("frac", round((float) frac, 1000));
                    p.put("frames_done", done);
                    p.put("frames_total", total);
                    p.put("count", count);
                    p.put("elapsed", round((float) el, 10));
                    if (frac > 0.02) p.put("eta", round((float) (el / frac - el), 10));
                    progress(id, p.toString());
                } catch (Exception ignored) {
                }
            }

            @Override
            public boolean cancelled() {
                return cancelled.contains(id);
            }
        });
        JSONArray tracks = new JSONArray();
        for (Tracker.Track t : o.tracks) {
            String[] lab = t.label();
            JSONObject j = new JSONObject();
            j.put("id", t.id);
            j.put("cls", t.cls);
            j.put("name", lab[0] + "_" + lab[1]);
            j.put("crop", lab[0]);
            j.put("ripeness", lab[1]);
            j.put("stage", JSONObject.NULL);
            j.put("frames", t.hits);
            j.put("first", t.firstFrame);
            j.put("last", t.lastFrame);
            j.put("vote_share", round(Float.parseFloat(lab[2]), 1000));
            j.put("best_frame", t.bestFrame);
            j.put("best_box", t.bestBox == null ? new JSONArray() : arr(t.bestBox[0], t.bestBox[1], t.bestBox[2], t.bestBox[3]));
            tracks.put(j);
        }
        JSONObject boxes = new JSONObject();
        for (Map.Entry<Integer, List<float[]>> e : o.boxes.entrySet()) {
            JSONArray rows = new JSONArray();
            for (float[] r : e.getValue()) {
                JSONArray row = new JSONArray();
                row.put((int) r[0]);
                for (int q = 1; q <= 4; q++) row.put(round(r[q], 10));
                row.put((int) r[5]);
                rows.put(row);
            }
            boxes.put(String.valueOf(e.getKey()), rows);
        }
        JSONArray timeline = new JSONArray();
        for (int[] t : o.timeline) timeline.put(new JSONArray().put(t[0]).put(t[1]));
        if (o.keyframe != null) o.keyframe.recycle();
        JSONObject out = new JSONObject();
        out.put("width", o.width);
        out.put("height", o.height);
        out.put("fps", round((float) o.videoFps, 1000));
        out.put("frames_total", o.framesTotal);
        out.put("frames_done", o.lastFrame + 1);
        out.put("stride", o.stride);
        out.put("tracker", "android");
        out.put("tracks", tracks);
        out.put("timeline", timeline);
        out.put("boxes", boxes);
        out.put("raw_ids", o.rawIds);
        out.put("ms", o.ms);
        out.put("imgsz", 640);
        out.put("model", o.model + " (trên điện thoại)");
        out.put("line", JSONObject.NULL);
        out.put("thresholds", thresholds(engine, null));
        out.put("device", true);
        return out.toString();
    }

    // ---------------- tiện ích ----------------

    private static JSONObject thresholds(Engine engine, Float user) throws Exception {
        JSONObject t = new JSONObject();
        for (String c : new String[]{"cacao", "hong", "dau", "carot"}) t.put(c, user != null ? user : engine.threshold(c));
        return t;
    }

    private static JSONArray arr(float... v) throws Exception {
        JSONArray a = new JSONArray();
        for (float x : v) a.put(round(x, 10));
        return a;
    }

    private static double round(float v, int k) {
        return Math.round(v * k) / (double) k;
    }

    private void progress(String id, String json) {
        main.post(() -> {
            if (!act.isDestroyed()) web.evaluateJavascript("window.__fcNativeProgress&&window.__fcNativeProgress("
                    + JSONObject.quote(id) + "," + JSONObject.quote(json) + ")", null);
        });
    }

    private void done(String id, String json, String err) {
        main.post(() -> {
            if (act.isDestroyed()) return;
            web.evaluateJavascript("window.__fcNativeDone&&window.__fcNativeDone(" + JSONObject.quote(id) + ","
                    + (json == null ? "null" : JSONObject.quote(json)) + "," + (err == null ? "null" : JSONObject.quote(err)) + ")", null);
        });
    }
}
