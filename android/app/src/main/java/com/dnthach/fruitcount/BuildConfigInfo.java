package com.dnthach.fruitcount;

import android.content.Context;
import android.content.pm.PackageInfo;

/** Đọc số phiên bản app (versionName trong build.gradle.kts). */
final class BuildConfigInfo {
    private BuildConfigInfo() {
    }

    static String versionName(Context c) {
        try {
            PackageInfo p = c.getPackageManager().getPackageInfo(c.getPackageName(), 0);
            return p.versionName == null ? "1.0" : p.versionName;
        } catch (Exception e) {
            return "1.0";
        }
    }
}
