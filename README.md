# FruitCount — đếm và phân loại độ chín ca cao, hồng giòn, dâu tây, cà rốt

Đồ án chuyên ngành 2026. Ứng dụng web: đưa **ảnh hoặc video** vào → AI (YOLO11) khoanh từng quả → phân loại **chín / chưa chín / hỏng** → đếm (video: mỗi quả chỉ đếm một lần nhờ theo dõi ID) → ước tính sản lượng → xuất CSV / báo cáo PDF → lưu lịch sử (trình duyệt hoặc Firebase).

## Kết quả chính
| | |
|---|---|
| Model | YOLO11m, 7 lớp, huấn luyện lần 2 trên ~4.200 ảnh (RipSet, PERSIMMON, Luke, iNaturalist đã duyệt) |
| mAP50 tập test (572 ảnh) | **0,705** (ca cao chín 0,883 · ca cao chưa chín 0,933 · hồng chưa chín 0,775 · dâu chín 0,759) |
| Độ chính xác đếm (tập test) | 71% — ảnh chụp ngoài thực tế tăng từ 27% (lần 1) lên 61% (lần 2) |
| Ảnh vườn thật (7 ảnh ca cao) | không đếm nhầm quả nào; còn sót nhiều trái nhỏ/bị che (chi tiết trong `docs/`) |
| Cà rốt (model phụ) | YOLO11m, 3 lớp đạt chuẩn / chưa đạt / hỏng, `backend/weights/extra/carot.pt`; đếm đúng 99,4% ảnh 1 củ và 96,8% ảnh ghép nhiều củ, xếp đúng mức 80,5% (học thêm ảnh ghép bó / nằm chéo / có lá); chế độ tự động tự nhận ra ảnh cà rốt hay ảnh quả khác |
| Video | video 12 giây (30 khung/giây) trên laptop CPU: ~40 giây, đếm 114 quả hồng; chạy nền có thanh tiến độ, số quả tạm tính và bộ đếm chạy khi phát lại |

Chi tiết: [`docs/ket_qua_huan_luyen_lan_1.md`](docs/ket_qua_huan_luyen_lan_1.md), [`docs/ket_qua_huan_luyen_lan_2.md`](docs/ket_qua_huan_luyen_lan_2.md), [`docs/danh_gia_tren_anh_that.md`](docs/danh_gia_tren_anh_that.md), [`docs/ket_qua_carot.md`](docs/ket_qua_carot.md), nguồn dữ liệu và giấy phép: [`docs/NGUON_VA_GIAY_PHEP.md`](docs/NGUON_VA_GIAY_PHEP.md).

## Quy trình huấn luyện (thư mục `colab/`, chạy trên Google Colab GPU)
| Notebook | Việc |
|---|---|
| `buoc2_*` | Chuẩn bị dữ liệu: ca cao RipSet, hồng PERSIMMON / iNaturalist, dâu Luke → định dạng YOLO |
| `buoc3_huan_luyen` | Huấn luyện lần 1 (YOLO11s, 9 lớp) |
| `buoc4a_karaagro` | Thử bộ KaraAgro (không dùng: máy chủ từ chối tải) |
| `buoc4b_inat_tu_gan_nhan` | Ảnh iNaturalist → Grounding DINO khoanh quả → gợi ý độ chín → người duyệt |
| `buoc5_huan_luyen_lan2` | Huấn luyện lần 2 (YOLO11m, 7 lớp), đánh giá, chọn ngưỡng đếm, xuất model |
| `buoc6_cham_do_chin` | Thử nghiệm model phân loại độ chín riêng trên từng quả cắt ra (hướng phát triển) |
| `buoc7_carot` | Model phụ cà rốt (YOLO11s): dữ liệu Carrot_Defects v4 đã đổi sang khung nguyên củ, huấn luyện, chọn ngưỡng, xuất `carot.pt` |

