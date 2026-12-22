// 关卡导演：一座岛的"猎 → Boss → 终结斩"。
// 猎：目标是合体分（见 beads.POINTS），绕圈跑和乱挥都攒不到；待得越久怪越凶（heat）。
// 魂潮：每隔一阵冒出三只发光的 2 级怪，串走一只，其余逃跑，是写在战场上的三选一。
// 刷怪按 BEAT 秒一拍连着来几群；每第三波合围。速率由 rate（只/秒）限定，场上太挤则顺延。群有队形，让一刀能扫到一片。
import { ENEMIES } from '../content/enemies/index.js';
import { BOSSES } from '../content/bosses/index.js';
import { KINDS, KIND_OF, KIND_IDS } from '../content/kinds.js';
import { kindsOf, guest } from '../content/islands.js';
import { TAU, clamp01, lerp, pick, pickWeighted, rand } from '../core/util.js';

const MAX_ALIVE = 58; // 同屏硬上限
const BEAT = 2.5;     // 一拍的秒数
const SOUL_FIRST = 14, SOUL_GAP = 25;
const MERCY = 1.8;    // 挨打后多少秒内不来新的飞扑
const JOIN_FROM = 3;  // 第几站起（0 起），老大战里会有飞扑

export class Director {
  constructor(G) { this.G = G; G.bus.on('hurt', () => this.mercy()); }
  start(def) {
    const G = this.G;
    Object.assign(this, { def, t: 0, eliteI: 0, phase: 'hunt', prog: 0, bossT: 0, wave: 0, waveT: 0.5, queue: [], qT: 0, raidT: def.depth ? 5 : 10, soulT: def.depth ? 9 : SOUL_FIRST, souls: [], heat: 0, armed: false, boss: null });
    G.run.goal = 0; G.run.goalMax = def.goal;
    // 剑上最大那颗的同族会追到这座岛来：构筑不断粮
    this.foe = G.save.data.foes.find((f) => f.land === def.id && f.left > 0) ?? null; this.foeT = 16;
    this.table = [...def.table]; const b = G.beads.best();
    if (b && !kindsOf(def).includes(b.k) && !def.guests.some((q) => KIND_OF[q.id] === b.k)) this.table.push(guest(b.k, 1.6));
  }
  /** 0..1 离 Boss 还有多远 */
  get progress() { return clamp01(this.G.run.goal / this.def.goal); }
  /** 合体、奇招得分。猎的阶段才算；带着现成的三只上岸，落地那一串连环合照样长剑，但不算这座岛的分 */
  score(n) {
    const G = this.G; if (!n || !this.armed || this.phase !== 'hunt' || G.game.state !== 'play') return; n += this.def.omen?.score ?? 0;
    G.run.goal = Math.min(this.def.goal, G.run.goal + n); G.bus.emit('goal', { now: G.run.goal, max: this.def.goal, add: n });
  }
  /** 刚挨了一下：下一批飞扑缓一缓，身边的小怪震开，让人喘口气。倒下得是一步步输的，不能两秒连挨四下 */
  mercy() {
    const G = this.G, h = G.hero; this.raidT = Math.max(this.raidT ?? 0, MERCY); this.joinT = Math.max(this.joinT ?? 0, MERCY); if (G.omen) G.omen.meteorT = Math.max(G.omen.meteorT ?? 0, MERCY);
    for (const e of G.enemies.list) { if (e.elite || e.soul || e.thief || e.leap || e.def.armor || (e.warn && e.state !== 'wind')) continue; const dx = e.x - h.x, dz = e.z - h.z, d = Math.hypot(dx, dz) || 1, R = 4.5 * h.girth; if (d > R) continue; e.vx += dx / d * 12; e.vz += dz / d * 12; e.stun = Math.max(e.stun, 0.6); if (e.state === 'wind') G.enemies.cancel(e); }
  }
  /** 挨一下额外掉几颗心（剑压第十层，只在老大战里） */
  get rage() { return this.phase === 'boss' ? this.def?.extraHurt ?? 0 : 0; }

