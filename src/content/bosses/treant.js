// 千年古树：三截年轮树干叠成的"达摩塔"，掉到四分之三、四分之一血时各被斩飞一截，越矮越急。
// 三招：双臂插地，树根沿红条顶出来（往旁边让）；抖树冠，果子一颗颗追着人砸（别停）；抡大臂横扫（退到够不着，或者闪过去）。
// 树根没顶着人，手就卡在土里拔不出来，晕一会儿。
import * as THREE from 'three';
import { Boss } from './base.js';
import { merge, box, sph, dome, cone, cyl, tor, ico, rbox, lathe } from '../../render/geo.js';
import { toonMat, toonMesh } from '../../render/toon.js';
import { SliceBatch } from '../../render/batch.js';
import { ArcTrail } from '../../render/fx.js';
import { TAU, angDiff, angOf, clamp, damp, dampAng, ease, lerp, rand } from '../../core/util.js';

const ROOT_H = 0.75, LOG_H = 0.98, LOG_R = 2.05, HEAD_H = 2.3, BOUGH = 8, LANE = 1.05, HALF = 0.92;
const CREAM = 0xffe3a8, RING = 0xe39a55, INK = 0x2a1430, MOSS = 0x7fd86a, BEARD = [0xcdf7c0, 0x8fdba0];
// 每少一截，树冠换一季
const SEASON = [{ c: 0x7fe23c, leaf: [0x6fdc3c, 0xc4ff6a, 0x2fae4e] }, { c: 0xffea2e, leaf: [0xffe03a, 0xfff08a, 0xa8cc32] }, { c: 0xff9d2e, leaf: [0xff9d2e, 0xffd95a, 0xe8762a] }];
const LOP = [0.75, 0.25]; // 血掉到这儿各飞走一截
// 每个阶段一套固定次序，看两轮就能背下来
const SEQ = [['root', 'fruit', 'sweep'], ['sweep', 'root', 'fruit'], ['root', 'sweep', 'fruit']];
const ROOTS = [[1], [1, 1], [3], [3, 1], [3, 3]]; // 树根一次顶几条、连着顶几回；后面几站从中间打起

// ———————————— 模型 ————————————
/** 沿圆周排布 n 份部件 */
const around = (n, f) => Array.from({ length: n }, (_, i) => f(i / n * TAU, i)).flat();
/** 年轮切面：同心薄片，明暗相间 */
const rings = (y, R, dir = 1) => [0.94, 0.74, 0.52, 0.28].map((k, i) => ({ g: cyl(R * k, R * k, 0.05, 12), c: i % 2 ? RING : CREAM, p: [0, y + dir * i * 0.018, 0] }));

/** 一截树干（两种树皮）。活体与被斩飞的碎块共用 */
function buildLog(v) {
  const c = v ? 0x7a3d3a : 0x8f4c2a, ct = v ? 0xa8604a : 0xc27a42, R = LOG_R, H = LOG_H;
  return merge([
    { g: lathe([[R * 0.95, 0.03], [R * 1.03, 0.13], [R * 1.05, H * 0.5], [R * 1.02, H - 0.13], [R * 0.95, H - 0.03]], 18), c, ct },
    ...rings(H - 0.03, R), ...rings(0.03, R, -1).slice(0, 3),
    ...around(9, (a, i) => ({ g: cyl(0.1, 0.16, H * (0.55 + (i % 3) * 0.12), 5), c: v ? 0x5f2c33 : 0x6f3823, p: [Math.sin(a + 0.2) * R * 1.03, H * (0.42 + (i % 2) * 0.12), Math.cos(a + 0.2) * R * 1.03] })),
    // 树瘤与苔藓
    { g: tor(0.3, 0.1, 5, 9), c: ct, p: [Math.sin(v ? 0.7 : -0.6) * R * 1.03, H * 0.52, Math.cos(v ? 0.7 : -0.6) * R * 1.03], r: [0, v ? 0.7 : -0.6, 0] },
    { g: sph(0.24, 8, 6), c: INK, p: [Math.sin(v ? 0.7 : -0.6) * R * 1.02, H * 0.52, Math.cos(v ? 0.7 : -0.6) * R * 1.02], s: [1, 1, 0.35], r: [0, v ? 0.7 : -0.6, 0] },
    ...[[1.5, 0.62], [3.6, 0.5], [v ? 5.2 : 4.7, 0.7]].map(([a, s]) => ({ g: sph(s, 8, 5), c: 0x4fae5a, ct: MOSS, p: [Math.sin(a) * R * 0.92, H * 0.86, Math.cos(a) * R * 0.92], s: [1, 0.42, 1] })),
    // 层架蘑菇
    ...(v ? [[-0.35, 0.36, 0.34], [-0.62, 0.62, 0.26]] : [[0.55, 0.4, 0.34], [0.86, 0.68, 0.24]]).flatMap(([a, y, s]) => [
      { g: dome(s, 9, 4), c: 0xff5a7e, ct: 0xffa08a, p: [Math.sin(a) * R * 1.12, H * y, Math.cos(a) * R * 1.12], s: [1, 0.8, 1] },
      { g: sph(s * 0.22, 6, 4), c: 0xffffff, p: [Math.sin(a) * (R * 1.12 + s * 0.3), H * y + s * 0.62, Math.cos(a) * (R * 1.12 + s * 0.3)], s: [1, 0.6, 1] }]),
  ]);
}

/** 树根底盘：一圈会迈步的大脚趾 */
const buildRoots = () => merge([
  { g: lathe([[2.75, 0], [2.4, 0.22], [2.12, 0.5], [1.95, ROOT_H]], 18), c: 0x5f2f2a, ct: 0x8f4c2a },
  { g: cyl(1.88, 1.88, 0.05, 18), c: CREAM, p: [0, ROOT_H, 0] },
  ...around(8, (a, i) => [
    { g: sph(0.62, 8, 6), c: 0x6a3428, ct: 0xa8603a, p: [Math.sin(a) * 2.45, 0.3, Math.cos(a) * 2.45], s: [0.8, 0.62, 1.35], r: [0, a, 0] },
    { g: cone(0.3, 1.1, 6), c: 0x6a3428, ct: 0x9a5434, p: [Math.sin(a + 0.08) * 3.35, 0.16, Math.cos(a + 0.08) * 3.35], r: [Math.PI / 2 - 0.12, 0, 0].map((q, k) => (k === 1 ? a + 0.08 : q)), s: [1, 1, 0.8] },
    ...(i % 3 === 0 ? [{ g: sph(0.4, 8, 5), c: 0x4fae5a, ct: MOSS, p: [Math.sin(a + 0.35) * 2.2, 0.52, Math.cos(a + 0.35) * 2.2], s: [1, 0.45, 1] }] : [])]),
]);

