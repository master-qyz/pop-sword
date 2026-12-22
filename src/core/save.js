// 存档：localStorage 为主（不可用时退化为内存），另可由 cloud.js 接上云端备份
const KEY = 'pop-sword-save-v1';
const DEFAULT = {
  rev: 0, era: 0,            // 改动次数；清空存档的时刻。合并云端备份时用来判断新旧
  coins: 0,
  forge: {},                 // { upgradeId: level }
  swords: ['iron'],          // 已拥有的名剑
  sword: 'iron',
  stages: {},                // { stageId: { stars, bestLen, bestFinisher, bestTime, cleared } }
  endlessBest: { len: 0, kills: 0, time: 0 },
  totals: { kills: 0, runs: 0, maxLen: 0, maxFinisher: 0 },
  fails: {},                 // { stageId: 连败次数 }，赢了清零
  seen: {},                  // 教程/提示是否看过
  settings: { music: 0.6, sfx: 0.85, shake: 1, auto: null, quality: 'auto', numbers: true },
};
const STAGE = { cleared: false, stars: 0, bestLen: 0, bestFinisher: 0, bestTime: 1e9 }; // 单关记录
const clone = (o) => JSON.parse(JSON.stringify(o));
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
/** 按默认值的类型校验读到的值，不合格就用默认值 */
function fit(def, v) {
  if (v === undefined) return clone(def);
  if (Array.isArray(def)) return Array.isArray(v) ? v : clone(def);
  if (typeof def === 'number') return Number.isFinite(v) && v >= 0 ? v : def;
  if (def === null) return v === null || typeof v === 'boolean' ? v : def;
  if (isObj(def)) { if (!isObj(v)) return clone(def); const o = { ...v }; for (const k in def) o[k] = fit(def[k], v[k]); return o; }
  return typeof v === typeof def ? v : def;
}
/** 把读到的存档逐项校验成合法存档 */
function clean(raw) {
  const d = clone(DEFAULT); for (const k in DEFAULT) d[k] = fit(DEFAULT[k], raw[k]);
  d.swords = [...new Set(['iron', ...d.swords.filter((s) => typeof s === 'string')])];
  if (!d.swords.includes(d.sword)) d.sword = 'iron';
  for (const k in d.forge) d.forge[k] = Math.max(0, Math.floor(+d.forge[k] || 0));
  for (const k in d.fails) d.fails[k] = Math.max(0, Math.floor(+d.fails[k] || 0));
  for (const k in d.stages) if (isObj(d.stages[k])) d.stages[k] = fit(STAGE, d.stages[k]); else delete d.stages[k];
  return d;
}
export class Save {
  constructor() {
    this.data = clone(DEFAULT); this.ok = true;
    try { localStorage.setItem(KEY + '-t', '1'); localStorage.removeItem(KEY + '-t'); } catch { this.ok = false; } // 能不能存得住
    try { const raw = JSON.parse(localStorage.getItem(KEY) || 'null'); if (isObj(raw)) this.data = clean(raw); } catch { /* 沙盒环境可能禁用存储，或内容已损坏 */ }
  }
  write() {
    this.data.rev++;
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* 同上 */ }
    this.onWrite?.();
  }
  /** 清空：era 换新，云端与别的设备上的旧进度不会再合并回来 */
  wipe() { const { settings, rev } = this.data; this.data = clone(DEFAULT); Object.assign(this.data, { settings, rev, era: Date.now() }); this.write(); }
  export() { return clone(this.data); }
  /** 并入另一份存档（云端备份）。以改动次数多的为底，已得到的东西取并集。返回是否有变化 */
  merge(raw) {
    if (!isObj(raw)) return false;
    const a = this.data, b = clean(raw); if (b.era < a.era || JSON.stringify(a) === JSON.stringify(b)) return false;
    const [hi, lo] = b.era > a.era || b.rev > a.rev ? [b, a] : [a, b], out = clone(hi);
    if (a.era === b.era) {
      const top = (o, p) => { for (const k in p) if (typeof p[k] === 'number') o[k] = Math.max(o[k] ?? 0, p[k]); };
      top(out.forge, lo.forge); top(out.totals, lo.totals); top(out.endlessBest, lo.endlessBest);
      out.swords = [...new Set([...hi.swords, ...lo.swords])]; out.seen = { ...lo.seen, ...hi.seen };
      for (const id in lo.stages) { const p = lo.stages[id], o = (out.stages[id] ??= { ...p }), t = Math.min(o.bestTime ?? 1e9, p.bestTime ?? 1e9); top(o, p); o.bestTime = t; o.cleared = !!(o.cleared || p.cleared); }
    }
    Object.assign(a, out, { rev: Math.max(a.rev, b.rev) }); this.write(); return true; // 原地改，界面里握着的引用仍有效
  }
}
