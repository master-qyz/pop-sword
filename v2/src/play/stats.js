// 属性汇总：基础 + 名剑特性 + 剑上串着的怪。剑上一有变化就重算。
import { SWORDS } from '../content/swords.js';

const BASE = {
  maxHp: 4, speed: 6.6,
  dmg: 10,            // 基础伤害；最终 = dmg × 招式 × (1 + 剑长 × 0.05) × 甜区倍率
  growth: 1,          // 生长倍率
  hold: 4,            // 停手多久后开始缩短（秒）
  decay: 0.6,         // 缩短速度倍率
  keep: 0.85,         // 缩短下限占本局最长的比例
  baseLen: 2.6,       // 初始剑长
  swingSpd: 1, arc: 2.9, width: 1,
  tipZone: 0.22,      // 剑尖甜区占剑长比例
  tipMul: 1.7,        // 甜区伤害倍率
  tipGrow: 1.8,       // 甜区生长倍率
  thrustCd: 0.46, thrustLen: 1, grab: 0, // 串：冷却、够得多远、一次多串几只
  dashCd: 1.15, dashN: 1,
  ultGain: 1, ultMul: 0,
  coinMul: 1, magnet: 1, knock: 1,
  chipFrac: 0.08,     // 被击中断掉的比例
  spin: 1,            // 第三式旋转圈数
  back: 0,            // 双刃：背剑长度比例
  // 名剑改的串合规则，由 play/beads.js 消费
  fuse: 3, topLv: 4,  // 几只同种同级合一颗、最高合到几级
  slot: 0, perSlot: 0, // 多（少）几个孔；perSlot > 0 时孔数改看剑长：每这么多米一个
  linkLv: 2, linkDmg: 0, // 奇招从几级的怪算起；每个生效的奇招再加多少伤害
  bite: 0,            // 剑尖砍死的自己挂上剑，每几秒一只（0 为不会）
  volley: 0, eat: 0,  // > 0 时甩就甩一整串，砸不碎但要自己捡，伤害乘它；甩改成吃
  hungry: 0,          // > 0 时怪不加伤害，改成每空一个孔加这么多
  crawl: 0,           // 断尖自己往回爬的速度
  // 下列为剑上的怪带来的等级，由 play/powers.js 消费
  bowl: 0, edge: 0, wave: 0, chain: 0, burn: 0, frost: 0, boom: 0, leech: 0, orbit: 0, shadow: 0, quake: 0, guard: 0, revive: 0,
  storm: 0, blaze: 0, chillwave: 0, heaven: 0, curl: 0, hop: 0, gun: 0, pole: 0, forge: 0, recall: 0, magnetic: 0, lava: 0,
};

export function computeStats(G) {
  const s = { ...BASE };
  (SWORDS[G.save.data.sword] ?? SWORDS.iron).apply(s);
  G.beads?.apply(s);
  G.stage?.def.mutate?.(s);
  return s;
}
