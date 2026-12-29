// 野猪的獠牙。脚下的扇面管捞什么，远处的准星管砸到哪儿，两件事只用瞄一次。
// 已经离剑的东西跟着赛道走。哪怕人挨了打、换了剑头，也得把这一抛走完。
import { clamp, ease, smooth, wrapAng } from '../../engine/util.js';
import { SH } from '../../engine/fx.js';
import { Head } from './base.js';
const { sin, cos, hypot, atan2, PI, abs, max, min } = Math, CD = 0.55, SKY = 0x58eaff, GOLD = 0xffd544;

/** 刃从地上撩到头顶。略往侧面拧，不让正对镜头的刀光变成一条细线 */
export function lift(H, tilt, a, gold) {
  const B = H.B, r = H.len, N = 3; H.trail.glow = gold ? GOLD : SKY;
  for (let i = 1; i <= N; i++) {
    const q = B.tilt + (tilt - B.tilt) * i / N, ang = B.a + wrapAng(a - B.a) * i / N, x = sin(ang), z = cos(ang), y = B.y + H.y, w = cos(q), h = -sin(q);
    H.trail.add(H.x + x * w, y + h, H.z + z * w, H.x + x * w * r, max(0.1, y + h * r), H.z + z * w * r);
  }
  B.a = a; B.tilt = tilt;
}