/** 头：最顶上那截粗木桩 */
const buildHead = () => merge([
  { g: lathe([[1.95, 0.02], [2.16, 0.2], [2.2, 0.9], [2.02, 1.7], [1.62, HEAD_H]], 20), c: 0x8f4c2a, ct: 0xcf8748 },
  ...rings(HEAD_H, 1.62),
  ...around(7, (a) => ({ g: cyl(0.1, 0.17, 1.2, 5), c: 0x6f3823, p: [Math.sin(a + 1.1) * 2.12, 0.75, Math.cos(a + 1.1) * 2.12] })).filter((q) => q.p[2] < 1.2),
]);
/** 脸板（整体后仰，俯视角能看清） */
const buildFace = () => merge([
  { g: sph(1.45, 18, 12), c: 0xc07a42, ct: 0xf0b06a, s: [1.18, 0.98, 0.42] },
  { g: sph(0.44, 12, 9), c: INK, p: [-0.66, 0.32, 0.46], s: [1, 1.12, 0.45] }, { g: sph(0.44, 12, 9), c: INK, p: [0.66, 0.32, 0.46], s: [1, 1.12, 0.45] },
  { g: cone(0.27, 0.85, 7), c: 0xb8703c, ct: 0xe09a58, p: [0, 0.02, 0.86], r: [1.45, 0, 0] }, { g: sph(0.13, 8, 6), c: 0xff7a6a, p: [0, 0.07, 1.26] },
  { g: sph(0.2, 8, 6), c: 0xff8a72, p: [-1.08, -0.16, 0.4], s: [1.2, 0.7, 0.4] }, { g: sph(0.2, 8, 6), c: 0xff8a72, p: [1.08, -0.16, 0.4], s: [1.2, 0.7, 0.4] },
  // 苔藓胡子：一把蓬松的老爷爷络腮胡
  ...[[-1.12, -0.52, 0.75, 0.75], [-0.74, -0.86, 0.95, 0.42], [-0.27, -1.08, 1.15, 0.14], [0.27, -1.08, 1.15, -0.14], [0.74, -0.86, 0.95, -0.42], [1.12, -0.52, 0.75, -0.75]].flatMap(([x, y, s, r], i) => [
    { g: sph(0.4, 8, 5), c: BEARD[1], ct: BEARD[0], p: [x, y, 0.4], s: [s, s * 1.15, s * 0.7], r: [0, 0, r] },
    { g: cone(0.34, 0.8, 7), c: BEARD[0], ct: i % 2 ? BEARD[1] : 0xa8e8b0, p: [x * 1.12, y - 0.42 * s, 0.46], r: [Math.PI - 0.35, 0, r], s: [s, s, s * 0.75] }]),
  ...[-1, 1].map((s) => ({ g: sph(0.36, 9, 6), c: BEARD[1], ct: BEARD[0], p: [s * 0.44, -0.3, 0.72], s: [1.35, 0.52, 0.6], r: [0, 0, s * 0.35] })),
]);
const buildEyes = () => merge([-1, 1].flatMap((s) => [{ g: sph(0.27, 10, 8), c: 0xffd23a, ct: 0xfff6a0, p: [s * 0.62, 0.3, 0.62], s: [1, 1.1, 0.4] }, { g: sph(0.12, 8, 6), c: INK, p: [s * 0.58, 0.28, 0.72], s: [0.8, 1.4, 0.4] }, { g: sph(0.06, 6, 5), c: 0xffffff, p: [s * 0.58 + 0.09, 0.42, 0.76] }]));
const buildEyesX = () => merge([-1, 1].flatMap((s) => [0.78, -0.78].map((r) => ({ g: box(0.62, 0.15, 0.1), c: 0xffe14a, p: [s * 0.64, 0.32, 0.68], r: [0, 0, r] }))));
const buildMouth = () => merge([
  { g: sph(0.5, 12, 8), c: 0x3a1028, p: [0, 0, 0], s: [1.25, 0.8, 0.4] }, { g: sph(0.26, 8, 6), c: 0xff5a7a, p: [0, -0.18, 0.1], s: [1.3, 0.6, 0.5] },
  { g: box(0.2, 0.17, 0.12), c: 0xfff3d0, p: [-0.2, 0.28, 0.16] }, { g: box(0.17, 0.13, 0.12), c: 0xfff3d0, p: [0.18, 0.28, 0.16] },
]);
const buildBrow = () => merge([{ g: rbox(0.95, 0.34, 0.3, 0.13, 3), c: BEARD[1], ct: BEARD[0] }, { g: cone(0.15, 0.5, 6), c: BEARD[1], p: [0.56, 0.08, 0], r: [0, 0, -1.2] }]);
/** 树冠：中性色，靠材质 color 染成当季颜色。分左、右、正中三丛，被扯掉一丛就秃一块。side: -1 左 0 中 1 右 */
const buildCrown = (side) => merge([
  [0, 3.1, -0.5, 1.45], [-1.25, 2.6, -0.75, 1.1], [1.25, 2.6, -0.75, 1.1], [0, 2.4, -1.65, 1.2], [-0.75, 3.7, -0.4, 0.85], [0.8, 3.75, -0.7, 0.8],
  [-1.95, 1.75, -0.55, 0.75], [1.95, 1.75, -0.55, 0.75], [-1.15, 1.6, -1.7, 0.85], [1.15, 1.6, -1.7, 0.85], [-2.65, 4.45, -0.35, 0.62], [2.65, 4.45, -0.35, 0.62], [3.15, 3.35, 0.0, 0.42], [-3.15, 3.35, 0.0, 0.42],
  [-0.62, 2.62, 0.72, 0.5], [0.1, 2.75, 0.85, 0.52], [0.78, 2.6, 0.68, 0.46],
].filter(([x]) => (Math.abs(x) < 0.9 ? 0 : Math.sign(x)) === side).map(([x, y, z, r], i) => ({ g: ico(r, r > 0.95 ? 2 : 1), c: i % 2 ? 0x74867c : 0x66786e, ct: [0xffffff, 0xd6e2d0, 0xeef6e6][i % 3], p: [x, y, z], s: [1, 0.86, 1], flat: r <= 0.95 })));
/** 树冠上的枝杈、野花与果子（不随季节染色） */
const buildBloom = (side) => merge([...(side ? [
  { g: cyl(0.17, 0.3, 1.9, 7), c: 0x7a3f28, ct: 0xb06a3c, p: [side * 1.75, 2.75, -0.5], r: [-0.15, 0, -side * 0.75] },
  { g: cyl(0.1, 0.17, 1.2, 6), c: 0x8f4c2a, ct: 0xc27a42, p: [side * 2.55, 3.75, -0.5], r: [0.2, 0, side * 0.1] },
  { g: cyl(0.08, 0.13, 0.9, 6), c: 0x8f4c2a, ct: 0xc27a42, p: [side * 2.72, 3.15, -0.2], r: [0.5, 0, -side * 1.2] },
] : []), ...[[-0.75, 4.35, 0.05, 0], [0.7, 4.3, -0.15, 1], [-1.75, 3.35, -0.2, 1], [1.8, 3.3, -0.3, 0], [0.35, 4.25, -1.25, 0], [-0.55, 3.45, -2.1, 1], [1.05, 3.2, -2.0, 0], [0.5, 3.95, 0.72, 1]].filter(([x]) => (Math.abs(x) < 0.9 ? 0 : Math.sign(x)) === side).flatMap(([x, y, z, k]) => (k
  ? [{ g: sph(0.27, 8, 6), c: 0xf09a1e, ct: 0xffe06a, p: [x, y, z] }, { g: dome(0.28, 8, 4), c: 0x7a4a2e, p: [x, y + 0.06, z] }]
  : [...around(5, (a) => ({ g: sph(0.15, 6, 4), c: 0xff9ad0, ct: 0xffd6ee, p: [x + Math.sin(a) * 0.19, y, z + Math.cos(a) * 0.19], s: [1, 0.55, 1] })), { g: sph(0.12, 6, 5), c: 0xffe14a, p: [x, y + 0.06, z] }]))]);
