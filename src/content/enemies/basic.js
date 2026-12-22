// 青草岛的怪：史莱姆、哥布林、喷菇。
import { merge, sph, cone, rbox, cyl, dome, ext } from '../../render/geo.js';
import { ai } from '../../play/enemies.js';
import { TAU, rand } from '../../core/util.js';
import { ahead, bite, first, inAim, inside, lob, lurk, pace, puddle, span, telegraph, unwarn } from './kit.js';

const EYE = 0x24123f, W = 0xffffff;

export function register(arch) {
  arch.define('slime', () => merge([
    { g: dome(0.62, 18, 10, 0.62), c: 0x2f8dff, ct: 0x9fe6ff, p: [0, 0.2, 0], s: [1, 1.05, 1] },
    { g: sph(0.1, 8, 6), c: EYE, p: [-0.2, 0.42, 0.53], s: [0.8, 1.4, 0.5] }, { g: sph(0.1, 8, 6), c: EYE, p: [0.2, 0.42, 0.53], s: [0.8, 1.4, 0.5] },
    { g: sph(0.035, 6, 5), c: W, p: [-0.17, 0.5, 0.58] }, { g: sph(0.035, 6, 5), c: W, p: [0.23, 0.5, 0.58] },
    { g: sph(0.13, 8, 6), c: 0xf0fcff, p: [-0.24, 0.68, 0.24], s: [1, 0.6, 1] },
  ]), { max: 220, cut: 0xd8f4ff });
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
  arch.define('sporeball', () => merge([{ g: sph(1, 12, 9), c: 0xc23a9a, ct: 0xff9ae0 }, ...[[0.5, 0.7, 0.4], [-0.6, 0.6, 0.3], [0.1, 0.75, -0.6], [0, -0.1, 0.96], [-0.8, -0.1, -0.5]].map((p) => ({ g: sph(0.28, 7, 5), c: 0xfff0c0, p }))]), { max: 60, cut: W });
  // 孢子洼：一滩冒泡的紫水，墨边之内深浅两层，一眼看得出不能踩
  arch.define('sporepool', () => {
    const blob = (r, k, n = 26) => Array.from({ length: n }, (_, i) => { const a = i / n * TAU, q = r * (1 + 0.09 * Math.sin(a * 5 + k) + 0.05 * Math.sin(a * 8 + k * 3)); return [Math.sin(a) * q, Math.cos(a) * q]; }).reverse();
    return merge([{ g: ext(blob(0.95, 0), 0.02), c: 0x9a2fb0, r: [Math.PI / 2, 0, 0] }, { g: ext(blob(0.7, 2), 0.03), c: 0xe05ad0, r: [Math.PI / 2, 0, 0] }, ...[[0.35, 0.2, 0.13], [-0.3, 0.38, 0.1], [-0.1, -0.42, 0.15], [0.5, -0.3, 0.08], [-0.55, -0.1, 0.09]].map(([x, z, r]) => ({ g: dome(r, 8, 4, 0.5), c: 0xff9ae0, ct: 0xffe0f6, p: [x, 0.01, z] }))]);
  }, { max: 20, shadow: false });
}

/** 喷出来的孢子落地：砸中算一下，没砸中也留一滩，站在里头会中毒 */
function spill(G, x, z, r) {
  G.fx.ring(x, z, r * 1.2, { color: 0xff9ae0, life: 0.3 }); G.fx.burst(x, 0.3, z, { n: 10, colors: [0xff9ae0, 0xc23a9a, 0xfff0c0], speed: [2, 6], up: [3, 7], size: [0.14, 0.32], g: 18 }); G.audio.play('thud', { x, vol: 0.35, pitch: 1.4 });
  if (inside(G, x, z, r)) bite(G, 'shroom', x, z);
  let T = 0; puddle(G, 'sporepool', x, z, r * 1.15, 4.5, (p, dt) => { if ((T += dt) < 0.55) return; T = 0; bite(G, 'shroom', x, z); }, () => { T = 0; });
}

