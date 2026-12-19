package com.dnthach.fruitcount;

import android.content.Intent;
import android.content.res.ColorStateList;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.inputmethod.EditorInfo;
import android.webkit.CookieManager;
import android.webkit.WebStorage;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.activity.EdgeToEdge;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.ContextCompat;

import com.dnthach.fruitcount.data.Analysis;
import com.dnthach.fruitcount.data.AnalysisRepo;
import com.dnthach.fruitcount.net.ServerInfo;
import com.dnthach.fruitcount.net.ServerScanner;
import com.dnthach.fruitcount.net.ServerStore;
import com.dnthach.fruitcount.util.Ui;
import com.google.android.material.button.MaterialButton;
import com.google.android.material.chip.Chip;
import com.google.android.material.chip.ChipGroup;
import com.google.android.material.dialog.MaterialAlertDialogBuilder;
import com.google.android.material.materialswitch.MaterialSwitch;
import com.google.android.material.textfield.TextInputEditText;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseUser;
import com.google.firebase.firestore.ListenerRegistration;

import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/** Trang đầu của app: tài khoản, số liệu (Firestore), mở FruitCount đầy đủ, Đếm nhanh, Lịch sử, máy chủ phân tích. */
public class MainActivity extends AppCompatActivity {
    private static final String AUTO_OPEN = "auto_open_web";
    private static boolean autoOpenedThisRun;
    private static boolean autoScannedThisRun;

    private final ExecutorService io = Executors.newCachedThreadPool();
    private final Handler main = new Handler(Looper.getMainLooper());
    private ListenerRegistration statsReg;
    private AtomicBoolean scanCancel;

    private TextView userText, statAnalyses, statFruits, statRipe, statusText, scanText, versionText, netBanner;
    private com.google.android.material.textfield.TextInputLayout addressLayout;
    private Object netWatch;
    private boolean online = true;
    private int pendingCount;
    private View statusDot, scanRow;
    private TextInputEditText addressInput;
    private MaterialButton discoverButton;
    private LinearLayout foundList;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        FirebaseUser user = FirebaseAuth.getInstance().getCurrentUser();
        if (user == null) {
            startActivity(new Intent(this, LoginActivity.class));
            finish();
            return;
        }
        EdgeToEdge.enable(this);
        setContentView(R.layout.activity_main);
        Ui.applyInsets(findViewById(R.id.root));

        userText = findViewById(R.id.userText);
        statAnalyses = findViewById(R.id.statAnalyses);
        statFruits = findViewById(R.id.statFruits);
        statRipe = findViewById(R.id.statRipe);
        statusText = findViewById(R.id.statusText);
        statusDot = findViewById(R.id.statusDot);
        scanRow = findViewById(R.id.scanRow);
        scanText = findViewById(R.id.scanText);
        versionText = findViewById(R.id.versionText);
        netBanner = findViewById(R.id.netBanner);
        addressLayout = findViewById(R.id.addressLayout);
        com.dnthach.fruitcount.ai.OnDevice.preload(this);
        addressInput = findViewById(R.id.addressInput);
        discoverButton = findViewById(R.id.discoverButton);
        foundList = findViewById(R.id.foundList);

        String name = user.getDisplayName() != null && !user.getDisplayName().isEmpty() ? user.getDisplayName() : user.getEmail();
        userText.setText(getString(R.string.hello) + ", " + name);
        versionText.setText("Phiên bản " + BuildConfigInfo.versionName(this) + " · Java · AI offline (ONNX Runtime) · Firebase");
        addressInput.setText(ServerStore.get(this));

        findViewById(R.id.logoutButton).setOnClickListener(v -> confirmLogout());
        findViewById(R.id.openWebButton).setOnClickListener(v -> openWeb(null));
        findViewById(R.id.quickButton).setOnClickListener(v -> openQuickCount());
        findViewById(R.id.historyButton).setOnClickListener(v -> startActivity(new Intent(this, HistoryActivity.class)));
        findViewById(R.id.connectButton).setOnClickListener(v -> connect());
        discoverButton.setOnClickListener(v -> {
            if (scanCancel != null) scanCancel.set(true); // bấm lần nữa để dừng
            else discover(false);
        });
        addressInput.setOnEditorActionListener((v, id, e) -> {
            if (id == EditorInfo.IME_ACTION_GO) {
                connect();
                return true;
            }
            return false;
        });

