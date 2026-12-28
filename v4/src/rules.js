// 规则。纯函数，不碰画面：游戏、求解器、出题器用的是同一份。
//
// 剑是勇者面前的一排格子，从靠手那头数第 1、2、3……格。
//   往前走：剑尖把前头那只活着串上，滑到靠手那头（先串的在里，后串的在外）。脸朝哪不变，从此跟着剑转。
//   往两边：原地转身，剑扫过四分之一圈。空着的格子是刃，扫到怪就砍倒，剑当场长一格，所以同一扫越扫越远。
//   往后走：倒退，不转身。
// 串着怪的那格是钝的，扫过去砍不着谁。
// 抖：从靠手到剑尖，串着的一只接一只，把自己在地上那一手使一遍，朝它的脸使。它一动，整串连人一起动。抖完人得落在地上。
// 石头卡剑：扫的路上碰到一块，整个转身就不成。桩子上画着一把剑：手里的剑跟画的一样，才捅得穿。
// 你走一步，它们走一步。
// 有的岛没有门，要「一下割够几只」（big）：一抖或者一拐里砍倒这么多，剑就自己窜出去扎住下一座岛。一只一只啃，剩下的就不够一下割了。
// 远征最后一扇门（last）：剑上从靠手往外串着谁、谁先谁后都得对，脸朝哪不管，还得够长。
// 上一趟倒下的剑（old）插在岛上：剑尖碰着它，就整截接到剑上。砍不动它，也踩不上去。
// 插剑（学会以后）：剑搁在地上不动，剑尖那格得着地。人空着手走，空着的剑身能踩，沟也过得去。抓哪头拔哪头：从剑尖那头拔起来，整串里外颠倒，脸也全朝反了。
export const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0], MAXL = 24, CAP = 8;
export const T = { land: 0, void: 1, water: 2, ice: 3, rock: 4, door: 5, wood: 6 };
export const M = { jelly: 1, ice: 2, ghost: 3, boar: 4, fire: 5, frog: 6, limp: 7, old: 8 };
export const NAME = ['', 'jelly', 'ice', 'ghost', 'boar', 'fire', 'frog', 'limp', 'old'], CH = '-sig...oW';
// 有脸的三种，在剑上朝哪边：外、右、里、左（都按剑尖朝右画）。野猪 6248，火舌 >v<^，弹簧蛙 LKJI
const FC = { 4: '6248', 5: '>v<^', 6: 'LKJI' }, KF = {}; for (const k in FC) [...FC[k]].forEach((c, i) => { KF[c] = +k | (i << 4); }); [...CH].forEach((c, i) => { if (c !== '.' && c !== '-') KF[c] = i; });
export const chOf = (v) => FC[v & 15]?.[(v >> 4) & 3] ?? CH[v & 15];
export const faced = (k) => k in FC;
export const HEAD = 20; const FROM = { '.': 0, ' ': 1, '~': 2, _: 3, '#': 4, D: 5, T: 6 }, MF = { s: [1, 0], S: [1, 1], i: [2, 0], g: [3, 0], r: [4, 1], '^': [5, 0], '>': [5, 0, 1], v: [5, 0, 2], '<': [5, 0, 3], 8: [4, 0], 6: [4, 0, 1], 2: [4, 0, 2], 4: [4, 0, 3], I: [6, 0], L: [6, 0, 1], K: [6, 0, 2], J: [6, 0, 3], o: [7, 0], W: [8, 0] };
// 四分之一圈里的格子：[朝原方向几格, 朝新方向几格, 第几圈, 角度]，按扫到的先后排
export const SWEEP = []; for (let i = 0; i <= MAXL; i++) for (let j = 1; j <= MAXL; j++) { const r = Math.round(Math.hypot(i, j)); if (r <= MAXL) SWEEP.push([i, j, r, Math.atan2(j, i)]); } SWEEP.sort((a, b) => a[3] - b[3] || a[2] - b[2]);
SWEEP.forEach((c, i) => c.push(i)); const SW = Array.from({ length: MAXL + 1 }, (_, n) => SWEEP.filter((c) => c[2] <= n)); // 第 n 张表只有够得着的格子，没砍着谁就不用扫全表

