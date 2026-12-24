// 九种招：轮到谁的座位，那一刀就由蹲在上面的怪出手。蹲着几只就来几下，小的来小的一下，大的来大的一下，绝不靠概率。
// 三条规矩（docs/V3.md 第 4 节）：
//  1. 九种的形状一眼不同；大小跟着这一站的个头、剑长、和出手那只的级别（小大巨王）走。
//  2. 只有剑身直接砍中的才算"刀"，招式打出来的一律带 raw 和专属 kind，不会再引出别的招。
//  3. 一刀打完半秒内特效散干净，下一刀换颜色时画面上不许还留着上一种。
import * as THREE from 'three';
import { K, Glyphs, Bolts, IceBlocks, bubbleMesh } from '../render/glyphs.js';
import { SH } from '../render/fx.js';
import { KINDS } from '../content/kinds.js';
import { shape } from './stack.js';
import { HAND } from './sword.js';
import { merge, box, cone, cyl, ext, ico, lathe, sph } from '../render/geo.js';
import { TAU, angDiff, angOf, clamp, damp, dist2, ease, rand } from '../core/util.js';

export const POW = [1.1, 4.2, 15, 60];      // 小、大、巨、王各打多疼（乘一刀的面板伤害）
const WIDE = [1, 1.55, 2.3, 3.8];           // 各铺多大
const col = (h) => new THREE.Color(h), WHITE = col(0xffffff), CYAN = col(0x6fe9ff), SKY = col(0x4aa8ff), CREAM = col(0xfff3b8), GOLD = col(0xffc93a);
const LT = {}, MD = {}, DK = {}; for (const k in KINDS) { LT[k] = col(KINDS[k].light); MD[k] = col(KINDS[k].color); DK[k] = col(KINDS[k].dark); }
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), P = new THREE.Vector3(), S = new THREE.Vector3();
const MYBAT = new THREE.Color(1.5, 0.85, 1.2);

function defineArch(arch) {
  const HX = Math.PI / 2;
  const spike = (r, h, x, z, rx, rz) => [{ g: cone(r, h, 5), c: 0x9a6a34, ct: 0xf6dc9c, p: [x, h / 2 - 0.1, z], r: [rx, 0, rz], flat: true }];
  arch.define('orbblade', () => merge([
    { g: ext([[-0.34, 0], [-0.5, 0.55], [-0.42, 0.78], [0, 1], [0, 0]], 0.3, 0), c: 0xffffff, r: [HX, 0, 0] }, { g: ext([[0, 0], [0, 1], [0.42, 0.78], [0.5, 0.55], [0.34, 0]], 0.3, 0), c: 0x9adcf5, r: [HX, 0, 0] },
    { g: box(0.16, 0.36, 0.62), c: 0x4ac8ff, p: [0, 0, 0.33] },
  ]), { max: 16, cut: 0xffffff });
  arch.define('orbhilt', () => merge([
    { g: cone(0.17, 0.72, 6), c: 0xffc93a, ct: 0xffe88a, p: [0.36, 0, 0.08], r: [0, 0, -1.35] }, { g: cone(0.17, 0.72, 6), c: 0xffc93a, ct: 0xffe88a, p: [-0.36, 0, 0.08], r: [0, 0, 1.35] },
    { g: cyl(0.13, 0.15, 0.62, 8), c: 0x4a3fd0, ct: 0x7a6af0, p: [0, 0, -0.36], r: [HX, 0, 0] }, { g: sph(0.24, 10, 8), c: 0x7af6ff, p: [0, 0.06, 0.02] }, { g: sph(0.2, 10, 8), c: 0xffc93a, p: [0, 0, -0.74] },
    { g: cone(0.14, 0.6, 5), c: 0xff5a7a, ct: 0xffb0c0, p: [0, 0, -1.12], r: [-HX, 0, 0] },
  ]), { max: 16, cut: 0xffffff });
  arch.define('ghostblade', () => merge([
    { g: ext([[-0.34, 0.16], [-0.38, 0.86], [0, 1], [0, 0.16]], 0.24, 0), c: 0xffffff, r: [HX, 0, 0] }, { g: ext([[0, 0.16], [0, 1], [0.38, 0.86], [0.34, 0.16]], 0.24, 0), c: 0x9fc08a, r: [HX, 0, 0] },
    { g: box(1.5, 0.5, 0.045), c: 0x4f7a3a, p: [0, 0, 0.15] }, { g: box(0.3, 0.4, 0.14), c: 0x4f7a3a, p: [0, 0, 0.07] },
  ]), { max: 40, cut: 0xffffff, shadow: false });
  arch.define('qspike', () => merge([
    ...spike(0.42, 1.9, 0, 0, 0.1, 0.05), ...spike(0.3, 1.25, 0.42, 0.12, 0.1, -0.4), ...spike(0.28, 1.05, -0.4, 0.1, 0.15, 0.45), ...spike(0.22, 0.8, 0.1, -0.42, -0.45, 0),
    { g: ico(0.24, 0), c: 0x7a5228, p: [0.5, 0.06, 0.42], flat: true }, { g: ico(0.2, 0), c: 0x7a5228, p: [-0.5, 0.06, -0.3], flat: true },
  ]), { max: 72, cut: 0xffe9a0 });
  arch.define('flame', () => merge([
    { g: lathe([[0, 0], [0.3, 0.1], [0.36, 0.3], [0.24, 0.6], [0.08, 0.92], [0, 1.05]], 8), c: 0xff3a24, ct: 0xff9a2a },
    { g: lathe([[0, 0.05], [0.24, 0.14], [0.22, 0.36], [0.08, 0.62], [0, 0.7]], 7), c: 0xfff3b0, ct: 0xffd23f, p: [0, 0, 0.17] },
    { g: cone(0.14, 0.42, 6), c: 0xe0281e, ct: 0xff7a1f, p: [0.24, 0.36, -0.05], r: [0, 0, -0.35] }, { g: cone(0.12, 0.36, 6), c: 0xe0281e, ct: 0xff7a1f, p: [-0.25, 0.3, 0], r: [0, 0, 0.4] },
  ]), { max: 130, cut: 0xffffff, shadow: false });
  arch.define('icecage', () => merge([
    ...Array.from({ length: 6 }, (_, i) => { const a = i / 6 * TAU + 0.5, h = 0.5 + (i % 3) * 0.2; return { g: cone(0.24, h, 5), c: 0x4ab4f5, ct: 0xf2fdff, p: [Math.sin(a) * 1.02, h / 2 - 0.06, Math.cos(a) * 1.02], r: [0.42 * Math.cos(a), 0, -0.42 * Math.sin(a)], flat: true }; }),
  ]), { max: 48, cut: 0xffffff, shadow: false });
  arch.define('iceshard', () => merge([{ g: ico(1, 0), c: 0x7fd4ff, ct: 0xffffff, s: [0.26, 0.2, 0.8], flat: true }]), { max: 36, cut: 0xffffff, shadow: false });
  arch.define('feather', () => merge([
    { g: ext([[0, 0], [0.16, 0.35], [0.2, 0.7], [0, 1.25], [-0.2, 0.7], [-0.16, 0.35]], 0.06, 0.015), c: 0xff8a1f, ct: 0xffe14a, r: [HX, 0, 0] },
    { g: ext([[0, 0.12], [0.08, 0.45], [0, 0.95], [-0.08, 0.45]], 0.1, 0), c: 0xffffff, ct: 0xfff3b0, r: [HX, 0, 0] },
  ]), { max: 24, cut: 0xffffff, shadow: false });
}

