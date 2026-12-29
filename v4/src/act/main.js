// 入口：把画面底子、勇者、怪、老大、界面装起来，管一局从头到尾的流程。
import * as THREE from 'three';
import { View } from '../view.js';
import { Archetypes } from '../engine/batch.js';
import { Debris } from '../engine/debris.js';
import { FX, SH } from '../engine/fx.js';
import { AudioSys } from '../engine/audio.js';
import { Bus, clamp, damp, rand, ease, smooth, pick } from '../engine/util.js';
import { defineAll, slabGeo, guardGeo, guardHead, fistGeo, rockGeo, woodGeo } from '../models.js';
import { merge, plate } from '../engine/geo.js';
import * as MK from '../engine/marks.js';
import { World, C } from './world.js';
import { ZONES, GROWN } from './level.js';
import { LEVELS, FULL } from './lv/index.js';
import { props } from './lv/props.js';
import { Hammer } from './lv/hammer.js';
import { Foes, KIND } from './foes.js';
import { Hero, metres, CD } from './hero.js';
import { Guard as Boss } from './boss.js';
import { Hud } from './hud.js';
import { Input } from './input.js';
import { Guard, Full } from './guard.js';
const { sin, cos, hypot, atan2, PI, min, max, abs } = Math, KEY = 'pop-sword-v4-act2', $ = (id) => document.getElementById(id), num = (v, d) => (Number.isFinite(v) ? v : d);
// ———— 存档：坏了就当没有 ————
const save = { data: { settings: { music: 0.7, sfx: 0.9 }, lv: {}, full: false, runs: 0 }, get d() { return this.data; }, put() { try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* 存不了就算了 */ } } };
try { const o = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (o && typeof o === 'object') { save.data.settings = { music: num(o.settings?.music, 0.7), sfx: num(o.settings?.sfx, 0.9) }; save.data.full = !!o.full; save.data.runs = num(o.runs, 0); for (const l of LEVELS) { const q = o.lv?.[l.id]; if (!q || !Number.isFinite(q.star)) continue; const b = {}; for (const k in q.best ?? {}) if (Number.isFinite(q.best[k])) b[k] = q.best[k]; save.data.lv[l.id] = { star: clamp(q.star | 0, 0, 3), best: b }; } } } catch { /* 坏档 */ }
const G = globalThis.G = { bus: new Bus(), save, t: 0, stage: { def: {} }, director: null, ui: { u: 16 }, boss: null, play: null, stat: {}, aimHit: false, hold(s) { this.hs = max(this.hs ?? 0, s); }, slow(k, s) { this.sk = k; this.st = max(this.st ?? 0, s); } };
const view = G.view = new View($('cv')); view.quality = 1; const fitAll = view.fit.bind(view); view.fit = () => {}; view.pad = { top: 0, low: 0 };
const A = G.arch = new Archetypes(view.scene); defineAll(A); A.define('slab', slabGeo, { max: 4, cut: 0xffd84a }); for (const [n, g] of [['guard', guardGeo], ['ghead', guardHead], ['gfist', fistGeo]]) A.define(n, g, { max: 6, cut: 0xffd84a }); for (let i = 0; i < 3; i++) A.define('rock' + i, () => rockGeo(i * 7 + 1), { max: 6, cut: 0xd8cce8 }); A.define('wood', woodGeo, { max: 6, cut: 0xffe0a8 });
const pts = (n, f) => Array.from({ length: n }, (_, i) => f(i)), star = (R, r) => pts(10, (i) => { const a = i / 10 * PI * 2, q = i & 1 ? r : R; return [sin(a) * q, cos(a) * q]; }), heart = pts(24, (i) => { const t = i / 24 * PI * 2; return [0.026 * 16 * sin(t) ** 3, 0.026 * (13 * cos(t) - 5 * cos(2 * t) - 2 * cos(3 * t) - cos(4 * t))]; });
A.define('dizzy', () => merge(pts(3, (i) => { const a = i / 3 * PI * 2; return { g: plate(star(0.2, 0.09), 0.07, 0.02), c: 0xffc52e, ct: 0xfff2a0, m: 'glow', p: [sin(a) * 0.52, 0, cos(a) * 0.52], r: [-0.5, a, 0], flat: true }; })), { max: 40, shadow: false });
props(A);
A.define('heart', () => merge([{ g: plate(heart, 0.22, 0.07), c: 0xff3f6e, ct: 0xff9ab4, m: 'glow', p: [0, 0.45, 0], flat: true }]), { max: 6 });
G.fx = new FX(G); G.debris = new Debris(G); G.audio = new AudioSys(G); G.hud = new Hud(G, $('hud')); G.world = new World(G); G.hero = new Hero(G); G.foes = new Foes(G); const H = G.hero, F = G.foes, W = G.world, hud = G.hud;
/** 画面底子（草、贴地碎屑）从这儿看局面 */
G.play = { isle: null, s: null, vm: F.L, H, B: H.B, swing: null, prev: null };
// 刺的那条道
const lane = new THREE.InstancedMesh(MK.laneGeo(), MK.laneMat(), 1); lane.frustumCulled = false; lane.renderOrder = 4; lane.setColorAt(0, new THREE.Color(0xffffff)); view.scene.add(lane); const LM = new THREE.Matrix4(), LQ = new THREE.Quaternion(), LP = new THREE.Vector3(), LS = new THREE.Vector3(), LY = new THREE.Vector3(0, 1, 0), LC = new THREE.Color();