/** 关卡：rows 字符画；d 起手朝向；L 起手剑长；key 锁孔（'si--' 从靠手往外数，- 是空刃）或 min 至少多长；thr 能不能甩 */
export function parse(def) {
  const rows = def.rows, h = rows.length, w = Math.max(...rows.map((r) => r.length)), s = new Uint16Array(HEAD + w * h * 2); let door = null;
  s[1] = def.d ?? 0; s[2] = def.L ?? 1; s[12] = 1; for (const c of def.st ?? '') s[4 + s[3]++] = KF[c] ?? 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = rows[y][x] ?? ' ', i = y * w + x, o = HEAD + i * 2; if (c === '@') s[0] = i; else if (MF[c]) s[o + 1] = MF[c][0] | (MF[c][1] << 6) | ((MF[c][2] ?? 0) << 4); else s[o] = FROM[c]; if (c === 'D') door = [x, y]; }
  if (def.boss) s[15] = 1; for (const [x, y] of def.float ?? []) s[HEAD + (y * w + x) * 2 + 1] = 1; // 悬在半空的碎块
  return { w, h, start: s, boss: def.boss ?? null, clear: !!def.clear, key: def.key ?? null, min: def.min ?? 0, thr: !!def.thr, plant: !!def.plant, shake: !!def.shake, any: !!def.any, last: def.last ?? null, old: def.old ?? null, big: def.big ?? 0, fire: rows.some((r) => /[\^>v<]/.test(r)), live: !!def.boss || rows.some((r) => /[Sr]/.test(r)), door, def };
}
export const sword = (s) => { let r = ''; for (let k = 0; k < s[2]; k++) r += k < s[3] ? chOf(s[4 + k]) : '-'; return r; };
/** 串着谁，从靠手往外，不管脸朝哪：s 果冻 i 冰墩 g 鬼 r 野猪 v 火舌 f 弹簧蛙 o 吸盘 */
export const KL = '-sigrvfo', riders = (s) => { let r = ''; for (let k = 0; k < s[3]; k++) if (s[4 + k]) r += KL[s[4 + k] & 15]; return r; };
export const lockOf = (lv, s) => (lv.boss ? lv.boss.keys[s[16]] : lv.key);
/** 剑对不对得上锁孔。普通门要一格不差；门神的锁：串着的要一样，长了没关系 */
export const fits = (lv, s) => { if (lv.big) return false; if (lv.any) return true; if (lv.last) return s[2] >= lv.min && riders(s) === lv.last; if (lv.boss) { const k = lockOf(lv, s); return !!k && sword(s).replace(/-/g, '') === k.replace(/-/g, '') && s[2] >= k.length; } return lv.key ? sword(s) === lv.key : s[2] >= lv.min; };
/** 门神最后一把锁：走着捅不动，得冲着捅 */
export const rushed = (lv, s) => !!lv.boss?.rush && s[16] === lv.boss.keys.length - 1;
export const terr = (lv, s, x, y) => (x < 0 || y < 0 || x >= lv.w || y >= lv.h ? T.void : s[HEAD + (y * lv.w + x) * 2]);
export const mob = (lv, s, x, y) => (x < 0 || y < 0 || x >= lv.w || y >= lv.h ? 0 : s[HEAD + (y * lv.w + x) * 2 + 1]);
const kind = (m) => m & 15, face = (m) => (m >> 4) & 3, mode = (m) => m >> 6; // 怪一个字节：低 4 位是谁，再 2 位朝向，再 2 位状态（0 睡着 1 醒着 2 蓄势）
/** 剑在哪儿、朝哪边：平时在手里，插下去就留在原地 */
const held = (lv, s) => !lv.plant || !s[17];
const at = (lv, s) => (held(lv, s) ? [s[0] % lv.w, (s[0] / lv.w) | 0, s[1]] : [s[18] % lv.w, (s[18] / lv.w) | 0, s[19]]);
const wall = (t) => t === T.rock || t === T.door || t === T.wood, floor = (t) => t === T.land || t === T.ice;

/**
 * 走一步。a：0 上 1 右 2 下 3 左 4 甩。成了返回新局面（字节串）；走不了返回 null；ev 收下发生的事，画面照着演。
 * 开了门：返回的局面 s[14] = 1。剑就是命：挨一下，剑尖断一节，断光了 s[12] = 0。
 */