export class Moves {
  constructor(G) {
    this.G = G; const sc = G.view.scene; defineArch(G.arch);
    this.glyph = new Glyphs(sc); this.bolts = new Bolts(sc); this.ice = new IceBlocks(sc); this.bubble = bubbleMesh(sc);
    // 剑气池：命中测试闭包随对象复用
    this.waves = Array.from({ length: 24 }, () => { const w = { on: false, hits: new Set() }; w.test = (t, r) => { const dx = t.x - w.x, dz = t.z - w.z, side = dx * w.c - dz * w.s, k = side / w.hw; if (Math.abs(side) > w.hw + r) return -1; const f = dx * w.s + dz * w.c + w.sag * k * k; return f < r + 0.35 && f > -w.th - r ? 1 : -1; }; return w; });
    this.marks = []; this.spikes = []; this.queue = []; this.acts = []; this.bats = []; this.warns = []; this.last = {};
    this.ct = { x: 0, z: 0, r: 0 }; this.inCircle = (t, r) => (dist2(t.x, t.z, this.ct.x, this.ct.z) < (this.ct.r + r) ** 2 ? 1 : -1);
    this.fn = { x: 0, z: 0, a: 0, h: 0, r0: 0, r1: 0 }; this.inFan = (t, r) => { const g = this.fn, dx = t.x - g.x, dz = t.z - g.z, d = Math.hypot(dx, dz); return d < g.r1 + r && d > g.r0 - r && Math.abs(angDiff(g.a, angOf(dx, dz))) < g.h + Math.min(1.5, r / Math.max(d, 0.5)) ? 1 : -1; };
    this.sg = { x: 0, z: 0, s: 0, c: 1, len: 1, hw: 1 }; this.inSeg = (t, r) => { const g = this.sg, dx = t.x - g.x, dz = t.z - g.z, f = dx * g.s + dz * g.c, d = Math.abs(dx * g.c - dz * g.s); return f > -r && f < g.len + r && d < g.hw + r ? 1 : -1; };
    this.reset(); G.bus.on('swing', (w) => this.volley(w)); G.bus.on('prehurt', (e) => this.block(e)); G.bus.on('predeath', (e) => this.rebirth(e)); G.bus.on('dashEnd', (d) => this.slip(d));
    G.bus.on('hit', (e) => this.onHit(e)); G.bus.on('finisher', ({ phase }) => { if (phase === 'start') this.clearFx(); });
  }
  reset() { this.clearFx(); this.orbA = this.orbK = 0; this.guardT = 1; this.guardUp = false; this.guardK = 0; this.wingT = 9; this.orbT = 0; }
  clearFx() { for (const w of this.waves) w.on = false; for (const k of ['marks', 'spikes', 'queue', 'acts', 'bats']) this[k].length = 0; this.bolts.list.length = 0; }

