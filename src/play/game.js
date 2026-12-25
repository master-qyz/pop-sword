// 游戏主状态机。一局 = 五座岛：标题 → 岛（砍、停、砍、停、砍、老大、终结斩）→ 渡口选岛 → … → 天城；死了挑一种带走，立刻再来。
// state: title play pick pause finisher over win cross dead result
import { STAGES } from '../content/stages/index.js';
import { SWORDS, canBuy } from '../content/swords.js';
import { ENEMIES } from '../content/enemies/index.js';
import { TIERS } from '../content/tiers.js';
import { KINDS } from '../content/kinds.js';
import { DEPTH, ferry, island, openLand, openLead } from '../content/islands.js';
import { MAX_PRESS, pressIsland } from '../content/press.js';
import { computeStats } from './stats.js';
import { KING, RANK, SIZE, shape } from './stack.js';
import { clamp, clamp01 } from '../core/util.js';

const newRun = () => ({ kills: 0, coins: 0, time: 0, hurts: 0, parries: 0, cuts: 0, landmarks: 0, finisher: 0, skewers: 0, picks: 0, best: { n: 0, k: null, id: null }, depth: 0, lands: [], bigs: [], press: 0, hpUp: 0, killer: null, revived: false, miss: null });
const LIVE = new Set(['play', 'finisher', 'over', 'win', 'title', 'result', 'cross', 'dead']);
/** n 只最大抱成几级：0 小 1 大 2 巨 3 王 */
export const rankOf = (n) => (n > 0 ? shape(n)[0] : -1);

export class Game {
  constructor(G) {
    this.G = G; this.state = 'title'; this.overT = 0; G.bus.on('hidden', () => this.pause());
    G.bus.on('tier', (e) => this.onTier(e));
    G.bus.on('crew', (s) => { const r = G.run, d = G.save.data, lv = rankOf(s.n) + 1; if (!r) return; if (s.n > r.best.n) r.best = { n: s.n, k: s.k, id: s.id }; if (lv > (d.dex[s.k] ?? 0)) { d.dex[s.k] = lv; G.save.write(); } });
    G.bus.on('big', (b) => { const d = G.save.data; if (!d.bigs[b.id]) { d.bigs[b.id] = 1; G.save.write(); } });
    G.bus.on('skewer', () => { G.run.picks++; });
    G.bus.on('prehurt', (e) => { if (this.green) e.dmg = Math.min(e.dmg, Math.max(0, G.hero.hp - 2)); }); // 照样弹开、断剑，只是心掉到两颗就不掉了
  }
  /** 剑换一档模样：闪一下就行，别打断 */
  onTier({ tier, first, down }) { const G = this.G, h = G.hero; if (down || !first || this.state !== 'play') return; G.audio.play('tierUp', { tier }); G.fx.ring(h.x, h.z, G.sword.reach, { color: TIERS[tier].trail2, life: 0.4, width: 0.3 }); G.sword.flash = 1.4; }
  /** 头一回玩、还没见过停：头一段打不死人；人还没动之前，头十几秒怪也只凑过来挨砍。得先让他见到这游戏是干什么的 */
  get green() { const G = this.G, D = G.director; return !G.save.data.seen.pick && !G.run.picks && !G.run.depth && D.seg === 0 && !D.boss; }
  get idle() { return this.green && !this.moved && this.state === 'play'; }
  setState(s) { const prev = this.state; this.state = s; this.G.bus.emit('state', { state: s, prev }); }
  refreshStats() {
    const G = this.G, old = G.stats, s = G.stats = computeStats(G), r = G.run; if (r) s.maxHp = Math.max(1, s.maxHp + r.hpUp);
    if (old && G.hero) { const d = s.maxHp - G.hero.maxHp; if (d) { G.hero.maxHp += d; if (G.hero.alive) G.hero.hp = Math.max(1, Math.min(G.hero.maxHp, G.hero.hp + Math.max(0, d))); } }
  }