let HITS = 0; // 这一步里自己砍倒了几只
/** 上一步砍倒几只（给求解器看） */
export const hits = () => HITS;
export function step(lv, s0, a, ev = null) {
  HITS = 0;
  const { w } = lv, x = s0[0] % w, y = (s0[0] / w) | 0, d = s0[1], L = s0[2], n = s0[3], s = s0.slice();
  const O = (X, Y) => (X < 0 || Y < 0 || X >= lv.w || Y >= lv.h ? -1 : HEAD + (Y * w + X) * 2), no = (e) => { ev?.push(e); return null; };
  // 剑上第 r 格碰到格子 (X,Y)
  const touch = (r, X, Y, ang) => {
    const o = O(X, Y); if (o < 0) return true; const q = r <= s[3] ? s[3 + r] & 15 : 0, t = s[o], m = s[o + 1], k = kind(m);
    if (wall(t)) return false;
    if (q || !k || k === M.ghost || k === M.old) return true;
    s[o + 1] = 0; HITS++; if (s[2] < MAXL) s[2]++; ev?.push({ k: 'cut', x: X, y: Y, m: k, r, ang, L: s[2] }); return true;
  };
  if (lv.plant && !held(lv, s)) { // 空着手
    const [px, py, pd] = at(lv, s); if (a === 4) { const tip = x === px + DX[pd] * (L + 1) && y === py + DY[pd] * (L + 1); if (!tip && (x !== px || y !== py)) return no({ k: 'empty' }); s[17] = s[18] = s[19] = 0; s[1] = pd; if (tip) { s[1] = (pd + 2) & 3; const v = Array.from({ length: L }, (_, k) => (k < CAP ? s[4 + k] : 0)).reverse(); let top = 0; for (let k = 0; k < L; k++) if (v[k]) top = k + 1; if (top > CAP) return no({ k: 'full' }); for (let k = 0; k < CAP; k++) s[4 + k] = v[k] ? (FC[v[k] & 15] ? (v[k] & 15) | ((((v[k] >> 4) + 2) & 3) << 4) : v[k]) : 0; s[3] = top; } ev?.push({ k: 'pull', tip }); return after(lv, s, ev, no); }
    const nx = x + DX[a], ny = y + DY[a], b = bladeAt(lv, s, nx, ny), t = terr(lv, s, nx, ny); if (b ? b <= n && s[3 + b] : !floor(t) || mob(lv, s, nx, ny)) return no({ k: 'stop', x: nx, y: ny }); if (nx < 0 || ny < 0 || nx >= w || ny >= lv.h || wall(t)) return no({ k: 'stop' }); s[0] = ny * w + nx; s[1] = a; ev?.push({ k: 'walk', fx: x, fy: y, x: nx, y: ny, fw: true, bare: true }); return after(lv, s, ev, no);
  }
  if (a === 4 && lv.plant) { const X = x + DX[d] * L, Y = y + DY[d] * L; if (!floor(terr(lv, s, X, Y))) return no({ k: 'loose', x: X, y: Y }); s[17] = 1; s[18] = s[0]; s[19] = d; ev?.push({ k: 'plant' }); return after(lv, s, ev, no); }
  if (a === 5) return lv.shake && held(lv, s) && n ? shake(lv, s, ev, no) : no({ k: 'empty' });
  if (a === 4) {
    if (!lv.thr || !n) return no({ k: 'empty' }); const c = s[3 + n]; let X = x + DX[d] * n, Y = y + DY[d] * n, to = null, hit = 0;
    for (let k = n + 1; k < 40; k++) { const nx = x + DX[d] * k, ny = y + DY[d] * k, t = terr(lv, s, nx, ny), m = mob(lv, s, nx, ny); if (wall(t) && c !== M.ghost) break; if (m && k > L) { hit = m; X = nx; Y = ny; break; } X = nx; Y = ny; if (k > L && (t === T.void || t === T.water)) break; }
    s[3 + n] = 0; s[3]--; const o = O(X, Y), t = terr(lv, s, X, Y); if (X === x + DX[d] * n && Y === y + DY[d] * n && !hit) { s[3 + n] = c; s[3]++; return no({ k: 'jam', x: X + DX[d], y: Y + DY[d] }); }
    if (hit) s[o + 1] = c | (kind(hit) === c ? 0 : 0); else if (t === T.water) { if (c === M.jelly) s[o] = T.land; else if (c === M.ice) s[o] = T.ice; to = 'plop'; } else if (floor(t)) s[o + 1] = c; else to = 'gone';
    ev?.push({ k: 'throw', m: c, r: n, x: X, y: Y, to, hit: kind(hit) }); return world(lv, s, ev);
  }
  if (a === d || a === ((d + 2) & 3)) {
    const nx = x + DX[a], ny = y + DY[a], fw = a === d, X = nx + DX[d] * L, Y = ny + DY[d] * L; let got = 0, graft = false;
    if (fw) { const t = terr(lv, s, X, Y); // 剑尖往前够到的那一格
      if (t === T.door) { if (!floor(terr(lv, s, nx, ny)) || mob(lv, s, nx, ny)) return no({ k: 'stop' }); if (!fits(lv, s)) return no({ k: 'wrong', x: X, y: Y }); if (rushed(lv, s)) return no({ k: 'soft', x: X, y: Y }); s[0] = ny * w + nx; ev?.push({ k: 'walk', fx: x, fy: y, x: nx, y: ny, fw }, { k: 'open', x: X, y: Y, phase: s[16] }); if (lv.boss && s[16] < lv.boss.keys.length - 1) { s[16]++; s[2] = lv.start[2]; s[3] = 0; s.fill(0, 4, 12); if (s[18] > 2) s[HEAD + (s[17] - 1) * 2] = T.land; s[15] = 1; s[17] = s[18] = 0; return s; } s[14] = 1; return s; }
      if (wall(t)) return no({ k: 'jam', x: X, y: Y }); }
    if (!floor(terr(lv, s, nx, ny)) || mob(lv, s, nx, ny)) return no({ k: 'stop', x: nx, y: ny });
    ev?.push({ k: 'walk', fx: x, fy: y, x: nx, y: ny, fw });
    if (fw && kind(mob(lv, s, X, Y)) === M.old) graft = true; else if (fw && n < L) { const v = mob(lv, s, X, Y), m = kind(v); if (m) { if (n >= CAP) return no({ k: 'full' }); got = FC[m] ? m | (((face(v) - d) & 3) << 4) : m; s[O(X, Y) + 1] = 0; } }
    for (let r = n; r >= 1; r--) if (!touch(r, nx + DX[d] * r, ny + DY[d] * r, 0)) return no({ k: 'jam', x: nx + DX[d] * r, y: ny + DY[d] * r });
    if (got) { s[4 + n] = got; s[3]++; ev?.push({ k: 'skewer', x: X, y: Y, m: got & 15, rel: got >> 4, slot: n + 1 }); }
    if (graft) join(lv, s, X, Y, nx, ny, ev); s[0] = ny * w + nx; return after(lv, s, ev, no);
  }
  ev?.push({ k: 'turn', from: d, to: a });
  for (let tab = SW[L], q = 0; q < tab.length; q++) { const [i, j, r, ang, id] = tab[q]; if (r > s[2]) continue; const X = x + DX[d] * i + DX[a] * j, Y = y + DY[d] * i + DY[a] * j; if (!touch(r, X, Y, ang)) return no({ k: 'jam', x: X, y: Y, r, ang }); if (s[2] > L && tab !== SWEEP) { tab = SWEEP; q = id; } }
  s[1] = a; if (lv.clear && s[2] >= lv.min) { s[14] = 1; return s; } return floor(terr(lv, s, x, y)) ? after(lv, s, ev, no) : null;
}

