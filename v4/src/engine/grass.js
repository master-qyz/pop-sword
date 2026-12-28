// 草：一座岛的草叶是一次实例化绘制，摆放只算一回，之后全靠顶点着色器随风摆。光也在顶点上算（一根草就那么宽），片元里几乎不花钱。
// 草只管好看，不许挡事：格子当中矮，沟边和岛沿长；深度按"贴着地"算，脚下的圈、点、怪的脚永远压在草上头。
import * as THREE from 'three';
import { gfxUniforms } from './light.js';
import { RNG } from './util.js';
import { C, TURF, wob } from './terrain.js';
/** 一簇三片，每片两节收尖。y 是 0..1 的高，aK = [往哪边歪, 粗细, 第几片] */
let tuft; const geo = () => { if (tuft) return tuft; const p = [], k = [], ix = []; for (let b = 0; b < 3; b++) { const a = b * 2.2 + 0.4, x = Math.cos(a) * 0.035, z = Math.sin(a) * 0.035, o = p.length / 3, r = a + 1.2; for (const [s, y] of [[-1, 0], [1, 0], [-0.75, 0.55], [0.75, 0.55], [0, 1]]) { p.push(x, y, z); k.push(r, s, b); } ix.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4); } tuft = { p: new THREE.BufferAttribute(new Float32Array(p), 3), k: new THREE.BufferAttribute(new Float32Array(k), 3), ix: new THREE.BufferAttribute(new Uint16Array(ix), 1) }; return tuft; };
const VS = /* glsl */`
attribute vec3 aK; attribute vec4 aR, aS; varying vec4 vC; uniform sampler2D uCells; uniform vec4 uFeet;
#include <gfx_pars>
${TURF}
void main() {
  /* aR 岛内 xz、转角、多高；aS 朝哪边倒 xz、深浅、哪一格 */
  vec2 p = aR.xy; float h = aR.w; ivec2 cd = ivec2(int(mod(aS.w, uDim.x)), int((aS.w + 0.5) / uDim.x)); vec4 cell = texelFetch(uCells, cd, 0); vec4 F = field(p); vec3 root = (modelMatrix * vec4(p.x, 0.0, p.y, 1.0)).xyz;
  /* 风：大浪推着小抖 */
  vec2 wd = vec2(0.86, 0.5); float ph = dot(root.xz, wd) * 0.55 - uTime * 1.5, gust = texture(uNoise, vec3(root.xz * 0.045 - wd * uTime * 0.07, uTime * 0.02)).r; float wv = (sin(ph) * 0.35 + 0.25) * gust + (gust - 0.45) * 0.9; vec2 lean = aS.xy * 0.9 + wd * wv * 0.75 + vec2(sin(uTime * 3.1 + aS.z * 40.0), cos(uTime * 2.7 + aS.z * 30.0)) * 0.05;
  /* 脚边让开，剑扫过倒下，砍过的只剩茬 */
  vec2 fc = (vec2(cd) + 0.5) * 1.7, dc = p - fc; float press = cell.g * smoothstep(0.78, 0.35, length(dc)); lean += normalize(dc + 1e-4) * press * 1.5; vec2 df = root.xz - uFeet.xy; float fp = uFeet.w * smoothstep(uFeet.z, uFeet.z * 0.45, length(df)); lean += normalize(df + 1e-4) * fp * 1.8; float sw = cell.b * 6.2832; lean += vec2(cos(sw), sin(sw)) * cell.r * 0.5; h *= (1.0 - 0.68 * cell.r) * (1.0 - 0.45 * max(press, fp));
  float t = position.y, a = aR.z + aK.x; vec2 sd = vec2(cos(a), sin(a)); float l = length(lean), th = atan(l) * t, ba = atan(l); /* 越往上弯得越多 */ vec2 ld = lean / max(l, 1e-4);
  vec2 xz = p + mat2(cos(aR.z), sin(aR.z), -sin(aR.z), cos(aR.z)) * position.xz * (1.0 + h * 1.5) + sd * aK.y * mix(0.019, 0.013, t) * (0.7 + h * 2.4) + ld * sin(th * 0.8) * h * t; float y = h * t * cos(th * 0.8) - 0.01 - smoothstep(0.09, 0.0, F.r) * 0.0;
  vec4 w = modelMatrix * vec4(xz.x, y, xz.y, 1.0), v = viewMatrix * w; vec4 cp = projectionMatrix * v; float gy = max(y, 0.0) * 0.94, cy = max(cameraPosition.y - w.y, 0.5); vec4 cq = projectionMatrix * vec4(v.xyz * (1.0 + gy / cy), 1.0); cp.z = cq.z / cq.w * cp.w; gl_Position = cp; /* 深度顺着视线推到贴地：圈和点压得住它，遮蔽也当它是平地 */
  vec3 up = vec3(0.0, 1.0, 0.0), N = normalize(up + vec3(ld.x, 0.0, ld.y) * l * 0.35 + vec3(sd.y, 0.0, -sd.x) * (aK.z - 1.0) * 0.18); vec3 c = turfC(p, F); c = mix(c * 0.62, mix(c * 1.12, uTip, 0.42 + 0.3 * aS.z), smoothstep(0.0, 1.0, t)) * (0.86 + 0.28 * aS.z);
  vec4 g = gfxGI(root, N); float sh = gfxSun(root + up * 0.04, up), nl = clamp(dot(N, uSunDir), 0.0, 1.0); vec3 col = c * (uSunCol * sh * (nl * 0.92 + 0.08) + gfxAmb(N, g) + gfxLamp(root, N, 0.5)); vec3 V = normalize(cameraPosition - root); col += c * uTip * uSunCol * sh * t * pow(clamp(dot(-V, uSunDir) * 0.5 + 0.55, 0.0, 1.0), 3.0) * 0.5; /* 逆着光草尖透亮 */
  float f = gfxFogK(w.xyz); col = mix(col, gfxFogC(w.xyz), f); col = mix(col, uPale.rgb, uPale.w); vC = vec4(col, (0.55 + 0.45 * t) * (1.0 - f) * (1.0 - uPale.w));
}`;
const FS = /* glsl */`
varying vec4 vC;
void main() {
  gl_FragColor = vC;
  #include <gfx_out>
}`;
/** 种草。cells: [{x, y, edge:[上右下左哪边是空的], near:挨着石头门没有}]；blade [多密, 多高, 多弯] */
export function growGrass(lv, cells, u, blade, feet, seed) {
  const R = new RNG(seed * 97 + 3), [den, hi, bend] = blade, per = Math.round(Math.min(74, (cells.length > 300 ? 17 * cells.length : cells.length > 150 ? 3400 : 5200) / Math.max(1, cells.length)) * den), L = [];
  for (const c of cells) { const n = Math.round(per * (0.8 + 0.5 * (wob(c.x * 2.3 + seed, c.y * 2.9) + 1) / 2)); for (let i = 0; i < n; i++) { let fx = R.next(), fz = R.next(); const ex = Math.min(fx, 1 - fx), ez = Math.min(fz, 1 - fz), e = Math.min(ex, ez) * C, mid = Math.hypot(fx - 0.5, fz - 0.5) * 2; if (e < 0.035 && !R.chance(0.15)) continue; // 格子缝里不长，沟才看得见
      let h = (0.085 + 0.075 * R.next() * R.next() + 0.05 * Math.max(0, mid - 0.75)) * hi, lx = R.range(-0.5, 0.5) * bend, lz = R.range(-0.5, 0.5) * bend; L.push([(c.x + fx) * C, (c.y + fz) * C, R.range(0, 6.28), h, lx, lz, R.next(), c.y * lv.w + c.x]); }
    // 靠空的那条边：长一点，往外探，挂在草皮的唇上
    for (let d = 0; d < 4; d++) if (c.edge[d]) { const m = Math.round((d === 2 ? 15 : 9) * Math.min(1.5, den + 0.25)); for (let i = 0; i < m; i++) { const t = R.range(0.04, 0.96), o = R.range(-0.02, 0.1), nx = [0, 1, 0, -1][d], nz = [-1, 0, 1, 0][d], x = c.x + (nx ? (nx + 1) / 2 : t), z = c.y + (nz ? (nz + 1) / 2 : t); if (den < 0.3 && R.chance(0.7)) continue; L.push([x * C + nx * o * 0.6 - nx * 0.03, z * C + nz * o * 0.6 - nz * 0.03, R.range(0, 6.28), (0.14 + 0.12 * R.next()) * hi, nx * R.range(0.6, 1.5) + R.range(-0.3, 0.3), nz * R.range(0.6, 1.5) + R.range(-0.3, 0.3), R.next(), c.y * lv.w + c.x]); } } }
  for (let i = L.length - 1; i > 0; i--) { const j = R.int(0, i);[L[i], L[j]] = [L[j], L[i]]; } // 打乱：低档只画前一半，稀得匀
  const n = L.length, g = new THREE.InstancedBufferGeometry(), G = geo(); if (!n) return null; g.setAttribute('position', G.p.clone()); g.setAttribute('aK', G.k.clone()); g.setIndex(G.ix.clone()); const a = new Float32Array(n * 4), b = new Float32Array(n * 4); L.forEach((q, i) => { a.set(q.slice(0, 4), i * 4); b.set(q.slice(4), i * 4); }); g.setAttribute('aR', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('aS', new THREE.InstancedBufferAttribute(b, 4)); g.instanceCount = n;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: gfxUniforms({ ...u, uFeet: feet }), vertexShader: VS, fragmentShader: FS })); m.frustumCulled = false; m.renderOrder = 5; m.userData.n = n; return m;
}
