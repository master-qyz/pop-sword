// 门神：一张石头脸长在门上头，两只拳头飘着。拳头砸空会卡在地里一会儿，刺上去就能把它扎走，再用大招砸回它脸上。
import * as THREE from 'three';
import { toonMesh, toonMat } from '../engine/toon.js';
import { guardGeo, guardHead, pupilGeo, fistGeo, EYES } from '../models.js';
import { clamp, damp, rand, ease, wrapAng } from '../engine/util.js';
import { SH } from '../engine/fx.js';
import * as MK from '../engine/marks.js';
import { KIND } from './foes.js';
const { sin, cos, hypot, atan2, PI, abs } = Math, HEAD_R = 2.3;
export class Guard {
  constructor(G, isle) {
    this.G = G; this.isle = isle; const [dx, dy] = isle.lv.door; this.X = isle.X(dx); this.Z = isle.Z(dy); this.max = 240; this.hp = this.max; this.mat = toonMat(); const g = this.group = new THREE.Group(); g.position.set(this.X, 0, this.Z); isle.group.add(g); g.add(toonMesh(guardGeo(), { mat: this.mat })); this.head = new THREE.Group(); this.head.position.set(0, 2.5, -1.15); this.head.add(toonMesh(guardHead(), { mat: this.mat })); this.eyes = [0, 1].map((i) => { const e = toonMesh(pupilGeo(), { outline: false, shadow: false }); e.position.set(...EYES[i]); this.head.add(e); return e; }); g.add(this.head);
    this.fists = [-1, 1].map((k) => { const m = toonMesh(fistGeo(), { mat: this.mat }); m.scale.x = -k; isle.group.add(m); return { m, k, id: k, x: this.X + k * 5, y: 1.4, z: this.Z + 1, st: 'idle', t: 0, r: 1.5, K: KIND.fist }; });
    this.ring = new THREE.InstancedMesh(MK.haloGeo(), MK.haloMat(), 2); this.ring.frustumCulled = false; this.ring.renderOrder = 5; this.ring.count = 0; this.ring.setColorAt(0, new THREE.Color(0xffd84a)); this.ring.setColorAt(1, new THREE.Color(0xffd84a)); G.view.scene.add(this.ring);
    this.t = 0; this.wait = 1.6; this.n = 0; this.flash = 0; this.stun = 0; this.awake = false; this.fall = 0; this.st = 'sleep'; this.arm = G.hero.form === 'hammer' ? 3 : 0;
  }
  get phase() { const k = this.hp / this.max; return k > 0.66 ? 0 : k > 0.33 ? 1 : 2; }
  face() { return { x: this.X, y: 2.6 - this.fall, z: this.Z - 0.4 + this.fall * 1.2 }; }
  stuck() { return this.fists.filter((f) => f.st === 'stuck'); }
  stabs() { return this.awake ? this.stuck() : []; }
  marks() { return this.awake ? [{ x: this.X, z: this.Z + 1.5, w: 6 }] : []; }
  reach(h, len) { return this.awake && hypot(this.X - h.x, this.Z + this.fall - h.z) - HEAD_R < len; }
  near(h, len) { const f = this.stuck().find((q) => hypot(q.x - h.x, q.z - h.z) < len); if (f) return atan2(f.x - h.x, f.z - h.z); return this.reach(h, len) ? atan2(this.X - h.x, this.Z - h.z) : null; }
  /** 被剑扫到 */
  slash(h, lo, hi, len, s) { if (!this.awake || s.bossHit || !this.reach(h, len)) return false; let q = atan2(this.X - h.x, this.Z - h.z); while (q < lo - 0.3) q += PI * 2; if (q > hi + 0.3) return false; s.bossHit = true; const ham = h.form === 'hammer'; if (ham && this.arm > 0) { this.shed(s.slam ? 2 : 1); return true; } this.dmg((0.5 + len / 30) * (h.fiery ? 1.5 : 1) * (this.stun > 0 ? 1.6 : 0.5) * (ham ? h.fe.dmg * (s.slam ? 2.4 : 1.5) : 1), false); const a = q, p = { x: this.X - sin(a) * 1.4, z: this.Z - cos(a) * 1.4 + 0.3 }; this.G.fx.hit(p.x, 1.8, p.z, a, 0xffd84a, 2); this.G.audio.play('clang', { v: 0.7 }); return true; }
  /** 大锤砸塌几层石甲 */
  shed(n) { const { G } = this; for (; n > 0 && this.arm > 0; n--) { this.arm--; const x = this.X + [-1.75, 1.75, 0][this.arm], z = this.Z + 1.8; G.fx.burst(x, 2, z, { n: 16, colors: [0x9a8ab8, 0xc8bcd8, 0xffd84a], shape: SH.shard, ang: 0, spread: 1.2, speed: [4, 12], up: [4, 11], size: [0.16, 0.4], life: [0.6, 1.1], g: 22 }); G.fx.dust(x, 1.2, z, 5, 0.9, 0xe4d8c8); } this.am = 0.12; this.recoil = 1; this.flash = 0.6; G.view.shake(0.6); G.hold(0.08); G.audio.play('crumble', { i: 1 }); G.audio.play('boss_growl', { i: 0 }); if (!this.arm) { G.audio.play('ready'); G.fx.ring(this.X, this.Z + 2, 6, { color: 0xffd84a, life: 0.5 }); if (!this.told) { this.told = true; G.hud.say('石甲砸光了，它现在怕疼', 2.4); } } }
  /** 被刺到：卡在地里的拳头扎走，脸挨一下 */
  stab(h, st, len) {
    if (!this.awake) return null; const s = sin(st.ang), c = cos(st.ang); for (const f of this.stuck()) { const dx = f.x - h.x, dz = f.z - h.z, al = dx * s + dz * c, sd = abs(dx * c - dz * s); if (al > -0.6 && al < len + 0.9 && sd < 1.6) { f.st = 'gone'; f.t = 0; f.m.visible = false; this.G.game.tell('fist'); this.dmg(4, false); return { k: 'fist', x: f.x, z: f.z, y: 0, K: KIND.fist }; } }
    if (!st.boss && this.reach(h, len)) { const dx = this.X - h.x, dz = this.Z - h.z; if (abs(wrapAng(atan2(dx, dz) - st.ang)) < 0.6) { st.boss = true; this.dmg(6, false); this.G.fx.hit(this.X, 1.8, this.Z + 0.8, st.ang, 0xffd84a, 1); this.G.audio.play('clang'); } } return null;
  }
  blast(x, z, r, n, seen) { if (!this.awake || seen?.has(this) || hypot(this.X - x, this.Z + this.fall - z) - HEAD_R > r) return; seen?.add(this); this.dmg(n, true); }
  /** 拳头砸回脸上：整张脸耷拉下来，挨多少疼一倍 */
  smack(n) { if (this.arm > 0) this.shed(3); this.dmg(n, true); this.stun = 4.2; this.G.fx.slam(this.X, this.Z + 1.2, 5); this.G.view.shake(1); this.G.view.zoomPunch(0.08); this.G.hold(0.12); this.G.audio.play('boss_break'); this.G.audio.play('boss_growl', { i: 2 }); for (const f of this.fists) if (f.st !== 'gone') { f.st = 'idle'; f.t = 0; this.un(f); } this.wait = 1.4; }
  dmg(n, big) { if (this.hp <= 0) return; if (this.arm > 0) n *= 0.35; if (this.stun > 0) n *= 1.8; const was = this.phase; this.hp -= n; this.flash = 1; this.recoil = big ? 1 : 0.35; if (big) { this.G.view.shake(0.4); this.G.audio.play('boss_growl', { i: 0 }); this.G.fx.burst(this.X, 2, this.Z + 1, { n: 18, colors: [0x7a6aae, 0xc23a44, 0xe8a828], shape: SH.shard, ang: 0, spread: 1.3, speed: [4, 13], up: [4, 12], size: [0.12, 0.34], life: [0.6, 1.1], g: 22 }); } if (this.hp <= 0) { this.hp = 0; this.down(); return; } if (this.phase !== was) { this.G.audio.play('boss_growl', { i: 3 }); this.G.view.shake(0.8); this.wait = 0.8; this.next = 'spit'; if (this.G.hero.form === 'hammer') this.re = true; this.G.fx.ring(this.X, this.Z + 2, 9, { color: 0xff8a6a, life: 0.6 }); } }
  /** 勇者倒下重来：血回到这一阶段的顶 */
  again() { this.re = false; this.arm = this.G.hero.form === 'hammer' ? 3 : 0; this.hp = this.max * [1, 0.66, 0.33][this.phase]; this.stun = 0; this.wait = 1.4; this.next = 'spit'; for (const f of this.fists) { this.un(f); f.st = 'idle'; f.t = 0; f.m.visible = true; } }
  un(f) { if (f.warn) { f.warn.cancelled = true; f.warn = null; } }
  down() { for (const f of this.fists) this.un(f); this.awake = false; this.st = 'down'; this.ring.count = 0; this.G.foes.rout(); this.G.game.finish(); }

