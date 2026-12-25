// 九种招：轮到谁的座位，那一刀就由蹲在上面的怪出手。蹲着几只就来几下，小的来小的一下，大的来大的一下，绝不靠概率。
// 四条规矩（docs/V3.md 第 4 节）：
//  1. 九种的轮廓一眼不同；大小跟着这一站的个头、剑长、和出手那只的级别（小大巨王）走。王那一下盖住全场。
//  2. 只有剑身直接砍中的才算"刀"，招式打出来的一律带 raw 和专属 kind，不会再引出别的招。
//  3. 一刀打完半秒内散干净。下一刀换了颜色就先收掉上一种（tidy），画面上任何时候只有一种。
//  4. 贴地的图形全画在红圈底下；挡得住红圈的实心东西碰到红圈就缩小（hush）。
// 大家伙给的本事不在这里，在 play/charms.js。
import * as THREE from 'three';
import { K, Glyphs, Bolts, IceBlocks } from '../render/glyphs.js';
import { SH } from '../render/fx.js';
import { KINDS } from '../content/kinds.js';
import { shape } from './stack.js';
import { Charms } from './charms.js';
import { merge, cone, ico, lathe } from '../render/geo.js';
import { TAU, angDiff, angOf, clamp, dist2, ease, rand } from '../core/util.js';

const POW = [1.1, 4.2, 15, 60];      // 小、大、巨、王各打多疼（乘一刀的面板伤害）
const WIDE = [1, 1.55, 2.3, 3.8];    // 各铺多大
// 九种打法差得远：有的一下扫一片，有的只咬一口。MUL 配平清场，BOSS 再配平打老大（只有一个靶子，扫一片的吃亏）。都是拿机器人量出来的
const MUL = { slime: 1.05, edge: 0.14, boom: 1.05, blood: 1.4, rock: 1.05, bolt: 0.9, frost: 0.95, fire: 1.2, wave: 0.42 };
const BOSS = { slime: 1.2, edge: 6.2, boom: 1.05, blood: 0.87, rock: 1.1, bolt: 1.5, frost: 0.92, fire: 1.1, wave: 2.5 };
const SEAR = 0.15;                  // 火在老大身上每秒烧多疼（小怪是 1）。同时只烧最旺的那一把，所以老大主要吃火苗扑上去那一下
const STAY = 0.27;                   // 一下特效留多久。一刀 0.45 秒，这样最后一下也赶得上散干净
const col = (h) => new THREE.Color(h);
const LT = {}, MD = {}, DK = {}; for (const k in KINDS) { LT[k] = col(KINDS[k].light); MD[k] = col(KINDS[k].color); DK[k] = col(KINDS[k].dark); }
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), P = new THREE.Vector3(), S = new THREE.Vector3();
const PINK = new THREE.Color(1.5, 0.85, 1.2), HOT = new THREE.Color(1.3, 1.3, 0.9), AMBER = col(0xffa01a), SOIL = col(0x9a6230);
const KINGS = { slime: 'slimeKing', edge: 'edgeKing', boom: 'boomKing', blood: 'bloodKing', rock: 'rockKing', bolt: 'boltKing', frost: 'frostKing', fire: 'fireKing', wave: 'waveKing' };

function defineArch(arch) {
  const spike = (r, h, x, z, rx, rz) => ({ g: cone(r, h, 5), c: 0x7a4218, ct: 0xffefc4, p: [x, h / 2 - 0.12, z], r: [rx, 0, rz], flat: true });
  // 一根主刺带两根小的，朝 +z 斜着顶出去
  arch.define('qspike', () => merge([spike(0.62, 2.1, 0, 0, 0.3, 0), spike(0.36, 1.05, 0.46, -0.1, 0.2, -0.42), spike(0.34, 0.95, -0.46, -0.05, 0.2, 0.45), { g: ico(0.3, 0), c: 0x7a4218, ct: 0xc98a4a, p: [0.3, 0.05, 0.5], flat: true }]), { max: 90, cut: 0xffe9a0 });
  arch.define('flame', () => merge([
    { g: lathe([[0, 0], [0.34, 0.1], [0.4, 0.32], [0.25, 0.66], [0.08, 1.02], [0, 1.2]], 8), c: 0xff7a1f, ct: 0xffa52a },
    { g: lathe([[0, 0.05], [0.26, 0.14], [0.24, 0.36], [0.09, 0.66], [0, 0.76]], 7), c: 0xfff6c8, ct: 0xffd63a, p: [0, 0, 0.17] },
  ]), { max: 110, cut: 0xffffff, shadow: false });
  arch.define('icecage', () => merge([
    ...Array.from({ length: 6 }, (_, i) => { const a = i / 6 * TAU + 0.5, h = 0.5 + (i % 3) * 0.2; return { g: cone(0.24, h, 5), c: 0x4ab4f5, ct: 0xf2fdff, p: [Math.sin(a) * 1.02, h / 2 - 0.06, Math.cos(a) * 1.02], r: [0.42 * Math.cos(a), 0, -0.42 * Math.sin(a)], flat: true }; }),
  ]), { max: 48, cut: 0xffffff, shadow: false });
}

