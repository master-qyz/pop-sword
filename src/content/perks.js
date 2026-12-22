// 局内天赋（升级三选一）。apply 只改属性；触发型效果由 play/powers.js 读取 stats 上的等级实现。
// 字段：id name icon rarity(1普通 2稀有 3传说) max desc(升到该级后的效果) apply(s, lv) 可选 when(G) onPick(G, lv)
const pct = (v) => `${Math.round(v * 100)}%`;
/** 按等级取表（超出取最后一档，名剑可能自带等级） */
export const at = (arr, lv) => arr[Math.min(arr.length, Math.max(1, lv)) - 1];

/** 触发型天赋的数值表，powers.js 与 desc 共用，保证说到做到。伤害均为"一刀面板伤害"的倍率 */
export const LV = {
  wave:  { dmg: [0.45, 0.6, 0.75, 0.9, 1.05], range: [0.75, 0.95, 1.15, 1.35, 1.5], fan: [1, 1, 3, 3, 5] },
  chain: { p: [0.3, 0.4, 0.5, 0.6], n: [3, 4, 5, 7], dmg: [0.5, 0.6, 0.7, 0.85] },
  burn:  { dps: [0.3, 0.45, 0.6, 0.8], spread: [0, 0, 2, 4] },
  frost: { slow: [0.3, 0.4, 0.5], dur: [1.2, 1.7, 2.3], dmg: [0.4, 0.6, 0.9] },
  boom:  { p: [0.3, 0.45, 0.6], dmg: [0.8, 1.1, 1.4] },
  orbit: { n: [2, 3, 4, 5], dmg: [0.4, 0.5, 0.6, 0.7] },
  quake: { n: [5, 6, 8], dmg: [0.9, 1.25, 1.6] },
  shadow: { dmg: [0.9, 1.2, 1.5] },
  leech: { n: [36, 26, 18] },
  guard: { cd: [16, 12, 8] },
  back: [0.45, 0.7, 1],
};