  // ———————————— 公用 ————————————
  /** 当前"一刀面板伤害"，招式都以它为基准 */
  get base() { const G = this.G; return G.stats.dmg * (1 + G.sword.len * 0.05); }
  /** 招式的尺寸单位：跟着这一站的个头走，剑越长越大一点 */
  get U() { const G = this.G, d = G.stage.def; return d.size * (0.72 + 0.34 * clamp(G.sword.len / d.len[1], 0, 1.6)); }
  snd(name, gap = 0.05, o) { const now = this.G.time.now; if (now - (this.last[name] ?? -9) < gap && now >= (this.last[name] ?? 0)) return; this.last[name] = now; this.G.audio.play(name, o); }
  mark(kind, x, z, rot, sx, sz, life, c1, c2, o = {}) { if (this.marks.length > 80) this.marks.shift(); this.marks.push({ kind, x, z, rot, sx, sz, life, c1, c2, t: -(o.delay ?? 0), y: o.y ?? 0.1, q: o.q ?? rand(10), a: o.a ?? 1, grow: o.grow }); }
  later(t, fn) { if (this.queue.length < 120) this.queue.push({ t, fn }); }
  /** 一小段演出：{ t 起点(负数为延后), life, tick(o,dt), draw(o), end(o) } */
  act(o) { if (this.acts.length > 48) this.acts.shift(); o.t ??= 0; this.acts.push(o); return o; }
  /** 有红圈时自己的特效得让路 */
  hush(x, z, r = 0) { for (const d of this.warns) { const p = d.mesh.position, s = d.mesh.scale; if (dist2(x, z, p.x, p.z) < (Math.max(s.x, s.z) + r) ** 2) return 0.35; } return 1; }
  /** 对通过 test 的目标结算。o: { kind, dmg, hits, ang, x, z, knock, max } */
  smite(test, o) {
    const T = this.G.enemies.targets; let n = 0;
    for (let i = T.length - 1; i >= 0; i--) {
      const t = T[i]; if (!t || !t.alive || o.hits?.has(t) || test(t, t.r) < 0) continue;
      o.hits?.add(t); const ang = o.ang ?? angOf(t.x - o.x, t.z - o.z); this.G.combat.strike(t, { kind: o.kind, raw: o.dmg * (t.boss ? o.bossK ?? 1 : 1), ang, dir: ang, sign: 1, knock: o.knock ?? 1 }); if (++n >= (o.max ?? 99)) break;
    }
    return n;
  }
  /** 够格的物件也能斩断 */
  chop(test, x, z, r, dir, { max = 4, hits } = {}) { const W = this.G.world, tier = this.G.sword.tier; let n = 0; for (const p of W.near(x, z, r + 2)) { if (!p.alive || hits?.has(p) || p.def.tier > tier || test(p, p.r) < 0) continue; hits?.add(p); W.cutProp(p, dir ?? angOf(p.x - x, p.z - z), { kind: 'sweep', sign: 0, quiet: n > 0 }); if (++n >= max) break; } W.grass?.cut(x, z, r, test); }
  circle(x, z, r) { const c = this.ct; c.x = x; c.z = z; c.r = r; return this.inCircle; }
  fan(x, z, a, h, r0, r1) { const c = this.fn; c.x = x; c.z = z; c.a = a; c.h = h; c.r0 = r0; c.r1 = r1; return this.inFan; }
  seg(x, z, ang, len, hw) { const g = this.sg; g.x = x; g.z = z; g.s = Math.sin(ang); g.c = Math.cos(ang); g.len = len; g.hw = hw; return this.inSeg; }
  /** 挑 n 个下手的：离得近的先来，尽量各打各的；不够分就全招呼最大的那个。far 为真时先挑剑够不着的 */
  prey(n, range, far = false, w = null) {
    const G = this.G, h = G.hero, R = G.sword.reach, L = []; for (const t of G.enemies.targets) { if (!t.alive || t.noAim) continue; const d = Math.hypot(t.x - h.x, t.z - h.z) - t.r; if (d > range) continue; L.push({ t, s: (far ? (d < R ? 100 + d : d) : d) + (t.boss ? 0.5 : 0) }); }
    L.sort((a, b) => a.s - b.s); const T = L.slice(0, n).map((q) => q.t); if (!T.length) { const a = w?.aim ?? h.aimAng; for (let i = 0; i < n; i++) { const b = a + (i - (n - 1) / 2) * 0.35, d = R * 0.8; T.push({ x: h.x + Math.sin(b) * d, z: h.z + Math.cos(b) * d, r: 0.5, h: 1, none: true }); } }
    const big = L.find((q) => q.t.boss)?.t; for (let i = 0; T.length < n; i++) T.push(big ?? T[i]); return T;
  }

  // ———————————— 出手 ————————————
  /** 这一刀归谁。大的先来，一下接一下，全在这一刀挥完之前打出去 */
  volley(w) {
    const s = w.seat; if (!s || this.G.game.state !== 'play') return; const R = shape(s.n), more = (this.G.stats.rule.hungry ?? 0) * this.G.crew.seats.filter((q) => !q).length; for (let i = 0; i < more; i++) R.push(R[0]); /* 噬月 */ const gap = Math.min(0.085, w.dur * 0.8 / R.length), G = this.G; G.crew.cheer(w.i);
    const T = this.prey(R.length, G.sword.reach + (s.k === 'bolt' ? 16 : 7) * G.stage.def.size, s.k === 'bolt', w);
    R.forEach((r, i) => this.later(w.wind + 0.03 + i * gap, () => { if (G.hero.alive) this[s.k](r, T[i], i, R.length, w); }));
  }
  /** 从剑身中段出手的位置 */
  from() { const G = this.G, h = G.hero, a = G.sword.ang, d = G.sword.reach * 0.55; return { x: h.x + Math.sin(a) * d, z: h.z + Math.cos(a) * d }; }

