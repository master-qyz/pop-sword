// 剑的核心逻辑：长度（生长 / 缩短 / 剑阶）、挥砍、串、甩、奥义，以及命中判定的发起。
import * as THREE from 'three';
import { SwordMesh } from './swordmesh.js';
import { ArcTrail } from '../render/fx.js';
import { TIERS, tierOf } from '../content/tiers.js';
import { SWORDS } from '../content/swords.js';
import { TAU, angDiff, angOf, clamp, damp, dampAng, ease, rand } from '../core/util.js';

export const HAND = 0.5;   // 剑身起点离主角中心的距离
const C = new THREE.Color();
const D0 = (t, h) => Math.max(0, Math.hypot(t.x - h.x, t.z - h.z) - HAND);

export class Sword {
  constructor(G) {
    this.G = G;
    this.mesh = new SwordMesh(G.view.scene, SWORDS[G.save.data.sword] ?? SWORDS.iron);
    this.trail = new ArcTrail(G.view.scene, { life: 0.2, max: 110 });
    this.trail2 = new ArcTrail(G.view.scene, { life: 0.2, max: 110 }); // 双刃背剑
    this.reset();
  }

  reset() {
    const s = this.G.stats;
    this.len = this.shown = s?.baseLen ?? 2.6;
    this.vel = 0;
    this.best = this.peak = this.len; // best 决定缩短下限，挨打会降；peak 是本局纪录，只增不减
    this.hold = 0;
    this.tier = tierOf(this.len);
    this.tierBest = this.tier;
    this.ang = 0; this.pitch = 0.2; this.y = 0.9; this.angVel = 0;
    this.bend = 0; this.flash = 0; this.pulse = 9; this.heat = 0;
    this.swing = null; this.seq = 0; this.cool = 0; this.queue = 0;
    this.thrust = null; this.thrustCd = 0;
    this.raise = null; this.raiseCd = 0;  // 举剑过顶准备甩
    this.ult = 0; this.ultState = null;   // ult: 0..1 剑意槽
    this.combo = 0; this.comboT = 0; this.swingKills = 0;
    this.overrideLen = null;              // 演出时强制长度
    this.forced = null;                   // 演出时强制姿态 { ang, pitch, roll }
    this.mesh.setTier(this.tier);
    this.trail.clear(); this.trail2.clear();
    this.visible(true);
  }
  visible(v) { this.mesh.group.visible = v; }
  setSkin(id) { this.mesh.setSkin(SWORDS[id] ?? SWORDS.iron); }

  get base() { return this.G.stats.baseLen; }
  /** 缩短的下限：保留本局最高长度的一部分，成长不会清零 */
  get floor() { return Math.max(this.base, this.best * this.G.stats.keep); }
  /** 当前实际触及半径 */
  get reach() { return HAND + this.shown; }

  /** 这座岛大概能长到多长：越接近长得越慢，超过了也还在长，只是很慢 */
  get cap() { return this.G.stage?.def.cap ?? 40; }
  soft(k) { return 1 / (1 + (this.len / (this.cap * k)) ** 5); }
  /** 剑变长。amount 为基准米数（剑长 8 米的岛），连击越高长得越快（每 10 连 +4%，上限 +40%） */
  grow(amount, x, z) {
    const s = this.G.stats, g = amount * (this.cap / 8) * s.growth * this.comboK * this.soft(0.75) * (this.tierBest === 0 ? 1.3 : 1); // 第一次升阶前长得快些
    this.len += g;
    this.vel += Math.min(amount * 40, 1.6) * (1 + this.len * 0.06); // 每次命中都"窜"一下，肉眼可见
    this.hold = s.hold;
    this.pulse = 0; this.flash = Math.max(this.flash, 0.35);
    this.record();
    this.checkTier();
    return g;
  }

