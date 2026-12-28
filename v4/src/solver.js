// 求教：从眼下这个局面往下搜最短的路。搜不到就是走死了，再往回找最近一个还有救的地方。
import { step, info, mobs, sword, fits, lockOf, fistZone, rushed, terr, T, DX, DY } from './rules.js';
const K = (s) => String.fromCharCode.apply(null, s);
export function solve(lv, from, cap = 90000) {
  const S = [from], P = [-1], A = [-1], seen = new Set([K(from)]);
  for (let i = 0; i < S.length && S.length < cap; i++) for (let a = 0; a < 6; a++) { const n = step(lv, S[i], a); if (!n || !n[12]) continue; if (n[14]) { const path = [a]; for (let j = i; j > 0; j = P[j]) path.push(A[j]); return { ok: true, path: path.reverse() }; } const k = K(n); if (!seen.has(k)) { seen.add(k); S.push(n); P.push(i); A.push(a); } }
  return { ok: false, big: S.length >= cap };
}
const LET = '-sigrvfo', KIND = { i: '冰墩', g: '鬼', r: '野猪', v: '火舌', f: '弹簧蛙', o: '吸盘', s: '果冻' }, low = (c) => ('6248'.includes(c) ? 'r' : 'IJKL'.includes(c) ? 'f' : '^>v<'.includes(c) ? 'v' : c);
/** 不用搜就看得出来的死法，顺便说清为什么。看不出来返回空 */
export function why(lv, s) {
  let free = false; for (let a = 0; a < 6 && !free; a++) free = !!step(lv, s, a); if (!free) return '四面都走不动了'; if (lv.boss) return '';
  const M = mobs(lv, s).filter((m) => m.kind !== 8), cut = M.filter((m) => m.kind !== 3).length, old = mobs(lv, s).some((m) => m.kind === 8) ? lv.old?.L ?? 3 : 0;
  if (lv.big && cut < lv.big) return `只剩 ${cut} 只，不够一下割 ${lv.big} 只了`; const need = lv.key ? lv.key.length : lv.min; if (need && s[2] + cut + old < need) return `剑还差 ${need - s[2]} 格，剩下的全砍了也不够`;
  const want = lv.last ?? (lv.key ? [...lv.key].filter((c) => c !== '-').map(low).join('') : ''); if (want && !old) { const n = {}; for (const c of want) n[c] = (n[c] ?? 0) + 1; for (let k = 0; k < 8; k++) if (s[4 + k]) n[LET[s[4 + k] & 15]]--; for (const m of M) n[LET[m.kind]]--; for (const c of want) if (n[c] > 0) return `门要的${KIND[c]}没了`; } return '';
}
/** 走死了没有。每帧只搜几毫秒，不卡画面。返回 'ok'、'dead'、'big'（搜不完，不敢说），还没搜完返回 null。死了的话 why 里是原因 */
export class Probe {
  constructor(lv, from, cap = 60000) { this.lv = lv; this.S = [from]; this.seen = new Set([K(from)]); this.i = 0; this.cap = cap; this.why = why(lv, from); }
  run(ms) {
    const { lv, S } = this, t0 = performance.now(); if (this.why) return 'dead'; if (lv.boss || lv.last || (lv.live && lv.min)) return 'big'; // 有长度门又会动的、要串对怪的，局面太多翻不完，只看上头那几条
    for (; this.i < S.length; this.i++) { if (S.length > this.cap) return 'big'; if ((this.i & 15) === 0 && this.i && performance.now() - t0 > ms) return null; this.one(this.i); if (this.won) return 'ok'; } this.why = lv.any ? '没有能带你过去的了' : ''; return 'dead';
  }
  one(i) { const { lv, S, seen } = this, s = S[i]; if (!s) return; for (let a = 0; a < 6; a++) { const n = step(lv, s, a); if (!n || !n[12]) continue; if (n[14]) { this.won = true; return; } const k = K(n); if (!seen.has(k)) { seen.add(k); S.push(n); } } }
}
/** 往回数几步才有救（past 从旧到新） */
export function rescue(lv, past) { let lo = 0, hi = past.length - 1, best = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (solve(lv, past[m]).ok) { best = m; lo = m + 1; } else hi = m - 1; } return best < 0 ? -1 : past.length - best; }

