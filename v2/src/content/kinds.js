// 九种怪、四个等级、十八个奇招：串在剑上的东西就是这一局的全部能力。
// 规则见 docs/V2.md。play/beads.js 负责串与合，play/powers.js 按 stats 上的等级实现效果，合体那一下的样子在 play/bursts.js。
// 每种怪 1、2 级把效果做出来，3 级换一种样子，4 级（王）不用出手也在起作用。
const pct = (v) => `${Math.round(v * 100)}%`;
/** 按等级取表（超出取最后一档；飞在半路上奇招没了，按 1 级算，别算出 NaN 把怪打成不死身） */
export const at = (arr, lv) => arr[Math.min(arr.length, Math.max(1, lv || 1)) - 1];

/** 触发型效果的数值表，powers.js 与文案共用。伤害均为"一刀面板伤害"的倍率 */
export const LV = {
  // —— 九种怪 ——
  bowl:  { dmg: [0.7, 0.9, 1.05, 1.4], n: [2, 4, 6, 8] },
  edge:  { dmg: [0.1, 0.16, 0.2, 0.5], cull: [0, 0, 0.12, 0.2], echo: 0.9 },
  boom:  { p: [0.3, 0.45, 0.65, 0.9], dmg: [0.8, 1.2, 1.8, 4.6] },
  leech: { n: [60, 45, 32, 22], cap: [1, 2, 2, 3], beat: [1, 1.8, 3, 5], bats: [0, 0, 3, 6], bite: 1.5 },
  quake: { n: [5, 6, 6, 7], rows: [1, 1, 3, 3], dmg: [1, 1.8, 3.4, 3.7] },
  chain: { p: [0.3, 0.42, 0.55, 0.75], n: [3, 4, 6, 9], dmg: [0.5, 0.7, 1, 1.9] },
  frost: { slow: [0.3, 0.4, 0.5, 0.6], hits: [3, 2, 1, 1], dur: [1.1, 1.6, 2.2, 3], dmg: [0.6, 1.1, 1.6, 2.2] },
  burn:  { dps: [0.35, 0.65, 1.2, 1.7], spread: [0, 1, 3, 5] },
  wave:  { dmg: [0.35, 0.42, 0.45, 0.48], range: [0.7, 0.95, 1.2, 1.5], fan: [1, 1, 1, 3], spin: [1, 1, 3, 8] },
  // —— 奇招（1～3 级）——
  orbit:  { n: [2, 3, 5], dmg: [0.8, 1.2, 1.7] },
  back:   [0.45, 0.65, 0.85],
  guard:  { cd: [15, 11, 7] },
  revive: { hp: [1, 2, 99], dps: [0.8, 1.3, 2] },
  shadow: { dmg: [1.5, 2.2, 3.2] },
  storm:  [1, 2, 3],
  blaze:  { life: [1.2, 2, 3] },
  curl:   { n: [4, 7, 11], dmg: [1.8, 2.8, 4] },
  hop:    { n: [2, 3, 5], dmg: [1.6, 4, 9, 20] }, // dmg 按甩出去那颗的等级
  gun:    { n: [1, 2, 3], dmg: [1.8, 2.6, 3.6] },
  pole:   { n: [1, 2, 4], dmg: [1.3, 2.1, 3] },
  forge:  { mul: [1.6, 2, 2.6], t: [1.8, 1.5, 1.2] },
  recall: { mul: [0.6, 0.8, 1], trips: [1, 1, 2] },
  magnet: { pull: [2, 3, 4.5], range: [1.3, 1.45, 1.65] },
  lava:   { life: [2.4, 3.4, 4.6], dps: [0.7, 1.1, 1.6] },
};
/** 每颗怪自带的伤害加成（1～4 级） */
export const BEAD_DMG = [0.08, 0.3, 0.9, 2.5];
export const RANK = ['', '小', '大', '巨', '王'];
export const MAX_LV = 4;

/** title 是玩家在场上看到的那个词，串之前、串上去、合体、左上角说的都是它，两个字；say 一句话说清它干什么，十个字以内（细数写在 desc 里）。
 * color 主色（怪脚下的圆环、剑上的箍、准星、剑弧都用它），dark 压边色；food 是图鉴里的代表；burst 是合体那一下的说法 */
