// 远征 = 一趟。六座岛现抽，剑和串着的怪一路带着走，每开一扇门断四格。最后一扇门要的那串怪，一出发就写明。
// 倒带整趟只有五次。剑断光了，或者走死了又没得倒，这一趟就到头，剑插在那座岛上，下一趟路过能接回来。
import { sword, parse, step } from './rules.js';
import { PLAN, START, COST, after, nameOf, build, fitsIn, search, drain, pump, flip, salt, match, turn, left, HASH } from './run.js';
import { POOL } from './pool.js';
export const BACKS = 5, TOP = 4;
export const rng = (seed) => { let z = (Math.imul(seed, 7919) + 17) | 0; return () => { z = (z + 0x6d2b79f5) | 0; let t = Math.imul(z ^ (z >>> 15), 1 | z); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const NO = '一二三四五六', GLYPH = { r: /[8624]/, f: /[ILKJ]/, s: /[sS]/ };
/** 第几重要串几只。头一重别给果冻，满地都是，等于没要 */
export function keyOf(rank, R) { let k = ''; for (let i = 0; i < rank; i++) k += (rank === 1 ? 'rrf' : 'rrrffs')[(R() * (rank === 1 ? 3 : 6)) | 0]; return k; }
/** 剑尖怎么走能碰到那把旧剑，走到那一刻是什么局面 */
export function* reach(def) { const lv = parse(def), S = [[lv.start, null, -1]], seen = new Set([HASH(lv.start)]); for (let i = 0; i < S.length && S.length < 6000; i++) { if (i % 300 === 299) yield; for (const a of [0, 1, 2, 3, 5]) { const ev = [], n = step(lv, S[i][0], a, ev); if (!n || !n[12] || n[14]) continue; if (ev.some((e) => e.k === 'join')) { const p = [a]; for (let q = S[i]; q[1]; q = q[1]) p.push(q[2]); return { s: n, p: p.reverse() }; } const h = HASH(n); if (!seen.has(h)) { seen.add(h); S.push([n, S[i], a]); } } } return null; }
/** 一趟从清早走到变天，六座各在一个地方 */
const LAND = [['meadow', 'dawn'], ['desert', 'day'], ['autumn', 'gold'], ['snow', 'dusk'], ['shroom', 'night'], ['ruins', 'storm']];
export class Trip {
  /** rank 第几重；again 上一趟抽到的六座和那串怪，照样再来；grave 上一趟倒下的剑：在第几座、多长、串着谁 */
  constructor(seed, { rank = 1, again = null, grave = null, tall = null } = {}) {
    this.seed = seed; const R = this.R = rng(seed); this.rank = rank; this.key = again?.key ?? keyOf(rank, R); this.again = again?.isles ?? null; this.grave = grave && { ...grave }; this.tall = tall; this.k = 0; this.L = START; this.st = ''; this.left = BACKS; this.used = new Set(); this.isles = []; this.max = START; this.one = 0; this.chain = 0; this.steps = 0; this.log = [START]; this.def = drain(this.draw());
  }
  /** 剑上从里往外，头几只已经对上了；还缺谁 */
  lack() { const [m] = match(riders0(this.st), this.key); return this.key.slice(m); }
  /** 现抽一座：手里这把剑摆得下、而且真过得去，才拿出来。前几座里先挑有「还缺的那只」的 */
  *draw() {
    const { R, k, L, st } = this, [t, need] = PLAN[k], end = k === PLAN.length - 1, lack = this.lack(), rest = end ? { last: this.key } : {};
    const sink = (it) => { const def = build(it, L, st, need, rest); return fitsIn(def) ? def : null; }, ok = function* (d) { return d && (yield* search(d, null, end ? 90 : 60, end ? 34 : 28, 3000)); };
    const me = this, put = function* (it, def, way) { me.isles.push(it); me.used.add(it.r.join()); const b = yield* me.bury(def); return yield* me.dress(b, it, b === def ? way : me.path); };
    const old = this.again?.[k]; if (old) { let d = sink(old); if (end && d) d = salt(d, this.short(d), R) ?? d; const w = yield* ok(d); if (w) return yield* put(old, d, w); }
    const P = POOL[k].filter((it) => !this.used.has(it.r.join())).map((it) => { const w = Math.min(...it.w.map((q) => Math.abs(q - L))), has = !end && lack && GLYPH[lack[0]].test(it.r.join('')) ? 0 : 1; const soft = k === 0 ? (this.rank < 3 ? (it.e ? 0 : 4 - this.rank) : it.e ? 3 : 0) : 0; return [Math.min(w, 4) * 2 + has * 1.5 + soft + R() * 2, it]; }).sort((p, q) => p[0] - q[0]);
    for (const [, it0] of P.slice(0, end && lack.length > 1 ? 8 : 24)) { const it = R() < 0.5 ? flip(it0) : it0; let d = sink(it); if (end && d) d = salt(d, this.short(d), R); const w = yield* ok(d); if (w) return yield* put(it, d, w); }
    for (let i = 0; i < 10; i++) { const flat = this.field(t, i), d0 = build(flat, L, st, need, rest); if (!fitsIn(d0)) continue; const d = end ? salt(d0, this.short(d0), R) ?? d0 : d0, w = yield* ok(d); if (w || i === 9) return yield* put(flat, d, w); }
  }
  /** 池子里翻不出合手的：现搭一片开阔地，几丛果冻。手里串得太乱、剑又短的时候才轮到 */
  field(t, i) { const R = this.R, W = 13, H = 8, g = Array.from({ length: H + 2 }, (_, y) => Array.from({ length: W + 2 }, (_, x) => (x && y && x <= W && y <= H ? '.' : ' '))), hy = 2 + ((R() * 5) | 0); g[hy][1] = '@'; for (let q = 0; q < 3; q++) { const x = 3 + ((R() * 8) | 0), y = 1 + ((R() * 6) | 0); for (let a = 0; a < 3; a++) for (let b = 0; b < 2 + (q & 1); b++) if (y + b <= H && x + a <= W && y + b !== hy) g[y + b][x + a] = 's'; } return { t, r: g.map((r) => r.join('').trimEnd()), x: W + 1, y: i & 1 ? hy : 2 + ((R() * 5) | 0), d: 1 };
  }
  /** 最后一座岛上，钥匙还差谁，就给谁多备一只；不够的才补 */
  short(d) { const t = d.rows.join(''), n = {}, out = []; for (const c of this.lack()) n[c] = (n[c] ?? 0) + 1; for (const c in n) { const has = t.match(new RegExp(GLYPH[c].source, 'g'))?.length ?? 0; for (let i = has; i < n[c] + (c === 's' ? 0 : 1); i++) out.push(c); } return out; }
  /** 上一趟的剑插在这座岛上：剑尖够得着，接上以后还走得到门，才插。哪儿都不行就挪到下一座 */
  *bury(def) {
    const g = this.grave; if (!g || g.k !== this.k) return def; let soso = null;
    for (let i = 0; i < (this.k ? 9 : 5); i++) { const d = salt(def, "W", this.R); if (!d) break; d.old = { L: g.L, st: g.st }; const at = yield* reach(d); if (!at) continue; const on = yield* search(d, at.s, 60, 30, 3000); if (on) { this.found = true; this.path = at.p.concat(on); return d; } if (!soso) { const w = yield* search(d, null, 60, 30, 3000); if (w) soso = [d, w]; } }
    if (soso) { this.found = true; this.path = soso[1]; return soso[0]; } if (this.k < PLAN.length - 1) g.k++; return def;
  }
  /** 竖屏就转过来。醒着的怪谁先动跟位置有关，转完把那条路再走一遍，走不通就不转 */
  *stand(def, way) { if (!this.tall?.() || !way) return def; const r = turn(def), lv = parse(r); let s = lv.start; for (const a of way) { s = step(lv, s, left(a)); if (!s || !s[12]) break; } return s?.[14] || (yield* search(r, null, 90, 34, 3000)) ? r : def; }
  *dress(def0, it, way) { const def = yield* this.stand(def0, way); const [biome, mood] = LAND[Math.min(this.k, LAND.length - 1)]; return { ...def, biome, mood, id: 1000 + this.k, no: `${this.k + 1}/6`, name: nameOf(it.t), undo: this.left, trip: true, want: this.key, cost: this.k < PLAN.length - 1 ? COST : 0, ahead: this.k < PLAN.length - 1 ? `下一座：${nameOf(PLAN[this.k + 1][0])}${PLAN[this.k + 1][1] ? `，门要 ${PLAN[this.k + 1][1]} 格` : ''}` : '最后一座了', plan: way?.length ?? 0, tip: this.tip(it) }; }
  tip(it) { const g = this.grave?.k === this.k && this.found; if (g) return '上一趟的剑还插在这儿。<b>剑尖碰它一下，整把接上</b>'; return TIP[this.k] ?? ''; }
  /** 开了一座：剑尖断四格留在门里，剩下的带走 */
  *go(s, left) { this.max = Math.max(this.max, s[2]); this.log.push(s[2]); this.k++; if (this.k >= PLAN.length) return null; const L = after(s[2]); this.L = L; this.st = sword(s).slice(0, L).replace(/-+$/, ''); this.left = left; return (this.def = yield* this.draw()); }
  next(s, left) { return drain(this.go(s, left)); }
  /** 门一开就动手抽下一座，演完动画正好用上 */
  begin(s, left) { return (this.soon = pump(this.go(s, left))); }
  /** 这一趟到头：剑留在哪 */
  fall() { return this.k > 0 && this.k < PLAN.length ? { k: this.k, L: Math.min(6, this.L), st: this.st.slice(0, 6).replace(/-+$/, '') } : null; }
  get where() { return `第${NO[Math.min(this.k, 5)]}座`; }
}
const KIND = { s: 's', S: 's', i: 'i', g: 'g', o: 'o' }; for (const c of '8624') KIND[c] = 'r'; for (const c of 'ILKJ') KIND[c] = 'f'; for (const c of '^>v<') KIND[c] = 'v';
/** 剑上的字符串，只留谁、不管朝向和空格 */
export const riders0 = (st) => [...st].map((c) => KIND[c] ?? '').join('');
const TIP = ['<b>顶上那串怪，是第六座的门要的</b>，从靠手往外，谁先谁后都得对。门一开，剑尖断四格留在里头', '这座没石头门要的长度，难在<b>飞过去</b>。先看串上谁、它脸朝哪', '醒着的走一步跳一步。先引成一堆，再一刀收掉', , '要十格，光一只一只砍不够，找一刀能扫一排的地方', '最后一座。剑要够长，<b>上头还得正好是那一串</b>，用不着的先甩掉'];
/** 一抖里头，前后有几只使上了劲 */
export function links(ev) { let n = 0, cur = 0; if (ev[0]?.k !== 'shake') return 0; for (const e of ev) if (e.k === 'act') { if (cur) n++; cur = 0; } else if (e.k === 'mv' || e.k === 'rot' || e.k === 'over') cur++; return n + (cur ? 1 : 0); }