/** 胳膊被扯掉后肩膀上的断茬 */
const buildStub = () => merge([{ g: cyl(0.52, 0.6, 0.5, 9), c: 0x7a3f28, ct: 0xb06a3c, r: [0, 0, Math.PI / 2] }, ...[0.44, 0.3, 0.15].map((q, i) => ({ g: cyl(q, q, 0.05, 9), c: i % 2 ? RING : CREAM, p: [0.26 + i * 0.02, 0, 0], r: [0, 0, Math.PI / 2] })), ...[-0.3, 0.05, 0.32].map((z, i) => ({ g: cone(0.1, 0.42 + i * 0.1, 5), c: CREAM, p: [0.42, i * 0.12 - 0.16, z], r: [0, 0, -Math.PI / 2] }))]);
/** 手臂：肩在原点，沿 -Y 下垂 */
const buildArm = () => merge([
  { g: cyl(0.3, 0.24, 1.15, 7), c: 0xa8603a, ct: 0x7a3f28, p: [0, -0.5, 0] }, { g: sph(0.34, 9, 7), c: 0x8f4c2a, ct: 0xb06a3c },
  { g: sph(0.5, 10, 8), c: 0x8f4c2a, ct: 0xc27a42, p: [0, -1.25, 0.05], s: [1, 0.95, 0.9] },
  ...[-0.3, 0, 0.3].map((x) => ({ g: cone(0.15, 0.55, 6), c: 0x7a3f28, ct: 0xb06a3c, p: [x, -1.68, 0.18], r: [Math.PI - 0.3, 0, -x * 0.8] })),
  { g: sph(0.3, 8, 5), c: 0x4fae5a, ct: MOSS, p: [0, -0.98, -0.2], s: [1.3, 0.5, 1] },
]);
/** 抡出去的大臂：沿 +Z，长 BOUGH；拳头单独一块，臂拉长时不跟着变形 */
const buildBough = () => { const at = (k) => [Math.sin(k * 5) * 0.3, 0.3 * Math.sin(k * 4), k * BOUGH]; return merge(Array.from({ length: 6 }, (_, i) => { const k = (i + 0.5) / 6, p = at(k), a = at(k - 0.08), b = at(k + 0.08), rx = Math.PI / 2 - Math.atan2(b[1] - a[1], b[2] - a[2]), ry = Math.atan2(b[0] - a[0], b[2] - a[2]), r = lerp(0.62, 0.4, k); return [
  { g: cyl(r * 0.94, r, BOUGH / 6 + 0.16, 8), c: 0x7a3f28, ct: 0xb06a3c, p, r: [rx, 0, -ry] }, ...(i % 2 ? [{ g: cone(0.17, 0.8, 5), c: 0x8f4c2a, ct: 0xd08a52, p: [p[0] + r * 0.9, p[1] + 0.2, p[2]], r: [0.6, 0, -0.9] }] : []), { g: sph(0.4, 7, 5), c: 0x4fae5a, ct: MOSS, p: [p[0] - 0.1, p[1] + r * 0.85, p[2]], s: [1.2, 0.4, 1.3] }]; }).flat()); };
const buildFist = () => merge([{ g: sph(1.15, 12, 9), c: 0x8f4c2a, ct: 0xcf8748, s: [1.05, 0.9, 1] }, ...[-0.62, 0, 0.62].map((x) => ({ g: sph(0.46, 9, 7), c: 0x7a3f28, ct: 0xc27a42, p: [x, 0.1, 0.92], s: [0.85, 0.95, 1.1] })), { g: sph(0.6, 8, 5), c: 0x4fae5a, ct: MOSS, p: [0, 0.85, -0.25], s: [1.35, 0.42, 1.1] }]);
/** 砸人的大果子：带壳帽的橡果 */
const buildFruit = () => merge([{ g: sph(0.92, 14, 10), c: 0xd8123c, ct: 0xff6a80, p: [0, 0, 0], s: [1, 1.12, 1] }, { g: dome(1.02, 14, 6), c: 0x8a1038, ct: 0xc83a58, p: [0, 0.22, 0], s: [1, 0.78, 1] }, { g: cyl(0.1, 0.14, 0.5, 6), c: 0x5f2f2a, p: [0, 1.2, 0] }, { g: cone(0.16, 0.36, 6), c: 0xffd0d8, p: [0, -1.1, 0], r: [Math.PI, 0, 0] }]);
/** 会扎人的根是红的，和自己人那排棕色石刺分开 */
const buildSpike = () => merge([
  { g: cone(0.66, 1.4, 7), c: 0x8a1038, ct: 0xe02850, p: [0, 0.55, 0] }, { g: cone(0.42, 1.8, 7), c: 0xe02850, ct: 0xfff0f0, p: [0.12, 1.4, 0], r: [0, 0, -0.18] },
  { g: cone(0.28, 1.1, 6), c: 0xc01c48, ct: 0xffd8dc, p: [-0.46, 0.6, 0.12], r: [0, 0, 0.5] }, { g: cone(0.28, 1, 6), c: 0xc01c48, ct: 0xffd8dc, p: [0.44, 0.5, -0.25], r: [-0.4, 0, -0.6] },
]);
const buildBird = () => merge([
  { g: sph(0.3, 9, 6), c: 0xffc82e, ct: 0xfff08a, p: [0, 0.28, 0], s: [1, 0.95, 1.1] }, { g: cone(0.09, 0.22, 5), c: 0xff7a2e, p: [0, 0.3, 0.38], r: [Math.PI / 2, 0, 0] },
  { g: sph(0.045, 5, 4), c: INK, p: [-0.12, 0.4, 0.24] }, { g: sph(0.045, 5, 4), c: INK, p: [0.12, 0.4, 0.24] },
  { g: sph(0.18, 7, 5), c: 0xffa21a, p: [-0.28, 0.3, -0.04], s: [0.4, 0.7, 1] }, { g: sph(0.18, 7, 5), c: 0xffa21a, p: [0.28, 0.3, -0.04], s: [0.4, 0.7, 1] },
  { g: tor(0.3, 0.12, 4, 8), c: 0x8a5a34, p: [0, 0.05, 0], r: [Math.PI / 2, 0, 0] },
]);
/** 从正中劈开后露出来的木纹：竖着的一层层年轮，左右两半各贴一片 */
const buildGrain = () => { const H = ROOT_H + LOG_H + HEAD_H - 0.12; return merge([-1, 1].flatMap((s) => [1.9, 1.52, 1.14, 0.76, 0.38, 0.12].map((w, i) => ({ g: box(0.01, H - i * 0.02, w * 2), c: i === 5 ? 0xa8603a : i % 2 ? RING : CREAM, p: [s * (0.05 - i * 0.007), H / 2 + 0.04, 0] })))); };
/** 部件表：惰性构建并缓存 */
const PARTS = {
  log0: () => buildLog(0), log1: () => buildLog(1), roots: buildRoots, head: buildHead, face: buildFace, arm: buildArm, stub: buildStub,
  crownL: () => buildCrown(-1), crownM: () => buildCrown(0), crownR: () => buildCrown(1), bloomL: () => buildBloom(-1), bloomM: () => buildBloom(0), bloomR: () => buildBloom(1),
  eyes: buildEyes, eyesX: buildEyesX, mouth: buildMouth, brow: buildBrow, bird: buildBird, bough: buildBough, fist: buildFist, spike: buildSpike, fruit: buildFruit, grain: buildGrain,
};
const cache = {}, geo = (k) => (cache[k] ??= PARTS[k]());

