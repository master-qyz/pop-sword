// 第一关基础敌人：史莱姆、哥布林、蘑菇射手。
import { merge, sph, cone, rbox, cyl, dome } from '../../render/geo.js';
import { ai } from '../../play/enemies.js';
import { rand } from '../../core/util.js';

const EYE = 0x24123f, W = 0xffffff;

export function register(arch) {
  arch.define('slime', () => merge([
    { g: dome(0.62, 18, 10, 0.62), c: 0x3fbf5a, ct: 0xa9ff7a, p: [0, 0.2, 0], s: [1, 1.05, 1] },
    { g: sph(0.1, 8, 6), c: EYE, p: [-0.2, 0.42, 0.53], s: [0.8, 1.4, 0.5] }, { g: sph(0.1, 8, 6), c: EYE, p: [0.2, 0.42, 0.53], s: [0.8, 1.4, 0.5] },
    { g: sph(0.035, 6, 5), c: W, p: [-0.17, 0.5, 0.58] }, { g: sph(0.035, 6, 5), c: W, p: [0.23, 0.5, 0.58] },
    { g: sph(0.13, 8, 6), c: 0xe8ffd0, p: [-0.24, 0.68, 0.24], s: [1, 0.6, 1] },
  ]), { max: 220, cut: 0xd6ff8f });
  arch.define('goblin', () => merge([
    { g: rbox(0.56, 0.6, 0.44, 0.16), c: 0x8a4b2b, ct: 0xb8683a, p: [0, 0.42, 0] },
    { g: sph(0.4, 14, 10), c: 0x6fc13d, ct: 0xa6e85a, p: [0, 0.98, 0.02], s: [1.1, 0.9, 1] },
    { g: cone(0.15, 0.55, 6), c: 0x7fcf45, p: [-0.56, 1.05, 0], r: [0, 0, 1.25] }, { g: cone(0.15, 0.55, 6), c: 0x7fcf45, p: [0.56, 1.05, 0], r: [0, 0, -1.25] },
    { g: cone(0.08, 0.26, 6), c: 0x5aa832, p: [0, 0.94, 0.46], r: [1.4, 0, 0] },
    { g: sph(0.085, 8, 6), c: 0xfff06a, p: [-0.17, 1.06, 0.34] }, { g: sph(0.085, 8, 6), c: 0xfff06a, p: [0.17, 1.06, 0.34] },
    { g: sph(0.045, 6, 5), c: EYE, p: [-0.15, 1.05, 0.41] }, { g: sph(0.045, 6, 5), c: EYE, p: [0.15, 1.05, 0.41] },
    { g: cyl(0.05, 0.05, 0.4, 6), c: 0x6b3a20, p: [0.46, 0.5, 0.25], r: [1.1, 0, 0] }, { g: rbox(0.2, 0.2, 0.42, 0.08), c: 0xcfd6e6, p: [0.46, 0.62, 0.5], r: [0.4, 0, 0] },
    { g: rbox(0.2, 0.14, 0.26, 0.05), c: 0x5a3020, p: [-0.16, 0.08, 0.02] }, { g: rbox(0.2, 0.14, 0.26, 0.05), c: 0x5a3020, p: [0.16, 0.08, 0.02] },
  ]), { max: 220, cut: 0xff6a7a });
  arch.define('shroom', () => merge([
    { g: cyl(0.24, 0.34, 0.6, 12), c: 0xffe9cf, p: [0, 0.3, 0] },
    { g: dome(0.66, 18, 8, 0.5), c: 0xff4d6d, ct: 0xff8a7a, p: [0, 0.5, 0], s: [1, 0.85, 1] }, { g: cyl(0.62, 0.4, 0.1, 18), c: 0xffd9b8, p: [0, 0.47, 0] },
    ...[[0.3, 0.86, 0.3], [-0.34, 0.84, 0.18], [0, 1.02, -0.12], [0.1, 0.72, -0.5], [-0.1, 0.8, 0.46]].map((p) => ({ g: sph(0.12, 8, 6), c: W, p, s: [1, 0.55, 1] })),
    { g: sph(0.06, 8, 6), c: EYE, p: [-0.12, 0.32, 0.28], s: [1, 1.5, 0.6] }, { g: sph(0.06, 8, 6), c: EYE, p: [0.12, 0.32, 0.28], s: [1, 1.5, 0.6] },
  ]), { max: 120, cut: 0xffe9cf });
}

