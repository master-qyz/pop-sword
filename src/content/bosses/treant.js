// 千年古树：四截年轮树干叠成的"达摩塔"。每掉 1/4 血就被横着斩飞一截，越矮越疯。
// 招式：根刺连线 / 藤鞭横扫 / 落叶弹幕 / 丢种子长小怪 / 蹦跳震地。
// 破绽三种：双臂插地放根刺没扎着人，手就拔不出来；藤鞭抽在石头大树上会缠住；抖叶子之前挨一发大的，树冠整个歪掉。
import * as THREE from 'three';
import { Boss } from './base.js';
import { merge, box, sph, dome, cone, cyl, tor, ico, rbox, lathe } from '../../render/geo.js';
import { toonMat, toonMesh } from '../../render/toon.js';
import { SliceBatch } from '../../render/batch.js';
import { ArcTrail } from '../../render/fx.js';
import { TAU, angDiff, angOf, clamp, damp, dampAng, ease, lerp, rand } from '../../core/util.js';

const ROOT_H = 0.75, LOG_H = 1.2, LOG_R = 2.05, HEAD_H = 2.3;
const CREAM = 0xffe3a8, RING = 0xe39a55, INK = 0x2a1430, MOSS = 0x7fd86a, BEARD = [0xcdf7c0, 0x8fdba0];
// 树冠随阶段变色：盛夏 → 初秋 → 深秋 → 气红了
const SEASON = [
  { c: 0x6fdc3c, leaf: [0x6fdc3c, 0xc4ff6a, 0x2fae4e], arch: 'treantleaf0' },
  { c: 0xd9e23a, leaf: [0xd9e23a, 0xfff08a, 0x8fc832], arch: 'treantleaf0' },
  { c: 0xff9d2e, leaf: [0xff9d2e, 0xffd95a, 0xe8662a], arch: 'treantleaf1' },
  { c: 0xff5044, leaf: [0xff5044, 0xff9a5a, 0xd42a4a], arch: 'treantleaf1' },
];
const QUOTE = ['我的年轮！', '谁抽我的腰！', '光杆也要打！'];
// 每阶段：招式间隔、步速、招式循环
const PHASE = [
  { gap: 1.25, spd: 1.9, seq: ['root', 'seed', 'sweep', 'leaf', 'hop'] },
  { gap: 1.0, spd: 2.6, seq: ['sweep', 'root', 'seed', 'hop', 'leaf'] },
  { gap: 0.8, spd: 3.4, seq: ['hop', 'sweep', 'root', 'leaf', 'seed'] },
  { gap: 0.55, spd: 4.4, seq: ['root', 'hop', 'sweep', 'seed', 'hop', 'leaf'] },
];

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

