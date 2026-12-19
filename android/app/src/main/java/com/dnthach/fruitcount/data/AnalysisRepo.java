package com.dnthach.fruitcount.data;

import android.graphics.Bitmap;
import android.util.Base64;

import com.dnthach.fruitcount.net.AnalyzeResult;
import com.dnthach.fruitcount.net.Detection;
import com.dnthach.fruitcount.util.Fruit;
import com.dnthach.fruitcount.util.Iso;
import com.google.android.gms.tasks.Task;
import com.google.android.gms.tasks.Tasks;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseUser;
import com.google.firebase.firestore.CollectionReference;
import com.google.firebase.firestore.DocumentSnapshot;
import com.google.firebase.firestore.FirebaseFirestore;
import com.google.firebase.firestore.ListenerRegistration;
import com.google.firebase.firestore.MetadataChanges;
import com.google.firebase.firestore.Query;
import com.google.firebase.firestore.QuerySnapshot;

import java.io.ByteArrayOutputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/** Đọc / ghi dữ liệu Firestore của người dùng đang đăng nhập (users/{uid}/…), cùng chỗ với bản web. */
public final class AnalysisRepo {
    public interface Callback<T> {
        void on(T value);
    }

    private AnalysisRepo() {
    }

    public static String uid() {
        FirebaseUser u = FirebaseAuth.getInstance().getCurrentUser();
        return u == null ? null : u.getUid();
    }

    private static CollectionReference col(String name) {
        String uid = uid();
        if (uid == null) throw new IllegalStateException("Chưa đăng nhập.");
        return FirebaseFirestore.getInstance().collection("users").document(uid).collection(name);
    }

    /** Theo dõi trực tiếp danh sách lần phân tích (mới nhất trước, bỏ những lần đã vào thùng rác). */
    public static ListenerRegistration listenAnalyses(Callback<List<Analysis>> onData, Callback<Exception> onError) {
        return col("analyses").orderBy("createdAt", Query.Direction.DESCENDING)
                .addSnapshotListener(MetadataChanges.INCLUDE, (QuerySnapshot snap, com.google.firebase.firestore.FirebaseFirestoreException e) -> {
                    if (e != null) {
                        onError.on(e);
                        return;
                    }
                    List<Analysis> list = new ArrayList<>();
                    if (snap != null) {
                        for (DocumentSnapshot d : snap.getDocuments()) {
                            Analysis a = Analysis.from(d);
                            if (a != null && a.deletedAt == null) list.add(a);
                        }
                    }
                    onData.on(list);
                });
    }

    public static Task<DocumentSnapshot> get(String id) {
        return col("analyses").document(id).get();
    }

    /** Chuyển vào thùng rác (giống bản web: giữ 30 ngày, khôi phục được trên trang Thùng rác). */
    public static Task<Void> trash(String id) {
        Map<String, Object> patch = new HashMap<>();
        String now = Iso.now();
        patch.put("deletedAt", now);
        patch.put("updatedAt", now);
        return col("analyses").document(id).update(patch);
    }

    /** Danh sách lô (kèm tên vườn) để gắn kết quả đếm. */
    public static Task<List<Plot>> loadPlots() {
        Task<QuerySnapshot> farms = col("farms").get();
        Task<QuerySnapshot> plots = col("plots").get();
        return Tasks.whenAllSuccess(farms, plots).continueWith(t -> {
            Map<String, String> farmName = new HashMap<>();
            for (DocumentSnapshot d : farms.getResult().getDocuments()) {
                if (d.get("deletedAt") == null) farmName.put(d.getId(), String.valueOf(d.get("name")));
            }
            List<Plot> list = new ArrayList<>();
            for (DocumentSnapshot d : plots.getResult().getDocuments()) {
                if (d.get("deletedAt") != null) continue;
                String farmId = d.getString("farmId");
                String crop = d.getString("crop");
                String name = String.valueOf(d.get("name"));
                String farm = farmName.containsKey(farmId) ? farmName.get(farmId) + " › " : "";
                list.add(new Plot(d.getId(), farmId, farm + name + (crop != null ? " (" + Fruit.cropName(crop) + ")" : ""), crop));
            }
            return list;
        });
    }

