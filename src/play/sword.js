// 剑：长度（只因砍怪变长、挨打变短）、三连挥、收尾横扫、演出姿态，以及命中判定的发起。
// 三连挥的第 i 刀归剑上第 i 个座位：那一刀整道剑弧是那种怪的颜色，招式由 play/moves.js 打出去。
import * as THREE from 'three';
import { SwordMesh } from './swordmesh.js';
import { ArcTrail } from '../render/fx.js';
import { TIERS, tierOf } from '../content/tiers.js';
import { KINDS } from '../content/kinds.js';
import { SWORDS } from '../content/swords.js';
import { TAU, angDiff, clamp, damp, dampAng, ease, rand } from '../core/util.js';

export const HAND = 0.5;   // 剑身起点离主角中心的距离（乘主角个头）
const C = new THREE.Color(), PALE = 0xdfe9ff;
/** 三刀各占多久：[前摇, 挥, 收] */
const BEAT = [[0.05, 0.27, 0.13], [0.05, 0.27, 0.13], [0.07, 0.44, 0.19]];

export class Sword {
  constructor(G) {
    this.G = G;
    this.mesh = new SwordMesh(G.view.scene, SWORDS[G.save.data.sword] ?? SWORDS.iron);
    this.mesh.group.traverse((o) => o.layers.enable(1));
    this.trail = new ArcTrail(G.view.scene, { life: 0.22, max: 110 });
    this.trail2 = new ArcTrail(G.view.scene, { life: 0.22, max: 110 }); // 背后那截剑
    this.reset();
  }

  reset() {
    const s = this.G.stats;
    this.len = this.shown = s?.baseLen ?? 3.2;
    this.vel = 0; this.peak = this.len;
    this.tier = tierOf(this.len); this.tierBest = this.tier;
    this.ang = 0; this.pitch = 0.2; this.angVel = 0;
    this.bend = 0; this.flash = 0; this.pulse = 9; this.heat = 0;
    this.swing = null; this.seq = 0; this.cool = 0; this.queue = 0;
    this.finale = null;                   // 收尾横扫 { t, dur, mul, ... }
    this.overrideLen = null;              // 演出时强制长度
    this.forced = null;                   // 演出时强制姿态 { ang, pitch, roll, fan }
    this.mesh.setTier(this.tier);
    this.trail.clear(); this.trail2.clear();
    this.visible(true);
  }
  visible(v) { this.mesh.group.visible = v; }
  setSkin(id) { this.mesh.setSkin(SWORDS[id] ?? SWORDS.iron); this.mesh.group.traverse((o) => o.layers.enable(1)); }

  get base() { return this.G.stats.baseLen; }
  /** 剑身起点、剑尖离主角中心多远 */
  get hand() { return HAND * this.G.hero.scale; }
  get reach() { return this.hand + this.shown; }
  get best() { return this.peak; }

  // ———————————— 长短 ————————————
  /** 按米数加长：礼物、吸血、化成剑长的怪 */
  give(v) { this.len += v; this.record(); this.pulse = 0; this.vel += Math.min(v, 3) * 8; this.flash = Math.max(this.flash, 0.6); this.checkTier(); return v; }
  gain(m) { return this.give(m * 0.5); }
  record() { if (this.len > this.peak) this.peak = this.len; }
  /** 挨打：断掉一截。返回少了几米 */
  chip(frac) { const lost = Math.min(Math.max(0, this.len - this.base), this.len * frac); this.len -= lost; this.heat = 1; this.vel -= lost * 4; this.checkTier(); return lost; }
  checkTier() {
    const up = tierOf(this.len), t = tierOf(this.len + (this.tier > 0 ? 0.35 : 0)); // 掉阶有 0.35 米缓冲
    if (up > this.tier) { this.tier = up; this.mesh.setTier(up); const first = up > this.tierBest; if (first) this.tierBest = up; this.G.bus.emit('tier', { tier: up, first }); }
    else if (t < this.tier) { this.tier = t; this.mesh.setTier(t); this.G.bus.emit('tier', { tier: t, down: true }); }
  }

  // ———————————— 挥 ————————————
  get busy() { return !!(this.swing || this.finale || this.forced); }
  /** 下一刀归哪个座位 */
  get turn() { return this.swing ? this.swing.i : this.seq; }

