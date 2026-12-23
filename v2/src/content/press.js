// 剑压：通关一次开一层，每层加一条硬规则（累加）。数值在这里，生效处读 G.run.press。
export const PRESS = [
  { name: '皮糙肉厚', desc: '怪的血多两成' },
  { name: '人多势众', desc: '刷怪快三成，每回飞扑多来一只' },
  { name: '手比你快', desc: '怪出手再快两成' },
  { name: '胃口变大', desc: '每座岛要多攒三分之一的分' },
  { name: '断得更狠', desc: '挨一下掉两颗怪' },
  { name: '心少一颗', desc: '开局少一颗心' },
  { name: '老大发福', desc: '老大的血多三成五' },
  { name: '手快有手慢无', desc: '断剑落地一秒就有怪来抢' },
  { name: '不耐烦', desc: '怪变凶的速度翻倍' },
  { name: '一碰就碎', desc: '老大战里，挨一下掉两颗心' },
];
export const MAX_PRESS = PRESS.length;
/** 把剑压算进关卡定义 */
export function pressIsland(def, p) {
  if (p >= 1) def.hpMul *= 1.2;
  if (p >= 2) { def.rate = def.rate.map((v) => v * 1.3); def.raidN = 1; }
  if (p >= 3) def.wind = Math.max(0.5, def.wind * 0.8); // 再快也得看得清：最后一站已经贴着底了
  if (p >= 4) def.goal = Math.round(def.goal * 4 / 3);
  if (p >= 5) def.loseN = 2;
  if (p >= 7) def.bossHpMul *= 1.35;
  if (p >= 8) def.stealT = 1;
  if (p >= 9) def.heat *= 0.5;
  if (p >= 10) def.extraHurt = 1;
  return def;
}
