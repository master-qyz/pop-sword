// 魔王天城的怪：小恶魔、重甲骑士、暗法师、石像鬼。
import * as THREE from 'three';
import { merge, sph, cone, rbox, cyl, ico, tor, lathe, ext, dome } from '../../render/geo.js';
import { ai } from '../../play/enemies.js';
import { SH } from '../../render/fx.js';
import { TAU, angDiff, angOf, clamp, damp, ease, rand, randSign } from '../../core/util.js';
import { ahead, at, busy, every, first, heavy, hint, inAim, inside, lurk, pace, prop, puff, rig, shroud, swept, telegraph, unwarn } from './kit.js';

const EYE = 0x24123f, W = 0xffffff, PI = Math.PI, FLAT = [PI / 2, 0, 0];
const M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S = new THREE.Vector3();
const place = (x, y, z, ry, s, rx = 0) => M.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, 0)), S.setScalar(s));

// ———————————— 模型 ————————————
/** 蝠翼：XY 平面内向 +X 展开，左右两侧共用一份（右侧绕 Y 转 180°） */
const wing = (k, skin, bone) => [
  { g: ext([[0, 0.1], [0.3, 0.5], [0.62, 0.62], [1.1, 0.36], [0.94, 0.06], [0.78, 0.14], [0.66, -0.16], [0.46, 0], [0.3, -0.24], [0.14, -0.04], [0, -0.1]].map(([x, y]) => [x * k, y * k]), 0.05 * k), c: skin },
  { g: cyl(0.045 * k, 0.06 * k, 0.72 * k, 5), c: bone, p: [0.32 * k, 0.37 * k, 0], r: [0, 0, -0.88] }, { g: cyl(0.03 * k, 0.045 * k, 0.56 * k, 5), c: bone, p: [0.85 * k, 0.5 * k, 0], r: [0, 0, -2.05] },
  { g: cone(0.05 * k, 0.2 * k, 5), c: 0xfff0c9, p: [0.62 * k, 0.72 * k, 0] },
];
const impBody = () => [
  { g: sph(0.4, 15, 10), c: 0xe0264a, ct: 0xff7a4d, p: [0, 0.66, 0.02], s: [1.08, 0.94, 1] },
  { g: sph(0.23, 9, 7), c: 0xc41f48, ct: 0xf04a50, p: [0, 0.26, 0], s: [1, 1.05, 0.9] }, { g: sph(0.15, 8, 6), c: 0xffc08a, p: [0, 0.25, 0.12], s: [1, 1.1, 0.7] },
  { g: cone(0.1, 0.34, 6), c: 0xffd95a, ct: 0xfff6cf, p: [-0.24, 1.08, 0.04], r: [0, 0, 0.42] }, { g: cone(0.1, 0.34, 6), c: 0xffd95a, ct: 0xfff6cf, p: [0.24, 1.08, 0.04], r: [0, 0, -0.42] },
  { g: cone(0.1, 0.34, 5), c: 0xe0264a, p: [-0.47, 0.74, -0.02], r: [0, 0, 1.25] }, { g: cone(0.1, 0.34, 5), c: 0xe0264a, p: [0.47, 0.74, -0.02], r: [0, 0, -1.25] },
  { g: sph(0.115, 8, 6), c: 0xfff06a, p: [-0.16, 0.8, 0.34], r: [-0.3, 0, 0], s: [1.1, 1.3, 0.5] }, { g: sph(0.115, 8, 6), c: 0xfff06a, p: [0.16, 0.8, 0.34], r: [-0.3, 0, 0], s: [1.1, 1.3, 0.5] },
  { g: sph(0.055, 6, 5), c: EYE, p: [-0.13, 0.8, 0.4], s: [0.8, 1.5, 0.5] }, { g: sph(0.055, 6, 5), c: EYE, p: [0.13, 0.8, 0.4], s: [0.8, 1.5, 0.5] },
  { g: rbox(0.34, 0.07, 0.06, 0.02, 1), c: EYE, p: [0, 0.54, 0.385] }, { g: cone(0.04, 0.1, 4), c: W, p: [-0.1, 0.53, 0.42], r: [PI, 0, 0] }, { g: cone(0.04, 0.1, 4), c: W, p: [0.1, 0.53, 0.42], r: [PI, 0, 0] },
  { g: sph(0.09, 6, 5), c: 0x9c1740, p: [-0.12, 0.06, 0.06], s: [1, 0.8, 1.4] }, { g: sph(0.09, 6, 5), c: 0x9c1740, p: [0.12, 0.06, 0.06], s: [1, 0.8, 1.4] },
  // 桃心尾巴
  { g: cyl(0.035, 0.045, 0.5, 5), c: 0xc41f48, p: [0, 0.34, -0.38], r: [-0.95, 0, 0] }, { g: cone(0.14, 0.26, 4), c: 0xffd95a, p: [0, 0.6, -0.66], r: [-0.75, 0, 0], s: [1, 1, 0.5] },
];

