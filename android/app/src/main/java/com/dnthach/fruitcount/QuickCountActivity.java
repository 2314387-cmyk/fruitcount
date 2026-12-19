package com.dnthach.fruitcount;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.res.ColorStateList;
import android.graphics.Bitmap;
import android.location.Location;
import android.location.LocationManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.Parcelable;
import android.view.View;
import android.widget.ArrayAdapter;
import android.widget.TextView;

import androidx.activity.EdgeToEdge;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.PickVisualMediaRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.core.widget.NestedScrollView;

import com.dnthach.fruitcount.ai.BitmapSource;
import com.dnthach.fruitcount.ai.Engine;
import com.dnthach.fruitcount.ai.OnDevice;
import com.dnthach.fruitcount.ai.VideoAnalyzer;
import com.dnthach.fruitcount.data.AnalysisRepo;
import com.dnthach.fruitcount.data.Plot;
import com.dnthach.fruitcount.net.AnalyzeResult;
import com.dnthach.fruitcount.net.ApiClient;
import com.dnthach.fruitcount.net.ServerStore;
import com.dnthach.fruitcount.util.FileSaver;
import com.dnthach.fruitcount.util.Fruit;
import com.dnthach.fruitcount.util.ImageUtil;
import com.dnthach.fruitcount.util.Net;
import com.dnthach.fruitcount.util.SharedInbox;
import com.dnthach.fruitcount.util.Ui;
import com.dnthach.fruitcount.view.ResultPanel;
import com.google.android.material.appbar.MaterialToolbar;
import com.google.android.material.button.MaterialButton;
import com.google.android.material.button.MaterialButtonToggleGroup;
import com.google.android.material.progressindicator.LinearProgressIndicator;
import com.google.android.material.textfield.MaterialAutoCompleteTextView;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Đếm quả (ảnh hoặc video). Mặc định AI chạy ngay trên điện thoại nên dùng được cả khi không có mạng
 * (lên rừng, lên núi); có máy chủ trên laptop thì có thể dùng máy chủ. Kết quả lưu vào Firestore:
 * mất mạng vẫn lưu trên máy và tự đồng bộ lên Firebase khi có mạng lại, hiện ở Lịch sử của app và web.
 */
public class QuickCountActivity extends AppCompatActivity {
    private static final String CROP_KEY = "quick_crop", ENGINE_KEY = "engine_mode";

    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final Handler main = new Handler(Looper.getMainLooper());

    private MaterialAutoCompleteTextView cropInput, plotInput;
    private MaterialButtonToggleGroup engineGroup;
    private MaterialButton takeButton, pickButton, recordButton, pickVideoButton, saveButton;
    private View busyCard, resultCard, webButton;
    private TextView busyText, errorText, statusBanner, engineHint, saveStatus;
    private LinearProgressIndicator busyProgress;
    private NestedScrollView scroll;
    private ResultPanel panel;
    private SharedPreferences prefs;
    private Object netWatch;
    private boolean online = true;

    private final List<Plot> plots = new ArrayList<>();
    private int cropIndex, plotIndex;
    private ImageUtil.Prepared photo;
    private Uri video;
    private Bitmap shownImage;
    private AnalyzeResult result;
    private Uri captureUri;
    private int runId;
    private volatile boolean cancelled;
    private boolean saved;

    private ActivityResultLauncher<Uri> takePicture, takeVideo;
    private ActivityResultLauncher<PickVisualMediaRequest> pickPhoto, pickVideo;
    private ActivityResultLauncher<String> askCamera;
    private ActivityResultLauncher<String[]> askLocation;
    private Runnable afterCamera;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (com.google.firebase.auth.FirebaseAuth.getInstance().getCurrentUser() == null) {
            // mở từ "Chia sẻ" khi chưa đăng nhập → đăng nhập trước
            startActivity(new Intent(this, LoginActivity.class));
            finish();
            return;
        }
        EdgeToEdge.enable(this);
        setContentView(R.layout.activity_quick);
        Ui.applyInsets(findViewById(R.id.root));
        MaterialToolbar toolbar = findViewById(R.id.toolbar);
        toolbar.setNavigationOnClickListener(v -> finish());
        prefs = getSharedPreferences("fruitcount", MODE_PRIVATE);
        OnDevice.preload(this);

