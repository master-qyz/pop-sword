// 后期管线：场景画进 HDR 多重采样目标 → 半分辨率环境光遮蔽 → 四分之一分辨率起的多级泛光（顺带光柱）→ 合成、调色、上屏。
// 雾不在这儿做：每个材质自己加，半透明的才不会被身后的虚空吃掉。遮蔽靠 alpha 通道认路：材质把"该吃多少遮蔽"写进 alpha。
import * as THREE from 'three';
import { U, GFX_PARS } from './light.js';
const HALF = THREE.HalfFloatType, V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
/** 三档。px 最多画多少像素，msaa 采样数（二倍屏上一律两个，像素本来就密，省下五十多兆显存），ao [方向数, 步数]，bloom 泛光级数，map 阴影贴图边长 */
export const TIERS = {
  high: { px: 2.4e6, msaa: 4, ao: [2, 4], bloom: 5, shaft: 1, map: 2048, pcf: 1, motes: 90 },
  mid: { px: 1.5e6, msaa: 4, ao: [2, 2], bloom: 4, shaft: 1, map: 1536, pcf: 1, motes: 60 },
  low: { px: 0.95e6, msaa: 2, ao: null, bloom: 3, shaft: 0, map: 1024, pcf: 0, motes: 30 },
};
/** 自动档沿着这把梯子上下走 */
const SAVE = 'pop-sword-v4-gfx', LADDER = [['high', 1], ['high', 0.8], ['mid', 1], ['mid', 0.8], ['low', 1], ['low', 0.75]];
const FSV = 'out vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }', HEAD = 'precision highp float; precision highp int; precision highp sampler2D; precision highp samplerCube;\nin vec2 vUv; out vec4 oC;\n';
/** 机器能不能画半浮点目标（HDR）。先拿一张小画布试，不行就走直接画屏幕那条老路 */
export function probe() {
  try { const c = document.createElement('canvas'), g = c.getContext('webgl2'); if (!g) return { half: false, max: 0 }; const ok = g.getExtension('EXT_color_buffer_float') || g.getExtension('EXT_color_buffer_half_float'); let half = false, max = 0; if (ok) { const t = g.createTexture(); g.bindTexture(g.TEXTURE_2D, t); g.texStorage2D(g.TEXTURE_2D, 1, g.RGBA16F, 4, 4); const f = g.createFramebuffer(); g.bindFramebuffer(g.FRAMEBUFFER, f); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, t, 0); half = g.checkFramebufferStatus(g.FRAMEBUFFER) === g.FRAMEBUFFER_COMPLETE; const s = g.getInternalformatParameter(g.RENDERBUFFER, g.RGBA16F, g.SAMPLES); max = s?.length ? Math.max(...s) : 0; } g.getExtension('WEBGL_lose_context')?.loseContext(); return { half, max }; } catch { return { half: false, max: 0 }; }
}
const pass = (uniforms, frag, defines = {}) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms, defines, vertexShader: 'in vec3 position; ' + FSV, fragmentShader: HEAD + frag, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
const NOISE = 'float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }\n';
const DEPTH = 'uniform sampler2D tDepth; uniform vec4 uProj; /* 1/P00, 1/P11, near, far */ float lin(float d){ return uProj.z * uProj.w / (uProj.w - d * (uProj.w - uProj.z)); }\n';

