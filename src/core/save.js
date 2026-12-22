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
  seen: {},                  // 教程/提示是否看过
  settings: { music: 0.6, sfx: 0.85, shake: 1, auto: null, quality: 'auto', numbers: true },
};
const clone = (o) => JSON.parse(JSON.stringify(o));
export class Save {
  constructor() {
    this.data = clone(DEFAULT);
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (raw) for (const k in DEFAULT) {
        if (raw[k] === undefined) continue;
        this.data[k] = Array.isArray(DEFAULT[k]) || typeof DEFAULT[k] !== 'object' ? raw[k] : { ...clone(DEFAULT[k]), ...raw[k] };
      }
    } catch { /* 沙盒环境可能禁用存储 */ }
  }
  write() { try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* 同上 */ } }
  wipe() { const s = this.data.settings; this.data = clone(DEFAULT); this.data.settings = s; this.write(); }
}
