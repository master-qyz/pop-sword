// 终结斩：Boss 血量归零后的签名演出。
// 举剑 → 狂按攻击让剑疯长 → 一刀劈下，Boss 与天地同裂。剑长计入纪录。
import * as THREE from 'three';
import { clamp, damp, ease, rand } from '../core/util.js';

const EDGE = -Math.PI / 2; // 刃口朝下时剑身绕长轴的转角

export class Finisher {
  constructor(G) { this.G = G; this.on = false; }
  /** boss 需有 { x, z, group, size? }；关卡可用 def.finisher = { time, auto, tap, cap } 调整 */
  start(boss) {
    const G = this.G, def = G.stage?.def.finisher ?? {};
    Object.assign(this, { on: true, boss, t: 0, phase: 'gather', len: Math.max(G.sword.shown, 3), taps0: G.input.taps, cfg: { time: 3.4, auto: 0.45, tap: 0.075, cap: 9999, ...def }, tapsN: 0, hp: 0 });
    G.game.setState('finisher');
    G.sword.swing = G.sword.finale = null;
    G.hero.frozen = true; G.hero.dash = null; G.hero.vx = G.hero.vz = 0; G.hero.pose = 'finisher';
    G.time.slow(0.12, 0.45); G.view.shake(0.6);
    G.audio.play('finisherStart'); G.ui.cine(true);
    // 主角移到 Boss 南侧，镜头从背后拍，刀劈向远方
    const D = clamp((boss.size ?? 3) * 2.1 + 2.5, 7, 16);
    const p = { x: boss.x, z: boss.z + D }; G.world.clampIn(p, 2);
    this.from = { x: G.hero.x, z: G.hero.z }; this.to = p; this.D = D;
    this.bz = p.z - D; this.bfrom = { x: boss.x, z: boss.z };
    G.enemies.frozen = true;
    this.emit('start');
  }
  /** 总线事件 'finisher' + 关卡钩子 def.onFinisher(phase, finisher, G)。phase: start/mash/hold/slash/impact/end */
  emit(phase) { this.G.bus.emit('finisher', { phase, len: this.len, boss: this.boss }); this.G.stage?.def.onFinisher?.(phase, this, this.G); }

