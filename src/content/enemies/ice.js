// 霜月剑冢的怪：雪人、剑灵、冰法师。
import * as THREE from 'three';
import { merge, sph, cone, rbox, cyl, ico, tor, lathe, ext } from '../../render/geo.js';
import { ai } from '../../play/enemies.js';
import { TAU, angOf, damp, ease, rand, randSign } from '../../core/util.js';
import { ahead, at, bite, every, first, inAim, inside, lob, lurk, pace, rig, telegraph } from './kit.js';

const EYE = 0x24123f, W = 0xffffff, PI = Math.PI;
const HOT = 0xff2f5f; // 飞过来会打着人的东西都镶这道红边，和自己人的白青、青绿分开

// ———————————— 模型 ————————————
const snowman = () => [
  { g: sph(0.54, 14, 10), c: 0x9cc0ff, ct: W, p: [0, 0.48, 0], s: [1.1, 0.94, 1.06] },
  { g: tor(0.32, 0.12, 6, 14), c: 0xff8a1f, p: [0, 0.92, 0.01], r: [PI / 2, 0, 0], s: [1, 1, 1.05] },
  { g: rbox(0.2, 0.46, 0.1, 0.04, 2), c: 0xff8a1f, ct: 0xffc04a, p: [0.26, 0.7, 0.4], r: [-0.35, 0.3, 0.2] },
  { g: rbox(0.21, 0.09, 0.11, 0.03, 2), c: 0xffe14a, p: [0.3, 0.54, 0.47], r: [-0.35, 0.3, 0.2] },
  { g: sph(0.06, 6, 5), c: EYE, p: [-0.04, 0.62, 0.53] }, { g: sph(0.06, 6, 5), c: EYE, p: [-0.04, 0.42, 0.56] },
  { g: cyl(0.04, 0.06, 0.5, 5), c: 0x8a5230, p: [-0.64, 0.9, 0.02], r: [0, 0, 0.75] }, { g: cyl(0.04, 0.06, 0.5, 5), c: 0x8a5230, p: [0.64, 0.9, 0.02], r: [0, 0, -0.75] },
  { g: sph(0.17, 8, 6), c: 0xffa31a, ct: 0xffd23d, p: [-0.84, 1.13, 0.02] }, { g: sph(0.17, 8, 6), c: 0xffa31a, ct: 0xffd23d, p: [0.84, 1.13, 0.02] },
  { g: sph(0.43, 14, 10), c: 0xb8d2ff, ct: W, p: [0, 1.24, 0] },
  { g: cone(0.12, 0.52, 7), c: 0xff7a1f, ct: 0xffb347, p: [0, 1.22, 0.62], r: [PI / 2, 0, 0] },
  ...[-1, 1].flatMap((s) => [{ g: sph(0.075, 7, 6), c: EYE, p: [s * 0.17, 1.35, 0.36], s: [0.9, 1.4, 0.6] }, { g: sph(0.065, 6, 5), c: 0xff9ab0, p: [s * 0.29, 1.2, 0.31], s: [1.2, 0.7, 0.5] }]),
  { g: cyl(0.46, 0.5, 0.08, 16), c: 0x43279a, p: [0.03, 1.53, -0.06], r: [-0.22, 0, -0.1] }, { g: cyl(0.33, 0.29, 0.36, 12), c: 0x43279a, ct: 0x7f5be0, p: [0.05, 1.74, -0.1], r: [-0.22, 0, -0.1] }, { g: cyl(0.315, 0.305, 0.11, 12), c: 0xffd23d, p: [0.035, 1.62, -0.075], r: [-0.22, 0, -0.1] },
];

