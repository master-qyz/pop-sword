// 没打完的那一局：换岛、切走、关页面时存一份，回来从标题"接着打"。倒下、通关、开新局时作废，所以不能靠刷新赖掉一次死。
// 只留在本机，不进云端备份：一局是一口气的事，不跨设备。
import { KINDS, MAX_LV } from '../content/kinds.js';
import { GIFTS, kindsOf } from '../content/islands.js';
import { STAGES } from '../content/stages/index.js';

const KEY = 'pop-sword-run-v1', LIVE = new Set(['play', 'pause', 'finisher', 'cross']);
const stage = (id) => STAGES.find((s) => s.id === id), num = (v, d = 0) => (Number.isFinite(v) ? v : d);

/** 像样才认：版本一变，或被改坏了，就当没有 */
function check(q) {
  if (!q || q.v !== 1 || !stage(q.at?.land) || !q.run || !Array.isArray(q.run.lands) || !q.sword || !Array.isArray(q.beads) || !(q.hp > 0)) return null;
  if (![q.sword.len, q.sword.best, q.sword.peak, q.sword.top].every(Number.isFinite)) return null; q.sword.ult = num(q.sword.ult);
  q.beads = q.beads.filter((b) => b && KINDS[b.k] && b.lv >= 1 && b.lv <= MAX_LV);
  if (q.isles) { q.isles = q.isles.filter((o) => stage(o.id) && GIFTS[o.gift?.id]); if (!q.isles.length) return null; }
  return q;
}

export class Kept {
  constructor(G) {
    this.G = G; this.data = null; try { this.data = check(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch { /* 存储被禁用，或内容坏了 */ }
    const save = () => this.save(); addEventListener('pagehide', save); G.bus.on('hidden', save);
  }
  /** 剑上最大的那颗：不接着打、另开一局时，它照样能带走 */
  best() { return this.data?.beads.reduce((m, b) => (!m || b.lv >= m.lv ? b : m), null) ?? null; }
  clear() { if (!this.data) return; this.data = null; try { localStorage.removeItem(KEY); } catch { /* 同上 */ } }

  save() {
    const G = this.G, g = G.game, S = G.sword, B = G.beads, D = G.director; if (!LIVE.has(g.state) || !G.hero.alive || !g.at) return; g.bank();
    const slim = (b) => ({ k: b.k, lv: b.lv, id: b.id }), loose = [...B.drops.map((d) => d.bead), ...B.fly.map((f) => f.b), B.loot].filter(Boolean); // 地上、空中、贼手里的也算你的
    const isles = g.state === 'cross' ? g.isles.map((q) => ({ id: q.def.id, need: q.need, gift: { id: q.gift.id, kind: q.gift.kind }, guest: q.guest, omen: q.omen, final: q.final })) : null;
    this.data = {
      v: 1, skin: G.save.data.sword, at: g.at, run: { ...G.run, lands: [...G.run.lands] }, isles, hp: G.hero.hp, beads: [...B.list, ...loose].slice(0, Math.max(B.slots, B.list.length)).map(slim),
      sword: { len: S.len, best: S.best, peak: S.peak, top: S.tierBest, ult: S.ult }, hunt: { t: D.t, goal: G.run.goal, elite: D.eliteI },
    };
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* 同上：至少这次打开期间还在 */ }
  }
  /** 渡口的三座岛，从存下来的样子还原 */
  isles() { const best = this.G.sword.best; return this.data.isles.map((o) => { const def = stage(o.id); return { def, need: num(o.need), gift: { ...GIFTS[o.gift.id], kind: o.gift.kind }, guest: o.guest, omen: o.omen, kinds: kindsOf(def), ok: !!o.final || best >= num(o.need), final: o.final }; }); }
}
