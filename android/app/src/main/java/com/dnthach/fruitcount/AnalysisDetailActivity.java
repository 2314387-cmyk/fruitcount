package com.dnthach.fruitcount;

import android.content.Intent;
import android.graphics.Bitmap;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.widget.TextView;

import androidx.activity.EdgeToEdge;
import androidx.appcompat.app.AppCompatActivity;

import com.dnthach.fruitcount.data.Analysis;
import com.dnthach.fruitcount.data.AnalysisRepo;
import com.dnthach.fruitcount.util.FileSaver;
import com.dnthach.fruitcount.util.Iso;
import com.dnthach.fruitcount.util.Ui;
import com.dnthach.fruitcount.view.ResultPanel;
import com.google.android.material.appbar.MaterialToolbar;
import com.google.android.material.dialog.MaterialAlertDialogBuilder;

import java.io.File;
import java.io.FileOutputStream;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Chi tiết một lần phân tích (đọc từ Firestore): ảnh thu nhỏ có viền chấm, số trên từng quả, thống kê. */
public class AnalysisDetailActivity extends AppCompatActivity {
    public static final String EXTRA_ID = "id";

    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final Handler main = new Handler(Looper.getMainLooper());
    private ResultPanel panel;
    private TextView errorText;
    private Analysis analysis;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        setContentView(R.layout.activity_detail);
        Ui.applyInsets(findViewById(R.id.root));
        MaterialToolbar toolbar = findViewById(R.id.toolbar);
        toolbar.setNavigationOnClickListener(v -> finish());
        toolbar.setTitle("Chi tiết phân tích");
        errorText = findViewById(R.id.errorText);
        panel = new ResultPanel(this);
        panel.showPending();

        String id = getIntent().getStringExtra(EXTRA_ID);
        findViewById(R.id.shareButton).setOnClickListener(v -> share());
        findViewById(R.id.webButton).setOnClickListener(v -> startActivity(new Intent(this, WebAppActivity.class)
                .putExtra(WebAppActivity.EXTRA_ROUTE, "/analysis/" + id)));
        findViewById(R.id.trashButton).setOnClickListener(v -> confirmTrash());

        if (id == null) {
            showError("Thiếu mã lần phân tích.");
            return;
        }
        AnalysisRepo.get(id).addOnSuccessListener(doc -> {
            Analysis a = Analysis.from(doc);
            if (a == null) {
                showError("Không tìm thấy lần phân tích này (có thể đã bị xoá).");
                return;
            }
            analysis = a;
            io.execute(() -> {
                Bitmap b = a.thumbBitmap();
                main.post(() -> {
                    if (isDestroyed()) return;
                    if (b == null) {
                        showError("Lần phân tích này không có ảnh thu nhỏ.");
                        return;
                    }
                    panel.resultView.setImage(b);
                    String meta = Iso.pretty(a.createdAt)
                            + (a.isVideo() ? " · video" + (a.frames > 0 ? ", " + a.frames + " khung" : "") + " · ảnh là khung hình đại diện" : "")
                            + (a.yieldG > 0 ? String.format(java.util.Locale.getDefault(), " · ước %.1f kg quả chín", a.yieldG / 1000) : "")
                            + ("device".equals(a.engine) ? " · đếm trên điện thoại" : "android".equals(a.source) ? " · đếm từ app" : " · đếm trên web")
                            + (a.pending ? "\nĐã lưu trên máy, chờ đồng bộ lên Firebase khi có mạng." : "");
                    panel.show(a.toResult(b.getWidth(), b.getHeight()), a.cropMode, meta);
                });
            });
        }).addOnFailureListener(e -> showError("Không tải được: " + e.getMessage()));
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        io.shutdownNow();
    }

    private void share() {
        Bitmap b = panel.resultView.renderImage();
        if (b == null) return;
        try {
            File f = new File(getCacheDir(), "ket_qua_" + System.currentTimeMillis() + ".png");
            try (FileOutputStream out = new FileOutputStream(f)) {
                b.compress(Bitmap.CompressFormat.PNG, 100, out);
            }
            FileSaver.share(this, f, "image/png", "Chia sẻ ảnh kết quả");
        } catch (Exception e) {
            showError("Không chia sẻ được: " + e.getMessage());
        }
    }

    private void confirmTrash() {
        if (analysis == null) return;
        new MaterialAlertDialogBuilder(this)
                .setTitle("Chuyển vào thùng rác?")
                .setMessage("Khôi phục được trong 30 ngày ở trang Thùng rác của FruitCount.")
                .setPositiveButton("Chuyển", (d, w) -> AnalysisRepo.trash(analysis.id)
                        .addOnSuccessListener(v -> finish())
                        .addOnFailureListener(e -> showError("Không chuyển được: " + e.getMessage())))
                .setNegativeButton("Huỷ", null)
                .show();
    }

    private void showError(String message) {
        errorText.setText(message);
        errorText.setVisibility(View.VISIBLE);
    }
}
