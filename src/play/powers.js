// 剑上的怪、奇招与名剑特性的运行时效果。读取 G.stats 上的等级字段，监听总线事件；合体那一下的爆发在 bursts.js，画法在 render/glyphs.js。
// 四条原则：
//  1. 一切尺寸都跟着剑长走（剑气弧宽、飞剑、爆裂半径、地裂长度……），让"长"贯穿始终。
//  2. 只有主命中（MAIN）才引出触发效果；衍生伤害一律带 raw 与专属 kind，不会递归。
//  3. 每类触发都有令牌预算（take），同屏 55 敌也不会失控。
//  4. 最高的那种怪决定剑弧颜色与剑身挂饰：看一眼剑，就知道这局玩的是什么。
import * as THREE from 'three';
import { SwordMesh } from './swordmesh.js';
import { HAND } from './sword.js';
import { BURSTS } from './bursts.js';
import { KINDS, LV, at } from '../content/kinds.js';
import { K, Glyphs, Bolts, IceBlocks, Domes, bubbleMesh } from '../render/glyphs.js';
import { SH } from '../render/fx.js';
import { merge, box, cone, cyl, ext, ico, lathe, sph, tor } from '../render/geo.js';
import { TAU, angDiff, angOf, clamp, damp, dist2, ease, rand } from '../core/util.js';

const MAIN = new Set(['sweep', 'spin', 'back', 'thrust', 'ult']);           // 剑身直接命中
const ELEM = new Set(['wave', 'orbit', 'quake', 'shadow', 'echo']);         // 可附带冰火、可引爆的衍生命中
const MINE = new Set([...ELEM, 'zap', 'boom', 'shatter', 'guard', 'phoenix', 'dot', 'bowl', 'burst', 'throw', 'puck', 'bite', 'cull', 'flare']); // 衍生击杀也喂剑
const col = (h) => new THREE.Color(h), WHITE = col(0xffffff), GOLD = col(0xffc93a), AMBER = col(0xff8a1f), CYAN = col(0x6fe9ff), SKY = col(0x4aa8ff), CREAM = col(0xfff3b8), GREEN = col(0x5fd63a), STEEL = col(0xcdffa6), PINK = col(0xff6fae), ROSE = col(0xffd0e4), VIOLET = col(0xa45cff), FLAME = col(0xff5a2a), RUST = col(0xb3261a), LAVA = col(0xff7a1f), SOOT = col(0x5a2430);
const FROST = col(0x8cd8ff), MYBAT = new THREE.Color(1.5, 0.8, 1.15);
/** 剑弧颜色：最高那颗的种类色（冰太白，换成看得见的蓝） */
const TINT = {}; for (const k in KINDS) { const c = col(k === 'frost' ? 0x63c4ff : k === 'fire' ? 0xff7a1f : KINDS[k].color); TINT[k] = [c, c.clone().lerp(WHITE, 0.62)]; }
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), P = new THREE.Vector3(), S = new THREE.Vector3();

function defineArch(arch) {
  const HX = Math.PI / 2;
  // 飞剑：剑身单位长度沿 +Z，剑柄单独成件，长度拉伸时不变形
  arch.define('orbblade', () => merge([
    { g: ext([[-0.34, 0], [-0.5, 0.55], [-0.42, 0.78], [0, 1], [0, 0]], 0.3, 0), c: 0xffffff, r: [HX, 0, 0] }, { g: ext([[0, 0], [0, 1], [0.42, 0.78], [0.5, 0.55], [0.34, 0]], 0.3, 0), c: 0x9adcf5, r: [HX, 0, 0] },
    { g: box(0.16, 0.36, 0.62), c: 0x4ac8ff, p: [0, 0, 0.33] },
  ]), { max: 16, cut: 0xffffff });
  arch.define('orbhilt', () => merge([
    { g: cone(0.17, 0.72, 6), c: 0xffc93a, ct: 0xffe88a, p: [0.36, 0, 0.08], r: [0, 0, -1.35] }, { g: cone(0.17, 0.72, 6), c: 0xffc93a, ct: 0xffe88a, p: [-0.36, 0, 0.08], r: [0, 0, 1.35] },
    { g: cyl(0.13, 0.15, 0.62, 8), c: 0x4a3fd0, ct: 0x7a6af0, p: [0, 0, -0.36], r: [HX, 0, 0] }, { g: sph(0.24, 10, 8), c: 0x7af6ff, p: [0, 0.06, 0.02] }, { g: sph(0.2, 10, 8), c: 0xffc93a, p: [0, 0, -0.74] },
    { g: cone(0.14, 0.6, 5), c: 0xff5a7a, ct: 0xffb0c0, p: [0, 0, -1.12], r: [-HX, 0, 0] },
  ]), { max: 16, cut: 0xffffff });
  // 剑影：没有柄，两面深浅分明，颜色由调用方给（合体"锋"的转刀、王级的影子剑）
  arch.define('ghostblade', () => merge([
    { g: ext([[-0.34, 0.16], [-0.38, 0.86], [0, 1], [0, 0.16]], 0.24, 0), c: 0xffffff, r: [HX, 0, 0] }, { g: ext([[0, 0.16], [0, 1], [0.38, 0.86], [0.34, 0.16]], 0.24, 0), c: 0x9fc08a, r: [HX, 0, 0] },
    { g: box(1.5, 0.5, 0.045), c: 0x4f7a3a, p: [0, 0, 0.15] }, { g: box(0.3, 0.4, 0.14), c: 0x4f7a3a, p: [0, 0, 0.07] },
  ]), { max: 40, cut: 0xffffff, shadow: false });
  // 石刺：三根一簇，褐石头、亮尖
  const spike = (r, h, x, z, rx, rz) => [{ g: cone(r, h, 5), c: 0x9a6a34, ct: 0xf6dc9c, p: [x, h / 2 - 0.1, z], r: [rx, 0, rz], flat: true }];
  arch.define('qspike', () => merge([
    ...spike(0.42, 1.9, 0, 0, 0.1, 0.05), ...spike(0.3, 1.25, 0.42, 0.12, 0.1, -0.4), ...spike(0.28, 1.05, -0.4, 0.1, 0.15, 0.45), ...spike(0.22, 0.8, 0.1, -0.42, -0.45, 0),
    { g: ico(0.24, 0), c: 0x7a5228, p: [0.5, 0.06, 0.42], flat: true }, { g: ico(0.2, 0), c: 0x7a5228, p: [-0.5, 0.06, -0.3], flat: true },
  ]), { max: 72, cut: 0xffe9a0 });
  // 火苗：顶在着火敌人的头上，沿着业火剑身排开，也是火墙与火柱
  arch.define('flame', () => merge([
    { g: lathe([[0, 0], [0.3, 0.1], [0.36, 0.3], [0.24, 0.6], [0.08, 0.92], [0, 1.05]], 8), c: 0xff3a24, ct: 0xff9a2a },
    { g: lathe([[0, 0.05], [0.24, 0.14], [0.22, 0.36], [0.08, 0.62], [0, 0.7]], 7), c: 0xfff3b0, ct: 0xffd23f, p: [0, 0, 0.17] },
    { g: cone(0.14, 0.42, 6), c: 0xe0281e, ct: 0xff7a1f, p: [0.24, 0.36, -0.05], r: [0, 0, -0.35] }, { g: cone(0.12, 0.36, 6), c: 0xe0281e, ct: 0xff7a1f, p: [-0.25, 0.3, 0], r: [0, 0, 0.4] },
  ]), { max: 130, cut: 0xffffff, shadow: false });
  // 冰雕底座：从脚下包上来的冰棱（敌人本体由 enemies.js 染成冰蓝）；放大了就是合体"冰"的冰棱圈
  arch.define('icecage', () => merge([
    ...Array.from({ length: 6 }, (_, i) => { const a = i / 6 * TAU + 0.5, h = 0.5 + (i % 3) * 0.2; return { g: cone(0.24, h, 5), c: 0x4ab4f5, ct: 0xf2fdff, p: [Math.sin(a) * 1.02, h / 2 - 0.06, Math.cos(a) * 1.02], r: [0.42 * Math.cos(a), 0, -0.42 * Math.sin(a)], flat: true }; }),
  ]), { max: 48, cut: 0xffffff, shadow: false });
  arch.define('icering', () => merge(Array.from({ length: 18 }, (_, i) => { const a = i / 18 * TAU, h = [1, 0.62, 0.8][i % 3], w = 0.1 + h * 0.035; return { g: cone(w, h, 5), c: 0x4ab4f5, ct: 0xf6feff, p: [Math.sin(a), h / 2 - 0.05, Math.cos(a)], r: [0.3 * Math.cos(a), 0, -0.3 * Math.sin(a)], flat: true }; })), { max: 6, cut: 0xffffff, shadow: false });
  arch.define('iceshard', () => merge([{ g: ico(1, 0), c: 0x7fd4ff, ct: 0xffffff, s: [0.26, 0.2, 0.8], flat: true }]), { max: 36, cut: 0xffffff, shadow: false });
  // 凤羽：不灭触发时在背后展开成翼；没用掉之前收在背上
  arch.define('feather', () => merge([
    { g: ext([[0, 0], [0.16, 0.35], [0.2, 0.7], [0, 1.25], [-0.2, 0.7], [-0.16, 0.35]], 0.06, 0.015), c: 0xff8a1f, ct: 0xffe14a, r: [HX, 0, 0] },
    { g: ext([[0, 0.12], [0.08, 0.45], [0, 0.95], [-0.08, 0.45]], 0.1, 0), c: 0xffffff, ct: 0xfff3b0, r: [HX, 0, 0] },
  ]), { max: 24, cut: 0xffffff, shadow: false });
  // 剑身挂饰：冰碴、石棱（贴在刃口上朝外长），剑尖的炮口与磁铁
  arch.define('bladeice', () => merge([{ g: cone(0.3, 1, 5), c: 0x4ab4f5, ct: 0xf6feff, p: [0.42, 0, 0.1], r: [0, 0, -1.25], flat: true }, { g: cone(0.2, 0.62, 5), c: 0x4ab4f5, ct: 0xf6feff, p: [0.3, 0, 0.42], r: [0.5, 0, -1.05], flat: true }]), { max: 20, cut: 0xffffff, shadow: false });
  arch.define('bladerock', () => merge([{ g: cone(0.42, 0.9, 4), c: 0x9a6a34, ct: 0xf6dc9c, p: [0.36, 0, 0], r: [0, 0, -1.4], flat: true }, { g: ico(0.26, 0), c: 0x7a5228, p: [0.1, 0.1, 0.36], flat: true }]), { max: 20, cut: 0xffe9a0, shadow: false });
  arch.define('tipgun', () => merge([{ g: cyl(0.62, 0.5, 0.9, 12), c: 0x5a4a9a, ct: 0x8f7fd0, r: [HX, 0, 0] }, { g: tor(0.6, 0.16, 6, 16), c: 0xffc93a, p: [0, 0, 0.45] }, { g: cyl(0.42, 0.42, 0.1, 12), c: 0x1d1238, p: [0, 0, 0.47], r: [HX, 0, 0] }, { g: tor(0.5, 0.1, 6, 14), c: 0xff8a1f, p: [0, 0, -0.34] }]), { max: 2 });
  arch.define('tipmag', () => merge([{ g: tor(0.62, 0.24, 7, 14, Math.PI), c: 0xff3b4e, r: [-HX, 0, 0] }, ...[-0.62, 0.62].flatMap((x) => [{ g: box(0.48, 0.48, 0.5), c: 0xff3b4e, p: [x, 0, 0.22] }, { g: box(0.5, 0.5, 0.34), c: 0xf4f0ff, p: [x, 0, 0.62] }])]), { max: 2 });
  // 电桩：石墩子上顶一颗紫晶
  arch.define('zappole', () => merge([
    { g: cyl(0.34, 0.62, 0.5, 6), c: 0x7a5228, ct: 0xb98848, p: [0, 0.25, 0], flat: true }, { g: cyl(0.2, 0.3, 1.7, 6), c: 0x9a6a34, ct: 0xe8c47c, p: [0, 1.2, 0], flat: true }, { g: tor(0.3, 0.09, 5, 12), c: 0xffc93a, p: [0, 1.7, 0], r: [HX, 0, 0] },
    { g: ico(0.42, 0), c: 0x7a2cff, ct: 0xc78bff, p: [0, 2.36, 0], s: [0.8, 1.25, 0.8], flat: true },
  ]), { max: 6 });
  arch.define('bomblet', () => merge([{ g: sph(0.42, 10, 8), c: 0x4a3a86, ct: 0x7f6fc8 }, { g: tor(0.42, 0.07, 5, 14), c: 0xff8a1f, r: [HX, 0, 0] }, { g: cyl(0.12, 0.12, 0.2, 7), c: 0xffc93a, p: [0, 0.44, 0] }, { g: ico(0.15, 0), c: 0xffe14a, p: [0, 0.62, 0], flat: true }]), { max: 16 });
}

/** 剑身往下掉的东西，按种 */
const DRIP = {
  slime: { colors: [0x3fa9ff, 0x9fdcff], speed: [0, 1.5], up: [-1, 1.5], size: [0.16, 0.34], shape: SH.dot, g: 16, life: [0.4, 0.7] },
  edge: { colors: [0xffffff, 0xc8ff9a], speed: [0, 1], up: [0, 1], size: [0.22, 0.46], shape: SH.star, g: 0, life: [0.16, 0.3], tip: true },
  boom: { colors: [0xffe14a, 0xff8a1f, 0xffffff], speed: [2, 6], up: [1, 5], size: [0.16, 0.32], shape: SH.streak, g: 12, life: [0.2, 0.4], tip: true },
  blood: { colors: [0xff6fae, 0xff4a8e], speed: [0, 0.8], up: [-1, 0.5], size: [0.16, 0.3], shape: SH.dot, g: 14, life: [0.35, 0.6] },
  rock: { colors: [0xd9a24a, 0x8a5a22, 0xf6dc9c], speed: [0.5, 2], up: [0, 2], size: [0.14, 0.3], shape: SH.shard, g: 18, life: [0.35, 0.6] },
  bolt: { colors: [0xffffff, 0xc78bff], speed: [2, 7], up: [0, 4], size: [0.12, 0.26], shape: SH.streak, g: 4, life: [0.12, 0.25] },
  frost: { colors: [0xffffff, 0xcdf2ff], speed: [0, 0.8], up: [-0.6, 0.4], size: [0.16, 0.34], shape: SH.star, g: 1.2, life: [0.5, 0.9] },
  fire: { colors: [0xffe14a, 0xff6a2a, 0xfff3b0], speed: [0, 0.8], up: [2.5, 5], size: [0.2, 0.4], shape: SH.streak, g: -3, life: [0.22, 0.36], fade: true },
  wave: { colors: [0xffffff, 0x8ff5e6], speed: [1, 4], up: [0, 2], size: [0.18, 0.36], shape: SH.streak, g: -1, life: [0.25, 0.45], fade: true },
};

