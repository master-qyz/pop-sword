// 停：一段打完，世界定住，拿剑当尺子在地上划一条线，一剑穿过去，线上的怪全串上剑。规则见 docs/V3.md 第 2 节。
// in 怪从天上砸下来 → aim 划线（不限时）→ stab 穿 → 回到打。全程用真实时间；坐标以盘心 (cx, cz) 为原点。
import * as THREE from 'three';
import { KINDS, KIND_OF, KIND_IDS, FOOD } from '../content/kinds.js';
import { BOARD_N, boardSize, kindsOf } from '../content/islands.js';
import { bigsOf } from '../content/bigs.js';
import { deal, crossed, gap } from './board.js';
import { skewer } from './stack.js';
import { KC } from './crew.js';
import { merge, box } from '../render/geo.js';
import { angOf, clamp, clamp01, ease, pick, rand } from '../core/util.js';

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), C = new THREE.Color();
const WHITE = new THREE.Color(1, 1, 1), INK = new THREE.Color(0x1d1238), RED = new THREE.Color(0xff3b4e), DULL = new THREE.Color(0.62, 0.6, 0.7), LINE = new THREE.Color(0xfff3b0);
const IN = 0.8;           // 从天上砸下来到定住
const HOLD = 0.45;        // 刚定住多久内不认"穿"，免得狂点闪避时误触
const GRAB = 46;          // 手指离剑柄、剑尖多少像素内算抓住

export class Pick {
  constructor(G) {
    this.G = G; this.on = false; this.dim = 0; this.list = []; this.phase = null;
    G.arch.define('bar', () => merge([{ g: box(1, 0.03, 1), c: 0xffffff, p: [0, 0, 0.5] }]), { max: 40, shadow: false, outline: false });
  }

