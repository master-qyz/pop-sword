// 赤沙的怪：仙人球、骷髅盾兵、蝎子、木乃伊（拦腰斩断后上半身继续爬）。
import * as THREE from 'three';
import { merge, sph, cone, rbox, cyl, dome, tor, ext, cap, ico } from '../../render/geo.js';
import { ai } from '../../play/enemies.js';
import { TAU, angDiff, angOf, clamp, ease, rand, randSign } from '../../core/util.js';
import { SH } from '../../render/fx.js';
import { first, heavy, hint, inAim, inSector, inside, lurk, might, pace, puff, rise, span, swept, telegraph, turnBy, unveil, unwarn, warm } from './kit.js';

const EYE = 0x24123f, W = 0xffffff, H = Math.PI / 2, M = new THREE.Matrix4();
const both = (f) => [f(-1), f(1)];

// ———————————— 仙人球 ————————————
const PETAL = (n, r, y, z, s, c, ct) => Array.from({ length: n }, (_, i) => { const a = i / n * TAU; return { g: sph(0.17, 6, 4), c, ct, p: [Math.sin(a) * r, y, z + Math.cos(a) * r], r: [0, a, 0], s: [0.85 * s, 0.4 * s, 1.15 * s] }; });
/** 沿球面朝外的刺。x y z 为相对球心的位置 */
const THORN = (x, y, z, l = 0.26) => { const a = Math.atan2(x, z), t = Math.atan2(Math.hypot(x, z), y); return { g: cone(0.055, l, 4), c: 0xfff6d0, p: [x, y + 0.7, z], r: [t * Math.cos(a), 0, -t * Math.sin(a)] }; };
const cactusGeo = () => merge([
  { g: sph(0.6, 12, 9), c: 0x1f8f5a, ct: 0x7fe066, p: [0, 0.7, 0], s: [1, 1.08, 1] },
  // 棱：四个竖环 = 八条棱，俯视像颗星
  ...[0, 1, 2, 3].map((i) => ({ g: tor(0.575, 0.09, 3, 14), c: 0x36b264, ct: 0xb6f57a, p: [0, 0.7, 0], r: [0, (i + 0.5) * Math.PI / 4, 0], s: [1, 1.08, 1] })),
  ...[1, 2, 3, 4, 5, 6].map((i) => { const a = (i + 0.5) / 8 * TAU; return THORN(Math.sin(a) * 0.68, 0.06 + (i % 2) * 0.12, Math.cos(a) * 0.68); }),
  ...[1, 2, 3, 4, 5, 6].map((i) => { const a = (i + 0.5) / 8 * TAU; return THORN(Math.sin(a) * 0.5, 0.48, Math.cos(a) * 0.5); }),
  ...PETAL(5, 0.18, 1.38, -0.16, 1.1, 0xff3f8a, 0xff9ac0), { g: sph(0.11, 6, 5), c: 0xffe14a, p: [0, 1.46, -0.16] },
  ...both((k) => ({ g: cap(0.15, 0.22, 2, 7), c: 0x2aa060, ct: 0x9bee6e, p: [k * 0.8, 0.88, 0], r: [0, 0, -k * 0.35] })),
  ...both((k) => ({ g: cyl(0.12, 0.12, 0.3, 6), c: 0x2aa060, p: [k * 0.66, 0.68, 0], r: [0, 0, H] })),
  // 脸朝斜上方，俯视角也看得到它在憋气
  ...both((k) => ({ g: sph(0.155, 8, 6), c: W, p: [k * 0.19, 1.08, 0.5], r: [-0.5, 0, 0], s: [1, 1.1, 0.5] })),
  ...both((k) => ({ g: sph(0.078, 6, 5), c: EYE, p: [k * 0.155, 1.1, 0.58], s: [1, 1.2, 0.6] })),
  { g: sph(0.11, 7, 5), c: 0x5a1f3f, p: [0, 0.84, 0.64], r: [-0.3, 0, 0], s: [1.1, 1, 0.5] },
  ...both((k) => ({ g: sph(0.1, 6, 4), c: 0xff8fa8, p: [k * 0.36, 0.9, 0.52], s: [1, 0.6, 0.5] })),
]);
const needleGeo = () => merge([
  { g: cone(0.13, 0.62, 6), c: 0xffffff, ct: 0xff2f7a, p: [0, 0, 0.2], r: [H, 0, 0], flat: true },
  { g: cone(0.13, 0.26, 6), c: 0xffe14a, ct: 0xffb02e, p: [0, 0, -0.23], r: [-H, 0, 0], flat: true },
]);

