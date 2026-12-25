// 停：一段打完，世界定住，拿剑当尺子在地上划一条线，一剑穿过去，线上的怪全串上剑。规则见 docs/V3.md 第 2 节。
// in 怪从天上砸下来 → aim 划线（不限时）→ stab 穿 → 回到打。全程用真实时间；坐标以盘心 (cx, cz) 为原点。
import * as THREE from 'three';
import { KINDS, KIND_OF, KIND_IDS, FOOD } from '../content/kinds.js';
import { boardSize, kindsOf } from '../content/islands.js';
import { BIGS, bigsOf } from '../content/bigs.js';
import { deal, crossed, gap } from './board.js';
import { shape, skewer } from './stack.js';
import { KC } from './crew.js';
import { merge, box } from '../render/geo.js';
import { angDiff, angOf, clamp, clamp01, damp, dampAng, ease, pick, rand } from '../core/util.js';

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), C = new THREE.Color();
const WHITE = new THREE.Color(1, 1, 1), INK = new THREE.Color(0x1d1238), RED = new THREE.Color(0xff3b4e), DULL = new THREE.Color(0.32, 0.3, 0.42), LINE = new THREE.Color(0xfff3b0);
const IN = 0.8;           // 从天上砸下来到定住
const HOLD = 0.45;        // 刚定住多久内不认"穿"，免得狂点闪避时误触
const GRAB = 46;          // 手指离剑柄、剑尖多少像素内算抓住
const PITCH = 1.17;       // 停住时镜头的俯角
/** 头一回停：摆死的盘，三只菇排成一溜，旁边零散几只；line 是教学演的那条，def 是一开始摆着的那条（只压一只：一眼看出拖才划算）。单位是圆盘半径，横屏的摆法；[x, z, 种] */
const FIRST = { list: [[-3, 1.7, 'boom'], [-1.05, 0.2, 'boom'], [0.9, -1.3, 'boom'], [-3.7, -1.7, 'edge'], [1.7, 1.7, 'edge'], [4.1, 0.5, 'slime'], [3.9, -2.2, 'slime'], [-1.2, -2.8, 'edge']], line: { x: -3.35, z: 1.97, a: 2.226 }, def: { x: 2.3, z: 3.2, a: 3.1 } };
/** 几位是 1 */
const bits = (v) => { let n = 0; for (; v; v &= v - 1) n++; return n; };
/** 屏幕朝向变了，盘跟着转四分之一圈：谁挨着谁、哪条线好，一点不变 */
const quarter = (o, g) => { [o.x, o.z] = [g * o.z, -g * o.x]; if (o.a !== undefined) o.a += g * Math.PI / 2; return o; };

export class Pick {
  constructor(G) {
    this.G = G; this.on = false; this.dim = 0; this.list = []; this.phase = null; this.stale = false;
    G.arch.define('bar', () => merge([{ g: box(1, 0.03, 1), c: 0xffffff, p: [0, 0, 0.5] }]), { max: 130, shadow: false, outline: false });
    addEventListener('resize', () => { this.stale = this.on; });
  }