        scroll = findViewById(R.id.scroll);
        cropInput = findViewById(R.id.cropInput);
        plotInput = findViewById(R.id.plotInput);
        engineGroup = findViewById(R.id.engineGroup);
        engineHint = findViewById(R.id.engineHint);
        statusBanner = findViewById(R.id.statusBanner);
        takeButton = findViewById(R.id.takeButton);
        pickButton = findViewById(R.id.pickButton);
        recordButton = findViewById(R.id.recordButton);
        pickVideoButton = findViewById(R.id.pickVideoButton);
        saveButton = findViewById(R.id.saveButton);
        saveStatus = findViewById(R.id.saveStatus);
        busyCard = findViewById(R.id.busyCard);
        busyText = findViewById(R.id.busyText);
        busyProgress = findViewById(R.id.busyProgress);
        errorText = findViewById(R.id.errorText);
        resultCard = findViewById(R.id.resultCard);
        webButton = findViewById(R.id.webButton);
        panel = new ResultPanel(this);

        // ----- loại quả -----
        cropInput.setAdapter(new ArrayAdapter<>(this, android.R.layout.simple_list_item_1, Fruit.CROP_NAMES));
        String savedCrop = prefs.getString(CROP_KEY, "auto");
        for (int i = 0; i < Fruit.CROP_KEYS.length; i++) if (Fruit.CROP_KEYS[i].equals(savedCrop)) cropIndex = i;
        cropInput.setText(Fruit.CROP_NAMES[cropIndex], false);
        cropInput.setOnItemClickListener((parent, view, position, id) -> {
            if (position == cropIndex) return;
            cropIndex = position;
            prefs.edit().putString(CROP_KEY, selectedCrop()).apply();
            if (photo != null || video != null) analyze(); // đổi loại quả → đếm lại
        });

        // ----- lô (Firestore, offline dùng bản lưu trên máy) -----
        setPlotItems();
        plotInput.setOnItemClickListener((parent, view, position, id) -> plotIndex = position);
        AnalysisRepo.loadPlots().addOnSuccessListener(this, list -> {
            plots.clear();
            plots.addAll(list);
            setPlotItems();
        });

        // ----- bộ phân tích -----
        String mode = prefs.getString(ENGINE_KEY, "auto");
        engineGroup.check("device".equals(mode) ? R.id.engineDevice : "server".equals(mode) ? R.id.engineServer : R.id.engineAuto);
        engineGroup.addOnButtonCheckedListener((g, id, checked) -> {
            if (!checked) return;
            prefs.edit().putString(ENGINE_KEY, engineMode()).apply();
            updateStatus();
        });

        // ----- lấy ảnh / video -----
        takePicture = registerForActivityResult(new ActivityResultContracts.TakePicture(), ok -> {
            if (Boolean.TRUE.equals(ok) && captureUri != null) usePhoto(captureUri);
        });
        takeVideo = registerForActivityResult(new ActivityResultContracts.CaptureVideo(), ok -> {
            if (Boolean.TRUE.equals(ok) && captureUri != null) useVideo(captureUri);
        });
        pickPhoto = registerForActivityResult(new ActivityResultContracts.PickVisualMedia(), uri -> {
            if (uri != null) usePhoto(uri);
        });
        pickVideo = registerForActivityResult(new ActivityResultContracts.PickVisualMedia(), uri -> {
            if (uri != null) useVideo(uri);
        });
        askCamera = registerForActivityResult(new ActivityResultContracts.RequestPermission(), granted -> {
            if (Boolean.TRUE.equals(granted) && afterCamera != null) afterCamera.run();
            else showError("Chưa cho phép app dùng camera. Có thể bật lại trong Cài đặt → Ứng dụng → FruitCount → Quyền.");
        });
        askLocation = registerForActivityResult(new ActivityResultContracts.RequestMultiplePermissions(), r -> save());