// ———————————— 骷髅盾兵 ————————————
const BONE = 0xe3cfa6, BONE2 = 0xfffbea;
/** 盾面朝斜上方倾着，俯视角能看清纹样。sy sz 为盾心 */
const SY = 0.66, SZ = 0.62, ST = 0.44;
const SHIELD = [
  { g: cyl(0.62, 0.62, 0.12, 16), c: 0x139a92, ct: 0x35d6c0, p: [0, SY, SZ], r: [H - ST, 0, 0] },
  { g: tor(0.6, 0.085, 5, 16), c: 0xffc83a, p: [0, SY, SZ], r: [-ST, 0, 0] },
  { g: dome(0.23, 9, 3, 0.5), c: 0xffc83a, ct: 0xfff0a0, p: [0, SY + 0.03, SZ + 0.05], r: [H - ST, 0, 0], s: [1, 0.8, 1] },
  ...[0, 1, 2, 3, 4, 5].map((i) => { const a = i / 6 * TAU, u = Math.cos(a) * 0.38; return { g: cone(0.08, 0.2, 4), c: 0xffe27a, p: [Math.sin(a) * 0.38, SY + 0.03 + u * Math.cos(ST), SZ + 0.065 - u * Math.sin(ST)], r: [-ST, 0, -a] }; }),
];
const skeletonGeo = (shield) => merge([
  { g: sph(0.44, 13, 10), c: BONE, ct: BONE2, p: [0, 1.32, -0.02], s: [1, 0.92, 1] },
  { g: rbox(0.44, 0.22, 0.32, 0.08, 2), c: BONE, p: [0, 1.0, 0.16] },
  { g: tor(0.415, 0.06, 4, 13), c: 0xe0325a, p: [0, 1.42, -0.06], r: [H + 0.34, 0, 0] },
  ...both((k) => ({ g: cone(0.12, 0.42, 4), c: 0xe0325a, ct: 0xff7a86, p: [k * 0.12, 1.14, -0.52], r: [-2.5, 0, k * 0.45] })),
  // 黑洞洞的大眼窝里两点鬼火
  ...both((k) => ({ g: sph(0.175, 8, 6), c: 0x2b1740, p: [k * 0.185, 1.39, 0.335], r: [-0.6, 0, 0], s: [1, 1.15, 0.5] })),
  ...both((k) => ({ g: sph(0.08, 6, 5), c: 0x5affe0, p: [k * 0.17, 1.4, 0.42] })),
  { g: cone(0.05, 0.1, 3), c: 0x2b1740, p: [0, 1.19, 0.42], r: [-0.3, 0, 0] },
  { g: rbox(0.3, 0.42, 0.24, 0.08, 2), c: 0x6b4a6a, p: [0, 0.7, 0] },
  ...[0.82, 0.66].map((y) => ({ g: tor(0.21, 0.05, 3, 9), c: BONE2, p: [0, y, 0], r: [H, 0, 0], s: [1, 0.8, 1] })),
  { g: cyl(0.3, 0.2, 0.18, 8), c: 0xc92f55, p: [0, 0.46, 0] },
  ...both((k) => ({ g: cyl(0.065, 0.065, 0.4, 5), c: BONE, p: [k * 0.13, 0.22, 0] })), ...both((k) => ({ g: rbox(0.18, 0.1, 0.28, 0.04, 2), c: BONE2, p: [k * 0.14, 0.05, 0.05] })),
  ...both((k) => ({ g: sph(0.13, 6, 5), c: BONE2, p: [k * 0.33, 0.9, 0] })),
  // 右手弯刀
  { g: cyl(0.055, 0.055, 0.42, 5), c: BONE, p: [0.5, 0.76, 0.06], r: [0.8, 0, 0.6] },
  { g: ext([[-0.08, 0], [0.09, 0], [0.16, 0.35], [0.1, 0.72], [-0.12, 0.98], [-0.03, 0.62], [-0.06, 0.3]], 0.06), c: 0xb9c6de, ct: W, p: [0.66, 0.68, 0.2], r: [0.75, -0.9, -0.35] },
  { g: rbox(0.26, 0.07, 0.14, 0.03, 2), c: 0xffc83a, p: [0.66, 0.68, 0.2], r: [0.75, -0.9, -0.35] },
  ...(shield ? SHIELD : [{ g: cyl(0.055, 0.055, 0.42, 5), c: BONE, p: [-0.47, 0.74, 0.14], r: [1, 0, -0.35] }, { g: sph(0.1, 6, 5), c: BONE2, p: [-0.54, 0.64, 0.32] }]),
]);

// ———————————— 蝎子 ————————————
const TAILS = {
  up: [[0, 0.52, -0.62, 0.23], [0, 0.86, -0.95, 0.21], [0, 1.28, -0.98, 0.19], [0, 1.6, -0.7, 0.18], [0, 1.68, -0.28, 0.24]],
  out: [[0, 0.6, -0.55, 0.23], [0, 1.02, -0.45, 0.21], [0, 1.2, 0.05, 0.19], [0, 1.08, 0.6, 0.18], [0, 0.78, 1.12, 0.24]],
};
const tailGeo = (k) => {
  const T = TAILS[k], e = T[4], sting = k === 'up' ? { p: [0, e[1] - 0.12, e[2] + 0.34], r: [2.0, 0, 0] } : { p: [0, e[1] - 0.3, e[2] + 0.26], r: [2.5, 0, 0] };
  return [...T.map(([x, y, z, r], i) => ({ g: sph(r, 8, 6), c: i === 4 ? 0xe0327e : 0x5a2bb8, ct: i === 4 ? 0xff7ab0 : 0xb07aff, p: [x, y, z] })), { g: cone(0.12, 0.46, 6), c: 0xffe14a, ct: 0xfff6b0, ...sting }];
};
const PINCER = (k) => [
  { g: cyl(0.08, 0.09, 0.42, 5), c: 0x4a2398, p: [k * 0.5, 0.36, 0.48], r: [H, 0, -k * 0.7] },
  { g: sph(0.23, 8, 6), c: 0x6a35cf, ct: 0xc08cff, p: [k * 0.66, 0.4, 0.76], s: [0.95, 0.75, 1.1] },
  { g: cone(0.12, 0.44, 5), c: 0xc08cff, p: [k * 0.76, 0.42, 1.06], r: [H, 0, k * 0.22] }, { g: cone(0.09, 0.36, 5), c: 0xc08cff, p: [k * 0.54, 0.42, 1.04], r: [H, 0, -k * 0.3] },
];
const scorpionGeo = (tail) => merge([
  { g: sph(0.46, 12, 9), c: 0x5a2bb8, ct: 0xb07aff, p: [0, 0.42, 0.12], s: [1, 0.72, 1.05] },
  { g: sph(0.38, 10, 7), c: 0x5a2bb8, ct: 0xa468ff, p: [0, 0.44, -0.3], s: [1, 0.78, 1] },
  ...[-0.02, -0.3].map((z, i) => ({ g: tor(0.38 - i * 0.03, 0.05, 3, 9, Math.PI), c: 0xe9c8ff, p: [0, 0.45, z], r: [-0.12, 0, 0], s: [1.08, 0.86, 1] })),
  ...PINCER(-1), ...PINCER(1),
  ...[0.12, -0.12, -0.36].flatMap((z, i) => both((k) => ({ g: cone(0.055, 0.56, 4), c: 0x3d1d84, p: [k * 0.62, 0.2, z], r: [0, k * (0.3 - i * 0.35), -k * 2.15] }))),
  ...both((k) => ({ g: sph(0.12, 7, 5), c: 0xfff06a, p: [k * 0.16, 0.7, 0.4], s: [1, 1, 0.8] })),
  ...both((k) => ({ g: sph(0.055, 6, 5), c: EYE, p: [k * 0.145, 0.74, 0.48] })),
  ...(tail ? tailGeo(tail) : [{ g: sph(0.17, 8, 6), c: 0xfff0a0, p: [0, 0.52, -0.62] }]),
]);

