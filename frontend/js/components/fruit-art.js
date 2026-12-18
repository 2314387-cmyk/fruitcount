const P = {
  hong: { chin: ['#F6A23A', '#E5671B', '#B8420F'], xanh: ['#BCD25A', '#89AE34', '#5E8424'] },
  cacao: { chin: ['#F6C443', '#E3911F', '#B3621A'], xanh: ['#A9CB4E', '#6E9E2C', '#456F1E'] },
  dau: { chin: ['#F2575B', '#D3243A', '#931728'], xanh: ['#EEF2C9', '#CBDA8E', '#9DB860'] },
  carot: { chin: ['#FFB24D', '#F0761C', '#B9480C'], xanh: ['#F8CF8E', '#E2A350', '#A9732E'] },
};
let uid = 0;
const grad = (id, [a, b, c], cx = '35%', cy = '30%') =>
  `<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="80%"><stop offset="0" stop-color="${a}"/><stop offset=".55" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></radialGradient>`;

export function persimmon(state = 'chin') {
  const id = `hg${uid++}`, c = P.hong[state];
  return `<svg viewBox="0 0 200 170" class="fruit-art" aria-hidden="true"><defs>${grad(id, c, '38%', '30%')}
    <radialGradient id="${id}l" cx="50%" cy="40%" r="70%"><stop offset="0" stop-color="#8A9A4A"/><stop offset="1" stop-color="#4C5A26"/></radialGradient></defs>
    <path d="M100 40c30 0 52 4 68 18 14 12 18 30 16 50-3 34-34 56-84 56S19 142 16 108c-2-20 2-38 16-50 16-14 38-18 68-18z" fill="url(#${id})"/>
    <path d="M60 46c-12 26-12 74 6 112M140 46c12 26 12 74-6 112" fill="none" stroke="${c[2]}" stroke-opacity=".3" stroke-width="4"/>
    <path d="M100 44v118" stroke="${c[2]}" stroke-opacity=".18" stroke-width="3"/>
    <ellipse cx="62" cy="86" rx="20" ry="11" fill="#fff" opacity=".3" transform="rotate(-25 62 86)"/>
    <ellipse cx="100" cy="50" rx="44" ry="11" fill="${c[2]}" opacity=".35"/>
    <g fill="url(#${id}l)" stroke="#3B4720" stroke-width="1.2">
      <path d="M100 48c-14-10-38-12-54-4 10 10 34 14 54 4z"/><path d="M100 48c14-10 38-12 54-4-10 10-34 14-54 4z"/>
      <path d="M100 48c-12 2-26 10-30 20 14 0 26-8 30-20z"/><path d="M100 48c12 2 26 10 30 20-14 0-26-8-30-20z"/>
    </g><circle cx="100" cy="47" r="7" fill="#5B4A2A"/><rect x="97" y="26" width="6" height="20" rx="3" fill="#4A3A22"/></svg>`;
}

export function cacao(state = 'chin') {
  const id = `cc${uid++}`, c = P.cacao[state];
  let ridges = '';
  for (let i = -4; i <= 4; i++) {
    const x = 100 + i * 15.5;
    ridges += `<path d="M${100 + i * 4} 30C${x} 80 ${x} 190 ${100 + i * 1.5} 286" fill="none" stroke="${c[2]}" stroke-opacity=".35" stroke-width="3"/>`;
    if (i < 4) ridges += `<path d="M${100 + i * 4 + 2} 40C${x + 7} 90 ${x + 7} 190 ${100 + i * 1.5 + 1} 276" fill="none" stroke="#fff" stroke-opacity="${i < 0 ? 0.16 : 0.07}" stroke-width="4"/>`;
  }
  let bumps = '';
  for (let k = 0; k < 40; k++) { const t = (k * 37) % 100 / 100, r = (k * 53) % 100 / 100; bumps += `<circle cx="${(44 + r * 112).toFixed(1)}" cy="${(70 + t * 180).toFixed(1)}" r="2.2" fill="${c[2]}" opacity=".18"/>`; }
  return `<svg viewBox="0 0 200 310" class="fruit-art" aria-hidden="true"><defs>${grad(id, c, '38%', '40%')}<clipPath id="${id}c"><path d="M100 26c46 0 74 54 74 124 0 70-30 118-58 138-8 6-12 14-16 18-4-4-8-12-16-18-28-20-58-68-58-138 0-70 28-124 74-124z"/></clipPath></defs>
    <path d="M100 26c46 0 74 54 74 124 0 70-30 118-58 138-8 6-12 14-16 18-4-4-8-12-16-18-28-20-58-68-58-138 0-70 28-124 74-124z" fill="url(#${id})"/>
    <g clip-path="url(#${id}c)">${ridges}${bumps}</g>
    <rect x="92" y="2" width="16" height="30" rx="5" fill="#6B4A2B"/><rect x="86" y="22" width="28" height="10" rx="5" fill="#553820"/></svg>`;
}