  /** 定住。o: { boss 老大半血那次, big 这次有没有大家伙, board 接着打时存下来的那一盘（见 dump()），照原样摆回去 } */
  start(o = {}) {
    const G = this.G, def = G.stage.def, h = G.hero, sw = G.sword, st = G.stats, tall = innerHeight > innerWidth * 1.05, b = o.boss ?? null, run = G.run, K = o.board ? { ...o.board } : null, green = !b && !K && !G.save.data.seen.pick, first = green && !def.depth && !run.picks; // green 还没自己划过线：接着演；摆死的那盘只用在头一次
    const at = `${run.depth}.${b ? 'b' + G.director.stops : G.director.seg}`; if (st.perPick && run.fed !== at) { run.fed = at; sw.give(st.perPick * (def.len[1] - def.len[0]) / 3); } // 节节高。退出去再回来还是这一停，不再给
    let { w, d } = boardSize(def.depth, tall); if (b) d *= tall ? 0.72 : 0.82; const R = b ? b.lying : 0, c = b ? { x: b.x, z: b.z + R * 0.75 + d } : { x: h.x, z: h.z }; // 老大趴在盘子上沿，小怪落在它跟前：一条线从下往上，穿过小怪捅进它肚子
    G.world.clampIn(c, Math.max(w, d) + 1.5); if (b) this.haul(b, c.x, c.z - R * 0.75 - d); // 挨着岛边倒下的，拖回来一点，跟前才摆得下
    Object.assign(this, { on: true, phase: 'in', t: 0, tall, w, d, cx: c.x, cz: c.z, r: def.r, rr: def.r * (1 + st.lineWide), forks: st.fork ? [-st.fork / 2, st.fork / 2] : [0], boss: b, res: null, hot: [], mode: null, over: 0, short: null, skip: false, big: null, body: null, bossHit: false, T: 0, pin: null, raw: null, free: false, steer: false, demo: null, key: '', bare: false });
    this.L = sw.len * st.lineLen; const fixed = [];
    if (b) { this.body = { x: 0, z: -R * 0.75 - d, r: R * 0.9 }; fixed.push(this.body); }
    if (o.big && !K) { const list = bigsOf(def.id).filter((q) => !run.bigs.includes(q.id)); if (list.length) { const g = this.big = this.placeBig(pick(list), def); fixed.push(g, { x: g.x, z: g.z + g.r * 1.8, r: this.r }); /* 脚下留一格给它的牌子 */ } }
    // 盘上来谁：剑上有的常来，好接着养；当地的也常来；再混一两种外地的
    const mine = G.crew.kinds, own = kindsOf(def), bag = KIND_IDS.map((k) => [k, (mine.includes(k) ? 2.4 : 0) + (own.includes(k) ? 1.5 : 0)]).filter((q) => q[1]); for (let i = 0; i < 2; i++) { const k = pick(KIND_IDS); if (!bag.some((q) => q[0] === k)) bag.push([k, 0.9]); }
    const fix = (q) => { const p = { ...q, x: q.x * this.r, z: q.z * this.r }; return tall ? quarter(p, 1) : p; };
    const D = K ? this.lay(K) : deal({ rnd: Math.random, n: b ? def.adds : def.board, want: def.want, w, d, r: this.r, rr: this.rr, hues: def.hues ?? (def.depth ? 4 : 3), L: this.L, seats: G.crew.seats, rule: st.rule, bag, fixed, shape: first ? FIRST.list.map(([x, z, k]) => fix({ x, z, k })) : null });
    this.list = D.list.map((q, i) => { const local = def.table.find((e) => KIND_OF[e.id] === q.k), id = q.id ?? local?.id ?? FOOD[q.k], e = G.crew.dummy(id); e.scale = this.r * 0.64 / Math.max(0.4, e.def.r); e.x = this.cx + q.x; e.z = this.cz + q.z; e.ang = rand(-0.5, 0.5); return { x: q.x, z: q.z, k: q.k, id, e, r: this.rr, wait: 0.05 + i * 0.045 + rand(0.05), hot: false, pop: 0, gone: false }; });
    this.demo = first ? fix(FIRST.line) : green ? this.settle({ x: D.show.x, z: D.show.z, a: D.show.a }) : K?.demo ?? null;
    const L = b ? this.toward() : first ? fix(FIRST.def) : D.def; this.q = K ? { ...K.q } : this.settle({ x: L.x, z: L.z, a: L.a }); this.see = { ...this.q }; this.tucked = []; this.clearView();
    sw.swing = null; sw.queue = 0; h.dash = null; h.vx = h.vz = 0; h.frozen = true; this.from = { x: h.x, z: h.z };
    G.shots.clear(); G.moves.clearFx(); for (const q of G.debris.list) q.t = Math.max(q.t, q.life - 0.22); /* 地上的碎块快点化掉，别跟盘上的怪混在一起 */ sw.trail.clear(); sw.trail2.clear(); G.game.setState('pick'); G.audio.play('soul'); G.bus.emit('pick', { phase: 'in', boss: !!b }); this.frameCam(); this.aim();
  }
  /** 这一盘现在的样子，存档用（play/kept.js） */
  dump() { const at = (o) => o && { x: o.x, z: o.z, a: o.a }, b = this.big; return { tall: this.tall, q: at(this.q), demo: at(this.demo), list: this.list.map(({ x, z, k, id }) => ({ x, z, k, id })), big: b && { id: b.def.id, x: b.x, z: b.z, need: b.need } }; }
  /** 把存下来的那一盘照原样摆回去。横竖屏换过了，就跟着转四分之一圈 */
  lay(K) {
    const B = K.big, g = K.tall === this.tall ? 0 : B?.x > 0 ? 1 : -1, fix = (o) => o && (g ? quarter({ ...o }, g) : { ...o }); K.q = fix(K.q); K.demo = fix(K.demo);
    if (B) this.big = { ...fix(B), def: BIGS[B.id], r: this.r * 1.5, ok: B.need <= this.G.sword.len, hot: false }; return { list: K.list.map(fix) };
  }
  /** 盘子里挡着怪的高东西（树、石头、大蘑菇）先缩进地里，时间恢复再弹回来。镜头是斜着看的：站在盘子前头的，个子高了也算 */
  clearView() {
    const { body: B, big: g } = this, m = this.r * 1.2, X = this.w + m, z0 = Math.min(-this.d - m, B ? B.z - B.r : 0, g ? g.z - g.r : 0), had = new Set(this.tucked);
    const now = this.G.world.props.filter((p) => { const x = p.x - this.cx, z = p.z - this.cz, R = Math.max(p.r, p.arch.r * p.scale); return p.alive && !had.has(p) && p.h > this.r * 0.5 && Math.abs(x) < X + R && z + R > z0 && z - R - p.h / Math.tan(PITCH) < this.d + m; }); this.tucked.push(...now); return now;
  }
  /** 把趴着的老大拖到 (x, z)：帧里慢慢挪，不会一下闪过去 */
  haul(b, x, z) { this.drags = Math.hypot(b.x - x, b.z - z) > 0.05 ? { b, x0: b.x, z0: b.z, x, z } : null; }
  /** 大家伙站在盘边上，够得着的线不会太顺路 */
  placeBig(def, st) {
    const G = this.G, need = Math.round(st.bigLen * G.stats.bigK * 10) / 10, r = this.r * 1.5, sx = Math.random() < 0.5 ? -1 : 1, d = need - G.sword.len;
    if (d > 0) G.run.miss = { d, name: def.name, at: G.run.depth }; // 倒下时拿它说事，换了岛就不提了
    return { def, need, r, x: sx * (this.w - r * 0.2), z: -this.d + r * 0.6, ok: d <= 0, hot: false };
  }
  /** 老大趴着时的默认线：从下往上捅进它，路上顺手带的少（最好的留给玩家自己找） */
  toward() {
    const B = this.body, low = this.d + this.r * 0.4, out = []; for (let i = -4; i <= 4; i++) { const x0 = i / 4 * this.w * 0.7, g = Math.hypot(x0 - B.x, low - B.z), e = { x: B.x + (x0 - B.x) / g * B.r * 0.7, z: B.z + (low - B.z) / g * B.r * 0.7 }, a = angOf(e.x - x0, e.z - low), q = { x: e.x - Math.sin(a) * this.L, z: e.z - Math.cos(a) * this.L, a }, up = Math.max(0, (q.z - low) / Math.max(0.2, -Math.cos(a))); q.x += Math.sin(a) * up; q.z += Math.cos(a) * up; out.push({ ...q, n: crossed(this.list, q.x, q.z, a, this.L, this.rr).length }); }
    out.sort((p, q) => p.n - q.n); const q = out.find((p) => p.n > 0) ?? out[0]; q.a -= this.forks.at(-1); return q; // 光剑两条线分在两边，让其中一条捅得到
  }
  /** 剑有富余就把剑柄往后挪一点，别让勇者踩在头一只身上 */
  settle(q) { const want = this.ids(q); for (let b = this.r * 1.3; b > 0; b -= 0.15) { const o = { a: q.a, x: q.x - Math.sin(q.a) * b, z: q.z - Math.cos(q.a) * b }; if (this.ids(o) === want && Math.abs(o.x) < this.w + this.r * 0.5 && o.z < this.d + this.r * 0.5 && o.z - Math.cos(q.a) * this.G.sword.hand > -this.d - this.r * 0.3) return o; } return q; }
  ids(q) { return this.under(q).map((o) => this.list.indexOf(o)).sort().join() + (this.body ? this.touch(this.body, q) : ''); }
  /** 线（光剑是两条）压到谁，由近到远 */
  under(q) { if (this.forks.length === 1) return crossed(this.list, q.x, q.z, q.a, this.L, this.rr); const S = new Set(); for (const f of this.forks) for (const o of crossed(this.list, q.x, q.z, q.a + f, this.L, this.rr)) S.add(o); return [...S].sort((a, b) => Math.hypot(a.x - q.x, a.z - q.z) - Math.hypot(b.x - q.x, b.z - q.z)); }
  /** 线碰没碰到 o（大家伙、老大） */
  touch(o, q = this.q) { return this.forks.some((f) => gap(o, q.x, q.z, q.a + f, this.L, this.r) <= 0); }
  /** 这条线压到哪几样，一样占一位。k：圆盘按几成大算 */
  hits(q, k) { let m = 0; const L = this.list, N = L.length; for (const f of this.forks) for (let i = 0; i < N; i++) if (gap(L[i], q.x, q.z, q.a + f, this.L) <= (k - 1) * L[i].r) m |= 1 << i; if (this.body && this.touch(this.body, q)) m |= 1 << N; if (this.big?.ok && this.touch(this.big, q)) m |= 2 << N; return m; }

