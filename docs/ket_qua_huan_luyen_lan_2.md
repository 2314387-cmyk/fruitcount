# Kết quả huấn luyện lần 2 — YOLO11m, 7 lớp (12–13/11/2026)

## Dữ liệu
- Nguồn: RipSet (ca cao), PERSIMMON (hồng), Luke (dâu), iNaturalist đã lọc + duyệt (767 ảnh).
- iNaturalist: tải 1.800 ảnh → Grounding DINO khoanh 4.418 khung → gợi ý độ chín theo màu → lọc lá/hoa bằng CLIP ViT-L/14 (ngưỡng 0,2, hiệu chỉnh trên các ô duyệt tay) → duyệt tay ~1.100 ô (chủ yếu ca cao đỏ/tím) + 302 ô dâu.
  - ~80% nhãn "dâu chưa chín" tự động thực ra là lá/hoa → đã loại trước khi huấn luyện.
  - Tiêu chí ca cao đỏ: đỏ thẫm/tím mận = chưa chín; đỏ cam/cam vàng = chín; thâm đen/mốc = hỏng.
- Train 4.222 ảnh (7.200 sau cân bằng lớp hiếm), val 729, test 572.
- 7 lớp: cacao_chin, cacao_chua_chin, cacao_hong, hong_chin, hong_chua_chin, dau_chin, dau_chua_chin.

## Huấn luyện
YOLO11m, imgsz 960, batch 9, GPU L4 (Colab), dừng sớm ở epoch 57/70. Val mAP50 0,814.

## Tập test (572 ảnh)
mAP50 **0,705** | mAP50-95 0,581 | P 0,725 | R 0,672

| Lớp | P | R | mAP50 |
|---|---|---|---|
| cacao_chin | 0,924 | 0,827 | 0,883 |
| cacao_chua_chin | 0,879 | 0,845 | 0,933 |
| cacao_hong | 0,344 | 0,268 | 0,308 |
| hong_chin | 0,560 | 0,786 | 0,713 |
| hong_chua_chin | 0,591 | 0,880 | 0,775 |
| dau_chin | 0,930 | 0,662 | 0,759 |
| dau_chua_chin | 0,845 | 0,437 | 0,566 |

## So sánh lần 1 và lần 2 trên CÙNG tập test (độ chính xác đếm)
| | Lần 1 (YOLO11s) | Lần 2 (YOLO11m) |
|---|---|---|
| Ca cao | 74,0% | 72,2% |
| Hồng | 37,5% | **60,9%** |
| Dâu | 72,5% | 72,0% |
| Ảnh ngoài thực tế (iNaturalist) | 26,9% | **61,0%** |
| Tất cả | 70,0% | 71,0% |

Lần 2 tốt hơn rõ ở ảnh chụp ngoài thực tế và quả hồng; ca cao trái đỏ không còn bị nhận nhầm thành hồng.