  /** 撞飞：蓝色的史莱姆球滚出去，撞到谁谁飞 */
  slime(r, t, i, n) {
    const G = this.G, h = G.hero, o = { x: h.x + Math.sin(angOf(t.x - h.x, t.z - h.z)) * h.scale, z: h.z + Math.cos(angOf(t.x - h.x, t.z - h.z)) * h.scale }, R = 0.55 * this.U * WIDE[r], a = angOf(t.x - o.x, t.z - o.z) + (t.none ? 0 : i * 0.05), dmg = this.base * POW[r], hits = new Set(), spd = 30 * G.stage.def.size ** 0.6, range = G.sword.reach * 1.25 + 5 * this.U; let d = 0;
    const act = this.act({ life: range / spd, tick: (_, dt) => { d += spd * dt; const x = o.x + Math.sin(a) * d, z = o.z + Math.cos(a) * d, k = this.smite(this.circle(x, z, R), { kind: 'slime', dmg, hits, ang: a, knock: 3.2 + r }); if (k) { G.fx.ring(x, z, R * 1.8, { color: KINDS.slime.color, life: 0.22 }); G.view.shake(0.08 + r * 0.06); } this.chop(this.circle(x, z, R), x, z, R, a, { max: 2, hits }); if (Math.random() < dt * 40) G.fx.burst(x, 0.3, z, { n: 1, colors: [0x3f8bff, 0xa8d4ff], speed: [0, 2], up: [1, 4], size: [0.2, 0.4], life: [0.2, 0.35], shape: SH.dot }); },
      draw: (q) => { const x = o.x + Math.sin(a) * d, z = o.z + Math.cos(a) * d, u = q.t / q.life, k = R / 0.6 * Math.min(1, u * 6, (1 - u) * 6), y = Math.abs(Math.sin(d * 0.6 / R)) * R * 0.9; G.arch.get('slime').dyn.push(M.compose(P.set(x, y, z), Q.setFromEuler(E.set(d / R * 0.9, a, 0, 'YXZ')), S.set(k * 1.05, k * 0.95, k * 1.05)), null, 0.15); this.glyph.add(K.slash, x - Math.sin(a) * R * 1.4, 0.4, z - Math.cos(a) * R * 1.4, a, R * 0.8, R * 2, 0.1, LT.slime, MD.slime, 0.6); } });
    this.snd('bowl', 0.04, { x: o.x }); return act;
  }
  /** 连斩：绿色的剑影跟在后头，一刀接一刀再砍一遍 */
  edge(r, t, i, n, w) {
    const G = this.G, h = G.hero, side = (i % 2 ? 1 : -1) * w.sign, half = (r > 1 ? Math.PI : 1.15 + r * 0.35), a0 = angOf(t.x - h.x, t.z - h.z), from = a0 - side * half, L = G.sword.shown * (0.95 + 0.14 * r), R = G.sword.hand + L, hits = new Set(), dmg = this.base * POW[r] * 0.8, W = (0.42 + this.G.sword.shown * 0.04) * (1 + r * 0.4); let a = from;
    this.act({ life: 0.26 + r * 0.04, tick: (o) => { const b = from + side * half * 2 * ease.outQuad(Math.min(1, o.t / (o.life * 0.75))); this.smite(this.fan(h.x, h.z, (a + b) / 2, Math.abs(b - a) / 2 + 0.05, 0, R), { kind: 'edge', dmg, hits, x: h.x, z: h.z, knock: 0.7 }); a = b; },
      draw: (o) => { const u = o.t / o.life, k = u < 0.7 ? 1 : (1 - u) / 0.3; this.blade(h.x + Math.sin(a) * G.sword.hand, 1.2 * h.scale + i * 0.12, h.z + Math.cos(a) * G.sword.hand, a, L, W * k, LT.edge); this.glyph.add(K.tail, h.x, 1.1 * h.scale + i * 0.1, h.z, a, R * side, R, 0.28, LT.edge, MD.edge, 0.8 * k, Math.min(Math.abs(a - from) + 0.05, 1.9)); } });
    this.snd('swing', 0.03, { len: L, pitch: 1.35 + i * 0.08 });
  }
  /** 爆炸：黄色的一团，一下一个圆 */
  boom(r, t, i) {
    const G = this.G, R = 1.55 * this.U * WIDE[r], x = t.x + (i && !t.none ? rand(-0.3, 0.3) * R : 0), z = t.z + (i && !t.none ? rand(-0.3, 0.3) * R : 0), o = this.from();
    this.toss('sporeling', o, { x, z }, 0.13, 0.55 * this.U * WIDE[r] ** 0.6, () => {
      this.mark(K.blast, x, z, rand(TAU), R * 1.1, R * 1.1, 0.4, LT.boom, MD.boom, { y: 0.8, grow: true }); this.mark(K.blast, x, z, rand(TAU), R * 0.62, R * 0.62, 0.3, WHITE, MD.boom, { y: 0.9, grow: true });
      G.fx.burst(x, 0.8, z, { n: 7 + r * 6, colors: [0xffffff, 0xffe14a, 0xffb01f], speed: [6 * this.U, 12 * this.U], up: [4, 10], size: [0.22, 0.42 + r * 0.1], shape: SH.streak, life: [0.2, 0.42] }); G.view.shake(0.14 + r * 0.1); this.snd('explode', 0.04, { x, pitch: 1.1 - r * 0.14 });
      this.smite(this.circle(x, z, R), { kind: 'boom', dmg: this.base * POW[r] * 1.05, x, z, knock: 1.8 }); this.chop(this.circle(x, z, R), x, z, R);
    });
  }
  /** 吸血：粉色的蝙蝠飞出去叼一口，叼回来剑就长一截 */
  blood(r, t, i) {
    const G = this.G, o = this.from(), k = 0.6 * this.U * WIDE[r] ** 0.8; this.bats.push({ x: o.x, z: o.z, y: 1.4 * G.hero.scale, a: rand(TAU), t: 0, to: t, r, k, side: i % 2 ? 1 : -1, back: false, dmg: this.base * POW[r] * 0.95 }); this.snd('bat', 0.05, { x: o.x });
  }
  batTick(b, dt) {
    const G = this.G, h = G.hero, to = b.back ? h : b.to; b.t += dt; const dx = to.x - b.x, dz = to.z - b.z, d = Math.hypot(dx, dz) || 1, v = (24 + b.t * 30) * G.stage.def.size ** 0.7, side = Math.max(0, 0.5 - b.t * 1.6) * b.side; b.a = angOf(dx, dz) + side; const s = Math.min(v * dt, d);
    b.x += Math.sin(b.a) * s; b.z += Math.cos(b.a) * s; const hit = d < 0.5 + (b.back ? h.scale * 0.6 : (to.r ?? 0.5) + b.k * 0.5) || b.t > 1.1;
    if (!hit) return false; if (b.back) { if (b.bit) { const g = G.crew.spareLen * [0.05, 0.17, 0.6, 2][b.r]; G.sword.give(g); G.fx.burst(h.x, 1.2 * h.scale, h.z, { n: 3, colors: [0xff6fb5, 0xffd0e8], speed: [1, 4], up: [2, 5], size: [0.16, 0.3], shape: SH.dot, life: [0.2, 0.4] }); } return true; }
    const R = b.k * (0.7 + b.r * 0.35); b.bit = this.smite(this.circle(b.to.x, b.to.z, R), { kind: 'blood', dmg: b.dmg, x: b.x, z: b.z, knock: 0.6 }) > 0; this.mark(K.heart, b.to.x, b.to.z, 0, R * 1.5, R * 1.5, 0.3, LT.blood, MD.blood, { y: 0.9, grow: true }); this.snd('bite', 0.04, { x: b.x }); b.back = true; b.t = 0.3; return false;
  }
  /** 石刺：棕色的一排，从脚下一路顶过去 */
  rock(r, t, i, n, w) {
    const G = this.G, h = G.hero, a = t.boss || t.none || i >= 5 ? w.aim + (i - (n - 1) / 2) * 0.32 : angOf(t.x - h.x, t.z - h.z), R = 0.72 * this.U * WIDE[r] ** 0.8, len = G.sword.reach * (1.05 + r * 0.12) + 2 * this.U, d0 = h.scale * 1.3, m = Math.min(9, Math.max(3, Math.round((len - d0) / (R * 1.5)))), hits = new Set(), dmg = this.base * POW[r], sa = Math.sin(a), ca = Math.cos(a), x0 = h.x, z0 = h.z;
    this.mark(K.crack, x0 + sa * (d0 + len) / 2, z0 + ca * (d0 + len) / 2, a, R * 0.8, (len - d0) / 2, 0.55, LT.rock, MD.rock, { y: 0.07 }); this.snd('cutstone', 0.05, { big: r });
    for (let j = 0; j < m; j++) { const f = d0 + (len - d0) * (j + 0.6) / m, x = x0 + sa * f, z = z0 + ca * f; this.later(j * 0.02, () => { if (G.world.outside(x, z)) return; if (this.spikes.length < 90) this.spikes.push({ x, z, a: rand(TAU), s: R * (0.7 + 0.35 * j / m), t: 0, life: 0.42 }); this.smite(this.circle(x, z, R), { kind: 'rock', dmg, hits, ang: a, x, z, knock: 1.3 }); this.chop(this.circle(x, z, R), x, z, R, a, { max: 2 }); if (j % 2 === 0) G.fx.burst(x, 0.3, z, { n: 2, colors: [0xf0cf94, 0xc07f3c], speed: [2, 6], up: [4, 9], size: [0.16, 0.34], shape: SH.shard, g: 20, life: [0.25, 0.42] }); }); }
    G.view.shake(0.08 + r * 0.08);
  }
  /** 落雷：紫色的雷从天上劈下来，剑够不着的也打 */
  bolt(r, t) {
    const G = this.G, x = t.x, z = t.z, R = 0.95 * this.U * WIDE[r], w = 0.5 * this.U * (1 + r * 0.5); this.bolts.add(x + rand(-1.5, 1.5) * this.U, 9 + G.view.dist * 0.3, z - 1, x, 0.3, z, w, 0.28);
    this.mark(K.glow, x, z, 0, R * 1.5, R * 1.5, 0.3, WHITE, MD.bolt, { a: 0.9 }); this.mark(K.star, x, z, rand(TAU), R * 1.2, R * 1.2, 0.34, LT.bolt, MD.bolt, { y: 0.1, q: 5.2 }); this.snd('zap', 0.03, { x }); G.view.shake(0.06 + r * 0.08);
    this.smite(this.circle(x, z, R), { kind: 'bolt', dmg: this.base * POW[r] * 0.95, x, z, knock: 0.5 });
  }
  /** 冰冻：冻成冰块，再砍就碎，碎了伤到旁边的 */
  frost(r, t) {
    const G = this.G, R = 0.8 * this.U * WIDE[r], x = t.x, z = t.z; this.smite(this.circle(x, z, R), { kind: 'frost', dmg: this.base * POW[r] * 0.6, x, z, knock: 0.1 });
    for (const e of G.enemies.list) if (e.alive && dist2(e.x, e.z, x, z) < (R + e.r) ** 2) this.freeze(e, 1.7 + r * 0.5);
    this.mark(K.frost, x, z, rand(TAU), R * 1.5, R * 1.5, 0.42, WHITE, DK.frost, { y: 0.1 }); G.fx.burst(x, 1, z, { n: 5, colors: [0xffffff, 0xc4f2ff], r: R * 0.6, speed: [0, 2], up: [1, 4], size: [0.2, 0.36], shape: SH.star, g: 1, life: [0.25, 0.45] }); this.snd('freeze', 0.05, { x });
  }
  freeze(e, sec) { e.frozenT = Math.max(e.frozenT, sec); e.stun = Math.max(e.stun, sec); e.iceT = 0; if (e.warn) this.G.enemies.cancel(e); }
  shatter(e) { const G = this.G, R = 1.5 * this.U; e.frozenT = 0; e.stun = Math.min(e.stun, 0.3); G.fx.burst(e.x, e.h * 0.5, e.z, { n: 9, colors: [0xffffff, 0xc4f2ff, 0x7fd4ff], speed: [4, 10], up: [2, 8], size: [0.2, 0.42], shape: SH.shard, g: 18, life: [0.25, 0.45] }); this.snd('shatter', 0.05, { x: e.x }); this.later(0.02, () => this.smite((t, r) => (t === e ? -1 : this.circle(e.x, e.z, R)(t, r)), { kind: 'shatter', dmg: this.base * 0.9, x: e.x, z: e.z, knock: 1 })); }
  ignite(e, dps) { if (!(e.burnT > 0)) this.snd('burn', 0.1, { x: e.x }); e.burn = Math.max(e.burn ?? 0, dps); e.burnT = 9; }
  /** 点火：橙色的火苗扑过去，点着了一直烧到死 */
  fire(r, t) {
    const o = this.from(), R = 0.85 * this.U * WIDE[r], G = this.G; this.toss('flame', o, t, 0.12, 0.8 * this.U * WIDE[r] ** 0.6, () => { const x = t.x, z = t.z; this.smite(this.circle(x, z, R), { kind: 'fire', dmg: this.base * POW[r] * 0.5, x, z, knock: 0.6 }); for (const e of G.enemies.targets) if (e.alive && dist2(e.x, e.z, x, z) < (R + e.r) ** 2) this.ignite(e, this.base * POW[r] * 0.8); this.mark(K.glow, x, z, 0, R * 1.3, R * 1.3, 0.34, LT.fire, MD.fire, { a: 0.9 }); this.act({ life: 0.4, draw: (q) => { const u = q.t / q.life, k = R * 1.1 * Math.min(1, u * 6) * (u > 0.6 ? (1 - u) / 0.4 : 1), f = G.arch.get('flame').dyn; for (let i = 0; i < 4 + r; i++) { const a = i / (4 + r) * TAU + t.x; this.flame(f, x + Math.sin(a) * R * 0.55, 0, z + Math.cos(a) * R * 0.55, k * 0.8, q.t * 22 + i * 2, a, 0); } } }); this.snd('burn', 0.05, { x }); });
  }
  /** 剑气：青色的月牙，一路切过去 */
  wave(r, t, i, n, w) {
    const G = this.G, h = G.hero, a = t.none || t.boss ? w.aim + (i - (n - 1) / 2) * 0.24 : angOf(t.x - h.x, t.z - h.z), q = this.waves.find((o) => !o.on); if (!q) return; const L = G.sword.shown, hw = (0.75 * this.U + L * 0.1) * WIDE[r] ** 0.85, r0 = G.sword.hand + L * 0.35;
    Object.assign(q, { on: true, t: 0, a, s: Math.sin(a), c: Math.cos(a), hw0: hw, hw: hw * 0.7, sag: hw * 0.74, th: 0.5 + hw * 0.4, x: h.x + Math.sin(a) * r0, z: h.z + Math.cos(a) * r0, spd: (22 + L * 0.7) * (1 + r * 0.08), dmg: this.base * POW[r] * 0.95 }); q.life = (G.sword.reach * 1.35 + 4 * this.U) / q.spd; q.hits.clear(); this.snd('wave', 0.04, { x: h.x });
  }
  waveTick(w, dt) {
    const G = this.G; w.t += dt; if (w.t >= w.life) { w.on = false; return; } const k = w.t / w.life, st = w.spd * (1.25 - 0.5 * k) * dt; w.x += w.s * st; w.z += w.c * st; w.hw = w.hw0 * (0.7 + 0.38 * ease.outCubic(Math.min(1, w.t / 0.14))); w.sag = w.hw * 0.74; w.th = 0.5 + w.hw * 0.38 + st;
    this.smite(w.test, { kind: 'wave', dmg: w.dmg, hits: w.hits, ang: w.a, knock: 0.7 }); this.chop(w.test, w.x - w.s * w.sag * 0.5, w.z - w.c * w.sag * 0.5, w.hw + 1, w.a, { hits: w.hits, max: 3 }); if (G.shots.list.length) G.shots.cut(w.test);
  }
  /** 从 o 抛到 to，落地 land() */
  toss(arch, o, to, life, k, land) { const D = Math.hypot(to.x - o.x, to.z - o.z), G = this.G; this.act({ life, draw: (q) => { const u = clamp(q.t / life, 0, 1), y = 1.1 * G.hero.scale * (1 - u) + 0.5 + Math.sin(u * Math.PI) * (0.6 + D * 0.12); G.arch.get(arch).dyn.push(M.compose(P.set(o.x + (to.x - o.x) * u, y, o.z + (to.z - o.z) * u), Q.setFromEuler(E.set(q.t * 20, angOf(to.x - o.x, to.z - o.z), 0)), S.setScalar(k)), null, 0.2); }, end: land }); }
  blade(x, y, z, ang, len, w, c) { w *= 0.4 + 0.6 * this.hush(x, z, len); this.G.arch.get('ghostblade').dyn.push(M.compose(P.set(x, y, z), Q.setFromEuler(E.set(0, ang, 0)), S.set(w * 2, w * 1.2, Math.max(0.01, len))), null, 0.12, c); }
  flame(b, x, y, z, k, ph, dir, lean, tall = 1) { const f = Math.sin(ph) * 0.16 + Math.sin(ph * 1.7) * 0.1; Q.setFromEuler(E.set(lean, dir, f * 0.8 / tall)); b.push(M.compose(P.set(x, y, z), Q, S.set(k * (1 - f), k * (1.45 + f * 1.8 + Math.abs(lean) * 0.5) * tall, k * (1 - f))), null, 0); }

