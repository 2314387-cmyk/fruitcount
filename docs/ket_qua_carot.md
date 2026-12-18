# Kết quả huấn luyện cà rốt — YOLO11s, 3 lớp (18/12/2026)

Cà rốt dùng một **model phụ** (`backend/weights/extra/carot.pt`), chạy song song với model chính `best.pt`. Model chính không phải huấn luyện lại.

## Dữ liệu
- Nguồn: **Carrot_Defects v4** "New Dataset Lableded" (CarrotQualityGrading, Roboflow Universe), CC BY 4.0.
  https://universe.roboflow.com/carrotqualitygrading/carrot_defects-ixyms/dataset/4
- Không dùng bản v6 (1.571 ảnh): Roboflow báo 386 ảnh tạo lỗi và từ chối tải.
- Mỗi ảnh chụp **một củ** trên nền kim loại tối, ảnh 832×832.
- Nhãn gốc là đa giác 5 lớp: Healthy, Bends, Green head, Cracks, Soft rot. Bộ gốc **khoanh từng vết lỗi**, nên một củ có 5 vết thối thì có 5 khung.

### Vì sao phải đổi nhãn
Lần huấn luyện đầu tiên dùng nguyên nhãn gốc (gộp 5 lớp thành 3 mức). Model học khoanh **vết lỗi**, không khoanh **củ**, nên đếm sai: một củ có nhiều vết bị đếm thành nhiều củ.

Đã đổi thành **một khung bao nguyên củ cho mỗi ảnh**:
- Ảnh có đa giác Healthy hoặc Bends: hai lớp này vốn bao cả củ, nên lấy khung của đa giác.
- Ảnh chỉ có vết lỗi: tách màu cam (HSV) cộng vùng lỗi, lấy vùng liền khối chứa vết lỗi, rồi lấy khung bao vùng đó.
- Mức của củ lấy theo **lỗi nặng nhất**: Soft rot hoặc Cracks → `carot_hong` (hỏng); Bends hoặc Green head → `carot_chua_chin` (chưa đạt); chỉ Healthy → `carot_chin` (đạt chuẩn).
- Bỏ 11 ảnh không có nhãn.
- Đã kiểm tra bằng mắt 20 ảnh ngẫu nhiên: khung khớp với củ.

Tệp đã đổi nhãn: `C:\agrivision_data\du_lieu\carot\carot_nguyen_cu_v4.zip`.

| Tập | Ảnh | Đạt chuẩn | Chưa đạt | Hỏng |
|---|---|---|---|---|
| train | 1.067 | 175 | 388 | 504 |
| val | 302 | 52 | 109 | 141 |
| test | 155 | 25 | 51 | 79 |

## Huấn luyện
YOLO11s (khởi tạo từ COCO), ảnh 640 px, batch 16, 60 epoch (dừng sớm nếu 15 epoch không tiến bộ), GPU T4 trên Colab. Notebook: `colab/buoc7_carot.ipynb`.

## Tập test (155 ảnh)
mAP50 **0,809** | mAP50-95 0,729 | P 0,647 | R 0,850

| Lớp | P | R | mAP50 |
|---|---|---|---|
| carot_chin (đạt chuẩn) | 0,504 | 0,690 | 0,639 |
| carot_chua_chin (chưa đạt) | 0,631 | 0,905 | 0,836 |
| carot_hong (hỏng) | 0,808 | 0,957 | 0,953 |

Củ hỏng nhận rất tốt. Củ đạt chuẩn yếu nhất: dễ lẫn với củ chưa đạt vì vai xanh hoặc cong nhẹ khó thấy.

## Độ chính xác đếm (đo trên máy chủ của app)
Đo qua `/api/analyze/image` với ô loại quả = Cà rốt, ngưỡng 0,30, có gộp khung trùng không phân biệt lớp (agnostic NMS), giống hệt khi dùng app.

| | Model đầu (khoanh vết lỗi) | Model mới (khung nguyên củ) |
|---|---|---|
| Đếm đúng – 155 ảnh test, mỗi ảnh 1 củ | 69,0% | **98,7%** |
| Đếm đúng – 30 ảnh ghép 2×2 từ ảnh test (120 củ) | 89,2% | **100%** |
| Xếp đúng mức (đạt / chưa đạt / hỏng), ảnh 1 củ | 76,5% | **79,1%** |

- Notebook chọn ngưỡng 0,45 vì khi chấm trong Colab không gộp khung khác lớp. Trong app có gộp, nên mọi ngưỡng từ 0,15 đến 0,35 đều cho 98–99%; chọn **0,30** (`backend/weights/thresholds.json`).
- Thời gian: khoảng 0,2 giây/ảnh trên CPU khi chọn Cà rốt.