/** 头：最顶上那截粗木桩 + 鹿角枝 */
const buildHead = () => merge([
  { g: lathe([[1.95, 0.02], [2.16, 0.2], [2.2, 0.9], [2.02, 1.7], [1.62, HEAD_H]], 20), c: 0x8f4c2a, ct: 0xcf8748 },
  ...rings(HEAD_H, 1.62),
  ...around(7, (a) => ({ g: cyl(0.1, 0.17, 1.2, 5), c: 0x6f3823, p: [Math.sin(a + 1.1) * 2.12, 0.75, Math.cos(a + 1.1) * 2.12] })).filter((q) => q.p[2] < 1.2),
  // 鹿角枝
  ...[-1, 1].flatMap((s) => [
    { g: cyl(0.17, 0.3, 1.9, 7), c: 0x7a3f28, ct: 0xb06a3c, p: [s * 1.75, 2.75, -0.5], r: [-0.15, 0, -s * 0.75] },
    { g: cyl(0.1, 0.17, 1.2, 6), c: 0x8f4c2a, ct: 0xc27a42, p: [s * 2.55, 3.75, -0.5], r: [0.2, 0, s * 0.1] },
    { g: cyl(0.08, 0.13, 0.9, 6), c: 0x8f4c2a, ct: 0xc27a42, p: [s * 2.72, 3.15, -0.2], r: [0.5, 0, -s * 1.2] },
  ]),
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
/** 树冠上的野花与果子（不随季节染色） */
const buildBloom = (side) => merge([[-0.75, 4.35, 0.05, 0], [0.7, 4.3, -0.15, 1], [-1.75, 3.35, -0.2, 1], [1.8, 3.3, -0.3, 0], [0.35, 4.25, -1.25, 0], [-0.55, 3.45, -2.1, 1], [1.05, 3.2, -2.0, 0], [0.5, 3.95, 0.72, 1]].filter(([x]) => (Math.abs(x) < 0.9 ? 0 : Math.sign(x)) === side).flatMap(([x, y, z, k]) => (k
  ? [{ g: sph(0.24, 8, 6), c: 0xe8304e, ct: 0xff7a6a, p: [x, y, z] }, { g: cone(0.07, 0.2, 4), c: 0x2f8f4a, p: [x, y + 0.26, z] }]
  : [...around(5, (a) => ({ g: sph(0.15, 6, 4), c: 0xff9ad0, ct: 0xffd6ee, p: [x + Math.sin(a) * 0.19, y, z + Math.cos(a) * 0.19], s: [1, 0.55, 1] })), { g: sph(0.12, 6, 5), c: 0xffe14a, p: [x, y + 0.06, z] }])));
/** 胳膊被扯掉后肩膀上的断茬 */
const buildStub = () => merge([{ g: cyl(0.52, 0.6, 0.5, 9), c: 0x7a3f28, ct: 0xb06a3c, r: [0, 0, Math.PI / 2] }, ...[0.44, 0.3, 0.15].map((q, i) => ({ g: cyl(q, q, 0.05, 9), c: i % 2 ? RING : CREAM, p: [0.26 + i * 0.02, 0, 0], r: [0, 0, Math.PI / 2] })), ...[-0.3, 0.05, 0.32].map((z, i) => ({ g: cone(0.1, 0.42 + i * 0.1, 5), c: CREAM, p: [0.42, i * 0.12 - 0.16, z], r: [0, 0, -Math.PI / 2] }))]);
/** 手臂：肩在原点，沿 -Y 下垂 */
const buildArm = () => merge([
  { g: cyl(0.3, 0.24, 1.15, 7), c: 0xa8603a, ct: 0x7a3f28, p: [0, -0.5, 0] }, { g: sph(0.34, 9, 7), c: 0x8f4c2a, ct: 0xb06a3c },
  { g: sph(0.5, 10, 8), c: 0x8f4c2a, ct: 0xc27a42, p: [0, -1.25, 0.05], s: [1, 0.95, 0.9] },
  ...[-0.3, 0, 0.3].map((x) => ({ g: cone(0.15, 0.55, 6), c: 0x7a3f28, ct: 0xb06a3c, p: [x, -1.68, 0.18], r: [Math.PI - 0.3, 0, -x * 0.8] })),
  { g: sph(0.3, 8, 5), c: 0x4fae5a, ct: MOSS, p: [0, -0.98, -0.2], s: [1.3, 0.5, 1] },
]);
const VINE = 9.6;
/** 藤鞭：沿 +Z，全长 VINE，末端一颗刺球 */
const buildVine = () => {
  const n = 11, out = [], at = (k) => [Math.sin(k * 7) * 0.32 * (0.3 + k), 0.35 * Math.sin(k * 5), k * (VINE - 0.9)];
  for (let i = 0; i < n; i++) {
    const k = (i + 0.5) / n, p = at(k), a = at(k - 0.5 / n), b = at(k + 0.5 / n), ry = Math.atan2(b[0] - a[0], b[2] - a[2]), rx = Math.PI / 2 - Math.atan2(b[1] - a[1], b[2] - a[2]), r = lerp(0.42, 0.2, k);
    out.push({ g: cyl(r * 0.93, r, 1.02, 7), c: 0x2f8f4a, ct: 0x5fd05a, p, r: [rx, 0, -ry] });
    if (i > 1 && i % 2 === 0) for (const s of [-1, 1]) out.push({ g: sph(0.34, 6, 4), c: 0x5fd05a, ct: 0xc4ff6a, p: [p[0] + s * 0.5, p[1] + 0.05, p[2]], s: [1.25, 0.22, 0.7], r: [0, s * 0.6, 0] });
  }
  const e = [at(1)[0], 0.1, VINE - 0.7];
  out.push({ g: sph(0.62, 12, 9), c: 0xd42a6a, ct: 0xff7a9a, p: e });
  for (const [x, y, z] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, 0, 1], [0.7, 0.7, 0], [-0.7, 0.7, 0], [0.7, 0, 0.7], [-0.7, 0, 0.7], [0, 0.7, 0.7]]) out.push({ g: cone(0.15, 0.42, 5), c: 0xffd95a, ct: 0xffffff, p: [e[0] + x * 0.72, e[1] + y * 0.72, e[2] + z * 0.72], r: z ? [Math.PI / 2 * (y ? 0.5 : 1), 0, -x * 0.8] : [0, 0, -Math.atan2(x, y)] });
  return merge(out);
};
const buildSpike = () => merge([
  { g: cone(0.62, 1.3, 7), c: 0x5f2f2a, ct: 0x9a5434, p: [0, 0.55, 0] }, { g: cone(0.36, 1.5, 7), c: 0xa8603a, ct: 0xffd9a0, p: [0.12, 1.35, 0], r: [0, 0, -0.18] },
  { g: cone(0.24, 0.9, 6), c: 0x7a3f28, ct: 0xf0b06a, p: [-0.42, 0.55, 0.12], r: [0, 0, 0.5] }, { g: cone(0.24, 0.8, 6), c: 0x7a3f28, ct: 0xf0b06a, p: [0.4, 0.45, -0.25], r: [-0.4, 0, -0.6] },
  { g: sph(0.2, 6, 4), c: 0x5fd05a, ct: 0xc4ff6a, p: [-0.2, 1.1, 0.25], s: [1.3, 0.3, 0.8], r: [0.4, 0, 0.5] },
]);
const buildBird = () => merge([
  { g: sph(0.3, 9, 6), c: 0xffc82e, ct: 0xfff08a, p: [0, 0.28, 0], s: [1, 0.95, 1.1] }, { g: cone(0.09, 0.22, 5), c: 0xff7a2e, p: [0, 0.3, 0.38], r: [Math.PI / 2, 0, 0] },
  { g: sph(0.045, 5, 4), c: INK, p: [-0.12, 0.4, 0.24] }, { g: sph(0.045, 5, 4), c: INK, p: [0.12, 0.4, 0.24] },
  { g: sph(0.18, 7, 5), c: 0xffa21a, p: [-0.28, 0.3, -0.04], s: [0.4, 0.7, 1] }, { g: sph(0.18, 7, 5), c: 0xffa21a, p: [0.28, 0.3, -0.04], s: [0.4, 0.7, 1] },
  { g: tor(0.3, 0.12, 4, 8), c: 0x8a5a34, p: [0, 0.05, 0], r: [Math.PI / 2, 0, 0] },
]);
const buildLeaf = (c, ct, edge) => merge([
  { g: sph(0.5, 8, 6), c, ct, s: [0.62, 0.3, 1.15] }, { g: cone(0.24, 0.5, 5), c: ct, p: [0, 0, 0.66], r: [Math.PI / 2, 0, 0], s: [1, 1, 0.5] },
  { g: box(0.07, 0.1, 1.2), c: edge, p: [0, 0.12, 0] },
]);

/** 部件表：惰性构建并缓存 */
const PARTS = {
  log0: () => buildLog(0), log1: () => buildLog(1), roots: buildRoots, head: buildHead, face: buildFace, arm: buildArm, stub: buildStub,
  crownL: () => buildCrown(-1), crownM: () => buildCrown(0), crownR: () => buildCrown(1), bloomL: () => buildBloom(-1), bloomM: () => buildBloom(0), bloomR: () => buildBloom(1),
  eyes: buildEyes, eyesX: buildEyesX, mouth: buildMouth, brow: buildBrow, bird: buildBird, vine: buildVine, spike: buildSpike,
};
const cache = {}, geo = (k) => (cache[k] ??= PARTS[k]());

/** 庞然大物碾过：清掉脚下的小道具（地标留给主角自己砍） */
export function crushProps(G, x, z, r) {
  for (const p of [...G.world.near(x, z, r)]) if (p.alive && !p.def.landmark && Math.hypot(p.x - x, p.z - z) < r + p.r * 0.6) G.world.cutProp(p, angOf(p.x - x, p.z - z), { kind: 'sweep', quiet: true });
}

/** 从 Boss 身上"偷"来的长度：抵消生长递减，实打实长出 m 米（再乘生长倍率）。返回实际增量 */
export const stealLen = (G, m) => G.sword.gain(m);

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), S = new THREE.Vector3(), C = new THREE.Color(), SEED = new THREE.Color(0xffb84a);

export class Treant extends Boss {
  /** 预热：每调用一次构建一个部件，全部就绪后返回 true（可在 Boss 预警期间逐帧调用，避免登场卡顿） */
  static prewarm() { for (const k in PARTS) if (!cache[k]) { geo(k); return false; } return true; }