  // ———————————— 挨着就碎的冰、大家伙给的本事 ————————————
  onHit({ t, hit, res }) { if (t.frozenT > 0 && !res.blocked && (hit.kind === 'sweep' || hit.kind === 'spin' || hit.kind === 'back')) this.shatter(t); }
  block(ev) {
    const G = this.G, h = G.hero; if (ev.cancel || !this.guardUp) return; ev.cancel = true; this.guardUp = false; this.guardT = 12; const r = 3 * G.stage.def.size + G.sword.len * 0.2;
    G.time.hitstop(0.09); G.view.shake(0.4); G.audio.play('parry', { x: h.x }); G.audio.play('shield'); G.fx.ring(h.x, h.z, r * 1.15, { color: 0x7af0ff, life: 0.45, width: 0.35 }); this.smite(this.circle(h.x, h.z, r), { kind: 'guard', dmg: this.base, x: h.x, z: h.z, knock: 2.4 }); G.shots.cut(this.circle(h.x, h.z, r));
  }
  rebirth(ev) {
    const G = this.G, h = G.hero; if (ev.cancel || !G.stats.revive || G.run.revived) return; ev.cancel = true; G.run.revived = true; h.hp = Math.min(h.maxHp, 2); h.iframe = 3; this.wingT = 0; const r = 6 * G.stage.def.size + G.sword.len * 0.3;
    G.time.slow(0.15, 0.7); G.view.shake(0.8); G.audio.play('revive'); G.ui.flash?.('#ffe9a0', 0.25); G.fx.ring(h.x, h.z, r, { color: 0xffd23f, life: 0.7, width: 0.4 }); this.mark(K.blast, h.x, h.z, 0, r, r, 0.6, CREAM, GOLD, { grow: true }); this.later(0.08, () => this.smite(this.circle(h.x, h.z, r), { kind: 'phoenix', dmg: this.base * 4, x: h.x, z: h.z, knock: 3 })); G.bus.emit('revived');
  }
  /** 闪过去的一路留下一道斩 */
  slip(d) {
    const G = this.G, h = G.hero; if (!G.stats.shadow || G.game.state !== 'play') return; const L = G.sword.shown, a = d.a, ex = 0.6 + L * 0.25, len = Math.hypot(h.x - d.x0, h.z - d.z0) + ex * 2, hw = 0.8 * this.U + L * 0.05, x = d.x0 - Math.sin(a) * ex, z = d.z0 - Math.cos(a) * ex;
    this.mark(K.slash, x + Math.sin(a) * len / 2, z + Math.cos(a) * len / 2, a, hw * 0.8, len / 2, 0.34, WHITE, CYAN, { y: 0.95 }); this.later(0.05, () => { const test = this.seg(x, z, a, len, hw); this.smite(test, { kind: 'shadow', dmg: this.base * 2.4, ang: a, knock: 0.6 }); G.shots.cut(test); }); G.audio.play('thrust', { len: L });
  }
  orbits(dt) {
    const G = this.G, n = G.stats.orbit, h = G.hero; this.orbK = damp(this.orbK, n && G.game.state === 'play' ? 1 : 0, 6, dt); if (this.orbK < 0.05) return; this.orbR = (1.5 + 0.5 * G.stage.def.size) * G.stage.def.size; this.orbA += dt * 4.2; if ((this.orbT -= dt) > 0) return; this.orbT = 0.12;
    for (let i = 0; i < n; i++) { const a = this.orbA + i / n * TAU, r = this.orbR; this.smite(this.circle(h.x + Math.sin(a) * r, h.z + Math.cos(a) * r, 0.7 * G.stage.def.size), { kind: 'orbit', dmg: this.base * 0.35, x: h.x, z: h.z, knock: 0.5 }); }
  }

