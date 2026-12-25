// 噬月魔王：两只大手拍、抡着手扫过一条、天上掉月亮、双拳砸地拔不出来。血掉到三分之二、三分之一各趴一次，爬起来就更狠。
// 躲法四样：拍，出红圈；扫，上下让开那一条；月石，别站着不动；双拳，跑远，回头砍卡住的他。
import * as THREE from 'three';
import { Boss, HOT } from './base.js';
import { CACHE, Cloak, once } from './swordsaint.js';
import { merge, sph, cone, cyl, rbox, tor, dome, lathe, ext, cap, ico } from '../../render/geo.js';
import { toonMesh, toonMat } from '../../render/toon.js';
import { SliceBatch } from '../../render/batch.js';
import { TAU, angDiff, angOf, clamp, damp, dampAng, ease, lerp, rand } from '../../core/util.js';

const ROBE = 0x24134f, ROBE2 = 0x5a38b8, ARMOR = 0x2f1c74, ARMOR2 = 0x7a52e8, HIDE = 0xc42a96, HIDE2 = 0xffa8e0, GOLD = 0xffc53a, FUR = 0xf4e2ff, BONE = 0xfff0c8, INK = 0x1d0f38, PINK = 0xff5ab0, MOON = 0xffe88a, W = 0xffffff;
const UP = new THREE.Vector3(0, 1, 0), V = new THREE.Vector3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), SC = new THREE.Vector3(), C = new THREE.Color();
const K0 = 1.12, SLAP_R = 2.8, FIST_R = 5.6, SWIPE = 11, FALL = 1.36;
// 每一轮固定次序，看两遍就能背下来。新花样总排在最前面，双拳紧跟着：躲开了就有一段放心砍的时候
const SEQ = [['slap', 'fists', 'swipe', 'slap'], ['rain', 'fists', 'slap', 'swipe'], ['swipe', 'fists', 'rain', 'slap']];
const REST = [1.3, 1.15, 0.95], FLOOR = [0.65, 0.32, 0];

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
/** 天上掉的石头：会砸人，所以是红的 */
const rockGeo = () => merge([{ g: ico(1, 1), c: 0xe8204c, ct: 0xffc4cc, flat: true }, { g: sph(0.34, 8, 6), c: 0x9a1238, p: [0.6, 0.6, 0.4], s: [1, 0.5, 1] }, { g: sph(0.26, 8, 6), c: 0x9a1238, p: [-0.5, 0.75, -0.3], s: [1, 0.5, 1] }]);
function defineArch(G) {
  if (G.arch.has('demonhand0')) return;
  G.arch.define('demonhand0', () => handGeo(-1), { max: 2, cut: PINK }); G.arch.define('demonhand1', () => handGeo(1), { max: 2, cut: PINK });
  G.arch.define('demonhorn0', () => hornGeo(-1), { max: 2, cut: BONE }); G.arch.define('demonhorn1', () => hornGeo(1), { max: 2, cut: BONE });
  G.arch.define('moonrock', rockGeo, { max: 30, cut: 0xffd0d8 });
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
    super(G, x, z, { id: 'demonking', name: '噬月魔王', hp: 6500, color: 0xc46bff, from: 4 });
    defineArch(G);
    this.x = clamp(x, -8, 8); this.z = Math.min(z, G.hero.z - 9, -5); G.world.clampIn(this, 8); // 站到场地偏北侧
    const mk = (geo, mat = this.mat) => toonMesh(geo, { mat }), at = (o, x, y, z) => { const q = new THREE.Object3D(); q.position.set(x, y, z); o.add(q); return q; }; this.skin = toonMat();
    this.rig = new THREE.Group(); this.torso = new THREE.Group(); this.head = new THREE.Group(); this.head.position.set(0, 5.62, 0.5);
    this.glow = new THREE.MeshBasicMaterial({ color: PINK }); this.orb = new THREE.Mesh(once(orbGeo), this.glow); this.orb.position.set(0, 3.85, 1.42);
    this.eyeM = new THREE.MeshBasicMaterial({ color: 0xffe84a }); this.eyes = new THREE.Mesh(once(glowGeo), this.eyeM);
    this.halo = toonMesh(once(haloGeo), { mat: new THREE.MeshBasicMaterial({ color: MOON }) }); this.halo.position.set(0, 1.25, -1.3); this.halo.rotation.x = -0.35; this.halo.visible = false;
    this.horns = [0, 1].map((i) => mk(G.arch.get('demonhorn' + i).geo)); this.head.add(mk(once(headGeo), this.skin), ...this.horns, this.eyes, this.halo);
    this.cloak = new Cloak({ r0: 1.55, r1: 3.5, y0: 4.85, len: 4.6, span: 1.5, kz: 0.85, cols: 19, rows: 9, c0: 0x8a4cff, c1: 0x34127a, hem: GOLD, from: this.mat });
    this.chest = mk(once(chestGeo)); this.torso.add(mk(once(robeGeo)), this.chest, this.orb, this.head, this.cloak.mesh); this.rig.add(this.torso); this.group.add(this.rig);
    // 捅一次断一只角，连带那边的肩甲缺一块
    this.sites = [1, -1].map((s) => ({ at: at(this.head, s * 1.95, 1.9, 0.3), horn: s > 0 ? 1 : 0, mesh: this.chest, c: [s * 2.75, 5.2, 0.5], r: 1.15, color: 0xffa0e0, deep: 0x7a1450, chunk: BONE }));
    // 双手：世界坐标独立运动，但挂在 group 下，终结斩能一起切开
    this.hands = [-1, 1].map((s, i) => {
      const mat = toonMat(), mesh = mk(G.arch.get('demonhand' + i).geo, mat); this.group.add(mesh);
      const h = { i, s, mesh, mat, x: this.x + s * 5, y: -4, z: this.z + 2, ang: 0, pit: 0, rol: 0, mode: 'idle', t: 0, flash: 0 };
      h.part = this.part({ r: 1.6, h: 2, mul: 0.5, hand: h, onHit: (hit) => this.guard(hit, 0.5) }); return h;
    });
    this.core = this.part({ r: 2.5, h: 6.5, onHit: (hit) => this.guard(hit, 1) });
    this.rocks = []; this.batch = new SliceBatch(G.view.scene, G.arch.get('moonrock').geo, { max: 40, cut: 0xffd0d8 });
    this.phase = 0; this.kb = K0; this.body0 = 2.9; this.size = 4.8; this.hue = 0; this.vx = this.vz = 0; this.rise = -11 * this.gk; this.fall = 0; this.lastHand = 1;
    this.c = { lean: 0, head: 0, sink: 0, roll: 0 };
  }
  get k() { return this.kb * this.gk; }
  get fast() { return this.hasteK * [1, 1.12, 1.25][this.phase]; }
  get lying() { return 3.5 * this.k; }
  topAt(v) { return this.head.localToWorld(v.set(0, 2, 0.2)); }
  /** 血到不了的地方打不穿：两次趴下一次都不能跳过去 */
  guard(hit, mul) { hit.amount = Math.min(hit.amount, Math.max(0, this.hp - this.maxHp * FLOOR[this.phase]) / (mul * (this.openT > 0 ? 1.3 : 1))); }
  onDamage(hit, t) { if (t.hand) t.hand.flash = 1; this.flash = Math.min(this.flash, t.hand ? 0.15 : 0.5); } // 打在手上只亮手，不然整只一直是白的
  /** 状态计时跨过 t 的那一帧执行一次 */
  at(t, f) { if (this.st >= t && !(this.done ??= new Set()).has(t)) { this.done.add(t); f(); } }
  set(s) { super.set(s); this.done?.clear(); }

  // ———————————— 出招 ————————————
  think(dt) {
    const G = this.G, h = G.hero; let spd = 0; const chase = Math.max(1, (this.distHero() - 12 * this.gk) / 7); // 主角跑远了就飘得快些
    switch (this.state) {
      case 'intro': this.intro(); break;
      case 'drift': spd = 3; this.turn(this.toHero(), 3, dt); if (this.st > this.restT) this.next(); break;
      case 'slap': spd = 1.6; this.turn(this.toHero(), 3, dt); this.slapping(dt); break;
      case 'swipe': this.turn(this.toHero(), 3, dt); this.swiping(); break;
      case 'rain': spd = 1; this.turn(this.toHero(), 3, dt); this.raining(); break;
      case 'fists': this.turn(this.dir, 6, dt); if (this.st >= this.T) this.smash(); break;
      case 'stuck': if (this.openT <= 0 && this.st > 0.8) { for (const q of this.hands) { q.mode = 'idle'; G.fx.dust(q.x, 0.2, q.z, 10, 2); } G.audio.play('emerge', { vol: 0.5, x: this.x }); this.rest(0.8); } break;
      case 'down': this.turn(-0.4, 9, dt); this.vx = this.vz = 0; break;
      case 'wake': this.turn(this.toHero(), 4, dt); this.at(0.55, () => this.roar()); if (this.st > 1.5) this.rest(0.3); break;
    }
    // 缓慢漂移：始终待在主角北面、场地偏北侧
    const tx = clamp(h.x * 0.8, -20, 20), tz = clamp(h.z - 10 - 2.5 * this.k, -G.world.R * 0.5, -1), dx = tx - this.x, dz = tz - this.z, d = Math.hypot(dx, dz), v = d > 1 ? spd * chase * this.gk * Math.min(1, d / 4) : 0;
    this.vx = damp(this.vx, dx / (d || 1) * v, 3, dt); this.vz = damp(this.vz, dz / (d || 1) * v, 3, dt); this.x += this.vx * dt; this.z += this.vz * dt; G.world.clampIn(this, 5);
    if (this.state !== 'intro') { this.crush(this.x, this.z, 2.4 * this.k); this.shove(2.1 * this.k, dt); }
    Object.assign(this.core, { x: this.x, z: this.z, r: (this.downed ? 3.2 : 2.5) * this.k, alive: this.state !== 'intro' || this.st > 1.6 });
    this.updateRocks(dt);
  }
  rest(k = 1) { this.restT = REST[this.phase] * k; this.set('drift'); }
  next() {
    const G = this.G, h = G.hero, L = SEQ[this.phase], a = L[this.seq++ % L.length];
    if (a === 'slap') { this.left = 3 + (this.phase > 1 ? 1 : 0); this.gapT = 0; }
    else if (a === 'swipe') { this.left = this.phase ? 2 : 1; this.reach(); return; }
    else if (a === 'rain') { this.left = 4 + this.phase; this.beat = 0.45; G.audio.play('charge', { x: this.x }); }
    else { const d = clamp(this.distHero(), 4 * this.k, 8 * this.k); this.dir = this.toHero(); this.T = this.W(2.2); this.fx = this.x + Math.sin(this.dir) * d; this.fz = this.z + Math.cos(this.dir) * d; for (const q of this.hands) this.lift(q, 'fist', this.fx + q.s * 1.15 * this.k, this.fz, this.T); this.warn('circle', this.fx, this.fz, { r: FIST_R * this.gk, life: this.T }); G.audio.play('charge', { x: this.x }); }
    this.set(a);
  }
  lift(q, mode, x, z, dur) { q.mode = mode; q.t = 0; q.dur = dur; q.tx = x; q.tz = z; q.top = undefined; }
  /** 压碎脚下、掌下的东西（地标留给主角） */
  crush(x, z, r) { let L = null; for (const p of this.G.world.near(x, z, r)) if (!p.def.landmark && Math.hypot(p.x - x, p.z - z) < r + p.r * 0.5) (L ??= []).push(p); if (L) for (const p of L) if (p.alive) this.G.world.cutProp(p, angOf(p.x - x, p.z - z), { kind: 'sweep', quiet: true }); }

  /** 入场：地面裂出暗月，双手先扒住边缘，再把身子拽出来 */
  intro() {
    const G = this.G, t = this.st, k = this.gk;
    this.at(0.02, () => { G.audio.play('emerge', { x: this.x }); G.fx.spot(this.x, this.z, 4 * k, { color: INK, life: 3.2, alpha: 1.5 }); G.fx.ring(this.x, this.z, 5 * k, { color: 0xb45cff, life: 0.8, width: 0.2 }); });
    for (const [i, tt] of [[0, 0.75], [1, 1.1]]) this.at(tt, () => { const h = this.hands[i]; G.view.shake(0.45); G.audio.play('slam', { x: h.x }); G.fx.dust(h.x, 0.2, h.z, 14, 1.6 * k); });
    this.at(1.5, () => { G.view.shake(0.7); G.audio.play('roar', { x: this.x }); G.fx.dust(this.x, 0.2, this.z, 30, 3 * k); });
    this.at(2.15, () => { G.view.shake(0.5); G.view.zoomPunch(0.1); G.fx.ring(this.x, this.z, 9 * k, { color: 0xd6b0ff, life: 0.6 }); });
    this.rise = this.gk * (t < 1.45 ? -11 : -11 * (1 - ease.outBack(clamp((t - 1.45) / 0.7, 0, 1))));
    if (t > 2.7) { this.rise = 0; this.rest(); }
  }

  // —— 拍：左右手轮着来，红圈在哪就拍哪 ——
  slapping(dt) {
    const G = this.G, h = G.hero; this.gapT -= dt;
    if (this.left > 0 && this.gapT <= 0) {
      const q = this.hands.find((w) => w.i !== this.lastHand && w.mode === 'idle');
      if (q) { const o = { x: h.x + h.vx * 0.22, z: h.z + h.vz * 0.22 }; G.world.clampIn(o, 1.5); this.lastHand = q.i; this.left--; this.gapT = 1.45 / this.fast; const T = this.W([1.6, 1.42, 1.25][this.phase]); this.lift(q, 'slap', o.x, o.z, T); this.warn('circle', o.x, o.z, { r: SLAP_R * this.k, life: T }); }
    }
    if (this.left <= 0 && this.hands.every((q) => q.mode === 'idle')) this.rest();
  }
  /** 手落地。big：双拳那一下 */
  land(q, r) { const G = this.G; q.mode = 'hold'; q.t = 0; q.y = 0; q.x = q.tx; G.view.shake(0.5); G.audio.play('slam', { x: q.x }); G.fx.ring(q.x, q.z, r * 1.3, { color: 0xffd0f0, life: 0.4 }); G.fx.dust(q.x, 0.2, q.z, 14, r * 0.6); if (this.dying) return; this.strikeHero(q.tx, q.tz, r * 0.95); this.crush(q.tx, q.tz, r * 0.8); }

  // —— 扫：一只手伸到边上，沿着红条一把抹过去 ——
  reach() {
    const G = this.G, h = G.hero, q = this.hands.find((w) => w.i !== this.lastHand), L = SWIPE * this.gk, o = { x: h.x + q.s * L, z: h.z }; G.world.clampIn(o, 1); this.lastHand = q.i; this.left--;
    this.T = this.W([1.6, 1.45, 1.3][this.phase]); this.sw = { q, a: angOf(h.x - q.s * L - o.x, h.z - o.z), len: Math.hypot(h.x - q.s * L - o.x, h.z - o.z), x: o.x, z: o.z, d: 0, hit: false }; this.lift(q, 'swipe', o.x, o.z, this.T);
    this.bar('line', o.x, o.z, { ang: this.sw.a, len: this.sw.len, half: 2 * this.k, life: this.T }); G.audio.play('charge', { x: this.x }); this.set('swipe');
  }
  swiping() {
    const G = this.G, h = G.hero, w = this.sw, q = w.q, p = (this.st - this.T) / 0.36; if (p < 0) return;
    if (p >= 1) { if (q.mode === 'swipe') { this.unbar(); q.mode = 'hold'; q.t = 0; G.view.shake(0.3); } if (p < 1.9) return; if (this.left > 0) this.reach(); else this.rest(); return; }
    this.at(this.T, () => { G.audio.play('swing', { x: q.x, len: 9, pitch: 0.6 }); G.view.shake(0.35); });
    const s = Math.sin(w.a), c = Math.cos(w.a), d0 = w.d, d = w.d = w.len * ease.inOutCubic(p), dx = h.x - w.x, dz = h.z - w.z, f = dx * s + dz * c; q.x = w.x + s * d; q.z = w.z + c * d;
    if (!w.hit && f > d0 - 1.5 * this.k && f < d + 1.5 * this.k && Math.abs(dx * c - dz * s) < 1.9 * this.k + h.r) w.hit = h.hurt(1, h.x - s, h.z - c, { iframe: 1.6 });
    G.fx.dust(q.x, 0.2, q.z, 3, 1.4 * this.k); this.crush(q.x, q.z, 1.8 * this.k);
  }

  // —— 月石：追着脚印掉，走起来就砸不着 ——
  raining() {
    const G = this.G, h = G.hero, K = this.gk, life = this.W(1.65); if (this.left > 0 && this.st >= this.beat) {
      this.beat += 0.8 / this.fast; this.left--; const a = rand(TAU);
      for (let i = 0; i < 2; i++) { const o = i ? { x: h.x + Math.sin(a) * 6.5 * K, z: h.z + Math.cos(a) * 6.5 * K } : { x: h.x + h.vx * 0.3, z: h.z + h.vz * 0.3 }; G.world.clampIn(o, 1.5); this.warn('circle', o.x, o.z, { r: 2.3 * K, life }); this.rocks.push({ ...o, t: 0, life, s: 1.15 * K, rx: rand(TAU), rz: rand(TAU), dx: rand(-5, 5) }); }
    }
    if (this.left <= 0 && !this.rocks.length) this.rest();
  }
  updateRocks(dt) {
    const G = this.G; for (let i = this.rocks.length - 1; i >= 0; i--) {
      const r = this.rocks[i]; r.t += dt; if (r.t < r.life) continue; this.rocks.splice(i, 1); const R = 2.3 * this.gk;
      this.strikeHero(r.x, r.z, R * 0.92); this.crush(r.x, r.z, R * 0.8); G.view.shake(0.12); G.audio.play('explode', { x: r.x, vol: 0.6 });
      G.fx.burst(r.x, 0.5, r.z, { n: 8, colors: [HOT, W, 0xff8098], speed: [3, 10], up: [4, 11], size: [0.3, 0.6], shape: 2, g: 20 }); G.fx.dust(r.x, 0.2, r.z, 4, R * 0.6);
    }
  }

  // —— 双拳：砸空了就卡在地里 ——
  smash() {
    const G = this.G, R = FIST_R * this.gk, x = this.fx, z = this.fz; for (const q of this.hands) { q.mode = 'stuck'; q.t = 0; q.x = q.tx; q.z = q.tz; q.y = -0.5 * this.k; }
    G.view.shake(1); G.audio.play('slam', { x }); G.audio.play('explode', { x, vol: 0.6 }); G.fx.ring(x, z, R * 1.25, { color: W, life: 0.45, width: 0.3 }); G.fx.dust(x, 0.2, z, 30, R * 0.7); this.stake(); this.strikeHero(x, z, R * 0.95); this.crush(x, z, R * 0.9);
    if (this.phase === 2) for (let i = 0; i < 12; i++) this.ball({ x, z, ang: (i + 0.5) / 12 * TAU, speed: 7 * Math.sqrt(this.gk), r: 0.45 * Math.sqrt(this.gk), life: 5 });
    if (this.missed) this.expose(2.6); this.set('stuck');
  }

  // ———————————— 趴下、爬起来、断角 ————————————
  calm() { this.rocks.length = 0; this.vx = this.vz = 0; for (const q of this.hands) q.mode = 'idle'; }
  onDown() { this.calm(); this.set('down'); }
  onWake() { this.phase = Math.min(2, this.phase + 1); this.seq = 0; this.set('wake'); }
  /** 爬起来那一嗓子：吞下去的月亮从脑后亮出来 */
  roar() {
    const G = this.G, k = this.gk; this.halo.visible = true; G.view.shake(0.9); G.view.zoomPunch(0.1); G.audio.play('roar', { x: this.x, pitch: 0.9 + this.phase * 0.12 }); G.fx.ring(this.x, this.z, 9 * k, { color: MOON, life: 0.6, width: 0.3 }); G.fx.dust(this.x, 0.2, this.z, 20, 3 * k);
  }
  /** 第一剑捅得再深，也得留够血爬起来打第二段 */
  bleedable(f) { return this.phase ? super.bleedable(f) : clamp(this.frac - 0.35, 0, f); }
  onTear() {
    const s = this.sites[Math.min(this.tears, 2) - 1], m = this.horns[s.horn]; if (!m.visible) return; m.updateWorldMatrix(true, false); m.visible = false;
    this.G.debris.toss(this.G.arch.get('demonhorn' + s.horn), m.matrixWorld, { dir: s.horn ? 1.2 : -1.2, vh: 9, vy: 15, life: 2.4, big: true }); this.G.audio.play('slice', { n: 5, tip: true, x: this.x });
  }

  // ———————————— 姿态 ————————————
  pose(dt) {
    const G = this.G, st = this.dying ? 'dying' : this.state, c = this.c, k = this.k, t = this.t, side = -(this.vx * Math.cos(this.ang) - this.vz * Math.sin(this.ang)); let lean = 0.06, head = 0, sink = 0, roll = clamp(side * 0.05, -0.16, 0.16), lift = 0, kk = 5;
    switch (st) {
      case 'slap': lean = 0.16; head = 0.1; break;
      case 'swipe': { const s = this.sw.q.s, on = this.st > this.T; lean = on ? 0.3 : 0.1; roll = s * (on ? 0.3 : -0.28); kk = on ? 14 : 6; break; }
      case 'rain': lean = -0.16; head = -0.45; lift = 0.6; break;
      case 'fists': { const on = this.st > this.T - 0.16; lean = on ? 0.5 : -0.3; head = on ? 0 : -0.2; lift = 1; kk = on ? 20 : 6; break; }
      case 'stuck': lean = 0.46 + Math.sin(t * 13) * 0.08; head = 0.1; roll = Math.sin(t * 9) * 0.06; sink = -0.35; kk = 10; break;
      case 'wake': lean = this.st < 0.5 ? 0.4 : -0.25; head = this.st < 0.5 ? 0.2 : -0.5; lift = 1.2; kk = 9; break;
      case 'down': lean = 0; head = 0; kk = 9; break;
      case 'dying': lean = 0.3; head = 0.02; sink = -0.95; roll = Math.sin(t * 33) * 0.012; kk = 4; this.y = damp(this.y, 0, 9, dt); this.turn(0, 6, dt); this.rise = damp(this.rise, 0, 8, dt); break;
    }
    for (const [n, v] of [['lean', lean], ['head', head], ['sink', sink], ['roll', roll]]) c[n] = damp(c[n], v, kk, dt);
    // 趴下：整个人往前拍在地上，脸仰起来冲着镜头
    const down = st === 'down'; this.fall = down ? Math.min(1, this.fall + dt / 0.55) : damp(this.fall, 0, st === 'dying' ? 12 : 7, dt); const f = ease.inQuad(this.fall), bob = Math.sin(t * 1.9) * 0.14 * (1 - f) * (st === 'dying' ? 0 : 1), j = st === 'dying' ? 0.5 : 0;
    if (down) this.at(0.55, () => { G.view.shake(0.8); G.audio.play('slam', { x: this.x }); G.fx.dust(this.x, 0.2, this.z, 26, 3.5 * k); });
    const D = this.slump(0.22 * f), q = 1 - 0.2 * f; this.rig.scale.setScalar(k * q); this.rig.position.set(D.x * this.gk + j ? Math.sin(t * 47) * 0.07 * j : 0, this.rise + (c.sink + bob + f * 1.5) * k, D.z * this.gk + (j ? Math.cos(t * 41) * 0.05 * j : 0) - f * 3.2 * k * q); this.rig.rotation.x = f * FALL;
    this.torso.rotation.set(c.lean, 0, c.roll); this.head.rotation.set(c.head - c.lean * 0.6 - 0.14 - f * (FALL + 0.35), clamp(angDiff(this.ang, this.toHero()), -0.6, 0.6) * (st === 'dying' || down ? 0 : 0.8), Math.sin(t * 1.3) * 0.03 + f * 0.16, 'YXZ');
    this.cloak.update(dt, t, 0.35 + Math.hypot(this.vx, this.vz) * 0.12, clamp(side * 0.2, -1, 1), lift, 0.1 - c.sink - this.rise / k);
    // 越往后越亮越凶：第二段脑后一轮月，第三段烧起来
    const w = this.hue = damp(this.hue, this.phase / 2, 2, dt), pul = st === 'dying' ? (Math.sin(t * 27) > 0.1 ? 1 : 0.6) : 1; this.kb = damp(this.kb, K0 * (1 + this.phase * 0.09), 3, dt); this.size = 4.8 * this.kb / K0;
    this.glow.color.set(PINK).lerp(C.set(MOON), w).multiplyScalar(pul); this.eyeM.color.set(down ? 0x7a5a50 : st === 'dying' ? 0xffb04a : this.phase === 2 ? 0xff7a2a : 0xffe84a).multiplyScalar(pul); this.eyes.scale.set(1, down ? 0.45 : 1, 1); this.eyes.position.y = down ? 0.08 : 0; this.orb.scale.setScalar(1 + Math.sin(t * 5) * 0.07);
    this.mat.color.setRGB(1 + w * 0.3, 1 + w * 0.22, 1 + w * 0.12); this.mat.emissive.setRGB(0.13 * w, 0.01 * w, 0.12 * w); this.skin.color.copy(this.mat.color); this.skin.emissive.copy(this.mat.emissive); this.skin.userData.flash.value = this.openT > 0 ? 0 : Math.min(1, this.flash * 0.5); this.cloak.mat.color.setRGB(1 + w * 0.5, 1 + w * 0.5, 1); this.cloak.mat.emissive.setRGB(0.24 * w, 0.03 * w, 0.02 * w);
    if (this.halo.visible) { this.halo.rotation.z = Math.PI + Math.sin(t * 0.8) * 0.16; this.halo.position.y = 1.25 + Math.sin(t * 2) * 0.08; }
    if (this.phase === 2 && !down && st !== 'dying' && Math.random() < dt * 12) G.fx.burst(this.x, 1, this.z, { n: 1, colors: [MOON, 0xffa03a, PINK], r: 2 * k, speed: [0, 1], up: [4, 9], size: [0.4, 0.8], shape: 4, g: -3, life: [0.4, 0.7] });
    this.poseHands(dt, st);
    this.batch.begin(); for (const r of this.rocks) { const q = (r.life - r.t) / 0.4; if (q < 1 && q > 0) this.batch.push(M.compose(P.set(r.x + r.dx * q, 20 * q + 0.6, r.z - 9 * q), Q.setFromEuler(E.set(r.rx + r.t * 7, 0, r.rz + r.t * 5, 'XYZ')), SC.setScalar(r.s)), null, 0.15); } this.batch.end();
  }
  /** 双手：在世界坐标里各忙各的，再换算进 group 局部空间 */
  poseHands(dt, st) {
    const k = this.k, sa = Math.sin(this.ang), ca = Math.cos(this.ang), t = this.t;
    for (const q of this.hands) {
      q.t += dt; q.flash = Math.max(0, q.flash - dt * 7);
      // lx,ly,lz：相对身体的目标位置；pit 前俯 rol 侧翻
      let lx = q.s * 3.75, ly = 2 + Math.sin(t * 2.1 + q.i * 2) * 0.22, lz = 1.9, pit = 0.42, rol = q.s * -0.12, yaw = -q.s * 0.2, m = 7, free = true;
      if (st === 'dying') { lx = q.s * 3.2; ly = 0; lz = 2.7; pit = rol = 0; yaw = -q.s * 0.35; m = 9; }
      else if (st === 'down') { const D = this.slump(0.22), i = this.gk / k; lx = q.s * 3.5 + D.x * i; ly = 0; lz = 1.1 + D.z * i; pit = 0; rol = 0; yaw = q.s * 0.35; m = 13; }
      else if (st === 'intro') { const e = clamp((this.st - (q.i ? 0.8 : 0.45)) / 0.3, 0, 1); lx = q.s * 5; lz = 2.6; ly = e < 1 ? -4 + 8.5 * Math.sin(e * Math.PI * 0.75) : 0; pit = e < 1 ? -0.7 : 0; m = 40; if (this.st > 2.1) { ly = 2; m = 6; pit = 0.4; } }
      else if (q.mode === 'slap' || q.mode === 'fist') {
        free = false; const p = clamp(q.t / q.dur, 0, 1), z0 = 0.86, z = q.tz - 0.4 * k; q.x = damp(q.x, q.tx, 9, dt); q.z = damp(q.z, z, 9, dt); q.y = p < z0 ? damp(q.y, 7.2 * k, 8, dt) : (q.top ??= q.y) * (1 - ease.inQuad((p - z0) / (1 - z0)));
        q.pit = damp(q.pit, p < z0 ? -0.55 : 0, p < z0 ? 9 : 30, dt); q.rol = damp(q.rol, 0, 9, dt); q.ang = dampAng(q.ang, angOf(q.tx - this.x, q.tz - this.z), 9, dt);
        if (p >= 1 && q.mode === 'slap') this.land(q, SLAP_R * k);
      } else if (q.mode === 'swipe') { // 掌心立起来，侧着抹过去
        free = false; const on = this.st > this.T; if (!on) { q.x = damp(q.x, q.tx, 9, dt); q.z = damp(q.z, q.tz, 9, dt); } q.y = damp(q.y, on ? 0.5 * k : 1.6 * k + Math.sin(t * 30) * 0.05 * k, on ? 24 : 9, dt); q.pit = damp(q.pit, 0, 9, dt); q.rol = damp(q.rol, q.s * (on ? 0.95 : 0.6), 14, dt); q.ang = dampAng(q.ang, 0, 9, dt);
      } else if (q.mode === 'stuck') { free = false; q.x = q.tx + (this.openT > 0 ? Math.sin(t * 34) * 0.05 * k : 0); q.pit = damp(q.pit, 0.3 + Math.sin(t * 13) * 0.07, 14, dt); q.rol = Math.sin(t * 17) * 0.05; }
      else if (q.mode === 'hold') { free = false; q.y = damp(q.y, 0, 20, dt); q.pit = 0; q.rol = damp(q.rol, 0, 12, dt); if (q.t > 0.8 / this.fast) q.mode = 'idle'; }
      else if (st === 'rain') { lx = q.s * 3.1; ly = 6.9 + Math.sin(t * 9 + q.i) * 0.15; lz = 1; pit = -1.25; }
      else if (st === 'wake') { if (this.st < 0.5) { lx = q.s * 3; ly = 0; lz = 2.6; pit = 0; } else { lx = q.s * 5; ly = 5.6; lz = 0.6; pit = -0.9; rol = q.s * 0.7; } m = 12; }
      if (free) {
        const wx = this.x + (lx * ca + lz * sa) * k, wz = this.z + (lz * ca - lx * sa) * k; q.x = damp(q.x, wx, m, dt); q.y = damp(q.y, ly * k, m, dt); q.z = damp(q.z, wz, m, dt); q.pit = damp(q.pit, pit, m, dt); q.rol = damp(q.rol, rol, m, dt); q.ang = dampAng(q.ang, this.ang + yaw, m, dt);
        if (st === 'dying') { q.x = wx; q.z = wz; } // 终结斩会平移本体，手必须寸步不离
      }
      const dx = q.x - this.x, dz = q.z - this.z, g = q.mesh; g.position.set(dx * ca - dz * sa, q.y - this.y, dx * sa + dz * ca); g.rotation.set(q.pit, q.ang - this.ang, q.rol, 'YXZ'); g.scale.setScalar(k * 0.95);
      q.mat.userData.flash.value = Math.max(this.openT > 0 ? 0 : this.mat.userData.flash.value * 0.6, q.flash * 0.8); q.mat.color.copy(this.mat.color); q.mat.emissive.copy(this.mat.emissive);
      Object.assign(q.part, { x: q.x, z: q.z, r: 1.6 * k, h: q.y + 2 * k, alive: !this.dying && q.y < 4.3 * k && this.state !== 'intro' });
    }
  }

  // ———————————— 收场 ————————————
  onDefeat() { this.calm(); this.state = 'dying'; this.G.audio.play('roar', { x: this.x }); }
  onFinish() {
    const G = this.G; G.splits.cut(this.group, { x: this.x, y: 0, z: this.z }, { x: 1, y: rand(-0.06, 0.06), z: 0 }, { cut: PINK, gap: 4.2, tilt: 0.42, life: 3.6 });
    G.fx.burst(this.x, 5, this.z, { n: 40, colors: [MOON, W], speed: [3, 14], up: [6, 18], size: [0.35, 0.8], shape: 1, g: 8, life: [0.8, 1.6] }); // 吞下去的月亮洒了一地
  }
  dispose() { if (!this.alive) return; this.batch.dispose(); this.rocks.length = 0; super.dispose(); }
}
