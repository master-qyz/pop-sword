// 音频总管：WebAudio 上下文、混音总线、音效调度（限流 / 排队 / 复音 / 声像 / 波形缓存）、音乐切换与压低。
// 声音本身见 sfx.js（音效合成）与 music.js（乐器与曲谱）。没有 WebAudio 或被浏览器拦下时全部静默降级，绝不抛错。
import { RNG, clamp, clamp01 } from './util.js';
import { SFX, lengthOf, prime, resolve, synth } from './sfx.js';
import { Bank, Player, SONGS } from './music.js';

const MAX = 40;              // 同时发声上限
const LOAD = 260;            // 同时在响的现算声源上限
const AHEAD = 0.16;          // 音乐前瞻秒数：大于一次掉帧，小于能察觉的延迟
const CALM_AHEAD = 0.9;      // 菜单、渡口、倒下时排得更远：接下来随时要载入新岛，主线程一卡大半秒，曲子不能跟着断
const HOME = 'meadow';       // 每一局第一座岛的曲子：倒下以后就开始低声哼它
const vol = (v) => clamp01(v ?? 1) ** 1.5; // 滑杆 → 增益，低段更细腻
// 各种场合下音乐的 [音量, 低通 Hz]
const MOOD = { pause: [0.38, 650], warn: [0.2, 700], finisher: [0.2, 480], hold: [0, 300], dead: [0.75, 850], result: [0.7, 5000] };

/** 混音总线：音乐与音效 → 胶水压缩 → 限幅 → 软削波。返回各输入节点；离线渲染测试也用它 */
export function mixer(ctx, dest = ctx.destination) {
  const g = (v, to) => { const n = ctx.createGain(); n.gain.value = v; if (to) n.connect(to); return n; };
  const clip = ctx.createWaveShaper(), curve = new Float32Array(2049);
  for (let i = 0; i < 2049; i++) { const x = (i / 1024 - 1) * 1.5, a = Math.abs(x); curve[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.26 * Math.tanh((a - 0.7) / 0.26)); } // 0.7 以下完全线性，最高 0.96
  clip.curve = curve; clip.connect(dest);
  const comp = (th, ratio, atk, rel, knee) => { const c = ctx.createDynamicsCompressor(); c.threshold.value = th; c.ratio.value = ratio; c.attack.value = atk; c.release.value = rel; c.knee.value = knee; return c; };
  const pre = g(1 / 1.5, clip), limit = comp(-5, 20, 0.001, 0.07, 2); limit.connect(pre);
  const trim = g(0.72, limit), glue = comp(-15, 3, 0.006, 0.16, 10); glue.connect(trim);
  const sfx = g(1, glue), music = g(1, glue);
  // 混响：自制 1.5 秒的明亮小厅
  const rev = ctx.createConvolver(), n = (ctx.sampleRate * 1.5) | 0, ir = ctx.createBuffer(2, n, ctx.sampleRate); let s = 3;
  for (let ch = 0; ch < 2; ch++) { const x = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < n; i++) { const p = i / n; s = Math.imul(s, 1664525) + 1013904223 | 0; lp += ((s >>> 0) / 2147483648 - 1 - lp) * (0.75 - 0.6 * p); x[i] = lp * (1 - p) ** 1.5 * Math.exp(-4.2 * p) * Math.min(1, i / 300); } }
  rev.buffer = ir;
  const revS = g(1, rev), revM = g(1, rev), ret = g(0.8, glue); rev.connect(ret); // 音效与音乐各有发送口，共用一个混响
  return { sfx, music, revS, revM };
}

