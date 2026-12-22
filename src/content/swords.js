// 名剑（可在兵器架切换）。每把剑：外形 + 一条改掉串合规则的脾气（不是加数值），读取点在 play/beads.js。
// trait 好处、cost 代价、rule 牵动的是哪条规则；goal { text, need, have(save) } 解锁条件，没有就只要金币。
// 扁刃：沿用 SwordMesh 的菱形截面，用 profile(z, len) 返回宽度倍率或 { w, x }（x 为中线偏移，单位半宽）。
// 特殊剑身（竹、面包、鲨齿、棍、光刃）：提供 round:{ kind, plan }，由 dressSword() 换上自定截面的剑身，颜色 / 脉冲 / 受击仍共用原剑身的 uniform。
// 可选字段：spray 命中时溅出的小碎屑（powers.js 播放）。
import * as THREE from 'three';
import { merge, box, cyl, sph, rbox, cone, tor, ext, ico } from '../render/geo.js';
import { outlineMat } from '../render/toon.js';
import { TIERS } from './tiers.js';

const { PI, sin, cos, sqrt, min, max, round } = Math;
const HX = PI / 2;               // 圆柱默认沿 Y，绕 X 转 90° 后沿剑身 +Z

/** 两个 sRGB 颜色按 k 混合 */
const mix = (a, b, k) => { let o = 0; for (const s of [16, 8, 0]) o |= round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k) << s; return o; };
/** 预先算好每一阶的配色（sword.update 每帧都会取） */
const byTier = (fn) => { const c = TIERS.map(fn); return (i) => c[i]; };
/** 截面序号：shape() 总是从 z=0 起按顺序调用 profile，借此让锯齿 / 波浪与 60 个截面严格对齐，任何长度都不走样 */
const BODY = 51;                 // 前 0..51 为剑身，52..59 为剑尖
const indexed = (fn) => { let i = 0; const q = { w: 1, x: 0 }; return (z) => { i = z === 0 ? 0 : i + 1; fn(q, i); return q; }; };

// ———————————— 剑柄 ————————————
const basicHilt = (grip, guard, gem) => () => merge([
  { g: cyl(0.075, 0.085, 0.5, 8), c: grip, p: [0, 0, -0.3], r: [HX, 0, 0] },
  { g: rbox(0.72, 0.15, 0.17, 0.06), c: guard, p: [0, 0, 0] },
  { g: sph(0.12, 10, 8), c: gem, p: [0, 0, -0.6] },
  { g: box(0.16, 0.2, 0.2), c: gem, p: [0, 0, 0.02] },
]);

// 竹：麻绳缠柄，两片大竹叶当护手，尾巴冒个笋尖
const leaf = (w, l) => ext([[0, 0], [w * 0.8, l * 0.3], [w, l * 0.5], [w * 0.5, l * 0.8], [0, l], [-w * 0.5, l * 0.8], [-w, l * 0.5], [-w * 0.8, l * 0.3]], 0.035, 0.012);
const bambooHilt = () => merge([
  { g: cyl(0.1, 0.11, 0.56, 10), c: 0x4f9e38, ct: 0x7fd04a, p: [0, 0, -0.3], r: [HX, 0, 0] },
  ...[-0.14, -0.24, -0.34, -0.44].map((z) => ({ g: tor(0.115, 0.034, 6, 14), c: 0xf0d9a0, ct: 0xcfae6a, p: [0, 0, z] })),
  { g: cyl(0.17, 0.15, 0.1, 12), c: 0xe9ffb0, p: [0, 0, 0.0], r: [HX, 0, 0] },
  { g: cyl(0.145, 0.145, 0.05, 12), c: 0x3a7d2c, p: [0, 0, 0.07], r: [HX, 0, 0] },
  { g: leaf(0.13, 0.62), c: 0x3fae3a, ct: 0x9bec5a, p: [0.1, 0.05, 0], r: [HX, 0, -1.05] },
  { g: leaf(0.13, 0.62), c: 0x3fae3a, ct: 0x9bec5a, p: [-0.1, 0.05, 0], r: [HX, 0, 1.05] },
  { g: leaf(0.09, 0.4), c: 0x2f9438, ct: 0x7be35a, p: [0.08, 0.1, -0.02], r: [HX, 0, -2.0] },
  { g: leaf(0.09, 0.4), c: 0x2f9438, ct: 0x7be35a, p: [-0.08, 0.1, -0.02], r: [HX, 0, 2.0] },
  { g: cone(0.12, 0.26, 8), c: 0xd8b06a, ct: 0x8a5a2a, p: [0, 0, -0.7], r: [-HX, 0, 0] },
  { g: cone(0.14, 0.14, 8), c: 0xa8d85a, p: [0, 0, -0.61], r: [-HX, 0, 0] },
]);