const flatten = [PI / 2, 0, 0]; // 把 XY 轮廓放平：+y → +z
const swordSpirit = () => [
  { g: ext([[-0.25, 0], [-0.27, 0.95], [0, 1.52], [0.27, 0.95], [0.25, 0]], 0.09), c: 0xd8fbff, p: [0, 0, 0], r: flatten },
  { g: ext([[-0.14, 0], [-0.15, 0.9], [0, 1.24], [0.15, 0.9], [0.14, 0]], 0.16), c: 0x35c4f5, p: [0, 0, 0], r: flatten },
  { g: rbox(0.055, 0.2, 0.7, 0.02, 1), c: W, p: [0, 0, 0.55] },
  // 护手做成一对小翅膀，中间一只大眼睛
  { g: ext([[0, -0.14], [0.36, -0.12], [0.7, 0.2], [0.44, 0.16], [0, 0.16]], 0.18), c: 0xffb21f, r: flatten }, { g: ext([[0, -0.14], [0, 0.16], [-0.44, 0.16], [-0.7, 0.2], [-0.36, -0.12]], 0.18), c: 0xffb21f, r: flatten },
  { g: sph(0.24, 14, 9), c: W, p: [0, 0.1, 0.02], s: [1.1, 0.85, 1] },
  { g: sph(0.13, 10, 7), c: 0xff3f7a, p: [0, 0.23, 0.1], s: [1, 0.7, 1] }, { g: sph(0.07, 8, 6), c: EYE, p: [0, 0.29, 0.13], s: [1, 0.7, 1.2] }, { g: sph(0.03, 5, 4), c: W, p: [0.05, 0.33, 0.1] },
  { g: rbox(0.46, 0.1, 0.14, 0.04, 2), c: 0xe88a10, p: [0, 0.24, -0.14], r: [0.5, 0, 0] },
  { g: cyl(0.085, 0.1, 0.46, 8), c: 0x6a35d9, ct: 0x9a6aff, p: [0, 0, -0.38], r: flatten },
  { g: sph(0.13, 8, 6), c: 0xffd23d, p: [0, 0, -0.66] },
  // 剑穗
  { g: rbox(0.1, 0.05, 0.42, 0.02, 1), c: 0x6a45d8, p: [-0.1, 0, -0.92], r: [0, 0.3, 0] }, { g: rbox(0.1, 0.05, 0.5, 0.02, 1), c: 0x8f6cf0, p: [0.08, 0.02, -0.96], r: [0, -0.2, 0] },
];

/** 蹲在剑上、站在盘子里的样子：剑短眼大，往后仰着，剑面和眼睛正好冲着镜头 */
const swordBead = () => [
  { g: ext([[-0.27, 0], [-0.29, -0.5], [0, -0.95], [0.29, -0.5], [0.27, 0]].reverse(), 0.12), c: 0xd8fbff, p: [0, 0.95, 0] }, { g: ext([[-0.13, 0], [-0.13, -0.45], [0, -0.7], [0.13, -0.45], [0.13, 0]].reverse(), 0.2), c: 0x35c4f5, p: [0, 0.95, 0] },
  ...[1, -1].map((k) => ({ g: ext([[0, -0.2], [0.42, -0.16], [0.95, 0.34], [0.55, 0.26], [0, 0.24]], 0.26), c: 0xffb21f, p: [0, 1.05, 0], r: [0, k > 0 ? 0 : PI, 0] })),
  { g: sph(0.44, 14, 10), c: W, p: [0, 1.12, 0.2], s: [1.1, 1, 0.9] }, { g: sph(0.24, 11, 8), c: 0xff3f7a, p: [0, 1.14, 0.48], s: [1, 1.05, 0.6] }, { g: sph(0.13, 8, 6), c: EYE, p: [0, 1.15, 0.6], s: [1, 1.2, 0.5] }, { g: sph(0.055, 6, 5), c: W, p: [0.08, 1.24, 0.64] },
  { g: rbox(0.82, 0.15, 0.22, 0.05, 2), c: 0xe88a10, p: [0, 1.5, 0.42], r: [0.4, 0, 0] },
  { g: cyl(0.12, 0.13, 0.4, 8), c: 0x6a35d9, ct: 0x9a6aff, p: [0, 1.72, 0] }, { g: sph(0.17, 8, 6), c: 0xffd23d, p: [0, 1.98, 0] },
];

