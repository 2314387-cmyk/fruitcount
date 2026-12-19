package com.dnthach.fruitcount.ai;

import android.content.Context;
import android.graphics.Bitmap;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.os.Build;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Đếm quả trong video ngay trên điện thoại: lấy đều khoảng 3 khung mỗi giây, tìm quả trên từng khung (một lượt 640),
 * theo dõi để mỗi quả chỉ đếm một lần. Chọn một model như máy chủ (model khoanh được nhiều quả hơn ở vài khung đầu).
 */
public final class VideoAnalyzer {
    public interface Progress {
        void on(int done, int total);

        boolean cancelled();
    }

    public static final class Out {
        public Bitmap keyframe;
        public List<Det> keyDets = new ArrayList<>();
        public List<Tracker.Track> tracks = new ArrayList<>();
        public int frames, rawIds, width, height;
        public long durationMs, ms;
        public double fps;
        public String model = "";
    }

    private VideoAnalyzer() {
    }

    public static Out analyze(Context ctx, Uri uri, Engine engine, String crop, Progress p) throws Exception {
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
            int n = (int) Math.max(6, Math.min(90, Math.round(dur / 1000.0 * 3)));
            Out out = new Out();
            out.durationMs = dur;
            out.fps = n * 1000.0 / dur;

            // model: theo loại quả đã chọn; tự nhận diện → thử 3 khung đầu, chọn model khoanh được nhiều quả hơn
            List<FruitModel> subs = engine.modelsFor(crop);
            int total = n;
            List<Bitmap> probes = new ArrayList<>();
            if (subs.size() > 1) {
                float best = -1;
                FruitModel pick = subs.get(0);
                for (int i = 0; i < Math.min(3, n); i++) probes.add(frame(mr, (long) ((i + 0.5) * dur * 1000 / n), vw, vh));
                for (FruitModel m : subs) {
                    float score = 0;
                    for (Bitmap b : probes) if (b != null) for (Det d : engine.frame(new BitmapSource(b), Collections.singletonList(m), crop)) score += d.score;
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
                Bitmap f = i < probes.size() && probes.get(i) != null ? probes.get(i) : frame(mr, (long) ((i + 0.5) * dur * 1000 / n), vw, vh);
                if (f == null) continue;
                out.width = f.getWidth();
                out.height = f.getHeight();
                List<Det> ds = engine.frame(new BitmapSource(f), subs, crop);
                tr.update(ds, i);
                out.frames++;
                if (ds.size() > bestCount) {
                    bestCount = ds.size();
                    if (out.keyframe != null && out.keyframe != f) out.keyframe.recycle();
                    out.keyframe = f;
                    out.keyDets = ds;
                } else {
                    f.recycle();
                }
                if (p != null) p.on(i + 1, total);
            }
            if (out.keyframe == null) throw new IllegalArgumentException("Không lấy được khung hình nào từ video.");
            // giống máy chủ (min_hits = 3): quả phải thấy ở ≥3 khung mới đếm; video quá ngắn thì nới ra
            out.tracks = tr.counted(out.frames >= 9 ? 3 : out.frames >= 4 ? 2 : 1);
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
