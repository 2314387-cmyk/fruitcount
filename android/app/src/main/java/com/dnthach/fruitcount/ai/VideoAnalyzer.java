package com.dnthach.fruitcount.ai;

import android.content.Context;
import android.graphics.Bitmap;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.os.Build;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Đếm quả trong video ngay trên điện thoại: lấy đều khoảng 3 khung mỗi giây (tối đa 90 khung), tìm quả trên từng
 * khung (một lượt 640), theo dõi để mỗi quả chỉ đếm một lần. Chọn một model như máy chủ (model khoanh được nhiều
 * quả hơn ở vài khung đầu). Ghi lại khung của từng quả theo số thứ tự khung hình gốc để trang web vẽ khi phát video.
 */
public final class VideoAnalyzer {
    public interface Progress {
        void on(int done, int total, int count);

        boolean cancelled();
    }

    public static final class Out {
        /** Khung hình có nhiều quả nhất (đã thu nhỏ ≤ 960 px) và các quả trên đó (toạ độ khung thu nhỏ). */
        public Bitmap keyframe;
        public List<Det> keyDets = new ArrayList<>();
        public List<Tracker.Track> tracks = new ArrayList<>();
        public int frames, rawIds;
        /** Kích thước video gốc (đã xoay đúng chiều) và tỉ lệ gốc / khung thu nhỏ. */
        public int width, height;
        public float scale = 1f;
        public long durationMs, ms;
        /** Số khung trên giây của video gốc, bước nhảy giữa hai khung được đếm, tổng số khung. */
        public double fps, videoFps;
        public int stride, framesTotal, lastFrame;
        /** Số khung gốc → các khung [mã quả, x1, y1, x2, y2, mã lớp] (toạ độ video gốc). */
        public final Map<Integer, List<float[]>> boxes = new LinkedHashMap<>();
        public final List<int[]> timeline = new ArrayList<>();
        public String model = "";
    }

    private VideoAnalyzer() {
    }

    public static Out analyze(Context ctx, Uri uri, Engine engine, String crop, Progress p) throws Exception {
        return analyze(ctx, uri, engine, crop, 3, p);
    }

