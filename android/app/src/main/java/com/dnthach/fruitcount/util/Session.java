package com.dnthach.fruitcount.util;

/**
 * Giữ tạm (chỉ trong bộ nhớ, không lưu ra máy) email + mật khẩu vừa đăng nhập ở màn hình đăng nhập của app,
 * để lần đầu mở FruitCount đầy đủ thì phần web tự đăng nhập luôn. Dùng xong là xoá.
 */
public final class Session {
    private static String email;
    private static String password;

    private Session() {
    }

    public static synchronized void rememberForWeb(String e, String p) {
        email = e;
        password = p;
    }

    /** Trả {email, mật khẩu} một lần rồi xoá; null nếu không có. */
    public static synchronized String[] takeForWeb() {
        if (email == null || password == null) {
            return null;
        }
        String[] r = {email, password};
        email = null;
        password = null;
        return r;
    }
}
