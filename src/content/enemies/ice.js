// 霜月剑冢的怪：雪人、冰傀儡、剑灵、冰术士。
import * as THREE from 'three';
import { merge, sph, cone, rbox, cyl, ico, tor, lathe, ext, dome } from '../../render/geo.js';
import { ai } from '../../play/enemies.js';
import { SH } from '../../render/fx.js';
import { TAU, angOf, clamp, damp, dist2, ease, rand, randSign } from '../../core/util.js';
import { ahead, at, bite, busy, every, first, heavy, inAim, inside, lob, lurk, pace, puddle, rig, sprouting, swept, telegraph, unwarn } from './kit.js';

const EYE = 0x24123f, W = 0xffffff;
const PI = Math.PI;
const LM = new THREE.Matrix4(), LP = new THREE.Vector3(), LQ = new THREE.Quaternion(), LE = new THREE.Euler(), LS = new THREE.Vector3();

// ———————————— 模型 ————————————
const snowBody = () => [
  { g: sph(0.52, 13, 9), c: 0x7fa8ff, ct: W, p: [0, 0.46, 0], s: [1.08, 0.94, 1.04] },
  { g: tor(0.3, 0.095, 5, 12), c: 0xff3f5e, p: [0, 0.9, 0.01], r: [PI / 2, 0, 0], s: [1, 1, 1.05] },
  { g: rbox(0.17, 0.4, 0.09, 0.04, 2), c: 0xff3f5e, ct: 0xff7a86, p: [0.24, 0.7, 0.36], r: [-0.35, 0.3, 0.2] },
  { g: rbox(0.18, 0.08, 0.1, 0.03, 2), c: 0xffe14a, p: [0.275, 0.55, 0.42], r: [-0.35, 0.3, 0.2] },
  { g: sph(0.055, 6, 5), c: EYE, p: [-0.02, 0.62, 0.5] }, { g: sph(0.055, 6, 5), c: EYE, p: [-0.02, 0.42, 0.53] },
  { g: cyl(0.035, 0.05, 0.46, 5), c: 0x8a5230, p: [-0.62, 0.86, 0.02], r: [0, 0, 0.75] }, { g: cyl(0.035, 0.05, 0.46, 5), c: 0x8a5230, p: [0.62, 0.86, 0.02], r: [0, 0, -0.75] },
  { g: sph(0.14, 7, 5), c: 0x2f6bff, ct: 0x5f9bff, p: [-0.8, 1.06, 0.02] }, { g: sph(0.14, 7, 5), c: 0x2f6bff, ct: 0x5f9bff, p: [0.8, 1.06, 0.02] },
  { g: ico(0.07, 0), c: 0x5f9bff, p: [-0.69, 1.1, 0.08] }, { g: ico(0.07, 0), c: 0x5f9bff, p: [0.69, 1.1, 0.08] },
];
// 头部以颈部为原点，单独成一个原型：被斩后会滚走
const snowHead = (y = 0) => [
  { g: sph(0.4, 13, 9), c: 0xa8c8ff, ct: W, p: [0, y + 0.36, 0] },
  { g: cone(0.1, 0.44, 7), c: 0xff7a1f, ct: 0xffb347, p: [0, y + 0.34, 0.56], r: [PI / 2, 0, 0] },
  { g: sph(0.068, 7, 6), c: EYE, p: [-0.16, y + 0.46, 0.34], s: [0.85, 1.35, 0.6] }, { g: sph(0.068, 7, 6), c: EYE, p: [0.16, y + 0.46, 0.34], s: [0.85, 1.35, 0.6] },
  { g: sph(0.06, 6, 5), c: 0xff9ab0, p: [-0.27, y + 0.32, 0.28], s: [1.2, 0.7, 0.5] }, { g: sph(0.06, 6, 5), c: 0xff9ab0, p: [0.27, y + 0.32, 0.28], s: [1.2, 0.7, 0.5] },
  { g: cyl(0.42, 0.45, 0.07, 14), c: 0x4b2f9e, p: [0.03, y + 0.64, -0.05], r: [-0.2, 0, -0.1] },
  { g: cyl(0.31, 0.27, 0.36, 12), c: 0x4b2f9e, ct: 0x7f5be0, p: [0.05, y + 0.84, -0.09], r: [-0.2, 0, -0.1] },
  { g: cyl(0.295, 0.285, 0.1, 12), c: 0xffd23d, p: [0.035, y + 0.72, -0.065], r: [-0.2, 0, -0.1] },
];

