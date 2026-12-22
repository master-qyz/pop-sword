// 程序化音乐：乐器（数学合成的采样）、十首曲谱（简谱字符串）、前瞻音序器。
// 全部接受任意 BaseAudioContext，可离线渲染。对外：SONGS、Bank（乐器库）、Player（一首曲子的演奏）。
//
// 分层（由局势驱动，见 audio.js 的 read）：base 主旋律+和声+轻伴奏 → drum 鼓 → bass 贝斯 → arp 琶音 → oct 主旋律八度 → top 二声部与大鼓
// 另有两层不看强度：sus 悬念（属音长弓 + 越走越密的秒针），beat 心跳
import { clamp01 } from './util.js';
import { hz } from './sfx.js';

const SR = 32000, TAU = Math.PI * 2;
let seed = 1; const rnd = () => ((seed = Math.imul(seed, 1664525) + 1013904223 | 0) >>> 0) / 2147483648 - 1;

// ———————————————————————— 乐器：f(Hz) → Float32Array ————————————————————————
/** 响度归一（最响的 100 毫秒 RMS 对齐到 rms；0 则按峰值归一）、柔限幅、首尾防爆音 */
function polish(x, rms = 0.2, tail = 0.12) {
  let m = 0, dc = 0; const n = x.length, W = Math.min(n, (SR * 0.1) | 0); for (let i = 0; i < n; i++) dc += x[i]; dc /= n;
  if (rms) for (let j = 0; j + W <= n && j < SR * 0.8; j += W) { let q = 0; for (let i = j; i < j + W; i++) q += (x[i] - dc) ** 2; m = Math.max(m, Math.sqrt(q / W)); } else for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(x[i] - dc));
  const g = (rms || 0.9) / (m || 1), e = (n * tail) | 0, s = 24;
  for (let i = 0; i < n; i++) { let v = (x[i] - dc) * g; const a = Math.abs(v); if (a > 0.6) v = Math.sign(v) * (0.6 + 0.35 * Math.tanh((a - 0.6) / 0.35)); x[i] = v * (i < s ? i / s : 1) * (i > n - e ? (n - i) / e : 1); }
  return x;
}
/** 拨弦（Karplus-Strong）：damp 越小越亮，pick 为拨弦点，nail 为义甲触弦声 */
function string(f, { len = 1.5, t60 = 1.8, soft = 0.3, pick = 0.17, nail = 0.12, damp = 0.28 }) {
  const n = (SR * len) | 0, x = new Float32Array(n), P = SR / f, D = P - damp, N = Math.max(2, Math.floor(D - 0.3)), fr = D - N, C = (1 - fr) / (1 + fr);
  const g = 10 ** (-3 * P / (t60 * SR)), d = new Float32Array(N), e = new Float32Array(N), pk = Math.max(1, Math.round(N * pick));
  let lp = 0; seed = 77; for (let k = 0; k < 2; k++) for (let i = 0; i < N; i++) { lp += (rnd() - lp) * (1 - soft); e[i] = lp; }
  let dc = 0; for (let i = 0; i < N; i++) dc += d[i] = e[i] - e[(i - pk + N) % N]; for (let i = 0; i < N; i++) d[i] -= dc / N;
  let p = 0, prev = 0, px = 0, py = 0, b1 = 0, b2 = 0, hp = 0;
  const w = TAU * 210 / SR, r = 0.985, bc = 2 * r * Math.cos(w);
  for (let i = 0; i < n; i++) {
    const o = d[p], y = g * ((1 - damp) * o + damp * prev); prev = o;
    const a = C * (y - py) + px; px = y; py = a; d[p] = a; if (++p >= N) p = 0;
    const b = o * 0.02 + bc * b1 - r * r * b2; b2 = b1; b1 = b; // 琴箱
    let s = o + b; if (i < 260) { const q = rnd(); s += (q - hp) * nail * (1 - i / 260); hp = q; }
    x[i] = s;
  }
  return polish(x);
}
/** 单周期波表：amp(泛音序号, Hz) → 幅度，超过奈奎斯特的不生成，天然无混叠 */
function table(f, amp) {
  const T = new Float32Array(1025), H = Math.min(48, Math.floor(SR * 0.44 / f)); let m = 0;
  for (let h = 1; h <= H; h++) { const a = amp(h, h * f); if (Math.abs(a) < 2e-3) continue; const w = TAU * h / 1024, ph = h * h * 0.7; for (let i = 0; i < 1024; i++) T[i] += a * Math.sin(w * i + ph); }
  T[1024] = T[0]; for (let i = 0; i < 1024; i++) m += T[i] * T[i]; m = Math.sqrt(m / 1024) || 1; for (let i = 0; i < 1025; i++) T[i] /= m * 1.41;
  return T;
}
/** 波表歌唱：dark 为稳态音色，lit 为起音/鼓气时的亮音色（按 litT 衰减或随 swell 渐强） */
function voice(f, { len = 2.4, a = 0.05, t60 = 0, dark, lit, litT = 0.2, cents = [0], vib = [5.3, 0, 0.25], breath = 0, scoop = 0, tail = 0.05 }) {
  const n = (SR * len) | 0, x = new Float32Array(n), A = table(f, dark), B = lit ? table(f, lit) : null, dec = t60 ? 6.91 / t60 : 0;
  seed = 99; const w = 2 * Math.sin(Math.PI * Math.min(f * 2, SR * 0.2) / SR);
  cents.forEach((c, vi) => {
    let ph = vi * 397.3 % 1024, inc = 0, dinc = 0, g = 0, dg = 0, l = 0, dl = 0; const base = f * 2 ** (c / 1200) * 1024 / SR;
    const at = (t) => { const v = vib[1] * clamp01((t - vib[2]) / 0.35) * Math.sin(TAU * (vib[0] + vi * 0.37) * t + vi * 2.1) + scoop * Math.exp(-t / 0.035); return base * 2 ** (v / 1200); };
    const ev = (t) => { const k = clamp01(t / a); return k * k * (3 - 2 * k) * Math.exp(-dec * t); }, lv = (t) => (B ? Math.exp(-t / litT) : 0);
    inc = at(0); g = ev(0); l = lv(0);
    for (let i = 0; i < n; i++) {
      if ((i & 63) === 0) { const t = (i + 64) / SR; dinc = (at(t) - inc) / 64; dg = (ev(t) - g) / 64; dl = (lv(t) - l) / 64; }
      inc += dinc; g += dg; l += dl; ph += inc; if (ph >= 1024) ph -= 1024;
      const j = ph | 0, r = ph - j; let s = A[j] + (A[j + 1] - A[j]) * r; if (B) s += (B[j] + (B[j + 1] - B[j]) * r - s) * l;
      x[i] += s * g;
    }
  });
  if (breath) { let lp = 0, bp = 0; for (let i = 0; i < n; i++) { const t = i / SR; lp += w * bp; bp += w * (rnd() - lp - bp * 0.5); x[i] += bp * breath * (clamp01(t / a) + 2.2 * Math.exp(-t / 0.03) * clamp01(t / 0.006)); } }
  return polish(x, 0.2, tail);
}
/** 模态共鸣（钟、木琴、铙钹）。modes: [比例, 幅度, T60] */
function modal(f, len, modes, { strike = 0, sc = 2500, bend = 0 } = {}) {
  const n = (SR * len) | 0, x = new Float32Array(n);
  for (const [r, a, t] of modes) {
    if (f * r > SR * 0.45) continue;
    const dc = 10 ** (-3 / (t * SR)); let ph = 0, g = a; const w = TAU * f * r / SR;
    for (let i = 0; i < n; i++) { x[i] += Math.sin(ph) * g; ph += bend ? w * (1 - bend * Math.exp(-i / (SR * 0.09))) : w; g *= dc; }
  }
  if (strike) { seed = 5; const q = 1 - Math.exp(-TAU * sc / SR); let lp = 0; for (let i = 0; i < 400; i++) { lp += (rnd() - lp) * q; x[i] += lp * strike * (1 - i / 400); } }
  return polish(x);
}
/** 鼓：音高下坠的鼓身 + 滤波噪声 */
function drum({ f0 = 150, f1 = 50, ft = 0.03, t60 = 0.35, len = 0.5, body = 1, drive = 1, over = 0, n = 0, nf = 2000, nq = 1, nt = 0.1, mode = 'bp', click = 0, bursts = 1, atk = 0 }) {
  const N = (SR * len) | 0, x = new Float32Array(N), w = 2 * Math.sin(Math.PI * nf / SR / 2), kd = 6.91 / t60, kn = 6.91 / nt;
  let ph = 0, po = 0, lp = 0, bp = 0; seed = 31;
  for (let i = 0; i < N; i++) {
    const t = i / SR, f = f1 + (f0 - f1) * Math.exp(-t / ft); ph += TAU * f / SR; po += TAU * f * 1.594 / SR;
    let s = body * (Math.sin(ph) + over * Math.sin(po) * Math.exp(-t * kd)) * Math.exp(-kd * t);
    if (n) {
      const z = rnd(); let hp = 0; for (let o = 0; o < 2; o++) { lp += w * bp; hp = z - lp - bp / nq; bp += w * hp; } // 二倍过采样，高频也稳
      let e = Math.exp(-kn * t); if (bursts > 1) { const b = Math.min(bursts - 1, Math.floor(t / 0.011)); e = b < bursts - 1 ? Math.exp(-(t - b * 0.011) * 260) : Math.exp(-kn * (t - b * 0.011)); }
      if (atk) e *= clamp01(t / atk); s += (mode === 'hp' ? hp : mode === 'lp' ? lp : bp) * n * e;
    }
    if (click && i < 90) s += click * (1 - i / 90) * rnd();
    x[i] = drive > 1 ? Math.tanh(s * drive) / drive : s;
  }
  return polish(x, 0);
}
const roll = (p, cut) => (h, f) => h ** -p / (1 + (f / cut) ** 3);
const peak = (f, c, w) => Math.exp(-(((f - c) / w) ** 2));
const formant = (list, p = 1.1, floor = 0.12) => (h, f) => h ** -p * (floor + list.reduce((s, [c, w, a]) => s + a * peak(f, c, w), 0));
const wind = (hs) => (h) => hs[h - 1] ?? 0;

