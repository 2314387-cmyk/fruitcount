package com.dnthach.fruitcount.util;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.os.Handler;
import android.os.Looper;

/** Trạng thái mạng: có Internet hay không, và báo khi đổi (để hiện "Đang offline" / "Đã đồng bộ"). */
public final class Net {
    public interface Listener {
        void on(boolean online);
    }

    private Net() {
    }

    public static boolean isOnline(Context ctx) {
        ConnectivityManager cm = (ConnectivityManager) ctx.getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) return false;
        Network n = cm.getActiveNetwork();
        if (n == null) return false;
        NetworkCapabilities c = cm.getNetworkCapabilities(n);
        return c != null && c.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
    }

    /** Theo dõi mạng; gọi listener trên luồng chính. Trả đối tượng để huỷ bằng {@link #stop}. */
    public static Object watch(Context ctx, Listener l) {
        ConnectivityManager cm = (ConnectivityManager) ctx.getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) return null;
        Handler main = new Handler(Looper.getMainLooper());
        Context app = ctx.getApplicationContext();
        ConnectivityManager.NetworkCallback cb = new ConnectivityManager.NetworkCallback() {
            @Override
            public void onAvailable(Network network) {
                main.post(() -> l.on(isOnline(app)));
            }

            @Override
            public void onLost(Network network) {
                main.postDelayed(() -> l.on(isOnline(app)), 300);
            }
        };
        try {
            cm.registerNetworkCallback(new NetworkRequest.Builder().addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET).build(), cb);
        } catch (Exception e) {
            return null;
        }
        main.post(() -> l.on(isOnline(app)));
        return cb;
    }

    public static void stop(Context ctx, Object handle) {
        if (!(handle instanceof ConnectivityManager.NetworkCallback)) return;
        ConnectivityManager cm = (ConnectivityManager) ctx.getSystemService(Context.CONNECTIVITY_SERVICE);
        try {
            if (cm != null) cm.unregisterNetworkCallback((ConnectivityManager.NetworkCallback) handle);
        } catch (Exception ignored) {
        }
    }
}
