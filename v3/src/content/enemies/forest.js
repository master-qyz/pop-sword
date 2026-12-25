// 幽林的怪：吱吱蝠（飞过来叼一口）、愣头野猪（横冲直撞）、树桩怪（地上顶出一排石刺）、爆爆菇（跑到跟前炸开）。
import * as THREE from 'three';
import { merge, sph, cone, rbox, cyl, tor, ext } from '../../render/geo.js';
import { ai } from '../../play/enemies.js';
import { TAU, angOf, clamp, ease, rand, randSign, smooth } from '../../core/util.js';
import { SH } from '../../render/fx.js';
import { ahead, every, first, inAim, inside, lurk, pace, prop, span, telegraph, unwarn } from './kit.js';

const EYE = 0x24123f, W = 0xffffff, H = Math.PI / 2;
const HOT = new THREE.Color(1.7, 0.8, 0.6), RED = 0xff2f5f; // RED：会伤人的东西都是这个红

// ———————————— 模型 ————————————
const both = (f) => [f(-1), f(1)];

/** 蝙蝠：两帧翅膀（上扬 / 下压）轮换 */
const batGeo = (lift) => merge([
  { g: sph(0.31, 14, 10), c: 0x6a3ad4, ct: 0xc9a6ff, p: [0, 0.34, 0], s: [1, 0.95, 1] },
  { g: cone(0.12, 0.22, 5), c: 0xe4d0ff, p: [0, 0.66, -0.06], r: [-0.5, 0, 0], flat: true },
  ...both((k) => ({ g: ext([[0.1, -0.2], [0.55, -0.36], [1.02, -0.12], [0.9, 0.24], [0.7, 0.1], [0.54, 0.36], [0.34, 0.16], [0.1, 0.28]], 0.04), c: 0xff86c4, p: [0, 0.36, 0], r: [-H, -k * lift, 0], s: [k, 1, 1] })),
  ...both((k) => ({ g: ext([[0.05, -0.24], [0.56, -0.45], [1.16, -0.15], [0.96, 0.36], [0.72, 0.2], [0.55, 0.48], [0.3, 0.24], [0.05, 0.34]], 0.02), c: 0xffe4f2, p: [0, 0.325, 0], r: [-H, -k * lift, 0], s: [k, 1, 1] })), // 翅膀外头一圈亮边，跟地上的蘑菇、花分开
  ...both((k) => ({ g: cyl(0.035, 0.05, 0.92, 5), c: 0x7a48e0, p: [k * 0.54 * Math.cos(lift), 0.37 + 0.54 * Math.sin(lift), 0.27], r: [0, k * 0.18, -k * (H - lift)] })),
  ...both((k) => ({ g: cone(0.16, 0.36, 6), c: 0x8a58ec, ct: 0xd8bcff, p: [k * 0.24, 0.68, -0.04], r: [-0.1, 0, -k * 0.5] })),
  ...both((k) => ({ g: cone(0.09, 0.24, 5), c: 0xffb8dc, p: [k * 0.24, 0.66, 0.045], r: [-0.04, 0, -k * 0.5] })),
  ...both((k) => ({ g: sph(0.13, 8, 6), c: 0xffe95c, p: [k * 0.145, 0.49, 0.235], r: [-0.5, 0, 0], s: [1, 1.1, 0.6] })),
  ...both((k) => ({ g: sph(0.062, 6, 5), c: EYE, p: [k * 0.115, 0.515, 0.31], s: [0.9, 1.2, 0.6] })),
  ...both((k) => ({ g: cone(0.045, 0.14, 4), c: W, p: [k * 0.08, 0.24, 0.3], r: [Math.PI - 0.3, 0, 0] })),
]);