        // Lối tắt mở thẳng các trang của bản web
        ChipGroup shortcuts = findViewById(R.id.shortcutGroup);
        String[][] links = {{"Vườn và lô", "/farms"}, {"Bản đồ", "/map"}, {"Báo cáo", "/reports"},
                {"Nhật ký", "/journal"}, {"Thùng rác", "/trash"}, {"Mô hình AI", "/model"}};
        for (String[] l : links) {
            Chip c = new Chip(this);
            c.setText(l[0]);
            c.setOnClickListener(v -> openWeb(l[1]));
            shortcuts.addView(c);
        }

        MaterialSwitch autoOpen = findViewById(R.id.autoOpenSwitch);
        autoOpen.setChecked(ServerStore.getFlag(this, AUTO_OPEN));
        autoOpen.setOnCheckedChangeListener((b, checked) -> ServerStore.setFlag(this, AUTO_OPEN, checked));
        if (savedInstanceState == null && autoOpen.isChecked() && !autoOpenedThisRun) {
            autoOpenedThisRun = true;
            openWeb(null);
        }
    }

    @Override
    protected void onStart() {
        super.onStart();
        if (FirebaseAuth.getInstance().getCurrentUser() == null) return;
        // số liệu cập nhật trực tiếp khi có lần đếm mới (từ app hoặc từ web)
        statsReg = AnalysisRepo.listenAnalyses(this::showStats, e -> statAnalyses.setText("!"));
        netWatch = com.dnthach.fruitcount.util.Net.watch(this, on -> {
            online = on;
            showNet();
        });
    }

    @Override
    protected void onStop() {
        super.onStop();
        if (statsReg != null) {
            statsReg.remove();
            statsReg = null;
        }
        com.dnthach.fruitcount.util.Net.stop(this, netWatch);
        netWatch = null;
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (statusText == null) return;
        refreshStatus(info -> {
            // chỉ tự dò mạng nếu trước đây đã dùng máy chủ (không có máy chủ vẫn đếm được trên điện thoại)
            if (info == null && !autoScannedThisRun && !ServerStore.get(this).isEmpty()) {
                autoScannedThisRun = true;
                discover(true);
            }
        });
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        if (scanCancel != null) scanCancel.set(true);
        io.shutdownNow();
    }

    private void showStats(List<Analysis> list) {
        int fruits = 0, ripe = 0, pending = 0;
        for (Analysis a : list) {
            fruits += a.total;
            ripe += a.ripe;
            if (a.pending) pending++;
        }
        pendingCount = pending;
        showNet();
        statAnalyses.setText(String.valueOf(list.size()));
        statFruits.setText(String.valueOf(fruits));
        statRipe.setText(fruits > 0 ? Math.round(ripe * 100f / fruits) + "%" : "–");
    }

    /** Dòng trạng thái: có mạng / offline, số lần đếm chờ đồng bộ. */
    private void showNet() {
        if (netBanner == null) return;
        String text;
        int icon, tint;
        if (!online) {
            text = "Đang offline — vẫn đếm quả và lưu kết quả bình thường."
                    + (pendingCount > 0 ? " " + pendingCount + " lần đếm chờ đồng bộ." : "");
            icon = R.drawable.ic_cloud_off;
            tint = R.color.warn;
        } else if (pendingCount > 0) {
            text = "Đang đồng bộ " + pendingCount + " lần đếm lên Firebase…";
            icon = R.drawable.ic_cloud_upload;
            tint = R.color.warn;
        } else {
            text = "Đã đồng bộ với Firebase · AI đếm quả chạy được cả khi không có mạng.";
            icon = R.drawable.ic_cloud_done;
            tint = R.color.ok;
        }
        netBanner.setText(text);
        netBanner.setCompoundDrawablesRelativeWithIntrinsicBounds(icon, 0, 0, 0);
        netBanner.setCompoundDrawableTintList(ColorStateList.valueOf(ContextCompat.getColor(this, tint)));
    }

    // ================= mở các màn hình =================

    private void openWeb(String route) {
        Intent i = new Intent(this, WebAppActivity.class);
        if (route != null) i.putExtra(WebAppActivity.EXTRA_ROUTE, route);
        startActivity(i);
    }

    private void openQuickCount() {
        // AI chạy ngay trên điện thoại nên không cần máy chủ
        startActivity(new Intent(this, QuickCountActivity.class));
    }

    private void confirmLogout() {
        new MaterialAlertDialogBuilder(this)
                .setTitle("Đăng xuất?")
                .setMessage("Đăng xuất khỏi app và phần FruitCount đầy đủ trên máy này.")
                .setPositiveButton(R.string.logout, (d, w) -> {
                    FirebaseAuth.getInstance().signOut();
                    WebStorage.getInstance().deleteAllData(); // phần web đăng xuất theo
                    CookieManager.getInstance().removeAllCookies(null);
                    startActivity(new Intent(this, LoginActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK));
                    finish();
                })
                .setNegativeButton("Huỷ", null)
                .show();
    }

    // ================= máy chủ phân tích =================

    private interface InfoCallback {
        void on(ServerInfo info);
    }

    private void refreshStatus(InfoCallback then) {
        String url = ServerStore.get(this);
        if (url.isEmpty()) {
            setStatus(R.color.ink3, "Chưa dùng máy chủ. Không bắt buộc: app đếm quả ngay trên điện thoại. Có laptop chạy chay_api_cho_app.bat thì bấm “Tự tìm máy chủ”.");
            ServerStore.last = null;
            if (then != null) then.on(null);
            return;
        }
        setStatus(R.color.ink3, "Đang kiểm tra " + url + "…");
        io.execute(() -> {
            ServerInfo info = ServerScanner.check(url, 4000, "");
            main.post(() -> {
                if (isFinishing()) return;
                ServerStore.last = info;
                if (info == null) {
                    setStatus(R.color.ripe, "Chưa kết nối được " + url
                            + " — app vẫn đếm ngay trên điện thoại. Muốn dùng máy chủ: chạy chay_api_cho_app.bat trên laptop, cùng Wi-Fi, rồi bấm “Tự tìm máy chủ”.");
                } else {
                    setStatus(info.modelOk ? R.color.ok : R.color.ripe, info.describe());
                }
                if (then != null) then.on(info);
            });
        });
    }

    private void setStatus(int colorRes, String text) {
        statusDot.setBackgroundTintList(ColorStateList.valueOf(ContextCompat.getColor(this, colorRes)));
        statusText.setText(text);
    }

    private void connect() {
        String url = ServerStore.normalize(addressInput.getText() == null ? "" : addressInput.getText().toString());
        if (url.isEmpty()) {
            addressLayout.setError("Địa chỉ chưa đúng. Nhập dạng 192.168.1.5:8000.");
            addressInput.requestFocus();
            return;
        }
        addressLayout.setError(null);
        setStatus(R.color.ink3, "Đang kiểm tra " + url + "…");
        io.execute(() -> {
            ServerInfo info = ServerScanner.check(url, 6000, "");
            main.post(() -> {
                if (info == null) {
                    addressLayout.setError("Không thấy máy chủ FruitCount ở địa chỉ này.");
                    setStatus(R.color.err, "Kiểm tra địa chỉ, laptop đã chạy chay_api_cho_app.bat và điện thoại cùng Wi-Fi.");
                } else {
                    useServer(info);
                }
            });
        });
    }

    private void useServer(ServerInfo info) {
        ServerStore.set(this, info.url);
        ServerStore.last = info;
        addressInput.setText(info.url);
        setStatus(info.modelOk ? R.color.ok : R.color.ripe, info.describe());
    }

    private void discover(boolean auto) {
        if (scanCancel != null) return;
        final AtomicBoolean cancel = new AtomicBoolean(false);
        scanCancel = cancel;
        discoverButton.setText(R.string.stop);
        scanRow.setVisibility(View.VISIBLE);
        scanText.setText("Đang tìm máy chủ…");
        foundList.removeAllViews();
        final String saved = ServerStore.get(this);
        io.execute(() -> {
            List<ServerInfo> found = null;
            String error = null;
            try {
                found = ServerScanner.discover(saved, text -> main.post(() -> scanText.setText(text)), cancel);
            } catch (InterruptedException e) {
                error = "Đã dừng tìm.";
            } catch (Exception e) {
                error = "Lỗi khi tìm: " + e.getMessage();
            }
            final List<ServerInfo> result = found;
            final String err = error;
            main.post(() -> {
                if (isFinishing() || isDestroyed()) return;
                scanCancel = null;
                discoverButton.setText(R.string.discover);
                if (err != null) {
                    scanText.setText(err);
                    return;
                }
                if (result == null || result.isEmpty()) {
                    scanText.setText("Không tìm thấy máy chủ nào. Kiểm tra laptop đã chạy chay_api_cho_app.bat, điện thoại và laptop cùng Wi-Fi (hoặc cắm cáp USB), rồi thử lại.");
                    return;
                }
                scanRow.setVisibility(View.GONE);
                if (result.size() == 1 || (auto && ServerStore.last == null)) useServer(result.get(0));
                for (ServerInfo info : result) {
                    MaterialButton b = new MaterialButton(this, null, com.google.android.material.R.attr.materialButtonOutlinedStyle);
                    b.setText(info.url + "  ·  " + info.via + "  ·  " + info.ms + " ms");
                    b.setAllCaps(false);
                    b.setOnClickListener(v -> useServer(info));
                    foundList.addView(b, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
                }
            });
        });
    }
}