  update(dt, real) {
    if (!this.on) return;
    const G = this.G, h = G.hero, sw = G.sword, b = this.boss, L = this.len;
    this.t += real;
    if (this.phase === 'gather') {
      const p = clamp(this.t / 0.7, 0, 1), k = ease.inOutCubic(p);
      h.x = this.from.x + (this.to.x - this.from.x) * k; h.z = this.from.z + (this.to.z - this.from.z) * k; h.y = Math.sin(p * Math.PI) * 2.4;
      b.x = this.bfrom.x + (this.to.x - this.bfrom.x) * k; b.z = this.bfrom.z + (this.bz - this.bfrom.z) * k;
      h.face = h.aimAng = Math.PI;
      sw.forced = { ang: Math.PI, pitch: -1.42 * k, roll: 0 }; sw.overrideLen = L;
      this.lift(L, k); // 边举剑边退，别等剑举起来才追
      if (p >= 1) {
        this.phase = 'mash'; this.t = 0; this.taps0 = G.input.taps; G.ui.mash(true, L); this.emit('mash');
        // 举剑的气浪清开镜头与主角附近的遮挡
        this.clear((q) => Math.hypot(q.x - h.x, q.z - h.z) < 6 + q.r || Math.hypot(q.x - b.x, q.z - b.z) < 6 + q.r || (q.z > h.z && q.z < h.z + 26 && Math.abs(q.x - h.x - (q.z - h.z) * 0.42) < 8 + q.r));
        if (!this.camLock) this.clear((q) => { const dx = q.x - h.x, dz = q.z - h.z + this.D * 0.6, f = dx * 0.81 + dz * 0.58; return f > -4 && f < 26 && Math.abs(dx * 0.58 - dz * 0.81) < 9 + q.r; }); // 劈之前那个侧面近景的走廊也现在清：切断的大石头要落地才不挡镜头
        G.fx.ring(h.x, h.z, 12, { color: 0xffffff, life: 0.5 }); G.fx.dust(h.x, 0.2, h.z, 24, 4);
      }
    } else if (this.phase === 'mash') {
      const n = G.input.taps - this.taps0; this.taps0 = G.input.taps;
      const c = this.cfg;
      let g = c.auto * real; // 自动生长保底
      if (n > 0) {
        this.tapsN += n; g += n * c.tap;
        G.audio.play('mash', { n: this.tapsN }); G.view.shake(0.13); G.sword.pulse = 0; G.sword.flash = 0.6;
        G.fx.burst(h.x, 1.4, h.z, { n: 6, color: 0xffffff, speed: [3, 9], up: [6, 16], size: [0.15, 0.35], shape: 6, g: 0 });
        G.fx.ring(h.x, h.z, 3 + this.tapsN * 0.12, { color: 0xffffff, life: 0.3 });
      }
      this.len = Math.min(c.cap, L * Math.exp(g) + g * 6);
      sw.overrideLen = Math.min(this.len, 150);
      sw.forced.pitch = -1.42 + Math.sin(this.t * 40) * 0.006;
      this.lift(this.len, 1);
      G.ui.mash(true, this.len, clamp(this.t / c.time, 0, 1));
      if (Math.random() < real * 30) G.fx.burst(h.x + rand(-4, 4), 0.2, h.z + rand(-4, 4), { n: 1, color: 0xffffff, speed: [0, 0.5], up: [8, 18], size: [0.15, 0.3], shape: 6, g: -6, life: [0.3, 0.6] });
      if (this.t >= c.time) { this.phase = 'hold'; this.t = 0; G.ui.mash(false); G.audio.play('finisherHold'); this.emit('hold'); }
    } else if (this.phase === 'hold') {
      // 举定，手腕一翻：剑身从平面转成刃口朝前，劈下来就是剑刃朝下
      const q = clamp(this.t / 0.34, 0, 1), was = sw.forced.roll;
      sw.forced.pitch = -1.42 - 0.25 * ease.outCubic(clamp(this.t / 0.45, 0, 1)); sw.forced.roll = EDGE * ease.outBack(q);
      if (was > EDGE * 0.5 && sw.forced.roll <= EDGE * 0.5) { sw.flash = 1.2; sw.pulse = 0; G.view.shake(0.18); G.fx.ring(h.x, h.z, 7, { color: 0xffffff, life: 0.3 }); }
      this.near(); if (this.t > 0.6) { this.phase = 'slash'; this.t = 0; G.audio.play('finisherSlash'); this.emit('slash'); }
    } else if (this.phase === 'slash') {
      const p = clamp(this.t / 0.15, 0, 1);
      this.near(); sw.forced.roll = EDGE; sw.forced.fan = true; // 竖着的弧光
      sw.forced.pitch = -1.67 + (1.67 + 0.01) * ease.inCubic(p);
      if (p >= 1) this.impact();
    } else if (this.phase === 'after') {
      sw.forced.pitch = 0.012; sw.forced.roll = EDGE; sw.forced.fan = false; if (this.t > 0.14) sw.trail.clear(); // 弧光随闪白一起收掉，不留竖条
      sw.overrideLen = this.t > 1.5 ? damp(sw.overrideLen, sw.len, 5, real) : sw.overrideLen;
      this.cam(this.t > (this.cfg.after ?? 2.9) - 0.7 ? 0.8 : this.cfg.pitch ?? 0.4, 27 + this.t * 3, 0.55 - this.t * 0.06); // 侧一点看，竖着嵌进地里的剑身才露得出来
      if (this.t > (this.cfg.after ?? 2.9)) this.end();
    }
    if (!b.dead) b.update(dt);
  }
  clear(test) { const G = this.G; for (const p of G.world.props) if (p.alive && test(p)) G.world.cutProp(p, Math.atan2(p.x - G.hero.x, p.z - G.hero.z), { kind: 'sweep', quiet: true }); }
  /** 举剑到狂点的镜头：随剑长抬高后退，剑尖约 40 米才冲出画面，看得出在疯长。p 为 0..1 的过渡 */
  lift(len, p) { if (this.camLock) return; const m = Math.min(len, 45); this.G.view.override = { x: this.to.x, y: 2.2 + (0.4 + m * 0.33) * p, z: this.to.z - this.D * 0.62, dist: 24 + (6 + m * 1.75) * p, pitch: 0.5 - (0.14 + 0.2 * m / 45) * p, yaw: 0.42, k: 6 }; }
  near() { if (this.camLock) return; const p = this.G.view.camera.aspect < 1; this.G.view.override = { x: this.to.x, y: 5.2, z: this.to.z - this.D * 0.6, dist: p ? 48 : 34, pitch: 0.2, yaw: p ? 0.7 : 0.95, k: 9 }; }
  cam(pitch, dist, yaw) { if (this.camLock) return; this.G.view.override = { x: this.to.x, y: 2.2, z: this.to.z - this.D * 0.62, dist, pitch, yaw, k: yaw ? 4.5 : 9 }; }