  /** 合体时窜长：定额加按比例，越长窜得越多 */
  spurt(v) {
    const g = (v * 0.9 + this.len * v * 0.11) * this.G.stats.growth * this.soft(1.1);
    this.len += g; this.vel += this.len * (2 + v * 3); this.pulse = 0; this.flash = 1; this.record(); this.checkTier(); return g;
  }
  /** 大口长：斩断地标、从 Boss 身上夺来的，按米给 */
  gain(m) { const g = m * (0.35 + 0.65 * this.soft(1.1)) * this.G.stats.growth; this.give(g); this.flash = 1; return g; }
  /** 接回断尖：原样加回 */
  give(v) { this.len += v; this.hold = Math.max(this.hold, 1); this.record(); this.pulse = 0; this.vel += v * 6; this.checkTier(); }
  record() { if (this.len > this.best) this.best = this.len; if (this.len > this.peak) { const a = Math.floor(this.peak / 10); this.peak = this.len; if (this.len >= 40 && Math.floor(this.len / 10) > a) this.G.bus.emit('mile', { len: Math.floor(this.len / 10) * 10 }); } }
  /** 首次升阶：剑猛地窜出一截再弹回 */
  surge() { this.len += this.len * 0.06; this.record(); this.vel += this.len * 7; this.pulse = 0; this.flash = 1; }

  get comboK() { return 1 + Math.min(this.combo, 100) * 0.004; }

  /** 被击中：断掉一截。返回失去的长度 */
  chip(frac) {
    const room = Math.max(0, this.len - this.base), lost = Math.min(room, Math.max(room * frac, 0.3));
    this.len -= lost; this.heat = 1; this.vel -= lost * 4;
    this.best = Math.max(this.len, this.best * (1 - frac * 0.5));
    this.checkTier();
    return lost;
  }

  checkTier() {
    const t = tierOf(this.len + (this.tier > 0 ? 0.35 : 0)); // 掉阶有 0.35 米缓冲
    const up = tierOf(this.len);
    if (up > this.tier) {
      this.tier = up; this.mesh.setTier(up);
      const first = up > this.tierBest;
      if (first) this.tierBest = up;
      this.G.bus.emit('tier', { tier: up, first });
    } else if (t < this.tier) { this.tier = t; this.mesh.setTier(t); this.G.bus.emit('tier', { tier: t, down: true }); }
  }

  // ———————————— 动作 ————————————
  get busy() { return !!(this.swing || this.thrust || this.raise || this.ultState || this.forced); }
  /** 串能够到多远 */
  get stabReach() { return HAND + this.shown * 1.12 + 2.2 * this.G.stats.thrustLen; }

  tryAttack() {
    if (this.busy) { if (!this.raise) this.queue = 0.18; return; }
    if (this.cool > 0) return;
    const s = this.G.stats, h = this.G.hero;
    const aim = h.aimAng, spin = this.seq === 2;
    const side = this.seq === 1 ? -1 : 1;       // 起手在哪一侧
    const arc = spin ? TAU * (s.spin || 1) : s.arc;
    const first = aim + side * s.arc / 2;
    const dur = (spin ? 0.34 * (0.75 + 0.25 * (s.spin || 1)) : 0.25) * (1 + 0.5 * this.shown / (this.shown + 22)) / s.swingSpd;
    this.swing = {
      kind: spin ? 'spin' : 'sweep', t: 0, wind: 0.045, dur, from: first, to: first - side * arc, a0: this.ang, last: first,
      sign: -side, tilt: (0.42 / (1 + this.shown * 0.16)) * (Math.random() < 0.5 ? 1 : 0.6) * side, hits: new Set(), kills: 0, n: 0,
      dmg: spin ? 1.35 : 1, brk: true, aim,
    };
    this.seq = (this.seq + 1) % 3;
    h.lunge(aim, spin ? 5 : 3.4);
    this.G.audio.play('swing', { len: this.shown, pitch: rand(0.94, 1.06) * (spin ? 0.85 : 1) });
    this.G.bus.emit('swing', this.swing);
  }