## Cấu trúc
```
fruitcount_app/
├─ backend/                 API Python (FastAPI + YOLO)
│  ├─ app/main.py           các đường dẫn API
│  ├─ app/detector.py       suy luận ảnh (có chia ô) và video (tracking)
│  ├─ app/tiling.py         chia ô ảnh đông quả + gộp khung trùng
│  ├─ app/counting.py       đếm theo ID, bỏ phiếu lớp, đếm qua vạch
│  ├─ app/classes.py        quy ước tên lớp → loại quả + độ chín
│  ├─ app/botsort.yaml      cấu hình BoT-SORT (có bù chuyển động camera)
│  ├─ app/bytetrack.yaml    cấu hình ByteTrack
│  ├─ weights/              đặt best.pt vào đây sau khi huấn luyện
│  └─ Dockerfile            đóng gói lên Google Cloud Run
├─ frontend/                web app (HTML/CSS/JS thuần, không cần build)
│  ├─ index.html
│  ├─ css/                  tokens, base, layout, components, pages
│  ├─ js/main.js            khởi động + định tuyến + chặn trang khi chưa đăng nhập
│  ├─ js/core/              router (#/…), tiện ích DOM, định dạng số/ngày
│  ├─ js/services/          auth (Firebase Auth / cục bộ), db (Firestore / IndexedDB),
│  │                        api (gọi máy chủ YOLO), stats (thống kê + dự báo), report, exif
│  ├─ js/components/        khung ứng dụng, khung xem ảnh/video, biểu đồ SVG, ký hiệu quả
│  ├─ js/pages/             đăng nhập/đăng ký/quên MK, tổng quan, phân tích, lịch sử,
│  │                        chi tiết, vườn và lô, báo cáo, bản đồ, cài đặt, hồ sơ
│  └─ sample/               ảnh mẫu 130 quả (bộ PERSIMMON, CC BY 4.0)
├─ android/                 app Android Studio (Java + Firebase), mở thư mục này trong Android Studio
├─ app/                     app .NET MAUI (Visual Studio)
├─ firebase.json            Hosting + chuyển /api/** sang Cloud Run
├─ firestore.rules          mỗi người chỉ thấy lịch sử của mình
├─ chay_api.bat             bấm đúp để chạy API
├─ chay_api_cho_app.bat     chạy API cho điện thoại (mở cổng Wi-Fi + adb reverse)
└─ chay_web.bat             bấm đúp để mở web
```

## Chức năng web
- **Tài khoản:** đăng ký (họ tên, email, vai trò, đơn vị, mật khẩu có kiểm tra độ mạnh), đăng nhập, đăng nhập Google, quên mật khẩu (gửi email), xác minh email, hồ sơ, đổi mật khẩu. Trang trong app bị chặn khi chưa đăng nhập.
  - Có Firebase → Firebase Authentication + Firestore (dữ liệu theo từng người, quy tắc bảo mật trong `firestore.rules`).
  - Chưa có Firebase → chế độ máy cục bộ: tài khoản lưu trong IndexedDB, mật khẩu băm PBKDF2-SHA256 (120.000 vòng), chỉ để chạy thử.
