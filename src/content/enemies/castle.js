// 魔王天城的怪：小恶魔点着自己扑过来，骑士抡圆了连斩两圈，石像砸地顶出一排石刺，术士远远地招雷。
import { merge, sph, cone, rbox, cyl, ico, tor, lathe, ext, dome } from '../../render/geo.js';
import { ai } from '../../play/enemies.js';
import { SH } from '../../render/fx.js';
import { TAU, angOf, damp, ease, rand, randSign } from '../../core/util.js';
import { ahead, at, every, first, inAim, inside, lurk, pace, prop, rig, span, telegraph, unwarn } from './kit.js';

const HOT = 0xff2f5f, EYE = 0x24123f, W = 0xffffff, PI = Math.PI, FLAT = [PI / 2, 0, 0];

// ———————————— 模型 ————————————
// 主色跟着它给的那一招走：点火橙、连斩绿、石刺棕、落雷紫。红色只留给预警，谁身上都不用
/** 蝠翼：XY 平面内向 +X 展开，左右两侧共用一份（右侧绕 Y 转 180°） */
const wing = (k, skin, bone) => [
  { g: ext([[0, 0.1], [0.3, 0.5], [0.62, 0.62], [1.1, 0.36], [0.94, 0.06], [0.78, 0.14], [0.66, -0.16], [0.46, 0], [0.3, -0.24], [0.14, -0.04], [0, -0.1]].map(([x, y]) => [x * k, y * k]), 0.05 * k), c: skin },
  { g: cyl(0.045 * k, 0.06 * k, 0.72 * k, 5), c: bone, p: [0.32 * k, 0.37 * k, 0], r: [0, 0, -0.88] }, { g: cyl(0.03 * k, 0.045 * k, 0.56 * k, 5), c: bone, p: [0.85 * k, 0.5 * k, 0], r: [0, 0, -2.05] },
  { g: cone(0.05 * k, 0.2 * k, 5), c: 0xfff0c9, p: [0.62 * k, 0.72 * k, 0] },
];
const impBody = () => [
  { g: sph(0.4, 15, 10), c: 0xf2581c, ct: 0xffb245, p: [0, 0.66, 0.02], s: [1.08, 0.94, 1] },
  { g: sph(0.23, 9, 7), c: 0xd94a14, ct: 0xff8a34, p: [0, 0.26, 0], s: [1, 1.05, 0.9] }, { g: sph(0.15, 8, 6), c: 0xffc08a, p: [0, 0.25, 0.12], s: [1, 1.1, 0.7] },
  { g: cone(0.1, 0.34, 6), c: 0xffe9a8, ct: 0xffffff, p: [-0.24, 1.08, 0.04], r: [0, 0, 0.42] }, { g: cone(0.1, 0.34, 6), c: 0xffe9a8, ct: 0xffffff, p: [0.24, 1.08, 0.04], r: [0, 0, -0.42] },
  { g: cone(0.1, 0.34, 5), c: 0xf2581c, p: [-0.47, 0.74, -0.02], r: [0, 0, 1.25] }, { g: cone(0.1, 0.34, 5), c: 0xf2581c, p: [0.47, 0.74, -0.02], r: [0, 0, -1.25] },
  { g: sph(0.115, 8, 6), c: 0xfff06a, p: [-0.16, 0.8, 0.34], r: [-0.3, 0, 0], s: [1.1, 1.3, 0.5] }, { g: sph(0.115, 8, 6), c: 0xfff06a, p: [0.16, 0.8, 0.34], r: [-0.3, 0, 0], s: [1.1, 1.3, 0.5] },
  { g: sph(0.055, 6, 5), c: EYE, p: [-0.13, 0.8, 0.4], s: [0.8, 1.5, 0.5] }, { g: sph(0.055, 6, 5), c: EYE, p: [0.13, 0.8, 0.4], s: [0.8, 1.5, 0.5] },
  { g: rbox(0.34, 0.07, 0.06, 0.02, 1), c: EYE, p: [0, 0.54, 0.385] }, { g: cone(0.04, 0.1, 4), c: W, p: [-0.1, 0.53, 0.42], r: [PI, 0, 0] }, { g: cone(0.04, 0.1, 4), c: W, p: [0.1, 0.53, 0.42], r: [PI, 0, 0] },
  { g: sph(0.09, 6, 5), c: 0x8a2c0c, p: [-0.12, 0.06, 0.06], s: [1, 0.8, 1.4] }, { g: sph(0.09, 6, 5), c: 0x8a2c0c, p: [0.12, 0.06, 0.06], s: [1, 0.8, 1.4] },
  // 桃心尾巴
  { g: cyl(0.035, 0.045, 0.5, 5), c: 0xd94a14, p: [0, 0.34, -0.38], r: [-0.95, 0, 0] }, { g: cone(0.14, 0.26, 4), c: 0xffd95a, p: [0, 0.6, -0.66], r: [-0.75, 0, 0], s: [1, 1, 0.5] },
];

