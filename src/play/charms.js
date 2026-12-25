// 大家伙给的本事：拔起来就一直在，不用按。拔起来的东西缩成一串，挂在剑柄后头，抡剑时跟着甩。
// 有哪些、各叫什么在 content/bigs.js；数值开关在 play/stats.js；这里管它们真的干活、和看得见。
import * as THREE from 'three';
import { K, bubbleMesh } from '../render/glyphs.js';
import { merge, box, cone, cyl, ext, ico, sph } from '../render/geo.js';
import { BIGS } from '../content/bigs.js';
import { TAU, angOf, clamp, clamp01, damp, dampAng, dist2, ease, lerp } from '../core/util.js';

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), P = new THREE.Vector3(), S = new THREE.Vector3(), V = new THREE.Vector3();
const col = (h) => new THREE.Color(h), WHITE = col(0xffffff), CYAN = col(0x6fe9ff), CREAM = col(0xfff3b8), GOLD = col(0xffc93a), EARTH = col(0xe8c08a), MUD = col(0x6b3f16), DULL = col(0x8a8fa8);
const PULL = { rip: 0.18, fly: 0.62 };   // 拔起来：先绷住、晃两下，再连根飞起来

function defineArch(arch) {
  const HX = Math.PI / 2;
  arch.define('orbblade', () => merge([
    { g: ext([[-0.34, 0], [-0.5, 0.55], [-0.42, 0.78], [0, 1], [0, 0]], 0.3, 0), c: 0xffffff, r: [HX, 0, 0] }, { g: ext([[0, 0], [0, 1], [0.42, 0.78], [0.5, 0.55], [0.34, 0]], 0.3, 0), c: 0x9adcf5, r: [HX, 0, 0] },
    { g: box(0.16, 0.36, 0.62), c: 0x4ac8ff, p: [0, 0, 0.33] },
  ]), { max: 8, cut: 0xffffff });
  arch.define('orbhilt', () => merge([
    { g: cone(0.17, 0.72, 6), c: 0xffc93a, ct: 0xffe88a, p: [0.36, 0, 0.08], r: [0, 0, -1.35] }, { g: cone(0.17, 0.72, 6), c: 0xffc93a, ct: 0xffe88a, p: [-0.36, 0, 0.08], r: [0, 0, 1.35] },
    { g: cyl(0.13, 0.15, 0.62, 8), c: 0x4a3fd0, ct: 0x7a6af0, p: [0, 0, -0.36], r: [HX, 0, 0] }, { g: sph(0.24, 10, 8), c: 0x7af6ff, p: [0, 0.06, 0.02] }, { g: sph(0.2, 10, 8), c: 0xffc93a, p: [0, 0, -0.74] },
  ]), { max: 8, cut: 0xffffff });
  arch.define('feather', () => merge([
    { g: ext([[0, 0], [0.16, 0.35], [0.2, 0.7], [0, 1.25], [-0.2, 0.7], [-0.16, 0.35]], 0.06, 0.015), c: 0xffa52a, ct: 0xffe14a, r: [HX, 0, 0] },
    { g: ext([[0, 0.12], [0.08, 0.45], [0, 0.95], [-0.08, 0.45]], 0.1, 0), c: 0xffffff, ct: 0xfff3b0, r: [HX, 0, 0] },
  ]), { max: 24, cut: 0xffffff, shadow: false });
  // 小精灵：戴蘑菇帽的小人，背上两对翅膀
  arch.define('sprite', () => merge([
    { g: ico(0.34, 2), c: 0xffe2c4, ct: 0xfff4e4, p: [0, 0.62, 0] }, { g: cone(0.26, 0.5, 8), c: 0x2fae8a, ct: 0x7ff0c0, p: [0, 0.22, 0] }, { g: sph(0.42, 12, 6), c: 0xff6ac4, ct: 0xffa8e0, p: [0, 0.86, 0], s: [1, 0.62, 1] },
    ...[[0.2, 0.98, 0.26], [-0.22, 0.98, 0.18], [0.02, 1.1, -0.1]].map((p) => ({ g: sph(0.09, 6, 5), c: 0xffffff, p })), ...[-1, 1].map((s) => ({ g: sph(0.055, 6, 5), c: 0x2a1c50, p: [s * 0.13, 0.62, 0.31] })),
    ...[-1, 1].flatMap((s) => [{ g: ico(0.4, 1), c: 0xbff6ff, ct: 0xffffff, p: [s * 0.52, 0.62, -0.24], r: [0, 0, s * -0.5], s: [1, 0.62, 0.12] }, { g: ico(0.26, 1), c: 0xbff6ff, ct: 0xffffff, p: [s * 0.4, 0.28, -0.22], r: [0, 0, s * 0.4], s: [1, 0.6, 0.12] }]),
  ]), { max: 2, cut: 0xffffff });
}

