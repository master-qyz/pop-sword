// 滑雪。踩着石门的门板一路往下冲：人待在画面里，雪地往后跑，所以斩、刺、放、怪的打法一样不变。
// 树能砍（剑越长一刀砍得越宽），石头只能躲或者从跳台飞过去；撞一下，身后的雪崩就追近一截。怪撞上树自己晕。
import * as THREE from 'three';
import { toonMesh, toonMat } from '../../engine/toon.js';
import { merge } from '../../engine/geo.js';
import { clamp, damp, rand, ease, smooth, pick } from '../../engine/util.js';
import { SH } from '../../engine/fx.js';
const { sin, cos, hypot, atan2, PI, min, max, abs } = Math, M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), E = new THREE.Euler(0, 0, 0, 'YXZ');
const LANE = 8.6, LEN = 36, NC = 4, AHEAD = -52, ss = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** 一段一段：到多少米、多快、隔多远来一拨、来什么（越靠后越密）、几个能同时出手、怪几秒来一拨 */
const SEC = [
  { to: 330, n: '练习坡', v: 11, gap: [13, 17], mix: { trees: 5, men: 2, gate: 2 }, atk: 1, foe: [{ jelly: 4 }, { jelly: 5 }], ft: 7 },
  { to: 800, n: '老松林', v: 12.5, gap: [11, 14], mix: { trees: 4, wall: 3, rocks: 2, ramp: 2 }, atk: 2, foe: [{ jelly: 5 }, { jelly: 4, boar: 1 }], ft: 7.5 },
  { to: 1300, n: '旗门道', v: 15, gap: [11, 13], mix: { gate: 7, rocks: 2, ramp: 2, wall: 1 }, atk: 2, foe: [{ jelly: 5 }, { jelly: 4, frog: 1 }, { jelly: 4, boar: 1 }], ft: 7.5 },
  { to: 1950, n: '雪崩', v: 17.5, gap: [11, 13.5], mix: { trees: 2, wall: 3, rocks: 3, ramp: 3, gate: 3, men: 1 }, atk: 3, foe: [{ jelly: 5, boar: 1 }, { jelly: 5, frog: 1 }, { jelly: 4, fire: 1 }], ft: 6.5, slide: true },
], END = SEC.at(-1).to;
const height = (x, z) => { const a = abs(x), k = ss(8.8, 22, a), w = z / LEN * PI * 2, q = sin(w + x * 0.35) * 0.5 + sin(w * 2 - x * 0.7 + 1) * 0.3 + sin(w * 3 + x) * 0.2; return k * 11 + q * ss(9.5, 17, a) * 1.3 + ss(8.7, 9.8, a) * (0.6 + 0.2 * sin(w * 4 + x)) + q * 0.05; };
function snow() {
  const X = []; for (let x = -34; x <= 34; x += abs(x) < 11 ? 1 : 2) X.push(x); const nz = 24, n = X.length, p = [], nn = [], ix = []; for (let j = 0; j <= nz; j++) for (const x of X) { const z = -LEN * j / nz, e = 0.4, dx = (height(x + e, z) - height(x - e, z)) / (2 * e), dz = (height(x, z + e) - height(x, z - e)) / (2 * e), l = hypot(dx, 1, dz); p.push(x, height(x, z), z); nn.push(-dx / l, 1 / l, -dz / l); }
  for (let j = 0; j < nz; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1; ix.push(a, b, c, b, d, c); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nn), 3)); g.setIndex(ix);
  const c1 = new THREE.Color(0x7fa3dc), c2 = new THREE.Color(0xbdd3f4), c3 = new THREE.Color(0xffffff); return merge([{ g, c: 0xffffff, m: { k: 'snow', ink: 0 }, paint: (x, y, z, c) => { const w = z / LEN * PI * 2, t = 0.5 + 0.5 * sin(x * 1.1 + sin(w) * 2.2) * sin(w * 3 + x * 0.4), rut = ss(0.75, 0.1, abs(abs(x - sin(w) * 1.6) - 1.2)) * (abs(x) < 9 ? 1 : 0); c.copy(c2).lerp(c1, 0.2 + 0.35 * t).lerp(c3, ss(8.6, 10.2, abs(x)) * 0.95); if (abs(x) < 11) c.lerp(c1, rut * 0.45); } }]);
}
let GEO = null;
export class Ski {
  constructor(G) { this.G = G; this.S = SEC; this.END = END; this.grown = 4; this.song = 'ice'; this.dead = '雪崩可不等人。从这一段接着滑。'; this.d = 0; this.v = 8; this.ob = []; this.at = 34; this.ft = 5; this.t = 0; this.av = 22; this.sec = 0; this.saved = 0; this.boost = 0; this.near = 0; }
  load() {
    const { G } = this; G.world.flat({ x0: -LANE, x1: LANE, z0: -10.5, z1: 6 }); this.grp = new THREE.Group(); G.view.scene.add(this.grp); this.mat = toonMat(); const geo = this.ground(); this.ch = Array.from({ length: NC }, (_, i) => { const m = toonMesh(geo, { mat: this.mat, outline: false, shadow: false }); m.receiveShadow = true; m.frustumCulled = false; this.grp.add(m); return { m, i, L: this.side() }; });
    for (let i = 0; i < 3; i++) this.put1(-36 - i * 10);
  }
  ground() { return (GEO ??= snow()); }
  start() { const { G } = this; Object.assign(G.stat, { trees: 0, gates: 0, crash: 0, air: 0 }); G.view.mood('day', 0.01); G.hero.board = true; G.hud.say('树能<b>斩</b>，石头只能躲，或者从跳台飞过去', 4.5); }
  leave() { const { G } = this; G.view.scene.remove(this.grp); this.mat.dispose(); G.hero.board = false; G.hero.fly = false; G.hero.twist = 0; }
  retry() { const { G } = this; this.d = this.saved; this.ob = []; this.v = 9; this.av = 24; this.boost = 0; this.at = 26; this.ft = 3; this.air = null; G.hero.fly = false; G.hero.board = true; for (let i = 0; i < 3; i++) this.put1(-28 - i * 10); }
  put() { const H = this.G.hero; H.x = 0; H.z = 1.5; H.a = H.B.a = PI; }
  /** 两边坡上的树，跟着各自那块地走 */
  side() { return Array.from({ length: 24 }, (_, i) => { const x = (i & 1 ? -1 : 1) * (i < 12 ? rand(10.6, 14) : rand(13, 29)), z = -rand(LEN); return { x, z, y: height(x, z) - 0.15, s: rand(1, 1.75), a: rand(6), k: Math.random() < 0.86 ? 'fir' : 'stone' }; }); }
  // ———— 摆东西 ————
  add(k, x, z, o = {}) { const R = { fir: 0.62, stone: 0.95, man: 0.7, flag: 0.2, ramp: 0, fence: 0.85, bale: 0.85, bush: 0.75 }, s = o.s ?? 1; this.ob.push({ k, x, z, s, r: R[k] * s, a: o.a ?? (k === 'man' ? 0 : rand(6)), ...o }); }
  put1(z = AHEAD) {
    const s = this.S[this.sec], L = Object.entries(s.mix); let r = rand(L.reduce((a, q) => a + q[1], 0)), k = L[0][0]; for (const [n, w] of L) { if ((r -= w) <= 0) { k = n; break; } } if (k === this.lastk && (k === 'ramp' || k === 'rocks')) k = 'trees'; this.lastk = k; const X = () => rand(-7.4, 7.4);
    if (k === 'trees') { for (let i = 0, n = 5 + this.sec; i < n; i++) this.add('fir', X(), z - rand(7), { s: rand(0.95, 1.25) }); }
    else if (k === 'wall') { const rows = this.sec > 2 ? 2 : 1; for (let j = 0; j < rows; j++) for (let x = -8.2; x <= 8.3; x += 1.62) this.add('fir', x + rand(-0.2, 0.2), z - j * 1.7 + rand(-0.25, 0.25), { s: rand(1, 1.2) }); }
    else if (k === 'men') { const x = X() * 0.7, sg = x > 0 ? -1 : 1; for (let i = 0; i < 6; i++) this.add('man', clamp(x + sg * i * 0.9, -8, 8), z - i * 1.5, { s: 1 }); }
    else if (k === 'gate') { const x = this.gx = clamp((this.gx ?? 0) + rand(3.5, 6) * ((this.gx ?? 0) > 0 ? -1 : 1), -5.6, 5.6); this.add('flag', x - 2.3, z, { a: PI, gate: 1, s: 1.15, side: -1 }); this.add('flag', x + 2.3, z, { a: 0, s: 1.15, side: 1 }); this.ob.push({ k: 'pass', x, z, r: 0, s: 1 }); }
    else if (k === 'rocks') { const hole = rand(-6, 6); for (let x = -8.2; x <= 8.3; x += 2) if (abs(x - hole) > 2.2) this.add('stone', x + rand(-0.3, 0.3), z + rand(-0.4, 0.4), { s: rand(1, 1.25) }); }
    else { const x = rand(-5.4, 5.4); this.add('ramp', x, z, { a: 0 }); const n = 2; for (let j = 0; j < n; j++) for (let q = -8.2; q <= 8.3; q += 2.05) if (j || abs(q - x) > 2.6 || this.sec > 1) this.add('stone', q + rand(-0.2, 0.2), z - 5 - j * 1.9, { s: 1.15 }); this.gapN = 5; }
  }
  foes() { const { G } = this, F = G.foes, s = this.S[this.sec]; if (F.alive > 9) return; const w = pick(s.foe), x0 = rand(-6, 6); for (const k in w) for (let i = 0; i < w[k]; i++) { const f = F.add(k, clamp(x0 + rand(-3, 3), -8, 8), rand(-24, -19) - i * 0.5, { st: 'go', y: 0, hard: 1 + this.sec * 0.12 }); f.a = 0; } }
  // ———— 每帧 ————
  update(dt) {
    const { G } = this, H = G.hero, F = G.foes, s = this.S[this.sec]; F.max = s.atk; if (this.d >= s.to) { if (this.sec < this.S.length - 1) { this.sec++; this.saved = s.to; this.saveG = H.grown; G.hud.say(['', '进林子了，一排树就一刀<b>斩</b>开', '从旗门中间钻过去，会加速', '雪崩来了，别被追上'][this.sec], 3.4); G.audio.play('pick'); if (this.S[this.sec].slide) { G.audio.play('dock', { i: 0 }); G.audio.music('boss'); G.view.mood('dawn', 5); G.view.shake(0.8); this.av = 15; } } else { this.finale(); return; } }
    this.at -= this.v * dt; if (this.at <= 0 && this.d < this.END - 60) { this.put1(); this.at = rand(...s.gap) + (this.gapN ?? 0); this.gapN = 0; } if (!H.co) this.ft -= dt; if (this.ft <= 0 && this.d < this.END - 90) { this.ft = s.ft; this.foes(); }
    // 雪崩：撞一次近一截，滑得顺就甩开
    const rest = s.slide ? 9.2 : 20; this.av = this.av < rest ? min(rest, this.av + dt * 0.75) : max(rest, this.av - dt * 2.4); if (this.av < H.z + 1.6 && !H.co && !this.air) { if (H.hit(PI, null, 1)) { H.vz = -13; G.fx.dust(H.x, 0.4, H.z + 1, 8, 1.2, 0xffffff); } this.av = max(this.av, H.z + 4.5); }
  }
  tick(dt) {
    const { G } = this, H = G.hero, F = G.foes, s = this.S[this.sec], live = G.game.state === 'play' || G.game.seq; this.t += dt; this.boost = max(0, this.boost - dt); const want = this.stop ? 0 : live ? s.v + (this.boost > 0 ? 4.5 : 0) - (H.dead ? 9 : 0) : 5; this.v = damp(this.v, want, this.stop ? 2.2 : 1.6, dt); const dz = this.v * dt; this.d += dz; this.dz = dz;
    for (const q of G.fx.parts.p) if (!q.wave && q.t >= 0 && !q.still) q.z += dz * 0.8; else if (q.shape === SH.crack || q.shape === SH.spot) q.z += dz; for (const q of G.debris.list) q.pos.z += dz; for (const q of F.drops) q.z += dz * 0.15;
    for (const f of F.L) if (f.z > 15) F.gone(f);
    // 起跳、在空中、落地
    const A = this.air; if (A) { A.t += dt; const k = A.t / A.T; H.fly = true; H.y = A.y0 * (1 - k) + 4 * A.h * k * (1 - k); H.inv = max(H.inv, 0.12); H.twist = -PI * 2 * A.turn * smooth(clamp((k - 0.12) / 0.7, 0, 1)); if (k >= 1) this.land(); } else if (!H.co) { let up = 0; for (const o of this.ob) if (o.k === 'ramp' && abs(H.x - o.x) < 2.1) { const t = (o.z + 1.9 - H.z) / 3.8; if (t > 0 && t < 1) up = 0.1 + 1.5 * t * t; if (t >= 1 && t - dz / 3.8 < 1) { this.jump(1.55); break; } } H.fly = up > 0; if (up) H.y = up; }
    this.spray(dt, live);
    // 撞、钻旗门、怪撞树
    this.hits(dt, dz, live); this.wall(dt, live);
  }
  /** 脚下扬的雪、迎面的风 */
  spray(dt, live) {
    const { G } = this, H = G.hero; if (G.game.look !== 2 && H.y <= 0.05 && !H.co && live) { const k = abs(H.vx) * 0.12; if (Math.random() < dt * (16 + k * 30)) G.fx.burst(H.x - H.vx * 0.05, 0.1, H.z + 0.7, { n: 1 + (k > 0.5 ? 1 : 0), colors: [0xffffff, 0xe4f0ff], r: 0.4, ang: 0, spread: 0.8, speed: [2, 6], up: [1, 2.5 + k * 2], size: [0.25, 0.5 + k * 0.3], life: [0.3, 0.6], shape: SH.puff, g: 3, drag: 1.5, grow: true }); }
    if (Math.random() < dt * this.v * 2.2) { const x = rand(-13, 13); G.fx.parts.add({ x, y: rand(0.6, 3), z: rand(-20, -8), vx: 0, vy: 0, vz: this.v * 2.1, g: 0, drag: 0, size: rand(0.16, 0.26), life: rand(0.5, 0.9), t: 0, r: 1, gg: 1, b: 1, a: 0.8, shape: SH.streak, rot: 0, spin: 0, stretch: 0.2 }); }
  }
  hits(dt, dz, live) {
    const { G } = this, H = G.hero, F = G.foes, pig = this.mt > 0 || (H.co && H.extra.some((e) => e.k === 'boar')), st = H.st; for (const o of [...this.ob]) {
      o.z += dz + (o.v ?? 0) * dt; if (o.v) o.roll = (o.roll ?? 0) + (o.v + this.v) * dt; if (o.z > 20) { this.ob.splice(this.ob.indexOf(o), 1); continue; } if (o.k === 'ramp') continue; const dx = o.x - H.x, ez = o.z - H.z, d = hypot(dx, ez);
      if (o.k === 'pass') { if (!o.done && o.z > H.z - dz * 0.5) { o.done = true; if (abs(dx) < 2.5 && live) { G.stat.gates++; this.boost = 1.1; G.audio.play('blip', { n: min(14, (this.run = (this.run ?? 0) + 1) + 2) }); G.fx.text(H.x, 2.8, H.z, this.run > 2 ? `连过 ${this.run} 道` : '过门', { color: '#8ff0ff', size: 20 + min(12, this.run * 2), life: 0.8 }); G.fx.ring(H.x, H.z, 2.6, { color: 0x8ff0ff, life: 0.35 }); if (this.run % 5 === 0) H.heal(1); } else this.run = 0; } continue; }
      if (pig && d < 3.4) { this.break_(o, atan2(dx, ez), true); continue; } if (H.co && H.y < 2 && H.extra.length === 0 && d < 1.6 && o.k !== 'stone') { this.break_(o, atan2(dx, ez)); continue; }
      if (st && o.k !== 'stone' && o.k !== 'flag') { const s1 = sin(st.ang), c1 = cos(st.ang), al = dx * s1 + ez * c1; if (al > -0.6 && al < H.len && abs(dx * c1 - ez * s1) < o.r + 0.5) { this.break_(o, st.ang); continue; } }
      if (d < o.r + 0.42 && H.y < 0.9 && !H.co && live && !H.dead) { const was = H.inv <= 0; if (o.k !== 'stone') this.break_(o, PI, false, true); else if (was) { G.fx.spark(o.x, 0.8, o.z, 0, 0xffffff, 10); o.r = 0; } if (o.k === 'flag') continue; if (H.hit(0, null)) { G.stat.crash++; this.run = 0; this.av -= 2.6; this.v *= 0.55; G.audio.play('thud', { vol: 1 }); G.view.shake(0.5); if (o.k === 'stone') { H.vx = (dx > 0 ? -1 : 1) * 9; } } continue; }
      if (o.k === 'flag') continue; for (const f of F.L) if (f.y < 1 && f.st !== 'spawn' && hypot(f.x - o.x, f.z - o.z) < o.r + f.K.r * 0.7) { if (o.k !== 'stone') this.break_(o, 0, false, true); f.hp = min(f.hp, f.K.low); f.dz = 3; F.drop(f); F.fling(f, rand(-0.8, 0.8), 1.4, true); G.fx.stars(f.x, 1.2, f.z, 4); G.audio.play('thud', { vol: 0.6 }); break; }
    }
  }
  /** 雪崩那道墙 */
  wall(dt, live) {
    const { G } = this; if (this.av < 17 && live && Math.random() < dt * 26) { const x = rand(-12, 12); G.fx.burst(x, rand(0.4, 2.4), this.av + 0.6, { n: 1, colors: [0xffffff, 0xdfeaff], r: 1, ang: PI, spread: 0.6, speed: [1, 4], up: [1, 4], size: [0.9, 1.7], life: [0.4, 0.8], shape: SH.puff, g: 2, drag: 1, grow: true, a: 0.9 }); G.view.trauma = max(G.view.trauma, 0.12 + 0.18 * clamp((12 - this.av) / 6, 0, 1)); }
  }
  jump(h, turn = 1) { const { G } = this, H = G.hero; this.air = { t: 0, T: 0.95 + this.v * 0.018, h: 2.6 + this.v * 0.09, y0: h, turn }; H.fly = true; G.stat.air = max(G.stat.air, this.air.T); G.audio.play('leap', { dur: 0.6 }); G.audio.play('hero_yay'); G.view.zoomPunch(-0.05); G.fx.ring(H.x, H.z, 3, { color: 0xffffff }); G.fx.dust(H.x, 0.3, H.z, 6, 0.8, 0xffffff); }
  land() { const { G } = this, H = G.hero; this.air = null; H.fly = false; H.y = 0; H.twist = 0; H.inv = max(H.inv, 0.5); G.fx.ring(H.x, H.z, 5.5, { color: 0xffffff, life: 0.45, width: 0.35 }); G.fx.dust(H.x, 0.2, H.z, 14, 1.4, 0xffffff); G.view.shake(0.55); G.view.zoomPunch(0.05); G.audio.play('dock', { i: 1 }); G.foes.blast(H.x, H.z, 4.6, 0.6, { flat: true }); for (const o of [...this.ob]) if (o.k === 'fir' || o.k === 'man') if (hypot(o.x - H.x, o.z - H.z) < 3.6) this.break_(o, atan2(o.x - H.x, o.z - H.z)); H.sq = 0.7; }
  /** 一刀扫过去，够得着的树和雪人全倒 */
  slash(hx, hz, a0, a1, len) {
    let n = 0; const s = this.G.hero.sw; for (const o of [...this.ob]) { if (o.k === 'stone' || o.k === 'pass' || o.k === 'ramp') continue; const d = hypot(o.x - hx, o.z - hz); if (d - o.r > len + 0.35) continue; let q = atan2(o.x - hx, o.z - hz); const pad = atan2(o.r, max(d, 0.4)); while (q < a0 - pad) q += PI * 2; if (q > a1 + pad) continue; this.break_(o, q); n++; }
    if (n) { const { G } = this; G.view.shake(0.08 + min(0.25, n * 0.05)); G.hold(0.02); if (s) { s.wood = (s.wood ?? 0) + n; if (s.wood >= 4 && !s.said) { s.said = true; G.fx.text(hx, 3, hz, '砍出一条路', { color: '#ffd84a', size: 26, life: 0.9 }); G.audio.play('hero_yay'); } } }
  }
  break_(o, dir, hard = false, bump = false) {
    const i = this.ob.indexOf(o); if (i < 0) return; this.ob.splice(i, 1); const { G } = this, A = G.arch.get(o.k), m = this.m(o.x, 0, o.z, o.s, o.a).clone(); if (o.k === 'fir' && !bump) G.stat.trees++; this.broke?.(o, hard); const top = { fir: 0.55, man: 0.9, flag: 0.6, stone: 0.4, fence: 0.5, bale: 0.65, bush: 0.6 }[o.k] * o.s, white = this.puff ?? [0xffffff, 0xe0ecff]; G.debris.cut(A, m, { x: o.x, y: top, z: o.z }, { x: sin(dir) * 0.3, y: 1, z: cos(dir) * 0.3 }, { dir, power: hard ? 1.7 : 1.15, life: rand(0.8, 1.2), keepBase: o.k === 'fir' && !hard });
    G.fx.burst(o.x, 1.1, o.z, { n: 7, colors: white, r: 0.6, speed: [1, 5], up: [2, 6], size: [0.25, 0.6], life: [0.35, 0.7], shape: SH.puff, g: 4, drag: 1.4, grow: true }); if (o.k === 'fir') { G.fx.leaves(o.x, 1.4, o.z, 5, [0x5cc27a, 0x3aa05c, 0xffffff]); G.audio.play('cutwood', { v: 0.7 }); } else if (o.k === 'fence') G.audio.play('cutwood', { v: 0.8 }); else if (o.k === 'bale' || o.k === 'bush') { G.fx.leaves(o.x, 1, o.z, 7, o.k === 'bale' ? [0xffd75e, 0xf0b83a, 0xffe9a0] : [0x6cc24a, 0xff8fb8, 0x9be06a]); G.audio.play('grass', { v: 0.9 }); } else G.audio.play('plop', { n: 2 });
    if (o.k === 'man' && !bump) { this.men = (this.men ?? 0) + 1; if (this.men % 6 === 0) { const H = G.hero; if (H.hp < H.max) G.foes.drops.push({ x: o.x, z: o.z, y: 1, vy: 6, t: 0 }); } }
  }
  // ———— 到底了：大跳台飞出去，剑刃朝下，把巨型雪人一劈两半 ————
  finale() {
    const { G } = this, H = G.hero, B = H.B, V = G.view, me = this; G.game.quiet = true; G.hud.goal(''); for (const f of [...G.foes.L]) G.foes.gone(f); H.sw = H.st = null; this.air = null; H.fly = false; H.twist = 0; H.inv = 99; H.busy = true; for (const o of this.ob) if (o.z < -20) o.z = 99; this.add('ramp', 0, -26, { a: 0, s: 1.7 }); this.big = { z: -78, s: 5.2, hit: 0 };
    H.co = (function* () {
      const y0 = B.y; G.audio.play('hero_big'); while (true) { const dt = yield; H.x = damp(H.x, 0, 5, dt); H.z = damp(H.z, 1.5, 4, dt); H.a = B.a = PI; const r = me.ob.find((o) => o.k === 'ramp' && o.s > 1.5); if (!r) break; const t = (r.z + 3.2 - H.z) / 6.4; if (t > 0) H.y = 2.6 * min(1, t) ** 2 + 0.1; if (t >= 1) break; }
      G.slow(0.35, 0.7); G.audio.play('leap', { dur: 0.8 }); G.audio.play('hero_yay'); V.zoomPunch(-0.08); G.fx.ring(H.x, H.z, 5, { color: 0xffffff }); H.fly = true; let t = 0; const T = 1.25; while (t < T) { const dt = yield; t += dt; const k = min(1, t / T); H.y = 2.7 + 6.2 * sin(k * PI * 0.62); H.a = B.a = PI; B.tilt = -1.45 * smooth(min(1, k * 1.8)); B.roll = PI / 2 * min(1, k * 2); H.stretch = 5.5 * smooth(k); me.big.z += (H.z - 8.4 - me.big.z) * (1 - Math.exp(-3.4 * dt)); if (Math.random() < 0.7) G.fx.burst(H.x, H.y, H.z, { n: 1, colors: [0xffe27a, 0xffffff, 0x8ff0ff], r: 2.4, speed: [0.2, 1], up: [6, 14], size: [0.14, 0.3], life: [0.3, 0.6], shape: SH.streak, g: 0 }); }
      G.audio.play('swing', { len: 20 }); G.audio.play('hero_swing'); H.trail.clear(); H.trail.life = 0.5; const yt = H.y; t = 0; while (t < 0.18) { const dt = yield, a = B.tilt; t += dt; const k = min(1, t / 0.18), y1 = H.y; H.y = yt * (1 - k); B.tilt = -1.45 + 1.5 * ease.inQuad(k); me.big.z = H.z - 8.4; for (let i = 1; i <= 4; i++) { const q = a + (B.tilt - a) * i / 4, y = y1 + (H.y - y1) * i / 4 + 0.8, r = (B.L + 0.4) * 1.7; H.trail.glow = 0xffe27a; H.trail.add(H.x, y - sin(q) * 1.2, H.z - cos(q) * 1.2, H.x, max(0.1, y - sin(q) * r), H.z - cos(q) * r); } }
      const b = me.big; me.big = null; me.stop = true; me.v *= 0.3; G.hold(0.2); G.hud.flash(); V.shake(1); V.zoomPunch(0.14); H.y = 0; H.fly = false; G.fx.crash(0, b.z, 0, -1, 4, true); G.debris.cut(G.arch.get('man'), me.m(0, 0, b.z, b.s, 0).clone(), { x: 0, y: 3, z: b.z }, { x: 1, y: 0, z: 0 }, { dir: PI / 2, power: 1.4, life: 2.2, big: true }); for (let i = 0; i < 5; i++) G.fx.burst(rand(-3, 3), rand(1, 6), b.z, { n: 12, colors: [0xffffff, 0xdfeaff], r: 2, speed: [3, 11], up: [3, 12], size: [0.6, 1.6], life: [0.6, 1.2], shape: SH.puff, g: 6, drag: 1.2, grow: true });
      G.slow(0.25, 0.6); G.audio.play('winbig'); G.audio.play('explode'); t = 0; while (t < 0.9) { const dt = yield; t += dt; H.stretch = max(0, H.stretch - dt * 9); B.tilt = damp(B.tilt, 0, 6, dt); B.roll = damp(B.roll, 0, 6, dt); } H.stretch = 0; B.tilt = B.roll = 0; B.y = y0; H.trail.life = 0.2; me.av = 30; G.game.quiet = false; G.game.cheer();
    })();
  }
  // ———— 镜头、界面 ————
  cam(asp, tan) { const H = this.G.hero, D0 = asp < 1 ? max(31, 12.5 / (2 * tan * asp)) : 32 + H.len * 0.4, f = this.big ? 1.32 : this.air ? 1.06 : 1; return { x: H.x * (asp < 1 ? 0.72 : 0.34), z: asp < 1 ? -4.5 : -4.2, D: D0 * f, k: 4, pitch: asp < 1 ? 0.78 : 0.66 }; }
  box() { return { x0: -21, x1: 21, z0: -36, z1: 13, tall: [[0, 9, -14]] }; }
  meter() { return { k: clamp(this.d / this.END, 0, 1), n: this.S[this.sec].n, img: 'man', coin: this.G.stat.trees, ci: 'fir' }; }
  goal() { return ''; }
  target() { return null; }
  m(x, y, z, s, a = 0, sq = 1, rx = 0, rz = 0) { return M.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, a, rz)), S.set(s * (1.5 - sq * 0.5), s * sq, s * (1.5 - sq * 0.5))); }
  draw() {
    const { G } = this, A = G.arch, H = G.hero, t = this.t, off = this.d % (LEN * NC), put = (k, ...q) => A.get(k).dyn.push(this.m(...q), null, 0); for (const c of this.ch) { let z = off - c.i * LEN; while (z > 26 + LEN) z -= LEN * NC; while (z < 26 + LEN - LEN * NC) z += LEN * NC; if (c.z !== undefined && z < c.z - 20) c.L = this.side(); c.z = z; c.m.position.z = z; for (const q of c.L) if (z + q.z < 20 && z + q.z > -84) put(q.k, q.x, q.y, z + q.z, q.s, q.a); }
    for (const o of this.ob) { if (o.k === 'pass' || o.z > 19) continue; const up = min(1, (o.z - AHEAD + 10) / 5); put(o.k, o.x, o.roll ? 0.0 : 0, o.z, o.s * max(0.05, up), o.a, 1, 0, o.k === 'flag' ? sin(t * 5 + o.x) * 0.05 : 0); }
    this.under(t);
  }
  under(t) {
    const { G } = this, A = G.arch, H = G.hero, put = (k, ...q) => A.get(k).dyn.push(this.m(...q), null, 0); // 脚下那块门板
    if (H.board && G.game.state !== 'title') { const lean = clamp(-H.vx * 0.045, -0.4, 0.4), yaw = PI + clamp(-H.vx * 0.05, -0.5, 0.5) + (H.twist ?? 0); M.compose(P.set(H.x, H.y + 0.2, H.z + 0.15), Q.setFromEuler(E.set(-PI / 2, yaw, lean, 'YXZ')), S.set(0.62, 0.92, 0.62)); M.multiply(OFF); A.get('slab').dyn.push(M, null, 0); }
    if (this.av < 19) for (let i = 0; i < 26; i++) { const x = -13 + (i % 13) * 2.17 + (i > 12 ? 1 : 0), r = i > 12 ? 1.9 : 1.35, w = sin(t * 3 + i * 1.7) * 0.4; put('ball', x, r * 0.6 + (i > 12 ? 1.5 : 0) + abs(w) * 0.5, this.av + (i > 12 ? 2.1 : 0.9) + w, r, i, 1, -t * 6 + i); }
    if (this.big) { const b = this.big; put('man', 0, 0, b.z, b.s, 0, 1 + sin(t * 4) * 0.02); }
  }
  /** 没怪可砍的时候，剑朝最近的树去 */
  face(H, R) { let b = null, bd = R + 1.5; for (const o of this.ob) if ((o.k === 'fir' || o.k === 'man') && o.z < H.z + 0.6) { const d = hypot(o.x - H.x, o.z - H.z); if (d < bd) { bd = d; b = atan2(o.x - H.x, o.z - H.z); } } return b; }
  info() { return [this.sec, Math.floor(this.d / 200) * 200]; }
  botGoal() { const H = this.G.hero; let best = null, bv = 1e9; for (let x = -7.5; x <= 7.5; x += 1.25) { let v = abs(x - H.x) * 0.12 + abs(x) * 0.02; for (const o of this.ob) { const dz = H.z - o.z; if (dz < -1 || dz > 15) continue; if (o.k === 'pass') { if (abs(o.x - x) < 1.6) v -= 2.2; continue; } if (o.k === 'ramp') { if (abs(o.x - x) < 1.4) v -= 6; continue; } if (abs(o.x - x) < o.r + 0.7) v += (o.k === 'stone' ? 9 : 2.5) * (1.2 - dz / 15); } if (v < bv) { bv = v; best = x; } } return [best, clamp(this.av - 6.5, -4, 1.5)]; }
  botCut() { const H = this.G.hero; return this.ob.some((o) => (o.k === 'fir' || o.k === 'man') && hypot(o.x - H.x, o.z - H.z) < H.len + 2.4 && o.z < H.z + 1); }
}
const OFF = new THREE.Matrix4().makeTranslation(0, -1.1, 0);
export { ss, snow, LANE, LEN };
