package com.dnthach.fruitcount.ai;

/** Tên lớp "loai_trangthai" → loại quả + mức chín (giống backend/app/classes.py). */
public final class Classes {
    private Classes() {
    }

    public static final String[] CROPS = {"cacao", "hong", "dau", "carot"};

    public static boolean isCrop(String c) {
        for (String k : CROPS) if (k.equals(c)) return true;
        return false;
    }

    /** Trả {loại quả, mức chín}. */
    public static String[] parse(String name) {
        String n = name == null ? "" : name.toLowerCase().trim();
        int u = n.indexOf('_');
        String crop = u < 0 ? n : n.substring(0, u);
        String state = u < 0 ? "" : n.substring(u + 1);
        if (!isCrop(crop)) return new String[]{crop.isEmpty() ? "khac" : crop, "chua_ro"};
        String rip;
        if (state.startsWith("gd") && state.length() > 2 && state.substring(2).matches("\\d+")) rip = "chua_chin";
        else if (state.equals("chua_chin") || state.equals("unripe") || state.equals("xanh")) rip = "chua_chin";
        else if (state.equals("chin") || state.equals("ripe")) rip = "chin";
        else if (state.equals("hong") || state.equals("damaged") || state.equals("abortion")) rip = "hong";
        else rip = "chua_ro";
        return new String[]{crop, rip};
    }
}
