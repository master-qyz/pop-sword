// 门外试锤，门里借拳。所有反击都走同一条回程，只有离手那一下的条件不同。
import { clamp, damp, ease, rand, smooth, wrapAng } from '../../engine/util.js';
import { SH } from '../../engine/fx.js';
import { setTerr, T } from '../../rules.js';
import { put } from '../heads/base.js';
import { Keeper } from './door_boss.js';
const { sin, cos, atan2, hypot, abs, min, max, PI, ceil } = Math;
const GOLD = 0xffda43, SKY = 0x66e9ff, ROCK = [0x9c85dc, 0xf6e6dc, 0xffcb46];
const MAP = { biome: 'ruins', mood: 'day', id: 0, face: 0, rows: [
  '    .........    ', '  .............  ', ...Array(11).fill(' ............... '),
  ' ######.D.###### ', '    .........    ', ...Array(9).fill('   ...........   '), '    .........    ',
] };
const PAIR = [['boar', 'frog', 'fire'], ['frog', 'fire', 'boar'], ['fire', 'boar', 'frog']];
const TIP = { boar: '拳头扫到跟前，点<b>挑</b>', frog: '拳头举起来，点<b>弹</b>', fire: '按住<b>烧</b>拖着火跑，引它砸进来' };
const aim = (h, x, z) => atan2(x - h.x, z - h.z), dist = (h, x, z) => hypot(x - h.x, z - h.z);
const near = (h, f) => dist(h, f.x, f.z);
const none = [];
export class Door {
  constructor(G) {
    this.G = G; this.heads = ['boar', 'frog', 'fire']; this.pickSide = this.noText = this.keepFire = true;
    this.ultOrder = ['fist', 'boar', 'frog', 'fire']; this.afterUlt = 0.3; this.swap = true;
    this.mute = new Set(['snap', 'full', 'ult', 'grow', 'dizzy', 'cd', 'hard', 'fist', 'stuck']);
    this.dead = '从这段接着打，石门已经开了。'; this.song = 'meadow'; this.t = this.think = 0;
    this.ways = new Set(); this.seen = new Set(); this.air = []; this.ob = []; this.riding = false; this.stingy = 20;
    this.grown = 1; this.hits = this.empty = this.refill = 0;
  }
  load() {
    const { G } = this, W = G.world, I = this.I = W.stage(MAP);
    W.pads = []; W.area = this; this.gate = I.Z(13); this.Z = I.Z(1);
    I.gate.scale.set(3.36, 2.2, 2.2);
    this.frame = { x0: -13.5, x1: 13.5, z0: this.Z, z1: 0.68, tall: [[-3, 6.9, this.Z - 4.3], [3, 6.9, this.Z - 4.3]] };
    G.game.af = null;
  }
  put() {
    const H = this.G.hero; H.x = 0; H.z = this.broken ? this.Z + 13.6 : this.gate + 16.7;
    H.a = H.B.a = PI; H.fly = false;
  }
  start() {
    const { G } = this; this.boss = G.boss = new Keeper(this, this.Z);
    Object.assign(G.stat, { faces: 0, ways: 0, scoop: 0, pots: 0, pot: 0, caught: 0, retries: 0 });
    G.view.mood('day', 0.01); G.audio.place('ruins'); G.foes.max = 0; G.foes.due = 0;
    this.outside();
    // 血条的两个刻度固定在槽上，血少了也看得见下一段。小屏把提示挪到场地下面。
    const style = this.style = document.createElement('style');
    style.textContent = `
      [data-lv=gate] .boss .bar{isolation:isolate}
      [data-lv=gate] .boss .bar::after{content:"";position:absolute;inset:3px 5px 6px;z-index:2;pointer-events:none;background:linear-gradient(90deg,transparent 32.6%,var(--ink) 32.6% 34%,transparent 34% 66%,var(--ink) 66% 67.4%,transparent 67.4%)}
      @media(max-width:620px){[data-lv=gate][data-mode=touch] .tips{bottom:calc(var(--b) + 259px)}[data-lv=gate] .goal span,[data-lv=gate] .tip2 span{font-size:16px}}
    `;
    document.head.append(style);
    // 暂停卡读的是当前剑头的说明，换关时还回去。
    this.notes = this.heads.map(k => G.hero.hds[k].constructor.say);
    this.heads.forEach(k => { G.hero.hds[k].constructor.say = TIP[k].replaceAll(/<\/?b>/g, '').replace('点', '用'); });
  }
  outside() {
    const { G, gate: z } = this; this.rock = { x: 0, z: z + 12.5, t: 0, y: 9, down: false };
    G.fx.warn('circle', 0, z + 12.5, { r: 2.32, life: 1.42 }); G.audio.play('boss_growl', { i: 3 });
    for (let i = 0; i < 6; i++) G.foes.add('jelly', (i % 2 ? -1 : 1) * (3.35 + i % 3), z + 14.6 - i * 1.88, { y: 0, st: 'go', calm: 1, hard: 1.38 });
  }
  clear() {
    this.boss?.clearBreath();
    const { G } = this, H = G.hero;
    if (this.cast) { H.cancelUlt(); this.cast = null; }
    this.air.length = 0; this.catch = this.top = null; H.hd.quit(); H.hds.fire.clear(); H.fly = false; H.y = 0; H.stretch = 0;
    H.B.tilt = H.B.roll = H.B.push = 0; H.B.y = 0.8; H.grip = undefined; H.trail.clear(); H.wear(null); G.play.swing = null;
  }
  leave() {
    this.clear(); this.G.hero.hds.fire.dispose(); this.style.remove(); this.G.game.af = null;
    this.heads.forEach((k, i) => { this.G.hero.hds[k].constructor.say = this.notes[i]; });
  }
  retry() {
    const { G, boss: b } = this; G.stat.retries++; G.debris.clear?.(); this.clear(); this.put(); this.think = this.mum = 0;
    this.fainted = false; this.move = null; G.foes.due = 0;
    if (!this.broken) { this.hits = 0; this.outside(); return; }
    b.reset(b.phase); this.refill = 0; this.offer(); this.sneeze(); G.hero.inv = 1;
  }
  bits(n) { return this.G.view.gfx.tier === 'low' ? ceil(n / 2) : n; }
  chips(x, y, z, n, r) {
    const { fx } = this.G;
    fx.burst(x, y, z, { n: this.bits(n), colors: ROCK, shape: SH.shard, r, speed: [3, 11], up: [3, 10], size: [0.13, 0.39], life: [0.38, 0.95], g: 23 });
    fx.dust(x, y * 0.6, z, this.bits(6), r, 0xffecd4);
  }
  // 过门以前两边有石头，进门以后身后那段不再参与碰撞。刺和飞在移动结束时也夹一次。
  walk(x, z) { return this.G.world.cell(x, z) === T.land && (!this.boss?.on || z >= this.Z + 2.48 && z <= 0.34); }
  clamp(o, r = 0.42) {
    const x = o.x, z = o.z;
    if (this.boss?.on || this.end) {
      o.x = clamp(x, -12.6 + r, 12.6 - r); o.z = clamp(z, this.Z + 2.44 + r, 0.66 - r);
      // 下巴往前垂，给剑柄和头顶留点地方。
      if (abs(x) < 3.15) o.z = max(o.z, this.Z + 3.32 + r + this.boss.fall * 0.62);
    } else {
      o.z = clamp(z, this.gate + (!this.broken ? 1.04 + r : -2.8), 20.5 - r);
      const w = z > this.gate + 2.9 && z < 18.9 ? 9 : 7.35;
      if (this.broken && o.z < this.gate + 1 + r) {
        if (abs(x) > 2.48 - r && o.oz >= this.gate + 1 + r) o.z = this.gate + 1 + r;
        else o.x = clamp(x, -2.48 + r, 2.48 - r);
      }
      o.x = clamp(o.x, -w + r, w - r);
    }
    o.ox = o.x; o.oz = o.z; return x !== o.x || z !== o.z;
  }
  land(x, z) { const q = { x, z }; this.clamp(q, 0.68); return [q.x, q.z]; }
  pad(ph, h, touch) { return ph ? { top: 216, low: touch ? 296 : 106 } : { top: h < 480 ? 53 : 92, low: h < 480 ? 12 : 70 }; }
  cam(asp, tan) {
    const { G, Z } = this, H = G.hero;
    if (!this.boss?.on && !this.end) {
      const D = max(44, 19.4 / (2 * tan * asp)), k = this.broken ? clamp((this.gate + 3 - H.z) / 3, 0, 1) : 0;
      return { x: 0, z: clamp(H.z - 2.8, 6.3, 10.2) - k * 8 + (asp < 1 ? 4.4 : 0), D, k: 6 };
    }
    const cam = G.game.arenaCam(), leap = this.cast?.leap;
    // 高处透视会把坐骑推到画外。靠边才稍退，不动场地中心，也不改缓存的镜头。
    if (leap?.x != null) {
      const edge = clamp((max(abs(H.x), abs(leap.x)) - 7.8) / 3.8, 0, 1);
      if (edge) return { x: cam.x, z: cam.z, D: cam.D * (1 + edge * 0.155), k: 9 };
    }
    if (!this.end) return cam;
    const d = max(32, 14 / (2 * tan * asp)), q = clamp((15 - dist(H, 0, Z)) / 9, 0, 1);
    return { x: H.x * 0.19 * q, z: cam.z + (Z + (asp < 1 ? 3.6 : -0.34) - cam.z) * q, D: cam.D + (d - cam.D) * q };
  }
  focus(H) {
    const { rock: r, boss: b, gate } = this;
    if (r?.down && near(H, r) < H.far + 2.6) return aim(H, r.x, r.z);
    if (!this.broken && H.form && dist(H, 0, gate) < H.far + 2.1) return aim(H, 0, gate);
    if (this.end) return aim(H, 0, b.Z);
    if (!b.on) return;
    const f = b.fists.find(q => q.st === 'stuck' && near(H, q) < H.far + 1.5);
    if (f && !b.stun) return aim(H, f.x, f.z);
    if (dist(H, 0, b.Z) < H.far + b.r + b.fall) return aim(H, 0, b.Z);
  }
  slash(x, z, lo, hi, len) {
    const { G, gate, rock: r } = this, H = G.hero, s = H.sw;
    if (!s || s.gate || this.broken && !this.end) return;
    const hit = (x, z, w) => dist(H, x, z) < len + w && abs(wrapAng(aim(H, x, z) - (lo + hi) / 2)) < (hi - lo) / 2 + 0.54;
    if (this.end) {
      if (this.hung && this.knocks < 3 && hit(0, this.Z + 1, 2.15)) { s.gate = true; this.knock(); }
      return;
    }
    if (r?.down && hit(r.x, r.z, 1.54)) {
      s.gate = true; H.wear('hammer'); H.combo = 0; this.rock = null;
      G.slow(0.36, 0.34); G.hold(0.09); G.view.shake(0.43); G.view.zoomPunch(0.07);
      G.audio.play('grow'); G.audio.play('hero_yay'); G.fx.stars(r.x, 1.5, r.z, this.bits(17), GOLD);
      G.fx.ring(r.x, r.z, 3.6, { color: GOLD }); this.chips(r.x, 1.1, r.z, 16, 0.75); return;
    }
    if (H.form !== 'hammer' || !hit(0, gate, 1.42)) return;
    s.gate = true; this.I.knock = 1; G.view.shake(0.45); G.hold(0.073); G.audio.play('boss_fist', { i: this.hits });
    this.chips(0, 1.8, gate + 0.6, 15, 1.26);
    if (++this.hits < 3) return;
    this.broken = true; this.I.slab.visible = false; setTerr(this.I.lv, this.I.s, 8, 13, T.land);
    const X = H.x + sin(s.d) * H.len, Z = H.z + cos(s.d) * H.len;
    for (const [key, m, x, z] of [['slab', put(0, 0, gate, 0, 3.36, 2.2, 2.2).clone(), 0, gate], ['gfist', put(X, 0, Z, s.d, 0.72, 0.72, 0.72), X, Z]]) {
      G.debris.cut(G.arch.get(key), m, { x, y: 1.06, z }, { x: 0.54, y: 0.78, z: 0.15 }, { dir: key === 'slab' ? PI : 0, power: 1.86, life: 1.2, big: true });
    }
    H.wear(null); H.B.tilt = 0; H.blade.flash = 1; H.combo = 0; H.trail.clear();
    G.audio.play('snap'); G.audio.play('unlock'); G.audio.play('crumble', { i: 1 });
    G.fx.breach(0, gate, PI, 7); G.fx.ring(X, Z, 4, { color: SKY }); G.view.shake(0.91); G.view.zoomPunch(0.08);
    G.hold(0.14); G.slow(0.32, 0.44); G.foes.rout();
  }
  wake() {
    const { G, boss: b } = this; b.on = true; b.reset(0); G.hero.cd = 0; G.hero.inv = 0.85;
    this.song = 'boss'; G.audio.music(this.song); G.audio.play('boss_growl', { i: 3 });
    this.offer(); this.sneeze(); G.view.shake(0.46);
  }
  next(p) {
    if (p === 3) { this.finish(); return; }
    const { G, boss: b } = this, H = G.hero;
    if (this.cast) { H.cancelUlt(); H.cd = 0; this.cast = null; }
    H.hds.fire.clear();
    // 换段时串在剑上的手不能跟着复位。
    const held = b.fists.map(f => H.pax.includes(f.p) ? f.p : null);
    b.reset(p); b.fists.forEach((f, i) => { if (held[i]) { f.p = held[i]; f.set('held'); } });
    b.wait = 0.72; H.inv = max(H.inv, 0.62);
    G.fx.ring(0, this.Z + 2, 11, { color: p === 2 ? GOLD : SKY, life: 0.63, width: 0.55 });
    G.audio.play('boss_growl', { i: 3 }); G.view.shake(0.55); G.view.mood(p === 2 ? 'gold' : 'day', 2.5);
    for (const f of [...G.foes.L]) if (!f.K.small) G.foes.gone(f);
    if (!H.front) this.offer();
    this.sneeze();
  }
  // ———— 喷嚏与换怪 ————
  offer() {
    const { G, boss: b } = this, H = G.hero, F = G.foes;
    for (const f of [...F.L]) if (!f.K.small) F.gone(f);
    this.empty = this.rotate = 0;
    for (const s of [-1, 1]) this.gift(PAIR[b.phase][s > 0 ? 1 : 0], s);
    H.cd = 0;
  }
  gift(k, side) {
    const { G } = this, H = G.hero, z = H.z < this.Z + 6 ? 1 : -1;
    // 门口别偏到四十度外，否则原地往正左、正右推反而选不到。
    const edge = abs(H.x + side * 3.7) > 11.6, [X, Z] = this.land(H.x + side * 3.7, H.z + z * (edge ? 3.9 : H.z > -3.8 ? 2.66 : 1.32));
    const f = G.foes.add(k, X, Z, { y: 3.42, more: { side, gift: true, hp: 5, vy: -2.4 } });
    f.a = aim(f, H.x, H.z); G.fx.ring(X, Z, 1.9, { color: GOLD, life: 0.48 });
    // 留出左右两条短刺的路，别让半路的一只果冻挡住选怪。
    const a = aim(H, X, Z);
    for (const o of G.foes.L) if (o.K.small && near(H, o) < 5.5 && abs(wrapAng(aim(H, o.x, o.z) - a)) < 0.6 && o.st !== 'bag') {
      G.foes.drop(o); o.hp = min(5, o.hp); o.dz = 2; G.foes.fling(o, a + PI / 2, 1, true);
    }
  }
  short() { return this.G.foes.L.length < 7; }
  sneeze() {
    const { G, boss: b } = this, H = G.hero, F = G.foes, p = b.phase;
    let n = 0; for (const f of F.L) if (f.K.small) n++;
    const batch = [];
    for (let i = n; i < 4 + p; i++) batch.push(['jelly', rand(-8, 8), this.Z + rand(5, 14), 0]);
    if (H.front) for (const side of [-1, 1]) if (!F.L.some(f => !f.K.small && f.side === side)) batch.push([PAIR[p][side < 0 ? 0 : 1], side * rand(5, 9), this.Z + rand(6, 12), side]);
    if (!batch.length) return;
    this.refill = 1.25; b.sneeze = 1;
    G.audio.play('boss_growl', { i: 1 }); G.fx.puff(0, 2, this.Z + 2, this.bits(10), 0xfff2de, 1.8);
    for (const [k, x, z, side] of batch) {
      const T = rand(0.66, 0.89), f = F.add(k, 0, this.Z + 1.8, { y: 2.1, st: 'air', more: { side } });
      f.vx = x / T; f.vz = (z - f.z) / T; f.vy = 13.5 * T - f.y / T; f.spin = rand(-6, 6);
    }
  }
  drift(f, dt) {
    const { G, boss: b } = this;
    if (f.st === 'bag') return true;
    if (f.gift) { f.gift = false; f.st = 'dizzy'; f.dz = 3.5; f.fl = 0.7; G.audio.play('ready', { v: 0.36 }); }
    if (f.pack) {
      const p = f.pack, k = min(1, f.t / 0.22);
      f.x += (p.x - f.x) * min(1, dt * 22); f.z += (p.z - f.z) * min(1, dt * 22); f.y = sin(k * PI) * 1.18;
      if (k === 1) { f.pack = null; f.y = 0; f.st = 'dizzy'; f.dz = 3; }
      return true;
    }
    if (!b.on) return f.st === 'go';
    if (f.st !== 'go') return false;
    if (!f.K.small) {
      // 两边候着，空剑时都能看清；留出中路给拳头。
      const x = (f.side ?? 1) * 6.7, z = clamp(G.hero.z + sin(G.t + f.ph) * 2, this.Z + 5, -2);
      G.foes.step(f, dt, aim(f, x, z), min(2.2, dist(f, x, z))); f.a = aim(f, G.hero.x, G.hero.z);
      return true;
    }
    if (f.d > 3.4 || G.foes.max) return false;
    G.foes.step(f, dt, aim(f, G.hero.x, G.hero.z) + (f.ph < 3 ? 1.74 : -1.74), 1.9);
    f.y = abs(sin(f.t * 7)) * 0.35; return true;
  }
  drown(f) { this.clamp(f, 0.65); }
  // ———— 剑尖三招 ————
  seat(p) {
    const { G } = this; this.empty = 0; G.hero.hds.fire.clearLines();
    if (!this.seen.has(p.k) && this.boss.on) {
      this.seen.add(p.k); this.mum = this.t + 2.7; G.hud.say(this.hint(p.k, G.inp.mode === 'touch'), 2.7);
    }
    G.audio.play('grow');
  }
  reserve(f, st) {
    const { G } = this, H = G.hero; st.full = H.full;
    if (!H.full || f.k !== 'fist') return false;
    const L = H.pax; let i = L.findIndex(p => p.k === 'jelly');
    if (i < 0) i = L.findIndex(p => !p.head && p.k !== 'fist');
    if (i >= 0) { L.splice(i, 1); G.fx.pop(H.x, 1, H.z, SKY, 0.8); }
    return true;
  }
  anchors() { return none; }
  grabs() { return this.boss.on ? this.boss.fists : none; }
  kick(x, z) { this.G.fx.dust(x, 0.2, z, this.bits(5)); }
  touch() {}
  fall() { const H = this.G.hero; this.clamp(H); H.fly = false; H.y = 0; }
  swat() { this.G.hero.hds.frog.quit(); this.fall(); }
  rebound(t) { if (t.grab) return [t.b.side * 0.75, this.Z + 3.65]; }
  row(i, a) { const H = this.G.hero, r = 1.45 + 0.84 * i; return this.land(H.x + sin(a) * r, H.z + cos(a) * r); }
  stomp(b, n) {
    if (b === this.boss) { b.strike(n); this.G.hero.inv = max(this.G.hero.inv, 0.42); return; }
    if (b.on) {
      this.boss.send(b, 'frog', this.G.hero.hds.frog.n, false, b.st === 'lock');
      this.G.fx.stars(b.x, b.y + 1, b.z, this.bits(13), 0xc2ff72); this.G.audio.play('boss_fist', { i: 0 });
    }
  }
  // 以拳心到人的时间给迎击余量。远端早按时先蓄到交会点，不隔着半个场子把手吸走。
  bat(x, z) {
    const H = this.G.hero;
    for (const f of this.boss.fists) {
      if (abs(z - (f.tz ?? f.z)) > 2.42 + H.w * 0.26) continue;
      const gap = f.st === 'side' && f.lock ? 1.02 - f.t + (14.5 - x * f.side) / 29 : f.st === 'sweep' ? f.side * (f.x - x) / 29 : 9;
      if (gap >= -0.075 && gap <= 0.56) return f;
    }
    return this.boss.fists.find(f => f.st === 'stuck' && dist(f, x, z) <= H.hds.boar.reach + 1.52);
  }
  intercept(x, z) { const f = this.bat(x, z); if (f) return atan2(f.x - x, f.z - z); }
  canFlip(a, x, z) { return !!this.bat(x, z); }
  flip(n) {
    const { G } = this, hd = G.hero.hds.boar, f = this.bat(hd.x, hd.z);
    if (!f) return;
    if (f.st === 'side' || f.st === 'sweep' && near(G.hero, f) > 6 + n * 0.3) {
      this.catch = { f, n, until: this.t + 0.42 }; return;
    }
    this.boss.send(f, 'boar', n, false, f.st === 'sweep');
  }
  sight(hd, a) {
    const { G } = this, H = G.hero, count = this.bits(8), flip = this.bat(H.x, H.z);
    for (let i = 0; i <= count; i++) {
      const q = a + hd.half * (i * 2 / count - 1), r = hd.reach * (1 + 0.12 * cos(q - a));
      G.arch.get('bead').dyn.push(put(H.x + r * sin(q), 0.14, H.z + r * cos(q), q, 0.2, 0.14, 0.38), null, 1);
    }
    const x = flip?.x ?? hd.tx, z = flip?.z ?? hd.tz;
    if (flip || hd.lock || this.walk(x, z)) G.fx.spot(x, z, flip ? 2.32 : 1.34, { color: flip ? GOLD : SKY, alpha: 0.45, life: 0.045 });
  }
  off() { this.riding = false; }
  volley(L, n, a, x, z, locked, precise) {
    const p = { L, n, a, x, z, locked, precise, t: 0, T: 0.42 + 0.016 * n };
    this.air.push(p); return p;
  }
  flight(dt) {
    const { G, boss: b } = this;
    for (let j = this.air.length - 1; j >= 0; j--) {
      const p = this.air[j]; p.t += dt; if (p.t < p.T) continue;
      this.air.splice(j, 1);
      const r = 2.14 + p.n * 0.37 + min(2, p.L.length * 0.45), { x, z } = p;
      G.fx.slam(x, z, r); G.foes.blast(x, z, r, r * 0.42); G.audio.play('thud', { vol: 1 }); G.view.shake(0.21);
      if (hypot(x, z - b.Z) < r + 1.6 || p.locked) b.strike((3 + p.L.length * 2.8 + p.n * 0.85) * (p.precise ? 1.35 : 1));
    }
  }
  bounce(f) { return aim(this.G.hero, f.x, f.z); }
  push(h) { this.clamp(h); }
  gather(pack, x, z, damage) {
    const { G } = this, H = G.hero, a = aim(H, x, z), d = max(1.8, dist(H, x, z));
    pack.forEach((f, i) => {
      const r = d + i * 0.58, [X, Z] = this.land(H.x + sin(a) * r, H.z + cos(a) * r);
      G.foes.drop(f); f.pack = { x: X, z: Z }; f.fl = 1; f.st = 'air'; f.vx = f.vy = f.vz = f.t = 0;
      f.hp = min(G.foes.low(f), max(1, f.hp - damage));
    });
  }
  // 门环只认最后那对拳，直接挂上。其余时候让勇者按整串出招。
  ult() {
    if (!this.end) return false;
    const { G, boss: b } = this, H = G.hero, n = H.pax.length, hands = b.fists.filter(f => f.st === 'held' && H.pax.includes(f.p));
    if (!hands.length) return true;
    H.a = H.B.a = aim(H, 0, b.Z); H.sw = H.st = G.play.swing = null; H.cool = H.cd = 0; H.sq = 0.81;
    G.stat.ults++; G.stat.ult = max(G.stat.ult, n); G.game.did('ult'); G.audio.play('hero_big');
    G.view.zoomPunch(0.05); H.pax = []; G.hud.sword(); this.throwFists({ hands, n }); return true;
  }
  throwFists({ hands, n }) {
    const { G, boss: b } = this, H = G.hero;
    G.audio.play('dash'); G.fx.ring(H.x, H.z, 2.45 + n * 0.33, { color: GOLD, life: 0.38 });
    for (const f of hands) {
      f.p = null; f.x = H.x + f.side * 0.68; f.z = H.z; f.y = 0.9;
      if (this.end) f.set('hang'); else b.send(f, 'throw', n, hands.length === 2);
    }
  }
  prepareUlt(seq, n, fire) {
    const { G, boss: b, ultOrder } = this, H = G.hero;
    this.air.length = 0; this.catch = this.top = null; H.fly = false; H.trail.clear();
    H.y = H.cool = H.buf = H.B.tilt = H.B.roll = H.B.push = H.stretch = 0; H.B.y = 0.8;
    seq.sort((a, b) => ultOrder.indexOf(a.k) - ultOrder.indexOf(b.k));
    const plan = this.cast = { n, hands: b.fists.filter(f => f.st === 'held' && H.pax.includes(f.p)) };
    if (seq.length + !!fire > 1) this.mixed = true;
    if (fire) plan.wall = H.hds.fire.field(fire, n + (fire - 1) * 2);
    for (const s of seq) {
      if (s.k === 'boar') plan.ride = this.charge(s.n, plan);
      if (s.k === 'frog') plan.leap = this.jump(s.n, n);
    }
    return plan;
  }
  finishUlt(plan) {
    const { G, boss: b } = this, H = G.hero, w = plan.wall;
    if (w) {
      const { x, z } = H, r = 3.25 + w.n * 0.76 + plan.n * 0.11;
      H.hds.fire.ignite(w, x, z, r);
      G.audio.play('voice', { k: 'fire', do: 'use' }); G.audio.play('explode');
      G.fx.ring(x, z, r + 0.5, { color: 0xffdf70, width: 0.45, life: 0.35 });
      G.fx.light(x, 1, z, 0xffa332, r + 1, 1.3); G.view.shake(0.43); G.hold(0.048);
      for (let j = 0, k = this.bits(12); j < k; j++) {
        const a = j * 2 * PI / k, X = x + r * sin(a), Z = z + r * cos(a);
        if (this.walk(X, Z)) G.fx.burst(X, 0.2, Z, { n: 5, shape: SH.fire, colors: [0xff9524, 0xffca32, 0xfff095], r: 0.43, speed: [0.3, 1], up: [3.1, 6.6], life: [0.26, 0.55], size: [0.4, 0.88], g: 4 });
      }
      G.foes.blast(x, z, r, r * 0.68, { fire: true });
      if (dist(H, 0, b.Z) <= r + b.r) b.strike(17 + w.power * 2);
    }
    this.poke = max(this.poke, 2.5);
    this.cast = null; H.cool = H.ubuf = 0;
    if (b.on && !b.need) this.offer();
  }
  // 有方向就照着冲。松手先找最近的拳，顶起来再折回脸前，不让冲过头后在原地转圈。
  charge(n, plan) {
    const { G, boss: b } = this, H = G.hero, i = G.inp;
    const manual = () => hypot(i.x, i.z) > 0.25 ? atan2(i.x, i.z) : i.aim;
    const path = { power: plan.n + 2 * (n - 1), big: 1.86 + 0.44 * n + plan.n * 0.04, time: 0.66, up: 0.08, down: 0.06 };
    const target = () => {
      let best, d = Infinity;
      if (!path.carry && !path.sent) for (const f of b.fists) if (b.low(f) && near(H, f) < d) { best = f; d = near(H, f); }
      return best;
    };
    path.aim = () => {
      const f = target(); if (plan.wall) H.hds.fire.trail(plan.wall, H.x, H.z);
      G.fx.ring(H.x, H.z, path.big * 1.45, { color: SKY }); return manual() ?? aim(H, f?.x ?? 0, f?.z ?? b.Z);
    };
    path.step = (dt, a) => {
      const dir = manual(), f = dir == null && target(), rate = dt * (dir == null ? 15 : 8);
      path.chasing = !!f;
      const to = dir ?? aim(H, f?.x ?? 0, f?.z ?? b.Z);
      a += clamp(wrapAng(to - a), -rate, rate);
      const d = 33 * dt * (dir == null && !f && dist(H, 0, b.Z) < 4.7 ? 0 : 1);
      H.x += sin(a) * d; H.z += cos(a) * d; this.clamp(H, 0.65);
      if (plan.wall) H.hds.fire.trail(plan.wall, H.x, H.z);
      return a;
    };
    path.end = () => b.unload(path);
    return path;
  }
  jump(n, size) {
    const { G, boss: b } = this, H = G.hero, i = G.inp, reach = 9.8 + n;
    const arc = { power: size + (n - 1) * 2, radius: 4.75 + 1.08 * n + size * 0.11, big: 1.85 + 0.45 * n + size * 0.04, height: 6 };
    const point = (x, z, X, Z, k = 1) => {
      const d = min(1, reach / max(0.01, hypot(X - x, Z - z)));
      arc.x += (x + (X - x) * d - arc.x) * k; arc.z += (z + (Z - z) * d - arc.z) * k;
      this.clamp(arc, 0.68);
    };
    const steer = (x, z, k) => {
      if (hypot(i.x, i.z) > 0.25) point(x, z, x + i.x * reach, z + i.z * reach, k);
      else if (i.aim != null && i.at) point(x, z, i.at.x, i.at.z, k);
      else return false;
      return true;
    };
    arc.aim = (x, z) => {
      arc.x = x; arc.z = z;
      if (steer(x, z, 1)) return;
      const fists = b.fists.filter(f => b.low(f) || f.on).sort((a, q) => near(H, a) - near(H, q));
      const [a, q] = fists;
      if (q) {
        point(x, z, (a.x + q.x) / 2, (a.z + q.z) / 2);
        if (max(near(arc, a), near(arc, q)) <= arc.radius + 1) return;
      }
      if (a) { point(x, z, a.x, a.z); return; }
      let best = -1, X = 0, Z = b.Z;
      for (const f of G.foes.L) {
        point(x, z, f.x, f.z);
        let score = -0.01 * near(H, f);
        for (const o of G.foes.L) if (near(arc, o) < arc.radius) score++;
        if (score > best) { best = score; X = arc.x; Z = arc.z; }
      }
      point(x, z, X, Z);
    };
    arc.steer = (x, z, k) => steer(x, z, min(0.21, 1 - k));
    arc.rise = (x, z, h) => {
      for (const f of b.fists) if (f.on && h + arc.big >= f.y && near(H, f) < arc.big + 1) b.send(f, 'leap', arc.power);
    };
    return arc;
  }
  update(dt) {
    const { G, boss: b, rock: r } = this, H = G.hero, F = G.foes; this.t += dt;
    if (H.dead) return;
    if (this.end) { this.finale(dt); return; }
    if (!b.on) {
      if (r && !r.down) {
        const k = clamp((r.t += dt) / 1.42, 0, 1); r.y = 9.6 * (1 - k ** 4);
        if (k >= 1) {
          r.down = true; G.fx.slam(r.x, r.z, 3.6); G.view.shake(0.6); G.audio.play('boss_fist', { i: 1 });
          this.chips(r.x, 0.4, r.z, 15, 1);
          if (near(H, r) <= 2.32) H.hit(aim(r, H.x, H.z), r);
        }
      }
      if (this.broken) {
        this.I.gate.position.y = damp(this.I.gate.position.y, -6.3, 5, dt);
        if (H.z < -0.35) { this.I.gate.visible = false; this.wake(); }
      }
      return;
    }
    G.audio.setIntensity(0.45 + b.phase * 0.23);
    this.refill -= dt; this.poke = (this.poke ?? 3) - dt;
    F.max = this.poke <= 0 && !b.stun ? 1 : 0; if (F.acting) this.poke = 4.4 - b.phase * 0.6;
    let small = 0; for (const f of F.L) if (f.K.small) small++;
    if (this.refill <= 0 && small < 2) this.sneeze();
    if (!H.front && !H.co) {
      this.empty += dt;
      // 默认只来这一段的两种。一直没选，下一口喷嚏就换一个，不让想玩另一种的人断路。
      if (this.empty >= 2.78) {
        const side = this.rotate % 2 ? 1 : -1;
        for (const f of [...F.L]) if (!f.K.small && f.side === side) { G.fx.puff(f.x, 0.6, f.z, this.bits(5), 0xffefda, 1.3); F.gone(f); }
        this.gift(PAIR[b.phase][(this.rotate + 2) % 3], side); b.sneeze = 1; this.rotate++; this.empty = 0;
      }
    }
    // 串齐本段两种后，缺的第三种从空出来的那侧落下。
    if (H.front && H.pax.length >= 2 && !H.full && this.t >= (this.more ?? 0)) {
      const kinds = PAIR[b.phase];
      if (H.pax.some(p => p.k === kinds[0]) && H.pax.some(p => p.k === kinds[1]) &&
          !H.pax.some(p => p.k === kinds[2]) && !F.L.some(f => f.k === kinds[2])) {
        const side = [-1, 1].find(s => !F.L.some(f => !f.K.small && f.side === s));
        if (side) { this.gift(kinds[2], side); this.more = this.t + 3.5; }
      }
    }
    const c = this.catch;
    if (c) {
      if (this.t > c.until || H.front?.k !== 'boar' || !['sweep', 'side'].includes(c.f.st)) this.catch = null;
      else if (c.f.st === 'sweep' && near(H, c.f) <= 6.6 + c.n * 0.3) {
        b.send(c.f, 'boar', c.n); this.catch = null; G.audio.play('slice', { n: 5 }); G.hold(0.055);
      }
    }
  }
  tick(dt) {
    const { G, boss: b } = this, H = G.hero, F = G.foes;
    if (G.game.state !== 'play') return;
    if (H.dead) {
      if (!this.fainted) { this.fainted = true; this.clear(); for (const f of b.fists) f.set('idle'); }
      return;
    }
    this.clamp(H);
    if (this.end) return;
    this.flight(dt);
    if (!b.on) return;
    if (H.ow > 0 && this.hurt !== G.stat.hurt) {
      this.hurt = G.stat.hurt; this.air.length = 0; this.catch = null;
      if (!H.front && this.top) this.offer();
    }
    this.top = H.front;
    let n = 0, big = 0;
    for (let j = F.L.length - 1; j >= 0; j--) {
      const f = F.L[j]; this.clamp(f, 0.65);
      if (!f.K.small && !f.side) {
        f.side = f.x > 0 ? 1 : -1;
        // 挨打掉下来的大怪退回同侧，和那边候场的换位。
        const old = F.L.find(o => o !== f && o.side === f.side);
        if (old) { F.gone(old); if (F.L.indexOf(f) < j) j--; }
      }
      if (f.K.small ? ++n > 6 : ++big > 2) F.gone(f);
    }
  }
  // ———— 门环。先交回操作，六秒还没敲完才代接余下几拍。手动、代接共用串、放和敲门的命中。 ————
  finish() {
    const { G, boss: b } = this, H = G.hero;
    this.clear(); b.on = false; b.need = b.arm = b.wall = b.stun = b.fall = b.strain = b.numb = b.hot = 0;
    this.end = 'drop'; this.clock = this.knocks = 0; G.st = 0;
    H.pax = []; H.st = H.sw = null; H.cd = H.cool = H.buf = H.ubuf = H.vx = H.vz = 0; H.inv = 99;
    G.foes.rout(); G.foes.drops.length = 0; G.hud.sword(); G.hud.tipT = 0.01; G.audio.play('boss_growl', { i: 3 });
    const d = dist(H, 0, b.Z), a = aim(H, 0, b.Z);
    this.x = -sin(a) * clamp(d, 7.5, 11); this.z = b.Z - cos(a) * clamp(d, 7.5, 11);
    this.z = max(this.z, b.Z + 7.4); this.x = clamp(this.x, -4.5, 4.5);
    H.a = H.B.a = aim(H, 0, b.Z);
    for (const f of b.fists) { f.set('limp'); f.scale = 1; f.smoke = 0; f.first = f.big = false; }
  }
  knock() {
    const { G, boss: b } = this; b.jolt = 1; b.blink = 0.4;
    this.knocks++; G.audio.play('boss_fist', { i: this.knocks - 1 }); G.audio.play('clang'); G.view.shake(0.3 + this.knocks * 0.14);
    for (const s of [-1, 1]) G.fx.dust(s * 2.92, 5.2, b.Z + 0.3, this.bits(7), 1.18);
    G.fx.ring(0, b.Z + 1.7, 3 + this.knocks, { y: 1.3, color: GOLD });
    if (this.clock < 6) G.hold(0.062);
    if (this.knocks === 3) { this.end = 'open'; this.last = this.clock; G.audio.play('boss_growl', { i: 2 }); }
  }
  finale(dt) {
    const { G, boss: b } = this, H = G.hero, t = this.clock += dt, auto = t >= 6;
    b.jolt = max(0, b.jolt - dt * 3.5); b.blink = max(0, b.blink - dt * 6); b.recoil = 0;
    if (this.end === 'drop') {
      const k = min(1, t / 0.58);
      H.x = damp(H.x, this.x, 11, dt); H.z = damp(H.z, this.z, 11, dt);
      for (const f of b.fists) {
        f.x = f.x0 + (this.x * 0.58 + f.side * 1.23 - f.x0) * k; f.z = f.z0 + (this.z - 3.7 - f.z0) * k;
        f.y = f.y0 * (1 - k) + 3 * sin(k * PI); f.rx = -PI * 2 * k; f.rz = f.side * 0.35 * k;
        if (k >= 1) b.plant(f, true);
      }
      if (k >= 1) { this.end = 'stab'; H.st = null; H.cd = 0; G.audio.play('thud', { vol: 1 }); G.view.shake(0.35); }
      return;
    }
    if (this.end === 'stab') {
      for (const f of b.fists) {
        f.t += dt; f.fl = max(0, f.fl - dt * 5); f.rz = f.side * (0.45 + 0.08 * sin(f.t * 7));
      }
      H.cd = 0;
      if (auto && !H.pax.length) {
        const st = { n: 0, ang: aim(H, 0, b.Z) }; H.st = null; H.a = H.B.a = st.ang;
        for (const f of b.fists) b.take(H, st, f, 2.3);
      }
      if (H.pax.length) this.end = 'throw';
    }
    if (this.end === 'throw' && t >= 6.16 && H.pax.length) this.ult();
    if (b.fists[0].st === 'hang') {
      const k = min(1, (b.fists[0].t += dt) / 0.36);
      for (const f of b.fists) {
        f.x = f.x0 * (1 - k) + f.side * k * 0.46; f.z = f.z0 * (1 - k) + (b.Z + 0.13) * k;
        f.y = 0.8 + 3.46 * k + sin(k * PI) * 2; f.scale = 1 - 0.71 * k; f.rx = k * PI * 2;
        if (k === 1) f.set('ring');
      }
      if (k === 1) {
        this.hung = true; b.jolt = 0.9; this.end = 'knock'; this.autoAt = 6.74;
        G.audio.play('snap'); G.audio.play('unlock'); G.fx.stars(0, 4, b.Z + 0.38, this.bits(18), GOLD);
      }
    }
    if (this.end === 'knock' && auto) {
      H.x = damp(H.x, 0, 16, dt); H.z = damp(H.z, b.Z + 3.85, 18, dt); H.a = PI;
      if (t >= this.autoAt) { this.autoAt = t + 0.24; H.swing({ aim: PI }); H.sw.gate = true; this.knock(); }
    }
    if (this.end !== 'open') return;
    const u = t - this.last; this.yawn = sin(PI * min(1, u / 0.59)); this.open = smooth(clamp((u - 0.34) / 0.53, 0, 1));
    // 镜头俯看，剑尖往侧后方举才能露出整截剑身。
    H.sw = H.st = G.play.swing = null; H.a = damp(H.a, 0, 9, dt); H.grip = 2.12;
    const lift = ease.outBack(min(1, u / 0.72)); H.B.tilt = -0.91 * lift; H.B.y = 0.8 + 0.56 * lift;
    if (this.open > 0) {
      if (!this.lit) { this.lit = true; G.audio.play('winbig'); G.audio.play('hero_yay'); G.fx.light(0, 3, b.Z, GOLD, 12, 2, 1.12); }
      if (Math.random() < dt * this.bits(47)) G.fx.stars(rand(-2.6, 2.6), 2.4, b.Z + rand(-1, 2), 2, GOLD);
    }
    if (u > 1.16 || t >= 8.52) { G.game.quiet = true; G.game.won(); }
  }
  drive(dt, inp, H) {
    if (!this.end || this.end !== 'drop' && this.end !== 'open' && this.clock < 6) return false;
    // 按键缓冲在移动前写入，代敲时也要清掉，免得举剑途中突然冲出去。
    H.buf = H.ubuf = H.vx = H.vz = 0;
    inp.x = inp.z = 0; inp.ult = inp.stab = inp.slash = false; return true;
  }
  draw(dt) {
    const { G, boss: b, rock: r } = this;
    if (r) {
      G.arch.get('gfist').dyn.push(put(r.x, r.y - 0.13, r.z, 0.2, 1.08, 1.05, 1.08, min(1, r.t / 1.42) * PI * 2), null, r.down ? 0.12 + sin(G.t * 7) * 0.1 : 0);
      if (r.down) G.foes.stars(r.x, 3, r.z, 1.8, 0);
    }
    b.draw(dt); G.hero.hds.fire.ground(dt);
    for (const p of this.air) {
      const k = min(1, p.t / p.T), u = sin(k * PI);
      for (let i = 0; i < p.L.length; i++) {
        const f = p.L[i], s = 0.82 + u * 0.42;
        G.arch.get(f.k).dyn.push(put(f.x + (p.x - f.x) * k + (i - p.L.length * 0.5) * u, f.y * (1 - k) + 1.4 * k + u * (3 + i * 0.37), f.z + (p.z - f.z) * k, p.a, s, s, s, k * 7), null, 0);
      }
    }
  }
  meter() { const b = this.boss; if (b.on) return { k: b.hp / b.max, n: '门神', img: 'head' }; }
  hint(k, t) { return t ? TIP[k] : TIP[k].replace('点', '按 Q ').replace('按住', '按住 Q '); }
  goal(t) {
    const { G, boss: b } = this, H = G.hero, cut = t ? '<b>斩</b>' : '左键<b>斩</b>', stab = t ? '<b>刺</b>' : '空格<b>刺</b>', out = t ? '<b>放</b>' : 'E <b>放</b>';
    if (this.end) return this.hung ? this.knocks < 3 ? '走到门前，' + cut + '三下' : '' : H.pax.length ? out + '，挂上门环' : stab + '穿两只手';
    if (!this.broken) return this.rock ? cut + '一下石拳头' : cut + '三下石门';
    if (!b.on) return '往前走，叫醒门神';
    if (this.t < this.mum) return '';
    if (!this.ways.has('throw') && b.fists.some(f => f.st === 'held')) return out + '，砸回它脸上';
    if (b.stun) return !this.pursued ? '脸垂下来了，快' + cut : '';
    if (!this.pierced) return '拳头砸下来，躲开再' + stab + '它';
    if (!this.mixed && this.heads.filter(k => H.pax.some(p => p.k === k)).length > 1) return out + '，串了几种就连出几招';
    const k = H.front?.k;
    if (k && !this.ways.has(k)) return this.hint(k, t);
    return '';
  }
  info() { const b = this.boss; return [b.phase, ceil(b.hp), b.arm, b.fists[0].st, b.fists[1].st, this.G.hero.front?.k, this.G.stat.faces, this.end]; }
  ready() { return false; }
  // 自动试玩。route 只限制按键和选目标，不改场上的招式、伤害或补给。
  bot(act, skill) {
    const { G, boss: b, route = 'mix' } = this, H = G.hero, F = G.foes, i = G.inp;
    const hard = skill >= 2, weak = skill < 1, mix = route === 'mix', bare = route === 'bare', direct = route === 'throw';
    const want = { ride: 'boar', leap: 'frog', wall: 'fire' }[route], combo = route === 'combo', only = !!want || combo;
    if (!mix) i.stabA = null;
    act.stab = act.ult = i.stab = i.ult = false;
    if (H.co) {
      // 顶拳后紧接的蛙砸留在下巴前，吃足倒地时间。
      const follow = combo && H.extra[0]?.k === 'frog' && b.stun;
      Object.assign(act, { x: 0, z: follow ? -1 : 0, aim: null, slash: false, skill: false }); return;
    }
    if (this.t < this.think && this.move && !H.dead && !H.st) { Object.assign(act, this.move); return; }
    this.think = this.t + (hard ? rand(0.077, 0.125) : weak ? rand(0.29, 0.42) : rand(0.15, 0.235));
    const v = this.move = { x: 0, z: 0, aim: PI, slash: false, skill: false };
    const point = (x, z) => { v.aim = aim(H, x, z); if (i.mode === 'mouse') i.at = { x, z }; };
    const go = (x, z, r = 0) => { point(x, z); if (dist(H, x, z) > r) { v.x = sin(v.aim); v.z = cos(v.aim); } };
    const stab = () => {
      if (H.cd > 0.08 || H.cool > 0.08) return;
      if (!this.end && !mix && b.on) {
        // 触屏没有光标，停下时点刺会自动找目标。限定打法时也要推实摇杆。
        const touch = i.mode === 'touch';
        const q = touch ? H.aimStab(v.aim, bare ? PI * 2 / 9 : 0.12) : H.aimNear(v.aim), a = q?.ang ?? v.aim;
        const lane = (f, w) => {
          const dx = f.x - H.x, dz = f.z - H.z;
          return dx * sin(a) + dz * cos(a) > -1 && near(H, f) < H.len + 6.75 && abs(dx * cos(a) - dz * sin(a)) < w;
        };
        if (!bare && !direct && !combo && H.front && b.stabs().length) return;
        if (want && b.fists.some(o => o.st === 'close' || o.st === 'stuck' && near(H, o) < 2.12)) {
          v.x = cos(v.aim); v.z = -sin(v.aim); return;
        }
        if (!combo && !bare && !direct && F.L.some(o => !o.K.small && o.k !== (want ?? route) && lane(o, 1.76))) {
          v.x = cos(v.aim); v.z = -sin(v.aim); return;
        }
        // 空剑试玩还要给跑动的怪和下一次落怪留余地，刺出后就转不了向了。
        if (H.cd || H.cool || !only && !H.front && this.empty > 2.42) return;
        if ((bare || direct) && F.L.some(o => !o.K.small && (near(H, o) < 2.5 || lane(o, 2.7))) ||
          !bare && !direct && b.fists.some(o => ['drop', 'stuck', 'lock'].includes(o.st) && lane(o, combo ? 2.1 : 2.6))) {
          v.x = cos(v.aim); v.z = -sin(v.aim); return;
        }
        if (touch) { v.x = sin(v.aim); v.z = cos(v.aim); if (!bare) i.stabA = v.aim; }
      }
      act.stab = i.stab = true;
    };
    const out = () => { v.x = v.z = 0; v.slash = v.skill = false; v.aim = null; act.ult = i.ult = true; };
    const play = () => {
      if (H.dead || H.st || H.co || H.hd.busy) return;
      if (!this.broken) {
        if (this.rock) { if (this.rock.down) { go(0, this.rock.z, 3.24); v.slash = true; } return; }
        // 拿到锤先试试旁边的果冻，熟手直接去敲门。
        const toys = F.L.slice().sort((a, b) => near(H, a) - near(H, b));
        if (!hard && toys.length && this.t < (weak ? 18 : 15.5)) {
          const f = toys[0]; go(f.x, f.z, 2.6); v.slash = near(H, f) < H.far + 1; return;
        }
        go(0, this.gate, 3.42); v.slash = dist(H, 0, this.gate) < 4.85; return;
      }
      if (this.end) {
        if (this.end === 'stab') { const f = b.fists[0]; point(f.x + 1.1, f.z); stab(); }
        else if (this.end === 'throw' && H.pax.length) out();
        else if (this.hung) { go(0, b.Z, 3.4); v.slash = this.end === 'knock'; }
        return;
      }
      if (!b.on) { go(0, this.gate - 3); return; }
      const hands = b.fists, top = bare || direct ? null : H.front?.k, d = dist(H, 0, b.Z), far = H.far + 1.68;
      const hit = () => {
        go(0, b.Z, far - 0.5); v.slash = d < far + 0.85;
      };
      if (route === 'face') { hit(); return; }
      const ground = b.stabs().sort((a, b) => near(H, a) - near(H, b)), f = ground[0], up = hands.find(o => o.on);
      const lock = hands.find(o => o.st === 'lock' || o.st === 'drop'), side = hands.find(o => ['sweep', 'clap', 'close', 'side'].includes(o.st) && o.lock);
      if (hands.some(o => o.st === 'held') && (direct || bare || mix)) { out(); return; }
      const has = k => H.pax.some(p => p.k === k);
      // 开头那只手卡得最久，来得及再补第三种。密招里凑齐两种就还手。
      const third = combo && !b.phase && b.fists.some(o => o.first && o.st === 'stuck' && o.life - o.t > 1.25);
      const ready = combo ? this.heads.filter(has).length >= (third ? 3 : 2) : only && top;
      const returning = hands.some(o => o.st === 'back');
      if (ready && !returning && !b.stun) {
        // 火墙在锁圈后铺，蛙迎着举拳起跳，野猪等到拳头快贴地再冲。
        if (side && (has('fire') || has('boar') || side.st === 'clap' && side.t > 1 || side.st === 'sweep') ||
            has('fire') && lock || has('frog') && up ||
            has('boar') && lock && (lock.st === 'drop' || lock.stop - lock.t < 0.19) ||
            f && (has('frog') || has('boar'))) { out(); return; }
      }
      if (mix && !weak && top && !returning && !b.stun) {
        if (side && (top === 'fire' || top === 'boar' && (b.last === 'boar' || side.st === 'clap')) ||
            f && top === 'frog' && H.cd > 0.2 || lock && top === 'boar' && lock.stop - lock.t < 0.22) { out(); return; }
      }
      if (only && (!ready || combo && b.stun) && !returning && b.stun <= (combo ? 3.4 : 2.75)) {
        const o = F.L.find(q => !q.K.small && !has(q.k) && (combo || q.k === want) && F.ripe(q) && near(H, q) < H.len + 3.64);
        if (o && !H.cd && (!H.cool || want) && (!(lock || side || b.breath) || b.stun)) {
          point(o.x, o.z); stab(); return;
        }
      }
      if (b.stun > 0.05) {
        hit();
        if (hard && mix && top && b.stun < 1.06 && b.stun > 0.66) { out(); return; }
        if (!only && top === 'frog' && d > far + 2 && b.stun > 1.2 && !weak && d < H.hd.reach) { v.skill = true; return; }
        // 给坐骑留出落地的时间，砸完正好换下一只。
        if (d <= far + 0.56 && b.stun < (hard ? 0.82 : weak ? 0.38 : top === 'frog' ? 0.97 : 0.64) && mix && top && (b.phase === 2 || b.last === top || !PAIR[b.phase].slice(0, 2).includes(top))) out();
        else if (!only && d > far + 0.55 && d < H.len + 5.2 && !f || hard && d <= far && b.stun > 1 && !f) stab();
        return;
      }
      // 空剑时单手靠六刀，最后一段两手都钉在地上就抢着串双拳，不用等下一次合掌。
      const double = f && (f.pair || b.phase === 2 && ground.length > 1);
      const carve = bare && f && !double && near(H, f) <= H.far + 1.42;
      const cut = () => { v.slash = true; point(f.x, f.z); };
      // 风道不能顺着跑。够快可以先抢双拳，来不及就向场地空的一边横移。
      const wind = b.breath, dodge = hard ? 0.9 : weak ? (G.stat.retries > 1 ? 0.86 : 0.48) : !mix || G.stat.retries ? 0.82 : 0.55;
      if (wind && (!f?.pair || H.cd > 0.1 || !mix) && wind.left < dodge) {
        const u = sin(wind.a), w = cos(wind.a), x = H.x * w - (H.z - wind.z) * u;
        if (abs(x) < wind.half + 0.48) {
          const sign = abs(x) > 0.25 ? Math.sign(x) : H.x > 0 ? -1 : 1;
          v.x = sign * w; v.z = -sign * u;
          if (carve) cut();
          return;
        }
      }
      if (side) {
        const sweep = side.st === 'sweep' || side.st === 'side', dz = H.z - side.tz;
        if (sweep && !only && top === 'boar' && abs(dz) < 2.1) {
          if (this.bat(H.x, H.z) === side && !this.catch) { point(side.x, side.tz); v.skill = true; }
          return;
        }
        if (abs(dz) < (sweep ? 2.5 : 3.1)) { v.z = side.tz < -6 ? 1 : -1; if (carve) cut(); return; }
      }
      if (up && !only && top === 'frog' && (!weak || up.st === 'lock' && up.t > 0.16)) {
        point(up.x, up.z); v.skill = true; return;
      }
      if (lock && near(H, lock) < lock.radius + 0.78) {
        if (weak && lock.st === 'lock' && lock.t < (G.stat.retries ? 0.18 : 0.39)) { hit(); return; }
        point(lock.x, lock.z); v.z = lock.z < -6 ? 1 : -1;
        if (abs(H.z - lock.z) > 0.5) v.aim = aim(H, lock.x, lock.z); else v.aim = v.z > 0 ? PI : 0;
        v.skill = !only && top === 'fire';
        if (carve && !v.skill) { v.x = H.x < 0 ? 1 : -1; v.z = 0; if (abs(H.x - lock.x) > 0.3) v.x = Math.sign(H.x - lock.x); cut(); }
        return;
      }
      if (f && (direct || bare || !only && top === 'boar' || mix) && !hands.some(o => o.st === 'back')) {
        const r = near(H, f);
        go(f.x, f.z, bare ? 2.45 : 3);
        if (top === 'boar' && !(mix && (f.pair || b.last === 'boar'))) {
          if (r < H.hd.reach + 1.42) v.skill = true;
        } else if (bare && !double) { v.slash = r < H.far + 1.46; }
        else if (r < H.len + 4.1) {
          const q = H.aimStab(v.aim, H.front ? 0.2 : PI * 2 / 9);
          if ((bare || direct) && q && [...q.hit].some(o => !o.K.small && o.k !== 'fist')) { v.x = cos(v.aim); v.z = -sin(v.aim); }
          else if (H.cd <= 0.12) stab(); else if (r < H.far + 1) v.slash = f.cuts < 4;
        }
        return;
      }
      // 想抢双拳时先把刺留着。吃过亏再来，就先串怪护身，见到喷嚏早点走。
      const save = mix && b.phase === 2 && !hard && !G.stat.retries && (lock || side || up || wind);
      if (only && !ready && !returning) {
        const o = F.L.filter(q => !q.K.small && !has(q.k) && (combo || q.k === want) && q.st !== 'spawn')
          .sort((a, q) => near(H, a) - near(H, q))[0];
        if (o) {
          go(o.x, o.z, 3.1);
          if (!F.ripe(o)) v.slash = near(H, o) <= H.far + 1.1;
          else if (near(H, o) < H.len + 3.7) stab();
          return;
        }
      }
      if (!only && !top && !bare && !direct && !save) {
        const choices = F.L.filter(o => !o.K.small && (mix || o.k === route) && F.ripe(o));
        const prefer = hard && b.last !== 'frog' ? 'frog' : b.last === 'frog' ? 'boar' : b.last === 'boar' ? 'frog' : b.phase === 1 ? 'fire' : 'frog';
        const o = choices.find(o => o.k === prefer) ?? choices.find(o => o.k !== b.last) ?? choices[0];
        if (o) { if (weak && (H.ow > 0.32 || o.st === 'dizzy' && o.t < (G.stat.retries ? 0.45 : 1.05))) { hit(); return; } go(o.x, o.z, 3.6); if (near(H, o) <= H.len + 3.8) stab(); return; }
      }
      // 躲开之后先留在圈外，别在拳头还没到底时又跑回去。
      if (lock || side) return;
      if (hard && !H.pax.length) {
        const foe = F.L.find(o => o.st === 'wind' && o.d < 3.5);
        if (foe) { point(foe.x, foe.z); if (H.cd <= 0) stab(); else v.slash = true; return; }
      }
      if (!mix && !direct && !bare && f && f.cuts >= 3 && near(H, f) < H.far + 2.3) { v.x = H.x > 0 ? -1 : 1; return; }
      if (bare && !H.pax.length && !f && !up && H.cd === 0) {
        const q = F.L.find(o => o.K.small && F.ripe(o) && near(H, o) < 6);
        if (q) { point(q.x, q.z); stab(); return; }
      }

      if (b.shield || d <= far + 0.6 || hands.some(o => o.st === 'back')) { hit(); return; }
      if (hard && top && !H.full && !up) {
        const food = F.L.find(o => o.K.small && F.ripe(o) && near(H, o) < H.len + 3);
        if (food && H.cd <= 0) { point(food.x, food.z); stab(); return; }
      }
      go(0, b.Z, far - 0.4); v.slash = F.L.some(o => o.K.small && near(H, o) < H.len + 0.25);
    };
    play();
    if (!mix && !bare && b.fists.some(o => o.st === 'stuck' && o.cuts >= 2)) v.slash = false;
    Object.assign(act, v);
  }
}
