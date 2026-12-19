# Kết quả huấn luyện cà rốt — model phụ 3 lớp (18–19/12/2026)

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

## Lần 3 (19/12/2026): thêm ảnh ghép nhiều củ
Thử trên ảnh thật lấy từ mạng (bó 4 củ, 3 củ nằm chéo), model lần 2 khoanh **1 khung cho cả bó** hoặc không thấy củ nằm chéo. Lý do: mọi ảnh học đều là 1 củ nằm ngang trên nền kim loại tối.

**Dữ liệu `carot_ghep_v5.zip`** (tạo bằng `colab/cong_cu/tao_du_lieu_ghep_carot.py`):
- Cắt từng củ trong ảnh gốc theo mặt nạ (màu cam + đa giác nhãn), xoay cho nằm ngang.
- Dán nhiều củ vào một ảnh: 40% xếp **bó song song sát nhau**, 45% rải rác (1–10 củ, xoay đủ góc, che lấp nhau tối đa một nửa), 15% một củ to.
- 45% củ được vẽ thêm **cuống lá xanh**; khung chỉ bao phần củ còn thấy.
- Nền: kim loại (lấy từ ảnh gốc), đen, trắng, vân gỗ, chuyển màu, vải, ảnh vườn hồng; có bóng đổ, chỉnh sáng, mờ nhẹ.
- Thêm ảnh hồng **không có cà rốt** (48 ảnh, không trùng các ảnh hồng dùng để đo).
- Củ lấy đúng theo tập: ảnh ghép của tập test chỉ dùng củ của tập test.

| Tập | Ảnh gốc | Ảnh ghép (số củ) | Ảnh không có cà rốt |
|---|---|---|---|
| train | 1.067 | 1.500 (5.530) | 99 |
| val | 302 | 200 (737) | 7 |
| test | 155 | 200 (812) | 8 |

**Huấn luyện:** YOLO11s học tiếp từ model lần 2, 40 epoch, ảnh 640, GPU T4.

**Đo trên máy chủ của app** (chọn Cà rốt, ngưỡng 0,30):

| | Lần 2 | **Lần 3** |
|---|---|---|
| Đếm đúng – 155 ảnh test 1 củ | 98,7% | 98,1% |
| Đếm đúng – 30 ảnh ghép 2×2 từ ảnh test (120 củ) | 100% | 99,2% |
| Đếm đúng – 80 ảnh ghép nhiều củ của tập test (341 củ) | 41,1% | **96,8%** |
| Xếp đúng mức – ảnh 1 củ | 79,1% | 78,4% |
| Ảnh quả khác bị khoanh nhầm cà rốt (81 ảnh hồng, dâu, ca cao; ép chọn Cà rốt) | 35 ảnh | **10 ảnh** |
| Ảnh thật trên mạng: 3 củ nằm chéo | 0/3 | **3/3** |
| Ảnh thật trên mạng: bó 4 củ sát nhau | 1/4 | 1/4 (vẫn gộp thành 1–2 khung) |

mAP50 trên tập test mới (có ảnh nhiều củ) 0,769: đạt chuẩn 0,604 · chưa đạt 0,784 · hỏng 0,919.

**Chế độ Tự động với model lần 3** (đo trên máy chủ, quy tắc chọn ảnh cà rốt / ảnh quả khác giữ nguyên):
- 40 ảnh hồng kiểm tra riêng: **0/40** ảnh bị thêm cà rốt (lần 2: 3/40).
- 31 ảnh cà rốt (19 ảnh 1 củ + 12 ảnh ghép, 64 củ): **27/31 ảnh đếm đúng hoàn toàn**; 4 ảnh bị coi cả ảnh là ca cao, nên tính theo số củ chỉ đúng 73,4%.
- Ảnh thật 3 củ nằm chéo: 3 cà rốt (đúng). Ảnh thật bó 4 củ: bị coi là 2 quả ca cao (sai).
- Kết luận: chế độ tự động giờ gần như không nhận nhầm quả khác thành cà rốt, nhưng đôi khi bỏ lỡ cả ảnh cà rốt. Biết trước là cà rốt thì chọn Cà rốt để đếm chính xác nhất.

