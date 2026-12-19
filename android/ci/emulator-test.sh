#!/usr/bin/env bash
# Chạy thử app trên máy ảo trong CI, dùng Firebase Emulator (không đụng dự án Firebase thật):
# tạo tài khoản thử → trang chủ → đếm ảnh (AI trên máy) → lưu → TẮT MẠNG: đếm cà rốt, đếm video, lưu offline,
# lịch sử "chờ đồng bộ", bản web báo offline → BẬT MẠNG: tự đồng bộ → chữ hệ thống cỡ lớn.
set -u
OUT=shots; mkdir -p $OUT
PKG=com.dnthach.fruitcount
APK=android/app/build/outputs/apk/debug/app-debug.apk
DIR=/data/user/0/$PKG/files
adb install -r "$APK" || { echo "::error::Cài APK thất bại"; exit 1; }
# tắt mọi bàn phím ảo (Gboard, nhập bằng giọng nói…) — lệnh input text vẫn gõ được — để không che nút
adb shell pm disable-user --user 0 com.google.android.inputmethod.latin >/dev/null 2>&1 || true
for ime in $(adb shell ime list -s 2>/dev/null | tr -d '\r'); do adb shell ime disable "$ime" >/dev/null 2>&1 || true; done
# máy ảo vừa khởi động hay hiện "… isn't responding": chờ cho máy ổn định rồi bấm "Wait" nếu còn
adb shell input keyevent KEYCODE_WAKEUP; sleep 25
adb shell pm grant $PKG android.permission.CAMERA || true
adb shell pm grant $PKG android.permission.ACCESS_FINE_LOCATION || true
adb shell pm grant $PKG android.permission.ACCESS_COARSE_LOCATION || true
adb logcat -c
n=0
shot() { n=$((n+1)); f=$(printf "%02d_%s" $n "$1"); adb exec-out screencap -p > $OUT/$f.png; echo "ảnh $f"; }
dump() { adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb pull /sdcard/ui.xml $OUT/ui_$1.xml >/dev/null 2>&1; }

