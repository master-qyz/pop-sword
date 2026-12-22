// 非交互装饰：天空穹顶（渐变 / 日月 / 星星 / 极光 / 剪影山脉）、云海、浮云、远方小岛、环境粒子、地面光斑、巨月。
// 全部不写入碰撞；粒子与天空都在着色器里跟随相机，CPU 开销接近 0。配置来自关卡 def.sky：
// { low 天底, haze 地平线, mid, top, lay: 剪影类型, layC:[近,中,远,点缀], sun:{az,el,r,c,halo,crescent}, stars, aurora:[c1,c2],
//   sea:{base,shade,puff,light}, clouds:{n,c,c2}, islet: 类型, islets: 数量, motes:{kind,n,c:[...],vel,size,h}, rift: 是否支持开天裂隙 }
import * as THREE from 'three';
import { merge, ico, cyl, cone, lathe, dome, box, sph } from '../render/geo.js';
import { gradientMap, outlineMat, shared } from '../render/toon.js';
import { RNG, TAU, clamp, clamp01, damp, ease, lerp } from '../core/util.js';

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), HIDE = new THREE.Matrix4().makeScale(0, 0, 0);
const col = (h) => new THREE.Color(h), U = (v) => ({ value: v });

// ———————————— 花椰菜云噪声：可平铺的 Worley 高度图，各关共用 ————————————
let billowTex = null;
function billow() {
  if (billowTex) return billowTex;
  const N = 256, data = new Uint8Array(N * N), rng = new RNG(5), oct = [[7, 0.6], [15, 0.28], [31, 0.12]].map(([n, w]) => ({ n, w, p: Float32Array.from({ length: n * n * 2 }, () => rng.next()) }));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let h = 0;
    for (const { n, w, p } of oct) {
      const u = x / N * n, v = y / N * n, iu = Math.floor(u), iv = Math.floor(v); let d = 9;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const k = (((iv + b + n) % n) * n + (iu + a + n) % n) * 2, dx = iu + a + p[k] - u, dy = iv + b + p[k + 1] - v, q = dx * dx + dy * dy; if (q < d) d = q; }
      h += w * Math.sqrt(Math.max(0, 1 - d));
    }
    data[y * N + x] = clamp(h, 0, 1) * 255;
  }
  // 原始高度挤在 0.7~0.95，按累计分布拉开，后面的色阶阈值才有意义
  const cdf = new Float32Array(256); for (const v of data) cdf[v]++; for (let i = 1; i < 256; i++) cdf[i] += cdf[i - 1];
  for (let i = 0; i < data.length; i++) data[i] = cdf[data[i]] / data.length * 255;
  const t = billowTex = new THREE.DataTexture(data, N, N, THREE.RedFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

// ———————————— 天空 ————————————
// 剪影层：sil(方位, 仰角, 层号) 返回 vec2(是否在形内, 明暗/点缀)。az 以 -Z 为 0。
const SIL = {
  // 积云堆
  cloud: `vec2 sil(float az, float e, float k) { float s = 5.0 + k * 3.0, h = -0.105 + k * 0.05 + (0.075 + k * 0.02) * n1(az * (1.7 + k * 0.5) + k * 9.0); float p = 0.0; for (float o = 0.0; o < 2.0; o++) { float x = az * s * (1.0 + o * 1.3) + o * 3.3, i = floor(x); for (float j = -1.0; j < 2.0; j++) { float c = i + j, r = 0.55 + 0.45 * h1(c + k * 31.0 + o * 7.0), d = x - c - 0.5; p = max(p, sqrt(max(0.0, r * r - d * d)) * (0.034 - o * 0.014)); } } h += p; return vec2(aa(e, h), smoothstep(0.012, 0.02, h - e) * (1.0 - smoothstep(0.02, 0.055, h - e - 0.02 * n1(az * 30.0)))); }`,
  // 雪峰
  peak: `vec2 sil(float az, float e, float k) { float h = -1.0, cap = 0.0; for (float o = 0.0; o < 2.0; o++) { float x = az * (2.6 + k * 1.1 + o * 2.2) + k * 5.1 + o * 2.7, i = floor(x); for (float j = -1.0; j < 2.0; j++) { float c = i + j, r = h1(c + k * 17.0 + o * 5.0), t = -0.11 + k * 0.042 + 0.13 * r - o * 0.03, d = abs(x - c - 0.5 - (r - 0.5) * 0.4), y = t - d * (0.12 + 0.05 * r); if (y > h) { h = y; cap = t - 0.035 - 0.012 * abs(fract(x * 7.0) - 0.5); } } } return vec2(aa(e, h), step(cap, e)); }`,
  // 沙丘与金字塔
  dune: `vec2 sil(float az, float e, float k) { float h = -0.1 + k * 0.028 + 0.022 * sin(az * (3.0 + k) + k * 4.0) + 0.012 * sin(az * 7.3 + k * 2.0), f = 0.0; if (k > 0.5) for (float j = 0.0; j < 3.0; j++) { float c = -1.25 + j * 1.02 + k * 0.42 + h1(j + k * 3.0) * 0.3, w = 0.16 + 0.12 * h1(j * 3.0 + k), y = -0.03 + k * 0.012 + w * 0.5 - abs(az - c) * 0.72; if (y > h) { h = y; f = step(c, az); } } return vec2(aa(e, h), f); }`,
  // 巨型蘑菇林
  shroom: `vec2 sil(float az, float e, float k) { float x = az * (3.4 + k * 1.3) + k * 2.7, i = floor(x), a = aa(e, -0.105 + k * 0.03 + 0.018 * n1(az * 14.0 + k)), f = 0.0; for (float j = -1.0; j < 2.0; j++) { float c = i + j, r = h1(c + k * 11.0), d = x - c - 0.5 - (r - 0.5) * 0.5, t = -0.04 + k * 0.03 + 0.1 * r, w = 0.3 + 0.18 * r; a = max(a, step(abs(d), 0.05 + 0.02 * r) * step(e, t)); float u = d / w, y = (e - t) / (0.055 * w * 2.4); float inC = step(0.0, y) * step(u * u + y * y, 1.0); a = max(a, inC); f = max(f, inC * step(length(vec2(fract(u * 2.0 + r) - 0.5, (y - 0.45) * 1.6)), 0.2)); } return vec2(a, f); }`,
  // 尖塔城堡
  spire: `vec2 sil(float az, float e, float k) { float x = az * (5.5 + k * 2.0) + k * 3.3, i = floor(x), a = aa(e, -0.1 + k * 0.03 + 0.012 * step(0.5, fract(az * 26.0))), f = 0.0; for (float j = -1.0; j < 2.0; j++) { float c = i + j, r = h1(c + k * 13.0); if (r < 0.25) continue; float d = abs(x - c - 0.5 - (r - 0.5) * 0.5), t = -0.055 + k * 0.03 + 0.11 * r, w = 0.12 + 0.1 * h1(c * 3.0 + k); a = max(a, step(d, w) * step(e, t)); a = max(a, step(d, (1.0 - (e - t) / 0.055) * w * 1.35) * step(t, e)); f = max(f, step(d, 0.03) * step(abs(e - t + 0.018), 0.006)); } return vec2(a, f); }`,
};
const SKY_FRAG = (lay, o) => /* glsl */`
  varying vec3 vD; uniform vec3 uLow, uHaze, uMid, uTop, uL0, uL1, uL2, uL3, uSunC, uHalo, uA1, uA2, uD0, uD1, uD2; uniform vec4 uSun; uniform vec2 uSunE; uniform float uTime, uStar, uRift, uDawn;
  float h1(float x){ return fract(sin(x * 91.7) * 4375.85); } float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float n1(float x){ float i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f); return mix(h1(i), h1(i + 1.0), f); }
  float aa(float e, float h){ return 1.0 - smoothstep(h - 0.0012, h + 0.0012, e); }
  ${SIL[lay]}
  void main() {
    vec3 d = normalize(vD); float e = d.y, az = atan(d.x, -d.z), D = uDawn;
    vec3 hz = mix(uHaze, uD0, D), c = mix(hz, mix(uMid, uD1, D), smoothstep(-0.06, 0.17, e)); c = mix(c, mix(uTop, uD2, D), smoothstep(0.12, 0.62, e)); c = mix(uLow, c, smoothstep(-0.5, -0.12, e));
    ${o.stars ? `{ vec2 g = vec2(az * 24.0, e * 30.0), i = floor(g), f = fract(g) - 0.5; float r = h2(i); vec2 q = f - (vec2(h2(i + 3.0), h2(i + 7.0)) - 0.5) * 0.6; float s = 0.05 + 0.11 * h2(i + 11.0), tw = 0.65 + 0.35 * sin(uTime * (1.0 + r * 3.0) + r * 50.0); float st = step(abs(q.x) + abs(q.y) + 9.0 * abs(q.x * q.y), s * tw); c = mix(c, vec3(1.0, 0.97, 0.88), st * step(0.62, r) * smoothstep(0.0, 0.12, e) * uStar * (1.0 - D)); }` : ''}
    ${o.aurora ? `for (float k = 0.0; k < 2.0; k++) { float x = az * 2.2 + k * 1.7, w = 0.16 + k * 0.1 + 0.05 * sin(x * 2.0 + uTime * 0.12) + 0.03 * sin(x * 5.3 - uTime * 0.2), v = (e - w) / 0.2; float ray = 0.55 + 0.45 * n1(x * 14.0 + uTime * 0.3); c += mix(uA1, uA2, clamp(v * 1.3, 0.0, 1.0)) * smoothstep(0.0, 0.05, v) * pow(max(0.0, 1.0 - v), 1.6) * ray * 0.55; }` : ''}
    ${o.sun ? `{ float a = acos(clamp(dot(d, uSun.xyz), -1.0, 1.0)), w = 0.0012; vec3 h = uHalo; float ha = 1.0 - D * 0.8; c = mix(c, h, ha * 0.2 * (1.0 - smoothstep(uSun.w * 1.95 - w, uSun.w * 1.95 + w, a)) + ha * 0.26 * (1.0 - smoothstep(uSun.w * 1.42 - w, uSun.w * 1.42 + w, a)));
      float disc = 1.0 - smoothstep(uSun.w - w, uSun.w + w, a); ${o.crescent ? 'vec3 o2 = normalize(uSun.xyz + vec3(uSunE.x, uSunE.y, 0.0)); disc *= smoothstep(uSun.w * 0.86 - w, uSun.w * 0.86 + w, acos(clamp(dot(d, o2), -1.0, 1.0)));' : ''} c = mix(c, uSunC, disc); }` : ''}
    ${o.rift ? `if (uRift > 0.0) { vec2 v = vec2(az, e - uSun.y); float an = atan(v.x, v.y), l = length(v), ry = smoothstep(0.52, 0.56, n1(an * 5.0 + uTime * 0.25) * 0.6 + n1(an * 13.0 - uTime * 0.4) * 0.4); c = mix(c, vec3(1.0, 0.86, 0.5), ry * uRift * 0.55 * smoothstep(1.5, 0.15, l)); float t = clamp((e + 0.12) / 1.1, 0.0, 1.0), x = az + 0.018 * (abs(fract(e * 7.0 + 0.2) - 0.5) - 0.25) + 0.008 * (abs(fract(e * 23.0) - 0.5) - 0.25), w = uRift * (0.02 + 0.32 * t); float a = abs(x); c = mix(c, vec3(1.0, 0.72, 0.28), 0.8 * (1.0 - smoothstep(w * 1.9, w * 1.9 + 0.004, a))); c = mix(c, vec3(1.0, 0.9, 0.55), 1.0 - smoothstep(w * 1.35, w * 1.35 + 0.003, a)); c = mix(c, vec3(1.0, 0.995, 0.93), 1.0 - smoothstep(w, w + 0.003, a)); }` : ''}
    for (float k = 2.0; k > -1.0; k--) { vec2 s = sil(az, e, k); if (s.x <= 0.0) continue; vec3 lc = k > 1.5 ? uL2 : k > 0.5 ? uL1 : uL0; lc = mix(lc, vec3(0.6, 0.34, 0.52) + 0.12 * k, D * 0.75); vec3 l = mix(lc, uL3, s.y * ${lay === 'cloud' ? '0.0' : o.accent ?? '1.0'}); ${lay === 'cloud' ? 'l = mix(lc, mix(uL3, hz, 0.25), s.y * 0.75);' : ''} l = mix(l, hz, smoothstep(0.02 + k * 0.03, -0.12, e) * 0.92); c = mix(c, l, s.x); }
    gl_FragColor = vec4(c, 1.0);
    #include <colorspace_fragment>
  }`;

// ———————————— 云海 ————————————
const SEA_FRAG = /* glsl */`
  varying vec3 vW; uniform sampler2D uN; uniform vec3 uBase, uShade, uPuff, uLight, uHaze, uGold; uniform vec4 uSplit; uniform float uTime, uR, uDawn;
  float st(float e, float x){ float w = fwidth(x) * 0.8 + 0.002; return smoothstep(e - w, e + w, x); }
  float hh(vec2 p){ return texture2D(uN, p * 0.0062 + vec2(uTime * 0.0016, uTime * 0.0007)).r * 0.6 + texture2D(uN, p * 0.0139 - vec2(uTime * 0.0021, 0.0) + 0.37).r * 0.4; }
  void main() {
    vec2 p = vW.xz; vec3 V = vW - cameraPosition; float D = length(V.xz);
    // 被一剑劈开：以 uSplit.x 为中线，向 -Z 越远张得越开
    float gap = 0.0; if (uSplit.y > 0.0) { float z = uSplit.z - p.y, w = uSplit.y * (6.0 + max(z, 0.0) * 0.16) * smoothstep(-40.0, 10.0, z), dx = p.x - uSplit.x; float k = abs(dx) - w - (texture2D(uN, vec2(p.y * 0.012, 0.3)).r - 0.5) * 16.0 * min(1.0, uSplit.y * 2.0); gap = 1.0 - smoothstep(-0.6, 0.6, k); p.x -= sign(dx) * w * 0.8; gap += (1.0 - gap) * 0.55 * (1.0 - smoothstep(0.0, 7.0, k)); }
    float h = hh(p), l = hh(p + vec2(3.2, -3.2));
    vec3 c = uBase; c = mix(c, uShade, st(0.44, h)); c = mix(c, uPuff, st(0.57, h)); c = mix(c, uLight, st(0.035, h - l) * st(0.6, h)); c = mix(c, uLight, st(0.76, h));
    c = mix(c, uShade * 0.86, (1.0 - smoothstep(uR * 0.72, uR * 0.95, length(vW.xz + vec2(-16.0, 12.0)))) * 0.4);
    c = mix(c, uGold, clamp(gap, 0.0, 1.0)); c = mix(c, vec3(1.0, 0.98, 0.86), step(0.999, gap) * st(0.5, hh(p * 1.7)) * 0.6);
    c = mix(c, c * 1.15 + 0.1, uDawn * 0.7 * (1.0 - clamp(gap, 0.0, 1.0))); c = mix(c, uHaze, smoothstep(90.0, 400.0, D) * (1.0 - clamp(gap, 0.0, 1.0) * 0.9));
    gl_FragColor = vec4(c, 1.0);
    #include <colorspace_fragment>
  }`;

/** 远景用的三阶卡通材质：不吃场景雾，自己按距离融进地平线色 */
function farMat(haze, { emissive = 0, k = 0.8, near = 70, far = 330 } = {}) {
  const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap, fog: false, emissive });
  m.onBeforeCompile = (s) => {
    s.uniforms.uHz = haze;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vDs;').replace('#include <project_vertex>', '#include <project_vertex>\nvDs = length(mvPosition.xyz);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vDs; uniform vec3 uHz;').replace('#include <opaque_fragment>', `#include <opaque_fragment>\ngl_FragColor.rgb = mix(gl_FragColor.rgb, uHz, smoothstep(${near.toFixed(1)}, ${far.toFixed(1)}, vDs) * ${k.toFixed(2)});`);
  };
  m.customProgramCacheKey = () => `far${near}-${far}-${k}`;
  return m;
}