  /**
   * 串：剑伸出去，把准线上第一只活着挂到剑尖。
   * 出手瞬间就锁定目标，伸到头时才摘，不会因为它挪了半步而落空。硬家伙挡在前面则是一记重击。
   */
  tryThrust(tap = true) {
    if (this.thrustCd > 0 || this.thrust || this.raise || this.ultState) return false;
    const G = this.G, s = G.stats, h = G.hero, B = G.beads, loose = G.input.aim === null || G.input.mode !== 'mouse';
    // 重新按下才换种；按着不放只接着串同一种，剑外没有了就停着等，免得见谁串谁
    if (tap) B.hold = null; const near = B.scan(h.aimAng, this.stabReach, loose, B.hold), t = near[0], picks = [];
    if (B.hold && !t) return false;
    this.swing = null; this.thrustCd = s.thrustCd;
    if (t && B.ripe(t)) { const k = B.kindOf(t); B.hold = k; for (const e of near) { if (!B.ripe(e) || picks.length >= B.grabN) break; if (B.kindOf(e) === k) picks.push(e); } }
    const ang = t ? angOf(t.x - h.x, t.z - h.z) : h.aimAng, far = picks.at(-1) ?? t, D = far ? Math.hypot(far.x - h.x, far.z - h.z) : this.stabReach;
    this.thrust = { t: 0, dur: 0.3, ang, hits: new Set(), ext: 1, mul: Math.max(0.8, (D - HAND + (far?.r ?? 0) * 0.4) / this.shown), kills: 0, target: t ?? null, picks, done: false };
    this.ang = ang; h.lunge(ang, picks.length ? 6 : 8);
    G.audio.play('thrust', { len: this.shown }); G.view.push(ang, 1); G.bus.emit('thrust', this.thrust);
    return true;
  }
  /** 剑伸到头：该串的串走，该捅的捅 */
  stab(T) {
    const G = this.G, B = G.beads, h = G.hero; T.done = true; let got = 0, full = null;
    for (const e of T.picks) { if (!e.alive || !B.ripe(e)) continue; if (B.want(B.kindOf(e), e.lv ?? (e.elite ? 2 : 1)) === 'full') { full ??= e; break; } B.grab(e); got++; }
    const hard = full ?? (got ? null : T.target);
    if (got) { h.iframe = Math.max(h.iframe, 0.28); G.time.hitstop(0.045); G.view.shake(0.12); }
    if (hard?.alive) {
      T.hits.add(hard); G.combat.strike(hard, { kind: 'thrust', dmg: full ? 1.8 : 3, ang: T.ang, dir: T.ang, sign: 1, tip: true, knock: 1.6 });
      const piece = hard.owner?.tear?.(hard); // Boss 露破绽时一戳，扯下一块
      if (piece) { if (B.want(piece.k, piece.lv) === 'full') G.bus.emit('beadfull', { e: null }); else { B.push(B.make(piece.k, piece.lv, piece.id, { z: D0(hard, h), size: 1.4 })); G.audio.play('skewer', { x: hard.x, lv: 2, n: 1 }); G.bus.emit('skewer', { bead: B.list.at(-1), e: null }); h.iframe = Math.max(h.iframe, 0.5); } }
      if (full) { G.bus.emit('beadfull', { e: full }); G.fx.text(h.x, 2.8 * h.scale, h.z, '孔满了', { size: 24, color: '#ffd1d9', life: 0.8 }); }
    }
    const len = HAND + this.shown * T.mul; G.world.arc(h.x, h.z, len, (q, r) => { const dx = q.x - h.x, dz = q.z - h.z, s = Math.sin(T.ang), c = Math.cos(T.ang), f = dx * s + dz * c; return f > -r && f < len + r && Math.abs(dx * c - dz * s) < 0.5 + r ? f : -1; }, T.hits, { kind: 'thrust', sign: 1, ang: T.ang });
  }

  /** 甩：举剑过顶、刃口朝下，松手劈下，把剑尖那颗甩出去 */
  tryRaise() {
    if (this.raise || this.raiseCd > 0 || this.ultState) return false;
    const G = this.G;
    if (!G.beads.list.length) { G.audio.play('deny'); G.fx.text(G.hero.x, 2.6 * G.hero.scale, G.hero.z, '剑上是空的', { size: 22, color: '#e6ecff', life: 0.8 }); return false; }
    this.swing = this.thrust = null; this.queue = 0; this.raise = { t: 0, real: 0, phase: 'up', p0: this.pitch, hits: new Set() };
    G.audio.play('raise', { len: this.shown }); return true;
  }
  /** 甩多远：鼠标按光标距离，触屏按拖了多远，其余按最近的怪 */
  throwDist() { const G = this.G, I = G.input, h = G.hero, far = this.reach + 11; if (I.mode === 'touch' && I.drag.a !== null) return 3 + I.drag.k * (far - 3); if (I.mode === 'mouse' && I.mouse.seen && !I.kbAim) { const p = I.groundPoint(I.mouse.x, I.mouse.y); if (p) return clamp(Math.hypot(p.x - h.x, p.z - h.z), 3, far); } const t = G.enemies.autoAim(h, far - 3.5); return clamp(t ? Math.hypot(t.x - h.x, t.z - h.z) : this.reach + 4, 3, far); }