/** 剑尖碰着上一趟的剑：整截接上，它上头串着的也跟过来。前头顶着石头或者怪，就只接得下那么长。[x, y] 人这会儿在哪 */
function join(lv, s, X, Y, x, y, ev) {
  const L0 = s[2], d = s[1], q = lv.old ?? { L: 3, st: '' }; let n = 0; s[HEAD + (Y * lv.w + X) * 2 + 1] = 0; while (n < q.L && L0 + n < MAXL) { const a = x + DX[d] * (L0 + n + 1), b = y + DY[d] * (L0 + n + 1); if (wall(terr(lv, s, a, b)) || mob(lv, s, a, b)) break; n++; }
  s[2] = L0 + n; for (let i = 0; i < n && L0 + i < CAP; i++) { const c = KF[q.st[i]] ?? 0; if (c) { s[4 + L0 + i] = c; s[3] = L0 + i + 1; } } ev?.push({ k: 'join', x: X, y: Y, L0, L: s[2] });
}
/** 地上的火舌，脸前头那一格：[x, y, 0, 朝向] */
export function flames(lv, s) {
  const { w, h } = lv, r = []; for (let i = 0; i < w * h; i++) { const m = s[HEAD + i * 2 + 1]; if (kind(m) === M.fire) r.push([i % w + DX[face(m)], ((i / w) | 0) + DY[face(m)], 0, face(m)]); }
  return r;
}
/** 一步走完：地上的火舌吐火，再轮到醒着的 */
function after(lv, s, ev, no) {
  if (lv.fire && !burn(lv, s, flames(lv, s), s[0] % lv.w, (s[0] / lv.w) | 0, at(lv, s), ev)) return no({ k: 'hot', x: s[0] % lv.w, y: (s[0] / lv.w) | 0 });
  if (lv.big && HITS >= lv.big) { s[14] = 1; ev?.push({ k: 'big', n: HITS }); return s; }
  return world(lv, s, ev);
}
/** 火烧到这些格子。烧着人返回 false */
function burn(lv, s, F, hx, hy, [sx, sy, sd], ev) {
  if (F.some((f) => f[0] === hx && f[1] === hy)) return false; const G = [], on = (X, Y) => { const k = (X - sx) * DX[sd] + (Y - sy) * DY[sd]; return k >= 1 && k <= s[2] && X === sx + DX[sd] * k && Y === sy + DY[sd] * k ? k : 0; }; for (const [X, Y] of F) { if (X < 0 || Y < 0 || X >= lv.w || Y >= lv.h) continue; const b = on(X, Y); if (b && b <= s[3] && s[3 + b] && (s[3 + b] & 15) !== M.ghost) G.push([0, b, X, Y]); else { const o = HEAD + (Y * lv.w + X) * 2; if (s[o] === T.wood || (s[o + 1] && kind(s[o + 1]) !== M.ghost && kind(s[o + 1]) !== M.old)) G.push([1, o, X, Y]); else if (s[o] === T.ice) G.push([2, o, X, Y]); } }
    for (const [t, o, X, Y] of G) if (t === 0) { ev?.push({ k: 'roast', slot: o, m: s[3 + o] & 15, x: X, y: Y }); s[3 + o] = 0; } else if (t === 1) { ev?.push({ k: 'burn', x: X, y: Y, m: kind(s[o + 1]), ang: 9 }); s[o + 1] = 0; if (s[o] === T.wood) s[o] = T.land; } else { ev?.push({ k: 'melt', x: X, y: Y, ang: 9 }); s[o] = T.water; } while (s[3] && !s[3 + s[3]]) s[3]--; return true;
}
/**
 * 抖。撞上东西就掉个头，下回往反方向使。
 *   果冻 什么也不干；野猪 整串朝它脸冲到撞上东西；弹簧蛙 整串朝它脸跳两格，中间不管有什么；火舌 朝脸喷一口；冰墩 身边四格的水结冰；
 *   吸盘 吸住脚下那格，这一抖里后头的再使劲，整串就绕着它转；鬼 这一抖里后头的再使劲，能穿过石头。
 */
