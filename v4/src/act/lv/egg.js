// 守蛋。怪不理你，直奔中间那颗蛋；挨你一刀才转头找你算账。剑上有火舌的时候放，绕着蛋烧起一圈火墙，谁跨谁着。
// 前六波打光一波来一波，第七波来个没完，撑到孵出来：小龙一口火，全场烧光。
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
] }, WAVE = [{ jelly: 9 }, { jelly: 10, fire: 1 }, { jelly: 12, boar: 2 }, { jelly: 13, boar: 2, fire: 1 }, { jelly: 14, boar: 3, frog: 1 }, { jelly: 17, boar: 3, fire: 2, frog: 1 }, { jelly: 11, boar: 2, fire: 1 }], HP = 15, LAST = 28, WALL = 5.2;
export class Egg {
  constructor(G) { this.G = G; this.grown = 5; this.song = 'forest'; this.dead = '蛋碎了。从这一波接着守。'; this.t = 0; this.wave = -1; this.next = 1.6; this.egg = { x: 0, z: 0, hp: HP, fl: 0, sq: 1, hop: 0, k: 0 }; this.wall = 0; this.q = []; this.left = LAST; this.stingy = 9; }
  load() { this.I = this.G.world.stage(MAP); this.deco = []; for (let i = 0; i < 26; i++) { const a = i / 26 * TAU + rand(-0.06, 0.06); let r = 18; while (r > 6 && !this.G.world.walk(sin(a) * r, cos(a) * r)) r -= 0.2; if (i % 9 !== 4) this.deco.push({ k: i % 7 === 3 ? 'bale' : 'bush', x: sin(a) * (r - 0.55), z: cos(a) * (r - 0.55), s: rand(0.75, 1.15), a: rand(6) }); } this.R = { x0: -15, x1: 15, z0: -11.5, z1: 11.5 }; }
  start() { const { G } = this; Object.assign(G.stat, { egg: HP, walls: 0, burn: 0 }); G.view.mood('day', 0.01); G.hud.say('它们只盯着蛋。<b>斩</b>一刀，它才回头找你', 3.4); this.tr = []; }
  /** 蛋里的小龙打了个喷嚏，火星子溅到剑尖上，从此剑尖拖着一条火尾巴 */
  sneeze() { const { G } = this, H = G.hero, e = this.egg; e.hop = 1; e.sq = 0.7; G.audio.play('voice', { k: 'fire', do: 'poke' }); G.audio.play('burn'); const tx = H.x + sin(H.B.a) * H.len, tz = H.z + cos(H.B.a) * H.len; for (let i = 0; i < 18; i++) { const T = 0.34; G.fx.parts.add({ x: rand(-0.4, 0.4), y: 1.8, z: rand(-0.4, 0.4), vx: (tx + rand(-0.4, 0.4)) / T, vz: (tz + rand(-0.4, 0.4)) / T, vy: 2.4, g: 20, drag: 0, size: rand(0.5, 0.9), life: T, t: -i * 0.008, r: 1, gg: rand(0.4, 0.8), b: 0.1, a: 1, shape: SH.fire, rot: 0, spin: 0 }); } this.fz = 0.36; }
  leave() {}
  put() { const H = this.G.hero; H.x = 0; H.z = 4.2; H.a = H.B.a = PI; }
  retry() { this.egg.hp = max(this.egg.hp, 10); this.wave--; this.next = 1.4; this.q = []; this.wall = 0; this.left = LAST; this.G.stat.egg = this.egg.hp; }
  // ———— 怪盯着谁 ————
  prey(f) { return (f.k === 'jelly' || f.k === 'boar') && !(f.mad > 0) && !this.born ? this.egg : null; }
  /** 蛋挨一下 */
  nip(f) {
    if (f.nip || this.G.game.quiet) return; f.nip = true; const { G } = this, e = this.egg, n = f.k === 'boar' ? 2 : 1; e.hp = max(0, e.hp - n); G.stat.egg = e.hp; e.fl = 1; e.sq = 0.75; G.audio.play('hit'); G.audio.play('deny'); G.view.shake(0.25 + n * 0.1); G.fx.burst(0, 1.4, 0, { n: 8, colors: [0xfff2d8, 0x9be8a8, 0xff9a90], r: 0.7, speed: [2, 6], up: [3, 7], size: [0.14, 0.3], life: [0.4, 0.8], shape: SH.shard, g: 18 }); if (f.k === 'boar') { f.vx = f.vz = 0; f.hp = min(f.hp, f.K.low); f.dz = 3; G.foes.fling(f, f.dir + PI, 1.6, true); }
    if (e.hp <= 0) { G.hero.dead = true; G.audio.play('shatter'); e.gone = true; this.crack(); G.game.fall(); }
  }
  crack() { const { G } = this; G.debris.cut(G.arch.get('egg'), this.m(0, 0.25, 0, 1, 0).clone(), { x: 0, y: 1.4, z: 0 }, { x: 0.15, y: 1, z: 0.1 }, { dir: rand(6), power: 1.5, life: 1.6 }); G.fx.pop(0, 1.4, 0, 0xfff2d8, 2.4); }
  // ———— 火墙 ————
  burst(seq, n, fire) { if (!fire) return; const { G } = this; this.wall = max(this.wall, 0) * 0.4 + 7 + fire * 2.5 + n * 0.25; this.lit = 0; G.stat.walls++; G.audio.play('burn'); G.audio.play('explode', { vol: 0.5 }); G.hud.say('火墙立起来了', 1.6); }
  // ———— 每帧 ————
  update(dt) {
    const { G } = this, H = G.hero, F = G.foes, w = this.wave, last = w === WAVE.length - 1; F.max = [1, 2, 3, 3, 4, 4, 5][max(0, w)];
    if (this.q.length && (this.qt = (this.qt ?? 0) - dt) <= 0) { this.qt = last ? 0.75 : w ? 0.28 : 0.7; const k = this.q.shift(), a = this.dir + rand(-0.7, 0.7) + (Math.random() < 0.3 ? PI : 0); let r = 13; while (r > 6 && !G.world.walk(sin(a) * (r + 0.8), cos(a) * (r + 0.8))) r -= 0.5; F.add(k, sin(a) * r, cos(a) * r, { y: rand(6, 8), hard: 0.9 + w * 0.09 }); }
    if (last) { this.left -= dt; if (this.left <= 0) { this.hatch(); return; } if (!this.q.length && F.alive < 8) { this.dir += rand(1.4, 2.6); this.fill(WAVE[w]); } return; }
    if (!this.q.length && F.alive <= (w < 0 ? 99 : 1) && (this.next -= dt) <= 0) this.call();
  }
  fill(w) { for (const k in w) for (let i = 0; i < w[k]; i++) this.q.push(k); this.q.sort(() => Math.random() - 0.5); }
  call() {
    const { G } = this, e = this.egg; this.wave++; this.next = 1.3; this.dir = rand(TAU); this.fill(WAVE[this.wave]); if (this.wave) { e.hop = 1; G.audio.play('plop', { n: 2 }); G.fx.stars(0, 2.6, 0, 6, 0xffe27a); } const n = this.wave; G.audio.play('ready'); G.fx.text(0, 4, 0, n === WAVE.length - 1 ? '快孵出来了' : `第${'一二三四五六七'[n]}波`, { color: '#ffffff', size: 30, life: 1.4 });
    if (n === 1) G.hud.say('串到火舌再<b>放</b>，绕着蛋烧一圈火墙', 4); if (n === 4) G.view.mood('gold', 8); if (n === WAVE.length - 1) { G.view.mood('dusk', 5); G.audio.music('boss'); G.hud.say('撑住，孵出来就赢了', 3.4); }
  }
  hatch() {
    const { G } = this, H = G.hero, F = G.foes, e = this.egg, me = this; G.game.quiet = true; this.wall = 0; H.sw = H.st = null; H.inv = 99; G.audio.play('winbig'); G.game.seq = (function* () {
      let t = 0; while (t < 0.9) { t += yield; e.sh = min(1, t * 1.6); if (Math.random() < 0.5) G.fx.burst(0, 1.6, 0, { n: 1, colors: [0xffe27a, 0xffffff], r: 1, speed: [0.2, 1], up: [5, 9], size: [0.12, 0.26], life: [0.3, 0.6], shape: SH.streak, g: 0 }); } e.gone = true; me.crack(); G.hud.flash(); G.view.shake(0.8); G.view.zoomPunch(0.12); G.audio.play('explode'); me.born = 0.01; me.da = PI * 0; t = 0; while (t < 0.55) { const dt = yield; t += dt; me.born = min(1, me.born + dt * 2.4); } G.audio.play('voice', { k: 'fire', do: 'use' }); G.audio.play('burn'); G.audio.play('roar'); t = 0; const T = 1.35; while (t < T) { const dt = yield; t += dt; const a0 = me.da; me.da += dt / T * TAU * 1.1; me.blow = 1; for (let i = 0; i < 9; i++) { const a = me.da + rand(-0.18, 0.18), r = rand(1.2, 3); G.fx.burst(sin(a) * r, 1.3, cos(a) * r, { n: 1, colors: [0xff7a1f, 0xffd23a, 0xff3a1a], ang: a, spread: 0.04, speed: [16, 26], up: [-0.6, 0.8], size: [0.8, 1.7], life: [0.4, 0.65], shape: SH.fire, g: -1, drag: 1, grow: true }); } for (const f of [...F.L]) { let q = atan2(f.x, f.z); while (q < a0 - 0.25) q += TAU; if (q <= me.da + 0.2) F.die(f, q, { how: 'burn' }); } G.view.trauma = max(G.view.trauma, 0.3); } me.blow = 0; for (const f of [...F.L]) F.die(f, rand(6), { how: 'burn' }); G.audio.play('hero_yay'); t = 0; while (t < 0.6) t += yield; me.done = true;
    })();
  }
  tick(dt) {
    const { G } = this, H = G.hero, F = G.foes, e = this.egg; this.t += dt; if (this.done && !G.game.seq) { this.done = false; G.game.quiet = false; G.game.cheer(); } /* 上一段演完了再收尾，不然会被它顺手清掉 */ e.fl = max(0, e.fl - dt * 4); e.sq = damp(e.sq, 1, 8, dt); e.hop = max(0, e.hop - dt * 1.6);
    const push = (o, r) => { const d = hypot(o.x, o.z); if (d < r && d > 0.01 && (o.y ?? 0) < 1.5) { o.x *= r / d; o.z *= r / d; } }; if (!H.co) push(H, 1.95); for (const f of F.L) { if (f.st !== 'spawn') push(f, 1.7 + f.K.r * 0.4); f.mad = f.fl > 0.6 ? max(f.mad ?? 0, 4.5) : max(0, (f.mad ?? 0) - dt); if (f.st === 'wind' || f.st === 'go') f.nip = false; }
    if (this.fz === undefined && G.game.state === 'play' && this.t > 1.7) this.sneeze(); if (this.fz > 0 && (this.fz -= dt) <= 0) { H.wear('tail'); G.audio.play('ready'); G.fx.stars(H.x + sin(H.B.a) * H.len, 1, H.z + cos(H.B.a) * H.len, 8, 0xffa040); G.fx.text(H.x, 3, H.z, '剑尖着火了', { color: '#ffb040', size: 26, life: 1.4 }); G.hud.say('火尾巴碰到谁，谁就掉头追你', 4); } if (H.form === 'tail') this.drag(dt);
    if (this.wall > 0) {
      this.wall -= dt; this.lit = min(1, (this.lit ?? 0) + dt * 2.5); const n = this.G.view.gfx.tier === 'low' ? 5 : 9, dim = min(1, this.wall); for (let i = 0; i < n; i++) if (Math.random() < 0.8 * dim) { const a = rand(TAU) * this.lit, r = WALL + rand(-0.2, 0.2); G.fx.burst(sin(a) * r, 0.2, cos(a) * r, { n: 1, colors: [0xff7a1f, 0xffd23a, 0xff5a1a], r: 0.15, speed: [0, 0.5], up: [2, 4.6], size: [0.7, 1.35], life: [0.4, 0.75], shape: SH.fire, g: -2, drag: 1, grow: true }); } for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + this.t; G.view.lights.push({ x: sin(a) * WALL, y: 1, z: cos(a) * WALL, color: 0xff8a38, r: 5, k: 0.4 * dim }); }
      for (const f of [...F.L]) { if (f.st === 'spawn' || f.y > 1.6) continue; const d = hypot(f.x, f.z); f.bw = max(0, (f.bw ?? 0) - dt); if (abs(d - WALL) < 0.75 && f.bw <= 0) { f.bw = 0.7; G.stat.burn++; F.hurt(f, 5, atan2(f.x, f.z), 2.6, { how: 'burn', fire: true }); f.mad = 0; G.audio.play('zap', { v: 0.4 }); } }
    }
  }
  /** 火尾巴：剑尖划过的地方烧一会儿。怪踩着了就急眼，掉头追你，好一阵顾不上蛋。越到后头烧得越久 */
  drag(dt) {
    const { G } = this, H = G.hero, x = H.x + sin(H.B.a) * (H.len + 0.1), z = H.z + cos(H.B.a) * (H.len + 0.1), L = this.tr, q = L.at(-1), T = 1.7 + max(0, this.wave) * 0.32; if ((H.sw || H.st) && !H.dead && (!q || hypot(q.x - x, q.z - z) > 0.8)) { L.push({ x, z, t: 0, T: T * rand(0.85, 1.1) }); if (L.length > 90) L.shift(); G.fx.spot(x, z, 0.95, { color: 0xff6a1a, life: T, alpha: 0.8 }); }
    const low = G.view.gfx.tier === 'low'; for (const p of L) { p.t += dt; if (Math.random() < dt * (low ? 2 : 3.4) * (1 - p.t / p.T * 0.6)) G.fx.burst(p.x, 0.12, p.z, { n: 1, colors: [0xff7a1f, 0xffd23a, 0xff5a1a], r: 0.25, speed: [0, 0.4], up: [1.4, 3.2], size: [0.32, 0.62], life: [0.28, 0.5], shape: SH.fire, g: -2, drag: 1, grow: true }); } while (L.length && L[0].t > L[0].T) L.shift();
    if ((this.dt_ = (this.dt_ ?? 0) - dt) > 0) return; this.dt_ = 0.06; for (const f of G.foes.L) { if (f.st === 'spawn' || f.y > 1.2 || f.hot > this.t) continue; for (const p of L) if (hypot(f.x - p.x, f.z - p.z) < 0.75 + f.K.r) { f.hot = this.t + 5; const pig = f.k === 'boar'; if (!pig) f.mad = 3.6; f.fl = 0.55; f.burn = max(f.burn, 1.7); f.calm = false; if (!pig && f.st === 'wind' && f.pr) { G.foes.drop(f); f.st = 'go'; f.t = 0; f.wait = 0.4; } G.stat.lure = (G.stat.lure ?? 0) + 1; G.fx.ring(f.x, f.z, 1.3, { color: 0xffa040, life: 0.3 }); G.audio.play('zap', { v: 0.3 }); break; } }
  }
  cam(asp, tan) { const H = this.G.hero, D = asp < 1 ? max(42, 16 / (2 * tan * asp)) : 38 + H.len * 0.5; return { x: H.x * 0.55, z: H.z * 0.6 - 1, D: this.born ? D * 0.8 : D, k: 4 }; }
  meter() { const last = this.wave === WAVE.length - 1; return { k: this.egg.hp / HP, n: last ? '快孵出来了' : '蛋', img: 'egg', red: this.egg.hp <= 4, coin: last ? `${ceil(max(0, this.left))} 秒` : `${max(1, this.wave + 1)}/${WAVE.length}`, ci: last ? 'sun' : 'egg' }; }
  goal(t) { const H = this.G.hero; return this.wall <= 0 && H.pax.some((p) => p.k === 'fire') ? (t ? '火舌到手，点<b>放</b>烧一圈火墙' : '火舌到手，按 E <b>放</b>一圈火墙') : ''; }
  target() { return null; }
  m(x, y, z, s, a = 0, sq = 1, rx = 0, rz = 0) { return M.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, a, rz)), S.set(s * (1.5 - sq * 0.5), s * sq, s * (1.5 - sq * 0.5))); }
  draw() {
    const { G } = this, A = G.arch, t = this.t, e = this.egg; for (const q of this.deco) A.get(q.k).dyn.push(this.m(q.x, 0, q.z, q.s, q.a, 1 + sin(t * 1.7 + q.x) * 0.015), null, 0); A.get('nest').dyn.push(this.m(0, 0, 0, 1.25, 0.4), null, 0); const near = G.foes.L.some((f) => f.st !== 'spawn' && !(f.mad > 0) && hypot(f.x, f.z) < 4), w = (e.sh ?? 0) * sin(t * 50) * 0.1 + sin(t * (near ? 16 : 1.6)) * (near ? 0.045 : 0.02) + e.fl * sin(t * 40) * 0.12, h = abs(sin(e.hop * PI * 2)) * e.hop * 0.7; if (!e.gone) A.get('egg').dyn.push(this.m(0, 0.25 + h, 0, 1, 0.3, e.sq, w * 0.5, w), null, e.fl * 0.7);
    const H = G.hero; if (H.form === 'tail' && !H.dead && G.game.state !== 'title') { const r = H.len + 0.05 + (H.stretch ?? 0) * 0, y = H.B.y + H.y, x = H.x + sin(H.B.a) * r, z = H.z + cos(H.B.a) * r; G.foes.flame(x - sin(H.B.a) * 0.6, y + 0.1, z - cos(H.B.a) * 0.6, H.B.a + PI * 0, (this.fv ??= { ph: 1, puff: 0 }), 0.016, 1.05); G.view.lights.push({ x, y: 1, z, color: 0xff8a38, r: 4, k: 0.4 }); if (Math.random() < 0.5) G.fx.burst(x, y, z, { n: 1, colors: [0xff7a1f, 0xffd23a, 0xff3a1a], r: 0.2, speed: [0.1, 0.6], up: [1, 3], size: [0.4, 0.8], life: [0.25, 0.45], shape: SH.fire, g: -2, grow: true }); }
    if (this.born) { const s = 1.55 * ease.outBack(min(1, this.born)), y = 0.35 + abs(sin(t * 7)) * (this.blow ? 0.05 : 0.3); A.get('dragon').dyn.push(this.m(0, y, 0, s, this.blow ? this.da : 0, 1 + sin(t * 9) * 0.04, this.blow ? 0.12 : 0), null, 0); }
  }
  info() { return [this.wave, this.egg.hp, this.wall > 0]; }
  ready() { const H = this.G.hero; return this.wall <= 0 && H.pax.some((p) => p.k === 'fire'); }
  botGoal() { const H = this.G.hero; let b = null, bv = 1e9; for (const f of this.G.foes.L) { if (f.st === 'spawn') continue; const v = hypot(f.x, f.z) + hypot(f.x - H.x, f.z - H.z) * 0.6 - (this.G.foes.ripe(f) ? 0 : 3); if (v < bv) { bv = v; b = f; } } return b ? [b.x * 1.15, b.z * 1.15] : null; }
  botCut() { return false; }
}
