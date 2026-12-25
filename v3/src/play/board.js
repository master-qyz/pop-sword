// 摆盘：停住时地上那几只站哪儿。程序主动摆，不是随便撒：保证"养大手里的""换一种新的""再长一点就够到"几条路各有各的好，
// 而且多数时候最长的那条线不是最好的那条。纯函数，不碰画面；随机数由外面给。
import { skewer, value, RULE } from './stack.js';

/** 圆盘 (x,z,r) 到线段（从 px,pz 朝 a 走 L 米）的距离减去半径：≤ 0 就是压到了 */
export function gap(o, px, pz, a, L, r) {
  const s = Math.sin(a), c = Math.cos(a), dx = o.x - px, dz = o.z - pz, f = Math.min(L, Math.max(0, dx * s + dz * c));
  return Math.hypot(dx - s * f, dz - c * f) - (o.r ?? r);
}
/** 这条线压到谁，由近到远 */
export const crossed = (list, px, pz, a, L, r) => list.filter((o) => gap(o, px, pz, a, L, r) <= 0).sort((p, q) => (p.x - q.x) * Math.sin(a) + (p.z - q.z) * Math.cos(a));

/** 所有值得考虑的线：同样一批怪只留一条。返回 [{ x, z, a, mask, n }]。一次停要跑几十遍，数组都是现成的，不现开 */
const F = new Float64Array(16), O = new Float64Array(16), R0 = new Float64Array(16), H = new Float64Array(16), ORD = new Uint8Array(16), ON = new Uint8Array(16), W = [-1, -0.45, 0, 0.45, 1];
export function lines(list, L, r, steps = 26) {
  const N = list.length, seen = new Uint8Array(1 << N), out = [];
  for (let j = 0; j < N; j++) R0[j] = (list[j].r ?? r) * 0.94;
  for (let i = 0; i < steps; i++) {
    const a = i / steps * Math.PI, s = Math.sin(a), c = Math.cos(a);
    for (let j = 0; j < N; j++) { const o = list[j]; F[j] = o.x * s + o.z * c; O[j] = o.x * c - o.z * s; let k = j; while (k > 0 && F[ORD[k - 1]] > F[j]) { ORD[k] = ORD[k - 1]; k--; } ORD[k] = j; }
    for (let j = 0; j < N; j++) for (const w of W) {
      const d = O[j] + R0[j] * w; let m = 0; for (let k = 0; k < N; k++) { const u = ORD[k], e = O[u] - d; if (Math.abs(e) <= R0[u] + 1e-9) { ON[m++] = u; H[u] = Math.sqrt(Math.max(0, R0[u] * R0[u] - e * e)); } }
      // 起点贴着某一只的远边，能省就省，长度都留给剑尖
      for (let p = 0; p < m; p++) {
        const f0 = F[ON[p]] + H[ON[p]] - 0.02; let mask = 0, n = 0; for (let t = 0; t < m; t++) { const u = ON[t]; if (F[u] + H[u] >= f0 && F[u] - H[u] <= f0 + L) { mask |= 1 << u; n++; } }
        if (seen[mask]) continue; seen[mask] = 1; out.push({ x: d * c + f0 * s, z: -d * s + f0 * c, a, mask, n });
      }
    }
  }
  return out;
}
/** 给每条线算出穿完的结果和高下 */
export function rate(list, L, r, seats, rule = RULE) {
  const base = value({ seats, spare: 0 }), memo = new Map();
  return lines(list, L, r).map((q) => {
    const picks = crossed(list, q.x, q.z, q.a, L, r).filter((o) => o.k), key = (rule.eat ? picks[0]?.k + ':' : '') + picks.map((o) => o.k).sort(); // 先后不影响结果，同样几种只算一遍
    let m = memo.get(key); if (!m) { const res = skewer(seats, picks, rule); memo.set(key, m = { res, v: value(res) - base, kinds: new Set(picks.map((p) => p.k)).size }); }
    return { ...q, ...m, n: picks.length };
  }).sort((a, b) => b.v - a.v);
}

/**
 * 摆一盘。o: { rnd, n 几只, w, d 半宽半深, r 圆盘半径, L 剑长, seats, rule, bag: [[种, 权重]...], hues 最多几种颜色, rr 线认多宽（鲨齿比圆盘宽）, want 最好的线该穿几只（越往后越多：剑越长串得越长）, fixed 已经占了位子的 [{x,z,r}], shape 摆死的 }
 * 返回 { list: [{ x, z, k }], best, show 最好那条、勇者站在盘子里那头（教学演的就是它）, long 压得最多的那条, def 默认线, easy 最长的线是不是就是最好的 }
 */
