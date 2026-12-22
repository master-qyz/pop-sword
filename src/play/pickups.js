// 掉落物：经验晶、金币、爱心、断剑碎片。经验与金币短暂弹出后自动飞向主角。
import * as THREE from 'three';
import { merge, cone, cyl, sph, box, ico } from '../render/geo.js';
import { TAU, rand, clamp } from '../core/util.js';

const M = new THREE.Matrix4(), S = new THREE.Vector3(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler();

export class Pickups {
  constructor(G) {
    this.G = G; this.list = []; this.shardSum = this.shardT = 0;
    G.arch.define('gem', () => merge([{ g: cone(0.2, 0.28, 4), c: 0x5ce1ff, ct: 0xd8fbff, p: [0, 0.14, 0], flat: true }, { g: cone(0.2, 0.28, 4), c: 0x2a8cff, p: [0, -0.14, 0], r: [Math.PI, 0, 0], flat: true }]), { max: 260, shadow: false });
    G.arch.define('coin', () => merge([{ g: cyl(0.24, 0.24, 0.09, 14), c: 0xffc82e, r: [Math.PI / 2, 0, 0] }, { g: box(0.1, 0.22, 0.11), c: 0xfff3b0 }]), { max: 220, shadow: false });
    G.arch.define('heart', () => merge([{ g: sph(0.2, 10, 8), c: 0xff4a6e, p: [-0.14, 0.1, 0] }, { g: sph(0.2, 10, 8), c: 0xff4a6e, p: [0.14, 0.1, 0] }, { g: cone(0.31, 0.42, 12), c: 0xff4a6e, p: [0, -0.16, 0], r: [Math.PI, 0, 0], s: [1, 1, 0.62] }]), { max: 24 });
    G.arch.define('shardp', () => merge([{ g: ico(0.2, 0), c: 0xe8f6ff, s: [0.6, 1.6, 0.3], flat: true }]), { max: 40 });
  }
  clear() { this.list.length = 0; this.shardSum = this.shardT = 0; }
  add(kind, x, z, v, o = {}) {
    if (this.list.length > 380 && (kind === 'xp' || kind === 'coin')) { const m = this.list.find((p) => p.kind === kind); if (m) { m.v += v; return; } }
    const a = o.ang ?? rand(TAU), sp = o.sp ?? rand(1.5, 4.5);
    this.list.push({ kind, x, z, y: 0.6, vx: Math.sin(a) * sp, vz: Math.cos(a) * sp, vy: rand(4, 7), v, t: 0, fly: 0, life: o.life ?? 30, wait: o.wait ?? rand(0.35, 0.6) });
  }
  drop(x, z, { xp = 0, coin = 0, heart = 0 }) {
    const G = this.G;
    let left = xp;
    for (let n = Math.min(6, Math.ceil(xp / 3)); n > 0 && left > 0; n--) { const v = left / n; this.add('xp', x, z, v); left -= v; }
    coin = coin * G.stats.coinMul; const n = Math.min(8, Math.ceil(coin / 2));
    for (let i = 0; i < n; i++) this.add('coin', x, z, coin / n);
    for (let i = 0; i < heart; i++) this.add('heart', x, z, 1);
  }
  /** 随机掉心：地上已有 3 颗就不再掉，免得满地都是 */
  luck(p) { return Math.random() < p && this.list.reduce((n, q) => n + (q.kind === 'heart'), 0) < 3 ? 1 : 0; }
  /** 断剑碎片：散落四周，5 秒内捡回可恢复剑长 */
  shards(x, z, total) {
    const n = clamp(Math.ceil(total / 0.4), 2, 6);
    for (let i = 0; i < n; i++) this.add('shard', x, z, total / n, { ang: (i / n) * TAU + rand(0.5), sp: rand(6, 9), life: 6, wait: 0.7 });
  }
  /** 全场吸附（过关时） */
  vacuum() { for (const p of this.list) { p.wait = 0; p.force = true; } }

  update(dt) {
    if (this.shardT > 0 && (this.shardT -= dt) <= 0) { if (this.shardSum >= 0.05) this.G.fx.text(this.G.hero.x, 2.2, this.G.hero.z, `接回 ${this.shardSum.toFixed(1)} 米`, { size: 24, color: '#9ff0ff' }); this.shardSum = 0; }
    const G = this.G, h = G.hero, L = this.list, reach = (4.2 + G.sword.shown * 0.12) * G.stats.magnet;
    for (let i = L.length - 1; i >= 0; i--) {
      const p = L[i];
      p.t += dt;
      const dx = h.x - p.x, dz = h.z - p.z, d = Math.hypot(dx, dz);
      const auto = p.kind === 'xp' || p.kind === 'coin' || p.force;
      if (p.t > p.wait && h.alive && (auto || d < reach * (p.kind === 'shard' ? 0.8 : 0.6))) {
        p.fly = Math.min(1, p.fly + dt * 2.4);
        const v = 6 + p.fly * (26 + d * 1.4);
        p.x += dx / (d || 1) * Math.min(d, v * dt); p.z += dz / (d || 1) * Math.min(d, v * dt); p.y += (1 - p.y) * Math.min(1, dt * 8);
        if (d < 0.7 * h.scale + 0.2) { L.splice(i, 1); this.take(p); continue; }
      } else {
        p.vy -= 20 * dt; p.x += p.vx * dt; p.z += p.vz * dt; p.y += p.vy * dt;
        if (p.y < 0.4) { p.y = 0.4; p.vy = Math.abs(p.vy) > 2 ? -p.vy * 0.4 : 0; p.vx *= 0.6; p.vz *= 0.6; }
        G.world.clampIn(p, 0.4);
        if (p.t > p.life) { L.splice(i, 1); G.fx.puff(p.x, p.y, p.z, 2, 0xffffff, 0.3); }
      }
    }
  }
  take(p) {
    const G = this.G;
    if (p.kind === 'xp') { G.game.addXp(p.v); G.audio.play('xp'); }
    else if (p.kind === 'coin') { G.run.coins += p.v; G.audio.play('coin'); G.bus.emit('coin', p.v); }
    else if (p.kind === 'heart') { if (!G.hero.heal(1)) G.run.coins += 5; }
    else if (p.kind === 'shard') { G.sword.len += p.v; G.sword.hold = Math.max(G.sword.hold, 1); G.sword.record(); G.sword.pulse = 0; G.sword.checkTier(); G.audio.play('shard'); this.shardSum += p.v; this.shardT = 0.35; }
  }
  render() {
    const A = this.G.arch, t = this.G.time.now;
    for (const p of this.list) {
      if (p.life - p.t < 1.5 && Math.sin(p.t * 24) < 0) continue;
      const k = this.G.fx.sizeK() * (p.kind === 'heart' ? 1.5 : p.kind === 'shard' ? 2.2 : p.v > 6 ? 1.5 : 1);
      M.compose(P.set(p.x, p.y + Math.sin(t * 4 + p.x) * 0.06, p.z), Q.setFromEuler(p.kind === 'heart' ? E.set(-0.85, Math.sin(t * 3 + p.z) * 0.45, 0) : E.set(0, t * 3 + p.z, 0)) /* 爱心仰起来正对镜头 */, S.setScalar(k));
      A.get(p.kind === 'xp' ? 'gem' : p.kind === 'shard' ? 'shardp' : p.kind).dyn.push(M, null, p.kind === 'shard' ? 0.3 + 0.3 * Math.sin(t * 14) : 0);
    }
  }
}
