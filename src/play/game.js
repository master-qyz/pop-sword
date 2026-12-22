// 游戏主状态机：标题 / 局内 / 升级 / 暂停 / 终结斩 / 结算；局内经验、金币与星级。
import { STAGES } from '../content/stages/index.js';
import { PERKS } from '../content/perks.js';
import { FORGE } from '../content/forge.js';
import { SWORDS } from '../content/swords.js';
import { ENEMIES } from '../content/enemies/index.js';
import { TIERS } from '../content/tiers.js';
import { computeStats } from './stats.js';
import { TAU, clamp, pickWeighted, clamp01 } from '../core/util.js';

const newRun = () => ({ kills: 0, coins: 0, xp: 0, lvl: 1, perks: {}, time: 0, hurts: 0, maxCombo: 0, tips: 0, parries: 0, cuts: 0, landmarks: 0, finisher: 0, pending: 0, rerolls: 1, revived: false });
export const xpNeed = (lv) => Math.round(9 + lv * 7 + lv * lv * 0.9);

export class Game {
  constructor(G) { this.G = G; this.state = 'title'; this.overT = 0; G.bus.on('hidden', () => this.state === 'play' && this.pause());
    G.bus.on('tier', (e) => this.onTier(e)); G.bus.on('multikill', (n) => { G.view.zoomPunch(0.04 + n * 0.002); if (n >= 10) G.time.slow(n >= 20 ? 0.25 : 0.4, n >= 20 ? 0.24 : 0.14); });
  }
  /** 剑阶突破：慢动作 + 冲击环震退周围敌人 */
  onTier({ tier, first, down }) {
    const G = this.G, h = G.hero; if (down || !first || this.state !== 'play') return;
    const c = TIERS[tier].trail2;
    G.time.slow(0.22, 0.45); G.view.shake(0.45); G.view.zoomPunch(0.1); G.audio.play('tierUp', { tier });
    G.fx.ring(h.x, h.z, 7 + tier * 2.5, { color: c, life: 0.55, width: 0.5 }); G.fx.ring(h.x, h.z, 4 + tier * 1.6, { color: 0xffffff, life: 0.4 });
    G.fx.burst(h.x, 1, h.z, { n: 26, color: c, speed: [6, 16], up: [3, 10], size: [0.2, 0.5], shape: 6, g: 4 });
    for (const e of G.enemies.list) { const dx = e.x - h.x, dz = e.z - h.z, d = Math.hypot(dx, dz) || 1; if (d < 7 + tier * 2) { e.vx += dx / d * 13; e.vz += dz / d * 13; e.stun = Math.max(e.stun, 0.5); } }
    h.iframe = Math.max(h.iframe, 0.6); G.sword.surge();
  }
  setState(s) { const prev = this.state; this.state = s; this.G.bus.emit('state', { state: s, prev }); }
  refreshStats() { const G = this.G, old = G.stats; G.stats = computeStats(G); if (old && G.hero) { const d = G.stats.maxHp - G.hero.maxHp; if (d) { G.hero.maxHp += d; G.hero.hp = Math.max(1, Math.min(G.hero.maxHp, G.hero.hp + Math.max(0, d))); } } }

