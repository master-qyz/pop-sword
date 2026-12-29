// 割麦子。一人高的麦田，剑扫到哪儿倒到哪儿，剑越长一刀割得越多。怪藏在麦子里，只看得见麦浪在动；割开了才露脸。
// 天黑前割光。稻草人立着的地方麦子又长回来，得先放倒它；埋着的箱子割出来有好东西。
import * as THREE from 'three';
import { C } from '../../island.js';
import { clamp, damp, rand, ease, smooth, pick } from '../../engine/util.js';
import { SH } from '../../engine/fx.js';
import { toonMat } from '../../engine/toon.js';
import { cast, has } from '../../cast.js';
import { merge, cone, cyl } from '../../engine/geo.js';
const { sin, cos, hypot, atan2, PI, min, max, abs, floor } = Math, M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), E = new THREE.Euler(0, 0, 0, 'YXZ'), CL = new THREE.Color();
const MAP = { biome: 'autumn', mood: 'day', id: 0, rows: [
  '      ...............      ',
  '    ...................    ',
  '   .....................   ',
  '  .......................  ',
  ' ......................... ',
  ' ......................... ',
  ' ......................... ',
  ' ......................... ',
  ' ......................... ',
  ' ......................... ',
  ' ......................... ',
  ' ......................... ',
  ' ......................... ',
  ' ......................... ',
  '  .......................  ',
  '   .....................   ',
  '    ...................    ',
  '      ...............      ',
] }, GAP = 1.12, TIME = 90;
const clump = () => (has('props_farm.wheat') ? cast('props_farm.wheat', { ao: 0.2, map: { leaf: { k: 'leaf', ink: 0 } } }) : merge(Array.from({ length: 6 }, (_, i) => { const a = i * 1.05, r = i ? 0.26 : 0; return [{ g: cyl(0.03, 0.04, 0.9, 3), c: 0x9cc85a, ct: 0xf0cc58, m: 'leaf', p: [sin(a) * r, 0.45, cos(a) * r] }, { g: cone(0.12, 0.5, 5), c: 0xf2b83a, ct: 0xffe08a, m: 'leaf', p: [sin(a) * r, 1.05, cos(a) * r] }]; }).flat()));
let GEO = null;
export class Wheat {
  constructor(G) { this.G = G; this.stingy = 11; this.grown = 1; this.song = 'forest'; this.dead = '麦子还没割完就倒下了。再来一趟。'; this.t = 0; this.time = TIME; this.crows = []; this.chest = []; this.w = 0; this.cutN = 0; this.next = 1.2; this.wave = 0; }
  load() {
    const { G } = this, I = (this.I = G.world.stage(MAP)); GEO ??= clump(); this.R = { x0: I.X(1), x1: I.X(25), z0: I.Z(1), z1: I.Z(16) }; /* 从镜头这边往远处排：近的先画，后头被挡住的就不用再算一遍 */ const L = (this.L = []), cell = (this.cell = new Map()); for (let z = I.Z(17) + 0.5; z >= I.Z(0) - 0.4; z -= GAP) for (let x = I.X(0); x <= I.X(26); x += GAP) { const j = Math.round((z - I.Z(0)) / GAP), X = x + (j & 1 ? GAP / 2 : 0) + rand(-0.14, 0.14), Z = z + rand(-0.14, 0.14); if (!G.world.walk(X, Z) || !G.world.walk(X + 0.45, Z) || !G.world.walk(X - 0.45, Z) || !G.world.walk(X, Z + 0.45) || !G.world.walk(X, Z - 0.45)) continue; if (hypot(X, Z - I.Z(14)) < 3.4) continue; const q = { x: X, z: Z, i: L.length, a: rand(6), s: rand(1.05, 1.32), k: 1, cut: false, up: 0, bend: 0, bx: 0, bz: 0 }; L.push(q); const key = this.key(X, Z); if (!cell.has(key)) cell.set(key, []); cell.get(key).push(q); }
    // 切成一块一块的：画面外的整块不画，割到哪块才重传哪块
    this.mat = toonMat(); const nx = 4, nz = 3, bins = Array.from({ length: nx * nz }, () => []); for (const q of L) bins[clamp(floor((q.x - I.X(0)) / (I.X(26) - I.X(0)) * nx), 0, nx - 1) + nx * clamp(floor((q.z - I.Z(0)) / (I.Z(17) - I.Z(0)) * nz), 0, nz - 1)].push(q);
    this.mesh = []; for (const B of bins) { if (!B.length) continue; const m = new THREE.InstancedMesh(GEO, this.mat, B.length); m.renderOrder = -1; m.castShadow = G.view.gfx.tier === 'high'; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(B.length * 3).fill(1), 3); this.mesh.push(m); B.forEach((q, i) => { q.i = i; q.m = m; const t = 0.9 + 0.16 * sin(q.x * 0.5 + q.z * 0.3) + rand(-0.05, 0.05); CL.setRGB(t, t, t * 0.95).toArray(m.instanceColor.array, i * 3); this.set(q); }); m.computeBoundingSphere(); m.boundingSphere.radius += 1; G.view.scene.add(m); } this.all = L.length;
    for (const [x, z] of [[-8, I.Z(9.5)], [9, I.Z(9)], [-14, I.Z(4)], [14.5, I.Z(4.5)], [0, I.Z(3)]]) this.crows.push({ x, z, hp: 4, t: rand(2), sq: 1, a: 0, on: true }); for (const [x, z, k] of [[-16, I.Z(11), 'heart'], [16.5, I.Z(12), 'grow'], [3.5, I.Z(6.5), 'grow'], [-6.5, I.Z(1.4), 'heart']]) this.chest.push({ x, z, k, open: 0, sq: 1 });
    for (const o of [...this.crows, ...this.chest]) for (const q of this.near(o.x, o.z, 0.8)) { q.cut = true; q.k = 0; q.gone = true; this.set(q); this.all--; } this.left_ = this.all;
  }
  key(x, z) { return `${floor(x / 2)},${floor(z / 2)}`; }
  *near(x, z, r) { for (let i = floor((x - r) / 2); i <= floor((x + r) / 2); i++) for (let j = floor((z - r) / 2); j <= floor((z + r) / 2); j++) for (const q of this.cell.get(`${i},${j}`) ?? []) if (hypot(q.x - x, q.z - z) <= r) yield q; }
  start() { const { G } = this; Object.assign(G.stat, { wheat: 0, mow: 0, left: 0 }); G.view.mood('day', 0.01); G.hud.say('天黑前割光。按住<b>斩</b>，割开才看得见怪', 4.5); this.crowd(true); }
  leave() { for (const m of this.mesh) { this.G.view.scene.remove(m); m.dispose(); } this.mat.dispose(); }
  put() { const H = this.G.hero; H.x = 0; H.z = this.I.Z(14); H.a = H.B.a = PI; }
  set(q) { const k = q.k, b = q.bend; M.compose(P.set(q.x, 0, q.z), Q.setFromEuler(E.set(q.bz * b, q.a, -q.bx * b, 'XZY')), S.set(q.s * (0.6 + 0.4 * k), max(0.001, q.s * k * 1.38), q.s * (0.6 + 0.4 * k))); M.toArray(q.m.instanceMatrix.array, q.i * 16); q.m.userData.dirty = true; }
  // ———— 割 ————
  mow(q, ang, hush) {
    if (q.cut || q.gone) return false; q.cut = true; q.k = 0.13; q.bend = 0; q.up = 0; this.set(q); this.left_--; this.G.stat.wheat++; this.cutN++; if (this.cutN === 14) this.bind(); const { G } = this; if (!hush || Math.random() < 0.4) { const s = sin(ang), c = cos(ang), v = rand(3, 7); G.fx.parts.add({ x: q.x, y: 0.9, z: q.z, vx: s * v + rand(-1, 1), vz: c * v + rand(-1, 1), vy: rand(4, 8), g: 15, drag: 1, size: rand(0.3, 0.46) * G.fx.sizeK(), life: rand(0.5, 0.85), t: 0, r: 1, gg: 0.72, b: 0.16, a: 1, shape: SH.leaf, rot: rand(6), spin: rand(-12, 12), stretch: 0.08 }); } return true;
  }
  /** 割下来的麦秆往剑上缠，弯成镰刀。割得越多弯得越大，扫得越宽，最后一刀抡满一圈 */
  bind() {
    const { G } = this, H = G.hero, me = this; this.big = 1; G.slow(0.35, 0.45); for (let i = 0; i < 26; i++) { const a = rand(6.28), r = rand(2.5, 5), T = rand(0.25, 0.4), q = rand(0.3, 1), tx = H.x + sin(H.B.a) * H.len * q, tz = H.z + cos(H.B.a) * H.len * q, x = H.x + sin(a) * r, z = H.z + cos(a) * r; G.fx.parts.add({ x, y: 0.4, z, vx: (tx - x) / T, vz: (tz - z) / T, vy: 5, g: 22, drag: 0, size: rand(0.34, 0.5), life: T, t: 0, r: 1, gg: 0.78, b: 0.22, a: 1, shape: SH.leaf, rot: rand(6), spin: 10, stretch: 0.08 }); }
    this.fz = 0.3; this.tied = () => { H.wear('sickle'); me.grade(); G.audio.play('grow'); G.audio.play('cutsoft'); G.view.zoomPunch(0.05); G.fx.stars(H.x + sin(H.B.a) * H.len, 1.2, H.z + cos(H.B.a) * H.len, 10, 0xffd84a); G.fx.text(H.x, 3.2, H.z, '麦秆缠上剑，成大镰刀了', { color: '#ffe01a', size: 26, life: 1.5 }); };
  }
  grade() { const H = this.G.hero, i = this.big - 1; if (H.form !== 'sickle') return; const s = [1, 1.25, 1.5][i]; H.blade.cs = s; H.blade.ck = 0.6; Object.assign(H.fe, { arc: [1.6, 2.05, 2.8][i], dur: [1.25, 1.42, 1.6][i], reach: [0.5, 1, 1.5][i] }); }
  slash(hx, hz, a0, a1, len) {
    const s = this.G.hero.sw ?? (this.uw ??= {}); let n = 0; for (const q of this.near(hx, hz, len + 0.25)) { if (q.cut) continue; const d = hypot(q.x - hx, q.z - hz); if (d > 0.9) { let t = atan2(q.x - hx, q.z - hz); while (t < a0 - 0.12) t += PI * 2; if (t > a1 + 0.12) continue; } if (this.mow(q, atan2(q.x - hx, q.z - hz) + (this.G.hero.sw?.sg ?? 1) * -1.2, true)) n++; }
    if (n) { s.mow = (s.mow ?? 0) + n; const { G } = this; G.stat.mow = max(G.stat.mow, s.mow); if ((this.rs = (this.rs ?? 0) + n) > 6) { this.rs = 0; G.audio.play('cutsoft', { v: 0.55 }); G.audio.play('grass', { v: 0.7 }); } if (s.mow >= 50 && !s.said && G.hero.sw) { s.said = true; G.fx.text(hx, 3, hz, `一剑割了 ${s.mow} 棵`, { color: '#ffe01a', size: 22 + min(16, s.mow / 5), life: 0.9 }); } }
    for (const c of this.crows) if (c.on && !(s.crow ??= new Set()).has(c)) { const d = hypot(c.x - hx, c.z - hz); if (d - 0.5 > len) continue; let t = atan2(c.x - hx, c.z - hz); while (t < a0 - 0.2) t += PI * 2; if (t > a1 + 0.2) continue; s.crow.add(c); this.whack(c, t); } for (const c of this.chest) if (!c.open && hypot(c.x - hx, c.z - hz) < len + 0.5) { let t = atan2(c.x - hx, c.z - hz); while (t < a0 - 0.2) t += PI * 2; if (t <= a1 + 0.2) this.loot(c); }
  }
  whack(c, a) { const { G } = this; c.hp--; c.sq = 0.7; c.a += 1.2; G.fx.hit(c.x, 1.2, c.z, a, 0xffe08a, 1); G.audio.play('cutwood'); G.hold(0.05); if (c.hp > 0) return; c.on = false; G.debris.cut(G.arch.get('crow'), this.m(c.x, 0, c.z, 1.15, 0).clone(), { x: c.x, y: 1.1, z: c.z }, { x: sin(a) * 0.3, y: 1, z: cos(a) * 0.3 }, { dir: a, power: 1.6, life: 1.3 }); G.fx.pop(c.x, 1.2, c.z, 0xffd84a, 2); G.fx.text(c.x, 3, c.z, '这一片不长了', { color: '#ffffff', size: 22, life: 1.1 }); G.audio.play('ready'); }
  loot(c) { const { G } = this, H = G.hero; c.open = 0.01; c.sq = 0.6; G.audio.play('pick'); G.audio.play('coin', { n: 5 }); G.fx.stars(c.x, 1.2, c.z, 12); if (c.k === 'heart') for (let i = 0; i < 2; i++) G.foes.drops.push({ x: c.x + rand(-0.6, 0.6), z: c.z + 0.6, y: 1, vy: 7, t: 0 }); else { H.gain(12); } this.time = min(TIME, this.time + 6); G.fx.text(c.x, 2.8, c.z, '多了六秒', { color: '#8ff0ff', size: 22, life: 1.1 }); }
  // ———— 怪 ————
  crowd(first) { const { G } = this, F = G.foes, k = 1 - this.left_ / this.all, w = first ? { jelly: 7 } : k < 0.3 ? { jelly: 6, boar: 1 } : k < 0.6 ? pick([{ jelly: 7, boar: 1 }, { jelly: 7, frog: 1 }]) : pick([{ jelly: 7, boar: 1, frog: 1 }, { jelly: 7, fire: 1, boar: 1 }]); for (const n in w) for (let i = 0; i < w[n]; i++) { let p = null; for (let t = 0; t < 14; t++) { p = G.world.spot(this.R, n === 'jelly' ? 4 : 7); let c = 0; for (const q of this.near(p.x, p.z, 1)) if (!q.cut) c++; if (c >= 2) break; } const hide = first || !this.open(p.x, p.z); F.add(n, p.x, p.z, { y: hide ? 0 : rand(8, 11), st: hide ? 'go' : 'spawn', hard: 1 + k * 0.4, calm: first && n === 'jelly' }); } }
  open(x, z) { for (const q of this.near(x, z, 0.75)) if (!q.cut) return false; return true; }
  update(dt) {
    const { G } = this, F = G.foes, k = 1 - this.left_ / this.all; F.max = 1 + floor(k * 5.5); this.time -= dt; if (this.time < 34 && G.view.moodName === 'day') G.view.mood('gold', 14); if (this.time < 15 && G.view.moodName === 'gold') G.view.mood('dusk', 12);
    if (this.fz > 0 && (this.fz -= dt) <= 0) this.tied(); if (this.big && this.big < 3 && k > [0, 0.3, 0.62][this.big]) { this.big++; this.grade(); const H = G.hero; H.blade.flash = 1; G.audio.play('grow'); G.audio.play('hero_yay'); G.fx.text(H.x, 3.2, H.z, this.big === 3 ? '镰刀又大了，一刀一整圈' : '镰刀又大了一圈', { color: '#ffe01a', size: 24, life: 1.2 }); }
    if (this.time < 10 && floor(this.time) !== this.tk) { this.tk = floor(this.time); G.audio.play('blip', { n: 12 }); } if (this.time <= 0) { this.time = 0; const H = G.hero; H.dead = true; this.dead = `天黑了，还剩 ${Math.ceil(this.left_ / this.all * 100)}% 没割。再来一趟。`; G.game.fall(); return; }
    if (F.alive <= 6 && (this.next -= dt) <= 0) { this.next = 1.1; this.crowd(false); }
    if (this.left_ <= this.all * 0.04) { G.stat.left = this.time; for (const q of this.L) if (!q.cut) this.mow(q, rand(6)); G.fx.text(G.hero.x, 3.4, G.hero.z, '割光了', { color: '#ffe01a', size: 40, life: 1.6 }); G.game.cheer(); }
  }
  tick(dt) {
    const { G } = this, H = G.hero, F = G.foes; this.t += dt; const t = this.t;
    // 人和怪从麦子里过：麦子往两边倒。人走过不割，怪也不割；冲起来的野猪、骑着的猪、砸下来的蛙会压平
    const act = this.bent ??= new Set(), hit = (x, z, r, pow) => { for (const q of this.near(x, z, r)) { if (q.cut) continue; const dx = q.x - x, dz = q.z - z, d = hypot(dx, dz) || 1, w = (1 - d / r) * pow; if (w > q.want || !act.has(q)) { q.want = w; q.wx = dx / d; q.wz = dz / d; } q.tt = t; act.add(q); } }; hit(H.x, H.z, 1.35, 1.1);
    for (const f of F.L) { if (f.st === 'spawn' || f.y > 1.6) continue; hit(f.x, f.z, f.K.r + 0.75, 0.8); if (f.k === 'boar' && f.st === 'act') for (const q of this.near(f.x, f.z, 1.2)) this.mow(q, f.dir, true); }
    if (H.co) for (const e of H.extra) if (e.k === 'boar') for (const q of this.near(e.x, e.z, e.s * 1.2 + 0.8)) this.mow(q, H.a + rand(-0.8, 0.8), true); if (H.co && H.extra.some((e) => e.k === 'frog')) this.fg = H.y; else if (this.fg !== undefined) this.fg = undefined; if (this.fg !== undefined && this.fgp > 1.9 && this.fg < 1.9) { let n = 0; for (const q of this.near(H.x, H.z, 5.8)) if (this.mow(q, atan2(q.x - H.x, q.z - H.z))) n++; G.stat.mow = max(G.stat.mow, n); } this.fgp = this.fg ?? 0; if (!H.co) this.uw = null; if (H.st) { const s = sin(H.st.ang), c = cos(H.st.ang); for (const q of this.near(H.x + s * H.len / 2, H.z + c * H.len / 2, H.len / 2 + 0.5)) if (abs((q.x - H.x) * c - (q.z - H.z) * s) < 0.7) this.mow(q, H.st.ang + (Math.random() < 0.5 ? 1 : -1)); }
    for (const q of act) { const on = q.tt === t ? q.want : 0; q.bend = damp(q.bend, on, on ? 16 : 5, dt); if (on) { q.bx = q.wx; q.bz = q.wz; } if (q.cut || (!on && q.bend < 0.01)) { q.bend = 0; act.delete(q); } if (!q.cut) this.set(q); q.want = 0; }
    // 稻草人边上的麦子又长回来
    for (const c of this.crows) { c.sq = damp(c.sq, 1, 8, dt); if (!c.on || G.game.state !== 'play' || G.game.quiet) continue; c.a = damp(c.a, 0, 3, dt); if ((c.t -= dt) <= 0) { c.t = this.left_ < this.all * 0.2 ? 0.34 : 0.15; const L = []; for (const q of this.near(c.x, c.z, 6.4)) if (q.cut && !q.gone && !q.up && hypot(q.x - H.x, q.z - H.z) > 1.6) L.push(q); if (L.length) { const q = pick(L); q.up = 0.001; (this.ups ??= new Set()).add(q); } } }
    for (const q of this.ups ?? []) { q.up += dt / 0.9; q.k = 0.13 + 0.87 * ease.outBack(min(1, q.up)); if (q.up >= 1) { q.k = 1; q.cut = false; q.up = 0; this.left_++; this.ups.delete(q); } this.set(q); } for (const c of this.chest) { c.sq = damp(c.sq, 1, 8, dt); if (c.open) c.open = min(1, c.open + dt * 2); }
    for (const m of this.mesh) if (m.userData.dirty) { m.userData.dirty = false; m.instanceMatrix.needsUpdate = true; }
    // 麦子里藏着的：只看得见麦浪动，冒几片叶子
    for (const f of F.L) if (f.st === 'go' && Math.random() < dt * 2.2 && !this.open(f.x, f.z)) G.fx.leaves(f.x, 1.3, f.z, 2, [0xffd75e, 0xf0b83a, 0xc9d86a]);
  }
  meter() { return { k: 1 - this.left_ / this.all, n: `割了 ${floor((1 - this.left_ / this.all) * 100)}%`, img: 'wheat', coin: `${Math.ceil(this.time)} 秒`, ci: 'sun' }; }
  target() { const H = this.G.hero, c = this.crows.filter((q) => q.on && this.open(q.x, q.z + 0.9)).sort((a, b) => hypot(a.x - H.x, a.z - H.z) - hypot(b.x - H.x, b.z - H.z))[0]; return c && hypot(c.x - H.x, c.z - H.z) < 11 ? { x: c.x, y: 3, z: c.z, k: c.hp / 4, gate: true, html: '稻草人：麦子又长回来了' } : null; }
  goal() { return ''; }
  /** 没怪可砍，就朝麦子多的那边割 */
  face(H, R) { let sx = 0, sz = 0, n = 0; for (const q of this.near(H.x, H.z, R)) if (!q.cut) { sx += q.x - H.x; sz += q.z - H.z; n++; } if (!n) return null; const i = this.G.inp; return hypot(i.x, i.z) > 0.25 ? atan2(i.x, i.z) : hypot(sx, sz) > 0.5 ? atan2(sx, sz) : H.a; }
  m(x, y, z, s, a = 0, sq = 1) { return M.compose(P.set(x, y, z), Q.setFromEuler(E.set(0, a, 0, 'YXZ')), S.set(s * (1.5 - sq * 0.5), s * sq, s * (1.5 - sq * 0.5))); }
  cam(asp, tan) { const H = this.G.hero, R = this.R, hw = 0, D = asp < 1 ? max(38, 14 / (2 * tan * asp)) : 34 + H.len * 0.7; return { x: clamp(H.x, R.x0 + 8, R.x1 - 8) * 0.94 + H.x * 0.06 + hw, z: clamp(H.z - 1.4, R.z0 + 5, R.z1 - 6), D: H.co ? D * 1.1 : D, k: 5 }; }
  draw() { const A = this.G.arch; for (const c of this.crows) if (c.on) A.get('crow').dyn.push(this.m(c.x, 0, c.z, 1.15, c.a + sin(this.t * 1.6 + c.x) * 0.12, c.sq), null, c.sq < 0.9 ? 0.4 : 0); for (const c of this.chest) A.get('chest').dyn.push(this.m(c.x, 0, c.z, c.open ? 1.05 : 0.95 + 0.03 * sin(this.t * 4), 0, c.sq), null, c.open ? 0 : 0.06 + 0.06 * sin(this.t * 5)); }
  info() { return [floor((1 - this.left_ / this.all) * 10) * 10, Math.ceil(this.time / 25) * 25]; }
  botGoal() { const H = this.G.hero; if (this.G.foes.L.some((f) => hypot(f.x - H.x, f.z - H.z) < H.len + 2)) return null; let b = null, bd = 1e9; const c = this.crows.find((q) => q.on && hypot(q.x - H.x, q.z - H.z) < 7); if (c) return [c.x, c.z + 0.5]; for (const q of this.L) if (!q.cut) { const d = hypot(q.x - H.x, q.z - H.z); if (d < bd) { bd = d; b = q; } } return b ? [b.x, b.z] : null; }
  botCut() { return true; }
}
export { smooth };