export const KINDS = {
  slime: { id: 'slime', name: '弹', color: 0x3fa9ff, dark: 0x1b5fc4, food: 'slime', title: '撞飞', say: '砍死的飞出去砸人', icon: 'k_slime',
    desc: (l) => `砍死的怪飞出去，${l >= 3 ? '弹来弹去' : '一路'}砸 ${at(LV.bowl.n, l)} 只${l >= 4 ? '，被砸死的也跟着飞' : ''}`, burst: '果冻罩一弹，全撞飞', apply: (s, l) => { s.bowl += l; s.knock += 0.12 * l; } },
  edge: { id: 'edge', name: '锋', color: 0x5fd63a, dark: 0x2a8a24, food: 'goblin', title: '锋利', say: '每一刀都更疼', icon: 'k_edge',
    desc: (l) => `伤害 +${pct(at(LV.edge.dmg, l))}${l === 2 ? '，铁甲当纸切' : l === 3 ? '，残血的直接了断' : l >= 4 ? '，每刀后面还跟一道影子' : ''}`, burst: '一圈大剑转着切', apply: (s, l) => { s.edge += l; s.dmg *= 1 + at(LV.edge.dmg, l); } },
  boom: { id: 'boom', name: '爆', color: 0xff8a1f, dark: 0xc4480f, food: 'sporeling', title: '爆炸', say: '砍死的会炸开', icon: 'k_boom',
    desc: (l) => `砍死有 ${pct(at(LV.boom.p, l))} 会炸${l === 3 ? '，还会连环炸' : l >= 4 ? '，炸完再撒三颗小的' : ''}`, burst: '一串连环爆', apply: (s, l) => { s.boom += l; } },
  blood: { id: 'blood', name: '血', color: 0xff6fae, dark: 0xb8286a, food: 'bat', title: '吸血', say: '砍够数就回颗心', icon: 'k_blood',
    desc: (l) => `每砍 ${at(LV.leech.n, l)} 只回一颗心，一座岛最多${['一', '两', '两', '三'][l - 1]}颗${l >= 3 ? `，养 ${at(LV.leech.bats, l)} 只蝙蝠出去叼` : ''}`, burst: '心跳两下，全吸过来；巨以上回心', apply: (s, l) => { s.leech += l; } },
  rock: { id: 'rock', name: '岩', color: 0xd9a24a, dark: 0x8a5a22, food: 'cactus', title: '石刺', say: '第三刀顶出石刺', icon: 'k_rock',
    desc: (l) => `第三刀和串怪时，顶出${l >= 3 ? '三排' : '一排'}石刺${l >= 4 ? '；站着不动，怪脚底也冒' : `，${pct(at(LV.quake.dmg, l))} 伤害`}`, burst: '石刺一圈圈往外顶', apply: (s, l) => { s.quake += l; } },
  bolt: { id: 'bolt', name: '雷', color: 0xa45cff, dark: 0x5a22c0, food: 'scorpion', title: '落雷', say: '砍中会引来雷', icon: 'k_bolt',
    desc: (l) => `砍中有 ${pct(at(LV.chain.p, l))} 引雷，连劈 ${at(LV.chain.n, l)} 只${l >= 4 ? '；不砍它也自己放电' : ''}`, burst: '地上一颗雷星，满场点名', apply: (s, l) => { s.chain += l; } },
  frost: { id: 'frost', name: '冰', color: 0xbfeaff, dark: 0x4a92d0, food: 'snowman', title: '冰冻', say: '多砍几下就冻住', icon: 'k_frost',
    desc: (l) => `砍${['三', '两', '一', '一'][l - 1]}下冻成冰雕，再砍就碎${l === 3 ? '，碎冰还往外扎' : l >= 4 ? '；走过的地方全结冰' : `，溅 ${pct(at(LV.frost.dmg, l))} 伤害`}`, burst: '一朵大雪花，全冻住', apply: (s, l) => { s.frost += l; } },
  fire: { id: 'fire', name: '火', color: 0xff3d3d, dark: 0xa8141e, food: 'imp', title: '点火', say: '砍中就着火', icon: 'k_fire',
    desc: (l) => `砍中就着火，每秒烧 ${pct(at(LV.burn.dps, l))}${l >= 4 ? '；烧死的原地冒火柱' : l >= 2 ? `，烧死再传 ${at(LV.burn.spread, l)} 只` : ' 伤害'}`, burst: '火墙一圈推出去', apply: (s, l) => { s.burn += l; } },
  wave: { id: 'wave', name: '气', color: 0x2fd6c0, dark: 0x12877c, food: 'swordling', title: '剑气', say: '每刀甩出一道剑气', icon: 'k_wave',
    desc: (l) => `每刀甩${l >= 4 ? '三' : '一'}道剑气，${pct(at(LV.wave.dmg, l))} 伤害${l === 3 ? '，第三刀甩三道' : l >= 4 ? '，第三刀甩八道' : ''}`, burst: '剑气往八方冲', apply: (s, l) => { s.wave += l; } },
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

/**
 * 奇招：剑上同时有这两种、都是大以上就生效。level = 两种里较低的等级 - 1（1～3）。
 * 每个都得改一样打法：怎么走位、什么时候出手、往哪儿甩、剑长什么样。只多一份伤害的不收。
 */
export const LINKS = [
  { id: 'orbit',  a: 'slime', b: 'edge',  name: '飞剑', icon: 'orbit', desc: (l) => `${at(LV.orbit.n, l)} 把飞剑绕身切菜${l >= 3 ? '，子弹也切' : ''}`, apply: (s, l) => { s.orbit += l; } },
  { id: 'back',   a: 'edge',  b: 'blood', name: '双刃', icon: 'double', desc: (l) => `背后再长出一截剑，有正面的 ${pct(at(LV.back, l))} 长`, apply: (s, l) => { s.back = Math.max(s.back, at(LV.back, l)); } },
  { id: 'guard',  a: 'slime', b: 'rock',  name: '剑心', icon: 'shield', desc: (l) => `每 ${at(LV.guard.cd, l)} 秒凝一层护盾，挡一下`, apply: (s, l) => { s.guard += l; } },
  { id: 'revive', a: 'fire',  b: 'blood', name: '不灭', icon: 'phoenix', desc: (l) => `剩一颗心就浑身冒火；倒下能站起来一次，回${l >= 3 ? '满' : ` ${at(LV.revive.hp, l)} 颗`}心`, apply: (s, l) => { s.revive += l; } },
  { id: 'shadow', a: 'slime', b: 'wave',  name: '燕返', icon: 'dash', desc: (l) => `闪避一路留下斩击${l >= 2 ? '，多闪一次' : ''}${l >= 3 ? '，还是十字斩' : ''}`, apply: (s, l) => { s.shadow += l; if (l >= 2) s.dashN += 1; s.dashCd *= 1 - l * 0.1; } },
  { id: 'spin',   a: 'rock',  b: 'boom',  name: '回旋', icon: 'spin', desc: (l) => `第三刀连转 ${l + 1} 圈，把怪卷过来接着砍`, apply: (s, l) => { s.spin += l; } },
  { id: 'storm',  a: 'bolt',  b: 'frost', name: '霜雷', icon: 'bolt', desc: (l) => `冰雕一碎炸出 ${at(LV.storm, l)} 道雷，雷劈到的也会冻`, apply: (s, l) => { s.storm += l; } },
  { id: 'blaze',  a: 'fire',  b: 'boom',  name: '燎原', icon: 'flame', desc: (l) => `爆炸大 ${l * 20}%，炸过的地还要烧 ${at(LV.blaze.life, l)} 秒`, apply: (s, l) => { s.blaze += l; } },
  { id: 'chill',  a: 'frost', b: 'wave',  name: '寒锋', icon: 'snow', desc: (l) => `剑气变成冰的，一碰就冻住，伤害 +${l * 30}%`, apply: (s, l) => { s.chillwave += l; } },
  { id: 'heaven', a: 'bolt',  b: 'wave',  name: '天罚', icon: 'wave', desc: (l) => `剑气飞到哪，雷劈到哪，每道 ${l + 1} 下`, apply: (s, l) => { s.heaven += l; } },
  { id: 'curl',   a: 'frost', b: 'slime', name: '冰壶', icon: 'curl', desc: (l) => `冻过的怪一砍就成冰壶滑出去，撞着谁冻谁，撞够 ${at(LV.curl.n, l)} 下才碎`, apply: (s, l) => { s.curl = l; } },
  { id: 'hop',    a: 'slime', b: 'boom',  name: '连蹦', icon: 'hop', desc: (l) => `甩出去的落地再蹦 ${at(LV.hop.n, l)} 下，蹦到哪炸到哪`, apply: (s, l) => { s.hop = l; } },
  { id: 'gun',    a: 'edge',  b: 'boom',  name: '剑炮', icon: 'gun', desc: (l) => `一串就开火，剑尖捅到哪炸到哪${l >= 2 ? `，往前连炸 ${at(LV.gun.n, l)} 下` : ''}`, apply: (s, l) => { s.gun = l; } },
  { id: 'pole',   a: 'rock',  b: 'bolt',  name: '电桩', icon: 'pole', desc: (l) => `第三刀钉下电桩，最多 ${at(LV.pole.n, l)} 根，电线一头牵在你手里`, apply: (s, l) => { s.pole = l; } },
  { id: 'forge',  a: 'edge',  b: 'fire',  name: '淬火', icon: 'forge', desc: (l) => `歇 ${at(LV.forge.t, l)} 秒剑就烧红，下一刀 ${at(LV.forge.mul, l)} 倍伤害，火燎出去一截`, apply: (s, l) => { s.forge = l; } },
  { id: 'recall', a: 'blood', b: 'wave',  name: '回锋', icon: 'recall', desc: (l) => `剑气飞到头会折回来${at(LV.recall.trips, l) > 1 ? '，来回两趟' : ''}，回程砍中的都算血`, apply: (s, l) => { s.recall = l; } },
  { id: 'magnet', a: 'edge',  b: 'bolt',  name: '磁剑', icon: 'magnet', desc: (l) => `每刀把怪往剑尖上拽 ${at(LV.magnet.pull, l)} 米，贴脸的往外推`, apply: (s, l) => { s.magnetic = l; } },
  { id: 'lava',   a: 'rock',  b: 'fire',  name: '熔岩', icon: 'lava', desc: (l) => `第三刀用剑尖划一圈岩浆，留 ${at(LV.lava.life, l)} 秒，谁踩谁着`, apply: (s, l) => { s.lava = l; } },
];
