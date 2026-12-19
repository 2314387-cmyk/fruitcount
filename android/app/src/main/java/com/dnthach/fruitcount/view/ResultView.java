package com.dnthach.fruitcount.view;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.DashPathEffect;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.PointF;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.util.AttributeSet;
import android.view.MotionEvent;
import android.view.View;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;

import com.dnthach.fruitcount.net.AnalyzeResult;
import com.dnthach.fruitcount.net.Detection;
import com.dnthach.fruitcount.util.Fruit;

import java.util.List;
import java.util.Map;

/**
 * Vẽ ảnh và kết quả đếm: viền chấm quanh từng quả (cà rốt có viền theo hình củ), số thứ tự ghi trên quả,
 * màu theo mức chín — giống trang Phân tích của bản web. Chạm vào một quả để chọn.
 */
public class ResultView extends View {
    public interface OnPickListener {
        void onPick(@Nullable Detection d);
    }

    private Bitmap bitmap;
    private AnalyzeResult result;
    private Map<Integer, Integer> order;
    private Integer selected;
    private OnPickListener listener;

    private final RectF imageRect = new RectF();
    private float scale = 1f;
    private final float dp;
    private final Paint imgPaint = new Paint(Paint.FILTER_BITMAP_FLAG);
    private final Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint halo = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint dots = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint badge = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint badgeRing = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint label = new Paint(Paint.ANTI_ALIAS_FLAG);

    public ResultView(Context context) {
        this(context, null);
    }

    public ResultView(Context context, @Nullable AttributeSet attrs) {
        super(context, attrs);
        dp = getResources().getDisplayMetrics().density;
        fill.setStyle(Paint.Style.FILL);
        halo.setStyle(Paint.Style.STROKE);
        halo.setStrokeWidth(4.6f * dp);
        halo.setColor(Color.argb(140, 0, 0, 0));
        halo.setStrokeJoin(Paint.Join.ROUND);
        dots.setStyle(Paint.Style.STROKE);
        dots.setStrokeWidth(2.4f * dp);
        dots.setStrokeCap(Paint.Cap.ROUND);
        dots.setStrokeJoin(Paint.Join.ROUND);
        dots.setPathEffect(new DashPathEffect(new float[]{0.1f * dp, 5.2f * dp}, 0));
        badge.setStyle(Paint.Style.FILL);
        badgeRing.setStyle(Paint.Style.STROKE);
        badgeRing.setStrokeWidth(1.6f * dp);
        label.setTextAlign(Paint.Align.CENTER);
        label.setTypeface(Typeface.DEFAULT_BOLD);
    }

    public void setOnPickListener(OnPickListener l) {
        listener = l;
    }

    public void setImage(Bitmap b) {
        bitmap = b;
        requestLayout();
        invalidate();
    }

    public void setResult(@Nullable AnalyzeResult r) {
        result = r;
        order = r == null ? null : r.numbering();
        selected = null;
        invalidate();
    }

    public void select(@Nullable Integer id) {
        selected = id;
        invalidate();
    }

    public Integer numberOf(int id) {
        return order == null ? null : order.get(id);
    }

    /** Có quả quá nhỏ trên màn hình nên chưa ghi số (chạm vào quả mới hiện số). */
    public boolean hasHiddenNumbers() {
        if (result == null) return false;
        for (Detection d : result.items) if (Math.min(d.box.width(), d.box.height()) * scale < 18 * dp) return true;
        return false;
    }

    @Override
    protected void onMeasure(int widthSpec, int heightSpec) {
        int w = MeasureSpec.getSize(widthSpec);
        float ratio = bitmap != null && bitmap.getWidth() > 0 ? (float) bitmap.getHeight() / bitmap.getWidth() : 0.75f;
        int maxH = (int) (getResources().getDisplayMetrics().heightPixels * 0.7f);
        int h = (int) Math.max(200 * dp, Math.min(w * ratio, maxH));
        setMeasuredDimension(w, h);
    }

