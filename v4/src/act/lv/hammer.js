// 门神扔过来的石拳头。落地卡在土里，斩一下或刺一下，它就套在剑尖上，剑成了大锤：慢、重，第三下照直砸，落点一圈全掀翻。
// 有了大锤，石门也砸得动；门神脸前头浮着三层石甲，一锤砸塌一层，塌光了才真疼。
import * as THREE from 'three';
import { clamp, rand, ease, wrapAng } from '../../engine/util.js';
import { SH } from '../../engine/fx.js';
const { sin, cos, hypot, atan2, PI, abs } = Math, M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), E = new THREE.Euler(0, 0, 0, 'YXZ');
/** 三层石甲挂在脸前头哪儿：左右、高低、前后、多大、转多少 */
const PLATE = [[-1.7, 2.9, 1.7, 1.35, 0.5], [1.7, 2.9, 1.7, 1.35, 2.4], [0, 1.5, 2.2, 1.5, 4.1]], HUE = new THREE.Color(0.95, 0.78, 1.5);
export class Hammer {
  constructor(G, from) { this.G = G; this.t = 0; this.from = from; this.f = null; this.wait = 1.6; }
  update(dt) {
    const { G } = this, H = G.hero; this.t += dt; if (H.form === 'hammer') return; const f = this.f;
    if (!f) { if (G.game.zone < 2) return; if ((this.wait -= dt) > 0) return; let x = H.x, z = H.z - 4.4; for (let i = 0; i < 12 && !G.world.walk(x, z); i++) { z += 0.6; x *= 0.8; } this.f = { x, z, y: 30, vy: 0, st: 'fall', t: 0, sq: 1 }; G.fx.warn('circle', x, z, { r: 2.2, life: 1.15 }); G.audio.play('boss_growl', { i: 3 }); G.view.shake(0.3); return; }
    f.t += dt; f.sq += (1 - f.sq) * Math.min(1, dt * 9);
    if (f.st === 'fall') { f.y = 30 * (1 - ease.inQuad(clamp(f.t / 1.1, 0, 1))); if (f.t >= 1.1) { f.y = 0; f.st = 'stuck'; f.sq = 0.6; G.fx.slam(f.x, f.z, 3.6); G.view.shake(0.8); G.audio.play('boss_fist', { i: 1 }); G.audio.play('thud', { vol: 1 }); for (const q of [...G.foes.L]) if (hypot(q.x - f.x, q.z - f.z) < 2.4) G.foes.hurt(q, 4, atan2(q.x - f.x, q.z - f.z), 2.4, { how: 'boss' }); if (hypot(H.x - f.x, H.z - f.z) < 2.2) H.hit(atan2(H.x - f.x, H.z - f.z), null); G.hud.say('门神扔来一只石拳头，<b>斩</b>它一下', 4); } return; }
    // 斩着、刺着就套上
    const dx = f.x - H.x, dz = f.z - H.z, d = hypot(dx, dz), a = atan2(dx, dz), s = H.sw ?? H.st; if (s && d < H.len + 1.7 && abs(wrapAng(a - H.B.a)) < 0.45 + 0.8 / Math.max(d, 0.8)) this.take();
  }
  take() { const { G } = this, H = G.hero, f = this.f; this.f = null; H.sw = H.st = null; G.play.swing = null; H.wear('hammer'); H.combo = 0; G.slow(0.3, 0.45); G.hold(0.08); G.view.shake(0.5); G.view.zoomPunch(0.08); G.audio.play('boss_break'); G.audio.play('grow'); G.audio.play('hero_yay'); G.fx.stars(f.x, 1.4, f.z, 14, 0xffd84a); G.fx.burst(f.x, 0.6, f.z, { n: 16, colors: [0xf2d6c6, 0xa68cf4, 0xc8bcd8], r: 1, speed: [3, 9], up: [3, 9], size: [0.16, 0.36], life: [0.5, 0.9], shape: SH.shard, g: 20 }); G.fx.text(H.x, 3.2, H.z, '石拳头套上剑，成大锤了', { color: '#ffd84a', size: 26, life: 1.6 }); if (G.boss && !(G.boss.hp <= 0)) G.boss.arm = 3; }
  /** 砸地那一下：石门在边上就跟着挨 */
  slam(x, z, r) { const { G } = this, g = G.world.gate; if (!g.open && G.game.zone >= 4 && hypot(g.x - x, g.z - z) < r + 2) G.world.hitGate(5); }
  m(x, y, z, s, a = 0, rx = 0, rz = 0, sq = 1) { return M.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, a, rz)), S.set(s * (1.5 - sq * 0.5), s * sq, s * (1.5 - sq * 0.5))); }
  draw() {
    const { G } = this, A = G.arch, f = this.f, t = G.t; if (f) { A.get('gfist').dyn.push(this.m(f.x, f.y - 0.1, f.z, 1.05, 0.2, f.st === 'fall' ? 0.3 : 0, 0, f.sq), null, f.st === 'stuck' ? 0.1 + 0.1 * sin(t * 6) : 0); if (f.st === 'stuck') G.foes.stars(f.x, 3, f.z, 1.4, 0); }
    const b = G.boss; if (b?.arm > 0 && b.group.visible) for (let i = 0; i < b.arm; i++) { const [x, y, z, s, a] = PLATE[i], h = b.head.position; A.get('rock' + (i % 3)).dyn.push(this.m(b.X + x + h.x, y - 0.9 + (h.y - 2.5) + sin(t * 2 + i * 2) * 0.12, b.Z + z + (b.fall ?? 0), s, a + sin(t * 1.3 + i) * 0.1, 0.5, 0), null, (b.am ?? 0) > 0 ? 0.6 : 0, HUE); }
  }
}
