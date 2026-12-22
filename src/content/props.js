// 可斩物定义。tier 对应 TIERS 下标：剑阶不够会弹刀。
// { arch, tier, r 碰撞半径, size 模型放大倍数, solid, xp, coin, grow, fx, big, landmark 地标名, glow 脚下光斑{c,r}, bits 飞溅碎块色, max 静态批次上限, onCut(p, G) }
// 同一个模型用不同 size + tier 组成"越大越难砍"的阶梯；所有模型正面朝 +Z、脚底 y=0。
import { merge, sph, cyl, cone, ico, box, dome, tor, lathe, ext, cap } from '../render/geo.js';
import { TAU } from '../core/util.js';

const W = 0xffffff;
/** 倒角方块（28 三角形，比 rbox 省得多） */
const cb = (w, h, d, b = 0.08) => { b = Math.min(b, w / 2.2, h / 2.2, d / 2.2); const x = w / 2 - b, y = h / 2 - b; return ext([[-x, -y], [x, -y], [x, y], [-x, y]], d - 2 * b, b); };
/** 绕 Y 轴均布 n 份 */
const around = (n, fn, off = 0) => Array.from({ length: n }, (_, i) => { const a = off + i / n * TAU; return fn(a, i, Math.sin(a), Math.cos(a)); }).flat();
/** 贴在扁球面上的圆斑。list: [[方位, 仰角 0..PI/2, 半径], ...] */
const spots = (y, R, sy, c, list) => list.map(([a, e, r]) => ({ g: dome(r, 7, 2), c, p: [Math.sin(a) * Math.cos(e) * R, y + Math.sin(e) * R * sy, Math.cos(a) * Math.cos(e) * R], r: [Math.cos(a) * (Math.PI / 2 - e), 0, -Math.sin(a) * (Math.PI / 2 - e)], s: [1, 0.45, 1] }));
/** 左右镜像轮廓（不要用负缩放：会打乱渐变色） */
const side = (s, pts) => (s > 0 ? pts : pts.map(([x, y]) => [-x, y]).reverse());
/** 小火苗 */
const flame = (y, k = 1) => [{ g: cone(0.42 * k, 1.1 * k, 7), c: 0xff5a2b, ct: 0xffb02e, p: [0, y + 0.45 * k, 0], flat: true }, { g: cone(0.24 * k, 0.6 * k, 6), c: 0xffb02e, ct: 0xffe14a, p: [0.24 * k, y + 0.3 * k, 0.12 * k], r: [0, 0, -0.3], flat: true }, { g: cone(0.26 * k, 0.72 * k, 6), c: 0xffd23c, ct: 0xfff6c0, p: [-0.1 * k, y + 0.4 * k, 0.24 * k], r: [0.12, 0, 0.12], flat: true }];

export const PROPS = {
  // —— 青草浮岛 ——
  bush:   { arch: 'bush',   tier: 0, r: 0.6, solid: false, xp: 0.3, coin: 0.4, grow: 0.015, fx: 'leaf', max: 160 },
  flower: { arch: 'p_flower', tier: 0, r: 0.5, solid: false, xp: 0.3, coin: 0.5, grow: 0.015, fx: 0xff8ac0, max: 100 },
  barrel: { arch: 'p_barrel', tier: 0, r: 0.45, solid: true, xp: 0.5, coin: 3, grow: 0.03, fx: 'wood', max: 80 },
  fence:  { arch: 'fence',  tier: 0, r: 0.7, solid: true,  xp: 0.3, coin: 0.5, grow: 0.02, fx: 'wood', max: 120 },
  tree:   { arch: 'tree',   tier: 1, r: 0.42, solid: true, xp: 2, coin: 1.5, grow: 0.06, fx: 'leaf', big: true, max: 160 },
  rock:   { arch: 'rock',   tier: 2, r: 1.2, solid: true,  xp: 4, coin: 4, grow: 0.12, fx: 'stone', big: true, max: 80 },
  hut:    { arch: 'hut',    tier: 3, r: 2.3, solid: true,  xp: 14, coin: 22, grow: 0.35, fx: 'wood', big: true, landmark: '哥布林营帐', bits: 0xe0a05a, max: 12 },
  mill:   { arch: 'p_mill', tier: 4, r: 2.1, solid: true,  xp: 24, coin: 45, grow: 0.6, fx: 'stone', big: true, landmark: '老风车', bits: 0xf6ead2, max: 4 },
  sail:   { arch: 'p_sail', tier: 4, r: 0.6, solid: false, xp: 0, coin: 0, grow: 0, fx: 'wood', big: true, max: 4 },
  // —— 蘑菇幽林 ——
  mini:   { arch: 'p_mini', tier: 0, r: 0.5, solid: false, xp: 0.4, coin: 0.5, grow: 0.02, fx: 0x7ff6ff, glow: { c: 0x2fd8e8, r: 1.5 }, max: 140 },
  fern:   { arch: 'p_fern', tier: 0, r: 0.6, solid: false, xp: 0.3, coin: 0.4, grow: 0.015, fx: 0x5fe0b8, max: 140 },
  dusk:   { arch: 'p_dusk', tier: 1, r: 0.45, solid: true, xp: 2.4, coin: 2, grow: 0.07, fx: 0xb48aff, big: true, max: 140 },
  cap1:   { arch: 'p_shroomA', tier: 1, r: 0.55, size: 1, solid: true, xp: 2.6, coin: 2.5, grow: 0.08, fx: 0xff8ad0, big: true, glow: { c: 0xff5ab8, r: 2.4 }, max: 90 },
  cap2:   { arch: 'p_shroomA', tier: 2, r: 0.95, size: 1.75, solid: true, xp: 5, coin: 5, grow: 0.14, fx: 0xff8ad0, big: true, glow: { c: 0xff5ab8, r: 3.8 }, max: 90 },
  cap3:   { arch: 'p_shroomA', tier: 3, r: 1.5, size: 2.9, solid: true, xp: 11, coin: 12, grow: 0.3, fx: 0xff8ad0, big: true, glow: { c: 0xff5ab8, r: 6 }, bits: 0xff9ad6, max: 90 },
  horn1:  { arch: 'p_shroomB', tier: 1, r: 0.5, size: 1, solid: true, xp: 2.6, coin: 2.5, grow: 0.08, fx: 0x8ff8ff, big: true, glow: { c: 0x2fd8e8, r: 2.6 }, max: 70 },
  horn2:  { arch: 'p_shroomB', tier: 2, r: 0.8, size: 1.8, solid: true, xp: 5, coin: 5, grow: 0.14, fx: 0x8ff8ff, big: true, glow: { c: 0x2fd8e8, r: 4.2 }, max: 70 },
  moss:   { arch: 'p_moss', tier: 2, r: 1.15, solid: true, xp: 4.4, coin: 4.5, grow: 0.13, fx: 'stone', big: true, max: 50 },
  root:   { arch: 'p_root', tier: 3, r: 1.7, solid: true, xp: 10, coin: 11, grow: 0.28, fx: 'wood', big: true, bits: 0x8a5ab8, max: 24 },
  elf:    { arch: 'p_elf',  tier: 4, r: 2.5, solid: true, xp: 26, coin: 40, grow: 0.65, fx: 0xffc8f0, big: true, landmark: '精灵树屋', glow: { c: 0xffc24a, r: 6.5 }, bits: 0xff9ad6, max: 6 },
  // —— 赤沙遗迹 ——
  pot:    { arch: 'p_pot',  tier: 0, r: 0.5, solid: true, xp: 0.5, coin: 4, grow: 0.02, fx: 0xff9a5a, max: 120 },
  cactb:  { arch: 'p_cactb', tier: 0, r: 0.5, solid: true, xp: 0.5, coin: 0.6, grow: 0.025, fx: 0x7fe08a, max: 90 },
  cact:   { arch: 'p_cact', tier: 1, r: 0.5, solid: true, xp: 2.6, coin: 2, grow: 0.07, fx: 0x7fe08a, big: true, max: 80 },
  dead:   { arch: 'p_dead', tier: 1, r: 0.4, solid: true, xp: 2.4, coin: 2, grow: 0.07, fx: 'wood', big: true, max: 60 },
  mesa:   { arch: 'p_mesa', tier: 2, r: 1.25, solid: true, xp: 5, coin: 5, grow: 0.14, fx: 0xffb87a, big: true, max: 70 },
  wall:   { arch: 'p_wall', tier: 3, r: 1.5, solid: true, xp: 9, coin: 9, grow: 0.26, fx: 0xffd9a0, big: true, bits: 0xf0b070, max: 60 },
  pillar: { arch: 'p_col',  tier: 4, r: 0.95, solid: true, xp: 15, coin: 15, grow: 0.42, fx: 0xffe2b0, big: true, bits: 0xf6cf98, max: 60 },
  obelisk: { arch: 'p_obel', tier: 4, r: 1.6, solid: true, xp: 28, coin: 50, grow: 0.7, fx: 0x5ff0d8, big: true, landmark: '沙之方尖碑', bits: 0xffd27a, max: 4 },
  sphinx: { arch: 'p_sphinx', tier: 5, r: 2.9, solid: true, xp: 40, coin: 80, grow: 1, fx: 0xffe2b0, big: true, landmark: '狮身石像', bits: 0xf6cf98, max: 4 },
  // —— 霜月剑冢 ——
  ice:    { arch: 'p_ice',  tier: 0, r: 0.5, size: 0.8, solid: false, xp: 0.5, coin: 0.6, grow: 0.025, fx: 0xc8f6ff, max: 170 },
  ice2:   { arch: 'p_ice',  tier: 2, r: 1.2, size: 2.5, solid: true, xp: 6, coin: 6, grow: 0.16, fx: 0xc8f6ff, big: true, glow: { c: 0x7ad8ff, r: 3 }, max: 170 },
  grave:  { arch: 'p_grave', tier: 0, r: 0.5, solid: true, xp: 0.5, coin: 1.2, grow: 0.025, fx: 'stone', max: 90 },
  pine:   { arch: 'p_pine', tier: 1, r: 0.5, solid: true, xp: 3, coin: 2.4, grow: 0.08, fx: 0xeaf6ff, big: true, max: 130 },
  sword1: { arch: 'p_sw',   tier: 1, r: 0.4, size: 0.95, solid: true, xp: 3, coin: 3, grow: 0.1, fx: 0x9ff2ff, big: true, max: 130 },
  sword3: { arch: 'p_sw',   tier: 3, r: 0.85, size: 2.3, solid: true, xp: 12, coin: 12, grow: 0.34, fx: 0x9ff2ff, big: true, bits: 0xa9b8ec, max: 130 },
  sword5: { arch: 'p_swb',  tier: 5, r: 1.7, size: 4.4, solid: true, xp: 34, coin: 40, grow: 0.95, fx: 0x9ff2ff, big: true, bits: 0xa9b8ec, glow: { c: 0x5ce8ff, r: 7 }, max: 40 },
  sword3b: { arch: 'p_swb', tier: 3, r: 0.95, size: 2.2, solid: true, xp: 12, coin: 12, grow: 0.34, fx: 0x9ff2ff, big: true, bits: 0xa9b8ec, max: 40 },
  icewall: { arch: 'p_icew', tier: 3, r: 1.6, solid: true, xp: 10, coin: 10, grow: 0.28, fx: 0xc8f6ff, big: true, bits: 0xbfe8ff, max: 40 },
  tomb:   { arch: 'p_tomb', tier: 4, r: 2.3, solid: true, xp: 32, coin: 60, grow: 0.8, fx: 0x9ff2ff, big: true, landmark: '剑冢碑', bits: 0xa9b8ec, glow: { c: 0x5ce8ff, r: 6 }, max: 6 },
  // —— 魔王天城 ——
  thorn:  { arch: 'p_thorn', tier: 0, r: 0.6, solid: false, xp: 0.6, coin: 0.7, grow: 0.03, fx: 0xff5a8a, max: 120 },
  brazier: { arch: 'p_braz', tier: 1, r: 0.55, solid: true, xp: 3.4, coin: 5, grow: 0.1, fx: 0xffb02e, big: true, glow: { c: 0xff8a2b, r: 3.6 }, max: 50 },
  iron:   { arch: 'p_iron', tier: 2, r: 1.15, solid: true, xp: 6, coin: 6, grow: 0.17, fx: 0xffc24a, big: true, max: 80 },
  spike:  { arch: 'p_spike', tier: 2, r: 1.1, solid: true, xp: 6, coin: 6, grow: 0.17, fx: 0xff6a9a, big: true, max: 70 },
  imp:    { arch: 'p_garg', tier: 3, r: 1.0, solid: true, xp: 13, coin: 14, grow: 0.36, fx: 'stone', big: true, bits: 0x9a8ac8, max: 30 },
  tower:  { arch: 'p_tower', tier: 4, r: 1.85, solid: true, xp: 20, coin: 22, grow: 0.55, fx: 0xffc24a, big: true, bits: 0x7a68b0, max: 20 },
  rampart: { arch: 'p_ramp', tier: 5, r: 2.2, solid: true, xp: 30, coin: 30, grow: 0.8, fx: 0xffc24a, big: true, bits: 0x7a68b0, max: 40 },
  watch:  { arch: 'p_watch', tier: 4, r: 1.7, solid: true, xp: 34, coin: 70, grow: 0.9, fx: 0xffc24a, big: true, landmark: '哨塔', bits: 0x7a68b0, glow: { c: 0xff8a2b, r: 6 }, max: 4 },
  idol:   { arch: 'p_king', tier: 6, r: 3.6, size: 1.35, solid: true, xp: 60, coin: 140, grow: 1.6, fx: 0xffc24a, big: true, landmark: '魔王雕像', bits: 0x7a68b0, glow: { c: 0xff3f7a, r: 8 }, max: 3 },
};

