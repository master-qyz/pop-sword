// 图标：64×64 粗描边 SVG，全部手绘路径。icon(名字) 返回 SVG 字符串。
const K = '#1d1238';
const p = (d, f = 'none', x = '') => `<path d="${d}" fill="${f}" ${x}/>`;
const n = (d, f) => `<path d="${d}" fill="${f}" stroke="none"/>`;                       // 无描边的内部色块
const c = (x, y, r, f, x2 = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}" ${x2}/>`;
const l = (d, col, w = 5) => `<path d="${d}" fill="none" stroke-width="${w + 6}"/><path d="${d}" fill="none" stroke="${col}" stroke-width="${w}"/>`; // 带描边的线
const hi = (d, w = 3.5) => `<path d="${d}" fill="none" stroke="#fff" stroke-width="${w}" opacity=".8"/>`;                                           // 高光
const starD = (x, y, R, r, k = 5, a0 = -Math.PI / 2) => { let d = ''; for (let i = 0; i < k * 2; i++) { const a = a0 + i * Math.PI / k, q = i % 2 ? r : R; d += `${i ? 'L' : 'M'}${(x + Math.cos(a) * q).toFixed(1)} ${(y + Math.sin(a) * q).toFixed(1)}`; } return d + 'Z'; };

/** 单色轮廓 */
const PATHS = {
  heart: 'M32 57C10 41 5 29 7 20C10 7 26 6 32 18C38 6 54 7 57 20C59 29 54 41 32 57Z',
  star: starD(32, 34, 28, 13.5),
  skull: 'M32 6C48 6 58 16 58 30C58 38 54 43 49 46V57H15V46C10 43 6 38 6 30C6 16 16 6 32 6Z',
  crown: 'M5 17L18 32L32 9L46 32L59 17L54 53H10Z',
};

// 斜握的剑：面色、暗面、护手色可换
const sword = (f = '#eaf5ff', dk = '#9dbce4', g = '#ffc21f') =>
  l('M18 46L9 55', '#a8562e', 5) + p('M19 37L46 10L57 7L54 18L27 45Z', f) + n('M23.5 41L55 9L53 17.6L27 43.5Z', dk) + p('M19 37L46 10L57 7L54 18L27 45Z') + l('M14 32L32 50', g, 5) + c(8, 56, 4.5, '#ff3b4e');

