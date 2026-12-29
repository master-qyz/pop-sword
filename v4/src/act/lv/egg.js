// 守蛋。小股一起扑进来，画得准就能一锅端。火线守一面，放掉整串能救四面。
import * as THREE from 'three';
import { clamp, damp, rand, ease } from '../../engine/util.js';
import { SH } from '../../engine/fx.js';
const { sin, cos, hypot, atan2, PI, min, max, abs, ceil } = Math, TAU = PI * 2, M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), E = new THREE.Euler(0, 0, 0, 'YXZ');
const MAP = { biome: 'meadow', mood: 'day', id: 5, rows: [
  '      .........      ',
  '    .............    ',
  '   ...............   ',
  '  .................  ',
  '  .................  ',
  ' ................... ',
  ' ................... ',
  ' ................... ',
  ' ................... ',
  ' ................... ',
  '  .................  ',
  '  .................  ',
  '   ...............   ',
  '    .............    ',
  '      .........      ',
] };
const HP = 24, LAST = 34, FIRST = 5, NIGHT = 12, GOLD = new THREE.Color(6.3, 1.35, 0.07);
export class Egg {
  constructor(G) {
    this.G = G; this.heads = ['fire']; this.ultOrder = ['fire', 'boar', 'frog']; this.grown = 2; this.song = 'forest'; this.dead = '从这一段接着守，蛋补满了。';
    this.mute = new Set(['dizzy', 'snap', 'ult', 'full', 'cd', 'hard']); this.stingy = 10;
    this.t = this.mum = this.sec = 0; this.wave = -1; this.left = LAST; this.next = 1.85; this.sup = 0;
    this.egg = { x: 0, z: 0, hp: HP, fl: 0, sq: 1, hop: 0 }; this.fire = G.hero.hds.fire;
  }
  load() { this.I = this.G.world.stage(MAP); this.deco = []; for (let i = 0; i < 26; i++) { const a = i / 26 * TAU + rand(-0.06, 0.06); let r = 18; while (r > 6 && !this.G.world.walk(sin(a) * r, cos(a) * r)) r -= 0.2; if (i % 9 !== 4) this.deco.push({ k: i % 7 === 3 ? 'bale' : 'bush', x: sin(a) * (r - 0.55), z: cos(a) * (r - 0.55), s: rand(0.75, 1.15), a: rand(6) }); } this.R = { x0: -15, x1: 15, z0: -11.5, z1: 11.5 }; }
  start() {
    const { G } = this; Object.assign(G.stat, { egg: HP, pots: 0, pot: 0, caught: 0, walls: 0 });
    G.view.mood('day', 0.01); this.first();
  }
  put() { const H = this.G.hero; H.x = -3.6; H.z = 2.6; H.a = H.B.a = PI; }
  say(s, t = 2.6) { this.G.hud.say(s, t); this.mum = this.t + t; }
  retry() {
    const { G } = this; this.fire.clear(); this.sup = this.mum = 0; this.rush = false; this.plan = this.pile = this.lastPot = this.think = this.jab = null;
    // 最后半段被撞破，不用从天刚黑一直重守到破壳。
    this.left = this.sec === 2 && this.left < LAST * 0.6 ? LAST * 0.6 : LAST;
    this.wave = (this.sec === 2 ? NIGHT : this.sec ? FIRST : 0) - 1; this.next = 1.6; this.restart = true;
    Object.assign(this.egg, { hp: HP, gone: false, sq: 1, fl: 0, sh: 0, hop: 0 }); G.stat.egg = HP;
    this.put(); this.first();
  }
  leave() { this.fire.dispose(); const H = this.G.hero; if (H.co) H.cancelUlt(); if (H.hd === this.fire) H.hd = H.hds.frog; }
  /** 扑短了，摔在勇者身前。空剑时补来的也一样，不让玩家追着它满地跑。 */
  first() {
    const { G } = this, H = G.hero; let a = this.wave < 0 ? PI : H.a;
    for (let i = 0; i < 12; i++, a += PI / 6) {
      const x = H.x + sin(a) * 5.3, z = H.z + cos(a) * 5.3;
      if (!G.world.walk(x, z) || hypot(x, z) < 2.6 || hypot(H.x + sin(a) * 2.7, H.z + cos(a) * 2.7) < 2.3) continue;
      const f = G.foes.add('fire', x, z, { y: 0, st: 'go' }); f.a = a + PI; f.dive = true; G.audio.play('voice', { k: 'fire', do: 'poke' }); return;
    }
  }
  prey(f) { return (f.k === 'jelly' || f.k === 'boar') && !(f.mad > this.t) && !this.born ? this.egg : null; }
  smack(f, dmg, a, pow, o) {
    if (f.st === 'spawn' && f.y > 3) return;
    if (o.how === 'slash') {
      if (this.G.hero.front) this.fire.feed();
      f.mad = this.t + 2.45;
      if (f.pr && f.st === 'wind') { this.G.foes.drop(f); f.st = 'go'; f.t = 0; f.wait = 0.36; }
    }
    f.pack = null;
  }
  drift(f, dt) {
    if (f.dive) {
      if (f.st !== 'go') { f.dive = false; return false; }
      const k = clamp((f.t - 0.34) / 0.46, 0, 1);
      if (k === 0) f.sq = 0.7; else { const d = (k - (f.jump ?? 0)) * 2.6; f.jump = k; f.x += sin(f.a) * d; f.z += cos(f.a) * d; f.y = 5.2 * k * (1 - k); }
      if (k === 1) { const { G } = this; f.dive = false; f.hp = 4; f.fl = 1; f.sq = 0.52; f.st = 'dizzy'; f.dz = 5; f.vx = f.vz = f.t = 0; G.audio.play('plop', { n: 3 }); G.fx.ring(f.x, f.z, 1.8, { color: 0xffdc61 }); G.view.shake(0.15); }
      return true;
    }
    if (f.pack) {
      if (!this.G.game.quiet && !this.G.hero.dead) return true;
      f.pack = null;
    }
    if (f.shy > this.G.t && f.st === 'tired') return true;
    if (f.singed > this.G.t && f.st === 'act') { f.vx *= 0.52; f.vz *= 0.52; f.t -= dt * 0.48; }
    return false;
  }
  /** 中心贴着巢就卷到巢边。贴两排，前后沿着人刺来的方向，大个子在后面，免得先挡住剑。 */
  gather(pack, x, z, damage) {
    const { G, egg: e } = this, H = G.hero, F = G.foes, n = pack.length;
    const d = hypot(x, z);
    if (d < 2.65) { const a = d > 0.85 ? atan2(x, z) : atan2(H.x, H.z) + 1.05; x = 2.85 * sin(a); z = 2.85 * cos(a); }
    if (hypot(x - H.x, z - H.z) < 1.85) {
      const a = atan2(H.x, H.z) + (x * H.z - z * H.x > 0 ? 1.35 : -1.35);
      x = H.x + sin(a) * 2.35; z = H.z + cos(a) * 2.35;
    }
    const a = atan2(x - H.x, z - H.z), s = sin(a), c = cos(a), D = hypot(x - H.x, z - H.z);
    this.pile = { x, z, end: this.t + 3.25 }; pack.sort((u, v) => (u.K.small ? 0 : u.hp) - (v.K.small ? 0 : v.hp));
    for (let j = 0; j < n; j++) {
      const f = pack[j], along = clamp((Math.floor(j / 2) - Math.floor((n - 1) / 2) * 0.5) * 0.68, max(-1.75, 1.1 - D), 2.1), side = (j % 2 ? 1 : -1) * (n === 1 ? 0 : 0.31);
      let X = x + along * s + side * c, Z = z + along * c - side * s;
      // 靠岛边合圈，尾排不能挂在悬崖外。
      for (let k = 0; k < 8 && !G.world.walk(X, Z); k++) { X *= 0.94; Z *= 0.94; }
      F.drop(f); f.fl = 1; f.sq = 0.7; f.vx = f.vy = f.vz = f.burn = f.bt = f.t = 0;
      f.hp = f.K.small ? min(f.hp, F.low(f)) : max(1, f.hp - damage);
      f.dizzy = f.hp <= F.low(f); f.st = 'air'; f.spin = rand(-11, 11); f.dz = 3;
      f.pack = { x0: f.x, z0: f.z, y: f.y, x: X, z: Z, t: 0 };
    }
    // 烧得越多，蛋越暖。前两段催下一波，夜里催小龙破壳。
    if (n >= 3) {
      e.hop = 1; e.sq = 0.84; if (n >= 8) G.stat.egg = e.hp = min(HP, e.hp + 1);
      const combo = this.lastPot && this.t - this.lastPot < 2.18; this.lastPot = this.t;
      if (this.sec === 2) this.left -= min(combo ? 2.25 : 1.05, n * (combo ? 0.21 : 0.09)); else this.next -= min(combo ? 3.4 : 1.65, n * (combo ? 0.33 : 0.14));
      const T = 0.4;
      for (let i = 0; i < (G.view.gfx.tier === 'low' ? 3 : 6); i++) G.fx.parts.add({ x, y: 0.6, z, vx: -x / T, vz: -z / T, vy: 8, g: 27, drag: 0, size: 0.38, life: T, t: -i * 0.025, r: 1, gg: 0.72, b: 0.13, a: 1, shape: SH.ember, rot: 0, spin: 0 });
    }
  }
  /** 碰撞解开重叠之后再收紧，按刺之前这三秒不让小怪自己挤散。 */
  pull(f, dt) {
    const p = f.pack, k = min(1, (p.t += dt) / 0.28), q = (1 - k) ** 2, arc = sin(PI * k) * 0.32;
    f.x = p.x + (p.x0 - p.x) * q + (p.z0 - p.z) * arc; f.z = p.z + (p.z0 - p.z) * q - (p.x0 - p.x) * arc; f.y = p.y * q + arc * 3;
    if (k < 1) return;
    if (f.st === 'air') { f.sq = 0.52; f.st = f.dizzy ? 'dizzy' : 'tired'; f.t = 0; f.rest = 0.7; }
    f.dz = 3.28 - p.t;
    if (f.dz <= 0 || !f.dizzy && f.t > f.rest) { f.pack = null; f.st = 'go'; f.wait = 0.4; f.t = 0; }
  }
  /** 蛋挨一下 */
  nip(f) {
    if (f.nip || this.G.game.quiet || this.G.hero.dead) return; f.nip = true; const { G } = this, e = this.egg, n = f.k === 'boar' ? 2 : 1; if (e.fl > 0.12 && n === 1) return; e.hp = max(0, e.hp - n); G.stat.egg = e.hp; e.fl = 1; e.sq = 0.75; G.audio.play('hit'); G.audio.play('deny'); G.view.shake(0.25 + n * 0.1); G.fx.burst(0, 1.4, 0, { n: G.view.gfx.tier === 'low' ? 4 : 8, colors: [0xfff2d8, 0x9be8a8, 0xffdf77], r: 0.7, speed: [2, 6], up: [3, 7], size: [0.14, 0.3], life: [0.4, 0.8], shape: SH.shard, g: 18 }); if (f.k === 'boar') { f.vx = f.vz = 0; f.hp = min(f.hp, f.K.low); f.dz = 3; G.foes.fling(f, f.dir + PI, 1.6, true); }
    if (e.hp <= 0) {
      const H = G.hero; this.fire.clear(); H.dead = true; H.cancelUlt();
      G.audio.play('shatter'); e.gone = true; this.crack(); G.game.fall();
    }
  }
  crack() { const { G } = this; G.debris.cut(G.arch.get('egg'), this.m(0, 0.25, 0, 1, 0).clone(), { x: 0, y: 1.4, z: 0 }, { x: 0.15, y: 1, z: 0.1 }, { dir: rand(6), power: 1.5, life: 1.6 }); G.fx.pop(0, 1.4, 0, 0xfff2d8, 2.4); }
  // 沿切线绕蛋一周。摇杆向外带就兜大圈，向内带能救到蛋边上的怪。
  orbit(H, pigs) {
    const a0 = atan2(H.x, H.z), i = this.G.inp; let r = hypot(H.x, H.z);
    return { big: 1.85 + pigs * 0.38, time: 1, up: 0.1, down: 0.1, aim: () => a0 + PI / 2,
      step(dt, dir, k) {
        const a = a0 + k * TAU, s = sin(a), c = cos(a);
        r = damp(r, 4.65 + 1.8 * clamp(i.x * s + i.z * c, -1, 1), 12, dt);
        H.x = r * s; H.z = r * c; H.G.world.clamp(H, 0.55); return a + PI / 2;
      },
    };
  }
  ult() {
    const { G } = this, H = G.hero, n = H.pax.length, pigs = H.pax.filter(p => p.k === 'boar').length; if (!H.front && !pigs) return false;
    this.fire.quit(); this.fire.fence(n); G.stat.walls++;
    H.pax.length = 0; H.sw = G.play.swing = null; H.inv = max(H.inv, 0.58); H.cd = H.buf = 0; H.cool = 0.12;
    G.stat.ult = max(G.stat.ult, n); G.stat.ults++; G.game.did('ult'); G.hud.sword(); this.egg.hop = 1;
    G.foes.blast(0, 0, 5.6, 1.1 + n * 0.43, { fire: true });
    if (pigs) { H.busy = true; H.vx = H.vz = 0; H.co = H.ride(pigs, true, n, this.orbit(H, pigs)); }
    G.hold(0.07); G.view.shake(0.5); G.audio.play('hero_big'); G.audio.play('explode'); G.fx.ring(0, 0, 5.8, { life: 0.35, color: 0xffdf70 }); return true;
  }
  land(x, z) { return [x, z]; }
  drive() { return this.G.game.quiet; }
  // 成群一块儿落地。清得快就马上接上，落单的也不会卡住下一波。
  group(a, n, pig, frog) {
    const { G } = this, F = G.foes, s = sin(a), c = cos(a), w = n > 8 ? 4 : 3;
    for (let j = 0; j < n + pig + frog; j++) {
      if (F.alive >= 42) break;
      const k = j < pig ? 'boar' : j >= n + pig ? 'frog' : 'jelly', i = j - pig;
      const side = k === 'boar' ? 2.5 : (i % w - (w - 1) * 0.5) * 1.15 + rand(-0.24, 0.24);
      let r = (this.wave === 0 ? 8.6 : 9.2) + (i < 0 ? -0.6 : Math.floor(i / w) * 0.95);
      while (r > 6 && !G.world.walk(s * (r + 0.45) + c * side, c * (r + 0.45) - s * side)) r -= 0.42;
      const f = F.add(k, s * r + c * side, c * r - s * side, { y: rand(4.5, 7.5) + j * 0.24, hard: k === 'jelly' ? 1.46 + 0.68 * this.sec : 1.08 });
      f.a = a + PI; if (k === 'boar') f.wait = rand(0.8, 1.3);
    }
  }
  call() {
    const { G } = this, w = ++this.wave; this.restart = false; this.sec = w < FIRST ? 0 : w < NIGHT ? 1 : 2;
    if (w === FIRST) { G.view.mood('gold', 4); this.say('野猪能冲过火线，趁它低头圈住它'); }
    if (w === NIGHT) { this.song = 'boss'; G.audio.music('boss'); G.view.mood('dusk', 4); this.say('蛙会跳过火墙。多烧几锅，小龙出得快'); }
    const a = w === 0 ? PI + 0.39 : PI + w * 2.32 + rand(-0.3, 0.3), late = this.left < 9;
    if (!this.sec) this.group(a, 9 + w, 0, 0);
    else if (this.sec === 1) {
      this.group(a, 8 + w % 3, 1, 0); this.group(a + PI + rand(-0.55, 0.55), 7 + w % 2, +(w >= FIRST + 3), 0);
    } else {
      for (let i = 0; i < 4; i++) this.group(a + PI / 2 * i, late ? 6 : 4 + (i % 2), +(i === 0 || i === 2 && w % 2 === 1), +(i === 1 || late && i === 3));
    }
    G.audio.play('raise', { vol: 0.58 }); G.audio.setIntensity(0.4 + this.sec * 0.27);
    this.next = this.sec === 2 ? late ? 3.25 : 5.5 : this.sec === 1 ? 7.4 : 6.6;
  }
  update(dt) {
    const { G } = this, H = G.hero, F = G.foes;
    if (H.dead) return;
    F.max = 2 + this.sec * 2;
    if (!H.front && !H.co) {
      if ((this.sup += dt) > 0.75) {
        this.sup = 0;
        const f = F.L.find((f) => f.k === 'fire');
        if (f && !G.world.walk(f.x, f.z)) F.gone(f);
        if (!f || !F.L.includes(f)) this.first();
      }
    } else this.sup = 0;
    if (this.sec === 2 && this.wave >= NIGHT) {
      this.left -= dt;
      if (this.left <= 0 && !H.co) { this.hatch(); return; }
      if (this.left < 7 && !this.rush) { this.rush = true; this.next = 0; this.egg.hop = 1; G.audio.play('roar'); this.say('蛋壳动了，再撑一下', 1.9); }
    } else if (!this.restart && this.wave >= 0 && F.alive <= 2) this.next = min(this.next, 0.46);
    if ((this.next -= dt) <= 0) this.call();
  }
  hatch() {
    const { G } = this, H = G.hero, F = G.foes, e = this.egg, me = this; G.game.quiet = true; this.fire.clear(); G.hud.goal(''); H.vx = H.vz = H.buf = H.ubuf = 0; H.busy = true; H.B.tilt = 0; H.stretch = 0; G.play.swing = null; H.sw = H.st = null; H.inv = 99; G.audio.play('winbig'); G.game.seq = (function* () {
      let t = 0; while (t < 0.9) { t += yield; e.sh = min(1, t * 1.6); if (Math.random() < 0.5) G.fx.burst(0, 1.6, 0, { n: 1, colors: [0xffe27a, 0xffffff], r: 1, speed: [0.2, 1], up: [5, 9], size: [0.12, 0.26], life: [0.3, 0.6], shape: SH.streak, g: 0 }); } e.gone = true; me.crack(); G.hud.flash(); G.view.shake(0.8); G.view.zoomPunch(0.12); G.audio.play('explode'); me.born = 0.01; me.da = 0; t = 0; while (t < 0.55) { const dt = yield; t += dt; me.born = min(1, me.born + dt * 2.4); } G.audio.play('voice', { k: 'fire', do: 'use' }); G.audio.play('burn'); G.audio.play('roar'); t = 0; const T = 1.35; while (t < T) { const dt = yield; t += dt; const a0 = me.da; me.da += dt / T * TAU * 1.1; me.blow = 1; for (let i = 0; i < (G.view.gfx.tier === 'low' ? 4 : 9); i++) { const a = me.da + rand(-0.18, 0.18), r = rand(1.2, 3); G.fx.burst(sin(a) * r, 1.3, cos(a) * r, { n: 1, colors: [0xff9129, 0xffd23a, 0xfff5ac], ang: a, spread: 0.04, speed: [16, 26], up: [-0.6, 0.8], size: [0.8, 1.7], life: [0.4, 0.65], shape: SH.fire, g: -1, drag: 1, grow: true }); } for (const f of [...F.L]) { let q = atan2(f.x, f.z); while (q < a0 - 0.25) q += TAU; if (q <= me.da + 0.2) F.die(f, q, { how: 'burn' }); } G.view.trauma = max(G.view.trauma, 0.3); } me.blow = 0; for (const f of [...F.L]) F.die(f, rand(6), { how: 'burn' }); G.audio.play('hero_yay'); t = 0; while (t < 0.6) t += yield; me.done = true;
    })();
  }
  tick(dt) {
    const { G } = this, H = G.hero, F = G.foes, e = this.egg; this.t += dt;
    if (this.done && !G.game.seq) { this.done = false; G.game.quiet = false; H.busy = false; G.game.cheer(); }
    e.fl = max(0, e.fl - dt * 4); e.sq = damp(e.sq, 1, 8, dt); e.hop = max(0, e.hop - dt * 1.6);
    if (H.dead || G.game.quiet) { this.fire.clear(); return; }
    // 合圈后紧接的一刺不再叠一行大字。隔一拍才刺的，报实际穿过的只数，串在剑上的最多八只。
    if (this.jab?.n >= 3 && !H.st) {
      const q = G.fx.texts.list.at(-1);
      if (q?.raw?.startsWith('一剑') && q.age === 0) {
        if (this.t - this.lastPot < 1) q.t = q.life;
        else { q.str = `穿过 ${this.jab.n} 只`; q.size = 24; q.pop = 1.18; }
      }
    }
    this.jab = H.st;
    for (const f of F.L) {
      if (f.st === 'go' || f.st === 'wind') f.nip = false;
      if (f.pack) this.pull(f, dt); else if (f.st !== 'spawn') this.push(f, 1.7 + f.K.r * 0.4);
    }
    if (!H.co && !this.fire.on) this.push(H, 1.9);
  }
  push(o, r) { const d = hypot(o.x, o.z); if (d < r && o.y < 1.5) { const a = atan2(o.x, o.z); o.x = r * sin(a); o.z = r * cos(a); } }
  cam(asp, tan) {
    const { G } = this, H = G.hero, ph = asp < 1, touch = G.inp.mode === 'touch', end = this.born || this.done || G.game.quiet;
    const D = ph ? max(44, (end ? 16 : 20.5) / (2 * tan * asp)) : (end ? 32 : 38 + H.len * 0.65);
    return { x: end ? 0 : H.x * (ph ? 0.6 : 0.51) + (touch && !ph ? 1.75 : 0), z: end ? 0 : H.z * 0.5 + (touch ? ph ? 2.45 : 0.85 : -0.55), D, k: 5.4, pitch: 1.12 };
  }
  meter() { return { k: this.egg.hp / HP, n: '龙蛋 ' + this.egg.hp, img: 'egg', coin: this.sec === 2 ? `${ceil(max(0, this.left))} 秒` : `${this.sec + 1}/3`, ci: this.sec === 2 ? 'sun' : 'egg' }; }
  goal(t) {
    const { G, fire: hd } = this, H = G.hero, S = G.stat;
    if (H.dead || this.t < this.mum) return '';
    if (!H.front) {
      const f = G.foes.L.find((f) => f.k === 'fire');
      if (f && G.foes.ripe(f)) return t ? '点<b>刺</b>，把火舌串上剑尖' : '对准火舌，空格<b>刺</b>上剑尖';
      if (f && !f.dive) return t ? '用<b>斩</b>把火舌打晕' : '左键<b>斩</b>，把火舌打晕';
      return this.wave < 0 ? '守住蛋，等火舌扑空' : '';
    }
    if (this.pile?.end > this.t && !H.st && S.pots < 4 && G.foes.L.some((f) => f.pack && f.dizzy)) return t ? '松开<b>烧</b>，点<b>刺</b>一串全穿' : '松开 Q，空格<b>刺</b>一串全穿';
    if (hd.cd > 0.73 && !hd.on) return t ? '松开<b>烧</b>回油，<b>斩</b>中更快' : '松开 Q 回油，左键<b>斩</b>中更快';
    if (S.pots === 1 && H.full && !hd.on) return '串得越多，油越足，火越旺';
    if (!S.pots) return hd.on ? '回到火线开头，把圈合上' : t ? '按住<b>烧</b>，推摇杆绕怪跑一圈' : '按住 Q <b>烧</b>，鼠标绕怪画一圈';
    if (H.full && !S.walls && !hd.on && this.sec === 1 && this.wave <= FIRST + 1) return t ? '危急时点<b>放</b>，整串变火墙' : '危急时按 E <b>放</b>，整串变火墙';
    return '';
  }
  target() { return null; }
  m(x, y, z, s, a = 0, sq = 1, rx = 0, rz = 0) { return M.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, a, rz)), S.set(s * (1.5 - sq * 0.5), s * sq, s * (1.5 - sq * 0.5))); }
  draw(dt) {
    const { G } = this, A = G.arch, t = this.t, e = this.egg; for (const q of this.deco) A.get(q.k).dyn.push(this.m(q.x, 0, q.z, q.s, q.a, 1 + sin(t * 1.7 + q.x) * 0.015), null, 0); A.get('nest').dyn.push(this.m(0, 0, 0, 1.25, 0.4), null, 0); const near = G.foes.L.some((f) => f.st !== 'spawn' && !(f.mad > this.t) && hypot(f.x, f.z) < 4), w = (e.sh ?? 0) * sin(t * 50) * 0.1 + sin(t * (near ? 16 : 1.6)) * (near ? 0.045 : 0.02) + e.fl * sin(t * 40) * 0.12, h = abs(sin(e.hop * PI * 2)) * e.hop * 0.7; if (!e.gone) A.get('egg').dyn.push(this.m(0, 0.25 + h, 0, 1, 0.3, e.sq, w * 0.5, w), null, e.fl * 0.7);
    // 小怪一变金就会收起血条，给烤熟的果冻本身染金。场上怪刚画完，倒着数，跳过剑上那串。
    if (this.pile?.end > t) {
      const J = A.get('jelly').dyn, L = G.foes.L; let j = J.n;
      for (let i = L.length - 1; i >= 0; i--) if (L[i].k === 'jelly') {
        j--;
        if (L[i].pack) { J.mesh.setColorAt(j, GOLD); if (L[i].pack.t > 0.16) J.flash.setX(j, J.flash.getX(j) * 0.36); }
      }
    }
    this.fire.ground(dt);
    if (this.born) { const s = 1.55 * ease.outBack(min(1, this.born)), y = 0.35 + abs(sin(t * 7)) * (this.blow ? 0.05 : 0.3); A.get('dragon').dyn.push(this.m(0, y, 0, s, this.blow ? this.da : 0, 1 + sin(t * 9) * 0.04, this.blow ? 0.12 : 0), null, 0); }
  }
  info() { return [this.sec + 1, this.wave + 1, this.egg.hp, this.G.stat.pots, this.G.stat.pot]; }
  ready() { return false; }
  // 自动试玩。只给方向和按键。试打时可把 botFire 设成 false（只斩刺）或 'tap'（乱点）。
  bot(act, skill) {
    const { G } = this, H = G.hero, F = G.foes, hd = this.fire, I = G.inp, t = this.t;
    const rate = [3.85, 5.3, 8.9][skill], delay = [0.45, 0.26, 0.07][skill];
    act.x = act.z = 0; act.skill = act.slash = act.ult = act.stab = I.stab = I.ult = false; act.aim = I.skA = null;
    if (G.game.quiet || H.dead || H.co || H.st) return;
    const face = (a) => { act.aim = a; };
    const turn = (a) => {
      act.skill = true;
      if (I.mode === 'touch') { act.x = sin(a - PI / 2) * 0.87; act.z = cos(a - PI / 2) * 0.87; }
      else face(a);
    };
    const go = (x, z, r) => {
      const d = hypot(x - H.x, z - H.z); face(atan2(x - H.x, z - H.z));
      if (d > r) { act.x = (x - H.x) / d; act.z = (z - H.z) / d; } return d;
    };
    const stab = () => { if (H.cd <= 0 && H.cool <= 0) { act.stab = I.stab = true; I.stabA = null; } };
    if (!H.front) {
      this.plan = null;
      const f = F.L.find((f) => f.k === 'fire');
      if (f) { if (!f.dive && go(f.x, f.z, 2.7) < H.len + 3.4) { if (F.ripe(f)) { if (f.st !== 'dizzy' || f.t > delay) stab(); } else act.slash = true; } return; }
    }
    if (this.plan) {
      const p = this.plan, u = t - p.t;
      if (G.stat.pots > p.pots || u > 0.21 && !hd.on || u * rate > 7.3) { this.plan = null; this.think = t + delay; }
      else { turn(p.a + u * rate); return; }
    }
    let best = null, score = -99, count = 0, near = 0, pile = null;
    for (const f of F.L) {
      if (f.k === 'fire' || f.st === 'spawn' && f.y > 6) continue;
      const d = hypot(f.x, f.z), h = hypot(H.x - f.x, H.z - f.z);
      if (f.pack && F.ripe(f)) { if (!pile || f.pack.t < pile.pack.t) pile = f; continue; }
      if (d < 4.8 && !F.ripe(f)) near++;
      let crowd = 0;
      for (const q of F.L) if (!q.pack && hypot(f.x - q.x, f.z - q.z) < H.len - 0.45) crowd++;
      const v = crowd - d * 0.52 - h * 0.33 + (f.k === 'boar' && f.st === 'wind' ? 3 : 0);
      if (v > score) { score = v; best = f; count = crowd; }
    }
    if (pile && pile.pack.t > 0.25 + delay && H.cd < 0.52) {
      const p = this.pile; if (go(p.x, p.z, H.len + 2.6) < H.len + 3.5) stab(); return;
    }
    if (pile && pile.pack.t < 0.26 + delay) return;
    if (!best) { go(-2.5, 0, 1); return; }
    const use = this.botFire !== false && this.botFire !== 'tap' && H.front;
    if (use && H.full && near >= 9 && (hd.oil < 1.35 || !skill) && !hd.wall) { act.ult = I.ult = true; return; }
    const can = use && count >= 3 && !hd.dry && hd.oil >= 6.15 / rate + 0.08 && hd.rest <= 0 && !(this.think > t);
    const dist = go(best.x, best.z, can ? 1.3 : H.len * 0.74);
    if (can && dist < H.len * (skill === 0 ? 0.87 : 0.62) + 0.4 && best.st !== 'spawn') {
      this.plan = { a: act.aim, t, pots: G.stat.pots }; turn(act.aim);
    } else if (!can && dist < H.len + 0.65) {
      if (F.ripe(best) && H.cd <= 0) stab(); else act.slash = true;
    }
    if (this.botFire === 'tap') act.skill = (t * 4) % 1 < 0.5;
  }
}

