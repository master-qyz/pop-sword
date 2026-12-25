// 无锋剑圣：四招，一招一种红：直条是居合，往旁边让一步；叉是跃斩，站到空格里；圆是回旋，退出去；一个接一个落下来的圆是剑雨，别停脚。
// 半血被打趴之前剑短，爬起来以后剑长一截、连着出招。
import * as THREE from 'three';
import { Boss } from './base.js';
import { merge, sph, cone, cyl, rbox, tor, dome, lathe, ext, cap } from '../../render/geo.js';
import { toonMesh, toonMat, outlineMat } from '../../render/toon.js';
import { ArcTrail } from '../../render/fx.js';
import { SwordMesh } from '../../play/swordmesh.js';
import { every, prop } from '../enemies/kit.js';
import { TAU, angOf, clamp, damp, dampAng, ease, rand, randSign } from '../../core/util.js';

const INDIGO = 0x2b2566, INDIGO2 = 0x5550c4, SASH = 0x12b5a6, RED = 0xff3355, GOLD = 0xffc53a, STRAW = 0xe09a34, WHITE = 0xfaf6ff, SKIN = 0xf3c79c, INK = 0x24123f, STEEL = 0x3a3466;
const S = 1.45;                       // 模型整体放大
const HAND = 1.1;                     // 剑身起点离身体中心
const TOP = 2.72 * S;                 // 入场时站在剑柄上的高度
const IAI = 1.2, CROSS = 1;           // 居合、十字的半宽
const SPAN = 8.5;                     // 十字每条从中心往外多远
const LEN = [4.2, 6.2];               // 趴下之前、之后的剑长
const UP = new THREE.Vector3(0, 1, 0), V = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler();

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
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.userData.own = true; this.mesh.castShadow = true; this.mesh.frustumCulled = false;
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
  { g: tor(0.99, 0.035, 5, 22), c: 0xb8702a, p: [0, 0.275, 0], r: [Math.PI / 2, 0, 0] }, { g: tor(0.53, 0.075, 6, 18), c: SASH, p: [0, 0.5, 0], r: [Math.PI / 2, 0, 0] },
  ...Array.from({ length: 10 }, (_, i) => { const a = i / 10 * TAU; return { g: rbox(0.035, 0.03, 0.92, 0.01, 1), c: 0xc07c2c, p: [Math.sin(a) * 0.94, 0.295, Math.cos(a) * 0.94], r: [0.5, a, 0] }; }).map((q) => ({ ...q, r: rotOut(q.r[1], 0.5) })),
  { g: sph(0.13, 10, 8), c: SASH, p: [0, 0.82, 0] },
  { g: rbox(0.2, 0.42, 0.03, 0.01, 1), c: WHITE, p: [-0.62, -0.2, 1.17], r: [0, -0.48, 0.06] }, { g: rbox(0.07, 0.24, 0.05, 0.01, 1), c: SASH, p: [-0.625, -0.18, 1.18], r: [0, -0.48, 0.06] },
]);
/** 先绕 X 下倾再绕 Y 旋到方位角（merge 用 XYZ 欧拉角） */
function rotOut(a, tilt) { E.setFromQuaternion(Q.setFromAxisAngle(UP, a).multiply(new THREE.Quaternion().setFromAxisAngle(V.set(1, 0, 0), tilt)), 'XYZ'); return [E.x, E.y, E.z]; }

