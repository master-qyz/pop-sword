// 幽林的怪：吱吱蝠、野猪、树桩怪（残根 / 新芽）、爆爆菇。
import * as THREE from 'three';
import { merge, sph, cone, rbox, cyl, tor, ext } from '../../render/geo.js';
import { ai } from '../../play/enemies.js';
import { TAU, angDiff, angOf, clamp, rand, randSign, smooth } from '../../core/util.js';
import { SH } from '../../render/fx.js';
import { ahead, bite, every, first, inAim, inside, lurk, might, pace, puff, rise, span, sprouting, swept, telegraph, unveil, unwarn, warm } from './kit.js';

const EYE = 0x24123f, W = 0xffffff, H = Math.PI / 2;
const HOT = new THREE.Color(1.7, 0.8, 0.6);

// ———————————— 模型 ————————————
const both = (f) => [f(-1), f(1)];

/** 蝙蝠：两帧翅膀（上扬 / 下压）轮换 */
const batGeo = (lift) => merge([
  { g: sph(0.31, 14, 10), c: 0x4b2a94, ct: 0x9b6bff, p: [0, 0.34, 0], s: [1, 0.95, 1] },
  { g: cone(0.12, 0.22, 5), c: 0xb48cff, p: [0, 0.66, -0.06], r: [-0.5, 0, 0], flat: true },
  ...both((k) => ({ g: ext([[0.1, -0.2], [0.55, -0.36], [1.02, -0.12], [0.9, 0.24], [0.7, 0.1], [0.54, 0.36], [0.34, 0.16], [0.1, 0.28]], 0.04), c: 0xff4f9a, p: [0, 0.36, 0], r: [-H, -k * lift, 0], s: [k, 1, 1] })),
  ...both((k) => ({ g: cyl(0.035, 0.05, 0.92, 5), c: 0x5b34ad, p: [k * 0.54 * Math.cos(lift), 0.37 + 0.54 * Math.sin(lift), 0.27], r: [0, k * 0.18, -k * (H - lift)] })),
  ...both((k) => ({ g: cone(0.16, 0.36, 6), c: 0x6b42c4, ct: 0xb48cff, p: [k * 0.24, 0.68, -0.04], r: [-0.1, 0, -k * 0.5] })),
  ...both((k) => ({ g: cone(0.09, 0.24, 5), c: 0xff8fc0, p: [k * 0.24, 0.66, 0.045], r: [-0.04, 0, -k * 0.5] })),
  ...both((k) => ({ g: sph(0.13, 8, 6), c: 0xffe95c, p: [k * 0.145, 0.49, 0.235], r: [-0.5, 0, 0], s: [1, 1.1, 0.6] })),
  ...both((k) => ({ g: sph(0.062, 6, 5), c: EYE, p: [k * 0.115, 0.515, 0.31], s: [0.9, 1.2, 0.6] })),
  ...both((k) => ({ g: cone(0.045, 0.14, 4), c: W, p: [k * 0.08, 0.24, 0.3], r: [Math.PI - 0.3, 0, 0] })),
]);

const boarGeo = () => merge([
  { g: sph(0.7, 16, 12), c: 0x7a3526, ct: 0xd97d48, p: [0, 0.72, -0.18], s: [0.9, 0.82, 1.12] },
  { g: sph(0.5, 14, 10), c: 0x8f4029, ct: 0xe88d54, p: [0, 0.74, 0.5], s: [1, 0.92, 0.86] },
  // 鬃毛：从额头一路立到屁股
  ...[[0.62, 1.17, 0.36], [0.76, 1.33, 0.12], [0.8, 1.38, -0.16], [0.7, 1.32, -0.44], [0.5, 1.16, -0.7]].map(([s, y, z], i) => ({ g: cone(0.24, 0.52, 5), c: 0x4a2348, ct: 0x8d3f6a, p: [0, y, z], r: [-0.35 - i * 0.14, 0, 0], s: [0.6, s, 1], flat: true })),
  { g: cyl(0.22, 0.27, 0.26, 12), c: 0xff9d8c, ct: 0xffc0a6, p: [0, 0.62, 0.96], r: [H, 0, 0] },
  ...both((k) => ({ g: sph(0.05, 6, 5), c: 0x7a2c3c, p: [k * 0.085, 0.65, 1.09], s: [0.8, 1.4, 0.5] })),
  ...both((k) => ({ g: cone(0.1, 0.42, 6), c: 0xffe9c2, ct: W, p: [k * 0.35, 0.66, 0.98], r: [0.5, 0, -k * 0.5] })),
  ...both((k) => ({ g: cone(0.17, 0.34, 5), c: 0x7a3526, ct: 0xd97d48, p: [k * 0.44, 1.12, 0.38], r: [0.1, 0, -k * 0.85], s: [1.15, 1.1, 0.6] })),
  ...both((k) => ({ g: sph(0.13, 8, 6), c: W, p: [k * 0.22, 1.02, 0.79], r: [-0.6, 0, 0], s: [1, 1.1, 0.6] })),
  ...both((k) => ({ g: sph(0.068, 6, 5), c: EYE, p: [k * 0.185, 1.03, 0.87] })),
  ...both((k) => ({ g: rbox(0.32, 0.1, 0.12, 0.04, 2), c: 0x4a2348, p: [k * 0.23, 1.17, 0.73], r: [-0.3, 0, k * 0.4] })),
  ...[[-0.36, 0.34], [0.36, 0.34], [-0.36, -0.6], [0.36, -0.6]].map(([x, z]) => ({ g: cyl(0.15, 0.13, 0.34, 7), c: 0x4a2348, p: [x, 0.17, z] })),
  { g: tor(0.1, 0.035, 5, 8, 4.6), c: 0xff9d8c, p: [0, 0.9, -1], r: [0, H, 0] },
]);

