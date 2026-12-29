// 各关的头目，和最后那一剑。头目只管"在哪儿、多胖、多少血、现在打不打得着"，怎么动写在各关自己的文件里。
import { clamp, damp, rand, ease, smooth, wrapAng } from '../../engine/util.js';
import { SH } from '../../engine/fx.js';
const { sin, cos, hypot, atan2, PI, min, max, abs } = Math, TAU = PI * 2, C = 1.7;
export class Chief {
  constructor(G, o) { this.G = G; this.K = { r: o.r }; Object.assign(this, { X: 0, Z: 0, y: 0, hp: o.hp, max: o.hp, on: false, awake: true, phase: 0, fl: 0, sq: 1, a: 0, color: 0xffe27a }, o); }
  get open() { return this.on && this.hp > 0 && this.y < 2.4; }
  near(H, R) { if (!this.open) return null; const dx = this.X - H.x, dz = this.Z - H.z; return hypot(dx, dz) - this.r < R ? atan2(dx, dz) : null; }
  slash(H, lo, hi, len, s) {
    if (!this.open || s.boss) return false; const dx = this.X - H.x, dz = this.Z - H.z, d = hypot(dx, dz); if (d - this.r > len) return false; const pad = atan2(this.r, max(d, 0.5)); let q = atan2(dx, dz); while (q < lo - pad) q += TAU; if (q > hi + pad) return false;
    s.boss = true; this.dmg((2 + H.w * 0.42) * H.fe.dmg); this.G.fx.hit(this.X - dx / d * this.r * 0.7, 1.1, this.Z - dz / d * this.r * 0.7, atan2(dx, dz), 0xffffff, 3); this.G.audio.play('slice', { n: 3 }); return true;
  }
  stab(H, st, len) { if (!this.open || st.boss) return null; const s = sin(st.ang), c = cos(st.ang), dx = this.X - H.x, dz = this.Z - H.z, al = dx * s + dz * c; if (al < -0.5 || al > len + this.r * 0.7 || abs(dx * c - dz * s) > this.r + 0.4) return null; st.boss = true; st.stop = true; st.left = 0; this.dmg(7); this.G.fx.hit(this.X, 1.2, this.Z, st.ang, 0xffffff, 4); this.G.audio.play('clang'); this.G.hold(0.06); this.G.view.shake(0.25); return null; }
  stabs() { return this.open && this.ripe ? [{ x: this.X, z: this.Z, K: this.K }] : []; }
  marks() { return this.open ? [{ x: this.X, z: this.Z, w: 3, K: this.K }] : []; }
  blast(x, z, r, n, seen) { if (!this.open || seen?.has(this) || hypot(this.X - x, this.Z - z) > r + this.r) return; seen?.add(this); this.dmg(n, true); }
  reach(H, len) { return this.open && hypot(this.X - H.x, this.Z - H.z) - this.r < len; }
  smack() {} again() {} update(dt) { this.fl = max(0, this.fl - dt * 6); this.sq = damp(this.sq, 1, 9, dt); } dispose() {}
  dmg(n, big) { if (this.hp <= 0) return; this.hp = max(0, this.hp - n); this.fl = 1; this.sq = big ? 0.6 : 0.82; if (big) { this.G.view.shake(0.4); this.G.hold(0.06); this.G.fx.stars(this.X, 2.4, this.Z, 8); } this.hurt?.(n, big); }
}
/** 最后一剑：跳起来，剑疯长，刃朝下劈到底。at() 回目标在哪儿；stand 落在离它多远；cut() 劈开那一下干什么 */
export function chop(G, { at, stand = 8, up = 6, cut, then }) {
  const H = G.hero, B = H.B, V = G.view; H.sw = H.st = null; G.play.swing = null; H.inv = 99; H.busy = true; H.extra = []; H.co = (function* () {
    const x0 = H.x, z0 = H.z, h0 = H.y, y0 = B.y, L = 5.6; let t = 0; G.audio.play('hero_big'); G.audio.play('leap', { dur: 0.8 }); G.slow(0.4, 0.5); V.zoomPunch(-0.08); H.fly = true; const T = 0.95;
    while (t < T) { const dt = yield; t += dt; const k = min(1, t / T), p = at(), a = atan2(p.x - x0, p.z - z0), q = smooth(k); H.x = x0 + (p.x - sin(a) * stand - x0) * q; H.z = z0 + (p.z - cos(a) * stand - z0) * q; H.y = h0 * (1 - k) + up * sin(min(1, k * 1.15) * PI * 0.55); H.a = B.a = a; B.tilt = -1.45 * smooth(min(1, k * 1.8)); B.roll = PI / 2 * min(1, k * 2); H.stretch = L * smooth(k); if (Math.random() < 0.7) G.fx.burst(H.x, H.y, H.z, { n: 1, colors: [0xffe27a, 0xffffff, 0x8ff0ff], r: 2.4, speed: [0.2, 1], up: [6, 14], size: [0.14, 0.3], life: [0.3, 0.6], shape: SH.streak, g: 0 }); }
    G.audio.play('swing', { len: 20 }); G.audio.play('hero_swing'); H.trail.clear(); H.trail.life = 0.5; const yt = H.y; t = 0; while (t < 0.17) { const dt = yield, a = B.tilt; t += dt; const k = min(1, t / 0.17), y1 = H.y, sx = sin(B.a), sz = cos(B.a); H.y = yt * (1 - k); B.tilt = -1.45 + 1.5 * ease.inQuad(k); for (let i = 1; i <= 4; i++) { const q = a + (B.tilt - a) * i / 4, y = y1 + (H.y - y1) * i / 4 + 0.8, r = (B.L + 0.4) * C, c = cos(q); H.trail.glow = 0xffe27a; H.trail.add(H.x + sx * c * 1.2, y - sin(q) * 1.2, H.z + sz * c * 1.2, H.x + sx * c * r, max(0.1, y - sin(q) * r), H.z + sz * c * r); } }
    const p = at(); G.hold(0.2); G.hud.flash(); V.shake(1); V.zoomPunch(0.14); H.y = 0; H.fly = false; G.fx.crash(p.x, p.z, -sin(B.a), -cos(B.a), 3); cut(p, B.a); G.slow(0.25, 0.6); G.audio.play('winbig'); G.audio.play('explode'); t = 0; while (t < 0.9) { const dt = yield; t += dt; H.stretch = max(0, H.stretch - dt * 9); B.tilt = damp(B.tilt, 0, 6, dt); B.roll = damp(B.roll, 0, 6, dt); } H.stretch = 0; B.tilt = B.roll = 0; B.y = y0; H.trail.life = 0.2; then();
  })();
}
export { clamp, rand, wrapAng };
