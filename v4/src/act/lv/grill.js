// 烤串摊。客人在柜台后头排着，头上顶着单子：几只什么怪。照单串好了按"放"，整串甩到烤架上再飞到嘴里。
// 剑够长就能一串喂好几位，一起喂的越多钱翻得越多，热气还把场上的怪全熏晕。单子没凑齐时按"放"就是平常的大招。最后来一位大胃王，三道菜。
import * as THREE from 'three';
import { C } from '../../island.js';
import { clamp, damp, rand, ease, smooth, pick } from '../../engine/util.js';
import { SH } from '../../engine/fx.js';
import { TINT, MID } from '../../models.js';
import { KIND } from '../foes.js';
const { sin, cos, hypot, atan2, PI, min, max, abs, floor } = Math, M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), E = new THREE.Euler(0, 0, 0, 'YXZ');
const MAP = { biome: 'meadow', mood: 'day', id: 0, rows: [
  '  .............  ',
  '  .............  ',
  ' ............... ',
  ' ............... ',
  ' ............... ',
  ' ............... ',
  ' ............... ',
  ' ............... ',
  '  .............  ',
  '    .........    ',
] };
/** 客人：谁、要什么、等多少秒 */
const MENU = [
  ['c_cat', { jelly: 2 }, 48], ['c_bunny', { jelly: 3 }, 46], ['c_cat', { jelly: 3 }, 42],
  ['c_bear', { boar: 1 }, 42], ['c_bunny', { jelly: 3 }, 38], ['c_cat', { jelly: 2, boar: 1 }, 40],
  ['c_bunny', { frog: 1 }, 38], ['c_bear', { jelly: 4 }, 36], ['c_cat', { jelly: 1, frog: 1 }, 36], ['c_bunny', { jelly: 2 }, 32],
  ['c_bear', { fire: 1, jelly: 1 }, 36], ['c_cat', { jelly: 3 }, 30], ['c_bunny', { boar: 1, jelly: 1 }, 32], ['c_bear', { boar: 1, frog: 1 }, 36], ['c_cat', { jelly: 2, fire: 1 }, 32], ['c_bunny', { jelly: 3, frog: 1 }, 34],
];
const FEAST = [{ jelly: 4, boar: 1 }, { jelly: 3, boar: 1, frog: 1 }, { jelly: 3, boar: 1, frog: 1, fire: 1 }], SEAT = [2.6, -2.6, 7.8, -7.8], CN = '零一二三四', add = (a, b) => { for (const k in b) a[k] = (a[k] ?? 0) + b[k]; return a; }, size = (n) => Object.values(n).reduce((a, b) => a + b, 0), fits = (n, h) => { for (const k in n) if ((h[k] ?? 0) < n[k]) return false; return true; };

