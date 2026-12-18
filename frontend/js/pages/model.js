import { esc } from '../core/dom.js';
import { learnHtml, initLearn } from '../components/learn.js';
import * as api from '../services/api.js';
import { fruitArt } from '../components/fruit-art.js';

const PER_CLASS = [
  ['cacao', 'Ca cao chín', 0.924, 0.827, 0.883], ['cacao', 'Ca cao chưa chín', 0.879, 0.845, 0.933], ['cacao', 'Ca cao hỏng', 0.344, 0.268, 0.308],
  ['hong', 'Hồng chín', 0.560, 0.786, 0.713], ['hong', 'Hồng chưa chín', 0.591, 0.880, 0.775],
  ['dau', 'Dâu chín', 0.930, 0.662, 0.759], ['dau', 'Dâu chưa chín', 0.845, 0.437, 0.566],
  ['carot', 'Cà rốt đạt chuẩn', 0.590, 0.574, 0.604], ['carot', 'Cà rốt chưa đạt', 0.616, 0.793, 0.784], ['carot', 'Cà rốt hỏng', 0.851, 0.837, 0.919],
];
// Model phụ cà rốt (YOLO11s) – số đo trên tập test, xem docs/ket_qua_carot.md
const pct = (v) => `${(v * 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`;
const CAROT = { map50: 0.769, one: 0.981, many: 0.968, manyBefore: 0.411, grade: 0.784, before: 0.69, test: '155 ảnh 1 củ + 80 ảnh nhiều củ' };
const COMPARE = [['Ca cao', 74.0, 72.2], ['Hồng giòn', 37.5, 60.9], ['Dâu tây', 72.5, 72.0], ['Ảnh ngoài thực tế', 26.9, 61.0], ['Tất cả', 70.0, 71.0]];
const DATA = [
  ['RipSetCocoaCNCH12', 'Ca cao', '4.005 ảnh', 'Colombia, 5 giai đoạn chín', 'CC BY 4.0'],
  ['PERSIMMON (Roboflow)', 'Hồng', '97 ảnh', 'cây hồng đông quả', 'CC BY 4.0'],
  ['Strawberry – Luke (Phần Lan)', 'Dâu tây', '654 ảnh', 'chín / chưa chín', 'CC BY 4.0'],
  ['iNaturalist (tự gán nhãn)', 'Ca cao, hồng, dâu', '767 ảnh', 'AI khoanh + người duyệt', 'CC BY / CC0 / CC BY-NC'],
  ['Carrot_Defects v4 (Roboflow)', 'Cà rốt', '1.524 ảnh', 'mỗi ảnh 1 củ; đổi nhãn từng vết lỗi → khung nguyên củ', 'CC BY 4.0'],
];
const STEPS = [
  ['Thu thập', '5 bộ dữ liệu công khai, ~7.000 ảnh; ghi nguồn và giấy phép từng bộ.'],
  ['Gán nhãn', 'Grounding DINO khoanh quả → gợi ý độ chín theo màu → CLIP lọc lá/hoa → người duyệt ~1.400 ô.'],
  ['Huấn luyện', 'YOLO11m trên Colab GPU L4, ảnh 960 px, cân bằng lớp hiếm, chia tập theo nhóm chụp. Cà rốt: model phụ YOLO11s, GPU T4, ảnh 640 px.'],
  ['Đánh giá', 'mAP trên tập test; độ chính xác ĐẾM; chọn ngưỡng riêng từng loại quả.'],
  ['Ứng dụng', 'Ảnh: chia ô bắt quả nhỏ. Video: theo dõi ID, mỗi quả đếm một lần. Ước tính sản lượng.'],
];
const bar = (v, cls = '') => `<span class="mb-bar ${cls}"><i style="width:${Math.round(v * 100)}%"></i></span>`;