const STEEL = 0x33417a, STEEL2 = 0x7f98dc, GOLD = 0xffc02e;
const legs = (c, ct) => [{ g: rbox(0.32, 0.46, 0.4, 0.1, 2), c, ct, p: [-0.24, 0.23, 0.02] }, { g: rbox(0.32, 0.46, 0.4, 0.1, 2), c, ct, p: [0.24, 0.23, 0.02] }];
const knightArmor = () => [
  ...legs(STEEL, 0x6a7cba),
  { g: rbox(0.98, 0.78, 0.72, 0.2, 3), c: STEEL, ct: STEEL2, p: [0, 0.84, 0] },
  { g: rbox(0.2, 0.5, 0.1, 0.04, 1), c: GOLD, p: [0, 0.88, 0.36] }, { g: rbox(0.56, 0.12, 0.1, 0.04, 1), c: GOLD, p: [0, 0.98, 0.365] },
  { g: cyl(0.52, 0.55, 0.14, 12), c: 0x5a2030, p: [0, 0.5, 0], s: [1, 1, 0.8] },
  // 大肩甲
  { g: sph(0.38, 10, 7), c: STEEL, ct: 0x9db4f0, p: [-0.62, 1.14, 0], s: [1, 0.82, 1.05] }, { g: sph(0.38, 10, 7), c: STEEL, ct: 0x9db4f0, p: [0.62, 1.14, 0], s: [1, 0.82, 1.05] },
  { g: tor(0.36, 0.05, 5, 12), c: GOLD, p: [-0.64, 1.06, 0], r: [PI / 2, 0.2, 0] }, { g: tor(0.36, 0.05, 5, 12), c: GOLD, p: [0.64, 1.06, 0], r: [PI / 2, -0.2, 0] },
  { g: cone(0.1, 0.3, 5), c: 0xfff0c9, p: [-0.74, 1.5, 0], r: [0, 0, 0.35] }, { g: cone(0.1, 0.3, 5), c: 0xfff0c9, p: [0.74, 1.5, 0], r: [0, 0, -0.35] },
  // 桶盔 + 红缨
  { g: cyl(0.35, 0.38, 0.52, 12), c: STEEL, ct: STEEL2, p: [0, 1.52, 0.04] }, { g: dome(0.35, 12, 4, 0.5), c: STEEL2, ct: 0xb4c6fa, p: [0, 1.77, 0.04], s: [1, 0.55, 1] },
  { g: rbox(0.54, 0.1, 0.12, 0.03, 1), c: EYE, p: [0, 1.58, 0.35] }, { g: sph(0.055, 6, 5), c: 0xff5a2e, p: [-0.13, 1.58, 0.41] }, { g: sph(0.055, 6, 5), c: 0xff5a2e, p: [0.13, 1.58, 0.41] },
  { g: rbox(0.08, 0.46, 0.08, 0.02, 1), c: GOLD, p: [0, 1.48, 0.41] },
  { g: rbox(0.17, 0.34, 0.86, 0.08, 2), c: 0xff2f4e, ct: 0xff7a5a, p: [0, 2.02, -0.1], r: [0.12, 0, 0] }, { g: rbox(0.15, 0.5, 0.2, 0.07, 2), c: 0xff2f4e, p: [0, 1.76, -0.5], r: [0.35, 0, 0] },
  { g: ext([[-0.42, 0], [0.42, 0], [0.56, -0.92], [0.28, -0.8], [0, -0.96], [-0.28, -0.8], [-0.56, -0.92]], 0.06), c: 0xd11f48, p: [0, 1.2, -0.42], r: [0.24, 0, 0] },
];
// 卸了甲：光头壮汉 + 白底红心裤衩，气得通红
const knightBare = () => [
  ...legs(0xf0705a, 0xff8a6a),
  { g: rbox(0.26, 0.16, 0.42, 0.06, 1), c: 0x5a3020, p: [-0.24, 0.08, 0.1] }, { g: rbox(0.26, 0.16, 0.42, 0.06, 1), c: 0x5a3020, p: [0.24, 0.08, 0.1] },
  { g: rbox(0.88, 0.36, 0.64, 0.14, 2), c: W, p: [0, 0.54, 0] },
  ...[[-0.26, 0.56, 0.33], [0.22, 0.6, 0.33], [0, 0.46, 0.33], [-0.45, 0.54, 0], [0.45, 0.54, 0]].map((p) => ({ g: ico(0.09, 0), c: 0xff2f5e, p, s: [p[2] ? 1.1 : 0.4, 1, p[2] ? 0.4 : 1.1] })),
  { g: rbox(1, 0.68, 0.7, 0.26, 3), c: 0xf0604a, ct: 0xff9474, p: [0, 1, 0] },
  { g: sph(0.23, 7, 5), c: 0xff9474, p: [-0.21, 1.08, 0.26], s: [1, 0.8, 0.6] }, { g: sph(0.23, 7, 5), c: 0xff9474, p: [0.21, 1.08, 0.26], s: [1, 0.8, 0.6] },
  { g: sph(0.29, 8, 6), c: 0xf0705a, ct: 0xff9474, p: [-0.62, 1.12, 0.02] }, { g: sph(0.29, 8, 6), c: 0xf0705a, ct: 0xff9474, p: [0.62, 1.12, 0.02] },
  { g: sph(0.43, 12, 8), c: 0xe8463e, ct: 0xff8e70, p: [0, 1.62, 0.1], s: [1, 0.96, 1] },
  { g: rbox(0.32, 0.12, 0.12, 0.03, 1), c: 0x4a1a2a, p: [-0.19, 1.86, 0.4], r: [-0.5, 0, -0.45] }, { g: rbox(0.32, 0.12, 0.12, 0.03, 1), c: 0x4a1a2a, p: [0.19, 1.86, 0.4], r: [-0.5, 0, 0.45] },
  { g: sph(0.1, 7, 5), c: W, p: [-0.17, 1.71, 0.47] }, { g: sph(0.1, 7, 5), c: W, p: [0.17, 1.71, 0.47] }, { g: ico(0.05, 0), c: EYE, p: [-0.14, 1.73, 0.56] }, { g: ico(0.05, 0), c: EYE, p: [0.14, 1.73, 0.56] },
  { g: rbox(0.28, 0.15, 0.16, 0.05, 2), c: 0x4a1a2a, p: [-0.14, 1.51, 0.5], r: [0, 0, 0.3] }, { g: rbox(0.28, 0.15, 0.16, 0.05, 2), c: 0x4a1a2a, p: [0.14, 1.51, 0.5], r: [0, 0, -0.3] }, // 八字胡
  { g: cone(0.11, 0.42, 5), c: 0xff2f4e, ct: 0xffb35a, p: [0, 2.16, 0], r: [-0.3, 0, 0] }, { g: cone(0.09, 0.32, 5), c: 0xff2f4e, ct: 0xffb35a, p: [-0.1, 2.08, -0.04], r: [-0.3, 0, 0.5] }, { g: cone(0.09, 0.32, 5), c: 0xff2f4e, ct: 0xffb35a, p: [0.1, 2.08, -0.04], r: [-0.3, 0, -0.5] },
];
// 门板大剑：原点在身体中轴，剑身沿 +Z，转动它就是横扫
const greatsword = () => [
  { g: ext([[-0.2, 0.95], [-0.24, 2.5], [0, 2.95], [0.24, 2.5], [0.2, 0.95]], 0.1), c: 0xdfe8ff, r: FLAT }, { g: ext([[-0.11, 0.95], [-0.13, 2.4], [0, 2.62], [0.13, 2.4], [0.11, 0.95]], 0.16), c: 0x6a4a9e, r: FLAT },
  { g: rbox(0.72, 0.16, 0.16, 0.05, 2), c: GOLD, p: [0, 0, 0.92] }, { g: sph(0.11, 7, 5), c: 0xff3f5e, p: [0, 0.08, 0.93] },
  { g: cyl(0.06, 0.06, 0.4, 6), c: 0x5a2030, p: [0, 0, 0.66], r: FLAT },
  { g: sph(0.16, 7, 5), c: 0x7486c4, p: [-0.03, 0, 0.74] }, { g: sph(0.16, 7, 5), c: 0x7486c4, p: [0.03, 0, 0.52] },
];

const LIME = 0x8dff5a;
const warlockBody = () => [
  { g: lathe([[0, 0.02], [0.3, 0.02], [0.62, 0.1], [0.5, 0.42], [0.3, 0.95], [0.24, 1.05]], 12), c: 0x7a1468, ct: 0xf25ab4 },
  ...Array.from({ length: 6 }, (_, i) => { const a = i / 6 * TAU + 0.3; return { g: cone(0.17, 0.36, 4), c: 0x7a1468, p: [Math.sin(a) * 0.5, 0.06, Math.cos(a) * 0.5], r: [PI, 0, 0], s: [1, 1, 0.7] }; }), // 破烂袍脚
  { g: tor(0.37, 0.05, 5, 14), c: LIME, p: [0, 0.68, 0], r: FLAT },
  { g: rbox(0.16, 0.56, 0.06, 0.02, 1), c: LIME, p: [0, 0.4, 0.53], r: [-0.28, 0, 0] },
  // 立领
  { g: ext([[-0.46, 0], [-0.62, 0.52], [-0.24, 0.34], [0, 0.42], [0.24, 0.34], [0.62, 0.52], [0.46, 0]], 0.07), c: 0x3a1c6e, p: [0, 0.96, -0.24], r: [-0.35, 0, 0] },
  // 兜帽里只有一双眼睛
  { g: sph(0.38, 10, 7), c: 0x9c1f80, ct: 0xff74c4, p: [0, 1.28, 0], s: [1, 1.02, 1] }, { g: cone(0.24, 0.5, 8), c: 0xf25ab4, ct: 0xffa8dc, p: [0, 1.62, -0.24], r: [-0.95, 0, 0] },
  { g: sph(0.31, 10, 7), c: 0x150a30, p: [0, 1.27, 0.16] },
  { g: sph(0.085, 7, 6), c: LIME, p: [-0.13, 1.35, 0.42], s: [1.3, 1.1, 0.5], r: [-0.3, 0, -0.35] }, { g: sph(0.085, 7, 6), c: LIME, p: [0.13, 1.35, 0.42], s: [1.3, 1.1, 0.5], r: [-0.3, 0, 0.35] },
  { g: cone(0.11, 0.42, 6), c: 0xe8dcc0, ct: W, p: [-0.38, 1.58, 0.05], r: [0.1, 0, 0.75] }, { g: cone(0.11, 0.42, 6), c: 0xe8dcc0, ct: W, p: [0.38, 1.58, 0.05], r: [0.1, 0, -0.75] },
  { g: cone(0.07, 0.3, 5), c: W, p: [-0.56, 1.8, 0.08], r: [0.1, 0, -0.25] }, { g: cone(0.07, 0.3, 5), c: W, p: [0.56, 1.8, 0.08], r: [0.1, 0, 0.25] },
];
const hand = (x = 0, y = 0, z = 0) => [{ g: sph(0.15, 8, 6), c: 0xb8f59a, p: [x, y, z] }, ...[-0.09, 0, 0.09].map((d) => ({ g: cone(0.045, 0.2, 4), c: 0xb8f59a, ct: W, p: [x + d, y + 0.02, z + 0.17], r: FLAT }))];
const orb = () => [{ g: ico(0.62, 1), c: 0x3fbf4a, ct: LIME }, { g: sph(0.42, 6, 4), c: 0xeaffb0, p: [0, 0.3, 0.12] }, { g: cone(0.34, 1.1, 6), c: LIME, ct: 0x3fbf4a, p: [0, 0, -0.85], r: [-PI / 2, 0, 0] }, { g: ico(0.14, 0), c: EYE, p: [-0.22, 0.44, 0.5] }, { g: ico(0.14, 0), c: EYE, p: [0.22, 0.44, 0.5] }];

