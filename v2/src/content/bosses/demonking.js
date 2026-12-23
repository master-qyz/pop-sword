// 噬月魔王：悬空的巨大魔王，一双巨爪是独立部位，打够伤害会被一刀斩飞。
// 阶段一：拍爪、扫射光束、召唤、暗月弹幕。阶段二：吞月变身，追加环形冲击波与流星雨，断掌重生。阶段三：月环裂了，每一爪都溅出一圈弹。
// 破绽四种：一套拍爪全躲开，最后一爪拔不出来（这时扯，扯的是整只手）；光束和冲击环放完还贴着他，他要喘；举着月亮时挨一发大的，月亮碎在自己头上；断掌。
import * as THREE from 'three';
import { Boss } from './base.js';
import { CACHE, Cloak, once } from './swordsaint.js';
import { merge, sph, cone, cyl, rbox, tor, dome, lathe, ext, cap, ico } from '../../render/geo.js';
import { toonMesh, toonMat } from '../../render/toon.js';
import { SliceBatch } from '../../render/batch.js';
import { TAU, angDiff, angOf, clamp, damp, dampAng, ease, lerp, rand, randSign, smooth } from '../../core/util.js';

const ROBE = 0x24134f, ROBE2 = 0x5a38b8, ARMOR = 0x2f1c74, ARMOR2 = 0x7a52e8, HIDE = 0xc01f4c, HIDE2 = 0xff7a86, GOLD = 0xffc53a, FUR = 0xf4e2ff, BONE = 0xfff0c8, INK = 0x1d0f38, PINK = 0xff3f9a, MOON = 0xffe88a;
const UP = new THREE.Vector3(0, 1, 0), V = new THREE.Vector3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), SC = new THREE.Vector3(), C = new THREE.Color();
const K0 = 1.12, BIG = K0 * 1.35, SLAP_R = 3.5, RING_V = 12.5;

// ———————————— 模型 ————————————
/** 沿折线排一串渐细的圆柱（犄角）。pts: [[x,y,z]...] rad: 半径 c0→c1 渐变 */
function tube(pts, rad, c0, c1, seg = 9) {
  const out = [], a = new THREE.Color(c0), b = new THREE.Color(c1), at = (t) => a.clone().lerp(b, t).getHex(), n = pts.length - 1;
  for (let i = 0; i < n; i++) {
    V.set(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1], pts[i + 1][2] - pts[i][2]); const l = V.length();
    E.setFromQuaternion(Q.setFromUnitVectors(UP, V.divideScalar(l)), 'XYZ');
    out.push({ g: cyl(rad[i + 1], rad[i], l, seg), c: at(i / n), ct: at((i + 1) / n), p: [0, 1, 2].map((k) => (pts[i][k] + pts[i + 1][k]) / 2), r: [E.x, E.y, E.z] });
    if (i) out.push({ g: sph(rad[i] * 1.01, seg, 6), c: at(i / n), p: pts[i] });
  }
  return out;
}
const crescent = (R, k, d) => { const o = [], n = 14; for (let i = 0; i <= n; i++) { const a = lerp(-2.35, 2.35, i / n); o.push([Math.sin(a) * R, -Math.cos(a) * R]); } for (let i = n; i >= 0; i--) { const a = lerp(-2.35, 2.35, i / n), r = R * (1 - k * Math.cos(a / 2.35 * Math.PI / 2) ** 0.8); o.push([Math.sin(a) * r, -Math.cos(a) * r]); } return ext(o, d, 0.03); };

const robeGeo = () => merge([
  { g: lathe([[2.55, 0.5], [2.5, 0.75], [2.0, 1.7], [1.55, 2.6], [1.45, 3.2]], 20), c: ROBE, ct: ROBE2 },
  { g: tor(2.5, 0.13, 6, 26), c: GOLD, p: [0, 0.72, 0], r: [Math.PI / 2, 0, 0] },
  ...Array.from({ length: 12 }, (_, i) => { const a = i / 12 * TAU; return { g: cone(0.62, i % 2 ? 1.0 : 0.72, 4), c: ROBE, p: [Math.sin(a) * 2.3, 0.32, Math.cos(a) * 2.3], r: [Math.PI, 0, 0], s: [1, 1, 1] }; }),
  // 前襟、腰带、骷髅扣
  { g: ext([[-0.62, 0], [0, -0.45], [0.62, 0], [0.5, 2.35], [-0.5, 2.35]], 0.12, 0.03), c: 0xc21f5e, ct: 0xff4f86, p: [0, 0.78, 2.2], r: [-0.4, 0, 0] }, { g: ext([[-0.74, 0], [-0.62, -0.05], [-0.48, 2.35], [-0.6, 2.35]], 0.18), c: GOLD, p: [0, 0.78, 2.2], r: [-0.4, 0, 0] }, { g: ext([[0.62, -0.05], [0.74, 0], [0.6, 2.35], [0.48, 2.35]], 0.18), c: GOLD, p: [0, 0.78, 2.2], r: [-0.4, 0, 0] },
  { g: crescent(0.32, 0.55, 0.1), c: MOON, p: [0, 1.5, 2.08], r: [-0.4, 0, 0] },
  { g: tor(1.5, 0.24, 8, 24), c: GOLD, ct: 0xffe07a, p: [0, 2.85, 0], r: [Math.PI / 2, 0, 0] }, { g: sph(0.44, 12, 9), c: BONE, p: [0, 2.9, 1.5], s: [1, 0.9, 0.7] }, { g: rbox(0.4, 0.24, 0.3, 0.06, 2), c: BONE, p: [0, 2.56, 1.58] }, { g: sph(0.12, 8, 6), c: INK, p: [-0.16, 2.9, 1.78] }, { g: sph(0.12, 8, 6), c: INK, p: [0.16, 2.9, 1.78] },
]);
const chestGeo = () => merge([
  { g: sph(1.75, 20, 14), c: ARMOR, ct: ARMOR2, p: [0, 3.95, 0], s: [1.12, 0.82, 0.88] },
  // 胸甲：金色 V 领夹着核心
  { g: ext([[-1.35, 0.75], [-0.95, 0.85], [0, -0.35], [0.95, 0.85], [1.35, 0.75], [0, -0.95]], 0.22, 0.05), c: GOLD, p: [0, 3.75, 1.36], r: [-0.16, 0, 0] }, { g: tor(0.56, 0.13, 8, 20), c: 0xe8952a, ct: 0xffdf7a, p: [0, 3.85, 1.52], r: [-0.16, 0, 0] },
  // 肩甲 + 尖刺
  ...[-1, 1].flatMap((s) => [
    { g: dome(1.12, 16, 7), c: ROBE, ct: 0x7448dc, p: [s * 1.98, 4.42, 0], r: [0, 0, -s * 0.38], s: [1, 0.86, 1.08] }, { g: tor(1.12, 0.12, 6, 22), c: GOLD, p: [s * 1.98, 4.42, 0], r: [Math.PI / 2, -s * 0.38, 0], s: [1, 1.08, 1] },
    { g: cone(0.25, 0.85, 8), c: 0xc98a9a, ct: BONE, p: [s * 2.42, 5.5, 0], r: [0, 0, -s * 0.42] }, { g: cone(0.2, 0.62, 8), c: 0xc98a9a, ct: BONE, p: [s * 2.55, 5.2, 0.66], r: [0.55, 0, -s * 0.62] }, { g: cone(0.2, 0.62, 8), c: 0xc98a9a, ct: BONE, p: [s * 2.55, 5.2, -0.66], r: [-0.55, 0, -s * 0.62] },
    { g: cyl(0.62, 0.92, 1.35, 12), c: 0x3a2080, ct: ROBE, p: [s * 2.42, 3.6, 0.1], r: [0, 0, s * 0.42] }, { g: tor(0.9, 0.1, 6, 18), c: GOLD, p: [s * 2.68, 3.0, 0.1], r: [Math.PI / 2, s * 0.42, 0] },
  ]),
  // 蓬松毛领
  ...Array.from({ length: 11 }, (_, i) => { const a = i / 11 * TAU + 0.28; return { g: sph(0.5, 9, 7), c: 0xd8b8f4, ct: FUR, p: [Math.sin(a) * 1.18, 4.98 + Math.cos(a) * -0.12, Math.cos(a) * 0.98], s: [1, 0.86, 1] }; }),
]);
const headGeo = () => merge([
  { g: sph(1.12, 20, 14), c: HIDE, ct: HIDE2, s: [1.14, 0.94, 1] },
  { g: rbox(1.7, 0.62, 0.9, 0.26, 3), c: HIDE, ct: 0xf0506e, p: [0, -0.52, 0.5] },
  // 眉骨、鼻、尖耳、獠牙、大嘴
  { g: cap(0.17, 0.62, 3, 8), c: 0x5a0f3a, p: [-0.45, 0.42, 0.96], r: [0.2, 0.2, 1.12] }, { g: cap(0.17, 0.62, 3, 8), c: 0x5a0f3a, p: [0.45, 0.42, 0.96], r: [0.2, -0.2, -1.12] },
  { g: cone(0.17, 0.4, 6), c: 0xa81844, p: [0, 0.02, 1.16], r: [0.5, 0, 0] },
  { g: cone(0.26, 1.25, 7), c: HIDE, ct: 0xffa0a8, p: [-1.62, 0.02, 0], r: [0, 0, 1.32], s: [1, 1, 0.5] }, { g: cone(0.26, 1.25, 7), c: HIDE, ct: 0xffa0a8, p: [1.62, 0.02, 0], r: [0, 0, -1.32], s: [1, 1, 0.5] },
  { g: rbox(1.24, 0.34, 0.2, 0.1, 2), c: 0x3a0a30, p: [0, -0.46, 0.94] }, ...[-0.4, -0.14, 0.14, 0.4].map((x) => ({ g: cone(0.1, 0.22, 5), c: BONE, p: [x, -0.37, 1.02], r: [Math.PI, 0, 0] })),
  { g: cone(0.14, 0.5, 7), c: BONE, p: [-0.58, -0.32, 0.98], r: [0.15, 0, 0.1] }, { g: cone(0.14, 0.5, 7), c: BONE, p: [0.58, -0.32, 0.98], r: [0.15, 0, -0.1] },
  { g: cone(0.3, 0.75, 7), c: 0x5a0f3a, p: [0, -1.02, 0.62], r: [Math.PI - 0.35, 0, 0] },
  // 弯月大角的角根，断面露着骨头；角尖单做，能被扯掉
  ...[-1, 1].flatMap((s) => [...tube([[s * 0.7, 0.55, -0.05], [s * 1.35, 0.95, -0.12], [s * 1.62, 1.2, -0.09]], [0.46, 0.43, 0.38], 0x8a3f7a, 0xa8608a), { g: cone(0.3, 0.3, 6), c: 0xffd9a0, ct: 0xfff6e0, p: [s * 1.72, 1.3, -0.08], r: [0, 0, -s * 0.8] }]),
  ...[-1, 1].map((s) => ({ g: tor(0.45, 0.09, 6, 14), c: GOLD, p: [s * 1.3, 0.92, -0.12], r: [Math.PI / 2, -s * 0.95, 0] })),
  // 额冠
  { g: tor(1.06, 0.1, 6, 24), c: GOLD, p: [0, 0.55, 0.02], r: [Math.PI / 2 - 0.12, 0, 0], s: [1.08, 0.98, 1] }, { g: cone(0.2, 0.62, 5), c: GOLD, ct: 0xfff0a8, p: [0, 0.98, 0.98], r: [0.1, 0, 0] },
]);
const hornGeo = (s) => merge(tube([[s * 1.6, 1.18, -0.09], [s * 1.95, 1.5, -0.05], [s * 2.15, 2.2, 0.12], [s * 1.88, 2.82, 0.32], [s * 1.4, 3.2, 0.5]], [0.39, 0.36, 0.27, 0.17, 0.015], 0xa8608a, BONE));
const glowGeo = () => merge([
  { g: sph(0.27, 12, 8), p: [-0.46, 0.14, 0.96], r: [0.1, -0.35, -0.42], s: [1.25, 0.62, 0.5] }, { g: sph(0.27, 12, 8), p: [0.46, 0.14, 0.96], r: [0.1, 0.35, 0.42], s: [1.25, 0.62, 0.5] }, { g: sph(0.13, 8, 6), p: [0, 0.66, 1.1] },
]);
/** 巨爪：掌心朝下，手指朝 +Z，腕在 -Z。s = ±1 左右 */
const handGeo = (s) => merge([
  { g: rbox(1.7, 0.78, 1.5, 0.34), c: HIDE, ct: HIDE2, p: [0, 0.55, 0] }, { g: rbox(1.45, 0.3, 0.6, 0.12, 2), c: GOLD, p: [0, 0.95, 0.2] }, ...[-0.48, 0, 0.48].map((x) => ({ g: cone(0.16, 0.42, 6), c: BONE, p: [x, 1.22, 0.28], r: [0.35, 0, 0] })),
  ...[-0.6, 0, 0.6].flatMap((x, i) => { const y = x * 0.32, l = i === 1 ? 0.14 : 0; return [
    { g: cap(0.27, 0.5, 4, 9), c: HIDE, ct: HIDE2, p: [x * 1.02 + y * 0.2, 0.66, 0.98 + l], r: [Math.PI / 2 - 0.1, 0, -y] }, { g: cap(0.24, 0.42, 4, 9), c: HIDE2, p: [x * 1.12 + y * 0.6, 0.5, 1.58 + l], r: [Math.PI / 2 + 0.45, 0, -y] },
    { g: cone(0.23, 0.9, 8), c: 0xd89ab8, ct: BONE, p: [x * 1.2 + y * 0.9, 0.24, 2.12 + l], r: [Math.PI / 2 + 0.42, 0, -y] },
  ]; }),
  { g: cap(0.27, 0.45, 4, 9), c: HIDE, ct: HIDE2, p: [-s * 0.98, 0.5, 0.18], r: [Math.PI / 2, 0, s * 0.75] }, { g: cone(0.22, 0.75, 8), c: 0xd89ab8, ct: BONE, p: [-s * 1.38, 0.32, 0.72], r: [Math.PI / 2 + 0.3, 0, s * 0.45] },
  { g: cyl(0.72, 0.98, 1.0, 14), c: ROBE, ct: 0x4a2c9c, p: [0, 0.56, -1.12], r: [Math.PI / 2, 0, 0] }, { g: tor(0.98, 0.13, 6, 20), c: GOLD, p: [0, 0.56, -1.6] }, { g: tor(0.72, 0.1, 6, 18), c: GOLD, p: [0, 0.56, -0.66] }, { g: sph(0.24, 10, 8), c: PINK, p: [0, 1.38, -1.1], s: [1, 0.6, 1] },
]);
const orbGeo = () => sph(0.5, 14, 10), haloGeo = () => merge([{ g: crescent(3.1, 0.3, 0.22) }]);
const rockGeo = () => merge([{ g: ico(1, 1), c: 0xe0a83a, ct: MOON, flat: true }, { g: sph(0.34, 8, 6), c: 0xb87a2a, p: [0.6, 0.6, 0.4], s: [1, 0.5, 1] }, { g: sph(0.26, 8, 6), c: 0xb87a2a, p: [-0.5, 0.75, -0.3], s: [1, 0.5, 1] }]);

