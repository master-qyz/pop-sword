// 第四关「霜月剑冢」敌人：雪人、冰傀儡、剑灵、冰术士。
// 文件前半的 every / warnOn / unwarn / rig / prop 是给"会摆动作的敌人"用的小工具，castle.js 也在用。
import * as THREE from 'three';
import { merge, sph, cone, rbox, cyl, ico, tor, lathe, ext, dome } from '../../render/geo.js';
import { ai } from '../../play/enemies.js';
import { SH } from '../../render/fx.js';
import { TAU, angOf, clamp, damp, dist2, ease, rand, randSign } from '../../core/util.js';

const EYE = 0x24123f, W = 0xffffff;
const PI = Math.PI;

// ———————————— 小工具 ————————————
/** 挂一个随世界推进的任务：fn(dt) 返回 true 即移除；切关时随 world.tick 一起清空 */
export function every(G, fn) {
  const T = G.world.tick;
  let f = T.find((q) => q.jobs);
  if (!f) { f = (dt) => { const J = f.jobs; for (let i = J.length - 1; i >= 0; i--) if (J[i](dt)) J.splice(i, 1); }; f.jobs = []; T.push(f); }
  f.jobs.push(fn);
}
/** 给 o（敌人或弹丸）挂预警。预警圈是对象池复用的，自然结束时必须解除引用，免得以后误取消别人的 */
export function warnOn(o, G, kind, x, z, cfg) {
  const d = G.fx.warn(kind, x, z, { ...cfg, onDone: () => { if (o.warn === d) o.warn = null; } });
  return (o.warn = d);
}
/** 让预警填充跟随敌人自己的蓄力进度（被减速时不会先满后打）；出手时记得 unwarn */
export function pace(e) { if (e.warn) e.warn.t = Math.min(e.st, e.warn.life - 0.03); }
export function unwarn(o) { if (o.warn) { o.warn.cancelled = true; o.warn = null; } }

const L = new THREE.Matrix4(), LM = new THREE.Matrix4(), LP = new THREE.Vector3(), LQ = new THREE.Quaternion(), LE = new THREE.Euler(), LS = new THREE.Vector3();
/** 写入当前部件的局部姿态，供 rig 的 pose 函数调用 */
export function at(x, y, z, rx = 0, ry = 0, rz = 0, s = 1, order = 'YXZ') { L.compose(LP.set(x, y, z), LQ.setFromEuler(LE.set(rx, ry, rz, order)), LS.setScalar(s)); }
/** 拼装骨架：活着时逐部件渲染（挥拳、扇翅、挥剑），被斩时用整体模型 whole 切开。parts: [[原型名, pose(e)]]，pose 里调用 at()，返回 false 则不画 */
export function rig(e, whole, parts) {
  const A = e.G.arch, w = A.get(whole), P = parts.map(([n, pose]) => [A.get(n).dyn, pose]);
  e.arch = { ...w, dyn: { push(m, plane, flash, color) {
    if (plane) return w.dyn.push(m, plane, flash, color);
    for (const [dyn, pose] of P) { if (!pose) dyn.push(m, null, flash, color); else if (pose(e) !== false) dyn.push(LM.multiplyMatrices(m, L), null, flash, color); }
    return 0;
  } } };
}
/** 纯视觉模型（冰刺、刀光）：借用我方弹丸通道绘制，不参与任何命中 */
export function prop(G, arch, x, z, o) { return G.shots.fire({ x, z, y: 0, ang: 0, speed: 0, r: 0.01, arch, friendly: true, pierce: true, ...o }); }
/** 主角是否踩在圆内（按脚下算，给一点宽容） */
export const inside = (G, x, z, r) => dist2(x, z, G.hero.x, G.hero.z) < (r + G.hero.r * G.hero.scale * 0.4) ** 2;
/** 预判主角 t 秒后的位置（闪避时的高速不算数），保证落在岛上 */
export function ahead(G, t) {
  const h = G.hero, k = t * Math.min(1, 8 / (Math.hypot(h.vx, h.vz) || 1)), o = { x: h.x + h.vx * k, z: h.z + h.vz * k };
  G.world.clampIn(o, 1); return o;
}
/** 同类里正在出手的数量，用来错开攻击节奏 */
export const busy = (G, id) => { let n = 0; for (const o of G.enemies.list) if (o.def.id === id && o.act) n++; return n; };
/** 每隔一阵才弹一次的飘字提示 */
const hintAt = {};
export function hint(G, key, gap, x, y, z, str, o) {
  const now = G.time.now, t = hintAt[key];
  if (t !== undefined && now >= t && now - t < gap) return;
  hintAt[key] = now; G.fx.text(x, y, z, str, { size: 21, color: '#ffe9a8', life: 1, ...o });
}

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
  arch.define('icespikes', () => merge([
    crystal(0, 0.62, 0, 0.05, 0.05, 1.7), ...Array.from({ length: 5 }, (_, i) => { const a = i / 5 * TAU + 0.3; return crystal(Math.sin(a) * 0.42, 0.3 + (i % 2) * 0.12, Math.cos(a) * 0.42, Math.cos(a) * 0.6, -Math.sin(a) * 0.6, 0.85 + (i % 2) * 0.25); }),
  ]), { max: 90, cut: 0xffffff, shadow: false });

  arch.define('swordling', () => merge(swordSpirit()), { max: 120, cut: 0xffd23d });

  arch.define('icemage', () => merge([...mageBody(), ...mageStaff().map((q) => ({ ...q, p: [q.p[0] + 0.62, q.p[1] + 0.8, q.p[2] + 0.3] }))]), { max: 60, cut: 0x9ff4ff });
  arch.define('magebody', () => merge(mageBody()), { max: 40 });
  arch.define('magestaff', () => merge(mageStaff()), { max: 40, shadow: false });
  // 护罩：绕身旋转的六片冰盾
  arch.define('iceward', () => merge(Array.from({ length: 6 }, (_, i) => { const a = i / 6 * TAU; return { g: cyl(0.25, 0.2, 0.12, 6), c: 0x1f9cff, ct: 0x5fd4ff, p: [Math.sin(a) * 1.12, 0.5, Math.cos(a) * 1.12], r: [PI / 2 - 0.45, a, 0], s: [1, 1, 1.3], flat: true }; })), { max: 40, shadow: false });
}

