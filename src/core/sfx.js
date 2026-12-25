// 音效合成：每个音效都是「给任意 BaseAudioContext 画一段声音」的纯函数，实时上下文与 OfflineAudioContext 通用。
// 调度、限流、复音管理在 audio.js；这里只管声音本身。
// SFX[name] = { v 音量, gap 同名最小间隔秒, lag 允许排队的最长延迟(滑奏用), poly 同名上限, pr 优先级 0-3,
//               rev 混响量, duck [音乐压低量, 秒, 其余音效压低量]（可写成函数 duck(o)）, tuned 有音准的不随机变调,
//               choke 一响就掐掉谁, room 礼花类：排在合体后面响，各占多少秒, key(o) 缓存键(有则离线渲成一段波形反复用), f(k, o) 合成 }
// 频段分工：分量 30-120 归重击，"噗"120-500 归串与掉，旋律 500-2000 归串合这一条线，"滋、叮"2000 以上归挂扣与风铃。
import { clamp, clamp01 } from './util.js';

const PENTA = [0, 2, 4, 7, 9];
/** 当前曲调的五声音阶上，不低于 lo(MIDI) 的第 i 级音 → 频率。o.root 为 do 的音高，o.scale 为五个音级 */
function rung(o, i, lo = 69) {
  const sc = o.scale ?? PENTA, root = (o.root ?? 0) % 12, oct = Math.floor((lo - root) / 12);
  const at = (k) => root + 12 * (oct + Math.floor(k / 5)) + sc[((k % 5) + 5) % 5];
  let j = 0; while (at(j) < lo) j++;
  return hz(at(i + j));
}
export const hz = (m) => 440 * 2 ** ((m - 69) / 12);
/** 以 do 为 0 的半音数 → 频率，do 落在 lo 之上的首个八度 */
const deg = (o, semi, lo = 60) => { const r = (o.root ?? 0) % 12; return hz(lo + ((r - lo) % 12 + 12) % 12 + semi); };

/** 从 do 数起第 i 级音（0=do，-2=低音 sol，5=高八度 do），do 落在 lo 起的八度里。串、合、掉、接回都在这一把梯子上走，才听得出是一件事 */
const mel = (o, i, lo = 70) => { const oct = Math.floor(i / 5); return deg(o, 12 * oct + (o.scale ?? PENTA)[i - 5 * oct], lo); };

// —— 共享噪声源（AudioBuffer 不属于某个上下文，同采样率的全部共用；种子固定）——
const noises = {};
function noiseBuf(ctx, kind) {
  if (ctx.dry) return null;
  const m = (noises[ctx.sampleRate] ??= {}); if (m[kind]) return m[kind];
  const sr = ctx.sampleRate, n = (sr * (kind === 'debris' ? 3 : 2)) | 0, b = ctx.createBuffer(1, n, sr), x = b.getChannelData(0);
  let s = 7, lp = 0; const r = () => ((s = Math.imul(s, 1664525) + 1013904223 | 0) >>> 0) / 2147483648 - 1;
  if (kind === 'brown') { for (let i = 0; i < n; i++) { lp = lp * 0.985 + r() * 0.12; x[i] = lp * 1.6; } for (let i = 0; i < 2000; i++) x[i] *= i / 2000, x[n - 1 - i] *= i / 2000; }
  else if (kind === 'crackle') { // 随机火花：噼啪、碎屑
    let e = 0; for (let i = 0; i < n; i++) { if (r() > 1 - 190 / sr) e = 0.35 + 0.65 * Math.abs(r()); e *= 1 - 1500 / sr; x[i] = r() * e; }
  } else if (kind === 'debris') { // 碎块落地：先密后疏、越来越小
    let e = 0, k = 1; for (let i = 0; i < n; i++) { const p = i / n; if (r() > 1 - 260 * (1 - p) ** 1.9 / sr) { e = (0.3 + 0.7 * Math.abs(r())) * (1 - p) ** 1.1; k = 700 + 2600 * Math.abs(r()); } e *= 1 - k / sr; x[i] = r() * e; }
  } else for (let i = 0; i < n; i++) x[i] = r();
  return m[kind] = b;
}
/** 闲时先把噪声备好，一次一种（现算要十来毫秒，别赶在第一刀上）。都好了返回 true */
export const prime = (ctx) => { const m = noises[ctx.sampleRate] ?? {}, k = ['undefined', 'brown', 'crackle', 'debris'].find((q) => !m[q]); if (k) noiseBuf(ctx, k === 'undefined' ? undefined : k); return !k; };

/** 合成小工具：在 out 上挂振荡器与噪声，end 记录全部声音结束的时刻 */
class Kit {
  /** p 为整体变调倍率 */
  constructor(ctx, out, t = 0, rnd = Math.random, p = 1) { this.p = p; this.c = ctx; this.out = out; this.t = t; this.end = t; this.rnd = rnd; this.srcs = []; this.a = 1; /* 整体音量，一个音效里分轻重档用 */ }
  r(a, b) { return a + (b - a) * this.rnd(); }
  /** 包络：a 秒冲到 v，保持 h 秒，再用 d 秒衰减 60dB */
  env(v, a, h, d, t) {
    const g = this.c.createGain(), p = g.gain; v *= this.a;
    p.setValueAtTime(0, t); p.linearRampToValueAtTime(v, t + a); if (h) p.setValueAtTime(v, t + a + h);
    p.exponentialRampToValueAtTime(v * 0.001, t + a + h + d);
    return g;
  }
  filter(type, f, q, t) { const b = this.c.createBiquadFilter(); b.type = type; b.Q.value = q; b.frequency.setValueAtTime(this.lim(f), t); return b; }
  lim(f) { return clamp(f * this.p, 12, this.c.sampleRate * 0.46); }
  run(s, t, end, off) { off === undefined ? s.start(t) : s.start(t, off); s.stop(end + 0.01); this.srcs.push(s); if (end + 0.01 > this.end) this.end = end + 0.01; }
  /** 有音高的声音。o: at 延时, a 起音, h 保持, to/glide 滑音, type, lp/lpTo 低通, q, fm 调制深度(倍频), fmR 调制比, fmD 调制衰减, vib [Hz, 音分], out */
  tone(f, d, v, o = {}) {
    if (f * this.p > this.c.sampleRate * 0.45) return;
    const c = this.c, t = this.t + (o.at ?? 0), a = o.a ?? 0.0015, h = o.h ?? 0, end = t + a + h + d, s = c.createOscillator();
    s.type = o.type ?? 'sine'; s.frequency.setValueAtTime(this.lim(f), t);
    if (o.to) s.frequency.exponentialRampToValueAtTime(this.lim(o.to), t + (o.glide ?? d));
    if (o.fm) {
      const m = c.createOscillator(), mg = c.createGain(); m.frequency.setValueAtTime(this.lim(f * (o.fmR ?? 1.41)), t);
      if (o.to) m.frequency.exponentialRampToValueAtTime(this.lim(o.to * (o.fmR ?? 1.41)), t + (o.glide ?? d));
      mg.gain.setValueAtTime(f * o.fm * this.p, t); mg.gain.exponentialRampToValueAtTime(f * o.fm * this.p * 0.01, t + (o.fmD ?? d * 0.6));
      m.connect(mg).connect(s.frequency); this.run(m, t, end);
    }
    if (o.vib) { const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = o.vib[0]; lg.gain.value = o.vib[1]; l.connect(lg).connect(s.detune); this.run(l, t, end); }
    let n = s;
    if (o.lp) { const b = this.filter('lowpass', o.lp, o.q ?? 0.7, t); if (o.lpTo) b.frequency.exponentialRampToValueAtTime(this.lim(o.lpTo), t + (o.lpT ?? a + h + d * 0.6)); n = n.connect(b); }
    n.connect(this.env(v, a, h, d, t)).connect(o.out ?? this.out);
    this.run(s, t, end);
  }
  /** 噪声。o: kind white/brown/crackle/debris, type 滤波, f→mid→to 频率走向, q, rate 播放速度, off 起始位置, 其余同 tone */
  noise(d, v, o = {}) {
    const c = this.c, t = this.t + (o.at ?? 0), a = o.a ?? 0.001, h = o.h ?? 0, end = t + a + h + d, s = c.createBufferSource(), b = noiseBuf(c, o.kind);
    s.buffer = b; s.loop = o.kind !== 'debris'; if (o.rate) s.playbackRate.value = o.rate;
    let n = s; const T = a + h + d * 0.7;
    if (o.f) {
      const b1 = this.filter(o.type ?? 'bandpass', o.f, o.q ?? 0.8, t), p = b1.frequency;
      if (o.mid) p.exponentialRampToValueAtTime(this.lim(o.mid), t + T * (o.midAt ?? 0.45));
      if (o.to) p.exponentialRampToValueAtTime(this.lim(o.to), t + T);
      n = n.connect(b1);
    }
    if (o.hp) n = n.connect(this.filter('highpass', o.hp, 0.5, t));
    if (o.lp) n = n.connect(this.filter('lowpass', o.lp, 0.5, t));
    n.connect(this.env(v, a, h, d, t)).connect(o.out ?? this.out);
    this.run(s, t, end, o.off ?? (o.kind === 'debris' ? 0 : this.rnd() * 1.2));
  }
  /** 分音列：金属、玻璃、木头的共鸣。modes: [比例, 音量, 衰减秒]；此处 o.to 为滑音倍率，o.d 为衰减倍率 */
  modes(f, v, modes, o = {}) { for (const [r, a, d] of modes) this.tone(f * r, d * (o.d ?? 1), v * a, o.to ? { ...o, to: f * r * o.to } : o); }
  bell(f, d, v, o) { this.modes(f, v, BELL, { ...o, d }); }
  /** 铜管味的短音：双锯齿过低通 */
  brass(f, d, v, o = {}) { for (const k of [0.9965, 1.0035]) this.tone(f * k, d, v * 0.5, { type: 'sawtooth', a: 0.018, lp: Math.min(f * 2.2, 2200), lpTo: Math.min(f * 5, 4200), lpT: 0.07, ...o }); }
  /** 低频重击；叠一层中低频"咚"，手机小喇叭也听得到分量 */
  boom(f, d, v, o = {}) { this.tone(f * 2.6, d, v, { to: f, glide: 0.09, a: 0.002, ...o }); this.tone(f * 9, 0.09 + d * 0.3, v * 0.5, { to: f * 3.6, glide: 0.06, a: 0.002, type: 'triangle', ...o }); }
  /** 嘴：声带（锯齿）经过几个共振峰才像人声。返回可作 out 的节点 */
  mouth(list) { const c = this.c, g = c.createGain(); for (const [f, q, a] of list) { const m = c.createGain(); m.gain.value = a; g.connect(this.filter('bandpass', f, q, this.t)).connect(m).connect(this.out); } return g; }
  /** 颤动的子总线（震音/涡旋）；返回可作 out 的节点 */
  trem(rate, depth, to) {
    const c = this.c, g = c.createGain(), l = c.createOscillator(), lg = c.createGain();
    g.gain.value = 1 - depth / 2; lg.gain.value = depth / 2; l.frequency.setValueAtTime(rate, this.t); if (to) l.frequency.exponentialRampToValueAtTime(to[0], this.t + to[1]);
    l.connect(lg).connect(g.gain); g.connect(this.out); this.run(l, this.t, this.t + (to?.[1] ?? 1.5)); return g;
  }
}
const BELL = [[1, 1, 1], [2.002, 0.42, 0.7], [3.01, 0.2, 0.42], [4.98, 0.09, 0.2]];
const BAR = [[1, 1, 0.24], [2.756, 0.42, 0.13], [5.404, 0.15, 0.055]];             // 金属条：剑身
const STEEL = [[1, 0.8, 0.42], [1.497, 0.62, 0.34], [2.13, 0.55, 0.27], [2.94, 0.42, 0.2], [4.07, 0.26, 0.12]]; // 两剑相交
const GLASS = [[1, 1, 0.3], [2.32, 0.6, 0.2], [4.25, 0.35, 0.12]];
const HOOK = [[1, 1, 0.24], [2, 0.22, 0.15], [3.93, 0.42, 0.08], [9.2, 0.24, 0.035]]; // 木琴似的一声"嗒"：挂上、卡住
const TOP = 12; // slice 音阶到此为止，再往上只变亮