  constructor(G, x, z) {
    super(G, x, z, { kind: 'rock', food: 'sprout', id: 'treant', name: '千年古树', hp: 2600, color: 0xffc27a, cut: CREAM, from: 1, L: 7, scaled: true, gem: 1.35 });
    for (const v of [0, 1]) if (!G.arch.has('treantlog' + v)) G.arch.define('treantlog' + v, () => geo('log' + v).clone(), { max: 6, cut: CREAM });
    if (!G.arch.has('treantleaf0')) { G.arch.define('treantleaf0', () => buildLeaf(0x2fb83a, 0xc8ff4a, 0xf6ffd0), { max: 160 }); G.arch.define('treantleaf1', () => buildLeaf(0xff5a2e, 0xffd95a, 0xfff6d0), { max: 160 }); }
    const m = (k, o) => toonMesh(geo(k), { mat: this.mat, ...o }), skin = toonMat(); // 脸单用一份材质：全身闪金时表情还得看得清

    this.tower = new THREE.Group(); this.group.add(this.tower);
    this.roots = m('roots'); this.tower.add(this.roots);
    this.logs = [0, 1, 0, 1].map((v, i) => { const mesh = m('log' + v); mesh.rotation.y = i * 0.35 - 0.4; this.tower.add(mesh); return { v, mesh, off: 0, ox: (i % 2 ? 1 : -1) * 0.1 }; });
    // 头部：木桩 + 脸 + 树冠 + 双臂
    this.head = new THREE.Group(); this.tower.add(this.head);
    this.leafMat = toonMat(); this.leafMat.color.set(SEASON[0].c); this.mats.push(this.leafMat);
    this.eyeMat = toonMat({ emissive: 0xffa21a, emissiveIntensity: 0.45 });
    this.crown = new THREE.Group(); this.tufts = ['L', 'R', 'M'].map((k) => { const c = toonMesh(geo('crown' + k), { mat: this.leafMat }); c.add(m('bloom' + k, { shadow: false })); this.crown.add(c); return c; });
    this.face = new THREE.Group(); this.face.position.set(0, 1.32, 1.5); this.face.rotation.x = -0.5;
    this.eyes = toonMesh(geo('eyes'), { mat: this.eyeMat, outline: false, shadow: false });
    this.eyesX = toonMesh(geo('eyesX'), { mat: this.eyeMat, outline: false, shadow: false });
    this.mouth = m('mouth', { mat: skin, outline: false, shadow: false }); this.mouth.position.set(0, -0.56, 0.62);
    this.brows = [-1, 1].map((s) => { const b = m('brow', { mat: skin, shadow: false }); b.position.set(s * 0.66, 0.86, 0.62); b.scale.x = s; this.face.add(b); return b; });
    this.face.add(m('face', { mat: skin }), this.eyes, this.eyesX, this.mouth);
    this.arms = [-1, 1].map((s) => { const a = m('arm'); a.position.set(s * 2.1, 1.15, 0.45); this.head.add(a); return a; });
    this.stubs = [-1, 1].map((s) => { const a = m('stub'); a.position.set(s * 2.1, 1.2, 0.35); a.scale.x = s; a.visible = false; this.head.add(a); return a; });
    this.bird = m('bird'); this.bird.position.set(-0.1, 4.25, -0.5);
    this.wood = m('head'); this.head.add(this.wood, this.crown, this.face, this.bird);
    this.vine = m('vine'); this.vine.visible = false; this.group.add(this.vine);

    // 根刺：单批次实例
    this.batch = new SliceBatch(G.view.scene, geo('spike'), { max: 104, cut: CREAM });
    this.spikes = [];
    this.trail = new ArcTrail(G.view.scene, { life: 0.24, max: 70 });
    this.trail.mat.uniforms.uC.value.set(0xe9ff9e); this.trail.mat.uniforms.uC2.value.set(0x38c04a);

    // 能扯的四处：右边树冠连胳膊、左边树冠连胳膊、头顶那丛、最后啃脑门
    this.sites = [[2.3, 3.3, 0.5], [-2.3, 3.3, 0.5], [0, 4.7, 0.6], [1.25, 2.1, 1.35]].map((q, i) => { const at = new THREE.Object3D(); at.position.set(...q); this.head.add(at); return { at, color: CREAM, deep: RING, chunk: 0x8f4c2a, ...(i === 3 && { mesh: this.wood, c: [1.35, 1.95, 1.5], r: 1.05 }) }; });
    this.size = 3.3; this.body0 = 2.9; this.snag = null; this.bald = 0; this.core = this.part({ r: 2.35, h: 4.5, alive: false });
    this.sq = 1; this.sqV = 0; this.lean = 0; this.leanTo = 0; this.arm = 0; this.armTo = 0; this.mo = 0; this.moTo = 0; this.vineK = 0; this.vineA = 0; this.step = 0; this.shake = 0; this.crownK = 0; this.crownV = 0;
    this.fall = null; this.ai = 0; this.hitDir = 0; this.minions = []; this.seeds = []; this.crushT = 0; this.birdT = -1; this.spin = 0;
    this.y = -this.height; this.rise = 0;
    this.set('intro');
  }
  /** 0..3：已被斩飞几截 */
  get phase() { return 4 - this.logs.length; }
  get height() { return (ROOT_H + this.logs.length * LOG_H + 5) * this.gk; }
  topAt(v) { return this.head.localToWorld(v.set(0, this.tears > 2 ? 3 : 5, 0.2)); }

  /** 单次爆发最多打穿到下一截以下一点，保证每一截都要亲手斩掉 */
  onDamage(hit) {
    this.hitDir = hit.dir ?? 0;
    if (this.logs.length > 1) this.hp = Math.max(this.hp, this.maxHp * ((this.logs.length - 1) / 4 - 0.04));
    if (Math.random() < 0.35) this.G.fx.leaves(this.x, this.height * 0.75, this.z, 3, SEASON[this.phase].leaf);
    this.crownV += 1.4;
  }