  // ———————————— 镜头 ————————————
  /** 盘面多大按站定死，镜头让它正好装满界面留出来的那块地方（牌以上、暂停键以下）：剑长了，看着就是更长 */
  frameCam() {
    const G = this.G, V = G.view, R = G.ui.pickView.room(), W = innerWidth, H = innerHeight, ky = Math.tan(V.camera.fov * Math.PI / 360), kx = ky * W / H, s = Math.sin(PITCH), c = Math.cos(PITCH), { r, w, d, body: B, big: g } = this, m = r * 1.1;
    const X0 = R.x0 / W * 2 - 1, X1 = R.x1 / W * 2 - 1, Y0 = 1 - R.y1 / H * 2, Y1 = 1 - R.y0 / H * 2, pts = [[w + m, 0, d + m], [-w - m, 0, d + m], [w + m, 0, -d - m], [-w - m, 0, -d - m], [w, r * 2.2, -d], [-w, r * 2.2, -d]];
    // 老大露出大半身就行，省下来的地方给小怪
    if (B) pts.push([B.x - B.r * 0.85, 0, B.z], [B.x + B.r * 0.85, 0, B.z], [B.x, B.r * 0.35, B.z - B.r * 0.62]); if (g) pts.push([g.x - g.r, 0, g.z], [g.x + g.r, 0, g.z], [g.x, g.r * 3, g.z]);
    const fit = (D) => { let fx = 0, fz = 0, a = 0, b = 0, e = 0, f = 0; for (let i = 0; i < 7; i++) { a = e = 1e9; b = f = -1e9; for (const [x, y, z] of pts) { const t = D - y * s - (z - fz) * c, u = (x - fx) / (t * kx), v = (y * c - (z - fz) * s) / (t * ky); a = Math.min(a, u); b = Math.max(b, u); e = Math.min(e, v); f = Math.max(f, v); } fx += ((a + b) - (X0 + X1)) / 2 * D * kx; fz += ((Y0 + Y1) - (e + f)) / 2 * D * ky / s; } return { fx, fz, ok: b - a <= X1 - X0 && f - e <= Y1 - Y0 }; };
    let lo = 4, hi = 600; for (let i = 0; i < 24; i++) { const D = (lo + hi) / 2; if (fit(D).ok) hi = D; else lo = D; } const q = fit(hi);
    this.D = hi; V.override = { x: this.cx + q.fx, y: 0, z: this.cz + q.fz, dist: hi, pitch: PITCH, yaw: 0, k: 7 };
  }
  /** 停着的时候转屏：盘跟着转四分之一圈，线和怪的关系不变；老大那次转不了，只重新取景 */
  refit() {
    this.stale = false; const tall = innerHeight > innerWidth * 1.05;
    if (tall !== this.tall && !this.boss) {
      const g = this.big && this.big.x > 0 ? 1 : -1; Object.assign(this, { tall, w: this.d, d: this.w, mode: null, over: 0, raw: null, steer: false }); for (const o of this.list) { quarter(o, g); o.e.x = this.cx + o.x; o.e.z = this.cz + o.z; }
      for (const o of [this.big, this.q, this.demo]) if (o) quarter(o, g); this.see = { ...this.q }; if (this.phase !== 'stab') this.aim();
    }
    this.G.world.tuck(this.clearView(), 0); this.frameCam();
  }