const STONE = 0x3344b8, STONE2 = 0x6f8cf2, ICE = 0x2f9df0, ICE2 = 0xa6ecff;
const crystal = (x, y, z, rx, rz, s, c = ICE, ct = ICE2) => ({ g: cone(0.2, 0.85, 5), c, ct, p: [x, y, z], r: [rx, 0, rz], s, flat: true });
const golemCore = (bare) => [
  { g: rbox(0.54, 0.6, 0.6, 0.16, 2), c: 0x26308a, ct: STONE, p: [-0.4, 0.3, 0] }, { g: rbox(0.54, 0.6, 0.6, 0.16, 2), c: 0x26308a, ct: STONE, p: [0.4, 0.3, 0] },
  { g: ico(0.86, 1), c: bare ? 0x3b2a9a : 0x26308a, ct: bare ? 0x7a62f0 : STONE2, p: [0, 1.22, -0.05], s: [1.16, 0.95, 0.92], flat: true },
  { g: ico(0.46, 1), c: STONE, ct: STONE2, p: [0, 1.76, 0.62], s: [1.05, 0.9, 1], flat: true },
  { g: rbox(0.62, 0.22, 0.4, 0.07, 2), c: 0x26308a, ct: STONE, p: [0, 1.48, 0.88] }, { g: cone(0.08, 0.2, 4), c: ICE2, p: [-0.2, 1.64, 1.02], flat: true }, { g: cone(0.08, 0.2, 4), c: ICE2, p: [0.2, 1.64, 1.02], flat: true },
  { g: sph(0.1, 7, 6), c: bare ? 0xff5a3d : 0xffe95a, p: [-0.2, 1.84, 0.99], r: [-0.5, 0, -0.25], s: [1.4, bare ? 0.9 : 1.15, 0.6] }, { g: sph(0.1, 7, 6), c: bare ? 0xff5a3d : 0xffe95a, p: [0.2, 1.84, 0.99], r: [-0.5, 0, 0.25], s: [1.4, bare ? 0.9 : 1.15, 0.6] },
];
const golemIce = () => [
  // 冰甲：头盔、双肩、背上的晶簇
  { g: dome(0.52, 7, 3, 0.45), c: ICE, ct: ICE2, p: [0, 1.9, 0.48], r: [-0.12, 0, 0], flat: true },
  { g: rbox(0.74, 0.13, 0.2, 0.05, 2), c: 0x7fd8ff, p: [0, 2.04, 0.86], r: [-0.2, 0, 0] },
  { g: ico(0.52, 1), c: ICE, ct: ICE2, p: [-0.92, 1.72, 0], s: [1.05, 0.85, 1.1], flat: true }, { g: ico(0.52, 1), c: ICE, ct: ICE2, p: [0.92, 1.72, 0], s: [1.05, 0.85, 1.1], flat: true },
  { g: ico(0.62, 1), c: 0x2380e0, ct: 0x7fd4ff, p: [0, 1.8, -0.42], s: [1.2, 0.75, 0.9], flat: true },
  crystal(0, 2.4, -0.45, -0.3, 0, 1.35, 0xff5fc8, 0xffd6f2), crystal(-0.42, 2.25, -0.5, -0.45, 0.4, 1), crystal(0.42, 2.25, -0.5, -0.45, -0.4, 1),
  crystal(-1.05, 2.22, -0.05, -0.1, 0.5, 0.8), crystal(1.05, 2.22, -0.05, -0.1, -0.5, 0.8),
  { g: rbox(0.4, 0.42, 0.16, 0.05, 2), c: ICE, ct: ICE2, p: [-0.42, 1.06, 0.72], r: [0.05, -0.4, 0.15] }, { g: rbox(0.4, 0.42, 0.16, 0.05, 2), c: ICE, ct: ICE2, p: [0.42, 1.06, 0.72], r: [0.05, 0.4, -0.15] },
];
const golemBare = () => [
  // 甲碎之后：露出发烫的裂纹，背上只剩断茬
  ...[[-0.3, 1.86, 0.02, 0.5, 0.5], [0.28, 1.92, -0.1, -0.7, 0.55], [0, 1.98, -0.36, 1.2, 0.6], [-0.6, 1.62, 0.2, 0.9, 0.4], [0.62, 1.58, 0.22, -0.4, 0.42]].map(([x, y, z, ry, l]) => ({ g: rbox(0.13, 0.16, l * 1.25, 0.03, 1), c: 0xff4fb0, ct: 0xffb0dc, p: [x, y, z], r: [-0.15, ry, x * -0.7] })),
  crystal(0, 2.12, -0.5, -0.5, 0, 0.8, 0xff3fa8, 0xffc4ea), crystal(-0.34, 1.98, -0.6, -0.7, 0.45, 0.6, 0xff3fa8, 0xffc4ea), crystal(0.36, 1.96, -0.6, -0.7, -0.45, 0.6, 0xff3fa8, 0xffc4ea),
  { g: ico(0.36, 1), c: 0x3b2a9a, ct: 0x7a62f0, p: [-0.88, 1.6, 0], flat: true }, { g: ico(0.36, 1), c: 0x3b2a9a, ct: 0x7a62f0, p: [0.88, 1.6, 0], flat: true },
  { g: rbox(0.36, 0.13, 0.2, 0.04, 1), c: 0x26308a, p: [-0.2, 2.03, 0.92], r: [-0.3, 0, -0.35] }, { g: rbox(0.36, 0.13, 0.2, 0.04, 1), c: 0x26308a, p: [0.2, 2.03, 0.92], r: [-0.3, 0, 0.35] },
];
const golemFist = (x = 0, y = 0, z = 0) => [
  { g: ico(0.46, 1), c: 0x26308a, ct: STONE2, p: [x, y, z], s: [1, 1, 1.12], flat: true },
  { g: ico(0.45, 1), c: ICE, ct: ICE2, p: [x, y + 0.15, z + 0.1], s: [0.98, 0.78, 1.05], flat: true },
  { g: cone(0.13, 0.34, 5), c: ICE, ct: ICE2, p: [x - 0.22, y + 0.12, z + 0.62], r: [PI / 2, 0, 0], flat: true }, { g: cone(0.13, 0.34, 5), c: ICE, ct: ICE2, p: [x, y + 0.14, z + 0.66], r: [PI / 2, 0, 0], flat: true }, { g: cone(0.13, 0.34, 5), c: ICE, ct: ICE2, p: [x + 0.22, y + 0.12, z + 0.62], r: [PI / 2, 0, 0], flat: true },
];

const flatten = [PI / 2, 0, 0]; // 把 XY 轮廓放平：+y → +z
const swordSpirit = () => [
  { g: ext([[-0.25, 0], [-0.27, 0.95], [0, 1.52], [0.27, 0.95], [0.25, 0]], 0.09), c: 0xd8fbff, p: [0, 0, 0], r: flatten },
  { g: ext([[-0.14, 0], [-0.15, 0.9], [0, 1.24], [0.15, 0.9], [0.14, 0]], 0.16), c: 0x35c4f5, p: [0, 0, 0], r: flatten },
  { g: rbox(0.055, 0.2, 0.7, 0.02, 1), c: W, p: [0, 0, 0.55] },
  // 护手做成一对小翅膀，中间一只大眼睛
  { g: ext([[0, -0.14], [0.36, -0.12], [0.7, 0.2], [0.44, 0.16], [0, 0.16]], 0.18), c: 0xffb21f, r: flatten }, { g: ext([[0, -0.14], [0, 0.16], [-0.44, 0.16], [-0.7, 0.2], [-0.36, -0.12]], 0.18), c: 0xffb21f, r: flatten },
  { g: sph(0.24, 14, 9), c: W, p: [0, 0.1, 0.02], s: [1.1, 0.85, 1] },
  { g: sph(0.13, 10, 7), c: 0xff3f7a, p: [0, 0.23, 0.1], s: [1, 0.7, 1] }, { g: sph(0.07, 8, 6), c: EYE, p: [0, 0.29, 0.13], s: [1, 0.7, 1.2] }, { g: sph(0.03, 5, 4), c: W, p: [0.05, 0.33, 0.1] },
  { g: rbox(0.46, 0.1, 0.14, 0.04, 2), c: 0xe88a10, p: [0, 0.24, -0.14], r: [0.5, 0, 0] },
  { g: cyl(0.085, 0.1, 0.46, 8), c: 0x6a35d9, ct: 0x9a6aff, p: [0, 0, -0.38], r: flatten },
  { g: sph(0.13, 8, 6), c: 0xffd23d, p: [0, 0, -0.66] },
  // 剑穗
  { g: rbox(0.1, 0.05, 0.42, 0.02, 1), c: 0xff3f5e, p: [-0.1, 0, -0.92], r: [0, 0.3, 0] }, { g: rbox(0.1, 0.05, 0.5, 0.02, 1), c: 0xff6a7a, p: [0.08, 0.02, -0.96], r: [0, -0.2, 0] },
];

