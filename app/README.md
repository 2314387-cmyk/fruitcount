# App FruitCount – Visual Studio (.NET MAUI)

App chạy trên **điện thoại Android** và **Windows**, viết bằng C# trong Visual Studio (.NET MAUI).

- **FruitCount đầy đủ:** chính giao diện web của dự án (thư mục `frontend/`), đóng gói sẵn trong app, nên có đủ mọi trang: phân tích ảnh / video, chụp – quay trực tiếp, lịch sử, vườn, bản đồ, báo cáo, huấn luyện thêm. Dùng chung tài khoản Firebase và dữ liệu với web.
- **Phần viết bằng C#:** trang đầu (kết nối máy chủ, tự dò máy chủ trong Wi-Fi hoặc qua cáp USB), màn hình **Đếm nhanh** (chụp ảnh → máy chủ đếm → vẽ viền chấm và số trên từng quả), nhận ảnh "Chia sẻ" từ Thư viện ảnh, lưu báo cáo vào thư mục Tải xuống, quyền camera / GPS, nút quay lại của Android.
- **Máy chủ phân tích:** vẫn là máy chủ Python trên laptop (`backend/`). App gửi ảnh lên máy chủ qua Wi-Fi hoặc qua cáp USB.

```
app/
├── FruitCountApp.sln            ← mở tệp này bằng Visual Studio
└── FruitCountApp/
    ├── Pages/MainPage           ← trang đầu + FruitCount đầy đủ (WebView)
    ├── Pages/QuickCountPage     ← Đếm nhanh (C# thuần, vẽ bằng Microsoft.Maui.Graphics)
    ├── Controls/ResultDrawable  ← vẽ viền chấm, số thứ tự, màu theo mức chín
    ├── Services/Server.cs       ← nhớ, kiểm tra, tự dò máy chủ
    ├── Services/Api.cs          ← gọi /api/analyze/image
    ├── Services/NativeHost.cs   ← phục vụ giao diện web đóng gói + lệnh /__native/
    ├── Platforms/Android/       ← camera, GPS, chọn tệp, nhận ảnh chia sẻ
    └── Platforms/Windows/       ← WebView2
```

---

## 1. Cài một lần

1. **Visual Studio 2026 Community** (miễn phí). Khi cài, tick workload **“.NET Multi-platform App UI development”**. Bộ cài tự thêm Android SDK, JDK và máy ảo Android.
   - Đã có Visual Studio rồi: mở **Visual Studio Installer → Modify → tick workload đó → Modify**.
   - Visual Studio 2022 bản mới nhất cũng dùng được.
2. Có máy chủ phân tích chạy được (`chay_api.bat` đã từng chạy, có thư mục `backend\.venv`).

## 2. Chạy trên Windows (nhanh nhất)

1. Chạy `chay_api.bat` (hoặc `chay_api_cho_app.bat`).
2. Mở `app\FruitCountApp.sln` bằng Visual Studio. Lần đầu chờ Visual Studio tải gói (thanh dưới cùng).
3. Trên thanh công cụ, chọn **Windows Machine** → bấm nút ▶ xanh.
4. App mở cửa sổ FruitCount. Máy chủ mặc định là `http://localhost:8000`.

## 3. Chạy trên điện thoại Android

### Bật chế độ gỡ lỗi trên điện thoại (một lần)
1. **Cài đặt → Thông tin điện thoại** → bấm **Số hiệu bản tạo (Build number)** 7 lần.
2. **Cài đặt → Tuỳ chọn nhà phát triển** → bật **Gỡ lỗi USB**.
3. Cắm cáp vào laptop → trên điện thoại chọn **Cho phép gỡ lỗi USB**.

### Cài app từ Visual Studio
1. Trên thanh công cụ, bấm mũi tên cạnh nút ▶ → **Android Local Devices** → chọn tên điện thoại.
2. Bấm ▶. Lần đầu build Android mất 3–10 phút. App được cài và tự mở trên điện thoại.
   - Không có điện thoại: chọn **Android Emulators** để chạy máy ảo. Máy ảo tự thấy máy chủ ở `10.0.2.2:8000`.

### Nối app với máy chủ trên laptop
Trên laptop chạy **`chay_api_cho_app.bat`** (tắt `chay_api.bat` nếu đang mở, vì cùng dùng cổng 8000). Cửa sổ sẽ:
- in địa chỉ Wi-Fi của laptop, ví dụ `http://192.168.1.5:8000`;
- tự nối cổng qua cáp USB nếu điện thoại đang cắm (`adb reverse`).

Lần đầu Windows hỏi tường lửa: tick **Private networks** → **Allow**.

Trong app, ở trang đầu bấm **“Tự tìm máy chủ”**. App thử lần lượt: cáp USB (`localhost`), máy ảo (`10.0.2.2`), rồi dò cả mạng Wi-Fi. Có thể nhập tay địa chỉ in trên cửa sổ bat.