const boarGeo = () => merge([
  { g: sph(0.7, 16, 12), c: 0x3f6fe6, ct: 0xb0d0ff, p: [0, 0.72, -0.18], s: [0.9, 0.82, 1.12] },
  { g: sph(0.5, 14, 10), c: 0x5486f4, ct: 0xcfe3ff, p: [0, 0.74, 0.5], s: [1, 0.92, 0.86] },
  // 鬃毛：从额头一路立到屁股
  ...[[0.62, 1.17, 0.36], [0.76, 1.33, 0.12], [0.8, 1.38, -0.16], [0.7, 1.32, -0.44], [0.5, 1.16, -0.7]].map(([s, y, z], i) => ({ g: cone(0.24, 0.52, 5), c: 0x2b2470, ct: 0x6a5ad0, p: [0, y, z], r: [-0.35 - i * 0.14, 0, 0], s: [0.6, s, 1], flat: true })),
  { g: cyl(0.22, 0.27, 0.26, 12), c: 0xff9d8c, ct: 0xffc0a6, p: [0, 0.62, 0.96], r: [H, 0, 0] },
  ...both((k) => ({ g: sph(0.05, 6, 5), c: 0x7a2c3c, p: [k * 0.085, 0.65, 1.09], s: [0.8, 1.4, 0.5] })),
  ...both((k) => ({ g: cone(0.1, 0.42, 6), c: 0xffe9c2, ct: W, p: [k * 0.35, 0.66, 0.98], r: [0.5, 0, -k * 0.5] })),
  ...both((k) => ({ g: cone(0.17, 0.34, 5), c: 0x3f6fe6, ct: 0xb0d0ff, p: [k * 0.44, 1.12, 0.38], r: [0.1, 0, -k * 0.85], s: [1.15, 1.1, 0.6] })),
  ...both((k) => ({ g: sph(0.13, 8, 6), c: W, p: [k * 0.22, 1.02, 0.79], r: [-0.6, 0, 0], s: [1, 1.1, 0.6] })),
  ...both((k) => ({ g: sph(0.068, 6, 5), c: EYE, p: [k * 0.185, 1.03, 0.87] })),
  ...both((k) => ({ g: rbox(0.32, 0.1, 0.12, 0.04, 2), c: 0x2b2470, p: [k * 0.23, 1.17, 0.73], r: [-0.3, 0, k * 0.4] })),
  ...[[-0.36, 0.34], [0.36, 0.34], [-0.36, -0.6], [0.36, -0.6]].map(([x, z]) => ({ g: cyl(0.15, 0.13, 0.34, 7), c: 0x2b2470, p: [x, 0.17, z] })),
  { g: tor(0.1, 0.035, 5, 8, 4.6), c: 0xff9d8c, p: [0, 0.9, -1], r: [0, H, 0] },
]);

