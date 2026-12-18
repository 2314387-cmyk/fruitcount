# Nguồn dữ liệu & giấy phép — Agri-Vision (đồ án mới)

Ghi lại MỌI bộ dữ liệu bên ngoài được dùng, để trích dẫn đúng trong báo cáo.

| # | Bộ dữ liệu | Loại quả | Số ảnh | Nhãn | Giấy phép | Link | Ngày tải |
|---|---|---|---|---|---|---|---|
| 1 | PERSIMMON (by PERSIMMON) | Hồng | 100 | Đường viền (polygon), 1 lớp | CC BY 4.0 (phải ghi nguồn) | https://universe.roboflow.com/persimmon-a7yje/persimmon-kscir | 11/11/2026 |

Đã loại: persimmon_datasets (csm) — 805 ảnh, CC BY 4.0, nhưng toàn ảnh cây trong nhà, ít quả.
| 2 | RipSetCocoaCNCH12 (Giraldo-Carvajal et al., Data 2023, 8(6):112) | Ca cao | 4.116 ảnh / 7.917 quả | Khung + đường viền, 5 lớp: C1 (0–2 tháng), C2 (2–4), C3 (4–6), C4 (thu hoạch), CA (hỏng sớm) | CC BY 4.0 (phải ghi nguồn) | https://doi.org/10.5281/zenodo.7968315 | 11/11/2026 |
Dự phòng (chưa dùng): Cocoa Ripeness Dataset TCS 01 (UNAB) — 476 ảnh, chỉ nhãn cả ảnh, trang gốc ghi "All rights reserved".
| 3 | Strawberry dataset for object detection (Pastell & Victor 2022, Natural Resources Institute Finland – Luke) | Dâu tây | 654 ảnh (bản Zenodo) / 1.962 chín + 747 chưa chín + 1.859 cuống (bỏ) | Khung, lớp ripe / unripe / peduncle (bỏ peduncle) | CC BY 4.0 (phải ghi nguồn) | https://zenodo.org/records/6126677 | 11/11/2026 |
Dự phòng dâu: Multi-class strawberry ripeness detection (Thổ Nhĩ Kỳ, 2026) — 566 ảnh nhà kính, 3 mức chín; chưa rõ giấy phép. https://www.kaggle.com/datasets/mahyeks/multi-class-strawberry-ripeness-detection-dataset
| 4 | KaraAgro AI Cocoa Dataset (KaraAgro AI, Ghana 2022) | Ca cao | **KHÔNG DÙNG** — máy chủ Harvard Dataverse từ chối tải (403), bản Dataset Ninja tải về rỗng | — | CC0 1.0 | https://doi.org/10.7910/DVN/BBGQSP | 12/11/2026 |
| 5 | iNaturalist – Theobroma cacao, Diospyros kaki, Fragaria × ananassa (research grade) | Cả 3 | Tải 1.800 ảnh (900 ca cao, 400 hồng, 500 dâu), sau lọc còn **767 ảnh** (607 train / 77 val / 83 test) | Khung do Grounding DINO khoanh; độ chín gợi ý theo màu; lọc lá/hoa bằng CLIP (ViT-L/14); ô khó duyệt tay ~1.100 ô (ưu tiên ca cao đỏ/tím) | CC BY / CC0 / **CC BY-NC** (phi thương mại — hợp với đồ án) từng ảnh — danh sách ghi công: Drive/agrivision/inat/ghi_nguon.csv | https://www.inaturalist.org | 12/11/2026 |
| 6 | Carrot_Defects **v4** "New Dataset Lableded" (CarrotQualityGrading, Roboflow Universe) | Cà rốt | 1.535 ảnh, dùng 1.524 (1.067 train / 302 val / 155 test; bỏ 11 ảnh không nhãn) | Gốc: đa giác 5 lớp Bends, Cracks, Green head, Healthy, Soft rot, khoanh **từng vết lỗi**. Đã đổi thành **1 khung nguyên củ / ảnh** (lấy từ đa giác Healthy/Bends, hoặc tách màu cam + vùng lỗi), mức = lỗi nặng nhất: Soft rot/Cracks → hỏng, Bends/Green head → chưa đạt, Healthy → đạt chuẩn | CC BY 4.0 (phải ghi nguồn) | https://universe.roboflow.com/carrotqualitygrading/carrot_defects-ixyms/dataset/4 | 18/12/2026 |
Không dùng bản v6 (1.571 ảnh) của cùng dự án: Roboflow báo 386 ảnh tạo lỗi và từ chối tải ("Download Unavailable").
