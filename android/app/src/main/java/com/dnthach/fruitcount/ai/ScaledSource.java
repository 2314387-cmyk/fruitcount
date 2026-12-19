package com.dnthach.fruitcount.ai;

/** Nhìn ảnh như thể đã phóng to k lần (không tạo ảnh mới) — giống bước phóng to ảnh nhỏ của máy chủ. */
final class ScaledSource implements ImageSource {
    private final ImageSource src;
    private final float k;
    private final int w, h;

    ScaledSource(ImageSource src, float k) {
        this.src = src;
        this.k = k;
        this.w = Math.round(src.width() * k);
        this.h = Math.round(src.height() * k);
    }

    @Override
    public int width() {
        return w;
    }

    @Override
    public int height() {
        return h;
    }

    @Override
    public int[] argb(int x, int y, int cw, int ch, int outW, int outH) {
        int sx = Math.min(src.width() - 1, Math.round(x / k));
        int sy = Math.min(src.height() - 1, Math.round(y / k));
        int sw = Math.max(1, Math.min(src.width() - sx, Math.round(cw / k)));
        int sh = Math.max(1, Math.min(src.height() - sy, Math.round(ch / k)));
        return src.argb(sx, sy, sw, sh, outW, outH);
    }
}