const HIDE = 0x27607a, HIDE2 = 0x8fd0d4;
/** 石像鬼躯干；石化版换一套灰色 */
const gargTorso = (c, ct, claw, eye, horn) => [
  { g: rbox(0.94, 0.8, 0.72, 0.28, 3), c, ct, p: [0, 0.82, -0.05], r: [0.28, 0, 0] },
  { g: rbox(0.38, 0.5, 0.52, 0.16, 2), c, ct, p: [-0.42, 0.3, 0.08] }, { g: rbox(0.38, 0.5, 0.52, 0.16, 2), c, ct, p: [0.42, 0.3, 0.08] },
  { g: rbox(0.26, 0.66, 0.28, 0.12, 2), c, ct, p: [-0.56, 0.6, 0.4], r: [-0.25, 0, -0.1] }, { g: rbox(0.26, 0.66, 0.28, 0.12, 2), c, ct, p: [0.56, 0.6, 0.4], r: [-0.25, 0, 0.1] },
  ...[-0.68, -0.56, -0.44, 0.44, 0.56, 0.68].map((x) => ({ g: cone(0.06, 0.24, 4), c: claw, p: [x, 0.2, 0.62], r: [PI / 2 + 0.4, 0, 0] })),
  { g: rbox(0.7, 0.58, 0.62, 0.24, 3), c, ct, p: [0, 1.36, 0.34] }, { g: rbox(0.46, 0.28, 0.32, 0.1, 2), c, ct, p: [0, 1.22, 0.68] },
  { g: rbox(0.68, 0.13, 0.18, 0.05, 1), c, p: [0, 1.52, 0.62], r: [0.3, 0, 0] },
  { g: sph(0.09, 7, 5), c: eye, p: [-0.18, 1.42, 0.65], s: [1.2, 0.8, 0.6] }, { g: sph(0.09, 7, 5), c: eye, p: [0.18, 1.42, 0.65], s: [1.2, 0.8, 0.6] },
  { g: cone(0.06, 0.2, 5), c: W, p: [-0.15, 1.18, 0.83] }, { g: cone(0.06, 0.2, 5), c: W, p: [0.15, 1.18, 0.83] },
  { g: cone(0.13, 0.5, 6), c: horn, ct: W, p: [-0.32, 1.8, 0.2], r: [-0.45, 0, 0.5] }, { g: cone(0.13, 0.5, 6), c: horn, ct: W, p: [0.32, 1.8, 0.2], r: [-0.45, 0, -0.5] },
];
const gargBody = () => [
  ...gargTorso(HIDE, HIDE2, 0xffe0a0, 0xffd23d, 0xffa03d),
  // 胸口与背脊的熔火裂纹
  { g: ico(0.17, 0), c: 0xff7a2b, ct: 0xffe07a, p: [0, 0.9, 0.4], flat: true }, ...[0.05, -0.2, -0.42].map((z, i) => ({ g: cone(0.12, 0.3, 4), c: 0xff7a2b, ct: 0xffd23d, p: [0, 1.32 - i * 0.1, z], r: [-0.5, 0, 0], s: [0.6, 1, 1] })),
  { g: cyl(0.05, 0.1, 0.7, 5), c: HIDE, p: [0, 0.42, -0.6], r: [-1.1, 0, 0] }, { g: cone(0.15, 0.3, 4), c: 0xff7a2b, p: [0, 0.62, -0.98], r: [-1, 0, 0], s: [1, 1, 0.5] },
];
const GREY = 0x6a7088, GREY2 = 0xc4cadc;
const gargStone = () => [
  { g: rbox(1.62, 0.26, 1.62, 0.07, 1), c: 0x555b74, ct: 0x9aa1b8, p: [0, 0.13, 0.1] }, { g: rbox(1.36, 0.16, 1.36, 0.05, 1), c: 0x7a8199, p: [0, 0.32, 0.1] },
  ...gargTorso(GREY, GREY2, GREY, 0x4a5068, 0x8a91a8).map((q) => ({ ...q, ct: q.c === GREY || q.c === 0x8a91a8 ? GREY2 : q.c, c: q.c === W ? GREY2 : q.c, p: [q.p[0], q.p[1] * 0.92 + 0.34, q.p[2]] })),
  // 半收的石翼竖在背后，剪影一看就是教堂屋檐上那种
  ...[1, -1].map((q) => { const o = [[0, -0.1], [0.34, -0.42], [0.42, -0.1], [0.62, -0.3], [0.7, 0.3], [0.62, 0.86], [0.34, 1.12], [0.12, 0.72], [0, 0.3]].map(([x, y]) => [x * q, y]); return { g: ext(q > 0 ? o : o.reverse(), 0.13), c: 0x767d96, ct: 0xc4cadc, p: [q * 0.2, 1.2, -0.42], r: [-0.32, q * 0.35, 0] }; }),
  { g: sph(0.2, 7, 5), c: 0x5fae5a, ct: 0x9fe06a, p: [-0.34, 1.52, -0.3], s: [1.4, 0.5, 1.2] }, { g: sph(0.16, 7, 5), c: 0x5fae5a, ct: 0x9fe06a, p: [0.24, 1.9, 0.34], s: [1.3, 0.5, 1.2] }, { g: sph(0.2, 7, 5), c: 0x5fae5a, p: [0.62, 0.42, 0.72], s: [1.4, 0.45, 0.9] },
];
const move = (parts, x, y, z, r) => parts.map((q) => ({ ...q, p: [(q.p?.[0] ?? 0) + x, (q.p?.[1] ?? 0) + y, (q.p?.[2] ?? 0) + z], r: r ?? q.r }));
/** 把 +X 向翼面复制到两侧，供被斩时的整体模型使用（左侧直接取镜像轮廓） */
const wings = (k, skin, x, y, z) => [1, -1].map((s) => ({ g: ext((s > 0 ? [[0, 0.1], [0.3, 0.5], [0.62, 0.62], [1.1, 0.36], [0.78, 0.14], [0.66, -0.16], [0.3, -0.24], [0, -0.1]] : [[0, -0.1], [-0.3, -0.24], [-0.66, -0.16], [-0.78, 0.14], [-1.1, 0.36], [-0.62, 0.62], [-0.3, 0.5], [0, 0.1]]).map(([a, b]) => [a * k, b * k]), 0.06), c: skin, p: [s * x, y, z], r: [-0.7, 0, 0] }));

