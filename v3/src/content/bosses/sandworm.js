// 吞沙长虫：头 + 14 节身体 + 尾，身子沿头走过的路游动，砍到哪一节都算。
// 三招轮着来：直着冲过来咬（红条）、钻地后从脚下冒出来（红圈）、昂起头吐一排沙弹。一头撞上石头、冒头扑了空，就摔懵一会儿。
// 坐标约定：x、z 是世界坐标，hy 与各节 y 是未放大的高度，乘 gk 才是真高度。
import * as THREE from 'three';
import { Boss } from './base.js';
import { boardSize } from '../islands.js';
import { merge, sph, dome, cone, tor, ico, box } from '../../render/geo.js';
import { toonMat, toonMesh } from '../../render/toon.js';
import { SliceBatch } from '../../render/batch.js';
import { TAU, angDiff, angOf, clamp, damp, dampAng, dist2, ease, lerp, rand } from '../../core/util.js';

const COUNT = 14, SP = 1.3, NECK = 1.75, HY = 1.05, DEEP = -3.2, INK = 0x24123f, NP = 260;
const HUE = { shell: 0x0f7f92, shellT: 0x35d6b4, spot: 0xc4ffe4, jaw: 0x0c6f86, flesh: 0xf0805a, fleshT: 0xffc49a, spike: 0xffb81f, spikeT: 0xfff3a8 };
/** 招式次序：挨过那一剑之后换第二套，冲一次变两次，钻一次冒两回 */
const SEQ = [['charge', 'spit', 'dive'], ['dive', 'charge', 'spit', 'charge']];

