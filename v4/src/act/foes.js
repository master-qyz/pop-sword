// 怪。小的一刺就串上剑；大的要先砍晕。挨着谁打、怎么打，都先亮红再出手，红色只代表危险。
import * as THREE from 'three';
import { clamp, rand, damp, wrapAng, pick } from '../engine/util.js';
import { SH } from '../engine/fx.js';
import * as MK from '../engine/marks.js';
import { TINT, MID } from '../models.js';
const { sin, cos, hypot, atan2, PI } = Math, D2 = new THREE.Matrix4(), PV = new THREE.Vector3(), QT = new THREE.Quaternion(), SV = new THREE.Vector3(), EU = new THREE.Euler(0, 0, 0, 'YXZ'), UP = new THREE.Vector3(0, 1, 0), CL = new THREE.Color(), TAU_ = PI * 2;
/** hp 多少血（一刀 2，一刺 5），r 多胖，sp 跑多快，s 画多大，low 血剩这么多一刺就穿 */
export const KIND = { jelly: { hp: 8, r: 0.55, sp: 3.5, s: 0.92, low: 5, small: true }, boar: { hp: 20, r: 0.85, sp: 2.6, s: 1.3, low: 5 }, frog: { hp: 16, r: 0.75, sp: 0, s: 1.3, low: 5 }, fire: { hp: 14, r: 0.65, sp: 2, s: 1.25, low: 5 }, ice: { hp: 13, r: 0.68, sp: 2.4, s: 1.3, low: 5 }, iceking: { hp: 99, r: 1.35, sp: 1.7, s: 2.5, low: 0 }, fist: { hp: 99, r: 1.6, sp: 0, s: 1, low: 0 } };
export const ICON = { jelly: 'jelly_d', boar: 'boar_d', frog: 'frog_d', fire: 'fire_d', ice: 'ice_d', fist: null };
export const voice = (G, k, d, o = {}) => { if (k !== 'fist') G.audio.play('voice', { k: k === 'iceking' ? 'ice' : k, do: d, ...o }); };

