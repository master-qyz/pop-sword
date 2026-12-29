// 往前跑的地。人待在画面里，地往后跑，路上摆东西、撞碎东西、画东西都在这儿。野猪赛道和滑雪各写各的打法。
import * as THREE from 'three';
import { toonMesh, toonMat } from '../../engine/toon.js';
import { clamp, damp, rand, pick } from '../../engine/util.js';
import { SH } from '../../engine/fx.js';
const { sin, cos, hypot, atan2, PI, min, max, abs } = Math, M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), E = new THREE.Euler(0, 0, 0, 'YXZ');
const LANE = 8.6, LEN = 36, NC = 4, AHEAD = -52, ss = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export class Run {
  constructor(G) { this.G = G; this.grown = 4; this.d = 0; this.v = 8; this.ob = []; this.at = 34; this.ft = 5; this.t = 0; this.av = 22; this.sec = 0; this.saved = 0; this.boost = 0; this.near = 0; }
  load() {
    const { G } = this; G.world.flat({ x0: -LANE, x1: LANE, z0: -10.5, z1: 6 }); this.grp = new THREE.Group(); G.view.scene.add(this.grp); this.mat = toonMat(); const geo = this.ground(); this.ch = Array.from({ length: NC }, (_, i) => { const m = toonMesh(geo, { mat: this.mat, outline: false, shadow: false }); m.receiveShadow = true; m.frustumCulled = false; this.grp.add(m); return { m, i, L: this.side() }; });
    for (let i = 0; i < 3; i++) this.put1(-36 - i * 10);
  }
  leave() { const { G } = this; G.view.scene.remove(this.grp); this.mat.dispose(); G.hero.board = false; G.hero.fly = false; G.hero.twist = 0; }
  put() { const H = this.G.hero; H.x = 0; H.z = 1.5; H.a = H.B.a = PI; }
  // ———— 摆东西 ————
  add(k, x, z, o = {}) { const R = { fir: 0.62, stone: 0.95, man: 0.7, flag: 0.2, ramp: 0, fence: 0.85, bale: 0.85, bush: 0.75 }, s = o.s ?? 1; this.ob.push({ k, x, z, s, r: R[k] * s, a: o.a ?? (k === 'man' ? 0 : rand(6)), ...o }); }
  foes() { const { G } = this, F = G.foes, s = this.S[this.sec]; if (F.alive > 9) return; const w = pick(s.foe), x0 = rand(-6, 6); for (const k in w) for (let i = 0; i < w[k]; i++) { const f = F.add(k, clamp(x0 + rand(-3, 3), -8, 8), rand(-24, -19) - i * 0.5, { st: 'go', y: 0, hard: 1 + this.sec * 0.12 }); f.a = 0; } }
  // ———— 每帧 ————
  tick(dt) {
    const { G } = this, H = G.hero, F = G.foes, s = this.S[this.sec], live = G.game.state === 'play' || G.game.seq; this.t += dt; this.boost = max(0, this.boost - dt); const want = this.stop ? 0 : live ? s.v + (this.boost > 0 ? 4.5 : 0) - (H.dead ? 9 : 0) : 5; this.v = damp(this.v, want, this.stop ? 2.2 : 1.6, dt); const dz = this.v * dt; this.d += dz; this.dz = dz;
    for (const q of G.fx.parts.p) if (!q.wave && q.t >= 0 && !q.still) q.z += dz * 0.8; else if (q.shape === SH.crack || q.shape === SH.spot) q.z += dz; for (const q of G.debris.list) q.pos.z += dz; for (const q of F.drops) q.z += dz * 0.15;
    for (const f of F.L) if (f.z > 15) F.gone(f);
    if (!H.co) H.fly = false; this.spray(dt, live);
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
  wall() {}
  /** 一刀扫过去，够得着的树和雪人全倒 */
  slash(hx, hz, a0, a1, len) {
    let n = 0; const s = this.G.hero.sw; for (const o of [...this.ob]) { if ((o.k === 'stone' && !this.crush) || o.k === 'pass' || o.k === 'ramp') continue; const d = hypot(o.x - hx, o.z - hz); if (d - o.r > len + 0.35) continue; let q = atan2(o.x - hx, o.z - hz); const pad = atan2(o.r, max(d, 0.4)); while (q < a0 - pad) q += PI * 2; if (q > a1 + pad) continue; this.break_(o, q, !!this.crush); n++; }
    if (n) { const { G } = this; G.view.shake(0.08 + min(0.25, n * 0.05)); G.hold(0.02); if (s) { s.wood = (s.wood ?? 0) + n; if (s.wood >= 4 && !s.said) { s.said = true; G.fx.text(hx, 3, hz, '砍出一条路', { color: '#ffd84a', size: 26, life: 0.9 }); G.audio.play('hero_yay'); } } }
  }
  break_(o, dir, hard = false, bump = false) {
    const i = this.ob.indexOf(o); if (i < 0) return; this.ob.splice(i, 1); const { G } = this, A = G.arch.get(o.k), m = this.m(o.x, 0, o.z, o.s, o.a).clone(); if (o.k === 'fir' && !bump) G.stat.trees++; this.broke?.(o, hard); const top = { fir: 0.55, man: 0.9, flag: 0.6, stone: 0.4, fence: 0.5, bale: 0.65, bush: 0.6 }[o.k] * o.s, white = this.puff ?? [0xffffff, 0xe0ecff]; G.debris.cut(A, m, { x: o.x, y: top, z: o.z }, { x: sin(dir) * 0.3, y: 1, z: cos(dir) * 0.3 }, { dir, power: hard ? 1.7 : 1.15, life: rand(0.8, 1.2), keepBase: o.k === 'fir' && !hard });
    G.fx.burst(o.x, 1.1, o.z, { n: 7, colors: white, r: 0.6, speed: [1, 5], up: [2, 6], size: [0.25, 0.6], life: [0.35, 0.7], shape: SH.puff, g: 4, drag: 1.4, grow: true }); if (o.k === 'fir') { G.fx.leaves(o.x, 1.4, o.z, 5, [0x5cc27a, 0x3aa05c, 0xffffff]); G.audio.play('cutwood', { v: 0.7 }); } else if (o.k === 'fence') G.audio.play('cutwood', { v: 0.8 }); else if (o.k === 'bale' || o.k === 'bush') { G.fx.leaves(o.x, 1, o.z, 7, o.k === 'bale' ? [0xffd75e, 0xf0b83a, 0xffe9a0] : [0x6cc24a, 0xff8fb8, 0x9be06a]); G.audio.play('grass', { v: 0.9 }); } else G.audio.play('plop', { n: 2 });
    if (o.k === 'man' && !bump) { this.men = (this.men ?? 0) + 1; if (this.men % 6 === 0) { const H = G.hero; if (H.hp < H.max) G.foes.drops.push({ x: o.x, z: o.z, y: 1, vy: 6, t: 0 }); } }
  }
  // ———— 镜头、界面 ————
  box() { return { x0: -21, x1: 21, z0: -36, z1: 13, tall: [[0, 9, -14]] }; }
  goal() { return ''; }
  target() { return null; }
  m(x, y, z, s, a = 0, sq = 1, rx = 0, rz = 0) { return M.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, a, rz)), S.set(s * (1.5 - sq * 0.5), s * sq, s * (1.5 - sq * 0.5))); }
  draw() {
    const { G } = this, A = G.arch, H = G.hero, t = this.t, off = this.d % (LEN * NC), put = (k, ...q) => A.get(k).dyn.push(this.m(...q), null, 0); for (const c of this.ch) { let z = off - c.i * LEN; while (z > 26 + LEN) z -= LEN * NC; while (z < 26 + LEN - LEN * NC) z += LEN * NC; if (c.z !== undefined && z < c.z - 20) c.L = this.side(); c.z = z; c.m.position.z = z; for (const q of c.L) if (z + q.z < 20 && z + q.z > -84) put(q.k, q.x, q.y, z + q.z, q.s, q.a); }
    for (const o of this.ob) { if (o.k === 'pass' || o.z > 19) continue; const up = min(1, (o.z - AHEAD + 10) / 5); put(o.k, o.x, o.roll ? 0.0 : 0, o.z, o.s * max(0.05, up), o.a, 1, 0, o.k === 'flag' ? sin(t * 5 + o.x) * 0.05 : 0); }
    this.under(t);
  }
  /** 没怪可砍的时候，剑朝最近的树去 */
  face(H, R) { let b = null, bd = R + 1.5; for (const o of this.ob) if ((o.k === 'fir' || o.k === 'man') && o.z < H.z + 0.6) { const d = hypot(o.x - H.x, o.z - H.z); if (d < bd) { bd = d; b = atan2(o.x - H.x, o.z - H.z); } } return b; }
  botGoal() { const H = this.G.hero; let best = null, bv = 1e9; for (let x = -7.5; x <= 7.5; x += 1.25) { let v = abs(x - H.x) * 0.12 + abs(x) * 0.02; for (const o of this.ob) { const dz = H.z - o.z; if (dz < -1 || dz > 15) continue; if (o.k === 'pass') { if (abs(o.x - x) < 1.6) v -= 2.2; continue; } if (o.k === 'ramp') { if (abs(o.x - x) < 1.4) v -= 6; continue; } if (abs(o.x - x) < o.r + 0.7) v += (o.k === 'stone' ? 9 : 2.5) * (1.2 - dz / 15); } if (v < bv) { bv = v; best = x; } } return [best, clamp(this.av - 6.5, -4, 1.5)]; }
  botCut() { const H = this.G.hero; return this.ob.some((o) => (o.k === 'fir' || o.k === 'man') && hypot(o.x - H.x, o.z - H.z) < H.len + 2.4 && o.z < H.z + 1); }
}
export { ss, LANE, LEN, NC, AHEAD };
