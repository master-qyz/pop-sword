// 赤沙的怪：骷髅兵（红条里连冲两刀）、倒钩蝎（尾巴飞上天，扎到你脚下）、木乃伊（拖着脚走，近了一头扑上来咬）、仙人球（一跺脚，地上顶出一排刺）。
import { merge, sph, cone, rbox, cyl, tor, ext, cap } from '../../render/geo.js';
import { ai } from '../../play/enemies.js';
import { SH } from '../../render/fx.js';
import { TAU, clamp, ease, rand, randSign } from '../../core/util.js';
import { ahead, bite, every, first, inAim, inside, lurk, pace, prop, span, telegraph, unwarn } from './kit.js';

const HOT = 0xff2f5f, EYE = 0x24123f, W = 0xffffff, H = Math.PI / 2;
const both = (f) => [f(-1), f(1)];

// ———————————— 仙人球 ————————————
/** 坐在陶盆里：俯视先看见一圈陶土色，跟地上的石头、绿洲的仙人掌分得开。球心高 CY */
const CY = 1.02;
const PETAL = (n, r, y, z, s, c, ct) => Array.from({ length: n }, (_, i) => { const a = i / n * TAU; return { g: sph(0.17, 6, 4), c, ct, p: [Math.sin(a) * r, y, z + Math.cos(a) * r], r: [0, a, 0], s: [0.85 * s, 0.4 * s, 1.15 * s] }; });
/** 沿球面朝外的刺。x y z 为相对球心的位置 */
const THORN = (x, y, z, l = 0.26) => { const a = Math.atan2(x, z), t = Math.atan2(Math.hypot(x, z), y); return { g: cone(0.055, l, 4), c: 0xfff6d0, p: [x, y + CY, z], r: [t * Math.cos(a), 0, -t * Math.sin(a)] }; };
const cactusGeo = () => merge([
  { g: cyl(0.6, 0.44, 0.56, 12), c: 0x8a3f1c, ct: 0xc9693a, p: [0, 0.28, 0] }, { g: cyl(0.74, 0.7, 0.2, 14), c: 0xb5562a, ct: 0xf0965c, p: [0, 0.58, 0] },
  { g: sph(0.6, 12, 9), c: 0x1f8f5a, ct: 0x7fe066, p: [0, CY, 0], s: [1, 1.08, 1] },
  // 棱：四个竖环 = 八条棱，俯视像颗星
  ...[0, 1, 2, 3].map((i) => ({ g: tor(0.575, 0.09, 3, 14), c: 0x36b264, ct: 0xb6f57a, p: [0, CY, 0], r: [0, (i + 0.5) * Math.PI / 4, 0], s: [1, 1.08, 1] })),
  ...[1, 2, 3, 4, 5, 6].map((i) => { const a = (i + 0.5) / 8 * TAU; return THORN(Math.sin(a) * 0.68, 0.06 + (i % 2) * 0.12, Math.cos(a) * 0.68); }),
  ...[1, 2, 3, 4, 5, 6].map((i) => { const a = (i + 0.5) / 8 * TAU; return THORN(Math.sin(a) * 0.5, 0.48, Math.cos(a) * 0.5); }),
  ...PETAL(5, 0.18, CY + 0.68, -0.16, 1.1, 0xff3f8a, 0xff9ac0), { g: sph(0.11, 6, 5), c: 0xffe14a, p: [0, CY + 0.76, -0.16] },
  ...both((k) => ({ g: cap(0.15, 0.22, 2, 7), c: 0x2aa060, ct: 0x9bee6e, p: [k * 0.8, CY + 0.18, 0], r: [0, 0, -k * 0.35] })),
  ...both((k) => ({ g: cyl(0.12, 0.12, 0.3, 6), c: 0x2aa060, p: [k * 0.66, CY - 0.02, 0], r: [0, 0, H] })),
  // 脸朝斜上方，俯视角也看得到它在憋气
  ...both((k) => ({ g: sph(0.155, 8, 6), c: W, p: [k * 0.19, CY + 0.38, 0.5], r: [-0.5, 0, 0], s: [1, 1.1, 0.5] })),
  ...both((k) => ({ g: sph(0.078, 6, 5), c: EYE, p: [k * 0.155, CY + 0.4, 0.58], s: [1, 1.2, 0.6] })),
  { g: sph(0.11, 7, 5), c: 0x5a1f3f, p: [0, CY + 0.14, 0.64], r: [-0.3, 0, 0], s: [1.1, 1, 0.5] },
  ...both((k) => ({ g: sph(0.1, 6, 4), c: 0xff8fa8, p: [k * 0.36, CY + 0.2, 0.52], s: [1, 0.6, 0.5] })),
]);
/** 地里顶出来的一丛：根是暗红、尖是白的，和自己人那排棕石刺分开 */
const thornGeo = () => merge([[0, 0, 0.3, 1.5, 0, 0], [0.34, 0.1, 0.2, 0.95, 0.1, -0.42], [-0.32, 0.14, 0.2, 1.05, 0.12, 0.4], [0.05, -0.32, 0.18, 0.8, -0.45, 0]].map(([x, z, r, h, rx, rz]) => ({ g: cone(r, h, 5), c: 0xd80e3a, ct: 0xffc0c8, p: [x, h / 2 - 0.15, z], r: [rx, 0, rz], flat: true })));

