// 录好的音效：assets/sfx.mp3 里一个挨一个排着，takes.js 记着每声从哪儿起。没载到就退回 sfx.js 现场合成。
import { TAKES } from './takes.js';
/** 每种声音怎么放。v 音量，gap 同名最小间隔，poly 同名上限，pr 要紧程度 0-3，rev 混响，duck [音乐压低量, 秒]，jit 每次变调的幅度 */
const D = (v, gap = 0.05, poly = 3, pr = 1, rev = 0.1, more = {}) => ({ v, gap, lag: 0, poly, pr, rev, ...more });
export const REEL = {
  poke: D(0.62, 0.03, 4, 2, 0.12), cut: D(0.5, 0.02, 5, 1, 0.1), use: D(0.8, 0.05, 3, 2, 0.18),
  hero_swing: D(0.5, 0.35, 1, 2, 0.1), hero_big: D(0.8, 0.5, 1, 3, 0.22), hero_yay: D(0.7, 0.5, 1, 2, 0.12),
  swing: D(0.5, 0.06, 3, 1, 0.08), slash: D(0.62, 0.02, 6, 2, 0.1, { jit: 0.02 }), grow: D(0.34, 0.05, 3, 1, 0.2, { jit: 0 }), skewer: D(0.7, 0.03, 4, 2, 0.1), clang: D(0.72, 0.06, 3, 2, 0.2), plant: D(0.95, 0.1, 2, 2, 0.2), pull: D(0.8, 0.1, 2, 2, 0.16), snap: D(0.8, 0.1, 2, 3, 0.2), rattle: D(0.75, 0.1, 1, 2, 0.1),
  step: D(0.3, 0.05, 3, 0, 0.03, { jit: 0.08 }), land: D(0.7, 0.05, 3, 1, 0.1), leap: D(0.5, 0.08, 2, 1, 0.08), splash: D(0.75, 0.08, 3, 2, 0.14), freeze: D(0.7, 0.08, 2, 2, 0.2), burn: D(0.65, 0.08, 3, 2, 0.1),
  ready: D(0.55, 0.3, 1, 3, 0.25, { jit: 0 }), unlock: D(1, 0.2, 1, 3, 0.25, { jit: 0, duck: [0.5, 0.9] }), crumble: D(0.9, 0.12, 2, 3, 0.25), haul: D(0.85, 0.5, 1, 3, 0.1, { jit: 0, duck: [0.45, 1.2] }), dock: D(1.1, 0.2, 2, 3, 0.25, { duck: [0.6, 0.8] }),
  tap: D(0.45, 0.04, 3, 2, 0.02, { jit: 0.02 }), tap_go: D(0.5, 0.06, 2, 3, 0.08, { jit: 0 }), tap_back: D(0.45, 0.06, 2, 2, 0.02, { jit: 0.02 }), deny: D(0.5, 0.12, 1, 2, 0.03), undo: D(0.42, 0.06, 2, 2, 0.04), note: D(0.5, 0.02, 6, 2, 0.22, { jit: 0 }),
  win: D(0.7, 1, 1, 3, 0.12, { jit: 0, duck: [0.85, 3] }), winbig: D(0.75, 1, 1, 3, 0.12, { jit: 0, duck: [0.9, 5.5] }), lose: D(0.6, 0.8, 1, 3, 0.1, { jit: 0, duck: [0.7, 1.8] }),
  boss_growl: D(1, 0.4, 1, 3, 0.25, { jit: 0.02 }), boss_fist: D(1.05, 0.1, 2, 3, 0.2, { duck: [0.4, 0.5] }), boss_break: D(1.15, 0.5, 1, 3, 0.25, { jit: 0, duck: [0.75, 2.4] }),
};
const one = (n, i = -1) => ({ n, i }), KIN = { limp: 'suction', old: 'jelly' };
/** 旧的叫法 → 现在放哪一声（i 指定第几个版本，不写就换着来） */
export const CUE = {
  clang: () => one('clang'), deny: () => one('deny'), skewer: () => one('skewer'), leap: (o) => one('leap', (o.dur ?? 0.3) > 0.55 ? 1 : 0), dash: () => one('leap', 2), thud: (o) => one('land', (o.vol ?? 0.7) > 0.85 ? 1 : 0), burn: () => one('burn'), freeze: () => one('freeze'), plop: () => one('splash', 0), bowl: () => one('land', 1), slice: (o) => one('slash', o.tip ? 3 : (o.n ?? 0) % 3), swing: (o) => one('swing', (o.len ?? 2) > 14 ? 3 : (o.len ?? 2) > 7 ? 2 : -2), click: () => one('tap'), pick: () => one('undo'), soul: () => one('grow'), charge: () => one('rattle'), death: () => one('lose'), victory: () => one('win'), open: () => one('crumble', 0), cutstone: (o) => one('crumble', (o.big ?? 1) > 2 ? 1 : 0), finisherHold: () => one('unlock'), finisherImpact: () => one('dock', 0), slam: () => one('dock', 1), ferry: () => one('haul'), hurt: () => one('land', 1), grass: (o, G) => one('step', G?.play?.isle?.lv?.def?.biome ?? 'meadow'),
  blip: (o) => ({ n: 'note', i: 0, semi: o.n }),
};
const SEMI = [0, 2, 4, 7, 9];
export class Tape {
  constructor(c, root = './assets/') { this.c = c; this.root = root; this.cuts = {}; this.last = {}; this.ok = false; this.amb = {}; this.load().catch(() => {}); }
  async grab(f) { const r = await fetch(this.root + f); if (!r.ok) throw new Error(f); const b = await r.arrayBuffer(); return new Promise((y, n) => { const p = this.c.decodeAudioData(b, y, n); p?.then?.(y, n); }); }
  async load() {
    const b = await this.grab('sfx.mp3'), x = b.getChannelData(0), sr = b.sampleRate; let t0 = 0; for (let i = 0, e = Math.min(x.length, sr * 0.45); i < e; i++) if (Math.abs(x[i]) > 0.3) { t0 = i / sr; break; } // 各家浏览器解 mp3 开头会多出一小段，听标记对齐
    for (const [n, L] of Object.entries(TAKES)) this.cuts[n] = L.map((q) => { if (!q) return null; const [s, d] = q, a = Math.max(0, Math.round((t0 + s) * sr)), k = Math.min(Math.round(d * sr), x.length - a), w = this.c.createBuffer(1, Math.max(1, k), sr); w.getChannelData(0).set(x.subarray(a, a + k)); return w; });
    this.ok = true;
  }
  /** 换着版本来，不连着放同一声。i：≥0 指定，-1 随便，-2 只在头两个里挑 */
  take(n, i = -1) { const L = this.cuts[n], ok = L?.map((b, k) => (b ? k : -1)).filter((k) => k >= 0) ?? []; if (!ok.length) return null; if (i >= 0) return L[ok.reduce((a, k) => (Math.abs(k - i) < Math.abs(a - i) ? k : a))]; const P = i === -2 ? ok.slice(0, 2) : ok; let k = P[(Math.random() * P.length) | 0]; if (P.length > 1 && k === this.last[n]) k = P[(P.indexOf(k) + 1) % P.length]; this.last[n] = k; return L[k]; }
  /** 游戏里喊一声 → { d 怎么放, b 波形, rate } */
  find(name, o, G) {
    if (!this.ok) return null; let q = CUE[name]?.(o, G) ?? (REEL[name] ? one(name, o.i ?? -1) : null), rate = 1, d;
    if (name === 'voice') { const k = KIN[o.k] ?? o.k; q = one(`${k}_${o.do}`, o.i ?? -1); d = REEL[o.do]; } if (!q) return null;
    if (q.n === 'step') { d = REEL.step; q = one(`step_${q.i}`); if (!this.cuts[q.n]) q.n = 'step_meadow'; } if (q.semi !== undefined) { const i = Math.max(0, q.semi); rate = 0.5 * 2 ** ((SEMI[i % 5] + 12 * Math.floor(i / 5)) / 12); } // 录的那声是高八度的 do
    const b = this.take(q.n, q.i); return b ? { d: d ?? REEL[q.n], b, rate, id: q.n } : null;
  }
  /** 岛上的环境声：换地方时慢慢换过去 */
  async place(biome, out, v = 0.5) {
    if (this.here === biome) return; this.here = biome; const c = this.c, old = this.air; this.air = null; if (old) { old.g.gain.setTargetAtTime(0, c.currentTime, 0.7); old.s.stop(c.currentTime + 4); } if (!biome) return;
    const b = await (this.amb[biome] ??= this.grab(`amb_${biome}.mp3`)).catch(() => null); if (!b || this.here !== biome) return; const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.loop = true; s.loopStart = 0.12; s.loopEnd = b.duration - 0.28; g.gain.value = 0; g.gain.setTargetAtTime(v, c.currentTime, 1.1); s.connect(g).connect(out); s.start(0, 0.12 + Math.random() * 3); this.air = { s, g };
  }
}
