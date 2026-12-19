package com.dnthach.fruitcount.data;

import android.content.Context;

import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;

/**
 * Nối app với dự án Firebase "fruitcount" — cùng dự án, cùng tài khoản và dữ liệu với bản web
 * (frontend/js/services/config.js). Khai báo thẳng trong code nên không cần tệp google-services.json.
 */
public final class FirebaseSetup {
    private FirebaseSetup() {
    }

    public static void init(Context context) {
        if (!FirebaseApp.getApps(context).isEmpty()) {
            return; // đã khởi tạo (ví dụ có google-services.json)
        }
        FirebaseOptions options = new FirebaseOptions.Builder()
                .setApiKey("AIzaSyBswwTRrRjH_htjI9wRhBzQJrkRHXNBjDQ")
                .setApplicationId("1:193514435909:web:2536aa4da2c83e72223a2c")
                .setProjectId("fruitcount")
                .setStorageBucket("fruitcount.firebasestorage.app")
                .setGcmSenderId("193514435909")
                .build();
        FirebaseApp.initializeApp(context, options);
    }
}