// ———————————— 模型 ————————————
const meadow = {
  p_bit: [() => [{ g: ico(0.5, 0), c: 0xb8b8cc, ct: W, p: [0, 0.4, 0], s: [1, 0.85, 1.1], flat: true }], { max: 60, cut: W }], // 通用碎块，靠实例颜色染色
  bush: [() => [
    { g: ico(0.52, 1), c: 0x2a9448, ct: 0x7be35a, p: [0, 0.4, 0], flat: true }, { g: ico(0.38, 1), c: 0x2a9448, ct: 0x9df070, p: [0.42, 0.3, 0.12], flat: true }, { g: ico(0.34, 1), c: 0x2a9448, ct: 0x8ff06a, p: [-0.4, 0.27, -0.1], flat: true },
  ], { max: 60, cut: 0xc8ff9a }],
  p_flower: [() => [[0, 0.1, 0.5, 0xff6fae], [0.36, 0.22, 0.42, 0xffd23c], [-0.34, 0.26, 0.46, 0xffffff], [0.24, -0.3, 0.4, 0xff8a5e], [-0.26, -0.24, 0.5, 0xc58aff]].flatMap(([x, z, h, c]) => [
    { g: box(0.05, h, 0.05), c: 0x2f9e4a, p: [x, h / 2, z] }, { g: cyl(0.2, 0.09, 0.09, 6), c, p: [x, h, z], flat: true }, { g: ico(0.085, 0), c: c === 0xffd23c ? 0xff8a3c : 0xffe45c, p: [x, h + 0.05, z] },
  ]).concat([{ g: cone(0.2, 0.3, 5), c: 0x2f9e4a, ct: 0x7be35a, p: [0.08, 0.12, -0.05], flat: true }]), { max: 40, cut: 0xd8ffb0, shadow: false, outline: false }],
  p_barrel: [() => [
    { g: lathe([[0, 0], [0.34, 0], [0.45, 0.32], [0.45, 0.58], [0.34, 0.9], [0, 0.9]], 10), c: 0xa85f30, ct: 0xe09a58, flat: true },
    { g: cyl(0.445, 0.41, 0.09, 10), c: 0x5b6a98, p: [0, 0.2, 0] }, { g: cyl(0.41, 0.445, 0.09, 10), c: 0x5b6a98, p: [0, 0.7, 0] }, { g: cyl(0.27, 0.27, 0.04, 8), c: 0x8a4a26, p: [0, 0.9, 0] },
  ], { max: 40, cut: 0xffe0a8 }],
  fence: [() => [
    ...[-0.62, 0, 0.62].flatMap((x, i) => [{ g: cb(0.2, 0.86 + (i & 1) * 0.12, 0.17, 0.04), c: 0xa0602f, ct: 0xe0a060, p: [x, 0.44, 0] }, { g: cone(0.15, 0.18, 4), c: 0xe0a060, p: [x, 0.95 + (i & 1) * 0.12, 0], r: [0, Math.PI / 4, 0], flat: true }]),
    { g: cb(1.66, 0.14, 0.1, 0.03), c: 0x8a4f2a, p: [0, 0.62, 0.03], r: [0, 0, 0.04] }, { g: cb(1.66, 0.14, 0.1, 0.03), c: 0x8a4f2a, p: [0, 0.3, 0.03] },
  ], { max: 60, cut: 0xffe0a8 }],
  tree: [() => [
    { g: cyl(0.2, 0.34, 1.8, 7), c: 0x7a4526, ct: 0xa8683a, p: [0, 0.9, 0] },
    { g: ico(1.25, 1), c: 0x1c8a48, ct: 0x5cd24e, p: [0, 2.45, 0], s: [1.04, 0.85, 1], flat: true }, { g: ico(0.95, 1), c: 0x2fae4e, ct: 0xa8f55e, p: [0.22, 3.35, 0.1], flat: true }, { g: ico(0.72, 1), c: 0x269c4a, ct: 0x7be35a, p: [-0.85, 2.15, 0.42], flat: true },
    ...[[0.95, 2.5, 0.72], [-0.35, 2.75, 1.05], [0.7, 3.75, 0.62]].map((p) => ({ g: ico(0.15, 0), c: 0xff4a5e, p })),
  ], { max: 60, cut: 0xffe0a8 }],
  rock: [() => [
    { g: ico(1.2, 1), c: 0x7784a8, ct: 0xc9d3ea, p: [0, 0.72, 0], s: [1.1, 0.95, 1], flat: true }, { g: ico(0.68, 1), c: 0x7784a8, ct: 0xb4bfd9, p: [1, 0.35, 0.35], flat: true }, { g: ico(0.4, 0), c: 0x7784a8, ct: 0xb4bfd9, p: [-0.95, 0.2, 0.72], flat: true },
    { g: ico(0.75, 1), c: 0x4fae4a, ct: 0x9bec5a, p: [-0.2, 1.5, -0.12], s: [1.05, 0.5, 0.95], flat: true },
  ], { max: 40, cut: 0xf0f4ff }],
  hut: [() => [
    { g: cyl(1.85, 2.1, 1.8, 10), c: 0xa86234, ct: 0xe8b06a, p: [0, 0.9, 0], flat: true },
    { g: cone(2.85, 2.0, 10), c: 0xc8323e, ct: 0xf0604a, p: [0, 2.75, 0], flat: true }, { g: cone(1.85, 1.7, 10), c: 0xf0604a, ct: 0xffb06a, p: [0, 3.75, 0], flat: true },
    { g: cyl(2.88, 2.7, 0.2, 10), c: 0xffd27a, p: [0, 1.76, 0], flat: true },
    { g: cb(1.1, 1.45, 0.3, 0.12), c: 0x3a2030, p: [0, 0.7, 1.9] }, { g: cb(1.4, 0.24, 0.4, 0.08), c: 0x7a4526, p: [0, 1.5, 1.95] },
    ...[-1, 1].map((s) => ({ g: cone(0.17, 0.95, 6), c: 0xfff0d0, p: [s * 0.95, 1.95, 1.95], r: [0.5, 0, -s * 0.65], flat: true })),
    { g: ico(0.3, 1), c: 0xfff6e4, p: [0, 1.95, 2.2], s: [1, 0.9, 0.8] }, ...[-0.1, 0.1].map((x) => ({ g: ico(0.07, 0), c: 0x24123f, p: [x, 1.96, 2.43] })),
    { g: cyl(0.07, 0.07, 1.5, 5), c: 0x6b3a20, p: [0, 4.9, 0] }, { g: ext([[0, 0], [1.0, 0.3], [0, 0.62]], 0.06), c: 0xffe14a, p: [0.05, 4.9, 0] },
    ...around(5, (a, i, s, c) => ({ g: cone(0.17, 1.15, 5), c: 0x8a5430, ct: 0xffe0a8, p: [s * 2.35, 0.55, c * 2.35], r: [c * 0.22, 0, -s * 0.22], flat: true }), 0.62),
  ], { max: 12, cut: 0xffe6b8 }],
  p_mill: [() => [
    { g: cyl(2.1, 2.35, 0.7, 12), c: 0x8a93b4, ct: 0xc0c9e4, p: [0, 0.35, 0], flat: true }, { g: cyl(1.35, 1.95, 4.9, 12), c: 0xf0dcb8, ct: 0xfffaf0, p: [0, 3.05, 0], flat: true },
    { g: cyl(1.95, 1.8, 0.2, 12), c: 0xb8743e, p: [0, 3.0, 0] }, ...around(8, (a, i, s, c) => ({ g: box(0.1, 0.5, 0.1), c: 0x8a4f2a, p: [s * 1.82, 3.3, c * 1.82] })), { g: tor(1.82, 0.06, 4, 16), c: 0xd8965a, p: [0, 3.56, 0], r: [Math.PI / 2, 0, 0] },
    { g: cone(1.8, 1.9, 12), c: 0xd83a48, ct: 0xff8a5e, p: [0, 6.4, 0], flat: true }, { g: cyl(1.82, 1.6, 0.22, 12), c: 0xffd27a, p: [0, 5.48, 0] }, { g: ico(0.24, 1), c: 0xffd23c, p: [0, 7.45, 0] },
    { g: cb(0.95, 1.5, 0.3, 0.12), c: 0x8a4a26, p: [0, 1.35, 1.75] }, { g: cb(1.25, 0.26, 0.4, 0.08), c: 0xb8743e, p: [0, 2.15, 1.72] }, { g: ico(0.09, 0), c: 0xffd23c, p: [0.28, 1.35, 1.94] },
    ...[[0, 1.5], [2.1, 1.5], [-2.1, 1.5]].map(([a]) => ({ g: cb(0.55, 0.7, 0.24, 0.1), c: 0x3f8ee8, ct: 0x9fe4ff, p: [Math.sin(a) * 1.47, 4.4, Math.cos(a) * 1.47], r: [0, a, 0] })),
    { g: cyl(0.2, 0.24, 1.0, 8), c: 0x7a4526, p: [0, 5.3, 1.5], r: [Math.PI / 2, 0, 0] },
  ], { max: 4, cut: 0xffe6b8 }],
  p_sail: [() => [
    { g: sph(0.34, 9, 6), c: 0xffd23c, p: [0, 0, 0.1] },
    ...around(4, (a, i) => { const s = Math.sin(a), c = Math.cos(a), px = c, py = -s; return [
      { g: box(0.15, 3.3, 0.12), c: 0x8a4f2a, p: [s * 1.65, c * 1.65, 0], r: [0, 0, -a] },
      { g: cb(0.92, 2.3, 0.08, 0.03), c: i & 1 ? 0xffffff : 0xff6a5e, p: [s * 2.05 + px * 0.48, c * 2.05 + py * 0.48, 0], r: [0, 0, -a] },
    ]; }, 0.4),
  ], { max: 4, cut: 0xffe6b8 }],
};