export class Foes {
  constructor(G) { this.G = G; this.L = []; this.drops = []; this.max = 2; this.soft = 0; this.kills = 0; const mk = (geo, n, ord, mat) => { const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; m.renderOrder = ord; m.count = 0; m.setColorAt(0, CL); G.view.scene.add(m); return m; }; this.rings = mk(MK.haloGeo(), 40, 5, MK.haloMat()); this.bars = mk(MK.barGeo(), 60, 9, MK.barMat()); this.t = 0; }
  clear() { for (const f of this.L) this.drop(f); this.L = []; this.drops = []; }
  /** 出来：从天上掉下来，或者从边上蹦进来 */
  add(k, x, z, o = {}) { const K = KIND[k], f = { k, K, x, z, y: o.y ?? rand(9, 13), vx: 0, vz: 0, vy: 0, a: rand(6), hp: K.hp * (o.hard ?? 1), top: K.hp * (o.hard ?? 1), quick: o.hard ?? 1, st: o.st ?? 'spawn', t: 0, wait: rand(0.4, 1.3) / (o.hard ?? 1), ph: rand(6), sq: 1, fl: 0, burn: 0, dz: 0, calm: o.calm, hop: rand(1), ...o.more }; this.L.push(f); return f; }
  get alive() { return this.L.length; }
  drop(f) { if (f.warn) { f.warn.cancelled = true; f.warn = null; } }
  gone(f) { this.drop(f); const i = this.L.indexOf(f); if (i >= 0) this.L.splice(i, 1); }
  /** 血剩多少就刺得穿。剑烤红了，更厚的也穿得过去（soft），血条上金的那段跟着变长 */
  low(f) { return f.K.low ? f.K.low + this.soft : 0; }
  /** 现在刺它能不能串上 */
  ripe(f) { return f.st !== 'spawn' && f.y < 2.4 && f.hp <= this.low(f); }
  /** 挨一下。ang 往哪边飞，pow 飞多远 */
  hurt(f, dmg, ang, pow, o = {}) {
    const { G } = this, sm = G.game.mode?.smack?.(f, dmg, ang, pow, o); if (sm !== undefined) return sm; if (f.st === 'spawn' && f.y > 3) return false; if (o.cold) { f.chill = o.how === 'ult' ? 4 : 2.2; if (o.how === 'ult') f.dz = Math.max(f.dz, 3.6); G.fx.frost(f.x, f.z); } f.fl = 1; f.sq = 0.7; f.calm = false; const was = f.hp, low = this.low(f); if (was <= low && o.how === 'slash') dmg *= 0.5; if (o.how === 'slash' && !f.K.small && !G.hero.front && G.hero.seats(f.k)) dmg = Math.min(dmg, f.hp - 1); /* 剑尖还空着，别把要坐上来的那只砍死了 */ f.hp -= dmg; if (o.how === 'burn') f.hp = Math.max(1, f.hp); if (o.fire) f.burn = 2.4;
    if (o.kill && f.K.small) f.hp = 0; if (o.kill && !f.K.small) f.hp = Math.max(f.st === 'dizzy' && !o.keep ? 0 : 1, Math.min(f.hp, 1));
    if (f.hp <= 0) { this.die(f, ang, o); return true; }
    if (f.hp <= low) { const fresh = was > low; { this.drop(f); f.dz = Math.max(f.dz, fresh || o.kill ? (f.K.small ? 2.2 : 3.6) : 0.9); this.fling(f, ang, pow, true); if (fresh) { voice(G, f.k, 'cut'); if (!f.K.small) { G.audio.play('ready', { v: 0.6 }); G.fx.ring(f.x, f.z, 2.4, { color: 0xffe27a, life: 0.4, width: 0.3 }); } if (fresh) G.game.tell('dizzy'); } return true; } }
    if (f.K.small) this.fling(f, ang, pow, false); else { f.vx += sin(ang) * 3; f.vz += cos(ang) * 3; } return true;
  }
  fling(f, ang, pow, dizzy) { const T = 0.42; f.st = 'air'; f.t = 0; f.vx = sin(ang) * pow / T; f.vz = cos(ang) * pow / T; f.vy = 5.6 * (f.K.small ? 1 : 0.7); f.dizzy = dizzy; f.y = Math.max(f.y, 0.05); f.spin = rand(-9, 9) * (f.K.small ? 1 : 0.3); }
  die(f, ang, o = {}) {
    const { G } = this, A = G.arch.get(f.k); this.gone(f); this.kills++; voice(G, f.k, 'cut'); const n = o.flat ? { x: rand(-0.3, 0.3), y: 1, z: rand(-0.3, 0.3) } : { x: rand(-0.5, 0.5), y: 1, z: rand(-0.5, 0.5) }; G.debris.cut(A, this.mat(f).clone(), { x: f.x, y: f.y + f.K.r * 0.8, z: f.z }, n, { dir: ang, power: f.K.small ? 1.2 : 1.6, life: rand(0.6, 1) }); G.fx.pop(f.x, f.y + 0.6, f.z, TINT[f.k], f.K.small ? 0.8 : 1.5);
    // 砍死的掉血瓶，剑不长。满血就少掉
    if (o.how === 'slash') { this.due = (this.due ?? 0) + (f.K.small ? 1 : 3); if (this.due >= (G.game.mode?.stingy ?? 6) && G.hero.hp < G.hero.max && this.drops.length < 2) { this.due = 0; this.drops.push({ x: f.x, z: f.z, y: 1, vy: 6, t: 0 }); } }
  }
  /** 一圈里的都挨。inner 里头的直接打碎，外头的掀飞、晕着落地 */
  blast(x, z, r, inner, o = {}) { let n = 0; if (this.G.hero.uc) o = { ...o, cold: this.G.hero.uc }; for (const f of [...this.L]) { const dx = f.x - x, dz = f.z - z, d = hypot(dx, dz); if (d > r + f.K.r || (f.st === 'spawn' && f.y > 3) || o.seen?.has(f)) continue; o.seen?.add(f); n++; const a = d > 0.05 ? atan2(dx, dz) : rand(6); if (d < inner + f.K.r) this.hurt(f, 4, a, 3, { ...o, kill: true, how: 'ult' }); else this.hurt(f, f.hp > f.K.low ? f.hp - f.K.low : 0, a, 2.4, { ...o, how: 'ult' }); } return n; }
  /** 门碎了、老大倒了：剩下的一起化掉 */
  rout() { for (const f of [...this.L]) { this.gone(f); this.G.fx.pop(f.x, f.y + 0.6, f.z, TINT[f.k], 1); } }
  get acting() { let n = 0; for (const f of this.L) if (f.st === 'wind' || f.st === 'act') n++; return n; }

