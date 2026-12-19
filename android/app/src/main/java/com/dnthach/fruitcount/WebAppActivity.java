package com.dnthach.fruitcount;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.os.Parcelable;
import android.provider.OpenableColumns;
import android.util.Log;
import android.view.View;
import android.webkit.ConsoleMessage;
import android.webkit.GeolocationPermissions;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.TextView;

import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;

import com.dnthach.fruitcount.net.ServerStore;
import com.dnthach.fruitcount.util.NativeHost;
import com.dnthach.fruitcount.util.Session;
import com.dnthach.fruitcount.util.SharedInbox;
import com.dnthach.fruitcount.util.Ui;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * FruitCount đầy đủ: giao diện web của dự án (đóng gói trong app, assets/www) chạy trong WebView.
 * App lo phần trình duyệt không tự làm được: quyền camera / GPS, hộp chọn ảnh / video, lưu tệp tải xuống,
 * nhận ảnh được "Chia sẻ" từ Thư viện ảnh, nút quay lại, mở liên kết ngoài bằng trình duyệt.
 */
public class WebAppActivity extends AppCompatActivity {
    public static final String EXTRA_ROUTE = "route";
    private static final String TAG = "FruitCountWeb";

    private WebView web;
    private View cover, coverSpinner, retryButton, coverIcon, coverTitle, offlineButton;
    private Object netWatch;
    private boolean offlineShown;
    private NativeAI nativeAI;
    private TextView coverText;
    private boolean loaded;
    private final ExecutorService io = Executors.newSingleThreadExecutor();

    // hộp chọn tệp của web
    private ValueCallback<Uri[]> fileCallback;
    private Uri captureUri;
    private ActivityResultLauncher<String[]> pickOne, pickMany;
    private ActivityResultLauncher<Uri> takePicture;
    // quyền camera / vị trí do trang web xin
    private ActivityResultLauncher<String[]> askPermissions;
    private Runnable afterPermissions;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        setContentView(R.layout.activity_web);
        Ui.applyInsets(findViewById(R.id.root));
        web = findViewById(R.id.web);
        cover = findViewById(R.id.cover);
        coverSpinner = findViewById(R.id.coverSpinner);
        coverText = findViewById(R.id.coverText);
        retryButton = findViewById(R.id.retryButton);
        retryButton.setOnClickListener(v -> load(getIntent().getStringExtra(EXTRA_ROUTE)));
        coverIcon = findViewById(R.id.coverIcon);
        coverTitle = findViewById(R.id.coverTitle);
        offlineButton = findViewById(R.id.offlineButton);
        offlineButton.setOnClickListener(v -> startActivity(new Intent(this, QuickCountActivity.class)));
        netWatch = com.dnthach.fruitcount.util.Net.watch(this, on -> {
            if (on && offlineShown) load(getIntent().getStringExtra(EXTRA_ROUTE)); // có mạng lại → tự mở
        });

