// Chuyển động toàn app: thanh tải khi chuyển trang, khối hiện lần lượt, số đếm chạy, gợn sóng khi bấm nút.
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let bar, enterT;

export function routeStart() {
  if (!bar) { bar = document.createElement('div'); bar.id = 'routeBar'; document.body.append(bar); }
  bar.className = ''; void bar.offsetWidth; bar.className = 'run';
}
export function routeDone() { if (bar) bar.className = 'done'; }

// Gọi sau khi một trang đã vẽ xong
export function enterPage(el) {
  routeDone();
  if (!el || reduce()) return;
  const groups = [el, ...el.querySelectorAll('.kpis, .crop-cards, .dash-grid, .setup-steps, .mb-flow ol, .plots, .cards, .chips, .mb-tbl tbody')];
  for (const g of groups) [...g.children].forEach((c, i) => c.style.setProperty('--i', i));
  el.classList.remove('enter'); void el.offsetWidth; el.classList.add('enter');
  clearTimeout(enterT); enterT = setTimeout(() => el.classList.remove('enter'), 1800);
  countUp(el.querySelectorAll('.kpi b, .cc-num b, .mh h2 + p b, .lb-stat b'));
  reveal(el);
}

// Phần nằm dưới màn hình lúc mở trang: ẩn đi, hiện dần khi cuộn tới (cả khi nhảy cóc qua)
let pending = [], rq = 0;
function reveal(el) {
  pending = [];
  const H = innerHeight;
  for (const c of el.querySelectorAll(':scope > *, .dash-grid > *, .kpis > *, .plots > *, .plot-grid > *, .farm2, .panel, .mb-flow li, .tbl tbody tr')) {
    if (c.parentElement?.closest('.rv')) continue;
    if (c.getBoundingClientRect().top > H - 24) { c.classList.add('rv'); pending.push(c); }
  }
}
function checkReveal() {
  rq = 0; const H = innerHeight; let k = 0;
  pending = pending.filter((t) => {
    if (!t.isConnected) return false;
    const r = t.getBoundingClientRect(); if (r.top > H * 0.94 && r.bottom > H + 1) return true;
    t.style.setProperty('--d', `${Math.min(k++, 6) * 70}ms`); t.classList.add('rv-in');
    t.addEventListener('transitionend', () => { t.classList.remove('rv', 'rv-in'); t.style.removeProperty('--d'); }, { once: true });
    return false;
  });
}
const queueReveal = () => { if (!rq && pending.length) rq = requestAnimationFrame(checkReveal); };
addEventListener('scroll', queueReveal, { passive: true, capture: true });
addEventListener('resize', queueReveal, { passive: true });

// Ánh sáng theo con trỏ trên thẻ + thẻ loại quả nghiêng 3D
export function initFx() {
  if (reduce()) return;
  const SEL = '.kpi, .panel, .crop-card, .plot-card, .farm2, .mh';
  let raf = 0, ev, tilt;
  addEventListener('pointermove', (e) => { ev = e; if (!raf) raf = requestAnimationFrame(tick); }, { passive: true });
  function tick() {
    raf = 0; const e = ev; if (!e || e.pointerType === 'touch' || !e.target.closest) return;
    for (let c = e.target.closest(SEL); c; c = c.parentElement?.closest(SEL)) {
      const r = c.getBoundingClientRect(); c.style.setProperty('--mx', `${e.clientX - r.left}px`); c.style.setProperty('--my', `${e.clientY - r.top}px`);
    }
    const t = e.target.closest('.crop-card');
    if (tilt && tilt !== t) { tilt.style.removeProperty('--rx'); tilt.style.removeProperty('--ry'); }
    if (t) {
      const r = t.getBoundingClientRect(), px = (e.clientX - r.left) / r.width - 0.5, py = (e.clientY - r.top) / r.height - 0.5;
      t.style.setProperty('--ry', `${(px * 12).toFixed(2)}deg`); t.style.setProperty('--rx', `${(-py * 12).toFixed(2)}deg`);
    }
    tilt = t;
  }
}

// Viên nền trượt theo mục đang chọn ở thanh bên
export function navPill() {
  const nav = document.querySelector('.side .nav'); if (!nav) return;
  let p = nav.querySelector('.nav-pill');
  const first = !p;
  if (first) { p = document.createElement('span'); p.className = 'nav-pill'; p.setAttribute('aria-hidden', 'true'); nav.prepend(p); }
  const a = nav.querySelector('a.active');
  if (!a) { p.classList.remove('on'); return; }
  const wasOff = !p.classList.contains('on');
  p.classList.toggle('still', first || wasOff);
  p.style.height = `${a.offsetHeight}px`; p.style.transform = `translateY(${a.offsetTop}px)`;
  requestAnimationFrame(() => { p.classList.add('on'); requestAnimationFrame(() => p.classList.remove('still')); });
}

// Tiêu đề trang trên thanh trên cùng đổi mượt
export function titleIn(el) { if (!el || reduce()) return; el.classList.remove('ti'); void el.offsetWidth; el.classList.add('ti'); }

// Số chạy từ 0 tới giá trị (giữ định dạng Việt Nam: 1.234 và 0,705; giữ phần chữ phía sau như %, kg)
export function countUp(nodes, ms = 900) {
  if (reduce()) return;
  for (const n of nodes) {
    if (n.children.length) continue;
    const m = n.textContent.trim().match(/^(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d+))?(.*)$/s);
    if (!m) continue;
    const dec = m[2] ? m[2].length : 0, target = parseFloat(m[1].replace(/\./g, '') + (dec ? '.' + m[2] : '')), tail = m[3];
    if (!isFinite(target) || target === 0) continue;
    const fmt = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    const t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3);
      n.textContent = fmt.format(target * e) + tail;
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
}

// Gợn sóng tại chỗ bấm
export function initRipple() {
  if (reduce()) return;
  addEventListener('pointerdown', (e) => {
    const b = e.target.closest('.btn, .seg button');
    if (!b || b.disabled) return;
    const r = b.getBoundingClientRect(), d = Math.max(r.width, r.height) * 2.2;
    const s = document.createElement('span'); s.className = 'ripple';
    s.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`;
    if (getComputedStyle(b).position === 'static') b.style.position = 'relative';
    b.append(s); setTimeout(() => s.remove(), 650);
  }, { passive: true });
}
