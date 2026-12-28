// 小样入口：一座岛一座岛打，存进度，胜负卡片，提示；远征（一趟六座，剑一路带着）；拼剑台（随便串，随便抖）。
import { View } from './view.js';
import { Archetypes } from './engine/batch.js';
import { Debris } from './engine/debris.js';
import { FX } from './engine/fx.js';
import { AudioSys } from './engine/audio.js';
import { Bus } from './engine/util.js';
import { defineAll, slabGeo, guardGeo, guardHead, fistGeo, chunkGeo, chunk2Geo } from './models.js';
import { Play, finaleDef } from './play.js';
import { Hud, lay } from './hud.js';
import { Input } from './input.js';
import { ROOMS } from './rooms.js';
import { solve, rescue, advise, why } from './solver.js';
import { step } from './rules.js';
import { Trip, links, TOP, rng, keyOf } from './trip.js';
import { PLAN, match, turn, nameOf } from './run.js';
import { riders, sword } from './rules.js';
import { defineExtra } from './extra.js';
import * as C from './cards.js';
import { Bench } from './bench.js';

const KEY = 'pop-sword-v4-demo', $ = (id) => document.getElementById(id);
const save = { data: { settings: { music: 0.7, sfx: 0.9 }, done: {}, time: {}, at: 0, trip: { n: 0, far: 0, max: 0, one: 0, chain: 0, rank: 1, pick: 0, win: 0, grave: null }, seen: {} }, load() { try { Object.assign(this.data, JSON.parse(localStorage.getItem(KEY) ?? '{}')); } catch { /* 存不了就算了 */ } }, put() { try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* 忽略 */ } } };
save.load();
const G = { bus: new Bus(), save, hero: { hp: 3, pos: { x: 0, z: 0 } }, stage: { def: {} }, game: { state: 'play' }, director: null, ui: { u: 16 }, lock: true };
globalThis.G = G;
G.view = new View($('cv')); G.view.quality = 1; /** 镜头四边各让出多少：标题页照空当算，拼剑台让面板，局内让上下两条。门神头高，顶上多让一截；手机横着有「甩」的时候岛往左挪一点 */
const pads = () => { const D = lay(), t = G.hud?.over.matches('.on.k-title') && C.gap(G.hud.over), lv = G.play?.lv; G.view.pad = t || (G.bench?.on ? G.bench.pads(D) : { top: D.top + (lv?.boss ? { fl: 24, wd: 44, tl: 64 }[D.k] ?? 0 : 0), low: D.low, ...(D.k === 'fl' && lv?.shake && (lv.thr || lv.plant) ? { x: innerWidth / 2 - 20 } : {}) }); };
/** 岛要摆在屏幕横着数第 x 像素处（或者只许占 l 到 r 那一段）的时候：往一边多要一截再交给镜头 */
const aim = (b) => { const p = G.view.pad, W = innerWidth, w = b.x1 - b.x0; if (p.x === undefined && p.r === undefined) return b; const l = p.l ?? 0, r = p.r ?? W, uh = (innerHeight - p.top - p.low) / ((b.z1 - b.z0) * .85 + 1.8), uw = (r - l) * .92 / w, u = Math.min(uh, uw), h = w * u / 2 / .92, d = (p.x ?? Math.max(l + h, Math.min(r - h, W / 2))) - W / 2; let x0 = b.x0 - Math.max(0, d) * 2 / u, x1 = b.x1 + Math.max(0, -d) * 2 / u; const more = uw < uh && r - l < W ? Math.max(0, W * .955 / u - (x1 - x0)) / 2 : 0; return { ...b, raw: b, x0: x0 - more, x1: x1 + more }; };
{ const fit = G.view.fit.bind(G.view); G.view.fit = (b, now) => { b = b.raw ?? b; pads(); fit(aim(b), now); }; }  pads(); addEventListener('resize', () => { G.hud.size(); redraw(true); G.view.resize(); refit(); }); G.pads = pads;
G.arch = new Archetypes(G.view.scene); defineAll(G.arch); G.arch.define('slab', slabGeo, { max: 4, cut: 0xffd84a }); for (const [n, g] of [['guard', guardGeo], ['ghead', guardHead], ['gfist', fistGeo]]) G.arch.define(n, g, { max: 6, cut: 0xffd84a }); G.arch.define('chunk', chunkGeo, { max: 40, cut: 0xffe27a }); G.arch.define('chunk2', chunk2Geo, { max: 40, cut: 0xffe27a }); defineExtra(G.arch);
G.fx = new FX(G); G.debris = new Debris(G); G.audio = new AudioSys(G); G.hud = new Hud(G, $('hud')); G.play = new Play(G); G.input_ = new Input($('cv'), G); G.bench = new Bench(G);
G.rooms = ROOMS; let at = Math.min(save.data.at ?? 0, ROOMS.length - 1), trip = null, touched = 0, stepped = 0;
// 头一回打通之前花了多久、走了几步、倒带几次、求教几次：20 小时那笔账靠它校准。停手三分钟以上不算
const log = () => { if (trip || G.bench.on) return null; const id = ROOMS[at].id; return save.data.done[id] ? null : (save.data.time[id] ??= { s: 0, n: 0, u: 0, q: 0, h: 0 }); };
for (const e of ['pointerdown', 'pointermove', 'keydown']) addEventListener(e, () => { touched = performance.now(); }, { capture: true, passive: true });
/** 一辈子只说一回的话 */
G.once = (k, html) => { const S = (save.data.seen ??= {}); if (S[k] || G.bench.on) return; S[k] = 1; save.put(); setTimeout(() => G.hud.tell(html), 60); };
/** 竖着拿：宽岛转过来，门朝上 */
const tall = () => innerHeight > innerWidth * 1.08, pose = (d) => (tall() && !d.boss && Math.max(...d.rows.map((r) => r.trimEnd().length)) > d.rows.length * 1.35 ? turn(d) : d);
const total = () => { const o = { s: 0, n: 0, u: 0, q: 0, h: 0 }; for (const t of Object.values(save.data.time)) for (const k in o) o[k] += t[k] ?? 0; return o; };

