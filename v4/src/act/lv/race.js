// 野猪赛道。猪大王在前头跑，两条腿追不上。剑上串到野猪，一放就骑上去：跑得快，栅栏草垛一路撞穿，把差的距离追回来。
// 追上了砍它。挨够了它又窜出去，一共三回合。差得太远就跟丢了。
import * as THREE from 'three';
import { merge } from '../../engine/geo.js';
import { clamp, damp, rand, ease, wrapAng } from '../../engine/util.js';
import { SH } from '../../engine/fx.js';
import { Run, ss, LEN } from './run.js';
import { Chief, chop } from './chief.js';
const { sin, cos, hypot, atan2, PI, min, max, abs, floor } = Math, FAR = 130, MUD = [0x9a6238, 0xb87848, 0x7c4a2a], M = new THREE.Matrix4(), V = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
/** 三回合。lead 一开头差多远，slip 走路时一秒差出去多少，hp 这一回合要砍掉多少 */
const LAP = [
  { n: '第一圈', v: 11.5, gap: [11, 14], mix: { fence: 6, bales: 2, bushes: 2 }, atk: 1, foe: [{ jelly: 3, boar: 1 }], ft: 5, lead: 50, slip: 2.6, hp: 84 },
  { n: '第二圈', v: 13, gap: [10, 13], mix: { fence: 4, roll: 4, rocks: 2, bushes: 1 }, atk: 2, foe: [{ jelly: 4, boar: 1 }, { jelly: 3, boar: 1, frog: 1 }], ft: 5, lead: 70, slip: 3.2, hp: 118 },
  { n: '最后一圈', v: 14.5, gap: [9, 12], mix: { fence: 4, roll: 4, rocks: 3 }, atk: 3, foe: [{ jelly: 4, boar: 2 }, { jelly: 4, boar: 1, fire: 1 }], ft: 5, lead: 84, slip: 3.8, hp: 156 },
];
const height = (x, z) => { const a = abs(x), w = z / LEN * PI * 2, q = sin(w + x * 0.4) * 0.5 + sin(w * 2 - x * 0.6 + 1) * 0.3; return ss(8.7, 24, a) * 9 + q * ss(9.5, 17, a) * 1.5 + ss(8.6, 9.8, a) * 0.5; };
let GEO = null;
function meadow() {
  const X = []; for (let x = -34; x <= 34; x += abs(x) < 11 ? 1 : 2) X.push(x); const nz = 24, n = X.length, p = [], nn = [], ix = []; for (let j = 0; j <= nz; j++) for (const x of X) { const z = -LEN * j / nz, e = 0.4, dx = (height(x + e, z) - height(x - e, z)) / (2 * e), dz = (height(x, z + e) - height(x, z - e)) / (2 * e), l = hypot(dx, 1, dz); p.push(x, height(x, z), z); nn.push(-dx / l, 1 / l, -dz / l); }
  for (let j = 0; j < nz; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1; ix.push(a, b, c, b, d, c); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nn), 3)); g.setIndex(ix);
  const road = new THREE.Color(0xf0cf96), road2 = new THREE.Color(0xddb476), g1 = new THREE.Color(0x8fdc5a), g2 = new THREE.Color(0x6cc84a); return merge([{ g, c: 0xffffff, m: { k: 'grass', ink: 0 }, paint: (x, y, z, c) => { const w = z / LEN * PI * 2, a = abs(x), t = 0.5 + 0.5 * sin(x * 0.9 + sin(w) * 2) * sin(w * 3 + x * 0.4), e = 7.4 + sin(w * 2 + (x > 0 ? 1 : 3)) * 0.9; c.copy(road).lerp(road2, 0.65 * ss(0.9, 0.1, abs(abs(x - sin(w)) - 1.7)) + 0.25 * t).lerp(g1, ss(e - 0.6, e + 0.6, a)).lerp(g2, ss(e + 1, 20, a) * (0.5 + 0.5 * t)); } }]);
}
export class Race extends Run {
  constructor(G) { super(G); this.S = LAP; this.END = Infinity; this.grown = 2; this.song = 'forest'; this.dead = '没追上。从这一圈接着追。'; this.gap = LAP[0].lead; this.mt = 0; this.mtop = 1; this.near = 0; this.puff = [0xf4e2b8, 0xffffff]; this.stingy = 9; this.seen = new Set(); this.st = 0; this.pud = []; this.wet = 0; this.far = 12; }
  ground() { return (GEO ??= meadow()); }
  side() { return Array.from({ length: 22 }, (_, i) => { const x = (i & 1 ? -1 : 1) * (i < 10 ? rand(9.6, 13) : rand(12, 29)), z = -rand(LEN), r = Math.random(); return { x, z, y: height(x, z) - 0.1, s: r < 0.6 ? rand(1, 1.6) : r < 0.85 ? rand(1.1, 1.5) : 1.1, a: r < 0.85 ? rand(6) : (x > 0 ? 0.3 : -0.3), k: r < 0.6 ? 'bush' : r < 0.85 ? 'stone_' : 'bale' }; }).map((q) => (q.k === 'stone_' ? { ...q, k: 'bush' } : q)); }
  start() { const { G } = this; Object.assign(G.stat, { rides: 0, smash: 0, crash: 0, trees: 0, gates: 0, air: 0 }); G.view.mood('day', 0.01); G.hero.trek = true; const b = (this.boss = G.boss = new Chief(G, { r: 1.9, hp: LAP[0].hp, Z: -60 })); b.hurt = (n, big) => { G.audio.play('voice', { k: 'boar', do: big ? 'cut' : 'poke' }); if (b.hp <= 0) this.beaten(); }; G.hud.say('追猪大王。串到野猪，<b>放</b>出来骑上去', 4.5); }
  // ———— 泥坑、泥棒 ————
  /** 剑往泥坑里一拖就裹成大泥棒，甩十来秒泥就干了、掉光，再找下一滩。一圈比一圈大 */
  coat() {
    const { G } = this, H = G.hero, was = H.form === 'club'; this.wet = 1; if (!was) { H.wear('club'); H.blade.cs = 0.5; G.audio.play('grow'); G.fx.text(H.x, 3, H.z, this.told ? '又裹上泥了' : '剑裹上泥，成大棒了', { color: '#ffd8a8', size: 24, life: 1.2 }); if (!this.told) { this.told = true; G.hud.say('一棒把怪敲飞，撞碎前头的东西。泥干了再蹭', 4); } G.slow(0.35, 0.16); G.view.zoomPunch(0.05); }
    H.blade.cw = [0.95, 1.18, 1.42][this.sec]; Object.assign(H.fe, { reach: 0.6 + this.sec * 0.35, dmg: 1.6 + this.sec * 0.25, bat: 6 + this.sec * 1.5 }); G.audio.play('plop', { n: 1 }); G.fx.burst(H.x + sin(H.B.a) * H.len, 0.4, H.z + cos(H.B.a) * H.len, { n: 16, colors: MUD, r: 0.7, speed: [2, 7], up: [3, 9], size: [0.2, 0.5], life: [0.4, 0.8], shape: SH.puff, g: 18 });
  }
  muddy(dt) {
    const { G } = this, H = G.hero, B = H.blade, s = sin(H.B.a), c = cos(H.B.a); this.crush = H.form === 'club';
    for (const p of [...this.pud]) { p.z += this.dz; if (p.z > 16) { this.pud.splice(this.pud.indexOf(p), 1); continue; } if (H.co || H.dead || p.used) continue; const n = max(2, Math.ceil(H.len / 0.8)); for (let i = 0; i <= n; i++) { const r = H.len * i / n, x = (H.x + s * r - p.x) / p.w, z = (H.z + c * r - p.z) / p.h; if (x * x + z * z < 1) { p.used = true; this.coat(); break; } } }
    if (!this.crush) return; this.wet -= dt / 11; B.cs = damp(B.cs, B.cw * (0.62 + 0.38 * clamp(this.wet * 1.6, 0, 1)), 8, dt); if (Math.random() < dt * (H.sw ? 26 : 5)) G.fx.burst(H.x + s * (H.len + 0.6), H.B.y + 0.1, H.z + c * (H.len + 0.6), { n: 1, colors: MUD, r: 0.4, speed: [0.5, 3], up: [0, 2.5], size: [0.16, 0.34], life: [0.4, 0.7], shape: SH.puff, g: 16 });
    if (this.wet <= 0 && !H.sw && !H.st) { H.wear(null); this.crush = false; G.audio.play('crumble', { i: 0 }); G.fx.burst(H.x + s * H.len, 0.8, H.z + c * H.len, { n: 12, colors: [0xc9a078, 0xb08050, 0xe0c090], r: 0.5, speed: [1, 4], up: [1, 4], size: [0.16, 0.34], life: [0.4, 0.8], shape: SH.shard, g: 16 }); }
  }
  /** 被一棒敲飞的怪：一路撞碎，砸到猪大王也算一下 */
  flying() {
    const { G } = this, F = G.foes, b = this.boss; for (const f of [...F.L]) { if (!f.bat) continue; if (f.st !== 'air') { f.bat = 0; continue; } const a = atan2(f.vx, f.vz); for (const o of [...this.ob]) if (o.k !== 'pass' && o.k !== 'flag' && hypot(o.x - f.x, o.z - f.z) < o.r + f.K.r + 0.35) { this.break_(o, a, true); G.stat.batted = (G.stat.batted ?? 0) + 1; f.bat++; f.hp = min(f.hp, F.low(f)); f.dizzy = true; f.dz = 3.4; if (f.bat === 4) G.fx.text(f.x, 3, f.z, '一路撞穿', { color: '#ffd84a', size: 24, life: 0.9 }); }
      if (b?.on && b.st !== 'down' && hypot(b.X - f.x, b.Z - f.z) < 2.6 + f.K.r) { G.fx.hit(f.x, 1.2, f.z, a, 0xffd84a, 3); G.fx.stars(f.x, 1.6, f.z, 8, 0xffd84a); G.audio.play('thud', { vol: 1 }); G.view.shake(0.3); b.dmg(5 + this.sec * 2, true); F.die(f, a, { how: 'slash' }); } }
  }
  leave() { super.leave(); const H = this.G.hero; H.trek = false; H.B.tilt = 0; H.extra = []; }
  retry() { const { G } = this, H = G.hero; this.ob = []; this.pud = []; this.far = 14; if (H.form === 'club') this.wet = 0.6; this.v = 9; this.at = 20; this.ft = 2; this.mt = 0; this.gap = LAP[this.sec].lead * 0.8; this.near = 0; this.boss.on = false; this.boss.hp = LAP[this.sec].hp; H.trek = true; H.fly = H.board = false; H.extra = []; H.B.tilt = 0; for (let i = 0; i < 2; i++) this.put1(-30 - i * 10); }
  // ———— 摆东西 ————
  put1(z = -52) {
    const s = this.S[this.sec], L = Object.entries(s.mix); let r = rand(L.reduce((a, q) => a + q[1], 0)), k = L[0][0]; for (const [n, w] of L) { if ((r -= w) <= 0) { k = n; break; } }
    if (k === 'fence') { const hole = rand(-6, 6), full = this.sec > 0 && Math.random() < 0.4; for (let x = -7.6; x <= 7.7; x += 1.9) if (full || abs(x - hole) > 1.7) this.add('fence', x, z + rand(-0.1, 0.1), { a: rand(-0.06, 0.06), s: 1.06 }); }
    else if (k === 'bales') { for (let i = 0; i < 4 + this.sec; i++) this.add('bale', rand(-7.4, 7.4), z - rand(6), { s: rand(0.95, 1.2), a: rand(-0.7, 0.7) }); }
    else if (k === 'roll') { for (let i = 0; i < 2 + this.sec; i++) this.add('bale', rand(-7, 7), z - i * 4, { s: 1.35, a: 0, v: rand(3.5, 6) }); }
    else if (k === 'bushes') { for (let i = 0; i < 5; i++) this.add('bush', rand(-7.6, 7.6), z - rand(6), { s: rand(0.9, 1.15) }); }
    else { const hole = rand(-5, 5); for (let x = -7.8; x <= 8; x += 2.1) if (abs(x - hole) > 2.7) this.add('stone', x, z + rand(-0.4, 0.4), { s: rand(1, 1.2) }); }
  }
  broke(o, hard) { const { G } = this; if (o.k === 'fence' || o.k === 'bale') { G.stat.smash++; if (this.mt > 0) { this.row = (this.row ?? 0) + 1; if (this.row % 10 === 0) { G.fx.text(G.hero.x, 4, G.hero.z, `连撞 ${this.row} 个`, { color: '#ffd84a', size: 24 + min(14, this.row / 4), life: 1 }); G.audio.play('hero_yay'); } } } if (hard) G.view.shake(0.14); }
  // ———— 骑上去 ————
  /** 剑上有野猪、还没追上：整串放掉，换一头大的骑 */
  ult() {
    const { G } = this, H = G.hero, L = H.pax, n = L.filter((p) => p.k === 'boar').length; if (!n || this.near) return false; const all = L.length; H.pax = []; H.sw = H.st = null; G.play.swing = null; H.cd = 0; G.stat.ult = max(G.stat.ult, all); G.stat.ults++; G.stat.rides++; G.game.did('ult'); G.hud.sword(); this.row = 0;
    this.mt = this.mtop = min(14, max(0, this.mt) * 0.5 + 4.6 + n * 1.8 + (all - n) * 0.35); G.hud.banner([{ k: 'boar', n }], all - n, false); G.audio.play('hero_big'); G.audio.play('charge'); G.audio.play('voice', { k: 'boar', do: 'use' }); G.slow(0.4, 0.14); G.view.zoomPunch(0.1); G.hud.flash(); G.foes.blast(H.x, H.z, 4.4 + all * 0.15, 2.2, { flat: true }); G.fx.ring(H.x, H.z, 5, { color: 0xffffff, life: 0.4 }); H.inv = 0.6; this.pop = 0; if (all - n >= 3 || L.some((p) => p.k === 'fire')) this.hot = L.some((p) => p.k === 'fire'); return true;
  }
  get riding() { return this.mt > 0; }
  guard() { if (!this.riding) return false; this.mt = max(0.01, this.mt - 1.2); this.G.view.shake(0.3); this.G.audio.play('thud', { vol: 0.8 }); return true; }
  off() { const { G } = this, H = G.hero; this.mt = 0; this.hot = false; H.board = H.fly = false; H.extra = []; H.B.tilt = 0; H.inv = max(H.inv, 0.6); G.fx.pop(H.x, 1.2, H.z, 0x5a7bf0, 2.4); G.debris.cut(G.arch.get('boar'), this.m(H.x, 0, H.z, 1.9, PI).clone(), { x: H.x, y: 1, z: H.z }, { x: 0.3, y: 1, z: 0 }, { dir: 0, power: 1.4 }); G.audio.play('plop', { n: 2 }); }
  // ———— 每帧 ————
  update(dt) {
    const { G } = this, H = G.hero, F = G.foes, s = this.S[this.sec], b = this.boss; F.max = s.atk; if ((this.far -= this.v * dt) <= 0) { const first = !this.told; this.pud.push({ x: first ? 0 : rand(-5, 5), z: -46, w: first ? 7.6 : rand(2.2, 3), h: first ? 2.2 : rand(1.5, 2), a: rand(-0.3, 0.3), g: 1 }); this.far = first ? 30 : this.wet < 0.4 ? rand(20, 30) : rand(50, 70); }
    this.at -= this.v * dt; if (this.at <= 0 && !(this.near && this.sec < 1)) { this.put1(); this.at = rand(...s.gap) * (this.near ? 1.7 : 1); }
    // 怪：赛道上一直有野猪可串；没得骑的时候多来点
    if (!H.co) this.ft -= dt * (this.riding ? 0.6 : 1); if (this.ft <= 0) { this.ft = s.ft; this.foes(); } if (!this.near && !this.riding && !H.pax.some((p) => p.k === 'boar') && !F.L.some((f) => f.k === 'boar')) { this.need = (this.need ?? 0) + dt; if (this.need > 0.8) { this.need = 0; F.add('boar', rand(-6, 6), rand(-17, -13), { st: 'go', y: 0, hard: 0.8 + this.sec * 0.12 }); } }
    if (this.riding) { this.mt -= dt; if (this.mt <= 0) this.off(); }
    if (!this.near) {
      this.gap += (this.riding ? -(this.v - 9.2) : s.slip) * dt; if (this.gap <= 0) { this.gap = 0; this.meet(); } else if (this.gap > FAR) { this.dead = '跟丢了。从这一圈接着追。'; H.dead = true; G.game.fall(); }
      if (this.gap > FAR * 0.75 && !this.warned) { this.warned = true; G.hud.say('快跟丢了，找头野猪骑上去', 3); } if (this.gap < FAR * 0.6) this.warned = false;
    } else this.king(dt);
  }
  meet() { const { G } = this, b = this.boss; if (this.riding) this.off(); this.near = 0.01; b.on = true; b.Z = -30; b.X = 0; b.st = 'in'; b.t = 0; b.hp = b.max = LAP[this.sec].hp; b.k = 0; G.audio.play('boss_growl', { i: 2 }); G.audio.music('boss'); G.hud.say(['追上了，<b>斩</b>它', '又追上了，小心它掉头冲', '最后一回合'][this.sec], 2.6); this.ob = this.ob.filter((o) => o.z > -30); }
  king(dt) {
    const { G } = this, H = G.hero, b = this.boss; this.near += dt; b.t += dt; const home = -6.4, go = (st) => { b.st = st; b.t = 0; };
    if (b.st === 'in') { b.Z = damp(b.Z, home, 2.6, dt); if (b.t > 1.2) go('run'); }
    else if (b.st === 'run') { b.Z = damp(b.Z, home, 3, dt); b.X = damp(b.X, clamp(sin(this.near * 0.9) * 5.4, -6, 6), 2, dt); if (b.t > (this.sec ? 1.3 : 1.7)) { const k = b.k++ % 3; go(k === 1 ? 'mud' : 'aim'); if (b.st === 'aim') { b.dir = atan2(H.x - b.X, H.z - b.Z); if (abs(b.dir) > 1) b.dir = Math.sign(b.dir) * 1; b.w = G.fx.warn('line', b.X, b.Z, { len: 17, half: 1.7, ang: b.dir, life: 0.95 }); G.audio.play('charge', { v: 1 }); } else for (let i = 0; i < 3 + this.sec; i++) this.mud(b, i); } }
    else if (b.st === 'aim') { b.sq = 0.85 + 0.06 * sin(b.t * 34); if (b.t > 0.95) { go('dash'); G.audio.play('voice', { k: 'boar', do: 'use' }); G.view.shake(0.4); } }
    else if (b.st === 'dash') { b.X += sin(b.dir) * 25 * dt; b.Z += cos(b.dir) * 25 * dt; if (hypot(H.x - b.X, H.z - b.Z) < 2.3) H.hit(b.dir, null); if (abs(b.X) > 7.6) { b.X = clamp(b.X, -7.6, 7.6); } if (b.Z > 5 || b.t > 0.6) { go('tired'); G.view.shake(0.5); G.audio.play('thud', { vol: 1 }); G.fx.dust(b.X, 0.2, b.Z, 8, 1.2); } }
    else if (b.st === 'tired') { b.Z = min(5.2, b.Z); if (b.t > 1.9 - this.sec * 0.25) go('back'); }
    else if (b.st === 'back') { b.Z = damp(b.Z, home, 2.2, dt); if (b.t > 0.9) go('run'); }
    else if (b.st === 'mud' && b.t > 1.3) go('run');
    // 老砍不动它，就又让它溜了
    if (this.near > 34) { this.near = 0; b.on = false; this.gap = 26; G.audio.music('forest'); G.hud.say('让它溜了，再追', 2.4); }
  }
  /** 往后蹬泥巴 */
  mud(b, i) { const { G } = this, H = G.hero, x = clamp(H.x + (i ? rand(-4, 4) : 0), -8, 8), z = clamp(H.z + (i ? rand(-3, 2) : 0), -5, 6), T = 0.85 + i * 0.12; (this.clods ??= []).push({ x0: b.X, z0: b.Z + 1.6, x, z, t: 0, T, w: G.fx.warn('circle', x, z, { r: 1.6, life: T }) }); }
  /** 这一回合打够了 */
  beaten() {
    const { G } = this, b = this.boss, H = G.hero; b.w && (b.w.cancelled = true); if (this.sec >= this.S.length - 1) { this.finale(); return; }
    G.audio.play('boss_growl', { i: 3 }); G.audio.music('forest'); G.view.shake(0.7); G.slow(0.35, 0.4); G.fx.crash(b.X, b.Z, 0, -1, 2); b.on = false; b.st = 'flee'; b.t = 0; this.near = 0; this.sec++; this.gap = LAP[this.sec].lead; this.at = 22; for (let i = 0; i < 3; i++) G.foes.drops.push({ x: b.X + rand(-1.5, 1.5), z: b.Z + 1, y: 1.5, vy: 7, t: 0 }); H.gain(8); G.hud.say(['', '它又窜了。滚下来的草垛能<b>斩</b>开', '它急了，最后一圈'][this.sec], 3.2); if (this.sec > 1) G.view.mood('gold', 5);
  }
  finale() { const { G } = this, b = this.boss; G.game.quiet = true; G.hud.goal(''); G.foes.rout(); this.ob = this.ob.filter((o) => o.z > 0); if (this.riding) this.off(); b.st = 'down'; b.t = 0; G.audio.play('boss_growl', { i: 3 }); chop(G, { at: () => ({ x: b.X, z: b.Z }), stand: 7.6, cut: (p, a) => { b.gone = true; this.stop = true; G.debris.cut(G.arch.get('boar'), this.m(p.x, 0, p.z, 3, PI).clone(), { x: p.x, y: 2, z: p.z }, { x: cos(a), y: 0, z: -sin(a) }, { dir: a + PI / 2, power: 1.5, life: 2.2, big: true }); this.crown = { x: p.x, y: 4, z: p.z, vx: 0, vy: 15, t: 0 }; for (let i = 0; i < 4; i++) G.fx.burst(p.x + rand(-2, 2), rand(1, 4), p.z, { n: 10, colors: [0xffe27a, 0xffffff, 0x9fb4ff], r: 1.4, speed: [3, 11], up: [3, 12], size: [0.3, 0.7], life: [0.6, 1.1], shape: SH.star, g: 9 }); }, then: () => { G.game.quiet = false; G.game.cheer(); } }); b.Z = clamp(b.Z, -9, -3); }
  tick(dt) {
    const { G } = this, H = G.hero, F = G.foes, b = this.boss; super.tick(dt); this.muddy(dt); this.flying(); if (this.riding) this.v = damp(this.v, this.S[this.sec].v + 9, 3, dt); for (const f of F.L) if (f.z > 12) F.gone(f);
    if (b.st === 'flee') { b.Z -= (14 + b.t * 40) * dt; b.t += dt; if (b.Z < -60) b.st = ''; } if (b.st === 'down') b.X = damp(b.X, clamp(b.X, -4, 4), 3, dt); const i = G.inp; if (H.trek && !H.sw && !H.st && !H.co && hypot(i.x, i.z) < 0.25) H.a += wrapAng(PI - H.a) * min(1, dt * 7);
    if (this.riding && !H.co) { this.pop = min(1, this.pop + dt * 5); const s = 1.9 * ease.outBack(this.pop), g = abs(sin(this.t * 17)) * 0.22, last = this.mt < 1.2 && sin(this.t * 30) > 0; H.board = H.fly = true; H.y = s * 0.82 + g; H.B.tilt = 0.2; if (!H.sw && !H.st) H.a += wrapAng(PI - H.a) * min(1, dt * 9); H.extra = [{ k: 'boar', s: s * (last ? 0.94 : 1), a: PI + clamp(-H.vx * 0.05, -0.4, 0.4), x: H.x, y: g, z: H.z, sq: 1, rx: sin(this.t * 17) * 0.09 }];
      if ((this.sn = (this.sn ?? 0) + dt) > 0.45) { this.sn = 0; this.seen.clear(); } const n = F.blast(H.x, H.z - 0.6, 2, 0.9, { flat: true, seen: this.seen, fire: this.hot }); if (n) { G.view.shake(0.14); G.audio.play('slice', { n }); } if (this.hot) G.fx.burst(H.x + rand(-0.6, 0.6), 0.5, H.z + 1.2, { n: 2, colors: [0xff7a1f, 0xffd23a, 0xff3a1a], r: 0.6, speed: [0.2, 1], up: [1, 4], size: [0.5, 1], life: [0.3, 0.6], shape: SH.fire, g: -2, grow: true }); }
    for (const c of [...(this.clods ?? [])]) { c.t += dt; if (c.t < c.T) continue; this.clods.splice(this.clods.indexOf(c), 1); G.fx.burst(c.x, 0.3, c.z, { n: 12, colors: [0xa8683c, 0xc98a5a, 0x7c4a34], r: 0.6, speed: [2, 6], up: [3, 7], size: [0.2, 0.45], life: [0.4, 0.8], shape: SH.shard, g: 18 }); G.fx.ring(c.x, c.z, 1.8, { color: 0xf4e2b8, life: 0.3 }); G.audio.play('thud', { vol: 0.6 }); if (hypot(H.x - c.x, H.z - c.z) < 1.65) H.hit(atan2(H.x - c.x, H.z - c.z), null); this.pud.push({ x: c.x, z: c.z, w: 1.7, h: 1.4, a: rand(-0.4, 0.4), g: 0 }); }
    const w = this.crown; if (w) { w.t += dt; w.vy -= 24 * dt; w.y += w.vy * dt; if (w.y < 0.1) { w.y = 0.1; w.vy = abs(w.vy) > 3 ? -w.vy * 0.35 : 0; } w.z = damp(w.z, H.z - 2.2, 1.6, dt); w.x = damp(w.x, H.x, 1.6, dt); }
  }
  spray(dt) {
    const { G } = this, H = G.hero; if (G.game.look !== 2 && !H.co && Math.random() < dt * (this.riding ? 46 : 12)) G.fx.dust(H.x + rand(-0.4, 0.4), 0.15, H.z + (this.riding ? 1.5 : 0.5), 1, this.riding ? 0.7 : 0.3, 0xf4e2b8);
    if (this.riding && Math.random() < dt * 40) G.fx.parts.add({ x: rand(-13, 13), y: rand(0.6, 3), z: rand(-20, -8), vx: 0, vy: 0, vz: this.v * 2.1, g: 0, drag: 0, size: rand(0.2, 0.34), life: rand(0.4, 0.7), t: 0, r: 1, gg: 1, b: 1, a: 0.8, shape: SH.streak, rot: 0, spin: 0, stretch: 0.2 });
  }
  wall() {}
  cam(asp, tan) { const H = this.G.hero, D0 = asp < 1 ? max(32, 12.5 / (2 * tan * asp)) : 33 + H.len * 0.4; return { x: H.x * (asp < 1 ? 0.72 : 0.34), z: asp < 1 ? -4.5 : -3.9, D: D0 * (this.riding ? 1.1 : this.near ? 1.06 : 1), k: 4, pitch: asp < 1 ? 0.8 : 0.72 }; }
  meter() { const b = this.boss; return this.near ? { k: b.hp / b.max, n: '猪大王', img: 'boar', red: true, coin: `${this.sec + 1}/3`, ci: 'boar' } : { k: 1 - this.gap / FAR, n: `还差 ${Math.ceil(this.gap)} 米`, img: 'boar', coin: this.riding ? `骑 ${Math.ceil(this.mt)} 秒` : `${this.sec + 1}/3`, ci: 'boar' }; }
  goal(t) { const { G } = this, H = G.hero; return !this.near && !this.riding && H.pax.some((p) => p.k === 'boar') ? (t ? '野猪到手，点<b>放</b>骑上去' : '野猪到手，按 E <b>放</b>出来骑') : ''; }
  under(t) {
    const { G } = this, A = G.arch, b = this.boss; for (const p of this.pud) { p.g = min(1, (p.g || 0) + 0.08); const k = p.g * (p.used ? 0.8 : 1); A.get('mudpit').dyn.push(M.compose(V.set(p.x, 0.015, p.z), Q.setFromAxisAngle(UP, p.a), S.set(p.w * k, 1, p.h * k)), null, 0); } if (!b || b.gone) { const w = this.crown; if (w) A.get('crown').dyn.push(this.m(w.x, w.y, w.z, 2.6, w.t * 3, 1, w.y > 0.3 ? w.t * 5 : 0), null, 0); return; } if (!b.on && b.st !== 'flee') return; const run = b.st !== 'tired' && b.st !== 'down', g = run ? abs(sin(t * 15)) * 0.35 : 0, a = b.st === 'dash' || b.st === 'aim' || b.st === 'tired' ? b.dir : PI + sin(t * 2) * 0.12, w = run ? 0 : sin(t * 8) * 0.12, s = 3; b.a += wrapAng(a - b.a) * 0.25; A.get('boar').dyn.push(this.m(b.X, g, b.Z, s, b.a, b.sq, run ? sin(t * 15) * 0.08 : 0, w), null, max(b.fl * 0.7, b.st === 'aim' ? 0.2 + 0.15 * sin(t * 30) : 0)); A.get('crown').dyn.push(this.m(b.X + sin(b.a) * 1.0, g + 3.35 * b.sq, b.Z + cos(b.a) * 1.0, 1.7, b.a, 1, 0, w), null, 0); if (!run) G.foes.stars(b.X, 5, b.Z, 2, 0);
    for (const c of this.clods ?? []) { const k = c.t / c.T; A.get('clod').dyn.push(this.m(c.x0 + (c.x - c.x0) * k, 1 + 4.5 * 4 * k * (1 - k) * 0.6, c.z0 + (c.z - c.z0) * k, 0.55, c.t * 7), null, 0); } if (run && Math.random() < 0.4) G.fx.dust(b.X, 0.2, b.Z + 1.8, 1, 0.8, 0xf4e2b8);
  }
  info() { return [this.sec, this.near ? 'near' : 'far', this.riding]; }
  ready() { const H = this.G.hero; return this.near ? H.pax.length >= 4 && this.boss.near(H, 6) !== null : !this.riding && H.pax.some((p) => p.k === 'boar'); }
  want() { return this.near || this.riding ? null : this.G.hero.pax.some((p) => p.k === 'boar') ? null : new Set(['boar']); }
  botGoal() { const H = this.G.hero, b = this.boss; if (this.near && b.on) return [b.X, b.Z + 3.4]; if (!this.riding && this.G.foes.L.length) return null; const g = super.botGoal(); if (this.wet < 0.35) { const p = this.pud.find((p) => !p.used && p.z < H.z + 1 && p.z > H.z - 14); if (p) g[0] = p.x; } return g; }
  botCut() { const H = this.G.hero; return this.ob.some((o) => (o.k === 'fence' || o.k === 'bale') && hypot(o.x - H.x, o.z - H.z) < H.len + 2 && o.z < H.z + 1) || this.boss.near(H, H.len + 1) !== null; }
}
