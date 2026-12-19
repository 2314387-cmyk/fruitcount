package com.dnthach.fruitcount.ai;

/** Một khung quả tìm được (toạ độ ảnh gốc). */
public final class Det {
    public float x1, y1, x2, y2, score;
    /** Mã lớp toàn cục = 100 × số thứ tự model + mã lớp trong model (giống máy chủ). */
    public int cls;
    /** Số thứ tự model đã tìm ra khung này. */
    public int model;
    public String crop = "";
    public String ripeness = "chua_ro";
    /** Viền sát quả dạng phẳng x,y,x,y… (cà rốt); null nếu chỉ có khung. */
    public float[] poly;

    public Det(float x1, float y1, float x2, float y2, float score, int cls, int model) {
        this.x1 = x1;
        this.y1 = y1;
        this.x2 = x2;
        this.y2 = y2;
        this.score = score;
        this.cls = cls;
        this.model = model;
    }

    public float w() {
        return x2 - x1;
    }

    public float h() {
        return y2 - y1;
    }

    public float cx() {
        return (x1 + x2) / 2f;
    }

    public float cy() {
        return (y1 + y2) / 2f;
    }

    public float area() {
        return Math.max(0f, x2 - x1) * Math.max(0f, y2 - y1);
    }

    public Det copy() {
        Det d = new Det(x1, y1, x2, y2, score, cls, model);
        d.crop = crop;
        d.ripeness = ripeness;
        d.poly = poly == null ? null : poly.clone();
        return d;
    }

    public void scale(float k) {
        x1 *= k;
        y1 *= k;
        x2 *= k;
        y2 *= k;
        if (poly != null) for (int i = 0; i < poly.length; i++) poly[i] *= k;
    }
}