export class Moves {
  constructor(G) {
    this.G = G; const sc = G.view.scene; defineArch(G.arch);
    this.glyph = new Glyphs(sc); this.bolts = new Bolts(sc); this.ice = new IceBlocks(sc);
    // 剑气池：命中测试闭包随对象复用
    this.waves = Array.from({ length: 12 }, () => { const w = { on: false, hits: new Set() }; w.test = (t, r) => { const dx = t.x - w.x, dz = t.z - w.z, side = dx * w.c - dz * w.s, k = side / w.hw; if (Math.abs(side) > w.hw + r) return -1; const f = dx * w.s + dz * w.c + w.sag * k * k; return f < r + 0.35 && f > -w.th - r ? 1 : -1; }; return w; });
    this.marks = []; this.spikes = []; this.queue = []; this.acts = []; this.cold = []; this.warns = []; this.last = {}; this.cur = null;
    this.ct = { x: 0, z: 0, r: 0 }; this.inCircle = (t, r) => (dist2(t.x, t.z, this.ct.x, this.ct.z) < (this.ct.r + r) ** 2 ? 1 : -1);
    this.fn = { x: 0, z: 0, a: 0, h: 0, r1: 0 }; this.inFan = (t, r) => { const g = this.fn, dx = t.x - g.x, dz = t.z - g.z, d = Math.hypot(dx, dz); return d < g.r1 + r && Math.abs(angDiff(g.a, angOf(dx, dz))) < g.h + Math.min(1.5, r / Math.max(d, 0.5)) ? 1 : -1; };
    this.sg = { x: 0, z: 0, s: 0, c: 1, len: 1, hw: 1 }; this.inSeg = (t, r) => { const g = this.sg, dx = t.x - g.x, dz = t.z - g.z, f = dx * g.s + dz * g.c, d = Math.abs(dx * g.c - dz * g.s); return f > -r && f < g.len + r && d < g.hw + r ? 1 : -1; };
    this.charms = new Charms(G, this);
    this.reset(); G.bus.on('swing', (w) => this.volley(w)); G.bus.on('hit', (e) => this.onHit(e)); G.bus.on('finisher', ({ phase }) => { if (phase === 'start') this.clearFx(); });
  }
  reset() { this.clearFx(); this.charms.reset(); }
  clearFx() { for (const o of this.acts) o.off?.(); for (const w of this.waves) w.on = false; for (const k of ['marks', 'spikes', 'queue', 'acts', 'cold']) this[k].length = 0; this.bolts.list.length = 0; }

  // ———————————— 公用 ————————————
  /** 当前"一刀面板伤害"，招式都以它为基准 */
  get base() { const G = this.G; return G.stats.dmg * (1 + G.sword.len * 0.05); }
  /** 招式的尺寸单位：跟着这一站的个头走，剑越长越大一点 */
  get U() { const G = this.G, d = G.stage.def; return d.size * (0.72 + 0.34 * clamp(G.sword.len / d.len[1], 0, 1.6)); }
  /** 王那一下盖多远：整个画面 */
  get field() { const G = this.G; return Math.max(G.view.dist * 0.42, G.sword.reach * 1.15); }
  hurt(k, r) { return this.base * POW[r] * MUL[k]; }
  snd(name, gap = 0.05, o) { const now = this.G.time.now; if (now - (this.last[name] ?? -9) < gap && now >= (this.last[name] ?? 0)) return; this.last[name] = now; this.G.audio.play(name, o); }
  mark(kind, x, z, rot, sx, sz, life, c1, c2, o = {}) { if (this.marks.length > 70) this.marks.shift(); this.marks.push({ kind, x, z, rot, sx, sz, life, c1, c2, k: this.cur, t: -(o.delay ?? 0), y: o.y ?? 0.1, q: o.q ?? rand(10), a: o.a ?? 1, grow: o.grow }); }
  later(t, fn) { if (this.queue.length < 160) this.queue.push({ t, fn, k: this.cur }); }
  /** 一小段演出：{ t 起点(负数为延后), life, tick(o,dt), draw(o), end(o), off() 半路被收掉时怎么收场 } */
  act(o) { o.t ??= 0; o.k = this.cur; this.acts.push(o); return o; }
  /** 有红圈时自己的实心特效得让路 */
  hush(x, z, r = 0) { for (const d of this.warns) { const p = d.mesh.position, s = d.mesh.scale; if (dist2(x, z, p.x, p.z) < (Math.max(s.x, s.z) + r) ** 2) return 0.4; } return 1; }
  /** 对通过 test 的目标结算。o: { kind, dmg, hits, ang, x, z, knock, each(t) } */
  smite(test, o) {
    const T = this.G.enemies.targets; let n = 0;
    for (let i = T.length - 1; i >= 0; i--) {
      const t = T[i]; if (!t || !t.alive || o.hits?.has(t) || test(t, t.r) < 0) continue;
      o.hits?.add(t); const ang = o.ang ?? angOf(t.x - o.x, t.z - o.z); if (o.dmg > 0) this.G.combat.strike(t, { kind: o.kind, raw: o.dmg * (t.boss ? BOSS[o.kind] ?? 1 : 1), ang, dir: ang, sign: 1, knock: o.knock ?? 1 }); o.each?.(t, ang); n++;
    }
    return n;
  }
  /** 够格的物件也能斩断 */
  chop(test, x, z, r, dir, { max = 4, hits } = {}) { const W = this.G.world, tier = this.G.sword.tier; let n = 0; for (const p of W.near(x, z, r + 2)) { if (!p.alive || hits?.has(p) || p.def.tier > tier || test(p, p.r) < 0) continue; hits?.add(p); W.cutProp(p, dir ?? angOf(p.x - x, p.z - z), { kind: 'sweep', sign: 0, quiet: n > 0 }); if (++n >= max) break; } W.grass?.cut(x, z, r, test); }
  circle(x, z, r) { const c = this.ct; c.x = x; c.z = z; c.r = r; return this.inCircle; }
  fan(x, z, a, h, r1) { const c = this.fn; c.x = x; c.z = z; c.a = a; c.h = h; c.r1 = r1; return this.inFan; }
  seg(x, z, ang, len, hw) { const g = this.sg; g.x = x; g.z = z; g.s = Math.sin(ang); g.c = Math.cos(ang); g.len = len; g.hw = hw; return this.inSeg; }
  /** 王的一下：从 (x,z) 一圈漾开，扫到谁算谁，直到铺满全场 */
  ripple(x, z, life, o, F = this.field) { const hits = new Set(); this.act({ life, tick: (q) => { const r = F * ease.outQuad(Math.min(1, q.t / life)); this.smite(this.circle(x, z, r), { ...o, hits, x, z }); } }); this.chop(this.circle(x, z, F * 0.7), x, z, F * 0.7, undefined, { max: 14 }); this.G.view.shake(0.5); }
  /** 挑 n 个下手的：离得近的先来，尽量各打各的；不够分就全招呼最大的那个。far 为真时先挑剑够不着的 */
  prey(n, range, far = false, w = null) {
    const G = this.G, h = G.hero, R = G.sword.reach, L = []; for (const t of G.enemies.targets) { if (!t.alive || t.noAim) continue; const d = Math.hypot(t.x - h.x, t.z - h.z) - t.r; if (d > range) continue; L.push({ t, s: (far ? (d < R ? 100 + d : d) : d) + (t.boss ? 0.5 : 0) }); }
    L.sort((a, b) => a.s - b.s); const T = L.slice(0, n).map((q) => q.t); if (!T.length) { const a = w?.aim ?? h.aimAng; for (let i = 0; i < n; i++) { const b = a + (i - (n - 1) / 2) * 0.35, d = R * 0.8; T.push({ x: h.x + Math.sin(b) * d, z: h.z + Math.cos(b) * d, r: 0.5, h: 1, none: true }); } }
    const big = L.find((q) => q.t.boss)?.t; for (let i = 0; T.length < n; i++) T.push(big ?? T[i]); return T;
  }