  // ———————————— 载入 ————————————
  /** 载入关卡场景（标题背景也用它）。def 为 STAGES 里的原始定义，或 island() 调过强度的 */
  loadStage(def) {
    const G = this.G; G.finisher.abort(); G.pick.abort(); G.director.boss?.dispose?.(); G.director.boss = null;
    G.enemies.clear(); G.shots.clear(); G.pickups.clear(); G.debris.clear(); G.splits.clear(); G.fx.clear(); G.time.reset(); G.world.clear(); G.arch.clear();
    G.stage = { def, i: STAGES.indexOf(def.base ?? def) }; G.view.setLook(def.look); G.view.override = null;
    G.world.load(def); G.crew.rebuild(); this.prewarm(def);
  }
  /** 过场时把本关会用到的模型与着色器备好，免得第一波怪、第一刀时卡一下 */
  prewarm(def) {
    const G = this.G; for (const e of def.table ?? []) G.arch.get(ENEMIES[e.id].arch ?? e.id);
    for (const k of ['coin', 'shot', 'p_bit', 'sleeve', 'kring', 'disc', 'bar', 'kingcrown', 'qspike', 'flame', 'icecage', 'slime', 'sporeling', 'bat', 'batdown', 'orbblade', 'orbhilt', 'feather', 'sprite']) if (G.arch.has(k)) G.arch.get(k);
    G.fx.decals.get(); G.view.renderer.compile(G.view.scene, G.view.camera); G.fx.decals.clear();
  }
  /** 回标题。没打完的这局留着，标题上能接着打 */
  toTitle() {
    const G = this.G; this.bank(); G.kept?.save(); this.at = null; G.audio.duck(false); G.run = newRun(); G.crew.reset();
    this.loadStage(STAGES[clamp((G.save.data.best.depth ?? 1) - 1, 0, STAGES.length - 1)]); this.refreshStats(); G.hero.reset(0, 2); G.sword.reset(); G.moves.reset(); G.sword.len = 9; G.sword.checkTier();
    G.view.override = { x: 0, y: 1.6, z: 2, dist: 15, pitch: 0.24, yaw: 0.5, k: 2.2 }; this.setState('title'); G.ui.hud(false); G.ui.show('title'); G.audio.music('title');
  }

  // ———————————— 一局 ————————————
  /** 开新局。carry: { k, id } 从上一把带来的那种；press 剑压层数 */
  begin({ carry = this.G.save.data.carry ?? this.G.kept.best(), press = this.G.save.data.pressNow } = {}) {
    const G = this.G, d = G.save.data; this.bank(); G.kept.clear(); G.audio.duck(false); G.run = newRun(); G.run.press = clamp(press ?? 0, 0, d.press); G.crew.reset(); G.sword.tierBest = 0;
    this.moved = false; d.carry = null; const runs = d.totals.runs++; G.save.write(); this.refreshStats(); G.sword.reset(); G.hero.reset(0, 0); G.moves.reset(); const base = openLand(runs), lead = openLead(runs, base);
    this.enter(base, { lead }); if (carry && KINDS[carry.k]) { G.run.carry = { k: carry.k, id: carry.id, n: carry.n ?? 1 }; G.crew.gift(carry.k, carry.n ?? 1); }
  }
  /** 接着打没打完的那一局：剑、剑上的怪、大家伙、打到第几段都照旧；停在老大跟前的，老大重新登场 */
  pickUp() {
    const G = this.G, q = G.kept.data, S = G.sword; if (!q) return false; G.audio.duck(false); G.run = { ...newRun(), ...q.run, lands: q.run.lands.slice(0, -1), depth: q.run.depth - (q.isles ? 1 : 0) }; G.crew.reset();
    if (G.save.data.swords.includes(q.skin) && q.skin !== G.save.data.sword) { G.save.data.sword = q.skin; G.save.write(); S.setSkin(q.skin); } // 拿哪把剑开的，就拿哪把接着打
    this.refreshStats(); S.reset(); G.hero.reset(0, 0); G.moves.reset(); S.len = S.shown = q.sword.len; S.peak = q.sword.peak; S.tierBest = q.sword.top; S.checkTier(); const L = q.isles && G.kept.isles();
    this.enter(STAGES.find((s) => s.id === q.at.land), { lead: q.at.lead, seg: L ? 0 : q.seg /* 停在渡口的，别再把老大喊一遍 */, stop: !L && q.stop }); G.crew.set(q.seats); G.hero.maxHp = G.stats.maxHp; G.hero.hp = Math.min(q.hp, G.hero.maxHp);
    if (L) { G.run.depth = q.run.depth; this.dock(L); } else { if (q.stop) G.director.stop(q.board); G.kept.save(); } return true;
  }
  /** 上岸 */
  enter(base, o = {}) {
    const G = this.G, r = G.run, def = pressIsland(island(base, r.depth, { lead: o.lead }), r.press); r.lands.push(base.id); this.loadStage(def); this.refreshStats();
    const h = G.hero, keep = { hp: h.hp, maxHp: h.maxHp }; h.reset(0, 0); if (r.depth) Object.assign(h, keep); h.iframe = 1.2;
    Object.assign(G.sword, { swing: null, finale: null, forced: null, overrideLen: null, queue: 0, cool: 0 }); G.sword.visible(true); G.sword.trail.clear(); G.sword.trail2.clear(); G.moves.clearFx();
    G.input.flush(); G.view.focus.set(0, 0.8, 0); G.view.dist = def.cam * 1.5; G.director.start(def, o.seg ?? 0, !!o.stop);
    G.ui.show(null); G.ui.hud(true); this.setState('play'); this.overT = 0; G.audio.music(def.music ?? 'meadow'); G.bus.emit('stageStart', def); this.at = { land: base.id, lead: o.lead ?? null }; if (r.depth) G.kept.save();
  }
  /** 到渡口：摆出三座岛 */
  cross() { this.G.run.depth++; this.dock(ferry(this.G)); }
  dock(isles) { const G = this.G; this.isles = isles; this.setState('cross'); G.kept.save(); G.ui.hud(false); G.ui.show('ferry', { isles }); }
  /** 选定下一座岛（isles 的下标） */
  land(i) { const G = this.G, q = this.isles?.[i]; if (this.state !== 'cross' || !q?.ok) return false; G.ui.show(null); this.enter(q.def, { lead: q.guest }); q.gift.apply(G, q.gift); G.kept.save(); return true; }
  /** 放弃本局重来 */
  restart() { this.begin({ carry: null }); }
  pause() { if (this.state !== 'play' && this.state !== 'pick') return; this.was = this.state; this.setState('pause'); this.G.ui.show('pause'); this.G.audio.duck(true); }
  resume() { this.G.ui.show(null); this.G.input.flush(); /* 只清边沿：仍按着的方向键、摇杆要继续生效 */ this.setState(this.was ?? 'play'); this.G.audio.duck(false); }
  /** 已捡到的金币随时入账 */
  bank() { const G = this.G; if (G.run?.coins) { G.save.data.coins += Math.round(G.run.coins); G.run.banked = (G.run.banked ?? 0) + Math.round(G.run.coins); G.run.coins = 0; G.save.write(); } }

