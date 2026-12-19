package com.dnthach.fruitcount.net;

import android.graphics.PointF;
import android.graphics.RectF;

import java.util.List;

/** Một quả máy chủ tìm được: khung, viền (cà rốt), loại quả, mức chín, độ tin cậy. */
public class Detection {
    public final int id;
    public final RectF box;
    public final float conf;
    public final String crop;
    public final String ripeness;
    /** Viền sát quả (có với cà rốt), null nếu chỉ có khung. */
    public final List<PointF> poly;

    public Detection(int id, RectF box, float conf, String crop, String ripeness, List<PointF> poly) {
        this.id = id;
        this.box = box;
        this.conf = conf;
        this.crop = crop == null ? "" : crop;
        this.ripeness = ripeness == null ? "" : ripeness;
        this.poly = poly != null && poly.size() >= 3 ? poly : null;
    }
}
