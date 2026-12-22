// 关卡导演：一波一波地刷怪、精英、召唤 Boss；无尽模式的强度曲线也在这里。
// 节奏：普通波按 BEAT 秒一拍连着来几群（比剑的保持时间略短，剑不会因为没东西砍而缩回去）；
// 每第三波是合围：三面同时压上来，砍完喘一口气。刷怪速率由关卡 rate（只/秒）限定，场上太挤则顺延。
// 群有队形，让一刀能扫到一片。
import { ENEMIES } from '../content/enemies/index.js';
import { BOSSES } from '../content/bosses/index.js';
import { TAU, clamp01, lerp, pick, pickWeighted, rand } from '../core/util.js';

const MAX_ALIVE = 58; // 同屏硬上限
const SPAN = 220;     // 无尽模式一轮的基准杀敌数，数值曲线以它为尺
const BEAT = 2.5;     // 一拍的秒数，略小于 stats.hold

export class Director {
  constructor(G) { this.G = G; }
  start(def) {
    Object.assign(this, { def, t: 0, eliteI: 0, phase: 'waves', prog: 0, bossT: 0, base: 0, round: 0, wave: 0, waveT: 1.1, queue: [], qT: 0 });
    this.boss = null; this.hpK = 1; this.table = def.table;
    if (def.endless) { def.boss = def.bosses[0]; def.quota = SPAN; def.bossHpMul = 1; def.coinMul = 1; def.growL0 = 8; this.season(); }
  }
  /** 0..1 讨伐进度（无尽：距离下一位 Boss） */
  get progress() { return clamp01((this.G.run.kills - this.base) / this.def.quota); }

  update(dt) {
    const G = this.G, d = this.def;
    this.t += dt;
    if (this.phase === 'waves') {
      const p = this.prog = this.progress;
      while (this.eliteI < (d.elites?.length ?? 0) && p >= d.elites[this.eliteI]) { this.eliteI++; this.elite(); }
      if (p >= 1) { this.phase = 'warn'; this.bossT = 2.6; this.queue.length = 0; G.enemies.popAll(true); G.shots.clear(); G.bus.emit('bossWarn', BOSSES[d.boss]); G.audio.play('warning'); return; }
      if (d.endless && G.run.kills >= this.seasonAt) this.season();
      this.runWaves(dt, p);
    } else if (this.phase === 'warn') {
      BOSSES[d.boss].cls.prewarm?.(G); // 警告期间备好模型，登场不卡
      if ((this.bossT -= dt) <= 0) this.spawnBoss();
    } else if (this.phase === 'boss') this.boss?.update(dt);
  }

  /** 本阶段希望同时在场的敌人数 */
  want(p) { const d = this.def, k = d.endless ? clamp01(this.round * 0.3 + p * 0.45) : Math.min(1, p * 1.2); return Math.min(MAX_ALIVE - 4, lerp(d.alive[0], d.alive[1], k) + Math.min(6, this.t * 0.02)); }

  runWaves(dt, p) {
    const G = this.G, q = this.queue; this.waveT -= dt; this.qT += dt;
    // 到点的群落地；场上已清空时把下一拍提前，不让玩家干等
    if (q.length && G.enemies.count <= 2 && q[0].at - this.qT > 0.5) this.qT = q[0].at - 0.5;
    while (q.length && this.qT >= q[0].at) { const e = q.shift(), room = MAX_ALIVE - 2 - G.enemies.count; if (room > 0) this.pack(e.e, Math.min(e.n, room), e.a); }
    if (q.length || this.waveT > 0) return;
    const n = G.enemies.count, want = this.want(p);
    if (n <= want * 0.5 || this.waveT < -5) this.planWave(Math.max(want * 0.45, want - n), p);
  }