export class Powers {
  constructor(G) {
    this.G = G; const sc = G.view.scene;
    defineArch(G.arch);
    this.glyph = new Glyphs(sc); this.bolts = new Bolts(sc); this.ice = new IceBlocks(sc); this.domes = new Domes(sc); this.bubble = bubbleMesh(sc);
    this.back = new SwordMesh(sc, G.sword.mesh.skin); this.back.group.visible = false;
    // 剑气池：命中测试闭包随对象复用
    this.waves = Array.from({ length: 32 }, () => { const w = { on: false, hits: new Set() }; w.test = (t, r) => { const dx = t.x - w.x, dz = t.z - w.z, side = dx * w.c - dz * w.s, k = side / w.hw; if (Math.abs(side) > w.hw + r) return -1; const f = dx * w.s + dz * w.c + w.sag * k * k; return f < r + 0.35 && f > -w.th - r ? 1 : -1; }; return w; });
    this.marks = []; this.spikes = []; this.queue = []; this.acts = []; this.warns = []; this.pucks = []; this.pools = []; this.poles = []; this.rings = []; this.bats = []; this.tok = {}; this.last = {};
    // 圆 / 圆环 / 扇形 / 线段命中测试（复用，避免每次新建闭包）
    this.ct = { x: 0, z: 0, r: 0 }; this.inCircle = (t, r) => (dist2(t.x, t.z, this.ct.x, this.ct.z) < (this.ct.r + r) ** 2 ? 1 : -1);
    this.rg = { x: 0, z: 0, d: 0, w: 0 }; this.inRing = (t, r) => (Math.abs(Math.hypot(t.x - this.rg.x, t.z - this.rg.z) - this.rg.d) < this.rg.w + r ? 1 : -1);
    this.fn = { x: 0, z: 0, a: 0, h: 0, r0: 0, r1: 0 }; this.inFan = (t, r) => { const g = this.fn, dx = t.x - g.x, dz = t.z - g.z, d = Math.hypot(dx, dz); return d < g.r1 + r && d > g.r0 - r && Math.abs(angDiff(g.a, angOf(dx, dz))) < g.h + Math.min(1.5, r / Math.max(d, 0.5)) ? 1 : -1; };
    this.sg = { x: 0, z: 0, s: 0, c: 1, len: 1, hw: 1 }; this.inSeg = (t, r) => { const g = this.sg, dx = t.x - g.x, dz = t.z - g.z, f = dx * g.s + dz * g.c, d = Math.abs(dx * g.c - dz * g.s); return f > -r && f < g.len + r && d < g.hw + r ? 1 : -1; };
    this.reset();
    const on = (t, fn) => G.bus.on(t, (e) => { if (G.game?.state === 'play') fn.call(this, e); });
    on('swing', this.onSwing); on('swingEnd', this.onSwingEnd); on('thrust', this.gun); on('throw', this.onThrow);
    on('skewer', () => { if (this.take('quake', 1, 0.9)) this.quake(G.sword.thrust?.ang ?? G.hero.aimAng, G.sword.shown * 0.95 + 4, 0.05); });
    on('dashEnd', this.shadow); on('hit', this.onHit); on('kill', this.onKill); on('prehurt', this.onPrehurt); on('predeath', this.onPredeath);
    on('ult', (u) => { u.wt = 0; });
    G.bus.on('finisher', ({ phase }) => { if (phase === 'start') this.clearFx(); });
  }

  reset() { this.clearFx(); this.orbA = 0; this.orbK = 0; this.guardT = 1.5; this.guardUp = false; this.guardK = 0; this.blood = 0; this.backL = 0; this.wingT = 9; this.propT = 0; this.hot = 0; this.lowK = 0; this.hopWas = 0; this.selfT = this.poolT = this.lowT = this.wireT = this.dripT = 0; this.trod = null; this.bats.length = 0; }
  clearFx() { for (const w of this.waves) w.on = false; for (const k of ['marks', 'spikes', 'queue', 'acts', 'pucks', 'pools', 'poles', 'rings']) this[k].length = 0; this.bolts.list.length = 0; }

  // ———————————— 公用 ————————————
  /** 当前"一刀面板伤害"，衍生伤害都以它为基准 */
  get base() { const G = this.G; return G.stats.dmg * (1 + G.sword.len * 0.05); }
  /** 参与尺寸计算的剑长（封顶，避免极端长度下铺满全屏） */
  get L() { return Math.min(this.G.sword.shown, 40); }
  /** 令牌桶：最多连发 cap 次，每秒回复 rate 次 */
  take(k, cap, rate) { const now = this.G.time.now, b = (this.tok[k] ??= { n: cap, t: now }); b.n = Math.min(cap, b.n + (now - b.t) * rate); b.t = now; if (b.n < 1) return false; b.n--; return true; }
  snd(name, gap = 0.06, o) { const now = this.G.time.now; if (now - (this.last[name] ?? -9) < gap) return; this.last[name] = now; this.G.audio.play(name, o); }
  mark(kind, x, z, rot, sx, sz, life, c1, c2, o = {}) { if (this.marks.length > 90) this.marks.shift(); this.marks.push({ kind, x, z, rot, sx, sz, life, c1, c2, t: -(o.delay ?? 0), y: o.y ?? 0.1, q: o.q ?? rand(10), a: o.a ?? 1, grow: o.grow }); }
  later(t, k, o) { if (this.queue.length < 140) this.queue.push({ t, k, o }); }
  /** 一小段演出：{ t 起点(负数为延后), life, tick(o,dt), draw(o), end(o) } */
  act(o) { if (this.acts.length > 48) this.acts.shift(); o.t ??= 0; this.acts.push(o); return o; }
  /** 有红圈时自己的特效得让路：盖着红圈的石刺、火墙压矮，大剑收窄，别让人看不见要躲哪儿 */
  hush(x, z, r = 0) { for (const d of this.warns) { const p = d.mesh.position, s = d.mesh.scale; if (dist2(x, z, p.x, p.z) < (Math.max(s.x, s.z) + r) ** 2) return 0.3; } return 1; }
  get c1() { return this.G.sword.trail.mat.uniforms.uC.value; }
  get c2() { return this.G.sword.trail.mat.uniforms.uC2.value; }

  /** 对通过 test 的目标结算衍生伤害。o: { kind, dmg, hits(去重 Set), ang(固定受力方向), x, z, knock, max } */
  smite(test, o) {
    const T = this.G.enemies.targets; let n = 0;
    for (let i = T.length - 1; i >= 0; i--) {
      const t = T[i];
      if (!t || !t.alive || o.hits?.has(t) || test(t, t.r) < 0) continue;
      o.hits?.add(t);
      const ang = o.ang ?? angOf(t.x - o.x, t.z - o.z);
      this.G.combat.strike(t, { kind: o.kind, bk: o.bk, raw: o.dmg, ang, dir: ang, sign: 1, knock: o.knock ?? 1, noGrow: true });
      if (++n >= (o.max ?? 99)) break;
    }
    return n;
  }
  /** 衍生攻击也能斩断够格的物件（不够格的直接略过，不弹刀） */
  chop(test, x, z, r, dir, { big = true, hits, max = 4, grass = true } = {}) {
    const W = this.G.world, tier = this.G.sword.tier; let n = 0;
    for (const p of W.near(x, z, r + 2)) {
      if (!p.alive || hits?.has(p) || p.def.tier > tier || (!big && p.def.big) || test(p, p.r) < 0) continue;
      hits?.add(p); W.cutProp(p, dir ?? angOf(p.x - x, p.z - z), { kind: 'sweep', sign: 0, quiet: n > 0 }); if (++n >= max) break;
    }
    if (grass) W.grass?.cut(x, z, r, test);
  }
  circle(x, z, r) { const c = this.ct; c.x = x; c.z = z; c.r = r; return this.inCircle; }
  ring(x, z, d, w) { const c = this.rg; c.x = x; c.z = z; c.d = d; c.w = w; return this.inRing; }
  fan(x, z, a, h, r0, r1) { const c = this.fn; c.x = x; c.z = z; c.a = a; c.h = h; c.r0 = r0; c.r1 = r1; return this.inFan; }
  seg(x, z, ang, len, hw) { const g = this.sg; g.x = x; g.z = z; g.s = Math.sin(ang); g.c = Math.cos(ang); g.len = len; g.hw = hw; return this.inSeg; }

  // ———————————— 事件 ————————————
  onSwing(w) {
    w.wn = w.turns = 0; const s = this.G.stats;
    if (s.magnetic) this.pull(w);
    if (s.forge && this.hot >= 1) { this.hot = 0; w.dmg *= at(LV.forge.mul, s.forge); this.later(0.12, 'flare', { ang: w.aim, half: w.kind === 'spin' ? Math.PI : s.arc / 2 }); }
  }
  onSwingEnd(w) {
    const G = this.G, s = G.stats, h = G.hero; this.swingTick(w);
    if (s.edge >= 4) this.echo(w);
    if (w.kind !== 'spin') return;
    this.quake(w.aim, G.sword.shown * 1.1 + 3);
    if (s.lava) this.lava(h.x, h.z, HAND + this.L * 0.88);
    if (s.pole) this.plant(h.x + Math.sin(w.aim) * (1.5 + this.L * 0.8), h.z + Math.cos(w.aim) * (1.5 + this.L * 0.8));
  }

  onHit({ t, hit, res }) {
    const s = this.G.stats, B = this.G.beads, main = MAIN.has(hit.kind);
    if (s.storm && hit.kind === 'zap' && !res.blocked && !res.killed) { if (t.frozenT > 0 && this.take('shatter', 6, 10)) { t.frozenT = 0; t.frost = 0; this.later(0.05, 'shatter', { x: t.x, z: t.z, src: t }); } else this.chill(t, 2); } // 霜雷：雷劈到的会冻，劈到冰雕就碎，碎了又是雷
    if (s.blaze && hit.kind === 'boom' && !res.blocked && !res.killed) this.ignite(t);    // 燎原：炸到就着火
    if (res.blocked || !(main || ELEM.has(hit.kind))) return;
    if (s.chillwave && hit.kind === 'wave' && !res.killed) this.chill(t, 3);              // 寒锋
    if (main) { this.spray(t); if (s.edge) this.scar(t, hit, res); }
    // 冰雕被砍：碎一地，寒气溅给旁边的敌人。有冰壶就先滑出去，撞够了再碎
    if (s.frost && t.frozenT > 0 && (main || res.killed)) {
      if (s.curl && main && t.def && this.slide(t, hit.ang + (hit.kind === 'thrust' ? 0 : (hit.sign ?? 1) * 0.45))) return;
      if (this.take('shatter', 6, 10)) { t.frozenT = 0; t.frost = 0; t.slowT = 0.3; this.later(0.02, 'shatter', { x: t.x, z: t.z, src: t }); }
    } else if (!res.killed && s.frost) this.chill(t, main ? (B.fresh('frost') ? 3 : 1) : 0.5);
    if (!res.killed && s.burn) this.ignite(t);
    if (main && s.chain && (B.fresh('bolt') || Math.random() < at(LV.chain.p, s.chain)) && this.take('chain', 2, 3.5)) this.later(0, 'sky', { x: t.x, z: t.z, h: t.h ?? 1 });
  }

  onKill({ e, hit }) {
    if (!hit || hit.kind === 'blast') return;
    const G = this.G, s = G.stats, B = G.beads, sw = G.sword, main = MAIN.has(hit.kind), mine = MINE.has(hit.kind);
    // 衍生击杀：也让剑长一点、续连击、攒剑意（比亲手砍少一半）
    if (mine) { if (this.take('feed', 10, 16)) sw.grow(0.028 * (e.growMul ?? 1), e.x, e.z); sw.addCombo(); sw.feedUlt(0.006 * (e.ultMul ?? 1)); this.snd('slice', 0.05, { n: 2, x: e.x }); }
    if (s.boom && (main || ELEM.has(hit.kind) || (s.boom >= 3 && hit.kind === 'boom')) && (main && B.fresh('boom') || Math.random() < at(LV.boom.p, s.boom) * (hit.kind === 'boom' ? 0.6 : 1)) && this.take('boom', 5, 8)) this.later(0.05 + rand(0.1), 'boom', { x: e.x, z: e.z });
    // 弹：被砍死的怪整只飞出去，一路砸过去；合体的果冻罩弹死的也飞；王级被砸死的、冰壶撞死的接着飞
    // 冰壶：身上带霜的，砍死了也冻成一坨滑出去
    if (s.curl && main && !e.soul && !e.puck && (e.frozenT > 0 || e.frost > 0) && this.take('puck', 2 + s.curl, 2 + s.curl)) this.slide(e, hit.ang + (hit.kind === 'thrust' ? 0 : (hit.sign ?? 1) * 0.45));
    else if (hit.bk === 'slime' ? this.take('bowl', 6, 4) : s.bowl && !e.soul && (main || hit.kind === 'puck' || (s.bowl >= 4 && hit.kind === 'bowl')) && this.take('bowl', 3 + s.bowl, 3 + s.bowl * 2)) this.bowl(e, hit.dir);
    if (s.burn && e.burnT > 0) this.spreadFire(e);
    if (s.leech) { this.sip(e); this.drink(1); }
  }
  /** 业火传染；王级在原地冒一根火柱 */
  spreadFire(e) {
    const G = this.G, s = G.stats; let n = at(LV.burn.spread, s.burn); const r = 2.4 + this.L * 0.08;
    if (n && this.take('spread', 5, 8)) for (const o of G.enemies.list) if (o.alive && !(o.burnT > 0) && dist2(o.x, o.z, e.x, e.z) < r * r) { this.ignite(o); G.fx.burst(e.x, 0.8, e.z, { n: 3, color: 0xffb02e, ang: angOf(o.x - e.x, o.z - e.z), spread: 0.15, speed: [8, 14], up: [2, 4], size: [0.2, 0.36], shape: SH.streak, g: 6 }); if (--n <= 0) break; }
    if (s.burn >= 4 && this.take('pillar', 4, 3.5)) this.pillar(e.x, e.z);
  }
  /** 饮血：攒够数回一颗心，满血或这座岛已经喝够了就改喂剑。回血那一跳会把近处的怪震开 */
  drink(n) {
    const G = this.G, s = G.stats, h = G.hero, sw = G.sword; if ((this.blood += n) < at(LV.leech.n, s.leech) || !this.take('beat', 1, 0.6)) return; // 杀得再快，也得等上一跳落下去
    if (this.sipAt !== G.stage.def) { this.sipAt = G.stage.def; this.sips = 0; }
    G.beads.fire('blood'); this.blood = 0; if (this.sips < at(LV.leech.cap, s.leech) && h.heal(1)) this.sips++; else { const g = sw.grow(0.9); G.audio.play('shard'); if (g >= 0.3) G.fx.text(h.x, 2.4 * h.scale + 1, h.z, `+${g.toFixed(1)}米`, { size: 24, color: '#ff9ac0' }); }
    const r = 2.2 + s.leech * 0.6 + this.L * 0.16; this.mark(K.heart, h.x, h.z, 0, r, r, 0.26, ROSE, PINK, { grow: true, a: 0.6 }); this.smite(this.circle(h.x, h.z, r), { kind: 'burst', dmg: this.base * at(LV.leech.beat, s.leech), x: h.x, z: h.z, knock: 1.5 }); this.snd('thud', 0.1, { pitch: 0.7 });
  }

