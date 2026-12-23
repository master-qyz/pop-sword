// 一局五座岛：每一站的强度（与去哪座岛无关）、各岛自己的修正、渡口的选项。
import { STAGES } from './stages/index.js';
import { KIND_OF, KINDS } from './kinds.js';
import { OMENS, omensOf } from './omens.js';
import { pick, rand } from '../core/util.js';

/**
 * 每一站的强度。hp / bossHp 为生命；goal 为要攒的讨伐分；cap 剑大概长到多少米；alive 同屏数与 rate 刷怪速率 [开头, 末尾]；size 小怪个头，剑粗了怪也得大，不然看不清；
 * wind 前摇倍率（越小出手越快）；haste 走得多快；tough 韧性（连着挨砍时少退几分，0～1）；swarm 最多几只同时出手；killK 靠砍怪长剑的快慢；ultK 靠挥砍攒剑意的快慢（怪一多，不压住就能连着开万丈）；heat 每多少秒凶一档
 * coinMul 越往后越小：剑长了一刀砍倒一片，不压住的话一把能挣上万，名剑全成了白送
 */
export const DEPTH = [
  { hp: 1.4, bossHp: 3600,   goal: 11, cap: 8,  alive: [13, 28], rate: [3.2, 4.4], size: 1,    wind: 1.1,  haste: 0.95,  tough: 0,    swarm: 3, killK: 0.5,  ultK: 1,    coinMul: 0.6,  heat: 28 },
  { hp: 7,   bossHp: 14000,  goal: 19, cap: 11, alive: [18, 38], rate: [4.4, 5.8], size: 1.08, wind: 0.94, haste: 1.1,  tough: 0.35, swarm: 4, killK: 0.32, ultK: 0.5,  coinMul: 0.12, heat: 25 },
  { hp: 28,  bossHp: 56000,  goal: 27, cap: 15, alive: [22, 45], rate: [5, 6.8],   size: 1.2,  wind: 0.82, haste: 1.24, tough: 0.55, swarm: 5, killK: 0.24, ultK: 0.3,  coinMul: 0.08, heat: 24 },
  { hp: 80,  bossHp: 200000, goal: 28, cap: 20, alive: [26, 50], rate: [5.8, 7.8], size: 1.32, wind: 0.74, haste: 1.38, tough: 0.7,  swarm: 6, killK: 0.18, ultK: 0.2,  coinMul: 0.05, heat: 23 },
  { hp: 190, bossHp: 520000, goal: 31, cap: 27, alive: [30, 54], rate: [6.6, 9],   size: 1.45, wind: 0.6,  haste: 1.52, tough: 0.8,  swarm: 7, killK: 0.14, ultK: 0.14, coinMul: 0.03, heat: 20 },
];
/** 各 Boss 自己写死的基准血量，用来换算成"第几站该有多硬" */
const BOSS_BASE = { kingslime: 1500, treant: 2600, sandworm: 3600, swordsaint: 4600, demonking: 6500 };
/** 各岛怪物本身的底子厚薄不一，拉平到同一把尺子 */
const HP_K = { s1: 1, s2: 0.95, s3: 0.75, s4: 0.62, s5: 0.55 };

/** 把一座岛放到第 depth 站：返回给世界、导演、敌人用的关卡定义（不改动原始定义） */
export function island(base, depth, o = {}) {
  const d = DEPTH[Math.min(depth, DEPTH.length - 1)], q = OMENS[o.omen] ?? {}, nK = q.nK ?? 1;
  return {
    ...base, base, depth, omen: OMENS[o.omen] ?? null, mutate: q.mutate, hpMul: d.hp * HP_K[base.id] * (q.hpK ?? 1), bossHpMul: d.bossHp / BOSS_BASE[base.boss], goal: Math.round(d.goal * (q.goalK ?? 1)), cap: d.cap, size: d.size, alive: d.alive.map((v) => v * nK), rate: d.rate.map((v) => v * nK), wind: d.wind, haste: d.haste, tough: d.tough, swarm: d.swarm, heat: d.heat * (q.heatK ?? 1),
    killK: d.killK, ultK: d.ultK, coinMul: d.coinMul, elites: q.elites ?? [0.4, 0.8], table: [...base.table, ...(o.guests ?? [])], guests: o.guests ?? [],
  };
}

/** 这座岛上能串到哪几种 */
export const kindsOf = (def) => [...new Set(def.table.map((e) => KIND_OF[e.id]).filter(Boolean))];

