package com.dnthach.fruitcount.net;

import android.content.Context;
import android.content.SharedPreferences;

import java.net.URI;

/** Nhớ địa chỉ máy chủ phân tích (chay_api_cho_app.bat trên laptop). */
public final class ServerStore {
    private static final String PREFS = "fruitcount";
    private static final String KEY = "server_url";
    public static final int PORT = 8000;

    /** Kết quả kiểm tra gần nhất của địa chỉ đang dùng (null = chưa kết nối được). */
    public static volatile ServerInfo last;

    private ServerStore() {
    }

    private static SharedPreferences prefs(Context c) {
        return c.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    public static String get(Context c) {
        return prefs(c).getString(KEY, "");
    }

    public static void set(Context c, String url) {
        prefs(c).edit().putString(KEY, normalize(url)).apply();
    }

    public static boolean getFlag(Context c, String key) {
        return prefs(c).getBoolean(key, false);
    }

    public static void setFlag(Context c, String key, boolean value) {
        prefs(c).edit().putBoolean(key, value).apply();
    }

    /** "192.168.1.5" → "http://192.168.1.5:8000"; giữ nguyên địa chỉ đã ghi đủ http(s)://. Sai → "". */
    public static String normalize(String input) {
        if (input == null) return "";
        String s = input.trim();
        while (s.endsWith("/")) s = s.substring(0, s.length() - 1);
        if (s.isEmpty()) return "";
        boolean hadScheme = s.contains("://");
        if (!hadScheme) s = "http://" + s;
        try {
            URI u = new URI(s);
            String scheme = u.getScheme() == null ? "" : u.getScheme().toLowerCase();
            String host = u.getHost();
            if (host == null || host.isEmpty() || !(scheme.equals("http") || scheme.equals("https"))) return "";
            int port = u.getPort();
            if (port == -1 && !hadScheme) port = PORT;
            if (host.contains(":") && !host.startsWith("[")) host = "[" + host + "]";
            boolean isDefault = port == -1 || (scheme.equals("http") && port == 80) || (scheme.equals("https") && port == 443);
            return isDefault ? scheme + "://" + host : scheme + "://" + host + ":" + port;
        } catch (Exception e) {
            return "";
        }
    }
}