/** 串在剑上时的样子：平躺着会被箍挡得只剩个尖，所以竖起来，剑短眼大 */
const swordBead = () => [
  { g: ext([[-0.27, 0], [-0.29, -0.5], [0, -0.95], [0.29, -0.5], [0.27, 0]].reverse(), 0.12), c: 0xd8fbff, p: [0, 0.95, 0] }, { g: ext([[-0.13, 0], [-0.13, -0.45], [0, -0.7], [0.13, -0.45], [0.13, 0]].reverse(), 0.2), c: 0x35c4f5, p: [0, 0.95, 0] },
  ...[1, -1].map((k) => ({ g: ext([[0, -0.2], [0.42, -0.16], [0.95, 0.34], [0.55, 0.26], [0, 0.24]], 0.26), c: 0xffb21f, p: [0, 1.05, 0], r: [0, k > 0 ? 0 : PI, 0] })),
  { g: sph(0.44, 14, 10), c: W, p: [0, 1.12, 0.2], s: [1.1, 1, 0.9] }, { g: sph(0.24, 11, 8), c: 0xff3f7a, p: [0, 1.14, 0.48], s: [1, 1.05, 0.6] }, { g: sph(0.13, 8, 6), c: EYE, p: [0, 1.15, 0.6], s: [1, 1.2, 0.5] }, { g: sph(0.055, 6, 5), c: W, p: [0.08, 1.24, 0.64] },
  { g: rbox(0.82, 0.15, 0.22, 0.05, 2), c: 0xe88a10, p: [0, 1.5, 0.42], r: [0.4, 0, 0] },
  { g: cyl(0.12, 0.13, 0.4, 8), c: 0x6a35d9, ct: 0x9a6aff, p: [0, 1.72, 0] }, { g: sph(0.17, 8, 6), c: 0xffd23d, p: [0, 1.98, 0] },
];

const mageBody = () => [
  { g: lathe([[0, 0.02], [0.52, 0.02], [0.56, 0.12], [0.42, 0.5], [0.27, 0.95], [0.2, 1.02]], 12), c: 0x2f62e0, ct: 0x6fb4ff },
  { g: tor(0.5, 0.09, 5, 12), c: W, p: [0, 0.1, 0], r: flatten }, { g: tor(0.25, 0.1, 5, 10), c: W, p: [0, 0.96, 0], r: flatten },
  { g: sph(0.32, 10, 7), c: 0x2a1c66, p: [0, 1.14, 0.1] },
  { g: sph(0.09, 7, 5), c: 0x7dfbff, p: [-0.14, 1.24, 0.38], r: [-0.4, 0, 0], s: [1, 1.3, 0.5] }, { g: sph(0.09, 7, 5), c: 0x7dfbff, p: [0.14, 1.24, 0.38], r: [-0.4, 0, 0], s: [1, 1.3, 0.5] },
  { g: cone(0.25, 0.62, 7), c: 0xcfe6ff, ct: W, p: [0, 0.8, 0.36], r: [PI - 0.35, 0, 0], s: [1, 1, 0.6] },
  // 大檐尖帽（后仰，好让俯视角看得到眼睛）：主要识别点
  { g: cyl(0.5, 0.57, 0.09, 14), c: 0x2b46c9, ct: 0x4f74f5, p: [0, 1.42, -0.1], r: [-0.3, 0, 0] }, { g: tor(0.54, 0.055, 5, 14), c: W, p: [0, 1.4, -0.1], r: [PI / 2 - 0.3, 0, 0] },
  { g: cyl(0.2, 0.36, 0.4, 10), c: 0x2b46c9, ct: 0x4f74f5, p: [0, 1.63, -0.18], r: [-0.35, 0, 0] }, { g: cyl(0.37, 0.385, 0.1, 10), c: 0xffd23d, p: [0, 1.5, -0.13], r: [-0.3, 0, 0] },
  { g: cone(0.2, 0.52, 8), c: 0x4f74f5, ct: 0x9fc4ff, p: [0, 1.96, -0.4], r: [-0.95, 0, 0] },
  { g: ico(0.13, 0), c: 0x6fe4ff, ct: W, p: [0, 2.09, -0.64], flat: true },
  { g: sph(0.13, 7, 5), c: W, p: [-0.46, 0.8, 0.2] }, { g: sph(0.13, 7, 5), c: W, p: [0.48, 0.82, 0.26] },
];
const mageStaff = () => [
  { g: cyl(0.045, 0.05, 1.5, 6), c: 0x6b4a9e, p: [0, 0.1, 0] },
  { g: tor(0.17, 0.05, 5, 10, PI * 1.4), c: 0xffd23d, p: [0, 1, 0], r: [0, 0, -0.63] },
  { g: ico(0.22, 0), c: 0x25b8ff, ct: 0xc4f6ff, p: [0, 1.06, 0], s: [0.8, 1.5, 0.8], flat: true },
];