const STEEL = 0x8797cc, STEEL2 = 0xe2ebff, GOLD = 0xffc02e, PLUME = 0x3fae1e, PLUME2 = 0xb4f25a;
const legs = (c, ct) => [{ g: rbox(0.32, 0.46, 0.4, 0.1, 2), c, ct, p: [-0.24, 0.23, 0.02] }, { g: rbox(0.32, 0.46, 0.4, 0.1, 2), c, ct, p: [0.24, 0.23, 0.02] }];
const knightArmor = () => [
  ...legs(STEEL, 0xb4c2ee),
  { g: rbox(0.98, 0.78, 0.72, 0.2, 3), c: STEEL, ct: STEEL2, p: [0, 0.84, 0] },
  { g: rbox(0.2, 0.5, 0.1, 0.04, 1), c: GOLD, p: [0, 0.88, 0.36] }, { g: rbox(0.56, 0.12, 0.1, 0.04, 1), c: GOLD, p: [0, 0.98, 0.365] },
  { g: cyl(0.52, 0.55, 0.14, 12), c: 0x2c6e1a, p: [0, 0.5, 0], s: [1, 1, 0.8] },
  // 大肩甲
  { g: sph(0.38, 10, 7), c: STEEL, ct: 0xffffff, p: [-0.62, 1.14, 0], s: [1, 0.82, 1.05] }, { g: sph(0.38, 10, 7), c: STEEL, ct: 0xffffff, p: [0.62, 1.14, 0], s: [1, 0.82, 1.05] },
  { g: tor(0.36, 0.05, 5, 12), c: GOLD, p: [-0.64, 1.06, 0], r: [PI / 2, 0.2, 0] }, { g: tor(0.36, 0.05, 5, 12), c: GOLD, p: [0.64, 1.06, 0], r: [PI / 2, -0.2, 0] },
  { g: cone(0.1, 0.3, 5), c: 0xfff0c9, p: [-0.74, 1.5, 0], r: [0, 0, 0.35] }, { g: cone(0.1, 0.3, 5), c: 0xfff0c9, p: [0.74, 1.5, 0], r: [0, 0, -0.35] },
  // 桶盔 + 红缨
  { g: cyl(0.35, 0.38, 0.52, 12), c: STEEL, ct: STEEL2, p: [0, 1.52, 0.04] }, { g: dome(0.35, 12, 4, 0.5), c: STEEL2, ct: 0xffffff, p: [0, 1.77, 0.04], s: [1, 0.55, 1] },
  { g: rbox(0.54, 0.1, 0.12, 0.03, 1), c: EYE, p: [0, 1.58, 0.35] }, { g: sph(0.055, 6, 5), c: 0xd8ff5a, p: [-0.13, 1.58, 0.41] }, { g: sph(0.055, 6, 5), c: 0xd8ff5a, p: [0.13, 1.58, 0.41] },
  { g: rbox(0.08, 0.46, 0.08, 0.02, 1), c: GOLD, p: [0, 1.48, 0.41] },
  { g: rbox(0.17, 0.34, 0.86, 0.08, 2), c: PLUME, ct: PLUME2, p: [0, 2.02, -0.1], r: [0.12, 0, 0] }, { g: rbox(0.15, 0.5, 0.2, 0.07, 2), c: PLUME, p: [0, 1.76, -0.5], r: [0.35, 0, 0] },
  { g: ext([[-0.42, 0], [0.42, 0], [0.56, -0.92], [0.28, -0.8], [0, -0.96], [-0.28, -0.8], [-0.56, -0.92]], 0.06), c: PLUME, p: [0, 1.2, -0.42], r: [0.24, 0, 0] },
];
// 门板大剑：原点在身体中轴，剑身沿 +Z，转动它就是横扫
const greatsword = () => [
  { g: ext([[-0.2, 0.95], [-0.24, 2.5], [0, 2.95], [0.24, 2.5], [0.2, 0.95]], 0.1), c: 0xdfe8ff, r: FLAT }, { g: ext([[-0.11, 0.95], [-0.13, 2.4], [0, 2.62], [0.13, 2.4], [0.11, 0.95]], 0.16), c: 0x6a4a9e, r: FLAT },
  { g: rbox(0.72, 0.16, 0.16, 0.05, 2), c: GOLD, p: [0, 0, 0.92] }, { g: sph(0.11, 7, 5), c: PLUME2, p: [0, 0.08, 0.93] },
  { g: cyl(0.06, 0.06, 0.4, 6), c: 0x5a2030, p: [0, 0, 0.66], r: FLAT },
  { g: sph(0.16, 7, 5), c: 0x7486c4, p: [-0.03, 0, 0.74] }, { g: sph(0.16, 7, 5), c: 0x7486c4, p: [0.03, 0, 0.52] },
];