  // ———————————— 流程 ————————————
  /** 载入关卡场景（标题背景也用它）。index 为 STAGES 下标，或直接传 def */
  loadStage(def) {
    const G = this.G;
    G.finisher.abort(); G.director.boss?.dispose?.(); G.director.boss = null;
    G.enemies.clear(); G.shots.clear(); G.pickups.clear(); G.debris.clear(); G.splits.clear(); G.fx.clear(); G.time.reset();
    G.world.clear(); G.arch.clear();
    G.stage = { def, i: STAGES.indexOf(def) };
    G.view.setLook(def.look); G.view.override = null;
    G.world.load(def); this.prewarm(def);
  }
  /** 过场时把本关会用到的模型与着色器备好，免得第一波怪、第一刀时卡一下 */
  prewarm(def) {
    const G = this.G;
    for (const e of [...(def.table ?? []), ...(def.pool ?? [])]) G.arch.get(ENEMIES[e.id].arch ?? e.id);
    for (const k of ['gem', 'coin', 'heart', 'shardp', 'shot', 'p_bit']) if (G.arch.has(k)) G.arch.get(k);
    G.fx.decals.get(); G.view.renderer.compile(G.view.scene, G.view.camera); G.fx.decals.clear();
  }
  /** 中途退出 / 重来：已捡到的金币照样入账 */
  bank() { const G = this.G; if (this.state === 'pause' && G.run?.coins) { G.save.data.coins += Math.round(G.run.coins); G.run.coins = 0; G.save.write(); } }
  toTitle() {
    const G = this.G; this.bank(); G.audio.duck(false);
    G.run = newRun();
    this.loadStage(STAGES[Math.min(STAGES.length - 1, this.unlocked() - 1)]);
    this.refreshStats(); G.hero.reset(0, 2); G.sword.reset(); G.powers.reset();
    G.sword.len = G.sword.best = 9; G.sword.checkTier();
    G.view.override = { x: 0, y: 1.6, z: 2, dist: 15, pitch: 0.24, yaw: 0.5, k: 2.2 };
    this.setState('title'); G.ui.hud(false); G.ui.show('title'); G.audio.music('title');
  }
  unlocked() { const s = this.G.save.data.stages; let n = 1; for (let i = 0; i < STAGES.length; i++) if (s[STAGES[i].id]?.cleared) n = i + 2; return Math.min(n, STAGES.length); }
  allCleared() { return STAGES.every((s) => this.G.save.data.stages[s.id]?.cleared); }

  startStage(i) { this.start(STAGES[i]); }
  start(def) {
    const G = this.G; this.bank(); G.audio.duck(false);
    G.run = newRun(); G.run.gift = def.endless ? 0 : clamp(G.save.data.fails[def.id] ?? 0, 0, 3); G.run.ease = 1 - 0.1 * G.run.gift; // 连败保底：每败一次敌人血少一成、多一颗心、受伤后多无敌一会儿，最多三档
    this.loadStage(def); this.refreshStats();
    G.hero.reset(0, 0); G.sword.reset(); G.powers.reset(); G.input.flush();
    G.view.focus.set(0, 0.8, 0); G.view.dist = 40;
    G.director.start(def); G.save.data.totals.runs++;
    G.ui.show(null); G.ui.hud(true); this.setState('play'); this.overT = 0;
    G.audio.music(def.music ?? 'meadow');
    G.bus.emit('stageStart', def);
  }
  restart() { this.start(this.G.stage.def); }
  pause() { if (this.state !== 'play') return; this.setState('pause'); this.G.ui.show('pause'); this.G.audio.duck(true); }
  resume() { this.G.ui.show(null); this.G.input.flush(); /* 只清边沿：仍按着的方向键、摇杆要继续生效 */ this.setState('play'); this.G.audio.duck(false); }