/** 放一张卡。make 回 html；屏幕变了、开关拨了就叫它再画一遍（标题页全靠 css，不用重画） */
let card = null; const show = (k, make, cls = '') => { card = { k, make, cls }; G.hud.card(make(), `k-${k} ${cls}`); G.hud.over.dataset.k = k; C.after(G.hud.over, k); refit(); };
/** 镜头重新对一次 */
const refit = () => { const b = G.play.isle?.box ?? G.view.box; if (b) G.view.fit(b); };
const redraw = (re) => { const o = G.hud.over; if (!card || card.k === 'title' || !o.matches('.on.k-' + card.k)) return; const y = o.querySelector('.scroll')?.scrollTop ?? 0; o.innerHTML = card.make(); C.after(o, card.k); o.firstElementChild.classList.remove('pop-in'); if (!re || card.k !== 'menu') { const p = o.querySelector('.scroll'); if (p) p.scrollTop = y; } };

G.input = (a) => { G.play.saved = 0; const t = !G.lock && log(); if (t) { t.n++; stepped = performance.now(); } G.play.input(a); };
G.undo = () => { if (G.lock) return false; const r = G.play.undo(), t = r !== false && log(); if (t) { t.u++; if (performance.now() - stepped < 1500) t.q++; stepped = 0; } return r; };
G.reset = () => { if (G.lock) return; if (G.bench.on) { G.bench.press({ k: 'home' }); return; } if (trip) { quit(); return; } G.play.reset(); };
G.key = (c) => {
  const o = G.hud.over.classList.contains('on'); if (o && (c === 'Enter' || c === 'Space')) { G.hud.over.querySelector('.go')?.click(); return; }
  if (c === 'Escape' || c === 'KeyM') { if (o) { const k = G.hud.over.dataset.k; if (k === 'menu') shut(); else if (k === 'set' || k === 'go') back(); } else G.menu(); return; } if (o) return;
  if (c === 'KeyE') G.input(4); else if (c === 'KeyR') G.reset(); else if (c === 'KeyH') G.hint();
};
const ABOUT = { jelly: ['果冻', '砍一只剑长一格。串着只会睡觉，占一格，那一格也就砍不着谁'], ice: ['冰墩', '串上抖一下，它身边四格的水就结冰，能踩'], ghost: ['鬼', '砍不着，只能串。抖到它以后，后头的再使劲，整串能穿过石头'], boar: ['野猪', '一冲就冲到撞上东西。串上抖一下，整串朝它脸冲，撞完掉个头'], fire: ['火舌', '走一步吐一口火，脸前头那格烧掉。串上以后，抖一下喷一口'], frog: ['弹簧蛙', '一蹦两格。串上抖一下，整串朝它脸蹦两格，中间有什么都不管'], limp: ['吸盘', '趴着不挪窝。串上抖到它，它就吸住脚下那格，外头的再使劲，整串绕着它转'], old: ['上一趟倒下的剑', '剑尖碰它一下，整把接上，它上头串着的也跟过来'] };
const KIN = { s: 'jelly', S: 'jelly', i: 'ice', g: 'ghost', o: 'limp', W: 'old', _r: 'boar', _f: 'frog', _v: 'fire' }; for (const c of '8624') KIN[c] = 'boar'; for (const c of 'ILKJ') KIN[c] = 'frog'; for (const c of '^>v<') KIN[c] = 'fire'; const ICO = { jelly: 's', ice: 'i', ghost: 'g', boar: '_r', fire: '_v', frog: '_f', limp: 'o', old: 'W' };
/** 点面板上的图标：说它是谁 */
G.about = (c, i = 0) => { const k = KIN[c]; if (!k) return; G.audio.play('blip'); G.hud.tell(...C.about(c, ...ABOUT[k], i ? `串在第 ${i} 格` : '')); const p = i && G.play.pax.find((q) => q.slot === i); if (p) p.wob = 1; };
/** 点一下怪（地上的或剑上的）：说它是谁、串上去干什么 */
G.tap = (x, y) => { const P = G.play; if (G.lock || !P.lv) return; let best = null, bd = 46 ** 2; const o = {}; for (const v of P.vm) if (!v.gone) { G.view.toScreen(v.x, 0.6, v.z, o); const d = (o.x - x) ** 2 + (o.y - y) ** 2; if (d < bd) { bd = d; best = v; } } for (const p of P.pax) { G.view.toScreen(p.wx, p.wy - 0.8, p.wz, o); const d = (o.x - x) ** 2 + (o.y - y) ** 2; if (d < bd) { bd = d; best = p; } } if (best && ABOUT[best.k]) { G.audio.play('blip'); { const face = best.slot && 'rel' in best && ['fire', 'boar', 'frog'].includes(best.k); G.hud.tell(...C.about(face ? { boar: '6248', frog: 'LKJI', fire: '>v<^' }[best.k][best.rel] : ICO[best.k], ...ABOUT[best.k], best.slot ? `串在第 ${best.slot} 格${face ? '，脸朝' + ['外', '右手边', '着你', '左手边'][best.rel] : ''}` : '')); } best.wob = 1; return; } if (!P.path.length && !trip) G.hud.tell(matchMedia('(pointer:coarse)').matches ? '手指按住，<b>往哪边拖就往哪边走</b>' : '方向键走，或者<b>按住往哪边拖</b>'); };
/** 提示：先说还差几步，再按一下指一步。不限次。走死了就说清为什么、倒回几步还有救 */
G.hint = () => {
  const P = G.play; if (G.lock || P.busy || P.done || trip || G.bench.on) return; if (!P.s[12]) { G.hud.nudge(); return; } G.audio.play('blip'); { const t = log(); if (t) t.h++; }
  if (P.stuck && P.saved) { const n = P.saved; P.saved = 0; for (let k = 0; k < n; k++) P.undo(true); G.hud.tell('回到还有救的地方了'); return; }
  const go = (a) => (a === 5 ? '抖一下' : a === 4 ? (P.P ? '把剑拔起来' : P.lv.plant ? '把剑插下' : '甩一下') : `往${'上右下左'[a]}`), back = (why = '') => { const n = P.lv.live ? 1 : rescue(P.lv, P.past); G.hud.hint(null, n > 0 ? `${why || '已经过不去了'}。<b>倒回 ${n} 步</b>还有救，再按一下就回去` : '重来一遍吧'); P.saved = n > 0 ? n : 0; P.stuck = n > 0; };
  if (P.lv.live && (P.lv.boss || P.lv.min)) { const y = why(P.lv, P.s); if (y) { back(y); return; } const a = advise(P.lv, P.s); if (a < 0) back('四面都走不动了'); else G.hud.hint(a, `先${go(a)}`); return; }
  const key = P.s.join(), say = (p) => { if (P.askAt !== key) { P.askAt = key; G.hud.hint(null, `还走得通，最少还要 ${p.length} 步。再按一下，指给你一步`); return; } G.hud.hint(p[0], `还有 ${p.length} 步，先${go(p[0])}`); };
  // 这座岛太大翻不完，出题时记了一条走得通的路：还在路上就照着指，走岔了就倒回岔口
  if (P.lv.def.way) { const W = [...P.lv.def.way].map(Number), on = new Map(); let s = P.lv.start; W.forEach((a, i) => { on.set(s.join(), i); s = step(P.lv, s, a); }); const i = on.get(key); if (i !== undefined) { say(W.slice(i)); return; } for (let n = 1; n <= P.past.length; n++) if (on.has(P.past[P.past.length - n].join())) { G.hud.hint(null, `我只认得一条路。<b>倒回 ${n} 步</b>就能接上，再按一下就回去`); P.saved = n; P.stuck = true; return; } }
  const r = solve(P.lv, P.s); if (r.ok) { say(r.path); return; } if (r.big) { G.hud.hint(null, '这步我也看不出来，你试试'); return; } back(why(P.lv, P.s));
};
/** 老大碎了：同一把剑，最后一扫 */
G.finale = (n) => { G.carry = n; G.lock = true; wipe(() => { G.play.load({ ...ROOMS[at], boss: undefined, undo: undefined, key: undefined, ...finaleDef() }); G.lock = false; }); };
const wipe = (f) => { const w = $('wipe'); w.className = 'in'; setTimeout(() => { f(); w.className = 'out'; }, 310); };
const leave = () => { trip = null; G.bench.off(); G.hud.mode(''); G.pads(); };
const open = (i) => { at = i; save.data.at = i; save.put(); G.carry = undefined; G.lock = true; wipe(() => { leave(); G.hud.hideCard(); G.play.load(pose(ROOMS[i])); G.lock = false; song(i); }); };
/** 检查用：不转场，直接进第几座 */
G.jump = (i) => { leave(); at = i; G.play.load(pose(ROOMS[i])); };
const close = () => { G.hud.hideCard(); G.lock = false; G.hud.over.dataset.k = ''; refit(); };
/** 关掉选岛：远征已经到头了就不回那趟里去，重新开当前这座岛 */
const shut = () => { if (trip?.over) open(at); else close(); };
const song = (i) => { G.audio.music(ROOMS[i].boss ? 'boss' : i < 5 ? 'meadow' : i < 10 ? 'ferry' : 'forest'); G.audio.setIntensity(0.25 + i * 0.05); };

