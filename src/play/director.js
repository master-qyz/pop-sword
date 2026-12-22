// 关卡导演：按击杀进度刷怪、精英、召唤 Boss。
import { ENEMIES } from '../content/enemies/index.js';
import { BOSSES } from '../content/bosses/index.js';
import { clamp01, lerp, pickWeighted, rand, TAU } from '../core/util.js';

export class Director {
  constructor(G) { this.G = G; }
  start(def) { Object.assign(this, { def, t: 0, spawnT: 1.2, eliteI: 0, phase: 'waves', prog: 0, bossT: 0, burst: 14 }); this.boss = null; }
  /** 0..1 讨伐进度 */
  get progress() { return clamp01(this.G.run.kills / this.def.quota); }

  update(dt) {
    const G = this.G, d = this.def;
    this.t += dt;
    if (this.phase === 'waves') {
      const p = this.prog = this.progress;
      while (this.eliteI < (d.elites?.length ?? 0) && p >= d.elites[this.eliteI]) { this.eliteI++; this.elite(); }
      if (p >= 1) { this.phase = 'warn'; this.bossT = 2.6; G.enemies.popAll(true); G.shots.clear(); G.bus.emit('bossWarn', BOSSES[d.boss]); G.audio.play('warning'); return; }
      const want = lerp(d.alive[0], d.alive[1], Math.min(1, p * 1.25)) + Math.min(8, this.t * 0.02);
      this.spawnT -= dt;
      if (this.spawnT <= 0 && G.enemies.count < want) {
        // 成群刷新：让一刀能扫到一片
        const n = Math.min(Math.ceil(want - G.enemies.count), Math.round(rand(3, 5 + p * 5)));
        this.pack(n, p);
        this.spawnT = G.enemies.count < want * 0.45 ? 0.35 : lerp(1.1, 0.7, p);
      }
    } else if (this.phase === 'warn') {
      if ((this.bossT -= dt) <= 0) this.spawnBoss();
    } else if (this.phase === 'boss') this.boss?.update(dt);
  }

  pack(n, p) {
    const G = this.G, h = G.hero, r0 = Math.min(G.sword.reach + 2.5, 22) + 2;
    const c = G.world.randomNear(h.x, h.z, r0, r0 + 6);
    const pool = this.def.table.filter((e) => p >= e.from && p < (e.to ?? 2)).map((e) => [e, e.w]);
    const main = pickWeighted(pool);
    for (let i = 0; i < n; i++) {
      const e = Math.random() < 0.65 ? main : pickWeighted(pool);
      const a = rand(TAU), r = rand(0.4, 1.4 + n * 0.28), o = { x: c.x + Math.sin(a) * r, z: c.z + Math.cos(a) * r };
      G.world.clampIn(o, 2);
      G.enemies.spawn(e.id, o.x, o.z, { scale: e.scale });
    }
  }
  elite() {
    const G = this.G, p = this.prog, pool = this.def.table.filter((e) => p >= e.from && !ENEMIES[e.id].noElite).map((e) => [e, e.w]);
    const e = this.def.eliteId ? { id: this.def.eliteId } : pickWeighted(pool), o = G.world.randomNear(G.hero.x, G.hero.z, 9, 14);
    G.enemies.spawn(e.id, o.x, o.z, { elite: true, scale: e.scale });
    G.bus.emit('elite', ENEMIES[e.id]); G.audio.play('elite');
  }
  spawnBoss() {
    const G = this.G; this.phase = 'boss';
    const o = G.world.randomNear(G.hero.x * 0.4, G.hero.z * 0.4, 8, 12);
    this.boss = new BOSSES[this.def.boss].cls(G, o.x, o.z);
    G.bus.emit('boss', this.boss);
  }
}