// ———————————— 远方小岛 ————————————
const blob = (g, x, y, z) => [{ g: ico(1.0, 1), c: g[0], ct: g[1], p: [x, y, z], s: [1, 0.85, 1], flat: true }, { g: ico(0.65, 1), c: g[0], ct: g[1], p: [x + 0.2, y + 0.8, z], flat: true }, { g: cyl(0.16, 0.24, 1.3, 5), c: 0x7a4526, p: [x, y - 1.1, z] }];
const ISLET = {
  meadow: [0x7ed957, 0xa4e86a, 0xb8754a, 0x8a5540, () => [...blob([0x1c8a48, 0x7be35a], -1.1, 2.1, -0.4), ...blob([0x1c8a48, 0x9df070], 0.9, 1.7, 0.7), { g: cyl(0.6, 0.7, 0.9, 7), c: 0xfff0d0, p: [1.0, 0.7, -1.1], flat: true }, { g: cone(1.0, 1.1, 7), c: 0xe0404a, ct: 0xff8a5e, p: [1.0, 1.65, -1.1], flat: true }]],
  forest: [0x2f9a90, 0x5fd0a8, 0x6a4a9a, 0x3a2a68, () => [{ g: cyl(0.35, 0.55, 2.6, 8), c: 0xb8a0e8, ct: 0xf4e4ff, p: [-0.3, 1.5, 0] }, { g: dome(2.1, 12, 4, 0.5), c: 0xff6ac4, ct: 0xc42f9c, p: [-0.3, 2.6, 0], s: [1, 0.75, 1] }, ...[[-0.3, 4.1, 0.3], [0.9, 3.5, 0.6], [-1.4, 3.5, 0.5]].map((p) => ({ g: ico(0.32, 0), c: 0xffeaff, p })), { g: cyl(0.14, 0.2, 1.1, 6), c: 0x4a8fe0, p: [1.7, 0.7, 0.8] }, { g: dome(0.8, 9, 3, 0.5), c: 0x3fe0e8, ct: 0xc8ffff, p: [1.7, 1.15, 0.8] }]],
  desert: [0xf5b060, 0xffd08a, 0xc8683a, 0x9a4a3a, () => [{ g: cone(1.9, 2.2, 4), c: 0xe08a4a, ct: 0xffe0a8, p: [-0.5, 1.2, -0.3], r: [0, 0.5, 0], flat: true }, { g: cone(0.55, 0.64, 4), c: 0xffb01e, ct: 0xfff0a0, p: [-0.5, 2.05, -0.3], r: [0, 0.5, 0], flat: true }, ...[[1.6, 0.9], [2.2, 0.0]].flatMap(([x, z]) => [{ g: cyl(0.2, 0.24, 2.2, 7), c: 0xe89a5e, ct: 0xffe2b8, p: [x, 1.2, z] }, { g: box(0.6, 0.24, 0.6), c: 0x1fae9f, p: [x, 2.35, z] }])]],
  ice: [0xe4f0ff, 0xffffff, 0x7a9ae8, 0x5a6ac8, () => [{ g: cyl(0.62, 0.4, 3.0, 4), c: 0x7484c4, ct: 0xc4d2ff, p: [0, 1.6, 0], s: [1, 1, 0.34], r: [0, 0, 0.1], flat: true }, { g: box(2.0, 0.32, 0.5), c: 0x9fb0ea, p: [-0.16, 3.2, 0], r: [0, 0, 0.1] }, { g: cyl(0.15, 0.17, 1.0, 6), c: 0x4a4a8a, p: [-0.22, 3.85, 0], r: [0, 0, 0.1] }, { g: ico(0.28, 0), c: 0xff8ac8, p: [-0.28, 4.5, 0] }, ...[[1.6, 0.7, 1], [-1.6, -0.6, 0.8]].flatMap(([x, z, k]) => [{ g: cone(0.8 * k, 1.5 * k, 7), c: 0x1f5f8a, ct: 0x8fd0e0, p: [x, 0.9 * k, z], flat: true }, { g: cone(0.5 * k, 0.9 * k, 7), c: 0xffffff, p: [x, 1.5 * k, z], flat: true }])]],
  castle: [0x5a4890, 0x8a74c4, 0x3a2a68, 0x24184a, () => [[-0.6, -0.3, 0.9, 3.2], [1.2, 0.5, 0.6, 2.2], [-1.7, 0.8, 0.5, 1.5]].flatMap(([x, z, r, h]) => [{ g: cyl(r, r * 1.15, h, 8), c: 0x4a3a80, ct: 0x9484d0, p: [x, h / 2, z], flat: true }, { g: cone(r * 1.35, r * 2.3, 8), c: 0x9a1c4a, ct: 0xff5a6e, p: [x, h + r * 1.1, z], flat: true }, { g: box(r * 0.45, r * 0.7, 0.1), c: 0xffc83a, p: [x, h * 0.65, z + r * 1.05] }])],
};
function isletGeo(kind) {
  const [t, t2, a, b, feat] = ISLET[kind];
  return merge([{ g: lathe([[0, -5.4], [0.7, -4.2], [1.3, -2.6], [2.3, -1.4], [2.7, -0.5], [3.0, -0.35]], 9), c: b, ct: a, flat: true }, { g: cyl(3.05, 3.12, 0.55, 11), c: t, ct: t2, p: [0, -0.12, 0], flat: true }, ...feat()]);
}