# tìm phần tử theo id (#id) hoặc chữ; không thấy thì cuộn lên rồi thử lại
find_xy() {
  python3 - "$1" "$2" <<'PY'
import sys, re
t, f = sys.argv[1], sys.argv[2]
try:
    x = open(f, encoding='utf-8').read()
except Exception:
    sys.exit()
for node in re.findall(r'<node [^>]*>', x):
    rid = re.search(r'resource-id="([^"]*)"', node).group(1)
    txt = re.search(r'text="([^"]*)"', node).group(1)
    ok = rid.endswith(':id/' + t[1:]) if t.startswith('#') else t in txt
    if ok:
        a, b, c, d = map(int, re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', node).groups())
        if d - b > 4 and c - a > 4:
            print((a + c) // 2, (b + d) // 2); break
PY
}
anr() {   # bấm "Wait" / "Đợi" nếu có hộp thoại ứng dụng không phản hồi
  xy=$(find_xy "Wait" $OUT/ui_tap.xml); [ -n "$xy" ] && grep -q "isn't responding" $OUT/ui_tap.xml && { adb shell input tap $xy; echo "đóng hộp thoại ANR"; sleep 2; dump tap; }
}
tap() {
  for i in 1 2 3 4 5 6; do
    dump tap; anr
    xy=$(find_xy "$1" $OUT/ui_tap.xml)
    if [ -n "$xy" ]; then adb shell input tap $xy; echo "bấm $1 ($xy)"; return 0; fi
    adb shell input swipe 540 1700 540 700 300; sleep 1
  done
  echo "::warning::Không thấy $1"; return 1
}
text_of() { dump t; python3 - "$1" $OUT/ui_t.xml <<'PY'
import sys, re
t, f = sys.argv[1], sys.argv[2]
x = open(f, encoding='utf-8').read()
m = re.search(r'text="([^"]*)"[^>]*resource-id="[^"]*:id/' + t + '"', x)
print(m.group(1) if m else '')
PY
}
wait_result() {   # chờ AI đếm xong (ô tổng số có số)
  for i in $(seq 1 90); do
    v=$(text_of totalText)
    if [[ "$v" =~ ^[0-9]+$ ]]; then echo "$v"; return 0; fi
    sleep 2
  done
  echo "?"
}
send() {  # "Chia sẻ" một tệp sang màn hình Đếm quả
  adb shell am start -a android.intent.action.SEND -t "$2" --eu android.intent.extra.STREAM "file://$DIR/$1" -n $PKG/.QuickCountActivity >/dev/null
}

adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 >/dev/null
sleep 12
dump tap; anr
shot dang_nhap
tap "#toggleButton"; sleep 1
tap "#submitButton"; sleep 1
shot loi_tung_o
tap "#nameInput"; adb shell input text "Nguyen%sVan%sKiem"
tap "#emailInput"; adb shell input text "kiemtra@fruitcount.test"
tap "#passwordInput"; adb shell input text "Kiemtra123"
tap "#submitButton"; sleep 10
shot trang_chu

# tệp thử vào thư mục riêng của app (bản debug cho phép run-as), app tự đọc không cần quyền
cp $OUT/pan.mp4 /tmp/pan.mp4 2>/dev/null || true
for f in android/testdata/hong.jpg android/testdata/carot1.jpg android/testdata/dau.jpg /tmp/pan.mp4; do
  b=$(basename $f); adb push $f /data/local/tmp/$b >/dev/null 2>&1
  adb shell "run-as $PKG mkdir -p files; run-as $PKG cp /data/local/tmp/$b files/$b" || \
    adb shell "run-as $PKG sh -c 'cat > files/$b'" < $f
done
adb shell run-as $PKG ls -la files | tee -a $OUT/ket_qua.txt

send hong.jpg image/jpeg
sleep 3; shot dang_dem
T=$(wait_result); echo "Đếm ảnh hồng trên máy: $T quả" | tee -a $OUT/ket_qua.txt
shot dem_anh_hong
tap "#saveButton"; sleep 5
shot da_luu_online
echo "Lưu online: $(text_of saveStatus)" | tee -a $OUT/ket_qua.txt

# ---------- tắt mạng ----------
adb shell cmd connectivity airplane-mode enable; sleep 5
send carot1.jpg image/jpeg
T=$(wait_result); echo "Offline, đếm cà rốt: $T củ" | tee -a $OUT/ket_qua.txt
shot offline_carot
tap "#saveButton"; sleep 3
shot offline_da_luu
echo "Lưu offline: $(text_of saveStatus)" | tee -a $OUT/ket_qua.txt

send pan.mp4 video/mp4
sleep 4; shot dang_dem_video
T=$(wait_result); echo "Offline, đếm video quét ngang ảnh hồng: $T quả" | tee -a $OUT/ket_qua.txt
shot offline_video
tap "#saveButton"; sleep 3

adb shell am start -n $PKG/.MainActivity >/dev/null; sleep 3
tap "#historyButton"; sleep 4
shot lich_su_cho_dong_bo
adb shell am start -n $PKG/.WebAppActivity >/dev/null; sleep 4
shot web_offline
adb shell am start -n $PKG/.MainActivity >/dev/null; sleep 3
shot trang_chu_offline

# ---------- bật mạng lại: tự đồng bộ ----------
adb shell cmd connectivity airplane-mode disable; sleep 20
adb shell am start -n $PKG/.MainActivity >/dev/null; sleep 3
tap "#historyButton"; sleep 5
shot lich_su_da_dong_bo
adb shell am start -n $PKG/.MainActivity >/dev/null; sleep 3
shot trang_chu_da_dong_bo
curl -s -X POST -H "Authorization: Bearer owner" -H "Content-Type: application/json" \
  "http://localhost:8080/v1/projects/demo-fruitcount/databases/(default)/documents:runQuery" \
  -d '{"structuredQuery":{"from":[{"collectionId":"analyses","allDescendants":true}],"select":{"fields":[{"fieldPath":"total"},{"fieldPath":"kind"},{"fieldPath":"engine"},{"fieldPath":"fileName"}]}}}' \
  > $OUT/firestore_analyses.json || true
echo "Firestore (emulator) có $(grep -o '"fileName"' $OUT/firestore_analyses.json | wc -l) lần đếm" | tee -a $OUT/ket_qua.txt

# ---------- phần web (FruitCount đầy đủ): trang Phân tích đếm bằng AI trên điện thoại, không có máy chủ ----------
adb shell am start -n $PKG/.WebAppActivity --es route /analyze >/dev/null
sleep 25
shot web_phan_tich_trong
adb shell am start -a android.intent.action.SEND -t image/jpeg --eu android.intent.extra.STREAM "file://$DIR/dau.jpg" -n $PKG/.WebAppActivity >/dev/null
sleep 8
shot web_phan_tich
tap "Bắt đầu phân tích"; sleep 3
shot web_dang_dem
for i in $(seq 1 40); do dump w; grep -q "Lưu vào lịch sử\|quả</" $OUT/ui_w.xml && grep -qE 'text="[0-9]+"' $OUT/ui_w.xml && break; sleep 3; done
sleep 2
shot web_ket_qua
grep -oE 'text="[^"]*(quả|AI trên điện thoại|máy chủ)[^"]*"' $OUT/ui_w.xml | head -8 | sed 's/^/Web: /' | tee -a $OUT/ket_qua.txt
adb shell input keyevent 4; sleep 1

# ---------- chữ hệ thống cỡ lớn ----------
adb shell settings put system font_scale 1.3; sleep 2
adb shell am start -n $PKG/.QuickCountActivity >/dev/null; sleep 4
shot chu_to_dem_qua
adb shell am start -n $PKG/.MainActivity >/dev/null; sleep 3
shot chu_to_trang_chu
adb shell settings put system font_scale 1.0

adb logcat -d > $OUT/logcat_full.txt
grep -E "FruitCount|AndroidRuntime|FATAL|onnx|Ort|Firestore" $OUT/logcat_full.txt | tail -400 > $OUT/logcat.txt
if grep -q "FATAL EXCEPTION" $OUT/logcat_full.txt; then echo "::error::App bị dừng đột ngột (xem logcat)"; fi
exit 0