  update(D) {
    const dt = D; this.t += dt; const { G } = this, H = G.hero, W = G.world, t = this.t, L = this.L; let act = this.acting; const O = {};
    for (const f of [...L]) {
      const { K } = f, dt = f.chill > 0 ? D * 0.45 : D; if (f.chill > 0) { f.chill -= D; if (Math.random() < D * 5) G.fx.burst(f.x, f.y + 0.7, f.z, { n: 1, colors: [0xffffff, 0xbdf4ff], r: 0.5, speed: [0.1, 0.5], up: [-0.3, 0.5], size: [0.3, 0.6], life: [0.4, 0.7], shape: SH.puff, g: 0.4, grow: true, a: 0.8 }); } f.t += dt; f.fl = Math.max(0, f.fl - dt * 6); f.sq = damp(f.sq, 1, 10, dt); const pr = G.game.mode?.prey?.(f) ?? null, U = pr ?? H, dx = U.x - f.x, dz = U.z - f.z, d = hypot(dx, dz) || 1, to = atan2(dx, dz); f.d = d; f.pr = pr;
      if (f.burn > 0) { f.burn -= dt; if (Math.random() < dt * 9) G.fx.burst(f.x, f.y + 0.6, f.z, { n: 1, colors: [0xff7a1f, 0xffd23a], r: 0.4, speed: [0.2, 1], up: [2, 4], size: [0.3, 0.55], life: [0.3, 0.5], shape: SH.fire, g: -3, grow: true }); f.bt = (f.bt ?? 0) + dt; if (f.bt > 0.8 && f.st !== 'air') { f.bt = 0; this.hurt(f, 1, to + PI, 0.6, { how: 'burn' }); if (!L.includes(f)) continue; } }
      if (f.st === 'spawn') { f.vy -= 34 * dt; f.y += f.vy * dt; if (f.y <= 0) { f.y = 0; f.vy = 0; f.st = 'go'; f.t = 0; f.sq = 0.55; G.fx.dust(f.x, 0.1, f.z, 3, 0.4); if (!K.small) { G.view.shake(0.12); G.audio.play('thud', { vol: 0.8 }); } } continue; }
      if (G.game.mode?.drift?.(f, dt)) continue;
      if (f.st === 'air') { f.vy -= 27 * dt; f.x += f.vx * dt; f.z += f.vz * dt; f.y += f.vy * dt; if (!W.pads && W.clamp(f, K.r * 0.6)) { f.vx *= -0.3; f.vz *= -0.3; } if (f.y <= 0 && f.vy < 0) { if (W.pads && !W.dry(f.x, f.z)) { if (W.shore(f)[1] > 1.7 && f.K.small) { G.game.mode.drown(f); continue; } W.clamp(f, 0.4); } f.y = 0; f.sq = 0.6; if (f.dizzy) { f.st = 'dizzy'; f.t = 0; f.vx *= 0.3; f.vz *= 0.3; } else { f.st = 'tired'; f.t = 0; f.rest = 0.25; } } continue; }
      f.x += f.vx * dt; f.z += f.vz * dt; const q = Math.exp(-(G.game.mode?.rub ?? 7) * dt); if (f.st !== 'act') { f.vx *= q; f.vz *= q; }
      if (f.st === 'dizzy') { f.dz -= dt; if (f.dz <= 0) { f.st = 'go'; f.t = 0; f.wait = 0.5; } W.clamp(f, K.r * 0.7); continue; }
      if (f.st === 'tired') { if (f.t > (f.rest ?? 1)) { f.st = 'go'; f.t = 0; f.wait = rand(0.3, 1) / f.quick; } W.clamp(f, K.r * 0.7); continue; }
      if (H.dead || G.game.quiet) { this.mill(f, dt, d, to); W.clamp(f, K.r * 0.7); continue; }
      const can = act < this.max && !H.busy && f.t > f.wait && !f.calm && this.seen(f, O);
      if (this[f.k]) this[f.k](f, dt, d, to, can, () => { act++; }); W.clamp(f, K.r * 0.7);
    }
    // 别叠在勇者身上，看不清人
    if (!H.st && !H.co && !H.dead) for (const f of L) { if (f.y > 1 || f.st === 'act' || f.st === 'spawn' || f.st === 'air') continue; const dx = f.x - H.x, dz = f.z - H.z, d = hypot(dx, dz), r = f.K.r + 0.42; if (d < r && d > 0.001) { const p = (r - d) / d * Math.min(1, dt * 14); f.x += dx * p; f.z += dz * p; W.clamp(f, f.K.r * 0.6); } }
    // 别挤成一坨
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const a = L[i], b = L[j]; if (a.y > 1 || b.y > 1) continue; const dx = b.x - a.x, dz = b.z - a.z, r = (a.K.r + b.K.r) * 0.92, d = hypot(dx, dz); if (d < r && d > 0.001) { const p = (r - d) / d * 0.5 * Math.min(1, dt * 12), ka = a.K.small || !b.K.small ? 1 : 0.2, kb = b.K.small || !a.K.small ? 1 : 0.2; a.x -= dx * p * ka; a.z -= dz * p * ka; b.x += dx * p * kb; b.z += dz * p * kb; } }
    for (const p of [...this.drops]) { p.t += dt; p.vy -= 20 * dt; p.y = Math.max(0.35, p.y + p.vy * dt); if (p.y <= 0.35) p.vy = p.vy < -3 ? -p.vy * 0.4 : 0; const dx = H.x - p.x, dz = H.z - p.z, d = hypot(dx, dz); if (p.t > 0.4 && d < 4.5) { p.x += dx / d * dt * 11; p.z += dz / d * dt * 11; } if (d < 0.9 && p.t > 0.3) { this.drops.splice(this.drops.indexOf(p), 1); H.heal(1); } }
  }
  seen(f, o) { const p = this.G.view.toScreen(f.x, 0.6, f.z, o); return p.x > 10 && p.x < innerWidth - 10 && p.y > 10 && p.y < innerHeight - 10; }
  mill(f, dt, d, to) { f.a += wrapAng(to - f.a) * Math.min(1, dt * 4); }
  step(f, dt, a, sp) { f.x += sin(a) * sp * dt; f.z += cos(a) * sp * dt; f.a += wrapAng(a - f.a) * Math.min(1, dt * 8); }
  /** 果冻：一蹦一蹦贴过来，蹲一下，扑 */
  jelly(f, dt, d, to, can, take) {
    if (f.st === 'go') { if (f.calm) { this.mill(f, dt, d, to); if (d < 5 || f.t > 9) f.calm = false; return; } f.hop += dt * 2.4; const k = f.hop % 1, up = k < 0.55 ? sin(k / 0.55 * PI) : 0; f.y = up * 0.5; if (up > 0 && d > 1.5) this.step(f, dt, d < 3 && !can ? to + (f.ph > 3 ? 1.5 : -1.5) : to, f.K.sp * 1.7); else f.a += wrapAng(to - f.a) * Math.min(1, dt * 6); if (d < 3 && can) { f.st = 'wind'; f.t = 0; f.y = 0; f.dir = to; take(); f.warn = this.G.fx.warn('circle', f.x + sin(to) * 2.1, f.z + cos(to) * 2.1, { r: 1, life: 0.55 }); } return; }
    if (f.st === 'wind') { f.sq = 0.62 + 0.05 * sin(f.t * 40); f.a = f.dir; if (f.t > 0.4) { f.st = 'act'; f.t = 0; f.warn = null; } return; }
    if (f.st === 'act') { const k = f.t / 0.26; f.x += sin(f.dir) * 9 * dt; f.z += cos(f.dir) * 9 * dt; f.y = sin(Math.min(1, k) * PI) * 0.8; if (f.pr) { if (d < 2.3) this.G.game.mode.nip(f); } else if (d < 1.05) this.G.hero.hit(f.dir, f); if (k >= 1) { f.y = 0; f.st = 'tired'; f.t = 0; f.rest = 0.55; f.sq = 0.7; } }
  }
  /** 野猪：刨两下地，一条直线冲过来，撞上石头自己晕 */
  boar(f, dt, d, to, can, take) {
    const { G } = this; if (f.st === 'go') { const want = d > 8 ? to : d < 5 ? to + PI : to + (f.ph > 3 ? PI / 2 : -PI / 2); this.step(f, dt, want, f.K.sp); if (can && d < 11 && f.t > f.wait) { f.st = 'wind'; f.t = 0; f.dir = to; take(); f.warn = G.fx.warn('line', f.x, f.z, { len: 10.5, half: 0.95, ang: to, life: 0.95 }); G.audio.play('charge', { v: 0.6 }); } return; }
    if (f.st === 'wind') { f.a = f.dir; f.sq = 0.9 + 0.06 * sin(f.t * 34); if (Math.random() < dt * 14) G.fx.dust(f.x - sin(f.dir) * 0.8, 0.1, f.z - cos(f.dir) * 0.8, 1, 0.3); if (f.t > 0.95) { f.st = 'act'; f.t = 0; f.warn = null; voice(G, 'boar', 'use'); } return; }
    if (f.st === 'act') { const x = f.x, z = f.z; f.vx = sin(f.dir) * 17; f.vz = cos(f.dir) * 17; if (f.pr) { if (d < 2.6) { G.game.mode.nip(f); return; } if (hypot(G.hero.x - f.x, G.hero.z - f.z) < 1.5) G.hero.hit(f.dir, f); } else if (d < 1.5) G.hero.hit(f.dir, f); if (G.world.clamp(f, 0.6)) { f.vx = f.vz = 0; G.view.shake(0.3); G.audio.play('thud', { vol: 1 }); f.hp = Math.min(f.hp, f.K.low); f.dz = 3; this.fling(f, f.dir + PI, 1, true); G.fx.stars(f.x, 1.4, f.z, 6); return; } if (Math.random() < dt * 40) G.fx.dust(x, 0.1, z, 1, 0.3); if (f.t > 0.6) { f.vx *= 0.3; f.vz *= 0.3; f.st = 'tired'; f.t = 0; f.rest = 1.1; } }
  }
  /** 冰块：一屁股坐下，顺着一条直线滑过来，撞了墙弹回去 */
  ice(f, dt, d, to, can, take) {
    const { G } = this; if (f.st === 'go') { f.hop += dt * 1.9; const up = Math.max(0, sin((f.hop % 1) * TAU_)); f.y = up * 0.22; this.step(f, dt, d > 7 ? to : d < 4 ? to + PI : to + (f.ph > 3 ? PI / 2 : -PI / 2), f.K.sp * (0.4 + up)); if (can && d < 10) { f.st = 'wind'; f.t = 0; f.y = 0; f.dir = to; take(); f.warn = G.fx.warn('line', f.x, f.z, { len: 9.5, half: 0.85, ang: to, life: 0.8 }); voice(G, 'ice', 'poke'); } return; }
    if (f.st === 'wind') { f.a = f.dir; f.sq = 0.72 + 0.05 * sin(f.t * 36); if (f.t > 0.8) { f.st = 'act'; f.t = 0; f.warn = null; voice(G, 'ice', 'use'); G.audio.play('dash'); } return; }
    if (f.st === 'act') { f.vx = sin(f.dir) * 14; f.vz = cos(f.dir) * 14; f.a += dt * 9; if (d < f.K.r + 0.5) G.hero.hit(f.dir, f); if (G.world.clamp(f, 0.6)) { f.dir += PI + rand(-0.5, 0.5); f.t += 0.25; G.audio.play('thud', { vol: 0.7 }); G.view.shake(0.12); } if (Math.random() < dt * 40) G.fx.dust(f.x, 0.1, f.z, 1, 0.3, 0xffffff); if (f.t > 0.7) { f.st = 'tired'; f.t = 0; f.rest = 1.2; } }
  }
  /** 弹簧蛙：蹲一下，跳到你头顶砸下来 */
  frog(f, dt, d, to, can, take) {
    const { G } = this, H = G.hero; if (f.st === 'go') { f.a += wrapAng(to - f.a) * Math.min(1, dt * 5); f.hop += dt; if (f.hop > 1.3 && d > 5) { f.hop = 0; f.vx = sin(to) * 9; f.vz = cos(to) * 9; f.sq = 1.25; } f.y = Math.max(0, sin(Math.min(1, f.hop / 0.4) * PI)) * 0.7; if (can && d < 12) { f.st = 'wind'; f.t = 0; f.y = 0; take(); f.tx = H.x + H.vx * 0.45 - sin(to) * (f.short ?? 0); f.tz = H.z + H.vz * 0.45 - cos(to) * (f.short ?? 0); f.fx = f.x; f.fz = f.z; f.warn = G.fx.warn('circle', f.tx, f.tz, { r: 1.9, life: 1.15 }); voice(G, 'frog', 'poke'); } return; }
    if (f.st === 'wind') { f.a = atan2(f.tx - f.x, f.tz - f.z); f.sq = 0.62; if (f.t > 0.6) { f.st = 'act'; f.t = 0; f.sq = 1.35; G.audio.play('leap'); } return; }
    if (f.st === 'act') { const k = Math.min(1, f.t / 0.55); f.x = f.fx + (f.tx - f.fx) * k; f.z = f.fz + (f.tz - f.fz) * k; f.y = sin(k * PI) * 5; if (k >= 1) { f.y = 0; f.warn = null; f.sq = 0.5; f.st = 'tired'; f.t = 0; f.rest = 1.3; G.fx.ring(f.x, f.z, 2.6, { color: 0xd8ffb0, life: 0.35 }); G.fx.dust(f.x, 0.1, f.z, 6, 0.8); G.view.shake(0.25); G.audio.play('thud', { vol: 1 }); const got = hypot(H.x - f.x, H.z - f.z) < 1.9 && H.y < 1.4 && H.hit(atan2(H.x - f.x, H.z - f.z), f); if (!got) G.game.mode?.whiff?.(f); } }
  }
  /** 火舌：站远点，吸一口气，朝前喷一片火 */
  fire(f, dt, d, to, can, take) {
    const { G } = this, H = G.hero; if (f.st === 'go') { this.step(f, dt, d > 6 ? to : d < 4 ? to + PI : to + (f.ph > 3 ? 1.6 : -1.6), f.K.sp); if (can && d < 7) { f.st = 'wind'; f.t = 0; f.dir = to; take(); f.warn = G.fx.warn('sector', f.x, f.z, { r: 6.4, half: 0.5, ang: to, life: 0.85 }); voice(G, 'fire', 'poke'); } return; }
    if (f.st === 'wind') { f.a = f.dir; f.sq = 1.12; if (f.t > 0.85) { f.st = 'act'; f.t = 0; f.warn = null; voice(G, 'fire', 'use'); } return; }
    if (f.st === 'act') { f.a = f.dir; f.puff = 1; for (let i = 0; i < 2; i++) { const a = f.dir + rand(-0.45, 0.45); G.fx.burst(f.x + sin(a) * 0.8, 0.6, f.z + cos(a) * 0.8, { n: 1, colors: [0xff7a1f, 0xffd23a, 0xff3a1a], ang: a, spread: 0.05, speed: [11, 17], up: [0, 1.4], size: [0.4, 0.8], life: [0.3, 0.45], shape: SH.fire, g: -1, drag: 1.4, grow: true }); } const w = Math.abs(wrapAng(to - f.dir)); if (d < 6.4 && w < 0.55 && f.t > 0.08) H.hit(to, f); if (f.t > 0.75) { f.st = 'tired'; f.t = 0; f.rest = 1.4; } }
  }
  mat(f, k = 1) { const s = f.K.s * k * (f.big ?? 1), w = f.st === 'dizzy' ? sin(this.t * 7 + f.ph) * 0.2 : 0; PV.set(f.x, f.y, f.z); QT.setFromEuler(EU.set(f.st === 'air' ? f.t * (f.spin ?? 0) * 0.4 : w * 0.5, f.a, w)); const b = f.sq + sin(this.t * (f.k === 'jelly' ? 3 : 5) + f.ph) * 0.05; SV.set(s * (1.5 - b * 0.5), s * b, s * (1.5 - b * 0.5)); return D2.compose(PV, QT, SV); }
  /** 画。aim：现在刺下去会串上的那几只，一闪一闪发白 */
  draw(dt, aim) {
    const { G } = this, A = G.arch, t = this.t; let n = 0, nb = 0; const ring = (x, z, r, c) => { if (n >= 40) return; PV.set(x, 0.07, z); QT.identity(); SV.set(r, 1, r); this.rings.setMatrixAt(n, D2.compose(PV, QT, SV)); this.rings.setColorAt(n++, CL.set(c)); };
    for (const f of this.L) { const lit = aim?.has(f) ? 0.32 + 0.2 * sin(t * 16) : 0, red = f.st === 'wind' ? 0.18 + 0.14 * sin(f.t * 30) : 0; A.get(f.k).dyn.push(this.mat(f), null, Math.max(f.fl * 0.8, lit, red)); if (f.k === 'fire') this.flame(f.x, f.y + 0.55, f.z, f.a, f, dt, f.K.s);
      if (!f.K.small && f.st !== 'spawn' && f.y < 1) ring(f.x, f.z, f.st === 'dizzy' ? 1.75 + 0.12 * sin(t * 9) : 1.45, f.st === 'dizzy' ? 0xffd84a : TINT[f.k]);
      if (f.st === 'dizzy' || (f.st === 'air' && f.dizzy)) this.stars(f.x, f.y + (f.K.small ? 1.25 : 2.1), f.z, f.K.small ? 0.8 : 1.35, f.ph); }
    // 血条：砍过的才有。左边金的那段是一刺能扎掉的，血退到金段里就刺得穿
    if (this.G.game.state !== 'title') for (const f of this.L) { if (nb >= 60 || f.st === 'spawn' || f.k === 'fist' || (f.K.small && (f.hp >= f.top || (G.hero.crew && this.ripe(f))))) continue; const w = f.K.small ? 1.25 : 2.1; f.show = (f.show ?? f.hp) + (f.hp - (f.show ?? f.hp)) * Math.min(1, dt * 14); PV.set(f.x, f.y + (f.K.small ? 1.62 : 2.75), f.z); QT.identity(); SV.set(w, f.K.small ? 0.26 : 0.32, 1); this.bars.setMatrixAt(nb, D2.compose(PV, QT, SV)); this.bars.setColorAt(nb++, CL.setRGB(Math.max(0, f.show / f.top), Math.min(1, this.low(f) / f.top), this.ripe(f) ? 1 : 0, THREE.LinearSRGBColorSpace)); } this.bars.count = nb; this.bars.instanceMatrix.needsUpdate = true; if (this.bars.instanceColor) this.bars.instanceColor.needsUpdate = true;
    for (const p of this.drops) { PV.set(p.x, p.y + 0.12 * sin(t * 4), p.z); QT.setFromAxisAngle(UP, t * 2); SV.setScalar(1); A.get('heart').dyn.push(D2.compose(PV, QT, SV), null, 0); }
    this.rings.count = n; this.rings.instanceMatrix.needsUpdate = true; if (this.rings.instanceColor) this.rings.instanceColor.needsUpdate = true;
  }
  stars(x, y, z, s, ph) { PV.set(x, y, z); QT.setFromAxisAngle(UP, this.t * 5 + ph); SV.setScalar(s); this.G.arch.get('dizzy').dyn.push(D2.compose(PV, QT, SV), null, 0); }
  flame(x, y, z, a, v, dt, k) { v.puff = Math.max(0, (v.puff ?? 0) - dt * 3.2); const t = this.t, w = 0.62 + 0.09 * sin(t * 17 + v.ph) + v.puff * 0.5, r = 0.74 * k; PV.set(x + sin(a) * r, y, z + cos(a) * r); QT.setFromEuler(EU.set(sin(t * 13 + v.ph) * 0.05, a, sin(t * 9 + v.ph) * 0.3)); SV.set(k * (0.7 + v.puff * 0.3), k * (0.7 + v.puff * 0.3), k * w); this.G.arch.get('flame').dyn.push(D2.compose(PV, QT, SV), null, 0); }
}
export { MID, TINT, pick };
