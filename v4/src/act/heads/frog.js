// 弹簧蛙的本事：舌头弹出去粘住远处的花或者怪，把自己拽过去砸一下。沿途的小怪一起粘走，落地在前头排成一溜，好一刺全穿。
// 关卡要给：anchors() 哪些花能粘，touch(p) 踩上花了，land(x, z) 离这儿最近的能站的地方，row(i, a) 落地后第 i 只怪摆哪儿，
// fall() 掉水里了，stomp(b, n) 踹着老大了，swat(b) 老大正憋劲的时候去粘它，被顶飞。
import { clamp, damp, rand, wrapAng, ease } from '../../engine/util.js';
import { SH } from '../../engine/fx.js';
import { MID } from '../../models.js';
import { voice } from '../foes.js';
import { Head, put } from './base.js';
const { sin, cos, hypot, atan2, PI, abs, max, min } = Math;
/** 舌头够多远（米）：空剑这么远，里头每多串一只再远一点 */
export const REACH = 10, MORE = 0.8;

export class Frog extends Head {
  static tag = '弹'; static say = '舌头粘住花，把自己弹过去';
  reset() { this.st = 'idle'; this.t = 0; this.tar = null; this.hot = 0; this.was = false; this.cool = 0; this.rest = 9; this.chain = this.said = 0; this.bag = []; this.past = []; this.tip = null; this.v = 0; this.sq = 1; this.born = 0; }
  get reach() { return REACH + MORE * this.n; }
  get busy() { return this.st !== 'idle' && this.st !== 'lash'; }
  get fly() { return this.st === 'pull' || this.st === 'hop'; }
  // ———— 粘谁 ————
  /** 目标这会儿在哪儿 */
  at(t) { return t.k === 'flower' ? { x: t.p.x, z: t.p.z, y: t.p.jet ? t.p.y + 0.6 : 0.5 } : t.k === 'boss' ? { x: t.b.X, z: t.b.Z, y: t.b.y + 1.9 } : { x: t.f.x, z: t.f.z, y: t.f.y + 0.6 }; }
  ok(t) { return t.k === 'flower' ? t.p.up : t.k === 'boss' ? t.b.on && t.b.hp > 0 && !t.b.gone : this.G.foes.L.includes(t.f) && t.f.st !== 'bag'; }
  /** 会粘住谁。方向上有花先认花，小怪绝不抢；没花才认怪，已经刺得穿的不认（该去刺了）。推着摇杆朝摇杆挑，鼠标朝光标挑，都没有就朝脸、再朝前方。hold：按着不放只管接着飞花，不粘小怪（免得原地打转），也不碰老大（那得自己看准了点） */
  pick(inp, hold = false) {
    const { G, H } = this, R = this.reach, b = G.boss, L = [], add = (t, x, z, near) => { const d = hypot(x - H.x, z - H.z); if (d <= R && d > near) L.push({ t, x, z, d, a: atan2(x - H.x, z - H.z) }); }, A = G.game.mode.anchors(); this.far = null;
    // 举起来的东西离人很高，落点却可能就在脚底。没给方向就接最近的一只。
    const grabs = G.game.mode.grabs?.();
    if (!hold && grabs?.length) {
      const dir = inp.skA ?? inp.aim ?? (hypot(inp.x, inp.z) > 0.25 ? atan2(inp.x, inp.z) : null);
      let pick = null, score = Infinity;
      for (const g of grabs) {
        if (!g.on) continue;
        const dx = g.X - H.x, dz = g.Z - H.z, d = hypot(dx, dz), off = dir == null ? 0 : abs(wrapAng(atan2(dx, dz) - dir));
        const pointed = inp.skA == null && inp.aim != null && inp.at && hypot(g.X - inp.at.x, g.Z - inp.at.z) < 3.8;
        if (d > R + 6 || (!pointed && off > 0.92 && d > 2.3)) continue;
        const v = pointed ? -5 : off * 2 + d * 0.1; if (v < score) { score = v; pick = g; }
      }
      if (pick) return { k: 'boss', b: pick, grab: true };
    }
    for (const p of A) if (p.up) add({ k: 'flower', p }, p.x, p.z, p.r * 0.75);
    if (!hold && b?.on && b.hp > 0 && !b.gone) add({ k: 'boss', b }, b.X, b.Z, 1);
    for (const f of G.foes.L) if (f.st !== 'spawn' && f.st !== 'bag' && !G.foes.ripe(f) && !(hold && f.K.small)) add({ k: 'foe', f, big: !f.K.small }, f.x, f.z, 0.9);
    const best = (f) => { let q = null, v = 1e9; for (const c of L) { const s = f(c); if (s !== null && s < v) { v = s; q = c; } } return q?.t ?? null; };
    if (inp.aim !== null && inp.at) { const { x, z } = inp.at, d = (c) => hypot(c.x - x, c.z - z); let q = best((c) => (c.t.k === 'flower' && d(c) < c.t.p.r + 1 ? d(c) : c.t.k === 'boss' && d(c) < 3.6 ? d(c) - 1.5 : null)); if (q) return q; this.far = A.find((p) => p.up && !p.jet && hypot(p.x - x, p.z - z) < p.r + 0.4 && hypot(p.x - H.x, p.z - H.z) > R) ?? null; if (this.far) return null; q = best((c) => (c.t.k === 'foe' && d(c) < 2.2 ? d(c) : null)); if (q) return q; }
    const way = (dir, w) => { const off = (c) => abs(wrapAng(c.a - dir)); return best((c) => (c.t.k !== 'foe' && off(c) < w ? off(c) * 2.4 - (c.t.k === 'boss' ? (c.t.b.st === 'rest' ? 0.8 : 0.25) : c.d * 0.05) : null)) ?? best((c) => (c.t.k === 'foe' && off(c) < w ? off(c) * 2 + c.d * (c.t.big ? 0.04 : 0.07) - (c.t.big ? 0.25 : 0) : null)); };
    if (inp.skA != null) return way(inp.skA, 0.6); if (inp.aim !== null) return way(inp.aim, 0.5); if (hypot(inp.x, inp.z) > 0.25) { const d = atan2(inp.x, inp.z); return way(d, 0.72) ?? (hold ? null : way(d, 1.2)); } /* 点的时候斜前方的也认，按着就得推准 */
    return way(H.a, 0.6) ?? way(PI, 1.25) ?? best((c) => (this.past.includes(c.t.p) ? null : c.d));
  }
  // ———— 每帧。回 true 就是人归它管，别的都别动 ————
  step(dt, inp) {
    const { G, H } = this, top = !!H.front; this.press(dt, inp); this.cool = max(0, this.cool - dt); this.t += dt; const push = inp.aim !== null || inp.skA != null || hypot(inp.x, inp.z) > 0.25;
    if (!this.busy) {
      this.rest += dt; if (this.rest > 0.75) { this.chain = this.said = 0; this.past = []; } if (this.st === 'lash') this.lash(); this.tar = top && !H.co ? this.pick(inp) : null; if (!top || H.co) return false;
      // 点一下：什么都能粘，够不着就空甩（人照走）。按着推：一路接着飞，不粘小怪
      if (this.cool <= 0) { const t = this.hot > 0 ? this.tar : inp.skill && push && this.rest > 0.1 ? this.pick(inp, true) : null; if (t) { this.hot = 0; this.fire(t); } else if (this.hot > 0 && this.st === 'idle') { this.hot = 0; this.pick(inp); this.miss(inp); } }
      if (!this.busy) return false;
    }
    // 半路上也能刺、能放，就从半空里起手
    if (this.st !== 'out' && ((H.ubuf > 0 && H.pax.length) || (H.buf > 0 && H.cd <= 0))) { this.quit(); return false; }
    this[this.st](dt, inp); this.carry(dt); H.vx = H.vz = 0; return true;
  }
  lost() { if (this.busy && this.st !== 'hop') this.quit(); }
  /** 中途撒手：身后粘着的怪撒开 */
  quit() { const { H } = this; this.st = 'idle'; this.t = 0; this.tip = null; H.fly = false; this.rest = 0; for (const f of this.bag) { f.st = 'air'; f.t = 0; f.vx = f.vz = 0; f.vy = 2; f.dizzy = true; } this.bag = []; }
  fire(t, quick) {
    const { G, H } = this, p = this.at(t); this.go = t; this.bad = t.k === 'boss' && t.b.flash(); this.tip = null; this.st = 'out'; this.t = 0; this.wind = quick ? 0.015 : 0.06 + H.w * 0.018; this.d0 = hypot(p.x - H.x, p.z - H.z); H.a = H.B.a = atan2(p.x - H.x, p.z - H.z); this.len = 0; this.sq = 0.62; H.fly = H.y > 0.1; H.sw = null; H.cool = 0; if (!quick) G.audio.play('blip', { n: 3, v: 0.6 });
  }
  /** 舌头弹出去 */
  out(dt) {
    const { G, H } = this, t = this.go; if (!this.ok(t)) { this.drop(); return; } const p = this.at(t); H.a = H.B.a = atan2(p.x - H.x, p.z - H.z); if (this.t < this.wind) { this.sq = 0.6; return; } if (!this.len) { G.audio.play('dash', { v: 0.7 }); G.audio.play('voice', { k: 'frog', do: 'use' }); this.sq = 1.3; } const d = hypot(p.x - H.x, p.z - H.z); this.len += 85 * dt; this.tip = p; this.k = min(1, this.len / max(d, 0.1));
    if (this.k >= 1 && this.bad && t.b.flash()) { this.tip = null; G.game.mode.swat(t.b); return; } /* 发着红还去粘：舌头刚碰上就被弹开 */
    if (this.k >= 1) { this.st = 'pull'; this.t = 0; this.v = 9; this.d0 = max(d, 0.5); this.y0 = H.y; H.fly = true; this.sq = 1.4; G.stat.flies = (G.stat.flies ?? 0) + 1; G.audio.play('plop', { n: min(9, this.chain) }); G.audio.play('leap', { dur: 0.35, v: 0.6 }); G.view.zoomPunch(0.02); G.fx.ring(H.x, H.z, 1.8, { color: 0xffffff, life: 0.3 }); G.fx.burst(p.x, p.y + 0.4, p.z, { n: 7, colors: [0xffb8c8, 0xffffff], speed: [1, 4], up: [1, 4], size: [0.14, 0.3], life: [0.25, 0.5], shape: SH.puff, g: 8 }); G.game.mode.kick?.(H.x, H.z); }
  }
  /** 被舌头拽着飞过去 */
  pull(dt) {
    const { G, H } = this, t = this.go; if (!this.ok(t)) { this.drop(); return; } const p = this.at(t), stop = t.k === 'flower' ? (t.p.jet ? 0.9 : 0.05) : t.k === 'boss' ? 2 : t.f.K.r * 0.6 + 0.35; let dx = p.x - H.x, dz = p.z - H.z, d = hypot(dx, dz); this.v = min(26 + min(8, this.chain) * 1.1, this.v + 150 * dt); const go = min(max(0, d - stop), this.v * dt); if (d > 0.01) { H.x += dx / d * go; H.z += dz / d * go; H.a = H.B.a = atan2(dx, dz); } d -= go; this.tip = p; this.k = 1; this.sq = 1.2;
    const k = clamp(1 - (d - stop) / this.d0, 0, 1); H.y = this.y0 * (1 - k) + (t.k === 'flower' && !t.p.jet ? 0 : p.y) * k + 4 * k * (1 - k) * (0.5 + this.d0 * 0.085); H.inv = max(H.inv, 0.16);
    for (const f of G.foes.L) if (f.K.small && f.st !== 'spawn' && f.st !== 'bag' && f !== t.f && f.y < 2.6 && hypot(f.x - H.x, f.z - H.z) < 1.7) { G.foes.drop(f); f.st = 'bag'; f.t = 0; f.fl = 1; f.sq = 0.6; this.bag.push(f); G.audio.play('plop', { n: 3 + this.bag.length }); voice(G, f.k, 'poke'); }
    this.ft = (this.ft ?? 0) + dt; if (this.ft > 0.03) { this.ft = 0; G.fx.burst(H.x, H.y + 0.6, H.z, { n: 1, colors: [0xffffff, 0xdff4ff], r: 0.7, speed: [0, 0.5], up: [-0.4, 0.4], size: [0.16, 0.34], life: [0.2, 0.36], shape: SH.streak, g: 0 }); if (!G.world.dry(H.x, H.z)) G.fx.ring(H.x, H.z, 0.9, { color: 0xffffff, life: 0.35, a: 0.6 }); }
    if (d <= stop + 0.06 || this.t > 1.1) this.hit(t, p);
  }
  /** 到了：花就踩上去，怪就砸一下弹开 */
  hit(t, p) {
    const { G, H } = this, a = H.a, m = G.game.mode, o = t.p ?? t.f ?? t.b; if (!this.past.includes(o)) this.chain++; this.past = [o, ...this.past].slice(0, 3); G.stat.chain = max(G.stat.chain ?? 0, this.chain); this.tip = null; this.sq = 0.5; H.sq = 0.7; const pad = t.k === 'flower' && !t.p.jet; if (pad) { H.x = p.x; H.z = p.z; } const got = this.slam(p.x, p.z, a, t); if (H.co || G.game.quiet) return; if (H.cd > 0.02) H.cd = max(0.02, H.cd - 0.45 - got * 0.3);
    if (!m.noText && this.chain && this.chain % 5 === 0 && this.said !== this.chain) { this.said = this.chain; G.fx.text(H.x, 3.4, H.z, `连飞 ${this.chain}`, { color: this.chain > 5 ? '#ffd84a' : '#ffffff', size: 24 + min(12, this.chain), life: 0.9 }); } G.audio.play('blip', { n: min(16, 3 + this.chain) });
    if (pad) { H.y = 0; H.fly = false; H.ox = H.x; H.oz = H.z; m.touch(t.p, this); this.spill(a); this.st = 'idle'; this.t = 0; this.rest = 0; this.cool = this.hot > 0 ? 0 : 0.03 + H.w * 0.014; this.from = t; G.audio.play('thud', { vol: 0.6 }); }
    else { if (t.p) m.touch(t.p, this); const r = t.k === 'boss' ? -3.4 : 1.3, q = m.rebound?.(t) ?? m.land(p.x + sin(a) * r, p.z + cos(a) * r), far = t.k !== 'boss' && hypot(q[0] - H.x, q[1] - H.z) > 4.5; /* 砸完怪接着往前弹，砸完老大往后弹 */ if (far) { this.spring(H.x + sin(a) * 1.4, H.z + cos(a) * 1.4, 3); this.T = 0.95; this.wet = true; } else this.spring(q[0], q[1], t.grab ? 0.9 : t.k === 'boss' ? 2.6 : 1.9); if (t.grab) this.T = min(this.T, 0.56); this.spill(a); }
  }
  /** 弹起来，落到 (x, z)。在半空里随时能接下一口；底下是水又没接上（wet），就掉进去 */
  spring(x, z, h) { const { H } = this; Object.assign(this, { st: 'hop', t: 0, x0: H.x, z0: H.z, hy: H.y, x1: x, z1: z, hh: h, wet: false, T: 0.42 + hypot(x - H.x, z - H.z) * 0.035 }); H.fly = true; }
  hop(dt, inp) {
    const { G, H } = this, k = min(1, this.t / this.T); H.x = this.x0 + (this.x1 - this.x0) * k; H.z = this.z0 + (this.z1 - this.z0) * k; H.y = this.hy * (1 - k) + 4 * k * (1 - k) * this.hh; if (this.t < 0.14) H.inv = max(H.inv, 0.05); this.tar = H.front ? this.pick(inp) : null; const push = inp.aim !== null || inp.skA != null || hypot(inp.x, inp.z) > 0.25;
    if (H.front && this.t > 0.07 && this.cool <= 0) { const t = this.hot > 0 ? this.tar : inp.skill && push && k > (this.wet ? 0.22 : 0.45) ? this.pick(inp, true) : null; if (t && !(t.k === 'boss' && this.past[0] === t.b && this.t < 0.36)) { this.hot = 0; this.fire(t, true); return; } } /* 踹老大一脚是一脚，弹到高处才踹得下一脚 */ if (k < 1) return;
    H.y = 0; H.fly = false; if (!G.world.dry(H.x, H.z)) { /* 底下是水，或者要落的那片刚沉了 */ if (this.wet) { this.st = 'idle'; this.t = 0; this.chain = 0; G.game.mode.fall(); return; } if (G.world.shore(H)[1] > 1.3) { this.over(); return; } } H.ox = H.x; H.oz = H.z; G.world.clamp(H, 0.42); this.st = 'idle'; this.t = 0; this.rest = 0; this.cool = 0.03; H.sq = 0.8; G.fx.ring(H.x, H.z, 1.4, { color: 0xffffff, life: 0.3 }); G.audio.play('plop', { n: 1 }); G.game.mode.kick?.(H.x, H.z);
  }
  /** 人在水面上空，手上的动作做完了：岸近就蹦回去，远就掉下去 */
  over() { const { G, H } = this, m = G.game.mode, [x, z] = m.land(H.x, H.z); if (hypot(x - H.x, z - H.z) > 4.5) m.fall(); else this.spring(x, z, 1.1); }
  /** 要粘的没了：就近落下 */
  drop() { const { G, H } = this, q = G.game.mode.land(H.x, H.z); this.tip = null; this.spill(H.a); if (H.y < 0.1 && G.world.dry(H.x, H.z)) { this.st = 'idle'; this.rest = 0; this.t = 0; H.fly = false; return; } if (hypot(q[0] - H.x, q[1] - H.z) > 4.5) { this.spring(H.x, H.z, 2); this.T = 0.8; this.wet = true; } else this.spring(q[0], q[1], 0.7); }
  /** 跟前什么都够不着：舌头空甩一下，伸到头是多远看得见。人该走走、该蹦蹦 */
  miss(inp) { const { G, H } = this, p = this.far, a = p ? atan2(p.x - H.x, p.z - H.z) : inp.skA ?? inp.aim ?? (hypot(inp.x, inp.z) > 0.25 ? atan2(inp.x, inp.z) : H.a); this.st = 'lash'; this.t = 0; this.la = a; this.ll = this.reach * 0.92; if (p) p.kick = 1; G.audio.play('swing', { len: 4 }); }
  lash() { const { H } = this, k = this.t / 0.3, r = H.len + sin(min(1, k) * PI) * (this.ll - H.len); if (!H.sw) H.a = H.B.a = this.la; this.k = 1; this.tip = { x: H.x + sin(this.la) * r, y: 0.7, z: H.z + cos(this.la) * r }; this.sq = 1.2; if (k >= 1) { this.tip = null; this.st = 'idle'; this.t = 0; this.cool = 0.1; } }
  /** 落点一圈：小的砸到能刺，大的掉血 */
  slam(x, z, a, t) {
    const { G, H } = this, F = G.foes, n = this.n, R = 2.3 + n * 0.12, big = 8 + n * 0.7; let got = t.p?.jet ? 1 : 0; for (const f of [...F.L]) { if (f.st === 'bag' || (f.st === 'spawn' && f.y > 3) || hypot(f.x - x, f.z - z) > R + f.K.r) continue; got++; if (f.K.small) { F.drop(f); f.hp = min(f.hp, F.low(f)); f.fl = 1; this.bag.push(f); f.st = 'bag'; continue; } const me = t.f === f, was = F.ripe(f), air = f.st === 'act' && f.y > 1; F.hurt(f, air ? f.hp - 1 : min(f.hp - 1, me ? big : big * 0.6), a + rand(-0.5, 0.5), 1.6, { how: 'slash' }); if (air && !was) f.dz = 3.6; }
    if (t.k === 'boss') { got += 2; G.game.mode.stomp(t.b, 10 + n * 2.5); } G.fx.ring(x, z, R + 0.6, { color: 0xffd0dc, life: 0.36, width: 0.36 }); G.view.shake(0.14 + got * 0.05 + H.w * 0.02); G.hold(got ? 0.045 : 0.02); if (got) { G.fx.hit(x, 0.8, z, a, 0xffffff, 3); G.audio.play('slice', { n: min(6, got) }); G.stat.cut = max(G.stat.cut, got); } return got;
  }
  /** 粘来的、砸着的小怪，在落点前头排成一溜，金着 */
  spill(a) { const { G } = this, F = G.foes, m = G.game.mode; this.bag.forEach((f, i) => { if (!F.L.includes(f)) return; const [x, z] = m.row(i, a), dx = x - f.x, dz = z - f.z, T = 0.42; f.hp = min(f.hp, F.low(f)); f.dz = 2.8; f.y = 0.05; F.fling(f, atan2(dx, dz), hypot(dx, dz), true); f.vy = 27 * T / 2; }); this.bag = []; }
  /** 粘着的怪跟在身后甩 */
  carry(dt) { const { H } = this, s = sin(H.a), c = cos(H.a), t = this.G.t; this.bag.forEach((f, i) => { const r = 0.9 + i * 0.5, w = sin(t * 13 + i * 1.4) * 0.35; f.x = damp(f.x, H.x - s * r + c * w, 22, dt); f.z = damp(f.z, H.z - c * r - s * w, 22, dt); f.y = damp(f.y, max(0.2, H.y + 0.1), 18, dt); f.a += dt * 9; }); }
  // ———— 画 ————
  /** x y z 是剑尖，by 是剑的高度，tilt 剑抬多高 */
  draw(dt, x, y, z, p) {
    const { G, H } = this, A = G.arch, t = G.t, a = H.B.a, sx = sin(a), sz = cos(a); this.born = min(1, this.born + dt * 3); const want = this.st === 'idle' ? 1 + sin(t * 5) * 0.035 : this.st === 'hop' ? 1.08 : this.sq; this.dq = damp(this.dq ?? 1, want, 22, dt); this.sq = damp(this.sq, 1, 9, dt); const q = this.dq, s = 1.02 * ease.outBack(this.born), wob = sin(t * (6 + p.wob * 20) + p.ph) * (0.05 + p.wob * 0.25), fy = y - MID.frog * s * q * 0.95, sd = s * (1.5 - q * 0.5); p.wob = max(0, p.wob - dt * 1.4); p.wx = x; p.wz = z;
    A.get('frog').dyn.push(put(x, fy, z, a, sd, s * q, sd * (this.st === 'pull' ? 1.12 : 1), H.B.tilt * 0.8, wob), null, p.wob > 0.85 ? 0.5 : 0);
    const mx = x + sx * s * 0.42, my = fy + s * q * 0.44, mz = z + sz * s * 0.42; if (this.tip) { const e = this.tip, k = this.k ?? 1; this.rope(mx, my, mz, mx + (e.x - mx) * k, my + (e.y - my) * k, mz + (e.z - mz) * k); }
    // 按下去会粘住谁：一串圆点拱过去
    const g = this.tar; if (g && !this.tip && !H.co && !H.st && !H.dead && G.game.state === 'play' && !G.game.quiet && this.ok(g)) { const e = this.at(g), d = hypot(e.x - mx, e.z - mz), n = clamp(Math.round(d / 0.95), 2, 14), u = (t * 2.2) % 1; for (let i = 0; i < n; i++) { const k = (i + u) / n, h = 4 * k * (1 - k) * (0.4 + d * 0.06), r = 0.36 * (0.6 + 0.5 * sin(k * PI)); A.get('bead').dyn.push(put(mx + (e.x - mx) * k, my + (e.y + 0.6 - my) * k + h, mz + (e.z - mz) * k, 0, r, r, r), null, 0); } if (g.k === 'boss') { if (dt > 0) G.fx.spot(e.x, e.z, 2.7 + sin(t * 8) * 0.12, { color: g.b.flash() ? 0xff4a4a : 0xffffff, life: 0.04, alpha: 0.45 }); } else if (dt > 0) G.fx.spot(e.x, e.z, (g.p?.r ?? g.f?.K.r ?? 1) * (g.p && !g.p.jet ? 0.75 : 1.5) + sin(t * 8) * 0.08, { color: 0xffffff, life: 0.04, alpha: 0.42 }); }
  }
  rope(x0, y0, z0, x1, y1, z1) { const A = this.G.arch, dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, d = hypot(dx, dy, dz); if (d < 0.1) return; const a = atan2(dx, dz), up = -atan2(dy, hypot(dx, dz)); A.get('tongue').dyn.push(put((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, a, 0.52, 0.62, d, up), null, 0); A.get('ball_').dyn.push(put(x1, y1, z1, a, 0.38, 0.38, 0.38), null, 0); }
}