/** 环形冲击波：地面光环 + 一圈矮光墙，半径由 uR 控制，宽度恒定 */
class Shock {
  constructor(scene) {
    this.scene = scene; this.on = false; this.R = 0;
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uR: { value: 1 }, uA: { value: 1 }, uC: { value: new THREE.Color(PINK) } },
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 vP; uniform float uR, uA; uniform vec3 uC; void main(){ float d = uR + 0.7 - length(vP); if (d < 0.0 || d > 4.2) discard; float a = d < 1.4 ? 0.95 : 0.42 * (1.0 - (d - 1.4) / 2.8); vec3 c = d < 0.4 ? vec3(1.0) : d < 1.4 ? uC : uC * 0.8; gl_FragColor = vec4(c, a * uA);\n#include <colorspace_fragment>\n}',
    });
    this.disc = new THREE.Mesh(new THREE.PlaneGeometry(92, 92).rotateX(-Math.PI / 2), this.mat); this.disc.position.y = 0.09; this.disc.renderOrder = 6;
    this.wm = new THREE.MeshBasicMaterial({ color: 0xffb8dc, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide });
    this.wall = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.015, 1, 72, 1, true).translate(0, 0.5, 0), this.wm); this.wall.renderOrder = 7;
    this.group = new THREE.Group(); this.group.add(this.disc, this.wall); this.group.visible = false; scene.add(this.group);
  }
  fire(x, z, R, c, v) { this.on = true; this.v = v; this.hit = false; this.R = R; this.x = x; this.z = z; this.mat.uniforms.uC.value.set(c); this.wm.color.set(c).lerp(C.set(0xffffff), 0.6); this.group.position.set(x, 0, z); this.group.visible = true; }
  update(dt) {
    if (!this.on) return; this.R += this.v * dt; const a = clamp((44 - this.R) / 8, 0, 1);
    this.mat.uniforms.uR.value = this.R; this.mat.uniforms.uA.value = a; this.wall.scale.set(this.R + 0.3, 1.15, this.R + 0.3); this.wm.opacity = 0.55 * a;
    if (a <= 0) this.stop();
  }
  stop() { this.on = false; this.group.visible = false; }
  dispose() { this.scene.remove(this.group); this.disc.geometry.dispose(); this.wall.geometry.dispose(); this.mat.dispose(); this.wm.dispose(); }
}

const PLAN = [['slap', 'beam', 'spiral', 'slap', 'summon'], ['shock', 'slap', 'meteor', 'beam', 'spiral', 'slap', 'summon'], ['slap', 'meteor', 'shock', 'slap', 'beam', 'spiral']];

