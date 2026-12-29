// 门神只管两只手。被刺走的那只认剑上那一格，挨打掉了、放出去、换段都不会凭空多长一只。
import * as THREE from 'three';
import { clamp, damp, ease, rand, smooth, wrapAng } from '../../engine/util.js';
import { merge, rbox, sph, tor } from '../../engine/geo.js';
import { toonMesh, toonMat } from '../../engine/toon.js';
import { SH } from '../../engine/fx.js';
import { TEX } from '../../engine/mats.js';
import { guardHead, EYES, pupilGeo, guardGeo, fistGeo } from '../../models.js';
import { KIND } from '../foes.js';
const { sin, cos, hypot, atan2, PI, abs, min, max } = Math;
const HP = 565, SIDE = 14.5, GOLD = 0xffda43, SKY = 0x63ecff, MINT = 0xbafa63;
const COLOR = { boar: SKY, frog: MINT, fire: 0xffa332, throw: GOLD, cut: 0xcab4ff, ride: SKY, leap: MINT, wall: 0xffa332, whirl: 0xcab4ff };
const DMG = { boar: 31, frog: 28, fire: 24, throw: 41, cut: 23, ride: 39, leap: 38, wall: 32, whirl: 21 };
const SLOTS = [[-2.36, 1.07, 1.54, 1.2], [2.36, 1.07, 1.54, 1.2], [0, 0.55, 2.56, 1.24]];
const ready = (f) => f.st === 'idle' && !f.smoke;
const raised = (f) => f.st === 'raise' || f.st === 'lock';
const rest = (f) => f.st === 'stuck';
const angle = (h, x, z) => atan2(x - h.x, z - h.z);
const cross = (a, lo, hi, pad) => abs(wrapAng(a - (lo + hi) / 2)) < pad + (hi - lo) / 2;
class Hand {
  constructor(side, Z) {
    Object.assign(this, { side, x: side * 5.7, y: 1.2, z: Z + 1, k: 'fist', K: KIND.fist, hp: 1, smoke: 0, st: 'idle', t: 0, scale: 1, fl: 0, rx: 0, rz: 0 });
  }
  get X() { return this.x; }
  get Z() { return this.z; }
  get on() { return raised(this) && this.t >= 0 && this.y > 2; }
  flash() { return false; }
  set(st) {
    if (this.warn) this.warn.cancelled = true;
    this.warn = null; this.st = st; this.t = 0; this.x0 = this.x; this.z0 = this.z; this.y0 = this.y;
  }
}
export class Keeper {
  constructor(m, Z) {
    const G = this.G = m.G; this.m = m; this.X = 0; this.Z = Z; this.r = 2.45; this.max = this.hp = HP * 3;
    this.phase = 0; this.on = false; this.st = 'sleep'; this.y = 1.6;
    this.fists = [-1, 1].map(s => new Hand(s, Z));
    this.body = new Idol(G, Z);
    this.reset(0);
  }
  reset(p) {
    this.clearBreath();
    this.phase = p; this.hp = (3 - p) * HP; this.arm = 3; this.st = this.on ? 'idle' : 'sleep';
    this.wait = 0.38; this.first = !p; this.plan = this.n = this.nudge = this.since = this.need = 0;
    this.stun = this.fall = this.recoil = this.jolt = this.blink = this.sneeze = this.strain = this.numb = this.hot = 0;
    this.last = this.answer = ''; this.repeat = this.shield = this.wall = 0;
    for (const f of this.fists) { f.set('idle'); f.smoke = f.fl = f.rx = f.rz = 0; f.scale = 1; f.first = f.big = f.pair = false; f.p = null; f.x = f.side * 5.7; f.y = 1.2; f.z = this.Z + 1; }
  }
  dispose() { this.clearBreath(); for (const f of this.fists) f.set('idle'); this.body.dispose(); }
  flash() { return false; }
  stabs() { return this.on || this.m.end ? this.fists.filter(rest) : []; }
  marks() { return this.on ? [{ x: 0, z: this.Z + 1, w: 6 }] : []; }
  near(h, len) { return this.on && hypot(h.x, h.z - this.Z) < len + this.r ? angle(h, 0, this.Z) : null; }
  slash(h, lo, hi, len, s) {
    if (!this.on) return false;
    let hit = false;
    for (const f of this.fists) {
      if (!rest(f) || abs(wrapAng(s.d - angle(h, f.x, f.z))) > 0.93 || s.hit.has(f) || hypot(f.x - h.x, f.z - h.z) > len + 1.45 || !cross(angle(h, f.x, f.z), lo, hi, 0.5)) continue;
      s.hit.add(f); f.fl = 1; hit = true; f.cuts++;
      this.G.fx.hit(f.x, 1.3, f.z, s.d, GOLD, f.cuts); this.G.audio.play('slice', { n: f.cuts });
      // 连斩时另一只手仍会出招。第六刀震开身边的小怪，留出冲到下巴前的半拍。
      if (f.cuts >= 6) { this.send(f, 'cut', h.pax.length); h.inv = max(h.inv, 0.48); this.G.foes.blast(f.x, f.z, 3.6, 0); }
    }
    if (!s.bossHit && hypot(h.x, h.z - this.Z - this.fall) <= len + this.r && cross(angle(h, 0, this.Z), lo, hi, 0.49)) {
      s.bossHit = true; this.strike((s.big ? 5.7 : 4) + h.w * 1.3, true); return true;
    }
    return hit;
  }
  stab(h, s, len) {
    if (!this.on && !this.m.end || s.stop) return;
    const u = sin(s.ang), v = cos(s.ang);
    let pair = false;
    for (const f of this.fists) if (rest(f)) {
      const dx = f.x - h.x, dz = f.z - h.z, d = dx * u + dz * v;
      if (d > -0.85 && d < len + 1.15 && abs(dx * v - dz * u) < 1.95) {
        this.take(h, s, f, d); pair = f.pair;
      }
    }
    // 两掌拍在一起就是一个目标，斜着刺中靠外的那只也能穿透另一只。
    if (pair) for (const f of this.fists) if (rest(f) && f.pair) this.take(h, s, f, len);
    if (this.on && !s.boss && hypot(h.x, h.z - this.Z - this.fall) < len + this.r && abs(wrapAng(angle(h, 0, this.Z) - s.ang)) < 0.72) {
      s.boss = true; this.strike(11 + h.w * 2.8);
    }
  }
  take(h, s, f, d) {
    f.set('held'); h.skewer(f, max(1, d), s); f.p = h.pax[h.pax.length - (h.front ? 2 : 1)];
    this.m.pierced = true; this.G.hold(0.075); this.G.audio.play('boss_break');
  }
  // 脸没垂下来时也能磨一点血。只认两次挥剑，不让一根长剑一帧催两招。
  strike(power, slash = false) {
    if (!this.on || this.need) return;
    const { G, Z } = this;
    if (this.shield && slash) { if (!--this.shield) this.shatter(); else this.spark(); return; }
    if (this.stun <= 0) {
      this.spark(); this.damage(0.22);
      if (slash && ++this.nudge >= 2) { this.nudge = 0; this.wait = 0; }
      return;
    }
    if (slash) this.m.pursued = true; this.jolt = 0.44; this.blink = 0.52; this.damage(power);
    G.fx.hit(0, 1.4, Z + 2.1, PI, GOLD, 4); G.audio.play('slice', { n: 4 }); G.view.shake(0.16);
  }
  spark() { const { G } = this; G.fx.spark(rand(-0.6, 0.6), 1.7, this.Z + 1.8, 0, GOLD, this.m.bits(8)); G.audio.play('clang', { v: 0.6 }); }
  damage(n) {
    const floor = HP * (2 - this.phase); this.hp = max(floor, this.hp - n);
    if (this.hp <= floor) this.need = this.phase + 1;
  }
  shatter() {
    const { G, Z } = this; this.shield = this.repeat = 0; this.wall = 0;
    this.m.chips(0, 2, Z + 2.7, 28, 1.8); G.fx.ring(0, Z + 2, 4.6, { color: SKY });
    G.audio.play('clang'); G.audio.play('crumble', { i: 1 }); G.view.shake(0.46); G.hold(0.08);
  }
  low(f) {
    return f.t >= 0 && (rest(f) || f.st === 'sweep' || f.st === 'close' || f.st === 'drop' ||
      (f.st === 'side' || f.st === 'clap') && f.lock || raised(f) && f.y < 2.6);
  }
  // 跟着獠牙走到脸前。手离开獠牙和蛙砸落地都用同一条回程，两只同时命中只顿一次。
  unload(path) {
    if (!path.carry) return;
    for (const f of this.fists) if (f.st === 'horn') this.send(f, 'ride', path.power, path.carry === 2);
    path.carry = 0; path.sent = true;
  }
  blast(x, z, r, power, seen) {
    const { G, Z, fists } = this, plan = this.m.cast;
    if (!this.on || this.need || !plan) return;
    if (!seen) {
      const arc = plan.leap, L = fists.filter(f => this.low(f) && hypot(x - f.x, z - f.z) < r + 1);
      for (const f of L) this.send(f, 'leap', arc.power, L.length === 2);
      G.fx.ring(x, z, r, { color: plan.wall ? 0xffdf70 : MINT, width: 0.52, life: 0.47 });
      if (hypot(x, z - Z) < r + this.r) this.strike(power * 2.5 + arc.power * 2);
      return;
    }
    const h = G.hero, path = plan.ride, u = sin(h.a), v = cos(h.a);
    for (const f of fists) if (this.low(f) && !seen.has(f) && hypot(f.x - x - u, f.z - z - v) <= r + 0.48) {
      seen.add(f); f.set('horn'); path.carry = (path.carry ?? 0) + 1; f.fl = 1;
      G.hold(0.055); G.audio.play('snap'); G.view.shake(0.36); G.fx.hit(f.x, 1.2, f.z, h.a, SKY, 7);
    }
    for (const f of fists) if (f.st === 'horn') {
      const d = path.big * 1.04, w = path.carry > 1 ? f.side * 1.08 : 0;
      f.x = x + u * d + v * w; f.z = z + v * d - u * w; f.y = 0.79; f.rz = f.side * 0.46; f.scale = 0.87;
    }
    // 贴脸起步也能转身迎击远处的拳，不能刚起步就算撞到脸。
    if ((path.carry || !path.chasing && x * u + (z - Z) * v < -1) && hypot(x, z - Z) <= r + this.r) {
      if (path.carry) this.unload(path);
      else if (!path.hit) this.strike(power * 2.6 + path.power * 2);
      path.hit = true;
    }
  }
  sweepUlt(h, lo, hi, len, s) {
    if (!this.on || this.need) return;
    for (const f of this.fists) if (rest(f) && hypot(f.x - h.x, f.z - h.z) < len + 1.4 &&
        cross(angle(h, f.x, f.z), lo, hi, 0.47)) this.send(f, 'whirl', h.pow);
    if (!s.boss && this.near(h, len) !== null && cross(angle(h, 0, this.Z), lo, hi, 0.5)) {
      s.boss = true; this.strike(12 + h.pow * 2.5);
    }
  }
  // 一堵墙每只手只烫一次。砸进圈和横穿圈都先拦手，再判勇者是否挨打。
  burn(f) {
    const fire = this.G.hero.hds.fire;
    for (const w of fire.fields) if (!w.seen.has(f) && fire.contact(w, f, 1.3, true)) {
      w.seen.add(f); this.send(f, 'wall', w.power); return true;
    }
    return false;
  }
  // 飞行和打中分开算，接住到糊脸之间能看清来路。两只一起扔只结算一次。
  send(f, how, n = 0, double = false, precise = false) {
    const { G, Z } = this; f.set('back'); f.how = how; f.n = n; f.double = double; f.precise = precise;
    f.T = double ? 0.42 : 0.32 + min(0.17, hypot(f.x, f.z - Z) * 0.012); f.fl = 0.6;
    if (how === 'fire' || how === 'wall') {
      f.smoke = how === 'wall' ? 2.65 : 5; this.hot = 1; G.audio.play('burn'); G.fx.blaze(f.x, 0.6, f.z, 1.6);
    }
    G.audio.play('dash'); G.fx.ring(f.x, f.z, 2.7 + n * 0.32, { color: COLOR[how], width: 0.28 });
    G.fx.stars(f.x, f.y + 1.6, f.z, this.m.bits(7 + n * 2), COLOR[how]);
  }
  smack(f) {
    const { G, m, Z } = this, how = f.how, c = COLOR[how], n = f.n, both = f.double, blocked = !!this.shield;
    if (!this.on || this.need) return;
    const before = this.arm, pieces = how === 'throw' ? 3 : how === 'cut' || how === 'fire' || how === 'whirl' ? 1 : 2;
    if (blocked) this.shatter();
    else {
      this.repeat = this.last === how ? this.repeat + 1 : 1; this.last = how;
      this.arm = max(0, before - pieces);
      for (let j = this.arm; j < before; j++) { const [x, y, z] = SLOTS[j]; m.chips(x, y, Z + z, 12, 0.7); }
      if (this.arm < before) G.audio.play('crumble', { i: 1 });
      m.ways.add(how); G.stat.ways = m.ways.size; G.stat.faces++;
      const dmg = Math.round(DMG[how] + n * 2.3 + (before - this.arm) * 4 + (both ? 36 : 0) + (f.precise ? 6 : 0));
      this.damage(dmg); if (both || f.precise || n >= 4) G.fx.text(5.5, 3, Z + 3.4, String(dmg), { color: '#ffe66a', size: both ? 28 : 22, life: 0.55 });
    }
    this.stun = blocked ? 1.2 : !before ? 3 : !this.arm ? 3.5 : pieces === 1 ? 1.4 : how === 'frog' ? 2.05 : 2.38;
    this.st = 'rest'; this.jolt = this.blink = this.recoil = 1; this.tilt = f.side; this.since = this.nudge = 0;
    this.clearBreath(); this.answer = how; this.wait = this.phase === 2 ? 0.06 : 0.52;
    for (const o of this.fists) if (raised(o) || o.st === 'side' || o.st === 'sweep' || o.st === 'drop') o.set('idle');
    const r = 3.9 + n * 0.4 + (both ? 2.8 : 0);
    G.hold(both ? 0.18 : 0.105); G.view.shake(both ? 1 : 0.67); G.view.zoomPunch(both ? 0.12 : 0.067);
    G.audio.play('boss_fist', { i: min(2, pieces - 1) }); G.audio.play('boss_growl', { i: 2 });
    G.fx.light(0, 3, Z + 2, c, r + 2, 1.2); G.fx.ring(0, Z + 2, r, { y: 1.6, color: c, life: 0.41, width: 0.42 });
    G.fx.burst(0, 2.5, Z + 1.8, { n: m.bits(21 + n * 3), colors: [c, 0xffffff], shape: SH.streak, r: 1.2, speed: [6, 14], up: [1, 9], life: [0.17, 0.39], size: [0.14, 0.31], g: 19 });
    m.chips(0, 2.5, Z + 2, both ? 30 : 13, 1.6);
    if (both) { G.slow(0.36, 0.33); G.fx.slam(0, Z + 2, 8); G.audio.play('hero_yay'); }
  }
  // 最后一段把喷嚏接在拳头后面。先吸气亮出风道，横着走就能躲；打回去能打断吸气。
  clearBreath() {
    if (this.breath) this.breath.warn.cancelled = true;
    this.breath = null;
  }
  inhale() {
    if (this.breath || this.stun || this.need) return;
    const { G, Z } = this, h = G.hero, z = Z + 1, a = atan2(h.x, h.z - z);
    const len = min(22, hypot(h.x, h.z - z) + 5), half = 3.12, life = 0.92;
    this.breath = { z, a, len, half, left: life, warn: G.fx.warn('line', 0, z, { ang: a, len, half, life }) };
    G.audio.play('charge', { v: 0.5 });
  }
  exhale() {
    const { G, m, breath: { z, a, len, half } } = this, h = G.hero, u = sin(a), v = cos(a), d = h.x * u + (h.z - z) * v;
    this.clearBreath(); this.sneeze = 1; m.sneeze(); G.audio.play('dash'); G.view.shake(0.23);
    for (let i = 0; i < len; i += 1.6) G.fx.puff(u * i, 1.6 - i * 0.047, z + v * i, m.bits(4), 0xffefd6, half * 0.81);
    if (d >= 0 && d <= len && abs(h.x * v - (h.z - z) * u) < half && h.y < 2) h.hit(a, this);
  }
  update(dt) {
    const { G, m, fists } = this;
    if (!this.on || G.hero.dead || G.game.state !== 'play') return;
    if (this.need) { m.next(this.need); return; }
    this.since += dt; this.sneeze = max(0, this.sneeze - dt * 2); this.hot = max(0, this.hot - dt);
    this.numb = max(0, this.numb - dt); this.blink = max(0, this.blink - dt * 7); this.jolt = max(0, this.jolt - dt * 4.2);
    this.recoil = max(0, this.recoil - dt * 2.1); this.fall = damp(this.fall, this.stun > 0 ? 1 : 0, 9, dt);
    this.strain = damp(this.strain, fists.some(f => rest(f) && f.first) ? 1 : 0, 6, dt);
    if (this.stun > 0) {
      this.stun = max(0, this.stun - dt);
      if (!this.stun) {
        this.st = 'idle';
        if (this.phase && this.repeat >= 2) { this.shield = 3; G.audio.play('raise'); }
      }
    } else {
      this.wait -= dt;
      if (this.wait <= 0 && !fists.some(f => f.st === 'back' || f.st === 'clap' || f.st === 'close' || raised(f) && f.t < 0.6)) this.pick();
    }
    if (this.breath && (this.breath.left -= dt) <= 0) this.exhale();
    this.wall = damp(this.wall, this.shield ? 1 : 0, 14, dt);
    for (const f of fists) this.move(f, dt);
  }
  pick() {
    const { G, phase: p, fists, m } = this, idle = fists.filter(ready);
    if (!idle.length) {
      if (fists.every(f => f.st === 'held' || f.smoke) && m.short()) { m.sneeze(); this.wait = 1.2; }
      else this.wait = 0.1;
      return;
    }
    const i = this.n++, help = this.since >= 15;
    if (p < 2 && !this.first && !help && i % 4 === 3 && m.short()) { m.sneeze(); this.wait = 1.2; return; }
    idle.sort((a, b) => abs(a.x - G.hero.x) - abs(b.x - G.hero.x));
    const f = idle[0], first = this.first, clap = !help && p === 2 && idle.length === 2 && this.plan % 3 === 0;
    const sweep = !first && !help && (this.answer === 'frog' ? Math.random() < 0.8 : this.answer === 'boar' ? Math.random() < 0.18 : this.plan % 3 === 1);
    this.plan++; this.answer = ''; this.first = false; this.nudge = 0; this.wait = rand(1.34, 1.5) - p * 0.07;
    G.audio.play('boss_growl', { i: clap || help ? 3 : 0, v: 0.75 });
    if (clap) {
      for (const o of fists) { o.set('clap'); o.lock = false; }
      // 第一次先让人看清左右两掌，拍麻才打喷嚏。之后拉开手时也会吸气。
      if (i) this.inhale();
      this.wait = 1.5;
    } else if (p === 2 && !help) {
      // 两只手错开起手，扫接砸、砸接扫，轮到双砸时仍可以串两只。只挤掉收招时间。
      this.inhale();
      for (let j = 0; j < idle.length; j++) {
        const o = idle[j];
        if (this.plan % 3 !== 0 && (j ? !sweep : sweep)) { o.set('side'); o.lock = false; }
        else { o.set('raise'); o.big = o.first = false; o.up = 0.682; o.stop = 0.64; o.radius = 2.68; }
        o.t = -0.8 * j;
      }
      this.wait = 0.85;
    } else if (sweep) { f.set('side'); f.lock = false; }
    else {
      if (help) this.since = 0;
      for (let j = 0; j < (p && !help ? idle.length : 1); j++) {
        const o = idle[j]; o.set('raise'); o.first = first; o.big = help;
        o.up = help ? 1.35 : first ? 1.14 : 0.81 - p * 0.064;
        o.stop = help ? 1.45 : first ? 1.05 : 0.75 - p * 0.055;
        o.radius = help ? 3.75 : 2.68; o.t = -j * 0.96;
      }
      if (first) this.wait = 3.65;
    }
  }
  plant(f, pair = false) {
    f.set('stuck'); f.cuts = 0; f.pair = pair; f.y = -0.28; f.fl = 0.64;
    f.life = pair ? 3.5 : f.first ? 5.2 : f.big ? 4 : 3;
  }
  impact(f) {
    const { G, m } = this, H = G.hero, r = f.radius;
    G.view.shake(0.49); G.audio.play('boss_fist', { i: 1 }); G.fx.slam(f.x, f.z, r + 0.55); m.chips(f.x, 0.35, f.z, 10, 1.1);
    if (this.burn(f)) return;
    // 只碰还在烧的线。锅里的填色没有碰撞，烧到手时也别把留在圈里的人当安全的。
    if (hypot(H.x - f.x, H.z - f.z) < r && H.y < 2) H.hit(angle(f, H.x, H.z), f);
    const fire = H.hds.fire;
    let d = Infinity;
    for (const L of fire.lines) for (const q of L) if (q.end > G.t) d = min(d, hypot(q.x - f.x, q.z - f.z));
    if (d <= 2.7) { this.send(f, 'fire', fire.n, false, d < 0.82); return; }
    this.plant(f);
    // 砸空的停顿也接一口气。碰到火、被踹走或十五秒的送分拳都不追击。
    if (this.phase === 2 && !f.big) this.inhale();
    for (const q of G.foes.L) if (q.K.small && q.st !== 'bag' && hypot(q.x - f.x, q.z - f.z) < r + 0.9) {
      G.foes.drop(q); q.hp = min(q.hp, G.foes.low(q)); q.dz = 2.6; G.foes.fling(q, angle(f, q.x, q.z), 1.6, true);
    }
  }
  move(f, dt) {
    const { G, m, Z } = this, H = G.hero, s = f.side, t = f.t += dt;
    f.fl = max(0, f.fl - dt * 5); f.smoke = max(0, f.smoke - dt);
    if (f.st === 'horn') return;
    f.rx = damp(f.rx, 0, 11, dt); f.rz = damp(f.rz, 0, 11, dt);
    f.scale = damp(f.scale, 1, 8, dt);
    if (f.st === 'held') {
      if (!H.pax.includes(f.p)) { f.p = null; f.set('idle'); f.x = s * 5.7; f.z = Z + 1; f.y = 0; f.scale = 0.1; }
      return;
    }
    if (f.st === 'idle' || t < 0) {
      f.x = damp(f.x, s * 5.7, 6, dt); f.z = damp(f.z, Z + 1, 6, dt);
      f.y = damp(f.y, 1.12 - this.fall * 0.86 + sin(G.t * 2 + s) * 0.16, 8, dt);
      f.rz = s * (f.smoke ? 0.42 * sin(G.t * 22) : this.fall * 0.4); return;
    }
    if (raised(f)) {
      const hd = H.hds.frog, caught = hd.go?.b === f && hd.st === 'pull';
      if (caught) { f.t -= dt; if (f.warn) f.warn.t -= dt; return; }
      f.rx = 0.29; f.scale = f.big ? 1.38 : 1.04;
      if (f.st === 'raise') {
        const k = min(1, t / f.up);
        f.x = f.x0 + (H.x - f.x0) * smooth(k); f.z = f.z0 + (H.z - f.z0) * smooth(k);
        f.y = f.y0 + (5.25 - f.y0) * ease.outQuad(k);
        if (k >= 1) {
          f.set('lock'); f.warn = G.fx.warn('circle', f.x, f.z, { r: f.radius, life: f.stop + 0.14 }); G.audio.play('charge', { v: 0.55 });
        }
      } else {
        f.y = 5.25 + 0.33 * t + sin(t * 42) * 0.07; if (t >= f.stop) { f.st = 'drop'; f.t = 0; f.y0 = f.y; }
      }
    } else if (f.st === 'drop') {
      const k = min(1, t / 0.14); f.y = f.y0 * (1 - k * k);
      if (k >= 1) this.impact(f);
    } else if (rest(f)) {
      f.y = -0.24 + 0.08 * sin(t * 40) * (t > f.life - 0.6 || f.first ? 1 : 0); f.rz = f.pair ? s * 0.35 : -s * 0.14 + f.fl * 0.23;
      if (t > f.life) { f.set('idle'); G.audio.play('plop', { n: 4 }); }
    } else if (f.st === 'side' || f.st === 'clap') {
      const clap = f.st === 'clap', start = s * SIDE, a = -s * PI / 2, T = clap ? 1.24 : 1.02;
      if (!f.lock) {
        f.tz = H.z; f.tx = clamp(H.x, -11, 11);
        if (t >= 0.38) {
          f.lock = true; f.warn = G.fx.warn('line', start, f.tz, { ang: a, len: clap ? SIDE - s * f.tx : 29, half: clap ? 1.95 : 1.64, life: T - t + 0.06 });
          G.audio.play('charge', { v: 0.5 });
        }
      }
      // 在场边停稳，临出手再往后收拳，接上横扫的起点。
      const pull = smooth(clamp((t - T + 0.19) / 0.19, 0, 1));
      f.rz = -s * 0.36; f.y = damp(f.y, 0.27, 9, dt); f.x = damp(f.x, s * 12.1, 10, dt) * (1 - pull) + start * pull; f.z = damp(f.z, f.tz, 14, dt);
      if (t >= T) { f.set(clap ? 'close' : 'sweep'); f.x = start; f.z = f.tz; G.audio.play('dash'); }
    } else if (f.st === 'sweep' || f.st === 'close') {
      const clap = f.st === 'close', k = min(1, t / (clap ? 0.46 : 1));
      f.x = s * SIDE * (1 - k) + (clap ? f.tx + s * 1.24 : -s * SIDE) * k;
      f.rz = -s * (clap ? 0.24 : 0.43);
      if (this.burn(f)) return;
      if (abs(H.x - f.x) < 1.8 && abs(H.z - f.z) < (clap ? 1.95 : 1.64) && H.y < 1.8) H.hit(-s * PI / 2, f);
      if (Math.random() < dt * m.bits(40)) G.fx.dust(f.x, 0.28, f.z, 1, 0.8);
      if (k >= 1) {
        if (!clap) { f.set('idle'); return; }
        this.plant(f, true);
        if (s > 0) {
          G.hold(0.126); G.view.shake(0.78); G.view.zoomPunch(0.08); this.numb = 1;
          G.audio.play('snap'); G.audio.play('boss_fist', { i: 2 }); G.fx.slam(f.tx, f.z, 5);
          G.fx.stars(f.tx, 1.6, f.z, m.bits(24), GOLD);
          this.inhale();
        }
      }
    } else if (f.st === 'back') {
      const k = min(1, t / f.T), q = smooth(k);
      f.x = f.x0 * (1 - q) + s * (f.double ? 1.18 : 0.54) * q;
      f.z = f.z0 * (1 - q) + (Z + 1.7) * q;
      f.y = f.y0 * (1 - q) + 1.65 * q + sin(k * PI) * (f.how === 'fire' || f.how === 'wall' ? 3.7 : 1.5);
      f.scale = 1 + sin(k * PI) * (0.28 + 0.085 * f.n);
      f.rx = -k * PI * 1.5; f.rz = sin(k * PI) * s * (f.how === 'cut' ? 1.55 : 0.52);
      if (Math.random() < dt * m.bits(50)) G.fx.burst(f.x, f.y + 1, f.z, { n: 2, colors: [COLOR[f.how], 0xffffff], r: 1, shape: SH.streak, speed: [0, 2], up: [0, 1], life: [0.18, 0.31], size: [0.14, 0.34], g: 0 });
      if (k === 1) { f.set('bonk'); if (!f.double || s > 0) this.smack(f); }
    } else if (f.st === 'bonk') { f.rx = PI * 0.5; if (t > 0.14) f.set('idle'); }
  }
  draw(dt) {
    const { G, m, body, Z } = this, t = G.t;
    body.pose(this, m, t);
    if (!this.on && !m.end) return;
    for (const f of this.fists) {
      const { x, y, z, side: s } = f, hand = body.hands[s < 0 ? 0 : 1];
      hand.visible = f.st !== 'held' && f.st !== 'ring';
      if (!hand.visible) continue;
      const q = rest(f) ? 1 - 0.28 * max(0, 1 - f.t * 6) : 1, w = f.scale * (1.5 - q * 0.5);
      // 拳头的原点在指尖，翻滚时绕掌心转，别让它穿进地里。
      const h = 1.36 * q * f.scale;
      hand.position.set(x + sin(f.rz) * h, y + h * (1 - cos(f.rx) * cos(f.rz)), z - sin(f.rx) * cos(f.rz) * h);
      hand.rotation.set(f.rx, 0, f.rz); hand.scale.set(-s * w, q * f.scale, w);
      hand.material.userData.flash.value = f.fl * 0.68;
      if (rest(f)) {
        G.foes.stars(x, y + 3.25 + sin(t * 7) * 0.1, z, 1.7, s);
        if (dt) G.fx.spot(x, z, 2.22 + sin(t * 9) * 0.12, { color: GOLD, life: 0.05, alpha: 0.65 });
      }
      if (f.smoke && Math.random() < dt * m.bits(18)) G.fx.burst(x, y + 2, z, { n: 1, color: 0x706582, shape: SH.puff, speed: [0.2, 0.9], up: [2, 4], size: [0.54, 0.89], life: [0.4, 0.74], grow: true, g: -0.6 });
    }
    for (let i = 0; i < 3; i++) {
      const [x, y, z] = SLOTS[i], plate = body.plates[i];
      plate.visible = i < this.arm;
      plate.position.set(x * (1 + 0.25 * this.fall), y + sin(t * 2 + i) * 0.14, Z + z);
      plate.rotation.set(-0.86, -x * 0.12, sin(t * 1.3 + i) * 0.12);
    }
    if (this.stun > 0) {
      G.foes.stars(0, 4.7, Z + 1.4, 3, 0);
      if (dt) G.fx.spot(0, Z + 1, 3.3 + 0.18 * sin(t * 8), { color: GOLD, life: 0.065, alpha: 0.62 });
    }
  }
}