export class Boar extends Head {
  static tag = '挑'; static say = '挑起身前的东西砸回去，迎着冲锋能挑翻猪大王';
  reset() { super.reset(); this.t = this.cool = 0; this.active = this.sent = false; this.shot = null; this.dq = 1; this.count = 0; }
  get busy() { return this.active; }
  get cd() { return this.cool / CD; }
  get reach() { return this.H.len + 1.05; }
  get half() { return 1.22 + this.n * 0.052; }
  get range() { return 11.8 + this.n * 0.92; }
  quit() {
    const { H } = this;
    if (this.active) { H.B.tilt = H.B.roll = H.B.push = 0; H.B.y = 0.8; H.trail.clear(); this.sq = H.sq = 1; }
    this.active = false; this.shot = null; this.hot = this.count = 0;
  }
  clear() { this.quit(); this.cool = 0; }
  /** 用起脚的位置扫到蹬出去的位置。近身的也收进来，免得滚得快的草垛从脚下漏过去 */
  inside(o, a, x, z, reach = this.reach) {
    const dx = o.x - x, dz = o.z - z, r = o.r ?? o.K.r, v = dx * sin(a) + dz * cos(a);
    return v >= -r && v + r >= hypot(dx, dz) * cos(this.half) && hypot(dx, dz) < reach + r * 0.65 + max(0, v) * 0.15;
  }
  /** 没给方向时优先接冲锋，其次找一面既捞得多又能砸中大王的扇子 */
  dir(i) {
    const intercept = this.G.game.mode.intercept?.(this.H.x, this.H.z);
    if (intercept != null) return intercept;
    if (i.skA != null) return i.skA;
    if (i.aim != null) return i.aim;
    if (hypot(i.x, i.z) > 0.22) return atan2(i.x, i.z);
    const { G, H } = this, b = G.boss, m = G.game.mode, a = atan2(b.X - H.x, b.Z - H.z);
    if (b.st === 'dash' || b.st === 'aim') return a;
    let best = a, score = -1;
    for (const da of OFF) {
      const q = a + da; let n = 0;
      for (const o of m.ob) if ((o.k !== 'stone' || this.n >= 3) && this.inside(o, q, H.x, H.z)) n++;
      for (const f of G.foes.L) if (this.inside(f, q, H.x, H.z)) n++;
      const v = n * (abs(da) < 0.8 ? 1.6 : 1) - abs(da) * 0.26;
      if (v > score) { score = v; best = q; }
    }
    return best;
  }
  /** 锁的是落点。方向差太多就找那个方向上最密的一堆，鼠标指着空地也能往那儿抛 */
  aim(a, x, z, i) {
    const { G } = this, b = G.boss, L = G.foes.L, R = this.range, dx = b.X - x, dz = b.Z - z, d = hypot(dx, dz), off = abs(wrapAng(atan2(dx, dz) - a));
    this.lock = d < R + b.r && off < 0.78 && b.hp > 0;
    this.precise = off < 0.29;
    if (this.lock) { this.tx = b.X; this.tz = b.Z; return; }
    const p = i.aim != null && i.skA == null && i.at, r = p ? clamp(hypot(p.x - x, p.z - z), 2.8, R) : R;
    this.tx = x + sin(a) * r; this.tz = z + cos(a) * r;
    let score = -1;
    for (const f of L) {
      const dx = f.x - x, dz = f.z - z, u = abs(wrapAng(atan2(dx, dz) - a)); if (u > 1.03 || hypot(dx, dz) > R) continue;
      let v = -u * 0.75;
      for (const o of L) if (hypot(f.x - o.x, f.z - o.z) < 2.7 + this.n * 0.22) v++;
      if (v > score) { score = v; this.tx = f.x; this.tz = f.z; }
    }
  }
  tick(dt) {
    this.cool = max(0, this.cool - dt);
    // 刺还没收招时也记住点按。别让别的关、结算或暂停替玩家出手。
    if (this.H.st && this.H.front?.k === 'boar') this.press(dt, this.G.inp);
  }
  step(dt, i) {
    const { H, G } = this, B = H.B, m = G.game.mode;
    if (G.game.quiet || G.game.state !== 'play') return false;
    if (H.ubuf && H.pax.length) { this.quit(); return false; }
    this.press(dt, i);
    if (!this.active) {
      const a = this.dir(i); this.a = a;
      // 别把上一挑收剑时的连点攒成下一次迎击，亮键前仍留一小拍余量。
      if (this.cool > 0.14) this.hot = 0;
      if (!this.hot || this.cool > 0) return false;
      if (m.riding) m.off();
      this.t = this.hot = 0; this.shot = null; this.sent = this.big = this.block = false; this.active = true; this.cool = CD;
      this.x = H.x; this.z = H.z; H.a = a; H.sw = G.play.swing = null; H.cool = 0; H.trail.clear(); H.sq = 0.76; this.sq = 0.62;
      G.audio.play('swing', { len: H.len });
    }
    this.t += dt; const t = this.t;
    if (!this.sent && i.skA != null) this.a = m.intercept?.(this.x, this.z) ?? i.skA;
    // 触屏拖过按钮边缘往往已经出手了。刚离剑的一小段还能改落点，不再捞第二把。
    if (this.shot && t < 0.2 && i.skA != null && i.skA !== this.shot.a) {
      this.aim(i.skA, this.x, this.z, i);
      Object.assign(this.shot, { a: i.skA, x: this.tx, z: this.tz, locked: this.lock, precise: this.precise });
    }
    const a = H.a = this.a, lunge = min(t / 0.12, 1);
    H.vx = H.vz = 0;
    if (!this.block) {
      H.x = this.x + sin(a) * 1.32 * ease.outQuad(lunge); H.z = this.z + cos(a) * 1.32 * ease.outQuad(lunge); G.world.clamp(H, 0.42);
      if (t <= 0.12) H.inv = max(H.inv, 0.12 - t + dt);
    }
    const low = 0.26 / H.len;
    if (t < 0.05) { B.a = a + 0.38; B.tilt = low; B.y = 0.69; B.roll = 0.72; return true; }
    if (!this.sent) {
      this.sent = true; B.a = a + 0.38; B.tilt = low; this.scoop(m, a, i);
    }
    const k = min(1, (t - 0.05) / 0.112), q = ease.outQuad(k), back = smooth(clamp((t - 0.17) / 0.135, 0, 1));
    B.y = 0.8 + (0.35 * q - 0.1) * (1 - back); B.roll = (0.72 + q * 0.68) * (1 - back);
    if (this.block && !this.count) { B.tilt = low - sin(PI * lunge) * 0.34; B.a = a; }
    else if (k < 1 || B.tilt > -0.9 && t < 0.2) lift(H, low - q * 1.55, a + 0.38 - q * 0.83, this.big);
    else { B.a = a - 0.45 + back * 0.87; B.tilt = -1.46 * (1 - back); }
    if (t > 0.305 || (t > 0.155 && H.buf > 0 && H.cd <= 0)) { this.active = false; B.y = 0.8; B.roll = B.tilt = 0; return false; }
    return true;
  }
  scoop(m, a, i) {
    const { G, H, x, z } = this, F = G.foes, n = this.n, L = [];
    // 半空的泥团也算。先从原来的队列里拿走，飞行中不能再被砍、刺或挑第二遍。
    for (let j = m.ob.length - 1; j >= 0; j--) {
      const o = m.ob[j]; if (!this.inside(o, a, x, z)) continue;
      if (o.k === 'stone' && n < 3) {
        if (!this.block) { G.audio.play('clang'); G.fx.spark(o.x, 0.7, o.z, a + PI, GOLD, m.bits(10)); G.view.shake(0.2); G.hold(0.045); }
        this.block = true; continue;
      }
      if (o.warn) o.warn.cancelled = true; m.ob.splice(j, 1); L.push(o);
    }
    for (let j = F.L.length - 1; j >= 0; j--) { const f = F.L[j]; if (!this.inside(f, a, x, z)) continue; F.gone(f); L.push(f); }
    const flip = m.canFlip(a, x, z), count = this.count = L.length;
    if (this.block && !flip) { H.x = x; H.z = z; }
    if (!count && !flip) return;
    const big = this.big = count >= 5 || flip, c = big ? GOLD : SKY;
    this.sq = 1.38; H.sq = 1.15;
    G.hold(flip ? 0.106 : big ? 0.073 : 0.038); G.view.shake(flip ? 0.58 : big ? 0.36 : 0.16); G.view.zoomPunch(big ? 0.072 : 0.033); G.view.push(a, big ? 0.34 : 0.16);
    G.audio.play('voice', { k: 'boar', do: 'use', v: big ? 1 : 0.65 }); G.audio.play('slice', { n: big ? 7 : count });
    const X = x + sin(a) * 2.7, Z = z + cos(a) * 2.7;
    G.fx.ring(X, Z, big ? 4.2 : 2.5, { color: c, life: 0.24, width: 0.23 });
    G.fx.burst(X, 0.28, Z, { n: m.bits(big ? 22 : 9), r: 1.9, colors: [c, 0xffffff], ang: a, spread: 1.2, speed: [2, 7], up: [5, 12], size: [0.12, 0.28], life: [0.2, 0.42], shape: SH.streak, g: 17 });
    if (flip) m.flip(n);
    if (!count) return;
    this.aim(a, x, z, i); G.stat.scoop = max(G.stat.scoop, count);
    if (count >= 5) G.audio.play('hero_big');
    // 一把扇开，落点收拢。整批只结一次伤害、一次顿帧，免得满剑的时候卡成一格一格。
    this.shot = m.volley(L, n, a, this.tx, this.tz, this.lock, this.precise);
  }
  draw(dt, x, y, z, p) {
    const { G, H } = this, m = G.game.mode;
    super.draw(dt, x, max(0.47, y), z, p);
    if (this.active || this.cool > 0.12 || H.st || H.co || H.dead || G.game.quiet || G.game.state !== 'play') return;
    const a = this.a ?? H.a; this.aim(a, H.x, H.z, G.inp);
    m.sight(this, a);
  }
}
const OFF = [0, 0.46, -0.46, 1.25, -1.25, 2.3, -2.3, PI];
