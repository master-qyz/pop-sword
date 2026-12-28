// 指示标记：地上的点、圈、红叉、冲锋线、危险格，还有"抖"之前的影子剑和影子人。
// 全用着色器现画（不用贴图，多大都锐利），颜色照旧由 instanceColor 给；圈按颜色自己认出是哪种事，换一种花样，色弱也分得开：
//   黄 / 粉  会砍到：三段带箭头的弧，黄的顺时针转、粉的逆时针转，跟剑扫过来的方向一致
//   绿       会串上：四个往里顶的尖
//   蓝       会冻住：六瓣霜花
//   橙红     会烧着：外沿是一圈火苗
// 压得住任何地面靠两样：每个图形外头垫一圈暗晕，里头的颜色比白纸还亮一点（会微微溢光）。
// 不被草挡：深度往镜头这边挪半米（草最高就这么高），怪和石头比草高，照样挡得住圈的后半边，圈才像套在它脚下。
import * as THREE from 'three';
import { gfxUniforms } from './light.js';
import { merge, rbox, sph } from './geo.js';
import { outlineMat } from './toon.js';

const VERT = (bias, extra = '') => /* glsl */`
  varying vec2 vP; varying vec3 vC, vW; varying float vK, vUp; varying vec2 vS;
  void main() {
    mat4 m = modelMatrix;
    #ifdef USE_INSTANCING
      m = modelMatrix * instanceMatrix;
    #endif
    vC = vec3(1.0);
    #ifdef USE_INSTANCING_COLOR
      vC = instanceColor;
    #endif
    vP = uv; vUp = 0.0; vec3 q = position; vS = vec2(length(m[0].xyz), length(m[2].xyz)); vK = 0.0;
    ${extra}
    vec4 w = m * vec4(q, 1.0), v = viewMatrix * w; vW = w.xyz; vec4 a = projectionMatrix * v, b = projectionMatrix * vec4(v.xyz + normalize(-v.xyz) * ${bias.toFixed(2)}, 1.0);
    a.z = b.z / b.w * a.w; gl_Position = a;
  }`;
/** 收尾：c 颜色，lit 亮多少，cov 盖住底下多少。自己发的光只添不盖，暗晕只盖不添 */
const OUT = /* glsl */`
    if (max(lit, cov) < 0.004) discard;
    gl_FragColor = vec4(c, 1.0);
    #include <gfx_out>
    gl_FragColor = vec4(gl_FragColor.rgb * lit, cov);
  }`;
const HEAD = /* glsl */`
  varying vec2 vP; varying vec3 vC, vW; varying float vK, vUp; varying vec2 vS;
  #include <gfx_pars>
  /** 图形的边：d 小于 0 是里头。返回抗锯齿过的 0..1 */
  float ed(float d) { float w = max(fwidth(d), 0.001); return 1.0 - smoothstep(-w * 0.6, w * 0.6, d); }
  /** 图形外头那圈暗晕：贴着边最浓，r 米以外没有 */
  float halo(float d, float r) { float k = clamp(1.0 - max(d, 0.0) / r, 0.0, 1.0); return k * k; }
  /** 本色提亮一点当芯子，不冲成白 */
  vec3 core(vec3 c, float k) { return mix(c, vec3(1.0), 0.16 * k) * (1.08 + 0.5 * k); }
  const vec3 INK = vec3(0.012, 0.016, 0.06);
`;
/** 预乘混合：lit 和 cov 分开走，顺手把底下的遮蔽按厚薄抹掉（见 GFX.md 第 6 节） */
const mat = (vertexShader, frag, o = {}) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  uniforms: gfxUniforms(), vertexShader, fragmentShader: HEAD + 'void main() {\n' + frag + OUT, ...o,
});
/** 平铺在地上的方片，uv 直接是米 */
const tile = (hx, hz = hx) => { const g = new THREE.PlaneGeometry(hx * 2, hz * 2).rotateX(-Math.PI / 2), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, (u.getX(i) * 2 - 1) * hx, (u.getY(i) * 2 - 1) * hz); return g; };

/* ———— 点：剑会扫过的格子、抖起来要走的路 ———— */
export const dotGeo = () => tile(0.34);
/** 一粒发亮的珠子，外头一圈细纹从手边往剑尖一浪一浪推过去 */
export const dotMat = () => mat(VERT(0.5), /* glsl */`
    float r = length(vP), t = fract(uTime * 0.55 - length(vW.xz - uFocus.xz) * 0.06), d = r - 0.098, e = abs(r - mix(0.12, 0.27, t)) - 0.012, rip = ed(e) * (1.0 - t) * smoothstep(0.0, 0.2, t);
    float a = ed(d), k = max(max(halo(d, 0.16) * 0.58, ed(d - 0.034) * 0.85), rip * 0.2); /* 紧贴着镶一道深蓝边：雪地、沙地、白云上都数得清 */ vec3 c = mix(INK, core(vC, smoothstep(0.1, 0.02, r)), 1.0); float lit = max(a, rip * 0.65), cov = max(a, k);
`);