// 冰法师和雪人同一种招，衣裳就都是白青的；一个矮胖圆，一个瘦高尖
const mageBody = () => [
  { g: lathe([[0, 0.02], [0.54, 0.02], [0.58, 0.14], [0.42, 0.52], [0.27, 0.98], [0.2, 1.05]], 12), c: 0x5fc4f0, ct: 0xf4fdff },
  { g: tor(0.52, 0.1, 5, 12), c: 0x0b6a78, p: [0, 0.1, 0], r: flatten }, { g: tor(0.26, 0.11, 5, 10), c: 0x0b6a78, p: [0, 0.98, 0], r: flatten },
  { g: sph(0.33, 10, 7), c: 0x2a1c66, p: [0, 1.17, 0.1] },
  ...[-1, 1].map((s) => ({ g: sph(0.1, 7, 5), c: 0xffe95a, p: [s * 0.15, 1.27, 0.38], r: [-0.4, 0, 0], s: [1, 1.3, 0.5] })),
  { g: cone(0.25, 0.62, 7), c: 0xcfe6ff, ct: W, p: [0, 0.83, 0.36], r: [PI - 0.35, 0, 0], s: [1, 1, 0.6] },
  // 大檐尖帽往后仰，俯视也看得到眼睛
  { g: cyl(0.56, 0.62, 0.1, 16), c: 0x0b6a78, ct: 0x1cc9b6, p: [0, 1.46, -0.1], r: [-0.3, 0, 0] },
  { g: cyl(0.2, 0.38, 0.42, 10), c: 0x8fe4ff, ct: 0xe8fbff, p: [0, 1.68, -0.18], r: [-0.35, 0, 0] }, { g: cyl(0.39, 0.405, 0.12, 10), c: 0xffd23d, p: [0, 1.55, -0.13], r: [-0.3, 0, 0] },
  { g: cone(0.2, 0.6, 8), c: 0xbdf0ff, ct: W, p: [0, 2.03, -0.42], r: [-0.95, 0, 0] }, { g: ico(0.14, 0), c: 0x2f7dff, ct: 0x9fe0ff, p: [0, 2.18, -0.68], flat: true },
  { g: sph(0.14, 7, 5), c: W, p: [-0.48, 0.82, 0.2] }, { g: sph(0.14, 7, 5), c: W, p: [0.5, 0.84, 0.26] },
];
const mageStaff = () => [
  { g: cyl(0.05, 0.055, 1.5, 6), c: 0x6b4a9e, p: [0, 0.1, 0] }, { g: tor(0.19, 0.055, 5, 10, PI * 1.4), c: 0xffd23d, p: [0, 1, 0], r: [0, 0, -0.63] }, { g: ico(0.22, 0), c: 0x25b8ff, ct: 0xc4f6ff, p: [0, 1.06, 0], s: [0.8, 1.5, 0.8], flat: true },
];
/** 六角冰花，平着转：红底托着白花，半径 1 */
const flake = () => [
  { g: cyl(0.98, 0.98, 0.12, 6), c: HOT }, { g: cyl(0.8, 0.8, 0.2, 6), c: 0x2f7dff },
  ...[0, 1, 2].map((i) => ({ g: rbox(0.2, 0.3, 1.74, 0.05, 1), c: W, r: [0, i / 3 * PI + PI / 6, 0] })),
  ...Array.from({ length: 6 }, (_, i) => { const a = i / 6 * TAU + PI / 6; return { g: rbox(0.5, 0.28, 0.15, 0.04, 1), c: W, p: [Math.sin(a) * 0.56, 0, Math.cos(a) * 0.56], r: [0, a, 0] }; }),
];
/** 剑灵劈出来的月牙，朝 +Z，半宽 1 */
const moon = () => [
  { g: ext([[-1, -0.72], [-0.68, 0], [0, 0.36], [0.68, 0], [1, -0.72], [0.52, -0.3], [0, -0.12], [-0.52, -0.3]], 0.16, 0.03), c: HOT, r: flatten },
  { g: ext([[-0.72, -0.3], [-0.5, 0], [0, 0.22], [0.5, 0], [0.72, -0.3], [0.42, -0.1], [0, 0.04], [-0.42, -0.1]], 0.26), c: 0xfff0f4, r: flatten },
];

