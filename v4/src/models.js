// 模型：全是代码拼的，一件一件当手办做。怪的原点在脚下，脸朝 +z，MID 是剑穿过它身子的高度，体量别超一格(1.7 米)。
// 体块函数在 geo.js：turn 旋转体、sweep 扫掠、hull/hewn 凿出来的石块、plate 倒棱薄片、sheet 布片、tufts 毛；材质在 mats.js，角色专用的表面在 skins.js。
import * as THREE from 'three';
import { merge, sph, dome, cone, cyl, rbox, box, tor, lathe, warp, turn, sweep, sheet, hull, hewn, plate, tufts, dots, sym, lens, vn } from './engine/geo.js';

import { jelly, ice, ghost, boar, fire, frog, limp, ringGeo_ } from './cast.js';
export { chunk2Geo, chunkGeo, fistGeo, footGeo, gateGeo, guardGeo, guardHead, handGeo, heroBody, heroHead, pupilGeo, rockGeo, slabGeo, woodGeo } from './cast.js';
export { EYES } from './cast.js';
export { NECK, STEP } from './cast.js';
const EYE = 0x1c1036, W = 0xffffff, H = Math.PI / 2, TAU = Math.PI * 2, { sin, cos, abs, max, min, sqrt, hypot } = Math, sat = (v) => max(0, min(1, v)), ss = (a, b, v) => { const t = sat((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const KC = new Map(), K = (h) => KC.get(h) ?? (KC.set(h, new THREE.Color(h)), KC.get(h)), to = (C, h, t) => C.lerp(K(h), sat(t)), arr = (n, f) => Array.from({ length: n }, (_, i) => f(i)), rnd = (a, b = 0) => { const v = sin(a * 127.1 + b * 311.7 + 7.3) * 43758.5453; return v - Math.floor(v); };
/** 让部件的 +z 朝着 n */
const face = (n) => { const l = hypot(...n) || 1; return [Math.atan2(-n[1], n[2]), Math.asin(max(-1, min(1, n[0] / l))), 0]; };
/** 贴在表面上的一小块坐标：l(横, 竖, 往外) → 位置 */
const pad = (p, n) => { const e = new THREE.Euler(...face(n)), m = new THREE.Matrix4().makeRotationFromEuler(e), v = new THREE.Vector3(); return (x, y, z) => { v.set(x, y, z).applyMatrix4(m); return [p[0] + v.x, p[1] + v.y, p[2] + v.z]; }; };
/** 一对黑亮的豆眼：底下透一点本色的光，上头两粒高光（两只眼同一边，光才是一处来的） */
const bean = (x, y, z, n, w, h, tint = 0x4a3aa0) => [1, -1].flatMap((k) => { const m = [k * n[0], n[1], n[2]], l = pad([k * x, y, z], m), r = face(m); return [{ g: lens(14, 6), c: tint, ct: EYE, paint: (a, b, c, C) => { const q = l(0, -h * 0.55, 0); to(C, EYE, ss(h * 0.25, h * 0.75, hypot(a - q[0], b - q[1], c - q[2]))); }, m: { k: 'eye', ink: 0 }, p: [k * x, y, z], r, s: [w, h, w * 0.42] }, { g: lens(8, 3), c: W, m: { k: 'glow', emi: 0.75, ink: 0 }, p: l(-w * 0.28, h * 0.42, w * 0.33), r, s: [w * 0.34, h * 0.24, w * 0.14] }, { g: lens(6, 2), c: W, m: { k: 'glow', emi: 0.75, ink: 0 }, p: l(w * 0.34, -h * 0.4, w * 0.3), r, s: [w * 0.16, w * 0.17, w * 0.1] }]; });
/** 一对圆眼：眼白、虹膜、瞳仁、高光、上眼皮。look 眼珠往 [中间, 上] 偏多少 */
const orb = (x, y, z, n, r0, { iris = 0x3a7a2a, lid = null, open = 0.3, look = [0, 0], white = 0xfffdf4, pupil = 0.4, tilt = 0, m = 'skin' } = {}) => [1, -1].flatMap((k) => { const q = [k * n[0], n[1], n[2]], l = pad([k * x, y, z], q), r = face(q), ir = r0 * 0.62, lx = -k * look[0]; return [{ g: lens(14, 6), c: white, m: { k: 'bone', coat: 0.8, ink: 0.7 }, p: [k * x, y, z], r, s: r0 }, { g: lens(14, 4), c: iris, paint: (a, b, c, C) => { const u = l(lx, look[1] - ir * 0.7, r0 * 0.9); to(C, 0xffffff, 0.35 * ss(ir * 0.9, 0, hypot(a - u[0], b - u[1], c - u[2]))); }, m: { k: 'eye', ink: 0 }, p: l(lx, look[1], r0 * 0.76), r, s: [ir, ir * 1.08, r0 * 0.34] }, { g: lens(10, 3), c: 0x120a22, m: { k: 'eye', ink: 0 }, p: l(lx, look[1], r0 * 0.93), r, s: [ir * pupil * 1.3, ir * pupil * 1.6, r0 * 0.2] }, { g: lens(8, 3), c: W, m: { k: 'glow', emi: 0.75, ink: 0 }, p: l(lx - ir * 0.34, look[1] + ir * 0.42, r0 * 1.06), r, s: [ir * 0.27, ir * 0.24, r0 * 0.08] }, lid !== null && { g: dome(r0 * 1.13, 14, 6, 0.5), c: lid, m, p: [k * x, y, z], r: [r[0] - open, r[1], -k * tilt] }]; });
const mouth = (y, z, n, w, d, th = 0.02, c = 0x3a1230) => { const l = pad([0, y, z], n); return { g: sweep([l(-w, d, 0), l(-w * 0.55, d * 0.22, 0.01), l(0, 0, 0.012), l(w * 0.55, d * 0.22, 0.01), l(w, d, 0)], (t) => th * (0.45 + 0.75 * sin(t * Math.PI)), { seg: 5, n: 8 }), c, m: { k: 'eye', ink: 0 } }; };
const blush = (x, y, z, n, w, c = 0xff7fa8) => [1, -1].map((k) => ({ g: lens(10, 3), c, m: { k: 'skin', ink: 0 }, p: [k * x, y, z], r: face([k * n[0], n[1], n[2]]), s: [w, w * 0.6, w * 0.22] }));

/** 颜色：格子、圈、图标都用它 */
export const TINT = { jelly: 0x3f9bff, ice: 0x8ff0ff, iceking: 0x8ff0ff, ghost: 0xb79bff, boar: 0x5a7bf0, fire: 0xff8a2a, frog: 0x4fd05a, limp: 0xff7ab8, blade: 0xffffff };
export const MID = { jelly: 0.4, ice: 0.42, ghost: 0.52, boar: 0.6, fire: 0.45, frog: 0.42, limp: 0.4 };

export function defineAll(A) {
  A.define('jelly', jelly, { max: 60, cut: 0xbfe6ff }); A.define('ice', ice, { max: 40, cut: 0xe6fbff }); A.define('iceking', ice, { max: 6, cut: 0xe6fbff }); A.define('ghost', ghost, { max: 40, cut: 0xe8dcff }); A.define('boar', boar, { max: 30, cut: 0xff8fa0 });
  A.define('fire', fire, { max: 30, cut: 0xffc24a }); A.define('frog', frog, { max: 30, cut: 0xd8ffb0 }); A.define('limp', limp, { max: 20, cut: 0xffd0e6 });
  A.define('flame', () => { const L = (k) => lathe([[0, 0], [0.1 * k, 0.06], [0.3 * k, 0.46], [0.42 * k, 0.86], [0.3 * k, 1.16], [0.1 * k, 1.42], [0, 1.6]], 10); return merge([{ g: L(1), c: 0xff4a12, ct: 0xff8a1a, m: 'glow', r: [H, 0, 0], flat: true }, { g: L(0.66), c: 0xffd23a, ct: 0xfff6b0, m: 'glow', p: [0, 0.2, 0.06], r: [H, 0, 0], s: [1, 0.84, 1], flat: true }]); }, { max: 30, shadow: false, cut: 0xfff06a, light: { color: 0xff9a48, r: 3, k: 0.35, p: [0, 0.6, 0.9] } });
  // —— 场景 ——
  A.define('tuft', () => merge([[-0.16, 0.3, 0.3, 0.05], [0, 0.42, 0, 0], [0.15, 0.32, -0.28, 0.04], [0.06, 0.26, -0.1, -0.12]].map(([x, h, r, z]) => ({ g: cone(0.055, h, 4), c: 0x3f9a34, ct: 0xb8f06a, m: 'leaf', p: [x, h / 2, z], r: [0, 0, r], flat: true }))), { max: 160, outline: false, shadow: false });
  A.define('bloom', () => merge([{ g: cyl(0.02, 0.03, 0.26, 5), c: 0x4aa83a, m: 'leaf', p: [0, 0.13, 0] }, ...[0, 1, 2, 3, 4].map((i) => ({ g: sph(0.085, 7, 5), c: W, m: 'leaf', p: [Math.sin(i * 1.257) * 0.1, 0.28, Math.cos(i * 1.257) * 0.1], s: [1, 0.5, 1] })), { g: sph(0.06, 6, 5), c: 0xffd23a, p: [0, 0.31, 0] }]), { max: 90, outline: false, shadow: false });
  A.define('ring', ringGeo_, { max: 40, shadow: false }); // 夹在怪两边的金箍，正好卡住剑身
}
const STONE = { c: 0x4c3e76, ct: 0xa294cc, m: 'stone' }, AU = { c: 0xe89c18, ct: 0xffe27a, m: 'gold' }, stone = (x, y, z, w, h, d, seed, o = {}) => ({ g: hewn(w, h, d, { bev: 0.04, wob: 0.025, chips: 3, seed, ...o }), ...STONE, p: [x, y, z] });
const diamond = (ro, ri, sy, dep, bev) => arr(4, (i) => { const a = i * H, b = a + H, P = (r, t) => [sin(t) * r, cos(t) * r * sy]; return { g: plate([P(ro, b), P(ro, a), P(ri, a), P(ri, b)], dep, bev, false) }; });
// ———— 勇者 ————
// 大头、紫色刺猬头、红头带、蓝衣，这四样不能动。身子头手脚分开摆，play.js 让它们各动各的；飘的布条靠材质自己飘。
const SKIN = 0xffdcba, HAIR = 0x4a2486, RED = 0xf0283e, BLUE = 0x2563f0, NAVY = 0x222c6c, GOLD = 0xffc42e, GOLD2 = 0xffe27a, WH = 0xfbf7ee, HIDE = 0x7a4022, sides = (f) => [f(1), f(-1)];
const ringOf = (n, f) => arr(n, (i) => f(i / n * TAU));
const tunicR = (a, y) => { const k = ss(0.52, 0.3, y); return (0.315 + 0.13 * k ** 1.3) * (1 + 0.075 * k * cos(a * 9)); };
/**
 * 一片头发：贴着头皮从 (az0, el0) 往后倒到 (az1, el1)，过了一半再翘离头皮，收成尖。az 0 是脸、180 是后脑勺，el 往上。
 * 所有片子都从前往后倒、越往后越翘，从头顶看下来就是一支往后指的箭头：人朝哪边一眼认得出。
 */
const lock = (az0, el0, az1, el1, w, lift, th = 0.5) => {
  const D = (a, e) => { const q = a * Math.PI / 180, r = e * Math.PI / 180; return new THREE.Vector3(sin(q) * cos(r), sin(r), cos(q) * cos(r)); }, d0 = D(az0, el0), d1 = D(az1, el1), an = d0.angleTo(d1), at = (k) => d0.clone().multiplyScalar(sin((1 - k) * an) / sin(an)).addScaledVector(d1, sin(k * an) / sin(an)).normalize(), P = arr(7, (i) => { const k = i / 6, d = at(k); return d.multiplyScalar(0.405 + 0.09 * ss(0, 0.35, k) + lift * ss(0.35, 1.05, k) ** 1.25).toArray(); }), id = rnd(az0 * 0.13 + el1, el0 * 0.31), S0 = new THREE.Vector3(...P[0]), len = hypot(P[6][0] - P[0][0], P[6][1] - P[0][1], P[6][2] - P[0][2]);
  return { g: sweep(P, (k) => { const q = w * (0.5 + 0.5 * ss(0, 0.3, k)) * (1 - ss(0.3, 1.04, k) ** 1.5) + 0.002; return [q, q * th]; }, { seg: 10, n: 9, up: at(0.42).toArray(), sec: (a) => 1 + 0.055 * cos(a * 5 + id * 6) }), c: HAIR, m: { k: 'hair', amp: 0.6 }, paint: (x, y, z, C) => { const l = hypot(x - S0.x, y - S0.y, z - S0.z) / len; to(C, 0x2c1158, ss(0.4, 0, l) * 0.6); to(C, 0x7a42d0, ss(0.3, 0.95, l) * 0.85); to(C, 0xa878ff, ss(0.78, 1.05, l) * 0.6); } };
};
/** 剑柄：皮绳一圈圈缠着，金护手两头卷起来，中间一颗红宝石，尾巴也镶一颗。原点在护手，剑朝 +z */
export const hiltGeo = () => merge([
  { g: cyl(0.062, 0.07, 0.44, 10), c: 0x4a2414, m: 'leather', p: [0, 0, -0.25], r: [H, 0, 0] }, { g: sweep(arr(54, (i) => { const t = i / 53, a = t * TAU * 7.5; return [sin(a) * 0.072, cos(a) * 0.072, -0.05 - t * 0.38]; }), [0.017, 0.026], { seg: 4, n: 56, up: [0, 0, 1] }), c: 0x8a4526, ct: 0xc07a48, m: 'leather' }, ...[-0.045, -0.44].map((z) => ({ g: tor(0.078, 0.022, 6, 14), c: GOLD, ct: GOLD2, m: 'gold', p: [0, 0, z] })),
  ...sym({ g: sweep([[0, 0, 0.0], [0.16, 0, 0.01], [0.3, 0, -0.015], [0.4, 0, 0.03], [0.44, 0, 0.12], [0.39, 0, 0.17], [0.355, 0, 0.125]], (t) => [0.085 - 0.05 * t, 0.075 - 0.035 * t], { seg: 8, n: 16, up: [0, 1, 0] }), c: 0xf0ac1c, ct: GOLD2, m: 'gold' }, { g: sweep([[0.09, 0, 0.01], [0.2, 0, 0.005], [0.31, 0, -0.01]], (t) => { const q = 0.055 * sin(min(1, t + 0.1) * 2.6) + 0.004; return [q, 0.088 - 0.03 * t]; }, { seg: 8, n: 7, up: [0, 1, 0] }), c: 0xd01830, ct: 0xff4a50, m: { k: 'gem', tex: 'none', rough: 0.2, emi: 0, ink: 0 } }),
  { g: hull([...arr(8, (i) => [sin(i * 0.7854 + 0.39), 0, cos(i * 0.7854 + 0.39), 0.135]), [0, 1, 0, 0.1], [0, -1, 0, 0.1], ...sides((k) => arr(4, (i) => [sin(i * H + 0.785) * 0.8, k * 0.7, cos(i * H + 0.785) * 0.8, 0.142])).flat()], 0.018), c: 0xf0ac1c, ct: GOLD2, m: 'gold', p: [0, 0, 0.01] }, ...sides((k) => ({ g: hull([...arr(8, (i) => [sin(i * 0.7854), 0.8, cos(i * 0.7854), 0.072]), [0, 1, 0, 0.05], [0, -1, 0, 0.02]], 0.005), c: 0xff2440, m: { k: 'gem', ink: 0 }, p: [0, k * 0.1, 0.01], r: [k > 0 ? 0 : Math.PI, 0, 0] })),
  { g: turn([[0, -0.1], [0.05, -0.095], [0.1, -0.05], [0.112, 0.01], [0.09, 0.06], [0.06, 0.09], [0, 0.09]], 16, 11, (v, a) => { const f = 1 + 0.05 * cos(a * 8); v.x *= f; v.z *= f; }), c: 0xf0ac1c, ct: GOLD2, m: 'gold', p: [0, 0, -0.52], r: [H, 0, 0] }, { g: hull([...arr(6, (i) => [sin(i * 1.047), 0.8, cos(i * 1.047), 0.05]), [0, 1, 0, 0.036], [0, -1, 0, 0.02]], 0.004), c: 0x20b8ff, m: { k: 'gem', ink: 0 }, p: [0, 0, -0.605], r: [-H, 0, 0] },
], { ao: 0.6 });

// ———— 门神 ————
// 一尊石像：漆红的石头脸，金盔金甲，胡子是凿出来的卷。块头要压得住场，细处靠凿痕和金饰。
const LACQ = { k: 'stone', amp: 0.55, rough: 0.5, coat: 0.2, rim: 0.55 }, RD = { c: 0x8c1c30, ct: 0xe04a44, m: LACQ }, GR = { c: 0xb4740e, ct: 0xe6bc5c, m: { k: 'gold', rough: 0.38 } }, rock3 = (x, y, z, w, h, d, seed, o = {}) => ({ g: hewn(w, h, d, { bev: 0.1, wob: 0.025, chips: 4, seed, ...o }), c: 0x3e3264, ct: 0x9486c0, m: 'stone', p: [x, y, z] });
const jewel = (x, y, z, r, c, rot = [0, 0, 0]) => ({ g: hull([...arr(8, (i) => [sin(i * 0.7854), cos(i * 0.7854), 0.7, r]), [0, 0, 1, r * 0.72], [0, 0, -1, r * 0.3]], r * 0.07), c, m: { k: 'gem', emi: 0.3, ink: 0 }, p: [x, y, z], r: rot });
/** 门神碎下来的一块：石头包着金，里头还烧着 */
const lump = (R, s) => hull(arr(18, (i) => { const y = 1 - 2 * (i + 0.5) / 18, q = Math.sqrt(1 - y * y), a = i * 2.4 + s; return [sin(a) * q, y, cos(a) * q, R * (0.82 + 0.3 * rnd(i, s))]; }), R * 0.08);