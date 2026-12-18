export const COLOR_VAR = { chin: '--ripe', chua_chin: '--unripe', hong: '--bad', chua_ro: '--unsure' };
export const color = (r) => getComputedStyle(document.documentElement).getPropertyValue(COLOR_VAR[r] || '--unsure').trim();
const SHAPES = {
  hong: '<circle cx="10" cy="11" r="7.5"/>',
  cacao: '<ellipse cx="10" cy="10" rx="5" ry="8.5" transform="rotate(25 10 10)"/>',
  dau: '<path d="M3 6.5C3 4 6 3 10 3s7 1 7 3.5C17 11 13 17 10 18 7 17 3 11 3 6.5z"/>',
  carot: '<path d="M13.6 3.2l3.2 3.2-10.4 10.8c-1.3 1.3-3.4-.6-2.2-2z"/>',
  khac: '<rect x="3.5" y="3.5" width="13" height="13" rx="3"/>',
};
export const glyph = (crop, rip, label = '', attrs = '') =>
  `<svg viewBox="0 0 20 20" ${attrs} role="img" aria-label="${label}" fill="var(${COLOR_VAR[rip] || '--unsure'})">${SHAPES[crop] || SHAPES.khac}</svg>`;
import { fruitArt } from './fruit-art.js';
export const cropIcon = (crop) => (fruitArt[crop] ? `<span class="crop-ic">${fruitArt[crop]('chin')}</span>` : glyph(crop, 'chin', '', 'class="crop-ic"'));