function defineArch(G) {
  if (G.arch.has('demonhand0')) return;
  G.arch.define('demonhand0', () => handGeo(-1), { max: 6, cut: 0xff5ab0 }); G.arch.define('demonhand1', () => handGeo(1), { max: 6, cut: 0xff5ab0 });
  G.arch.define('demonhorn0', () => hornGeo(-1), { max: 2, cut: BONE }); G.arch.define('demonhorn1', () => hornGeo(1), { max: 2, cut: BONE });
  G.arch.define('moonrock', rockGeo, { max: 30, cut: 0xfff6c8 });
}
export class DemonKing extends Boss {
  /** 预热：警告期间每帧拼一个部件，避免登场那一帧卡顿。全部备好返回 true */
  static prewarm(G) {
    for (const f of [headGeo, robeGeo, chestGeo, glowGeo, orbGeo, haloGeo]) if (!CACHE.has(f)) { once(f); return false; }
    defineArch(G);
    for (const k of ['demonhand0', 'demonhand1', 'demonhorn0', 'demonhorn1', 'moonrock']) if (!G.arch.live.has(k)) { G.arch.get(k); return false; }
    return true;
  }
  constructor(G, x, z) {
    super(G, x, z, { kind: 'fire', food: 'imp', id: 'demonking', name: '噬月魔王', hp: 6500, color: 0xc46bff, cut: 0xff5ab0, from: 4, L: 22, gem: 1.4 });
    defineArch(G);
    // 站到场地偏北侧
    this.x = clamp(x, -8, 8); this.z = Math.min(z, G.hero.z - 9, -5); G.world.clampIn(this, 8);
    const mk = (geo, mat = this.mat) => toonMesh(geo, { mat }), skin = toonMat();
    this.rig = new THREE.Group(); this.torso = new THREE.Group(); this.head = new THREE.Group(); this.head.position.set(0, 5.62, 0.5);
    this.glow = new THREE.MeshBasicMaterial({ color: PINK });
    this.orb = new THREE.Mesh(once(orbGeo), this.glow); this.orb.position.set(0, 3.85, 1.42);
    this.eyeM = new THREE.MeshBasicMaterial({ color: 0xffe84a }); this.eyes = new THREE.Mesh(once(glowGeo), this.eyeM);
    this.halo = toonMesh(once(haloGeo), { mat: new THREE.MeshBasicMaterial({ color: MOON }) }); this.halo.position.set(0, 1.25, -1.3); this.halo.rotation.x = -0.35; this.halo.visible = false;
    this.horns = [0, 1].map((i) => mk(G.arch.get('demonhorn' + i).geo)); this.skin = skin; this.head.add(mk(once(headGeo), skin), ...this.horns, this.eyes, this.halo);
    this.cloak = new Cloak({ r0: 1.55, r1: 3.5, y0: 4.85, len: 4.6, span: 1.5, kz: 0.85, cols: 19, rows: 9, c0: 0x8a4cff, c1: 0x34127a, hem: GOLD, from: this.mat });
    this.chest = mk(once(chestGeo)); this.torso.add(mk(once(robeGeo)), this.chest, this.orb, this.head, this.cloak.mesh); this.rig.add(this.torso); this.group.add(this.rig);
    // 能扯的四处：右角、左肩甲、左角、右肩甲
    const at = (o, x, y, z) => { const q = new THREE.Object3D(); q.position.set(x, y, z); o.add(q); return q; };
    this.sites = [{ at: at(this.head, 1.95, 1.9, 0.3), horn: 1, color: 0xffe2b0, chunk: BONE }, { at: at(this.torso, -2.3, 5.0, 0.7), mesh: this.chest, c: [-2.75, 5.2, 0.5], r: 1.15, color: 0xffa0c8, deep: 0x7a1450, chunk: ARMOR2 }, { at: at(this.head, -1.95, 1.9, 0.3), horn: 0, color: 0xffe2b0, chunk: BONE }, { at: at(this.torso, 2.3, 5.0, 0.7), mesh: this.chest, c: [2.75, 5.2, 0.5], r: 1.15, color: 0xffa0c8, deep: 0x7a1450, chunk: ARMOR2 }];
    // 双爪：世界坐标独立运动，但挂在 group 下，终结斩能一起切开
    this.handHp = this.maxHp * 0.115;
    this.hands = [-1, 1].map((s, i) => {
      const mat = toonMat(), mesh = mk(G.arch.get('demonhand' + i).geo, mat); this.group.add(mesh);
      const wrist = at(mesh, 0, 1.1, -0.9);
      const h = { i, s, mesh, mat, x: this.x + s * 5, y: -4, z: this.z + 2, ang: 0, pit: 0, rol: 0, sc: 1, alive: true, dmg: 0, mode: 'idle', t: 0, flash: 0, site: { at: wrist, color: 0xffa0c8, chunk: HIDE2 } };
      h.part = this.part({ r: 1.6, h: 2, mul: 0.35, growMul: 2, hand: h, onHit: (hit) => this.guard(hit, 0.35) }); return h;
    });
    this.core = this.part({ r: 2.5, h: 6.5, growMul: 1.8, onHit: (hit) => this.guard(hit, 1) });
    // 光束 / 冲击环 / 流星 / 吞月用的小月亮
    const bg = new THREE.CylinderGeometry(1, 1, 1, 14, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5), pg = new THREE.PlaneGeometry(2, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5);
    this.beamM = [new THREE.MeshBasicMaterial({ color: PINK, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.BackSide }), // 只画背面：把白色光芯露出来
      new THREE.MeshBasicMaterial({ color: 0xffffff }), new THREE.MeshBasicMaterial({ color: PINK, transparent: true, opacity: 0.4, depthWrite: false })];
    this.beams = [0, 1, 2].map(() => { const g = new THREE.Group(), a = new THREE.Mesh(bg, this.beamM[0]), b = new THREE.Mesh(bg, this.beamM[1]), c = new THREE.Mesh(pg, this.beamM[2]); a.renderOrder = 13; c.renderOrder = 6; g.add(b, a, c); g.a = a; g.b = b; g.c = c; g.visible = false; G.view.scene.add(g); return g; });
    this.shocks = [0, 1, 2, 3].map(() => new Shock(G.view.scene)); this.rocks = [];
    this.batch = new SliceBatch(G.view.scene, G.arch.get('moonrock').geo, { max: 40, cut: 0xfff6c8 });
    this.moon = new THREE.Group(); this.moon.add(new THREE.Mesh(sph(1, 20, 14), new THREE.MeshBasicMaterial({ color: 0xfff3b8 })), new THREE.Mesh(sph(1.28, 20, 14), new THREE.MeshBasicMaterial({ color: MOON, transparent: true, opacity: 0.35, depthWrite: false }))); this.moon.visible = false; G.view.scene.add(this.moon);

    this.kb = K0; this.body0 = 2.9; this.size = 4.8; this.big = this.mad = false; this.hue = 0; this.plan = 0; this.vx = this.vz = 0; this.torn = 0; this.held = null; this.hop = false; this.rise = -11 * this.gk; this.beamOn = 0; this.ba = 0; this.shake = 0;
    this.c = { lean: 0, head: 0, sink: 0, roll: 0 }; this.ang = 0;
  }
  get k() { return this.kb * this.gk; }
  get rage() { return this.mad ? 1.32 : this.big ? 1.16 : 1; }
  /** 光束多长：总比主角的剑长一大截 */
  get beamL() { return Math.max(44 * this.gk, this.G.sword.reach + 16); }
  // 爪子卡在地里的时候，伤口、星星、金环都跟着那只爪子走
  get site() { return this.state === 'stuck' && this.held ? this.held.site : this.sites[this.torn % this.sites.length]; }
  get foot() { return this.state === 'stuck' && this.held ? this.held : this; }
  topAt(v) { return this.foot === this ? this.head.localToWorld(v.set(0, 2, 0.2)) : v.set(this.held.x, 3 * this.k, this.held.z); }
  /** 变身前血量打不穿 35%，保证第二阶段一定登场 */
  guard(hit, mul) {
    if (this.state === 'eclipse') hit.amount *= 0.12;
    if (!this.big) hit.amount = Math.min(hit.amount, Math.max(1, (this.hp - this.maxHp * 0.35) / mul));
  }
  onDamage(hit, t) {
    this.flash = t.hand ? 0.2 : 0.55; if (!t.hand) return;
    t.hand.flash = 1; t.hand.dmg += hit.amount; if (hit.kind !== 'tear' && t.hand.dmg >= this.handHp && t.hand.alive) this.sever(t.hand, hit);
  }
  say(str, o = {}) { this.G.fx.text(this.x, 9 * this.k + this.y, this.z, str, { size: 34, color: '#ffd0f0', life: 1.5, vy: 1.2, rot: 0, ...o }); }
  /** 状态计时跨过 t 的那一帧执行一次 */
  at(t, f) { if (this.st >= t && !(this.done ??= new Set()).has(t)) { this.done.add(t); f(); } }
  set(s) { super.set(s); this.done?.clear(); }
  get freeHands() { return this.hands.filter((h) => h.alive); }

