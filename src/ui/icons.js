// 图标：64×64 粗描边 SVG，全部手绘路径。icon(名字) 返回 SVG 字符串；PATHS 里的轮廓同时供画布上的屏外指示使用。
const K = '#1d1238';
const p = (d, f = 'none', x = '') => `<path d="${d}" fill="${f}" ${x}/>`;
const n = (d, f) => `<path d="${d}" fill="${f}" stroke="none"/>`;                       // 无描边的内部色块
const c = (x, y, r, f, x2 = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}" ${x2}/>`;
const l = (d, col, w = 5) => `<path d="${d}" fill="none" stroke-width="${w + 6}"/><path d="${d}" fill="none" stroke="${col}" stroke-width="${w}"/>`; // 带描边的线
const hi = (d, w = 3.5) => `<path d="${d}" fill="none" stroke="#fff" stroke-width="${w}" opacity=".8"/>`;                                           // 高光
const starD = (x, y, R, r, k = 5, a0 = -Math.PI / 2) => { let d = ''; for (let i = 0; i < k * 2; i++) { const a = a0 + i * Math.PI / k, q = i % 2 ? r : R; d += `${i ? 'L' : 'M'}${(x + Math.cos(a) * q).toFixed(1)} ${(y + Math.sin(a) * q).toFixed(1)}`; } return d + 'Z'; };

/** 单色轮廓 */
export const PATHS = {
  heart: 'M32 57C10 41 5 29 7 20C10 7 26 6 32 18C38 6 54 7 57 20C59 29 54 41 32 57Z',
  star: starD(32, 34, 28, 13.5),
  skull: 'M32 6C48 6 58 16 58 30C58 38 54 43 49 46V57H15V46C10 43 6 38 6 30C6 16 16 6 32 6Z',
  crown: 'M5 17L18 32L32 9L46 32L59 17L54 53H10Z',
  oni: 'M9 3C8 14 12 21 19 23C25 19 39 19 45 23C52 21 56 14 55 3C63 15 61 27 56 32C57 49 47 60 32 60C17 60 7 49 8 32C3 27 1 15 9 3Z',
  flame: 'M33 3C37 16 53 22 53 40C53 53 43 61 32 61C21 61 11 53 11 40C11 31 17 27 19 19C24 23 26 26 26 29C31 22 33 13 33 3Z',
};

// 斜握的剑：面色、暗面、护手色可换
const sword = (f = '#eaf5ff', dk = '#9dbce4', g = '#ffc21f') =>
  l('M18 46L9 55', '#a8562e', 5) + p('M19 37L46 10L57 7L54 18L27 45Z', f) + n('M23.5 41L55 9L53 17.6L27 43.5Z', dk) + p('M19 37L46 10L57 7L54 18L27 45Z') + l('M14 32L32 50', g, 5) + c(8, 56, 4.5, '#ff3b4e');

