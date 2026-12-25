// 菜单里的小图，全是 240×150 的 SVG：怎么玩三张，兵器架八张（每把剑改了划线的哪条规矩）。怪一律画成带图标的圆，和剑上、盘上看到的一个样。
import { KINDS } from '../content/kinds.js';
import { icon } from './icons.js';
import { css } from './dom.js';

const INK = '#1d1238', RAD = Math.PI / 180, at = (x, y, body, r = 0, s = 1) => `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${r}) scale(${s})">${body}</g>`;
/** 图标放进图里：中心在 (x, y)，边长 s */
const ic = (name, x, y, s) => icon(name).replace(/class="[^"]*"/, `x="${x - s / 2}" y="${y - s / 2}" width="${s}" height="${s}"`);
/** 一只怪 */
const bead = (k, x, y, r = 14) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" fill="${css(KINDS[k].color)}" stroke="${INK}" stroke-width="4"/>${ic(KINDS[k].icon, x, y, r * 1.45)}`;
/** 剑：护手在 (x, y)，朝 a 度伸出去 L 长 */
const sword = (x, y, a, L, w = 7, c = '#fff', d = '#9fc4ea') => at(x, y, `<path d="M-20 -4H0V4H-20Z" fill="#a8562e" stroke="${INK}" stroke-width="4"/><path d="M0 ${-w}H${L - 14}L${L} 0L${L - 14} ${w}H0Z" fill="${c}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/><path d="M3 0H${L - 5}L${L - 15} ${w - 2}H3Z" fill="${d}"/><path d="M-4 ${-w - 6}H4V${w + 6}H-4Z" fill="#ffd12f" stroke="${INK}" stroke-width="4"/>`, a);
const boom = (x, y, s, c = '#ffd21f') => at(x, y, `<path d="M0 -24L6 -9L21 -15L13 -2L26 8L10 9L9 25L-2 13L-14 23L-12 8L-27 5L-14 -4L-20 -18L-6 -11Z" fill="${c}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`, 0, s);
const arrow = (x, y, r = 0, c = '#ff4a5a') => at(x, y, `<path d="M-14 -5H0V-13L16 0L0 13V5H-14Z" fill="${c}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`, r);
const g = (cls, body) => `<g class="${cls}">${body}</g>`;

// ———————————— 停住时的盘 ————————————
const HX = 32, HY = 122, A0 = -27, U = [Math.cos(A0 * RAD), Math.sin(A0 * RAD)], REACH = 158;
/** 盘上九只：[种, 沿线多远, 偏多少] */
const BOARD = [['slime', 48, 0], ['boom', 94, -4], ['slime', 133, 4], ['edge', 184, 0], ['edge', 76, -31], ['boom', 112, 30], ['frost', 122, -36], ['frost', 170, -31], ['slime', 163, 33]];
const spot = ([k, s, d]) => [k, HX + U[0] * s - U[1] * d, HY + U[1] * s + U[0] * d];
/** 一条线压到谁谁就亮，压不到的发灰 */
const board = ({ L = REACH, W = 13, forks = [0], under = '', over = '' } = {}) => {
  const hit = (x, y) => forks.some((f) => { const a = (A0 + f) * RAD, s = (x - HX) * Math.cos(a) + (y - HY) * Math.sin(a), d = Math.abs((y - HY) * Math.cos(a) - (x - HX) * Math.sin(a)); return s > 0 && s < L + 6 && d < W; }), P = BOARD.map(spot);
  return under + P.filter(([, x, y]) => !hit(x, y)).map((p) => `<g opacity=".32">${bead(...p)}</g>`).join('') + forks.map((f) => sword(HX, HY, A0 + f, L)).join('') + P.filter(([, x, y]) => hit(x, y)).map((p) => bead(...p)).join('') + over;
};
const band = (L, W) => at(HX, HY, `<path d="M0 ${-W}H${L}V${W}H0Z" fill="#7fe4ff" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`, A0);
/** 原来的剑尖在哪儿 */
const mark = (s) => at(HX, HY, `<path d="M${s} -24V24" stroke="${INK}" stroke-width="5" stroke-dasharray="1 9" stroke-linecap="round"/>`, A0);
const gone = (x, y, r = 14) => `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${INK}" stroke-width="4" stroke-dasharray="1 8" stroke-linecap="round"/>`;
/** 咬了一口的怪 */
const bitten = (k, x, y, r) => at(x, y, `<path d="M${r * 0.35} ${-r * 0.94}A${r} ${r} 0 1 0 ${r * 0.98} ${r * 0.2}A${r * 0.36} ${r * 0.36} 0 0 1 ${r * 0.52} ${-r * 0.22}A${r * 0.4} ${r * 0.4} 0 0 1 ${r * 0.35} ${-r * 0.94}Z" fill="${css(KINDS[k].color)}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`);
const mill = (x, y) => `<path d="M${x - 24} ${y}L${x - 14} ${y - 78}H${x + 14}L${x + 24} ${y}Z" fill="#f6ead2" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/><path d="M${x - 20} ${y - 76}L${x} ${y - 102}L${x + 20} ${y - 76}Z" fill="#ff5a4e" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/><path d="M${x - 8} ${y}V${y - 22}H${x + 8}V${y}Z" fill="#a8562e" stroke="${INK}" stroke-width="4"/>${[45, 135, 225, 315].map((r) => at(x, y - 78, `<path d="M4 -7H40V9H4Z" fill="#fff" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`, r)).join('')}<circle cx="${x}" cy="${y - 78}" r="6" fill="#ffd12f" stroke="${INK}" stroke-width="4"/>`;
const slash = (x, y, c) => at(x, y, `<path d="M-8 -24A25 25 0 0 1 -8 24A60 60 0 0 0 -8 -24Z" fill="${c}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`);