  think(dt) {
    const G = this.G, h = G.hero, p = this.phase, cfg = PHASE[p], st = this.st, K = this.gk, fast = this.hasteK;
    this.tickSpikes(dt);
    if (this.state !== 'intro' && this.state !== 'chop' && this.logs.length > 1 && this.y < 0.05 && this.frac <= (this.logs.length - 1) / 4) this.chop();
    switch (this.state) {
      case 'intro': this.intro(dt); break;
      case 'walk': {
        // 尽量站到主角北侧：脸朝镜头，也不挡视线
        const gx = h.x - this.x + Math.sin(this.toHero() + Math.PI) * 5 * K, gz = h.z - this.z - 3 * K + Math.cos(this.toHero() + Math.PI) * 3 * K, d = Math.hypot(gx, gz);
        this.turn(this.toHero(), 3.2 + p, dt);
        if (d > 1) { const v = cfg.spd * K * fast * Math.min(1, d / 3); this.move(gx / d * v * dt, gz / d * v * dt); this.waddle(v, dt); }
        this.leanTo = 0.05; this.armTo = 0; this.moTo = 0;
        if (st > cfg.gap / fast) this.next();
        break;
      }
      case 'root': { // 双臂插地，根刺沿地面窜出。手一直埋着，等根刺扎完才拔
        const w = this.W(0.5); this.turn(this.toHero(), st < w * 0.8 ? 5 : 0, dt);
        this.armTo = st < w ? 1 : -0.5; this.leanTo = st < w ? -0.12 : 0.24; this.moTo = 0.6;
        if (st >= w && !this.done) { this.done = true; this.stake(); this.sqV -= 5; G.view.shake(0.3); G.audio.play('slam', { x: this.x }); G.fx.dust(this.x, 0.2, this.z, 12, 3 * K); this.close = this.distHero() < 17 * K; this.lastT = w + this.castRoots(0); this.wave = this.hard && p > 0 ? 1 : 0; }
        if (this.done && this.wave && st > w + 0.62) { this.wave = 0; this.sqV -= 4; G.view.shake(0.2); G.audio.play('slam', { x: this.x }); this.lastT = st + this.castRoots(0.5); } // 后面几站：第二波专补第一波的空档
        if (this.done && st > this.lastT + 0.1) { if (this.missed && this.close && this.expose(2.4 - this.hard * 0.15)) this.set('stuck'); else this.rest(); }
        break;
      }
      case 'stuck': // 手拔不出来，整棵树往后挣
        this.armTo = -0.55; this.leanTo = 0.3 - 0.16 * Math.abs(Math.sin(st * 5.5)); this.moTo = 1; this.shake = 0.6; if (Math.random() < dt * 14) G.fx.dust(this.x + Math.sin(this.ang) * 2.6 * K, 0.2, this.z + Math.cos(this.ang) * 2.6 * K, 3, 1);
        if (this.openT <= 0) { this.sqV += 7; G.fx.dust(this.x, 0.2, this.z, 14, 3 * K); G.audio.play('emerge', { x: this.x }); this.rest(); }
        break;
      case 'snagged': // 藤鞭缠在石头上，越拽越紧
        this.turn(this.vineA, 8, dt); this.leanTo = -0.1 - 0.14 * Math.abs(Math.sin(st * 6)); this.armTo = 0.7; this.moTo = 0.9; if (this.snag?.alive && Math.random() < dt * 12) { this.snag.flash = 0.8; G.fx.dust(this.snag.x, 0.4, this.snag.z, 3, 0.8); }
        if (this.openT <= 0 || !this.snag?.alive) { this.openT = 0; this.unsnag(); this.rest(); }
        break;
      case 'bald': // 树冠被砸歪，叶子掉得满地都是
        this.bald = 1; this.leanTo = Math.sin(st * 8) * 0.1; this.armTo = 0.9; this.moTo = 1; if (Math.random() < dt * 24) G.fx.leaves(this.x, this.height * 0.75, this.z, 2, SEASON[p].leaf);
        if (this.openT <= 0) { this.bald = 0; this.crownV += 10; this.rest(); }
        break;
      case 'ouch': // 疼得往后一仰
        this.leanTo = -0.2; this.armTo = 1; this.moTo = 1; this.shake = 1; if (st > 0.8) this.cast(p ? 'hop' : 'sweep');
        break;
      case 'sweep': this.sweep(dt); break;
      case 'leaf': { // 先憋一口气（这时候最怕挨砸），再抖树冠：旋转叶刃
        const n = 3 + p, w = this.W(1), dur = w + 1.6 + p * 0.25; this.turn(this.toHero(), 2, dt); this.moTo = 0.9; this.armTo = 0.55; this.leanTo = 0; this.channel = st < w;
        this.shake = clamp(st / w, 0.2, 1); this.spin += dt * (3 + p); if (st < w) { this.crownV += dt * 14; if (Math.random() < dt * 16) G.fx.leaves(this.x, this.height * 0.8, this.z, 2, SEASON[p].leaf); }
        if (st > w && (this.shotT -= dt) <= 0 && st < dur) {
          this.shotT = 0.2 / fast; this.crownV += 2.5; if (this.hard > 1 && st > (w + dur) / 2 && !this.again) { this.again = true; this.aim += (st - w) * 2.3 * this.side; this.side *= -1; } // 第四站起，转到一半掉头
          const a0 = this.aim + (st - w) * 1.15 * this.side;
          for (let i = 0; i < n; i++) this.leaf(a0 + i / n * TAU, 5.8 + p * 0.5);
          G.audio.play('spit', { x: this.x });
        }
        if (st > dur && !this.done) { this.done = true; this.crownV += 8; if (p > 0) { const n = 12 + p * 3; for (let i = 0; i < n; i++) this.leaf(this.aim + i / n * TAU, 8); G.fx.ring(this.x, this.z, 6 * K, { color: SEASON[p].leaf[1] }); } }
        if (st > dur + 0.4) this.rest();
        break;
      }
      case 'seed': // 往人脚边丢种子：先砸一下，再从坑里长出小怪来。站得再远也丢得到
        this.armTo = 1; this.moTo = 1; this.shake = 1; this.turn(this.toHero(), 4, dt);
        if (st > 0.45 && !this.done) {
          this.done = true; this.crownV += 8; G.audio.play('summon', { x: this.x }); G.fx.leaves(this.x, this.height * 0.8, this.z, 26, SEASON[p].leaf);
          const n = 3 + (p > 1) + this.hard, a0 = rand(TAU), R0 = 5.2 * K;
          for (let i = 0; i < n; i++) { const a = a0 + i / (n - 1) * TAU, o = { x: h.x + (i ? Math.sin(a) * R0 : 0), z: h.z + (i ? Math.cos(a) * R0 : 0) }; G.world.clampIn(o, 1.5); this.seeds.push({ ...o, x0: this.x, z0: this.z, y0: this.height * 0.7, t: -i * 0.12, T: this.W(1.15), r: 2.1 * K, k: i % 2 ? 'sporeling' : 'sprout' }); }
        }
        if (st > 1.2) this.rest();
        break;
      case 'hop': // 蓄力下蹲 → 跳砸
        this.turn(this.toHero(), 6, dt); this.armTo = 0.2; this.leanTo = 0; this.moTo = 0.4;
        this.sq += (0.66 - this.sq) * Math.min(1, dt * 12); this.sqV = 0;
        if (st > this.W(0.42)) {
          const d = Math.min(this.distHero(), 60), a = this.toHero(); this.from = { x: this.x, z: this.z }; this.to = { x: this.x + Math.sin(a) * d, z: this.z + Math.cos(a) * d }; G.world.clampIn(this.to, 3.5);
          this.air = this.W(0.95 - p * 0.04) + d * 0.008; this.slam = 4.1 * K; this.warn('circle', this.to.x, this.to.z, { r: this.slam, life: this.air }); this.sqV = 7; this.set('air'); G.audio.play('bossjump'); G.fx.dust(this.x, 0.2, this.z, 14, 2.4 * K);
        }
        break;
      case 'air': {
        const k = clamp(st / this.air, 0, 1); this.armTo = 1; this.moTo = 1;
        this.x = lerp(this.from.x, this.to.x, k); this.z = lerp(this.from.z, this.to.z, k); this.y = Math.sin(k * Math.PI) * (3.5 + this.air * 2) * K;
        if (k >= 1) {
          this.y = 0; this.land(this.slam, 1);
          if (p >= 2 || this.hard) this.ringRoots(p === 3 ? 10 : 8, 6.6 * K);
          if (p === 3 && !this.again) { this.again = true; this.set('hop'); } else { this.again = false; this.rest(); }
        }
        break;
      }
      case 'chop': this.falling(dt); break;
    }
    // 身体碰撞
    this.core.x = this.x; this.core.z = this.z; this.core.r = 2.35 * K; this.core.h = (1.5 + this.logs.length * 0.7) * K; this.core.alive = this.state !== 'intro' && this.y < 2.6 * K; this.tickSeeds(dt);
    if (this.state !== 'intro' && this.y < 0.6) {
      this.shove(1.9 * K, dt);
      if ((this.crushT -= dt) <= 0) { this.crushT = 0.15; crushProps(G, this.x, this.z, 2.2 * K); }
    }
  }
  /** 藤鞭长度跟着主角的剑长，站在剑尖处也得躲 */
  get vineR() { return clamp(this.G.sword.reach * 0.8, VINE * this.gk, 30); }
  /** 出招；藤鞭够不着时改用跳砸逼近 */
  next() {
    const seq = PHASE[this.phase].seq; let s = seq[this.ai++ % seq.length]; const d = this.distHero(); if ((s === 'sweep' && d > this.vineR + 2.5) || (s === 'root' && d > 24 * this.gk && !this.hopped)) s = 'hop'; this.hopped = s === 'hop'; this.cast(s); // 站得老远磨它的，直接跳到脸上
  }
  cast(s) { this.done = false; this.n = 0; this.shotT = 0; this.again = false; this.aim = this.toHero(); this.side = Math.random() < 0.5 ? 1 : -1; this.set(s); if (s === 'leaf') this.G.audio.play('charge', { x: this.x }); }
  rest() { this.channel = false; this.set('walk'); this.moTo = 0; }
  move(dx, dz) {
    this.x += dx; this.z += dz; const G = this.G;
    for (const p of G.world.near(this.x, this.z, 3 * this.gk)) if (p.def.landmark) { const ex = this.x - p.x, ez = this.z - p.z, d = Math.hypot(ex, ez) || 1, rr = p.r + 2.2 * this.gk; if (d < rr) { this.x = p.x + ex / d * rr; this.z = p.z + ez / d * rr; } }
    G.world.clampIn(this, 3.4);
  }
  /** 左右摇摆着迈步 */
  waddle(v, dt) {
    const was = Math.floor(this.step / Math.PI); this.step += dt * (2.6 + v * 0.9);
    if (Math.floor(this.step / Math.PI) !== was) { this.sqV -= 1.3; const s = was % 2 ? 1 : -1, a = this.ang + s * Math.PI / 2; this.G.fx.dust(this.x + Math.sin(a) * 2.2 * this.gk, 0.15, this.z + Math.cos(a) * 2.2 * this.gk, 4, 0.8); this.G.view.shake(0.07); this.G.audio.play('thud', { vol: 0.35, x: this.x }); }
  }
  land(r, dmg) {
    const G = this.G; this.sq = 0.62; this.sqV = 0; this.crownV += 6;
    G.view.shake(0.5); G.audio.play('slam', { x: this.x }); G.fx.ring(this.x, this.z, r * 1.35, { color: 0xffe3a8, life: 0.5 }); G.fx.dust(this.x, 0.2, this.z, 24, r * 0.6);
    G.fx.leaves(this.x, this.height * 0.7, this.z, 14, SEASON[this.phase].leaf);
    crushProps(G, this.x, this.z, 3 * this.gk);
    if (dmg) this.strikeHero(this.x, this.z, r, dmg);
  }

