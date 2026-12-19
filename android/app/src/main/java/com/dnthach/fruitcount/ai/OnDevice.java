package com.dnthach.fruitcount.ai;

import android.content.Context;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import ai.onnxruntime.OrtEnvironment;

/** Nạp model AI có sẵn trong app (assets/models) một lần, dùng chung cho mọi màn hình — không cần mạng. */
public final class OnDevice {
    private static Engine engine;
    private static volatile boolean loading;

    private OnDevice() {
    }

    public static boolean isReady() {
        return engine != null;
    }

    public static synchronized Engine engine(Context context) throws Exception {
        if (engine != null) return engine;
        loading = true;
        try {
            Context ctx = context.getApplicationContext();
            JSONObject meta = new JSONObject(new String(read(ctx.getAssets().open("models/models.json")), StandardCharsets.UTF_8));
            JSONArray arr = meta.getJSONArray("models");
            OrtEnvironment env = OrtEnvironment.getEnvironment();
            int threads = Math.max(1, Math.min(4, Runtime.getRuntime().availableProcessors()));
            List<FruitModel> list = new ArrayList<>();
            for (int i = 0; i < arr.length(); i++) {
                JSONObject m = arr.getJSONObject(i);
                Map<Integer, String> names = new LinkedHashMap<>();
                JSONObject n = m.getJSONObject("names");
                for (Iterator<String> it = n.keys(); it.hasNext(); ) {
                    String k = it.next();
                    names.put(Integer.parseInt(k), n.getString(k));
                }
                byte[] bytes = read(ctx.getAssets().open("models/" + m.getString("file")));
                list.add(new FruitModel(env, bytes, m.getString("key"), i, names, threads));
            }
            Map<String, Float> thr = new LinkedHashMap<>();
            JSONObject t = meta.optJSONObject("thresholds");
            if (t != null) for (Iterator<String> it = t.keys(); it.hasNext(); ) {
                String k = it.next();
                thr.put(k, (float) t.getDouble(k));
            }
            engine = new Engine(list, thr);
            return engine;
        } finally {
            loading = false;
        }
    }

    /** Nạp sẵn ở luồng nền lúc mở app để lần đếm đầu không phải chờ. */
    public static void preload(Context context) {
        if (engine != null || loading) return;
        Thread t = new Thread(() -> {
            try {
                engine(context);
            } catch (Throwable ignored) {
                // lỗi sẽ được báo khi người dùng đếm
            }
        }, "nap-model");
        t.setPriority(Thread.MIN_PRIORITY);
        t.start();
    }

    private static byte[] read(InputStream in) throws IOException {
        try (InputStream i = in) {
            ByteArrayOutputStream out = new ByteArrayOutputStream(Math.max(1 << 16, i.available()));
            byte[] buf = new byte[1 << 16];
            int n;
            while ((n = i.read(buf)) > 0) out.write(buf, 0, n);
            return out.toByteArray();
        }
    }
}
