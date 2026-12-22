// 局内天赋（升级三选一）。apply 只改属性；触发型效果由 play/powers.js 读取 stats 上的等级实现。
export const PERKS = {
  growth: { id: 'growth', name: '见血封喉', icon: 'grow',  rarity: 1, max: 5, desc: (l) => `剑的生长速度 +${l * 20}%`, apply: (s, l) => { s.growth *= 1 + l * 0.2; } },
  dmg:    { id: 'dmg',    name: '千钧',     icon: 'edge',  rarity: 1, max: 5, desc: (l) => `伤害 +${l * 18}%`, apply: (s, l) => { s.dmg *= 1 + l * 0.18; } },
  speed:  { id: 'speed',  name: '疾风',     icon: 'wind',  rarity: 1, max: 4, desc: (l) => `挥剑速度 +${l * 13}%`, apply: (s, l) => { s.swingSpd *= 1 + l * 0.13; } },
};
