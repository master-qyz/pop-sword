// 没打完的那一局：停住时、到渡口、切走、关页面时存一份，回来从标题"接着打"。倒下、通关、开新局时作废，所以不能靠刷新赖掉一次死。
// 只留在本机，不进云端备份：一局是一口气的事，不跨设备。
import { KINDS, FOOD } from '../content/kinds.js';
import { ENEMIES } from '../content/enemies/index.js';
import { BIGS } from '../content/bigs.js';
import { GIFTS, kindsOf } from '../content/islands.js';
import { STAGES } from '../content/stages/index.js';
import { KING, copy } from './stack.js';

const KEY = 'pop-sword-run-v3', LIVE = new Set(['play', 'pause', 'pick', 'finisher', 'cross']);
const stage = (id) => STAGES.find((s) => s.id === id), num = (v, d = 0) => (Number.isFinite(v) ? v : d);

/** 停住那会儿的盘：哪一格不对就整盘不要，重新摆 */
function board(b) {
  const at = (o) => o && [o.x, o.z].every(Number.isFinite), line = (o) => at(o) && Number.isFinite(o.a); if (!b || !line(b.q) || !Array.isArray(b.list) || !b.list.length || b.list.length > 16 || !b.list.every((o) => at(o) && KINDS[o.k] && ENEMIES[o.id])) return null;
  return { ...b, demo: line(b.demo) ? b.demo : null, big: at(b.big) && BIGS[b.big.id] && Number.isFinite(b.big.need) ? b.big : null };
}
/** 像样才认：版本一变，或被改坏了，就当没有 */
function check(q) {
  if (!q || q.v !== 3 || !stage(q.at?.land) || !q.run || !Array.isArray(q.run.lands) || !q.sword || !Array.isArray(q.seats) || !(q.hp > 0) || ![q.sword.len, q.sword.peak, q.sword.top].every(Number.isFinite)) return null;
  q.seats = [0, 1, 2].map((i) => { const s = q.seats[i]; return s && KINDS[s.k] && s.n >= 1 ? { k: s.k, n: Math.min(KING, Math.floor(s.n)), id: ENEMIES[s.id] ? s.id : FOOD[s.k] } : null; });
  q.run.bigs = (q.run.bigs ?? []).filter((id) => BIGS[id]); q.seg = Math.max(0, Math.min(3, Math.floor(num(q.seg)))); q.board = board(q.board); if (q.isles) { q.isles = q.isles.filter((o) => stage(o.id) && GIFTS[o.gift?.id]); if (!q.isles.length) return null; } return q;
}

export class Kept {
  constructor(G) {
    this.G = G; this.data = null; try { this.data = check(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch { /* 存储被禁用，或内容坏了 */ }
    const save = () => this.save(); addEventListener('pagehide', save); G.bus.on('hidden', save); G.bus.on('segEnd', save); G.bus.on('pick', ({ phase }) => { if (phase === 'end') this.save(); });
  }
  /** 剑上最多的那种：不接着打、另开一局时，它照样能带走 */
  best() { const s = this.data?.seats.reduce((m, q) => (q && (!m || q.n > m.n) ? q : m), null); return s ? this.G.game.carried(s) : null; }
  clear() { if (!this.data) return; this.data = null; try { localStorage.removeItem(KEY); } catch { /* 同上 */ } }
  save() {
    const G = this.G, g = G.game, S = G.sword, D = G.director; if (!LIVE.has(g.state) || !G.hero.alive || !g.at) return; g.bank();
    const isles = g.state === 'cross' ? g.isles.map((q) => ({ id: q.def.id, need: q.need, gift: { id: q.gift.id, kind: q.gift.kind }, guest: q.guest, final: q.final })) : null;
    const P = G.pick, done = P.phase === 'stab' && P.done, stop = !done && !D.boss && D.seg < D.def.segs.length - 1 && ['finale', 'gap', 'pick'].includes(D.phase); // 停在划线那会儿关掉的，回来还停在划线，盘、大家伙、剑摆在哪儿都是原来那样：退出去换不来一盘新的
    this.data = { v: 3, skin: G.save.data.sword, at: g.at, run: { ...G.run, lands: [...G.run.lands], bigs: [...G.run.bigs] }, isles, hp: G.hero.hp, seats: copy(G.crew.seats), sword: { len: S.len, peak: S.peak, top: S.tierBest }, seg: D.stage + (done && !D.boss ? 1 : 0), stop, board: stop && P.on ? P.dump() : null };
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* 同上：至少这次打开期间还在 */ }
  }
  /** 渡口的三座岛，从存下来的样子还原 */
  isles() { const len = this.G.sword.len; return this.data.isles.map((o) => { const def = stage(o.id); return { def, need: num(o.need), gift: { ...GIFTS[o.gift.id], kind: o.gift.kind }, guest: o.guest, kinds: kindsOf(def), ok: !!o.final || len >= num(o.need), final: o.final }; }); }
}