// 只在入场时沿共点和三角形找整块零件。焊接只用于分组，不合并材质交界的法线和顶点色。
function splitHead() {
  const g = guardHead(), { position: p, aKind } = g.attributes, idx = g.index.array;
  const links = new Uint16Array(p.count), weld = new Map(), parts = new Map();
  function root(i) {
    while (i !== links[i]) i = links[i] = links[links[i]];
    return i;
  }
  for (let i = 0; i < p.count; i++) {
    const k = Math.round(1000 * p.getX(i)) * 1e8 + Math.round(1000 * p.getY(i)) * 1e4 + Math.round(1000 * p.getZ(i));
    links[i] = weld.get(k) ?? i; weld.set(k, links[i]);
  }
  for (let i = 0; i < idx.length; i += 3) {
    const a = root(idx[i]); links[root(idx[i + 1])] = a; links[root(idx[i + 2])] = a;
  }
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    const a = root(i);
    if (!parts.has(a)) parts.set(a, { bounds: new THREE.Box3(), kind: Math.round(aKind.getX(i) * 255) });
    parts.get(a).bounds.expandByPoint(v.fromBufferAttribute(p, i));
  }
  const L = { head: [], nose: [], jaw: [], brow0: [], brow1: [], eye0: [], eye1: [] };
  for (const q of parts.values()) {
    const { bounds, kind } = q, { x, y, z } = bounds.getCenter(v), side = x < 0 ? 0 : 1;
    // 额顶的缨和眉毛同料，眼眶和鼻子也同料，用整件的中心区分，避免切掉眉梢和鼻翼。
    if (kind === TEX.hair && z > 0.7) q.part = L['brow' + side];
    else if (kind === TEX.eye || kind === TEX.skin && y > 1.42) q.part = L['eye' + side];
    else if (kind === TEX.skin && z > 1.42) q.part = L.nose;
    else if (kind === TEX.stone || kind === TEX.skin || kind === TEX.none && y < 0) q.part = L.jaw;
    else q.part = L.head;
  }
  for (const i of idx) parts.get(root(i)).part.push(i);
  const map = new Int32Array(p.count);
  for (const key in L) {
    const geo = new THREE.BufferGeometry(), verts = [], indices = L[key]; map.fill(-1);
    for (let j = 0; j < indices.length; j++) {
      const i = indices[j];
      if (map[i] < 0) { map[i] = verts.length; verts.push(i); }
      indices[j] = map[i];
    }
    for (const k in g.attributes) {
      const src = g.attributes[k], a = new THREE.BufferAttribute(new src.array.constructor(verts.length * src.itemSize), src.itemSize, src.normalized);
      for (let j = 0; j < verts.length; j++) a.copyAt(j, src, verts[j]);
      geo.setAttribute(k, a);
    }
    geo.setIndex(indices); L[key] = geo;
  }
  g.dispose(); return L;
}

