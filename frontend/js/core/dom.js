// Tiện ích DOM dùng chung: escape, tạo phần tử, thông báo, hộp thoại.
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let toastTimer;
export function toast(msg, kind = 'info', ms = 4200) {
  let t = $('#toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
  t.className = `toast ${kind}`; t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), ms);
}

// Hộp thoại dạng form. fields: [{name,label,type,value,options,required,placeholder,hint,step,min}]
export function formDialog({ title, fields, submit = 'Lưu', danger = false, intro = '' }) {
  return new Promise((resolve) => {
    const d = document.createElement('dialog'); d.className = 'dlg';
    d.innerHTML = `<form method="dialog" class="dlg-body" novalidate>
      <h2>${esc(title)}</h2>${intro ? `<p class="muted">${intro}</p>` : ''}
      ${fields.map(fieldHtml).join('')}
      <p class="form-error" hidden></p>
      <div class="dlg-actions"><button type="button" class="btn ghost" data-x>Huỷ</button>
      <button class="btn ${danger ? 'danger' : 'primary'}">${esc(submit)}</button></div></form>`;
    document.body.append(d); d.showModal();
    const f = d.querySelector('form');
    d.querySelector('[data-x]').onclick = () => d.close('cancel');
    f.addEventListener('submit', (e) => {
      const bad = fields.find((x) => x.required && !String(f.elements[x.name]?.value || '').trim());
      if (bad) { e.preventDefault(); const er = f.querySelector('.form-error'); er.textContent = `Hãy nhập ${bad.label.toLowerCase()}.`; er.hidden = false; f.elements[bad.name].focus(); return; }
      d.returnValue = 'ok';
    });
    d.addEventListener('close', () => {
      const out = d.returnValue === 'ok' ? Object.fromEntries(fields.map((x) => [x.name, x.type === 'checkbox' ? f.elements[x.name].checked : f.elements[x.name].value.trim()])) : null;
      d.remove(); resolve(out);
    });
  });
}
export function fieldHtml(x) {
  const id = `f_${x.name}_${Math.random().toString(36).slice(2, 7)}`;
  const req = x.required ? ' required' : '';
  let input;
  if (x.type === 'select') input = `<select id="${id}" name="${x.name}"${req}>${x.options.map((o) => `<option value="${esc(o.value)}"${String(o.value) === String(x.value ?? '') ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`;
  else if (x.type === 'textarea') input = `<textarea id="${id}" name="${x.name}" rows="${x.rows || 3}" placeholder="${esc(x.placeholder || '')}">${esc(x.value || '')}</textarea>`;
  else if (x.type === 'checkbox') return `<label class="check"><input type="checkbox" name="${x.name}"${x.value ? ' checked' : ''}> ${esc(x.label)}</label>`;
  else input = `<input id="${id}" name="${x.name}" type="${x.type || 'text'}" value="${esc(x.value ?? '')}" placeholder="${esc(x.placeholder || '')}"${x.step ? ` step="${x.step}"` : ''}${x.min != null ? ` min="${x.min}"` : ''}${x.autocomplete ? ` autocomplete="${x.autocomplete}"` : ''}${req}>`;
  return `<div class="field"><label for="${id}">${esc(x.label)}</label>${input}${x.hint ? `<small>${x.hint}</small>` : ''}</div>`;
}
export async function confirmDialog(title, text, submit = 'Xoá') {
  return !!(await formDialog({ title, intro: esc(text), fields: [], submit, danger: true }));
}
export function setBusy(btn, busy, text) {
  if (busy) { btn.dataset.label = btn.textContent; btn.disabled = true; if (text) btn.textContent = text; }
  else { btn.disabled = false; if (btn.dataset.label) btn.textContent = btn.dataset.label; }
}

// Khung chờ trong lúc tải dữ liệu
export const skeleton = (kind = 'dash') => kind === 'list'
  ? `<div class="skel-wrap" aria-busy="true" aria-label="Đang tải">${'<div class="skel row"></div>'.repeat(6)}</div>`
  : `<div class="skel-wrap" aria-busy="true" aria-label="Đang tải"><div class="skel-grid">${'<div class="skel card"></div>'.repeat(4)}</div><div class="skel-grid two"><div class="skel tall"></div><div class="skel tall"></div></div></div>`;