const big01 = (len) => clamp01(Math.log2(Math.max(len ?? 3, 2) / 2) / 4.4); // 2 米→0，约 42 米→1
const cat = (...a) => a.join(':');
const tone = (o) => cat(o.root ?? 0, o.scale?.[1] ?? 2);
const lvOf = (o, d = 1) => clamp(o.lv ?? d, 1, 4);

export const SFX = {
  // —————————————— 剑 ——————————————
  /** 破空声：剑越长越低、越厚、越久 */
  swing: { v: 0.32, gap: 0.07, poly: 4, pr: 1, key: (o) => cat(Math.round(big01(o.len) * 9)), f(k, o) {
    const L = big01(o.len), f = 2500 * 2 ** (-2.1 * L), d = 0.13 + 0.17 * L, V = 1 - 0.3 * L;
    k.noise(d, (0.5 - 0.1 * L) * V, { a: 0.05 + 0.06 * L, f: f * 0.55, mid: f * 1.35, to: f * 0.45, q: 1.1 - 0.3 * L });
    k.noise(d * 0.6, 0.1, { a: 0.045 + 0.05 * L, f: 5200 - 1800 * L, q: 0.7 });
    if (L > 0.12) {
      k.noise(d * 1.25, 0.8 * L * V, { kind: 'brown', a: 0.07 + 0.06 * L, f: 210, mid: 520 - 200 * L, to: 150, q: 0.9, hp: 90 });
      k.tone(190 - 100 * L, d, 0.34 * L * V, { a: 0.06 + 0.05 * L, to: 95 - 45 * L, type: 'triangle' }); // 长剑的"呜"
    }
  } },
  thrust: { v: 0.7, gap: 0.08, poly: 3, pr: 2, key: (o) => cat(Math.round(big01(o.len) * 4)), f(k, o) {
    const L = big01(o.len), m = 1 - 0.45 * L;
    k.noise(0.14, 0.6, { a: 0.02, f: 700 * m, mid: 5200 * m, midAt: 0.4, to: 2400 * m, q: 1.2 });
    k.modes(1760 * m, 0.13, STEEL, { a: 0.012, at: 0.02 });
    k.tone(120, 0.16, 0.5, { to: 46 });
    k.noise(0.26, 0.5 * L + 0.1, { kind: 'brown', type: 'lowpass', a: 0.03, f: 900, to: 180 });
  } },
  /** 奥义：低吼蓄起 → 剑锋长鸣 → 绕身两圈半的旋风 */
  ult: { v: 0.76, gap: 0.5, poly: 1, pr: 3, rev: 0.35, duck: [0.45, 1.4], f(k, o) {
    k.boom(34, 1.3, 1); k.noise(0.5, 0.6, { kind: 'brown', type: 'lowpass', f: 1400, to: 120 });
    [0, 7, 12, 16, 19].forEach((s, i) => k.tone(deg(o, s, 60), 1.3, 0.09, { type: 'sawtooth', at: i * 0.028, a: 0.05, h: 0.35, lp: 700, lpTo: 4200, lpT: 0.5 }));
    k.modes(deg(o, 0, 84), 0.1, STEEL, { d: 3.2, a: 0.01, at: 0.03 });
    const w = k.trem(2.2, 0.85, [7, 1.7]);
    k.noise(1.1, 0.42, { a: 0.45, h: 0.3, f: 500, mid: 2100, midAt: 0.5, to: 700, q: 1.3, out: w });
    k.noise(1.2, 0.8, { kind: 'brown', type: 'lowpass', a: 0.4, h: 0.3, f: 300, mid: 700, to: 200, out: w });
  } },
  ultReady: { v: 0.38, room: 0.35, gap: 0.6, poly: 1, pr: 2, rev: 0.4, f(k, o) {
    [0, 7, 12, 16].forEach((s, i) => k.bell(deg(o, s, 72), 0.7 + i * 0.12, 0.2, { at: i * 0.055 }));
    k.modes(deg(o, 0, 96), 0.05, STEEL, { d: 2, at: 0.16, a: 0.03 }); k.noise(0.5, 0.05, { type: 'highpass', f: 6000, a: 0.18, at: 0.05 });
  } },
  /** 切断：嚓（刀口） + 金属条泛音（音高随 n 上行） + 啵（断开） + 一点入肉的分量 */
  slice: { v: 0.85, tuned: 1, gap: 0.02, lag: 0.24, poly: 14, pr: 2, rev: 0.1, key: (o) => cat(Math.min(o.n ?? 0, 18), o.tip ? 1 : 0, tone(o)), f(k, o) {
    const n = o.n ?? 0, i = Math.min(n, TOP), up = i / TOP, lit = clamp01((n - TOP) / 6), f = rung(o, i, 69), v = 1 - 0.42 * up;
    k.noise(0.04, 1.25, { f: 7800, to: 3200, q: 0.6, a: 0.0005 });
    k.noise(0.11, 0.26 + 0.12 * lit, { type: 'highpass', f: 5400 });
    k.modes(f, 0.36 * v, BAR); k.tone(f * 1.003, 0.2, 0.1 * v, { type: 'triangle' });
    k.tone(300 + 160 * up, 0.075, 0.36 * (1 - 0.45 * up), { to: 860 + 500 * up, glide: 0.026 });
    k.tone(190, 0.07, 0.42 * (1 - 0.65 * up), { to: 62, glide: 0.05 });
    if (lit) { k.tone(f * 2, 0.2, 0.1 * lit); k.tone(f * 3.002, 0.14, 0.06 * lit); }
    if (o.tip) { const g = f * (i > 7 ? 2 : 4); k.modes(g, 0.17, [[1, 1, 0.5], [1.5, 0.5, 0.4], [2.76, 0.22, 0.2]], { at: 0.008 }); k.tone(g * 1.004, 0.45, 0.07, { at: 0.008 }); }
  } },
  /** 没砍断：闷闷的一下，像砍进木桩 */
  hit: { v: 1.05, gap: 0.026, lag: 0.09, poly: 6, pr: 1, key: (o) => cat(Math.min(o.n ?? 0, 10), o.tip ? 1 : 0, tone(o)), f(k, o) {
    const i = Math.min(o.n ?? 0, 10), f = rung(o, i, 50);
    k.noise(0.05, 0.5, { type: 'lowpass', f: 1500, to: 420, q: 0.8 });
    k.tone(f * 1.7, 0.12, 0.62, { to: f * 0.72, glide: 0.05, type: 'triangle' });
    k.tone(95, 0.09, 0.4, { to: 52 });
    k.noise(0.014, 0.22, { f: 2900, q: 1.4 });
    if (o.tip) k.modes(rung(o, i, 81), 0.16, [[1, 1, 0.3], [2.76, 0.3, 0.14]], { at: 0.004 });
  } },
  clang: { v: 0.71, gap: 0.07, poly: 3, pr: 2, rev: 0.16, key: () => cat((Math.random() * 3) | 0), f(k) {
    const f = 1020 * k.r(0.94, 1.08);
    k.noise(0.022, 0.5, { f: 4200, q: 0.8, a: 0.0004 });
    k.modes(f, 0.26, STEEL); k.modes(f * 1.012, 0.14, STEEL, { d: 0.8 });
    k.tone(230, 0.1, 0.4, { to: 120, type: 'triangle' });
  } },
  swordclash: { v: 0.72, gap: 0.09, poly: 2, pr: 2, rev: 0.25, duck: [0.2, 0.25], f(k) {
    const f = 760 * k.r(0.95, 1.06);
    k.noise(0.05, 0.7, { f: 5200, to: 2200, q: 0.6, a: 0.0004 });
    k.modes(f, 0.28, STEEL, { d: 1.7 }); k.modes(f * 1.334, 0.18, STEEL, { d: 1.3, at: 0.006 });
    k.boom(62, 0.24, 0.7); k.noise(0.4, 0.2, { kind: 'crackle', type: 'highpass', f: 3200 });
  } },
  /** 斩碎敌弹：小玻璃珠"叮啵" */
  parry: { v: 0.66, tuned: 1, gap: 0.03, lag: 0.12, poly: 6, pr: 2, rev: 0.12, key: (o) => cat(Math.min(o.n ?? 0, 9), tone(o)), f(k, o) {
    const f = rung(o, Math.min(o.n ?? 0, 9), 79);
    k.modes(f, 0.3, GLASS); k.tone(420, 0.07, 0.3, { to: 1300, glide: 0.03 }); k.noise(0.03, 0.25, { type: 'highpass', f: 5000 });
  } },

  // —————————————— 串与合：一局听几百次的一条线 ——————————————
  /**
   * 串上一只：剑尖"噗滋"扎进去，"嗒"地挂住。剑上第几颗同款，就唱到主题「5, 1 2」的第几个音；
   * 第三只停在悬着的 2 上，不解决，等合体来解决
   */
  skewer: { v: 0.78, tuned: 1, gap: 0.065, lag: 0.2, poly: 4, pr: 3, rev: 0.12, duck: [0.22, 0.2], key: (o) => cat(lvOf(o), clamp(o.n ?? 1, 1, 3), (Math.random() * 2) | 0, tone(o)), f(k, o) {
    const L = lvOf(o) - 1, n = clamp(o.n ?? 1, 1, 3), p = k.r(0.92, 1.1) * (1 - 0.1 * L), t = 0.034, st = 0.05;
    k.tone(250 * p, 0.08 + 0.03 * L, 0.62 + 0.1 * L, { to: 62, glide: 0.05 }); k.noise(0.03, 0.55, { f: 2300 * p, q: 0.6, a: 0.0005 });
    k.noise(0.085, 1.1, { at: 0.01, a: 0.006, f: 1300 * p, mid: 4600 * p, midAt: 0.55, to: 2300 * p, q: 2.2 }); k.tone(330 * p, 0.055, 0.28, { at: 0.016, to: 1080 * p, glide: 0.04 });
    for (let i = 0; i < n; i++) {
      const f = mel(o, [-2, 0, 1][i]), last = i === n - 1, at = t + i * st;
      k.modes(f, last ? 0.38 + 0.07 * n : 0.3, HOOK, { at, d: last ? 1.25 : 0.7 }); k.noise(0.009, last ? 0.75 : 0.4, { at, f: 5600, q: 0.9, a: 0.0004 });
      if (last) { k.tone(f * 0.955, 0.2, 0.2, { at, to: f, glide: 0.02, type: 'triangle' }); if (L) k.tone(f / 2, 0.24 + 0.05 * L, 0.2 + 0.05 * L, { at, type: 'triangle' }); }
    }
    if (L > 1) k.boom(66 - 8 * L, 0.2 + 0.06 * L, 0.4);
    if (n === 3) { const at = t + 2 * st; k.modes(mel(o, 1) * 2, 0.13, STEEL, { at, d: 0.9 }); k.tone(mel(o, 1), 0.16, 0.16, { at: at + 0.02, a: 0.03, h: 0.05, vib: [15, 45] }); k.noise(0.1, 0.13, { at, a: 0.12, type: 'highpass', f: 4200, to: 8000 }); }
  } },
  /** 线上又多压到一只、又穿过一只：木琴往上走一级 */
  tally: { v: 0.6, tuned: 1, gap: 0.03, lag: 0.06, poly: 4, pr: 3, rev: 0.15, key: (o) => cat(clamp(o.n ?? 1, 1, 12), tone(o)), f(k, o) { const f = mel(o, clamp(o.n ?? 1, 1, 12) - 2); k.modes(f, 0.5, HOOK); k.tone(f, 0.12, 0.18, { type: 'triangle' }); k.noise(0.008, 0.4, { f: 5600, q: 0.9 }); } },
  /** 三颗挤成一团：憋气 0.18 秒，越挤越尖，然后被合体一把掐断 */
  squeeze: { v: 0.42, tuned: 1, gap: 0.1, poly: 1, pr: 3, key: (o) => cat(lvOf(o), clamp(o.chain ?? 0, 0, 4), tone(o)), f(k, o) {
    const L = lvOf(o) - 1, f = mel(o, 1 + clamp(o.chain ?? 0, 0, 4)) / (L > 1 ? 2 : 1), d = 0.19;
    k.tone(f * 0.6, 0.03, 0.34, { a: d, to: f * 1.5, glide: d, type: 'triangle', vib: [31, 60] }); k.tone(f * 1.2, 0.03, 0.1, { a: d, to: f * 3, glide: d });
    k.noise(0.03, 0.42, { a: d, f: 500, to: 4600, q: 1.8 }); k.tone(70, 0.03, 0.3 + 0.12 * L, { a: d, to: 150, glide: d }); k.noise(0.03, 0.3, { a: d, kind: 'crackle', f: 2400, q: 0.8 });
  } },
  /** 合体。大：啵地弹开，三个音解决掉那口气；巨：整副铜管顶上来；王：开大奖，一溜跑上去，双铃狂响，金币往下倒。连锁一次高一级 */
  merge: { v: 0.66, tuned: 1, gap: 0.05, lag: 0.1, poly: 3, pr: 3, rev: 0.28, choke: 'squeeze', duck: (o) => [[0.35, 0.3, 0.3], [0.6, 0.75, 0.45], [0.85, 2, 0.6]][lvOf(o, 2) - 2], key: (o) => cat(lvOf(o, 2), clamp(o.chain ?? 1, 1, 6), tone(o)), f(k, o) {
    const L = clamp(lvOf(o, 2) - 2, 0, 2), c = clamp((o.chain ?? 1) - 1, 0, 5), st = [0.044, 0.05, 0.034][L], run = [[2, 3, 5], [0, 2, 3, 5, 7], [-2, 0, 1, 2, 3, 4, 5, 6, 7, 8]][L], T = (run.length - 1) * st; k.a = [0.76, 1, 1.15][L];
    k.noise(0.03, 0.9, { f: 3000, q: 0.6, a: 0.0005 }); k.tone(520 * 1.06 ** c, 0.1, 0.55, { to: 150, glide: 0.045 }); k.noise(0.13 + 0.08 * L, 0.55, { f: 3000, to: 480, q: 1.3 }); // 瓶塞、汁水
    k.boom(66 - 13 * L, 0.28 + 0.4 * L, 0.62 + 0.24 * L); if (L) k.noise(0.4 + 0.3 * L, 0.7, { kind: 'brown', type: 'lowpass', f: 1500, to: 110 });
    run.forEach((s, i) => {
      const f = mel(o, s + c), last = i === run.length - 1, at = i * st; k.modes(f, last ? 0.46 : 0.34, HOOK, { at, d: last ? 1.8 : 1 }); k.bell(f, last ? 0.55 + 0.35 * L : 0.24, last ? 0.2 : 0.12, { at });
      if (L) k.brass(f / 2, last ? 0.35 : 0.12, 0.26, { at, a: 0.008 });
    });
    k.noise(0.22 + 0.35 * L, 0.11 + 0.05 * L, { at: T, type: 'highpass', f: 6200 });
    if (!L) return k.brass(mel(o, c) / 2, 0.22, 0.24, { at: 0.01, a: 0.008 });
    const bed = L > 1 ? [0, 4, 7, 12, 16] : [0, 7, 12]; for (const s of bed) k.brass(deg(o, s, 55), 0.45 + 0.75 * L, [0, 0.2, 0.17][L], { at: T, a: 0.012, h: 0.12 + 0.3 * (L - 1), vib: [5.4, 9] });
    k.boom(50 - 6 * L, 0.5 + 0.4 * L, 0.5 + 0.2 * L, { at: T }); k.modes(mel(o, run.at(-1) + c) * 2, 0.06, STEEL, { at: T, d: 2 + L });
    for (let i = 0; i < 5; i++) k.modes(mel(o, 5 + ((k.rnd() * 5) | 0) + c, 78), 0.075, GLASS, { at: T + 0.07 + i * 0.055 });
    if (L < 2) return;
    gong(k, deg(o, 0, 41), 0.26, 1.6); for (const at of [T + 0.24, T + 0.36]) k.boom(58, 0.3, 0.55, { at });
    for (let i = 0; i < 16; i++) k.modes(mel(o, i % 2 ? 7 : 5), 0.2 * (1 - i / 22), [[1, 1, 0.13], [2.76, 0.3, 0.06]], { at: T + 0.1 + i * 0.062 }); // 老虎机的双铃
    for (let i = 0; i < 22; i++) { const q = i / 22; k.modes(mel(o, 3 + ((k.rnd() * 6) | 0), 82), 0.13 * (1 - q * 0.6), [[1, 1, 0.09], [2.4, 0.35, 0.04]], { at: T + 0.35 + q ** 0.8 * 1.5 + k.rnd() * 0.05 }); } // 倒金币
  } },
  /** 剑尖那颗被打飞：剑"铮"地断开，主题倒着往下掉，心也跟着咯噔一下；0.55 秒后落地 */
  beadlost: { v: 0.8, tuned: 1, gap: 0.09, lag: 0.12, poly: 2, pr: 3, rev: 0.2, duck: (o) => (o.lv ? [0.8, 0.95, 0.35] : [0.4, 0.4]), key: (o) => cat(clamp(o.lv ?? 0, 0, 4), tone(o)), f(k, o) {
    const lv = clamp(o.lv ?? 0, 0, 4), w = 0.7 + 0.1 * lv;
    k.noise(0.02, 0.7, { f: 5200, q: 0.8, a: 0.0004 }); k.modes(1870, 0.24, STEEL, { d: 1.2, to: 0.955 }); if (!lv) return;
    [1, 0, -2].forEach((s, i) => { const f = mel(o, s); k.tone(f, 0.2 + 0.12 * i, 0.4 * w, { at: 0.05 + i * 0.105, to: f * 0.93, glide: 0.24, type: 'triangle', lp: 2600 }); k.tone(f * 1.007, 0.16, 0.16 * w, { at: 0.05 + i * 0.105, to: f * 0.92 }); });
    k.tone(1750, 0.12, 0.13, { at: 0.04, a: 0.03, h: 0.36, to: 330, glide: 0.52, vib: [11, 60] }); // 咻——
    for (const [at, v] of [[0.13, 0.85], [0.31, 0.6]]) k.boom(47, 0.16, v * w, { at }); // 咯噔
    k.modes(420, 0.3, HOOK, { at: 0.56 }); k.noise(0.05, 0.25, { at: 0.56, type: 'lowpass', f: 900 });
  } },
  /** 接回来：嗖地吸进手里，"嗒"还是那一声挂扣，然后松一口气 */
  beadback: { v: 0.6, tuned: 1, gap: 0.09, poly: 2, pr: 3, rev: 0.25, duck: [0.25, 0.4], key: (o) => cat(clamp(o.lv ?? 0, 0, 4), tone(o)), f(k, o) {
    const lv = clamp(o.lv ?? 0, 0, 4), at = 0.07; k.noise(0.03, 0.4, { a: 0.07, f: 800, to: 4600, q: 1.2 }); k.tone(240, 0.03, 0.22, { a: 0.06, to: 900, glide: 0.08 });
    k.noise(0.012, 0.6, { at, f: 4600, q: 1 }); k.tone(210, 0.09, 0.5, { at, to: 80, glide: 0.05 });
    [-2, 0, 2].slice(lv ? 0 : 1).forEach((s, i, a) => { const f = mel(o, s), last = i === a.length - 1; k.modes(f, 0.42, HOOK, { at: at + i * 0.06, d: last ? 1.8 : 1 }); if (last) k.bell(f, 0.6, 0.16, { at: at + i * 0.06 }); });
    if (!lv) return; for (const s of [0, 4, 7]) k.tone(deg(o, s, 58), 0.55 + 0.08 * lv, 0.13, { at: at + 0.1, a: 0.05, h: 0.06, type: 'triangle', lp: 1400 }); k.noise(0.45, 0.16, { at: at + 0.12, a: 0.06, f: 1300, to: 380, q: 0.9 });
  } },
  /** 孔满了还硬串：一排珠子互相撞，"咯咯咯"塞不进去 */
  full: { v: 0.62, gap: 0.12, poly: 1, pr: 2, key: () => 0, f(k) { [1, 0.94, 0.86, 0.7].forEach((r, i) => { k.modes(520 * r, 0.5 - 0.05 * i, HOOK, { at: i * 0.038, d: 0.45 }); k.noise(0.008, 0.25, { at: i * 0.038, f: 3000, q: 1 }); }); k.tone(150, 0.12, 0.5, { at: 0.11, to: 90, type: 'triangle' }); } },
  /** 奇招：两把锁扣先后"咔、咔"，再是两个音扣在一起 */
  link: { v: 0.6, tuned: 1, room: 0.42, gap: 0.12, lag: 0.5, poly: 2, pr: 3, rev: 0.35, duck: [0.3, 0.55, 0.2], key: (o) => cat(clamp(o.lv ?? 1, 1, 3), tone(o)), f(k, o) {
    const lv = clamp(o.lv ?? 1, 1, 3), t = 0.15;
    for (const [at, p] of [[0, 1], [0.075, 1.26]]) { k.noise(0.012, 0.7, { at, f: 3300 * p, q: 1.2, a: 0.0004 }); k.modes(980 * p, 0.36, [[1, 1, 0.05], [1.73, 0.6, 0.04], [2.9, 0.4, 0.03]], { at }); k.tone(260 * p, 0.05, 0.4, { at, to: 140 }); }
    [[0, 3], [2, 5], [3, 7], [5, 8]].slice(0, 1 + lv).forEach(([a, b], i) => { for (const s of [a, b]) { k.bell(mel(o, s), 0.5 + 0.12 * i, 0.19, { at: t + i * 0.085 }); k.brass(mel(o, s) / 2, 0.2 + 0.1 * i, 0.15, { at: t + i * 0.085 }); } });
    k.modes(mel(o, 5) * 2, 0.07, STEEL, { at: t + lv * 0.085, d: 2 }); k.noise(0.4, 0.09, { at: t + lv * 0.085, type: 'highpass', f: 6000 }); k.boom(72, 0.2, 0.4, { at: t });
  } },
  /** 剑谱收进一个新的：盖章 */
  dex: { v: 0.62, tuned: 1, room: 0.3, gap: 0.3, lag: 0.6, poly: 1, pr: 2, rev: 0.25, key: tone, f(k, o) { k.boom(92, 0.12, 0.6); k.noise(0.03, 0.6, { type: 'lowpass', f: 1800 }); [3, 5].forEach((s, i) => { k.bell(mel(o, s, 78), 0.5 + 0.3 * i, 0.24, { at: 0.07 + i * 0.08 }); }); k.noise(0.3, 0.06, { at: 0.15, type: 'highpass', f: 7000 }); } },

  // —————————————— 甩、贼、魂、局势 ——————————————
  /** 举剑过顶：风往上走，剑身自己嗡起来 */
  raise: { v: 0.5, gap: 0.15, poly: 1, pr: 2, rev: 0.15, key: (o) => cat(Math.round(big01(o.len) * 4)), f(k, o) {
    const L = big01(o.len), m = 1 - 0.5 * L; k.noise(0.1, 0.62, { a: 0.13, f: 380 * m, to: 2900 * m, q: 1.1 }); k.tone(110 * m, 0.3, 0.42, { a: 0.1, to: 230 * m, glide: 0.16, type: 'triangle' });
    k.modes(1320 * m, 0.13, STEEL, { a: 0.05, at: 0.08, d: 1.8 }); k.tone(660 * m, 0.4, 0.11, { at: 0.1, a: 0.08, h: 0.15, vib: [7, 22] });
  } },
  /** 甩出去：抡圆的一声闷响，那颗怪打着转叫唤着飞远 */
  throw: { v: 0.72, gap: 0.08, poly: 2, pr: 2, rev: 0.15, key: (o) => cat(lvOf(o)), f(k, o) {
    const L = lvOf(o) - 1, m = 1 - 0.17 * L, g = k.trem(17, 0.7, [11, 0.5]); k.noise(0.2, 0.7, { a: 0.02, f: 2800 * m, to: 420, q: 0.9 }); k.tone(170 * m, 0.16, 0.7, { to: 55 });
    k.tone(560 * m, 0.3, 0.3, { at: 0.02, a: 0.02, h: 0.04, to: 200 * m, glide: 0.4, type: 'sawtooth', lp: 1900 * m, lpTo: 700, vib: [13, 70], out: g }); k.noise(0.3, 0.3, { at: 0.03, a: 0.03, f: 1400 * m, to: 500, q: 1.4, out: g });
    if (L > 1) k.noise(0.4, 0.8, { kind: 'brown', type: 'lowpass', f: 800, to: 110 });
  } },
  /** 偷剑贼：捂着嘴"嘿嘿嘿嘿——嘿？" */
  thief: { v: 2.5, gap: 0.4, poly: 1, pr: 3, rev: 0.12, duck: [0.35, 0.7, 0.2], key: () => cat((Math.random() * 3) | 0), f(k) {
    const m = k.mouth([[480, 5, 1], [2050, 8, 0.85], [2900, 9, 0.5]]), p = k.r(0.94, 1.08); let t = 0;
    for (const [r, d, to] of [[1.06, 0.055, 0.9], [0.98, 0.055, 0.88], [1.08, 0.055, 0.9], [0.94, 0.06, 0.86], [1, 0.16, 1.5]]) {
      k.noise(0.03, 0.22, { at: t, a: 0.012, f: 2300, q: 1.6 }); k.tone(345 * p * r, d, 0.6, { at: t + 0.022, a: 0.01, h: 0.02, to: 345 * p * r * to, glide: d, type: 'sawtooth', out: m }); t += d > 0.1 ? 0 : 0.105 + (r < 0.95 ? 0.05 : 0);
    }
  } },
  /** 仇人登场：锣一敲，半音贴着半音往上拱，和偷剑贼那声坏笑叠着响 */
  foe: { v: 0.5, gap: 1, poly: 1, pr: 3, rev: 0.4, duck: [0.6, 1.5, 0.3], f(k, o) {
    const f = deg(o, -3, 45); gong(k, 131, 0.5, 2); k.boom(44, 0.8, 0.9); [0, 0.46, 0.92].forEach((at, i) => { const q = f * 2 ** (i / 12); k.brass(q, 0.32, 0.4, { at, a: 0.02, h: 0.1, lp: 420, lpTo: 1800, lpT: 0.12 }); k.brass(q * 1.414, 0.32, 0.26, { at, a: 0.02, h: 0.1, lp: 420, lpTo: 1800, lpT: 0.12 }); k.boom(54, 0.28, 0.7, { at }); });
  } },
  foeDown: { v: 0.7, tuned: 1, room: 0.7, gap: 1, poly: 1, pr: 3, rev: 0.4, duck: [0.5, 1, 0.3], f(k, o) {
    k.boom(46, 0.6, 0.8); [-2, 0, 1, 2, 3, 5].forEach((s, i, a) => { const last = i === a.length - 1, at = 0.03 + i * 0.075; k.brass(mel(o, s, 60), last ? 0.8 : 0.16, 0.34, { at, h: last ? 0.15 : 0.02, vib: last ? [5.5, 10] : undefined }); k.bell(mel(o, s), last ? 1 : 0.3, 0.17, { at }); });
    for (const s of [0, 4, 7]) k.brass(deg(o, s, 55), 0.8, 0.15, { at: 0.405, h: 0.15 }); k.noise(0.9, 0.1, { at: 0.405, type: 'highpass', f: 5400 });
  } },
  /** 魂潮：一把风铃从高处散下来，尾巴往上一勾 */
  soul: { v: 0.62, tuned: 1, gap: 1, poly: 1, pr: 3, rev: 0.65, duck: [0.45, 1.3, 0.25], f(k, o) {
    [9, 7, 8, 5, 6, 3].forEach((s, i) => { const f = mel(o, s, 78), at = i * 0.075 + k.rnd() * 0.02; k.modes(f, 0.17, [[1, 1, 0.9], [1.006, 0.7, 0.9], [2.76, 0.25, 0.4]], { at }); k.noise(0.012, 0.12, { at, f: 7000, q: 1 }); });
    [3, 5, 6].forEach((s, i) => { const f = mel(o, s, 78); k.tone(f * 0.97, 0.7, 0.13, { at: 0.55 + i * 0.13, a: 0.03, to: f, glide: 0.09, vib: [5, 14] }); k.tone(f / 2, 0.6, 0.12, { at: 0.55 + i * 0.13, a: 0.03, type: 'triangle' }); }); k.noise(0.7, 0.1, { a: 0.35, f: 3000, to: 8000, q: 1 });
  } },
  /** 发光的还在等你：隔一会儿轻轻叫一声 */
  soulcall: { v: 0.3, tuned: 1, gap: 0.5, poly: 1, pr: 0, rev: 0.6, key: (o) => cat((Math.random() * 3) | 0, tone(o)), f(k, o) { const s = (k.rnd() * 3) | 0; [3 + s, 5 + s].forEach((q, i) => k.modes(mel(o, q, 78), 0.3, [[1, 1, 0.7], [1.007, 0.6, 0.7], [2.76, 0.18, 0.3]], { at: i * 0.12 })); } },
  /** 又凶一档：战鼓从远处压过来，一声近过一声。beat 为当前曲子一拍的秒数，鼓点踩在拍上 */
  heat: { v: 0.55, gap: 1, poly: 1, pr: 3, rev: 0.4, duck: [0.3, 1.4], f(k, o) {
    const n = clamp(o.n ?? 1, 1, 6), b = clamp(o.beat ?? 0.48, 0.35, 0.7), hits = n > 2 ? [0, 0.75, 1, 1.75, 2, 2.5] : [0, 1, 1.5, 2];
    hits.forEach((q, i) => { const u = (i + 1) / hits.length, at = q * b; k.boom(62 - 2 * n, 0.3 + 0.35 * u, 0.35 + 0.65 * u, { at }); k.noise(0.05 + 0.05 * u, 0.25 + 0.5 * u, { at, kind: 'brown', type: 'lowpass', f: 260 + 1100 * u * u, to: 150 }); });
    const f = deg(o, -3, 36); k.brass(f * 2, 0.5, 0.1 + 0.05 * n, { a: 1.6 * b, h: 0.4 * b, lp: 200, lpTo: 420 + 130 * n, lpT: 2 * b }); if (n > 1) k.brass(f * 2 * 1.0595, 0.45, 0.04 + 0.03 * n, { at: b, a: 0.8 * b, h: 0.3 * b, lp: 200, lpTo: 420 + 110 * n, lpT: b });
  } },
  /** Boss 露破绽：壳子裂开，里面"叮——"地亮一下。没解决的五度，等你那一戳 */
  open: { v: 0.74, tuned: 1, gap: 0.4, poly: 1, pr: 3, rev: 0.35, duck: [0.45, 0.8, 0.3], key: tone, f(k, o) {
    k.noise(0.03, 0.8, { f: 2400, q: 0.6, a: 0.0005 }); k.noise(0.25, 0.7, { kind: 'debris', type: 'highpass', f: 1600, rate: 1.3 }); k.boom(84, 0.16, 0.6);
    [0, 0.13, 0.26].forEach((at, i) => { for (const s of [3, 6]) k.modes(mel(o, s, 76), 0.24 - 0.04 * i, [[1, 1, 0.34], [2.76, 0.4, 0.16], [5.4, 0.15, 0.06]], { at: 0.05 + at }); }); k.noise(0.12, 0.18, { a: 0.22, f: 2500, to: 7500, q: 1.2 });
  } },
  /** 从 Boss 身上扯下一块：先绷着，再"刺啦——啵" */
  tear: { v: 0.66, gap: 0.2, poly: 1, pr: 3, rev: 0.2, duck: [0.5, 0.6, 0.35], key: () => cat((Math.random() * 2) | 0), f(k) {
    const g = k.trem(46, 0.75, [19, 0.32]); k.noise(0.12, 1, { a: 0.03, h: 0.2, f: 1500, mid: 3400, midAt: 0.6, to: 1100, q: 1.5, out: g }); k.noise(0.3, 0.9, { kind: 'crackle', f: 2100, q: 0.6, rate: 0.8 }); k.tone(210, 0.1, 0.4, { a: 0.02, h: 0.18, to: 520, glide: 0.28, type: 'sawtooth', lp: 900, out: g });
    k.tone(640, 0.12, 0.7, { at: 0.3, to: 120, glide: 0.06 }); k.boom(50, 0.45, 0.9, { at: 0.3 }); k.noise(0.18, 0.6, { at: 0.3, f: 2300, to: 420, q: 1.2 });
  } },
  /** 蹲下、弹起、划个弧落下来。dur 为滞空秒数，听音高就知道什么时候砸到 */
  leap: { v: 0.62, gap: 0.07, poly: 3, pr: 1, key: (o) => cat(Math.round((o.dur ?? 0.8) * 5)), f(k, o) {
    const D = Math.round((o.dur ?? 0.8) * 5) / 5; k.tone(190, 0.12, 0.5, { to: 520, glide: 0.07, vib: [34, 180] }); k.noise(0.05, 0.3, { kind: 'brown', type: 'lowpass', f: 800 });
    k.tone(620, D * 0.5, 0.15, { at: 0.04, a: D * 0.3, to: 1150, glide: D * 0.42, vib: [9, 30] }); k.tone(1150, 0.05, 0.17, { at: 0.04 + D * 0.42, a: D * 0.2, h: D * 0.28, to: 380, glide: D * 0.5 });
  } },
  plop: { v: 0.72, gap: 0.05, poly: 3, pr: 1, key: () => cat((Math.random() * 3) | 0), f(k) { const p = k.r(0.88, 1.14); k.tone(210 * p, 0.12, 0.7, { to: 66, glide: 0.05 }); k.noise(0.07, 0.5, { type: 'lowpass', f: 1300, to: 300 }); k.tone(300 * p, 0.05, 0.25, { at: 0.035, to: 760 * p, glide: 0.035 }); } },

  // —————————————— 过场 ——————————————
  /** 上岸 / 重开：吸一口气，dur 秒后正好和新曲子的第一拍一起落地 */
  ashore: { v: 0.6, tuned: 1, gap: 0.6, poly: 1, pr: 3, rev: 0.3, f(k, o) {
    const D = clamp(o.dur ?? 0.5, 0.25, 1.4), at = D; k.noise(0.05, 0.5, { a: D, f: 420, to: 4200, q: 0.9 }); k.tone(mel(o, -2, 58), 0.04, 0.2, { a: D, to: mel(o, 0, 58), glide: D, type: 'triangle' });
    for (let i = 0; i < 4; i++) k.boom(88, 0.1, 0.18 + 0.12 * i, { at: D * (0.4 + 0.15 * i) });
    k.boom(48, 0.6, 0.9, { at }); k.noise(0.9, 0.2, { at, type: 'highpass', f: 5200 }); for (const s of [0, 7, 12]) k.brass(deg(o, s, 55), 0.45, 0.2, { at, h: 0.05 }); k.modes(mel(o, 5) * 2, 0.05, STEEL, { at, d: 2 });
  } },
  /** 渡口：剑"锵"地横过来搭在岸上，水花一响，主题只唱半句「5, 1 2 3 5」，后半句留给下一座岛 */
  ferry: { v: 0.52, tuned: 1, gap: 1.2, poly: 1, pr: 3, rev: 0.45, f(k, o) {
    k.noise(0.03, 0.6, { f: 4600, q: 0.7, a: 0.0005 }); k.modes(deg(o, 0, 76), 0.17, STEEL, { d: 3.4 }); for (const at of [0, 0.19]) { k.boom(70, 0.35, at ? 0.45 : 0.8, { at }); k.modes(230, 0.5, [[1, 1, 0.16], [2.4, 0.5, 0.08]], { at, type: 'triangle' }); }
    k.noise(0.7, 0.32, { at: 0.24, a: 0.12, f: 1500, mid: 2700, to: 600, q: 0.7 }); for (let i = 0; i < 5; i++) { const f = k.r(420, 900); k.tone(f, 0.06, 0.1, { at: 0.4 + i * 0.09, to: f * 2, glide: 0.04 }); }
    [-2, 0, 1, 2, 3].forEach((s, i, a) => { const last = i === a.length - 1; k.bell(mel(o, s), last ? 1.3 : 0.5, 0.25, { at: 0.5 + i * 0.15 }); k.tone(mel(o, s) / 2, last ? 1 : 0.35, 0.18, { at: 0.5 + i * 0.15, a: 0.02, type: 'triangle' }); });
  } },

  // —————————————— 切物 ——————————————
  cutsoft: { v: 0.83, gap: 0.035, lag: 0.08, poly: 5, pr: 1, key: () => cat((Math.random() * 3) | 0), f(k) {
    k.noise(0.1, 0.5, { f: 3400 * k.r(0.85, 1.2), to: 1300, q: 0.6, a: 0.002 });
    k.modes(k.r(540, 700), 0.32, [[1, 1, 0.07], [2.4, 0.4, 0.04]]);
    k.noise(0.12, 0.35, { kind: 'crackle', type: 'highpass', f: 1800, at: 0.012 });
  } },
  /** 砍树：斧劈般的脆裂 + 木桩闷响；big 越大越沉、裂得越久 */
  cutwood: { v: 0.76, gap: 0.05, lag: 0.12, poly: 4, pr: 2, rev: 0.1, key: (o) => cat(clamp(Math.round(o.big ?? 1), 0, 6), (Math.random() * 2) | 0), f(k, o) {
    const B = clamp(o.big ?? 1, 0, 6) / 6, f = 430 * 2 ** (-1.3 * B) * k.r(0.95, 1.06);
    k.noise(0.03, 0.8, { f: 2600 - 900 * B, q: 0.7, a: 0.0005 });
    k.modes(f, 0.6, [[1, 1, 0.13 + 0.12 * B], [2.42, 0.5, 0.08], [4.1, 0.25, 0.045]], { type: 'triangle' });
    k.boom(78 - 34 * B, 0.18 + 0.4 * B, 0.5 + 0.35 * B);
    for (let i = 0, n = 2 + Math.round(5 * B); i < n; i++) k.noise(0.03 + 0.03 * B, k.r(0.25, 0.5), { at: 0.035 + i * k.r(0.02, 0.045), f: k.r(700, 1900) * (1 - 0.3 * B), q: 2.2 });
    if (B > 0.25) k.noise(0.3 + 0.7 * B, 0.7 * B, { kind: 'debris', f: 1200, q: 0.5, at: 0.06 });
  } },
  /** 斩石：硬脆的崩裂 + 低频断层 + 碎块滚落 */
  cutstone: { v: 0.64, gap: 0.05, lag: 0.12, poly: 4, pr: 2, rev: 0.16, duck: [0.15, 0.2], key: (o) => cat(clamp(Math.round(o.big ?? 2), 0, 6), (Math.random() * 2) | 0), f(k, o) {
    const B = clamp(o.big ?? 2, 0, 6) / 6;
    k.noise(0.045, 0.85, { f: 3400 - 1200 * B, to: 1200, q: 0.5, a: 0.0005 });
    k.modes(980 * 2 ** (-B) * k.r(0.95, 1.05), 0.2, [[1, 1, 0.12], [1.71, 0.7, 0.09], [3.2, 0.5, 0.05]], { type: 'triangle' });
    k.noise(0.22 + 0.3 * B, 0.9, { kind: 'brown', type: 'lowpass', f: 1500, to: 160 });
    k.boom(64 - 28 * B, 0.28 + 0.55 * B, 0.7 + 0.25 * B);
    k.noise(0.35 + 1.1 * B, 0.75, { kind: 'debris', f: 1900 - 700 * B, q: 0.4, at: 0.03, rate: 1.15 - 0.35 * B });
  } },
  thud: { v: 0.43, gap: 0.06, poly: 4, pr: 1, key: (o) => cat(Math.round(clamp01(o.vol ?? 0.6) * 5)), f(k, o) {
    const B = clamp01(o.vol ?? 0.6); // vol 同时决定音量与体量
    k.boom(58 - 22 * B, 0.2 + 0.45 * B, 0.95); k.noise(0.12 + 0.2 * B, 0.8, { kind: 'brown', type: 'lowpass', f: 700, to: 120 });
    k.noise(0.3 + 0.5 * B, 0.35 * B, { kind: 'debris', type: 'lowpass', f: 1500, at: 0.02 });
  } },
  grass: { v: 0.25, gap: 0.06, poly: 2, pr: 0, key: (o) => cat((o.n ?? 1) > 6 ? 1 : 0, (Math.random() * 3) | 0), f(k, o) {
    const m = (o.n ?? 1) > 6 ? 1 : 0;
    k.noise(0.09 + 0.05 * m, 0.4, { a: 0.012, f: 4600 * k.r(0.85, 1.15), to: 2600, q: 0.7 }); k.noise(0.1, 0.4 + 0.2 * m, { kind: 'crackle', type: 'highpass', f: 3200, a: 0.006 });
  } },

  // —————————————— 拾取与成长 ——————————————
  xp: { v: 0.33, tuned: 1, gap: 0.03, lag: 0.06, poly: 5, pr: 0, key: (o) => cat(Math.min(o.n ?? 0, 14), tone(o)), f(k, o) {
    const f = rung(o, Math.min(o.n ?? 0, 14), 74); k.tone(f * 0.97, 0.12, 0.5, { to: f, glide: 0.015 }); k.tone(f * 2, 0.05, 0.12);
  } },
  coin: { v: 0.2, tuned: 1, gap: 0.045, lag: 0.09, poly: 5, pr: 0, key: (o) => cat(Math.min(o.n ?? 0, 6), tone(o)), f(k, o) {
    const f = rung(o, Math.min(o.n ?? 0, 6), 83);
    k.modes(f, 0.32, [[1, 1, 0.06], [2.4, 0.35, 0.04]]); k.modes(f * 1.498, 0.36, [[1, 1, 0.2], [2.4, 0.3, 0.09]], { at: 0.045 });
  } },
  heal: { v: 0.42, gap: 0.12, poly: 2, pr: 2, rev: 0.35, f(k, o) {
    [0, 4, 7, 12].forEach((s, i) => k.tone(deg(o, s, 67), 0.5, 0.24, { at: i * 0.06, a: 0.012, type: 'triangle' })); k.noise(0.4, 0.05, { type: 'highpass', f: 5000, a: 0.15 });
  } },
  /** 捡回剑碎片：碎晶倒着拼回去 */
  shard: { v: 0.25, tuned: 1, gap: 0.05, lag: 0.12, poly: 4, pr: 1, rev: 0.2, key: (o) => cat(Math.min(o.n ?? 0, 6), tone(o)), f(k, o) {
    const n = Math.min(o.n ?? 0, 6); for (let i = 0; i < 3; i++) k.modes(rung(o, n + i * 2, 79), 0.2 + 0.05 * i, GLASS, { at: i * 0.032 });
    k.noise(0.05, 0.3, { a: 0.07, f: 3000, to: 7500, q: 1 }); k.modes(rung(o, n, 88), 0.06, STEEL, { at: 0.08 });
  } },
  /** 剑阶突破：主题动机随剑阶越走越高、越长、越辉煌（一阶三个音，每阶多一个） */
  tierUp: { v: 0.66, tuned: 1, room: 0.5, gap: 0.4, poly: 1, pr: 3, rev: 0.45, duck: [0.55, 1.1], f(k, o) {
    const T = clamp(o.tier ?? 1, 1, 6), n = 2 + T, st = 0.068, B = T / 6;
    k.boom(52 - 14 * B, 0.7 + 0.6 * B, 0.9); k.noise(0.4 + 0.3 * B, 0.7, { kind: 'brown', type: 'lowpass', f: 1800, to: 160 });
    k.noise(n * st, 0.18 + 0.1 * B, { a: n * st, f: 900, to: 5200, q: 1.4 });
    for (let i = 0; i < n; i++) { const f = rung(o, i, 67); k.bell(f, 0.5 + 0.06 * i, 0.2, { at: i * st }); k.brass(f / 2, 0.22, 0.24 + 0.1 * B, { at: i * st }); }
    const t = n * st, top = rung(o, n, 67);
    k.modes(top * 2, 0.07 + 0.05 * B, STEEL, { d: 3 + 2 * B, at: t }); k.bell(top, 1.3 + B, 0.26, { at: t });
    for (const s of T > 3 ? [0, 7, 12, 16, 19] : [0, 7, 12]) k.brass(deg(o, s, 55), 0.8 + 0.7 * B, 0.13 + 0.05 * B, { at: t, h: 0.12 + 0.2 * B, vib: [5.5, 9] });
    k.boom(44, 0.8 + 0.6 * B, 0.5 + 0.4 * B, { at: t }); k.noise(0.9 + B, 0.1 + 0.08 * B, { type: 'highpass', f: 5200, at: t });
  } },
  tierBack: { v: 0.26, room: 0.2, gap: 0.4, poly: 1, pr: 1, rev: 0.25, f(k, o) { [0, 1, 3].forEach((s, i) => k.bell(rung(o, s, 74), 0.45, 0.24, { at: i * 0.05 })); k.modes(rung(o, 0, 93), 0.05, STEEL, { at: 0.1 }); } },
  tierDown: { v: 0.32, room: 0.05, gap: 0.4, poly: 1, pr: 1, rev: 0.15, f(k, o) { [3, 1, 0].forEach((s, i) => k.tone(rung(o, s, 60), 0.3, 0.32, { at: i * 0.075, type: 'triangle', lp: 1600 })); } },
  /** 斩断地标：轰隆之后一串得意的铃 */
  landmark: { v: 0.62, room: 0.4, gap: 0.3, poly: 1, pr: 2, rev: 0.4, duck: [0.3, 0.6], f(k, o) {
    k.boom(40, 0.9, 0.8); k.noise(0.6, 0.5, { kind: 'brown', type: 'lowpass', f: 900, to: 120 });
    [0, 4, 7, 12, 16, 19].forEach((s, i) => k.bell(deg(o, s, 72), 0.6, 0.15, { at: 0.1 + i * 0.045 }));
  } },
  /** 一刀五杀/十杀/二十杀 */
  multikill: { v: 0.45, gap: 0.1, poly: 2, pr: 2, rev: 0.35, f(k, o) {
    const m = o.n >= 20 ? 2 : o.n >= 10 ? 1 : 0; for (const s of [[0, 7], [0, 7, 12], [0, 7, 12, 16]][m]) k.brass(deg(o, s, 60), 0.4 + 0.25 * m, 0.24, { h: 0.05 });
    k.modes(deg(o, 0, 96), 0.05, STEEL, { d: 1 + m }); k.boom(56, 0.3 + 0.2 * m, 0.45);
  } },

  // —————————————— 主角 ——————————————
  hurt: { v: 1.02, gap: 0.12, poly: 2, pr: 3, duck: [0.4, 0.45], f(k) {
    k.noise(0.12, 0.7, { type: 'lowpass', f: 2600, to: 300 }); k.tone(420, 0.22, 0.42, { to: 110, type: 'sawtooth', lp: 1500 }); k.boom(52, 0.3, 0.8);
    k.modes(1480, 0.16, STEEL, { d: 0.7, at: 0.015, to: 0.88 }); k.noise(0.3, 0.45, { kind: 'debris', type: 'highpass', f: 2600, at: 0.02 }); // 剑断了一截
  } },
  dash: { v: 0.41, gap: 0.08, poly: 2, pr: 1, key: () => cat((Math.random() * 2) | 0), f(k) { k.noise(0.12, 0.6, { a: 0.03, f: 650, mid: 2600 * k.r(0.9, 1.1), midAt: 0.35, to: 800, q: 0.9 }); k.tone(210, 0.12, 0.2, { a: 0.015, to: 480, glide: 0.09 }); } },
  death: { v: 0.6, gap: 1, poly: 1, pr: 3, rev: 0.45, f(k, o) {
    k.boom(38, 1.3, 1); k.noise(0.7, 0.6, { kind: 'brown', type: 'lowpass', f: 1200, to: 90 });
    [9, 7, 4, 2, 0, -3].forEach((s, i) => k.tone(deg(o, s, 60), 0.75, 0.24, { at: 0.12 + i * 0.17, type: 'triangle', a: 0.01, to: deg(o, s, 60) * 0.985, lp: 1800 - 200 * i }));
    k.modes(1200, 0.12, STEEL, { d: 1.6, to: 0.75 }); k.brass(deg(o, -3, 48), 1.2, 0.3, { at: 1.1, a: 0.12, lpTo: 500 });
  } },
  revive: { v: 0.49, gap: 0.5, poly: 1, pr: 3, rev: 0.5, duck: [0.5, 1.2], f(k, o) {
    k.noise(0.3, 0.3, { a: 0.5, f: 500, to: 5200, q: 0.8 });
    [0, 4, 7, 12, 16, 19, 24].forEach((s, i) => { k.bell(deg(o, s, 60), 1, 0.17, { at: 0.1 + i * 0.075 }); k.brass(deg(o, s, 48), 0.9 - 0.06 * i, 0.12, { at: 0.1 + i * 0.075, a: 0.06 }); });
    k.boom(44, 0.9, 0.8, { at: 0.55 }); k.noise(1, 0.1, { type: 'highpass', f: 5600, at: 0.55 });
  } },
  shield: { v: 0.65, gap: 0.1, poly: 2, pr: 2, rev: 0.2, f(k, o) { const f = deg(o, 0, 55); k.tone(f, 0.45, 0.4, { to: f * 1.5, glide: 0.09, fm: 1.6, fmR: 2.01, fmD: 0.25 }); k.tone(f * 3, 0.35, 0.12, { to: f * 4, glide: 0.09 }); k.noise(0.12, 0.2, { f: 2200, q: 2 }); } },
  break: { v: 0.93, gap: 0.06, poly: 3, pr: 2, rev: 0.12, f(k) { k.noise(0.04, 0.8, { f: 3000, q: 0.5, a: 0.0005 }); k.modes(k.r(1500, 1800), 0.24, GLASS, { d: 0.7 }); k.noise(0.5, 0.8, { kind: 'debris', type: 'highpass', f: 1400, rate: 1.2 }); k.boom(80, 0.16, 0.6); } },

  // —————————————— 界面 ——————————————
  click: { v: 0.86, gap: 0.03, poly: 2, pr: 2, f(k) { k.modes(880, 0.5, [[1, 1, 0.05], [2.42, 0.4, 0.03]]); k.noise(0.012, 0.25, { f: 3600, q: 1 }); } },
  pick: { v: 0.34, gap: 0.06, poly: 2, pr: 2, rev: 0.2, f(k, o) { k.tone(300, 0.08, 0.4, { to: 900, glide: 0.03 }); k.bell(deg(o, 7, 67), 0.3, 0.28, { at: 0.02 }); k.bell(deg(o, 12, 67), 0.6, 0.32, { at: 0.09 }); k.modes(deg(o, 0, 96), 0.05, STEEL, { at: 0.09 }); } },
  deny: { v: 0.21, gap: 0.12, poly: 1, pr: 2, f(k) { for (const at of [0, 0.11]) { k.tone(165, 0.09, 0.42, { at, h: 0.03, type: 'square', lp: 700 }); k.tone(156, 0.09, 0.3, { at, h: 0.03, type: 'triangle' }); } } },
  /** 铁匠铺：两锤加淬火 */
  forge: { v: 0.55, gap: 0.2, poly: 1, pr: 3, rev: 0.3, f(k, o) {
    for (const [at, p] of [[0, 1], [0.17, 1.122]]) { k.noise(0.02, 0.6, { at, f: 3800, q: 0.8 }); k.modes(930 * p, 0.24, STEEL, { at, d: 1.3 }); k.tone(210, 0.1, 0.6, { at, to: 88 }); }
    k.noise(0.6, 0.14, { at: 0.24, a: 0.05, type: 'highpass', f: 4200, to: 7000 }); [0, 7, 12].forEach((s, i) => k.bell(deg(o, s, 72), 0.9, 0.16, { at: 0.3 + i * 0.05 }));
  } },

  // —————————————— 敌人与 Boss ——————————————
  spit: { v: 0.64, gap: 0.05, poly: 3, pr: 1, key: () => cat((Math.random() * 3) | 0), f(k) { const p = k.r(0.88, 1.14); k.tone(210 * p, 0.1, 0.5, { to: 620 * p, glide: 0.045 }); k.noise(0.07, 0.35, { f: 1500 * p, to: 650, q: 1.6 }); k.tone(520 * p, 0.06, 0.2, { at: 0.05, to: 240 }); } },
  /** 战鼓与号角：Boss 要来了 */
  warning: { v: 0.45, gap: 1, poly: 1, pr: 3, rev: 0.45, f(k, o) {
    for (let i = 0; i < 3; i++) {
      const at = i * 0.78, f = deg(o, -3, 43); k.boom(46, 0.7, 0.9, { at }); k.noise(0.12, 0.5, { at, kind: 'brown', type: 'lowpass', f: 900, to: 200 });
      k.brass(f, 0.35, 0.34, { at, a: 0.07, h: 0.22, to: f * 1.06, glide: 0.4, lp: 300, lpTo: 1500, lpT: 0.25 }); k.brass(f * 1.498, 0.35, 0.22, { at, a: 0.07, h: 0.22, to: f * 1.588, glide: 0.4, lp: 300, lpTo: 1700, lpT: 0.25 });
      if (i < 2) k.boom(58, 0.25, 0.5, { at: at + 0.52 });
    }
  } },
  elite: { v: 0.55, gap: 0.4, poly: 1, pr: 3, rev: 0.35, duck: [0.35, 0.6], f(k, o) {
    gong(k, 176, 0.4, 1.4); k.boom(56, 0.45, 0.7); [0, 3].forEach((s, i) => k.brass(rung(o, s, 52), 0.3, 0.36, { at: 0.04 + i * 0.14, h: 0.04 + i * 0.12 }));
  } },
  eliteDown: { v: 0.72, gap: 0.2, poly: 2, pr: 3, rev: 0.35, duck: [0.3, 0.5], f(k, o) {
    k.boom(46, 0.6, 0.9); k.noise(0.06, 0.7, { f: 3600, to: 1400, q: 0.5 }); k.noise(0.8, 0.55, { kind: 'debris', type: 'highpass', f: 1500 });
    [0, 7, 12, 16].forEach((s, i) => { k.bell(deg(o, s, 67), 0.8, 0.18, { at: 0.03 + i * 0.04 }); k.brass(deg(o, s, 55), 0.45, 0.14, { at: 0.03 + i * 0.04 }); });
  } },
  slam: { v: 0.72, gap: 0.1, poly: 2, pr: 3, rev: 0.2, duck: [0.4, 0.4], f(k) { k.boom(36, 0.75, 1); k.noise(0.05, 0.5, { f: 1400, q: 0.5 }); k.noise(0.45, 0.95, { kind: 'brown', type: 'lowpass', f: 1300, to: 90 }); k.noise(0.9, 0.5, { kind: 'debris', f: 900, q: 0.4, at: 0.05 }); } },
  /** 巨物起跳：蓄力弹簧 + 上升气流 */
  bossjump: { v: 0.6, gap: 0.15, poly: 2, pr: 2, f(k) { k.tone(72, 0.42, 0.7, { to: 300, glide: 0.3, vib: [17, 90] }); k.noise(0.35, 0.4, { a: 0.09, f: 350, to: 1900, q: 1 }); k.noise(0.12, 0.6, { kind: 'brown', type: 'lowpass', f: 700 }); } },
  /** 大果冻一分为二：湿滑撕裂 + 一串气泡 */
  bosssplit: { v: 0.85, gap: 0.2, poly: 2, pr: 3, rev: 0.2, duck: [0.4, 0.5], f(k) {
    k.noise(0.05, 0.7, { f: 5200, to: 2000, q: 0.6 }); k.noise(0.32, 0.8, { f: 2400, to: 320, q: 1.8 }); k.boom(44, 0.6, 0.9); k.tone(520, 0.3, 0.32, { to: 110, vib: [28, 160] });
    for (let i = 0; i < 6; i++) { const f = k.r(260, 520); k.tone(f, 0.08, 0.2, { at: 0.1 + i * 0.05, to: f * 2.2, glide: 0.035 }); }
  } },
  roar: { v: 0.44, gap: 0.3, poly: 1, pr: 3, rev: 0.35, duck: [0.45, 0.8], f(k) {
    const g = k.trem(24, 0.5, [15, 1.3]);
    for (const m of [1, 1.013, 0.503]) k.tone(96 * m, 0.55, 0.3, { type: 'sawtooth', a: 0.09, h: 0.4, to: 58 * m, glide: 1, lp: 420, lpTo: 1100, lpT: 0.3, q: 3, fm: 0.5, fmR: 0.37, fmD: 1.2, out: g });
    k.noise(0.6, 0.5, { a: 0.08, h: 0.35, f: 620, mid: 1000, to: 380, q: 1.8, out: g }); k.noise(0.7, 0.8, { kind: 'brown', type: 'lowpass', a: 0.06, h: 0.3, f: 320 });
  } },
  charge: { v: 0.28, gap: 0.12, poly: 2, pr: 2, f(k) { const g = k.trem(9, 0.5, [26, 0.7]); k.tone(150, 0.12, 0.42, { a: 0.5, to: 620, glide: 0.62, type: 'sawtooth', lp: 500, lpTo: 2600, lpT: 0.6, out: g }); k.noise(0.12, 0.26, { a: 0.5, f: 700, to: 4200, q: 2, out: g }); } },
  laser: { v: 0.6, gap: 0.08, poly: 3, pr: 2, rev: 0.12, f(k) { for (const m of [1, 1.011]) k.tone(1500 * m, 0.34, 0.26, { type: 'sawtooth', to: 210 * m, glide: 0.26, lp: 3800, lpTo: 900 }); k.noise(0.2, 0.3, { f: 3200, to: 800, q: 1 }); k.boom(70, 0.2, 0.6); } },
  arrow: { v: 0.7, gap: 0.05, poly: 3, pr: 1, key: () => cat((Math.random() * 2) | 0), f(k) { k.tone(196 * k.r(0.95, 1.08), 0.13, 0.42, { type: 'triangle', to: 150 }); k.noise(0.13, 0.4, { at: 0.012, a: 0.012, f: 3300, to: 1300, q: 2.2 }); k.noise(0.01, 0.3, { f: 2600, q: 1 }); } },
  bite: { v: 0.54, gap: 0.08, poly: 2, pr: 1, key: () => cat((Math.random() * 2) | 0), f(k) { for (const at of [0, 0.055]) { k.modes(560 * k.r(0.9, 1.1), 0.36, [[1, 1, 0.05], [2.7, 0.5, 0.03]], { at, type: 'triangle' }); k.noise(0.03, 0.4, { at, f: 1900, q: 1.2 }); } k.tone(150, 0.09, 0.4, { at: 0.05, to: 74 }); } },
  burrow: { v: 0.17, gap: 0.25, poly: 2, pr: 2, f(k) { const g = k.trem(15, 0.7, [30, 0.9]); k.noise(0.4, 1.1, { kind: 'brown', a: 0.12, h: 0.35, f: 260, to: 130, q: 0.6, out: g }); k.noise(0.7, 0.55, { kind: 'crackle', a: 0.1, f: 1300, q: 0.7, rate: 0.7 }); k.tone(52, 0.5, 0.45, { a: 0.1, h: 0.2 }); } },
  emerge: { v: 0.62, gap: 0.2, poly: 2, pr: 3, rev: 0.2, duck: [0.3, 0.4], f(k) { k.boom(40, 0.7, 0.9); k.noise(0.4, 0.8, { a: 0.02, f: 420, mid: 2100, midAt: 0.3, to: 600, q: 0.7 }); k.noise(0.5, 0.9, { kind: 'brown', type: 'lowpass', f: 900, to: 120 }); k.noise(1.1, 0.75, { kind: 'debris', f: 1400, q: 0.4, at: 0.06 }); } },
  teleport: { v: 0.54, gap: 0.08, poly: 3, pr: 1, rev: 0.25, f(k) { k.tone(260, 0.16, 0.36, { a: 0.03, to: 1700, glide: 0.17, vib: [38, 120] }); k.tone(1800, 0.2, 0.18, { at: 0.17, to: 520 }); k.noise(0.14, 0.2, { a: 0.09, f: 1800, to: 6000, q: 1.4 }); } },
  summon: { v: 0.39, gap: 0.2, poly: 2, pr: 2, rev: 0.45, f(k, o) { [0, 3, 8].forEach((s, i) => k.tone(deg(o, s - 3, 48), 0.8, 0.26, { at: i * 0.07, a: 0.05, fm: 1.2, fmR: 1.5, fmD: 0.6 })); k.noise(0.4, 0.3, { a: 0.35, f: 400, to: 2400, q: 2.4 }); } },

  // —————————————— 元素 ——————————————
  zap: { v: 0.78, gap: 0.045, poly: 4, pr: 1, key: () => cat((Math.random() * 4) | 0), f(k) {
    for (let i = 0; i < 4; i++) { const f = k.r(500, 2300); k.tone(f, 0.05, 0.2, { at: i * 0.028, type: 'sawtooth', to: f * k.r(0.35, 0.7), lp: 5000 }); }
    k.noise(0.16, 0.6, { kind: 'crackle', type: 'highpass', f: 2200, rate: 1.6 }); k.noise(0.04, 0.45, { f: 4200, q: 0.8 }); k.tone(120, 0.1, 0.3, { to: 60, type: 'square', lp: 500 });
  } },
  burn: { v: 0.35, gap: 0.08, poly: 3, pr: 1, key: () => cat((Math.random() * 2) | 0), f(k) { k.noise(0.3, 0.45, { a: 0.05, f: 480, mid: 1300, to: 420, q: 0.7 }); k.noise(0.3, 0.6, { kind: 'crackle', f: 2600, q: 0.6 }); k.noise(0.25, 0.5, { kind: 'brown', type: 'lowpass', a: 0.04, f: 420 }); } },
  freeze: { v: 0.32, tuned: 1, gap: 0.07, poly: 3, pr: 1, rev: 0.25, key: (o) => cat((Math.random() * 3) | 0, tone(o)), f(k, o) { for (let i = 0; i < 4; i++) k.modes(rung(o, 6 - i + ((k.rnd() * 2) | 0), 86), 0.15, GLASS, { at: i * 0.034 }); k.noise(0.2, 0.2, { type: 'highpass', a: 0.01, f: 6500, to: 4000 }); k.noise(0.18, 0.5, { kind: 'crackle', f: 5200, q: 0.8 }); } },
  explode: { v: 0.7, gap: 0.05, lag: 0.12, poly: 4, pr: 2, rev: 0.18, duck: [0.25, 0.3], key: () => cat((Math.random() * 3) | 0), f(k) { const p = k.r(0.88, 1.12); k.noise(0.03, 0.6, { f: 2600, q: 0.5, a: 0.0005 }); k.boom(44 * p, 0.45, 1); k.noise(0.4, 1, { kind: 'brown', type: 'lowpass', f: 2600 * p, to: 130 }); k.noise(0.3, 0.3, { f: 1500 * p, to: 400, q: 0.5 }); k.noise(0.5, 0.4, { kind: 'debris', f: 2100, q: 0.4, at: 0.04 }); } },
  /** 剑气离刃 */
  wave: { v: 0.62, gap: 0.06, poly: 3, pr: 1, rev: 0.12, key: () => cat((Math.random() * 2) | 0), f(k) { const p = k.r(0.94, 1.08); k.noise(0.26, 0.5, { a: 0.015, f: 1100 * p, mid: 3300 * p, midAt: 0.2, to: 700, q: 1.6 }); k.tone(620 * p, 0.28, 0.26, { to: 190, type: 'triangle', fm: 0.7, fmR: 1.5 }); k.modes(1500 * p, 0.08, STEEL); } },
  magic: { v: 0.32, tuned: 1, gap: 0.05, poly: 3, pr: 1, rev: 0.3, key: (o) => cat((Math.random() * 3) | 0, tone(o)), f(k, o) { const s = (k.rnd() * 3) | 0; for (let i = 0; i < 4; i++) k.tone(rung(o, s + i * 2, 72), 0.3, 0.2, { at: i * 0.036, fm: 0.8, fmR: 3.01, fmD: 0.1 }); k.noise(0.25, 0.1, { a: 0.06, f: 5000, q: 0.7 }); } },

  // —————————————— 终结斩 ——————————————
  finisherStart: { v: 0.86, gap: 1, poly: 1, pr: 3, rev: 0.45, f(k) { k.boom(32, 1.6, 1); k.noise(0.6, 0.7, { kind: 'brown', type: 'lowpass', f: 1500, to: 90 }); gong(k, 98, 0.5, 2.6); k.modes(740, 0.07, STEEL, { d: 4, a: 0.02 }); k.noise(0.1, 0.36, { at: 0.1, a: 0.6, f: 300, to: 4200, q: 1.2 }); } },
  /** 连打：每一下都比上一下高半音、更亮、更急 */
  mash: { v: 1.08, gap: 0.03, poly: 5, pr: 3, rev: 0.12, f(k, o) {
    const n = Math.min(o.n ?? 1, 40), i = n < 24 ? n : 24 + (n - 24) * 0.4, f = 110 * 2 ** (i / 12), h = n / 40;
    k.boom(70 + 20 * h, 0.16, 0.8); k.noise(0.03, 0.4, { f: 1800 + 2600 * h, q: 0.7 });
    k.brass(f, 0.2 + 0.1 * h, 0.42, { a: 0.004, lp: 900 + 3000 * h, lpTo: 500 }); k.brass(f * 1.498, 0.18, 0.2, { a: 0.004, lp: 900 + 2600 * h, lpTo: 500 });
    k.modes(f * 4, 0.05 + 0.07 * h, STEEL, { d: 0.8 }); k.noise(0.1, 0.1 + 0.16 * h, { a: 0.03, f: 1500 + 3500 * h, to: 3000 + 5000 * h, q: 1.2 });
  } },
  /** 骤静：世界屏住呼吸，只剩剑尖的嗡鸣 */
  finisherHold: { v: 0.14, gap: 0.5, poly: 1, pr: 3, rev: 0.5, f(k) { for (const [f, v] of [[2637, 0.2], [2643, 0.16], [5276, 0.05], [3951, 0.05]]) k.tone(f, 0.07, v, { a: 0.3, h: 0.2 }); } },
  finisherSlash: { v: 0.94, gap: 0.5, poly: 1, pr: 3, rev: 0.3, f(k) {
    k.noise(0.28, 0.9, { a: 0.09, f: 350, mid: 6500, midAt: 0.35, to: 260, q: 0.7 }); k.noise(0.4, 1.2, { kind: 'brown', type: 'lowpass', a: 0.07, f: 300, mid: 1600, to: 90 });
    k.tone(1300, 0.32, 0.3, { to: 52, glide: 0.24, type: 'sawtooth', lp: 2600, lpTo: 200 }); k.modes(1976, 0.14, STEEL, { d: 1.4 }); k.tone(170, 0.3, 0.6, { a: 0.05, to: 34 });
  } },
  /** 天地同裂：两记重锤、冲击波、长长的碎裂与回声 */
  finisherImpact: { v: 1.1, gap: 0.5, poly: 1, pr: 3, rev: 0.6, f(k, o) {
    k.tone(150, 2.2, 1, { to: 27, glide: 0.16, a: 0.002 }); k.tone(110, 1.5, 0.6, { at: 0.07, to: 33, glide: 0.14, type: 'triangle' });
    k.noise(0.05, 0.9, { f: 4200, to: 1500, q: 0.4, a: 0.0005 }); k.noise(1.3, 1, { kind: 'brown', type: 'lowpass', f: 5200, to: 70 }); k.noise(0.7, 0.3, { type: 'lowpass', f: 7000, to: 300 });
    k.noise(2.4, 1.4, { kind: 'debris', type: 'highpass', f: 1500, at: 0.05, h: 1, rate: 0.85 }); k.noise(2.4, 2, { kind: 'debris', f: 800, q: 0.4, rate: 0.62, at: 0.12, off: 0.1, h: 2 });
    for (let i = 0; i < 16; i++) { const p = i / 16; k.modes(rung(o, 11 - Math.floor(p * 9) + ((k.rnd() * 3) | 0), 76), 0.11 * (1 - p * 0.7), GLASS, { at: 0.08 + p * p * 2.2 + k.rnd() * 0.05, d: 1.4 }); }
    for (const [at, v] of [[0.42, 0.45], [0.86, 0.25], [1.35, 0.13]]) { k.boom(34, 0.7, v, { at }); k.noise(0.5, v, { kind: 'brown', type: 'lowpass', f: 500, to: 80, at }); }
    gong(k, 73, 0.4, 3);
  } },
  /** 凯旋：主题「越斩越长」——同一动机一次比一次多一个音 */
  victory: { v: 0.41, gap: 1, poly: 1, pr: 3, rev: 0.4, f(k, o) {
    const st = 0.105, L = [[-5, 0, 2], [-5, 0, 2, 4], [-5, 0, 2, 4, 7, 9, 12]]; let t = 0;
    L.forEach((ns, r) => {
      ns.forEach((s, i) => { const last = i === ns.length - 1, d = last ? (r === 2 ? 1.6 : 0.3) : 0.12, at = t + i * st; k.brass(deg(o, s, 60), d, 0.36, { at, h: last ? 0.1 : 0.03, vib: last ? [5.6, 12] : undefined }); k.bell(deg(o, s, 72), last ? 0.8 : 0.3, 0.14, { at }); });
      k.boom(56, 0.3, 0.6, { at: t }); t += ns.length * st; if (r < 2) t += 0.16;
    });
    t -= st; k.boom(40, 1, 0.9, { at: t }); k.noise(1.6, 0.16, { type: 'highpass', f: 5000, at: t });
    for (const s of [-12, 0, 4, 7]) k.brass(deg(o, s, 60), 1.5, 0.17, { at: t, h: 0.35 }); [12, 16, 19, 24, 28].forEach((s, i) => k.bell(deg(o, s, 72), 1.1, 0.1, { at: t + 0.12 + i * 0.07 }));
  } },

  /** 兜底：不认识的名字给一个轻巧中性的"啵" */
  blip: { v: 0.72, gap: 0.05, poly: 3, pr: 0, f(k, o) { const f = rung(o, o.n ?? 2, 67); k.tone(f * 0.8, 0.14, 0.45, { to: f, glide: 0.03, type: 'triangle' }); k.noise(0.02, 0.15, { f: 3000, q: 1 }); } },
};
/** 锣：不协和分音 + 微微上弯 */
function gong(k, f, v, d) { for (const [r, a, t] of [[1, 1, 1], [1.52, 0.7, 0.8], [2.31, 0.6, 0.62], [2.98, 0.42, 0.45], [4.12, 0.3, 0.3]]) k.tone(f * r * 0.97, d * t, v * a * 0.5, { a: 0.012, to: f * r, glide: 0.25, vib: [4.3 + r, 6] }); k.noise(d * 0.35, v * 0.2, { a: 0.02, f: 2600, to: 900, q: 0.5 }); }