    public static Out analyze(Context ctx, Uri uri, Engine engine, String crop, int minHits, Progress p) throws Exception {
        long t0 = System.currentTimeMillis();
        MediaMetadataRetriever mr = new MediaMetadataRetriever();
        try {
            mr.setDataSource(ctx, uri);
            long dur = parse(mr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION));
            if (dur <= 0) throw new IllegalArgumentException("Không đọc được độ dài video.");
            int vw = (int) parse(mr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH));
            int vh = (int) parse(mr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT));
            int rot = (int) parse(mr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION));
            if (rot == 90 || rot == 270) {
                int t = vw;
                vw = vh;
                vh = t;
            }
            double fps = 0;
            if (Build.VERSION.SDK_INT >= 28) {
                long count = parse(mr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_FRAME_COUNT));
                if (count > 0) fps = count * 1000.0 / dur;
            }
            if (!(fps >= 1 && fps <= 240)) fps = 30;
            int total = (int) Math.floor(dur / 1000.0 * fps);
            int stride = Math.max(1, (int) Math.round(fps / 3));
            if (total / stride > 90) stride = (int) Math.ceil(total / 90.0);
            int n = Math.max(1, total / stride);

            Out out = new Out();
            out.durationMs = dur;
            out.videoFps = fps;
            out.stride = stride;
            out.framesTotal = total;
            out.fps = fps / stride;
            out.width = vw;
            out.height = vh;

            // model: theo loại quả đã chọn; tự nhận diện → thử 3 khung đầu, chọn model khoanh được nhiều quả hơn
            List<FruitModel> subs = engine.modelsFor(crop);
            Map<Integer, Bitmap> probes = new LinkedHashMap<>();
            if (subs.size() > 1) {
                float best = -1;
                FruitModel pick = subs.get(0);
                for (int i = 0; i < Math.min(3, n); i++) probes.put(i, frame(mr, us(i * stride, fps), vw, vh));
                for (FruitModel m : subs) {
                    float score = 0;
                    for (Bitmap b : probes.values()) {
                        if (b == null) continue;
                        for (Det d : engine.frame(new BitmapSource(b), Collections.singletonList(m), crop)) score += d.score;
                    }
                    if (score > best) {
                        best = score;
                        pick = m;
                    }
                }
                subs = Collections.singletonList(pick);
            }
            out.model = subs.get(0).key + ".onnx";

            Tracker tr = new Tracker(3);
            int bestCount = -1;
            for (int i = 0; i < n; i++) {
                if (p != null && p.cancelled()) throw new InterruptedException("Đã huỷ.");
                int fi = i * stride;
                Bitmap f = probes.containsKey(i) ? probes.get(i) : frame(mr, us(fi, fps), vw, vh);
                if (f == null) continue;
                float k = vw > 0 ? (float) vw / f.getWidth() : 1f;
                out.scale = k;
                List<Det> ds = engine.frame(new BitmapSource(f), subs, crop);
                int[] ids = tr.update(scaled(ds, k), fi);
                List<float[]> rows = new ArrayList<>();
                for (int j = 0; j < ds.size(); j++) {
                    Det d = ds.get(j);
                    rows.add(new float[]{ids[j], d.x1 * k, d.y1 * k, d.x2 * k, d.y2 * k, d.cls});
                }
                out.boxes.put(fi, rows);
                out.timeline.add(new int[]{fi, ds.size()});
                out.frames++;
                out.lastFrame = fi;
                if (ds.size() > bestCount) {
                    bestCount = ds.size();
                    if (out.keyframe != null && out.keyframe != f) out.keyframe.recycle();
                    out.keyframe = f;
                    out.keyDets = ds;
                } else {
                    f.recycle();
                }
                if (p != null) p.on(i + 1, n, tr.counted(2).size());
            }
            if (out.keyframe == null) throw new IllegalArgumentException("Không lấy được khung hình nào từ video.");
            // giống máy chủ (min_hits = 3): quả phải thấy ở ≥3 khung mới đếm; video quá ngắn thì nới ra
            int need = out.frames >= 9 ? Math.max(1, minHits) : out.frames >= 4 ? 2 : 1;
            out.tracks = tr.counted(need);
            out.rawIds = tr.rawIds();
            out.ms = System.currentTimeMillis() - t0;
            return out;
        } finally {
            try {
                mr.release();
            } catch (Exception ignored) {
            }
        }
    }

    /** Toạ độ khung thu nhỏ → toạ độ video gốc (để theo dõi và ghi lại theo video gốc). */
    private static List<Det> scaled(List<Det> ds, float k) {
        List<Det> o = new ArrayList<>();
        for (Det d : ds) {
            Det c = d.copy();
            c.scale(k);
            o.add(c);
        }
        return o;
    }

    private static long us(int frameIndex, double fps) {
        return (long) ((frameIndex + 0.5) / fps * 1_000_000L);
    }

    private static Bitmap frame(MediaMetadataRetriever mr, long us, int vw, int vh) {
        Bitmap b;
        float s = vw > 0 && vh > 0 ? Math.min(1f, 960f / Math.max(vw, vh)) : 1f;
        if (Build.VERSION.SDK_INT >= 27 && s < 1f) {
            b = mr.getScaledFrameAtTime(us, MediaMetadataRetriever.OPTION_CLOSEST, Math.round(vw * s), Math.round(vh * s));
        } else {
            b = mr.getFrameAtTime(us, MediaMetadataRetriever.OPTION_CLOSEST);
            if (b != null && Math.max(b.getWidth(), b.getHeight()) > 960) {
                float k = 960f / Math.max(b.getWidth(), b.getHeight());
                Bitmap sc = Bitmap.createScaledBitmap(b, Math.round(b.getWidth() * k), Math.round(b.getHeight() * k), true);
                b.recycle();
                b = sc;
            }
        }
        if (b != null && b.getConfig() != Bitmap.Config.ARGB_8888) {
            Bitmap c = b.copy(Bitmap.Config.ARGB_8888, false);
            b.recycle();
            b = c;
        }
        return b;
    }

    private static long parse(String s) {
        try {
            return s == null ? 0 : Long.parseLong(s.trim());
        } catch (NumberFormatException e) {
            return 0;
        }
    }
}