/** 树桩：年轮、树根、头顶的叶子 */
const RINGS = (y, k) => [{ g: cyl(0.47 * k, 0.47 * k, 0.06, 12), c: 0xffe3a6, p: [0, y, 0] }, { g: tor(0.31 * k, 0.03, 4, 14), c: 0xd99a55, p: [0, y + 0.03, 0], r: [H, 0, 0] }, { g: tor(0.14 * k, 0.03, 4, 10), c: 0xd99a55, p: [0, y + 0.03, 0], r: [H, 0, 0] }];
const ROOTS = (n, r, l) => Array.from({ length: n }, (_, i) => { const a = (i + 0.5) / n * TAU; return { g: cone(0.17, l, 6), c: 0x6f3d2c, ct: 0x93563a, p: [Math.sin(a) * r, 0.13, Math.cos(a) * r], r: [H - 0.28, a, 0], s: [1, 1, 0.75] }; }).map((p) => ({ ...p, r: [Math.cos(p.r[1]) * (H - 0.28), 0, -Math.sin(p.r[1]) * (H - 0.28)] }));
const LEAF = (x, y, z, ry, s = 1) => ({ g: sph(0.3, 8, 6), c: 0x4fcf45, ct: 0xc4ff62, p: [x, y, z], r: [0.35, ry, 0], s: [0.55 * s, 0.2 * s, 1 * s] });
const sproutGeo = () => merge([
  { g: cyl(0.48, 0.56, 0.82, 11), c: 0x7c4632, ct: 0xb9734a, p: [0, 0.55, 0], flat: true },
  ...RINGS(0.97, 1), ...ROOTS(5, 0.5, 0.5),
  { g: cyl(0.05, 0.07, 0.42, 6), c: 0x57b83e, p: [0, 1.18, 0], r: [0.12, 0, 0] },
  LEAF(0.27, 1.4, 0.06, H, 1.15), LEAF(-0.27, 1.42, 0.02, -H, 1.15), { g: sph(0.12, 8, 6), c: 0xffe95c, p: [0, 1.44, 0.02] },
  ...both((k) => ({ g: sph(0.15, 8, 6), c: W, p: [k * 0.2, 0.7, 0.46], r: [-0.3, 0, 0], s: [1, 1.1, 0.5] })),
  ...both((k) => ({ g: sph(0.074, 6, 5), c: EYE, p: [k * 0.165, 0.7, 0.54], s: [1, 1.2, 0.5] })),
  ...both((k) => ({ g: rbox(0.3, 0.09, 0.1, 0.03, 2), c: 0x5a2f24, p: [k * 0.215, 0.88, 0.48], r: [-0.3, 0, k * 0.35] })),
  { g: sph(0.13, 8, 6), c: 0x3b1a26, p: [0, 0.42, 0.5], s: [1.3, 0.7, 0.4] },
  ...both((k) => ({ g: cyl(0.06, 0.1, 0.5, 6), c: 0x93563a, p: [k * 0.68, 0.72, 0.1], r: [0.35, 0, -k * 1.05] })),
  ...both((k) => ({ g: sph(0.13, 7, 5), c: 0x5fd84a, p: [k * 0.9, 0.86, 0.16], s: [1, 0.8, 1] })),
  { g: sph(0.22, 8, 6), c: 0x57b83e, ct: 0x9be85a, p: [-0.36, 0.92, -0.26], s: [1.1, 0.45, 1] },
]);
/** 爆爆菇：圆滚滚的伞盖像颗炸弹，头顶一截引信 */
const sporeGeo = () => merge([
  { g: cyl(0.24, 0.3, 0.42, 9), c: 0xffe2b4, p: [0, 0.32, 0] },
  { g: sph(0.58, 14, 11), c: 0xe8780c, ct: 0xffd63a, p: [0, 0.86, 0], s: [1, 0.88, 1] },
  { g: cyl(0.5, 0.34, 0.1, 12), c: 0xffe9c0, p: [0, 0.5, 0] },
  ...[[0.42, 1.14, -0.1], [-0.42, 1.12, -0.12], [0.2, 1.24, -0.36], [-0.18, 1.02, -0.52], [0.56, 0.82, 0.1], [-0.56, 0.84, 0.08], [0.42, 0.8, -0.42]].map((p, i) => ({ g: sph(0.14 - (i % 3) * 0.02, 7, 5), c: 0xfffbe6, p, s: [1, 0.7, 1] })),
  { g: cyl(0.05, 0.07, 0.26, 6), c: 0x5a3560, p: [0, 1.46, -0.02], r: [-0.3, 0, 0.2] }, { g: sph(0.12, 8, 6), c: 0xffef5a, p: [-0.03, 1.61, -0.06] }, { g: tor(0.13, 0.05, 5, 10), c: 0x5a3560, p: [0, 1.36, -0.02], r: [H, 0, 0] },
  // 脸长在伞盖上：俯视角一眼看到它在瞪你
  ...both((k) => ({ g: sph(0.16, 8, 6), c: W, p: [k * 0.19, 1.02, 0.46], r: [-0.45, 0, 0], s: [1, 1.1, 0.5] })),
  ...both((k) => ({ g: sph(0.075, 6, 5), c: EYE, p: [k * 0.14, 1.03, 0.54] })),
  ...both((k) => ({ g: rbox(0.3, 0.09, 0.1, 0.03, 2), c: 0x5a2038, p: [k * 0.21, 1.2, 0.4], r: [-0.5, 0, k * 0.42] })),
  { g: sph(0.12, 8, 6), c: 0x5a2038, p: [0, 0.8, 0.55], s: [1.5, 0.6, 0.4] },
  ...both((k) => ({ g: rbox(0.2, 0.12, 0.3, 0.05, 2), c: 0xc4562e, p: [k * 0.17, 0.07, 0.04] })),
]);
/** 从地里顶出来的一簇石刺：根是暗红、尖是白的，和自己人那排棕石刺分开 */
const thornGeo = () => merge([[0.34, 1.7, 0, 0, 0.12, 0.06], [0.24, 1.15, 0.36, 0.08, 0.1, -0.42], [0.24, 1, -0.34, 0.06, 0.15, 0.46], [0.18, 0.75, 0.06, -0.34, -0.45, 0]].map(([r, h, x, z, rx, rz]) => ({ g: cone(r, h, 5), c: 0xd80e3a, ct: 0xffc0c8, p: [x, h / 2 - 0.12, z], r: [rx, 0, rz], flat: true })));