  // ———————————— 弹 / 锋 ————————————
  /** 连蹦：落地之后接着蹦。甩掉的那颗可能正好拆了这个奇招，所以认的是甩之前的等级 */
  onThrow() { const lv = Math.max(this.G.stats.hop ?? 0, this.hopWas); if (lv && !this.G.stats.eat) for (const f of this.G.beads.fly) if (!f.hopped) { f.hopped = true; this.act({ life: f.dur - f.t, end: () => this.hop(f.b, f.x1, f.z1, at(LV.hop.n, lv), f.k ?? 1, f.keep) }); } }
  hop(b, x, z, left, k, bomb) {
    const G = this.G, R = 7 + this.L * 0.3; let to = null, bd = R * R;
    for (const t of G.enemies.targets) { const d = dist2(t.x, t.z, x, z); if (t.alive && !t.soul && d > 6 && d < bd) { bd = d; to = t; } }
    const a = rand(TAU), o = { x: to?.x ?? x + Math.sin(a) * 3, z: to?.z ?? z + Math.cos(a) * 3 }; G.world.clampIn(o, 1.2);
    const D = Math.hypot(o.x - x, o.z - z), size = b.size;
    this.act({ life: 0.3 + D * 0.012,
      draw: (q) => {
        const u = clamp(q.t / q.life, 0, 1), px = x + (o.x - x) * u, pz = z + (o.z - z) * u, y = 0.6 + Math.sin(u * Math.PI) * (2.4 + D * 0.12);
        if (bomb) G.arch.get('bomblet').dyn.push(M.compose(P.set(px, y, pz), Q.setFromEuler(E.set(q.t * 14, a, 0)), S.setScalar(size)), null, 0); else { b.e.tiltX = q.t * 14; G.beads.puppet(b, px, y, pz, size, a, 0.2); b.e.tiltX = 0; }
      },
      end: () => { // 每蹦一下砸一下，砸出它自己那种的花样；越蹦越轻
        const r = 1.5 + b.lv * 0.7 + this.L * 0.06, kk = k * 0.6; G.fx.ring(o.x, o.z, r * 1.2, { color: KINDS[b.k].color, life: 0.35, width: 0.35 }); G.fx.dust(o.x, 0.2, o.z, 5, r * 0.5); G.view.shake(0.14); this.snd('slam', 0.05, { x: o.x, vol: 0.7 });
        this.smite(this.circle(o.x, o.z, r), { kind: 'throw', dmg: this.base * at(LV.hop.dmg, b.lv) * kk, x: o.x, z: o.z, knock: 1.4 }); this.boom({ x: o.x, z: o.z, r: r * 1.1, dmg: this.base * at(LV.boom.dmg, b.lv) * kk, mini: true });
        if (left > 1) this.hop(b, o.x, o.z, left - 1, Math.max(0.35, k * 0.85), bomb);
      },
    });
  }
  bowl(e, dir) {
    this.G.beads.fire('slime');
    const G = this.G, lv = Math.max(1, G.stats.bowl), raw = this.base * at(LV.bowl.dmg, lv), big = 0.85 + lv * 0.12; let left = at(LV.bowl.n, lv);
    const q = G.shots.fire({ x: e.x, z: e.z, y: 0.45, ang: dir + rand(-0.2, 0.2), speed: 24 + this.L * 0.5, r: Math.max(0.6, e.r) * big + this.L * 0.015, arch: e.arch.name, scale: e.scale * big, spin: 22, life: 0.5 + lv * 0.1, friendly: true, pierce: true, color: e.def.color });
    q.onHit = (t) => {
      G.combat.strike(t, { kind: 'bowl', raw, ang: q.ang, dir: q.ang, sign: 1, knock: 1.6, noGrow: true }); G.fx.pop(q.x, 0.8, q.z, e.def.color, 0.8); this.snd('hit', 0.05, { n: 4, x: q.x });
      if (--left <= 0 || t.boss) { q.life = 0; return; }
      if (lv < 3) return; // 巨以上：砸完一只，弹向下一只
      let to = null, bd = (6 + this.L * 0.25) ** 2; for (const o of G.enemies.targets) { if (!o.alive || q.hits.has(o) || o === t || o.soul) continue; const d = dist2(o.x, o.z, q.x, q.z); if (d < bd) { bd = d; to = o; } }
      if (to) { q.ang = angOf(to.x - q.x, to.z - q.z); q.t = Math.min(q.t, q.life - 0.3); G.fx.ring(q.x, q.z, q.r * 2.2, { color: 0x7fcbff, life: 0.2 }); }
    };
    q.onEnd = () => G.fx.puff(q.x, 0.6, q.z, 4, e.def.color, 0.6);
  }
  /** 锋：刀口留在怪身上；巨以上把残血的直接了断（精英和贼留着给你串） */
  scar(t, hit, res) {
    this.G.beads.fire('edge', 0.8);
    const s = this.G.stats, lv = s.edge, y = Math.min(2, (t.h ?? 1) * 0.6), r = (t.r ?? 0.6) + 0.5 + lv * 0.28;
    if (lv >= 3 && !res.killed && t.def && !t.elite && !t.thief && !t.soul && t.hp < t.maxHp * at(LV.edge.cull, lv)) {
      const a = rand(TAU); for (const b of [a, a + 1.4]) this.mark(K.slash, t.x, t.z, b, 0.26 + lv * 0.05, r * 1.6, 0.3, WHITE, GREEN, { y });
      this.G.combat.strike(t, { kind: 'cull', raw: t.hp * 3, ang: hit.ang, dir: hit.dir, sign: 1, knock: 0.6, noGrow: true }); return;
    }
    if (this.take('scar', 5, 16)) this.mark(K.slash, t.x, t.z, hit.dir + rand(-0.5, 0.5), 0.1 + lv * 0.05, r, 0.2, WHITE, GREEN, { y });
  }
  /** 锋·王：剑过去之后，影子再砍一遍 */
  echo(w) {
    const G = this.G, h = G.hero, span = clamp(w.to - w.from, -TAU, TAU), R = G.sword.reach, hits = new Set(), dmg = this.base * LV.edge.echo * w.dmg; let a = w.from, x = h.x, z = h.z;
    this.act({ t: -0.04, life: 0.24,
      tick: (o) => { if (o.t < 0) return; const b = w.from + span * ease.outQuad(Math.min(1, o.t / 0.18)); this.smite(this.fan(x, z, (a + b) / 2, Math.abs(b - a) / 2 + 0.04, 0, R), { kind: 'echo', dmg, hits, x, z, knock: 0.6 }); a = b; },
      draw: (o) => { const k = o.t < 0.16 ? 1 : 1 - (o.t - 0.16) / 0.08, d = Math.sign(span); this.blade(x + Math.sin(a) * HAND, 1.3, z + Math.cos(a) * HAND, a, R - HAND, (0.5 + this.L * 0.045) * k, STEEL); this.glyph.add(K.tail, x, 1.15, z, a, R * d, R, 0.3, WHITE, GREEN, 0.5 * k, Math.min(Math.abs(a - w.from) + 0.05, 1.7)); },
    });
  }
  blade(x, y, z, ang, len, w, c) { w *= 0.36 + 0.64 * this.hush(x, z, len); this.G.arch.get('ghostblade').dyn.push(M.compose(P.set(x, y, z), Q.setFromEuler(E.set(0, ang, 0)), S.set(w * 2, w * 1.2, Math.max(0.01, len))), null, 0.12, c); }
  /** 甩出去的一把剑影，穿过去谁挨谁 */
  dart(x, z, a, o) {
    const hits = new Set(), s = Math.sin(a), c = Math.cos(a); let d = o.len * 0.3;
    this.act({ life: o.life, tick: (_, dt) => { d += o.speed * dt; this.smite(this.seg(x + s * d, z + c * d, a, o.len, o.w), { kind: 'burst', dmg: o.dmg, hits, ang: a, x, z }); }, draw: (q) => this.blade(x + s * d, 1, z + c * d, a, o.len, o.w * Math.min(1, (1 - q.t / q.life) * 3), o.c) });
  }
  /** 磁剑：够不着的吸到剑尖上，贴脸的推到剑尖上 */
  pull(w) {
    const G = this.G, lv = G.stats.magnetic, h = G.hero, R = G.sword.reach, to = R * 0.88, far = R * at(LV.magnet.range, lv) + 2, most = at(LV.magnet.pull, lv), half = w.kind === 'spin' ? 9 : G.stats.arc / 2 + 0.25, cap = 8 + lv * 4; let n = 0;
    for (const e of G.enemies.list) {
      if (e.elite || e.soul || e.leap || e.spawnT > 0) continue; const dx = e.x - h.x, dz = e.z - h.z, d = Math.hypot(dx, dz) || 1; if (d > far || Math.abs(d - to) < 0.5 || Math.abs(angDiff(w.aim, angOf(dx, dz))) > half) continue;
      if (n >= cap) break; const v = clamp(to - d, -most, most) * 6.5 / Math.max(1, (e.def.weight ?? 1) * 0.6); e.vx = dx / d * v; e.vz = dz / d * v; e.stun = Math.max(e.stun, 0.12);
      if (n++ < 7) G.fx.burst(e.x, (e.h ?? 1) * 0.6, e.z, { n: 1, color: 0xc78bff, ang: angOf(dx, dz) + (v < 0 ? Math.PI : 0), spread: 0.05, speed: [10, 16], up: [0, 1], size: [0.24, 0.4], life: [0.16, 0.24], shape: SH.streak, g: 0 });
    }
    if (n) { this.mark(K.swirl, h.x, h.z, 0, R * 1.02, R * 1.02, 0.26, VIOLET, WHITE, { a: 0.5, y: 0.12 }); this.snd('charge', 0.25, { pitch: 1.5, vol: 0.5 }); }
  }