// ———————————— 骷髅兵 ————————————
const BONE = 0xe9dcc4, BONE2 = 0xffffff, SASH = 0x2f9e2a, SASH2 = 0x8ff04e;
/** 弯刀：k 为左右手 */
const SABER = (k) => [
  { g: cyl(0.055, 0.055, 0.42, 5), c: BONE, p: [k * 0.5, 0.76, 0.06], r: [0.8, 0, k * 0.6] },
  { g: ext([[-0.1, 0], [0.11, 0], [0.2, 0.42], [0.13, 0.86], [-0.15, 1.18], [-0.04, 0.74], [-0.07, 0.36]].map(([x, y]) => [k * x, y]), 0.07), c: 0xa9bce0, ct: W, p: [k * 0.66, 0.68, 0.2], r: [0.75, -k * 0.9, -k * 0.35] },
  { g: rbox(0.26, 0.07, 0.14, 0.03, 2), c: 0xffc83a, p: [k * 0.66, 0.68, 0.2], r: [0.75, -k * 0.9, -k * 0.35] },
];
const skeletonGeo = () => merge([
  { g: sph(0.44, 13, 10), c: BONE, ct: BONE2, p: [0, 1.32, -0.02], s: [1, 0.92, 1] },
  { g: rbox(0.44, 0.22, 0.32, 0.08, 2), c: BONE, p: [0, 1.0, 0.16] },
  { g: tor(0.415, 0.075, 4, 13), c: SASH, ct: SASH2, p: [0, 1.42, -0.06], r: [H + 0.34, 0, 0] },
  ...both((k) => ({ g: cone(0.13, 0.5, 4), c: SASH, ct: SASH2, p: [k * 0.12, 1.14, -0.54], r: [-2.5, 0, k * 0.45] })),
  // 黑洞洞的大眼窝里两点鬼火
  ...both((k) => ({ g: sph(0.175, 8, 6), c: 0x2b1740, p: [k * 0.185, 1.39, 0.335], r: [-0.6, 0, 0], s: [1, 1.15, 0.5] })),
  ...both((k) => ({ g: sph(0.08, 6, 5), c: 0x9dff5a, p: [k * 0.17, 1.4, 0.42] })),
  { g: cone(0.05, 0.1, 3), c: 0x2b1740, p: [0, 1.19, 0.42], r: [-0.3, 0, 0] },
  { g: rbox(0.3, 0.42, 0.24, 0.08, 2), c: 0x4a3a5e, p: [0, 0.7, 0] },
  ...[0.82, 0.66].map((y) => ({ g: tor(0.21, 0.05, 3, 9), c: BONE2, p: [0, y, 0], r: [H, 0, 0], s: [1, 0.8, 1] })),
  { g: cyl(0.3, 0.2, 0.18, 8), c: SASH, ct: SASH2, p: [0, 0.46, 0] },
  ...both((k) => ({ g: cyl(0.065, 0.065, 0.4, 5), c: BONE, p: [k * 0.13, 0.22, 0] })), ...both((k) => ({ g: rbox(0.18, 0.1, 0.28, 0.04, 2), c: BONE2, p: [k * 0.14, 0.05, 0.05] })),
  ...both((k) => ({ g: sph(0.13, 6, 5), c: BONE2, p: [k * 0.33, 0.9, 0] })), ...SABER(-1), ...SABER(1),
]);

