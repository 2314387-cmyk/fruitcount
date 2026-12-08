import { esc } from '../core/dom.js';
import { tokens, matches, hl } from './search.js';

const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>';
export function combo({ id, items, value = '', all = 'Tất cả', placeholder = 'Tìm…', label = '' }) {
  const cur = items.find((x) => x.value === value);
  return `<div class="combo" data-combo="${id}"><input type="hidden" id="${id}" value="${esc(value)}">
    <button type="button" class="combo-btn" aria-haspopup="listbox" aria-expanded="false"${label ? ` aria-label="${esc(label)}"` : ''}>
      <span class="combo-val">${esc(cur ? cur.label : all)}</span><svg class="combo-car" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>
    <div class="combo-pop" hidden><label class="combo-q">${ICON}<input type="text" placeholder="${esc(placeholder)}" autocomplete="off" spellcheck="false"></label><ul role="listbox"></ul></div></div>`;
}
export function initCombo(root, items, { all = 'Tất cả' } = {}) {
  const el = root.querySelector('.combo'), hid = el.querySelector('input[type=hidden]'), btn = el.querySelector('.combo-btn'), pop = el.querySelector('.combo-pop'), q = pop.querySelector('input'), ul = pop.querySelector('ul');
  const opts = [{ value: '', label: all }, ...items]; let act = 0, shown = opts;
  const draw = () => {
    const T = tokens(q.value);
    shown = T.length ? opts.filter((o) => o.value && matches(`${o.label} ${o.sub || ''}`, T)) : opts;
    act = Math.min(act, Math.max(0, shown.length - 1));
    ul.innerHTML = shown.map((o, i) => `<li role="option" data-i="${i}" class="${i === act ? 'on' : ''}${o.value === hid.value ? ' cur' : ''}" title="${esc(o.label)}"><b>${hl(o.label, T)}</b>${o.sub ? `<small>${hl(o.sub, T)}</small>` : ''}</li>`).join('') || '<li class="combo-none">Không tìm thấy</li>';
  };
  const openP = () => { pop.hidden = false; btn.setAttribute('aria-expanded', 'true'); el.classList.add('open'); q.value = ''; act = Math.max(0, opts.findIndex((o) => o.value === hid.value)); draw(); q.focus(); ul.querySelector('.on')?.scrollIntoView({ block: 'nearest' }); };
  const closeP = () => { pop.hidden = true; btn.setAttribute('aria-expanded', 'false'); el.classList.remove('open'); };
  const pick = (o) => { if (!o) return; hid.value = o.value; el.querySelector('.combo-val').textContent = o.label; btn.title = o.label; closeP(); btn.focus(); hid.dispatchEvent(new Event('change', { bubbles: true })); };
  btn.onclick = () => (pop.hidden ? openP() : closeP());
  q.oninput = () => { act = 0; draw(); };
  q.onkeydown = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); act = (act + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % Math.max(1, shown.length); draw(); ul.querySelector('.on')?.scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Enter') { e.preventDefault(); pick(shown[act]); }
    else if (e.key === 'Escape') { e.stopPropagation(); closeP(); btn.focus(); }
  };
  ul.onclick = (e) => { const li = e.target.closest('[data-i]'); if (li) pick(shown[+li.dataset.i]); };
  ul.onpointermove = (e) => { const li = e.target.closest('[data-i]'); if (li && +li.dataset.i !== act) { act = +li.dataset.i; ul.querySelectorAll('li').forEach((x, i) => x.classList.toggle('on', i === act)); } };
  document.addEventListener('pointerdown', (e) => { if (!el.isConnected) return; if (!el.contains(e.target)) closeP(); });
  return { set: (v) => pick(opts.find((o) => o.value === v)) };
}
