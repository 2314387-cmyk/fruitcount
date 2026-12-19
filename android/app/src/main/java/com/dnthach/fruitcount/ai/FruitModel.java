package com.dnthach.fruitcount.ai;

import java.nio.FloatBuffer;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtException;
import ai.onnxruntime.OrtSession;

/**
 * Một model YOLO (ONNX) chạy ngay trên điện thoại bằng ONNX Runtime.
 * Tiền xử lý giống Ultralytics: giữ tỉ lệ, đệm màu 114 cho đủ bội số 32 (letterbox), RGB, chia 255.
 */
public final class FruitModel implements AutoCloseable {
    public final String key;
    public final int index;
    public final Map<Integer, String> names;
    public final Set<String> crops = new HashSet<>();
    /** Model quả to (cà rốt): chạy nguyên ảnh ở 640, không phóng to, không cắt ô. */
    public final boolean big;

    private final OrtEnvironment env;
    private final OrtSession session;
    private final String input;
    private final int nc;

    public FruitModel(OrtEnvironment env, byte[] onnx, String key, int index, Map<Integer, String> names, int threads)
            throws OrtException {
        this.env = env;
        this.key = key;
        this.index = index;
        this.names = names;
        for (String n : names.values()) crops.add(Classes.parse(n)[0]);
        this.big = crops.size() == 1 && crops.contains("carot");
        this.nc = names.size();
        OrtSession.SessionOptions o = new OrtSession.SessionOptions();
        o.setIntraOpNumThreads(Math.max(1, threads));
        o.setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT);
        this.session = env.createSession(onnx, o);
        this.input = session.getInputNames().iterator().next();
    }

    public int offset() {
        return 100 * index;
    }

    public String name(int cls) {
        String n = names.get(cls - offset());
        return n == null ? "" : n;
    }

    private static int ceil32(int v) {
        return (v + 31) / 32 * 32;
    }

    /**
     * Tìm quả trong vùng (x, y, w, h) của ảnh ở cỡ imgsz. Trả khung theo toạ độ ảnh gốc, đã NMS gộp mọi lớp,
     * điểm > conf (giống predict(conf, imgsz, agnostic_nms=True, iou, max_det=1000) của máy chủ).
     */
    public List<Det> predict(ImageSource img, int x, int y, int w, int h, int imgsz, float conf, float iou) throws OrtException {
        float r = Math.min((float) imgsz / h, (float) imgsz / w);
        int nw = Math.max(1, Math.round(w * r)), nh = Math.max(1, Math.round(h * r));
        int iw = ceil32(nw), ih = ceil32(nh);
        int left = Math.round((iw - nw) / 2f - 0.1f), top = Math.round((ih - nh) / 2f - 0.1f);
        int[] px = img.argb(x, y, w, h, nw, nh);
        int plane = iw * ih;
        float[] chw = new float[3 * plane];
        Arrays.fill(chw, 114f / 255f);
        for (int yy = 0; yy < nh; yy++) {
            int row = (yy + top) * iw + left, src = yy * nw;
            for (int xx = 0; xx < nw; xx++) {
                int c = px[src + xx], o = row + xx;
                chw[o] = ((c >> 16) & 255) / 255f;
                chw[plane + o] = ((c >> 8) & 255) / 255f;
                chw[2 * plane + o] = (c & 255) / 255f;
            }
        }
        float[] out;
        long[] shape;
        try (OnnxTensor t = OnnxTensor.createTensor(env, FloatBuffer.wrap(chw), new long[]{1, 3, ih, iw});
             OrtSession.Result res = session.run(Collections.singletonMap(input, t))) {
            OnnxTensor o = (OnnxTensor) res.get(0);
            shape = o.getInfo().getShape();
            FloatBuffer fb = o.getFloatBuffer();
            out = new float[fb.remaining()];
            fb.get(out);
        }
        List<Det> cand = new ArrayList<>();
        if (shape.length == 3 && shape[1] == 4 + nc) {
            // YOLOv8/11: [1, 4 + số lớp, số điểm neo] — cx, cy, w, h, điểm từng lớp
            int n = (int) shape[2];
            for (int j = 0; j < n; j++) {
                int best = -1;
                float bs = conf;
                for (int c = 0; c < nc; c++) {
                    float s = out[(4 + c) * n + j];
                    if (s > bs) {
                        bs = s;
                        best = c;
                    }
                }
                if (best < 0) continue;
                float cx = out[j], cy = out[n + j], bw = out[2 * n + j], bh = out[3 * n + j];
                cand.add(box(cx - bw / 2, cy - bh / 2, cx + bw / 2, cy + bh / 2, bs, best, left, top, r, x, y, w, h));
            }
            cand = Geo.nms(cand, iou, 1000);
        } else if (shape.length == 3 && shape[2] == 6) {
            // model không cần NMS (YOLO26/v10): [1, số khung, x1 y1 x2 y2 điểm lớp]
            int n = (int) shape[1];
            for (int j = 0; j < n; j++) {
                float s = out[j * 6 + 4];
                if (s <= conf) continue;
                cand.add(box(out[j * 6], out[j * 6 + 1], out[j * 6 + 2], out[j * 6 + 3], s, Math.round(out[j * 6 + 5]),
                        left, top, r, x, y, w, h));
            }
        } else {
            throw new IllegalStateException("Model trả kết quả dạng lạ: " + Arrays.toString(shape));
        }
        return cand;
    }

    private Det box(float ax1, float ay1, float ax2, float ay2, float s, int c, int left, int top, float r,
                    int x, int y, int w, int h) {
        float x1 = clamp((ax1 - left) / r, w), y1 = clamp((ay1 - top) / r, h);
        float x2 = clamp((ax2 - left) / r, w), y2 = clamp((ay2 - top) / r, h);
        return new Det(x1 + x, y1 + y, x2 + x, y2 + y, s, offset() + c, index);
    }

    private static float clamp(float v, int max) {
        return Math.max(0f, Math.min(max, v));
    }

    @Override
    public void close() throws OrtException {
        session.close();
    }
}