// 每件乐器：b 造一个音；g 响度校准；sus 持续音（收音时淡出）；rel 收音秒；ring 弹拨自然余音上限
const INST = {
  guzheng: { b: (f) => string(f, { len: 1.7, t60: f > 500 ? 1.5 : 2.2, damp: 0.24, soft: 0.25, pick: 0.21, nail: 0.1 }), g: 1, ring: 1.7 },
  pipa: { b: (f) => string(f, { len: 0.9, t60: 0.75, damp: 0.2, soft: 0.12, pick: 0.11, nail: 0.3 }), g: 0.95, ring: 0.9 },
  ruan: { b: (f) => string(f, { len: 1.1, t60: 1, damp: 0.42, soft: 0.6, pick: 0.27, nail: 0.05 }), g: 0.95, ring: 1.1 },
  oud: { b: (f) => string(f, { len: 0.9, t60: 0.7, damp: 0.36, soft: 0.42, pick: 0.23, nail: 0.18 }), g: 0.95, ring: 0.9 },
  dizi: { b: (f) => voice(f, { a: 0.045, dark: wind([1, 0.42, 0.3, 0.1, 0.09, 0.05, 0.03]), lit: wind([0.7, 0.7, 0.5, 0.3, 0.2, 0.1]), litT: 0.07, vib: [5.4, 17, 0.22], breath: 0.13, scoop: -55 }), g: 0.8, sus: 1, rel: 0.07 },
  xiao: { b: (f) => voice(f, { a: 0.08, dark: wind([1, 0.2, 0.12, 0.03, 0.02]), vib: [4.7, 15, 0.3], breath: 0.22, scoop: -40 }), g: 0.95, sus: 1, rel: 0.12 },
  erhu: { b: (f) => voice(f, { a: 0.075, dark: formant([[620, 260, 1], [1350, 380, 0.75], [2700, 500, 0.4]], 0.75), vib: [5.9, 27, 0.16], breath: 0.05, scoop: -85 }), g: 0.85, sus: 1, rel: 0.09 },
  reed: { b: (f) => voice(f, { a: 0.05, dark: (h, x) => (h % 2 ? 1 : 0.4) * h ** -0.8 * (0.25 + peak(x, 950, 420) + 0.5 * peak(x, 2100, 600)), vib: [5.6, 24, 0.14], breath: 0.06, scoop: -110 }), g: 0.8, sus: 1, rel: 0.07 },
  bell: { b: (f) => modal(f, 1.6, [[1, 1, 1.5], [2.756, 0.32, 0.7], [5.404, 0.12, 0.3], [0.5, 0.12, 1.2]], { strike: 0.1 }), g: 0.8, ring: 1.6 },
  chime: { b: (f) => modal(f, 2, [[1, 1, 2], [1.5, 0.35, 1.2], [2.01, 0.4, 1.1], [2.98, 0.22, 0.7], [4.2, 0.1, 0.35]], { strike: 0.12, bend: 0.003 }), g: 0.8, ring: 2 },
  marimba: { b: (f) => modal(f, 0.7, [[1, 1, 0.65], [3.93, 0.3, 0.16], [9.2, 0.1, 0.05]], { strike: 0.12, sc: 1500 }), g: 0.95, ring: 0.7 },
  bass: { b: (f) => voice(f, { len: 1.1, a: 0.004, t60: 1.6, dark: roll(1.5, 420), lit: roll(1, 1500), litT: 0.1, tail: 0.1 }), g: 1.25, sus: 1, rel: 0.05, sr: 1 },
  growl: { b: (f) => voice(f, { len: 1, a: 0.004, t60: 1.5, dark: roll(0.9, 700), lit: roll(0.6, 2600), litT: 0.12, cents: [-7, 7], tail: 0.1 }), g: 1, sus: 1, rel: 0.04 },
  synth: { b: (f) => voice(f, { len: 0.7, a: 0.003, t60: 0.6, dark: roll(1.6, 900), lit: roll(0.8, 4200), litT: 0.05, cents: [-6, 6] }), g: 0.85, ring: 0.7 },
  brass: { b: (f) => voice(f, { len: 1.6, a: 0.03, t60: 4, dark: roll(1, 1500), lit: roll(0.7, 3400), litT: 0.14, cents: [-5, 5], vib: [5.2, 8, 0.3], scoop: -30 }), g: 0.85, sus: 1, rel: 0.09 },
  strings: { b: (f) => voice(f, { len: 3.2, a: 0.22, dark: roll(1.05, 1700), cents: [-9, 0, 8], vib: [5, 7, 0.1] }), g: 0.8, sus: 1, rel: 0.28 },
  choir: { b: (f) => voice(f, { len: 3.2, a: 0.2, dark: formant([[660, 200, 1], [1080, 240, 0.7], [2600, 420, 0.22]], 0.6, 0.06), cents: [-11, 1, 10], vib: [4.8, 15, 0.1], breath: 0.05 }), g: 0.85, sus: 1, rel: 0.3 },
  organ: { b: (f) => voice(f, { len: 2.4, a: 0.03, dark: wind([1, 0.7, 0.25, 0.5, 0.05, 0.16, 0, 0.22]), cents: [-3, 3], breath: 0.03 }), g: 0.75, sus: 1, rel: 0.09 },
  glass: { b: (f) => voice(f, { len: 3.2, a: 0.35, dark: wind([1, 0.05, 0.28, 0, 0.1]), cents: [-6, 5], vib: [3.6, 9, 0.1] }), g: 0.95, sus: 1, rel: 0.35 },
};
const DRUM = {
  kick: () => drum({ f0: 170, f1: 47, ft: 0.022, t60: 0.34, len: 0.4, drive: 1.6, click: 0.25 }),
  snare: () => drum({ f0: 240, f1: 178, t60: 0.13, len: 0.24, body: 0.55, n: 0.8, nf: 2600, nq: 0.7, nt: 0.18 }),
  clap: () => drum({ body: 0, n: 1, nf: 1500, nq: 1.4, nt: 0.17, len: 0.26, bursts: 4 }),
  hat: () => drum({ body: 0, n: 1, nf: 7400, nq: 0.9, mode: 'hp', nt: 0.055, len: 0.08 }),
  ohat: () => drum({ body: 0, n: 1, nf: 7000, nq: 0.9, mode: 'hp', nt: 0.24, len: 0.26 }),
  shaker: () => drum({ body: 0, n: 1, nf: 5200, nq: 1.6, nt: 0.09, len: 0.12, atk: 0.018 }),
  crash: () => drum({ body: 0, n: 1, nf: 5200, nq: 0.6, mode: 'hp', nt: 1.7, len: 1.7 }),
  taiko: () => drum({ f0: 118, f1: 66, ft: 0.05, t60: 0.75, len: 0.85, over: 0.35, drive: 1.3, n: 0.5, nf: 420, nq: 0.8, mode: 'lp', nt: 0.09, click: 0.12 }),
  tom: () => drum({ f0: 215, f1: 138, ft: 0.04, t60: 0.36, len: 0.42, over: 0.4, n: 0.3, nf: 900, mode: 'lp', nt: 0.06, click: 0.1 }),
  rim: () => modal(1750, 0.09, [[1, 1, 0.06], [1.62, 0.6, 0.04], [2.9, 0.35, 0.025]], { strike: 0.35, sc: 5000 }),
  wood: () => modal(860, 0.16, [[1, 1, 0.11], [2.41, 0.35, 0.06]], { strike: 0.2, sc: 2600 }),
  woodlo: () => modal(610, 0.18, [[1, 1, 0.13], [2.41, 0.35, 0.06]], { strike: 0.2, sc: 2200 }),
  dum: () => drum({ f0: 128, f1: 82, ft: 0.03, t60: 0.42, len: 0.5, over: 0.18, click: 0.1 }),
  tek: () => drum({ f0: 620, f1: 460, ft: 0.02, t60: 0.06, len: 0.13, body: 0.5, n: 0.9, nf: 2700, nq: 1.8, nt: 0.075, click: 0.3 }),
  zill: () => modal(3150, 0.45, [[1, 0.8, 0.4], [1.48, 0.6, 0.32], [2.09, 0.35, 0.2]], { strike: 0.1, sc: 7000 }),
  sleigh: () => drum({ body: 0, n: 1, nf: 6400, nq: 7, nt: 0.13, len: 0.16, atk: 0.006 }),
  gong: () => modal(196, 1.6, [[1, 1, 1.4], [1.52, 0.7, 1.1], [2.31, 0.6, 0.8], [2.98, 0.42, 0.6], [4.12, 0.3, 0.4]], { strike: 0.12, bend: 0.05 }),
};
const DG = { kick: 0.85, snare: 0.55, clap: 0.55, hat: 0.34, ohat: 0.3, shaker: 0.32, crash: 0.36, taiko: 0.72, tom: 0.6, rim: 0.32, wood: 0.36, woodlo: 0.36, dum: 0.9, tek: 0.62, zill: 0.12, sleigh: 0.3, gong: 0.4 };