export function register(arch) {
  arch.define('imp', () => merge([...impBody(), ...wings(0.98, 0x8a1f7a, 0.14, 0.5, -0.24)]), { max: 160, cut: 0xffc02e });
  arch.define('impbody', () => merge(impBody()), { max: 90 });
  arch.define('impwing', () => merge(wing(0.98, 0x8a1f7a, 0xd0509a)), { max: 180, shadow: false });

  arch.define('knight', () => merge([...knightArmor(), ...move(greatsword(), 0.3, 0.9, -0.4)]), { max: 60, cut: 0xff5a7a });
  arch.define('knight2', () => merge([...knightBare(), ...move(greatsword(), 0.3, 0.9, -0.4)]), { max: 60, cut: 0xff3f6a });
  arch.define('knightbody', () => merge(knightArmor()), { max: 40 });
  arch.define('knightbody2', () => merge(knightBare()), { max: 40 });
  arch.define('greatsword', () => merge(greatsword()), { max: 40 });
  arch.define('plate', () => merge([{ g: sph(0.36, 9, 6), c: STEEL, ct: 0x9db4f0, p: [0, 0.3, 0], s: [1, 0.7, 1.05] }, { g: tor(0.34, 0.05, 5, 12), c: GOLD, p: [0, 0.22, 0], r: FLAT }]), { max: 60, cut: W, shadow: false });
  arch.define('helm', () => merge([
    { g: cyl(0.35, 0.38, 0.52, 12), c: STEEL, ct: STEEL2, p: [0, 0.3, 0] }, { g: dome(0.35, 12, 4, 0.5), c: STEEL2, ct: 0xb4c6fa, p: [0, 0.55, 0], s: [1, 0.55, 1] }, { g: rbox(0.54, 0.1, 0.12, 0.03, 1), c: EYE, p: [0, 0.36, 0.31] },
    { g: rbox(0.17, 0.34, 0.86, 0.08, 2), c: 0xff2f4e, ct: 0xff7a5a, p: [0, 0.8, -0.14], r: [0.12, 0, 0] },
  ]), { max: 30, cut: W, shadow: false });
  // 刀光：扁平月牙，前缘亮白
  arch.define('slash', () => {
    const cres = (a0, a1, r0, r1, n = 14) => { const o = [], b = []; for (let i = 0; i <= n; i++) { const t = i / n, a = a0 + (a1 - a0) * t, w = Math.sin(t * PI) ** 0.6; o.push([Math.sin(a) * r1, Math.cos(a) * r1]); b.unshift([Math.sin(a) * (r1 - (r1 - r0) * w), Math.cos(a) * (r1 - (r1 - r0) * w)]); } return [...o, ...b].reverse(); };
    return merge([{ g: ext(cres(-1.3, 1.1, 0.8, 1), 0.012), c: 0xff4a6e, r: FLAT }, { g: ext(cres(-0.9, 1.05, 0.9, 0.99), 0.03), c: 0xfff0e0, r: FLAT }]);
  }, { max: 20, outline: false, shadow: false });

  arch.define('warlock', () => merge([...warlockBody(), ...hand(-0.62, 0.82, 0.28), ...hand(0.62, 0.82, 0.28)]), { max: 60, cut: 0xb8ff6a });
  arch.define('warlockbody', () => merge(warlockBody()), { max: 40 });
  arch.define('warlockhand', () => merge(hand()), { max: 80, shadow: false });
  arch.define('warorb', () => merge(orb()), { max: 90, cut: W, shadow: false });

  // 罩子：两圈六角绿晶片，中间透出里头的怪；脚下一圈符环
  arch.define('hexward', () => merge([
    ...[[6, 1, 0.46, 1.5, 0], [6, 0.8, 1.16, 0.95, 0.5]].flatMap(([n, r, y, tilt, o]) => Array.from({ length: n }, (_, i) => { const a = (i + o) / n * TAU; return { g: cyl(0.28, 0.28, 0.06, 6).rotateX(tilt).rotateY(a), c: 0x3fbf4a, ct: LIME, p: [Math.sin(a) * r, y, Math.cos(a) * r], flat: true }; })),
    { g: tor(1.02, 0.05, 4, 24), c: 0xeaffb0, p: [0, 0.08, 0], r: FLAT },
  ]), { max: 24, cut: W, shadow: false });
  arch.define('gargoyle', () => merge([...gargBody(), ...wings(1.5, 0xe0592a, 0.2, 1.1, -0.38)]), { max: 60, cut: 0xff8a2b });
  arch.define('gargbody', () => merge(gargBody()), { max: 40 });
  arch.define('gargwing', () => merge(wing(1.5, 0xe0592a, 0x2f7088)), { max: 80 });
  arch.define('gargstone', () => merge(gargStone()), { max: 60, cut: 0xe4e9f7 });
  arch.define('rubble', () => merge([{ g: ico(0.26, 0), c: GREY, ct: GREY2, p: [0, 0.2, 0], flat: true }]), { max: 80, cut: W, shadow: false });
}

// ———————————— 小恶魔 ————————————
const flap = (side, x, y, z, tilt) => (e) => at(side * x, y, z, tilt - (e.sweep ?? 0), side > 0 ? 0 : PI, e.flapA, 1, 'XYZ');
const BITE = 1.05;
/** 当了贼、成了魂、起飞扑人时，自带的行为停了，翅膀还得扇 */
const fly = (e) => { if (e.thief || e.steal || e.soul || e.leap) e.flapA = Math.sin(e.t * 20) * 0.55 + 0.1; };
const IMP = [['impbody'], ['impwing', flap(1, 0.14, 0.5, -0.24, -0.7)], ['impwing', flap(-1, 0.14, 0.5, -0.24, -0.7)]];