export function register(arch) {
  arch.define('snowman', () => merge([...snowBody(), ...snowHead(0.86)]), { max: 90, cut: 0xffffff });
  arch.define('snowbody', () => merge(snowBody()), { max: 90, cut: 0xffffff });
  arch.define('snowhead', () => merge(snowHead()), { max: 60, cut: 0xffffff });
  arch.define('snowball', () => merge([{ g: sph(1, 14, 9), c: 0x6fa4ff, ct: W }, { g: sph(0.3, 6, 5), c: W, p: [0.55, 0.62, 0.3] }, { g: sph(0.22, 6, 5), c: W, p: [-0.6, 0.55, 0.35] }, { g: sph(0.24, 6, 5), c: 0xa8c8ff, p: [0.1, -0.1, 0.92] }]), { max: 60, cut: 0xffffff });

  arch.define('golem', () => merge([...golemCore(false), ...golemIce(), ...golemFist(-1.2, 0.7, 0.3), ...golemFist(1.2, 0.7, 0.3)]), { max: 60, cut: 0xff7ad9 });
  arch.define('golem2', () => merge([...golemCore(true), ...golemBare(), ...golemFist(-1.2, 0.7, 0.3), ...golemFist(1.2, 0.7, 0.3)]), { max: 60, cut: 0xff7ad9 });
  arch.define('golembody', () => merge([...golemCore(false), ...golemIce()]), { max: 40 });
  arch.define('golembody2', () => merge([...golemCore(true), ...golemBare()]), { max: 40 });
  arch.define('golemfist', () => merge(golemFist()), { max: 80 });
  arch.define('icechunk', () => merge([{ g: ico(0.4, 1), c: ICE, ct: ICE2, p: [0, 0.3, 0], s: [1.1, 0.7, 1], flat: true }, crystal(0, 0.62, 0, 0.1, 0.2, 0.7)]), { max: 60, cut: 0xffffff, shadow: false });
  // 冰面：几块错开的薄冰，上面几道白划痕
  arch.define('icerink', () => {
    const slab = (r, k, n = 11) => Array.from({ length: n }, (_, i) => { const a = i / n * TAU + k, q = r * (0.86 + 0.14 * Math.sin(i * 2.6 + k * 5)); return [Math.sin(a) * q, Math.cos(a) * q]; }).reverse();
    return merge([{ g: ext(slab(0.98, 0.2), 0.012), c: 0x7fd0f8, r: flatten }, { g: ext(slab(0.78, 0.9), 0.02), c: 0xb8ecff, r: flatten }, ...[[0.2, 0.3, 0.5, 0.5], [-0.35, 0.05, 0.36, 0.5], [0.05, -0.4, 0.44, 0.62], [-0.2, 0.5, 0.2, 0.4]].map(([x, z, l, a]) => ({ g: rbox(0.035, 0.02, l, 0.01, 1), c: W, p: [x, 0.012, z], r: [0, a, 0] }))]);
  }, { max: 20, shadow: false });
  arch.define('icespikes', () => merge([
    crystal(0, 0.62, 0, 0.05, 0.05, 1.7), ...Array.from({ length: 5 }, (_, i) => { const a = i / 5 * TAU + 0.3; return crystal(Math.sin(a) * 0.42, 0.3 + (i % 2) * 0.12, Math.cos(a) * 0.42, Math.cos(a) * 0.6, -Math.sin(a) * 0.6, 0.85 + (i % 2) * 0.25); }),
  ]), { max: 90, cut: 0xffffff, shadow: false });

  arch.define('swordling', () => merge(swordSpirit()), { max: 120, cut: 0xffd23d });
  arch.define('swordbead', () => merge(swordBead()), { max: 24, cut: 0xffd23d });

  arch.define('icemage', () => merge([...mageBody(), ...mageStaff().map((q) => ({ ...q, p: [q.p[0] + 0.62, q.p[1] + 0.8, q.p[2] + 0.3] }))]), { max: 60, cut: 0x9ff4ff });
  arch.define('magebody', () => merge(mageBody()), { max: 40 });
  arch.define('magestaff', () => merge(mageStaff()), { max: 40, shadow: false });
  // 护罩：绕身旋转的六片冰盾
  arch.define('iceward', () => merge(Array.from({ length: 6 }, (_, i) => { const a = i / 6 * TAU; return { g: cyl(0.25, 0.2, 0.12, 6).scale(1, 1, 1.3).rotateX(PI / 2 - 0.45).rotateY(a), c: 0x1f9cff, ct: 0x5fd4ff, p: [Math.sin(a) * 1.12, 0.5, Math.cos(a) * 1.12], flat: true }; })), { max: 40, shadow: false });
}

// ———————————— 雪人 ————————————
const G0 = 2.05; // 举过头顶的高度
/** 起手就把雪球举在头上：既是预警，也能提前斩碎。出手后走抛物线，落地才算 */
function snowball(e, G) {
  const s = G.shots.fire({ x: e.x, z: e.z, y: G0 * e.scale, ang: e.ang, speed: 0, color: 0xdff1ff, arch: 'snowball', scale: 0.05, life: 9, spin: 5, air: true, r: 0.45 });
  every(G, () => {
    if (s.fly || !G.shots.list.includes(s)) return true;
    const k = e.scale;
    if (!e.alive || e.state !== 'wind') { G.shots.list.splice(G.shots.list.indexOf(s), 1); G.fx.puff(s.x, s.y, s.z, 4, W, 0.4 * k); return true; }
    s.t = 0; s.scale = 0.5 * k * ease.outBack(clamp(e.st / 0.5, 0, 1)); s.x = e.x - Math.sin(e.ang) * 0.12; s.z = e.z - Math.cos(e.ang) * 0.12; s.y = (G0 * e.squash + 0.16) * k;
    return false;
  });
  return s;
}
const toss = (s, x, z, k, G) => lob(s, x, z, 1.5 * k, G, (px, pz, r) => splash(px, pz, r, G));
function splash(x, z, r, G) {
  G.fx.ring(x, z, r * 1.25, { color: W, life: 0.35 }); G.fx.spot(x, z, r, { color: W, life: 0.9, alpha: 1.3 });
  G.fx.burst(x, 0.3, z, { n: 12, colors: [W, 0xbfe0ff], speed: [2, 7], up: [3, 8], size: [0.14, 0.34], g: 18 }); G.fx.dust(x, 0.2, z, 6, r * 0.5, W);
  G.audio.play('thud', { x, vol: 0.5 });
  if (inside(G, x, z, r)) bite(G, 'snowman', x, z);
}
/** 掉下来的头像保龄球一样滚出去，撞到谁算谁倒霉 */
function rollHead(e, a, G) {
  const k = e.scale; LM.compose(LP.set(e.x, 0.95 * k, e.z), LQ.setFromEuler(LE.set(0, e.ang, 0)), LS.setScalar(k));
  const d = G.debris.toss(G.arch.get('snowhead'), LM, { dir: a, vy: 5.5, vh: 8, life: 1.7 }), hits = new Set();
  let v = 10, T = 0;
  every(G, (dt) => {
    if ((T += dt) > 2 || d.t >= d.life) return true;
    if (!d.landed) return false;
    v *= Math.exp(-1.2 * dt); d.vx = Math.sin(a) * v; d.vz = Math.cos(a) * v; d.ax.set(Math.cos(a), 0, -Math.sin(a)); d.av = v / Math.max(0.25, d.rad);
    if (Math.random() < dt * 22) G.fx.puff(d.pos.x, 0.15, d.pos.z, 1, W, 0.35 * k);
    const L2 = G.enemies.targets;
    for (let i = L2.length - 1; i >= 0; i--) {
      const t = L2[i]; if (!t?.alive || hits.has(t) || dist2(t.x, t.z, d.pos.x, d.pos.z) > (t.r + 0.45 * k) ** 2) continue;
      hits.add(t); G.combat.strike(t, { kind: 'blast', raw: G.stats.dmg * 0.9, ang: a, dir: a, sign: 1, knock: 1.6, noGrow: true });
    }
    return false;
  });
}