/* ———— 圈：这一下会轮到谁 ———— */
export const ringGeo = () => { // 贴地一片，外加一圈矮光幕（uv.x > 5 的那些顶点），光从地上往上冒一点，怪像站在光里
  const N = 40, R = 0.76, p = [-1, 0, 1, 1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, -1, 0, -1], u = [-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1];
  const at = (i, y) => { const a = i / N * Math.PI * 2; p.push(Math.cos(a) * R, y, -Math.sin(a) * R); u.push(10 + a, y); }; for (let i = 0; i < N; i++) { at(i, 0); at(i + 1, 0); at(i + 1, 1); at(i, 0); at(i + 1, 1); at(i, 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); return g;
};
export const ringMat = () => mat(VERT(0.42, /* glsl */`
    float s = min(vS.x, 1.0) / max(vS.x, 0.001); q.xz *= s; // 传进来的大小只管"冒出来"，满了就定住，免得跟旁边格子的圈叠上
    if (uv.x > 5.0) { vUp = 1.0; q.y *= 0.34; }
    vK = vC.g > 0.55 && vC.r < 0.6 ? (vC.b > 0.75 ? 3.0 : 2.0) : vC.b > 0.4 ? 1.0 : vC.g > 0.35 ? 0.0 : 4.0;`), /* glsl */`
    float k = floor(vK + 0.5), T = uTime; vec3 c; float lit, cov;
    if (vUp > 0.5) { float h = vP.y, a = vP.x - 10.0, n = texture(uNoise, vec3(a * 0.95, h * 0.3 - T * 0.32, T * 0.07)).r; float g = (1.0 - h) * (1.0 - h); c = vC * 1.15; lit = g * (0.1 + 0.42 * smoothstep(0.42, 0.75, n)); cov = lit * 0.35; }
    else {
      float r = length(vP), a = atan(vP.y, vP.x), beat = 0.5 + 0.5 * sin(T * 5.0), d = 9.0, in_ = 0.0, R = 0.76; float thin = abs(r - R) - 0.02;
      if (k < 1.5) { // 会砍到：弧往剑扫的方向转
        float s = k < 0.5 ? -1.0 : 1.0, q = fract(a * s / 6.2831853 * 3.0 - T * 0.3); float w = q < 0.7 ? 0.024 + 0.044 * q : 0.15 * clamp((0.95 - q) / 0.25, 0.0, 1.0); w = q > 0.95 ? -0.03 : w; d = abs(r - R) - w; d = min(d, thin + 0.004); in_ = smoothstep(R, 0.3, r) * 0.05;
      } else if (k < 2.5) { // 会串上：四个尖往里顶
        float q = (fract(a / 6.2831853 * 4.0) - 0.5) * 1.5707963, u = r * cos(q), v = abs(r * sin(q)), o = 0.05 * beat, t = u - (0.5 + o); d = min(abs(r - R) - 0.042, max(max(v - t * 0.62, u - 0.72 - o * 0.4), -t)); in_ = smoothstep(0.35, R, r) * step(r, R) * 0.16;
      } else if (k < 3.5) { // 会冻住：六瓣霜花
        float q = (fract(a / 6.2831853 * 6.0 + T * 0.02) - 0.5) * 1.0471976, u = r * cos(q), v = abs(r * sin(q)), y = v - (u - 0.5) * 0.9; d = min(abs(u - 0.7) - 0.03, max(v - 0.024, abs(u - 0.38) - 0.3)); d = min(d, max(abs(v - abs(u - 0.42) * 0.8) - 0.02, abs(u - 0.5) - 0.09)); in_ = 0.14 * smoothstep(0.1, 0.7, r) * step(u, 0.7);
      } else { // 会烧着：外沿是火苗
        float n = texture(uNoise, vec3(cos(a) * 0.55 + 0.5, sin(a) * 0.55 - T * 0.4, T * 0.3)).r, f = R + max(0.0, n - 0.36) * 0.44; d = max(r - f, R - 0.055 - r); in_ = smoothstep(0.25, R, r) * step(r, R) * 0.3;
      }
      float s = ed(d); float hot = k > 3.5 ? smoothstep(R + 0.12, R - 0.05, r) : smoothstep(0.0, -0.035, d); c = core(vC, hot * (0.55 + 0.45 * beat)); if (k > 3.5) c = mix(vC, vec3(1.0, 0.62, 0.12), hot) * 1.35;
      float glow = halo(d, 0.24) * 0.42; lit = max(s, max(glow * 0.55, in_)); cov = max(s, max(halo(d, 0.11) * 0.55 * (1.0 - s), in_ * 0.7)); c = mix(vC * 0.9, c, s);
    }
`);

/* ———— 红叉：转过去会卡住 ———— */
export const crossGeo = () => tile(0.8);
/** 叉在石头顶上，永远看得见（不测深度）。圆头，白边，红芯，外头暗晕；轻轻一胀一缩 */
export const crossMat = () => mat(VERT(0), /* glsl */`
    vec2 q = abs(vP) / (1.0 + 0.05 * sin(uTime * 6.0)); q = vec2(q.x + q.y, abs(q.x - q.y)) * 0.70710678; float d = length(vec2(max(q.x - 0.44, 0.0), q.y)) - 0.12, a = ed(d - 0.07), b = ed(d);
    vec3 red = vec3(1.0, 0.045, 0.085) * (1.15 + 0.3 * smoothstep(-0.02, -0.11, d)); vec3 c = mix(vec3(1.0, 0.94, 0.9), red, b);
    float cov = max(a, halo(d - 0.07, 0.13) * 0.6), lit = a; c = mix(INK, c, step(0.001, a));
`, { depthTest: false });

/* ———— 冲锋线：醒着的野猪瞄准了哪一条 ———— */
export const lineGeo = () => tile(0.7084, 0.42); // 横着放大 1.2 倍正好一格长，一格格首尾相接
/** 一串往前跑的人字纹。朝向由 +x 带着走 */
export const lineMat = () => mat(VERT(0.5), /* glsl */`
    float x = vP.x / 0.7084, y = vP.y * vS.y / 0.42; float u = x * 0.5 + 0.5, e = 1.0 - smoothstep(0.28, 0.42, abs(vP.y)); float f = fract(u * 2.0 - abs(vP.y) * 1.7 - uTime * 2.2), w = 0.02 + fwidth(u * 2.0);
    float s = smoothstep(0.0, w, f) * smoothstep(0.46 + w, 0.46, f) * ed(abs(vP.y) - 0.27), rail = ed(abs(abs(vP.y) - 0.33) - 0.016); vec3 c = mix(vC, core(vC, 1.0), f * 1.6) * 1.1; float a = max(s, rail * 0.8);
    float lit = max(a, 0.14 * e), cov = max(a, 0.34 * e); y = 0.0;
`);

/* ———— 危险格：老大要砸的、走过去要挨咬的 ———— */
export const zoneGeo = () => tile(0.81);
/** 圆角方块：亮边框，里头斜纹慢慢走，四角各有一道角标。红的（马上要来）走得快、更亮 */
export const zoneMat = () => mat(VERT(0.34), /* glsl */`
    float hot = step(vC.g, 0.1); vec2 q = abs(vP) - (0.77 - 0.13); float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.13, in_ = ed(d), rim = ed(abs(d + 0.035) - 0.03); vec2 m = abs(vP); float cn = ed(max(abs(d + 0.13) - 0.022, 0.42 - min(m.x, m.y)));
    float s = fract((vP.x + vP.y) * 1.55 - uTime * mix(0.35, 1.1, hot)), w = fwidth((vP.x + vP.y) * 1.55), st = smoothstep(0.0, w, s) * smoothstep(0.5 + w, 0.5, s), beat = 0.5 + 0.5 * sin(uTime * mix(5.0, 15.0, hot)); float g = smoothstep(-0.5, 0.0, d);
    float a = max(rim, cn * 0.85); vec3 c = mix(mix(vC * 0.5, vC, st), core(vC, 0.5 + 0.5 * beat), a); c *= mix(1.0, 1.0 + 0.25 * beat, hot); float fill = in_ * (0.46 + 0.14 * st + 0.2 * g); float lit = max(a, fill), cov = max(max(a, fill * 1.15), halo(d, 0.05) * 0.5 * (1.0 - in_));
`);

/* ———— 影子剑、影子人：按住"抖"先看一遍 ———— */
/** 一节剑：扁梭子，两头圆，格与格之间留一道缝，数得清。串着怪的那几节外头会横着撑大，顶点里顺手揉成一颗珠子 */
export const shadeGeo = () => {
  const N = 12, R = [[-0.74, 0], [-0.74, 0.5], [-0.68, 0.86], [-0.52, 1], [-0.24, 1], [0, 1], [0.24, 1], [0.52, 1], [0.68, 0.86], [0.74, 0.5], [0.74, 0]], p = [], n = [], idx = [], g = new THREE.BufferGeometry();
  for (const [z, k] of R) for (let j = 0; j < N; j++) { const a = j / N * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); p.push(0.25 * k * Math.sign(c) * Math.abs(c) ** 0.8, 0.105 * k * s, z); const e = k === 1 ? 0 : Math.sign(z) * (k ? 0.12 : 1); n.push(c * 0.45 * (k ? 1 : 0), s * (k ? 1 : 0), e); }
  for (let i = 0; i < R.length - 1; i++) for (let j = 0; j < N; j++) { const a = i * N + j, b = i * N + (j + 1) % N; idx.push(a, b, a + N, b, b + N, a + N); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex(idx); return g;
};
const HOLO_V = /* glsl */`
  varying vec3 vC, vN, vW;
  #ifdef OWN
    uniform vec3 uC;
  #endif
  void main() {
    mat4 m = modelMatrix;
    #ifdef USE_INSTANCING
      m = modelMatrix * instanceMatrix;
    #endif
    vC = vec3(0.5, 0.9, 1.0);
    #ifdef USE_INSTANCING_COLOR
      vC = instanceColor;
    #endif
    #ifdef OWN
      vC = uC;
    #endif
    vec3 q = position, n = normal, s = vec3(dot(m[0].xyz, m[0].xyz), dot(m[1].xyz, m[1].xyz), dot(m[2].xyz, m[2].xyz));
    #ifndef OWN
      if (s.x > 2.6) { vec3 h = vec3(0.25, 0.16, 0.74); n = normalize(position / vec3(0.25, 0.105, 0.74) + vec3(0.0, 0.0, 1e-4)); q = n * h; n /= h; }
    #endif
    vec4 w = m * vec4(q, 1.0); vW = w.xyz; vN = mat3(m) * (n / s); gl_Position = projectionMatrix * viewMatrix * w;
  }`;
/** 半透明的影子：上头亮下头深，看得出体积，轮廓最亮，一道道细光扫过去。一眼看出"还没真发生" */
const HOLO_F = (a, scan) => /* glsl */`
    vec3 N = normalize(vN); float nv = abs(dot(N, normalize(cameraPosition - vW))), f = 1.0 - nv; f = f * f * (3.0 - 2.0 * f); float s = smoothstep(0.6, 1.0, 0.5 + 0.5 * sin(${scan})), up = N.y * 0.5 + 0.5;
    vec3 c = mix(vC * vec3(0.28, 0.42, 0.7), vC, smoothstep(0.25, 0.95, up)); c = mix(c, mix(vC, vec3(1.0), 0.6) * 1.35, f * 0.9) + vC * s * 0.22; float cov = clamp(${a} + 0.4 * f, 0.0, 1.0), lit = min(1.0, cov + 0.12 * s);
`;
const holo = (a, scan, o = {}) => { const m = mat(HOLO_V, '', { side: THREE.FrontSide, ...o }); m.fragmentShader = 'varying vec3 vC, vN, vW;\n#include <gfx_pars>\nvoid main() {\n' + HOLO_F(a, scan) + OUT; return m; };
export const shadeMat = () => holo('0.6', 'dot(vW.xz, vec2(1.0, 0.6)) * 5.0 - uTime * 7.0');
/** 影子人：拿勇者自己的模型 [身子, 头, 头多高]。先只写深度，再上色，最后描一圈边，里外不重叠。没给就用两个球凑合 */
export const soulMesh = (body = null, head = null, y = 1.3) => {
  const g = new THREE.Group(), pre = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 4 }), m = holo('0.5', 'vW.y * 14.0 - uTime * 6.0', { defines: { OWN: 1 } }), o = outlineMat({ color: 0x0b2f66, width: 1.3, bias: 0.4 }); m.uniforms.uC = { value: new THREE.Color(0x4fd2ff) }; o.transparent = true; o.blending = THREE.NoBlending;
  const b = body ?? merge([{ g: rbox(0.62, 0.7, 0.46, 0.2), p: [0, 0.55, 0] }]), h = head ?? merge([{ g: sph(0.44, 18, 14) }]); for (const [geo, at] of [[b, 0], [h, y]]) [pre, m, o].forEach((q, i) => { const e = new THREE.Mesh(geo, q); e.position.y = at; e.renderOrder = 7.1 + i * 0.1; g.add(e); });
  g.scale.setScalar(1.12); g.visible = false; return g;
};

