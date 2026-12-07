# Đánh giá trên ảnh vườn thật (bộ đáp án chuẩn)

Trang **"Đánh dấu quả"** trong app cho phép người dùng chấm đủ từng quả trên ảnh thật (model chấm sẵn, người sửa: thêm quả sót, bỏ chấm sai). Ảnh + toạ độ lưu ở `backend/gold/` (không đưa lên GitHub).

## Kết quả đợt đầu: 7 ảnh ca cao (13/11/2026)
| Ảnh | Số quả thật | App đếm (ngưỡng 0,40) | Quả app đếm sai |
|---|---|---|---|
| 1 | 16 | 12 | 0 |
| 2 | 48 | 18 | 0 |
| 3 | 38 | 10 | 0 |
| 4 | 8 | 5 | 0 |
| 5 | 25 | 11 | 0 |
| 6 | 9 | 1 | 0 |
| 7 | 45 | 3 | 0 |
| **Tổng** | **189** | **60** | **0** |

- **Precision ≈ 100%**: không có chấm nào phải xoá — quả app đếm đều là quả thật.
- **Recall ≈ 32%** (60/189): app bỏ sót nhiều trái nhỏ, bị che, ở xa; các ảnh thử là ảnh chụp màn hình độ phân giải thấp (230–830 px).
- Hạ ngưỡng xuống 0,10 chỉ tăng lên tối đa 87/189 quả → **nguyên nhân là model chưa thấy, không phải do ngưỡng**.

## Hướng khắc phục
1. Thu thập ảnh vườn thật ở Việt Nam (chụp gần, đủ sáng, độ phân giải gốc của điện thoại) và đánh dấu bằng trang "Đánh dấu quả".
2. Huấn luyện lại có thêm các ảnh này, huấn luyện theo ô cắt cùng cỡ lúc suy luận (quả nhỏ).
3. Dùng video thay ảnh đơn: quả bị che ở góc này xuất hiện ở góc khác, app theo dõi ID nên mỗi quả chỉ đếm một lần.
