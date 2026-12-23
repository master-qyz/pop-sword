// 怎么玩的七张小图。全是 160×84 的 SVG：剑横着，怪是带种类图标的圆，和剑上看到的一个样。
import { KINDS } from '../content/kinds.js';
import { icon } from './icons.js';
import { css } from './dom.js';

const INK = '#1d1238', G = (x, y, s, body, r = 0) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})">${body}</g>`;
/** 图标放进图里：中心在 (x, y)，边长 s */
const ic = (name, x, y, s) => icon(name).replace(/class="[^"]*"/, `x="${x - s / 2}" y="${y - s / 2}" width="${s}" height="${s}"`);
/** 一颗怪 */
const bead = (k, x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${css(KINDS[k].dark)}" stroke="${INK}" stroke-width="4"/><path d="M${x - r + 2} ${y}A${r - 2} ${r - 2} 0 0 1 ${x + r - 2} ${y}Q${x} ${y + r * 0.95} ${x - r + 2} ${y}Z" fill="${css(KINDS[k].color)}"/><circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${INK}" stroke-width="4"/>${ic(KINDS[k].icon, x, y, r * 1.4)}`;
/** 横着的剑，从护手 x0 到剑尖 x1 */
const blade = (x0, x1, y, w = 7) => `<path d="M${x0 - 18} ${y - 4}H${x0}V${y + 4}H${x0 - 18}Z" fill="#a8562e" stroke="${INK}" stroke-width="4"/><path d="M${x0} ${y - w}H${x1 - 14}L${x1} ${y}L${x1 - 14} ${y + w}H${x0}Z" fill="#fff" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/><path d="M${x0 + 3} ${y}H${x1 - 5}L${x1 - 15} ${y + w - 2}H${x0 + 3}Z" fill="#9fc4ea"/><path d="M${x0 - 3} ${y - w - 6}H${x0 + 5}V${y + w + 6}H${x0 - 3}Z" fill="#ffd12f" stroke="${INK}" stroke-width="4"/>`;
const arrow = (d, tip, r, c = '#ff4a5a') => `<path d="${d}" fill="none" stroke="${INK}" stroke-width="11" stroke-linecap="round"/>${G(...tip.split(' ').map(Number), 1, `<path d="M-9 -10L10 0L-9 10Z" fill="${c}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`, r)}<path d="${d}" fill="none" stroke="${c}" stroke-width="5" stroke-linecap="round"/>`;
const boom = (x, y, s, c = '#ffd21f') => G(x, y, s, `<path d="M0 -24L6 -9L21 -15L13 -2L26 8L10 9L9 25L-2 13L-14 23L-12 8L-27 5L-14 -4L-20 -18L-6 -11Z" fill="${c}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`);
/** 没串东西的孔 */
const hole = (x, y, on = true) => `<circle cx="${x}" cy="${y}" r="10" fill="${on ? '#fff6df' : '#ffd21f'}" stroke="${INK}" stroke-width="4"/>`;

const D = {
  // 一刀扫过去，怪裂成两半，剑尖冒出新的一截
  cut: () => `<path d="M112 6A74 74 0 0 1 134 74L120 70A60 60 0 0 0 102 14Z" fill="#ffd21f" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>${blade(24, 104, 42)}${G(140, 27, 1, `<path d="M-13 4A14 14 0 0 1 13 -4Z" fill="${css(KINDS.slime.color)}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`)}${G(143, 51, 1, `<path d="M-13 -4A14 14 0 0 0 13 -10Z" fill="${css(KINDS.slime.dark)}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`)}`,
  stab: () => `${blade(24, 146, 42)}${bead('edge', 58, 42, 14)}${bead('slime', 122, 42, 17)}<path d="M98 16L90 8M94 42H84M98 68L90 76" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>`,
  fuse: () => `${[14, 42, 70].map((y, i) => bead('slime', i === 1 ? 34 : 22, y, 12.5)).join('')}${arrow('M56 42H74', '80 42', 0)}${boom(125, 42, 1.55)}${bead('slime', 125, 42, 23)}`,
  toss: () => `${blade(20, 62, 62, 6)}${arrow('M62 44Q84 4 106 22', '110 28', 52)}${boom(132, 56, 1.15, '#ff9a2e')}${bead('boom', 132, 56, 14)}`,
  hole: () => `${blade(22, 154, 42, 9)}${[44, 71, 98].map((x) => hole(x, 42)).join('')}${hole(126, 42, false)}<path d="M126 5V21M118 13H134" stroke="${INK}" stroke-width="9" stroke-linecap="round"/><path d="M126 5V21M118 13H134" stroke="#ff4a5a" stroke-width="4" stroke-linecap="round"/>`,
  // 剑尖连着那颗飞出去，旁边有只手快的
  snap: () => `<path d="M6 57H24V65H6Z" fill="#a8562e" stroke="${INK}" stroke-width="4"/><path d="M24 54H62L56 60L64 64L58 68H24Z" fill="#fff" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/><path d="M21 47H29V75H21Z" fill="#ffd12f" stroke="${INK}" stroke-width="4"/>${G(92, 26, 1, `<path d="M-24 -6L-18 0L-26 6H18L32 0L18 -6Z" fill="#fff" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`, -16)}${bead('blood', 90, 27, 13)}<path d="M60 44Q64 32 70 28" fill="none" stroke="${INK}" stroke-width="4" stroke-dasharray="1 8" stroke-linecap="round"/>${G(136, 60, 1, `<circle r="15" fill="${css(KINDS.edge.color)}" stroke="${INK}" stroke-width="4"/><path d="M-9 -4L-2 -1M9 -4L2 -1" stroke="${INK}" stroke-width="4" stroke-linecap="round"/><path d="M-5 7Q0 3 5 7" fill="none" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/>`)}${arrow('M118 48L112 42', '110 40', 225)}`,
  open: () => `${blade(18, 92, 52, 6)}${G(122, 46, 1, `<path d="M-32 34C-40 -8 -22 -34 0 -34S40 -8 32 34Z" fill="${css(KINDS.slime.color)}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/><path d="M-14 -8L-6 0M-6 -8L-14 0M8 -8L16 0M16 -8L8 0" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>`)}${ic('star', 96, 14, 18)}${ic('star', 122, 8, 18)}${ic('star', 148, 14, 18)}${bead('slime', 84, 52, 13)}`,
};
export const diagram = (name) => `<svg class="dg" viewBox="0 0 160 84" aria-hidden="true">${D[name]()}</svg>`;
