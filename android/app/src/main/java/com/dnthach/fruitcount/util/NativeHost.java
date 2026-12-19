package com.dnthach.fruitcount.util;

import android.content.Context;
import android.net.Uri;
import android.util.Base64;
import android.webkit.WebResourceResponse;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import java.util.TreeMap;
import java.util.concurrent.ConcurrentHashMap;

/**
 * "Máy chủ" nhỏ bên trong app:
 * • trả giao diện web FruitCount đóng gói trong app (assets/www) cho địa chỉ https://appassets.androidplatform.net/…
 *   (địa chỉ https nên trang web được dùng camera, GPS như trên Chrome; không cần mạng để mở giao diện);
 * • vài lệnh riêng của app ở /__native/… (lưu tệp tải xuống, lấy ảnh được chia sẻ sang app).
 */
public final class NativeHost {
    public static final String HOST = "appassets.androidplatform.net";
    public static final String ORIGIN = "https://" + HOST;
    private static final long MAX_UPLOAD = 150L * 1024 * 1024;
    private static final Map<String, TreeMap<Integer, byte[]>> UPLOADS = new ConcurrentHashMap<>();

    private NativeHost() {
    }

    /** Địa chỉ mở web, kèm máy chủ phân tích (web tự lưu vào Cài đặt) và trang cần mở (vd "/analysis/abc"). */
    public static String startUrl(String api, String route) {
        StringBuilder u = new StringBuilder(ORIGIN + "/index.html?app=android");
        u.append("&api=").append(api == null ? "" : Uri.encode(api)); // trống = chưa có máy chủ → phần web đếm bằng AI trên điện thoại
        String emu = com.dnthach.fruitcount.BuildConfig.FIREBASE_EMULATOR;
        if (!emu.isEmpty()) u.append("&emu=").append(Uri.encode(emu)); // bản kiểm thử: phần web cũng dùng Firebase Emulator
        if (route != null && !route.isEmpty()) u.append("#").append(route.startsWith("/") ? route : "/" + route);
        return u.toString();
    }

    public static boolean isAppUrl(String url) {
        if (url == null) return false;
        Uri u = Uri.parse(url);
        return HOST.equalsIgnoreCase(u.getHost());
    }

    public static WebResourceResponse handle(Context ctx, Uri url) {
        String path = url.getPath() == null ? "/" : url.getPath();
        try {
            if (path.startsWith("/__native/")) return command(ctx, path.substring("/__native/".length()), url);
            if (path.startsWith("/api/")) {
                return json(503, new JSONObject().put("detail",
                        "Chưa kết nối máy chủ phân tích. Về trang đầu của app → “Tự tìm máy chủ”."));
            }
            return asset(ctx, path);
        } catch (Exception e) {
            return text(500, String.valueOf(e.getMessage()));
        }
    }

    private static WebResourceResponse asset(Context ctx, String path) {
        if (path.isEmpty() || path.equals("/")) path = "/index.html";
        String rel = path.substring(1);
        if (rel.contains("..")) return text(403, "Không được phép.");
        try {
            InputStream in = ctx.getAssets().open("www/" + rel);
            return respond(200, mimeOf(rel), in);
        } catch (Exception e) {
            return text(404, "Không có tệp: " + rel);
        }
    }

