// 剑尖上那只怪的本事：技能键归它管。每只怪一个文件，写一个 Head 的子类，在 heads.js 里登记一下就能用。
// 坐上来的怪还能照常砍、照常刺；技能用完怪还在。整串一放，或者挨打掉光了，技能键就收起来。
import * as THREE from 'three';
import { damp, ease } from '../../engine/util.js';
import { MID } from '../../models.js';
const { sin, cos, max, min } = Math, M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), E = new THREE.Euler(0, 0, 0, 'YXZ');
/** 拼一个摆模型用的矩阵：位置、朝向 a、三个方向的大小、前后仰 rx、左右歪 rz */
export const put = (x, y, z, a, sx, sy, sz, rx = 0, rz = 0) => M.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, a, rz)), S.set(sx, sy, sz));
export class Head {
  /** 键上写的字；暂停卡上的一句话 */
  static tag = '技'; static say = '用剑尖那只怪的本事';
  constructor(G, H) { this.G = G; this.H = H; this.reset(); }
  /** 刚坐上剑尖、换关、重来 */
  reset() { this.hot = 0; this.was = false; this.born = 0; this.sq = 1; }
  /** 里头还串着几只（不算剑尖这只） */
  get n() { return max(0, this.H.pax.length - 1); }
  /** 人归它管：busy 的时候勇者自己不走不砍。fly：身子往前趴着飞 */
  get busy() { return false; }
  get fly() { return false; }
  /** 键上的冷却圈：0 好了，1 刚用完；dim 是现在用不了，键变灰 */
  get cd() { return 0; }
  get dim() { return false; }
  /** 刚按下去（留 0.32 秒的手快余量）。按着是 inp.skill，触屏按住往外拖的方向是 inp.skA（没拖是 null） */
  press(dt, inp) { if (inp.skill && !this.was) this.hot = 0.32; this.was = inp.skill; this.hot = max(0, this.hot - dt); return this.hot > 0; }
  /** 剑尖有怪、没在刺、没在放大招的时候每帧来一次。回 true 就是这一帧人归它，走路挥剑都跳过 */
  step() { return false; }
  /** 每帧都来，不管它在不在剑尖上：甩出去的、留在地上的东西归这里 */
  tick() {}
  /** 被打断：挨打、起手刺、放大招 */
  quit() {}
  /** 剑尖忽然没怪了 */
  lost() { if (this.busy) this.quit(); }
  /** 人在水面上空，手上动作做完了（只有蛙塘用得着） */
  over() {}
  /** 换关、重来：地上的东西收干净 */
  clear() {}
  /** 画剑尖上那只。x y z 是剑尖；p.wob 是刚串上时的晃动 */
  draw(dt, x, y, z, p) { const { G, H } = this, t = G.t, a = H.B.a, s = 1.02 * ease.outBack(this.born = min(1, this.born + dt * 3)), q = (this.dq = damp(this.dq ?? 1, this.sq * (1 + sin(t * 5) * 0.035), 22, dt)); this.sq = damp(this.sq, 1, 9, dt); p.wob = max(0, p.wob - dt * 1.4); p.wx = x; p.wz = z; const w = s * (1.5 - q * 0.5), k = p.k; G.arch.get(k).dyn.push(put(x, y - (MID[k] ?? 0.5) * s * q * 0.95, z, a, w, s * q, w, H.B.tilt * 0.8, sin(t * (6 + p.wob * 20) + p.ph) * (0.05 + p.wob * 0.25)), null, p.wob > 0.85 ? 0.5 : 0); }
}