function shake(lv, s, ev, no) {
  const { w } = lv; let hx = s[0] % w, hy = (s[0] / w) | 0, piv = 0, ph = false, did = false; const ter = (x, y) => terr(lv, s, x, y), hard = (t) => t === T.door || (wall(t) && !ph), blunt = (k) => k <= s[3] && s[3 + k] !== 0, foe = (x, y) => { const m = kind(mob(lv, s, x, y)); return m === M.ghost || m === M.old ? 0 : m; };
  const kill = (X, Y, r, ang) => { const o = HEAD + (Y * w + X) * 2, m = kind(s[o + 1]); s[o + 1] = 0; HITS++; if (s[2] < MAXL) s[2]++; ev?.push({ k: 'cut', x: X, y: Y, m, r, ang, L: s[2] }); };
  // 整串落到新地方以后：刃底下压着的全砍掉，长出来的那截接着砍，顶到石头就不长了
  const reap = (L0) => { const d = s[1]; for (let k = 1; k <= s[2]; k++) { const X = hx + DX[d] * k, Y = hy + DY[d] * k; if (k > L0 && hard(ter(X, Y))) { s[2] = k - 1; ev?.push({ k: 'cap', L: s[2] }); break; } if (foe(X, Y) && !blunt(k)) kill(X, Y, k, 0); } };
  const clear = (nx, ny, d) => { if (hard(ter(nx, ny)) || mob(lv, s, nx, ny)) return false; for (let k = 1; k <= s[2]; k++) { const X = nx + DX[d] * k, Y = ny + DY[d] * k; if (hard(ter(X, Y)) || (foe(X, Y) && blunt(k))) return false; } return true; };
  const shift = (v, how) => { // 平着挪一格
    const d = s[1], nx = hx + DX[v], ny = hy + DY[v], L0 = s[2]; if (hard(ter(nx, ny)) || mob(lv, s, nx, ny)) return false;
    if (v === d) { const X = nx + DX[d] * L0, Y = ny + DY[d] * L0, t = ter(X, Y); if (t === T.door) { if (!fits(lv, s) || (lv.boss && !rushed(lv, s))) return false; hx = nx; hy = ny; ev?.push({ k: 'mv', x: hx, y: hy, v, how }, { k: 'open', x: X, y: Y, phase: 0 }); s[14] = 1; return false; } if (hard(t)) return false; const m = mob(lv, s, X, Y); if (m && kind(m) !== M.old && (s[3] >= L0 || s[3] >= CAP)) return false; hx = nx; hy = ny; ev?.push({ k: 'mv', x: hx, y: hy, v, how }); if (kind(m) === M.old) join(lv, s, X, Y, hx, hy, ev); else if (m) { const q = kind(m); s[HEAD + (Y * w + X) * 2 + 1] = 0; s[4 + s[3]] = FC[q] ? q | (((face(m) - d) & 3) << 4) : q; s[3]++; ev?.push({ k: 'skewer', x: X, y: Y, m: q, rel: s[3 + s[3]] >> 4, slot: s[3] }); } return true; }
    if (((v + 2) & 3) !== d && !clear(nx, ny, d)) return false; hx = nx; hy = ny; ev?.push({ k: 'mv', x: hx, y: hy, v, how }); if ((v - d) & 1) reap(L0); return true;
  };
  const spin = (k0, nd) => { // 绕第 k0 格转四分之一圈
    const d = s[1], px = hx + DX[d] * k0, py = hy + DY[d] * k0, bak = s.slice(), e0 = ev?.length ?? 0, h0 = HITS; let ok = true; ev?.push({ k: 'rot', slot: k0, from: d, to: nd, px, py });
    for (const [i, j, r] of SWEEP) if (r <= k0) { const X = px - DX[d] * i - DX[nd] * j, Y = py - DY[d] * i - DY[nd] * j; if (hard(ter(X, Y)) || foe(X, Y)) { ok = false; break; } }
    if (ok) for (const [i, j, r, ang] of SWEEP) if (r <= s[2] - k0) { const X = px + DX[d] * i + DX[nd] * j, Y = py + DY[d] * i + DY[nd] * j; if (hard(ter(X, Y))) { ok = false; break; } if (foe(X, Y)) { if (blunt(k0 + r)) { ok = false; break; } kill(X, Y, k0 + r, ang); } }
    if (!ok) { s.set(bak); HITS = h0; if (ev) ev.length = e0; return false; } hx = px - DX[nd] * k0; hy = py - DY[nd] * k0; s[1] = nd; return true;
  };
  ev?.push({ k: 'shake' });
  for (let k = 1; k <= s[3] && !s[14]; k++) {
    const c = s[3 + k], m = c & 15, d = s[1], v = (d + (c >> 4)) & 3, X = hx + DX[d] * k, Y = hy + DY[d] * k; if (!m) continue; ev?.push({ k: 'act', slot: k, m, v }); if (m === M.boar || m === M.frog || m === M.fire) did = true; const turn = () => { s[3 + k] = m | ((((s[3 + k] >> 4) + 2) & 3) << 4); ev?.push({ k: 'about', slot: k }); };
    if (m === M.ice) { for (const [a, b] of [[0, 0], [0, -1], [1, 0], [0, 1], [-1, 0]]) if (ter(X + a, Y + b) === T.water) { s[HEAD + ((Y + b) * w + X + a) * 2] = T.ice; did = true; ev?.push({ k: 'freeze', x: X + a, y: Y + b, ang: 0 }); } }
    else if (m === M.ghost) ph = true; else if (m === M.limp) { if (floor(ter(X, Y))) piv = k; else ev?.push({ k: 'miss', slot: k }); }
    else if (m === M.fire) { if (!burn(lv, s, [[X + DX[v], Y + DY[v]]], hx, hy, [hx, hy, d], ev)) return no({ k: 'hot', x: hx, y: hy }); }
    else if (m === M.boar) { let n = 0; if (piv && piv !== k) { if ((v - d) & 1) { const sg = ((k > piv ? v : v + 2) - d) & 3; while (n < 4 && spin(piv, (s[1] + sg) & 3)) n++; } if (n < 4) turn(); } else { const away = () => hx < -5 || hy < -5 || hx > w + 4 || hy > lv.h + 4; while (!away() && !s[14] && shift(v, 'run')) n++; if (!away() && !s[14]) turn(); } if (!n && !s[14]) ev?.push({ k: 'bonk', v }); }
    else if (m === M.frog) { let ok = false; const L0 = s[2]; if (piv && piv !== k) { if ((v - d) & 1) { const nx = hx + DX[d] * piv * 2, ny = hy + DY[d] * piv * 2, nd = (d + 2) & 3; if (clear(nx, ny, nd)) { ok = true; hx = nx; hy = ny; s[1] = nd; ev?.push({ k: 'over', slot: piv, x: hx, y: hy, from: d, to: nd }); reap(L0); } } } else if (clear(hx + DX[v] * 2, hy + DY[v] * 2, d)) { ok = true; hx += DX[v] * 2; hy += DY[v] * 2; ev?.push({ k: 'mv', x: hx, y: hy, v, how: 'hop' }); reap(L0); } if (!ok) { turn(); ev?.push({ k: 'bonk', v }); } }
  }
  if (!did) return no({ k: 'idle' }); if (hx < 0 || hy < 0 || hx >= w || hy >= lv.h || !floor(ter(hx, hy))) return no({ k: 'fall', x: hx, y: hy }); if (ph) for (let k = 0; k <= s[2]; k++) if (wall(ter(hx + DX[s[1]] * k, hy + DY[s[1]] * k))) return no({ k: 'stuck', x: hx, y: hy }); s[0] = hy * w + hx; return s[14] ? s : after(lv, s, ev, no);
}