export const PERKS = {
  // —— 普通：把剑喂长、喂狠 ——
  growth: { id: 'growth', name: '见血封喉', icon: 'grow',  rarity: 1, max: 5, desc: (l) => `剑的生长速度 +${l * 20}%`, apply: (s, l) => { s.growth *= 1 + l * 0.2; } },
  dmg:    { id: 'dmg',    name: '千钧',     icon: 'edge',  rarity: 1, max: 5, desc: (l) => `伤害 +${l * 18}%`, apply: (s, l) => { s.dmg *= 1 + l * 0.18; } },
  speed:  { id: 'speed',  name: '疾风',     icon: 'wind',  rarity: 1, max: 4, desc: (l) => `挥剑速度 +${l * 13}%`, apply: (s, l) => { s.swingSpd *= 1 + l * 0.13; } },
  tip: {
    id: 'tip', name: '锋芒', icon: 'tip', rarity: 1, max: 4,
    desc: (l) => `剑尖甜区大 ${l * 15}%、痛 ${l * 15}%，还更会长`,
    apply: (s, l) => { s.tipZone *= 1 + l * 0.15; s.tipMul *= 1 + l * 0.15; s.tipGrow *= 1 + l * 0.15; },
  },
  keep: {
    id: 'keep', name: '余韵', icon: 'hourglass', rarity: 1, max: 3,
    desc: (l) => `挨打少断 ${l * 20}%，停手多撑 ${(l * 0.8).toFixed(1)} 秒才缩短`,
    apply: (s, l) => { s.chipFrac *= 1 - l * 0.2; s.hold += l * 0.8; s.keep = Math.min(0.92, s.keep + l * 0.08); s.decay *= 1 - l * 0.15; },
  },
  hp: {
    id: 'hp', name: '铁布衫', icon: 'heart', rarity: 1, max: 3,
    desc: (l) => `生命上限 +${l}，当场回 2 心`,
    apply: (s, l) => { s.maxHp += l; }, onPick: (G) => { G.hero.heal(2); },
  },
  thrust: {
    id: 'thrust', name: '如意', icon: 'thrust', rarity: 1, max: 3,
    desc: (l) => `突刺更长 ${l * 25}%，冷却 -${l * 18}%`,
    apply: (s, l) => { s.thrustLen *= 1 + l * 0.25; s.thrustCd *= 1 - l * 0.18; },
  },
  width: {
    id: 'width', name: '巨剑', icon: 'big', rarity: 1, max: 3,
    desc: (l) => `剑宽 +${l * 25}%，伤害 +${l * 10}%`,
    apply: (s, l) => { s.width *= 1 + l * 0.25; s.dmg *= 1 + l * 0.1; },
  },
  ult: {
    id: 'ult', name: '剑意', icon: 'aura', rarity: 1, max: 3,
    desc: (l) => `剑意攒得快 ${l * 25}%，万丈再长 ${l * 20}%`,
    apply: (s, l) => { s.ultGain *= 1 + l * 0.25; s.ultMul += l * 0.2; },
  },
  magnet: {
    id: 'magnet', name: '磁石', icon: 'magnet', rarity: 1, max: 2,
    desc: (l) => `经验 +${l * 15}%，爱心和碎片隔老远就飞来`,
    apply: (s, l) => { s.magnet *= 1 + l * 0.7; s.xpMul *= 1 + l * 0.15; },
  },

  // —— 稀有：换一种砍法 ——
  dash: {
    id: 'dash', name: '燕返', icon: 'dash', rarity: 2, max: 3,
    desc: (l) => ['闪避路上留下一道斩击，冷却 -12%', '闪避次数 +1，斩击更狠', '斩击变十字，冷却 -36%'][l - 1],
    apply: (s, l) => { s.dashCd *= 1 - l * 0.12; if (l >= 2) s.dashN += 1; s.shadow += l; },
  },
  wave: {
    id: 'wave', name: '剑气', icon: 'wave', rarity: 2, max: 4,
    desc: (l) => `每刀甩出一道和剑一样宽的剑气，${pct(at(LV.wave.dmg, l))} 伤害${l >= 3 ? '，回旋时连发三道' : ''}`,
    apply: (s, l) => { s.wave += l; },
  },
  spin: {
    id: 'spin', name: '回旋', icon: 'spin', rarity: 2, max: 3,
    desc: (l) => `第三式连转 ${l + 1} 圈，把敌人卷过来接着砍`,
    apply: (s, l) => { s.spin += l; },
  },
  chain: {
    id: 'chain', name: '惊雷', icon: 'bolt', rarity: 2, max: 4,
    desc: (l) => `命中 ${pct(at(LV.chain.p, l))} 概率引雷，连劈 ${at(LV.chain.n, l)} 个，剑越长跳得越远`,
    apply: (s, l) => { s.chain += l; },
  },
  burn: {
    id: 'burn', name: '业火', icon: 'flame', rarity: 2, max: 4,
    desc: (l) => `砍中就着火，每秒烧 ${pct(at(LV.burn.dps, l))} 伤害${l >= 3 ? `，烧死再传染 ${at(LV.burn.spread, l)} 个` : ''}`,
    apply: (s, l) => { s.burn += l; },
  },
  frost: {
    id: 'frost', name: '寒霜', icon: 'snow', rarity: 2, max: 3,
    desc: (l) => `砍中减速 ${pct(at(LV.frost.slow, l))}，三层冻成冰雕，再砍就碎一地`,
    apply: (s, l) => { s.frost += l; },
  },
  boom: {
    id: 'boom', name: '爆裂', icon: 'bomb', rarity: 2, max: 3,
    desc: (l) => `斩杀 ${pct(at(LV.boom.p, l))} 概率爆炸，剑越长炸越大${l >= 3 ? '，还会连环炸' : ''}`,
    apply: (s, l) => { s.boom += l; },
  },
  orbit: {
    id: 'orbit', name: '飞剑', icon: 'orbit', rarity: 2, max: 4,
    desc: (l) => `${at(LV.orbit.n, l)} 把飞剑绕身切菜，跟着你的剑一起变长${l >= 3 ? '，还能挡子弹' : ''}`,
    apply: (s, l) => { s.orbit += l; },
  },
  quake: {
    id: 'quake', name: '裂地', icon: 'quake', rarity: 2, max: 3,
    desc: (l) => `回旋和突刺劈开地面，一路顶出 ${at(LV.quake.n, l)} 簇石刺`,
    apply: (s, l) => { s.quake += l; },
  },

  // —— 传说：一眼就知道赚了 ——
  back: {
    id: 'back', name: '双刃', icon: 'double', rarity: 3, max: 3,
    desc: (l) => (l >= 3 ? '背后那截剑和正面一样长，转就完事了' : `背后再长出一截剑，有正面的 ${pct(at(LV.back, l))} 长`),
    apply: (s, l) => { s.back = Math.max(s.back, at(LV.back, l)); },
  },
  leech: {
    id: 'leech', name: '饮血', icon: 'blood', rarity: 3, max: 3,
    desc: (l) => `每斩 ${at(LV.leech.n, l)} 敌回 1 心，满血就化作剑长`,
    apply: (s, l) => { s.leech += l; },
  },
  guard: {
    id: 'guard', name: '剑心', icon: 'shield', rarity: 3, max: 3,
    desc: (l) => `每 ${at(LV.guard.cd, l)} 秒凝一层护盾，挡下一击并震飞四周`,
    apply: (s, l) => { s.guard += l; },
  },
  revive: {
    id: 'revive', name: '不灭', icon: 'phoenix', rarity: 3, max: 1,
    desc: () => '倒下时浴火重生一次，回一半血，烧光身边的',
    apply: (s, l) => { s.revive = l; }, when: (G) => !G.run.revived,
  },
};
