// 一局五座岛：每一站的强度（与去哪座岛无关）、盘面大小、渡口的选项。
import { STAGES } from './stages/index.js';
import { KIND_OF, KIND_IDS, FOOD } from './kinds.js';
import { pick, rand } from '../core/util.js';

/**
 * 每一站的强度。剑长、镜头、盘面、怪的个头都按站定死，不跟着当前剑长缩放：剑长了就是真的更长，断了也看得见少够着一只。
 * len 这一站剑该从几米长到几米；segs 三段各几只怪；board 停住时盘上几只，adds 老大趴下那次几只，want 最好的那条线穿几只（剑越长串得越长）；cap 同屏最多几只；reds 同时最多亮几个红圈；
 * size 怪的个头；hero 主角的个头；cam 镜头多远；r 停住时脚下圆盘的半径；hp / bossHp 生命（只跟招式比，剑身砍小怪看 CUTS）；wind 前摇倍率（越小出手越快）；haste 走多快；coinMul 金币倍率；
 * swarm 一群来几只的倍率，gap 隔几秒来一群：剑越长，来得越密，一刀倒下的才越来越多；mix 小个子、中等、大块头各占几成：小的管爽，大的等招式去收拾
 */
export const DEPTH = [
  { len: [3.2, 6],   segs: [26, 30, 34], board: 8, adds: 6, want: 3.4, cap: 12, reds: 2, swarm: 0.6, gap: 0.8, mix: [0.5, 0.5, 0], size: 1.1,  hero: 1.15, cam: 26, r: 0.8,  hp: 0.75, bossHp: 2100,   wind: 1.25, haste: 0.88,    coinMul: 1 },
  { len: [6, 9.5],   segs: [34, 42, 48], board: 11, adds: 7, want: 3.8, cap: 15, reds: 3, swarm: 0.85, gap: 0.5, mix: [0.46, 0.32, 0.22], size: 1.3,  hero: 1.35, cam: 31, r: 1.0,  hp: 3.8, bossHp: 7800,   wind: 1,    haste: 1.1,  coinMul: 0.7 },
  { len: [9.5, 14],  segs: [44, 54, 62], board: 13, adds: 8, want: 4.2, cap: 18, reds: 4, swarm: 1,    gap: 0.42, mix: [0.46, 0.3, 0.24], size: 1.6,  hero: 1.6,  cam: 40, r: 1.25, hp: 9.5, bossHp: 23000,  wind: 0.86, haste: 1.35, coinMul: 0.5 },
  { len: [14, 20],   segs: [54, 66, 74], board: 14, adds: 9, want: 4.8, cap: 21, reds: 5, swarm: 1.2,  gap: 0.36, mix: [0.48, 0.28, 0.24], size: 2.05, hero: 2,    cam: 54, r: 1.55, hp: 15, bossHp: 58000,  wind: 0.67, haste: 2.3, coinMul: 0.35 },
  { len: [20, 28],   segs: [64, 78, 88], board: 15, adds: 10, want: 5.4, cap: 24, reds: 6, swarm: 1.4,  gap: 0.3, mix: [0.5, 0.26, 0.24], size: 2.6,  hero: 2.5,  cam: 68, r: 1.9,  hp: 25, bossHp: 128000,  wind: 0.56, haste: 2.8,  coinMul: 0.28 },
];
/** 剑身砍小怪只看它的个头，跟第几站、血多厚都没关系：小个子一刀倒，中等的两三刀，大块头光靠剑要砍十来刀，得等着招式去收拾。剑越长，一刀扫倒的越多 */
export const CUTS = { slime: 1, bat: 1, sporeling: 1, skeleton: 1, swordling: 1, imp: 1, mid: 2.6, boar: 9, cactus: 10, gargoyle: 10, knight: 11 };
export const cutsOf = (id) => CUTS[id] ?? CUTS.mid;
/** 0 小个子 1 中等 2 大块头 */
export const bulk = (id) => { const c = cutsOf(id); return c < 2 ? 0 : c < 4 ? 1 : 2; };
/** 各 Boss 自己写死的基准血量，用来换算成"第几站该有多硬" */
const BOSS_BASE = { kingslime: 1500, treant: 2600, sandworm: 3600, swordsaint: 4600, demonking: 6500 };
/** 各岛怪物本身的底子厚薄不一，拉平到同一把尺子 */
const HP_K = { s1: 1, s2: 0.95, s3: 0.66, s4: 0.9, s5: 0.46 };

/** 青草岛自己没有大块头，放到后面几站时借几头野猪来，不然等于散步 */
const BOAR = { id: 'boar', w: 2, from: 0, n: [2, 3], form: 'arc', max: 4 };

/** 大家伙要多长的剑：第二次停住时，一下没挨该有多长，打个折。挨一下断一成二还够得着，挨两下就不够了 */
const BIG = [0.86, 0.008]; // 打几折，每往后一站少让一点（后几站化成剑长的怪多）

/** 停住时那块盘的半宽、半深：横屏宽、竖屏高 */
export function boardSize(depth, tall) { const w = DEPTH[Math.min(depth, 4)].len[1] * 0.72, d = w * 0.62; return tall ? { w: d * 1.08, d: w } : { w, d }; }

