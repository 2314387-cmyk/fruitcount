package com.dnthach.fruitcount.net;

import android.os.SystemClock;

import org.json.JSONArray;
import org.json.JSONObject;

import java.net.DatagramSocket;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.net.Socket;
import java.net.URL;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Enumeration;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Kiểm tra và tự tìm máy chủ phân tích (chạy ở luồng nền).
 * Thứ tự thử: localhost (điện thoại cắm cáp USB đã chạy adb reverse), 10.0.2.2 (máy ảo Android chạy trên laptop),
 * địa chỉ đã dùng, rồi dò cả mạng Wi-Fi x.x.x.1 → x.x.x.254 ở cổng 8000.
 */
public final class ServerScanner {
    public interface Progress {
        void onProgress(String text);
    }

    private ServerScanner() {
    }

    /** Gọi /api/health; null nếu không phải máy chủ FruitCount hoặc không trả lời kịp. */
    public static ServerInfo check(String url, int timeoutMs, String via) {
        url = ServerStore.normalize(url);
        if (url.isEmpty()) return null;
        HttpURLConnection c = null;
        long t0 = SystemClock.elapsedRealtime();
        try {
            c = (HttpURLConnection) new URL(url + "/api/health").openConnection();
            c.setConnectTimeout(timeoutMs);
            c.setReadTimeout(timeoutMs);
            c.setUseCaches(false);
            if (c.getResponseCode() != 200) return null;
            JSONObject o = new JSONObject(Http.readAll(c.getInputStream()));
            if (!o.has("ok")) return null;
            List<String> crops = new ArrayList<>();
            JSONArray a = o.optJSONArray("crops");
            if (a != null) {
                for (int i = 0; i < a.length(); i++) crops.add(a.optString(i));
            }
            return new ServerInfo(url, o.optBoolean("ok"), o.optString("model"), crops,
                    SystemClock.elapsedRealtime() - t0, via);
        } catch (Exception e) {
            return null;
        } finally {
            if (c != null) c.disconnect();
        }
    }

    public static List<ServerInfo> discover(String saved, Progress progress, AtomicBoolean cancel) throws InterruptedException {
        final Map<String, ServerInfo> found = new ConcurrentHashMap<>();
        ExecutorService pool = Executors.newFixedThreadPool(48);
        try {
            if (progress != null) progress.onProgress("Đang thử qua cáp USB và máy ảo…");
            List<String[]> quick = new ArrayList<>();
            quick.add(new String[]{"http://localhost:" + ServerStore.PORT, "cáp USB (adb reverse)"});
            quick.add(new String[]{"http://10.0.2.2:" + ServerStore.PORT, "máy ảo Android → laptop"});
            if (saved != null && !saved.isEmpty()) quick.add(new String[]{saved, "đã dùng lần trước"});
            List<java.util.concurrent.Future<?>> waits = new ArrayList<>();
            for (String[] q : quick) {
                waits.add(pool.submit(() -> {
                    ServerInfo info = check(q[0], 2500, q[1]);
                    if (info != null) found.putIfAbsent(info.url, info);
                }));
            }
            for (java.util.concurrent.Future<?> f : waits) {
                try {
                    f.get();
                } catch (Exception ignored) {
                }
            }

            final List<String> hosts = subnetHosts();
            final int total = hosts.size();
            final AtomicInteger done = new AtomicInteger();
            for (String host : hosts) {
                pool.execute(() -> {
                    if (!cancel.get() && portOpen(host, ServerStore.PORT, 700)) {
                        ServerInfo info = check("http://" + host + ":" + ServerStore.PORT, 3000, "Wi-Fi");
                        if (info != null) found.putIfAbsent(info.url, info);
                    }
                    int n = done.incrementAndGet();
                    if (progress != null && (n % 16 == 0 || n == total)) {
                        progress.onProgress("Đang dò mạng Wi-Fi… " + n + "/" + total);
                    }
                });
            }
            pool.shutdown();
            while (!pool.awaitTermination(200, TimeUnit.MILLISECONDS)) {
                if (cancel.get()) {
                    pool.shutdownNow();
                    throw new InterruptedException("Đã dừng tìm.");
                }
            }
        } finally {
            pool.shutdownNow();
        }
        List<ServerInfo> list = new ArrayList<>(found.values());
        Collections.sort(list, (a, b) -> {
            int wa = "Wi-Fi".equals(a.via) ? 1 : 0, wb = "Wi-Fi".equals(b.via) ? 1 : 0;
            return wa != wb ? wa - wb : Long.compare(a.ms, b.ms);
        });
        return list;
    }

    private static boolean portOpen(String host, int port, int timeoutMs) {
        try (Socket s = new Socket()) {
            s.connect(new InetSocketAddress(host, port), timeoutMs);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    /** Mọi máy trong (tối đa 3) mạng riêng mà điện thoại đang nối. */
    private static List<String> subnetHosts() {
        Set<String> prefixes = new LinkedHashSet<>();
        for (InetAddress a : localIPv4()) {
            byte[] b = a.getAddress();
            int b0 = b[0] & 0xff, b1 = b[1] & 0xff, b2 = b[2] & 0xff;
            boolean priv = b0 == 10 || (b0 == 172 && b1 >= 16 && b1 <= 31) || (b0 == 192 && b1 == 168);
            if (priv && prefixes.size() < 3) prefixes.add(b0 + "." + b1 + "." + b2 + ".");
        }
        List<String> hosts = new ArrayList<>();
        for (String p : prefixes) {
            for (int h = 1; h < 255; h++) hosts.add(p + h);
        }
        return hosts;
    }

    /** Địa chỉ IPv4 của điện thoại trong mạng, địa chỉ chính đứng đầu. */
    public static List<InetAddress> localIPv4() {
        List<InetAddress> list = new ArrayList<>();
        try (DatagramSocket s = new DatagramSocket()) {
            // không gửi gói tin nào: chỉ hỏi hệ điều hành sẽ đi ra mạng bằng địa chỉ nào
            s.connect(InetAddress.getByName("8.8.8.8"), 53);
            InetAddress a = s.getLocalAddress();
            if (a instanceof Inet4Address && !a.isLoopbackAddress() && !a.isAnyLocalAddress()) list.add(a);
        } catch (Exception ignored) {
        }
        try {
            Enumeration<NetworkInterface> nis = NetworkInterface.getNetworkInterfaces();
            while (nis != null && nis.hasMoreElements()) {
                NetworkInterface ni = nis.nextElement();
                if (ni.isLoopback() || !ni.isUp()) continue;
                Enumeration<InetAddress> as = ni.getInetAddresses();
                while (as.hasMoreElements()) {
                    InetAddress a = as.nextElement();
                    if (a instanceof Inet4Address && !a.isLoopbackAddress() && !list.contains(a)) list.add(a);
                }
            }
        } catch (Exception ignored) {
        }
        return list;
    }
}