// 法棍：牛皮纸袋当剑柄，袋口锯齿边，系一条三色丝带打蝴蝶结
const baguetteHilt = () => merge([
  { g: cyl(0.29, 0.2, 0.62, 12), c: 0xb98548, ct: 0xe2b878, p: [0, 0, -0.26], r: [HX, 0, 0], flat: true },
  ...Array.from({ length: 10 }, (_, i) => { const a = i / 10 * PI * 2; return { g: cone(0.1, 0.2, 4), c: 0xe2b878, ct: 0xffdfa8, p: [sin(a) * 0.29, cos(a) * 0.29, 0.1], r: [HX, 0, 0], flat: true }; }),
  { g: tor(0.245, 0.04, 6, 16), c: 0x3a63e0, p: [0, 0, -0.32] },
  { g: tor(0.255, 0.04, 6, 16), c: 0xffffff, p: [0, 0, -0.25] },
  { g: tor(0.265, 0.04, 6, 16), c: 0xff4a5e, p: [0, 0, -0.18] },
  { g: sph(0.075, 8, 6), c: 0xff4a5e, p: [0, 0.31, -0.25] },
  { g: cone(0.13, 0.28, 8), c: 0xff4a5e, ct: 0xffa0a8, p: [0.17, 0.31, -0.25], r: [0, 0, HX], s: [1, 1, 0.5] },
  { g: cone(0.13, 0.28, 8), c: 0x3a63e0, ct: 0x8fb0ff, p: [-0.17, 0.31, -0.25], r: [0, 0, -HX], s: [1, 1, 0.5] },
  { g: cyl(0.2, 0.14, 0.12, 8), c: 0x9a6a34, p: [0, 0, -0.62], r: [HX, 0, 0], flat: true },
  { g: ico(0.12, 0), c: 0xb98548, p: [0, 0, -0.72], flat: true },
]);

// 鲨：剑从鲨鱼嘴里吐出来，尾鳍做柄尾
const sharkHilt = () => {
  const B = 0x4a86c8, B2 = 0x7fc0f0, W = 0xffffff;
  return merge([
    { g: sph(0.4, 16, 10), c: B, ct: B2, p: [0, 0.1, -0.06], s: [0.95, 0.62, 1.35] },
    { g: cone(0.3, 0.42, 14), c: B2, p: [0, 0.14, 0.5], r: [HX, 0, 0], s: [1.05, 1, 0.55] },
    { g: sph(0.34, 14, 8), c: W, p: [0, -0.09, 0.04], s: [0.98, 0.5, 1.4] },
    ...[-1, 1].flatMap((k) => [
      { g: sph(0.1, 10, 8), c: W, p: [0.27 * k, 0.24, 0.2] }, { g: sph(0.055, 8, 6), c: 0x1d1238, p: [0.29 * k, 0.31, 0.24] },
      { g: box(0.13, 0.03, 0.03), c: 0x24507f, p: [0.27 * k, 0.24, -0.16], r: [0, 0, -0.6 * k] }, { g: box(0.13, 0.03, 0.03), c: 0x24507f, p: [0.25 * k, 0.24, -0.25], r: [0, 0, -0.6 * k] },
      { g: cone(0.14, 0.46, 6), c: B, ct: 0x2c5f9a, p: [0.5 * k, 0.0, -0.12], r: [-0.7, 0, -1.35 * k], s: [1, 1, 0.45] },
      { g: cone(0.05, 0.13, 5), c: W, p: [0.17 * k, 0.03, 0.6], r: [PI, 0, 0] }, { g: cone(0.05, 0.13, 5), c: W, p: [0.25 * k, 0.03, 0.44], r: [PI, 0, 0] },
      { g: cone(0.1, 0.36, 6), c: B, ct: 0x2c5f9a, p: [0.12 * k, 0, -0.96], r: [-HX, 0, 0.55 * k], s: [1, 1, 0.5] },
    ]),
    { g: cone(0.17, 0.42, 6), c: B, ct: 0x2c5f9a, p: [0, 0.42, -0.2], r: [-0.6, 0, 0], s: [0.45, 1, 1] },
    { g: cyl(0.12, 0.085, 0.46, 10), c: B, ct: B2, p: [0, 0, -0.68], r: [HX, 0, 0] }, { g: sph(0.11, 8, 6), c: B, p: [0, 0, -0.88] },
  ]);
};

// 如意：没有护手，金箍云纹 + 红漆短柄
const ruyiHilt = () => merge([
  { g: cyl(0.115, 0.115, 0.5, 14), c: 0xc4202e, ct: 0xf0404a, p: [0, 0, -0.32], r: [HX, 0, 0] },
  { g: cyl(0.17, 0.17, 0.26, 14), c: 0xffc628, ct: 0xffe88a, p: [0, 0, -0.62], r: [HX, 0, 0] },
  { g: tor(0.17, 0.035, 6, 16), c: 0xe08a10, p: [0, 0, -0.52] }, { g: tor(0.17, 0.035, 6, 16), c: 0xe08a10, p: [0, 0, -0.72] },
  { g: sph(0.12, 12, 8), c: 0xff5a4a, p: [0, 0, -0.76], s: [1, 1, 0.6] },
  { g: cyl(0.2, 0.17, 0.16, 14), c: 0xffc628, ct: 0xffe88a, p: [0, 0, -0.02], r: [HX, 0, 0] },
  { g: tor(0.19, 0.04, 6, 18), c: 0xffe88a, p: [0, 0, -0.1] },
  ...[-1, 1].flatMap((k) => [{ g: tor(0.085, 0.036, 6, 12), c: 0xffd23f, p: [0.25 * k, 0.06, -0.06], r: [HX, 0, 0] }, { g: sph(0.05, 8, 6), c: 0xffe88a, p: [0.36 * k, 0.06, -0.12] }]),
]);

