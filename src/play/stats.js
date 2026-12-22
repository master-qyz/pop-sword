// 属性汇总：基础 + 锻造(永久) + 名剑特性 + 天赋(本局)。任何来源变化后调用 recompute。
import { FORGE } from '../content/forge.js';
import { PERKS } from '../content/perks.js';
import { SWORDS } from '../content/swords.js';

export const BASE = {
  maxHp: 5, speed: 6.6,
  dmg: 10,            // 基础伤害；最终 = dmg × 招式 × (1 + 剑长 × 0.05) × 甜区倍率
  growth: 1,          // 生长倍率
  hold: 2.6,          // 停手多久后开始缩短（秒）
  decay: 1,           // 缩短速度倍率
  keep: 0.5,          // 缩短下限占本局最长的比例
  baseLen: 2.6,       // 初始剑长
  swingSpd: 1, arc: 2.9, width: 1,
  tipZone: 0.22,      // 剑尖甜区占剑长比例
  tipMul: 1.7,        // 甜区伤害倍率
  tipGrow: 1.8,       // 甜区生长倍率
  thrustCd: 3.2, thrustLen: 2.1,
  dashCd: 1.15, dashN: 1,
  ultGain: 1, ultMul: 0,
  xpMul: 1, coinMul: 1, magnet: 1,
  chipFrac: 0.2,      // 被击中断掉的比例
  spin: 1,            // 第三式旋转圈数
  back: 0,            // 双刃：背剑长度比例
  // 下列为触发型天赋等级，由 play/powers.js 消费
  wave: 0, chain: 0, burn: 0, frost: 0, boom: 0, leech: 0, orbit: 0, shadow: 0, quake: 0, guard: 0, revive: 0, bread: 0,
};

export function computeStats(G) {
  const s = { ...BASE };
  const save = G.save.data;
  for (const f of FORGE) { const lv = save.forge[f.id] ?? 0; if (lv) f.apply(s, lv); }
  (SWORDS[save.sword] ?? SWORDS.iron).apply(s);
  for (const id in G.run?.perks ?? {}) PERKS[id]?.apply(s, G.run.perks[id]);
  s.maxHp += G.run?.gift ?? 0; // 连败送心
  G.stage?.def.mutate?.(s);
  return s;
}