// ———————————— 模型 ————————————
/** 一节身体：软肉 + 背甲 + 背刺，轴向为 Z。bare 为背甲被掀掉以后，露着肉和一道口子 */
const buildSeg = (bare) => merge([
  { g: sph(1, 14, 9), c: HUE.flesh, ct: HUE.fleshT, s: [0.98, 0.9, 0.86] },
  { g: sph(0.62, 9, 5), c: 0xffd9a0, ct: 0xfff0cc, p: [0, -0.5, 0], s: [1.05, 0.72, 1.2] },
  ...(bare ? [{ g: sph(0.5, 9, 5), c: 0xb3204e, ct: 0xe0406a, p: [0.1, 0.6, 0], s: [1.25, 0.72, 0.8], r: [0, 0, -0.1] }, ...[-0.5, 0.05, 0.55].map((x, i) => ({ g: cone(0.17, 0.42, 4), c: HUE.shell, ct: HUE.shellT, p: [x * 1.5, 0.72 - Math.abs(x) * 0.5, i % 2 ? 0.42 : -0.42], r: [i % 2 ? 0.5 : -0.5, 0, -x * 1.2], flat: true }))]
    : [{ g: dome(1.1, 14, 5, 0.56), c: HUE.shell, ct: HUE.shellT, p: [0, -0.04, 0], s: [1, 0.96, 0.6] }, { g: cone(0.24, 0.75, 6), c: HUE.spike, ct: HUE.spikeT, p: [0, 1.22, -0.12], r: [-0.45, 0, 0] }, ...[-1, 1].map((s) => ({ g: sph(0.2, 7, 5), c: HUE.spot, p: [s * 0.52, 0.86, 0.12], s: [1, 0.45, 1], r: [0, 0, -s * 0.5] }))]),
  ...[-1, 1].flatMap((s) => [
    { g: cone(0.17, 0.6, 5), c: HUE.spike, ct: HUE.spikeT, p: [s * 1.12, 0.32, 0], r: [0, 0, -s * 1.15] },
    { g: cone(0.2, 0.5, 5), c: HUE.flesh, ct: HUE.fleshT, p: [s * 0.82, -0.62, 0.1], r: [Math.PI, 0, s * 0.5] },
  ]),
]);
/** 头骨：圆脑壳 + 环刺 + 嘴腔。嘴朝 +Z */
const buildSkull = () => merge([
  { g: sph(1.5, 18, 13), c: HUE.flesh, ct: HUE.fleshT, s: [1.02, 0.92, 0.98] },
  { g: dome(1.62, 20, 8, 0.54), c: HUE.shell, ct: HUE.shellT, p: [0, -0.02, -0.26], r: [-0.34, 0, 0], s: [1.03, 0.98, 0.9] },
  { g: tor(1.04, 0.24, 8, 20), c: HUE.flesh, ct: HUE.fleshT, p: [0, 0, 1.22] },
  { g: sph(1.04, 14, 8), c: 0x3a0a34, ct: 0x5a1048, p: [0, 0, 1.2], s: [1, 1, 0.32] },
  { g: sph(0.52, 10, 7), c: 0xff3f86, ct: 0xff9ac0, p: [0, -0.36, 1.46], s: [1, 0.7, 0.6] },
  // 一圈小尖牙
  ...Array.from({ length: 12 }, (_, i) => { const a = i / 12 * TAU; return { g: cone(0.13, 0.4, 5), c: 0xffffff, ct: 0xfff3d0, p: [Math.sin(a) * 0.86, Math.cos(a) * 0.86, 1.5], r: [0, 0, Math.PI - a] }; }),
  // 后脑环刺与头角
  ...[-1.15, -0.6, 0, 0.6, 1.15].map((a) => ({ g: cone(0.26, 1.05, 6), c: HUE.spike, ct: HUE.spikeT, p: [Math.sin(a) * 1.45, Math.cos(a) * 1.35, -0.82], r: [-0.85, 0, -a], s: 1 - Math.abs(a) * 0.18 })),
  { g: cone(0.28, 1.0, 7), c: HUE.spike, ct: HUE.spikeT, p: [0, 1.62, 0.55], r: [0.55, 0, 0] },
  // 眼窝与腮红
  ...[-1, 1].flatMap((s) => [
    { g: sph(0.6, 12, 8), c: HUE.shell, ct: HUE.shellT, p: [s * 0.84, 0.92, 0.26], s: [1, 0.9, 0.95] }, { g: sph(0.26, 7, 5), c: HUE.spot, p: [s * 0.62, 1.4, -0.62], s: [1, 0.4, 1], r: [-0.4, 0, -s * 0.35] },
    { g: sph(0.24, 8, 6), c: 0xff5a7a, p: [s * 1.28, 0.28, 0.82], s: [0.5, 0.7, 1] },
  ]),
]);
/** 花瓣颚：铰链在原点，沿 +Z 伸出，内侧是粉色软肉和牙 */
const buildJaw = () => merge([
  { g: sph(0.86, 12, 7), c: HUE.jaw, ct: HUE.shell, p: [0, 0.1, 0.62], s: [0.98, 0.3, 1.0] },
  { g: sph(0.8, 12, 7), c: 0xff5a92, ct: 0xffa0c0, p: [0, -0.02, 0.62], s: [0.94, 0.27, 0.96] },
  { g: sph(0.3, 8, 5), c: HUE.fleshT, p: [0, 0.3, 0.55], s: [0.7, 0.4, 1.7], r: [0.12, 0, 0] },
  { g: cone(0.2, 0.62, 6), c: HUE.spike, ct: HUE.spikeT, p: [0, 0.16, 1.55], r: [Math.PI / 2 + 0.25, 0, 0] },
  ...[[-0.5, 0.62], [0.5, 0.62], [-0.32, 1.08], [0.32, 1.08]].map(([x, z]) => ({ g: cone(0.11, 0.36, 5), c: 0xfff3d0, ct: 0xffffff, p: [x, -0.32, z], r: [Math.PI, 0, 0] })),
]);
// 眼睛朝前上方鼓出来，俯视也能看见它在盯谁
const EY = [0.84, 1.16, 0.44], onEye = (s, d, up = 0.86) => [s * (EY[0] - 0.06), EY[1] + Math.sin(up) * d, EY[2] + Math.cos(up) * d];
const buildEyes = () => merge([-1, 1].flatMap((s) => [
  { g: sph(0.56, 14, 10), c: 0xffffff, p: [s * EY[0], EY[1], EY[2]] }, { g: sph(0.34, 12, 7), c: 0xffb81f, p: onEye(s, 0.44), s: [1, 1, 0.45], r: [-0.86, 0, 0] },
  { g: sph(0.2, 10, 6), c: INK, p: onEye(s, 0.56), s: [0.8, 1.35, 0.45], r: [-0.86, 0, 0] }, { g: sph(0.09, 6, 5), c: 0xffffff, p: [s * EY[0] + 0.12, EY[1] + 0.6, EY[2] + 0.28] },
]));
const buildEyesX = () => merge([-1, 1].flatMap((s) => [{ g: sph(0.56, 14, 10), c: 0xffffff, p: [s * EY[0], EY[1], EY[2]] }, ...[0.78, -0.78].map((r) => ({ g: box(0.74, 0.18, 0.14), c: INK, p: onEye(s, 0.55), r: [-0.86, 0, r] }))]));
/** 眼皮：压低就是凶相 */
const buildLids = () => merge([-1, 1].map((s) => ({ g: dome(0.63, 12, 5, 0.4), c: HUE.jaw, ct: HUE.shell, p: [s * EY[0], EY[1], EY[2]], r: [-0.62, 0, s * 0.42] })));
const buildTail = () => merge([
  { g: cone(0.72, 1.7, 10), c: HUE.fleshT, ct: HUE.flesh, p: [0, 0, -0.5], r: [-Math.PI / 2, 0, 0] }, { g: dome(0.78, 12, 5, 0.55), c: HUE.shell, ct: HUE.shellT, p: [0, -0.02, 0.15], s: [1, 1, 0.75] },
  { g: sph(0.4, 10, 7), c: HUE.shell, ct: HUE.shellT, p: [0, 0.05, -1.4] }, { g: cone(0.2, 0.9, 6), c: HUE.spike, ct: HUE.spikeT, p: [0, 0.1, -2.05], r: [-Math.PI / 2, 0, 0] },
  ...[-1, 1].map((s) => ({ g: cone(0.15, 0.6, 5), c: HUE.spike, ct: HUE.spikeT, p: [s * 0.5, 0.1, -1.5], r: [-0.4, 0, -s * 1.4] })),
]);
const buildMound = () => merge([
  { g: dome(1, 12, 4, 0.5), c: 0xc9b9b0, ct: 0xffffff, s: [1.1, 0.72, 1.1] }, { g: ico(0.3, 0), c: 0xb8a89e, ct: 0xf0e6dc, p: [0.7, 0.42, 0.3], flat: true }, { g: ico(0.22, 0), c: 0xb8a89e, ct: 0xf0e6dc, p: [-0.55, 0.55, -0.35], flat: true }, { g: ico(0.2, 0), c: 0xb8a89e, ct: 0xf0e6dc, p: [-0.2, 0.62, 0.55], flat: true },
]);

/** 惰性构建并缓存 */
const PARTS = { seg: () => buildSeg(false), bare: () => buildSeg(true), skull: buildSkull, jaw: buildJaw, lids: buildLids, tail: buildTail, eyes: buildEyes, eyesX: buildEyesX, mound: buildMound };
const cache = {}, geo = (n) => (cache[n] ??= PARTS[n]());

