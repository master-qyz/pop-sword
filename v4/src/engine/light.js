// 光：全场共用的一套 uniform 和 GLSL 函数。太阳软影、天光、逐岛烘好的反弹光、天空反射、点光、雾，全在这儿。
// 任何着色器只要 uniforms 里并进 gfxUniforms()、片元里 #include <gfx_pars>，就能用下面那些 gfx* 函数，写法见 GFX.md。
import * as THREE from 'three';
const V4 = (n) => Array.from({ length: n }, () => new THREE.Vector4()), C3 = (h, k = 1) => new THREE.Color(h).multiplyScalar(k), D = THREE.DataUtils;
/** 每帧重填的点光：{x,y,z,color,r,k}。谁都能 push，画完自动清空 */
export const lamps = [];
/** 全局共享 uniform。uOutPx 描边像素宽、uView 画布像素、uTime 秒，是老接口 */
export const U = {
  uOutPx: { value: 2.2 }, uView: { value: new THREE.Vector2(1280, 720) }, uTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(-0.4, 0.8, 0.3) }, uSunCol: { value: C3(0xffffff) }, uSkyUp: { value: C3(0xffffff) }, uSkySide: { value: C3(0xffffff) }, uSkyLow: { value: C3(0xffffff) }, uBounceK: { value: C3(0xffffff) },
  uHaze: { value: C3(0xffffff) }, uHazeSun: { value: C3(0xffffff) }, uFogP: { value: new THREE.Vector4(-0.9, 0.2, 60, 0.02) }, // 雾从多高往下起、多浓；离镜头盯的地方多远起、多浓
  uFocus: { value: new THREE.Vector3() }, uSunMap: { value: null }, uSunMat: { value: new THREE.Matrix4() }, uSunTx: { value: new THREE.Vector4(1 / 2048, 1 / 2048, 0.02, 1) }, uPCF: { value: 1 },
  uGI: { value: null }, uGIBox: { value: V4(2) }, uGIUV: { value: V4(2) }, uEnv: { value: null }, uEnvK: { value: 1 }, uNoise: { value: null },
  uPL: { value: V4(6) }, uPLC: { value: V4(6) }, uPLn: { value: 0 }, uCloud: { value: new THREE.Vector4(0, 0, 0.35, 0) },
};
/** 着色器要的 uniform：共享的那一套是同一个对象，改一处全场变 */
export const gfxUniforms = (extra = {}) => ({ ...U, ...extra });