  update(dt) {
    const G = this.G, d = this.def;
    this.t += dt;
    if (this.phase === 'hunt') {
      if (!this.armed && !G.beads.merging && G.beads.triple() < 0) this.armed = true;
      const h = Math.floor(this.t / d.heat); if (h > this.heat) { this.heat = h; G.bus.emit('heat', h); this.riled(h); }
      const p = this.prog = clamp01(this.progress * 0.75 + this.heat * 0.09);
      while (this.eliteI < d.elites.length && p >= d.elites[this.eliteI]) { this.eliteI++; this.elite(); if (d.depth > 3 && this.eliteI === 2) this.elite(false); } // 最后一站：第二回来一对
      if (this.foe && !G.beads.thief && ((this.foeT -= dt) <= 0 || this.progress >= 1)) { const o = G.world.randomNear(G.hero.x, G.hero.z, 8, 12); G.beads.nemesis(this.foe, o.x, o.z); this.foe = null; }
      const owe = this.progress >= 1 && (this.foe ?? G.beads.thief?.thief?.foe); if (owe && this.owed !== owe) { this.owed = owe; G.ui.toast(`老大先等着，把${owe.name}了结了再说`, 3); }
      if (this.progress >= 1 && !owe) { this.phase = 'warn'; this.bossT = 2.6; this.queue.length = 0; this.scatterSouls(); G.enemies.popAll(true); G.shots.clear(); G.bus.emit('bossWarn', BOSSES[d.boss]); G.audio.play('warning'); return; }
      if ((this.soulT -= dt) <= 0) this.soulTide();
      this.runWaves(dt, p);
      if ((this.raidT -= dt) <= 0) this.raid();
    } else if (this.phase === 'warn') {
      BOSSES[d.boss].cls.prewarm?.(G); // 警告期间备好模型，登场不卡
      if ((this.bossT -= dt) <= 0) this.spawnBoss();
    } else if (this.phase === 'boss') {
      this.boss?.update(dt); this.feed(dt); this.join(dt);
    }
  }
  /** Boss 战里也得有东西可串：小怪少了就补一小群当弹药 */
  feed(dt) {
    if (!this.boss?.alive || this.boss.dying || this.boss.state === 'intro' || (this.feedT = (this.feedT ?? 3) - dt) > 0) return;
    this.feedT = 5.5; if (this.G.enemies.count >= 7) return;
    const pool = this.table.filter((e) => !ENEMIES[e.id].armor).map((e) => [e, e.w]); this.pack({ ...pickWeighted(pool), form: 'arc' }, 4 + Math.min(3, this.def.depth), rand(TAU));
  }

  /** 又凶了一档：当场围着你跳一圈；每凶两档还派一个小头目来催（它身上没有心）。第一站只涨数，不来这套 */
  riled(n) { if (!this.def.depth) return; this.raidT = Math.min(this.raidT, 0.5); this.ringNext = true; if (n % 2 === 0) this.elite(false); }
  /** 后几站的老大有帮手：打着打着就有小怪从天上扑下来。躲开它，它就摔懵在脚边，正好串走 */
  join(dt) {
    const b = this.boss, d = this.def.depth; if (d < JOIN_FROM || !b?.alive || b.dying || b.state === 'intro' || b.openT > 0) return;
    if ((this.joinT -= dt) <= 0) { this.joinT = [0, 0, 0, 7, 5.5][d] * rand(0.85, 1.2); this.raid(d - 1); }
  }

  // ———————————— 突袭 ————————————
  /** 剑再长也挡不住从天上来的：隔几秒点几只小怪扑过来。越往后、待得越久，扑得越勤越多 */
  raid(cap = 7) {
    const G = this.G, E = G.enemies, h = G.hero, d = this.def.depth, k = Math.min(this.heat, 6); this.raidT = Math.max(1.1, [4.4, 3.4, 2.6, 2.2, 1.7][d] * 0.9 ** k) * (this.def.omen?.raidK ?? 1) * rand(0.85, 1.15);
    // 剑底下的小怪活不到起跳，只点剑外面的；人不够，后几站就从剑外现叫（第一站不叫）
    const R = Math.max(14, G.sword.reach + 6), r0 = d ? Math.max(3, G.sword.reach * 0.9) : 3, pool = E.list.filter((e) => { const q = Math.hypot(e.x - h.x, e.z - h.z); return q < R && q > r0 && E.canLeap(e); });
    const more = d ? this.table.filter((q) => { const D = ENEMIES[q.id]; return this.prog >= (q.from ?? 0) && this.prog < (q.to ?? 2) && !D.armor && !D.ghost && !D.noLeap && D.speed > 0; }).map((q) => [q.id, q.w]) : []; if (!pool.length && !more.length) { this.raidT = 0.8; return; }
    const riled = this.ringNext, n = Math.min(pool.length + (more.length ? Math.max(0, MAX_ALIVE - E.count) : 0), cap, Math.floor([1, 1.6, 2.2, 2.7, 3.6][d] + k * 0.5 + rand(0.9)) + (riled ? 1 : 0) + (this.def.raidN ?? 0)), mode = n >= 3 && (riled || Math.random() < 0.4) ? 'ring' : Math.random() < 0.6 ? 'lead' : 'chase', a0 = rand(TAU), v = Math.min(1, 12 / (Math.hypot(h.vx, h.vz) || 1)); this.ringNext = false;
    for (let i = 0; i < n; i++) {
      const e = pool.splice(Math.floor(rand(pool.length)), 1)[0] ?? this.diver(pickWeighted(more)), wait = mode === 'ring' ? 0 : i * 0.22, a = a0 + i / n * TAU, q = mode === 'ring' && i ? 3 * h.girth : i ? rand(0.4, 1.4) : 0;
      const T = mode === 'chase' ? 0 : (wait + E.leapTime(Math.hypot(e.x - h.x, e.z - h.z))) * v; // 照你现在跑的方向，算准落地那一刻你在哪儿：一直往前跑躲不掉，得拐弯
      E.leap(e, h.x + h.vx * T + Math.sin(a) * q, h.z + h.vz * T + Math.cos(a) * q, wait);
    }
  }