// ———————————— 蝎子 ————————————
const PINCER = (k) => [
  { g: cyl(0.08, 0.09, 0.42, 5), c: 0x4a2398, p: [k * 0.5, 0.36, 0.48], r: [H, 0, -k * 0.7] },
  { g: sph(0.23, 8, 6), c: 0x6a35cf, ct: 0xc08cff, p: [k * 0.66, 0.4, 0.76], s: [0.95, 0.75, 1.1] },
  { g: cone(0.12, 0.44, 5), c: 0xc08cff, p: [k * 0.76, 0.42, 1.06], r: [H, 0, k * 0.22] }, { g: cone(0.09, 0.36, 5), c: 0xc08cff, p: [k * 0.54, 0.42, 1.04], r: [H, 0, -k * 0.3] },
];
const TAIL = [[0.52, -0.62, 0.23], [0.86, -0.95, 0.21], [1.28, -0.98, 0.19], [1.6, -0.7, 0.18], [1.68, -0.28, 0.24]];
const scorpionGeo = (tail) => merge([
  { g: sph(0.46, 12, 9), c: 0x5a2bb8, ct: 0xb07aff, p: [0, 0.42, 0.12], s: [1, 0.72, 1.05] },
  { g: sph(0.38, 10, 7), c: 0x5a2bb8, ct: 0xa468ff, p: [0, 0.44, -0.3], s: [1, 0.78, 1] },
  ...[-0.02, -0.3].map((z, i) => ({ g: tor(0.38 - i * 0.03, 0.05, 3, 9, Math.PI), c: 0xe9c8ff, p: [0, 0.45, z], r: [-0.12, 0, 0], s: [1.08, 0.86, 1] })),
  ...PINCER(-1), ...PINCER(1),
  ...[0.12, -0.12, -0.36].flatMap((z, i) => both((k) => ({ g: cone(0.055, 0.56, 4), c: 0x3d1d84, p: [k * 0.62, 0.2, z], r: [0, k * (0.3 - i * 0.35), -k * 2.15] }))),
  ...both((k) => ({ g: sph(0.12, 7, 5), c: 0xfff06a, p: [k * 0.16, 0.7, 0.4], s: [1, 1, 0.8] })),
  ...both((k) => ({ g: sph(0.055, 6, 5), c: EYE, p: [k * 0.145, 0.74, 0.48] })),
  ...(tail ? [...TAIL.map(([y, z, r], i) => ({ g: sph(r, 8, 6), c: i === 4 ? 0x8a3cff : 0x5a2bb8, ct: i === 4 ? 0xe6ccff : 0xb07aff, p: [0, y, z] })), { g: cone(0.12, 0.46, 6), c: 0xffe14a, ct: 0xfff6b0, p: [0, 1.56, 0.06], r: [2, 0, 0] }] : [{ g: sph(0.17, 8, 6), c: 0xe6ccff, p: [0, 0.52, -0.62] }]),
]);
/** 飞出去的那条尾巴，针尖朝下 */
const stingerGeo = () => merge([
  { g: cone(0.34, 1.1, 7), c: 0xffd0d8, ct: HOT, p: [0, 0.35, 0], r: [Math.PI, 0, 0] }, { g: sph(0.52, 10, 8), c: 0x8a3cff, ct: 0xe6ccff, p: [0, 1.2, 0] },
  ...[[1.85, 0.4], [2.4, 0.35], [2.9, 0.3], [3.32, 0.24]].map(([y, r], i) => ({ g: sph(r, 9, 7), c: 0x5a2bb8, ct: 0xb07aff, p: [Math.sin(i * 0.9) * 0.14, y, 0] })),
]);