// 光剑：金属筒、黑色防滑条、红按钮、发射口
const saberHilt = () => merge([
  { g: cyl(0.12, 0.12, 0.62, 14), c: 0xb8c2d8, ct: 0xeef3ff, p: [0, 0, -0.33], r: [HX, 0, 0] },
  ...Array.from({ length: 8 }, (_, i) => { const a = i / 8 * PI * 2; return { g: box(0.05, 0.045, 0.3), c: 0x2a2f48, p: [sin(a) * 0.125, cos(a) * 0.125, -0.42], r: [0, 0, -a] }; }),
  { g: cyl(0.18, 0.13, 0.12, 14), c: 0x8a95b4, ct: 0xdfe6f7, p: [0, 0, -0.02], r: [HX, 0, 0] },
  { g: tor(0.165, 0.03, 6, 18), c: 0xffffff, p: [0, 0, 0.05] },
  { g: rbox(0.12, 0.1, 0.16, 0.03), c: 0x5a6484, p: [0, 0.14, -0.15] },
  { g: sph(0.05, 8, 6), c: 0xff3b4e, p: [0, 0.2, -0.15] },
  { g: cyl(0.15, 0.15, 0.08, 14), c: 0x5a6484, p: [0, 0, -0.66], r: [HX, 0, 0] },
  { g: tor(0.08, 0.028, 6, 12), c: 0xffc628, p: [0, 0, -0.76], r: [HX, 0, 0] },
]);

// 斩马：长柄缠红布，方铜镡，柄尾大铁环拖两条红缨
const zanmaHilt = () => merge([
  { g: cyl(0.095, 0.095, 0.95, 10), c: 0x3a2436, p: [0, 0, -0.52], r: [HX, 0, 0] },
  ...Array.from({ length: 5 }, (_, i) => ({ g: tor(0.1, 0.045, 6, 12), c: 0xe0313c, ct: 0xff6a5e, p: [0, 0, -0.2 - i * 0.155], r: [0.35 * (i % 2 ? 1 : -1), 0, 0] })),
  { g: rbox(0.98, 0.22, 0.16, 0.05), c: 0xd89a2a, ct: 0xffd86a, p: [0, 0, -0.02] },
  { g: rbox(0.2, 0.26, 0.24, 0.05), c: 0x8a4a1a, p: [-0.46, 0, -0.02] }, { g: rbox(0.2, 0.26, 0.24, 0.05), c: 0x8a4a1a, p: [0.46, 0, -0.02] },
  { g: rbox(0.3, 0.3, 0.26, 0.07), c: 0x8a4a1a, p: [0, 0, -0.02] }, { g: ico(0.11, 0), c: 0xff4a5e, p: [0, 0.17, -0.02], flat: true },
  { g: tor(0.17, 0.055, 8, 16), c: 0x9aa6c4, ct: 0xe9eeff, p: [0, 0, -1.16], r: [HX, 0, 0] },
  { g: cone(0.08, 0.5, 6), c: 0xff4a5e, ct: 0xc4202e, p: [0.12, 0, -1.46], r: [HX, 0, -0.25] },
  { g: cone(0.08, 0.5, 6), c: 0xff4a5e, ct: 0xc4202e, p: [-0.1, 0, -1.5], r: [HX, 0, 0.2] },
]);

// 噬月：蝠翼护手中间睁着一只大眼，弯角 + 紫焰柄尾
const wing = () => ext([[0, 0.12], [0.2, 0.3], [0.5, 0.46], [0.78, 0.3], [0.7, 0.16], [0.6, 0.2], [0.52, 0.02], [0.4, 0.1], [0.3, -0.1], [0.18, 0.0], [0, -0.14]], 0.07, 0.015);
const demonHilt = () => merge([
  { g: cyl(0.07, 0.1, 0.55, 8), c: 0x2a1240, p: [0, 0, -0.36], r: [HX, 0, 0] },
  ...[-0.24, -0.36, -0.48].map((z) => ({ g: tor(0.1, 0.03, 6, 10), c: 0xb04dff, p: [0, 0, z] })),
  { g: wing(), c: 0x4a1a78, ct: 0x9a3fe0, p: [0.1, 0.02, 0.0], r: [HX, 0, 0] },
  { g: wing(), c: 0x4a1a78, ct: 0x9a3fe0, p: [-0.1, 0.02, 0.0], r: [HX, 0, 0], s: [-1, 1, 1] },
  { g: sph(0.25, 14, 10), c: 0x2a1240, p: [0, 0.03, 0.02], s: [1, 0.75, 1.05] },
  { g: sph(0.19, 14, 10), c: 0xfff3a0, p: [0, 0.13, 0.03], s: [1, 0.7, 0.9] },
  { g: sph(0.1, 10, 8), c: 0xff3f9a, p: [0, 0.225, 0.03], s: [0.95, 0.5, 1.05] },
  { g: sph(0.055, 8, 6), c: 0x160a2a, p: [0, 0.27, 0.03], s: [0.55, 0.5, 1.5] },
  { g: cone(0.085, 0.42, 7), c: 0xe9d8ff, ct: 0x9a6ad0, p: [0.21, 0.08, 0.27], r: [HX - 0.25, 0, -0.35] },
  { g: cone(0.085, 0.42, 7), c: 0xe9d8ff, ct: 0x9a6ad0, p: [-0.21, 0.08, 0.27], r: [HX - 0.25, 0, 0.35] },
  { g: ico(0.15, 0), c: 0xb04dff, ct: 0xff8af0, p: [0, 0, -0.74], flat: true },
  { g: cone(0.08, 0.26, 5), c: 0xb04dff, p: [0, 0, -0.92], r: [-HX, 0, 0] },
]);