/* ———— 怪脚下的圈：多大都行（跟着实例缩放），本色一圈，外缘有两道缺口慢慢转 ———— */
export const haloGeo = () => tile(1);
export const haloMat = () => mat(VERT(0.42), /* glsl */`
    float r = length(vP), a = atan(vP.y, vP.x), q = abs(fract(a / 6.2831853 * 2.0 + uTime * 0.25) - 0.5), d = abs(r - 0.82) - 0.055 * smoothstep(0.02, 0.12, q); float s = ed(d), fill = smoothstep(0.2, 0.82, r) * step(r, 0.82) * 0.2; vec3 c = core(vC, smoothstep(0.0, -0.04, d)); float lit = max(s, max(halo(d, 0.2) * 0.3, fill)), cov = max(s, max(halo(d, 0.13) * 0.5, fill * 0.7));
`);
/* ———— 刺出去那条道：uv.x 横，uv.y 从手到头 0..1 ———— */
export const laneGeo = () => { const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5); const p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, p.getX(i) * 2, p.getZ(i)); return g; };
export const laneMat = () => mat(VERT(0.4), /* glsl */`
    float L = vS.y, W = vS.x * 0.5, y = vP.y * L, x = abs(vP.x) * W, head = max(0.0, y - (L - 0.9)), edge = W * 0.78 * (1.0 - head / 0.9); float rail = ed(abs(x - edge) - 0.045), f = fract((y + x * 0.8) / 1.15 - uTime * 2.4), ch = smoothstep(0.66, 0.74, f) * smoothstep(1.0, 0.94, f) * step(x, edge * 0.72); float fade = smoothstep(0.0, 1.6, y); float a = max(rail, ch * 0.55) * fade, in_ = step(x, edge) * 0.13 * fade; vec3 c = core(vC, a); float lit = max(a, in_), cov = max(a * 0.95, max(in_ * 1.4, halo(abs(x - edge) - 0.045, 0.14) * 0.35 * fade));
`);