const forest = {
  p_mini: [() => [[0, 0.05, 0.42, 0.3, 0x3fe0e8, 0xc8ffff], [0.36, 0.24, 0.28, 0.21, 0xff6fc0, 0xffc8ec], [-0.32, 0.2, 0.3, 0.22, 0xffb84a, 0xfff0a0], [0.06, -0.36, 0.24, 0.17, 0x3fe0e8, 0xc8ffff]].flatMap(([x, z, h, r, c, ct]) => [
    { g: cyl(r * 0.3, r * 0.45, h, 5), c: 0xd8c8f8, p: [x, h / 2, z] }, { g: dome(r, 8, 3, 0.52), c, ct, p: [x, h - 0.03, z], s: [1, 0.95, 1] },
  ]), { max: 60, cut: 0xffffff, emissive: 0x1c3a4a }],
  p_fern: [() => around(8, (a, i, s, c) => { const k = i & 1 ? 0.62 : 1; return [{ g: cone(0.2, 1.1 * k, 4), c: 0x1f7f88, ct: 0x7ff6c0, p: [s * 0.36 * k, 0.32 * k, c * 0.36 * k], r: [c * 0.95, a * 0, -s * 0.95], s: [1, 1, 1], flat: true }]; }).concat([{ g: tor(0.13, 0.05, 4, 7, 4.6), c: 0x5fe8c8, p: [0.05, 0.55, 0.05], r: [0, 0.6, 0] }]), { max: 60, cut: 0xd0ffe8 }],
  p_dusk: [() => [
    { g: cyl(0.2, 0.36, 1.5, 7), c: 0x3a2560, ct: 0x7a4fa0, p: [0, 0.75, 0] }, { g: cyl(0.13, 0.19, 1.1, 6), c: 0x7a4fa0, p: [0.18, 1.85, 0], r: [0, 0, -0.35] },
    ...around(4, (a, i, s, c) => ({ g: cone(0.14, 0.75, 5), c: 0x3a2560, p: [s * 0.36, 0.14, c * 0.36], r: [c * 1.2, 0, -s * 1.2], flat: true })),
    { g: ico(1.2, 1), c: 0x4a35b8, ct: 0x9a78ff, p: [0.1, 2.5, 0], s: [1.08, 0.72, 1.04], flat: true }, { g: ico(0.85, 1), c: 0x6a4fd8, ct: 0xd4a4ff, p: [0.35, 3.2, 0.05], s: [1, 0.78, 1], flat: true }, { g: ico(0.62, 1), c: 0x4a35b8, ct: 0xb48aff, p: [-0.85, 2.3, 0.45], s: [1, 0.8, 1], flat: true },
    ...[[0.95, 2.65, 0.85], [-0.2, 2.85, 0.98], [0.75, 3.62, 0.5], [-0.95, 2.72, 0.55], [0.1, 3.75, 0]].map((p) => ({ g: ico(0.14, 0), c: 0xa8fff4, p })),
  ], { max: 50, cut: 0xffc8f8, emissive: 0x0c0820 }],
  p_shroomA: [() => [
    { g: lathe([[0.44, 0], [0.32, 0.4], [0.25, 1.05], [0.34, 1.6]], 10), c: 0xb8a0e8, ct: 0xfff0ff, p: [0, 0, 0] }, { g: cyl(0.27, 0.5, 0.18, 10), c: 0xf4e0ff, p: [0, 1.12, 0], flat: true },
    { g: cyl(1.14, 0.34, 0.3, 16), c: 0xffa0dc, ct: 0xffe0f8, p: [0, 1.58, 0] },
    { g: dome(1.2, 16, 5, 0.5), c: 0xff6ac4, ct: 0xc42f9c, p: [0, 1.7, 0], s: [1, 0.8, 1] },
    ...spots(1.7, 1.2, 0.8, 0xffeaff, [[0.4, 1.25, 0.27], [2.4, 0.95, 0.22], [4.3, 0.9, 0.25], [0.9, 0.5, 0.2], [5.4, 0.45, 0.17], [3.3, 0.42, 0.2], [1.75, 0.3, 0.14]]),
  ], { max: 40, cut: 0xfff0dc, emissive: 0x2a0a2a }],
  p_shroomB: [() => [
    { g: lathe([[0.3, 0], [0.16, 0.5], [0.13, 1.3], [0.34, 1.85], [0.95, 2.16], [1.2, 2.42], [1.14, 2.52], [0.8, 2.36], [0, 2.12]], 13), c: 0x2a6fd0, ct: 0x7ffaf0 },
    { g: tor(1.17, 0.07, 3, 13), c: 0xe0ffff, p: [0, 2.47, 0], r: [Math.PI / 2, 0, 0] },
    { g: lathe([[0.16, 0], [0.08, 0.4], [0.08, 0.7], [0.42, 1.04], [0.46, 1.1], [0, 0.96]], 8), c: 0x2a6fd0, ct: 0x9ffcf4, p: [0.55, 0, 0.35], r: [0.1, 0, -0.18] },
    { g: ico(0.26, 1), c: 0xfff6b0, p: [0, 2.24, 0], s: [1, 0.7, 1] }, ...around(5, (a, i, s, c) => ({ g: ico(0.09, 0), c: 0xffffff, p: [s * 0.62, 2.36, c * 0.62] })),
  ], { max: 30, cut: 0xe8ffff, emissive: 0x06283a }],
  p_moss: [() => [
    { g: ico(1.15, 1), c: 0x4f5a98, ct: 0x9fb0e4, p: [0, 0.72, 0], s: [1.08, 0.92, 1], flat: true }, { g: ico(0.62, 1), c: 0x4f5a98, ct: 0x8a9ad4, p: [-0.95, 0.35, 0.42], flat: true },
    { g: ico(0.95, 1), c: 0x1f8f86, ct: 0x6ff0b0, p: [0.08, 1.34, -0.05], s: [1.05, 0.48, 1], flat: true },
    ...[[0.2, 1.75, 0.15, 0.2, 0x3fe0e8], [0.5, 1.6, -0.1, 0.15, 0xff6fc0], [-0.95, 0.95, 0.42, 0.16, 0xffb84a]].flatMap(([x, y, z, r, c]) => [{ g: cyl(r * 0.4, r * 0.4, 0.28, 5), c: 0xe8d8ff, p: [x, y + 0.08, z] }, { g: dome(r, 8, 3, 0.52), c, ct: W, p: [x, y + 0.2, z] }]),
  ], { max: 24, cut: 0xd8e4ff }],
  p_root: [() => [
    { g: tor(1.55, 0.42, 6, 11, Math.PI), c: 0x5a3a88, ct: 0x9a6ac8, p: [0, 0.1, 0], flat: true }, { g: tor(1.0, 0.27, 5, 9, Math.PI), c: 0x4a2f78, ct: 0x8a5ab8, p: [0.35, 0, 0.62], r: [0.15, 0.7, 0], flat: true }, { g: tor(0.95, 0.24, 5, 9, Math.PI), c: 0x4a2f78, ct: 0x8a5ab8, p: [-0.55, 0, -0.5], r: [-0.1, -0.9, 0], flat: true },
    ...[-1.55, 1.55].map((x) => ({ g: ico(0.62, 1), c: 0x4a2f78, ct: 0x7a4fa8, p: [x, 0.2, 0], s: [1, 0.8, 1], flat: true })),
    { g: ico(0.55, 1), c: 0x1f8f86, ct: 0x6ff0b0, p: [0.1, 1.98, 0], s: [1.7, 0.45, 0.9], flat: true },
    ...[[0.35, 2.05, 0.18, 0.24, 0x3fe0e8], [-0.2, 2.1, 0, 0.18, 0xff6fc0], [-1.35, 0.95, 0.38, 0.2, 0xffb84a], [1.42, 0.75, 0.36, 0.2, 0x3fe0e8]].map(([x, y, z, r, c]) => ({ g: dome(r, 8, 3, 0.6), c, ct: W, p: [x, y + 0.05, z] })),
    ...[[-0.8, 1.62, 0.5], [0.9, 1.52, -0.6]].map(([x, y, rz]) => ({ g: cone(0.13, 0.6, 5), c: 0x9a6ac8, ct: 0xe0b8ff, p: [x, y + 0.2, 0], r: [0.2, 0, rz], flat: true })),
  ], { max: 12, cut: 0xffd0f0 }],
  p_elf: [() => [
    { g: cyl(1.3, 2.1, 4.4, 9), c: 0x4a2f78, ct: 0x9a68b8, p: [0, 2.2, 0], flat: true }, ...around(6, (a, i, s, c) => ({ g: cone(0.6, 2.4, 4), c: 0x4a2f78, ct: 0x7a4fa8, p: [s * 2.0, 0.42, c * 2.0], r: [c * 1.12, 0, -s * 1.12], flat: true }), 0.5),
    { g: cyl(2.75, 2.2, 0.35, 12), c: 0xb8743e, ct: 0xe8a860, p: [0, 4.45, 0], flat: true }, { g: tor(2.62, 0.08, 3, 14), c: 0xffd27a, p: [0, 5.12, 0], r: [Math.PI / 2, 0, 0] }, ...around(7, (a, i, s, c) => ({ g: box(0.13, 0.6, 0.13), c: 0x8a4f2a, p: [s * 2.62, 4.85, c * 2.62] })),
    { g: cyl(1.6, 1.5, 2.0, 10), c: 0xffe8cc, ct: 0xfffaf0, p: [0, 5.55, 0], flat: true },
    { g: cyl(2.65, 1.5, 0.45, 14), c: 0xffb8e4, p: [0, 6.6, 0] }, { g: dome(2.8, 15, 5, 0.5), c: 0xff6ac4, ct: 0xb02a94, p: [0, 6.8, 0], s: [1, 0.72, 1] }, ...spots(6.8, 2.8, 0.72, 0xffeaff, [[0.3, 1.1, 0.55], [2.3, 0.85, 0.45], [4.2, 0.8, 0.5], [1.2, 0.4, 0.38], [5.5, 0.38, 0.4], [3.3, 0.35, 0.36]]),
    { g: cb(0.85, 1.35, 0.25, 0.12), c: 0x8a4a26, p: [0, 5.35, 1.52] }, ...[-1.15, 1.15, 3.14].map((a) => ({ g: cb(0.6, 0.7, 0.24, 0.12), c: 0xffe14a, ct: 0xfff6b0, p: [Math.sin(a) * 1.55, 5.75, Math.cos(a) * 1.55], r: [0, a, 0] })),
    { g: cb(0.8, 1.2, 0.3, 0.14), c: 0xffe14a, ct: 0xfff6b0, p: [0, 1.0, 1.86], r: [-0.18, 0, 0] },
    ...[[-2.45, 1.2], [2.5, 0.9], [1.9, -1.8]].flatMap(([x, z]) => [{ g: box(0.05, 0.6, 0.05), c: 0x3a2560, p: [x, 4.1, z] }, { g: ico(0.3, 0), c: 0xffb84a, ct: 0xfff6b0, p: [x, 3.65, z], flat: true }]),
  ], { max: 5, cut: 0xffd0f0, emissive: 0x180818 }],
};

