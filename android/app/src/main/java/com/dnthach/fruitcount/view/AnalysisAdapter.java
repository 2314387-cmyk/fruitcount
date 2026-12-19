package com.dnthach.fruitcount.view;

import android.graphics.Bitmap;
import android.os.Handler;
import android.os.Looper;
import android.util.LruCache;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ImageView;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.recyclerview.widget.RecyclerView;

import com.dnthach.fruitcount.R;
import com.dnthach.fruitcount.data.Analysis;
import com.dnthach.fruitcount.util.Fruit;
import com.dnthach.fruitcount.util.Iso;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Danh sách lần phân tích (Lịch sử) — ảnh thu nhỏ giải mã ở luồng nền, có bộ nhớ đệm. */
public class AnalysisAdapter extends RecyclerView.Adapter<AnalysisAdapter.Holder> {
    public interface Listener {
        void onOpen(Analysis a);

        void onLongPress(Analysis a);
    }

    private final List<Analysis> items = new ArrayList<>();
    private final Listener listener;
    private Map<String, String> plotNames;
    private final LruCache<String, Bitmap> cache = new LruCache<>(60);
    private final ExecutorService decoder = Executors.newSingleThreadExecutor();
    private final Handler main = new Handler(Looper.getMainLooper());

    public AnalysisAdapter(Listener listener) {
        this.listener = listener;
    }

    public void submit(List<Analysis> list) {
        items.clear();
        items.addAll(list);
        notifyDataSetChanged();
    }

    public void setPlotNames(Map<String, String> names) {
        plotNames = names;
        notifyDataSetChanged();
    }

    public void shutdown() {
        decoder.shutdownNow();
    }

    @NonNull
    @Override
    public Holder onCreateViewHolder(@NonNull ViewGroup parent, int viewType) {
        return new Holder(LayoutInflater.from(parent.getContext()).inflate(R.layout.item_analysis, parent, false));
    }

    @Override
    public void onBindViewHolder(@NonNull Holder h, int position) {
        Analysis a = items.get(position);
        String crop = a.mainCrop();
        StringBuilder crops = new StringBuilder();
        for (String c : a.crops) crops.append(crops.length() > 0 ? ", " : "").append(Fruit.cropName(c));
        boolean video = "video".equals(a.kind);
        h.title.setText(a.total + " " + Fruit.unit(crop) + (crops.length() > 0 ? " · " + crops : "") + (video ? " · video" : ""));
        String plot = plotNames != null && a.plotId != null ? plotNames.get(a.plotId) : null;
        String from = "device".equals(a.engine) ? " · đếm trên điện thoại" : "android".equals(a.source) ? " · từ app" : "";
        h.sub.setText(Iso.pretty(a.createdAt) + (plot != null ? " · " + plot : "") + from);
        h.sync.setVisibility(a.pending ? View.VISIBLE : View.GONE);
        int pct = a.total > 0 ? Math.round(a.ripe * 100f / a.total) : 0;
        h.ripe.setText(Fruit.ripeName(crop, "chin") + " " + a.ripe + " · " + Fruit.ripeName(crop, "chua_chin") + " " + a.unripe
                + " · Hỏng " + a.bad + " · " + pct + "%");

        h.thumb.setImageBitmap(null);
        h.thumb.setTag(a.id);
        Bitmap cached = cache.get(a.id);
        if (cached != null) {
            h.thumb.setImageBitmap(cached);
        } else if (a.thumb != null) {
            decoder.execute(() -> {
                Bitmap b = a.thumbBitmap();
                if (b == null) return;
                cache.put(a.id, b);
                main.post(() -> {
                    if (a.id.equals(h.thumb.getTag())) h.thumb.setImageBitmap(b);
                });
            });
        }
        h.itemView.setOnClickListener(v -> listener.onOpen(a));
        h.itemView.setOnLongClickListener(v -> {
            listener.onLongPress(a);
            return true;
        });
    }

    @Override
    public int getItemCount() {
        return items.size();
    }

    static class Holder extends RecyclerView.ViewHolder {
        final ImageView thumb;
        final TextView title;
        final TextView sub;
        final TextView ripe;
        final TextView sync;

        Holder(View v) {
            super(v);
            thumb = v.findViewById(R.id.thumb);
            title = v.findViewById(R.id.title);
            sub = v.findViewById(R.id.sub);
            ripe = v.findViewById(R.id.ripe);
            sync = v.findViewById(R.id.syncBadge);
        }
    }
}