/** 庞然大物碾过：清掉脚下的小道具（地标留给主角自己砍） */
function crushProps(G, x, z, r) {
  for (const p of [...G.world.near(x, z, r)]) if (p.alive && !p.def.landmark && Math.hypot(p.x - x, p.z - z) < r + p.r * 0.6) G.world.cutProp(p, angOf(p.x - x, p.z - z), { kind: 'sweep', quiet: true });
}

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), UP = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), S = new THREE.Vector3(), C = new THREE.Color();

export class Treant extends Boss {
  /** 预热：每调用一次构建一个部件，全部就绪后返回 true（在预警期间逐帧调用，避免登场卡顿） */
  static prewarm() { for (const k in PARTS) if (!cache[k]) { geo(k); return false; } return true; }

  constructor(G, x, z) {
    super(G, x, z, { id: 'treant', name: '千年古树', hp: 2600, color: 0xffc27a, cut: CREAM, from: 1, scaled: true });
    for (const v of [0, 1]) if (!G.arch.has('treantlog' + v)) G.arch.define('treantlog' + v, () => geo('log' + v).clone(), { max: 6, cut: CREAM });
    const m = (k, o) => toonMesh(geo(k), { mat: this.mat, ...o }), skin = toonMat(); // 脸单用一份材质：全身闪白时表情还得看得清

    this.tower = new THREE.Group(); this.group.add(this.tower);
    this.roots = m('roots'); this.tower.add(this.roots);
    this.logs = [0, 1, 0].map((v, i) => { const mesh = m('log' + v); mesh.rotation.y = i * 0.35 - 0.4; this.tower.add(mesh); return { v, mesh, off: 0, ox: (i % 2 ? 1 : -1) * 0.1 }; });
    // 头部：木桩 + 脸 + 树冠 + 双臂
    this.head = new THREE.Group(); this.tower.add(this.head);
    this.leafMat = toonMat(); this.leafMat.color.set(SEASON[0].c).multiplyScalar(1.3); this.mats.push(this.leafMat);
    this.eyeMat = toonMat({ emissive: 0xffa21a, emissiveIntensity: 0.45 });
    this.crown = new THREE.Group(); this.tufts = ['L', 'M', 'R'].map((k) => { const c = toonMesh(geo('crown' + k), { mat: this.leafMat }); c.add(m('bloom' + k, { shadow: false })); this.crown.add(c); return c; });
    this.face = new THREE.Group(); this.face.position.set(0, 1.32, 1.5); this.face.rotation.x = -0.5;
    this.eyes = toonMesh(geo('eyes'), { mat: this.eyeMat, outline: false, shadow: false });
    this.eyesX = toonMesh(geo('eyesX'), { mat: this.eyeMat, outline: false, shadow: false });
    this.mouth = m('mouth', { mat: skin, outline: false, shadow: false }); this.mouth.position.set(0, -0.56, 0.62);
    this.brows = [-1, 1].map((s) => { const b = m('brow', { mat: skin, shadow: false }); b.position.set(s * 0.66, 0.86, 0.62); b.scale.x = s; this.face.add(b); return b; });
    this.face.add(m('face', { mat: skin }), this.eyes, this.eyesX, this.mouth);
    this.arms = [-1, 1].map((s) => { const a = m('arm'); a.position.set(s * 2.1, 1.15, 0.45); this.head.add(a); return a; });
    this.stub = m('stub'); this.stub.position.set(2.1, 1.2, 0.35); this.stub.visible = false;
    this.bird = m('bird'); this.wood = m('head'); this.head.add(this.wood, this.crown, this.face, this.bird, this.stub);
    this.bough = new THREE.Group(); this.limb = m('bough'); this.fist = m('fist'); this.bough.add(this.limb, this.fist); this.bough.visible = false; this.group.add(this.bough);
    this.grain = new THREE.Mesh(geo('grain'), new THREE.MeshBasicMaterial({ vertexColors: true })); this.grain.visible = false; this.tower.add(this.grain);
    this.spikeB = new SliceBatch(G.view.scene, geo('spike'), { max: 110, cut: CREAM }); this.fruitB = new SliceBatch(G.view.scene, geo('fruit'), { max: 16, cut: CREAM });
    this.trail = new ArcTrail(G.view.scene, { life: 0.22, max: 70 }); this.trail.mat.uniforms.uC.value.set(0xffd0d8); this.trail.mat.uniforms.uC2.value.set(0xe02050);

    // 被捅的那一下：右边树冠连胳膊没了，脑门上豁一块
    const at = new THREE.Object3D(); at.position.set(1.3, 2.6, 0.6); this.head.add(at); this.sites = [{ at, mesh: this.wood, c: [1.35, 2, 1.1], r: 1.15, color: CREAM, deep: RING, chunk: 0x8f4c2a }];
    this.size = 3.3; this.body0 = 2.9; this.core = this.part({ r: 2.35, h: 4.5, alive: false });
    Object.assign(this, { sq: 1, sqV: 0, lean: 0, leanTo: 0, arm: 0, armTo: 0, mo: 0, moTo: 0, dig: 0, step: 0, shake: 0, crownK: 0.02, crownV: 0, grown: 0, boughK: 0, boughA: 0, side: 1, tip: 0, headOff: 0, fallV: 0, hitDir: 0, crushT: 0, birdT: -1, thumps: 0, spikes: [], fruits: [] });
    this.y = -this.height; this.set('intro');
  }
  /** 0..2：已被斩飞几截 */
  get phase() { return 3 - this.logs.length; }
  get height() { return (ROOT_H + this.logs.length * LOG_H + 5) * this.gk; }
  /** 躺下时脸和树冠占的那一圈 */
  get lying() { return 4.4 * this.gk; }
  topAt(v) { return this.head.localToWorld(this.tip > 0.5 ? v.set(0, 1.6, 3.4) : v.set(0, 4.8, 0.2)); }
  /** 大臂够多远：比这一站的剑短一点，剑练长了就能站在外面砍 */
  get armR() { return Math.max(7.2 * this.gk, 3 + this.G.stage.def.len[1] * 0.52); }
  leaves(n) { this.G.fx.leaves(this.x, this.height * 0.75, this.z, n, SEASON[this.phase].leaf); }
  onDamage(hit) { this.hitDir = hit.dir ?? 0; this.crownV += 1.4; if (Math.random() < 0.3) this.leaves(3); }

