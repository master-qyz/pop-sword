// 天象：渡口上每座岛头顶挂着一个，改一条玩法规则，让同一座岛每次都打得不一样。
// tier 1 换个花样，2 又凶又值。数值由 islands.js 的 island() 算进关卡定义，行为在 play/omen.js 与 director / beads 里读 def.omen。
//   hpK 血 / nK 只数与刷新 / scale 个头 / lv 串上直接算几级 / goalK 讨伐分目标 / heatK 变凶的间隔 / tideK 魂潮间隔 / souls 一次几只 / raidK 飞扑间隔 / daze 扑空后多懵几秒
//   score 每次合体多给几分 / elites 精英出场进度 / stray 每隔几秒来一个扛剑的贼 / meteor 每隔几秒落一阵流星 / dusk 只看得见剑够得到的地方 / mutate(s) 改属性
export const OMENS = {
  tiny:    { id: 'tiny',    tier: 1, name: '小人国', icon: 'o_tiny',    color: 0x8ef06a, desc: '怪小一圈，多一半，一次多串一只', scale: 0.74, hpK: 0.6, nK: 1.45, goalK: 1.25, mutate: (s) => { s.grab += 1; } },
  jump:    { id: 'jump',    tier: 1, name: '蹦床岛', icon: 'o_jump',    color: 0x6fd8ff, desc: '怪全爱往你头上跳，摔得也更懵', raidK: 0.5, daze: 1.1 },
  souls:   { id: 'souls',   tier: 1, name: '魂月',   icon: 'o_souls',   color: 0xfff08a, desc: '发光怪来得快一倍，怪也厚实三成', tideK: 0.55, souls: 4, hpK: 1.3 },
  twins:   { id: 'twins',   tier: 1, name: '头目团建', icon: 'o_twins', color: 0xffa23a, desc: '小头目多出一倍，个个揣着一颗心', elites: [0.12, 0.32, 0.52, 0.72, 0.9] },
  giant:   { id: 'giant',   tier: 2, name: '巨人岛', icon: 'o_giant',   color: 0xff7a5a, desc: '怪又大又硬，串上就算大的', scale: 1.5, hpK: 2.3, nK: 0.6, lv: 2, goalK: 2.2 },
  thieves: { id: 'thieves', tier: 2, name: '贼窝',   icon: 'o_thieves', color: 0xc98bff, desc: '不停有贼扛着剑来，剑上挂着大的', stray: 17 },
  meteor:  { id: 'meteor',  tier: 2, name: '流星雨', icon: 'o_meteor',  color: 0xff9a3a, desc: '天上往下砸石头，谁站着砸谁', meteor: 3 },
  rush:    { id: 'rush',    tier: 2, name: '急鼓',   icon: 'o_rush',    color: 0xff4a6a, desc: '怪凶得快一倍，合一次多给一分', heatK: 0.5, score: 1, goalK: 1.3 },
  dusk:    { id: 'dusk',    tier: 2, name: '月黑',   icon: 'o_dusk',    color: 0x8a86ff, desc: '天黑了，剑有多长就看得多远', dusk: true, tideK: 0.75 },
};
const OMEN_IDS = Object.keys(OMENS);
export const omensOf = (tier) => OMEN_IDS.filter((k) => OMENS[k].tier === tier);