// ———————————— 装饰总管 ————————————
export class Decor {
  constructor(w, def) {
    const G = this.G = w.G, sky = this.sky = def.sky ?? {}; this.w = w; this.def = def; this.t = 0; this.group = w.group;
    const rng = this.rng = new RNG((def.seed ?? 1) * 97 + 5), k = def.look, haze = this.haze = U(col(sky.haze ?? k.sky));
    this.uDawn = U(0); this.uRift = U(0); this.uSplit = U(new THREE.Vector4(0, 0, 0, 0)); this.split = null;
    // —— 天空穹顶：只取相机朝向，永远不会穿帮 ——
    const sun = sky.sun, lay = sky.lay ?? 'cloud', lc = sky.layC ?? [0xffffff, 0xeaf8ff, 0xd8f2ff, 0xffffff], o = { stars: sky.stars > 0, aurora: !!sky.aurora, sun: !!sun, crescent: !!sun?.crescent, rift: !!sky.rift, accent: sky.accent };
    const dir = sun ? new THREE.Vector3(Math.sin(sun.az) * Math.cos(sun.el), Math.sin(sun.el), -Math.cos(sun.az) * Math.cos(sun.el)) : new THREE.Vector3(0, 1, 0), dn = sky.dawn ?? [0xffe2a8, 0xffb0a0, 0x7ab8f8];
    const sm = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: {
        uLow: U(col(sky.low ?? sky.haze ?? k.sky)), uHaze: haze, uMid: U(col(sky.mid ?? k.sky)), uTop: U(col(sky.top ?? k.sky)), uL0: U(col(lc[0])), uL1: U(col(lc[1])), uL2: U(col(lc[2])), uL3: U(col(lc[3])),
        uSun: U(new THREE.Vector4(dir.x, dir.y, dir.z, sun?.r ?? 0.1)), uSunE: U(new THREE.Vector2(...(sun?.crescent ?? [0, 0]))), uSunC: U(col(sun?.c ?? 0xffffff)), uHalo: U(col(sun?.halo ?? 0xffffff)), uA1: U(col(sky.aurora?.[0] ?? 0)), uA2: U(col(sky.aurora?.[1] ?? 0)),
        uD0: U(col(dn[0])), uD1: U(col(dn[1])), uD2: U(col(dn[2])), uTime: shared.uTime, uStar: U(sky.stars ?? 0), uRift: this.uRift, uDawn: this.uDawn,
      },
      vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = vec4(p.xy, p.w * 0.99999, p.w); }',
      fragmentShader: SKY_FRAG(lay, o),
    });
    const dome0 = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 24), sm); dome0.frustumCulled = false; dome0.renderOrder = 6; this.group.add(dome0);
    // —— 云海 ——
    const s = sky.sea ?? {};
    this.seaMat = new THREE.ShaderMaterial({
      uniforms: { uN: U(billow()), uBase: U(col(s.base ?? 0x8fdcff)), uShade: U(col(s.shade ?? 0xb8ecff)), uPuff: U(col(s.puff ?? 0xe4f8ff)), uLight: U(col(s.light ?? 0xffffff)), uGold: U(col(0xffd24a)), uHaze: haze, uSplit: this.uSplit, uTime: shared.uTime, uR: U(w.R), uDawn: this.uDawn },
      vertexShader: 'varying vec3 vW; void main(){ vec4 p = modelMatrix * vec4(position, 1.0); vW = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }', fragmentShader: SEA_FRAG,
    });
    const sea = new THREE.Mesh(new THREE.CircleGeometry(620, 40).rotateX(-Math.PI / 2), this.seaMat); sea.position.y = -44; sea.frustumCulled = false; sea.renderOrder = 5; this.group.add(sea);
    this.buildClouds(sky.clouds ?? {}, rng); this.buildIslets(sky.islet ?? 'meadow', sky.islets ?? 9, rng, k); this.buildRim(def, rng);
    if (sky.motes) for (const m of [].concat(sky.motes)) this.buildMotes(m, rng);
    this.glows = []; this.glowMesh = null;
  }

  /** 岛外漂浮的卡通云团 */
  buildClouds({ n = 22, c = 0xc8e8ff, c2 = 0xffffff, emissive = 0x303840 }, rng) {
    const puffs = [[0, 0, 0, 1.25], [1.25, -0.1, 0.15, 0.95], [-1.3, -0.12, 0, 0.9], [0.55, 0.45, -0.25, 0.85], [-0.55, 0.35, 0.3, 0.8], [2.1, -0.3, 0, 0.55], [-2.05, -0.3, 0.1, 0.5]];
    const geo = merge(puffs.map(([x, y, z, r]) => ({ g: ico(r, 1), c, ct: c2, p: [x, y, z], s: [1, 0.72, 0.9] })));
    const m = this.clouds = new THREE.InstancedMesh(geo, farMat(this.haze, { emissive, k: 0.75, near: 90, far: 360 }), n); m.frustumCulled = false; this.group.add(m);
    const R = this.w.R; this.cl = [];
    for (let i = 0; i < n; i++) {
      // 前 60% 环绕岛沿下方（战斗视角可见），其余在远方海平线（低角度可见）
      const near = i < n * 0.6, a = near ? i / (n * 0.6) * TAU + rng.range(-0.2, 0.2) : Math.PI + (i / n - 0.8) * 5.5 + rng.range(-0.2, 0.2);
      this.cl.push({ a, r: near ? R + rng.range(10, 46) : R + rng.range(90, 230), y: near ? rng.range(-26, -9) : rng.range(-16, 9), s: near ? rng.range(3, 6.5) : rng.range(7, 13), v: rng.range(0.002, 0.007) * (near ? 1 : 0.4), rot: rng.range(-0.4, 0.4), dx: 0 });
    }
  }
  /** 远方小岛：近处几座碎岛点缀岛沿，远处的撑起地平线 */
  buildIslets(kind, n, rng, look) {
    const geo = isletGeo(kind), m = this.islets = new THREE.InstancedMesh(geo, farMat(this.haze, { k: 0.78, near: 80, far: 380 }), n), o = new THREE.InstancedMesh(geo, outlineMat({ color: look.ink ?? 0x1d1238, width: 0.8 }), n); o.instanceMatrix = m.instanceMatrix;
    const R = this.w.R, near = Math.ceil(n * 0.45);
    for (let i = 0; i < n; i++) {
      const f = i >= near, j = i - near, a = f ? Math.PI + ((j + 0.5) / (n - near) - 0.5) * 2.5 + (j % 2 ? 0.1 : -0.12) : i / near * TAU + rng.range(-0.3, 0.3) + 0.5, r = f ? R + 60 + rng.range(20, 150) : R + rng.range(15, 30), s = f ? rng.range(4, 8.5) : rng.range(1.2, 2.4), y = f ? rng.range(-16, 4) - (Math.abs(a - Math.PI) < 0.25 ? 14 : 0) : rng.range(-17, -7);
      m.setMatrixAt(i, M.compose(P.set(Math.sin(a) * r, y, Math.cos(a) * r), Q.setFromAxisAngle(UP, rng.range(-0.6, 0.6)), S.setScalar(s)));
    }
    for (const q of [m, o]) { q.frustumCulled = false; this.group.add(q); }
  }
  /** 岛沿垂挂的岩块与草团，打破边缘直线 */
  buildRim(def, rng) {
    const g = def.ground, geo = merge([{ g: ico(1, 0), c: g.side2 ?? g.side, ct: g.side, flat: true }, { g: ico(0.75, 0), c: g.side2 ?? g.side, ct: g.side, p: [0.9, -0.4, 0.1], flat: true }, { g: ico(0.86, 0), c: g.edge ?? g.top2, ct: g.rim ?? g.top3 ?? g.top, p: [0.05, 0.62, 0], s: [1.1, 0.5, 1.1], flat: true }]), n = 54, m = new THREE.InstancedMesh(geo, new THREE.MeshToonMaterial({ vertexColors: true, gradientMap, fog: false }), n), o = new THREE.InstancedMesh(geo, outlineMat(), n); o.instanceMatrix = m.instanceMatrix;
    for (let i = 0; i < n; i++) { const a = i / n * TAU + rng.range(-0.05, 0.05), r = this.w.edge(a) + 1.3, s = rng.range(0.7, 1.9); m.setMatrixAt(i, M.compose(P.set(Math.sin(a) * r, -0.62 * s - rng.range(0, 0.35), Math.cos(a) * r), Q.setFromAxisAngle(UP, rng.range(0, TAU)), S.setScalar(s))); }
    for (const q of [m, o]) { q.frustumCulled = false; this.group.add(q); }
  }

  /** 环境粒子。m: { kind:'petal'|'glow'|'streak'|'snow'|'ember', n, c:[c1,c2], vel:[x,y,z], size, h 高度范围, sway } */
  buildMotes(m, rng) {
    const n = m.n ?? 260, g = new THREE.InstancedBufferGeometry(), sd = new Float32Array(n * 4), cc = new Float32Array(n * 3);
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    for (let i = 0; i < n; i++) { sd.set([rng.next(), rng.next(), rng.next(), rng.next()], i * 4); col(rng.pick(m.c)).toArray(cc, i * 3); }
    g.setAttribute('aS', new THREE.InstancedBufferAttribute(sd, 4)); g.setAttribute('aC', new THREE.InstancedBufferAttribute(cc, 3)); g.instanceCount = n;
    const add = m.kind === 'glow' || m.kind === 'ember', frag = {
      petal: 'p = mat2(c,-s,s,c) * p; float a = step(length(vec2(p.x * 1.9, p.y)), 0.9) * step(p.y, 0.72 + abs(p.x) * 1.2); vec3 k = mix(vC, vec3(1.0), step(0.1, p.y) * 0.35);',
      glow: 'float r = length(p), a = step(r, 0.34) + 0.32 * step(r, 0.62) + 0.14 * step(r, 1.0); a = min(a, 1.0) * (0.55 + 0.45 * sin(vR * 60.0 + uTime * 2.2)); vec3 k = mix(vC, vec3(1.0), step(r, 0.24) * 0.7);',
      streak: 'float a = step(length(vec2(p.x, p.y)), 1.0) * 0.55; vec3 k = vC;',
      snow: 'float r = length(p), a = step(r, 0.62) + 0.25 * step(r, 1.0); a = min(a, 1.0); vec3 k = vC;',
      ember: 'p = mat2(c,-s,s,c) * p; float r = abs(p.x) + abs(p.y), a = step(r, 0.5) + 0.3 * step(r, 1.0); a = min(a, 1.0) * (0.6 + 0.4 * sin(vR * 60.0 + uTime * 9.0)); vec3 k = mix(vC, vec3(1.0, 0.95, 0.7), step(r, 0.26));',
    }[m.kind];
    const v = m.vel ?? [0, 0, 0], st = m.kind === 'streak';
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uTime: shared.uTime, uF: U(new THREE.Vector3()), uK: U(1), uV: U(new THREE.Vector3(...v)), uB: U(new THREE.Vector3(104, m.h ?? 18, 104)) },
      vertexShader: `attribute vec4 aS; attribute vec3 aC; uniform vec3 uF, uV, uB; uniform float uTime, uK; varying vec2 vP; varying vec3 vC; varying float vR;
        void main(){ vP = position.xy; vC = aC; vR = aS.w; float t = uTime * (0.65 + 0.7 * aS.w);
          vec3 b = uB, w = aS.xyz * b + uV * t; w.xz += ${(m.sway ?? 1).toFixed(2)} * vec2(sin(uTime * 0.9 + aS.w * 40.0), cos(uTime * 0.7 + aS.x * 40.0)); w.y += ${((m.sway ?? 1) * 0.5).toFixed(2)} * sin(uTime * 1.3 + aS.z * 40.0);
          vec3 q = mod(w - uF + b * 0.5, b) - b * 0.5; w = q + uF;
          float f = smoothstep(0.5, 0.42, abs(q.x) / b.x) * smoothstep(0.5, 0.42, abs(q.z) / b.z) * smoothstep(0.5, 0.36, abs(q.y) / b.y);
          vec4 mv = viewMatrix * vec4(w, 1.0); f *= smoothstep(5.0, 12.0, -mv.z) * step(0.05, w.y);
          mv.xy += position.xy * ${(m.size ?? 0.2).toFixed(3)} * (0.6 + 0.8 * aS.x) * f * uK ${st ? '* vec2(9.0, 0.35)' : ''}; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec2 vP; varying vec3 vC; varying float vR; uniform float uTime;
        void main(){ vec2 p = vP; float s = sin(vR * 40.0 + uTime * 1.7), c = cos(vR * 40.0 + uTime * 1.7); ${frag} if (a < 0.02) discard; gl_FragColor = vec4(k, 1.0);
          #include <colorspace_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb * a, a * ${add ? '0.25' : '1.0'}); }`,
    });
    const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 15; this.group.add(mesh); (this.motes ??= []).push(mat);
  }

  // —— 地面光斑：蘑菇荧光、火盆暖光。随道具一起熄灭 / 复燃 ——
  glow(x, z, r, c) { this.glows.push({ x, z, r, c: col(c) }); return this.glows.length - 1; }
  glowOff(i) { if (this.glowMesh) { this.glowMesh.setMatrixAt(i, HIDE); this.glowMesh.instanceMatrix.needsUpdate = true; } }
  glowOn(i) { const g = this.glows[i]; if (this.glowMesh) { this.glowMesh.setMatrixAt(i, M.makeScale(g.r, 1, g.r).setPosition(g.x, 0.045, g.z)); this.glowMesh.instanceMatrix.needsUpdate = true; } }
  finish() {
    const n = this.glows.length; this.updateClouds(0);
    if (!n) return;
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uTime: shared.uTime, uA: U(this.sky.glowA ?? 1) },
      vertexShader: 'varying vec2 vP; varying vec3 vC; varying float vH; void main(){ vP = position.xz; vC = instanceColor; vH = instanceMatrix[3].x * 1.7 + instanceMatrix[3].z; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 vP; varying vec3 vC; varying float vH; uniform float uTime, uA;
        void main(){ float r = length(vP) * (1.0 + 0.035 * sin(uTime * 2.4 + vH)), a = 0.15 * step(r, 0.96) + 0.16 * step(r, 0.68) + 0.2 * step(r, 0.42); if (a < 0.01) discard; gl_FragColor = vec4(vC, 1.0);
          #include <colorspace_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb * a * uA, a * 0.45 * uA); }`,
    });
    const m = this.glowMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), mat, n); m.frustumCulled = false; m.renderOrder = 2;
    this.glows.forEach((g, i) => { m.setColorAt(i, g.c); }); this.group.add(m); this.glows.forEach((g, i) => this.glowOn(i));
  }

  updateClouds(dt) {
    const m = this.clouds, sp = this.split;
    this.cl.forEach((c, i) => {
      c.a += c.v * dt; let x = Math.sin(c.a) * c.r, z = Math.cos(c.a) * c.r;
      if (sp && z < sp.z) { const d = x - sp.x, w = 26 + (sp.z - z) * 0.2; if (Math.abs(d) < w) c.dx = damp(c.dx, (d < 0 ? -1 : 1) * (w - Math.abs(d)), 1.6, dt); } // 被剑气推开
      m.setMatrixAt(i, M.compose(P.set(x + c.dx, c.y + Math.sin(this.t * 0.5 + i) * 0.5, z), Q.setFromAxisAngle(UP, c.rot), S.setScalar(c.s)));
    });
    m.instanceMatrix.needsUpdate = true;
  }
  /** 终结斩落下：云海与浮云沿剑势裂开 */
  onFinisher(phase, fin) { if (phase === 'impact') this.split = { x: fin.to.x, z: fin.to.z, t: 0, k: this.sky.rift ? 1.5 : 0.7 }; }

  update(dt) {
    this.t += dt; this.updateClouds(dt);
    if (this.split) { const s = this.split; s.t += dt; this.uSplit.value.set(s.x, s.k * ease.outCubic(clamp01(s.t / 1.6)), s.z, 0); }
    if (this.motes) { const v = this.G.view, k = clamp(v.dist / 34, 0.8, 1.7); for (const m of this.motes) { const u = m.uniforms; u.uK.value = k; u.uF.value.set(v.focus.x, u.uB.value.y * 0.5, v.focus.z); } }
  }
  addMoon(o) { return (this.moon = new Moon(this, o)); }
  dispose() { this.moon = null; }
}