  // ———————————— 出手 ————————————
  /** 这一刀归谁。大的先来，一下接一下，全在这一刀挥完之前打出去 */
  volley(w) {
    const G = this.G, s = w.seat; if (!s || G.game.state !== 'play') return;
    // 噬月：空着的座位也各来几下，比蹲着的最大那只小一号
    const R = shape(s.n); if (G.stats.rule.hungry) { const more = G.stats.rule.hungry * G.crew.seats.filter((q) => !q).length; for (let i = 0; i < more; i++) R.push(Math.max(0, R[0] - 1)); R.sort((a, b) => b - a); R.length = Math.min(R.length, 7); }
    const n = R.length, far = s.k === 'bolt', reach = G.sword.reach + (far ? 16 : 7) * G.stage.def.size, T = this.prey(n, reach, far, w), gap = Math.min(0.07, w.dur * 0.5 / n); G.crew.cheer(w.i);
    this.later(w.wind, () => this.tidy(s.k)); this.cur = s.k;
    R.forEach((r, i) => this.later(w.wind + (s.k === 'edge' ? 0.07 : 0.03) + i * gap, () => { if (!G.hero.alive) return; let t = T[i]; if (!t.none && !t.alive) t = this.prey(1, reach, far, w)[0]; this[r === 3 ? 'king' : s.k](r, t, i, n, w); }));
    if (s.k === 'frost') this.later(w.wind + w.dur + w.cool - 0.08, () => this.crack());
    this.cur = null;
  }
  /** 换了颜色：上一种没散干净的当场收掉 */
  tidy(k) {
    const old = (o) => o.k && o.k !== k; for (const w of this.waves) if (w.on && old(w)) w.on = false; if (k !== 'bolt') this.bolts.list = this.bolts.list.filter((b) => !b.mine); if (k !== 'frost') this.crack();
    this.acts = this.acts.filter((o) => { if (!old(o)) return true; o.off?.(true); return false; }); this.marks = this.marks.filter((o) => !old(o)); this.spikes = this.spikes.filter((o) => !old(o));
  }
  /** 从剑身中段出手的位置 */
  from() { const G = this.G, h = G.hero, a = G.sword.ang, d = G.sword.reach * 0.55; return { x: h.x + Math.sin(a) * d, z: h.z + Math.cos(a) * d }; }
  /** 王砸哪儿：自己和怪中间，这样两头都盖得住 */
  mid(t) { const h = this.G.hero; return { x: (h.x + t.x) / 2, z: (h.z + t.z) / 2 }; }
  king(r, t, i, n, w) { this.G.time.hitstop(0.05); this[KINGS[this.cur]](t, w); }