/* 半分辨率 GTAO：沿几个方向找地平线，按余弦积分。法线从深度重建（挑近的那边，边缘不糊） */
const AO = NOISE + DEPTH + /* glsl */`
uniform vec2 uTexel; uniform vec4 uAO; /* 半径(米) 方向数 步数 力度 */
vec3 pos(vec2 u, float z){ return vec3((u * 2.0 - 1.0) * uProj.xy * z, -z); }
/* 位置按真正取到的那个深度像素的正中心算。差半个像素，斜着看的平地就会冒出一道道横条 */
vec3 at(vec2 u){ vec2 q = uTexel * 0.5; u = (floor(u / q) + 0.5) * q; return pos(u, lin(textureLod(tDepth, u, 0.0).r)); }
void main(){
  float d0 = textureLod(tDepth, vUv, 0.0).r; if (d0 > 0.99999) { oC = vec4(1.0, 400.0, 0.0, 1.0); return; } vec3 P = at(vUv);
  vec3 r = at(vUv + vec2(uTexel.x, 0.0)), l = at(vUv - vec2(uTexel.x, 0.0)), t = at(vUv + vec2(0.0, uTexel.y)), b = at(vUv - vec2(0.0, uTexel.y));
  vec3 dx = abs(r.z - P.z) < abs(P.z - l.z) ? r - P : P - l, dy = abs(t.z - P.z) < abs(P.z - b.z) ? t - P : P - b, N = normalize(cross(dx, dy)), V = normalize(-P);
  float R = uAO.x / -P.z / uProj.y * 0.5; vec2 asp = vec2(uTexel.x / uTexel.y, 1.0); float px = R / uTexel.y; if (px < 1.5) { oC = vec4(1.0, -P.z, 0.0, 1.0); return; }
  vec2 fc = floor(gl_FragCoord.xy); float n1 = ign(fc), n2 = fract(0.25 * mod(fc.y - fc.x, 4.0) + 0.125 * mod(fc.x, 2.0)), sum = 0.0;
  for (int i = 0; i < 3; i++) { if (float(i) >= uAO.y) break; float a = (float(i) + n1) / uAO.y * 3.14159265; vec2 w = vec2(cos(a), sin(a)); vec3 D = vec3(w, 0.0), oD = D - V * dot(D, V), ax = normalize(cross(D, V)), pN = N - ax * dot(N, ax); float pl = length(pN) + 1e-5, cn = clamp(dot(pN, V) / pl, -1.0, 1.0), nn = sign(dot(oD, pN)) * acos(cn); vec2 hz = vec2(cos(nn - 1.5707963), cos(nn + 1.5707963)), lo = hz;
    for (int j = 0; j < 4; j++) { if (float(j) >= uAO.z) break; float s = (float(j) + n2) / uAO.z; s = max(s * s, 1.3 / px * (float(j) + 1.0) * 0.6); vec2 o = w * asp * R * s; vec3 A = at(vUv - o) - P, B = at(vUv + o) - P; float la = length(A) + 1e-4, lb = length(B) + 1e-4, fa = clamp(1.25 - la / uAO.x, 0.0, 1.0), fb = clamp(1.25 - lb / uAO.x, 0.0, 1.0); fa *= smoothstep(0.025, 0.13, dot(A, N)); fb *= smoothstep(0.025, 0.13, dot(B, N)); /* 高出地面不到一拃的（草叶、碎叶、沟沿）不算遮挡：平地要干净 */ hz.x = max(hz.x, mix(lo.x, dot(A, V) / la, fa)); hz.y = max(hz.y, mix(lo.y, dot(B, V) / lb, fb)); }
    float h0 = -acos(clamp(hz.x, -1.0, 1.0)), h1 = acos(clamp(hz.y, -1.0, 1.0)); h0 = nn + clamp(h0 - nn, -1.5707963, 1.5707963); h1 = nn + clamp(h1 - nn, -1.5707963, 1.5707963); sum += pl * ((cn + 2.0 * h0 * sin(nn) - cos(2.0 * h0 - nn)) + (cn + 2.0 * h1 * sin(nn) - cos(2.0 * h1 - nn))) * 0.25; }
  float ao = clamp(sum / uAO.y, 0.0, 1.0); if (!(ao >= 0.0)) ao = 1.0; oC = vec4(pow(ao, uAO.w), -P.z, 0.0, 1.0);
}`;
/* 双边模糊：深度差得远的不掺 */
const BLUR = /* glsl */`uniform sampler2D tAO; uniform vec2 uStep; void main(){ vec2 c = textureLod(tAO, vUv, 0.0).rg; float s = c.r * 1.2, w = 1.2; for (int i = 1; i <= 3; i++) { vec2 o = uStep * float(i); float g = 1.1 - float(i) * 0.25; vec2 a = textureLod(tAO, vUv + o, 0.0).rg, b = textureLod(tAO, vUv - o, 0.0).rg; float wa = g * max(0.0, 1.0 - abs(a.g - c.g) * 3.5), wb = g * max(0.0, 1.0 - abs(b.g - c.g) * 3.5); s += a.r * wa + b.r * wb; w += wa + wb; } oC = vec4(s / w, c.g, 0.0, 1.0); }`;
/* 四分之一分辨率：rgb 挑出真亮的，a 沿视线数一数有几段空气被太阳照着（光柱），云缝用噪声当 */
const PRE = GFX_PARS.replace(/uniform mat4 uSunMat/, 'uniform vec3 cameraPosition; uniform mat4 uSunMat').replace(/uniform highp sampler2DShadow/, 'uniform highp sampler2DShadow') + NOISE + DEPTH + /* glsl */`
uniform sampler2D tCol; uniform vec2 uTexel; uniform vec4 uCut; uniform mat4 uCam;
vec3 tap(vec2 o){ vec3 c = min(max(texture(tCol, vUv + o * uTexel).rgb, 0.0), 24.0); return c / (1.0 + max(c.r, max(c.g, c.b)) * 0.25); }
void main(){
  vec3 c = (tap(vec2(-1.0, -1.0)) + tap(vec2(1.0, -1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0, 1.0))) * 0.25; if (!(c.r + c.g + c.b >= 0.0)) c = vec3(0.0); float m = max(c.r, max(c.g, c.b)); c /= max(1e-3, 1.0 - m * 0.25); m = max(c.r, max(c.g, c.b)); float k = clamp(m - uCut.x + uCut.y, 0.0, 2.0 * uCut.y); k = max(k * k / (4.0 * uCut.y + 1e-4), m - uCut.x) / max(m, 1e-4); float a = 0.0;
  if (uCut.z > 0.0) { float z = min(lin(textureLod(tDepth, vUv, 0.0).r), 90.0); vec3 v = vec3((vUv * 2.0 - 1.0) * uProj.xy, -1.0), d = mat3(uCam) * v, o = cameraPosition; float t1 = z, t0 = max(0.0, (o.y - 7.0) / max(1e-3, -d.y)); if (d.y < 0.0) t1 = min(t1, (o.y + 5.0) / -d.y); float j = ign(floor(gl_FragCoord.xy)); vec3 B = normalize(vec3(uSunDir.x, uSunDir.y * 0.42, uSunDir.z)), X = normalize(cross(B, vec3(0.0, 1.0, 0.0))), Y = cross(B, X); /* 光柱的花纹躺平一点：俯视着看，照真实仰角只剩一团团，看不出是一道道 */
    if (t1 > t0) { for (int i = 0; i < 6; i++) { vec3 w = o + d * mix(t0, t1, (float(i) + j) / 6.0), q = (uSunMat * vec4(w, 1.0)).xyz; float s = all(greaterThan(q, vec3(0.0))) && all(lessThan(q, vec3(1.0))) ? texture(uSunMap, q) : 1.0; float n = texture(uNoise, vec3(dot(w, X) * 0.15, dot(w, Y) * 0.06, uTime * 0.012)).r; a += s * smoothstep(0.47, 0.72, n) * exp(-max(0.0, w.y) * 0.12); } a = a / 6.0 * smoothstep(0.0, 7.0, t1 - t0); } }
  oC = vec4(c * k, a);
}`;
const DOWN = /* glsl */`uniform sampler2D tCol; uniform vec2 uTexel; void main(){ vec4 c = texture(tCol, vUv) * 4.0; vec2 h = uTexel; c += texture(tCol, vUv + h) + texture(tCol, vUv - h) + texture(tCol, vUv + vec2(h.x, -h.y)) + texture(tCol, vUv - vec2(h.x, -h.y)); oC = c * 0.125; }`;
const UP = /* glsl */`uniform sampler2D tCol, tLow; uniform vec2 uTexel; uniform float uMix; void main(){ vec2 h = uTexel; vec4 s = (texture(tLow, vUv + h) + texture(tLow, vUv - h) + texture(tLow, vUv + vec2(h.x, -h.y)) + texture(tLow, vUv - vec2(h.x, -h.y))) * 2.0 + (texture(tLow, vUv + vec2(h.x * 2.0, 0.0)) + texture(tLow, vUv - vec2(h.x * 2.0, 0.0)) + texture(tLow, vUv + vec2(0.0, h.y * 2.0)) + texture(tLow, vUv - vec2(0.0, h.y * 2.0))); s /= 12.0; vec4 c = texture(tCol, vUv); oC = vec4(c.rgb + s.rgb * uMix, mix(c.a, s.a, 0.93)); }`;
/** 色调映射（Khronos Neutral 改）：0.72 以下原色不动，往上收肩，只有很亮才往白里去。保饱和、不发灰 */
export const TONE = /* glsl */`vec3 gfxTone(vec3 c){ float x = min(c.r, min(c.g, c.b)), o = x < 0.08 ? x - 6.25 * x * x : 0.04; c -= o * 0.5; float p = max(c.r, max(c.g, c.b)); const float s = 0.7; if (p < s) return max(c, 0.0); float d = 1.0 - s, np = 1.0 - d * d / (p + d - s); c *= np / p; float g = 1.0 - 1.0 / (0.1 * (p - np) + 1.0); return mix(c, vec3(np, np * 0.97, np * 0.88), g); }\n`;
const GRADE = /* glsl */`uniform vec4 uGrade; uniform vec3 uLo, uHi; /* 增益 反差 饱和 暗角 */
vec3 gfxGrade(vec3 c){ c *= uGrade.x; float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c *= mix(uLo, uHi, smoothstep(0.02, 0.62, l)); c = max(mix(vec3(l), c, uGrade.z), 0.0); return pow(c * 5.0, vec3(uGrade.y)) * 0.2; }\n`;
const FINAL = NOISE + DEPTH + TONE + GRADE + /* glsl */`
uniform sampler2D tCol, tAO, tBloom; uniform vec2 uAOT; uniform vec3 uShaft; uniform vec4 uOn; /* 遮蔽 泛光 光柱 调试 */ uniform vec3 uAOC;
void main(){
  vec4 s = texture(tCol, vUv); vec3 c = min(max(s.rgb, 0.0), 64.0); if (!(c.r + c.g + c.b >= 0.0)) c = vec3(0.0); float ao = 1.0;
  if (uOn.x > 0.0 && s.a > 0.01) { float z = lin(textureLod(tDepth, vUv, 0.0).r); vec2 p = vUv / uAOT - 0.5, f = fract(p), b = (floor(p) + 0.5) * uAOT; vec4 w = vec4((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y); vec2 a0 = textureLod(tAO, b, 0.0).rg, a1 = textureLod(tAO, b + vec2(uAOT.x, 0.0), 0.0).rg, a2 = textureLod(tAO, b + vec2(0.0, uAOT.y), 0.0).rg, a3 = textureLod(tAO, b + uAOT, 0.0).rg; vec4 g = 1.0 / (0.04 + abs(vec4(a0.g, a1.g, a2.g, a3.g) - z)); w *= g; ao = dot(w, vec4(a0.r, a1.r, a2.r, a3.r)) / max(dot(w, vec4(1.0)), 1e-5);
    float k = clamp(s.a, 0.0, 1.0) * uOn.x; vec3 al = c / (max(c.r, max(c.g, c.b)) + 1e-3); vec3 t = pow(vec3(max(ao, 0.02)), 1.65 - al * 0.95) ; t = mix(uAOC * (1.0 - ao) * 0.3 + t, t, ao); c *= mix(vec3(1.0), t, k); } // 遮住的地方：自己的颜色更浓，不是发黑
  vec4 bl = texture(tBloom, vUv); c += bl.rgb * uOn.y + uShaft * bl.a * uOn.z;
  c = gfxTone(gfxGrade(c)); vec2 v = vUv - 0.5; c *= 1.0 - dot(v, v) * uGrade.w; c = clamp(c, 0.0, 1.0); c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  if (uOn.w > 0.5) c = uOn.w < 1.5 ? vec3(ao) : uOn.w < 2.5 ? bl.rgb : vec3(bl.a);
  oC = vec4(c + (ign(gl_FragCoord.xy) + ign(gl_FragCoord.xy + 47.0) - 1.0) / 255.0, 1.0);
}`;
export class Gfx {
  constructor(view, cap, lock) {
    this.view = view; this.hdr = cap.half; this.maxS = cap.max; this.lock = lock; this.step = lock ? LADDER.findIndex((q) => q[0] === lock) : this.recall(); this.r = view.renderer; this.stats = { calls: 0, tris: 0 }; this.debug = 0;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); this.tri = new THREE.Mesh(g); this.tri.frustumCulled = false; this.fs = new THREE.Scene(); this.fs.matrixWorldAutoUpdate = false; this.fs.add(this.tri); this.fc = new THREE.Camera();
    const tx = () => ({ value: new THREE.Vector2() }), t = () => ({ value: null }); this.uProj = { value: new THREE.Vector4() }; this.uCam = { value: new THREE.Matrix4() }; const dp = this.uDep = { value: null };
    this.g = { uGrade: { value: new THREE.Vector4(1, 1, 1, 0.3) }, uLo: { value: new THREE.Color(1, 1, 1) }, uHi: { value: new THREE.Color(1, 1, 1) } }; this.uShaft = { value: new THREE.Color(0, 0, 0) }; this.uAOC = { value: new THREE.Color(0.1, 0.12, 0.3) }; this.bloomK = 0.6;
    this.mAO = pass({ tDepth: dp, uProj: this.uProj, uTexel: tx(), uAO: { value: new THREE.Vector4(0.75, 2, 4, 2.2) } }, AO); this.mBlur = pass({ tAO: t(), uStep: tx() }, BLUR);
    this.mPre = pass({ ...U, tDepth: dp, uProj: this.uProj, cameraPosition: { value: V3() }, uCam: this.uCam, tCol: t(), uTexel: tx(), uCut: { value: new THREE.Vector4(1.02, 0.12, 1, 0) } }, PRE); this.mDown = pass({ tCol: t(), uTexel: tx() }, DOWN); this.mUp = pass({ tCol: t(), tLow: t(), uTexel: tx(), uMix: { value: 0.8 } }, UP);
    this.mFin = pass({ tDepth: dp, uProj: this.uProj, tCol: t(), tAO: t(), tBloom: t(), uAOT: tx(), uShaft: this.uShaft, uOn: { value: new THREE.Vector4() }, uAOC: this.uAOC, ...this.g }, FINAL);
    this.auto = { last: 0, buf: [], sum: 0, wait: 0, ok: 0, hold: 0, fails: 0, budget: 16.7, slow: 0, from: null, huge: 0, idle: 0, free: -1e9, jit: null, calm: 0, asked: 0, still: 0, touch: 0 }; document.addEventListener('visibilitychange', () => { this.rest(); }); for (const e of ['pointerdown', 'pointermove', 'keydown']) addEventListener(e, () => { this.auto.touch = performance.now(); }, { passive: true, capture: true });
    const cv = view.renderer.domElement; cv.addEventListener('webglcontextlost', () => this.note('画面断了一下，正在接回来')); cv.addEventListener('webglcontextrestored', () => { view.env.dirty = true; view.again(); this.rest(); }); // 显存被系统收走再还回来：着色器全得重编，走一遍开场那套异步预编，别把页面卡死
    if (new URLSearchParams(location.search).has('perf')) this.meter();
    if (!this.hdr) this.direct();
  }
  /** 没有半浮点目标的老机器：不走后期，色调映射和调色塞进每个材质的最后一步 */
  direct() { const c = THREE.ShaderChunk; c.tonemapping_pars_fragment = c.tonemapping_pars_fragment.replace(/vec3 CustomToneMapping\([^}]*\}/, `${TONE}vec3 CustomToneMapping( vec3 color ) { return gfxTone(color * 1.02); }`); this.r.toneMapping = THREE.CustomToneMapping; this.r.domElement.style.background = '#000'; } // 画布 alpha 是遮蔽权重，垫黑底免得透出网页
  get tier() { return LADDER[this.step][0]; }
  get T() { return TIERS[this.tier]; }
  /** 按档位和窗口算画布该多大（返回像素倍数） */
  ratio(w, h) { const d = Math.min(devicePixelRatio || 1, 2), k = this.lock ? 1 : LADDER[this.step][1]; return Math.min(d, Math.sqrt(this.T.px / (w * h))) * k; }
  /** 这一档每个像素采几个样 */
  get samples() { return Math.min((devicePixelRatio || 1) >= 1.75 ? 2 : this.T.msaa, this.maxS); }
  size(w, h) {
    const key = `${w} ${h} ${this.tier}`; if (key === this.key) return; this.key = key; // 平板转屏会连着喊好几遍，尺寸没变就别重建
    for (const k of ['rt', 'ao', 'ao2']) this[k]?.dispose(); this.rt?.depthTexture?.dispose(); for (const m of this.mips ?? []) { m.a.dispose(); m.b?.dispose(); } this.mips = []; this.W = w; this.H = h; if (!this.hdr) return; const T = this.T, mk = (w, h, o = {}) => new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), { type: HALF, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...o });
    this.rt = mk(w, h, { depthBuffer: true, samples: this.samples }); if (T.ao || T.shaft) { const d = this.rt.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); d.minFilter = d.magFilter = THREE.NearestFilter; } // 低档没人读深度，就不留
    const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2); if (T.ao) { const o = { format: THREE.RGFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }; this.ao = mk(hw, hh, o); this.ao2 = mk(hw, hh, o); } let a = Math.ceil(w / 4), b = Math.ceil(h / 4); for (let i = 0; i < T.bloom; i++) { this.mips.push({ a: mk(a, b), b: i < T.bloom - 1 ? mk(a, b) : null, w: a, h: b }); a = Math.ceil(a / 2); b = Math.ceil(b / 2); }
  }
  quad(m, rt) { this.tri.material = m; this.r.setRenderTarget(rt); this.r.render(this.fs, this.fc); }
  render(scene, cam) {
    const r = this.r, T = this.T, I = r.info; I.autoReset = false; I.reset(); if (!this.hdr) { r.setRenderTarget(null); r.autoClear = true; r.render(scene, cam); this.stats = { calls: I.render.calls, tris: I.render.triangles }; return; }
    r.autoClear = false; r.setRenderTarget(this.rt); r.setClearColor(0x000000, 0); r.clear(true, true, false); r.render(scene, cam);
    const p = cam.projectionMatrix.elements, { W, H } = this; this.uDep.value = this.rt.depthTexture ?? null; this.uProj.value.set(1 / p[0], 1 / p[5], cam.near, cam.far); this.uCam.value.copy(cam.matrixWorld); const F = this.mFin.uniforms;
    if (T.ao) { const u = this.mAO.uniforms; u.uTexel.value.set(1 / W, 1 / H).multiplyScalar(2); u.uAO.value.y = T.ao[0]; u.uAO.value.z = T.ao[1]; this.quad(this.mAO, this.ao); const b = this.mBlur.uniforms, x = 2 / W, y = 2 / H; b.tAO.value = this.ao.texture; b.uStep.value.set(x, 0); this.quad(this.mBlur, this.ao2); b.tAO.value = this.ao2.texture; b.uStep.value.set(0, y); this.quad(this.mBlur, this.ao); F.tAO.value = this.ao.texture; F.uAOT.value.set(1 / this.ao.width, 1 / this.ao.height); }
    const M = this.mips, n = M.length, P = this.mPre.uniforms; P.tCol.value = this.rt.texture; P.uTexel.value.set(1 / W, 1 / H); P.uCut.value.z = T.shaft; P.cameraPosition.value.copy(cam.position); this.quad(this.mPre, M[0].a);
    const d = this.mDown.uniforms, u = this.mUp.uniforms; for (let i = 1; i < n; i++) { d.tCol.value = M[i - 1].a.texture; d.uTexel.value.set(1 / M[i - 1].w, 1 / M[i - 1].h); this.quad(this.mDown, M[i].a); }
    let low = M[n - 1].a; for (let i = n - 2; i >= 0; i--) { u.tCol.value = M[i].a.texture; u.tLow.value = low.texture; u.uTexel.value.set(0.5 / M[i + 1].w, 0.5 / M[i + 1].h); this.quad(this.mUp, M[i].b); low = M[i].b; }
    F.tCol.value = this.rt.texture; F.tBloom.value = low.texture; F.uOn.value.set(T.ao ? 1 : 0, this.bloomK / n * 1.15, T.shaft, this.debug); this.quad(this.mFin, null); this.stats = { calls: I.render.calls, tris: I.render.triangles };
  }
  /** 上回稳在哪一级就从哪一级起步。头一回：小窗口从最高级起，大屏从第二级起，先流畅，跑得动再往上加 */
  recall() { try { const s = JSON.parse(localStorage.getItem(SAVE))?.step; if (Number.isInteger(s) && s >= 0 && s < LADDER.length) return s; } catch { /* 存不了就算了 */ } const d = Math.min(devicePixelRatio || 1, 2); return innerWidth * innerHeight * d * d > 1.6e6 ? 1 : 0; }
  /** 歇一下再量：刚换档、刚切回来的那几帧不作数 */
  rest(ms = 600) { const A = this.auto; A.wait = performance.now() + ms; A.buf.length = A.sum = A.idle = 0; }
  go(s, now) { const A = this.auto; this.step = Math.max(0, Math.min(LADDER.length - 1, s)); A.wait = now + 600; A.slow = A.ok = A.buf.length = A.sum = 0; A.still = now; this.view.resize(); }
  /**
   * 自动档：看真实帧时间。攒够 40 帧或 1.5 秒看一回，连着两回慢就降一级；稳稳跟上屏幕好一阵才试着升一级，升上去又慢就退回来、隔很久再试。
   * 返回 true 是"这一帧别画"：停画六帧只空转，空转也要 33 毫秒，才是系统锁了 30 帧（省电模式），不怪画面；空转很快，那 33 毫秒就是显卡慢、被屏幕节拍取整出来的，接着降。
   */
  watch(now) {
    const A = this.auto, last = LADDER.length - 1, dt = now - A.last; A.last = now; this.seen?.(now, dt); if (this.lock || document.hidden || dt <= 0) { A.buf.length = A.sum = 0; return false; }
    if (dt > 250) { A.buf.length = A.sum = 0; if (++A.huge < 4) return false; A.huge = 0; if (this.step < last) this.go(this.step < 4 ? 4 : last, now); return false; } A.huge = 0; // 偶尔一下是切页、断点；连着四下就是真慢，直接跳到低档
    if (A.idle > 0) { A.ib.push(dt); if (--A.idle) return true; const m = A.ib.slice(2).sort((p, q) => p - q)[2], locked = m > 28; A.asked = now; A.buf.length = A.sum = 0; if (locked) { if (A.budget < 20) { A.budget = 33.4; if (A.from) this.go(A.from.step, now); } } else { A.budget = 16.7; A.free = now; } A.from = null; A.wait = now + 200; return false; }
    if (now < A.wait) return false; if (A.budget > 20 && now - A.asked > 45000 && now - A.touch > 3000) return this.spin(); // 省电模式可能关了：没人碰的时候再问一回
    A.buf.push(dt); A.sum += dt; if (A.buf.length < 40 && (A.sum < 1500 || A.buf.length < 5)) return false;
    const b = A.buf.splice(0).sort((p, q) => p - q), n = b.length, mid = b[n >> 1], hi = b[Math.floor(n * 0.86)], lo = b[Math.floor(n * 0.1)]; A.sum = 0; if (A.budget > 20 && mid < 20) A.budget = 16.7;
    const miss = b.filter((v) => v > A.budget * 1.45).length / n, slow = mid > A.budget * 1.22, jit = !slow && miss >= 0.2 && now > A.calm;
    if (this.kept !== this.step && (slow ? this.step === last : now - A.still > 20000)) { this.kept = this.step; try { localStorage.setItem(SAVE, JSON.stringify({ step: this.step })); } catch { /* 忽略 */ } } // 稳住二十秒，或者已经到底了：记下来，下回从这级起步
    if (slow || jit) {
      A.ok = 0; A.still = now; if (++A.slow < 2) return false; if (slow && A.budget < 20 && lo > 30 && hi < 37 && A.from && Math.abs(A.from.mid - mid) < 2.5 && this.step > A.from.step && now - A.free > 60000) return this.spin();
      if (jit) { A.jit ??= { step: this.step, miss, n: 0 }; if (A.jit.n >= 2 && miss > A.jit.miss * 0.7) { const s = A.jit.step; A.jit = null; A.calm = now + 120000; this.go(s, now); return false; } A.jit.n++; } else A.jit = null; // 降了两级还是照样抖：不是显卡的事，退回去，两分钟内不再管
      if (slow) A.from ??= { step: this.step, mid }; if (now < A.hold) { A.fails++; A.hold = now + 6e4 * 2 ** Math.min(A.fails, 4); A.next = A.hold; } if (this.step < last) this.go(this.step + (mid > A.budget * 2.3 && this.step < last - 1 ? 2 : 1), now); return false;
    }
    A.slow = 0; if (hi < A.budget * 1.12) A.ok++; else A.ok = 0;
    if (A.ok >= 10 && this.step > 0 && now > (A.next ?? 0)) { A.next = now + 2e4 * 2 ** Math.min(A.fails, 5); A.hold = now + 8000; A.from = null; this.go(this.step - 1, now); } return false;
  }
  spin() { const A = this.auto; A.idle = 7; A.ib = []; A.buf.length = A.sum = 0; return true; }
  /** 画面上盖一行小字。空着就收走 */
  note(t) { let e = this.tip; if (!t) { e?.remove(); this.tip = null; return; } if (!e) { e = this.tip = document.createElement('div'); e.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:99;padding:12px 20px;border-radius:14px;background:rgba(20,26,56,.82);color:#fff;font:600 16px/1.4 PopHei,"PingFang SC",sans-serif;pointer-events:none'; document.body.appendChild(e); } e.textContent = t; }
  /** ?perf：角上一行数，给真机试玩截图用。级数、画布、近两秒帧时间中位数和掉帧比例、绘制数、三角数 */
  meter() { const e = document.createElement('div'); e.style.cssText = 'position:fixed;left:6px;top:42%;z-index:98;padding:4px 8px;border-radius:6px;background:rgba(0,0,0,.62);color:#bfffc8;font:12px/1.35 ui-monospace,Menlo,monospace;pointer-events:none;white-space:pre'; document.body.appendChild(e); const L = []; let at = 0; this.seen = (now, dt) => { L.push([now, dt]); while (L.length && L[0][0] < now - 2000) L.shift(); if (now - at < 500) return; at = now; const b = L.map((q) => q[1]).sort((p, q) => p - q), m = b[b.length >> 1] ?? 0, k = b.filter((v) => v > this.auto.budget * 1.45).length / Math.max(1, b.length), A = this.auto; e.textContent = `${this.lock ? '锁' : ''}${this.step} ${this.tier}  ${this.W}x${this.H} x${this.samples}\n${m.toFixed(1)}ms  掉帧${Math.round(k * 100)}%  预算${A.budget.toFixed(0)}\n${this.stats.calls} 次  ${(this.stats.tris / 1000).toFixed(0)}k 三角`; }; }
}
