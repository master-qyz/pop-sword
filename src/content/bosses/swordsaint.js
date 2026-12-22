// 无锋剑圣：与主角对称的决斗者，手里的剑也会越砍越长。
// 灵魂机制「拼刀」：他的剑扫到主角时主角也在挥砍 → 他断一截、主角长一截。
// 破绽三种：一套里拼开两刀，或者用突刺顶上去；居合躲开还贴着他，他收刀不及；起剑雨时挨一发大的。
// 站远了挥没用：他踱步时会把远处扫来的剑格开，回敬一道剑气。突刺格不住。
import * as THREE from 'three';
import { Boss } from './base.js';
import { merge, sph, cone, cyl, rbox, tor, dome, lathe, ext, cap } from '../../render/geo.js';
import { toonMesh, toonMat, outlineMat } from '../../render/toon.js';
import { SliceBatch } from '../../render/batch.js';
import { ArcTrail } from '../../render/fx.js';
import { SwordMesh } from '../../play/swordmesh.js';
import { TAU, angDiff, angOf, clamp, damp, dampAng, ease, fmtLen, rand, randSign } from '../../core/util.js';

const INDIGO = 0x2b2566, INDIGO2 = 0x5550c4, RED = 0xff3355, GOLD = 0xffc53a, STRAW = 0xe09a34, WHITE = 0xfaf6ff, SKIN = 0xf3c79c, INK = 0x24123f, STEEL = 0x3a3466;
const S = 1.45;                       // 模型整体放大
const HAND = 1.1;                     // 剑身起点离身体中心
const TOP = 2.72 * S;                 // 入场时站在剑柄上的高度
const IAI_W = 1.65;                   // 居合与斩痕的半宽
const FLOOR = [3, 5, 7];              // 各阶段被削断后的剑长下限（未放大）
const UP = new THREE.Vector3(0, 1, 0), V = new THREE.Vector3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), SC = new THREE.Vector3();

/** 几何体只拼一次，重打 Boss 时复用 */
export const CACHE = new Map();
export const once = (build) => { let g = CACHE.get(build); if (!g) CACHE.set(build, (g = build())); return g; };
/** 把"单位长、沿 +Y"的肢体网格架在 a、b 两点之间 */
const limb = (m, a, bx, by, bz, w = 1) => {
  V.set(bx - a.x, by - a.y, bz - a.z); const l = V.length() || 1;
  m.position.copy(a); m.quaternion.setFromUnitVectors(UP, V.divideScalar(l)); m.scale.set(w, l, w);
};