/** 趴下时身子横着瘫成一个扁扁的弯弯绕，头搭在最前面冲着勇者，从头到尾都在画面里。从头到尾的走向 [x, z]，盘心为原点 */
const LAY = (() => {
  const c = new THREE.CatmullRomCurve3([[0, 2.2], [0, 0.9], [-1.3, 0.5], [-3.2, 1.1], [-4.7, 0.4], [-4.3, -1], [-2.6, -1.3], [-0.6, -1.1], [1.4, -1.3], [3.4, -1.1], [4.9, -0.2], [4.2, 1.1], [2.5, 0.9], [2.4, 2.3], [4, 2.6]].map(([x, z]) => new THREE.Vector3(x, 0, z))), L = c.getLength();
  return (d) => { const u = Math.min(1, d / L), p = c.getPointAt(u), t = c.getTangentAt(u), e = Math.max(0, d - L); return { x: p.x + t.x * e, z: p.z + t.z * e, a: angOf(-t.x, -t.z) }; };
})();

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), S = new THREE.Vector3(), B = { x: 0, y: 0, z: 0 };

export class Sandworm extends Boss {
  /** 预热：每调用一次构建一个部件，全部就绪后返回 true（预警期间逐帧调用，免得登场时卡一下） */
  static prewarm() { for (const n in PARTS) if (!cache[n]) { geo(n); return false; } return true; }

  constructor(G, x, z) {
    super(G, x, z, { id: 'sandworm', name: '吞沙长虫', hp: 3600, color: 0x7ff0cf, cut: 0xffb59a, from: 1, scaled: true });
    if (!G.arch.has('wormspit')) G.arch.define('wormspit', () => merge([{ g: ico(0.5, 1), c: 0xd01848, ct: 0xff8ab0, flat: true }, { g: ico(0.2, 0), c: 0xffffff, p: [0.2, 0.36, 0.12] }]), { max: 120 });
    const mk = (n, shadow = true) => toonMesh(geo(n), { mat: this.mat, shadow });
    this.head = new THREE.Group(); this.head.rotation.order = 'YXZ'; this.group.add(this.head);
    this.skull = mk('skull'); this.lids = mk('lids', false); this.eyes = mk('eyes', false); this.eyesX = mk('eyesX', false); this.head.add(this.skull, this.lids, this.eyes, this.eyesX);
    this.jaws = Array.from({ length: 4 }, (_, i) => { const g = new THREE.Group(), a = i * TAU / 4, m = mk('jaw', false); g.rotation.z = a; g.position.set(-Math.sin(a) * 0.98, Math.cos(a) * 0.98, 1.16); g.add(m); this.head.add(g); return m; });
    const at = new THREE.Object3D(); at.position.set(1.05, 1.75, -0.35); this.head.add(at); this.sites = [{ at, mesh: this.skull, c: [1.1, 1.5, -0.45], r: 1.05, color: 0xffd0b0, deep: 0xc02a5a, chunk: HUE.shell }]; // 那一剑捅进来，右边脑壳缺一块
    this.tail = mk('tail'); this.tail.rotation.order = 'YXZ'; this.group.add(this.tail); this.tp = { x, y: DEEP, z };
    this.segs = Array.from({ length: COUNT }, (_, i) => {
      const mat = toonMat(), mesh = toonMesh(geo('seg'), { mat }); mat.color.setScalar(i % 2 ? 0.88 : 1); mesh.rotation.order = 'YXZ'; this.group.add(mesh);
      const s = { mesh, mat, k: 1.06 - Math.max(0, i - 5) * 0.035, d: NECK + i * SP, x, y: DEEP, z, flash: 0, up: false }; s.part = this.part({ r: 0.95 * s.k * this.gk, h: 1.7 * this.gk, alive: false, noAim: true }); s.part.takeHit = (hit) => this.slash(s, hit); return s;
    });
    // 只有一个能被瞄准的靶子，总贴在离勇者最近的那一截上：十几节身子连着，不能一道雷劈出十几份伤害
    this.core = this.part({ r: 1.5 * this.gk, h: 2.4 * this.gk, alive: false }); this.core.takeHit = (hit) => this.slash(this.close, hit); this.close = null;
    // 头走过的点
    this.path = new Float32Array(NP * 3); this.pi = 0; this.hy = DEEP; this.yaw = this.toHero(); this.pitch = 0; for (let i = 0; i < NP; i++) this.path.set([x, DEEP, z], i * 3);
    const gr = G.stage?.def.ground ?? {}; this.sand = new THREE.Color(gr.top3 ?? gr.top ?? 0xffc27a).lerp(new THREE.Color(0xffffff), 0.15); this.dirt = [gr.top ?? 0xf0a050, gr.top3 ?? 0xffd08a, gr.side ?? 0xb8754a];
    this.batch = new SliceBatch(G.view.scene, geo('mound'), { max: 48, cut: 0xffffff }); this.mounds = []; this.moundD = 0; this.home = { x, z };
    this.size = 2.9; this.body0 = 2.1; this.rear = this.rearTo = 0; this.jaw = this.jawTo = 0; this.pitchTo = 0; this.side = Math.random() < 0.5 ? 1 : -1; this.mad = 0; this.crushT = 0; this.set('intro');
  }
  get lying() { return 4.1 * this.gk; }
  topAt(v) { return this.head.localToWorld(v.set(0, 2.9, 0)); }
  /** 一刀扫过好几节也只算一下；招式只认靶子那一截 */
  slash(s, hit) {
    if (s !== this.close && hit.raw) return { blocked: true }; if (s) s.flash = 1;
    if (!hit.raw && hit.swing) { if (this.cutBy === hit.swing && this.cutKind === hit.kind) return {}; this.cutBy = hit.swing; this.cutKind = hit.kind; }
    return this.hit(this.core, hit);
  }

