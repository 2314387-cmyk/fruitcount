// Mô hình AI: trình bày kết quả huấn luyện, so sánh các lần, quy trình dữ liệu → huấn luyện → app (dùng khi bảo vệ đồ án).
import { esc } from '../core/dom.js';
import * as api from '../services/api.js';
import { fruitArt } from '../components/fruit-art.js';

// Số liệu từ notebook buoc5_huan_luyen_lan2 (tập test 572 ảnh) và buoc3 (lần 1); xem docs/ trong repo
const PER_CLASS = [
  ['cacao', 'Ca cao chín', 0.924, 0.827, 0.883], ['cacao', 'Ca cao chưa chín', 0.879, 0.845, 0.933], ['cacao', 'Ca cao hỏng', 0.344, 0.268, 0.308],
  ['hong', 'Hồng chín', 0.560, 0.786, 0.713], ['hong', 'Hồng chưa chín', 0.591, 0.880, 0.775],
  ['dau', 'Dâu chín', 0.930, 0.662, 0.759], ['dau', 'Dâu chưa chín', 0.845, 0.437, 0.566],
];
const COMPARE = [['Ca cao', 74.0, 72.2], ['Hồng giòn', 37.5, 60.9], ['Dâu tây', 72.5, 72.0], ['Ảnh ngoài thực tế', 26.9, 61.0], ['Tất cả', 70.0, 71.0]];
const DATA = [
  ['RipSetCocoaCNCH12', 'Ca cao', '4.005 ảnh', 'Colombia, 5 giai đoạn chín', 'CC BY 4.0'],
  ['PERSIMMON (Roboflow)', 'Hồng', '97 ảnh', 'cây hồng đông quả', 'CC BY 4.0'],
  ['Strawberry – Luke (Phần Lan)', 'Dâu tây', '654 ảnh', 'chín / chưa chín', 'CC BY 4.0'],
  ['iNaturalist (tự gán nhãn)', 'Cả 3', '767 ảnh', 'AI khoanh + người duyệt', 'CC BY / CC0 / CC BY-NC'],
];
const STEPS = [
  ['Thu thập', '4 bộ dữ liệu công khai, ~5.500 ảnh; ghi nguồn và giấy phép từng bộ.'],
  ['Gán nhãn', 'Grounding DINO khoanh quả → gợi ý độ chín theo màu → CLIP lọc lá/hoa → người duyệt ~1.400 ô.'],
  ['Huấn luyện', 'YOLO11m trên Colab GPU L4, ảnh 960 px, cân bằng lớp hiếm, chia tập theo nhóm chụp.'],
  ['Đánh giá', 'mAP trên tập test; độ chính xác ĐẾM; chọn ngưỡng riêng từng loại quả.'],
  ['Ứng dụng', 'Ảnh: chia ô bắt quả nhỏ. Video: theo dõi ID, mỗi quả đếm một lần. Ước tính sản lượng.'],
];
const bar = (v, cls = '') => `<span class="mb-bar ${cls}"><i style="width:${Math.round(v * 100)}%"></i></span>`;