/** 树桩主体（活体与残根共用配色） */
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
const rootGeo = () => merge([
  { g: cyl(0.52, 0.58, 0.3, 11), c: 0x7c4632, ct: 0xb9734a, p: [0, 0.17, 0], flat: true },
  ...RINGS(0.34, 1.08), ...ROOTS(6, 0.56, 0.62),
  { g: cyl(0.04, 0.05, 0.16, 5), c: 0x57b83e, p: [0, 0.44, 0] }, LEAF(0.13, 0.54, 0, H, 0.55), LEAF(-0.13, 0.54, 0, -H, 0.55),
  { g: sph(0.16, 7, 5), c: 0x57b83e, ct: 0x9be85a, p: [0.42, 0.26, -0.3], s: [1.1, 0.6, 1] },
]);

/** 爆爆菇：圆滚滚的伞盖像颗炸弹，头顶一截引信 */
const sporeGeo = () => merge([
  { g: cyl(0.24, 0.3, 0.42, 9), c: 0xffe2b4, p: [0, 0.32, 0] },
  { g: sph(0.58, 14, 11), c: 0xc21f3c, ct: 0xff6a2a, p: [0, 0.86, 0], s: [1, 0.88, 1] },
  { g: cyl(0.5, 0.34, 0.1, 12), c: 0xffd08a, p: [0, 0.5, 0] },
  ...[[0.42, 1.14, -0.1], [-0.42, 1.12, -0.12], [0.2, 1.24, -0.36], [-0.18, 1.02, -0.52], [0.56, 0.82, 0.1], [-0.56, 0.84, 0.08], [0.42, 0.8, -0.42]].map((p, i) => ({ g: sph(0.14 - (i % 3) * 0.02, 7, 5), c: 0xfff3a0, p, s: [1, 0.7, 1] })),
  { g: cyl(0.05, 0.07, 0.26, 6), c: 0x5a3560, p: [0, 1.46, -0.02], r: [-0.3, 0, 0.2] }, { g: sph(0.12, 8, 6), c: 0xffef5a, p: [-0.03, 1.61, -0.06] }, { g: tor(0.13, 0.05, 5, 10), c: 0x5a3560, p: [0, 1.36, -0.02], r: [H, 0, 0] },
  // 脸长在伞盖上：俯视角一眼看到它在瞪你
  ...both((k) => ({ g: sph(0.16, 8, 6), c: W, p: [k * 0.19, 1.02, 0.46], r: [-0.45, 0, 0], s: [1, 1.1, 0.5] })),
  ...both((k) => ({ g: sph(0.075, 6, 5), c: EYE, p: [k * 0.14, 1.03, 0.54] })),
  ...both((k) => ({ g: rbox(0.3, 0.09, 0.1, 0.03, 2), c: 0x5a2038, p: [k * 0.21, 1.2, 0.4], r: [-0.5, 0, k * 0.42] })),
  { g: sph(0.12, 8, 6), c: 0x5a2038, p: [0, 0.8, 0.55], s: [1.5, 0.6, 0.4] },
  ...both((k) => ({ g: rbox(0.2, 0.12, 0.3, 0.05, 2), c: 0xc4562e, p: [k * 0.17, 0.07, 0.04] })),
]);
/** 从地里顶出来的一截带刺老根 */
const thornGeo = () => merge([
  { g: cone(0.26, 1.5, 6), c: 0x5a2f24, ct: 0xb9734a, p: [0, 0.7, 0], r: [0.12, 0, 0.08], flat: true },
  ...[[-0.3, 0.4, 0.5], [0.34, 0.36, -0.5], [0.05, 0.34, 0.1]].map(([x, y, k], i) => ({ g: cone(0.17, 0.85, 5), c: 0x6f3d2c, ct: 0xd08a52, p: [x, y, i === 2 ? 0.32 : -0.05], r: [i === 2 ? 0.6 : 0, 0, k], flat: true })),
  ...[[0.13, 0.7, 0.12, -1.1], [-0.13, 0.95, 0.06, 1.1], [0.1, 1.12, -0.02, -1]].map(([x, y, z, k]) => ({ g: cone(0.06, 0.24, 4), c: 0x5fd84a, ct: 0xc4ff62, p: [x, y, z], r: [0, 0, k] })),
]);
const coreGeo = () => merge([
  { g: sph(0.34, 12, 9), c: 0xff5a1f, ct: 0xfff06a, p: [0, 0, 0] },
  ...[[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, -1]].map(([x, y, z]) => ({ g: cone(0.13, 0.3, 5), c: 0xfff3a0, p: [x * 0.42, y * 0.42, z * 0.42], r: [z * H, 0, -x * H] })),
]);