// ———————————— 木乃伊 ————————————
const LINEN = 0xd2b88a, LINEN2 = 0xfff1cc, VOID = 0x5b2f8f;
/** 一圈绷带。p 为中心，tilt 缠歪的角度 */
const WRAP = (r, w, p, tilt, c = LINEN2) => ({ g: tor(r, w, 3, 10), c, p, r: [H + tilt, tilt * 0.7, 0] });
/** 头：绷带缠得七扭八歪，缝里透出幽紫，露出一大一小两只眼 */
const mummyHead = (y, z) => [
  { g: sph(0.42, 10, 7), c: VOID, ct: 0x7a4ab8, p: [0, y, z], s: [1, 0.96, 1] },
  WRAP(0.37, 0.1, [0, y - 0.2, z], -0.16, LINEN), WRAP(0.4, 0.08, [0, y - 0.02, z - 0.05], 0.2), WRAP(0.3, 0.1, [0, y + 0.22, z - 0.06], -0.2), WRAP(0.13, 0.1, [0.02, y + 0.35, z - 0.03], 0.12, LINEN),
  { g: sph(0.16, 8, 6), c: 0xffe14a, p: [0.15, y + 0.1, z + 0.37], r: [-0.4, 0, 0], s: [1, 1.05, 0.55] }, { g: sph(0.078, 6, 5), c: 0xff2f62, p: [0.14, y + 0.12, z + 0.46] },
  { g: sph(0.095, 7, 5), c: 0xffe14a, p: [-0.17, y + 0.08, z + 0.38], s: [1, 1, 0.6] }, { g: sph(0.045, 5, 4), c: 0xff2f62, p: [-0.165, y + 0.09, z + 0.44] },
  { g: rbox(0.15, 0.05, 0.44, 0.02, 2), c: LINEN2, p: [-0.2, y - 0.02, z - 0.52], r: [-0.55, 0.4, 0] },
];
const ARM = (k, y, z, l) => [{ g: cap(0.125, l, 2, 7), c: LINEN, ct: LINEN2, p: [k * 0.37, y, z + l * 0.5], r: [H, 0, 0] }, { g: sph(0.17, 7, 5), c: LINEN2, p: [k * 0.37, y, z + l + 0.14] }, { g: cyl(0.135, 0.135, 0.09, 7), c: VOID, p: [k * 0.37, y, z + l * 0.62], r: [H, 0, 0] }];
const LEGS = [
  ...both((k) => ({ g: cap(0.15, 0.24, 2, 7), c: LINEN, ct: LINEN2, p: [k * 0.17, 0.26, 0] })), ...both((k) => ({ g: rbox(0.24, 0.15, 0.36, 0.06, 2), c: LINEN2, p: [k * 0.18, 0.08, 0.06] })),
  ...both((k) => ({ g: cyl(0.158, 0.158, 0.07, 7), c: VOID, p: [k * 0.17, 0.34, 0], r: [0.2 * k, 0, 0.2] })),
];
/** 切口：亮紫的面 + 淡色芯 */
const STUMP = (p, r) => [{ g: cyl(0.27, 0.27, 0.05, 11), c: 0xc27dff, p, r }, { g: cyl(0.13, 0.13, 0.07, 8), c: 0xf0d0ff, p, r }];
const mummyGeo = () => merge([
  ...LEGS,
  { g: cyl(0.32, 0.28, 0.56, 10), c: VOID, p: [0, 0.76, 0] }, WRAP(0.29, 0.09, [0, 0.58, 0], 0.14, LINEN), WRAP(0.31, 0.09, [0, 0.78, 0], -0.16), WRAP(0.3, 0.09, [0, 0.96, 0], 0.1, LINEN),
  ...mummyHead(1.36, 0.02), ...ARM(-1, 0.98, 0.08, 0.5), ...ARM(1, 0.92, 0.08, 0.42),
  { g: rbox(0.13, 0.04, 0.5, 0.02, 2), c: LINEN2, p: [0.38, 0.66, 0.56], r: [1.2, 0, 0.1] },
]);
const legsGeo = () => merge([
  ...LEGS, { g: cyl(0.3, 0.27, 0.3, 11), c: VOID, p: [0, 0.6, 0] }, WRAP(0.28, 0.09, [0, 0.56, 0], 0.14), WRAP(0.29, 0.06, [0, 0.72, 0], 0, LINEN), ...STUMP([0, 0.76, 0]),
]);
const halfGeo = () => merge([
  { g: cyl(0.32, 0.3, 0.52, 10), c: VOID, p: [0, 0.3, -0.28], r: [H, 0, 0] }, ...STUMP([0, 0.3, -0.56], [H, 0, 0]),
  ...[[0.31, -0.08, LINEN2], [0.31, -0.27, LINEN], [0.3, -0.46, LINEN2]].map(([r, z, c], i) => ({ g: tor(r, 0.09, 3, 10), c, p: [0, 0.3, z], r: [(i - 1) * 0.12, 0, 0] })),
  ...mummyHead(0.5, 0.22), ...ARM(-1, 0.2, 0.2, 0.56), ...ARM(1, 0.2, 0.2, 0.4),
  // 拖在身后的绷带
  ...[[-0.18, 0.35, 0.7], [0.12, -0.25, 0.9], [0.24, 0.3, 0.55]].map(([x, a, l]) => ({ g: rbox(0.13, 0.05, l, 0.02, 2), c: LINEN2, p: [x, 0.07, -0.6 - l * 0.4], r: [0, a, 0] })),
]);