export const defs = {
  slime: {
    id: 'slime', name: '史莱姆', hp: 9, speed: 3.6, r: 0.55, h: 0.85, dmg: 1, xp: 1, coin: 1, color: 0x7be35a, weight: 0.8,
    ai(e, dt, G) {
      e.st += dt;
      if (e.state !== 'jump') { ai.turn(e, ai.toHero(e, G), 7, dt); e.yOff = 0; if (e.st > e.cd) { ai.set(e, 'jump'); e.squash = 0.6; } }
      else { const p = e.st / 0.42; e.yOff = Math.sin(Math.min(1, p) * Math.PI) * 0.75; ai.walk(e, e.def.speed * 1.7, dt); if (p >= 1) { ai.set(e, 'idle'); e.yOff = 0; e.squash = 0.62; e.cd = rand(0.12, 0.4); } }
    },
  },
  goblin: {
    id: 'goblin', name: '哥布林', hp: 16, speed: 3.9, r: 0.45, h: 1.35, dmg: 1, xp: 2, coin: 1, color: 0x8fd64a, juice: 0xff5a6e, touch: false,
    ai(e, dt, G) {
      e.st += dt; e.cd -= dt;
      const d = ai.distHero(e, G);
      if (e.state === 'wind') {
        e.tiltX = -0.35 * Math.min(1, e.st / 0.3); e.yOff = 0;
        if (e.st > 0.55) { ai.set(e, 'hit'); e.warn = null; e.tiltX = 0.6; if (d < 1.9 + e.r) G.hero.hurt(1, e.x, e.z); }
      } else if (e.state === 'hit') { e.tiltX *= Math.exp(-8 * dt); if (e.st > 0.45) { ai.set(e, 'idle'); e.cd = rand(0.8, 1.6); } }
      else {
        ai.turn(e, ai.toHero(e, G), 8, dt); e.tiltX = 0.12;
        if (d > 1.5 + e.r) { ai.walk(e, e.def.speed, dt); ai.hop(e, 3.4, 0.22, dt); }
        else if (e.cd <= 0) { ai.set(e, 'wind'); e.warn = G.fx.warn('circle', e.x, e.z, { r: 1.9 + e.r, life: 0.55 }); }
      }
    },
  },
  shroom: {
    id: 'shroom', name: '喷菇', hp: 14, speed: 2.4, r: 0.55, h: 1.05, dmg: 1, xp: 2, coin: 1, color: 0xff6d7d, touch: false,
    ai(e, dt, G) {
      e.st += dt; e.cd -= dt;
      const d = ai.distHero(e, G), a = ai.toHero(e, G);
      if (e.state === 'wind') { e.squash = 1 - 0.35 * Math.min(1, e.st / 0.6); ai.turn(e, a, 6, dt); if (e.st > 0.7) { ai.set(e, 'idle'); e.squash = 1.45; e.cd = rand(2.4, 3.6); G.shots.fire({ x: e.x, z: e.z, y: 0.8, ang: a, speed: 7.5, r: 0.28, color: 0xff7ad1 }); G.audio.play('spit', { x: e.x }); } }
      else { ai.turn(e, a, 5, dt); const far = 9; if (d > far) { ai.walk(e, e.def.speed, dt); ai.hop(e, 2.6, 0.18, dt); } else if (d < 5) { ai.walk(e, e.def.speed * 0.8, dt, a + Math.PI); ai.hop(e, 2.6, 0.18, dt); } else e.yOff = 0; if (e.cd <= 0 && d < 13) ai.set(e, 'wind'); }
    },
  },
};