  // ———————————— 合体爆发 ————————————
  /** 以 (x,z) 为心按种爆发一圈。lv 为合出来的等级；甩出去砸地时也走这里（lv 1 起） */
  burst(k, lv, x, z, r) { this.G.shots.cut(this.circle(x, z, r)); BURSTS[k](this, lv, x, z, r, { kind: 'burst', bk: k, dmg: this.base * [1.4, 2.4, 5, 12][lv - 1], x, z, knock: 1.4 }); }
  /** 点名落雷 */
  smiteSky(q) {
    const G = this.G, t = q.t; if (!t.alive) return;
    this.column({ x: t.x, z: t.z, w: 0.85 }); G.fx.ring(t.x, t.z, 2.2, { color: 0xc79bff, life: 0.25 }); this.smite(this.circle(t.x, t.z, 1.6), { kind: 'zap', dmg: q.dmg, x: t.x, z: t.z, knock: 0.5, max: 4 });
  }
  /** 一道天雷（只有样子） */
  column({ x, z, w }) { this.bolts.add(x + rand(-1.5, 1.5), 10 + this.L * 0.35, z - 1, x, 0.4, z, w, 0.3); this.mark(K.glow, x, z, 0, 2.6, 2.6, 0.3, WHITE, VIOLET, { a: 0.9 }); this.snd('zap', 0.05, { x }); }
  /** 爆的收尾：一个大的 */
  bigboom(q) {
    const G = this.G; this.mark(K.blast, q.x, q.z, rand(TAU), q.r, q.r, 0.5, CREAM, AMBER, { y: 0.8, grow: true }); this.mark(K.blast, q.x, q.z, rand(TAU), q.r * 0.6, q.r * 0.6, 0.36, WHITE, GOLD, { y: 0.9, grow: true, delay: 0.05 });
    G.fx.burst(q.x, 1, q.z, { n: 10 + q.lv * 7, colors: [0xffffff, 0xffe14a, 0xff8a1f], speed: [9, 16 + q.lv * 2], up: [5, 13], size: [0.24, 0.4 + q.lv * 0.06], shape: SH.streak }); G.fx.dust(q.x, 0.4, q.z, 8, q.r * 0.6, 0xfff3d8);
    G.view.shake(0.2 + q.lv * 0.08); G.audio.play('explode', { x: q.x, pitch: 0.7 }); this.smite(this.circle(q.x, q.z, q.r), { kind: 'boom', dmg: q.dmg, x: q.x, z: q.z, knock: 2 });
  }
  /** 岩：一圈石刺同时顶出来。整圈只算一次命中 */
  stoneRing(q) {
    const G = this.G; for (let i = 0; i < q.n; i++) { const a = q.a + i / q.n * TAU, x = q.x + Math.sin(a) * q.d, z = q.z + Math.cos(a) * q.d; this.stone(x, z, q.s, 0.95); if (i % 2 === 0) G.fx.dust(x, 0.2, z, 2, 0.6); }
    this.smite(this.ring(q.x, q.z, q.d, q.w), { kind: 'burst', dmg: q.dmg, hits: q.hits, x: q.x, z: q.z, knock: 1.6 }); this.chop(this.inRing, q.x, q.z, q.d + q.w, undefined, { max: 3, grass: q.last });
    G.view.shake(0.12); this.snd('cutstone', 0.04, { x: q.x, big: 1 });
  }
  stone(x, z, s, life) { if (this.spikes.length < 70 && !this.G.world.outside(x, z)) this.spikes.push({ x, z, a: rand(TAU), s, t: 0, life: life + rand(0.12) }); }
  /** 气：一层剑气往八方冲 */
  volley(q) { for (let i = 0; i < q.n; i++) this.wave(q.a + i / q.n * TAU, 1, q.k, { x: q.x, z: q.z, dmg: q.dmg }); }
  /** 火墙从 r0 推到 r1，扫到的都点着。ang / half 省略时是一整圈 */
  front(o) {
    const { x, z, r0, r1, n, half = Math.PI, ang = 0, s } = o, hits = new Set(), R = (q) => r0 + (r1 - r0) * ease.outQuad(clamp(q.t / q.life, 0, 1)); let last = 0;
    this.act({ t: o.t ?? 0, life: o.life,
      tick: (q) => {
        if (q.t < 0) return; const r = R(q), T = this.G.enemies.targets, test = this.fan(x, z, ang, half + 0.05, Math.max(0, last - 0.5), r); last = r;
        for (let i = T.length - 1; i >= 0; i--) { const t = T[i]; if (!t?.alive || t.soul || hits.has(t) || test(t, t.r) < 0) continue; hits.add(t); t.burn = Math.max(t.burn ?? 0, o.burn); t.burnT = 3; const a = angOf(t.x - x, t.z - z); this.G.combat.strike(t, { kind: o.kind, raw: o.dmg, ang: a, dir: a, sign: 1, knock: 1.3, noGrow: true }); }
      },
      draw: (q) => { const r = R(q), u = q.t / q.life, k = s * Math.min(1, u * 5) * (u > 0.7 ? (1 - u) / 0.3 : 1), b = this.G.arch.get('flame').dyn, full = half > 3; for (let i = 0; i < n; i++) { const a = ang + (full ? i / n * TAU : ((i + 0.5) / n * 2 - 1) * half); const fx = x + Math.sin(a) * r, fz = z + Math.cos(a) * r; this.flame(b, fx, 0, fz, k * (0.4 + 0.6 * this.hush(fx, fz)), q.t * 14 + i * 2.1, a, -0.35); } },
    });
  }

  /** 护盾：抵消一次伤害，震开四周并清掉附近的子弹 */
  onPrehurt(ev) {
    const G = this.G, s = G.stats, h = G.hero; this.phoenixLv = s.revive; // 挨这一下剑尖那颗会掉，不灭可能跟着拆了：认的是挨打之前
    if (ev.cancel || !this.guardUp) return;
    ev.cancel = true; this.guardUp = false; this.guardT = at(LV.guard.cd, s.guard);
    const r = 2.6 + s.guard * 0.6 + this.L * 0.3;
    G.time.hitstop(0.09); G.time.slow(0.35, 0.18); G.view.shake(0.4); G.audio.play('parry', { x: h.x }); G.audio.play('shield');
    G.fx.ring(h.x, h.z, r * 1.15, { color: 0x7af0ff, life: 0.45, width: 0.35 }); G.fx.ring(h.x, h.z, r * 0.7, { color: 0xffffff, life: 0.35 });
    G.fx.burst(h.x, 1, h.z, { n: 22, colors: [0x8feaff, 0xffffff, 0x4ab8ff], speed: [7, 15], up: [2, 8], size: [0.18, 0.42], shape: SH.shard, r: 1.1 });
    G.fx.text(h.x, 2.6 * h.scale, h.z, '挡住了', { size: 26, color: '#9ff4ff' });
    this.smite(this.circle(h.x, h.z, r), { kind: 'guard', dmg: this.base * s.guard, x: h.x, z: h.z, knock: 2.4 });
    G.shots.cut(this.circle(h.x, h.z, r));
  }

  /** 不灭：倒下的一瞬浴火重生 */
  onPredeath(ev) {
    const G = this.G, h = G.hero; const lv = Math.max(G.stats.revive, this.phoenixLv ?? 0); if (ev.cancel || !lv || G.run.revived) return;
    ev.cancel = true; G.run.revived = true; h.hp = Math.min(h.maxHp, at(LV.revive.hp, lv)); h.iframe = 3; this.wingT = 0;
    const r = 8 + this.L * 0.4;
    G.time.slow(0.15, 0.7); G.view.shake(0.8); G.view.zoomPunch(0.16); G.audio.play('revive'); G.ui.flash?.('#ffe9a0', 0.25);
    G.fx.ring(h.x, h.z, r, { color: 0xffd23f, life: 0.7, width: 0.4 }); G.fx.ring(h.x, h.z, r * 0.65, { color: 0xffffff, life: 0.55 });
    this.mark(K.blast, h.x, h.z, 0, r, r, 0.6, CREAM, GOLD, { grow: true });
    for (let i = 0; i < 40; i++) { const a = i / 40 * TAU; G.fx.burst(h.x + Math.sin(a) * 1.2, 0.6, h.z + Math.cos(a) * 1.2, { n: 1, colors: [0xffd23f, 0xfff3b0, 0xff9a1f], ang: a, spread: 0.1, speed: [9, 18], up: [5, 14], size: [0.3, 0.6], life: [0.6, 1.1], shape: i % 2 ? SH.leaf : SH.streak, g: 9 }); }
    G.fx.text(h.x, 3 * h.scale, h.z, '还没完呢', { size: 34, color: '#ffe14a', life: 1.4 });
    this.later(0.08, 'phoenix', { x: h.x, z: h.z, r });
  }

  // ———————————— 单体附魔 ————————————
  ignite(t, d = this.base * at(LV.burn.dps, this.G.stats.burn)) {
    if (t.soul) return; if (!(t.burnT > 0)) this.G.beads.fire('fire', 0.6);
    if (!(t.burnT > 0) && this.take('igfx', 6, 14)) { this.G.fx.burst(t.x, (t.h ?? 1) * 0.6, t.z, { n: 5, colors: [0xffd23f, 0xff6a2a, 0xfff3b0], speed: [0.5, 2.5], up: [3, 6], size: [0.18, 0.36], shape: SH.puff, g: -4, life: [0.3, 0.5] }); this.snd('burn', 0.25, { x: t.x }); }
    t.burn = Math.max(t.burn ?? 0, d); t.burnT = 3; // 普通敌人的灼烧由 enemies.js 结算，Boss 部件由 bossBurn 结算
  }
  chill(t, v) {
    const G = this.G, lv = G.stats.frost; if (t.soul) return;
    if (!t.def) { // Boss 冻不住：攒满 8 层炸一次冰
      if ((t.frost = (t.frost ?? 0) + v) >= 8) { t.frost = 0; this.later(0.03, 'shatter', { x: t.x, z: t.z, boss: t }); }
      return;
    }
    if (t.frozenT > 0) return;
    if (!(t.slowT > 0)) t.frost = 0;
    t.slow = at(LV.frost.slow, lv); t.slowT = 2.2; t.frost = (t.frost ?? 0) + v;
    if (t.frost < at(LV.frost.hits, lv) * (t.elite ? 2 : 1)) { if (this.take('snow', 6, 12)) G.fx.burst(t.x, (t.h ?? 1) * 0.7, t.z, { n: 3, colors: [0xffffff, 0xa8ecff], speed: [1, 4], up: [2, 5], size: [0.12, 0.24], shape: SH.star, g: 5 }); return; }
    this.freeze(t, at(LV.frost.dur, lv) * (t.elite ? 0.6 : 1));
    this.mark(K.frost, t.x, t.z, rand(TAU), t.r * 2 + 0.6, t.r * 2 + 0.6, 0.7, WHITE, SKY, { y: 0.09 }); this.snd('freeze', 0.1, { x: t.x });
  }
  /** 冻成冰雕 sec 秒 */
  freeze(t, sec) { this.G.beads.fire('frost'); t.frost = 0; t.frozenT = Math.max(t.frozenT, sec); t.stun = Math.max(t.stun, sec); t.iceT = 0; t.slow = Math.max(t.slow, 0.3); t.slowT = Math.max(t.slowT, sec + 1); if (t.state === 'wind' && !t.def.armor) this.G.enemies.cancel(t); }
  /** 饮血的血珠：从敌人身上被剑吸回来（用粒子近似，不参与逻辑） */
  sip(e, force) { if (!force && !this.take('sip', 6, 14)) return; const h = this.G.hero, dx = h.x - e.x, dz = h.z - e.z, d = Math.hypot(dx, dz) || 1, T = 0.32 + d * 0.012; this.G.fx.burst(e.x, 0.9, e.z, { n: 2, colors: [0xff6fae, 0xffc2da], ang: angOf(dx, dz), spread: 0.12, speed: [d / T * 0.9, d / T], up: [2.2, 3.4], size: [0.24, 0.38], life: [T, T], drag: 0, g: 11, shape: SH.dot }); }
  /** 名剑命中碎屑：竹叶、面包渣、水花…… */
  spray(t) { const p = this.G.sword.mesh.skin.spray; if (p && this.take('spray', 5, 18)) this.G.fx.burst(t.x, (t.h ?? 1) * 0.6, t.z, { n: 3, colors: p.colors, shape: p.shape, speed: [3, 8], up: [2, 6], size: [0.14, 0.3], life: [0.3, 0.6], g: p.shape === SH.leaf ? 5 : 14 }); }

  // ———————————— 剑气 / 回旋 ————————————
  /** 每帧检查挥砍进度：剑锋扫过瞄准方向时甩出剑气；回旋每满一圈重新结算命中并卷敌 */
  swingTick(w) {
    const G = this.G, s = G.stats, sw = G.sword, ph = Math.abs(w.last - w.from);
    if (s.wave && w.t >= w.wind) {
      const off = s.arc / 2, n = ph >= off ? 1 + Math.floor((ph - off) / TAU) : 0;
      while (w.wn < n) { const spin = w.kind === 'spin' && w.wn === 0, fan = at(spin ? LV.wave.spin : LV.wave.fan, s.wave), gap = fan >= 8 ? TAU / fan : spin ? 0.55 : 0.42; for (let i = 0; i < fan; i++) this.wave(w.aim + (i - (fan - 1) / 2) * gap, w.sign, fan > 1 && !spin ? 0.55 : 1); w.wn++; }
    }
    if (w.kind !== 'spin' || s.spin <= 1) return;
    const k = Math.floor(ph / TAU + 1e-4);
    if (k > w.turns && k < s.spin) {
      w.turns = k; w.hits.clear(); w.hits2?.clear(); w.dmg = 1;
      const h = G.hero, R = sw.reach + 3;
      for (const e of G.enemies.list) { const dx = h.x - e.x, dz = h.z - e.z, d = Math.hypot(dx, dz); if (e.elite || d > R || d < 2.6 + h.scale) continue; const v = Math.min(15, 6 + d * 0.5) / Math.max(1, (e.def.weight ?? 1) * 0.7); e.vx = dx / d * v; e.vz = dz / d * v; }
      G.audio.play('swing', { len: sw.shown, pitch: 1 + k * 0.12 });
    }
  }
  /** o 给定时是合体爆发甩出来的：从 (x,z) 出发，只带自己的伤害 */
  wave(ang, sign = 1, k = 1, o = null) {
    const G = this.G, s = G.stats, h = G.hero, w = this.waves.find((o) => !o.on); if (!w) return; if (!o) G.beads.fire('wave', 0.6);
    const L = this.L, hw = (0.7 + L * 0.5) * k, r0 = HAND + L * (o ? 0.2 : 0.5);
    w.on = true; w.t = 0; w.s = Math.sin(ang); w.c = Math.cos(ang); w.a = ang; w.hw0 = hw; w.hw = hw * 0.7; w.sag = hw * 0.74; w.th = 0.5 + hw * 0.4;
    w.x = (o?.x ?? h.x) + w.s * r0; w.z = (o?.z ?? h.z) + w.c * r0; w.sky = o ? 0 : s.heaven ? s.heaven + 1 : 0; w.skyT = 0.08; w.spd = 17 + L * 0.75; w.life = (6 + L * 0.95) * at(LV.wave.range, s.wave) / w.spd; w.sign = sign; w.hits.clear();
    w.trips = o || !s.recall ? 0 : at(LV.recall.trips, s.recall); w.back = at(LV.recall.mul, s.recall); w.home = false; /* 回程多重在出手时就定下：飞在半路，奇招可能已经拆了 */ w.dmg = w.raw = o?.dmg ?? this.base * at(LV.wave.dmg, s.wave) * (1 + s.chillwave * 0.3);
    this.snd('wave', 0.05, { x: h.x });
  }
  waveTick(w, dt) {
    const G = this.G, h = G.hero; w.t += dt;
    if (w.home) { // 回锋：奔着手里飞回来，到手再甩出去或者收掉
      const dx = h.x - w.x, dz = h.z - w.z, d = Math.hypot(dx, dz); if (d > 0.5) { w.a = angOf(dx, dz); w.s = dx / d; w.c = dz / d; }
      if (d < 1.6 + this.L * 0.12 || w.t > 1.6) { if (w.trips > 0 && w.t <= 1.6) { w.home = false; w.t = 0; w.hits.clear(); w.a = h.aimAng; w.s = Math.sin(w.a); w.c = Math.cos(w.a); } else { w.on = false; G.fx.ring(h.x, h.z, 1.8, { color: 0xff6fae, life: 0.2 }); return; } }
    } else if (w.t >= w.life) {
      if (w.trips > 0) { w.trips--; w.home = true; w.t = 0; w.hits.clear(); w.dmg = w.raw * w.back; }
      else { w.on = false; G.fx.burst(w.x, 0.9, w.z, { n: 6, color: this.c1.getHex(), ang: w.a, spread: 1.2, speed: [3, 8], up: [0, 3], size: [0.16, 0.34], shape: SH.streak, r: w.hw * 0.7 }); return; }
    }
    const k = w.home ? 0.3 : w.t / w.life, st = w.spd * (1.25 - 0.5 * k) * dt; w.x += w.s * st; w.z += w.c * st;
    w.hw = w.hw0 * (0.7 + 0.38 * ease.outCubic(Math.min(1, w.t / 0.16))); w.sag = w.hw * 0.74; w.th = 0.5 + w.hw * 0.38 + st;
    if (w.sky > 0 && (w.skyT -= dt) <= 0) { w.sky--; w.skyT = w.life * 0.28; if (this.take('heaven', 6, 7)) this.later(0, 'sky', { x: w.x + w.c * w.hw * rand(-0.6, 0.6), z: w.z - w.s * w.hw * rand(-0.6, 0.6), h: 1, k: 0.55 }); } // 天罚
    const n = this.smite(w.test, { kind: 'wave', dmg: w.dmg, hits: w.hits, ang: w.a, knock: w.home ? 0.4 : 0.7 }); if (n && w.home && G.stats.leech) { this.drink(n); this.sip({ x: w.x, z: w.z }); }
    this.chop(w.test, w.x - w.s * w.sag * 0.5, w.z - w.c * w.sag * 0.5, w.hw + 1, w.a, { hits: w.hits, max: 3 });
    if (G.shots.list.length) G.shots.cut(w.test);
    if (Math.random() < dt * 30) { const j = rand(-1, 1), ice = G.stats.chillwave; G.fx.burst(w.x + w.c * w.hw * j - w.s * w.sag * j * j, 0.9, w.z - w.s * w.hw * j - w.c * w.sag * j * j, { n: 1, color: 0xffffff, ang: w.a + Math.PI, spread: 0.3, speed: [1, 4], up: [0, 2], size: ice ? [0.24, 0.42] : [0.14, 0.28], shape: ice ? SH.star : SH.streak, g: 2, life: [0.2, 0.35] }); }
  }

