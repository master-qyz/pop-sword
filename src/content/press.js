// 剑压：通关一次开一层，每层加一条硬规则（累加）。数值在这里，生效处读 G.run.press。
export const PRESS = [
  { name: '皮糙肉厚', desc: '怪的血多两成' },
  { name: '人多势众', desc: '刷怪快两成' },
  { name: '手比你快', desc: '怪出手再快 15%' },
  { name: '胃口变大', desc: '每座岛多攒四分之一的合体分' },
  { name: '断得更狠', desc: '挨一下掉两颗怪' },
  { name: '心少一颗', desc: '开局少一颗心' },
  { name: '老大发福', desc: 'Boss 的血多三成五' },
  { name: '手快有手慢无', desc: '断剑落地一秒就有怪来抢' },
  { name: '不耐烦', desc: '怪变凶的速度翻倍' },
  { name: '一碰就碎', desc: '挨一下掉两颗心' },
];
export const MAX_PRESS = PRESS.length;
/** 把剑压算进关卡定义 */
export function pressIsland(def, p) {
  if (p >= 1) def.hpMul *= 1.2;
  if (p >= 2) def.rate = def.rate.map((v) => v * 1.2);
  if (p >= 3) def.wind *= 0.85;
  if (p >= 4) def.goal = Math.round(def.goal * 1.25);
  if (p >= 5) def.loseN = 2;
  if (p >= 7) def.bossHpMul *= 1.35;
  if (p >= 8) def.stealT = 1;
  if (p >= 9) def.heat *= 0.5;
  if (p >= 10) def.extraHurt = 1;
  return def;
}