    @Override
    protected void onDraw(@NonNull Canvas canvas) {
        super.onDraw(canvas);
        canvas.drawColor(Color.parseColor("#0D130F"));
        if (bitmap == null) return;
        float vw = getWidth(), vh = getHeight();
        float s = Math.min(vw / bitmap.getWidth(), vh / bitmap.getHeight());
        float w = bitmap.getWidth() * s, h = bitmap.getHeight() * s;
        imageRect.set((vw - w) / 2, (vh - h) / 2, (vw + w) / 2, (vh + h) / 2);
        canvas.drawBitmap(bitmap, null, imageRect, imgPaint);
        if (result == null || result.width <= 0) return;
        scale = w / result.width; // toạ độ máy chủ trả theo ảnh đã gửi lên

        for (Detection d : result.items) {
            boolean hot = selected != null && selected == d.id;
            int col = Fruit.color(d.ripeness);
            Path path = new Path();
            if (d.poly != null) {
                smoothClosed(path, d.poly);
            } else {
                RectF r = map(d.box);
                float rad = Math.min(Math.min(r.width(), r.height()) / 2, 18 * dp);
                path.addRoundRect(r, rad, rad, Path.Direction.CW);
            }
            fill.setColor(col);
            fill.setAlpha(hot ? 72 : 30);
            canvas.drawPath(path, fill);
            canvas.drawPath(path, halo);
            dots.setColor(hot ? Color.WHITE : col);
            canvas.drawPath(path, dots);

            // số thứ tự ghi ngay trên quả; quả quá nhỏ trên màn hình (ảnh rất nhiều quả) thì chỉ hiện khi chạm
            float onScreen = Math.min(d.box.width(), d.box.height()) * scale;
            if (!hot && onScreen < 18 * dp) continue;
            PointF c = d.poly != null ? centroid(d.poly) : new PointF(d.box.centerX(), d.box.centerY());
            float cx = imageRect.left + c.x * scale, cy = imageRect.top + c.y * scale;
            Integer num = order == null ? null : order.get(d.id);
            String text = String.valueOf(num == null ? d.id : num);
            float r = hot ? 12 * dp : Math.max(8 * dp, Math.min(onScreen * 0.3f, 11 * dp));
            if (text.length() > 1) r += (text.length() > 2 ? 3 : 1.5f) * dp;
            badge.setColor(hot ? Color.WHITE : col);
            canvas.drawCircle(cx, cy, r, badge);
            badgeRing.setColor(hot ? col : Color.WHITE);
            canvas.drawCircle(cx, cy, r, badgeRing);
            label.setColor(hot ? Color.BLACK : Color.WHITE);
            label.setTextSize(Math.max(9 * dp, Math.min(r * 0.95f, 12 * dp)));
            Paint.FontMetrics fm = label.getFontMetrics();
            canvas.drawText(text, cx, cy - (fm.ascent + fm.descent) / 2, label);
        }
    }

    private RectF map(RectF b) {
        return new RectF(imageRect.left + b.left * scale, imageRect.top + b.top * scale,
                imageRect.left + b.right * scale, imageRect.top + b.bottom * scale);
    }

    /** Đường cong kín đi qua trung điểm các cạnh — mép mềm, không gãy góc (giống bản web). */
    private void smoothClosed(Path path, List<PointF> poly) {
        int n = poly.size();
        float[] xs = new float[n], ys = new float[n];
        for (int i = 0; i < n; i++) {
            xs[i] = imageRect.left + poly.get(i).x * scale;
            ys[i] = imageRect.top + poly.get(i).y * scale;
        }
        path.moveTo((xs[n - 1] + xs[0]) / 2, (ys[n - 1] + ys[0]) / 2);
        for (int i = 0; i < n; i++) {
            int j = (i + 1) % n;
            path.quadTo(xs[i], ys[i], (xs[i] + xs[j]) / 2, (ys[i] + ys[j]) / 2);
        }
        path.close();
    }

    private static PointF centroid(List<PointF> p) {
        double a = 0, cx = 0, cy = 0;
        for (int i = 0, j = p.size() - 1; i < p.size(); j = i++) {
            double f = p.get(j).x * p.get(i).y - p.get(i).x * p.get(j).y;
            a += f;
            cx += (p.get(j).x + p.get(i).x) * f;
            cy += (p.get(j).y + p.get(i).y) * f;
        }
        if (Math.abs(a) < 1e-6) {
            float sx = 0, sy = 0;
            for (PointF q : p) {
                sx += q.x;
                sy += q.y;
            }
            return new PointF(sx / p.size(), sy / p.size());
        }
        return new PointF((float) (cx / (3 * a)), (float) (cy / (3 * a)));
    }

    private static boolean inside(List<PointF> poly, float x, float y) {
        boolean on = false;
        for (int i = 0, j = poly.size() - 1; i < poly.size(); j = i++) {
            PointF a = poly.get(j), b = poly.get(i);
            if ((a.y > y) != (b.y > y) && x < a.x + (y - a.y) * (b.x - a.x) / (b.y - a.y)) on = !on;
        }
        return on;
    }

    @Override
    public boolean onTouchEvent(MotionEvent e) {
        if (result == null || scale <= 0) return super.onTouchEvent(e);
        if (e.getAction() == MotionEvent.ACTION_DOWN) return true;
        if (e.getAction() != MotionEvent.ACTION_UP) return super.onTouchEvent(e);
        float x = (e.getX() - imageRect.left) / scale, y = (e.getY() - imageRect.top) / scale;
        Detection best = null;
        for (Detection d : result.items) {
            boolean in = d.poly != null ? inside(d.poly, x, y) : d.box.contains(x, y);
            if (in && (best == null || d.box.width() * d.box.height() < best.box.width() * best.box.height())) best = d;
        }
        select(best == null ? null : best.id);
        if (listener != null) listener.onPick(best);
        performClick();
        return true;
    }

    @Override
    public boolean performClick() {
        return super.performClick();
    }

    /** Ảnh kết quả (ảnh + viền + số) để chia sẻ. */
    public Bitmap renderImage() {
        if (bitmap == null) return null;
        int w = getWidth() > 0 ? getWidth() : bitmap.getWidth();
        int h = getHeight() > 0 ? getHeight() : bitmap.getHeight();
        Bitmap out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        draw(new Canvas(out));
        return out;
    }
}
