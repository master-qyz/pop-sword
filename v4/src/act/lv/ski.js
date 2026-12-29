// 滑雪。一条弯来弯去的雪道，手上只有两下：大弯里按住斩，剑插进雪里，人绕着剑尖横着甩过去，扬起的雪把怪全埋了，在前头排成一溜；
// 出弯松手，嗖地喷出去，一剑全串走。甩得越久喷得越远。弯里没按住就撞墙，身后的雪崩追近一截。
// 雪道是弯的，可打法按直的算：东西都记着离雪道中线多远（u），画的时候再挪到弯上去。
import * as THREE from 'three';
import { toonMesh } from '../../engine/toon.js';
import { merge } from '../../engine/geo.js';
import { clamp, damp, rand, smooth, pick, wrapAng } from '../../engine/util.js';
import { SH } from '../../engine/fx.js';
import { Run, ss, LEN, NC } from './run.js';
const { sin, cos, hypot, atan2, PI, min, max, abs, floor } = Math, W = 8.2, Z0 = 1.5, M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), E = new THREE.Euler(0, 0, 0, 'YXZ');
/** 一段一段。n 几个弯，len 弯多长，gap 直道多长，pull 弯里往外甩多狠，ramp 隔几条直道来一个跳台 */
const ACT = [
  { n: '长弯坡', bends: 10, v: 13, len: [30, 35], gap: [30, 36], pull: 30, atk: 1, ft: 5, foe: [{ jelly: 5 }, { jelly: 6 }] },
  { n: '飞坡', bends: 13, v: 15.5, len: [30, 38], gap: [28, 34], pull: 40, ramp: 2, back: 0.45, atk: 2, ft: 5, foe: [{ jelly: 6 }, { jelly: 5, boar: 1 }, { jelly: 5, frog: 1 }] },
  { n: '雪崩', bends: 20, v: 18, len: [24, 31], gap: [21, 28], pull: 52, back: 0.6, atk: 3, ft: 4.5, slide: true, foe: [{ jelly: 7 }, { jelly: 5, boar: 1 }, { jelly: 5, frog: 1 }, { jelly: 5, fire: 1 }] },
  { n: '最长的弯', bends: 1, v: 17, len: [120, 120], gap: [34, 34], pull: 20, atk: 0, ft: 99, slide: true, last: true, foe: [{ jelly: 1 }] },
], GAP = 30, BOOST = [[0.5, 8], [0.85, 12], [1.25, 16]];
const height = (x, z) => { const a = abs(x), k = ss(8.6, 22, a), w = z / LEN * PI * 2, q = sin(w + x * 0.35) * 0.5 + sin(w * 2 - x * 0.7 + 1) * 0.3 + sin(w * 3 + x) * 0.2; return k * 7 + q * ss(9.5, 17, a) * 1.2 + ss(8.3, 9.4, a) * (0.95 + 0.2 * sin(w * 4 + x)) + q * 0.05; };
let GEO = null;
function snow() {
  const X = []; for (let x = -40; x <= 40; x += abs(x) < 11 ? 1 : 2.5) X.push(x); const nz = 24, n = X.length, p = [], nn = [], ix = []; for (let j = 0; j <= nz; j++) for (const x of X) { const z = -LEN * j / nz, e = 0.4, dx = (height(x + e, z) - height(x - e, z)) / (2 * e), dz = (height(x, z + e) - height(x, z - e)) / (2 * e), l = hypot(dx, 1, dz); p.push(x, height(x, z), z); nn.push(-dx / l, 1 / l, -dz / l); }
  for (let j = 0; j < nz; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1; ix.push(a, b, c, b, d, c); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nn), 3)); g.setIndex(ix);
  const c1 = new THREE.Color(0x7fa3dc), c2 = new THREE.Color(0xbdd3f4), c3 = new THREE.Color(0xffffff); return merge([{ g, c: 0xffffff, m: { k: 'snow', ink: 0 }, paint: (x, y, z, c) => { const w = z / LEN * PI * 2, t = 0.5 + 0.5 * sin(x * 1.1 + sin(w) * 2.2) * sin(w * 3 + x * 0.4), rut = ss(0.6, 0.1, abs(abs(x) - 1.3)) + ss(0.5, 0.1, abs(abs(x) - 4.6)) * 0.6; c.copy(c2).lerp(c1, 0.2 + 0.35 * t).lerp(c3, ss(8.2, 9.8, abs(x)) * 0.95); if (abs(x) < 9) c.lerp(c1, rut * 0.4); } }]);
}
export class Ski extends Run {
  constructor(G) { super(G); this.S = ACT; this.song = 'ice'; this.dead = '雪崩可不等人。从这一段接着滑。'; this.wv = []; this.gr = []; this.mute = new Set(['dizzy', 'hard', 'cd']); this.map(); }
  // ———— 雪道 ————
  /** 一条直道接一个弯，左一个右一个。h 是每往前一米横着挪几米，积起来就是中线 */
  map() {
    this.seg = []; let s = 46, dir = 1, k = 0; this.end = []; for (const [i, a] of ACT.entries()) { for (let b = 0; b < a.bends; b++) { const len = rand(...a.len), jump = a.ramp && b % a.ramp === 1; let g = rand(...a.gap); if (jump) g += 26; this.seg.push({ s0: s, s1: s + len, dir, act: i, b: k++ }); if (jump) this.seg.at(-1).ramp = s + len + 17; s += len + g; dir = -dir; } this.end.push(s); }
    this.END = s; const n = floor(s) + 260, X = (this.X = new Float32Array(n)); let h = -this.seg[0].dir * 0.5, x = 0, j = 0; const top = 0.92; for (let i = 0; i < n; i++) { const g = this.seg[j]; if (g && i >= g.s1) { h = g.dir * this.tilt(g, top); j++; } let q = h; if (g && i >= g.s0 && i < g.s1) { const from = j ? this.seg[j - 1].dir * this.tilt(this.seg[j - 1], top) : h, to = g.dir * this.tilt(g, top), e = clamp((i - g.s0) / (g.s1 - g.s0), 0, 1); q = from + (to - from) * smooth(e); } X[i] = x += q; }
  }
  tilt(g, top) { return g.act === 3 ? 0.3 : top * (0.72 + 0.28 * abs(sin(g.b * 2.4))); }
  at_(s) { const X = this.X, i = clamp(floor(s), 0, X.length - 2), k = clamp(s - i, 0, 1); return X[i] + (X[i + 1] - X[i]) * k; }
  /** 画面里 z 那儿，雪道中线偏出去多少 */
  off(z) { return (this.at_(this.d + Z0 - z) - this.at_(this.d)) * this.amp; }
  /** 雪道朝哪边 */
  road(z = Z0) { return atan2(this.off(z - 1) - this.off(z), -1); }
  /** 眼下这个弯，或者下一个弯 */
  get turn() { const L = this.seg; let i = this.ti ?? 0; while (i < L.length - 1 && this.d > L[i].s1 + 5) i++; this.ti = i; return L[i]; }
  // ———— 开场收场 ————
  load() {
    this.amp = innerWidth < innerHeight ? 0.46 : 0.85; const { G } = this; super.load(); G.world.flat({ x0: -W, x1: W, z0: -9, z1: 4.5, mid: (z) => this.off(z) });
    for (const c of this.ch) { c.m.geometry = GEO.clone(); c.base = GEO.attributes.position.array.slice(); c.row = Uint8Array.from({ length: c.base.length / 3 }, (_, i) => Math.round(-c.base[i * 3 + 2] / LEN * 24)); c.m.geometry.attributes.position.setUsage(THREE.DynamicDrawUsage); }
    const g = new THREE.BufferGeometry(), N = 90, ix = []; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3).setUsage(THREE.DynamicDrawUsage)); for (let i = 0; i < N - 1; i++) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setIndex(ix); this.cut = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x4f78c8, transparent: true, opacity: 0.62, side: THREE.DoubleSide, depthWrite: false })); this.cut.frustumCulled = false; this.cut.renderOrder = 1; this.grp.add(this.cut); this.lay();
  }
  ground() { return (GEO ??= snow()); }
  put1() {}
  start() { const { G } = this; Object.assign(G.stat, { crash: 0, air: 0, drift: 0, line: 0, trees: 0 }); G.view.mood('day', 0.01); G.hero.board = true; }
  leave() { const H = this.G.hero; super.leave(); H.grip = undefined; H.B.tilt = 0; H.stretch = 0; for (const c of this.ch) c.m.geometry.dispose(); this.cut.geometry.dispose(); this.cut.material.dispose(); }
  retry() { const { G } = this, H = G.hero; if (H.form === 'crust') H.blade.cs = 0.22; this.d = this.saved; this.ti = 0; this.v = 9; this.av = 24; this.ft = 2; this.air = this.go = this.hold = null; this.wv = []; this.gr = []; H.fly = false; H.board = true; H.grip = undefined; H.B.tilt = 0; this.lay(); }
  /** 树、旗子、跳台：一上来全摆好，只画看得见的 */
  lay() {
    this.ob = []; const U = (k, s, u, o) => { this.add(k, 0, 0, o); const q = this.ob.at(-1); q.s_ = s; q.u = u; }; for (const g of this.seg) {
      for (let s = g.s0 + 2, i = 0; s < g.s1 - 1; s += 5.2, i++) { U('flag', s, -g.dir * (W + 0.75), { a: g.dir > 0 ? 0 : PI, s: 1.25 }); U('fir', s + 2.4, -g.dir * (W + rand(1.8, 3)), { s: rand(1.1, 1.5) }); if (i % 2) U('fir', s + 1, -g.dir * (W + rand(3.6, 5.4)), { s: rand(1.2, 1.7) }); }
      for (let i = 0; i < 3; i++) U('man', g.s0 + (g.s1 - g.s0) * (0.45 + i * 0.16), -g.dir * rand(4.6, 6.4), { s: rand(0.9, 1.1), a: 0 });
      if (g.ramp) { for (const u of [-5.1, 0, 5.1]) U('ramp', g.ramp, u, { a: 0, s: 1.12 }); for (let r = 0; r < 3; r++) for (let u = -7.6; u < 8; u += 2) U('stone', g.ramp + 6.5 + r * 2, u + rand(-0.3, 0.3), { s: rand(1, 1.3) }); } }
    this.slot();
  }
  slot() { for (const o of this.ob) { o.z = this.d + Z0 - o.s_; if (o.z > -90 && o.z < 24) o.x = o.u + this.off(o.z); } this.ob = this.ob.filter((o) => o.z < 22); }
  // ———— 手上 ————
  /** 每帧管人怎么滑。回 true：走路和平砍都归这儿管 */
  drive(dt, inp, H) {
    const { G } = this, s = ACT[this.sec], g = this.turn, u = H.x - this.off(H.z), in_ = this.d > g.s0 && this.d < g.s1, e = clamp((this.d - g.s0) / (g.s1 - g.s0), 0, 1), k = in_ ? min(1, sin(e * PI) * 1.5) : 0, near = in_ || (g.s0 - this.d > 0 && g.s0 - this.d < 9); this.in_ = in_;
    H.z = damp(H.z, Z0 + (this.go ? -1.4 : this.hold ? 0.7 : 0), 4, dt); if (this.air) { this.hold = null; H.vx = damp(H.vx, inp.x * 4 - u * 1.2, 5, dt); H.x += H.vx * dt; H.a += wrapAng(this.road() - H.a) * min(1, dt * 10); G.world.clamp(H, 0.6); return true; }
    // 按住：剑插进雪里
    if (inp.slash && !this.go && !this.spent && !H.st) {
      const h = (this.hold ??= { t: 0, c: 0, dir: near ? g.dir : inp.x < -0.3 ? -1 : inp.x > 0.3 ? 1 : u > 0 ? -1 : 1, over: 0, g: near ? g : null }); if (!h.g && near) { h.g = g; h.dir = g.dir; } h.t += dt; H.sw = null; const r = this.road(), live = h.g && this.d < h.g.s1 + 3;
      if (h.t > 0.12 && !h.in) { h.in = true; G.audio.play('plant'); G.view.shake(0.12); } if (in_) { const c = h.c; h.c = min(1, h.c + this.dz / ((g.s1 - g.s0) * 0.68)); for (const [q, n] of [[0.25, 1], [0.6, 2], [1, 3]]) if (c < q && h.c >= q) { G.audio.play('blip', { n: 4 + n * 3 }); H.blade.flash = 1; H.blade.pulse = 0; G.fx.ring(H.x, H.z, 1.6 + n * 0.5, { color: [0xffffff, 0x8ff0ff, 0xffe27a][n - 1], life: 0.3 }); } }
      // 出了弯还不松手，就往里圈栽
      if (h.g && !live && !s.last) h.over += dt; const want = h.over > 0.25 ? h.dir * 11 : h.g ? h.dir * 2 : u + h.dir * 3; if (h.over > 0.25) h.c = max(0, h.c - dt * 1.5); H.vx = damp(H.vx, clamp((want - u) * 2.8, -9, 9), 7, dt); H.x += H.vx * dt;
      const q = min(1, h.t / 0.45), yaw = r - h.dir * (0.95 * q); H.a += wrapAng(yaw - H.a) * min(1, dt * 12); H.grip = r - h.dir * (1.05 + 0.85 * q); H.B.tilt = damp(H.B.tilt, Math.asin(min(0.9, 0.86 / H.len)), 14, dt); if (h.in) this.plough(dt, h, r, H); if (h.c > 0.06) this.ice(h.c, dt);
    } else {
      if (!inp.slash) this.spent = false; if (this.hold) { const h = this.hold; this.hold = null; H.grip = undefined; if (h.c >= 0.25) this.shoot(h.c >= 1 ? 3 : h.c >= 0.6 ? 2 : 1); else if (h.t < 0.24 && H.cool <= 0) H.swing(inp); } if (H.form === 'crust' && H.blade.cs > 0.24) H.blade.cs = damp(H.blade.cs, 0.22, 6, dt);
      if (!this.go) H.B.tilt = damp(H.B.tilt, 0, 12, dt); const f = this.stun > 0 ? 0 : -g.dir * k * s.pull * (this.v / s.v) ** 2; this.stun = max(0, (this.stun ?? 0) - dt); if (this.go) H.vx = damp(H.vx, clamp(((this.lane ?? u) - u) * 5, -9, 9), 9, dt); else if (this.stun > 0) H.vx = damp(H.vx, -u * 2.4, 5, dt); else H.vx = damp(H.vx, inp.x * 3.6, 3, dt) + f * dt; H.x += H.vx * dt; if (!H.sw && !H.st) H.a += wrapAng(this.road() + clamp(-H.vx * 0.05, -0.5, 0.5) - H.a) * min(1, dt * 11);
    }
    // 撞雪墙
    const u2 = H.x - this.off(H.z), lim = W - 0.55; if (abs(u2) > lim) { const sg = Math.sign(u2); H.x = this.off(H.z) + sg * lim; if (H.vx * sg > 1.2 && !(this.stun > 0) && !this.go) this.crash(sg); H.vx = min(0, H.vx * sg) * sg; } return true;
  }
  crash(sg) {
    const { G } = this, H = G.hero; if (H.form === 'crust' && H.blade.cs > 0.4) { G.fx.burst(H.x + sin(H.B.a) * H.len, 0.8, H.z + cos(H.B.a) * H.len, { n: 10, colors: [0xffffff, 0xbdf4ff, 0x8fd8ff], r: 0.4, speed: [2, 6], up: [2, 5], size: [0.16, 0.34], life: [0.3, 0.6], shape: SH.shard, g: 16 }); G.audio.play('snap'); H.blade.cs = 0.22; } G.stat.crash++; this.hold = null; this.spent = true; H.grip = undefined; this.stun = 0.75; H.vx = -sg * 7; this.v *= 0.5; this.av -= 3.4; G.view.shake(0.7); G.audio.play('thud', { vol: 1 }); G.audio.play('plop', { n: 1 }); G.fx.burst(H.x + sg, 0.8, H.z, { n: 18, colors: [0xffffff, 0xdfeaff], r: 0.8, ang: -sg * PI / 2, spread: 1.1, speed: [3, 9], up: [2, 8], size: [0.4, 1], life: [0.4, 0.8], shape: SH.puff, g: 7, drag: 1.2, grow: true });
    for (const o of [...this.ob]) if (o.k === 'fir' && hypot(o.x - H.x, o.z - H.z) < 4) this.break_(o, sg * PI / 2, false, true); if (this.sec) H.hit(-sg * PI / 2, null); if (!this.sec) G.hud.say(G.inp.mode === 'touch' ? '进弯就按住<b>斩</b>，不然甩出去' : '进弯就按住左键<b>斩</b>，不然甩出去', 2.6);
  }
  /** 剑犁着雪走：划一道沟，朝外甩一面雪墙，墙里的怪全埋 */
  plough(dt, h, r, H) {
    const { G } = this, F = G.foes, B = H.B, tx = H.x + sin(B.a) * H.len, tz = H.z + cos(B.a) * H.len, out = r + h.dir * 0.95, R = 2.6 + h.c * 3 + H.len * 0.3, R2 = 4 + h.c * 6.5 + H.len * 0.4; /* 只埋跟前的，远的留给冰壳 */ if (h.t > 0.5) { this.dig = 0.05; if (this.gr[0]?.[3]) this.gr.unshift([tx, tz, 0, 1]); this.gr.unshift([tx, tz, 0.2 + h.c * 0.22]); } if (this.gr.length > 90) this.gr.length = 90;
    if (Math.random() < dt * 60) G.fx.burst(tx, 0.2, tz, { n: 1, colors: [0xffffff, 0xe4f0ff], r: 0.2, ang: r + PI, spread: 0.5, speed: [2, 6], up: [2, 5], size: [0.25, 0.5], life: [0.3, 0.5], shape: SH.puff, g: 6, drag: 1.4, grow: true });
    if (h.c > 0.25 && Math.random() < dt * (20 + h.c * 40)) G.fx.burst(H.x, 0.3, H.z, { n: 1, colors: h.c >= 1 ? [0xffe27a, 0xffc02e] : h.c >= 0.6 ? [0x8ff0ff, 0x4fd0ff] : [0xffffff], r: 0.4, ang: r + PI, spread: 0.7, speed: [4, 9], up: [1, 4], size: [0.12, 0.26], life: [0.2, 0.4], shape: SH.star, g: 8 });
    if ((this.wt = (this.wt ?? 0) - dt) <= 0) { this.wt = 0.045; const p = 0.5 + h.c * 0.75, a = out + rand(-0.5, 0.35); this.wv.push({ x: H.x + sin(out) * 1.2, z: H.z + cos(out) * 1.2, vx: sin(a) * (7 + h.c * 9), vz: cos(a) * (7 + h.c * 9), r: rand(0.7, 1.1) * p, t: 0, T: rand(0.6, 0.85), a: rand(6) }); if (this.wv.length > 34) this.wv.shift(); }
    if ((this.bt = (this.bt ?? 0) - dt) <= 0 && this.in_) { this.bt = 0.09; let n = 0; for (const f of [...F.L]) { if (f.snow || f.st === 'spawn') continue; const dx = f.x - H.x, dz = f.z - H.z, d = hypot(dx, dz); if (d > R + f.K.r || (d > 2 && abs(wrapAng(atan2(dx, dz) - out)) > 1.35)) continue; if (!f.K.small && h.c < 0.45) continue; this.bury(f, r); n++; } for (const o of [...this.ob]) if ((o.k === 'man' || o.k === 'fir') && abs(o.z - H.z) < R2) { const dx = o.x - H.x, dz = o.z - H.z; if (hypot(dx, dz) < R2 * 0.9 && abs(wrapAng(atan2(dx, dz) - out)) < 1.1) { this.break_(o, out, true); n++; } } if (n) { G.view.shake(0.12 + n * 0.03); G.audio.play('slice', { n }); G.hold(0.02); } }
  }
  /** 剑犁着雪，冰一层层结上去：弯甩得越久冰壳越厚 */
  ice(c, dt) { const { G } = this, H = G.hero, B = H.blade; if (H.form !== 'crust') { H.wear('crust'); B.cs = 0.25; G.audio.play('freeze'); G.fx.text(H.x, 3, H.z, '剑上结冰了', { color: '#8ff0ff', size: 24, life: 1.2 }); } const last = ACT[this.sec].last, want = (0.3 + c * (0.95 + this.sec * 0.12)) * (last ? 1.5 : 1); if (want > B.cs || this.hold?.over > 0.25) B.cs = damp(B.cs, want, 7, dt); if ((this.ci = (this.ci ?? 0) + dt) > 0.28) { this.ci = 0; G.audio.play('cutstone', { v: 0.25 }); } }
  /** 松手：冰壳炸开，两边的怪、前头老远的怪全被碎冰轰到正前方，排成一排等着你冲过去穿 */
  crackle(lv, R0) {
    const { G } = this, H = G.hero, B = H.blade, r = this.road(), R = R0 ?? [6, 8.5, 11][lv - 1] + this.sec * 0.4, s = sin(r), c = cos(r), x = H.x + sin(H.B.a) * H.len * 0.6, z = H.z + cos(H.B.a) * H.len * 0.6; B.cs = 0.22; B.ck = 1; G.audio.play('shatter'); G.audio.play('explode', { vol: 0.25 + lv * 0.12 }); G.view.shake(0.18 * lv); G.fx.ring(x, z, R, { color: 0xbdf4ff, life: 0.4, width: 0.4 });
    for (const sg of [-1, 1]) G.fx.burst(x, 0.9, z, { n: 7 + lv * 6, colors: [0xffffff, 0xbdf4ff, 0x8fd8ff], ang: r + sg * PI / 2, spread: 0.7, r: 0.4, speed: [6, 10 + R], up: [1, 6], size: [0.2, 0.3 + lv * 0.08], life: [0.35, 0.65], shape: SH.shard, g: 16 });
    let n = 0; for (const f of [...G.foes.L]) { if (f.snow || f.st === 'spawn') continue; const dx = f.x - H.x, dz = f.z - H.z, al = dx * s + dz * c, sd = abs(dx * c - dz * s); if (sd > R || al < -4 || al > 7 + R) continue; if (!f.K.small && lv < 2) { G.foes.hurt(f, 5, atan2(dx, dz), 2, { how: 'slash' }); continue; } { const w = this.row().length, q = H.len + 2.4 + w * 1.1, tx = H.x + s * q, tz = H.z + c * q; this.bury(f, r, atan2(tx - f.x, tz - f.z), min(14, hypot(tx - f.x, tz - f.z))); } n++; } for (const o of [...this.ob]) if ((o.k === 'man' || o.k === 'fir') && hypot(o.x - H.x, o.z - H.z) < R) this.break_(o, atan2(o.x - H.x, o.z - H.z), true); if (n) G.stat.shell = (G.stat.shell ?? 0) + n;
  }
  /** 埋住：头上顶一坨雪，晕着，乖乖滑到前头排队 */
  bury(f, r, a, pow) { const { G } = this, F = G.foes; f.snow = 1; f.hp = min(f.hp, f.K.low); f.fl = 1; F.drop(f); f.dz = 9; F.fling(f, a ?? r + rand(-0.3, 0.3), pow ?? 4, true); if (pow) f.vy = 5.6; f.dz = 9; f.q = this.nq = (this.nq ?? 0) + 1; G.fx.burst(f.x, 0.8, f.z, { n: 6, colors: [0xffffff, 0xdfeaff], r: 0.5, speed: [1, 4], up: [2, 6], size: [0.3, 0.7], life: [0.3, 0.6], shape: SH.puff, g: 5, drag: 1.4, grow: true }); }
  /** 松手，喷出去 */
  shoot(lv) {
    if (this.G.hero.form === 'crust') this.crackle(lv); const { G } = this, H = G.hero, [T, v] = BOOST[lv - 1]; this.go = { t: 0, T, v, lv, hit: new Set(), n: 0, full: H.full, left: 9 }; H.sw = H.st = null; H.inv = max(H.inv, T + 0.3); G.stat.drift++; if (lv > 2) { this.av = min(22, this.av + 1.5); G.audio.play('hero_yay'); } G.audio.play('dash'); G.audio.play('leap', { dur: 0.5 }); G.view.zoomPunch(-0.03 - lv * 0.02); G.view.shake(0.15 * lv); G.fx.ring(H.x, H.z, 2 + lv, { color: [0xffffff, 0x8ff0ff, 0xffe27a][lv - 1], life: 0.35, width: 0.3 }); G.fx.dust(H.x, 0.2, H.z + 0.6, 5 + lv * 4, 1.2, 0xffffff); H.sq = 0.8; const L = this.row(); this.lane = L.length ? clamp(L[0].x - this.off(L[0].z), -6, 6) : clamp(H.x - this.off(H.z), -5, 5);
  }
  row() { return this.G.foes.L.filter((f) => f.snow).sort((a, b) => a.q - b.q); }
  /** 喷着的时候：剑朝前，埋住的一只只串上 */
  boosting(dt) {
    const { G } = this, H = G.hero, F = G.foes, g = this.go; g.t += dt; const r = this.road(H.z - 2); H.a = r; H.grip = r; H.B.tilt = damp(H.B.tilt, 0, 20, dt); H.B.push = 0.5; const s = sin(r), c = cos(r), len = H.len + 0.5; for (const f of [...F.L]) { if (g.hit.has(f) || f.st === 'spawn') continue; const dx = f.x - H.x, dz = f.z - H.z, al = dx * s + dz * c, sd = abs(dx * c - dz * s); if (al < -0.8 || al > len || sd > f.K.r + 1.1) continue; g.hit.add(f); if (F.ripe(f)) { H.full && !g.full && (g.full = true); H.skewer(f, clamp(al, 0.8, len), g); } else { F.hurt(f, 4, r + (dx * c - dz * s > 0 ? 1 : -1), 3, { how: 'stab' }); G.fx.hit(f.x, 0.9, f.z, r, 0xffffff, 3); } }
    for (const o of [...this.ob]) if (o.k !== 'flag' && o.k !== 'ramp' && abs(o.z - H.z) < 4 && o.x !== undefined && hypot(o.x - H.x, o.z - H.z) < o.r + 1.1) this.break_(o, atan2(o.x - H.x, o.z - H.z), true); if (Math.random() < dt * 50) G.fx.burst(H.x + rand(-0.4, 0.4), 0.2, H.z + 0.8, { n: 1, colors: g.lv > 2 ? [0xffe27a, 0xffffff] : [0xffffff, 0xdff4ff], r: 0.3, ang: r + PI, spread: 0.3, speed: [5, 11], up: [1, 3], size: [0.4, 0.8], life: [0.25, 0.45], shape: SH.puff, g: 3, drag: 1.4, grow: true });
    const more = this.row().some((f) => f.z < H.z && H.z - f.z < len + 9); if (g.t >= g.T && !(more && g.t < g.T + 0.7 && !H.full)) { this.go = null; H.grip = undefined; G.stat.stab = max(G.stat.stab, g.n); G.stat.line = max(G.stat.line, g.n); if (g.n >= 4) { G.fx.text(H.x, 2.8, H.z, `一口气串 ${g.n} 只`, { color: '#ffd84a', size: 24 + min(14, g.n), life: 1 }); G.audio.play('hero_yay'); } }
  }
  // ———— 每帧 ————
  update(dt) {
    const { G } = this, H = G.hero, F = G.foes, s = ACT[this.sec]; F.max = s.atk; if (this.fin) return;
    if (this.d >= this.end[this.sec] - 6 && this.sec < 3) { this.sec++; this.saved = this.end[this.sec - 1] - 6; G.audio.play('pick'); G.hud.say(['', '前面有跳台，喷得越猛飞得越远', '雪崩来了，一个弯都别漏', '最后一个弯，一直按住别松手'][this.sec], 3.2); if (this.sec === 2) { G.audio.play('dock', { i: 0 }); G.audio.music('boss'); G.view.mood('dawn', 5); G.view.shake(0.8); this.av = 15; } if (this.sec === 3) { this.big(); } }
    if (!H.co && this.sec < 3) { this.ft -= dt; const g = this.turn, to = g.s0 - this.d; if (this.ft <= 0 && F.alive < 11 && (to > 14 || this.in_)) { this.ft = ACT[this.sec].ft; this.pack(); } }
    if (this.herd > 0 && this.in_ && (this.hr -= dt) <= 0) { this.hr = 0.2; this.herd--; const z = rand(-15, -9), f = F.add('jelly', this.off(z) + rand(-6, 6), z, { y: rand(4, 6) }); f.o = this.off(z); }
    if (this.sec === 3 && this.d > this.seg.at(-1).s1 - 1 && !H.co) this.finale();
    const rest = s.last ? 8.4 : s.slide ? 9.6 : 21; this.av = this.av < rest ? min(rest, this.av + dt * 0.9) : max(rest, this.av - dt * 2.4); if (this.av < H.z + 1.6 && !H.co && !this.air) { if (H.hit(PI, null, 1)) { G.fx.dust(H.x, 0.4, H.z + 1, 8, 1.2, 0xffffff); } this.av = max(this.av, H.z + 5); }
  }
  pack() { const F = this.G.foes, bk = ACT[this.sec].back; if (bk && Math.random() < bk && !F.L.some((f) => f.back)) { const f = F.add('boar', this.off(5) + pick([-1, 1]) * rand(3.5, 6), 6.5, { st: 'go', y: 0, hard: 1.6, more: { back: true } }); f.a = PI; f.wait = 0.5; f.o = this.off(6.5); this.G.audio.play('voice', { k: 'boar', do: 'poke' }); } const w = pick(ACT[this.sec].foe), u0 = rand(-4, 4); for (const k in w) for (let i = 0; i < w[k]; i++) { const z = rand(-24, -18) - i * 0.6, f = F.add(k, this.off(z) + clamp(u0 + rand(-3.4, 3.4), -7, 7), z, { st: 'go', y: 0, hard: 1 + this.sec * 0.12 }); f.a = 0; f.o = this.off(z); } }
  tick(dt) {
    const { G } = this, H = G.hero, F = G.foes, s = ACT[this.sec], live = G.game.state === 'play' || G.game.seq; this.t += dt; const g = this.go, want = this.stop ? 0 : !live ? 5 : H.dead ? 3 : s.v + (g ? g.v : 0) - (this.hold ? 0.8 : 0) + (this.air ? 2 : 0) + (this.rush ?? 0); this.v = damp(this.v, want, this.stop ? this.stop : g ? 9 : 2.2, dt); const dz = this.v * dt, dx = -(this.at_(this.d + dz) - this.at_(this.d)) * this.amp; this.d += dz; this.dz = dz;
    for (const q of G.fx.parts.p) if (!q.wave && q.t >= 0 && !q.still) { q.z += dz * 0.8; q.x += dx * 0.8; } else if (q.shape === SH.crack || q.shape === SH.spot) { q.z += dz; q.x += dx; } for (const q of G.debris.list) { q.pos.z += dz; q.pos.x += dx; } for (const q of this.gr) { q[0] += dx; q[1] += dz; } if ((this.dig = (this.dig ?? 0) - dt) < 0 && this.gr.length && !this.gr[0][3]) { const q = this.gr[0]; this.gr.unshift([q[0], q[1], 0, 1]); }
    for (const w of [...this.wv]) { w.t += dt; w.x += w.vx * dt + dx * 0.55; w.z += w.vz * dt + dz * 0.55; if (w.t > w.T) { this.wv.splice(this.wv.indexOf(w), 1); if (Math.random() < 0.6) G.fx.burst(w.x, 0.4, w.z, { n: 2, colors: [0xffffff, 0xdfeaff], r: 0.6, speed: [1, 3], up: [1, 3], size: [0.5, 1], life: [0.3, 0.5], shape: SH.puff, g: 4, drag: 1.4, grow: true }); } }
    // 怪跟着雪道走；埋住的在前头排成一溜
    const L = this.row(); for (const f of [...F.L]) { const o = this.off(f.z); if (f.o !== undefined) { f.x += o - f.o; if (f.fx !== undefined) { f.fx += o - f.o; } } f.o = this.off(f.z); if (f.snow && f.st !== 'air') { const i = L.indexOf(f), z = H.z - H.len - 2.2 - i * (s.last ? 0.85 : 1.15) + (g ? min(H.len + 4, (g.t / g.T) * (H.len + 6)) : 0), u = this.lane ?? (this.hold ? this.hold.dir * 1.5 : 0); if (!g) f.z = damp(f.z, z, 5, dt); else f.z += min(g.v, 10) * dt * 0.8; f.x = damp(f.x, this.off(f.z) + (g || this.hold ? u : clamp(f.x - this.off(f.z), -5, 5)), 6, dt); f.a = this.road(f.z) + PI; if (!this.hold && !g) { f.loose = (f.loose ?? 0) + dt; if (f.loose > 1.6) { f.snow = 0; f.dz = 0.6; f.loose = 0; G.fx.pop(f.x, 1.2, f.z, 0xffffff, 0.8); } } else f.loose = 0; } if (f.back && f.st === 'go') { f.z = damp(f.z, 4.6, 3, dt); f.a = PI; } if (f.z > 13) F.gone(f); }
    for (const q of F.drops) { q.z += dz * 0.15; } if (g) this.boosting(dt); this.slot();
    // 跳台
    const A = this.air; if (A) { A.t += dt; const k = A.t / A.T; H.fly = true; H.y = A.y0 * (1 - k) + 4 * A.h * k * (1 - k); H.inv = max(H.inv, 0.12); H.twist = -PI * 2 * smooth(clamp((k - 0.12) / 0.7, 0, 1)); if (k >= 1) this.land(); } else if (!H.co) { let up = 0; for (const o of this.ob) if (o.k === 'ramp' && abs(H.x - o.x) < 2.8) { const t = (o.z + 2.1 - H.z) / 4.2; if (t > 0 && t < 1) up = max(up, 0.1 + 1.6 * t * t); if (t >= 1 && t - dz / 4.2 < 1) { this.jump(1.65); break; } } H.fly = up > 0; if (up) H.y = up; }
    this.spray(dt, live); if (this.av < 17 && live && Math.random() < dt * 26) { const x = this.off(this.av) + rand(-12, 12); G.fx.burst(x, rand(0.4, 2.4), this.av + 0.6, { n: 1, colors: [0xffffff, 0xdfeaff], r: 1, ang: PI, spread: 0.6, speed: [1, 4], up: [1, 4], size: [0.9, 1.7], life: [0.4, 0.8], shape: SH.puff, g: 2, drag: 1, grow: true, a: 0.9 }); G.view.trauma = max(G.view.trauma, 0.1 + 0.16 * clamp((12 - this.av) / 6, 0, 1)); }
    // 雪人、树擦着碰着就碎，不算撞
    if (live && !H.co && H.y < 0.9) for (const o of [...this.ob]) if ((o.k === 'man' || o.k === 'fir') && hypot(o.x - H.x, o.z - H.z) < o.r + 0.5) this.break_(o, PI, false, o.k === 'fir'); if (H.co && H.extra.some((e) => e.k === 'boar')) for (const o of [...this.ob]) if (o.k !== 'ramp' && hypot(o.x - H.x, o.z - H.z) < 3.2) this.break_(o, atan2(o.x - H.x, o.z - H.z), true);
  }
  jump(h) { const { G } = this, H = G.hero, v = this.v; this.air = { t: 0, T: 0.8 + v * 0.018, h: 1.6 + v * 0.14, y0: h }; H.fly = true; G.stat.air = max(G.stat.air, this.air.T); if (this.go) this.go.T += 0.5; G.audio.play('leap', { dur: 0.6 }); G.audio.play('hero_yay'); G.view.zoomPunch(-0.05); G.fx.ring(H.x, H.z, 3, { color: 0xffffff }); G.fx.dust(H.x, 0.3, H.z, 6, 0.8, 0xffffff); }
  land() { const { G } = this, H = G.hero, R = 3.6 + this.air.h * 0.55; this.air = null; H.fly = false; H.y = 0; H.twist = 0; H.inv = max(H.inv, 0.5); G.fx.ring(H.x, H.z, R + 0.8, { color: 0xffffff, life: 0.45, width: 0.35 }); G.fx.dust(H.x, 0.2, H.z, 14, 1.4, 0xffffff); G.view.shake(0.55); G.view.zoomPunch(0.05); G.audio.play('dock', { i: 1 }); for (const f of [...G.foes.L]) if (hypot(f.x - H.x, f.z - H.z) < R + 1.5) this.bury(f, this.road()); H.sq = 0.7; }
  // ———— 最后一个弯：一整群全埋，按得越久剑越长，出弯一口气串到悬崖边，飞过去 ————
  big() { const { G } = this, F = G.foes; for (const f of [...F.L]) if (!f.snow) F.gone(f); this.herd = 26; this.hr = 0.6; G.view.mood('gold', 4); }
  finale() {
    const { G } = this, H = G.hero, V = G.view, me = this, F = G.foes; for (const f of [...F.L]) if (!f.snow) { f.st = 'dizzy'; f.y = 0; this.bury(f, this.road()); } if (H.form === 'crust') this.crackle(3, 11); this.herd = 0; this.fin = true; this.cliff = this.d + 74; G.game.quiet = true; G.hud.goal(''); this.hold = null; this.go = null; H.grip = undefined; H.sw = H.st = null; H.inv = 99; H.busy = true; H.B.tilt = 0; const keep = H.stretch;
    H.co = (function* () {
      let t = 0, n = 0; me.rush = 13; G.audio.play('hero_big'); G.audio.play('dash'); V.zoomPunch(-0.08); G.fx.ring(H.x, H.z, 6, { color: 0xffe27a, life: 0.4 }); H.stretch = max(keep, 3); me.add('ramp', 0, 0, { a: 0, s: 1.7 }); Object.assign(me.ob.at(-1), { s_: me.cliff - 4, u: 0 });
      const L = me.row(); while (me.d < me.cliff - 7) { const dt = yield; t += dt; const r = me.road(); H.a = H.B.a = r; H.B.push = 0.6; H.x = damp(H.x, me.off(H.z), 5, dt); H.z = damp(H.z, 0.4, 3, dt); H.y = 0; for (const f of [...L]) { const i = L.indexOf(f); f.z += 9 * dt; f.x = damp(f.x, me.off(f.z), 8, dt); if (H.z - f.z < H.len + 0.3 || me.d > me.cliff - 12) { L.splice(i, 1); F.gone(f); n++; G.stat.skewer++; H.pax.push({ k: f.k, u: min(H.len / 1.7 - 0.5, 0.9 + n * 0.3), ph: rand(6), wob: 1 }); G.fx.pierce(f.x, f.z, r, 0x8fe0ff); G.audio.play('skewer'); G.audio.play('blip', { n: min(16, n) }); V.shake(0.12); H.stretch = min(12, H.stretch + 0.35); G.hud.sword(true); } } if (Math.random() < 0.8) G.fx.dust(H.x, 0.2, H.z + 1, 1, 0.8, 0xffffff); }
      G.stat.last = n; G.stat.stab = max(G.stat.stab, n); G.stat.max = max(G.stat.max, H.m + H.stretch * 1.7); const T = 1.7; G.slow(0.4, 0.8); G.audio.play('leap', { dur: 0.9 }); G.audio.play('hero_yay'); H.fly = true; me.rush = (GAP + 13 - me.v * 0) / T - ACT[3].v; me.v = (GAP + 13) / T; t = 0; const y0 = 2.4; while (t < T) { const dt = yield; t += dt; const k = min(1, t / T); H.y = y0 * (1 - k) + 4 * 6.4 * k * (1 - k); H.a = H.B.a = me.road(); H.twist = -PI * 2 * smooth(clamp((k - 0.1) / 0.75, 0, 1)); me.av = min(me.av, 9); H.z = damp(H.z, 0.5, 3, dt); if (Math.random() < 0.7) G.fx.burst(H.x, H.y, H.z, { n: 1, colors: [0xffe27a, 0xffffff, 0x8ff0ff], r: 2, speed: [0.2, 1], up: [-3, 3], size: [0.14, 0.3], life: [0.3, 0.6], shape: SH.streak, g: 0 }); }
      H.y = 0; H.fly = false; H.twist = 0; me.rush = 0; me.stop = 2.6; V.shake(1); V.zoomPunch(0.12); G.hold(0.08); G.audio.play('dock', { i: 1 }); G.audio.play('plant'); G.fx.ring(H.x, H.z, 7, { color: 0xffffff, life: 0.5, width: 0.35 }); G.fx.dust(H.x, 0.2, H.z, 18, 1.6, 0xffffff); me.pour = 0;
      t = 0; while (t < 1.5) { const dt = yield; t += dt; const r = me.road(); H.a += wrapAng(r - 1.3 - H.a) * min(1, dt * 9); H.B.a = r - 1.1 - 0.7 * min(1, t * 2); H.B.tilt = damp(H.B.tilt, 0.12, 9, dt); me.pour += dt; if (me.v > 1) { me.wv.push({ x: H.x - 1, z: H.z - 0.5, vx: rand(-9, -3), vz: rand(-9, 2), r: rand(0.8, 1.4), t: 0, T: 0.7, a: rand(6) }); me.gr.unshift([H.x + sin(H.B.a) * H.len, H.z + cos(H.B.a) * H.len, 0.4]); me.dig = 0.05; } if (Math.random() < 0.6) V.trauma = max(V.trauma, 0.25); }
      G.audio.play('winbig'); t = 0; while (t < 0.9) { const dt = yield; t += dt; me.pour += dt; H.a += wrapAng(0.2 - H.a) * min(1, dt * 6); H.B.tilt = damp(H.B.tilt, 0, 6, dt); H.stretch = max(0, H.stretch - dt * 12); } H.stretch = 0; H.B.tilt = 0; G.game.quiet = false; G.game.cheer();
    })();
  }
  // ———— 镜头、界面 ————
  cam(asp, tan) { const H = this.G.hero, tall = asp < 1, D0 = tall ? max(34, 13.5 / (2 * tan * asp)) : 34 + min(9, H.len * 0.45), f = this.fin ? 1.14 : this.air ? 1.07 : this.go ? 1.05 : 1; return { x: H.x * 0.4 + this.off(tall ? -9 : -12) * (tall ? 0.6 : 0.5), z: tall ? -4.8 : -4.6, D: D0 * f, k: 3.4, pitch: tall ? 0.82 : 0.72 }; }
  box() { const x = this.off(-10) * 0.5; return { x0: x - 24, x1: x + 24, z0: -36, z1: 13, tall: [[x, 9, -14]] }; }
  meter() { return { k: clamp(this.d / this.END, 0, 1), n: ACT[this.sec].n, img: 'man', coin: `${min(this.turn.b + 1, this.seg.length)}/${this.seg.length}`, ci: 'fir' }; }
  goal(t) { if (this.sec || this.fin || this.air) return this.sec === 3 && !this.fin ? (t ? '一直按住<b>斩</b>' : '一直按住左键<b>斩</b>') : ''; const g = this.turn, to = g.s0 - this.d; if (g.b > 5) return ''; if (this.hold && (this.d > g.s1 - 3 || this.hold.c >= 1)) return '<b>松手</b>，喷出去'; if (this.hold) return '按住别放，冰越结越厚'; if (to < 11 && this.d < g.s1) return t ? '大弯，按住<b>斩</b>' : '大弯，按住左键<b>斩</b>'; return ''; }
  info() { return [this.sec, floor((this.turn.b) / 3) * 3, this.fin ? 'fin' : 0]; }
  draw() {
    const { G } = this, A = G.arch, t = this.t, dyn = (k, ...q) => A.get(k).dyn.push(this.m(...q), null, 0), O = new Float32Array(25), cl = this.cliff ?? 1e9, off = this.d % (LEN * NC);
    for (const c of this.ch) {
      let z = off - c.i * LEN; while (z > 26 + LEN) z -= LEN * NC; while (z < 26 + LEN - LEN * NC) z += LEN * NC; if (c.z !== undefined && z < c.z - 20) c.L = this.side(); c.z = z; c.m.position.z = z; const Y = new Float32Array(25); for (let j = 0; j < 25; j++) { const zz = z - LEN * j / 24, s = this.d + Z0 - zz; O[j] = this.off(zz); Y[j] = s > cl && s < cl + GAP ? -60 : 0; }
      const p = c.m.geometry.attributes.position, a = p.array, b = c.base; for (let i = 0, k = 0; i < c.row.length; i++, k += 3) { a[k] = b[k] + O[c.row[i]]; a[k + 1] = b[k + 1] + Y[c.row[i]]; } p.needsUpdate = true;
      for (const q of c.L) { const zz = z + q.z, s = this.d + Z0 - zz; if (zz < 20 && zz > -84 && !(s > cl - 3 && s < cl + GAP + 3)) dyn(q.k, q.x + this.off(zz), q.y, zz, q.s, q.a); }
    }
    for (const o of this.ob) { if (o.z < -62 || o.z > 19) continue; const up = min(1, (o.z + 62) / 6), y = o.k === 'fir' || o.k === 'flag' ? 0.85 : 0; dyn(o.k, o.x, y, o.z, o.s * max(0.05, up), o.k === 'ramp' ? this.road(o.z) + PI : o.a, 1, 0, o.k === 'flag' ? sin(t * 5 + o.z) * 0.05 : 0); }
    for (const w of this.wv) { const k = w.t / w.T, y = sin(min(1, k * 1.15) * PI) * (1.2 + w.r * 1.5); dyn('puff_', w.x, max(0, y) + w.r * 0.2, w.z, w.r * (0.6 + 0.7 * min(1, k * 3)) * (k > 0.75 ? (1 - k) * 4 : 1), w.a + t * 3, 1, t * 5); }
    for (const f of G.foes.L) if (f.snow) dyn('puff_', f.x, f.y + (f.K.small ? 0.95 : 1.7), f.z, f.K.small ? 0.5 : 0.85, f.ph, 0.75);
    this.under(t); const g = this.cut.geometry, p = g.attributes.position, L = this.gr; for (let i = 0; i < 90; i++) { const q = L[min(i, L.length - 1)] ?? [0, 99, 0], n = L[min(i + 1, L.length - 1)] ?? q, dx = n[0] - q[0], dz = n[1] - q[1], l = hypot(dx, dz) || 1, w = q[2]; p.setXYZ(i * 2, q[0] - dz / l * w, 0.16, q[1] + dx / l * w); p.setXYZ(i * 2 + 1, q[0] + dz / l * w, 0.16, q[1] - dx / l * w); } p.needsUpdate = true; this.cut.visible = L.length > 1;
  }
  side() { return Array.from({ length: 26 }, (_, i) => { const x = (i & 1 ? -1 : 1) * (i < 12 ? rand(12, 16) : rand(15, 34)), z = -rand(LEN); return { x, z, y: height(x, z) - 0.15, s: rand(1.1, 1.9), a: rand(6), k: Math.random() < 0.88 ? 'fir' : 'stone' }; }); }
  under(t) {
    const { G } = this, A = G.arch, H = G.hero; if (H.board && G.game.state !== 'title') { const h = this.hold, lean = h ? -h.dir * 0.42 * min(1, h.t * 4) : clamp(-H.vx * 0.045, -0.4, 0.4); M.compose(P.set(H.x, H.y + 0.2, H.z + 0.15), Q.setFromEuler(E.set(-PI / 2, H.a + (H.twist ?? 0), lean, 'YXZ')), S.set(0.62, 0.92, 0.62)); M.multiply(OFF); A.get('slab').dyn.push(M, null, 0); }
    if (this.av < 19 || this.pour !== undefined) for (let i = 0; i < 26; i++) { const p = this.pour, x = -13 + (i % 13) * 2.17 + (i > 12 ? 1 : 0), r = i > 12 ? 1.9 : 1.35, w = sin(t * 3 + i * 1.7) * 0.4; let z = this.av + (i > 12 ? 2.1 : 0.9) + w, y = r * 0.6 + (i > 12 ? 1.5 : 0) + abs(w) * 0.5; if (this.cliff && this.d + Z0 - z > this.cliff - 1) { z = this.d + Z0 - this.cliff + 0.5 + (i > 12 ? 2 : 0); const f = ((t * 0.9 + i * 0.37) % 1); z -= f * 5; y -= f * f * 26; if (z > 30) continue; } A.get('ball').dyn.push(this.m(x + this.off(z), y, z, r, i, 1, -t * 6 + i), null, 0); }
  }
  face() { return null; }
  /** 自动试玩用：弯里按住，出弯松手。打法越弱，按得越晚、松得越没准 */
  bot(act, skill) {
    const g = this.turn, H = this.G.hero; if (this.bk !== g.b) { this.bk = g.b; const e = [5, 2.6, 0.8][skill]; this.b0 = g.s0 - 1 + rand(0, e * 1.6); this.b1 = g.s1 + rand(-e * 0.7, e * 0.8); } act.x = act.z = 0; act.slash = this.d > this.b0 && this.d < this.b1 && !this.go; if (this.d < this.b0 - 2 || !act.slash) { if (this.G.foes.L.some((f) => hypot(f.x - H.x, f.z - H.z) < H.len + 1)) act.slash = act.slash || (floor(this.t * 5) & 1) === 0 && this.d < this.b0 - 4; }
  }
}
const OFF = new THREE.Matrix4().makeTranslation(0, -1.1, 0);