  // ———————————— 出招 ————————————
  think(dt) {
    const G = this.G, h = G.hero, K = this.gk, st = this.st, fast = this.hasteK * (1 + this.mad * 0.12); this.jawTo = 0.06; this.rearTo = 0; this.pitchTo = 0.12;
    switch (this.state) {
      case 'intro': // 沙包拱过来，破土腾空
        if (!this.from) { const a = st * 4, r = 6 * K * (1 - st * 0.6); this.yaw = dampAng(this.yaw, angOf(this.home.x + Math.sin(a) * r - this.x, this.home.z + Math.cos(a) * r - this.z), 9, dt); this.go(13 * K, dt); G.view.shake(dt * 1.5); if (st > 0.8) { this.splash(this.x, this.z, 3); this.leap(9 * K, 7, true); } }
        else if (this.arc()) { this.splash(this.x, this.z, 2.6); G.view.shake(0.6); G.audio.play('slam', { x: this.x }); this.set('rise'); }
        break;
      case 'rise': // 昂起头吼一嗓子
        this.rearTo = 1.1; this.jawTo = 1.2 + Math.sin(this.t * 40) * 0.06; this.pitchTo = 0.35; this.yaw = dampAng(this.yaw, this.toHero(), 7, dt);
        if (!this.done && st > 0.15) { this.done = true; G.audio.play('roar', { x: this.x }); G.view.shake(0.5); G.fx.ring(this.x, this.z, 9 * K, { color: 0xffffff, life: 0.45 }); } if (st > 0.75) this.rest();
        break;
      case 'slither': { // 绕着勇者游，把身子亮出来给人砍
        const a = angOf(this.x - h.x, this.z - h.z), n = clamp((this.distHero() / K - 6) * 0.25, -1.2, 1.2), t = a + this.side * Math.PI / 2; let want = angOf(Math.sin(t) - Math.sin(a) * n, Math.cos(t) - Math.cos(a) * n) + Math.sin(this.t * 3.4) * 0.45; if (G.world.outside(this.x, this.z, 5)) want = this.toHero();
        this.yaw = dampAng(this.yaw, want, 3.6, dt); this.go(7 * K * fast, dt); if (st > this.gap) this.next();
        break;
      }
      case 'aim': // 往后一缩，张大嘴。红线画到哪就冲到哪
        this.jawTo = 1.05; this.rearTo = 0.45 * Math.sin(Math.min(1, st / this.w * 1.3) * Math.PI * 0.62); this.yaw = dampAng(this.yaw, this.dir, 12, dt); this.go(-2.4 * K, dt); if (st > this.w) { this.x = this.ax; this.z = this.az; this.gone = 0; this.set('charge'); G.audio.play('bossjump', { x: this.x }); }
        break;
      case 'charge': {
        const d = Math.min(30 * Math.sqrt(K) * fast * dt, this.run - this.gone); this.gone += d; this.yaw = this.dir; this.jawTo = 1.1; this.x += Math.sin(this.dir) * d; this.z += Math.cos(this.dir) * d; G.fx.dust(this.x, 0.2, this.z, 1, 1.2 * K, this.dirt[1]);
        this.crush(1.5 * K, this.wall); this.strikeHero(this.x, this.z, 1.35 * K); if (this.gone >= this.run - 0.01) this.bonk();
        break;
      }
      case 'gulp': // 咬了个空，趴在原地喘
        this.jawTo = st < 0.16 ? 0 : 0.7; this.go(6 * K * Math.max(0, 1 - st / 0.4), dt); if (this.left > 0 ? st > 0.4 : st > 1) { if (this.left-- > 0) this.lunge(); else this.rest(); }
        break;
      case 'spit': { // 先猛吸一口沙，再扇形吐出去
        const w = this.w; this.rearTo = 1; this.pitchTo = -0.25; this.jawTo = st < w ? 0.4 + 0.8 * st / w : 0.85; this.yaw = dampAng(this.yaw, this.toHero(), 4.5, dt);
        if (st < w && Math.random() < dt * 24) { const a = rand(TAU), r = 4.5 * K; G.fx.burst(this.x + Math.sin(a) * r, 1.5, this.z + Math.cos(a) * r, { n: 1, colors: this.dirt, ang: a + Math.PI, spread: 0.1, speed: [9 * K, 13 * K], up: [2, 5], size: [0.2, 0.4], shape: 2, g: 6, life: [0.3, 0.45] }); }
        if (st > w && this.n > 0 && (this.fire -= dt) <= 0) {
          this.fire = 0.52 / fast; this.n--; this.jaw = 1.4; const N = 5 + Math.min(2, this.hard), q = Math.sqrt(K), wide = 0.95, off = this.n % 2 ? wide / (N - 1) / 2 : 0, x = this.x + Math.sin(this.yaw) * 1.6 * K, z = this.z + Math.cos(this.yaw) * 1.6 * K; G.audio.play('spit', { x: this.x });
          for (let i = 0; i < N; i++) G.shots.fire({ x, z, y: 1.1, ang: this.yaw - wide / 2 + wide * i / (N - 1) + off, speed: (7.6 + this.hard * 1.7) * q, r: 0.42 * q, scale: 1.1 * q, spin: 7, arch: 'wormspit', color: 0xff5a86, life: 6 });
        }
        if (!this.n && this.fire < -0.6) this.rest(); else if (!this.n) this.fire -= dt;
        break;
      }
      case 'dive': // 一头扎进沙里
        this.go(11 * K, dt); this.hy = lerp(HY, DEEP, ease.inQuad(clamp(st / 0.42, 0, 1))); this.pitchTo = -0.9; if (st > 0.42) this.set('under');
        break;
      case 'under': { // 沙包追着人拱过来
        this.hy = DEEP; const d = this.distHero(); this.yaw = dampAng(this.yaw, this.toHero(), 9, dt); this.go(Math.min(17 * K * fast, d * 7), dt); G.view.shake(dt * 1.1);
        if ((st > 0.35 && d < 2 * K) || st > 0.8) { const v = Math.min(1, 6 / (Math.hypot(h.vx, h.vz) || 1)) * 0.25; this.c = { x: h.x + h.vx * v, z: h.z + h.vz * v }; G.world.clampIn(this.c, 4); this.w = this.W(1.05); this.warn('circle', this.c.x, this.c.z, { r: 2.8 * K, life: this.w }); this.set('lurk'); G.audio.play('warning', { vol: 0.5 }); }
        break;
      }
      case 'lurk':
        this.x = damp(this.x, this.c.x, 9, dt); this.z = damp(this.z, this.c.z, 9, dt); this.hy = DEEP + 1.3 * ease.inQuad(clamp(st / this.w, 0, 1)); G.view.shake(dt * 2);
        if (Math.random() < dt * 30) G.fx.burst(this.c.x, 0.2, this.c.z, { n: 1, colors: this.dirt, r: 2.2 * K, speed: [0, 2], up: [3, 8], size: [0.14, 0.3], shape: 2, g: 20 });
        if (st > this.w) { this.x = this.c.x; this.z = this.c.z; this.stake(); this.strikeHero(this.x, this.z, 2.8 * K); this.splash(this.x, this.z, 3); this.leap(7 * K, 6.5, --this.left <= 0); }
        break;
      case 'leap':
        this.jawTo = st < 0.5 ? 1.2 : 0.6; if (!this.arc()) break;
        if (!this.last) { this.splash(this.x, this.z, 1.6); this.set('under'); break; }
        this.splash(this.x, this.z, 2.4); G.audio.play('slam', { x: this.x }); G.view.shake(0.4); this.set('dazed'); if (this.missed) this.expose(2.4 - this.hard * 0.15);
        break;
      case 'dazed': // 摔懵了，下巴搁在地上
        this.jawTo = 0.75 + Math.sin(this.t * 5) * 0.08; this.pitchTo = 0.35; this.go(9 * K * Math.max(0, 1 - st / 0.6), dt); this.yaw += Math.sin(this.t * 4) * dt * 0.5; if (this.openT <= 0 && st > 0.8) this.rest();
        break;
    }
    this.press(dt); if (this.hy > 0 && this.state !== 'charge' && this.state !== 'down' && (this.crushT -= dt) <= 0) { this.crushT = 0.1; this.crush(1.7 * K); }
  }
  next() {
    const L = SEQ[this.mad]; this.done = false; switch (L[this.seq++ % L.length]) {
      case 'charge': this.left = this.mad; this.lunge(); break;
      case 'spit': this.w = this.W(0.95); this.n = 3 + this.mad; this.fire = 0; this.set('spit'); this.G.audio.play('charge', { x: this.x }); break;
      case 'dive': this.left = 1 + this.mad; this.splash(this.x + Math.sin(this.yaw) * 2 * this.gk, this.z + Math.cos(this.yaw) * 2 * this.gk, 1.4); this.set('dive'); this.G.audio.play('burrow', { x: this.x }); break;
    }
  }
  rest() { this.side = Math.random() < 0.5 ? 1 : -1; this.gap = (this.mad ? 1.5 : 1.9) / this.hasteK; this.set('slither'); }
  /** 瞄准一条直线：前面有石头就画到石头为止 */
  lunge() {
    const K = this.gk, a = this.dir = this.toHero(), q = this.track(a, clamp(this.distHero() + 7 * K, 11 * K, 60), 1.3 * K); this.wall = q.prop; this.run = Math.max(q.prop ? q.d - 0.6 * K : q.edge ? q.d - 3 : q.d, 2); this.w = this.W(0.9); this.ax = this.x; this.az = this.z;
    this.bar('line', this.x, this.z, { len: this.run + 1.5 * K, ang: a, half: 1.5 * K, life: this.w }); this.set('aim'); this.G.audio.play('charge', { x: this.x });
  }
  /** 冲到头：前面真有石头就撞懵，没有就咬个空 */
  bonk() {
    const G = this.G, w = this.wall?.alive ? this.wall : null, K = this.gk; this.wall = null; this.unbar(); if (!w) { G.audio.play('bite', { x: this.x }); G.view.shake(0.25); this.set('gulp'); return; }
    if (!w.def.landmark) G.world.cutProp(w, this.dir, { kind: 'blast' }); G.view.shake(0.8); G.audio.play('slam', { x: this.x }); G.fx.ring(this.x, this.z, 5 * K, { color: 0xffffff, life: 0.4 }); G.fx.dust(this.x, 0.4, this.z, 14, 1.6 * K, this.dirt[1]); this.left = 0; this.set('dazed'); this.st = 0.6; this.expose(2.4 - this.hard * 0.15);
  }
  go(v, dt) {
    this.x += Math.sin(this.yaw) * v * dt; this.z += Math.cos(this.yaw) * v * dt; this.G.world.clampIn(this, 3);
    if (this.hy < -0.5 && (this.moundD += v * dt) > 0.85 * this.gk) { this.moundD = 0; this.mound(this.x + rand(-0.3, 0.3), this.z + rand(-0.3, 0.3), rand(1.15, 1.6) * this.gk, 0.9); }
  }
  mound(x, z, s, life) { if (this.mounds.length < 46) this.mounds.push({ x, z, s, life, t: 0, a: rand(TAU) }); }
  /** 沙土喷溅。r 按未放大的尺寸给 */
  splash(x, z, r) {
    const G = this.G, K = this.gk, q = r * Math.sqrt(K); G.fx.dust(x, 0.2, z, 6 * r, q * 0.8, this.dirt[1]); G.fx.burst(x, 0.3, z, { n: 8 * r, colors: this.dirt, r: q, speed: [2, 5 + q], up: [5, 9 + q * 2], size: [0.18, 0.46], shape: 2, g: 22 }); G.view.shake(0.12 * r);
    if (r > 2) { G.audio.play('emerge', { x }); for (let i = 0; i < 7; i++) { const a = i / 7 * TAU; this.mound(x + Math.sin(a) * r * 0.85 * K, z + Math.cos(a) * r * 0.85 * K, 1.25 * K, 1.4); } this.crush(r * K); }
  }
  /** 庞然大物碾过：清掉身下的小东西，地标留着 */
  crush(r, skip) { const G = this.G; for (const p of [...G.world.near(this.x, this.z, r)]) if (p !== skip && !p.def.landmark && Math.hypot(p.x - this.x, p.z - this.z) < r + p.r * 0.6) G.world.cutProp(p, angOf(p.x - this.x, p.z - this.z), { kind: 'sweep', quiet: true }); }
  /** 身子只把人挤开，不伤人 */
  press(dt) {
    const h = this.G.hero, K = this.gk, hr = h.r * h.scale; if (h.dash || !h.alive || this.downed) return;
    const push = (x, z, r) => { const dx = h.x - x, dz = h.z - z, d = Math.hypot(dx, dz) || 0.01; if (d < r) { const p = Math.min(r - d, 9 * K * dt) / d; h.x += dx * p; h.z += dz * p; } };
    if (this.hy > -0.4 && this.hy < 2.4) push(this.x, this.z, 1.35 * K + hr); for (const s of this.segs) if (s.y > -0.5 && s.y < 2.2) push(s.x, s.z, 0.9 * s.k * K + hr);
  }
  /** 从地下跃出：背着勇者划一道拱桥。last=false 则一头扎回地下，接着再来一回 */
  leap(D, H, last) {
    const W = this.G.world, h = this.G.hero, a0 = this.state === 'intro' ? angOf(this.home.x - this.x, this.home.z - this.z) : angOf(this.x - h.x + this.side * 0.7 * this.gk, (this.z - h.z) * 0.4); let a = a0; // 往左右倒：上下看得短，头会栽到画面外头去
    for (let i = 0; i < 8 && W.outside(this.x + Math.sin(a) * D, this.z + Math.cos(a) * D, 5); i++) a = a0 + (i % 2 ? 1 : -1) * (i + 1) * 0.4;
    const to = { x: this.x + Math.sin(a) * D, z: this.z + Math.cos(a) * D }; W.clampIn(to, 5); Object.assign(this, { from: { x: this.x, z: this.z }, to, y0: this.hy, H, last, T: 1.05, yaw: angOf(to.x - this.x, to.z - this.z) }); this.set(this.state === 'intro' ? 'intro' : 'leap');
  }
  /** 推进跃起。返回是否落地 */
  arc() {
    const u = clamp(this.st / this.T, 0, 1), f = u ** 1.4, y1 = this.last ? HY : DEEP; this.x = lerp(this.from.x, this.to.x, f); this.z = lerp(this.from.z, this.to.z, f); this.hy = lerp(this.y0, y1, u) + 4 * this.H * u * (1 - u);
    this.pitchTo = this.pitch = Math.atan2((y1 - this.y0 + 4 * this.H * (1 - 2 * u)) * this.gk, Math.max(2, Math.hypot(this.to.x - this.from.x, this.to.z - this.from.z))); return u >= 1;
  }

