// 门神的身子：一张脸长在门上头，两只拳头飘着。局面里说它在干嘛，这儿照着摆。
import * as THREE from 'three';
import { toonMesh, toonMat } from './engine/toon.js';
import { damp, ease } from './engine/util.js';
import { guardGeo, guardHead, pupilGeo, fistGeo, EYES } from './models.js';
import { fistZone } from './rules.js';
import { SH } from './engine/fx.js';
export class Boss {
  constructor(G, isle, lv) {
    this.G = G; this.isle = isle; this.lv = lv; const [dx, dy] = lv.door, X = this.X = isle.X(dx), Z = this.Z = isle.Z(dy); this.mat = toonMat(); const g = this.group = new THREE.Group(); g.position.set(X, 0, Z); isle.group.add(g); this.body = toonMesh(guardGeo(), { mat: this.mat }); this.head = new THREE.Group(); this.head.position.set(0, 2.5, -1.15); this.face = toonMesh(guardHead(), { mat: this.mat }); this.head.add(this.face); this.eyes = [-1, 1].map((k) => { const e = toonMesh(pupilGeo(), { outline: false, shadow: false }); e.position.set(...EYES[k > 0 ? 1 : 0]); this.head.add(e); return e; }); g.add(this.body, this.head);
    this.fists = [-1, 1].map((k) => { const m = toonMesh(fistGeo(), { mat: this.mat }); m.scale.x = -k; isle.group.add(m); return { m, k, x: X + k * 5, y: 1.4, z: Z + 0.6, tx: 0, ty: 0, tz: 0 }; }); this.flash = 0; this.recoil = 0; this.t = 0; this.using = null; isle.box.x0 = Math.min(isle.box.x0, X - 5.6); isle.box.x1 = Math.max(isle.box.x1, X + 5.6); isle.box.tall.push([X - 2.4, 7.4, Z - 1], [X + 2.4, 7.4, Z - 1]);
    this.sync(lv.start);
  }
  sync(s) { this.s = s; if (!s[17]) { this.using = null; return; } const c = s[17] - 1, x = this.isle.X(c % this.lv.w), z = this.isle.Z((c / this.lv.w) | 0); if (!this.using) this.using = this.fists.reduce((a, b) => (Math.abs(a.x - x) < Math.abs(b.x - x) ? a : b)); this.tx = x; this.tz = z; this.down = s[18] >= 3; }
  zone() { return this.s[18] === 1 || this.s[18] === 2 ? fistZone(this.lv, this.s) : []; }
  update(dt, hero) {
    this.t += dt; const t = this.t; this.flash = Math.max(0, this.flash - dt * 3); this.recoil = Math.max(0, this.recoil - dt * 1.6); this.mat.userData.flash.value = this.flash; this.head.position.y = 2.5 + Math.sin(t * 1.7) * 0.08 - this.recoil * 0.5; this.head.rotation.z = Math.sin(t * 40) * 0.08 * this.recoil + Math.sin(t * 0.9) * 0.02; this.head.rotation.x = -0.34 - this.recoil * 0.3; const a = Math.max(-1, Math.min(1, (hero.x - this.X) / 8)); for (const [i, e] of this.eyes.entries()) { e.position.x = EYES[i][0] + a * 0.16; const h = this.hot = damp(this.hot ?? 0, this.using ? 1 : 0, 3, dt); e.material.userData.emi.value.setRGB(h * 0.9, h * 0.22, 0); } // 要砸了，眼睛先红起来
    for (const f of this.fists) { const u = f === this.using; let x = this.X + f.k * 4.9, y = 1.2 + Math.sin(t * 1.9 + f.k) * 0.18, z = this.Z + 0.5, k = 7; if (u) { x = this.tx; z = this.tz; if (this.down) { y = 0; k = 40; } else { y = 6.4 + Math.sin(t * 30) * 0.06; k = 11; } } if (f.hold) continue; f.x = damp(f.x, x, k, dt); f.y = damp(f.y, y, k, dt); f.z = damp(f.z, z, k, dt); f.m.position.set(f.x, f.y, f.z); f.rx = damp(f.rx ?? 0, u && !this.down ? 0.45 : 0, u ? 14 : 5, dt); f.m.rotation.set(f.rx, 0, u ? 0 : Math.sin(t * 1.3 + f.k * 2) * 0.05); }
  }
  /** 砸下来 */
  slam(play) { const f = this.using ?? this.fists[0], y0 = f.y, x = this.tx, z = this.tz; f.hold = true; return play.tw(0.1, (k) => { f.x = x; f.z = z; f.y = y0 * (1 - k); f.m.position.set(x, f.y, z); }, ease.inQuad).then(() => { f.hold = false; f.y = 0; const { fx, view, audio } = this.G; audio.play('boss_fist', { i: 1 + (this.beat = (this.beat ?? 0) + 1) % 2 }); view.shake(0.6); view.zoomPunch(0.04); fx.slam(x, z); }); }
  hurt() { this.flash = 1; this.recoil = 1; }
  /** 三把锁都开了：整个碎掉 */
  shatter() { const { debris, arch, fx, view, audio } = this.G, m = new THREE.Matrix4(); for (const [n, x, y, z] of [['guard', this.X, 0, this.Z], ['ghead', this.X, 2.5, this.Z - 1.15], ...this.fists.map((f) => ['gfist', f.x, f.y, f.z])]) { m.makeTranslation(x, y, z); debris.cut(arch.get(n), m, { x, y: y + 1.3, z }, { x: Math.random() - 0.5, y: 0.6, z: 0.3 }, { dir: Math.random() * 6, power: 1.7, life: 1.8, big: true }); fx.burst(x, y + 1.5, z, { n: 16, colors: [0xffd84a, 0xff9a2a], speed: [4, 14], up: [4, 14], size: [0.1, 0.26], life: [0.6, 1.2] }); fx.burst(x, y + 1.5, z, { n: 18, colors: [0x7a6aae, 0xc23a44, 0xe8a828], shape: SH.shard, r: 1.4, speed: [3, 12], up: [4, 13], size: [0.14, 0.4], life: [0.7, 1.3], g: 20 }); fx.dust(x, y + 0.6, z, 5, 1.6, 0xb8a8d8); } this.group.visible = false; for (const f of this.fists) f.m.visible = false; view.shake(1); view.zoomPunch(0.1); audio.play('boss_break'); audio.play('boss_growl', { i: 3 }); }
}