/** 稀客：别处的怪混进来，好让构筑跨岛 */
const GUESTS = { slime: ['slime', 6], edge: ['goblin', 5], boom: ['sporeling', 5], blood: ['bat', 7], rock: ['sprout', 4], bolt: ['scorpion', 4], frost: ['snowman', 4], fire: ['imp', 6], wave: ['swordling', 5] };
export const guest = (kind, w = 1.8) => { const [id, n] = GUESTS[kind]; return { id, w, from: 0, n: [Math.ceil(n * 0.6), n], guest: true }; };

/** 渡口奖励。make(G) 返回 null 表示这次不适合给 */
export const GIFTS = {
  heal:  { id: 'heal', name: '回满心', icon: 'heart', far: 0, apply: (G) => G.hero.heal(99) },
  coin:  { id: 'coin', name: '一箱金币', icon: 'coin', far: 0, apply: (G) => { G.run.coins += 60 + 30 * G.run.depth; } },
  len:   { id: 'len', name: '剑 +15%', icon: 'grow', far: 1, apply: (G) => G.sword.give(G.sword.len * 0.15) },
  heart: { id: 'heart', name: '多一颗心', icon: 'heart', far: 1, apply: (G) => { G.run.hpUp = (G.run.hpUp ?? 0) + 1; G.game.refreshStats(); } },
  slot:  { id: 'slot', name: '多一个孔', icon: 'ring', far: 2, apply: (G) => { G.run.slotUp = (G.run.slotUp ?? 0) + 1; } },
  bead:  { id: 'bead', name: '白送一颗大的', icon: 'star', far: 2, apply: (G, o) => G.beads.gift(o.kind, 2) },
};
const REACH = [0, 0.82, 1.12]; // 近、中、远：需要的剑长相对"这一站大概该有的剑长"
const TYPICAL = [0, 9.5, 15, 23, 34];

/** 第一座岛永远是青草岛，打过几把以后它也会带上天象，免得每把开头都一样 */
export const openOmen = (runs) => (runs < 3 ? null : Math.random() < 0.3 ? null : pick(omensOf(Math.random() < 0.7 ? 1 : 2)));
/** 第二把起，青草岛每把换一种外来的怪当主角，和上一把不重样 */
let lastLead = null;
export const openLead = (runs) => (runs < 2 ? null : lastLead = pick(Object.keys(GUESTS).filter((k) => !['slime', 'edge', 'boom', lastLead].includes(k))));
/** 渡口摆出三座岛。返回 [{ def, need, gift, guest, omen, kinds, ok }]，从近到远：越远天象越凶，礼也越厚 */
export function ferry(G) {
  const run = G.run, next = run.depth; // cross() 已经把站数加过了
  if (next >= DEPTH.length - 1) return [{ def: STAGES[STAGES.length - 1], need: 0, gift: GIFTS.heal, guest: null, kinds: kindsOf(STAGES[STAGES.length - 1]), ok: true, final: true }];
  const mid = STAGES.slice(0, -1), cur = G.stage.def.base, fresh = mid.filter((s) => s !== cur && !run.lands.includes(s.id)), seen = mid.filter((s) => s !== cur && run.lands.includes(s.id)), out = [];
  const bag = shuffle([...shuffle(fresh), ...shuffle(seen)].slice(0, 3)), used = new Set(G.stage.def.omen ? [G.stage.def.omen.id] : []), gifts = [0, 1, 2].map((far) => Object.values(GIFTS).filter((g) => g.far === far && !(g.id === 'heal' && G.hero.hp >= G.hero.maxHp) && !(g.id === 'slot' && G.beads.slots >= 9)));
  for (let i = 0; i < 3; i++) {
    const def = bag[i % bag.length], own = kindsOf(def), foreign = Object.keys(KINDS).filter((k) => !own.includes(k)), need = Math.round(TYPICAL[next] * REACH[i] * 2) / 2, k = i ? pick(foreign) : null, sky = i === 0 && Math.random() < 0.5 ? null : pick(omensOf(i === 2 ? 2 : 1).filter((q) => !used.has(q))); used.add(sky);
    out.push({ def, need, gift: { ...pick(gifts[i]), kind: k ?? pick(own) }, guest: k, omen: sky, kinds: own, ok: G.sword.best >= need });
  }
  return out;
}
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand(i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