  // —— 撞飞：蓝史莱姆弹出去，撞上谁谁就成了炮弹，一路把后头的也撞倒
  slime(r, t, i) {
    const G = this.G, o = this.from(), a = angOf(t.x - o.x, t.z - o.z), R = 0.6 * this.U * WIDE[r], D = Math.hypot(t.x - o.x, t.z - o.z), life = clamp(D / (90 * G.stage.def.size ** 0.5), 0.03, 0.1);
    this.act({ life, draw: (q) => { const u = q.t / life; this.ball(o.x + (t.x - o.x) * u, o.z + (t.z - o.z) * u, R, a, 0, q.t); }, end: () => this.launch(t, a, R, this.hurt('slime', r), r) }); this.snd('bowl', 0.04, { x: o.x });
  }
  /** 把 t 当炮弹打出去；打不动的（老大、空地）就是史莱姆自己接着滚 */
  launch(t, a, R, dmg, r, path = 1) {
    const G = this.G, e = t.none || t.boss || !t.alive || t.def?.armor ? null : t, far = path ? G.sword.reach * 0.35 + (3.5 + r) * this.U : 7 * this.U, life = path ? 0.21 : 0.26, s = Math.sin(a), c = Math.cos(a), x0 = t.x, z0 = t.z, hits = new Set([e]), p = { x: x0, z: z0 }, spin = (r > 1 ? 1 : 2) * TAU, top = 0.5 * this.U + R * 0.8; let y = 0;
    if (e) { G.enemies.cancel(e); e.stun = Math.max(e.stun, 0.5); e.ang = a; e.flash = 1; }
    const fly = (u) => { const f = far * ease.outQuad(u); p.x = x0 + s * f; p.z = z0 + c * f; G.world.clampIn(p, 1); y = Math.sin(u * Math.PI) * top; }, land = (hit) => { if (!e?.alive) return; e.yOff = 0; e.tiltX = 0; if (hit) G.combat.strike(e, { kind: 'slime', raw: dmg, ang: a, dir: a, sign: 1, knock: 0.6 }); };
    if (path) { this.mark(K.ring, x0, z0, 0, R * 1.7, R * 1.7, 0.2, LT.slime, MD.slime, { y: 0.5, q: 0.62, grow: true }); G.view.shake(0.08 + r * 0.06); }
    this.act({ life, tick: (q) => { const u = Math.min(1, q.t / life); fly(u); if (e?.alive) { e.x = p.x; e.z = p.z; e.vx = e.vz = 0; e.yOff = y; e.tiltX = u * spin; }
      if (path && this.smite(this.circle(p.x, p.z, R), { kind: 'slime', dmg, hits, ang: a, knock: 2.6 + r })) G.view.shake(0.06 + r * 0.05); if (path) this.chop(this.circle(p.x, p.z, R), p.x, p.z, R, a, { max: 2, hits }); },
      draw: (q) => { const u = q.t / life, k = Math.max(R, e ? e.r : 0); this.glyph.add(K.comet, p.x - s * k * 1.7, 0.5 + y * 0.6, p.z - c * k * 1.7, a, k * 1.05 * (1 - u * 0.4), k * 2.7, 0, LT.slime, MD.slime, u > 0.7 ? (1 - u) / 0.3 : 1); if (!e) this.ball(p.x, p.z, R * (u > 0.75 ? (1 - u) / 0.25 : 1), a, y, q.t); }, end: () => land(true), off: land });
  }
  ball(x, z, R, a, y, t, crown) { const k = R / 0.55 * this.hush(x, z, R); this.G.arch.get('slime').dyn.push(M.compose(P.set(x, y, z), Q.setFromEuler(E.set(t * 26, a, 0)), S.setScalar(Math.max(0.01, k))), null, 0.1, MD.slime); }
  /** 王：戴冠的大史莱姆砸在怪堆里，全场的怪往外飞 */
  slimeKing(t) {
    const G = this.G, o = this.from(), { x, z } = this.mid(t), R = 2.6 * this.U, dmg = this.hurt('slime', 3) * 1.25, F = this.field * 1.25, a = angOf(x - o.x, z - o.z), slime = (px, py, pz, k, sq) => { k *= this.hush(px, pz, k); const y = py; G.arch.get('slime').dyn.push(M.compose(P.set(px, y, pz), Q.setFromEuler(E.set(0, a, 0)), S.set(k / Math.sqrt(sq), k * sq, k / Math.sqrt(sq))), null, 0.05, MD.slime); G.arch.get('kingcrown').dyn.push(M.compose(P.set(px, y + 0.82 * k * sq, pz), Q, S.setScalar(k * 0.62)), null, 0); };
    this.act({ life: 0.1, draw: (q) => { const u = q.t / 0.1; slime(o.x + (x - o.x) * u, (1 - u) * 1.5 + Math.sin(u * Math.PI) * 3 * this.U, o.z + (z - o.z) * u, R * (0.6 + 0.4 * u), 1.2); }, end: () => {
      this.act({ life: 0.28, draw: (q) => { const u = q.t / 0.28; slime(x, 0, z, R * (u > 0.7 ? Math.max(0.05, (1 - u) / 0.3) : 1), 1 - 0.45 * Math.cos(Math.min(1, u * 1.6) * Math.PI * 1.5) * (1 - u)); } });
      this.mark(K.ring, x, z, 0, F * 0.8, F * 0.8, 0.3, LT.slime, MD.slime, { q: 0.8, grow: true }); G.audio.play('slam', { x });
      let n = 0; this.ripple(x, z, 0.13, { kind: 'slime', dmg: 0, each: (e, b) => { if (e.boss || e.def?.armor || n++ > 13) G.combat.strike(e, { kind: 'slime', raw: dmg, ang: b, dir: b, sign: 1, knock: 3 }); else this.launch(e, b, 0.8 * this.U, dmg * 1.3, 3, 0); } }, F);
    } }); this.snd('bowl', 0.04, { x });
  }

  // —— 连斩：剑后头跟着一把把绿色的剑影，沿着同一道弧再砍一遍
  edge(r, t, i, n, w) {
    const G = this.G, h = G.hero, L = G.sword.shown * [1.04, 1.16, 1.32][r], R = G.sword.hand + L, W = [0.05, 0.065, 0.085][r], dir = Math.sign(w.to - w.from), dur = w.dur * (w.kind === 'spin' ? 0.94 : 0.85) - i * 0.02, pw = w.kind === 'spin' ? 1.8 : 2.4, hits = new Set(), dmg = this.hurt('edge', r); let a = w.from;
    this.act({ life: dur, tick: (o) => { const b = w.from + (w.to - w.from) * (1 - (1 - Math.min(1, o.t / dur)) ** pw); this.smite(this.fan(h.x, h.z, (a + b) / 2, Math.abs(b - a) / 2 + 0.05, R), { kind: 'edge', dmg, hits, x: h.x, z: h.z, knock: 0.6 }); a = b; },
      draw: (o) => { const u = o.t / dur, al = u > 0.75 ? (1 - u) / 0.25 : 1; this.shade(h.x, h.z, a, R * dir, W, Math.min(Math.abs(a - w.from) + 0.05, 1.15 + r * 0.25), al, i); } });
    this.snd('swing', 0.03, { len: L, pitch: 1.35 + i * 0.08 });
  }
  shade(x, z, a, R, W, tail, al, i = 0) { const h = this.G.hero; this.glyph.add(K.arc, x, h.y + 0.86 * h.scale + i * 0.03, z, a, R, Math.abs(R), this.G.sword.hand / Math.abs(R), LT.edge, MD.edge, al, tail + 10 * Math.round(W * 200)); }
  /** 王：三把巨剑影绕着自己转一整圈 */
  edgeKing(t, w) {
    const G = this.G, h = G.hero, R = Math.max(G.sword.reach * 1.55, this.field * 0.8), dir = Math.sign(w.to - w.from), hits = new Set(), dmg = this.hurt('edge', 3) * 1.65, life = 0.38; let a = 0;
    this.act({ life, tick: (o) => { const b = dir * TAU * 0.8 * ease.outQuad(Math.min(1, o.t / life)); for (let j = 0; j < 3; j++) this.smite(this.fan(h.x, h.z, w.aim + j * TAU / 3 + (a + b) / 2, Math.abs(b - a) / 2 + 0.05, R), { kind: 'edge', dmg, hits, x: h.x, z: h.z, knock: 1.6 }); a = b; },
      draw: (o) => { const u = o.t / life, al = u > 0.75 ? (1 - u) / 0.25 : 1; for (let j = 0; j < 3; j++) this.shade(h.x, h.z, w.aim + j * TAU / 3 + a, R * dir * (0.75 + 0.25 * ease.outBack(Math.min(1, u * 4))), 0.075, Math.min(Math.abs(a) + 0.05, 1.7), al, j); } });
    this.chop(this.circle(h.x, h.z, R), h.x, h.z, R, undefined, { max: 14 }); G.view.shake(0.45); G.audio.play('ult');
  }

