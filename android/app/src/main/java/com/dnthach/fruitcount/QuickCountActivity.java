package com.dnthach.fruitcount;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.location.Location;
import android.location.LocationManager;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.widget.AdapterView;
import android.widget.ArrayAdapter;
import android.widget.Spinner;
import android.widget.TextView;
import android.widget.Toast;

import androidx.activity.EdgeToEdge;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.PickVisualMediaRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;

import com.dnthach.fruitcount.data.AnalysisRepo;
import com.dnthach.fruitcount.data.Plot;
import com.dnthach.fruitcount.net.AnalyzeResult;
import com.dnthach.fruitcount.net.ApiClient;
import com.dnthach.fruitcount.net.ServerStore;
import com.dnthach.fruitcount.util.FileSaver;
import com.dnthach.fruitcount.util.Fruit;
import com.dnthach.fruitcount.util.ImageUtil;
import com.dnthach.fruitcount.util.SharedInbox;
import com.dnthach.fruitcount.util.Ui;
import com.dnthach.fruitcount.view.ResultPanel;
import com.google.android.material.appbar.MaterialToolbar;
import com.google.android.material.button.MaterialButton;

import java.io.File;
import java.io.FileOutputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Đếm nhanh — viết hoàn toàn bằng Java: chụp / chọn ảnh → gửi máy chủ phân tích → vẽ viền chấm và số trên từng quả
 * → lưu vào lịch sử trên Firebase (Firestore), hiện luôn ở trang Lịch sử của bản web.
 */
public class QuickCountActivity extends AppCompatActivity {
    private static final String CROP_KEY = "quick_crop";

    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final Handler main = new Handler(Looper.getMainLooper());

    private Spinner cropSpinner, plotSpinner;
    private MaterialButton takeButton, pickButton, saveButton;
    private View busyRow, resultCard;
    private TextView busyText, errorText;
    private ResultPanel panel;

    private final List<Plot> plots = new ArrayList<>();
    private ImageUtil.Prepared photo;
    private AnalyzeResult result;
    private Uri captureUri;
    private int runId;
    private boolean saved;

    private ActivityResultLauncher<Uri> takePicture;
    private ActivityResultLauncher<PickVisualMediaRequest> pickPhoto;
    private ActivityResultLauncher<String> askCamera;
    private ActivityResultLauncher<String[]> askLocation;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        setContentView(R.layout.activity_quick);
        Ui.applyInsets(findViewById(R.id.root));
        MaterialToolbar toolbar = findViewById(R.id.toolbar);
        toolbar.setNavigationOnClickListener(v -> finish());

        cropSpinner = findViewById(R.id.cropSpinner);
        plotSpinner = findViewById(R.id.plotSpinner);
        takeButton = findViewById(R.id.takeButton);
        pickButton = findViewById(R.id.pickButton);
        saveButton = findViewById(R.id.saveButton);
        busyRow = findViewById(R.id.busyRow);
        busyText = findViewById(R.id.busyText);
        errorText = findViewById(R.id.errorText);
        resultCard = findViewById(R.id.resultCard);
        panel = new ResultPanel(this);

