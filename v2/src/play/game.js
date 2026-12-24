// 游戏主状态机。一局 = 五座岛：标题 → 岛（猎、Boss、终结斩）→ 渡口选岛 → … → 天城；死了挑一颗带走，立刻再来。
import { STAGES } from '../content/stages/index.js';
import { SWORDS, canBuy } from '../content/swords.js';
import { ENEMIES } from '../content/enemies/index.js';
import { TIERS, tierOf } from '../content/tiers.js';
import { KINDS, RANK } from '../content/kinds.js';
import { DEPTH, ferry, guest, island, openLead, openOmen } from '../content/islands.js';
import { MAX_PRESS, pressIsland } from '../content/press.js';
import { foeId, foeName } from '../content/foes.js';
import { computeStats } from './stats.js';
import { MAX_SLOTS } from './beads.js';
import { clamp, clamp01 } from '../core/util.js';

const newRun = () => ({
  kills: 0, coins: 0, time: 0, hurts: 0, maxCombo: 0, tips: 0, parries: 0, cuts: 0, landmarks: 0, finisher: 0,
  skewers: 0, merges: 0, best: { lv: 0, k: null, id: null }, depth: 0, lands: [], goal: 0, goalMax: 1, press: 0, slotUp: 0, hpUp: 0, killer: null, revived: false, foe: null,
});

export class Game {
  constructor(G) { this.G = G; this.state = 'title'; this.overT = 0; G.bus.on('hidden', () => this.state === 'play' && this.pause());
    G.bus.on('tier', (e) => this.onTier(e)); G.bus.on('mile', () => this.onTier({ tier: TIERS.length - 1, first: true })); G.bus.on('multikill', (n) => { G.view.zoomPunch(0.04 + n * 0.002); if (n >= 10) G.time.slow(n >= 20 ? 0.25 : 0.4, n >= 20 ? 0.24 : 0.14); });
  }
  /** 剑阶突破：开一个新孔 + 冲击环震退周围敌人 */
  onTier({ tier, first, down }) {
    const G = this.G, h = G.hero; if (down || !first || this.state !== 'play') return;
    const c = TIERS[tier].trail2;
    G.time.slow(0.22, 0.45); G.view.shake(0.45); G.view.zoomPunch(0.1); G.audio.play('tierUp', { tier });
    G.fx.ring(h.x, h.z, 7 + tier * 2.5, { color: c, life: 0.55, width: 0.5 }); G.fx.ring(h.x, h.z, 4 + tier * 1.6, { color: 0xffffff, life: 0.4 });
    G.fx.burst(h.x, 1, h.z, { n: 26, color: c, speed: [6, 16], up: [3, 10], size: [0.2, 0.5], shape: 6, g: 4 });
    for (const e of G.enemies.list) { if (e.soul) continue; const dx = e.x - h.x, dz = e.z - h.z, d = Math.hypot(dx, dz) || 1; if (d < 7 + tier * 2) { e.vx += dx / d * 13; e.vz += dz / d * 13; e.stun = Math.max(e.stun, 0.5); } }
    h.iframe = Math.max(h.iframe, 0.6); G.sword.surge();
  }
  setState(s) { const prev = this.state; this.state = s; this.G.bus.emit('state', { state: s, prev }); }
  refreshStats() {
    const G = this.G, old = G.stats, s = G.stats = computeStats(G), r = G.run;
    if (r) { s.maxHp += r.hpUp - (r.press >= 6 ? 1 : 0); s.maxHp = Math.max(1, s.maxHp); }
    if (old && G.hero) { const d = s.maxHp - G.hero.maxHp; if (d) { G.hero.maxHp += d; if (G.hero.alive) G.hero.hp = Math.max(1, Math.min(G.hero.maxHp, G.hero.hp + Math.max(0, d))); } }
  }