const I = {
  // —— 剑、礼、大家伙的本事 ——
  sword: () => sword(),
  grow: () => p('M9 55V21L18 6L27 21V55Z', '#eaf5ff') + n('M18 9L25 21.5V53H18Z', '#9dbce4') + p('M9 55V21L18 6L27 21V55Z') + l('M5 55H31', '#ffc21f', 5) + p('M42 58V38H34L48 13L62 38H54V58Z', '#4be07f') + n('M48 18L58 35.5H51.5V55.5H48Z', '#8dffb0'),
  heart: () => p(PATHS.heart, '#ff3b5e') + hi('M17 17C13 20 13 25 14.5 29', 5),
  dash: () => p('M5 13H20L35 32L20 51H5L19 32Z', '#7ff0ff') + p('M29 13H44L60 32L44 51H29L44 32Z', '#fff'),
  double: () => `<g transform="translate(64 0) scale(-1 1)">${sword('#ffd9f0', '#ff7ab8')}</g>` + sword(),
  spin: () => l('M52 20A24 24 0 1 0 56 36', '#ffc21f', 7) + p('M61 7L58 28L39 19Z', '#ffc21f') + p(starD(32, 33, 11, 4.5, 4), '#fff'),
  orbit: () => `<ellipse cx="32" cy="32" rx="28" ry="12" transform="rotate(-28 32 32)" fill="none" stroke-width="10"/><ellipse cx="32" cy="32" rx="28" ry="12" transform="rotate(-28 32 32)" fill="none" stroke="#7ff0ff" stroke-width="4"/>` + c(32, 32, 11, '#ffd21f') + p('M50 5L61 14L52 26L44 15Z', '#eaf5ff') + p('M14 59L3 50L12 38L20 49Z', '#eaf5ff'),
  shield: () => p('M32 4L56 11V30C56 45 46 55 32 61C18 55 8 45 8 30V11Z', '#2f7bff') + n('M32 7L53.5 13V30C53.5 43 45 52.5 32 58.5Z', '#6fb0ff') + p(starD(32, 31, 13, 5.5, 4), '#fff'),
  phoenix: () => p('M32 6C41 11 42 18 38 25C47 22 56 13 60 5C64 24 55 39 43 43L50 60L37 53L32 61L27 53L14 60L21 43C9 39 0 24 4 5C8 13 17 22 26 25C22 18 23 11 32 6Z', '#ff6a2b') + n('M32 24C38 32 38 42 32 50C26 42 26 32 32 24Z', '#ffe14a') + c(32, 15, 2.6, K, 'stroke="none"'),
  coin: () => c(32, 32, 26, '#ffc21f') + c(32, 32, 17, '#ffe27a', 'stroke="#e08a00" stroke-width="3.5"') + p('M27 22H37V42H27Z', '#e08a00', 'stroke="none"') + hi('M12 28C13 21 18 15 24 13', 4),
  // —— 九种怪 —— 24 像素下只剩剪影，所以轮廓各走各的路：圆丘、匕首、圆球、水滴、尖峰、折线、六角、三叉火、月牙
  k_slime: () => p('M5 53C3 24 20 9 32 6C44 9 61 24 59 53C50 61 14 61 5 53Z', '#c4e8ff') + n('M8 48C20 55 44 55 56 48C57 51 56.5 52 56 52C48 58 16 58 8 52Z', '#7dbdf5') + c(22, 35, 5.5, K, 'stroke="none"') + c(42, 35, 5.5, K, 'stroke="none"') + hi('M16 24C19 18 23 15 27 13'),
  k_edge: () => l('M32 48V58', '#a8562e', 7) + p('M19 42V20L32 3L45 20V42Z', '#fbfff2') + n('M32 7L42.5 21V40H32Z', '#a9d68e') + p('M19 42V20L32 3L45 20V42Z') + l('M12 44H52', '#ffc21f', 6),
  k_boom: () => l('M42 20C44 9 51 13 55 8', '#ffb87a', 4) + c(27, 38, 22, '#5a4a9a') + p('M37 16L48 27L42 33L31 22Z', '#8f7fd0') + hi('M13 36C14 29 18 25 23 23.5', 5) + p(starD(56, 9, 9, 4, 4), '#ffe14a', 'stroke-width="3.5"'),
  k_blood: () => p('M32 2C40 17 57 27 57 42C57 55 46 62 32 62C18 62 7 55 7 42C7 27 24 17 32 2Z', '#ff3b4e') + `<path d="M32 29V53M20 41H44" fill="none" stroke="#fff" stroke-width="8.5"/>`,
  k_rock: () => p('M4 58L20 22L30 42L40 8L60 58Z', '#ffe7b8') + n('M40 8L60 58H46Z', '#b97a2a') + p('M4 58L20 22L30 42L40 8L60 58Z'),
  k_bolt: () => p('M37 3L10 36H27L20 61L54 24H35L44 3Z', '#ffe14a') + hi('M34 10L20 29', 3.5),
  k_frost: () => l('M32 32L32 5.5M21.2 7.8L32 17.5L42.8 7.8M32 32L54.9 18.8M47.6 10.5L44.6 24.8L58.4 29.3M32 32L54.9 45.2M58.4 34.7L44.6 39.2L47.6 53.5M32 32L32 58.5M42.8 56.2L32 46.5L21.2 56.2M32 32L9.1 45.3M16.4 53.5L19.4 39.3L5.6 34.7M32 32L9.1 18.7M5.6 29.3L19.4 24.8L16.4 10.5', '#fff', 5.5) + c(32, 32, 5.5, '#3f9be6', 'stroke="none"'),
  k_fire: () => p('M32 2C34 11 42 15 43 24C46 22 48 18 48 13C57 21 61 32 60 42C59 54 46 62 32 62C18 62 5 54 4 42C3 32 7 21 16 13C16 18 18 22 21 24C22 15 30 11 32 2Z', '#ff7a1f') + n('M32 25C35 34 46 37 46 47C46 55 40 59 32 59C24 59 18 55 18 47C18 37 29 34 32 25Z', '#ffe86a'),
  k_wave: () => p('M8 4C48 3 68 32 56 62C46 40 32 22 8 4Z', '#fff') + n('M30 12C46 20 56 36 56 54C52 40 44 26 30 12Z', '#8ff0e4') + p('M3 28C20 30 34 42 35 61C25 49 14 38 3 28Z', '#fff'),
  // —— 界面 ——
  skull: () => p(PATHS.skull, '#fff') + c(21, 30, 7, K, 'stroke="none"') + c(43, 30, 7, K, 'stroke="none"') + n('M32 36L27.5 44H36.5Z', K) + `<path d="M26 57V50M38 57V50" fill="none"/>`,
  crown: () => p(PATHS.crown, '#ffc21f') + n('M10.5 43H53.5L52 50.5H12Z', '#ff8a1f') + c(32, 38, 5, '#ff3b4e', 'stroke-width="3"'),
  lock: () => l('M20 30V20C20 4 44 4 44 20V30', '#cdd6ee', 6) + p('M10 28H54V59H10Z', '#ffc21f') + c(32, 40, 5, K, 'stroke="none"') + `<path d="M32 42V50" fill="none"/>`,
  star: () => p(PATHS.star, '#ffd21f') + hi('M23 27L30 25.5L32 19', 3.5),
  gear: () => { let d = ''; for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; for (const [o, r] of [[-0.27, 21], [-0.17, 29], [0.17, 29], [0.27, 21]]) d += `${d ? 'L' : 'M'}${(32 + Math.cos(a + o) * r).toFixed(1)} ${(32 + Math.sin(a + o) * r).toFixed(1)}`; } return p(d + 'Z', '#cdd6ee') + c(32, 32, 9, '#fff'); },
  pause: () => p('M13 9H27V55H13Z', '#fff') + p('M37 9H51V55H37Z', '#fff'),
  play: () => p('M14 7L56 32L14 57Z', '#fff'),
  back: () => p('M4 32L30 8V22H58V42H30V56Z', '#fff'),
  home: () => p('M32 6L60 32H52V57H12V32H4Z', '#fff') + p('M25 57V40H39V57Z', '#ff8a5e'),
  retry: () => l('M51 22A22 22 0 1 0 54 37', '#fff', 7) + p('M61 9L57 30L39 20Z', '#fff'),
  map: () => p('M5 14L22 7L42 14L59 7V50L42 57L22 50L5 57Z', '#ffe9b0') + n('M22 9.5L42 16.5V54.5L22 47.5Z', '#ffc97a') + p('M22 7V50M42 14V57') + l('M11 44L17 36M28 32L36 38M47 28L53 20', '#ff3b4e', 3),
  help: () => p('M20 22C20 4 46 5 45 22C44 32 36 31 35 41H26C26 29 35 28 35 22C35 15 29 16 29 23Z', '#fff') + c(30.5, 53, 5, '#fff'),
  trophy: () => l('M14 14H6C6 28 12 32 20 32M50 14H58C58 28 52 32 44 32', '#ffc21f', 4) + p('M14 6H50V24C50 36 42 42 32 42C22 42 14 36 14 24Z', '#ffd21f') + p('M27 42H37V50H46V59H18V50H27Z', '#ff8a1f') + hi('M21 13V24', 4.5),
  music: () => p('M22 12L54 5V44', 'none', 'stroke-width="12"') + `<path d="M22 50V12L54 5V44" fill="none" stroke-width="13"/><path d="M22 50V12L54 5V44" fill="none" stroke="#fff" stroke-width="6"/>` + c(14, 50, 8.5, '#fff') + c(46, 44, 8.5, '#fff'),
  sound: () => p('M5 23H17L33 9V55L17 41H5Z', '#fff') + l('M42 22C47 28 47 36 42 42M50 13C60 24 60 40 50 51', '#fff', 4),
  shake: () => p('M20 9H44V55H20Z', '#fff', 'transform="rotate(12 32 32)"') + l('M8 20L4 30L10 36L6 46M56 18L60 28L54 34L58 44', '#ffd21f', 3.5),
  mouseL: () => p('M12 25C12 2 52 2 52 25V39C52 65 12 65 12 39Z', '#fff') + p('M32 8C20 7 12 13 12 25V29H32Z', '#ff3b4e') + `<path d="M32 9V29M12 29H52" fill="none"/>`,
  tap: () => l('M12 20L5 16M20 11L16 4M31 10L34 3', '#ffe14a', 3.5) + p('M20 20C20 13 30 13 30 20V34L50 38C57 40 58 46 56 52L53 61H27L13 45C10 41 15 36 20 40Z', '#fff'),
  full: () => l('M9 24V9H24M40 9H55V24M55 40V55H40M24 55H9V40', '#fff', 6),
  shrink: () => l('M24 9V24H9M55 24H40V9M40 55V40H55M9 40H24V55', '#fff', 6),
  check: () => l('M10 34L25 49L54 16', '#4be07f', 9),
};

const cache = {};
/** 未知名称回退为星形 */
export function icon(name, cls = '') {
  const body = (cache[name] ??= (I[name] ?? I.star)());
  return `<svg class="ic ${cls}" viewBox="-3 -3 70 70" aria-hidden="true"><g stroke="${K}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round">${body}</g></svg>`;
}