// ———————————— 木乃伊 ————————————
const LINEN = 0xf0ddb8, LINEN2 = 0xffffff, VOID = 0xa82468, VOID2 = 0xff6fb5;
/** 一圈绷带。p 为中心，tilt 缠歪的角度 */
const WRAP = (r, w, p, tilt, c = LINEN2) => ({ g: tor(r, w, 3, 10), c, p, r: [H + tilt, tilt * 0.7, 0] });
const ARM = (k, y, z, l) => [{ g: cap(0.125, l, 2, 7), c: LINEN, ct: LINEN2, p: [k * 0.37, y, z + l * 0.5], r: [H, 0, 0] }, { g: sph(0.17, 7, 5), c: LINEN2, p: [k * 0.37, y, z + l + 0.14] }, { g: cyl(0.135, 0.135, 0.09, 7), c: VOID2, p: [k * 0.37, y, z + l * 0.62], r: [H, 0, 0] }];
const mummyGeo = () => merge([
  ...both((k) => ({ g: cap(0.15, 0.24, 2, 7), c: LINEN, ct: LINEN2, p: [k * 0.17, 0.26, 0] })), ...both((k) => ({ g: rbox(0.24, 0.15, 0.36, 0.06, 2), c: LINEN2, p: [k * 0.18, 0.08, 0.06] })),
  { g: cyl(0.32, 0.28, 0.56, 10), c: VOID, ct: VOID2, p: [0, 0.76, 0] }, WRAP(0.29, 0.08, [0, 0.58, 0], 0.14, LINEN), WRAP(0.31, 0.08, [0, 0.8, 0], -0.16),
  // 头：绷带缠得七扭八歪，缝里透出粉红，一大一小两只眼，一张等着咬人的嘴
  { g: sph(0.42, 10, 7), c: VOID, ct: VOID2, p: [0, 1.36, 0.02], s: [1, 0.96, 1] },
  WRAP(0.37, 0.09, [0, 1.12, 0.02], -0.1, LINEN), WRAP(0.31, 0.1, [0, 1.6, -0.04], -0.2), WRAP(0.14, 0.1, [0.02, 1.73, -0.01], 0.12, LINEN), { g: tor(0.4, 0.075, 3, 10, Math.PI * 1.15), c: LINEN2, p: [0, 1.38, -0.05], r: [H, 0, -0.24] },
  { g: sph(0.17, 8, 6), c: 0xffe14a, p: [0.16, 1.49, 0.37], r: [-0.4, 0, 0], s: [1, 1.05, 0.55] }, { g: sph(0.082, 6, 5), c: EYE, p: [0.15, 1.51, 0.46] },
  { g: sph(0.1, 7, 5), c: 0xffe14a, p: [-0.18, 1.46, 0.38], s: [1, 1, 0.6] }, { g: sph(0.048, 5, 4), c: EYE, p: [-0.175, 1.47, 0.44] },
  { g: sph(0.15, 8, 5), c: EYE, p: [0.01, 1.24, 0.4], s: [1.35, 0.7, 0.5] }, ...both((k) => ({ g: cone(0.045, 0.13, 4), c: W, p: [k * 0.09, 1.27, 0.47], r: [Math.PI, 0, 0] })),
  { g: rbox(0.15, 0.05, 0.44, 0.02, 2), c: LINEN2, p: [-0.2, 1.34, -0.5], r: [-0.55, 0.4, 0] },
  ...ARM(-1, 0.98, 0.08, 0.5), ...ARM(1, 0.92, 0.08, 0.42), { g: rbox(0.13, 0.04, 0.5, 0.02, 2), c: LINEN2, p: [0.38, 0.66, 0.56], r: [1.2, 0, 0.1] },
]);

export function register(arch) {
  arch.define('cactus', cactusGeo, { max: 120, cut: 0xe6ffb0 });
  arch.define('thornrow', thornGeo, { max: 120, cut: W });
  arch.define('skeleton', skeletonGeo, { max: 160, cut: 0x9dff5a });
  arch.define('scorpion', () => scorpionGeo(true), { max: 160, cut: 0xffe95c });
  arch.define('scorpionbare', () => scorpionGeo(false), { max: 120, cut: 0xffe95c });
  arch.define('stinger', stingerGeo, { max: 24, cut: 0xffe95c });
  arch.define('mummy', mummyGeo, { max: 160, cut: VOID2 });
}

