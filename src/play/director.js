// 关卡导演：一座岛 = 砍 → 停 → 砍 → 停 → 砍 → 老大（半血再停一次）→ 终结斩。规则见 docs/V3.md 第 2 节。
// 每段来的怪有数：砍完就停，不看时间。打和选绝不同时发生。
import { BOSSES } from '../content/bosses/index.js';
import { TAU, clamp01, pickWeighted, rand } from '../core/util.js';

const RUSH = 3;      // 剩这么几只时，它们自己冲上来
const LAST = 2;      // 剩这么几只就收尾横扫
const ADDS = 5.5;    // 老大战里隔几秒补一小群

export class Director {
  constructor(G) { this.G = G; G.bus.on('hurt', () => this.mercy()); G.bus.on('finaleEnd', () => this.cleared()); G.bus.on('kill', ({ e }) => { if (!e.minion) this.killed++; }); }
  /** seg 从第几段打起（接着打没打完的局时用） */
  start(def, seg = 0) {
    this.total = def.segs.reduce((n, v) => n + v, 0);
    Object.assign(this, { def, t: 0, seg, killed: def.segs.slice(0, seg).reduce((n, v) => n + v, 0), left: 0, phase: 'fight', boss: null, bossT: 0, stops: 0, face: rand(TAU), gapT: 0.5, addT: ADDS, rushT: 0 });
    this.open(def.segs[Math.min(seg, def.segs.length - 1)]); if (seg >= def.segs.length) this.warn();
  }
  /** 这一站砍完了几成：剑长按它往上长 */
  get done() { return this.def ? clamp01(this.killed / this.total) : 0; }
  /** 现在是第几段：0..2 三段小怪，3 是老大 */
  get stage() { return this.phase === 'warn' || this.phase === 'boss' ? this.def.segs.length : this.seg; }
  /** 开一段：定好来几只、来哪两三种 */
  open(n) {
    const p = this.seg / this.def.segs.length, pool = this.def.table.filter((e) => p >= (e.from ?? 0) - 0.01 && p < (e.to ?? 2)), menu = []; this.left = n; this.gapT = 0.35; this.rushT = 0;
    const seen = new Set(), want = this.seg || this.def.depth ? 3 : 2; while (menu.length < want && pool.length) { const e = pickWeighted(pool.map((q) => [q, q.w])); pool.splice(pool.indexOf(e), 1); if (seen.has(e.id)) continue; seen.add(e.id); menu.push(e); } this.menu = menu.length ? menu : [this.def.table[0]];
  }
  /** 刚挨了一下：身边的小怪震开，让人喘口气 */
  mercy() {
    const G = this.G, h = G.hero, R = 4 * h.scale; for (const e of G.enemies.list) { if (e.leap) continue; const dx = e.x - h.x, dz = e.z - h.z, d = Math.hypot(dx, dz) || 1; if (d > R) continue; e.vx += dx / d * 12; e.vz += dz / d * 12; e.stun = Math.max(e.stun, 0.5); if (e.warn) G.enemies.cancel(e); e.cd = Math.max(e.cd, 1); }
  }

  update(dt) {
    const G = this.G, E = G.enemies, d = this.def; this.t += dt;
    if (this.phase === 'fight') {
      this.gapT -= dt; const n = E.count;
      if (this.left > 0 && this.gapT <= 0 && n < d.cap * 0.72) { const e = this.choose(), [a, b] = e.n ?? [3, 4], m = Math.min(this.left, d.cap - n, Math.max(1, Math.round(rand(Math.min(a, 3), Math.min(b, 5))))); this.pack(e, m, this.face + rand(-0.6, 0.6)); this.left -= m; this.face += rand(1.4, 2.6); this.gapT = n < 4 ? 0.2 : 0.55; }
      if (this.left <= 0) { E.rush = n <= RUSH; if (n <= RUSH) this.rushT += dt; if (n === 0 || (n <= LAST && this.rushT > 0.35) || this.rushT > 3) this.wrap(); }
    } else if (this.phase === 'gap') { if ((this.bossT -= dt) <= 0) this.stop(); }
    else if (this.phase === 'warn') { BOSSES[d.boss].cls.prewarm?.(G); if ((this.bossT -= dt) <= 0) this.spawnBoss(); }
    else if (this.phase === 'boss') this.fightBoss(dt);
  }