  think(dt) {
    const G = this.G, h = G.hero, p = this.phase, st = this.st, K = this.gk;
    this.tickSpikes(dt); this.tickFruits(dt);
    if (p < 2 && this.frac <= LOP[p] && !['intro', 'lop', 'down', 'wake'].includes(this.state)) this.lop();
    switch (this.state) {
      case 'intro': this.intro(dt); break;
      case 'walk': { // 尽量站到人的北边：脸朝镜头，也不挡视线
        const a = this.toHero(), gx = h.x - this.x - Math.sin(a) * 5 * K, gz = h.z - this.z - 3 * K - Math.cos(a) * 3 * K, d = Math.hypot(gx, gz); this.turn(a, 3.2 + p, dt); this.leanTo = 0.05; this.armTo = 0; this.moTo = 0;
        if (d > 1) { const v = (2 + p * 0.7) * K * this.hasteK * Math.min(1, d / 3) * (d > 12 * K ? 1.8 : 1); this.move(gx / d * v * dt, gz / d * v * dt); this.waddle(v, dt); }
        if (st > (1.25 - p * 0.15) / this.hasteK) this.next();
        break;
      }
      case 'root': { // 先举手亮红条，双臂一插，树根沿着红条顶出来
        const w = this.windT; this.turn(this.aim, 9, dt); this.armTo = st < w ? 1 : -0.5; this.leanTo = st < w ? -0.14 : 0.24; this.moTo = 0.6;
        if (st >= w && !this.done) { this.done = true; this.erupt(); }
        if (this.done && st > w + 0.45) {
          if (++this.n < this.plan.length) this.aimRoots(this.W(0.75)); else if (this.missed && this.near(this.x, this.z, 17 * K) && this.expose(2.3 - this.hard * 0.15)) this.set('stuck'); else this.rest();
        }
        break;
      }
      case 'stuck': // 手拔不出来，整棵树往后挣
        this.armTo = -0.55; this.leanTo = 0.3 - 0.16 * Math.abs(Math.sin(st * 5.5)); this.moTo = 1; if (Math.random() < dt * 10) G.fx.dust(this.x + Math.sin(this.ang) * 2.6 * K, 0.2, this.z + Math.cos(this.ang) * 2.6 * K, 2, 1);
        if (this.openT <= 0) { this.sqV += 7; G.fx.dust(this.x, 0.2, this.z, 12, 3 * K); G.audio.play('emerge', { x: this.x }); this.rest(); }
        break;
      case 'fruit': { // 抖树冠：果子一颗接一颗，追着人的脚步砸
        const w = this.W(0.6), gap = 0.52 / Math.sqrt(this.hasteK), N = 3 + p + (this.hard ? 1 : 0); this.turn(this.toHero(), 2, dt); this.moTo = 0.9; this.armTo = 0.6; this.leanTo = 0; if (st < w + N * gap) this.shake = 1;
        if (this.n < N && st > w + this.n * gap) { const i = this.n++, t = 0.35 * Math.min(1, 8 / (Math.hypot(h.vx, h.vz) || 1)); this.drop(h.x + h.vx * t, h.z + h.vz * t); if (this.hard && i % 2) { const a = rand(TAU); this.drop(h.x + Math.sin(a) * 4.6 * K, h.z + Math.cos(a) * 4.6 * K); } }
        if (st > w + N * gap + 0.8) this.rest();
        break;
      }
      case 'sweep': this.sweep(dt); break;
      case 'lop': this.falling(dt); break;
      case 'down': // 转过身，仰面横着栽倒，脑袋歪在左边：竖着躺就有半截在画面外头
        this.turn(Math.PI - 0.95, 13, dt); this.leanTo = 0; this.armTo = 0; this.moTo = 1; this.tip = st < 0.42 ? ease.inQuad(st / 0.42) : 1 - 0.07 * Math.abs(Math.sin((st - 0.42) * 9)) * Math.exp((0.42 - st) * 6);
        if (st >= 0.42 && !this.done) { this.done = true; this.leaves(30); G.view.shake(0.7); G.audio.play('slam', { x: this.x }); for (let i = -1; i <= 1; i++) G.fx.dust(this.x, 0.2, this.z + i * 2.6 * K, 10, 2.2 * K); this.crownV -= 6; crushProps(G, this.x, this.z + 1.8 * K, 4.4 * K); }
        break;
      case 'wake': // 一挺身蹦起来
        this.tip = 1 - ease.outBack(clamp(st / 0.5, 0, 1)); this.y = Math.sin(clamp(st / 0.5, 0, 1) * Math.PI) * 1.6 * K; if (st > 0.2) this.turn(this.toHero(), 12, dt);
        if (st > 0.5 && !this.done) { this.done = true; this.tip = this.y = 0; this.thud(4.5 * K); G.audio.play('roar'); this.moTo = this.armTo = 1; }
        if (st > 1.1) this.rest();
        break;
    }
    const up = !['intro', 'down', 'wake'].includes(this.state); Object.assign(this.core, { x: this.x, z: this.z, r: 2.35 * K, h: (1.5 + this.logs.length * 0.7) * K, alive: up });
    if (up) { this.shove(1.9 * K, dt); if ((this.crushT -= dt) <= 0) { this.crushT = 0.15; crushProps(G, this.x, this.z, 2.2 * K); } }
  }
  next() { const L = SEQ[this.phase]; let m = L[this.seq++ % L.length]; if (m === 'sweep' && this.distHero() > this.armR + 3 * this.gk) m = 'fruit'; this.cast(m); } // 站得老远的，横扫够不着，改砸果子
  cast(m) {
    this.n = 0; this.done = false; this.set(m);
    if (m === 'root') { this.stake(); this.plan = ROOTS[Math.min(ROOTS.length - 1, this.phase + this.hard)]; this.aimRoots(this.W(1)); } else if (m === 'sweep') { this.times = this.phase + this.hard > 1 ? 2 : 1; this.side = this.tears || Math.random() < 0.5 ? 1 : -1; this.aimSweep(this.W(1.2)); } else this.G.audio.play('charge', { x: this.x });
  }
  rest() { this.set('walk'); this.moTo = 0; }
  move(dx, dz) {
    this.x += dx; this.z += dz; const G = this.G;
    for (const p of G.world.near(this.x, this.z, 3 * this.gk)) if (p.def.landmark) { const ex = this.x - p.x, ez = this.z - p.z, d = Math.hypot(ex, ez) || 1, rr = p.r + 2.2 * this.gk; if (d < rr) { this.x = p.x + ex / d * rr; this.z = p.z + ez / d * rr; } }
    G.world.clampIn(this, 3.4);
  }
  /** 左右摇摆着迈步 */
  waddle(v, dt) {
    const was = Math.floor(this.step / Math.PI); this.step += dt * (2.6 + v * 0.9);
    if (Math.floor(this.step / Math.PI) !== was) { this.sqV -= 1.3; const s = was % 2 ? 1 : -1, a = this.ang + s * Math.PI / 2; this.G.fx.dust(this.x + Math.sin(a) * 2.2 * this.gk, 0.15, this.z + Math.cos(a) * 2.2 * this.gk, 3, 0.8); this.G.view.shake(0.06); this.G.audio.play('thud', { vol: 0.35, x: this.x }); }
  }
  /** 一屁股墩在地上 */
  thud(r) { const G = this.G; this.sq = 0.62; this.sqV = 0; this.crownV += 6; G.view.shake(0.5); G.audio.play('slam', { x: this.x }); G.fx.ring(this.x, this.z, r * 1.3, { color: CREAM, life: 0.4 }); G.fx.dust(this.x, 0.2, this.z, 18, r * 0.6); this.leaves(12); crushProps(G, this.x, this.z, 3 * this.gk); }