  // ———————————— 载入 ————————————
  /** 载入关卡场景（标题背景也用它）。def 为 STAGES 里的原始定义，或 island() 调过强度的 */
  loadStage(def) {
    const G = this.G;
    G.finisher.abort(); G.director.boss?.dispose?.(); G.director.boss = null; G.beads.clearField(); G.omen?.clear();
    G.enemies.clear(); G.shots.clear(); G.pickups.clear(); G.debris.clear(); G.splits.clear(); G.fx.clear(); G.time.reset();
    G.world.clear(); G.arch.clear();
    G.stage = { def, i: STAGES.indexOf(def.base ?? def) };
    G.view.setLook(def.look); G.view.override = null;
    G.world.load(def); G.beads.rebuild(); this.prewarm(def);
  }
  /** 过场时把本关会用到的模型与着色器备好，免得第一波怪、第一刀时卡一下 */
  prewarm(def) {
    const G = this.G;
    for (const e of def.table ?? []) G.arch.get(ENEMIES[e.id].arch ?? e.id);
    for (const k of ['coin', 'shot', 'p_bit', 'slotring', 'sleeve', 'kring', 'kmark', 'tipblade', 'beadcrown']) if (G.arch.has(k)) G.arch.get(k);
    G.fx.decals.get(); G.view.renderer.compile(G.view.scene, G.view.camera); G.fx.decals.clear();
  }
  /** 回标题。没打完的这局留着，标题上能接着打 */
  toTitle() {
    const G = this.G; this.bank(); G.kept?.save(); this.at = null; G.audio.duck(false);
    G.run = newRun(); G.beads.reset();
    this.loadStage(STAGES[clamp((G.save.data.best.depth ?? 1) - 1, 0, STAGES.length - 1)]);
    this.refreshStats(); G.hero.reset(0, 2); G.sword.reset(); G.powers.reset();
    G.sword.len = G.sword.best = 9; G.sword.checkTier();
    G.view.override = { x: 0, y: 1.6, z: 2, dist: 15, pitch: 0.24, yaw: 0.5, k: 2.2 };
    this.setState('title'); G.ui.hud(false); G.ui.show('title'); G.audio.music('title');
  }