// ———————————————————————— 曲谱 ————————————————————————
// 简谱：1-7 为 do 到 si，' 高八度，, 低八度，b/# 变音，0 休止；每个记号默认八分音符，「-」延长一个八分，「_」减半。
// 前缀 ~ 按滑（从下方滑入），尾缀 * 轮指。「|」分小节。
// 和弦：1..6 为大调顺阶三和弦，5s 为挂二（避开变宫），4m/b2/b7/3M/2M 见 CH；「/」一小节两个和弦。
const CH = { 1: [0, 4, 7], 2: [2, 5, 9], 3: [4, 7, 11], 4: [5, 9, 12], 5: [7, 11, 14], 6: [9, 12, 16], '5s': [7, 9, 14], '3M': [4, 8, 11], '4m': [5, 8, 12], b2: [1, 5, 8], b7: [10, 13, 17], '1s': [0, 7, 14], '2s': [2, 7, 9], '6s': [9, 14, 16] };
// 节奏型：x 重、o 中、- 轻、. 空；琶音数字为和弦音序号（3 起进入高八度）；贝斯 r 根 f 五 o 八度 _ 延续
export const SONGS = {
  // 标题：D 宫。主题动机「5, 1 2」一句比一句多一个音——越斩越长
  title: {
    bpm: 84, key: 62, fix: 0.45, lead: ['guzheng', 'dizi', 'guzheng', 'xiao'], oct: 'xiao', octs: 0, pad: 'strings', comp: 'ruan', arp: 'guzheng', bass: 'bass', form: 'ABAB', wet: 0.5,
    mix: { lead: 1.3, pad: 1, comp: 1.1, bass: 0.91, arp: 0.89, oct: 1, harm: 1, drum: 0.74 },
    A: { m: '5, 1 2 - - - - - | 5, 1 2 3 - - - - | 5, 1 2 3 ~5 - - - | 6 5 3 5 2 - - - | 5, 1 2 - 3 2 1 - | 5, 1 2 3 5 - 6 - | ~1\' - 6 5 3 - 2 3 | 1 - - - - - 0 0', c: '1 1 6 5s 1 6 4/5s 1' },
    B: { m: '6 - - 5 6 1\' - - | 5 - - 3 5 - - - | 6 - - 5 6 1\' 2\' - | ~3\' - 2\' 1\' 2\' - - - | 3\' - - 2\' 1\' - 6 - | 5 6 1\' - 6 5 3 - | 2 - 3 5 3 2 1 6, | 1 - - - - - - -', c: '4 1 4 5s 6 4 2/5s 1' },
    compP: '0...2...1...2...', arpP: '0.1.2.3.4.3.2.1.', bassP: 'r_____..f_____..',
    perc: { base: { zill: 'x...............' }, drum: { taiko: 'x.........o.....', shaker: 'o.-.o.-.o.-.o.-.', wood: '....-.......-..-' } }, fill: { taiko: 'x.....o...o.o.xx' },
  },
  // 草原：G 宫，蹦蹦跳跳的赶集小调
  meadow: {
    bpm: 124, key: 67, swing: 0.16, lead: ['pipa', 'dizi', 'pipa', 'guzheng'], oct: 'dizi', octs: 0, pad: 'strings', comp: 'ruan', arp: 'marimba', bass: 'bass', form: 'ABAC', wet: 0.25,
    mix: { lead: 1.2, pad: 0.73, comp: 1.1, bass: 0.95, arp: 1.1, oct: 1.3, harm: 1.4, drum: 0.95 },
    A: { m: '5 3 5 6 ~1\' - 6 5 | 3 5 3 2 1 - - 0 | 5 3 5 6 1\' - 2\' 1\' | 6 1\' 6 5 ~6 - - 0 | 5 3 5 6 ~1\' - 6 5 | 3 5 3 2 1 - 6, 1 | 2 - 3 5 3 2 1 6, | 1 - - 5_ 6_ 1\' - 0 0', c: '1 1 6 4 1 1 2/5s 1' },
    B: { m: '~3\' - 2\' 1\' 2\' - 1\' 6 | 1\' - 6 5 6 - - 0 | 5 6 1\' 2\' ~3\' - 2\' 1\' | 2\' - - 3\' 2\'* - - 0 | 3\' - 2\' 1\' 2\' - 1\' 6 | 1\' 6 5 3 5 - 3 5 | 6 5 3 2 3 5 2 3 | 1 - 1\' - 1 - 0 0', c: '6 4 1 5s 6 1 4/5s 1' },
    C: { m: '6 - 5 6 3 - 5 3 | 2 - 3 2 1 - - 0 | 6 - 5 6 ~1\' - 6 1\' | 2\' - 1\' 2\' 3\' - - 0 | 3\' 2\' 1\' - 2\' 1\' 6 - | 1\' 6 5 - 6 5 3 - | 2 3 5 6 5 - 3 2 | 1 - - - 5, 6, 1 2', c: '4 1 4 5s 6 1 2/5s 1' },
    compP: '0...1.2.0...1.2.', arpP: '3.4.5.4.3.4.6.4.', bassP: 'r_...r_.f_..r_f.',
    perc: { base: { shaker: 'x.-.o.-.x.-.o.--', wood: '..o...o...o..o..' }, drum: { kick: 'x.....x.x.......', clap: '....x.......x...', hat: '..x...x...x...x.', woodlo: '......-..-......' }, top: { taiko: 'x..x..x.....o.o.', ohat: '..x...x...x...x.' } },
    fill: { snare: '........o.o.xoxx', tom: '....x.x.........' },
  },
  // 森林：D 羽，八六拍，暮色里会跳舞的木头
  forest: {
    bpm: 100, beat: 6, steps: 12, key: 65, lead: ['xiao', 'erhu', 'xiao', 'erhu'], oct: 'guzheng', octs: 12, pad: 'glass', comp: 'marimba', arp: 'guzheng', bass: 'bass', form: 'ABACAB', wet: 0.5,
    mix: { lead: 0.88, pad: 0.75, comp: 1.2, bass: 0.78, arp: 0.82, oct: 1.2, harm: 1.4, drum: 0.87 },
    A: { m: '6, - 1 2 - 3 | ~5 - 3 2 - - | 3 - 2 1 - 2 | 6, - - - - 0 | 6, - 1 2 - 3 | 5 - 6 ~1\' - 6 | 5 - 3 2 3 1 | 6, - - - - 0', c: '6 5 1 6 6 4 5 6' },
    B: { m: '~6 - 6 6 - 5 | 3 - 5 6 - - | 1\' - 1\' 1\' - 6 | 5 - 6 3 - - | 6 - 7 1\' - 7 | 6 - 5 3 - 5 | 2 - 3 5, - 1 | 6, - - - - 0', c: '4 6 4 1 4 6 5 6' },
    C: { m: '3 - 3 3 - 2 | 1 - 2 3 - - | 2 - 2 2 - 1 | 6, - 1 2 - - | 3 - 5 6 - 5 | ~6 - 1\' 7 - 6 | 5 - 3 2 - 5, | 6, - - - - 0', c: '1 6 5 4 1 4 5 6' },
    compP: '0...2.1...3.', arpP: '3.4.5.6.5.4.', bassP: 'r___..f_..r_',
    perc: { base: { wood: 'x..-..o..-..', shaker: '..-...-...-.' }, drum: { taiko: 'x.....o...x.', rim: '......x.....', shaker: 'x.-.o.x.-.o.' }, top: { tom: 'x...x...x...', zill: 'x.....x.....', clap: '......x.....' } },
    fill: { tom: 'x..x..x.x.xx' },
  },
  // 沙漠：E 弗里几亚属音阶 + 达布卡鼓，烈日下的驼铃
  desert: {
    bpm: 114, key: 64, scale: [0, 4, 5, 7, 10], swing: 0.08, lead: ['oud', 'reed', 'oud', 'reed'], oct: 'pipa', octs: 12, pad: 'strings', comp: 'ruan', arp: 'oud', bass: 'bass', form: 'ABAC', wet: 0.3,
    mix: { lead: 1.2, pad: 0.74, comp: 1.1, bass: 0.86, arp: 1.2, oct: 1.2, harm: 1.6, drum: 1.1 },
    A: { m: '1 1_ b2_ 3 - 4 3 b2 1 | b2 3 b2 1 b7, - 1 - | 3 3_ 4_ ~5 - b6 5 4 3 | 4 3 b2 3 1* - - 0 | 1 1_ b2_ 3 - 4 3 b2 1 | b2 3 4 5 ~b6 - 5 - | b7 b6 5 4 5 4 3 b2 | 1 - b2_ 1_ b7, 1* - - 0', c: '1 b7/1 1 b2/1 1 4m b7 1' },
    B: { m: '~1\' - b7 b6 5* - - 0 | b6 b7 b6 5 4 - 5 - | 1\' - b2\' 1\' b7 b6 5 - | 4 5 4 3 b2 - - 0 | 3 4 5 - 5 4 3 4 | 5 b6 5 4 3 - b2 3 | 4 3 b2 1 b7, 1 b2 3 | 1 - - 1_ 1_ 1 - 0 0', c: '1 4m 1 b2 1 1 b7 1' },
    C: { m: '~5 - - 4_ 5_ b6 - 5 - | 4 - 3 4 5* - - 0 | 4 - - 3_ 4_ 5 - 4 - | 3 - b2 3 1 - - 0 | b6 - - 5_ b6_ b7 - b6 - | 5 4 3 4 5* - - - | 4 b6 5 4 3 b2 1 b2 | 1 - - - 1_ b2_ 3 4 3', c: '1 4m b7 1 b2 1 b2 1' },
    compP: '0..0..1.0..0..2.', arpP: '3..5..4.3.54..3.', bassP: 'r__...r_..f_r_..',
    perc: { base: { tek: '..o...-...o.-...', zill: 'x...-...o...-...' }, drum: { dum: 'x.......x.......', tek: '..x...x-....x-.-', shaker: 'x.-.o.-.x.-.o.--' }, top: { taiko: 'x..x....x..x..o.', clap: '....x.......x...' } },
    fill: { tek: 'x.xxx.xxx.xxxxxx', dum: 'x...x...x..x..x.' },
  },
  // 冰原：C 商，半拍律动的编钟与长笛，空旷透亮
  ice: {
    bpm: 98, key: 70, lead: ['bell', 'xiao', 'chime', 'erhu'], leadO: [0, 0, 0, -12], oct: 'erhu', octs: -12, pad: 'glass', comp: 'chime', arp: 'bell', bass: 'bass', form: 'ABAC', wet: 0.6, echo: 0.3, gain: 0.9,
    mix: { lead: 1.6, pad: 0.86, comp: 1.2, bass: 0.79, arp: 1, oct: 1.1, harm: 1.2, drum: 0.83 },
    A: { m: '2 - 3 5 6 - - - | 5 - 3 2 5 - - - | 2 - 3 5 6 - 1\' - | 2\' - - - - - 1\' 6 | 1\' - 6 5 6 - 5 3 | 5 - 3 2 3 - - - | 2 3 5 - 3 2 1 6, | 2 - - - - - - 0', c: '2 1 4 5s 4 1 4/5s 2' },
    B: { m: '2\' - - 1\' 6 - 1\' - | 2\' 3\' 2\' 1\' 6 - - - | 1\' - - 6 5 - 6 - | 1\' 2\' 1\' 6 5 - - - | 6 - 1\' 6 5 - 3 5 | 6 - 5 3 2 - - - | 1 2 3 5 6 5 3 1 | 2 - - - - - - 0', c: '2 5s 4 1 4 2 4/5s 2' },
    C: { m: '6 - 5 - 3 - 5 - | 6 - - - - - - - | 1\' - 6 - 5 - 3 - | 2 - - - - - 3 5 | 6 - 5 - 3 - 5 - | 1\' - 2\' - 3\' - - - | 2\' - 1\' - 6 - 1\' - | 2\' - - - - - - 0', c: '4 6 1 5s 4 1 5s 2' },
    compP: '0.......2...1...', arpP: '3.5.4.6.5.7.6.4.', bassP: 'r_______..r_f_..',
    perc: { base: { sleigh: 'x...o...x...o...' }, drum: { kick: 'x.........x.....', snare: '........x.......', hat: 'x.-.o.-.x.-o-.-.' }, top: { taiko: 'x.....o...x.....', shaker: 'x-o-x-o-x-o-x-o-', ohat: '......x.......x.' } },
    fill: { snare: '........x..o.oxx', tom: '....o.o.........' },
  },
  // 天城：C 羽带升 sol（和声小调），管风琴与行军鼓，庄严又紧迫
  castle: {
    bpm: 132, key: 63, lead: ['pipa', 'brass', 'pipa', 'erhu'], leadO: [0, 0, 0, 0], oct: 'dizi', octs: 12, pad: 'organ', comp: 'guzheng', arp: 'guzheng', bass: 'growl', form: 'ABAC', wet: 0.45,
    mix: { lead: 1.2, pad: 0.82, comp: 0.61, bass: 0.84, arp: 0.81, oct: 0.86, harm: 1.4, drum: 0.76 },
    A: { m: '6 - 3 6 ~1\' - 7 6 | #5 - 3 #5 7 - - 0 | 6 - 3 6 1\' - 2\' 1\' | 7 1\' 7 6 #5 - 3 - | 1\' - 6 1\' ~3\' - 2\' 1\' | 2\' - 1\' 7 1\' - 6 - | 4 6 1\' 6 7 #5 3 #5 | 6 - - 6_ 6_ 6 - 0 0', c: '6 3M 6 3M 6 5/6 4/3M 6' },
    B: { m: '~3\' - - 2\' 1\' - 7 1\' | 2\' - - 1\' 7 - - 0 | 1\' - - 7 6 - 5 6 | 4 5 6 1\' 7 - 3 - | 3\' - - 2\' 1\' - 7 1\' | 2\' - 4\' 3\' 2\' - 1\' 2\' | 1\' 7 6 4 3 - #5 7 | 6 - - 3_ #5_ 6 - 0 0', c: '1 5 4 4/3M 1 2 4/3M 6' },
    C: { m: '6, - - - 3 - - - | 2 - 1 2 3 - - - | 4 - - - 3 - 2 1 | 7, - 1 2 7, - - - | 6, - - - 3 - - - | 5 - 4 3 4 - - - | 6 - 4 2 7, - 3 #5 | 6, - - - 3_ 6_ 1\'_ 7_ 6 3', c: '6 1 4 3M 6 1/4 2/3M 6' },
    compP: '0.2.1.2.0.2.1.2.', arpP: '3.45.43.65.45.43', bassP: 'r_r.r_r.r_r.f_r.',
    perc: { base: { rim: 'x..o..x.x..o.oo.', taiko: 'o...............' }, drum: { kick: 'x...x...x...x...', snare: '....x..-....x.o-', hat: 'x.o.x.o.x.o.x.o.' }, top: { taiko: 'x..xx..x..x.x.x.', ohat: '..x...x...x...x.', zill: 'x...............' } },
    fill: { snare: 'x.xxx.xxx.xxxxxx', taiko: 'x...x...x..x..x.' },
  },
  // 渡口：F 宫船歌，八六拍一摇一晃。主题终于唱成了完整的一句
  ferry: {
    bpm: 68, beat: 6, steps: 12, key: 65, fix: 0.3, lead: ['guzheng', 'xiao'], oct: 'xiao', octs: 0, pad: 'strings', comp: 'ruan', arp: 'guzheng', bass: 'bass', form: 'AB', wet: 0.5,
    mix: { lead: 1.25, pad: 0.9, comp: 1.1, bass: 0.8, arp: 0.8, oct: 1, harm: 1, drum: 0.6 },
    A: { m: '5, - 1 2 - 3 | ~5 - 3 2 - - | 5, - 1 2 - 5 | 3 - - - - 0 | 6 - 5 3 - 5 | ~6 - 1\' 5 - 3 | 2 - 3 5 - 2 | 1 - - - - 0', c: '1 5s 4 1 4 6 5s 1' },
    B: { m: '1\' - 6 5 - 6 | 1\' - 2\' 6 - - | 5 - 6 3 - 5 | 2 - - - 3 5 | 6 - 1\' 2\' - 1\' | ~3\' - 2\' 1\' - 6 | 5 - 3 2 - 3 | 1 - - - - 0', c: '4 2 1 5s 4 6 5s 1' },
    compP: '0...1.2...1.', arpP: '3.4.5.6.5.4.', bassP: 'r_____f_____',
    perc: { base: { shaker: 'o..-..o..-..', woodlo: '......-.....' }, drum: { dum: 'o.........-.', zill: 'x...........' } }, fill: { wood: '......-.-.o.' },
  },
  // Boss：E 羽，琵琶轮指催命，大鼓十六分
  boss: {
    bpm: 148, key: 67, floor: 0.32, lead: ['pipa', 'brass', 'pipa', 'reed'], leadO: [0, 0, 0, 0], oct: 'brass', octs: -12, pad: 'strings', comp: 'oud', arp: 'synth', bass: 'growl', form: 'ABACAB', wet: 0.22, crash: 1,
    mix: { lead: 1, pad: 0.81, comp: 0.82, bass: 0.84, arp: 0.8, oct: 1.3, harm: 1.5, drum: 0.55 },
    A: { m: '6, 6,_ 1_ 2 6, ~3 - 2 1 | 6, 6,_ 1_ 2 1 6,* - 5, - | 6, 6,_ 1_ 2 6, ~5 - 3 2 | 3 2 1 2 6,* - - 0 | 6, 6,_ 1_ 2 6, 3 - 5 6 | ~1\' - 6 5 6 - 5 3 | 5 3 2 3 1 2 6, 1 | 6, - 6, - 6, 5, 6, 0', c: '6 6/5 6 5/6 6 4 5 6' },
    B: { m: '6* - - 5 6 - 1\' - | ~2\' - 1\' 6 5 - 3 - | 5* - - 3 5 - 6 - | 1\' 6 5 3 2 - - 0 | 6* - - 5 6 - 1\' - | 2\' - ~3\' 2\' 1\' - 6 - | 5 6 1\' 6 5 3 2 3 | 6, - 6,_ 6,_ 6, 6, - 0 0', c: '4 5 1 4/5 4 5 1/5 6' },
    C: { m: '6, 6, 0 6,_ 6,_ 6, 0 1 2 | 6, 6, 0 6,_ 6,_ 6, 0 5, 3, | 6, 6, 0 6,_ 6,_ 6, 0 3 5 | 6 - 5 3 2 - 1 2 | 3 3 0 3_ 3_ 3 0 5 6 | 2 2 0 2_ 2_ 2 0 3 1 | 6, 1 2 3 5 3 5 6 | 6* - - - 6_ 5_ 3_ 2_ 1 2', c: '6 6 6 5 1 5 6/5 6' },
    compP: '0.0.2.0.1.0.2.0.', arpP: '3.35.36.35.34.35', bassP: 'r.rr.rr.r.rr.rf.',
    perc: { base: { taiko: 'x.....x...x.....', rim: 'x-o-x-o-x-o-x-o-' }, drum: { kick: 'x.x...x.x.x...x.', snare: '....x.......x..-', hat: 'x.x.x.x.x.x.x.x.' }, top: { taiko: 'x.ox.ox.x.ox.oxx', ohat: '..x...x...x...x.', clap: '....x.......x...' } },
    fill: { taiko: 'x.xxx.xxx.xxxxxx', snare: '....x...x.x.xxxx' },
  },
  // 终章：D 羽起，B 段转 F 宫高唱标题主题，最后绕回小调
  final: {
    bpm: 154, key: 65, floor: 0.45, lead: ['brass', 'pipa', 'erhu', 'brass', 'dizi', 'pipa'], leadO: [0, 0, 0, 0, 12, 0], oct: 'erhu', octs: 12, pad: 'choir', comp: 'pipa', arp: 'guzheng', bass: 'growl', form: 'ABACAB', wet: 0.4, crash: 1,
    mix: { lead: 1.1, pad: 0.77, comp: 0.64, bass: 0.7, arp: 0.67, oct: 0.99, harm: 1.4, drum: 0.54 },
    A: { m: '6, - ~3 - 2_ 3_ 2 1 2 | 3 - 1 - 6, - - 0 | 6, - ~3 - 5_ 6_ 5 3 5 | 6 - 5 3 #5 - - 0 | 6 - ~1\' - 7_ 1\'_ 7 6 5 | 6 - 3 - 2 3 1 2 | 4 - 3 2 3 - #5 7 | 6 - - 6_ 6_ 6 - 0 0', c: '6 6 6/1 4/3M 6/5 4/5 2/3M 6' },
    B: { m: '5, 1 ~2 - 5, 1 2 3 | 3 - 5, 1 2 3 ~5 - | 5, 1 2 3 5 - 6 5 | 6 - 5 3 2 - - - | 5, 1 2 3 5 6 ~1\' - | 2\' - 1\' 6 1\' - 5 - | 6 - 1\' 6 5 - 3 2 | 1 - - - 3 - #5 7', c: '1 1 1/4 2/5 1/4 5/1 4/5 1/3M' },
    C: { m: '6 - - - 5 - - - | 3 - - - - - 5 6 | 1\' - - - 7 - 6 - | 5 - - - - - - - | 4 - - - 6 - 1\' - | ~3\' - - - 2\' - 1\' - | 7 - 1\' 2\' 7 - #5 - | 6* - - - 3 #5 7 3\'', c: '4 1 4 1 2 6 3M 6/3M' },
    compP: '0.0.1.0.2.0.1.0.', arpP: '3.45.64.35.46.54', bassP: 'r.rrr.rrr.rrr.fr',
    perc: { base: { taiko: 'x.....o.x.o.....', shaker: 'x-o-x-o-x-o-x-o-' }, drum: { kick: 'x..x..x.x..x..x.', snare: '....x..-....x.-o', hat: 'x.x.x.x.x.x.x.x.' }, top: { taiko: 'x.oxx.ox.xoxx.xx', ohat: '..x...x...x...x.', clap: '....x.......x...', gong: 'x...............' } },
    fill: { taiko: 'xxx.xxx.xxx.xxxx', snare: 'x...x...x.x.xxxx' },
  },
  // 夜曲：升 F 羽，四踩电子国风，回声里一路向前。天象「月黑」罩住哪座岛，哪座岛就换成它
  night: {
    bpm: 126, key: 69, lead: ['guzheng', 'dizi', 'pipa', 'synth'], leadO: [0, 0, 0, 0], oct: 'synth', octs: 12, pad: 'choir', comp: 'synth', arp: 'synth', bass: 'growl', form: 'ABACAB', wet: 0.35, echo: 0.42, pump: 0.55,
    mix: { lead: 1, pad: 0.61, comp: 1.2, bass: 1.1, arp: 1.1, oct: 1.3, harm: 1.6, drum: 0.82 },
    A: { m: '6, 1 2 3 - 2 3 5 | 3 - 2 1 2 - - 0 | 6, 1 2 3 - 5 6 5 | 3 - 5 3 2 - 1 2 | 6, 1 2 3 - 2 3 5 | ~6 - 5 3 5 - 3 2 | 1 2 3 5 3 2 1 2 | 6, - - - - - 0 0', c: '4 5s 6 1 4 5s 1/5s 6' },
    B: { m: '~6 - 1\' 6 5 - 3 5 | 6 - - 1\'_ 6_ 5 - - 0 | 3 - 5 3 2 - 1 2 | 3 - - 5_ 3_ 2 - - 0 | 6 - 1\' 6 5 - 3 5 | ~1\' - 2\' 1\' 6 - 5 6 | 5 3 2 3 5 3 2 1 | 6, - - - - - 0 0', c: '4 5s 1 6s 4 2 1/5s 6' },
    C: { m: '3 - - - - 2 1 2 | 3 - - - - 5 3 2 | 1 - - - - 6, 1 2 | 6, - - - - 0 0 0 | 3 - - - - 5 6 1\' | ~6 - - - - 5 3 5 | 2 - 3 - 5 - 3 2 | 3 - - - - - - 0', c: '1 1 4 6 6 4 5s 6s' },
    compP: '..0...1...0...2.', arpP: '3.4.6.5.4.7.5.4.', bassP: '..r_..r_..r_..f_',
    perc: { base: { shaker: 'x-o-x-o-x-o-x-o-', kick: 'x.......x.......' }, drum: { kick: 'x...x...x...x...', clap: '....x.......x...', hat: '..x...x...x...x.' }, top: { taiko: 'x..x..x....x..o.', ohat: '..x...x...x...x.', wood: '...o..o....o..o.' } },
    fill: { snare: '....x...x.x.xxxx', taiko: 'x...x...x..x..xx' },
  },
};