const SPARK = 0xfff07a;
const warlockBody = () => [
  { g: lathe([[0, 0.02], [0.3, 0.02], [0.62, 0.1], [0.5, 0.42], [0.3, 0.95], [0.24, 1.05]], 12), c: 0x9a50ff, ct: 0xf2e2ff },
  ...Array.from({ length: 6 }, (_, i) => { const a = i / 6 * TAU + 0.3; return { g: cone(0.17, 0.36, 4), c: 0x8a3cf0, p: [Math.sin(a) * 0.5, 0.06, Math.cos(a) * 0.5], r: [PI, 0, 0], s: [1, 1, 0.7] }; }), // 破烂袍脚
  { g: tor(0.37, 0.05, 5, 14), c: SPARK, p: [0, 0.68, 0], r: FLAT },
  { g: rbox(0.16, 0.56, 0.06, 0.02, 1), c: SPARK, p: [0, 0.4, 0.53], r: [-0.28, 0, 0] },
  // 立领
  { g: ext([[-0.46, 0], [-0.62, 0.52], [-0.24, 0.34], [0, 0.42], [0.24, 0.34], [0.62, 0.52], [0.46, 0]], 0.07), c: 0xe2ccff, p: [0, 0.96, -0.24], r: [-0.35, 0, 0] },
  // 兜帽里只有一双眼睛
  { g: sph(0.38, 10, 7), c: 0xa866ff, ct: 0xffffff, p: [0, 1.28, 0], s: [1, 1.02, 1] }, { g: cone(0.24, 0.5, 8), c: 0xd6b8ff, ct: 0xffffff, p: [0, 1.62, -0.24], r: [-0.95, 0, 0] },
  { g: sph(0.31, 10, 7), c: 0x150a30, p: [0, 1.27, 0.16] },
  { g: sph(0.085, 7, 6), c: SPARK, p: [-0.13, 1.35, 0.42], s: [1.3, 1.1, 0.5], r: [-0.3, 0, -0.35] }, { g: sph(0.085, 7, 6), c: SPARK, p: [0.13, 1.35, 0.42], s: [1.3, 1.1, 0.5], r: [-0.3, 0, 0.35] },
  { g: cone(0.11, 0.42, 6), c: 0xe8dcc0, ct: W, p: [-0.38, 1.58, 0.05], r: [0.1, 0, 0.75] }, { g: cone(0.11, 0.42, 6), c: 0xe8dcc0, ct: W, p: [0.38, 1.58, 0.05], r: [0.1, 0, -0.75] },
  { g: cone(0.07, 0.3, 5), c: W, p: [-0.56, 1.8, 0.08], r: [0.1, 0, -0.25] }, { g: cone(0.07, 0.3, 5), c: W, p: [0.56, 1.8, 0.08], r: [0.1, 0, 0.25] },
];
const hand = (x = 0, y = 0, z = 0) => [{ g: sph(0.15, 8, 6), c: 0xf0e2ff, p: [x, y, z] }, ...[-0.09, 0, 0.09].map((d) => ({ g: cone(0.045, 0.2, 4), c: 0xf0e2ff, ct: W, p: [x + d, y + 0.02, z + 0.17], r: FLAT }))];

