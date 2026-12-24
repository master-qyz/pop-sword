// 摆盘：停住时地上那几只站哪儿。程序主动摆，不是随便撒：保证"养大手里的""换一种新的""再长一点就够到"几条路各有各的好，
// 而且最长的那条线不是最好的那条。纯函数，不碰画面；随机数由外面给。
import { skewer, value, RULE } from './stack.js';

/** 圆盘 (x,z,r) 到线段（从 px,pz 朝 a 走 L 米）的距离减去半径：≤ 0 就是压到了 */
export function gap(o, px, pz, a, L, r) {
  const s = Math.sin(a), c = Math.cos(a), dx = o.x - px, dz = o.z - pz, f = Math.min(L, Math.max(0, dx * s + dz * c));
  return Math.hypot(dx - s * f, dz - c * f) - (o.r ?? r);
}
/** 这条线压到谁，由近到远 */
export const crossed = (list, px, pz, a, L, r) => list.filter((o) => gap(o, px, pz, a, L, r) <= 0).sort((p, q) => (p.x - q.x) * Math.sin(a) + (p.z - q.z) * Math.cos(a));

/** 所有值得考虑的线：同样一批怪只留一条。返回 [{ x, z, a, mask, n }] */
export function lines(list, L, r, steps = 30) {
  const seen = new Map(), N = list.length;
  for (let i = 0; i < steps; i++) {
    const a = i / steps * Math.PI, s = Math.sin(a), c = Math.cos(a), q = list.map((o, j) => ({ j, f: o.x * s + o.z * c, d: o.x * c - o.z * s, r: (o.r ?? r) * 0.94 })).sort((u, v) => u.f - v.f);
    for (const o of q) for (const w of [-1, -0.45, 0, 0.45, 1]) {
      const d = o.d + o.r * w, on = q.filter((u) => Math.abs(u.d - d) <= u.r); if (!on.length) continue;
      const half = (u) => Math.sqrt(Math.max(0, u.r * u.r - (u.d - d) ** 2)); // 线从圆盘里穿过去的那一截的一半
      for (let m = 0; m < on.length; m++) {
        const f0 = on[m].f + half(on[m]) - 0.02; let mask = 0, n = 0, end = f0; for (let t = m; t < on.length; t++) if (on[t].f - half(on[t]) <= f0 + L) { mask |= 1 << on[t].j; n++; end = on[t].f; }
        if (seen.has(mask) || !n) continue; const back = Math.max(0, L - (end - f0)) * 0.5, start = f0 - Math.min(back, 0); // 富余的长度留给剑尖
        let lo = 0; for (const u of on) if (u.f < on[m].f && u.f + half(u) >= start) lo = 1; if (lo) continue;
        seen.set(mask, { x: d * c + start * s, z: -d * s + start * c, a, mask, n });
      }
    }
  }
  return [...seen.values()];
}
/** 给每条线算出穿完的结果和高下 */
export function rate(list, L, r, seats, rule = RULE) {
  const base = value({ seats, spare: 0 });
  return lines(list, L, r).map((q) => { const picks = crossed(list, q.x, q.z, q.a, L, r).filter((o) => o.k), res = skewer(seats, picks, rule); return { ...q, n: picks.length, res, v: value(res) - base, kinds: new Set(picks.map((p) => p.k)).size }; }).sort((a, b) => b.v - a.v);
}

/**
 * 摆一盘。o: { rnd, n 几只, w, d 半宽半深, r 圆盘半径, L 剑长, seats, rule, bag: [[种, 权重]...], fixed 已经占了位子的 [{x,z,r}], tries }
 * 返回 { list: [{ x, z, k }], best, long 压得最多的那条, def 默认线, easy 最长的线是不是就是最好的 }
 */
export function deal(o) {
  const { rnd, n, w, d, r, L, seats, rule = RULE, bag, fixed = [], tries = 14, rr = r, hues = 4 } = o; let top = null; // rr 线认多宽（鲨齿比圆盘宽）；hues 最多几种颜色
  for (let t = 0; t < tries; t++) {
    const list = scatter(rnd, n, w, d, r, fixed, o.shape); if (list.length < n - 1) continue; paint(rnd, list, bag, hues);
    const all = rate(list, L, rr, seats, rule); if (!all.length) continue;
    const best = all[0], most = Math.max(...all.map((q) => q.n)), longs = all.filter((q) => q.n === most), long = longs[0], more = rate(list, L * 1.12, rr, seats, rule)[0];
    // 好盘：最长的线明显不如最好的线；好线不止一条，走的路子还不一样；剑再长一点点就能多拿
    let s = Math.min(1.5, (best.v - longs.reduce((m, q) => m + q.v, 0) / longs.length) * 0.5) + (most > best.n ? 1.2 : 0);
    const ways = new Set(); for (const q of all) if (q.v >= best.v * 0.72) ways.add(q.res.diff.map((e) => e.k).sort().join()); s += Math.min(3, ways.size - 1) * 0.6;
    if (more.v > best.v + 0.4) s += 0.7; s -= Math.max(0, 3 - best.n) * 1.6; if (most > 5) s -= (most - 5) * 1.1;
    s += rnd() * 0.6;
    if (!top || s > top.s) top = { s, list, all, best, long };
  }
  const { list, all, best, long } = top, mid = all.filter((q) => q.n >= 2 && q.v < best.v - 0.1 && q.v > 0);
  return { list, best, long, def: mid[Math.floor(mid.length * 0.3)] ?? best, easy: best.n >= long.n, all };
}
/** 撒点：互相隔开，别贴边 */
function scatter(rnd, n, w, d, r, fixed, shape) {
  const L = [], gapMin = r * 2.3; if (shape) return shape.map(([x, z, k]) => ({ x: x * w, z: z * d, k, set: true }));
  for (let i = 0, t = 0; i < n && t < 220; t++) { const x = (rnd() * 2 - 1) * w, z = (rnd() * 2 - 1) * d; if (L.some((o) => Math.hypot(o.x - x, o.z - z) < gapMin) || fixed.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r * 1.25)) continue; L.push({ x, z, k: null }); i++; }
  return L;
}
/** 上色：手里有的那几种里挑一两种来几只，再混进当地的和外来的。最多四种 */
function paint(rnd, list, bag, hues) {
  const ks = []; const pull = (B) => { let s = 0; for (const q of B) s += q[1]; let v = rnd() * s; for (const q of B) if ((v -= q[1]) <= 0) return q[0]; return B.at(-1)?.[0]; };
  let B = bag.slice(); const want = hues - (rnd() < 0.45 ? 1 : 0); while (ks.length < want && B.length) { const k = pull(B); ks.push(k); B = B.filter((q) => q[0] !== k); }
  const w = ks.map((_, i) => 1 / (1 + i * 0.28)); for (const o of list) if (!o.k) o.k = pull(ks.map((k, i) => [k, w[i]]));
}