/** 披风：围着肩膀半圈的褶皱布片，随速度向后飘、随转身侧摆。局部空间，-Z 为背后。 */
export class Cloak {
  /** o: { r0 肩宽, r1 下摆宽, y0, len, span 半包角, kz 前后压扁, cols, rows, c0, c1, hem, from 共享闪白的材质 } */
  constructor(o) {
    this.o = { span: 1.35, kz: 0.8, cols: 15, rows: 8, ...o };
    const { cols: C, rows: R, c0, c1, hem } = this.o, n = C * R, idx = [], col = new Float32Array(n * 3), smo = new Float32Array(n * 3);
    const a = new THREE.Color(c0), b = new THREE.Color(c1), h = new THREE.Color(hem ?? c1), k = new THREE.Color();
    for (let j = 0; j < R; j++) for (let i = 0; i < C; i++) {
      const q = j * C + i, f = (i / (C - 1) * 2 - 1) * this.o.span;
      k.copy(a).lerp(b, j / (R - 1)); if (j === R - 1) k.copy(h); if (i % 2) k.multiplyScalar(0.86);
      k.toArray(col, q * 3);
      if (i === 0 || i === C - 1) { smo[q * 3] = Math.cos(f) * Math.sign(f); smo[q * 3 + 2] = Math.sin(Math.abs(f)); }
      if (j === R - 1) smo[q * 3 + 1] = -1;
      if (i < C - 1 && j < R - 1) idx.push(q, q + C, q + 1, q + 1, q + C, q + C + 1);
    }
    const g = this.geo = new THREE.BufferGeometry();
    g.setAttribute('position', (this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aSmooth', new THREE.BufferAttribute(smo, 3)); g.setIndex(idx);
    this.mat = toonMat({ side: THREE.DoubleSide }); if (o.from) for (const k of ['flash', 'flashColor']) this.mat.userData[k] = o.from.userData[k];
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.castShadow = true; this.mesh.frustumCulled = false;
    const om = outlineMat(); om.side = THREE.DoubleSide;
    const out = new THREE.Mesh(g, om); out.userData.outline = true; out.frustumCulled = false; this.mesh.add(out);
    this.flow = 0; this.sway = 0;
  }
  /** back: 向后飘的强度；side: 侧摆；lift: 下摆掀起；ground: 地面在局部空间的高度 */
  update(dt, t, back, side, lift = 0, ground = 0.05) {
    const { r0, r1, y0, len, span, kz, cols: C, rows: R } = this.o, p = this.pos.array;
    this.flow = damp(this.flow, back, 6, dt); this.sway = damp(this.sway, side, 7, dt);
    const amp = (0.02 + Math.min(0.06, Math.abs(this.flow) * 0.02)) * len;
    for (let j = 0; j < R; j++) {
      const s = j / (R - 1), s2 = s ** 1.6;
      for (let i = 0; i < C; i++) {
        const f = (i / (C - 1) * 2 - 1) * span, w = Math.sin(t * 5.5 - s * 5 + f * 2.4) * amp * s;
        const r = (r0 + (r1 - r0) * s) * (1 + (i % 2 ? 0.07 : -0.07) * s), o = (j * C + i) * 3;
        p[o] = Math.sin(f) * r + this.sway * s2 + w * 0.4;
        p[o + 1] = Math.max(ground, y0 - len * s + (lift + this.flow * 0.32) * s2 + w * 0.6 + (j === R - 1 && i % 2 ? len * 0.07 : 0));
        p[o + 2] = -Math.cos(f) * r * kz - this.flow * s2 + w;
      }
    }
    this.pos.needsUpdate = true; this.geo.computeVertexNormals();
  }
}

// ———————————— 模型 ————————————
const hatGeo = () => merge([
  { g: lathe([[1.36, -0.02], [1.38, 0.06], [0.98, 0.27], [0.52, 0.52], [0.16, 0.76], [0.001, 0.8]], 22), c: STRAW, ct: 0xffe28a },
  { g: cyl(1.34, 0.3, 0.12, 22), c: 0x6a3a22, p: [0, -0.06, 0] },
  { g: tor(1.36, 0.06, 6, 24), c: 0xa85a22, p: [0, 0.02, 0], r: [Math.PI / 2, 0, 0] },
  { g: tor(0.99, 0.035, 5, 22), c: 0xb8702a, p: [0, 0.275, 0], r: [Math.PI / 2, 0, 0] }, { g: tor(0.53, 0.075, 6, 18), c: RED, p: [0, 0.5, 0], r: [Math.PI / 2, 0, 0] },
  ...Array.from({ length: 10 }, (_, i) => { const a = i / 10 * TAU; return { g: rbox(0.035, 0.03, 0.92, 0.01, 1), c: 0xc07c2c, p: [Math.sin(a) * 0.94, 0.295, Math.cos(a) * 0.94], r: [0.5, a, 0] }; }).map((q) => ({ ...q, r: rotOut(q.r[1], 0.5) })),
  { g: sph(0.13, 10, 8), c: RED, p: [0, 0.82, 0] },
  { g: rbox(0.2, 0.42, 0.03, 0.01, 1), c: WHITE, p: [-0.62, -0.2, 1.17], r: [0, -0.48, 0.06] }, { g: rbox(0.07, 0.24, 0.05, 0.01, 1), c: RED, p: [-0.625, -0.18, 1.18], r: [0, -0.48, 0.06] },
]);
/** 先绕 X 下倾再绕 Y 旋到方位角（merge 用 XYZ 欧拉角） */
function rotOut(a, tilt) { E.setFromQuaternion(Q.setFromAxisAngle(UP, a).multiply(new THREE.Quaternion().setFromAxisAngle(V.set(1, 0, 0), tilt)), 'XYZ'); return [E.x, E.y, E.z]; }

const torsoGeo = () => merge([
  { g: rbox(1.18, 1.3, 0.84, 0.32), c: INDIGO, ct: INDIGO2, p: [0, 0.62, 0] },
  { g: rbox(0.2, 1.05, 0.12, 0.05, 2), c: WHITE, p: [-0.17, 0.78, 0.4], r: [-0.06, 0, -0.42] }, { g: rbox(0.2, 1.05, 0.12, 0.05, 2), c: WHITE, p: [0.17, 0.78, 0.41], r: [-0.06, 0, 0.42] },
  { g: tor(0.55, 0.16, 8, 20), c: RED, p: [0, 0.1, 0], r: [Math.PI / 2, 0, 0], s: [1, 0.78, 1] },
  { g: rbox(0.34, 0.3, 0.2, 0.08, 2), c: GOLD, p: [0, 0.12, 0.5] }, { g: rbox(0.18, 0.75, 0.07, 0.03, 2), c: RED, p: [0.3, -0.28, 0.5], r: [-0.14, 0, 0.16] }, { g: rbox(0.16, 0.6, 0.07, 0.03, 2), c: 0xd81f45, p: [0.48, -0.22, 0.45], r: [-0.14, 0, 0.3] },
  { g: dome(0.5, 14, 6), c: STEEL, ct: 0x7a72d8, p: [-0.7, 0.98, 0], r: [0, 0, 0.42], s: [1, 0.8, 1.05] }, { g: dome(0.5, 14, 6), c: STEEL, ct: 0x7a72d8, p: [0.7, 0.98, 0], r: [0, 0, -0.42], s: [1, 0.8, 1.05] },
  { g: tor(0.49, 0.055, 6, 18), c: GOLD, p: [-0.7, 0.98, 0], r: [Math.PI / 2, 0.42, 0], s: [1, 1.05, 1] }, { g: tor(0.49, 0.055, 6, 18), c: GOLD, p: [0.7, 0.98, 0], r: [Math.PI / 2, -0.42, 0], s: [1, 1.05, 1] },
  { g: tor(0.4, 0.17, 8, 18), c: RED, ct: 0xff6a7a, p: [0, 1.28, 0.02], r: [Math.PI / 2, 0, 0], s: [1.05, 0.95, 1] },
  // 胸前大佛珠
  ...Array.from({ length: 9 }, (_, i) => { const a = (i - 4) * 0.3; return { g: sph(0.105, 8, 6), c: i === 4 ? GOLD : 0x9a4a2a, p: [Math.sin(a) * 0.62, 0.92 - Math.cos(a) * 0.3, 0.44 + Math.cos(a) * 0.06] }; }),
]);
const headGeo = () => merge([
  { g: sph(0.53, 18, 14), c: SKIN, ct: 0xffdcb8, s: [1, 0.95, 0.96] },
  { g: dome(0.56, 18, 8, 0.56), c: 0xc9c4e8, ct: WHITE, p: [0, 0.02, -0.05], r: [-0.34, 0, 0] },
  { g: cap(0.075, 0.2, 3, 8), c: WHITE, p: [-0.2, 0.17, 0.46], r: [0.1, 0, 1.2] }, { g: cap(0.075, 0.2, 3, 8), c: WHITE, p: [0.2, 0.17, 0.46], r: [0.1, 0, -1.2] },
  { g: cone(0.3, 0.85, 9), c: 0xd8d2f2, ct: WHITE, p: [0, -0.62, 0.3], r: [Math.PI - 0.22, 0, 0], s: [1, 1, 0.6] },
  { g: cap(0.07, 0.24, 3, 8), c: WHITE, p: [-0.17, -0.2, 0.5], r: [0, 0, 1.95] }, { g: cap(0.07, 0.24, 3, 8), c: WHITE, p: [0.17, -0.2, 0.5], r: [0, 0, -1.95] },
  { g: sph(0.09, 8, 6), c: 0xf0a878, p: [0, -0.06, 0.53] },
  { g: rbox(0.035, 0.3, 0.03, 0.01, 1), c: 0xd85a5a, p: [0.27, 0.0, 0.44], r: [0, 0.4, 0.25] },
  { g: sph(0.13, 8, 6), c: SKIN, p: [-0.53, -0.04, 0], s: [0.5, 1, 0.8] }, { g: sph(0.13, 8, 6), c: SKIN, p: [0.53, -0.04, 0], s: [0.5, 1, 0.8] },
]);
const eyeGeo = () => merge([-1, 1].map((q) => ({ g: cap(0.055, 0.12, 3, 8), p: [q * 0.19, 0.03, 0.5], r: [0, 0, -q * 1.75] })));
const tailGeo = () => merge([ // 白发马尾，向 -Z 甩
  { g: tor(0.15, 0.07, 6, 12), c: RED, p: [0, 0, -0.06] }, { g: sph(0.25, 10, 8), c: 0xe4def8, ct: WHITE, p: [0, 0, -0.24] },
  { g: sph(0.24, 10, 8), c: 0xe4def8, ct: WHITE, p: [0, -0.1, -0.52], s: [0.9, 0.85, 1.2] }, { g: cone(0.21, 0.7, 9), c: WHITE, p: [0, -0.24, -0.92], r: [-Math.PI / 2 - 0.35, 0, 0] },
]);
const knotGeo = () => merge([ // 斗笠下面的朝天髻，第三阶段才露出来
  { g: dome(0.56, 16, 6, 0.4), c: 0xe4def8, ct: WHITE, p: [0, 0.03, -0.03] }, { g: tor(0.17, 0.075, 6, 14), c: RED, p: [0, 0.6, -0.14], r: [Math.PI / 2 - 0.4, 0, 0] }, { g: sph(0.27, 12, 9), c: 0xd9d2f4, ct: WHITE, p: [0, 0.82, -0.24], s: [1, 0.85, 1] },
  { g: cone(0.13, 0.55, 7), c: WHITE, p: [0.1, 1.1, -0.5], r: [-1.0, 0, -0.25] }, { g: cone(0.12, 0.5, 7), c: 0xe4def8, p: [-0.14, 1.02, -0.52], r: [-1.2, 0, 0.35] }, { g: cyl(0.025, 0.025, 0.95, 6), c: GOLD, p: [0, 0.84, -0.22], r: [0, 0.3, Math.PI / 2 - 0.15] },
  ...[-0.34, 0, 0.36].map((x, i) => ({ g: cone(0.11, 0.42, 6), c: 0xe4def8, ct: WHITE, p: [x, 0.36, 0.42], r: [2.5, 0, -x * 1.2 + (i === 1 ? 0.2 : 0)] })),
]);
const legGeo = () => merge([
  { g: cyl(0.36, 0.56, 0.95, 12), c: 0x1f1b4c, ct: 0x463f9c, p: [0, -0.52, 0] }, { g: tor(0.54, 0.05, 6, 16), c: RED, p: [0, -0.97, 0], r: [Math.PI / 2, 0, 0] },
  { g: rbox(0.44, 0.26, 0.74, 0.11), c: WHITE, p: [0, -1.1, 0.12] }, { g: rbox(0.5, 0.1, 0.84, 0.04, 2), c: 0x8a4b2b, p: [0, -1.2, 0.12] },
]);
const sleeveGeo = () => merge([{ g: cyl(0.45, 0.27, 0.86, 12), c: INDIGO, ct: INDIGO2, p: [0, 0.42, 0] }, { g: tor(0.44, 0.06, 6, 16), c: RED, p: [0, 0.84, 0], r: [Math.PI / 2, 0, 0] }]);
const handGeo = () => merge([{ g: sph(0.23, 10, 8), c: SKIN }, { g: cyl(0.2, 0.22, 0.18, 10), c: WHITE, p: [0, -0.16, 0] }]);
/** 断剑（跪地时拄着）/ 天降飞剑共用：剑尖朝下插在 y=0 */
const bladeDown = (l, w, chip) => [
  { g: ext([[-w, 0.1], [0, -w * 0.9], [w, 0.1], [w, l], [-w, l]], 0.14, 0.02), c: STEEL, ct: 0x5a50a8 }, { g: ext([[-w * 1.12, 0.1], [-w * 0.72, -0.05], [-w * 0.72, l], [-w * 1.12, l]], 0.1), c: RED }, { g: ext([[w * 0.72, -0.05], [w * 1.12, 0.1], [w * 1.12, l], [w * 0.72, l]], 0.1), c: RED },
  { g: rbox(w * 4.6, 0.2, 0.3, 0.09), c: GOLD, p: [0, l + 0.06, 0] }, { g: cyl(0.09, 0.1, 0.62, 8), c: 0xb8243e, p: [0, l + 0.45, 0] }, { g: sph(0.16, 10, 8), c: chip ?? GOLD, p: [0, l + 0.82, 0] },
];
const stubGeo = () => merge(bladeDown(1.55, 0.27, RED));
const SKIN_SWORD = {
  id: 'blunt', width: 1.9, tip: 1.5, thick: 0.4, tipShape: (k) => (k >= 1 ? 0 : 1 - 0.3 * k * k),
  hilt: () => merge([
    { g: cyl(0.075, 0.085, 0.78, 8), c: 0xb8243e, p: [0, 0, -0.42], r: [Math.PI / 2, 0, 0] }, ...[-0.2, -0.42, -0.64].map((z) => ({ g: tor(0.085, 0.022, 5, 10), c: INK, p: [0, 0, z] })),
    { g: cyl(0.36, 0.36, 0.09, 14), c: GOLD, r: [Math.PI / 2, 0, 0] }, { g: tor(0.36, 0.05, 6, 16), c: 0xe88a1a }, { g: rbox(0.3, 0.18, 0.2, 0.05), c: STEEL, p: [0, 0, 0.1] },
    { g: sph(0.12, 10, 8), c: GOLD, p: [0, 0, -0.84] }, { g: cone(0.09, 0.32, 7), c: RED, p: [0, -0.18, -0.88] },
  ]),
  colors: () => ({ edge: 0xff6a80, face: 0x4c4390, dark: 0x2a2358, glow: 0xffd0d8 }),
};
const waveGeo = () => merge([ // 剑气月牙，朝 +Z：绯红外刃 + 白芯
  { g: ext([[-1.9, -1.15], [-1.25, 0.1], [0, 0.72], [1.25, 0.1], [1.9, -1.15], [1.0, -0.3], [0, 0.02], [-1.0, -0.3]], 0.2, 0.05), c: 0xff2f5f, r: [Math.PI / 2, 0, 0] },
  { g: ext([[-1.35, -0.45], [-0.95, 0.06], [0, 0.46], [0.95, 0.06], [1.35, -0.45], [0.8, -0.1], [0, 0.18], [-0.8, -0.1]], 0.34), c: 0xffe2ea, r: [Math.PI / 2, 0, 0] },
]);
const chunkGeo = () => merge([{ g: ext([[-0.42, 0], [-0.1, 0.22], [0.14, 0.02], [0.42, 0.2], [0.42, 0.86], [0.1, 1], [-0.42, 0.86]], 0.2, 0.03), c: STEEL, ct: 0x6a60c0 }, { g: ext([[-0.47, 0], [-0.3, 0.1], [-0.3, 0.88], [-0.47, 0.84]], 0.14), c: RED }, { g: ext([[0.3, 0.1], [0.47, 0.18], [0.47, 0.84], [0.3, 0.88]], 0.14), c: RED }]);

const PLAN = [['combo', 'iai', 'combo', 'rain'], ['combo', 'rain', 'iai', 'combo', 'iai'], ['iai', 'combo', 'rain', 'combo']];

function defineArch(G) {
  if (G.arch.has('sainthat')) return;
  G.arch.define('sainthat', hatGeo, { max: 4, cut: 0xffe9a8 });
  G.arch.define('saintsword', () => merge(bladeDown(2.1, 0.3)), { max: 40, cut: 0xffc0cc });
  G.arch.define('saintwave', waveGeo, { max: 30, cut: 0xffffff, shadow: false });
}
export class SwordSaint extends Boss {
  /** 预热：警告期间每帧拼一个部件，避免登场那一帧卡顿。全部备好返回 true */
  static prewarm(G) {
    for (const f of [headGeo, torsoGeo, tailGeo, knotGeo, eyeGeo, legGeo, sleeveGeo, handGeo, stubGeo, chunkGeo]) if (!CACHE.has(f)) { once(f); return false; }
    defineArch(G);
    for (const k of ['sainthat', 'saintsword', 'saintwave']) if (!G.arch.live.has(k)) { G.arch.get(k); return false; }
    return true;
  }
  constructor(G, x, z) {
    super(G, x, z, { kind: 'wave', food: 'swordling', id: 'swordsaint', name: '无锋剑圣', hp: 4600, color: 0xff5a78, cut: 0xff5a78, from: 1, L: 9, scaled: true });
    defineArch(G);
    const mk = (geo, mat = this.mat) => toonMesh(geo, { mat }), skin = toonMat(); // 脸单用一份材质：全身闪金时表情还得看得清
    this.rig = new THREE.Group(); this.rig.scale.setScalar(S); this.group.add(this.rig);
    this.body = new THREE.Group(); this.head = new THREE.Group(); this.head.position.set(0, 1.68, 0.08); this.head.scale.setScalar(1.17);
    this.hat = mk(G.arch.get('sainthat').geo); this.hat.position.set(0, 0.36, -0.12); this.hat.rotation.x = -0.42; this.hat.scale.setScalar(0.78);
    this.knot = mk(once(knotGeo)); this.knot.visible = false;
    this.tail = mk(once(tailGeo)); this.tail.position.set(0, 0.12, -0.5);
    this.glow = new THREE.MeshBasicMaterial({ color: 0xffffff }); this.eyeC = new THREE.Color(0x3a1a4a);
    this.eyes = new THREE.Mesh(once(eyeGeo), this.glow);
    this.head.add(mk(once(headGeo), skin), this.eyes, this.hat, this.knot, this.tail);
    this.cloak = new Cloak({ r0: 0.62, r1: 1.3, y0: 1.2, len: 2.05, c0: 0xe8345e, c1: 0x8a1a56, hem: GOLD, from: this.mat });
    this.torso = mk(once(torsoGeo)); this.body.add(this.torso, this.head, this.cloak.mesh);
    // 能扯的四处：披风、右肩甲、斗笠（已经没了就扯发髻）、左肩甲
    this.sites = [[0, 1.9, -0.75], [0.85, 1.35, 0.1], [0, 2.75, 0], [-0.85, 1.35, 0.1]].map((q, i) => { const at = new THREE.Object3D(); at.position.set(...q); this.body.add(at); return { at, color: 0xffd0a0, deep: 0xb8243e, chunk: [0xe8345e, STEEL, STRAW, STEEL][i], ...(i % 2 && { mesh: this.torso, c: [q[0] * 1.02, 1.32, 0.12], r: 0.5 }) }; });
    const lg = once(legGeo), sg = once(sleeveGeo), hg = once(handGeo);
    this.legs = [mk(lg), mk(lg)]; this.arms = [mk(sg), mk(sg)]; this.hands = [mk(hg), mk(hg)];
    this.stub = mk(once(stubGeo)); this.stub.position.set(0.86, 0, 0.62); this.stub.rotation.set(0.06, -0.5, 0.1); this.stub.visible = false;
    this.rig.add(this.body, ...this.legs, ...this.arms, ...this.hands, this.stub);

    this.blade = new SwordMesh(this.group, SKIN_SWORD);
    this.trail = new ArcTrail(G.view.scene, { life: 0.24, max: 110 });
    this.trail.mat.uniforms.uC.value.set(0xffa8ba); this.trail.mat.uniforms.uC2.value.set(0xff2f5f);
    this.len = 3 * this.gk; this.shown = 2.4 * this.gk; this.lenV = 0; this.bend = 0; this.pulse = 9; this.heat = 0;
    this.size = 2.9; this.body0 = 2.1; this.phase = 0; this.plan = 0; this.parry = 0; this.parryT = 0; this.met = 0; this.walk = 0; this.vx = this.vz = 0; this.spd = 0; this.clashes = 0;
    this.lastSw = null; this.lastSwT = -9; this.sa = 0; this.trailA = 0;
    this.c = { hip: 0, lean: 0, tw: 0, roll: 0, head: 0, la: 0, sp: Math.PI / 2, sy: 2.7, so: 1.05, bx: 0, bz: 0 };
    // 天降飞剑 / 断剑残片 / 斩痕
    this.rain = []; this.batch = new SliceBatch(G.view.scene, G.arch.get('saintsword').geo, { max: 24, cut: 0xffc0cc });
    const cg = once(chunkGeo); this.chunks = [0, 1, 2].map(() => { const m = toonMesh(cg); m.visible = false; G.view.scene.add(m); return { m, t: 9 }; }); this.chunkI = 0;
    const slit = new THREE.BufferGeometry(); slit.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, -0.5, 0, 0.12, 0.5, 0, 0.12, -0.5, 0, 0.88, 0.5, 0, 0.88, 0, 0, 1], 3)); slit.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4]);
    this.scars = [0, 1, 2, 3, 4, 5, 6, 7].map(() => { const m = new THREE.Mesh(slit, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, side: THREE.DoubleSide })); m.visible = false; m.renderOrder = 7; G.view.scene.add(m); return { m, on: false }; }); this.scarI = 0;

    this.core = this.part({ r: 1.45 * this.gk, h: 5.6 * this.gk, growMul: 1.6, onHit: (hit) => {
      if (this.guard(hit)) return { blocked: true };
      if (this.openT > 0) hit.amount *= 1.4; else if (this.state === 'shift') hit.amount *= 0.2;
      hit.amount = Math.min(hit.amount, Math.max(1, this.hp - this.maxHp * [0.45, 0.16, -1][this.phase])); // 换式之前打不穿，保证三个阶段都能看到
    } });
    this.y = 0; this.ang = this.toHero(); this.sa = this.ang; this.lift = 30;
  }

  get reach() { return HAND * this.gk + this.len; }
  /** 剑长上限跟着主角走：你长他也长，永远短你一口 */
  get cap() { return clamp(this.G.sword.len * 0.8, 15 * this.gk, 40); }
  topAt(v) { return this.head.localToWorld(v.set(0, 1.5, 0)); }
  get rage() { return 1 + this.phase * 0.2; }
  /** 头顶飘字 */
  say(str, o = {}) { this.G.fx.text(this.x, 7.3 * this.gk + this.y, this.z, str, { size: 28, color: '#ff9fb0', life: 1.1, vy: 1.2, rot: 0, ...o }); }
  sayLen() { this.say(`${fmtLen(this.len)} 米`); }

  // ———————————— 出招 ————————————
  think(dt) {
    const G = this.G, h = G.hero, st = this.state, K = this.gk; this.channel = st === 'plant' && !this.planted; if (this.parryT > 0) this.parryT -= dt;
    if (G.sword.swing) { this.lastSw = G.sword.swing; this.lastSwT = this.t; }
    if (st !== 'intro' && st !== 'shift') this.len = Math.min(this.cap, this.len + dt * (0.1 + this.phase * 0.035) * K);
    if (this.phase < 2 && this.frac < [0.66, 0.33][this.phase] && !(this.openT > 0) && !['intro', 'shift', 'iai', 'slash'].includes(st)) this.shift();
    const x0 = this.x, z0 = this.z;
    switch (this.state) {
      case 'intro': this.intro(dt); break;
      case 'rest': { // 横着踱步，盯住主角，保持在自己剑长附近
        this.turn(this.toHero(), 7, dt);
        const d = this.distHero(), want = clamp(this.reach * 0.8, 4 * K, 11 * K), a = this.ang + (d > want + K ? 0.5 : d < want - 1.5 * K ? 2.6 : 1.45) * this.side, v = (d > want + 6 * K ? 9 : 4.2) * this.rage * K;
        this.push(a, v, 5, dt);
        if (this.st > [0.85, 0.6, 0.42][this.phase] / this.hasteK) this.next();
        break;
      }
      case 'wind': { // 蓄势：跨步到位，剑拉到一侧
        const p = clamp(this.st / (this.wt * 0.6), 0, 1), k = ease.outCubic(p);
        this.x = this.from.x + (this.to.x - this.from.x) * k; this.z = this.from.z + (this.to.z - this.from.z) * k;
        this.turn(this.aim, 16, dt);
        if (this.st >= this.wt) this.slash();
        break;
      }
      case 'slash': this.slashing(); break;
      case 'iaiWind': this.turn(this.aim, 20, dt); if (Math.random() < dt * 40) G.fx.burst(this.x, 1.6, this.z, { n: 1, color: 0xff6a88, speed: [3, 6], up: [0, 2], size: [0.2, 0.4], shape: 6, g: 0, life: [0.15, 0.3] }); if (this.st >= this.wt) this.iai(); break;
      case 'iai': this.iaiing(); break;
      case 'iaiEnd': if (this.st > 0.32 / this.rage) {
        if (--this.chain > 0) this.startIai(); else if (this.missed && this.near(this.x, this.z, 13 * K) && this.expose(2 - this.hard * 0.1)) { this.say('……收刀急了'); this.set('stagger'); } else this.set('rest'); // 人躲开了还贴在跟前：刀没收稳就露了底
      } break;
      case 'plant': this.planting(dt); break;
      case 'stagger':
        if (this.openT <= 0 && this.st > 0.5) this.leap(this.toHero() + Math.PI + rand(-0.7, 0.7));
        break;
      case 'ouch': // 被扯掉一块，单膝一软，随即后跳
        if (this.st > 0.7) this.leap(this.toHero() + Math.PI + rand(-0.5, 0.5));
        break;
      case 'hop': // 后跳拉开
        this.turn(this.toHero(), 10, dt); this.y = Math.sin(clamp(this.st / 0.38, 0, 1) * Math.PI) * 1.6 * K; this.push(this.hopA, 17 * K, 30, dt);
        if (this.st >= 0.38) { this.y = 0; G.fx.dust(this.x, 0.2, this.z, 8, 0.8); this.set('rest'); }
        break;
      case 'shift': this.shifting(dt); break;
    }
    // 惯性、边界、身体互斥
    this.x += this.vx * dt; this.z += this.vz * dt; const f = Math.exp(-7 * dt); this.vx *= f; this.vz *= f;
    if (this.state !== 'intro') { if (this.state === 'rest') G.world.collide(this, 1); else G.world.clampIn(this, 2.5); }
    this.spd = damp(this.spd, Math.hypot(this.x - x0, this.z - z0) / Math.max(dt, 0.004), 14, dt);
    if (this.state !== 'intro' && !h.dash) { const d = this.distHero() || 0.01, m = 1.2 * K + h.r * h.scale; if (d < m && this.y < 1) { h.x += (h.x - this.x) / d * (m - d); h.z += (h.z - this.z) / d * (m - d); } }
    this.core.x = this.x; this.core.z = this.z; this.core.alive = this.state !== 'intro' || this.st > 1;
    this.updateRain(dt); this.updateScars(dt);
  }
  leap(a) { this.hopA = a; this.set('hop'); this.G.audio.play('dash', { x: this.x }); }
  push(a, v, k, dt) { this.vx = damp(this.vx, Math.sin(a) * v, k + 7, dt); this.vz = damp(this.vz, Math.cos(a) * v, k + 7, dt); }
  /** 按阶段套路出招；离得太远直接居合追上 */
  next() {
    const P0 = PLAN[this.phase], d = this.distHero(); let a = P0[this.plan++ % P0.length]; this.parry = 0;
    if (a === 'combo' && d > this.reach + 11 * this.gk) a = 'iai';
    if (a === 'combo') { this.ci = 0; this.cn = 3; this.met = 0; this.side = randSign(); this.startSlash(); } else if (a === 'iai') { this.chain = this.phase + 1; this.stake(); this.startIai(); } else { this.set('plant'); this.drops = 0; this.planted = false; this.G.audio.play('charge', { x: this.x }); }
  }
  /** 踱步时把远处扫来的剑格开，回敬一道剑气；连格两下就不耐烦，直接居合贴上来。突刺、甩怪、贴身都格不住 */
  guard(hit) {
    if (this.state !== 'rest' || (hit.kind !== 'sweep' && hit.kind !== 'spin') || hit.raw || this.distHero() < Math.max(11 * this.gk, this.G.sword.reach * 0.45)) return false;
    if (this.parryT > 0) return true; this.parryT = 0.5; const G = this.G, a = this.toHero(), q = Math.sqrt(this.gk); this.ang = a; this.pulse = 0; this.heat = 0.5; G.fx.ring(this.x, this.z, 4 * this.gk, { color: 0xffffff, life: 0.25 }); G.audio.play('parry', { x: this.x });
    if (++this.parry === 1) this.say('够不着。', { color: '#ffffff' }); G.shots.fire({ arch: 'saintwave', x: this.x + Math.sin(a) * 2, z: this.z + Math.cos(a) * 2, y: 1, ang: a, speed: 17 * q, r: 0.95 * q, scale: 1.1 * q, color: 0xff5a78, life: 4 });
    if (this.parry > 1) { this.parry = 0; this.chain = 1; this.stake(); this.startIai(); } return true;
  }

  /** 入场：一柄剑先从天而降，人再落在剑柄上，跳下拔剑 */
  intro(dt) {
    const G = this.G, t = this.st; this.ang = dampAng(this.ang, this.toHero(), 3, dt);
    this.at(0.42, () => { G.view.shake(0.6); G.audio.play('slam'); G.fx.ring(this.x, this.z, 9, { color: 0xffb0c0, life: 0.5 }); G.fx.dust(this.x, 0.2, this.z, 20, 2); G.fx.burst(this.x, 0.6, this.z, { n: 18, color: 0xff6a88, speed: [5, 14], up: [3, 9], size: [0.2, 0.4], shape: 6 }); });
    this.at(1.0, () => { G.view.shake(0.3); G.audio.play('thud', { x: this.x }); G.fx.dust(this.x, TOP, this.z, 8, 0.8, 0xffffff); });
    this.at(1.05, () => this.say('你的剑……也会长？', { color: '#ffffff', size: 26, life: 1 })); // 赶在报剑长之前说完
    this.at(1.35, () => { G.audio.play('charge', { x: this.x }); G.fx.burst(this.x, 8.6, this.z, { n: 1, color: 0xffffff, speed: [0, 0], up: [0, 0], g: 0, size: [2, 2.2], shape: 1, life: [0.3, 0.35] }); });
    this.at(2.05, () => { G.audio.play('swing', { len: 6, pitch: 0.7 }); G.view.shake(0.3); G.fx.ring(this.x, this.z, 6, { color: 0xff5a78 }); G.fx.dust(this.x, 0.2, this.z, 12, 1.2); this.len = Math.max(3.4 * this.gk, this.G.sword.len * 0.3); this.pulse = 0; this.sayLen(); });
    this.lift = t < 0.55 ? 30 : t < 1 ? TOP + 24 * (1 - ease.inQuad((t - 0.55) / 0.45)) : t < 1.65 ? TOP : t < 2 ? TOP * (1 - ease.inQuad((t - 1.65) / 0.35)) + Math.sin((t - 1.65) / 0.35 * Math.PI) * 0.9 : 0;
    if (t > 2.55) { this.lift = 0; this.side = randSign(); this.set('rest'); }
  }
  /** 状态计时跨过 t 的那一帧执行一次 */
  at(t, f) { if (this.st >= t && !(this.done ??= new Set()).has(t)) { this.done.add(t); f(); } }
  set(s) { super.set(s); this.done?.clear(); }

  // —— 三连斩 ——
  startSlash() {
    const G = this.G, h = G.hero, K = this.gk, last = this.ci === this.cn - 1, R = this.sR = this.reach, d = this.distHero(), a = this.toHero();
    this.wt = this.W((this.ci === 0 ? 0.85 : last ? 0.8 : 0.62) / (1 + this.phase * 0.12)); this.half = last ? 1.55 : 1.05; this.side = -this.side;
    const go = clamp(d - Math.max(2.6 * K, R * 0.68), 0, (8 + this.phase * 2) * K);
    this.from = { x: this.x, z: this.z }; this.to = { x: this.x + Math.sin(a) * go, z: this.z + Math.cos(a) * go }; G.world.clampIn(this.to, 2.5);
    this.aim = angOf(h.x - this.to.x, h.z - this.to.z); this.hitDone = false;
    this.warn('sector', this.to.x, this.to.z, { r: R, ang: this.aim, half: this.half, life: this.wt });
    this.set('wind'); if (this.ci === 0) { this.sayLen(); G.audio.play('charge', { x: this.x }); }
  }
  slash() {
    this.set('slash'); this.a0 = this.aim - this.side * this.half; this.sa = this.trailA = this.a0; this.dur = Math.min(0.34, 0.17 + this.sR * 0.007); this.cutSet = new Set(); this.waved = false; this.trail.clear();
    this.G.audio.play('swing', { len: this.len, pitch: 0.75, x: this.x }); this.vx += Math.sin(this.aim) * 6; this.vz += Math.cos(this.aim) * 6;
  }
  slashing() {
    const p = clamp(this.st / this.dur, 0, 1), e = 1 - (1 - p) ** 2, a = this.a0 + this.side * this.half * 2 * e, last = this.ci === this.cn - 1;
    this.sweep(this.trailA, a); if (this.state !== 'slash') return;
    this.sa = this.trailA = a;
    if (last && this.phase > 0 && !this.waved && e > 0.5) { this.waved = true; const n = this.phase * 2 + 1; for (let i = 0; i < n; i++) this.G.shots.fire({ arch: 'saintwave', x: this.x + Math.sin(this.aim) * 2, z: this.z + Math.cos(this.aim) * 2, y: 1, ang: this.aim + (i - (n - 1) / 2) * 0.42, speed: 13 * Math.sqrt(this.gk), r: 0.95 * Math.sqrt(this.gk), scale: 1.1 * Math.sqrt(this.gk), color: 0xff5a78, life: 3.4 }); }
    if (p >= 1) { if (++this.ci < this.cn) this.startSlash(); else this.set('rest'); }
  }
  /** 剑从 a0 扫到 a1：先判拼刀，再判伤害，顺手削平沿途的树石 */
  sweep(a0, a1) {
    const G = this.G, h = G.hero, K = this.gk, R = this.sR, lo = Math.min(a0, a1), span = Math.abs(a1 - a0);
    const inArc = (x, z, r) => { const dx = x - this.x, dz = z - this.z, d = Math.hypot(dx, dz); if (d - r > R) return false; if (d < r + 0.8 * K) return true; const tol = Math.asin(Math.min(1, (r + 0.3) / d)); let rel = angDiff(lo, angOf(dx, dz)); if (rel < -tol) rel += TAU; return rel <= span + tol; };
    if (!this.hitDone && h.alive) {
      if (inArc(h.x, h.z, h.r * h.scale + 1.3) && this.canClash()) return this.clash();
      if (inArc(h.x, h.z, h.r * h.scale * 0.8) && h.hurt(1, this.x, this.z)) this.wound();
    }
    this.mow(R, (q) => inArc(q.x, q.z, q.r), a1);
    const L = this.shown, n = Math.max(1, Math.ceil(span / 0.08)), y = 1.9 * K, r0 = Math.min(HAND * K + L * 0.2, L * 0.5);
    for (let i = 1; i <= n; i++) { const a = a0 + (a1 - a0) * i / n, r = HAND * K + L; this.trail.add(this.x + Math.sin(a) * r0, y, this.z + Math.cos(a) * r0, this.x + Math.sin(a) * r, y - 0.9 * K, this.z + Math.cos(a) * r); }
  }
  /** 他也能砍断世界（地标留给主角） */
  mow(R, test, dir) {
    const G = this.G; let list = null;
    for (const p of G.world.near(this.x, this.z, R + 2)) if (!p.def.landmark && !this.cutSet?.has(p) && test(p)) (list ??= []).push(p);
    if (list) for (const p of list) { this.cutSet?.add(p); if (p.alive) G.world.cutProp(p, dir, { kind: 'sweep', quiet: true, sign: this.side }); }
  }
  /** 砍中主角：剑长一截 */
  wound() { this.hitDone = true; const g = 1.3 * this.gk; this.len = Math.min(this.cap, this.len + g); this.pulse = 0; this.say(`+${g.toFixed(1)} 米`, { color: '#ff4a5e', size: 30 }); }

  // —— 拼刀 ——
  /** 0.25 秒内主角在挥砍 / 突刺 / 奥义，方向大致冲着他，且够得到 */
  canClash(from = angOf(this.x - this.G.hero.x, this.z - this.G.hero.z)) {
    const s = this.G.sword, w = s.swing ?? (this.t - this.lastSwT < 0.25 ? this.lastSw : null);
    if (!w && !s.thrust && !s.ultState) return false;
    if (this.distHero() - this.core.r > s.reach * (s.thrust ? s.thrust.mul : 1) + 1.5) return false;
    if (s.ultState || w?.kind === 'spin') return true;
    return Math.abs(angDiff(s.thrust ? s.thrust.ang : w.aim, from)) < 2;
  }
  /** 一套里拼开两刀，或者拿突刺、奥义顶上去，他就站不住了；只拼开一刀，他接着砍下一刀 */
  clash() {
    const G = this.G, h = G.hero, K = this.gk, s = G.sword, a = this.toHero(), d = this.distHero(), k = clamp(0.5, 1.6 / d, 1), mx = this.x + Math.sin(a) * d * k, mz = this.z + Math.cos(a) * d * k;
    const full = !!(s.thrust || s.ultState) || ++this.met >= 2; this.hitDone = true; this.clashes++;
    // 他断一截，主角长一截
    const lost = Math.max(1.2 * K, this.len * (full ? 0.34 : 0.16)), was = this.len; this.len = Math.max(FLOOR[this.phase] * K, this.len - lost); this.lenV = 0; this.shown = Math.min(this.shown, this.len); this.heat = 1;
    this.fling(this.sa, HAND * K + this.len + lost * 0.4, clamp(was - this.len, 1.2, 4.5));
    const g = s.gain((full ? 0.65 : 0.3) + Math.min(lost, 5) * 0.14); s.addCombo(3); s.addUlt(full ? 0.07 : 0.03); s.flash = 1;
    s.swing = null; s.cool = 0.05; h.iframe = Math.max(h.iframe, 0.75);
    h.vx += Math.sin(a) * 9; h.vz += Math.cos(a) * 9; this.vx -= Math.sin(a) * (full ? 15 : 7) * K; this.vz -= Math.cos(a) * (full ? 15 : 7) * K;
    // 反馈：顿帧 → 慢动作 → 火花炸开
    G.time.hitstop(full ? 0.16 : 0.09); if (full) G.time.slow(0.16, 0.42); G.view.shake(full ? 0.85 : 0.45); G.view.zoomPunch(full ? 0.17 : 0.07); if (full) G.ui.flash?.('#fff', 0.1); G.audio.play('swordclash', { x: mx });
    // 三层叠放的爆闪（红→橙→白），浅色雪地上也压得住；沿视线往镜头方向抬高，免得插进地里
    const zk = K * (full ? 1 : 0.6); for (const [col, sz, sh, life] of [[0xff2f4a, 7, 1, 0.34], [0xffa51f, 5.2, 1, 0.28], [0xffffff, 3.2, 1, 0.22], [0xffb84a, 6, 7, 0.3]]) G.fx.burst(mx, 6, mz + 2.8, { n: 1, color: col, speed: [0, 0], up: [0, 0], g: 0, size: [sz * zk, sz * zk], life: [life, life], shape: sh });
    G.fx.burst(mx, 1.5, mz, { n: 46, colors: [0xffffff, 0xffc21a, 0xff7a1a, 0xff2f4a], speed: [10, 30], up: [2, 14], size: [0.3, 0.62], life: [0.28, 0.65], shape: 6, g: 16, drag: 2.2 });
    for (const q of [1, -1]) G.fx.burst(mx, 1.5, mz, { n: 16, colors: [0xffc21a, 0xff7a1a], ang: a + q * Math.PI / 2, spread: 0.2, speed: [20, 42], up: [0, 4], size: [0.34, 0.6], life: [0.2, 0.4], shape: 6, g: 4 });
    G.fx.ring(mx, mz, 11, { color: 0xff8a1a, life: 0.46, width: 0.35 }); G.fx.ring(mx, mz, 6, { color: 0xffffff, life: 0.3, width: 0.6 }); G.fx.spot(mx, mz, 4.5, { color: 0xffc23a, life: 0.5, alpha: 0.9 }); G.fx.stars(mx, 1.8, mz, 12, 0xffb01a);
    G.fx.text(mx, 3.2, mz, full ? '拼刀！' : '铛', { size: full ? 46 : 34, color: '#ffe14a', life: full ? 1 : 0.6, pop: 2.3, rot: -0.1 });
    G.fx.text(h.x, 2.6 * h.scale, h.z, `+${g.toFixed(1)} 米`, { size: 26, color: '#9ff0ff', life: 1 });
    this.say(full ? `-${(was - this.len).toFixed(1)} 米` : this.clashes === 1 ? '再拼开一刀，他就站不住' : `-${(was - this.len).toFixed(1)} 米`, { size: 26, color: '#ff8a9a', life: 1.3, vy: 1 }); G.bus.emit('clash', { boss: this, lost, n: this.clashes });
    if (!full) { this.sa = this.trailA = this.aim - this.side * this.half; if (++this.ci < this.cn) this.startSlash(); else this.set('rest'); return; }
    G.pickups.drop(mx, mz, { coin: 3 }); this.expose(2.1 - this.hard * 0.1); this.set('stagger');
  }
  /** 断剑残片：旋转飞出，插地后消失 */
  fling(a, r, len) {
    const c = this.chunks[this.chunkI++ % this.chunks.length], b = a + this.side * 1.2;
    Object.assign(c, { t: 0, x: this.x + Math.sin(a) * r, y: 1.6, z: this.z + Math.cos(a) * r, vx: Math.sin(b) * rand(9, 13), vz: Math.cos(b) * rand(9, 13), vy: 15, rx: rand(TAU), ry: rand(TAU), stuck: false, len });
    c.m.visible = true; c.m.scale.set(Math.min(1.5, 0.7 + len * 0.2), len, 1);
  }

  // —— 居合 ——
  startIai() {
    const G = this.G, d = this.distHero(), a = this.toHero();
    const K = this.gk; this.wt = this.W(this.chain === this.phase + 1 ? 0.9 : 0.68); this.from = { x: this.x, z: this.z };
    const L = clamp(d + 6.5 * K, 12 * K, 64); this.to = { x: this.x + Math.sin(a) * L, z: this.z + Math.cos(a) * L }; G.world.clampIn(this.to, 3);
    this.aim = angOf(this.to.x - this.x, this.to.z - this.z); this.lineL = Math.hypot(this.to.x - this.x, this.to.z - this.z); this.hitDone = false;
    this.warn('line', this.x, this.z, { len: this.lineL, ang: this.aim, half: IAI_W * K, life: this.wt }); this.set('iaiWind'); G.audio.play('charge', { x: this.x });
  }
  iai() { this.set('iai'); this.cutSet = new Set(); this.trail.clear(); this.G.audio.play('teleport', { x: this.x }); this.G.audio.play('swing', { len: 10, pitch: 1.2 }); this.G.fx.dust(this.x, 0.2, this.z, 14, 1.2, 0xffffff); this.G.view.push(this.aim, 1.4); }
  inLine(q, r, x, z, a, L) { const dx = q.x - x, dz = q.z - z, f = dx * Math.sin(a) + dz * Math.cos(a); return f > -r && f < L + r && Math.abs(dx * Math.cos(a) - dz * Math.sin(a)) < IAI_W * this.gk + r; }
  iaiing() {
    const G = this.G, h = G.hero, p = clamp(this.st / 0.14, 0, 1), { from: f, to } = this;
    this.x = f.x + (to.x - f.x) * p; this.z = f.z + (to.z - f.z) * p;
    this.trail.add(this.x, 0.5, this.z, this.x, 3.4 * this.gk, this.z);
    if (!this.hitDone && this.inLine(h, h.r * h.scale * 0.6, f.x, f.z, this.aim, this.lineL * p)) {
      if ((G.sword.thrust || G.sword.ultState) && this.canClash(this.aim + Math.PI)) return this.clash(); // 突刺对居合：高手拼刀
      if (h.hurt(1, this.x - Math.sin(this.aim) * 2, this.z - Math.cos(this.aim) * 2)) this.wound();
    }
    if (p >= 1) {
      this.mow(this.lineL + 2, (q) => this.inLine(q, q.r, f.x, f.z, this.aim, this.lineL), this.aim);
      this.scar(f.x, f.z, this.aim, this.lineL);
      if (this.hard > 1 || (this.hard && this.phase > 0)) { const b = this.aim + Math.PI / 2, q = 15 * this.gk; this.scar(h.x - Math.sin(b) * q, h.z - Math.cos(b) * q, b, q * 2); } // 后面几站：斩痕交成十字，横着躲的那条路也封了
      G.view.shake(0.25); this.set('iaiEnd');
    }
  }
  scar(x, z, a, L) { const s = this.scars[this.scarI++ % this.scars.length]; Object.assign(s, { on: true, t: 0, x, z, a, L, boom: false }); s.m.visible = true; s.m.position.set(x, 0.14, z); s.m.rotation.y = a; this.warn('line', x, z, { len: L, ang: a, half: IAI_W * this.gk, life: 0.7, color: 0xb52bff }); }
  /** 斩痕：收刀片刻后沿线炸开 */
  updateScars(dt) {
    const G = this.G, h = G.hero;
    for (const s of this.scars) {
      if (!s.on) continue; s.t += dt;
      if (!s.boom && s.t >= 0.7) {
        s.boom = true; G.audio.play('slice', { n: 6, tip: true, x: s.x }); G.view.shake(0.3);
        const n = Math.min(26, Math.ceil(s.L / 1.5)); for (let i = 0; i <= n; i++) { const x = s.x + Math.sin(s.a) * s.L * i / n, z = s.z + Math.cos(s.a) * s.L * i / n; G.fx.burst(x, 0.4, z, { n: 4, colors: [0xffffff, 0xff3f9a, 0xb52bff], speed: [1, 6], up: [8, 18], size: [0.3, 0.6], life: [0.3, 0.55], shape: 6, g: 12 }); G.fx.burst(x, 0.4, z, { n: 2, colors: [0xff3f9a, 0xb52bff], speed: [1, 5], up: [6, 13], size: [0.2, 0.4], life: [0.3, 0.6], shape: 2, g: 20 }); }
        if (this.inLine(h, h.r * h.scale * 0.5, s.x, s.z, s.a, s.L) && !this.dying && h.hurt(1, h.x - Math.cos(s.a), h.z + Math.sin(s.a))) { this.len = Math.min(this.cap, this.len + 0.8); this.say('+0.8 米', { color: '#ff4a5e' }); }
      }
      const b = s.t - 0.7; s.m.scale.set(b < 0 ? 0.12 + 0.5 * Math.max(0, 1 - s.t / 0.18) + Math.sin(s.t * 60) * 0.04 : 2.6 * this.gk * (1 - b / 0.22), 1, s.L); s.m.material.color.set(b < 0 ? 0xffb8f0 : 0xffffff);
      if (b > 0.22) { s.on = false; s.m.visible = false; }
    }
  }

  // —— 剑雨 ——
  planting(dt) {
    const G = this.G, h = G.hero, K = this.gk, n = [8, 11, 14][this.phase], t0 = this.W(0.95), life = this.W(1.05);
    if (this.st < t0 && Math.random() < dt * 30) { const a = rand(TAU), q = rand(3, 5) * K; G.fx.burst(this.x + Math.sin(a) * q, 0.5, this.z + Math.cos(a) * q, { n: 1, color: 0xff6a88, ang: a + Math.PI, spread: 0.1, speed: [6, 10], up: [5, 10], size: [0.25, 0.45], shape: 6, g: 0, life: [0.25, 0.4] }); }
    if (this.st < t0) this.turn(this.toHero(), 8, dt);
    if (this.st >= t0 && !this.planted) { this.planted = true; G.audio.play('slam'); G.audio.play('summon', { x: this.x }); G.view.shake(0.45); G.fx.ring(this.x, this.z, 11, { color: 0xff5a78, life: 0.6 }); G.fx.ring(this.x, this.z, 6, { color: 0xffffff, life: 0.4 }); G.fx.dust(this.x, 0.2, this.z, 14, 1.6); this.say('剑来。', { color: '#ffffff', size: 32 }); this.spin = rand(TAU); }
    while (this.planted && this.drops < n && this.st > t0 + 0.1 + this.drops * 0.085) {
      const i = this.drops++, a = this.spin + i * 2.4, r = i === 0 ? 0 : (2.6 + (i % 5) * 1.9 + rand(0.8)) * K, o = { x: h.x + h.vx * 0.25 + Math.sin(a) * r, z: h.z + h.vz * 0.25 + Math.cos(a) * r };
      G.world.clampIn(o, 1.5); this.warn('circle', o.x, o.z, { r: 1.75 * K, life }); this.rain.push({ x: o.x, z: o.z, life, hunt: this.hard > 0 && i % 3 === 0, t: 0, st: 0, y: 30, rot: rand(TAU), tx: rand(-0.16, 0.16), tz: rand(-0.16, 0.16), flash: 0, part: null });
    }
    if (this.st > t0 + n * 0.085 + 0.75) { G.fx.dust(this.x, 0.2, this.z, 8, 1); G.audio.play('swing', { len: 5, pitch: 0.8, x: this.x }); this.set('rest'); }
  }
  /** st: 0 预警/坠落 1 插地（可斩断） 2 飞回接到他的剑上 3 拔地而起扎向主角（后面几站才有） */
  updateRain(dt) {
    const G = this.G, h = G.hero;
    for (let i = this.rain.length - 1; i >= 0; i--) {
      const s = this.rain[i]; if (!s) continue; s.t += dt; s.flash = Math.max(0, s.flash - dt * 4);
      if (s.st === 0) {
        s.y = 26 * (1 - clamp((s.t - s.life + 0.26) / 0.26, 0, 1));
        if (s.t >= s.life) {
          s.st = 1; s.t = 0; s.y = -0.25; s.flash = 1; G.audio.play('thud', { x: s.x }); G.view.shake(0.12);
          G.fx.burst(s.x, 0.3, s.z, { n: 6, color: 0xffa0b4, speed: [3, 8], up: [3, 8], size: [0.16, 0.34], shape: 6 }); G.fx.ring(s.x, s.z, 2.6, { color: 0xffb0c0, life: 0.3 }); G.fx.dust(s.x, 0.2, s.z, 3, 0.6);
          if (this.strikeHero(s.x, s.z, 1.45 * this.gk, 1)) { this.len = Math.min(this.cap, this.len + 0.8); this.say('+0.8 米', { color: '#ff4a5e' }); }
          s.part = G.enemies.addTarget({ x: s.x, z: s.z, r: 0.75 * this.gk, h: 2.4 * this.gk, alive: true, noAim: true, growMul: 1.6, ultMul: 1, takeHit: (hit) => { this.snap(s, hit); return { killed: true }; } });
        }
      } else if (s.st === 1) {
        if (s.hunt && s.t > 0.9 && !this.dying) {
          s.hunt = false; s.st = 3; s.t = 0; G.enemies.removeTarget(s.part); s.part = null; s.a = angOf(h.x - s.x, h.z - s.z); s.L = Math.hypot(h.x - s.x, h.z - s.z) + 7 * this.gk; s.fx = s.x; s.fz = s.z; s.T = this.W(0.75); s.rot = s.a; this.warn('line', s.x, s.z, { len: s.L, ang: s.a, half: 0.9 * this.gk, life: s.T }); G.audio.play('emerge', { vol: 0.4, x: s.x });
        } else if (s.t > 5) { s.st = 2; s.t = 0; s.fx = s.x; s.fz = s.z; G.enemies.removeTarget(s.part); s.part = null; }
      } else if (s.st === 3) { // 悬起来瞄准，再贴地直插过去
        const u = clamp(s.t / s.T, 0, 1), f = clamp((s.t - s.T) / 0.2, 0, 1), was = s.f ?? 0; s.f = f; s.tx = -Math.PI / 2 * ease.outCubic(u); s.y = 1.1 * this.gk * ease.outCubic(u); s.x = s.fx + Math.sin(s.a) * s.L * f; s.z = s.fz + Math.cos(s.a) * s.L * f;
        if (f > 0 && !s.done) { const dx = h.x - s.fx, dz = h.z - s.fz, q = dx * Math.sin(s.a) + dz * Math.cos(s.a), w = Math.abs(dx * Math.cos(s.a) - dz * Math.sin(s.a)); if (q > was * s.L - 1 && q < f * s.L + 1 && w < 0.9 * this.gk + h.r * h.scale * 0.5) { s.done = true; h.hurt(1, s.x - Math.sin(s.a), s.z - Math.cos(s.a)); } G.fx.burst(s.x, 1, s.z, { n: 1, color: 0xff6a88, speed: [0, 1], up: [0, 1], size: [0.3, 0.6], shape: 6, g: 0, life: [0.15, 0.25] }); }
        if (f >= 1) { this.rain.splice(i, 1); G.fx.spark(s.x, 1, s.z, s.a, 0xffa0b4, 7); G.fx.dust(s.x, 0.2, s.z, 4, 0.7); G.audio.play('shard', { x: s.x }); }
      } else { // 没被斩断的剑会飞回去，接长他的剑
        const p = clamp(s.t / 0.55, 0, 1), k = ease.inCubic(p); s.x = s.fx + (this.x - s.fx) * k; s.z = s.fz + (this.z - s.fz) * k; s.y = Math.sin(p * Math.PI) * 3 + 1.6 * p; s.rot += dt * 16; s.k = 1 - 0.6 * p;
        if (p >= 1) { this.rain.splice(i, 1); this.len = Math.min(this.cap, this.len + 0.3 * this.gk); this.pulse = 0; G.fx.spark(this.x, 2.2, this.z, rand(TAU), 0xff6a88, 5); G.audio.play('shard', { x: this.x }); }
      }
    }
  }
  matrixOf(s) { return M.compose(P.set(s.x, s.y, s.z), Q.setFromEuler(E.set(s.tx, s.rot, s.tz, s.st === 3 ? 'YXZ' : 'XYZ')), SC.setScalar((s.k ?? 1) * 1.15 * this.gk)); }
  /** 斩断一柄飞剑 */
  snap(s, hit) {
    const G = this.G, i = this.rain.indexOf(s); if (i < 0) return; this.rain.splice(i, 1);
    if (s.part) { s.part.alive = false; G.enemies.removeTarget(s.part); }
    G.debris.cut(G.arch.get('saintsword'), this.matrixOf(s), { x: s.x, y: s.y + rand(0.8, 1.5), z: s.z }, { x: rand(-0.4, 0.4), y: 1, z: rand(-0.4, 0.4) }, { dir: hit?.dir, power: 1.1 });
    G.fx.spark(s.x, 1.2, s.z, hit?.dir ?? rand(TAU), 0xffd0d8, 8); G.pickups.drop(s.x, s.z, { coin: 1 });
  }

  // —— 换式：举剑向天，剑身暴涨 ——
  shift() {
    const G = this.G; this.phase++; this.plan = 0; this.openT = 0; this.clearWarns(); for (const s of this.scars) { s.on = false; s.m.visible = false; } this.trail.clear(); this.set('shift'); this.y = 0;
    for (let i = this.rain.length - 1; i >= 0; i--) if (this.rain[i].st !== 1) this.rain.splice(i, 1);
    G.time.slow(0.25, 0.5); G.view.shake(0.5); G.audio.play('roar', { x: this.x }); G.bus.emit('bossPhase', { boss: this, phase: this.phase });
    if (this.phase === 2 && this.hat.visible) { // 斗笠被斩落，露出真容
      this.hat.updateWorldMatrix(true, false); this.hat.visible = false; this.knot.visible = true;
      this.hat.getWorldPosition(P); G.debris.cut(G.arch.get('sainthat'), this.hat.matrixWorld, { x: P.x, y: P.y, z: P.z }, { x: 1, y: 0.25, z: 0.3 }, { dir: this.toHero() + 2, power: 1.7, life: 2 }); G.fx.spark(P.x, P.y, P.z, rand(TAU), 0xffffff, 12); G.audio.play('slice', { n: 4, tip: true });
    }
    G.pickups.drop(this.x, this.z, { coin: 14, heart: this.phase === 1 ? 1 : 0 });
  }
  shifting(dt) {
    const G = this.G, h = G.hero; this.turn(this.toHero(), 6, dt);
    if (this.st < 0.75 && Math.random() < dt * 70) { const a = rand(TAU), r = rand(3, 7); G.fx.burst(this.x + Math.sin(a) * r, 0.4, this.z + Math.cos(a) * r, { n: 1, color: 0xff5a88, ang: a + Math.PI, spread: 0.1, speed: [8, 14], up: [2, 6], size: [0.2, 0.4], shape: 6, g: 0, life: [0.25, 0.4] }); }
    this.at(0.75, () => {
      this.len = clamp(this.len + 3.5 * this.gk, Math.max([0, 8, 12][this.phase] * this.gk, G.sword.len * [0, 0.45, 0.62][this.phase]), this.cap); this.lenV = 40; this.pulse = 0;
      G.view.shake(0.8); G.view.zoomPunch(0.1); G.time.slow(0.3, 0.3); G.audio.play('explode', { x: this.x }); G.audio.play('tierUp', { tier: this.phase + 2 });
      G.fx.ring(this.x, this.z, 15, { color: 0xff3f70, life: 0.6, width: 0.5 }); G.fx.ring(this.x, this.z, 9, { color: 0xffffff, life: 0.45 }); G.fx.dust(this.x, 0.2, this.z, 26, 4);
      G.fx.burst(this.x, 2.5, this.z, { n: 36, colors: [0xffffff, 0xff5a88, 0xb52bff], speed: [6, 18], up: [6, 18], size: [0.2, 0.5], shape: 6, g: 6 });
      this.say(`${fmtLen(this.len)} 米！`, { size: 40, color: '#ff5a78', pop: 2.2, life: 1.4 });
      const d = this.distHero() || 1, a = this.toHero(); if (d < 13 * this.gk) { h.vx += Math.sin(a) * 20; h.vz += Math.cos(a) * 20; h.iframe = Math.max(h.iframe, 0.5); }
    });
    if (this.st > 1.7) this.set('rest');
  }

  // ———————————— 姿态 ————————————
  pose(dt) {
    const G = this.G, st = this.dying ? 'dying' : this.state, c = this.c, K = this.gk, L = this.shown / K, sub = Math.min(dt, 0.033);
    this.lenV += ((this.len - this.shown) * 170 - this.lenV * 15) * sub; this.shown = clamp(this.shown + this.lenV * sub, 0.8, this.cap + 4);
    const drag = (y) => Math.asin(clamp((y * S - 0.12) / L, 0, 0.75)); // 剑尖蹭地的俯角
    // 目标姿态：hip 重心 lean 前倾 tw 扭身 roll 侧倾 head 点头 | la 剑相对朝向 sp 剑俯角 sy 剑柄高 so 剑柄离身 | bx,bz 整体偏移
    let hip = -0.12, lean = 0.14, tw = 0.28, roll = 0, head = 0, la = 2.3, sy = 1.55, so = 0.8, sp, k = 11, bz = 0, bx = 0, direct = false, kL = 0, kR = 0;
    switch (st) {
      case 'intro': la = 0; sp = Math.PI / 2; sy = 2.7; so = 1; bz = this.lift > 0.05 ? 0.85 : 0; hip = this.lift > 5 ? 0 : this.st < 1.2 ? -0.4 : this.st < 1.65 ? 0 : -0.25; lean = this.lift > 5 ? -0.2 : 0.05; tw = 0; k = 14; if (this.st > 2.05) { sp = undefined; la = 2.3; sy = 1.55; so = 0.8; k = 9; } break;
      case 'wind': la = angDiff(this.ang, this.aim - this.side * this.half) - this.side * 0.12; sp = -0.16; sy = 1.75; so = 0.85; tw = -this.side * 0.75; hip = -0.3; lean = 0.12; k = 15; break;
      case 'slash': la = angDiff(this.ang, this.sa); sp = 0.05; sy = 1.35; so = 0.95; direct = true; tw = clamp(la * 0.42, -0.8, 0.8); hip = -0.34; lean = 0.32; k = 30; break;
      case 'iaiWind': la = -2.5; sp = 0.1; sy = 1.25; so = 0.62; tw = -0.7; hip = -0.6; lean = 0.55; k = 14; bx = Math.sin(this.t * 60) * 0.025; break;
      case 'iai': la = 1.35; sp = 0; sy = 1.35; so = 1; tw = 0.7; hip = -0.55; lean = 0.85; k = 40; break;
      case 'iaiEnd': la = 1.6; sp = 0.08; sy = 1.5; so = 0.95; tw = 0.6; hip = -0.4; lean = 0.25; k = 12; break;
      case 'plant': la = 0; so = 1; if (!this.planted) { sp = -1.3; sy = 3; hip = 0.05; lean = -0.2; } else { sp = Math.PI / 2; sy = 2.1; hip = -0.35; lean = 0.3; head = 0.1; k = 34; } tw = 0; break;
      case 'stagger': la = 0.9; sy = 1.15; so = 0.95; tw = 0.4 + Math.sin(this.t * 9) * 0.12; hip = -0.42; lean = -0.32; roll = Math.sin(this.t * 7) * 0.1; head = -0.25; k = 13; break;
      case 'ouch': la = 1.5; sy = 0.9; so = 1; tw = -0.5; hip = -0.75; lean = 0.6; roll = Math.sin(this.t * 38) * 0.06; head = 0.3; k = 18; break;
      case 'hop': hip = -0.25; lean = -0.1; break;
      case 'shift': la = 0; so = 0.75; sp = -1.38; sy = 2.85; tw = 0; hip = this.st < 0.75 ? -0.4 : 0.06; lean = this.st < 0.75 ? 0.18 : -0.2; head = -0.3; k = 12; bx = this.st < 0.75 ? Math.sin(this.t * 55) * 0.03 : 0; break;
      case 'dying': hip = -0.62; lean = 0.42; tw = 0; roll = Math.sin(this.t * 31) * 0.018; bx = Math.sin(this.t * 43) * 0.03; head = 0.22 + Math.sin(this.t * 5) * 0.05; kL = -0.9; kR = 1.25; k = 10; break;
    }
    sp ??= drag(sy);
    for (const [n, v] of [['hip', hip], ['lean', lean], ['tw', tw], ['roll', roll], ['head', head], ['sp', sp], ['sy', sy], ['so', so], ['bz', bz]]) c[n] = damp(c[n], v, k, dt);
    c.la = direct ? la : dampAng(c.la, la, k, dt); c.bx = bx;
    if (this.dying) { this.y = damp(this.y, 0, 14, dt); this.turn(this.toHero(), 9, dt); this.lift = 0; this.updateScars(dt); }

    // 身体
    const { body, legs, rig } = this, run = clamp(this.spd / 7, 0, 1); this.walk += dt * (3 + this.spd * 1.1);
    const hy = 1.25 + c.hip + Math.abs(Math.sin(this.walk)) * 0.07 * run + Math.sin(this.t * 2.6) * 0.02;
    rig.position.set(c.bx, this.lift, c.bz);
    body.position.set(0, hy, 0); body.rotation.set(c.lean, c.tw, c.roll, 'YXZ');
    this.head.rotation.set(c.head - c.lean * 0.55, -c.tw * 0.75, 0, 'YXZ');
    const sw = Math.sin(this.walk) * 0.6 * run, kl = kL ? damp(legs[0].rotation.x, kL, 9, dt) : -0.25 * (c.hip < -0.25 ? 1.6 : 1) - sw, kr = kR ? damp(legs[1].rotation.x, kR, 9, dt) : 0.25 * (c.hip < -0.25 ? 1.6 : 1) + sw;
    legs[0].position.set(-0.32, hy, 0); legs[1].position.set(0.32, hy, 0); legs[0].rotation.x = kl; legs[1].rotation.x = kr;
    const ls = clamp(hy / 1.25, 0.4, 1.1); legs[0].scale.y = ls / Math.max(0.62, Math.cos(kl)); legs[1].scale.y = kR ? 0.75 : ls / Math.max(0.62, Math.cos(kr));
    this.tail.rotation.set(-0.5 - run * 0.5 + Math.sin(this.t * 4) * 0.08, Math.sin(this.t * 2.2) * 0.2, 0);
    // 眼神与气焰：阶段越高越亮
    this.glow.color.copy(this.eyeC.set(this.phase === 0 ? 0x2a1840 : this.phase === 1 ? 0xff3355 : 0xffd23a)); if (st === 'intro' && this.st > 1.3 && this.st < 1.7) this.glow.color.set(0xff3355);
    if (this.phase > 0 && !this.dying && Math.random() < dt * 14 * this.phase) G.fx.burst(this.x, 1.5 + this.y, this.z, { n: 1, color: this.phase > 1 ? 0xffa51f : 0xff3f70, r: 1.3 * K, speed: [0, 0.6], up: [6, 11], size: [0.2, 0.4], shape: 6, g: -4, life: [0.3, 0.55] });
    // 披风
    const vf = this.vx * Math.sin(this.ang) + this.vz * Math.cos(this.ang), vs = this.vx * Math.cos(this.ang) - this.vz * Math.sin(this.ang);
    this.cloak.update(dt, this.t, clamp((st === 'iai' ? 3.2 : 0.25 + this.spd * 0.1 * (vf < -0.5 ? -0.2 : 1)) + (this.lift > 5 ? -0.5 : 0), -0.6, 3.2), clamp(-vs * 0.07, -0.7, 0.7), this.lift > 4 ? 2.4 : st === 'shift' ? 0.7 + Math.sin(this.t * 12) * 0.25 : 0, (0.06 - hy - this.lift) + 0.02);

    // 剑与双手
    const a = c.la, b = this.blade, u = b.mat.uniforms, vis = st !== 'dying'; b.group.visible = vis; this.stub.visible = !vis; this.sa = this.ang + c.la;
    const drop = st === 'intro' ? 26 * (1 - ease.inQuad(clamp(this.st / 0.42, 0, 1))) : 0, hx = Math.sin(a) * c.so, hz = Math.cos(a) * c.so;
    b.group.position.set(hx * S, c.sy * S + drop, hz * S); b.group.rotation.set(c.sp, a, 0);
    this.bend = damp(this.bend, st === 'slash' ? -this.side * 0.16 * L * (1 - clamp(this.st / this.dur, 0, 1)) : 0, 18, dt);
    if (vis) b.shape(L, 1, this.bend);
    this.pulse += dt * 3; this.heat = Math.max(0, this.heat - dt * 1.6); u.uPulse.value = this.pulse; u.uHeat.value = this.heat * 0.8; u.uFlash.value = st === 'shift' ? 0.25 + 0.25 * Math.sin(this.t * 30) : 0; u.uTime.value = this.t; u.uTip.value = 0.82;
    body.updateMatrix();
    for (let i = 0; i < 2; i++) {
      const q = i ? 1 : -1, sh = A[i].set(q * 0.66, 1.0, 0.05).applyMatrix4(body.matrix); let x, y, z;
      if (!vis) { if (i) { x = 0.72; y = 2.3; z = 0.68; } else { x = -0.6; y = 0.72; z = 0.78; } } // 一手拄断剑，一手撑膝
      else if (st === 'intro' && this.lift > 1) { x = -q * 0.34; y = hy + 0.72 + i * 0.12; z = 0.62; } // 抱臂
      else if (st === 'stagger' && i === 0) { x = -0.95; y = 1.1 + Math.sin(this.t * 9) * 0.15; z = -0.1; }
      else { const g = i ? 0.12 : 0.62 * this.blade.hilt.scale.x, cp = Math.cos(c.sp); x = hx - Math.sin(a) * cp * g; y = c.sy + Math.sin(c.sp) * g; z = hz - Math.cos(a) * cp * g; }
      this.hands[i].position.set(x, y, z); limb(this.arms[i], sh, x, y, z);
    }
    this.trail.update(dt); this.updateChunks(dt);
    // 飞剑实例
    this.batch.begin(); for (const s of this.rain) if (s.st || s.t > 0.7) this.batch.push(this.matrixOf(s), null, Math.max(s.flash, s.st === 1 && s.t > 4 && Math.sin(s.t * 26) > 0 ? 0.5 : 0)); this.batch.end();
  }
  updateChunks(dt) {
    for (const c of this.chunks) {
      if (!c.m.visible) continue; c.t += dt;
      if (!c.stuck) { c.vy -= 26 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; c.rx += dt * 15; if (c.y < 0.2 && c.vy < 0) { c.stuck = true; c.y = c.len * 0.55; c.rx = Math.PI + rand(-0.4, 0.4); this.G.audio.play('thud', { x: c.x }); this.G.fx.dust(c.x, 0.2, c.z, 6, 0.6); this.G.fx.ring(c.x, c.z, 2.4, { life: 0.3 }); } }
      c.m.position.set(c.x, c.y, c.z); c.m.rotation.set(c.rx, c.ry, 0);
      if (c.t > 4) { c.m.visible = false; this.G.fx.puff(c.x, c.y * 0.5, c.z, 5, 0xffb0c0, 0.7); }
    }
  }

  // ———————————— 破绽 ————————————
  onChoke() { const G = this.G; this.say('剑……别来！', { color: '#ffffff', size: 30 }); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; G.fx.burst(this.x + Math.sin(a), 5 * this.gk, this.z + Math.cos(a), { n: 3, colors: [0xffffff, 0xff6a88], speed: [2, 6], up: [-6, 0], size: [0.3, 0.6], shape: 6, g: 20 }); } G.audio.play('swordclash', { x: this.x }); this.expose(2.2); this.set('stagger'); }
  /** 依次扯掉披风、右肩甲、斗笠（没了就揪发髻）、左肩甲 */
  onTear() {
    const n = this.tears - 1; if (n === 0) this.cloak.mesh.visible = false; if (n === 2) { if (this.hat.visible) { this.hat.visible = false; this.knot.visible = true; } else this.knot.visible = this.tail.visible = false; }
    this.say(['我的披风……', '甲碎了。', '头顶一凉。', '好狠。'][n % 4], { color: '#ffffff', size: 28, life: 1.4 }); this.trail.clear(); this.set('ouch');
  }

  // ———————————— 收场 ————————————
  onDefeat() {
    const G = this.G; for (const s of [...this.rain]) s.st === 1 ? this.snap(s) : this.rain.splice(this.rain.indexOf(s), 1);
    this.trail.clear(); this.state = 'dying'; for (const s of this.scars) { s.on = false; s.m.visible = false; }
    this.fling(this.sa, HAND * this.gk + this.shown * 0.6, clamp(this.shown * 0.4, 1.5, 5)); G.fx.spark(this.x, 2, this.z, rand(TAU), 0xffffff, 16); G.audio.play('swordclash', { x: this.x });
    this.say('好剑……', { color: '#ffffff', size: 34, life: 1.6 });
  }
  onFinish() { this.G.splits.cut(this.group, { x: this.x, y: 0, z: this.z }, { x: 1, y: rand(-0.1, 0.1), z: 0 }, { cut: 0xff7a92, gap: 2.2, tilt: 0.55, life: 3 }); }
  dispose() {
    if (!this.alive) return; const sc = this.G.view.scene;
    for (const s of this.rain) if (s.part) this.G.enemies.removeTarget(s.part); this.rain.length = 0;
    this.trail.dispose(); this.blade.dispose(); this.batch.dispose(); for (const c of this.chunks) sc.remove(c.m); for (const s of this.scars) { sc.remove(s.m); s.m.material.dispose(); }
    super.dispose();
  }
}
const A = [new THREE.Vector3(), new THREE.Vector3()];