export function register(arch) {
  arch.define('snowman', () => merge(snowman()), { max: 90, cut: W });
  arch.define('snowball', () => merge([{ g: sph(1, 14, 9), c: 0x6fa4ff, ct: W }, { g: sph(0.3, 6, 5), c: W, p: [0.55, 0.62, 0.3] }, { g: sph(0.22, 6, 5), c: W, p: [-0.6, 0.55, 0.35] }, { g: sph(0.24, 6, 5), c: 0xa8c8ff, p: [0.1, -0.1, 0.92] }]), { max: 40, cut: W });
  arch.define('swordling', () => merge(swordSpirit()), { max: 120, cut: 0xffd23d });
  arch.define('swordbead', () => { const g = merge(swordBead()), R = new THREE.Matrix4().makeRotationX(-0.85); g.applyMatrix4(R); g.attributes.aSmooth.applyMatrix4(R); g.computeBoundingBox(); const b = g.boundingBox; g.translate(0, -b.min.y, -(b.min.z + b.max.z) / 2); g.computeBoundingBox(); return g; }, { max: 40, cut: 0xffd23d });
  arch.define('moonshot', () => merge(moon()), { max: 30, cut: W, shadow: false });
  arch.define('icemage', () => merge([...mageBody(), ...mageStaff().map((q) => ({ ...q, p: [q.p[0] + 0.62, q.p[1] + 0.8, q.p[2] + 0.3] }))]), { max: 60, cut: 0x9ff4ff });
  arch.define('magebody', () => merge(mageBody()), { max: 60 });
  arch.define('magestaff', () => merge(mageStaff()), { max: 60, shadow: false });
  arch.define('iceflake', () => merge(flake()), { max: 60, cut: W });
}

/** 手里举着的、飞在半空的都算一个红圈：这一站最多亮几个，就最多几只一起出手；own 只数同一种的，最多占一半。
 *  再隔开半秒：一个接一个来躲得开，两三个叠着来只能挨着 */
let last = 0;
const room = (G, own) => {
  const now = G.run.time, max = G.stage.def.reds ?? 4; if (now >= last && now - last < 0.5) return false;
  let n = 0, m = 0; for (const e of G.enemies.list) if (e.warn || e.state === 'wind') { n++; if (e.id === own) m++; } for (const s of G.shots.list) if (s.warn) { n++; if (s.by?.id === own) m++; }
  if (n >= max || m >= Math.ceil(max / 2)) return false; last = now; return true;
};

// ———————————— 雪人 ————————————
const BALL = 0.62; // 雪球的半径（按个头算）
const SNOWMAN = [['snowman'], ['snowball', (e) => (e.ball > 0.05 ? at(0, 1.98 + e.ball * BALL * 0.8, -0.05, e.t, 0, 0, e.ball * BALL) : false)]];
function splash(x, z, r, G) {
  G.fx.ring(x, z, r * 1.2, { color: W, life: 0.3 }); G.fx.spot(x, z, r, { color: W, life: 0.6, alpha: 1.3 });
  G.fx.burst(x, 0.3, z, { n: 12, colors: [W, 0xbfe0ff], speed: [2, 7], up: [3, 8], size: [0.14, 0.34], g: 18 }); G.audio.play('thud', { x, vol: 0.5 });
  if (inside(G, x, z, r)) bite(G, 'snowman', x, z);
}

// ———————————— 剑灵 ————————————
/** 月牙顺着红条一路切过去，切到哪儿算到哪儿 */
function slash(e, G, len, half, V) {
  const s = Math.sin(e.ang), c = Math.cos(e.ang), x = e.x, z = e.z, h = G.hero, q = G.shots.fire({ arch: 'moonshot', x, z, y: 0.7 * e.scale, ang: e.ang, speed: V, scale: half * 1.35, air: true, solid: true, life: len / V, color: HOT, r: half }); let was = 0;
  every(G, () => {
    const f = q.t * V, dx = h.x - x, dz = h.z - z, u = dx * s + dz * c; if (u > was - half && u < f + half * 0.5 && Math.abs(dx * c - dz * s) < half + h.r * h.scale * 0.4 && bite(G, 'swordling', h.x - s, h.z - c)) return true;
    was = f; return q.t >= q.life || !G.shots.list.includes(q);
  });
}

// ———————————— 冰法师 ————————————
const MAGE = [
  ['magebody'],
  ['magestaff', (e) => at(0.55 - e.cast * 0.5, 0.78 + e.cast * 0.62, 0.32 + e.cast * 0.3, e.cast * 0.35, 0, -0.1 + e.cast * 0.1)],
  ['iceflake', (e) => (e.cast > 0.08 && e.state === 'wind' ? at(0, 1.05, 1.15, 0, e.t * 6, 0, 0.72 * ease.outBack(Math.min(1, e.st / 0.5))) : false)],
];

