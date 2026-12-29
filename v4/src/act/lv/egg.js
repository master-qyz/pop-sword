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
] }, WAVE = [{ jelly: 7 }, { jelly: 7, fire: 1 }, { jelly: 8, boar: 2 }, { jelly: 9, boar: 1, fire: 1 }, { jelly: 10, boar: 2, frog: 1 }, { jelly: 12, boar: 2, fire: 1, frog: 1 }, { jelly: 8, boar: 1, fire: 1 }], HP = 15, LAST = 28, WALL = 5.2;
export class Egg {
  constructor(G) { this.G = G; this.grown = 5; this.song = 'forest'; this.dead = '蛋碎了。从这一波接着守。'; this.t = 0; this.wave = -1; this.next = 1.6; this.egg = { x: 0, z: 0, hp: HP, fl: 0, sq: 1, hop: 0, k: 0 }; this.wall = 0; this.q = []; this.left = LAST; this.stingy = 9; }
  load() { this.I = this.G.world.stage(MAP); this.deco = []; for (let i = 0; i < 26; i++) { const a = i / 26 * TAU + rand(-0.06, 0.06); let r = 18; while (r > 6 && !this.G.world.walk(sin(a) * r, cos(a) * r)) r -= 0.2; if (i % 9 !== 4) this.deco.push({ k: i % 7 === 3 ? 'bale' : 'bush', x: sin(a) * (r - 0.55), z: cos(a) * (r - 0.55), s: rand(0.75, 1.15), a: rand(6) }); } this.R = { x0: -15, x1: 15, z0: -11.5, z1: 11.5 }; }
  start() { const { G } = this; Object.assign(G.stat, { egg: HP, walls: 0, burn: 0 }); G.view.mood('day', 0.01); G.hud.say('它们只盯着蛋。<b>斩</b>一刀，它才回头找你', 4.5); }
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
    const push = (o, r) => { const d = hypot(o.x, o.z); if (d < r && d > 0.01 && (o.y ?? 0) < 1.5) { o.x *= r / d; o.z *= r / d; } }; if (!H.co) push(H, 1.95); for (const f of F.L) { if (f.st !== 'spawn') push(f, 1.7 + f.K.r * 0.4); f.mad = f.fl > 0.6 ? 4.5 : max(0, (f.mad ?? 0) - dt); if (f.st === 'wind' || f.st === 'go') f.nip = false; }
    if (this.wall > 0) {
      this.wall -= dt; this.lit = min(1, (this.lit ?? 0) + dt * 2.5); const n = this.G.view.gfx.tier === 'low' ? 5 : 9, dim = min(1, this.wall); for (let i = 0; i < n; i++) if (Math.random() < 0.8 * dim) { const a = rand(TAU) * this.lit, r = WALL + rand(-0.2, 0.2); G.fx.burst(sin(a) * r, 0.2, cos(a) * r, { n: 1, colors: [0xff7a1f, 0xffd23a, 0xff5a1a], r: 0.15, speed: [0, 0.5], up: [2, 4.6], size: [0.7, 1.35], life: [0.4, 0.75], shape: SH.fire, g: -2, drag: 1, grow: true }); } for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + this.t; G.view.lights.push({ x: sin(a) * WALL, y: 1, z: cos(a) * WALL, color: 0xff8a38, r: 5, k: 0.4 * dim }); }
      for (const f of [...F.L]) { if (f.st === 'spawn' || f.y > 1.6) continue; const d = hypot(f.x, f.z); f.bw = max(0, (f.bw ?? 0) - dt); if (abs(d - WALL) < 0.75 && f.bw <= 0) { f.bw = 0.7; G.stat.burn++; F.hurt(f, 5, atan2(f.x, f.z), 2.6, { how: 'burn', fire: true }); f.mad = 0; G.audio.play('zap', { v: 0.4 }); } }
    }
  }
  cam(asp, tan) { const H = this.G.hero, D = asp < 1 ? max(42, 16 / (2 * tan * asp)) : 38 + H.len * 0.5; return { x: H.x * 0.55, z: H.z * 0.6 - 1, D: this.born ? D * 0.8 : D, k: 4 }; }
  meter() { const last = this.wave === WAVE.length - 1; return { k: this.egg.hp / HP, n: last ? '快孵出来了' : '蛋', img: 'egg', red: this.egg.hp <= 4, coin: last ? `${ceil(max(0, this.left))} 秒` : `${max(1, this.wave + 1)}/${WAVE.length}`, ci: last ? 'sun' : 'egg' }; }
  goal(t) { const H = this.G.hero; return this.wall <= 0 && H.pax.some((p) => p.k === 'fire') ? (t ? '火舌到手，点<b>放</b>烧一圈火墙' : '火舌到手，按 E <b>放</b>一圈火墙') : ''; }
  target() { return null; }
  m(x, y, z, s, a = 0, sq = 1, rx = 0, rz = 0) { return M.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, a, rz)), S.set(s * (1.5 - sq * 0.5), s * sq, s * (1.5 - sq * 0.5))); }
  draw() {
    const { G } = this, A = G.arch, t = this.t, e = this.egg; for (const q of this.deco) A.get(q.k).dyn.push(this.m(q.x, 0, q.z, q.s, q.a, 1 + sin(t * 1.7 + q.x) * 0.015), null, 0); A.get('nest').dyn.push(this.m(0, 0, 0, 1.25, 0.4), null, 0); const near = G.foes.L.some((f) => f.st !== 'spawn' && !(f.mad > 0) && hypot(f.x, f.z) < 4), w = (e.sh ?? 0) * sin(t * 50) * 0.1 + sin(t * (near ? 16 : 1.6)) * (near ? 0.045 : 0.02) + e.fl * sin(t * 40) * 0.12, h = abs(sin(e.hop * PI * 2)) * e.hop * 0.7; if (!e.gone) A.get('egg').dyn.push(this.m(0, 0.25 + h, 0, 1, 0.3, e.sq, w * 0.5, w), null, e.fl * 0.7);
    if (this.born) { const s = 1.55 * ease.outBack(min(1, this.born)), y = 0.35 + abs(sin(t * 7)) * (this.blow ? 0.05 : 0.3); A.get('dragon').dyn.push(this.m(0, y, 0, s, this.blow ? this.da : 0, 1 + sin(t * 9) * 0.04, this.blow ? 0.12 : 0), null, 0); }
  }
  info() { return [this.wave, this.egg.hp, this.wall > 0]; }
  ready() { const H = this.G.hero; return this.wall <= 0 && H.pax.some((p) => p.k === 'fire'); }
  botGoal() { const H = this.G.hero; let b = null, bv = 1e9; for (const f of this.G.foes.L) { if (f.st === 'spawn') continue; const v = hypot(f.x, f.z) + hypot(f.x - H.x, f.z - H.z) * 0.6 - (this.G.foes.ripe(f) ? 0 : 3); if (v < bv) { bv = v; b = f; } } return b ? [b.x * 1.15, b.z * 1.15] : null; }
  botCut() { return false; }
}
