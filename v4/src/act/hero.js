// 勇者和那把剑。砍：削血，把怪往剑前头拢成一排，砍中了刺就好得快。刺：往前冲，血够低的一串刺穿、串上剑；血还多就被顶住。大招：剑上的一次全放出去。
// 剑长 L 按格算（一格 1.7 米）。每串一只攒一点，攒够了长一截，这一趟里不再缩。
import * as THREE from 'three';
import { Blade } from '../blade.js';
import { heroBody, heroHead, footGeo, handGeo, NECK, STEP, TINT, MID } from '../models.js';
import { toonMesh, toonMat } from '../engine/toon.js';
import { ArcTrail, SH } from '../engine/fx.js';
import { clamp, damp, rand, wrapAng, ease, smooth } from '../engine/util.js';
import { KIND, voice } from './foes.js';
import { FORMS, FEEL } from './lv/forms.js';
import { HEADS } from './heads.js';
const { sin, cos, hypot, atan2, PI, abs, max, min } = Math, C = 1.7, HY = 0.8, TAU = PI * 2;
/** 剑一截多长（格）、起手多长。串够了才长一截，长了就不缩。STAB 一刺多少血，SLASH 一刀多少血，CD 刺的冷却 */
export const STEP_ = 0.2, BASE = 1, TOP = 20, STAB = 5, SLASH = 2, CD = 2.2, metres = (L) => (L + 0.42) * C, cost = (k) => 5 + Math.floor(k * 0.55);
const M = { m: new THREE.Matrix4(), p: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3(), e: new THREE.Euler(0, 0, 0, 'YXZ') };
const ACT = new Set(['boar', 'frog', 'fist']);

export class Hero {
  constructor(G) {
    this.G = G; const S = G.view.scene; this.skin = toonMat(); this.g = new THREE.Group(); const part = (geo) => toonMesh(geo, { mat: this.skin }); this.body = part(heroBody()); this.head = part(heroHead()); this.fl = part(footGeo(-1)); this.fr = part(footGeo()); this.hl = part(handGeo(-1)); this.hr = part(handGeo()); this.head.position.y = NECK; this.g.add(this.body, this.head, this.fl, this.fr); S.add(this.g, this.hl, this.hr); this.blade = new Blade(S, C); this.trail = new ArcTrail(S, { life: 0.2, max: 90 }); this.B = { a: 0, L: BASE, y: HY, tilt: 0, roll: 0, push: 0 }; this.max = 5; this.fe = { ...FEEL }; this.ex = 0; this.hds = {}; for (const k in HEADS) this.hds[k] = new HEADS[k](G, this); this.hd = this.hds.frog; this.reset();
  }
  reset(grown = 0) { Object.assign(this, { x: 0, z: 0, y: 0, vx: 0, vz: 0, a: PI, hp: this.max, pax: [], grown, xp: 0, cd: 0, sw: null, st: null, co: null, busy: false, dead: false, inv: 0, combo: 0, comboT: 0, cool: 0, sq: 1, run: 0, lean: 0, vL: 0, extra: [], buf: 0, ubuf: 0, held: 0, grip: undefined, uc: 0, ox: undefined, lie: 0, stretch: 0, ow: 0, flash: 0 }); this.trail.life = 0.2; this.B.L = this.want; this.B.a = PI; this.B.tilt = this.B.roll = this.B.push = 0; this.B.y = HY; this.trail.clear(); for (const k in this.hds) { this.hds[k].reset(); this.hds[k].clear(); } }
  /** 现在该多长、能串几只 */
  get base() { return BASE + this.grown * STEP_; }
  get cap() { return this.crew ? 8 : min(12, 4 + Math.floor(this.grown * 0.35)); }
  /** 这一关用不用剑头那一套；剑尖上坐着谁 */
  get crew() { return !!this.G.game?.mode?.heads; }
  get front() { return this.crew ? this.pax.find((p) => p.head) ?? null : null; }
  /** 这一关谁能坐剑尖 */
  seats(k) { return this.crew && !!HEADS[k] && this.G.game.mode.heads.includes(k); }
  get want() { return this.base + (this.stretch ?? 0) + (this.crew ? this.pax.length * 0.19 : 0); }
  get len() { return metres(this.B.L); }
  get m() { return metres(this.base); }
  get fiery() { for (const p of this.pax) if (p.k === 'fire') return true; return false; }
  /** 剑烤红了：砍着就冒烟，串上就熟 */
  get sear() { return this.form === 'hot' && this.blade.heat?.k > 0.5; }
  get frosty() { for (const p of this.pax) if (p.k === 'ice') return true; return false; }
  /** 剑碰到东西，变个样 */
  wear(k) { this.blade.wear(k ? FORMS[k] : null); this.form = k ?? null; this.fe = { ...FEEL, ...(k ? FORMS[k].feel : null) }; this.ex = 0; if (this.G.foes) this.G.foes.soft = 0; if (k) { this.blade.flash = 1; this.blade.pulse = 0; } }
  /** 一刀够得着多远：剑、套在剑尖上的东西、这会儿甩出去的那截 */
  get far() { return this.len + this.fe.reach + this.ex; }
  get full() { return this.pax.length >= this.cap; }