// ———————————— 出手 ————————————
/** 主角踩没踩在从 (x,z) 朝 a 去的长条里 */
const onBar = (G, x, z, a, len, half) => { const h = G.hero, r = h.r * h.scale * 0.4, dx = h.x - x, dz = h.z - z, f = dx * Math.sin(a) + dz * Math.cos(a); return f > -r && f < len + r && Math.abs(dx * Math.cos(a) - dz * Math.sin(a)) < half + r; };
/** 身边一圈全顶出刺来：从里往外冒，铺满半径 R 的红圈 */
function thorns(G, x, z, R, k) {
  const n = 22, a0 = rand(TAU);
  for (let i = 0; i < n; i++) {
    const f = Math.sqrt((i + 1.5) / (n + 1)) * R * 0.92, a = a0 + i * 2.4, wait = f / R * 0.12, s = prop(G, 'thornrow', x + Math.sin(a) * f, z + Math.cos(a) * f, { ang: rand(TAU), scale: 0.01, life: 0.6 + wait, hidden: true });
    every(G, () => { const p = (s.t - wait) / 0.6; s.hidden = p <= 0; if (p > 0) s.scale = k * 1.15 * (p < 0.2 ? ease.outBack(p / 0.2) : p > 0.65 ? Math.max(0.01, 1 - (p - 0.65) / 0.35) : 1); return p >= 1; });
  }
}
/** 尾巴飞上天，等红圈满了扎在里头，再缩回去。e 半路被打断，尾巴就收回来，不伤人 */
function sting(e, G, x, z, r) {
  const w = e.warn, k = e.scale, up = 17 * k, s = prop(G, 'stinger', e.x - Math.sin(e.ang) * 0.6 * k, e.z - Math.cos(e.ang) * 0.6 * k, { scale: k * 0.8, life: 99, y: k }); let hit = 0;
  e.arch = G.arch.get('scorpionbare'); const back = () => { s.t = 1e9; if (e.alive) { e.arch = G.arch.get('scorpion'); e.sqV = 5; } return true; };
  every(G, () => {
    if (hit) { s.y = s.t < hit + 0.32 ? 0 : (s.t - hit - 0.32) * 60 * k; return s.t > hit + 0.6 && back(); }
    if (e.warn !== w || !e.alive) return back();
    const left = w.life - w.t; if (left > 0.17) { s.y = k + s.t * s.t * 260 * k; s.hidden = s.y > up * 1.6; return false; }
    s.hidden = false; s.x = x; s.z = z; s.y = up * Math.max(0, (left - 0.04) / 0.13); if (left > 0.04) return false;
    hit = s.t; s.y = 0; unwarn(e); ai.set(e, 'stuck'); G.fx.dust(x, 0.1, z, 6, r * 0.6, 0xffe6bc); G.fx.ring(x, z, r * 1.15, { color: W, life: 0.25 }); G.audio.play('thud', { x, vol: 0.6 }); if (inside(G, x, z, r)) bite(G, 'scorpion', x, z);
    return false;
  });
}

