// 弹丸：敌方子弹（可被剑斩碎并让剑生长）与我方投射物。
import * as THREE from 'three';
import { merge, sph } from '../render/geo.js';
import { dist2, rand } from '../core/util.js';

const M = new THREE.Matrix4(), S = new THREE.Vector3(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);

export class Shots {
  constructor(G) {
    this.G = G; this.list = []; this.colors = new Map();
    G.arch.define('shot', () => merge([{ g: sph(1, 10, 8), c: 0xffffff }]), { max: 260, cut: 0xffffff });
  }
  clear() { this.list.length = 0; }
  /**
   * o: { x, z, y, ang, speed, r, dmg, color, life, arch(可选自定义原型), spin, friendly, pierce, onHit(target), onEnd(s), homing, accel, solid(不可斩), air:true（抛物线，空中不碰主角） }
   */
  fire(o) {
    const s = { y: 0.9, r: 0.25, dmg: 1, life: 4, speed: 8, color: 0xff5aa0, t: 0, hits: null, ...o };
    if (!this.colors.has(s.color)) this.colors.set(s.color, new THREE.Color(s.color));
    s.c = this.colors.get(s.color);
    if (!s.friendly) s.by ??= this.G.enemies.acting;
    if (s.pierce) s.hits = new Set();
    this.list.push(s);
    return s;
  }
  /** 剑扫过弹丸：斩碎 */
  cut(test) {
    const G = this.G;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const s = this.list[i];
      if (!s || s.friendly || s.solid || test(s, s.r + 0.25) < 0) continue;
      this.list.splice(i, 1);
      G.fx.pop(s.x, s.y, s.z, s.color, 0.7); G.audio.play('parry', { x: s.x });
      G.sword.grow(0.05); G.sword.addCombo(); G.run.parries++;
      G.bus.emit('parry', s);
    }
  }
  update(dt) {
    const G = this.G, h = G.hero;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const s = this.list[i]; if (!s) continue; // 命中可能连锁清空弹幕
      s.t += dt;
      if (s.accel) s.speed += s.accel * dt;
      s.x += Math.sin(s.ang) * s.speed * dt; s.z += Math.cos(s.ang) * s.speed * dt;
      let dead = s.t > s.life || (G.world.outside(s.x, s.z) && !s.friendly);
      if (s.friendly) {
        for (const t of G.enemies.targets) {
          if (!t.alive || s.hits?.has(t)) continue;
          const rr = s.r + t.r;
          if (dist2(s.x, s.z, t.x, t.z) < rr * rr) { s.onHit?.(t, s); if (s.pierce) s.hits.add(t); else { dead = true; break; } }
        }
      } else if (h.alive && !s.air) {
        const rr = s.r * 0.8 + h.r * h.scale;
        G.enemies.acting = s.by;
        if (dist2(s.x, s.z, h.x, h.z) < rr * rr && h.hurt(s.dmg, s.x - Math.sin(s.ang), s.z - Math.cos(s.ang))) dead = true;
      }
      if (dead) { const j = this.list.indexOf(s); if (j < 0) continue; this.list.splice(j, 1); s.onEnd?.(s); if (!s.friendly) G.fx.puff(s.x, s.y, s.z, 2, s.color, s.r); }
    }
  }
  render() {
    const A = this.G.arch, base = A.get('shot');
    for (const s of this.list) {
      if (s.hidden) continue;
      const pulse = 1 + Math.sin(s.t * 18) * 0.1;
      Q.setFromAxisAngle(UP, s.ang + (s.spin ? s.t * s.spin : 0));
      M.compose(P.set(s.x, s.y, s.z), Q, S.setScalar(s.arch ? s.scale ?? 1 : s.r * pulse));
      (s.arch ? A.get(s.arch) : base).dyn.push(M, null, s.arch ? 0 : 0.15 + 0.15 * Math.sin(s.t * 20), s.arch ? undefined : s.c);
    }
  }
}
export { rand };