export class Charms {
  constructor(G, moves) {
    this.G = G; this.mv = moves; defineArch(G.arch); this.bubble = bubbleMesh(G.view.scene); this.fly = null; this.tail = [];
    G.bus.on('swing', (w) => this.twice(w)); G.bus.on('prehurt', (e) => this.block(e)); G.bus.on('predeath', (e) => this.rebirth(e)); G.bus.on('dashEnd', (d) => this.slip(d)); G.bus.on('kill', ({ e }) => { if (G.stats.gild && !e.minion) G.pickups.drop(e.x, e.z, { coin: G.stats.gild }); });
  }
  reset() { this.orbA = this.orbK = this.orbT = 0; this.guardT = 1; this.guardUp = false; this.guardK = 0; this.wingT = 9; this.elf = null; this.fly = null; this.tail.length = 0; }

  // ———————————— 干活 ————————————
  /** 转整圈的那一刀多转一圈。转完头一圈，砍过的又能再砍一次 */
  twice(w) { if (!this.G.stats.twice || w.kind !== 'spin') return; w.to += w.to - w.from; w.dur *= 1.45; this.mv.later(w.wind + w.dur * 0.32, () => { w.hits.clear(); w.hits2?.clear(); }); }
  block(ev) {
    const G = this.G, h = G.hero, mv = this.mv; if (ev.cancel || !this.guardUp) return; ev.cancel = true; this.guardUp = false; this.guardT = 12; const r = 3 * G.stage.def.size + G.sword.len * 0.2;
    G.time.hitstop(0.09); G.view.shake(0.4); G.audio.play('parry', { x: h.x }); G.audio.play('shield'); mv.mark(K.ring, h.x, h.z, 0, r * 1.2, r * 1.2, 0.4, WHITE, CYAN, { q: 0.72, grow: true }); mv.smite(mv.circle(h.x, h.z, r), { kind: 'guard', dmg: mv.base, x: h.x, z: h.z, knock: 2.4 }); G.shots.cut(mv.circle(h.x, h.z, r));
  }
  rebirth(ev) {
    const G = this.G, h = G.hero, mv = this.mv; if (ev.cancel || !G.stats.revive || G.run.revived) return; ev.cancel = true; G.run.revived = true; h.hp = Math.min(h.maxHp, 2); h.iframe = 3; this.wingT = 0; const r = 6 * G.stage.def.size + G.sword.len * 0.3;
    G.time.slow(0.15, 0.7); G.view.shake(0.8); G.audio.play('revive'); G.ui.flash?.('#ffe9a0', 0.2); mv.mark(K.ring, h.x, h.z, 0, r, r, 0.6, CREAM, GOLD, { q: 0.7, grow: true }); mv.later(0.08, () => mv.smite(mv.circle(h.x, h.z, r), { kind: 'phoenix', dmg: mv.base * 4, x: h.x, z: h.z, knock: 3 })); G.bus.emit('revived');
  }
  /** 闪过去的一路留下一道斩 */
  slip(d) {
    const G = this.G, h = G.hero, mv = this.mv; if (!G.stats.shadow || G.game.state !== 'play') return; const L = G.sword.shown, a = d.a, ex = 0.6 + L * 0.25, len = Math.hypot(h.x - d.x0, h.z - d.z0) + ex * 2, hw = 0.8 * mv.U + L * 0.05, x = d.x0 - Math.sin(a) * ex, z = d.z0 - Math.cos(a) * ex;
    mv.mark(K.slash, x + Math.sin(a) * len / 2, z + Math.cos(a) * len / 2, a, hw * 0.8, len / 2, 0.3, WHITE, CYAN, { y: 0.95 }); mv.later(0.05, () => { const test = mv.seg(x, z, a, len, hw); mv.smite(test, { kind: 'shadow', dmg: mv.base * 2.4, ang: a, knock: 0.6 }); G.shots.cut(test); }); G.audio.play('thrust', { len: L });
  }
  orbits(dt) {
    const G = this.G, n = G.stats.orbit, h = G.hero, s = G.stage.def.size, mv = this.mv; this.orbK = damp(this.orbK, n && G.game.state === 'play' ? 1 : 0, 6, dt); if (this.orbK < 0.05) return; this.orbR = (1.5 + 0.5 * s) * s; this.orbA += dt * 4.2; if ((this.orbT -= dt) > 0) return; this.orbT = 0.12;
    for (let i = 0; i < n; i++) { const a = this.orbA + i / n * TAU, r = this.orbR; mv.smite(mv.circle(h.x + Math.sin(a) * r, h.z + Math.cos(a) * r, 0.7 * s), { kind: 'orbit', dmg: mv.base * 0.35, x: h.x, z: h.z, knock: 0.5 }); }
  }
  /** 小精灵：平时飘在肩后，隔一会儿自己扑出去撞一下最近的 */
  sprite(dt) {
    const G = this.G, h = G.hero, mv = this.mv; if (!G.stats.elf) return; const f = this.elf ??= { x: h.x, z: h.z, a: 0, cd: 1, go: null, u: 0 }, a = h.face + 2.2, r = 1.5 * h.scale, hx = h.x + Math.sin(a) * r, hz = h.z + Math.cos(a) * r;
    if (f.go) {
      const g = f.go; f.u += dt / 0.34; if (g.t.alive) { g.x = g.t.x; g.z = g.t.z; } const k = f.u < 0.45 ? ease.inQuad(f.u / 0.45) : 1 - ease.outQuad(clamp01((f.u - 0.45) / 0.55)), x0 = f.u < 0.45 ? g.x0 : hx, z0 = f.u < 0.45 ? g.z0 : hz; f.x = lerp(x0, g.x, k); f.z = lerp(z0, g.z, k); f.a = angOf(g.x - h.x, g.z - h.z);
      if (f.u >= 0.45 && !g.hit) { g.hit = true; const R = 0.9 * mv.U; if (mv.smite(mv.circle(g.x, g.z, R), { kind: 'elf', dmg: mv.base * 2.6, x: h.x, z: h.z, knock: 1.2 })) { G.fx.burst(g.x, 1, g.z, { n: 4, color: 0xfff6b0, speed: [3, 8], up: [2, 6], size: [0.2, 0.36], shape: 1, life: [0.15, 0.3] }); mv.snd('hit', 0.05, { x: g.x }); } } if (f.u >= 1) f.go = null; return;
    }
    f.x = damp(f.x, hx, 7, dt); f.z = damp(f.z, hz, 7, dt); f.a = dampAng(f.a, h.face, 8, dt); if (G.game.state !== 'play' || (f.cd -= dt) > 0) return; const t = mv.prey(1, G.sword.reach + 6 * G.stage.def.size)[0]; if (t.none) { f.cd = 0.2; return; } f.cd = 1.1; f.u = 0; f.go = { t, x0: f.x, z0: f.z, x: t.x, z: t.z };
  }
  update(dt) {
    const G = this.G; this.wingT += dt; this.orbits(dt); this.sprite(dt); const g = G.stats.guard; if (g && !this.guardUp && G.game.state === 'play' && (this.guardT -= dt) <= 0) { this.guardUp = true; G.audio.play('shield'); } this.guardK = damp(this.guardK, g && this.guardUp ? 1 : 0, 9, dt);
  }

