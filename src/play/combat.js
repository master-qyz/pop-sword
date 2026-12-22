// 命中判定与结算：扇形 / 直线 / 圆形，对敌人、Boss 部件、可破坏物、弹丸、草地统一处理。
import { TAU, wrapAng, angOf, rand, clamp } from '../core/util.js';
import { TIERS } from '../content/tiers.js';
import { BAL } from '../content/balance.js';

export class Combat {
  constructor(G) { this.G = G; this.clangT = 0; }

  /** 扇形扫掠：剑从 a0 转到 a1。hits 记录本次挥砍已命中的对象 */
  arc(x, z, a0, a1, outer, hits, o) {
    const G = this.G, lo = Math.min(a0, a1), span = Math.abs(a1 - a0), sign = a1 >= a0 ? 1 : -1;
    const hw = G.sword.mesh.halfWidth(outer, o.width);
    const inArc = (t, r) => {
      const dx = t.x - x, dz = t.z - z, d = Math.hypot(dx, dz);
      if (d - r > outer) return -1;
      if (d < r + 0.45) return d;
      const tol = Math.asin(Math.min(1, (r + hw) / d));
      let rel = wrapAng(angOf(dx, dz) - lo);
      if (rel < -tol) rel += TAU;
      return rel <= span + tol ? d : -1;
    };
    const tipR = outer * (1 - G.stats.tipZone);
    const T = G.enemies.targets;
    for (let i = T.length - 1; i >= 0; i--) {
      const t = T[i];
      if (!t?.alive || hits.has(t)) continue; // 连锁爆炸可能在遍历中移除目标
      const d = inArc(t, t.r);
      if (d < 0) continue;
      hits.add(t);
      const ang = angOf(t.x - x, t.z - z);
      this.strike(t, { ...o, ang, dir: ang + sign * Math.PI / 2, sign, tip: d + t.r * 0.4 >= tipR });
    }
    G.world.arc(x, z, outer, inArc, hits, { ...o, sign });
    G.shots.cut(inArc);
  }

  /** 直线突刺 */
  line(x, z, ang, len, width, hits, o) {
    const G = this.G, s = Math.sin(ang), c = Math.cos(ang), hw = G.sword.mesh.halfWidth(len, width) + 0.45;
    const inLine = (t, r) => {
      const dx = t.x - x, dz = t.z - z, f = dx * s + dz * c, side = Math.abs(dx * c - dz * s);
      return f > -r && f < len + r && side < hw + r ? Math.max(0, f) : -1;
    };
    const tipR = len * (1 - G.stats.tipZone);
    const T = G.enemies.targets;
    for (let i = T.length - 1; i >= 0; i--) {
      const t = T[i];
      if (!t?.alive || hits.has(t)) continue; // 连锁爆炸可能在遍历中移除目标
      const f = inLine(t, t.r);
      if (f < 0) continue;
      hits.add(t);
      this.strike(t, { ...o, ang, dir: ang, sign: 1, tip: f + t.r * 0.4 >= tipR });
    }
    G.world.arc(x, z, len, inLine, hits, { ...o, sign: 1, ang });
    G.shots.cut(inLine);
  }

  /** 圆形范围伤害（爆炸、冲击波、坠落物）。不触发生长，除非 o.grow */
  blast(x, z, r, dmg, o = {}) {
    const T = this.G.enemies.targets;
    for (let i = T.length - 1; i >= 0; i--) {
      const t = T[i];
      if (!t?.alive || o.skip === t) continue;
      const dx = t.x - x, dz = t.z - z;
      if (Math.hypot(dx, dz) > r + t.r) continue;
      const ang = angOf(dx, dz);
      this.strike(t, { kind: 'blast', raw: dmg, ang, dir: ang, sign: 1, knock: o.knock ?? 1, noGrow: !o.grow, ...o });
    }
  }

  /** 单体结算。hit: { kind, dmg(倍率) | raw(固定), ang, dir, sign, tip, swing, knock, noGrow } */
  strike(t, hit) {
    const G = this.G, s = G.stats, sw = G.sword;
    const base = hit.raw ?? s.dmg * (hit.dmg ?? 1) * (1 + sw.shown * 0.05) * (hit.tip ? s.tipMul : 1);
    hit.amount = base * rand(0.92, 1.08);
    const res = t.takeHit(hit) ?? {};
    const melee = !hit.raw;
    if (res.blocked) {
      if (melee) { G.fx.spark(t.x, 1, t.z, hit.ang + Math.PI, 0xffffff, 7); G.audio.play('clang', { x: t.x }); G.view.shake(0.08); }
      return res;
    }
    // 衍生伤害（连锁、灼烧等）只显示三分之一的数字，避免糊屏
    if (G.save.data.settings.numbers && hit.amount >= 1 && (melee || (this._num = (this._num ?? 0) + 1) % 3 === 0)) {
      G.fx.text(t.x, (t.h ?? 1) + (t.yOff ?? 0) + 0.3, t.z, String(Math.round(hit.amount)), hit.tip ? { size: 27, color: '#ffe14a', pop: 1.9 } : { size: 18, color: res.killed ? '#fff' : '#e6ecff', life: 0.5 });
    }
    if (melee) {
      const swing = hit.swing;
      const n = swing ? swing.n++ : 0;
      G.audio.play(res.killed ? 'slice' : 'hit', { n, tip: hit.tip, x: t.x });
      if (!hit.noGrow) sw.grow((res.killed ? BAL.killGrow * (this.G.stage?.def.killK ?? 1) : BAL.hitGrow) * (hit.tip ? s.tipGrow : 1) * (t.growMul ?? 1), t.x, t.z);
      sw.addCombo();
      sw.addUlt(res.killed ? 0.012 * (t.ultMul ?? 1) : 0.005);
      if (hit.tip) { G.run.tips++; G.fx.burst(t.x, 1, t.z, { n: 1, shape: 1, color: 0xffffff, speed: [0, 0], up: [0, 0], g: 0, size: [0.9, 1.2], life: [0.14, 0.2] }); }
      // 顿帧：每次挥砍总预算有限，防止割草时变成慢动作
      const cost = res.killed ? 0.028 : 0.02, bud = swing ?? (this._b ??= {});
      if (hit.kind !== 'ult' && (bud.stop ?? 0) < 0.085) { bud.stop = (bud.stop ?? 0) + cost; G.time.hitstop(cost * (hit.tip ? 1.5 : 1)); }
      if (hit.kind === 'thrust') this._b = null;
      G.view.shake(res.killed ? 0.07 : 0.04);
      if (res.killed && swing) {
        swing.kills++;
        if (swing.kills === 5 || swing.kills === 10 || swing.kills === 20) G.bus.emit('multikill', swing.kills);
      }
    }
    G.bus.emit('hit', { t, hit, res });
    return res;
  }

  /** 剑阶不足时的弹刀反馈 */
  clang(p, need, ang) {
    const G = this.G, now = G.time.now;
    G.fx.spark(p.x - Math.sin(ang) * p.r, 1.1, p.z - Math.cos(ang) * p.r, ang + Math.PI, 0xffe27a, 8);
    G.view.shake(0.12);
    if (now - this.clangT > 0.25 || now < this.clangT) {
      this.clangT = now;
      G.audio.play('clang', { x: p.x });
      G.fx.text(p.x, Math.min(p.h, 4) + 0.6, p.z, `需要 ${TIERS[need].min} 米`, { size: 20, color: '#ffd1d9', life: 0.9 });
    }
  }
}
export { clamp };