  update(dt) {
    this.t += dt; const { G } = this, H = G.hero, t = this.t; this.flash = Math.max(0, this.flash - dt * 4); this.am = Math.max(0, (this.am ?? 0) - dt); this.recoil = Math.max(0, (this.recoil ?? 0) - dt * 2.2); this.stun = Math.max(0, this.stun - dt); if (this.re && this.stun <= 0 && this.hp > 0) { this.re = false; this.arm = 3; this.am = 0.3; G.audio.play('dock', { i: 0 }); } /* 晕着的时候不长石甲，醒了才长 */ this.mat.userData.flash.value = this.flash * 0.7; this.fall = damp(this.fall, this.stun > 0 || this.st === 'down' ? 1.1 : 0, 6, dt);
    const a = clamp((H.x - this.X) / 8, -1, 1), hot = this.fists.some((f) => f.st === 'raise' || f.st === 'side') ? 1 : 0; this.hot = damp(this.hot ?? 0, hot, 6, dt); this.head.position.set(sin(t * 34) * 0.12 * this.recoil, 2.5 + sin(t * 1.7) * 0.08 - this.recoil * 0.4 - this.fall * 1.1, -1.15 + this.fall * 1.3 + (this.spitT > 0 ? 0.5 : 0)); this.head.rotation.set(-0.34 + this.fall * 0.5 - this.recoil * 0.25, a * 0.22, sin(t * 40) * 0.07 * this.recoil + sin(t * 0.9) * 0.02 + this.fall * 0.16); this.eyes.forEach((e, i) => { e.position.x = EYES[i][0] + a * 0.16; e.material.userData.emi.value.setRGB(this.hot * 0.9, this.hot * 0.2, 0); }); this.spitT = Math.max(0, (this.spitT ?? 0) - dt);
    if (this.awake && !H.dead && !G.game.quiet && this.stun <= 0 && !H.busy) { this.wait -= dt; if (this.wait <= 0) this.pick(); }
    for (const f of this.fists) this.fist(f, dt, H);
    let n = 0; const M = this.M4 ??= new THREE.Matrix4(); for (const f of this.stuck()) { const s = 2.6 + 0.15 * sin(t * 9); M.makeScale(s, 1, s).setPosition(f.x, 0.07, f.z); this.ring.setMatrixAt(n++, M); G.foes.stars(f.x, 3, f.z, 1.5, 0); } this.ring.count = n; this.ring.instanceMatrix.needsUpdate = true; if (this.stun > 0) G.foes.stars(this.X, 4.4, this.Z + 0.6, 2.4, 0);
  }
  pick() {
    const { G } = this, p = this.phase, idle = this.fists.filter((f) => f.st === 'idle' && f.t > 0.5), n = this.n++, few = G.foes.alive < 4; const plan = this.next ?? (few && n % 2 ? 'spit' : ['slam', 'slam', 'spit', 'side', 'slam', 'spit'][n % 6]); this.next = null;
    if (plan === 'spit' || !idle.length) { if (G.foes.alive > 13) { this.wait = 0.8; return; } this.spit(p); this.wait = 2 - p * 0.3; return; }
    const H = G.hero; idle.sort((a, b) => abs(a.x - H.x) - abs(b.x - H.x)); if (plan === 'side') { this.go(idle[0], 'side'); this.wait = 2.3 - p * 0.45; } else { this.go(idle[0], 'raise'); if (p >= 1 && idle[1] && (p === 2 || n % 3 === 0)) { this.go(idle[1], 'raise'); idle[1].lag = 0.45; } this.wait = 2 - p * 0.45; }
  }
  go(f, st) { f.st = st; f.t = 0; f.lag = 0; f.lock = false; this.G.audio.play('boss_growl', { i: 0, v: 0.7 }); }
  /** 吐一口怪出来 */
  spit(p) { const { G } = this, big = ['boar', 'frog', 'fire'][this.n % 3], L = [...Array(6 + p).fill('jelly'), big]; if (p === 2) L.push(['fire', 'boar', 'frog'][this.n % 3]); this.spitT = 0.6; this.recoil = 0.5; G.audio.play('boss_growl', { i: 1 }); G.fx.burst(this.X, 1.8, this.Z + 1.4, { n: 14, color: 0xe4d8f0, ang: 0, spread: 0.9, speed: [3, 9], up: [1, 4], size: [0.5, 1], life: [0.4, 0.8], shape: SH.puff, g: 0, drag: 2, grow: true }); L.forEach((k, i) => { const f = G.foes.add(k, this.X + rand(-0.8, 0.8), this.Z + 2, { y: 1.8, st: 'air', hard: 1.5 + p * 0.25 }), a = (i / (L.length - 1) - 0.5) * 2.1, d = rand(5, 12); G.foes.fling(f, a, d, false); f.vy = rand(9, 12); f.vx *= 0.55; f.vz *= 0.55; }); }
  fist(f, dt, H) {
    const { G } = this, p = this.phase; f.t += dt; const m = f.m; let rx = 0, sq = 1;
    if (f.st === 'idle' || f.st === 'gone') { f.x = damp(f.x, this.X + f.k * 5, 5, dt); f.y = damp(f.y, 1.2 + sin(this.t * 1.9 + f.k) * 0.18 - this.fall * 0.8, 5, dt); f.z = damp(f.z, this.Z + 1, 5, dt); if (f.st === 'gone' && f.t > 7 && !H.pax.some((q) => q.k === 'fist')) { f.st = 'idle'; f.t = 0; f.y = 9; m.visible = true; } }
    else if (f.st === 'raise') { const T = 0.75 - p * 0.1 + f.lag, W = 0.6 - p * 0.05; if (f.t < T) { f.tx = clamp(H.x + H.cx * 0.25, this.X - 11, this.X + 11); f.tz = Math.max(this.Z + 3.4, H.z + H.cz * 0.25); f.x = damp(f.x, f.tx, 9, dt); f.z = damp(f.z, f.tz, 9, dt); f.y = damp(f.y, 5.6, 8, dt); } else { if (!f.lock) { f.lock = true; f.warn = G.fx.warn('circle', f.tx, f.tz, { r: 2.7, life: W + 0.1 }); } f.x = damp(f.x, f.tx, 16, dt); f.z = damp(f.z, f.tz, 16, dt); f.y = 5.6 + sin(this.t * 40) * 0.08 + 0.6 * (f.t - T); if (f.t > T + W) { f.st = 'drop'; f.t = 0; f.y0 = f.y; } } rx = 0.4; }
    else if (f.st === 'drop') { const k = Math.min(1, f.t / 0.1); f.y = f.y0 * (1 - ease.inQuad(k)); if (k >= 1) { f.y = 0; f.warn = null; f.st = 'stuck'; f.t = 0; G.fx.slam(f.x, f.z, 4); G.view.shake(0.65); G.audio.play('boss_fist', { i: 1 + (this.n % 2) }); if (hypot(H.x - f.x, H.z - f.z) < 2.75) H.hit(atan2(H.x - f.x, H.z - f.z), f); for (const q of [...G.foes.L]) if (hypot(q.x - f.x, q.z - f.z) < 2.6) G.foes.hurt(q, 1, atan2(q.x - f.x, q.z - f.z), 2, { how: 'boss' }); G.game.tell('stuck'); } }
    else if (f.st === 'stuck') { f.y = f.t > 2.2 ? sin(f.t * 40) * 0.05 : -0.1; if (f.t > 3) { f.st = 'idle'; f.t = 0; } }
    else if (f.st === 'side') { const x0 = this.X + f.k * 14.5; if (f.t < 0.9) { if (f.t < 0.45) f.tz = clamp(H.z, this.Z + 4, this.Z + 19); f.x = damp(f.x, x0, 8, dt); f.z = damp(f.z, f.tz ?? H.z, 10, dt); f.y = damp(f.y, 0.2, 8, dt); if (f.t > 0.45 && !f.lock) { f.lock = true; f.warn = G.fx.warn('line', x0, f.tz, { len: 29, half: 1.35, ang: f.k > 0 ? -PI / 2 : PI / 2, life: 0.55 }); } } else { const k = Math.min(1, (f.t - 0.9) / 0.6); if (f.warn) { f.warn = null; G.audio.play('dash'); } f.x = x0 - f.k * 29 * ease.inQuad(k); f.z = f.tz; if (abs(H.x - f.x) < 1.8 && abs(H.z - f.z) < 1.7) H.hit(f.k > 0 ? -PI / 2 : PI / 2, f); G.fx.dust(f.x, 0.2, f.z, 2, 0.9); if (k >= 1) { f.st = 'idle'; f.t = 0; } } }
    m.position.set(f.x, f.y, f.z); m.rotation.set(rx, 0, f.st === 'side' ? -f.k * 0.5 : 0); m.scale.set(-f.k * (2 - sq), sq, 2 - sq);
  }
  /** 一剑到底：左右两半，跟着整个碎掉 */
  shatter() { const { G } = this, m = new THREE.Matrix4(); G.debris.cut(G.arch.get('ghead'), m.makeTranslation(this.X, 1.4, this.Z), { x: this.X, y: 2, z: this.Z }, { x: 1, y: 0, z: 0 }, { dir: PI / 2, power: 1.6, life: 2.4, big: true }); G.debris.cut(G.arch.get('guard'), m.makeTranslation(this.X, 0, this.Z), { x: this.X, y: 1, z: this.Z }, { x: 1, y: 0.1, z: 0 }, { dir: PI / 2, power: 1.2, life: 2.2, big: true }); for (const f of this.fists) { G.debris.cut(G.arch.get('gfist'), m.makeTranslation(f.x, f.y, f.z), { x: f.x, y: f.y + 1, z: f.z }, { x: 0.3, y: 1, z: 0.2 }, { dir: rand(6), power: 1.6, life: 1.8, big: true }); f.m.visible = false; } this.group.visible = false; for (let i = 0; i < 4; i++) G.fx.burst(this.X + rand(-3, 3), 2, this.Z + rand(-1, 1), { n: 18, colors: [0xffd84a, 0xff9a2a, 0x7a6aae, 0xc23a44], shape: i % 2 ? SH.shard : SH.star, r: 1.6, speed: [4, 15], up: [5, 16], size: [0.14, 0.4], life: [0.7, 1.5], g: 18 }); G.fx.breach(this.X, this.Z, 0, 10); G.view.shake(1); G.view.zoomPunch(0.12); G.audio.play('boss_break'); G.audio.play('crumble', { i: 1 }); G.audio.play('boss_growl', { i: 3 }); }
  dispose() { for (const f of this.fists) this.un(f); this.G.view.scene.remove(this.ring); }
}