const TEAL = 0x1fae9f, TEAL2 = 0x5fe8d0, SA = 0xd9783f, SB = 0xffc98a, GOLD = 0xffc82e;
const desert = {
  p_pot: [() => [
    { g: lathe([[0, 0], [0.24, 0], [0.44, 0.3], [0.4, 0.62], [0.19, 0.86], [0.27, 1.0], [0.12, 0.9]], 10), c: 0xc85a30, ct: 0xffa060 }, { g: cyl(0.425, 0.445, 0.13, 10), c: TEAL, p: [0, 0.4, 0] }, { g: cyl(0.375, 0.4, 0.06, 10), c: 0xffe2a8, p: [0, 0.58, 0] },
    ...[-1, 1].map((s) => ({ g: tor(0.14, 0.045, 3, 5, Math.PI * 1.2), c: 0xe87a48, p: [s * 0.32, 0.74, 0], r: [0, 0, s > 0 ? -1.9 : 1.2] })),
    { g: lathe([[0, 0], [0.16, 0], [0.28, 0.2], [0.24, 0.4], [0.13, 0.52], [0.19, 0.6]], 8), c: 0x1f8f8a, ct: 0x7ff0dc, p: [0.55, 0, 0.32] }, { g: cyl(0.272, 0.282, 0.07, 8), c: 0xffe2a8, p: [0.55, 0.24, 0.32] },
  ], { max: 50, cut: 0xffd9a0 }],
  p_cactb: [() => [
    { g: sph(0.55, 9, 6), c: 0x1f8f5a, ct: 0x6fe08a, p: [0, 0.46, 0], s: [1, 0.92, 1], flat: true }, { g: sph(0.32, 8, 5), c: 0x1f8f5a, ct: 0x6fe08a, p: [0.58, 0.24, 0.24], flat: true },
    ...around(5, (a, i, s, c) => ({ g: cone(0.11, 0.24, 4), c: 0xff5aa0, ct: 0xffc0dc, p: [s * 0.13, 1.02, c * 0.13], r: [c * 0.7, 0, -s * 0.7], flat: true })), { g: ico(0.08, 0), c: 0xffe14a, p: [0, 1.04, 0] },
    ...around(6, (a, i, s, c) => ({ g: cone(0.035, 0.2, 3), c: 0xfff6dc, p: [s * 0.52, 0.55 + (i & 1) * 0.2, c * 0.52], r: [c * 1.4, 0, -s * 1.4] })),
  ], { max: 50, cut: 0xe0ffc0 }],
  p_cact: [() => [
    { g: cap(0.38, 1.9, 3, 8), c: 0x1f8f5a, ct: 0x7fea90, p: [0, 1.3, 0], flat: true },
    ...[[1, 1.35, 0.75], [-1, 1.75, 0.55]].flatMap(([s, y, l]) => [{ g: cyl(0.22, 0.22, 0.55, 7), c: 0x2aa566, p: [s * 0.52, y, 0], r: [0, 0, Math.PI / 2] }, { g: cap(0.23, l, 2, 7), c: 0x1f8f5a, ct: 0x7fea90, p: [s * 0.82, y + l * 0.55, 0], flat: true }]),
    ...[[0, 2.66, 0], [0.82, 2.24, 0]].flatMap(([x, y, z]) => [...around(4, (a, i, s, c) => ({ g: cone(0.12, 0.26, 4), c: 0xff5aa0, ct: 0xffc0dc, p: [x + s * 0.12, y, z + c * 0.12], r: [c * 0.8, 0, -s * 0.8], flat: true })), { g: ico(0.09, 0), c: 0xffe14a, p: [x, y + 0.05, z] }]),
    ...around(8, (a, i, s, c) => ({ g: cone(0.035, 0.22, 3), c: 0xfff6dc, p: [s * 0.4, 0.7 + (i % 4) * 0.48, c * 0.4], r: [c * 1.3, 0, -s * 1.3] })),
  ], { max: 30, cut: 0xe0ffc0 }],
  p_dead: [() => [
    { g: cyl(0.16, 0.32, 1.7, 6), c: 0x8a4a3a, ct: 0xc87a58, p: [0.05, 0.85, 0], r: [0, 0, -0.08], flat: true }, { g: cyl(0.07, 0.17, 1.4, 5), c: 0xc87a58, ct: 0xf0b088, p: [-0.28, 2.15, 0.05], r: [0.05, 0, 0.5], flat: true }, { g: cyl(0.05, 0.14, 1.2, 5), c: 0xc87a58, ct: 0xf0b088, p: [0.55, 2.0, 0.1], r: [0.2, 0, -0.85], flat: true },
    { g: cone(0.09, 0.9, 5), c: 0xe09a70, ct: 0xffd0a8, p: [-0.95, 2.95, 0.1], r: [0, 0, 0.9], flat: true }, { g: cone(0.08, 0.8, 5), c: 0xe09a70, ct: 0xffd0a8, p: [-0.35, 3.1, -0.05], r: [-0.25, 0, -0.15], flat: true }, { g: cone(0.08, 0.85, 5), c: 0xe09a70, ct: 0xffd0a8, p: [1.12, 2.7, 0.28], r: [0.3, 0, -0.35], flat: true }, { g: cone(0.08, 0.7, 5), c: 0xc87a58, ct: 0xffd0a8, p: [0.4, 1.35, 0.42], r: [1.0, 0, -0.3], flat: true },
    ...around(4, (a, i, s, c) => ({ g: cone(0.13, 0.7, 4), c: 0x8a4a3a, p: [s * 0.34, 0.1, c * 0.34], r: [c * 1.25, 0, -s * 1.25], flat: true })),
  ], { max: 30, cut: 0xffe0b0 }],
  p_mesa: [() => [
    { g: cyl(1.12, 1.3, 0.5, 9), c: 0xb85a38, ct: SA, p: [0, 0.25, 0], flat: true }, { g: cyl(1.12, 1.02, 0.26, 9), c: SB, p: [0.05, 0.62, 0], r: [0, 0.3, 0], flat: true }, { g: cyl(0.94, 1.1, 0.5, 9), c: SA, ct: 0xf09a5a, p: [0.05, 0.98, 0.02], r: [0, 0.6, 0], flat: true },
    { g: cyl(0.98, 0.88, 0.2, 9), c: SB, p: [-0.05, 1.32, 0], r: [0, 0.1, 0], flat: true }, { g: cyl(0.62, 0.86, 0.42, 9), c: 0xf09a5a, ct: 0xffd9a0, p: [-0.08, 1.62, -0.02], r: [0, 0.5, 0], flat: true },
    { g: ico(0.5, 1), c: 0xb85a38, ct: 0xf09a5a, p: [1.05, 0.28, 0.6], s: [1, 0.8, 1], flat: true }, { g: ico(0.3, 0), c: 0xb85a38, ct: 0xf09a5a, p: [-1.15, 0.16, 0.55], flat: true },
  ], { max: 30, cut: 0xfff0cc }],
  p_wall: [() => [
    { g: cb(3.4, 0.36, 1.15, 0.1), c: 0xb8683c, ct: SA, p: [0, 0.18, 0] }, ...[[-1.25, 2.5, 0.8], [-0.45, 2.15, 0.76], [0.38, 1.45, 0.8], [1.18, 1.0, 0.76]].map(([x, h, w]) => ({ g: cb(w, h, 0.82, 0.09), c: 0xe08a4a, ct: SB, p: [x, 0.3 + h / 2, 0] })),
    ...[1, -1].map((s) => ({ g: cb(1.6, 0.34, 0.08, 0.03), c: TEAL, ct: TEAL2, p: [-0.85, 1.75, s * 0.43] })), ...[-1.35, -0.85, -0.35].map((x) => ({ g: ico(0.12, 0), c: GOLD, p: [x, 1.75, 0.48] })),
    { g: cb(0.98, 0.28, 1.0, 0.08), c: 0xffe0b0, p: [-1.22, 2.9, 0], r: [0, 0, 0.05] }, { g: cb(0.6, 0.42, 0.55, 0.1), c: SB, p: [1.15, 0.5, 0.78], r: [0, 0.6, 0.2] }, { g: cb(0.42, 0.34, 0.42, 0.08), c: SB, p: [0.4, 0.45, 0.85], r: [0.2, 0.2, 0] },
  ], { max: 20, cut: 0xfff0cc }],
  p_col: [() => [
    { g: cb(1.9, 0.42, 1.9, 0.1), c: 0xc8784a, ct: SB, p: [0, 0.21, 0] }, { g: cyl(0.82, 0.92, 0.3, 12), c: 0xffe0b0, p: [0, 0.56, 0] }, { g: cyl(0.58, 0.72, 4.8, 9), c: 0xe89a5e, ct: 0xffe2b8, p: [0, 3.0, 0], flat: true },
    { g: cyl(0.75, 0.75, 0.3, 12), c: TEAL, p: [0, 1.25, 0] }, { g: cyl(0.69, 0.69, 0.3, 12), c: TEAL, p: [0, 4.75, 0] }, { g: cyl(0.72, 0.72, 0.12, 12), c: GOLD, p: [0, 4.98, 0] },
    { g: cyl(1.12, 0.62, 0.72, 8), c: TEAL, ct: TEAL2, p: [0, 5.4, 0], flat: true }, { g: cb(2.05, 0.42, 2.05, 0.1), c: SB, ct: 0xfff0d0, p: [0, 5.95, 0] }, { g: cb(1.0, 0.4, 0.9, 0.12), c: 0xe89a5e, ct: SB, p: [-0.35, 6.3, -0.3], r: [0, 0.3, 0.08] },
  ], { max: 16, cut: 0xfff0cc }],
  p_obel: [() => [
    { g: cb(3.3, 0.5, 3.3, 0.12), c: 0xc8784a, ct: SA, p: [0, 0.25, 0] }, { g: cb(2.6, 0.55, 2.6, 0.12), c: 0xe08a4a, ct: SB, p: [0, 0.75, 0] }, { g: cyl(0.86, 1.32, 7.4, 4), c: 0xe89a5e, ct: 0xffe2b8, p: [0, 4.7, 0], r: [0, Math.PI / 4, 0], flat: true },
    { g: cyl(1.14, 1.2, 0.34, 4), c: TEAL, ct: TEAL2, p: [0, 2.6, 0], r: [0, Math.PI / 4, 0], flat: true }, { g: cyl(0.98, 1.02, 0.3, 4), c: TEAL, ct: TEAL2, p: [0, 7.4, 0], r: [0, Math.PI / 4, 0], flat: true },
    { g: cone(0.95, 1.5, 4), c: 0xffb01e, ct: 0xfff0a0, p: [0, 9.1, 0], r: [0, Math.PI / 4, 0], flat: true },
    // 四面发光的青绿符文
    ...around(4, (a, i, s, c) => [[3.5, 0.5, 0.14], [4.15, 0.16, 0.5], [4.9, 0.44, 0.14], [5.4, 0.14, 0.42], [6.1, 0.38, 0.38]].map(([y, w, h]) => { const d = 0.94 - (y - 1) * 0.044; return { g: box(w, h, 0.08), c: 0x2fd8c4, ct: 0xb8fff0, p: [s * d, y, c * d], r: [0, a, 0] }; })),
    ...around(4, (a, i, s, c) => ({ g: ico(0.28, 0), c: GOLD, ct: 0xfff0a0, p: [s * 1.62, 1.12, c * 1.62] }), Math.PI / 4),
  ], { max: 4, cut: 0xfff0cc }],
  p_sphinx: [() => [
    { g: cb(4.8, 0.6, 6.6, 0.15), c: 0xb8683c, ct: SA, p: [0, 0.3, -0.2] }, { g: cb(4.84, 0.18, 6.64, 0.05), c: TEAL, p: [0, 0.42, -0.2] },
    { g: cb(2.6, 1.7, 4.2, 0.5), c: 0xe08a4a, ct: SB, p: [0, 1.4, -0.9] }, ...[-1, 1].map((s) => ({ g: sph(1.0, 8, 5), c: 0xe08a4a, ct: SB, p: [s * 1.15, 1.25, -2.1], s: [0.75, 0.95, 1.1] })), ...[-1, 1].map((s) => ({ g: cb(0.85, 0.72, 2.6, 0.2), c: 0xe89a5e, ct: 0xffdca8, p: [s * 0.95, 0.95, 1.7] })),
    ...[-1, 1].flatMap((s) => [-0.14, 0.14].map((o) => ({ g: box(0.07, 0.4, 0.1), c: 0xb8683c, p: [s * 0.95 + o, 0.9, 2.98] }))),
    // 头巾：青金条纹
    { g: ext([[-0.95, 1.1], [0.95, 1.1], [1.75, -1.25], [0.95, -1.5], [-0.95, -1.5], [-1.75, -1.25]], 0.8, 0.14), c: GOLD, p: [0, 3.75, 0.55] }, ...[0.55, 0, -0.55, -1.1].map((y, i) => ({ g: cb(2.35 + i * 0.46, 0.24, 1.14, 0.06), c: TEAL, p: [0, 3.7 + y, 0.55] })), { g: dome(1.12, 10, 3, 0.5), c: GOLD, ct: 0xffe88a, p: [0, 4.75, 0.55], s: [1, 0.55, 0.62] },
    { g: sph(1.05, 12, 7), c: 0xf0a868, ct: 0xffdfae, p: [0, 3.75, 0.95], s: [0.98, 0.98, 0.8] }, ...[-1, 1].map((s) => ({ g: cone(0.32, 0.6, 4), c: SB, ct: 0xffe8c0, p: [s * 0.75, 5.15, 0.6], r: [0, 0, -s * 0.25], flat: true })),
    ...[-0.38, 0.38].flatMap((x) => [{ g: sph(0.17, 6, 4), c: 0x24123f, p: [x, 3.86, 1.72], s: [1.1, 0.75, 0.5] }, { g: box(0.5, 0.09, 0.1), c: TEAL, p: [x * 1.15, 4.1, 1.72], r: [0, 0, x > 0 ? 0.12 : -0.12] }]), { g: cone(0.12, 0.2, 4), c: SA, p: [0, 3.62, 1.84], r: [Math.PI, 0, 0], flat: true }, { g: tor(0.16, 0.05, 3, 5, Math.PI), c: 0x7a3a2a, p: [0, 3.42, 1.76], r: [0, 0, Math.PI] }, { g: cb(0.34, 0.75, 0.3, 0.08), c: TEAL, ct: TEAL2, p: [0, 2.6, 1.6] },
    { g: ico(0.2, 0), c: 0xff5a6e, p: [0, 4.8, 1.42] },
  ], { max: 4, cut: 0xfff0cc }],
};