  // —— 爆炸：黄色的一朵，一下一个圆
  boom(r, t, i) {
    const G = this.G, R = 1.75 * this.U * WIDE[r], sp = i && !t.none ? R * 0.35 : 0, x = t.x + rand(-sp, sp), z = t.z + rand(-sp, sp);
    this.toss('sporeling', this.from(), { x, z }, 0.1, 0.55 * this.U * WIDE[r] ** 0.6, () => { this.bang(x, z, R, STAY, r); this.smite(this.circle(x, z, R), { kind: 'boom', dmg: this.hurt('boom', r), x, z, knock: 1.8 }); this.chop(this.circle(x, z, R), x, z, R); });
  }
  bang(x, z, R, life, r) { const G = this.G; this.mark(K.burst, x, z, rand(TAU), R * 1.15, R * 1.15, life, MD.boom, AMBER, { y: 0.5, grow: true }); G.fx.burst(x, 0.8, z, { n: 5 + r * 3, colors: [0xfff6b0, 0xffd21f, 0xffb01f], speed: [6 * this.U, 12 * this.U], up: [3, 8], size: [0.22, 0.4 + r * 0.1], shape: SH.streak, life: [0.16, 0.28] }); G.view.shake(0.12 + r * 0.1); this.snd('explode', 0.04, { x, pitch: 1.1 - r * 0.14 }); }
  /** 王：一朵花罩住全场 */
  boomKing(t) {
    const { x, z } = this.mid(t), F = this.field; this.toss('sporeling', this.from(), { x, z }, 0.12, 2 * this.U, () => { this.mark(K.burst, x, z, rand(TAU), F * 1.1, F * 1.1, 0.3, MD.boom, AMBER, { y: 0.1, grow: true }); this.bang(x, z, F * 0.4, 0.3, 3); this.ripple(x, z, 0.14, { kind: 'boom', dmg: this.hurt('boom', 3) * 1.1, knock: 3 }); });
  }

  // —— 吸血：粉色的蝙蝠飞出去咬一口，叼回来剑就长一截
  blood(r, t, i) {
    const G = this.G, o = this.from(), k = 0.75 * this.U * WIDE[r] ** 0.85, side = (i % 2 ? 1 : -1) * 0.22, OUT = 0.12, BACK = 0.14; let x = o.x, z = o.z, a = 0, bit = false; const T = { x: t.x, z: t.z };
    const path = (p, q, u) => { const dx = q.x - p.x, dz = q.z - p.z, b = Math.sin(u * Math.PI) * side, nx = p.x + dx * u + dz * b, nz = p.z + dz * u - dx * b; if (dist2(nx, nz, x, z) > 1e-4) a = angOf(nx - x, nz - z); x = nx; z = nz; }, home = () => { if (bit) this.drain(r); };
    this.act({ life: OUT, tick: (q) => { if (!t.none && t.alive) { T.x = t.x; T.z = t.z; } path(o, T, Math.min(1, q.t / OUT)); }, draw: (q) => this.bat(x, z, a, k, q.t, 0), off: home, end: () => {
      const R = k * (1.5 + r * 0.3); bit = this.smite(this.circle(T.x, T.z, R), { kind: 'blood', dmg: this.hurt('blood', r), x, z, knock: 0.6 }) > 0; this.mark(K.bite, T.x, T.z, 0, R * 1.05, R * 1.05, 0.24, LT.blood, MD.blood, { y: 0.9 }); this.snd('bite', 0.04, { x });
      this.act({ life: BACK, tick: (q) => path(T, G.hero, Math.min(1, q.t / BACK)), draw: (q) => this.bat(x, z, a, k, q.t, bit ? 1 : 0), off: home, end: home });
    } }); this.snd('bat', 0.05, { x: o.x });
  }
  bat(x, z, a, k, t, drop) { const G = this.G, y = 1.2 * G.hero.scale, q = k * (0.5 + 0.5 * this.hush(x, z, k)); this.glyph.add(K.comet, x - Math.sin(a) * k * 1.5, y - 0.3, z - Math.cos(a) * k * 1.5, a, k * 0.5, k * 2, 0, LT.blood, MD.blood, 0.8); G.arch.get(Math.sin(t * 60) > 0 ? 'bat' : 'batdown').dyn.push(M.compose(P.set(x, y - q * 0.5, z), Q.setFromEuler(E.set(0.2, a, 0)), S.setScalar(q)), null, 0.05, PINK); if (drop) this.glyph.add(K.glow, x, y + 0.1, z, 0, k * 0.7, k * 0.7, 0, LT.blood, MD.blood); }
  drain(r) { const G = this.G; G.sword.give(G.crew.spareLen * [0.04, 0.11, 0.3, 0.6][r]); }
  /** 王：一只大蝙蝠贴着全场兜一圈，挨个咬过去 */
  bloodKing(t, w) {
    const G = this.G, h = G.hero, F = this.field, rr = Math.min(F * 0.62, G.sword.reach), life = 0.36, k = 3.2 * this.U, dmg = this.hurt('blood', 3) * 1.15, hits = new Set(), a0 = w.aim - 1.2, dir = Math.sign(w.to - w.from); let a = a0, bit = 0;
    const home = () => { if (bit) this.drain(3); }; this.act({ life, tick: (q) => { const b = a0 + dir * (TAU + 0.4) * Math.min(1, q.t / life); this.smite(this.fan(h.x, h.z, (a + b) / 2, Math.abs(b - a) / 2 + 0.05, F), { kind: 'blood', dmg, hits, x: h.x, z: h.z, knock: 1, each: (e) => { if (bit++ < 8) this.mark(K.bite, e.x, e.z, 0, 1.6 * this.U, 1.6 * this.U, 0.24, LT.blood, MD.blood, { y: 0.9 }); } }); a = b; },
      draw: (q) => { const x = h.x + Math.sin(a) * rr, z = h.z + Math.cos(a) * rr, y = 1.4 * h.scale, u = q.t / life, s = k * Math.min(1, u * 8, (1 - u) * 6) * this.hush(x, z, k); this.glyph.add(K.arc, h.x, y - 0.4, h.z, a, (rr + k * 0.4) * dir, rr + k * 0.4, Math.max(0.05, (rr - k * 0.4) / (rr + k * 0.4)), LT.blood, MD.blood, 0.9, Math.min(Math.abs(a - a0) + 0.05, 1.6)); G.arch.get(Math.sin(q.t * 44) > 0 ? 'bat' : 'batdown').dyn.push(M.compose(P.set(x, y, z), Q.setFromEuler(E.set(0.2, a + dir * Math.PI / 2, 0)), S.setScalar(Math.max(0.01, s))), null, 0.05, PINK); }, off: home, end: home });
    G.view.shake(0.35); G.audio.play('bat', { x: h.x }); this.chop(this.circle(h.x, h.z, F * 0.6), h.x, h.z, F * 0.6, undefined, { max: 10 });
  }