  // ———————————— 一局 ————————————
  /** 开新局。carry: { k, lv, id } 带走的那颗（降一级，最低 1 级）；press 剑压层数 */
  begin({ carry = this.G.save.data.carry ?? this.G.kept.best(), press = this.G.save.data.pressNow } = {}) {
    const G = this.G, d = G.save.data; this.bank(); G.kept.clear(); G.audio.duck(false);
    G.run = newRun(); G.run.press = clamp(press ?? 0, 0, d.press); G.beads.reset(); G.sword.tierBest = 0;
    d.carry = null; d.totals.runs++; for (const f of d.foes) f.left--; d.foes = d.foes.filter((f) => f.left > 0); G.save.write();
    this.refreshStats(); G.sword.reset(); G.hero.reset(0, 0); G.powers.reset();
    if (carry && KINDS[carry.k]) G.run.carry = { k: carry.k, id: carry.id, lv: Math.max(1, (carry.lv ?? 1) - 1) };
    if (G.run.carry) { const c = G.run.carry; G.beads.push(G.beads.make(c.k, c.lv, c.id, { pop: 1.5 })); } // 先挂好再上岛：导演要看剑上有谁
    this.enter(STAGES[0], { omen: openOmen(d.totals.runs), lead: openLead(d.totals.runs) });
  }
  /** 接着打没打完的那一局：岛上重新刷怪，剑、怪、讨伐分、凶度都照旧；停在 Boss 前的，Boss 重新登场 */
  pickUp() {
    const G = this.G, q = G.kept.data, S = G.sword; if (!q) return false; G.audio.duck(false);
    const at = q.at, depth = q.run.depth; G.run = { ...newRun(), ...q.run, lands: q.run.lands.slice(0, -1), depth: depth - (q.isles ? 1 : 0) }; G.beads.reset();
    if (G.save.data.swords.includes(q.skin) && q.skin !== G.save.data.sword) { G.save.data.sword = q.skin; G.save.write(); S.setSkin(q.skin); } // 拿哪把剑开的，就拿哪把接着打
    this.refreshStats(); S.reset(); G.hero.reset(0, 0); G.powers.reset();
    Object.assign(S, { len: q.sword.len, shown: q.sword.len, best: q.sword.best, peak: q.sword.peak, ult: q.sword.ult, tierBest: q.sword.top }); S.tier = tierOf(S.len); S.mesh.setTier(S.tier);
    for (const b of q.beads) G.beads.slot(G.beads.make(b.k, b.lv, b.id)); G.beads.sync(); const L = q.isles && G.kept.isles(); // 先挂好怪再上岛：导演要看剑上有谁来定刷什么
    this.enter(STAGES.find((s) => s.id === at.land), { omen: at.omen, guest: at.guest, lead: at.lead }); G.hero.maxHp = G.stats.maxHp; G.hero.hp = Math.min(q.hp, G.hero.maxHp);
    if (L) { G.run.depth = depth; this.dock(L); return true; }
    const D = G.director; D.t = q.hunt.t; D.heat = Math.floor(D.t / G.stage.def.heat); D.eliteI = q.hunt.elite; if (D.heat) G.bus.emit('heat', D.heat);
    if (q.hunt.goal) { G.run.goal = q.hunt.goal; G.bus.emit('goal', { now: G.run.goal, max: G.stage.def.goal, add: G.run.goal }); }
    G.kept.save(); return true;
  }
  /** 上岸 */
  enter(base, o = {}) {
    const G = this.G, r = G.run, def = pressIsland(island(base, r.depth, { omen: o.omen, guests: o.guest ? [guest(o.guest, 2.2)] : [] }), r.press);
    if (o.lead) def.table = [{ ...guest(o.lead, 3.2), n: [2, 3], max: 6 }, ...def.table.map((q) => (q.id === 'slime' ? { ...q, w: 2.5 } : q))]; // 外来的主角一次只来两三只：开头是换口味，不是换难度
    r.lands.push(base.id); this.loadStage(def); this.refreshStats();
    const h = G.hero, keep = { hp: h.hp, maxHp: h.maxHp }; h.reset(0, 0); if (r.depth) Object.assign(h, keep); h.iframe = 1.2;
    Object.assign(G.sword, { swing: null, thrust: null, raise: null, ultState: null, forced: null, overrideLen: null, queue: 0, cool: 0 }); G.sword.visible(true); G.sword.trail.clear(); G.sword.trail2.clear(); G.powers.clearFx();
    G.input.flush(); G.view.focus.set(0, 0.8, 0); G.view.dist = 40;
    G.director.start(def); G.omen.start(def);
    G.ui.show(null); G.ui.hud(true); this.setState('play'); this.overT = 0;
    G.audio.music(def.music ?? 'meadow');
    G.bus.emit('stageStart', def);
    this.at = { land: base.id, omen: o.omen ?? null, guest: o.guest ?? null, lead: o.lead ?? null }; if (r.depth) G.kept.save();
  }
  /** 到渡口：摆出三座岛 */
  cross() {
    const G = this.G; G.beads.settle(); G.run.depth++;
    this.dock(ferry(G));
  }
  dock(isles) {
    const G = this.G; G.sword.hold = 99; this.isles = isles; this.setState('cross'); G.kept.save(); G.ui.hud(false); G.ui.show('ferry', { isles: this.isles });
  }
  /** 选定下一座岛（isles 的下标） */
  land(i) {
    const G = this.G, q = this.isles?.[i]; if (this.state !== 'cross' || !q?.ok) return false;
    G.ui.show(null);
    q.gift.apply(G, q.gift); this.enter(q.def, { guest: q.guest, omen: q.omen }); return true;
  }
  /** 放弃本局重来 */
  restart() { const b = this.G.beads.best(); this.begin({ carry: b && { k: b.k, lv: b.lv, id: b.id } }); }
  pause() { if (this.state !== 'play') return; this.setState('pause'); this.G.ui.show('pause'); this.G.audio.duck(true); }
  resume() { this.G.ui.show(null); this.G.input.flush(); /* 只清边沿：仍按着的方向键、摇杆要继续生效 */ this.setState('play'); this.G.audio.duck(false); }
  /** 已捡到的金币随时入账 */
  bank() { const G = this.G; if (G.run?.coins) { G.save.data.coins += Math.round(G.run.coins); G.run.banked = (G.run.banked ?? 0) + Math.round(G.run.coins); G.run.coins = 0; G.save.write(); } }

