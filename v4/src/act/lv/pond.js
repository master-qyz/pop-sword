// 蛙塘。水上全是荷叶，站久了会沉；往边上推就蹦到旁边那片，隔得远的用刺冲过去、用蛙跳过去。
// 四个角上四朵大花苞，劈开就成了不沉的荷花台。四朵全开，蛙大王下来：它砸到哪片，哪片就沉。
import * as THREE from 'three';
import { C } from '../../island.js';
import { clamp, damp, rand, ease, pick, wrapAng } from '../../engine/util.js';
import { SH } from '../../engine/fx.js';
import { Chief, chop } from './chief.js';
const { sin, cos, hypot, atan2, PI, min, max, abs, floor } = Math, M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), E = new THREE.Euler(0, 0, 0, 'YXZ');
const MAP = { biome: 'meadow', mood: 'day', id: 3, rows: [
  '    ~~~~~~~~~~~~~    ',
  '  ~~~~~~~~~~~~~~~~~  ',
  ' ~~~~~~~~~~~~~~~~~~~ ',
  ' ~~~~~~~~~~~~~~~~~~~ ',
  ' ~~~~~~~~~~~~~~~~~~~ ',
  ' ~~~~~~~~~~~~~~~~~~~ ',
  ' ~~~~~~~~~~~~~~~~~~~ ',
  ' ~~~~~~~~~~~~~~~~~~~ ',
  ' ~~~~~~~~~~~~~~~~~~~ ',
  ' ~~~~~~~~~~~~~~~~~~~ ',
  ' ~~~~~~~~~~~~~~~~~~~ ',
  ' ~~~~~~~~~~~~~~~~~~~ ',
  ' ~~~~~~~~~~~~~~~~~~~ ',
  '  .................  ',
  '    .............    ',
] }, PADS = [[-6.4, 5.4, 2.5], [0, 4.9, 2.8], [6.4, 5.4, 2.5], [-10.6, 0.9, 2.7, 1], [-3.7, 0.2, 2.4], [3.7, 0.2, 2.4], [10.6, 0.9, 2.7, 1], [-7.4, -4.2, 2.4], [0, -4.6, 3.3], [7.4, -4.2, 2.4], [-10.4, -8.9, 2.7, 1], [-3.9, -9, 2.4], [3.9, -9, 2.4], [10.4, -8.9, 2.7, 1]], HOLD = 3.4, DOWN = 3.2;
export class Pond {
  constructor(G) { this.G = G; this.grown = 4; this.song = 'forest'; this.dead = '掉进塘里了。从开着的花接着打。'; this.t = 0; this.next = 1.4; this.opened = 0; this.stingy = 9; }
  load() {
    const { G } = this, I = (this.I = G.world.stage(MAP)), z0 = 0.4; this.pads = G.world.pads = PADS.map(([x, z, r, bud], i) => ({ i, x, z: z + z0, r, bud: bud ? { hp: 7, sq: 1 } : null, fix: false, up: true, load: 0, t: 0, y: 0, a: rand(6), ph: rand(6), kick: 0 })); this.R = { x0: -13, x1: 13, z0: -11, z1: 7.5 };
    this.reeds = [[-14.6, 6.6], [14.4, 7], [-14.8, -5.2], [14.7, -4.6], [-6.9, -11.6], [7, -11.8], [0.3, -11.9], [-12.8, 9.6], [12.6, 9.8]].map(([x, z]) => ({ x, z, s: rand(1, 1.45), a: rand(-0.6, 0.6) }));
  }
  start() { const { G } = this; Object.assign(G.stat, { sunk: 0, hops: 0, buds: 0 }); G.view.mood('day', 0.01); G.hud.say('劈开四朵大花苞。荷叶站久了会沉', 4.5); this.boss = G.boss = new Chief(G, { r: 1.9, hp: 230, X: 0, Z: -30, y: 20 }); this.boss.hurt = (n, big) => { G.audio.play('voice', { k: 'frog', do: big ? 'cut' : 'poke' }); if (this.boss.hp <= 0) this.finale(); else if (this.boss.hp < 115 && !this.boss.phase) { this.boss.phase = 1; G.audio.play('boss_growl', { i: 3 }); G.hud.say('它急了，会连着跳', 2.2); } }; }
  // ———— 舌头剑 ————
  /** 面前那片叶子上蹲着一只蛙，斩它一下（或者等它憋不住），它一口舔上来，剑就成了舌头：甩出去老长，粘着谁就把谁拽到跟前 */
  lick(dt) {
    const { G } = this, H = G.hero, F = G.foes; if (this.gave) { if (this.gave > 0 && (this.gave -= dt) <= 0) { this.gave = -1; H.wear('tongue'); this.grade(); G.audio.play('grow'); G.audio.play('plop', { n: 3 }); G.view.zoomPunch(0.05); G.fx.text(H.x, 3, H.z, '剑变成舌头了', { color: '#ffb0c4', size: 26, life: 1.4 }); G.hud.say('远远地<b>斩</b>，粘住了拽过来', 3.6); } return; }
    if (!this.giver) { const p = this.pads[1]; this.giver = F.add('frog', p.x, p.z - 0.4, { st: 'go', y: 0, calm: 1 }); this.giver.a = 0; return; }
    const f = this.giver; f.wait = max(f.wait, 1); if (F.L.includes(f) && f.hp >= f.top && this.t < 8 && !H.pax.length) return; const x = f.x, z = f.z, tx = H.x + sin(H.B.a) * H.len, tz = H.z + cos(H.B.a) * H.len, T = 0.3; G.audio.play('voice', { k: 'frog', do: 'use' }); G.slow(0.4, 0.35); for (let i = 0; i < 24; i++) G.fx.parts.add({ x, y: 1, z, vx: (tx - x) / T + rand(-1, 1), vz: (tz - z) / T + rand(-1, 1), vy: 3, g: 20, drag: 0, size: rand(0.3, 0.55), life: T, t: -i * 0.006, r: 1, gg: rand(0.45, 0.7), b: 0.68, a: 1, shape: SH.puff, rot: 0, spin: 0 }); this.gave = 0.32;
  }
  /** 每开一朵花，舌头长一截、甩得更远 */
  grade() { const H = this.G.hero, n = min(4, this.opened); if (H.form !== 'tongue') return; H.fe.shoot = [2, 2.7, 3.4, 4.2, 4.6][n]; H.blade.cs = 1 + n * 0.12; }
  /** 拽过来落在哪儿：你脚下这片叶子上，剑前头；前头是水就挨着往两边放，不往人身上砸 */
  haul(f, i) { const { G } = this, H = G.hero, p = this.on(H.x, H.z), a = H.sw?.d ?? H.a, sg = i % 2 ? -1 : 1; let b = null, bv = -1e9; for (const q of [0, 0.35, -0.35, 0.75, -0.75, 1.2, -1.2, 1.7, -1.7, 2.3, -2.3, PI]) for (const r of [2.3, 1.75, 1.35]) { const x = H.x + sin(a + q) * r, z = H.z + cos(a + q) * r; if (p && hypot(x - p.x, z - p.z) > p.r - 0.45) continue; const v = r * 0.5 - abs(q) + (q * sg > 0 && i ? 0.5 : 0); if (v > bv) { bv = v; b = [x, z]; } } return b ?? (p ? [p.x, p.z] : [H.x + sin(a) * 1.9, H.z + cos(a) * 1.9]); }
  leave() { const { G } = this; G.world.pads = null; G.hero.fly = false; }
  retry() { const { G } = this, b = this.boss, on = b.on; for (const p of this.pads) { p.up = true; p.load = 0; p.y = 0; } this.hop = null; G.hero.fly = false; this.next = 1; if (on) { b.hp = max(b.hp, b.phase ? 114 : 230); b.st = 'sit'; b.t = 0; b.y = 0; b.X = 0; b.Z = -4.2; } }
  put() { const H = this.G.hero, f = this.pads.find((p) => p.fix); H.x = f ? f.x : 0; H.z = f ? f.z : this.I.Z(13); H.ox = H.x; H.oz = H.z; H.a = H.B.a = PI; }
  on(x, z, m = 0) { return this.pads.find((p) => p.up && hypot(x - p.x, z - p.z) < p.r - m) ?? null; }
  // ———— 花苞 ————
  slash(hx, hz, a0, a1, len) {
    const s = this.G.hero.sw ?? (this.uw ??= {}); for (const p of this.pads) { const b = p.bud; if (!b || !p.up || (s.bud ??= new Set()).has(p)) continue; const d = hypot(p.x - hx, p.z - hz); if (d - 0.7 > len) continue; const pad = atan2(0.8, max(d, 0.4)); let t = atan2(p.x - hx, p.z - hz); while (t < a0 - pad) t += PI * 2; if (t > a1 + pad) continue; s.bud.add(p); b.hp -= this.G.hero.co ? 2 : 1; b.sq = 0.7; const { G } = this; G.fx.hit(p.x, 1, p.z, t, 0xffc0dc, 2); G.audio.play('cutsoft'); G.hold(0.04); G.fx.leaves(p.x, 1.2, p.z, 4, [0xff8fb8, 0xffc8dc, 0xffffff]); if (b.hp <= 0) this.bloom(p); }
  }
  bloom(p) {
    const { G } = this; p.bud = null; p.fix = true; p.up = true; p.load = 0; p.born = 0; this.opened++; G.stat.buds = this.opened; G.audio.play('pick'); G.audio.play('winbig', { v: 0.5 }); G.audio.play('hero_yay'); G.slow(0.4, 0.3); G.view.shake(0.4); G.fx.ring(p.x, p.z, 5, { color: 0xffb0d0, life: 0.6 }); G.fx.leaves(p.x, 1.4, p.z, 26, [0xff8fb8, 0xffc8dc, 0xffffff, 0xffe27a]); G.fx.stars(p.x, 2, p.z, 12, 0xffe27a); G.foes.blast(p.x, p.z, 4.5, 0, { flat: true }); for (let i = 0; i < 2; i++) G.foes.drops.push({ x: p.x + rand(-1, 1), z: p.z + rand(-1, 1), y: 1, vy: 7, t: 0 }); G.hero.gain(7); this.grade();
    G.fx.text(p.x, 3.4, p.z, this.opened < 4 ? `开了 ${this.opened} 朵` : '全开了', { color: '#ffd0e4', size: 28, life: 1.3 }); if (this.opened === 4) this.arrive();
  }
  arrive() { const { G } = this, b = this.boss; for (const f of [...G.foes.L]) if (f.st !== 'spawn') G.foes.blast(f.x, f.z, 0.5, 1, { flat: true }); b.on = true; b.st = 'fall'; b.t = 0; b.X = 0; b.Z = -4.2; b.y = 26; b.k = 0; G.audio.music('boss'); G.audio.play('boss_growl', { i: 2 }); G.view.mood('gold', 6); G.fx.warn('circle', b.X, b.Z, { r: 3.3, life: 1.2 }); G.hud.say('蛙大王下来了，它砸哪片，哪片就沉', 3.4); }
  // ———— 掉水里 ————
  splash(x, z, k = 1) { const { G } = this; G.fx.burst(x, 0.1, z, { n: 12 * k, colors: [0xffffff, 0x9fe4ff, 0x5cc8f5], r: 0.5 * k, speed: [1, 4 * k], up: [4, 8 * k], size: [0.2, 0.45 * k], life: [0.4, 0.8], shape: SH.puff, g: 16 }); G.fx.ring(x, z, 2.2 * k, { color: 0xffffff, life: 0.5 }); G.audio.play('ashore'); }
  drown(f) { this.splash(f.x, f.z, 0.8); this.G.foes.gone(f); }
  sink(p) { if (!p.up || p.fix) return; const { G } = this, H = G.hero, here = this.on(H.x, H.z) === p && !H.co && !this.hop && !H.st; p.up = false; p.t = 0; this.splash(p.x, p.z, 1.6); for (const f of [...G.foes.L]) if (f.y < 1 && f.st !== 'spawn' && f.st !== 'air' && hypot(f.x - p.x, f.z - p.z) < p.r) { if (f.K.small) this.drown(f); else G.world.clamp(f, 0.4); } if (here) this.fall(); }
  fall() { const { G } = this, H = G.hero, x = H.x, z = H.z; this.splash(x, z, 1.3); H.ox = undefined; G.world.clamp(H, 0.5); H.inv = 0; H.hit(atan2(H.x - x, H.z - z), null); H.vx = H.vz = 0; G.stat.sunk++; H.y = 1.2; G.game.see?.(); }
  // ———— 每帧 ————
  update(dt) {
    const { G } = this, H = G.hero, F = G.foes, b = this.boss, n = this.opened; this.lick(dt); F.max = b.on ? 1 : 1 + n; const want = b.on ? 5 + b.phase * 2 : 7 + n * 2;
    if (F.alive < want && (this.next -= dt) <= 0) { this.next = b.on ? 1.5 : 0.8; const c = {}; for (const f of F.L) c[f.k] = (c[f.k] ?? 0) + 1; const k = (c.frog ?? 0) < 1 + (n > 1 && !b.on ? 1 : 0) && Math.random() < 0.5 ? 'frog' : n > 2 && !c.fire && !b.on && Math.random() < 0.3 ? 'fire' : 'jelly'; for (let i = 0; i < (k === 'jelly' ? 2 : 1); i++) { const p = pick(this.pads.filter((p) => p.up && hypot(p.x - H.x, p.z - H.z) < 13 && !(p === this.on(H.x, H.z) && k !== 'jelly'))); if (p) { const a = rand(6), r = rand(p.bud ? 1.2 : 0, p.r - 0.8); F.add(k, p.x + sin(a) * r, p.z + cos(a) * r, { y: rand(8, 11), hard: 1.1 + n * 0.14 }); } } }
    if (b.on) this.king(dt);
  }
  king(dt) {
    const { G } = this, H = G.hero, b = this.boss; b.t += dt; const go = (st) => { b.st = st; b.t = 0; }, land = () => { b.y = 0; b.sq = 0.45; G.view.shake(0.8); G.audio.play('boss_fist', { i: 1 }); G.audio.play('thud', { vol: 1 }); this.splash(b.X, b.Z, 2.2); G.fx.ring(b.X, b.Z, 5, { color: 0xd8ffb0, life: 0.4 }); if (hypot(H.x - b.X, H.z - b.Z) < 3.4 && H.y < 1.4) H.hit(atan2(H.x - b.X, H.z - b.Z), null); const p = this.pads.find((p) => p.up && hypot(p.x - b.X, p.z - b.Z) < p.r + 0.4); if (p && !p.fix) p.doom = 1.5; };
    if (b.st === 'fall') { b.y = max(0, 26 - b.t * b.t * 26); if (b.y <= 0) { land(); go('rest'); b.rest = 1.6; } }
    else if (b.st === 'rest') { if (b.t > b.rest) go('sit'); }
    else if (b.st === 'sit') { b.a += wrapAng(atan2(H.x - b.X, H.z - b.Z) - b.a) * min(1, dt * 6); if (b.t > 0.5) { const k = b.k++ % 4; if (k === 2) { go('lick'); b.dir = atan2(H.x - b.X, H.z - b.Z); b.w = G.fx.warn('line', b.X, b.Z, { len: 14, half: 1, ang: b.dir, life: 0.8 }); G.audio.play('voice', { k: 'frog', do: 'poke' }); } else { b.more = b.phase ? 1 + (k === 0 ? 1 : 0) : k === 3 ? 1 : 0; this.aim(); go('aim'); } } }
    else if (b.st === 'aim') { b.sq = 0.62; if (b.t > (b.quick ? 0.42 : 0.7)) { go('leap'); b.sq = 1.35; b.x0 = b.X; b.z0 = b.Z; G.audio.play('leap', { dur: 0.6 }); G.audio.play('voice', { k: 'frog', do: 'use' }); } }
    else if (b.st === 'leap') { const k = min(1, b.t / 0.62); b.X = b.x0 + (b.tx - b.x0) * k; b.Z = b.z0 + (b.tz - b.z0) * k; b.y = 4 * k * (1 - k) * 8; if (k >= 1) { land(); if (b.more-- > 0) { b.quick = true; this.aim(); go('aim'); } else { b.quick = false; go('rest'); b.rest = 2 - b.phase * 0.4; } } }
    else if (b.st === 'lick') { b.a = b.dir; if (b.t > 0.8 && !b.out) { b.out = true; G.audio.play('dash'); G.view.shake(0.3); } if (b.out) { b.tongue = b.t < 1.05 ? min(1, (b.t - 0.8) / 0.12) : max(0, 1 - (b.t - 1.05) / 0.2); const dx = H.x - b.X, dz = H.z - b.Z, al = dx * sin(b.dir) + dz * cos(b.dir), sd = abs(dx * cos(b.dir) - dz * sin(b.dir)); if (b.tongue > 0.8 && al > 0 && al < 14 && sd < 1.25) H.hit(b.dir, null); if (b.t > 1.3) { b.out = false; b.tongue = 0; go('rest'); b.rest = 1.5; } } }
  }
  /** 挑落点：你脚下那片。踩着荷花台的时候它也敢来 */
  aim() { const { G } = this, H = G.hero, b = this.boss; b.tx = clamp(H.x + H.vx * 0.3, -13, 13); b.tz = clamp(H.z + H.vz * 0.3, -11, 9.5); b.a = atan2(b.tx - b.X, b.tz - b.Z); b.w = G.fx.warn('circle', b.tx, b.tz, { r: 3.3, life: (b.quick ? 0.42 : 0.7) + 0.62 }); }
  finale() {
    const { G } = this, b = this.boss; b.w && (b.w.cancelled = true); G.game.quiet = true; G.hud.goal(''); G.foes.rout(); this.hop = null; b.st = 'down'; b.y = 0; b.tongue = 0; G.audio.play('boss_growl', { i: 3 });
    chop(G, { at: () => ({ x: b.X, z: b.Z }), stand: 7.4, cut: (p, a) => { b.gone = true; b.on = false; this.splash(p.x, p.z, 3); G.debris.cut(G.arch.get('frog'), this.m(p.x, 0, p.z, 3.1, b.a).clone(), { x: p.x, y: 2, z: p.z }, { x: cos(a), y: 0, z: -sin(a) }, { dir: a + PI / 2, power: 1.5, life: 2.2, big: true }); this.crown = { x: p.x, y: 4, z: p.z, vy: 14, t: 0 }; G.fx.leaves(p.x, 3, p.z, 30, [0xff8fb8, 0xffe27a, 0xffffff]); for (const q of this.pads) if (q.up) q.kick = 1; }, then: () => { const H = G.hero; H.ox = undefined; G.world.clamp(H, 0.5); G.game.quiet = false; G.game.cheer(); } });
  }
  tick(dt) {
    const { G } = this, H = G.hero, F = G.foes, i = G.inp; this.t += dt; if (!H.co) this.uw = null; const live = G.game.state === 'play' && !G.game.quiet;
    // 荷叶：踩着就慢慢往下沉，离开了又浮回来
    const cur = !H.co && H.y < 0.6 && !this.hop ? this.on(H.x, H.z) : null; for (const p of this.pads) { p.kick = max(0, p.kick - dt * 2); if (p.born !== undefined) p.born = min(1, p.born + dt * 2.2); if (p.bud) p.bud.sq = damp(p.bud.sq, 1, 8, dt); if (p.doom > 0 && live && (p.doom -= dt) <= 0) { p.doom = 0; this.sink(p); } if (!p.up) { p.t += dt; p.y = damp(p.y, -1.5, 5, dt); if (p.t > DOWN) { p.up = true; p.load = 0; p.kick = 1; } continue; } p.load = p === cur && !p.fix && live ? p.load + dt : max(0, p.load - dt * 0.8); p.y = damp(p.y, p.fix ? 0 : -0.16 * clamp(p.load / HOLD, 0, 1), 8, dt); if (p.load > HOLD) this.sink(p); }
    // 往边上推：蹦到旁边那片
    const h = this.hop; if (h) { h.t += dt; const k = min(1, h.t / h.T); H.x = h.x0 + (h.x1 - h.x0) * k; H.z = h.z0 + (h.z1 - h.z0) * k; H.y = 4 * k * (1 - k) * 1.5; H.fly = true; if (k >= 1 || H.st || H.co) { this.hop = null; H.fly = false; if (k >= 1) { H.y = 0; const p = this.on(H.x, H.z); if (p) { p.kick = 1; G.audio.play('plop', { n: 1 }); G.fx.ring(H.x, H.z, 1.6, { color: 0xffffff, life: 0.3 }); } else { H.ox = undefined; G.world.clamp(H, 0.4); } } } }
    else if (live && !H.co && !H.st && !H.dead && hypot(i.x, i.z) > 0.4) { const a = atan2(i.x, i.z), s = sin(a), c = cos(a); if (!G.world.dry(H.x + s * 0.75, H.z + c * 0.75)) { this.push = (this.push ?? 0) + dt; if (this.push > 0.07) { let to = null; for (let d = 1.1; d < 4.4 && !to; d += 0.25) for (const o of [0, 0.22, -0.22, 0.44, -0.44]) { const x = H.x + sin(a + o) * d, z = H.z + cos(a + o) * d; if (G.world.dry(x, z) && this.on(x, z, 0.5) !== cur) { to = [x, z, d]; break; } } if (to) { this.push = 0; G.stat.hops++; this.hop = { x0: H.x, z0: H.z, x1: to[0], z1: to[1], t: 0, T: 0.2 + to[2] * 0.045 }; G.audio.play('leap', { dur: 0.2, v: 0.5 }); } } } else this.push = 0; }
    // 怪也会蹦过来
    for (const f of F.L) { if (f.st !== 'go' || f.k === 'frog' || !live) continue; const me = this.on(f.x, f.z), hp = this.on(H.x, H.z); if (me === hp) { f.jw = 0; continue; } if ((f.jw = (f.jw ?? rand(0.6)) + dt) < 1.5) continue; f.jw = 0; let b = null, bd = hypot(f.x - H.x, f.z - H.z) - 0.5; for (const p of this.pads) { if (!p.up || p === me || hypot(p.x - f.x, p.z - f.z) > p.r + 5.5) continue; const d = hypot(p.x - H.x, p.z - H.z); if (d < bd) { bd = d; b = p; } } if (!b) continue; const a = atan2(f.x - b.x, f.z - b.z), r = b.r - 0.9, T = 0.62; f.vx = (b.x + sin(a) * r - f.x) / T; f.vz = (b.z + cos(a) * r - f.z) / T; f.vy = 27 * T / 2; f.st = 'air'; f.t = 0; f.dizzy = false; f.spin = 0; f.y = 0.05; }
    const w = this.crown; if (w) { w.t += dt; w.vy -= 24 * dt; w.y += w.vy * dt; if (w.y < 0.2) { w.y = 0.2; w.vy = abs(w.vy) > 3 ? -w.vy * 0.35 : 0; } }
  }
  cam(asp, tan) { const H = this.G.hero, D = asp < 1 ? max(40, 15 / (2 * tan * asp)) : 36 + H.len * 0.6, b = this.boss?.on ? 0.25 : 0; return { x: clamp(H.x, -8, 8) * (1 - b) + (b ? clamp(this.boss.X, -8, 8) * b : 0), z: clamp(H.z - 1.2, -8, 6) * (1 - b) + (b ? clamp(this.boss.Z, -8, 6) * b : 0), D: this.boss?.on ? D * 1.08 : D, k: 4 }; }
  meter() { const b = this.boss; return b?.on ? { k: b.hp / b.max, n: '蛙大王', img: 'frog', red: true, coin: `${this.opened}/4`, ci: 'lotus' } : { k: this.opened / 4, n: '劈开花苞', img: 'lotus', coin: `${this.opened}/4`, ci: 'lotus' }; }
  goal() { return ''; }
  target() { const H = this.G.hero; let b = null, bd = 9; for (const p of this.pads) if (p.bud) { const d = hypot(p.x - H.x, p.z - H.z); if (d < bd) { bd = d; b = p; } } return b ? { x: b.x, y: 3.2, z: b.z, k: b.bud.hp / 7, gate: true, html: '花苞：<b>斩</b>开它' } : null; }
  face(H, R) { for (const p of this.pads) if (p.bud && hypot(p.x - H.x, p.z - H.z) < R + 0.8) return atan2(p.x - H.x, p.z - H.z); return null; }
  m(x, y, z, s, a = 0, sq = 1, rx = 0, rz = 0) { return M.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, a, rz)), S.set(s * (1.5 - sq * 0.5), s * sq, s * (1.5 - sq * 0.5))); }
  draw() {
    const { G } = this, A = G.arch, t = this.t, put = (k, m, f = 0) => A.get(k).dyn.push(m, null, f), b = this.boss;
    for (const p of this.pads) { const k = p.fix ? 0 : clamp(p.load / HOLD, 0, 1), sh = k > 0.5 ? sin(t * 26) * 0.05 * (k - 0.5) * 2 : 0, y = p.y - 0.16 + sin(t * 1.4 + p.ph) * 0.03 + sin(p.kick * 9) * p.kick * 0.09, r = p.r * (1 + sin(p.kick * 9) * p.kick * 0.03), al = p.y < -1.2 ? 0 : 1; if (!al) continue; M.compose(P.set(p.x, y, p.z), Q.setFromEuler(E.set(sh, p.a, sh * 0.7)), S.set(r, 0.72, r)); put('pad', M, p.doom > 0 ? 0.25 + 0.2 * sin(t * 24) : k > 0.62 ? 0.18 + 0.18 * sin(t * 20) : 0);
      if (p.fix) { const q = ease.outBack(p.born ?? 1); M.compose(P.set(p.x, y - 0.08, p.z), Q.setFromEuler(E.set(0, p.a, 0)), S.set(r * 1.12 * q, 0.95 * q, r * 1.12 * q)); put('lotus', M); } else if (p.bud) put('bud', this.m(p.x, y + 0.14, p.z, 1.12, p.a, p.bud.sq, 0, sin(t * 1.6 + p.ph) * 0.03), p.bud.sq < 0.85 ? 0.45 : 0); }
    for (const r of this.reeds) put('reed', this.m(r.x, -0.2, r.z, r.s, r.a, 1, 0, sin(t * 1.3 + r.x) * 0.05));
    if (b?.on && !b.gone) { const s = 3.1, down = b.st === 'down', rest = b.st === 'rest'; put('frog', this.m(b.X, b.y, b.Z, s, b.a, b.sq * (rest ? 1 + sin(t * 5) * 0.04 : 1), 0, down ? sin(t * 8) * 0.12 : 0), max(b.fl * 0.7, b.st === 'aim' || (b.st === 'lick' && b.t < 0.8) ? 0.18 + 0.14 * sin(t * 28) : 0)); put('crown', this.m(b.X, b.y + this.top * s * b.sq, b.Z, 1.6, b.a)); if (rest || down) G.foes.stars(b.X, b.y + 5.2, b.Z, 1.9, 0); if (b.y > 0.5) G.fx.spot(b.X, b.Z, 2.2, { color: 0x24406a, life: 0.05, alpha: 0.3 });
      if (b.tongue > 0.02) { const L = 13.6 * b.tongue; M.compose(P.set(b.X + sin(b.dir) * (1 + L / 2), 1.15, b.Z + cos(b.dir) * (1 + L / 2)), Q.setFromEuler(E.set(0, b.dir, 0)), S.set(1, 1, L)); put('tongue', M); put('ball_', this.m(b.X + sin(b.dir) * (1 + L), 1.15, b.Z + cos(b.dir) * (1 + L), 0.62)); } }
    const w = this.crown; if (w) put('crown', this.m(w.x, w.y, w.z, 2.6, w.t * 3, 1, w.y > 0.4 ? w.t * 5 : 0));
  }
  get top() { return 1.02; }
  info() { return [this.opened, this.boss?.on ? Math.ceil(this.boss.hp / 30) : 'x', this.G.stat.sunk]; }
  ready() { const H = this.G.hero, b = this.boss; return b?.on ? H.pax.length >= 4 && b.near(H, H.len + 3) !== null : false; }
  botGoal() { const H = this.G.hero, b = this.boss, cur = this.on(H.x, H.z); let g = null; if (b?.on) g = b.st === 'rest' ? [b.X, b.Z] : this.pads.filter((p) => p.up && p !== cur && hypot(p.x - H.x, p.z - H.z) < 8).sort((p, q) => hypot(q.x - (b.tx ?? 0), q.z - (b.tz ?? 0)) - hypot(p.x - (b.tx ?? 0), p.z - (b.tz ?? 0))).map((p) => [p.x, p.z])[0]; else { const p = this.pads.filter((p) => p.bud).sort((p, q) => hypot(p.x - H.x, p.z - H.z) - hypot(q.x - H.x, q.z - H.z))[0]; if (p) g = [p.x, p.z]; if (cur && cur.load > HOLD * 0.55 && !cur.fix) { const q = this.pads.filter((q) => q.up && q !== cur).sort((a, b) => hypot(a.x - H.x, a.z - H.z) - hypot(b.x - H.x, b.z - H.z))[floor(rand(2))]; g = [q.x, q.z]; } else if (p && hypot(p.x - H.x, p.z - H.z) < H.len + 0.4) return [H.x, H.z]; } return g; }
  botCut() { const H = this.G.hero; return this.face(H, H.len) !== null || this.boss?.near(H, H.len) !== null; }
}
