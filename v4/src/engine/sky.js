// 岛外头的一切：云海、雾里的远岛、偶尔飞过的鸟、空气里的浮尘和萤火。
// 云海是真有高低的：一张菜花云的高低图，视线一步步走下去撞到哪儿算哪儿，再朝太阳走几步看有没有挡着。只画小小一张（三分之一到五分之一分辨率），
// 正式画的时候放大贴上去——云本来就软，看不出来，全屏那一遍只采一下。
import * as THREE from 'three';
import { U, SKY, GFX_SKY, gfxUniforms } from './light.js';
import { Motes } from './motes.js';
import { cloud } from './bake.js';
import { merge, cone, sph, lathe } from './geo.js';
import { RNG } from './util.js';
const V = /* glsl */`varying vec3 vD; void main(){ vec4 a = inverse(projectionMatrix) * vec4(position.xy, 1.0, 1.0); vD = mat3(inverse(viewMatrix)) * (a.xyz / a.w); gl_Position = vec4(position.xy, 1.0, 1.0); }`;
const F = /* glsl */`
varying vec3 vD;
#include <gfx_pars>
${GFX_SKY}
uniform sampler2D uPuff; uniform vec3 uCldR; uniform vec4 uSea; uniform float uN;
const float TOP = -11.5, LOW = -21.0;
/** 两层花样各走各的，取高的：云会慢慢变形，也看不出是一块贴图铺开的 */
vec4 A, B; float puff(vec2 p) { A = textureLod(uPuff, (p + uCloud.xy) / 66.0, 0.6); B = textureLod(uPuff, (vec2(p.y, -p.x) + uCloud.xy * vec2(-0.5, 0.9) + 21.0) / 47.0, 1.0); return max(A.r, B.r * 0.72); }
float soft(vec2 p) { return max(textureLod(uPuff, (p + uCloud.xy) / 66.0, 2.6).r, textureLod(uPuff, (vec2(p.y, -p.x) + uCloud.xy * vec2(-0.5, 0.9) + 21.0) / 47.0, 2.6).r * 0.72); }
/** 岛的影子落在云上 */
float shade(vec2 p, float y) { vec2 q = p + uSunDir.xz / uSunDir.y * (-1.5 - y); float s = 0.0; for (int i = 0; i < 2; i++) { vec2 a = (q - uGIBox[i].xy) * uGIBox[i].zw, e = min(a, 1.0 - a); s = max(s, smoothstep(-0.1, 0.4, min(e.x, e.y))); } return 1.0 - s * 0.3; }
void main() {
  vec3 d = normalize(vD); if (d.y > -0.05) { gl_FragColor = vec4(sqrt(min(gfxSky(d, 1.0), 4.0) * 0.25), 1.0); return; }
  vec2 r = d.xz / -d.y, o = cameraPosition.xz + r * cameraPosition.y; float H = TOP - LOW, y = TOP, dy = H / uN, y0 = TOP, h = 0.0; vec2 p = o;
  for (float i = 1.0; i < 20.0; i++) { if (i > uN) break; y = TOP - dy * i; p = o - r * y; h = LOW + puff(p) * H; if (h > y) { float a = y, b = y0; for (int j = 0; j < 3; j++) { y = (a + b) * 0.5; p = o - r * y; h = LOW + puff(p) * H; if (h > y) a = y; else b = y; } float ha = LOW + puff(o - r * a) * H - a, hb = b - LOW - puff(o - r * b) * H; y = mix(a, b, clamp(ha / max(ha + hb, 1e-4), 0.0, 1.0)); p = o - r * y; h = LOW + puff(p) * H; break; } y0 = y; }
  float n = clamp((h - LOW) / H, 0.0, 1.0), far = clamp(length(p - uFocus.xz) / 80.0, 0.0, 1.0), sel = smoothstep(-0.05, 0.05, A.r - B.r * 0.72);
  /* 云缝底下：更深处的蓝，再垫一层很淡的薄云 */
  vec2 q = o + r * 46.0; vec4 t = textureLod(uPuff, (q + uCloud.xy * 0.4) / 120.0, 1.5); float hz = texture(uNoise, vec3(q * 0.008, 0.6)).r; vec3 deep = mix(uLow, uHaze, 0.12 + 0.3 * hz + 0.4 * far); deep = mix(deep, mix(uCldB, uCldA, 0.35 + t.a * 0.4), smoothstep(0.05, 0.6, t.r) * 0.32) * shade(q, -46.0);
  /* 云面：坡度给明暗，朝太阳走几步给影子，褶子里压暗，越高越亮 */
  vec2 g = mix(vec2(1.0 - B.b * 2.0, B.g * 2.0 - 1.0), A.gb * 2.0 - 1.0, sel); float cav = mix(B.a, A.a, sel); vec3 N = normalize(vec3(-g.x, 0.75, -g.y)); vec2 L = uSunDir.xz / uSunDir.y; float sh = 0.0;
  for (float i = 1.0; i < 4.5; i++) { float z = i * i * 0.42; sh = max(sh, (LOW + soft(p + L * z) * H - (h + z)) / (0.8 + z * 0.5)); } sh = 1.0 - clamp(sh, 0.0, 1.0) * 0.75;
  float nl = dot(N, uSunDir), lit = clamp(nl * 0.75 + 0.3, 0.0, 1.0) * sh * (0.72 + 0.4 * n) * (0.62 + 0.76 * cav); vec3 c = mix(uCldB, uCldA, smoothstep(0.08, 1.02, lit)); c *= 0.94 + 0.12 * n;
  float thin = 1.0 - smoothstep(0.02, 0.3, n); c += uCldR * (thin * 0.55 + pow(1.0 - clamp(N.y, 0.0, 1.0), 1.5) * clamp(nl + 0.25, 0.0, 1.0)) * sh; /* 薄的边透着光：傍晚就是一圈金边 */
  c *= shade(p, y); float a = smoothstep(0.1, 0.32, n); c = mix(c, uHaze, clamp(uSea.y + 0.4 * far * far + 0.12 * (1.0 - n), 0.0, 1.0)); c = mix(deep, c, a * 0.96);
  gl_FragColor = vec4(sqrt(min(c, 4.0) * 0.25), a);
}`;
/** 贴上屏：放大云海，云缝里撒星光倒影 */
const F2 = /* glsl */`
varying vec3 vD; uniform sampler2D tSky; uniform vec2 uView; uniform vec4 uSea;
#include <gfx_pars>
/** 三次样条放大（借硬件双线性，只采四下）：小图里一格一格的硬边揉成软边，云缝才没有锯齿台阶 */
vec4 soft4(vec2 uv) { vec2 z = vec2(textureSize(tSky, 0)), p = uv * z - 0.5, f = fract(p), i = floor(p), f2 = f * f, f3 = f2 * f, w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0, w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0, w3 = f3 / 6.0, g0 = w0 + w1, g1 = 1.0 - g0, a = (i - 0.5 + w1 / g0) / z, b = (i + 1.5 + w3 / g1) / z; return (texture(tSky, a) * g0.x + texture(tSky, vec2(b.x, a.y)) * g1.x) * g0.y + (texture(tSky, vec2(a.x, b.y)) * g0.x + texture(tSky, b) * g1.x) * g1.y; }
void main() {
  vec4 s = soft4(gl_FragCoord.xy / uView); vec3 c = s.rgb * s.rgb * 4.0, d = normalize(vD);
  if (uSea.x > 0.01 && d.y < -0.05) { vec2 p = cameraPosition.xz + d.xz / -d.y * (cameraPosition.y + 60.0); for (float i = 0.0; i < 2.0; i++) { vec2 q = p / (2.3 - i * 0.9) + i * 17.3, g = floor(q), f = fract(q) - 0.5; vec3 h = fract(sin(vec3(dot(g, vec2(127.1, 311.7)), dot(g, vec2(269.5, 183.3)), dot(g, vec2(419.2, 371.9)))) * 43758.5); float k = step(0.74, h.z) * (0.45 + 0.55 * sin(uTime * (0.7 + h.x * 2.0) + h.y * 30.0)); vec2 e = f - (h.xy - 0.5) * 0.7; c += vec3(0.75, 0.86, 1.0) * k * (0.5 + h.x) * smoothstep(0.1, 0.0, length(e * vec2(1.0, 0.8))) * (1.0 - s.a) * uSea.x; } }
  gl_FragColor = vec4(c, 0.0);
  #include <gfx_out>
}`;
/** 远处的小岛：草顶、一座带草檐的石峰、几团树，底下石头收成长长的尖。大半泡在雾里 */
function farGeo() {
  const R = new RNG(9), P = [], wob = (g, k, sd) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), a = Math.atan2(z, x), f = 1 + k * (Math.sin(a * 3 + sd) * 0.6 + Math.sin(a * 5 + sd * 2.3) * 0.4); p.setX(i, x * f); p.setZ(i, z * f); } g.computeVertexNormals(); return g; };
  const H = (x, z, s, sd) => P.push({ g: wob(lathe([[0.001, 0.5], [0.9, 0.46], [1.7, 0.34], [2.25, 0.12], [2.42, -0.12], [2.2, -0.36]].map(([r, y]) => [r * s, y * s]), 20), 0.13, sd), c: 0x4f8c48, ct: 0xb4dc80, p: [x, 0, z] }, { g: wob(lathe([[2.12, -0.3], [2.2, -0.9], [1.7, -1.5], [1.6, -2.3], [0.95, -3.6], [0.7, -5.0], [0.02, -7.6]].map(([r, y]) => [r * s, y * s]), 13), 0.16, sd), c: 0x54466c, ct: 0xb08c78, p: [x, 0, z], flat: true });
  H(0, 0, 1, 1); H(3.7, 1.0, 0.44, 4); H(-3.3, 1.5, 0.3, 7);
  for (const [x, z, r, h, sd] of [[-0.7, -0.6, 0.95, 1.9, 2], [0.1, -0.95, 0.6, 1.2, 5]]) P.push({ g: wob(lathe([[0.001, h], [r * 0.32, h * 0.97], [r * 0.5, h * 0.6], [r * 0.8, h * 0.5], [r, 0]].map(([q, y]) => [q, y]), 9), 0.14, sd), c: 0x7c6c8c, ct: 0xd8c4b8, p: [x, 0.3, z], flat: true }, { g: sph(r * 0.42, 9, 5), c: 0x5c9c4c, ct: 0xb4dc80, p: [x, 0.3 + h, z], s: [1.1, 0.4, 1.1] });
  for (const [cx, cz, n, q, y] of [[1.05, 0.15, 7, 0.62, 0.38], [-1.2, 0.85, 5, 0.45, 0.34], [3.7, 0.95, 3, 0.3, 0.16]]) for (let i = 0; i < n; i++) { const a = i * 2.4, r = q * Math.sqrt(i / n), s = R.range(0.75, 1.15); P.push({ g: sph(0.36 * s, 8, 6), c: 0x336c44, ct: 0x8cc864, p: [cx + Math.cos(a) * r, y + 0.26 * s, cz + Math.sin(a) * r] }); } return merge(P);
}
const birdGeo = () => { const g = new THREE.BufferGeometry(), p = [], w = []; for (const k of [1, -1]) { p.push(0, 0, 0.16, k * 0.5, 0, 0.08, 0, 0, -0.14, k * 0.5, 0, 0.08, k * 0.46, 0, -0.1, 0, 0, -0.14, k * 0.5, 0, 0.08, k * 1.05, 0, -0.16, k * 0.46, 0, -0.1); w.push(0, 0.5, 0, 0.5, 0.5, 0, 0.5, 1, 0.5); } p.push(0, 0.01, 0.34, 0.07, 0.01, 0, -0.07, 0.01, 0, 0.07, 0.01, 0, 0, 0.01, -0.36, -0.07, 0.01, 0); w.push(0, 0, 0, 0, 0, 0); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); g.setAttribute('aW', new THREE.BufferAttribute(new Float32Array(w), 1)); return g; };
const SOFT = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor };
const FR = new THREE.Frustum(), PV = new THREE.Matrix4();
export class Sky {
  constructor(scene, half = false) {
    const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: half ? THREE.HalfFloatType : THREE.UnsignedByteType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); const uS = this.uSea = { value: new THREE.Vector4(0, 0.2, 0, 0) };
    const lo = this.lo = new THREE.Mesh(tri, new THREE.ShaderMaterial({ uniforms: gfxUniforms({ ...SKY, uPuff: { value: cloud() }, uSea: uS, uN: { value: 14 } }), vertexShader: V, fragmentShader: F, depthTest: false, depthWrite: false, toneMapped: false })); lo.frustumCulled = false; this.sc = new THREE.Scene(); this.sc.add(lo);
    const m = this.back = new THREE.Mesh(tri, new THREE.ShaderMaterial({ uniforms: gfxUniforms({ tSky: { value: this.rt.texture }, uSea: uS }), vertexShader: V, fragmentShader: F2, depthWrite: false })); m.frustumCulled = false; m.renderOrder = 900; scene.add(m); // 实心的里头最后画：岛挡住的地方不用算
    // 远岛：世界里按大格子撒好，镜头走到哪儿就摆哪儿附近的
    const fm = this.far = new THREE.InstancedMesh(farGeo(), new THREE.ShaderMaterial({ ...SOFT, depthWrite: true, vertexColors: true, uniforms: gfxUniforms({ uCldB: SKY.uCldB }), vertexShader: 'varying vec3 vW, vN, vC; varying float vY; void main(){ mat4 m = modelMatrix * instanceMatrix; vec4 w = m * vec4(position, 1.0); vW = w.xyz; vN = mat3(m) * normal; vC = color; vY = position.y; gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: `varying vec3 vW, vN, vC; varying float vY; uniform vec3 uCldB;
      #include <gfx_pars>
      void main(){ vec3 n = normalize(vN); vec3 c = vC * (uSunCol * clamp(dot(n, uSunDir), 0.0, 1.0) + mix(uSkySide, uSkyUp, n.y * 0.5 + 0.5)); c = mix(c, mix(uHaze, uCldB, 0.35), 0.62 + clamp(-9.0 - vW.y, 0.0, 8.0) * 0.035); gl_FragColor = vec4(c, smoothstep(-6.6, -2.2, vY));
        #include <gfx_out>
      }` }), 14); fm.frustumCulled = false; fm.renderOrder = 1; scene.add(fm);
    // 鸟：半分钟过一队
    const bm = this.birds = new THREE.InstancedMesh(birdGeo(), new THREE.ShaderMaterial({ ...SOFT, side: THREE.DoubleSide, uniforms: gfxUniforms({ uCldA: SKY.uCldA }), vertexShader: 'attribute float aW; varying float vH; uniform float uTime; void main(){ float id = float(gl_InstanceID), f = sin(uTime * (7.0 + id * 0.35) + id * 1.9) * smoothstep(-0.5, 0.4, sin(uTime * 0.8 + id * 1.3)); vec3 p = position; p.y += aW * aW * (f * 0.55 + 0.12); p.x *= 1.0 - aW * abs(f) * 0.16; vH = f * aW; gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(p, 1.0); }', fragmentShader: 'varying float vH; uniform vec3 uHaze, uCldA, uSunCol; void main(){ gl_FragColor = vec4(mix(uHaze * vec3(0.3, 0.36, 0.5), uCldA * 0.8, clamp(0.22 + 0.4 * vH, 0.0, 0.6)), 0.85);\n#include <gfx_out>\n}' }), 7); bm.frustumCulled = false; bm.renderOrder = 2; bm.visible = false; scene.add(bm); this.bt = 9; this.M = new THREE.Matrix4(); this.Q = new THREE.Quaternion(); this.P = new THREE.Vector3(); this.S = new THREE.Vector3(); this.UP = new THREE.Vector3(0, 1, 0);
    this.flies = new Motes(scene); this.motes = this.flies.mesh; this.uM = this.flies.uM; this.uBox = this.flies.uBox; // 浮尘和萤火在 motes.js
  }
  update(dt, box) {
    const c = U.uCloud.value, f = U.uFocus.value, { M, Q, P, S } = this; c.x += dt * 0.32; c.y += dt * 0.14; if (box) this.uBox.value.set((box.x0 + box.x1) / 2, (box.z0 + box.z1) / 2, box.x1 - box.x0 + 8, box.z1 - box.z0 + 8);
    const D = 27, gx = Math.round(f.x / D), gz = Math.round(f.z / D), key = gx + ',' + gz; if (key !== this.key) { this.key = key; const L = this.isles = []; for (let j = -1; j <= 1; j++) for (let i = -2; i <= 2; i++) { if (L.length >= 14) break; const X = gx + i, Z = gz + j, R = new RNG((X * 7919 + Z * 104729 + 13) >>> 0); if (R.chance(0.18)) continue; const s = R.range(0.55, 1.15); M.compose(P.set((X + R.range(-0.4, 0.4)) * D, R.range(-13, -8.5), (Z + R.range(-0.4, 0.4)) * D - 5), Q.setFromAxisAngle(this.UP, R.range(0, 6.28)), S.set(s, s, s)); L.push({ m: M.clone(), b: new THREE.Sphere(new THREE.Vector3(P.x, P.y - 2.4 * s, P.z), 7 * s) }); } this.seen = -1; }
    this.bt += dt; const T = 34, k = (this.bt % T) / 13, bv = this.birds.visible = k < 1; if (bv) { const o = Math.floor(this.bt / T), R = new RNG(o * 77 + 5), a = R.range(0.15, 0.9) + (R.chance(0.5) ? Math.PI : 0), dx = Math.cos(a), dz = -Math.sin(a), sx = f.x + R.range(-7, 7), sz = f.z + R.range(-5, 5), y = R.range(-6.5, -4); Q.setFromAxisAngle(this.UP, Math.atan2(dx, dz)); for (let i = 0; i < 7; i++) { const b = (i + 1) >> 1, sd = i & 1 ? 1 : -1, e = (k - 0.5) * 78 - b * 1.25 - 0.3 * Math.sin(i * 7), w = sd * b * 1.05; this.birds.setMatrixAt(i, M.compose(P.set(sx + dx * e - dz * w, y + Math.sin(this.bt * 0.9 + i) * 0.25, sz + dz * e + dx * w), Q, S.setScalar(0.62 + 0.06 * Math.sin(i * 3)))); } this.birds.instanceMatrix.needsUpdate = true; }
  }
  /** 一座远岛两千多片，周围摆着十来座，镜头里往往只有三四座：看不见的不画。看得见的没变就不重传 */
  cull(cam) {
    cam.updateMatrixWorld(); FR.setFromProjectionMatrix(PV.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); let bits = 0; const L = this.isles ?? []; for (let i = 0; i < L.length; i++) if (FR.intersectsSphere(L[i].b)) bits |= 1 << i;
    if (bits === this.seen) return; this.seen = bits; let n = 0; for (let i = 0; i < L.length; i++) if (bits >> i & 1) this.far.setMatrixAt(n++, L[i].m); this.far.count = n; this.far.instanceMatrix.needsUpdate = true;
  }
  /** 正式画之前，先把云海画到小图上 */
  draw(r, cam, tier) { this.cull(cam); const v = U.uView.value, k = tier === 'high' ? 3 : tier === 'mid' ? 4 : 5, w = Math.max(8, Math.ceil(v.x / k)), h = Math.max(8, Math.ceil(v.y / k)); if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h); this.lo.material.uniforms.uN.value = tier === 'high' ? 15 : tier === 'mid' ? 11 : 8; const o = r.getRenderTarget(), t = r.toneMapping, s = r.shadowMap.autoUpdate; r.toneMapping = THREE.NoToneMapping; r.shadowMap.autoUpdate = false; r.setRenderTarget(this.rt); r.render(this.sc, cam); r.setRenderTarget(o); r.toneMapping = t; r.shadowMap.autoUpdate = s; }
}