**Cần nói rõ khi báo cáo:** ảnh ghép của tập test do cùng một chương trình tạo ra, nên con số 96,8% cao hơn thực tế. Trên 2 ảnh thật, model mới đúng 1 ảnh, ảnh bó 4 củ còn sai. Muốn chắc chắn hơn cần chụp và gán nhãn ảnh thật nhiều củ (bó, đống, củ còn đất); trình sửa khung giờ đã vẽ được viền sát từng củ để làm việc này. Model lần 2 được giữ ở `backend/weights/extra_cu/carot_v2_khung_nguyen_cu.pt` để quay lại khi cần.

## Lần 4 (19/12/2026, chạy qua đêm): YOLO11m — model đang dùng
Cùng dữ liệu `carot_ghep_v5.zip`, đổi sang model lớn hơn **YOLO11m** (khởi tạo từ COCO), 80 epoch (dừng sớm sau 20 epoch không tiến bộ), ảnh nạp sẵn vào RAM, GPU T4; chạy xong lúc 3:05 sáng.

Trong Colab (tập test có ảnh nhiều củ): mAP50 **0,773** (lần 3: 0,769) · đạt chuẩn 0,577 · chưa đạt 0,812 · hỏng 0,928.

**Đo trên máy chủ** (chọn Cà rốt, ngưỡng 0,30, cùng bộ ảnh với lần 3):

| | Lần 3 (YOLO11s) | **Lần 4 (YOLO11m)** |
|---|---|---|
| Đếm đúng – 155 ảnh 1 củ | 98,1% | **99,4%** |
| Đếm đúng – 30 ảnh ghép 2×2 | 99,2% | 99,2% |
| Đếm đúng – 80 ảnh ghép nhiều củ (341 củ) | 96,8% | 96,8% |
| Xếp đúng mức – ảnh 1 củ | 78,4% | **80,5%** |
| Ảnh quả khác bị khoanh nhầm cà rốt (81 ảnh, ép chọn Cà rốt) | 10 | 12 |
| Ảnh thật bó 4 củ | 1/4 | **2/4** |
| Ảnh thật 3 củ nằm chéo | 3/3 | 3/3 |
| Thời gian mỗi ảnh trên CPU (chọn Cà rốt) | ~0,2 giây | ~0,5 giây |

Chọn YOLO11m vì xếp mức và đếm ảnh thật tốt hơn; đổi lại chậm hơn khoảng 0,3 giây mỗi ảnh. Bản lần 3 giữ ở `backend/weights/extra_cu/carot_v3_ghep_11s.pt`.

**Chế độ Tự động với YOLO11m** (cùng 73 ảnh như lần 3):
- 40 ảnh hồng: **0/40** bị thêm cà rốt (giống lần 3).
- 31 ảnh cà rốt (64 củ): 26/31 ảnh đếm đúng hoàn toàn (lần 3: 27/31); vẫn 4 ảnh bị coi cả ảnh là ca cao, 1 ảnh ghép sót 1 củ.
- Ảnh thật bó 4 củ: **2 cà rốt** (lần 3: bị coi là 2 quả ca cao); ảnh 3 củ nằm chéo: 3 cà rốt.

## Viền theo hình củ (19/12/2026)
Model cà rốt chỉ ra khung chữ nhật. Máy chủ vẽ thêm viền sát từng củ bằng màu (`backend/app/outline.py`, ~40 ms mỗi ảnh): lấy màu ở giữa khung, giữ vùng cùng màu, cắt chỗ dính sang củ bên cạnh, giữ lại đầu nhọn, làm trơn mép. App vẽ viền chấm quanh củ và ghi số thứ tự ngay trên củ; viền được lưu cùng kết quả.

Khung không còn phần củ nào của riêng nó mà nằm gọn trong khung khác đã có viền thì bị coi là đếm trùng và bỏ. Thử trên 118 ảnh (80 ảnh ghép nhiều củ + 30 ảnh 2×2 + 8 ảnh không có củ, tổng 461 củ, chọn Cà rốt; model cà rốt đang chạy trên máy là bản đã học thêm trên app lúc 7:41, bản lần 4 gốc lưu ở `backend/weights/extra_cu/carot_truoc_hoc_them_20261219_074135.pt`):

| | Trước | Sau |
|---|---|---|
| Độ chính xác đếm (1 − Σ\|sai\| / Σ củ) | 91,3% | **93,1%** |
| Ảnh đếm đúng hoàn toàn | 89/118 | **94/118** |
| Ảnh đếm tệ hơn | – | 0 |

Hạn chế: hai củ cùng màu nằm sát nhau mà model chỉ ra một khung thì viền vẫn bao cả hai; ảnh chụp màn hình còn khung cũ của app làm viền bị lệch.
