// 远征才有的两样东西：断下来的一节剑，和插在岛上的旧剑
import { merge, rbox, box, cyl, sph, tor, ico } from './engine/geo.js';
import { TINT } from './models.js';
const H = Math.PI / 2;
export function defineExtra(A) {
  TINT.old = 0xffe27a;
  A.define('seg', () => merge([{ g: rbox(0.5, 0.14, 1.5, 0.05, 1), c: 0xbfd2ea, ct: 0xffffff, m: 'steel' }, { g: box(0.56, 0.2, 0.14), c: 0xffb82a, ct: 0xffe27a, p: [0, 0, 0.66], m: 'gold' }]), { max: 60, cut: 0xffffff });
  A.define('old', () => merge([{ g: rbox(0.36, 1.15, 0.12, 0.04, 1), c: 0x8fa4c4, ct: 0xe8f2ff, p: [0, 0.6, 0], m: 'steel' }, { g: rbox(0.86, 0.17, 0.22, 0.06), c: 0xd8a02a, ct: 0xffe27a, p: [0, 1.22, 0], m: 'gold' }, { g: cyl(0.075, 0.085, 0.42, 8), c: 0x8a4526, p: [0, 1.5, 0], m: 'leather' }, { g: sph(0.12, 10, 8), c: 0xffc933, p: [0, 1.76, 0], m: 'gold' }, { g: tor(0.1, 0.05, 6, 10), c: 0xff3b4e, p: [0, 1.36, 0], r: [H, 0, 0], m: 'cloth' }, { g: rbox(0.12, 0.6, 0.05, 0.02, 1), c: 0xff3b4e, ct: 0xff7a70, p: [0.16, 1.1, 0.1], r: [0.15, 0, 0.35], m: 'cloth' }, ...[[-0.3, 0.1, 0.2, 0.26], [0.32, 0.08, 0.14, 0.22], [0.05, 0.09, -0.3, 0.24]].map(([x, y, z, r], i) => ({ g: ico(r, 0), c: 0x7a6e9a, ct: 0xb4a9d2, p: [x, y, z], r: [i, i * 2, 0], flat: true, m: 'stone' }))]), { max: 6, cut: 0xffffff });
}