  // —— 石刺：从脚下一路顶过去的一道石脊
  rock(r, t, i, n, w) {
    const h = this.G.hero, a = t.boss || t.none || i >= 5 ? w.aim + (i - (n - 1) / 2) * 0.32 : angOf(t.x - h.x, t.z - h.z); this.ridge(a, 0.72 * this.U * WIDE[r] ** 0.8, this.G.sword.reach * (1.05 + r * 0.1) + 1.6 * this.U, this.hurt('rock', r)); this.snd('cutstone', 0.05, { big: r }); this.G.view.shake(0.08 + r * 0.08);
  }
  ridge(a, R, len, dmg, hits = new Set()) {
    const G = this.G, h = G.hero, d0 = h.scale * 1.2, m = clamp(Math.round((len - d0) / (R * 1.45)), 3, 8), sa = Math.sin(a), ca = Math.cos(a), x0 = h.x, z0 = h.z;
    this.mark(K.furrow, x0 + sa * (d0 + len) / 2, z0 + ca * (d0 + len) / 2, a, R * 0.95, (len - d0) / 2, STAY + 0.06, LT.rock, SOIL, { y: 0.07 });
    for (let j = 0; j < m; j++) { const f = d0 + (len - d0) * (j + 0.55) / m, x = x0 + sa * f, z = z0 + ca * f; this.later(j * 0.014, () => { if (G.world.outside(x, z)) return; if (this.spikes.length < 90) this.spikes.push({ x, z, a: a + (j % 2 ? 0.3 : -0.3), s: R * (0.66 + 0.4 * (j + 1) / m), t: 0, life: STAY, k: 'rock' }); this.smite(this.circle(x, z, R * 1.1), { kind: 'rock', dmg, hits, ang: a, x, z, knock: 1.3 }); this.chop(this.circle(x, z, R), x, z, R, a, { max: 2 }); }); }
  }
  /** 王：石脊往四面八方一齐顶出去 */
  rockKing(t, w) { const n = 9, hits = new Set(), F = this.field; for (let j = 0; j < n; j++) this.ridge(w.aim + j / n * TAU, 1.25 * this.U, F, this.hurt('rock', 3), hits); const h = this.G.hero; this.ripple(h.x, h.z, 0.16, { kind: 'rock', dmg: this.hurt('rock', 3) * 0.25, knock: 1.5 }); this.G.audio.play('slam', { x: h.x }); }

  // —— 落雷：一道粗电从天上劈下来，剑够不着的也打
  bolt(r, t) {
    const G = this.G, x = t.x, z = t.z, R = 0.95 * this.U * WIDE[r]; this.zap(x, z, this.U * (0.85 + r * 0.42), R * 1.5); this.snd('zap', 0.03, { x }); G.view.shake(0.06 + r * 0.08); this.smite(this.circle(x, z, R), { kind: 'bolt', dmg: this.hurt('bolt', r), x, z, knock: 0.5 });
  }
  zap(x, z, w, R) { this.bolts.add(x + rand(-1.2, 1.2) * this.U, 9 + this.G.view.dist * 0.3, z - 1, x, 0.3, z, w, 0.22); this.bolts.list.at(-1).mine = true; if (R) this.mark(K.spark, x, z, rand(TAU), R, R, STAY, LT.bolt, MD.bolt, { y: 0.3 }); }
  /** 王：满天都是雷，地上的电一直窜到场边 */
  boltKing(t, w) {
    const h = this.G.hero, F = this.field, U = this.U, T = this.prey(6, F * 1.2, false, w); T.forEach((q, j) => this.later(j * 0.022, () => this.zap(q.x, q.z, 1.5 * U, 2.2 * U))); this.mark(K.spark, h.x, h.z, rand(TAU), F, F, 0.3, LT.bolt, MD.bolt, { y: 0.1 }); this.ripple(h.x, h.z, 0.16, { kind: 'bolt', dmg: this.hurt('bolt', 3), knock: 1 }); this.G.audio.play('zap', { x: h.x });
  }