const TIPS = { dizzy: '血条变金了，<b>刺</b>过去就能穿', hard: '血还多，刺不穿。先<b>斩</b>几下', cd: '<b>刺</b>还没好。砍中怪，好得更快', grow: '串够几只，剑就长一截，长了不缩', full: '剑串满了，<b>放大招</b>', ult: '剑上有带本事的，<b>放</b>出去试试', snap: '挨打会掉剑尖那只，晕着的时候刺回来', stuck: '拳头卡住了，<b>刺</b>上去', fist: '拳头到手，<b>放大招</b>砸回它脸上', order: '谁的单凑齐了谁就蹦起来，<b>放</b>出去上菜' };
const game = G.game = {
  state: 'title', lv: FULL, mode: null, quiet: true, zone: 0, wave: -1, next: 0, card: true, told: new Set(), seq: null, bossIn: false,
  // ———— 一局 ————
  begin(from = 0, lv = FULL) {
    this.lv = lv; this.mode?.leave?.(); this.mode = null; this.aid = null; this.fell = false; this.look = 0; H.board = false; H.wear(null); this.q = []; G.hs = G.st = 0; hud.mash(false); hud.tipT = 0.01;
    F.clear(); G.debris.clear?.(); G.fx.clear(); if (lv.mode) { this.mode = new lv.mode(G); this.mode.load(); } else W.load(from); document.documentElement.dataset.lv = lv.id; this.told = new Set(); G.stat = { time: 0, max: 0, stab: 0, cut: 0, ult: 0, ults: 0, skewer: 0, hurt: 0 }; H.reset(this.mode ? this.mode.grown ?? 0 : GROWN[from] ?? 0); this.zone = from; this.wave = -1; this.next = 0; this.bossIn = false; this.quiet = false; this.seq = null; this.done = new Set(); G.play.swing = null; this.put(); this.see(); this.state = 'play'; this.card = false; hud.shut(); hud.hearts(); hud.sword(); G.audio.duck(false); G.audio.music(this.mode?.song ?? 'meadow'); save.data.runs++; save.put(); this.cam(0, true); if (this.mode) this.mode.start?.(); else { if (from >= ZONES.length) this.meet(); if (lv.to === undefined) this.aid = new Hammer(G, from); view.mood('day', 0.01); }
  },
  play(id) { const l = LEVELS.find((q) => q.id === id && !q.soon); if (l) { G.full.again(); this.begin(l.from ?? 0, l); } },
  /** 选关。从标题进来后头照样动，打到一半进来就停着 */
  map() { this.over_ = this.state === 'win' || this.state === 'dead'; if (this.state !== 'title') { this.state = 'map'; this.card = true; G.inp.reset(); G.audio.duck(false); G.audio.music('title'); } hud.wasWin = this.over_; hud.map(LEVELS, save.data.lv, this.next_()?.id); },
  /** 该打哪关了：头一个还没过的 */
  next_(after) { const L = LEVELS.filter((l) => !l.soon); if (after) return L[L.findIndex((l) => l.id === after) + 1] ?? null; return L.find((l) => !save.data.lv[l.id]) ?? null; },
  /** 站到这一段的起点 */
  put() { if (this.mode) { this.mode.put(); H.ox = undefined; H.B.L = H.want; return; } const I = W.path; if (this.zone >= ZONES.length) { H.x = 0; H.z = W.arena.Z(W.arena.lv.h - 2); } else { H.x = 0; H.z = I.Z(ZONES[this.zone].rows[1]) + (this.zone ? C * 0.6 : 0); } H.ox = undefined; H.a = H.B.a = PI; H.B.L = H.want; },
  see() { const I = this.bossIn ? W.arena : W.path; G.play.isle = I; G.play.s = I?.s ?? null; G.play.vm = F.L; },
  toggle() { if (this.state === 'play') this.pause(); else if (this.state === 'pause') this.press('resume'); },
  pause(note = '') { if (this.state !== 'play') return; this.state = 'pause'; this.card = true; G.inp.reset(); G.audio.duck(true); hud.pause(note, save.data.settings); },
  away() { if (this.state === 'play') this.pause(); },
  press(a) {
    const s = save.data.settings; if (a === 'full') { G.full.toggle(); return; } if (a === 'pause') { this.toggle(); return; } if (a === 'start') { if (this.state !== 'title') return; G.full.again(); const z = new URLSearchParams(location.search).get('z'); if (z !== null) this.begin(num(+z, 0)); else if (!Object.keys(save.data.lv).length) this.play(LEVELS[0].id); else this.map(); return; }
    if (a === 'map') { this.map(); return; } if (a === 'home') { if (this.state === 'title') hud.title(save.data.lv, LEVELS); else hud.map(LEVELS, save.data.lv); return; } if (a.startsWith('lv:')) { this.play(a.slice(3)); return; } if (a === 'next') { const l = this.next_(this.lv.id); if (l) this.play(l.id); else this.map(); return; }
    if (a === 'resume') { this.state = 'play'; this.card = false; hud.shut(); G.audio.duck(false); G.full.again(); } else if (a === 'again') { G.full.again(); this.begin(this.lv.from ?? 0, this.lv); } else if (a === 'retry') this.retry(); else if (a === 'music' || a === 'sfx') { s[a] = s[a] ? 0 : a === 'music' ? 0.7 : 0.9; save.put(); G.audio.setVolumes(); hud.pause('', s); }
  },
  retry() { if (this.mode && !this.mode.retry) { this.begin(0, this.lv); return; } const g = H.grown; this.fell = false; this.look = 0; G.hs = G.st = 0; F.clear(); G.fx.clear(); if (G.boss && this.bossIn) G.boss.again(); H.reset(g); this.wave = -1; this.next = 0; this.mode?.retry(); this.put(); this.state = 'play'; this.card = false; this.quiet = false; this.seq = null; hud.shut(); hud.hearts(); hud.sword(); G.audio.duck(false); G.audio.music(this.mode?.song ?? (this.bossIn ? 'boss' : 'meadow')); this.cam(0, true); },
  fall() { if (this.fell) return; this.fell = true; H.B.tilt = 0; G.slow(0.25, 0.9); G.audio.play('death'); G.audio.play('snap'); H.sw = H.st = null; this.seq = (function* () { let t = 0; while (t < 1.1) { t += yield; H.lie = min(1, t * 2.4); } G.audio.duck(true); game.state = 'dead'; game.card = true; G.inp.reset(); hud.dead(game.mode?.dead); })(); },
  // ———— 提示：头一回碰上才说一句 ————
  tell(k) { if ((k === 'full' && this.zone < 3) || (k === 'dizzy' && !this.done?.has('skewer'))) return; if (this.told.has(k) || !TIPS[k] || this.mode?.mute?.has(k)) return; this.told.add(k); this.q ??= []; this.q.push(TIPS[k]); },
  did(k) { this.done?.add(k); },
  /** 底下那行"现在该干嘛"，只在头一段和关口出现 */
  goal() {
    if (this.quiet || this.state !== 'play' || H.co) return ''; const t = G.inp.mode === 'touch'; if (this.mode) return this.mode.goal?.(t) ?? ''; const w = this.wallNow(); if (this.zone === 0 && !this.done.has('skewer')) return F.L.some((f) => F.ripe(f)) ? (t ? '血条金了，点<b>刺</b>，一剑刺穿' : '血条金了，按空格<b>刺</b>穿它') : t ? '按住<b>斩</b>，先砍两下' : '按住左键<b>斩</b>，先砍两下'; if (this.bossIn && G.boss?.awake) return ''; if (w && !F.alive && H.m >= w.need) return '剑够长了，<b>斩</b>开它'; if (w && H.full && H.m < w.need) return '剑串满了，<b>放</b>出去，再接着串'; if (this.zone === 3 && F.L.some((f) => f.calm === 2)) return '排成一队了，对着<b>刺</b>过去'; if (this.zone === 4 && !W.gate.open && this.wave >= 1) return H.form === 'hammer' ? (H.pax.length ? '到石门跟前<b>斩</b>三下，或者<b>放</b>大招' : '到石门跟前<b>斩</b>三下，第三锤最重') : H.pax.length ? '到石门跟前<b>放大招</b>，轰开它' : '串上怪，拿去轰石门'; return '';
  },
  wallNow() { return W.walls.find((w) => !w.open && w.zone === this.zone); },
  /** 这会儿要对付的障碍，画块牌子 */
  target() {
    if (this.mode) return this.mode.target?.() ?? null;
    const w = this.wallNow(); if (w) { const m = H.m; return { x: 0, y: 2.6, z: w.z, k: m / w.need, html: m >= w.need ? '够长了，斩开' : `剑长 <b>${m.toFixed(1)}</b> / ${w.need} 米` }; }
    const g = W.gate; if (this.zone === 4 && !g.open && H.z < W.path.Z(ZONES[4].rows[1]) + 2) return { x: g.x, y: 3.6, z: g.z, k: g.hp / g.max, gate: true, html: H.form === 'hammer' ? '石门：拿大锤砸' : '石门：用大招轰' }; return null;
  },
  opened(w) { if (w.zone === this.zone) { this.zone++; this.wave = -1; this.next = 0.2; if (this.zone === this.lv.to) this.cheer(); } },
  /** 过关了：怪一起化掉，剑举起来亮个相，再出结算 */
  cheer() { if (this.quiet) return; this.quiet = true; hud.goal(''); F.rout(); H.sw = H.st = null; H.inv = 99; H.vx = H.vz = 0; G.slow(0.35, 0.5); G.audio.play('winbig'); view.zoomPunch(0.08); this.seq = (function* () { let t = 0; while (t < 0.35) t += yield; G.audio.play('hero_yay'); while (t < 1.7) { t += yield; H.a = damp(H.a, 0, 8, 0.016); H.B.a = H.a; H.B.tilt = damp(H.B.tilt, -1.15, 9, 0.016); H.y = abs(sin(t * 7)) * 0.7; if (Math.random() < 0.3) G.fx.stars(H.x + rand(-3, 3), 2, H.z + rand(-2, 2), 2, pick([0xffe27a, 0x8ff0ff, 0xff9a7a])); } H.B.tilt = 0; H.y = 0; game.won(); })(); },
  bump(x, z, n, r = 3) { const g = W.gate; if (g.open || this.zone < 4) return; if (hypot(g.x - x, g.z - z) < r + 2.4) W.hitGate(n); },
  spawn(w, R) { let n = 0; for (const k of ['boar', 'frog', 'fire', 'jelly']) for (let i = 0; i < (w[k] ?? 0); i++) { const p = W.spot(R, k === 'jelly' ? 3.6 : 6); F.add(k, p.x, p.z, { y: rand(8, 11) + n * 0.7, hard: R.hard, calm: w.calm && k === 'jelly' }); n++; } if (n > 4) G.audio.play('raise', { v: 0.5 }); },
  // ———— 每帧 ————
  update(dt) {
    if (this.seq) { const r = this.seq.next(dt); if (r.done) this.seq = null; } if (this.state !== 'play') return; if (!this.quiet) G.stat.time += dt; if (this.q?.length && hud.tipT <= 0 && !H.co) hud.say(this.q.shift(), 2.8); if (this.quiet) return; if (this.mode) { this.mode.update(dt); return; } this.aid?.update(dt);
    if (!this.bossIn && this.zone < ZONES.length) { const Z = ZONES[this.zone], R = W.zoneRect(this.zone); R.hard = Z.hard; F.max = Z.atk;
      if (this.wave < 0) { if (H.z < R.z1 + (this.zone ? 1.2 : 9)) { this.wave = 0; if (Z.line) { const n = Z.line, I = W.path; for (let i = 0; i < n; i++) F.add('jelly', 0, I.Z(Z.rows[1]) - 2.6 - i * 1.02, { y: 7 + i * 0.8, calm: 2, more: { hp: 4 } }); } else { this.next = 0; this.spawn(Z.waves[0], R); } } }
      else if (Z.line) { if (H.z < W.path.Z(Z.rows[0]) + 0.6) { this.zone++; this.wave = -1; } }
      else if (F.alive <= (Z.waves[this.wave]?.calm ? 1 : 3) && (this.next += dt) > 0.9) { const more = this.wave + 1 < Z.waves.length, w = this.wallNow(); if (more) { this.wave++; this.next = 0; this.spawn(Z.waves[this.wave], R); } else if (Z.gate ? !W.gate.open : w && H.m < w.need) { this.next = -0.4; this.spawn(Z.more[(this.extra = (this.extra ?? 0) + 1) % Z.more.length], R); } } }
    if (W.gate.open && !this.bossIn && H.z < W.arena.Z(W.arena.lv.h - 2) + 0.4) this.meet();
    for (const f of [...F.L]) if (f.d > 26 && f.z > H.z + 20 && f.st !== 'spawn') F.gone(f); if (this.bossIn && G.boss?.awake) { F.max = 2 + G.boss.phase; G.audio.setIntensity(1 - G.boss.hp / G.boss.max * 0.6); } else G.audio.setIntensity(clamp(F.alive / 14 + this.zone * 0.1, 0.1, 0.9));
  },
  haul() {
    this.quiet = true; this.zone = ZONES.length; hud.goal(''); W.build(); G.boss = new Boss(G, W.arena); H.inv = 9; view.mood('gold', 5); this.seq = (function* () { let t = 0; while (t < 0.7) t += yield; G.audio.play('haul'); G.audio.music('ferry'); t = 0; while (t < 1.7) { t += yield; W.haulTo(min(1, t / 1.7)); view.trauma = max(view.trauma, 0.16 * t); } W.docked(); G.slow(0.4, 0.2); t = 0; while (t < 0.7) t += yield; H.inv = 0.5; game.quiet = false; hud.say('往上走，门神在前面', 3); })();
  },
  meet() { this.bossIn = true; this.quiet = true; W.leave(); this.see(); G.boss ??= new Boss(G, W.arena); this.af = null; G.audio.music('boss'); this.seq = (function* () { let t = 0; game.look = 1; while (t < 0.5) t += yield; G.audio.play('boss_growl', { i: 3 }); view.shake(0.9); G.boss.recoil = 1; t = 0; while (t < 1) t += yield; game.look = 0; G.boss.awake = true; G.boss.wait = 0.8; G.boss.next = 'spit'; game.quiet = false; })(); },
  // ———— 最后一剑：跳起来，狂点，剑疯长，刃朝下劈到底 ————
  finish() {
    this.quiet = true; G.slow(0.2, 0.5); G.audio.play('boss_growl', { i: 3 }); hud.goal(''); const b = G.boss, B = H.B; H.sw = H.st = null; H.pax = []; hud.sword(); H.busy = true; H.y = max(0, H.y); H.extra = []; H.inv = 99; H.co = (function* () {
      let t = 0; while (t < 0.45) t += yield; const x0 = H.x, z0 = H.z, tx = b.X, tz = b.Z + 9.5; G.audio.play('hero_big'); G.audio.play('leap'); t = 0; game.look = 2; const taps = G.inp.taps; while (t < 0.6) { t += yield; const k = smooth(min(1, t / 0.6)); H.x = x0 + (tx - x0) * k; H.z = z0 + (tz - z0) * k; H.y = 5.2 * ease.outCubic(k); H.a = B.a = PI; B.tilt = -1.45 * k; B.roll = PI / 2 * k; }
      hud.mash(true); t = 0; let n = 0; const L0 = H.base; H.stretch = 0; while (t < 2.1) { const dt = yield; t += dt; const m = G.inp.taps - taps; if (m > n) { n = m; view.shake(0.18); H.blade.flash = 0.8; H.blade.pulse = 0; G.audio.play('blip', { n: min(16, n) }); G.audio.play('grow'); } H.stretch = min(14 - L0, t * 2.2 + n * 0.5); H.y = 5.2 + sin(t * 5) * 0.12; B.tilt = -1.45 + sin(t * 40) * 0.008 * t; for (let i = 0; i < 2; i++) G.fx.burst(H.x, H.y, H.z, { n: 1, colors: [0xffe27a, 0xffffff, 0x8ff0ff], r: 3, speed: [0.2, 1], up: [6, 16], size: [0.14, 0.3], life: [0.4, 0.7], shape: SH.streak, g: 0 }); view.trauma = max(view.trauma, 0.1 + t * 0.09); } hud.mash(false); G.stat.max = max(G.stat.max, metres(H.want)); G.audio.play('swing', { len: 20 }); G.audio.play('hero_swing'); t = 0; H.trail.clear(); H.trail.life = 0.5;
      while (t < 0.17) { const dt = yield; const a = B.tilt; t += dt; const k = min(1, t / 0.17), y0 = H.y; H.y = 5.2 * (1 - k * 0.92); B.tilt = -1.45 + 1.5 * ease.inQuad(k); for (let i = 1; i <= 4; i++) { const q = a + (B.tilt - a) * i / 4, y = y0 + (H.y - y0) * i / 4 + 0.8, r = (B.L + 0.4) * C; H.trail.glow = 0xffe27a; H.trail.add(H.x, y - sin(q) * 1.2, H.z - cos(q) * 1.2, H.x, max(0.1, y - sin(q) * r), H.z - cos(q) * r); } }
      G.hold(0.22); hud.flash(); view.shake(1); view.zoomPunch(0.16); G.fx.crash(b.X, b.Z, 0, 1, 3); b.shatter(); G.slow(0.22, 0.7); H.y = 0; t = 0; while (t < 0.5) t += yield; G.audio.play('winbig'); H.trail.life = 0.2; t = 0; while (t < 0.9) { t += yield; H.stretch = max(0, H.stretch - 0.4); B.tilt = damp(B.tilt, 0, 6, 0.016); B.roll = damp(B.roll, 0, 6, 0.016); } H.stretch = 0; B.tilt = B.roll = 0; G.audio.play('hero_yay'); t = 0; while (t < 0.6) t += yield; game.won();
    })();
  },
  won() {
    const S = G.stat, lv = this.lv, rows = lv.goals(S), n = rows.filter((q) => q[0]).length, o = save.data.lv[lv.id], best = { ...o?.best }, fresh = []; for (const [k, name, dir] of lv.recs) { const v = S[k] ?? 0; if (best[k] === undefined || (v - best[k]) * dir > 0) { if (best[k] !== undefined) fresh.push(name); best[k] = v; } } if (lv.id !== 'full') save.data.lv[lv.id] = { star: max(o?.star ?? 0, n), best }; save.put();
    this.state = 'win'; this.card = true; this.look = 0; G.inp.reset(); G.audio.music('title'); hud.win(lv, S, rows, fresh, !!this.next_(lv.id));
  },
  /** 打门神：镜头拉高钉住，整座场地连门神的头都框进来，人走到哪个角都看得见。屏幕转了、变了才重算 */
  arenaCam() {
    const w = innerWidth, h = innerHeight, t = G.inp.mode === 'touch', key = `${w} ${h} ${t} ${this.lv.id}`; if (this.ak === key && this.af) return this.af; const I = W.arena ?? W.path, b = G.boss ?? {}, ph = h > w * 1.2, keep = [view.want.clone(), view.wantD, view.box];
    view.pad = this.mode?.pad?.(ph, h, t) ?? (ph ? { top: 128, low: t ? 236 : 70 } : { top: h < 480 ? 44 : 88, low: h < 480 ? 12 : 26 }); fitAll(this.mode?.frame ?? { x0: I.X(1) - C * 0.4, x1: I.X(I.lv.w - 2) + C * 0.4, z0: b.Z, z1: I.Z(I.lv.h - 1) + C * 0.5, tall: [[b.X - 2.2, 6.4, b.Z - 1], [b.X + 2.2, 6.4, b.Z - 1]] });
    this.ak = key; this.af = { x: view.want.x, z: view.want.z, D: view.wantD }; view.want.copy(keep[0]); view.wantD = keep[1]; view.box = keep[2]; return this.af;
  },
  // ———— 镜头：跟着人，往剑尖和敌人那边让一点；剑越长退得越远 ————
  cam(dt, now) {
    const asp = max(0.35, innerWidth / max(1, innerHeight)), tan = Math.tan(PI / 12), long = H.len, need = 16 + long * 0.9, base = clamp(24.5 + long * 0.95, 26, 38); let D = max(base, min(need, 20) / (2 * tan * asp) * 0.92), x = H.x, z = H.z - 1.2, k = 6; if (asp < 1) z -= 1; const v = view; v.pitch = 1.06;
    if (this.mode) { const f = this.mode.cam ? this.mode.cam(asp, tan) : this.arenaCam(); x = f.x; z = f.z; D = f.D; k = f.k ?? 4.5; if (f.pitch) v.pitch = f.pitch; }
    else if (this.state === 'title') { const t = G.t * 0.1; x = sin(t) * 3; z = W.path.Z(33) + cos(t * 0.7) * 4; D = asp < 1 ? 74 : 46; k = 2; } else if (this.seq && !this.bossIn && this.quiet && G.boss) { x = 0; z = W.path.Z(1) - 6; D = max(46, 24 / (2 * tan * asp)); k = 3; }
    else if (this.bossIn && G.boss) { const f = this.arenaCam(); x = f.x; z = f.z; D = f.D; k = 4.5; if (this.look === 1) { z = z * 0.8 + (G.boss.Z + 3) * 0.2; D *= 0.86; } else if (this.look === 2) { D *= 1.12; z -= 1; } }
    else { const a = H.B.a, q = H.co ? 0.1 : 0.16; x += sin(a) * long * q; z += cos(a) * long * q; }
    if (H.co && !this.bossIn && !this.mode) D *= 1.08; v.k = k; v.want.set(x, 0, z); v.lead.x = v.lead.z = 0; v.wantD = D; if (now) { v.focus.copy(v.want); v.dist = D; } const hw = Math.ceil((v.dist * tan * asp + 4) / 4) * 4, hd = Math.ceil((v.dist * tan * 1.3 + 4) / 4) * 4, fx = v.focus.x, fz = v.focus.z; v.box = { x0: fx - min(hw, 16), x1: fx + min(hw, 16), z0: fz - hd, z1: fz + hd, tall: [[fx, this.bossIn || G.boss ? 7 : 4, fz]] }; if (this.mode?.box) v.box = this.mode.box();
  },
};
G.inp = new Input(G, $('cv')); hud.bind(G.inp); G.full = new Full(G); G.guard = new Guard(G);
W.load(0); H.z = W.path.Z(ZONES[0].rows[1]); game.see(); hud.hearts(); hud.sword(); hud.title(save.data.lv, LEVELS); for (let i = 0; i < 12; i++) { const p = W.spot({ x0: -12, x1: 12, z0: W.path.Z(24), z1: W.path.Z(42) }, 0); F.add(i % 5 === 1 ? 'boar' : i % 5 === 3 ? 'frog' : i === 9 ? 'fire' : 'jelly', p.x, p.z, { y: 0, st: 'go', calm: 1 }); } game.cam(0, true);
G.tick = (dt) => {
  const real = dt; if (game.state === 'map' && !game.card) game.state = 'pause'; let k = 1; if (G.hs > 0) { G.hs -= dt; k = 0.04; } else if (G.st > 0) { G.st -= dt; k = G.sk; } if (game.state === 'pause' || game.state === 'map') k = 0; const d = dt * k; G.t += d; const inp = G.inp; inp.update(); if (game.state !== 'play' || game.quiet) { if (game.state !== 'play' || game.look) { inp.x = inp.z = 0; } inp.slash = inp.stab = inp.ult = false; }
  A.begin(); if (k > 0) { game.update(d); if (game.state !== 'title') H.update(d, inp); F.update(d); G.boss?.update(d); W.update(d); game.mode?.tick(d); }
  // 现在刺下去会串上谁：点亮；地上那条道跟着
  const q = game.state === 'play' && !game.quiet ? H.preview(inp) : null, on = q && (q.hit.size > 0 || inp.pull !== null); G.aimHit = !!q?.hit.size; lane.visible = !!on; if (on) { const len = min(H.len + 4.4, max(3, (q.far ?? H.len) + 1.6)); lane.setMatrixAt(0, LM.compose(LP.set(H.x + sin(q.ang) * 0.5, 0.05, H.z + cos(q.ang) * 0.5), LQ.setFromAxisAngle(LY, q.ang), LS.set(1.7, 1, len))); lane.instanceMatrix.needsUpdate = true; lane.setColorAt(0, LC.set(q.hit.size > 2 ? 0xffe27a : 0xffffff)); lane.instanceColor.needsUpdate = true; }
  if (game.state !== 'title') H.draw(d); else { H.g.visible = H.hl.visible = H.hr.visible = true; H.draw(d); } F.draw(d, q?.hit); game.mode?.draw(d); game.aid?.draw(d); A.mark(); G.debris.update(d); A.end(); G.fx.update(d); game.cam(real); view.update(k ? real : 0); hud.goal(game.goal()); hud.frame(real); view.render(); G.fx.texts.draw(d);
};
addEventListener('resize', () => game.cam(0));
let last = performance.now(); const frame = (now) => { requestAnimationFrame(frame); const dt = min(0.05, (now - last) / 1000); last = now; if (!G.manual) G.tick(dt); }; requestAnimationFrame(frame); G.ready = true; G.KIND = KIND;