const torsoGeo = () => merge([
  { g: rbox(1.18, 1.3, 0.84, 0.32), c: INDIGO, ct: INDIGO2, p: [0, 0.62, 0] },
  { g: rbox(0.2, 1.05, 0.12, 0.05, 2), c: WHITE, p: [-0.17, 0.78, 0.4], r: [-0.06, 0, -0.42] }, { g: rbox(0.2, 1.05, 0.12, 0.05, 2), c: WHITE, p: [0.17, 0.78, 0.41], r: [-0.06, 0, 0.42] },
  { g: tor(0.55, 0.16, 8, 20), c: SASH, p: [0, 0.1, 0], r: [Math.PI / 2, 0, 0], s: [1, 0.78, 1] },
  { g: rbox(0.34, 0.3, 0.2, 0.08, 2), c: GOLD, p: [0, 0.12, 0.5] }, { g: rbox(0.18, 0.75, 0.07, 0.03, 2), c: SASH, p: [0.3, -0.28, 0.5], r: [-0.14, 0, 0.16] }, { g: rbox(0.16, 0.6, 0.07, 0.03, 2), c: 0x0d8f88, p: [0.48, -0.22, 0.45], r: [-0.14, 0, 0.3] },
  { g: dome(0.5, 14, 6), c: STEEL, ct: 0x7a72d8, p: [-0.7, 0.98, 0], r: [0, 0, 0.42], s: [1, 0.8, 1.05] }, { g: dome(0.5, 14, 6), c: STEEL, ct: 0x7a72d8, p: [0.7, 0.98, 0], r: [0, 0, -0.42], s: [1, 0.8, 1.05] },
  { g: tor(0.49, 0.055, 6, 18), c: GOLD, p: [-0.7, 0.98, 0], r: [Math.PI / 2, 0.42, 0], s: [1, 1.05, 1] }, { g: tor(0.49, 0.055, 6, 18), c: GOLD, p: [0.7, 0.98, 0], r: [Math.PI / 2, -0.42, 0], s: [1, 1.05, 1] },
  { g: tor(0.4, 0.17, 8, 18), c: SASH, ct: 0x6ff0dc, p: [0, 1.28, 0.02], r: [Math.PI / 2, 0, 0], s: [1.05, 0.95, 1] },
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
const daze = () => merge([-1, 1].flatMap((q) => [0.8, -0.8].map((r) => ({ g: rbox(0.3, 0.085, 0.08, 0.03, 1), c: INK, p: [q * 0.21, 0.02, 0.5], r: [0, q * 0.35, r] })))); // 趴下时的叉叉眼
const eyeGeo = () => merge([-1, 1].map((q) => ({ g: cap(0.055, 0.12, 3, 8), p: [q * 0.19, 0.03, 0.5], r: [0, 0, -q * 1.75] })));
const tailGeo = () => merge([ // 白发马尾，向 -Z 甩
  { g: tor(0.15, 0.07, 6, 12), c: SASH, p: [0, 0, -0.06] }, { g: sph(0.25, 10, 8), c: 0xe4def8, ct: WHITE, p: [0, 0, -0.24] },
  { g: sph(0.24, 10, 8), c: 0xe4def8, ct: WHITE, p: [0, -0.1, -0.52], s: [0.9, 0.85, 1.2] }, { g: cone(0.21, 0.7, 9), c: WHITE, p: [0, -0.24, -0.92], r: [-Math.PI / 2 - 0.35, 0, 0] },
]);
const knotGeo = () => merge([ // 斗笠下面的朝天髻，斗笠没了才露出来
  { g: dome(0.56, 16, 6, 0.4), c: 0xe4def8, ct: WHITE, p: [0, 0.03, -0.03] }, { g: tor(0.17, 0.075, 6, 14), c: SASH, p: [0, 0.6, -0.14], r: [Math.PI / 2 - 0.4, 0, 0] }, { g: sph(0.27, 12, 9), c: 0xd9d2f4, ct: WHITE, p: [0, 0.82, -0.24], s: [1, 0.85, 1] },
  { g: cone(0.13, 0.55, 7), c: WHITE, p: [0.1, 1.1, -0.5], r: [-1.0, 0, -0.25] }, { g: cone(0.12, 0.5, 7), c: 0xe4def8, p: [-0.14, 1.02, -0.52], r: [-1.2, 0, 0.35] }, { g: cyl(0.025, 0.025, 0.95, 6), c: GOLD, p: [0, 0.84, -0.22], r: [0, 0.3, Math.PI / 2 - 0.15] },
  ...[-0.34, 0, 0.36].map((x, i) => ({ g: cone(0.11, 0.42, 6), c: 0xe4def8, ct: WHITE, p: [x, 0.36, 0.42], r: [2.5, 0, -x * 1.2 + (i === 1 ? 0.2 : 0)] })),
]);
const legGeo = () => merge([
  { g: cyl(0.36, 0.56, 0.95, 12), c: 0x1f1b4c, ct: 0x463f9c, p: [0, -0.52, 0] }, { g: tor(0.54, 0.05, 6, 16), c: SASH, p: [0, -0.97, 0], r: [Math.PI / 2, 0, 0] },
  { g: rbox(0.44, 0.26, 0.74, 0.11), c: WHITE, p: [0, -1.1, 0.12] }, { g: rbox(0.5, 0.1, 0.84, 0.04, 2), c: 0x8a4b2b, p: [0, -1.2, 0.12] },
]);
const sleeveGeo = () => merge([{ g: cyl(0.45, 0.27, 0.86, 12), c: INDIGO, ct: INDIGO2, p: [0, 0.42, 0] }, { g: tor(0.44, 0.06, 6, 16), c: SASH, p: [0, 0.84, 0], r: [Math.PI / 2, 0, 0] }]);
const handGeo = () => merge([{ g: sph(0.23, 10, 8), c: SKIN }, { g: cyl(0.2, 0.22, 0.18, 10), c: WHITE, p: [0, -0.16, 0] }]);
/** 剑尖朝下插在 y=0；剑雨、跪地横架和掉在一边的那把都用它 */
const bladeDown = (l, w) => [
  { g: ext([[-w, 0.1], [0, -w * 0.9], [w, 0.1], [w, l], [-w, l]], 0.14, 0.02), c: STEEL, ct: 0x5a50a8 }, { g: ext([[-w * 1.12, 0.1], [-w * 0.72, -0.05], [-w * 0.72, l], [-w * 1.12, l]], 0.1), c: RED }, { g: ext([[w * 0.72, -0.05], [w * 1.12, 0.1], [w * 1.12, l], [w * 0.72, l]], 0.1), c: RED },
  { g: rbox(w * 4.6, 0.2, 0.3, 0.09), c: GOLD, p: [0, l + 0.06, 0] }, { g: cyl(0.09, 0.1, 0.62, 8), c: 0xb8243e, p: [0, l + 0.45, 0] }, { g: sph(0.16, 10, 8), c: GOLD, p: [0, l + 0.82, 0] },
];
const looseGeo = () => { const g = merge(bladeDown(3.1, 0.34)); g.translate(0, -1.75, 0); g.rotateZ(Math.PI / 2); g.attributes.aSmooth.applyMatrix4(new THREE.Matrix4().makeRotationZ(Math.PI / 2)); return g; }; // 横过来，正中在原点
const SKIN_SWORD = {
  id: 'blunt', width: 1.9, tip: 1.5, thick: 0.4, tipShape: (k) => (k >= 1 ? 0 : 1 - 0.3 * k * k),
  hilt: () => merge([
    { g: cyl(0.075, 0.085, 0.78, 8), c: 0xb8243e, p: [0, 0, -0.42], r: [Math.PI / 2, 0, 0] }, ...[-0.2, -0.42, -0.64].map((z) => ({ g: tor(0.085, 0.022, 5, 10), c: INK, p: [0, 0, z] })),
    { g: cyl(0.36, 0.36, 0.09, 14), c: GOLD, r: [Math.PI / 2, 0, 0] }, { g: tor(0.36, 0.05, 6, 16), c: 0xe88a1a }, { g: rbox(0.3, 0.18, 0.2, 0.05), c: STEEL, p: [0, 0, 0.1] },
    { g: sph(0.12, 10, 8), c: GOLD, p: [0, 0, -0.84] }, { g: cone(0.09, 0.32, 7), c: RED, p: [0, -0.18, -0.88] },
  ]),
  colors: () => ({ edge: 0xff6a80, face: 0x4c4390, dark: 0x2a2358, glow: 0xffd0d8 }),
};
const slitGeo = () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, -1, 0, 0.12, 1, 0, 0.12, -1, 0, 0.88, 1, 0, 0.88, 0, 0, 1], 3)); g.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4]); return g; };