export function register(arch) {
  arch.define('cactus', cactusGeo, { max: 120, cut: 0xe6ffb0 });
  arch.define('needle', needleGeo, { max: 220, cut: W, shadow: false });
  arch.define('skeleton', () => skeletonGeo(true), { max: 160, cut: 0x6bffe0 });
  arch.define('skeletonbare', () => skeletonGeo(false), { max: 160, cut: 0x6bffe0 });
  arch.define('boneshield', () => merge(SHIELD), { max: 60, cut: 0xffe9a0 });
  arch.define('scorpion', () => scorpionGeo('up'), { max: 160, cut: 0xffe95c });
  arch.define('scorpionsting', () => scorpionGeo('out'), { max: 120, cut: 0xffe95c });
  arch.define('scorpionbare', () => scorpionGeo(null), { max: 120, cut: 0xffe95c });
  arch.define('scorpiontail', () => merge(tailGeo('out')), { max: 60, cut: 0xffe95c });
  arch.define('sandhump', () => merge([
    { g: dome(0.8, 12, 4, 0.5), c: 0x7a3c22, ct: 0xc87a3c, p: [0, -0.04, 0], s: [1, 0.62, 1.15] },
    ...[[0.5, 0.18, 0.5, 0.9], [-0.55, 0.14, 0.3, -0.7], [0.1, 0.12, -0.85, 0.2]].map(([x, y, z, r]) => ({ g: ico(0.22, 0), c: 0x8a4a28, ct: 0xd89050, p: [x, y, z], r: [0, r, 0], flat: true })),
    // 尾针露在外头，跟鲨鱼鳍一个道理
    { g: sph(0.27, 9, 7), c: 0x7a3fd0, ct: 0xc08aff, p: [0, 0.56, -0.05] }, { g: cone(0.2, 0.72, 6), c: 0xe0a01f, ct: 0xffe95c, p: [0, 1, 0.1], r: [0.4, 0, 0] },
  ]), { max: 40, shadow: false });
  arch.define('mummy', mummyGeo, { max: 160, cut: 0xc27dff });
  arch.define('mummylegs', legsGeo, { max: 120, cut: 0xc27dff });
  arch.define('mummyhalf', halfGeo, { max: 120, cut: 0xc27dff });
}

function breakShield(e, hit, G) {
  e.shield = false; e.arch = G.arch.get('skeletonbare'); e.stun = 0.9; e.r = e.r0;
  if (e.warn) G.enemies.cancel(e);
  G.enemies.matrix(e, M);
  const x = e.x + Math.sin(e.ang) * 0.6, z = e.z + Math.cos(e.ang) * 0.6;
  G.debris.cut(G.arch.get('boneshield'), M, { x, y: 0.8 * e.scale, z }, { x: Math.cos(e.ang), y: 0.35, z: -Math.sin(e.ang) }, { dir: hit.dir, power: 1.3 });
  G.fx.burst(x, 1, z, { n: 12, colors: [0x35d6c0, 0xffc83a, W], speed: [4, 11], up: [2, 8], size: [0.14, 0.32], shape: SH.shard, g: 18 });
  G.fx.ring(x, z, 2.6, { color: 0x6bffe0 }); G.fx.text(e.x, e.h + 0.6, e.z, '破盾', { size: 25, color: '#6bffe0', pop: 1.9, life: 0.85 });
  G.view.shake(0.16); G.audio.play('break', { x: e.x });
  if (!hit.raw) G.sword.grow(0.07);
}
/** 尾巴被斩断：从此只会乱跑，白送的一串 */
function cutTail(e, hit, G) {
  e.tail = false; G.enemies.matrix(e, M);
  G.debris.toss(G.arch.get('scorpiontail'), M, { dir: hit.dir, vy: 9, vh: 4, life: 1.5 });
  e.arch = G.arch.get('scorpionbare'); unwarn(e); ai.set(e, 'panic'); e.run = angOf(e.x - G.hero.x, e.z - G.hero.z);
  G.fx.pop(e.x, 0.9, e.z, 0xffe95c, 1.2); G.fx.text(e.x, e.h + 0.7, e.z, '断尾', { size: 23, color: '#ffe14a', pop: 1.9, life: 0.85 });
  G.audio.play('slice', { x: e.x, tip: true }); G.sword.grow(0.07);
}