  // ———————————— 招式 ————————————
  /** 藤鞭横扫：0/1/3 阶段左右开弓，2 阶段原地转一圈 */
  sweep(dt) {
    const G = this.G, p = this.phase, h = G.hero, full = p === 2, times = [1, 2, 1, 3][p], half = full ? Math.PI : [1.15, 1.15, 0, 1.35][p];
    const wind = this.W([0.95, 0.85, 0.95, 0.7][p]), dur = full ? 0.6 : 0.34; if (this.n === 0 && !this.wound) this.R = this.vineR; const R = this.R;
    if (this.n === 0 && !this.wound) { this.wound = true; this.stake(); this.aim = this.toHero(); this.n = 1; this.warnSweep(half, wind, R); }
    const t = this.st;
    if (t < wind) { // 蓄力：藤条抽出来往后拉
      this.turn(this.aim, 9, dt); this.vineK = damp(this.vineK, 0.45 + 0.35 * t / wind, 10, dt); this.leanTo = -0.12; this.armTo = 0.8; this.moTo = 0.5;
      this.vineA = this.aim - this.side * (half + (full ? 0 : 0.35) * t / wind); this.prevA = this.vineA; this.swung = false;
    } else if (t < wind + dur) {
      if (!this.swung) { this.swung = true; G.audio.play('swing', { len: 14, pitch: 0.6 }); G.view.shake(0.25); this.leanTo = 0.18; this.hurtOnce = false; }
      const k = ease.outQuad((t - wind) / dur), a = this.aim + this.side * lerp(-half, half, k); this.vineK = damp(this.vineK, 1, 40, dt);
      if (full) this.ang = a;
      const lo = Math.min(a, this.prevA), hi = Math.max(a, this.prevA), d = this.distHero(), mid = (lo + hi) / 2;
      if (!this.hurtOnce && d < R + h.r * h.scale && Math.abs(angDiff(mid, this.toHero())) < (hi - lo) / 2 + 0.5 / Math.max(d, 1)) this.hurtOnce = h.hurt(1, this.x, this.z);
      if (this.lash(lo, hi, R)) return;
      const n = Math.max(1, Math.ceil((hi - lo) / 0.09));
      for (let i = 1; i <= n; i++) { const q = lerp(this.prevA, a, i / n); this.trail.add(this.x + Math.sin(q) * 3 * this.gk, 1.1, this.z + Math.cos(q) * 3 * this.gk, this.x + Math.sin(q) * R, 1, this.z + Math.cos(q) * R); }
      if (Math.random() < dt * 50) G.fx.dust(this.x + Math.sin(a) * R * 0.95, 0.2, this.z + Math.cos(a) * R * 0.95, 2, 0.5);
      this.prevA = this.vineA = a;
    } else {
      this.vineK = damp(this.vineK, 0, 9, dt); this.leanTo = 0; this.armTo = 0;
      if (this.n < times) { this.n++; this.side *= -1; this.aim = this.toHero(); this.st = 0; this.warnSweep(half, wind, R); }
      else if (t > wind + dur + 0.45) { this.wound = false; this.rest(); }
    }
  }
  /** 藤鞭扫过景物：细的抽断，碰上石头、大蘑菇就缠住。人躲在石头后面正好 */
  lash(lo, hi, R) {
    const G = this.G; let cut = 0;
    for (const p of G.world.near(this.x, this.z, R)) {
      const dx = p.x - this.x, dz = p.z - this.z, d = Math.hypot(dx, dz); if (!p.def.big || d > R || d < 3.4 * this.gk || Math.abs(angDiff((lo + hi) / 2, angOf(dx, dz))) > (hi - lo) / 2 + 0.02) continue;
      if (p.def.tier >= 2 && p.def.solid && this.openCd <= 0) { this.snag = p; this.vineA = angOf(dx, dz); this.R = d; this.wound = false; this.expose(2.4 - this.hard * 0.15); this.set('snagged'); G.audio.play('clang', { x: p.x }); G.fx.spark(p.x, 1.2, p.z, this.vineA, 0xffe27a, 14); return true; }
      if (p.def.tier < 2 && cut++ < 3) G.world.cutProp(p, angOf(dx, dz) + this.side * Math.PI / 2, { kind: 'blast', quiet: true });
    }
    return false;
  }
  unsnag() { if (this.snag?.alive) this.G.world.cutProp(this.snag, this.vineA + Math.PI, { kind: 'blast' }); this.snag = null; this.vineK = 0.6; }
  warnSweep(half, life, r) { if (half > 3) this.warn('circle', this.x, this.z, { r, life }); else this.warn('sector', this.x, this.z, { r, ang: this.aim, half, life }); }