  /** 奥义「万丈」：剑暴涨并横扫数周 */
  tryUlt() {
    if (this.ult < 1 || this.ultState) return false;
    const G = this.G;
    this.ult = 0; this.swing = this.thrust = this.raise = null;
    const mul = Math.max(2.1, (this.shown + 7) / this.shown) * (1 + (G.stats.ultMul ?? 0));
    this.ultState = { t: 0, dur: 1.55, mul, k: 1, hits: new Set(), a0: this.ang, last: this.ang, turn: 0 };
    G.hero.iframe = Math.max(G.hero.iframe, 1.9);
    G.time.slow(0.25, 0.32);
    G.view.shake(0.4);
    G.audio.play('ult');
    G.fx.ring(G.hero.x, G.hero.z, 6, { color: TIERS[this.tier].trail2, life: 0.5, width: 0.5 });
    G.bus.emit('ult', this.ultState);
    return true;
  }

  // ———————————— 每帧 ————————————
  update(dt) {
    const G = this.G, h = G.hero, s = G.stats;
    this.cool -= dt; this.thrustCd = Math.max(0, this.thrustCd - dt); this.raiseCd -= dt; this.queue -= dt;
    // 连击计时
    if (this.comboT > 0 && (this.comboT -= dt) <= 0) { G.bus.emit('comboEnd', this.combo); this.combo = 0; }
    // 停手后缩短
    if (this.hold > 0) this.hold -= dt;
    else if (this.len > this.floor && !G.stage?.noDecay) {
      this.len = Math.max(this.floor, this.len - ((this.len - this.floor) * 0.16 + 0.25) * s.decay * dt);
      this.checkTier();
    }
    // 弹性生长
    const target = this.overrideLen ?? this.len * (this.ultState ? this.ultState.k * this.ultState.mul + (1 - this.ultState.k) : 1);
    const stiff = this.ultState ? 260 : 170, sub = Math.min(dt, 0.033);
    this.vel += ((target - this.shown) * stiff - this.vel * (this.ultState ? 24 : 15)) * sub;
    this.shown = Math.max(0.6, this.shown + this.vel * sub);

    const prevAng = this.ang;
    const width = s.width * (this.ultState ? 1.5 : 1);
    let pitch = this.pitch, y = 0.95, trail = false, extK = 1, t0 = prevAng;

    if (this.forced) {
      this.ang = this.forced.ang; pitch = this.forced.pitch;
      if (this.forced.fan) this.addFan(this.pitch, pitch, this.shown);
    } else if (this.ultState) {
      const u = this.ultState; u.t += dt;
      const p = clamp(u.t / u.dur, 0, 1);
      u.k = p < 0.12 ? ease.outBack(p / 0.12) : p > 0.86 ? 1 - (p - 0.86) / 0.14 : 1;
      const turns = 2.5 * TAU;
      const a = u.a0 - turns * (p < 0.12 ? 0 : ease.inOutCubic((p - 0.12) / 0.88) * 0.5 + (p - 0.12) / 0.88 * 0.5);
      const rev = Math.floor((u.a0 - a) / TAU);
      if (rev !== u.turn) { u.turn = rev; u.hits.clear(); G.audio.play('swing', { len: this.shown, pitch: 0.8 }); }
      this.ang = a; pitch = -0.02; trail = p > 0.1;
      if (trail) this.sweep(prevAng, a, u.hits, { kind: 'ult', dmg: 2.2, width });
      G.view.shake(dt * 1.4);
      if (p >= 1) { this.ultState = null; this.vel = 0; this.cool = 0.05; }
    } else if (this.thrust) {
      const T = this.thrust; T.t += dt;
      const p = T.t / T.dur;
      T.ext = p < 0.24 ? 0.7 + (T.mul - 0.7) * ease.outQuad(p / 0.24) : p < 0.44 ? T.mul : 1 + (T.mul - 1) * (1 - ease.inOutCubic((p - 0.44) / 0.56));
      extK = T.ext;
      this.ang = T.ang; pitch = 0.0;
      if (p >= 0.24 && !T.done) this.stab(T);
      if (p >= 1) { this.thrust = null; this.cool = 0.02; }
    } else if (this.raise) {
      const R = this.raise; R.t += dt; this.ang = h.aimAng;
      if (R.phase === 'up') {
        const k = clamp(R.t / 0.12, 0, 1); pitch = R.p0 + (-1.35 - R.p0) * ease.outQuad(k); R.roll = -Math.PI / 2 * ease.outQuad(k);
        if (R.t > 0.12 && (!G.input.held.throw || R.t > 1.1)) { R.phase = 'chop'; R.t = 0; G.audio.play('swing', { len: this.shown, pitch: 0.8 }); G.time.slowT = 0; }
        else if (R.t > 0.12 && !R.slow) { R.slow = true; G.time.slow(0.4, 0.55); }
      } else {
        const k = clamp(R.t / 0.1, 0, 1), was = this.pitch; pitch = -1.35 + 1.36 * ease.inQuad(k); this.addFan(was, pitch, this.shown);
        if (k >= 0.55 && !R.out) { R.out = true; G.beads.throw(this.ang, this.throwDist()); G.combat.line(h.x, h.z, this.ang, this.reach, width, R.hits, { kind: 'thrust', dmg: 1.2, noGrow: true }); G.view.shake(0.2); }
        if (R.t > 0.24) { this.raise = null; this.raiseCd = 0.5; this.cool = 0.04; }
      }
    } else if (this.swing) {
      const w = this.swing; w.t += dt;
      if (w.t < w.wind) { this.ang = w.a0 + angDiff(w.a0, w.from) * ease.outQuad(w.t / w.wind); w.last = w.from; }
      else {
        const p = clamp((w.t - w.wind) / w.dur, 0, 1), e = 1 - (1 - p) ** (w.kind === 'spin' ? 1.9 : 2.5);
        const a = w.from + (w.to - w.from) * e;
        pitch = w.tilt * Math.cos(e * Math.PI);
        t0 = w.last;
        this.sweep(w.last, a, w.hits, { kind: w.kind, dmg: w.dmg, width, swing: w });
        if (s.back > 0) this.sweep(w.last + Math.PI, a + Math.PI, (w.hits2 ??= new Set()), { kind: 'back', dmg: w.dmg * 0.7, width, swing: w, outer: HAND + this.shown * s.back });
        this.ang = a; w.last = a; trail = true;
        if (p >= 1) { this.swing = null; this.cool = 0.035 / s.swingSpd; G.bus.emit('swingEnd', w); }
      }
    } else {
      // 收势：长剑拖在身后，剑尖蹭地
      const drag = h.face + 2.55;
      this.ang = dampAng(this.ang, drag, 7, dt);
      pitch = Math.asin(clamp(0.78 / this.shown, 0, 0.5));
      if (this.seq && (this.idleT = (this.idleT ?? 0) + dt) > 0.7) this.seq = 0;
      if (h.speedNow > 3 && Math.random() < dt * 26 && this.shown > 4 && !this.hidden) {
        const r = this.reach * 0.985;
        G.fx.spark(h.x + Math.sin(this.ang) * r, 0.1, h.z + Math.cos(this.ang) * r, this.ang, TIERS[this.tier].trail2, 2);
      }
    }
    if (this.busy) this.idleT = 0;
    this.pitch = this.busy || this.forced ? pitch : damp(this.pitch, pitch, 10, dt);
    if (this.queue > 0 && !this.busy) { this.queue = 0; this.tryAttack(); }

    // —— 姿态与外形 ——
    const av = dt > 0 ? angDiff(prevAng, this.ang) / Math.max(dt, 0.004) : 0;
    this.angVel = damp(this.angVel, clamp(av, -30, 30), 22, dt);
    const L = this.shown * extK;
    this.bend = damp(this.bend, clamp(-this.angVel * 0.011, -0.22, 0.22) * L, 20, dt);
    const m = this.mesh, g = m.group;
    g.position.set(h.x + Math.sin(this.ang) * HAND * h.scale, h.y + y * h.scale, h.z + Math.cos(this.ang) * HAND * h.scale);
    g.rotation.set(this.pitch, this.ang, this.forced?.roll ?? this.raise?.roll ?? 0); // roll 绕剑身长轴翻转：0 平放，π/2 刃口朝下
    m.shape(L, width, this.bend);
    this.pulse += dt * 3.2; this.flash = Math.max(0, this.flash - dt * 4); this.heat = Math.max(0, this.heat - dt * 2.2);
    const u = m.mat.uniforms;
    u.uPulse.value = this.pulse; u.uFlash.value = this.flash * 0.6; u.uHeat.value = this.heat; u.uTime.value = G.time.now; u.uTip.value = 1 - s.tipZone;

    // —— 弧光 ——
    const t = { ...TIERS[this.tier], ...(m.skin.colors?.(this.tier) ?? {}) };
    for (const tr of [this.trail, this.trail2]) { tr.mat.uniforms.uC.value.copy(C.set(t.trail)); tr.mat.uniforms.uC2.value.copy(C.set(t.trail2)); tr.mat.uniforms.uTip.value = 1 - s.tipZone; tr.life = this.ultState ? 0.3 : 0.2; }
    if (trail) {
      this.addTrail(this.trail, t0, this.ang, 0, L);
      if (s.back > 0 && this.swing) this.addTrail(this.trail2, t0, this.ang, Math.PI, L * s.back);
    }
    this.trail.update(dt); this.trail2.update(dt);
  }