const DIG = new Set(['sink', 'under', 'wind']);
/** 回到地面上（可以被砍、被串） */
function surface(e, G) { if (e.hump) { G.enemies.addTarget(e); e.hump = false; } e.under = e.act = false; e.yOff = 0; e.arch = G.arch.get(e.tail ? 'scorpion' : 'scorpionbare'); e.dig = rand(4.5, 7.5); }
/** 钻沙：下潜 → 顶着沙包绕到主角背后 → 亮圈 → 破土 */
function burrow(e, dt, G, d) {
  const h = G.hero;
  if (e.state === 'sink') {
    const p = Math.min(1, e.st / 0.4); e.yOff = -e.h * 1.3 * p * p; e.tiltX = 0.7 * p; e.tiltZ = Math.sin(e.st * 50) * 0.1; if (Math.random() < dt * 40) G.fx.dust(e.x, 0.1, e.z, 1, 0.5, 0xf4dcae);
    if (p >= 1) { ai.set(e, 'under'); G.enemies.removeTarget(e); e.hump = true; e.arch = G.arch.get('sandhump'); e.yOff = 0; e.tiltX = e.tiltZ = 0; }
    return;
  }
  e.tiltX = e.tiltZ = 0; e.squash = 1 + Math.sin(e.st * 24) * 0.07; e.sqV = 0;
  if (Math.random() < dt * (e.state === 'under' ? 24 : 7)) G.fx.dust(e.x - Math.sin(e.ang) * e.r, 0.1, e.z - Math.cos(e.ang) * e.r, 1, 0.4, 0xf4dcae);
  if (e.state === 'under') { // 目标是主角背后脚跟，不从正脸冒；几只一起来就各占一边
    const a = h.aimAng + Math.PI + e.side * 0.7, r = 1 * h.scale + e.r * 0.5, tx = h.x + Math.sin(a) * r, tz = h.z + Math.cos(a) * r, dx = tx - e.x, dz = tz - e.z, l = Math.hypot(dx, dz), v = 9 + Math.min(12, d * 0.45);
    e.ang = angOf(dx, dz); ai.walk(e, Math.min(v, l / dt), dt);
    if (l < 0.5 || e.st > 3) { ai.set(e, 'wind'); telegraph(e, G, 'circle', { r: span(e, 1.5), life: 0.8, follow: e, color: 0xc24bff }); G.audio.play('charge', { x: e.x, vol: 0.6, pitch: 1.3 }); }
  } else if (e.st >= 0.8) {
    const R = span(e, 1.5); unwarn(e); surface(e, G); ai.set(e, 'stuck'); e.pop = true; e.ang = ai.toHero(e, G); e.squash = 1.5; e.yOff = 0.5; e.arch = G.arch.get('scorpionsting');
    G.fx.dust(e.x, 0.2, e.z, 12, 1, 0xf4dcae); G.fx.ring(e.x, e.z, R * 1.1, { color: 0xffe0a0, life: 0.3 }); G.fx.burst(e.x, 0.3, e.z, { n: 10, colors: [0xf4dcae, 0xe0a868], speed: [3, 7], up: [5, 10], size: [0.16, 0.34], shape: SH.puff, g: 16 }); G.audio.play('slam', { x: e.x, vol: 0.5 });
    if (inside(G, e.x, e.z, R)) h.hurt(1, e.x, e.z);
  }
}