  // ———————————— 树根 ————————————
  aimRoots(w) {
    const K = this.gk, n = this.plan[this.n], a = this.aim = this.toHero(), len = clamp(this.distHero() + 6 * K, 13 * K, 42); this.st = 0; this.done = false; this.windT = w; this.G.audio.play('burrow', { x: this.x });
    this.lanes = Array.from({ length: n }, (_, i) => ({ a: a + (i - (n - 1) / 2) * 0.62, len })); for (const q of this.lanes) this.warn('line', this.x, this.z, { ang: q.a, len, half: LANE * K, life: w });
  }
  erupt() {
    const G = this.G, h = G.hero, K = this.gk; this.sqV -= 5; G.view.shake(0.35); G.audio.play('slam', { x: this.x }); G.audio.play('emerge', { x: this.x }); G.fx.dust(this.x, 0.2, this.z, 10, 3 * K);
    for (const { a, len } of this.lanes) {
      const s = Math.sin(a), c = Math.cos(a), dx = h.x - this.x, dz = h.z - this.z, f = dx * s + dz * c; if (f > 0 && f < len && Math.abs(dx * c - dz * s) < LANE * K + h.r * h.scale * 0.4) h.hurt(1, h.x - s, h.z - c, { iframe: 1.6 });
      for (let d = 3.2 * K, i = 0; d < len && this.spikes.length < 108; d += 1.45 * K, i++) { const w = (i % 2 ? 0.42 : -0.42) * K, x = this.x + s * d + c * w, z = this.z + c * d - s * w; if (!G.world.outside(x, z, 0.5)) this.spikes.push({ x, z, a: rand(TAU), k: rand(0.85, 1.15), t: -i * 0.014 }); }
    }
  }
  tickSpikes(dt) { const L = this.spikes; for (let i = L.length - 1; i >= 0; i--) { const s = L[i], was = s.t; s.t += dt; if (was <= 0 && s.t > 0) this.G.fx.burst(s.x, 0.3, s.z, { n: 2, colors: [0xe02850, CREAM], speed: [1, 5], up: [4, 9], size: [0.14, 0.3], shape: 2, g: 20 }); if (s.t > 0.75) L.splice(i, 1); } }

  // ———————————— 果子 ————————————
  drop(x, z) { const G = this.G, o = { x, z }; G.world.clampIn(o, 1.5); const T = this.W(1.1), r = 2 * this.gk; this.fruits.push({ ...o, x0: this.x, z0: this.z, y0: this.height * 0.7, t: 0, T, r, a: rand(TAU) }); this.warn('circle', o.x, o.z, { r, life: T }); this.crownV += 5; this.leaves(4); G.audio.play('spit', { x: this.x }); }
  tickFruits(dt) {
    const G = this.G, L = this.fruits;
    for (let i = L.length - 1; i >= 0; i--) {
      const s = L[i]; s.t += dt; if (s.t >= s.T + 0.45) { L.splice(i, 1); continue; } if (s.t < s.T || s.hit) continue;
      s.hit = true; this.strikeHero(s.x, s.z, s.r * 0.92); G.view.shake(0.16); G.audio.play('thud', { x: s.x }); G.fx.dust(s.x, 0.2, s.z, 7, s.r * 0.6); G.fx.burst(s.x, 0.4, s.z, { n: 6, colors: [0xff4a6a, 0x8f4c2a], r: 0.6, speed: [3, 7], up: [3, 8], size: [0.16, 0.34], shape: 2, g: 20 });
    }
  }

  // ———————————— 大臂 ————————————
  aimSweep(w) { this.st = 0; this.done = this.hurtOnce = false; this.windT = w; this.R = this.armR; this.aim = this.toHero(); this.prevA = this.aim - this.side * (HALF + 0.35); this.bar('sector', this.x, this.z, { r: this.R, ang: this.aim, half: HALF, life: w }); this.G.audio.play('charge', { x: this.x }); }
  sweep(dt) {
    const G = this.G, h = G.hero, w = this.windT, dur = 0.32, t = this.st, R = this.R, s = this.side, half = HALF;
    if (t < w) { this.turn(this.aim, 9, dt); this.boughK = damp(this.boughK, 0.4 + 0.5 * t / w, 10, dt); this.boughA = this.aim - s * (half + 0.35 * t / w); this.leanTo = -0.12; this.moTo = 0.5; return; } // 大臂往后拉满
    if (t < w + dur) {
      if (!this.done) { this.done = true; G.audio.play('swing', { len: 14, pitch: 0.6 }); G.view.shake(0.25); this.leanTo = 0.18; }
      const a = this.aim + s * lerp(-half - 0.35, half, ease.outQuad((t - w) / dur)), lo = Math.min(a, this.prevA), hi = Math.max(a, this.prevA), d = this.distHero(), n = Math.ceil((hi - lo) / 0.09); this.boughK = damp(this.boughK, 1, 40, dt); this.ang = this.aim + s * 0.5 * (t - w) / dur;
      if (!this.hurtOnce && d < R + h.r * h.scale * 0.4 && Math.abs(angDiff(this.aim, this.toHero())) < half + 0.06 && Math.abs(angDiff((lo + hi) / 2, this.toHero())) < (hi - lo) / 2 + 0.1) this.hurtOnce = h.hurt(1, this.x, this.z, { iframe: 1.6 });
      for (let i = 1; i <= n; i++) { const q = lerp(this.prevA, a, i / n); this.trail.add(this.x + Math.sin(q) * R * 0.45, 1.2 * this.gk, this.z + Math.cos(q) * R * 0.45, this.x + Math.sin(q) * R, 1.2 * this.gk, this.z + Math.cos(q) * R); }
      let cut = 0; for (const p of G.world.near(this.x, this.z, R)) { const dx = p.x - this.x, dz = p.z - this.z; if (cut < 3 && p.def.big && !p.def.landmark && p.def.tier < 2 && Math.hypot(dx, dz) < R && Math.abs(angDiff((lo + hi) / 2, angOf(dx, dz))) < (hi - lo) / 2 + 0.05) { cut++; G.world.cutProp(p, angOf(dx, dz) + s * Math.PI / 2, { kind: 'blast', quiet: true }); } } // 挡路的树一并抽断
      this.prevA = this.boughA = a; return;
    }
    this.unbar(); this.leanTo = 0; if (t < w + dur + 0.3) return;
    if (++this.n < this.times) { this.side *= -1; this.aimSweep(this.W(1.1)); } else if (t > w + dur + 0.5) this.rest();
  }