export class AudioSys {
  constructor(G) {
    this.G = G; this.ctx = null; this.dead = false; this.want = null; this.x = 0; this.paused = false; this.mood = null; this.alert = false;
    this.lanes = {}; this.voices = []; this.cache = new Map(); this.jobs = []; this.rendering = false;
    this.players = []; this.cur = null; this.pending = null; this.chain = -1; this.runs = {};
    this.held = []; this.clearT = 0; this.low = false; this.hype = 0; this.rush = false; this.callT = 0; this.pair = 0; this.pairT = 0;
    const on = (e, f) => G.bus.on(e, f);
    // —— 连斩滑奏：每次出招从最低音重新爬 ——
    for (const e of ['swing', 'thrust', 'ult']) on(e, () => { this.chain = -1; });
    // —— 局势 → 音乐 ——
    on('state', ({ state, prev }) => {
      if (state !== 'pause') this.paused = false;
      this.mood = { result: 'result', finisher: 'finisher', over: 'dead', dead: 'dead' }[state] ?? (this.alert && (state === 'play' || state === 'pause') ? 'warn' : null); this.duckNow(); // 预警期间暂停，回来继续屏息
      if (prev === 'finisher') this.drone?.kill();
      if (state === 'result' && !this.want) this.music('title');               // 结算时别太冷清
      if (state === 'cross') { this.music('ferry', 1.5); for (const q of G.game.isles ?? []) this.bank?.prepare(q.omen === 'dusk' ? 'night' : q.def.music, false); } // 三座岛的曲子先备着，选哪座都接得上
    });
    // 吸的这口气有多长，看新曲子的第一拍什么时候到
    on('stageStart', () => { this.alert = false; this.mood = null; this.duckNow(); this.held.length = 0; this.hype = 0; const c = this.ctx, p = this.cur; if (c) this.play('ashore', { dur: (this.pending?.at ?? p?.grid(c.currentTime + 0.45, p.beat) ?? c.currentTime + 0.5) - c.currentTime }); });
    on('bossWarn', () => { this.alert = true; this.mood = 'warn'; this.duckNow(); this.bank?.prepare(this.bossSong(), false); });
    on('boss', () => { this.alert = false; this.mood = null; this.music(this.bossSong(), 0.15); this.duckNow(); });
    on('finisher', ({ phase }) => {
      if (phase === 'start') { this.mood = 'finisher'; this.duckNow(); this.bank?.prepare('ferry', false); }
      else if (phase === 'mash') this.startDrone();
      else if (phase === 'hold') { this.mood = 'hold'; this.duckNow(0.02); this.drone?.kill(); this.hush(0.06); }
      else if (phase === 'impact') this.music(null, 0.05);
    });
    // —— 核心没有主动播放、但值得有声音的时刻 ——
    on('ultReady', () => this.play('ultReady')); on('multikill', (n) => this.play('multikill', { n })); on('landmark', (p) => this.play('landmark', { x: p?.x }));
    on('tier', (e) => { if (G.game?.state === 'play' && !(e.first && !e.down)) this.play(e.down ? 'tierDown' : 'tierBack'); });
    on('beadlost', () => { this.held = this.held.filter(([n]) => n !== 'tierDown'); }); // 同一下挨打，掉怪那声已经够疼了
    on('beadfull', () => this.play('full')); on('foe', () => this.play('foe')); on('foeDown', () => this.play('foeDown'));
    on('heat', (n) => { const p = this.cur; this.play('heat', { n, beat: p && p.dt * p.beat, at: p?.grid(this.ctx.currentTime, p.beat) }); }); // 鼓点踩在曲子的拍上
    on('merge', ({ bead, first }) => { this.hype = Math.max(this.hype, [0, 0, 0.1, 0.26, 0.6][bead.lv]); if (first) this.play('dex'); this.foresee(); });
    on('skewer', () => this.foresee());
    globalThis.document?.addEventListener?.('visibilitychange', () => this.visible(!document.hidden));
  }