export const defs = {
  cactus: {
    id: 'cactus', name: '仙人球', hp: 24, speed: 0.9, r: 0.68, h: 1.5, dmg: 1, coin: 2, color: 0x6fdc62, juice: 0xe6ffb0, weight: 4,
    init(e, G) { warm(G, 'needle'); e.k = 0; e.cd = first(G, 1, 2.4); },
    ai(e, dt, G) {
      e.st += dt; e.cd -= dt;
      const d = ai.distHero(e, G);
      ai.turn(e, ai.toHero(e, G), 3, dt);
      if (e.state === 'wind') { // 深吸一口气，越鼓越圆
        const p = Math.min(1, e.st / 0.95);
        puff(e, 1 + 0.42 * ease.outQuad(p) + 0.03 * Math.sin(e.st * 46) * p); e.tiltX = 0; e.tiltZ = Math.sin(e.st * 44) * 0.05 * p; e.yOff = 0;
        if (p >= 1) {
          unwarn(e); ai.set(e, 'idle'); e.squash = 0.6; e.sqV = 0; e.cd = rand(2.3, 3.4);
          // 单数轮有一根正对主角（等着被斩碎），双数轮错开半格
          const n = e.elite ? 14 : 8, R = e.r * 0.9, a0 = e.ang + (e.k++ % 2) * Math.PI / n;
          for (let i = 0; i < n; i++) { const a = a0 + i / n * TAU; G.shots.fire({ x: e.x + Math.sin(a) * R, z: e.z + Math.cos(a) * R, y: 0.8, ang: a, speed: 6.4 + d * 0.12, r: 0.26 * G.hero.girth, life: 3, color: 0xff5a96, arch: 'needle', scale: 1.25 * G.hero.girth }); }
          G.fx.ring(e.x, e.z, 2.2, { color: 0xe6ffb0, life: 0.28 }); G.audio.play('spit', { x: e.x });
        }
      } else {
        e.tiltZ = Math.sin(e.t * 2.4) * 0.07;
        if (d > 10) { ai.walk(e, e.def.speed, dt); ai.hop(e, 2.2, 0.1, dt); } else e.yOff = 0;
        if (e.cd <= 0 && inAim(G, d, lurk(G))) { ai.set(e, 'wind'); telegraph(e, G, 'circle', { r: e.r + 0.75, life: 0.95, follow: e, color: 0xff5a96 }); }
      }
    },
    pose(e, dt) { pace(e); if (e.state !== 'wind') puff(e, ai.damp(e.puffK ?? 1, 1, 14, dt)); },
    /** 趁它鼓起来时砍爆：憋着的刺全扎向它的同伙 */
    onDeath(e, hit, G) {
      if (swept(hit)) return;
      G.fx.burst(e.x, 1.1, e.z, { n: 5, colors: [0xff3f8a, 0xff9ac0], speed: [2, 6], up: [3, 7], size: [0.16, 0.28], shape: SH.leaf, g: 7 });
      if (e.state !== 'wind' || e.st < 0.12) return;
      const n = e.elite ? 16 : 10, raw = might(G, 1.25);
      for (let i = 0; i < n; i++) {
        const a = e.ang + i / n * TAU;
        G.shots.fire({ x: e.x, z: e.z, y: 0.9, ang: a, speed: 15, r: 0.4, life: 0.62, color: 0xe6ffb0, arch: 'needle', scale: 1.7, friendly: true, pierce: true, onHit: (t) => G.combat.strike(t, { kind: 'blast', raw, ang: a, dir: a, sign: 1, knock: 0.9, noGrow: true }) });
      }
      G.fx.ring(e.x, e.z, 4, { color: 0xe6ffb0, life: 0.35 }); G.fx.text(e.x, 1.9, e.z, '扎回去', { size: 22, color: '#e6ffb0', life: 0.8 }); G.view.shake(0.12); G.audio.play('explode', { x: e.x, vol: 0.5, pitch: 1.4 }); G.sword.grow(0.05);
    },
  },

  skeleton: {
    id: 'skeleton', name: '骷髅盾兵', hp: 21, speed: 2.7, r: 0.5, h: 1.55, dmg: 1, coin: 2, color: 0xfff3d0, juice: 0x6bffe0, weight: 1.3, touch: false,
    init(e, G) { warm(G, 'skeletonbare', 'boneshield'); e.shield = true; e.r0 = e.r; },
    /** 正面 ±60° 横砍一律挡下，要么捅，要么绕到背后。"锋"练到大以后铁甲当纸切，盾也算 */
    onHit(e, hit, G) {
      if (!e.shield || hit.raw) return;
      if (heavy(hit) || G.stats.edge >= 2) { breakShield(e, hit, G); return; }
      if (Math.abs(angDiff(e.ang, hit.ang + Math.PI)) >= Math.PI / 3) return;
      e.vx += Math.sin(hit.ang) * 3.5; e.vz += Math.cos(hit.ang) * 3.5; e.tiltX = -0.3; hint(G, 'shield', 2.6, e.x, e.h + 0.6, e.z, '砍不动，串它');
      return { block: true };
    },
    ai(e, dt, G) {
      e.st += dt; e.cd -= dt;
      const d = ai.distHero(e, G), a = ai.toHero(e, G), R = span(e, 1.75), wind = e.shield ? 0.62 : 0.48;
      if (e.state === 'wind') { // 举刀后仰
        const p = Math.min(1, e.st / (wind * 0.6)); e.yOff = 0; e.tiltZ = 0; e.tiltX = -0.34 * p; turnBy(e, a, 0.7, dt);
        if (e.warn) e.warn.mesh.rotation.y = e.ang;
        if (e.st > wind) { unwarn(e); ai.set(e, 'hit'); e.tiltX = 0.55; e.squash = 0.85; if (inSector(e, G, R, 0.85)) G.hero.hurt(1, e.x, e.z); G.fx.burst(e.x + Math.sin(e.ang) * 1.3, 0.8, e.z + Math.cos(e.ang) * 1.3, { n: 4, color: W, ang: e.ang, spread: 0.9, speed: [5, 9], up: [0, 1], size: [0.14, 0.24], life: [0.12, 0.2], shape: SH.streak, g: 0 }); G.audio.play('swing', { x: e.x, len: 2, vol: 0.4 }); }
      } else if (e.state === 'hit') { e.tiltX *= Math.exp(-8 * dt); if (e.st < 0.1 && d > 1.1) ai.walk(e, 6, dt); if (e.st > 0.5) { ai.set(e, 'idle'); e.cd = rand(0.8, 1.5); } }
      else {
        const off = turnBy(e, a, e.shield ? 1.5 : 5, dt), k = off < 0.6 ? 1 : 0.3; // 举着大盾转身很慢
        e.tiltX = ai.damp(e.tiltX, e.shield ? 0.06 : 0.16, 9, dt);
        if (d > R - 0.55) { ai.walk(e, e.def.speed * (e.shield ? 1 : 1.45) * k, dt); ai.hop(e, e.shield ? 2.4 : 3.8, 0.17, dt); }
        else { e.yOff = 0; e.tiltZ = 0; if (e.cd <= 0 && off < 0.5) { ai.set(e, 'wind'); telegraph(e, G, 'sector', { r: R, ang: e.ang, half: 0.85, life: wind, follow: e }); } }
      }
    },
    pose(e, dt, G) { pace(e); if (!e.shield && e.arch.name === 'skeleton') e.arch = G.arch.get('skeletonbare'); }, // 去当贼的把盾扔了
  },

  // 剑够不着的地方它就钻进沙里，从剑底下过来，在你背后破土。沙包一路拱着走，冒头前地上亮圈；冒出来卡住的那一会儿最好串
  scorpion: {
    id: 'scorpion', name: '倒钩蝎', hp: 18, speed: 4.4, r: 0.66, h: 0.95, dmg: 1, coin: 2, color: 0xa468ff, juice: 0xffe95c, weight: 1.1, touch: false,
    init(e, G) { warm(G, 'scorpionsting', 'scorpionbare', 'scorpiontail', 'sandhump'); e.tail = true; e.side = randSign(); e.sideT = rand(1, 2.4); e.cd = rand(1, 2.2); e.dig = Math.random() < 0.4 ? 0 : first(G, 0.2, 2.4); }, // 有的一落地就往沙里钻
    onHit(e, hit, G) { // 尾巴卡在地里（或被甜区扫中）时会被斩断
      if (e.tail && !hit.raw && hit.amount < e.hp && !heavy(hit) && (e.state === 'stuck' || hit.tip)) cutTail(e, hit, G);
    },
    ai(e, dt, G) {
      e.st += dt; e.cd -= dt; e.dig -= dt;
      const h = G.hero, d = ai.distHero(e, G), a = ai.toHero(e, G), R = 3.9 * (0.3 + 0.7 * e.scale) + e.r * 0.4;
      if (e.under) { burrow(e, dt, G, d); return; }
      if (e.state === 'wind') { // 压低身子，尾巴高高扬起
        const p = Math.min(1, e.st / 0.62); e.tiltX = -0.32 * ease.outQuad(p); e.tiltZ = Math.sin(e.st * 34) * 0.05 * p; e.squash = 1 + 0.18 * p; e.sqV = 0; e.yOff = 0;
        if (p >= 1) {
          unwarn(e); ai.set(e, 'stuck'); e.tiltX = 0.42; e.squash = 0.8; e.tiltZ = 0;
          const x = e.x + Math.sin(e.ang) * 2.4 * e.scale, z = e.z + Math.cos(e.ang) * 2.4 * e.scale;
          G.fx.burst(x, 0.3, z, { n: 7, colors: [0xffe95c, 0xff7ab0], ang: e.ang, spread: 0.35, speed: [6, 14], up: [1, 4], size: [0.16, 0.3], life: [0.14, 0.3], shape: SH.streak }); G.fx.dust(x, 0.1, z, 5, 0.5); G.audio.play('thrust', { x: e.x, len: 3, vol: 0.5 });
          if (inSector(e, G, R, 0.3)) h.hurt(1, e.x, e.z);
        }
      } else if (e.state === 'stuck') { // 尾针扎进地里拔不出来：破绽
        if (e.st < 0.1 && !e.pop) ai.walk(e, 15, dt);
        const k = Math.exp(-6 * e.st); e.tiltX = 0.12 + 0.3 * k; e.tiltZ = e.st > 0.35 ? Math.sin(e.st * 30) * 0.08 : 0; e.yOff = ai.damp(e.yOff, 0, 14, dt);
        if (e.st > (e.pop ? 1.4 : 1)) { ai.set(e, 'idle'); e.pop = false; e.squash = 1.3; e.cd = rand(1.4, 2.6); G.fx.dust(e.x + Math.sin(e.ang) * 1.6, 0.1, e.z + Math.cos(e.ang) * 1.6, 3, 0.4); }
      } else if (e.state === 'panic') { // 没尾巴了，慌不择路
        const w = e.run + Math.sin(e.st * 9) * 0.9; ai.turn(e, w, 12, dt); ai.walk(e, e.def.speed * 1.5, dt); ai.hop(e, 7, 0.12, dt); e.tiltX = 0;
        if (e.st > 1.7) { ai.set(e, 'idle'); e.cd = 0.5; }
      } else if (!e.tail) { ai.turn(e, a, 6, dt); ai.walk(e, e.def.speed * (d > 3 ? 1.1 : 0), dt); ai.hop(e, 6, 0.1, dt); e.tiltX = 0.08; }
      else { // 面朝主角横着走，像螃蟹一样绕圈
        if ((e.sideT -= dt) <= 0) { e.sideT = rand(1.2, 2.8); e.side *= -1; }
        ai.turn(e, a, 9, dt);
        const v = e.def.speed, far = lurk(G, 6), out = d > far - 1 && far > 7; // 剑比它的尾巴长：在圈外等着钻
        if (d > far + 1.5) ai.walk(e, v, dt, a + e.side * 0.35);
        else { ai.walk(e, v * 0.85, dt, a + e.side * H); if (!out) ai.walk(e, clamp((d - 3.6 * e.scale) * 1.6, -2.6, 2.6), dt, a); }
        e.hopT = (e.hopT ?? rand(1)) + dt * 6; const s = Math.sin(e.hopT * Math.PI); e.yOff = Math.abs(s) * 0.09; e.tiltZ = -e.side * 0.13 + s * 0.07; e.tiltX = ai.damp(e.tiltX, 0, 8, dt);
        if (e.cd <= 0 && d < R - 0.2) { ai.set(e, 'wind'); e.ang = a; telegraph(e, G, 'sector', { r: R, ang: a, half: 0.3, life: 0.62, follow: e }); }
        else if (e.dig <= 0 && d > 4.5 && d < far + 7) {
          let n = 0; for (const o of G.enemies.list) if (o.under) n++;
          if (n < 3) { ai.set(e, 'sink'); e.under = true; e.act = true; G.audio.play('burrow', { x: e.x }); } else e.dig = rand(0.4, 1.2);
        }
      }
    },
    pose(e, dt, G) {
      pace(e);
      if (e.under && (!DIG.has(e.state) || e.steal || e.thief)) { surface(e, G); ai.set(e, 'idle'); } // 在地下被打断、惦记上了断剑：钻出来
      if (!e.tail) return;
      const want = e.state === 'stuck' ? 'scorpionsting' : 'scorpion'; if (e.arch.name !== want && !e.hump) e.arch = G.arch.get(want);
    },
  },

  mummy: {
    id: 'mummy', name: '木乃伊', hp: 21, speed: 2.5, r: 0.5, h: 1.6, dmg: 1, coin: 2, color: 0xfff0c8, juice: 0xc27dff, weight: 1.2, touch: false,
    init(e, G) { warm(G, 'mummylegs', 'mummyhalf'); },
    onHit(e, hit, G) { // 会被这一下砍倒 → 只让下半身变成碎块（竖劈的突刺和奥义则一刀两断，直接送走）
      e.halve = !swept(hit) && !heavy(hit);
      if (e.halve && hit.amount * (e.frozenT > 0 ? 1.5 : 1) >= e.hp) e.arch = G.arch.get('mummylegs');
    },
    ai(e, dt, G) {
      e.st += dt; e.cd -= dt;
      const d = ai.distHero(e, G), a = ai.toHero(e, G), R = span(e, 2.1);
      if (e.state === 'wind') { // 双臂高举
        const p = Math.min(1, e.st / 0.4); e.tiltX = -0.42 * ease.outQuad(p); e.tiltZ = Math.sin(e.st * 22) * 0.06; e.yOff = 0;
        if (e.st > 0.66) { unwarn(e); ai.set(e, 'hit'); e.tiltX = 0.62; e.squash = 0.8; if (inSector(e, G, R, 0.8)) G.hero.hurt(1, e.x, e.z); G.audio.play('thud', { x: e.x, vol: 0.35 }); G.fx.dust(e.x + Math.sin(e.ang), 0.2, e.z + Math.cos(e.ang), 4, 0.5); }
      } else if (e.state === 'hit') { e.tiltX *= Math.exp(-5 * dt); if (e.st < 0.12 && d > 1.1) ai.walk(e, 8, dt); if (e.st > 0.65) { ai.set(e, 'idle'); e.cd = rand(0.7, 1.5); } }
      else { // 拖着脚一步一顿
        ai.turn(e, a, 4, dt); e.hopT = (e.hopT ?? rand(1)) + dt * 1.7; const s = Math.sin(e.hopT * Math.PI);
        e.tiltZ = s * 0.2; e.tiltX = 0.1 + 0.08 * Math.abs(s); e.yOff = Math.max(0, Math.abs(s) - 0.5) * 0.2;
        if (d > R - 0.7) ai.walk(e, e.def.speed * (0.45 + 1.1 * s * s), dt);
        else if (e.cd <= 0) { ai.set(e, 'wind'); e.ang = a; telegraph(e, G, 'sector', { r: R, ang: a, half: 0.8, life: 0.66, follow: e }); }
      }
    },
    pose: (e) => pace(e),
    onDeath(e, hit, G) {
      G.fx.burst(e.x, 1, e.z, { n: 6, colors: [LINEN2, LINEN, 0xc27dff], speed: [2, 7], up: [2, 6], size: [0.16, 0.32], shape: SH.leaf, g: 7 });
      if (!e.halve || swept(hit)) return;
      const c = rise(G, 'mummyhalf', e, 14, e.elite ? { scale: 1.45, hpMul: 3 } : {});
      if (!c) return;
      ai.set(c, 'rise'); c.vx = Math.sin(hit.ang ?? 0) * 7; c.vz = Math.cos(hit.ang ?? 0) * 7; c.yOff = 0.8;
    },
  },
  mummyhalf: {
    id: 'mummyhalf', name: '半截木乃伊', hp: 9, speed: 4.6, r: 0.48, h: 0.8, dmg: 1, coin: 1, coinP: 0.1, color: 0xfff0c8, juice: 0xc27dff, weight: 0.8, touch: false, noElite: true, noLeap: true, // 它自己就会扑
    onHit(e) { if (e.state === 'pounce' || e.state === 'rise') { unwarn(e); ai.set(e, 'hit'); } }, // 半空被打落
    ai(e, dt, G) {
      e.st += dt; e.cd -= dt;
      const d = ai.distHero(e, G), a = ai.toHero(e, G), R = 0.4 + 0.75 * e.scale;
      switch (e.state) {
        case 'rise': { // 上半身被砍飞，啪叽落地
          const p = Math.min(1, e.st / 0.42); e.yOff = 0.8 * (1 - p) + Math.sin(p * Math.PI) * 0.9; e.tiltX = -0.9 * (1 - p);
          if (p >= 1) { ai.set(e, 'hit'); e.yOff = 0; e.squash = 0.55; e.sqV = 0; e.cd = 0.7; G.fx.dust(e.x, 0.1, e.z, 4, 0.5); }
          break;
        }
        case 'wind': // 撑起双臂
          e.squash = 1 - 0.3 * Math.min(1, e.st / 0.25); e.sqV = 0; e.tiltX = -0.3; e.yOff = 0; ai.turn(e, angOf(e.tx - e.x, e.tz - e.z), 14, dt);
          if (e.st > 0.4) { ai.set(e, 'pounce'); e.x0 = e.x; e.z0 = e.z; e.squash = 1.35; e.sqV = 0; }
          break;
        case 'pounce': { // 扑到预警圈里
          const p = Math.min(1, e.st / 0.36);
          e.x = e.x0 + (e.tx - e.x0) * p; e.z = e.z0 + (e.tz - e.z0) * p; e.yOff = Math.sin(p * Math.PI) * 1.2; e.tiltX = -0.5 + 1.1 * p;
          if (p >= 1) { e.yOff = 0; unwarn(e); ai.set(e, 'hit'); e.squash = 0.55; e.sqV = 0; e.cd = rand(1.2, 2.2); G.fx.dust(e.x, 0.1, e.z, 5, 0.6); G.audio.play('thud', { x: e.x, vol: 0.3 }); if (inside(G, e.x, e.z, R)) G.hero.hurt(1, e.x, e.z); }
          break;
        }
        case 'hit': e.tiltX = ai.damp(e.tiltX, 0, 9, dt); e.yOff = Math.max(0, e.yOff - dt * 7); if (e.st > 0.5) ai.set(e, 'idle'); break;
        default: { // 两只手交替往前扒
          ai.turn(e, a, 6, dt); e.hopT = (e.hopT ?? rand(1)) + dt * 2.8; const s = Math.sin(e.hopT * Math.PI);
          e.tiltZ = s * 0.16; e.tiltX = 0.06; e.yOff = 0; e.ang += s * dt * 1.6;
          if (d > 1.6) ai.walk(e, e.def.speed * (0.35 + 1.25 * s * s), dt);
          if (Math.random() < dt * 6) G.fx.dust(e.x - Math.sin(e.ang) * 0.6, 0.1, e.z - Math.cos(e.ang) * 0.6, 1, 0.3, 0xf4dcae);
          if (e.cd <= 0 && d < 4.2) { ai.set(e, 'wind'); e.tx = G.hero.x; e.tz = G.hero.z; telegraph(e, G, 'circle', { x: e.tx, z: e.tz, r: R, life: 0.76 }); }
        }
      }
    },
    pose(e, dt, G) { pace(e, e.st + (e.state === 'pounce' ? 0.4 : 0)); unveil(e, dt, G); },
  },
};