  /** 根刺连线：1 / 3 / 3 / 5 条，从脚下一路捅到主角身后。shift 错开半条，专打空档。返回扎完要多久 */
  castRoots(shift) {
    const p = this.phase, K = this.gk, gap = 2.15 * K, a0 = this.toHero(), n = Math.round(clamp((this.distHero() + 5 * K) / gap, 5, p === 3 ? 12 : 14)), fan = [0.42, 0.42, 0.36, 0.42][p], k = [0, 1, 1, 2][p], life = this.W(0.78 - p * 0.03);
    for (let j = -k; j <= k - (shift ? 1 : 0); j++) for (let i = 0; i < n; i++) {
      const a = a0 + (j + shift) * fan + Math.sin(i * 1.3 + j) * 0.05, d = (3.6 + i * 2.15) * K; this.spike(this.x + Math.sin(a) * d, this.z + Math.cos(a) * d, 1.3 * K, i * 0.085, life);
    }
    return n * 0.085 + life;
  }
  /** 落地后外圈一环根刺 */
  ringRoots(n, r) { const a0 = rand(TAU); for (let i = 0; i < n; i++) { const a = a0 + i / n * TAU; this.spike(this.x + Math.sin(a) * r, this.z + Math.cos(a) * r, 1.45 * this.gk, 0.05, this.W(0.75)); } }
  spike(x, z, r, wait, life) { if (this.spikes.length < 100 && !this.G.world.outside(x, z, 0.5)) this.spikes.push({ x, z, r, wait, life, t: 0, warned: false, hit: false, a: rand(TAU) }); }
  tickSpikes(dt) {
    const G = this.G, L = this.spikes;
    for (let i = L.length - 1; i >= 0; i--) {
      const s = L[i]; if (!s) continue; s.t += dt;
      if (s.t < s.wait) continue;
      if (!s.warned) { s.warned = true; this.warn('circle', s.x, s.z, { r: s.r, life: s.life }); }
      const u = s.t - s.wait - s.life;
      if (u >= 0 && !s.up) { s.up = true; G.fx.burst(s.x, 0.3, s.z, { n: 7, colors: [0xb8754a, 0x7a4a3a, 0xffe3a8], r: 0.8, speed: [2, 6], up: [4, 10], size: [0.14, 0.32], shape: 2, g: 20 }); G.fx.dust(s.x, 0.2, s.z, 3, 0.7); G.view.shake(0.05); G.audio.play('emerge', { vol: 0.4, x: s.x }); }
      if (u >= 0 && u < 0.14) this.strikeHero(s.x, s.z, s.r * 0.85, 1);
      if (u > 0.85) L.splice(i, 1);
    }
  }
  /** 种子：抛物线飞过去，落点先有红圈，砸完长出一只小怪 */
  tickSeeds(dt) {
    const G = this.G, L = this.seeds;
    for (let i = L.length - 1; i >= 0; i--) {
      const s = L[i]; if ((s.t += dt) < 0) continue; if (!s.on) { s.on = true; this.warn('circle', s.x, s.z, { r: s.r, life: s.T }); } if (s.t < s.T) continue;
      L.splice(i, 1); this.strikeHero(s.x, s.z, s.r); G.view.shake(0.12); G.audio.play('thud', { x: s.x }); G.fx.ring(s.x, s.z, s.r * 1.2, { color: 0xc4ff6a, life: 0.35 }); G.fx.burst(s.x, 0.3, s.z, { n: 9, colors: [0xb8754a, 0x6fdc3c], r: 0.8, speed: [2, 6], up: [4, 9], size: [0.16, 0.34], shape: 2, g: 20 });
      this.minions = this.minions.filter((e) => e.alive); if (this.minions.length < 7) this.minions.push(G.enemies.spawn(s.k, s.x, s.z, { minion: true }));
    }
  }
  leaf(a, speed) { const r = 2.6 * this.gk, q = Math.sqrt(this.gk); speed *= q; this.G.shots.fire({ x: this.x + Math.sin(a) * r, z: this.z + Math.cos(a) * r, y: 1.05, ang: a, speed, r: 0.42 * q, scale: 1.15 * q, spin: 9, arch: SEASON[this.phase].arch, color: SEASON[this.phase].leaf[1], life: 7 }); }