  // ———————————— 结束 ————————————
  onHeroDeath() {
    const G = this.G; G.kept.clear(); G.sword.swing = G.sword.thrust = G.sword.raise = null; G.sword.queue = 0; for (const w of G.powers.waves) w.on = false;
    this.setState('over'); this.overT = 1.1; G.time.slow(0.2, 1); G.audio.play('death'); G.audio.music(null); G.fx.pop(G.hero.x, 1, G.hero.z, 0xff3b4e, 3); G.hero.visible(false); G.sword.visible(false);
  }
  onBossDown() {
    const G = this.G; this.bank();
    if (G.run.depth >= DEPTH.length - 1) { this.setState('win'); this.overT = 1.6; G.audio.music(null); G.audio.play('victory'); return; }
    G.hero.heal(1); this.cross();
  }
  /** 纪录入账 */
  record(win) {
    const G = this.G, r = G.run, d = G.save.data, len = G.sword.peak, depth = r.depth + (win ? 1 : 0); this.bank();
    const res = { win, run: r, len, depth, newLen: len > d.best.len && d.totals.runs > 1, newDepth: depth > d.best.depth && d.totals.runs > 1, bonus: 15 * r.depth * (r.depth + 1) + (win ? 200 + 60 * r.press : 0), pressUp: false };
    d.coins += res.bonus; d.best = { depth: Math.max(d.best.depth, depth), len: Math.max(d.best.len, len), lv: Math.max(d.best.lv, r.best.lv), press: win ? Math.max(d.best.press, r.press) : d.best.press, time: win ? Math.min(d.best.time || 1e9, r.time) : d.best.time };
    d.totals.kills += Math.floor(r.kills); d.totals.merges += r.merges; d.totals.maxLen = Math.max(d.totals.maxLen, len); d.totals.maxFinisher = Math.max(d.totals.maxFinisher, r.finisher);
    if (win) { d.totals.wins++; d.stages.s5 = { ...(d.stages.s5 ?? {}), cleared: true }; if (r.press >= d.press && d.press < MAX_PRESS) { d.press++; d.pressNow = d.press; res.pressUp = true; } }
    return res;
  }
  finish(win) {
    const G = this.G, d = G.save.data; G.kept.clear(); const res = this.record(win), S = STAGES[G.stage.i];
    G.beads.settle(); // 地上和贼手里的也算你的
    res.beads = G.beads.list.map((b) => ({ k: b.k, lv: b.lv, id: b.id })); res.almost = win ? [] : this.almost(); res.land = S;
    if (!win) {
      const top = res.beads.reduce((m, b) => (!m || b.lv >= m.lv ? b : m), null), id = foeId(G.run.killer, G.stage.def.table);
      if (top && top.lv >= 2) { const f = { id, name: foeName(id), land: S.id, bead: top, left: 4 }; d.foes = [...d.foes.filter((q) => q.land !== S.id), f].slice(-2); res.foe = f; }
      d.carry = top; // 不选也默认带走最大的那颗
    }
    G.save.write(); this.result = res;
    this.setState(win ? 'result' : 'dead'); G.ui.hud(false); G.ui.show(win ? 'result' : 'dead', res);
  }
  /** "差一步"：按真实状态算，最多两条，从最馋人的排起 */
  almost() {
    const G = this.G, D = G.director, L = G.beads.list, out = [], nx = TIERS[G.sword.tierBest + 1], per = G.stats.perSlot, up = per ? per - (G.sword.best % per) : nx ? nx.min - G.sword.best : 9; // 还差多长多一个孔，节节高的孔按剑长数
    if (D.phase === 'boss' && D.boss) out.push([D.boss.frac < 0.4 ? 9 : 4, `${D.boss.name}只剩 ${Math.max(1, Math.ceil(D.boss.frac * 100))}% 的血`]);
    const pair = [...L].sort((a, b) => b.lv - a.lv).find((b) => b.lv < G.stats.topLv && G.beads.kin(b) === G.stats.fuse - 1);
    if (pair) { const n = ENEMIES[pair.id].name; out.push([3 + pair.lv * 2, `再来一只${RANK[pair.lv]}${n}，就合出${RANK[pair.lv + 1]}${n}`]); }
    if (D.phase === 'hunt' && D.def.goal - G.run.goal <= 3) out.push([5, `再攒 ${D.def.goal - G.run.goal} 分，${D.def.name}的老大就出来了`]);
    if (up < 2.5 && G.beads.slots < MAX_SLOTS) out.push([4, `再长 ${up.toFixed(1)} 米，就多一个孔`]);
    const best = G.save.data.best.len; if (best > G.sword.peak && best - G.sword.peak < 3) out.push([6, `离你的最长纪录只差 ${Math.max(0.1, best - G.sword.peak).toFixed(1)} 米`]);
    return out.sort((a, b) => b[0] - a[0]).slice(0, 2).map((q) => q[1]);
  }

