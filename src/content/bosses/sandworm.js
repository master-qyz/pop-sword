// 吞沙长虫：头 + 14 节身体 + 尾，身体沿头的轨迹游动。砍断一节，那一节的长度就归你的剑。
// 招式：张嘴冲咬 / 吐沙弹幕 / 遁地突袭 / 环绕绞杀。头只有张嘴和摔懵时才是弱点。
import * as THREE from 'three';
import { Boss } from './base.js';
import { crushProps, stealLen } from './treant.js';
import { merge, sph, dome, cone, tor, ico, box } from '../../render/geo.js';
import { toonMat, toonMesh } from '../../render/toon.js';
import { SliceBatch } from '../../render/batch.js';
import { TAU, angDiff, angOf, clamp, damp, dampAng, ease, lerp, rand } from '../../core/util.js';

const COUNT = 14, SP = 1.3, NECK = 1.75, HY = 1.05, DEEP = -3.2, INK = 0x24123f;
// 三套甲色：青绿 → 恼羞成紫 → 气到通红
const SKIN = [
  { shell: 0x0f7f92, shellT: 0x35d6b4, spot: 0xc4ffe4, jaw: 0x0c6f86, flesh: 0xf0805a, fleshT: 0xffc49a, spike: 0xffb81f, spikeT: 0xfff3a8, fx: 0x7ff0cf },
  { shell: 0x5a24b4, shellT: 0xa668f7, spot: 0xecd8ff, jaw: 0x4c1f9c, flesh: 0xf0708a, fleshT: 0xffc0b8, spike: 0xffd22e, spikeT: 0xffffff, fx: 0xc79bff },
  { shell: 0xa30d4a, shellT: 0xff4a78, spot: 0xffd9c0, jaw: 0x8e0a44, flesh: 0xff9a4a, fleshT: 0xffe08a, spike: 0xfff0b0, spikeT: 0xffffff, fx: 0xff7a9a },
];
// 每阶段：游走时长、速度、招式循环
const PHASE = [
  { gap: 1.7, spd: 7, seq: ['charge', 'spit', 'dive', 'spit'] },
  { gap: 1.25, spd: 8.2, seq: ['coil', 'dive', 'charge', 'spit'] },
  { gap: 0.9, spd: 9.5, seq: ['charge', 'dive', 'coil', 'spit'] },
];