  /** round：不管轮到哪一刀，都抡满一圈（停完那一下） */
  tryAttack(round = false) {
    if (this.busy) { this.queue = 0.18; return; }
    if (this.cool > 0) return;
    const G = this.G, s = G.stats, h = G.hero, i = this.seq, aim = h.aimAng, spin = i === 2 || round, side = i === 1 ? -1 : 1, arc = spin ? TAU : s.arc, first = aim + side * s.arc / 2, [wind, dur, cool] = BEAT[spin ? 2 : i].map((v) => v / s.swingSpd);
    const seat = G.crew.seats[i];
    this.swing = {
      i, k: seat?.k ?? null, seat, kind: spin ? 'spin' : 'sweep', t: 0, wind, dur, cool, from: first, to: first - side * arc, a0: this.ang, last: first,
      sign: -side, tilt: (0.42 / (1 + this.shown * 0.16)) * (Math.random() < 0.5 ? 1 : 0.6) * side, hits: new Set(), kills: 0, n: 0, dmg: spin ? 1.3 : 1, aim,
    };
    this.seq = (i + 1) % 3; this.paint(this.swing.k);
    h.lunge(aim, (spin ? 4 : 3) * h.scale);
    G.audio.play('swing', { len: this.shown, pitch: rand(0.94, 1.06) * (spin ? 0.85 : 1) });
    G.bus.emit('swing', this.swing);
  }
  /** 剑弧的颜色：住着谁就是谁的颜色，没住人是白光 */
  paint(k) { const K = KINDS[k]; for (const tr of [this.trail, this.trail2]) { tr.mat.uniforms.uC.value.copy(C.set(K ? K.light : 0xffffff)); tr.mat.uniforms.uC2.value.copy(C.set(K ? K.color : PALE)); } }

  /** 收尾：剑暴涨横扫两圈多，把场子清空 */
  startFinale(need) {
    const G = this.G; this.swing = null; this.queue = 0; this.paint(null);
    this.finale = { t: 0, dur: 1.05, mul: Math.max(2, need / this.shown), k: 1, hits: new Set(), a0: this.ang, turn: 0 };
    G.hero.iframe = Math.max(G.hero.iframe, 2.2); G.time.slow(0.3, 0.22); G.view.shake(0.35); G.audio.play('ult'); G.bus.emit('finale', this.finale);
  }

  // ———————————— 每帧 ————————————
  update(dt) {
    const G = this.G, h = G.hero, s = G.stats, F = this.finale, H = this.hand;
    this.cool -= dt; this.queue -= dt;
    // 弹性生长
    const target = this.overrideLen ?? this.len * (F ? F.k * F.mul + (1 - F.k) : 1), stiff = F ? 260 : 170, sub = Math.min(dt, 0.033);
    this.vel += ((target - this.shown) * stiff - this.vel * (F ? 24 : 15)) * sub;
    this.shown = Math.max(0.6, this.shown + this.vel * sub);

    const prevAng = this.ang, width = s.width * (F ? 1.4 : 1); let pitch = this.pitch, trail = false, t0 = prevAng;
    if (this.forced) {
      this.ang = this.forced.ang; pitch = this.forced.pitch;
      if (this.forced.fan) this.addFan(this.pitch, pitch, this.shown);
    } else if (F) {
      F.t += dt; const p = clamp(F.t / F.dur, 0, 1);
      F.k = p < 0.16 ? ease.outBack(p / 0.16) : p > 0.84 ? 1 - (p - 0.84) / 0.16 : 1;
      const a = F.a0 - 2.25 * TAU * (p < 0.14 ? 0 : ease.inOutCubic((p - 0.14) / 0.86) * 0.4 + (p - 0.14) / 0.86 * 0.6), rev = Math.floor((F.a0 - a) / TAU);
      if (rev !== F.turn) { F.turn = rev; F.hits.clear(); G.audio.play('swing', { len: this.shown, pitch: 0.8 }); }
      this.ang = a; pitch = -0.02; trail = p > 0.1;
      if (trail) this.sweep(prevAng, a, F.hits, { kind: 'finale', dmg: 99, width });
      if (p >= 1) { this.finale = null; this.vel = 0; this.cool = 0.05; G.bus.emit('finaleEnd'); }
    } else if (this.swing) {
      const w = this.swing; w.t += dt;
      if (w.t < w.wind) { this.ang = w.a0 + angDiff(w.a0, w.from) * ease.outQuad(w.t / w.wind); w.last = w.from; }
      else {
        const p = clamp((w.t - w.wind) / w.dur, 0, 1), e = 1 - (1 - p) ** (w.kind === 'spin' ? 1.8 : 2.4), a = w.from + (w.to - w.from) * e;
        pitch = w.tilt * Math.cos(e * Math.PI); t0 = w.last;
        this.sweep(w.last, a, w.hits, { kind: w.kind, dmg: w.dmg, width, swing: w });
        if (s.back > 0) this.sweep(w.last + Math.PI, a + Math.PI, (w.hits2 ??= new Set()), { kind: 'back', dmg: w.dmg * 0.7, width, swing: w, outer: H + this.shown * s.back });
        this.ang = a; w.last = a; trail = true;
        if (p >= 1) { this.swing = null; this.cool = w.cool; G.bus.emit('swingEnd', w); }
      }
    } else {
      // 收势：长剑拖在身后，剑尖蹭地
      this.ang = dampAng(this.ang, h.face + 2.55, 7, dt); pitch = Math.asin(clamp(0.78 * h.scale / this.shown, 0, 0.5));
    }
    this.pitch = this.busy ? pitch : damp(this.pitch, pitch, 10, dt);
    if (this.queue > 0 && !this.busy && this.cool <= 0) { this.queue = 0; this.tryAttack(); }

    // —— 姿态与外形 ——
    const av = dt > 0 ? angDiff(prevAng, this.ang) / Math.max(dt, 0.004) : 0;
    this.angVel = damp(this.angVel, this.forced ? 0 : clamp(av, -30, 30), 22, dt);
    const L = this.shown; this.bend = damp(this.bend, clamp(-this.angVel * 0.011, -0.22, 0.22) * L, 20, dt);
    const m = this.mesh, g = m.group, y = this.forced?.y ?? 0.95 * h.scale;
    const at = this.forced?.face ?? this.ang; g.position.set(h.x + Math.sin(at) * H, h.y + y, h.z + Math.cos(at) * H);
    g.rotation.set(this.pitch, this.ang, this.forced?.roll ?? 0); // roll 绕剑身长轴翻转：0 平放，π/2 刃口朝下
    m.shape(L, width, this.bend); this.fork(this.forced?.twin ?? null);
    this.pulse += dt * 3.2; this.flash = Math.max(0, this.flash - dt * 4); this.heat = Math.max(0, this.heat - dt * 2.2);
    const u = m.mat.uniforms; u.uPulse.value = this.pulse; u.uFlash.value = this.flash * 0.6; u.uHeat.value = this.heat; u.uTime.value = G.time.now; u.uTip.value = 1 - s.tipZone;

    // —— 弧光 ——
    this.trail.life = F ? 0.28 : 0.22;
    if (trail) { this.addTrail(this.trail, t0, this.ang, 0, L); if (s.back > 0 && this.swing) this.addTrail(this.trail2, t0, this.ang, Math.PI, L * s.back); }
    this.trail.update(dt); this.trail2.update(dt);
  }

