// 属性汇总：基础 + 名剑特性。剑上的怪不改属性，只改每一刀打出去的东西（play/moves.js）；大家伙的本事由 play/charms.js 照着这里的开关干活。
import { SWORDS } from '../content/swords.js';
import { RULE } from './stack.js';

const BASE = {
  maxHp: 4, speed: 6.6,
  dmg: 10,            // 基础伤害；最终 = dmg × 这一刀的倍率 × (1 + 剑长 × 0.05)
  baseLen: 3.2,       // 开局剑长，也是断到最短的长度
  swingSpd: 1, arc: 2.9, width: 1,
  chipFrac: 0.12,     // 挨一下断掉几成
  dashCd: 1.1, dashN: 1,
  tipZone: 0.18, knock: 1, magnet: 1, coinMul: 1,
  // 名剑改的划线规矩，由 play/pick.js 和 play/stack.js 用
  rule: RULE,
  lineLen: 1,         // 停住时线是剑的几倍长
  lineWide: 0,        // 线粗多少（圆盘半径的几成）
  fork: 0,            // 线分两叉，夹角多少弧度（0 不分）
  perPick: 0,         // 每停一次白长多少（这一站三分之一该长的米数的几成）
  bigK: 1,            // 拔大家伙要的剑长打几折
  // 大家伙给的本事，由 play/charms.js 用（back 归 play/sword.js，stabK 归 play/pick.js）
  orbit: 0, gild: 0, elf: 0, back: 0, revive: 0, shadow: 0, guard: 0, twice: 0,
  stabK: 1,           // 停住时捅老大掉几倍的血
};

export function computeStats(G) {
  const s = { ...BASE, rule: { ...RULE } };
  (SWORDS[G.save.data.sword] ?? SWORDS.iron).apply(s);
  for (const id of G.run?.bigs ?? []) G.crew?.bigDef(id)?.apply(s);
  G.stage?.def.mutate?.(s);
  return s;
}
