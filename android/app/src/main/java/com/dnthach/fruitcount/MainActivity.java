package com.dnthach.fruitcount;

import android.content.Intent;
import android.content.res.ColorStateList;
import android.os.Bundle;
import android.webkit.CookieManager;
import android.webkit.WebStorage;
import android.widget.TextView;

import androidx.activity.EdgeToEdge;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.ContextCompat;

import com.dnthach.fruitcount.ai.OnDevice;
import com.dnthach.fruitcount.data.Analysis;
import com.dnthach.fruitcount.data.AnalysisRepo;
import com.dnthach.fruitcount.net.ServerStore;
import com.dnthach.fruitcount.util.Net;
import com.dnthach.fruitcount.util.Ui;
import com.google.android.material.chip.Chip;
import com.google.android.material.chip.ChipGroup;
import com.google.android.material.dialog.MaterialAlertDialogBuilder;
import com.google.android.material.materialswitch.MaterialSwitch;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseUser;
import com.google.firebase.firestore.ListenerRegistration;

import java.util.List;

/**
 * Trang đầu của app: tài khoản, trạng thái mạng / đồng bộ, số liệu (Firestore), Đếm quả, Lịch sử, FruitCount đầy đủ.
 * App không cần máy chủ: mọi ảnh và video được đếm bằng AI ngay trên điện thoại.
 */
public class MainActivity extends AppCompatActivity {
    private static final String AUTO_OPEN = "auto_open_web";
    private static boolean autoOpenedThisRun;

    private ListenerRegistration statsReg;
    private TextView userText, statAnalyses, statFruits, statRipe, versionText, netBanner;
    private Object netWatch;
    private boolean online = true;
    private int pendingCount;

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
        OnDevice.preload(this);

        userText = findViewById(R.id.userText);
        statAnalyses = findViewById(R.id.statAnalyses);
        statFruits = findViewById(R.id.statFruits);
        statRipe = findViewById(R.id.statRipe);
        versionText = findViewById(R.id.versionText);
        netBanner = findViewById(R.id.netBanner);

        String name = user.getDisplayName() != null && !user.getDisplayName().isEmpty() ? user.getDisplayName() : user.getEmail();
        userText.setText(getString(R.string.hello) + ", " + name);
        versionText.setText("Phiên bản " + BuildConfigInfo.versionName(this) + " · Java · AI trên điện thoại (ONNX Runtime) · Firebase");
        ServerStore.set(this, ""); // bản cũ có lưu máy chủ: bỏ, app không dùng máy chủ nữa
        ServerStore.last = null;

        findViewById(R.id.logoutButton).setOnClickListener(v -> confirmLogout());
        findViewById(R.id.openWebButton).setOnClickListener(v -> openWeb(null));
        findViewById(R.id.quickButton).setOnClickListener(v -> startActivity(new Intent(this, QuickCountActivity.class)));
        findViewById(R.id.historyButton).setOnClickListener(v -> startActivity(new Intent(this, HistoryActivity.class)));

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
        if (netBanner == null || FirebaseAuth.getInstance().getCurrentUser() == null) return;
        // số liệu cập nhật trực tiếp khi có lần đếm mới (từ app hoặc từ web)
        statsReg = AnalysisRepo.listenAnalyses(this::showStats, e -> statAnalyses.setText("!"));
        netWatch = Net.watch(this, on -> {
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
        Net.stop(this, netWatch);
        netWatch = null;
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
            text = "Đã đồng bộ với Firebase · AI đếm quả chạy ngay trên điện thoại, không cần mạng.";
            icon = R.drawable.ic_cloud_done;
            tint = R.color.ok;
        }
        netBanner.setText(text);
        netBanner.setCompoundDrawablesRelativeWithIntrinsicBounds(icon, 0, 0, 0);
        netBanner.setCompoundDrawableTintList(ColorStateList.valueOf(ContextCompat.getColor(this, tint)));
    }

    private void openWeb(String route) {
        Intent i = new Intent(this, WebAppActivity.class);
        if (route != null) i.putExtra(WebAppActivity.EXTRA_ROUTE, route);
        startActivity(i);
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
}