// ———————————— 巨月（魔王天城）————————————
// 两个半球 + 奶酪切面，锁定在相机方位上（不随走动产生视差），并被天边城堡剪影正确遮挡。
const MOON_VERT = 'varying vec3 vN, vV, vNw; varying vec2 vP; void main(){ vN = normal; vP = uv; vNw = normalize(mat3(modelMatrix) * normal); vec4 p = modelMatrix * vec4(position, 1.0); vV = p.xyz; gl_Position = projectionMatrix * viewMatrix * vec4(p.xyz + cameraPosition, 1.0); }';
const MOON_HEAD = /* glsl */`
  varying vec3 vN, vV, vNw; varying vec2 vP; uniform float uFace, uGlow, uTime, uSeam, uSide; uniform vec3 uHz;
  float h1(float x){ return fract(sin(x * 91.7) * 4375.85); } float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float n1(float x){ float i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f); return mix(h1(i), h1(i + 1.0), f); }
  float aa(float e, float h){ return 1.0 - smoothstep(h - 0.0012, h + 0.0012, e); }
  float in01(float e, float x){ float w = fwidth(x) * 0.8 + 1e-4; return 1.0 - smoothstep(e - w, e + w, x); }
  ${SIL.spire}
  void hide(){ vec3 d = normalize(vV); float e = d.y, az = atan(d.x, -d.z); for (float k = 0.0; k < 3.0; k++) if (sil(az, e, k).x > 0.5) discard; }
  vec3 mist(vec3 c){ return mix(c, uHz, smoothstep(0.045, -0.04, normalize(vV).y)); }`;