        // ----- loại quả -----
        ArrayAdapter<String> crops = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, Fruit.CROP_NAMES);
        crops.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        cropSpinner.setAdapter(crops);
        String savedCrop = getSharedPreferences("fruitcount", MODE_PRIVATE).getString(CROP_KEY, "auto");
        for (int i = 0; i < Fruit.CROP_KEYS.length; i++) if (Fruit.CROP_KEYS[i].equals(savedCrop)) cropSpinner.setSelection(i);
        cropSpinner.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
            private boolean first = true;

            @Override
            public void onItemSelected(AdapterView<?> parent, View view, int position, long id) {
                getSharedPreferences("fruitcount", MODE_PRIVATE).edit().putString(CROP_KEY, selectedCrop()).apply();
                if (first) {
                    first = false;
                    return;
                }
                if (photo != null) analyze(); // đổi loại quả → đếm lại ảnh đang có
            }

            @Override
            public void onNothingSelected(AdapterView<?> parent) {
            }
        });

        // ----- lô (Firestore) -----
        setPlotItems();
        AnalysisRepo.loadPlots().addOnSuccessListener(list -> {
            plots.clear();
            plots.addAll(list);
            setPlotItems();
        });

        // ----- lấy ảnh -----
        takePicture = registerForActivityResult(new ActivityResultContracts.TakePicture(), ok -> {
            if (Boolean.TRUE.equals(ok) && captureUri != null) usePhoto(captureUri);
        });
        pickPhoto = registerForActivityResult(new ActivityResultContracts.PickVisualMedia(), uri -> {
            if (uri != null) usePhoto(uri);
        });
        askCamera = registerForActivityResult(new ActivityResultContracts.RequestPermission(), granted -> {
            if (Boolean.TRUE.equals(granted)) launchCamera();
            else showError("Chưa cho phép app dùng camera. Có thể bật lại trong Cài đặt → Ứng dụng → FruitCount → Quyền.");
        });
        askLocation = registerForActivityResult(new ActivityResultContracts.RequestMultiplePermissions(), r -> save());

        takeButton.setOnClickListener(v -> {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) launchCamera();
            else askCamera.launch(Manifest.permission.CAMERA);
        });
        pickButton.setOnClickListener(v -> pickPhoto.launch(new PickVisualMediaRequest.Builder()
                .setMediaType(ActivityResultContracts.PickVisualMedia.ImageOnly.INSTANCE).build()));
        saveButton.setOnClickListener(v -> {
            if (!hasLocation() && !getSharedPreferences("fruitcount", MODE_PRIVATE).getBoolean("asked_location", false)) {
                // hỏi một lần: gắn vị trí GPS vào lần đếm (hiện trên Bản đồ của web)
                getSharedPreferences("fruitcount", MODE_PRIVATE).edit().putBoolean("asked_location", true).apply();
                askLocation.launch(new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION});
            } else {
                save();
            }
        });
        findViewById(R.id.shareButton).setOnClickListener(v -> shareImage());
        findViewById(R.id.webButton).setOnClickListener(v -> openInWeb());
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        io.shutdownNow();
    }

    private String selectedCrop() {
        int i = cropSpinner.getSelectedItemPosition();
        return i >= 0 && i < Fruit.CROP_KEYS.length ? Fruit.CROP_KEYS[i] : "auto";
    }

    private void setPlotItems() {
        List<String> names = new ArrayList<>();
        names.add("Không gắn lô");
        for (Plot p : plots) names.add(p.label);
        ArrayAdapter<String> a = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, names);
        a.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        plotSpinner.setAdapter(a);
    }

    private Plot selectedPlot() {
        int i = plotSpinner.getSelectedItemPosition();
        return i > 0 && i - 1 < plots.size() ? plots.get(i - 1) : null;
    }

    private void launchCamera() {
        try {
            File f = new File(getCacheDir(), "chup_" + System.currentTimeMillis() + ".jpg");
            captureUri = FileProvider.getUriForFile(this, getPackageName() + ".files", f);
            takePicture.launch(captureUri);
        } catch (Exception e) {
            showError("Không mở được camera: " + e.getMessage());
        }
    }

    // ================= đếm =================

    private void usePhoto(Uri uri) {
        errorText.setVisibility(View.GONE);
        setBusy(true, "Đang chuẩn bị ảnh…");
        io.execute(() -> {
            try {
                ImageUtil.Prepared p = ImageUtil.prepare(this, uri);
                main.post(() -> {
                    photo = p;
                    result = null;
                    saved = false;
                    resultCard.setVisibility(View.VISIBLE);
                    panel.resultView.setImage(p.bitmap);
                    panel.showPending();
                    analyze();
                });
            } catch (Exception e) {
                main.post(() -> {
                    setBusy(false, "");
                    showError("Không đọc được ảnh: " + e.getMessage());
                });
            }
        });
    }

    private void analyze() {
        if (photo == null) return;
        final int id = ++runId;
        final File file = photo.file;
        final String crop = selectedCrop();
        final String server = ServerStore.get(this);
        errorText.setVisibility(View.GONE);
        saveButton.setEnabled(false);
        panel.showPending();
        setBusy(true, "Đang gửi ảnh lên máy chủ và đếm…");
        io.execute(() -> {
            try {
                AnalyzeResult r = ApiClient.analyzeImage(server, file, crop);
                main.post(() -> {
                    if (id != runId || isDestroyed()) return;
                    setBusy(false, "");
                    result = r;
                    panel.show(r, crop, String.format(Locale.getDefault(),
                            "Máy chủ đếm trong %.1f giây · ảnh %d×%d px", r.ms / 1000.0, r.width, r.height));
                    saveButton.setEnabled(true);
                    saveButton.setText(R.string.save_firebase);
                });
            } catch (Exception e) {
                main.post(() -> {
                    if (id != runId || isDestroyed()) return;
                    setBusy(false, "");
                    showError(e.getMessage());
                });
            }
        });
    }

    // ================= lưu / chia sẻ =================

    private void save() {
        if (result == null || photo == null || saved) return;
        saveButton.setEnabled(false);
        saveButton.setText("Đang lưu…");
        Map<String, Object> gps = lastLocation();
        AnalysisRepo.saveQuickCount(result, photo.bitmap, photo.file.getName(), selectedCrop(), selectedPlot(), gps)
                .addOnSuccessListener(v -> {
                    saved = true;
                    saveButton.setText("Đã lưu vào lịch sử ✓");
                    Toast.makeText(this, "Đã lưu lên Firebase — xem ở Lịch sử (app và web)", Toast.LENGTH_LONG).show();
                })
                .addOnFailureListener(e -> {
                    saveButton.setEnabled(true);
                    saveButton.setText(R.string.save_firebase);
                    showError("Không lưu được: " + e.getMessage());
                });
        // Firestore ghi vào bộ nhớ máy trước: mất mạng vẫn lưu, có mạng lại tự đồng bộ
    }

    private boolean hasLocation() {
        return ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
                || ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    @SuppressLint("MissingPermission")
    private Map<String, Object> lastLocation() {
        if (!hasLocation()) return null;
        try {
            LocationManager lm = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
            Location best = null;
            for (String provider : lm.getProviders(true)) {
                Location l = lm.getLastKnownLocation(provider);
                if (l != null && (best == null || l.getTime() > best.getTime())) best = l;
            }
            if (best == null) return null;
            Map<String, Object> gps = new HashMap<>();
            gps.put("lat", Math.round(best.getLatitude() * 1e6) / 1e6);
            gps.put("lng", Math.round(best.getLongitude() * 1e6) / 1e6);
            return gps;
        } catch (Exception e) {
            return null;
        }
    }

    private void shareImage() {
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

    /** Gửi ảnh sang trang Phân tích của FruitCount (web): chọn lô, xem chi tiết, sửa khung… */
    private void openInWeb() {
        if (photo == null) return;
        SharedInbox.add(photo.file.getAbsolutePath(), photo.file.getName(), "image/jpeg");
        startActivity(new Intent(this, WebAppActivity.class));
    }

    private void setBusy(boolean busy, String text) {
        busyRow.setVisibility(busy ? View.VISIBLE : View.GONE);
        busyText.setText(text);
        takeButton.setEnabled(!busy);
        pickButton.setEnabled(!busy);
        cropSpinner.setEnabled(!busy);
    }

    private void showError(String message) {
        errorText.setText(message);
        errorText.setVisibility(View.VISIBLE);
    }
}