  // —— 冰冻：冻成冰块，剑再碰到、或者这一刀挥完，一齐碎掉，碎了伤到旁边的
  frost(r, t) { const R = 1.35 * this.U * WIDE[r], x = t.x, z = t.z; this.mark(K.snow, x, z, rand(TAU), R * 1.25, R * 1.25, STAY + 0.06, MD.frost, DK.frost, { y: 0.12 }); this.smite(this.circle(x, z, R), { kind: 'frost', dmg: this.hurt('frost', r) * 0.3, x, z, knock: 0.1, each: (e) => this.freeze(e, r) }); this.snd('freeze', 0.05, { x }); }
  freeze(e, r) { const c = this.cold.find((q) => q.e === e), dmg = this.hurt('frost', r); if (c) c.dmg += dmg * 0.8; else { this.cold.push({ e, dmg, r }); if (!e.boss && e.alive) { e.frozenT = 9; e.stun = Math.max(e.stun, 0.6); e.iceT = 0; if (e.warn) this.G.enemies.cancel(e); } } }
  /** 碎冰 */
  crack(only) {
    const L = only ? this.cold.filter((q) => q.e === only) : this.cold; if (!L.length) return; this.cold = only ? this.cold.filter((q) => q.e !== only) : []; const G = this.G; let n = 0;
    for (const { e, dmg, r } of L) { e.frozenT = 0; if (!e.alive) continue; const x = e.x, z = e.z, R = 1.2 * this.U * WIDE[r] ** 0.4; if (n++ < 9) { G.fx.burst(x, e.h * 0.5, z, { n: 6, colors: [0xffffff, 0xc4f2ff, 0x7fd4ff], speed: [5, 12], up: [2, 7], size: [0.24, 0.5], shape: SH.shard, g: 18, life: [0.12, 0.22] }); this.snd('shatter', 0.03, { x }); } const ang = angOf(x - G.hero.x, z - G.hero.z); this.smite((t, q) => (t === e || (e.boss && t.boss) ? -1 : this.circle(x, z, R)(t, q)), { kind: 'shatter', dmg: dmg * 0.5, x, z, knock: 1 }); if (e.alive) G.combat.strike(e, { kind: 'shatter', raw: dmg, ang, dir: ang, sign: 1, knock: 1 }); }
  }
  /** 王：脚下长出一朵大雪花，全场冻住 */
  frostKing() { const h = this.G.hero, F = this.field; this.mark(K.snow, h.x, h.z, this.G.view.yaw ?? 0, F, F, 0.36, MD.frost, DK.frost, { y: 0.1, a: 0.8 }); this.ripple(h.x, h.z, 0.16, { kind: 'frost', dmg: this.hurt('frost', 3) * 0.3, knock: 0.1, each: (e) => this.freeze(e, 3) }); this.G.audio.play('freeze', { x: h.x }); }
  onHit({ t, hit, res }) { if (t.frozenT > 0 && !res.blocked && !hit.raw) this.crack(t); }

  // —— 点火：火苗扑过去，点着了一直烧到死
  fire(r, t) {
    const R = 1.25 * this.U * WIDE[r], G = this.G; this.toss('flame', this.from(), t, 0.1, 0.8 * this.U * WIDE[r] ** 0.6, () => { const x = t.x, z = t.z, n = 3 + r * 2; this.smite(this.circle(x, z, R), { kind: 'fire', dmg: this.hurt('fire', r) * 0.6, x, z, knock: 0.6, each: (e) => this.ignite(e, this.hurt('fire', r)) }); this.mark(K.glow, x, z, 0, R * 1.35, R * 1.35, STAY, LT.fire, MD.fire); this.snd('burn', 0.05, { x });
      this.act({ life: STAY, draw: (q) => { const u = q.t / STAY, k = R * Math.min(1, u * 7) * (u > 0.6 ? (1 - u) / 0.4 : 1); this.flame(x, z, k * 1.15, q.t * 30, 1.3); for (let i = 0; i < n; i++) { const a = i / n * TAU + x; this.flame(x + Math.sin(a) * R * 0.62, z + Math.cos(a) * R * 0.62, k * 0.72, q.t * 26 + i * 2, 1); } } }); });
  }
  ignite(e, dps) { if (e.boss) dps *= SEAR; if (!(e.burnT > 0)) this.snd('burn', 0.1, { x: e.x }); e.burn = Math.max(e.burn ?? 0, dps); e.burnT = 9; }
  flame(x, z, k, ph, tall) { k *= this.hush(x, z, k); if (k < 0.02) return; const f = Math.sin(ph) * 0.16 + Math.sin(ph * 1.7) * 0.1; Q.setFromEuler(E.set(0, 0, f * 0.8)); this.G.arch.get('flame').dyn.push(M.compose(P.set(x, 0, z), Q, S.set(k * (1 - f), k * (1.45 + f * 1.8) * tall, k * (1 - f))), null, 0, HOT); }
  /** 王：一圈火墙从脚下推到场边 */
  fireKing() {
    const G = this.G, h = G.hero, x = h.x, z = h.z, F = this.field, life = 0.34, n = 22; this.ripple(x, z, life * 0.8, { kind: 'fire', dmg: this.hurt('fire', 3) * 0.75, knock: 1, each: (e) => this.ignite(e, this.hurt('fire', 3) * 0.5) }); G.audio.play('explode', { x, pitch: 0.7 });
    this.act({ life, draw: (q) => { const u = q.t / life, r = F * 0.94 * ease.outQuad(Math.min(1, u * 1.25)), k = 1.9 * this.U * Math.min(1, u * 8) * (u > 0.7 ? (1 - u) / 0.3 : 1); this.glyph.add(K.ring, x, 0.1, z, 0, r * 1.03, r * 1.03, u, AMBER, MD.fire, 1, 0.8); for (let i = 0; i < n; i++) { const a = i / n * TAU + 0.1; this.flame(x + Math.sin(a) * r, z + Math.cos(a) * r, k * (i % 2 ? 0.8 : 1.1), q.t * 26 + i * 2, 1.2); } } });
  }

  // —— 剑气：青色的月牙，一路切过去
  wave(r, t, i, n, w) { const h = this.G.hero, L = this.G.sword.shown; this.moon(t.none || t.boss ? w.aim + (i - (n - 1) / 2) * 0.24 : angOf(t.x - h.x, t.z - h.z), (0.8 * this.U + L * 0.11) * WIDE[r] ** 0.85, this.G.sword.hand + L * 0.35, this.G.sword.reach * 0.75 + 4 * this.U, this.hurt('wave', r)); this.snd('wave', 0.04, { x: h.x }); }
  moon(a, hw, r0, far, dmg, hits, solo = false) { const q = this.waves.find((o) => !o.on), h = this.G.hero; if (!q) return; Object.assign(q, { on: true, k: 'wave', solo, t: 0, a, s: Math.sin(a), c: Math.cos(a), hw0: hw, hw: hw * 0.7, sag: hw * 0.74, th: 0.5 + hw * 0.4, x: h.x + Math.sin(a) * r0, z: h.z + Math.cos(a) * r0, life: STAY, spd: far / STAY, dmg }); q.hits = hits ?? new Set(); }
  waveTick(w, dt) {
    const G = this.G; w.t += dt; if (w.t >= w.life) { w.on = false; return; } const k = w.t / w.life, st = w.spd * (1.35 - 0.7 * k) * dt; w.x += w.s * st; w.z += w.c * st; w.hw = w.hw0 * (0.7 + 0.38 * ease.outCubic(Math.min(1, w.t / 0.12))); w.sag = w.hw * 0.74; w.th = 0.5 + w.hw * 0.38 + st;
    this.smite(w.test, { kind: 'wave', dmg: w.dmg, hits: w.hits, ang: w.a, knock: 0.7 }); this.chop(w.test, w.x - w.s * w.sag * 0.5, w.z - w.c * w.sag * 0.5, w.hw + 1, w.a, { hits: w.hits, max: 3 }); if (G.shots.list.length) G.shots.cut(w.test);
  }
  /** 王：三道大月牙朝三面推到场边 */
  waveKing(t, w) { const F = this.field, hits = new Set(), h = this.G.hero; for (let j = 0; j < 3; j++) this.moon(w.aim + j * TAU / 3, F * 0.42, F * 0.36, F * 0.8, this.hurt('wave', 3), hits, true); this.ripple(h.x, h.z, STAY, { kind: 'wave', dmg: this.hurt('wave', 3) * 0.5, knock: 1.4 }); this.G.audio.play('wave', { x: h.x }); }