- **Tổng quan:** số quả, tỉ lệ chín, sản lượng ước tính, quả hỏng (30 ngày); biểu đồ theo ngày; cơ cấu độ chín; lô nên thu hoạch; hướng dẫn bắt đầu cho người mới.
- **Vườn và lô:** thêm/sửa/xoá vườn (địa chỉ, diện tích, toạ độ GPS) và lô (loại cây, diện tích, số cây, ngày trồng); xu hướng tỉ lệ chín từng lô.
- **Phân tích:** ảnh, video, hoặc **nhiều ảnh cùng lúc** (hàng đợi); gắn lô; tự lưu; lọc theo loại/độ chín; sổ kiểm đếm; xuất CSV và báo cáo PDF.
- **Lịch sử:** tìm kiếm, lọc theo vườn/lô/loại quả/ngày, xem dạng bảng hoặc lưới ảnh, chọn nhiều để xuất CSV hoặc xoá; trang chi tiết từng lần phân tích.
- **Báo cáo:** theo khoảng ngày và vườn; **dự báo ngày thu hoạch** bằng hồi quy tuyến tính tỉ lệ chín theo ngày của từng lô (ngưỡng 80%); xuất CSV, in PDF.
- **Nhật ký vườn:** tưới, bón phân, phun thuốc, tỉa cành, thu hoạch (kg, số quả), chi phí; tự tính khối lượng TB một quả từ lần thu hoạch.
- **Đối chiếu sản lượng:** sản lượng cả lô ước tính = (quả chín ÷ số cây đã chụp) × số cây của lô × khối lượng TB; so với kg thu hoạch thực tế → sai số, MAPE.
- **Nhắc việc (chuông):** lô nên thu hoạch, sắp đến ngày thu hoạch, lâu chưa đếm, nhiều quả hỏng.
- **Hướng dẫn:** quy trình, chụp ảnh và quay video đúng cách, nhận biết độ chín, cách tính, hỏi đáp.
- **Bản đồ:** vườn và các lần đếm có GPS (lấy từ EXIF ảnh), màu theo tỉ lệ chín.
- **Mô hình AI:** kết quả huấn luyện từng lớp, so sánh lần 1 → lần 2, quy trình dữ liệu → huấn luyện → ứng dụng, dữ liệu và giấy phép.
- **Tìm kiếm nhanh (Ctrl+K hoặc phím /):** ô tìm trên thanh trên cùng và ở trang Tổng quan; tìm cùng lúc vườn, lô, lần phân tích, nhật ký, trang và thao tác; gõ không dấu vẫn ra ("hong gion" → "Hồng giòn"), tô sáng phần khớp, lọc theo phạm vi bằng phím Tab, điều hướng bằng phím mũi tên, nhớ các mục mở gần đây.
- **Vườn và lô:** ô tìm theo tên, địa chỉ, loại cây, ghi chú; lọc theo loại cây (kèm số lô); sắp xếp theo tên, tỉ lệ chín, nên thu hoạch trước, đếm gần đây, số cây.
- **Hiệu ứng giao diện:** chuyển trang có thanh tiến trình và nội dung hiện dần theo thứ tự, số liệu đếm lên, thanh biểu đồ mọc dần, nút có hiệu ứng gợn sóng khi bấm, thẻ nổi lên khi rê chuột kèm vệt sáng theo con trỏ, thẻ loại quả nghiêng 3D, nền chuyển động nhẹ ở phần đầu trang, thanh bên có nền trượt theo mục đang chọn, biểu đồ cột mọc lên và đường xu hướng vẽ dần, phần dưới trang hiện dần khi cuộn tới, hộp thoại/thông báo trượt vào; tự tắt khi máy bật chế độ giảm chuyển động.
- **Cài đặt:** địa chỉ API + kiểm tra kết nối, kết nối Firebase, giao diện sáng/tối, khối lượng TB mỗi quả, sao lưu/khôi phục JSON, xoá dữ liệu.

## App Visual Studio (Android, Windows)
Thư mục `app/`: app .NET MAUI mở bằng Visual Studio (`app/FruitCountApp.sln`), cài lên điện thoại Android qua cáp USB hoặc chạy trên Windows.
- Đóng gói nguyên giao diện web (`frontend/`), nên có đủ mọi trang, dùng chung tài khoản Firebase.
- Phần viết bằng C#: trang đầu kết nối máy chủ (tự dò trong Wi-Fi / qua cáp USB), màn hình Đếm nhanh có viền chấm và số trên từng quả, nhận ảnh "Chia sẻ" từ Thư viện ảnh, lưu báo cáo vào Tải xuống.
- Điện thoại gọi máy chủ trên laptop: chạy `chay_api_cho_app.bat` (mở cổng 8000 cho mạng Wi-Fi và tự nối qua cáp USB).

Hướng dẫn cài và chạy: [`app/README.md`](app/README.md).