  // ———————————— 出招 ————————————
  think(dt) {
    const G = this.G, h = G.hero;
    this.channel = (this.state === 'meteor' && this.st < this.moonT) || (this.state === 'spiral' && this.st < this.coil);
    if (!(this.openT > 0) && !['intro', 'eclipse', 'beam', 'mad'].includes(this.state)) { if (!this.big && this.frac < 0.5) this.eclipse(); else if (this.big && !this.mad && this.frac < 0.24) this.madden(); }
    let spd = 0; const chase = Math.max(1, (this.distHero() - 12 * this.gk) / 7); // 主角跑远了就飘得快些
    switch (this.state) {
      case 'intro': this.intro(dt); break;
      case 'drift': spd = 3; this.turn(this.toHero(), 3, dt); if (this.st > (this.big ? 1.05 : 1.35) / this.hasteK / (this.mad ? 1.3 : 1)) this.next(); break;
      case 'slap': spd = 1.6; this.turn(this.toHero(), 3, dt); this.slapping(dt); break;
      case 'beamW': this.turn(this.ba, 7, dt); this.beamCharge(dt); break;
      case 'beam': this.beaming(dt); break;
      case 'summon': this.turn(this.toHero(), 4, dt); this.summoning(); break;
      case 'spiral': spd = 1.2; this.turn(this.toHero(), 2, dt); this.spiraling(dt); break;
      case 'shock': this.shocking(); break;
      case 'meteor': spd = 1; this.turn(this.toHero(), 3, dt); this.raining(dt); break;
      case 'eclipse': this.eclipsing(dt); break;
      case 'mad': this.turn(this.toHero(), 4, dt); if (this.st > 1.3) this.set('drift'); break;
      case 'stun': case 'pant': if (this.openT <= 0 && this.st > 0.9) this.set('drift'); if (this.state === 'pant' && Math.random() < dt * 9) { const a = this.ang; G.fx.puff(this.x + Math.sin(a) * 2.2 * this.k, 3.6 * this.k, this.z + Math.cos(a) * 2.2 * this.k, 2, 0xe8c8ff, 0.8 * this.gk); } break;
      case 'stuck': if (this.held) this.turn(angOf(this.held.x - this.x, this.held.z - this.z), 6, dt); if (this.openT <= 0) this.pull(); break;
      case 'ouch': if (this.st > 0.85) this.set('drift'); break;
    }
    // 缓慢漂移：始终待在主角北面、场地偏北侧
    const tx = clamp(h.x * 0.8, -20, 20), tz = clamp(h.z - 10 - 2.5 * this.k, -G.world.R * 0.5, -1), dx = tx - this.x, dz = tz - this.z, d = Math.hypot(dx, dz), v = d > 1 ? spd * chase * this.gk * Math.min(1, d / 4) : 0;
    this.vx = damp(this.vx, dx / (d || 1) * v, 3, dt); this.vz = damp(this.vz, dz / (d || 1) * v, 3, dt);
    this.x += this.vx * dt; this.z += this.vz * dt; G.world.clampIn(this, 5);
    if (this.state !== 'intro') {
      this.crush(this.x, this.z, 2.4 * this.k);
      const e = this.distHero() || 0.01, m = 2.1 * this.k + h.r * h.scale; if (e < m && !h.dash) { h.x += (h.x - this.x) / e * (m - e); h.z += (h.z - this.z) / e * (m - e); }
    }
    this.core.x = this.x; this.core.z = this.z; this.core.r = 2.5 * this.k; this.core.alive = this.state !== 'intro' || this.st > 1.6;
    for (const s of this.shocks) if (s.on) { s.update(dt); const r = Math.hypot(h.x - s.x, h.z - s.z); if (!s.hit && Math.abs(r - s.R) < 0.75 + h.r * h.scale * 0.4 && (h.dash || h.iframe > 0 || h.hurt(1, s.x, s.z))) s.hit = true; } // 闪避碰到圈就算穿过，不再追判
    this.updateRocks(dt);
  }
  next() {
    const L = PLAN[this.mad ? 2 : this.big ? 1 : 0]; let a = L[this.plan++ % L.length];
    if (a === 'slap' && !this.freeHands.length) a = 'shock'; if (a === 'summon' && this.G.enemies.count > 8) a = 'spiral';
    this.stake();
    if (a === 'slap') { this.slaps = this.big ? 4 : 3; this.slapT = 0; this.set('slap'); }
    else if (a === 'beam') this.startBeam(); else if (a === 'spiral') { this.shotT = this.coil = this.W(1.3); this.sp = rand(TAU); this.spd = randSign(); this.G.audio.play('charge', { x: this.x }); this.set('spiral'); }
    else { if (a === 'shock') this.warn('circle', this.x, this.z, { r: 5.4 * this.k, life: (this.shockT = this.W(1.45)) }); else if (a === 'meteor') this.moonT = this.W(1.9); this.set(a); }
  }
  /** 一招放空了、人还贴在跟前：漏出破绽。没漏成就接着飘 */
  slip(s, sec, r) { if (this.missed && this.near(this.x, this.z, r) && this.expose(sec)) { this.beamOn = 0; this.set(s); if (s === 'pant') this.say('等……等会儿……', { color: '#ffffff' }); } else this.set('drift'); }
  /** 压碎脚下 / 掌下的可斩物（地标留给主角） */
  crush(x, z, r) { let L = null; for (const p of this.G.world.near(x, z, r)) if (!p.def.landmark && Math.hypot(p.x - x, p.z - z) < r + p.r * 0.5) (L ??= []).push(p); if (L) for (const p of L) if (p.alive) this.G.world.cutProp(p, angOf(p.x - x, p.z - z), { kind: 'sweep', quiet: true }); }

  /** 入场：地面裂出暗月，双爪先扒住边缘，再把身子拽出来 */
  intro(dt) {
    const G = this.G, t = this.st;
    this.at(0.02, () => { G.audio.play('emerge', { x: this.x }); G.fx.spot(this.x, this.z, 6.5, { color: INK, life: 3.2, alpha: 1.5 }); G.fx.ring(this.x, this.z, 8, { color: 0xb45cff, life: 0.8, width: 0.2 }); });
    if (Math.random() < dt * 24) { const a = rand(TAU), r = rand(3, 5.5); G.fx.burst(this.x + Math.sin(a) * r, 0.2, this.z + Math.cos(a) * r, { n: 1, colors: [0xb45cff, PINK, 0x5a2fc0], speed: [0, 1], up: [4, 9], size: [0.3, 0.6], shape: 4, g: -3, life: [0.4, 0.7] }); }
    for (const [i, tt] of [[0, 0.75], [1, 1.1]]) this.at(tt, () => { const h = this.hands[i]; G.view.shake(0.45); G.audio.play('slam', { x: h.x }); G.fx.ring(h.x, h.z, 5, { color: 0xffb0e0 }); G.fx.dust(h.x, 0.2, h.z, 14, 1.6); });
    this.at(1.5, () => { G.view.shake(0.7); G.audio.play('roar', { x: this.x }); G.fx.dust(this.x, 0.2, this.z, 30, 4.5); G.fx.burst(this.x, 0.5, this.z, { n: 26, colors: [0xb45cff, PINK], r: 3, speed: [4, 12], up: [6, 16], size: [0.25, 0.6], shape: 2, g: 18 }); });
    this.at(2.15, () => { G.view.shake(0.5); G.view.zoomPunch(0.1); G.fx.ring(this.x, this.z, 16, { color: PINK, life: 0.7 }); G.fx.ring(this.x, this.z, 10, { color: 0xffffff, life: 0.5 }); this.say('就你，也想砍我？'); });
    this.rise = this.gk * (t < 1.45 ? -11 : -11 * (1 - ease.outBack(clamp((t - 1.45) / 0.7, 0, 1))));
    if (t > 3) { this.rise = 0; for (const h of this.hands) h.mode = 'idle'; this.set('drift'); }
  }