  // ———————————— 收尾、停、再开打 ————————————
  /** 收尾横扫：剑暴涨抡两圈，把剩下的全带走 */
  wrap() {
    const G = this.G, h = G.hero; if (G.sword.finale) return; this.phase = 'finale'; G.enemies.rush = false; let far = 6 * this.def.size; for (const e of G.enemies.list) far = Math.max(far, Math.hypot(e.x - h.x, e.z - h.z) + 1); G.sword.startFinale(Math.min(far, this.def.len[1] * 2.4));
  }
  cleared() {
    if (this.phase !== 'finale') return; const G = this.G; G.enemies.popAll(true); G.shots.clear(); G.pickups.vacuum(); this.killed = Math.max(this.killed, this.def.segs.slice(0, this.seg + 1).reduce((n, v) => n + v, 0)); G.bus.emit('segEnd', this.seg);
    if (this.seg < this.def.segs.length - 1) { this.phase = 'gap'; this.bossT = 0.3; } else this.warn();
  }
  stop() { this.phase = 'pick'; this.G.pick.start({ big: this.seg === 1, first: this.seg === 0 }); }
  /** 停完了：没被串走的先扑上来，再接着来新的 */
  picked(left, p) {
    this.face = p.q.a; if (this.boss) { this.phase = 'boss'; this.boss.wake?.(); this.addT = ADDS; return; }
    this.seg++; this.phase = 'fight'; this.open(Math.max(0, this.def.segs[this.seg] - left.length)); this.gapT = 0.9;
  }

  // ———————————— 老大 ————————————
  warn() { const G = this.G, B = BOSSES[this.def.boss]; this.phase = 'warn'; this.bossT = 2.2; G.bus.emit('bossWarn', B); G.audio.play('warning'); }
  spawnBoss() {
    const G = this.G; this.phase = 'boss'; const o = G.world.randomNear(G.hero.x * 0.4, G.hero.z * 0.4, 8, 12); this.boss = new BOSSES[this.def.boss].cls(G, o.x, o.z);
    G.view.renderer.compile(G.view.scene, G.view.camera); // 它自带的材质趁登场编完，别等出招时顿一下
    G.bus.emit('boss', this.boss);
  }
  fightBoss(dt) {
    const G = this.G, b = this.boss; if (!b) return; b.update(dt); if (!b.alive || b.dying || b.state === 'intro') return;
    // 血掉到线上就打趴，停一次
    const N = this.def.picks, line = 1 - (this.stops + 1) / (N + 1);
    if (this.stops < N && b.frac <= line && !b.downed) { this.stops++; b.down(1.05); this.downT = 1.05; G.enemies.popAll(true); G.shots.clear(); }
    if (b.downed && (this.downT -= dt) <= 0 && this.phase === 'boss') { this.phase = 'pick'; G.pick.start({ boss: b, n: 6 }); return; }
    if (!b.downed && (this.addT -= dt) <= 0) { this.addT = ADDS; if (G.enemies.count < 4) this.pack(this.choose(), 3, rand(TAU)); }
  }

  // ———————————— 刷怪 ————————————
  choose() { const cnt = {}; for (const e of this.G.enemies.list) cnt[e.id] = (cnt[e.id] ?? 0) + 1; const L = this.menu.filter((e) => (cnt[e.id] ?? 0) < (e.max ?? 99)); return pickWeighted((L.length ? L : this.menu).map((e) => [e, e.w])); }
  /** 刷一群：出生点在剑尖外一点点，走两步就进剑里。队形 arc 弧形包抄，line 横列推进，其余一团 */
  pack(e, n, ang) {
    const G = this.G, h = G.hero, w = G.world, k = this.def.size, r0 = Math.max(G.sword.reach + 2, this.def.len[0] + 3) + 1.5 * k; let a = ang; for (let i = 0; i < 8 && w.outside(h.x + Math.sin(a) * (r0 + 2), h.z + Math.cos(a) * (r0 + 2), 2); i++) a = ang + (i % 2 ? 1 : -1) * (i + 1) * 0.45;
    const r = r0 + rand(0, 2), form = e.form ?? 'blob', cx = h.x + Math.sin(a) * r, cz = h.z + Math.cos(a) * r, o = {};
    for (let i = 0; i < n; i++) {
      if (form === 'arc') { const b = a + (i - (n - 1) / 2) * 2.1 * k / r; o.x = h.x + Math.sin(b) * r; o.z = h.z + Math.cos(b) * r; }
      else if (form === 'line') { const u = (i - (n - 1) / 2) * 1.5 * k; o.x = cx + Math.cos(a) * u; o.z = cz - Math.sin(a) * u; }
      else { const b = i / n * TAU + rand(0.6), q = n > 1 ? 1.1 * k : 0; o.x = cx + Math.sin(b) * q; o.z = cz + Math.cos(b) * q; }
      w.clampIn(o, 2); if (w.blocked(o.x, o.z, 0.4)) { const f = w.randomNear(o.x, o.z, 0.5, 3.5, 6); o.x = f.x; o.z = f.z; } G.enemies.spawn(e.id, o.x, o.z, {});
    }
  }
}