  /** 光剑停住时分成两道光，各压着一条判定线：照着剑身再画一份，几何和材质都借它的 */
  fork(ang) {
    let t = this.twin; const m = this.mesh, g = m.group; if (ang === null) { if (t) t.visible = false; return; }
    if (t?.userData.of !== m.blade) { if (t) this.G.view.scene.remove(t); t = this.twin = new THREE.Group(); t.rotation.order = 'YXZ'; t.userData.of = m.blade; for (const c of g.children) if (c !== m.hilt) c.traverse((o) => { if (!o.isMesh || !c.visible) return; const q = new THREE.Mesh(o.geometry, o.material); q.frustumCulled = false; q.renderOrder = o.renderOrder; q.castShadow = o.castShadow; q.layers.enable(1); t.add(q); }); this.G.view.scene.add(t); }
    t.visible = g.visible; t.position.copy(g.position); t.rotation.set(this.pitch, ang, 0);
  }

  addTrail(tr, a0, a1, off, L) {
    const h = this.G.hero, n = Math.max(1, Math.ceil(Math.abs(a1 - a0) / 0.075)), H = this.hand, inner = Math.min(H + L * 0.12, L * 0.5), y = h.y + 0.95 * h.scale, sp = Math.sin(this.pitch), lag = clamp(this.bend / Math.max(L, 1), -0.25, 0.25);
    for (let i = 1; i <= n; i++) {
      const a = a0 + (a1 - a0) * (i / n) + off, at = a + lag, r = H + L;
      tr.add(h.x + Math.sin(a) * inner, y - inner * sp, h.z + Math.cos(a) * inner, h.x + Math.sin(at) * r, y - r * sp, h.z + Math.cos(at) * r);
    }
  }
  /** 竖劈的弧光：俯仰从 p0 到 p1 */
  addFan(p0, p1, L) {
    const h = this.G.hero, y = h.y + 0.95 * h.scale, sa = Math.sin(this.ang), ca = Math.cos(this.ang), n = Math.max(1, Math.ceil(Math.abs(p1 - p0) / 0.075)), i0 = this.hand + L * 0.18, r = this.hand + L;
    for (let i = 1; i <= n; i++) { const p = p0 + (p1 - p0) * (i / n), c = Math.cos(p), s = -Math.sin(p); this.trail.add(h.x + sa * i0 * c, y + i0 * s, h.z + ca * i0 * c, h.x + sa * r * c, y + r * s, h.z + ca * r * c); }
  }
  sweep(a0, a1, hits, o) { this.G.combat.arc(this.G.hero.x, this.G.hero.z, a0, a1, o.outer ?? this.reach, hits, o); }
}
