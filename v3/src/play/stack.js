// 剑上的怪：一条线穿完以后，剑上变成什么样。纯函数，不碰画面。
// 停住时底下那把大剑的预演、真穿的时候、默认那条线、机器人、单测，用的都是这里的同一个 skewer()。
// 规则见 docs/V3.md 第 3 节。

/** 座位号就是第几刀（0、1、2，2 是转整圈的那一刀）。先来的先坐最醒目的 */
export const FILL = [2, 0, 1];
/** 三只抱成大一号的：1 小、3 大、9 巨、27 王。全游戏就这一条合法 */
export const SIZE = [1, 3, 9, 27], KING = 27;
export const RANK = ['小', '大', '巨', '王'];
/** 名剑能改的规矩，缺省就是初心剑 */
export const RULE = { seats: 3, pure: 1, hungry: 0, eat: 0 };

export const empty = () => [null, null, null];
export const copy = (seats) => seats.map((s) => s && { ...s });
/** n 只蹲在剑上是什么样，从大到小：[2, 1, 1] 是一只巨的加两只大的（0 小、1 大、2 巨、3 王）。蹲着几个，那一刀就来几下 */
export function shape(n) { const L = []; for (let r = 3; r >= 0; r--) for (; n >= SIZE[r]; n -= SIZE[r]) L.push(r); return L; }

/**
 * 穿上 picks（[{ k, id }]，先后不影响结果）以后：
 * { seats 新的座位, spare 化成剑长的有几只, out: [{ k, n }] 下了剑的, pure 是不是清一色, ate 被吃掉几只,
 *   diff: [{ i 座位, k, from, to }] 变了的座位, fresh: 这次头一回坐上来的种 }
 */
export function skewer(seats, picks, rule = RULE) {
  const cur = copy(seats), list = [...picks]; let ate = 0, spare = 0;
  if (rule.eat && list.length) { list.shift(); ate = 1; } // 法棍：离手最近的那只当场吃掉
  const add = {}; for (const p of list) (add[p.k] ??= { k: p.k, n: 0, id: p.id }).n++;
  const kinds = Object.keys(add).sort(), pure = kinds.length === 1 && list.length >= 2 && rule.pure > 0;
  if (pure) add[kinds[0]].n += rule.pure;
  // 剑上已有的先归队，剩下的是新来的
  for (const s of cur) if (s && add[s.k]) { s.n += add[s.k].n; s.id = add[s.k].id ?? s.id; delete add[s.k]; }
  let news = kinds.filter((k) => add[k]).map((k) => add[k]).sort((a, b) => b.n - a.n);
  const out = [], live = () => cur.filter(Boolean);
  // 坐不下：最少的那种下剑。一样少就是新来的走
  while (live().length + news.length > rule.seats) {
    const low = live().reduce((m, s) => (!m || s.n < m.n ? s : m), null), last = news.at(-1);
    if (last && (!low || last.n <= low.n)) { news.pop(); out.push({ k: last.k, n: last.n }); } else { cur[cur.indexOf(low)] = null; out.push({ k: low.k, n: low.n }); }
  }
  const free = FILL.filter((i) => !cur[i]); for (const s of news) cur[free.shift()] = { k: s.k, n: s.n, id: s.id };
  for (const s of cur) if (s && s.n > KING) { spare += s.n - KING; s.n = KING; }
  for (const o of out) spare += o.n;
  const had = new Map(seats.map((s, i) => [i, s])), diff = [];
  cur.forEach((s, i) => { const w = had.get(i); if ((s?.k ?? '') !== (w?.k ?? '') || (s?.n ?? 0) !== (w?.n ?? 0)) diff.push({ i, k: s?.k ?? null, from: w && s && w.k === s.k ? w.n : 0, to: s?.n ?? 0, lost: w && (!s || w.k !== s.k) ? { k: w.k, n: w.n } : null }); });
  const was = new Set(seats.filter(Boolean).map((s) => s.k));
  return { seats: cur, spare, out, pure, ate, diff, fresh: cur.filter((s) => s && !was.has(s.k)).map((s) => s.k) };
}

/** 一种怪 n 只值多少：抱团以后每只更值钱。摆盘、默认线、机器人拿它比高下，不影响任何玩法 */
export const WORTH = [1, 4.2, 15, 52];
export const worth = (n) => shape(n).reduce((v, r) => v + WORTH[r], 0);
export const value = (r) => r.seats.reduce((v, s) => v + (s ? worth(s.n) : 0), 0) + r.spare * 0.35;
