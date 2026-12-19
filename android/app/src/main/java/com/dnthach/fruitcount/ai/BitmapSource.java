package com.dnthach.fruitcount.ai;

import android.graphics.Bitmap;

/** Bitmap Android làm ảnh nguồn cho bộ đếm. */
public final class BitmapSource implements ImageSource {
    private final Bitmap bmp;

    public BitmapSource(Bitmap bmp) {
        this.bmp = bmp.getConfig() == Bitmap.Config.ARGB_8888 ? bmp : bmp.copy(Bitmap.Config.ARGB_8888, false);
    }

    @Override
    public int width() {
        return bmp.getWidth();
    }

    @Override
    public int height() {
        return bmp.getHeight();
    }

    @Override
    public int[] argb(int x, int y, int w, int h, int outW, int outH) {
        x = Math.max(0, Math.min(bmp.getWidth() - 1, x));
        y = Math.max(0, Math.min(bmp.getHeight() - 1, y));
        w = Math.max(1, Math.min(bmp.getWidth() - x, w));
        h = Math.max(1, Math.min(bmp.getHeight() - y, h));
        boolean whole = x == 0 && y == 0 && w == bmp.getWidth() && h == bmp.getHeight();
        Bitmap crop = whole ? bmp : Bitmap.createBitmap(bmp, x, y, w, h);
        Bitmap sc = outW == w && outH == h ? crop : Bitmap.createScaledBitmap(crop, outW, outH, true);
        int[] px = new int[outW * outH];
        sc.getPixels(px, 0, outW, 0, 0, outW, outH);
        if (sc != crop) sc.recycle();
        if (crop != bmp) crop.recycle();
        return px;
    }
}