// ———————————— 模型 ————————————
/** 一节身体：软肉 + 背甲 + 背刺，轴向为 Z */
const buildSeg = (k) => merge([
  { g: sph(1, 14, 9), c: k.flesh, ct: k.fleshT, s: [0.98, 0.9, 0.86] },
  { g: sph(0.62, 9, 5), c: 0xffd9a0, ct: 0xfff0cc, p: [0, -0.5, 0], s: [1.05, 0.72, 1.2] },
  { g: dome(1.1, 14, 5, 0.56), c: k.shell, ct: k.shellT, p: [0, -0.04, 0], s: [1, 0.96, 0.6] },
  { g: cone(0.24, 0.75, 6), c: k.spike, ct: k.spikeT, p: [0, 1.22, -0.12], r: [-0.45, 0, 0] },
  ...[-1, 1].flatMap((s) => [
    { g: cone(0.17, 0.6, 5), c: k.spike, ct: k.spikeT, p: [s * 1.12, 0.32, 0], r: [0, 0, -s * 1.15] },
    { g: sph(0.2, 7, 5), c: k.spot, p: [s * 0.52, 0.86, 0.12], s: [1, 0.45, 1], r: [0, 0, -s * 0.5] },
    { g: cone(0.2, 0.5, 5), c: k.flesh, ct: k.fleshT, p: [s * 0.82, -0.62, 0.1], r: [Math.PI, 0, s * 0.5] },
  ]),
]);
/** 头骨：圆脑壳 + 环刺 + 嘴腔。嘴朝 +Z */
const buildSkull = (k) => merge([
  { g: sph(1.5, 18, 13), c: k.flesh, ct: k.fleshT, s: [1.02, 0.92, 0.98] },
  { g: dome(1.62, 20, 8, 0.54), c: k.shell, ct: k.shellT, p: [0, -0.02, -0.26], r: [-0.34, 0, 0], s: [1.03, 0.98, 0.9] },
  { g: tor(1.04, 0.24, 8, 20), c: k.flesh, ct: k.fleshT, p: [0, 0, 1.22] },
  { g: sph(1.04, 14, 8), c: 0x3a0a34, ct: 0x5a1048, p: [0, 0, 1.2], s: [1, 1, 0.32] },
  { g: sph(0.52, 10, 7), c: 0xff3f86, ct: 0xff9ac0, p: [0, -0.36, 1.46], s: [1, 0.7, 0.6] },
  // 一圈小尖牙
  ...Array.from({ length: 12 }, (_, i) => { const a = i / 12 * TAU; return { g: cone(0.13, 0.4, 5), c: 0xffffff, ct: 0xfff3d0, p: [Math.sin(a) * 0.86, Math.cos(a) * 0.86, 1.5], r: [0, 0, Math.PI - a] }; }),
  // 后脑环刺与头角
  ...[-1.15, -0.6, 0, 0.6, 1.15].map((a) => ({ g: cone(0.26, 1.05, 6), c: k.spike, ct: k.spikeT, p: [Math.sin(a) * 1.45, Math.cos(a) * 1.35, -0.82], r: [-0.85, 0, -a], s: 1 - Math.abs(a) * 0.18 })),
  { g: cone(0.28, 1.0, 7), c: k.spike, ct: k.spikeT, p: [0, 1.62, 0.55], r: [0.55, 0, 0] },
  // 眼窝与腮红
  ...[-1, 1].flatMap((s) => [
    { g: sph(0.6, 12, 8), c: k.shell, ct: k.shellT, p: [s * 0.84, 0.92, 0.26], s: [1, 0.9, 0.95] }, { g: sph(0.26, 7, 5), c: k.spot, p: [s * 0.62, 1.4, -0.62], s: [1, 0.4, 1], r: [-0.4, 0, -s * 0.35] },
    { g: sph(0.24, 8, 6), c: 0xff5a7a, p: [s * 1.28, 0.28, 0.82], s: [0.5, 0.7, 1] },
  ]),
]);
/** 花瓣颚：铰链在原点，沿 +Z 伸出，内侧是粉色软肉和牙 */
const buildJaw = (k) => merge([
  { g: sph(0.86, 12, 7), c: k.jaw, ct: k.shell, p: [0, 0.1, 0.62], s: [0.98, 0.3, 1.0] },
  { g: sph(0.8, 12, 7), c: 0xff5a92, ct: 0xffa0c0, p: [0, -0.02, 0.62], s: [0.94, 0.27, 0.96] },
  { g: sph(0.3, 8, 5), c: k.fleshT, p: [0, 0.3, 0.55], s: [0.7, 0.4, 1.7], r: [0.12, 0, 0] },
  { g: cone(0.2, 0.62, 6), c: k.spike, ct: k.spikeT, p: [0, 0.16, 1.55], r: [Math.PI / 2 + 0.25, 0, 0] },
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
const buildLids = (k) => merge([-1, 1].map((s) => ({ g: dome(0.63, 12, 5, 0.4), c: k.jaw, ct: k.shell, p: [s * EY[0], EY[1], EY[2]], r: [-0.62, 0, s * 0.42] })));
const buildTail = (k) => merge([
  { g: cone(0.72, 1.7, 10), c: k.fleshT, ct: k.flesh, p: [0, 0, -0.5], r: [-Math.PI / 2, 0, 0] }, { g: dome(0.78, 12, 5, 0.55), c: k.shell, ct: k.shellT, p: [0, -0.02, 0.15], s: [1, 1, 0.75] },
  { g: sph(0.4, 10, 7), c: k.shell, ct: k.shellT, p: [0, 0.05, -1.4] }, { g: cone(0.2, 0.9, 6), c: k.spike, ct: k.spikeT, p: [0, 0.1, -2.05], r: [-Math.PI / 2, 0, 0] },
  ...[-1, 1].map((s) => ({ g: cone(0.15, 0.6, 5), c: k.spike, ct: k.spikeT, p: [s * 0.5, 0.1, -1.5], r: [-0.4, 0, -s * 1.4] })),
]);
const buildMound = () => merge([
  { g: dome(1, 12, 4, 0.5), c: 0xc9b9b0, ct: 0xffffff, s: [1.1, 0.72, 1.1] }, { g: ico(0.3, 0), c: 0xb8a89e, ct: 0xf0e6dc, p: [0.7, 0.42, 0.3], flat: true }, { g: ico(0.22, 0), c: 0xb8a89e, ct: 0xf0e6dc, p: [-0.55, 0.55, -0.35], flat: true }, { g: ico(0.2, 0), c: 0xb8a89e, ct: 0xf0e6dc, p: [-0.2, 0.62, 0.55], flat: true },
]);

/** 部件表（带甲色的每套一份）：惰性构建并缓存 */
const PARTS = { eyes: buildEyes, eyesX: buildEyesX, mound: buildMound };
SKIN.forEach((k, i) => Object.assign(PARTS, { ['seg' + i]: () => buildSeg(k), ['skull' + i]: () => buildSkull(k), ['jaw' + i]: () => buildJaw(k), ['lids' + i]: () => buildLids(k), ['tail' + i]: () => buildTail(k) }));
const cache = {}, geo = (k) => (cache[k] ??= PARTS[k]());

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), S = new THREE.Vector3();
const BUSY = new Set(['intro', 'roar', 'shock', 'dive', 'under', 'lurk', 'leap']); // 这些状态里不插入阶段转换
const NP = 420, B = { x: 0, y: 0, z: 0 };

export class Sandworm extends Boss {
  /** 预热：每调用一次构建一个部件，全部就绪后返回 true（可在 Boss 预警期间逐帧调用，避免登场卡顿） */
  static prewarm() { for (const k in PARTS) if (!cache[k]) { geo(k); return false; } return true; }

  constructor(G, x, z) {
    super(G, x, z, { kind: 'bolt', food: 'scorpion', id: 'sandworm', name: '吞沙长虫', hp: 3600, color: 0x7ff0cf, cut: 0xffb59a });
    SKIN.forEach((k, i) => { if (!G.arch.has('wormseg' + i)) G.arch.define('wormseg' + i, () => geo('seg' + i).clone(), { max: 34, cut: 0xffb59a }); });
    while (!Sandworm.prewarm()); // 三套甲色一次备齐，变色时不卡
    if (!G.arch.has('wormspit')) G.arch.define('wormspit', () => merge([{ g: ico(0.5, 1), c: 0xf0a030, ct: 0xfff6b0, flat: true }, { g: ico(0.2, 0), c: 0xffffff, p: [0.2, 0.36, 0.12] }]), { max: 160 });
    this.skin = 0; this.phase = 0;
    // 头
    this.head = new THREE.Group(); this.head.rotation.order = 'YXZ'; this.group.add(this.head);
    this.skull = toonMesh(geo('skull0'), { mat: this.mat }); this.lids = toonMesh(geo('lids0'), { mat: this.mat, shadow: false });
    this.eyes = toonMesh(geo('eyes'), { mat: this.mat, shadow: false }); this.eyesX = toonMesh(geo('eyesX'), { mat: this.mat, shadow: false });
    this.head.add(this.skull, this.lids, this.eyes, this.eyesX);
    this.jaws = Array.from({ length: 4 }, (_, i) => { const g = new THREE.Group(), a = i * TAU / 4, m = toonMesh(geo('jaw0'), { mat: this.mat, shadow: false }); g.rotation.z = a; g.position.set(-Math.sin(a) * 0.98, Math.cos(a) * 0.98, 1.16); g.add(m); this.head.add(g); return m; });
    this.tail = toonMesh(geo('tail0'), { mat: this.mat }); this.tail.rotation.order = 'YXZ'; this.group.add(this.tail);
    this.core = this.part({ r: 1.6, h: 2.4, alive: false, onHit: (hit) => { if (!this.open) { hit.amount *= this.segs.length ? 0.35 : 0.6; this.hint(); } } });
    // 身体
    this.segs = []; this.trash = []; for (let i = 0; i < COUNT; i++) this.addSeg();
    this.tailD = NECK + COUNT * SP + 0.2; this.tp = { x, y: DEEP, z };
    // 轨迹环形缓冲：头走过的点
    this.path = new Float32Array(NP * 3); this.pi = 0; this.hy = DEEP; this.yaw = this.toHero(); this.pitch = 0;
    for (let i = 0; i < NP; i++) { const d = (NP - 1 - i) * 0.3; this.path.set([x - Math.sin(this.yaw) * d, DEEP, z - Math.cos(this.yaw) * d], ((i + 1) % NP) * 3); }

    const gr = G.stage?.def.ground ?? {}; this.sand = new THREE.Color(gr.top3 ?? gr.top ?? 0xffc27a).lerp(new THREE.Color(0xffffff), 0.15);
    this.dirt = [gr.top ?? 0xf0a050, gr.top3 ?? 0xffd08a, gr.side ?? 0xb8754a];
    this.batch = new SliceBatch(G.view.scene, geo('mound'), { max: 48, cut: 0xffffff }); this.mounds = []; this.moundD = 0;
    this.size = 2.9; this.rear = 0; this.rearTo = 0; this.jaw = 0; this.jawTo = 0; this.open = false; this.side = Math.random() < 0.5 ? 1 : -1; this.ai = 0; this.lost = 0; this.hintT = 0; this.crushT = 0; this.spike = 1; this.recolor = -1; this.quakes = [];
    this.home = { x, z }; this.intro0 = true; this.set('intro');
  }
  get length() { return NECK + this.segs.length * SP + 2.6; }

  addSeg(pop = false) {
    const i = this.segs.length, mat = toonMat(), mesh = toonMesh(geo('seg' + this.skin), { mat }); mat.color.setScalar(i % 2 ? 0.88 : 1); mesh.rotation.order = 'YXZ'; this.group.add(mesh);
    const k = 1.06 - Math.max(0, i - 5) * 0.035, s = { mesh, mat, k, d: NECK + i * SP, x: this.x, y: DEEP, z: this.z, flash: 0, pop: pop ? 0 : 1, wait: 0, skin: this.skin, up: false };
    // 越靠尾越脆：从尾巴一节节往前掉
    s.max = s.hp = (280 + 1500 * (1 - i / (COUNT - 1)) ** 1.3) * rand(0.9, 1.1) * (this.G.stage?.def.bossHpMul ?? 1) * (this.G.run?.ease ?? 1);
    s.part = this.part({ r: 0.95 * k, h: 1.7, mul: 0.08, growMul: 0.45, alive: false, seg: s });
    this.segs.push(s); return s;
  }

  /** 橙色沙地上默认红色不够跳，预警统一用深洋红 */
  warn(kind, x, z, o) { return super.warn(kind, x, z, { color: 0xd1005a, ...o }); }

  // ———————————— 受击与断节 ————————————
  onDamage(hit, t) {
    if (t.seg) { t.seg.flash = 1; t.seg.hp -= hit.amount; if (t.seg.hp <= 0) { this.hp -= this.maxHp * 0.013; this.breakSeg(t.seg, hit.dir); } }
    // 总血下降也会从尾巴开始掉节
    while (this.segs.length > 2 + Math.round(12 * this.frac)) this.breakSeg(this.segs[this.segs.length - 1], hit.dir);
    const lo = [0.66, 0.33][this.phase]; if (lo) this.hp = Math.max(this.hp, this.maxHp * (lo - 0.05)); // 阶段转换不会被一套带走
  }
  hint() { const G = this.G; if (this.hintT > 0) return; this.hintT = 3.5; G.fx.text(this.x, 3.4, this.z, '闭着嘴，硬得很', { size: 19, color: '#cfe6ff', life: 0.9 }); }
  /** 斩断一节：碎块飞散，长度归剑 */
  breakSeg(s, dir = 0) {
    const G = this.G, i = this.segs.indexOf(s); if (i < 0) return;
    this.segs.splice(i, 1); s.part.alive = false; this.trash.push(s.part); this.lost++; // 命中循环里不能直接改目标表，延后移除
    s.mesh.updateWorldMatrix(true, false); const y = Math.max(0.6, s.y);
    if (s.mesh.visible) G.debris.cut(G.arch.get('wormseg' + s.skin), s.mesh.matrixWorld, { x: s.x, y: s.y + 0.1, z: s.z }, { x: rand(-0.5, 0.5), y: 1, z: rand(-0.5, 0.5) }, { dir, power: 1.5, life: 1.5 });
    this.group.remove(s.mesh); s.mat.dispose();
    const k = SKIN[s.skin], g = stealLen(G, 0.5), h = G.hero, a = angOf(h.x - s.x, h.z - s.z);
    G.time.hitstop(0.07); G.view.shake(0.3); G.audio.play('bosssplit', { x: s.x }); G.audio.play('shard');
    G.fx.pop(s.x, y, s.z, k.fx, 2.4); G.fx.ring(s.x, s.z, 4, { color: k.fx, life: 0.4 });
    G.fx.burst(s.x, y, s.z, { n: 12, colors: [0xffb59a, k.fx, k.shell], speed: [4, 12], up: [4, 11], size: [0.16, 0.4], shape: 2, g: 20 });
    // 偷来的长度化作光点飞向主角
    G.fx.burst(s.x, y + 0.3, s.z, { n: 14, color: 0x9ff0ff, ang: a, spread: 0.3, speed: [12, 26], up: [1, 5], size: [0.2, 0.42], life: [0.3, 0.55], shape: 6, g: 4, drag: 1 });
    G.fx.text(s.x, y + 1.6, s.z, `偷来 ${g.toFixed(1)} 米！`, { size: 27, color: '#9ff0ff', life: 1.1, pop: 1.8 });
    G.pickups.drop(s.x, s.z, { coin: 4, heart: this.lost % 6 === 0 ? 1 : 0 });
    if (!this.segs.length && this.hp > 0) this.say('光头也要咬你！');
    else if (this.lost % 4 === 0 && this.hp > 0 && this.state !== 'shock') this.say(`只剩 ${this.length.toFixed(0)} 米了！`);
  }
  /** 头顶台词：新的一句顶掉旧的 */
  say(s, o) {
    if (this.line) this.line.t = 1e3;
    this.G.fx.text(this.x, this.hy + (o?.up ?? this.rear * 2.6 + 2.8), this.z, s, { size: 24, color: '#ffd1d9', life: 1.5, vy: 1.1, ...o }); this.line = this.G.fx.texts.list.at(-1);
  }

  // ———————————— AI ————————————
  think(dt) {
    const G = this.G, h = G.hero, p = this.phase, st = this.st; this.hintT -= dt;
    if (!BUSY.has(this.state) && p < 2 && this.frac < [0.66, 0.33][p]) this.enrage();
    else if (this.state === 'slither' && !this.beaten && this.lost > 2 && G.sword.len > this.length) this.shock();
    this.open = false; this.jawTo = 0.06; this.rearTo = 0; this.pitchTo = 0.12;
    switch (this.state) {
      case 'intro': this.intro(dt); break;
      case 'slither': { // 绕着主角游走，把身子亮出来给人砍
        const a = angOf(this.x - h.x, this.z - h.z), d = this.distHero(), k = clamp((d - 8) * 0.22, -1.2, 1.2), t = a + this.side * Math.PI / 2;
        let want = angOf(Math.sin(t) - Math.sin(a) * k, Math.cos(t) - Math.cos(a) * k) + Math.sin(this.t * 3.4) * 0.5;
        if (G.world.outside(this.x, this.z, 5)) want = angOf(h.x - this.x, h.z - this.z);
        this.yaw = dampAng(this.yaw, want, 3.6, dt); this.go(PHASE[p].spd, dt);
        if (st > PHASE[p].gap) this.next();
        break;
      }
      case 'charge': this.charge(dt); break;
      case 'spit': this.spit(dt); break;
      case 'coil': this.coil(dt); break;
      case 'dive': // 一头扎进沙里
        this.go(10, dt); this.hy = lerp(HY, DEEP, ease.inQuad(clamp(st / 0.5, 0, 1))); this.pitchTo = -0.9;
        if (!this.done) { this.done = true; G.audio.play('burrow', { x: this.x }); this.splash(this.x + Math.sin(this.yaw) * 2, this.z + Math.cos(this.yaw) * 2, 1.4); }
        if (st > 0.5) this.set('under');
        break;
      case 'under': { // 沙包追着主角跑
        this.hy = DEEP; const d = this.distHero(); this.yaw = dampAng(this.yaw, this.toHero(), 7, dt); this.go(Math.min(12 + p * 1.5, d * 5), dt); G.view.shake(dt * 1.1);
        if ((st > 0.95 && d < 1.6) || st > 2.4) { this.c = { x: h.x, z: h.z }; G.world.clampIn(this.c, 5); this.wait = 0.9 - p * 0.08; this.warn('circle', this.c.x, this.c.z, { r: 3.1, life: this.wait }); this.set('lurk'); G.audio.play('warning', { vol: 0.5 }); }
        break;
      }
      case 'lurk':
        this.x = damp(this.x, this.c.x, 9, dt); this.z = damp(this.z, this.c.z, 9, dt); this.hy = damp(this.hy, DEEP - 1.5, 5, dt); G.view.shake(dt * 2.2);
        if (Math.random() < dt * 40) G.fx.burst(this.c.x, 0.2, this.c.z, { n: 1, colors: this.dirt, r: 2.4, speed: [0, 2], up: [3, 8], size: [0.14, 0.3], shape: 2, g: 20 });
        if (st > this.wait) { this.left = (this.left ?? 0) - 1; this.leap(this.c.x, this.c.z, p > 0 ? this.toHero() + rand(-0.4, 0.4) : this.toHero() + Math.PI, 9, 6.2, this.left <= 0); this.splash(this.x, this.z, 3); this.strikeHero(this.c.x, this.c.z, 3.1, 1); }
        break;
      case 'leap': this.leaping(dt); break;
      case 'dazed': // 摔懵了：最大的破绽
        this.open = true; this.jawTo = 0.8 + Math.sin(this.t * 5) * 0.08; this.pitchTo = 0.35; this.go(13 * Math.max(0, 1 - st / 0.7), dt);
        if (Math.random() < dt * 9) G.fx.stars(this.x, 2.8, this.z, 1);
        if (st > 2.1 - p * 0.2) this.rest();
        break;
      case 'roar': this.roar(dt); break;
      case 'shock': // 发现自己没人家长
        this.open = true; this.jawTo = 1.15; this.rearTo = 0.75 - clamp((st - 1.4) / 0.6, 0, 1) * 0.75; this.yaw = dampAng(this.yaw, this.toHero(), 8, dt);
        if (st > 1.4 && !this.done) { this.done = true; this.say('我不信，再比！'); }
        if (Math.random() < dt * 7) G.fx.burst(this.x, 3.6, this.z, { n: 1, color: 0x9ff0ff, speed: [1, 3], up: [2, 4], size: [0.16, 0.26], shape: 0, g: 10 });
        if (st > 3) this.rest();
        break;
    }
    this.tickQuakes(dt); this.touch(dt);
    if (this.hy > 0 && (this.crushT -= dt) <= 0) { this.crushT = 0.1; crushProps(G, this.x, this.z, 1.7); }
  }
  next() {
    const seq = PHASE[this.phase].seq; let s = seq[this.ai++ % seq.length];
    if (s === 'coil' && this.segs.length < 4) s = 'charge';
    this.done = false; this.n = 0; this.fire = 0; this.left = this.phase + 1; this.set(s);
  }
  rest() { this.side = Math.random() < 0.5 ? 1 : -1; this.done = false; this.set('slither'); }
  go(v, dt) {
    this.x += Math.sin(this.yaw) * v * dt; this.z += Math.cos(this.yaw) * v * dt; this.G.world.clampIn(this, 3);
    if (this.hy < -0.5 && (this.moundD += v * dt) > 0.85) { this.moundD = 0; this.mound(this.x + rand(-0.3, 0.3), this.z + rand(-0.3, 0.3), rand(1.15, 1.6), 1.0); this.G.fx.dust(this.x, 0.2, this.z, 2, 0.9, this.dirt[1]); }
  }
  mound(x, z, s, life) { if (this.mounds.length < 46) this.mounds.push({ x, z, s, life, t: 0, a: rand(TAU) }); }
  /** 沙土喷溅 */
  splash(x, z, r) {
    const G = this.G; G.fx.dust(x, 0.2, z, 8 * r, r * 0.8, this.dirt[1]); G.fx.burst(x, 0.3, z, { n: 9 * r, colors: this.dirt, r, speed: [2, 5 + r], up: [5, 9 + r * 2], size: [0.18, 0.46], shape: 2, g: 22 });
    G.view.shake(0.12 * r); if (r > 2) { G.audio.play('emerge', { x }); G.fx.ring(x, z, r * 2, { color: this.dirt[1], life: 0.5 }); for (let i = 0; i < 7; i++) { const a = i / 7 * TAU; this.mound(x + Math.sin(a) * r * 0.85, z + Math.cos(a) * r * 0.85, 1.25, 1.6); } crushProps(G, x, z, r); }
  }
  /** 头撞人、身体挡人；绞杀收紧时碰到身体也会受伤 */
  touch(dt) {
    const G = this.G, h = G.hero, tight = this.state === 'coil' && this.st > this.t1;
    if (this.state === 'intro') return;
    if (this.hy > -0.4 && this.hy + this.rear * 2.4 < 2.6 && this.state !== 'dazed' && this.state !== 'shock') this.strikeHero(this.x, this.z, 1.35, 1);
    if (h.dash || !h.alive) return;
    const hr = h.r * h.scale;
    for (const s of this.segs) {
      if (s.y < -0.5 || s.y > 2.2) continue;
      const dx = h.x - s.x, dz = h.z - s.z, rr = 0.95 * s.k + hr, d2 = dx * dx + dz * dz; if (d2 > rr * rr) continue;
      if (tight && h.hurt(1, s.x, s.z)) return;
      const d = Math.sqrt(d2) || 0.01, q = Math.min(rr - d, 9 * dt); h.x += dx / d * q; h.z += dz / d * q;
    }
  }

  // ———————————— 招式 ————————————
  /** 冲咬：张嘴瞄准 → 直线冲刺，阶段越高连冲越多 */
  charge(dt) {
    const G = this.G, p = this.phase, w = 0.85 - p * 0.1, V = 30; this.open = true;
    if (!this.n || this.redo) {
      this.redo = false; this.n++; this.st = 0; this.aim = this.toHero(); this.bit = false;
      let L = 0; const max = clamp(this.distHero() + 8, 12, 24); while (L < max && !G.world.outside(this.x + Math.sin(this.aim) * L, this.z + Math.cos(this.aim) * L, 4)) L += 1;
      this.run = Math.max(L, 5); this.warn('line', this.x, this.z, { len: this.run + 1, ang: this.aim, half: 1.75, life: w }); G.audio.play('charge', { x: this.x });
    }
    const st = this.st;
    if (st < w) { this.jawTo = 1; this.rearTo = 0.42 * Math.sin(Math.min(1, st / w * 1.3) * Math.PI * 0.62); this.yaw = dampAng(this.yaw, this.aim, 12, dt); this.x -= Math.sin(this.aim) * dt * 1.1; this.z -= Math.cos(this.aim) * dt * 1.1; }
    else if (st < w + this.run / V) { this.yaw = this.aim; this.jawTo = 1.1; this.go(V, dt); G.fx.dust(this.x, 0.2, this.z, 1, 1.2, this.dirt[1]); G.view.shake(dt * 2); }
    else {
      if (!this.bit) { this.bit = true; G.audio.play('bite', { x: this.x }); G.view.shake(0.25); G.fx.ring(this.x, this.z, 3.4, { color: 0xffffff, life: 0.3 }); }
      const e = st - w - this.run / V; this.jawTo = e < 0.16 ? 0 : 0.75; this.go(9 * Math.max(0, 1 - e / 0.5), dt);
      if (this.n <= p) { if (e > 0.34) this.redo = true; } else if (e > 1.05) this.rest();
    }
  }
  /** 吐沙弹：扬起脖子扇形连射，末阶段变旋转弹幕 */
  spit(dt) {
    const G = this.G, p = this.phase, st = this.st, wind = 0.6, volleys = [4, 5, 13][p], gap = [0.42, 0.36, 0.17][p];
    this.open = true; this.rearTo = 1; this.jawTo = st < wind ? 0.35 : 0.85; this.pitchTo = -0.25; this.yaw = dampAng(this.yaw, this.toHero(), 4.5, dt);
    if (st > wind && this.n < volleys && (this.fire -= dt) <= 0) {
      this.fire = gap; this.n++; this.jaw = 1.3; const x = this.x + Math.sin(this.yaw) * 1.6, z = this.z + Math.cos(this.yaw) * 1.6;
      const shot = (a, v) => G.shots.fire({ x, z, y: 1.1, ang: a, speed: v, r: 0.42, scale: 1.05, spin: 7, arch: 'wormspit', color: 0xffe07a, life: 4.5 });
      if (p < 2) { const k = 5 + p * 2, w = 0.95 + p * 0.25, off = this.n % 2 ? 0 : w / (k - 1) / 2; for (let i = 0; i < k; i++) shot(this.yaw - w / 2 + w * i / (k - 1) + off, 9); }
      else for (let i = 0; i < 4; i++) shot(this.yaw + i / 4 * TAU + this.n * 0.24 * this.side, 7.5);
      G.audio.play('spit', { x: this.x }); G.fx.dust(x, 1.6, z, 3, 0.5, this.dirt[1]);
    }
    if (st > wind + volleys * gap + 0.7) this.rest();
  }
  /** 绞杀：绕主角兜圈，再往里收紧。随时可从缺口或翻滚穿过身体逃出去 */
  coil(dt) {
    const G = this.G, h = G.hero, p = this.phase;
    if (!this.done) { this.done = true; this.c = { x: h.x, z: h.z }; G.world.clampIn(this.c, 10); this.th = angOf(this.x - this.c.x, this.z - this.c.z); this.t1 = 2.1 - p * 0.15; this.t2 = this.t1 + 1.45; this.warn('circle', this.c.x, this.c.z, { r: 3.4, life: this.t2 }); this.say('缠住你！'); G.audio.play('roar', { vol: 0.6 }); }
    const st = this.st, tight = clamp((st - this.t1) / (this.t2 - this.t1), 0, 1), R = st < this.t1 ? lerp(9, 7.6, st / this.t1) : lerp(7.6, 2.2, ease.inQuad(tight));
    if (st < this.t2) {
      this.th += this.side * dt * (17 + p * 1.5) / Math.max(R, 3.6); const tx = this.c.x + Math.sin(this.th) * R, tz = this.c.z + Math.cos(this.th) * R, d = Math.hypot(tx - this.x, tz - this.z);
      if (d > 0.05) { this.yaw = dampAng(this.yaw, angOf(tx - this.x, tz - this.z), 16, dt); const v = Math.min(d / Math.max(dt, 1e-3), 24); this.x += (tx - this.x) / d * v * dt; this.z += (tz - this.z) / d * v * dt; }
      this.spike = 1 + tight * 0.5; this.jawTo = 0.3;
      if (p > 0 && st > 0.5 && st < this.t1 && (this.fire -= dt) <= 0) { this.fire = 0.34; const a = angOf(this.c.x - this.x, this.c.z - this.z); for (const o of [-0.16, 0.16]) G.shots.fire({ x: this.x, z: this.z, y: 1.1, ang: a + o, speed: 7, r: 0.4, scale: 1, spin: 7, arch: 'wormspit', color: 0xffe07a, life: 3 }); this.jaw = 0.9; G.audio.play('spit', { x: this.x }); }
      if (st > this.t1 && Math.random() < dt * 30) G.fx.dust(this.x, 0.2, this.z, 2, 0.8, this.dirt[1]);
      this.snap = false;
    } else {
      if (!this.snap) { this.snap = true; this.strikeHero(this.c.x, this.c.z, 3.2, 1); G.audio.play('slam', { x: this.x }); G.view.shake(0.45); G.fx.ring(this.c.x, this.c.z, 5, { color: 0xffffff, life: 0.4 }); G.fx.dust(this.c.x, 0.2, this.c.z, 16, 2.5, this.dirt[1]); }
      this.spike = damp(this.spike, 1, 6, dt); this.open = true; this.rearTo = 0.5; this.jawTo = 0.9; // 把自己缠晕了
      if (Math.random() < dt * 7) G.fx.stars(this.x, 3.6, this.z, 1);
      if (st > this.t2 + 1.3) { this.spike = 1; this.rest(); }
    }
  }
  /** 从地下跃出：抛物线，身体跟着划出一道拱桥。last=false 则一头扎回地下继续 */
  leap(x, z, dir, D, H, last) {
    const to = { x: x + Math.sin(dir) * D, z: z + Math.cos(dir) * D }; this.G.world.clampIn(to, 5);
    this.from = { x, z }; this.to = to; this.y0 = this.hy; this.H = H; this.last = last; this.T = 1.15; this.yaw = angOf(to.x - x, to.z - z); this.landed = false; this.set(this.state === 'intro' ? 'intro' : 'leap');
    if (last && this.state !== 'intro') this.warn('circle', to.x, to.z, { r: 2.9, life: this.T * 0.92 });
  }
  /** 推进跃起。返回是否落地 */
  arc(st) {
    const k = clamp(st / this.T, 0, 1), y1 = this.last ? HY : DEEP; this.x = lerp(this.from.x, this.to.x, k); this.z = lerp(this.from.z, this.to.z, k);
    this.hy = lerp(this.y0, y1, k) + 4 * this.H * k * (1 - k); this.pitch = Math.atan2(y1 - this.y0 + 4 * this.H * (1 - 2 * k), Math.max(2, Math.hypot(this.to.x - this.from.x, this.to.z - this.from.z))); this.pitchTo = this.pitch;
    return k >= 1;
  }
  leaping() {
    const G = this.G; this.open = true; this.jawTo = this.st < 0.5 ? 1.2 : 0.6;
    if (!this.arc(this.st)) { if (!this.last && !this.landed && this.st > this.T * 0.5 && this.hy < 0) { this.landed = true; this.splash(this.x, this.z, 1.6); } return; }
    if (this.last) { this.splash(this.x, this.z, 2.4); G.audio.play('slam', { x: this.x }); G.view.shake(0.4); this.strikeHero(this.x, this.z, 2.9, 1); if (!this.told) { this.told = true; this.say('趁它晕，砍头！', { color: '#ffe14a' }); } this.set('dazed'); }
    else this.set('under');
  }

  // ———————————— 阶段转换 ————————————
  enrage() {
    const G = this.G; this.phase++; this.clearWarns(); G.shots.clear(); this.spike = 1; this.set('roar'); this.done = false; this.recolor = 0;
    this.o.color = SKIN[this.phase].fx; G.time.slow(0.2, 0.5); G.view.shake(0.7); G.view.zoomPunch(0.12); G.audio.play('roar'); G.fx.pop(this.x, 2.5, this.z, SKIN[this.phase].fx, 4);
    this.say(this.phase === 1 ? '偷我长度？！' : '跟你拼了！', { size: 30, up: 7.2 });
  }
  /** 直立怒吼：甲壳从头到尾逐节变色，周围炸起沙柱 */
  roar(dt) {
    const G = this.G, st = this.st, h = G.hero; this.rearTo = 1.25; this.jawTo = 1.2 + Math.sin(this.t * 40) * 0.08; this.open = true; this.yaw = dampAng(this.yaw, this.toHero(), 7, dt); this.pitchTo = 0.45;
    if (st > 0.3 && !this.done) {
      this.done = true; const c = SKIN[this.phase].fx; G.view.shake(0.8); G.fx.ring(this.x, this.z, 14, { color: c, life: 0.7, width: 0.5 }); G.fx.ring(this.x, this.z, 9, { color: 0xffffff, life: 0.5 }); G.fx.dust(this.x, 0.3, this.z, 34, 4, this.dirt[1]);
      const d = this.distHero(), a = this.toHero(); if (d < 13) { h.vx += Math.sin(a) * 15; h.vz += Math.cos(a) * 15; }
      const n = 7 + this.phase * 2, a0 = rand(TAU); for (let i = 0; i < n; i++) { const b = a0 + i / n * TAU, r = i % 2 ? 6.5 : 10; this.quake(this.x + Math.sin(b) * r, this.z + Math.cos(b) * r, 1.9, 0.15 + i * 0.05); }
    }
    if (Math.random() < dt * 40) G.fx.burst(this.x, 4.5, this.z, { n: 1, color: 0xffffff, ang: this.yaw, spread: 0.7, speed: [10, 20], up: [0, 4], size: [0.2, 0.36], shape: 6, g: 0, life: [0.2, 0.35] });
    if (st > 1.75) { this.ai = 0; this.rest(); }
  }
  /** 沙柱：预警后喷发 */
  quake(x, z, r, wait) { if (!this.G.world.outside(x, z, 1)) this.quakes.push({ x, z, r, t: -wait }); }
  tickQuakes(dt) {
    for (let i = this.quakes.length - 1; i >= 0; i--) {
      const q = this.quakes[i]; if (!q) continue; const was = q.t; q.t += dt;
      if (was < 0 && q.t >= 0) this.warn('circle', q.x, q.z, { r: q.r, life: 0.95 });
      if (q.t >= 0.95) { this.quakes.splice(i, 1); this.splash(q.x, q.z, 1.7); this.G.fx.burst(q.x, 0.5, q.z, { n: 10, colors: this.dirt, r: 0.7, speed: [0, 1.5], up: [10, 18], size: [0.3, 0.6], shape: 4, g: 24, grow: true }); this.strikeHero(q.x, q.z, q.r, 1); }
    }
  }
  /** 剑比虫长了 */
  shock() {
    const G = this.G; this.beaten = true; this.done = false; this.set('shock'); G.time.slow(0.25, 0.5); G.view.zoomPunch(0.1); G.audio.play('elite');
    this.say('你……比我长？！', { size: 32, up: 6, color: '#ffe14a', life: 1.8 }); G.fx.ring(G.hero.x, G.hero.z, 8, { color: 0x9ff0ff, life: 0.6 }); G.fx.stars(G.hero.x, 2, G.hero.z, 16);
  }

  // ———————————— 入场：沙包兜圈逼近，破土腾空，砸地怒吼 ————————————
  intro(dt) {
    const G = this.G, st = this.st;
    if (this.intro0 && !this.landed) {
      if (st < 1.5) { const a = st * 3.2, r = 9 - st * 3; if (!this.done) { this.done = true; G.audio.play('burrow'); } const tx = this.home.x + Math.sin(a) * r, tz = this.home.z + Math.cos(a) * r; this.yaw = dampAng(this.yaw, angOf(tx - this.x, tz - this.z), 9, dt); this.go(11, dt); G.view.shake(dt * 1.5); return; }
      this.intro0 = false; const a = angOf(this.home.x - this.x, this.home.z - this.z) + rand(-0.3, 0.3); this.leap(this.x, this.z, Number.isFinite(a) ? a : 0, 11, 8, true); this.T = 1.35; this.splash(this.x, this.z, 3); return;
    }
    if (!this.landed) { this.jawTo = 1; if (this.arc(st)) { this.landed = true; this.st = 0; this.done = false; this.splash(this.x, this.z, 3); G.view.shake(0.6); G.audio.play('slam'); } return; }
    // 落地后昂首怒吼
    this.rearTo = st > 0.35 ? 1.1 : 0; this.jawTo = st > 0.45 ? 1.2 : 0.2; this.yaw = dampAng(this.yaw, this.toHero(), 6, dt); if (st < 0.5) this.go(12 * (1 - st * 2), dt); this.pitchTo = 0.35;
    if (st > 0.6 && !this.done) { this.done = true; G.audio.play('roar'); G.view.shake(0.6); G.fx.ring(this.x, this.z, 12, { color: 0xffffff, life: 0.6 }); this.say(`我，${this.length.toFixed(0)} 米长！`, { size: 28, up: 7 }); const h = G.hero, d = this.distHero(), a = this.toHero(); if (d < 9) { h.vx += Math.sin(a) * 12; h.vz += Math.cos(a) * 12; } }
    if (st > 1.7) this.rest();
  }

  /** 临终：憋着最后一口气把身子长回来，直挺挺地跟剑比高 */
  onDefeat() {
    const G = this.G; this.quakes.length = 0; this.mounds.length = 0; this.spike = 1; this.open = false;
    if (this.recolor >= 0) { for (let i = 0; i <= this.segs.length + 1; i++) this.paint(i); this.recolor = -1; }
    for (const q of G.fx.texts.list) q.t = 1e3; // 清掉一地飘字，把舞台留给终结斩
    this.say('最后……再比一次！', { size: 28, up: 9.5, color: '#ffe14a', life: 1.8 });
    while (this.segs.length < 10) { const s = this.addSeg(true); s.wait = 0.15 + (this.segs.length - 4) * 0.06; }
    // 记住此刻各节相对头的位置，由 pose 平滑过渡到直立盘绕
    for (const s of this.segs) { if (s.pop) { s.lx = s.x - this.x; s.ly = s.y; s.lz = s.z - this.z; } else { s.lx = 0; s.ly = 0; s.lz = 0; } s.ry = s.mesh.rotation.y; s.rx = s.mesh.rotation.x; }
    this.tp.lx = this.tp.x - this.x; this.tp.ly = this.tp.y; this.tp.lz = this.tp.z - this.z; this.h0 = this.hy + this.rear * 2.4; this.deadT = 0; G.view.shake(0.4);
  }

  /** 自定义切法：身子太高，切面以腰部为支点，从头顶正中一路劈到尾 */
  onFinish() {
    const G = this.G; G.splits.cut(this.group, { x: this.x, y: 4.5, z: this.z }, { x: 1, y: rand(-0.04, 0.04), z: 0 }, { cut: this.o.cut, gap: 2.5, tilt: 0.55, life: 3 });
    for (let y = 1; y < 9; y += 1.3) G.fx.burst(this.x, y, this.z + 0.6, { n: 6, colors: [0xffb59a, SKIN[this.skin].fx, 0xffffff], speed: [4, 12], up: [1, 7], size: [0.18, 0.42], shape: 2, g: 18, delay: (9 - y) * 0.012 });
  }

  // ———————————— 姿态 ————————————
  pose(dt) {
    const t = this.t, dying = this.dying, G = this.G; this.ang = 0; this.y = 0; // 组不旋转，头身各自定位
    while (this.trash.length) this.dropPart(this.trash.pop());
    this.jaw = damp(this.jaw, this.jawTo, 13, dt); this.rear = damp(this.rear, this.rearTo, 8, dt); this.pitch = damp(this.pitch, this.pitchTo ?? 0, 9, dt);
    // 变色波从头传到尾
    if (this.recolor >= 0) { const i = Math.floor(this.recolor); this.recolor += dt * 16; const j = Math.floor(this.recolor); if (j > i) this.paint(i); }
    if (dying) this.poseLast(dt); else this.poseCrawl(dt);
    // 花瓣嘴与表情
    for (let i = 0; i < 4; i++) this.jaws[i].rotation.x = 0.62 - this.jaw * (i === 0 ? 1.55 : 1.4) + (this.jaw > 0.5 ? Math.sin(t * 22 + i * 1.7) * 0.05 : 0);
    const X = dying || this.state === 'dazed'; this.eyesX.visible = X; this.eyes.visible = !X; this.lids.visible = !X && this.state !== 'shock'; this.eyes.scale.setScalar(this.state === 'shock' ? 1.12 : 1); this.lids.rotation.x = t % 4 < 0.12 ? 0.35 : 0;
    this.core.x = this.x; this.core.z = this.z; this.core.h = 2 + this.rear * 2; this.core.alive = !dying && this.state !== 'intro' && this.hy > -0.3 && this.hy < 3.6;
    // 沙包批次
    const A = this.batch; A.begin();
    for (let i = this.mounds.length - 1; i >= 0; i--) { const m = this.mounds[i]; m.t += dt; if (m.t >= m.life) { this.mounds.splice(i, 1); continue; } const u = m.t / m.life, k = u < 0.18 ? ease.outBack(u / 0.18) : 1 - ease.inQuad((u - 0.18) / 0.82); A.push(M.compose(P.set(m.x, -0.08, m.z), Q.setFromAxisAngle(UP, m.a), S.set(m.s * (0.7 + 0.3 * k), m.s * Math.max(0.02, k), m.s * (0.7 + 0.3 * k))), null, 0, this.sand); }
    if (this.state === 'lurk') { const k = clamp(this.st / this.wait, 0, 1), w = 1 + Math.sin(t * 45) * 0.05; A.push(M.compose(P.set(this.c.x, -0.05, this.c.z), Q.setFromAxisAngle(UP, 0.4), S.set((1 + k * 1.7) * w, (0.4 + k * 1.5) / w, (1 + k * 1.7) * w)), null, 0, this.sand); }
    A.end();
  }
  /** 第 i 节换上当前阶段的甲色（0 为头） */
  paint(i) {
    const p = this.phase, G = this.G; this.skin = p;
    const set = (m, g) => { m.geometry = g; for (const c of m.children) if (c.userData.outline) c.geometry = g; };
    if (i === 0) { set(this.skull, geo('skull' + p)); set(this.lids, geo('lids' + p)); for (const j of this.jaws) set(j, geo('jaw' + p)); G.fx.pop(this.x, 2.5, this.z, SKIN[p].fx, 2); return; }
    const s = this.segs[i - 1];
    if (s) { set(s.mesh, geo('seg' + p)); s.skin = p; s.flash = 1; if (s.y > 0) G.fx.burst(s.x, s.y + 0.8, s.z, { n: 4, color: SKIN[p].fx, speed: [2, 5], up: [2, 6], size: [0.14, 0.3] }); }
    else { set(this.tail, geo('tail' + p)); for (const q of this.segs) if (q.skin !== p) { set(q.mesh, geo('seg' + p)); q.skin = p; } this.recolor = -1; }
  }
  /** 沿轨迹摆放身体 */
  poseCrawl(dt) {
    const A = this.path, L = this.segs, n = L.length, t = this.t; let i = this.pi * 3;
    if (Math.hypot(A[i] - this.x, A[i + 1] - this.hy, A[i + 2] - this.z) > 0.22) { this.pi = (this.pi + 1) % NP; i = this.pi * 3; A[i] = this.x; A[i + 1] = this.hy; A[i + 2] = this.z; }
    const hd = this.head, lift = this.rear * 2.4; hd.position.set(0, this.hy + lift, 0); hd.position.x -= Math.sin(this.yaw) * this.rear * 1.1; hd.position.z -= Math.cos(this.yaw) * this.rear * 1.1; hd.rotation.set(-this.pitch, this.yaw, Math.sin(t * 2.6) * 0.05); hd.visible = this.hy > -1.6;
    // 一次回溯轨迹，依次放下每一节与尾巴
    let px = this.x, py = this.hy, pz = this.z, acc = 0, idx = this.pi, k = 0, left = NP - 1, ax = this.x + hd.position.x, ay = hd.position.y, az = this.z + hd.position.z;
    this.tailD = damp(this.tailD, NECK + n * SP + 0.2, 7, dt);
    while (k <= n) {
      const s = k < n ? L[k] : null;
      const want = s ? s.d : this.tailD, qx = A[idx * 3], qy = A[idx * 3 + 1], qz = A[idx * 3 + 2], d = Math.hypot(qx - px, qy - py, qz - pz);
      if (acc + d < want && left > 0) { acc += d; px = qx; py = qy; pz = qz; idx = (idx + NP - 1) % NP; left--; continue; }
      const f = d > 1e-5 ? Math.min(1, (want - acc) / d) : 0; B.x = px + (qx - px) * f; B.y = py + (qy - py) * f; B.z = pz + (qz - pz) * f;
      if (s) { this.place(s, k, dt, ax, ay, az); ax = s.x; ay = s.y; az = s.z; } else this.placeTail(ax, ay, az);
      k++;
    }
    for (let j = 0; j < n; j++) L[j].d = damp(L[j].d, NECK + j * SP, 6, dt);
  }
  place(s, k, dt, ax, ay, az) {
    const t = this.t, G = this.G, m = s.mesh, neck = Math.max(0, 1 - (k + 0.6) / 4.2), bob = B.y > 0.5 ? Math.sin(t * 7 - k * 0.85) * 0.12 : 0;
    s.x = B.x - Math.sin(this.yaw) * this.rear * 0.8 * neck; s.z = B.z - Math.cos(this.yaw) * this.rear * 0.8 * neck; s.y = B.y + this.rear * 2.4 * neck ** 1.15 + bob - 0.12;
    const up = s.y > -0.2; if (up !== s.up) { s.up = up; if (this.state !== 'slither') { G.fx.dust(s.x, 0.2, s.z, 3, 0.8, this.dirt[1]); G.fx.burst(s.x, 0.2, s.z, { n: 2, colors: this.dirt, speed: [1, 4], up: [3, 7], size: [0.14, 0.3], shape: 2, g: 20 }); } }
    m.visible = s.y > -1.3; m.position.set(s.x - this.x, s.y, s.z - this.z);
    const dx = ax - s.x, dy = ay - s.y, dz = az - s.z; m.rotation.set(-Math.atan2(dy, Math.hypot(dx, dz)), angOf(dx, dz), 0);
    s.flash = Math.max(0, s.flash - dt * 7); const hurt = 1 - s.hp / s.max; s.mat.userData.flash.value = Math.max(s.flash * 0.75, this.state === 'coil' && this.st > this.t1 && this.st < this.t2 && Math.sin(t * 26) > 0.2 ? 0.3 : hurt > 0.6 && Math.sin(t * 18 + k) > 0.55 ? 0.35 : 0);
    const w = s.k * (1 + Math.sin(t * 7 - k * 0.85) * 0.035 + s.flash * 0.1); m.scale.set(w * this.spike ** 0.35, w * this.spike ** 0.6, w);
    const q = s.part; q.x = s.x; q.z = s.z; q.h = Math.max(1, s.y + 0.9); q.alive = this.state !== 'intro' && s.y > -0.45 && s.y < 3.4;
  }
  placeTail(ax, ay, az) {
    const m = this.tail, p = this.tp; p.x = B.x; p.y = B.y - 0.15; p.z = B.z; m.visible = B.y > -1.3; m.position.set(p.x - this.x, p.y, p.z - this.z);
    const dx = ax - p.x, dy = ay - p.y, dz = az - p.z; m.rotation.set(-Math.atan2(dy, Math.hypot(dx, dz)), angOf(dx, dz) + Math.sin(this.t * 9) * 0.25, 0);
  }
  /** 终结斩姿态：下半身盘成一圈，上半身笔直竖起，抖个不停 */
  poseLast(dt) {
    this.deadT += dt; const t = this.t, G = this.G, L = this.segs, n = L.length, u = ease.inOutCubic(clamp(this.deadT / 0.5, 0, 1)), m = 5, len = G.finisher.on ? G.finisher.len : 10;
    const stretch = 1.12 + clamp(Math.log10(len / 10 + 1) * 0.16, 0, 0.26), base = 1.15, r = 2.35;
    // 剑落下的一瞬吓得立正：保证从正中间劈开
    this.calm = damp(this.calm ?? 1, G.finisher.phase === 'hold' || G.finisher.phase === 'slash' ? 0 : 1, 9, dt); const shake = 0.035 + stretch * 0.02;
    const sway = (y) => Math.sin(t * 2.4 + y * 0.35) * 0.028 * y * this.calm + Math.sin(t * 43 + y) * shake; this.jawTo = 0.55 + Math.sin(t * 15) * 0.35;
    let top = 0;
    for (let i = 0; i < n; i++) {
      const s = L[i], o = s.mesh; if (s.wait > 0) s.wait -= dt; else s.pop = damp(s.pop, 1, 9, dt);
      let x, y, z, ry, rx;
      if (i < m) { y = base + (m - 1 - i) * SP * stretch * 0.92; x = sway(y); z = -0.25 + Math.sin(t * 1.9 + y * 0.4) * 0.02 * y; ry = 0; rx = -Math.PI / 2 + 0.02; if (i === 0) top = y; }
      else { const a = Math.PI * 0.86 - (i - m) * (SP * 0.98 / r), g = (i - m) / Math.max(1, n - m); x = Math.sin(a) * r * Math.min(1, 0.55 + (i - m) * 0.45); z = Math.cos(a) * r * Math.min(1, 0.55 + (i - m) * 0.45); y = 0.86 - g * 0.1; ry = a + Math.PI / 2; rx = 0; }
      o.visible = true; o.position.set(lerp(s.lx, x, u), lerp(s.ly, y, u), lerp(s.lz, z, u)); o.rotation.set(lerp(s.rx, rx, u), s.ry + angDiff(s.ry, ry) * u, 0);
      const w = Math.max(0.01, s.pop) * lerp(s.k, i < m ? 1.04 : 0.98 - (i - m) * 0.03, u); o.scale.set(w, w, w * (i < m ? stretch : 1)); s.flash = Math.max(0, s.flash - dt * 5); s.mat.userData.flash.value = s.flash * 0.7;
    }
    const a = Math.PI * 0.86 - (n - m) * (SP * 0.98 / r) - 0.12, p = this.tp, T = this.tail; T.visible = true; T.position.set(lerp(p.lx, Math.sin(a) * r, u), lerp(p.ly, 0.7, u), lerp(p.lz, Math.cos(a) * r, u)); T.rotation.set(Math.sin(t * 12) * 0.2 - 0.2, a + Math.PI / 2 + Math.sin(t * 17) * 0.3, 0);
    const hy = top + 1.45, hd = this.head; hd.visible = true; hd.position.set(sway(hy) * u, lerp(this.h0, hy, u), 0.15 * u); this.yaw = dampAng(this.yaw, 0, 7, dt); hd.rotation.set(0.22 * u + Math.sin(t * 31) * 0.025, this.yaw, Math.sin(t * 3.1) * 0.1 * this.calm);
    if (Math.random() < dt * 8) G.fx.burst(this.x + rand(-1, 1), hy + 1, this.z + 1, { n: 1, color: 0x9ff0ff, speed: [1, 4], up: [2, 5], size: [0.14, 0.26], shape: 0, g: 12 });
  }

  dispose() { super.dispose(); if (this.gone) return; this.gone = true; this.batch.dispose(); }
}
