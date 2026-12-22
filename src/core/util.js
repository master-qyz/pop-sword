// 通用数学 / 随机 / 缓动工具。
// 角度约定：a = atan2(dx, dz)，朝向 a 的方向向量是 (sin a, 0, cos a)，与 three 的 rotation.y 一致。
export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => clamp01((v - a) / (b - a));
export const smooth = (t) => t * t * (3 - 2 * t);
/** 与帧率无关的指数趋近 */
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
/** 归一化到 (-PI, PI] */
export const wrapAng = (a) => {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
};
export const angDiff = (from, to) => wrapAng(to - from);
export const dampAng = (a, b, k, dt) => a + angDiff(a, b) * (1 - Math.exp(-k * dt));
export const angOf = (dx, dz) => Math.atan2(dx, dz);
export const dist2 = (ax, az, bx, bz) => (ax - bx) * (ax - bx) + (az - bz) * (az - bz);

export const ease = {
  outQuad: (t) => 1 - (1 - t) * (1 - t),
  outCubic: (t) => 1 - (1 - t) ** 3,
  outQuart: (t) => 1 - (1 - t) ** 4,
  outExpo: (t) => (t >= 1 ? 1 : 1 - 2 ** (-10 * t)),
  inQuad: (t) => t * t,
  inCubic: (t) => t * t * t,
  inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  outBack: (t) => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2,
  outElastic: (t) => (t <= 0 ? 0 : t >= 1 ? 1 : 2 ** (-10 * t) * Math.sin((t * 10 - 0.75) * (TAU / 3)) + 1),
};

export class RNG {
  constructor(seed = 1) { this.s = seed >>> 0; }
  next() {
    let t = (this.s += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a, b) { return a + (b - a) * this.next(); }
  int(a, b) { return Math.floor(this.range(a, b + 1)); }
  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
  chance(p) { return this.next() < p; }
}

export const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
export const randSign = () => (Math.random() < 0.5 ? -1 : 1);
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
/** entries: [[item, weight], ...] */
export const pickWeighted = (entries) => {
  let sum = 0;
  for (const e of entries) sum += e[1];
  let r = Math.random() * sum;
  for (const e of entries) if ((r -= e[1]) <= 0) return e[0];
  return entries[entries.length - 1][0];
};

/** 极简事件总线 */
export class Bus {
  constructor() { this.m = new Map(); }
  on(type, fn) {
    if (!this.m.has(type)) this.m.set(type, new Set());
    this.m.get(type).add(fn);
    return () => this.m.get(type).delete(fn);
  }
  emit(type, data) { this.m.get(type)?.forEach((fn) => fn(data)); }
}

/** 剑长的显示文本 */
export const fmtLen = (m) => (m >= 1000 ? Math.round(m).toLocaleString('en-US') : m >= 100 ? m.toFixed(0) : m.toFixed(1));
