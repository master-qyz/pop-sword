// 九种怪、四个等级、十个奇招：串在剑上的东西就是这一局的全部能力。
// 规则见 docs/V2.md。play/beads.js 负责串与合，play/powers.js 按 stats 上的等级实现效果。
const pct = (v) => `${Math.round(v * 100)}%`;
/** 按等级取表（超出取最后一档） */
export const at = (arr, lv) => arr[Math.min(arr.length, Math.max(1, lv)) - 1];

/** 触发型效果的数值表，powers.js 与文案共用。伤害均为"一刀面板伤害"的倍率 */
export const LV = {
  bowl:  { dmg: [0.6, 0.9, 1.3, 2], n: [2, 4, 7, 14] },
  edge:  [0.15, 0.35, 0.7, 1.4],
  wave:  { dmg: [0.45, 0.65, 0.9, 1.3], range: [0.7, 0.95, 1.25, 1.6], fan: [1, 1, 3, 5] },
  chain: { p: [0.3, 0.42, 0.55, 0.75], n: [3, 4, 6, 10], dmg: [0.5, 0.65, 0.85, 1.2] },
  burn:  { dps: [0.3, 0.5, 0.8, 1.3], spread: [0, 1, 3, 5] },
  frost: { slow: [0.3, 0.4, 0.5, 0.6], dur: [1.1, 1.6, 2.2, 3], dmg: [0.4, 0.65, 1, 1.6] },
  boom:  { p: [0.3, 0.45, 0.65, 0.9], dmg: [0.8, 1.1, 1.5, 2.2] },
  quake: { n: [5, 6, 8, 10], dmg: [0.9, 1.25, 1.7, 2.6] },
  leech: { n: [70, 50, 36, 24] },
  orbit: { n: [2, 3, 5], dmg: [0.45, 0.65, 0.9] },
  shadow: { dmg: [1, 1.5, 2.2] },
  guard: { cd: [15, 11, 7] },
  back: [0.5, 0.75, 1],
};
/** 每颗怪自带的伤害加成（1～4 级） */
export const BEAD_DMG = [0.08, 0.3, 0.9, 2.5];
export const RANK = ['', '小', '大', '巨', '王'];
export const MAX_LV = 4;

/** color 主色（怪脚下的圆环、剑上的箍、准星都用它），dark 压边色；food 是图鉴里的代表；burst 是合体那一下的说法 */
export const KINDS = {
  slime: { id: 'slime', name: '弹', color: 0x3fa9ff, dark: 0x1b5fc4, food: 'slime', title: '弹弹', icon: 'k_slime',
    desc: (l) => `砍死的怪飞出去，一路砸倒 ${at(LV.bowl.n, l)} 只`, burst: '一圈全撞飞', apply: (s, l) => { s.bowl += l; s.knock += 0.18 * l; } },
  edge: { id: 'edge', name: '锋', color: 0x5fd63a, dark: 0x2a8a24, food: 'goblin', title: '锋利', icon: 'k_edge',
    desc: (l) => `伤害 +${pct(at(LV.edge, l))}${l >= 2 ? '，铁甲当纸切' : ''}`, burst: '一圈旋斩', apply: (s, l) => { s.edge += l; s.dmg *= 1 + at(LV.edge, l); } },
  boom: { id: 'boom', name: '爆', color: 0xff8a1f, dark: 0xc4480f, food: 'sporeling', title: '爆裂', icon: 'k_boom',
    desc: (l) => `砍死有 ${pct(at(LV.boom.p, l))} 会炸${l >= 3 ? '，还会连环炸' : ''}`, burst: '连环爆', apply: (s, l) => { s.boom += l; } },
  blood: { id: 'blood', name: '血', color: 0xff6fae, dark: 0xb8286a, food: 'bat', title: '饮血', icon: 'k_blood',
    desc: (l) => `每砍 ${at(LV.leech.n, l)} 只回一颗心`, burst: '吸一大口，巨以上当场回一颗心', apply: (s, l) => { s.leech += l; } },
  rock: { id: 'rock', name: '岩', color: 0xd9a24a, dark: 0x8a5a22, food: 'cactus', title: '裂地', icon: 'k_rock',
    desc: (l) => `第三刀和串怪时，顶出 ${at(LV.quake.n, l)} 簇石刺`, burst: '石刺冲向八方', apply: (s, l) => { s.quake += l; } },
  bolt: { id: 'bolt', name: '雷', color: 0xa45cff, dark: 0x5a22c0, food: 'scorpion', title: '惊雷', icon: 'k_bolt',
    desc: (l) => `砍中有 ${pct(at(LV.chain.p, l))} 引雷，连劈 ${at(LV.chain.n, l)} 只`, burst: '满场落雷', apply: (s, l) => { s.chain += l; } },
  frost: { id: 'frost', name: '冰', color: 0xbfeaff, dark: 0x4a92d0, food: 'snowman', title: '寒霜', icon: 'k_frost',
    desc: (l) => `砍三下冻成冰雕，再砍就碎一地，溅 ${pct(at(LV.frost.dmg, l))} 伤害`, burst: '全部冻住', apply: (s, l) => { s.frost += l; } },
  fire: { id: 'fire', name: '火', color: 0xff3d3d, dark: 0xa8141e, food: 'imp', title: '业火', icon: 'k_fire',
    desc: (l) => `砍中就着火，每秒烧 ${pct(at(LV.burn.dps, l))} 伤害${l >= 2 ? `，烧死再传 ${at(LV.burn.spread, l)} 只` : ''}`, burst: '全部点着', apply: (s, l) => { s.burn += l; } },
  wave: { id: 'wave', name: '气', color: 0x2fd6c0, dark: 0x12877c, food: 'swordling', title: '剑气', icon: 'k_wave',
    desc: (l) => `每刀甩一道剑气，${pct(at(LV.wave.dmg, l))} 伤害`, burst: '剑气冲向八方', apply: (s, l) => { s.wave += l; } },
};
export const KIND_IDS = Object.keys(KINDS);

