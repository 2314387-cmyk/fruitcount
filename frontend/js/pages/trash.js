import { esc, toast, confirmDialog } from '../core/dom.js';
import { dt, d, num, shortName } from '../core/format.js';
import * as db from '../services/db.js';
import { media } from '../services/media.js';
import { CROPS } from '../services/config.js';
import { LOG_TYPES } from './journal.js';

const ICO = {
  farm: '<path d="M3 20h18M5 20V10l7-5 7 5v10M10 20v-5h4v5"/>',
  plot: '<path d="M4 5h7v6H4zM13 5h7v6h-7zM4 13h7v6H4zM13 13h7v6h-7z"/>',
  log: '<path d="M6 3h11a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6zM9 8h6M9 12h6M9 16h3"/>',
};
const COL = { farm: db.farms, plot: db.plots, analysis: db.analyses, log: db.logs };
const TITLE = { farm: 'Vườn', plot: 'Lô', analysis: 'Lần phân tích', log: 'Nhật ký' };

export async function trashPage(page) {
  await db.purgeTrash().catch(() => {});
  const [F, P, A, L, allF, allP] = await Promise.all([db.farms.trashed(), db.plots.trashed(), db.analyses.trashed(), db.logs.trashed(), db.farms.list(), db.plots.list()]);
  const farmOf = Object.fromEntries(allF.map((f) => [f.id, f])), plotOf = Object.fromEntries(allP.map((p) => [p.id, p]));
  const tf = new Set(F.map((f) => f.id)), looseP = P.filter((p) => !(p.trashedWith && tf.has(p.trashedWith)));
  const left = (x) => Math.max(0, db.TRASH_DAYS - Math.floor((Date.now() - new Date(x.deletedAt).getTime()) / 864e5));
  const life = (x) => { const n = left(x); return `<div class="tr-life ${n <= 5 ? 'soon' : ''}"><i style="width:${(n / db.TRASH_DAYS) * 100}%"></i></div><small>${n ? `Còn ${n} ngày` : 'Xoá hôm nay'}</small>`; };
  const plotName = (id) => { const p = plotOf[id]; return p ? `${farmOf[p.farmId]?.name ? farmOf[p.farmId].name + ' › ' : ''}${p.name}` : ''; };
  const row = (kind, x, name, sub, thumb) => `<li class="tr-row" data-kind="${kind}" data-id="${x.id}">
    <span class="tr-ic k-${kind}">${thumb ? `<img src="${thumb}" alt="" loading="lazy">` : `<svg viewBox="0 0 24 24" aria-hidden="true">${ICO[kind]}</svg>`}</span>
    <span class="tr-tx"><b title="${esc(name)}">${esc(shortName(name, 48))}</b><small>${esc(sub)}</small></span>
    <span class="tr-when"><small>Xoá lúc ${dt(x.deletedAt)}</small>${life(x)}</span>
    <span class="tr-act"><button class="btn ghost small" data-act="restore">Khôi phục</button><button class="btn danger small" data-act="purge">Xoá vĩnh viễn</button></span></li>`;
  const groups = [
    ['farm', F.map((f) => row('farm', f, f.name, [f.address, `${P.filter((p) => p.trashedWith === f.id).length} lô đi kèm`].filter(Boolean).join(' · ')))],
    ['plot', looseP.map((p) => row('plot', p, p.name, [CROPS[p.crop], farmOf[p.farmId] ? `Vườn ${farmOf[p.farmId].name}${farmOf[p.farmId].deletedAt ? ' (trong thùng rác)' : ''}` : ''].filter(Boolean).join(' · ')))],
    ['analysis', A.map((a) => row('analysis', a, a.fileName || 'Lần phân tích', [`${num(a.total)} quả`, a.kind === 'video' ? 'video' : 'ảnh', plotName(a.plotId) || 'Chưa gắn lô', d(a.takenAt || a.createdAt)].join(' · '), a.thumb))],
    ['log', L.map((l) => row('log', l, `${LOG_TYPES[l.type]?.label || 'Nhật ký'}${l.note ? ` – ${l.note}` : ''}`, [plotName(l.plotId) || 'Cả vườn', d(l.date)].join(' · ')))],
  ].filter(([, r]) => r.length);
  const n = groups.reduce((t, [, r]) => t + r.length, 0);
  page.innerHTML = `<div class="trash">
    <div class="page-actions"><p class="muted">${n ? `${n} mục · tự xoá sau ${db.TRASH_DAYS} ngày` : ''}</p>${n ? '<button class="btn danger" id="emptyAll">Dọn sạch thùng rác</button>' : ''}</div>
    ${n ? groups.map(([k, r]) => `<h3 class="sec-title">${TITLE[k]} <span class="muted">(${r.length})</span></h3><ul class="tr-list">${r.join('')}</ul>`).join('')
      : '<div class="empty-cta trash-empty"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg><p>Thùng rác trống.</p></div>'}</div>`;
  const reload = () => trashPage(page);
  const all = { farm: F, plot: P, analysis: A, log: L };
  const purge = async (kind, id) => {
    if (kind === 'farm') for (const p of P.filter((p) => p.trashedWith === id || p.farmId === id)) await db.plots.remove(p.id);
    await COL[kind].remove(id); if (kind === 'analysis') await media.del(id);
  };
  page.querySelector('.trash').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const li = b.closest('.tr-row'), kind = li.dataset.kind, id = li.dataset.id, x = all[kind].find((y) => y.id === id); if (!x) return;
    const label = kind === 'analysis' ? shortName(x.fileName, 40) : kind === 'log' ? 'mục nhật ký' : x.name;
    if (b.dataset.act === 'restore') {
      await COL[kind].restore(id);
      if (kind === 'farm') for (const p of P.filter((p) => p.trashedWith === id)) await db.plots.restore(p.id);
      const f = kind === 'plot' && farmOf[x.farmId];
      if (f?.deletedAt) { await db.farms.restore(f.id); toast(`Đã khôi phục lô ${x.name} cùng vườn ${f.name}.`, 'ok'); }
      else toast(`Đã khôi phục ${TITLE[kind].toLowerCase()} ${label}.`, 'ok');
      return reload();
    }
    if (!(await confirmDialog(`Xoá vĩnh viễn ${TITLE[kind].toLowerCase()} ${label}?`, 'Không khôi phục được nữa.', 'Xoá vĩnh viễn'))) return;
    await purge(kind, id); toast('Đã xoá vĩnh viễn.', 'ok'); reload();
  });
  page.querySelector('#emptyAll')?.addEventListener('click', async () => {
    if (!(await confirmDialog('Dọn sạch thùng rác?', `${n} mục sẽ bị xoá vĩnh viễn.`, 'Xoá tất cả'))) return;
    for (const a of A) await purge('analysis', a.id); for (const l of L) await purge('log', l.id);
    for (const p of P) await db.plots.remove(p.id); for (const f of F) await db.farms.remove(f.id);
    toast('Đã dọn sạch thùng rác.', 'ok'); reload();
  });
}
