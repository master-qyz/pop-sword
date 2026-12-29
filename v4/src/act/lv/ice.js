// 冰湖。脚下全是冰，怪挨一下不怎么疼，但能滑出去老远，一路撞着别的一起滑，滑进冰窟窿就没了。摇杆往哪推，就往哪打。
// 头一只掉进洞，溅起来的水冻在剑尖上，剑成了冰球杆。冰块王砸下来会砸裂冰面，裂开的洞留着接着用。
// 冰块大王掉进洞里，泡小一圈又蹦出来，三回泡没。最后一回，满场的怪跟着水打转，全漏进洞里。
import * as THREE from 'three';
import { toonMesh, toonMat } from '../../engine/toon.js';
import { merge, box, cyl, sph } from '../../engine/geo.js';
import { clamp, damp, rand, ease, pick, wrapAng } from '../../engine/util.js';
import { SH } from '../../engine/fx.js';
import { KIND, voice } from '../foes.js';
const { sin, cos, hypot, atan2, PI, min, max, abs, sign, ceil } = Math, TAU = PI * 2, M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), E = new THREE.Euler(0, 0, 0, 'YXZ'), CN = '零一二三四五六七八九十';
/** 几只一摞：排成一溜、三角、一圈，都是一杆下去最过瘾的阵 */
const RACK = {
  line: (n) => Array.from({ length: n }, (_, i) => [0, (i - (n - 1) / 2) * 1.25]), tri: (n) => { const L = []; for (let r = 0; L.length < n; r++) for (let i = 0; i <= r && L.length < n; i++) L.push([(i - r / 2) * 1.25, r * 1.1 - 1.1]); return L; }, ring: (n) => Array.from({ length: n }, (_, i) => [sin(i / n * TAU) * 1.7, cos(i / n * TAU) * 1.7]),
};
const ACT = [
  { n: '开球', need: 36, atk: 3, cap: 13, gap: 4, rack: [['tri', { jelly: 6 }], ['line', { jelly: 5 }], ['ring', { jelly: 7 }], ['tri', { jelly: 5, ice: 1 }]] },
  { n: '冰块王', need: 106, atk: 5, cap: 16, gap: 3.8, king: 2, rack: [['tri', { jelly: 4, ice: 2 }], ['ring', { jelly: 6, ice: 2 }], ['line', { jelly: 3, boar: 2 }], ['tri', { jelly: 5, boar: 1 }]] },
  { n: '冰块大王', need: 1e9, atk: 4, cap: 12, gap: 5, boss: true, rack: [['tri', { jelly: 6 }], ['line', { jelly: 5 }], ['ring', { jelly: 5, ice: 1 }]] },
], SIZE = [[2.1, 4], [1.65, 3.15], [1.25, 2.4]], MASS = { iceking: 6, boar: 2, ice: 1.3 };
export class Ice {
  constructor(G) { this.G = G; this.grown = 4; this.song = 'ice'; this.dead = '冻成冰棍了。从这一段接着打。'; this.t = 0; this.sec = 0; this.sunk = 0; this.dunk = 0; this.next = 7; this.stingy = 15; this.slick = 5; this.rub = 1.6; this.holes = []; this.cracks = []; this.shots = new Map(); this.sid = 0; this.kings = 0; this.kt = 5; this.cheerT = 0; this.mute = new Set(['hard', 'dizzy']); }
  // ———— 冰场 ————
  load() {
    const { G } = this, tall = innerWidth < innerHeight; this.tall = tall; this.w = tall ? 8.4 : 13; this.h = tall ? 12.5 : 8.6; this.rr = 4; const me = this; G.world.rink({ walk: (x, z) => me.sd(x, z) < 0 && !me.hole(x, z, 0.3), clamp: (o, r) => me.fence(o, r) });
    for (const [x, z] of tall ? [[0, -8], [-5.2, -0.6], [5.4, -2.6]] : [[0, -4.5], [-9, -0.4], [9.2, -2.2]]) this.dig(x, z, 1.5, true);
    this.grp = new THREE.Group(); G.view.scene.add(this.grp); this.mat = toonMat(); this.geo = this.ground(); const m = toonMesh(this.geo, { mat: this.mat, outline: false, shadow: false }); m.receiveShadow = true; m.frustumCulled = false; this.grp.add(m);
    this.deco = []; const put = (k, a, d, o = {}) => { const [x, z] = this.edge(a, d); this.deco.push({ k, x, z, y: this.high(x, z) - 0.1, a: atan2(-x, -z), s: 1, ph: rand(6), ...o }); }; for (let i = 0; i < 34; i++) put('fir', i / 34 * TAU + rand(-0.06, 0.06), i % 2 ? rand(5.5, 8) : rand(3.6, 5), { s: rand(1.1, 1.8), a: rand(6) }); for (let i = 0; i < 6; i++) put('lantern', (i + 0.5) / 6 * TAU, 1.9, { s: 1.15 });
    for (let i = 0; i < 13; i++) { const a = PI + (i - 6) * (tall ? 0.13 : 0.17); put(pick(['c_cat', 'c_bear', 'c_bunny', 'man']), a, 2.5 + (i % 2) * 0.9, { fan: true, s: 1.05 }); }
  }
  /** 离场边多远：里头是负的 */
  sd(x, z) { const qx = abs(x) - this.w + this.rr, qz = abs(z) - this.h + this.rr; return hypot(max(qx, 0), max(qz, 0)) + min(max(qx, qz), 0) - this.rr; }
  out(x, z) { const e = 0.05, dx = this.sd(x + e, z) - this.sd(x - e, z), dz = this.sd(x, z + e) - this.sd(x, z - e), l = hypot(dx, dz) || 1; return [dx / l, dz / l]; }
  edge(a, d) { let r = 1; while (r < 40 && this.sd(sin(a) * r, cos(a) * r) < d) r += 0.1; return [sin(a) * r, cos(a) * r]; }
  high(x, z) { const d = this.sd(x, z), s = (v) => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); }; return s(d / 0.55) * 0.85 + s((d - 1.5) / 12) * 5 + s((d - 0.4) / 3) * 0.35 * (sin(x * 0.9 + z * 0.4) + sin(z * 1.1 - x * 0.3)); }
  ground() {
    const X = this.w + 26, Z = this.h + 26, nx = 84, nz = 84, g = new THREE.PlaneGeometry(X * 2, Z * 2, nx, nz).rotateX(-PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { let x = p.getX(i), z = p.getZ(i); const u = x / X, v = z / Z; x = sign(u) * abs(u) ** 1.35 * X; z = sign(v) * abs(v) ** 1.35 * Z; const d = this.sd(x, z); p.setXYZ(i, x, d < 0 ? -0.35 * min(1, -d) : this.high(x, z), z); } g.computeVertexNormals(); const c1 = new THREE.Color(0xc4d8f4), c2 = new THREE.Color(0xffffff);
    const sh = new THREE.Shape(), { w, h, rr } = this, a = w - 0.02, b = h - 0.02; sh.moveTo(-a + rr, -b); sh.lineTo(a - rr, -b); sh.absarc(a - rr, -b + rr, rr, -PI / 2, 0); sh.lineTo(a, b - rr); sh.absarc(a - rr, b - rr, rr, 0, PI / 2); sh.lineTo(-a + rr, b); sh.absarc(-a + rr, b - rr, rr, PI / 2, PI); sh.lineTo(-a, -b + rr); sh.absarc(-a + rr, -b + rr, rr, PI, PI * 1.5); const ice = new THREE.ShapeGeometry(sh, 14).rotateX(-PI / 2);
    const line = (c, x, z, sx, sz, y = 0.012) => ({ g: box(sx, 0.012, sz), c, m: { k: 'ice', ink: 0 }, p: [x, y, z] }), ring = (c, x, z, r, t = 0.16) => ({ g: new THREE.RingGeometry(r - t, r, 48).rotateX(-PI / 2), c, m: { k: 'ice', ink: 0 }, p: [x, 0.02, z] }), red = 0xff8f8a, blue = 0x7fb4f4, L = this.tall ? [line(red, 0, 0, w * 2 - 0.4, 0.26), line(blue, 0, -h * 0.42, w * 2 - 0.4, 0.2), line(blue, 0, h * 0.42, w * 2 - 0.4, 0.2)] : [line(red, 0, 0, 0.26, h * 2 - 0.4), line(blue, -w * 0.42, 0, 0.2, h * 2 - 0.4), line(blue, w * 0.42, 0, 0.2, h * 2 - 0.4)];
    return merge([{ g, c: 0xffffff, m: { k: 'snow', ink: 0 }, paint: (x, y, z, c) => { c.copy(c2).lerp(c1, clamp(0.5 - y * 0.12 + 0.25 * sin(x * 0.7 + z * 0.5), 0, 0.8)); } }, { g: ice, c: 0xd2f0ff, m: { k: 'ice', ink: 0, rough: 0.3, amp: 0.35, rim: 0.2 } }, ...L, ring(blue, 0, 0, 2.6), ring(red, 0, 0, 0.45, 0.45)]);
  }
  leave() { const { G } = this; G.view.scene.remove(this.grp); this.mat.dispose(); this.geo.dispose(); }
  hole(x, z, m = 0) { return this.holes.find((h) => h.k > 0.5 && hypot(x - h.x, z - h.z) < h.r + m) ?? null; }
  dig(x, z, r, now) { const h = { x, z, r, k: now ? 1 : 0, a: rand(6), sq: 1, w: 0 }; this.holes.push(h); return h; }
  /** 别出场子，走路的别掉洞里。滑着的、扑着的不拦 */
  fence(o, r) {
    let hit = false; const H = this.G.hero, d = this.sd(o.x, o.z) + r; if (d > 0) { const [nx, nz] = this.out(o.x, o.z); o.x -= nx * d; o.z -= nz * d; hit = true; }
    if (o === H ? !H.st && !H.co : o.st === 'go' || o.st === 'wind') for (const h of this.holes) { if (h.k < 0.5) continue; const dx = o.x - h.x, dz = o.z - h.z, q = hypot(dx, dz) || 0.01, R = h.r + r * 0.8; if (q < R) { o.x = h.x + dx / q * R; o.z = h.z + dz / q * R; } } return hit;
  }
  start() {
    const { G } = this, F = G.foes; Object.assign(G.stat, { sunk: 0, shot: 0, kings: 0 }); G.view.mood('day', 0.01); const h = this.holes[0]; for (let i = 0; i < 6; i++) { const f = F.add('jelly', h.x, h.z + h.r + 1 + i * 1.12, { st: 'go', y: 0, calm: 1 }); f.a = 0; } this.slip = 1.3;
  }
  put() { const H = this.G.hero; H.x = 0; H.z = this.h - 2.2; if (this.hole(H.x, H.z, 1)) H.x = 3.5; H.a = H.B.a = PI; }
  retry() { const { G } = this; this.next = 1.2; this.boss = null; this.fin = false; this.kings = 0; this.kt = 3; this.shots.clear(); this.sunk = this.sec ? ACT[this.sec - 1].need : 0; for (const c of this.cracks) this.heal(c); this.cracks = []; if (this.sec === 2) this.bossIn(2.2); if (G.hero.form !== 'stick' && this.wet) G.hero.wear('stick'); }
  // ———— 一杆 ————
  mass(f) { return f.m ?? MASS[f.k] ?? 1; }
  rad(f) { return f.K.r; }
  /** 往哪打：摇杆推着就往那边，没推就顺着剑；附近有洞，偷偷往洞里歪一点 */
  way(x, z, base, loose) { let b = null, bv = loose ? 1.15 : 0.55; for (const h of this.holes) { if (h.k < 0.5) continue; const d = hypot(h.x - x, h.z - z), v = abs(wrapAng(atan2(h.x - x, h.z - z) - base)) + d * 0.022; if (v < bv) { bv = v; b = h; } } return b; }
  smack(f, dmg, ang, pow, o) {
    if (o.how === 'burn') return undefined; if (f.st === 'sink' || (f.st === 'spawn' && f.y > 3)) return false; const { G } = this, H = G.hero, F = G.foes, i = G.inp, heavy = f.k === 'iceking'; f.fl = 1; f.sq = 0.7; f.calm = false; F.drop(f); if (o.fire) f.burn = 2.4; let go = ang, p = 12, sh = null;
    if (o.how === 'slash' && H.sw) { const s = H.sw; if (s.go === undefined) { const st = hypot(i.x, i.z) > 0.3, free = !st && i.aim === null; let base = st ? atan2(i.x, i.z) : s.d; const me = atan2(f.x - H.x, f.z - H.z); if (abs(wrapAng(base - me)) > 2) base = me; const r = H.len * 0.7; s.go = base; s.hole = this.way(H.x + sin(s.d) * r, H.z + cos(s.d) * r, base, free); s.shot = ++this.sid; }
      go = s.go; if (s.hole) { const q = atan2(s.hole.x - f.x, s.hole.z - f.z), k = wrapAng(q - go); go += clamp(k, -0.6, 0.6); } p = (H.form === 'stick' ? 17 : 10) + min(7, H.w * 0.9) + (s.big ? 3 : 0); sh = s.shot; }
    else if (o.how === 'stab') { go = H.st?.ang ?? ang; p = 22; const h = this.way(f.x, f.z, go); if (h) go = atan2(h.x - f.x, h.z - f.z); sh = ++this.sid; } else if (o.how === 'ult') { p = 21; sh = (this.us ??= ++this.sid); const h = this.way(f.x, f.z, ang); if (h && Math.random() < 0.7) go = atan2(h.x - f.x, h.z - f.z); if (o.cold) { f.glide = 3; G.fx.frost(f.x, f.z); } }
    if (heavy) { this.shove(f, go, p, o); return true; } f.hp = o.how === 'ult' ? min(f.hp, f.K.low) : max(1, f.hp - dmg * 0.8); const fresh = f.st !== 'puck'; this.launch(f, sin(go) * p / this.mass(f) ** 0.5, cos(go) * p / this.mass(f) ** 0.5, sh); if (fresh) voice(G, f.k, 'cut'); G.audio.play('bat', { v: 0.7 }); G.fx.burst(f.x, 0.2, f.z, { n: 5, colors: [0xffffff, 0xbdf4ff], ang: go, spread: 0.6, speed: [4, 9], up: [1, 4], size: [0.1, 0.24], life: [0.25, 0.5], shape: SH.shard, g: 16 }); return true;
  }
  launch(f, vx, vz, shot) { this.G.foes.drop(f); f.st = 'puck'; f.t = 0; f.y = 0; f.vx = vx; f.vz = vz; f.vy = 0; f.shot = shot; f.sp = rand(6, 14) * pick([-1, 1]); f.dizzy = true; }
  /** 大块头：滑得短，多挨几下也就进去了。大王只有晕着才推得动 */
  shove(f, go, p, o) {
    const { G } = this, b = f === this.boss; let k = (o.how === 'ult' ? 0.55 : o.how === 'stab' ? 0.42 : 0.4) * (b ? [0.5, 0.56, 0.62][this.dunk] : 0.8); if (b && f.ks !== 'dizzy') { k *= 0.12; G.audio.play('clang'); G.fx.spark(f.x, 1.4, f.z, go, 0xbdf4ff, 6); } else { voice(G, 'ice', 'poke'); G.audio.play('thud', { vol: 0.9 }); G.fx.hit(f.x, 1.2, f.z, go, 0xffffff, 2); }
    const m = b && f.ks !== 'dizzy' ? 0.3 : 0.55; f.vx = f.vx * m + sin(go) * p * k; f.vz = f.vz * m + cos(go) * p * k; if (!b && f.ks !== 'leap') { f.ks = 'dizzy'; f.kt = 1.5; f.warn && (f.warn.cancelled = true); } for (const c of this.cracks) if (!c.open && hypot(c.x - f.x, c.z - f.z) < 1.9) this.split(c, 1);
  }
  // ———— 滑 ————
  slide(dt) {
    const { G } = this, F = G.foes, H = G.hero, L = F.L.filter((f) => f.st !== 'spawn' && f.st !== 'sink' && f.y < 1.3), mv = L.filter((f) => f.st === 'puck'); let top = 0; for (const f of mv) top = max(top, hypot(f.vx, f.vz)); const n = clamp(ceil(top * dt / 0.3), 1, 5), h = dt / n;
    for (let s = 0; s < n; s++) for (const f of mv) {
      if (f.st !== 'puck') continue; let v = hypot(f.vx, f.vz); const R = this.rad(f);
      if (v > 2.5 && !this.fin) for (const o of this.holes) { if (o.k < 0.5) continue; const dx = o.x - f.x, dz = o.z - f.z, d = hypot(dx, dz); if (d > 6) continue; const q = wrapAng(atan2(dx, dz) - atan2(f.vx, f.vz)); if (abs(q) < 0.5) { const a = atan2(f.vx, f.vz) + clamp(q, -2 * h, 2 * h); f.vx = sin(a) * v; f.vz = cos(a) * v; } }
      f.x += f.vx * h; f.z += f.vz * h; const d = this.sd(f.x, f.z) + R * 0.9; if (d > 0) { const [nx, nz] = this.out(f.x, f.z), k = f.vx * nx + f.vz * nz; f.x -= nx * d; f.z -= nz * d; if (k > 0) { f.vx -= nx * k * 1.8; f.vz -= nz * k * 1.8; if (k > 5) { f.sq = 0.7; G.audio.play('thud', { vol: min(0.7, k * 0.05) }); G.fx.burst(f.x + nx * 0.5, 0.5, f.z + nz * 0.5, { n: 4, colors: [0xffffff, 0xdfeaff], r: 0.3, speed: [1, 4], up: [2, 5], size: [0.3, 0.6], life: [0.3, 0.5], shape: SH.puff, g: 7, drag: 1.4, grow: true }); } } }
      for (const g of L) { if (g === f || g.st === 'sink' || g.y > 1.3) continue; const dx = g.x - f.x, dz = g.z - f.z, r = (R + this.rad(g)) * 0.95, q = hypot(dx, dz) || 0.01; if (q > r) continue; const nx = dx / q, nz = dz / q, a = this.mass(f), b = this.mass(g), rv = (f.vx - g.vx) * nx + (f.vz - g.vz) * nz, over = (r - q); f.x -= nx * over * b / (a + b); f.z -= nz * over * b / (a + b); g.x += nx * over * a / (a + b); g.z += nz * over * a / (a + b); if (rv <= 0) continue; const j = 1.88 * rv / (1 / a + 1 / b);
        f.vx -= j / a * nx; f.vz -= j / a * nz; if (rv > 2.5) { const m = g.k === 'iceking'; if (!m) { const vx = g.vx * (g.st === 'puck' ? 1 : 0.2) + j / b * nx, vz = g.vz * (g.st === 'puck' ? 1 : 0.2) + j / b * nz; if (g.st !== 'puck') { this.launch(g, vx, vz, f.shot); mv.push(g); g.hp = max(1, g.hp - 3); } else { g.vx = vx; g.vz = vz; if (g.shot === null || g.shot === undefined) g.shot = f.shot; } } else if (g !== this.boss || g.ks === 'dizzy') { g.vx += j / b * nx; g.vz += j / b * nz; } g.fl = 0.8; g.sq = 0.75; f.sq = 0.75; f.hp = max(1, f.hp - 1.5); G.audio.play('bowl', { v: clamp(rv * 0.06, 0.25, 0.9) }); G.fx.burst((f.x + g.x) / 2, 0.6, (f.z + g.z) / 2, { n: 3, colors: [0xffffff, 0xffe27a], speed: [2, 6], up: [2, 5], size: [0.14, 0.28], life: [0.2, 0.4], shape: SH.star, g: 8 }); if (rv > 9) G.view.shake(0.06); } }
    }
    for (const f of mv) { if (f.st !== 'puck') continue; f.glide = max(0, (f.glide ?? 0) - dt); const v = hypot(f.vx, f.vz), k = max(0, v * Math.exp(-(f.glide ? 0.05 : 0.5) * dt) - (f.glide ? 0 : 2.2) * dt); if (v > 0.01) { f.vx *= k / v; f.vz *= k / v; } f.a += f.sp * dt * min(1, v / 8); if (v > 6 && Math.random() < dt * 24) G.fx.burst(f.x, 0.08, f.z, { n: 1, colors: [0xffffff, 0xdff4ff], r: 0.3, speed: [0.2, 1], up: [0.4, 1.6], size: [0.2, 0.42], life: [0.25, 0.45], shape: SH.puff, g: 1, grow: true }); if (k < 1.1 && !this.fin) { f.t = 0; f.shot = null; if (f.hp <= f.K.low) { f.st = 'dizzy'; f.dz = f.K.small ? 1.9 : 3; } else { f.st = 'tired'; f.rest = 0.6; } } }
    // 掉洞里
    for (const f of [...L]) { const big = f.k === 'iceking'; if (f.st === 'sink' || f.y > 0.7 || (big ? f.ks !== 'dizzy' : f.st === 'go' || f.st === 'wind')) continue; const o = this.holes.find((o) => o.k > 0.5 && hypot(f.x - o.x, f.z - o.z) < o.r * (f.k === 'iceking' ? 0.8 : 0.92)); if (o) this.sink(f, o); }
  }
  sink(f, o) {
    const { G } = this, H = G.hero, heavy = f.k === 'iceking', mine = f.shot !== null && f.shot !== undefined; G.foes.drop(f); f.st = 'sink'; f.t = 0; f.o = o; f.sx = f.x; f.sz = f.z; o.sq = 0.6; this.splash(o.x, o.z, heavy ? 2.4 : 1); if (heavy) { o.r = max(o.r, min(2.6, this.rad(f) * 1.15)); G.view.shake(0.7); G.view.zoomPunch(0.08); G.audio.play('dock', { i: 1 }); G.slow(0.35, 0.3); for (const g of [...G.foes.L]) { const d = hypot(g.x - o.x, g.z - o.z); if (g !== f && g.st !== 'sink' && g.st !== 'spawn' && g.k !== 'iceking' && d < 6) this.launch(g, (g.x - o.x) / d * 9, (g.z - o.z) / d * 9, null); } }
    if (this.fin) { this.fn = (this.fn ?? 0) + 1; G.audio.play('blip', { n: min(16, this.fn) }); G.stat.sunk++; return; }
    if (f === this.boss) { this.dunked(o); return; } this.sunk += heavy ? 5 : 1; G.stat.sunk++; if (heavy) { this.kings--; this.beat = (this.beat ?? 0) + 1; G.stat.kings++; G.audio.play('hero_yay'); H.gain(4); G.fx.text(o.x, 3, o.z, '大块头下去了', { color: '#8ff0ff', size: 28, life: 1.3 }); }
    let n = 1; if (mine) { const q = this.shots.get(f.shot) ?? { n: 0 }; q.n++; q.t = this.t; this.shots.set(f.shot, q); n = q.n; G.stat.shot = max(G.stat.shot, n); } G.audio.play('plop', { n: min(6, n) }); G.audio.play('blip', { n: min(16, 2 + n * 2) }); if (n >= 2) { G.fx.text(o.x, 2 + n * 0.12, o.z, n >= 3 ? `一杆${CN[min(10, n)]}只` : '两只', { color: n > 4 ? '#ffd84a' : '#ffffff', size: 22 + min(16, n * 2.4), life: 0.9 }); this.cheerT = min(2.2, 0.5 + n * 0.3); if (n === 4 || n === 7) G.audio.play('hero_yay'); if (n > 3) G.view.zoomPunch(0.03); }
    if (!this.wet && mine) this.freeze(o); F_due(G, f, o, this);
  }
  splash(x, z, k = 1) { const { G } = this; G.fx.burst(x, 0.2, z, { n: 9 * k, colors: [0xffffff, 0x9fe4ff, 0x5cc8f5], r: 0.6 * k, speed: [1, 3.4 * k], up: [5, 8 + 3 * k], size: [0.18, 0.42 * k], life: [0.4, 0.8], shape: SH.puff, g: 18 }); G.fx.ring(x, z, 2 * k, { color: 0xffffff, life: 0.5 }); if (k > 1) G.audio.play('ashore'); }
  /** 溅起来的水冻在剑尖上 */
  freeze(o) {
    const { G } = this, H = G.hero, me = this; this.wet = true; G.slow(0.35, 0.5); for (let i = 0; i < 14; i++) { const T = 0.5, tx = H.x + sin(H.B.a) * H.len, tz = H.z + cos(H.B.a) * H.len; G.fx.parts.add({ x: o.x + rand(-0.6, 0.6), y: 0.5, z: o.z + rand(-0.6, 0.6), vx: (tx - o.x) / T, vz: (tz - o.z) / T, vy: 7 + rand(-1, 1), g: 26, drag: 0, size: rand(0.25, 0.5), life: T, t: -i * 0.01, r: 0.6, gg: 0.9, b: 1, a: 1, shape: SH.dot, rot: 0, spin: 0 }); }
    this.fz = 0.42; this.said = () => { H.wear('stick'); const x = H.x + sin(H.B.a) * H.len, z = H.z + cos(H.B.a) * H.len; G.fx.frost(x, z); G.fx.stars(x, 1, z, 10, 0x8ff0ff); G.audio.play('freeze'); G.audio.play('grow'); G.view.zoomPunch(0.06); G.fx.text(H.x, 3, H.z, '冻成冰球杆了', { color: '#8ff0ff', size: 26, life: 1.5 }); me.next = min(me.next, 1); };
  }
  // ———— 裂冰 ————
  crack(x, z) { if (this.holes.length + this.cracks.length >= 7 || this.sd(x, z) > -2.4 || this.holes.some((h) => hypot(h.x - x, h.z - z) < h.r + 2.6) || this.cracks.some((c) => hypot(c.x - x, c.z - z) < 3)) return; const { G } = this, c = { x, z, hp: 2, t: 0, q: G.fx.stamp(SH.crack, x, 0.05, z, { size: 1.9, life: 600, color: 0x4f86c8 }) }; this.cracks.push(c); G.audio.play('cutstone'); }
  heal(c) { c.q.t = c.q.life; }
  split(c, n = 2) { const { G } = this; c.hp -= n; G.audio.play('cutstone'); G.fx.frost(c.x, c.z); if (c.hp > 0 || c.open) return; c.open = true; this.heal(c); this.cracks.splice(this.cracks.indexOf(c), 1); this.dig(c.x, c.z, 1.5); G.audio.play('shatter'); G.view.shake(0.4); G.fx.burst(c.x, 0.2, c.z, { n: 18, colors: [0xffffff, 0xbdf4ff, 0x8fd8ff], r: 1, speed: [2, 7], up: [4, 9], size: [0.2, 0.45], life: [0.5, 0.9], shape: SH.shard, g: 20 }); }
  // ———— 大块头 ————
  drift(f, dt) {
    if (f.st === 'puck') return true; if (f.st === 'sink') { const o = f.o, k = min(1, f.t / 0.55); f.x = f.sx + (o.x - f.sx) * min(1, k * 1.6); f.z = f.sz + (o.z - f.sz) * min(1, k * 1.6); f.y = sin(min(1, k * 1.4) * PI) * 0.5 - k * k * (f.k === 'iceking' ? 5 : 2.4); f.a += dt * 8; if (k >= 1 && f !== this.boss) this.G.foes.gone(f); return true; }
    if (f.k !== 'iceking') { if (f.pst === 'act' && f.st === 'tired' && f.k === 'jelly') { f.vx = sin(f.dir) * 4.5; f.vz = cos(f.dir) * 4.5; } f.pst = f.st; return false; } this.king(f, dt); return true;
  }
  king(f, dt) {
    const { G } = this, H = G.hero, b = f === this.boss, dx = H.x - f.x, dz = H.z - f.z, d = hypot(dx, dz) || 1, to = atan2(dx, dz), R = this.rad(f), go = (s, t = 0) => { f.ks = s; f.kt = t; f.t = 0; }; f.kt = (f.kt ?? 2) - dt; f.ks ??= 'go'; f.d = d; f.dz = 1; const quiet = G.game.quiet || H.dead;
    if (f.ks !== 'charge' && f.ks !== 'leap') { f.x += f.vx * dt; f.z += f.vz * dt; const q = Math.exp(-(f.ks === 'dizzy' ? 1.15 : 3) * dt); f.vx *= q; f.vz *= q; const e = this.sd(f.x, f.z) + R; if (e > 0) { const [nx, nz] = this.out(f.x, f.z), k = f.vx * nx + f.vz * nz; f.x -= nx * e; f.z -= nz * e; if (k > 0) { f.vx -= nx * k * 1.6; f.vz -= nz * k * 1.6; } } }
    if (f.ks === 'dizzy') { for (const h of this.holes) { const X = h.x - f.x, Z = h.z - f.z, q = hypot(X, Z) || 1; if (h.k > 0.5 && q < h.r + R + 0.6 && (f.vx * X + f.vz * Z > 0 || q < h.r + 0.4)) { f.vx += X / q * 13 * dt; f.vz += Z / q * 13 * dt; } } f.sq = damp(f.sq, 1 + 0.05 * sin(this.t * 9), 8, dt); f.a += dt * hypot(f.vx, f.vz) * 0.5; if (f.kt <= 0 && hypot(f.vx, f.vz) < 1.5) go('go', b ? 0.7 : 1.4); return; }
    if (f.ks === 'go') { this.fence_(f, R); f.hop += dt * 1.5; const up = max(0, sin((f.hop % 1) * TAU)); f.y = up * 0.35; f.a += wrapAng(to - f.a) * min(1, dt * 4); if (!quiet && d > 3) { f.x += sin(to) * f.K.sp * up * 1.6 * dt; f.z += cos(to) * f.K.sp * up * 1.6 * dt; } if (up === 0 && f.upp) { G.audio.play('thud', { vol: 0.4 }); G.view.shake(0.05); f.sq = 0.85; } f.upp = up > 0;
      if (f.kt <= 0 && !quiet && d < 15) { f.y = 0; const leap = b ? (f.n = (f.n ?? 0) + 1) % 3 === 0 : true; if (leap) { f.tx = clamp(H.x + H.vx * 0.4, -this.w + 3, this.w - 3); f.tz = clamp(H.z + H.vz * 0.4, -this.h + 3, this.h - 3); f.x0 = f.x; f.z0 = f.z; f.warn = G.fx.warn('circle', f.tx, f.tz, { r: R + 1.4, life: 1.35 }); go('crouch', 0.75); } else { f.dir = to; f.left = 3 + this.dunk * 2; f.warn = G.fx.warn('line', f.x, f.z, { len: 14, half: R * 0.9, ang: to, life: 0.85 }); go('aim', 0.85); } voice(G, 'ice', 'poke'); } return; }
    if (f.ks === 'crouch') { f.sq = 0.62; f.a = atan2(f.tx - f.x, f.tz - f.z); if (f.kt <= 0) { go('leap'); f.sq = 1.3; G.audio.play('leap', { dur: 0.6 }); voice(G, 'ice', 'use'); } return; }
    if (f.ks === 'leap') { const k = min(1, f.t / 0.6); f.x = f.x0 + (f.tx - f.x0) * k; f.z = f.z0 + (f.tz - f.z0) * k; f.y = 4 * k * (1 - k) * 6; if (k >= 1) { f.y = 0; f.sq = 0.5; f.warn = null; f.vx = f.vz = 0; G.view.shake(0.7); G.audio.play('boss_fist', { i: 1 }); G.fx.ring(f.x, f.z, R + 2.6, { color: 0xffffff, life: 0.4 }); G.fx.dust(f.x, 0.2, f.z, 10, 1.2, 0xffffff); if (hypot(H.x - f.x, H.z - f.z) < R + 1.4) H.hit(atan2(H.x - f.x, H.z - f.z), null); this.scatter(f, R + 2.6, 10); this.crack(f.x, f.z); if (b && this.dunk) { go('go', 0.25); f.n = 0; } else go('dizzy', b ? 1.1 : 1.7); const o = this.hole(f.x, f.z, -0.2); if (o && !b) this.sink(f, o); } return; }
    if (f.ks === 'aim') { f.sq = 0.75 + 0.05 * sin(f.t * 40); f.a = f.dir; if (f.kt <= 0) { go('charge'); f.warn = null; G.audio.play('charge'); voice(G, 'ice', 'use'); } return; }
    if (f.ks === 'charge') { const v = 15 + this.dunk * 2.2; f.vx = sin(f.dir) * v; f.vz = cos(f.dir) * v; f.x += f.vx * dt; f.z += f.vz * dt; f.a += dt * 7; const o = this.hole(f.x, f.z, R * 0.6); f.y = damp(f.y, o ? 1.3 : 0, 14, dt); if (Math.random() < dt * 50) G.fx.dust(f.x, 0.1, f.z, 1, R * 0.4, 0xffffff); this.scatter(f, R + 0.5, 15); if (d < R + 0.5 && H.y < 1.5) H.hit(f.dir, null);
      const e = this.sd(f.x, f.z) + R; if (e > 0) { const [nx, nz] = this.out(f.x, f.z); f.x -= nx * e; f.z -= nz * e; f.sq = 0.6; G.view.shake(0.5); G.audio.play('thud', { vol: 1 }); G.fx.dust(f.x + nx * R, 0.6, f.z + nz * R, 10, 1.2, 0xffffff); if (--f.left > 0) { const k = f.vx * nx + f.vz * nz; let a = atan2(f.vx - 2 * k * nx, f.vz - 2 * k * nz); a += clamp(wrapAng(to - a), -0.7, 0.7); f.dir = a; } else { f.vx = -nx * 4; f.vz = -nz * 4; f.y = 0; go('dizzy', 4 - this.dunk * 0.4); G.fx.stars(f.x, 3, f.z, 12); voice(G, 'ice', 'cut'); G.audio.play('ready'); G.hud.say('它晕了，往洞里<b>斩</b>', 2.4); } } }
  }
  fence_(f, R) { for (const h of this.holes) { if (h.k < 0.5) continue; const dx = f.x - h.x, dz = f.z - h.z, q = hypot(dx, dz) || 0.01, r = h.r + R * 0.7; if (q < r) { f.x = h.x + dx / q * r; f.z = h.z + dz / q * r; } } }
  /** 大块头撞过去，小的全弹开 */
  scatter(f, r, v) { for (const g of this.G.foes.L) { if (g === f || g.k === 'iceking' || g.st === 'spawn' || g.st === 'sink' || g.st === 'puck') continue; const dx = g.x - f.x, dz = g.z - f.z, d = hypot(dx, dz) || 0.1; if (d < r + this.rad(g)) { this.launch(g, dx / d * v, dz / d * v, null); g.hp = max(1, g.hp - 4); g.fl = 1; } } }
  kingIn() { const { G } = this, F = G.foes; let x = 0, z = 0; for (let i = 0; i < 30; i++) { x = rand(-this.w + 3, this.w - 3); z = rand(-this.h + 3, this.h * 0.3); if (!this.hole(x, z, 2.4) && hypot(x - G.hero.x, z - G.hero.z) > 5) break; } F.add('iceking', x, z, { y: 16, more: { ks: 'go', kt: 2, m: 5 } }); this.kings++; G.fx.warn('circle', x, z, { r: 2.4, life: 1 }); }
  // ———— 冰块大王 ————
  bossIn(wait = 0) { const { G } = this, [r, s] = SIZE[this.dunk], z = -this.h * 0.3; this.boss = G.foes.add('iceking', this.tall ? 0 : 3.4, z, { y: 24 + wait * 6, more: { ks: 'go', kt: 2.4, m: [11, 8, 5.5][this.dunk], K: { ...KIND.iceking, r, s, sp: 1.6 + this.dunk * 0.5 } } }); G.fx.warn('circle', this.boss.x, z, { r: 3.4, life: 1.2 }); G.audio.music('boss'); }
  dunked(o) {
    const { G } = this, F = G.foes, b = this.boss; this.dunk++; this.sid++; G.audio.play('hero_yay'); G.hero.gain(5); this.cheerT = 2.4; if (this.dunk >= 3) { this.finale(o); return; } G.fx.text(o.x, 3.4, o.z, '扑通！', { color: '#8ff0ff', size: 34, life: 1.4 }); this.up = { t: 0, o };
  }
  rise(dt) {
    const u = this.up, { G } = this, b = this.boss; u.t += dt; if (u.t < 1.1) { if (Math.random() < dt * 22) this.splash(u.o.x + rand(-0.6, 0.6), u.o.z + rand(-0.6, 0.6), 0.5); return; } this.up = null; const [r, s] = SIZE[this.dunk]; b.K = { ...b.K, r, s, sp: 1.6 + this.dunk * 0.5 }; b.m = [11, 8, 5.5][this.dunk]; b.st = 'go'; b.ks = 'leap'; b.t = 0; b.x0 = u.o.x; b.z0 = u.o.z; b.tx = clamp(-u.o.x * 0.35, -4, 4); b.tz = clamp(-u.o.z * 0.35, -3, 3); if (this.hole(b.tx, b.tz, r + 0.6)) { b.tx = clamp(b.tx + 4, -this.w + 3, this.w - 3); } b.vx = b.vz = 0; b.sq = 1.4; G.fx.warn('circle', b.tx, b.tz, { r: r + 1.4, life: 0.6 }); this.splash(u.o.x, u.o.z, 2.6); G.audio.play('leap', { dur: 0.6 }); G.audio.play('boss_growl', { i: 2 }); G.hud.say(this.dunk === 1 ? '泡小了一圈，再来两回' : '更小了，也更快了。最后一回', 3); this.next = 0.6;
  }
  finale(o) {
    const { G } = this, H = G.hero, F = G.foes, me = this, b = this.boss; this.fin = true; this.eye = o; G.game.quiet = true; G.hud.goal(''); H.sw = H.st = null; H.inv = 99; G.slow(0.25, 0.8); G.view.zoomPunch(0.12); G.hud.flash(); G.audio.play('explode', { vol: 0.6 }); for (const f of F.L) if (f !== b && f.st !== 'sink') { F.drop(f); if (f.st !== 'spawn') this.launch(f, rand(-3, 3), rand(-3, 3), null); } b.t = 0;
    G.game.seq = (function* () {
      let t = 0, k = 0; while (t < 5.5) { const dt = yield; t += dt; if (k < 24 && t > k * 0.06) { const a = rand(TAU), [x, z] = me.edge(a, -1.6); const f = F.add(k % 6 === 5 ? 'ice' : 'jelly', x, z, { y: rand(2, 4) }); f.a = a; k++; } if (Math.random() < 0.5) me.splash(o.x + rand(-o.r, o.r) * 0.7, o.z + rand(-o.r, o.r) * 0.7, 0.4); if (Math.random() < 0.08) G.audio.play('ashore'); me.cheerT = 1; if (t > 2 && F.L.every((f) => f.st === 'sink' || f.k === 'iceking')) break; } for (const f of [...F.L]) F.gone(f); t = 0; while (t < 0.35) t += yield;
      G.view.shake(1); G.hud.flash(); G.view.zoomPunch(0.14); G.slow(0.4, 0.5); G.audio.play('explode'); G.audio.play('dock', { i: 0 }); me.splash(o.x, o.z, 4); t = 0; while (t < 0.5) { const dt = yield; t += dt; me.spout = ease.outCubic(min(1, t / 0.4)); for (let i = 0; i < 3; i++) G.fx.burst(o.x, rand(0, 6), o.z, { n: 1, colors: [0xffffff, 0x9fe4ff], r: 0.8, speed: [1, 5], up: [4, 12], size: [0.3, 0.8], life: [0.4, 0.8], shape: SH.puff, g: 16 }); } G.audio.play('freeze'); G.audio.play('winbig'); for (let i = 0; i < 6; i++) G.fx.frost(o.x + rand(-2, 2), o.z + rand(-2, 2)); me.froze = 0.01; me.crown = { y: 16, vy: 0 }; t = 0; while (t < 1.5) { const dt = yield; t += dt; me.froze = min(1, me.froze + dt * 4); const c = me.crown; c.vy -= 30 * dt; c.y = max(me.peak, c.y + c.vy * dt); if (c.y === me.peak && c.vy < -2) { c.vy *= -0.3; G.audio.play('coin'); } } me.over = true;
    })();
  }
  get peak() { return 6.7; }
  // ———— 每帧 ————
  update(dt) {
    const { G } = this, H = G.hero, F = G.foes, s = ACT[this.sec]; F.max = s.atk; if (this.fin) return;
    if (this.slip > 0 && (this.slip -= dt) <= 0) { const f = F.L[0]; if (f && f.st === 'go') { this.launch(f, 0, -3.4, null); voice(G, 'jelly', 'poke'); } }
    if (this.fz > 0 && (this.fz -= dt) <= 0) this.said(); if (!this.wet && G.stat.time > 22) this.freeze(this.holes[0]);
    if (this.sunk >= s.need && this.sec < 2) { this.sec++; this.next = 2.4; G.audio.play('pick'); G.audio.play('hero_yay'); this.cheerT = 2; if (this.sec === 1) { G.hud.say('冰块王来了，它砸哪，哪就裂', 3.2); this.kt = 1.2; G.view.mood('dusk', 9); } else { for (const f of F.L) if (f.k === 'iceking') this.launch(f, 0, 0, null), F.gone(f); this.kings = 0; G.view.mood('night', 6); G.hud.say('冰块大王来了，等它撞晕了再推', 3.6); this.bossIn(); } }
    if (this.wet && F.alive < s.cap && (this.next -= dt) <= 0) { this.next = s.gap; this.rack(); }
    if (s.king && this.kings < (this.sunk > s.need - 14 ? 2 : 1) && (this.kt -= dt) <= 0) { this.kt = 5; this.kingIn(); }
  }
  rack() { const { G } = this, F = G.foes, H = G.hero, [k, w] = pick(ACT[this.sec].rack), n = Object.values(w).reduce((a, b) => a + b, 0), a = rand(TAU), L = RACK[k](n), ks = Object.entries(w).flatMap(([k, n]) => Array(n).fill(k)); let x = 0, z = 0; for (let i = 0; i < 40; i++) { x = rand(-this.w + 3, this.w - 3); z = rand(-this.h + 3, this.h - 3.4); if (hypot(x - H.x, z - H.z) > 4.6 && !this.hole(x, z, 2.4)) break; } L.forEach(([u, v], i) => { let X = x + u * cos(a) + v * sin(a), Z = z - u * sin(a) + v * cos(a); const o = { x: X, z: Z }; this.fence(o, 0.7); F.add(ks[i], o.x, o.z, { y: 7 + i * 0.7, calm: ks[i] === 'jelly' ? 1 : 0, hard: 1 + this.sec * 0.15 }); }); }
  tick(dt) {
    const { G } = this, H = G.hero, F = G.foes; this.t += dt; if (!H.co) this.us = undefined; this.cheerT = max(0, this.cheerT - dt); if (this.over && !G.game.seq) { this.over = false; G.game.quiet = false; G.game.cheer(); }
    if (this.fin && this.eye) { const o = this.eye; for (const f of F.L) { if (f.st === 'sink' || f.k === 'iceking') continue; if (f.st !== 'puck') { if (f.st === 'spawn') continue; this.launch(f, 0, 0, null); } const dx = o.x - f.x, dz = o.z - f.z, d = hypot(dx, dz) || 1; f.age = (f.age ?? 0) + dt; const v = 5 + f.age * 9, sw = clamp(d / 5, 0, 1.1); f.vx = damp(f.vx, (dx / d + dz / d * sw) * v, 5, dt); f.vz = damp(f.vz, (dz / d - dx / d * sw) * v, 5, dt); } }
    if (this.fin && this.eye) { const o = this.eye, dx = H.x - o.x, dz = H.z - o.z, d = hypot(dx, dz) || 0.01, R = o.r + 2; if (d < R) { const a = d < 0.3 ? 0 : atan2(dx, dz); H.x = damp(H.x, o.x + sin(a) * R, 7, dt); H.z = damp(H.z, o.z + cos(a) * R, 7, dt); } }
    this.slide(dt); if (this.up) this.rise(dt); for (const h of this.holes) { h.k = min(1, h.k + dt * 3.5); h.sq = damp(h.sq, 1, 6, dt); }
    for (const c of [...this.cracks]) { c.t += dt; if (c.t > 1.4 && !F.L.some((f) => f.k === 'iceking' && f.st !== 'sink' && hypot(f.x - c.x, f.z - c.z) < 1.6 + this.rad(f)) && hypot(H.x - c.x, H.z - c.z) > 2) { c.go = (c.go ?? 0.5) - dt; if (c.go <= 0) this.split(c); } }
    // 刺着冲过冰窟窿：滑到对岸再停
    if (H.st && H.st.left <= 0 && !H.co) { const o = this.hole(H.x, H.z, 0.35); if (o) { H.x += sin(H.st.ang) * 18 * dt; H.z += cos(H.st.ang) * 18 * dt; H.st.tail = max(H.st.tail, 0.05); if (this.sd(H.x, H.z) > -0.45) H.st.tail = 0; } }
    if (!H.co && hypot(H.vx, H.vz) > 3 && Math.random() < dt * 14) G.fx.burst(H.x, 0.08, H.z, { n: 1, colors: [0xffffff, 0xdff4ff], r: 0.3, speed: [0.3, 1.2], up: [0.5, 1.6], size: [0.18, 0.36], life: [0.25, 0.4], shape: SH.puff, g: 1.5, grow: true });
  }
  // ———— 镜头、界面 ————
  cam(asp, tan) { const H = this.G.hero, t = asp < 1, need = (this.w * 2 + 2.4) / (2 * tan * asp), D = t ? min(66, max(46, need)) : clamp(max(need, 35), 35, 47), e = this.fin ? this.eye : null; return { x: e ? e.x * 0.5 : H.x * (t ? 0.45 : 0.3), z: (e ? e.z * 0.8 : H.z * (t ? 0.4 : 0.22)) + (t ? 0 : innerHeight < 480 ? -1.3 : -0.2), D: D * (this.spout ? 1.04 : e ? 0.86 : 1), k: 3.4, pitch: 1.0 }; }
  box() { return { x0: -this.w - 3, x1: this.w + 3, z0: -this.h - 3, z1: this.h + 3, tall: [[0, 7, 0]] }; }
  meter() { const s = ACT[this.sec]; if (s.boss) return { k: (3 - this.dunk) / 3, n: s.n, img: 'ice', red: true, coin: `${this.dunk}/3`, ci: 'ice' }; const from = this.sec ? ACT[this.sec - 1].need : 0; return { k: clamp((this.sunk - from) / (s.need - from), 0, 1), n: s.n, img: 'ice', coin: `${min(this.sunk, s.need) - from}/${s.need - from}`, ci: 'jelly' }; }
  goal(t) { if (this.fin) return ''; if (!this.wet) return t ? '往冰窟窿那边推着摇杆，<b>斩</b>' : '对着冰窟窿<b>斩</b>，把它们打进去'; const b = this.boss; if (b && b.ks === 'dizzy' && b.st !== 'sink') return ''; return ''; }
  target() { return null; }
  face(H, R) { const b = this.boss; return b && b.st !== 'sink' && hypot(b.x - H.x, b.z - H.z) - this.rad(b) < R ? atan2(b.x - H.x, b.z - H.z) : null; }
  info() { return [this.sec, this.sec === 2 ? this.dunk : Math.floor(this.sunk / 8) * 8, this.holes.length]; }
  m(x, y, z, s, a = 0, sq = 1, rx = 0, rz = 0) { return M.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, a, rz)), S.set(s * (1.5 - sq * 0.5), s * sq, s * (1.5 - sq * 0.5))); }
  draw() {
    const { G } = this, A = G.arch, t = this.t, put = (k, m, f = 0) => A.get(k).dyn.push(m, null, f); for (const d of this.deco) { const j = d.fan && this.cheerT > 0 ? abs(sin(t * 9 + d.ph)) * 0.8 * min(1, this.cheerT * 2) : d.fan ? abs(sin(t * 2 + d.ph)) * 0.06 : 0; put(d.k, this.m(d.x, d.y + j, d.z, d.s, d.a + (d.fan ? sin(t * 1.5 + d.ph) * 0.15 : 0), 1 + (d.fan ? sin(t * 4 + d.ph) * 0.02 : 0), 0, d.k === 'fir' ? sin(t * 1.2 + d.ph) * 0.02 : 0)); }
    for (const h of this.holes) { const r = h.r * ease.outBack(min(1, h.k)); M.compose(P.set(h.x, 0, h.z), Q.setFromEuler(E.set(0, h.a, 0)), S.set(r * (1 + (1 - h.sq) * 0.2), 1, r * (1 + (1 - h.sq) * 0.2))); put('hole', M); }
    for (const f of G.foes.L) if (f.k === 'iceking' && f.st !== 'sink') { if (f === this.boss) put('crown', this.m(f.x, f.y + f.K.s * 0.93 * f.sq, f.z, f.K.s * 0.42, f.a, 1, sin(t * 3) * 0.05)); if (f.ks === 'dizzy') G.foes.stars(f.x, f.y + f.K.s * 1.25, f.z, f.K.s * 0.55, 0); }
    if (this.spout) { const o = this.eye, k = this.spout, z = this.froze ?? 0; for (let i = 0; i < 5; i++) { const a = i * 1.257 + 0.3, r = i ? 1.15 : 0, s = i ? 0.62 + 0.13 * (i % 3) : 1; M.compose(P.set(o.x + sin(a) * r, 0, o.z + cos(a) * r), Q.setFromEuler(E.set(i ? cos(a) * 0.22 : 0, 0, i ? -sin(a) * 0.22 : 0)), S.set(1.15 * s * (1 + (1 - k) * 0.6), 6.4 * s * k, 1.15 * s * (1 + (1 - k) * 0.6))); put('spire', M, z < 1 ? 0.6 * (1 - z) : 0); } if (this.crown) put('crown', this.m(o.x, this.crown.y, o.z, 1.5, t * 0.6)); }
  }
  /** 自动试玩：绕到怪的背后，对准洞抡 */
  bot(act, skill) {
    const H = this.G.hero, F = this.G.foes; if (act.dg || H.co) { act.slash = false; return; } let b = null, bv = 1e9; for (const f of F.L) { if (f.st === 'spawn' || f.st === 'sink' || f.st === 'puck') continue; if (f === this.boss && f.ks !== 'dizzy') continue; const d = hypot(f.x - H.x, f.z - H.z), v = d - (f === this.boss ? 30 : f.k === 'iceking' && f.ks === 'dizzy' ? 6 : 0); if (v < bv) { bv = v; b = f; } } if (!b) { act.slash = false; return; }
    let h = null, hv = 1e9; for (const o of this.holes) { const d = hypot(o.x - b.x, o.z - b.z); if (d < hv) { hv = d; h = o; } } const w = atan2(h.x - b.x, h.z - b.z) + (skill === 2 ? 0 : sin(this.t * 1.7) * [0.7, 0.3][skill]), R = this.rad(b), me = atan2(b.x - H.x, b.z - H.z), d = hypot(b.x - H.x, b.z - H.z), ok = abs(wrapAng(me - w)) < [2, 1.3, 1][skill]; if (d < H.len + R - 0.2 && ok) { act.x = sin(w); act.z = cos(w); act.slash = true; act.stab = false; } else { act.slash = false; const px = b.x - sin(w) * (R + 1.7), pz = b.z - cos(w) * (R + 1.7), dx = px - H.x, dz = pz - H.z, q = hypot(dx, dz); if (q > 0.4) { act.x = dx / q; act.z = dz / q; } else { act.x = sin(w); act.z = cos(w); act.slash = true; } }
  }
  ready() { return this.G.hero.pax.length >= 4 && this.G.foes.L.filter((f) => hypot(f.x - this.G.hero.x, f.z - this.G.hero.z) < 5).length > 3; }
}
/** 打进洞的也攒血瓶 */
const F_due = (G, f, o, me) => { const F = G.foes; F.due = (F.due ?? 0) + (f.K.small ? 1 : 3); if (F.due >= me.stingy && G.hero.hp < G.hero.max && F.drops.length < 2) { F.due = 0; const a = atan2(-o.x, -o.z); F.drops.push({ x: o.x + sin(a) * (o.r + 1), z: o.z + cos(a) * (o.r + 1), y: 1, vy: 7, t: 0 }); } };