  // ———————————— 结束 ————————————
  onHeroDeath() { const G = this.G; G.kept.clear(); G.sword.swing = G.sword.finale = null; G.sword.queue = 0; G.moves.clearFx(); this.setState('over'); this.overT = 1.1; G.time.slow(0.2, 1); G.audio.play('death'); G.audio.music(null); G.fx.pop(G.hero.x, 1, G.hero.z, 0xff3b4e, 3); G.hero.visible(false); G.sword.visible(false); }
  onBossDown() { const G = this.G; this.bank(); if (G.run.depth >= DEPTH.length - 1) { this.setState('win'); this.overT = 1.6; G.audio.music(null); G.audio.play('victory'); return; } if (!G.stage.def.noHeal) G.hero.heal(1); this.cross(); }
  /** 纪录入账 */
  record(win) {
    const G = this.G, r = G.run, d = G.save.data, len = G.sword.peak, depth = r.depth + (win ? 1 : 0); this.bank();
    const res = { win, run: r, len, depth, newLen: len > d.best.len && d.totals.runs > 1, newDepth: depth > d.best.depth && d.totals.runs > 1, bonus: 15 * r.depth * (r.depth + 1) + (win ? 200 + 60 * r.press : 0), pressUp: false };
    d.coins += res.bonus; d.best = { depth: Math.max(d.best.depth, depth), len: Math.max(d.best.len, len), lv: Math.max(d.best.lv, rankOf(r.best.n) + 1), press: win ? Math.max(d.best.press, r.press) : d.best.press, time: win ? Math.min(d.best.time || 1e9, r.time) : d.best.time };
    d.totals.kills += Math.floor(r.kills); d.totals.skewers += r.skewers; d.totals.maxLen = Math.max(d.totals.maxLen, len); d.totals.maxFinisher = Math.max(d.totals.maxFinisher, r.finisher);
    if (win) { d.totals.wins++; d.stages.s5 = { ...(d.stages.s5 ?? {}), cleared: true }; if (r.press >= d.press && d.press < MAX_PRESS) { d.press++; d.pressNow = d.press; res.pressUp = true; } } return res;
  }
  finish(win) {
    const G = this.G, d = G.save.data; G.kept.clear(); const res = this.record(win); res.seats = G.crew.seats.filter(Boolean).map((s) => ({ ...s })); res.almost = win ? [] : this.almost(); res.land = STAGES[G.stage.i];
    if (!win) { const top = res.seats.reduce((m, s) => (!m || s.n > m.n ? s : m), null); d.carry = top && this.carried(top); } // 不选也默认带走最多的那种
    G.save.write(); this.result = res; this.setState(win ? 'result' : 'dead'); G.ui.hud(false); G.ui.show(win ? 'result' : 'dead', res);
  }
  /** 带去下一把的：抱成巨的以上留两只，其余一只 */
  carried(s) { return { k: s.k, id: s.id, n: s.n >= 9 ? 2 : 1 }; }
  /** "差一步"：只说真的，最多两条，从最馋人的排起 */
  almost() {
    const G = this.G, D = G.director, out = [], r = G.run; if (D.boss && D.boss.frac < 0.5) out.push([9, `${D.boss.name}只剩 ${Math.max(1, Math.floor(D.boss.frac * 100))}% 的血`]);
    for (const s of G.crew.seats) if (s && s.n < KING) { const up = SIZE.find((v) => v > s.n), need = up - s.n; if (need <= (up === KING ? 6 : 2)) out.push([up === KING ? 8 : need > 1 ? up / 9 : up === 9 ? 6 : 3, `再串 ${need} 只${ENEMIES[s.id].name}，就抱成${RANK[SIZE.indexOf(up)]}的`]); }
    if (r.miss?.at === r.depth) out.push([5, `剑再长 ${Math.max(0.1, r.miss.d).toFixed(1)} 米，${r.miss.name}就是你的`]);
    const best = G.save.data.best.len; if (best > G.sword.peak && best - G.sword.peak < 3) out.push([6, `离你的最长纪录只差 ${Math.max(0.1, best - G.sword.peak).toFixed(1)} 米`]);
    return out.sort((a, b) => b[0] - a[0]).slice(0, 2).map((q) => q[1]);
  }