// 嘴角到下唇逐渐跟随下巴，兜到头盔里的胡子根不动。下排牙整颗走，上排留在头上。
function jawMotion(g) {
  const { position: p, aKind } = g.attributes, src = p.array.slice(), w = new Float32Array(p.count);
  p.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), z = p.getZ(i), tooth = Math.round(aKind.getX(i) * 255) === TEX.none;
    w[i] = tooth ? 1 : smooth(clamp((0.53 - y) / 0.72, 0, 1)) * smooth(clamp((z + 1.15) / 2.1, 0, 1));
  }
  let last = 0;
  return (d) => {
    if (abs(d - last) < 0.002) return;
    last = d;
    for (let i = 0; i < p.count; i++) if (w[i]) {
      p.setY(i, src[i * 3 + 1] - d * w[i]); p.setZ(i, src[i * 3 + 2] + d * w[i] * 0.3);
    }
    p.needsUpdate = true;
  };
}

const INK = 0x673f62, RUBY = 0xf62d4e, BRASS = 0xffb537, STONE = 0xe0bfb5, CLOTH = 0x9068c9;
const box = (w, h, d, c, x, y, z, m = 'stone', r = 0.14, a = 0) => ({ g: rbox(w, h, d, r), c, p: [x, y, z], m, r: [0, 0, a] });
const dot = (r, c, x, y, z, m = 'stone') => ({ g: sph(r), c, p: [x, y, z], m });
class Idol {
  constructor(G, Z) {
    const group = (p) => { const q = new THREE.Group(); p.add(q); return q; };
    const root = this.root = group(G.view.scene), door = this.door = group(root), mask = this.mask = group(door);
    const skin = this.skin = toonMat(), metal = this.metal = toonMat();
    const mesh = (p, L, mat = metal, outline = true) => {
      const q = toonMesh(Array.isArray(L) ? merge(L) : L, { mat, outline }); p.add(q); return q;
    };
    door.position.z = Z;
    mesh(root, guardGeo()).position.z = Z;
    // 把太阳纹嵌进砖里。整个场地只交一批，刻线比预警低，红圈永远完整。
    const floor = [], stripe = (x, z, w, d, a = 0, c = 0xd9b590) =>
      floor.push({ g: new THREE.BoxGeometry(w, 0.012, d), c, p: [x, 0.014, z], r: [0, a, 0], m: 'stone' });
    for (const r of [2.7, 3.1, 6.02, 6.25]) floor.push({ g: new THREE.RingGeometry(r, r + (r === 3.1 ? 0.19 : 0.075), 64).rotateX(-PI / 2), p: [0, 0.024, -9.1], c: 0xdfbc9d, m: 'stone' });
    for (let i = 0; i < 16; i++) {
      const a = i * PI / 8, r = i % 2 ? 3.96 : 4.48;
      stripe(sin(a) * r, -9.1 + cos(a) * r, 0.18, (r - 3.6) * 2, a);
      if (!(i % 2)) stripe(sin(a) * 5.6, -9.1 + cos(a) * 5.6, 0.44, 0.44, a + PI / 4);
    }
    for (const s of [-1, 1]) {
      stripe(11.68 * s, -8.8, 0.28, 17.8); stripe(11.26 * s, -8.8, 0.1, 17.8);
      stripe(7.64 * s, 11.7, 0.22, 15);
      for (let j = 0; j < 5; j++) {
        stripe(s * 10.46, -1.2 - j * 3.84, 0.69, 0.69, PI / 4, 0xe1c0a1);
        stripe(s * 7, 5.6 + j * 3.06, 0.55, 0.55, PI / 4);
      }
    }
    mesh(root, floor, metal, false).castShadow = false;
    this.plates = SLOTS.map(([, , , r]) => {
      const q = mesh(root, [box(1.65, 1.62, 0.72, INK, 0, 0, 0, 'stone', 0.27),
        box(1.52, 1.48, 0.5, STONE, 0, 0.07, 0.21, 'stone', 0.25),
        box(0.85, 0.85, 0.22, BRASS, 0, 0.08, 0.46, 'gold', 0.1, PI / 4),
        box(0.43, 0.43, 0.18, RUBY, 0, 0.08, 0.55, 'gem', 0.08, PI / 4)]);
      q.visible = false; q.scale.setScalar(r * 0.8); return q;
    });
    const walls = [box(6.4, 6.8, 0.95, INK, 0, 3.32, -1.14, 'stone', 0.4)];
    for (const s of [-1, 1]) {
      walls.push(box(2.88, 6, 0.55, CLOTH, s * 1.48, 3.24, -0.58, 'cloth'), box(0.19, 5.84, 0.4, BRASS, s * 2.73, 3.26, -0.28, 'gold'));
      for (const h of [0.7, 5.87]) walls.push(box(2.8, 0.39, 0.42, BRASS, s * 1.49, h, -0.34, 'gold'), dot(0.25, RUBY, s * 2.72, h, -0.05, 'gem'));
    }
    // 随头盔往后仰，给帽缨留出打哈欠和挨拳时的摆幅，门脚仍挨着门墩。
    const panel = mesh(door, walls);
    panel.position.z = -3.18; panel.rotation.x = -0.39; panel.scale.y = 0.86;
    const head = splitHead(), fist = fistGeo(), pupil = pupilGeo();
    const pivot = (geo, x, y, z, mat = skin) => {
      const pin = group(mask); pin.position.set(x, y, z);
      mesh(pin, geo, mat).position.set(-x, -y, -z); return pin;
    };
    mesh(mask, head.head, skin);
    const blush = this.blush = toonMat();
    mesh(mask, head.jaw, blush); this.jaw = jawMotion(head.jaw);
    this.nose = pivot(head.nose, 0, 1.02, 1.64, blush);
    this.eyes = []; this.rings = []; this.hands = [];
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1, eye = pivot(head['eye' + i], ...EYES[i]);
      const iris = mesh(eye, pupil, skin, false); iris.castShadow = false;
      const brow = pivot(head['brow' + i], s * 0.79, 1.91, 1.46);
      // 闭眼时眼白收进脸里，沿眼眶留一条弯弧，远看也有睡着的神态。
      const arc = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-0.4, 0.02, -0.01), new THREE.Vector3(0, -0.22, 0.21), new THREE.Vector3(0.4, 0.03, -0.18));
      const lid = mesh(mask, [{ g: new THREE.TubeGeometry(arc, 9, 0.045, 6), c: INK }], skin, false);
      lid.position.set(...EYES[i]); lid.scale.x = s;
      this.eyes.push({ s, eye, iris, brow, lid });
      const ring = group(this.nose); ring.position.set(s * 0.405, -0.09, 0.36);
      mesh(ring, [{ g: tor(0.44, 0.105, 10, 28), c: BRASS, m: 'gold', p: [s * 0.09, -0.47, 0.17] }, dot(0.13, RUBY, s * 0.09, -0.9, 0.22, 'gem')]);
      const knuckle = mesh(ring, fist); knuckle.scale.set(-s * 0.29, 0.29, 0.29); knuckle.position.set(s * 0.04, -0.32, 0.08);
      this.rings.push(ring); const hand = mesh(root, fist, toonMat()); hand.visible = false; this.hands.push(hand);
    }
    this.board = mesh(root, [box(6.5, 4.6, 0.55, 0x845768, 0, 0, 0, 'stone', 0.21),
      ...[-1, 0, 1].map(i => box(1.99, 4.32, 0.36, STONE, i * 2.08, 0, 0.26)),
      ...[-1, 1].map(s => box(6.68, 0.38, 0.64, BRASS, 0, s * 1.64, 0.23, 'gold')),
      box(2, 2, 0.55, BRASS, 0, 0, 0.42, 'gold', 0.15, PI / 4),
      box(1.4, 1.4, 0.5, RUBY, 0, 0, 0.57, 'gem', 0.15, PI / 4)]);
    this.glow = mesh(root, [box(5.6, 7, 0.28, 0xffdf69, 0, 3.45, -1.9, 'glow'), box(4.51, 6.38, 0.31, 0xfffcd6, 0, 3.1, -1.81, 'glow')], metal, false);
    this.glow.position.z = Z;
    const rays = [];
    for (let j = -4; j <= 4; j++) {
      const g = new THREE.BufferGeometry(), x = j * 0.46;
      g.setAttribute('position', new THREE.Float32BufferAttribute([x - 0.26, 0.5, -1, x + 0.26, 0.5, -1, x * 2.84, 1.75, 4.88 - abs(x)], 3));
      g.computeVertexNormals(); rays.push({ g, c: j % 2 ? 0xffce4a : 0xffef90, m: 'glow' });
    }
    this.sun = toonMat({ side: THREE.DoubleSide, transparent: true, opacity: 0.42 });
    mesh(this.glow, rays, this.sun, false).castShadow = false;
  }
  pose(b, m, t) {
    const H = b.G.hero, f = b.fall, k = b.jolt, s = b.strain, n = b.numb, heat = b.hot, yawn = m.yawn ?? 0, open = m.open ?? 0;
    const asleep = !b.on && !m.end || open > 0.02, look = clamp(H.x / 7, -1, 1), shake = sin(t * 38);
    this.root.visible = true; this.door.visible = b.on || !!m.end || m.broken;
    this.door.rotation.x = -open * PI / 2; this.door.position.x = k * shake * 0.22;
    const sneeze = b.breath ? 0.6 * (1 - b.breath.left) : b.sneeze, tired = asleep ? 1 : yawn, hit = b.recoil;
    const lift = max(n, heat, f, sneeze), roll = f * (b.tilt ?? 1);
    this.mask.position.set(s * shake * 0.11, 2.52 - f * 0.98 + 0.07 * sin(t * 2) + k * 0.18 + heat * 0.33, -1.04 + f * 1.72 + sneeze * 0.65);
    this.mask.rotation.set(-0.62 + f * 0.19 - hit * 0.17 + s * 0.09 - yawn * 0.17, look * 0.21, roll * 0.28 + k * shake * 0.1 + sin(t * 17) * n * 0.19);
    this.skin.userData.flash.value = this.blush.userData.flash.value = b.blink * 0.63;
    // 只给面皮和鼻头添紫红或琥珀色，保留头盔的金边和白眼珠。
    this.blush.userData.emi.value.setRGB(s * 0.48 + heat * 0.56, heat * 0.26, s * 0.27);
    this.nose.position.set(roll * 0.16, 1.02 + n * 0.08 + yawn * 0.19 + sneeze * 0.09, 1.64 + 0.12 * sneeze);
    this.nose.rotation.z = roll * -0.57 + 0.19 * k + n * 0.15 * shake;
    this.nose.scale.setScalar(1 + 0.12 * max(heat, s, sneeze));
    this.jaw(max(0.51 * yawn, 0.39 * sneeze, 0.29 * heat, 0.25 * n, 0.19 * f) - 0.13 * s - (asleep ? 0.17 * (1 - yawn) : 0));
    for (const { s: side, eye, iris, brow, lid } of this.eyes) {
      const shut = max(tired, s * 0.56, sneeze * 0.72);
      eye.scale.y = 1 - 0.94 * shut + 0.11 * max(n, heat);
      eye.visible = shut < 0.88; lid.visible = !eye.visible;
      const x = look * 0.145 * (1 - f) + f * (sin(t * 11) * 0.079 - side * 0.18);
      iris.position.set(x, f * cos(t * 11) * 0.116 + n * 0.12 - heat * 0.09, -side * x * 0.39);
      brow.position.y = 1.91 + lift * (0.13 + side * 0.048) - s * 0.055 + 0.06 * tired;
      brow.rotation.z = side * (s * 0.16 - max(lift, tired) * 0.42);
    }
    for (const ring of this.rings) {
      ring.visible = !!m.hung; ring.rotation.x = -sin(t * 17) * (0.08 + k * 0.85);
      ring.rotation.z = Math.sign(ring.position.x) * yawn * 1.1;
    }
    this.board.visible = b.wall > 0.02; this.board.position.set(0, -1 + b.wall * 3.46, b.Z + 2.12);
    this.board.rotation.set(-0.95, 0, 0.055 * sin(t * 5)); this.board.scale.setScalar(b.wall);
    this.sun.userData.alpha.value = 0.42 * open; this.glow.visible = open > 0; this.glow.scale.set(max(0.01, open), open, 1);
  }
  dispose() {
    this.root.removeFromParent();
    const geos = new Set(); this.root.traverse(o => { if (o.geometry) geos.add(o.geometry); });
    for (const g of geos) g.dispose();
    this.skin.dispose(); this.blush.dispose(); this.sun.dispose(); this.metal.dispose(); for (const h of this.hands) h.material.dispose();
  }
}