// 未知名称 → 最像的已有音效
const GUESS = [
  [/finish|ultim/i, 'finisherImpact'], [/slice|slash|cut/i, 'slice'], [/swing|swish|whoosh|jump|leap|fly/i, 'dash'], [/boom|explo|bomb|blast/i, 'explode'], [/slam|quake|stomp|land|crash|fall/i, 'slam'],
  [/ice|frost|snow|cold/i, 'freeze'], [/fire|flame|burn|lava/i, 'burn'], [/bolt|thunder|light|elec|spark/i, 'zap'], [/clang|block|metal|armor|steel/i, 'clang'], [/glass|crystal|shatter|crack/i, 'break'],
  [/stone|rock|wall/i, 'cutstone'], [/wood|tree|log/i, 'cutwood'], [/shoot|shot|throw|spit|spore|ball/i, 'spit'], [/roar|growl|howl|rage/i, 'roar'], [/warn|alert|alarm|boss/i, 'warning'],
  [/buy|unlock|upgrade/i, 'forge'], [/open|select|confirm|choose/i, 'pick'], [/hover|tab|close|tick|btn|button|ui/i, 'click'], [/no|fail|error|lock/i, 'deny'], [/win|clear|star/i, 'ultReady'], [/hit|hurt|punch|bump/i, 'hit'], [/spell|cast|buff|orb/i, 'magic'],
];
export const resolve = (name) => (Object.hasOwn(SFX, name) ? name : GUESS.find(([re]) => re.test(name))?.[1] ?? 'blip');

// 只算时间不发声的假上下文：几十微秒就能量出一个音效有多长
const hush = () => {}, mute = { connect: (n) => n, start: hush, stop: hush };
for (const k of ['gain', 'frequency', 'detune', 'Q', 'playbackRate']) mute[k] = { value: 0, setValueAtTime: hush, linearRampToValueAtTime: hush, exponentialRampToValueAtTime: hush };
const dry = (sampleRate) => ({ dry: true, sampleRate, createGain: () => mute, createOscillator: () => mute, createBiquadFilter: () => mute, createBufferSource: () => mute });
/** 音效时长（秒）。rnd 要与正式渲染同种子，时长才一致 */
export const lengthOf = (name, o, rnd, sr = 44100) => synth(dry(sr), mute, name, 0, o, rnd).end;

/** 把一个音效画到 ctx 的 out 上，返回 Kit（end 为结束时刻，srcs 为声源） */
export function synth(ctx, out, name, t = 0, o = {}, rnd = Math.random) { const k = new Kit(ctx, out, t, rnd, clamp(o.pitch ?? 1, 0.4, 2.5)); SFX[name].f(k, o); return k; }