  // ———————————— 经验与升级 ————————————
  addXp(v) {
    const r = this.G.run; r.xp += v * this.G.stats.xpMul / (this.G.stage.def.xpK ?? 1);
    while (r.xp >= xpNeed(r.lvl)) { r.xp -= xpNeed(r.lvl); r.lvl++; r.pending++; }
  }
  openLevelUp() {
    const G = this.G; G.run.pending--;
    this.choices = this.rollPerks(3);
    if (!this.choices.length) { G.hero.heal(1); G.run.coins += 20 * (G.run.pending + 1); G.run.pending = 0; if (this.state === 'levelup') this.resume(); return; } // 天赋全满：换成回血和金币
    this.setState('levelup'); G.audio.play('levelup');
    G.fx.ring(G.hero.x, G.hero.z, 7, { color: 0xffe14a }); G.fx.stars(G.hero.x, 1.5, G.hero.z, 16);
    G.ui.show('levelup', { choices: this.choices });
  }
  rollPerks(n) {
    const G = this.G, own = G.run.perks, pool = Object.values(PERKS).filter((p) => (own[p.id] ?? 0) < p.max && (!p.when || p.when(G))), out = [];
    while (out.length < n && pool.length) {
      const p = pickWeighted(pool.map((q) => [q, ({ 1: 10, 2: 6, 3: 2.6 })[q.rarity ?? 1] * (own[q.id] ? 1.35 : 1)]));
      out.push({ perk: p, lv: (own[p.id] ?? 0) + 1 }); pool.splice(pool.indexOf(p), 1);
    }
    return out;
  }
  reroll() { const r = this.G.run; if (r.rerolls <= 0) return false; r.rerolls--; this.choices = this.rollPerks(3); this.G.ui.show('levelup', { choices: this.choices }); this.G.audio.play('click'); return true; }
  pickPerk(id) {
    const G = this.G; G.run.perks[id] = (G.run.perks[id] ?? 0) + 1;
    this.refreshStats(); PERKS[id].onPick?.(G, G.run.perks[id]); G.bus.emit('perk', id); G.audio.play('pick');
    if (G.run.pending > 0) this.openLevelUp(); else { G.run.lastUp = G.run.time; this.resume(); }
    G.hero.iframe = Math.max(G.hero.iframe, 0.8);
  }

  // ———————————— 结束 ————————————
  onHeroDeath() { const G = this.G; G.sword.swing = G.sword.thrust = null; G.sword.queue = 0; for (const w of G.powers.waves) w.on = false; this.setState('over'); this.overT = 1.9; G.time.slow(0.2, 1.2); G.audio.play('death'); G.audio.music(null); G.fx.pop(G.hero.x, 1, G.hero.z, 0xff3b4e, 3); G.hero.visible(false); G.sword.visible(false); }
  onBossDown() {
    if (this.G.director.onBossDown?.()) { this.G.input.flush(); this.setState('play'); return; } // 无尽模式继续
    this.setState('win'); this.overT = 1.6; this.G.audio.music(null); this.G.audio.play('victory');
  }
  finish(win) {
    const G = this.G, r = G.run, d = G.save.data, def = G.stage.def;
    r.coins = Math.round(r.coins);
    const best = G.sword.peak, res = { win, def, run: r, best, stars: 0, bonus: 0, newBest: false };
    if (!def.endless) d.fails[def.id] = win ? 0 : (d.fails[def.id] ?? 0) + 1;
    if (win) {
      const allLm = r.landmarks >= G.world.landmarks.length;
      res.starList = [{ ok: true, text: '击败 Boss' }, { ok: best >= def.goalLen, text: `剑长达到 ${def.goalLen} 米` }, { ok: allLm, text: `斩断全部地标 ${r.landmarks}/${G.world.landmarks.length}` }];
      res.stars = res.starList.filter((s) => s.ok).length;
      res.bonus = Math.round((60 + 30 * res.stars) * (def.coinMul ?? 1));
      const o = d.stages[def.id] ?? {}; res.newBest = r.finisher > (o.bestFinisher ?? 0); res.first = !o.cleared;
      d.stages[def.id] = { cleared: true, stars: Math.max(o.stars ?? 0, res.stars), bestLen: Math.max(o.bestLen ?? 0, best), bestFinisher: Math.max(o.bestFinisher ?? 0, r.finisher), bestTime: Math.min(o.bestTime ?? 1e9, r.time) };
    }
    if (def.endless) { const e = d.endlessBest; res.recLen = best > e.len; res.recKills = Math.floor(r.kills) > e.kills; res.newBest = res.recLen || res.recKills; d.endlessBest = { len: Math.max(e.len, best), kills: Math.max(e.kills, Math.floor(r.kills)), time: Math.max(e.time, r.time) }; }
    d.coins += r.coins + res.bonus; d.totals.kills += Math.floor(r.kills); d.totals.maxLen = Math.max(d.totals.maxLen, best); d.totals.maxFinisher = Math.max(d.totals.maxFinisher, r.finisher);
    G.save.write(); this.result = res;
    this.setState('result'); G.ui.hud(false); G.ui.show('result', res);
  }