        takeButton.setOnClickListener(v -> withCamera(this::launchCamera));
        recordButton.setOnClickListener(v -> withCamera(this::launchVideo));
        pickButton.setOnClickListener(v -> pickPhoto.launch(new PickVisualMediaRequest.Builder()
                .setMediaType(ActivityResultContracts.PickVisualMedia.ImageOnly.INSTANCE).build()));
        pickVideoButton.setOnClickListener(v -> pickVideo.launch(new PickVisualMediaRequest.Builder()
                .setMediaType(ActivityResultContracts.PickVisualMedia.VideoOnly.INSTANCE).build()));
        findViewById(R.id.cancelButton).setOnClickListener(v -> {
            cancelled = true;
            runId++;
            setBusy(false, "");
        });
        saveButton.setOnClickListener(v -> {
            if (!hasLocation() && !prefs.getBoolean("asked_location", false)) {
                // hỏi một lần: gắn vị trí GPS vào lần đếm (hiện trên Bản đồ của web)
                prefs.edit().putBoolean("asked_location", true).apply();
                askLocation.launch(new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION});
            } else {
                save();
            }
        });
        findViewById(R.id.shareButton).setOnClickListener(v -> shareImage());
        webButton.setOnClickListener(v -> openInWeb());

        updateStatus();
        if (savedInstanceState == null) handleShare(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        handleShare(intent);
    }

    @Override
    protected void onStart() {
        super.onStart();
        if (statusBanner == null) return;
        netWatch = Net.watch(this, on -> {
            online = on;
            updateStatus();
        });
    }

    @Override
    protected void onStop() {
        super.onStop();
        Net.stop(this, netWatch);
        netWatch = null;
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        cancelled = true;
        io.shutdownNow();
    }

    /** Ảnh / video "Chia sẻ" từ Thư viện ảnh hoặc ứng dụng khác → đếm luôn. */
    private void handleShare(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return;
        Uri uri;
        if (Build.VERSION.SDK_INT >= 33) uri = intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri.class);
        else {
            Parcelable p = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            uri = p instanceof Uri ? (Uri) p : null;
        }
        if (uri == null) return;
        String type = intent.getType() == null ? "" : intent.getType();
        if (type.startsWith("video")) useVideo(uri);
        else usePhoto(uri);
    }

    private String selectedCrop() {
        return cropIndex >= 0 && cropIndex < Fruit.CROP_KEYS.length ? Fruit.CROP_KEYS[cropIndex] : "auto";
    }

    private String engineMode() {
        int id = engineGroup.getCheckedButtonId();
        return id == R.id.engineDevice ? "device" : id == R.id.engineServer ? "server" : "auto";
    }

    private void setPlotItems() {
        List<String> names = new ArrayList<>();
        names.add("Không gắn lô");
        for (Plot p : plots) names.add(p.label);
        plotInput.setAdapter(new ArrayAdapter<>(this, android.R.layout.simple_list_item_1, names));
        if (plotIndex >= names.size()) plotIndex = 0;
        plotInput.setText(names.get(plotIndex), false);
    }

    private Plot selectedPlot() {
        return plotIndex > 0 && plotIndex - 1 < plots.size() ? plots.get(plotIndex - 1) : null;
    }

    /** Dòng trạng thái đầu trang: đang dùng gì để đếm, có mạng hay không. */
    private void updateStatus() {
        String mode = engineMode();
        boolean server = ServerStore.last != null;
        String text;
        int icon, tint;
        if ("server".equals(mode)) {
            text = server ? "Đếm bằng máy chủ " + ServerStore.last.url + "." : "Chưa kết nối máy chủ. Chọn “Trên máy” để đếm ngay trên điện thoại.";
            icon = R.drawable.ic_server;
            tint = server ? R.color.ok : R.color.warn;
            engineHint.setText("Ảnh gửi lên máy chủ trên laptop (cần cùng Wi-Fi hoặc cáp USB). Video luôn được đếm trên điện thoại.");
        } else if ("device".equals(mode) || !server) {
            text = "AI chạy ngay trên điện thoại — không cần mạng, không cần máy chủ.";
            icon = R.drawable.ic_phone;
            tint = R.color.ok;
            engineHint.setText("device".equals(mode)
                    ? "Mọi ảnh và video được đếm bằng model AI có sẵn trong app (giống máy chủ)."
                    : "Tự động: có máy chủ thì gửi máy chủ, không thì đếm ngay trên điện thoại.");
        } else {
            text = "Có máy chủ " + ServerStore.last.url + " — mất kết nối sẽ tự đếm trên điện thoại.";
            icon = R.drawable.ic_bolt;
            tint = R.color.ok;
            engineHint.setText("Tự động: có máy chủ thì gửi máy chủ, không thì đếm ngay trên điện thoại.");
        }
        if (!online) {
            text += "\nĐang offline: kết quả lưu trên máy và tự đồng bộ lên Firebase khi có mạng.";
            icon = R.drawable.ic_cloud_off;
            tint = R.color.warn;
        }
        statusBanner.setText(text);
        statusBanner.setCompoundDrawablesRelativeWithIntrinsicBounds(icon, 0, 0, 0);
        statusBanner.setCompoundDrawableTintList(ColorStateList.valueOf(ContextCompat.getColor(this, tint)));
    }

    private void withCamera(Runnable r) {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
            r.run();
        } else {
            afterCamera = r;
            askCamera.launch(Manifest.permission.CAMERA);
        }
    }

    private Uri newCacheUri(String prefix, String ext) {
        File dir = new File(getCacheDir(), "quick");
        if (!dir.exists()) dir.mkdirs();
        File f = new File(dir, prefix + System.currentTimeMillis() + ext);
        return FileProvider.getUriForFile(this, getPackageName() + ".files", f);
    }

    private void launchCamera() {
        try {
            captureUri = newCacheUri("chup_", ".jpg");
            takePicture.launch(captureUri);
        } catch (Exception e) {
            showError("Không mở được camera: " + e.getMessage());
        }
    }

    private void launchVideo() {
        try {
            captureUri = newCacheUri("quay_", ".mp4");
            takeVideo.launch(captureUri);
        } catch (Exception e) {
            showError("Không mở được camera quay video: " + e.getMessage());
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
                    if (isDestroyed()) return;
                    photo = p;
                    video = null;
                    showImage(p.bitmap);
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

    private void useVideo(Uri uri) {
        errorText.setVisibility(View.GONE);
        photo = null;
        video = uri;
        result = null;
        resultCard.setVisibility(View.GONE);
        analyze();
    }

    private void showImage(Bitmap b) {
        shownImage = b;
        result = null;
        saved = false;
        resultCard.setVisibility(View.VISIBLE);
        panel.resultView.setImage(b);
        panel.showPending();
    }

    private void analyze() {
        if (photo == null && video == null) return;
        final int id = ++runId;
        cancelled = false;
        final String crop = selectedCrop();
        final String mode = engineMode();
        errorText.setVisibility(View.GONE);
        saveStatus.setVisibility(View.GONE);
        saveButton.setEnabled(false);
        panel.showPending();
        if (video != null) {
            runVideo(id, video, crop);
            return;
        }
        final ImageUtil.Prepared p = photo;
        final boolean useServer = "server".equals(mode) || ("auto".equals(mode) && ServerStore.last != null);
        final String server = ServerStore.get(this);
        setBusy(true, useServer ? "Đang gửi ảnh lên máy chủ và đếm…" : OnDevice.isReady() ? "Đang đếm trên điện thoại…" : "Đang nạp mô hình AI (lần đầu)…");
        io.execute(() -> {
            String note = null;
            try {
                AnalyzeResult r = null;
                if (useServer) {
                    try {
                        r = ApiClient.analyzeImage(server, p.file, crop);
                    } catch (IOException e) {
                        if ("server".equals(mode)) throw e;
                        note = "Không kết nối được máy chủ nên đã đếm ngay trên điện thoại.";
                    }
                }
                if (r == null) r = onDevice(id, p.bitmap, crop);
                final AnalyzeResult res = r;
                final String n = note;
                main.post(() -> {
                    if (id != runId || isDestroyed()) return;
                    setBusy(false, "");
                    showResult(res, crop, n);
                });
            } catch (Throwable e) {
                main.post(() -> {
                    if (id != runId || isDestroyed()) return;
                    setBusy(false, "");
                    showError(friendly(e));
                });
            }
        });
    }

    private AnalyzeResult onDevice(int id, Bitmap bmp, String crop) throws Exception {
        Engine engine = OnDevice.engine(this);
        main.post(() -> {
            if (id == runId) busyText.setText("Đang đếm trên điện thoại…");
        });
        Engine.Result r = engine.image(new BitmapSource(bmp), crop, (done, total) -> main.post(() -> {
            if (id != runId) return;
            busyProgress.setIndeterminate(false);
            busyProgress.setMax(total);
            busyProgress.setProgressCompat(done, true);
            busyText.setText(String.format(Locale.getDefault(), "Đang đếm trên điện thoại… %d/%d phần ảnh", done, total));
        }));
        return AnalyzeResult.fromEngine(r);
    }

    private void runVideo(int id, Uri uri, String crop) {
        setBusy(true, OnDevice.isReady() ? "Đang đọc video…" : "Đang nạp mô hình AI (lần đầu)…");
        io.execute(() -> {
            try {
                Engine engine = OnDevice.engine(this);
                VideoAnalyzer.Out out = VideoAnalyzer.analyze(this, uri, engine, crop, new VideoAnalyzer.Progress() {
                    @Override
                    public void on(int done, int total, int count) {
                        main.post(() -> {
                            if (id != runId) return;
                            busyProgress.setIndeterminate(false);
                            busyProgress.setMax(total);
                            busyProgress.setProgressCompat(done, true);
                            busyText.setText(String.format(Locale.getDefault(), "Đang đếm video trên điện thoại… khung %d/%d · đã thấy %d quả", done, total, count));
                        });
                    }

                    @Override
                    public boolean cancelled() {
                        return cancelled || id != runId;
                    }
                });
                AnalyzeResult r = AnalyzeResult.fromVideo(out);
                main.post(() -> {
                    if (id != runId || isDestroyed()) return;
                    setBusy(false, "");
                    showImage(out.keyframe);
                    showResult(r, crop, null);
                });
            } catch (InterruptedException e) {
                main.post(() -> setBusy(false, ""));
            } catch (Throwable e) {
                main.post(() -> {
                    if (id != runId || isDestroyed()) return;
                    setBusy(false, "");
                    showError(friendly(e));
                });
            }
        });
    }

    private void showResult(AnalyzeResult r, String crop, String note) {
        result = r;
        saved = false;
        StringBuilder meta = new StringBuilder();
        if (r.isVideo()) {
            meta.append(String.format(Locale.getDefault(), "Đếm trên điện thoại · video %.0f giây · %d khung · %d mã theo dõi → %d quả · %.1f giây",
                    r.durationMs / 1000.0, r.frames, r.rawIds, r.total(), r.ms / 1000.0));
        } else if ("device".equals(r.engine)) {
            meta.append(String.format(Locale.getDefault(), "Đếm trên điện thoại (offline) trong %.1f giây · ảnh %d×%d px · %d lượt AI",
                    r.ms / 1000.0, r.width, r.height, r.passes));
        } else {
            meta.append(String.format(Locale.getDefault(), "Máy chủ đếm trong %.1f giây · ảnh %d×%d px", r.ms / 1000.0, r.width, r.height));
        }
        if (note != null) meta.append("\n").append(note);
        panel.show(r, crop, meta.toString());
        webButton.setVisibility(r.isVideo() ? View.GONE : View.VISIBLE);
        saveButton.setEnabled(true);
        saveButton.setText(R.string.save_firebase);
        saveButton.setIconResource(R.drawable.ic_save);
        scroll.post(() -> scroll.smoothScrollTo(0, resultCard.getTop() - Ui.dp(this, 8)));
    }

    private static String friendly(Throwable e) {
        if (e instanceof OutOfMemoryError) return "Điện thoại không đủ bộ nhớ để chạy AI. Đóng bớt ứng dụng khác rồi thử lại.";
        String m = e.getMessage();
        return m == null || m.isEmpty() ? "Có lỗi khi đếm: " + e.getClass().getSimpleName() : m;
    }

    // ================= lưu / chia sẻ =================

    private void save() {
        if (result == null || shownImage == null || saved) return;
        saved = true;
        saveButton.setEnabled(false);
        String name = video != null
                ? "video_" + new SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(new Date()) + ".mp4"
                : photo != null ? photo.file.getName() : "anh.jpg";
        try {
            // Firestore ghi vào bộ nhớ máy ngay; có mạng thì đồng bộ luôn, không thì tự đồng bộ khi có mạng
            AnalysisRepo.save(result, shownImage, name, selectedCrop(), selectedPlot(), lastLocation())
                    .addOnSuccessListener(this, v -> setSaveStatus(true, null))
                    .addOnFailureListener(this, e -> {
                        saved = false;
                        saveButton.setEnabled(true);
                        setSaveStatus(false, "Không lưu được: " + e.getMessage());
                    });
        } catch (Exception e) {
            saved = false;
            saveButton.setEnabled(true);
            setSaveStatus(false, "Không lưu được: " + e.getMessage());
            return;
        }
        saveButton.setText(R.string.saved);
        saveButton.setIconResource(R.drawable.ic_check_circle);
        setSaveStatus(false, null);
    }

    /** synced: Firebase đã nhận; error: lỗi; còn lại: đã lưu trên máy, chờ đồng bộ. */
    private void setSaveStatus(boolean synced, String error) {
        saveStatus.setVisibility(View.VISIBLE);
        int icon, tint;
        String text;
        if (error != null) {
            text = error;
            icon = R.drawable.ic_error;
            tint = R.color.err;
        } else if (synced) {
            text = "Đã lưu và đồng bộ lên Firebase — xem ở Lịch sử của app và web.";
            icon = R.drawable.ic_cloud_done;
            tint = R.color.ok;
        } else {
            text = online ? "Đã lưu trên máy, đang đồng bộ lên Firebase…" : "Đã lưu trên máy. Đang offline — sẽ tự đồng bộ lên Firebase khi có mạng.";
            icon = R.drawable.ic_cloud_upload;
            tint = R.color.warn;
        }
        saveStatus.setText(text);
        saveStatus.setCompoundDrawablesRelativeWithIntrinsicBounds(icon, 0, 0, 0);
        saveStatus.setCompoundDrawableTintList(ColorStateList.valueOf(ContextCompat.getColor(this, tint)));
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

    /** Gửi ảnh sang trang Phân tích của FruitCount đầy đủ (web): chọn lô, xem chi tiết, sửa khung… */
    private void openInWeb() {
        if (photo == null) return;
        SharedInbox.add(photo.file.getAbsolutePath(), photo.file.getName(), "image/jpeg");
        startActivity(new Intent(this, WebAppActivity.class));
    }

    private void setBusy(boolean busy, String text) {
        busyCard.setVisibility(busy ? View.VISIBLE : View.GONE);
        busyText.setText(text);
        if (busy) busyProgress.setIndeterminate(true);
        takeButton.setEnabled(!busy);
        pickButton.setEnabled(!busy);
        recordButton.setEnabled(!busy);
        pickVideoButton.setEnabled(!busy);
        cropInput.setEnabled(!busy);
    }

    private void showError(String message) {
        errorText.setText(message);
        errorText.setVisibility(View.VISIBLE);
    }
}