export const defs = {
  // 左摇右晃地凑过来，走几步就举起一颗大雪球高高抛过来：盯着地上的红圈躲
  snowman: {
    id: 'snowman', name: '雪人', hp: 18, speed: 2.8, r: 0.62, h: 1.8, coin: 1, color: 0xdff1ff, juice: W, weight: 1.1,
    init(e, G) { e.cd = first(G, 0.5, 1.8); e.ball = 0; rig(e, 'snowman', SNOWMAN); },
    ai(e, dt, G) {
      e.st += dt; e.cd -= dt; const d = ai.distHero(e, G), a = ai.toHero(e, G); ai.turn(e, a, 6, dt);
      if (e.state === 'wind') {
        const p = Math.min(1, e.st / 0.5); e.ball = ease.outBack(p); e.yOff = 0; e.tiltZ = Math.sin(e.st * 24) * 0.05 * p; e.tiltX = -0.3 * p; e.squash = 1 - 0.2 * p; e.sqV = 0;
        if (e.st > 0.65) {
          const k = e.scale, o = ahead(G, rand(0, 0.5)); ai.set(e, 'idle'); e.ball = 0; e.squash = 1.4; e.tiltX = 0.5; e.cd = rand(3.2, 4.8); G.audio.play('spit', { x: e.x });
          lob(G.shots.fire({ x: e.x, z: e.z, y: 2.5 * k, arch: 'snowball', scale: BALL * k, spin: 5, color: 0xdff1ff }), o.x, o.z, 1.5 * k, G, (x, z, r) => splash(x, z, r, G));
        }
        return;
      }
      e.tiltX = damp(e.tiltX, 0, 7, dt);
      if (d > G.sword.reach * 0.55 + e.r) { ai.walk(e, e.def.speed * (d > 14 ? 1.7 : 1), dt); ai.hop(e, 2.8, 0.2, dt); e.tiltZ *= 1.7; } else { e.yOff = damp(e.yOff, 0, 12, dt); e.tiltZ = Math.sin(e.t * 2.4) * 0.09; }
      if (e.cd <= 0) { if (inAim(G, d, 9) && room(G, 'snowman')) ai.set(e, 'wind'); else e.cd = rand(0.15, 0.4); }
    },
  },

  // 一柄会飞的剑，绕着人兜圈；停下来仰起剑尖，顺着红条劈出一道月牙
  swordling: {
    id: 'swordling', name: '剑灵', hp: 10, speed: 6.2, r: 0.58, h: 1.5, coin: 1, color: 0x5ff0dc, juice: 0xfff0a0, weight: 0.9,
    init(e, G) { if (e.bead) e.arch = G.arch.get('swordbead'); e.cd = first(G, 0.6, 2); e.side = randSign(); e.orb = rand(TAU); e.yOff = 0.9; },
    ai(e, dt, G) {
      e.st += dt; e.cd -= dt; const h = G.hero, k = e.scale, d = ai.distHero(e, G), T = 0.8;
      if (e.state === 'wind') {
        const p = Math.min(1, e.st / 0.4); e.tiltX = -1.15 * ease.outCubic(p); e.tiltZ = Math.sin(e.st * 60) * 0.08 * p; e.yOff = damp(e.yOff, 1.1 * k, 8, dt);
        if (e.st >= T) { e.warn = null; ai.set(e, 'chop'); e.tiltX = 0.75; e.yOff = 0.6 * k; e.squash = 0.7; G.audio.play('wave', { x: e.x, vol: 0.6 }); slash(e, G, e.len, e.half, e.v); } // 红条等月牙飞完才灭
      } else if (e.state === 'chop') { e.tiltX = damp(e.tiltX, 0, 6, dt); e.tiltZ = 0; if (e.st > 0.5) { ai.set(e, 'idle'); e.orb = angOf(e.x - h.x, e.z - h.z); e.side = randSign(); } }
      else {
        const R = Math.max(4.2, G.sword.reach * 0.8) + Math.sin(e.t * 1.3) * 0.9 * k; e.orb += e.side * dt * 5 * k ** 0.6 / Math.max(5, d); const dx = h.x + Math.sin(e.orb) * R - e.x, dz = h.z + Math.cos(e.orb) * R - e.z, l = Math.hypot(dx, dz), v = Math.min(l * 3.5, e.def.speed * k ** 0.5 * (d > R + 5 ? 1.5 : 1));
        if (l > 0.05) { e.x += dx / l * v * dt; e.z += dz / l * v * dt; ai.turn(e, l > 0.8 ? angOf(dx, dz) : e.orb + e.side * PI / 2, 6, dt); }
        e.tiltZ = damp(e.tiltZ, -e.side * 0.5, 5, dt); e.tiltX = damp(e.tiltX, Math.sin(e.t * 2.6) * 0.12, 9, dt); e.yOff = damp(e.yOff, (0.9 + Math.sin(e.t * 3.1) * 0.18) * k, 8, dt);
        if (e.cd <= 0) {
          if (!inAim(G, d, 9) || !room(G, 'swordling')) { e.cd = rand(0.15, 0.4); return; }
          const o = ahead(G, 0.3), W0 = G.stage.def.wind ?? 1; e.cd = rand(2.4, 3.8); ai.set(e, 'wind'); e.ang = angOf(o.x - e.x, o.z - e.z); e.half = 0.62 * k; e.len = Math.max(9 * k ** 0.5, d + 4 * k); e.v = 26 * k ** 0.5;
          telegraph(e, G, 'line', { len: e.len, ang: e.ang, half: e.half, life: T + e.len / e.v / W0 }); G.audio.play('charge', { x: e.x, vol: 0.6 });
        }
      }
    },
    pose: (e) => pace(e),
  },

  // 离地三寸飘着，躲在剑外头；举杖凝一朵冰花，直直地推过来，正面来的一剑就劈碎
  icemage: {
    id: 'icemage', name: '冰法师', hp: 12, speed: 3.1, r: 0.55, h: 1.95, coin: 2, coinP: 0.4, color: 0x9fe8ff, juice: 0x9ff4ff,
    init(e, G) { e.cd = first(G, 0.6, 2); e.cast = 0; e.side = randSign(); rig(e, 'icemage', MAGE); },
    ai(e, dt, G) {
      e.st += dt; e.cd -= dt; const d = ai.distHero(e, G), a = ai.toHero(e, G), k = e.scale, far = lurk(G, 7.5); e.cast = damp(e.cast, e.state === 'wind' ? 1 : 0, 9, dt); ai.turn(e, a, e.state === 'wind' && e.st > 0.6 ? 0 : 7, dt);
      if (e.state === 'wind') {
        e.yOff = damp(e.yOff, 0.45 * k, 6, dt); e.tiltX = damp(e.tiltX, -0.22, 8, dt); e.tiltZ = 0;
        if (e.st > 0.8) { ai.set(e, 'idle'); e.cd = rand(2.6, 3.8); e.tiltX = 0.45; e.squash = 0.8; G.audio.play('magic', { x: e.x }); G.shots.fire({ arch: 'iceflake', x: e.x + Math.sin(e.ang) * 1.15 * k, z: e.z + Math.cos(e.ang) * 1.15 * k, y: 0.9 * k, ang: e.ang, speed: 9.5 * k ** 0.7, r: 0.62 * k, scale: 0.78 * k, spin: 6, color: 0x9ff4ff, life: 4 }); }
        return;
      }
      e.yOff = damp(e.yOff, (0.22 + Math.sin(e.t * 2.6) * 0.1) * k, 8, dt); e.tiltX = damp(e.tiltX, 0, 6, dt); e.tiltZ = damp(e.tiltZ, -e.side * 0.14, 5, dt); if (Math.random() < dt * 0.25) e.side = -e.side;
      const v = d > far + 0.5 ? (d > far + 5 ? 1.7 : 1) : d < far * 0.5 ? -0.6 : 0; if (v) ai.walk(e, e.def.speed * v, dt, a); ai.walk(e, 1.2, dt, a + e.side * PI / 2);
      if (e.cd <= 0) { if (inAim(G, d, far) && room(G, 'icemage')) ai.set(e, 'wind'); else e.cd = rand(0.15, 0.4); }
    },
  },
};
