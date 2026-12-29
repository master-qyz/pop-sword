// 野猪赛道。跑道往后卷，大王就在前面。接住它踢来的东西往回砸，逼它回头冲，再迎面一挑。
// 公用跑道只管铺地和滚动。路上的、刚踢出来的都在 ob，抛上天以后整把归 air 管。
import * as THREE from 'three';
import { merge, box, ext, cyl, sph } from '../../engine/geo.js';
import { clamp, damp, rand, ease, smooth, wrapAng } from '../../engine/util.js';
import { SH } from '../../engine/fx.js';
import { Run, ss, LEN } from './run.js';
import { Chief } from './chief.js';
import { metres } from '../hero.js';
import { lift } from '../heads/boar.js';
import { put } from '../heads/base.js';
const { sin, cos, hypot, atan2, PI, min, max, abs, ceil } = Math, GOLD = 0xffdb48, SKY = 0x58eaff, WHITE = 0xffffff;
const MUD = [0x925434, 0xc38c52, 0x764336], HAY = [0xffd34a, 0xffef9a, 0xe69e32], WOOD = [0xf5b758, 0x99512c, 0xffda91], LEAF = [0x8be442, 0x56b844, 0xfff090], ROCK = [0x8b91b3, 0xdce9fa, 0x695982];
const LAP = [
  { v: 8.6, beat: 1.48, hp: 352, waves: ['roll', 'jelly', 'bale', 'bush', 'jelly', 'roll', 'bale'] },
  { v: 10.6, beat: 1.22, hp: 610, waves: ['fence', 'roll', 'mud', 'jelly', 'fence', 'roll', 'bush', 'roll'] },
  { v: 12.2, beat: 1.04, hp: 850, waves: ['herd', 'stone', 'roll', 'fence', 'mud', 'herd', 'roll', 'stone', 'jelly'] },
], HP = LAP[0].hp + LAP[1].hp + LAP[2].hp;
const MID = { bale: 0.65, fence: 0.54, bush: 0.6, stone: 0.4, jelly: 0.46, boar: 0.66, clod: 0 };
const UP = new THREE.Matrix4(), body = new THREE.Matrix4(), LIGHT = { k: 'glow', emi: 0.6, ink: 0 };
/** 物件的原点大都在脚底。先把轴心移到肚子再转，不然会绕着蹄子甩圈 */
function tumble(x, y, z, s, mid, a, rx, rz = 0, sq = 1) {
  const w = s * (1.5 - sq * 0.5);
  return put(x, y + mid * s * sq, z, a, w, s * sq, w, rx, rz).multiply(UP.makeTranslation(0, -mid, 0));
}
function marks(A) {
  if (A.has('raceArrow')) return;
  // 近处是獠牙能扫到的弧，远处四个小箭头圈住落点。跟场景一起画，暂停时也不往地上叠粒子。
  A.define('raceArrow', () => merge([
    { g: ext([[-0.42, -0.23], [0, 0.09], [0.42, -0.23], [0.42, 0.09], [0, 0.44], [-0.42, 0.09]], 0.03), c: 0x313469, p: [0, -0.04, 0], r: [PI / 2, 0, 0] },
    { g: ext([[-0.36, -0.12], [0, 0.16], [0.36, -0.12], [0.36, 0.06], [0, 0.36], [-0.36, 0.06]], 0.04), c: WHITE, m: LIGHT, r: [PI / 2, 0, 0] },
  ]), { max: 16, shadow: false, outline: false });
  A.define('raceStar', () => merge([{ g: ext(Array.from({ length: 10 }, (_, i) => { const a = PI * i / 5, r = i % 2 ? 0.5 : 1; return [sin(a) * r, cos(a) * r]; }), 0.22, 0.06), c: 0xffc129, ct: 0xfffc97, m: LIGHT }]), { max: 2, shadow: false });
  // 赛道两边隔一段插面方格旗，后退的节奏能看出正在加速
  A.define('raceFlag', () => merge([{ g: cyl(0.065, 0.085, 2.25), c: 0xae6538, p: [0, 1.125, 0] }, { g: sph(0.15, 8, 6), c: GOLD, p: [0, 2.3, 0] },
    ...Array.from({ length: 12 }, (_, i) => ({ g: box(0.31, 0.31, 0.07), c: (i + (i >> 2)) % 2 ? 0x3a4183 : WHITE, p: [0.19 + i % 4 * 0.31, 2 - (i >> 2) * 0.31, 0] }))]), { max: 20 });
}
const BLUE = new THREE.Color(0x35e4ff), YELLOW = new THREE.Color(GOLD);
const height = (x, z) => { const a = abs(x), w = z / LEN * PI * 2, q = sin(w + x * 0.4) * 0.5 + sin(w * 2 - x * 0.6 + 1) * 0.3; return ss(8.7, 24, a) * 9 + q * ss(9.5, 17, a) * 1.5 + ss(8.6, 9.8, a) * 0.5; };
let GEO = null;
function meadow() {
  const X = []; for (let x = -34; x <= 34; x += abs(x) < 11 ? 1 : 2) X.push(x); const nz = 24, n = X.length, p = [], nn = [], ix = []; for (let j = 0; j <= nz; j++) for (const x of X) { const z = -LEN * j / nz, e = 0.4, dx = (height(x + e, z) - height(x - e, z)) / (2 * e), dz = (height(x, z + e) - height(x, z - e)) / (2 * e), l = hypot(dx, 1, dz); p.push(x, height(x, z), z); nn.push(-dx / l, 1 / l, -dz / l); }
  for (let j = 0; j < nz; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1; ix.push(a, b, c, b, d, c); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nn), 3)); g.setIndex(ix);
  // 草地的碎花、跑道的白漆和土斑跟地皮烘在一起，往后卷的时候不用一棵棵画。
  const edge = [];
  for (const d of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const z = -3 - i * 6;
      for (let j = -1; j <= 1; j++) edge.push({ g: box(0.76, 0.014, 0.19), p: [6.48 * d, 0.012, z + j * 0.48], c: 0xffefbf, r: [0, -0.52 * d, 0] });
      for (let j = 0; j < 4; j++) {
        const x = d * (8.12 + 0.38 * sin(i * 37 + j * 5)), Z = z + 1.6 + sin(i * 42 + j * 2) * 0.64;
        edge.push({ g: cyl(0.01, 0.12, 0.45, 5), p: [x, 0.18, Z], c: 0x569c37, ct: 0xb9f168, r: [0, 0, sin(j * 2) * 0.56] });
        if (j < 3) edge.push({ g: cyl(0.12, 0.084, 0.13, 7), p: [x, 0.37, Z], c: j ? WHITE : 0xffc32b, r: [0.47, 0, 0] });
      }
    }
    for (let i = 0; i < 45; i++) edge.push({ g: cyl(1, 1, 0.012, 6), c: i % 3 ? 0xe9bf88 : 0xffdfa5, s: [0.05 + 0.04 * sin(i * 5), 1, 0.11], p: [d * (3.25 + 2.5 * sin(i * 17)), 0.009, -0.5 - i * 0.79], r: [0, i, 0] });
  }
  const road = new THREE.Color(0xf0cf96), road2 = new THREE.Color(0xddb476), g1 = new THREE.Color(0x8fdc5a), g2 = new THREE.Color(0x6cc84a); return merge([...edge, { g, c: 0xffffff, m: { k: 'grass', ink: 0 }, paint: (x, y, z, c) => { const w = z / LEN * PI * 2, a = abs(x), t = 0.5 + 0.5 * sin(x * 0.9 + sin(w) * 2) * sin(w * 3 + x * 0.4), e = 7.4 + sin(w * 2 + (x > 0 ? 1 : 3)) * 0.9; c.copy(road).lerp(road2, 0.65 * ss(0.9, 0.1, abs(abs(x - sin(w)) - 1.7)) + 0.25 * t).lerp(g1, ss(e - 0.6, e + 0.6, a)).lerp(g2, ss(e + 1, 20, a) * (0.5 + 0.5 * t)); } }]);
}
// 双倍伤害在这里算，斩、刺、放、飞来的东西走同一条路。
class King extends Chief {
  get ripe() { return this.st === 'rest'; }
  dmg(n, big) {
    if (!this.hp) return;
    const hit = n * (this.st === 'rest' ? 2 : 1);
    this.anger += hit; super.dmg(hit, big);
    this.G.audio.play('voice', { k: 'boar', do: big ? 'cut' : 'poke' });
  }
}
export class Race extends Run {
  constructor(G) {
    super(G); this.heads = ['boar']; this.S = LAP; this.grown = 2; this.song = 'forest'; this.dead = '接着追，猪大王掉的血还算数。';
    this.mute = new Set(['snap', 'full', 'ult', 'grow', 'dizzy', 'cd', 'hard']); this.stingy = 16; this.air = []; this.mt = 0; this.seen = new Set(); this.puff = [0xf4e2b8, WHITE];
  }
  ground() { return (GEO ??= meadow()); }
  load() { marks(this.G.arch); super.load(); Object.assign(this.G.world.box, { z0: -4.2, z1: 3.7 }); }
  side() {
    const L = [];
    for (const d of [-1, 1]) {
      for (let i = 0; i < 3; i++) L.push({ k: 'raceFlag', x: d * 8.75, y: 0, z: -3 - 12 * i, s: 1, a: d > 0 ? -0.26 : PI + 0.26 });
      for (let i = 0; i < 13; i++) {
        const x = d * rand(10.2, 15.5), z = -(i + rand(0.15, 0.85)) * LEN / 13;
        L.push({ k: 'bush', x, z, y: height(x, z) - 0.18, a: rand(6), s: rand(1, 1.9) });
      }
    }
    return L;
  }
  // 共用跑道预铺的三排留空，从大王脚后跟送出第一拨
  put1() {}
  bits(n) { return this.G.view.gfx.tier === 'low' ? ceil(n * 0.5) : n; }
  start() {
    const { G } = this;
    Object.assign(G.stat, { rides: 0, scoop: 0, flips: 0, returns: 0, crash: 0, retries: 0 });
    this.boss = G.boss = new King(G, { r: 1.85, hp: HP, on: true });
    this.retry();
  }
  retry() {
    const { G } = this, H = G.hero, b = this.boss;
    if (this.giver) G.stat.retries++;
    this.clean(); G.debris.clear(); G.play.swing = null; H.trek = true;
    Object.assign(this, { need: 0, next: 1.35, wave: 0, age: 0, stop: false, fin: false, again: false, v: LAP[this.sec].v, mum: 0, hint: 0, readyAt: 0, strikes: 0, boost: 0, thump: 0, think: 0 });
    Object.assign(b, { st: 'run', t: 0, X: 0, Z: -9, a: PI, y: 0, sq: 1, fl: 0, spin: 0, anger: 0, trip: 0, close: 0, kick: 0, on: true, gone: false });
    G.view.mood(this.sec === 2 ? 'gold' : 'day', 0.01); this.first(0, 1.5);
  }
  clean() {
    const { G } = this, H = G.hero, b = this.boss;
    if (b.w) b.w.cancelled = true;
    for (const o of this.ob) if (o.warn) o.warn.cancelled = true;
    this.air.length = this.ob.length = 0; this.mt = this.showUntil = 0; this.seen.clear(); this.crown = this.star = this.giver = this.mount = null;
    H.hds.boar.clear(); H.board = H.fly = H.trek = false; H.y = H.stretch = H.B.tilt = H.B.roll = H.B.push = 0; H.B.y = 0.8; H.extra.length = 0; H.trail.clear();
  }
  leave() { this.clean(); super.leave(); }
  say(s, t = 2.4) { this.G.hud.say(s, t); this.mum = this.t + t; }
  /** 第一下让它径直撞草垛翻肚皮。没刺上或者挨打掉了，也给下一头留条干净的路 */
  first(x, z) {
    const { G } = this, f = this.giver = G.foes.add('boar', x, z - 8.6, { st: 'ram', y: 0 });
    this.add('bale', x, z - 3.5, { a: 0.1, bait: true }); f.bale = this.ob[this.ob.length - 1]; f.a = 0;
    G.audio.play('voice', { k: 'boar', do: 'use' });
  }
  drift(f, dt) {
    const { G } = this;
    if (f.st === 'ram') {
      f.z += dt * 10; f.sq = 0.9 + sin(f.t * 29) * 0.08;
      if (f.z >= f.bale.z - 1.12) {
        this.shatter(f.bale, 0); f.bale = null; f.hp = G.foes.low(f); f.dz = 4.2; f.fl = 1;
        G.foes.fling(f, 0, 1, true); f.spin = 2.5 * 2 * PI / 0.5; f.roll = true;
        G.fx.stars(f.x, 1.3, f.z, this.bits(8)); G.fx.ring(f.x, f.z, 2.45, { color: GOLD, life: 0.4 }); G.audio.play('ready'); G.audio.play('thud', { vol: 1 }); G.view.shake(0.18);
      }
      return true;
    }
    if (f.bale) { this.shatter(f.bale, 0); f.bale = null; }
    if (f.roll) {
      if (f.st === 'air' && f.spin > 25) {
        const k = min(1, f.t / 0.5); f.y = sin(PI * k) * 2.1; f.z += dt * 2.2;
        if (k < 1) return true;
        f.st = 'dizzy'; f.t = f.y = f.vx = f.vz = 0; f.sq = 0.65;
      }
      f.roll = false;
    }
    if (f.st === 'kick') {
      const k = min(1, f.t / f.T);
      f.x = f.x0 + (f.tx - f.x0) * k; f.z = f.z0 + (f.tz - f.z0) * k; f.y = 1 - k + sin(k * PI) * 1.1;
      if (k >= 1) { f.st = 'go'; f.t = f.y = 0; f.wait = rand(0.2, 0.55); f.sq = 0.72; }
      return true;
    }
    if (f.st === 'dizzy' && f !== this.giver) f.z += dt * 1.4;
    return false;
  }
  seat() { this.readyAt = this.t; this.next = min(this.next, 0.42); this.G.audio.play('grow'); }
  refill(dt) {
    const { G } = this, H = G.hero, F = G.foes;
    if (H.front || this.riding || H.co || H.st) { this.need = 0; return; }
    if (F.L.some((f) => f.k === 'boar' && (f.st === 'ram' || (F.ripe(f) && hypot(f.x - H.x, f.z - H.z) < 6.7)))) { this.need = 0; return; }
    if ((this.need += dt) > 0.46) { this.need = 0; this.first(clamp(H.x, -7, 7), H.z); }
  }
  // ———— 往后踢。节奏错开，草垛和泥团到脚边之前都留得出一挑 ————
  waveAt() {
    const { G, sec, boss: b } = this, H = G.hero, F = G.foes, s = LAP[sec], k = s.waves[this.wave++ % s.waves.length];
    const x = clamp(H.x + rand(-1.1, 1.1), -5.6, 5.6), z = H.z - 16, sign = x > 0 ? -1 : 1;
    b.kick = 1; G.fx.dust(b.X, 0.3, b.Z + 1.6, this.bits(4), 0.6, 0xffebb7);
    if (k === 'roll') {
      for (let i = 0; i < 2 + sec; i++) {
        const dx = i ? (i % 2 ? sign : -sign) * ceil(i / 2) * 2.3 : 0, tx = clamp(x + dx, -7.7, 7.7);
        this.add('bale', b.X + dx * 0.48, b.Z + 1.55 - i * 0.83, { s: i ? 1.25 : 1.54, a: 0, v: 2.4, roll: 0, tx });
      }
      G.audio.play('dash', { v: 0.6 });
    } else if (k === 'jelly' || k === 'herd') {
      for (let i = 0; i < 4 + sec && F.alive < 13; i++) {
        const pig = k === 'herd' && i % 2 === 0, dx = i ? (i % 2 ? sign : -sign) * ceil(i / 2) * 1.38 : 0;
        const f = F.add(pig ? 'boar' : 'jelly', b.X + dx * 0.48, b.Z + 1, { y: 1, st: 'kick' });
        Object.assign(f, { a: 0, x0: f.x, z0: f.z, tx: clamp(x + dx, -7.4, 7.4), tz: H.z - 3 - (i % 3) * 0.95, T: 0.62 + i * 0.06 });
      }
      G.audio.play('voice', { k: k === 'herd' ? 'boar' : 'jelly', do: 'use' });
    } else if (k === 'mud') {
      for (let i = 0; i < 2 + sec; i++) {
        const tx = clamp(H.x + (i ? (i % 2 ? sign : -sign) * ceil(i / 2) * 2.7 : 0), -8, 8), tz = H.z - (i ? rand(0, 2.6) : 0), T = 0.93 + i * 0.07;
        this.add('clod', b.X, b.Z + 1.3, { x0: b.X, z0: b.Z + 1.3, tx, tz, y: 1.2, s: 0.64, r: 0.64, T, t: 0, warn: G.fx.warn('circle', tx, tz, { r: 1.42, life: T }) });
      }
      G.audio.play('plop', { n: 2 });
    } else if (k === 'fence') {
      for (let i = -4; i <= 4; i++) this.add('fence', 1.87 * i, z + rand(-0.1, 0.1), { s: 1.02, a: rand(-0.06, 0.06) });
    } else if (k === 'stone') {
      for (let i = -3; i <= 3; i++) if (abs(i * 2.25 - (x + sign * 2)) > 1.2) this.add(i % 2 ? 'bush' : 'stone', i * 2.25, z - rand(1), { s: 1.28 });
    } else {
      for (let i = -2; i <= 2; i++) this.add(k, clamp(x + i * 1.72, -8, 8), z - rand(1.9), { s: rand(0.95, 1.18) });
    }
  }
  // ———— 整把抛出去，砸在同一圈 ————
  volley(L, n, a, x, z, locked, precise) {
    const c = L.length, big = c >= 5; let weight = 0;
    // 刚刺完就挑时，头顶还有串数。把这一挑的数量报在血条旁边，留出身前看下一拨。
    if (big) { this.showUntil = this.t + 1.1; this.total = c; }
    for (const o of L) {
      weight += o.k === 'stone' ? 2.8 : o.k === 'clod' || o.k === 'boar' || o.v ? 1.45 : 1;
      if (o.bale) { this.shatter(o.bale, a); o.bale = null; }
    }
    // 接到鼻子尖再抬手才使得上全劲，隔着半把剑远远蹭一下容易漏掉后排。
    const hd = this.G.hero.hd, close = L.some((o) => {
      const d = hypot(o.x - hd.x, o.z - hd.z); return d >= 1.45 && d < 3.95;
    });
    const dmg = (2.4 + weight * 3.1) * (0.7 + n * 0.16) * (big ? 1.23 : 1) * (close ? 1.12 : 0.36);
    const p = { L, n, a, x, z, locked, precise, close, dmg, big, t: 0, T: 0.5 + n * 0.013 + (big ? 0.08 : 0), R: 2.35 + n * 0.22 + (big ? 1.4 : 0) };
    this.air.push(p); return p;
  }
  flight(dt) {
    const b = this.boss;
    for (let i = this.air.length - 1; i >= 0; i--) {
      const p = this.air[i]; p.t += dt;
      // 跑道在卷，锁到正在跑的大王就随它追；掉头冲出去以后只有落地那圈够得着才算。
      if (p.locked && b.st !== 'dash' && b.st !== 'flip') { p.x = b.X; p.z = b.Z; }
      if (p.t < p.T) continue;
      this.air.splice(i, 1); this.land(p);
    }
  }
  land(p) {
    const { G, boss: b } = this, H = G.hero, F = G.foes, { x, z, L, big, R, a } = p, c = big ? GOLD : SKY;
    const hit = b.y < 2.4 && hypot(x - b.X, z - b.Z) < R + b.r;
    if (hit) {
      if (p.precise && p.close) G.fx.stamp(SH.flash, x, 2.5, z, { size: big ? 3.2 : 1.9, color: GOLD, life: 0.16 });
      G.stat.returns += L.length; this.strikes++; b.trip = 1; b.close = min(3.1, b.close + 0.65 + L.length * 0.14);
      b.dmg(p.dmg * (p.precise ? 1.24 : 0.92), big); G.fx.hit(x, 1.4, z, a, c, G.view.gfx.tier === 'low' ? 8 : 3);
    }
    for (let j = this.ob.length - 1; j >= 0; j--) {
      const o = this.ob[j]; if (!o.bait && hypot(x - o.x, z - o.z) < R + o.r && (o.y ?? 0) < 1.2) this.shatter(o, a);
    }
    for (const f of F.L) {
      const dx = f.x - x, dz = f.z - z;
      if (hypot(dx, dz) > R + f.K.r || f.y > 2.6) continue;
      F.drop(f); f.hp = min(f.hp, F.low(f)); f.fl = 1; f.dz = 2.5; F.fling(f, atan2(dx, dz), 1.8, true);
    }
    // 小怪弹回来，落在回程的一条线上，跟上去能一刺全串。
    let j = 0;
    for (const o of L) {
      if (!o.K) { this.chips(o, x + rand(-0.9, 0.9), z + rand(-0.6, 0.6), big ? 4 : 6); continue; }
      if (o.thrown) { G.fx.stars(x, 1, z, this.bits(3), o.K.small ? SKY : GOLD); continue; }
      o.thrown = true;
      const d = hypot(H.x - x, H.z - z) || 1, r = clamp(d - 2.4 - j % 4 * 1.22, 0.85, 8), dx = (H.x - x) / d * r + (j >= 4 ? 1.4 : 0), dz = (H.z - z) / d * r;
      o.x = x; o.z = z; o.y = 0.1; o.fl = 1; o.hp = min(o.hp, F.low(o)); o.dz = 2.1;
      F.L.push(o); F.fling(o, atan2(dx, dz), hypot(dx, dz), true); o.vy = 5.6; j++;
    }
    G.fx.ring(x, z, R, { color: c, width: 0.24, life: 0.36 });
    G.fx.burst(x, 0.5, z, { n: this.bits(big ? 18 : 8), r: 1.2, colors: [c, WHITE], shape: SH.star, speed: [2, 9], up: [2, 8], size: [0.14, 0.33], life: [0.28, 0.56], g: 16 });
    if (big) { G.fx.ring(x, z, R * 1.24, { life: 0.44, width: 0.12 }); G.fx.stamp(SH.crack, x, 0.07, z, { size: R * 0.82, life: 0.75, color: 0x9c6932 }); G.audio.play('explode'); }
    else { G.audio.play('thud', { vol: 0.85 }); G.view.shake(hit ? 0.18 : 0.1); if (hit) G.hold(0.028); }
  }
  chips(o, x, z, n) {
    const colors = o.k === 'bale' ? HAY : o.k === 'fence' ? WOOD : o.k === 'stone' ? ROCK : o.k === 'bush' ? LEAF : MUD;
    this.G.fx.burst(x, 0.64, z, { n: this.bits(n), r: 0.45, colors, shape: o.k === 'bush' ? SH.leaf : SH.shard, speed: [2, 7], up: [2, 8], size: [0.12, 0.34], g: 20, life: [0.31, 0.65] });
  }
  shatter(o, a) {
    const j = this.ob.indexOf(o); if (j < 0) return; this.ob.splice(j, 1);
    if (o.warn) o.warn.cancelled = true;
    const { G } = this; this.chips(o, o.x, o.z, 9);
    if (o.k !== 'clod' && this.thump <= 0) {
      this.thump = G.view.gfx.tier === 'low' ? 0.13 : 0.055;
      G.debris.cut(G.arch.get(o.k), this.m(o.x, 0, o.z, o.s, o.a).clone(), { x: o.x, y: MID[o.k] * o.s, z: o.z }, { x: 0.3 * sin(a), y: 1, z: 0.3 * cos(a) }, { dir: a, power: 1.3, life: 0.66 });
      G.audio.play(o.k === 'fence' ? 'cutwood' : o.k === 'stone' ? 'crumble' : 'grass', { v: 0.8, i: 0 });
    }
  }
  slash(x, z, a0, a1, len) {
    let n = 0;
    for (let j = this.ob.length - 1; j >= 0; j--) {
      const o = this.ob[j], dx = o.x - x, dz = o.z - z, d = hypot(dx, dz);
      if (o.bait || o.k === 'stone' || o.k === 'clod' || d > len + o.r) continue;
      if (abs(wrapAng(atan2(dx, dz) - (a0 + a1) / 2)) > abs(a1 - a0) / 2 + atan2(o.r, d)) continue;
      this.shatter(o, a1); n++;
    }
    if (n) { this.G.hold(0.018); this.G.view.shake(0.09); }
  }
  hits(dt, dz, live) {
    const { G } = this, H = G.hero, b = this.boss, st = H.st; this.thump -= dt;
    if (!live || this.fin || H.dead) return;
    for (let j = this.ob.length - 1; j >= 0; j--) {
      const o = this.ob[j];
      if (o.bait) { if (!G.foes.L.includes(this.giver) || this.giver.bale !== o) this.shatter(o, 0); continue; }
      if (o.k === 'clod') {
        const k = min(1, (o.t += dt) / o.T);
        o.x = o.x0 + (o.tx - o.x0) * k; o.z = o.z0 + (o.tz - o.z0) * k; o.y = (1 - k) * 1.2 + 3.1 * 4 * k * (1 - k);
        if (k >= 1) { this.shatter(o, 0); G.audio.play('thud', { vol: 0.8 }); G.fx.ring(o.x, o.z, 1.45, { color: 0xffdfa1, life: 0.24 }); if (hypot(H.x - o.x, H.z - o.z) < 1.42) H.hit(0, null); }
        continue;
      }
      o.z += dz + (o.v ?? 0) * dt;
      if (o.v) { o.x = damp(o.x, o.tx, 4, dt); o.roll += (this.v + o.v) * dt / (0.66 * o.s); }
      if (o.z > 11) { this.ob.splice(j, 1); continue; }
      const dx = o.x - H.x, ez = o.z - H.z, d = hypot(dx, ez);
      if (this.riding && d < 3 || H.co && d < 1.8 || (b.st === 'dash' || b.st === 'rest') && hypot(o.x - b.X, o.z - b.Z) < 2.6) { this.shatter(o, PI); continue; }
      if (st && o.k !== 'stone') {
        const al = dx * sin(st.ang) + ez * cos(st.ang);
        if (al > -0.6 && al < H.len && abs(dx * cos(st.ang) - ez * sin(st.ang)) < o.r + 0.46) { this.shatter(o, st.ang); continue; }
      }
      if (d < o.r + 0.42 && H.y < 0.9) {
        if (o.k !== 'stone') this.shatter(o, PI);
        if (H.hit(0, null)) { G.stat.crash++; this.v *= 0.68; G.audio.play('thud', { vol: 1 }); if (o.k === 'stone') H.vx = (dx > 0 ? -1 : 1) * 9; }
      }
    }
    // 先让剑头读到这一帧的按键，再判撞。撞上时只在身前刹住，别跑到右下角的按键底下。
    if (b.st === 'dash' && hypot(H.x - b.X, H.z - b.Z) < 2.22 && !(H.hd.busy && !H.hd.sent)) {
      if (this.riding) this.ram(); else H.hit(b.dir, null, 2);
      this.brake();
    }
  }
  // ———— 追、冲、翻 ————
  go(st) { this.boss.st = st; this.boss.t = 0; }
  charge() {
    const { G, boss: b } = this, H = G.hero;
    this.go('aim'); b.dir = atan2(H.x - b.X, H.z - b.Z); b.wind = this.again ? 0.7 : 1.02;
    b.w = G.fx.warn('line', b.X, b.Z, { len: hypot(b.X - H.x, b.Z - H.z) + 3.2, half: 2.13, ang: b.dir, life: b.wind + 0.03 });
    G.audio.play('charge'); G.audio.play('boss_growl', { i: 2 }); b.anger = this.strikes = 0;
  }
  /** 冲速每秒十八米，出手到顶到鼻子有五米多。只认冲起来的那一拍，红线刚亮就挑会落空 */
  canFlip(a, x, z) {
    const b = this.boss, dx = b.X - x, dz = b.Z - z;
    return b.st === 'dash' && hypot(dx, dz) <= 6.8 && dx * sin(a) + dz * cos(a) > 0.22 * hypot(dx, dz);
  }
  flip(n) {
    const { G, boss: b } = this, H = G.hero; this.go('flip'); G.stat.flips++;
    b.x0 = b.X; b.z0 = b.Z; b.tx = clamp(H.x - 2.5 * sin(b.dir), -6.6, 6.6); b.tz = H.z - 4.1; b.force = 32 + n * 3;
    G.slow(0.42, 0.28); G.audio.play('hero_yay'); G.audio.play('leap', { dur: 0.52 }); G.fx.stars(b.X, 1.3, b.Z, this.bits(15));
  }
  brake() {
    const { G, boss: b } = this; this.go('brake'); b.sq = 0.76; G.fx.dust(b.X, 0.25, b.Z, this.bits(9), 1.6); G.audio.play('thud', { vol: 1 }); G.view.shake(0.24);
  }
  back() {
    const b = this.boss; this.again = this.sec === 2 && !this.again;
    b.close = b.anger = this.strikes = 0; this.next = 0.1; this.go('back');
  }
  king(dt) {
    const { G, boss: b, sec } = this, H = G.hero, s = LAP[sec]; b.t += dt; this.age += dt;
    b.trip = max(0, b.trip - dt * 3.3); b.kick = max(0, b.kick - dt * 3.8);
    const home = H.z - 9.95 + b.close, run = b.st === 'run', back = b.st === 'back';
    if (run || back) {
      const lane = clamp(H.x * 0.62 + sin(this.t * (0.98 + sec * 0.21)) * (3.25 + sec * 0.4), H.x - 4.9, H.x + 4.9);
      b.X = damp(b.X, clamp(lane, -6, 6), back ? 4 : 2.6, dt);
      b.Z = damp(b.Z, this.riding && this.power ? H.z - 2.3 : min(H.z - 7.6, home + 1.25 * b.trip), back ? 4.7 : 3.7, dt);
      b.a += wrapAng(PI + sin(this.t * 1.5) * 0.48 - b.a) * min(1, dt * 13);
      if (back) {
        b.spin = damp(b.spin, 0, 9, dt); b.y = sin(min(1, b.t / 0.45) * PI) * 1.3;
        if (b.t > 0.72) { b.spin = 0; if (this.again && !this.riding) this.charge(); else this.go('run'); }
        return;
      }
      b.close = max(0, b.close - dt * 0.26);
      if (this.riding && hypot(b.X - H.x, b.Z - H.z) < 3.6) this.ram();
      const mad = sec && (this.strikes >= (sec === 1 ? 4 : 3) || b.anger >= 110 || b.t > (sec === 1 ? 9 : 6.6));
      if (mad && !this.riding && b.t > 2.75 && this.next < 0.21 && b.trip < 0.25) { this.charge(); return; }
      this.next -= dt;
      if (this.next <= 0 && (this.readyAt || this.age > 3.4)) { this.waveAt(); this.next = s.beat * rand(0.9, 1.1); }
    } else if (b.st === 'aim') {
      b.a += wrapAng(b.dir - b.a) * min(1, dt * 15); b.sq = 0.83 + 0.065 * sin(b.t * 35);
      if (b.t >= b.wind) { b.w.cancelled = true; this.go('dash'); b.a = b.dir; G.audio.play('voice', { k: 'boar', do: 'use' }); G.audio.play('dash'); G.view.shake(0.22); }
    } else if (b.st === 'dash') {
      b.X += sin(b.dir) * 18 * dt; b.Z += cos(b.dir) * 18 * dt;
      if (b.Z > H.z + 2.1 || b.t > 0.88 || abs(b.X) > 8) this.brake();
    } else if (b.st === 'brake') {
      if (b.t > 0.32) this.back();
    } else if (b.st === 'flip') {
      const k = min(1, b.t / 0.69); b.X = b.x0 + (b.tx - b.x0) * k; b.Z = b.z0 + (b.tz - b.z0) * k;
      b.spin = PI * ease.outQuad(k); b.y = 4 * k * (1 - k) * 4.35;
      if (k >= 1) {
        this.go('rest'); b.dmg(b.force / 2, true); b.sq = 0.59;
        G.fx.ring(b.X, b.Z, 5.8, { color: GOLD, life: 0.4, width: 0.25 }); G.fx.ring(b.X, b.Z, 4, { life: 0.27 });
        G.fx.stamp(SH.crack, b.X, 0.07, b.Z, { size: 3.5, life: 1, color: 0xab6637 }); G.fx.dust(b.X, 0.3, b.Z, this.bits(14), 2.1);
        G.view.zoomPunch(0.05); G.audio.play('boss_fist', { i: 1 }); G.audio.play('thud', { vol: 1 });
        for (const f of G.foes.L) {
          if (hypot(f.x - b.X, f.z - b.Z) > 5) continue;
          G.foes.drop(f); f.hp = min(f.hp, G.foes.low(f)); f.dz = 3.35; G.foes.fling(f, atan2(f.x - b.X, f.z - b.Z), 2.6, true);
        }
      }
    } else if (b.st === 'rest' && b.t > 3.28) this.back();
  }
  stage() {
    const { G, boss: b } = this;
    if (b.w) b.w.cancelled = true;
    this.sec++; this.wave = this.strikes = 0; this.again = false; b.anger = b.close = 0; this.next = 0.12;
    this.go('back'); G.audio.play('boss_growl', { i: 3 }); G.view.shake(0.32); G.view.zoomPunch(0.05);
    G.fx.stars(b.X, 2, b.Z, this.bits(14)); G.audio.music(this.song = 'boss');
    if (this.sec === 2) { G.view.mood('gold', 2.2); this.say('最后一段，它会连冲两次'); }
    else this.say('它要掉头了，冲到跟前再<b>挑</b>');
  }
  // ———— 放掉整串骑上去。一次冲锋只顶大王一下，还能自己左右拐去撞下一排 ————
  get riding() { return this.mt > 0; }
  guard() { return this.riding || !this.boss.hp; }
  drive(dt, i, H) {
    // 连点放，坐上猪之后那一下不再报空剑。
    if (this.riding && !H.pax.length && i.ult) { i.ult = false; H.ubuf = 0; }
  }
  ult() {
    const { G } = this, H = G.hero, all = H.pax.length, n = H.pax.reduce((a, p) => a + (p.k === 'boar'), 0);
    if (!n) return false;
    H.hd.quit(); H.pax.length = 0; H.sw = H.st = G.play.swing = null; H.cd = H.buf = H.cool = 0;
    G.stat.ult = max(G.stat.ult, all); G.stat.ults++; G.stat.rides++; G.game.did('ult'); G.hud.sword();
    this.mt = 2.75 + 0.24 * all; this.boost = this.mt; this.power = 14 + all * 3.2; this.pop = 0;
    this.mount = { k: 'boar', a: PI, x: H.x, y: 0, z: H.z, s: 0.1, sq: 1 }; H.extra = [this.mount]; H.inv = 0.35;
    G.audio.play('hero_big'); G.audio.play('charge'); G.audio.play('voice', { k: 'boar', do: 'use' });
    G.slow(0.45, 0.14); G.view.zoomPunch(0.075); G.fx.ring(H.x, H.z, 4.8, { color: SKY, life: 0.38 }); this.seen.clear(); return true;
  }
  ram() {
    if (!this.power) return;
    const { G, boss: b } = this; b.dmg(this.power, true); this.power = 0; b.trip = 1;
    G.fx.hit(b.X, 1.2, b.Z, PI, GOLD, 4); G.audio.play('thud', { vol: 1 }); G.view.zoomPunch(0.05);
  }
  ride(dt) {
    const { G, mount: e } = this, H = G.hero;
    if ((this.mt -= dt) <= 0 || H.co) { this.off(); return; }
    this.pop = min(1, this.pop + dt * 5); e.s = 1.87 * ease.outBack(this.pop); e.y = abs(sin(this.t * 17)) * 0.18;
    e.x = H.x; e.z = H.z; e.a = PI + clamp(-H.vx * 0.05, -0.4, 0.4); e.rx = sin(this.t * 17) * 0.09;
    H.board = H.fly = true; H.y = e.s * 0.82 + e.y;
    if (G.foes.blast(H.x, H.z - 0.6, 2.3, 1.5, { flat: true, seen: this.seen })) { G.view.shake(0.12); G.audio.play('slice', { n: 3 }); }
  }
  off() {
    const { G } = this, H = G.hero;
    this.mt = this.boost = 0; this.mount = null; this.seen.clear(); H.board = H.fly = false; H.y = 0; H.extra.length = 0; H.inv = max(H.inv, 0.54);
    G.fx.pop(H.x, 1, H.z, SKY, 1.25); G.audio.play('plop', { n: 2 });
  }
  update(dt) {
    const { G, boss: b } = this, H = G.hero, F = G.foes;
    if (H.dead) return;
    if (b.hp <= 0) { this.finale(); return; }
    if (b.st === 'run' && this.sec < 2 && b.hp <= LAP[2].hp + (this.sec ? 0 : LAP[1].hp)) this.stage();
    F.max = b.st === 'aim' || b.st === 'dash' ? 0 : 1 + this.sec;
    for (let j = F.L.length - 1; j >= 0; j--) {
      const f = F.L[j];
      f.age = (f.age ?? 0) + dt;
      if (f.z > H.z + 6 || f.age > 11 && f.st !== 'air') F.gone(f);
    }
    this.refill(dt); this.king(dt);
  }
  tick(dt) {
    const { G } = this, H = G.hero, i = G.inp;
    // 翻过去时一起刹车，让裂纹和倒在地上的大王贴在一块。
    const down = this.boss.st === 'rest', up = this.boss.st === 'flip';
    this.stop = this.fin || down || up;
    if (down) this.v = 0;
    else if (up) this.v = damp(this.v, 0, 4, dt);
    super.tick(dt);
    if (this.fin || H.dead || G.game.state !== 'play') return;
    // 同一刺可能一帧穿过好几只，剑尖始终留在最后一格。
    if (H.pax.length > H.cap) {
      const extra = H.pax.length - H.cap;
      H.pax.splice(H.cap - (H.front ? 1 : 0), extra); G.stat.skewer -= extra; G.stat.max = metres(H.want);
      if (H.st) H.st.n -= extra;
      G.hud.sword();
    }
    if (H.st && H.full && !H.st.full) H.st.stop = true;
    if (this.riding) this.ride(dt);
    H.trek = !down;
    this.flight(dt);
    // 连着往前挑也要留出看预警的距离。没推杆时让脚步慢慢回到跑道中段。
    if (!H.co && !H.st && !H.hd.busy) {
      if (abs(i.z) < 0.2 && this.boss.st === 'run') H.z = damp(H.z, 1.4, 1.7, dt);
      if (!H.sw && hypot(i.x, i.z) < 0.25) H.a += wrapAng(PI - H.a) * min(1, dt * 9);
    }
    const b = this.boss;
    if (b.st === 'rest') {
      const dx = H.x - b.X, dz = H.z - b.Z, d = hypot(dx, dz);
      if (d < 2.52) { H.x = b.X + (d ? dx / d : 0) * 2.52; H.z = b.Z + (d ? dz / d : 1) * 2.52; G.world.clamp(H, 0.42); }
    }
  }
  spray(dt, live) {
    if (!live || this.stop) return;
    const { G, boss: b } = this, H = G.hero, k = dt * (G.view.gfx.tier === 'low' ? 0.5 : 1);
    if (Math.random() < k * (this.riding ? 40 : 9)) G.fx.dust(H.x, 0.13, H.z + 0.45, 1, 0.4, 0xf4e2b8);
    if ((b.st === 'run' || b.st === 'dash' || b.st === 'aim') && Math.random() < k * (b.st === 'run' ? 14 : 36)) G.fx.dust(b.X + rand(-1, 1), 0.2, b.Z - cos(b.a) * 1.4, 1, 0.6, 0xf4e2b8);
  }
  // ———— 收尾。脚踩在地上，贴地冲到肚皮底下，把大王从近景一直送到远处的星光里 ————
  finale() {
    const { G, boss: b } = this, H = G.hero, B = H.B;
    this.clean(); this.last = this.t; this.fin = this.stop = G.game.quiet = true; G.hud.goal(''); G.foes.rout(); G.foes.drops.length = 0;
    H.sw = H.st = G.play.swing = null; H.vx = H.vz = H.buf = H.ubuf = H.uc = 0; H.inv = 99; H.busy = true;
    if (!H.front) { H.hd = H.hds.boar; H.hd.reset(); H.pax = H.pax.slice(0, 7); H.pax.push({ k: 'boar', head: true, u: 2, ph: 1, wob: 1, born: G.t }); G.hud.sword(); }
    this.go('last'); G.audio.play('boss_growl', { i: 3 }); G.audio.play('hero_big'); G.slow(0.45, 0.36);
    H.co = this.finish(H, B, b);
  }
  *finish(H, B, b) {
    const { G } = this, x0 = H.x, z0 = H.z, bx = b.X, bz = b.Z, h = b.y, spin = b.spin, a = PI - 0.22;
    const x = clamp((H.x + b.X) / 2, -3.4, 3.4), z = -5.2; this.center = x;
    yield* H.wait(0.47, (k) => {
      const q = smooth(k); b.X = bx + (x - bx) * q; b.Z = bz + (z - bz) * q; b.spin = spin * (1 - q); b.y = h * (1 - q); b.a = 0;
      H.x = x0 + (x - 1.5 - x0) * q; H.z = z0 + (2 - z0) * q; H.a = a; B.a = a + 0.38; B.y = 0.68; B.tilt = 0.2 / H.len; H.sq = 1 - q * 0.3; H.hd.sq = 0.68;
    });
    G.audio.play('dash'); G.audio.play('swing', { len: 18 }); H.trail.clear();
    yield* H.wait(0.13, (k) => { H.z = 2 - 2.9 * k; H.x = x - 1.5 + 0.6 * k; B.a = a + 0.38 * (1 - k); b.sq = 1 - 0.32 * k; });
    this.go('star'); this.crown = { x, y: 3.4, z, a: 0, tilt: 0 };
    G.hold(0.14); G.slow(0.34, 0.48); G.hud.flash(); G.view.shake(0.7); G.view.zoomPunch(0.1);
    G.audio.play('explode'); G.audio.play('hero_yay'); G.audio.play('voice', { k: 'boar', do: 'use' });
    G.fx.ring(x, z, 8.4, { color: GOLD, life: 0.56 }); G.fx.ring(x, z, 5, { life: 0.4 });
    G.fx.burst(x, 1, z, { n: this.bits(34), r: 1.8, colors: [WHITE, GOLD, SKY], shape: SH.streak, speed: [4, 14], up: [5, 15], size: [0.2, 0.48], life: [0.35, 0.75], g: 15 });
    H.hd.sq = 1.35; H.sq = 1.18;
    const w = this.crown;
    yield* H.wait(1.55, (k) => {
      const u = min(1, k * 1.45), v = min(1, k * 1.26);
      if (k < 0.12) lift(H, -1.56 * ease.outQuad(k / 0.12), a - k * 3, true);
      else { B.tilt = damp(B.tilt, 0, 5, 0.016); B.a = damp(B.a, a + 0.58, 6, 0.016); }
      b.X = x + 3.35 * u; b.Z = z - 17 * u; b.y = 6.1 * ease.outQuad(u); b.spin = u * 14; b.size = 3 * (1 - 0.97 * u ** 1.4);
      w.y = 3.4 * (1 - v) + 4 * v * (1 - v) * 3.1 + (v === 1 ? abs(sin((k - 1 / 1.26) * PI * 9.7)) * (1 - k) * 3.6 : 0);
      w.z = z + (H.z - z - 1) * v; w.x = x + 1.15 * v - 1.85 * sin(PI * v); w.a = v * PI * 4; w.tilt = v * PI * 2;
      if (u < 1) {
        if (Math.random() < this.bits(40) * 0.016) G.fx.stars(b.X, b.y + 0.6, b.Z, 1, GOLD);
      } else if (!b.gone) {
        b.gone = true; b.on = false; this.star = { x: b.X, y: b.y, z: b.Z, born: this.t };
        G.fx.stamp(SH.flash, b.X, b.y, b.Z, { size: 3.3, life: 0.28, color: GOLD }); G.fx.stars(b.X, b.y, b.Z, this.bits(16), GOLD); G.audio.play('blip', { n: 16 });
      }
    });
    w.y = w.tilt = B.tilt = 0; B.y = 0.8; H.busy = false; G.game.quiet = false; G.game.cheer();
  }
  // ———— 画 ————
  sight(hd, a) {
    const { G, boss: b } = this, H = G.hero, A = G.arch.get('raceArrow').dyn;
    const flip = b.st === 'dash' && this.canFlip(a, H.x, H.z), col = flip || hd.n >= 3 ? YELLOW : BLUE;
    const N = this.bits(10);
    for (let i = 0; i <= N; i++) {
      const q = a + (i * 2 / N - 1) * hd.half, r = hd.reach * (1 + 0.15 * cos(q - a)), s = i === 0 || i === N ? 0.72 : 0.5;
      A.push(this.m(H.x + r * sin(q), 0.11, H.z + r * cos(q), s, q), null, 0, col);
    }
    if (b.st === 'aim' || b.st === 'rest' || b.st === 'flip') return;
    const r = (hd.lock ? 2.62 : 1.54) + sin(this.t * 10) * 0.13;
    for (let i = 0; i < 4; i++) {
      const q = i * PI / 2 + 0.68;
      A.push(this.m(hd.tx + sin(q) * r, 0.13, hd.tz + cos(q) * r, flip ? 1.55 : 1, q + PI), null, 0, hd.precise ? YELLOW : BLUE);
    }
  }
  draw(dt) {
    const { G, boss: b, t } = this, A = G.arch, len = LEN * this.ch.length, off = this.d % len;
    for (const c of this.ch) {
      const z = (off - c.i * LEN + 3 * len - 26 - LEN) % len + 26 + LEN - len;
      c.m.position.z = z;
      for (const o of c.L) if (z + o.z < 14 && z + o.z > -46) A.get(o.k).dyn.push(this.m(o.x, o.y, z + o.z, o.s, o.a), null, 0);
    }
    for (const o of this.ob) {
      if (o.k === 'clod') A.get(o.k).dyn.push(this.m(o.x, o.y, o.z, o.s, o.t * 8), null, 0);
      else if (o.v) A.get(o.k).dyn.push(tumble(o.x, 0.12 * abs(sin(o.roll * 2)), o.z, o.s, 0.65, 0, o.roll), null, 0);
      else A.get(o.k).dyn.push(this.m(o.x, 0, o.z, o.s, o.a), null, 0);
    }
    for (const p of this.air) {
      const k = p.t / p.T, u = 4 * k * (1 - k), L = p.L;
      for (let j = 0; j < L.length; j++) {
        const o = L[j], s = o.s ?? o.K.s, side = (j % 2 ? -1 : 1) * (0.44 + (j % 5) * 0.32);
        const x = o.x + (p.x - o.x) * k + u * side, z = o.z + (p.z - o.z) * k, y = (o.y ?? 0) * (1 - k) + u * (2.6 + p.n * 0.16 + (j % 3) * 0.65);
        A.get(o.k).dyn.push(tumble(x, y, z, s, MID[o.k], o.a + side * k, -k * PI * 2, side * k), null, 0.28 * (1 - k));
        if (dt > 0 && j < this.bits(6) && Math.random() < dt * 22) G.fx.stamp(SH.slash, x, y + 0.45, z + 0.35, { size: 1.2, life: 0.12, w: 0.09, color: p.big ? GOLD : SKY, dir: [sin(p.a), 1.4 - k * 2.8, cos(p.a)] });
      }
    }
    if (!b.gone) {
      const run = b.st === 'run' || b.st === 'dash', g = run ? abs(sin(t * 15)) * 0.26 : 0, s = b.size ?? 3;
      const rx = (run ? 0.085 * sin(t * 15) : 0) + b.kick * 0.27 - b.trip * 0.23, rz = b.spin + b.trip * sin(b.trip * 6) * 0.32 + (b.st === 'rest' ? 0.08 * sin(t * 10) : 0);
      body.copy(tumble(b.X, b.y + g, b.Z, s, 0.67, b.a, rx, rz, b.sq));
      A.get('boar').dyn.push(body, null, max(b.fl * 0.72, b.st === 'aim' ? 0.18 + 0.14 * sin(t * 32) : 0));
      if (!this.crown) {
        if (b.spin > PI * 0.54) A.get('crown').dyn.push(this.m(b.X + 2.1, b.y + 0.28, b.Z, 1.72, t, 1, 0, -0.58), null, 0);
        else A.get('crown').dyn.push(body.multiply(put(0, 1.13, 0.32, 0, 0.63, 0.63, 0.63)), null, 0);
      }
      if (b.st === 'rest') G.foes.stars(b.X, 4.45, b.Z, 2.25, 0);
      if (b.y > 0.6 && dt > 0 && !this.fin) G.fx.spot(b.X, b.Z, 2.15, { color: 0x372955, life: 0.05, alpha: 0.3 });
    }
    const w = this.crown;
    if (w) A.get('crown').dyn.push(tumble(w.x, w.y, w.z, 2.1, 0.35, w.a, w.tilt), null, 0);
    if (this.star) {
      const p = this.star, d = t - p.born, s = min(1, d * 14) * max(0, 1.35 - d * 1.1);
      if (s) A.get('raceStar').dyn.push(this.m(p.x, p.y, p.z, s, 0, 1, -0.6, sin(d * 13) * 0.24), null, 0.25);
    }
  }
  cam(asp, tan) {
    const H = this.G.hero, b = this.boss, ph = asp < 1, wide = ph ? 19.25 : 21.5;
    // 红线锁住后大王站定。玩家反向跑时拉开取景，王冠别钻进血条里。
    const far = b ? max(1, (H.z - b.Z) / 10.3, ph ? abs(H.x - b.X) / 9.6 : 1) : 1;
    const near = b?.st === 'rest' || b?.st === 'brake', D = far * max(near ? 27.5 : 35, wide / (2 * tan * asp));
    const x = H.x * (ph ? 0.68 : 0.47) + (b?.X ?? 0) * 0.24, z = H.z - far * (ph ? 2.75 : near ? 3.4 : 6.68);
    if (this.fin) {
      const u = smooth(min(1, (this.t - this.last) / 0.84));
      return { x: this.center ?? x, z: -6, D: max(34, 13.7 / (2 * tan * asp)), pitch: ph ? 0.93 - u * 0.62 : 0.78 - u * 0.56, k: 6 };
    }
    return { x, z, D, k: 6.8, pitch: ph ? 0.93 : 0.78 };
  }
  meter() {
    if (this.fin) return null;
    const b = this.boss, coin = this.riding ? '骑 ' + ceil(this.mt) + ' 秒' : this.t < this.showUntil ? '挑 ' + this.total + ' 样' : (this.sec + 1) + '/3';
    return { k: b.hp / b.max, n: '猪大王', img: 'boar', red: true, coin, ci: 'boar' };
  }
  goal(t) {
    const { G, boss: b } = this, H = G.hero, F = G.foes;
    if (this.t < this.mum || this.riding || H.dead) return '';
    if (!H.front) {
      // 挨打掉在身后的野猪正好落在竖屏提示条下，先让出位置给它和刺的白线。
      if (t && innerWidth < innerHeight && F.L.some((f) => f.k === 'boar' && f.z > H.z + 0.6 && F.ripe(f))) return '';
      if (F.L.some((f) => f.k === 'boar' && F.ripe(f))) return t ? '点<b>刺</b>，把野猪串上剑' : '对准野猪，按空格<b>刺</b>';
      return this.age < 1 ? '野猪来了，准备<b>刺</b>' : '';
    }
    if (b.st === 'aim' || b.st === 'dash') return t ? '冲到跟前，点<b>挑</b>' : '冲到跟前，按 Q <b>挑</b>';
    if (b.st === 'rest') return t ? '按住<b>斩</b>，伤害翻倍' : '按住左键<b>斩</b>，伤害翻倍';
    if (!G.stat.returns && !this.sec) return t ? '草垛到跟前，点<b>挑</b>砸回去' : '瞄准猪大王，按 Q <b>挑</b>回去';
    if (!this.sec && G.stat.skewer < 3 && F.L.some((f) => f.K.small && F.ripe(f))) return t ? '<b>刺</b>上果冻，<b>挑</b>得更远' : '空格<b>刺</b>上果冻，<b>挑</b>得更远';
    if (this.sec === 2 && H.pax.length < 4 && this.ob.some((o) => o.k === 'stone' && o.z < H.z)) return '再串到四只，就能<b>挑</b>石头';
    if (H.full && !this.hint) this.hint = this.t;
    if (this.hint && this.t - this.hint < 2.4) return t ? '点<b>放</b>，骑野猪冲' : '按 E <b>放</b>，骑野猪冲';
    return '';
  }
  info() { const { G, boss: b } = this; return [this.sec, b.st, ceil(b.hp), G.stat.scoop, G.stat.flips, G.stat.returns, G.hero.pax.length]; }
  ready() { return false; }
  // ———— 自动试玩。普通打法看见东西到剑尖才按，熟手会等后排、补刺、留挑接冲锋 ————
  bot(act, skill) {
    const { G, boss: b } = this, H = G.hero, hd = H.hds.boar, F = G.foes, i = G.inp;
    const hard = skill >= 2, weak = skill < 1, a = atan2(b.X - H.x, b.Z - H.z), d = hypot(b.X - H.x, b.Z - H.z);
    act.slash = act.stab = act.skill = act.ult = i.stab = i.ult = false; act.x = act.z = 0; act.aim = a;
    if (H.dead || H.co || H.st || hd.busy || this.fin) return;
    // 看清一拨再动手。新手反应慢些，容易错过迎面冲锋，也常把刚串的野猪放掉。
    if (this.t < this.think) { act.slash = this.cutting; act.x = this.steer; return; }
    this.think = this.t + (hard ? rand(0.065, 0.11) : weak ? rand(0.31, 0.43) : rand(0.15, 0.24));
    this.cutting = false; this.steer = 0;
    const aim = (x, z) => { act.aim = atan2(x - H.x, z - H.z); if (i.mode === 'mouse') i.at = { x, z }; };
    const stab = () => { act.stab = i.stab = true; };
    if (this.riding) { act.x = this.steer = clamp(b.X - H.x, -1, 1); return; }
    if (!H.front) {
      const f = F.L.find((f) => f.k === 'boar' && F.ripe(f));
      if (f) {
        if (weak && !G.stat.retries && H.ow > 0.5) { this.think += 1.95; act.slash = this.cutting = true; return; }
        aim(f.x, f.z); const r = hypot(f.x - H.x, f.z - H.z);
        if (r > H.len + 3) { act.x = sin(act.aim); act.z = cos(act.aim); }
        else if (H.cd <= 0 && (!f.roll || f.t > (weak ? 0.46 : 0.25))) stab();
      } else act.slash = F.L.some((f) => f.st !== 'ram' && f.d < H.len);
      return;
    }
    aim(b.X, b.Z);
    if (this.noSkill) { act.z = -1; act.x = this.steer = clamp((b.X - H.x) * 0.35, -0.6, 0.6); act.slash = this.cutting = true; if (H.cd <= 0 && (d < H.len + 5.3 || F.L.some((f) => F.ripe(f)))) stab(); return; }
    if (b.st === 'rest') {
      if (d > H.len + 1) { act.x = sin(a); act.z = cos(a); }
      act.slash = this.cutting = true; if (H.cd <= 0 && !H.sw) stab(); return;
    }
    if (b.st === 'aim' || b.st === 'dash') {
      if (b.st === 'dash' && d < (hard ? 6.8 : weak ? 5.1 : 6.65) && hd.cool <= 0) act.skill = true;
      return;
    }
    if (b.st !== 'run') return;
    if (!hard && H.pax.length >= (weak ? 4 : 8) && !G.stat.rides) { act.ult = i.ult = true; return; }
    const q = !H.full && H.cd <= 0 && H.aimStab(a, PI);
    if (q && q.hit.size && (hard || q.hit.size >= (weak ? (G.stat.retries || this.sec === 2 ? 3 : 5) : 2))) { act.aim = q.ang; stab(); return; }
    let n = 0, close = 99;
    for (const o of this.ob) if (hd.inside(o, a, H.x, H.z)) { n++; close = min(close, hypot(o.x - H.x, o.z - H.z)); }
    for (const f of F.L) if (hd.inside(f, a, H.x, H.z)) { n++; close = min(close, hypot(f.x - H.x, f.z - H.z)); }
    if (n && hd.cool <= 0 && close < (weak ? 3.95 : hard ? min(4.3, hd.reach - 0.35) : 4.55)) { act.skill = true; return; }
    if (close < 2.3 && hd.cool > 0.15) act.slash = this.cutting = true;
    if (this.sec === 2 && hd.n < 3 && this.ob.some((o) => o.k === 'stone' && abs(o.x - H.x) < 1.55 && H.z - o.z < 6 && o.z < H.z)) act.x = this.steer = H.x > 0 ? -1 : 1;
  }
}
