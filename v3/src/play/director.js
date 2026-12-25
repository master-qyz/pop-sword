// 关卡导演：一座岛 = 砍 → 停 → 砍 → 停 → 砍 → 老大（半血再停一次）→ 终结斩。规则见 docs/V3.md 第 2 节。
// 每段来的怪有数：砍完就停，不看时间。打和选绝不同时发生。
import { BOSSES } from '../content/bosses/index.js';
import { bulk } from '../content/islands.js';
import { TAU, clamp, clamp01, pickWeighted, rand } from '../core/util.js';

const RUSH = 3;      // 剩这么几只时，它们自己冲上来
const LAST = 2;      // 剩这么几只就收尾横扫
const ADDS = 5.5;    // 老大战里隔几秒补一小群，往后每站快半秒

export class Director {
  constructor(G) { this.G = G; G.bus.on('hurt', () => this.mercy()); G.bus.on('finaleEnd', () => this.cleared()); G.bus.on('kill', ({ e }) => { if (!e.minion) { this.killed++; this.grow(); } }); }
  /** seg 从第几段打起，stop 这一段已经砍完、正停在划线（接着打没打完的局时用） */
  start(def, seg = 0, stop = false) {
    this.total = def.segs.reduce((n, v) => n + v, 0);
    Object.assign(this, { def, t: 0, seg, killed: def.segs.slice(0, seg + stop).reduce((n, v) => n + v, 0), left: 0, phase: 'fight', boss: null, bossT: 0, stops: 0, face: rand(TAU), gapT: 0.5, addT: ADDS, rushT: 0 });
    this.open(def.segs[Math.min(seg, def.segs.length - 1)]); if (seg >= def.segs.length) this.warn();
  }
  /** 这一站砍完了几成：剑长按它往上长 */
  get done() { return this.def ? clamp01(this.killed / this.total) : 0; }
  /** 现在是第几段：0..2 三段小怪，3 是老大 */
  get stage() { return this.boss || this.phase === 'warn' ? this.def.segs.length : this.seg; }
  /** 开一段：定好来几只、来哪两三种。小个子一定有一种垫底，两站以后大块头也一定有一种 */
  open(n) {
    const d = this.def, p = this.seg / d.segs.length, pool = d.table.filter((e) => p >= (e.from ?? 0) - 0.01 && p < (e.to ?? 2)), menu = []; this.left = this.size = n; this.sent = [0, 0, 0]; this.quota = [0, 0, 0]; this.gapT = 0.35; this.rushT = 0;
    const draw = (L) => { L = L.filter((e) => !menu.some((q) => q.id === e.id)); if (L.length) menu.push(pickWeighted(L.map((q) => [q, q.w]))); }, want = Math.min(pool.length, this.seg || d.depth ? 3 : 2), need = (b) => { if (!menu.some((e) => bulk(e.id) === b)) draw((b === 2 ? d.table : pool).filter((e) => bulk(e.id) === b)); };
    draw(pool.filter((e) => e.guest)); need(0); if (d.depth) need(2); for (let i = menu.length; i < want; i++) draw(pool); this.menu = menu.length ? menu : [d.table[0]];
    // 每一档来几只先分好；这座岛没有的那一档，份额归别人
    const has = [0, 1, 2].map((b) => (this.menu.some((e) => bulk(e.id) === b) ? d.mix[b] || 0.05 : 0)), sum = has[0] + has[1] + has[2]; let rest = n; for (const b of [2, 1, 0]) if (has[b]) { this.quota[b] = Math.round(n * has[b] / sum); rest -= this.quota[b]; } this.quota[[0, 1, 2].find((b) => has[b])] += rest;
    // 剑长到多少：进站时离站末还差几米，就平摊到该来的怪头上。挨打断掉的那截这一站不补，少够着什么看得见；下一站再慢慢追回来
    if (this.fed !== d) { this.fed = d; const [a, b] = d.len, one = (b - a) / this.total; this.inch = clamp((b - this.G.sword.len) / Math.max(1, this.total - this.killed), one * 0.45, one * 2.4); }
  }
  /** 砍倒一只，剑长一截 */
  grow() { const S = this.G.sword, g = this.inch; S.len += g; S.vel += Math.min(3.2, g * 26); S.pulse = 0; S.flash = Math.max(S.flash, 0.3); S.record(); S.checkTier(); }
  /** 刚挨了一下：身边的小怪震开，让人喘口气 */
  mercy() {
    const G = this.G, h = G.hero, R = 4 * h.scale; for (const e of G.enemies.list) { if (e.leap) continue; const dx = e.x - h.x, dz = e.z - h.z, d = Math.hypot(dx, dz) || 1; if (d > R) continue; e.vx += dx / d * 12; e.vz += dz / d * 12; e.stun = Math.max(e.stun, 0.5); if (e.warn) G.enemies.cancel(e); e.cd = Math.max(e.cd, 1); }
  }