  // ———————————— 生命周期 ————————————
  /** 任何用户手势都会调用；首次创建上下文，之后只负责唤醒 */
  unlock() {
    if (this.dead) return;
    if (!this.ctx) {
      if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return; // 触屏 pointerdown 还不算手势，等 touchend
      try { this.build(); } catch (e) { this.dead = true; this.ctx = null; return; }
    }
    if (this.ctx.state !== 'running' && !document.hidden) this.ctx.resume?.()?.catch?.(() => {});
  }
  build() {
    const C = globalThis.AudioContext ?? globalThis.webkitAudioContext; if (!C) throw new Error('no WebAudio');
    const c = this.ctx = new C({ latencyHint: 'interactive' }), M = this.mix = mixer(c), g = (to) => { const n = c.createGain(); n.connect(to); return n; };
    // 音乐：曲子 → 低通(闷化) → 压低 → 瞬时避让 → 音量 → 总线；混响发送走同样的增益
    this.mVol = g(M.music); this.mHit = g(this.mVol); this.mDuck = g(this.mHit); this.mLP = c.createBiquadFilter(); this.mLP.type = 'lowpass'; this.mLP.frequency.value = 19000; this.mLP.Q.value = 0.3; this.mLP.connect(this.mDuck);
    this.mWetVol = g(M.revM); this.mWet = g(this.mWetVol);
    this.sVol = g(M.sfx); this.sWet = g(M.revS); this.sHit = g(this.sVol); // 要紧的声音直通 sVol，其余走 sHit，需要时让一让
    this.bank = new Bank(c, true); this.setVolumes(true); this.duckNow(0.01);
    if (this.want) this.pending = { name: this.want, at: 0 }, this.bank.prepare(this.want);
    this.timer = setInterval(() => { try { this.tick(); } catch { /* 音频出错绝不影响游戏 */ } }, 25);
  }
  visible(on) { const c = this.ctx; if (!c) return; try { (on ? c.resume() : c.suspend())?.catch?.(() => {}); } catch { /* 忽略 */ } }
  setVolumes(now) {
    if (!this.ctx) return; const s = this.G.save.data.settings, t = this.ctx.currentTime, set = (n, v) => (now ? (n.gain.value = v) : n.gain.setTargetAtTime(v, t, 0.03));
    this.mv = vol(s.music); this.sv = vol(s.sfx); set(this.mVol, this.mv); set(this.mWetVol, this.mv); set(this.sVol, this.sv); set(this.sWet, this.sv);
  }