// ———————————— 重甲骑士 ————————————
const blade = (e) => at(0, 0.92, 0, e.sp, e.sy, 0);
const KNIGHT = [['knightbody'], ['greatsword', blade]], KNIGHT2 = [['knightbody2'], ['greatsword', blade]];
const HALF = 1.15, RANGE = 3.6;
/** 破甲：盔甲炸开，露出里面气急败坏的壮汉 */
function strip(e, hit, G) {
  const k = e.scale, x = e.x, z = e.z; e.bare = true; e.h *= 0.88; rig(e, 'knight2', KNIGHT2);
  for (let i = 0; i < 5; i++) { const a = hit.dir + (i - 2) * 0.9; G.debris.toss(G.arch.get(i === 2 ? 'helm' : 'plate'), place(x + Math.sin(a) * 0.4, (i === 2 ? 1.6 : 0.9) * k, z + Math.cos(a) * 0.4, rand(TAU), k, rand(2)), { dir: a, vy: i === 2 ? 12 : rand(5, 9), vh: i === 2 ? 3 : rand(5, 10), life: rand(1.1, 1.6) }); }
  G.fx.burst(x, 1.1 * k, z, { n: 18, colors: [STEEL2, 0xe4ebff, GOLD], speed: [5, 14], up: [3, 10], size: [0.16, 0.4], shape: SH.shard, g: 22 }); G.fx.spark(x, 1.2 * k, z, hit.ang, 0xffe27a, 12); G.fx.ring(x, z, 3 * k, { color: 0xffe27a, life: 0.35 });
  G.fx.text(x, e.h + 1.5, z, '破甲！', { size: 30, color: '#ffe14a', life: 1, pop: 2 });
  hint(G, 'undress', 9, x, e.h + 2.7, z, '你赔我盔甲！', { color: '#ffb0a0', life: 1.5, vy: 1.4 });
  G.audio.play('break', { x }); G.time.hitstop(0.07); G.view.shake(0.3);
  unwarn(e); ai.set(e, 'rage'); e.act = false; e.combo = 0;
}
/** 起手：锁定方向并亮出扇形预警 */
function windup(e, a, T, G) { e.ang = a; e.windT = T; ai.set(e, 'wind'); telegraph(e, G, 'sector', { r: RANGE * e.scale, ang: a, half: HALF, life: T, follow: e }); G.audio.play('charge', { x: e.x }); }
/** 横扫结算：刀光 + 扇形伤害 */
function sweep(e, G) {
  const k = e.scale, r = RANGE * k, h = G.hero, d = ai.distHero(e, G), hr = h.r * h.scale;
  prop(G, 'slash', e.x, e.z, { ang: e.ang + e.hand * 0.5, spin: -e.hand * 7, y: 0.55 * k, scale: r, life: 0.13 });
  G.fx.burst(e.x + Math.sin(e.ang) * r * 0.7, 0.3, e.z + Math.cos(e.ang) * r * 0.7, { n: 6, color: 0xffd9c0, r: 1.2, speed: [2, 6], up: [1, 4], size: [0.2, 0.4], shape: SH.puff, g: 0, grow: true });
  G.audio.play('swing', { x: e.x, len: 5, pitch: 0.7 }); G.view.shake(0.1);
  if (d < r + hr * 0.5 && (d < e.r + hr + 0.2 || Math.abs(angDiff(e.ang, ai.toHero(e, G))) < HALF + 0.12)) h.hurt(1, e.x, e.z);
}

// ———————————— 暗法师 ————————————
const orbiter = (i) => (e) => { if (i >= e.ammo) return false; const a = e.t * 2.4 + i / 3 * TAU, r = 0.82 - e.cast * 0.3; return at(Math.sin(a) * r, 1.95 + Math.sin(e.t * 4 + i) * 0.08 + e.cast * 0.25, Math.cos(a) * r, 0, a + PI / 2, 0, 0.26 * e.orbK); };
const palm = (s) => (e) => at(s * (0.64 - e.cast * 0.16), 0.84 + e.cast * 0.6 + Math.sin(e.t * 3 + s) * 0.05, 0.28 + e.cast * 0.3, -e.cast * 0.9, -s * 0.25, 0);
const WARLOCK = [['warlockbody'], ['warlockhand', palm(-1)], ['warlockhand', palm(1)], ['warorb', orbiter(0)], ['warorb', orbiter(1)], ['warorb', orbiter(2)]];
/** 追踪鬼火：慢，但会拐弯。斩碎后倒飞回去找主人算账 */
function homing(e, ang, G) {
  const k = e.scale * G.hero.scale ** 2, s = G.shots.fire({ x: e.x + Math.sin(ang) * 0.7, z: e.z + Math.cos(ang) * 0.7, y: 1.1, ang, speed: 5.4 + Math.max(0, ai.distHero(e, G) - 9) * 0.17, accel: -0.25, r: 0.36 * k ** 0.5, color: LIME, arch: 'warorb', scale: 0.4 * k ** 0.5, life: 5.2, hom: true });
  s.onEnd = () => { s.over = true; };
  every(G, (dt) => {
    if (!G.shots.list.includes(s)) { if (!s.over && e.alive && G.game.state === 'play') rebound(s, e, G); return true; }
    if (s.t < 3.6 && G.hero.alive) s.ang += clamp(angDiff(s.ang, angOf(G.hero.x - s.x, G.hero.z - s.z)), -1, 1) * Math.min(1, dt * (s.t < 0.35 ? 0.6 : 2.3));
    s.y = 1 + Math.sin(s.t * 7) * 0.14;
    if (Math.random() < dt * 14) G.fx.puff(s.x - Math.sin(s.ang) * 0.4, s.y, s.z - Math.cos(s.ang) * 0.4, 1, 0x5fd84a, 0.26);
    return false;
  });
}
function rebound(s, e, G) {
  const q = G.shots.fire({ x: s.x, z: s.z, y: s.y, ang: angOf(e.x - s.x, e.z - s.z), speed: 19, r: 0.4, color: 0xffe14a, arch: 'warorb', scale: s.scale, life: 1.4, spin: 0, friendly: true });
  q.onHit = (t) => { G.combat.strike(t, { kind: 'blast', raw: G.stats.dmg * 1.6, ang: q.ang, dir: q.ang, sign: 1, knock: 1.6, noGrow: true }); G.fx.pop(q.x, 1, q.z, 0xffe14a, 1.2); };
  every(G, () => { if (!G.shots.list.includes(q)) return true; if (e.alive) q.ang = angOf(e.x - q.x, e.z - q.z); return false; });
}
/** 挑近处最值得护的：没罩子没盾的，越靠近主角越先护，精英一次多护一只 */
function wards(e, G) {
  const h = G.hero, L = [];
  for (const o of G.enemies.list) if (o !== e && o.id !== 'warlock' && !o.ward && !o.shield && !o.stone && !o.soul && !o.thief && !o.steal && !o.leap && !o.hump && o.spawnT <= 0 && (o.x - e.x) ** 2 + (o.z - e.z) ** 2 < 196) L.push(o);
  return L.sort((p, q) => (p.x - h.x) ** 2 + (p.z - h.z) ** 2 - (q.x - h.x) ** 2 - (q.z - h.z) ** 2).slice(0, e.elite ? 4 : 2);
}
const smoke = (x, z, k, G) => { G.fx.burst(x, 0.8 * k, z, { n: 10, colors: [0xf25ab4, 0x5a1c6e, LIME], r: 0.5 * k, speed: [1, 4], up: [1, 4], size: [0.35 * k, 0.75 * k], life: [0.3, 0.6], shape: SH.puff, g: -1, drag: 3, grow: true }); G.fx.ring(x, z, 1.7 * k, { color: LIME, life: 0.35 }); };

// ———————————— 石像鬼 ————————————
const GARG = [['gargbody'], ['gargwing', flap(1, 0.2, 1.1, -0.38, -0.7)], ['gargwing', flap(-1, 0.2, 1.1, -0.38, -0.7)]];
const chips = (e, n, G) => { for (let i = 0; i < n; i++) { const a = rand(TAU); G.debris.toss(G.arch.get('rubble'), place(e.x + Math.sin(a) * 0.7, rand(0.5, 1.6) * e.scale, e.z + Math.cos(a) * 0.7, a, e.scale * rand(0.6, 1.2)), { dir: a, vy: rand(4, 8), vh: rand(3, 7), life: rand(0.6, 0.9) }); } G.fx.burst(e.x, 1 * e.scale, e.z, { n: 8, colors: [GREY2, GREY], r: 0.6, speed: [2, 7], up: [2, 6], size: [0.14, 0.3], shape: SH.shard, g: 20 }); };
const petrify = (e, G) => { e.stone = true; e.arch = G.arch.get('gargstone'); e.squash = 0.8; e.yOff = 0; e.tiltX = e.tiltZ = 0; e.act = false; ai.set(e, 'stone'); e.cd = rand(2.4, 3.8); };
/** 剑阶够高（或奥义）时石头也照砍不误，规则与场景里的城墙巨像一致 */
const canCarve = (G, hit) => G.sword.tier + (hit?.kind === 'ult' ? 2 : 0) >= 5;