  // ———— 每帧 ————
  update(dt, inp) {
    const { G, B } = this; this.inv = max(0, this.inv - dt); this.cool = max(0, this.cool - dt); this.comboT = max(0, this.comboT - dt); if (this.comboT <= 0) this.combo = 0; this.buf = max(0, this.buf - dt); this.ubuf = max(0, this.ubuf - dt); if (this.cd > 0 && (this.cd -= dt) <= 0) { this.cd = 0; G.audio.play('blip', { n: 9, v: 0.5 }); G.hud.ready(); }
    if (inp.stab) { this.buf = 0.35; this.bufA = inp.stabA; if (this.cd > 0.35) { G.hud.wait(); G.game.tell('cd'); } } if (inp.ult) this.ubuf = 0.3;
    { const d = this.want - B.L; this.vL += (d * 260 - this.vL * 19) * dt; B.L = max(0.6, B.L + this.vL * dt); } // 长短带一点弹
    if (this.co) this.advance(dt);
    else if (!this.dead) this.act(dt, inp);
    if (this.crew) for (const k in this.hds) this.hds[k].tick(dt);
    if (this.y > 0 && !this.co && !this.fly) this.y = max(0, this.y - dt * 12);
    this.cx = damp(this.cx ?? 0, this.vx, 6, dt); this.cz = damp(this.cz ?? 0, this.vz, 6, dt);
  }
  act(dt, inp) {
    const { G, B } = this, W = G.world, dr = G.game.mode?.drive?.(dt, inp, this), top = this.front; if (!top) this.hd.lost(); if ((top || this.hd.busy) && !this.st && this.hd.step(dt, inp)) { B.push = damp(B.push, this.hd.fly ? 0.4 : 0.15, 14, dt); return; }
    const air = this.crew && W.pads && !this.st && !this.fly && !W.dry(this.x, this.z) && W.shore(this)[1] > 1.3; if (air && !(this.ubuf > 0 && this.pax.length) && !(this.buf > 0 && this.cd <= 0)) { this.hd.over(); return; } let mx = inp.x, mz = inp.z; const ml = hypot(mx, mz), sp = (this.sw ? max(3.6, 5.4 - this.w * 0.35) : 6.8) * this.fe.mv;
    if (!this.st && !dr) { const gr = G.game.mode?.slick ?? 16; this.vx = damp(this.vx, mx * sp, gr, dt); this.vz = damp(this.vz, mz * sp, gr, dt); this.x += this.vx * dt; this.z += this.vz * dt; if (!air) W.clamp(this, 0.42); if (ml > 0.15 && !this.sw) this.a += wrapAng(atan2(mx, mz) - this.a) * min(1, dt * 14); this.run += hypot(this.vx, this.vz) * dt; if (this.run > 2.1) { this.run = 0; if (!this.board) G.audio.play('grass', { v: 0.55 }); } }
    if (this.st) this.stabbing(dt); else if (this.ubuf > 0 && this.pax.length) { this.ubuf = 0; if (!G.game.mode?.ult?.()) this.release(); return; } else if (this.buf > 0 && this.cool <= 0 && this.cd <= 0) { this.buf = 0; this.stab(this.bufA, inp); }
    else if (this.sw) this.swinging(dt); else if (inp.slash && !dr && this.cool <= 0) this.swing(inp);
    if (inp.ult && !this.pax.length) { G.audio.play('deny'); if (!G.game.mode?.noText) G.fx.text(this.x, 2.4, this.z, '剑上还没有怪', { color: '#ffffff', size: 20, life: 0.8 }); this.ubuf = 0; }
    if (!this.sw && !this.st) { const lag = this.grip !== undefined ? 20 : 15 - min(8, B.L * 0.6), idle = this.grip ?? this.a + 0.42; /* grip：滑雪时剑插在哪边 */ B.a += wrapAng(idle - B.a) * (1 - Math.exp(-lag * dt)); B.push = damp(B.push, 0, 14, dt); if (this.fe.slam) B.tilt = damp(B.tilt, 0, 14, dt); }
  }
  // ———— 砍 ————
  /** 剑越长越沉：一刀总是那么宽，挥得慢，砍得更疼、推得更远。w 是比起手长了几米 */
  get arc() { return 2.3 * this.fe.arc; }
  get w() { return max(0, this.len - 2.4); }
  /** 朝哪儿砍：鼠标朝光标；触屏挑一刀下去砍得最多的方向（还没砍虚的优先），够不着就朝脸 */
  face(inp) {
    if (inp.aim !== null) return inp.aim; const focus = this.G.game.mode?.focus?.(this); if (focus != null) return focus; const F = this.G.foes, R = this.far + (this.fe.shoot ?? 0) + 1.6, half = this.arc / 2, L = []; for (const f of F.L) { if (f.st === 'spawn') continue; const dx = f.x - this.x, dz = f.z - this.z, d = hypot(dx, dz) - f.K.r; if (d < R) L.push([atan2(dx, dz), d, F.ripe(f) ? 0.3 : f.K.small ? 1 : 1.5]); }
    let best = null, bv = -1e9; for (const [a, d] of L) { let v = -d * 0.12 - abs(wrapAng(a - this.a)) * 0.25; for (const [q, e, w] of L) if (abs(wrapAng(q - a)) < half) v += w * (1.25 - e / R * 0.5); if (v > bv) { bv = v; best = a; } } if (best !== null) return best;
    const e = this.G.game.mode?.face?.(this, R); if (e !== null && e !== undefined) return e; const b = this.G.boss?.near(this, this.len + 2); if (b !== null && b !== undefined) return b; let bd = R + 0.8; for (const w of this.G.world.walls) if (!w.open) for (const q of w.L) { const d = hypot(q.X - this.x, q.Z - this.z); if (d < bd) { bd = d; best = atan2(q.X - this.x, q.Z - this.z); } } return best ?? (hypot(inp.x, inp.z) > 0.2 ? atan2(inp.x, inp.z) : this.a);
  }
  /** 连砍：左一刀、右一刀、第三刀抡大一点，拢得也更狠 */
  swing(inp) {
    const c = this.combo % 3, d = this.face(inp), sg = c === 1 ? -1 : 1, big = c === 2, slam = big && this.fe.slam, half = slam ? 0 : min(PI, this.arc / 2 * (big ? 1.2 : 1)), slow = this.w * 0.05; this.a = d; const a0 = d + sg * half, a1 = d - sg * half; this.sw = { t: 0, slam, dur: ((big ? 0.29 : 0.22) + slow) * this.fe.dur * (slam ? 1.25 : 1), a0, a1, a: a0, d, sg, hit: new Set(), n: 0, big }; this.B.a = a0; this.blade.side = -sg; this.trail.clear(); this.combo++; this.comboT = this.sw.dur + ((big ? 0.12 : 0.03) + this.w * 0.022) * this.fe.cool + 0.45; this.G.audio.play('swing', { len: this.len / C }); if (big) this.G.audio.play('hero_swing'); this.G.play.swing = this.sw;
  }
  swinging(dt) {
    const s = this.sw, { G, B } = this, N = 3, sh = this.fe.shoot; s.t += dt; if (s.slam) { this.slamming(s); return; } const from = s.a; if (sh) { const q = clamp(s.t / s.dur, 0, 1); this.ex = sh * smooth(min(1, q * 3.2, (1 - q) * 3.2)); } for (let i = 1; i <= N; i++) { const k = clamp((s.t - dt * (1 - i / N)) / s.dur, 0, 1); s.a = s.a0 + (s.a1 - s.a0) * (this.w > 1 ? smooth(k) * 0.45 + ease.outCubic(k) * 0.55 : ease.outCubic(k)); this.mark(s.a); } B.a = s.a; B.push = 0.12; this.reap(from, s.a, s);
    if (s.t >= s.dur) { this.sw = null; G.play.swing = null; this.ex = 0; this.blade.bt = 0; this.cool = ((s.big ? 0.12 : 0.03) + this.w * 0.022) * this.fe.cool; if (this.w > 2) G.view.shake(0.05 + this.w * 0.012); }
  }
  /** 大锤第三下：举过头顶，照直砸下去，落点一圈全掀翻 */
  slamming(s) {
    const { G, B } = this, k = clamp(s.t / s.dur, 0, 1); B.a = this.a = s.d; B.push = 0.12; B.tilt = k < 0.5 ? -1.3 * ease.outCubic(k / 0.5) : -1.3 * (1 - ease.inQuad(min(1, (k - 0.5) / 0.16))); this.sq = damp(this.sq, k < 0.5 ? 1.14 : 0.86, 20, 0.016);
    if (k >= 0.66 && !s.done) { s.done = true; const R = 2.7 + this.w * 0.14, r = this.far * 0.82, x = this.x + sin(s.d) * r, z = this.z + cos(s.d) * r; this.reap(s.d - 0.3, s.d + 0.3, s); for (const f of [...G.foes.L]) { const dx = f.x - x, dz = f.z - z; if (s.hit.has(f) || hypot(dx, dz) > R + f.K.r || f.y > 2.6) continue; s.hit.add(f); s.n++; G.foes.hurt(f, (SLASH + this.w * 0.42) * this.fe.dmg, atan2(dx, dz), 2.8, { how: 'slash', fire: this.fiery, cold: this.frosty }); } G.fx.slam(x, z, R); G.fx.dust(x, 0.2, z, 8, 1.2, 0xf0e4d8); G.view.shake(0.55); G.view.zoomPunch(0.05); G.hold(0.06); G.audio.play('boss_fist', { i: 0 }); G.audio.play('thud', { vol: 1 }); G.game.aid?.slam?.(x, z, R); if (s.n) G.stat.cut = max(G.stat.cut, s.n); }
    if (s.t >= s.dur) { B.tilt = 0; this.sw = null; G.play.swing = null; this.cool = 0.14 * this.fe.cool; }
  }
  mark(a, L = this.B.L, y = this.B.y + this.y) { const sx = sin(a), sz = cos(a), r0 = 0.6 * C, r1 = (L + 0.4) * C + this.fe.reach + this.ex; this.trail.glow = this.fiery ? 0xff7a1f : this.blade.t[4]; this.trail.add(this.x + sx * r0, y, this.z + sz * r0, this.x + sx * r1, y, this.z + sz * r1); }
  /** 剑从 a0 扫到 a1，扫到谁算谁的。砍中往剑前头正中拨：几刀下来怪就排成一溜，好一刺全穿 */
  reap(a0, a1, s) {
    const { G } = this, F = G.foes, fe = this.fe, len = this.far, lo = min(a0, a1), hi = max(a0, a1), sd = sin(s.d), cd = cos(s.d); let n = 0;
    for (const f of [...F.L]) {
      if (s.hit.has(f)) continue; const dx = f.x - this.x, dz = f.z - this.z, d = hypot(dx, dz); if (d - f.K.r > len || f.y > 2.6) continue; const pad = atan2(f.K.r, max(d, 0.4)); let q = atan2(dx, dz); while (q < lo - pad) q += TAU; if (q > hi + pad) continue; s.hit.add(f);
      const al = dx * sd + dz * cd, lat = dx * cd - dz * sd, fw = clamp(len * 0.95 - al, 0.35, (s.big ? 2 : 1.3) + this.w * 0.12), side = -lat * (s.big ? 0.8 : 0.55), to = fe.bat ?? fw, sw = fe.bat ? -lat * 0.3 : side, mx = sd * to + cd * sw, mz = cd * to - sd * sw, ang = atan2(mx, mz), dist = clamp(hypot(mx, mz), 0.5, 3.4 * fe.pow); if (!F.hurt(f, (SLASH + this.w * 0.42) * fe.dmg + (this.fiery && !f.K.small ? 1 : 0), ang, dist, { how: 'slash', fire: this.fiery || this.sear, cold: this.frosty })) continue; if (fe.bat && F.L.includes(f) && f.st !== 'puck') { F.drop(f); F.fling(f, ang, dist, F.ripe(f)); f.vy = 5.6; f.bat = 1; }
      n++; s.n++; if (n <= 5) G.fx.hit(f.x, 0.7, f.z, ang, this.fiery ? 0xffa040 : 0xffffff, s.n); G.audio.play('slice', { n: s.n });
    }
    const b = G.boss?.slash(this, lo, hi, len, s); if (b) n++; if (n) { if (this.cd > 0.02) this.cd = max(0.02, this.cd - min(0.75, n * 0.25)); G.hold(s.n > 5 ? 0.06 : 0.035); G.view.shake(0.1 + min(0.25, s.n * 0.03)); G.view.push(a1, 0.12); G.stat.cut = max(G.stat.cut, s.n); }
    const w = !s.wall && G.world.slash(this.x, this.z, a0, a1, len); if (w) { s.wall = true; if (this.m >= w.w.need - 0.01) { G.hold(0.1); G.world.open(w.w); G.game.opened(w.w); } else { const { X, Z } = w.b; G.audio.play('clang'); G.view.shake(0.2); G.fx.spark(X, 1, Z + 0.6, rand(6), 0xffe27a, 8); G.hud.wall(w.w, true); } }
    return n;
  }
  // ———— 刺 ————
  /** 从 base 方向往两边 spread 以内，找一条串得最多的线 */
  aimStab(base, spread) {
    const F = this.G.foes, R = this.len + 4.4, L = []; for (const f of F.L) { if (f.st === 'spawn') continue; const dx = f.x - this.x, dz = f.z - this.z, d = hypot(dx, dz); if (d < R + 0.3) L.push([f, dx, dz, d, F.ripe(f)]); } const K = this.G.boss?.stabs() ?? []; for (const k of K) { const dx = k.x - this.x, dz = k.z - this.z, d = hypot(dx, dz); if (d < R + 1.4) L.push([k, dx, dz, d, true, 3]); }
    let best = null; for (const c of L) {
      const ang = atan2(c[1], c[2]), off = abs(wrapAng(ang - base)); if (off > spread) continue; const s = sin(ang), k = cos(ang), hit = new Set(), row = []; let v = 0, far = 0; for (const [f, dx, dz, , ripe, w] of L) { const al = dx * s + dz * k, sd = abs(dx * k - dz * s); if (al >= 0 && al <= R && sd <= f.K.r + 0.4) row.push([al, f, ripe, w]); } row.sort((a, b) => a[0] - b[0]);
      for (const [al, f, ripe, w] of row) { far = max(far, al); if (!ripe) { v += 0.12; break; } hit.add(f); v += w ?? (f.K.small ? 1 : 2.4); } v -= off * (spread > 1 ? 0.5 : 0.8) + c[3] * 0.03; if (!best || v > best.v) best = { v, ang, hit, far: far || c[3] };
    } return best;
  }
  /** 鼠标指着哪儿就刺哪儿。技能刚把怪弄到身边，指的方向上没有就转身刺身边的 */
  cone(inp) { return this.G.game.mode?.pickSide && !this.front && (inp.aim != null || hypot(inp.x, inp.z) > 0.25) ? PI * 2 / 9 : PI; }
  aimNear(a) { if (this.G.game.mode?.pickSide && !this.front) return this.aimStab(a, PI * 2 / 9); const q = this.aimStab(a, 0.2); if (!this.front || q?.hit.size) return q; const w = this.aimStab(a, PI); return w?.hit.size ? w : q; }
  /** 屏幕上提示：现在刺会串上谁 */
  preview(inp) { if (this.co || this.dead || this.st || (this.cd > 0 && inp.pull === null)) return null; const q = inp.pull !== null ? this.aimStab(inp.pull, 0.12) ?? { ang: inp.pull, hit: new Set() } : inp.aim !== null ? this.aimNear(inp.aim) ?? { ang: inp.aim, hit: new Set() } : this.aimStab(this.lookA(inp), this.cone(inp)); return q; }
  lookA(inp) { return hypot(inp.x, inp.z) > 0.25 ? atan2(inp.x, inp.z) : this.a; }
  stab(a, inp) {
    if (this.sw?.slam) this.B.tilt = 0; const { G } = this, free = a === null || a === undefined, base = free ? inp.aim ?? this.lookA(inp) : a, q = free && inp.aim !== null ? this.aimNear(base) : this.aimStab(base, free ? this.cone(inp) : 0.12), ang = q ? q.ang : base, len = this.len; this.sw = null; G.play.swing = null; this.a = this.B.a = ang; const dist = q ? clamp(q.far - len + 1, 1.8, 4.6) : 3.4;
    this.st = { t: 0, ang, left: dist, sp: 30, hit: new Set(), n: 0, tail: 0.1, full: this.full }; this.cd = CD; this.inv = max(this.inv, 0.22); this.B.push = 0.5; G.audio.play('dash'); G.audio.play('hero_swing'); G.fx.dust(this.x, 0.1, this.z, 3, 0.3); this.sq = 0.86;
    G.fx.stamp(SH.slash, this.x + sin(ang) * (len * 0.6 + dist), 0.85, this.z + cos(ang) * (len * 0.6 + dist), { size: len + dist, w: 0.07, life: 0.16, dir: [sin(ang), 0, cos(ang)], color: this.fiery ? 0xff9a3a : 0xdff4ff });
  }
  stabbing(dt) {
    const { G, st, B } = this, F = G.foes, s = sin(st.ang), c = cos(st.ang); st.t += dt; if (st.left > 0) { const d = min(st.left, st.sp * dt), n = Math.ceil(d / 0.4); for (let i = 0; i < n; i++) { this.x += s * d / n; this.z += c * d / n; if (!G.world.pads && G.world.clamp(this, 0.42)) { st.left = 0; break; } } st.left -= d; if (st.left <= 0 && G.world.pads && !G.world.dry(this.x, this.z)) { st.more = (st.more ?? 4) - 0.5; if (st.more > 0 && !st.stop) st.left = 0.5; else if (!this.crew) G.world.clamp(this, 0.42); } this.vx = s * 5; this.vz = c * 5; } else st.tail -= dt;
    const len = this.len + 0.35, L = []; for (const f of F.L) { if (st.hit.has(f) || f.st === 'spawn' || f.y > 2.6) continue; const dx = f.x - this.x, dz = f.z - this.z, al = dx * s + dz * c, sd = abs(dx * c - dz * s); if (al > -0.5 && al < len + f.K.r * 0.6 && sd < f.K.r + 0.42) L.push([al, f]); } L.sort((a, b) => a[0] - b[0]);
    if (!st.stop) for (const [al, f] of L) {
      st.hit.add(f); if (F.ripe(f)) { this.skewer(f, al, st); continue; }
      // 血还多，刺不穿：扎一下，被它顶住，后头的也够不着
      st.stop = true; st.left = 0; F.hurt(f, STAB, st.ang, 1.5, { how: 'stab', fire: this.fiery }); G.fx.hit(f.x, 0.9, f.z, st.ang, 0xffffff, 3); G.audio.play('clang'); G.audio.play('slice', { n: 2 }); G.hold(0.06); G.view.shake(0.2); this.vx = -s * 6; this.vz = -c * 6; if (!F.ripe(f)) G.game.tell('hard'); break;
    }
    const k = G.boss?.stab(this, st, len); if (k) this.skewer(k, len * 0.7, st);
    if (st.left <= 0 && st.tail <= 0) { this.st = null; this.cool = st.n ? 0.02 : 0.2; if (st.n > 1) { G.stat.stab = max(G.stat.stab, st.n); if (st.n >= 3) { if (!G.game.mode?.noText) G.fx.text(this.x, 2.8, this.z, `一剑${'零一二三四五六七八九十'[min(10, st.n)]}串`, { color: '#ffd84a', size: 22 + st.n * 2, life: 1 }); G.audio.play('hero_yay'); } } }
  }
  /** 攒够了，剑长一截 */
  gain(n) { const { G } = this; if (this.grown >= TOP) return; this.xp += n; let up = 0; while (this.grown < TOP && this.xp >= cost(this.grown)) { this.xp -= cost(this.grown); this.grown++; up++; } if (!up) return; G.audio.play('grow'); G.audio.play('blip', { n: 11 }); this.blade.pulse = 0; this.blade.flash = 1; G.view.zoomPunch(0.03); G.fx.text(this.x, 2.6, this.z, '剑长了一截', { color: '#8ff0ff', size: 22, life: 1 }); G.game.tell('grow'); }
  /** 刺穿了：串上剑 */
  skewer(f, along, st) {
    const { G } = this, big = !f.K.small; let swap = G.game.mode?.reserve?.(f, st) ?? false; st.n++; if (f.k !== 'fist') { G.foes.gone(f); } if (st.full && big && f.k !== 'fist' && (G.game.mode?.swap || (!this.front && this.seats(f.k)))) { const j = this.pax.findIndex((q) => q.k === 'jelly'); if (j >= 0) { const [q] = this.pax.splice(j, 1), x = this.x + sin(this.B.a) * q.u * C, z = this.z + cos(this.B.a) * q.u * C; G.fx.pop(x, 0.9, z, TINT.jelly, 0.8); G.audio.play('plop', { n: 3 }); swap = true; } } /* 烤串摊：满了还能刺大的，顶掉一只果冻 */
    if (st.full && !swap && f.k !== 'fist' && f.calm !== 2) { G.foes.die(f, st.ang, { how: 'stab' }); this.over = 0.6; G.game.tell('full'); if (!G.game.mode?.noText) G.fx.text(this.x, 2.5, this.z, '串满了', { color: '#ffd84a', size: 22, life: 0.8 }); return; }
    const p = { k: f.k, u: along / C, ph: rand(6), wob: 1, born: G.t, hot: this.sear }; if (this.crew) { if (!this.front && this.seats(f.k)) { p.head = true; this.hd = this.hds[f.k]; this.hd.reset(); this.pax.push(p); G.game.mode.seat?.(p); } else this.pax.splice(this.front ? this.pax.length - 1 : this.pax.length, 0, p); } else this.pax.push(p); G.stat.skewer++; G.fx.pierce(f.x, f.z, st.ang, TINT[f.k] ?? 0xffd84a); G.audio.play('skewer'); voice(G, f.k, 'poke'); G.audio.play('blip', { n: min(14, this.pax.length) }); G.view.zoomPunch(0.025); if (this.crew) { this.blade.flash = 1; this.blade.pulse = 0; } else if (f.k !== 'fist') this.gain(big ? 3 : 1); G.stat.max = max(G.stat.max, this.crew ? metres(this.want) : this.m); G.hud.sword(true);
    if (big) { G.slow(0.4, 0.22); G.view.zoomPunch(0.07); G.view.shake(0.25); G.fx.stars(f.x, 1.2, f.z, 10, TINT[f.k]); st.left = min(st.left, 0.8); if (f.k === 'fire') { G.audio.play('burn'); this.lit = 1; } } else G.hold(0.045); if (this.full) { G.audio.play('ready'); G.game.tell('full'); } else if (this.pax.length >= 3 && this.pax.some((q) => ACT.has(q.k))) G.game.tell('ult'); G.game.did('skewer');
  }
  // ———— 挨打 ————
  hit(ang, src, n = 1) {
    const { G } = this; if (this.inv > 0 || this.co || this.dead || G.game.quiet) return false; if (G.game.mode?.guard?.(ang, src)) { this.inv = 0.7; return false; } this.inv = 1.25; G.view.shake(0.45); G.hold(0.07); this.flash = 1; this.ow = 1.25; this.vx = sin(ang) * 11; this.vz = cos(ang) * 11; this.sw = null; this.st = null; G.play.swing = null; this.cool = 0.16; G.stat.hurt++;
    this.hd.quit('hit'); const lose = () => { const p = this.crew && this.pax.length > 1 ? this.pax.splice(this.pax.length - 2, 1)[0] : this.pax.pop(); G.audio.play('snap'); const sx = sin(this.B.a), sz = cos(this.B.a), x = this.x + sx * p.u * C, z = this.z + sz * p.u * C; G.fx.burst(x, 0.9, z, { n: 12, colors: [0xffffff, 0xbfd4ea, 0x8fe9ff], shape: SH.shard, speed: [3, 9], up: [3, 8], size: [0.1, 0.26], life: [0.4, 0.8] }); if (p.k !== 'fist') { const f = G.foes.add(p.k, x, z, { y: 0.8 }); f.hp = 4; f.dz = 4; G.foes.fling(f, this.B.a + rand(-0.8, 0.8), 2.2, true); G.world.clamp(f, 0.5); } }; if (this.pax.length) { lose(); if (this.crew && this.pax.length > 1) lose(); G.hud.sword(false, true); G.game.tell('snap'); }
    else { this.hp -= n; G.audio.play('hurt'); G.hud.hurt(); if (this.hp <= 0) { this.dead = true; G.game.fall(); } } return true;
  }
  heal(n) { const { G } = this; this.hp = min(this.max, this.hp + n); G.audio.play('blip', { n: 7 }); G.fx.burst(this.x, 1.2, this.z, { n: 8, color: 0xff7a9a, speed: [1, 3], up: [2, 5], size: [0.12, 0.24], shape: SH.star, life: [0.4, 0.8] }); G.hud.hearts(true); }