## App Android Studio (Java + Firebase, đếm offline)
Thư mục `android/`: mở bằng Android Studio (File → Open → chọn thư mục `android`), viết bằng **Java 17**, minSdk 24 (Android 7.0), targetSdk 36.
- **AI chạy ngay trên điện thoại (không cần mạng, không cần máy chủ):** hai model YOLO11m (ca cao/hồng/dâu và cà rốt) được xuất sang ONNX (`android/ci/export_models.py`, trọng số float16, 40 MB mỗi model) và chạy bằng ONNX Runtime. Bộ đếm Java (`ai/Engine.java`) làm đúng các bước của máy chủ: phóng to ảnh nhỏ, cắt ô 640 chồng 20% + một lượt 1280, gộp khung trùng, ngưỡng riêng từng loại quả, tự quyết ảnh cà rốt hay quả khác, vẽ viền sát củ cà rốt (`ai/Outline.java`). Kiểm tra trên 5 ảnh × 5 chế độ: khớp máy chủ 25/25 (±5%), sai số tổng 2,9%.
- **Đếm video offline:** lấy khoảng 3 khung/giây, tìm quả từng khung, theo dõi bù chuyển động camera (`ai/Tracker.java`), quả thấy ≥3 khung mới đếm (giống min_hits của máy chủ).
- **Lưu offline, tự đồng bộ:** Firestore ghi vào bộ nhớ máy ngay cả khi mất mạng; trang chủ, màn hình Đếm quả và Lịch sử báo "Đang offline" / "Chờ đồng bộ", có mạng lại thì tự đẩy lên Firebase (web thấy ngay).
- **App không dùng máy chủ:** mọi ảnh và video (cả ở màn hình Đếm quả lẫn trang Phân tích của phần web trong app) được đếm bằng AI ngay trên điện thoại qua cầu nối `FCNative` (`NativeAI.java`), kết quả cùng dạng JSON với máy chủ. Máy chủ (`chay_api.bat`) chỉ dùng cho bản web trên máy tính và việc huấn luyện thêm.
- **Đăng nhập / đăng ký / quên mật khẩu** bằng Firebase Authentication, dùng chung tài khoản với web. Các form có nhãn phía trên ô, biểu tượng, lỗi hiện ngay dưới ô sai; giữ đúng bố cục khi chữ hệ thống phóng to 130%.
- **Nhận ảnh / video "Chia sẻ"** từ Thư viện ảnh → "Đếm quả (FruitCount)" đếm ngay.
- **FruitCount đầy đủ:** giao diện web đóng gói trong app (task `syncWeb`), tự đăng nhập; khi offline hiện màn hình báo và mời dùng phần đếm offline.
- **Kiểm thử tự động (GitHub Actions):** so bộ đếm Java với máy chủ trên máy tính; build APK; chạy máy ảo Android 14 với Firebase Emulator (không đụng dự án thật): tạo tài khoản, đếm ảnh, lưu, tắt mạng đếm cà rốt và video, lịch sử chờ đồng bộ, bật mạng tự đồng bộ, chữ cỡ lớn.

Chạy: mở `android/` trong Android Studio → đợi Gradle Sync → chọn máy ảo hoặc điện thoại (bật Gỡ lỗi USB) → bấm ▶ Run. Cài thẳng lên điện thoại: tệp `FruitCount.apk` (bản release, khoảng 110 MB).

## Quy ước tên lớp
`<loai>_<trang_thai>` — loai: `cacao`, `hong`, `dau`; trang_thai: `chin`, `chua_chin`, `hong` (quả hỏng; `gd1`–`gd3` của model lần 1 được hiểu là chưa chín).
Model hiện tại: `cacao_chin, cacao_chua_chin, cacao_hong, hong_chin, hong_chua_chin, dau_chin, dau_chua_chin`.
Ngưỡng tin cậy riêng từng loại quả nằm trong `backend/weights/thresholds.json` (người dùng không phải chỉnh).