// ———————————— 圆身剑刃 ————————————
const R = 14, NS = 84;           // 圆周分段、最大截面数
const sec = new Float32Array(NS * 3); // 截面缓存：z, 半径, 中心下沉
/** 剑柄缩放（与 SwordMesh.shape 一致），用来让剑根刚好插进剑柄 */
const hiltK = (len) => min(2.2, max(0.9, 1 + (len - 3) * 0.035));
/** 把 [0,len] 均分成 n 段写进 sec，fn(z,u) 给半径；自动在根部收束到 r0 */
const even = (n, len, hw, r0, fn) => { for (let i = 0; i <= n; i++) { const z = len * i / n, k = min(1, z / (hw * 2.4)); sec[i * 3] = z; sec[i * 3 + 1] = (r0 + (1 - r0) * k * (2 - k)) * fn(z, i / n); sec[i * 3 + 2] = 0; } return n + 1; };

class RoundBlade {
  constructor(mesh) {
    this.mesh = mesh; this.skin = mesh.skin; this.host = mesh.blade; this.def = mesh.skin.round;
    const n = NS * (R + 1), g = this.geo = new THREE.BufferGeometry(), idx = [];
    const at = (k, s) => new THREE.BufferAttribute(new Float32Array(k * n), k).setUsage(s ?? THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pos = at(3)); g.setAttribute('normal', this.nor = at(3)); g.setAttribute('aUZ', this.uz = at(2));
    g.setAttribute('aSmooth', this.nor);
    for (let i = 0; i < NS - 1; i++) for (let j = 0; j < R; j++) { const a = i * (R + 1) + j, b = a + 1, c = a + R + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
    g.setIndex(idx);
    const U = mesh.mat.uniforms;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uEdge: U.uEdge, uFace: U.uFace, uDark: U.uDark, uGlow: U.uGlow, uLen: U.uLen, uTip: U.uTip, uPulse: U.uPulse, uTime: U.uTime, uFlash: U.uFlash, uHeat: U.uHeat, uKind: { value: this.def.kind }, uStep: { value: 1 }, uHW: { value: 0.2 }, uCap: { value: 0.5 } },
      vertexShader: /* glsl */`
        attribute vec2 aUZ; varying vec2 vU; varying vec3 vN; varying float vF;
        void main() { vU = aUZ; vN = normalize(mat3(modelMatrix) * normal); vF = normalize(normalMatrix * normal).z; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */`
        varying vec2 vU; varying vec3 vN; varying float vF;
        uniform vec3 uEdge, uFace, uDark, uGlow; uniform float uLen, uTip, uPulse, uTime, uFlash, uHeat, uKind, uStep, uHW, uCap;
        float h(float x) { return fract(sin(x * 91.7) * 437.5); }
        void main() {
          float a = vU.x, z = vU.y, l = dot(normalize(vN), vec3(-0.391, 0.869, 0.304));
          float lit = l > 0.62 ? 1.0 : l > 0.05 ? 0.5 : 0.0; vec3 c = mix(uDark, uFace, lit);
          float tz = step(uLen * uTip, z), glowTip = 0.35 + 0.2 * sin(uTime * 9.0);
          if (uKind < 0.5) { // 竹：每节一圈白箍，每 5 米一圈亮箍；斜切口露出浅色竹芯
            float f = fract(z / uStep), d = min(f, 1.0 - f) * uStep, w = 0.035 + uHW * 0.09;
            c = mix(c, uEdge, 0.3 * step(abs(a + 0.12), 0.07) * step(w * 3.0, d));
            c = mix(c, uDark * 0.75, step(d, w * 2.0) * step(f, 0.5)); c = mix(c, uEdge, step(d, w));
            float f5 = abs(fract(z / uStep / 5.0 + 0.5) - 0.5) * 5.0 * uStep; c = mix(c, uGlow, step(f5, w * 1.5) * step(uStep, z));
            if (z > uLen - uCap && vN.y > -0.2) { c = vec3(1.0, 0.86, 0.5); c = mix(c, vec3(0.78, 0.5, 0.14), step(0.36, abs(a))); }
          } else if (uKind < 1.5) { // 法棍：焦皮 + 斜切口（奶白芯、焦边）+ 面粉
            float n = h(floor(z / uHW * 3.0) + floor(a * 9.0) * 17.0);
            c = mix(c, uDark, 0.28 * step(0.62, n) * step(0.05, l));
            float q = z / uStep - a * 1.7, m = abs(fract(q) - 0.5), e = 0.27 * (1.0 - pow(abs(a) / 0.36, 2.0));
            float top = step(abs(a), 0.36) * step(uHW * 1.2, z) * step(z, uLen - uHW * 0.9);
            c = mix(c, uDark * 0.78, top * step(m, e + 0.045)); c = mix(c, uEdge, top * step(m, e)); c = mix(c, mix(uEdge, uFace, 0.45), top * step(m, e) * step(e * 0.35, 0.5 - fract(q)));
            vec2 g = vec2(z / uHW * 3.2, a * 8.0), gi = floor(g); float s = h(gi.x + gi.y * 31.0); c = mix(c, vec3(1.0), step(0.86, s) * step(length(fract(g) - 0.5), 0.12 + s * 0.12) * (1.0 - top * step(m, e + 0.045)) * 0.8);
            glowTip *= 0.7;
          } else if (uKind < 2.5) { // 如意：两头金箍、红漆棍身、盘绕的一线灵纹
            float cap = step(z, uCap) + step(uLen - uCap, z), e = min(z, uLen - z);
            vec3 gold = l > 0.62 ? vec3(1.0, 0.64, 0.06) : l > 0.05 ? vec3(1.0, 0.41, 0.02) : vec3(0.52, 0.15, 0.01);
            float sp = abs(fract(a * 0.5 + z / (uHW * 9.0) - uTime * 0.25) - 0.5);
            c = mix(c, uEdge, step(sp, 0.05) * (1.0 - cap));
            float f5 = abs(fract(z / 5.0 + 0.5) - 0.5) * 5.0; float ring = step(f5, uHW * 0.45) * step(1.0, z);
            c = mix(c, gold, min(1.0, cap + ring));
            c = mix(c, vec3(0.36, 0.09, 0.006), cap * (step(abs(e - uCap * 0.3), uHW * 0.09) + step(abs(e - uCap * 0.72), uHW * 0.09)));
            c = mix(c, vec3(0.36, 0.09, 0.006), cap * step(abs(e - uCap * 0.51), uHW * 0.2) * step(0.5, fract(a * 5.0 + 0.25)));
            glowTip *= 0.6;
          } else if (uKind < 3.5) { // 光刃：白芯 → 剑阶色外缘，能量纹流向剑尖
            float f = clamp(vF, 0.0, 1.0), w = sin(z / uHW * 1.3 - uTime * 26.0) * 0.05;
            c = mix(uFace, vec3(1.0), smoothstep(0.74, 0.88, f + w));
            float t5 = abs(fract(z + 0.5) - 0.5); c = mix(c, uFace, step(t5, 0.04 + uHW * 0.06) * step(0.4, z) * 0.7);
          } else { // 鲨齿：明暗两面 + 白牙 + 刻度（同普通扁刃）
            float x = abs(sin(a * 3.14159)); c = mix(a < 0.0 ? uFace : uDark, uEdge, step(0.68, x));
            float t1 = abs(fract(z + 0.5) - 0.5), t5 = abs(fract(z / 5.0 + 0.5) - 0.5) * 5.0;
            c = mix(c, uGlow, max(step(t1, 0.045) * step(x, 0.3), step(t5, 0.1) * step(x, 0.66)) * step(0.4, z));
          }
          c = mix(c, uGlow, tz * glowTip);
          float d = abs(z - uPulse * uLen);
          c = mix(c, vec3(1.0), smoothstep(uLen * 0.1 + 0.3, 0.0, d) * step(uPulse, 1.2));
          c = mix(c, vec3(1.0), uFlash);
          c = mix(c, vec3(1.0, 0.35, 0.3), uHeat);
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.group = new THREE.Group();
    const add = (m, sh) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.castShadow = !!sh; this.group.add(o); return o; };
    add(this.mat, true);
    const om = this.om = outlineMat({ width: this.def.halo ? 1.5 : 1.15, bias: 0.35 });
    if (this.def.halo) om.uniforms.uColor = U.uDark; // 光剑用剑阶深色描边，不用墨线
    add(om);
    if (this.def.halo) {
      this.hm = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        uniforms: { uFace: U.uFace, uR: this.mat.uniforms.uHW, uTime: U.uTime },
        vertexShader: 'varying float vF; uniform float uR, uTime; void main(){ vF = normalize(normalMatrix * normal).z; gl_Position = projectionMatrix * modelViewMatrix * vec4(position + normal * (uR * 1.5 + 0.1) * (1.0 + 0.08 * sin(uTime * 31.0)), 1.0); }',
        fragmentShader: `varying float vF; uniform vec3 uFace; void main(){ float a = pow(clamp(vF, 0.0, 1.0), 2.2) * 0.6; gl_FragColor = vec4(uFace, 1.0);
          #include <colorspace_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb * a, a * 0.45); }`,
      });
      add(this.hm).renderOrder = 11;
    }
    // 藏起原来的扁刃与其描边
    for (const c of mesh.group.children) if (c.geometry === mesh.geo) c.visible = false;
    mesh.group.add(this.group);
  }

  pose(len, widthK, bend) {
    const hw = this.mesh.halfWidth(len, widthK) * min(1, max(0.62, 1 - (len - 45) / 280)), u = this.mat.uniforms, // 终结斩疯长到上百米时收细一点，免得挡住 Boss
      P = this.pos.array, Nn = this.nor.array, Z = this.uz.array;
    const fl = this.def.flat ?? 1; // 压扁系数：扁刃也走这套截面，好做出整齐的锯齿
    u.uHW.value = hw;
    const n = this.def.plan(len, hw, u);
    for (let i = 0; i < NS; i++) {
      const s = min(i, n - 1), z = sec[s * 3], r = sec[s * 3 + 1], y = sec[s * 3 + 2], b = bend * (z / len) ** 2;
      const p = max(0, s - 1), q = min(n - 1, s + 1), dz = sec[q * 3] - sec[p * 3] || 1e-4, dr = sec[q * 3 + 1] - sec[p * 3 + 1], l = Math.hypot(dz, dr) || 1, nr = dz / l, nz = -dr / l;
      for (let j = 0; j <= R; j++) {
        const o = i * (R + 1) + j, t = (j / R * 2 - 1) * PI, sx = sin(t), cy = cos(t);
        P[o * 3] = b + sx * r; P[o * 3 + 1] = y + cy * r * fl; P[o * 3 + 2] = z;
        Nn[o * 3] = sx * nr; Nn[o * 3 + 1] = cy * nr / fl; Nn[o * 3 + 2] = nz;
        Z[o * 2] = j / R * 2 - 1; Z[o * 2 + 1] = z;
      }
    }
    this.pos.needsUpdate = this.nor.needsUpdate = this.uz.needsUpdate = true;
  }
  dispose() { this.group.parent?.remove(this.group); this.geo.dispose(); this.mat.dispose(); this.om.dispose(); this.hm?.dispose(); }
}

