package com.dnthach.fruitcount.view;

import android.content.res.ColorStateList;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.recyclerview.widget.RecyclerView;

import com.dnthach.fruitcount.R;
import com.dnthach.fruitcount.net.Detection;
import com.dnthach.fruitcount.util.Fruit;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/** Danh sách từng quả bên dưới ảnh (RecyclerView). */
public class DetectionAdapter extends RecyclerView.Adapter<DetectionAdapter.Holder> {
    public interface OnClick {
        void onClick(Detection d);
    }

    private final List<Detection> items = new ArrayList<>();
    private Map<Integer, Integer> order;
    private final OnClick onClick;

    public DetectionAdapter(OnClick onClick) {
        this.onClick = onClick;
    }

    /** Sắp theo số thứ tự ghi trên ảnh. */
    public void submit(List<Detection> list, Map<Integer, Integer> numbering) {
        items.clear();
        items.addAll(list);
        order = numbering;
        items.sort((a, b) -> Integer.compare(num(a), num(b)));
        notifyDataSetChanged();
    }

    private int num(Detection d) {
        Integer n = order == null ? null : order.get(d.id);
        return n == null ? d.id : n;
    }

    @NonNull
    @Override
    public Holder onCreateViewHolder(@NonNull ViewGroup parent, int viewType) {
        return new Holder(LayoutInflater.from(parent.getContext()).inflate(R.layout.item_detection, parent, false));
    }

    @Override
    public void onBindViewHolder(@NonNull Holder h, int position) {
        Detection d = items.get(position);
        h.dot.setBackgroundTintList(ColorStateList.valueOf(Fruit.color(d.ripeness)));
        h.label.setText(String.format(Locale.getDefault(), "%s số %d · %s · %s",
                Fruit.capitalize(Fruit.unit(d.crop)), num(d), Fruit.cropName(d.crop), Fruit.ripeName(d.crop, d.ripeness)));
        h.conf.setText(String.format(Locale.US, "%d%%", Math.round(d.conf * 100)));
        h.itemView.setOnClickListener(v -> onClick.onClick(d));
    }

    @Override
    public int getItemCount() {
        return items.size();
    }

    static class Holder extends RecyclerView.ViewHolder {
        final View dot;
        final TextView label;
        final TextView conf;

        Holder(View v) {
            super(v);
            dot = v.findViewById(R.id.dot);
            label = v.findViewById(R.id.label);
            conf = v.findViewById(R.id.conf);
        }
    }
}