  // ———————————— 每帧 ————————————
  update(dt) {
    const G = this.G; for (let i = this.queue.length - 1; i >= 0; i--) { const q = this.queue[i]; if (q && (q.t -= dt) <= 0) { this.queue.splice(this.queue.indexOf(q), 1); q.fn(); } }
    for (let i = this.acts.length - 1; i >= 0; i--) { const o = this.acts[i]; if (!o) continue; o.t += dt; if (o.t >= 0) o.tick?.(o, dt); if (o.t >= o.life) { const j = this.acts.indexOf(o); if (j >= 0) this.acts.splice(j, 1); o.end?.(o); } }
    for (const w of this.waves) if (w.on) this.waveTick(w, dt); for (let i = this.bats.length - 1; i >= 0; i--) if (this.batTick(this.bats[i], dt)) this.bats.splice(i, 1);
    for (const L of [this.marks, this.spikes]) for (let i = L.length - 1; i >= 0; i--) if ((L[i].t += dt) >= L[i].life) L.splice(i, 1);
    this.bolts.update(dt); this.wingT += dt; for (const e of G.enemies.list) if (e.frozenT > 0) e.iceT = (e.iceT ?? 0) + dt;
    this.orbits(dt); const g = G.stats.guard; if (g && !this.guardUp && G.game.state === 'play' && (this.guardT -= dt) <= 0) { this.guardUp = true; G.audio.play('shield'); } this.guardK = damp(this.guardK, g && this.guardUp ? 1 : 0, 9, dt);
    // 老大身上的火
    const b = G.director.boss; if (b?.alive && !b.dying) for (const p of b.parts) if (p.burnT > 0) { p.burnT -= dt; p.burnK = (p.burnK ?? 0) - dt; if (p.burnK <= 0) { p.burnK = 0.4; G.combat.strike(p, { kind: 'dot', raw: p.burn * 0.4, ang: 0, dir: 0, knock: 0 }); } }
  }
  render() {
    const G = this.G, A = G.arch, h = G.hero, g = this.glyph, now = G.time.now; g.begin(); const D = G.fx.decals.live; this.warns.length = 0; for (const d of D) if (d.kind !== 'ring' && d.kind !== 'spot') this.warns.push(d);
    for (const m of this.marks) { if (m.t < 0) continue; const t = m.t / m.life, k = m.grow ? 0.45 + 0.55 * ease.outExpo(Math.min(1, t * 1.6)) : 1; g.add(m.kind, m.x, m.y, m.z, m.rot, m.sx * k, m.sz * k, t, m.c1, m.c2, m.kind === K.glow || m.kind === K.swirl ? m.a * (1 - t) : m.a, m.q); }
    const sd = Math.floor(now * 14) % 61; for (const w of this.waves) { if (!w.on) continue; const t = w.t / w.life, d = w.hw * 0.42, al = t > 0.7 ? (1 - t) / 0.3 : 1; g.add(K.moon, w.x - w.s * (d + w.hw * 0.42), 0.8, w.z - w.c * (d + w.hw * 0.42), w.a, w.hw * 0.84, d * 0.84, sd, MD.wave, MD.wave, al * 0.32, 0.66); g.add(K.moon, w.x - w.s * d, 0.95, w.z - w.c * d, w.a, w.hw * 1.02, d, sd, LT.wave, MD.wave, al, 0.76); }
    const n = G.stats.orbit; if (n && this.orbK > 0.05 && h.alive) for (let i = 0; i < n; i++) { const a = this.orbA + i / n * TAU, R = this.orbR, W = 0.7 * G.stage.def.size, len = 1.5 * G.stage.def.size * this.orbK, y = 1.05 * h.scale; Q.setFromEuler(E.set(-0.05, a + 0.62, 0)); A.get('orbblade').dyn.push(M.compose(P.set(h.x + Math.sin(a) * R, y, h.z + Math.cos(a) * R), Q, S.set(W, W, len)), null, 0); A.get('orbhilt').dyn.push(M.compose(P, Q, S.setScalar(W * 1.1)), null, 0); }
    const bub = this.bubble; bub.visible = this.guardK > 0.03 && h.alive && !h.frozen; if (bub.visible) { const r = 1.18 * h.scale * this.guardK; bub.position.set(h.x, h.y + 0.95 * h.scale, h.z); bub.scale.setScalar(r); bub.material.uniforms.uT.value = now; bub.material.uniforms.uA.value = this.guardK; }
    for (const o of this.acts) if (o.t >= 0) o.draw?.(o); g.end();
    if (this.spikes.length) { const b = A.get('qspike').dyn; for (const p of this.spikes) { const t = p.t / p.life, k = t < 0.18 ? ease.outBack(t / 0.18) : t > 0.6 ? 1 - ((t - 0.6) / 0.4) ** 2 : 1; b.push(M.compose(P.set(p.x, 0, p.z), Q.setFromEuler(E.set(0, p.a, 0)), S.set(p.s, Math.max(0.01, p.s * k * 1.15 * this.hush(p.x, p.z)), p.s)), null, t < 0.12 ? 0.8 : 0); } }
    for (const e of G.enemies.list) if (e.frozenT > 0) { const k = ease.outBack(Math.min(1, (e.iceT ?? 0) / 0.14)), r = Math.max(0.6, e.r * 1.2), j = e.frozenT < 0.35 ? Math.sin(e.frozenT * 90) * 0.06 : 0; Q.setFromEuler(E.set(0, e.ang + 0.5, j)); this.ice.push(M.compose(P.set(e.x + j, 0, e.z), Q, S.set(r * k, (e.h * 1.12 + 0.25) * k, r * k))); A.get('icecage').dyn.push(M.compose(P, Q, S.set(r, r * k, r)), null, 0); }
    this.ice.end(); const f = A.get('flame').dyn; for (const e of G.enemies.list) if (e.burnT > 0 && !(e.frozenT > 0)) this.flame(f, e.x, e.y + e.yOff + e.h * 0.9 * e.squash, e.z, Math.max(0.6, e.r * 1.2), e.t * 9 + e.x, 0, 0);
    for (const b of this.bats) { const up = Math.sin(b.t * 30) > 0; A.get(up ? 'bat' : 'batdown').dyn.push(M.compose(P.set(b.x, 1.2 * h.scale - b.k * 0.5, b.z), Q.setFromEuler(E.set(0.2, b.a, 0)), S.setScalar(b.k)), null, 0.1, MYBAT); }
    if (this.wingT < 1.7) this.wings(A.get('feather').dyn); this.bolts.render(G.view.camera, G.fx.sizeK());
  }
  wings(b) { const h = this.G.hero, t = this.wingT, open = ease.outBack(clamp(t / 0.3, 0, 1)) * (t > 1.35 ? 1 - (t - 1.35) / 0.35 : 1), flap = Math.sin(t * 9) * 0.22 * clamp(1.4 - t, 0, 1), k = h.scale * 2.1; for (let side = -1; side <= 1; side += 2) for (let i = 0; i < 8; i++) { const u = i / 7, a = h.face + Math.PI + side * (0.5 + u * 1.1 * open + flap); Q.setFromEuler(E.set(-0.5 - u * 0.35, a, 0)); b.push(M.compose(P.set(h.x, 1.3 * h.scale, h.z), Q, S.setScalar(k * (0.6 + 0.6 * (1 - u)) * open)), null, 0.3); } }
}