// ———————————————————————— 编译：曲谱 → 每个十六分步的事件表 ————————————————————————
const DEG = [null, 0, 2, 4, 5, 7, 9, 11];
/** 一段旋律 → [{ s 起始步, d 步数, m 距 do 的半音, slide, trem }] */
function parse(str, bar = 16) {
  const out = []; let s = 0;
  str.split('|').forEach((b, i) => {
    for (const k of b.trim().split(/\s+/)) {
      if (k === '-') { const l = out[out.length - 1]; if (l && l.s + l.d === s) l.d += 2; s += 2; continue; }
      const [, sl, acc, n, oc, half, tr] = /^(~)?([b#])?([0-7])([',]*)(_)?(\*)?$/.exec(k), d = half ? 1 : 2;
      if (n !== '0') out.push({ s, d, m: DEG[n] + (acc === '#' ? 1 : acc === 'b' ? -1 : 0) + 12 * (oc.split("'").length - oc.split(',').length), slide: !!sl, trem: !!tr });
      s += d;
    }
    if (s !== (i + 1) * bar) throw new Error(`第 ${i + 1} 小节长度不对：${b}`);
  });
  return { notes: out, steps: s };
}
const VEL = { x: 1, o: 0.62, '-': 0.34 };
const LAYER = { lead: 'base', pad: 'base', comp: 'base', bass: 'bass', arp: 'arp', oct: 'oct', harm: 'top', sus: 'sus' };
const instOf = (S, part) => (part === 'harm' ? S.oct : part === 'sus' ? 'strings' : S[part]);
/** 层的开启区间：强度到 a 开始进、b 全开 */
const GATE = { base: [-2, -1], drum: [0.02, 0.08], bass: [0.09, 0.14], arp: [0.2, 0.27], oct: [0.36, 0.43], top: [0.56, 0.66] };
const SIDE = ['sus', 'beat']; // 不看强度、由局势直接给音量的层
const TICK = ['x...o...x...o...', 'x.-.o.-.x-o-xoxx'], THUMP = { 0: 1.6, 2: 0.9 }; // 秒针两小节一轮；心跳"咚哒"
const cache = new Map();
/** 把 do=key 的和弦按 lo 为下限排成升序音列，取第 i 个（超出向上翻八度） */
const chordTone = (ch, key, lo, i) => { const a = ch.map((c) => lo + ((key + c - lo) % 12 + 12) % 12).sort((x, y) => x - y); return a[i % 3] + 12 * Math.floor(i / 3); };

function compile(name) {
  if (cache.has(name)) return cache.get(name);
  const S = SONGS[name], bar = S.steps ?? 16, sec = {}, dom = 74 + ((S.key + 7 - 74) % 12 + 12) % 12;
  for (const id of new Set(S.form)) {
    const { notes, steps } = parse(S[id].m, bar), bars = steps / bar, ev = Array.from({ length: steps }, () => []);
    const chords = S[id].c.split(' ').map((c) => c.split('/').map((x) => CH[x])), at = (s) => { const c = chords[(s / bar) | 0]; return c[c.length > 1 && s % bar >= bar / 2 ? 1 : 0]; };
    if (chords.length !== bars || chords.flat().some((c) => !c)) throw new Error(`${name}.${id} 和弦数不对`);
    const add = (s, part, midi, d, v, x) => ev[s].push({ part, layer: LAYER[part], midi, d, v, ...x });
    for (const n of notes) {
      const m = S.key + n.m, acc = n.s % bar === 0 ? 1 : n.s % (S.beat ?? 4) === 0 ? 0.92 : 0.82, x = { slide: n.slide, trem: n.trem };
      add(n.s, 'lead', m, n.d, acc, x); add(n.s, 'oct', m + S.octs, n.d, acc * 0.8, { slide: n.slide });
      const c = at(n.s); for (let k = 3; k < 10; k++) if (c.some((t) => (S.key + t - m + k) % 12 === 0)) { add(n.s, 'harm', m - k, n.d, acc * 0.7); break; } // 二声部：旋律下方最近的和弦音
    }
    for (let b = 0; b < bars; b++) {
      const cs = chords[b], last = b === bars - 1;
      cs.forEach((c, i) => { const s = b * bar + i * bar / 2, d = bar / cs.length; for (let k = 0; k < 3; k++) add(s, 'pad', chordTone(c, S.key, 53, k), d, k ? 0.8 : 1); });
      add(b * bar, 'sus', dom, bar, 1);
      for (let i = 0; i < bar; i++) {
        const s = b * bar + i, c = at(s), lo = 33 + ((S.key + c[0] - 33) % 12 + 12) % 12, root = lo > 42 ? lo - 12 : lo, put = (p, part, base, d) => { const ch = p[i]; if (ch !== '.') add(s, part, chordTone(c, S.key, base, +ch), d, i % 4 ? 0.75 : 1); };
        put(S.compP, 'comp', 48, 3); put(S.arpP, 'arp', 53, 2);
        const B = S.bassP[i]; if ('rfo'.includes(B)) { let d = 1; while (S.bassP[i + d] === '_') d++; const r = root + (B === 'f' ? 7 : B === 'o' ? 12 : 0); add(s, 'bass', r > 47 ? r - 12 : r, d, i ? 0.85 : 1); }
        const tick = VEL[TICK[b & 1][i]], thump = THUMP[i % (bar / 2)]; if (tick) ev[s].push({ drum: 'rim', layer: 'sus', v: tick * 1.7 }); if (thump) ev[s].push({ drum: 'kick', layer: 'beat', v: thump });
        for (const L of ['base', 'drum', 'top']) for (const k in S.perc[L] ?? {}) { const v = VEL[S.perc[L][k][i]]; if (v && !(last && L === 'drum' && i >= bar / 2 && k !== 'kick' && k !== 'hat')) ev[s].push({ drum: k, layer: L, v }); }
        if (last) for (const k in S.fill) { const v = VEL[S.fill[k][i]]; if (v) ev[s].push({ drum: k, layer: 'drum', v: v * (0.7 + 0.3 * i / bar) }); }
        if (!i && !b) ev[s].push({ drum: 'crash', layer: S.crash ? 'drum' : 'arp', v: 0.8 });
      }
    }
    sec[id] = ev;
  }
  const out = { S, bar, sec, step: 60 / S.bpm / (S.beat ?? 4), order: [...S.form] };
  cache.set(name, out); return out;
}

// ———————————————————————— 乐器库 ————————————————————————
/** 键 "乐器:音高" 或 "鼓名" → 波形 */
const render = (k) => { const [id, z] = k.split(':'); return z ? INST[id].b(hz(+z)) : DRUM[id](); };
// 本文件同时是一个 Worker：采样在后台线程里算，不占游戏帧
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) self.onmessage = ({ data: k }) => { const x = render(k); self.postMessage([k, x], [x.buffer]); };

/** 按需合成采样；每 4 个半音一个采样点，中间用播放速度变调。worker 起不来（沙盒/打包）时自动改在主线程分批合成 */
export class Bank {
  constructor(ctx, worker = false) {
    this.c = ctx; this.m = new Map(); this.needs = new Map(); this.q = []; this.fly = new Set(); this.wk = null;
    if (worker) try {
      const at = new URL('./music.js', import.meta.url).href; let w;
      try { w = new Worker(at, { type: 'module' }); }
      catch { w = new Worker(URL.createObjectURL(new Blob([`const q = []; self.onmessage = (e) => q.push(e); import(${JSON.stringify(at)}).then(() => q.forEach((e) => self.onmessage(e)), (e) => setTimeout(() => { throw e; }));`], { type: 'text/javascript' }))); } // 沙盒里不许直接开跨源的 worker，绕一层 Blob
      this.wk = w;
      w.onmessage = ({ data: [k, x] }) => { this.idle = 0; this.fly.delete(k); if (!this.m.has(k)) this.put(k, x); };
      w.onerror = (e) => { e.preventDefault?.(); this.quit(); };
    } catch { this.wk = null; }
  }
  /** 弃用 worker，在途的活退回队列 */
  quit() { this.wk?.terminate(); this.wk = null; this.q.unshift(...this.fly); this.fly.clear(); }
  key(inst, midi) { return INST[inst] ? inst + ':' + Math.round(midi / 4) * 4 : inst; }
  get(inst, midi) { const k = this.key(inst, midi); return this.m.get(k) ?? this.make(k); }
  make(k) { return this.put(k, render(k)); }
  put(k, x) { const b = this.c.createBuffer(1, x.length, SR); b.getChannelData(0).set(x); const e = { b, z: +k.split(':')[1] }; this.m.set(k, e); return e; }
  /** 一首曲子用到的全部采样 */
  need(name) {
    if (this.needs.has(name)) return this.needs.get(name); const { S, sec } = compile(name), out = new Set(); this.needs.set(name, out);
    for (const id in sec) for (const ev of sec[id]) for (const e of ev) {
      if (e.drum) out.add(e.drum); else if (e.part === 'lead') S.lead.forEach((l, i) => out.add(this.key(l, e.midi + (S.leadO?.[i] ?? 0)))); else out.add(this.key(instOf(S, e.part), e.midi));
    }
    return out;
  }
  /** 排队预备一首曲子；front 表示马上要用。旧曲采样太多时顺手清掉 */
  prepare(name, front = true) {
    const n = this.need(name); if (front && this.m.size > 230) for (const k of this.m.keys()) if (!n.has(k)) this.m.delete(k);
    const miss = [...n].filter((k) => !this.m.has(k) && !this.fly.has(k)); this.q = front ? [...miss, ...this.q.filter((k) => !n.has(k))] : [...this.q, ...miss.filter((k) => !this.q.includes(k))];
  }
  ready(name) { for (const k of this.need(name)) if (!this.m.has(k)) return false; return true; }
  /** 推进排队中的合成：有 worker 就派活（在途最多 3 个），否则在主线程花最多 ms 毫秒 */
  work(ms) {
    if (this.wk) { while (this.q.length && this.fly.size < 3) { const k = this.q.shift(); if (!this.m.has(k) && !this.fly.has(k)) { this.fly.add(k); this.wk.postMessage(k); } } if (this.fly.size && (this.idle = (this.idle ?? 0) + 1) > 200) this.quit(); return; }
    const t = performance.now(); while (this.q.length && performance.now() - t < ms) { const k = this.q.shift(); if (!this.m.has(k)) this.make(k); }
  }
}

// ———————————————————————— 演奏 ————————————————————————
const PAN = { lead: 0, pad: 0, comp: -0.28, arp: 0.32, bass: 0, oct: 0.14, harm: -0.2, sus: 0 }, DPAN = { hat: 0.22, ohat: 0.22, shaker: -0.3, wood: 0.35, woodlo: -0.35, tek: 0.25, zill: -0.4, sleigh: 0.3, rim: 0.3, tom: -0.2 };
const PART = { lead: 0.8, pad: 0.34, comp: 0.4, bass: 0.72, arp: 0.32, oct: 0.32, harm: 0.27, sus: 0.38, drum: 0.42 }; // 各声部基准音量
export class Player {
  /** out 为干声输出，wet 为混响发送。t0 起拍时刻；o.calm 只留旋律、和声与心跳，o.k 起始速度倍率 */
  constructor(ctx, bank, name, out, wet, t0 = 0, o = {}) {
    this.c = ctx; this.bank = bank; this.name = name; this.P = compile(name); this.at = t0; this.i = 0; this.live = []; this.x = 0; this.done = false; // at：第 i 步的时刻
    this.calm = !!o.calm; this.k = this.kTo = o.k ?? 1; this.up = this.upTo = 0; this.stab = false; // 速度与目标速度；移调半音数（换小节时才变）；下一小节头上砸一记镲
    const S = this.P.S, g = (v, to) => { const n = ctx.createGain(); n.gain.value = v; if (to) n.connect(to); return n; };
    this.amp = S.gain ?? 1; this.out = g(this.amp, out); this.send = g(this.amp * (S.wet ?? 0.3), wet); this.nodes = [this.out, this.send]; this.layers = {}; this.lv = {}; this.parts = {}; this.pans = {};
    this.pumped = g(1, this.out); this.nodes.push(this.pumped);
    if (S.echo) { const d = ctx.createDelay(1), f = g(S.echo), l = ctx.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = 3200; d.delayTime.value = this.P.step * 3; d.connect(l).connect(f).connect(d); f.connect(this.out); this.echo = d; this.nodes.push(d, f, l); }
    for (const L of [...Object.keys(GATE), ...SIDE]) { const n = this.layers[L] = g(L === 'base' ? 1 : 0, this.out); this.lv[L] = L === 'base' ? 1 : 0; this.nodes.push(n); }
    for (const p in LAYER) {
      const n = this.parts[p] = g(PART[p] * (S.mix[p] ?? 1)), pan = this.pan(PAN[p]); n.connect(pan); this.nodes.push(n, pan);
      // 铺底单独走一条可被底鼓"压呼吸"的总线，其余进所属层
      if (p === 'pad') pan.connect(this.pumped); else pan.connect(this.layers[LAYER[p]]);
      if (p !== 'bass') { const L = g(LAYER[p] === 'base' ? 1 : 0, this.send); pan.connect(L); this.nodes.push(L); (this.sends ??= {})[p] = L; }
      if (this.echo && (p === 'lead' || p === 'arp')) pan.connect(this.echo);
    }
  }
  pan(v) { const c = this.c; if (!c.createStereoPanner) return c.createGain(); const p = c.createStereoPanner(); p.pan.value = v; return p; }
  /** 当前的调（do 的 MIDI 音高）与一步的秒数 */
  get key() { return this.P.S.key + this.up; }
  get dt() { return this.P.step / this.k; }
  /** 一拍几步 */
  get beat() { return this.P.S.beat ?? 4; }
  /** t 之后最近的一个格子：every 为 1 是十六分，S.beat 是一拍。音效靠它踩在点上 */
  grid(t, every = 1) { const d = this.dt; let { at, i } = this; while (at - d >= t && i > 0) { at -= d; i--; } while (at < t || i % every) { at += d; i++; } return at; }
  /** 强度 → 各层音量；side 给 SIDE 里各层的音量。snap 立即到位 */
  level(x, t, snap, side = {}) {
    const S = this.P.S; this.x = x = S.fix ?? Math.max(S.floor ?? 0, x);
    for (const L in this.lv) {
      const [a, b] = GATE[L] ?? [], v = GATE[L] ? clamp01((x - a) / (b - a)) : side[L] ?? 0; if (Math.abs(v - this.lv[L]) < (v > 0 && v < 1 ? 0.02 : 1e-6) && !snap) continue;
      const up = v > this.lv[L], ps = [this.layers[L].gain]; this.lv[L] = v; for (const p in this.sends) if (LAYER[p] === L) ps.push(this.sends[p].gain);
      for (const g of ps) if (snap) g.setValueAtTime(v, t); else { g.cancelScheduledValues(t); g.setTargetAtTime(v, t, up ? 0.25 : GATE[L] ? 0.9 : 0.2); }
      if (!v) this['off' + L] = t + 4; // 淡完之后就不再排这一层的音，省节点
    }
  }
  /** 调度到 until 为止的所有步 */
  advance(until, now = -1) {
    const { P } = this, S = P.S; if (this.done) return;
    while (this.at < until) {
      const secs = P.order.length, k = Math.floor(this.i / P.bar / 8), id = P.order[k % secs], s = this.i - k * 8 * P.bar, t = this.at + ((this.i & 1) && S.swing ? this.dt * S.swing : 0);
      if (this.i % P.bar === 0) { this.up = this.upTo; if (this.stab) { this.stab = false; for (const [d, v] of [['crash', 1.3], ['kick', 1.3]]) this.event({ drum: d, layer: 'base', v }, Math.max(t, now), 0, 0); } }
      if (t > now - 0.03) for (const e of P.sec[id][s]) if ((this.lv[e.layer] > 0 || t < (this['off' + e.layer] ?? 0)) && !(this.calm && (e.drum ? e.layer !== 'beat' : e.part !== 'lead' && e.part !== 'pad'))) this.event(e, Math.max(t, now), k % secs, this.i);
      this.step();
    }
  }
  /** 走一步。速度变化摊到一两个小节里，听着是越跑越急，不是跳了一下 */
  step() { this.i++; this.at += this.dt; if (this.k === this.kTo) return; this.k = Math.abs(this.kTo - this.k) < 0.001 ? this.kTo : this.k + (this.kTo - this.k) * 0.09; this.echo?.delayTime.setTargetAtTime(this.dt * 3, this.at, 0.2); }
  /** 不出声地走拍子 */
  skip(until) { while (this.at < until) this.step(); }
  event(e, t, k, i) {
    const S = this.P.S, hum = ((i * 7919 % 13) / 13 - 0.5) * 0.12; // 微小的力度起伏，避免机器味
    if (e.drum) {
      const b = this.bank.get(e.drum), g = DG[e.drum] * PART.drum * S.mix.drum * e.v * (1 + hum); this.fire(b.b, t, 1 + hum * 0.1, g, b.b.duration, 0.02, this.drumBus(e.drum, e.layer));
      if (e.drum === 'kick' && e.layer !== 'beat' && S.pump && this.lv.drum > 0.5) { const p = this.pumped.gain; p.setValueAtTime(1 - S.pump, t); p.linearRampToValueAtTime(1, t + this.dt * 3.4); }
      return;
    }
    const lead = e.part === 'lead', j = this.calm ? 1 : k % S.lead.length, id = lead ? S.lead[j] : instOf(S, e.part), midi = e.midi + (lead ? S.leadO?.[j] ?? 0 : 0); // 低声哼的时候用吹的那件，不用弹的
    const I = INST[id], b = this.bank.get(id, midi), rate = 2 ** ((midi + this.up - b.z) / 12), dur = e.d * this.dt, v = I.g * e.v * (1 + hum), out = this.parts[e.part];
    if (e.trem && !I.sus) { const st = this.dt / 2, n = Math.round(e.d * 2); for (let j = 0; j < n; j++) this.fire(b.b, t + j * st, rate, v * (j ? 0.5 + 0.2 * (j & 1 ? 0 : 1) + 0.15 * j / n : 1), j === n - 1 ? 0.5 : st * 1.6, 0.05, out); return; }
    this.fire(b.b, t, rate, v, I.sus ? dur * 0.97 : lead ? Math.max(dur, 0.35) + 0.25 : Math.min(I.ring, dur + 0.35), I.rel ?? 0.12, out, e.slide ? 2 ** (-2 / 12) : 0);
  }
  drumBus(d, L) { const k = L + (DPAN[d] ?? 0); if (this.pans[k]) return this.pans[k]; const p = this.pans[k] = this.pan(DPAN[d] ?? 0); p.connect(this.layers[L]); this.nodes.push(p); return p; }
  fire(buf, t, rate, v, dur, rel, out, slide) {
    const c = this.c, s = c.createBufferSource(), g = c.createGain(), max = buf.duration / rate, end = Math.min(t + dur + rel * 4, t + max);
    s.buffer = buf; if (slide) { s.playbackRate.setValueAtTime(rate * slide, t); s.playbackRate.exponentialRampToValueAtTime(rate, t + 0.075); } else s.playbackRate.value = rate;
    g.gain.setValueAtTime(v, t); if (dur < max) g.gain.setTargetAtTime(0, t + dur, rel); s.connect(g).connect(out); s.start(t); s.stop(end); this.live.push({ s, g, t, end });
  }
  /** 回收放完的音 */
  sweep(now) { const L = this.live; let j = 0; for (let i = 0; i < L.length; i++) { const v = L[i]; if (v.end < now - 0.05) { v.s.disconnect(); v.g.disconnect(); } else L[j++] = v; } L.length = j; }
  /** 淡出；到 dieAt 之后由外部 dispose */
  stop(t, sec) { this.done = true; for (const n of [this.out, this.send]) n.gain.setTargetAtTime(0, t, sec / 4); this.dieAt = t + sec * 1.3 + 0.05; }
  /** 断气：像唱盘被人按住，还响着的音一路往下塌 */
  wilt(t) {
    this.done = true; this.dieAt = t + 1.8; for (const n of [this.out, this.send]) n.gain.setTargetAtTime(0, t + 0.2, 0.32);
    for (const v of this.live) if (v.end > t) { const r = v.s.playbackRate; r.setTargetAtTime(r.value * 0.4, Math.max(t, v.t), 0.5); }
  }
  dispose() { for (const v of this.live) { try { v.s.stop(); } catch { /* 已停 */ } v.s.disconnect(); v.g.disconnect(); } this.live.length = 0; for (const n of this.nodes) n.disconnect(); }
}