// ———————————— 雪人 ————————————
const G0 = 2.05; // 举过头顶的高度
/** 起手就把雪球举在头上：既是预警，也能提前斩碎。出手后走抛物线，空中不碰人，落地才算 */
function snowball(e, G) {
  const k = e.scale, s = G.shots.fire({ x: e.x, z: e.z, y: G0 * k, ang: e.ang, speed: 0, color: 0xdff1ff, arch: 'snowball', scale: 0.05, life: 9, spin: 5, fly: 0, k });
  s.onEnd = (q) => { q.r = 0.4; if (q.fly && q.t >= q.life) splash(q.x, q.z, 1.5 * k, G); };
  every(G, () => {
    if (!G.shots.list.includes(s)) { unwarn(s); return true; }
    s.r = -G.hero.r * G.hero.scale / 0.8; // 抵消主角半径：飞行途中不判定碰撞，但仍可被剑斩碎
    if (s.fly) { const p = clamp(s.t / s.fly, 0, 1); s.y = G0 * k * (1 - p) + 4 * s.top * p * (1 - p) + 0.3 * p; return false; }
    if (!e.alive || e.state !== 'wind') { G.shots.list.splice(G.shots.list.indexOf(s), 1); G.fx.puff(s.x, s.y, s.z, 4, W, 0.4 * k); return true; }
    const p = ease.outBack(clamp(e.st / 0.5, 0, 1));
    s.t = 0; s.scale = 0.5 * k * p; s.x = e.x - Math.sin(e.ang) * 0.12; s.z = e.z - Math.cos(e.ang) * 0.12; s.y = (G0 * e.squash + 0.16) * k;
    return false;
  });
  return s;
}
function toss(s, x, z, G) {
  const o = { x, z }; G.world.clampIn(o, 1);
  const d = Math.hypot(o.x - s.x, o.z - s.z);
  s.t = 0; s.fly = s.life = clamp(0.6 + d * 0.045, 0.75, 1.25); s.speed = d / s.fly; s.ang = angOf(o.x - s.x, o.z - s.z); s.top = 1.8 + d * 0.16;
  warnOn(s, G, 'circle', o.x, o.z, { r: 1.5 * s.k, life: s.fly });
}
function splash(x, z, r, G) {
  G.fx.ring(x, z, r * 1.25, { color: W, life: 0.35 }); G.fx.spot(x, z, r, { color: W, life: 0.9, alpha: 1.3 });
  G.fx.burst(x, 0.3, z, { n: 12, colors: [W, 0xbfe0ff], speed: [2, 7], up: [3, 8], size: [0.14, 0.34], g: 18 }); G.fx.dust(x, 0.2, z, 6, r * 0.5, W);
  G.audio.play('thud', { x, vol: 0.5 });
  if (inside(G, x, z, r)) G.hero.hurt(1, x, z);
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
      const t = L2[i]; if (!t.alive || hits.has(t) || dist2(t.x, t.z, d.pos.x, d.pos.z) > (t.r + 0.45 * k) ** 2) continue;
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
/** 冰刺破土：先弹出再缩回 */
function spikes(x, z, k, G) {
  const s = prop(G, 'icespikes', x, z, { ang: rand(TAU), scale: 0.01, life: 0.75, y: -0.1 });
  every(G, () => { const p = s.t / s.life; s.scale = k * (p < 0.2 ? ease.outBack(p / 0.2) : p > 0.7 ? Math.max(0.01, 1 - (p - 0.7) / 0.3) : 1); return p >= 1 || !G.shots.list.includes(s); });
}
function eruption(x, z, r, G) {
  spikes(x, z, r * 0.62, G);
  for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + rand(0.5); spikes(x + Math.sin(a) * r * 0.66, z + Math.cos(a) * r * 0.66, r * rand(0.36, 0.46), G); }
  G.fx.ring(x, z, r * 1.2, { color: 0x9ff4ff, life: 0.35 }); G.fx.burst(x, 0.4, z, { n: 14, colors: [W, 0x9ff4ff], r: r * 0.7, speed: [1, 5], up: [6, 13], size: [0.12, 0.3], shape: SH.shard, g: 22 });
  G.audio.play('freeze', { x }); G.view.shake(0.1);
  if (inside(G, x, z, r)) G.hero.hurt(1, x, z);
}