const RULES = {
  iron: () => board(),
  bamboo: () => `${sword(42, 42, 0, 108)}${arrow(92, 76, 90, '#4be07f')}${sword(42, 114, 0, 174)}<path d="M150 107H202L216 114L202 121H150Z" fill="#8fe05a" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`,
  baguette: () => `${bitten('slime', 52, 36, 15)}${bitten('boom', 90, 36, 15)}${bitten('edge', 128, 36, 15)}${arrow(166, 36)}${ic('heart', 204, 36, 42)}${sword(34, 110, 0, 178)}${gone(66, 110)}${bead('slime', 112, 110, 16)}${bead('boom', 154, 110, 16)}`,
  shark: () => board({ L: REACH * 0.84, W: 34, under: band(REACH * 0.84, 27) }),
  ruyi: () => board({ L: 206, over: mark(REACH) }),
  saber: () => board({ L: REACH * 0.86, forks: [-18, 18] }),
  zanma: () => `${mill(166, 138)}<path d="M58 84H140" stroke="${INK}" stroke-width="5" stroke-dasharray="1 9" stroke-linecap="round"/>${sword(48, 128, -90, 52, 9)}${boom(48, 48, 0.9)}`,
  demon: () => `${sword(34, 112, 0, 186, 9)}${bead('fire', 78, 112, 18)}${gone(130, 112, 16)}${gone(180, 112, 16)}${slash(78, 46, '#fff')}${[116, 140, 168, 192].map((x) => slash(x, 46, '#ff8a2b')).join('')}<path d="M130 91V80M180 91V80" stroke="${INK}" stroke-width="5" stroke-linecap="round"/>`,
};
export const ruleArt = (id) => `<svg class="dg" viewBox="0 0 240 150" aria-hidden="true">${(RULES[id] ?? RULES.iron)()}</svg>`;

// ———————————— 怎么玩 ————————————
const both = [['boom', 62, 112, 15]], A = [['boom', 106, 88, 15], ['slime', 150, 64, 15], ['boom', 194, 40, 15]], B = [['edge', 110, 122, 15], ['slime', 158, 130, 15], ['edge', 204, 136, 15]], C = [['frost', 70, 58, 15], ['frost', 112, 38, 15], ['slime', 200, 92, 15]];
const gray = (L) => `<g opacity=".3">${L.map((p) => bead(...p)).join('')}</g>`, lit = (L) => L.map((p) => bead(...p)).join('');
const D = {
  // 上：一刀两半，剑尖长出新的一截；下：挨了一下，剑尖飞了
  grow: () => `${sword(34, 36, 0, 118)}${g('dg-new', `<path d="M112 29H158L172 36L158 43H112Z" fill="#8fe05a" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`)}${at(198, 24, `<path d="M-15 5A16 16 0 0 1 15 -5Z" fill="${css(KINDS.slime.color)}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`)}${at(202, 50, `<path d="M-15 -4A16 16 0 0 0 15 -12Z" fill="${css(KINDS.slime.dark)}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`)}
    <path d="M14 107H34V115H14Z" fill="#a8562e" stroke="${INK}" stroke-width="4"/><path d="M34 104H104L96 110L106 114L98 118H34Z" fill="#fff" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/><path d="M30 98H38V124H30Z" fill="#ffd12f" stroke="${INK}" stroke-width="4"/>${boom(122, 112, 0.95, '#ff4a5a')}${g('dg-bit', at(166, 88, `<path d="M-24 -7L-16 0L-26 7H14L28 0L14 -7Z" fill="#fff" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`, -24))}`,
  // 同一把剑换个方向，串到的就是另一拨
  line: () => `${gray([...A, ...B, ...C])}${g('dg-sw', sword(26, 124, -29, 200))}${lit(both)}${g('dg-a', lit(A))}${g('dg-b', lit(B))}`,
  // 剑上蹲三个，炸三下
  echo: () => `${sword(34, 116, 0, 186, 9)}${[86, 128, 170].map((x) => bead('boom', x, 116, 19)).join('')}${[[62, 0], [128, 1], [194, 2]].map(([x, i]) => g(`dg-p dg-p${i}`, boom(x, 44, 1.25))).join('')}`,
};
export const diagram = (name) => `<svg class="dg" viewBox="0 0 240 150" aria-hidden="true">${D[name]()}</svg>`;