  // ———————————— 趴下、起来、缺一块、最后一下 ————————————
  /** 换姿势前记下各节此刻相对 (x,z) 在哪儿，由 pose 平滑地摆过去 */
  grab() {
    const K = this.gk, H = this.head.position; this.mounds.length = 0; this.at = 0; for (const q of [...this.segs, this.tp]) { const m = q.mesh ?? this.tail; q.lx = (q.x - this.x) / K; q.ly = q.y; q.lz = (q.z - this.z) / K; q.rx = m.rotation.x; q.ry = m.rotation.y; }
    this.hl = { x: H.x, y: H.y, z: H.z, a: this.yaw, p: this.head.rotation.x };
  }
  /** 瘫在盘子上沿：先把盘子放得下的地方算好，免得压在岛边上 */
  onDown() {
    const { w, d } = boardSize(this.depth, innerHeight > innerWidth * 1.05), R = this.lying * 0.75 + d, hx = this.x, hz = this.z, c = { x: hx, z: hz + R }, K = this.gk; this.G.world.clampIn(c, Math.max(w, d) + 1.5);
    this.x = c.x; this.z = c.z - R; this.grab(); this.hl.x += (hx - this.x) / K; this.hl.z += (hz - this.z) / K; this.wall = null; this.crush(this.lying); this.set('down');
  }
  /** 接着游：头走过的路按瘫着的样子重铺一遍 */
  onWake() {
    const K = this.gk, A = this.path, cx = this.x, cz = this.z; for (let i = 0; i < NP; i++) { const q = LAY(i * 0.22); A.set([cx + q.x * K, HY * K, cz + q.z * K], (NP - 1 - i) * 3); } this.pi = NP - 1;
    const q = LAY(0); this.x = cx + q.x * K; this.z = cz + q.z * K; this.yaw = 0; this.hy = HY; this.rear = 0; this.mad = 1; this.seq = 0; this.done = false; this.set('rise');
  }
  /** 背甲掀掉一半，露着肉 */
  onTear() { this.segs.forEach((s, i) => { if (i % 2) return; const g = geo('bare'); s.mesh.geometry = g; for (const c of s.mesh.children) if (c.userData.outline) c.geometry = g; }); }
  onDefeat() { this.from = this.wall = null; this.grab(); this.G.view.shake(0.4); }
  /** 切法：身子太高，切面以腰为支点，从头顶正中一路劈到尾 */
  onFinish() { this.G.splits.cut(this.group, { x: this.x, y: 4, z: this.z }, { x: 1, y: rand(-0.04, 0.04), z: 0 }, { cut: this.o.cut, gap: 2.5, tilt: 0.55, life: 3 }); }

