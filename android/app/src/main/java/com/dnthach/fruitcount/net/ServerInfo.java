package com.dnthach.fruitcount.net;

import com.dnthach.fruitcount.util.Fruit;

import java.util.List;

/** Một máy chủ phân tích FruitCount tìm được. */
public class ServerInfo {
    public final String url;
    public final boolean modelOk;
    public final String model;
    public final List<String> crops;
    public final long ms;
    public final String via;

    public ServerInfo(String url, boolean modelOk, String model, List<String> crops, long ms, String via) {
        this.url = url;
        this.modelOk = modelOk;
        this.model = model;
        this.crops = crops;
        this.ms = ms;
        this.via = via;
    }

    public String describe() {
        if (!modelOk) {
            return "Đã thấy máy chủ " + url + " nhưng máy chủ chưa nạp được model (xem cửa sổ chay_api_cho_app.bat).";
        }
        StringBuilder sb = new StringBuilder("Đã kết nối ").append(url).append(" · ").append(ms).append(" ms");
        if (!crops.isEmpty()) {
            sb.append("\nNhận diện được: ");
            for (int i = 0; i < crops.size(); i++) {
                if (i > 0) sb.append(", ");
                sb.append(Fruit.cropName(crops.get(i)));
            }
        }
        return sb.toString();
    }
}