const SW = 0x3f4f9e, SW2 = 0x9db4f8, SNOW = 0xf4faff, RUNE = 0x5cf0ff;
const crystal = (x, z, h, r, rx, rz, c, ct) => ({ g: lathe([[0, 0], [r * 0.8, 0], [r, h * 0.62], [0, h]], 5), c, ct, p: [x, 0, z], r: [rx, x * 3 + z, rz], flat: true });
const ice = {
  p_ice: [() => [
    crystal(0, 0, 1.25, 0.25, 0.05, -0.04, 0x4a9cf0, 0xeaffff), crystal(0.3, 0.1, 0.85, 0.2, 0.1, -0.42, 0x5ab0ff, 0xe0ffff), crystal(-0.27, 0.14, 0.75, 0.19, 0.2, 0.4, 0xff9ad0, 0xfff0fa), crystal(0.05, 0.34, 0.55, 0.16, 0.6, -0.05, 0x5ab0ff, 0xe0ffff), crystal(-0.06, -0.3, 0.8, 0.18, -0.4, 0.08, 0x4a9cf0, 0xeaffff),
    { g: ico(0.48, 1), c: 0xb8d4fa, ct: SNOW, p: [0, 0.02, 0.03], s: [1.15, 0.32, 1.05] },
  ], { max: 60, cut: 0xffffff }],
  p_grave: [() => [
    { g: ext([[-0.36, 0], [0.36, 0], [0.36, 0.68], [0.2, 0.92], [-0.2, 0.92], [-0.36, 0.68]], 0.16, 0.04), c: SW, ct: SW2, p: [0, 0.05, 0], r: [-0.06, 0, 0.05] }, { g: ico(0.4, 1), c: 0xd8e8ff, ct: W, p: [-0.05, 0.95, 0], s: [0.95, 0.34, 0.5] },
    { g: box(0.09, 0.42, 0.08), c: RUNE, p: [0, 0.48, 0.14] }, { g: box(0.3, 0.08, 0.08), c: RUNE, p: [0, 0.62, 0.14] }, { g: ico(0.6, 1), c: 0xb8d4fa, ct: SNOW, p: [0, 0.02, 0.1], s: [1.1, 0.26, 0.8] },
  ], { max: 40, cut: 0xb0faff }],
  p_pine: [() => [
    { g: cyl(0.18, 0.28, 0.9, 6), c: 0x6a4460, ct: 0x9a6a80, p: [0, 0.4, 0] },
    ...[[1.35, 1.35, 1.25], [1.08, 1.25, 2.15], [0.76, 1.15, 3.0]].flatMap(([r, h, y], i) => [{ g: cone(r, h, 9), c: 0x1f5f8a, ct: 0x4fb0c4, p: [0, y, 0], r: [0, i * 0.5, 0], flat: true }, { g: cone(r * 0.72, h * 0.72, 9), c: 0xc4dcff, ct: W, p: [0, y + h * 0.2, 0], r: [0, i * 0.5 + 0.35, 0], flat: true }]),
    { g: ico(0.75, 1), c: 0xb8d4fa, ct: SNOW, p: [0, 0.0, 0], s: [1.1, 0.24, 1.1] },
  ], { max: 50, cut: 0xffe0f0 }],
  // 石剑：剑尖入土，护手与剑柄朝天。高约 3.1
  p_sw: [() => [
    { g: cyl(0.42, 0.26, 2.0, 4), c: SW, ct: SW2, p: [0, 1.0, 0], s: [1, 1, 0.34], flat: true }, ...[1, -1].map((s) => ({ g: box(0.09, 1.5, 0.05), c: 0x3fdcff, ct: 0xe0ffff, p: [0, 1.15, s * 0.125] })),
    { g: cb(1.35, 0.22, 0.34, 0.07), c: 0x2f3c84, ct: 0x7088dc, p: [0, 2.08, 0] }, ...[-1, 1].map((s) => ({ g: ico(0.2, 0), c: 0x4a5cb4, ct: SW2, p: [s * 0.7, 2.08, 0], flat: true })), { g: ico(0.17, 0), c: 0xff8ac8, ct: 0xffe0f0, p: [0, 2.08, 0.19] },
    { g: cyl(0.1, 0.12, 0.7, 6), c: 0x4a2a6a, ct: 0x8a5ab0, p: [0, 2.5, 0] }, { g: ico(0.2, 0), c: 0x4a5cb4, ct: SW2, p: [0, 2.95, 0], flat: true },
    { g: ico(0.36, 1), c: 0xd8e8ff, ct: W, p: [-0.36, 2.22, 0], s: [1, 0.34, 0.55] }, { g: ico(0.24, 0), c: W, p: [0.45, 2.2, 0], s: [1, 0.35, 0.7] },
    { g: ico(0.75, 1), c: 0xb8d4fa, ct: SNOW, p: [0, 0, 0], s: [1.05, 0.3, 0.85] },
  ], { max: 36, cut: 0xa8f8ff }],
  // 巨型石剑：翼形护手、环首
  p_swb: [() => [
    { g: ext([[-0.24, 0], [0.24, 0], [0.42, 0.5], [0.36, 1.1], [0.46, 1.75], [0.34, 2.0], [-0.34, 2.0], [-0.46, 1.75], [-0.36, 1.1], [-0.42, 0.5]], 0.12, 0.06), c: SW, ct: SW2, p: [0, 0, 0] },
    ...[1, -1].flatMap((s) => [{ g: box(0.12, 1.55, 0.05), c: 0x3fdcff, ct: 0xe0ffff, p: [0, 1.1, s * 0.125] }, { g: ico(0.13, 0), c: RUNE, ct: W, p: [0, 1.78, s * 0.12], s: [1, 1.4, 0.5] }]),
    ...[-1, 1].flatMap((s) => [{ g: ext(side(s, [[0, -0.3], [0.5, -0.26], [0.86, 0.02], [1.0, 0.42], [0.55, -0.02], [0, -0.12]]), 0.2, 0.05), c: 0x2f3c84, ct: 0x7088dc, p: [0, 2.22, 0] }]),
    { g: cb(0.5, 0.42, 0.42, 0.1), c: 0x4a5cb4, ct: SW2, p: [0, 2.12, 0] }, { g: ico(0.19, 0), c: 0xff8ac8, ct: 0xffe0f0, p: [0, 2.14, 0.22] }, { g: ico(0.19, 0), c: 0xff8ac8, ct: 0xffe0f0, p: [0, 2.14, -0.22] },
    { g: cyl(0.1, 0.13, 0.62, 6), c: 0x4a2a6a, ct: 0x8a5ab0, p: [0, 2.6, 0] }, { g: tor(0.17, 0.07, 4, 9), c: 0x4a5cb4, ct: SW2, p: [0, 3.05, 0] },
    { g: ico(0.4, 1), c: 0xd8e8ff, ct: W, p: [0.42, 2.27, 0], r: [0, 0, 0.32], s: [1, 0.24, 0.42] }, { g: ico(0.4, 1), c: 0xd8e8ff, ct: W, p: [-0.48, 2.3, 0], r: [0, 0, -0.45], s: [0.9, 0.24, 0.4] },
    { g: ico(0.62, 1), c: 0xb8d4fa, ct: SNOW, p: [0, 0, 0], s: [1.1, 0.26, 0.85] }, ...[[0.55, 0.2, 0.2], [-0.5, 0.3, 0.16], [0.15, 0.48, 0.15]].map(([x, z, r]) => ({ g: ico(r, 0), c: SW, ct: SW2, p: [x, 0.08, z], flat: true })),
  ], { max: 14, cut: 0xa8f8ff }],
  p_icew: [() => [
    ...[[-1.3, 1.9, 0.9, 0.12, 0.1], [-0.55, 2.9, 1.0, -0.05, -0.12], [0.3, 2.3, 0.95, 0.07, 0.08], [1.1, 2.7, 0.9, -0.1, -0.08], [1.7, 1.3, 0.7, -0.25, 0.1]].map(([x, h, w, rz, z], i) => ({ g: ext([[-w / 2, 0], [w / 2, 0], [w * 0.42, h * 0.8], [w * (i & 1 ? 0.12 : -0.15), h], [-w * 0.42, h * 0.72]], 0.6, 0.08), c: 0x4a9cf0, ct: i === 2 ? 0xffd0ec : 0xe8ffff, p: [x, 0, z], r: [0, rz * 2, rz] })),
    { g: ico(1.3, 1), c: 0xb8d4fa, ct: SNOW, p: [0, 0, 0.1], s: [1.75, 0.26, 0.8] }, crystal(-0.9, 0.62, 1.0, 0.22, 0.4, 0.1, 0x5ab0ff, 0xf0ffff), crystal(0.75, 0.66, 0.8, 0.2, 0.5, -0.2, 0xff9ad0, 0xfff0fa),
  ], { max: 14, cut: 0xffffff }],
  p_tomb: [() => [
    { g: cb(4.4, 0.55, 3.2, 0.15), c: 0x36448e, ct: 0x6a7ecc, p: [0, 0.27, 0] }, { g: cb(3.5, 0.5, 2.4, 0.12), c: 0x46549e, ct: 0x8a9ee8, p: [0, 0.78, 0] },
    { g: ext([[-1.25, 0], [1.25, 0], [1.35, 3.9], [0.95, 4.7], [0, 5.15], [-0.95, 4.7], [-1.35, 3.9]], 0.6, 0.12), c: SW, ct: SW2, p: [0, 1.0, 0] },
    // 碑心：发光剑纹
    ...[1, -1].flatMap((s) => [{ g: ext([[-0.2, 0.3], [0, 0], [0.2, 0.3], [0.2, 2.3], [-0.2, 2.3]], 0.1), c: 0x3fc8ff, ct: 0xd8ffff, p: [0, 1.7, s * 0.42] }, { g: cb(1.3, 0.24, 0.12, 0.04), c: 0xb8fcff, p: [0, 4.1, s * 0.42] }, { g: box(0.18, 0.6, 0.1), c: 0xb8fcff, p: [0, 4.5, s * 0.42] }]),
    { g: ico(1.3, 1), c: 0xd8e8ff, ct: W, p: [0, 6.0, 0], s: [0.95, 0.32, 0.5] },
    ...[-1, 1].flatMap((s) => [{ g: cyl(0.34, 0.2, 3.3, 4), c: 0x36448e, ct: 0x9db4f8, p: [s * 1.5, 2.45, 0.85], r: [0.12, 0, s * -0.42], s: [1, 1, 0.36], flat: true }, { g: cb(1.2, 0.2, 0.3, 0.06), c: 0xff8ac8, ct: 0xffd0ea, p: [s * 2.2, 4.0, 1.05], r: [0.12, 0, s * -0.42] }, { g: cyl(0.09, 0.09, 0.8, 6), c: 0x4a4a8a, p: [s * 2.4, 4.45, 1.1], r: [0.12, 0, s * -0.42] }, { g: ico(0.18, 0), c: SW2, p: [s * 2.58, 4.88, 1.15] }]),
    ...[[-1.9, 0.62, 1.35, 0.55], [1.7, 0.58, -1.2, 0.7], [0.3, 1.05, 1.25, 0.5], [-1.5, 0.6, -1.3, 0.6]].map(([x, y, z, r]) => ({ g: ico(r, 1), c: 0xb8d4fa, ct: SNOW, p: [x, y, z], s: [1.3, 0.35, 0.8] })),
  ], { max: 5, cut: 0xa8f8ff }],
};

