// 存档：localStorage 为主（不可用时退化为内存），另可由 cloud.js 接上云端备份
import { KINDS, FOOD } from '../content/kinds.js';
import { BIGS } from '../content/bigs.js';
import { MAX_PRESS } from '../content/press.js';

const KEY = 'pop-sword-save-v3', V2 = 'pop-sword-save-v2'; // 三代同堂，挂在同一个域名下：头一次从二代接金币、名剑和设置过来，之后各存各的，绝不写一代、二代那两份
const DEFAULT = {
  rev: 0, era: 0,            // 改动次数；清空存档的时刻。合并云端备份时用来判断新旧
  coins: 0,
  swords: ['iron'],          // 已拥有的名剑
  sword: 'iron',
  stages: {},                // { stageId: { cleared } }
  totals: { kills: 0, runs: 0, maxLen: 0, maxFinisher: 0, skewers: 0, wins: 0 },
  dex: {}, bigs: {},         // 剑谱：{ 种: 抱成过的最大一级 1 小 2 大 3 巨 4 王 }、{ 拔起过的大家伙: 1 }
  best: { depth: 0, len: 0, lv: 0, press: 0, time: 0 }, // 最远到第几座岛、最长、最大一级、最高剑压、最快通关（0 为没有）
  carry: null,               // 上一把带过来的那种 { k, id, n }，开新局时用掉
  press: 0, pressNow: 0,     // 剑压：已开放的层数、当前选的层数
  seen: {},                  // 教程是否看过
  settings: { music: 0.6, sfx: 0.85, shake: 1, auto: null, quality: 'auto', ctrl: 'auto', full: false, keys: null }, // full：开打时自动进全屏；ctrl：用什么操作，auto / touch / mouse；keys：改过的键位 { 动作: 键 }
};
const STAGE = { cleared: false }; // 单关记录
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
/** 存下来的一种怪 { k, id, n }，不像样就当没有 */
const kin = (b) => (isObj(b) && KINDS[b.k] && b.n >= 1 ? { k: b.k, id: typeof b.id === 'string' ? b.id : FOOD[b.k], n: Math.min(3, Math.floor(b.n)) } : null);
/** 把读到的存档逐项校验成合法存档 */
function clean(raw) {
  const d = clone(DEFAULT); for (const k in DEFAULT) d[k] = fit(DEFAULT[k], raw[k]);
  d.swords = [...new Set(['iron', ...d.swords.filter((s) => typeof s === 'string')])]; if (!d.swords.includes(d.sword)) d.sword = 'iron';
  for (const k in d.stages) if (isObj(d.stages[k])) d.stages[k] = fit(STAGE, d.stages[k]); else delete d.stages[k];
  // 种类、大家伙以现在的表为准，表里没有的丢掉，免得一只认不出的怪让开局报错
  for (const k in d.dex) { const v = Math.min(4, Math.floor(+d.dex[k] || 0)); if (KINDS[k] && v > 0) d.dex[k] = v; else delete d.dex[k]; }
  for (const k in d.bigs) if (d.bigs[k] && BIGS[k]) d.bigs[k] = 1; else delete d.bigs[k];
  d.carry = kin(d.carry); if (!['auto', 'touch', 'mouse'].includes(d.settings.ctrl)) d.settings.ctrl = 'auto';
  d.press = Math.min(MAX_PRESS, Math.floor(d.press)); d.pressNow = Math.min(d.press, Math.floor(d.pressNow)); return d;
}
/** 从二代接过来：金币、名剑、设置。纪录和剑谱的算法变了，重新来 */
function heir(raw) { const s = isObj(raw.settings) ? raw.settings : {}, keep = {}; for (const k of ['music', 'sfx', 'shake', 'quality', 'ctrl', 'full']) if (k in s) keep[k] = s[k]; return clean({ coins: raw.coins, swords: raw.swords, sword: raw.sword, settings: keep, totals: { wins: 0 } }); }
export class Save {
  constructor() {
    this.data = clone(DEFAULT); this.ok = true;
    try { localStorage.setItem(KEY + '-t', '1'); localStorage.removeItem(KEY + '-t'); } catch { this.ok = false; } // 能不能存得住
    try { const raw = JSON.parse(localStorage.getItem(KEY) || 'null'), old = raw ? null : JSON.parse(localStorage.getItem(V2) || 'null'); if (isObj(raw)) this.data = clean(raw); else if (isObj(old)) this.data = heir(old); } catch { /* 沙盒环境可能禁用存储，或内容已损坏 */ }
  }
  write() {
    this.data.rev++;
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* 同上 */ }
    this.onWrite?.();
  }
  /** 清空：era 换新，云端与别的设备上的旧进度不会再合并回来 */
  wipe() { const { settings, rev } = this.data; this.data = clone(DEFAULT); Object.assign(this.data, { settings, rev, era: Date.now() }); this.write(); }
  export() { return clone(this.data); }
  /** 并入另一份存档（云端备份）。以改动次数多的为底（金币、带走的那种只认它的，免得花两遍），已得到的东西取并集。返回是否有变化 */
  merge(raw) {
    if (!isObj(raw)) return false;
    const a = this.data, b = clean(raw); if (b.era < a.era || JSON.stringify(a) === JSON.stringify(b)) return false;
    const [hi, lo] = b.era > a.era || b.rev > a.rev ? [b, a] : [a, b], out = clone(hi);
    if (a.era === b.era) {
      const top = (o, p) => { for (const k in p) if (typeof p[k] === 'number') o[k] = Math.max(o[k] ?? 0, p[k]); };
      top(out.totals, lo.totals);
      top(out.dex, lo.dex); top(out.bigs, lo.bigs); const t = Math.min(out.best.time || 1e9, lo.best.time || 1e9); top(out.best, lo.best); out.best.time = t < 1e9 ? t : 0; out.press = Math.max(out.press, lo.press);
      out.swords = [...new Set([...hi.swords, ...lo.swords])]; out.seen = { ...lo.seen, ...hi.seen };
      for (const id in lo.stages) (out.stages[id] ??= { ...lo.stages[id] }).cleared ||= lo.stages[id].cleared;
    }
    Object.assign(a, out, { rev: Math.max(a.rev, b.rev) }); this.write(); return true; // 原地改，界面里握着的引用仍有效
  }
}