  // 全游戏：技能键只用剑尖那一只，准、快、能反复用，一次对付一只拳头。
  // 放把整串押上，每种怪出一次大招，同种越多那一下越大，打完空剑。关卡可以接管出招顺序和落点。
  advance(dt) {
    const c = this.co, r = c.next(dt);
    if (r.done && this.co === c) { this.co = null; this.busy = false; this.inv = max(this.inv, this.G.game.mode?.afterUlt ?? 0.7); }
  }
  cancelUlt() {
    this.co = null; this.busy = this.fly = false; this.extra.length = 0;
    this.y = this.stretch = this.vL = this.uc = this.B.tilt = this.B.roll = this.B.push = 0;
    this.B.L = this.want; this.B.y = HY; this.trail.life = 0.2; this.trail.clear();
  }
  release() {
    const { G } = this, L = this.pax, n = L.length, full = n >= this.cap, fire = L.filter((p) => p.k === 'fire').length, seq = []; this.uc = L.filter((p) => p.k === 'ice').length; for (const p of L) if (ACT.has(p.k)) { const q = seq.find((s) => s.k === p.k); if (q) q.n++; else seq.push({ k: p.k, n: 1 }); }
    this.hd.quit(); this.sw = this.st = null; G.play.swing = null; this.busy = true; this.vx = this.vz = 0; G.stat.ult = max(G.stat.ult, n); G.stat.ults++;
    const plan = G.game.mode?.prepareUlt?.(seq, n, fire);
    this.co = this.ult(seq, n, full, fire, plan); G.game.did('ult'); G.game.mode?.burst?.(seq, n, fire);
    if (plan) this.advance(0); // 第一帧就交出剑上的拳，不能让老大先把它判作掉了。
  }
  *wait(sec, f) { let t = 0; while (t < sec) { t += yield; f?.(min(1, t / sec)); } }
  *ult(seq, n, full, fire, plan) {
    const { G, B } = this, F = G.foes, burn = fire > 0, y0 = B.y;
    G.audio.play('hero_big'); G.view.zoomPunch(0.1);
    if (!plan) {
      G.audio.play('ready'); G.slow(0.42, 0.12); G.hud.flash();
      F.L.forEach((f) => F.drop(f)); for (const f of F.L) if (f.st === 'wind') { f.st = 'tired'; f.t = 0; f.rest = 0.8; }
      yield* this.wait(0.16, (k) => { B.tilt = -1.35 * ease.outBack(k); B.y = y0 + 0.7 * k; this.sq = 1 + 0.12 * k; for (const p of this.pax) p.wob = 1; if (Math.random() < 0.6) G.fx.burst(this.x, 0.4, this.z, { n: 2, colors: burn ? [0xff7a1f, 0xffd23a] : [0xffe27a, 0xffffff], r: 1.2, speed: [0.2, 1], up: [4, 9], size: [0.1, 0.22], life: [0.3, 0.5], shape: SH.streak, g: 0 }); });
    } else { this.pax = []; G.hud.sword(); }
    const pow = this.pow = n, len0 = this.len;
    for (const s of seq) {
      if (!plan) { this.pax = this.pax.filter(p => p.k !== s.k); G.hud.sword(); }
      B.tilt = 0; B.y = y0;
      if (s.k === 'boar') yield* this.ride(s.n, burn, pow, plan?.ride);
      else if (s.k === 'frog') yield* this.leap(s.n, burn, pow, plan?.leap);
      else if (s.k === 'fist') yield* this.toss(s.n, plan);
    }
    if (!plan || !seq.length && !burn) yield* this.whirl(n, burn, len0, y0);
    this.stretch = 0; this.uc = 0; G.hud.sword(); this.cd = 0;
    if (plan) G.game.mode.finishUlt(plan);
  }
  steer(dt, a, rate) { const i = this.G.inp; if (hypot(i.x, i.z) > 0.25) a += clamp(wrapAng(atan2(i.x, i.z) - a), -rate * dt, rate * dt); else if (i.aim !== null) a += clamp(wrapAng(i.aim - a), -rate * dt, rate * dt); return a; }
  /** 最值得去的方向：怪最扎堆的那边 */
  crowd(r = 9) { let b = null; const L = [...this.G.foes.L, ...(this.G.boss?.marks() ?? [])]; for (const f of L) { const d = hypot(f.x - this.x, f.z - this.z); if (d > r + 4) continue; let v = -d * 0.12; for (const q of L) if (hypot(q.x - f.x, q.z - f.z) < 3.2) v += q.w ?? (q.K?.small ? 1 : 1.6); if (!b || v > b.v) b = { v, x: f.x, z: f.z, d }; } return b; }
  /** 野猪：骑上去，一路撞穿。摇杆能拐 */
  *ride(n, burn, pow, path) {
    const { G } = this, big = path?.big ?? (1.5 + 0.5 * n + pow * 0.03), seen = new Set(), i = G.inp, c = !path && this.crowd(12); let a = path ? path.aim() : hypot(i.x, i.z) > 0.25 ? atan2(i.x, i.z) : i.aim ?? (c ? atan2(c.x - this.x, c.z - this.z) : this.a), t = 0, th = 0; const T = path?.time ?? (0.75 + 0.14 * n), me = { k: 'boar', s: 0.4, a, x: this.x, y: 0, z: this.z, sq: 1 }; this.extra = [me]; voice(G, 'boar', 'use'); G.audio.play('charge'); G.view.zoomPunch(0.05);
    yield* this.wait(path?.up ?? 0.14, (k) => { me.s = big * ease.outBack(k); this.y = me.s * 0.95; me.a = a; this.a = this.B.a = a; });
    while (t < T) { const dt = yield; t += dt;
      if (path) a = path.step(dt, a, min(1, t / T));
      else {
        a = this.steer(dt, a, 4.2); const sp = 19 * dt; this.x += sin(a) * sp; this.z += cos(a) * sp; if (G.world.clamp(this, 0.7 + n * 0.1)) { G.view.shake(0.3); if ((th += 1) > 2) { a += PI * 0.62; th = 0; seen.clear(); G.audio.play('thud', { vol: 1 }); G.game.bump(this.x, this.z, 1 + n * 2); } }
      }
      me.x = this.x; me.z = this.z; me.a = this.a = this.B.a = a; me.y = abs(sin(t * 20)) * 0.25; me.rx = sin(t * 20) * 0.1; this.y = big * 0.95 + me.y; const k = F_(G, this.x + sin(a) * big * 0.4, this.z + cos(a) * big * 0.4, big * 1.25 + 0.5, big * 0.95, { seen, fire: burn, flat: true }); if (k) { G.hold(0.03); G.view.shake(0.22); G.audio.play('slice', { n: k }); }
      G.boss?.blast(this.x, this.z, big * 1.2 + 0.6, 5 + 3 * n, seen); G.fx.dust(this.x - sin(a) * big, 0.2, this.z - cos(a) * big, 2, big * 0.5); if (burn && (!path || G.view.gfx.tier !== 'low' || Math.random() < 0.5)) G.fx.burst(this.x - sin(a), 0.3, this.z - cos(a), { n: path ? 1 : 3, colors: [0xff7a1f, 0xffd23a, 0xff3a1a], r: big * 0.7, speed: [0.2, 1], up: [2, 5], size: path ? [0.45, 0.9] : [0.6, 1.2], life: path ? [0.25, 0.46] : [0.4, 0.8], shape: SH.fire, g: -3, drag: 2, grow: true }); G.view.trauma = max(G.view.trauma, 0.2);
    }
    path?.end?.();
    G.debris.cut(G.arch.get('boar'), this.mx({ ...me }), { x: me.x, y: 1, z: me.z }, { x: 0.3, y: 1, z: 0 }, { dir: a, power: 1.4 }); G.fx.pop(me.x, 1, me.z, TINT.boar, 2.4); this.extra = []; const y = this.y; yield* this.wait(path?.down ?? 0.14, (k) => { this.y = y * (1 - k * k); }); this.y = 0;
  }
  /** 弹簧蛙：骑着跳起来，砸下来 */
  *leap(n, burn, pow, arc) {
    const { G } = this, i = G.inp, big = arc?.big ?? (1.6 + 0.5 * n + pow * 0.03), R = arc?.radius ?? (4.2 + 1.1 * n + pow * 0.12), reach = 7 + n, c = !arc && this.crowd(reach), st = hypot(i.x, i.z) > 0.25; let tx, tz; const x0 = this.x, z0 = this.z; if (arc) { arc.aim(x0, z0); tx = arc.x; tz = arc.z; } else if (st) { const a = atan2(i.x, i.z); tx = x0 + sin(a) * reach; tz = z0 + cos(a) * reach; } else if (c) { const d = min(1, reach / max(c.d, 0.1)); tx = x0 + (c.x - x0) * d; tz = z0 + (c.z - z0) * d; } else { tx = x0 + sin(this.a) * 5; tz = z0 + cos(this.a) * 5; }
    for (let k = 0; k < 20 && !G.world.walk(tx, tz); k++) { tx += (x0 - tx) * 0.12; tz += (z0 - tz) * 0.12; } if (this.crew) [tx, tz] = G.game.mode.land(tx, tz); const me = { k: 'frog', s: big, a: this.a, x: x0, y: 0, z: z0, sq: 0.5 }; this.extra = [me]; voice(G, 'frog', 'use'); this.a = this.B.a = me.a = atan2(tx - x0, tz - z0); yield* this.wait(arc ? 0.08 : 0.12, (k) => { me.sq = 1 - 0.5 * sin(k * PI); this.y = big * 0.8 * me.sq; }); G.audio.play('leap', { dur: 0.6 }); G.fx.ring(x0, z0, 3, { color: 0xd8ffb0 }); G.view.zoomPunch(-0.06);
    yield* this.wait(arc ? 0.47 : 0.52, (k) => {
      if (arc) {
        arc.steer(x0, z0, k); tx = arc.x; tz = arc.z;
        this.a = this.B.a = me.a = atan2(tx - x0, tz - z0);
      }
      this.x = x0 + (tx - x0) * k; this.z = z0 + (tz - z0) * k;
      const h = 4 * k * (1 - k) * (arc?.height ?? 7.5);
      if (arc && k <= 0.5) arc.rise(this.x, this.z, h); me.x = this.x; me.z = this.z; me.y = h; me.sq = k < 0.5 ? 1.25 : 1.05; this.y = h + big * 0.85; G.fx.spot(tx, tz, R * (arc ? 1 : 0.5), { color: 0xd8ff8a, life: 0.08, alpha: 0.3 }); }); if (this.crew) { this.ox = this.x; this.oz = this.z; } else { this.ox = undefined; G.world.clamp(this, 0.45); }
    G.fx.slam(this.x, this.z, R * 1.1); G.view.shake(0.9); G.view.zoomPunch(0.09); G.audio.play('dock', { i: 1 }); G.audio.play('boss_fist', { i: 1 }); G.hold(0.08); if (burn) for (let k = 0, count = arc ? G.game.mode.bits(12) : 10; k < count; k++) {
      const a = k / count * TAU;
      if (arc) G.fx.burst(this.x, 0.3, this.z, { n: 4, shape: SH.fire, colors: [0xff9524, 0xffca32, 0xfff095], ang: a, spread: 0.18, speed: [R * 2, R * 3], up: [1, 3], size: [0.45, 0.9], life: [0.32, 0.54], g: 5 });
      else G.fx.blaze(this.x + sin(a) * R * 0.6, 0.2, this.z + cos(a) * R * 0.6, 0.8);
    } G.foes.blast(this.x, this.z, R + 1, R * 0.72, { fire: burn, flat: true }); G.boss?.blast(this.x, this.z, R, 6 + 3 * n); if (!arc) G.game.bump(this.x, this.z, 2 + n * 2, R); me.sq = 0.4;
    yield* this.wait(arc ? 0.09 : 0.2, (k) => { me.sq = 0.4 + 0.7 * ease.outElastic(k); this.y = big * 0.8 * me.sq; }); G.fx.pop(me.x, 1, me.z, TINT.frog, arc ? 1.14 : 2.4); this.extra = []; const y = this.y; yield* this.wait(arc ? 0.06 : 0.1, (k) => { this.y = y * (1 - k); }); this.y = 0;
  }
  /** 门神的拳头：抡起来砸回它脸上 */
  *toss(n, plan) {
    if (plan) { this.G.game.mode.throwFists(plan); return; }
    const { G, B } = this, b = G.boss; if (!b) return; const p = b.face(), x0 = this.x, z0 = this.z; this.a = B.a = atan2(p.x - x0, p.z - z0); const me = { k: 'gfist', s: 0.9, x: x0, y: 2.6, z: z0, a: 0, sq: 1 }; this.extra = [me]; G.audio.play('hero_big'); yield* this.wait(0.12, (k) => { B.tilt = -1.5 * k; }); G.audio.play('dash'); yield* this.wait(0.22, (k) => { B.tilt = -1.5 + 1.7 * k; me.x = x0 + (p.x - x0) * k; me.z = z0 + (p.z - z0) * k; me.y = 2.6 + (p.y - 2.6) * k + sin(k * PI) * 1.6; me.rx = k * 7; }); this.extra = []; B.tilt = 0; b.smack(30); }
  /** 收尾：剑猛地伸长，横扫一大圈 */
  *whirl(n, burn, len0, y0) {
    const { G, B } = this, s = { hit: new Set(), n: 0 }; this.pax = []; G.hud.sword(); this.y = 0; B.y = y0; B.tilt = 0; this.stretch = min(10, len0 * 1.2 + 1.2 + n * 0.12) / C - 0.42 - this.base; this.trail.life = 0.3; const a0 = this.a + 1.6; B.a = a0; G.audio.play('swing', { len: 16 }); G.audio.play('hero_swing'); G.view.zoomPunch(-0.08); let last = a0; yield* this.wait(0.1, () => { B.L = damp(B.L, this.want, 24, 0.016); });
    const T = 0.5, turn = TAU * 1.3; let t = 0; while (t < T) { const dt = yield; t += dt; for (let i = 1; i <= 3; i++) { const k = clamp((t - dt * (1 - i / 3)) / T, 0, 1); B.a = a0 - turn * (0.3 * smooth(k) + 0.7 * ease.outQuad(k)); this.mark(B.a); } B.L = max(B.L, this.want * 0.97); this.a = B.a; this.sweepUlt(last, B.a, s, burn); last = B.a; if (burn) for (let i = 0; i < 3; i++) { const r = rand(1.5, this.len); G.fx.burst(this.x + sin(B.a) * r, 0.7, this.z + cos(B.a) * r, { n: 1, colors: [0xff7a1f, 0xffd23a, 0xff3a1a], speed: [0.2, 1], up: [1, 3], size: [0.5, 1], life: [0.3, 0.5], shape: SH.fire, g: -2, grow: true }); } }
    if (!G.game.mode?.prepareUlt) G.game.bump(this.x, this.z, n, this.len); G.fx.ring(this.x, this.z, this.len, { color: burn ? 0xffa040 : 0xffffff, life: 0.4, width: 0.2 }); this.trail.life = 0.2; this.a = last; G.stat.cut = max(G.stat.cut, s.n);
  }
  sweepUlt(a0, a1, s, burn) {
    const { G } = this, len = this.len + this.fe.reach, lo = min(a0, a1), hi = max(a0, a1); for (const f of [...G.foes.L]) { if (s.hit.has(f)) continue; const dx = f.x - this.x, dz = f.z - this.z, d = hypot(dx, dz); if (d - f.K.r > len || (f.st === 'spawn' && f.y > 3)) continue; const pad = atan2(f.K.r, max(0.4, d)); let q = atan2(dx, dz); while (q < lo - pad) q += TAU; if (q > hi + pad) continue; s.hit.add(f); s.n++; const inn = d < len * 0.62, ang = atan2(dx, dz) - 0.35; G.foes.hurt(f, inn ? 4 : max(0, f.hp - f.K.low), ang, clamp(len - d + 1, 1.5, 4), { kill: inn, how: 'ult', fire: burn, cold: this.uc }); if (s.n < 9) G.fx.hit(f.x, 0.8, f.z, ang, burn ? 0xffa040 : 0xffffff, 4); G.audio.play('slice', { n: s.n }); G.view.shake(0.12); if (s.n % 4 === 1) G.hold(0.025); } if (G.boss?.sweepUlt) G.boss.sweepUlt(this, lo, hi, len, s); else if (!s.boss && G.boss?.reach(this, len)) { s.boss = true; G.boss.dmg(5 + this.pow * 1.3, true); }
    const w = !s.wall && G.world.slash(this.x, this.z, a0, a1, len); if (w && this.m >= w.w.need) { s.wall = true; G.world.open(w.w); G.game.opened(w.w); }
  }
  // ———— 画 ————
  mx(e) { const s = e.s * (KIND[e.k]?.s ? 1 : 1); M.p.set(e.x, e.y, e.z); M.q.setFromEuler(M.e.set(e.rx ?? 0, e.a ?? 0, e.rz ?? 0)); const q = e.sq ?? 1; M.s.set(s * (1.5 - q * 0.5), s * q, s * (1.5 - q * 0.5)); return M.m.compose(M.p, M.q, M.s).clone(); }
  draw(dt) {
    const { G, B } = this, t = G.t, A = G.arch; this.sq = damp(this.sq, 1, 12, dt); this.flash = max(0, (this.flash ?? 0) - dt * 4); this.ow = max(0, (this.ow ?? 0) - dt); const blink = this.ow > 0 && !this.co && !this.dead && sin(t * 45) > 0.3 ? 0.4 : 0; this.skin.userData.flash.value = max(this.flash, blink); const v = max(hypot(this.vx, this.vz), this.trek && !this.board ? 7 : 0), go = !this.co && !this.st && (v > 0.6 || this.trek) && !this.dead && !this.board, ph = (this.step = (this.step ?? 0) + (go ? v * dt * 2.4 : 0)), bob = go ? abs(sin(ph)) * 0.1 : sin(t * 3) * 0.02, k = 1.12, y = this.y + (this.lie ? 0.25 : 0);
    this.g.position.set(this.x, y + bob, this.z); this.g.rotation.set(this.lie ? -1.45 * this.lie : 0, this.a + (this.board ? this.twist ?? 0 : 0), 0); if (this.board) this.g.position.y += 0.22; this.g.scale.set(k * (2 - this.sq), k * this.sq, k * (2 - this.sq)); this.lean = damp(this.lean, (go ? 0.16 : 0) + (this.st ? 0.45 : 0) + (this.hd.fly ? 0.7 : 0) + (this.sw ? 0.12 : 0), 18, dt); this.body.rotation.x = this.lean; this.head.rotation.x = this.lean * 0.4; this.head.position.z = this.lean * 0.4; this.body.rotation.z = damp(this.body.rotation.z, this.sw ? this.sw.sg * 0.22 : 0, 18, dt); const f = go ? sin(ph) : 0; this.fl.position.set(-STEP, go ? max(0, cos(ph)) * 0.16 : 0, f * 0.26); this.fr.position.set(STEP, go ? max(0, -cos(ph)) * 0.16 : 0, -f * 0.26);
    const sx = sin(B.a), sz = cos(B.a), by = B.y + y + bob + (this.board ? 0.22 : 0); this.hr.position.set(this.x + sx * (0.4 + B.push), by, this.z + sz * (0.4 + B.push)); this.hl.position.set(this.x + sx * (0.2 + B.push) - sz * 0.06, by, this.z + sz * (0.2 + B.push) + sx * 0.06); this.hr.scale.setScalar(1.15); this.hl.scale.setScalar(1.15);
    this.blade.off = 0; this.blade.calm = this.ex > 0 || (this.blade.exw ?? 0) > 0; this.blade.exw = this.ex; if (!this.sw) { this.ex = 0; this.blade.bt = 0; } this.blade.shape(B.L + this.ex / C); this.blade.update(dt); const g = this.blade.group; g.position.set(this.x + sx * B.push, by, this.z + sz * B.push); g.rotation.set(B.tilt, B.a, 0); this.blade.roll.rotation.z = B.roll; this.trail.update(dt);
    // 剑上的怪，一只挨一只
    const ct = cos(B.tilt), st = -sin(B.tilt), n = this.pax.length; const top = this.front, gap = max(0.12, (B.L - (this.stretch ?? 0) - 0.08 - this.fe.room - (top ? 0.42 : 0)) / (this.crew ? max(3, n - (top ? 1 : 0)) : max(this.cap, n))), fit = clamp(gap * C / 0.9, 0.38, 0.64); this.pax.forEach((p, i) => { if (p === top) { const r = (B.L + 0.42) * C - 0.2; p.u = r / C; this.hd.draw(dt, g.position.x + sx * r * ct, by + st * r, g.position.z + sz * r * ct, p); return; } const slot = 0.46 + (i + 0.4) * gap; p.u = damp(p.u, slot, 15, dt); p.wob = max(0, p.wob - dt * 1.6); const swing = this.sw ? 0.35 : 0, wig = sin(t * (5 + p.wob * 24) + p.ph) * (0.08 + p.wob * 0.34 + swing * 0.2), r = p.u * C, b_ = this.blade.side_(r), X = g.position.x + sx * r * ct + sz * b_, Z = g.position.z + sz * r * ct - sx * b_, Y = by + st * r; if (p.k === 'fist') { A.get('gfist').dyn.push(this.mx({ x: X, y: Y - 0.4, z: Z, s: 0.5, a: B.a, rx: 0 }), null, p.wob > 0.8 ? 0.4 : 0); return; } const s = p.k === 'jelly' ? fit : fit * (this.crew ? 1.1 : 1.4), e = { x: X, y: Y - MID[p.k] * s * 0.95, z: Z, s, a: B.a + PI / 2 + sin(t * 1.3 + p.ph) * 0.15, rz: wig, sq: 1 + sin(t * 6 + p.ph) * 0.04 + p.wob * 0.14 }; A.get(p.k).dyn.push(this.mx(e), null, p.wob > 0.85 ? 0.5 : 0, p.hot ? COOK[p.k] : undefined); if (p.hot && Math.random() < dt * 1.6) G.fx.burst(X, Y + 0.5, Z, { n: 1, colors: [0xffffff, 0xfff2dc], r: 0.15, speed: [0.1, 0.4], up: [1, 2], size: [0.3, 0.6], life: [0.5, 0.9], shape: SH.puff, g: -0.6, grow: true, a: 0.55 }); if (p.k === 'fire') G.foes.flame(X, Y + 0.12, Z, e.a, p, dt, fit); p.wx = X; p.wz = Z; });
    if (this.fiery && !this.dead) { this.ft = (this.ft ?? 0) + dt * (this.sw ? 60 : 26); while (this.ft > 1) { this.ft--; const r = rand(1.2, this.len); G.fx.burst(g.position.x + sx * r * ct, by + st * r, g.position.z + sz * r * ct, { n: 1, colors: [0xff7a1f, 0xffd23a, 0xff3a1a], r: 0.15, speed: [0.1, 0.6], up: [1.2, 3], size: [0.3, 0.62], life: [0.22, 0.4], shape: SH.fire, g: -2, grow: true }); } G.view.lights.push({ x: this.x + sx * this.len * 0.6, y: 1.2, z: this.z + sz * this.len * 0.6, color: 0xff8a38, r: 4.5, k: 0.45 }); }
    if (this.frosty && !this.dead && Math.random() < dt * 14) { const r = rand(1.2, this.len); G.fx.burst(g.position.x + sx * r * ct, by + st * r, g.position.z + sz * r * ct, { n: 1, colors: [0xffffff, 0xbdf4ff], r: 0.2, speed: [0.1, 0.5], up: [-0.4, 0.4], size: [0.3, 0.6], life: [0.4, 0.7], shape: SH.puff, g: 0.6, grow: true, a: 0.7 }); }
    for (const e of this.extra) A.get(e.k).dyn.push(this.mx(e), null, 0); if (n && this.full && !this.co) { this.blade.pulse = this.blade.pulse > 1.4 ? 0 : this.blade.pulse; }
  }
}
/** 烤熟的颜色 */
export const COOK = { jelly: new THREE.Color(8, 0.8, 0.05), boar: new THREE.Color(1.3, 0.85, 0.16), frog: new THREE.Color(1.6, 0.5, 0.45), fire: new THREE.Color(0.95, 0.95, 0.9), ice: new THREE.Color(1.5, 0.7, 0.3) };
const F_ = (G, x, z, r, inner, o) => G.foes.blast(x, z, r, inner, o);