  /** 从 o 抛到 to，落地 land() */
  toss(arch, o, to, life, k, land) { const D = Math.hypot(to.x - o.x, to.z - o.z), G = this.G; this.act({ life, draw: (q) => { const u = clamp(q.t / life, 0, 1), y = 1.1 * G.hero.scale * (1 - u) + 0.5 + Math.sin(u * Math.PI) * (0.6 + D * 0.12); G.arch.get(arch).dyn.push(M.compose(P.set(o.x + (to.x - o.x) * u, y, o.z + (to.z - o.z) * u), Q.setFromEuler(E.set(q.t * 20, angOf(to.x - o.x, to.z - o.z), 0)), S.setScalar(k)), null, 0.15); }, end: land }); }

  // ———————————— 每帧 ————————————
  update(dt) {
    const G = this.G; for (let i = this.queue.length - 1; i >= 0; i--) { const q = this.queue[i]; if (q && (q.t -= dt) <= 0) { this.queue.splice(this.queue.indexOf(q), 1); this.cur = q.k; q.fn(); } }
    for (const o of [...this.acts]) { if (!this.acts.includes(o)) continue; this.cur = o.k; o.t += dt; if (o.t >= 0) o.tick?.(o, dt); if (o.t >= o.life) { const j = this.acts.indexOf(o); if (j >= 0) this.acts.splice(j, 1); o.end?.(o); } } this.cur = null;
    for (const w of this.waves) if (w.on) this.waveTick(w, dt); for (const L of [this.marks, this.spikes]) for (let i = L.length - 1; i >= 0; i--) if ((L[i].t += dt) >= L[i].life) L.splice(i, 1);
    this.bolts.update(dt); for (const q of this.cold) if (q.e.frozenT > 0) q.e.iceT = (q.e.iceT ?? 0) + dt;
    this.charms.update(dt);
    // 老大身上的火
    const b = G.director.boss; if (b?.alive && !b.dying) for (const p of b.parts) if (p.burnT > 0) { p.burnT -= dt; p.burnK = (p.burnK ?? 0) - dt; if (p.burnK <= 0) { p.burnK = 0.4; G.combat.strike(p, { kind: 'dot', raw: p.burn * 0.4, ang: 0, dir: 0, knock: 0 }); } }
  }
  render() {
    const G = this.G, A = G.arch, g = this.glyph; g.begin(); this.warns.length = 0; for (const d of G.fx.decals.live) if (d.kind !== 'ring' && d.kind !== 'spot') this.warns.push(d);
    for (const m of this.marks) { if (m.t < 0) continue; const t = m.t / m.life, k = m.grow ? 0.45 + 0.55 * ease.outExpo(Math.min(1, t * 1.6)) : 1; g.add(m.kind, m.x, m.y, m.z, m.rot, m.sx * k, m.sz * k, t, m.c1, m.c2, m.kind === K.glow ? m.a * (1 - t) : m.a, m.q); }
    const sd = Math.floor(G.time.now * 14) % 61; for (const w of this.waves) { if (!w.on) continue; const t = w.t / w.life, d = w.hw * 0.42, al = t > 0.7 ? (1 - t) / 0.3 : 1; if (!w.solo) g.add(K.moon, w.x - w.s * d * 2, 0.8, w.z - w.c * d * 2, w.a, w.hw * 0.84, d * 0.84, sd, MD.wave, DK.wave, al * 0.4, 0.66); g.add(K.moon, w.x - w.s * d, 0.95, w.z - w.c * d, w.a, w.hw * 1.02, d, sd, LT.wave, MD.wave, al, 0.76); }
    for (const o of this.acts) if (o.t >= 0) o.draw?.(o);
    this.charms.render(); g.end();
    if (this.spikes.length) { const b = A.get('qspike').dyn; for (const p of this.spikes) { if (p.t < 0) continue; const t = p.t / p.life, k = t < 0.18 ? ease.outBack(t / 0.18) : t > 0.6 ? 1 - ((t - 0.6) / 0.4) ** 2 : 1, s = p.s * this.hush(p.x, p.z); b.push(M.compose(P.set(p.x, 0, p.z), Q.setFromEuler(E.set(0, p.a, 0)), S.set(s, Math.max(0.01, s * k), s)), null, t < 0.12 ? 0.6 : 0); } }
    for (const e of G.enemies.list) if (e.frozenT > 0) { const k = ease.outBack(Math.min(1, (e.iceT ?? 0) / 0.1)), q = this.hush(e.x, e.z), r = Math.max(0.6, e.r * 1.25) * (0.6 + 0.4 * q); Q.setFromEuler(E.set(0, e.ang + 0.5, 0)); this.ice.push(M.compose(P.set(e.x, 0, e.z), Q, S.set(r * k, (e.h * 1.12 + 0.25) * k, r * k))); A.get('icecage').dyn.push(M.compose(P, Q, S.set(r, r * k, r)), null, 0); }
    this.ice.end(); this.bolts.render(G.view.camera, G.fx.sizeK());
  }
}