  // ———————————— 裂地 / 燕返 ————————————
  quake(ang, reach, delay = 0) {
    const G = this.G, s = G.stats, h = G.hero; if (!s.quake) return; G.beads.fire('rock');
    const n = at(LV.quake.n, s.quake), rows = at(LV.quake.rows, s.quake), r = 1.0 + s.quake * 0.12 + this.L * 0.07, d0 = 1.6 * h.scale, hits = new Set(), dmg = this.base * at(LV.quake.dmg, s.quake), len = Math.min(reach, 52), x = h.x, z = h.z;
    for (let j = 0; j < rows; j++) {
      const a = ang + (j - (rows - 1) / 2) * 0.42, S1 = Math.sin(a), C1 = Math.cos(a), end = len * (rows > 1 && j !== 1 ? 0.82 : 1), mid = (d0 + end) / 2; this.mark(K.crack, x + S1 * mid, z + C1 * mid, a, r * 0.95, (end - d0) / 2 + 0.4, 1.1, CREAM, GOLD, { delay, y: 0.07 });
      for (let i = 0; i < n; i++) { const f = d0 + (end - d0) * (i + 0.6) / n, q = (i % 2 ? 1 : -1) * r * 0.22; this.later(delay + 0.03 + i * 0.04, 'spike', { x: x + S1 * f + C1 * q, z: z + C1 * f - S1 * q, r: r * (0.8 + 0.45 * i / n), dmg, hits, ang: a, last: i === n - 1 }); }
    }
    G.view.push(ang, 0.7); this.snd('explode', 0.1, { x });
  }
  spike(q) {
    const G = this.G; if (G.world.outside(q.x, q.z)) return;
    this.stone(q.x, q.z, q.r * 0.78, 0.72); const test = this.circle(q.x, q.z, q.r);
    this.smite(test, { kind: 'quake', dmg: q.dmg, hits: q.hits, ang: q.ang, x: q.x, z: q.z, knock: 1.3 });
    this.chop(test, q.x, q.z, q.r, q.ang, { max: 2 });
    G.fx.burst(q.x, 0.3, q.z, { n: 3, colors: [0xffe9a0, 0xd9a24a, 0x8a5a22], r: q.r * 0.6, speed: [2, 7], up: [5, 11], size: [0.16, 0.36], shape: SH.shard, g: 20 }); G.fx.dust(q.x, 0.2, q.z, 2, q.r * 0.6);
    G.view.shake(0.07); if (q.last) { G.fx.ring(q.x, q.z, q.r * 1.8, { color: 0xffe9a0, life: 0.35 }); this.snd('cutstone', 0.1, { x: q.x, big: 1 }); }
  }
  /** 燕返：闪避结束时，沿途空间才被"切开" */
  shadow(d) {
    const G = this.G, s = G.stats, h = G.hero; if (!s.shadow) return;
    const L = this.L, a = d.a, ex = 0.8 + L * 0.3, len = Math.hypot(h.x - d.x0, h.z - d.z0) + ex * 2, hw = 0.8 + L * 0.075, dmg = this.base * at(LV.shadow.dmg, s.shadow);
    const x = d.x0 - Math.sin(a) * ex, z = d.z0 - Math.cos(a) * ex, mx = x + Math.sin(a) * len / 2, mz = z + Math.cos(a) * len / 2;
    this.mark(K.slash, mx, mz, a, hw * 0.75, len / 2, 0.36, this.c1, this.c2, { y: 0.95 });
    this.later(0.07, 'cut', { x, z, a, len, hw, dmg, hits: new Set() });
    if (s.shadow >= 3) { const b = a + Math.PI / 2, l2 = 4 + L * 0.95; this.mark(K.slash, mx, mz, b, hw * 0.75, l2 / 2, 0.36, this.c1, this.c2, { y: 1.0, delay: 0.09 }); this.later(0.16, 'cut', { x: mx - Math.sin(b) * l2 / 2, z: mz - Math.cos(b) * l2 / 2, a: b, len: l2, hw, dmg, hits: new Set() }); }
    G.audio.play('thrust', { len: L });
  }
  cut(q) {
    const G = this.G, test = this.seg(q.x, q.z, q.a, q.len, q.hw), mx = q.x + Math.sin(q.a) * q.len / 2, mz = q.z + Math.cos(q.a) * q.len / 2;
    const n = this.smite(test, { kind: 'shadow', dmg: q.dmg, hits: q.hits, ang: q.a, knock: 0.5 });
    this.chop(test, mx, mz, q.len / 2 + 1, q.a, { max: 5 }); G.shots.cut(test);
    for (let i = 0; i < 7; i++) { const f = q.len * rand(0.1, 0.9); G.fx.burst(q.x + Math.sin(q.a) * f, 1, q.z + Math.cos(q.a) * f, { n: 1, color: 0xffffff, ang: q.a + (i % 2 ? 1 : -1) * 1.5, spread: 0.3, speed: [4, 10], up: [0, 3], size: [0.16, 0.32], shape: SH.streak, g: 3, life: [0.15, 0.3] }); }
    if (n) { G.time.hitstop(0.035); G.view.shake(0.12); this.snd('hit', 0.05, { n: 1, x: mx }); }
  }

  // ———————————— 惊雷 / 爆裂 / 碎冰 ————————————
  sky(q) { // 天雷先劈在命中点，再向外跳
    this.G.beads.fire('bolt');
    const G = this.G, s = G.stats, lv = Math.max(1, s.chain); this.column({ x: q.x, z: q.z, w: 0.55 + lv * 0.12 });
    G.fx.burst(q.x, 0.6, q.z, { n: 5, colors: [0xffffff, 0xc78bff, 0x8a5aff], speed: [5, 12], up: [2, 7], size: [0.14, 0.3], shape: SH.streak });
    const hits = new Set(), dmg = this.base * at(LV.chain.dmg, lv) * (q.k ?? 1);
    this.smite(this.circle(q.x, q.z, 1.1), { kind: 'zap', dmg, hits, x: q.x, z: q.z, knock: 0.4, max: 2 });
    this.later(0.05, 'chain', { x: q.x, y: 0.9, z: q.z, left: q.k ? 2 : at(LV.chain.n, lv), dmg, hits });
  }
  chain(q) {
    const G = this.G, T = G.enemies.targets, R = 4.2 + this.L * 0.17; let best = null, bd = R * R;
    for (const t of T) { if (!t.alive || q.hits.has(t)) continue; const d = dist2(t.x, t.z, q.x, q.z) - t.r * t.r; if (d < bd) { bd = d; best = t; } }
    if (!best) return;
    q.hits.add(best); const y = Math.min(2, (best.h ?? 1) * 0.6), ang = angOf(best.x - q.x, best.z - q.z), x = best.x, z = best.z;
    this.bolts.add(q.x, q.y, q.z, x, y, z, 0.42 + Math.max(1, G.stats.chain) * 0.07, 0.24);
    if (q.left % 2 === 0) G.fx.burst(x, y, z, { n: 3, colors: [0xffffff, 0xc78bff], speed: [3, 9], up: [1, 5], size: [0.14, 0.26], shape: SH.streak });
    this.mark(K.glow, x, z, 0, 1.4, 1.4, 0.22, WHITE, VIOLET, { a: 0.8 });
    G.combat.strike(best, { kind: 'zap', raw: q.dmg, ang, dir: ang, sign: 1, knock: 0.35, noGrow: true });
    if (best.alive && best.def && !best.elite) best.stun = Math.max(best.stun, 0.35);
    if (--q.left > 0) this.later(0.045, 'chain', { x, y, z, left: q.left, dmg: q.dmg * 0.92, hits: q.hits });
  }
  /** 爆一下。soft：合体里的一串小的，少放粒子；mini：王级撒出来的小弹，不再撒 */
  boom(q) {
    this.G.beads.fire('boom');
    const G = this.G, s = G.stats, lv = Math.max(s.boom, q.lv ?? 0, 1), r = q.r ?? (1.4 + lv * 0.32 + this.L * 0.09) * (1 + s.blaze * 0.2), hot = s.blaze > 0;
    this.mark(K.blast, q.x, q.z, rand(TAU), r * 1.15, r * 1.15, 0.34, CREAM, hot ? FLAME : AMBER, { y: 0.8, grow: true });
    G.fx.burst(q.x, 0.8, q.z, { n: q.soft ? 4 : 8, colors: [0xffffff, 0xffe14a, 0xff8a1f], speed: [6, 13], up: [2, 8], size: [0.16, 0.38], shape: SH.streak }); if (!q.soft) G.fx.dust(q.x, 0.5, q.z, 3, r * 0.4, 0xfff3d8);
    G.view.shake(0.13); this.snd('explode', 0.06, { x: q.x });
    this.smite(this.circle(q.x, q.z, r), { kind: 'boom', dmg: q.dmg ?? this.base * at(LV.boom.dmg, lv), x: q.x, z: q.z, knock: 1.4 });
    this.chop(this.circle(q.x, q.z, r), q.x, q.z, r, undefined, { max: 2 });
    if (hot && this.take('scorch', 3, 3)) this.pool('fire', q.x, q.z, r * 0.85, at(LV.blaze.life, s.blaze));
    if (s.boom >= 4 && !q.mini && !q.soft && this.take('mini', 3, 2)) { const a0 = rand(TAU); for (let i = 0; i < 3; i++) this.lob(q.x, q.z, a0 + i / 3 * TAU + rand(-0.3, 0.3), 3 + this.L * 0.2 + rand(1.5), { lv, r: r * 0.8, dmg: this.base * at(LV.boom.dmg, lv) * 0.6, mini: true }); }
  }
  /** 小炸弹抛出去，落地就爆 */
  lob(x, z, a, d, o) {
    const x1 = x + Math.sin(a) * d, z1 = z + Math.cos(a) * d;
    this.act({ life: 0.42, draw: (q) => { const u = clamp(q.t / q.life, 0, 1), k = this.G.fx.sizeK() * 0.9; this.G.arch.get('bomblet').dyn.push(M.compose(P.set(x + (x1 - x) * u, 0.6 + Math.sin(u * Math.PI) * 3, z + (z1 - z) * u), Q.setFromEuler(E.set(q.t * 14, a, 0)), S.setScalar(k)), null, Math.sin(q.t * 60) > 0 ? 0.3 : 0); }, end: () => this.boom({ x: x1, z: z1, ...o }) });
  }
  shatter(q) {
    const G = this.G, s = G.stats, lv = Math.max(1, s.frost), r = (q.boss ? 2.4 : 1.4 + lv * 0.22) + this.L * 0.06;
    this.mark(K.frost, q.x, q.z, rand(TAU), r * 1.1, r * 1.1, 0.45, WHITE, SKY, { y: 0.5 });
    G.fx.burst(q.x, 0.9, q.z, { n: q.boss ? 16 : 10, colors: [0xffffff, 0xa8ecff, 0x5cc8ff], speed: [4, 11], up: [3, 9], size: [0.18, 0.46], shape: SH.shard, g: 18, r: 0.5 });
    this.snd('freeze', 0.08, { x: q.x, pitch: 1.4 }); G.view.shake(0.08);
    const T = G.enemies.targets, dmg = this.base * at(LV.frost.dmg, lv) * (q.boss ? 1.6 : 1) * (q.k ?? 1);
    for (let i = T.length - 1; i >= 0; i--) { const t = T[i]; if (!t?.alive || dist2(t.x, t.z, q.x, q.z) > (r + t.r) ** 2) continue; const ang = angOf(t.x - q.x, t.z - q.z); if (t !== q.src && !t.boss) this.chill(t, 1); G.combat.strike(t, { kind: 'shatter', raw: dmg, ang, dir: ang, sign: 1, knock: 0.6, noGrow: true }); }
    if (s.storm) for (let i = 0; i < at(LV.storm, s.storm); i++) if (this.take('storm', 3, 2 + s.storm)) this.later(0.08 + i * 0.09, 'sky', { x: q.x + (i ? rand(-r, r) : 0), z: q.z + (i ? rand(-r, r) : 0) });
    if (lv >= 3 && this.take('shard', 2, 2.5)) { // 巨以上：碎冰往外扎，扎到谁冷谁
      const n = lv >= 4 ? 8 : 6, a0 = rand(TAU); for (let i = 0; i < n; i++) { const w = G.shots.fire({ x: q.x, z: q.z, y: 0.8, ang: a0 + i / n * TAU, speed: 20, r: 0.4 + this.L * 0.012, arch: 'iceshard', scale: G.fx.sizeK() * 0.8, life: 0.3 + this.L * 0.012, friendly: true, pierce: true }); w.onHit = (t) => { if (t.def) this.chill(t, 1); G.combat.strike(t, { kind: 'shatter', raw: dmg * 0.4, ang: w.ang, dir: w.ang, sign: 1, knock: 0.4, noGrow: true }); }; }
    }
  }
  phoenix(q) { this.smite(this.circle(q.x, q.z, q.r), { kind: 'phoenix', dmg: this.base * 6, x: q.x, z: q.z, knock: 2.5 }); for (const t of this.G.enemies.targets) if (t.alive && dist2(t.x, t.z, q.x, q.z) < q.r * q.r) this.ignite(t, this.base * 0.5); this.G.shots.cut(this.circle(q.x, q.z, q.r)); }