  // ———————————— 局外成长 ————————————
  buyForge(id) { const G = this.G, f = FORGE.find((x) => x.id === id), d = G.save.data, lv = d.forge[id] ?? 0; if (lv >= f.max || d.coins < f.cost(lv)) { G.audio.play('deny'); return false; } d.coins -= f.cost(lv); d.forge[id] = lv + 1; G.save.write(); this.refreshStats(); G.audio.play('forge'); return true; }
  buySword(id) { const G = this.G, s = SWORDS[id], d = G.save.data; if (d.swords.includes(id)) return this.equip(id); if (d.coins < s.price || (s.unlock && !s.unlock(d))) { G.audio.play('deny'); return false; } d.coins -= s.price; d.swords.push(id); G.audio.play('forge'); return this.equip(id); }
  equip(id) { const G = this.G; G.save.data.sword = id; G.save.write(); G.sword.setSkin(id); this.refreshStats(); G.audio.play('pick'); return true; }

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
      if (inp.pressed('thrust')) G.sword.tryThrust();
      if (inp.pressed('auto')) { inp.auto = !inp.auto; G.ui.toast(inp.auto ? '自动挥剑：开' : '自动挥剑：关'); }
      const autoGo = inp.auto && (G.enemies.autoAim(G.hero, G.sword.reach - 2.6) || (inp.mode === 'touch' && this.propAhead()));
      if (autoGo && !inp.attack && inp.mode === 'mouse') { inp.aim = null; G.hero.takeAim(); } // 自动挥剑时朝敌人，不朝光标
      if (inp.attack || autoGo || inp.pressed('attack')) G.sword.tryAttack();
    }
    const live = st === 'play' || st === 'finisher' || st === 'over' || st === 'win' || st === 'title' || st === 'result';
    const dt = live ? G.time.step(real) : (G.time.real += real, 0);
    if (live) this.sim(dt, real);
    if (st === 'play') { G.run.time += dt; if (G.run.pending > 0 && !G.sword.ultState && this.state === 'play' && this.canLevel()) this.openLevelUp(); }
    if ((st === 'over' || st === 'win') && (this.overT -= real) <= 0) this.finish(st === 'win');
    inp.flush();
    this.draw(dt, real);
  }
  /** 两次升级弹窗至少隔 14 秒，攒够 3 级也弹：不减天赋，只少打断 */
  canLevel() { const r = this.G.run; return r.lastUp === undefined || r.time - r.lastUp > 14 || r.pending >= 3; }
  propAhead() { const G = this.G, h = G.hero, m = G.input.move; if (!m.x && !m.z) return false; const x = h.x + m.x * 2.2, z = h.z + m.z * 2.2; for (const p of G.world.near(x, z, 1.5)) if (G.sword.tier >= p.def.tier && Math.hypot(p.x - x, p.z - z) < p.r + 1.6) return true; return false; }

  sim(dt, real) {
    const G = this.G;
    G.hero.update(dt); G.sword.update(dt);
    G.enemies.update(dt);
    if (this.state === 'play') G.director.update(dt);
    G.shots.update(dt); G.pickups.update(dt); G.powers.update(dt); G.finisher.update(dt, real);
    G.world.update(dt); G.splits.update(dt);
  }
  draw(dt, real) {
    const G = this.G;
    G.arch.begin();
    G.enemies.render(); G.shots.render(); G.pickups.render(); G.powers.render(); G.arch.mark(); G.debris.update(dt);
    G.arch.end();
    G.fx.update(dt); G.view.update(real); G.fx.texts.draw(dt); G.ui.update(real);
    G.audio.setIntensity(clamp01((G.sword.len - 2) / 24));
  }
}
export { TAU };