export async function modelPage(page) {
  let h = null, thr = null;
  try { [h, thr] = await Promise.all([api.health(), api.thresholds()]); } catch { /* máy chủ chưa chạy: vẫn hiện số liệu */ }
  page.innerHTML = `
  <section class="mh">
    <div class="mh-text">
      <p class="mh-eyebrow">Mô hình nhận diện quả</p>
      <h2>YOLO11m · 7 lớp · 3 loại quả</h2>
      <p class="muted">Khoanh từng quả, phân loại <b>chín / chưa chín / hỏng</b> cho ca cao, hồng giòn và dâu tây. Huấn luyện 2 lần trên Google Colab, tổng cộng ~4.200 ảnh huấn luyện.</p>
      <p class="mh-live ${h?.ok ? 'on' : ''}">${h?.ok ? `● Đang chạy: <b>${esc(h.model)}</b> · ${h.classes} lớp${thr ? ` · ngưỡng ca cao ${thr.cacao} · hồng ${thr.hong} · dâu ${thr.dau}` : ''}` : '○ Máy chủ phân tích chưa chạy — số liệu bên dưới lấy từ lần đánh giá gần nhất'}</p>
    </div>
    <div class="mh-art" aria-hidden="true">${fruitArt.cacao('chin')}${fruitArt.hong('chin')}${fruitArt.dau('chin')}</div>
  </section>
  <section class="kpis">
    <div class="kpi"><span>mAP50 tập test</span><b>0,705</b><small>572 ảnh chưa từng thấy khi học</small></div>
    <div class="kpi"><span>mAP50 tập kiểm định</span><b>0,814</b><small>729 ảnh · dừng sớm ở epoch 57</small></div>
    <div class="kpi"><span>Đếm đúng – ảnh ngoài thực tế</span><b>61%</b><small>lần 1 chỉ 27%</small></div>
    <div class="kpi"><span>Ảnh vườn thật (7 ảnh ca cao)</span><b>0 quả</b><small>đếm nhầm · còn sót quả nhỏ, bị che</small></div>
  </section>
  <section class="dash-grid">
    <div class="panel span2"><div class="panel-head"><h3>Độ chính xác từng lớp (tập test)</h3>
      <div class="key"><span class="mk-p">Precision</span><span class="mk-r">Recall</span><span class="mk-m">mAP50</span></div></div>
      <table class="mb-tbl"><tbody>${PER_CLASS.map(([c, n, p, r, m]) => `<tr><th><span class="mb-dot c-${c}"></span>${n}</th>
        <td>${bar(p, 'p')}<em>${p.toFixed(2)}</em></td><td>${bar(r, 'r')}<em>${r.toFixed(2)}</em></td><td>${bar(m, 'm')}<em><b>${m.toFixed(2)}</b></em></td></tr>`).join('')}</tbody>
        <thead><tr><th></th><th>Precision – khoanh đúng</th><th>Recall – không bỏ sót</th><th>mAP50</th></tr></thead></table>
      <p class="muted small">Tốt nhất: ca cao chín/chưa chín (mAP50 ≈ 0,9). Yếu: ca cao hỏng và dâu chưa chín — ít ảnh huấn luyện, sẽ bổ sung ở lần sau.</p></div>
    <div class="panel"><div class="panel-head"><h3>Lần 1 → lần 2</h3><span class="muted small">độ chính xác đếm</span></div>
      <ul class="mb-cmp">${COMPARE.map(([n, a, b]) => `<li><span>${n}</span><div class="mb-pair"><span class="mb-bar old"><i style="width:${a}%"></i></span><em>${a.toLocaleString('vi-VN')}%</em>
        <span class="mb-bar new"><i style="width:${b}%"></i></span><em><b>${b.toLocaleString('vi-VN')}%</b></em></div></li>`).join('')}</ul>
      <p class="muted small"><span class="mk-old">Lần 1: YOLO11s, 9 lớp</span> · <span class="mk-new">Lần 2: YOLO11m, 7 lớp + ảnh iNaturalist</span>. Ca cao trái đỏ không còn bị nhận nhầm thành hồng.</p></div>
  </section>
  <section class="panel mb-flow"><h3>Quy trình</h3>
    <ol>${STEPS.map(([t, s], i) => `<li><span class="mb-n">${i + 1}</span><b>${t}</b><small>${s}</small></li>`).join('')}</ol></section>
  <section class="dash-grid">
    <div class="panel span2"><h3>Dữ liệu huấn luyện</h3>
      <table class="tbl"><thead><tr><th>Bộ dữ liệu</th><th>Loại quả</th><th>Quy mô</th><th>Đặc điểm</th><th>Giấy phép</th></tr></thead>
      <tbody>${DATA.map((r) => `<tr>${r.map((x) => `<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <div class="panel"><h3>Hạn chế và hướng phát triển</h3>
      <ul class="mb-list"><li>Quả nhỏ, bị lá che, ảnh độ phân giải thấp còn bị bỏ sót → dùng <b>video</b> để mỗi quả được nhìn từ nhiều góc.</li>
      <li>Thiếu ảnh vườn Việt Nam → trang <a href="#/label">Đánh dấu quả</a> tạo bộ đáp án chuẩn và dữ liệu học thêm.</li>
      <li>Huấn luyện lại theo ô cắt cùng cỡ lúc suy luận để bắt quả nhỏ.</li>
      <li>Model chấm độ chín riêng trên từng quả cắt ra (đã thử nghiệm).</li></ul></div>
  </section>`;
}