  // ———————————— 奇招：冰壶 / 剑炮 / 电桩 / 淬火 / 熔岩 ————————————
  /** 冰壶：把冰雕（活的或刚砍死的）推出去滑，撞着谁冻谁 */
  slide(t, ang) {
    const G = this.G, s = G.stats; if (t.puck) return true; if (this.pucks.length >= 5 + s.curl) return false; t.puck = true;
    this.pucks.push({ e: t.alive ? t : null, src: t, arch: t.arch, sc: t.scale, r: Math.max(0.7, t.r) + this.L * 0.022, h: t.h, face: t.ang, x: t.x, z: t.z, a: ang, t: 0, life: 0.75 + s.curl * 0.15, left: at(LV.curl.n, s.curl), dmg: this.base * at(LV.curl.dmg, s.curl), hits: new Set([t]) });
    G.fx.ring(t.x, t.z, 1.8, { color: 0xcdf2ff, life: 0.25 }); this.snd('dash', 0.08, { x: t.x, pitch: 1.3 }); return true;
  }
  puckTick(q, dt) {
    const G = this.G, v = (19 + this.L * 0.45) * (1 - 0.45 * q.t / q.life) * dt; q.t += dt; q.x += Math.sin(q.a) * v; q.z += Math.cos(q.a) * v; let done = q.t >= q.life || G.world.outside(q.x, q.z, 0.6);
    if (q.e) { if (!q.e.alive) q.e = null; else { q.e.x = q.x; q.e.z = q.z; q.e.vx = q.e.vz = 0; q.e.frozenT = Math.max(q.e.frozenT, 0.3); q.e.stun = Math.max(q.e.stun, 0.3); } }
    const T = G.enemies.targets; for (let i = T.length - 1; i >= 0 && !done; i--) {
      const t = T[i]; if (!t?.alive || t.soul || q.hits.has(t) || dist2(t.x, t.z, q.x, q.z) > (q.r + t.r) ** 2) continue; q.hits.add(t); const a = angOf(t.x - q.x, t.z - q.z), was = t.frozenT > 0;
      if (t.def) this.freeze(t, at(LV.frost.dur, G.stats.frost) * (t.elite ? 0.5 : 1));
      G.combat.strike(t, { kind: 'puck', raw: q.dmg, ang: a, dir: q.a, sign: 1, knock: 0.7, noGrow: true }); G.fx.burst(t.x, 0.8, t.z, { n: 5, colors: [0xffffff, 0xa8ecff], ang: q.a, spread: 0.9, speed: [4, 10], up: [2, 6], size: [0.16, 0.36], shape: SH.shard, g: 16 }); this.snd('clang', 0.08, { x: t.x, pitch: 1.5, vol: 0.5 });
      if (was && t.alive && t.def && !this.slide(t, a)) { t.frozenT = 0; this.later(0.02, 'shatter', { x: t.x, z: t.z, src: t }); } // 冰雕撞冰雕，接着滑；滑不下了就碎
      if (--q.left <= 0 || t.boss) done = true;
    }
    if (Math.random() < dt * 40) G.fx.burst(q.x, 0.15, q.z, { n: 1, color: 0xffffff, r: q.r, speed: [0, 1], up: [0.5, 2], size: [0.2, 0.36], life: [0.25, 0.4], shape: SH.star, g: 2 });
    if (!done) return false;
    q.src.puck = false; if (q.e?.alive) { q.e.frozenT = 0; G.combat.strike(q.e, { kind: 'puck', raw: q.dmg * 1.5, ang: q.a, dir: q.a, sign: 1, noGrow: true }); }
    this.shatter({ x: q.x, z: q.z, src: q.e, k: 2.2 }); return true;
  }
  /** 身子一碰，冰雕也滑 */
  bump() { const h = this.G.hero; if (h.speedNow < 1.5) return; for (const e of this.G.enemies.list) if (e.frozenT > 0 && !e.puck && dist2(e.x, e.z, h.x, h.z) < (e.r + h.r * h.scale + 0.35) ** 2) this.slide(e, angOf(e.x - h.x, e.z - h.z)); }

  /** 剑炮：剑尖捅到头时开火。比串晚一拍，要串的那只已经摘走了 */
  gun(T) {
    const G = this.G, s = G.stats; if (!s.gun) return; const n = at(LV.gun.n, s.gun), r = 1.5 + s.gun * 0.25 + this.L * 0.085;
    for (let i = 0; i < n; i++) this.later(0.1 + i * 0.075, 'muzzle', { ang: T.ang, d: HAND + G.sword.shown * T.mul + r * (0.4 + i * 1.35), r: r * (1 + i * 0.12), i });
  }
  muzzle(q) {
    const h = this.G.hero, x = h.x + Math.sin(q.ang) * q.d, z = h.z + Math.cos(q.ang) * q.d;
    if (!q.i) { this.mark(K.slash, x, z, q.ang, q.r * 0.5, q.r * 1.5, 0.2, CREAM, AMBER, { y: 1.1 }); this.G.view.push(q.ang + Math.PI, 0.8); }
    this.boom({ x, z, r: q.r, dmg: this.base * at(LV.gun.dmg, this.G.stats.gun), mini: true });
  }