## Cách app chạy cà rốt
- Cà rốt là quả to, ít quả mỗi ảnh: model phụ chạy **một lượt trên nguyên ảnh ở 640 px**, không phóng to, không cắt ô. Ca cao, hồng, dâu vẫn phóng to và cắt ô như cũ.
- Chế độ **Tự động nhận diện** chạy cả hai model rồi tự quyết định **cả ảnh là ảnh cà rốt hay ảnh quả khác**. Phải có bước này vì hai model hay khoanh nhầm sang nhau (đo trên máy chủ):
  - Model chính chạy trên ảnh cà rốt: khoanh nhầm củ cà rốt thành "ca cao" hoặc "hồng", và khoanh cả những mảng nền kim loại tối (khung rất to). Trên 28 ảnh cà rốt nó tạo thêm 40 khung sai.
  - Model cà rốt chạy trên 41 ảnh hồng, dâu, ca cao: khoanh nhầm "cà rốt" ở 16 ảnh, vì nó chỉ học ảnh cà rốt.
- Cách quyết định (`Detector._arbitrate`), sau khi mỗi model đã lọc theo ngưỡng của mình:
  1. Khung "cà rốt" chứa từ 3 quả nhỏ trở lên do model chính khoanh → đó là một chùm quả khác, bỏ khung cà rốt.
  2. Khung cà rốt và khung của model chính đè lên cùng một vật → tin model cà rốt, trừ khi model chính tự tin hơn hẳn (hơn 0,35).
  3. Cộng độ tự tin: tổng của các khung cà rốt còn lại so với tổng của các khung model chính còn lại (không tính khung khổng lồ chiếm hơn 20% ảnh mà độ tin dưới 0,7, thường là nền). Cà rốt lớn hơn **gấp đôi** → ảnh cà rốt, chỉ giữ khung cà rốt. Ngược lại → ảnh quả khác, giữ nguyên kết quả model chính (y như trước khi thêm cà rốt).
- Video ở chế độ tự động: lấy 4 khung, mỗi khung bỏ phiếu theo đúng cách trên; quá nửa là cà rốt thì theo dõi bằng model cà rốt.
- Kết quả chế độ tự động, đo trên máy chủ. Các con số trong quy tắc (0,35; gấp đôi; 20%) được chọn trên nhóm ảnh thứ nhất, rồi kiểm tra lại trên nhóm ảnh thứ hai chưa dùng đến:

  | | Ảnh dùng để chọn quy tắc | Ảnh kiểm tra riêng (không dùng khi chọn) |
  |---|---|---|
  | Ảnh cà rốt: đếm đúng số củ | 30 ảnh, 60 củ: **100%** | 29 ảnh, 59 củ: **93,2%** (1 ảnh bị coi là ca cao, 1 ảnh ghép sót 1 củ) |
  | Ảnh quả khác: giữ nguyên kết quả cũ, không thêm cà rốt | 41 ảnh vườn / test: **40/41** (sai 1 ảnh nhỏ 320 px dùng làm hình minh hoạ) | 40 ảnh hồng: **37/40** (3 ảnh hồng chín bị nhận là cà rốt) |

  Biết trước loại quả thì nên chọn hẳn loại đó (lô trồng có ghi loại quả thì app tự chọn): khi chọn Cà rốt, đếm đúng 98,7%; khi chọn hồng, dâu, ca cao thì kết quả y như trước.
- Hướng cải thiện: huấn luyện lại model cà rốt có thêm ảnh hồng, dâu, ca cao làm ảnh nền (để nó học "không phải cà rốt"), khi đó chế độ tự động sẽ chắc hơn.
- Khi chọn một loại quả mà có hai model cùng chạy, app bỏ khung trùng giữa hai model (IoU > 0,5 hoặc khung này nằm gọn trong khung kia > 60%), giữ khung tự tin hơn.
- Chọn hẳn một loại quả thì chỉ chạy model của loại đó.

## Giới hạn
- Toàn bộ ảnh học là **một củ trên nền tối** sau thu hoạch. Chưa thử với đống cà rốt chồng lên nhau hay cà rốt còn đất. Ảnh ghép 4 củ chỉ là phép thử gần đúng cho trường hợp nhiều củ.
- Tập test cùng nguồn với tập train (cùng nền, cùng cách chụp), nên số đo trên ảnh ngoài thực tế sẽ thấp hơn.