  // —— 拍爪 ——
  slapping(dt) {
    const G = this.G, h = G.hero; this.slapT -= dt;
    if (this.slaps > 0 && this.slapT <= 0) {
      const L = this.freeHands.filter((q) => q.mode === 'idle');
      if (L.length) {
        const q = L.length > 1 ? L.find((w) => w.i !== this.lastHand) ?? L[0] : L[0], o = { x: h.x + h.vx * 0.22, z: h.z + h.vz * 0.22 }; G.world.clampIn(o, 1.5);
        this.lastHand = q.i; this.slaps--; this.slapT = 0.66 / this.rage; q.mode = 'raise'; q.t = 0; q.dur = this.W(1.35) / (this.mad ? 1.08 : 1); q.last = !this.slaps; q.tx = o.x; q.tz = o.z;
        this.warn('circle', o.x, o.z, { r: SLAP_R * this.k, life: q.dur });
      } else if (!this.freeHands.length) this.slaps = 0;
    }
    if (this.slaps <= 0 && this.freeHands.every((q) => q.mode === 'idle')) this.set('drift');
  }
  slam(q) {
    const G = this.G, r = SLAP_R * this.k; q.mode = 'hold'; q.t = 0; q.y = 0;
    G.view.shake(0.5); G.audio.play('slam', { x: q.x }); G.fx.ring(q.x, q.z, r * 1.5, { color: this.big ? MOON : 0xffa0e0, life: 0.45 }); G.fx.dust(q.x, 0.2, q.z, 18, r * 0.6); G.fx.burst(q.x, 0.4, q.z, { n: 12, colors: [0xb45cff, PINK, 0xffffff], speed: [5, 13], up: [3, 9], size: [0.2, 0.45], shape: 2, g: 20 });
    if (this.dying) return; this.strikeHero(q.x, q.z, r * 0.95, 1); this.crush(q.x, q.z, r * 0.8);
    if (this.mad) for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * TAU + this.t; G.shots.fire({ x: q.x + Math.sin(a) * r * 0.6, z: q.z + Math.cos(a) * r * 0.6, y: 1.1, ang: a, speed: 9, r: 0.5, color: 0xffc23a, life: 3.5 }); }
    if (q.last && this.state === 'slap' && this.missed && this.near(q.x, q.z, r * 3.2) && this.expose(this.big ? 2 : 2.3)) { q.mode = 'stuck'; this.held = q; this.set('stuck'); this.say('……拔不出来。', { color: '#ffffff' }); G.audio.play('thud', { x: q.x, pitch: 0.7 }); }
  }
  /** 爪子拔出来了 */
  pull() { const q = this.held; this.held = null; if (q?.mode === 'stuck') { q.mode = 'idle'; this.G.fx.dust(q.x, 0.2, q.z, 12, 2); this.G.audio.play('emerge', { vol: 0.5, x: q.x }); } this.set('drift'); }
  /** 断掌：巨爪沿腕部被斩飞，剑大幅生长 */
  sever(q, hit) {
    const G = this.G; q.alive = false; q.mode = 'gone'; q.part.alive = false; q.mesh.updateWorldMatrix(true, false);
    const a = q.ang, dir = hit.dir ?? a, w = { x: q.x - Math.sin(a) * 0.6 * this.k, y: q.y + 0.7, z: q.z - Math.cos(a) * 0.6 * this.k };
    G.debris.cut(G.arch.get('demonhand' + q.i), q.mesh.matrixWorld, w, { x: Math.sin(a), y: 0.35, z: Math.cos(a) }, { dir, power: 1.9, life: 2.6, big: true, onLand: (d) => { G.fx.stars(d.pos.x, 1, d.pos.z, 8); G.pickups.drop(d.pos.x, d.pos.z, { coin: 12 }); } });
    q.mesh.visible = false; G.time.hitstop(0.14); G.time.slow(0.2, 0.55); G.view.shake(0.8); G.view.zoomPunch(0.12); G.audio.play('bosssplit', { x: q.x }); G.audio.play('slice', { n: 8, tip: true, x: q.x });
    G.fx.pop(q.x, 1.6, q.z, 0xff5ab0, 5); G.fx.ring(q.x, q.z, 9, { color: 0xff5ab0, life: 0.5 }); G.fx.burst(q.x, 1.4, q.z, { n: 26, colors: [0xffffff, 0xff5ab0, 0xb45cff], ang: dir, spread: 0.6, speed: [8, 24], up: [2, 10], size: [0.25, 0.55], shape: 6 });
    const s = G.sword, g = s.gain(1.5); s.addUlt(0.15); G.pickups.shards(q.x, q.z, 1.6);
    G.fx.text(q.x, 4, q.z, '断掌！', { size: 44, color: '#ffe14a', life: 1.2, pop: 2 }); G.fx.text(G.hero.x, 2.8 * G.hero.scale, G.hero.z, `+${g.toFixed(1)} 米`, { size: 28, color: '#9ff0ff', life: 1.1 });
    G.pickups.drop(q.x, q.z, { coin: 10, heart: this.freeHands.length === 1 ? 1 : 0 }); G.bus.emit('sever', { boss: this, hand: q.i });
    if (['drift', 'slap', 'summon', 'spiral', 'stuck'].includes(this.state)) { this.slaps = 0; for (const o of this.hands) if (o.mode === 'raise') { o.mode = 'idle'; } this.held = null; this.clearWarns(); this.expose(1.9); this.set('stun'); G.audio.play('roar', { x: this.x }); }
  }

  // —— 扫射光束：阶段一单束横扫；阶段二三束风车 ——
  startBeam() {
    const G = this.G, a = this.toHero(), L = this.bl = this.beamL, w = this.bw = this.W(1.65); this.bdir = randSign(); this.bn = this.big ? 3 : 1; this.ba = this.b0 = this.big ? a + TAU / 6 : a - this.bdir * 1.2; this.set('beamW'); G.audio.play('charge', { x: this.x });
    for (let i = 0; i < this.bn; i++) { const b = this.b0 + i * TAU / this.bn; this.warn('line', this.x + Math.sin(b) * 1.5, this.z + Math.cos(b) * 1.5, { len: L - 1.5, ang: b, half: 1.05 * this.gk, life: w }); if (this.big) this.warn('sector', this.x, this.z, { r: 9 * this.k, ang: b + this.bdir * 0.4, half: 0.4, life: w, color: 0xb45cff }); }
    if (!this.big) this.warn('sector', this.x, this.z, { r: clamp(this.distHero() + 5, 11, L), ang: this.b0 + this.bdir * 1.2, half: 1.2, life: w, color: 0xb45cff }); // 紫色扇面：往哪边扫、扫多大
  }
  beamCharge(dt) {
    const G = this.G; if (Math.random() < dt * 60) { const a = rand(TAU), r = rand(4, 7); G.fx.burst(this.x + Math.sin(a) * r, rand(1, 5), this.z + Math.cos(a) * r, { n: 1, colors: [PINK, 0xffffff, 0xb45cff], ang: a + Math.PI, spread: 0.1, speed: [12, 18], up: [0, 1], size: [0.25, 0.45], shape: 6, g: 0, life: [0.25, 0.35] }); }
    if (this.st >= this.bw) { this.set('beam'); G.audio.play('laser', { x: this.x }); G.view.shake(0.5); G.fx.ring(this.x, this.z, 8, { color: PINK }); }
  }
  beaming(dt) {
    const G = this.G, h = G.hero, dur = this.big ? 3 : 2.3, sweep = this.big ? 2.5 : 2.4, p = clamp(this.st / dur, 0, 1); this.ba = this.b0 + this.bdir * sweep * (p < 0.12 ? p * p / 0.24 : p - 0.06) / 0.94;
    this.ang = dampAng(this.ang, this.big ? this.toHero() : this.ba, 14, dt); this.beamOn = p < 0.06 ? p / 0.06 : p > 0.94 ? (1 - p) / 0.06 : 1; G.view.shake(dt * 1.1);
    for (let i = 0; i < this.bn; i++) {
      const b = this.ba + i * TAU / this.bn, s = Math.sin(b), c = Math.cos(b), dx = h.x - this.x, dz = h.z - this.z, f = dx * s + dz * c;
      if (this.beamOn > 0.6 && f > 1.5 && f < this.bl && Math.abs(dx * c - dz * s) < 0.75 * this.gk + h.r * h.scale * 0.6) h.hurt(1, h.x - c * this.bdir, h.z + s * this.bdir);
      const r = rand(4, this.bl - 6), x = this.x + s * r, z = this.z + c * r; if (!G.world.outside(x, z)) G.fx.burst(x, 0.3, z, { n: 2, colors: [PINK, 0xffffff], speed: [2, 6], up: [3, 9], size: [0.2, 0.42], shape: 2, g: 16, life: [0.3, 0.5] });
      const q = (this.cutI = ((this.cutI ?? 0) + 1) % 8) * this.bl * 0.11 + 4; this.crush(this.x + s * q, this.z + c * q, 1.4); // 每帧轮流烧一段，沿途皆断
    }
    if (p >= 1) { this.beamOn = 0; this.slip('pant', 2.2, 15 * this.k); }
  }

  // —— 召唤 ——
  summoning() {
    const G = this.G, h = G.hero, n = this.big ? 9 : 7, k = this.big ? 2 : 1;
    this.at(0.05, () => { G.audio.play('summon', { x: this.x }); this.pts = Array.from({ length: n + k }, (_, i) => { const a = i / (n + k) * TAU + rand(0.4), r = rand(6.5, 9), o = { x: h.x + Math.sin(a) * r, z: h.z + Math.cos(a) * r }; G.world.clampIn(o, 2); G.fx.spot(o.x, o.z, i < k ? 1.7 : 1.1, { color: 0x8a2be0, life: 1.1, alpha: 1.6 }); G.fx.ring(o.x, o.z, 2, { color: 0xd08aff, life: 0.8, width: 0.2 }); return o; }); });
    this.at(0.75, () => { this.pts.forEach((o, i) => { G.enemies.spawn(i < k ? 'knight' : 'imp', o.x, o.z, { minion: true }); G.fx.burst(o.x, 0.3, o.z, { n: 4, color: 0xb45cff, speed: [1, 3], up: [4, 9], size: [0.2, 0.45], shape: 4, g: -2 }); }); G.view.shake(0.25); });
    if (this.st > 1.35) this.set('drift');
  }

  // —— 暗月弹幕（可斩碎） ——
  spiraling(dt) {
    const G = this.G, dur = this.coil + (this.big ? 2.6 : 2.3); this.shotT -= dt;
    if (this.st < this.coil && Math.random() < dt * 50) { const a = rand(TAU), q = 4 * this.k; G.fx.burst(this.x + Math.sin(a) * q, rand(2, 6), this.z + Math.cos(a) * q, { n: 1, colors: [0xc05cff, 0xffffff], ang: a + Math.PI, spread: 0.1, speed: [10, 15], up: [0, 1], size: [0.3, 0.5], shape: 6, g: 0, life: [0.25, 0.35] }); }
    if (this.shotT <= 0 && this.st < dur) {
      this.shotT += 0.13; this.sp += this.spd * 0.235; const n = this.big ? 4 : 3, r = 2.2 * this.k;
      const fire = (a, c) => G.shots.fire({ x: this.x + Math.sin(a) * r, z: this.z + Math.cos(a) * r, y: 1.1, ang: a, speed: 6.4 * this.hasteK, r: 0.5, scale: 1.15, color: c, life: 6 });
      for (let i = 0; i < n; i++) { fire(this.sp + i / n * TAU, 0xc05cff); if (this.big && i % 2 === 0) fire(-this.sp * 1.15 + i / n * TAU, 0xffc23a); }
      if ((this.sn = (this.sn ?? 0) + 1) % 3 === 0) G.audio.play('spit', { x: this.x });
    }
    if (this.st > dur + 0.3) this.set('drift');
  }

  // —— 环形冲击波：闪避穿过去 ——
  shocking() {
    const G = this.G, n = this.big ? 3 : 1, t0 = this.shockT, gap = clamp(G.stats.dashCd + 0.68, 1.1, 1.85); // 环距跟着闪避冷却走（另算上往里冲缩短的那段）：每一圈都来得及闪
    const i0 = Math.max(0, Math.ceil((this.st - t0) / gap)), left = i0 < n ? t0 + i0 * gap - this.st : 9, wind = i0 ? 0.62 : t0; // 每圈之前都重新跃起砸地，看得见节拍
    this.hop = left < wind; this.y = this.hop ? 2.2 * Math.sin(Math.min(1, (1 - left / wind) * 1.15) * Math.PI / 2) * Math.min(1, left / 0.12) : 0;
    for (let i = 0; i < n; i++) this.at(t0 + i * gap, () => {
      const s = this.shocks.find((q) => !q.on); s?.fire(this.x, this.z, 2 * this.k, i % 2 ? 0xffb52a : PINK, RING_V * Math.sqrt(this.gk)); if (s && i && this.distHero() < s.R + 3) s.hit = true; // 后两圈没有落地预警，贴脸的人放过
      G.view.shake(i ? 0.5 : 0.7); G.audio.play('slam', { x: this.x }); G.audio.play('wave', { x: this.x }); G.fx.dust(this.x, 0.2, this.z, 20, 4);
      if (!i) { this.strikeHero(this.x, this.z, 5.2 * this.k, 1); this.crush(this.x, this.z, 5 * this.k); if (!this.told) { this.told = true; G.fx.text(G.hero.x, 3 * G.hero.scale, G.hero.z, '闪避穿过去！', { size: 26, color: '#ffffff', life: 1.3 }); } }
    });
    if (this.st > t0 + (n - 1) * gap + 0.8) this.slip('pant', 2, 15 * this.k);
  }

  // —— 流星雨：铺满预警，只留一块安全区 ——
  raining(dt) {
    const G = this.G, h = G.hero, K = this.gk, W = 3, life = this.W(2.1), gap = life + 0.34, m = this.moon, T = this.moonT; // 间隔比最后一颗落地更晚：两波绝不叠在一起
    this.at(0.05, () => { G.audio.play('charge', { x: this.x }); this.say('月亮，碎给你看。', { color: '#ffe88a' }); });
    // 先把一轮月亮举过头顶越吹越大：这时候拿大的砸，碎在他自己头上
    if (this.st < T) { const p = clamp(this.st / T, 0, 1); m.visible = true; m.position.set(this.x, 9.4 * this.k, this.z + 0.6); m.scale.setScalar((0.4 + 1.9 * ease.outCubic(p) + Math.sin(this.t * 30) * 0.05 * p) * this.k); m.rotation.y += dt * 2; }
    this.at(T, () => this.crack());
    for (let w = 0; w < W; w++) this.at(T + 0.05 + w * gap, () => {
      const a = rand(TAU), sr = rand(4.9, 6.4) * K, o = { x: h.x + Math.sin(a) * sr, z: h.z + Math.cos(a) * sr }; G.world.clampIn(o, 5);
      const ox = rand(-1, 1), oz = rand(-1, 1); let i = 0;
      G.fx.warn('circle', o.x, o.z, { r: 2.5 * K, life, color: 0x3fe0ff }); this.warns.push(G.fx.decals.live.at(-1)); G.fx.text(o.x, 0.8, o.z, '躲这里', { size: 22, color: '#9ff0ff', life: 1.1, vy: 0.6, rot: 0 });
      for (let gx = -3; gx <= 3; gx++) for (let gz = -3; gz <= 3; gz++) { // 六边形错位网格，绕开安全区
        const me = !gx && !gz, x = me ? h.x : h.x + ox + (gx + (gz & 1) * 0.5) * 4.7 * K + rand(-0.4, 0.4), z = me ? h.z : h.z + oz + gz * 4.1 * K + rand(-0.4, 0.4); // 正中那颗瞄准主角：站着不动必挨砸
        if (Math.hypot(x - h.x, z - h.z) > 13.5 * K || Math.hypot(x - o.x, z - o.z) < 4.85 * K || G.world.outside(x, z, 0.5)) continue;
        const d = (i++ % 5) * 0.05; this.warn('circle', x, z, { r: 2.35 * K, life: life + d, color: 0xff7a1a }); this.rocks.push({ x, z, t: -d, life, s: rand(1.1, 1.5) * K, rx: rand(TAU), rz: rand(TAU), dx: rand(-5, 5) });
      }
    });
    if (this.st > T + (W - 1) * gap + life + 0.45) this.set('drift');
  }
  /** 头顶的月亮碎掉 */
  crack() { const G = this.G, m = this.moon; if (!m.visible) return; m.visible = false; G.view.shake(0.5); G.audio.play('explode', { x: this.x }); G.fx.burst(this.x, m.position.y, this.z + 0.6, { n: 30, colors: [MOON, 0xffffff, 0xffb52a], r: 1.5, speed: [6, 18], up: [2, 14], size: [0.4, 0.9], shape: 2, g: 16 }); G.fx.pop(this.x, m.position.y, this.z + 0.6, MOON, 4 * this.gk); }
  updateRocks(dt) {
    const G = this.G;
    for (let i = this.rocks.length - 1; i >= 0; i--) {
      const r = this.rocks[i]; if (!r) continue; r.t += dt; const k = (r.life - r.t) / 0.5;
      if (k > 0 && k < 1 && Math.random() < dt * 40) G.fx.burst(r.x + r.dx * k, 26 * k, r.z - 6 * k, { n: 1, colors: [0xffb52a, 0xff6a2b], speed: [0, 1], up: [1, 3], size: [0.5, 0.9], shape: 4, g: 0, life: [0.2, 0.35] });
      if (r.t < r.life) continue; this.rocks.splice(i, 1);
      this.strikeHero(r.x, r.z, 2 * this.gk, 1); this.crush(r.x, r.z, 1.8 * this.gk); G.view.shake(0.14); if (i % 3 === 0) G.audio.play('explode', { x: r.x });
      G.fx.ring(r.x, r.z, 3.6, { color: 0xffc23a, life: 0.35 }); G.fx.burst(r.x, 0.5, r.z, { n: 8, colors: [MOON, 0xffb52a, 0xff6a2b], speed: [3, 9], up: [4, 10], size: [0.2, 0.46], shape: 2, g: 20 }); G.fx.dust(r.x, 0.2, r.z, 3, 1);
    }
  }

  // —— 吞月变身 ——
  eclipse() {
    const G = this.G; this.plan = 0; this.held = null; this.beamOn = 0; this.slaps = 0; this.moon.visible = false; this.clearWarns(); this.y = 0; this.rocks.length = 0; for (const s of this.shocks) s.stop(); G.shots.clear(); G.enemies.popAll(true); this.set('eclipse'); this.big = true;
    for (const q of this.hands) if (q.mode !== 'gone') q.mode = 'idle';
    G.time.slow(0.25, 0.6); G.view.shake(0.5); G.audio.play('roar', { x: this.x }); this.say('月亮……归我了！', { size: 38 }); G.pickups.drop(this.x, this.z + 3, { coin: 18, heart: 1 });
    G.bus.emit('bossPhase', { boss: this, phase: 1 });
  }
  /** 残血：月环崩了一角，爪子越拍越急 */
  madden() {
    const G = this.G; this.mad = true; this.plan = 0; this.slaps = 0; this.beamOn = 0; this.held = null; this.moon.visible = false; this.rocks.length = 0; this.y = 0; this.clearWarns(); for (const s of this.shocks) s.stop(); for (const q of this.hands) if (q.mode !== 'gone') q.mode = 'idle';
    this.set('mad'); G.time.slow(0.25, 0.4); G.view.shake(0.9); G.audio.play('roar', { x: this.x, pitch: 1.15 }); this.say('还我……月亮！', { size: 40, color: '#ff8a9a', pop: 2 }); G.fx.ring(this.x, this.z, 14 * this.gk, { color: 0xff3f5a, life: 0.6, width: 0.4 });
    this.halo.scale.set(0.8, 1.15, 1); G.fx.burst(this.x, 8 * this.k, this.z, { n: 24, colors: [MOON, 0xffffff], speed: [5, 14], up: [2, 12], size: [0.4, 0.8], shape: 1, g: 18 }); G.pickups.drop(this.x, this.z + 3, { coin: 10 }); G.bus.emit('bossPhase', { boss: this, phase: 2 });
  }
  eclipsing(dt) {
    const G = this.G, h = G.hero, t = this.st, m = this.moon; this.turn(0, 4, dt);
    // 小月亮从天而降，缩进嘴里
    if (t < 1.35) { const p = clamp(t / 1.35, 0, 1), e = ease.inOutCubic(p); m.visible = true; m.position.set(this.x + 9 * (1 - e), lerp(24, 6.1, e), this.z + lerp(-8, 1.6, e)); m.scale.setScalar(lerp(3.6, 0.35, ease.inCubic(p))); m.rotation.y += dt * 2; this.y = 1.2 * p; if (Math.random() < dt * 50) G.fx.burst(m.position.x, m.position.y, m.position.z, { n: 1, color: MOON, speed: [0, 2], up: [-1, 1], size: [0.3, 0.6], shape: 1, g: 0, life: [0.3, 0.6] }); }
    this.at(1.35, () => { m.visible = false; this.shake = 1; G.audio.play('bite', { x: this.x }); G.audio.play('charge', { x: this.x }); G.ui.flash?.('#ffe88a', 0.25); G.view.shake(0.4); G.fx.burst(this.x, 6, this.z + 2, { n: 20, colors: [MOON, 0xffffff], speed: [4, 12], up: [0, 8], size: [0.3, 0.6], shape: 1, g: 6 }); });
    if (t > 1.35 && t < 2.1) this.kb = K0 + 0.08 * Math.abs(Math.sin(t * 26)) * (t - 1.35);
    this.at(2.1, () => {
      this.shake = 0; this.halo.visible = true;
      for (const q of this.hands) { q.alive = true; q.dmg = 0; q.mode = 'idle'; q.mesh.visible = true; q.sc = 0.01; }
      G.time.slow(0.2, 0.5); G.view.shake(1); G.view.zoomPunch(0.14); G.ui.flash?.('#ffffff', 0.16); G.audio.play('explode', { x: this.x }); G.audio.play('roar', { x: this.x });
      for (const [r, c, l] of [[20, MOON, 0.8], [14, PINK, 0.65], [8, 0xffffff, 0.5]]) G.fx.ring(this.x, this.z, r, { color: c, life: l, width: 0.4 }); G.fx.dust(this.x, 0.2, this.z, 34, 6);
      G.fx.burst(this.x, 5, this.z, { n: 44, colors: [MOON, 0xffffff, PINK, 0xb45cff], speed: [8, 24], up: [4, 18], size: [0.3, 0.7], shape: 6, g: 8 });
      const d = this.distHero() || 1, a = this.toHero(); if (d < 16) { h.vx += Math.sin(a) * 26; h.vz += Math.cos(a) * 26; h.iframe = Math.max(h.iframe, 0.7); }
      this.crush(this.x, this.z, 6); this.say('噬月形态！', { size: 44, color: '#ffe14a', pop: 2.1 });
    });
    if (t > 2.1) { this.kb = K0 + (BIG - K0) * ease.outElastic(clamp((t - 2.1) / 0.9, 0, 1)); this.hue = clamp((t - 2.1) / 0.5, 0, 1); this.y = 1.2 * (1 - smooth(clamp((t - 2.1) / 0.6, 0, 1))); this.size = 6.4; this.body0 = 3.8; }
    if (t > 3.2) { this.kb = BIG; this.hue = 1; this.y = 0; this.set('drift'); this.st = 0.4; }
  }

  // ———————————— 姿态 ————————————
  pose(dt) {
    const G = this.G, st = this.dying ? 'dying' : this.state, c = this.c, k = this.k, t = this.t; let lean = 0.06, head = 0, sink = 0, roll = clamp(-(this.vx * Math.cos(this.ang) - this.vz * Math.sin(this.ang)) * 0.05, -0.16, 0.16), lift = 0, kk = 5;
    switch (st) {
      case 'slap': lean = 0.16; head = 0.1; break;
      case 'beamW': lean = -0.16; head = -0.25; lift = 0.5; break;
      case 'beam': lean = 0.2; head = -0.05; lift = 0.8; break;
      case 'summon': case 'meteor': lean = -0.14; head = -0.4; lift = 0.6; break;
      case 'spiral': lean = 0; head = -0.1; lift = 1; break;
      case 'shock': lean = this.hop ? -0.2 : 0.42; kk = this.hop ? 6 : 16; lift = this.hop ? 1.6 : 0; break;
      case 'eclipse': lean = this.st < 1.35 ? -0.24 : this.st < 2.1 ? 0.25 : -0.15; head = this.st < 1.35 ? -0.55 : -0.2; lift = this.st > 2.1 ? 1.8 : 0.5; kk = 8; break;
      case 'mad': lean = -0.25; head = -0.5; lift = 1.6; kk = 10; break;
      case 'pant': lean = 0.5; head = 0.2 + Math.sin(t * 11) * 0.08; sink = -0.55 + Math.sin(t * 11) * 0.07; kk = 8; break;
      case 'stuck': lean = 0.34 + Math.sin(t * 13) * 0.1; head = 0.25; roll = (this.held?.s ?? 1) * -0.22; sink = -0.25; kk = 10; break;
      case 'ouch': lean = -0.4; head = -0.5 + Math.sin(t * 30) * 0.06; roll = Math.sin(t * 21) * 0.12; kk = 14; break;
      case 'stun': lean = -0.22; head = -0.35; roll = Math.sin(t * 9) * 0.07; kk = 9; break;
      case 'dying': lean = 0.3; head = 0.02; sink = -0.95; roll = Math.sin(t * 33) * 0.012; kk = 4; this.y = damp(this.y, 0, 9, dt); this.turn(0, 6, dt); this.beamOn = 0; this.rise = damp(this.rise, 0, 8, dt); break;
    }
    for (const [n, v] of [['lean', lean], ['head', head], ['sink', sink], ['roll', roll]]) c[n] = damp(c[n], v, kk, dt);
    const j = this.shake || (st === 'dying' ? 0.5 : st === 'mad' ? 1 : 0), bob = st === 'dying' ? 0 : Math.sin(t * 1.9) * 0.14;
    this.rig.scale.setScalar(k); this.rig.position.set(j ? Math.sin(t * 47) * 0.07 * j : 0, this.rise + (c.sink + bob) * k, j ? Math.cos(t * 41) * 0.05 * j : 0);
    this.torso.rotation.set(c.lean, 0, c.roll); this.head.rotation.set(c.head - c.lean * 0.6 - 0.14, clamp(angDiff(this.ang, this.toHero()), -0.6, 0.6) * (st === 'dying' ? 0 : 0.8), Math.sin(t * 1.3) * 0.03, 'YXZ');
    this.cloak.update(dt, t, 0.35 + Math.hypot(this.vx, this.vz) * 0.12, clamp(-(this.vx * Math.cos(this.ang) - this.vz * Math.sin(this.ang)) * 0.2, -1, 1), lift, 0.1 - c.sink - this.rise / k);
    // 发光部位与变身换色
    const pul = st === 'dying' ? (Math.sin(t * 27) > 0.1 ? 1 : 0.6) : st === 'beamW' ? 1 + this.st * 0.4 : 1, w = this.hue;
    this.glow.color.set(PINK).lerp(C.set(MOON), w).multiplyScalar(pul); this.eyeM.color.set(st === 'dying' ? 0xffb04a : this.mad ? 0xff3a2a : 0xffe84a).lerp(C.set(0xffffff), this.mad ? 0 : w * 0.6).multiplyScalar(st === 'dying' ? pul : 1); this.orb.scale.setScalar(1 + Math.sin(t * 5) * 0.07 + (st === 'beamW' ? this.st * 0.35 : st === 'spiral' ? Math.max(0, 1 - Math.abs(this.st - this.coil) * 1.5) * 0.7 : 0));
    this.mat.color.setRGB(1 + w * 0.3, 1 + w * 0.22, 1 + w * 0.12); this.mat.emissive.setRGB(0.13 * w, 0.01 * w, 0.12 * w); this.skin.color.copy(this.mat.color); this.skin.emissive.copy(this.mat.emissive); this.skin.userData.flash.value = this.openT > 0 ? 0 : Math.min(1, this.flash * 0.5); this.cloak.mat.color.setRGB(1 + w * 0.5, 1 + w * 0.5, 1); this.cloak.mat.emissive.setRGB(0.24 * w, 0.03 * w, 0.02 * w);
    if (this.halo.visible) { this.halo.rotation.z = Math.PI + Math.sin(t * 0.8) * 0.16; this.halo.position.y = 1.25 + Math.sin(t * 2) * 0.08; }
    if (w > 0.5 && st !== 'dying' && Math.random() < dt * 22) G.fx.burst(this.x, 1 + this.y, this.z, { n: 1, colors: [MOON, 0xff8a3a, PINK], r: 3.6, speed: [0, 1], up: [4, 9], size: [0.3, 0.6], shape: 4, g: -3, life: [0.4, 0.7] });
    this.poseHands(dt, st);
    // 光束
    const on = this.beamOn; this.beamM[0].color.set(this.big ? 0xff9a2a : PINK); this.beamM[2].color.copy(this.beamM[0].color);
    this.beams.forEach((b, i) => { b.visible = on > 0 && i < this.bn; if (!b.visible) return; const a = this.ba + i * TAU / this.bn, r = 0.62 * this.gk * on * (1 + Math.sin(t * 50 + i) * 0.12); b.position.set(this.x + Math.sin(a) * 1.5 * k, 0, this.z + Math.cos(a) * 1.5 * k); b.rotation.y = a; b.a.position.y = b.b.position.y = 1.25; b.a.scale.set(r * 1.5, r * 1.5, this.bl); b.b.scale.set(r * 0.8, r * 0.8, this.bl); b.c.position.y = 0.1; b.c.scale.set(1.5 * on, 1, this.bl); });
    // 流星
    this.batch.begin(); for (const r of this.rocks) { const q = (r.life - r.t) / 0.5; if (q < 1 && q > 0) this.batch.push(M.compose(P.set(r.x + r.dx * q, 26 * q + 0.6, r.z - 6 * q), Q.setFromEuler(E.set(r.rx + r.t * 7, 0, r.rz + r.t * 5, 'XYZ')), SC.setScalar(r.s)), null, 0.15); } this.batch.end();
  }
  /** 双爪：在世界坐标里各忙各的，再换算进 group 局部空间 */
  poseHands(dt, st) {
    const G = this.G, k = this.k, sa = Math.sin(this.ang), ca = Math.cos(this.ang), t = this.t;
    for (const q of this.hands) {
      q.t += dt; q.flash = Math.max(0, q.flash - dt * 7); q.sc = damp(q.sc, 1, 9, dt);
      if (!q.alive) { // 断腕处冒暗火
        if (st !== 'dying' && st !== 'intro' && Math.random() < dt * 26) G.fx.burst(this.x + ca * q.s * 3 * k + sa * 0.4, 2.7 * k + this.y, this.z - sa * q.s * 3 * k + ca * 0.4, { n: 1, colors: [0xb45cff, PINK], r: 0.4, speed: [0, 1], up: [2, 5], size: [0.3, 0.6], shape: 4, g: -3, life: [0.3, 0.55] });
        continue;
      }
      // lx,ly,lz：相对身体的目标位置；pit 前俯 rol 侧翻
      let lx = q.s * 3.75, ly = 2.0 + Math.sin(t * 2.1 + q.i * 2) * 0.22, lz = 1.9, pit = 0.42, rol = q.s * -0.12, yaw = -q.s * 0.2, m = 7, free = true;
      if (st === 'dying') { lx = q.s * 3.2; ly = 0; lz = 2.7; pit = 0; rol = 0; yaw = -q.s * 0.35; m = 9; }
      else if (st === 'intro') { lx = q.s * 5; lz = 2.6; const e = clamp((this.st - (q.i ? 0.8 : 0.45)) / 0.3, 0, 1); ly = e < 1 ? -4 + 8.5 * Math.sin(e * Math.PI * 0.75) : 0; if (e >= 1) ly = 0; pit = e < 1 ? -0.7 : 0; m = 40; if (this.st > 2.3) { ly = 2; m = 6; pit = 0.4; } }
      else if (q.mode === 'raise') {
        free = false; const p = clamp(q.t / q.dur, 0, 1), top = 7.2 * k, z0 = 0.86;
        q.x = damp(q.x, q.tx, 9, dt); q.z = damp(q.z, q.tz - 0.4 * k, 9, dt); q.y = p < z0 ? damp(q.y, top, 8, dt) : (q.top ??= q.y) * (1 - ease.inQuad((p - z0) / (1 - z0)));
        q.pit = damp(q.pit, p < z0 ? -0.55 : 0, p < z0 ? 9 : 30, dt); q.rol = damp(q.rol, 0, 9, dt); q.ang = dampAng(q.ang, angOf(q.tx - this.x, q.tz - this.z), 9, dt);
        if (p >= 1) { q.top = undefined; q.x = q.tx; q.z = q.tz - 0.4 * k; this.slam(q); }
      } else if (q.mode === 'stuck') { free = false; q.x = q.tx + Math.sin(t * 34) * 0.05 * k; q.y = damp(q.y, -0.62 * k, 20, dt); q.pit = damp(q.pit, 0.3 + Math.sin(t * 13) * 0.07, 14, dt); q.rol = Math.sin(t * 17) * 0.05; }
      else if (q.mode === 'hold') { free = false; q.y = 0; q.pit = 0; if (q.t > 0.75 / this.rage) q.mode = 'idle'; }
      else if (st === 'beamW' || st === 'beam') { lx = q.s * 4.3; ly = 3.6; lz = 0.8; pit = -0.9; rol = q.s * 0.5; }
      else if (st === 'spiral') { lx = q.s * 4.6; ly = 4 + Math.sin(t * 7 + q.i * 3) * 0.6; lz = 0.4; pit = -0.5; rol = q.s * 0.8; }
      else if (st === 'summon' || st === 'meteor' || (st === 'eclipse' && this.st < 1.35)) { lx = q.s * 3.1; ly = 6.9 + Math.sin(t * 9 + q.i) * 0.15; lz = 1; pit = -1.25; }
      else if (st === 'eclipse') { lx = q.s * (this.st < 2.1 ? 2.2 : 5); ly = this.st < 2.1 ? 2.8 : 5; pit = this.st < 2.1 ? 0.8 : -0.6; rol = this.st < 2.1 ? 0 : q.s * 0.5; m = 11; }
      else if (st === 'shock') { if (this.hop) { lx = q.s * 2; ly = 8; lz = 1.4; pit = -0.9; m = 9; } else { lx = q.s * 3; ly = 0; lz = 2.8; pit = 0; m = 40; } }
      else if (st === 'mad') { lx = q.s * 5; ly = 5.6; lz = 0.6; pit = -0.9; rol = q.s * 0.7; m = 12; }
      else if (st === 'pant') { lx = q.s * 2.7; ly = 0; lz = 3; pit = 0.05; yaw = -q.s * 0.3; m = 14; }
      else if (st === 'stuck') { lx = q.s * 3; ly = 3.4 + Math.sin(t * 13) * 0.4; lz = 2.8; pit = -0.4; m = 10; }
      else if (st === 'ouch') { lx = q.s * 1.7; ly = 6.6; lz = 1.2; pit = -1.1; rol = -q.s * 0.5; m = 16; } // 双手捂头
      else if (st === 'stun') { lx = q.s * 4.6; ly = 4.4; lz = -0.4; pit = -0.8; rol = q.s * 0.6; }
      if (free) {
        lx *= k; ly *= k; lz *= k; const wx = this.x + lx * ca + lz * sa, wz = this.z - lx * sa + lz * ca;
        q.x = damp(q.x, wx, m, dt); q.y = damp(q.y, ly + (st === 'dying' ? 0 : Math.max(0, this.y)), m, dt); q.z = damp(q.z, wz, m, dt); q.pit = damp(q.pit, pit, m, dt); q.rol = damp(q.rol, rol, m, dt); q.ang = dampAng(q.ang, this.ang + yaw, m, dt); q.top = undefined;
        if (st === 'dying') { q.x = wx; q.z = wz; } // 终结斩会平移本体，手必须寸步不离
      }
      const dx = q.x - this.x, dz = q.z - this.z, g = q.mesh;
      g.position.set(dx * ca - dz * sa, q.y - this.y, dx * sa + dz * ca); g.rotation.set(q.pit, q.ang - this.ang, q.rol, 'YXZ'); g.scale.setScalar(k * Math.max(0.01, q.sc) * 0.95);
      q.mat.userData.flashColor.value.copy(this.mat.userData.flashColor.value); q.mat.userData.flash.value = q.mode === 'stuck' || (this.openT > 0 && !this.held) ? this.mat.userData.flash.value : q.flash * 0.8; q.mat.color.copy(this.mat.color); q.mat.emissive.copy(this.mat.emissive);
      const danger = q.dmg / this.handHp; if (danger > 0.55 && Math.sin(t * 18) > 0.5) q.mat.emissive.setRGB(0.5, 0.05, 0.12); // 快断了：泛红闪烁
      const pt = q.part; pt.x = q.x; pt.z = q.z; pt.r = 1.6 * k; pt.h = q.y + 2 * k; pt.alive = !this.dying && q.y < 4.3 * k && this.state !== 'intro' && this.state !== 'eclipse';
    }
  }

  // ———————————— 破绽 ————————————
  onChoke() {
    if (this.state === 'meteor') { this.crack(); this.say('砸、砸我自己头上了……', { color: '#ffffff' }); } else this.say('咳。', { color: '#ffffff' });
    this.expose(2.3); this.set('stun');
  }
  /** 卡住的爪子被扯：整只手归你。其余时候依次扯掉右角、左肩甲、左角、右肩甲 */
  onTear() {
    const q = this.held; if (this.state === 'stuck' && q) { this.held = null; this.sever(q, { dir: this.toHero() }); this.set('ouch'); return; }
    const s = this.sites[this.torn++ % this.sites.length], m = this.horns[s.horn];
    if (m?.visible) { m.updateWorldMatrix(true, false); m.visible = false; this.G.debris.toss(this.G.arch.get('demonhorn' + s.horn), m.matrixWorld, { dir: this.toHero() + rand(-0.6, 0.6), vh: 9, vy: 14, life: 2.4, big: true }); this.G.audio.play('slice', { n: 5, tip: true, x: this.x }); }
    this.say(['我的角！', '肩、肩膀……', '两边对称了。', '你讲不讲理。'][(this.torn - 1) % 4], { color: '#ffffff' }); this.set('ouch');
  }

  // ———————————— 收场 ————————————
  onDefeat() {
    const G = this.G; this.state = 'dying'; this.held = null; this.shake = 0; this.beamOn = 0; this.rocks.length = 0; this.moon.visible = false; for (const s of this.shocks) s.stop(); for (const q of this.hands) if (q.mode !== 'gone') q.mode = 'idle';
    G.audio.play('roar', { x: this.x }); this.say('不、不可能……', { size: 36, color: '#ffffff', life: 1.8 });
  }
  onFinish() {
    const G = this.G; G.splits.cut(this.group, { x: this.x, y: 0, z: this.z }, { x: 1, y: rand(-0.06, 0.06), z: 0 }, { cut: 0xff5ab0, gap: 4.2, tilt: 0.42, life: 3.6 });
    G.fx.burst(this.x, 5, this.z, { n: 40, colors: [MOON, 0xffffff], speed: [3, 14], up: [6, 18], size: [0.35, 0.8], shape: 1, g: 8, life: [0.8, 1.6] }); // 吞下去的月亮洒了一地
  }
  dispose() {
    if (!this.alive) return; const sc = this.G.view.scene;
    for (const b of this.beams) sc.remove(b); for (const m of this.beamM) m.dispose(); for (const s of this.shocks) s.dispose(); this.batch.dispose(); sc.remove(this.moon); this.rocks.length = 0;
    super.dispose();
  }
}