  /** 电桩：钉在剑尖那儿，桩与桩、最后一根与你之间都拉着电。桩多了把最老的拔掉 */
  plant(x, z) {
    const G = this.G, o = { x, z }, most = at(LV.pole.n, G.stats.pole); G.world.clampIn(o, 1.2);
    if (this.poles.some((p) => dist2(p.x, p.z, o.x, o.z) < 9)) { for (const p of this.poles) p.t = Math.min(p.t, 1); return; }
    if (this.poles.length >= most) this.poles.shift();
    this.poles.push({ ...o, t: 0, life: 10, a: rand(TAU) }); G.fx.dust(o.x, 0.2, o.z, 8, 0.8); G.fx.ring(o.x, o.z, 2.6, { color: 0xc78bff, life: 0.3 }); this.snd('cutstone', 0.1, { x: o.x });
  }
  poleTick(dt) {
    const G = this.G, L = this.poles, lv = G.stats.pole; for (let i = L.length - 1; i >= 0; i--) { L[i].t += dt; if (L[i].t > L[i].life || !lv) { G.fx.dust(L[i].x, 0.3, L[i].z, 6, 0.6); L.splice(i, 1); } }
    if (!L.length || (this.wireT -= dt) > 0) return; this.wireT = 0.07; const h = G.hero, now = G.time.now, far = 16 + this.L * 1.3, dmg = this.base * at(LV.pole.dmg, lv), V = [...L.filter((p) => p.t > 0.15), h]; if (V.length > 3) V.push(V[0]); // 三根以上围成一圈
    for (let i = 0; i + 1 < V.length; i++) {
      const a = V[i], b = V[i + 1], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz); if (d > far || d < 0.5) continue;
      this.bolts.add(a.x, a === h ? 1.1 : 2.2, a.z, b.x, b === h ? 1.1 : 2.2, b.z, 0.26 + lv * 0.05, 0.1);
      const test = this.seg(a.x, a.z, angOf(dx, dz), d, 0.55), T = G.enemies.targets;
      for (let j = T.length - 1; j >= 0; j--) { const t = T[j]; if (!t?.alive || t.soul || now - (t.wireT ?? -9) < 0.42 || test(t, t.r) < 0) continue; t.wireT = now; const g = angOf(t.x - h.x, t.z - h.z); G.combat.strike(t, { kind: 'zap', raw: dmg, ang: g, dir: g, sign: 1, knock: 0.5, noGrow: true }); if (t.alive && t.def && !t.elite) t.stun = Math.max(t.stun, 0.3); this.snd('zap', 0.14, { x: t.x, vol: 0.5 }); if (this.take('wire', 4, 12)) G.fx.burst(t.x, 1, t.z, { n: 3, colors: [0xffffff, 0xc78bff], speed: [3, 9], up: [2, 6], size: [0.14, 0.28], shape: SH.streak }); }
    }
  }

  /** 淬火：歇手时烧得快，挥着也慢慢热。烧透了，下一刀带着火出去 */
  forgeTick(dt) {
    const G = this.G, s = G.stats, sw = G.sword; if (!s.forge) { this.hot = 0; return; }
    const was = this.hot; this.hot = Math.min(1, was + dt / at(LV.forge.t, s.forge) * (sw.swing || sw.ultState ? 0.25 : 1));
    if (was < 1 && this.hot >= 1) { this.snd('forge', 0.4, { vol: 0.6 }); const v = G.beads.onBlade(sw.shown); G.fx.ring(v.x, v.z, 2.4 + this.L * 0.05, { color: 0xffb02e, life: 0.3 }); G.fx.burst(v.x, v.y, v.z, { n: 10, colors: [0xffffff, 0xffe14a, 0xff5a2a], speed: [3, 9], up: [3, 8], size: [0.18, 0.36], shape: SH.star }); }
    const u = sw.mesh.mat.uniforms; u.uHeat.value = Math.max(u.uHeat.value, this.hot * 0.85); if (this.hot >= 1) u.uFlash.value = Math.max(u.uFlash.value, 0.16 + 0.12 * Math.sin(G.time.now * 16));
  }
  /** 淬火那一刀：火从剑尖往外燎一截 */
  flare(q) {
    const G = this.G, h = G.hero, s = G.stats, R = G.sword.reach, full = q.half > 3; G.view.shake(0.16); this.snd('burn', 0.1, { x: h.x });
    this.front({ x: h.x, z: h.z, ang: q.ang, half: q.half, r0: R * 0.75, r1: R * 1.25 + 1.2, life: 0.36, n: Math.min(22, Math.round((full ? 14 : 8) + this.L * 0.3)), s: 1.1 + s.forge * 0.25 + this.L * 0.04, dmg: this.base * at(LV.forge.mul, s.forge) * 0.35, kind: 'flare', burn: this.base * at(LV.burn.dps, s.burn) });
  }

  /** 熔岩：剑尖划出的一圈岩浆，像条护城河 */
  lava(x, z, R) {
    const G = this.G, lv = G.stats.lava, w = 0.7 + lv * 0.14 + this.L * 0.045, life = at(LV.lava.life, lv), dmg = this.base * at(LV.lava.dps, lv) * 0.4, ph = rand(9), one = this.rings; let next = 0;
    if (one.length > 1) one.shift().t = 99; const o = this.act({ life, keep: true,
      tick: (q) => { if (q.t < next) return; next = q.t + 0.4; const T = G.enemies.targets, test = this.ring(x, z, R, w * 0.85); for (let i = T.length - 1; i >= 0; i--) { const t = T[i]; if (!t?.alive || t.soul || t.yOff > 1 || test(t, t.r * 0.5) < 0) continue; this.ignite(t); G.combat.strike(t, { kind: 'dot', raw: dmg, ang: 0, dir: 0, knock: 0, noGrow: true }); } if (Math.random() < 0.7) { const a = rand(TAU); G.fx.burst(x + Math.sin(a) * R, 0.2, z + Math.cos(a) * R, { n: 2, colors: [0xffe14a, 0xff7a1f], speed: [0, 1], up: [3, 6], size: [0.2, 0.4], shape: SH.dot, g: 9, life: [0.4, 0.7] }); } },
      draw: (q) => { const k = Math.min(1, q.t * 6) * Math.min(1, (q.life - q.t) * 2.5), ww = w * k; if (ww > 0.02) this.glyph.add(K.lava, x, 0.075, z, 0, R + ww, R + ww, q.t + ph, LAVA, RUST, 1, (R - ww) / (R + ww)); },
      end: () => { const i = one.indexOf(o); if (i >= 0) one.splice(i, 1); },
    }); one.push(o); this.snd('burn', 0.2, { x });
  }

  // ———————————— 王级常驻、地上的东西 ————————————
  /** 地上一滩：ice 踩着就冷，fire 踩着就着 */
  pool(kind, x, z, r, life) { if (this.pools.length > 22) this.pools.shift(); this.pools.push({ kind, x, z, r, t: 0, life, a: rand(TAU) }); }
  poolTick(dt) {
    const G = this.G, L = this.pools, h = G.hero, s = G.stats;
    if (s.frost >= 4 && G.game.state === 'play' && (!this.trod || dist2(h.x, h.z, this.trod.x, this.trod.z) > (1.1 + this.L * 0.05) ** 2)) { this.trod = { x: h.x, z: h.z }; this.pool('ice', h.x, h.z, 1.7 + this.L * 0.09, 3); }
    for (let i = L.length - 1; i >= 0; i--) if ((L[i].t += dt) >= L[i].life) L.splice(i, 1);
    if (!L.length || (this.poolT -= dt) > 0) return; this.poolT = 0.25;
    for (const e of G.enemies.list) { if (e.soul || e.yOff > 1.4 || !e.alive) continue; for (const p of L) if (dist2(e.x, e.z, p.x, p.z) < (p.r * 0.85 + e.r * 0.5) ** 2) { if (p.kind === 'ice') this.chill(e, 0.7); else this.ignite(e); break; } }
  }
  /** 业火·王：火柱烧一会儿，挨着的都点上 */
  pillar(x, z) {
    const r = 1.5 + this.L * 0.05, s = 1.5 + this.L * 0.035; let next = 0.1; this.snd('burn', 0.15, { x });
    this.act({ life: 1.5, tick: (q) => { if (q.t < next) return; next = q.t + 0.3; for (const t of this.G.enemies.targets) if (t.alive && dist2(t.x, t.z, x, z) < (r + t.r) ** 2) this.ignite(t); }, draw: (q) => { const u = q.t / q.life, k = u < 0.12 ? ease.outBack(u / 0.12) : u > 0.7 ? (1 - u) / 0.3 : 1; this.flame(this.G.arch.get('flame').dyn, x, 0, z, s * k * (0.4 + 0.6 * this.hush(x, z)), q.t * 13 + x, 0, 0, 1.5); } });
  }
  /** 岩·王、雷·王：不出手也自己打 */
  selfTick(dt) {
    const G = this.G, s = G.stats, h = G.hero, rock = s.quake >= 4, bolt = s.chain >= 4; if (!(rock || bolt) || (this.selfT -= dt) > 0) return; this.selfT = 0.42;
    const R = (G.sword.reach + 4) ** 2, L = G.enemies.targets.filter((t) => t.alive && !t.soul && dist2(t.x, t.z, h.x, h.z) < R); if (!L.length) return;
    const one = () => L.splice(Math.floor(Math.random() * L.length), 1)[0], alt = (this.beat = !this.beat);
    if (rock) for (let i = 0; i < 2 && L.length; i++) { const t = one(); this.spike({ x: t.x, z: t.z, r: 1.4 + this.L * 0.05, dmg: this.base * 1.6, ang: rand(TAU) }); }
    if (bolt && alt) for (let i = 0; i < 3 && L.length; i++) { const t = one(), v = G.beads.onBlade(G.sword.shown * rand(0.3, 1)); this.bolts.add(v.x, v.y, v.z, t.x, 0.9, t.z, 0.6, 0.24); this.later(0.02, 'chain', { x: t.x - 0.1, y: 0.9, z: t.z, left: 2, dmg: this.base, hits: new Set() }); this.snd('zap', 0.08, { x: t.x }); }
  }
  /** 饮血·巨：养几只蝙蝠，自己出去叼一口再飞回来 */
  batTick(dt, play) {
    const G = this.G, s = G.stats, h = G.hero, L = this.bats, n = play && h.alive && s.leech >= 3 ? at(LV.leech.bats, s.leech) : 0;
    while (L.length < n) L.push({ x: h.x, z: h.z, y: 2, a: 0, t: rand(9), st: rand(0.4), go: null, back: false, i: L.length }); if (L.length > n) L.length = n;
    const R = (G.sword.reach + 6) ** 2;
    for (const b of L) {
      b.t += dt; b.st += dt; if (b.go && !b.go.alive) { b.go = null; b.back = true; }
      let tx, tz, ty = 1.7, v = 12;
      if (b.go) { tx = b.go.x; tz = b.go.z; ty = Math.min(1.8, b.go.h ?? 1); v = 24 + this.L * 0.6; if (dist2(b.x, b.z, tx, tz) < (b.go.r + 0.7) ** 2) { G.combat.strike(b.go, { kind: 'bite', raw: this.base * LV.leech.bite, ang: b.a, dir: b.a, sign: 1, knock: 0.3, noGrow: true }); this.snd('bite', 0.1, { x: b.x, vol: 0.6 }); G.fx.burst(b.x, 1, b.z, { n: 4, color: 0xff6fae, speed: [2, 6], up: [2, 6], size: [0.16, 0.3] }); b.go = null; b.back = true; b.full = true; } }
      else if (b.back) { tx = h.x; tz = h.z; v = 22 + this.L * 0.6; if (dist2(b.x, b.z, tx, tz) < 3.2) { b.back = false; b.st = 0; if (b.full) { b.full = false; if (s.leech) this.drink(1); } } }
      else {
        const a = b.t * 1.7 + b.i / n * TAU, r = 2.2 + this.L * 0.06; tx = h.x + Math.sin(a) * r; tz = h.z + Math.cos(a) * r; ty = 2.3 + Math.sin(b.t * 4) * 0.25; v = 14;
        if (b.st > 0.3) { let bd = 1e9; for (const t of G.enemies.targets) { if (!t.alive || t.soul || L.some((q) => q.go === t && !t.boss)) continue; const d = dist2(t.x, t.z, h.x, h.z); if (d < R && d * rand(0.6, 1) < bd) { bd = d; b.go = t; } } b.st = 0.1; }
      }
      const dx = tx - b.x, dz = tz - b.z, d = Math.hypot(dx, dz), k = Math.min(d, v * dt) / (d || 1); b.x += dx * k; b.z += dz * k; b.y = damp(b.y, ty, 8, dt); if (d > 0.3) b.a += angDiff(b.a, angOf(dx, dz)) * Math.min(1, dt * 14);
    }
  }
  /** 不灭：剩一颗心时浑身冒火，谁贴上来谁着 */
  lowTick(dt) {
    const G = this.G, s = G.stats, h = G.hero, on = s.revive && h.alive && h.hp === 1; this.lowK = damp(this.lowK, on ? 1 : 0, 6, dt); if (!on || (this.lowT -= dt) > 0) return; this.lowT = 0.3;
    const T = G.enemies.targets, test = this.circle(h.x, h.z, this.lowR), dps = this.base * at(LV.revive.dps, s.revive); for (let i = T.length - 1; i >= 0; i--) { const t = T[i]; if (!t?.alive || t.soul || test(t, t.r) < 0) continue; this.ignite(t); G.combat.strike(t, { kind: 'dot', raw: dps * 0.3, ang: 0, dir: 0, knock: 0, noGrow: true }); }
  }
  get lowR() { return 2.3 + this.G.stats.revive * 0.35 + this.L * 0.14; }

  // ———————————— 每帧 ————————————
  update(dt) {
    const G = this.G, s = G.stats, sw = G.sword, play = G.game.state === 'play';
    for (const w of this.waves) if (w.on) this.waveTick(w, dt);
    for (let i = this.marks.length - 1; i >= 0; i--) if ((this.marks[i].t += dt) >= this.marks[i].life) this.marks.splice(i, 1);
    for (let i = this.spikes.length - 1; i >= 0; i--) if ((this.spikes[i].t += dt) >= this.spikes[i].life) this.spikes.splice(i, 1);
    this.bolts.update(dt);
    for (let i = 0; i < this.queue.length; i++) { const q = this.queue[i]; if ((q.t -= dt) > 0) continue; this.queue.splice(i--, 1); if (play) this[q.k](q.o); }
    for (const o of [...this.acts]) { o.t += dt; if (play) o.tick?.(o, dt); if (o.t >= o.life) { const i = this.acts.indexOf(o); if (i >= 0) this.acts.splice(i, 1); if (play) o.end?.(o); } }
    if (play) {
      if (sw.swing) this.swingTick(sw.swing);
      if (sw.ultState) this.ultTick(sw.ultState, dt);
      for (let i = this.pucks.length - 1; i >= 0; i--) if (this.pucks[i] && this.puckTick(this.pucks[i], dt)) this.pucks.splice(i, 1); // 撞死 Boss 会当场清场，后面的可能已经没了
      if (s.curl) this.bump();
      this.bossBurn(dt); this.guardTick(dt); this.selfTick(dt); this.poleTick(dt); this.lowTick(dt); this.forgeTick(dt); this.dress(dt);
    }
    this.poolTick(dt); this.batTick(dt, play);
    for (const e of G.enemies.list) if (e.frozenT > 0) e.iceT = (e.iceT ?? 0) + dt;
    this.orbitTick(dt, play); this.backTick(dt); this.wingT += dt; this.hopWas = s.hop ?? 0;
  }

  /** 剑弧颜色跟着最高那颗走；剑身往下掉一点它的东西，挥起来掉得多 */
  dress(dt) {
    const G = this.G, sw = G.sword, b = G.beads.best(); this.top = b?.lv >= 2 ? b : null; if (!this.top) return;
    const [c2, c1] = TINT[b.k]; for (const tr of [sw.trail, sw.trail2]) { tr.mat.uniforms.uC.value.copy(c1); tr.mat.uniforms.uC2.value.copy(c2); }
    const busy = sw.swing || sw.ultState || sw.thrust; let n = dt * (busy ? 34 : 7) * (0.4 + b.lv * 0.3) + Math.random(); const o = DRIP[b.k];
    while (--n > 0) { const v = G.beads.onBlade(sw.shown * (o.tip ? rand(0.92, 1) : rand(0.25, 1))), k = 0.8 + Math.min(1, sw.shown * 0.02); G.fx.burst(v.x, v.y, v.z, { ...o, n: 1, size: [o.size[0] * k, o.size[1] * k] }); }
    if (b.k === 'bolt' && (this.dripT -= dt) <= 0) { this.dripT = 0.26 - b.lv * 0.045; const z0 = rand(0.15, 0.75) * sw.shown, v = G.beads.onBlade(z0), x = v.x, y = v.y, z = v.z, e = G.beads.onBlade(z0 + sw.shown * rand(0.16, 0.3)); this.bolts.add(x, y + 0.3, z, e.x, e.y + 0.3, e.z, 0.16 + b.lv * 0.05, 0.14); }
  }

  /** 奥义期间：剑气四射，背剑同扫 */
  ultTick(u, dt) {
    const G = this.G, s = G.stats, h = G.hero, sw = G.sword;
    if (s.wave && (u.wt += dt) > 0.19 && u.t > 0.2) { u.wt = 0; this.wave(sw.ang, -1, 0.6); }
    if (s.back > 0 && u.t > 0.18) {
      if (u.bt !== u.turn) { u.bt = u.turn; (u.hits2 ??= new Set()).clear(); }
      const a0 = (u.bl ?? sw.ang) + Math.PI, a1 = sw.ang + Math.PI, L = sw.shown * s.back; u.bl = sw.ang;
      G.combat.arc(h.x, h.z, a0, a1, HAND + L, u.hits2, { kind: 'back', dmg: 1.5, width: s.width * 1.5 });
      sw.addTrail(sw.trail2, a0 - Math.PI, a1 - Math.PI, Math.PI, L);
    }
  }
  bossBurn(dt) { for (const t of this.G.enemies.targets) if (t.boss && t.burnT > 0 && t.alive) { t.burnT -= dt; if ((t.burnTick = (t.burnTick ?? 0) - dt) <= 0) { t.burnTick = 0.4; this.G.fx.burst(t.x, 1.5, t.z, { n: 5, colors: [0xffd23f, 0xff6a2a], r: t.r, speed: [0, 1.5], up: [3, 6], size: [0.2, 0.42], shape: SH.streak, g: -4, fade: true }); this.G.combat.strike(t, { kind: 'dot', raw: t.burn * 0.4, ang: 0, dir: 0, knock: 0, noGrow: true }); if (!t.alive || this.G.game.state !== 'play') break; } } }
  guardTick(dt) {
    const G = this.G, s = G.stats, h = G.hero;
    this.guardK = damp(this.guardK, this.guardUp && h.alive ? 1 : 0, this.guardUp ? 9 : 30, dt);
    if (!s.guard) { this.guardUp = false; return; }
    if (!this.guardUp && (this.guardT -= dt) <= 0) { this.guardUp = true; this.snd('shield', 0.5); G.fx.ring(h.x, h.z, 2.4, { color: 0x8feaff, life: 0.4 }); }
  }

  // —— 飞剑 ——
  get orbN() { return this.G.stats.orbit ? at(LV.orbit.n, this.G.stats.orbit) : 0; }
  orbitTick(dt, play) {
    const G = this.G, s = G.stats, h = G.hero, n = play && h.alive ? this.orbN : 0;
    this.orbK = damp(this.orbK, n ? 1 : 0, 6, dt); if (!n) return;
    const L = this.L, R = this.orbR = (1.5 + L * 0.3) * this.orbK, len = this.orbL = 1.15 + L * 0.2; this.orbW = 0.17 + L * 0.0095;
    this.orbA = (this.orbA + dt * (3.7 - Math.min(1.5, L * 0.045))) % TAU;
    const dmg = this.base * at(LV.orbit.dmg, s.orbit), now = G.time.now, prop = (this.propT -= dt) <= 0; if (prop) this.propT = 0.1;
    for (let i = 0; i < n; i++) {
      const a = this.orbA + i / n * TAU, ba = a + 0.62, x = h.x + Math.sin(a) * R, z = h.z + Math.cos(a) * R, test = this.seg(x, z, ba, len, this.orbW + 0.18);
      const T = G.enemies.targets;
      for (let j = T.length - 1; j >= 0; j--) {
        const t = T[j]; if (!t?.alive || now - (t.orbT ?? -9) < 0.42 || test(t, t.r) < 0) continue;
        t.orbT = now; const ang = angOf(t.x - h.x, t.z - h.z);
        G.combat.strike(t, { kind: 'orbit', raw: dmg, ang, dir: ang + Math.PI / 2, sign: 1, knock: 0.55, noGrow: true });
        G.fx.spark(t.x, 1, t.z, ang + Math.PI / 2, 0xbff4ff, 2); this.snd('hit', 0.06, { n: 3, x: t.x });
      }
      if (prop) this.chop(this.seg(x, z, ba, len, this.orbW + 0.18), x, z, len + 1, a + Math.PI / 2, { big: false, max: 1 });
      if (s.orbit >= 3 && G.shots.list.length) G.shots.cut(this.seg(x, z, ba, len, this.orbW + 0.35));
    }
  }

  // —— 双刃背剑 ——
  backTick(dt) {
    const G = this.G, s = G.stats, sw = G.sword, h = G.hero, b = this.back, m = sw.mesh, on = s.back > 0 && m.group.visible && !sw.forced;
    b.group.visible = on; if (!on) { this.backL = 0; return; }
    if (b.skin !== m.skin) { b.setSkin(m.skin); b.setTier(m.tier); }
    if (b.tier !== m.tier) b.setTier(m.tier);
    // 挥砍与奥义时全长弹出，平时缩成一截短刃
    const act = sw.swing || sw.ultState, full = sw.shown * s.back;
    this.backL = damp(this.backL, act ? full : Math.min(full, 0.8 + full * 0.35), act ? 40 : 9, dt);
    const a = sw.ang + Math.PI, g = b.group, k = h.scale, w = s.width * (sw.ultState ? 1.5 : 1) * 0.94;
    g.position.set(h.x + Math.sin(a) * HAND * k, h.y + 0.95 * k, h.z + Math.cos(a) * HAND * k); g.rotation.set(sw.busy ? sw.pitch : 0.02, a, 0);
    b.shape(this.backL, w, sw.bend * s.back);
    const u = b.mat.uniforms, v = m.mat.uniforms; for (const n of ['uPulse', 'uFlash', 'uHeat', 'uTime', 'uTip']) u[n].value = v[n].value;
  }

  // ———————————— 渲染 ————————————
  render() {
    const G = this.G, L = G.enemies.list, A = G.arch, sw = G.sword, h = G.hero, g = this.glyph, s = G.stats, c1 = this.c1, c2 = this.c2, now = G.time.now, play = G.game.state === 'play';
    g.begin(); const D = G.fx.decals.live; this.warns.length = 0; for (let i = 0; i < D.length; i++) if (D[i].kind !== 'ring' && D[i].kind !== 'spot') this.warns.push(D[i]);
    for (const p of this.pools) { const k = ease.outBack(Math.min(1, p.t * 5)), al = Math.min(1, (p.life - p.t) * 2), ice = p.kind === 'ice'; g.add(K.pool, p.x, ice ? 0.055 : 0.065, p.z, p.a, p.r * k, p.r * k, ice ? p.t : -1, ice ? FROST : LAVA, ice ? SKY : SOOT, al * (ice ? 0.8 : 0.9), p.a); }
    for (const m of this.marks) { if (m.t < 0) continue; const t = m.t / m.life, k = m.grow ? 0.45 + 0.55 * ease.outExpo(Math.min(1, t * 1.6)) : 1; g.add(m.kind, m.x, m.y, m.z, m.rot, m.sx * k, m.sz * k, t, m.c1, m.c2, m.kind === K.glow || m.kind === K.swirl ? m.a * (1 - t) : m.a, m.q); }
    const sd = Math.floor(now * 14) % 61, cm = (this.cm ??= new THREE.Color()).copy(c1).lerp(c2, 0.3);
    for (const w of this.waves) {
      if (!w.on) continue; const t = w.home ? 0.3 : w.t / w.life, d = w.hw * 0.42, al = (t > 0.7 && !w.trips ? (1 - t) / 0.3 : 1) * clamp(1.08 - w.hw * 0.016, 0.78, 1), a = w.home ? ROSE : s.chillwave ? WHITE : cm, b = w.home ? PINK : s.chillwave ? FROST : c2; // 越宽越透，别盖住敌方预警
      g.add(K.moon, w.x - w.s * (d + w.hw * 0.42), 0.8, w.z - w.c * (d + w.hw * 0.42), w.a, w.hw * 0.84, d * 0.84, sd, b, b, al * 0.32, 0.66); // 残影
      g.add(K.moon, w.x - w.s * d, 0.95, w.z - w.c * d, w.a, w.hw * 1.02, d, sd, a, b, al, 0.76);
    }
    if (sw.swing?.kind === 'spin' && s.spin > 1) g.add(K.swirl, h.x, 0.14, h.z, 0, sw.reach * 1.08, sw.reach * 1.08, now * -sw.swing.sign * 2.2, c1, c2, 0.85);
    // 飞剑
    const n = this.orbN;
    if (n && this.orbK > 0.05 && h.alive) {
      const R = this.orbR, len = this.orbL * this.orbK, W = this.orbW * 2, bl = A.get('orbblade').dyn, hi = A.get('orbhilt').dyn, rx = R + len * 0.62;
      for (let i = 0; i < n; i++) {
        const a = this.orbA + i / n * TAU, ba = a + 0.62, x = h.x + Math.sin(a) * R, z = h.z + Math.cos(a) * R, y = 1.05 * h.scale + Math.sin(now * 3 + i * 2) * 0.12;
        Q.setFromEuler(E.set(-0.05, ba, 0)); bl.push(M.compose(P.set(x, y, z), Q, S.set(W, W, len)), null, 0); hi.push(M.compose(P, Q, S.setScalar(W * 1.3)), null, 0);
        g.add(K.tail, h.x, y - 0.12, h.z, a + 0.3, rx * 1.06, rx * 1.06, R / rx * 0.98, WHITE, c2, 0.75 * this.orbK, Math.min(1.5, TAU / n * 0.7));
      }
    }
    // 护盾
    const bub = this.bubble; bub.visible = this.guardK > 0.03 && h.alive && !h.frozen;
    if (bub.visible) { const r = 1.18 * h.scale * this.guardK; bub.position.set(h.x, h.y + 0.95 * h.scale, h.z); bub.scale.setScalar(r); bub.material.uniforms.uT.value = now; bub.material.uniforms.uA.value = this.guardK; g.add(K.rune, h.x, 0.09, h.z, 0, r * 1.5, r * 1.5, now * 0.35, CYAN, SKY, 0.8 * this.guardK); }
    for (const o of this.acts) if (o.t >= 0) o.draw?.(o);
    g.end(); this.domes.end();
    // 石刺：猛地顶出，再缩回地里
    if (this.spikes.length) { const b = A.get('qspike').dyn; for (const p of this.spikes) { const t = p.t / p.life, k = t < 0.18 ? ease.outBack(t / 0.18) : t > 0.65 ? 1 - ((t - 0.65) / 0.35) ** 2 : 1; b.push(M.compose(P.set(p.x, 0, p.z), Q.setFromEuler(E.set(0, p.a, 0)), S.set(p.s, Math.max(0.01, p.s * k * 1.15 * this.hush(p.x, p.z)), p.s)), null, t < 0.12 ? 0.8 : 0); } }
    for (const p of this.poles) { const k = Math.min(1, p.t * 7), out = clamp((p.life - p.t) * 4, 0, 1), sz = 1 + this.L * 0.026; A.get('zappole').dyn.push(M.compose(P.set(p.x, (1 - out) * -2, p.z), Q.setFromEuler(E.set(0, p.a, 0)), S.set(sz, sz * ease.outBack(k), sz)), null, k < 1 ? 0.6 : 0.12 + 0.12 * Math.sin(now * 20 + p.a)); }
    // 冰雕：外裹冰砖、脚下冰棱，快解冻时抖动
    for (const e of L) if (e.frozenT > 0) this.cage(e.x, e.z, e.ang, e.r, e.h, Math.min(1, e.iceT / 0.14), !e.puck && e.frozenT < 0.35 ? Math.sin(e.frozenT * 90) * 0.06 : 0);
    for (const q of this.pucks) if (!q.e) { q.arch.dyn.push(M.compose(P.set(q.x, 0, q.z), Q.setFromEuler(E.set(0, q.face + q.t * 5, 0)), S.setScalar(q.sc)), null, 0, FROST); this.cage(q.x, q.z, q.face + q.t * 5, q.r, q.h, 1, 0); }
    this.ice.end();
    // 火苗：着火的敌人头顶一朵；业火在身时沿剑身排开，挥砍时拉长
    const f = A.get('flame').dyn;
    for (const e of L) if (e.burnT > 0 && !(e.frozenT > 0)) this.flame(f, e.x, e.y + e.yOff + e.h * 0.98 * e.squash, e.z, Math.max(0.6, e.r * 1.25) * Math.min(1, e.burnT * 3), e.t * 9 + e.x, 0, 0);
    for (const p of this.pools) if (p.kind === 'fire') for (let i = 0; i < 3; i++) { const a = p.a + i * 2.1, d = p.r * (0.3 + i * 0.16), x = p.x + Math.sin(a) * d, z = p.z + Math.cos(a) * d; this.flame(f, x, 0, z, Math.min(1.1, p.r * 0.42) * Math.min(1, p.t * 6, (p.life - p.t) * 3) * (0.4 + 0.6 * this.hush(x, z)), now * 10 + a * 5, a, 0); }
    if (this.lowK > 0.03 && h.alive) { const r = this.lowR * 0.92, m = 9; for (let i = 0; i < m; i++) { const a = now * 1.6 + i / m * TAU; this.flame(f, h.x + Math.sin(a) * r, 0, h.z + Math.cos(a) * r, (0.75 + this.L * 0.02) * this.lowK, now * 12 + i * 2, a + Math.PI / 2, -0.3); } }
    if (play && sw.mesh.group.visible && !sw.forced) this.trim(A, f, sw, s, now);
    for (const b of this.bats) { const up = Math.sin(b.t * 26) > 0, k = 0.62 + this.L * 0.012; A.get(up ? 'bat' : 'batdown').dyn.push(M.compose(P.set(b.x, b.y - 0.6, b.z), Q.setFromEuler(E.set(b.go ? 0.35 : 0, b.a, 0)), S.setScalar(k)), null, 0.1, MYBAT); }
    if (this.wingT < 1.7) this.wings(A.get('feather').dyn); else if (s.revive && !G.run.revived && h.alive && play) this.folded(A.get('feather').dyn, now);
    this.bolts.render(G.view.camera, G.fx.sizeK());
  }
  /** 冰砖加脚下冰棱 */
  cage(x, z, ang, er, eh, k0, j) { const k = ease.outBack(k0), r = Math.max(0.6, er * 1.2); Q.setFromEuler(E.set(0, ang + 0.5, j)); this.ice.push(M.compose(P.set(x + j, 0, z), Q, S.set(r * k, (eh * 1.12 + 0.25) * k, r * k))); this.G.arch.get('icecage').dyn.push(M.compose(P, Q, S.set(r, r * k, r)), null, 0); }
  /** 剑身挂饰：火苗随业火走；冰碴、石棱要巨以上才长出来；剑炮的炮口、磁剑的磁铁套在剑尖 */
  trim(A, f, sw, s, now) {
    const B = this.G.beads, hw = sw.mesh.halfWidth(sw.shown, s.width), qg = sw.mesh.group.quaternion;
    if (s.burn) { const n = Math.min(11, 2 + s.burn + Math.floor(sw.shown * 0.3)), lean = clamp(-sw.angVel * 0.05, -1.1, 1.1), k = (0.4 + hw * 1.1) * (0.75 + s.burn * 0.16); for (let i = 0; i < n; i++) { const v = B.onBlade(sw.shown * (0.22 + 0.76 * (i + 0.5) / n)); if (v.y > 0.1) this.flame(f, v.x, v.y + hw * 0.1, v.z, k, now * 11 + i * 2.3, sw.ang + Math.PI / 2, lean); } }
    const rough = s.frost >= 3 ? ['bladeice', s.frost] : s.quake >= 3 ? ['bladerock', s.quake] : null;
    if (rough) { const b = A.get(rough[0]).dyn, n = Math.min(14, 4 + Math.floor(sw.shown * 0.45)), k = hw * (1 + rough[1] * 0.4) + 0.3; for (let i = 0; i < n; i++) { const v = B.onBlade(sw.shown * (0.14 + 0.78 * (i + 0.5) / n)), side = i % 2; Q.copy(qg); if (side) Q.multiply(Q2.setFromAxisAngle(S.set(0, 0, 1), Math.PI)); P.set(hw * 0.85, 0, 0).applyQuaternion(Q).add(v); b.push(M.compose(P, Q, S.setScalar(k * (0.8 + 0.35 * ((i * 7) % 3) / 2))), null, 0); } }
    if (s.gun) { const v = B.onBlade(sw.shown * (sw.thrust?.ext ?? 1)), k = hw * 1.6 + 0.3; A.get('tipgun').dyn.push(M.compose(P.copy(v), qg, S.setScalar(k)), null, 0); }
    if (s.magnetic) { const v = B.onBlade(sw.shown * (sw.thrust?.ext ?? 1) * (s.gun ? 0.9 : 0.97)), k = hw * 1.5 + 0.3; A.get('tipmag').dyn.push(M.compose(P.copy(v), qg, S.setScalar(k)), null, sw.swing ? 0.35 : 0); }
  }
  /** 一朵跳动的火苗；lean 使其向 dir 方向倒伏（被挥动拖拽），tall 拉成火柱 */
  flame(b, x, y, z, k, ph, dir, lean, tall = 1) { const f = Math.sin(ph) * 0.16 + Math.sin(ph * 1.7) * 0.1; Q.setFromEuler(E.set(lean, dir, f * 0.8 / tall)); b.push(M.compose(P.set(x, y, z), Q, S.set(k * (1 - f), k * (1.45 + f * 1.8 + Math.abs(lean) * 0.5) * tall, k * (1 - f))), null, 0); }
  /** 不灭：背后张开一对凤翼，扇两下后化作羽毛散去 */
  wings(b) {
    const h = this.G.hero, t = this.wingT, open = ease.outBack(clamp(t / 0.3, 0, 1)) * (t > 1.35 ? 1 - (t - 1.35) / 0.35 : 1), flap = Math.sin(t * 9) * 0.22 * clamp(1.4 - t, 0, 1), k = h.scale * 2.1;
    for (let side = -1; side <= 1; side += 2) for (let i = 0; i < 8; i++) {
      const f = i / 7, a = h.face + side * (0.72 + f * 1.75 * open + flap), len = k * (1.35 - Math.abs(f - 0.3) * 0.85) * Math.max(0.05, open), sp = h.face + side * 1.9;
      Q.setFromEuler(E.set(-0.5 + f * 0.5 - flap, a, 0)); b.push(M.compose(P.set(h.x + Math.sin(sp) * 0.3 * k, h.y + (1.25 + (1 - f) * 0.35) * h.scale, h.z + Math.cos(sp) * 0.3 * k), Q, S.set(k * 1.1, k, len)), null, 0.2 + 0.2 * Math.sin(t * 20 + i));
    }
  }
  /** 还没用掉的不灭：一对小翅膀收在背上 */
  folded(b, now) { const h = this.G.hero, k = h.scale, w = Math.sin(now * 3.5) * 0.1; for (let side = -1; side <= 1; side += 2) for (let i = 0; i < 3; i++) { const a = h.face + Math.PI - side * (0.35 + i * 0.42 + w); Q.setFromEuler(E.set(-0.35, a, 0)); b.push(M.compose(P.set(h.x - Math.sin(h.face) * 0.24 * k, h.y + 0.95 * k, h.z - Math.cos(h.face) * 0.24 * k), Q, S.set(k * 0.85, k, k * (0.95 - i * 0.16))), null, 0.1); } }
}