  // ———————————— 划线 ————————————
  /** 屏幕上的一点 → 盘面坐标 */
  at(px, py) { const p = this.G.input.groundPoint(px, py, 0.05); return p ? { x: p.x - this.cx, z: p.z - this.cz } : null; }
  scr(x, z, y = 0.05) { return this.G.view.toScreen(this.cx + x, y, this.cz + z, {}); }
  get tip() { const q = this.q; return { x: q.x + Math.sin(q.a) * this.L, z: q.z + Math.cos(q.a) * this.L }; }
  /** 屏幕上这一点按着哪只怪：脚下的圆盘连同站在上头的身子都算，k 往外放宽几成，min 至少认多少像素 */
  who(px, py, k = 1.15, min = 26) { let o = null, bd = 1; for (const u of this.list) { const s = this.scr(u.x, u.z, this.r * 0.5), e = this.scr(u.x + this.r * k, u.z, this.r * 0.5), d = Math.hypot(s.x - px, s.y - py) / Math.max(min, e.x - s.x); if (d < bd) { bd = d; o = u; } } return o; }
  /** 按下。按在怪身上永远是重划一条，剑柄就落在它的圆盘里：往哪头拖都先穿过它，从同一只往另一头再拖一次也听话。没按着怪，才看是不是抓着剑尖（转）、抓着勇者（整条挪）；都不是，就从手指底下重划 */
  down(px, py) {
    if (this.phase === 'stab') { this.skip = true; return; } if (this.phase !== 'aim') return;
    const p = this.at(px, py); if (!p) return; const q = this.q, r = this.r, green = !this.G.save.data.seen.pick /* 还没自己划成过：怎么拖都是划 */, touch = this.G.input.mode === 'touch', near = (o) => { const s = this.scr(o.x, o.z); return Math.hypot(s.x - px, s.y - py); }, k = GRAB * clamp((this.G.ui.u ?? 16) / 16, 1, 1.5) * (touch ? 1 : 0.7), H = this.G.sword.hand;
    const tip = near(this.tip), back = Math.min(near(q), near({ x: q.x - Math.sin(q.a) * H, z: q.z - Math.cos(q.a) * H })), d = Math.hypot(p.x - q.x, p.z - q.z), on = this.who(px, py, 1.25, touch ? 32 : 24), free = !on && !green;
    this.raw = { ...q }; this.touchAt = { px, py, far: touch ? 12 : 5 };
    if (on) { const e = Math.hypot(p.x - on.x, p.z - on.z), m = Math.min(1, r * 0.6 / (e || 1)); p.x = on.x + (p.x - on.x) * m; p.z = on.z + (p.z - on.z) * m; }
    if (free && tip < k && tip < back) this.mode = { id: 'turn', da: angDiff(angOf(p.x - q.x, p.z - q.z), q.a), slack: Math.max(0, d - this.L) }; else if (free && back < k) this.mode = { id: 'move', x: q.x - p.x, z: q.z - p.z }; else this.mode = { id: 'new', x: p.x, z: p.z, on };
    this.mode.wait = true; this.G.bus.emit('pick', { phase: 'touch' });
  }
  drag(px, py) {
    const m = this.mode; if (!m || this.phase !== 'aim') return; if (m.wait) { const t = this.touchAt; if (Math.hypot(px - t.px, py - t.py) < t.far) return; m.wait = false; this.pin = null; this.G.bus.emit('pick', { phase: 'drag' }); }
    const p = this.at(px, py), w = this.raw; if (!p) return; this.over = 0; if (m.id === 'new') { w.x = m.x; w.z = m.z; }
    if (m.id === 'move') { w.x = p.x + m.x; w.z = p.z + m.z; } else { const dx = p.x - w.x, dz = p.z - w.z, d = Math.hypot(dx, dz); if (d > 0.3 * this.r) w.a = angOf(dx, dz) + (m.da ?? 0); this.over = Math.max(0, d - this.L - (m.slack ?? 0)); if (m.on && this.over) this.slide(m.on, w); }
    this.keep(w); this.snap(m.id === 'move'); this.aim();
  }
  /** 差一点够不着手指那头：剑柄在起手那只的圆盘里往前让一让，还压着它，剑尖就多出去一截 */
  slide(o, w) { const s = Math.sin(w.a), c = Math.cos(w.a), dx = w.x - o.x, dz = w.z - o.z, f = dx * s + dz * c, side = dx * c - dz * s, u = Math.min(this.over, Math.max(0, Math.sqrt(Math.max(0, (0.85 * this.r) ** 2 - side * side)) - f)); w.x += s * u; w.z += c * u; this.over -= u; }
  /** 松手。没拖就松开的算点了一下 */
  up(cancel) { const m = this.mode; this.mode = null; this.over = 0; if (m?.wait && !cancel && this.phase === 'aim') this.poke(this.touchAt.px, this.touchAt.py); }
  /** 点一只怪：线从它身上穿过去。接着再点一只：线就穿过这两只。点空地：剑尖转过去 */
  poke(px, py) {
    let o = this.who(px, py); const p = this.at(px, py), q = this.q, L = this.L; for (const u of [this.body, this.big]) if (!o && u && p && Math.hypot(u.x - p.x, u.z - p.z) < u.r) o = u; const t = o ?? p; if (!t) return; this.G.bus.emit('pick', { phase: 'drag' }); // 剑只要因玩家而动，教学的手就收
    const was = o && this.pin !== o ? this.pin : null; this.pin = o; const w = this.raw = { ...q }, s = was ? Math.hypot(o.x - was.x, o.z - was.z) : 1e9, r = (u) => Math.min(u.r ?? this.r, this.r * 2);
    if (was && s < L + (r(was) + r(o)) * 0.8) { w.a = angOf(o.x - was.x, o.z - was.z); const b = Math.min(this.r * 1.2, Math.max((L - s) / 2, L - s - r(o) * 0.6, -r(was) * 0.8)); w.x = was.x - Math.sin(w.a) * b; w.z = was.z - Math.cos(w.a) * b; }
    else { const dx = t.x - q.x, dz = t.z - q.z, d = Math.hypot(dx, dz); if (d > this.r * 0.5) w.a = angOf(dx, dz); if (o && d > L + r(o) * 0.5) { w.x = o.x - Math.sin(w.a) * L; w.z = o.z - Math.cos(w.a) * L; } }
    if (o) w.a -= this.forks.at(-1); // 光剑两条线，拿其中一条去穿，别让它从正中间漏过去
    this.keep(w); this.snap(); this.aim();
  }
  /** 剑柄别拖到画面外头去 */
  keep(q = this.q) { const m = this.r * 0.5; q.x = clamp(q.x, -this.w - m, this.w + m); q.z = clamp(q.z, this.body ? this.body.z : -this.d - m, this.d + m); }
  /** 吸：手给的线稍微偏一点点就能多压一只的，偏过去；手再一挪就松开。只添不换：手指底下已经压到的，一只也不丢。slide 时整条平移，否则转角度 */
  snap(slide) {
    const w = this.raw, S = slide ? this.r * 0.3 : Math.min(0.12, this.r * 0.4 / this.L), at = (u) => (slide ? { a: w.a, x: w.x + Math.cos(w.a) * u, z: w.z - Math.sin(w.a) * u } : { x: w.x, z: w.z, a: w.a + u }); let best = at(0); const held = this.hits(best, 1); let m = bits(held);
    for (let i = 1; i <= 10; i++) for (const g of [i, -i]) { const o = at(g / 10 * S), n = bits(this.hits(o, 0.93) | held); if (n > m && (this.hits(o, 1) & held) === held) { m = n; best = o; } } Object.assign(this.q, best);
  }
  /** 手柄、键盘：左摇杆（方向键）挪剑柄，右摇杆（Q / E）转方向 */
  nudge(real) {
    const I = this.G.input, m = I.move, t = (I.keys.has('turnL') ? 1 : 0) - (I.keys.has('turnR') ? 1 : 0), pad = I.mode === 'pad' && I.aim !== null, on = I.mode !== 'touch' && !!(m.x || m.z || t || pad); if (!on) { this.free = true; this.steer = false; return; } if (!this.free || this.mode) return; // 打的时候就按着没松的方向键不算
    if (!this.steer) { this.raw = { ...this.q }; this.steer = true; this.pin = null; this.G.bus.emit('pick', { phase: 'drag' }); } const w = this.raw, v = this.w * 0.8 * real; w.x += m.x * v; w.z += m.z * v; if (pad) w.a = dampAng(w.a, I.aim, 12, real); w.a += t * 1.5 * real;
    this.keep(w); this.snap(!t && !pad); this.aim();
  }
  /** 线变了：重新算压到谁、穿完剑上变成什么样 */
  aim() {
    const G = this.G, q = this.q, was = this.key, n0 = this.hot.length, on = this.under(q), live = this.phase === 'aim'; this.hot = on; for (const o of this.list) { const h = on.includes(o); if (h && !o.hot && live) { o.pop = 1; o.e.sqV = -7; } o.hot = h; }
    if (this.big) this.big.hot = this.touch(this.big); if (this.body) this.bossHit = this.touch(this.body);
    const R = this.res = skewer(G.crew.seats, on, G.stats.rule); this.key = on.map((o) => this.list.indexOf(o)).join() + (this.big?.hot ?? '') + this.bossHit;
    on.forEach((o, i) => { o.eaten = i < R.ate; o.no = !o.eaten && !R.seats.some((s) => s?.k === o.k); }); // no：坐不下，化成剑长
    // 再长一点就够得着的下一只
    let best = null; const s = Math.sin(q.a), c = Math.cos(q.a); for (const o of this.list) { if (o.hot) continue; const dx = o.x - q.x, dz = o.z - q.z, f = dx * s + dz * c, side = Math.abs(dx * c - dz * s); if (side > o.r) continue; const e = f - Math.sqrt(o.r * o.r - side * side) - this.L; if (e > 0 && e < this.L * 0.22 && (!best || e < best.e)) best = { o, e }; } this.short = best;
    if (this.key !== was && live) { if (on.length > n0) G.audio.play('tally', { n: on.length }); else G.audio.play('click', { vol: 0.3, pitch: 0.7 }); G.bus.emit('pickline', R); }
  }
  /** 老大会掉多少血：问过它自己真掉得了这么多（魔王头一次捅有个底） */
  get bleed() { if (!this.bossHit) return 0; const v = (0.08 + 0.04 * this.hot.length) * this.G.stats.stabK; return this.boss.bleedable?.(v) ?? v; }

