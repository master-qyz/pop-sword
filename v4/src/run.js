// 远征：六座岛接着走，岛是现抽的。每捅穿一扇门，剑尖断四格在里头，靠手那截连着串好的怪带去下一座。最后一扇门要一串怪，一出发就写明。
import { parse, step, sword, riders, KL, HEAD, DX, DY } from './rules.js';
/** 每一座：哪种岛、门要几格（0 是什么剑都行） */
export const PLAN = [['草', 7], ['碎', 0], ['架', 8], ['碎', 0], ['草', 10], ['阵', 12]], START = 3, COST = 4, KEEP = 3;
const NAME = { 草: '割草', 碎: '碎岛', 架: '被围', 阵: '最后一扇门' };
export const nameOf = (t) => NAME[t];
/** 门一开，剑断成多长 */
export const after = (L) => Math.max(KEEP, L - COST);
export const HASH = (s) => { let a = 17, b = 91; for (let i = 0; i < s.length; i++) { const v = s[i]; a = (Math.imul(a, 31) + v + 1) | 0; b = (Math.imul(b ^ (v + 7), 0x01000193)) | 0; } return (a >>> 0) * 1048576 + ((b >>> 0) & 0xfffff); };
/** 池子里存的是没有门的岛，门现摆：离岸远近正好要那么长 */
export function build(it, L, st = '', need = 0, rest = {}) {
  const rows = need ? it.r.map((r, y) => { const x = it.x + need - 1, s = r.padEnd(x + 1, ' '); return y === it.y ? s.slice(0, x) + 'D' + s.slice(x + 1) : s; }) : it.r;
  return { rows, d: it.d ?? 1, L, st: st.replace(/-+$/, ''), shake: 1, thr: 1, ...(need ? { min: need, face: 1 } : { any: 1 }), ...rest };
}
const UP = { 8: '2', 2: '8', I: 'K', K: 'I', '^': 'v', v: '^' };
/** 上下翻过来，就是另一座岛 */
export const flip = (it) => { const h = it.r.length; return { ...it, r: [...it.r].reverse().map((r) => [...r].map((c) => UP[c] ?? c).join('')), ...(it.y !== undefined ? { y: h - 1 - it.y } : {}), ...(it.d === 0 || it.d === 2 ? { d: 2 - it.d } : {}) }; };
const LEFT = {}; for (const c of ['8624', 'ILKJ', '^>v<']) for (let i = 0; i < 4; i++) LEFT[c[i]] = c[(i + 3) & 3];
/** 整座岛往左转九十度：竖着拿的屏上，门本来在右边，转完就在上头。规则四面都一样 */
const lone = (g) => { const y = g.findIndex((r) => r.includes('D')); if (y < 0) return false; const x = g[y].indexOf('D'); return ![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => '.sSigr8624ILKJo^>v<@'.includes(g[y + b]?.[x + a] ?? ' ') && (g[y + b]?.[x + a] ?? ' ') !== ' '); };
export function turn(def) { const W = Math.max(...def.rows.map((r) => r.length)), g = def.rows.map((r) => r.padEnd(W, ' ')); return { ...def, rows: Array.from({ length: W }, (_, j) => g.map((r) => { const c = r[W - 1 - j]; return LEFT[c] ?? c; }).join('')), d: (def.d + 3) & 3, ...(def.face !== undefined || lone(g) ? { face: ((def.face ?? 1) + 3) & 3 } : {}), ...(def.way ? { way: [...def.way].map((a) => left(+a)).join('') } : {}) }; }
export const left = (a) => (a < 4 ? (a + 3) & 3 : a);
/** 起手摆不摆得下：剑身底下不能有石头和怪 */
export function fitsIn(def) { const g = def.rows; let x = -1, y = -1; g.forEach((r, j) => { const i = r.indexOf('@'); if (i >= 0) { x = i; y = j; } }); for (let k = 1; k <= def.L; k++) { const c = g[y + DY[def.d] * k]?.[x + DX[def.d] * k] ?? ' '; if (c !== '.' && c !== ' ' && c !== '~') return false; } return true; }
/** 从靠手往外，对上了几只，后头又多出几只 */
export const match = (r, key) => { let m = 0; while (m < r.length && r[m] === key[m]) m++; return [m, r.length - m]; };
/**
 * 过得去吗：过得去就给出一条走法。没有醒着的就翻到底，有醒着的往前搜二十来步。
 * 要串对一串怪的分两截搜：先一只一只串齐（只看离要的那只还有多远），再去长剑、对门。混在一起搜，光顾着砍了，串不上。
 */