export const defs = {
  // 跑到跟前，红条一亮就顺着冲过去砍一刀，转身再来一刀：连着躲两下
  skeleton: {
    id: 'skeleton', name: '骷髅兵', hp: 20, speed: 3.9, r: 0.48, h: 1.55, coin: 1, color: 0xfff3d0, juice: 0x9dff5a, weight: 1.1,
    init(e, G) { e.cd = first(G, 0.2, 1); },
    ai(e, dt, G) {
      e.st += dt; e.cd -= dt; const d = ai.distHero(e, G), L = span(e, 4), half = 0.75 * e.scale;
      if (e.state === 'wind') {
        const T = e.n ? 0.42 : 0.62; e.yOff = 0; e.tiltZ = 0; e.tiltX = -0.4 * Math.min(1, e.st / T * 1.6);
        if (e.st > T) { unwarn(e); ai.set(e, 'dash'); e.tiltX = 0.6; e.squash = 0.8; G.audio.play('swing', { x: e.x, len: 3, vol: 0.4 }); G.fx.burst(e.x + Math.sin(e.ang) * L * 0.5, 0.8 * e.scale, e.z + Math.cos(e.ang) * L * 0.5, { n: 5, color: W, ang: e.ang, spread: 0.12, r: half, speed: [10, 18], up: [0, 0.5], size: [0.2, 0.36], life: [0.12, 0.2], shape: SH.streak, g: 0 }); if (onBar(G, e.x, e.z, e.ang, L, half)) G.hero.hurt(1, e.x, e.z); }
      } else if (e.state === 'dash') {
        if (e.st < 0.15) ai.walk(e, (L - e.r) / 0.15, dt); else e.tiltX = ai.damp(e.tiltX, 0, 10, dt);
        if (e.st > 0.32) { if (e.n++) { ai.set(e, 'rest'); e.cd = rand(1.4, 2.4); } else this.lash(e, G, L, half, 0.42); }
      } else if (e.state === 'rest') { e.tiltX = 0.22; e.tiltZ = Math.sin(e.st * 14) * 0.1; if (e.st > 0.7) ai.set(e, 'idle'); }
      else {
        ai.turn(e, ai.toHero(e, G), 9, dt); e.tiltX = 0.14;
        if (d > L * 0.75) { ai.walk(e, e.def.speed, dt); ai.hop(e, 3.8, 0.2, dt); } else { e.yOff = 0; e.tiltZ = 0; if (d < L * 0.45) ai.walk(e, -1.6, dt); if (e.cd <= 0) { e.n = 0; this.lash(e, G, L, half, 0.62); } }
      }
    },
    lash(e, G, len, half, life) { ai.set(e, 'wind'); e.ang = ai.toHero(e, G); telegraph(e, G, 'line', { ang: e.ang, len, half, life }); },
    pose: (e) => pace(e),
  },
  // 在剑外头横着走，尾巴远远扎过来：看见脚下红圈就挪开
  scorpion: {
    id: 'scorpion', name: '倒钩蝎', hp: 17, speed: 4, r: 0.64, h: 0.95, coin: 1, color: 0xa468ff, juice: 0xe6ccff, weight: 1.1,
    init(e, G) { G.arch.get('scorpionbare'); G.arch.get('stinger'); e.side = randSign(); e.sideT = rand(1, 2.4); e.cd = first(G, 0.5, 2); },
    ai(e, dt, G) {
      e.st += dt; e.cd -= dt; const d = ai.distHero(e, G), a = ai.toHero(e, G), far = lurk(G);
      if (e.state === 'wind' || e.state === 'stuck') { ai.turn(e, a, 6, dt); e.yOff = 0; e.tiltZ = 0; e.tiltX = ai.damp(e.tiltX, 0.3, 9, dt); if (e.st > (e.state === 'wind' ? 2 : 0.7)) { ai.set(e, 'idle'); e.cd = rand(2.8, 4.2); } return; }
      if ((e.sideT -= dt) <= 0) { e.sideT = rand(1.2, 2.8); e.side *= -1; }
      ai.turn(e, a, 9, dt); ai.walk(e, e.def.speed * (d > far + 2 ? 0.25 : 0.55), dt, a + e.side * H); ai.walk(e, clamp((d - far) * 1.5, -1.8, e.def.speed), dt, a);
      e.hopT = (e.hopT ?? rand(1)) + dt * 6; const s = Math.sin(e.hopT * Math.PI); e.yOff = Math.abs(s) * 0.09; e.tiltZ = -e.side * 0.13 + s * 0.07; e.tiltX = ai.damp(e.tiltX, 0, 8, dt);
      if (e.cd <= 0 && inAim(G, d, far)) { const o = ahead(G, rand(0.1, 0.45)), r = 1.45 * e.scale; ai.set(e, 'wind'); e.squash = 0.6; telegraph(e, G, 'circle', { x: o.x, z: o.z, r, life: 1.05 }); sting(e, G, o.x, o.z, r); G.audio.play('spit', { x: e.x }); }
    },
  },
  // 拖着脚一步一顿，近了突然一扑。咬着人就鼓起来一圈
  mummy: {
    id: 'mummy', name: '木乃伊', hp: 23, speed: 3.1, r: 0.5, h: 1.75, coin: 1, color: 0xffd0e8, juice: VOID2, weight: 1.2,
    init(e, G) { e.cd = first(G, 0.4, 1.6); },
    ai(e, dt, G) {
      e.cd -= dt; const d = ai.distHero(e, G); e.fed = false;
      if (d < 6.5 * e.scale && e.cd <= 0 && G.enemies.canLeap(e)) { const o = ahead(G, 0.2); G.enemies.leap(e, o.x, o.z); G.audio.play('bite', { x: e.x, vol: 0.4 }); return; }
      ai.turn(e, ai.toHero(e, G), 5, dt); e.hopT = (e.hopT ?? rand(1)) + dt * 1.9; const s = Math.sin(e.hopT * Math.PI); e.tiltZ = s * 0.22; e.tiltX = 0.1 + 0.08 * Math.abs(s); e.yOff = Math.max(0, Math.abs(s) - 0.5) * 0.2;
      if (d > 2.2 * e.scale) ai.walk(e, e.def.speed * (0.45 + 1.1 * s * s), dt);
    },
    pose(e, dt, G) {
      const q = e.leap; if (q?.phase !== 'down' || e.fed) return; e.fed = true; const h = G.hero; if (h.flash < 0.9 || !inside(G, e.x, e.z, q.r)) return;
      e.scale *= 1.18; e.hp = e.maxHp; e.squash = 1.5; G.fx.burst(h.x, 1, h.z, { n: 6, colors: [VOID2, 0xffd0e8], ang: Math.atan2(e.x - h.x, e.z - h.z), spread: 0.4, speed: [4, 9], up: [2, 5], size: [0.2, 0.36], shape: SH.dot, life: [0.25, 0.4] });
    },
  },
  // 一跳一跳挪近，憋足了往下一墩，身边一圈全顶出刺来：红圈是它的地盘，绕着走，或者趁它憋气先砍了
  cactus: {
    id: 'cactus', name: '仙人球', hp: 26, speed: 3.6, r: 0.7, h: 1.8, coin: 2, color: 0x8fe86a, juice: 0xe6ffb0, weight: 3,
    init(e, G) { G.arch.get('thornrow'); e.cd = first(G, 0.3, 1); },
    ai(e, dt, G) {
      e.st += dt; e.cd -= dt; const d = ai.distHero(e, G), a = ai.toHero(e, G), R = Math.max(span(e, 2.6), G.sword.reach * 0.38), T = 0.95;
      if (e.state === 'wind') { // 蹲得越来越低，抖得越来越凶，蹦起来一墩
        const p = Math.min(1, e.st / T); e.squash = p < 0.8 ? 1 - 0.4 * ease.outQuad(p / 0.8) : 1.3; e.sqV = 0; e.tiltX = 0; e.tiltZ = Math.sin(e.st * 44) * 0.06 * p; e.yOff = p < 0.8 ? 0 : Math.sin((p - 0.8) / 0.2 * Math.PI) * 0.9 * e.scale;
        if (p >= 1) { unwarn(e); ai.set(e, 'idle'); e.squash = 0.55; e.yOff = 0; e.cd = rand(2.6, 3.8); thorns(G, e.x, e.z, e.R, e.scale); G.audio.play('slam', { x: e.x, vol: 0.4 }); G.view.shake(0.08); if (inside(G, e.x, e.z, e.R)) G.hero.hurt(1, e.x, e.z); }
        return;
      }
      ai.turn(e, a, 4, dt); e.tiltX = 0; if (d > R * 0.7) { ai.walk(e, e.def.speed, dt); ai.hop(e, 2.6, 0.3, dt); } else { e.yOff = 0; e.tiltZ = Math.sin(e.t * 2.4) * 0.07; }
      if (e.cd <= 0 && d < R * 1.15) { ai.set(e, 'wind'); e.R = R; telegraph(e, G, 'circle', { r: R, life: T }); G.audio.play('charge', { x: e.x, vol: 0.4 }); }
    },
    pose: (e) => pace(e),
  },
};