// ———— 远征 ————
/** again：同样六座再走一遍 */
G.trip = (seed, again = null, rank = 0) => {
  const B = save.data.trip; B.rank ??= 1; const r = rank || again?.rank || Math.min(B.pick || B.rank, B.rank); trip = new Trip(seed ?? 1000 + ((Math.random() * 9e5) | 0), { rank: r, again, grave: B.grave, tall }); G.bench.off(); G.lock = true; B.n++; ask = null; save.put();
  wipe(() => { G.hud.hideCard(); G.hud.mode('trip'); G.pads(); G.play.load(trip.def); G.lock = false; G.audio.music('ferry'); G.audio.setIntensity(0.4); }); return trip;
};
G.tripNow = () => trip;
/** 走第几重、最多到第几重 */
const rank = () => { const B = save.data.trip, max = Math.min(TOP, B.rank ??= 1); return [max, Math.min(B.pick || max, max)]; };
/** 出发前先看一眼：六座岛、最后那扇门要谁。种子这会儿就定下，换一重只换那串怪 */
let ask = null; const setout = () => { ask ??= { seed: 1000 + ((Math.random() * 9e5) | 0), from: G.hud.over.matches('.on') ? card : null }; show('go', () => { const [max, on] = rank(), g = save.data.trip.grave; return C.setout({ plan: PLAN.map(([t, n]) => [nameOf(t), n]), key: keyOf(on, rng(ask.seed)), grave: g ? g.k : null, max, on }); }); };
/** 从设置、出发前那张退回去：打哪儿来回哪儿去 */
const back = () => { const c = ask?.from ?? (card?.k === 'set' ? under : null); ask = null; if (c) show(c.k, c.make, c.cls); else close(); };
/** 每走一步，把发生的事过一眼：远征记一下最多割几只、最长几连环 */
G.saw = (ev) => { if (!trip) return; const c = ev.filter((e) => e.k === 'cut').length, n = links(ev); trip.steps++; trip.one = Math.max(trip.one, c); trip.chain = Math.max(trip.chain, n); trip.max = Math.max(trip.max, G.play.s[2]); };
/** 上一趟的剑捡回来了 */
G.took = () => { if (!trip) return; save.data.trip.grave = null; trip.got = true; save.put(); };
/** 断光了，或者走死了又没得倒：这一趟到头 */
G.fallen = (why) => { if (!trip || trip.over || G.play.left > 0) return; trip.over = true; G.lock = true; setTimeout(() => tally6(why), why === '剑断光了' ? 900 : 1700); };
const quit = (then = 'fold') => { G.lock = true; show('quit', () => C.quit({ head: then === 'fold' ? '这一趟到这儿？' : '这一趟就不走了？', where: trip.where, cells: sword(G.play.s) })); };
/** 差多少说清楚：剑还差几格，那串怪对上了几只 */
const short6 = () => { const s = G.play.s, lv = G.play.lv, L = Math.max(0, lv.min - s[2]), [m, bad] = match(riders(s), trip.key), a = []; if (lv.min && L) a.push(`剑离门就差 ${L} 格`); if (trip.k === 5) { if (m < trip.key.length) a.push(`那串怪对上 ${m} 只，还差 ${trip.key.length - m} 只`); else if (bad) a.push('那串怪齐了，多串了别的'); } return a.join('，'); };
const tally6 = (why) => {
  const t = trip, B = save.data.trip, all = t.k >= 6, rec = {}, up = all && t.rank === B.rank && B.rank < TOP; G.lock = true; for (const [k, v] of [['far', t.k], ['max', t.max], ['one', t.one], ['chain', t.chain]]) if (v > (B[k] ?? 0)) { if (B[k]) rec[k] = 1; B[k] = v; } if (all) { B.win = Math.max(B.win ?? 0, t.rank); if (up) { B.rank++; B.pick = 0; } } const g = all ? null : t.fall(); if (g) B.grave = g; save.put();
  const near = all ? '' : short6(), fold = why === '收剑', d = { head: all ? `第${'一二三四'[t.rank - 1]}重走完了` : `${fold ? '停' : '倒'}在${t.where}`, why: all ? '' : [fold ? '' : why, near].filter(Boolean).join('，'), L: [...t.log.slice(1), ...(all ? [] : [G.play.s[2]])], plan: PLAN, k: t.k, all, max: t.max, one: t.one, steps: t.steps, left: G.play.left, rec, up: up ? B.rank : 0, grave: g && { where: t.where, L: g.L, st: g.st }, key: t.key };
  show('end', () => { const [rmax, on] = rank(); return C.tally({ ...d, rmax, on }); }); G.audio.play(all ? 'winbig' : 'death');
};