  // ———————————— 画 ————————————
  /** 一座大家伙，不管原来多大都缩放到 size 高。风车的扇叶一直在转 */
  model(def, x, y, z, size, ang, tilt, sq, flash, tint) {
    const A = this.G.arch; if (!A.has(def.arch)) return; const a = A.get(def.arch), k = size / Math.max(a.box.max.y, (a.box.max.x - a.box.min.x) * 0.95); a.dyn.push(M.compose(P.set(x, y, z), Q.setFromEuler(E.set(tilt, ang, 0)), S.set(k / Math.sqrt(sq), k * sq, k / Math.sqrt(sq))), null, flash, tint);
    if (def.arch === 'p_mill') { V.set(0, 5.32 * k * sq, 2.14 * k).applyQuaternion(Q); A.get('p_sail').dyn.push(M.compose(P.set(x + V.x, y + V.y, z + V.z), Q.multiply(Q2.setFromEuler(E.set(0, 0, this.G.time.real * 2.2))), S.setScalar(k)), null, flash, tint); }
  }
  /** 停住时立在场边那座。压到线就绷着劲晃 */
  stand(def, x, z, r, hot, ok) { const t = this.G.time.real; this.model(def, x, 0, z, r * 3, -0.4 + (hot && ok ? Math.sin(t * 34) * 0.03 : 0), 0, hot && ok ? 1.05 + 0.03 * Math.sin(t * 16) : 1, hot && ok ? 0.12 : 0, ok ? undefined : DULL); }
  /** 连根拔起 */
  pull(def, x, z, r) { const G = this.G; this.fly = { def, x, z, r, t0: G.time.real, ripped: false }; G.audio.play('emerge', { x }); G.view.shake(0.4); }
  get size() { return 0.82 * this.G.hero.scale; }
  render() {
    const G = this.G, A = G.arch, h = G.hero, mv = this.mv, g = mv.glyph, s = G.stage?.def.size ?? 1, now = G.time.real, out = h.alive && h.visible !== false;
    const n = G.stats.orbit; if (n && this.orbK > 0.05 && h.alive) for (let i = 0; i < n; i++) { const a = this.orbA + i / n * TAU, R = this.orbR, W = 0.7 * s, x = h.x + Math.sin(a) * R, z = h.z + Math.cos(a) * R, len = 1.5 * s * this.orbK * mv.hush(x, z, s * 0.5); Q.setFromEuler(E.set(-0.05, a + 0.62, 0)); A.get('orbblade').dyn.push(M.compose(P.set(x, 1.05 * h.scale, z), Q, S.set(W, W, len)), null, 0); A.get('orbhilt').dyn.push(M.compose(P, Q, S.setScalar(W * 1.1)), null, 0); }
    const bub = this.bubble; bub.visible = this.guardK > 0.03 && h.alive && !h.frozen; if (bub.visible) { const r = 1.18 * h.scale * this.guardK; bub.position.set(h.x, h.y + 0.95 * h.scale, h.z); bub.scale.setScalar(r); bub.material.uniforms.uT.value = G.time.now; bub.material.uniforms.uA.value = this.guardK; }
    const f = this.elf; if (f && G.stats.elf && h.alive && !h.frozen) { const k = 0.85 * h.scale, y = (1.1 + Math.sin(now * 5) * 0.12) * h.scale; if (f.go) g.add(K.comet, f.x - Math.sin(f.a) * k * (f.go.hit ? -1 : 1), y, f.z - Math.cos(f.a) * k * (f.go.hit ? -1 : 1), f.a + (f.go.hit ? Math.PI : 0), k * 0.4, k * 1.6, 0, WHITE, CREAM, 0.7); A.get('sprite').dyn.push(M.compose(P.set(f.x, y, f.z), Q.setFromEuler(E.set(f.go ? 0.5 : 0.1, f.a, Math.sin(now * 40) * 0.05)), S.setScalar(k)), null, 0); }
    if (this.wingT < 1.7) this.wings(A.get('feather').dyn);
    if (h.alive) this.string(now);
  }
  /** 剑柄后头那一串。越往后跟得越慢，抡起来甩成一条弧 */
  string(now) {
    const G = this.G, h = G.hero, L = G.run.bigs, F = this.fly, d = this.size; let r = 0.95 * h.scale + d * 0.35;
    L.forEach((id, i) => {
      const def = BIGS[id]; if (!def) return; const t = this.tail[i] ??= { a: G.sword.ang + Math.PI }; t.a = dampAng(t.a, (i ? this.tail[i - 1].a : G.sword.ang + Math.PI), 26 - i * 3, Math.min(0.05, now - (t.at ?? now))); t.at = now;
      const x = h.x + Math.sin(t.a) * r, z = h.z + Math.cos(t.a) * r, y = h.y + 0.35 * h.scale; r += d * 0.92; if (F?.def === def) return this.soar(F, x, y, z, d, now); this.model(def, x, y, z, d, -0.35, 0, 1 + (t.pop ?? 0) * Math.sin(now * 30) * 0.3, 0); t.pop = Math.max(0, (t.pop ?? 0) - 0.03);
    });
  }
  /** 拔起来飞到剑柄后头：绷住、连根拔出、翻着跟头越飞越小 */
  soar(F, x, y, z, d, now) {
    const G = this.G, g = this.mv.glyph, t = now - F.t0, u = clamp01((t - PULL.rip) / PULL.fly), R = F.r;
    if (t < PULL.rip) { const k = t / PULL.rip; g.add(K.furrow, F.x, 0.08, F.z, 0.5, R * 0.35, R * 1.5 * k, 0.3, EARTH, MUD, 1, 2); g.add(K.furrow, F.x, 0.08, F.z, 2.1, R * 0.35, R * 1.5 * k, 0.3, EARTH, MUD, 1, 4); this.model(F.def, F.x + Math.sin(now * 90) * R * 0.05, 0, F.z, R * 3, -0.4 + Math.sin(now * 70) * 0.05, 0, 1 + 0.28 * k, 0.1); return; }
    if (!F.ripped) { F.ripped = true; G.view.shake(1); G.view.zoomPunch(0.08); G.audio.play('landmark'); G.audio.play('slam', { x: F.x }); G.fx.burst(F.x, 0.4, F.z, { n: 16, colors: [0x6b3f16, 0xa87848, 0xe8c08a], speed: [R * 2, R * 6], up: [R * 3, R * 8], size: [0.14 * R, 0.3 * R], shape: 2, g: 24, life: [0.4, 0.8] }); G.fx.dust(F.x, 0.2, F.z, 8, R); }
    if (t < PULL.rip + 0.45) { const q = (t - PULL.rip) / 0.45; g.add(K.ring, F.x, 0.08, F.z, 0, R * (1 + q * 1.4), R * (1 + q * 1.4), q, EARTH, MUD, 1, 0.68); g.add(K.furrow, F.x, 0.08, F.z, 0.5, R * 0.35, R * 1.5, 0.6 + q * 0.4, EARTH, MUD, 1, 2); g.add(K.furrow, F.x, 0.08, F.z, 2.1, R * 0.35, R * 1.5, 0.6 + q * 0.4, EARTH, MUD, 1, 4); }
    const e = ease.inOutCubic(u), D = Math.hypot(x - F.x, z - F.z), top = Math.max(R * 3, D * 0.45); this.model(F.def, lerp(F.x, x, e), lerp(0, y, e) + Math.sin(Math.min(1, u * 1.05) * Math.PI) * top, lerp(F.z, z, e), lerp(R * 3, d, ease.inQuad(u)), -0.4 + ease.outQuad(u) * TAU, -Math.sin(u * Math.PI) * 0.5, 1 + 0.3 * (1 - u) * Math.cos(u * 14), 0.1 * (1 - u));
    if (u >= 1) { this.fly = null; const i = G.run.bigs.indexOf(F.def.id); if (this.tail[i]) this.tail[i].pop = 1; G.audio.play('forge'); G.view.shake(0.3); G.sword.pulse = 0; G.fx.stars(x, y + d, z, 8); }
  }
  wings(b) { const h = this.G.hero, t = this.wingT, open = ease.outBack(clamp(t / 0.3, 0, 1)) * (t > 1.35 ? 1 - (t - 1.35) / 0.35 : 1), flap = Math.sin(t * 9) * 0.22 * clamp(1.4 - t, 0, 1), k = h.scale * 2.1; for (let side = -1; side <= 1; side += 2) for (let i = 0; i < 8; i++) { const u = i / 7, a = h.face + Math.PI + side * (0.5 + u * 1.1 * open + flap); Q.setFromEuler(E.set(-0.5 - u * 0.35, a, 0)); b.push(M.compose(P.set(h.x, 1.3 * h.scale, h.z), Q, S.setScalar(k * (0.6 + 0.6 * (1 - u)) * open)), null, 0.3); } }
}
