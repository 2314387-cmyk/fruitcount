package com.dnthach.fruitcount.ai;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/**
 * Viền sát từng củ cho model chỉ ra khung (cà rốt) — bản Java của backend/app/outline.py:
 * lấy màu giữa khung làm mẫu, giữ các điểm cùng màu thuộc về khung này, lấy vùng liền lớn nhất chạm giữa khung,
 * làm trơn mép rồi dò đường viền và rút gọn thành đa giác. Không tách được thì trả null (app vẫn vẽ khung).
 */
public final class Outline {
    private Outline() {
    }

    private static final int[] DX = {1, 1, 0, -1, -1, -1, 0, 1};
    private static final int[] DY = {0, 1, 1, 1, 0, -1, -1, -1};

    /** Trả viền (phẳng x,y,…) theo toạ độ ảnh gốc cho từng khung, hoặc null. */
    public static List<float[]> outlines(ImageSource img, List<Det> boxes) {
        int w = img.width(), h = img.height();
        float k = Math.min(1f, 900f / Math.max(w, h));
        int W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k));
        int[] px = blur3(img.argb(0, 0, w, h, W, H), W, H);
        int n = W * H;
        short[] hh = new short[n];
        short[] ss = new short[n];
        short[] vv = new short[n];
        for (int i = 0; i < n; i++) hsv(px[i], hh, ss, vv, i);

        int m = boxes.size();
        int[][] bx = new int[m][];
        for (int j = 0; j < m; j++) {
            Det b = boxes.get(j);
            bx[j] = new int[]{Math.max(0, Math.round(b.x1 * k)), Math.max(0, Math.round(b.y1 * k)),
                    Math.min(W, Math.round(b.x2 * k)), Math.min(H, Math.round(b.y2 * k))};
        }
        // mỗi điểm thuộc về khung mà nó nằm gần tâm nhất (theo kích thước khung)
        float[] best = new float[n];
        Arrays.fill(best, Float.POSITIVE_INFINITY);
        int[] own = new int[n];
        Arrays.fill(own, -1);
        for (int j = 0; j < m; j++) {
            int x1 = bx[j][0], y1 = bx[j][1], x2 = bx[j][2], y2 = bx[j][3];
            if (x2 - x1 < 3 || y2 - y1 < 3) continue;
            float cx = (x1 + x2) / 2f, cy = (y1 + y2) / 2f, rx = (x2 - x1) / 2f, ry = (y2 - y1) / 2f;
            for (int y = y1; y < y2; y++)
                for (int x = x1; x < x2; x++) {
                    float d = Math.max(Math.abs(x - cx) / rx, Math.abs(y - cy) / ry);
                    int i = y * W + x;
                    if (d < best[i]) {
                        best[i] = d;
                        own[i] = j;
                    }
                }
        }
        List<float[]> out = new ArrayList<>();
        for (int j = 0; j < m; j++) {
            float[] p = null;
            try {
                p = one(bx[j], j, W, hh, ss, vv, own);
            } catch (RuntimeException ignored) {
                // viền chỉ để hiển thị: lỗi thì vẫn giữ khung
            }
            if (p != null) for (int i = 0; i < p.length; i++) p[i] /= k;
            out.add(p);
        }
        return out;
    }

    private static float[] one(int[] b, int j, int W, short[] hh, short[] ss, short[] vv, int[] own) {
        int x1 = b[0], y1 = b[1], x2 = b[2], y2 = b[3], bw = x2 - x1, bh = y2 - y1;
        if (bw < 8 || bh < 8) return null;
        int cx1 = x1 + bw * 3 / 8, cy1 = y1 + bh * 3 / 8, cx2 = x2 - bw * 3 / 8, cy2 = y2 - bh * 3 / 8;
        List<Integer> hs = new ArrayList<>();
        List<Integer> sv = new ArrayList<>();
        List<Integer> vs = new ArrayList<>();
        for (int y = cy1; y <= cy2 && y < y2; y++)
            for (int x = cx1; x <= cx2 && x < x2; x++) {
                int i = y * W + x, hv = hh[i];
                if ((hv <= 35 || hv >= 165) && ss[i] > 60 && vv[i] > 60) {   // điểm màu cam / đỏ ở giữa khung
                    hs.add(hv >= 165 ? hv - 180 : hv);
                    sv.add((int) ss[i]);
                    vs.add((int) vv[i]);
                }
            }
        if (hs.size() < 4) return null;
        int hm = (int) median(hs);
        double sm = median(sv), vm = median(vs);
        boolean[] mask = new boolean[bw * bh];
        double smin = Math.max(45, 0.45 * sm), vmin = Math.max(55, 0.5 * vm);
        for (int y = 0; y < bh; y++)
            for (int x = 0; x < bw; x++) {
                int i = (y + y1) * W + x + x1;
                int dh = Math.abs(Math.floorMod(hh[i] - hm + 90, 180) - 90);
                mask[y * bw + x] = dh <= 12 && ss[i] >= smin && vv[i] >= vmin && own[i] == j;
            }
        int r = Math.max(3, Math.min(bw, bh) / 25) | 1;
        mask = dilate(erode(mask, bw, bh, square(1)), bw, bh, square(1));          // mở 3×3: bỏ chấm lẻ
        int[][] el = ellipse(r / 2);
        mask = erode(dilate(mask, bw, bh, el), bw, bh, el);                         // đóng: lấp lỗ nhỏ
        int[] core = {cx1 - x1, cy1 - y1, cx2 - x1, cy2 - y1};
        boolean[] part = largestAtCore(mask, bw, bh, core);
        if (part == null || count(part) < 0.12 * bw * bh) return null;
        // làm trơn mép (viền chấm đi theo mép nên mép răng cưa nhìn rất xấu)
        double sg = Math.max(1.5, Math.min(bw, bh) / 30.0);
        part = smooth(part, bw, bh, sg);
        part = largestAtCore(part, bw, bh, core);
        if (part == null) return null;
        List<int[]> contour = trace(part, bw, bh);
        if (contour.size() < 3) return null;
        double per = 0;
        for (int i = 0; i < contour.size(); i++) {
            int[] a = contour.get(i), c = contour.get((i + 1) % contour.size());
            per += Math.hypot(a[0] - c[0], a[1] - c[1]);
        }
        List<int[]> poly = simplifyClosed(contour, 0.006 * per);
        if (poly.size() < 3) return null;
        float[] flat = new float[poly.size() * 2];
        for (int i = 0; i < poly.size(); i++) {
            flat[2 * i] = poly.get(i)[0] + x1;
            flat[2 * i + 1] = poly.get(i)[1] + y1;
        }
        return flat;
    }

    // ---------- màu ----------

    private static int[] blur3(int[] p, int w, int h) {
        int[] t = new int[p.length], o = new int[p.length];
        for (int pass = 0; pass < 2; pass++) {
            int[] src = pass == 0 ? p : t, dst = pass == 0 ? t : o;
            for (int y = 0; y < h; y++)
                for (int x = 0; x < w; x++) {
                    int a, c;
                    if (pass == 0) {
                        a = src[y * w + Math.max(0, x - 1)];
                        c = src[y * w + Math.min(w - 1, x + 1)];
                    } else {
                        a = src[Math.max(0, y - 1) * w + x];
                        c = src[Math.min(h - 1, y + 1) * w + x];
                    }
                    int b = src[y * w + x];
                    int rr = (((a >> 16) & 255) + 2 * ((b >> 16) & 255) + ((c >> 16) & 255) + 2) / 4;
                    int gg = (((a >> 8) & 255) + 2 * ((b >> 8) & 255) + ((c >> 8) & 255) + 2) / 4;
                    int bb = ((a & 255) + 2 * (b & 255) + (c & 255) + 2) / 4;
                    dst[y * w + x] = (rr << 16) | (gg << 8) | bb;
                }
        }
        return o;
    }

    /** HSV theo quy ước OpenCV 8 bit: H 0–179, S và V 0–255. */
    private static void hsv(int c, short[] H, short[] S, short[] V, int i) {
        int r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
        int v = Math.max(r, Math.max(g, b)), mn = Math.min(r, Math.min(g, b)), d = v - mn;
        double h = 0;
        if (d > 0) {
            if (v == r) h = 60.0 * (g - b) / d;
            else if (v == g) h = 120 + 60.0 * (b - r) / d;
            else h = 240 + 60.0 * (r - g) / d;
            if (h < 0) h += 360;
        }
        H[i] = (short) (Math.round(h / 2) % 180);
        S[i] = (short) (v == 0 ? 0 : Math.round(255.0 * d / v));
        V[i] = (short) v;
    }

    private static double median(List<Integer> v) {
        int[] a = new int[v.size()];
        for (int i = 0; i < a.length; i++) a[i] = v.get(i);
        Arrays.sort(a);
        int n = a.length;
        return n % 2 == 1 ? a[n / 2] : (a[n / 2 - 1] + a[n / 2]) / 2.0;
    }

    // ---------- hình thái học ----------

    private static int[][] square(int r) {
        List<int[]> k = new ArrayList<>();
        for (int y = -r; y <= r; y++) for (int x = -r; x <= r; x++) k.add(new int[]{x, y});
        return k.toArray(new int[0][]);
    }

    private static int[][] ellipse(int r) {
        List<int[]> k = new ArrayList<>();
        for (int y = -r; y <= r; y++)
            for (int x = -r; x <= r; x++) if (x * x + y * y <= r * r + r) k.add(new int[]{x, y});
        return k.toArray(new int[0][]);
    }

    private static boolean[] erode(boolean[] m, int w, int h, int[][] k) {
        boolean[] o = new boolean[m.length];
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++) {
                if (!m[y * w + x]) continue;
                boolean ok = true;
                for (int[] d : k) {
                    int xx = x + d[0], yy = y + d[1];
                    if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;   // ngoài mép: bỏ qua (như OpenCV)
                    if (!m[yy * w + xx]) {
                        ok = false;
                        break;
                    }
                }
                o[y * w + x] = ok;
            }
        return o;
    }

    private static boolean[] dilate(boolean[] m, int w, int h, int[][] k) {
        boolean[] o = new boolean[m.length];
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++) {
                if (!m[y * w + x]) continue;
                for (int[] d : k) {
                    int xx = x + d[0], yy = y + d[1];
                    if (xx >= 0 && yy >= 0 && xx < w && yy < h) o[yy * w + xx] = true;
                }
            }
        return o;
    }

    private static int count(boolean[] m) {
        int n = 0;
        for (boolean b : m) if (b) n++;
        return n;
    }

    /** Vùng liền (8 hướng) lớn nhất có chạm vùng giữa khung; không vùng nào chạm thì lấy vùng lớn nhất. */
    private static boolean[] largestAtCore(boolean[] m, int w, int h, int[] core) {
        int[] lab = new int[m.length];
        List<Integer> sizes = new ArrayList<>();
        sizes.add(0);
        int next = 0;
        ArrayDeque<Integer> q = new ArrayDeque<>();
        for (int s = 0; s < m.length; s++) {
            if (!m[s] || lab[s] != 0) continue;
            next++;
            int size = 0;
            lab[s] = next;
            q.add(s);
            while (!q.isEmpty()) {
                int i = q.poll(), x = i % w, y = i / w;
                size++;
                for (int d = 0; d < 8; d++) {
                    int xx = x + DX[d], yy = y + DY[d];
                    if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
                    int t = yy * w + xx;
                    if (m[t] && lab[t] == 0) {
                        lab[t] = next;
                        q.add(t);
                    }
                }
            }
            sizes.add(size);
        }
        if (next == 0) return null;
        int pick = -1;
        for (int y = Math.max(0, core[1]); y <= Math.min(h - 1, core[3]); y++)
            for (int x = Math.max(0, core[0]); x <= Math.min(w - 1, core[2]); x++) {
                int l = lab[y * w + x];
                if (l > 0 && (pick < 0 || sizes.get(l) > sizes.get(pick))) pick = l;
            }
        if (pick < 0) for (int l = 1; l <= next; l++) if (pick < 0 || sizes.get(l) > sizes.get(pick)) pick = l;
        boolean[] o = new boolean[m.length];
        for (int i = 0; i < m.length; i++) o[i] = lab[i] == pick;
        return o;
    }

    private static boolean[] smooth(boolean[] m, int w, int h, double sigma) {
        int r = (int) Math.ceil(3 * sigma);
        double[] k = new double[2 * r + 1];
        double sum = 0;
        for (int i = -r; i <= r; i++) sum += k[i + r] = Math.exp(-i * i / (2 * sigma * sigma));
        for (int i = 0; i < k.length; i++) k[i] /= sum;
        double[] a = new double[m.length], b = new double[m.length];
        for (int i = 0; i < m.length; i++) a[i] = m[i] ? 1 : 0;
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++) {
                double s = 0;
                for (int i = -r; i <= r; i++) {
                    int xx = Math.max(0, Math.min(w - 1, x + i));
                    s += k[i + r] * a[y * w + xx];
                }
                b[y * w + x] = s;
            }
        boolean[] o = new boolean[m.length];
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++) {
                double s = 0;
                for (int i = -r; i <= r; i++) {
                    int yy = Math.max(0, Math.min(h - 1, y + i));
                    s += k[i + r] * b[yy * w + x];
                }
                o[y * w + x] = s > 0.5;
            }
        return o;
    }

    // ---------- đường viền ----------

    /** Dò đường viền ngoài (Moore) của vùng, bắt đầu từ điểm trên cùng bên trái. */
    private static List<int[]> trace(boolean[] m, int w, int h) {
        int start = -1;
        for (int i = 0; i < m.length; i++)
            if (m[i]) {
                start = i;
                break;
            }
        List<int[]> pts = new ArrayList<>();
        if (start < 0) return pts;
        int px = start % w, py = start / w, sx = px, sy = py;
        int back = 4; // điểm phía tây của điểm đầu là nền
        int limit = 4 * m.length + 8;
        for (int it = 0; it < limit; it++) {
            pts.add(new int[]{px, py});
            int found = -1;
            for (int i = 1; i <= 8; i++) {
                int d = (back + i) % 8, xx = px + DX[d], yy = py + DY[d];
                if (xx >= 0 && yy >= 0 && xx < w && yy < h && m[yy * w + xx]) {
                    found = d;
                    break;
                }
            }
            if (found < 0) break;
            int bxp = px + DX[(found + 7) % 8], byp = py + DY[(found + 7) % 8];
            px += DX[found];
            py += DY[found];
            back = dir(bxp - px, byp - py);
            if (px == sx && py == sy) break;
        }
        return pts;
    }

    private static int dir(int dx, int dy) {
        for (int d = 0; d < 8; d++) if (DX[d] == dx && DY[d] == dy) return d;
        return 4;
    }

    private static List<int[]> simplifyClosed(List<int[]> pts, double eps) {
        int far = 0;
        double fd = -1;
        int[] a = pts.get(0);
        for (int i = 1; i < pts.size(); i++) {
            double d = Math.hypot(pts.get(i)[0] - a[0], pts.get(i)[1] - a[1]);
            if (d > fd) {
                fd = d;
                far = i;
            }
        }
        List<int[]> first = new ArrayList<>(pts.subList(0, far + 1));
        List<int[]> second = new ArrayList<>(pts.subList(far, pts.size()));
        second.add(pts.get(0));
        List<int[]> o = new ArrayList<>(dp(first, eps));
        List<int[]> t = dp(second, eps);
        o.remove(o.size() - 1);
        o.addAll(t.subList(0, t.size() - 1));
        return o;
    }

    private static List<int[]> dp(List<int[]> p, double eps) {
        if (p.size() < 3) return new ArrayList<>(p);
        int[] a = p.get(0), b = p.get(p.size() - 1);
        double dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
        int idx = -1;
        double md = -1;
        for (int i = 1; i < p.size() - 1; i++) {
            int[] c = p.get(i);
            double d = len < 1e-9 ? Math.hypot(c[0] - a[0], c[1] - a[1]) : Math.abs(dy * c[0] - dx * c[1] + b[0] * a[1] - b[1] * a[0]) / len;
            if (d > md) {
                md = d;
                idx = i;
            }
        }
        List<int[]> o = new ArrayList<>();
        if (md > eps) {
            List<int[]> l = dp(p.subList(0, idx + 1), eps), r = dp(p.subList(idx, p.size()), eps);
            o.addAll(l.subList(0, l.size() - 1));
            o.addAll(r);
        } else {
            o.add(a);
            o.add(b);
        }
        return o;
    }
}