const HIDE = 0x9c7430, HIDE2 = 0xf6e08e;
const gargBody = () => { const c = HIDE, ct = HIDE2; return [
  { g: rbox(0.94, 0.8, 0.72, 0.28, 3), c, ct, p: [0, 0.82, -0.05], r: [0.28, 0, 0] },
  { g: rbox(0.38, 0.5, 0.52, 0.16, 2), c, ct, p: [-0.42, 0.3, 0.08] }, { g: rbox(0.38, 0.5, 0.52, 0.16, 2), c, ct, p: [0.42, 0.3, 0.08] },
  { g: rbox(0.26, 0.66, 0.28, 0.12, 2), c, ct, p: [-0.56, 0.6, 0.4], r: [-0.25, 0, -0.1] }, { g: rbox(0.26, 0.66, 0.28, 0.12, 2), c, ct, p: [0.56, 0.6, 0.4], r: [-0.25, 0, 0.1] },
  ...[-0.68, -0.56, -0.44, 0.44, 0.56, 0.68].map((x) => ({ g: cone(0.06, 0.24, 4), c: 0x6b3f16, p: [x, 0.2, 0.62], r: [PI / 2 + 0.4, 0, 0] })),
  { g: rbox(0.7, 0.58, 0.62, 0.24, 3), c, ct, p: [0, 1.36, 0.34] }, { g: rbox(0.46, 0.28, 0.32, 0.1, 2), c, ct, p: [0, 1.22, 0.68] },
  { g: rbox(0.68, 0.13, 0.18, 0.05, 1), c, p: [0, 1.52, 0.62], r: [0.3, 0, 0] },
  { g: sph(0.09, 7, 5), c: 0xffe14a, p: [-0.18, 1.42, 0.65], s: [1.2, 0.8, 0.6] }, { g: sph(0.09, 7, 5), c: 0xffe14a, p: [0.18, 1.42, 0.65], s: [1.2, 0.8, 0.6] },
  { g: cone(0.06, 0.2, 5), c: W, p: [-0.15, 1.18, 0.83] }, { g: cone(0.06, 0.2, 5), c: W, p: [0.15, 1.18, 0.83] },
  { g: cone(0.13, 0.5, 6), c: 0xe8dcc0, ct: W, p: [-0.32, 1.8, 0.2], r: [-0.45, 0, 0.5] }, { g: cone(0.13, 0.5, 6), c: 0xe8dcc0, ct: W, p: [0.32, 1.8, 0.2], r: [-0.45, 0, -0.5] },
  // 胸口与背脊的石棱
  { g: ico(0.17, 0), c: 0x6b3f16, ct: 0xffe07a, p: [0, 0.9, 0.4], flat: true }, ...[0.05, -0.2, -0.42].map((z, i) => ({ g: cone(0.12, 0.3, 4), c: 0x7a4a1c, ct: 0xd8a860, p: [0, 1.32 - i * 0.1, z], r: [-0.5, 0, 0], s: [0.6, 1, 1] })),
  { g: cyl(0.05, 0.1, 0.7, 5), c: HIDE, p: [0, 0.42, -0.6], r: [-1.1, 0, 0] }, { g: cone(0.15, 0.3, 4), c: 0x6b3f16, p: [0, 0.62, -0.98], r: [-1, 0, 0], s: [1, 1, 0.5] },
]; };
const move = (parts, x, y, z, r) => parts.map((q) => ({ ...q, p: [(q.p?.[0] ?? 0) + x, (q.p?.[1] ?? 0) + y, (q.p?.[2] ?? 0) + z], r: r ?? q.r }));
/** 把 +X 向翼面复制到两侧，供被斩时的整体模型使用（左侧直接取镜像轮廓） */
const wings = (k, skin, x, y, z) => [1, -1].map((s) => ({ g: ext((s > 0 ? [[0, 0.1], [0.3, 0.5], [0.62, 0.62], [1.1, 0.36], [0.78, 0.14], [0.66, -0.16], [0.3, -0.24], [0, -0.1]] : [[0, -0.1], [-0.3, -0.24], [-0.66, -0.16], [-0.78, 0.14], [-1.1, 0.36], [-0.62, 0.62], [-0.3, 0.5], [0, 0.1]]).map(([a, b]) => [a * k, b * k]), 0.06), c: skin, p: [s * x, y, z], r: [-0.7, 0, 0] }));
export function register(arch) {
  arch.define('imp', () => merge([...impBody(), ...wings(0.98, 0xffb030, 0.14, 0.5, -0.24)]), { max: 160, cut: 0xffe07a });
  arch.define('impbody', () => merge(impBody()), { max: 90 });
  arch.define('impwing', () => merge(wing(0.98, 0xffb030, 0xa83a0c)), { max: 180, shadow: false });

  arch.define('knight', () => merge([...knightArmor(), ...move(greatsword(), 0.3, 0.9, -0.4)]), { max: 60, cut: 0xd8ff9a });
  arch.define('knightbody', () => merge(knightArmor()), { max: 40 });
  arch.define('greatsword', () => merge(greatsword()), { max: 40 });
  // 刀光：扁平月牙，前缘亮白
  arch.define('slash', () => {
    const cres = (a0, a1, r0, r1, n = 14) => { const o = [], b = []; for (let i = 0; i <= n; i++) { const t = i / n, a = a0 + (a1 - a0) * t, w = Math.sin(t * PI) ** 0.6; o.push([Math.sin(a) * r1, Math.cos(a) * r1]); b.unshift([Math.sin(a) * (r1 - (r1 - r0) * w), Math.cos(a) * (r1 - (r1 - r0) * w)]); } return [...o, ...b].reverse(); };
    return merge([{ g: ext(cres(-2.2, 1.1, 0.72, 1), 0.012), c: HOT, r: FLAT }, { g: ext(cres(-1.4, 1.05, 0.88, 0.99), 0.03), c: W, r: FLAT }]);
  }, { max: 20, outline: false, shadow: false });

  // 石像鬼砸出来的刺：根是暗红、尖是白的，和自己人那排棕石刺分开
  arch.define('gargspike', () => merge([[0.36, 1.7, 0, 0, 0.1, 0.05], [0.25, 1.1, 0.36, 0.06, 0.1, -0.42], [0.25, 1, -0.34, 0.05, 0.14, 0.46]].map(([r, h, x, z, rx, rz]) => ({ g: cone(r, h, 4), c: 0xd80e3a, ct: 0xffc0c8, p: [x, h / 2 - 0.12, z], r: [rx, 0, rz], flat: true }))), { max: 100, shadow: false });

  arch.define('warlock', () => merge([...warlockBody(), ...hand(-0.62, 0.82, 0.28), ...hand(0.62, 0.82, 0.28)]), { max: 60, cut: SPARK });
  arch.define('warlockbody', () => merge(warlockBody()), { max: 40 });
  arch.define('warlockhand', () => merge(hand()), { max: 80, shadow: false });

  arch.define('gargoyle', () => merge([...gargBody(), ...wings(1.5, 0x8a5a2a, 0.2, 1.1, -0.38)]), { max: 60, cut: 0xf2d49c });
  arch.define('gargbody', () => merge(gargBody()), { max: 40 });
  arch.define('gargwing', () => merge(wing(1.5, 0x8a5a2a, 0xe0b878)), { max: 80 });
}