export const defs = {
  snowman: {
    id: 'snowman', name: '雪人', hp: 28, speed: 2.7, r: 0.6, h: 1.65, dmg: 1, xp: 3, coin: 1, color: 0xdff1ff, juice: 0xffffff, touch: false, weight: 1.1,
    ai(e, dt, G) {
      e.st += dt; e.cd -= dt;
      const d = ai.distHero(e, G), a = ai.toHero(e, G);
      if (e.state === 'wind') {
        const p = Math.min(1, e.st / 0.6); ai.turn(e, a, 7, dt); e.yOff = 0; e.tiltZ = Math.sin(e.st * 26) * 0.05 * p; e.tiltX = -0.32 * p; e.squash = 1 - 0.24 * p;
        if (e.st > 0.78) {
          const s = e.ball, h = G.hero, o = ahead(G, rand(0.1, 0.9)); ai.set(e, 'throw'); e.ball = null; e.squash = 1.4; e.tiltX = 0.5; e.cd = rand(2, 3.2);
          if (s && G.shots.list.includes(s)) { toss(s, o.x, o.z, G); G.audio.play('spit', { x: e.x }); }
          // 精英一次扔三颗
          if (e.elite) for (let i = -1; i <= 1; i += 2) { const q = snowball(e, G), b = a + i * 1.57; q.scale = 0.5 * e.scale; toss(q, h.x + Math.sin(b) * 3.6, h.z + Math.cos(b) * 3.6, G); }
        }
      } else if (e.state === 'throw') { e.tiltX *= Math.exp(-7 * dt); e.tiltZ = 0; if (e.st > 0.45) ai.set(e, 'idle'); }
      else {
        ai.turn(e, a, 5, dt); e.tiltX = damp(e.tiltX, 0, 8, dt);
        // 左摇右摆地挪位置
        if (d > 9.5) { ai.walk(e, e.def.speed, dt); ai.hop(e, 2.8, 0.2, dt); e.tiltZ *= 1.7; } else if (d < 5.2) { ai.walk(e, e.def.speed * 0.9, dt, a + PI); ai.hop(e, 3.2, 0.2, dt); e.tiltZ *= 1.7; } else { e.yOff = damp(e.yOff, 0, 12, dt); e.tiltZ = Math.sin(e.t * 2.4) * 0.09; }
        if (e.cd <= 0 && d < 13) { ai.set(e, 'wind'); e.ball = snowball(e, G); }
      }
    },
    onHit(e, hit) {
      // 致命一击：换成无头身体，头另外滚走
      if (hit.kind !== 'dot' && hit.amount * (e.frozenT > 0 ? 1.5 : 1) >= e.hp) { e.arch = e.G.arch.get('snowbody'); e.loose = true; e.h *= 0.6; }
    },
    onDeath(e, hit, G) {
      G.fx.dust(e.x, 0.4, e.z, 5, 0.5, W); G.fx.burst(e.x, 0.8, e.z, { n: 6, color: W, speed: [2, 6], up: [3, 8], size: [0.14, 0.3], g: 18 });
      if (e.loose) rollHead(e, hit.dir ?? rand(TAU), G);
    },
  },

  golem: {
    id: 'golem', name: '冰傀儡', hp: 150, speed: 1.8, r: 1, h: 2.4, dmg: 1, xp: 8, coin: 3, coinP: 0.6, color: 0x8fe0ff, juice: 0xff9ae4, touch: false, weight: 4.5, armor: true, ultMul: 2,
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
          for (let i = 0; i < 6; i++) { const a = e.ang + i / 6 * TAU; spikes(x + Math.sin(a) * r * 0.72, z + Math.cos(a) * r * 0.72, k * rand(0.7, 1), G); }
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
          ai.set(e, 'wind'); warnOn(e, G, 'circle', e.sx, e.sz, { r: 2.9 * k, life: wind }); G.audio.play('charge', { x: e.x });
        }
      }
      e.fx = damp(e.fx, fx, fk, dt); e.fy = damp(e.fy, fy, fk, dt); e.fz = damp(e.fz, fz, fk, dt); e.fr = damp(e.fr, fr, fk, dt);
    },
    onHit(e, hit, G) {
      if (e.state === 'stuck') hit.amount *= 1.4;
      if (e.bare) return;
      if (hit.tip) hit.amount *= 1.25; // 剑尖专敲冰甲
      if (hit.kind !== 'dot') G.fx.burst(e.x, 1.6 * e.scale, e.z, { n: 4, colors: [ICE, W], ang: hit.dir, spread: 0.9, speed: [4, 9], up: [2, 6], size: [0.12, 0.26], shape: SH.shard, g: 20 });
      if (e.hp - hit.amount <= e.maxHp * 0.5) shed(e, hit.dir ?? 0, G);
    },
    onDeath(e, hit, G) { G.fx.burst(e.x, 1.2 * e.scale, e.z, { n: 14, colors: [ICE, 0xff9ae4, W], speed: [3, 10], up: [3, 9], size: [0.18, 0.42], shape: SH.shard, g: 20 }); G.audio.play('cutstone', { x: e.x, big: 1 }); G.view.shake(0.18); },
  },

  swordling: {
    id: 'swordling', name: '剑灵', hp: 20, speed: 6.4, r: 0.55, h: 1.5, dmg: 1, xp: 3, coin: 1, color: 0x6fe3ff, juice: 0xfff0a0, touch: false, weight: 0.9, ghost: true, growMul: 2.2,
    init(e) { e.side = randSign(); e.orb = rand(TAU); e.gm = e.growMul; e.act = false; e.yOff = 1.1; },
    ai(e, dt, G) {
      e.st += dt; e.cd -= dt;
      const h = G.hero, k = e.scale, d = ai.distHero(e, G), a = ai.toHero(e, G);
      switch (e.state) {
        case 'aim': // 收住身形，剑尖转向主角
          ai.turn(e, a, 11, dt); e.yOff = damp(e.yOff, 1.35, 8, dt); e.tiltZ = damp(e.tiltZ, 0, 10, dt); e.tiltX = damp(e.tiltX, 0.05, 10, dt);
          if (e.st > 0.38) { const o = ahead(G, 0.4); ai.set(e, 'wind'); e.ang = angOf(o.x - e.x, o.z - e.z); warnOn(e, G, 'line', e.x, e.z, { len: 11.5 * k ** 0.5, ang: e.ang, half: 0.42 * k, life: 0.62 }); G.audio.play('charge', { x: e.x }); }
          break;
        case 'wind': // 蓄力后撤，剑身嗡嗡发抖
          pace(e); ai.walk(e, 1.9 * (1 - e.st / 0.62), dt, e.ang + PI); e.tiltZ = Math.sin(e.st * 70) * 0.13; e.yOff = damp(e.yOff, 0.95, 8, dt);
          if (e.st >= 0.62) { unwarn(e); ai.set(e, 'dash'); e.run = 0; e.hitHero = false; e.squash = 0.7; G.audio.play('thrust', { x: e.x, len: 4 }); }
          break;
        case 'dash': {
          const v = 31 * dt, len = 11.5 * k ** 0.5 + 1; ai.walk(e, 31, dt); e.run += v; e.tiltZ += dt * 26; e.yOff = 0.85;
          G.fx.burst(e.x, 0.9, e.z, { n: 1, color: 0x9ff4ff, ang: e.ang + PI, spread: 0.1, speed: [2, 5], up: [0, 0.4], size: [0.3, 0.55], life: [0.14, 0.24], shape: SH.streak, g: 0 });
          if (!e.hitHero && dist2(e.x, e.z, h.x, h.z) < (0.62 * k + h.r * h.scale) ** 2 && h.hurt(1, e.x - Math.sin(e.ang), e.z - Math.cos(e.ang))) e.hitHero = true;
          if (e.run >= len || (e.run > 2 && G.world.outside(e.x, e.z, 1))) {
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
          e.act = false; e.orb += e.side * dt * 1.05; const R = 6.4 + Math.sin(e.t * 1.3) * 0.9, tx = h.x + Math.sin(e.orb) * R, tz = h.z + Math.cos(e.orb) * R, dx = tx - e.x, dz = tz - e.z, l = Math.hypot(dx, dz), v = Math.min(l * 3.5, e.def.speed * (d > 12 ? 1.6 : 1));
          if (l > 0.05) { e.x += dx / l * v * dt; e.z += dz / l * v * dt; ai.turn(e, l > 0.6 ? angOf(dx, dz) : e.orb + e.side * PI / 2, 6, dt); }
          e.tiltZ = damp(e.tiltZ, -e.side * 0.55, 5, dt); e.tiltX = Math.sin(e.t * 2.6) * 0.12; e.yOff = damp(e.yOff, 1.15 + Math.sin(e.t * 3.1) * 0.22, 8, dt);
          if (e.cd <= 0) { if (d < 9.5 && busy(G, 'swordling') < 3) { ai.set(e, 'aim'); e.act = true; } else e.cd = rand(0.2, 0.6); }
        }
      }
    },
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
    id: 'icemage', name: '冰术士', hp: 32, speed: 3.1, r: 0.55, h: 1.9, dmg: 1, xp: 5, coin: 2, coinP: 0.4, color: 0x7fb8ff, juice: 0x9ff4ff, touch: false, weight: 1,
    init(e) { e.ward = true; e.wardK = 0; e.wardT = 0; e.cast = 0; e.side = randSign(); rig(e, 'icemage', MAGE); },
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
      const v = d > 10.5 ? 1 : d < 6.5 ? -1.15 : 0;
      if (v) ai.walk(e, e.def.speed * v, dt, a); ai.walk(e, 1.1, dt, a + e.side * PI / 2); e.tiltZ = damp(e.tiltZ, -e.side * 0.12, 5, dt);
      if (Math.random() < dt * 0.25) e.side = -e.side;
      if (e.cd <= 0 && d < 14) {
        ai.set(e, 'wind'); const o = ahead(G, rand(0, 0.8)); e.sx = o.x; e.sz = o.z;
        warnOn(e, G, 'circle', o.x, o.z, { r: 2.1 * e.scale, life: 1 }); G.fx.ring(o.x, o.z, 2.1 * e.scale, { color: 0x9ff4ff, life: 0.5, width: 0.2 }); G.audio.play('magic', { x: e.x });
      }
    },
    onHit(e, hit, G) {
      if (!e.ward || hit.kind === 'dot') return;
      e.ward = false; e.wardT = 7; e.wardK = 0;
      G.fx.burst(e.x, 0.9 * e.scale, e.z, { n: 14, colors: [0x5fd8ff, ICE2, W], r: 0.8 * e.scale, speed: [4, 10], up: [2, 7], size: [0.16, 0.36], shape: SH.shard, g: 18 }); G.fx.ring(e.x, e.z, 1.9 * e.scale, { color: 0xbff4ff, life: 0.3 }); G.audio.play('break', { x: e.x });
      if (hit.tip) return; // 剑尖连盾带人一起捅穿
      e.stun = Math.max(e.stun, 0.5); if (e.state === 'wind') G.enemies.cancel(e);
      e.vx += Math.sin(hit.ang) * 6; e.vz += Math.cos(hit.ang) * 6; e.squash = 0.7;
      return { block: true };
    },
  },
};