/**
 * 给 SwordMesh 换上名剑的特殊剑身。在 mesh.shape(len, widthK, bend) 之后用同样的参数调用即可，可重复调用；
 * 普通扁刃剑调用无副作用。局内由 powers.js 每帧驱动，UI 里预览名剑时也请调用它。
 */
export function dressSword(mesh, len, widthK = 1, bend = 0) {
  let d = mesh.dress;
  if (d && d.host !== mesh.blade) { d.dispose(); d = mesh.dress = null; }
  if (!mesh.skin.round) return;
  if (!d) d = mesh.dress = new RoundBlade(mesh);
  d.pose(len, widthK, bend);
}

// —— 各圆身的截面规划：写 sec，返回截面数，并设置花纹间距 ——
/** 竹节正好一米一节，太长时并成 2 / 5 / 10 米一节 */
function bambooPlan(len, hw, u) {
  const step = u.uStep.value = len < 24 ? 1 : len < 48 ? 2 : len < 120 ? 5 : len < 240 ? 10 : 25, tipL = min(len * 0.3, hw * 5), end = len - tipL;
  u.uCap.value = tipL;
  const r0 = min(1, 0.17 * hiltK(len) / hw), b = min(0.1 + hw * 0.18, step * 0.2);
  let n = 0;
  const put = (z, r, y = 0) => { if (n >= NS) return; const k = min(1, z / (hw * 2)), t = 1 - 0.22 * (z / len); sec[n * 3] = z; sec[n * 3 + 1] = hw * r * t * (r0 + (1 - r0) * k); sec[n * 3 + 2] = y * hw * t; n++; };
  put(0, 1);
  for (let j = 1; j * step < end - b && n < NS - 12; j++) { const z = j * step; put(z - step / 2, 0.92); put(z - b, 0.98); put(z, 1.2); put(z + b, 0.98); }
  put(end, 0.98);
  for (let k = 1; k <= 6; k++) put(end + tipL * k / 6, 0.98 * (1 - k / 6) + 0.012, -0.95 * k / 6);
  return n;
}
/** 法棍：两头圆，身上随切口微微起伏 */
function baguettePlan(len, hw, u) {
  const n = max(3, round(len / (hw * 2.5))), step = u.uStep.value = len / n, endL = min(len * 0.35, hw * 3.2);
  return even(64, len, hw, min(1, 0.27 * hiltK(len) / hw), (z) => {
    const e = max(0, (z - (len - endL)) / endL);
    return hw * max(0.0001, 1 - e * e) ** 0.62 * (1 + 0.05 * cos(z / step * PI * 2 + PI));
  });
}
/** 如意棒：粗细一致，两端金箍外凸，平头 */
function ruyiPlan(len, hw, u) {
  const cap = u.uCap.value = min(len * 0.17, hw * 6.5), c = 1.24, z0 = cap * 0.98, z1 = len - cap * 0.98;
  let n = 0;
  const put = (z, r) => { sec[n * 3] = z; sec[n * 3 + 1] = hw * r; sec[n * 3 + 2] = 0; n++; }, r0 = min(c, 0.19 * hiltK(len) / hw);
  put(0, r0); put(cap * 0.3, max(r0, c)); put(z0, c); put(z0 + 0.001, 1);
  for (let i = 1; i < 34; i++) put(z0 + (z1 - z0) * i / 34, 1);
  put(z1 - 0.001, 1); put(z1, c); put(len - hw * 0.25, c * 1.04); put(len, c * 0.86); put(len + 0.001, 0.02);
  return n;
}
/** 鲨齿：一排排朝前的倒三角牙，齿距跟着剑宽走，越长牙越多；剑尖是一颗大牙 */
function sharkPlan(len, hw) {
  const tipL = min(len * 0.32, hw * 3.6), end = len - tipL, k = min(34, max(4, round(end / (hw * 1.6)))), p = end / k;
  let n = 0;
  const put = (z, r) => { sec[n * 3] = z; sec[n * 3 + 1] = hw * r; sec[n * 3 + 2] = 0; n++; };
  for (let j = 0; j < k; j++) { put(p * j + 0.002, 0.7); put(p * (j + 0.98), 1.28); }
  put(end, 0.86); put(end + tipL * 0.12, 1.22); put(end + tipL * 0.4, 1.0); put(end + tipL * 0.72, 0.52); put(len, 0.015);
  return n;
}
/** 光刃：均匀能量柱，圆头 */
function saberPlan(len, hw) {
  const endL = hw * 1.1;
  const n = even(48, len - endL, hw, min(1, 0.13 * hiltK(len) / hw), () => hw * 0.78);
  for (let k = 1; k <= 6; k++) { const o = (n + k - 1) * 3, t = k / 6; sec[o] = len - endL + endL * t; sec[o + 1] = hw * 0.78 * sqrt(max(0.0001, 1 - t * t)); sec[o + 2] = 0; }
  return n + 6;
}