/* ———— 三维噪声贴图：32³ 四方连续。r = 高低 0..1，gba = 坡度（拿来歪法线，一次采样就够） ———— */
function noise3() {
  const N = 32, h = new Float32Array(N ** 3), L = (P, seed) => { const g = new Float32Array(P ** 3); let s = seed; for (let i = 0; i < g.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; g[i] = s / 4294967296; } const f = (t) => t * t * (3 - 2 * t); return (x, y, z) => { const a = x / N * P, b = y / N * P, c = z / N * P, i = Math.floor(a), j = Math.floor(b), k = Math.floor(c), u = f(a - i), v = f(b - j), w = f(c - k), q = (p, r, t) => g[((t % P) * P + (r % P)) * P + (p % P)], l = (m, n, t) => m + (n - m) * t; return l(l(l(q(i, j, k), q(i + 1, j, k), u), l(q(i, j + 1, k), q(i + 1, j + 1, k), u), v), l(l(q(i, j, k + 1), q(i + 1, j, k + 1), u), l(q(i, j + 1, k + 1), q(i + 1, j + 1, k + 1), u), v), w); }; };
  const a = L(4, 7), b = L(8, 91), c = L(16, 533); let lo = 9, hi = -9; for (let z = 0, i = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, i++) { const v = a(x, y, z) * 0.5 + b(x, y, z) * 0.32 + c(x, y, z) * 0.18; h[i] = v; lo = Math.min(lo, v); hi = Math.max(hi, v); }
  const d = new Uint8Array(N ** 3 * 4), at = (x, y, z) => h[((z & 31) * N + (y & 31)) * N + (x & 31)], e = (v) => Math.max(0, Math.min(255, 127.5 + v * 127.5 * 5 / (hi - lo))); for (let z = 0, i = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, i += 4) { d[i] = (at(x, y, z) - lo) / (hi - lo) * 255; d[i + 1] = e(at(x + 1, y, z) - at(x - 1, y, z)); d[i + 2] = e(at(x, y + 1, z) - at(x, y - 1, z)); d[i + 3] = e(at(x, y, z + 1) - at(x, y, z - 1)); }
  const t = new THREE.Data3DTexture(d, N, N, N); t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
U.uNoise.value = noise3(); void D;
/** 云团贴图 512²，四方连续：一堆半球挤在一起，记高低和坡度（r 高 gb 坡 a 边缘软硬），着色时按太阳打光就有厚度 */
export function puffs(seed = 5, n = 34) {
  const S = 512, h = new Float32Array(S * S); let s = seed; const R = (a, b) => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return a + (b - a) * s / 4294967296; };
  for (let i = 0; i < n; i++) { const cx = R(0, S), cy = R(0, S), r = R(26, 62), k = Math.round(R(7, 13)); for (let j = 0; j < k; j++) { const q = R(0, 6.283), e = Math.sqrt(R(0, 1)) * r * 1.5, x0 = cx + Math.cos(q) * e * 1.5, y0 = cy + Math.sin(q) * e * 0.8, b = r * R(0.42, 0.95) * (1.15 - e / r * 0.42); for (let y = Math.floor(y0 - b); y <= y0 + b; y++) for (let x = Math.floor(x0 - b); x <= x0 + b; x++) { const d = 1 - ((x - x0) ** 2 + (y - y0) ** 2) / (b * b); if (d <= 0) continue; const o = ((y + S * 4) % S) * S + ((x + S * 4) % S), v = Math.sqrt(d) * b; const m = h[o]; h[o] = Math.max(m, v) + 6 * Math.max(0, 1 - Math.abs(m - v) / 12) ** 2 * (m > 0 ? 1 : 0) * 0.25; } } }
  const o = new Float32Array(S), soft = (r, dx, dy) => { for (let a = 0; a < S; a++) { let v = 0; const I = (k) => { const t = (k + S * 2) % S; return dx ? a * S + t : t * S + a; }; for (let k = -r; k <= r; k++) v += h[I(k)]; for (let k = 0; k < S; k++) { o[k] = v / (r * 2 + 1); v += h[I(k + r + 1)] - h[I(k - r)]; } for (let k = 0; k < S; k++) h[I(k)] = o[k]; } }; for (const r of [5, 3]) { soft(r, 1, 0); soft(r, 0, 1); } // 揉软：团与团之间别留硬折痕，背景要安静
  const d = new Uint8Array(S * S * 4), at = (x, y) => h[((y + S) % S) * S + ((x + S) % S)]; for (let y = 0, o = 0; y < S; y++) for (let x = 0; x < S; x++, o += 4) { const v = h[y * S + x], gx = (at(x + 2, y) - at(x - 2, y)) / 4, gy = (at(x, y + 2) - at(x, y - 2)) / 4; d[o] = Math.min(255, v * 3.6); d[o + 1] = 127.5 + Math.max(-1, Math.min(1, gx * 0.72)) * 127; d[o + 2] = 127.5 + Math.max(-1, Math.min(1, gy * 0.72)) * 127; d[o + 3] = Math.min(255, v * 8); }
  const t = new THREE.DataTexture(d, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

/* ———— GLSL ———— */
export const GFX_PARS = /* glsl */`
#ifndef GFX_PARS
#define GFX_PARS
uniform float uTime, uPCF, uEnvK; uniform vec3 uSunDir, uSunCol, uSkyUp, uSkySide, uSkyLow, uBounceK, uHaze, uHazeSun, uFocus;
uniform vec4 uFogP, uSunTx, uCloud; uniform mat4 uSunMat; uniform highp sampler2DShadow uSunMap; uniform mediump sampler3D uGI, uNoise; uniform vec4 uGIBox[2], uGIUV[2]; uniform samplerCube uEnv;
uniform vec4 uPL[6], uPLC[6]; uniform int uPLn;
float gfxLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
/** 物体空间噪声：r 高低，gba 坡度(-1..1) */
vec4 gfxNoise(vec3 p) { vec4 t = texture(uNoise, p); return vec4(t.r, t.gba * 2.0 - 1.0); }
/** 太阳照得到多少 0..1。w 世界坐标，n 几何法线 */
float gfxSun(vec3 w, vec3 n) {
  vec3 p = (uSunMat * vec4(w + n * uSunTx.z * 1.8 + uSunDir * uSunTx.z, 1.0)).xyz; vec3 e = min(p, 1.0 - p); if (min(e.x, min(e.y, e.z)) <= 0.0) return 1.0;
  vec2 t = uSunTx.xy; float s;
  if (uPCF > 0.5) { t *= 1.35; s = texture(uSunMap, p) * 4.0;
    s += (texture(uSunMap, vec3(p.xy + vec2(t.x, 0.0), p.z)) + texture(uSunMap, vec3(p.xy - vec2(t.x, 0.0), p.z)) + texture(uSunMap, vec3(p.xy + vec2(0.0, t.y), p.z)) + texture(uSunMap, vec3(p.xy - vec2(0.0, t.y), p.z))) * 2.0;
    s += texture(uSunMap, vec3(p.xy + t, p.z)) + texture(uSunMap, vec3(p.xy - t, p.z)) + texture(uSunMap, vec3(p.xy + vec2(t.x, -t.y), p.z)) + texture(uSunMap, vec3(p.xy + vec2(-t.x, t.y), p.z)); s *= 0.0625;
  } else { t *= 0.75; s = (texture(uSunMap, vec3(p.xy + t, p.z)) + texture(uSunMap, vec3(p.xy - t, p.z)) + texture(uSunMap, vec3(p.xy + vec2(t.x, -t.y), p.z)) + texture(uSunMap, vec3(p.xy + vec2(-t.x, t.y), p.z))) * 0.25; }
  return mix(1.0, s, uSunTx.w);
}
/** 逐岛烘好的反弹光：rgb 周围地面石头水面映过来的颜色，a 天空露出多少。往法线那头挪半格去取，左边是水左脸就发蓝 */
vec4 gfxGI(vec3 w, vec3 n) {
  vec3 p = w + n * 0.8; vec2 a = (p.xz - uGIBox[0].xy) * uGIBox[0].zw, b = (p.xz - uGIBox[1].xy) * uGIBox[1].zw, ea = min(a, 1.0 - a), eb = min(b, 1.0 - b); float ka = min(ea.x, ea.y), kb = min(eb.x, eb.y); bool two = kb > ka; float k = clamp(max(ka, kb) * 9.0, 0.0, 1.0);
  if (k <= 0.0) return vec4(0.3, 0.32, 0.36, 1.0); vec4 m = two ? uGIUV[1] : uGIUV[0]; vec2 q = (two ? b : a) * m.xy + m.zw;
  return mix(vec4(0.3, 0.32, 0.36, 1.0), texture(uGI, vec3(q, (clamp((p.y + 0.9) / 1.05, 0.0, 3.0) + (two ? 4.5 : 0.5)) * 0.125)), k);
}
/** 天光加反弹光。g 是 gfxGI 的结果 */
vec3 gfxAmb(vec3 n, vec4 g) { float u = n.y * 0.5 + 0.5; vec3 s = mix(uSkyLow, mix(uSkySide, uSkyUp, smoothstep(0.5, 1.0, u)), smoothstep(0.0, 0.62, u)); return s * mix(0.3, 1.0, g.a) + g.rgb * uBounceK * (1.12 - 0.8 * u); }
/** 天空反射。r 反射方向，rough 粗糙度 */
vec3 gfxEnv(vec3 r, float rough) { return textureLod(uEnv, r, sqrt(rough) * 5.5).rgb * uEnvK; }
/** 点光（火、门、剑）。wrap 绕过明暗交界多少 */
vec3 gfxLamp(vec3 w, vec3 n, float wrap) { vec3 s = vec3(0.0); for (int i = 0; i < 6; i++) { if (i >= uPLn) break; vec3 d = uPL[i].xyz - w; float l = length(d), a = clamp(1.0 - l * uPL[i].w, 0.0, 1.0); s += uPLC[i].rgb * a * a * clamp((dot(n, d) / max(l, 0.001) + wrap) / (1.0 + wrap), 0.0, 1.0); } return s; }
/** 雾有多浓 0..1：岛底往下淡，离得远也淡 */
float gfxFogK(vec3 w) { float d = max(uFogP.x - w.y, 0.0), r = max(length(w.xz - uFocus.xz) - uFogP.z, 0.0); return 1.0 - exp(-d * uFogP.y - r * uFogP.w); }
vec3 gfxFogC(vec3 w) { vec3 v = normalize(w - cameraPosition); float s = clamp(dot(normalize(v.xz + 1e-4), normalize(uSunDir.xz + 1e-4)) * 0.5 + 0.5, 0.0, 1.0); return mix(uHaze, uHazeSun, s * s * 0.6); }
/** 一句话加雾。透明的东西也直接用它 */
vec3 gfxFog(vec3 c, vec3 w) { return mix(c, gfxFogC(w), gfxFogK(w)); }
float gGfxSh = 1.0; /* gfxLight 顺手记下太阳照到多少，后头要用的直接拿，别再采九次 */
/** 一块表面：颜色、着色法线、几何法线、粗糙、金属、透光、清漆、边缘光 */
struct GfxS { vec3 c; vec3 n; vec3 g; float rough; float metal; float sss; float coat; float rim; };
/** 全套光照。返回 rgb 出来的光（没加雾），a 这一处该吃多少环境光遮蔽 */
vec4 gfxLight(GfxS s, vec3 w) {
  vec3 V = normalize(cameraPosition - w), L = uSunDir, H = normalize(L + V), N = s.n; float nv = clamp(dot(N, V), 0.0, 1.0), nl = dot(N, L), nh = clamp(dot(N, H), 0.0, 1.0), lh = clamp(dot(L, H), 0.0, 1.0);
  float wr = 0.1 + 0.3 * s.sss, sh = dot(s.g, L) > -0.3 - wr ? gfxSun(w, s.g) : 0.0; gGfxSh = sh; vec4 g = gfxGI(w, N);
  float d = smoothstep(-wr, 0.5 + 0.35 * wr, nl) * (0.7 + 0.3 * clamp(nl, 0.0, 1.0)), lit = d * mix(sh, 1.0, 0.0);
  vec3 sc = mix(uSunCol, vec3(gfxLum(uSunCol)), 0.6 * s.sss); vec3 dc = s.c * (1.0 - s.metal), dir = dc * sc * lit; dir += dc * dc * sc * (lit * (1.0 - lit)) * (0.5 + 1.8 * s.sss); // 明暗交界那一圈颜色更浓，像光钻进去又出来。透光的东西少染一点太阳色：金色黄昏里蓝果冻也得是蓝的
  vec3 amb = dc * (gfxAmb(N, g) + gfxLamp(w, N, 0.25 + s.sss * 0.6));
  vec3 f0 = mix(vec3(0.04), s.c, s.metal); float fr = 1.0 - nv; float f5 = fr * fr; f5 *= f5 * fr;
  float a = max(s.rough * s.rough, 0.02), q = nh * nh * (a * a - 1.0) + 1.0, sp = min(a * a / (q * q) / (max(0.1, lh * lh) * (s.rough + 0.5) * 4.0), 14.0);
  vec3 R = reflect(-V, N), low = g.rgb * uBounceK * 1.3 + uSkyLow * 0.9; float up = smoothstep(-0.35, 0.2, R.y), occ = mix(0.35, 1.0, g.a);
  vec3 ev = mix(low, gfxEnv(R, s.rough) * occ, up); float el = gfxLum(ev); ev = mix(ev, vec3(el * (0.62 + 1.1 * el)), s.metal * 0.78); // 金属别照成天蓝：金子在哪种天下都得是金子
  vec3 spec = f0 * sp * uSunCol * sh * clamp(nl * 1.4, 0.0, 1.0) + ev * (f0 + (max(vec3(1.0 - s.rough), f0) - f0) * f5) + f0 * gfxLamp(w, R, 0.0) * (1.0 - s.rough);
  spec += s.c * s.metal * (uSunCol * lit * 0.12 + gfxAmb(N, g) * 0.22); // 金属垫一层宽的底色：阴天没东西可照，金子也别发褐
  if (s.coat > 0.004) { float b = nh * nh * -0.99 + 1.0; spec += s.coat * (min(0.0026 / (b * b), 10.0) * 0.18 * uSunCol * sh * step(0.0, nl) + mix(low, gfxEnv(R, 0.06) * occ, up) * (0.05 + 0.95 * f5)); }
  float rk = smoothstep(0.42, 1.0, fr) * s.rim * clamp(N.y * 0.6 + 0.55, 0.0, 1.0); vec3 rim = (s.c * 0.7 + 0.16) * (uSkySide * 0.75 + uSunCol * 0.4 * sh * clamp(nl + 0.6, 0.0, 1.0)) * rk * occ;
  float la = gfxLum(amb), ld = gfxLum(dir); return vec4(dir + amb + spec + rim, mix(0.78, 1.0, la / (la + ld + 0.001)) * (1.0 - 0.45 * s.metal));
}
#endif
`;
/** 着色器最后一步：先加雾。HDR 目标里原样写，直接画屏幕（老机器）时顺带调色 */
THREE.ShaderChunk.gfx_pars = GFX_PARS;
THREE.ShaderChunk.gfx_out = /* glsl */`
  gl_FragColor.rgb = min(max(gl_FragColor.rgb, 0.0), 64.0); /* 坏值别进渲染目标：一个无穷大，泛光能糊掉半屏 */
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`;

/* ———— 天空：一段 GLSL，天幕和反射用的小立方图是同一片天 ———— */
export const SKY = { uZen: { value: C3(0x3f8fe6) }, uHor: { value: C3(0xd4ecff) }, uLow: { value: C3(0x4aa3ea) }, uCldA: { value: C3(0xffffff) }, uCldB: { value: C3(0xb4cdf0) }, uCldR: { value: C3(0x101010) } };
export const GFX_SKY = /* glsl */`
uniform vec3 uZen, uHor, uLow, uCldA, uCldB;
vec3 gfxSky(vec3 d, float sun) {
  vec3 c = mix(uHor, uZen, pow(clamp(d.y, 0.0, 1.0), 0.6)); c = mix(c, uLow, smoothstep(0.02, -0.4, d.y));
  float n = texture(uNoise, d * vec3(0.32, 0.5, 0.32) + 0.13).r * 0.65 + texture(uNoise, d * vec3(0.9, 1.4, 0.9) + 0.4).r * 0.35, k = smoothstep(0.5, 0.66, n) * smoothstep(-0.15, 0.2, d.y);
  float s = max(dot(d, uSunDir), 0.0); c = mix(c, mix(uCldB, uCldA, smoothstep(0.5, 0.8, n + s * 0.15)) * 1.15, k * 0.85);
  return c + uSunCol * (pow(s, 6.0) * 0.12 + pow(s, 40.0) * 0.5 + pow(s, 600.0) * 16.0) * sun;
}`;
/** 反射用的天空立方图，带逐级模糊（自动 mip）。天色一变就重画 */
export class SkyCube {
  constructor(half) {
    this.rt = new THREE.WebGLCubeRenderTarget(64, { type: half ? THREE.HalfFloatType : THREE.UnsignedByteType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    this.cam = new THREE.CubeCamera(0.1, 10, this.rt); this.sc = new THREE.Scene(); const m = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.ShaderMaterial({ side: THREE.BackSide, depthTest: false, depthWrite: false, uniforms: gfxUniforms(SKY), vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: `varying vec3 vD; #include <gfx_pars>\n${GFX_SKY}\nvoid main(){ gl_FragColor = vec4(min(gfxSky(normalize(vD), 1.0), vec3(24.0)), 1.0); }`.replace('vD; #', 'vD;\n#') })); m.frustumCulled = false; this.sc.add(m); this.dirty = true; U.uEnv.value = null;
  }
  update(r) { if (!this.dirty) return; this.dirty = false; U.uEnv.value = null; const t = r.toneMapping, o = r.getRenderTarget(); r.toneMapping = THREE.NoToneMapping; this.cam.update(r, this.sc); r.toneMapping = t; r.setRenderTarget(o); U.uEnv.value = this.rt.texture; }
}