  // ———————————— 每帧 ————————————
  go() {
    if (this.phase !== 'aim' || this.t < HOLD) return; const G = this.G; if (!this.hot.length && !this.bossHit) { G.audio.play('deny'); return; }
    this.up(true); this.phase = 'stab'; this.t = 0; this.n = 0; this.done = this.shot = this.told = false; this.gapT = clamp(0.8 / Math.max(1, this.hot.length), 0.1, 0.17); this.see = { ...this.q }; G.audio.play('raise', { len: this.L }); G.bus.emit('pick', { phase: 'stab', res: this.res });
  }
  frame(real) {
    const G = this.G, I = G.input, sw = G.sword; this.t += real; this.T += real; const f = Math.min(real, 0.03);
    for (const o of this.list) { const e = o.e; if (o.hot || this.phase !== 'aim') e.t += real; o.pop = Math.max(0, o.pop - real * 4); e.sqV += ((1 - e.squash) * 320 - e.sqV * 14) * f; e.squash += e.sqV * f; }
    if (this.phase === 'in') this.drop();
    else if (this.phase === 'aim') { this.nudge(real); if (I.pressed('dash') || I.pressed('go')) this.go(); const s = this.see, q = this.q; s.x = damp(s.x, q.x, 38, real); s.z = damp(s.z, q.z, 38, real); s.a = dampAng(s.a, q.a, 38, real); this.pose(1); sw.overrideLen = this.L; }
    else this.stab(real);
    sw.update(real); G.hero.animate(real); G.crew.update(real);
  }
  /** 新一盘怪从天上砸下来 */
  drop() {
    const G = this.G, D = this.drags; this.dim = ease.inOutCubic(clamp01((this.t - 0.25) / 0.45)); if (!this.bare) { const k = 1 - ease.inOutCubic(clamp01(this.t / 0.35)); G.world.tuck(this.tucked, k); this.bare = !k; }
    if (D) { const k = ease.inOutCubic(clamp01(this.t / 0.5)); D.b.x = D.x0 + (D.x - D.x0) * k; D.b.z = D.z0 + (D.z - D.z0) * k; D.b.group.position.x = D.b.x; D.b.group.position.z = D.b.z; if (k >= 1) this.drags = null; }
    for (const o of this.list) { const u = (this.t - o.wait) / 0.32; o.y = u < 1 ? 9 * this.r * (1 - Math.max(0, u) ** 2) : 0; o.off = u < 0; if (u >= 1 && !o.down) { o.down = true; o.e.squash = 0.5; G.fx.dust(o.e.x, 0.1, o.e.z, 4, o.r * 0.6); G.audio.play('plop', { x: o.e.x }); } }
    this.pose(ease.inOutCubic(clamp01((this.t - 0.3) / 0.45))); if (this.t >= IN) { this.phase = 'aim'; this.t = 0; G.input.flush(); G.bus.emit('pick', { phase: 'aim' }); }
  }
  /** 勇者站到剑柄后头，剑指着线的方向。k 0..1 是从原地挪过去的过程 */
  pose(k) { const G = this.G, h = G.hero, sw = G.sword, q = this.see, H = sw.hand, x = this.cx + q.x - Math.sin(q.a) * H, z = this.cz + q.z - Math.cos(q.a) * H; h.x = this.from.x + (x - this.from.x) * k; h.z = this.from.z + (z - this.from.z) * k; h.y = k < 1 ? Math.sin(k * Math.PI) * 1.5 * h.scale : 0; h.face = h.aimAng = q.a; h.speedNow = 0; const [f0, f1] = this.forks; sw.forced = { ang: q.a + f0, twin: f1 === undefined ? null : q.a + f1, face: q.a, pitch: 0, y: 0.55 * h.scale }; }
  /** 穿：往回一收，再一只一顿地捅过去，一声比一声高；捅完滑上剑、抱团；抱成大的停一停给人看清。点一下就快进 */
  stab(real) {
    const G = this.G, I = G.input, sw = G.sword, h = G.hero, q = this.q, hot = this.hot, N = hot.length, NB = N + (this.bossHit ? 1 : 0), g = this.gapT; if (I.pressed('dash') || I.pressed('go')) this.skip = true; if (this.skip) this.t += real * 4;
    this.pose(1); const t = this.t, t0 = 0.16, t2 = t0 + NB * g + 0.1, far = (i) => (i < 0 ? this.L * 0.3 : i >= N ? this.L : clamp((hot[i].x - q.x) * Math.sin(q.a) + (hot[i].z - q.z) * Math.cos(q.a) + this.r * 0.5, this.L * 0.3, this.L));
    const i = Math.floor((t - t0) / g), u = clamp01(((t - t0) / g - i) / 0.4), L = t < t0 ? this.L * (1 - 0.7 * ease.outQuad(t / t0)) : i >= NB ? this.L : far(i - 1) + (far(i) - far(i - 1)) * ease.outQuad(u); sw.overrideLen = sw.shown = L; sw.vel = 0;
    if (t >= t0 && !this.shot) { this.shot = true; sw.flash = 1; G.audio.play('thrust', { len: 9 }); G.view.push(q.a, 0.6 * this.r); }
    while (this.n < N && t >= t0 + (this.n + 0.4) * g) {
      const o = hot[this.n++], k = KINDS[o.k]; o.pop = 1.4; o.stuck = true; o.e.squash = 0.5; sw.flash = 0.6; G.audio.play('skewer', { x: o.e.x, lv: 1, n: 1 }); G.audio.play('tally', { n: this.n + 1 }); G.view.shake(0.18); G.view.push(q.a, 0.22 * this.r); G.fx.spark(o.e.x, 0.8 * this.r, o.e.z, q.a, k.light, 6); G.fx.ring(o.e.x, o.e.z, o.r * 1.8, { color: k.color, life: 0.3 }); G.bus.emit('pick', { phase: 'hit', o, n: this.n });
    }
    if (t >= t2 && !this.done) this.land();
    const R = this.res, up = Math.max(0, ...R.diff.map((e) => (e.k && shape(e.to)[0] > (e.from ? shape(e.from)[0] : 0) ? shape(e.to)[0] : 0))), t3 = t2 + 0.32; if (t >= t3 && up && !this.told) { this.told = true; this.grow(up); }
    const t4 = t3 + [0.2, 0.45, 0.7, 1.3][up]; this.dim = 1 - clamp01((t - t4) / 0.22); if (t >= t4 + 0.25) this.end();
  }
  /** 全穿过去了：滑进座位，该抱团的抱团 */
  land() {
    const G = this.G, R = this.res, N = this.hot.length, h = G.hero, jump = this.hot.map((o) => ({ k: o.k, x: o.e.x, y: 0.7 * h.scale, z: o.e.z })); this.done = true; for (const o of this.hot) o.gone = true;
    G.crew.set(R.seats, jump); if (R.spare) G.sword.give(R.spare * G.crew.spareLen); G.run.skewers += N; if (R.ate) { let n = (G.run.ate ?? 0) + R.ate; if (n >= 3 && h.hp < h.maxHp) { n -= 3; h.heal(1); } G.run.ate = Math.min(3, n); /* 满血就攒着，等掉了心再兑 */ }
    if (this.big?.hot && this.big.ok) this.pull(); if (this.bossHit) { this.boss.bleed(this.bleed); G.view.shake(0.8); } G.bus.emit('skewer', { res: R, n: N });
  }
  /** 抱成更大的了，这是最爽的一下：1 大、2 巨、3 王 */
  grow(r) { const G = this.G, h = G.hero; G.audio.play('merge', { lv: r + 1 }); G.view.zoomPunch([0, 0.05, 0.09, 0.16][r]); G.view.shake([0, 0.25, 0.5, 0.9][r]); G.sword.flash = 1.2; if (r > 1) G.ui.flash('#fff', 0.12 * r); G.fx.stars(h.x + Math.sin(this.q.a) * this.L * 0.5, h.scale, h.z + Math.cos(this.q.a) * this.L * 0.5, 8 * r); G.bus.emit('pick', { phase: 'grow', r }); }
  /** 连根拔起 */
  pull() { const G = this.G, b = this.big; b.gone = true; G.run.bigs.push(b.def.id); G.game.refreshStats(); G.moves.charms.pull(b.def, this.cx + b.x, this.cz + b.z, b.r); G.bus.emit('big', b.def); }
  end() {
    const G = this.G, h = G.hero, sw = G.sword, R = this.res; this.on = false; this.phase = null; this.dim = 0; h.y = 0; h.frozen = false; h.iframe = 1.1; sw.forced = null; sw.overrideLen = null; G.view.override = null; G.world.tuck(this.tucked); this.tucked = [];
    // 这次变了的那一刀先挥，而且一定抡满一圈：扑上来的四面八方都有
    const d = R.diff.filter((q) => q.k).sort((a, b) => (b.to - b.from) - (a.to - a.from))[0]; sw.seq = d ? d.i : sw.seq; sw.swing = null; sw.cool = 0;
    // 没被串走的扑上来
    const left = []; for (const o of this.list) if (!o.gone) { const e = G.enemies.spawn(o.id, o.e.x, o.e.z, { instant: true }); e.ang = o.e.ang; e.cd = rand(0.5, 1.4); e.left = true; left.push(e); }
    this.list = []; G.input.flush(); G.game.setState('play'); G.input.handOver(); G.director.picked(left, this); h.takeAim(); sw.tryAttack(true); G.bus.emit('pick', { phase: 'end', left: left.length, sec: this.T });
  }
  abort() { if (!this.on) return; const G = this.G; this.on = false; this.phase = null; this.dim = 0; this.list = []; this.tucked = []; G.sword.forced = null; G.sword.overrideLen = null; G.hero.frozen = false; G.hero.y = 0; G.view.override = null; }