const I = {
  // —— 天赋 / 锻造 ——
  sword: () => sword(),
  grow: () => p('M9 55V21L18 6L27 21V55Z', '#eaf5ff') + n('M18 9L25 21.5V53H18Z', '#9dbce4') + p('M9 55V21L18 6L27 21V55Z') + l('M5 55H31', '#ffc21f', 5) + p('M42 58V38H34L48 13L62 38H54V58Z', '#4be07f') + n('M48 18L58 35.5H51.5V55.5H48Z', '#8dffb0'),
  edge: () => sword('#ffd9c9', '#ff7a5c') + p(starD(49, 15, 14, 5, 4), '#fff36b'),
  wind: () => l('M5 23H37C48 23 47 8 37 9C32 9.5 30 13 31 16', '#fff', 5) + l('M5 36H50C61 36 60 52 50 51C45 50.5 43 47 44 44', '#7ff0ff', 5) + l('M10 49H26C34 49 34 60 26 59', '#fff', 4),
  tip: () => c(37, 27, 23, '#ff3b4e') + c(37, 27, 14.5, '#fff') + c(37, 27, 6, '#ff3b4e', 'stroke="none"') + p('M4 51L28 27L38 26L37 36L13 60Z', '#ffe14a') + hi('M15 48L28 35'),
  hourglass: () => p('M17 14H47C47 26 37 28 37 32C37 36 47 38 47 50H17C17 38 27 36 27 32C27 28 17 26 17 14Z', '#c9f3ff') + n('M21.5 21H42.5C40 27 35 28 32 31.5C29 28 24 27 21.5 21Z', '#ffa51f') + n('M20 48C22 42 29 40 32 37C35 40 42 42 44 48Z', '#ffa51f') + p('M11 6H53V15H11Z', '#ffc21f') + p('M11 49H53V58H11Z', '#ffc21f'),
  heart: () => p(PATHS.heart, '#ff3b5e') + hi('M17 17C13 20 13 25 14.5 29', 5),
  dash: () => p('M5 13H20L35 32L20 51H5L19 32Z', '#7ff0ff') + p('M29 13H44L60 32L44 51H29L44 32Z', '#fff'),
  boot: () => p('M22 9H44V34L57 42C62 46 61 56 57 56H18C14 56 15 46 18 38Z', '#e2573d') + n('M16 49H60C60 53 59 54 57 54H18C16.5 54 16 52 16 49Z', '#7a2b2b') + p('M20 7H46V18H20Z', '#ffc21f') + p('M23 26C12 25 5 19 3 11C2 28 8 40 20 41Z', '#fff'),
  wave: () => p('M10 5C46 6 63 33 54 60C47 39 34 23 10 5Z', '#7ff0ff') + hi('M30 15C42 24 49 34 52 45', 3) + p('M5 27C23 29 35 41 34 60C26 46 18 37 5 27Z', '#fff'),
  double: () => `<g transform="translate(64 0) scale(-1 1)">${sword('#ffd9f0', '#ff7ab8')}</g>` + sword(),
  spin: () => l('M52 20A24 24 0 1 0 56 36', '#ffc21f', 7) + p('M61 7L58 28L39 19Z', '#ffc21f') + p(starD(32, 33, 11, 4.5, 4), '#fff'),
  bolt: () => p('M37 3L10 36H27L20 61L54 24H35L44 3Z', '#ffe14a') + hi('M34 10L20 29', 3.5),
  flame: () => p(PATHS.flame, '#ff6a2b') + n('M32 30C35 38 43 41 43 48C43 55 38 58.5 32 58.5C26 58.5 21 55 21 48C21 42 29 39 32 30Z', '#ffe14a'),
  snow: () => l('M32 6V58M9.5 19L54.5 45M9.5 45L54.5 19', '#d9f6ff', 5) + l('M25 9L32 16L39 9M25 55L32 48L39 55', '#8fdcff', 3),
  bomb: () => l('M42 20C44 9 51 13 55 8', '#ffb87a', 4) + c(27, 38, 22, '#5a4a9a') + p('M37 16L48 27L42 33L31 22Z', '#8f7fd0') + hi('M13 36C14 29 18 25 23 23.5', 5) + p(starD(56, 9, 9, 4, 4), '#ffe14a', 'stroke-width="3.5"'),
  orbit: () => `<ellipse cx="32" cy="32" rx="28" ry="12" transform="rotate(-28 32 32)" fill="none" stroke-width="10"/><ellipse cx="32" cy="32" rx="28" ry="12" transform="rotate(-28 32 32)" fill="none" stroke="#7ff0ff" stroke-width="4"/>` + c(32, 32, 11, '#ffd21f') + p('M50 5L61 14L52 26L44 15Z', '#eaf5ff') + p('M14 59L3 50L12 38L20 49Z', '#eaf5ff'),
  blood: () => p('M32 3C43 20 54 30 54 42C54 54 44 61 32 61C20 61 10 54 10 42C10 30 21 20 32 3Z', '#ff3b4e') + `<path d="M32 33V51M23 42H41" fill="none" stroke="#fff" stroke-width="6.5"/>`,
  quake: () => l('M32 5V14M11 9L17 17M53 9L47 17', '#ffe14a', 4) + p('M3 38L14 28L23 34L32 23L41 34L50 28L61 38V58H3Z', '#c0774a') + `<path d="M32 25L26 38L37 44L30 58" fill="none" stroke="#1d1238" stroke-width="6"/>` + n('M5.5 39L14 31L23 37L20 43L9 44Z', '#eaa86a'),
  thrust: () => l('M2 20H12M1 32H10M2 44H12', '#fff', 4) + p('M22 22H46L62 32L46 42H22Z', '#eaf5ff') + n('M22 32H61L46 40H22Z', '#9dbce4') + p('M22 22H46L62 32L46 42H22Z') + l('M20 13V51', '#ffc21f', 5),
  big: () => l('M14 50L7 57', '#a8562e', 6) + p('M11 35L38 6L59 5L58 26L29 53Z', '#ffe9a8') + n('M21 45L58 7L56 25L29 50.5Z', '#ffb02e') + p('M11 35L38 6L59 5L58 26L29 53Z') + l('M8 30L34 56', '#ff5a3b', 5),
  shield: () => p('M32 4L56 11V30C56 45 46 55 32 61C18 55 8 45 8 30V11Z', '#2f7bff') + n('M32 7L53.5 13V30C53.5 43 45 52.5 32 58.5Z', '#6fb0ff') + p(starD(32, 31, 13, 5.5, 4), '#fff'),
  aura: () => p(starD(32, 32, 30, 19, 10), '#ffd21f') + p(starD(32, 32, 19, 11, 10, 0), '#ff7a2b', 'stroke-width="3"') + c(32, 32, 7.5, '#fff', 'stroke-width="3"'),
  phoenix: () => p('M32 6C41 11 42 18 38 25C47 22 56 13 60 5C64 24 55 39 43 43L50 60L37 53L32 61L27 53L14 60L21 43C9 39 0 24 4 5C8 13 17 22 26 25C22 18 23 11 32 6Z', '#ff6a2b') + n('M32 24C38 32 38 42 32 50C26 42 26 32 32 24Z', '#ffe14a') + c(32, 15, 2.6, K, 'stroke="none"'),
  magnet: () => p('M8 7H25V32C25 41 39 41 39 32V7H56V32C56 65 8 65 8 32Z', '#ff3b4e') + p('M8 7H25V19H8Z', '#fff') + p('M39 7H56V19H39Z', '#fff') + hi('M14 28V34C14 40 16 44 19 47', 4),
  clover: () => l('M34 38C36 48 42 55 50 58', '#1f8f4a', 5) + [[21, 20], [43, 20], [21, 41], [43, 41]].map((q) => c(q[0], q[1], 12.5, '#37d67a')).join('') + [[21, 20], [43, 20], [21, 41], [43, 41]].map((q) => c(q[0], q[1], 10.5, '#37d67a', 'stroke="none"')).join('') + n('M22 22H42V40H22Z', '#37d67a') + hi('M14 19C14 15 17 12 21 12', 4),
  hammer: () => `<g transform="rotate(-32 32 32)">${l('M32 28V62', '#a8562e', 7)}${p('M9 6H47L58 16V31H9Z', '#b9c6e6')}${n('M11.5 21H55.5V28.5H11.5Z', '#7f8fbf')}${p('M9 6H20V31H9Z', '#ffc21f')}</g>`,
  coin: () => c(32, 32, 26, '#ffc21f') + c(32, 32, 17, '#ffe27a', 'stroke="#e08a00" stroke-width="3.5"') + p('M27 22H37V42H27Z', '#e08a00', 'stroke="none"') + hi('M12 28C13 21 18 15 24 13', 4),
  // —— 九种怪 ——
  k_slime: () => p('M6 52C4 26 20 10 32 6C44 10 60 26 58 52C50 60 14 60 6 52Z', '#8fd0ff') + c(23, 36, 4.5, K, 'stroke="none"') + c(41, 36, 4.5, K, 'stroke="none"') + hi('M17 24C20 18 24 15 28 13'),
  k_edge: () => sword('#d8ffc4', '#7fd45a'),
  k_boom: () => I.bomb(), k_blood: () => I.blood(), k_rock: () => p('M4 58L20 22L30 42L40 8L60 58Z', '#ffd98a') + n('M40 8L60 58H46Z', '#d99a3a') + p('M4 58L20 22L30 42L40 8L60 58Z'),
  k_bolt: () => I.bolt(), k_frost: () => I.snow(), k_fire: () => I.flame(), k_wave: () => I.wave(),
  slam: () => l('M8 20C12 8 28 4 40 12', '#fff', 5) + p('M32 14L52 14L44 32Z', '#fff') + p(starD(44, 46, 17, 8, 6), '#ffd21f'),
  ring: () => c(32, 32, 24, '#fff') + c(32, 32, 12, '#4a3d6e'),
  // —— 界面 ——
  skull: () => p(PATHS.skull, '#fff') + c(21, 30, 7, K, 'stroke="none"') + c(43, 30, 7, K, 'stroke="none"') + n('M32 36L27.5 44H36.5Z', K) + `<path d="M26 57V50M38 57V50" fill="none"/>`,
  crown: () => p(PATHS.crown, '#ffc21f') + n('M10.5 43H53.5L52 50.5H12Z', '#ff8a1f') + c(32, 38, 5, '#ff3b4e', 'stroke-width="3"'),
  oni: () => p(PATHS.oni, '#c03bff') + p('M16 33L29 39C28 47 17 46 16 33Z', '#ffe14a', 'stroke-width="3"') + p('M48 33L35 39C36 47 47 46 48 33Z', '#ffe14a', 'stroke-width="3"'),
  lock: () => l('M20 30V20C20 4 44 4 44 20V30', '#cdd6ee', 6) + p('M10 28H54V59H10Z', '#ffc21f') + c(32, 40, 5, K, 'stroke="none"') + `<path d="M32 42V50" fill="none"/>`,
  star: () => p(PATHS.star, '#ffd21f') + hi('M23 27L30 25.5L32 19', 3.5),
  staroff: () => p(PATHS.star, '#4a3d6e'),
  gear: () => { let d = ''; for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; for (const [o, r] of [[-0.27, 21], [-0.17, 29], [0.17, 29], [0.27, 21]]) d += `${d ? 'L' : 'M'}${(32 + Math.cos(a + o) * r).toFixed(1)} ${(32 + Math.sin(a + o) * r).toFixed(1)}`; } return p(d + 'Z', '#cdd6ee') + c(32, 32, 9, '#fff'); },
  pause: () => p('M13 9H27V55H13Z', '#fff') + p('M37 9H51V55H37Z', '#fff'),
  play: () => p('M14 7L56 32L14 57Z', '#fff'),
  back: () => p('M4 32L30 8V22H58V42H30V56Z', '#fff'),
  home: () => p('M32 6L60 32H52V57H12V32H4Z', '#fff') + p('M25 57V40H39V57Z', '#ff8a5e'),
  retry: () => l('M51 22A22 22 0 1 0 54 37', '#fff', 7) + p('M61 9L57 30L39 20Z', '#fff'),
  dice: () => p('M8 12H52V56H8Z', '#fff', 'transform="rotate(-9 32 32)"') + [[20, 24], [42, 22], [31, 34], [22, 47], [44, 44]].map((q) => c(q[0], q[1], 4.2, K, 'stroke="none"')).join(''),
  map: () => p('M5 14L22 7L42 14L59 7V50L42 57L22 50L5 57Z', '#ffe9b0') + n('M22 9.5L42 16.5V54.5L22 47.5Z', '#ffc97a') + p('M22 7V50M42 14V57') + l('M11 44L17 36M28 32L36 38M47 28L53 20', '#ff3b4e', 3),
  help: () => p('M20 22C20 4 46 5 45 22C44 32 36 31 35 41H26C26 29 35 28 35 22C35 15 29 16 29 23Z', '#fff') + c(30.5, 53, 5, '#fff'),
  trophy: () => l('M14 14H6C6 28 12 32 20 32M50 14H58C58 28 52 32 44 32', '#ffc21f', 4) + p('M14 6H50V24C50 36 42 42 32 42C22 42 14 36 14 24Z', '#ffd21f') + p('M27 42H37V50H46V59H18V50H27Z', '#ff8a1f') + hi('M21 13V24', 4.5),
  infinity: () => l('M32 32C24 18 8 18 8 32C8 46 24 46 32 32C40 18 56 18 56 32C56 46 40 46 32 32Z', '#fff', 7),
  music: () => p('M22 12L54 5V44', 'none', 'stroke-width="12"') + `<path d="M22 50V12L54 5V44" fill="none" stroke-width="13"/><path d="M22 50V12L54 5V44" fill="none" stroke="#fff" stroke-width="6"/>` + c(14, 50, 8.5, '#fff') + c(46, 44, 8.5, '#fff'),
  sound: () => p('M5 23H17L33 9V55L17 41H5Z', '#fff') + l('M42 22C47 28 47 36 42 42M50 13C60 24 60 40 50 51', '#fff', 4),
  shake: () => p('M20 9H44V55H20Z', '#fff', 'transform="rotate(12 32 32)"') + l('M8 20L4 30L10 36L6 46M56 18L60 28L54 34L58 44', '#ffd21f', 3.5),
  mouseL: () => p('M12 25C12 2 52 2 52 25V39C52 65 12 65 12 39Z', '#fff') + p('M32 8C20 7 12 13 12 25V29H32Z', '#ff3b4e') + `<path d="M32 9V29M12 29H52" fill="none"/>`,
  mouseR: () => p('M12 25C12 2 52 2 52 25V39C52 65 12 65 12 39Z', '#fff') + p('M32 8C44 7 52 13 52 25V29H32Z', '#ff3b4e') + `<path d="M32 9V29M12 29H52" fill="none"/>`,
  tap: () => l('M12 20L5 16M20 11L16 4M31 10L34 3', '#ffe14a', 3.5) + p('M20 20C20 13 30 13 30 20V34L50 38C57 40 58 46 56 52L53 61H27L13 45C10 41 15 36 20 40Z', '#fff'),
  check: () => l('M10 34L25 49L54 16', '#4be07f', 9),
};

const cache = {};
/** 未知名称回退为星形 */
export function icon(name, cls = '') {
  const body = (cache[name] ??= (I[name] ?? I.star)());
  return `<svg class="ic ${cls}" viewBox="-3 -3 70 70" aria-hidden="true"><g stroke="${K}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round">${body}</g></svg>`;
}
export const ICON_NAMES = Object.keys(I);