export function register(arch) {
  arch.define('bat', () => batGeo(0.5), { max: 220, cut: 0xfff07a });
  arch.define('batdown', () => batGeo(-0.42), { max: 160, cut: 0xfff07a });
  arch.define('boar', boarGeo, { max: 120, cut: 0xff8fa0 });
  arch.define('sprout', sproutGeo, { max: 160, cut: 0xffe9b0 });
  arch.define('thornroot', thornGeo, { max: 120, cut: 0xffe9b0, shadow: false });
  arch.define('sporeling', sporeGeo, { max: 160, cut: 0xc8ff5a });
}

// ———————————— 招式 ————————————
const BITE = 0.5, DASH = 0.75, DIG = 0.95, FUSE = 0.85; // 四种怪各自蓄力多少秒

/** 冲锋前方有没有撞上实心的东西，或者到了岛边 */
function wallAhead(e, G) {
  const s = Math.sin(e.ang), c = Math.cos(e.ang), r = e.r * 0.8 + 0.28;
  for (const p of G.world.near(e.x, e.z, r + 0.5)) { const dx = p.x - e.x, dz = p.z - e.z; if (p.def.solid && dx * dx + dz * dz < (p.r * 0.85 + r) ** 2 && dx * s + dz * c > 0) return true; }
  return G.world.outside(e.x + s * 0.7, e.z + c * 0.7, 0.9);
}
/** 照着红条从这头顶到那头的一排石刺。只是样子，伤人在红条到点那一下算 */
function spikes(G, e) {
  const { x: x0, z: z0, a, len, half } = e.bar, s = Math.sin(a), c = Math.cos(a), k = e.scale, gap = 1.05 * k, n = Math.round(len / gap);
  for (let i = 0; i < n; i++) {
    const q = (i + 0.5) * len / n, w = (i % 2 ? 0.3 : -0.3) * half, x = x0 + s * q + c * w, z = z0 + c * q - s * w, big = k * rand(1, 1.35), wait = i * 0.012, m = prop(G, 'thornroot', x, z, { ang: rand(TAU), scale: 0.01, life: 0.55 + wait, y: -0.1 });
    every(G, () => { const t = m.t - wait; m.scale = t <= 0 ? 0.01 : big * (t < 0.1 ? ease.outBack(t / 0.1) : t > 0.35 ? Math.max(0.01, 1 - (t - 0.35) / 0.2) : 1); return m.t >= m.life; });
    if (i % 2) G.fx.dust(x, 0.1, z, 1, 0.4 * k, 0xb98a5a);
  }
}

