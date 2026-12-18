import { fruitArt } from '../components/fruit-art.js';
import { HARVEST_TARGET } from '../services/config.js';

const sec = (id, title, body) => `<section class="panel help-sec" id="${id}"><h3>${title}</h3>${body}</section>`;
export function help(page) {
  page.innerHTML = `<div class="help">
  <nav class="help-toc panel" aria-label="Mục lục"><h3>Hướng dẫn</h3><ol>
    <li><a href="#/help" data-to="quy-trinh">Quy trình sử dụng</a></li><li><a href="#/help" data-to="chup-anh">Chụp ảnh đúng cách</a></li>
    <li><a href="#/help" data-to="quay-video">Quay video để đếm</a></li><li><a href="#/help" data-to="do-chin">Nhận biết độ chín</a></li>
    <li><a href="#/help" data-to="san-luong">Cách tính sản lượng và dự báo</a></li><li><a href="#/help" data-to="hoi-dap">Câu hỏi thường gặp</a></li></ol></nav>
  <div class="help-body">
  ${sec('quy-trinh', 'Quy trình sử dụng', `<ol class="steps">
    <li><b>Tạo vườn và lô.</b> Mỗi lô trồng một loại cây. Nhập số cây của lô để FruitCount quy ra sản lượng cả lô.</li>
    <li><b>Đếm định kỳ.</b> Trong mùa chín, 3–7 ngày đếm một lần. Mỗi lần chụp vài cây mẫu rải đều trong lô, ghi số cây trong ảnh.</li>
    <li><b>Xem dự báo.</b> Từ lần đếm thứ hai, trang Vườn và Báo cáo hiện tốc độ chín và ngày lô đạt ${HARVEST_TARGET * 100}% quả chín.</li>
    <li><b>Ghi thu hoạch thực tế.</b> Vào Nhật ký, ghi số kg (và số quả nếu có). FruitCount so với ước tính và cho biết sai số.</li></ol>`)}
  ${sec('chup-anh', 'Chụp ảnh đúng cách', `<ul>
    <li>Chụp vào buổi sáng hoặc chiều mát, tránh nắng gắt chiếu thẳng gây loá và bóng đổ đậm.</li>
    <li>Đứng cách cây 1–2 m, khung hình chứa trọn tán hoặc chùm quả cần đếm. Với dâu tây, chụp từ trên xuống theo luống.</li>
    <li>Giữ máy chắc tay, lấy nét vào quả. Ảnh mờ làm model bỏ sót quả nhỏ.</li>
    <li>Bật định vị của camera để ảnh có GPS, kết quả sẽ hiện trên Bản đồ.</li>
    <li>Ảnh đông quả (40–150 quả): để độ phân giải cao nhất và bật “Chia ô cho ảnh đông quả”.</li></ul>`)}
  ${sec('quay-video', 'Quay video để đếm cả hàng cây', `<ul>
    <li>Đi chậm, đều (khoảng nửa bước mỗi giây) dọc hàng cây, máy ngang tầm quả, quay ngang.</li>
    <li>Chọn BoT-SORT khi cầm máy đi bộ: thuật toán bù rung máy để mỗi quả giữ một số ID.</li>
    <li>Mỗi quả chỉ được đếm một lần dù xuất hiện ở nhiều khung hình. Quả chỉ thoáng qua dưới số khung tối thiểu sẽ không được đếm, tránh đếm nhầm.</li>
    <li>Băng chuyền hoặc khay: dùng “Chỉ đếm khi qua vạch” để đếm quả đi ngang qua giữa khung hình.</li></ul>`)}
  ${sec('do-chin', 'Nhận biết độ chín', `<div class="ripe-guide">
    <figure><div class="rg-art">${fruitArt.hong('xanh')}${fruitArt.hong('chin')}</div><figcaption><b>Hồng giòn</b>: xanh, vàng xanh là chưa chín; vàng cam đến cam đỏ đều là chín, ăn giòn.</figcaption></figure>
    <figure><div class="rg-art">${fruitArt.cacao('xanh')}${fruitArt.cacao('chin')}</div><figcaption><b>Ca cao</b>: theo tuổi trái, 0–2, 2–4, 4–6 tháng là chưa chín; trên 6 tháng, vỏ chuyển vàng cam (hoặc đỏ cam với giống trái đỏ) là chín. Trái đen, teo là hỏng.</figcaption></figure>
    <figure><div class="rg-art">${fruitArt.dau('xanh')}${fruitArt.dau('chin')}</div><figcaption><b>Dâu tây</b>: trắng xanh là chưa chín; đỏ trên 3/4 quả là chín, thu hái được.</figcaption></figure>
    <figure><div class="rg-art">${fruitArt.carot('xanh')}${fruitArt.carot('chin')}</div><figcaption><b>Cà rốt</b>: đếm củ đã nhổ, đặt trên luống, rổ hoặc bàn. Thẳng, cam đều, không nứt là đạt chuẩn; cong, vai xanh là chưa đạt; nứt, thối mềm là hỏng.</figcaption></figure></div>`)}
  ${sec('san-luong', 'Cách tính sản lượng và dự báo', `<p><b>Sản lượng ước tính cả lô</b> = (tổng quả chín đếm được ÷ tổng số cây đã chụp) × số cây của lô × khối lượng trung bình một quả. Dùng các lần đếm trong 10 ngày gần nhất.</p>
    <p><b>Dự báo ngày thu hoạch</b>: FruitCount vẽ tỉ lệ quả chín của lô theo từng ngày đếm, kẻ đường thẳng phù hợp nhất (hồi quy tuyến tính) và kéo dài tới ngưỡng ${HARVEST_TARGET * 100}%. Càng nhiều lần đếm, dự báo càng tin cậy.</p>
    <p><b>Độ chính xác</b>: sai số = (ước tính − thực tế) ÷ thực tế. Nhật ký hiển thị sai số trung bình (MAPE) qua các lần thu hoạch.</p>`)}
  ${sec('hoi-dap', 'Câu hỏi thường gặp', `<details><summary>Vì sao trang Phân tích báo “Không kết nối được máy chủ”?</summary><p>Máy chủ phân tích (YOLO) chưa chạy. Trên máy tính, bấm đúp <code>chay_api.bat</code>; khi đã triển khai, kiểm tra địa chỉ API trong Cài đặt.</p></details>
    <details><summary>Quả bị lá che có được đếm không?</summary><p>Quả lộ trên khoảng 30% thường vẫn được nhận diện. Quả bị che hoàn toàn trong ảnh thì không; video quay nhiều góc giúp bắt được những quả này.</p></details>
    <details><summary>Dữ liệu của tôi lưu ở đâu?</summary><p>Khi đã kết nối Firebase: trên Firestore, chỉ tài khoản của bạn đọc được. Ở chế độ máy cục bộ: trong trình duyệt của máy này; hãy dùng “Tải bản sao lưu” trong Cài đặt.</p></details>
    <details><summary>Làm sao để ước tính sản lượng sát hơn?</summary><p>Cân thử 20–30 quả để có khối lượng TB đúng, nhập số cây cho từng lô, chụp nhiều cây mẫu rải đều, và ghi số quả khi thu hoạch để FruitCount tự hiệu chỉnh khối lượng TB.</p></details>`)}
  </div></div>`;
  page.querySelectorAll('[data-to]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); document.getElementById(a.dataset.to).scrollIntoView({ behavior: 'smooth', block: 'start' }); }));
}