  diver(id) {
    const G = this.G, h = G.hero, a = rand(TAU), r = G.sword.reach + rand(2, 4), o = { x: h.x + Math.sin(a) * r, z: h.z + Math.cos(a) * r }; G.world.clampIn(o, 1.2);
    return G.enemies.spawn(id, o.x, o.z, { instant: true, scale: this.def.omen?.scale ?? 1, lv: this.def.omen?.lv, hpMul: this.hpK });
  }

  // ———————————— 魂潮 ————————————
  soulTide() {
    const G = this.G; if (this.souls.some((e) => e.alive)) { this.soulT = 3; return; }
    const om = this.def.omen, N = om?.souls ?? 3; this.soulT = SOUL_GAP * (om?.tideK ?? 1);
    // 一只当地的、一只剑上已有的、一只外来的：总有一只能接上构筑
    const own = kindsOf(this.def), mine = [...new Set(G.beads.list.map((b) => b.k))], ks = new Set(); if (mine.length) ks.add(pick(mine)); ks.add(pick(own));
    while (ks.size < N) ks.add(pick(KIND_IDS));
    const a0 = rand(TAU), R = Math.min(G.sword.reach * 0.8 + 3, 12); this.souls = [...ks].map((k, i) => {
      const a = a0 + i / N * TAU, o = { x: G.hero.x + Math.sin(a) * R, z: G.hero.z + Math.cos(a) * R }; G.world.clampIn(o, 2);
      const e = G.enemies.spawn(KINDS[k].food, o.x, o.z, { scale: 1.5, soul: true, lv: 2 }); G.fx.ring(o.x, o.z, 3, { color: KINDS[k].color, life: 0.5 }); G.fx.stars(o.x, 1, o.z, 12, KINDS[k].color); return e;
    });
    if (this.def.depth > 2) this.raidT = Math.min(this.raidT, 1.6); // 后两站：发光怪一来，天上也跟着来，串哪只得边躲边挑
    G.audio.play('soul'); G.bus.emit('soul', { list: this.souls });
  }
  soulTaken(e) { for (const o of this.souls) if (o !== e && o.alive) o.soul.flee = true; }
  scatterSouls() { for (const o of this.souls) if (o.alive) { this.G.fx.pop(o.x, 1, o.z, 0xfff3b0, 1); this.G.enemies.remove(o); } this.souls.length = 0; }

  // ———————————— 刷怪 ————————————
  /** 本阶段希望同时在场的敌人数 */
  want(p) { const d = this.def; return Math.min(MAX_ALIVE - 4, lerp(d.alive[0], d.alive[1], Math.min(1, p * 1.1)) + this.heat * 2.5); }

  runWaves(dt, p) {
    const G = this.G, q = this.queue; this.waveT -= dt; this.qT += dt;
    // 到点的群落地；场上已清空时把下一拍提前，不让玩家干等
    if (q.length && G.enemies.count <= 2 && q[0].at - this.qT > 0.5) this.qT = q[0].at - 0.5;
    while (q.length && this.qT >= q[0].at) { const e = q.shift(), room = MAX_ALIVE - 2 - G.enemies.count; if (room > 0) this.pack(e.e, Math.min(e.n, room), e.a); }
    if (q.length || this.waveT > 0) return;
    const n = G.enemies.count, want = this.want(p);
    if (n <= want * 0.55 || this.waveT < -5) this.planWave(Math.max(want * 0.45, want - n), p);
  }

