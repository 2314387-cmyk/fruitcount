import { esc, toast, confirmDialog } from '../core/dom.js';
import { num, d, shortName } from '../core/format.js';
import * as db from '../services/db.js';
import { boxEditor } from '../components/boxeditor.js';
import { learnHtml, initLearn } from '../components/learn.js';

export async function review(page, q) {
  const S = await db.snapshot();
  const all = S.analyses.filter((a) => a.kind !== 'video' && a.thumb && a.thumbW);
  const st = { f: q.get('id') ? 'all' : 'todo', id: null };
  page.innerHTML = `${learnHtml('Cải thiện nhận diện từ các ảnh bạn sửa', true)}
  <div class="rvw">
    <aside class="rv-side panel">
      <div class="seg rv-f" role="group" aria-label="Lọc ảnh"><button data-f="todo">Chưa sửa <i></i></button><button data-f="done">Đã sửa <i></i></button><button data-f="all">Tất cả <i></i></button></div>
      <ul class="rv-list" id="rvList"></ul>
    </aside>
    <section class="rv-main panel" id="rvMain"></section>
  </div>`;
  const $ = (s) => page.querySelector(s);
  const L = initLearn($('#learnBox'));
  let ed = null;
  const list = () => all.filter((a) => st.f === 'all' || (st.f === 'done' ? a.edited : !a.edited));
  function renderList() {
    const n = { todo: all.filter((a) => !a.edited).length, done: all.filter((a) => a.edited).length, all: all.length };
    page.querySelectorAll('.rv-f button').forEach((b) => { b.setAttribute('aria-pressed', b.dataset.f === st.f); b.querySelector('i').textContent = n[b.dataset.f]; });
    const L2 = list();
    $('#rvList').innerHTML = L2.map((a) => `<li><button class="rv-it${a.id === st.id ? ' on' : ''}" data-id="${a.id}" title="${esc(a.fileName)}">
      <img src="${a.thumb}" alt="" loading="lazy"><span><b>${esc(shortName(a.fileName, 26))}</b><small>${num(a.total)} quả · ${d(a.takenAt || a.createdAt)}</small></span>${a.edited ? '<em>Đã sửa</em>' : ''}</button></li>`).join('')
      || `<li class="rv-none">${st.f === 'todo' ? 'Không còn ảnh nào chưa sửa.' : 'Không có ảnh.'}</li>`;
    $('#rvList .on')?.scrollIntoView({ block: 'nearest' });
  }
  const emptyMain = (msg, cta = '') => { ed?.destroy(); ed = null; st.id = null; renderList(); $('#rvMain').innerHTML = `<div class="empty-cta rv-empty"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4"/></svg><p>${msg}</p>${cta}</div>`; };
  async function open(id) {
    if (id === st.id) return;
    if (ed?.isDirty() && !(await confirmDialog('Bỏ thay đổi chưa lưu?', 'Các khung vừa sửa ở ảnh này sẽ mất.', 'Bỏ thay đổi'))) return;
    const a = all.find((x) => x.id === id);
    if (!a) return all.length ? emptyMain('Chọn một ảnh bên trái để sửa.') : emptyMain('Chưa có ảnh nào để sửa.', '<a class="btn primary" href="#/analyze">Phân tích ảnh</a>');
    ed?.destroy(); st.id = id; renderList();
    $('#rvMain').innerHTML = `<div class="rv-head"><div class="rv-title"><h3 title="${esc(a.fileName)}">${esc(shortName(a.fileName, 46))}</h3><small>${esc(S.plotById[a.plotId]?.name || 'Chưa gắn lô')} · ${d(a.takenAt || a.createdAt)}</small></div>
        <div class="rv-cnt"><div><span>AI đếm</span><b>${num(a.total)}</b></div><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-5-5 5 5-5 5"/></svg><div class="now"><span>Sau khi sửa</span><b id="rvNow">${num(a.total)}</b></div></div></div>
      <div id="rvEd"></div>
      <div class="rv-foot"><span class="rv-keys"><kbd>Kéo vòng quanh quả</kbd> vẽ viền <kbd>V</kbd>/<kbd>K</kbd> viền / khung <kbd>Bấm khung</kbd> chọn, kéo chấm trắng để chỉnh <kbd>Del</kbd> xoá <kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> mức <kbd>Ctrl Z</kbd> hoàn tác <kbd>Space</kbd>+kéo dời ảnh <kbd>Ctrl Enter</kbd> lưu</span>
        <span class="grow"></span><a class="btn ghost small" href="#/analysis/${a.id}">Mở chi tiết</a><button class="btn ghost" id="rvSkip">Bỏ qua</button><button class="btn primary" id="rvSave">Lưu &amp; ảnh tiếp</button></div>`;
    ed = boxEditor($('#rvEd'), a, { onChange: (sum, n) => { const el = $('#rvNow'); if (el) { el.textContent = num(n); el.parentElement.classList.toggle('diff', n !== a.total); } } });
    $('#rvSave').onclick = save; $('#rvSkip').onclick = () => next(true);
  }
  function next(skip) {
    const cur = all.findIndex((x) => x.id === st.id), L2 = list();
    const nx = L2.find((x) => all.indexOf(x) > cur && x.id !== st.id) || L2.find((x) => x.id !== st.id);
    if (skip && ed) ed.isDirty = () => false;
    if (nx) open(nx.id); else emptyMain(st.f === 'todo' ? 'Đã sửa hết ảnh. Bấm “Huấn luyện thêm” ở trên để AI học từ các ảnh này.' : 'Hết ảnh.');
  }
  async function save() {
    const b = $('#rvSave'); if (!ed || b.disabled) return; b.disabled = true; b.textContent = 'Đang lưu…';
    try {
      const { rec, learned } = await ed.save(); Object.assign(all.find((x) => x.id === st.id), rec);
      toast(learned ? `Đã lưu ${num(rec.total)} quả · AI đã nhận ${learned.count} ảnh để học.` : `Đã lưu ${num(rec.total)} quả.`, 'ok', 5000);
      L.refresh(); next();
    } catch (e) { toast('Không lưu được: ' + e.message, 'err'); b.disabled = false; b.textContent = 'Lưu & ảnh tiếp'; }
  }
  page.querySelector('.rv-f').onclick = (e) => { const b = e.target.closest('[data-f]'); if (!b) return; st.f = b.dataset.f; renderList(); };
  $('#rvList').onclick = (e) => { const b = e.target.closest('[data-id]'); if (b) open(b.dataset.id); };
  const onKey = (e) => { if (!page.contains($('#rvMain'))) return removeEventListener('keydown', onKey); if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); save(); } };
  addEventListener('keydown', onKey);
  renderList();
  open(q.get('id') || list()[0]?.id || all[0]?.id);
  return () => { removeEventListener('keydown', onKey); ed?.destroy(); };
}
