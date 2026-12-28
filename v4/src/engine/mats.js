// 材质种类表。merge() 的部件写 m:'gold'，就把这一行编进顶点；想微调写 m:{k:'gold', rough:.4}。
// rough 粗糙  metal 金属  sss 透光（明暗交界变软、背光发亮）  emi 自发光（1 = 完全不受光，靠自己亮，能溢光）
// tex 表面花样（下面 TEX 的号）  amp 花样多重  rim 边缘光  coat 清漆（一层尖的湿亮高光）  ink 描边粗细倍数（0 不描）
export const TEX = { none: 1, stone: 2, wood: 3, cloth: 4, leather: 5, hair: 6, brushed: 7, grass: 8, dirt: 9, jelly: 10, ice: 11, fur: 12, slime: 13, skin: 14, eye: 15, glow: 16, leaf: 17, gem: 18, sand: 19, flag: 30, ghost: 31, sprig: 32, gel: 33, frost: 34, ember: 35, char: 36, wet: 37, snow: 38, mossy: 39 };
const row = (rough, metal, sss, emi, tex, amp, rim, coat, ink = 1) => ({ rough, metal, sss, emi, tex: TEX[tex], amp, rim, coat, ink });
export const KIND = {
  '': row(0.6, 0, 0.16, 0, 'none', 0.2, 0.5, 0.12), // 没写：上过哑光漆的手办
  skin: row(0.52, 0, 0.6, 0, 'skin', 0.2, 0.6, 0.1),
  cloth: row(0.8, 0, 0.2, 0, 'cloth', 0.12, 0.45, 0),
  leather: row(0.6, 0, 0.2, 0, 'leather', 0.15, 0.4, 0.1),
  hair: row(0.5, 0, 0.14, 0, 'hair', 0.7, 0.7, 0),
  gold: row(0.4, 0.12, 0.15, 0, 'brushed', 0.08, 0.5, 0.35),
  steel: row(0.3, 0.3, 0, 0, 'brushed', 0.12, 0.5, 0.4),
  iron: row(0.46, 0.85, 0, 0, 'stone', 0.5, 0.45, 0),
  stone: row(0.78, 0, 0.14, 0, 'stone', 0.22, 0.3, 0.04, 0.8),
  wood: row(0.7, 0, 0.14, 0, 'wood', 0.35, 0.35, 0.06, 0.8),
  bone: row(0.42, 0, 0.35, 0, 'none', 0.3, 0.4, 0.25),
  grass: row(0.9, 0, 0.4, 0, 'grass', 0.3, 0.2, 0, 0),
  leaf: row(0.7, 0, 0.75, 0, 'leaf', 0.5, 0.35, 0.04, 0),
  dirt: row(0.95, 0, 0.02, 0, 'dirt', 1, 0.16, 0, 0),
  sand: row(0.93, 0, 0.1, 0, 'sand', 0.8, 0.2, 0, 0),
  jelly: row(0.2, 0, 0.95, 0, 'jelly', 0.8, 0.7, 0.75),
  ice: row(0.16, 0, 0.8, 0, 'ice', 0.8, 0.75, 0.7),
  slime: row(0.24, 0, 0.7, 0, 'slime', 0.8, 0.65, 0.8),
  gem: row(0.1, 0, 0.6, 0.08, 'gem', 1, 0.7, 1),
  fur: row(0.95, 0, 0.3, 0, 'fur', 0.8, 1, 0),
  eye: row(0.12, 0, 0, 0, 'eye', 0, 0.15, 1, 0.5),
  glow: row(1, 0, 0, 1, 'glow', 0.5, 0, 0, 0.4),
  // 角色道具专用（着色在 skins.js）。flag/ghost/sprig 会跟风飘，飘多少由 merge 的 sway 写
  flag: row(0.9, 0, 0.3, 0, 'flag', 0, 0.6, 0),
  ghost: row(0.62, 0, 0.9, 0, 'ghost', 0, 0.9, 0.12, 0.8),
  sprig: row(0.66, 0, 0.8, 0, 'sprig', 0, 0.4, 0.05, 0),
  gel: row(0.12, 0, 0.9, 0, 'gel', 0.8, 0.5, 1),
  frost: row(0.12, 0, 0.7, 0, 'frost', 0.8, 0.8, 0.9),
  ember: row(0.6, 0, 0.6, 0, 'ember', 1, 0.5, 0.1),
  char: row(0.72, 0, 0, 0, 'char', 1, 0.6, 0.08),
  wet: row(0.3, 0, 0.55, 0, 'wet', 1, 0.7, 0.7),
  snow: row(0.85, 0, 0.7, 0, 'snow', 1, 0.6, 0),
  mossy: row(0.88, 0, 0.04, 0, 'mossy', 0.5, 0.35, 0, 0.8), // amp 越大苔越厚，0.5 正常
};
const b = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
/** 一行材质 → 顶点里那八个字节。aMat = 粗糙 金属 透光 自发光；aKind = 花样号 花样多重 边缘光 清漆；ink 走 aSmooth 的长短 */
export function pack(m) {
  const o = typeof m === 'string' || !m ? m ?? '' : m.k ?? '', base = KIND[o]; if (!base) throw new Error(`没有这种材质: ${o}`); const q = typeof m === 'object' && m ? { ...base, ...m } : base;
  return { mat: [b(q.rough), b(q.metal), b(q.sss), b(q.emi)], kind: [typeof q.tex === 'string' ? TEX[q.tex] : q.tex, b(q.amp), b(q.rim), b(q.coat)], ink: q.ink };
}