  /** 定住。o: { n 几只, boss 老大半血那次, big 这次有没有大家伙 } */
  start(o = {}) {
    const G = this.G, def = G.stage.def, h = G.hero, sw = G.sword, st = G.stats, tall = innerHeight > innerWidth * 1.05, b = o.boss ?? null;
    if (st.perPick) sw.give(st.perPick * (def.len[1] - def.len[0]) / 3); // 节节高
    const { w, d } = boardSize(def.depth, tall), R = b ? b.lying : 0, c = b ? { x: b.x, z: b.z + R * 0.75 + d } : { x: h.x, z: h.z }; // 老大趴在盘子上沿，小怪落在它跟前：一条线从下往上，穿过小怪捅进它肚子
    G.world.clampIn(c, Math.max(w, d) + 1.5);
    Object.assign(this, { on: true, phase: 'in', t: 0, tall, w, d, cx: c.x, cz: c.z, r: def.r, rr: def.r * (1 + st.lineWide), forks: st.fork ? [-st.fork / 2, st.fork / 2] : [0], boss: b, res: null, hot: [], mode: null, over: 0, short: null, skip: false, moved: false, tries: 0, big: null, body: null, bossHit: false, T: 0 });
    this.L = sw.len * st.lineLen; const fixed = [];
    if (b) { this.body = { x: b.x - c.x, z: b.z - c.z, r: R * 0.9 }; fixed.push(this.body); }
    if (o.big) { const list = bigsOf(def.id).filter((q) => !G.run.bigs.includes(q.id)); if (list.length) { this.big = this.placeBig(pick(list), def); fixed.push(this.big); } }
    // 盘上来谁：剑上有的常来，好接着养；当地的也常来；再混一两种外地的
    const mine = G.crew.kinds, own = kindsOf(def), bag = KIND_IDS.map((k) => [k, (mine.includes(k) ? 2.4 : 0) + (own.includes(k) ? 1.5 : 0)]).filter((q) => q[1]); for (let i = 0; i < 2; i++) { const k = pick(KIND_IDS); if (!bag.some((q) => q[0] === k)) bag.push([k, 0.9]); }
    const D = deal({ rnd: Math.random, n: o.n ?? BOARD_N, w, d, r: this.r, rr: this.rr, hues: def.hues, L: this.L, seats: G.crew.seats, rule: st.rule, bag, fixed, shape: o.shape });
    this.deal = D; this.list = D.list.map((q, i) => { const local = def.table.find((e) => KIND_OF[e.id] === q.k), id = local?.id ?? FOOD[q.k], e = G.crew.dummy(id); e.scale = this.r * 0.8 / Math.max(0.4, e.def.r); e.x = this.cx + q.x; e.z = this.cz + q.z; e.ang = rand(-0.5, 0.5); return { x: q.x, z: q.z, k: q.k, id, e, r: null, wait: 0.05 + i * 0.045 + rand(0.05), hot: false, pop: 0, gone: false }; });
    for (const q of this.list) q.r = this.rr;
    const L = b ? this.toward() : D.def; this.q = this.settle({ x: L.x, z: L.z, a: L.a }); this.frameCam(); this.aim();
    sw.swing = null; sw.queue = 0; h.dash = null; h.vx = h.vz = 0; h.frozen = true; this.from = { x: h.x, z: h.z, a: sw.ang };
    G.shots.clear(); G.game.setState('pick'); G.audio.play('soul'); G.bus.emit('pick', { phase: 'in', boss: !!b });
  }
  /** 大家伙站在盘边上，够得着的线不会太顺路 */
  placeBig(def, st) { const [l0, l1] = st.len, need = Math.round((l0 + (l1 - l0) * 0.66) * this.G.stats.bigK * 10) / 10, r = this.r * 1.5, sx = Math.random() < 0.5 ? -1 : 1; return { def, need, r, x: sx * (this.w - r * 0.2), z: -this.d + r * 0.6, ok: this.G.sword.len >= need, hot: false }; }
  /** 老大趴着时的默认线：从下往上捅进它，路上顺手带的少（最好的留给玩家自己找） */
  toward() { const B = this.body, out = []; for (let i = -4; i <= 4; i++) { const x = i / 4 * this.w * 0.7, a = angOf(B.x * 0.6 + x * 0.4 - x, B.z - B.r * 0.6 - this.d), e = { x: B.x * 0.6 + x * 0.4, z: B.z + B.r * 0.75 }, q = { x: e.x - Math.sin(a) * this.L, z: e.z - Math.cos(a) * this.L, a }; out.push({ ...q, n: crossed(this.list, q.x, q.z, a, this.L, this.rr).length }); } out.sort((p, q) => p.n - q.n); return out.find((q) => q.n > 0) ?? out[0]; }
  /** 剑有富余就把剑柄往后挪一点，别让勇者踩在头一只身上 */
  settle(q) { const want = this.ids(q); for (let b = this.r * 1.3; b > 0; b -= 0.15) { const o = { a: q.a, x: q.x - Math.sin(q.a) * b, z: q.z - Math.cos(q.a) * b }; if (this.ids(o) === want) return o; } return q; }
  ids(q) { return this.under(q).map((o) => this.list.indexOf(o)).sort().join(); }
  /** 线（光剑是两条）压到谁，由近到远 */
  under(q) { if (this.forks.length === 1) return crossed(this.list, q.x, q.z, q.a, this.L, this.rr); const S = new Set(); for (const f of this.forks) for (const o of crossed(this.list, q.x, q.z, q.a + f, this.L, this.rr)) S.add(o); return [...S].sort((a, b) => Math.hypot(a.x - q.x, a.z - q.z) - Math.hypot(b.x - q.x, b.z - q.z)); }
  /** 线碰没碰到 o（大家伙、老大） */
  touch(o) { const q = this.q; return this.forks.some((f) => gap(o, q.x, q.z, q.a + f, this.L, this.r) <= 0); }
  /** 镜头按盘面定死：剑长了，看着就是更长 */
  frameCam() {
    const G = this.G, asp = G.view.camera.aspect, k = Math.tan(G.view.camera.fov * Math.PI / 360), m = this.r + 0.8, pitch = 1.1, b = this.boss ? 1.22 : 1;
    const D = Math.max((this.w + m) / (k * asp * 0.93), (this.d + m) * Math.sin(pitch) / (k * (this.tall ? 0.72 : 0.68))) * b;
    this.D = D; G.view.override = { x: this.cx, y: 0, z: this.cz + D * k * (this.tall ? 0.12 : 0.2) - (this.boss ? this.d * 0.42 : 0), dist: D, pitch, yaw: 0, k: 7 };
  }

