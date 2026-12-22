// 时间控制：顿帧(hitstop)与慢动作(slow)。simDt = realDt * scale
import { damp } from './util.js';
export class Time {
  constructor() { this.stop = 0; this.slowT = 0; this.slowK = 1; this.scale = 1; this.now = 0; this.real = 0; }
  /** 顿帧：取较长者，不叠加 */
  hitstop(sec) { this.stop = Math.min(0.16, Math.max(this.stop, sec)); }
  /** 慢动作：持续 sec 秒真实时间 */
  slow(k, sec) { this.slowK = k; this.slowT = Math.max(this.slowT, sec); }
  reset() { this.stop = 0; this.slowT = 0; this.slowK = 1; this.scale = 1; }
  step(real) {
    this.real += real;
    let target = 1;
    if (this.slowT > 0) { this.slowT -= real; target = this.slowK; }
    this.scale = target < this.scale ? target : damp(this.scale, target, 14, real);
    let s = this.scale;
    if (this.stop > 0) { this.stop -= real; s *= 0.04; }
    const dt = real * s;
    this.now += dt;
    return dt;
  }
}
