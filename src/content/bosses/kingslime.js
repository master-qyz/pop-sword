// 史莱姆大王：跳砸 + 弹幕；血量跌破 2/3、1/3 时被"砍成两半"分裂出小王。
import * as THREE from 'three';
import { Boss } from './base.js';
import { merge, dome, sph, cone, cyl } from '../../render/geo.js';
import { toonMesh } from '../../render/toon.js';
import { TAU, clamp, ease, rand } from '../../core/util.js';

export class KingSlime extends Boss {
  constructor(G, x, z) {
    super(G, x, z, { kind: 'slime', food: 'slime', id: 'kingslime', name: '史莱姆大王', hp: 1500, color: 0x6fc4ff });
    const body = toonMesh(merge([
      { g: dome(1, 26, 14, 0.64), c: 0x2a78e8, ct: 0x9fe6ff, p: [0, 0.34, 0] },
      { g: sph(0.13, 10, 8), c: 0x24123f, p: [-0.3, 0.62, 0.86], s: [0.9, 1.5, 0.5] }, { g: sph(0.13, 10, 8), c: 0x24123f, p: [0.3, 0.62, 0.86], s: [0.9, 1.5, 0.5] },
      { g: sph(0.045, 6, 5), c: 0xffffff, p: [-0.26, 0.72, 0.93] }, { g: sph(0.045, 6, 5), c: 0xffffff, p: [0.34, 0.72, 0.93] },
      { g: sph(0.16, 10, 6), c: 0xff6a8a, p: [0, 0.4, 0.95], s: [1.3, 0.6, 0.4] },
      { g: sph(0.2, 10, 8), c: 0xf0fcff, p: [-0.4, 1.05, 0.3], s: [1, 0.55, 1] },
    ]), { mat: this.mat });
    const crown = toonMesh(merge([{ g: cyl(0.4, 0.36, 0.2, 14), c: 0xffc82e, p: [0, 0.1, 0] }, ...Array.from({ length: 6 }, (_, i) => ({ g: cone(0.1, 0.3, 6), c: 0xffd95a, p: [Math.sin(i / 6 * TAU) * 0.35, 0.32, Math.cos(i / 6 * TAU) * 0.35] })), { g: sph(0.09, 8, 6), c: 0xff3b5e, p: [0, 0.12, 0.38] }]), { mat: this.mat });
    this.body = body; this.crown = crown; this.group.add(body, crown);
    this.size = 3; this.sq = 0.3; this.sqV = 0; this.splits = 0; this.y = 16;
    this.core = this.part({ r: 2.6, h: 3.4 });
    this.jumps = 0; this.set('intro');
  }
  think(dt) {
    const G = this.G, h = G.hero, rage = 1 + (1 - this.frac) * 0.5;
    switch (this.state) {
      case 'intro': // 从天而降
        this.y = 16 * (1 - ease.inQuad(clamp(this.st / 0.7, 0, 1)));
        if (this.st >= 0.7) { this.y = 0; this.land(6, 0); this.set('rest'); }
        break;
      case 'rest':
        this.turn(this.toHero(), 5, dt);
        if (this.st > 1.6 / rage) { if (++this.jumps % 3 === 0) { this.set('spit'); this.n = 0; } else { this.set('crouch'); } }
        break;
      case 'crouch':
        this.sq += (0.55 - this.sq) * Math.min(1, dt * 10); this.turn(this.toHero(), 6, dt);
        if (this.st > 0.4) {
          const d = Math.min(this.distHero(), 14), a = this.toHero();
          this.from = { x: this.x, z: this.z }; this.to = { x: this.x + Math.sin(a) * d, z: this.z + Math.cos(a) * d }; G.world.clampIn(this.to, 3);
          this.air = 0.85 / Math.sqrt(rage); this.warn('circle', this.to.x, this.to.z, { r: this.size * 1.45, life: this.air }); this.sqV = 7; this.set('air'); G.audio.play('bossjump');
        }
        break;
      case 'air': {
        const p = clamp(this.st / this.air, 0, 1);
        this.x = this.from.x + (this.to.x - this.from.x) * p; this.z = this.from.z + (this.to.z - this.from.z) * p; this.y = Math.sin(p * Math.PI) * 7;
        if (p >= 1) { this.y = 0; this.land(this.size * 1.45, 1); this.set('rest'); }
        break;
      }
      case 'spit':
        this.turn(this.toHero(), 4, dt);
        if (this.st > 0.35) { this.st = 0; this.n++; this.sq = 0.75; const k = 9 + Math.round(rage * 3); for (let i = 0; i < k; i++) G.shots.fire({ x: this.x, z: this.z, y: 1, ang: this.ang + i / k * TAU + this.n * 0.2, speed: 6.5, r: 0.36, color: 0xff5aa0, life: 5 }); G.audio.play('spit'); if (this.n >= 3) this.set('rest'); }
        break;
    }
    if (this.y < 0.5 && this.state !== 'intro') this.shove(this.size * 0.75, dt);
    this.core.x = this.x; this.core.z = this.z; this.core.r = this.size * 0.88; this.core.alive = this.y < 3.2;
    if (this.splits < 2 && this.frac < [0.66, 0.33][this.splits]) this.split();
  }
  land(r, dmg) {
    const G = this.G; this.sq = 0.5; this.sqV = 0;
    G.view.shake(0.5); G.audio.play('slam'); G.fx.ring(this.x, this.z, r * 1.5, { color: 0xd8f4ff, life: 0.5 }); G.fx.dust(this.x, 0.2, this.z, 24, r * 0.6);
    if (dmg) this.strikeHero(this.x, this.z, r, dmg);
  }
  split() {
    const G = this.G; this.splits++; this.size *= 0.82;
    G.time.slow(0.25, 0.35); G.view.shake(0.6); G.audio.play('bosssplit'); G.fx.pop(this.x, 2, this.z, 0x6fc4ff, 4);
    for (let i = 0; i < 7; i++) { const a = i / 7 * TAU; G.enemies.spawn('slime', this.x + Math.sin(a) * 2, this.z + Math.cos(a) * 2, { scale: i % 3 === 0 ? 1.9 : 1.2, hpMul: i % 3 === 0 ? 3 : 1, vx: Math.sin(a) * 14, vz: Math.cos(a) * 14, instant: true, minion: true }); }
    this.sq = 0.4; G.pickups.drop(this.x, this.z, { coin: 4, heart: 1 });
  }
  pose(dt) {
    const f = Math.min(dt, 0.03);
    if (this.state !== 'crouch') { this.sqV += ((1 - this.sq) * 160 - this.sqV * 9) * f; this.sq += this.sqV * f; }
    const w = 1 / Math.sqrt(clamp(this.sq, 0.35, 1.8)), s = this.size, wob = Math.sin(this.t * 4) * 0.02;
    this.body.scale.set(s * (w + wob), s * this.sq, s * (w - wob));
    this.crown.scale.setScalar(s); this.crown.position.y = s * this.sq * 1.27; this.crown.rotation.z = Math.sin(this.t * 3) * 0.08;
  }
}
export { THREE, rand };