/**
 * 会动的房间翻不完局面，改成往前看几步，挑看着最好的走。给求教用，也给检查脚本当陪练。
 * 局面好不好：剑还剩几节、锁开了几把、剑够不够长、串得对不对、离门那条线多远、是不是站在要挨砸的格子里。
 */
export function value(lv, s) {
  if (!s[12]) return -1e6; if (s[14]) return 1e6; const q = info(lv, s), D = lv.door, ok = fits(lv, s); let v = s[16] * 4000 + (s[2] < 2 ? -260 : 0); const goal = () => { let m = 99; for (let d = 0; d < 4; d++) { const x = D[0] - DX[d] * (s[2] + 1), y = D[1] - DY[d] * (s[2] + 1), t = terr(lv, s, x, y); if (t !== T.land && t !== T.ice) continue; m = Math.min(m, Math.abs(q.x - x) + Math.abs(q.y - y) + (q.d === d ? 0 : 2)); } return m; };
  if (lv.boss) { const k = lockOf(lv, s), want = k.replace(/-/g, ''), have = sword(s).replace(/-/g, ''); let n = 0; while (n < have.length && have[n] === want[n]) n++; v += n * 160 - (have.length - n) * 420 + Math.min(s[2], k.length) * 60 - Math.max(0, s[2] - 6) * 160; if (ok) v += 500 - (rushed(lv, s) ? Math.abs(q.x - D[0]) + (q.d === 0 ? 0 : 2) : goal()) * 12; else { let m = 99; for (const b of mobs(lv, s)) { const c = '-sigrfjo'[b.kind], w = '6248'.includes(want[n] ?? '?') ? 'r' : want[n]; if (!w || c === w) m = Math.min(m, Math.abs(b.x - q.x) + Math.abs(b.y - q.y)); } if (rushed(lv, s) && !have.length) { let g = 60; for (const b of mobs(lv, s)) if (b.kind === 4) { if (b.mode) { g = Math.min(g, 40); continue; } const x = b.x - DX[b.face] * (s[2] + 1), y = b.y - DY[b.face] * (s[2] + 1), t = terr(lv, s, x, y); if (t !== T.land) { g = Math.min(g, 45); continue; } g = Math.min(g, Math.abs(q.x - x) + Math.abs(q.y - y) + (q.d === b.face ? 0 : 2)); } v -= g * 9; } else v -= m * 5; } for (const [X, Y] of fistZone(lv, s)) if (X === q.x && Y === q.y) v -= s[18] === 2 ? 200 : 30; return v; }
  v += Math.min(s[2], lv.min || 99) * 60 - s[3] * 25; if (ok) return v + 400 - goal() * 12; let m = 99; for (const b of mobs(lv, s)) m = Math.min(m, Math.abs(b.x - q.x) + Math.abs(b.y - q.y)); return v - m * 4;
}
const LK = (s) => { let h = 0; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s[i]) | 0; return h; };
export function advise(lv, from, dep = 9, wid = 44) {
  let B = [[from, -1]], best = -1, bv = -1e9; for (let k = 0; k < dep; k++) { const N = [], seen = new Set(); for (const [q, f] of B) for (let a = 0; a < 6; a++) { if (a === 4 || (a === 5 && !lv.shake)) continue; const n = step(lv, q, a); if (!n || !n[12]) continue; const h = LK(n); if (seen.has(h)) continue; seen.add(h); N.push([n, f < 0 ? a : f, value(lv, n)]); } if (!N.length) break; N.sort((p, q) => q[2] - p[2]); B = N.slice(0, wid); if (B[0][2] - k * 3 > bv) { bv = B[0][2] - k * 3; best = B[0][1]; } } return best;
}