  /** 编排一波：把 size 只拆成若干群，按拍子入队 */
  planWave(size, p) {
    const [r0, r1] = this.def.rate ?? [2, 3], rate = lerp(r0, r1, p) * (this.def.endless ? Math.min(2.3, 1 + this.round * 0.24) : 1), siege = ++this.wave % 3 === 0, face = rand(TAU);
    if (siege) {
      const k = Math.max(3, Math.round(size / 8)); let j = 0;
      this.fill(size, p, 9, () => ({ a: face + j * TAU / k + rand(-0.2, 0.2), at: j++ * 0.12 }));
      this.fill(3, p, 1, () => ({ a: face + rand(TAU), at: BEAT }));
      this.waveT = Math.min(size / rate, BEAT * 2.2);
    } else {
      const beats = Math.max(2, Math.min(4, Math.round(size / rate / BEAT)));
      for (let b = 0; b < beats; b++) { const f = face + b * rand(1.2, 2.4); let j = 0; this.fill(Math.max(rate * BEAT, size / beats), p, 4, () => ({ a: f + rand(-0.45, 0.45), at: b * BEAT + j++ * 0.2 })); }
      this.waveT = beats * BEAT;
    }
    this.qT = 0;
  }
  /** 往队列里塞约 room 只（按表里的群规模凑整），where() 给出每群的方向与落地时刻 */
  fill(room, p, most, where) {
    for (let i = 0; i < most && room > 0.5; i++) {
      const e = this.choose(p); if (!e) return;
      const [a, b] = e.n ?? [3, 6], n = Math.max(1, Math.min(Math.round(rand(a, b)), Math.ceil(room * 1.3))); room -= n;
      this.queue.push({ e, n, ...where() });
    }
  }
  choose(p) {
    const cnt = this.cnt ??= {}; for (const k in cnt) cnt[k] = 0; // 同类上限：在场 + 排队
    for (const e of this.G.enemies.list) cnt[e.id] = (cnt[e.id] ?? 0) + 1;
    for (const q of this.queue) cnt[q.e.id] = (cnt[q.e.id] ?? 0) + q.n;
    const pool = this.table.filter((e) => p >= (e.from ?? 0) && p < (e.to ?? 2) && (cnt[e.id] ?? 0) < (e.max ?? 99)).map((e) => [e, e.w]);
    return pool.length ? pickWeighted(pool) : null;
  }

  /**
   * 刷一群。队形 form：blob 一团 / arc 弧形包抄 / line 横列推进 / flock 密集飞群。
   * 出生点在剑尖外一点点：走两步就进甜区。
   */
  pack(e, n, ang) {
    const G = this.G, h = G.hero, w = G.world, r0 = Math.min(G.sword.reach + 2.5, 25) + 2;
    // 该方向出岛就转向岛心一侧
    let a = ang; for (let i = 0; i < 8 && w.outside(h.x + Math.sin(a) * (r0 + 3), h.z + Math.cos(a) * (r0 + 3), 2.5); i++) a = ang + (i % 2 ? 1 : -1) * (i + 1) * 0.45;
    const r = r0 + rand(0.5, 4), form = e.form ?? 'blob', cx = h.x + Math.sin(a) * r, cz = h.z + Math.cos(a) * r, o = {};
    for (let i = 0; i < n; i++) {
      if (form === 'arc') { const b = a + (i - (n - 1) / 2) * 1.9 / r, q = r + rand(-0.4, 0.8); o.x = h.x + Math.sin(b) * q; o.z = h.z + Math.cos(b) * q; }
      else if (form === 'line') { const row = i % 2, u = (i - (n - 1) / 2) * 1.05, q = r + row * 1.5; o.x = h.x + Math.sin(a) * q + Math.cos(a) * u; o.z = h.z + Math.cos(a) * q - Math.sin(a) * u; }
      else { const b = rand(TAU), q = rand(0.3, form === 'flock' ? 0.8 + n * 0.17 : 1.2 + n * 0.26); o.x = cx + Math.sin(b) * q; o.z = cz + Math.cos(b) * q; }
      w.clampIn(o, 2); if (w.blocked(o.x, o.z, 0.3)) { const f = w.randomNear(o.x, o.z, 0.5, 3.5, 6); o.x = f.x; o.z = f.z; }
      G.enemies.spawn(e.id, o.x, o.z, { scale: e.scale, hpMul: this.hpK });
    }
  }

