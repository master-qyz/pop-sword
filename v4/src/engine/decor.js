// 花草石子、岛沿垂下来的根须藤蔓冰挂。小样子先各造一份，再按格子撒，整座岛拼成一个几何体，一次画完。
// 只长在格子的四角和岛沿，个头不过膝盖，跟怪、标记都不抢。
import * as THREE from 'three';
import { gfxUniforms } from './light.js';
import { merge, sph, cyl, cone, ico, cap, dome } from './geo.js';
import { RNG } from './util.js';
import { C } from './terrain.js';
import { cast } from '../cast.js';
const W = 0xffffff, TAU = Math.PI * 2, ring = (n, f, o = 0) => Array.from({ length: n }, (_, i) => f(Math.sin(i / n * TAU + o), Math.cos(i / n * TAU + o), i / n * TAU + o, i)).flat();
/** 一片叶子：两个三角，中间折一道 */
const blade = (w, l, up = 0.4) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, w, up * 0.6 * l, l * 0.5, 0, up * l, l, 0, 0, 0, 0, up * l, l, -w, up * 0.6 * l, l * 0.5]), 3)); g.computeVertexNormals(); return g; };
const shroom = (h, r, c, ct, x = 0, z = 0, k = 'jelly', emi) => [{ g: cyl(r * 0.26, r * 0.36, h, 7), c: 0xd8c8e0, ct: 0xfff4ea, m: 'bone', p: [x, h / 2, z] }, { g: dome(r, 12, 5, 0.52), c, ct, m: emi ? { k: 'jelly', emi } : k, p: [x, h * 0.86, z], s: [1, 0.78, 1] }];
const stem = (h, x = 0, z = 0, c = 0x4c9a3a) => ({ g: cyl(0.012, 0.02, h, 4), c, ct: 0x7cc050, m: 'leaf', p: [x, h / 2, z] });
/** 小样子。写白色的部位会乘上撒的时候给的颜色 */
const PROTO = {
  // 下面这些是 Blender 里建的
  acorn: () => cast('deco_autumn.acorn', {  }),
  bells: () => cast('deco_meadow.bells', { sc: 1.4 }),
  berry: () => cast('deco_snow.berry', {  }),
  bulb: () => cast('deco_shroom.bulb', { map: { glow: { k: 'jelly', emi: 0.55 } } }),
  bush: () => cast('deco_autumn.bush', {  }),
  cactus: () => cast('deco_desert.cactus', {  }),
  chips: () => cast('deco_ruins.chips', {  }),
  clover: () => cast('deco_meadow.clover', { sc: 1.15, dim: 0.7 }),
  crystal: () => cast('deco_snow.crystal', {  }),
  daisy: () => cast('deco_meadow.daisy', { sc: 1.45 }),
  dry: () => cast('deco_desert.dry', {  }),
  fern: () => cast('deco_shroom.fern', {  }),
  glow1: () => cast('deco_shroom.glow1', { map: { jelly: { k: 'jelly', emi: 0.42 }, glow: { k: 'glow', emi: 0.8 } } }),
  glow2: () => cast('deco_shroom.glow2', { map: { jelly: { k: 'jelly', emi: 0.3 }, glow: { k: 'glow', emi: 0.8 } } }),
  ivy: () => cast('deco_ruins.ivy', {  }),
  leaves: () => cast('deco_autumn.leaves', {  }),
  mound: () => cast('deco_snow.mound', {  }),
  pebble: () => cast('deco_meadow.pebble', { sc: 1.1 }),
  pine: () => cast('deco_snow.pine', {  }),
  redcap: () => cast('deco_autumn.redcap', {  }),
  reed: () => cast('deco_meadow.reed', { sc: 1.35, dim: 0.86 }),
  rosette: () => cast('deco_desert.rosette', {  }),
  shell: () => cast('deco_desert.shell', {  }),
  stump: () => cast('deco_ruins.stump', {  }),
  tile: () => cast('deco_ruins.tile', {  }),
};
/** 每种地表撒什么：[样子, 分量, 可选颜色]。前一组撒在格子角上，edge 那组贴着岛沿 */
const FLORA = {
  meadow: { n: 0.95, list: [['daisy', 5, [0xffffff, 0xffc8e0, 0xfff0a0, 0xe0d0ff]], ['bells', 3, [0x98a8ff, 0xd0a0ff, 0xffa8c8]], ['clover', 4], ['pebble', 2], ['reed', 3]], hang: ['vine', 'root'], vine: [0x4f9a3c, 0x9cd45c] },
  autumn: { n: 1.0, list: [['acorn', 1.8], ['leaves', 7], ['redcap', 2.4], ['bush', 2], ['pebble', 1.5], ['reed', 1.5, [0xffffff]]], hang: ['vine', 'root'], vine: [0xb0502c, 0xf0a848] },
  snow: { n: 0.7, list: [['mound', 5], ['crystal', 2.2], ['pine', 2.2], ['berry', 2], ['pebble', 1.4]], hang: ['ice', 'ice', 'root'], vine: [0x6fa8d8, 0xe4f8ff] },
  desert: { n: 0.62, list: [['pebble', 3], ['cactus', 2.2], ['rosette', 2.4], ['dry', 3], ['shell', 1.6]], hang: ['root', 'root', 'vine'], vine: [0x9a7a40, 0xd8c070] },
  shroom: { n: 1.0, list: [['bulb', 1.8], ['glow1', 3.4], ['glow2', 2.6], ['fern', 4], ['pebble', 1.4]], hang: ['vine', 'vine', 'root', 'lamp'], vine: [0x2a7a80, 0x68d8c0] },
  ruins: { n: 0.85, list: [['tile', 2.2], ['chips', 3.4], ['stump', 1.2], ['ivy', 4], ['daisy', 1.6, [0xffffff, 0xfff0a0]], ['clover', 2]], hang: ['vine', 'vine', 'root'], vine: [0x4c8a40, 0xa0d068] },
};
const made = new Map(), proto = (k) => { let g = made.get(k); if (!g) { g = PROTO[k](); if (g.index) g = g.toNonIndexed(); made.set(k, g); } return g; };
const VS = /* glsl */`
attribute vec4 aD, aM; varying vec3 vW, vN, vC; varying vec4 vM; uniform sampler2D uCells; uniform vec4 uDim;
#include <gfx_pars>
void main() {
  vec3 p = position; float k = 1.0; if (aD.w >= 0.0) { vec4 s = texelFetch(uCells, ivec2(int(mod(aD.w, uDim.x)), int((aD.w + 0.5) / uDim.x)), 0); k = 1.0 - 0.8 * s.r * step(0.5, aM.w); } vec2 r = aD.xy; p.xz = r + (p.xz - r) * mix(0.5, 1.0, k); p.y *= k; vec3 wr = (modelMatrix * vec4(r.x, 0.0, r.y, 1.0)).xyz;
  float gu = texture(uNoise, vec3(wr.xz * 0.045 - vec2(0.86, 0.5) * uTime * 0.07, uTime * 0.02)).r; p.xz += (vec2(0.86, 0.5) * (gu - 0.4) + vec2(sin(uTime * 1.9 + r.x * 7.0), cos(uTime * 1.6 + r.y * 8.0)) * 0.12) * aD.z; vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz; vN = normal; vC = color; vM = aM; gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FS = /* glsl */`
