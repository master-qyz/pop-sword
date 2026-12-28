// 水、冰、小瀑布。水是不透明的一张皮：看得见的"水底"是在着色器里顺着折射的视线算出来的，沙底、光网、越深越蓝都在里头，不用真画两层。
import * as THREE from 'three';
import { gfxUniforms } from './light.js';
import { frost } from './bake.js';
import { rbox, merge } from './geo.js';
import { C, TURF } from './terrain.js';
export const LEVEL = -0.2; /* 水面多高 */
const VS = 'varying vec3 vW, vL; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vL = position; gl_Position = projectionMatrix * viewMatrix * w; }';
const WATER = /* glsl */`
varying vec3 vW, vL; uniform sampler2D uFrost, uRock; uniform vec3 uWetA, uWetB, uBank;
#include <gfx_pars>
${TURF}
void main() {
  vec2 p = vL.xz; vec4 F = field(p); float ice = (F.a - 0.5) * 2.0, sh = clamp((F.g - 0.5) * 2.0 * 1.7, 0.0, 1.7), rim = F.r * 1.7; /* 离岸、离空边多远(米) */
  sh = min(sh, ice > -0.98 ? max(0.0, -ice) * 1.7 : 1.7);
  vec4 a = gfxNoise(vec3(p * 0.17 + uTime * 0.018, uTime * 0.05)), b = gfxNoise(vec3(p * 0.5 - uTime * vec2(0.03, 0.045), uTime * 0.09 + 0.4)); vec2 rp = a.ga * 0.55 + b.ga * 0.5; vec3 N = normalize(vec3(rp.x * 0.17, 1.0, rp.y * 0.17)), V = normalize(cameraPosition - vW);
  /* 水底：岸边浅，往当中一路深下去。视线折进水里再落到底上 */
  float dep = 0.1 + 0.95 * smoothstep(0.0, 1.25, sh) + 0.1 * (a.r - 0.5); vec3 r = refract(-V, N, 0.75); vec2 bp = p + r.xz / max(-r.y, 0.3) * dep; float path = dep * (1.0 / max(-r.y, 0.3) + 1.0);
  vec4 s = texture(uRock, bp / 2.6); vec3 bed = uBank * vec3(0.92, 0.94, 0.9) * (0.62 + 0.5 * s.r) * (0.88 + 0.22 * s.a);
  float ca = min(texture(uFrost, bp / 3.4 + uTime * vec2(0.017, 0.011)).b, texture(uFrost, bp.yx / 2.9 - uTime * vec2(0.013, 0.019) + 0.4).b); float sun = gfxSun(vW, vec3(0.0, 1.0, 0.0)); vec4 g = gfxGI(vW, N); vec3 amb = gfxAmb(N, g);
  bed *= uSunCol * (0.55 + 2.4 * ca * smoothstep(0.02, 0.3, dep) * exp(-dep * 0.5)) * sun * uSunDir.y + amb * 0.85;
  vec3 tint = exp(-path * mix(vec3(2.3, 0.62, 0.34), vec3(1.6), 0.0)); vec3 body = mix(uWetA, uWetB, smoothstep(0.1, 1.0, dep)) * (uSunCol * (0.32 + 0.4 * sun) + amb * 0.75); vec3 c = bed * tint * mix(vec3(1.0), uWetA * 1.5, 0.35) + body * (1.0 - exp(-path * 1.15));
  /* 面上：天光倒影，太阳碎成一片闪 */
  float nv = clamp(dot(N, V), 0.0, 1.0), f5 = pow(1.0 - nv, 5.0); vec3 H = normalize(uSunDir + V), N2 = normalize(vec3(rp.x * 0.36 + b.b * 0.16, 1.0, rp.y * 0.36 + a.b * 0.12)); float gl = smoothstep(0.968, 0.995, dot(N2, H)); c = mix(c, gfxEnv(reflect(-V, N), 0.1), 0.05 + 0.8 * f5); c += uSunCol * gl * sun * 0.9 + gfxLamp(vW, N2, 0.2) * 0.35;
  float rip = smoothstep(0.022, 0.0, abs(a.r * 0.5 + b.r * 0.5 - 0.53)); c += rip * 0.07 * (uSkySide + uSunCol * 0.6 * sun);
  /* 岸边的沫：贴岸一道，再一道道往外推着散 */
  float fo = texture(uFrost, p / 1.5 + rp * 0.03).g * 0.5 + b.r * 0.6, w1 = smoothstep(0.17, 0.05, sh + (b.r - 0.5) * 0.14), ph = fract(uTime * 0.16 + a.r * 0.6), w2 = smoothstep(0.05, 0.0, abs(sh - 0.16 - ph * 0.4)) * (1.0 - ph) * smoothstep(0.35, 0.65, b.r); float foam = clamp(w1 * (0.55 + 0.6 * fo) + w2 * 0.75, 0.0, 1.0); foam = max(foam, smoothstep(0.22, 0.02, rim + (b.r - 0.5) * 0.2) * 0.75);
  c = mix(c, vec3(0.93, 0.98, 1.0) * (uSunCol * (0.25 + 0.6 * sun) + amb * 0.9), foam);
  /* 格子线：隔着几格水得数得清。一道淡淡的亮线，随水纹轻轻晃 */
  vec2 gq = abs(fract((p + rp * 0.03) / 1.7) - 0.5); float gd = (0.5 - max(gq.x, gq.y)) * 1.7, gw = fwidth(gd); c = mix(c, uWetA * (uSunCol * (0.35 + 0.6 * sun) + amb) * 1.15 + 0.03, smoothstep(0.034 + gw, 0.012, gd) * (1.0 - foam) * 0.5);
  float fk = gfxFogK(vW); c = mix(c, gfxFogC(vW), fk); c = mix(c, uPale.rgb, uPale.w); gl_FragColor = vec4(c, 0.55 * (1.0 - fk) * (1.0 - uPale.w));
  #include <gfx_out>
}`;
/** 整片水面一次画完。cells [[x, y, 下边是空的]…]；往镜头那边淌的多铺一截，接上瀑布的头 */
export function waterMesh(cells, solid, u) {
  const p = [], ix = []; for (const [x, y] of cells) { const e = (a, b) => (solid(x + a, y + b) === 'pool' ? 0 : solid(x + a, y + b) ? 0.2 : 0.02), x0 = x * C - e(-1, 0), x1 = (x + 1) * C + e(1, 0), z0 = y * C - e(0, -1), z1 = (y + 1) * C + e(0, 1), o = p.length / 3; p.push(x0, LEVEL, z0, x1, LEVEL, z0, x0, LEVEL, z1, x1, LEVEL, z1); ix.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); g.setIndex(ix); g.computeBoundingSphere(); return new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: gfxUniforms({ ...u, uFrost: { value: frost() } }), vertexShader: VS, fragmentShader: WATER }));
}
/** 小瀑布：一格一条，翻过沿口往下坠，坠着坠着散进雾里 */
export function fallMesh(cells, u) {
  const NX = 6, NY = 15, p = [], a = [], ix = []; for (const [x, y, id, l, r] of cells) { const o = p.length / 3; for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const s = i / (NX - 1), t = j / (NY - 1), d = t < 0.12 ? t / 0.12 : 1, q = Math.max(0, t - 0.12) / 0.88; p.push((x + s) * C, LEVEL + 0.012 - (d * d * 0.06 + q ** 1.4 * 9), (y + 1) * C - 0.12 + d * 0.2 + Math.sqrt(q) * 0.55); a.push(s, t, id, (l ? 1 : 0) + (r ? 2 : 0)); } for (let j = 0; j < NY - 1; j++) for (let i = 0; i < NX - 1; i++) { const k = o + j * NX + i; ix.push(k, k + NX, k + 1, k + 1, k + NX, k + NX + 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); g.setAttribute('aF', new THREE.BufferAttribute(new Float32Array(a), 4)); g.setIndex(ix); g.computeBoundingSphere();
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, uniforms: gfxUniforms(u),
    vertexShader: 'attribute vec4 aF; varying vec4 vF; varying vec3 vW, vL; varying float vIce; uniform sampler2D uCells; uniform vec4 uDim; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vL = position; vF = aF; vIce = texelFetch(uCells, ivec2(int(mod(aF.z, uDim.x)), int((aF.z + 0.5) / uDim.x)), 0).a; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: /* glsl */`varying vec4 vF; varying vec3 vW, vL; varying float vIce; uniform vec3 uWetA, uWetB; uniform vec4 uPale;
      #include <gfx_pars>
      void main() {
        float t = vF.y, y = sqrt(t); vec4 a = gfxNoise(vec3(vL.x * 0.42, y * 0.8 - uTime * 0.42, 0.2)), b = gfxNoise(vec3(vL.x * 1.35, y * 0.9 - uTime * 0.7, 0.6)), e = gfxNoise(vec3(vL.x * 3.6, y * 1.3 - uTime * 1.0, 0.35)); float s = a.r * 0.4 + b.r * 0.35 + e.r * 0.25, ed = 1.0; int m = int(vF.w + 0.5); float x0 = vF.x + (b.r - 0.5) * 0.22 - t * 0.12, x1 = 1.0 - vF.x + (a.r - 0.5) * 0.22 - t * 0.12; if ((m & 1) == 0) ed *= smoothstep(-0.04, 0.12, x0); if ((m & 2) == 0) ed *= smoothstep(-0.04, 0.12, x1);
        vec3 l = vec3(gfxLum(uSunCol)) * 0.4 + uSunCol * 0.22 + uSkySide * 1.1 + uSkyUp * 0.2; float w = clamp(smoothstep(0.34, 0.66, s) * 0.85 + smoothstep(0.05, 0.1, t) * smoothstep(0.3, 0.12, t) * 0.45 + t * 0.5, 0.0, 1.0); vec3 c = mix(mix(uWetA, uWetB, 0.25) * 0.85, vec3(0.93, 0.98, 1.0), w) * l; float al = mix(0.94, smoothstep(0.22, 0.6, s), smoothstep(0.1, 0.62, t)) * ed * smoothstep(1.0, 0.35, t) * (1.0 - vIce);
        float f = gfxFogK(vW); c = mix(c, gfxFogC(vW), f * 0.8); c = mix(c, uPale.rgb, uPale.w); gl_FragColor = vec4(c, al * (1.0 - uPale.w * 0.7));
        #include <gfx_out>
      }` })); m.renderOrder = 1; return m;
}
/** 冰：一格一块厚冰，看得进去——面上一层霜和裂纹，往里再有两层更淡的。实例化，每块自己有个冻出来的进度 */
let ig; const iceGeo = () => (ig ??= merge([{ g: rbox(C * 0.985, 0.36, C * 0.985, 0.075, 4), c: 0xffffff, p: [0, -0.18, 0] }]));
export function iceMesh(max, u) {
  const g0 = iceGeo(), g = new THREE.BufferGeometry(); for (const k of ['position', 'normal']) g.setAttribute(k, g0.attributes[k].clone()); if (g0.index) g.setIndex(g0.index.clone()); g.boundingSphere = g0.boundingSphere;
  const m = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ uniforms: gfxUniforms({ ...u, uFrost: { value: frost() } }), vertexShader: 'varying vec3 vW, vN, vL, vI; void main(){ mat4 m = modelMatrix * instanceMatrix; vec4 w = m * vec4(position, 1.0); vW = w.xyz; vN = normal; vI = (instanceMatrix * vec4(position, 1.0)).xyz; vL = position; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: /* glsl */`varying vec3 vW, vN, vL, vI; uniform sampler2D uFrost; uniform vec3 uWetA, uWetB; uniform vec4 uPale;
      #include <gfx_pars>
      void main() {
        vec3 G = normalize(vN), V = normalize(cameraPosition - vW), r = refract(-V, G, 0.77); vec2 p = vI.xz + vI.y * vec2(0.4, 0.7), o = r.xz / max(-r.y, 0.35); vec4 nz = gfxNoise(vI * 0.8), f0 = texture(uFrost, p / 3.4), f1 = texture(uFrost, (p + o * 0.12) / 3.4), f2 = texture(uFrost, (p + o * 0.3) / 2.3 + 0.4), f3 = texture(uFrost, (p + o * 0.42) / 3.4 + 0.2);
        float e = 0.8372 - max(abs(vL.x), abs(vL.z)), top = smoothstep(0.6, 0.95, G.y); vec3 deep = mix(uWetB * 0.75 + vec3(0.02, 0.1, 0.12), uWetA * 0.8, 0.42 + 0.4 * f3.a), c = deep;
        c = mix(c, vec3(0.62, 0.9, 1.0), f2.r * 0.3 + f3.g * 0.14); c = mix(c, vec3(0.8, 0.96, 1.0), f1.r * 0.42 * (1.0 - f0.r)); float crack = f0.r * 0.95 + f0.g * 0.5; c = mix(c, vec3(0.95, 1.0, 1.0), clamp(crack, 0.0, 1.0) * 0.85 * top);
        float fr = smoothstep(0.48, 0.78, f0.a * 0.6 + nz.r * 0.5) * 0.34 + smoothstep(0.17, 0.02, e + (f0.a - 0.5) * 0.12) * 0.85; fr = mix(0.3 + 0.35 * nz.r, fr, top); c = mix(c, vec3(0.9, 0.98, 1.0), clamp(fr, 0.0, 1.0)); /* 四边结一圈白霜，一块一块数得清 */
        GfxS s; s.c = c; s.n = normalize(G + nz.gba * 0.05 + vec3(f0.r) * 0.04); s.g = G; s.rough = mix(0.12, 0.6, clamp(fr + crack * 0.4, 0.0, 1.0)); s.metal = 0.0; s.sss = 0.7; s.coat = 0.85 * (1.0 - clamp(fr, 0.0, 1.0)); s.rim = 0.4; vec4 L = gfxLight(s, vW); L.rgb += c * (uSunCol * 0.1 + uSkySide * 0.12) * (1.0 - fr);
        float fk = gfxFogK(vW); L.rgb = mix(L.rgb, gfxFogC(vW), fk); L.rgb = mix(L.rgb, uPale.rgb, uPale.w); gl_FragColor = vec4(L.rgb, L.a * 0.7 * (1.0 - fk) * (1.0 - uPale.w));
        #include <gfx_out>
      }` }), max); m.count = 0; m.frustumCulled = false; m.castShadow = false; m.receiveShadow = true; return m;
}