const define = (G) => { if (!G.arch.has('saintsword')) { G.arch.define('sainthat', hatGeo, { max: 4, cut: 0xffe9a8 }); G.arch.define('saintsword', () => merge(bladeDown(2.1, 0.3)), { max: 40, cut: 0xffc0cc }); } };
// 出招次序固定，看两轮就背得下来。前一套是趴下之前（后几站直接从第二套打起），带 2 的连着来两下
const SEQ = [['iai', 'cross', 'rain', 'iai', 'spin'], ['iai2', 'spin', 'cross2', 'rain', 'iai']];

export class SwordSaint extends Boss {
  /** 预热：警告期间每帧拼一个部件，避免登场那一帧卡顿。全部备好返回 true */
  static prewarm(G) {
    for (const f of [headGeo, torsoGeo, tailGeo, knotGeo, eyeGeo, daze, legGeo, sleeveGeo, handGeo, looseGeo]) if (!CACHE.has(f)) { once(f); return false; }
    define(G); for (const k of ['sainthat', 'saintsword']) if (!G.arch.live.has(k)) { G.arch.get(k); return false; }
    return true;
  }
  constructor(G, x, z) {
    super(G, x, z, { id: 'swordsaint', name: '无锋剑圣', hp: 4600, color: 0x8a80e8, cut: 0xff7a92, from: 1, scaled: true });
    define(G); const mk = (geo, mat = this.mat) => toonMesh(geo, { mat }), skin = toonMat(); // 脸单用一份材质：全身闪白时表情还得看得清
    this.rig = new THREE.Group(); this.rig.scale.setScalar(S); this.rig.rotation.order = 'YXZ'; this.group.add(this.rig);
    this.body = new THREE.Group(); this.head = new THREE.Group(); this.head.position.set(0, 1.68, 0.08); this.head.scale.setScalar(1.17);
    this.hat = mk(G.arch.get('sainthat').geo); this.hat.scale.setScalar(0.78); this.knot = mk(once(knotGeo)); this.knot.visible = false;
    this.tail = mk(once(tailGeo)); this.tail.position.set(0, 0.12, -0.5);
    this.glow = new THREE.MeshBasicMaterial({ color: 0x2a1840 }); this.eyes = new THREE.Mesh(once(eyeGeo), this.glow); this.daze = mk(once(daze), skin);
    this.head.add(mk(once(headGeo), skin), this.eyes, this.daze, this.hat, this.knot, this.tail);
    this.cloak = new Cloak({ r0: 0.62, r1: 1.3, y0: 1.2, len: 2.05, c0: 0x1cc9b6, c1: 0x0b5f78, hem: GOLD, from: this.mat });
    this.torso = mk(once(torsoGeo)); this.body.add(this.torso, this.head, this.cloak.mesh);
    this.sites = [0.85, -0.85].map((q) => { const at = new THREE.Object3D(); at.position.set(q, 1.35, 0.1); this.body.add(at); return { at, mesh: this.torso, c: [q * 1.02, 1.32, 0.12], r: 0.5, color: 0xffd0a0, deep: 0x8a3a5a, chunk: 0x1cc9b6 }; }); // 先缺右肩甲，再缺左肩甲
    const lg = once(legGeo), sg = once(sleeveGeo), hg = once(handGeo); this.legs = [mk(lg), mk(lg)]; this.arms = [mk(sg), mk(sg)]; this.hands = [mk(hg), mk(hg)]; this.rig.add(this.body, ...this.legs, ...this.arms, ...this.hands);
    this.loose = mk(once(looseGeo)); this.loose.scale.setScalar(S); this.loose.rotation.order = 'YXZ'; this.loose.visible = false; this.group.add(this.loose);
    this.blade = new SwordMesh(this.group, SKIN_SWORD); this.trail = new ArcTrail(G.view.scene, { life: 0.2, max: 90 }); this.trail.mat.uniforms.uC.value.set(0xffa8ba); this.trail.mat.uniforms.uC2.value.set(0xff2f5f);
    const slit = once(slitGeo); this.slits = Array.from({ length: 4 }, () => { const m = new THREE.Mesh(slit, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, side: THREE.DoubleSide })); m.visible = false; m.renderOrder = 15; G.view.scene.add(m); return { m, t: 9, w: 1 }; });
    this.len = LEN[0]; this.shown = 2.4; this.lenV = 0; this.pulse = 9; this.woke = 0; this.lie = 0; this.lift = 30; this.sa = 0; this.walk = 0; this.vx = this.vz = this.spd = 0; this.side = 1;
    this.c = { hip: 0, lean: 0, tw: 0, roll: 0, head: 0, la: 0, sp: Math.PI / 2, sy: 2.7, so: 1.05, bz: 0 };
    this.size = 2.9; this.body0 = 2.1; this.core = this.part({ r: 1.45 * this.gk, h: 5.6 * this.gk }); this.ang = this.toHero();
  }
  /** 回旋够得着多远（米） */
  get reach() { return (HAND + this.len) * this.gk; }
  /** 招招都得靠脚躲，前摇压到八成就不能再短：最后两站的红条又长又宽，再快就来不及走出来了 */
  W(t) { return t * Math.max(this.windK, 0.8); }
  get lying() { return 3.6 * this.gk; }
  topAt(v) { return this.head.localToWorld(v.set(0, this.lie > 0.5 ? 0.9 : 1.5, 0)); }

  // ———————————— 出招 ————————————
  think(dt) {
    const G = this.G, h = G.hero, K = this.gk, fast = this.hasteK ** 0.25 * (1 + this.woke * 0.12), x0 = this.x, z0 = this.z;
    switch (this.state) {
      case 'intro': this.intro(); break;
      case 'rest': { // 横着踱步，留在主角的剑够得着的地方
        this.turn(this.toHero(), 7, dt); const d = this.distHero(), want = clamp(G.sword.reach * 0.6, 3.4 * K, 8 * K), far = d > want + 1.5 * K; this.push(this.toHero() + (far ? 0.35 : d < want - 1.5 * K ? 2.6 : 1.5) * this.side, (d > want + 6 * K ? 9 : far ? 5.5 : 2.6) * K, dt);
        if (this.st > (this.restT ?? 1) / fast) { const L = SEQ[Math.max(this.woke, Math.min(this.hard, 1))]; this.start(L[this.seq++ % L.length]); }
        break;
      }
      // 居合：压低身子攒一口气，红条画到哪就冲到哪；冲过头之后背对着人慢慢收刀
      case 'iaiWind': this.turn(this.aim, 20, dt); if (this.st >= this.wt) { this.set('iai'); this.hitDone = false; this.trail.clear(); G.audio.play('swing', { len: 10, pitch: 1.2 }); G.audio.play('dash', { x: this.x }); G.fx.dust(this.x, 0.2, this.z, 12, 1.2 * K, 0xffffff); G.view.push(this.aim, 1.2); } break;
      case 'iai': {
        const p = clamp(this.st / 0.15, 0, 1), f = this.from; this.x = f.x + (this.to.x - f.x) * p; this.z = f.z + (this.to.z - f.z) * p; this.trail.add(this.x, 0.5, this.z, this.x, 3.2 * K, this.z);
        if (!this.hitDone && this.inLine(h, h.r * h.scale * 0.5, f.x, f.z, this.aim, this.run * p, IAI * K)) this.hitDone = this.bite(this.x - Math.sin(this.aim) * 2, this.z - Math.cos(this.aim) * 2);
        if (p >= 1) { this.unbar(); this.slit(f.x, f.z, this.aim, this.run, 0.5 * K); this.mow((q) => this.inLine(q, q.r, f.x, f.z, this.aim, this.run, IAI * K), this.run + 2, this.aim); G.audio.play('slice', { n: 5, tip: true, x: this.x }); G.view.shake(0.25); this.set('sheath'); }
        break;
      }
      case 'sheath': if (this.more > 0 ? this.st > 0.28 : this.st > 1.05 / fast) { if (this.more-- > 0) this.iai(0.8); else this.rest(0.5); } break;
      // 十字：人踩在叉的一条腿上，叉心在他跟剑圣之间，往旁边让一步就出去了；剑圣跳起来劈到叉的正中，剑卡进地里拔半天
      case 'cross': {
        const T = this.wt, up = clamp((this.st - T + 0.5) / 0.5, 0, 1); this.turn(angOf(this.to.x - this.x, this.to.z - this.z), 12, dt); if (up > 0 && !this.hop) { this.hop = true; this.from = { x: this.x, z: this.z }; G.audio.play('bossjump', { x: this.x }); G.fx.dust(this.x, 0.2, this.z, 10, K); }
        if (up > 0) { this.x = this.from.x + (this.to.x - this.from.x) * up; this.z = this.from.z + (this.to.z - this.from.z) * up; this.y = Math.sin(up * Math.PI) * 4.2 * K; }
        if (this.st >= T) this.crossed(); break;
      }
      case 'stuck': if (this.more > 0 ? this.st > 0.4 : this.st > 1.3 / fast) { if (this.more-- > 0) this.cross(Math.PI / 4, 1.15); else this.rest(0.4); } break;
      // 回旋：剑横出去攒劲，圆有多大剑就有多长
      case 'spinWind': this.ang += dt * -1.2; if (this.st >= this.wt) { this.set('spin'); this.sa0 = this.ang; this.trail.clear(); G.audio.play('swing', { len: 8, pitch: 0.7, x: this.x }); G.audio.play('slam', { vol: 0.6 }); G.view.shake(0.4); this.strikeHero(this.x, this.z, this.spinR); this.mow(() => true, this.spinR, this.ang); G.fx.ring(this.x, this.z, this.spinR, { color: 0xffffff, life: 0.35 }); } break;
      case 'spin': { const p = clamp(this.st / 0.34, 0, 1), was = this.ang; this.ang = this.sa0 + TAU * 1.5 * (1 - (1 - p) ** 2); this.arc(was, this.ang); if (p >= 1) this.set('dizzy'); break; }
      case 'dizzy': if (this.st > 1.1 / fast) this.rest(0.5); break;
      // 剑雨：剑往地里一插，天上的剑追着人的脚后跟一把一把扎下来
      case 'plant': {
        const t0 = this.W(0.75), gap = 0.45 / fast, n = 5 + this.hard + this.woke; if (this.st < t0) this.turn(this.toHero(), 8, dt);
        if (this.st >= t0 && !this.planted) { this.planted = true; G.audio.play('slam'); G.audio.play('summon', { x: this.x }); G.view.shake(0.4); G.fx.ring(this.x, this.z, 5 * K, { color: 0xffffff, life: 0.4 }); G.fx.dust(this.x, 0.2, this.z, 12, 1.2 * K); }
        while (this.planted && this.drops < n && this.st > t0 + this.drops * gap) { this.drops++; this.drop(); }
        if (this.drops >= n && this.st > t0 + n * gap + this.W(1.1)) { if (this.missed && this.expose(1.8)) this.set('pant'); else this.rest(0.8); }
        break;
      }
      case 'pant': if (this.openT <= 0 && this.st > 0.4) this.rest(0.4); break; // 一剑没扎着，拄着剑喘
      case 'down': this.turn(1.05, 14, dt); break;
      case 'wake': // 撑地弹起来，剑噌地长出一截。离得远就往人这边落，不然半个身子在画面外头
        this.turn(this.toHero(), 8, dt); if (this.st < 0.4) { this.y = Math.sin(this.st / 0.4 * Math.PI) * 1.8 * K; if (this.distHero() > 7 * K) this.push(this.toHero(), 9 * K, dt); } else this.y = 0;
        if (this.st > 0.5 && this.len < LEN[1]) { this.len = LEN[1]; this.lenV = 30; this.pulse = 0; G.audio.play('tierUp', { tier: 4 }); G.view.shake(0.4); G.fx.ring(this.x, this.z, 6 * K, { color: 0xffffff, life: 0.4 }); }
        if (this.st > 1.3) this.rest(0.4); break;
    }
    this.x += this.vx * dt; this.z += this.vz * dt; const f = Math.exp(-7 * dt); this.vx *= f; this.vz *= f; if (this.state === 'rest') G.world.collide(this, K); else if (this.state !== 'intro') G.world.clampIn(this, 2.5);
    this.spd = damp(this.spd, Math.hypot(this.x - x0, this.z - z0) / Math.max(dt, 0.004), 14, dt); if (this.y < 1 && this.state !== 'intro' && this.state !== 'iai') this.shove(1.15 * K, dt);
    Object.assign(this.core, { x: this.x, z: this.z, r: (this.downed ? 2.4 : 1.45) * K, alive: this.y < 2.5 * K && (this.state !== 'intro' || this.st > 0.9) });
  }
  rest(t) { this.restT = t; this.y = 0; this.side = randSign(); this.set('rest'); }
  push(a, v, dt) { this.vx = damp(this.vx, Math.sin(a) * v, 14, dt); this.vz = damp(this.vz, Math.cos(a) * v, 14, dt); }
  start(m) {
    const G = this.G, two = m.endsWith('2'); this.stake(); this.more = two ? 1 : 0; if (two) m = m.slice(0, -1); if (m === 'spin' && this.distHero() > this.reach + 3 * this.gk) m = 'iai'; // 站那么远转圈给谁看
    if (m === 'iai') this.iai(0.95); else if (m === 'cross') this.cross(0, 1.4);
    else if (m === 'spin') { this.spinR = this.reach; this.wt = this.W(1.05); this.warn('circle', this.x, this.z, { r: this.spinR, life: this.wt }); this.set('spinWind'); G.audio.play('charge', { x: this.x }); }
    else { this.drops = 0; this.planted = false; this.set('plant'); G.audio.play('charge', { x: this.x }); }
  }
  iai(t) {
    const G = this.G, K = this.gk, a = this.toHero(), L = clamp(this.distHero() + 6 * K, 11 * K, 60); this.from = { x: this.x, z: this.z }; this.to = { x: this.x + Math.sin(a) * L, z: this.z + Math.cos(a) * L }; G.world.clampIn(this.to, 3);
    this.wt = this.W(t); this.run = Math.hypot(this.to.x - this.x, this.to.z - this.z); this.aim = angOf(this.to.x - this.x, this.to.z - this.z); this.bar('line', this.x, this.z, { len: this.run, ang: this.aim, half: IAI * K, life: this.wt }); this.set('iaiWind'); G.audio.play('charge', { x: this.x });
  }
  /** tilt 0 是斜叉，再来一下转成正十字：原先站的空格里正好有一道。叉心顺着离剑圣最近的那条腿挪开两步，别让人正好站在交点上 */
  cross(tilt, t) {
    const G = this.G, h = G.hero, K = this.gk, R = SPAN * K, q = Math.PI / 4 + tilt + Math.round((angOf(this.x - h.x, this.z - h.z) - Math.PI / 4 - tilt) / (Math.PI / 2)) * Math.PI / 2; this.to = { x: h.x + Math.sin(q) * 2.2 * K, z: h.z + Math.cos(q) * 2.2 * K }; G.world.clampIn(this.to, 3); this.wt = this.W(t); this.hop = false; this.arms4 = [Math.PI / 4 + tilt, -Math.PI / 4 + tilt];
    for (const a of this.arms4) this.warn('line', this.to.x - Math.sin(a) * R, this.to.z - Math.cos(a) * R, { len: R * 2, ang: a, half: CROSS * K, life: this.wt }); this.set('cross'); G.audio.play('charge', { x: this.x });
  }
  crossed() {
    const G = this.G, h = G.hero, K = this.gk, R = SPAN * K, { x, z } = this.to; this.x = x; this.z = z; this.y = 0; this.set('stuck'); G.audio.play('slam'); G.audio.play('slice', { n: 6, tip: true, x }); G.view.shake(0.6); G.fx.dust(x, 0.2, z, 16, 1.4 * K); let hit = false;
    for (const a of this.arms4) { const x0 = x - Math.sin(a) * R, z0 = z - Math.cos(a) * R; this.slit(x0, z0, a, R * 2, 0.6 * K); hit ||= this.inLine(h, h.r * h.scale * 0.5, x0, z0, a, R * 2, CROSS * K); this.mow((q) => this.inLine(q, q.r, x0, z0, a, R * 2, CROSS * K), R + 2, a); }
    if (hit) this.bite(x, z);
  }
  drop() {
    const G = this.G, h = G.hero, K = this.gk, o = { x: h.x + h.vx * 0.12, z: h.z + h.vz * 0.12 }, T = this.W(1.1), r = 1.75 * K; G.world.clampIn(o, 1); this.warn('circle', o.x, o.z, { r, life: T });
    const s = prop(G, 'saintsword', o.x, o.z, { ang: rand(TAU), scale: 1.25 * K, life: T + 1.1, y: 40 }); let down = false;
    every(G, () => {
      if (!G.shots.list.includes(s)) return true; s.y = s.t < T ? 24 * K * (1 - clamp((s.t - T + 0.24) / 0.24, 0, 1)) - 0.2 * K : -0.2 * K - Math.max(0, s.t - T - 0.8) * 14 * K; s.hidden = s.t < T - 0.24; if (s.t < T || down) return false;
      down = true; G.audio.play('thud', { x: o.x }); G.view.shake(0.14); G.fx.ring(o.x, o.z, r * 1.15, { color: 0xffffff, life: 0.25 }); G.fx.dust(o.x, 0.2, o.z, 4, 0.6 * K); this.strikeHero(o.x, o.z, r - 0.2 * K); return false;
    });
  }
  bite(x, z) { return this.G.hero.hurt(1, x, z, { iframe: 1.6 }); }
  /** q（半径 r）在不在从 (x,z) 朝 a 走 L 米、半宽 w 的条里 */
  inLine(q, r, x, z, a, L, w) { const dx = q.x - x, dz = q.z - z, f = dx * Math.sin(a) + dz * Math.cos(a); return f > -r && f < L + r && Math.abs(dx * Math.cos(a) - dz * Math.sin(a)) < w + r; }
  /** 沿途的树石一起削平，地标留给主角 */
  mow(test, R, dir) { const G = this.G; for (const p of G.world.near(this.x, this.z, R)) if (p.alive && !p.def.landmark && test(p)) G.world.cutProp(p, dir, { kind: 'blast', quiet: true }); }
  /** 刀过之后地上闪一道白口子 */
  slit(x, z, a, L, w) { const s = this.slits.find((q) => q.t > 0.3) ?? this.slits[0]; s.t = 0; s.w = w; s.m.visible = true; s.m.position.set(x, 0.16, z); s.m.rotation.y = a; s.m.scale.set(w, 1, L); }
  /** 剑从 a0 抡到 a1 的弧光 */
  arc(a0, a1) { const K = this.gk, R = this.reach, n = Math.max(1, Math.ceil(Math.abs(a1 - a0) / 0.1)), y = 1.5 * K; for (let i = 1; i <= n; i++) { const a = a0 + (a1 - a0) * i / n + this.c.la, s = Math.sin(a), c = Math.cos(a); this.trail.add(this.x + s * R * 0.35, y, this.z + c * R * 0.35, this.x + s * R, y * 0.6, this.z + c * R); } }

  /** 入场：一柄剑先从天而降，人再落在剑柄上，跳下拔剑 */
  intro() {
    const G = this.G, t = this.st, K = this.gk; this.ang = dampAng(this.ang, this.toHero(), 3, 0.016);
    this.at(0.36, () => { G.view.shake(0.6); G.audio.play('slam'); G.fx.ring(this.x, this.z, 7 * K, { color: 0xffffff, life: 0.5 }); G.fx.dust(this.x, 0.2, this.z, 20, 2 * K); });
    this.at(0.8, () => { G.view.shake(0.3); G.audio.play('thud', { x: this.x }); G.fx.dust(this.x, TOP * K, this.z, 8, 0.8 * K, 0xffffff); });
    this.at(1.7, () => { G.audio.play('swing', { len: 6, pitch: 0.7 }); G.view.shake(0.3); G.fx.ring(this.x, this.z, 5 * K, { color: 0xffffff }); G.fx.dust(this.x, 0.2, this.z, 12, 1.2 * K); this.pulse = 0; });
    this.lift = t < 0.4 ? 30 : t < 0.8 ? TOP + 24 * (1 - ease.inQuad((t - 0.4) / 0.4)) : t < 1.3 ? TOP : t < 1.65 ? TOP * (1 - ease.inQuad((t - 1.3) / 0.35)) + Math.sin((t - 1.3) / 0.35 * Math.PI) * 0.9 : 0; if (t > 2) { this.lift = 0; this.rest(0.7); }
  }
  /** 状态计时跨过 t 的那一帧执行一次 */
  at(t, f) { if (this.st >= t && !(this.done ??= new Set()).has(t)) { this.done.add(t); f(); } }
  set(s) { super.set(s); this.done?.clear(); }

  // ———————————— 趴下、起来、收场 ————————————
  onDown() { this.trail.clear(); this.vx = this.vz = 0; this.lift = 0; this.set('down'); this.G.audio.play('swordclash', { x: this.x }); }
  onWake() { this.woke = 1; this.seq = 0; this.set('wake'); this.G.audio.play('roar', { x: this.x }); }
  /** 挨过那一剑：披风扯没了，斗笠劈成两半，露出发髻和一双红眼 */
  onTear() {
    const G = this.G; if (!this.hat.visible) return; this.hat.updateWorldMatrix(true, false); this.hat.visible = this.cloak.mesh.visible = false; this.knot.visible = true;
    const p = this.hat.getWorldPosition(V); G.debris.cut(G.arch.get('sainthat'), this.hat.matrixWorld, { x: p.x, y: p.y, z: p.z }, { x: 1, y: 0.25, z: 0.3 }, { dir: this.toHero() + 2, power: 1.7, life: 2 });
  }
  /** 双膝跪地，把剑横过头顶来架：一剑下来连剑带人从正中分开 */
  onDefeat() { this.trail.clear(); this.set('dying'); this.lift = 0; this.vx = this.vz = 0; for (const s of this.slits) s.m.visible = false; this.G.audio.play('swordclash', { x: this.x }); }

  // ———————————— 姿态 ————————————
  pose(dt) {
    const G = this.G, st = this.state, c = this.c, K = this.gk, sub = Math.min(dt, 0.033), t = this.t, loose = st === 'down' || st === 'dying' || (st === 'wake' && this.st < 0.45);
    this.lenV += ((this.len - this.shown) * 170 - this.lenV * 15) * sub; this.shown = clamp(this.shown + this.lenV * sub, 0.8, 9); const L = this.shown, drag = (y) => Math.asin(clamp((y * S - 0.12) / L, 0, 0.8)); // 剑尖蹭地的俯角
    // 目标姿态：hip 重心 lean 前倾 tw 扭身 roll 侧倾 head 点头 | la 剑相对朝向 sp 剑俯角 sy 剑柄高 so 剑柄离身 | bz 整体前后
    let hip = -0.12, lean = 0.14, tw = 0.28, roll = 0, head = 0, la = 2.3, sy = 1.55, so = 0.8, sp, k = 11, bx = 0, bz = 0, kn = 0;
    switch (st) {
      case 'intro': la = 0; sp = Math.PI / 2; sy = 2.7; so = 1; bz = this.lift > 0.05 ? 0.85 : 0; hip = this.lift > 5 ? 0 : this.st < 1 ? -0.4 : this.st < 1.3 ? 0 : -0.25; lean = this.lift > 5 ? -0.2 : 0.05; tw = 0; k = 14; if (this.st > 1.7) { sp = undefined; la = 2.3; sy = 1.55; so = 0.8; k = 9; } break;
      case 'iaiWind': la = -2.5; sp = 0.1; sy = 1.25; so = 0.62; tw = -0.7; hip = -0.6; lean = 0.55; k = 14; bx = Math.sin(t * 60) * 0.025; break;
      case 'iai': la = 1.35; sp = 0; sy = 1.35; so = 1; tw = 0.7; hip = -0.55; lean = 0.85; k = 40; break;
      case 'sheath': la = 1.6; sp = 0.08; sy = 1.5; so = 0.95; tw = 0.6; hip = -0.4; lean = 0.25; k = 12; break;
      case 'cross': if (this.y > 0.1) { la = 0.3; sp = -1.9; sy = 2.7; so = 0.5; hip = 0.05; lean = -0.35; tw = 0; k = 26; } else { la = 0.5; sp = -1.2; sy = 2.4; so = 0.6; hip = -0.55; lean = 0.2; tw = 0.3; k = 12; bx = Math.sin(t * 55) * 0.025; } break;
      case 'stuck': la = 0; so = 1.15; sp = 0.42; sy = 1.2; hip = -0.62; lean = 0.7 + (this.st > 0.5 ? Math.sin(t * 24) * 0.07 : 0); tw = 0; head = -0.2; k = 34; break;
      case 'spinWind': la = 1.5; sp = 0.02; sy = 1.4; so = 0.95; tw = 1; hip = -0.5; lean = 0.2; k = 14; bx = Math.sin(t * 55) * 0.025; break;
      case 'spin': la = 1.5; sp = 0.04; sy = 1.35; so = 1; tw = 0.5; hip = -0.4; lean = 0.15; k = 40; break;
      case 'dizzy': la = 1.1; so = 0.95; sy = 1.2; tw = 0.4; hip = -0.35; lean = 0.1 + Math.sin(t * 7) * 0.12; roll = Math.sin(t * 5.5) * 0.2; head = Math.sin(t * 6) * 0.15; k = 10; break;
      case 'plant': la = 0; so = 1; tw = 0; if (!this.planted) { sp = -1.3; sy = 3; hip = 0.05; lean = -0.2; } else { sp = Math.PI / 2 - 0.12; sy = 2.1; hip = -0.35; lean = 0.3; head = 0.1; k = 34; } break;
      case 'pant': la = 0; so = 1; sp = Math.PI / 2 - 0.12; sy = 2; tw = 0; hip = -0.7; lean = 0.6 + Math.sin(t * 9) * 0.06; head = 0.25; k = 12; break;
      case 'down': hip = 0; lean = 0; tw = 0; k = 14; break;
      case 'wake': la = 0; so = 0.75; sp = -1.3; sy = 2.7; tw = 0; hip = 0.05; lean = -0.2; head = -0.2; k = 14; break;
      case 'dying': hip = -0.6; lean = -0.06; tw = 0; roll = Math.sin(t * 31) * 0.014; bx = Math.sin(t * 43) * 0.025; head = -0.12; kn = 1; k = 12; break;
    }
    sp ??= drag(sy); const T = { hip, lean, tw, roll, head, sp, sy, so, bz }; for (const n in T) c[n] = damp(c[n], T[n], k, dt); c.la = dampAng(c.la, la, k, dt);
    if (this.dying) { this.y = damp(this.y, 0, 14, dt); this.turn(this.toHero(), 9, dt); }
    // 趴：整个人朝前扑平，斜着躺，从头到脚都在画面里；斗笠掀到后脑勺
    const lie = this.lie = damp(this.lie, st === 'down' ? 1 : 0, 9, dt), { body, legs, rig, head: H } = this, run = clamp(this.spd / 7, 0, 1) * (1 - lie); this.walk += dt * (3 + this.spd * 1.1);
    const hy = 1.25 + c.hip + Math.abs(Math.sin(this.walk)) * 0.07 * run + Math.sin(t * 2.6) * 0.02; rig.rotation.x = lie * 1.5; const D = this.slump(0.3 * lie); rig.position.set(bx + D.x, this.lift + lie * 0.72 * S, c.bz + D.z - lie * 1.75 * S);
    body.position.set(0, hy, 0); body.rotation.set(c.lean, c.tw, c.roll, 'YXZ'); H.rotation.set(c.head - c.lean * 0.55 - lie * 2.05, -c.tw * 0.75, 0, 'YXZ'); H.position.z = 0.08 - lie * 0.12;
    this.hat.position.set(0, 0.36 - lie * 0.3, -0.12 - lie * 0.55); this.hat.rotation.x = -0.42 - lie * 0.75;
    const sw = Math.sin(this.walk) * 0.6 * run, wide = c.hip < -0.25 ? 0.4 : 0.25;
    for (let i = 0; i < 2; i++) { const g = legs[i], q = i ? 1 : -1, rx = kn ? 1.35 : q * wide * (1 - lie) + q * sw; g.position.set(q * 0.32, hy, 0); g.rotation.set(damp(g.rotation.x, rx, 20, dt), 0, q * lie * 0.42); g.scale.y = kn ? 0.75 : clamp(hy / 1.25, 0.4, 1.1) / Math.max(0.62, Math.cos(rx)); }
    this.tail.rotation.set(-0.5 - run * 0.5 + Math.sin(t * 4) * 0.08, Math.sin(t * 2.2) * 0.2, 0);
    this.eyes.visible = !(this.daze.visible = lie > 0.5 || this.openT > 0); this.glow.color.set(this.tears ? 0xff3355 : 0x2a1840);
    const vf = this.vx * Math.sin(this.ang) + this.vz * Math.cos(this.ang), vs = this.vx * Math.cos(this.ang) - this.vz * Math.sin(this.ang);
    this.cloak.mesh.scale.x = 1 + lie * 0.35; this.cloak.update(dt, t, clamp((st === 'iai' ? 3.2 : 0.25 + this.spd * 0.1 * (vf < -0.5 ? -0.2 : 1)) + (this.lift > 5 ? -0.5 : 0), -0.6, 3.2) * (1 - lie), clamp(-vs * 0.07, -0.7, 0.7), this.lift > 4 || this.y > 1 ? 1.2 : 0, lie > 0.3 ? -9 : 0.08 - hy - this.lift);
    // 剑与双手
    const a = c.la, b = this.blade, u = b.mat.uniforms, drop = st === 'intro' ? 26 * (1 - ease.inQuad(clamp(this.st / 0.36, 0, 1))) : 0, hx = Math.sin(a) * c.so, hz = Math.cos(a) * c.so; b.group.visible = !loose; this.loose.visible = loose; this.sa = this.ang + a;
    if (loose) { if (st === 'dying') { this.loose.position.set(bx * S, 3.62 * S, 0.7 * S); this.loose.rotation.set(0, 0, roll * 2); } else { this.loose.position.set(3.1 * S, 0.14, -0.7 * S); this.loose.rotation.set(-Math.PI / 2, 0.5, 0); } } // 横举过头，脸得露出来，劈开时才看得出是他 / 脱手掉在一边
    else { b.group.position.set(hx * S, c.sy * S + drop, hz * S); b.group.rotation.set(c.sp, a, 0); b.shape(L, 1, 0); this.pulse += dt * 3; u.uPulse.value = this.pulse; u.uTime.value = t; u.uTip.value = 1; }
    body.updateMatrix();
    for (let i = 0; i < 2; i++) {
      const q = i ? 1 : -1, sh = A[i].set(q * 0.66, 1.0, 0.05).applyMatrix4(body.matrix); let x, y, z;
      if (st === 'down') { x = q * 1.75; y = hy + 1.35 + q * 0.18; z = 0.38; } // 两手摊开
      else if (st === 'dying') { x = q * 0.95; y = 3.5; z = 0.6; }
      else if (st === 'intro' && this.lift > 1) { x = -q * 0.34; y = hy + 0.72 + i * 0.12; z = 0.62; } // 抱臂
      else if (st === 'dizzy' && i === 0) { x = -0.95; y = 1.1 + Math.sin(t * 9) * 0.15; z = -0.1; }
      else { const g = i ? 0.12 : 0.62 * b.hilt.scale.x, cp = Math.cos(c.sp); x = hx - Math.sin(a) * cp * g; y = c.sy + Math.sin(c.sp) * g; z = hz - Math.cos(a) * cp * g; }
      this.hands[i].position.set(x, y, z); limb(this.arms[i], sh, x, y, z);
    }
    this.trail.update(dt); for (const s of this.slits) if (s.m.visible) { s.t += dt; const p = s.t / 0.26; s.m.scale.x = s.w * (1 - p * p); if (p >= 1) s.m.visible = false; }
  }
  dispose() { if (!this.alive) return; this.trail.dispose(); this.blade.dispose(); for (const s of this.slits) { this.G.view.scene.remove(s.m); s.m.material.dispose(); } super.dispose(); }
}
const A = [new THREE.Vector3(), new THREE.Vector3()];
