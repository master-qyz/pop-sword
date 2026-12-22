// 可斩物定义。tier 对应 TIERS 下标：剑阶不够会弹刀。
// { arch, tier, r 碰撞半径, h, solid, xp, coin, grow, fx, landmark 地标 }
import { merge, sph, cyl, cone, rbox, ico, box } from '../render/geo.js';

export const PROPS = {
  bush:  { arch: 'bush',  tier: 0, r: 0.6, solid: false, xp: 0.3, coin: 0.4, grow: 0.015, fx: 'leaf' },
  fence: { arch: 'fence', tier: 0, r: 0.7, solid: true,  xp: 0.3, coin: 0.5, grow: 0.02, fx: 'wood' },
  tree:  { arch: 'tree',  tier: 1, r: 0.42, solid: true, xp: 2, coin: 1.5, grow: 0.06, fx: 'leaf', big: true },
  rock:  { arch: 'rock',  tier: 2, r: 1.2, solid: true,  xp: 4, coin: 4, grow: 0.12, fx: 'stone', big: true },
  hut:   { arch: 'hut',   tier: 3, r: 2.3, solid: true,  xp: 14, coin: 22, grow: 0.35, fx: 'wood', big: true, landmark: '哥布林营帐' },
};

export function registerProps(arch) {
  arch.define('bush', () => merge([
    { g: ico(0.5, 1), c: 0x2f9e4a, ct: 0x7be35a, p: [0, 0.4, 0], flat: true }, { g: ico(0.36, 1), c: 0x2f9e4a, ct: 0x8ff06a, p: [0.42, 0.3, 0.1], flat: true }, { g: ico(0.34, 1), c: 0x2f9e4a, ct: 0x8ff06a, p: [-0.4, 0.28, -0.1], flat: true },
  ]), { max: 60, cut: 0xb8ff8a });
  arch.define('fence', () => merge([-0.6, 0, 0.6].map((x) => ({ g: rbox(0.2, 0.95, 0.16, 0.05), c: 0xa8683a, ct: 0xd8965a, p: [x, 0.47, 0] })).concat([{ g: rbox(1.6, 0.14, 0.1, 0.04), c: 0x8a4f2a, p: [0, 0.6, 0] }, { g: rbox(1.6, 0.14, 0.1, 0.04), c: 0x8a4f2a, p: [0, 0.28, 0] }])), { max: 60, cut: 0xffd9a0 });
  arch.define('tree', () => merge([
    { g: cyl(0.2, 0.32, 1.7, 8), c: 0x7a4526, ct: 0xa8683a, p: [0, 0.85, 0] },
    { g: ico(1.25, 1), c: 0x1f8f4a, ct: 0x62d84e, p: [0, 2.5, 0], s: [1, 0.85, 1], flat: true }, { g: ico(0.9, 1), c: 0x2fae4e, ct: 0x9bf05a, p: [0.25, 3.4, 0.1], flat: true }, { g: ico(0.7, 1), c: 0x2fae4e, ct: 0x7be35a, p: [-0.8, 2.2, 0.4], flat: true },
  ]), { max: 60, cut: 0xffd9a0 });
  arch.define('rock', () => merge([
    { g: ico(1.2, 1), c: 0x7f8aa8, ct: 0xc3cde4, p: [0, 0.75, 0], s: [1.1, 0.95, 1], flat: true }, { g: ico(0.7, 1), c: 0x7f8aa8, ct: 0xaeb9d4, p: [1, 0.35, 0.3], flat: true },
  ]), { max: 40, cut: 0xe9eeff });
  arch.define('hut', () => merge([
    { g: cyl(1.9, 2.1, 1.8, 10), c: 0xb06a3a, ct: 0xe0a05a, p: [0, 0.9, 0], flat: true }, { g: cone(2.7, 2.6, 10), c: 0xd8404e, ct: 0xff8a5e, p: [0, 3, 0], flat: true },
    { g: rbox(0.9, 1.3, 0.3, 0.1), c: 0x4a2a1e, p: [0, 0.65, 2] }, { g: cyl(0.06, 0.06, 1.2, 6), c: 0x6b3a20, p: [0, 4.6, 0] }, { g: box(0.7, 0.4, 0.05), c: 0xffe14a, p: [0.36, 4.9, 0] },
  ]), { max: 12, cut: 0xffe2b0 });
}
