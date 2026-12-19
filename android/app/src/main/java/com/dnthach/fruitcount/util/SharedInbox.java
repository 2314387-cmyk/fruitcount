package com.dnthach.fruitcount.util;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Hộp chờ: ảnh / video được "Chia sẻ" sang app (từ Thư viện ảnh…) hoặc gửi từ màn hình Đếm nhanh.
 * Trang Phân tích của FruitCount (web) lấy các tệp này vào hàng chờ qua địa chỉ /__native/inbox.
 */
public final class SharedInbox {
    public static class Item {
        public final String id;
        public final String path;
        public final String name;
        public final String mime;

        Item(String id, String path, String name, String mime) {
            this.id = id;
            this.path = path;
            this.name = name;
            this.mime = mime;
        }
    }

    private static final List<Item> PENDING = new ArrayList<>();
    private static final Map<String, Item> ALL = new HashMap<>();

    private SharedInbox() {
    }

    public static synchronized void add(String path, String name, String mime) {
        Item it = new Item(UUID.randomUUID().toString().substring(0, 12), path, name, mime);
        PENDING.add(it);
        ALL.put(it.id, it);
    }

    public static synchronized boolean hasPending() {
        return !PENDING.isEmpty();
    }

    public static synchronized List<Item> takePending() {
        List<Item> l = new ArrayList<>(PENDING);
        PENDING.clear();
        return l;
    }

    public static synchronized Item get(String id) {
        return ALL.get(id);
    }

    public static String mimeFromName(String name) {
        String n = name == null ? "" : name.toLowerCase();
        if (n.endsWith(".jpg") || n.endsWith(".jpeg")) return "image/jpeg";
        if (n.endsWith(".png")) return "image/png";
        if (n.endsWith(".webp")) return "image/webp";
        if (n.endsWith(".gif")) return "image/gif";
        if (n.endsWith(".heic")) return "image/heic";
        if (n.endsWith(".mp4") || n.endsWith(".m4v")) return "video/mp4";
        if (n.endsWith(".mov")) return "video/quicktime";
        if (n.endsWith(".3gp")) return "video/3gpp";
        if (n.endsWith(".webm")) return "video/webm";
        if (n.endsWith(".mkv")) return "video/x-matroska";
        return "application/octet-stream";
    }

    public static String safeName(String name) {
        String s = name == null || name.trim().isEmpty() ? "fruitcount" : name.trim();
        s = s.replaceAll("[\\\\/:*?\"<>|]", "_");
        return s.length() > 80 ? s.substring(s.length() - 80) : s;
    }
}