export async function modelPage(page) {
  let h = null, thr = null;
  try { [h, thr] = await Promise.all([api.health(), api.thresholds()]); } catch {}
  page.innerHTML = `
  <section class="mh">
    <div class="mh-text">
      <p class="mh-eyebrow">Mô hình nhận diện quả</p>
      <h2>YOLO11m + YOLO11s · 10 lớp · 4 loại</h2>
      <p class="muted">Khoanh từng quả, phân loại <b>chín / chưa chín / hỏng</b> cho ca cao, hồng giòn và dâu tây; cà rốt chia <b>đạt chuẩn / chưa đạt / hỏng</b> bằng một model phụ chạy song song. Huấn luyện trên Google Colab, tổng cộng ~5.300 ảnh huấn luyện.</p>
      <p class="mh-live ${h?.ok ? 'on' : ''}">${h?.ok ? `● Đang chạy: <b>${esc(h.models || h.model)}</b> · ${h.classes} lớp${thr ? ` · ngưỡng ca cao ${thr.cacao} · hồng ${thr.hong} · dâu ${thr.dau}${thr.carot != null ? ` · cà rốt ${thr.carot}` : ''}` : ''}` : ''}</p>
    </div>
    <div class="mh-art four" aria-hidden="true">${fruitArt.cacao('chin')}${fruitArt.hong('chin')}${fruitArt.dau('chin')}${fruitArt.carot('chin')}</div>
  </section>
  <section class="kpis">
    <div class="kpi"><span>mAP50 tập test</span><b>0,705</b><small>572 ảnh chưa từng thấy khi học</small></div>
    <div class="kpi"><span>mAP50 tập kiểm định</span><b>0,814</b><small>729 ảnh · dừng sớm ở epoch 57</small></div>
    <div class="kpi"><span>Đếm đúng – ảnh ngoài thực tế</span><b>61%</b><small>lần 1 chỉ 27%</small></div>
    <div class="kpi"><span>Ảnh vườn thật (7 ảnh ca cao)</span><b>0 quả</b><small>đếm nhầm</small></div>
  </section>
  ${learnHtml()}
  <section class="dash-grid">
    <div class="panel span2"><div class="panel-head"><h3>Độ chính xác từng lớp (tập test)</h3>
      <div class="key"><span class="mk-p">Precision</span><span class="mk-r">Recall</span><span class="mk-m">mAP50</span></div></div>
      <table class="mb-tbl"><tbody>${PER_CLASS.map(([c, n, p, r, m]) => `<tr><th><span class="mb-dot c-${c}"></span>${n}</th>
        <td>${bar(p, 'p')}<em>${p.toFixed(2)}</em></td><td>${bar(r, 'r')}<em>${r.toFixed(2)}</em></td><td>${bar(m, 'm')}<em><b>${m.toFixed(2)}</b></em></td></tr>`).join('')}</tbody>
        <thead><tr><th></th><th>Precision – khoanh đúng</th><th>Recall – không bỏ sót</th><th>mAP50</th></tr></thead></table></div>
    <div class="panel"><div class="panel-head"><h3>Lần 1 → lần 2</h3><span class="muted small">độ chính xác đếm</span></div>
      <ul class="mb-cmp">${COMPARE.map(([n, a, b]) => `<li><span>${n}</span><div class="mb-pair"><span class="mb-bar old"><i style="width:${a}%"></i></span><em>${a.toLocaleString('vi-VN')}%</em>
        <span class="mb-bar new"><i style="width:${b}%"></i></span><em><b>${b.toLocaleString('vi-VN')}%</b></em></div></li>`).join('')}</ul>
      <p class="muted small"><span class="mk-old">Lần 1: YOLO11s, 9 lớp</span> · <span class="mk-new">Lần 2: YOLO11m, 7 lớp + ảnh iNaturalist</span></p></div>
  </section>
  <section class="panel mb-carot"><div class="panel-head"><h3><span class="mb-dot c-carot"></span>Model phụ cà rốt · YOLO11s · 3 lớp</h3><span class="muted small">tập test ${CAROT.test} ảnh</span></div>
    <div class="kpis">
      <div class="kpi"><span>mAP50 tập test</span><b>${CAROT.map50.toLocaleString('vi-VN')}</b><small>có cả ảnh nhiều củ</small></div>
      <div class="kpi"><span>Đếm đúng – ảnh 1 củ</span><b>${pct(CAROT.one)}</b><small>trước khi đổi nhãn: ${pct(CAROT.before)}</small></div>
      <div class="kpi"><span>Đếm đúng – ảnh nhiều củ</span><b>${pct(CAROT.many)}</b><small>80 ảnh ghép, 341 củ (bản trước: ${pct(CAROT.manyBefore)})</small></div>
      <div class="kpi"><span>Xếp đúng mức</span><b>${pct(CAROT.grade)}</b><small>đạt chuẩn / chưa đạt / hỏng, ảnh 1 củ</small></div>
    </div>
    <p class="muted small">Bộ gốc khoanh từng vết thối, vết nứt (một củ có thể có 5 khung), nên đã đổi thành một khung bao nguyên củ, mức lấy theo lỗi nặng nhất; thêm 1.900 ảnh ghép nhiều củ (xếp bó, nằm chéo, có lá, nhiều nền) và ảnh hồng không có cà rốt. Chế độ tự động chạy cả hai model rồi tự nhận ra ảnh cà rốt hay ảnh quả khác (hai model hay khoanh nhầm sang nhau); biết trước loại quả thì chọn hẳn loại đó để chính xác nhất.</p></section>
  <section class="panel mb-flow"><h3>Quy trình</h3>
    <ol>${STEPS.map(([t, s], i) => `<li><span class="mb-n">${i + 1}</span><b>${t}</b><small>${s}</small></li>`).join('')}</ol></section>
  <section class="dash-grid">
    <div class="panel" style="grid-column:1/-1"><h3>Dữ liệu huấn luyện</h3>
      <table class="tbl"><thead><tr><th>Bộ dữ liệu</th><th>Loại quả</th><th>Quy mô</th><th>Đặc điểm</th><th>Giấy phép</th></tr></thead>
      <tbody>${DATA.map((r) => `<tr>${r.map((x) => `<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
  </section>`;
  initLearn(page.querySelector('#learnBox'));
}
