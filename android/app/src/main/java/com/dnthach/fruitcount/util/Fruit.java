package com.dnthach.fruitcount.util;

import android.graphics.Color;

/** Tên loại quả, mức chín, màu — giống hệt bản web (config.js, tokens.css). */
public final class Fruit {
    private Fruit() {
    }

    public static final String[] CROP_KEYS = {"auto", "cacao", "hong", "dau", "carot"};
    public static final String[] CROP_NAMES = {"Tự động nhận diện", "Ca cao", "Hồng giòn", "Dâu tây", "Cà rốt"};
    public static final String[] RIPE_KEYS = {"chin", "chua_chin", "hong"};

    /** Khối lượng trung bình một quả chín (gam) để ước sản lượng — như bản web. */
    public static int weightG(String crop) {
        switch (crop) {
            case "cacao": return 500;
            case "hong": return 180;
            case "dau": return 20;
            case "carot": return 100;
            default: return 0;
        }
    }

    public static String cropName(String crop) {
        if (crop == null) return "";
        switch (crop) {
            case "cacao": return "Ca cao";
            case "hong": return "Hồng giòn";
            case "dau": return "Dâu tây";
            case "carot": return "Cà rốt";
            default: return crop;
        }
    }

    /** Cà rốt không "chín": ba mức là Đạt chuẩn / Chưa đạt / Hỏng. */
    public static String ripeName(String crop, String ripeness) {
        boolean carot = "carot".equals(crop);
        if ("chin".equals(ripeness)) return carot ? "Đạt chuẩn" : "Chín";
        if ("chua_chin".equals(ripeness)) return carot ? "Chưa đạt" : "Chưa chín";
        if ("hong".equals(ripeness)) return "Hỏng";
        return "Chưa rõ";
    }

    public static String unit(String crop) {
        return "carot".equals(crop) ? "củ" : "quả";
    }

    public static int color(String ripeness) {
        if ("chin".equals(ripeness)) return Color.parseColor("#F07F32");
        if ("chua_chin".equals(ripeness)) return Color.parseColor("#86B850");
        if ("hong".equals(ripeness)) return Color.parseColor("#C07792");
        return Color.parseColor("#7F8A83");
    }

    public static String capitalize(String s) {
        return s == null || s.isEmpty() ? "" : Character.toUpperCase(s.charAt(0)) + s.substring(1);
    }
}
