package com.dnthach.fruitcount.ai;

/** Ảnh đưa vào bộ đếm: Bitmap trên điện thoại, BufferedImage khi kiểm thử trên máy tính. */
public interface ImageSource {
    int width();

    int height();

    /** Vùng (x, y, w, h) của ảnh, co giãn về outW × outH (nội suy song tuyến); mỗi điểm là một số ARGB. */
    int[] argb(int x, int y, int w, int h, int outW, int outH);
}