## Chạy trên máy (Windows)
1. Cài Python 3.12, rồi bấm đúp `chay_api.bat` (lần đầu cài thư viện ~10 phút). Model `backend/weights/best.pt` đã có sẵn trong repo.
2. Mở **http://localhost:8000** (API phục vụ luôn giao diện web), hoặc bấm đúp `chay_web.bat` → http://localhost:5500.
   Video thử: `frontend/demo/thu_video_hong.mp4` (quét ngang ảnh mẫu PERSIMMON, CC BY 4.0).
3. Chưa có model vẫn bấm được **"Xem ảnh mẫu 130 quả hồng"** để xem giao diện.
4. Tài liệu API tự sinh: http://localhost:8000/docs

## API
| Đường dẫn | Mô tả |
|---|---|
| `GET /api/health` | trạng thái, tên model |
| `GET /api/classes` | danh sách lớp + loại quả + độ chín |
| `POST /api/analyze/image` | `file`, `conf`, `tiled` (auto/on/off) → danh sách quả: khung, đường viền, độ tin cậy, kích thước px |
| `POST /api/analyze/video` | `file`, `conf`, `tracker` (botsort/bytetrack), `min_hits`, `line` (`y:0.5`), `stride` (0 = tự chọn) → (chờ đến khi xong) danh sách quả duy nhất theo ID, khung theo từng frame, số quả theo thời gian |
| `POST /api/video/start` | như trên nhưng chạy nền → trả `job` ngay |
| `GET /api/video/{job}` | tiến độ (`frac`, số quả tạm tính, thời gian còn lại) và kết quả khi xong |
| `GET /api/thresholds` | ngưỡng tin cậy đang dùng cho từng loại quả |

## Các điểm kỹ thuật (đưa vào báo cáo)
- **Chia ô (tiling)** ảnh lớn thành ô 640 px chồng lấn 20%, cộng thêm lượt toàn cảnh; bỏ khung chạm mép ô; gộp bằng NMS không phân lớp kết hợp IoU và tỉ lệ giao/khung nhỏ → không đếm đôi quả nằm giữa hai ô.
- **Video nhanh:** chỉ phân tích ~5 khung/giây (khung bỏ qua chỉ `grab()`, không giải mã), thu nhỏ khung về cạnh dài 960 px, model chạy ở 640 px; chạy nền và báo tiến độ → nhanh hơn ~8–10 lần so với phân tích mọi khung.
- **Tracking** BoT-SORT có bù chuyển động camera (GMC) cho máy quay cầm tay; ByteTrack cho máy đứng yên.
- **Chống đếm lặp:** chỉ đếm ID tồn tại ≥ `min_hits` khung; giữ ID 60 khung khi bị lá che; tuỳ chọn chỉ đếm khi qua vạch.
- **Bỏ phiếu độ chín theo track:** lớp cuối = lớp có tổng độ tin cậy cao nhất suốt vòng đời quả → ổn định hơn từng khung lẻ.
- **Ước tính sản lượng** = số quả chín × khối lượng TB/quả (người dùng nhập).
- **GPS từ EXIF** → bản đồ lịch sử thu hoạch (Leaflet + OpenStreetMap).

## Triển khai Firebase (khi đã có model)
1. Tạo project trên https://console.firebase.google.com, bật **Authentication → Google** và **Firestore**.
2. Cài Firebase CLI, đăng nhập: `npm.cmd i -g firebase-tools` rồi `firebase login`.
3. API lên Cloud Run (cùng project, vùng `asia-southeast1`, tên dịch vụ `fruitcount-api`):
   `gcloud run deploy fruitcount-api --source backend --region asia-southeast1 --memory 2Gi --allow-unauthenticated`
4. Web lên Hosting: `firebase use --add` (chọn project) rồi `firebase deploy`.
5. Mở web → Cài đặt → dán `firebaseConfig` → Đăng nhập Google → lịch sử đồng bộ giữa các máy.

## Ghi chú
- `frontend/js/services/config.js` chứa cấu hình web Firebase của dự án. Đây là cấu hình công khai theo thiết kế của Firebase (bảo mật nằm ở `firestore.rules`); muốn dùng dự án Firebase riêng thì thay bằng cấu hình của bạn.