/** 翻完全部局面的岛才敢说"最少"，没翻完的只说机器人几步 */
const better = (d, n) => (d.exact ? (n <= d.best ? '，最少步' : `，最少 ${d.best}`) : `，机器人 ${d.best}`);
/** 开了一座：记下步数，给下一座（剑要去把它拽过来） */
/** 门刚捅穿，动画还没演：先把下一座抽着 */
G.prep = () => { if (!trip) return; G.lock = true; trip.begin(G.play.s, G.play.left); };
G.won = async (n) => {
  if (trip) { const d = await trip.soon; G.audio.play('victory', { v: 0.6 }); if (d) G.hud.last(d.ahead); return d; }
  const d = ROOMS[at]; save.data.done[d.id] = Math.min(save.data.done[d.id] ?? 1e9, n); G.audio.play('victory', { v: 0.6 }); if (at >= ROOMS.length - 1) { save.put(); return null; } at++; save.data.at = at; save.put(); G.carry = undefined; G.hud.last(`${n} 步${better(d, n)}`); song(at); return pose(ROOMS[at]);
};
G.win = (n) => {
  if (trip) { trip.over = true; G.lock = true; setTimeout(() => tally6('走完了'), 900); return; }
  const d = ROOMS[at], old = save.data.done[d.id], last = at === ROOMS.length - 1; save.data.done[d.id] = Math.min(old ?? 1e9, n); save.put(); G.lock = true; G.audio.play('victory');
  setTimeout(() => show('win', () => C.win({ head: d.boss ? '门神倒了' : '开了', n, tail: better(d, n), best: d.exact && n <= d.best, boss: d.boss, last }), 'win'), 900);
};
/** 画质：自动按快慢升降；嫌它降得早，自己锁一档 */
const QN = { '': '自动', high: '高', mid: '中', low: '低' }, QS = Object.keys(QN), quality = (q) => { const X = G.view.gfx; if (!X || new URLSearchParams(location.search).has('q')) return; X.lock = q || null; X.step = { high: 0, mid: 2, low: 4 }[q] ?? 0; X.auto.grace = 40; X.auto.buf.length = 0; G.view.resize(); };
quality(save.data.settings.q ?? '');
/** 声音开没开、画面哪一档（没有新画面的版本就不给这一项） */
const knobs = () => ({ snd: !!save.data.settings.sfx, gfx: G.view.gfx ? QN[save.data.settings.q ?? ''] : '' }), chart = () => ({ rooms: ROOMS, done: save.data.done, time: save.data.time, at, sum: tally(), ...knobs() }), tally = () => { const t = total(); return t.s < 5 ? null : t; };
G.menu = () => { if (trip && !trip.over) { quit('list'); return; } G.lock = true; show('menu', () => C.map({ ...chart(), intro: '想玩哪座点哪座。', go: { text: '接着走', a: 'close' } })); };
const title = () => show('title', () => { const [max, on] = rank(); return C.title({ old: Object.keys(save.data.done).length, n: ROOMS.length, rank: max, pick: on }); });
let under = null; const settings = () => { under = card; show('set', () => C.settings(knobs())); };
G.hud.over.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || $('wipe').className === 'in' || !G.hud.over.classList.contains('on')) return; G.audio.unlock(); G.audio.play(b.classList.contains('go') ? 'tap_go' : ['close', 'fold', 'list', 'back'].includes(b.dataset.a) ? 'tap_back' : 'tap'); const a = b.dataset.a; if (b.dataset.r) open(+b.dataset.r); else if (a === 'start') { close(); G.audio.music('meadow'); } else if (a === 'close') shut(); else if (a === 'trip') { if (G.hud.over.dataset.k === 'end') G.trip(); else setout(); } else if (a === 'set6') G.trip(ask?.seed); else if (a === 'set') settings(); else if (a === 'back') back(); else if (a === 'same') G.trip(trip.seed, { key: trip.key, isles: trip.isles, rank: trip.rank }); else if (b.dataset.k) { save.data.trip.pick = +b.dataset.k; save.put(); redraw(); if (G.hud.over.dataset.k === 'title') for (const q of b.parentNode.querySelectorAll('.rk')) q.classList.toggle('on', q === b); } else if (a === 'fold') { trip.over = true; tally6('收剑'); } else if (a === 'list') G.menu(); else if (a === 'bench') { G.lock = true; wipe(() => { trip = null; ask = null; G.hud.hideCard(); G.bench.open(); G.lock = false; G.audio.music('meadow'); }); } else if (a === 'again') open(at); else if (a === 'next') { if (at < ROOMS.length - 1) open(at + 1); else end(); } else if (a === 'gfx') { const s = save.data.settings; s.q = QS[(QS.indexOf(s.q ?? '') + 1) % 4]; save.put(); quality(s.q); redraw(); } else if (a === 'snd') { const s = save.data.settings, on = !s.sfx; s.sfx = on ? 0.9 : 0; s.music = on ? 0.7 : 0; save.put(); G.audio.setVolumes(); redraw(); } });
const end = () => { G.lock = true; show('fin', () => C.map({ ...chart(), title: '单座的岛到这儿', intro: `你开了 ${Object.keys(save.data.done).length} 座，一共 ${ROOMS.length} 座。${ROOMS.some((r) => r.exact && save.data.done[r.id] > r.best) ? '有几座还能更少步。' : ''}没走过远征的话，去走一趟。`, go: { text: '远征', icon: 'trip', a: 'trip' }, close: false })); };
G.play.load(pose(ROOMS[at])); title();
let last = performance.now();
const frame = (now) => {
  requestAnimationFrame(frame); const real = (now - last) / 1000, dt = Math.min(0.05, real); last = now; if (!G.lock && !document.hidden && now - touched < 180000) { const t = log(); if (t) t.s += Math.min(1, real); } G.tick(dt);
};
G.tick = (dt) => { G.bench.update(dt); G.view.update(dt); G.arch.begin(); G.input_.update(dt); G.play.update(dt); G.arch.mark(); G.debris.update(dt); G.arch.end(); G.fx.update(dt); G.view.render(); };
requestAnimationFrame(frame); G.ready = true;
