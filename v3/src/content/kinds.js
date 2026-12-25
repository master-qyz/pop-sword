// 九种怪，九种招。它怎么打你，就怎么替你打。规则见 docs/V3.md 第 3、4 节。
// 剑上三个座位就是三连挥的第一、二、三刀；轮到谁的座位，那一刀就由蹲在上面的怪出手，蹲着几只就来几下。
// 这里只管"是谁、什么颜色、叫什么"；招式长什么样、多疼在 play/moves.js；几只抱成一只大的在 play/stack.js。

/**
 * title 场上只用这两个字称呼这一招，别另起名字；say 头一回串上它时说的一句话（十来个字）；
 * color 主色：怪脚下的圆盘、剑上的箍、那一刀的剑弧、招式本身都用它（红色只留给危险，谁也不许用）；light 亮部、dark 压边；food 图鉴里的代表；icon 图标名
 */
export const KINDS = {
  slime: { id: 'slime', title: '撞飞', say: '滚出去撞飞一路', color: 0x3f8bff, light: 0xa8d4ff, dark: 0x1b46a8, food: 'slime', icon: 'k_slime' },
  edge:  { id: 'edge',  title: '连斩', say: '跟着你再砍一刀', color: 0x58cc2e, light: 0xd2ff9e, dark: 0x237a1c, food: 'goblin', icon: 'k_edge' },
  boom:  { id: 'boom',  title: '爆炸', say: '扔出去炸一片', color: 0xffd21f, light: 0xfff6b0, dark: 0xb06a00, food: 'sporeling', icon: 'k_boom' },
  blood: { id: 'blood', title: '吸血', say: '飞出去咬，咬一口剑长一截', color: 0xff6fb5, light: 0xffd0e8, dark: 0xa82468, food: 'bat', icon: 'k_blood' },
  rock:  { id: 'rock',  title: '石刺', say: '地上顶出一排石刺', color: 0xc07f3c, light: 0xf0cf94, dark: 0x6b3f16, food: 'cactus', icon: 'k_rock' },
  bolt:  { id: 'bolt',  title: '落雷', say: '剑够不着的，雷去劈', color: 0xa050ff, light: 0xe6ccff, dark: 0x5218b8, food: 'scorpion', icon: 'k_bolt' },
  frost: { id: 'frost', title: '冰冻', say: '冻成冰块，再砍就碎', color: 0xc4f2ff, light: 0xffffff, dark: 0x4a9ac8, food: 'snowman', icon: 'k_frost' },
  fire:  { id: 'fire',  title: '点火', say: '点着了就一直烧', color: 0xff7a1f, light: 0xffd08a, dark: 0xa83a00, food: 'imp', icon: 'k_fire' },
  wave:  { id: 'wave',  title: '剑气', say: '月牙一路切过去', color: 0x19d3c5, light: 0xb8fff4, dark: 0x0b7a76, food: 'swordling', icon: 'k_wave' },
};
export const KIND_IDS = Object.keys(KINDS);

/** 敌人 id → 种 */
export const KIND_OF = {
  slime: 'slime', boar: 'slime',
  goblin: 'edge', skeleton: 'edge', knight: 'edge',
  shroom: 'boom', sporeling: 'boom',
  bat: 'blood', mummy: 'blood',
  sprout: 'rock', cactus: 'rock', gargoyle: 'rock',
  scorpion: 'bolt', warlock: 'bolt',
  snowman: 'frost', icemage: 'frost',
  imp: 'fire', swordling: 'wave',
};
/** 外来的怪：种 → 敌人 id。盘上混进外地的种类时用谁 */
export const FOOD = { slime: 'slime', edge: 'goblin', boom: 'sporeling', blood: 'bat', rock: 'sprout', bolt: 'scorpion', frost: 'snowman', fire: 'imp', wave: 'swordling' };