  // ———————————— 斩飞一截 ————————————
  /** 把第 i 截从塔里抽掉，横着飞出去 */
  lop() {
    const G = this.G, i = this.logs.length === 3 ? 1 : 0, L = this.logs.splice(i, 1)[0], K = this.gk, cy = (ROOT_H + (i + 0.5) * LOG_H) * K, dir = this.hitDir; this.stopMoves(); this.group.updateMatrixWorld(true);
    const d = G.debris.toss(G.arch.get('treantlog' + L.v), L.mesh.matrixWorld, { dir, vh: 27, vy: 9, big: true, life: 1.5 }); d.rad = LOG_R * 0.8 * K; d.size = 3.4 * K; d.av = 6.5; d.flash = 1; this.tower.remove(L.mesh);
    for (const q of this.logs.slice(i)) q.off = LOG_H; this.headOff = LOG_H; this.fallV = 0; this.seq = 0; this.done = false; if (this.birdT < 0) this.birdT = 0;
    G.time.slow(0.25, 0.35); G.view.shake(0.6); G.audio.play('bosssplit'); G.audio.play('cutwood', { big: 4, x: this.x }); G.fx.ring(this.x, this.z, 6 * K, { color: 0xffffff, life: 0.35, width: 0.3, y: cy }); G.fx.burst(this.x, cy, this.z, { n: 18, colors: [CREAM, 0xc27a42, 0x8f4c2a], r: 1.8, speed: [4, 13], up: [2, 9], size: [0.16, 0.42], shape: 2, g: 20 }); this.leaves(24); G.pickups.drop(this.x, this.z, { coin: 4 }); this.set('lop');
  }
  /** 上半身先悬空愣一下，再整个墩下来 */
  falling(dt) {
    this.armTo = 1; this.moTo = 1; this.leanTo = 0; if (this.st < 0.2) return;
    if (this.headOff > 0) { this.fallV += 58 * dt; for (const L of this.logs) L.off = Math.max(0, L.off - this.fallV * dt); this.headOff = Math.max(0, this.headOff - this.fallV * dt); if (this.headOff <= 0) this.thud(4.5 * this.gk); } else if (this.st > 1) this.rest();
  }
  /** 手头的招全收了 */
  stopMoves() { this.clearWarns(); this.fruits.length = 0; this.spikes.length = 0; this.boughK = 0; this.openT = this.downed ? this.openT : 0; for (const L of this.logs) L.off = 0; this.headOff = 0; }

  // ———————————— 登场：三下从地里拱出来 ————————————
  intro(dt) {
    const G = this.G, st = this.st, k = clamp((st - 0.25) / 0.26, 0, 3), i = Math.min(2, Math.floor(k)); this.turn(this.toHero(), 3, dt); this.y = -this.height * (1 - Math.min(1, (i + ease.outBack(Math.min(1, (k - i) * 1.4))) / 3));
    if (!this.thumps) { this.thumps = 1; crushProps(G, this.x, this.z, 4.2 * this.gk); G.audio.play('burrow', { x: this.x }); G.fx.dust(this.x, 0.1, this.z, 14, 2.4 * this.gk); }
    if (st > 0.25 && i + 2 > this.thumps) { this.thumps = i + 2; this.sqV += 2.2; G.view.shake(0.26); G.audio.play('thud', { x: this.x }); G.fx.dust(this.x, 0.2, this.z, 10, 3 * this.gk); }
    if (st > 1.05 && !this.done) { this.done = true; this.y = 0; this.grown = 1; this.crownV = 16; G.view.shake(0.5); G.audio.play('roar'); this.leaves(40); G.fx.ring(this.x, this.z, 9 * this.gk, { color: 0xd6ff8f, life: 0.5 }); }
    this.moTo = this.done ? 1 : 0; this.armTo = this.done ? 1 : 0.6; if (st > 1.6) { this.y = 0; this.rest(); }
  }

  onDown() { if (this.logs.length > 2) { this.lop(); this.logs.forEach((L) => (L.off = 0)); } this.stopMoves(); this.grown = 1; this.done = false; this.set('down'); }
  onWake() { this.done = false; this.seq = 0; this.set('wake'); }
  /** 右边的树冠连胳膊被捅没了 */
  onTear() { this.arms[1].visible = this.tufts[2].visible = this.bird.visible = false; this.stub.visible = true; this.birdT = 9; this.leaves(30); this.G.audio.play('cutwood', { big: 3, x: this.x }); }
  onFinish() { this.grain.visible = true; this.G.splits.cut(this.group, { x: this.x, y: 0, z: this.z }, { x: 1, y: 0, z: 0 }, { cut: CREAM, gap: 2.4, tilt: 0.5, life: 3 }); }
  onDefeat() { this.stopMoves(); this.trail.clear(); this.tip = 0; this.y = 0; this.step = 0; this.set('walk'); this.leaves(30); }