export class Grill {
  constructor(G) { this.G = G; this.swap = true; this.stingy = 15; this.grown = 3; this.song = 'desert'; this.dead = '客人都气跑了，或者被怪掀了摊子。再开一回张。'; this.L = []; this.fly = []; this.coins = []; this.t = 0; this.n = 0; this.gap = 0.6; this.feast = -1; this.plates = []; this.shy = 0; }
  load() { const I = (this.I = this.G.world.stage(MAP, 1)); this.zc = I.Z(1) - 0.1; this.zs = I.Z(0) - 0.1; this.R = { x0: I.X(1), x1: I.X(15), z0: I.Z(2), z1: I.Z(8) }; this.frame = { x0: I.X(1) - C * 0.3, x1: I.X(15) + C * 0.3, z0: this.zs - 0.6, z1: I.Z(9) + C * 0.35, tall: [[-6, 3.2, this.zs], [6, 3.2, this.zs]] }; }
  start() { const S0 = this.G.stat; Object.assign(S0, { coin: 0, fed: 0, multi: 0, lost: 0 }); this.G.view.mood('day', 0.01); this.G.hud.orders([]); this.G.hud.say('照客人头上的单子串怪，凑齐了<b>放</b>出去上菜', 5); }
  leave() { this.G.hud.orders([]); }
  put() { const H = this.G.hero; H.x = 0; H.z = this.I.Z(6); H.a = H.B.a = PI; }
  /** 竖屏多留一截给单子；横着的手机把剑条挪到底下，上头全给客人 */
  pad(ph, h, t) { return ph ? { top: 226, low: t ? 246 : 90 } : h < 480 ? { top: 84, low: 64 } : { top: 178, low: 34 }; }
  meter() { const big = this.feast >= 0; return { k: big ? clamp(this.feast / 3, 0, 1) : this.G.stat.fed / MENU.length, n: big ? '大胃王' : `客人 ${min(MENU.length, this.G.stat.fed + (this.G.stat.lost ?? 0))}/${MENU.length}`, img: big ? 'bear' : 'cat', coin: this.G.stat.coin }; }
  goal(t) { if (this.G.stat.fed) return ''; return this.pick()?.length ? (t ? '凑齐了，点<b>放</b>上菜' : '凑齐了，按 E <b>放</b>出去上菜') : ''; }
  /** 剑上现在有什么 */
  have() { const h = {}; for (const p of this.G.hero.pax) h[p.k] = (h[p.k] ?? 0) + 1; return h; }
  /** 这一串能同时喂饱哪几位：先求人多，再求快走的先吃 */
  pick() {
    const h = this.have(), L = this.L.filter((c) => c.st === 'wait'); let best = null; for (let m = 1; m < 1 << L.length; m++) { const w = L.filter((_, i) => m >> i & 1), n = w.reduce((a, c) => add(a, c.need), {}); if (!fits(n, h)) continue; const v = w.length * 100 - w.reduce((a, c) => a + c.pat / c.top, 0) * 5; if (!best || v > best.v) best = { v, w }; } return best?.w ?? null;
  }
  come(seat, k, need, top, big = 0) { const x = big ? 0 : SEAT[seat], c = { seat, k, need, pat: top, top, x: x + (x >= 0 ? 1 : -1) * 13, z: this.zs - 0.5, tx: x, y: 0, a: 0, st: 'come', t: 0, sq: 1, s: big ? 2.7 : 1.85, big, got: 0, id: ++this.n }; this.L.push(c); return c; }
  // ———— 上菜 ————
  ult() { const w = this.pick(); if (!w) return false; const H = this.G.hero; H.sw = H.st = null; H.busy = true; H.vx = H.vz = 0; H.co = this.serve(w); return true; }
  *serve(w) {
    const { G } = this, H = G.hero, B = H.B, F = G.foes, n = H.pax.length, y0 = B.y, left = w.map((c) => ({ ...c.need })), S0 = G.stat; S0.ults++; S0.ult = max(S0.ult, n); S0.multi = max(S0.multi, w.length); for (const c of w) { c.st = 'open'; c.t = 0; c.got = 0; c.due = 0; c.ex = 0; }
    F.L.forEach((f) => F.drop(f)); for (const f of F.L) if (f.st === 'wind') { f.st = 'tired'; f.t = 0; f.rest = 0.8; }
    G.audio.play('hero_big'); G.audio.play('ready'); G.slow(0.4, 0.14); G.view.zoomPunch(0.08); H.a = 0; yield* H.wait(0.15, (k) => { B.tilt = -1.35 * ease.outBack(k); B.y = y0 + 0.6 * k; });
    // 每只归谁：先按单子分，多出来的算加菜，轮着给
    let r = 0; const got = H.pax.map((p) => { let i = left.findIndex((q) => q[p.k] > 0); const ex = i < 0; if (ex) i = r++ % w.length; else left[i][p.k]--; w[i].due++; if (ex) w[i].ex++; return { p, c: w[i] }; });
    const a = B.a = H.a = PI; G.audio.play('dash'); G.audio.play('hero_swing'); H.pax = []; G.hud.sword(); got.forEach(({ p, c }, i) => this.fly.push({ k: p.k, c, x0: p.wx ?? H.x, z0: p.wz ?? H.z, t: -i * 0.045, ph: rand(6) }));
    yield* H.wait(0.1, (k) => { B.tilt = -1.35 + 1.5 * k; B.a = a; }); this.sizzle(w.length); const r1 = 5 + w.length * 1.5; G.fx.ring(H.x, H.z, r1, { color: 0xffb860, life: 0.45, width: 0.35 }); G.foes.blast(H.x, H.z, r1, -9, { fire: false }); G.view.shake(0.3 + w.length * 0.12);
    if (w.length > 1) { G.fx.text(H.x, 3, H.z, `一串喂${w.length === 2 ? '两' : CN[w.length]}位`, { color: '#ffd84a', size: 26 + w.length * 5, life: 1.3 }); G.audio.play('hero_yay'); H.heal(1); } yield* H.wait(0.16, (k) => { B.tilt = 0.15 * (1 - k); B.y = y0; }); B.tilt = 0; B.y = y0; H.cd = 0; this.x = w.length; for (const c of w) c.x_ = w.length;
  }
  sizzle(n) { const { G } = this; G.audio.play('burn'); for (const x of [-5.2, 0, 5.2]) { G.fx.blaze(x, 1.25, this.zc, 0.7 + n * 0.12); } }
  feed(c) {
    const { G } = this, S0 = G.stat, m = [0, 1, 1.5, 2, 3][c.x_ ?? 1] ?? 1, v = Math.round((size(c.need) * 5 + 4 + 8 * clamp(c.pat / c.top, 0, 1) + c.ex * 3) * m * (c.big ? 1.5 : 1)); S0.coin += v; c.st = 'eat'; c.t = 0; c.sq = 0.6; G.audio.play('bite'); G.audio.play('heal'); G.fx.text(c.x, 1.9 * c.s, this.zc, `+${v}`, { color: '#ffe01a', size: 24 + min(14, v / 5), life: 1.1 }); G.fx.stars(c.x, 2.4, this.zc, 8); for (let i = 0, k = min(12, Math.ceil(v / 5)); i < k; i++) this.coins.push({ x: c.x + rand(-0.8, 0.8), y: 1.8, z: this.zc + 0.6, vx: rand(-3, 3), vz: rand(1, 5), vy: rand(5, 9), t: -i * 0.03, a: rand(6) });
    if (c.big) { this.feast++; if (this.feast < 3) { G.fx.text(c.x, 6, this.zc, ['', '再来一串', '还没饱，最后一串'][this.feast], { color: '#ffffff', size: 26, life: 1.4 }); } } else S0.fed++;
  }
  /** 等不及了：拍桌子走人，扣一颗心 */
  huff(c) { const { G } = this, H = G.hero; c.st = 'mad'; c.t = 0; G.stat.lost++; G.audio.play('deny'); G.audio.play('thud', { vol: 1 }); G.view.shake(0.4); G.fx.text(c.x, 3.6, this.zc, '不等了', { color: '#ffffff', size: 24, life: 1.2 }); if (c.big) { c.st = 'wait'; c.pat = c.top * 0.6; } H.hp--; G.hud.hurt(); G.audio.play('hurt'); if (H.hp <= 0 && !H.dead) { H.dead = true; H.co = null; G.game.fall(); } }
  // ———— 每帧 ————
  update(dt) {
    const { G } = this, H = G.hero, F = G.foes, S0 = G.stat, done = S0.fed + S0.lost, next = this.L.filter((c) => c.st !== 'go' && c.st !== 'mad' && c.st !== 'eat').length; F.max = this.t < 5 && !done ? 0 : this.feast >= 0 ? 6 : 1 + floor(done / 2.5);
    // 来客人
    const seats = this.feast >= 0 ? 0 : done < 2 ? 1 : done < 5 ? 2 : done < 10 ? 3 : 4; this.gap -= dt; if (this.sent === undefined) this.sent = 0;
    if (this.feast < 0 && this.sent < MENU.length && next < seats && this.gap <= 0) { const used = new Set(this.L.filter((c) => c.st !== 'go' && c.st !== 'mad').map((c) => c.seat)), s = [0, 1, 2, 3].find((i) => !used.has(i)); if (s !== undefined) { const [k, need, pat] = MENU[this.sent++]; this.come(s, k, need, pat * (0.86 - done * 0.018)); this.gap = 0.7; G.audio.play('pick', { v: 0.7 }); } }
    if (this.feast < 0 && this.sent >= MENU.length && !this.L.length && this.gap < -0.6) { this.feast = 0; G.view.mood('dusk', 4); G.audio.music('boss'); const c = this.come(0, 'c_bear', this.dish(0), 40, 1); c.x = 16; G.hud.say('大胃王来了，三道菜，一道比一道大', 3); }
    for (const c of this.L) if (c.st === 'wait' && !H.co && !c.big) { c.pat -= dt; if (c.pat <= 0) this.huff(c); } else if (c.st === 'wait' && c.big && !H.co) { c.pat -= dt; if (c.pat <= 0) this.huff(c); this.pound(c, dt); }
    if (done >= 6 && this.feast < 0 && G.view.moodName === 'day') G.view.mood('gold', 18);
    // 怪补着来：果冻常在，单子上点名的那几种一定够
    if ((this.more = (this.more ?? 0) - dt) <= 0) {
      this.more = 0.55; const cnt = {}, h = this.have(), n = {}; for (const f of F.L) cnt[f.k] = (cnt[f.k] ?? 0) + 1; for (const c of this.L) if (c.st === 'wait' || c.st === 'come') add(n, c.need); const drop = (k) => { const p = G.world.spot(this.R, k === 'jelly' ? 3.4 : 5.5); F.add(k, p.x, p.z, { y: rand(8, 11), hard: 1 + done * 0.03 + (this.feast >= 0 ? 0.15 : 0), calm: S0.fed === 0 && k === 'jelly' }); };
      if ((cnt.jelly ?? 0) < min(11, 6 + floor(done / 3))) drop('jelly'); for (const k of ['boar', 'frog', 'fire']) if ((n[k] ?? 0) > (h[k] ?? 0) + (cnt[k] ?? 0)) drop(k);
    }
  }
  dish(i) { const n = { ...FEAST[i] }, cap = max(this.G.hero.cap, 5), o = size(n) - n.jelly; n.jelly = clamp(cap - o, 1, n.jelly); return n; }
  /** 大胃王催菜：拍桌子，盘子飞过来 */
  pound(c, dt) { const { G } = this, H = G.hero; c.pd = (c.pd ?? 3.5) - dt; if (c.pd > 0) return; c.pd = 4.6 - this.feast * 0.7; c.sq = 0.7; G.audio.play('boss_fist', { i: 0 }); G.view.shake(0.35); const n = 2 + this.feast; for (let i = 0; i < n; i++) { const a = rand(6), r = i ? rand(2, 5) : 0, x = clamp(H.x + H.vx * 0.3 + sin(a) * r, this.R.x0, this.R.x1), z = clamp(H.z + H.vz * 0.3 + cos(a) * r, this.R.z0 + 0.6, this.R.z1), T = 1.05 + i * 0.12; this.plates.push({ x0: c.x, z0: this.zc, x, z, t: 0, T, w: G.fx.warn('circle', x, z, { r: 1.7, life: T }) }); } }
  tick(dt) {
    const { G } = this, H = G.hero; this.t += dt;
    for (const p of [...this.plates]) { p.t += dt; if (p.t < p.T) continue; this.plates.splice(this.plates.indexOf(p), 1); G.fx.burst(p.x, 0.3, p.z, { n: 12, colors: [0xffffff, 0xd8e6ff, 0xffb0a0], shape: SH.shard, speed: [3, 8], up: [3, 8], size: [0.1, 0.24], life: [0.4, 0.8], g: 20 }); G.fx.ring(p.x, p.z, 1.9, { color: 0xffffff, life: 0.3 }); G.audio.play('snap'); if (hypot(H.x - p.x, H.z - p.z) < 1.75) H.hit(atan2(H.x - p.x, H.z - p.z), null); G.foes.blast(p.x, p.z, 1.6, -9); }
    for (const f of [...this.fly]) { f.t += dt; if (f.t < 0.52) continue; this.fly.splice(this.fly.indexOf(f), 1); const c = f.c; c.got++; c.sq = 0.75; G.audio.play('plop', { n: c.got }); G.fx.burst(c.x, 1.15 * c.s, this.zc, { n: 5, color: TINT[f.k], speed: [2, 5], up: [2, 5], size: [0.08, 0.18] }); if (c.got >= c.due) this.feed(c); }
    for (const c of [...this.L]) {
      c.t += dt; c.sq = damp(c.sq, 1, 9, dt); const hop = (v) => { c.y = abs(sin(c.t * v)) * 0.45; };
      if (c.st === 'come') { const d = c.tx - c.x, v = min(abs(d), 10 * dt); c.x += Math.sign(d) * v; c.a = abs(d) > 0.5 ? Math.sign(d) * PI / 2 * 0.8 : c.a * 0.8; hop(9); if (abs(d) < 0.02) { c.st = 'wait'; c.t = 0; c.y = 0; c.a = 0; c.sq = 0.7; } }
      else if (c.st === 'wait') { c.a = damp(c.a, 0, 9, dt); const k = c.pat / c.top; c.y = c.ok ? abs(sin(c.t * 10)) * 0.35 : k < 0.3 ? abs(sin(c.t * 13)) * 0.12 : 0; }
      else if (c.st === 'open') { c.y = 0; c.a = 0; c.sq = 1.12; }
      else if (c.st === 'eat') { c.sq = 1 + sin(c.t * 26) * 0.09 * max(0, 1 - c.t); c.y = c.t > 0.5 ? abs(sin(c.t * 9)) * 0.7 : 0; if (c.big) c.s = min(3.9, c.s + dt * 0.3); if (c.t > (c.big ? 1.5 : 1.1)) { if (c.big && this.feast < 3) { c.need = this.dish(this.feast); c.pat = c.top = 58 - this.feast * 4; c.st = 'wait'; c.t = 0; c.y = 0; this.burp(c); } else if (c.big) { c.st = 'full'; c.t = 0; this.close(c); } else { c.st = 'go'; c.t = 0; } } }
      else if (c.st === 'full') { c.sq = 1 + sin(c.t * 6) * 0.04; c.y = 0; }
      else { c.a = c.x >= 0 ? PI / 2 : -PI / 2; c.x += Math.sign(c.x || 1) * dt * (c.st === 'mad' ? 12 : 9); hop(c.st === 'mad' ? 15 : 9); if (c.t > 1.3) this.L.splice(this.L.indexOf(c), 1); }
    }
    for (const q of [...this.coins]) { q.t += dt; if (q.t < 0) continue; if (q.t < 0.55) { q.vy -= 22 * dt; q.x += q.vx * dt; q.z += q.vz * dt; q.y = max(0.3, q.y + q.vy * dt); } else { const dx = H.x - q.x, dz = H.z - q.z, d = hypot(dx, dz), v = (12 + q.t * 14) * dt; q.y = damp(q.y, 0.9, 8, dt); if (d < 0.8 || d < v) { this.coins.splice(this.coins.indexOf(q), 1); G.audio.play('coin', { n: (this.cn = ((this.cn ?? 0) + 1) % 7) }); continue; } q.x += dx / d * v; q.z += dz / d * v; } }
    const w = G.game.state === 'play' && !H.co ? this.pick() : null, on = new Set(w ?? []); for (const c of this.L) { if (c.st === 'wait' && on.has(c) && !c.ok) { G.audio.play('ready', { v: 0.6 }); c.sq = 0.75; G.game.tell('order'); } c.ok = on.has(c); } G.hud.serve(w?.length ?? 0);
    G.hud.orders(G.game.state === 'play' ? this.L.filter((c) => c.st === 'wait') : [], this.have(), (c) => [c.x, (c.k === 'c_bunny' ? 1.6 : 1.45) * c.s + 0.25, this.zs - 0.2]);
  }
  /** 打嗝：一圈气浪，把人往后推 */
  burp(c) { const { G } = this, H = G.hero; G.audio.play('boss_growl', { i: 1 }); G.view.shake(0.6); G.fx.ring(c.x, this.zc + 1, 13, { color: 0xffe0a0, life: 0.6, width: 0.3 }); H.vz += 14; for (const f of G.foes.L) f.vz += 12; }
  close(c) { const { G } = this; G.game.look = 0; for (let i = 0; i < 40; i++) this.coins.push({ x: c.x + rand(-9, 9), y: rand(9, 14), z: this.zc + rand(1, 12), vx: 0, vz: 0, vy: 0, t: -i * 0.03, a: rand(6) }); G.stat.coin += 60; G.stat.fed++; G.fx.text(0, 5, this.zc, '饱了', { color: '#ffe01a', size: 44, life: 1.8 }); G.game.cheer(); }
  // 自动试玩用：现在缺什么、能不能上菜、打到哪了
  want() { const h = this.have(), n = {}, s = new Set(); for (const c of this.L) if (c.st === 'wait') add(n, c.need); for (const k in n) if (n[k] > (h[k] ?? 0)) s.add(k); return s.size ? s : null; }
  ready() { const w = this.pick(); return !!w && (w.length > 1 || this.L.filter((c) => c.st === 'wait').length === 1 || w.some((c) => c.pat / c.top < 0.6)); }
  info() { return [this.G.stat.fed, this.G.stat.lost, this.feast]; }
  // ———— 画 ————
  m(x, y, z, s, a = 0, sq = 1, rx = 0) { return M.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, a, 0)), S.set(s * (1.5 - sq * 0.5), s * sq, s * (1.5 - sq * 0.5))); }
  draw() {
    const A = this.G.arch, put = (k, ...q) => A.get(k).dyn.push(this.m(...q), null, 0), t = this.t; for (let i = -5; i <= 5; i++) { if (i === -3 || i === 0 || i === 3) put('grill', i * 2.02, 0, this.zc, 1.45); else put('counter', i * 2.02, 0, this.zc, 1.02); }
    for (const [x, z] of [[-12.1, this.zc], [12.1, this.zc], [-11.9, this.I.Z(7)], [11.9, this.I.Z(7)]]) put('lantern', x, 0, z, 1.7, 0, 1 + sin(t * 1.4 + x) * 0.02);
    for (const c of this.L) A.get(c.k).dyn.push(this.m(c.x, c.y, c.z, c.s, c.a, c.sq + sin(t * 3 + c.id) * 0.02), null, c.st === 'wait' && c.pat / c.top < 0.25 ? 0.12 + 0.12 * sin(t * 14) : 0);
    for (const f of this.fly) { if (f.t < 0) { A.get(f.k).dyn.push(this.m(f.x0, 1.4 - 0.4 * MID[f.k], f.z0, KIND[f.k].s * 0.6, f.ph), null, 0); continue; } const k = f.t / 0.52, y1 = 0.8 * f.c.s; A.get(f.k).dyn.push(this.m(f.x0 + (f.c.x - f.x0) * k, 1.4 + (y1 - 1.4) * k + sin(k * PI) * 3.4, f.z0 + (f.c.z + 0.5 - f.z0) * k, KIND[f.k].s * (0.62 - 0.25 * k * k), f.ph + k * 9, 1, k * 12), null, k > 0.45 ? 0.25 : 0); }
    for (const q of this.coins) if (q.t >= 0) put('coin', q.x, q.y - 0.3, q.z, 0.72, q.a + t * 7);
    for (const p of this.plates) { const k = p.t / p.T; put('coin', p.x0 + (p.x - p.x0) * k, 1.5 * (1 - k) + sin(k * PI) * 6, p.z0 + (p.z - p.z0) * k, 1.5, t * 9, 1, 1.4); }
  }
}
export { smooth, pick };