  elite() {
    const G = this.G, p = this.prog, pool = this.table.filter((e) => p >= (e.from ?? 0) && !ENEMIES[e.id].noElite).map((e) => [e, e.w]);
    const e = this.def.eliteId ? { id: this.def.eliteId } : pickWeighted(pool), o = G.world.randomNear(G.hero.x, G.hero.z, 9, 14);
    G.enemies.spawn(e.id, o.x, o.z, { elite: true, scale: e.scale, hpMul: this.hpK });
    // 精英带一圈小弟，砍它顺手扫一片
    const esc = this.table.find((q) => q.id !== e.id && p >= (q.from ?? 0) && !q.max) ?? e; this.pack({ ...esc, form: 'arc' }, 5, Math.atan2(o.x - G.hero.x, o.z - G.hero.z));
    G.bus.emit('elite', ENEMIES[e.id]); G.audio.play('elite');
  }
  spawnBoss() {
    const G = this.G; this.phase = 'boss';
    const o = G.world.randomNear(G.hero.x * 0.4, G.hero.z * 0.4, 8, 12);
    this.boss = new BOSSES[this.def.boss].cls(G, o.x, o.z);
    G.bus.emit('boss', this.boss);
  }

  // ———————————— 无尽模式 ————————————
  /** 挨一下额外掉几颗心：每两轮加一 */
  get rage() { return this.def?.endless ? Math.min(4, Math.floor(this.round / 2)) : 0; }
  /** 换一季：从已解锁敌人里取最新的两种 + 随机三种，控制同屏种类 */
  season() {
    const k = this.G.run?.kills ?? 0, open = this.def.pool.filter((e) => k >= e.at), fresh = open.slice(-2), rest = open.slice(0, -2);
    while (rest.length && fresh.length < 5) fresh.push(rest.splice(Math.floor(Math.random() * rest.length), 1)[0]);
    this.table = fresh; this.seasonAt = k + 60;
    // 数值曲线：生命按杀敌数指数上涨，剑的生长与金币只缓慢抬高，迟早有砍不动的一轮
    const r = k / SPAN; this.hpK = 1.8 ** (r * (1 + 0.11 * r)); this.def.coinMul = Math.min(2.4, 1 + k / 1300); this.def.growL0 = Math.min(18, 8 + k / 160);
    this.def.ultK = Math.max(0.15, 0.6 - r * 0.055); // 怪越硬，一刀命中越多却砍不死，剑意要跟着压
  }
  /**
   * Boss 倒下且终结斩演出结束时由 game.onBossDown() 调用。
   * 返回 true = 战斗继续（无尽模式进入下一轮），false = 正常过关结算。
   */
  onBossDown() {
    if (!this.def?.endless) return false;
    const G = this.G, d = this.def;
    this.round++; this.base = G.run.kills; this.boss = null; this.phase = 'waves'; this.eliteI = 0; this.waveT = 1.6; this.queue.length = 0;
    d.boss = d.bosses[this.round % d.bosses.length]; d.bossHpMul = 1.3 * 1.9 ** (this.round * (1 + 0.09 * this.round)); d.quota = Math.min(480, SPAN + this.round * 50); this.season();
    G.audio.music(d.music); G.hero.heal(1); G.pickups.drop(G.hero.x, G.hero.z, { xp: 10 + this.round * 6, coin: 12 * d.coinMul });
    G.ui.banner?.({ title: `第 ${this.round + 1} 轮`, sub: pick(['喘口气？不存在的', '它们听说你剑长了', '岛还在，怪管够', '剑：我还能长']), life: 2 });
    return true;
  }
}
