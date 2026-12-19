package com.dnthach.fruitcount.util;

import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;

/** Thời gian dạng ISO 8601 (UTC) — đúng kiểu bản web lưu trên Firestore (new Date().toISOString()). */
public final class Iso {
    private Iso() {
    }

    private static SimpleDateFormat fmt() {
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        f.setTimeZone(TimeZone.getTimeZone("UTC"));
        return f;
    }

    public static String now() {
        return fmt().format(new Date());
    }

    /** "2026-12-19T11:55:00.123Z" → "19/12/2026 18:55" (giờ máy). */
    public static String pretty(String iso) {
        if (iso == null || iso.isEmpty()) {
            return "";
        }
        try {
            Date d = fmt().parse(iso.length() >= 24 ? iso.substring(0, 23) + "Z" : iso);
            return new SimpleDateFormat("dd/MM/yyyy HH:mm", Locale.getDefault()).format(d);
        } catch (ParseException e) {
            return iso.replace('T', ' ').substring(0, Math.min(16, iso.length()));
        }
    }
}