/** 敌人 id → 种 */
export const KIND_OF = {
  slime: 'slime', boar: 'slime',
  goblin: 'edge', skeleton: 'edge', knight: 'edge',
  shroom: 'boom', sporeling: 'boom',
  bat: 'blood', mummy: 'blood', mummyhalf: 'blood',
  sprout: 'rock', sproutlet: 'rock', cactus: 'rock', golem: 'rock', gargoyle: 'rock',
  scorpion: 'bolt', warlock: 'bolt',
  snowman: 'frost', icemage: 'frost',
  imp: 'fire', swordling: 'wave',
};

/** 奇招：剑上同时有这两种、都是大以上就生效。level = 两种里较低的等级 - 1（1～3） */
export const LINKS = [
  { id: 'orbit',  a: 'slime', b: 'edge',  name: '飞剑', icon: 'orbit', desc: (l) => `${at(LV.orbit.n, l)} 把飞剑绕身切菜`, apply: (s, l) => { s.orbit += l; } },
  { id: 'back',   a: 'edge',  b: 'blood', name: '双刃', icon: 'double', desc: (l) => `背后再长出一截剑，有正面的 ${pct(at(LV.back, l))} 长`, apply: (s, l) => { s.back = Math.max(s.back, at(LV.back, l)); } },
  { id: 'guard',  a: 'slime', b: 'rock',  name: '剑心', icon: 'shield', desc: (l) => `每 ${at(LV.guard.cd, l)} 秒凝一层护盾，挡一下`, apply: (s, l) => { s.guard += l; } },
  { id: 'revive', a: 'fire',  b: 'blood', name: '不灭', icon: 'phoenix', desc: () => '倒下时浴火重生，每局一次', apply: (s, l) => { s.revive += l; } },
  { id: 'shadow', a: 'slime', b: 'wave',  name: '燕返', icon: 'dash', desc: (l) => `闪避一路留下斩击${l >= 2 ? '，多闪一次' : ''}${l >= 3 ? '，还是十字斩' : ''}`, apply: (s, l) => { s.shadow += l; if (l >= 2) s.dashN += 1; s.dashCd *= 1 - l * 0.1; } },
  { id: 'spin',   a: 'rock',  b: 'boom',  name: '回旋', icon: 'spin', desc: (l) => `第三刀连转 ${l + 1} 圈，把怪卷过来接着砍`, apply: (s, l) => { s.spin += l; } },
  { id: 'storm',  a: 'bolt',  b: 'frost', name: '霜雷', icon: 'bolt', desc: () => '冰雕一碎就炸出雷，雷劈到的也会冻', apply: (s, l) => { s.storm += l; } },
  { id: 'blaze',  a: 'fire',  b: 'boom',  name: '燎原', icon: 'flame', desc: (l) => `爆炸大 ${l * 25}%，炸到的全着火`, apply: (s, l) => { s.blaze += l; } },
  { id: 'chill',  a: 'frost', b: 'wave',  name: '寒锋', icon: 'snow', desc: (l) => `剑气一碰就冻住，伤害 +${l * 40}%`, apply: (s, l) => { s.chillwave += l; } },
  { id: 'heaven', a: 'bolt',  b: 'wave',  name: '天罚', icon: 'wave', desc: (l) => `剑气飞到哪，雷劈到哪，每道 ${l + 1} 下`, apply: (s, l) => { s.heaven += l; } },
];

/** "大史莱姆"这样的叫法 */
export const beadName = (b, name) => `${RANK[b.lv]}${name}`;