/** 剑占着的格子是第几格（0 = 没占） */
export const bladeAt = (lv, s, X, Y) => { const [x, y, d] = at(lv, s), k = (X - x) * DX[d] + (Y - y) * DY[d]; return k >= 1 && k <= s[2] && X === x + DX[d] * k && Y === y + DY[d] * k ? k : 0; };

/** 剑尖断掉一节。那一节串着谁，谁就掉在地上，醒着的 */
function snap(lv, s, e) {
  const [x, y, d] = at(lv, s), k = s[2], X = x + DX[d] * k, Y = y + DY[d] * k; if (s[3] >= k && k <= CAP) { const c = s[3 + k], m = c & 15; s[3 + k] = 0; s[3]--; while (s[3] && !s[3 + s[3]]) s[3]--; if (m && floor(terr(lv, s, X, Y)) && !mob(lv, s, X, Y)) { s[HEAD + (Y * lv.w + X) * 2 + 1] = m | ((((c >> 4) + d) & 3) << 4) | (m === M.jelly || m === M.boar ? 1 << 6 : 0); e.drop = [X, Y, m]; } }
  s[2]--; e.L = s[2]; e.tip = [X, Y]; if (!s[2]) s[12] = 0;
}
/** 轮到它们。离勇者近的先动；剑挡路，谁也不会自己往剑上走，除了冲起来刹不住的野猪 */
function world(lv, s, ev) {
  if (!lv.live) return s; s[13] ^= 1; const { w, h } = lv, x = s[0] % w, y = (s[0] / w) | 0, L = []; for (let i = 0; i < w * h; i++) { const m = s[HEAD + i * 2 + 1]; if (m && mode(m)) L.push([Math.abs(i % w - x) + Math.abs(((i / w) | 0) - y), i]); } L.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const put = (i, v) => { s[HEAD + i * 2 + 1] = v; }, bite = (X, Y, m) => { if (!s[12]) return; const e = { k: 'bite', x: X, y: Y, m }; snap(lv, s, e); ev?.push(e); };
  for (const [, i] of L) {
    const m = s[HEAD + i * 2 + 1], X = i % w, Y = (i / w) | 0, dx = x - X, dy = y - Y; if (!m) continue;
    if (kind(m) === M.jelly) { // 一步蹲、一步跳
      if (s[13]) { ev?.push({ k: 'squat', x: X, y: Y }); continue; } if (Math.abs(dx) + Math.abs(dy) === 1) { bite(X, Y, M.jelly); continue; }
      const o = Math.abs(dx) > Math.abs(dy) ? [[Math.sign(dx), 0], [0, Math.sign(dy)]] : [[0, Math.sign(dy)], [Math.sign(dx), 0]];
      for (const [ax, ay] of o) { if (!ax && !ay) continue; const nx = X + ax, ny = Y + ay; if (!floor(terr(lv, s, nx, ny)) || mob(lv, s, nx, ny) || bladeAt(lv, s, nx, ny) || (nx === x && ny === y)) continue; put(i, 0); put(ny * w + nx, m); ev?.push({ k: 'hop', m: M.jelly, fx: X, fy: Y, x: nx, y: ny }); break; }
    } else if (kind(m) === M.boar) {
      if (mode(m) === 2) { // 冲。撞上石头、墙、别的怪就晕过去，脸还朝着那边：这时候能绕到背后去串
        const d = face(m); let cx = X, cy = Y, end = 'stop', b = 0; put(i, 0);
        for (;;) { const nx = cx + DX[d], ny = cy + DY[d], t = terr(lv, s, nx, ny); if (nx === x && ny === y) { end = 'bite'; break; } b = bladeAt(lv, s, nx, ny); if (b) { end = b > s[3] ? (b === s[2] && ((d + 2) & 3) === s[1] && s[3] < CAP ? 'skewer' : 'cut') : 'stop'; if (end !== 'stop') { cx = nx; cy = ny; } break; } if (t === T.void || t === T.water) { cx = nx; cy = ny; end = 'fall'; break; } if (!floor(t) || mob(lv, s, nx, ny)) { end = 'bump'; break; } cx = nx; cy = ny; }
        ev?.push({ k: 'charge', m: M.boar, fx: X, fy: Y, x: cx, y: cy, d, end });
        if (end === 'skewer') { s[4 + s[3]] = M.boar | (2 << 4); s[3]++; ev?.push({ k: 'skewer', x: cx, y: cy, m: M.boar, rel: 2, slot: s[3], self: true }); }
        else if (end === 'cut') { const tx = x + DX[s[1]] * (s[2] + 1), ty = y + DY[s[1]] * (s[2] + 1); if (s[2] < MAXL && !wall(terr(lv, s, tx, ty)) && !mob(lv, s, tx, ty)) s[2]++; ev?.push({ k: 'cut', x: cx, y: cy, m: M.boar, r: b, ang: 0, L: s[2], self: true }); }
        else if (end !== 'fall') { put(cy * w + cx, M.boar | (d << 4) | ((end === 'bump' ? 0 : 1) << 6)); if (end === 'bite') bite(cx, cy, M.boar); }
      } else { // 对上一条直线、中间没沟没石头：刨蹄子，下一步冲
        let d = -1; if (!dx) d = dy < 0 ? 0 : 2; else if (!dy) d = dx > 0 ? 1 : 3; if (d < 0) continue; let cx = X + DX[d], cy = Y + DY[d], ok = true; while (cx !== x || cy !== y) { if (!floor(terr(lv, s, cx, cy)) || mob(lv, s, cx, cy)) { ok = false; break; } cx += DX[d]; cy += DY[d]; }
        if (ok) { put(i, M.boar | (d << 4) | (2 << 6)); ev?.push({ k: 'aim', x: X, y: Y, d }); } else if (face(m) !== d) put(i, M.boar | (d << 4) | (1 << 6));
      }
    }
  }
  if (lv.boss) guard(lv, s, ev); return s;
}
/** 拳头盖住的九格 */
export const fistZone = (lv, s) => { const r = []; if (!s[17]) return r; const c = s[17] - 1, X = c % lv.w, Y = (c / lv.w) | 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (X + i >= 0 && Y + j >= 0 && X + i < lv.w && Y + j < lv.h) r.push([X + i, Y + j]); return r; };
/**
 * 门神。s[15] 拍子，s[16] 第几把锁，s[17] 拳头落点+1，s[18] 拳头：0 收着 1、2 瞄着（还有两步、一步）3 以上 砸在地上，s[19] 吐到第几只。
 * 隔一阵瞄准你站的地方，两步以后砸下来，盖九格：你在里头，剑断两节；怪在里头压扁；剑伸在里头，从那儿砸断。拳头在地上撂两步，挡路也卡剑。
 */