varying vec3 vW, vN, vC; varying vec4 vM; uniform vec4 uPale;
#include <gfx_pars>
void main() {
  vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N; vec4 n = gfxNoise(vW * 1.7); GfxS s; s.c = vC * (0.88 + 0.24 * n.r); s.n = N; s.g = N; s.rough = vM.x; s.metal = 0.0; s.sss = vM.y; s.coat = 0.0; s.rim = 0.25; vec4 L = gfxLight(s, vW); L.rgb += vC * vC * uSunCol * clamp(dot(-N, uSunDir), 0.0, 1.0) * vM.y * 0.5; float e = vM.z; L.rgb = mix(L.rgb, vC * (1.35 + 0.35 * sin(uTime * 1.3 + vW.x * 2.0 + vW.z)), e);
  float f = gfxFogK(vW); L.rgb = mix(L.rgb, gfxFogC(vW), f); L.rgb = mix(L.rgb, uPale.rgb, uPale.w); gl_FragColor = vec4(L.rgb, L.a * (1.0 - e) * (1.0 - f) * (1.0 - uPale.w));
  #include <gfx_out>
}`;
class Heap {
  constructor() { this.n = 0; this.room(6000); } // 一大块定长数组往里填，满了翻倍：一座岛两三万个顶点，逐个 push 要二十毫秒
  room(cap) { const old = this.A; this.cap = cap; this.A = Object.fromEntries([['position', 3], ['normal', 3], ['color', 3], ['aD', 4], ['aM', 4]].map(([k, n]) => { const a = new Float32Array(cap * n); if (old) a.set(old[k]); return [k, a]; })); }
  /** 摆一件：g 原件，xyz 转 a 大 s，tint 只乘白色的部位。cell 记着是哪格的，割草时一起矮下去；sway 摇多少 */
  put(g, x, y, z, a, s, tint, cell, sway, cut = 1) {
    const P = g.attributes.position.array, N = g.attributes.normal.array, K = g.attributes.color.array, M = g.attributes.aMat.array, ca = Math.cos(a), sa = Math.sin(a), n = P.length / 3; while (this.n + n > this.cap) this.room(this.cap * 2);
    const { position: p, normal: q, color: c, aD: d, aM: m } = this.A; for (let v = 0, i = 0, o = this.n * 3, e = this.n * 4; v < n; v++, i += 3, o += 3, e += 4) { const px = P[i] * s, py = P[i + 1] * s, pz = P[i + 2] * s, w = tint && K[i] > 0.4 && K[i] === K[i + 1]; p[o] = px * ca + pz * sa + x; p[o + 1] = py + y; p[o + 2] = -px * sa + pz * ca + z; q[o] = N[i] * ca + N[i + 2] * sa; q[o + 1] = N[i + 1]; q[o + 2] = -N[i] * sa + N[i + 2] * ca; c[o] = w ? K[i] * tint.r : K[i]; c[o + 1] = w ? K[i + 1] * tint.g : K[i + 1]; c[o + 2] = w ? K[i + 2] * tint.b : K[i + 2]; d[e] = x; d[e + 1] = z; d[e + 2] = Math.max(0, py) * sway; d[e + 3] = cell; const r = v * 4; m[e] = M[r] / 255; m[e + 1] = M[r + 2] / 255; m[e + 2] = M[r + 3] / 255; m[e + 3] = cut; } this.n += n;
  }
  tri(v, nn, col, dd, mm) { if (this.n + 3 > this.cap) this.room(this.cap * 2); const A = this.A; for (const q of v) { const o = this.n * 3, e = this.n++ * 4; A.position.set(q.p, o); A.normal.set(nn, o); A.color[o] = col.r * q.k; A.color[o + 1] = col.g * q.k; A.color[o + 2] = col.b * q.k; A.aD[e] = dd[0]; A.aD[e + 1] = dd[1]; A.aD[e + 2] = q.w; A.aD[e + 3] = -1; A.aM.set(mm, e); } }
  /** 一根往下垂的管子，越往下越细、摇得越多。返回沿途的点 */
  hang(x, y, z, nx, nz, len, r, c0, c1, R, m, sway) { const S = 5, K = 3, pts = [], bx = R.range(-0.25, 0.25), bz = R.range(0, 0.22); for (let j = 0; j <= S; j++) { const t = j / S; pts.push([x + nx * 0.1 * Math.sin(t * 2.2) + bx * t * t, y - len * t, z + nz * 0.1 * Math.sin(t * 2.2) + bz * t * (1 - t) * 2, t]); } const c = new THREE.Color(), V = (j, k) => { const [a, b, e, t] = pts[j], u = k / K * TAU, q = r * (1 - t * 0.85); return { p: [a + Math.cos(u) * q, b, e + Math.sin(u) * q], w: t * t * len * sway, k: 0.75 + 0.35 * t }; }; for (let j = 0; j < S; j++) for (let k = 0; k < K; k++) { const u = (k + 0.5) / K * TAU, n = [Math.cos(u), 0, Math.sin(u)]; c.set(c0).lerp(C2.set(c1), j / S); const A = V(j, k), B = V(j, k + 1), E = V(j + 1, k), F = V(j + 1, k + 1); this.tri([A, B, E], n, c, [x, z], m); this.tri([B, F, E], n, c, [x, z], m); } return pts; }
}
const C2 = new THREE.Color();
/** 撒满一座岛。cells 同 growGrass；rims 是岛的外圈；blocked(x,y) 有石头门的格子 */
export function dress(lv, cells, rims, B, u, seed) {
  const R = new RNG(seed * 131 + 7), F = FLORA[B.flora], H = new Heap(), sum = F.list.reduce((a, q) => a + q[1], 0), pick = () => { let r = R.next() * sum; for (const q of F.list) if ((r -= q[1]) <= 0) return q; return F.list[0]; }, tint = new THREE.Color(), thin = Math.min(1, 100 / cells.length); // 拼剑台那种两百多格的大岛，镜头也拉得远，花草照样密只会糊成一片，还白费三角
  for (const c of cells) { const n = (R.chance(F.n * thin * 0.62) ? 1 : 0) + (R.chance(F.n * thin * (c.edge.some(Boolean) ? 0.55 : 0.18)) ? 1 : 0), used = new Set(); for (let i = 0; i < n; i++) { const [k, , cs] = pick(), sx = R.pick([-1, 1]), sz = R.pick([-1, 1]); if (used.has(sx + ',' + sz)) continue; used.add(sx + ',' + sz); const x = (c.x + 0.5) * C + sx * R.range(0.55, 0.7), z = (c.y + 0.5) * C + sz * R.range(0.52, 0.68); tint.set(cs ? R.pick(cs) : W); H.put(proto(k), x, 0, z, R.range(0, TAU), R.range(0.85, 1.25), tint, c.y * lv.w + c.x, ['pebble', 'chips', 'stump', 'mound', 'crystal', 'shell', 'cactus', 'leaves', 'acorn', 'bulb', 'tile'].includes(k) ? 0 : 0.9); } }
  // 岛沿往下垂的：只挂在镜头看得见的那几面
  for (const P of rims) { let next = R.range(0, 0.5); for (const p of P) { if (p.s < next || p.tag || p.nz < 0.25) continue; next = p.s + R.range(0.28, 1.15); const k = R.pick(F.hang), x = p.x + p.nx * 0.04, z = p.z + p.nz * 0.04; if (k === 'root') H.hang(x - p.nx * 0.08, -0.34, z - p.nz * 0.08, p.nx, p.nz, R.range(0.35, 1.0), 0.034, B.soil[1], B.soil[0], R, [0.9, 0.1, 0, 0], 0.25); else if (k === 'ice') { const n = R.int(2, 4); for (let i = 0; i < n; i++) { const e = (i - n / 2) * 0.12, l = R.range(0.2, 0.62); H.hang(x - p.nz * e, -0.2, z + p.nx * e, 0, 0, l, 0.045, 0xe8f8ff, 0x9cd4f8, R, [0.15, 0.9, 0.06, 0], 0); } } else { const l = R.range(0.6, 2.3) * (k === 'lamp' ? 0.6 : 1), pts = H.hang(x, -0.2, z, p.nx, p.nz, l, 0.016, F.vine[0], F.vine[0], R, [0.8, 0.5, 0, 0], 0.5), m = Math.round(l * 9), c = new THREE.Color(), c1 = new THREE.Color(F.vine[1]); if (k === 'lamp') H.put(proto('glow1'), x + (pts.at(-1)[0] - x), -0.3 - l, pts.at(-1)[2], 0, 0.5, null, -1, 0, 0);
        for (let i = 0; i < m; i++) { const t = (i + 0.6) / m, j = Math.min(4, Math.floor(t * 5)), f = t * 5 - j, a = pts[j], b = pts[j + 1], X = a[0] + (b[0] - a[0]) * f, Y = a[1] + (b[1] - a[1]) * f, Z = a[2] + (b[2] - a[2]) * f, sd = i & 1 ? 1 : -1, s = (0.085 - 0.035 * t) * R.range(0.8, 1.3), w = t * t * l * 0.5, o = R.range(-0.3, 0.3); c.set(F.vine[0]).lerp(c1, R.next() * 0.8); H.tri([{ p: [X, Y, Z], w, k: 0.8 }, { p: [X + sd * s * 1.5, Y - s * (0.5 + o), Z + s * 0.7], w, k: 1.15 }, { p: [X + sd * s * 0.4, Y - s * 1.5, Z + s * 0.5], w, k: 0.95 }], [sd * 0.3, 0.55, 0.78], c, [x, z], [0.7, 0.7, 0, 0]); } } } }
  if (!H.n) return null; const g = new THREE.BufferGeometry(); for (const k in H.A) { const n = k[0] === 'a' ? 4 : 3; g.setAttribute(k, new THREE.BufferAttribute(H.A[k].slice(0, H.n * n), n)); } g.computeBoundingSphere();
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexColors: true, side: THREE.DoubleSide, uniforms: gfxUniforms(u), vertexShader: VS, fragmentShader: FS })); m.castShadow = cells.length < 150; // 大岛上镜头远，花的影子不到一个像素
  // 影子得跟着一起矮下去，不然砍矮的花泡在自己原先的影子里发黑
  const d = m.customDepthMaterial = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }); d.onBeforeCompile = (S) => { S.uniforms.uCells = u.uCells; S.uniforms.uDim = u.uDim; S.vertexShader = 'attribute vec4 aD, aM; uniform sampler2D uCells; uniform vec4 uDim;\n' + S.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n if (aD.w >= 0.0) { float k = 1.0 - 0.8 * texelFetch(uCells, ivec2(int(mod(aD.w, uDim.x)), int((aD.w + 0.5) / uDim.x)), 0).r * step(0.5, aM.w); transformed.xz = aD.xy + (transformed.xz - aD.xy) * mix(0.5, 1.0, k); transformed.y *= k; }'); }; return m;
}