export const defs = {
  // 在剑外面扑腾，瞅准了一头扎下来，叼一口接着飞走：红圈是下嘴的地方
  bat: {
    id: 'bat', name: '吱吱蝠', hp: 5, speed: 5.6, r: 0.42, h: 0.72, scale: 1.15, coin: 1, coinP: 0.14, color: 0xff7ab8, juice: 0xffe95c, weight: 0.5,
    init(e, G) { e.yOff = e.bead ? 0 : 1.45; e.a0 = G.arch.get('bat'); e.a1 = G.arch.get('batdown'); e.side = randSign(); e.ph = rand(TAU); e.flap = rand(6); e.cd = first(G, 0.5, 2.2); },
    ai(e, dt, G) {
      e.st += dt; e.cd -= dt; const d = ai.distHero(e, G), far = lurk(G, 6);
      if (e.state === 'wind') { // 拔高、缩身、瞄准
        ai.turn(e, angOf(e.tx - e.x, e.tz - e.z), 14, dt); e.yOff = ai.damp(e.yOff, 2.3, 8, dt); e.tiltX = ai.damp(e.tiltX, -0.6, 10, dt); e.tiltZ = Math.sin(e.st * 40) * 0.1;
        if (e.st > BITE) { ai.set(e, 'dive'); e.y0 = e.yOff; e.x0 = e.x; e.z0 = e.z; e.ang = angOf(e.tx - e.x, e.tz - e.z); G.audio.play('swing', { x: e.x, len: 3, vol: 0.35 }); }
      } else if (e.state === 'dive') { // 从起点直扎到红圈，顺势掠过去再拉起
        const p = e.st / e.fly, u = Math.min(1.6, p); e.x = e.x0 + (e.tx - e.x0) * u; e.z = e.z0 + (e.tz - e.z0) * u; e.yOff = p < 1 ? e.y0 + (0.25 - e.y0) * smooth(p) : 0.25 + 2.4 * (p - 1); e.tiltX = p < 0.85 ? 0.75 : -0.4; e.tiltZ = 0;
        if (p >= 1 && !e.bit) { e.bit = true; unwarn(e); G.audio.play('bite', { x: e.x }); if (inside(G, e.tx, e.tz, e.rr)) G.hero.hurt(1, e.x0, e.z0); }
        if (p >= 1.6) { ai.set(e, 'idle'); e.cd = rand(1.4, 2.6); e.side = randSign(); }
      } else { // 飘忽地绕着人转
        const h = G.hero, b = angOf(e.x - h.x, e.z - h.z) + e.side * 0.5, rr = far + Math.sin(e.t * 1.3 + e.ph), a = angOf(h.x + Math.sin(b) * rr - e.x, h.z + Math.cos(b) * rr - e.z), wv = Math.cos(e.t * 4.6 + e.ph);
        ai.walk(e, e.def.speed * (d > far + 3 ? 1.4 : 1), dt, a); ai.walk(e, wv * 2.2, dt, a + H); ai.turn(e, d < far + 3 ? ai.toHero(e, G) : a, 7, dt); e.tiltZ = -wv * 0.35; e.tiltX = ai.damp(e.tiltX, 0.18, 8, dt); e.yOff = ai.damp(e.yOff, 1.5 + Math.sin(e.t * 5.3 + e.ph) * 0.24, 6, dt);
        if (e.cd <= 0 && inAim(G, d, far)) { const o = ahead(G, 0.25); ai.set(e, 'wind'); e.tx = o.x; e.tz = o.z; e.bit = false; e.fly = 0.36 + Math.hypot(o.x - e.x, o.z - e.z) * 0.012; e.rr = 0.5 + 0.75 * e.scale; telegraph(e, G, 'circle', { x: o.x, z: o.z, r: e.rr, life: BITE + e.fly }); }
      }
    },
    pose(e, dt) { pace(e, e.st + (e.state === 'dive' ? BITE : 0)); e.flap += dt * (e.state === 'wind' ? 24 : 13); e.arch = (e.state === 'dive' ? e.bit : e.flap % 1 < 0.5) ? e.a0 : e.a1; },
  },

  // 在剑外面小跑找角度，刨两下蹄子，沿着红条一头撞过来，撞上东西才停
  boar: {
    id: 'boar', name: '愣头野猪', hp: 24, speed: 3.4, r: 0.78, h: 1.3, coin: 2, color: 0x7fa8ff, juice: 0xff6a7a, weight: 1.9,
    init(e, G) { e.side = randSign(); e.wp = { x: 0, z: 0 }; e.cd = first(G, 0.6, 1.8); },
    ai(e, dt, G) {
      e.st += dt; e.cd -= dt; const d = ai.distHero(e, G), a = ai.toHero(e, G), far = lurk(G, 8), s = Math.sin(e.ang), c = Math.cos(e.ang);
      if (e.state === 'wind') { // 刨地：身子后坐，后蹄扬灰
        this.lane(e); e.yOff = 0; e.tiltX = -0.18 + Math.sin(e.st * 26) * 0.08; e.tiltZ = 0; e.squash = 1 - 0.22 * e.st / DASH; e.sqV = 0; if (Math.random() < dt * 20) G.fx.dust(e.x - s * 0.9, 0.2, e.z - c * 0.9, 1, 0.3);
        if (e.st > DASH) { ai.set(e, 'charge'); e.squash = 1.25; e.hit = false; e.v = 13 + e.run * 0.5; }
      } else if (e.state === 'charge') {
        const v = e.v * Math.min(1, 0.35 + e.st * 5); ai.walk(e, v, dt); e.run -= v * dt; e.yOff = Math.abs(Math.sin(e.st * 20)) * 0.22; e.tiltX = 0.2 + Math.cos(e.st * 40) * 0.08; if (Math.random() < dt * 30) G.fx.dust(e.x - s * 0.7, 0.2, e.z - c * 0.7, 1, 0.4);
        if (!e.hit && d < e.r * 0.9 + G.hero.r * G.hero.scale) e.hit = G.hero.hurt(1, e.x - s, e.z - c);
        const wall = wallAhead(e, G); if (wall || e.run <= 0) { unwarn(e); ai.set(e, 'skid'); if (wall) { e.vx = -s * 8; e.vz = -c * 8; e.squash = 0.55; e.sqV = 0; G.fx.dust(e.x + s, 0.3, e.z + c, 6, 0.8); G.audio.play('thud', { x: e.x }); } }
      } else if (e.state === 'skid') { const k = Math.max(0, 1 - e.st / 0.4); ai.walk(e, 8 * k * k, dt); e.yOff = 0; e.tiltX = -0.25 * k; e.tiltZ = Math.sin(e.st * 14) * 0.12; if (e.st > 0.9) { ai.set(e, 'idle'); e.cd = rand(1.2, 2.2); e.side = randSign(); } }
      else {
        ai.turn(e, a + (d > far + 1.5 ? 0 : d < far * 0.7 ? e.side * 2.3 : e.side * 1.35), 4.5, dt); ai.walk(e, e.def.speed, dt); ai.hop(e, 3.6, 0.16, dt); e.tiltX = 0;
        if (e.cd <= 0 && inAim(G, d, far)) { const o = ahead(G, 0.2); ai.set(e, 'wind'); e.ang = angOf(o.x - e.x, o.z - e.z); e.run = clamp(d + 4, 7, 34); this.lane(e); telegraph(e, G, 'line', { ...e.wp, ang: e.ang, len: e.run, half: e.r * 0.95, life: DASH, follow: e.wp }); G.audio.play('charge', { x: e.x, vol: 0.6 }); }
      }
    },
    /** 红条的中心：从身子一直铺到要冲到的地方 */
    lane(e) { e.wp.x = e.x + Math.sin(e.ang) * e.run / 2; e.wp.z = e.z + Math.cos(e.ang) * e.run / 2; },
    pose: (e) => pace(e, e.st + (e.state === 'charge' ? DASH : 0)), // 冲完之前红条一直亮满
  },

  // 走两步就把胳膊插进土里，抖一阵，在人跑过去的前头横着顶出一排石刺：接着往前就撞上，得拐弯或者刹住
  sprout: {
    id: 'sprout', name: '树桩怪', hp: 16, speed: 2.7, r: 0.58, h: 1.15, coin: 1, color: 0xb9734a, juice: 0xc4ff62, weight: 1.4,
    init(e, G) { e.cd = first(G, 0.7, 2.4); },
    ai(e, dt, G) {
      e.st += dt; e.cd -= dt; const d = ai.distHero(e, G), far = lurk(G, 6);
      if (e.state === 'wind') {
        const p = Math.min(1, e.st / DIG); e.yOff = 0; e.tiltX = 0.36 * Math.min(1, p * 3); e.tiltZ = Math.sin(e.st * 40) * 0.06 * p; e.squash = 1 - 0.26 * p; e.sqV = 0;
        if (p >= 1) {
          unwarn(e); ai.set(e, 'hit'); e.squash = 1.35; e.cd = rand(2, 3.4); spikes(G, e); G.audio.play('emerge', { x: e.x, vol: 0.6 }); G.view.shake(0.08);
          const h = G.hero, { x, z, a, len, half } = e.bar, s = Math.sin(a), c = Math.cos(a), dx = h.x - x, dz = h.z - z, f = dx * s + dz * c; if (f > 0 && f < len && Math.abs(dx * c - dz * s) < half + h.r * h.scale * 0.4) h.hurt(1, e.x, e.z);
        }
      } else if (e.state === 'hit') { e.tiltX = ai.damp(e.tiltX, 0, 9, dt); e.tiltZ = 0; if (e.st > 0.6) ai.set(e, 'idle'); }
      else {
        ai.turn(e, ai.toHero(e, G), 6, dt); e.tiltX = 0;
        if (d > far) { ai.walk(e, e.def.speed * (e.yOff > 0.05 ? 1.6 : 0.6), dt); ai.hop(e, 2.3, 0.3, dt); e.tiltZ *= 1.9; } else { e.yOff = 0; e.tiltZ = Math.sin(e.t * 5) * 0.07; }
        if (e.cd <= 0 && inAim(G, d, far)) {
          const h = G.hero, go = Math.hypot(h.vx, h.vz) > 2, o = ahead(G, DIG * (G.stage.def.wind ?? 1) * 0.85), a = (go ? angOf(h.vx, h.vz) : ai.toHero(e, G)) + H, len = 7 * e.scale; ai.set(e, 'wind'); // 站着不动的就顶在脚下
          e.bar = { x: o.x - Math.sin(a) * len / 2, z: o.z - Math.cos(a) * len / 2, a, len, half: 0.6 * e.scale }; telegraph(e, G, 'line', { x: e.bar.x, z: e.bar.z, ang: a, len, half: e.bar.half, life: DIG }); G.audio.play('burrow', { x: e.x, vol: 0.5 });
        }
      }
    },
    pose: (e) => pace(e),
  },

  // 甩着胳膊冲到跟前，鼓成个球，把自己炸了。没炸之前砍掉就没事
  sporeling: {
    id: 'sporeling', name: '爆爆菇', hp: 9, speed: 4.7, r: 0.52, h: 1.25, coin: 1, color: 0xffb52e, juice: 0xfff06a, weight: 0.8,
    ai(e, dt, G) {
      e.st += dt; const d = ai.distHero(e, G), a = ai.toHero(e, G), R = span(e, 1.7);
      if (e.state === 'wind') { // 膨胀、发烫、越闪越快
        const p = e.st / FUSE; ai.turn(e, a, 5, dt); e.yOff = 0; e.tiltX = 0; e.tiltZ = Math.sin(e.st * 38) * 0.05 * (1 + p); e.squash = 1 + 0.35 * p * p + 0.06 * Math.sin(e.st * 30); e.sqV = 0; e.tint = Math.sin(e.st * e.st * 48) > 0 ? HOT : null;
        if (p >= 1) {
          const { x, z } = e; G.fx.ring(x, z, R * 1.1, { color: RED, life: 0.35, width: 0.5 }); G.fx.burst(x, 0.8, z, { n: 9, colors: [RED, 0xff8098, 0xffe4e4], r: 0.6 * R, speed: [1, 5], up: [1, 5], size: [0.3 * R, 0.55 * R], life: [0.25, 0.5], shape: SH.puff, g: -2, drag: 4, grow: true });
          G.view.shake(0.16); G.audio.play('explode', { x, vol: 0.7 }); if (inside(G, x, z, R)) G.hero.hurt(1, x, z); G.enemies.kill(e, { kind: 'silent' });
        }
      } else {
        e.tint = null; ai.turn(e, a, 7, dt); if (d > R * 0.6) ai.walk(e, e.def.speed, dt); ai.hop(e, 5.2, 0.24, dt); e.tiltZ *= 1.6; e.tiltX = 0.2; e.cd -= dt;
        if (d < R * 0.75 && G.hero.alive && e.cd <= 0) { ai.set(e, 'wind'); telegraph(e, G, 'circle', { r: R, life: FUSE, follow: e }); G.audio.play('charge', { x: e.x, vol: 0.4, pitch: 1.7 }); }
      }
    },
    pose: (e) => pace(e),
  },
};