const flap = (side, x, y, z) => (e) => at(side * x, y, z, -0.7, side > 0 ? 0 : PI, e.flapA, 1, 'XYZ');
const IMP = [['impbody'], ['impwing', flap(1, 0.14, 0.5, -0.24)], ['impwing', flap(-1, 0.14, 0.5, -0.24)], ['flame', (e) => (e.fire > 0.05 ? at(0, 0.3, -0.12, -0.35, 0, 0, 1.25 * e.fire) : false)]];
const KNIGHT = [['knightbody'], ['greatsword', (e) => at(0, 0.92, 0, e.sp, e.sy, 0)]];
const palm = (s) => (e) => at(s * (0.64 - e.cast * 0.16), 0.84 + e.cast * 0.8 + Math.sin(e.t * 3 + s) * 0.05, 0.28 + e.cast * 0.1, -e.cast * 1.3, -s * 0.25, 0);
const WARLOCK = [['warlockbody'], ['warlockhand', palm(-1)], ['warlockhand', palm(1)]];
const GARG = [['gargbody'], ['gargwing', flap(1, 0.2, 1.1, -0.38)], ['gargwing', flap(-1, 0.2, 1.1, -0.38)]];

/** 抡一圈：刀光扫过，圈里的算一下 */
function whirl(e, G, r) {
  prop(G, 'slash', e.x, e.z, { ang: e.ang, spin: -22, y: 0.6 * e.scale, scale: r, life: 0.24 }); G.audio.play('swing', { x: e.x, len: 5, pitch: 0.8 });
  if (inside(G, e.x, e.z, r)) G.hero.hurt(1, e.x, e.z);
}
/** 从脚下往 ang 方向顶出一排石刺，长 len 半宽 half：红条里头的算一下 */
function spikes(e, G, len, half) {
  const s = Math.sin(e.ang), c = Math.cos(e.ang), h = G.hero, n = Math.max(4, Math.round((len - e.r) / (half * 1.5)));
  for (let i = 0; i < n; i++) {
    const f = e.r + (len - e.r) * (i + 0.6) / n, wait = i * 0.022, m = prop(G, 'gargspike', e.x + s * f, e.z + c * f, { ang: rand(TAU), scale: 0.01, life: 0.5 + wait, y: -0.1 });
    every(G, () => { const p = (m.t - wait) / 0.5; m.scale = p <= 0 ? 0.01 : half * 1.25 * (p < 0.2 ? ease.outBack(p / 0.2) : p > 0.6 ? Math.max(0.01, 1 - (p - 0.6) / 0.4) : 1); return m.t >= m.life; });
  }
  G.fx.dust(e.x + s * e.r, 0.2, e.z + c * e.r, 8, e.r * 0.6); G.audio.play('slam', { x: e.x, vol: 0.7 }); G.view.shake(0.16);
  const dx = h.x - e.x, dz = h.z - e.z, f = dx * s + dz * c; if (f > -e.r * 0.5 && f < len && Math.abs(dx * c - dz * s) < half + h.r * h.scale * 0.4) h.hurt(1, e.x, e.z);
}