  // ———————————— 姿态 ————————————
  pose(dt) {
    const t = this.t, K = this.gk, out = this.dying || this.openT > 0 || this.state === 'dazed'; this.ang = 0; this.y = 0; // 组不旋转，头和身子各自定位
    this.jaw = damp(this.jaw, this.jawTo, 13, dt); this.rear = damp(this.rear, this.rearTo, 8, dt); this.pitch = damp(this.pitch, this.pitchTo, 9, dt);
    if (this.dying) this.poseLast(dt); else if (this.state === 'down') this.poseLay(dt); else this.poseCrawl(dt);
    for (let i = 0; i < 4; i++) this.jaws[i].rotation.x = 0.62 - this.jaw * (i === 0 ? 1.55 : 1.4) + (this.jaw > 0.5 ? Math.sin(t * 22 + i * 1.7) * 0.05 : 0);
    this.eyesX.visible = out; this.eyes.visible = this.lids.visible = !out; this.lids.rotation.x = this.mad ? 0.24 : t % 4 < 0.12 ? 0.35 : 0; // 挨过一剑之后眼皮压着，凶
    this.aimAt(); for (const s of this.segs) { s.flash = Math.max(0, s.flash - dt * 7); s.mat.userData.flash.value = Math.min(1, s.flash * 0.7 + this.flash * 0.15); }
    // 沙包
    const A = this.batch, sc = Math.sin(t * 45) * 0.05 + 1; A.begin();
    for (let i = this.mounds.length - 1; i >= 0; i--) { const m = this.mounds[i]; m.t += dt; if (m.t >= m.life) { this.mounds.splice(i, 1); continue; } const u = m.t / m.life, q = u < 0.18 ? ease.outBack(u / 0.18) : 1 - ease.inQuad((u - 0.18) / 0.82); A.push(M.compose(P.set(m.x, -0.08, m.z), Q.setFromAxisAngle(UP, m.a), S.set(m.s * (0.7 + 0.3 * q), m.s * Math.max(0.02, q), m.s * (0.7 + 0.3 * q))), null, 0, this.sand); }
    if (this.state === 'lurk' && !this.dying) { const u = clamp(this.st / this.w, 0, 1), r = (0.6 + u * 0.7) * sc * K; A.push(M.compose(P.set(this.c.x, -0.05, this.c.z), Q.setFromAxisAngle(UP, 0.4), S.set(r, (0.3 + u * 0.9) * K, r)), null, 0, this.sand); }
    A.end();
  }
  /** 靶子贴到露在地面上、离勇者最近的那一截 */
  aimAt() {
    const h = this.G.hero, K = this.gk, off = this.dying || this.state === 'intro', c = this.core; let best = 1e9; this.close = null; c.alive = false;
    const near = (x, z, r, s) => { const d = Math.sqrt(dist2(x, z, h.x, h.z)) - r; if (d < best) { best = d; c.x = x; c.z = z; c.r = r; c.alive = true; this.close = s; } };
    for (const s of this.segs) { const q = s.part; q.x = s.x; q.z = s.z; q.alive = !off && s.y > -0.45 && s.y < 3.4; if (q.alive) near(s.x, s.z, q.r, s); } if (!off && this.hy > -0.3 && this.hy < 3.4) near(this.x, this.z, 1.5 * K, null);
  }
  /** 沿头走过的路摆放身体 */
  poseCrawl(dt) {
    const A = this.path, t = this.t, K = this.gk, hy = this.hy * K; let i = this.pi * 3; if (Math.hypot(A[i] - this.x, A[i + 1] - hy, A[i + 2] - this.z) > 0.22 * K) { this.pi = (this.pi + 1) % NP; i = this.pi * 3; A[i] = this.x; A[i + 1] = hy; A[i + 2] = this.z; }
    const hd = this.head, sx = Math.sin(this.yaw) * this.rear, sz = Math.cos(this.yaw) * this.rear; hd.position.set(-sx * 1.1, this.hy + this.rear * 2.4, -sz * 1.1); hd.rotation.set(-this.pitch, this.yaw, Math.sin(t * 2.6) * 0.05); hd.visible = this.hy > -1.6;
    // 一次回溯，依次放下每一节与尾巴
    let px = this.x, py = hy, pz = this.z, acc = 0, idx = this.pi, n = 0, left = NP - 1, ax = this.x + hd.position.x * K, ay = hd.position.y * K, az = this.z + hd.position.z * K; const face = (m, x, y, z, ry = 0) => m.rotation.set(-Math.atan2(ay - y, Math.hypot(ax - x, az - z)), angOf(ax - x, az - z) + ry, 0);
    while (n <= COUNT) {
      const s = this.segs[n], want = (s ? s.d : NECK + COUNT * SP + 0.2) * K, qx = A[idx * 3], qy = A[idx * 3 + 1], qz = A[idx * 3 + 2], d = Math.hypot(qx - px, qy - py, qz - pz);
      if (acc + d < want && left > 0) { acc += d; px = qx; py = qy; pz = qz; idx = (idx + NP - 1) % NP; left--; continue; }
      const f = d > 1e-5 ? Math.min(1, (want - acc) / d) : 0; B.x = px + (qx - px) * f; B.y = py + (qy - py) * f; B.z = pz + (qz - pz) * f; n++;
      if (!s) { const m = this.tail, p = this.tp; p.x = B.x; p.y = B.y / K - 0.15; p.z = B.z; m.visible = p.y > -1.4; m.position.set((p.x - this.x) / K, p.y, (p.z - this.z) / K); face(m, p.x, p.y * K, p.z, Math.sin(t * 9) * 0.25); break; }
      const neck = Math.max(0, 1 - (n - 0.4) / 4.2), beat = Math.sin(t * 7 - n * 0.85), m = s.mesh; s.x = B.x - sx * 0.8 * neck * K; s.z = B.z - sz * 0.8 * neck * K; s.y = B.y / K + this.rear * 2.4 * neck ** 1.15 + (B.y > 0.5 * K ? beat * 0.12 : 0) - 0.12;
      const up = s.y > -0.2; if (up !== s.up) { s.up = up; this.G.fx.dust(s.x, 0.2, s.z, 2, 0.8 * K, this.dirt[1]); }
      m.visible = s.y > -1.3; m.position.set((s.x - this.x) / K, s.y, (s.z - this.z) / K); face(m, s.x, s.y * K, s.z); const w = s.k * (1 + beat * 0.035 + s.flash * 0.1); m.scale.setScalar(w); ax = s.x; ay = s.y * K; az = s.z;
    }
  }
  /** 从 grab() 记下的样子摆到目标：u 为 0..1 */
  put(q, m, u, x, y, z, rx, ry, w) { const K = this.gk; m.visible = true; m.position.set(lerp(q.lx, x, u), lerp(q.ly, y, u), lerp(q.lz, z, u)); m.rotation.set(lerp(q.rx, rx, u), q.ry + angDiff(q.ry, ry) * u, 0); if (w) m.scale.setScalar(w); q.x = this.x + m.position.x * K; q.y = m.position.y; q.z = this.z + m.position.z * K; }
  /** 起不来了：瘫成弯弯绕，下巴搁地上，舌头耷拉着 */
  poseLay(dt) {
    this.at += dt; if (this.at > 0.7) { this.flash = 0; for (const s of this.segs) s.flash = 0; } // 世界马上要停住，别停在闪白上
    const u = ease.inOutCubic(clamp(this.at / 0.55, 0, 1)), hop = Math.sin(u * Math.PI) * 0.9, t = this.t, h = this.hl, q = LAY(0), hd = this.head; hd.visible = true; hd.position.set(lerp(h.x, q.x, u), lerp(h.y, 1.05, u) + hop, lerp(h.z, q.z, u)); this.yaw = h.a + angDiff(h.a, 0) * u; hd.rotation.set(lerp(h.p, 0.18, u), this.yaw, 0.2 * u); this.jawTo = 1.05; this.rearTo = 0;
    this.segs.forEach((s, i) => { const p = LAY(s.d), beat = Math.sin(t * 5 - i * 0.6) * 0.03; this.put(s, s.mesh, u, p.x, 0.86 + hop * 0.6 - (1 - s.k) * 0.5, p.z, 0, p.a, s.k * (1.02 + beat)); }); const p = LAY(NECK + COUNT * SP + 0.2); this.put(this.tp, this.tail, u, p.x, 0.62, p.z, 0, p.a);
  }
  /** 终结斩：下半身盘成一圈，上半身直挺挺竖起来，正好让剑从头顶劈到尾 */
  poseLast(dt) {
    this.at += dt; const t = this.t, G = this.G, u = ease.inOutCubic(clamp(this.at / 0.5, 0, 1)), m = 4, r = 2.5, len = G.finisher.on ? G.finisher.len : 10, tall = 1.06 + clamp(Math.log10(len / 10 + 1) * 0.12, 0, 0.16), base = 1.15;
    this.calm = damp(this.calm ?? 1, G.finisher.phase === 'hold' || G.finisher.phase === 'slash' ? 0 : 1, 9, dt); const sway = (y) => Math.sin(t * 2.4 + y * 0.35) * 0.028 * y * this.calm + Math.sin(t * 43 + y) * 0.05; this.jawTo = 0.55 + Math.sin(t * 15) * 0.35; // 剑落下那一瞬吓得立正
    const ring = (i) => Math.PI * 0.86 - (i - m) * (SP * 0.98 / r);
    this.segs.forEach((s, i) => {
      if (i < m) { const y = base + (m - 1 - i) * SP * tall * 0.92; this.put(s, s.mesh, u, sway(y), y, -0.25, -Math.PI / 2 + 0.02, 0); const w = lerp(s.k, 1.04, u); s.mesh.scale.set(w, w, w * tall); }
      else { const a = ring(i), g = (i - m) / (COUNT - m), q = r * Math.min(1, 0.55 + (i - m) * 0.45); this.put(s, s.mesh, u, Math.sin(a) * q, 0.86 - g * 0.1, Math.cos(a) * q, 0, a + Math.PI / 2, lerp(s.k, 0.98 - (i - m) * 0.03, u)); }
    });
    const a = ring(COUNT) - 0.12; this.put(this.tp, this.tail, u, Math.sin(a) * r, 0.7, Math.cos(a) * r, Math.sin(t * 12) * 0.2 - 0.2, a + Math.PI / 2 + Math.sin(t * 17) * 0.3);
    const hy = base + (m - 1) * SP * tall * 0.92 + 1.45, h = this.hl, hd = this.head; hd.visible = true; hd.position.set(lerp(h.x, sway(hy), u), lerp(h.y, hy, u), lerp(h.z, 0.15, u)); hd.rotation.set(lerp(h.p, 0.22, u), h.a + angDiff(h.a, 0) * u, Math.sin(t * 3.1) * 0.1 * this.calm);
  }

  dispose() { if (this.alive) this.batch.dispose(); super.dispose(); }
}