/** 界面上画平面图时借用同一套截面规划。sec 是共用缓存，拿到就用完 */
export function roundPlan(skin, len, hw) { const u = { uStep: { value: 1 }, uCap: { value: 0 } }, n = skin.round.plan(len, hw, u); return { n, sec, step: u.uStep.value, cap: u.uCap.value }; }

// ———————————— 剑谱 ————————————
// 法棍口味：原味 抹茶 烤焦糖 蓝莓 黄油 糖霜 草莓
const ROAST = [[0xe39a3e, 0xa85a1e], [0x9ccf52, 0x4f8a34], [0xf07a2c, 0x9a3a18], [0xa57be8, 0x5c38ac], [0xffc52e, 0xc47a12], [0xb4dcff, 0x5a8ad8], [0xff7fa8, 0xb8336c]];
const BEAM = [[0x35d0ff, 0x0a6fc8], [0x46f060, 0x0f8f3a], [0xff9a26, 0xc4460a], [0xb45cff, 0x5a1fc0], [0xffe02e, 0xc98a00], [0x3f7dff, 0x1a2fc0], [0xff4fa8, 0xb0106a]];

export const SWORDS = {
  iron: {
    id: 'iron', name: '初心剑', price: 0, desc: '村口铁匠随手打的剑，据说"用着用着就长了"。', rule: '断剑', trait: '断掉的剑尖自己爬回来找你', cost: '没别的本事，就是认主',
    hilt: basicHilt(0x8a4b2b, 0xf2b632, 0xe8413c), width: 1, tip: 4.2,
    apply(s) { s.crawl = 3.4; },
  },
  bamboo: {
    id: 'bamboo', name: '节节高', price: 180, desc: '一米一个节，比尺子还准。下雨天尤其精神。', rule: '孔', trait: '两米一个孔，剑有多长就能串多少', cost: '竹子脆，挨打断得多一倍，孔也跟着少',
    hilt: bambooHilt, width: 0.86, ticks: false, round: { kind: 0, plan: bambooPlan },
    colors: byTier((t, i) => ({ face: i ? t.face : 0x8edb48, dark: i ? t.dark : 0x3d9634, edge: 0xf4ffc4, trail: 0xf4ffc0, trail2: mix(0x6fe04a, t.trail2, i ? 0.55 : 0) })),
    spray: { colors: [0x9bec5a, 0x3fae3a, 0xeaffb0], shape: 5 },
    apply(s) { s.perSlot = 2; s.chipFrac *= 2; },
  },
  baguette: {
    id: 'baguette', name: '法棍', price: 260, desc: '刚出炉，外皮硬得能劈石头。剑阶一变，口味也跟着变。', rule: '甩', trait: '甩改成吃：大的回一颗心，巨的回两颗', cost: '再也没有东西可以砸人',
    goal: { text: '出发三次', need: 3, have: (d) => d.totals.runs },
    hilt: baguetteHilt, width: 1.5, ticks: false, round: { kind: 1, plan: baguettePlan },
    colors: byTier((t, i) => ({ face: ROAST[i][0], dark: ROAST[i][1], edge: 0xfff4d2, glow: mix(t.glow, 0xffe9b0, 0.5), trail: 0xfff3d0, trail2: mix(0xffb84a, t.trail2, i ? 0.5 : 0) })),
    spray: { colors: [0xffe2a0, 0xe89a3c, 0xfff4d2], shape: 2 },
    apply(s) { s.eat = 1; },
  },
  shark: {
    id: 'shark', name: '鲨齿', price: 380, desc: '嘴里吐着剑的鲨鱼，还是含着鲨鱼的剑？别问，它咬人。', rule: '斩', trait: '剑尖砍死的，自己咬上剑', cost: '不挑食。右键短一截，还慢',
    goal: { text: '打过两座岛', need: 2, have: (d) => d.best.depth },
    hilt: sharkHilt, width: 1.14, ticks: false, round: { kind: 4, plan: sharkPlan, flat: 0.26 },
    colors: byTier((t, i) => ({ face: i ? t.face : 0x86c4ea, dark: i ? t.dark : 0x3f74ac, edge: 0xffffff, trail2: mix(0x3fb4ff, t.trail2, i ? 0.6 : 0) })),
    spray: { colors: [0xffffff, 0x7fd8ff], shape: 0 },
    apply(s) { s.bite = 1.1; s.thrustCd *= 1.8; s.thrustLen *= 0.4; },
  },
  ruyi: {
    id: 'ruyi', name: '如意棒', price: 520, desc: '本来就会变长的那根。原主人说借你玩两天。', rule: '合', trait: '两头都是头，两只就合体', cost: '孔少两个，合不出王',
    goal: { text: '合出过一颗巨的', need: 3, have: (d) => Math.max(d.best.lv, ...Object.values(d.dex)) },
    hilt: ruyiHilt, width: 0.84, ticks: false, round: { kind: 2, plan: ruyiPlan },
    colors: byTier((t) => ({ face: 0xe8323e, dark: 0x94122e, edge: mix(t.trail2, 0xffffff, 0.35), glow: 0xffe27a, trail: 0xfff0b0, trail2: t.trail2 })),
    spray: { colors: [0xffd23f, 0xfff3b0], shape: 1 },
    apply(s) { s.fuse = 2; s.slot -= 2; s.topLv = 3; },
  },
  saber: {
    id: 'saber', name: '光剑', price: 680, desc: '嗡嗡响。嘴里配音不要钱。', rule: '奇招', trait: '小的就能凑奇招，每凑一个伤害 +25%', cost: '只能合到巨的，合不出王',
    goal: { text: '凑出过五种奇招', need: 5, have: (d) => Object.keys(d.links).length },
    hilt: saberHilt, width: 0.95, ticks: false, round: { kind: 3, plan: saberPlan, halo: true },
    colors: byTier((t, i) => ({ face: BEAM[i][0], dark: BEAM[i][1], edge: 0xffffff, glow: 0xffffff, trail: 0xffffff, trail2: BEAM[i][0] })),
    spray: { colors: [0xffffff], shape: 6 },
    apply(s) { s.linkLv = 1; s.topLv = 3; s.linkDmg = 0.25; },
  },
  zanma: {
    id: 'zanma', name: '斩马', price: 850, desc: '说是斩马，马没见过，城门倒是劈过几扇。', rule: '甩', trait: '一甩甩一整串，砸成一排，还不碎', cost: '得自己去捡。贼也等着捡',
    goal: { text: '打赢一个仇人', need: 1, have: (d) => d.totals.foes },
    hilt: zanmaHilt, width: 1.5, tip: 2.0, thick: 0.17,
    profile: indexed((q, i) => { const k = max(0, i - BODY) / 8; q.w = i <= 1 ? 0.62 : 0.86 + 0.34 * min(1, i / BODY); q.x = i > BODY ? 1.2 * k : 0; }),
    tipShape: (k) => max(0.01, 1 - k),
    colors: byTier((t, i) => ({ face: mix(0xc6cede, t.face, i ? 0.88 : 0), dark: mix(0x6a7290, t.dark, i ? 0.88 : 0) })),
    spray: { colors: [0xffffff, 0xffd86a], shape: 6 },
    apply(s) { s.volley = 0.45; },
  },
  demon: {
    id: 'demon', name: '噬月', price: 1200, desc: '剑柄上那只眼一直在看你。它饿的时候，最好离远点。', rule: '空孔', trait: '每空一个孔，伤害 +60%', cost: '串上的怪只教本事，不加伤害',
    goal: { text: '砍倒魔王', need: 1, have: (d) => Math.max(d.totals.wins, +!!d.stages.s5?.cleared) },
    hilt: demonHilt, width: 1.12, tip: 5, thick: 0.3,
    profile: indexed((q, i) => { const k = min(1, i / 5) * (i > BODY ? 1 - (i - BODY) / 8 : 1), a = i * 0.62; q.x = sin(a) * 0.42 * k; q.w = 1 + 0.16 * cos(a * 2) * k; }),
    colors: byTier((t, i) => ({ face: mix(0x4a2080, t.dark, i ? 0.3 : 0), dark: 0x1f0d3a, edge: i ? mix(t.trail2, 0xffffff, 0.12) : 0xc86bff, glow: i ? t.glow : 0xff8af0, trail: mix(t.trail, 0xf0d0ff, 0.5), trail2: mix(0xa03fff, t.trail2, i ? 0.55 : 0) })),
    spray: { colors: [0xc86bff, 0x6a2ad0, 0xff8af0], shape: 7 },
    apply(s) { s.hungry = 0.6; },
  },
};
export const swordList = () => Object.values(SWORDS);
/** 够不够格买（买得起另算） */
export const canBuy = (s, d) => !s.goal || s.goal.have(d) >= s.goal.need;
