package com.dnthach.fruitcount.net;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.ConnectException;
import java.net.HttpURLConnection;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;

/** Gọi máy chủ phân tích FruitCount — cùng API với bản web (POST /api/analyze/image). Chạy ở luồng nền. */
public final class ApiClient {
    private ApiClient() {
    }

    public static AnalyzeResult analyzeImage(String server, File image, String crop) throws IOException {
        if (server == null || server.isEmpty()) {
            throw new IOException("Chưa kết nối máy chủ phân tích. Về trang đầu → “Tự tìm máy chủ”.");
        }
        String boundary = "----FruitCount" + System.nanoTime();
        ByteArrayOutputStream body = new ByteArrayOutputStream();
        // giống bản web: ngưỡng tự động, tự cắt ô khi quả nhỏ, ảnh 1280 px
        field(body, boundary, "conf", "auto");
        field(body, boundary, "tiled", "auto");
        field(body, boundary, "imgsz", "1280");
        field(body, boundary, "crop", crop == null || crop.isEmpty() ? "auto" : crop);
        write(body, "--" + boundary + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\"" + image.getName()
                + "\"\r\nContent-Type: image/jpeg\r\n\r\n");
        try (InputStream in = new FileInputStream(image)) {
            byte[] buf = new byte[16384];
            int n;
            while ((n = in.read(buf)) > 0) body.write(buf, 0, n);
        }
        write(body, "\r\n--" + boundary + "--\r\n");
        byte[] bytes = body.toByteArray();

        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(server + "/api/analyze/image").openConnection();
            c.setRequestMethod("POST");
            c.setDoOutput(true);
            c.setConnectTimeout(8000);
            c.setReadTimeout(240000);
            c.setRequestProperty("Content-Type", "multipart/form-data; boundary=" + boundary);
            c.setFixedLengthStreamingMode(bytes.length);
            try (OutputStream out = c.getOutputStream()) {
                out.write(bytes);
            }
            int code = c.getResponseCode();
            String text = Http.readAll(code >= 400 ? c.getErrorStream() : c.getInputStream());
            JSONObject json;
            try {
                json = new JSONObject(text);
            } catch (Exception e) {
                throw new IOException(code == 200 ? "Máy chủ trả kết quả không đọc được." : "Máy chủ trả lỗi " + code + ".");
            }
            if (code != 200) {
                throw new IOException(json.optString("detail", "Máy chủ trả lỗi " + code + "."));
            }
            return AnalyzeResult.fromServer(json);
        } catch (ConnectException | UnknownHostException e) {
            throw new IOException("Không kết nối được máy chủ " + server
                    + ". Kiểm tra laptop đã chạy chay_api_cho_app.bat và cùng mạng Wi-Fi (hoặc cắm cáp USB).");
        } catch (SocketTimeoutException e) {
            throw new IOException("Máy chủ phân tích quá lâu không trả lời.");
        } finally {
            if (c != null) c.disconnect();
        }
    }

    private static void field(ByteArrayOutputStream out, String boundary, String name, String value) throws IOException {
        write(out, "--" + boundary + "\r\nContent-Disposition: form-data; name=\"" + name + "\"\r\n\r\n" + value + "\r\n");
    }

    private static void write(ByteArrayOutputStream out, String s) throws IOException {
        out.write(s.getBytes(StandardCharsets.UTF_8));
    }
}
