// 铁匠铺：永久强化。cost(lv) 为从 lv 升到 lv+1 的花费。
const curve = (a, k) => (lv) => Math.round(a * k ** lv / 5) * 5;
export const FORGE = [
  { id: 'base',   name: '剑胚', icon: 'sword',  max: 10, cost: curve(60, 1.42),  desc: '初始剑长 +0.4 米',        val: (l) => `初始 ${(2.6 + l * 0.4).toFixed(1)} 米`, apply: (s, l) => { s.baseLen += l * 0.4; } },
  { id: 'growth', name: '百炼', icon: 'hammer', max: 10, cost: curve(70, 1.42),  desc: '剑的生长速度 +7%',        val: (l) => `+${l * 7}%`, apply: (s, l) => { s.growth *= 1 + l * 0.07; } },
  { id: 'dmg',    name: '开锋', icon: 'edge',   max: 10, cost: curve(60, 1.4),   desc: '伤害 +9%',               val: (l) => `+${l * 9}%`, apply: (s, l) => { s.dmg *= 1 + l * 0.09; } },
  { id: 'hp',     name: '体魄', icon: 'heart',  max: 5,  cost: curve(120, 1.75), desc: '生命上限 +1',             val: (l) => `${5 + l} 心`, apply: (s, l) => { s.maxHp += l; } },
  { id: 'keep',   name: '淬火', icon: 'flame',  max: 6,  cost: curve(80, 1.5),   desc: '挨打少断 8%，停手更久才缩短', val: (l) => `少断 ${l * 8}%`, apply: (s, l) => { s.keep += l * 0.05; s.hold += l * 0.2; s.chipFrac *= 1 - l * 0.08; } },
  { id: 'speed',  name: '轻身', icon: 'boot',   max: 6,  cost: curve(70, 1.45),  desc: '移动速度 +4%，闪避冷却 -5%',  val: (l) => `+${l * 4}%`, apply: (s, l) => { s.speed *= 1 + l * 0.04; s.dashCd *= 1 - l * 0.05; } },
  { id: 'ult',    name: '剑意', icon: 'aura',   max: 6,  cost: curve(80, 1.5),   desc: '剑意积攒 +10%',           val: (l) => `+${l * 10}%`, apply: (s, l) => { s.ultGain *= 1 + l * 0.1; } },
  { id: 'coin',   name: '招财', icon: 'coin',   max: 6,  cost: curve(90, 1.55),  desc: '金币获取 +12%',           val: (l) => `+${l * 12}%`, apply: (s, l) => { s.coinMul *= 1 + l * 0.12; } },
];
