import { $, esc, toast, confirmDialog } from '../core/dom.js';
import { dt, shortName } from '../core/format.js';
import * as db from '../services/db.js';
import { CROPS } from '../services/config.js';

const ICO = {
  farm: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 20h18M5 20V10l7-5 7 5v10M10 20v-5h4v5"/></svg>',
  plot: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h7v6H4zM13 5h7v6h-7zM4 13h7v6H4zM13 13h7v6h-7z"/></svg>',
};
export async function trashPage(page) {
  await db.purgeTrash().catch(() => {});
  const [F, P, all] = await Promise.all([db.farms.trashed(), db.plots.trashed(), db.farms.list()]);
  const farmOf = Object.fromEntries(all.map((f) => [f.id, f]));
  const left = (x) => Math.max(0, db.TRASH_DAYS - Math.floor((Date.now() - new Date(x.deletedAt).getTime()) / 864e5));
  const tf = new Set(F.map((f) => f.id)), loose = P.filter((p) => !(p.trashedWith && tf.has(p.trashedWith)));
  const life = (x) => { const n = left(x); return `<div class="tr-life ${n <= 5 ? 'soon' : ''}"><i style="width:${(n / db.TRASH_DAYS) * 100}%"></i></div><small>${n ? `Còn ${n} ngày` : 'Xoá hôm nay'}</small>`; };
  const row = (kind, x, sub) => `<li class="tr-row" data-kind="${kind}" data-id="${x.id}">
    <span class="tr-ic k-${kind}">${ICO[kind]}</span>
    <span class="tr-tx"><b title="${esc(x.name)}">${esc(shortName(x.name, 44))}</b><small>${sub}</small></span>
    <span class="tr-when"><small>Xoá lúc ${dt(x.deletedAt)}</small>${life(x)}</span>
    <span class="tr-act"><button class="btn ghost small" data-act="restore">Khôi phục</button><button class="btn danger small" data-act="purge">Xoá vĩnh viễn</button></span></li>`;
  const n = F.length + loose.length;
  page.innerHTML = `<div class="trash">
  <div class="page-actions"><p class="muted">${n ? `${n} mục · tự xoá sau ${db.TRASH_DAYS} ngày` : ''}</p>${n ? '<button class="btn danger" id="emptyAll">Dọn sạch thùng rác</button>' : ''}</div>
  ${n ? `${F.length ? `<h3 class="sec-title">Vườn</h3><ul class="tr-list">${F.map((f) => row('farm', f, [f.address, `${P.filter((p) => p.trashedWith === f.id).length} lô đi kèm`].filter(Boolean).map(esc).join(' · '))).join('')}</ul>` : ''}
    ${loose.length ? `<h3 class="sec-title">Lô</h3><ul class="tr-list">${loose.map((p) => row('plot', p, [CROPS[p.crop], farmOf[p.farmId]?.name ? `Vườn ${farmOf[p.farmId].name}${farmOf[p.farmId].deletedAt ? ' (trong thùng rác)' : ''}` : ''].filter(Boolean).map(esc).join(' · '))).join('')}</ul>` : ''}`
  : `<div class="empty-cta trash-empty"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg><p>Thùng rác trống.</p></div>`}</div>`;
  const reload = () => trashPage(page);
  page.querySelector('.trash').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const li = b.closest('.tr-row'), kind = li.dataset.kind, id = li.dataset.id;
    const x = (kind === 'farm' ? F : P).find((y) => y.id === id); if (!x) return;
    if (b.dataset.act === 'restore') {
      if (kind === 'farm') { await db.farms.restore(id); for (const p of P.filter((p) => p.trashedWith === id)) await db.plots.restore(p.id); toast(`Đã khôi phục vườn ${x.name}.`, 'ok'); }
      else { await db.plots.restore(id); const f = farmOf[x.farmId]; if (f?.deletedAt) { await db.farms.restore(f.id); toast(`Đã khôi phục lô ${x.name} cùng vườn ${f.name}.`, 'ok'); } else toast(`Đã khôi phục lô ${x.name}.`, 'ok'); }
      return reload();
    }
    if (!(await confirmDialog(`Xoá vĩnh viễn ${kind === 'farm' ? 'vườn' : 'lô'} ${x.name}?`, 'Không khôi phục được nữa.', 'Xoá vĩnh viễn'))) return;
    if (kind === 'farm') { for (const p of P.filter((p) => p.trashedWith === id || p.farmId === id)) await db.plots.remove(p.id); await db.farms.remove(id); } else await db.plots.remove(id);
    toast('Đã xoá vĩnh viễn.', 'ok'); reload();
  });
  $('#emptyAll')?.addEventListener('click', async () => {
    if (!(await confirmDialog('Dọn sạch thùng rác?', `${n} mục sẽ bị xoá vĩnh viễn.`, 'Xoá tất cả'))) return;
    for (const p of P) await db.plots.remove(p.id); for (const f of F) await db.farms.remove(f.id);
    toast('Đã dọn sạch thùng rác.', 'ok'); reload();
  });
}