export function register(arch) {
  arch.define('bat', () => batGeo(0.5), { max: 220, cut: 0xfff07a });
  arch.define('batdown', () => batGeo(-0.42), { max: 160, cut: 0xfff07a });
  arch.define('boar', boarGeo, { max: 120, cut: 0xff8fa0 });
  arch.define('sprout', sproutGeo, { max: 160, cut: 0xffe9b0 });
  arch.define('sproutroot', rootGeo, { max: 60, cut: 0xffe9b0 });
  arch.define('thornroot', thornGeo, { max: 120, cut: 0xffe9b0, shadow: false });
  arch.define('sporeling', sporeGeo, { max: 160, cut: 0xc8ff5a });
  arch.define('sporecore', coreGeo, { max: 60, cut: 0xffffff });
}

// ———————————— 野猪 ————————————
/** 冲锋前方是否撞上实心道具（返回道具）或岛边（返回 true） */
function wallAhead(e, G) {
  const s = Math.sin(e.ang), c = Math.cos(e.ang), r = e.r * 0.8 + 0.28;
  for (const p of G.world.near(e.x, e.z, r + 0.5)) {
    if (!p.def.solid) continue;
    const dx = p.x - e.x, dz = p.z - e.z, rr = p.r * 0.85 + r;
    if (dx * dx + dz * dz < rr * rr && dx * s + dz * c > 0) return p;
  }
  return G.world.outside(e.x + s * 0.7, e.z + c * 0.7, 0.9);
}
function crash(e, G, p) {
  const s = Math.sin(e.ang), c = Math.cos(e.ang), x = e.x + s * e.r, z = e.z + c * e.r;
  ai.set(e, 'dizzy'); e.vx = -s * 9; e.vz = -c * 9; e.squash = 0.55; e.sqV = 0;
  if (p !== true) { p.flash = 0.8; if (p.def.fx === 'leaf') G.fx.leaves(x, p.h * 0.6, z, 14, [0x7be35a, 0x3fae4a, 0xc9ff7a]); }
  G.fx.stars(x, 1.2, z, 10); G.fx.dust(x, 0.3, z, 8, 0.8); G.fx.ring(x, z, 2.4, { color: 0xfff0a0 });
  G.fx.text(e.x, e.h + 0.7, e.z, '撞晕啦', { size: 22, color: '#ffe14a', life: 0.9 });
  G.view.shake(0.16); G.audio.play('thud', { x: e.x, vol: 0.8 }); G.audio.play('clang', { x: e.x });
}
/** 头顶转圈的星星 */
function dizzyStars(e, dt, G, y = e.h + 0.35) {
  if ((e.dzT = (e.dzT ?? 0) - dt) > 0) return;
  e.dzT = 0.07; const a = e.t * 7;
  for (let i = 0; i < 2; i++) G.fx.burst(e.x + Math.sin(a + i * Math.PI) * 0.6, y, e.z + Math.cos(a + i * Math.PI) * 0.6, { n: 1, color: 0xffe14a, shape: SH.star, speed: [0, 0.2], up: [0, 0.4], g: 0, size: [0.4, 0.52], life: [0.22, 0.32] });
}

