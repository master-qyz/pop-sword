// 剑的核心逻辑：长度（生长 / 缩短 / 剑阶）、挥砍、突刺、奥义，以及命中判定的发起。
import * as THREE from 'three';
import { SwordMesh } from './swordmesh.js';
import { ArcTrail } from '../render/fx.js';
import { TIERS, tierOf } from '../content/tiers.js';
import { SWORDS } from '../content/swords.js';
import { TAU, angDiff, clamp, damp, dampAng, ease, rand } from '../core/util.js';

export const HAND = 0.5;   // 剑身起点离主角中心的距离
const C = new THREE.Color();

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

  /**
   * 剑变长。amount 为基准米数，内部按当前长度递减。
   * 递减曲线 1/(1+(len/L0)^1.35)，L0 由关卡给出，后期关卡更容易长。
   * 连击越高长得越快（每 10 连 +4%，上限 +40%）。
   */
  grow(amount, x, z) {
    const s = this.G.stats, L0 = this.G.stage?.def.growL0 ?? 8;
    const g = amount * s.growth * this.comboK / (1 + (this.len / L0) ** 1.35) * (this.tierBest === 0 ? 1.3 : 1); // 第一次升阶前长得快些
    this.len += g;
    this.vel += Math.min(amount * 40, 1.6) * (1 + this.len * 0.06); // 每次命中都"窜"一下，肉眼可见
    this.hold = s.hold;
    this.pulse = 0; this.flash = Math.max(this.flash, 0.35);
    this.record();
    this.checkTier();
    return g;
  }

  record() { if (this.len > this.best) this.best = this.len; if (this.len > this.peak) this.peak = this.len; }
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
  get busy() { return !!(this.swing || this.thrust || this.ultState || this.forced); }

  tryAttack() {
    if (this.busy) { this.queue = 0.18; return; }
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

  /** 突刺：剑瞬间伸长贯穿一条直线 */
  tryThrust() {
    if (this.thrustCd > 0 || this.thrust || this.ultState) return false;
    const s = this.G.stats, h = this.G.hero;
    this.swing = null;
    this.thrustCd = s.thrustCd;
    this.thrust = { t: 0, dur: 0.42, ang: h.aimAng, hits: new Set(), ext: 1, mul: s.thrustLen, kills: 0 };
    this.ang = h.aimAng;
    h.lunge(h.aimAng, 9);
    this.G.audio.play('thrust', { len: this.shown });
    this.G.view.push(h.aimAng, 1.2);
    this.G.bus.emit('thrust', this.thrust);
    return true;
  }

  /** 奥义「万丈」：剑暴涨并横扫数周 */
  tryUlt() {
    if (this.ult < 1 || this.ultState) return false;
    const G = this.G;
    this.ult = 0; this.swing = null; this.thrust = null;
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
    this.cool -= dt; this.thrustCd = Math.max(0, this.thrustCd - dt); this.queue -= dt;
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
      T.ext = p < 0.3 ? 1 + (T.mul - 1) * ease.outExpo(p / 0.3) : p < 0.5 ? T.mul : 1 + (T.mul - 1) * (1 - ease.inOutCubic((p - 0.5) / 0.5));
      extK = T.ext;
      this.ang = T.ang; pitch = 0.0;
      if (p < 0.5) G.combat.line(h.x, h.z, T.ang, HAND + this.shown * T.ext, width, T.hits, { kind: 'thrust', dmg: 1.6 });
      if (p >= 1) { this.thrust = null; this.cool = 0.02; }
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
    g.rotation.set(this.pitch, this.ang, this.forced?.roll ?? 0); // roll 绕剑身长轴翻转：0 平放，π/2 刃口朝下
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
  addUlt(v) {
    const was = this.ult; this.ult = clamp(this.ult + v * this.G.stats.ultGain * (this.G.stage?.def.ultK ?? 1) * (this.ultState ? 0.25 : 1), 0, 1); // 万丈期间命中只算四分之一，免得自己喂满自己
    if (was < 1 && this.ult >= 1) this.G.bus.emit('ultReady');
  }
}