export const defs = {
  // 扑棱着翅膀走之字。蹲下、浑身着火、扑过来：红圈是落点
  imp: {
    id: 'imp', name: '小恶魔', hp: 11, speed: 4.7, r: 0.46, h: 1.15, coin: 1, color: 0xff8a3a, juice: 0xffc02e, weight: 0.6,
    init(e, G) { e.flapA = 0.2; e.fire = 0; e.side = randSign(); e.fk = rand(0.85, 1.15); e.cd = first(G, 0.8, 5); rig(e, 'imp', IMP); },
    ai(e, dt, G) {
      e.st += dt; e.cd -= dt; const d = ai.distHero(e, G), a = ai.toHero(e, G);
      if (d < 8 * e.scale && e.cd <= 0 && G.enemies.canLeap(e)) { const o = ahead(G, 0.3); G.enemies.leap(e, o.x, o.z); G.audio.play('burn', { x: e.x }); return; }
      const w = Math.sin(e.t * 3.2 * e.fk + e.side) * (d > 3 * e.scale ? 0.75 : 0.2), back = e.cd > 0 && d < 3 * e.scale; // 扑完一口先飞开，缓过来再扑
      ai.turn(e, a + w, 9, dt); ai.walk(e, e.def.speed * e.fk, dt, back ? a + PI + e.side * 0.9 : e.ang);
      e.flapA = Math.sin(e.t * 24) * 0.55 + 0.1; e.yOff = (0.34 + Math.sin(e.t * 7) * 0.16) * e.scale; e.tiltX = damp(e.tiltX, 0.22, 8, dt); e.tiltZ = damp(e.tiltZ, -w * 0.45, 8, dt);
    },
    pose(e, dt, G) {
      const q = e.leap, lit = q && q.phase !== 'down'; e.fire = damp(e.fire, lit ? 1 : 0, lit ? 12 : 16, dt); if (!q) return;
      e.flapA = q.phase === 'crouch' ? damp(e.flapA, 0.9, 14, dt) : q.phase === 'air' ? Math.sin(e.t * 30) * 0.4 + 0.3 : damp(e.flapA, -0.4, 10, dt);
      if (q.phase === 'down' && !q.boom) { q.boom = true; G.fx.burst(e.x, 0.3, e.z, { n: 8, colors: [HOT, 0xff8098, W], r: q.r * 0.5, speed: [2, 6], up: [2, 6], size: [0.25, 0.5], shape: 4, g: -2, life: [0.25, 0.45] }); }
    },
  },

  // 拖着门板大剑一步一步走近，拧腰，抡一圈，跟一步再抡一圈，然后拄着剑喘气
  knight: {
    id: 'knight', name: '重甲骑士', hp: 34, speed: 5.4, r: 0.78, h: 2.1, coin: 3, coinP: 0.6, color: 0xc6d4ff, juice: 0xb4f25a, weight: 4,
    init(e) { e.sy = 2.2; e.sp = -0.2; e.n = 0; rig(e, 'knight', KNIGHT); },
    ai(e, dt, G) {
      e.st += dt; e.cd -= dt; const d = ai.distHero(e, G), a = ai.toHero(e, G), R = span(e, 2.3), T = e.n ? 0.5 : 0.75;
      if (e.state === 'wind') {
        ai.turn(e, a, 6, dt); if (d > R * 0.4) ai.walk(e, e.def.speed * 1.75, dt, a); // 红圈跟着他一起压过来，比人跑得快：光往外跑甩不掉，得从他身边闪过去
        e.sy = damp(e.sy, 2.4, 12, dt); e.sp = damp(e.sp, -0.05, 12, dt); e.tiltZ = damp(e.tiltZ, -0.2, 10, dt); e.squash = 1 - 0.1 * Math.min(1, e.st / T); e.yOff = 0;
        if (e.st > T) { unwarn(e); ai.set(e, 'swing'); e.s0 = e.sy; whirl(e, G, R); }
      } else if (e.state === 'swing') {
        const p = Math.min(1, e.st / 0.26); e.sy = e.s0 - TAU * ease.outQuad(p); e.sp = 0; e.tiltZ = 0.14; e.tiltX = 0.1;
        if (e.st > 0.32) { e.sy += TAU; if (!e.n) { e.n = 1; ai.set(e, 'wind'); telegraph(e, G, 'circle', { r: R, life: 0.5, follow: e }); } else { e.n = 0; ai.set(e, 'rest'); } }
      } else if (e.state === 'rest') {
        e.sy = damp(e.sy, 0.9, 9, dt); e.sp = damp(e.sp, 0.26, 9, dt); e.tiltX = damp(e.tiltX, 0.34, 8, dt); e.tiltZ = Math.sin(e.st * 7) * 0.05;
        if (e.st > 1.1) { ai.set(e, 'idle'); e.cd = rand(0.5, 1.2); }
      } else {
        e.n = 0; ai.turn(e, a, 6, dt); e.tiltX = damp(e.tiltX, 0.1, 8, dt); e.sy = damp(e.sy, 2.2, 8, dt); e.sp = damp(e.sp, -0.2, 8, dt);
        if (d > R * 1.9) { const o = e.hopT ?? 0; ai.walk(e, e.def.speed, dt); ai.hop(e, 2.3, 0.14 * e.scale, dt); if (Math.floor(e.hopT) !== Math.floor(o)) e.squash = 0.9; }
        else if (e.cd <= 0) { ai.set(e, 'wind'); telegraph(e, G, 'circle', { r: R, life: 0.75, follow: e }); G.audio.play('charge', { x: e.x }); }
      }
    },
    pose: (e) => pace(e),
  },

  // 一蹦一扑棱地过来，隔着老远站定，抡起胳膊砸地：红条是石刺要顶出来的地方，往旁边让
  gargoyle: {
    id: 'gargoyle', name: '石像鬼', hp: 25, speed: 4.2, r: 0.85, h: 1.95, coin: 3, coinP: 0.55, color: 0xe0b878, juice: 0xf2d49c, weight: 3,
    init(e, G) { e.flapA = 0.1; e.cd = first(G, 0.6, 1.6); rig(e, 'gargoyle', GARG); },
    ai(e, dt, G) {
      e.st += dt; e.cd -= dt; const d = ai.distHero(e, G), a = ai.toHero(e, G), k = e.scale;
      if (e.state === 'wind') {
        const p = Math.min(1, e.st / 0.6); e.tiltX = -0.55 * ease.outCubic(p); e.squash = 1 + 0.16 * p; e.yOff = 0.5 * k * p; e.flapA = damp(e.flapA, 0.7, 10, dt);
        if (e.st > 0.85) { unwarn(e); ai.set(e, 'hit'); e.yOff = 0; e.squash = 0.6; e.tiltX = 0.5; spikes(e, G, e.len, 0.8 * k); }
      } else if (e.state === 'hit') { e.tiltX = damp(e.tiltX, 0.2, 6, dt); e.flapA = damp(e.flapA, -0.5, 8, dt); if (e.st > 0.8) { ai.set(e, 'idle'); e.cd = rand(1.4, 2.4); } }
      else {
        ai.turn(e, a, 6, dt); e.tiltX = damp(e.tiltX, 0.15, 8, dt); const h = Math.abs(Math.sin((e.hopT ?? 0) * PI)); e.flapA = h * 1.1 - 0.4;
        if (d > 5 * k) { const o = e.hopT ?? 0; ai.walk(e, e.def.speed * (0.4 + h), dt); ai.hop(e, 1.5, 0.75 * k, dt); if (Math.floor(e.hopT) !== Math.floor(o)) { e.squash = 0.75; G.fx.dust(e.x, 0.1, e.z, 3, 0.5 * k); } } else e.yOff = damp(e.yOff, 0, 12, dt);
        if (d < 9 * k && e.cd <= 0) { e.ang = angOf(G.hero.x - e.x, G.hero.z - e.z); e.len = Math.min(d + 3.5 * k, 12 * k); ai.set(e, 'wind'); telegraph(e, G, 'line', { ang: e.ang, len: e.len, half: 0.8 * k, life: 0.85 }); G.audio.play('charge', { x: e.x }); }
      }
    },
    pose: (e) => pace(e),
  },

  // 飘在剑够不着的地方，举起双手念咒：雷劈在红圈里
  warlock: {
    id: 'warlock', name: '暗法师', hp: 14, speed: 2.4, r: 0.55, h: 1.9, coin: 2, coinP: 0.45, color: 0xb98aff, juice: 0xfff07a, weight: 1,
    init(e, G) { e.cd = first(G, 0.5, 1.8); e.cast = 0; e.side = randSign(); rig(e, 'warlock', WARLOCK); },
    ai(e, dt, G) {
      e.st += dt; e.cd -= dt; const d = ai.distHero(e, G), a = ai.toHero(e, G), k = e.scale, far = lurk(G); ai.turn(e, a, 6, dt); e.cast = damp(e.cast, e.state === 'wind' ? 1 : 0, 9, dt);
      if (e.state === 'wind') {
        e.yOff = damp(e.yOff, 0.7 * k, 6, dt); e.tiltX = damp(e.tiltX, -0.22, 8, dt); e.tiltZ = Math.sin(e.st * 40) * 0.04;
        if (e.st > 0.95) {
          unwarn(e); ai.set(e, 'idle'); e.cd = rand(2.2, 3.4); e.tiltX = 0.4; const { x, z } = e.aim, r = 1.6 * k; G.moves.bolts.add(x + rand(-2, 2), 9 + G.view.dist * 0.3, z - 1, x, 0.3, z, 0.8 * k, 0.28, 1);
          G.fx.ring(x, z, r * 1.2, { color: 0xff8098, life: 0.3 }); G.fx.burst(x, 0.4, z, { n: 7, colors: [W, 0xff8098, HOT], speed: [4, 10], up: [3, 8], size: [0.2, 0.4], shape: SH.shard, g: 18 }); G.audio.play('zap', { x, vol: 0.7 }); if (inside(G, x, z, r)) G.hero.hurt(1, x, z);
        }
        return;
      }
      e.yOff = damp(e.yOff, (0.24 + Math.sin(e.t * 2.8) * 0.12) * k, 8, dt); e.tiltX = damp(e.tiltX, 0, 8, dt); e.tiltZ = damp(e.tiltZ, -e.side * 0.12, 5, dt);
      const v = d > far + 2 ? 1.6 : d < far * 0.55 ? -1 : 0; ai.walk(e, e.def.speed * v, dt, a); ai.walk(e, 1.3, dt, a + e.side * PI / 2);
      if (e.cd <= 0 && inAim(G, d, far)) { e.aim = ahead(G, 0.3); ai.set(e, 'wind'); telegraph(e, G, 'circle', { x: e.aim.x, z: e.aim.z, r: 1.6 * k, life: 0.95 }); G.audio.play('magic', { x: e.x }); }
    },
    pose: (e) => pace(e),
  },
};