function guard(lv, s, ev) {
  const { w, h } = lv, B = lv.boss, x = s[0] % w, y = (s[0] / w) | 0, ph = s[16], per = B.period[ph] ?? 7; s[15] = s[15] >= 240 ? 1 : s[15] + 1;
  if (s[18] === 1) s[18] = 2; else if (s[18] === 2) { const c = s[17] - 1, Z = fistZone(lv, s); let hurt = false, chop = 0, dead = [];
    for (const [X, Y] of Z) { const o = HEAD + (Y * w + X) * 2; if (X === x && Y === y) hurt = true; if (s[o + 1]) { dead.push([X, Y, kind(s[o + 1])]); s[o + 1] = 0; } const b = bladeAt(lv, s, X, Y); if (b) chop = chop ? Math.min(chop, b) : b; }
    const sl = { k: 'slam', x: c % w, y: (c / w) | 0, hurt, chop, dead }; ev?.push(sl); if (chop && s[2] > Math.max(1, chop - 1)) { s[2] = Math.max(1, chop - 1); while (s[3] > s[2]) { s[3 + s[3]] = 0; s[3]--; } }
    if (hurt) { for (let q = 0; q < 2 && s[12]; q++) snap(lv, s, {}); sl.L = s[2]; s[17] = s[18] = 0; } else if (s[HEAD + c * 2] === T.land && !bladeAt(lv, s, c % w, (c / w) | 0)) { s[HEAD + c * 2] = T.rock; s[18] = 3; } else s[17] = s[18] = 0; }
  else if (s[18] >= 3) { if (++s[18] > 4) { s[HEAD + (s[17] - 1) * 2] = T.land; ev?.push({ k: 'lift' }); s[17] = s[18] = 0; } }
  else if (s[15] % per === 0) { s[17] = y * w + x + 1; s[18] = 1; ev?.push({ k: 'mark', x, y }); }
  if (s[15] % (B.pace ?? 4) === 2) { let n = 0; for (let i = 0; i < w * h; i++) if (s[HEAD + i * 2 + 1]) n++; if (n < (B.cap ?? 5)) for (let t = 0; t < B.spots.length; t++) { const [X, Y] = B.spots[(s[19] + t * 3) % B.spots.length], o = HEAD + (Y * w + X) * 2; if (s[o + 1] || !floor(s[o]) || (X === x && Y === y) || bladeAt(lv, s, X, Y) || Math.abs(X - x) + Math.abs(Y - y) < 3) continue; const L = B.spit[ph], c = L[s[19] % L.length]; s[o + 1] = MF[c][0] | (MF[c][1] << 6); s[19] = (s[19] + 1) % 240; ev?.push({ k: 'spit', x: X, y: Y, m: MF[c][0] }); break; } }
}
export const info = (lv, s) => ({ x: s[0] % lv.w, y: (s[0] / lv.w) | 0, d: s[1], sw: held(lv, s) ? null : at(lv, s), L: s[2], st: Array.from(s.subarray(4, 4 + s[3]), (v) => v & 15), rel: Array.from(s.subarray(4, 4 + s[3]), (v) => v >> 4), hp: s[12], beat: s[13], won: !!s[14], dead: s[12] === 0 });
/** 怪：[{x,y,kind,face,mode}] */
export function mobs(lv, s) { const r = []; for (let i = 0; i < lv.w * lv.h; i++) { const m = s[HEAD + i * 2 + 1]; if (m) r.push({ x: i % lv.w, y: (i / lv.w) | 0, kind: kind(m), face: face(m), mode: mode(m) }); } return r; }