  // ———————————— 音效 ————————————
  play(name, o) {
    const c = this.ctx; if (!c || c.state !== 'running' || !(this.sv > 0)) return;
    try { const id = resolve(String(name)); if (SFX[id].room) this.held.push([id, o ?? {}]); else this.fire(id, o ?? {}, o?.at); } catch (e) { if (!this.warned) { this.warned = true; console.debug('音效异常', name, e); } }
  }
  /** 礼花类（奇招、升阶、进图鉴……）攒到帧末再放：让合体先响，彼此错开，都踩着曲子的十六分格子。要紧的先放，等太久就对不上画面了，不放 */
  flush(now) {
    for (const [name, o] of this.held.splice(0).sort((a, b) => SFX[b[0]].pr - SFX[a[0]].pr)) { let t = Math.max(now, this.clearT); if (t > now + 2.2) continue; if (this.cur) t = Math.min(this.cur.grid(t), t + 0.2); this.clearT = t + SFX[name].room; this.fire(name, o, t); }
  }
  fire(name, o, at = 0) {
    const c = this.ctx, d = SFX[name], now = Math.max(c.currentTime, at), L = (this.lanes[name] ??= { next: 0 });
    const S = SONGS[this.cur?.name ?? this.want] ?? SONGS.title, q = { ...o, pitch: 1, root: (this.cur?.key ?? S.key) % 12, scale: S.scale }, pitch = clamp(o.pitch ?? 1, 0.4, 2.5);
    // —— 音阶位置：斩击按同一招递增；拾取类在短时间内连续触发就往上爬 ——
    if (name === 'slice' || name === 'hit') { this.chain = Math.max(this.chain + 1, o.n ?? 0); q.n = this.chain; if (q.n > 22) q.n = 18 - [0, 7, 6, 7][q.n % 4]; }
    else if (name === 'parry' || name === 'xp' || name === 'coin' || name === 'shard') { const r = (this.runs[name] ??= { t: -9, n: 0 }); r.n = now - r.t < 0.5 ? r.n + 1 : 0; r.t = now; q.n = name === 'xp' && r.n > 14 ? 14 - (r.n % 5) : r.n; }
    // —— 限流：同名太密就往后错开排队，错不开就丢 ——
    const t = Math.max(now, L.next); if (t - now > (d.lag ?? 0)) return; L.next = t + d.gap;
    // —— 复音：同名超限、总数超限时让位给更重要/更新的 ——
    // 高频音效离线渲成波形反复用（1 个声源代替十几个节点），没渲好之前现场合成；现算的声源已经太多时，次要的就不凑热闹了
    const key = d.key && name + '|' + d.key(q), hit = key && this.cache.get(key);
    this.sweep(c.currentTime); const V = this.voices; let all = 0, load = 0, same = 0, old = null, low = null;
    for (const v of V) { if (v.dying) continue; all++; load += v.srcs.length; if (v.name === name && (same++, !old)) old = v; if (!low || v.pr < low.pr) low = v; }
    if (load > LOAD && !hit && d.pr < 3 && !d.room) return;
    if (same >= d.poly) this.release(old, now); else if (all >= MAX) { if (low.pr > d.pr) return; this.release(low, now); }
    // —— 相对主角的声像与距离 ——
    let pan = 0, amp = d.v * (o.vol !== undefined && name !== 'thud' ? o.vol : 1) / Math.sqrt(1 + 0.25 * same); // 叠得越多每个越轻，连斩不炸耳
    if (o.x !== undefined && this.G.hero) { const w = Math.max(16, (this.G.sword?.shown ?? 0) * 1.1), dx = o.x - this.G.hero.x; pan = clamp(dx / w, -1, 1) * 0.6; amp *= 1 / (1 + (dx / (w * 1.7)) ** 2); }
    if (d.choke) for (const v of V) if (v.name === d.choke) this.release(v, t);
    if (name === 'merge') this.clearT = Math.max(this.clearT, t + [0.24, 0.44, 1.15][clamp(o.lv ?? 2, 2, 4) - 2]);
    const out = c.createGain(), v = { name, pr: d.pr, out, nodes: [out], srcs: null, end: 0 }; out.gain.value = amp;
    let tail = out; if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; out.connect(p); v.nodes.push(tail = p); }
    tail.connect(d.pr > 2 ? this.sVol : this.sHit); if (d.rev) { const s = c.createGain(); s.gain.value = d.rev; tail.connect(s).connect(this.sWet); v.nodes.push(s); }
    if (hit) { const s = c.createBufferSource(); s.buffer = hit; s.playbackRate.value = pitch * (d.tuned ? 1 : 0.97 + Math.random() * 0.06); s.connect(out); s.start(t); v.srcs = [s]; v.end = t + hit.duration / s.playbackRate.value; }
    else { const k = synth(c, out, name, t, pitch === 1 ? q : { ...q, pitch }); v.srcs = k.srcs; v.end = k.end; if (key && hit === undefined) { this.cache.set(key, null); this.jobs.push([key, name, q]); } }
    V.push(v);
    if (d.duck) { const [m, sec, s] = typeof d.duck === 'function' ? d.duck(q) : d.duck; this.dodge(this.mHit, m, sec, t); if (s) this.dodge(this.sHit, s, Math.min(sec, 0.9), t); }
  }
  /** 掐掉一个声音（10 毫秒淡出防爆音） */
  release(v, now) { if (v.dying) return; v.dying = true; v.name = ''; v.pr = -1; v.out.gain.setTargetAtTime(0, now, 0.006); for (const s of v.srcs) try { s.stop(now + 0.04); } catch { /* 已停 */ } v.end = Math.min(v.end, now + 0.04); }
  hush(sec) { const c = this.ctx; if (!c) return; const t = c.currentTime; for (const v of this.voices) if (v.name !== 'finisherHold' && !v.dying) { v.out.gain.setTargetAtTime(0, t, sec / 3); v.end = Math.min(v.end, t + sec * 2); for (const s of v.srcs) try { s.stop(v.end); } catch { /* 已停 */ } } }
  sweep(now) { const V = this.voices; let j = 0; for (let i = 0; i < V.length; i++) { const v = V[i]; if (v.end < now - 0.03) { for (const s of v.srcs) s.disconnect(); for (const n of v.nodes) n.disconnect(); } else V[j++] = v; } V.length = j; }
  /** 离线渲染排队中的音效波形，一次一个 */
  bake() {
    if (this.rendering || !this.jobs.length) return;
    const [key, name, q] = this.jobs.shift(), O = globalThis.OfflineAudioContext ?? globalThis.webkitOfflineAudioContext, sr = this.ctx.sampleRate; this.rendering = true;
    const done = (b) => { this.rendering = false; if (b) { this.cache.set(key, b); if (this.cache.size > 260) for (const k of this.cache.keys()) { if (this.cache.size <= 200) break; this.cache.delete(k); } } };
    try {
      const seed = Math.random() * 1e9, dice = () => { const r = new RNG(seed); return () => r.next(); }; // 量时长与正式渲染用同一串随机数
      const oc = new O(1, Math.ceil(lengthOf(name, q, dice(), sr) * sr), sr); synth(oc, oc.destination, name, 0, q, dice()); oc.startRendering().then(done, () => done(null));
    } catch { done(null); }
  }
  /** 提前把一个音效渲成波形 */
  put(name, o) {
    const S = SONGS[this.want]; if (!S || !this.ctx) return;
    const q = { root: (S.key + (this.rush && this.cur ? this.cur.upTo : 0)) % 12, scale: S.scale, ...o }, key = name + '|' + SFX[name].key(q); if (!this.cache.has(key)) { this.cache.set(key, null); this.jobs.push([key, name, q]); }
  }
  /** 换曲后按新调预热最常用的音效 */
  warm() {
    for (let i = 0; i < 4; i++) for (let n = 1; n < 4; n++) this.put('skewer', { lv: 1, n });
    this.put('squeeze', { lv: 1 }); for (let c = 1; c < 3; c++) this.put('merge', { lv: 2, chain: c });
    for (let n = 0; n <= 14; n++) { this.put('slice', { n }); if (n < 11) this.put('hit', { n }); this.put('slice', { n, tip: true }); }
    for (let i = 0; i <= 5; i++) this.put('swing', { len: 2 * 2 ** (i * 4.4 / 9) });
  }
  /** 剑上已经凑了一对大的：下一声合体有上百个音头，趁现在渲好，到时一帧也不卡 */
  foresee() { const B = this.G.beads; if (B) for (const b of B.list) if (b.lv > 1 && b.lv < 4 && B.kin(b) >= 2) { this.put('squeeze', { lv: b.lv }); for (let c = 1; c < 3; c++) this.put('merge', { lv: b.lv + 1, chain: c }); } }

  // ———————————— 音乐 ————————————
  bossSong() { return this.G.stage?.def.boss === 'demonking' ? 'final' : 'boss'; }
  /** 切曲；null 淡出。gap 为新曲进来前的留白 */
  music(track, gap = 0.5) {
    const G = this.G, d = G.stage?.def, st = G.game?.state; if (track == null && st === 'over') return this.fall(); // 倒下不断气
    const name = track == null ? null : d?.omen?.dusk && track === d.music && st === 'play' ? 'night' : Object.hasOwn(SONGS, track) ? track : HOME;
    if (name === this.want && !this.low) return; this.want = name; this.rush = false; const again = this.low && name === HOME; this.low = false; if (!this.ctx) return;
    let t = this.ctx.currentTime, at = t + gap; if (again && this.cur) t = at = this.cur.grid(t + 0.45, 2); // 重开：低声哼着的那遍停在拍点上，新的一遍正好从这一拍起
    if (this.cur) { this.cur.stop(t, name ? 0.5 : gap < 0.1 ? 0.12 : 1.4); this.cur = null; }
    this.pending = null; if (name) { this.pending = { name, at }; this.bank.prepare(name); if (name !== 'title' && name !== 'ferry') this.warm(); }
  }
  /** 倒下：曲子先泄了气往下塌，再闷闷地哼起下一局的第一首，只剩旋律和心跳，等你选完那颗 */
  fall() {
    this.want = HOME; this.low = true; this.rush = false; if (!this.ctx) return; const t = this.ctx.currentTime;
    this.cur?.wilt(t); this.cur = null; this.pending = { name: HOME, at: t + 1.3, calm: true, k: 0.84 }; this.bank.prepare(HOME); this.warm();
  }
  /** 剑长折算的强度（0..1），game.js 每帧给。只是 read 的一味料 */
  setIntensity(v) { this.x = clamp01(v || 0); }
  /**
   * 局势 → 音乐，每 25 毫秒看一眼。
   * 猎：讨伐分、凶度、剑长一起往上加层，凶一档就快一点；刚合出大的，热闹一阵再落回来。
   * Boss：打掉的血越多层越满；剩三分之一时在下一小节升一个全音、砸一记镲、提速。
   */
  read(now, p) {
    const G = this.G, D = G.director, st = G.game?.state, hunting = (st === 'play' || st === 'pause') && D?.def && !p.calm; this.hype = Math.max(0, this.hype - 0.0018);
    if (!hunting) return p.level(p.calm ? 0 : this.x, now, false, { beat: p.calm ? 0.6 : 0 });
    let x; const boss = D.phase === 'boss' && D.boss;
    if (boss) { const f = D.boss.frac ?? 1; x = 0.34 + 0.6 * (1 - f); if (!this.rush && f < 0.34 && this.cur.name === this.bossSong()) { this.rush = true; p.stab = true; p.upTo = 2; p.kTo = 1.07; this.warm(); } else if (this.rush && f > 0.5) { this.rush = false; p.upTo = 0; p.kTo = 1; } }
    else { x = 0.03 + 0.05 * D.def.depth + 0.42 * D.progress + 0.09 * D.heat + 0.15 * this.x; p.kTo = 1 + 0.012 * Math.min(D.heat, 5); }
    p.level(x + this.hype, now, false, { sus: this.brink(now), beat: G.hero.hp === 1 ? 0.9 : 0 }); // 只剩一颗心，听得见心跳
  }
  /** 悬念 0..1：准星正压着能合的那只（越大越悬）、地上还躺着你的断尖。刚凑出一对大的时悬几秒就收，一直悬着就不悬了 */
  brink(now) {
    const G = this.G, B = G.beads; if (!B?.list || G.game.state !== 'play') return 0; if (B.merging) return 1;
    let pair = 0; for (const b of B.list) if (b.lv > 1 && b.lv < 4 && B.kin(b) === 2) pair = Math.max(pair, b.lv);
    if (pair > this.pair) this.pairT = now + 5; this.pair = pair;
    return B.look?.ripe && B.look.want === 'merge' ? ((B.look.t?.lv ?? 1) > 1 ? 1 : 0.6) : now < this.pairT ? 0.35 * pair - 0.05 : B.drops.some((d) => d.bead && !d.home) ? 0.5 : 0;
  }
  /** 发光的那几只还没人串：最近的一只隔两三秒叫你一声 */
  lure(now) {
    const G = this.G, h = G.hero; if (now < this.callT || G.game?.state !== 'play') return; this.callT = now + 2.8; let best = null, bd = 1e9;
    for (const e of G.director?.souls ?? []) if (e.alive && !e.soul?.flee) { const d = Math.hypot(e.x - h.x, e.z - h.z); if (d < bd) { bd = d; best = e; } }
    if (best) this.play('soulcall', { x: best.x });
  }
  duck(on) { this.paused = !!on; this.duckNow(); }
  duckNow(tc = 0.12) {
    const c = this.ctx; if (!c) return; const [v, f] = this.paused ? MOOD.pause : MOOD[this.mood] ?? [1, 19000], t = c.currentTime;
    this.mDuck.gain.setTargetAtTime(v, t, tc); this.mWet.gain.setTargetAtTime(v, t, tc); this.mLP.frequency.setTargetAtTime(f, t, tc);
  }
  /** 重击瞬间让位：把 n（音乐或次要音效的总线）压低 amt，sec 秒内弹回。更狠的一下可以盖过正在弹回的 */
  dodge(n, amt, sec, t) { if (t < (n.busy ?? 0) && amt <= n.amt) return; n.busy = t + sec * 0.6; n.amt = amt; const g = n.gain; g.cancelScheduledValues(t); g.setTargetAtTime(1 - amt, t, 0.012); g.setTargetAtTime(1, t + sec * 0.35, sec * 0.3); }

  /** 每 25 毫秒一次：排音符、回收节点、合成采样与波形 */
  tick() {
    const c = this.ctx; if (c.state !== 'running') return; const now = c.currentTime;
    this.sweep(now); this.flush(now); this.lure(now); this.drone?.update(now);
    for (let i = this.players.length - 1; i >= 0; i--) { const p = this.players[i]; p.sweep(now); if (p.done && now > p.dieAt) { p.dispose(); this.players.splice(i, 1); } }
    const w = this.pending;
    if (w && this.mv > 0) {
      this.bank.work(7);
      if (now >= w.at - 0.12 && this.bank.ready(w.name)) { this.pending = null; const p = this.cur = new Player(c, this.bank, w.name, this.mLP, this.mWet, Math.max(now + 0.05, w.at), w); p.level(0, now, true); this.players.push(p); }
      return;
    }
    const p = this.cur;
    if (p) {
      this.read(now, p); const st = this.G.game?.state, till = now + (st === 'play' || st === 'finisher' ? AHEAD : CALM_AHEAD);
      if (this.mv > 0) p.advance(till, now); else p.skip(till); // 音乐关掉时只走拍子不出声
    }
    if (!prime(c)) return;
    if (this.jobs.length) this.bake(); else if (this.bank.q.length) this.bank.work(3);
  }

  // ———————————— 终结斩蓄力的持续嗡鸣：音高跟着剑长走 ————————————
  startDrone() {
    const c = this.ctx; if (!c || c.state !== 'running') return; this.drone?.kill();
    const G = this.G, g = c.createGain(), f = c.createBiquadFilter(), os = [[1, 'sawtooth'], [1.006, 'sawtooth'], [0.5, 'square'], [1.498, 'sawtooth']].map(([r, type]) => { const o = c.createOscillator(); o.type = type; o.frequency.value = 55 * r; o.connect(f); o.start(); return [o, r]; });
    f.type = 'lowpass'; f.Q.value = 4; f.frequency.value = 180; g.gain.value = 0; f.connect(g).connect(this.sVol); const L0 = Math.max(3, G.finisher?.len ?? 10); let dead = false;
    this.drone = {
      update: (t) => { if (dead) return; if (!G.finisher?.on) return this.drone.kill(); const k = Math.log2(Math.max(1, G.finisher.len / L0)), hot = clamp01(k / 5); g.gain.setTargetAtTime(0.05 + 0.1 * hot, t, 0.08); f.frequency.setTargetAtTime(220 + 2600 * hot, t, 0.06); for (const [o, r] of os) o.frequency.setTargetAtTime(55 * r * 2 ** (Math.min(k, 7) * 0.42), t, 0.05); },
      kill: () => { if (dead) return; dead = true; const t = c.currentTime; g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, 0.015); os[0][0].onended = () => { for (const [o] of os) o.disconnect(); f.disconnect(); g.disconnect(); }; for (const [o] of os) o.stop(t + 0.12); this.drone = null; },
    };
  }
}