  update(dt) {
    const G = this.G, E = G.enemies, d = this.def; this.t += dt;
    if (this.phase === 'fight') {
      this.gapT -= dt; const n = E.count;
      if (this.left > 0 && this.gapT <= 0 && n < d.cap * 0.72) this.wave(n);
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
  /** board：存下来的那一盘，见 play/kept.js */
  stop(board) { this.phase = 'pick'; this.G.pick.start({ big: this.seg === 1, board }); }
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
    const d = this.def.depth, N = this.def.picks, line = 1 - (this.stops + 1) / (N + 1);
    if (this.stops < N && b.frac <= line && !b.downed) { this.stops++; b.down(1.05); this.downT = 1.05; G.enemies.popAll(true); G.shots.clear(); }
    if (b.downed && (this.downT -= dt) <= 0 && this.phase === 'boss') { this.phase = 'pick'; G.pick.start({ boss: b }); return; }
    if (!b.downed && (this.addT -= dt) <= 0) { this.addT = ADDS - d * 0.5; if (G.enemies.count < 4) this.pack(this.choose(), 3 + (d >> 1) + (d > 2), rand(TAU)); }
  }

  // ———————————— 刷怪 ————————————
  /** 来一群：小个子、中等、大块头各有各的份额，哪一档落后得最多就来哪一档；大块头场上够多了就先欠着 */
  wave(n) {
    const G = this.G, d = this.def, cnt = {}, out = this.size - this.left; for (const e of G.enemies.list) cnt[e.id] = (cnt[e.id] ?? 0) + 1;
    let best = null, bs = -1e9; for (const e of this.menu) { const b = bulk(e.id), room = Math.round((e.max ?? 99) * Math.min(1, d.swarm)) - (cnt[e.id] ?? 0), rest = Math.min(this.quota[b], room); if (rest <= 0) continue; const s = d.mix[b] * (out + 5) - this.sent[b] + rand(0.8) * e.w; if (s > bs) { bs = s; best = { e, b, rest }; } }
    if (!best) { this.gapT = 0.15; return; } const { e, b, rest } = best, [lo, hi] = e.n ?? [3, 4], m = Math.max(1, Math.min(rest, this.left, d.cap - n, Math.round(rand(lo, hi) * d.swarm)));
    this.pack(e, m, this.face + rand(-0.6, 0.6)); this.left -= m; this.sent[b] += m; this.quota[b] -= m; this.face += rand(1.4, 2.6); this.gapT = n < 4 ? 0.2 : d.gap;
  }
  choose() { return pickWeighted(this.menu.map((e) => [e, e.w * (bulk(e.id) === 2 ? 0.4 : 1)])); }
  /** 刷一群：出生点在剑尖外一点点，走两步就进剑里；剑尖比画面还远时就贴着画面边冒出来。队形 arc 弧形包抄，line 横列推进，其余一团 */
  pack(e, n, ang) {
    const G = this.G, h = G.hero, w = G.world, k = this.def.size, r0 = Math.max(G.sword.reach + 2, this.def.len[0] + 3) + 1.5 * k; let a = ang; for (let i = 0; i < 8 && w.outside(h.x + Math.sin(a) * (r0 + 2), h.z + Math.cos(a) * (r0 + 2), 2); i++) a = ang + (i % 2 ? 1 : -1) * (i + 1) * 0.45;
    const r = r0 + rand(0, 2), form = e.form ?? 'blob', cx = h.x + Math.sin(a) * r, cz = h.z + Math.cos(a) * r, o = {};
    for (let i = 0; i < n; i++) {
      if (form === 'arc') { const b = a + (i - (n - 1) / 2) * 2.1 * k / r; o.x = h.x + Math.sin(b) * r; o.z = h.z + Math.cos(b) * r; }
      else if (form === 'line') { const u = (i - (n - 1) / 2) * 1.5 * k; o.x = cx + Math.cos(a) * u; o.z = cz - Math.sin(a) * u; }
      else { const b = i / n * TAU + rand(0.6), q = n > 1 ? 1.1 * k : 0; o.x = cx + Math.sin(b) * q; o.z = cz + Math.cos(b) * q; }
      const dx = o.x - h.x, dz = o.z - h.z, l = Math.hypot(dx, dz) || 1, far = Math.min(l, G.view.edge(Math.atan2(dx, dz)) - 0.3 * k); o.x = h.x + dx / l * far; o.z = h.z + dz / l * far; w.clampIn(o, 2); if (w.blocked(o.x, o.z, 0.4)) { const f = w.randomNear(o.x, o.z, 0.5, 3.5, 6); o.x = f.x; o.z = f.z; } G.enemies.spawn(e.id, o.x, o.z, {});
    }
  }
}