export const defs = {
  imp: {
    id: 'imp', name: '小恶魔', hp: 19, speed: 4.7, r: 0.46, h: 1.15, dmg: 1, coin: 1, color: 0xff5a5a, juice: 0xffc02e, weight: 0.6, touch: false,
    init(e) { e.flapA = 0; e.side = randSign(); e.fk = rand(0.85, 1.15); e.gm = e.growMul; rig(e, 'imp', IMP); },
    ai(e, dt, G) {
      e.st += dt; e.cd -= dt;
      const d = ai.distHero(e, G), a = ai.toHero(e, G);
      if (e.state === 'wind') {
        // 缩成一团 → 弹射。落点先亮圈，圈跟着它飞完全程
        const p = Math.min(1, e.st / 0.34); ai.turn(e, angOf(e.tx - e.x, e.tz - e.z), 14, dt); e.yOff = damp(e.yOff, 0, 16, dt); e.squash = 1 - 0.42 * p; e.tiltX = -0.3 * p; e.tiltZ = Math.sin(e.st * 50) * 0.06; e.flapA = damp(e.flapA, 0.75, 14, dt);
        if (e.st > 0.4) { ai.set(e, 'pounce'); e.ang = angOf(e.tx - e.x, e.tz - e.z); e.jump = Math.hypot(e.tx - e.x, e.tz - e.z) / 0.52; e.squash = 1.5; e.growMul = e.gm * 1.5; G.fx.dust(e.x, 0.1, e.z, 3, 0.3); }
      } else if (e.state === 'pounce') {
        const p = e.st / 0.52; ai.walk(e, e.jump, dt); e.yOff = Math.sin(Math.min(1, p) * PI) * 2; e.tiltX = -0.7 + p * 1.6; e.flapA = 0.5 - p * 0.9; e.tiltZ = 0;
        if (p >= 1) { unwarn(e); ai.set(e, 'land'); e.yOff = 0; e.squash = 0.55; e.growMul = e.gm; G.fx.dust(e.x, 0.1, e.z, 3, 0.5); if (inside(G, e.x, e.z, BITE * e.scale)) G.hero.hurt(1, e.x, e.z); }
      } else if (e.state === 'land') { e.tiltX = damp(e.tiltX, 0.35, 12, dt); e.flapA = damp(e.flapA, -0.3, 10, dt); if (e.st > 0.38) { ai.set(e, 'idle'); e.cd = rand(0.7, 1.6); } }
      else {
        // 扑棱着翅膀走 S 形；扑完一口先飞开，等冷却好再来
        const back = e.cd > 0 && d < 3.4, w = Math.sin(e.t * 3.2 * e.fk + e.side) * (d > 3 ? 0.75 : 0.2);
        e.growMul = e.gm; ai.turn(e, a + w, 9, dt); ai.walk(e, e.def.speed * e.fk * (back ? 0.9 : 1), dt, back ? a + PI + e.side * 0.9 : e.ang);
        e.flapA = Math.sin(e.t * 24) * 0.55 + 0.1; e.yOff = 0.34 + Math.sin(e.t * 7) * 0.16; e.tiltX = damp(e.tiltX, 0.22, 8, dt); e.tiltZ = damp(e.tiltZ, -w * 0.45, 8, dt);
        if (d < 5.6 && e.cd <= 0) { const o = ahead(G, 0.35), l = Math.hypot(o.x - e.x, o.z - e.z) || 1, k = Math.min(1, 6.6 / l); ai.set(e, 'wind'); e.tx = e.x + (o.x - e.x) * k; e.tz = e.z + (o.z - e.z) * k; telegraph(e, G, 'circle', { x: e.tx, z: e.tz, r: BITE * e.scale, life: 0.92 }); }
      }
    },
    pose(e) { pace(e, e.st + (e.state === 'pounce' ? 0.4 : 0)); fly(e); },
  },

  knight: {
    id: 'knight', name: '重甲骑士', hp: 95, speed: 2.2, r: 0.78, h: 2.1, dmg: 1, coin: 3, coinP: 0.6, color: 0x9db2ea, juice: 0xff6a7a, touch: false, weight: 3.4, armor: true, ultMul: 2,
    init(e) { e.sy = 0.5; e.sp = -0.95; e.hand = 1; e.act = false; e.combo = 0; if (e.elite) e.hp = e.maxHp *= 0.45; rig(e, 'knight', KNIGHT); },
    ai(e, dt, G) {
      e.st += dt; e.cd -= dt;
      const d = ai.distHero(e, G), k = e.scale, a = ai.toHero(e, G);
      let sy = 0.5, sp = -0.95, sk = 9;
      if (e.state === 'wind') {
        // 拧腰，大剑拖到身后
        const T = e.windT, p = ease.outCubic(Math.min(1, e.st / (T * 0.7))); pace(e); sy = e.hand * 1.95; sp = -0.12; sk = 14; e.tiltX = -0.14 * p; e.tiltZ = -e.hand * 0.16 * p; e.squash = 1 - 0.1 * p; e.yOff = 0;
        if (e.st >= T) { unwarn(e); ai.set(e, 'swing'); sweep(e, G); }
      } else if (e.state === 'swing') {
        const p = Math.min(1, e.st / 0.15); e.sy = e.hand * (1.95 - 3.9 * ease.outQuad(p)); e.sp = 0; sy = e.sy; sp = 0; e.tiltX = 0.22; e.tiltZ = e.hand * 0.2; ai.walk(e, 5 * (1 - p), dt);
        if (e.st > 0.2) {
          e.hand = -e.hand;
          if (e.bare && e.combo++ < 1) { windup(e, a, 0.42, G); e.sy = e.hand * 1.95; } else { ai.set(e, 'rest'); e.combo = 0; }
        }
      } else if (e.state === 'rest') {
        // 剑太沉，撑着喘口气
        sy = e.hand * 1.9; sp = 0.24; sk = 8; e.tiltX = damp(e.tiltX, 0.3, 8, dt); e.tiltZ = Math.sin(e.st * 7) * 0.05; e.squash = 1 + Math.sin(e.st * 13) * 0.04;
        if (e.st > (e.bare ? 0.6 : 0.95)) { ai.set(e, 'idle'); e.act = false; e.hand = 1; e.cd = e.bare ? rand(0.2, 0.7) : rand(0.6, 1.4); }
      } else if (e.state === 'rage') {
        // 破甲后愣一下，然后暴跳如雷
        sy = 0; sp = -1.5; e.act = false; e.hand = 1; e.yOff = Math.abs(Math.sin(e.st * 14)) * 0.35; e.tiltX = 0; e.tiltZ = Math.sin(e.st * 28) * 0.1;
        if (Math.random() < dt * 14) G.fx.puff(e.x + rand(-0.3, 0.3), e.h + 0.2, e.z, 1, W, 0.3);
        if (e.st > 0.7) { ai.set(e, 'idle'); e.cd = 0; }
      } else {
        ai.turn(e, a, e.bare ? 9 : 4.5, dt); e.tiltX = damp(e.tiltX, e.bare ? 0.24 : 0.06, 8, dt);
        if (d > 2.3 * k) { ai.walk(e, e.def.speed * (e.bare ? 2.3 : 1), dt); const o = e.hopT ?? 0; ai.hop(e, e.bare ? 4.4 : 2.1, e.bare ? 0.26 : 0.12, dt); sp += Math.sin(e.hopT * PI) * 0.12; if (!e.bare && Math.floor(e.hopT) !== Math.floor(o)) { e.squash = 0.92; G.fx.dust(e.x, 0.1, e.z, 2, 0.5 * k); } } else { e.yOff = damp(e.yOff, 0, 12, dt); e.tiltZ = damp(e.tiltZ, 0, 8, dt); }
        if (e.cd <= 0 && d < (RANGE - 0.5) * k + 0.3) { e.act = true; windup(e, a, e.bare ? 0.5 : 0.85, G); }
      }
      if (e.state !== 'swing') { e.sy = damp(e.sy, sy, sk, dt); e.sp = damp(e.sp, sp, sk, dt); }
    },
    onHit(e, hit, G) {
      if (e.bare || hit.kind === 'dot') { if (!e.bare) hit.amount *= 0.25; return; }
      if (heavy(hit) || G.stats.edge >= 2) { strip(e, hit, G); return; }
      hit.amount *= 0.25;
      const x = e.x - Math.sin(hit.ang) * e.r, z = e.z - Math.cos(hit.ang) * e.r;
      G.fx.spark(x, 1.1 * e.scale, z, hit.ang + PI, 0xffe27a, 6); G.fx.spark(x, 1.1 * e.scale, z, hit.dir, W, 3);
      if (!hit.raw) { G.audio.play('clang', { x: e.x }); hint(G, 'armor', 4, e.x, e.h + 1.4, e.z, '太硬了，串它'); }
    },
    onDeath(e, hit, G) { if (!e.bare) G.debris.toss(G.arch.get('helm'), place(e.x, 1.4 * e.scale, e.z, rand(TAU), e.scale), { dir: hit.dir, vy: 11, vh: 4, life: 1.4 }); },
  },

  warlock: {
    id: 'warlock', name: '暗法师', hp: 36, speed: 2.2, r: 0.55, h: 1.9, dmg: 1, coin: 2, coinP: 0.45, color: 0xff74c4, juice: 0xb8ff6a, touch: false, weight: 1, ghost: true,
    init(e, G) { e.cd = first(G, 0.4, 1.4); e.hexT = first(G, 1, 3); e.ammo = 3; e.orbK = 1; e.cast = 0; e.hops = rand(1.6, 3); e.side = randSign(); rig(e, 'warlock', WARLOCK); },
    ai(e, dt, G) {
      e.st += dt; e.cd -= dt; e.hops -= dt; e.hexT -= dt;
      const d = ai.distHero(e, G), a = ai.toHero(e, G), k = e.scale / (e.puffK ?? 1);
      e.cast = damp(e.cast, e.state === 'wind' || e.state === 'cast' ? 1 : 0, 10, dt); e.orbK = damp(e.orbK, 1, 5, dt);
      switch (e.state) {
        case 'fade': // 拧成一缕烟
          puff(e, Math.max(0.05, 1 - e.st / 0.24)); e.ang += dt * 24; e.yOff += dt * 2.4;
          if (e.st >= 0.24) {
            const h = G.hero, far = lurk(G, 7), o = G.world.randomNear(h.x, h.z, far, far + 4); smoke(e.x, e.z, k, G);
            e.x = o.x; e.z = o.z; e.vx = e.vz = 0; puff(e, 1); e.spawnT = 0.3; e.ang = ai.toHero(e, G); e.yOff = 0; e.squash = 1.5; ai.set(e, 'daze'); smoke(o.x, o.z, k, G);
          }
          break;
        case 'daze': // 落地发晕 0.6 秒：破绽
          e.yOff = damp(e.yOff, 0, 10, dt); e.tiltZ = Math.sin(e.st * 12) * 0.3; e.tiltX = Math.cos(e.st * 12) * 0.14; e.orbK = 0.35;
          if (Math.random() < dt * 9) G.fx.stars(e.x, e.h + 0.3, e.z, 1);
          if (e.st > 0.6) { ai.set(e, 'idle'); e.tiltX = e.tiltZ = 0; e.cd = Math.min(e.cd, rand(0.1, 0.5)); e.hops = rand(3.2, 5); e.ammo = 3; }
          break;
        case 'wind':
          ai.turn(e, a, 9, dt); e.yOff = damp(e.yOff, 0.7, 6, dt); e.tiltX = damp(e.tiltX, -0.24, 8, dt); e.tiltZ = Math.sin(e.st * 40) * 0.04;
          if (Math.random() < dt * 20) G.fx.burst(e.x, 1.9 * k + e.yOff, e.z, { n: 1, color: LIME, r: 0.9, speed: [0, 1], up: [1, 3], size: [0.14, 0.28], life: [0.25, 0.4], shape: SH.dot, g: -3 });
          if (e.st > 0.65) { ai.set(e, 'cast'); e.cd = rand(2, 3); e.shot = 0; }
          break;
        case 'hex': // 替同伙念咒：两道绿光飞过去，落在谁身上谁就有了罩子
          e.cast = damp(e.cast, 1, 14, dt); e.yOff = damp(e.yOff, 0.8, 6, dt); e.tiltZ = Math.sin(e.st * 24) * 0.06; e.tiltX = damp(e.tiltX, -0.3, 8, dt);
          for (const t of e.pals) if (t.alive) { const p = Math.min(1, e.st / 0.7), q = (e.t * 9 + t.t) % 1 * 0.12; G.fx.burst(e.x + (t.x - e.x) * (p + q), 1.6 + Math.sin(p * PI) * 1.6, e.z + (t.z - e.z) * (p + q), { n: 1, color: LIME, r: 0.15, speed: [0, 0.5], up: [0, 0.6], size: [0.26, 0.42], life: [0.25, 0.4], shape: SH.star, g: 0 }); }
          if (e.st > 0.7) { for (const t of e.pals) if (t.alive && !t.ward && !t.shield && !t.leap) { shroud(t, e, G); G.fx.ring(t.x, t.z, 1.8 * t.scale, { color: LIME, life: 0.35 }); } G.audio.play('shield', { x: e.x }); e.pals = null; ai.set(e, 'idle'); e.hexT = rand(5, 7.5); }
          break;
        case 'cast':
          ai.turn(e, a, 6, dt); e.tiltX = damp(e.tiltX, 0.3, 12, dt); e.yOff = damp(e.yOff, 0.5, 6, dt);
          if (e.st > 0.2) { e.st = 0; e.ammo = Math.max(0, e.ammo - 1); e.squash = 0.8; homing(e, a + (e.shot % 2 ? -0.75 : 0.75), G); G.audio.play('magic', { x: e.x }); if (++e.shot >= (e.elite ? 5 : 2)) { ai.set(e, 'idle'); e.hops = Math.min(e.hops, rand(0.5, 1.3)); } }
          break;
        default: {
          ai.turn(e, a, 6, dt); e.yOff = damp(e.yOff, 0.24 + Math.sin(e.t * 2.8) * 0.12, 8, dt); e.tiltX = damp(e.tiltX, 0, 8, dt); e.tiltZ = damp(e.tiltZ, -e.side * 0.12, 5, dt);
          const far = lurk(G, 9); if (d > far + 2.5) ai.walk(e, e.def.speed * 1.4, dt, a); else if (d < far * 0.55) ai.walk(e, e.def.speed, dt, a + PI);
          ai.walk(e, 1.3, dt, a + e.side * PI / 2);
          if (e.hops <= 0 || (d < 3 && e.hops < 2.2)) { ai.set(e, 'fade'); G.audio.play('teleport', { x: e.x }); break; }
          if (e.hexT <= 0) { const L = wards(e, G); if (L.length) { ai.set(e, 'hex'); e.pals = L; G.audio.play('magic', { x: e.x, pitch: 0.8 }); break; } e.hexT = 1; }
          if (e.cd <= 0 && inAim(G, d, far + 1)) { let n = 0; for (const s of G.shots.list) if (s.hom) n++; if (n < 9) ai.set(e, 'wind'); else e.cd = 0.5; }
        }
      }
    },
    onHit(e, hit, G) {
      if (e.state !== 'daze' && e.spawnT <= 0) return;
      hit.amount *= 1.6; G.fx.stars(e.x, 1.2, e.z, 5);
    },
    pose(e, dt) { if (e.state !== 'fade' && (e.puffK ?? 1) !== 1) puff(e, 1); if (e.thief || e.steal || e.soul) { e.cast = damp(e.cast, 0, 9, dt); e.orbK = damp(e.orbK, 1, 5, dt); } }, // 渐隐到一半被打断时恢复体型
    onDeath(e, hit, G) { smoke(e.x, e.z, e.scale / (e.puffK ?? 1), G); },
  },

  gargoyle: {
    id: 'gargoyle', name: '石像鬼', hp: 64, speed: 7.5, r: 0.85, h: 1.95, dmg: 1, coin: 3, coinP: 0.55, color: 0x8fd0d4, juice: 0xff9a3d, touch: false, weight: 3, ghost: true, armor: true, ultMul: 2,
    init(e, G) { e.flapA = 0; e.sweep = 0; e.tx = e.x; e.tz = e.z; if (e.elite) e.hp = e.maxHp *= 0.5; if (e.bead) { rig(e, 'gargoyle', GARG); e.flapA = -0.2; return; } petrify(e, G); e.cd = rand(1.2, 3); },
    ai(e, dt, G) {
      e.st += dt;
      const h = G.hero, k = e.scale, d = ai.distHero(e, G), a = ai.toHero(e, G);
      e.noAim = e.stone && !canCarve(G);
      switch (e.state) {
        case 'stone': // 装雕像。主角靠近醒得更快
          if (e.cd > 0) e.cd -= dt * (d < 6 ? 2.6 : 1);
          else if (d < Math.max(17, G.sword.reach + 8) && busy(G, 'gargoyle') < 3) { ai.set(e, 'crack'); e.act = true; G.audio.play('cutstone', { x: e.x, big: 0 }); }
          break;
        case 'crack': // 石皮开裂，抖三抖
          e.tiltZ = Math.sin(e.st * 60) * 0.07 * (1 + e.st * 2); e.squash = 1 + Math.sin(e.st * 44) * 0.05;
          if (Math.random() < dt * 16) G.fx.burst(e.x, 1.2 * k, e.z, { n: 1, colors: [GREY2, 0xff8a3d], r: 0.7, speed: [1, 3], up: [1, 4], size: [0.1, 0.24], shape: SH.shard });
          if (e.st > 0.55) { e.stone = false; rig(e, 'gargoyle', GARG); chips(e, 6, G); ai.set(e, 'rise'); e.squash = 1.55; e.tiltZ = 0; e.ang = a; e.y0 = 0; G.fx.ring(e.x, e.z, 2.4 * k, { color: 0xffb06a, life: 0.35 }); G.audio.play('roar', { x: e.x }); }
          break;
        case 'rise': { // 腾空追到主角头顶
          e.flapA = Math.sin(e.st * 19) * 0.75; e.yOff = damp(e.yOff, 3.4, 5, dt); ai.turn(e, a, 8, dt); e.tiltX = damp(e.tiltX, 0.3, 6, dt);
          if (d > 1) ai.walk(e, Math.min(e.def.speed + d * 0.5, d * 3), dt, a); // 站得越远追得越快
          if (e.st > 0.55 && (d < 5 || e.st > 2.4)) { const o = ahead(G, 0.5); e.tx = o.x; e.tz = o.z; ai.set(e, 'wind'); telegraph(e, G, 'circle', { x: e.tx, z: e.tz, r: 2.5 * k, life: 0.85 }); G.audio.play('charge', { x: e.x }); }
          break;
        }
        case 'wind': // 悬停锁定，收翅
          pace(e); e.x = damp(e.x, e.tx, 7, dt); e.z = damp(e.z, e.tz, 7, dt); e.yOff = damp(e.yOff, 4, 7, dt); e.flapA = Math.sin(e.st * 26) * 0.5 + 0.2; e.tiltX = damp(e.tiltX, -0.25, 7, dt); e.tiltZ = 0;
          if (e.st >= 0.7) { ai.set(e, 'dive'); e.y0 = e.yOff; }
          break;
        case 'dive': {
          const p = Math.min(1, e.st / 0.15); pace(e, 0.7 + e.st); e.x = damp(e.x, e.tx, 26, dt); e.z = damp(e.z, e.tz, 26, dt); e.yOff = e.y0 * (1 - p * p); e.flapA = 1.15; e.sweep = 0.4; e.tiltX = 0.9; e.squash = 1.35;
          if (p >= 1) {
            unwarn(e); ai.set(e, 'open'); e.yOff = 0; e.squash = 0.5; e.tiltX = 0.32; e.sweep = 0; const r = 2.5 * k;
            G.fx.ring(e.x, e.z, r * 1.3, { color: 0xffc08a, life: 0.45, width: 0.45 }); G.fx.ring(e.x, e.z, r * 0.7, { color: W, life: 0.3 }); G.fx.dust(e.x, 0.2, e.z, 14, r * 0.5, 0xe8dff5); G.fx.burst(e.x, 0.2, e.z, { n: 12, colors: [GREY2, 0xff8a3d], r: r * 0.6, speed: [3, 8], up: [4, 9], size: [0.16, 0.36], shape: SH.shard, g: 22 });
            G.audio.play('slam', { x: e.x }); G.view.shake(clamp(0.45 - d * 0.02, 0.12, 0.38));
            if (inside(G, e.x, e.z, r)) h.hurt(1, e.x, e.z);
          }
          break;
        }
        case 'open': // 砸懵了：1.5 秒破绽
          e.tiltX = damp(e.tiltX, 0.24, 6, dt); e.tiltZ = Math.sin(e.st * 6) * 0.15; e.flapA = damp(e.flapA, -0.75, 9, dt); e.yOff = 0;
          if (Math.random() < dt * 7) G.fx.stars(e.x, e.h + 0.3, e.z, 1);
          if (e.st > 1.5) { G.fx.dust(e.x, 0.6, e.z, 8, 0.8, GREY2); G.fx.burst(e.x, 1, e.z, { n: 6, color: GREY2, r: 0.7, speed: [0, 2], up: [1, 3], size: [0.16, 0.3], shape: SH.shard }); G.audio.play('thud', { x: e.x, vol: 0.6 }); petrify(e, G); e.squash = 1.3; }
          break;
      }
    },
    pose(e, dt, G) { if (e.stone && (e.thief || e.soul)) { e.stone = e.noAim = false; rig(e, 'gargoyle', GARG); chips(e, 4, G); } fly(e); }, // 当贼、入魂的都得是活的
    onHit(e, hit, G) {
      if (!e.stone || swept(hit)) { if (e.state === 'open') hit.amount *= 1.4; return; }
      if (canCarve(G, hit)) { if (hit.kind !== 'dot') { hit.amount = e.elite ? hit.amount * 2 : Math.max(hit.amount, e.hp * 1.6); G.audio.play('cutstone', { x: e.x, big: 2 }); } return; }
      if (hit.kind === 'dot') return { block: true };
      // 石头不怕砍，但会被吵醒
      e.cd -= 0.6; e.flash = 0.3; G.fx.burst(e.x - Math.sin(hit.ang) * e.r, 1.1, e.z - Math.cos(hit.ang) * e.r, { n: 4, color: GREY2, ang: hit.ang + PI, spread: 0.8, speed: [3, 7], up: [1, 4], size: [0.1, 0.22], shape: SH.shard });
      if (!hit.raw) hint(G, 'stone', 3.5, e.x, e.h + 0.8, e.z, '石头！等它醒了再砍');
      return { block: true };
    },
    onDeath(e, hit, G) { chips(e, 5, G); G.view.shake(0.2); },
  },
};