    /**
     * Lưu một lần đếm (ảnh hoặc video): cùng các trường bản web lưu (thumb là ảnh JPEG thu nhỏ ≤ 720 px dạng data URL,
     * toạ độ dets theo ảnh thu nhỏ, viền lưu phẳng vì Firestore không nhận mảng lồng nhau).
     * Firestore ghi vào bộ nhớ máy ngay (kể cả khi offline) rồi tự đồng bộ khi có mạng; Task chỉ xong khi máy chủ nhận.
     */
    public static Task<Void> save(AnalyzeResult r, Bitmap image, String fileName, String cropMode, Plot plot,
                                  Map<String, Object> gps) {
        String id = UUID.randomUUID().toString();
        String now = Iso.now();

        float s = Math.min(1f, 720f / Math.max(1, image.getWidth()));
        int tw = Math.max(1, Math.round(image.getWidth() * s)), th = Math.max(1, Math.round(image.getHeight() * s));
        Bitmap small = s < 1f ? Bitmap.createScaledBitmap(image, tw, th, true) : image;
        ByteArrayOutputStream jpg = new ByteArrayOutputStream();
        small.compress(Bitmap.CompressFormat.JPEG, 80, jpg);
        String thumb = "data:image/jpeg;base64," + Base64.encodeToString(jpg.toByteArray(), Base64.NO_WRAP);
        // toạ độ kết quả theo ảnh đã phân tích (= image) → đổi sang ảnh thu nhỏ
        float k = r.width > 0 ? (float) tw / r.width : s;

        Map<String, Map<String, Object>> summary = new LinkedHashMap<>();
        double yield = 0;
        int ripe = 0;
        for (Detection d : r.countList()) {
            String crop = d.crop.isEmpty() ? (cropMode.equals("auto") ? "khac" : cropMode) : d.crop;
            Map<String, Object> sum = summary.get(crop);
            if (sum == null) {
                sum = new LinkedHashMap<>();
                sum.put("chin", 0L);
                sum.put("chua_chin", 0L);
                sum.put("hong", 0L);
                sum.put("chua_ro", 0L);
                summary.put(crop, sum);
            }
            String rip = sum.containsKey(d.ripeness) ? d.ripeness : "chua_ro";
            sum.put(rip, (Long) sum.get(rip) + 1);
            if ("chin".equals(rip)) {
                ripe++;
                yield += Fruit.weightG(crop);
            }
        }
        List<Map<String, Object>> dets = new ArrayList<>();
        for (Detection d : r.items) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("x1", round1(d.box.left * k));
            m.put("y1", round1(d.box.top * k));
            m.put("x2", round1(d.box.right * k));
            m.put("y2", round1(d.box.bottom * k));
            m.put("crop", d.crop);
            m.put("rip", d.ripeness);
            m.put("conf", Math.round(d.conf * 1000) / 1000.0);
            m.put("stage", null);
            if (d.poly != null) {
                List<Double> flat = new ArrayList<>();
                for (android.graphics.PointF p : d.poly) {
                    flat.add(round1(p.x * k));
                    flat.add(round1(p.y * k));
                }
                m.put("poly", flat);
            }
            dets.add(m);
        }
        List<Map<String, Object>> tracks = new ArrayList<>();
        if (r.isVideo()) {
            for (Detection t : r.counted) {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("id", (long) t.id);
                m.put("crop", t.crop);
                m.put("rip", t.ripeness);
                tracks.add(m);
            }
        }

        Map<String, Object> rec = new LinkedHashMap<>();
        rec.put("id", id);
        rec.put("uid", uid());
        rec.put("createdAt", now);
        rec.put("updatedAt", now);
        rec.put("fileName", fileName);
        rec.put("kind", r.isVideo() ? "video" : "image");
        rec.put("plotId", plot == null ? null : plot.id);
        rec.put("farmId", plot == null ? null : plot.farmId);
        rec.put("takenAt", now);
        rec.put("gps", gps);
        rec.put("summary", summary);
        rec.put("total", (long) r.total());
        rec.put("ripe", (long) ripe);
        rec.put("yieldG", yield);
        rec.put("model", r.model);
        rec.put("engine", r.engine);
        rec.put("conf", "auto");
        rec.put("thumb", thumb);
        rec.put("thumbW", (long) tw);
        rec.put("thumbH", (long) th);
        rec.put("sample", false);
        rec.put("dets", dets);
        rec.put("tracks", tracks);
        rec.put("cropMode", cropMode);
        if (r.isVideo()) {
            Map<String, Object> v = new LinkedHashMap<>();
            v.put("tracker", "android");
            v.put("frames", (long) r.frames);
            v.put("rawIds", (long) r.rawIds);
            v.put("fps", Math.round(r.fps * 100) / 100.0);
            v.put("durationMs", r.durationMs);
            rec.put("video", v);
        } else {
            rec.put("video", null);
        }
        rec.put("note", "device".equals(r.engine) ? "Đếm trên điện thoại (app Android)" : "Đếm bằng máy chủ (app Android)");
        rec.put("trees", 1L);
        rec.put("source", "android");
        return col("analyses").document(id).set(rec);
    }

    private static double round1(float v) {
        return Math.round(v * 10.0) / 10.0;
    }

    /** "12 quả" / "3 củ". */
    public static String countText(int n, String crop) {
        return String.format(Locale.US, "%d %s", n, Fruit.unit(crop));
    }
}
