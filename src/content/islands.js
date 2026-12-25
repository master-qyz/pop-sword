// 一局五座岛：每一站的强度（与去哪座岛无关）、盘面大小、渡口的选项。
import { STAGES } from './stages/index.js';
import { KIND_OF, KINDS, KIND_IDS, FOOD } from './kinds.js';
import { pick, rand } from '../core/util.js';

/**
 * 每一站的强度。剑长、镜头、盘面、怪的个头都按站定死，不跟着当前剑长缩放：剑长了就是真的更长，断了也看得见少够着一只。
 * len 这一站剑该从几米长到几米；segs 三段各几只怪；board 停住时盘上几只，adds 老大趴下那次几只，want 最好的那条线穿几只（剑越长串得越长）；cap 同屏最多几只；reds 同时最多亮几个红圈；
 * size 怪的个头；hero 主角的个头；cam 镜头多远；r 停住时脚下圆盘的半径；hp / bossHp 生命；wind 前摇倍率（越小出手越快）；haste 走多快；coinMul 金币倍率
 */
export const DEPTH = [
  { len: [3.2, 6],   segs: [17, 28, 36], board: 8, adds: 6, want: 3.4, cap: 12, reds: 2, size: 1.1,  hero: 1.15, cam: 26, r: 0.8,  hp: 1.5,   bossHp: 2600,   wind: 1.15, haste: 1,    coinMul: 1 },
  { len: [6, 9.5],   segs: [28, 34, 40], board: 11, adds: 7, want: 3.8, cap: 15, reds: 3, size: 1.3,  hero: 1.35, cam: 31, r: 1.0,  hp: 4.6, bossHp: 7000,   wind: 1,    haste: 1.1,  coinMul: 0.8 },
  { len: [9.5, 14],  segs: [34, 40, 46], board: 13, adds: 8, want: 4.2, cap: 17, reds: 4, size: 1.6,  hero: 1.6,  cam: 38, r: 1.25, hp: 10.5,   bossHp: 18000,  wind: 0.88, haste: 1.25, coinMul: 0.65 },
  { len: [14, 20],   segs: [40, 46, 52], board: 14, adds: 9, want: 4.8, cap: 19, reds: 4, size: 1.95, hero: 1.9,  cam: 47, r: 1.55, hp: 23,  bossHp: 42000,  wind: 0.78, haste: 1.45, coinMul: 0.5 },
  { len: [20, 28],   segs: [46, 52, 58], board: 15, adds: 10, want: 5.4, cap: 21, reds: 5, size: 2.35, hero: 2.25, cam: 58, r: 1.9,  hp: 46,  bossHp: 90000,  wind: 0.68, haste: 1.7,  coinMul: 0.4 },
];
/** 各 Boss 自己写死的基准血量，用来换算成"第几站该有多硬" */
const BOSS_BASE = { kingslime: 1500, treant: 2600, sandworm: 3600, swordsaint: 4600, demonking: 6500 };
/** 各岛怪物本身的底子厚薄不一，拉平到同一把尺子 */
const HP_K = { s1: 1, s2: 0.95, s3: 0.66, s4: 0.9, s5: 0.46 };

/** 停住时那块盘的半宽、半深：横屏宽、竖屏高 */
export function boardSize(depth, tall) { const w = DEPTH[Math.min(depth, 4)].len[1] * 0.72, d = w * 0.62; return tall ? { w: d * 1.08, d: w } : { w, d }; }

/** 把一座岛放到第 depth 站：返回给世界、导演、敌人用的关卡定义（不改动原始定义）。o: { lead 外来的种类, press } */
export function island(base, depth, o = {}) {
  const d = DEPTH[Math.min(depth, DEPTH.length - 1)], lead = o.lead ? { id: FOOD[o.lead], w: 4, from: 0, n: [2, 3], guest: true } : null;
  return {
    ...base, base, depth, lead: o.lead ?? null, len: d.len, segs: [...d.segs], board: d.board, adds: d.adds, want: d.want, cap: d.cap, reds: d.reds, size: d.size, heroK: d.hero, cam: d.cam, r: d.r,
    hpMul: d.hp * HP_K[base.id], bossHpMul: d.bossHp / BOSS_BASE[base.boss], wind: d.wind, haste: d.haste, coinMul: d.coinMul, picks: base.boss === 'demonking' ? 2 : 1,
    table: lead ? [lead, ...base.table] : base.table,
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
const REACH = [0, 0.88, 1.06]; // 近、中、远：需要的剑长相对"这一站末尾该有的剑长"

/** 打过两把以后，第一座岛也随机；第二把起第一座岛混进一种外来的怪，和上一把不重样 */
let lastLead = null;
export const openLand = (runs) => (runs < 3 ? STAGES[0] : pick(STAGES.slice(0, 4)));
export const openLead = (runs, base) => (runs < 2 ? null : lastLead = pick(KIND_IDS.filter((k) => k !== lastLead && !kindsOf(base).includes(k))));
/** 渡口摆出三座岛。返回 [{ def, need, gift, guest, kinds, ok }]，从近到远：越远礼越厚 */
export function ferry(G) {
  const run = G.run, next = run.depth; // cross() 已经把站数加过了
  if (next >= DEPTH.length - 1) { const s = STAGES.at(-1); return [{ def: s, need: 0, gift: GIFTS.heal, guest: null, kinds: kindsOf(s), ok: true, final: true }]; }
  const mid = STAGES.slice(0, -1), cur = G.stage.def.base, fresh = mid.filter((s) => s !== cur && !run.lands.includes(s.id)), seen = mid.filter((s) => s !== cur && run.lands.includes(s.id)), out = [];
  const bag = [...shuffle(fresh), ...shuffle(seen)], gifts = [0, 1, 2].map((far) => Object.values(GIFTS).filter((g) => g.far === far && !(g.id === 'heal' && G.hero.hp >= G.hero.maxHp))), end = DEPTH[next - 1].len[1];
  for (let i = 0; i < 3; i++) {
    const def = bag[i % bag.length], own = kindsOf(def), foreign = Object.keys(KINDS).filter((k) => !own.includes(k)), need = Math.round(end * REACH[i] * 2) / 2, k = i ? pick(foreign) : null, mine = G.crew.kinds;
    out.push({ def, need, gift: { ...pick(gifts[i]), kind: mine.length ? pick(mine) : k ?? pick(own) }, guest: k, kinds: own, ok: G.sword.len >= need });
  }
  return out;
}
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand(i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