  impact() {
    const G = this.G, h = G.hero, b = this.boss;
    this.phase = 'after'; this.t = 0;
    G.ui.flash('#fff', 0.22); G.view.shake(1); G.time.slow(0.25, 0.7);
    if (b.onFinish) b.onFinish(this); // 自定义切法
    else G.splits.cut(b.group, { x: b.x, y: 0, z: b.z }, { x: 1, y: rand(-0.12, 0.12), z: 0 }, { cut: b.o?.cut ?? b.o?.color, gap: 2.4, tilt: 0.5, life: 3 });
    b.dead = true; b.dispose();
    this.clear((q) => q.z < h.z && Math.abs(q.x - h.x) < 2.2 + q.r); // 直线上的一切同裂
    // 地裂与光带
    for (let i = 0; i < 26; i++) { const z = h.z - 1.5 - i * 2.2; if (G.world.outside(h.x, z)) break; G.fx.burst(h.x, 0.3, z, { n: 5, color: 0xffffff, speed: [2, 9], up: [4, 13], size: [0.2, 0.5], shape: 2, delay: i * 0.012 }); G.fx.dust(h.x, 0.2, z, 2, 0.8); }
    G.fx.ring(b.x, b.z, 16, { color: 0xffffff, life: 0.7 }); G.fx.burst(b.x, 2.5, b.z, { n: 40, color: b.o?.color ?? 0xffffff, speed: [4, 16], up: [4, 14], size: [0.2, 0.5] }); G.fx.stars(b.x, 3, b.z, 26);
    for (let i = 0; i < 26; i++) G.pickups.add('coin', b.x, b.z, (G.stage.def.coinMul ?? 1) * 1.6, { sp: rand(3, 13), wait: rand(1.2, 1.8) });
    G.run.finisher = this.len; this.keep();
    G.audio.play('finisherImpact'); this.emit('impact');
  }
  /** 点得越狠，真的多长一截（最多这一站该长的四分之一）：剑缩回来停在这个长度上，渡口就能多够着一座岛 */
  keep() { const G = this.G, [a, b] = G.stage.def.len; G.run.gain = (b - a) * 0.25 * clamp(this.tapsN * this.cfg.tap / 2.2, 0, 1); if (G.run.gain > 0) G.sword.give(G.run.gain); }
  end() {
    const G = this.G; this.on = false;
    G.sword.forced = null; G.sword.overrideLen = null; G.hero.frozen = false; G.hero.pose = null; G.hero.y = 0; G.enemies.frozen = false;
    G.view.override = null; G.ui.cine(false); G.pickups.vacuum();
    this.emit('end');
    G.game.onBossDown();
  }
  abort() { if (!this.on) return; this.on = false; this.boss?.dispose?.(); const G = this.G; G.sword.forced = null; G.sword.overrideLen = null; G.hero.frozen = false; G.hero.pose = null; G.hero.y = 0; G.enemies.frozen = false; G.view.override = null; G.ui.mash(false); G.ui.cine(false); }
}
export { THREE };