const DK = 0x3c2c6c, DK2 = 0x7a66b8, IR = 0x261c48, RED = 0xc8244e, RED2 = 0xff6a7a, LIT = 0xffb82e, LIT2 = 0xfff0a0;
const castle = {
  p_thorn: [() => [
    { g: ico(0.46, 1), c: 0x3a1c5c, ct: 0x9a4ab8, p: [0, 0.22, 0], s: [1.15, 0.75, 1.1], flat: true },
    ...[[0.6, 0, 0, 0.3], [0.52, 0.12, 0.1, 1.5]].map(([R, x, z, ry]) => ({ g: tor(R, 0.075, 3, 7, Math.PI), c: 0x5a2a7c, ct: 0xc06ad8, p: [x, 0.04, z], r: [0, ry, 0], flat: true })),
    ...around(7, (a, i, s, c) => ({ g: cone(0.09, 0.42, 4), c: 0x9a4ab8, ct: 0xffc8ee, p: [s * 0.5, 0.36, c * 0.5], r: [c * 1.0, 0, -s * 1.0], flat: true })),
    ...[[0.05, 0.66, 0.12, 0.2], [0.4, 0.45, 0.28, 0.15], [-0.4, 0.46, -0.05, 0.16]].flatMap(([x, y, z, r]) => [{ g: cyl(r * 1.25, r * 0.5, r, 6), c: 0xb01440, ct: 0xff4a6e, p: [x, y, z], flat: true }, { g: ico(r * 0.62, 0), c: 0xff8a9e, ct: 0xffc8d0, p: [x, y + r * 0.5, z] }]),
  ], { max: 50, cut: 0xffa0c8 }],
  p_braz: [() => [
    { g: cyl(0.5, 0.62, 0.22, 8), c: IR, ct: 0x5a4890, p: [0, 0.11, 0], flat: true }, { g: cyl(0.14, 0.2, 1.05, 7), c: IR, ct: 0x5a4890, p: [0, 0.7, 0] }, { g: lathe([[0.12, 0], [0.42, 0.18], [0.62, 0.52], [0.68, 0.56], [0.55, 0.5], [0, 0.44]], 10), c: IR, ct: 0x6a58a4, p: [0, 1.12, 0], flat: true }, { g: tor(0.64, 0.06, 4, 10), c: GOLD, p: [0, 1.66, 0], r: [Math.PI / 2, 0, 0] },
    ...around(3, (a, i, s, c) => ({ g: cone(0.1, 0.6, 5), c: GOLD, ct: 0xfff0a0, p: [s * 0.72, 1.8, c * 0.72], r: [c * 0.3, 0, -s * 0.3], flat: true })), ...flame(1.6, 1.05),
  ], { max: 20, cut: 0xffe07a, emissive: 0x1c0c08 }],
  p_iron: [() => [
    ...[-0.84, -0.42, 0, 0.42, 0.84].flatMap((x, i) => { const h = i === 2 ? 2.3 : i & 1 ? 2.05 : 1.85; return [{ g: cyl(0.065, 0.065, h, 5), c: IR, ct: 0x6a58a4, p: [x, h / 2, 0] }, { g: cone(0.14, 0.4, 4), c: GOLD, ct: 0xfff0a0, p: [x, h + 0.15, 0], flat: true }]; }),
    { g: cb(2.2, 0.13, 0.13, 0.03), c: 0x4a3a80, p: [0, 1.5, 0] }, { g: cb(2.2, 0.13, 0.13, 0.03), c: 0x4a3a80, p: [0, 0.4, 0] }, { g: tor(0.24, 0.045, 4, 8), c: GOLD, p: [0, 1.12, 0] }, { g: ico(0.12, 0), c: 0xff3f6a, p: [0, 1.12, 0.02] },
    ...[-1.2, 1.2].flatMap((x) => [{ g: cb(0.4, 1.9, 0.4, 0.08), c: DK, ct: DK2, p: [x, 0.95, 0] }, { g: ico(0.24, 0), c: DK2, ct: 0xb0a0e8, p: [x, 2.06, 0], flat: true }]),
  ], { max: 30, cut: 0xffc24a }],
  p_spike: [() => [
    ...[[0, 0, 2.7, 0.42, 0.06, -0.08], [0.6, 0.18, 1.9, 0.33, 0.12, -0.5], [-0.55, 0.24, 1.7, 0.32, 0.2, 0.48], [0.1, 0.62, 1.2, 0.27, 0.62, 0], [-0.12, -0.55, 1.75, 0.31, -0.45, 0.1]].map(([x, z, h, r, rx, rz]) => ({ g: lathe([[0, 0], [r, 0], [r * 0.82, h * 0.4], [r * 0.4, h * 0.78], [0, h]], 6), c: 0x2e1f5a, ct: 0xff5a92, p: [x, 0, z], r: [rx, x + z, rz], flat: true })),
    { g: ico(0.85, 1), c: 0x3c2c6c, ct: 0x6a58a4, p: [0, 0.02, 0.05], s: [1.15, 0.3, 1.05], flat: true },
  ], { max: 30, cut: 0xffd07a }],
  p_garg: [() => [
    { g: cb(1.75, 0.4, 1.75, 0.1), c: DK, ct: DK2, p: [0, 0.2, 0] }, { g: cb(1.25, 1.1, 1.25, 0.12), c: DK, ct: DK2, p: [0, 0.9, 0] }, { g: cb(1.55, 0.26, 1.55, 0.08), c: 0x9a88d8, p: [0, 1.52, 0] }, { g: ico(0.2, 0), c: 0xff3f6a, ct: 0xffa0b8, p: [0, 0.95, 0.66] },
    { g: sph(0.55, 10, 7), c: 0x7a68b0, ct: 0xb0a0e8, p: [0, 2.05, -0.08], s: [1, 1, 0.9] }, { g: sph(0.46, 11, 8), c: 0x8a78c4, ct: 0xc4b4f8, p: [0, 2.72, 0.12], s: [1.1, 0.92, 1] },
    ...[-1, 1].flatMap((s) => [{ g: cone(0.13, 0.62, 5), c: 0x9a88d8, ct: 0xffe0b0, p: [s * 0.34, 3.2, 0.05], r: [-0.15, 0, -s * 0.45], flat: true }, { g: ext(side(s, [[0, 0], [0.4, -0.4], [0.65, 0], [1.05, -0.1], [1.0, 0.35], [1.25, 0.85], [0.55, 0.75]]), 0.08, 0.03), c: 0x6a58a4, ct: 0xa494e0, p: [s * 0.3, 2.1, -0.35], r: [0, s * 0.35, 0] }, { g: sph(0.1, 7, 5), c: LIT, p: [s * 0.17, 2.76, 0.54], s: [1.1, 0.7, 0.5] }, { g: cb(0.26, 0.5, 0.4, 0.08), c: 0x8a78c4, p: [s * 0.32, 1.85, 0.38] }]),
    { g: cone(0.06, 0.16, 4), c: W, p: [-0.12, 2.5, 0.53], r: [Math.PI, 0, 0] }, { g: cone(0.06, 0.16, 4), c: W, p: [0.12, 2.5, 0.53], r: [Math.PI, 0, 0] },
  ], { max: 12, cut: 0xffc24a }],
  p_tower: [() => [
    { g: cyl(1.75, 1.95, 0.7, 10), c: DK, ct: DK2, p: [0, 0.35, 0], flat: true }, { g: cyl(1.35, 1.6, 4.8, 10), c: 0x4a3a80, ct: 0x9484d0, p: [0, 3.0, 0], flat: true }, { g: cyl(1.5, 1.55, 0.22, 10), c: 0xa090dc, p: [0, 2.4, 0], flat: true },
    { g: cyl(1.85, 1.35, 0.6, 10), c: 0x6a58a4, ct: 0xa090dc, p: [0, 5.55, 0], flat: true }, ...around(7, (a, i, s, c) => ({ g: cb(0.5, 0.5, 0.34, 0.06), c: 0x9484d0, p: [s * 1.68, 6.05, c * 1.68], r: [0, a, 0] })),
    { g: cone(1.72, 3.2, 10), c: 0x9a1c4a, ct: 0xff5a6e, p: [0, 7.4, 0], flat: true }, { g: cyl(0.05, 0.05, 0.9, 4), c: IR, p: [0, 9.3, 0] }, { g: ext([[0, 0], [0.8, 0.2], [0, 0.45]], 0.05), c: GOLD, p: [0.03, 9.3, 0] },
    ...[[0, 3.9], [2.2, 3.3], [4.1, 3.9], [0.2, 1.4]].map(([a, y]) => { const r = 1.62 - y * 0.05; return { g: ext([[-0.2, -0.35], [0.2, -0.35], [0.2, 0.15], [0, 0.42], [-0.2, 0.15]], 0.18, 0.03), c: LIT, ct: LIT2, p: [Math.sin(a) * r, y, Math.cos(a) * r], r: [0, a, 0] }; }),
  ], { max: 8, cut: 0xffc24a }],
  p_ramp: [() => [
    { g: cb(4.9, 0.6, 2.3, 0.15), c: DK, ct: 0x5a4a94, p: [0, 0.3, 0] }, { g: cb(4.7, 3.4, 1.7, 0.12), c: 0x4a3a80, ct: 0x8a78c4, p: [0, 2.1, 0] }, { g: cb(4.9, 0.34, 2.1, 0.08), c: 0xa090dc, p: [0, 3.85, 0] },
    ...[1, -1].flatMap((s) => [-1.85, -0.62, 0.62, 1.85].map((x) => ({ g: cb(0.78, 0.8, 0.45, 0.08), c: 0x7a68b0, ct: 0xb0a0e8, p: [x, 4.35, s * 0.8] }))),
    ...[1, -1].flatMap((s) => [{ g: ext([[-0.62, 0], [0, -0.5], [0.62, 0], [0.62, 2.5], [-0.62, 2.5]], 0.1), c: RED, ct: RED2, p: [0, 1.15, s * 0.93] }, { g: cb(1.4, 0.16, 0.14, 0.04), c: GOLD, p: [0, 3.6, s * 0.95] }, { g: ext([[0, -0.5], [0.4, 0], [0, 0.5], [-0.4, 0]], 0.08), c: GOLD, p: [0, 2.35, s * 1.0] }, ...[-1.6, 1.6].map((x) => ({ g: cb(0.26, 0.95, 0.12, 0.05), c: LIT, ct: LIT2, p: [x, 2.4, s * 0.84] }))]),
  ], { max: 10, cut: 0xffc24a }],
  p_watch: [() => [
    { g: cb(3.0, 0.6, 3.0, 0.15), c: DK, ct: DK2, p: [0, 0.3, 0] }, ...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => ({ g: cyl(0.16, 0.24, 6.6, 6), c: IR, ct: 0x7a68b0, p: [x * 0.92, 3.7, z * 0.92], r: [-z * 0.05, 0, x * 0.05], flat: true })),
    ...[1.9, 3.6, 5.2].map((y) => ({ g: cb(2.3 - y * 0.08, 0.2, 2.3 - y * 0.08, 0.06), c: 0x5a4890, ct: 0x8a78c4, p: [0, y, 0] })), { g: cyl(1.7, 1.15, 0.5, 8), c: 0x4a3a80, ct: 0x9484d0, p: [0, 6.95, 0], flat: true }, ...around(8, (a, i, s, c) => ({ g: cone(0.17, 0.75, 4), c: GOLD, ct: 0xfff0a0, p: [s * 1.55, 7.5, c * 1.55], r: [c * 0.35, 0, -s * 0.35], flat: true })),
    ...flame(7.1, 2.1),
    // 瞪着你的巨眼
    { g: sph(0.72, 12, 8), c: 0xfff0dc, p: [0, 4.4, 1.05], s: [1.15, 0.9, 0.6] }, { g: sph(0.36, 10, 7), c: 0xff3f6a, p: [0, 4.38, 1.42], s: [1, 1, 0.5] }, { g: sph(0.17, 8, 5), c: 0x24123f, p: [0, 4.38, 1.6], s: [0.6, 1.3, 0.4] }, { g: cb(1.9, 0.3, 0.5, 0.1), c: DK, p: [0, 5.02, 1.2], r: [0.3, 0, 0] },
    { g: ext([[-0.5, 0], [0, -0.45], [0.5, 0], [0.5, 1.6], [-0.5, 1.6]], 0.08), c: RED, ct: RED2, p: [0, 1.95, 1.16] },
  ], { max: 4, cut: 0xffc24a, emissive: 0x100810 }],
  p_king: [() => [
    { g: cyl(3.1, 3.4, 0.7, 8), c: DK, ct: 0x5a4a94, p: [0, 0.35, 0], flat: true }, { g: cyl(2.45, 2.7, 0.9, 8), c: 0x4a3a80, ct: DK2, p: [0, 1.1, 0], flat: true }, { g: cyl(2.55, 2.5, 0.2, 8), c: GOLD, p: [0, 1.58, 0], flat: true },
    // 披风 + 长袍
    { g: ext([[-1.9, 0], [1.9, 0], [1.5, 4.6], [-1.5, 4.6]], 0.3, 0.1), c: RED, ct: RED2, p: [0, 1.65, -0.85], r: [0.1, 0, 0] },
    { g: lathe([[1.75, 0], [1.4, 1.3], [1.1, 2.9], [1.3, 3.9], [0.85, 4.5]], 9), c: 0x4a3a80, ct: 0xa494e0, p: [0, 1.65, 0.1], flat: true }, { g: ext([[-0.5, 0], [0.5, 0], [0.36, 2.7], [-0.36, 2.7]], 0.2, 0.05), c: GOLD, ct: 0xffe88a, p: [0, 1.75, 1.6], r: [-0.22, 0, 0] },
    ...[-1, 1].flatMap((s) => [{ g: sph(0.85, 8, 4), c: 0x6a58a4, ct: 0xb0a0e8, p: [s * 1.5, 5.75, 0.1], s: [1, 0.8, 1] }, { g: cone(0.3, 1.2, 5), c: 0x9484d0, ct: 0xffe0b0, p: [s * 1.95, 6.5, 0.1], r: [0, 0, -s * 0.5], flat: true }, { g: cyl(0.4, 0.3, 2.2, 7), c: 0x5a4890, ct: 0x9484d0, p: [s * 1.25, 4.8, 1.0], r: [-0.95, 0, s * 0.35] }]),
    { g: sph(1.0, 10, 6), c: 0x7a68b0, ct: 0xc4b4f8, p: [0, 7.1, 0.15], s: [1.05, 0.95, 0.95] }, { g: cb(1.75, 0.3, 0.5, 0.1), c: 0x4a3a80, p: [0, 7.45, 0.86], r: [0.3, 0, 0] },
    // 两段式大弯角
    ...[-1, 1].flatMap((s) => [{ g: cyl(0.27, 0.4, 1.1, 6), c: 0x5a4890, ct: 0xc8a8c0, p: [s * 1.25, 7.75, 0.1], r: [0, 0, -s * 1.0], flat: true }, { g: cone(0.3, 1.7, 6), c: 0xc8a8c0, ct: 0xfff0d0, p: [s * 1.82, 8.75, 0.1], r: [0, 0, s * 0.12], flat: true }, { g: sph(0.21, 6, 3), c: LIT, ct: LIT2, p: [s * 0.4, 7.12, 1.0], s: [1.3, 0.65, 0.5], r: [0, 0, s * 0.3] }, { g: cone(0.11, 0.34, 4), c: 0xfff0dc, p: [s * 0.3, 6.55, 1.0], r: [Math.PI, 0, 0] }]),
    { g: cyl(0.84, 0.88, 0.36, 9), c: GOLD, p: [0, 7.98, 0.12] }, ...around(5, (a, i, s, c) => ({ g: cone(0.24, 0.8, 4), c: GOLD, ct: 0xfff0a0, p: [s * 0.62, 8.45, 0.12 + c * 0.62], flat: true })),
    // 捧在手里的小月亮（已经咬了一口）
    { g: sph(0.78, 9, 5), c: 0xffe9a0, ct: 0xfffbe0, p: [0, 4.6, 2.2] }, { g: sph(0.42, 5, 4), c: 0xe0a83c, p: [0.45, 5.12, 2.5] },
  ], { max: 3, cut: 0xffc24a, emissive: 0x0c0616 }],
};

// 半埋的圆石：把地下那截压平到地面，切开后看到的才是剖面色。只给这两种用：风车叶片以 y=0 为轴心，斜插的剑也要留地下部分
const SUNK = new Set(['rock', 'p_moss']);
function ground(g) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) < 0.03) p.setY(i, 0.03); return g; }

export function registerProps(arch) {
  for (const set of [meadow, forest, desert, ice, castle]) for (const name in set) { const [parts, opts] = set[name]; arch.define(name, () => { const g = merge(parts()); return SUNK.has(name) ? ground(g) : g; }, opts); }
}