    private static WebResourceResponse command(Context ctx, String cmd, Uri url) throws Exception {
        switch (cmd) {
            case "info":
                return json(200, new JSONObject().put("app", "FruitCount Android").put("platform", "android"));
            case "inbox": {
                JSONArray arr = new JSONArray();
                for (SharedInbox.Item it : SharedInbox.takePending()) {
                    arr.put(new JSONObject().put("id", it.id).put("name", it.name).put("mime", it.mime));
                }
                return respond(200, "application/json", new ByteArrayInputStream(arr.toString().getBytes(StandardCharsets.UTF_8)));
            }
            case "chunk": {
                // Tệp tải xuống được web gửi thành nhiều mẩu base64 nhỏ qua địa chỉ (WebView không cho app đọc thân yêu cầu POST)
                String id = url.getQueryParameter("id");
                String i = url.getQueryParameter("i");
                if (id == null || id.isEmpty() || id.length() > 40 || i == null) return text(400, "Thiếu id hoặc i.");
                String d = url.getQueryParameter("d");
                byte[] bytes = Base64.decode(d == null ? "" : d, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
                TreeMap<Integer, byte[]> parts = UPLOADS.computeIfAbsent(id, k -> new TreeMap<>());
                long size;
                synchronized (parts) {
                    parts.put(Integer.parseInt(i), bytes);
                    size = 0;
                    for (byte[] b : parts.values()) size += b.length;
                }
                if (size > MAX_UPLOAD) {
                    UPLOADS.remove(id);
                    return text(413, "Tệp quá lớn.");
                }
                return json(200, new JSONObject().put("ok", true));
            }
            case "save": {
                String id = url.getQueryParameter("id");
                TreeMap<Integer, byte[]> parts = id == null ? null : UPLOADS.remove(id);
                if (parts == null) return text(400, "Không có dữ liệu tệp.");
                ByteArrayOutputStream all = new ByteArrayOutputStream();
                synchronized (parts) {
                    for (byte[] b : parts.values()) all.write(b);
                }
                String name = url.getQueryParameter("name");
                String mime = url.getQueryParameter("mime");
                String where = FileSaver.save(ctx, all.toByteArray(), name == null ? "fruitcount" : name,
                        mime == null ? "application/octet-stream" : mime);
                return json(200, new JSONObject().put("ok", true).put("where", where));
            }
            default:
                break;
        }
        if (cmd.startsWith("shared/")) {
            SharedInbox.Item it = SharedInbox.get(cmd.substring("shared/".length()));
            if (it == null || !new File(it.path).exists()) return text(404, "Tệp chia sẻ không còn.");
            return respond(200, it.mime, new FileInputStream(it.path));
        }
        return text(404, "Không có lệnh: " + cmd);
    }

    // ---------- tiện ích ----------
    private static WebResourceResponse respond(int status, String mime, InputStream body) {
        Map<String, String> headers = new HashMap<>();
        headers.put("Cache-Control", "no-cache");
        headers.put("Access-Control-Allow-Origin", "*");
        String enc = mime.startsWith("text/") || mime.equals("application/json") || mime.equals("image/svg+xml") ? "utf-8" : null;
        return new WebResourceResponse(mime, enc, status, reason(status), headers, body);
    }

    private static WebResourceResponse json(int status, JSONObject o) {
        return respond(status, "application/json", new ByteArrayInputStream(o.toString().getBytes(StandardCharsets.UTF_8)));
    }

    private static WebResourceResponse text(int status, String s) {
        return respond(status, "text/plain", new ByteArrayInputStream(s.getBytes(StandardCharsets.UTF_8)));
    }

    private static String reason(int status) {
        switch (status) {
            case 200: return "OK";
            case 400: return "Bad Request";
            case 403: return "Forbidden";
            case 404: return "Not Found";
            case 413: return "Payload Too Large";
            case 503: return "Service Unavailable";
            default: return "Error";
        }
    }

    public static String mimeOf(String path) {
        String p = path.toLowerCase();
        int dot = p.lastIndexOf('.');
        String ext = dot >= 0 ? p.substring(dot) : "";
        switch (ext) {
            case ".html": case ".htm": return "text/html";
            case ".js": case ".mjs": return "text/javascript";
            case ".css": return "text/css";
            case ".json": case ".map": case ".webmanifest": return "application/json";
            case ".svg": return "image/svg+xml";
            case ".png": return "image/png";
            case ".jpg": case ".jpeg": return "image/jpeg";
            case ".webp": return "image/webp";
            case ".gif": return "image/gif";
            case ".ico": return "image/x-icon";
            case ".woff2": return "font/woff2";
            case ".woff": return "font/woff";
            case ".ttf": return "font/ttf";
            case ".mp4": return "video/mp4";
            case ".webm": return "video/webm";
            case ".txt": return "text/plain";
            default: return "application/octet-stream";
        }
    }
}
