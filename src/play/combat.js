// 命中判定与结算：剑扫过的扇形，对敌人、老大、可破坏物、弹丸、草地统一处理。
import { TAU, wrapAng, angOf, rand } from '../core/util.js';
import { TIERS } from '../content/tiers.js';

export class Combat {
  constructor(G) { this.G = G; this.clangT = 0; }
  /** 扇形扫掠：剑从 a0 转到 a1。hits 记录本次挥砍已命中的对象 */
  arc(x, z, a0, a1, outer, hits, o) {
    const G = this.G, lo = Math.min(a0, a1), span = Math.abs(a1 - a0), sign = a1 >= a0 ? 1 : -1, hw = G.sword.mesh.halfWidth(outer, o.width);
    const inArc = (t, r) => { const dx = t.x - x, dz = t.z - z, d = Math.hypot(dx, dz); if (d - r > outer) return -1; if (d < r + 0.45) return d; const tol = Math.asin(Math.min(1, (r + hw) / d)); let rel = wrapAng(angOf(dx, dz) - lo); if (rel < -tol) rel += TAU; return rel <= span + tol ? d : -1; };
    const T = G.enemies.targets; for (let i = T.length - 1; i >= 0; i--) { const t = T[i]; if (!t?.alive || hits.has(t) || inArc(t, t.r) < 0) continue; hits.add(t); const ang = angOf(t.x - x, t.z - z); this.strike(t, { ...o, ang, dir: ang + sign * Math.PI / 2, sign }); }
    G.world.arc(x, z, outer, inArc, hits, { ...o, sign }); G.shots.cut(inArc);
  }
  /** 圆形范围伤害（怪自己的爆炸、坠落物） */
  blast(x, z, r, dmg, o = {}) { const T = this.G.enemies.targets; for (let i = T.length - 1; i >= 0; i--) { const t = T[i]; if (!t?.alive || o.skip === t) continue; const dx = t.x - x, dz = t.z - z; if (Math.hypot(dx, dz) > r + t.r) continue; const ang = angOf(dx, dz); this.strike(t, { kind: 'blast', raw: dmg, ang, dir: ang, sign: 1, knock: o.knock ?? 1, ...o }); } }

  /** 单体结算。hit: { kind, dmg(倍率) | raw(固定), ang, dir, sign, swing, knock }。raw 的都是招式打出来的，不算"刀" */
  strike(t, hit) {
    const G = this.G; hit.amount = (hit.raw ?? G.stats.dmg * (hit.dmg ?? 1) * (1 + G.sword.len * 0.05)) * rand(0.92, 1.08); const res = t.takeHit(hit) ?? {}, melee = !hit.raw;
    if (res.blocked) { if (melee) { G.fx.spark(t.x, 1, t.z, hit.ang + Math.PI, 0xffffff, 7); G.audio.play('clang', { x: t.x }); G.view.shake(0.08); } return res; }
    if (melee) {
      const w = hit.swing, n = w ? w.n++ : 0; G.audio.play(res.killed ? 'slice' : 'hit', { n, x: t.x });
      // 顿帧：每次挥砍总预算有限，防止割草时变成慢动作
      const cost = res.killed ? 0.032 : 0.02; if (w && (w.stop ?? 0) < 0.085) { w.stop = (w.stop ?? 0) + cost; G.time.hitstop(cost); } G.view.shake(res.killed ? 0.08 : 0.04); if (res.killed && w) w.kills++;
    }
    G.bus.emit('hit', { t, hit, res }); return res;
  }
  /** 剑阶不足时的弹刀反馈 */
  clang(p, need, ang) {
    const G = this.G, now = G.time.now; G.fx.spark(p.x - Math.sin(ang) * p.r, 1.1, p.z - Math.cos(ang) * p.r, ang + Math.PI, 0xffe27a, 8); G.view.shake(0.12);
    if (now - this.clangT > 0.25 || now < this.clangT) { this.clangT = now; G.audio.play('clang', { x: p.x }); if (p.def.landmark) G.fx.text(p.x, Math.min(p.h, 4) + 0.6, p.z, `需要 ${TIERS[need].min} 米`, { size: 20, color: '#ffd1d9', life: 0.9 }); }
  }
}