| Cách nối | Điều kiện | Địa chỉ trong app |
|---|---|---|
| Cùng Wi-Fi | điện thoại và laptop chung một mạng Wi-Fi (hoặc laptop bắt điểm phát của điện thoại) | `192.168.x.x:8000` |
| Cáp USB | đã bật Gỡ lỗi USB, chạy `chay_api_cho_app.bat` sau khi cắm cáp | `localhost:8000` |
| Máy ảo Android | chạy máy ảo trên chính laptop | `10.0.2.2:8000` |

Không có máy chủ vẫn đăng nhập, xem lịch sử, vườn, bản đồ, báo cáo được; chỉ phần phân tích cần máy chủ.

## 4. Tạo tệp APK để gửi thầy cô / cài máy khác

1. Chọn cấu hình **Release** và mục tiêu Android.
2. Chuột phải project **FruitCountApp → Publish…** → **Ad Hoc** → tạo khoá ký (đặt mật khẩu, nhớ lưu lại) → **Save As** ra tệp `.apk`.

   Hoặc mở **Developer PowerShell** (menu Tools → Command Line) trong thư mục `app\FruitCountApp`:
   ```
   dotnet publish -f net10.0-android -c Release
   ```
   Tệp nằm ở `bin\Release\net10.0-android\publish\com.dnthach.fruitcount-Signed.apk`. Đổi `net10.0` theo bản .NET đang cài (xem dòng TargetFramework khi build).
3. Gửi tệp `.apk` sang điện thoại → mở để cài (cho phép “cài ứng dụng không rõ nguồn”).

---

## 5. Các chức năng của app

| Chức năng | Cách hoạt động |
|---|---|
| FruitCount đầy đủ | Giao diện web đóng gói trong app, mở ở địa chỉ `https://appassets.androidplatform.net/` (Android) / `https://app.fruitcount.example/` (Windows). Vì là địa chỉ https nên trang web được dùng camera, GPS như trên Chrome. App nạp sẵn trang ngay lúc mở, giữ nguyên trang đang xem khi quay về trang đầu. |
| Tự dò máy chủ | `Services/Server.cs`: thử localhost, 10.0.2.2, địa chỉ cũ, rồi quét x.x.x.1–254 cổng 8000 (48 kết nối song song) và gọi `/api/health` để chắc đó là máy chủ FruitCount. |
| Đếm nhanh | Màn hình C#: chụp / chọn ảnh (tự xoay đúng chiều, thu về ≤ 2048 px), gửi `/api/analyze/image`, vẽ viền chấm quanh từng quả (cà rốt theo hình củ), số thứ tự trên quả, chạm để xem chi tiết, bảng chín / chưa chín / hỏng, lời khuyên thu hoạch (mốc 80%). Nút “Mở trong FruitCount” gửi ảnh sang trang Phân tích để lưu vào lịch sử. |
| Nhận ảnh chia sẻ | Trong Thư viện ảnh / Zalo… chọn ảnh hoặc video → **Chia sẻ → FruitCount** → app mở thẳng trang Phân tích với ảnh đó trong hàng chờ. |
| Tải tệp xuống | Báo cáo CSV / HTML, ảnh kết quả, bản sao lưu: app lưu vào **Tải xuống/FruitCount** (Android 10 trở lên) hoặc mở bảng Chia sẻ (máy cũ). |
| Quyền | Camera, vị trí: hỏi khi trang web cần lần đầu. Chọn nhiều ảnh / video cùng lúc. |
| Nút quay lại (Android) | Lùi trang trong FruitCount; ở trang Tổng quan / Đăng nhập thì về trang đầu của app. |
| Liên kết ngoài | Mở bằng trình duyệt của máy, không rời app. |

Sửa giao diện web (`frontend/`) xong chỉ cần build lại app: app luôn lấy đúng thư mục `frontend` của dự án.

## 6. Gặp lỗi thường gặp

| Lỗi | Cách xử lý |
|---|---|
| `NETSDK1147` / “workload maui not installed” | Visual Studio Installer → Modify → tick “.NET Multi-platform App UI development”. |
| `NETSDK1045` (bản .NET quá cũ) | Cập nhật Visual Studio. Project tự dùng bản .NET mà Visual Studio đang có. |
| Không thấy điện thoại trong danh sách | Đổi cáp (cáp sạc thường không truyền dữ liệu), chọn chế độ USB “Truyền tệp”, bấm Cho phép gỡ lỗi trên điện thoại. |
| `XA5300` / thiếu Android SDK | Tools → Android → Android SDK Manager → cài Android SDK Platform mới nhất. |
| App mở nhưng trang trắng / “Không có tệp: index.html” | Thư mục `app` phải nằm trong thư mục dự án, cạnh thư mục `frontend` (giữ nguyên cấu trúc repo). Build lại. |
| “Không kết nối được máy chủ” | Laptop đã chạy `chay_api_cho_app.bat`? Cùng Wi-Fi? Tường lửa đã cho phép? Thử cáp USB. Mạng trường / quán cà phê thường chặn các máy nhìn thấy nhau: dùng điểm phát của điện thoại hoặc cáp USB. |
| Muốn xem lỗi của trang web trong app | Cắm cáp, mở Chrome trên laptop → `chrome://inspect` → chọn trang FruitCount. |

Lần build đầu nếu Visual Studio báo lỗi biên dịch, chụp màn hình cửa sổ **Error List** gửi lại để sửa.