// ———————————— 冰傀儡 ————————————
const fist = (sx) => (e) => at(sx * e.fx, e.fy, e.fz, e.fr, sx * 0.12, 0);
const GOLEM = [['golembody'], ['golemfist', fist(-1)], ['golemfist', fist(1)]];
const GOLEM2 = [['golembody2'], ['golemfist', fist(-1)], ['golemfist', fist(1)]];
/** 冰甲崩碎：换成内核模型，甲片四散，之后又快又急 */
function shed(e, dir, G) {
  const k = e.scale; e.bare = true; rig(e, 'golem2', GOLEM2);
  for (let i = 0; i < 6; i++) {
    const a = dir + (i - 2.5) * 0.75 + rand(-0.2, 0.2); LM.compose(LP.set(e.x + Math.sin(a) * 0.7 * k, 1.5 * k, e.z + Math.cos(a) * 0.7 * k), LQ.setFromEuler(LE.set(rand(3), rand(TAU), 0)), LS.setScalar(k * rand(0.7, 1.15)));
    G.debris.toss(G.arch.get('icechunk'), LM, { dir: a, vy: rand(5, 9), vh: rand(4, 9), life: rand(1, 1.5) });
  }
  G.fx.burst(e.x, 1.6 * k, e.z, { n: 20, colors: [ICE, ICE2, W], speed: [4, 13], up: [3, 10], size: [0.16, 0.42], shape: SH.shard, g: 20 }); G.fx.ring(e.x, e.z, 3.4 * k, { color: 0xbff2ff, life: 0.4 });
  G.fx.text(e.x, e.h + 1.4, e.z, '碎冰！', { size: 25, color: '#bff2ff', life: 0.9 });
  G.audio.play('break', { x: e.x }); G.time.hitstop(0.05); G.view.shake(0.25);
  unwarn(e); ai.set(e, 'roar'); e.act = false;
}

// ———————————— 冰术士 ————————————
const MAGE = [
  ['magebody'],
  ['magestaff', (e) => at(0.55, 0.78 + e.cast * 0.55, 0.32, -e.cast * 0.25, e.cast * e.t * 9, -0.1 + e.cast * 0.1)],
  ['iceward', (e) => (e.wardK > 0.02 ? at(0, 0.05 + Math.sin(e.t * 3) * 0.06, 0, 0, e.t * 1.7, 0, e.wardK) : false)],
];
/** 冰刺破土，扎不扎得中都留下一块冰面 */
function eruption(x, z, r, G) {
  sprouting(G, 'icespikes', x, z, r * 0.62);
  for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + rand(0.5); sprouting(G, 'icespikes', x + Math.sin(a) * r * 0.66, z + Math.cos(a) * r * 0.66, r * rand(0.36, 0.46)); }
  G.fx.ring(x, z, r * 1.2, { color: 0x9ff4ff, life: 0.35 }); G.fx.burst(x, 0.4, z, { n: 14, colors: [W, 0x9ff4ff], r: r * 0.7, speed: [1, 5], up: [6, 13], size: [0.12, 0.3], shape: SH.shard, g: 22 });
  G.audio.play('freeze', { x }); G.view.shake(0.1);
  if (inside(G, x, z, r)) bite(G, 'icemage', x, z);
  puddle(G, 'icerink', x, z, r * 1.7, 6, slide, unslide);
}
/** 冰面：踩上去刹不住脚，只能慢慢拐弯。闪避一下就挣得开 */
function slide(p, dt) {
  const G = p.G, h = G.hero; if (h.dash || h.iframe > 0.9) { p.vx = h.vx * 0.3; p.vz = h.vz * 0.3; return; }
  const m = G.input.move, v = G.stats.speed * h.scale * 1.12; p.vx ??= h.vx; p.vz ??= h.vz;
  p.vx = damp(p.vx, m.x * v, 1.7, dt); p.vz = damp(p.vz, m.z * v, 1.7, dt); h.vx = p.vx; h.vz = p.vz;
  if (Math.hypot(p.vx, p.vz) > 2 && Math.random() < dt * 20) G.fx.burst(h.x, 0.1, h.z, { n: 1, color: W, speed: [0.5, 2], up: [1, 3], size: [0.1, 0.2], shape: SH.shard, g: 14 });
}
const unslide = (p) => { p.vx = p.vz = undefined; };

