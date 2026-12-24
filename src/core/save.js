// 存档：localStorage 为主（不可用时退化为内存），另可由 cloud.js 接上云端备份
import { KINDS, LINKS, MAX_LV } from '../content/kinds.js';
import { MAX_PRESS } from '../content/press.js';

const KEY = 'pop-sword-save-v2', OLD = 'pop-sword-save-v1'; // 一代和二代挂在同一个域名下：头一次从一代的存档接过来，之后各存各的，绝不写一代那份
const DEFAULT = {
  rev: 0, era: 0,            // 改动次数；清空存档的时刻。合并云端备份时用来判断新旧
  coins: 0,
  forge: {},                 // 一代的铁匠铺：只为给老存档退金币，读进来就清空
  swords: ['iron'],          // 已拥有的名剑
  sword: 'iron',
  stages: {},                // { stageId: { stars, bestLen, bestFinisher, bestTime, cleared } }
  totals: { kills: 0, runs: 0, maxLen: 0, maxFinisher: 0, merges: 0, wins: 0, foes: 0 }, // foes：打赢过的仇人
  fails: {},                 // 一代的字段，留着给老存档
  // —— 二代 ——
  dex: {}, links: {},        // 剑谱：{ 种: 合出过的最高级 }、{ 奇招id: 1 }
  best: { depth: 0, len: 0, lv: 0, press: 0, time: 0 }, // 最远到第几座岛、最长、最高级、最高剑压、最快通关（0 为没有）
  carry: null,               // 上一把留下的那颗 { k, lv, id }，开新局时用掉
  foes: [],                  // 仇人 [{ id, name, land, bead, left }]
  press: 0, pressNow: 0,     // 剑压：已开放的层数、当前选的层数
  seen: {},                  // 教程/提示是否看过
  settings: { music: 0.6, sfx: 0.85, shake: 1, auto: null, quality: 'auto', numbers: true, ctrl: 'auto', full: false, rmb: null, told: null, keys: null }, // full：开打时自动进全屏；ctrl：用什么操作，auto / touch / mouse；rmb：右键能不能串，null 为没动过；told：右键停用这事跟玩家说过没有；keys：改过的键位 { 动作: 键 }
};
const STAGE = { cleared: false, stars: 0, bestLen: 0, bestFinisher: 0, bestTime: 1e9 }; // 单关记录
const clone = (o) => JSON.parse(JSON.stringify(o));
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
/** 按默认值的类型校验读到的值，不合格就用默认值 */
function fit(def, v) {
  if (v === undefined) return clone(def);
  if (Array.isArray(def)) return Array.isArray(v) ? v : clone(def);
  if (typeof def === 'number') return Number.isFinite(v) && v >= 0 ? v : def;
  if (def === null) return v === null || typeof v === 'boolean' || isObj(v) ? v : def;
  if (isObj(def)) { if (!isObj(v)) return clone(def); const o = { ...v }; for (const k in def) o[k] = fit(def[k], v[k]); return o; }
  return typeof v === typeof def ? v : def;
}
/** 存下来的一颗怪 { k, lv, id }，不像样就当没有 */
const bead = (b) => (isObj(b) && KINDS[b.k] && b.lv >= 1 ? { k: b.k, lv: Math.min(MAX_LV, Math.floor(b.lv)), id: typeof b.id === 'string' ? b.id : KINDS[b.k].food } : null);
/** 把读到的存档逐项校验成合法存档 */
function clean(raw) {
  const d = clone(DEFAULT); for (const k in DEFAULT) d[k] = fit(DEFAULT[k], raw[k]);
  d.swords = [...new Set(['iron', ...d.swords.filter((s) => typeof s === 'string')])];
  if (!d.swords.includes(d.sword)) d.sword = 'iron';
  for (const k in d.forge) d.forge[k] = Math.max(0, Math.floor(+d.forge[k] || 0));
  for (const k in d.fails) d.fails[k] = Math.max(0, Math.floor(+d.fails[k] || 0));
  for (const k in d.stages) if (isObj(d.stages[k])) d.stages[k] = fit(STAGE, d.stages[k]); else delete d.stages[k];
  // 二代没有铁匠铺：打铁花掉的金币全数退回
  for (const k in d.forge) { const c = FORGE_COST[k]; if (c) for (let l = 0; l < Math.min(d.forge[k], 10); l++) d.coins += Math.round(c[0] * c[1] ** l / 5) * 5; } d.forge = {};
  // 二代新加的：种类、奇招以现在的表为准，表里没有的丢掉，免得一颗认不出的怪让开局报错
  for (const k in d.dex) { const v = Math.min(MAX_LV, Math.floor(+d.dex[k] || 0)); if (KINDS[k] && v > 0) d.dex[k] = v; else delete d.dex[k]; }
  for (const k in d.links) if (d.links[k] && LINKS.some((q) => q.id === k)) d.links[k] = 1; else delete d.links[k];
  d.carry = bead(d.carry);
  d.foes = d.foes.filter((f) => isObj(f) && (f.bead = bead(f.bead)) && [f.id, f.name, f.land].every((s) => typeof s === 'string') && f.left > 0).slice(-2);
  if (!['auto', 'touch', 'mouse'].includes(d.settings.ctrl)) d.settings.ctrl = 'auto';
  d.press = Math.min(MAX_PRESS, Math.floor(d.press)); d.pressNow = Math.min(d.press, Math.floor(d.pressNow));
  return d;
}
const FORGE_COST = { base: [60, 1.42], growth: [70, 1.42], dmg: [60, 1.4], hp: [120, 1.75], keep: [80, 1.5], speed: [70, 1.45], ult: [80, 1.5], coin: [90, 1.55] };
export class Save {
  constructor() {
    this.data = clone(DEFAULT); this.ok = true;
    try { localStorage.setItem(KEY + '-t', '1'); localStorage.removeItem(KEY + '-t'); } catch { this.ok = false; } // 能不能存得住
    try { const raw = JSON.parse(localStorage.getItem(KEY) || localStorage.getItem(OLD) || 'null'); if (isObj(raw)) this.data = clean(raw); } catch { /* 沙盒环境可能禁用存储，或内容已损坏 */ }
  }
  write() {
    this.data.rev++;
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* 同上 */ }
    this.onWrite?.();
  }
  /** 清空：era 换新，云端与别的设备上的旧进度不会再合并回来 */
  wipe() { const { settings, rev } = this.data; this.data = clone(DEFAULT); Object.assign(this.data, { settings, rev, era: Date.now() }); this.write(); }
  export() { return clone(this.data); }
  /** 并入另一份存档（云端备份）。以改动次数多的为底（金币、带走的那颗、仇人只认它的，免得花两遍、打两遍），已得到的东西取并集。返回是否有变化 */
  merge(raw) {
    if (!isObj(raw)) return false;
    const a = this.data, b = clean(raw); if (b.era < a.era || JSON.stringify(a) === JSON.stringify(b)) return false;
    const [hi, lo] = b.era > a.era || b.rev > a.rev ? [b, a] : [a, b], out = clone(hi);
    if (a.era === b.era) {
      const top = (o, p) => { for (const k in p) if (typeof p[k] === 'number') o[k] = Math.max(o[k] ?? 0, p[k]); };
      top(out.totals, lo.totals);
      top(out.dex, lo.dex); top(out.links, lo.links); const t = Math.min(out.best.time || 1e9, lo.best.time || 1e9); top(out.best, lo.best); out.best.time = t < 1e9 ? t : 0; out.press = Math.max(out.press, lo.press);
      out.swords = [...new Set([...hi.swords, ...lo.swords])]; out.seen = { ...lo.seen, ...hi.seen };
      for (const id in lo.stages) { const p = lo.stages[id], o = (out.stages[id] ??= { ...p }), t = Math.min(o.bestTime ?? 1e9, p.bestTime ?? 1e9); top(o, p); o.bestTime = t; o.cleared = !!(o.cleared || p.cleared); }
    }
    Object.assign(a, out, { rev: Math.max(a.rev, b.rev) }); this.write(); return true; // 原地改，界面里握着的引用仍有效
  }
}