export class Moon {
  /** o: { az 方位, el 仰角, dist, r 半径 } */
  constructor(D, { az = 0, el = 0.16, dist = 430, r = 96 } = {}) {
    this.D = D; this.t = 0; this.r = r;
    const g = this.group = new THREE.Group(); g.position.set(Math.sin(az) * Math.cos(el) * dist, Math.sin(el) * dist, -Math.cos(az) * Math.cos(el) * dist); D.group.add(g);
    this.u = { uFace: U(0), uGlow: U(0), uTime: shared.uTime, uSeam: U(0), uSide: U(1), uHz: D.haze };
    const skin = new THREE.ShaderMaterial({
      uniforms: this.u, vertexShader: MOON_VERT, fragmentShader: MOON_HEAD + /* glsl */`
      vec2 crater(vec3 n, vec3 c, float r){ c = normalize(c); float d = distance(n, c); return vec2(in01(r, d), in01(r * 0.82, distance(n, normalize(c + vec3(0.1, -0.14, 0.0) * r * 1.6)))); }
      void main() { hide(); vec3 n = normalize(vN);
        vec3 a = vec3(1.0, 0.93, 0.66), b = vec3(0.97, 0.76, 0.42), ink = vec3(0.012, 0.006, 0.04), c = a;
        // 大块阴影 + 陨石坑（深底 + 偏移亮圈）
        float m = sin(n.x * 4.1 + 1.3) * sin(n.y * 3.7 - 0.6) + 0.5 * sin(n.x * 7.7 - n.y * 5.0); c = mix(c, mix(a, b, 0.28), in01(-0.35, m));
        vec4 cs[9]; cs[0] = vec4(-0.62, 0.52, 0.6, 0.26); cs[1] = vec4(0.58, 0.58, 0.6, 0.18); cs[2] = vec4(0.75, -0.42, 0.5, 0.25); cs[3] = vec4(-0.55, -0.62, 0.55, 0.2); cs[4] = vec4(0.12, 0.72, 0.68, 0.13); cs[5] = vec4(0.18, -0.72, 0.65, 0.16); cs[6] = vec4(-0.86, 0.05, 0.5, 0.15); cs[7] = vec4(0.88, 0.16, 0.45, 0.13); cs[8] = vec4(-0.16, -0.86, 0.45, 0.09);
        for (int i = 0; i < 9; i++) { vec2 k = crater(n, cs[i].xyz, cs[i].w); c = mix(c, mix(b, vec3(0.86, 0.55, 0.3), 0.35), k.x); c = mix(c, mix(a, b, 0.62), k.y * k.x); }
        // 睡脸 → 惊醒
        vec2 p = n.xy; float f = 0.0, bl = 0.0, wh = 0.0;
        for (float s = -1.0; s < 2.0; s += 2.0) { vec2 e = p - vec2(s * 0.3, 0.06);
          float sleep = in01(0.024, abs(length(e) - 0.115)) * step(e.y, 0.0), wake = in01(1.0, length(e / vec2(0.085, 0.125))), hl = in01(0.034, length(e - vec2(0.028, 0.05)));
          f = max(f, mix(sleep, wake, uFace)); wh = max(wh, hl * uFace); bl = max(bl, in01(1.0, length((p - vec2(s * 0.5, -0.12)) / vec2(0.1, 0.06)))); }
        vec2 mp = p - vec2(0.0, -0.17); float smile = in01(0.02, abs(length(mp) - 0.07)) * step(mp.y, 0.0), oh = in01(1.0, length((mp + vec2(0.0, 0.03)) / vec2(0.062, 0.088)));
        f = max(f, mix(smile, oh, uFace)); c = mix(c, vec3(1.0, 0.45, 0.4), bl * 0.55 * step(0.0, n.z)); c = mix(c, vec3(0.1, 0.03, 0.12), f * step(0.0, n.z)); c = mix(c, vec3(1.0), wh * step(0.0, n.z));
        // 三阶明暗 + 粗描边
        float l = dot(normalize(vNw), normalize(vec3(-0.5, 0.55, 0.75))); c *= mix(vec3(0.72, 0.5, 0.62), vec3(1.0), smoothstep(-0.02, 0.0, l - 0.05)); c *= mix(vec3(0.88, 0.76, 0.8), vec3(1.0), smoothstep(-0.02, 0.0, l - 0.38));
        float rim = abs(dot(normalize(vNw), normalize(vV))); c = mix(ink, c, smoothstep(0.15, 0.165, rim));
        // 剑痕：先是一道金线，再裂开
        c = mix(c, vec3(1.0, 0.86, 0.35), uSeam * in01(0.03, abs(n.x))); c = mix(c, vec3(1.0, 1.0, 0.92), uSeam * in01(0.014, abs(n.x)));
        gl_FragColor = vec4(mist(c), 1.0);
        #include <colorspace_fragment>
      }` });
    const face = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: this.u, vertexShader: MOON_VERT, fragmentShader: MOON_HEAD + /* glsl */`
      void main() { hide(); vec2 p = vP * 2.0 - 1.0; float r = length(p); vec3 y1 = vec3(1.0, 0.71, 0.09), y2 = vec3(1.0, 0.5, 0.03), c = y1;
        c = mix(c, vec3(1.0, 0.84, 0.3), in01(0.62, r + 0.05 * sin(atan(p.x, p.y) * 7.0)));
        // 奶酪孔：深色内壁 + 底部亮边（固定宽度抗锯齿，避免格子边界出噪点）
        #define IN(R, d) (1.0 - smoothstep(R - 0.02, R + 0.02, d))
        for (float q = 0.0; q < 2.0; q++) { vec2 g = p * (2.3 + q * 2.5) + q * 3.7, i = floor(g); for (float a = -1.0; a < 2.0; a++) for (float b = -1.0; b < 2.0; b++) { vec2 k = i + vec2(a, b); float s = h2(k + q * 9.0); if (s < 0.35) continue; vec2 o = k + 0.5 + (vec2(h2(k + 2.0), h2(k + 5.0)) - 0.5) * 0.5; float R = 0.2 + 0.2 * s, d = distance(g, o); if (length((o - q * 3.7) / (2.3 + q * 2.5)) + R / (2.3 + q * 2.5) > 0.86) continue; c = mix(c, vec3(0.86, 0.32, 0.02), IN(R, d)); c = mix(c, y2, IN(R, d) * IN(R * 0.95, distance(g, o + vec2(0.05, -0.1)))); } }
        c = mix(c, vec3(1.0, 0.93, 0.62), in01(-0.885, -r)); c = mix(c, vec3(0.93, 0.6, 0.22), in01(-0.93, -r));
        c = mix(c, vec3(1.0, 0.95, 0.7), uGlow * (0.5 + 0.4 * in01(0.7, r))); c = mix(c, vec3(0.012, 0.006, 0.04), in01(-0.972, -r));
        gl_FragColor = vec4(mist(c), 1.0);
        #include <colorspace_fragment>
      }` });
    const half = new THREE.SphereGeometry(r, 40, 40, 0, Math.PI), disc = new THREE.CircleGeometry(r, 64);
    this.halves = [1, -1].map((s) => { const h = new THREE.Group(); h.add(new THREE.Mesh(half.clone().rotateY(s * Math.PI / 2), skin), new THREE.Mesh(disc.clone().rotateY(-s * Math.PI / 2), face)); h.children.forEach((m) => { m.frustumCulled = false; m.renderOrder = 7; }); h.children[1].visible = false; g.add(h); return h; });
    // 裂缝漏下的光柱（加色大面片）
    this.ray = U(0);
    const beam = this.beam = new THREE.Mesh(new THREE.PlaneGeometry(2, 1), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uA: this.ray, uTime: shared.uTime },
      vertexShader: 'varying vec2 vP; void main(){ vP = uv; vec4 p = modelMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * viewMatrix * vec4(p.xyz + vec3(cameraPosition.x, 0.0, cameraPosition.z), 1.0); }',
      fragmentShader: `varying vec2 vP; uniform float uA, uTime; float h(float x){ return fract(sin(x * 91.7) * 4375.85); }
        void main(){ float y = 1.0 - vP.y, x = (vP.x - 0.5) / (0.06 + 0.5 * y), a = 0.0; for (float i = 0.0; i < 7.0; i++) { float c = -0.86 + i * 0.287 + 0.05 * sin(uTime * 0.5 + i * 2.0), w = 0.035 + 0.06 * h(i + 1.0); a += smoothstep(w, w * 0.8, abs(x - c)) * (0.12 + 0.12 * h(i + 4.0)); }
          gl_FragColor = vec4(vec3(1.0, 0.8, 0.4) * a * uA * smoothstep(1.0, 0.5, y) * smoothstep(0.0, 0.08, y), 1.0); }`,
    })); beam.scale.set(170, 190, 1); beam.position.set(0, 62, -170); beam.frustumCulled = false; beam.renderOrder = 14; beam.visible = false; D.group.add(beam);
  }
  /** k: 0 完整 → 1 完全错开；seam: 金色剑痕亮度 */
  open(k, seam = 1) {
    const R = this.r, u = this.u; u.uSeam.value = seam; const e = ease.outCubic(clamp01(k)), f = ease.inOutCubic(clamp01(k));
    this.halves.forEach((h, i) => { const s = i ? -1 : 1; h.children[1].visible = k > 0; h.position.set(s * R * (0.1 * e + 0.62 * f), (i ? 0.1 : -0.2) * R * f, 0); h.rotation.set(0, s * (0.12 * e + 0.62 * f), -s * (0.05 * e + 0.2 * f)); });
    u.uGlow.value = clamp01(1.1 - k * 1.6);
  }
  set face(v) { this.u.uFace.value = v; }
  get face() { return this.u.uFace.value; }
  set rays(v) { this.ray.value = v; this.beam.visible = v > 0.01; }
}