  // ———————————— 画 ————————————
  render() {
    if (!this.on) return; if (this.stale) this.refit(); const G = this.G, A = G.arch, t = G.time.real, disc = A.get('disc').dyn, ring = A.get('kring').dyn, bar = A.get('bar').dyn, q = this.see, show = this.phase !== 'in', r0 = this.r;
    for (const o of this.list) {
      if (o.gone || o.off) continue; const e = o.e, hot = o.hot && show, r = r0 * (1 + o.pop * 0.12);
      if (o.y <= 0 || show) { disc.push(M.compose(P.set(e.x, 0.03, e.z), Q.identity(), S.set(r, 1, r)), null, hot ? 0.18 : 0, hot ? KC[o.k] : C.copy(KC[o.k]).multiplyScalar(show ? 0.28 : 0.8)); ring.push(M.compose(P.set(e.x, 0.07, e.z), Q.identity(), S.set(r, 1, r)), null, hot ? 0.8 : 0, hot ? WHITE : INK); }
      e.y = show ? (o.stuck ? 0.35 * G.hero.scale : hot ? Math.abs(Math.sin(t * 6 + o.x)) * 0.16 * r0 : 0) : o.y;
      e.arch.dyn.push(G.enemies.matrix(e, M), null, Math.min(0.7, o.pop * 0.6), hot || !show ? WHITE : DULL);
    }
    if (show) {
      // 尺子：一道亮线，每一米一格，每五米一长格
      const w = (this.rr - r0) * 0.8 + r0 * 0.14, y = 0.1, x0 = this.cx + q.x, z0 = this.cz + q.z, put = (a, f, side, wid, len, h, col) => bar.push(M.compose(P.set(x0 + Math.sin(a) * f + Math.cos(a) * side, y + h, z0 + Math.cos(a) * f - Math.sin(a) * side), Q.setFromAxisAngle(UP, a), S.set(wid, 1, len)), null, col === LINE ? 0.3 : 0, col);
      for (const f of this.forks) { const a = q.a + f; put(a, -r0 * 0.05, 0, w * 2 + r0 * 0.1, this.L + r0 * 0.1, 0, INK); put(a, 0, 0, w * 2, this.L, 0.03, LINE); for (let i = 1; i < this.L; i++) put(a, i - r0 * 0.03, 0, w * (i % 5 ? 2.9 : 4.2), r0 * 0.07, 0.05, INK); }
      if (this.over > 0.05) { const st = r0 * 0.5; for (let f = this.L + st * 0.4, i = 0; f < this.L + this.over && i < 24; f += st, i++) put(q.a, f, 0, w * 1.6, Math.min(st * 0.55, this.L + this.over - f), 0, RED); }
      const m = this.mode; if (m?.wait && m.id === 'new') ring.push(M.compose(P.set(this.cx + m.x, 0.12, this.cz + m.z), Q.identity(), S.setScalar(r0 * 0.45)), null, 0.8, WHITE);
    }
    const B = this.body; if (B && show) { P.set(this.cx + B.x, 0.03, this.cz + B.z); S.set(B.r, 1, B.r); const h = this.bossHit; disc.push(M.compose(P, Q.identity(), S), null, h ? 0.18 : 0, h ? RED : C.copy(RED).multiplyScalar(0.28)); P.y = 0.07; ring.push(M.compose(P, Q, S), null, h ? 0.8 : 0, h ? WHITE : INK); } // 老大也垫个圆盘：碰到盘子就算捅到
    const b = this.big; if (b && !b.gone) { G.moves.charms.stand(b.def, this.cx + b.x, this.cz + b.z, b.r, b.hot, b.ok); ring.push(M.compose(P.set(this.cx + b.x, 0.07, this.cz + b.z), Q.identity(), S.set(b.r, 1, b.r)), null, b.hot ? 0.8 : 0, b.ok ? LINE : RED); }
  }
}