// ———————————— 爆爆菇 ————————————
const BOOM_R = 3, HURT_R = 1.75;
/** 爆炸。k 体型系数，n 连锁序号 */
function boom(G, x, z, k, n) {
  const raw = might(G, 1.6), R = BOOM_R * k;
  G.fx.ring(x, z, R * 1.15, { color: 0xffe14a, life: 0.4, width: 0.55 });
  G.fx.burst(x, 0.8, z, { n: 1, color: 0xfff0b0, speed: [0, 0], up: [0, 0], g: 0, size: [1.5 * k, 1.7 * k], life: [0.16, 0.2], shape: SH.ring, grow: true });
  if (n < 5) G.fx.spot(x, z, R * 0.62, { color: 0x6a2d2a, life: 0.9, alpha: 0.7 }); // 贴花各占一次绘制，长连锁时省掉
  G.fx.burst(x, 0.8, z, { n: 1, color: 0xffffff, speed: [0, 0], up: [0, 0], g: 0, size: [1.6 * k, 1.8 * k], life: [0.1, 0.14] });
  G.fx.burst(x, 0.7, z, { n: 9, colors: [0xff7a1f, 0xffc22e, 0xff4a2b], r: 0.8, speed: [2, 7], up: [1, 5], size: [0.5 * k, 1 * k], life: [0.3, 0.55], shape: SH.puff, g: -2, drag: 4, grow: true });
  G.fx.burst(x, 0.7, z, { n: 8, colors: [0xc8ff5a, 0xfff06a], speed: [7, 16], up: [4, 10], size: [0.14, 0.3], shape: SH.streak });
  G.view.shake(0.22 / (0.8 + n * 0.2)); G.time.hitstop(0.02); G.audio.play('explode', { x, pitch: 1 + Math.min(n, 8) * 0.06 });
  G.combat.blast(x, z, R, raw, { knock: 1.7, spore: n });
  if (n && inside(G, x, z, HURT_R * k)) bite(G, 'sporeling', x, z); // 自爆（n 为 0）的伤害由它自己结算
  if (!n) return; // 自爆不算玩家的功劳
  // 连锁越长，剑吃得越饱
  G.sword.grow(0.03 + 0.012 * Math.min(n, 8)); G.sword.addCombo();
  if (n >= 3) G.fx.text(x, 1.8, z, `连爆 ×${n}`, { key: '连爆', size: 20 + Math.min(n, 10) * 2, color: n >= 6 ? '#ff7a4a' : '#ffe14a', pop: 1.9, life: 0.9 });
}
/** 点燃引信：原地留一颗孢子核，0.35 秒后爆炸（切关、清场时随弹丸一起消失） */
function fuse(G, e, n) {
  const x = e.x, z = e.z, k = 0.3 + 0.7 * e.scale / (e.puffK ?? 1), life = 0.33 + rand(0.07);
  G.shots.fire({ x, z, y: 0.6, ang: rand(TAU), speed: 0, r: 0.01, life, friendly: true, pierce: true, arch: 'sporecore', scale: e.scale, spin: 16, color: 0xff7a1f, onEnd: () => boom(G, x, z, k, n) });
  if (ai.distHero(e, G) < 8) G.fx.warn('circle', x, z, { r: HURT_R * k, life, color: 0xff5a1f });
}