  // ———————————— 划线 ————————————
  /** 屏幕上的一点 → 盘面坐标 */
  at(px, py) { const p = this.G.input.groundPoint(px, py, 0.05); return p ? { x: p.x - this.cx, z: p.z - this.cz } : null; }
  scr(x, z, y = 0.05) { return this.G.view.toScreen(this.cx + x, y, this.cz + z, {}); }
  get tip() { const q = this.q; return { x: q.x + Math.sin(q.a) * this.L, z: q.z + Math.cos(q.a) * this.L }; }
  down(px, py) {
    if (this.phase === 'stab') { this.skip = true; return; } if (this.phase !== 'aim') return;
    const p = this.at(px, py); if (!p) return; const q = this.q, near = (o) => { const s = this.scr(o.x, o.z); return Math.hypot(s.x - px, s.y - py); }, k = clamp((this.G.ui.u ?? 16) / 16, 1, 1.5);
    const back = { x: q.x - Math.sin(q.a) * this.G.sword.hand * 0.6, z: q.z - Math.cos(q.a) * this.G.sword.hand * 0.6 };
    if (near(this.tip) < GRAB * k) this.mode = { id: 'turn' };
    else if (Math.min(near(back), near(q)) < GRAB * k) this.mode = { id: 'move', x: q.x - p.x, z: q.z - p.z };
    else { this.mode = { id: 'new', x: p.x, z: p.z }; q.x = p.x; q.z = p.z; }
    this.moved = true; this.tries++; this.keep(); this.aim(); this.G.audio.play('hover');
  }
  drag(px, py) {
    const m = this.mode; if (!m || this.phase !== 'aim') return; const p = this.at(px, py), q = this.q; if (!p) return; this.over = 0;
    if (m.id === 'move') { q.x = p.x + m.x; q.z = p.z + m.z; }
    else { const dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz); if (d > 0.3 * this.r) q.a = angOf(dx, dz); this.over = Math.max(0, d - this.L); }
    this.keep(); this.aim();
  }
  up() { this.mode = null; this.over = 0; }
  keep() { const q = this.q, m = this.r * 2; q.x = clamp(q.x, -this.w - m, this.w + m); q.z = clamp(q.z, -this.d - m, this.d + m); }
  /** 手柄、键盘：左摇杆挪剑柄，右摇杆（Q / E）转方向 */
  nudge(real) {
    const I = this.G.input, m = I.move, q = this.q, v = this.w * 0.9 * real; let ch = false; if (this.mode) return;
    if (m.x || m.z) { q.x += m.x * v; q.z += m.z * v; ch = true; } if (I.mode === 'pad' && I.aim !== null) { q.a = I.aim; ch = true; }
    const t = (I.keys.has('turnL') ? 1 : 0) - (I.keys.has('turnR') ? 1 : 0); if (t) { q.a += t * 1.5 * real; ch = true; }
    if (ch) { this.moved = true; this.keep(); this.aim(); }
  }
  /** 线变了：重新算压到谁、穿完剑上变成什么样 */
  aim() {
    const G = this.G, q = this.q, was = this.key, on = this.under(q); this.hot = on; for (const o of this.list) { const h = on.includes(o); if (h && !o.hot) { o.pop = 1; o.e.sqV = -7; } o.hot = h; }
    if (this.big) this.big.hot = this.touch(this.big); if (this.body) this.bossHit = this.touch(this.body);
    this.res = skewer(G.crew.seats, on, G.stats.rule); this.key = on.map((o) => this.list.indexOf(o)).join() + (this.big?.hot ?? '') + this.bossHit;
    // 再长一点就够得着的下一只
    let best = null; const s = Math.sin(q.a), c = Math.cos(q.a); for (const o of this.list) { if (o.hot) continue; const dx = o.x - q.x, dz = o.z - q.z, f = dx * s + dz * c, side = Math.abs(dx * c - dz * s); if (side > o.r) continue; const e = f - Math.sqrt(o.r * o.r - side * side) - this.L; if (e > 0 && e < this.L * 0.22 && (!best || e < best.e)) best = { o, e }; } this.short = best;
    if (this.key !== was && this.phase === 'aim') { G.audio.play('link', { n: on.length }); G.bus.emit('pickline', this.res); }
  }
  /** 老大会掉多少血 */
  get bleed() { return this.bossHit ? 0.08 + 0.04 * this.hot.length : 0; }

  // ———————————— 每帧 ————————————
  go() { if (this.phase !== 'aim' || this.t < HOLD || (!this.hot.length && !this.bossHit)) { if (this.phase === 'aim' && this.t >= HOLD) this.G.audio.play('deny'); return; } this.up(); this.phase = 'stab'; this.t = 0; this.n = 0; this.done = false; this.gapT = Math.min(0.12, 0.62 / Math.max(1, this.hot.length)); this.G.audio.play('thrust', { len: 9 }); this.G.bus.emit('pick', { phase: 'stab', res: this.res }); }
  frame(real) {
    const G = this.G, I = G.input, h = G.hero, sw = G.sword, q = this.q; this.t += real; this.T += real;
    for (const o of this.list) { const e = o.e; e.t += real; o.pop = Math.max(0, o.pop - real * 4); e.sqV += ((1 - e.squash) * 320 - e.sqV * 14) * Math.min(real, 0.03); e.squash += e.sqV * Math.min(real, 0.03); }
    if (this.phase === 'in') {
      const p = clamp01(this.t / IN); this.dim = ease.inOutCubic(clamp01((this.t - 0.25) / 0.45));
      for (const o of this.list) { const u = (this.t - o.wait) / 0.32; o.y = u < 1 ? 9 * this.r * (1 - Math.max(0, u) ** 2) : 0; o.off = u < 0; if (u >= 1 && !o.down) { o.down = true; o.e.squash = 0.5; G.fx.dust(o.e.x, 0.1, o.e.z, 4, o.r * 0.6); G.audio.play('plop', { x: o.e.x }); } }
      this.pose(ease.inOutCubic(clamp01((this.t - 0.3) / 0.45))); if (p >= 1) { this.phase = 'aim'; this.t = 0; I.flush(); G.bus.emit('pick', { phase: 'aim' }); }
    } else if (this.phase === 'aim') {
      this.nudge(real); if (I.pressed('dash') || I.pressed('go')) this.go(); this.pose(1); sw.overrideLen = this.L;
    } else if (this.phase === 'stab') this.stab(real);
    sw.update(real); h.animate(real); G.crew.update(real);
    return q;
  }
  /** 勇者站到剑柄后头，剑指着线的方向。k 0..1 是从原地挪过去的过程 */
  pose(k) { const G = this.G, h = G.hero, sw = G.sword, q = this.q, H = sw.hand, x = this.cx + q.x - Math.sin(q.a) * H, z = this.cz + q.z - Math.cos(q.a) * H; h.x = this.from.x + (x - this.from.x) * k; h.z = this.from.z + (z - this.from.z) * k; h.y = k < 1 ? Math.sin(k * Math.PI) * 1.5 * h.scale : 0; h.face = h.aimAng = q.a; h.speedNow = 0; sw.forced = { ang: q.a, pitch: 0, y: 0.55 * h.scale }; }
  stab(real) {
    const G = this.G, sw = G.sword, h = G.hero, q = this.q, N = this.hot.length, t = this.t; if (this.skip) this.t += real * 1.6;
    this.pose(1); const t0 = 0.15, t1 = t0 + 0.1; sw.overrideLen = t < t0 ? this.L * (1 - 0.72 * ease.outQuad(t / t0)) : this.L;
    if (t >= t0 && !this.shot) { this.shot = true; sw.shown = this.L * 0.7; sw.vel = this.L * 14; sw.flash = 1; G.view.shake(0.3); G.view.push(q.a, 0.8 * this.r); }
    while (this.n < N && t >= t1 + this.n * this.gapT) { // 一只一只穿过去，一声比一声高
      const o = this.hot[this.n++]; o.pop = 1.4; o.stuck = true; o.e.squash = 0.55; G.audio.play('skewer', { x: o.e.x, lv: 1, n: this.n }); G.view.shake(0.16); G.fx.spark(o.e.x, 0.8 * this.r, o.e.z, q.a, KINDS[o.k].light, 5); G.fx.ring(o.e.x, o.e.z, o.r * 1.7, { color: KINDS[o.k].color, life: 0.3 });
    }
    const t2 = t1 + N * this.gapT + 0.12;
    if (t >= t2 && !this.done) { // 滑进座位，该抱团的抱团
      this.done = true; const R = this.res, jump = this.hot.map((o) => ({ k: o.k, x: o.e.x, y: 0.7 * h.scale, z: o.e.z })); for (const o of this.hot) o.gone = true;
      G.crew.set(R.seats, jump); if (R.spare) sw.give(R.spare * G.crew.spareLen); G.run.skewers += N; if (R.ate) { G.run.ate = (G.run.ate ?? 0) + R.ate; if (G.run.ate % 3 === 0) G.hero.heal(1); } G.audio.play('merge', { lv: Math.min(4, 1 + Math.max(0, ...R.diff.map((d) => (d.to >= 27 ? 3 : d.to >= 9 ? 2 : d.to >= 3 ? 1 : 0)))) });
      if (this.big?.hot && this.big.ok) this.pull(); if (this.bossHit) { this.boss.bleed(this.bleed); G.view.shake(0.8); }
      G.bus.emit('skewer', { res: R, n: N });
    }
    this.dim = 1 - clamp01((t - t2 - 0.3) / 0.25); if (t >= t2 + 0.55) this.end();
  }
  /** 连根拔起 */
  pull() { const G = this.G, b = this.big; b.gone = true; G.run.bigs.push(b.def.id); G.game.refreshStats(); G.audio.play('landmark'); G.fx.stars(this.cx + b.x, 2, this.cz + b.z, 24); G.bus.emit('big', b.def); }
  end() {
    const G = this.G, h = G.hero, sw = G.sword, R = this.res; this.on = false; this.phase = null; this.dim = 0; this.shot = false; h.y = 0; h.frozen = false; h.iframe = 1.1; sw.forced = null; sw.overrideLen = null; G.view.override = null;
    // 这次变了的那一刀先挥
    const d = R.diff.filter((q) => q.k).sort((a, b) => (b.to - b.from) - (a.to - a.from))[0]; sw.seq = d ? d.i : sw.seq; sw.swing = null; sw.cool = 0;
    // 没被串走的扑上来
    const left = []; for (const o of this.list) if (!o.gone) { const e = G.enemies.spawn(o.id, o.e.x, o.e.z, { instant: true }); e.ang = o.e.ang; e.cd = rand(0.5, 1.4); e.left = true; left.push(e); }
    this.list = []; G.input.flush(); G.game.setState('play'); G.director.picked(left, this); h.takeAim(); sw.tryAttack(); G.bus.emit('pick', { phase: 'end', left: left.length, sec: this.T });
  }
  abort() { if (!this.on) return; const G = this.G; this.on = false; this.phase = null; this.dim = 0; this.list = []; G.sword.forced = null; G.sword.overrideLen = null; G.hero.frozen = false; G.hero.y = 0; G.view.override = null; }

  // ———————————— 画 ————————————
  render() {
    if (!this.on) return; const G = this.G, A = G.arch, t = G.time.real, disc = A.get('disc').dyn, ring = A.get('kring').dyn, bar = A.get('bar').dyn, q = this.q, show = this.phase !== 'in';
    for (const o of this.list) {
      if (o.gone || o.off) continue; const e = o.e, hot = o.hot && show, r = this.r * (1 + o.pop * 0.12);
      if (o.y <= 0 || this.phase !== 'in') { disc.push(M.compose(P.set(e.x, 0.03, e.z), Q.identity(), S.set(r, 1, r)), null, hot ? 0.18 : 0, hot ? KC[o.k] : C.copy(KC[o.k]).multiplyScalar(0.5)); ring.push(M.compose(P.set(e.x, 0.07, e.z), Q.identity(), S.set(r, 1, r)), null, hot ? 0.8 : 0, hot ? WHITE : INK); }
      e.y = this.phase === 'in' ? o.y : o.stuck ? 0.35 * G.hero.scale : hot ? Math.abs(Math.sin(t * 6 + o.x)) * 0.16 * this.r : 0;
      e.arch.dyn.push(G.enemies.matrix(e, M), null, Math.min(0.7, o.pop * 0.6), hot || !show ? WHITE : DULL);
    }
    if (show) { const w = (this.rr - this.r) * 0.8 + this.r * 0.16, y = 0.1; for (const f of this.forks) { bar.push(M.compose(P.set(this.cx + q.x, y, this.cz + q.z), Q.setFromAxisAngle(UP, q.a + f), S.set(w * 2 + this.r * 0.1, 1, this.L)), null, 0, INK); bar.push(M.compose(P.set(this.cx + q.x, y + 0.03, this.cz + q.z), Q, S.set(w * 1.5, 1, this.L)), null, 0.3, LINE); } Q.setFromAxisAngle(UP, q.a);
      if (this.over > 0.05) { const s = Math.sin(q.a), c = Math.cos(q.a), st = this.r * 0.5; for (let f = this.L + st * 0.4, i = 0; f < this.L + this.over && i < 24; f += st, i++) bar.push(M.compose(P.set(this.cx + q.x + s * f, y, this.cz + q.z + c * f), Q, S.set(w * 1.4, 1, Math.min(st * 0.55, this.L + this.over - f))), null, 0, RED); } }
    const b = this.big; if (b && !b.gone && A.has(b.def.arch)) { const a = A.get(b.def.arch), k = b.r * 3.2 / Math.max(1, a.h); a.dyn.push(M.compose(P.set(this.cx + b.x, 0, this.cz + b.z), Q.setFromAxisAngle(UP, -0.4), S.setScalar(k)), null, b.hot && b.ok ? 0.3 + 0.2 * Math.sin(t * 9) : 0, b.ok ? WHITE : DULL); ring.push(M.compose(P.set(this.cx + b.x, 0.07, this.cz + b.z), Q.identity(), S.set(b.r, 1, b.r)), null, b.hot ? 0.8 : 0, b.ok ? LINE : RED); }
  }
}
