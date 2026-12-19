package com.dnthach.fruitcount;

import android.app.Application;

import com.dnthach.fruitcount.data.FirebaseSetup;

/** Khởi động app: nối Firebase (cùng dự án với bản web). */
public class FruitCountApp extends Application {
    @Override
    public void onCreate() {
        super.onCreate();
        FirebaseSetup.init(this);
    }
}
