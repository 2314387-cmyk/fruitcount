#!/usr/bin/env bash
# Chạy thử app Android Studio trên máy ảo trong CI: mở app, thử đăng nhập sai (kiểm tra nối Firebase), mở FruitCount đầy đủ.
set -u
OUT=shots; mkdir -p $OUT
APK=android/app/build/outputs/apk/debug/app-debug.apk
adb install -r "$APK" || { echo "::error::Cài APK thất bại"; exit 1; }
# tắt bàn phím ảo Gboard (lệnh input text vẫn gõ được) để nó không che nút hay bật màn hình chủ đề
adb shell pm disable-user --user 0 com.google.android.inputmethod.latin >/dev/null 2>&1 || true
adb shell settings put secure show_ime_with_hard_keyboard 0 || true
adb logcat -c
adb shell monkey -p com.dnthach.fruitcount -c android.intent.category.LAUNCHER 1
sleep 15
adb exec-out screencap -p > $OUT/1_dang_nhap.png

tap_text() {
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
  adb pull /sdcard/ui.xml $OUT/ui_$2.xml >/dev/null 2>&1
  python3 - "$1" "$OUT/ui_$2.xml" <<'PY' > /tmp/xy
import sys, re
t, f = sys.argv[1], sys.argv[2]
x = open(f, encoding='utf-8').read()
for node in re.findall(r'<node [^>]*>', x):
    rid = re.search(r'resource-id="([^"]*)"', node).group(1)
    txt = re.search(r'text="([^"]*)"', node).group(1)
    hint = (re.search(r'hint="([^"]*)"', node) or [None, ''])[1]
    ok = rid.endswith(':id/' + t[1:]) if t.startswith('#') else (t in txt or t in hint)
    if ok:
        a, b, c, d = map(int, re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', node).groups())
        print((a + c) // 2, (b + d) // 2); break
PY
  if [ -s /tmp/xy ]; then adb shell input tap $(cat /tmp/xy); echo "tap '$1' at $(cat /tmp/xy)"; else echo "::warning::Không thấy '$1'"; fi
}

# đăng nhập bằng tài khoản không có thật → phải báo lỗi (chứng tỏ app nói chuyện được với Firebase Auth)
tap_text "#emailInput" email
adb shell input text "kiemtra.ci.khongco@example.com"
tap_text "#passwordInput" matkhau
adb shell input text "SaiMatKhau123"
sleep 1
tap_text "#submitButton" nut_dangnhap
sleep 8
adb exec-out screencap -p > $OUT/2_dang_nhap_sai.png
adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb pull /sdcard/ui.xml $OUT/ui_sau_dangnhap.xml >/dev/null 2>&1
grep -oE 'text="[^"]*"[^>]*resource-id="[^"]*errorText"' $OUT/ui_sau_dangnhap.xml | head -1 | sed 's/^/Thông báo lỗi: /' | tee $OUT/thong_bao_loi.txt

tap_text "#toggleButton" sang_dangky
sleep 2
adb exec-out screencap -p > $OUT/3_dang_ky.png

# FruitCount đầy đủ (giao diện web đóng gói trong app)
adb shell am start -n com.dnthach.fruitcount/.WebAppActivity
sleep 20
adb exec-out screencap -p > $OUT/4_web.png

adb logcat -d > $OUT/logcat_full.txt
grep -E "FruitCount|AndroidRuntime|FATAL|chromium|FirebaseAuth|Firestore" $OUT/logcat_full.txt | tail -400 > $OUT/logcat.txt
if grep -q "FATAL EXCEPTION" $OUT/logcat_full.txt; then echo "::error::App bị dừng đột ngột (xem logcat)"; fi
exit 0
