// 各关要用的道具和客人。模型都在 engine/meshes.js 里（GPT 出图、Blender 建），这儿只登记名字、一次最多画几件。
import * as THREE from 'three';
import { cast, has } from '../../cast.js';
import { merge, sph, cyl, cone, rbox, box, warp } from '../../engine/geo.js';
const put = (key, sub, o) => (has(key) ? () => cast(key, o) : sub), W = 0xffffff;
export const WHO = ['c_cat', 'c_bunny', 'c_bear'];
export function props(A) {
  const blob = (c, r = 0.42) => () => merge([{ g: sph(r), c, p: [0, r, 0] }, { g: sph(r * 0.95), c, p: [0, r * 2.2, 0] }], { ao: 0.3 });
  A.define('c_cat', put('c_cat', blob(0xffa53a)), { max: 8, cut: 0xffc27a }); A.define('c_bunny', put('c_bunny', blob(0xf6f2f6)), { max: 8, cut: 0xffe0ea }); A.define('c_bear', put('c_bear', blob(0x9a5b3a, 0.5)), { max: 8, cut: 0xd8a27a });
  A.define('counter', put('props_grill.counter', () => merge([{ g: rbox(2, 0.2, 0.8), c: 0xe8b878, m: 'wood', p: [0, 0.9, 0] }, { g: box(1.9, 0.8, 0.7), c: 0xff8a7a, p: [0, 0.4, 0] }])), { max: 20, cut: 0xe8b878 });
  A.define('grill', put('props_grill.grill', () => merge([{ g: rbox(1.3, 0.5, 0.8), c: 0x3aa8a0, p: [0, 0.5, 0] }])), { max: 8 }); A.define('lantern', put('props_grill.lantern', () => merge([{ g: sph(0.4), c: 0xff5a4a, m: 'glow', p: [0, 1, 0] }, { g: cyl(0.06, 0.1, 0.7), c: 0xa87848, m: 'wood', p: [0, 0.35, 0] }])), { max: 12, light: { color: 0xffa060, r: 6.5, k: 0.5, p: [0, 1.6, 0] } });
  A.define('coin', put('props_grill.coin', () => merge([{ g: cyl(0.35, 0.35, 0.12, 18), c: 0xffd23a, m: 'gold', p: [0, 0.35, 0], r: [Math.PI / 2, 0, 0] }])), { max: 60, shadow: false });
  A.define('fir', put('props_ski.fir', () => merge([{ g: cyl(0.2, 0.24, 0.5), c: 0x8a5a3a, m: 'wood', p: [0, 0.25, 0] }, ...[0, 1, 2].map((i) => ({ g: cone(0.95 - i * 0.24, 1, 9), c: 0x3a9a5a, ct: 0xf4faff, p: [0, 0.9 + i * 0.6, 0] }))])), { max: 90, cut: 0xffd9a0 });
  A.define('flag', put('props_ski.flag', () => merge([{ g: cyl(0.08, 0.08, 2.1), c: 0xff5a5a, p: [0, 1.05, 0] }, { g: box(0.8, 0.45, 0.08), c: 0xff5a5a, p: [0.45, 1.75, 0] }])), { max: 24, cut: 0xffd0c8 }); A.define('man', put('props_ski.man', () => merge([{ g: sph(0.62), c: 0xeaf4ff, m: 'snow', p: [0, 0.55, 0] }, { g: sph(0.42), c: 0xeaf4ff, m: 'snow', p: [0, 1.3, 0] }])), { max: 16, cut: 0xffffff }); A.define('stone', put('props_ski.stone', () => merge([{ g: warp(sph(0.75), (v) => { v.y *= 0.8; }), c: 0x8a94b0, ct: W, m: 'stone', p: [0, 0.3, 0] }])), { max: 24, cut: 0xb8c4e0 });
  A.define('crow', put('props_farm.crow', blob(0x6aa8ff)), { max: 8, cut: 0xffe08a }); A.define('chest', put('props_farm.chest', blob(0xc98a4a)), { max: 8, cut: 0xffd23a }); A.define('bale', put('props_farm.bale', blob(0xf2c04a)), { max: 12, cut: 0xffe08a });
  // 雪地跳台：一块往前翘的雪坡，两道蓝箭头指着起跳
  A.define('ramp', () => { const g = new THREE.BoxGeometry(4.6, 1, 3.8, 10, 4, 12), a = g.attributes.position; for (let i = 0; i < a.count; i++) { const x = a.getX(i), z = a.getZ(i), t = (1.9 - z) / 3.8, y = a.getY(i) + 0.5, side = Math.max(0, Math.abs(x) - 1.9) / 0.4; a.setY(i, Math.max(0, y * (0.06 + 1.5 * t * t) - side * side * 0.22) + 0.01); a.setX(i, x * (1 + 0.16 * (1 - y))); } g.computeVertexNormals(); const arrow = (z) => [-1, 1].map((k) => ({ g: box(1.2, 0.1, 0.34), c: 0x2fb8ff, m: { k: 'glow', emi: 0.35, ink: 0 }, p: [k * 0.42, 0.1 + 1.5 * ((1.9 - z) / 3.8) ** 2, z], r: [0.42 * (1.9 - z) / 1.9, -k * 0.75, 0] })); return merge([{ g, c: 0xbcd2f2, ct: 0xf6fbff, m: 'snow' }, ...arrow(0.75), ...arrow(-0.35)]); }, { max: 6 });
  A.define('ball', () => merge([{ g: warp(sph(1, 20, 14), (v) => { const k = 1 + 0.05 * Math.sin(v.x * 7 + v.y * 5) + 0.04 * Math.sin(v.z * 9 - v.x * 4); v.multiplyScalar(k); }), c: 0xa9c2ea, ct: 0xf8fcff, m: 'snow' }]), { max: 40, cut: 0xffffff });
}