export function* search(def, from = null, wid = 60, dep = 26, cap = 5000) {
  const lv = parse(def), D = lv.door, s0 = from ?? lv.start, key = lv.last, up = def.face === 0, acts = def.st || key ? [0, 1, 2, 3, 5, 4] : [0, 1, 2, 3, 5], back = (nd, a) => { const p = [a]; for (let q = nd; q[1]; q = q[1]) p.push(q[2]); return p.reverse(); };
  if (!lv.live && !key) { const S = [[s0, null, -1]], seen = new Set([HASH(s0)]); for (let i = 0; i < S.length && S.length < cap; i++) { if (i % 300 === 299) yield; for (const a of acts) { const n = step(lv, S[i][0], a); if (!n || !n[12]) continue; if (n[14]) return back(S[i], a); const h = HASH(n); if (!seen.has(h)) { seen.add(h); S.push([n, S[i], a]); } } } if (S.length < cap) return null; }
  const pos = (n) => { const x = n[0] % lv.w; return [x, (n[0] / lv.w) | 0]; }; let F = [[s0, null, -1, 0]];
  if (key) for (let need = match(riders(s0), key)[0]; ; need++) { // 先把上头多的甩掉，再串下一只
    const full = need >= key.length, good = (n) => { const [m, bad] = match(riders(n), key); return !bad && m >= Math.min(need + (full ? 0 : 1), key.length); }; if (full && good(F[0][0])) break; const hit = [], seen = new Set(F.map((q) => HASH(q[0]))); let first = 0;
    for (let d = 1; d <= 20 && F.length && hit.length < 24 && !(first && d > first + 2); d++) { yield; const N = []; for (const nd of F) for (const a of acts) { const n = step(lv, nd[0], a); if (!n || !n[12] || n[14]) continue; const h = HASH(n); if (seen.has(h)) continue; seen.add(h); if (good(n)) { hit.push([n, nd, a, n[2]]); first ||= d; continue; } const [m, bad] = match(riders(n), key), [x, y] = pos(n); let far = 14; if (!bad && m < key.length) { const c = KL.indexOf(key[m]), tx = x + DX[n[1]] * n[2], ty = y + DY[n[1]] * n[2]; for (let o = HEAD + 1, i = 0; o < n.length; o += 2, i++) if ((n[o] & 15) === c) far = Math.min(far, Math.abs((i % lv.w) - tx) + Math.abs(((i / lv.w) | 0) - ty)); } N.push([n, nd, a, -far * 6 - bad * 40 - Math.max(0, need - m) * 60 - n[2] * 2]); } N.sort((p, q) => q[3] - p[3]); F = N.slice(0, wid); }
    if (!hit.length) return null; F = hit; if (full) break; if (need + 1 >= key.length) break; }
  const seen = new Set(F.map((q) => HASH(q[0])));
  for (let d = 0; d < dep && F.length; d++) { if (d) yield; const N = []; for (const nd of F) for (const a of acts) { const n = step(lv, nd[0], a); if (!n || !n[12]) continue; if (n[14]) return back(nd, a); const h = HASH(n); if (seen.has(h)) continue; seen.add(h); if (key) { const [m, bad] = match(riders(n), key); if (m < key.length || bad > 1) continue; } const [x, y] = pos(n), gap = up ? y - D[1] - n[2] - 1 : D[0] - n[2] - 1 - x, side = up ? Math.abs(x - D[0]) : Math.abs(y - D[1]), ok = n[2] >= lv.min; N.push([n, nd, a, Math.min(n[2], (lv.min || 99) + 1) * 10 - (key ? (n[3] > key.length ? 40 : 0) : n[3] * 2) - (side + (n[1] === (up ? 0 : 1) ? 0 : 2) + Math.abs(gap) * 0.7) * (ok ? 2 : 0.2 + d * 0.05)]); }
    N.sort((p, q) => q[3] - p[3]); F = N.slice(0, wid); } return null;
}
/** 一口气搜完 */
export const drain = (g) => { let r; do r = g.next(); while (!r.done); return r.value; };
export const wayOut = (...a) => drain(search(...a));
/** 趁开门的动画在演，一小口一小口地搜，不卡画面 */
export const pump = async (g, ms = 6) => { for (;;) { const t = performance.now(); let r; do { r = g.next(); if (r.done) return r.value; } while (performance.now() - t < ms); await new Promise((f) => setTimeout(f, 9)); } };
/** 在图上找空地撒几样东西：脚边一圈和剑底下不撒。剑这么长，得有地方站着直直走过去串它，所以挑够得着的方向最多的那几格 */
export function salt(def, what, R) {
  const g = def.rows.map((r) => [...r]); let hx = 0, hy = 0; g.forEach((r, y) => r.forEach((c, x) => { if (c === '@') [hx, hy] = [x, y]; }));
  for (const k of what) { const L = []; g.forEach((r, y) => r.forEach((q, x) => { const ax = (x - hx) * DX[def.d] + (y - hy) * DY[def.d], side = Math.abs((x - hx) * DY[def.d]) + Math.abs((y - hy) * DX[def.d]); if (q === '.' && Math.max(Math.abs(x - hx), Math.abs(y - hy)) > 1 && !(side === 0 && ax > 0 && ax <= def.L + 2)) L.push([x, y]); })); if (!L.length) return null; const at = (x, y) => g[y]?.[x] ?? ' ', ways = ([x, y]) => { let n = 0; for (let q = 0; q < 4; q++) for (const l of [def.L, def.L + 2, def.L + 4]) { let ok = at(x - DX[q] * l, y - DY[q] * l) === '.' && at(x - DX[q] * (l + 1), y - DY[q] * (l + 1)) === '.'; for (let i = 1; ok && i < l; i++) ok = !'#T'.includes(at(x - DX[q] * i, y - DY[q] * i)); if (ok) n++; } return n; }; const W = L.map((p) => [ways(p) + R() * 1.5, p]).sort((p, q) => q[0] - p[0]), [x, y] = W[(R() * Math.max(1, W.length * 0.15)) | 0][1]; g[y][x] = k === 'r' ? '8624'[(R() * 4) | 0] : k === 'f' ? 'ILKJ'[(R() * 4) | 0] : k; }
  return { ...def, rows: g.map((r) => r.join('')) };
}
export { sword };