export function strawberry(state = 'chin') {
  const id = `dt${uid++}`, c = P.dau[state];
  let seeds = '';
  for (let r = 0; r < 7; r++) for (let k = 0; k < 7 - Math.max(0, r - 2); k++) {
    const y = 64 + r * 17, w = 120 - r * 13, x = 100 - w / 2 + (k + 0.5) * (w / (7 - Math.max(0, r - 2))) + (r % 2 ? 5 : -2);
    seeds += `<ellipse cx="${x.toFixed(1)}" cy="${y}" rx="2.6" ry="4" fill="${state === 'chin' ? '#F4D46A' : '#B9A64A'}" stroke="${c[2]}" stroke-opacity=".5" stroke-width="1.2"/>`;
  }
  return `<svg viewBox="0 0 200 200" class="fruit-art" aria-hidden="true"><defs>${grad(id, c, '40%', '30%')}</defs>
    <path d="M100 186C70 172 26 120 28 78c2-30 32-40 72-40s70 10 72 40c2 42-42 94-72 108z" fill="url(#${id})"/>
    ${seeds}
    <ellipse cx="66" cy="74" rx="14" ry="22" fill="#fff" opacity=".2" transform="rotate(-25 66 74)"/>
    <g fill="#3F7A2A"><path d="M100 46 64 30l14 22zM100 46l36-16-14 22zM100 46 80 18l26 20zM100 46l20-28-26 20z"/><path d="M100 46 54 50l34 4zM100 46l46 4-34 4z" fill="#356924"/></g>
    <path d="M100 40c0-14 4-24 12-30" stroke="#356924" stroke-width="5" stroke-linecap="round" fill="none"/></svg>`;
}
export function carrot(state = 'chin') {
  const id = `cr${uid++}`, c = P.carot[state];
  let rings = '';
  for (let k = 0; k < 7; k++) { const y = 74 + k * 16, w = 26 - k * 3.4; rings += `<path d="M${(100 - w).toFixed(1)} ${y}q${(w * 0.5).toFixed(1)} 4 ${(w * 0.9).toFixed(1)} 1" fill="none" stroke="${c[2]}" stroke-opacity=".45" stroke-width="2.4" stroke-linecap="round"/>`; }
  return `<svg viewBox="0 0 200 220" class="fruit-art" aria-hidden="true"><defs>${grad(id, c, '35%', '25%')}</defs>
    <g fill="#4E8F2E"><path d="M100 54C84 32 70 14 56 8c10 16 22 32 38 50z"/><path d="M100 54c4-22 10-40 22-50-2 18-8 36-16 54z" fill="#3F7A24"/><path d="M100 54c14-16 34-26 52-26-14 10-30 22-46 32z" fill="#5FA03A"/></g>
    <path d="M70 60c18-8 42-8 60 0 4 22-6 70-22 130-3 10-13 10-16 0C76 130 66 82 70 60z" fill="url(#${id})"/>
    ${rings}
    <ellipse cx="86" cy="84" rx="7" ry="20" fill="#fff" opacity=".22" transform="rotate(-8 86 84)"/></svg>`;
}
let photos = new Set();
// Ảnh quả thật trong frontend/img/fruits/<loại>_chin.jpg: loại nào có ảnh thì dùng ảnh, chưa có thì dùng hình vẽ
export const setPhotoMode = (v, crop = 'hong') => { v ? photos.add(crop) : photos.delete(crop); };
export const hasPhotos = (crop = 'hong') => photos.has(crop);
const real = (crop, svg) => (state = 'chin') => photos.has(crop)
  ? `<img class="fruit-art fruit-photo fp-${crop} fp-${state}" src="img/fruits/${crop}_${state === 'xanh' ? 'xanh' : 'chin'}.jpg" alt="" decoding="async">`
  : svg(state);
export const fruitArt = { hong: real('hong', persimmon), cacao: real('cacao', cacao), dau: real('dau', strawberry), carot: real('carot', carrot) };
