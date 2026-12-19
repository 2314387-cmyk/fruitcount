#!/usr/bin/env bash
# Chạy thử app trên máy ảo Android trong CI: cài APK, mở app, chụp màn hình từng bước, lưu logcat.
set -u
OUT=shots; mkdir -p $OUT
APK=$(ls out/*-Signed.apk 2>/dev/null | head -1)
echo "APK: $APK"
adb install -r "$APK" || { echo "::error::Cài APK thất bại"; exit 1; }
adb logcat -c
adb shell monkey -p com.dnthach.fruitcount -c android.intent.category.LAUNCHER 1
sleep 30
adb exec-out screencap -p > $OUT/1_trang_dau.png

tap_text() {   # bấm vào phần tử có chữ $1 (tìm bằng uiautomator)
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
  adb pull /sdcard/ui.xml $OUT/ui_$2.xml >/dev/null 2>&1
  python3 - "$1" "$OUT/ui_$2.xml" <<'PY' > /tmp/xy
import sys, re
t, f = sys.argv[1], sys.argv[2]
x = open(f, encoding='utf-8').read()
for m in re.finditer(r'<node [^>]*?text="([^"]*)"[^>]*?bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', x):
    if t in m.group(1):
        a, b, c, d = map(int, m.groups()[1:]); print((a + c) // 2, (b + d) // 2); break
PY
  if [ -s /tmp/xy ]; then adb shell input tap $(cat /tmp/xy); echo "tap '$1' at $(cat /tmp/xy)"; else echo "::warning::Không thấy nút '$1'"; fi
}

tap_text "Mở FruitCount" mo_web
sleep 20
adb exec-out screencap -p > $OUT/2_fruitcount.png
adb shell input keyevent 4       # nút quay lại → về trang đầu
sleep 4
adb exec-out screencap -p > $OUT/3_quay_lai.png
tap_text "Đếm nhanh bằng camera" dem_nhanh
sleep 6
adb exec-out screencap -p > $OUT/4_dem_nhanh.png

adb logcat -d > $OUT/logcat_full.txt
grep -E "FruitCount|AndroidRuntime|FATAL|chromium|Console|mono-rt|DOTNET" $OUT/logcat_full.txt | tail -400 > $OUT/logcat.txt
if grep -q "FATAL EXCEPTION" $OUT/logcat_full.txt; then echo "::error::App bị dừng đột ngột (xem logcat)"; fi
ls -la $OUT
exit 0
