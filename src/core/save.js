// 本地存档（localStorage 不可用时退化为内存存档）
const KEY = 'pop-sword-save-v1';
const DEFAULT = {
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
export class Save {
  constructor() {
    this.data = clone(DEFAULT); this.ok = true;
    try { localStorage.setItem(KEY + '-t', '1'); localStorage.removeItem(KEY + '-t'); } catch { this.ok = false; } // 能不能存得住
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || 'null'), d = this.data;
      if (isObj(raw)) for (const k in DEFAULT) d[k] = fit(DEFAULT[k], raw[k]);
      d.swords = [...new Set(['iron', ...d.swords.filter((s) => typeof s === 'string')])];
      if (!d.swords.includes(d.sword)) d.sword = 'iron';
      for (const k in d.forge) d.forge[k] = Math.max(0, Math.floor(+d.forge[k] || 0));
      for (const k in d.fails) d.fails[k] = Math.max(0, Math.floor(+d.fails[k] || 0));
      for (const k in d.stages) if (!isObj(d.stages[k])) delete d.stages[k];
    } catch { this.data = clone(DEFAULT); /* 沙盒环境可能禁用存储 */ }
  }
  write() { try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* 同上 */ } }
  wipe() { const s = this.data.settings; this.data = clone(DEFAULT); this.data.settings = s; this.write(); }
}