  // ———————————— 局外 ————————————
  buySword(id) { const G = this.G, s = SWORDS[id], d = G.save.data; if (d.swords.includes(id)) return this.equip(id); if (d.coins < s.price || !canBuy(s, d)) { G.audio.play('deny'); return false; } d.coins -= s.price; d.swords.push(id); G.audio.play('forge'); return this.equip(id); }
  equip(id) { const G = this.G; G.save.data.sword = id; G.save.write(); G.sword.setSkin(id); this.refreshStats(); G.audio.play('pick'); return true; }
  setPress(n) { const d = this.G.save.data; d.pressNow = clamp(n, 0, d.press); this.G.save.write(); }

  // ———————————— 主循环 ————————————
  frame(real) {
    const G = this.G, inp = G.input; inp.update();
    if (inp.pressed('pause') && !G.ui.showView.wiping) { if (this.state === 'play' || this.state === 'pick') this.pause(); else if (this.state === 'pause') this.resume(); }
    const st = this.state;
    if (st === 'play') {
      G.hero.takeAim(); if (inp.pressed('dash')) G.hero.tryDash(); if (inp.pressed('auto')) { inp.auto = !inp.auto; G.ui.toast(inp.auto ? '自动挥剑：开' : '自动挥剑：关'); }
      const go = inp.auto && (G.enemies.autoAim(G.hero, G.sword.reach - 2.6) || this.propAhead()); if (go && !inp.attack) { if (inp.mode === 'mouse') inp.aim = null; G.hero.takeAim(); } // 自动挥剑朝敌人，不朝光标
      if (inp.attack || go || inp.pressed('attack')) G.sword.tryAttack();
    }
    let dt = 0; if (st === 'pick') { G.time.step(real); G.pick.frame(real); } else if (LIVE.has(st)) { dt = G.time.step(real); this.sim(dt, real); } else G.time.real += real;
    if (st === 'play') G.run.time += dt; if ((st === 'over' || st === 'win') && (this.overT -= real) <= 0) this.finish(st === 'win');
    inp.flush(); this.draw(st === 'pick' ? real : dt, real);
  }
  /** 走路时前面挡着砍得动的东西：顺手砍了 */
  propAhead() { const G = this.G, h = G.hero, m = G.input.move; if (!m.x && !m.z) return false; const x = h.x + m.x * 2.2, z = h.z + m.z * 2.2; for (const p of G.world.near(x, z, 1.5)) if (G.sword.tier >= p.def.tier && Math.hypot(p.x - x, p.z - z) < p.r + 1.6) return true; return false; }
  sim(dt, real) {
    const G = this.G; if (!G.ferry.step(real)) G.hero.update(dt); G.sword.update(dt); G.crew.update(dt); if (this.idle) { if (G.input.move.x || G.input.move.z) this.moved = true; else if (G.run.time < 12) for (const e of G.enemies.list) e.cd = Math.max(e.cd, 0.7); } G.enemies.update(dt); if (this.state === 'play') G.director.update(dt);
    G.shots.update(dt); G.pickups.update(dt); G.moves.update(dt); G.finisher.update(dt, real); G.world.update(dt); G.splits.update(dt);
  }
  draw(dt, real) {
    const G = this.G; G.arch.begin(); G.ferry.render(); G.enemies.render(); G.crew.render(); G.pick.render(); G.shots.render(); G.pickups.render(); G.moves.render(); G.arch.mark(); G.debris.update(dt); G.arch.end();
    G.fx.update(dt); G.view.update(real); G.fx.texts.draw(dt); G.ui.update(real); G.audio.setIntensity(clamp01((G.sword.len - 2) / 24));
  }
}
