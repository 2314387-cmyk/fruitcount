#!/usr/bin/env bash
# Chạy thử app trên máy ảo Android trong CI: cài APK, mở app, chụp màn hình từng bước, lưu logcat.
set -u
OUT=shots; mkdir -p $OUT
APK=$(ls out/*-Signed.apk 2>/dev/null | head -1)
echo "APK: $APK"
adb install -r "$APK" || { echo "::error::Cài APK thất bại"; exit 1; }
adb push frontend/sample/hong_mau.jpg /sdcard/Pictures/hong_mau.jpg   # ảnh để thử "Chọn ảnh" ở Đếm nhanh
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

# Đếm nhanh: Chọn ảnh → bộ chọn ảnh của Android → bấm ảnh đầu tiên → máy chủ giả trả 130 quả
tap_text "Chọn ảnh" chon_anh
sleep 6
adb exec-out screencap -p > $OUT/5_bo_chon_anh.png
adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb pull /sdcard/ui.xml $OUT/ui_picker.xml >/dev/null 2>&1
python3 - "$OUT/ui_picker.xml" <<'PY' > /tmp/xy
import sys, re
x = open(sys.argv[1], encoding='utf-8').read()
nodes = re.findall(r'<node [^>]*?(?:resource-id="([^"]*)")[^>]*?(?:content-desc="([^"]*)")?[^>]*?bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', x)
best = None
for rid, desc, a, b, c, d in nodes:
    if 'icon_thumbnail' in rid or 'image' in rid.lower() and 'thumbnail' in rid.lower() or desc.lower().startswith(('photo', 'ảnh', 'image')):
        best = ((int(a) + int(c)) // 2, (int(b) + int(d)) // 2); break
if best: print(*best)
PY
if [ -s /tmp/xy ]; then adb shell input tap $(cat /tmp/xy); echo "tap ảnh $(cat /tmp/xy)"; else echo "::warning::Không thấy ảnh trong bộ chọn"; fi
sleep 12
adb exec-out screencap -p > $OUT/6_ket_qua.png
adb shell input swipe 160 500 160 150 400
sleep 2
adb exec-out screencap -p > $OUT/7_ket_qua_duoi.png
cat /tmp/mock.log > $OUT/mock.log 2>/dev/null

adb logcat -d > $OUT/logcat_full.txt
grep -E "FruitCount|AndroidRuntime|FATAL|chromium|Console|mono-rt|DOTNET" $OUT/logcat_full.txt | tail -400 > $OUT/logcat.txt
if grep -q "FATAL EXCEPTION" $OUT/logcat_full.txt; then echo "::error::App bị dừng đột ngột (xem logcat)"; fi
ls -la $OUT
exit 0
