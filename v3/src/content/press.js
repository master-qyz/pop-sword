// 剑压：通关一次开一层，每层加一条硬规则（累加）。数值在这里，生效处读关卡定义。
export const PRESS = [
  { name: '皮糙肉厚', desc: '怪的血多两成' },
  { name: '手比你快', desc: '怪出手快两成' },
  { name: '人多势众', desc: '同屏多三只，红圈多亮一个' },
  { name: '断得更狠', desc: '挨一下，剑断两成' },
  { name: '老大发福', desc: '老大的血多三成' },
  { name: '心少一颗', desc: '开局少一颗心' },
  { name: '更难伺候', desc: '停住时，盘上多一种颜色' },
  { name: '没得歇', desc: '打倒老大不再回心' },
  { name: '急性子', desc: '怪走得快三成，出手再快一成' },
  { name: '一碰就碎', desc: '挨一下掉两颗心' },
];
export const MAX_PRESS = PRESS.length;
/** 把剑压算进关卡定义 */
export function pressIsland(def, p) {
  if (p >= 1) def.hpMul *= 1.2;
  if (p >= 2) def.wind = Math.max(0.5, def.wind * 0.82);
  if (p >= 3) { def.cap += 3; def.reds += 1; }
  if (p >= 5) def.bossHpMul *= 1.3;
  if (p >= 7) def.hues = def.depth ? 5 : 4;
  if (p >= 8) def.noHeal = true;
  if (p >= 9) { def.haste *= 1.3; def.wind = Math.max(0.46, def.wind * 0.9); }
  if (p >= 10) def.hurtK = 2;
  const was = def.mutate; def.mutate = (s) => { was?.(s); if (p >= 4) s.chipFrac *= 1.7; if (p >= 6) s.maxHp -= 1; };
  return def;
}