  // ———————————— 姿态 ————————————
  pose(dt) {
    const f = Math.min(dt, 0.03), t = this.t, dying = this.dying, G = this.G, stun = this.openT > 0 || this.state === 'lop', T = this.tip, flat = T > 0.6;
    this.sqV += ((1 - this.sq) * 190 - this.sqV * 13) * f; this.sq = clamp(this.sq + this.sqV * f, 0.45, 1.4);
    if (dying) { this.ang = dampAng(this.ang, 0, 6, dt); this.leanTo = 0.03; this.armTo = 0.75 + Math.sin(t * 9) * 0.25; this.moTo = 0.7 + Math.sin(t * 13) * 0.3; this.shake = 1; if (Math.random() < dt * 14) this.leaves(2); this.calm = damp(this.calm ?? 1, G.finisher.phase === 'hold' || G.finisher.phase === 'slash' ? 0 : 1, 9, dt); } // 剑落下时站直，保证从正中间劈开
    this.lean = damp(this.lean, this.leanTo, 9, dt); this.arm = damp(this.arm, this.armTo, 11, dt); this.mo = damp(this.mo, this.moTo, 14, dt); this.shake = Math.max(0, this.shake - dt * 4);
    const w = 1 / Math.sqrt(this.sq), n = this.logs.length + 1; this.tower.scale.set(w, this.sq, w);
    // 仰面躺下：绕着脚跟倒，身子抬到树干半径那么高；整棵树的正中落在圆盘上
    this.tower.rotation.x = -T * Math.PI / 2; const D = this.slump(0.36 * T); this.tower.position.set(D.x, Math.sin(Math.min(1, Math.max(0, T)) * Math.PI / 2) * 1.75, D.z + T * (ROOT_H + this.logs.length * LOG_H + 0.5));
    // 逐节累加倾角，整座塔像弹簧一样晃
    const walk = this.state === 'walk' && !dying ? Math.sin(this.step) * 0.075 : 0, tremble = (stun || dying ? Math.sin(t * 47) * 0.018 : 0) + (dying ? Math.sin(t * 2.6) * 0.09 * this.calm : 0); let x = 0, y = ROOT_H + Math.abs(walk) * 1.6, z = 0, rx = 0, rz = 0; this.roots.rotation.z = walk * 0.8; this.roots.position.y = Math.abs(walk) * 1.6;
    for (let i = 0; i < n; i++) {
      const L = this.logs[i], o = L ? L.mesh : this.head, hh = L ? LOG_H : 0; rx += (this.lean + Math.sin(t * 1.7 - i * 0.6) * 0.012) / n * 1.8; rz += (-walk * 1.1 + tremble + Math.sin(t * 1.3 - i * 0.7) * 0.014) / n * 1.6;
      o.position.set(x + (L ? L.ox : 0), y + (L ? L.off : this.headOff), z); o.rotation.x = rx; o.rotation.z = rz; x -= Math.sin(rz) * hh; y += hh; z += Math.sin(rx) * hh;
    }
    // 树冠弹簧：长出来、抖动、换季
    this.crownV += ((Math.max(0.02, this.grown) - this.crownK) * 150 - this.crownV * 11) * f; this.crownK = clamp(this.crownK + this.crownV * f, 0.01, 1.5); this.crown.scale.set(this.crownK, this.crownK * (1 + Math.sin(t * 2.3) * 0.015) * (1 - 0.36 * T), this.crownK * (1 - 0.25 * T)); this.crown.rotation.y = this.shake * Math.sin(t * 34) * 0.07; this.crown.position.x = this.shake * Math.sin(t * 41) * 0.08; this.leafMat.color.lerp(C.set(SEASON[this.phase].c).multiplyScalar(1.3), 1 - Math.exp(-5 * dt));
    // 表情
    const X = dying || stun, angry = X ? -0.35 : 0.16 + (this.phase + this.tears) * 0.13; this.eyes.visible = !X; this.eyesX.visible = X; this.eyes.scale.y = !X && t % 3.4 < 0.12 ? 0.12 : 1; this.mouth.scale.set(0.75 + this.mo * 0.45, 0.22 + this.mo * 1.05, 1); this.brows[0].rotation.z = -angry; this.brows[1].rotation.z = angry; for (const b of this.brows) b.position.y = 0.86 + (X ? 0.16 : 0) + this.mo * 0.06;
    // 胳膊：举起、插进土里（抻长到够着地）、躺下时摊成大字；抡出去的那条换成大臂
    this.dig = damp(this.dig, this.state === 'stuck' || (this.state === 'root' && this.done) ? 1 : 0, 16, dt); const reach = (this.head.position.y + 1.4) / 1.6, out = this.boughK > 0.12 && (this.tears || this.side > 0 ? 0 : 1);
    for (let i = 0; i < 2; i++) { const s = i ? 1 : -1, a = this.arms[i], up = this.arm * (1 - this.dig); a.visible = !(i && this.tears) && out !== i; a.scale.set(1, lerp(1, reach, this.dig), 1); a.rotation.set((up > 0 ? -up * 1.9 : up * 1.2) - this.dig * (0.5 + 0.06 * Math.sin(t * 31 + i * 2)), 0, s * (0.55 * (1 - this.dig * 0.85) + Math.max(0, up) * 0.75 + (flat ? 0.75 : 0) + Math.sin(t * 2 + i) * 0.06 + (dying ? Math.sin(t * 21 + i * 2) * 0.2 : 0))); }
    if (this.state !== 'sweep') this.boughK = damp(this.boughK, 0, 11, dt); const g = this.bough, len = Math.max(0.3, (this.R / this.gk - 1.2) * this.boughK); g.visible = this.boughK > 0.12; if (g.visible) { g.rotation.y = this.boughA - this.ang; g.position.y = 1.35; const q = 0.7 + 0.3 * this.boughK; this.limb.scale.set(q, q, len / BOUGH); this.fist.position.z = len; this.fist.scale.setScalar(q); }
    // 树顶的小鸟：头一回挨斩就飞走了
    if (this.birdT >= 0) { this.birdT += dt; const b = this.birdT; this.bird.visible = b < 2; this.bird.position.set(-0.1 - b * 3.5, 4.25 + b * 6 + Math.sin(b * 26) * 0.18, -0.5 - b * 4); this.bird.rotation.set(0, 2.6, Math.sin(b * 40) * 0.3); } else { this.bird.position.set(-0.1, 4.12 * this.crownK + 0.1, -0.5); this.bird.visible = this.crownK > 0.3; this.bird.rotation.y = Math.sin(t * 0.9) > 0.3 ? 0.5 : -0.2; }
    this.trail.update(dt);
    const B = this.spikeB, F = this.fruitB, K = this.gk; B.begin(); for (const s of this.spikes) { const u = s.t, k = u <= 0 ? 0 : u < 0.12 ? ease.outBack(u / 0.12) : u > 0.5 ? 1 - ease.inQuad((u - 0.5) / 0.25) : 1; if (k > 0.02) B.push(M.compose(P.set(s.x, (k - 1) * 1.2 * K, s.z), Q.setFromAxisAngle(UP, s.a), S.set(K * s.k, 1.15 * k * K * s.k, K * s.k)), null, u < 0.1 ? 0.6 : 0); } B.end();
    F.begin(); for (const s of this.fruits) { const k = Math.min(1, s.t / s.T), u = Math.max(0, s.t - s.T) / 0.45, q = K * 1.15 * Math.min(1, 0.4 + k * 2) * (u > 0.6 ? Math.max(0.01, 1 - (u - 0.6) / 0.4) : 1); F.push(M.compose(P.set(lerp(s.x0, s.x, k), s.y0 * (1 - k) + 20 * K * k * (1 - k) + 0.9 * K + Math.abs(Math.sin(u * Math.PI * 1.5)) * 1.2 * K * (1 - u), lerp(s.z0, s.z, k)), Q.setFromEuler(E.set(u ? 0.5 : k * 7, s.a, u * 0.6)), S.set(q, q, q)), null, 0); } F.end();
  }
  dispose() { super.dispose(); if (this.gone) return; this.gone = true; this.grain.material.dispose(); this.spikeB.dispose(); this.fruitB.dispose(); this.trail.dispose(); }
}