  addTrail(tr, a0, a1, off, L) {
    const h = this.G.hero, n = Math.max(1, Math.ceil(Math.abs(a1 - a0) / 0.075));
    const inner = Math.min(HAND + L * 0.18, L * 0.5), y = h.y + 0.95 * h.scale, sp = Math.sin(this.pitch);
    const lag = clamp(this.bend / Math.max(L, 1), -0.25, 0.25);
    for (let i = 1; i <= n; i++) {
      const a = a0 + (a1 - a0) * (i / n) + off, at = a + lag, r = HAND + L;
      tr.add(h.x + Math.sin(a) * inner, y - inner * sp, h.z + Math.cos(a) * inner, h.x + Math.sin(at) * r, y - r * sp, h.z + Math.cos(at) * r);
    }
  }

  /** 竖劈的弧光：俯仰从 p0 到 p1 */
  addFan(p0, p1, L) {
    const h = this.G.hero, y = h.y + 0.95 * h.scale, sa = Math.sin(this.ang), ca = Math.cos(this.ang), n = Math.max(1, Math.ceil(Math.abs(p1 - p0) / 0.075)), i0 = HAND + L * 0.18, r = HAND + L;
    for (let i = 1; i <= n; i++) { const p = p0 + (p1 - p0) * (i / n), c = Math.cos(p), s = -Math.sin(p); this.trail.add(h.x + sa * i0 * c, y + i0 * s, h.z + ca * i0 * c, h.x + sa * r * c, y + r * s, h.z + ca * r * c); }
  }

  sweep(a0, a1, hits, o) {
    this.G.combat.arc(this.G.hero.x, this.G.hero.z, a0, a1, o.outer ?? this.reach, hits, o);
  }

  addCombo(n = 1) {
    this.combo += n; this.comboT = 2.6 + this.G.stats.hold * 0.3;
    this.G.run.maxCombo = Math.max(this.G.run.maxCombo, this.combo);
    this.G.bus.emit('combo', this.combo);
  }
  /** 砍出来的剑意：越往后一刀砍得越多，按站数打折，万丈才主要靠合体攒 */
  feedUlt(v) { this.addUlt(v * (this.G.stage?.def.ultK ?? 1)); }
  addUlt(v) {
    const was = this.ult; this.ult = clamp(this.ult + v * this.G.stats.ultGain * (this.ultState ? 0.25 : 1), 0, 1); // 万丈期间命中只算四分之一，免得自己喂满自己
    if (was < 1 && this.ult >= 1) this.G.bus.emit('ultReady');
  }
}