  // ———————————— 斩落一截 ————————————
  chop() {
    const G = this.G, i = this.logs.length === 3 ? 1 : 0, L = this.logs.splice(i, 1)[0], p = this.phase;
    this.clearWarns(); this.spikes = this.spikes.filter((s) => s.up); this.vineK = 0; this.wound = false; this.openT = 0; this.channel = false; this.bald = 0; if (this.snag) this.unsnag(); G.shots.clear();
    this.group.updateMatrixWorld(true); L.mesh.updateMatrixWorld(true);
    const K = this.gk, cy = (ROOT_H + (i + 0.5) * LOG_H) * K, dir = this.hitDir;
    // 整截横着飞出去，滚到哪砸到哪
    const d = G.debris.toss(G.arch.get('treantlog' + L.v), L.mesh.matrixWorld, { dir, vh: 19, vy: 8, big: true, life: 2.3, onLand: (q) => G.combat.blast(q.pos.x, q.pos.z, 3.6, G.stats.dmg * 6, { knock: 2, skip: this.core }) });
    d.rad = LOG_R * 0.8 * K; d.size = 3.4 * K; d.av = 6.5; d.flash = 1;
    this.tower.remove(L.mesh);
    for (const q of this.logs.slice(i)) q.off = LOG_H; this.headOff = LOG_H;
    this.fall = { v: 0, hang: 0.36 }; this.set('chop');
    // 刀光：一圈白线横切树身
    G.time.slow(0.16, 0.5); G.view.shake(0.8); G.view.zoomPunch(0.12); G.audio.play('bosssplit'); G.audio.play('cutwood', { big: 4, x: this.x });
    G.fx.ring(this.x, this.z, 7.5 * K, { color: 0xffffff, life: 0.4, width: 0.3, y: cy }); G.fx.ring(this.x, this.z, 5 * K, { color: 0xffe14a, life: 0.5, width: 0.5, y: cy });
    G.fx.spark(this.x, cy, this.z, dir, 0xffffff, 16); G.fx.spark(this.x, cy, this.z, dir + Math.PI, 0xffe14a, 10);
    G.fx.burst(this.x, cy, this.z, { n: 26, colors: [0xffe3a8, 0xc27a42, 0x8f4c2a], r: 1.8, speed: [4, 13], up: [2, 9], size: [0.16, 0.42], shape: 2, g: 20 });
    G.fx.leaves(this.x, this.height * 0.8, this.z, 40, SEASON[p - 1].leaf);
    const g = stealLen(G, 1); G.sword.addUlt(0.12);
    G.fx.text(this.x + Math.sin(dir) * 3.5 * K, 1.4, this.z + 3.2 * K, '斩落一截！', { size: 34, color: '#ffe14a', life: 1.1, pop: 1.9 });
    G.fx.text(G.hero.x, 3, G.hero.z, `剑长 +${g.toFixed(1)} 米`, { size: 24, color: '#9ff0ff', life: 1.2 });
    G.fx.text(this.x, this.height + 0.4, this.z, QUOTE[p - 1], { size: 24, color: '#ffd1d9', life: 1.5, vy: 1.2 });
    G.pickups.drop(this.x + Math.sin(dir) * 3, this.z + Math.cos(dir) * 3, { coin: 14 }); if (p === 2) G.pickups.drop(G.hero.x + 2, G.hero.z, { heart: 1 });
    this.warn('circle', this.x, this.z, { r: 5 * K, life: 0.58 });
    if (this.birdT < 0) this.birdT = 0;
  }
  /** 上半身先悬空愣一下，再整个砸下来 */
  falling(dt) {
    const f = this.fall, G = this.G; this.armTo = 1; this.moTo = 1; this.leanTo = 0;
    if (!f) { if (this.st > 1.25) { this.ai = 0; this.cast(this.phase === 1 ? 'sweep' : 'hop'); } else this.moTo = this.st > 0.7 ? 1 : 0.2; return; }
    if ((f.hang -= dt) > 0) return;
    f.v += 58 * dt; let left = 0;
    for (const L of this.logs) if (L.off > 0) { L.off = Math.max(0, L.off - f.v * dt); left = Math.max(left, L.off); }
    this.headOff = Math.max(0, this.headOff - f.v * dt); left = Math.max(left, this.headOff);
    if (left <= 0) { this.fall = null; this.st = 0; this.land(5 * this.gk, 1); G.fx.ring(this.x, this.z, 9 * this.gk, { color: SEASON[this.phase].c, life: 0.6 }); }
  }

  // ———————————— 入场：一截一截拔地而起 ————————————
  intro(dt) {
    const G = this.G, st = this.st, H = this.height, n = 5, k = clamp((st - 0.5) / 0.24, 0, n), i = Math.floor(k);
    if (st < 0.5) { if (Math.random() < dt * 40) G.fx.dust(this.x, 0.1, this.z, 2, 2.4); G.view.shake(dt * 1.6); }
    if (this.rise === 0) { this.rise = 1; crushProps(G, this.x, this.z, 4.2 * this.gk); G.audio.play('burrow', { x: this.x }); G.fx.ring(this.x, this.z, 5, { color: 0x9bec5a, life: 0.6 }); }
    if (i >= this.rise && this.rise < n + 1 && st > 0.5) {
      this.rise = i + 1; this.sqV += 2.2; G.view.shake(0.26); G.audio.play('thud', { x: this.x }); G.fx.dust(this.x, 0.2, this.z, 12, 3);
      G.fx.burst(this.x, 0.3, this.z, { n: 10, colors: [0xb8754a, 0x7a4a3a], r: 2.6, speed: [2, 7], up: [4, 10], size: [0.16, 0.36], shape: 2, g: 20 });
    }
    this.y = -H * (1 - Math.min(1, (i + ease.outBack(Math.min(1, (k - i) * 1.4))) / n)); this.turn(this.toHero(), 3, dt);
    if (st > 1.95 && !this.done) { // 树冠炸开 + 怒吼
      this.done = true; this.y = 0; this.crownPop = true; this.crownV = 16; G.view.shake(0.6); G.audio.play('roar'); G.fx.leaves(this.x, H * 0.75, this.z, 50, SEASON[0].leaf); G.fx.ring(this.x, this.z, 11, { color: 0xd6ff8f, life: 0.6 });
      const h = G.hero, d = this.distHero(), a = this.toHero(); if (d < 9) { h.vx += Math.sin(a) * 13; h.vz += Math.cos(a) * 13; }
    }
    this.moTo = this.done ? 1 : 0; this.armTo = this.done ? 1 : 0.6;
    if (st > 2.7) { this.done = false; this.y = 0; this.rest(); }
  }

  /** 树冠被砸歪 */
  onChoke() { this.G.fx.leaves(this.x, this.height * 0.8, this.z, 40, SEASON[this.phase].leaf); this.G.audio.play('cutwood', { big: 4, x: this.x }); this.expose(2.3); this.set('bald'); }
  /** 依次扯掉右胳膊连树冠、左胳膊连树冠、头顶那丛 */
  onTear() {
    const n = this.tears - 1, G = this.G; if (n < 2) { this.arms[1 - n].visible = false; this.stubs[1 - n].visible = true; } if (n < 3) this.tufts[[1, 0, 2][n]].visible = false;
    if (n === 2 && this.birdT < 0) this.birdT = 0; G.fx.leaves(this.x, this.height * 0.8, this.z, 36, SEASON[this.phase].leaf); G.audio.play('cutwood', { big: 3, x: this.x });
    this.bald = 0; this.crownV += 9; if (this.snag) this.unsnag(); G.fx.text(this.x, this.height + 0.6, this.z, ['我的胳膊！', '还有一条呢！', '头发……', '脑门！'][n % 4], { size: 26, color: '#ffd1d9', life: 1.4, vy: 1.2 }); this.set('ouch');
  }

  onDefeat() {
    this.spikes.length = 0; this.seeds.length = 0; this.bald = 0; this.snag = null; this.vineK = 0; this.fall = null; this.wound = false; this.trail.clear();
    for (const L of this.logs) L.off = 0; this.headOff = 0; this.minions.length = 0; this.step = 0;
    const G = this.G; G.fx.leaves(this.x, this.height * 0.7, this.z, 40, SEASON[this.phase].leaf);
    G.fx.text(this.x, this.height + 0.6, this.z, '树倒了，都散了吧……', { size: 24, color: '#ffd1d9', life: 1.6, vy: 1 });
  }

