// 剑碰到什么，变成什么。只管样子：tint 是剑身换的颜色 [刃, 剑身, 血槽, 光]，tip 是套在剑尖上的东西（z=0 是剑尖，朝 +z 是往外），flip 跟着挥剑的方向翻面。
// 手感和本事写在各关自己的文件里。出了这一关就变回来。
import { merge, sph, rbox, warp } from '../../engine/geo.js';
const lump = (r, k = 0.08, f = 5) => warp(sph(r, 14, 10), (v) => v.multiplyScalar(1 + k * Math.sin(v.x * f + v.y * 7) * Math.cos(v.z * f)));
export const FORMS = {
  /** 冰湖：剑尖冻出一个弯头，成了冰球杆 */
  stick: { tint: [0xffffff, 0xd6f3ff, 0x8fd8ff, 0x8ff0ff], flip: true, tip: () => { const bend = (g) => warp(g, (v) => { v.z += -0.34 * Math.max(0, v.x) ** 1.6 * 0.5; }); return merge([
    { g: lump(0.36), c: 0x86d6ff, ct: 0xe8f9ff, m: 'ice', p: [0, 0, -0.55], s: [0.9, 0.7, 2] },
    { g: bend(rbox(1.95, 0.36, 0.5, 0.16, 4)), c: 0x86d6ff, ct: 0xf6fdff, m: 'ice', p: [0.72, 0, -0.1] },
    { g: rbox(0.16, 0.38, 0.6, 0.05), c: 0xff5a4a, p: [0.72, 0, -0.17] }, { g: rbox(0.16, 0.38, 0.58, 0.05), c: 0xff5a4a, p: [1.06, 0, -0.27] },
  ], { ao: 0.2 }); } },
};