        registerLaunchers();

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        // trang trong app (https) được gọi máy chủ phân tích http://…:8000 trên laptop
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        s.setGeolocationEnabled(true);
        s.setTextZoom(100); // cỡ chữ hệ thống không làm vỡ bố cục web
        s.setUserAgentString(s.getUserAgentString() + " FruitCountApp/1.0");
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            WebView.setWebContentsDebuggingEnabled(true); // gỡ lỗi trang bằng chrome://inspect trên laptop
        }
        // phần web đếm bằng AI trên điện thoại khi không có máy chủ (xem frontend/js/services/app.js → nativeAnalyze)
        nativeAI = new NativeAI(this, web);
        web.addJavascriptInterface(nativeAI, "FCNative");
        web.setWebViewClient(new AppClient());
        web.setWebChromeClient(new AppChrome());
        web.setDownloadListener((url, ua, cd, mime, len) -> openExternal(url));

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (web.canGoBack() && !isTopLevel(web.getUrl())) web.goBack();
                else finish();
            }
        });

        receiveShared(getIntent());
        load(getIntent().getStringExtra(EXTRA_ROUTE));
    }

    @Override
    protected void onNewIntent(@NonNull Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        receiveShared(intent);
        String route = intent.getStringExtra(EXTRA_ROUTE);
        if (route != null && loaded) web.evaluateJavascript("location.hash=" + JSONObject.quote("#" + route), null);
        if (loaded) checkInbox();
    }

    @Override
    protected void onDestroy() {
        com.dnthach.fruitcount.util.Net.stop(this, netWatch);
        if (nativeAI != null) nativeAI.shutdown();
        io.shutdownNow();
        if (web != null) {
            web.stopLoading();
            web.destroy();
        }
        super.onDestroy();
    }

    private void load(String route) {
        loaded = false;
        cover.setVisibility(View.VISIBLE);
        retryButton.setVisibility(View.GONE);
        if (!com.dnthach.fruitcount.util.Net.isOnline(this)) {
            // bản web cần Internet (Firebase); offline thì mời dùng phần đếm quả chạy ngay trên điện thoại
            offlineShown = true;
            coverSpinner.setVisibility(View.GONE);
            coverIcon.setVisibility(View.VISIBLE);
            coverTitle.setVisibility(View.VISIBLE);
            offlineButton.setVisibility(View.VISIBLE);
            retryButton.setVisibility(View.VISIBLE);
            coverText.setText(R.string.offline_web);
            return;
        }
        offlineShown = false;
        coverIcon.setVisibility(View.GONE);
        coverTitle.setVisibility(View.GONE);
        offlineButton.setVisibility(View.GONE);
        coverSpinner.setVisibility(View.VISIBLE);
        coverText.setText(R.string.opening);
        web.loadUrl(NativeHost.startUrl(ServerStore.get(this), route));
    }

    /** Trang Tổng quan / Đăng nhập: bấm quay lại thì về trang đầu của app (tránh vòng lặp chuyển trang). */
    private static boolean isTopLevel(String url) {
        if (url == null) return true;
        int i = url.indexOf('#');
        String route = i >= 0 ? url.substring(i + 1) : "";
        int q = route.indexOf('?');
        if (q >= 0) route = route.substring(0, q);
        return route.isEmpty() || route.equals("/") || route.equals("/login") || route.equals("/register") || route.equals("/forgot");
    }

    private void checkInbox() {
        web.evaluateJavascript("window.FCApp && window.FCApp.checkInbox()", null);
    }

    private void openExternal(String url) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
        } catch (ActivityNotFoundException e) {
            Log.w(TAG, "Không mở được " + url);
        }
    }

    // ================= WebViewClient: phục vụ giao diện đóng gói, lệnh của app, liên kết =================

    private class AppClient extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri u = request.getUrl();
            if (u != null && NativeHost.HOST.equalsIgnoreCase(u.getHost())) {
                return NativeHost.handle(getApplicationContext(), u);
            }
            return null; // Firebase, bản đồ, máy chủ phân tích… đi mạng như thường
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri u = request.getUrl();
            String scheme = u.getScheme() == null ? "" : u.getScheme();
            if (scheme.equals("fcapp")) { // lệnh từ trang web gửi sang app
                String cmd = (u.getHost() == null ? "" : u.getHost()).toLowerCase();
                if (cmd.startsWith("quick")) {
                    startActivity(new Intent(WebAppActivity.this, QuickCountActivity.class));
                } else {
                    if (isTaskRoot()) startActivity(new Intent(WebAppActivity.this, MainActivity.class));
                    finish(); // connect / home → về trang đầu của app
                }
                return true;
            }
            if (!request.isForMainFrame() || NativeHost.HOST.equalsIgnoreCase(u.getHost())) return false;
            if (scheme.equals("http") || scheme.equals("https") || scheme.equals("mailto") || scheme.equals("tel")) {
                openExternal(u.toString()); // liên kết ngoài: mở bằng trình duyệt của máy, không rời app
                return true;
            }
            return false;
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            if (!NativeHost.isAppUrl(url)) return;
            loaded = true;
            cover.setVisibility(View.GONE);
            String api = ServerStore.get(WebAppActivity.this);
            if (!api.isEmpty()) view.evaluateJavascript("window.FCApp && window.FCApp.setApi(" + JSONObject.quote(api) + ")", null);
            // vừa đăng nhập ở màn hình của app → đăng nhập luôn phần web, khỏi gõ lại
            String[] login = Session.takeForWeb();
            if (login != null) {
                view.evaluateJavascript("window.FCApp && window.FCApp.signIn(" + JSONObject.quote(login[0]) + "," + JSONObject.quote(login[1]) + ")", null);
            }
            checkInbox();
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame() && NativeHost.HOST.equalsIgnoreCase(request.getUrl().getHost())) {
                cover.setVisibility(View.VISIBLE);
                coverSpinner.setVisibility(View.GONE);
                retryButton.setVisibility(View.VISIBLE);
                coverText.setText("Không mở được giao diện FruitCount: " + error.getDescription());
            }
        }
    }

    // ================= WebChromeClient: quyền camera, GPS, chọn tệp =================

    private class AppChrome extends WebChromeClient {
        @Override
        public void onPermissionRequest(PermissionRequest request) {
            List<String> needed = new ArrayList<>();
            for (String r : request.getResources()) {
                if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r)) needed.add(Manifest.permission.CAMERA);
            }
            runWithPermissions(needed, () -> {
                List<String> grant = new ArrayList<>();
                for (String r : request.getResources()) {
                    if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r)) {
                        if (has(Manifest.permission.CAMERA)) grant.add(r);
                    } else if (!PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r)) {
                        grant.add(r);
                    }
                }
                if (grant.isEmpty()) request.deny();
                else request.grant(grant.toArray(new String[0]));
            });
        }

        @Override
        public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
            List<String> needed = new ArrayList<>();
            needed.add(Manifest.permission.ACCESS_FINE_LOCATION);
            needed.add(Manifest.permission.ACCESS_COARSE_LOCATION);
            runWithPermissions(needed, () -> callback.invoke(origin,
                    has(Manifest.permission.ACCESS_FINE_LOCATION) || has(Manifest.permission.ACCESS_COARSE_LOCATION), false));
        }

        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (fileCallback != null) fileCallback.onReceiveValue(null);
            fileCallback = callback;
            String[] accept = mimeTypes(params.getAcceptTypes());
            boolean video = false, image = false;
            for (String m : accept) {
                if (m.startsWith("video")) video = true;
                if (m.startsWith("image") || m.equals("*/*")) image = true;
            }
            try {
                if (params.isCaptureEnabled() && image && !video) {
                    List<String> needed = new ArrayList<>();
                    needed.add(Manifest.permission.CAMERA);
                    runWithPermissions(needed, () -> {
                        if (!has(Manifest.permission.CAMERA)) {
                            deliverFiles(null);
                            return;
                        }
                        try {
                            File f = new File(getCacheDir(), "chup_" + System.currentTimeMillis() + ".jpg");
                            captureUri = FileProvider.getUriForFile(WebAppActivity.this, getPackageName() + ".files", f);
                            takePicture.launch(captureUri);
                        } catch (Exception e) {
                            deliverFiles(null);
                        }
                    });
                } else if (params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) {
                    pickMany.launch(accept);
                } else {
                    pickOne.launch(accept);
                }
            } catch (ActivityNotFoundException e) {
                deliverFiles(null);
            }
            return true;
        }

        @Override
        public boolean onConsoleMessage(ConsoleMessage m) {
            Log.d(TAG, m.message() + " (" + m.sourceId() + ":" + m.lineNumber() + ")");
            return true;
        }
    }

    private static String[] mimeTypes(String[] acceptTypes) {
        List<String> out = new ArrayList<>();
        if (acceptTypes != null) {
            for (String a : acceptTypes) {
                if (a == null) continue;
                for (String t : a.split(",")) {
                    t = t.trim().toLowerCase();
                    if (t.isEmpty()) continue;
                    if (t.contains("/")) out.add(t);
                    else if (t.startsWith(".")) out.add(SharedInbox.mimeFromName("x" + t));
                }
            }
        }
        if (out.isEmpty()) out.add("*/*");
        return out.toArray(new String[0]);
    }

    private void deliverFiles(Uri[] uris) {
        if (fileCallback != null) {
            // luôn trả lời (kể cả null khi huỷ), nếu không WebView sẽ không mở hộp chọn lần sau
            fileCallback.onReceiveValue(uris);
            fileCallback = null;
        }
    }

    private void registerLaunchers() {
        pickOne = registerForActivityResult(new ActivityResultContracts.OpenDocument(),
                uri -> deliverFiles(uri == null ? null : new Uri[]{uri}));
        pickMany = registerForActivityResult(new ActivityResultContracts.OpenMultipleDocuments(),
                uris -> deliverFiles(uris == null || uris.isEmpty() ? null : uris.toArray(new Uri[0])));
        takePicture = registerForActivityResult(new ActivityResultContracts.TakePicture(),
                ok -> deliverFiles(Boolean.TRUE.equals(ok) && captureUri != null ? new Uri[]{captureUri} : null));
        askPermissions = registerForActivityResult(new ActivityResultContracts.RequestMultiplePermissions(), (Map<String, Boolean> r) -> {
            Runnable next = afterPermissions;
            afterPermissions = null;
            if (next != null) next.run();
        });
    }

    private boolean has(String permission) {
        return ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED;
    }

    /** Xin các quyền còn thiếu rồi chạy tiếp (dù được cho phép hay không; phần sau tự kiểm tra lại). */
    private void runWithPermissions(List<String> permissions, Runnable next) {
        List<String> missing = new ArrayList<>();
        for (String p : permissions) if (!has(p)) missing.add(p);
        if (missing.isEmpty()) {
            runOnUiThread(next);
            return;
        }
        runOnUiThread(() -> {
            if (afterPermissions != null) afterPermissions.run(); // trả lời yêu cầu cũ đang chờ
            afterPermissions = next;
            askPermissions.launch(missing.toArray(new String[0]));
        });
    }

    // ================= nhận ảnh / video được "Chia sẻ" sang app =================

    private void receiveShared(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if (!Intent.ACTION_SEND.equals(action) && !Intent.ACTION_SEND_MULTIPLE.equals(action)) return;
        List<Uri> uris = new ArrayList<>();
        if (intent.getClipData() != null) {
            for (int i = 0; i < intent.getClipData().getItemCount(); i++) {
                Uri u = intent.getClipData().getItemAt(i).getUri();
                if (u != null) uris.add(u);
            }
        }
        if (uris.isEmpty()) uris.addAll(legacyStreams(intent));
        intent.setAction(null); // không xử lý lại khi xoay màn hình
        if (uris.isEmpty()) return;
        ContentResolver resolver = getContentResolver();
        io.execute(() -> {
            File dir = new File(getCacheDir(), "shared");
            if (!dir.exists() && !dir.mkdirs()) return;
            for (Uri u : uris) {
                try (InputStream in = resolver.openInputStream(u)) {
                    if (in == null) continue;
                    String name = displayName(resolver, u);
                    String mime = resolver.getType(u);
                    if (mime == null) mime = SharedInbox.mimeFromName(name);
                    File f = new File(dir, UUID.randomUUID().toString().substring(0, 8) + "_" + SharedInbox.safeName(name));
                    try (FileOutputStream out = new FileOutputStream(f)) {
                        byte[] buf = new byte[65536];
                        int n;
                        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                    }
                    SharedInbox.add(f.getAbsolutePath(), name, mime);
                } catch (Exception e) {
                    Log.w(TAG, "Không đọc được tệp chia sẻ: " + e.getMessage());
                }
            }
            runOnUiThread(() -> {
                if (loaded) checkInbox();
            });
        });
    }

    @SuppressWarnings("deprecation")
    private static List<Uri> legacyStreams(Intent intent) {
        List<Uri> list = new ArrayList<>();
        Parcelable one = intent.getParcelableExtra(Intent.EXTRA_STREAM);
        if (one instanceof Uri) list.add((Uri) one);
        ArrayList<Parcelable> many = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
        if (many != null) for (Parcelable p : many) if (p instanceof Uri && !list.contains(p)) list.add((Uri) p);
        return list;
    }

    private static String displayName(ContentResolver r, Uri u) {
        try (Cursor c = r.query(u, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (c != null && c.moveToFirst()) {
                String s = c.getString(0);
                if (s != null && !s.isEmpty()) return s;
            }
        } catch (Exception ignored) {
        }
        String last = u.getLastPathSegment();
        return last == null ? "anh_chia_se.jpg" : last;
    }
}