  /** 编排一波：把 size 只拆成若干群，按拍子入队 */
  planWave(size, p) {
    const [r0, r1] = this.def.rate, rate = lerp(r0, r1, p) * (1 + this.heat * 0.07), siege = ++this.wave % 3 === 0, face = rand(TAU);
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
   * 出生点在剑尖外一点点：走两步就进甜区。第二座岛起有的会直接从脚边钻出来，剑再长也得留神。
   */
  pack(e, n, ang) {
    const G = this.G, h = G.hero, w = G.world, dig = this.def.depth > 0 && !e.max && Math.random() < 0.2 + this.def.depth * 0.1, r0 = dig ? rand(4, Math.max(5, Math.min(G.sword.reach * 0.55, 11))) : Math.min(G.sword.reach + 2.5, 25) + 2;
    // 该方向出岛就转向岛心一侧
    let a = ang; for (let i = 0; i < 8 && w.outside(h.x + Math.sin(a) * (r0 + 3), h.z + Math.cos(a) * (r0 + 3), 2.5); i++) a = ang + (i % 2 ? 1 : -1) * (i + 1) * 0.45;
    const r = r0 + rand(0.5, 4), form = e.form ?? 'blob', cx = h.x + Math.sin(a) * r, cz = h.z + Math.cos(a) * r, o = {};
    for (let i = 0; i < n; i++) {
      if (form === 'arc') { const b = a + (i - (n - 1) / 2) * 1.9 / r, q = r + rand(-0.4, 0.8); o.x = h.x + Math.sin(b) * q; o.z = h.z + Math.cos(b) * q; }
      else if (form === 'line') { const row = i % 2, u = (i - (n - 1) / 2) * 1.05, q = r + row * 1.5; o.x = h.x + Math.sin(a) * q + Math.cos(a) * u; o.z = h.z + Math.cos(a) * q - Math.sin(a) * u; }
      else { const b = rand(TAU), q = rand(0.3, form === 'flock' ? 0.8 + n * 0.17 : 1.2 + n * 0.26); o.x = cx + Math.sin(b) * q; o.z = cz + Math.cos(b) * q; }
      w.clampIn(o, 2); if (w.blocked(o.x, o.z, 0.3)) { const f = w.randomNear(o.x, o.z, 0.5, 3.5, 6); o.x = f.x; o.z = f.z; }
      G.enemies.spawn(e.id, o.x, o.z, { scale: (e.scale ?? 1) * (this.def.omen?.scale ?? 1), lv: this.def.omen?.lv, hpMul: this.hpK });
    }
  }

  /** 越待越硬，硬到头为止：再往后只加快出手和飞扑，不然剑满了的人会被一堆砍不动的怪耗在岛上 */
  get hpK() { return 1.12 ** Math.min(this.heat, 5); }

  /** heart：身上揣不揣心。一座岛只有头一个小头目揣着（头目团建个个都揣） */
  elite(heart = this.eliteI === 1 || !!this.def.omen?.elites) {
    const G = this.G, p = this.prog, pool = this.table.filter((e) => p >= (e.from ?? 0) && !ENEMIES[e.id].noElite).map((e) => [e, e.w]);
    const e = pickWeighted(pool), o = G.world.randomNear(G.hero.x, G.hero.z, 9, 14);
    G.enemies.spawn(e.id, o.x, o.z, { elite: true, heart, scale: (e.scale ?? 1) * Math.min(1, this.def.omen?.scale ?? 1), hpMul: this.hpK * 0.7 });
    // 精英带一圈小弟，砍它顺手扫一片
    const esc = this.table.find((q) => q.id !== e.id && p >= (q.from ?? 0) && !q.max) ?? e; this.pack({ ...esc, form: 'arc' }, 5, Math.atan2(o.x - G.hero.x, o.z - G.hero.z));
    G.bus.emit('elite', ENEMIES[e.id]); G.audio.play('elite');
  }
  spawnBoss() {
    const G = this.G; this.phase = 'boss'; this.feedT = 4; this.joinT = 7;
    const o = G.world.randomNear(G.hero.x * 0.4, G.hero.z * 0.4, 8, 12);
    this.boss = new BOSSES[this.def.boss].cls(G, o.x, o.z); G.view.renderer.compile(G.view.scene, G.view.camera); // 它自带的材质趁登场编完，别等出招时顿一下
    G.bus.emit('boss', this.boss);
  }
}
