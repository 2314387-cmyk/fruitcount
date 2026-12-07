# Kết quả huấn luyện lần 1 – FruitCount (12/11/2026)

**Model:** YOLO11s detect, imgsz 960, 120 epoch tối đa, GPU L4 (Colab), Ultralytics 8.4.211. 9 lớp: cacao_gd1/gd2/gd3, cacao_chin, cacao_hong, hong_chin, hong_chua_chin, dau_chin, dau_chua_chin.

**Dữ liệu:** RipSetCocoaCNCH12 (4.005 ảnh, CC BY 4.0) + PERSIMMON Roboflow (97 ảnh gốc, CC BY 4.0) + Strawberry Luke (654 ảnh, CC BY 4.0). Ca cao chia train/val/test theo nhóm chụp (103 nhóm), cân bằng giai đoạn. Tập test: 524 ảnh, 879 quả.

## Phát hiện (tập test)
| Lớp | P | R | mAP50 |
|---|---|---|---|
| Tất cả | 0,798 | 0,660 | **0,672** (mAP50-95 0,584) |
| cacao_gd1 | 0,850 | 0,391 | 0,598 |
| cacao_gd2 | 0,449 | 0,630 | 0,415 |
| cacao_gd3 | 0,627 | 0,618 | 0,587 |
| cacao_chin | 0,964 | 0,958 | **0,984** |
| cacao_hong | 0,942 | 0,655 | 0,689 |
| hong_chin | 0,896 | 0,911 | **0,950** |
| dau_chin | 0,907 | 0,704 | 0,747 |
| dau_chua_chin | 0,747 | 0,413 | 0,409 |

## Đếm (độ chính xác đếm = 1 − Σ|n̂−n| / Σn)
- Ngưỡng chung 0,25, NMS theo lớp: 67,0%.
- Gộp khung trùng giữa các lớp (agnostic NMS) + ngưỡng riêng từng loại quả: **75,4%** (ca cao 75,8%, dâu 71,9%, hồng 83,9%).

## Nhận xét
- Đếm thừa ca cao do một trái bị khoanh 2 lần với 2 giai đoạn non → khắc phục bằng agnostic NMS.
- Giai đoạn non ca cao khó phân biệt bằng ảnh → trên app gộp thành "chưa chín".
- Điểm yếu: trái ca cao nhỏ, dâu chưa chín, thiếu hồng chưa chín, ca cao trái đỏ bị nhận nhầm là hồng → dẫn tới lần 2.