/** 把一座岛放到第 depth 站：返回给世界、导演、敌人用的关卡定义（不改动原始定义）。o: { lead 外来的种类, press } */
export function island(base, depth, o = {}) {
  const d = DEPTH[Math.min(depth, DEPTH.length - 1)], lead = o.lead ? { id: FOOD[o.lead], w: 4, from: 0, n: [2, 3], guest: true } : null;
  return {
    ...base, base, depth, lead: o.lead ?? null, len: d.len, segs: [...d.segs], board: d.board, adds: d.adds, want: d.want, cap: d.cap, reds: d.reds, swarm: d.swarm, gap: d.gap, mix: d.mix, size: d.size, heroK: d.hero, cam: d.cam, r: d.r,
    hpMul: d.hp * HP_K[base.id], hp0: d.hp * HP_K[base.id], bossHpMul: d.bossHp / BOSS_BASE[base.boss], wind: d.wind, haste: d.haste, coinMul: d.coinMul, picks: base.boss === 'demonking' ? 2 : 1, bigLen: (BIG[0] + BIG[1] * depth) * (d.len[0] + (d.len[1] - d.len[0]) * (d.segs[0] + d.segs[1]) / (d.segs[0] + d.segs[1] + d.segs[2])),
    table: [...(lead ? [lead] : []), ...base.table, ...(depth && base.id === 's1' ? [BOAR] : [])],
  };
}

/** 这座岛上能串到哪几种 */
export const kindsOf = (def) => [...new Set(def.table.map((e) => KIND_OF[e.id]).filter(Boolean))];

/** 渡口奖励 */
export const GIFTS = {
  heal:  { id: 'heal', name: '回满心', icon: 'heart', far: 0, apply: (G) => G.hero.heal(99) },
  coin:  { id: 'coin', name: '一箱金币', icon: 'coin', far: 0, apply: (G) => { G.run.coins += 60 + 30 * G.run.depth; } },
  len:   { id: 'len', icon: 'grow', far: 1, grow: (d) => 1 + d * 0.3, apply: (G, o) => G.sword.give(o.grow(G.run.depth)) },
  heart: { id: 'heart', name: '多一颗心', icon: 'heart', far: 1, apply: (G) => { G.run.hpUp = (G.run.hpUp ?? 0) + 1; G.game.refreshStats(); } },
  trio:  { id: 'trio', name: '白送三只', icon: 'star', far: 2, apply: (G, o) => G.crew.gift(o.kind, 3) },
  big:   { id: 'big', icon: 'grow', far: 2, grow: (d) => 2 + d * 0.5, apply: (G, o) => G.sword.give(o.grow(G.run.depth)) },
};
const REACH = [0, 0.78, 0.96]; // 近、中、远：需要的剑长相对"这一站末尾该有的剑长"。中间那座挨两三下还够得着；最远那座一下没挨，或者挨了一下、终结斩又点得狠才够得着

/** 打过两把以后，第一座岛也随机；第二把起第一座岛混进一种外来的怪，和上一把不重样 */
let lastLead = null;
export const openLand = (runs) => (runs < 2 ? STAGES[0] : pick(STAGES.slice(0, 4)));
export const openLead = (runs, base) => (runs < 1 ? null : lastLead = pick(KIND_IDS.filter((k) => k !== lastLead && !kindsOf(base).includes(k))));
/**
 * 渡口摆出三座岛。返回 [{ def, need, gift, guest, kinds, ok }]，从近到远。
 * 取舍：最近那座一定住着你剑上最多的那种，好接着养大，礼薄；最远那座一定不住，礼最厚。没去过的岛先摆
 */
export function ferry(G) {
  const run = G.run, next = run.depth; // cross() 已经把站数加过了
  if (next >= DEPTH.length - 1) { const s = STAGES.at(-1); return [{ def: s, need: 0, gift: GIFTS.heal, guest: null, kinds: kindsOf(s), ok: true, final: true }]; }
  const mid = STAGES.slice(0, -1), cur = G.stage.def.base, mine = G.crew.kinds, top = mainKind(G), bag = shuffle(mid.filter((s) => s !== cur)).sort((a, b) => run.lands.includes(a.id) - run.lands.includes(b.id));
  const take = (f) => bag.splice(Math.max(0, bag.findIndex(f)), 1)[0], far = take((s) => !kindsOf(s).includes(top)), near = take(() => true), end = DEPTH[next - 1].len[1], gifts = [0, 1, 2].map((n) => Object.values(GIFTS).filter((g) => g.far === n && !(g.id === 'heal' && G.hero.hp >= G.hero.maxHp)));
  return [near, bag[0], far].map((def, i) => {
    const own = kindsOf(def), foreign = KIND_IDS.filter((k) => !own.includes(k) && k !== top), need = Math.round(end * REACH[i] * 2) / 2, guest = i ? pick(foreign) : top && !own.includes(top) ? top : null;
    return { def, need: next === 1 && i === 1 ? Math.min(need, Math.floor(G.sword.len * 2) / 2) : need, gift: { ...pick(gifts[i]), kind: mine.length ? pick(mine) : guest ?? pick(own) }, guest, kinds: own }; // 头一回到渡口，至少有两座可挑
  }).map((q) => ({ ...q, ok: G.sword.len >= q.need }));
}
/** 剑上最多的那种 */
export const mainKind = (G) => G.crew.seats.reduce((m, s) => (s && (!m || s.n > m.n) ? s : m), null)?.k ?? null;
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand(i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