// ———————————— 树桩 ————————————
/** 老根一路从地下拱过去：预警亮完才破土，离树桩近的先冒 */
function roots(G, e) {
  const { x, z, ang, reach: len } = e, k = e.scale, half = 0.62 * k, s = Math.sin(ang), c = Math.cos(ang), n = Math.ceil(len / (0.95 * k)); let u = 0, i = 0, hit = false;
  every(G, (dt) => {
    u += dt * 62;
    for (; i < n && u >= i * 0.95 * k; i++) { const q = i * 0.95 * k + e.r, w = (i % 2 ? 0.24 : -0.24) * k, px = x + s * q + c * w, pz = z + c * q - s * w; sprouting(G, 'thornroot', px, pz, k * rand(1, 1.4), 0.6); if (i % 2) G.fx.dust(px, 0.1, pz, 2, 0.4, 0xb98a5a); }
    const h = G.hero, dx = h.x - x, dz = h.z - z, f = dx * s + dz * c;
    if (!hit && f > 0 && f < Math.min(u, len + e.r) && Math.abs(dx * c - dz * s) < half + h.r * h.scale * 0.4) hit = bite(G, e.id, h.x - s, h.z - c);
    return u > len + 3;
  });
  G.audio.play('burrow', { x }); G.view.shake(0.08);
}
/** 树桩与新芽共用。够得着就一屁股砸下来；够不着就站在剑外面，把根扎进地里捅过来 */
function stumpAI(e, dt, G) {
  e.st += dt; e.cd -= dt; e.dig = (e.dig ?? first(G, 0.8, 3)) - dt;
  const d = ai.distHero(e, G), R = span(e, 1.75);
  if (e.state === 'wind' && e.deep) { // 扎根：双臂插地，浑身发抖。这时候有霸体，砍不断，捅得断
    const p = Math.min(1, e.st / 0.9); e.yOff = 0; e.tiltX = 0.34 * Math.min(1, p * 3); e.tiltZ = Math.sin(e.st * 40) * 0.05 * p; e.squash = 1 - 0.26 * p; e.sqV = 0;
    if (Math.random() < dt * 16) G.fx.dust(e.x + Math.sin(e.ang) * 0.7, 0.1, e.z + Math.cos(e.ang) * 0.7, 1, 0.4, 0xb98a5a);
    if (p >= 1) { e.warn = null; ai.set(e, 'hit'); e.squash = 1.3; e.dig = rand(3.2, 5); roots(G, e); } // 红线留在地上，等根刺真的穿过去了才灭
  } else if (e.state === 'wind') { // 蹲 → 蹦 → 一屁股砸下
    const p = clamp((e.st - 0.38) / 0.3, 0, 1);
    if (p <= 0) { e.squash = 1 - 0.4 * Math.min(1, e.st / 0.3); e.sqV = 0; e.yOff = 0; ai.turn(e, ai.toHero(e, G), 5, dt); }
    else { if (!e.up) { e.up = true; e.squash = 1.4; } e.yOff = Math.sin(p * Math.PI) * 1.25; }
    if (p >= 1) {
      unwarn(e); ai.set(e, 'hit'); e.yOff = 0; e.squash = 0.5; e.sqV = 0; e.cd = rand(1.1, 2);
      G.fx.dust(e.x, 0.2, e.z, 7, 0.9); G.fx.ring(e.x, e.z, R, { color: 0xc4ff62, life: 0.28, width: 0.3 }); G.audio.play('thud', { x: e.x, vol: 0.4 });
      if (inside(G, e.x, e.z, R)) G.hero.hurt(1, e.x, e.z);
    }
  } else if (e.state === 'hit') { e.up = false; e.tiltX = ai.damp(e.tiltX, 0, 9, dt); e.tiltZ = 0; if (e.st > 0.5) ai.set(e, 'idle'); }
  else {
    e.up = false; ai.turn(e, ai.toHero(e, G), 6, dt); e.tiltX = ai.damp(e.tiltX, 0, 9, dt);
    const far = lurk(G, 6.5), hold = e.dig < 1.6 && d > R + 2 && d < far; // 快能扎根了就别再往剑底下送
    if (e.dig <= 0 && d > R + 2 && inAim(G, d, far)) {
      let n = 0; for (const o of G.enemies.list) if (o.deep && o.warn) n++;
      if (n < 3) { const o = ahead(G, 0.35); ai.set(e, 'wind'); e.deep = true; e.ang = Math.atan2(o.x - e.x, o.z - e.z); e.reach = d + 3.5; telegraph(e, G, 'line', { ang: e.ang, len: e.reach + e.r, half: 0.62 * e.scale, life: 0.9 + (e.reach + e.r) / 62 / (G.stage.def.wind ?? 1), color: 0xff7a2a }); G.audio.play('charge', { x: e.x, vol: 0.5 }); return; }
      e.dig = rand(0.4, 1);
    }
    if (hold) { e.yOff = 0; e.tiltZ = Math.sin(e.t * 5) * 0.06; }
    else if (d > R - 0.3) { // 左摇右摆地蹦
      ai.walk(e, e.def.speed * (e.yOff > 0.05 ? 1.5 : 0.5), dt); ai.hop(e, 2.3, 0.3, dt); e.tiltZ *= 1.9;
      const f = e.hopT % 1; if (f < (e.hopF ?? 0)) { e.squash = 0.78; e.sqV = 0; } e.hopF = f;
    } else { e.yOff = 0; e.tiltZ = Math.sin(e.t * 5) * 0.06; if (e.cd <= 0) { ai.set(e, 'wind'); e.deep = false; telegraph(e, G, 'circle', { r: R, life: 0.68, follow: e }); } }
  }
}