export function deal(o) {
  const { rnd, n, w, d, r, L, seats, rule = RULE, bag, fixed = [], tries = 12, rr = r, hues = 4 } = o; let top = null;
  const feast = rnd() < 0.2, aim = o.want ?? 3, want = Math.floor(aim + rnd()) + (rnd() < 0.2) - (rnd() < 0.12); // 两成的盘是大餐：最长的就是最好的，闭眼穿也爽。最好的线穿几只也盘盘不同，免得背答案
  for (let t = 0, t0 = performance.now(); t < (o.shape ? 1 : tries); t++) {
    if (t > 3 && performance.now() - t0 > 24) break; // 慢机器上少挑几盘，别卡住
    const list = o.shape ? o.shape.map((q) => ({ ...q })) : scatter(rnd, n, w, d, r, fixed, L, want); if (!o.shape) paint(rnd, list, bag, hues);
    const all = rate(list, L, rr, seats, rule), best = all[0], most = Math.max(...all.map((q) => q.n)), longs = all.filter((q) => q.n === most), long = longs[0];
    // 好盘：最长的线明显不如最好的线；好线不止一条，走的路子还不一样；剑再长一点点就能多拿
    let s = feast ? (best.n >= most ? 2 : 0) + Math.min(2, best.v * 0.1) : Math.min(1.5, (best.v - longs.reduce((m, q) => m + q.v, 0) / longs.length) * 0.5) + (most > best.n ? 1.8 : 0);
    const ways = new Set(); for (const q of all) if (q.v >= best.v * 0.72) ways.add(q.res.diff.map((e) => e.k).sort().join()); s += Math.min(3, ways.size - 1) * 0.6;
    s -= Math.abs(best.n - want) + Math.max(0, most - want - 2) + (n - list.length) * 2; if (rate(list, L * 1.12, rr, seats, rule)[0].v > best.v + 0.4) s += 0.7;
    s += rnd() * 0.6; if (!top || s > top.s) top = { s, list, all, best, long };
  }
  const { list, all, best, long } = top; return { list, best, long, all, show: ends([best], w, d, r, L)[0], def: easyLine(all, best, w, d, r, L), easy: best.n >= long.n };
}
/** 每条线两头都能站人：按"勇者在不在盘子里、剑尖出去多少、是不是从上往下捅（人会被头一只的牌子盖住）"排，最妥当的在前 */
function ends(L0, w, d, r, L) {
  const tip = (q) => ({ x: q.x + Math.sin(q.a) * L, z: q.z + Math.cos(q.a) * L }), out = (q) => Math.max(0, Math.abs(q.x) - w - r * 0.3) + Math.max(0, Math.abs(q.z) - d - r * 0.3);
  return L0.flatMap((q) => [q, { ...q, ...tip(q), a: q.a + Math.PI }]).map((q, i) => ({ q, s: out(q) * 3 + out(tip(q)) + (Math.max(0, Math.cos(q.a)) + i * 0.02) * r })).sort((a, b) => a.s - b.s).map((e) => e.q);
}
/** 一定格就摆着的那条：能用，但只有最好那条的六成以下（闭眼点"穿"得有代价，动手划才有赚头）；勇者要站在盘子里头，别一开场人就在画外 */
function easyLine(all, best, w, d, r, L) {
  const low = all.filter((q) => q.n && q.v > 0 && q.v < best.v * 0.6), two = low.filter((q) => q.n >= 2), any = two.length ? two : low.length ? low : all.filter((q) => q.n && q.v < best.v - 0.1);
  return ends(any.length ? any : [best], w, d, r, L)[0];
}
/**
 * 撒点：互相隔开，圆盘不叠，前后还要多让一点（怪有个头，后面的会被前面的挡住）。实在挤就一点点放宽。
 * 先埋两三串"糖葫芦"（大致排成一条直线、剑够得着的几只），剩下的随便撒：光靠随便撒，一条线上难得凑齐三只
 */
function scatter(rnd, n, w, d, r, fixed, L, want) {
  let out = []; const ok = (x, z, near) => Math.abs(x) <= w && Math.abs(z) <= d && !out.some((o) => Math.hypot(o.x - x, (o.z - z) * 0.88) < r * near) && !fixed.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r * 1.3);
  for (let near = 2.75; near > 1.9 && out.length < n; near -= 0.12) {
    out = [];
    for (let g = 0, size = want; g < 3 && out.length + 2 <= n; g++, size = Math.max(2, want + 1 - g)) for (let t = 0; t < 14; t++) {
      const a = rnd() * Math.PI, m = Math.min(size, n - out.length), sp = r * near * (1.02 + rnd() * 0.25), len = (m - 1) * sp; if (len - r * 1.7 > L) { size--; continue; }
      const s = Math.sin(a), c = Math.cos(a), cx = (rnd() * 2 - 1) * Math.max(0, w - Math.abs(s) * len / 2), cz = (rnd() * 2 - 1) * Math.max(0, d - Math.abs(c) * len / 2), P = [];
      for (let i = 0; i < m; i++) { const f = i * sp - len / 2, q = (rnd() - 0.5) * r * 0.8; P.push({ x: cx + s * f + c * q, z: cz + c * f - s * q, k: null, g }); }
      if (P.every((q) => ok(q.x, q.z, near))) { out.push(...P); break; }
    }
    for (let t = 0; t < 160 && out.length < n; t++) { const x = (rnd() * 2 - 1) * w, z = (rnd() * 2 - 1) * d; if (ok(x, z, near)) out.push({ x, z, k: null, g: -1 }); }
  }
  return out;
}
/** 上色：手里有的那几种里挑一两种来几只，再混进当地的和外来的。最多 hues 种。埋好的头一串多半同色，第二串是另一种，别的随便 */
function paint(rnd, list, bag, hues) {
  const ks = []; const pull = (B) => { let s = 0; for (const q of B) s += q[1]; let v = rnd() * s; for (const q of B) if ((v -= q[1]) <= 0) return q[0]; return B.at(-1)?.[0]; };
  let B = bag.slice(); const want = hues - (rnd() < 0.45 ? 1 : 0); while (ks.length < want && B.length) { const k = pull(B); ks.push(k); B = B.filter((q) => q[0] !== k); }
  const w = ks.map((_, i) => 1 / (1 + i * 0.28)), lead = [ks[0], ks[1 % ks.length]]; for (const o of list) o.k = lead[o.g] && rnd() < 0.55 ? lead[o.g] : pull(ks.map((k, i) => [k, w[i]]));
}