/* ———— 血条：立着朝镜头。颜色三个数借来用：r 还剩几成血，g 一刺能扎掉几成，b 现在刺得穿 ———— */
export const barGeo = () => { const g = new THREE.PlaneGeometry(1, 1), p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, p.getX(i) * 2, p.getY(i) * 2); return g; };
const BARV = /* glsl */`
  varying vec2 vP; varying vec3 vC, vW; varying float vK, vUp; varying vec2 vS;
  void main() {
    mat4 m = modelMatrix;
    #ifdef USE_INSTANCING
      m = modelMatrix * instanceMatrix;
    #endif
    vC = vec3(1.0, 0.0, 0.0);
    #ifdef USE_INSTANCING_COLOR
      vC = instanceColor;
    #endif
    vP = uv; vUp = 0.0; vK = 0.0; vS = vec2(length(m[0].xyz), length(m[1].xyz)); vec4 w = m * vec4(0.0, 0.0, 0.0, 1.0), v = viewMatrix * w; vW = w.xyz; float far = clamp(-v.z / 30.0, 0.9, 1.7); v.xy += position.xy * vS * far; vec4 a = projectionMatrix * v, b = projectionMatrix * vec4(v.xyz + normalize(-v.xyz) * 2.0, 1.0); a.z = b.z / b.w * a.w; gl_Position = a;
  }`;
export const barMat = () => mat(BARV, /* glsl */`
    vec2 h = vS * 0.5, q = vP * h; float r = h.y * 0.92, d = length(max(abs(q) - h + r, 0.0)) - r, rim = h.y * 0.36, o = ed(d), in_ = ed(d + rim), x = (q.x + h.x - rim) / (2.0 * (h.x - rim)), beat = 0.5 + 0.5 * sin(uTime * 12.0);
    float fill = step(x, vC.r), zone = step(x, vC.g), up = 0.82 + 0.3 * smoothstep(-0.5, 0.7, vP.y); vec3 gold = mix(vec3(1.0, 0.58, 0.04), vec3(1.0, 0.86, 0.34), vC.b * beat) * (1.0 + 0.35 * vC.b), wh = vec3(0.62, 0.86, 1.0), back = mix(vec3(0.05, 0.035, 0.12), vec3(0.3, 0.17, 0.02), zone);
    vec3 c = mix(INK, mix(back, mix(wh, gold, zone) * up, fill), in_); float glow = vC.b * halo(d, 0.0) ; float lit = max(o, glow), cov = o;
`);
