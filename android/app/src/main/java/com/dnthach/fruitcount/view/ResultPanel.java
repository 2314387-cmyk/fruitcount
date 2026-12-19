package com.dnthach.fruitcount.view;

import android.app.Activity;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.view.View;
import android.widget.TextView;

import androidx.recyclerview.widget.LinearLayoutManager;
import androidx.recyclerview.widget.RecyclerView;

import com.dnthach.fruitcount.R;
import com.dnthach.fruitcount.net.AnalyzeResult;
import com.dnthach.fruitcount.net.Detection;
import com.dnthach.fruitcount.util.Fruit;
import com.google.android.material.chip.Chip;
import com.google.android.material.chip.ChipGroup;

import java.util.List;
import java.util.Locale;

/** Phần hiển thị kết quả dùng chung cho Đếm nhanh và Chi tiết lịch sử: ảnh, tổng số, mức chín, lời khuyên, danh sách. */
public class ResultPanel {
    public final ResultView resultView;
    private final TextView totalText, unitText, adviceText, detailText, metaText, itemsTitle;
    private final ChipGroup chips;
    private final DetectionAdapter adapter;
    private AnalyzeResult result;
    private String cropHint = "";

    public ResultPanel(Activity a) {
        resultView = a.findViewById(R.id.resultView);
        totalText = a.findViewById(R.id.totalText);
        unitText = a.findViewById(R.id.unitText);
        adviceText = a.findViewById(R.id.adviceText);
        detailText = a.findViewById(R.id.detailText);
        metaText = a.findViewById(R.id.metaText);
        itemsTitle = a.findViewById(R.id.itemsTitle);
        chips = a.findViewById(R.id.chips);
        RecyclerView list = a.findViewById(R.id.itemsList);
        list.setLayoutManager(new LinearLayoutManager(a));
        adapter = new DetectionAdapter(d -> {
            resultView.select(d.id);
            showDetail(d);
        });
        list.setAdapter(adapter);
        resultView.setOnPickListener(this::showDetail);
    }

    /** Ảnh đang chờ đếm: xoá kết quả cũ. */
    public void showPending() {
        result = null;
        resultView.setResult(null);
        totalText.setText("…");
        unitText.setText("");
        chips.removeAllViews();
        adviceText.setText("");
        metaText.setText("");
        detailText.setVisibility(View.GONE);
        itemsTitle.setVisibility(View.GONE);
        adapter.submit(java.util.Collections.emptyList(), null);
    }

    public void show(AnalyzeResult r, String cropMode, String meta) {
        result = r;
        resultView.setResult(r);
        List<String> crops = r.crops();
        cropHint = crops.size() == 1 ? crops.get(0) : (cropMode != null && !cropMode.equals("auto") ? cropMode : "");
        totalText.setText(String.valueOf(r.total()));
        StringBuilder names = new StringBuilder();
        for (String c : crops) names.append(names.length() > 0 ? ", " : "").append(Fruit.cropName(c));
        unitText.setText(Fruit.unit(cropHint) + (r.isVideo() ? ", mỗi quả đếm một lần" : "") + (names.length() > 0 ? " · " + names : ""));

        chips.removeAllViews();
        for (String key : Fruit.RIPE_KEYS) addChip(Fruit.ripeName(cropHint, key) + "  " + r.count(key), Fruit.color(key));
        int unsure = r.total() - r.count("chin") - r.count("chua_chin") - r.count("hong");
        if (unsure > 0) addChip("Chưa rõ  " + unsure, Fruit.color("chua_ro"));

        if (r.total() == 0) {
            adviceText.setText(r.isVideo() ? "Không thấy quả nào trong video. Quay chậm, gần hơn, đủ sáng hoặc chọn đúng loại quả."
                    : "Không thấy quả nào. Thử chụp gần hơn, đủ sáng, hoặc chọn đúng loại quả.");
        } else {
            int pct = Math.round(r.count("chin") * 100f / r.total());
            adviceText.setText("carot".equals(cropHint)
                    ? "Tỉ lệ củ đạt chuẩn " + pct + "%."
                    : pct >= 80 ? "Tỉ lệ chín " + pct + "% — nên thu hoạch." : "Tỉ lệ chín " + pct + "% — chưa nên thu hoạch (mốc 80%).");
        }
        resultView.post(() -> {
            String m = meta == null ? "" : meta;
            if (resultView.hasHiddenNumbers()) m += (m.isEmpty() ? "" : "\n") + "Quả nhỏ chưa ghi số trên ảnh: chạm vào quả hoặc chọn trong danh sách.";
            metaText.setText(m);
        });
        detailText.setVisibility(View.GONE);
        adapter.submit(r.items, r.numbering());
        itemsTitle.setText(r.isVideo() ? "Quả thấy trong khung hình đại diện" : itemsTitle.getContext().getString(R.string.items_title));
        itemsTitle.setVisibility(r.items.isEmpty() ? View.GONE : View.VISIBLE);
    }

    private void addChip(String text, int color) {
        Chip c = new Chip(chips.getContext());
        c.setText(text);
        c.setTextColor(color);
        c.setChipBackgroundColor(ColorStateList.valueOf(Color.argb(40, Color.red(color), Color.green(color), Color.blue(color))));
        c.setChipStrokeColor(ColorStateList.valueOf(color));
        c.setChipStrokeWidth(1f * chips.getResources().getDisplayMetrics().density);
        c.setClickable(false);
        chips.addView(c);
    }

    private void showDetail(Detection d) {
        if (d == null || result == null) {
            detailText.setVisibility(View.GONE);
            return;
        }
        Integer n = resultView.numberOf(d.id);
        detailText.setText(String.format(Locale.getDefault(), "%s số %d: %s · %s · tin cậy %d%% · %d×%d px",
                Fruit.capitalize(Fruit.unit(d.crop)), n == null ? d.id : n, Fruit.cropName(d.crop),
                Fruit.ripeName(d.crop, d.ripeness), Math.round(d.conf * 100), Math.round(d.box.width()), Math.round(d.box.height())));
        detailText.setTextColor(Fruit.color(d.ripeness));
        detailText.setVisibility(View.VISIBLE);
    }

    public String cropHint() {
        return cropHint;
    }
}