  // ———————————— 局外 ————————————
  buySword(id) { const G = this.G, s = SWORDS[id], d = G.save.data; if (d.swords.includes(id)) return this.equip(id); if (d.coins < s.price || !canBuy(s, d)) { G.audio.play('deny'); return false; } d.coins -= s.price; d.swords.push(id); G.audio.play('forge'); return this.equip(id); }
  equip(id) { const G = this.G; G.save.data.sword = id; G.save.write(); G.sword.setSkin(id); this.refreshStats(); G.audio.play('pick'); return true; }
  setPress(n) { const d = this.G.save.data; d.pressNow = clamp(n, 0, d.press); this.G.save.write(); }

  // ———————————— 主循环 ————————————
  frame(real) {
    const G = this.G, inp = G.input;
    inp.update();
    if (inp.pressed('pause') && !G.ui.showView.wiping) { if (this.state === 'play') this.pause(); else if (this.state === 'pause') this.resume(); }
    const st = this.state;
    if (st === 'play') {
      G.hero.takeAim();
      if (inp.pressed('ult')) G.sword.tryUlt();
      if (inp.pressed('dash')) G.hero.tryDash();
      if (inp.pressed('throw')) G.sword.tryRaise();
      if (inp.pressed('thrust') || inp.held.thrust) G.sword.tryThrust(inp.pressed('thrust'));
      if (inp.pressed('auto')) { inp.auto = !inp.auto; G.ui.toast(inp.auto ? '自动挥剑：开' : '自动挥剑：关'); }
      const idle = G.beads.hold && !G.beads.look; // 按着串，可剑外没有同种的了：别干站着，接着砍
      const autoGo = inp.auto && (!inp.held.thrust || idle) && !inp.held.throw && (G.enemies.autoAim(G.hero, G.sword.reach - 2.6) || (inp.mode === 'touch' && this.propAhead()));
      if (autoGo && !inp.attack && inp.mode === 'mouse') { inp.aim = null; G.hero.takeAim(); } // 自动挥剑时朝敌人，不朝光标
      if (inp.attack || autoGo || inp.pressed('attack')) G.sword.tryAttack();
    }
    const live = st === 'play' || st === 'finisher' || st === 'over' || st === 'win' || st === 'title' || st === 'result' || st === 'cross' || st === 'dead';
    const dt = live ? G.time.step(real) : (G.time.real += real, 0);
    if (live) this.sim(dt, real);
    if (st === 'play') G.run.time += dt;
    if ((st === 'over' || st === 'win') && (this.overT -= real) <= 0) this.finish(st === 'win');
    inp.flush();
    this.draw(dt, real);
  }
  propAhead() { const G = this.G, h = G.hero, m = G.input.move; if (!m.x && !m.z) return false; const x = h.x + m.x * 2.2, z = h.z + m.z * 2.2; for (const p of G.world.near(x, z, 1.5)) if (G.sword.tier >= p.def.tier && Math.hypot(p.x - x, p.z - z) < p.r + 1.6) return true; return false; }

  sim(dt, real) {
    const G = this.G;
    if (!G.ferry.step(real)) G.hero.update(dt); G.sword.update(dt); G.beads.update(dt);
    G.enemies.update(dt);
    if (this.state === 'play') G.director.update(dt); G.omen.update(dt);
    G.shots.update(dt); G.pickups.update(dt); G.powers.update(dt); G.finisher.update(dt, real);
    G.world.update(dt); G.splits.update(dt);
  }
  draw(dt, real) {
    const G = this.G;
    G.arch.begin(); G.ferry.render();
    G.enemies.render(); G.beads.render(); G.omen.render(); G.shots.render(); G.pickups.render(); G.powers.render(); G.arch.mark(); G.debris.update(dt);
    G.arch.end();
    G.fx.update(dt); G.view.update(real); G.fx.texts.draw(dt); G.ui.update(real);
    G.audio.setIntensity(clamp01((G.sword.len - 2) / 24));
  }
}