export const defs = {
  snowman: {
    id: 'snowman', name: '雪人', hp: 28, speed: 2.7, r: 0.6, h: 1.65, dmg: 1, coin: 1, color: 0xdff1ff, juice: 0xffffff, touch: false, weight: 1.1,
    init(e, G) { e.cd = first(G, 0.4, 1.4); },
    ai(e, dt, G) {
      e.st += dt; e.cd -= dt;
      const d = ai.distHero(e, G), a = ai.toHero(e, G);
      if (e.state === 'wind') {
        const p = Math.min(1, e.st / 0.6); ai.turn(e, a, 7, dt); e.yOff = 0; e.tiltZ = Math.sin(e.st * 26) * 0.05 * p; e.tiltX = -0.32 * p; e.squash = 1 - 0.24 * p;
        if (e.st > 0.78) {
          const s = e.ball, h = G.hero, k = e.scale, o = ahead(G, rand(0.1, 0.9)); ai.set(e, 'throw'); e.ball = null; e.squash = 1.4; e.tiltX = 0.5; e.cd = rand(2, 3.2);
          if (s && G.shots.list.includes(s)) { toss(s, o.x, o.z, k, G); G.audio.play('spit', { x: e.x }); }
          // 精英一次扔三颗
          if (e.elite) for (let i = -1; i <= 1; i += 2) { const q = snowball(e, G), b = a + i * 1.57; q.scale = 0.5 * k; toss(q, h.x + Math.sin(b) * 3.6, h.z + Math.cos(b) * 3.6, k, G); }
        }
      } else if (e.state === 'throw') { e.tiltX *= Math.exp(-7 * dt); e.tiltZ = 0; if (e.st > 0.45) ai.set(e, 'idle'); }
      else {
        ai.turn(e, a, 5, dt); e.tiltX = damp(e.tiltX, 0, 8, dt);
        const far = lurk(G); // 左摇右摆地挪到剑外面
        if (d > far + 0.5) { ai.walk(e, e.def.speed, dt); ai.hop(e, 2.8, 0.2, dt); e.tiltZ *= 1.7; } else if (d < far * 0.55) { ai.walk(e, e.def.speed * 0.9, dt, a + PI); ai.hop(e, 3.2, 0.2, dt); e.tiltZ *= 1.7; } else { e.yOff = damp(e.yOff, 0, 12, dt); e.tiltZ = Math.sin(e.t * 2.4) * 0.09; }
        if (e.cd <= 0 && inAim(G, d, far)) { ai.set(e, 'wind'); e.ball = snowball(e, G); }
      }
    },
    onHit(e, hit) {
      // 致命一击：换成无头身体，头另外滚走
      if (hit.kind !== 'dot' && !swept(hit) && hit.amount * (e.frozenT > 0 ? 1.5 : 1) >= e.hp) { e.arch = e.G.arch.get('snowbody'); e.loose = true; e.h *= 0.6; }
    },
    onDeath(e, hit, G) {
      G.fx.dust(e.x, 0.4, e.z, 5, 0.5, W); G.fx.burst(e.x, 0.8, e.z, { n: 6, color: W, speed: [2, 6], up: [3, 8], size: [0.14, 0.3], g: 18 });
      if (e.loose) rollHead(e, hit.dir ?? rand(TAU), G);
    },
  },

  golem: {
    id: 'golem', name: '冰傀儡', hp: 150, speed: 1.8, r: 1, h: 2.4, dmg: 1, coin: 3, coinP: 0.6, color: 0x8fe0ff, juice: 0xff9ae4, touch: false, weight: 4.5, armor: true, ultMul: 2,
    init(e) { e.fx = 1.2; e.fy = 0.7; e.fz = 0.3; e.fr = 0; e.act = false; if (e.elite) e.hp = e.maxHp *= 0.42; rig(e, 'golem', GOLEM); },
    ai(e, dt, G) {
      e.st += dt; e.cd -= dt;
      const d = ai.distHero(e, G), k = e.scale, wind = e.bare ? 0.7 : 0.95;
      let fx = 1.2, fy = 0.7, fz = 0.3, fk = 10, fr = 0;
      if (e.state === 'wind') {
        // 双拳举过头顶
        pace(e); const p = ease.outCubic(Math.min(1, e.st / (wind * 0.6))); fx = 0.62; fy = 2.75; fz = -0.1; fr = -1.1; fk = 9; e.tiltX = -0.3 * p; e.yOff = e.st > wind - 0.16 ? (e.st - wind + 0.16) * 3.4 : 0; e.tiltZ = Math.sin(e.st * 34) * 0.03 * p;
        if (e.st >= wind) {
          unwarn(e); ai.set(e, 'stuck'); e.yOff = 0; e.squash = 0.66; e.tiltX = 0.42; e.fx = 0.6; e.fy = 0.35; e.fz = 1.35; e.fr = 0.2;
          const x = e.sx, z = e.sz, r = 2.9 * k;
          G.fx.ring(x, z, r * 1.3, { color: 0xd8f8ff, life: 0.45, width: 0.45 }); G.fx.ring(x, z, r * 0.8, { color: W, life: 0.3 }); G.fx.dust(x, 0.2, z, 14, r * 0.5, 0xeaf8ff);
          for (let i = 0; i < 6; i++) { const a = e.ang + i / 6 * TAU; sprouting(G, 'icespikes', x + Math.sin(a) * r * 0.72, z + Math.cos(a) * r * 0.72, k * rand(0.7, 1)); }
          G.audio.play('slam', { x }); G.view.shake(clamp(0.5 - d * 0.02, 0.12, 0.4));
          if (inside(G, x, z, r)) G.hero.hurt(1, x, z);
        }
      } else if (e.state === 'stuck') {
        // 拳头卡在冰里：最好的输出时机
        const T = e.bare ? 0.85 : 1.2; fx = 0.6; fy = 0.35; fz = 1.35; fr = 0.2; fk = 30; e.tiltX = damp(e.tiltX, 0.36, 10, dt); e.tiltZ = e.st > T * 0.5 ? Math.sin(e.st * 28) * 0.05 : 0;
        if (e.st > T) { ai.set(e, 'idle'); e.act = false; e.squash = 1.2; e.cd = e.bare ? rand(0.3, 0.8) : rand(0.8, 1.6); }
      } else if (e.state === 'roar') {
        fx = 1.45; fy = 1.9; fz = 0.2; fr = -0.6; e.yOff = 0; e.tiltX = -0.22; e.tiltZ = Math.sin(e.st * 40) * 0.07; e.squash = 1.08;
        if (e.st > 0.65) { ai.set(e, 'idle'); e.cd = 0.1; }
      } else {
        ai.turn(e, ai.toHero(e, G), e.bare ? 6 : 3.5, dt); e.tiltX = damp(e.tiltX, e.bare ? 0.16 : 0.05, 8, dt);
        if (d > 2.6 * k) {
          // 一步一顿的重脚步；拳头前后摆
          ai.walk(e, e.def.speed * (e.bare ? 2.15 : 1), dt); const o = e.hopT ?? 0; ai.hop(e, e.bare ? 2.9 : 1.7, e.bare ? 0.3 : 0.2, dt); fz = 0.3 + Math.sin(e.hopT * PI) * 0.3; fy = 0.75 + e.yOff * 0.6;
          if (Math.floor(e.hopT) !== Math.floor(o)) { e.squash = 0.86; G.fx.dust(e.x, 0.1, e.z, 3, 0.7 * k, 0xeaf8ff); }
        } else { e.yOff = damp(e.yOff, 0, 12, dt); e.tiltZ = damp(e.tiltZ, 0, 8, dt); }
        if (e.cd <= 0 && d < 3.7 * k) {
          const a = ai.toHero(e, G), f = Math.min(d, 1.9 * k); e.ang = a; e.act = true; e.sx = e.x + Math.sin(a) * f; e.sz = e.z + Math.cos(a) * f;
          ai.set(e, 'wind'); telegraph(e, G, 'circle', { x: e.sx, z: e.sz, r: 2.9 * k, life: wind }); G.audio.play('charge', { x: e.x });
        }
      }
      e.fx = damp(e.fx, fx, fk, dt); e.fy = damp(e.fy, fy, fk, dt); e.fz = damp(e.fz, fz, fk, dt); e.fr = damp(e.fr, fr, fk, dt);
    },
    onHit(e, hit, G) {
      if (e.state === 'stuck') hit.amount *= 1.4;
      if (e.bare) return;
      if (heavy(hit)) hit.amount *= 1.6; else if (hit.tip) hit.amount *= 1.25; // 冰甲怕捅，也怕剑尖敲
      if (hit.kind !== 'dot') G.fx.burst(e.x, 1.6 * e.scale, e.z, { n: 4, colors: [ICE, W], ang: hit.dir, spread: 0.9, speed: [4, 9], up: [2, 6], size: [0.12, 0.26], shape: SH.shard, g: 20 });
      if (e.hp - hit.amount <= e.maxHp * 0.5) shed(e, hit.dir ?? 0, G);
    },
    onDeath(e, hit, G) { G.fx.burst(e.x, 1.2 * e.scale, e.z, { n: 14, colors: [ICE, 0xff9ae4, W], speed: [3, 10], up: [3, 9], size: [0.18, 0.42], shape: SH.shard, g: 20 }); G.audio.play('cutstone', { x: e.x, big: 1 }); G.view.shake(0.18); },
  },

  swordling: {
    id: 'swordling', name: '剑灵', hp: 20, speed: 6.4, r: 0.55, h: 1.5, dmg: 1, coin: 1, color: 0x6fe3ff, juice: 0xfff0a0, touch: false, weight: 0.9, ghost: true, growMul: 2.2,
    init(e, G) { if (e.bead) e.arch = G.arch.get('swordbead'); e.cd = first(G, 0.4, 1.4); e.side = randSign(); e.orb = rand(TAU); e.gm = e.growMul; e.act = false; e.yOff = 1.1; },
    ai(e, dt, G) {
      e.st += dt; e.cd -= dt;
      const h = G.hero, k = e.scale, d = ai.distHero(e, G), a = ai.toHero(e, G);
      switch (e.state) {
        case 'aim': // 收住身形，剑尖转向主角
          ai.turn(e, a, 11, dt); e.yOff = damp(e.yOff, 1.35, 8, dt); e.tiltZ = damp(e.tiltZ, 0, 10, dt); e.tiltX = damp(e.tiltX, 0.05, 10, dt);
          if (e.st > 0.38) { const o = ahead(G, 0.4); ai.set(e, 'wind'); e.ang = angOf(o.x - e.x, o.z - e.z); e.len = Math.max(11, d + 4.5); telegraph(e, G, 'line', { len: e.len, ang: e.ang, half: 0.42 * k, life: 0.62 + e.len / (31 + (e.len - 11) * 1.4) / (G.stage.def.haste ?? 1) / (G.stage.def.wind ?? 1) }); G.audio.play('charge', { x: e.x }); }
          break;
        case 'wind': // 蓄力后撤，剑身嗡嗡发抖
          pace(e); ai.walk(e, 1.9 * (1 - e.st / 0.62), dt, e.ang + PI); e.tiltZ = Math.sin(e.st * 70) * 0.13; e.yOff = damp(e.yOff, 0.95, 8, dt);
          if (e.st >= 0.62) { e.warn = null; /* 红线等它飞过去才灭 */ ai.set(e, 'dash'); e.run = 0; e.hitHero = false; e.squash = 0.7; G.audio.play('thrust', { x: e.x, len: 4 }); }
          break;
        case 'dash': {
          const V = 31 + (e.len - 11) * 1.4; ai.walk(e, V, dt); e.run += V * dt; e.tiltZ += dt * 26; e.yOff = 0.85;
          G.fx.burst(e.x, 0.9, e.z, { n: 1, color: 0x9ff4ff, ang: e.ang + PI, spread: 0.1, speed: [2, 5], up: [0, 0.4], size: [0.3, 0.55], life: [0.14, 0.24], shape: SH.streak, g: 0 });
          if (!e.hitHero && dist2(e.x, e.z, h.x, h.z) < (0.62 * k + h.r * h.scale) ** 2 && h.hurt(1, e.x - Math.sin(e.ang), e.z - Math.cos(e.ang))) e.hitHero = true;
          if (e.run >= e.len || (e.run > 2 && G.world.outside(e.x, e.z, 1))) {
            if (e.hitHero) { ai.set(e, 'pull'); break; }
            // 刺空：一头扎进地里，任人宰割
            ai.set(e, 'stuck'); e.growMul = e.gm * 1.6; e.tiltZ = 0; G.fx.dust(e.x + Math.sin(e.ang), 0.2, e.z + Math.cos(e.ang), 6, 0.5, W); G.fx.spark(e.x, 0.3, e.z, e.ang + PI, 0x9ff4ff, 5); G.audio.play('arrow', { x: e.x });
          }
          break;
        }
        case 'stuck':
          e.tiltX = 1.12; e.yOff = 0.95 * k; e.tiltZ = Math.sin(e.st * 38) * 0.32 * Math.exp(-e.st * 4) + (e.st > 0.65 ? Math.sin(e.st * 46) * 0.14 : 0);
          if (e.st > 1) { ai.set(e, 'pull'); e.squash = 1.4; G.fx.dust(e.x, 0.2, e.z, 4, 0.4, W); }
          break;
        case 'pull': // 拔出来翻个跟头归位
          e.growMul = e.gm; e.act = false; e.tiltX = damp(e.tiltX, 0, 9, dt); e.tiltZ = damp(e.tiltZ, 0, 9, dt); e.yOff = damp(e.yOff, 1.9, 8, dt); e.ang += dt * 11;
          if (e.st > 0.45) { ai.set(e, 'idle'); e.cd = rand(1.4, 2.8); e.orb = angOf(e.x - h.x, e.z - h.z); }
          break;
        default: { // 绕着主角盘旋，像一圈会飞的鱼
          e.act = false; e.orb += e.side * dt * 6.7 / Math.max(6.4, d); const far = lurk(G, 6.4), R = far + Math.sin(e.t * 1.3) * 0.9, tx = h.x + Math.sin(e.orb) * R, tz = h.z + Math.cos(e.orb) * R, dx = tx - e.x, dz = tz - e.z, l = Math.hypot(dx, dz), v = Math.min(l * 3.5, e.def.speed * (d > far + 5 ? 1.6 : 1));
          if (l > 0.05) { e.x += dx / l * v * dt; e.z += dz / l * v * dt; ai.turn(e, l > 0.6 ? angOf(dx, dz) : e.orb + e.side * PI / 2, 6, dt); }
          e.tiltZ = damp(e.tiltZ, -e.side * 0.55, 5, dt); e.tiltX = Math.sin(e.t * 2.6) * 0.12; e.yOff = damp(e.yOff, 1.15 + Math.sin(e.t * 3.1) * 0.22, 8, dt);
          if (e.cd <= 0) { if (inAim(G, d, far) && busy(G, 'swordling') < 1 + Math.min(2, G.stage.def.depth ?? 2)) { ai.set(e, 'aim'); e.act = true; } else e.cd = rand(0.2, 0.6); }
        }
      }
    },
    pose(e) { if (e.state === 'dash') e.stun = 0; }, // 刺出来就停不住
    onHit(e, hit) { if (e.state === 'stuck') hit.amount *= 2; },
    onDeath(e, hit, G) {
      // 剑魂被主角的剑吃掉
      const h = G.hero, a = ai.toHero(e, G), d = ai.distHero(e, G);
      G.fx.burst(e.x, 1.1, e.z, { n: 9, colors: [0x9ff4ff, 0xfff0a0, W], ang: a, spread: 0.22, speed: [d * 2.2 + 3, d * 3.2 + 5], up: [1, 4], size: [0.22, 0.42], life: [0.3, 0.42], shape: SH.star, g: 4, drag: 1.2 });
      if (hit.raw) return;
      G.sword.grow(0.03, h.x, h.z); G.audio.play('shard', { x: e.x });
    },
  },

  icemage: {
    id: 'icemage', name: '冰术士', hp: 32, speed: 3.1, r: 0.55, h: 1.9, dmg: 1, coin: 2, coinP: 0.4, color: 0x7fb8ff, juice: 0x9ff4ff, touch: false, weight: 1,
    init(e, G) { e.cd = first(G, 0.4, 1.4); e.ward = true; e.wardK = 0; e.wardT = 0; e.cast = 0; e.side = randSign(); rig(e, 'icemage', MAGE); },
    ai(e, dt, G) {
      e.st += dt; e.cd -= dt;
      const d = ai.distHero(e, G), a = ai.toHero(e, G), h = G.hero;
      if (!e.ward && (e.wardT -= dt) <= 0) { e.ward = true; G.fx.ring(e.x, e.z, 1.6 * e.scale, { color: 0x9ff4ff, life: 0.35 }); G.audio.play('shield', { x: e.x }); }
      e.wardK = damp(e.wardK, e.ward ? 1 : 0, e.ward ? 6 : 30, dt); e.cast = damp(e.cast, e.state === 'wind' ? 1 : 0, 9, dt);
      const base = 0.2 + Math.sin(e.t * 2.6) * 0.1; ai.turn(e, a, 6, dt);
      if (e.state === 'wind') {
        // 念咒：把他打断，法阵就散
        pace(e); e.yOff = damp(e.yOff, 0.62, 6, dt); e.tiltX = damp(e.tiltX, -0.2, 8, dt); e.tiltZ = Math.sin(e.st * 14) * 0.06;
        if (Math.random() < dt * 16) G.fx.burst(e.x, 1.9 * e.scale + e.yOff, e.z, { n: 1, color: 0x9ff4ff, r: 0.5, speed: [0, 1], up: [2, 4], size: [0.12, 0.24], shape: SH.star, g: -2 });
        if (e.st >= 1) {
          unwarn(e); ai.set(e, 'idle'); e.cd = rand(2.2, 3.4); e.tiltX = 0.45; e.squash = 0.8; const r = 2.1 * e.scale; eruption(e.sx, e.sz, r, G);
          if (e.elite) for (let i = 0; i < 3; i++) { const b = i / 3 * TAU + rand(1), x = h.x + Math.sin(b) * r * 1.7, z = h.z + Math.cos(b) * r * 1.7; G.fx.warn('circle', x, z, { r: r * 0.75, life: 0.9, onDone: () => eruption(x, z, r * 0.75, G) }); }
        }
        return;
      }
      e.yOff = damp(e.yOff, base, 8, dt); e.tiltX = damp(e.tiltX, 0, 6, dt);
      const far = lurk(G, 10), v = d > far + 0.5 ? 1 : d < far * 0.62 ? -1.15 : 0;
      if (v) ai.walk(e, e.def.speed * v, dt, a); ai.walk(e, 1.1, dt, a + e.side * PI / 2); e.tiltZ = damp(e.tiltZ, -e.side * 0.12, 5, dt);
      if (Math.random() < dt * 0.25) e.side = -e.side;
      if (e.cd <= 0 && inAim(G, d, far)) {
        ai.set(e, 'wind'); const o = ahead(G, rand(0, 0.8)); e.sx = o.x; e.sz = o.z;
        telegraph(e, G, 'circle', { x: o.x, z: o.z, r: 2.1 * e.scale, life: 1 }); G.fx.ring(o.x, o.z, 2.1 * e.scale, { color: 0x9ff4ff, life: 0.5, width: 0.2 }); G.audio.play('magic', { x: e.x });
      }
    },
    pose(e, dt) { if (!e.thief && !e.steal && !e.soul) return; e.wardK = damp(e.wardK, 0, 9, dt); e.cast = damp(e.cast, 0, 9, dt); }, // 去当贼就顾不上念咒了
    onHit(e, hit, G) {
      if (!e.ward || hit.kind === 'dot' || swept(hit)) return;
      e.ward = false; e.wardT = 7; e.wardK = 0;
      G.fx.burst(e.x, 0.9 * e.scale, e.z, { n: 14, colors: [0x5fd8ff, ICE2, W], r: 0.8 * e.scale, speed: [4, 10], up: [2, 7], size: [0.16, 0.36], shape: SH.shard, g: 18 }); G.fx.ring(e.x, e.z, 1.9 * e.scale, { color: 0xbff4ff, life: 0.3 }); G.audio.play('break', { x: e.x });
      if (heavy(hit)) return; // 捅：连盾带人一起穿
      e.stun = Math.max(e.stun, 0.5); if (e.state === 'wind') G.enemies.cancel(e);
      e.vx += Math.sin(hit.ang) * 6; e.vz += Math.cos(hit.ang) * 6; e.squash = 0.7;
      return { block: true };
    },
  },
};