export const defs = {
  slime: {
    id: 'slime', name: '史莱姆', hp: 9, speed: 3.6, r: 0.55, h: 0.85, dmg: 1, coin: 1, color: 0x5fb8ff, weight: 0.8,
    ai(e, dt, G) {
      e.st += dt;
      if (e.state !== 'jump') { ai.turn(e, ai.toHero(e, G), 7, dt); e.yOff = 0; if (e.st > e.cd) { ai.set(e, 'jump'); e.squash = 0.6; } }
      else { const p = e.st / 0.42; e.yOff = Math.sin(Math.min(1, p) * Math.PI) * 0.75; ai.walk(e, e.def.speed * 1.7, dt); if (p >= 1) { ai.set(e, 'idle'); e.yOff = 0; e.squash = 0.62; e.cd = rand(0.12, 0.4); } }
    },
  },
  goblin: {
    id: 'goblin', name: '哥布林', hp: 16, speed: 3.9, r: 0.45, h: 1.35, dmg: 1, coin: 1, color: 0x8fd64a, juice: 0xff5a6e, touch: false,
    ai(e, dt, G) {
      e.st += dt; e.cd -= dt;
      const d = ai.distHero(e, G), R = span(e, 1.9);
      if (e.state === 'wind') {
        e.tiltX = -0.35 * Math.min(1, e.st / 0.3); e.yOff = 0;
        if (e.st > 0.55) { unwarn(e); ai.set(e, 'hit'); e.tiltX = 0.6; if (inside(G, e.x, e.z, R)) G.hero.hurt(1, e.x, e.z); }
      } else if (e.state === 'hit') { e.tiltX *= Math.exp(-8 * dt); if (e.st > 0.45) { ai.set(e, 'idle'); e.cd = rand(0.8, 1.6); } }
      else {
        ai.turn(e, ai.toHero(e, G), 8, dt); e.tiltX = 0.12;
        if (d > R - 0.4) { ai.walk(e, e.def.speed, dt); ai.hop(e, 3.4, 0.22, dt); }
        else if (e.cd <= 0) { ai.set(e, 'wind'); telegraph(e, G, 'circle', { r: R, life: 0.55, follow: e }); }
      }
    },
    pose: (e) => pace(e),
  },
  // 站在剑够不着的地方喷：一口平着来，斩得碎；一口抛过来，砍不着还留一滩毒水。原地转圈的人先吃亏
  shroom: {
    id: 'shroom', name: '喷菇', hp: 14, speed: 2.4, r: 0.55, h: 1.05, dmg: 1, coin: 1, color: 0xff6d7d, touch: false,
    init(e, G) { e.n = Math.random() < 0.5 ? 1 : 0; e.cd = first(G, 0.4, 1.4); },
    ai(e, dt, G) {
      e.st += dt; e.cd -= dt;
      const d = ai.distHero(e, G), a = ai.toHero(e, G), far = lurk(G);
      if (e.state === 'wind') {
        const p = Math.min(1, e.st / 0.6); e.squash = 1 - 0.35 * p; e.sqV = 0; ai.turn(e, a, 6, dt); e.yOff = 0; e.tiltX = e.up ? -0.5 * p : 0;
        if (e.st > 0.7) {
          ai.set(e, 'idle'); e.squash = 1.45; e.cd = rand(2.4, 3.6); G.audio.play('spit', { x: e.x });
          if (e.up) { const o = ahead(G, rand(0, 0.7)), s = G.shots.fire({ x: e.x, z: e.z, y: e.h, r: 0.4, color: 0xff7ad1, arch: 'sporeball', scale: 0.42 * e.scale, spin: 4 }); lob(s, o.x, o.z, 1.45 * e.scale, G, (x, z, r) => spill(G, x, z, r)); }
          else G.shots.fire({ x: e.x, z: e.z, y: 0.8, ang: a, speed: 7.5 + d * 0.2, r: 0.28 * e.scale * G.hero.girth, color: 0xff7ad1 });
        }
        return;
      }
      ai.turn(e, a, 5, dt); e.tiltX = ai.damp(e.tiltX, 0, 9, dt);
      const v = d > far + 3 ? 1.6 : d > far + 1 ? 1 : d < far * 0.55 ? -0.8 : 0;
      if (v) { ai.walk(e, e.def.speed * v, dt, a); ai.hop(e, 2.6, 0.18, dt); } else { e.yOff = 0; e.tiltZ = 0; }
      if (e.cd <= 0 && inAim(G, d, far)) { ai.set(e, 'wind'); e.up = e.n++ % 2 === 1; }
    },
  },
};