  // ———————————— 姿态 ————————————
  pose(dt) {
    const f = Math.min(dt, 0.03), t = this.t, dying = this.dying, stun = this.state === 'chop' && (this.fall || this.st < 0.7) || this.openT > 0 || this.state === 'ouch', G = this.G;
    if (this.state !== 'hop' || dying) { this.sqV += ((1 - this.sq) * 190 - this.sqV * 13) * f; this.sq = clamp(this.sq + this.sqV * f, 0.45, 1.4); }
    if (dying) { this.ang = dampAng(this.ang, 0, 6, dt); this.y = damp(this.y, 0, 9, dt); this.leanTo = 0.03; this.armTo = 0.75 + Math.sin(t * 9) * 0.25; this.moTo = 0.7 + Math.sin(t * 13) * 0.3; this.shake = 1; if (Math.random() < dt * 16) G.fx.leaves(this.x, this.height * 0.75, this.z, 2, SEASON[this.phase].leaf); }
    this.lean = damp(this.lean, this.leanTo, 9, dt); this.arm = damp(this.arm, this.armTo, 11, dt); this.mo = damp(this.mo, this.moTo, 14, dt); this.shake = Math.max(0, this.shake - dt * 4);
    const w = 1 / Math.sqrt(this.sq); this.tower.scale.set(w, this.sq, w);
    if (dying) this.calm = damp(this.calm ?? 1, G.finisher.phase === 'hold' || G.finisher.phase === 'slash' ? 0 : 1, 9, dt); // 剑落下时站直，保证从正中间劈开
    // 逐节累加倾角，整座塔像弹簧一样晃
    const n = this.logs.length + 1, walk = this.state === 'walk' ? Math.sin(this.step) * 0.075 : 0, tremble = (stun || dying ? Math.sin(t * 47) * 0.018 : 0) + (dying ? Math.sin(t * 2.6) * 0.09 * this.calm : 0);
    let x = 0, y = ROOT_H, z = 0, rx = 0, rz = 0;
    this.roots.rotation.z = walk * 0.8; this.roots.position.y = Math.abs(walk) * 1.6;
    y += Math.abs(walk) * 1.6;
    for (let i = 0; i < n; i++) {
      const L = this.logs[i];
      rx += (this.lean + Math.sin(t * 1.7 - i * 0.6) * 0.012) / n * 1.8; rz += (-walk * 1.1 + tremble + Math.sin(t * 1.3 - i * 0.7) * 0.014) / n * 1.6;
      const o = L ? L.mesh : this.head, off = (L ? L.off : this.headOff) ?? 0;
      o.position.set(x + (L ? L.ox : 0), y + off, z); o.rotation.x = rx; o.rotation.z = rz;
      const hh = L ? LOG_H : 0; x -= Math.sin(rz) * hh; y += hh; z += Math.sin(rx) * hh;
    }
    // 树冠弹簧：长出来 / 抖动 / 换季
    const grown = this.state !== 'intro' || this.crownPop ? 1 : 0.02;
    this.crownV += ((grown - this.crownK) * 150 - this.crownV * 11) * f; this.crownK = clamp(this.crownK + this.crownV * f, 0.01, 1.5);
    this.crown.scale.set(this.crownK, this.crownK * (1 + Math.sin(t * 2.3) * 0.015), this.crownK);
    this.crown.rotation.y = this.shake * Math.sin(t * 34) * 0.07; this.tilt = damp(this.tilt ?? 0, this.bald, 9, dt); this.crown.rotation.z = -this.tilt * 0.75; this.crown.position.set(this.shake * Math.sin(t * 41) * 0.08 + this.tilt * 1.3, -this.tilt * 0.3, this.tilt * 0.4);
    this.leafMat.color.lerp(C.set(SEASON[this.phase].c), 1 - Math.exp(-5 * dt));
    // 表情
    const X = dying || stun, blink = !X && t % 3.4 < 0.12 ? 0.12 : 1; this.eyes.visible = !X; this.eyesX.visible = X; this.eyes.scale.y = blink;
    this.mouth.scale.set(0.75 + this.mo * 0.45, 0.22 + this.mo * 1.05, 1);
    const angry = X ? -0.35 : 0.16 + this.phase * 0.13; this.brows[0].rotation.z = -angry; this.brows[1].rotation.z = angry;
    for (const b of this.brows) b.position.y = 0.86 + (X ? 0.16 : 0) + this.mo * 0.06;
    this.dig = damp(this.dig ?? 0, this.state === 'stuck' || (this.state === 'root' && this.done) ? 1 : 0, 16, dt); const reach = (this.head.position.y + 1.4) / 1.6; // 插地时胳膊抻长，一直扎进土里
    for (let i = 0; i < 2; i++) { const s = i ? 1 : -1, a = this.arms[i], up = this.arm * (1 - this.dig); a.scale.set(1, lerp(1, reach, this.dig), 1); a.rotation.set((up > 0 ? -up * 1.9 : up * 1.2) - this.dig * (0.5 + 0.06 * Math.sin(t * 31 + i * 2)), 0, s * (0.55 * (1 - this.dig * 0.85) + Math.max(0, up) * 0.75 + Math.sin(t * 2 + i) * 0.06 + (dying ? Math.sin(t * 21 + i * 2) * 0.2 : 0))); }
    // 小鸟：第一次挨斩就飞走了
    if (this.birdT >= 0 && this.bird.visible) { this.birdT += dt; const b = this.birdT; this.bird.position.set(-0.1 - b * 3.5, 4.25 + b * 6 + Math.sin(b * 26) * 0.18, -0.5 - b * 4); this.bird.rotation.set(0, 2.6, Math.sin(b * 40) * 0.3); if (b > 2) this.bird.visible = false; }
    else { this.bird.position.y = 4.12 * this.crownK + 0.1; this.bird.visible = this.birdT < 0 && this.crownK > 0.3; this.bird.rotation.y = Math.sin(t * 0.9) > 0.3 ? 0.5 : -0.2; }
    // 藤鞭
    if (this.state !== 'sweep' && this.state !== 'snagged') this.vineK = damp(this.vineK, 0, 9, dt);
    const v = this.vine; v.visible = this.vineK > 0.04; if (v.visible) { v.scale.set(0.6 + this.vineK * 0.5, 0.6 + this.vineK * 0.5, this.vineK * (this.R ?? VINE) / VINE / this.gk); v.position.y = 1.05; v.rotation.y = this.vineA - this.ang; }
    this.trail.update(dt);
    // 根刺批次
    const B = this.batch; B.begin();
    for (const s of this.spikes) { const u = s.t - s.wait - s.life; if (u < 0) continue; const k = u < 0.12 ? ease.outBack(u / 0.12) : u > 0.6 ? 1 - ease.inQuad(clamp((u - 0.6) / 0.25, 0, 1)) : 1; if (k > 0.02) B.push(M.compose(P.set(s.x, (k - 1) * 1.2 * this.gk, s.z), Q.setFromAxisAngle(UP, s.a), S.set(1.1 * this.gk, 1.15 * k * this.gk, 1.1 * this.gk)), null, u < 0.1 ? 0.6 : 0); }
    B.end();
    const bit = G.arch.get('p_bit'); for (const s of this.seeds) if (s.t > 0) { const k = s.t / s.T; bit.dyn.push(M.compose(P.set(lerp(s.x0, s.x, k), s.y0 * (1 - k) + Math.sin(k * Math.PI) * 9 * this.gk, lerp(s.z0, s.z, k)), Q.setFromAxisAngle(UP, k * 9), S.setScalar(1.5 * this.gk)), null, 0, SEED); }
  }

  dispose() { super.dispose(); if (this.gone) return; this.gone = true; this.batch.dispose(); this.trail.dispose(); }
}