export const defs = {
  bat: {
    id: 'bat', name: '吱吱蝠', hp: 5, speed: 5.6, r: 0.42, h: 0.72, dmg: 1, coin: 1, coinP: 0.14, color: 0xa678ff, juice: 0xffe95c, weight: 0.5, ghost: true, noElite: true,
    init(e, G) { e.yOff = 1.45; e.a0 = G.arch.get('bat'); e.a1 = G.arch.get('batdown'); e.side = randSign(); e.ph = rand(TAU); e.flap = rand(6); e.cd = rand(1, 2.6); },
    ai(e, dt, G) {
      e.st += dt; e.cd -= dt;
      const h = G.hero, d = ai.distHero(e, G);
      if (e.state === 'wind') { // 拔高、缩身、瞄准
        ai.turn(e, angOf(e.tx - e.x, e.tz - e.z), 14, dt); e.yOff = ai.damp(e.yOff, 2.2, 8, dt); e.tiltX = ai.damp(e.tiltX, -0.6, 10, dt); e.tiltZ = Math.sin(e.st * 40) * 0.1;
        if (e.st > 0.5) { ai.set(e, 'dive'); e.y0 = e.yOff; e.ang = angOf(e.tx - e.x, e.tz - e.z); e.len = Math.max(2.6, Math.hypot(e.tx - e.x, e.tz - e.z)) / 0.55; G.audio.play('bite', { x: e.x }); }
      } else if (e.state === 'dive') { // 俯冲：贴地掠过目标点再拉起
        const p = Math.min(1, e.st / 0.72); if (p > 0.55) unwarn(e);
        ai.walk(e, e.len / 0.72, dt);
        e.yOff = p < 0.55 ? e.y0 + (0.25 - e.y0) * smooth(p / 0.55) : 0.25 + 1.2 * smooth((p - 0.55) / 0.45);
        e.tiltX = p < 0.45 ? 0.75 : ai.damp(e.tiltX, -0.45, 10, dt); e.tiltZ = 0;
        if (p >= 1) { ai.set(e, 'idle'); e.cd = rand(1.8, 3.4); e.side = randSign(); }
      } else { // 绕着主角飘忽地转圈
        const b = angOf(e.x - h.x, e.z - h.z) + e.side * 0.75, rr = 4.6 + Math.sin(e.t * 1.3 + e.ph) * 1.3, tx = h.x + Math.sin(b) * rr - e.x, tz = h.z + Math.cos(b) * rr - e.z;
        const a = angOf(tx, tz), wv = Math.cos(e.t * 4.6 + e.ph);
        ai.walk(e, e.def.speed * (d > 9 ? 1.3 : 1), dt, a); ai.walk(e, wv * 2.6, dt, a + H);
        ai.turn(e, a + wv * 0.4, 9, dt); e.tiltZ = -wv * 0.35; e.tiltX = ai.damp(e.tiltX, 0.18, 8, dt);
        e.yOff = ai.damp(e.yOff, 1.5 + Math.sin(e.t * 5.3 + e.ph) * 0.24, 6, dt);
        if (e.cd <= 0) {
          let n = 0; for (const q of G.enemies.list) if (q.id === 'bat' && (q.state === 'wind' || q.state === 'dive')) n++;
          if (d > 8 || n >= 4) e.cd = 0.25; // 同时最多四只俯冲，留出反应余地
          else { ai.set(e, 'wind'); e.tx = h.x; e.tz = h.z; telegraph(e, G, 'circle', { x: h.x, z: h.z, r: 0.4 + 0.55 * e.scale, life: 0.9 }); }
        }
      }
    },
    pose(e, dt) {
      pace(e, e.st + (e.state === 'dive' ? 0.5 : 0));
      e.flap += dt * (e.state === 'wind' ? 24 : 13);
      const up = e.state === 'dive' ? e.st < 0.5 : e.flap % 1 < 0.5;
      e.arch = up ? e.a0 : e.a1;
      if (e.state === 'idle' && e.stun <= 0) e.yOff += (up ? -1 : 1) * dt * 0.9;
    },
    onDeath(e, hit, G) {
      if (swept(hit)) return;
      const y = e.yOff + 0.3;
      G.fx.burst(e.x, y, e.z, { n: 4, colors: [0xff4f9a, 0xa678ff, 0xffe95c], speed: [2, 7], up: [1, 5], size: [0.16, 0.3], shape: SH.leaf, g: 9 });
      // 一刀串蝙蝠：每满四只，剑多长一截
      const w = hit.swing ?? (hit.kind === 'thrust' ? G.sword.thrust : hit.kind === 'ult' ? G.sword.ultState : null);
      if (!w) return;
      w.bats = (w.bats ?? 0) + 1;
      if (w.bats % 4 === 0) { G.sword.grow(0.08); G.fx.text(e.x, y + 0.6, e.z, `一串 ${w.bats} 只`, { key: '一串', size: 22 + Math.min(w.bats, 12), color: '#ff9ad5', pop: 1.9, life: 0.85 }); G.fx.stars(e.x, y, e.z, 5, 0xff9ad5); }
    },
  },

  boar: {
    id: 'boar', name: '愣头野猪', hp: 25, speed: 3.4, r: 0.78, h: 1.3, dmg: 1, coin: 2, color: 0xe07a3f, juice: 0xff6a7a, weight: 1.9, touch: false,
    init(e) { e.gm = e.growMul; e.side = randSign(); e.wp = { x: 0, z: 0 }; e.cd = first(G, 0.8, 2); },
    onHit(e, hit) { if (e.state === 'dizzy') hit.amount *= 2; },
    ai(e, dt, G) {
      e.st += dt; e.cd -= dt;
      const d = ai.distHero(e, G), a = ai.toHero(e, G);
      switch (e.state) {
        case 'aim': // 站定打量，喷鼻息
          ai.turn(e, a, 9, dt); e.yOff = 0; e.tiltZ = 0; e.tiltX = -0.16 * Math.min(1, e.st / 0.25);
          if (e.st > 0.38) { ai.set(e, 'wind'); e.ang = a; e.len = clamp(d + 4.5, 7, 34); e.far = e.len - 7; telegraph(e, G, 'line', { ang: a, len: e.len, half: e.r * 0.95, life: 0.72, follow: e.wp }); this.track(e); G.audio.play('charge', { x: e.x }); }
          break;
        case 'wind': { // 刨地：身子后坐，后蹄扬灰
          const p = e.st / 0.72; this.track(e);
          e.tiltX = 0.2 + Math.sin(e.st * 26) * 0.07; e.squash = 1 - 0.22 * p; e.sqV = 0;
          if (Math.random() < dt * 22) G.fx.dust(e.x - Math.sin(e.ang) * 0.9, 0.2, e.z - Math.cos(e.ang) * 0.9, 1, 0.3);
          if (p >= 1) { // 路线留到冲完为止：剑长的时候它从三十米外起跑，光记着一条消失的线太难为人
            unwarn(e); ai.set(e, 'charge'); e.squash = 1.25; e.sqV = 0; e.hitH = false; e.v = 15 + e.far * 0.65; // 剑越长，它从越远处起跑，也冲得越快
            telegraph(e, G, 'line', { ang: e.ang, len: e.len, half: e.r * 0.95, life: e.len / e.v + 0.12 });
          }
          break;
        }
        case 'charge': {
          const v = e.v * clamp(0.35 + e.st * 5, 0, 1);
          ai.walk(e, v, dt); e.len -= v * dt;
          e.yOff = Math.abs(Math.sin(e.st * 20)) * 0.2; e.tiltX = 0.2 + Math.cos(e.st * 40) * 0.08;
          if (Math.random() < dt * 34) G.fx.dust(e.x - Math.sin(e.ang) * 0.7, 0.2, e.z - Math.cos(e.ang) * 0.7, 1, 0.35);
          if (!e.hitH && d < e.r * 0.9 + G.hero.r * G.hero.scale) e.hitH = G.hero.hurt(1, e.x, e.z);
          for (const o of G.enemies.list) { // 沿途的同伴像保龄球一样被撞开
            if (o === e || o.elite || o.yOff > 1 || (o.def.weight ?? 1) > 2) continue;
            const dx = o.x - e.x, dz = o.z - e.z, rr = e.r + o.r;
            if (dx * dx + dz * dz < rr * rr && o.state !== 'charge') { const s = angDiff(e.ang, angOf(dx, dz)) > 0 ? 0.8 : -0.8; o.vx = Math.sin(e.ang + s) * 9; o.vz = Math.cos(e.ang + s) * 9; o.stun = Math.max(o.stun, 0.3); }
          }
          const w = wallAhead(e, G);
          if (w || e.len <= 0) unwarn(e); if (w) crash(e, G, w); else if (e.len <= 0) ai.set(e, 'skid');
          break;
        }
        case 'skid': { // 刹车
          const k = Math.max(0, 1 - e.st / 0.4); ai.walk(e, 11 * k * k, dt); e.yOff = 0; e.tiltX = -0.25 * k;
          if (Math.random() < dt * 40 * k) G.fx.dust(e.x, 0.2, e.z, 1, 0.5);
          if (e.st > 0.65) { ai.set(e, 'idle'); e.cd = rand(1.5, 2.6); e.side = randSign(); }
          break;
        }
        case 'dizzy': // 原地打晃，伤害加倍
          e.yOff = 0; e.tiltX = Math.sin(e.st * 4.1) * 0.1; e.tiltZ = Math.sin(e.st * 5.6) * 0.24; e.ang += Math.sin(e.st * 3) * dt * 1.2;
          dizzyStars(e, dt, G);
          if (e.st > 2.7) { ai.set(e, 'idle'); e.tiltX = 0; e.cd = rand(0.9, 1.6); e.squash = 1.25; }
          break;
        default: { // 在剑外面小跑绕圈，找冲锋角度
          const far = lurk(G, 8), w = a + (d > far + 1.5 ? 0 : d < far * 0.7 ? e.side * 2.3 : e.side * 1.35);
          ai.turn(e, w, 4.5, dt); ai.walk(e, e.def.speed, dt); ai.hop(e, 3.6, 0.16, dt); e.tiltX = Math.sin(e.hopT * TAU) * 0.07;
          if (e.cd <= 0 && inAim(G, d, far)) ai.set(e, 'aim');
        }
      }
    },
    /** 直线预警跟着身体走（被推挤也不会对不上） */
    track(e) { e.wp.x = e.x + Math.sin(e.ang) * e.len / 2; e.wp.z = e.z + Math.cos(e.ang) * e.len / 2; },
    pose(e) { pace(e); e.act = e.state !== 'idle'; e.growMul = e.gm * (e.state === 'dizzy' ? 2 : 1); if (e.state === 'charge') e.stun = 0; }, // 冲起来就刹不住：霸体
  },

  sprout: {
    id: 'sprout', name: '树桩怪', hp: 17, speed: 2.7, r: 0.58, h: 1.15, dmg: 1, coin: 1, color: 0xb9734a, juice: 0xc4ff62, weight: 1.4, touch: false,
    init(e, G) { warm(G, 'sproutroot', 'thornroot'); },
    ai: stumpAI, pose: (e) => pace(e),
    onDeath(e, hit, G) {
      if (e.elite || swept(hit)) return;
      const c = rise(G, 'sproutroot', e, 9, {});
      if (c) { c.squash = 0.5; G.fx.leaves(e.x, 0.9, e.z, 5, [0x4fcf45, 0xc4ff62]); }
    },
  },
  // 残根：四秒后抽芽长回来。趁它没长好补一刀 = 斩草除根
  sproutroot: {
    id: 'sproutroot', name: '残根', hp: 8, speed: 0, r: 0.6, h: 0.42, dmg: 0, coin: 0, color: 0xb9734a, juice: 0xc4ff62, weight: 6, touch: false, noElite: true, growMul: 2.2, ultMul: 0.3,
    ai(e, dt, G) {
      e.st += dt;
      const p = clamp((e.st - 2.7) / 1.3, 0, 1);
      e.tiltZ = p > 0 ? Math.sin(e.st * 34) * 0.14 * p : Math.sin(e.st * 26) * 0.1 * Math.max(0, Math.sin(e.st * 2.2) - 0.8) * 5;
      puff(e, 1 + 0.2 * p);
      if (p > 0 && Math.random() < dt * 14) { G.fx.leaves(e.x, 0.5, e.z, 1, [0x4fcf45, 0xc4ff62]); G.fx.dust(e.x, 0.1, e.z, 1, 0.6, 0xd9b48a); }
      if (e.st >= 4) { // 原地变回小树桩（不再留根）
        puff(e, 1); const d = defs.sproutlet, k = e.maxHp / e.def.hp, z = e.scale * 0.88;
        Object.assign(e, { id: d.id, def: d, arch: G.arch.get('sprout'), hp: d.hp * k, maxHp: d.hp * k, scale: z, r: d.r * z, h: d.h * z, growMul: 1, squash: 0.35, sqV: 7, tiltZ: 0, cd: 0.8 });
        ai.set(e, 'idle'); G.fx.leaves(e.x, 1, e.z, 10, [0x4fcf45, 0xc4ff62]); G.fx.ring(e.x, e.z, 1.7, { color: 0xc4ff62 }); G.fx.dust(e.x, 0.1, e.z, 5, 0.6); G.audio.play('burrow', { x: e.x });
      }
    },
    pose: unveil,
    onDeath(e, hit, G) { if (!swept(hit)) G.fx.text(e.x, 1, e.z, '斩草除根', { size: 19, color: '#c4ff62', life: 0.8 }); },
  },
  sproutlet: {
    id: 'sproutlet', arch: 'sprout', name: '回春树桩', hp: 12, speed: 3.1, r: 0.58, h: 1.15, dmg: 1, coin: 0, color: 0xb9734a, juice: 0xc4ff62, weight: 1.1, touch: false, noElite: true,
    ai: stumpAI, pose: (e) => pace(e),
  },

  sporeling: {
    id: 'sporeling', name: '爆爆菇', hp: 9, speed: 4.7, r: 0.52, h: 1.25, dmg: 1, coin: 1, color: 0xff8a2e, juice: 0xc8ff5a, weight: 0.8, touch: false,
    init(e, G) { warm(G, 'sporecore'); },
    onHit(e, hit) { if (hit.spore !== undefined && !e.elite) hit.amount = Math.max(hit.amount, e.hp + 1); }, // 同类的爆炸必定引爆
    ai(e, dt, G) {
      e.st += dt; e.cd -= dt;
      const d = ai.distHero(e, G), a = ai.toHero(e, G), k = 0.3 + 0.7 * e.scale / (e.puffK ?? 1), R = (HURT_R + 0.45) * k;
      if (e.state === 'wind') { // 膨胀、发烫、越闪越快
        const p = e.st / 0.85;
        ai.turn(e, a, 5, dt); ai.walk(e, 1.1, dt); e.yOff = 0; e.tiltX = 0; e.tiltZ = Math.sin(e.st * 38) * 0.05 * (1 + p);
        puff(e, 1 + 0.5 * p * p + 0.05 * Math.sin(e.st * 30)); e.tint = Math.sin(e.st * e.st * 48) > 0 ? HOT : null;
        if (p >= 1) { const x = e.x, z = e.z; if (inside(G, x, z, R)) G.hero.hurt(1, x, z); G.enemies.kill(e, { kind: 'silent' }); boom(G, x, z, k, 0); }
      } else { // 甩着胳膊冲过来
        ai.turn(e, a, 7, dt); ai.walk(e, e.def.speed, dt); ai.hop(e, 5.2, 0.24, dt); e.tiltZ *= 1.6; e.tiltX = 0.2;
        if (d < 1.55 + e.r && G.hero.alive) { ai.set(e, 'wind'); telegraph(e, G, 'circle', { r: R, life: 0.85, follow: e }); G.audio.play('charge', { x: e.x, vol: 0.4, pitch: 1.7 }); }
      }
    },
    pose(e, dt, G) {
      pace(e); if (e.state !== 'wind') { e.tint = null; puff(e, ai.damp(e.puffK ?? 1, 1, 12, dt)); }
      if (Math.random() < dt * 9) G.fx.burst(e.x, e.yOff + e.scale * 1.55, e.z, { n: 1, color: 0xffe95c, shape: SH.star, speed: [0.5, 2], up: [1, 3], size: [0.12, 0.22], life: [0.15, 0.3] });
    },
    onDeath(e, hit, G) { if (!swept(hit)) fuse(G, e, (hit.spore ?? 0) + 1); },
  },
};
