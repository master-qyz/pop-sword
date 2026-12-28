// 统一材质：一个大着色器管所有带顶点色的东西。什么材质由顶点里的 aMat/aKind 说了算（见 mats.js），光照走 light.js。
// 切割原理：片元按局部平面丢弃一侧；露出的背面按"切面"上色，法线用切面自己的，看起来就是实心切口。
import * as THREE from 'three';
import { U, gfxUniforms } from './light.js';
import { TEX } from './mats.js';
import { SWAY, SKINS } from './skins.js';
/** 全局共享 uniform（老名字）：描边像素宽、视口、时间，外加整套光照 */
export const shared = U;
/** 没有 aMat/aKind 的几何体（不是 merge 出来的）就当默认材质 */
const DEF = { color: [1, 1, 1], uv: [0, 0], uv1: [0, 0], aMat: [0.6, 0, 0.16, 0], aKind: [TEX.none / 255, 0.2, 0.5, 0.12], aSmooth: [0, 1, 0], aPlane: [0, 0, 0, 1], aFlash: [0] };

const VERT = /* glsl */`
  attribute vec4 aMat, aKind; varying vec3 vW, vN, vC, vO, vE; flat varying vec3 vF; varying vec4 vM, vK; uniform float uTime;
  ${SWAY}
  #ifdef SLICED
    attribute vec4 aPlane; attribute float aFlash; varying vec4 vPlane; varying vec3 vPN; varying float vFlash;
  #endif
  void main() {
    mat4 mm = modelMatrix;
    #ifdef USE_INSTANCING
      mm = modelMatrix * instanceMatrix;
    #endif
    vC = vec3(1.0);
    #ifdef USE_COLOR
      vC = color;
    #endif
    #ifdef USE_INSTANCING_COLOR
      vC *= instanceColor;
    #endif
    vec3 pos = gfxSway(position, aKind, mm[3].xyz); vec4 w = mm * vec4(pos, 1.0); vec3 s2 = max(vec3(dot(mm[0].xyz, mm[0].xyz), dot(mm[1].xyz, mm[1].xyz), dot(mm[2].xyz, mm[2].xyz)), vec3(1e-8));
    vW = w.xyz; vN = mat3(mm) * (normal / s2); vO = position; vM = aMat; vK = aKind; vF = mm[2].xyz; vec3 ev = cameraPosition - vW; vE = vec3(dot(mm[0].xyz, ev), dot(mm[1].xyz, ev), dot(mm[2].xyz, ev)) / s2; // 物体自己坐标里的视线，透光材质拿它往里看
    #ifdef SLICED
      vPlane = aPlane; vFlash = aFlash; vPN = mat3(mm) * (aPlane.xyz / s2);
    #endif
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const T = Object.fromEntries(Object.entries(TEX).map(([k, v]) => [k, v.toFixed(1)]));
const FRAG = /* glsl */`
  varying vec3 vW, vN, vC, vO, vE; flat varying vec3 vF; varying vec4 vM, vK;
  uniform vec3 uEmi; uniform vec4 uPale; uniform float uAlpha;
  #ifdef SLICED
    varying vec4 vPlane; varying vec3 vPN; varying float vFlash; uniform vec3 uCut;
  #else
    uniform float uFlash; uniform vec3 uFlashC; uniform vec4 uCutFill;
  #endif
  #include <gfx_pars>
  void main() {
    #ifdef SLICED
      if (dot(vO, vPlane.xyz) > vPlane.w) discard;
    #endif
    vec3 N = normalize(vN), V = normalize(cameraPosition - vW), c = vC, o = vO, w = vW, glow = vec3(0.0); float k = floor(vK.x * 255.0 + 0.5), amp = vK.y, emi = vM.w, bub = 0.0;
    bool cut = false;
    #ifdef SLICED
      if (!gl_FrontFacing && dot(vPlane.xyz, vPlane.xyz) < 1e-4) { if (k == ${T.ghost}) discard; N = -N; } // 没被切开的，背面不是切口
      else if (!gl_FrontFacing) { cut = true; c = uCut; k = 0.0; N = normalize(vPN + 1e-6); w = vW + V * clamp((vPlane.w - dot(vO, vPlane.xyz)) / max(dot(vPN, V), 0.05), 0.0, 6.0); } // 视线打在切平面上的那一点才是切面真位置
    #else
      if (uCutFill.w > 0.5 && !gl_FrontFacing) { cut = true; c = uCutFill.rgb; k = 0.0; N = -N; }
      #ifdef DOUBLE_SIDED
        else if (!gl_FrontFacing) N = -N;
      #endif
    #endif
    GfxS s; s.g = N; s.rough = vM.x; s.metal = vM.y; s.sss = vM.z; s.rim = vK.z; s.coat = vK.w; vec3 up = vec3(0.0, 1.0, 0.0);
    if (cut) { s.rough = 0.38; s.metal = 0.0; s.sss = 0.7; s.rim = 0.0; s.coat = 0.35; emi = 0.12; vec4 n = gfxNoise(o * 1.3), b = gfxNoise(o * 4.2); float pit = smoothstep(0.6, 0.7, b.r); c = mix(c * c, c, 0.35 + 0.75 * n.r); c = mix(c, c * c * 0.8, pit * 0.55); N = normalize(N + n.gba * 0.22 + b.gba * (0.1 + 0.25 * pit)); } // 切口：浓淡不匀的瓤，带几个小气孔，湿的
    else if (k == ${T.none}) { vec4 n = gfxNoise(o * 1.9); N = normalize(N + n.gba * 0.05 * amp); s.rough = clamp(s.rough + (n.r - 0.5) * 0.14, 0.05, 1.0); }
    else if (k == ${T.skin}) { vec4 n = gfxNoise(o * 2.3); c *= mix(vec3(1.0), vec3(1.05, 0.96, 0.94), n.r * amp * 2.0); s.rough += (n.r - 0.5) * 0.12; }
    else if (k == ${T.stone}) { vec4 a = gfxNoise(o * 0.62), b = gfxNoise(o * 2.7); float v = a.r * 0.6 + b.r * 0.4; c *= mix(1.0, 0.68 + 0.62 * v, amp); c = mix(c, c * vec3(0.86, 0.94, 1.12), smoothstep(0.55, 0.8, a.r) * 0.6 * amp); N = normalize(N + (a.gba * 0.2 + b.gba * 0.18) * amp); s.rough = clamp(s.rough - smoothstep(0.62, 0.85, b.r) * 0.2, 0.2, 1.0); }
    else if (k == ${T.wood}) { vec4 a = gfxNoise(vec3(o.x * 2.6, o.y * 0.22, o.z * 2.6)), b = gfxNoise(vec3(o.x * 6.5, o.y * 0.5, o.z * 6.5)); float g = abs(fract(a.r * 5.0) - 0.5) * 2.0; g = smoothstep(0.05, 0.6, g); c *= mix(1.0, (0.72 + 0.3 * g) * (0.88 + 0.26 * b.r), amp); N = normalize(N + vec3(b.g, b.b * 0.2, b.a) * 0.28 * amp); }
    else if (k == ${T.cloth} || k == ${T.flag}) { if (k == ${T.flag}) amp = 0.6; vec4 n = gfxNoise(o * 1.3); vec2 f = vec2(o.x + o.z * 0.6, o.y) * 46.0; float fd = clamp(1.6 - max(fwidth(f.x), fwidth(f.y)) * 0.9, 0.0, 1.0); vec2 q = sin(f * 3.14159); c *= 1.0 + (q.x * q.y * 0.14 * fd + (n.r - 0.5) * 0.18) * amp; N = normalize(N + n.gba * 0.13 * amp + vec3(q.x, q.y, 0.0) * 0.07 * fd * amp); float f1 = 1.0 - clamp(dot(N, V), 0.0, 1.0); c += c * f1 * f1 * 0.45 + f1 * f1 * f1 * 0.05; } // 绒边：布的边上发毛发亮
    else if (k == ${T.leather}) { vec4 a = gfxNoise(o * 1.5), b = gfxNoise(o * 5.0); c *= mix(1.0, 0.78 + 0.4 * a.r, amp); N = normalize(N + (a.gba * 0.1 + b.gba * 0.18) * amp); s.rough = clamp(s.rough + (b.r - 0.5) * 0.3 * amp, 0.15, 1.0); }
    else if (k == ${T.hair} || k == ${T.fur}) { bool fr = k == ${T.fur}; vec3 q = fr ? o * vec3(5.2, 1.6, 2.0) : o * vec3(8.0, 3.0, 0.9); vec4 a = gfxNoise(q), b = gfxNoise(o * 0.8); float st = smoothstep(0.22, 0.78, a.r); c *= mix(1.0, 0.64 + 0.52 * st, amp); N = normalize(N + a.gba * (fr ? 0.5 : 0.12) * amp);
      vec3 fw = normalize(vF), fl = normalize(mix(-fw, -up, smoothstep(0.35, 0.9, dot(N, -fw)))), t = normalize(fl - N * dot(N, fl) + 1e-4), H = normalize(uSunDir + V); /* 头发顺着往后倒的方向流，高光横着拉一道 */ float th = dot(t, H) + (a.r - 0.5) * 0.3, sn = sqrt(max(0.0, 1.0 - th * th)); if (!fr) glow += (pow(sn, 90.0) * 0.5 + pow(sn, 16.0) * 0.1) * (c * 1.4 + 0.12) * uSunCol * smoothstep(-0.1, 0.5, dot(N, uSunDir)); else { float f1 = 1.0 - clamp(dot(N, V), 0.0, 1.0); c += c * f1 * f1 * 0.7; } }
    else if (k == ${T.brushed}) { vec4 a = gfxNoise(vec3(o.x * 0.5, o.y * 6.0, o.z * 6.0)), b = gfxNoise(o * 0.9); N = normalize(N + (a.gba * 0.09 + b.gba * 0.08) * amp); s.rough = clamp(s.rough + (a.r - 0.5) * 0.22 * amp + (b.r - 0.5) * 0.16 * amp, 0.08, 1.0); c *= 0.9 + 0.2 * b.r; }
    else if (k == ${T.grass}) { vec4 a = gfxNoise(o * vec3(0.16, 0.3, 0.16)), b = gfxNoise(o * vec3(1.5, 0.8, 1.5)); float y = smoothstep(0.72, 0.95, N.y); c *= mix(vec3(1.0), mix(vec3(0.82, 0.9, 0.78), vec3(1.12, 1.05, 0.86), a.r) * (0.8 + 0.4 * b.r), amp); c *= mix(vec3(0.72, 0.84, 0.86), vec3(1.0), smoothstep(-0.1, 0.8, N.y)); N = normalize(N + b.gba * 0.32 * amp * (0.4 + 0.6 * y)); }
    else if (k == ${T.dirt}) { vec4 a = gfxNoise(o * vec3(0.5, 1.5, 0.5)), b = gfxNoise(o * 2.6); float st = sin((o.y + a.r * 0.5) * 11.0); c *= mix(1.0, (0.76 + 0.44 * b.r) * (0.95 + 0.08 * st), amp); N = normalize(N + (a.gba * 0.2 + b.gba * 0.17) * amp); }
    else if (k == ${T.sand}) { vec4 a = gfxNoise(o * 1.2), b = gfxNoise(o * 6.0); c *= mix(1.0, 0.84 + 0.22 * a.r + 0.12 * b.r, amp); N = normalize(N + b.gba * 0.2 * amp); }
    else if (k == ${T.leaf} || k == ${T.sprig}) { vec4 a = gfxNoise(o * 2.0); c *= 0.9 + 0.2 * a.r; float b = clamp(dot(-N, uSunDir), 0.0, 1.0); glow += c * c * uSunCol * b * 0.6; }
    else if (k == ${T.glow}) { vec4 a = gfxNoise(o * 1.1 + vec3(0.0, -uTime * 0.5, 0.0)); c *= 0.85 + 0.5 * a.r * amp; c.g += c.r * 0.1; }
    else if (k == ${T.jelly} || k == ${T.slime} || k == ${T.ice} || k == ${T.gem}) { // 透光的：背着光那头反而亮，中间深、边上浅，里头有东西
      float nv = clamp(dot(N, V), 0.0, 1.0); vec3 L = uSunDir, r = refract(-V, N, 0.72); vec4 a = gfxNoise(o * 0.9 + r * 0.22), b = gfxNoise(o * 1.7 + r * 0.5 + 0.3); vec3 deep = c * c * 0.75, lite = mix(c, vec3(1.0), 0.22);
      float through = smoothstep(-0.55, 0.9, dot(N, -normalize(vec3(L.x, -0.5, L.z)))), thin = pow(1.0 - nv, 1.5); vec3 lit = uSunCol * 0.62 + uSkySide * 0.5; lit = mix(lit, vec3(gfxLum(lit)), 0.7);
      if (k == ${T.jelly} || k == ${T.slime}) { bool j = k == ${T.jelly}; float core = smoothstep(0.25, 0.95, nv); c = mix(c, deep, core * (j ? 0.7 : 0.4) * (1.15 - through)); c = mix(c, lite, thin * 0.7); // 正对着看最厚，色最深；边上薄，透得亮
        glow += lite * lit * (through * through * (j ? 0.62 : 0.26) + thin * 0.2); vec3 q = floor(o * 5.0 + r * 1.6), f = fract(o * 5.0 + r * 1.6) - 0.5; float e = fract(sin(dot(q, vec3(12.98, 78.23, 37.7))) * 43758.5); bub = smoothstep(0.03, 0.0, abs(length(f + (e - 0.5) * 0.4) - 0.08 - e * 0.1)) * step(0.72, e) * nv * (j ? 0.4 : 0.0); N = normalize(N + a.gba * (j ? 0.05 : 0.14) * amp); }
      else if (k == ${T.ice}) { float cr = 1.0 - smoothstep(0.0, 0.05, abs(a.r - 0.5)), c2 = 1.0 - smoothstep(0.0, 0.035, abs(b.r - 0.52)); c = mix(mix(deep, c, 0.45), vec3(0.8, 0.95, 1.0), max(cr * 0.34, c2 * 0.18) * amp + thin * 0.35); glow += c * lit * (through * through * 0.3 + thin * 0.08); N = normalize(N + b.gba * 0.09 * amp); s.rough += cr * 0.2; }
      else { vec3 f = floor(o * 6.0 + r * 2.0); float q = fract(sin(dot(f, vec3(12.98, 78.23, 37.7))) * 43758.5); c = mix(deep, lite, q); glow += c * lit * (0.25 + 0.5 * through); }
    }
    else if (k == ${T.eye}) { vec3 H = normalize(normalize(vec3(-0.35, 0.8, 0.55)) + V); float h = max(dot(N, H), 0.0); glow += vec3(1.0) * smoothstep(0.965, 0.985, h) * 0.9 * step(gfxLum(c), 0.4); c = mix(c, c * 2.2 + vec3(0.02, 0.015, 0.05), smoothstep(0.2, -0.6, dot(N, up))); } // 眼睛底下透一点亮，上头一点水光
    ${SKINS(T)}
    s.c = c; s.n = N;
    vec4 L = gfxLight(s, w); vec3 col = L.rgb + glow * mix(0.55, 1.0, gGfxSh) + bub * uSunCol * 0.6; col = mix(col, c * 1.8, emi) + uEmi; float ao = L.a * (1.0 - emi); if (cut) ao = 0.0;
    #ifdef SLICED
      float fl = vFlash; vec3 fc = vec3(1.0);
    #else
      float fl = uFlash; vec3 fc = uFlashC;
    #endif
    fl = clamp(fl, 0.0, 1.0); col = mix(col, fc * 1.35, fl); float f = gfxFogK(w); col = mix(col, gfxFogC(w), f); col = mix(col, uPale.rgb, uPale.w); gl_FragColor = vec4(col, uAlpha < 1.0 ? uAlpha : ao * (1.0 - f) * (1.0 - fl) * (1.0 - uPale.w));
    #include <gfx_out>
  }`;
/** 半透明的东西盖上去时，把底下"该吃多少遮蔽"按自己的厚薄抹掉，标记圈才不会被阴影弄脏 */
export function overlay(m) { m.blending = THREE.CustomBlending; m.blendEquation = THREE.AddEquation; m.blendSrc = THREE.SrcAlphaFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor; return m; }

/** 逐实例可切割的材质。cut 切面颜色 */
export function sliceToon({ cut = 0xff5d73, emissive = 0x000000 } = {}) {
  const m = new THREE.ShaderMaterial({ vertexColors: true, side: THREE.DoubleSide, defines: { SLICED: 1 }, vertexShader: VERT, fragmentShader: FRAG, uniforms: gfxUniforms({ uCut: { value: new THREE.Color(cut) }, uEmi: { value: new THREE.Color(emissive) }, uPale: { value: new THREE.Vector4(0, 0, 0, 0) }, uAlpha: { value: 1 } }) }); m.defaultAttributeValues = DEF; return m;
}
export function sliceDepth() {
  const m = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aPlane; varying vec3 vLocal; varying vec4 vPlane;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vLocal = position; vPlane = aPlane;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLocal; varying vec4 vPlane;').replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n if (dot(vLocal, vPlane.xyz) > vPlane.w) discard;');
  };
  m.customProgramCacheKey = () => 'sliceDepth';
  return m;
}
/**
 * 描边（反转外壳）。颜色跟着顶点本色走：压暗、加浓、偏冷；受光那边细、背光那边粗，雾里跟着淡。
 * sliced 带切割属性；width 粗细倍数（角色 1，场景 0.55 左右）；bias 外壳往后退多少米，退得多内部的线就藏起来，只剩外轮廓；color 给了就用死颜色
 */
export function outlineMat({ sliced = false, color = null, width = 1, bias = 0.1 } = {}) {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, vertexColors: true, defines: { ...(sliced ? { SLICED: 1 } : {}), ...(color === null ? {} : { SOLID: 1 }) }, uniforms: gfxUniforms({ uColor: { value: new THREE.Color(color ?? 0) }, uW: { value: width }, uBias: { value: bias }, uPale: { value: new THREE.Vector4(0, 0, 0, 0) } }),
    vertexShader: /* glsl */`
      attribute vec3 aSmooth; attribute vec4 aKind; uniform float uOutPx, uW, uBias; uniform vec2 uView; uniform vec3 uColor; uniform vec4 uPale; varying vec4 vL;
      #include <gfx_pars>
      ${SWAY}
      #ifdef SLICED
        attribute vec4 aPlane; varying vec3 vLocal; varying vec4 vPlane;
      #endif
      void main() {
        mat4 mm = modelMatrix;
        #ifdef USE_INSTANCING
          mm = modelMatrix * instanceMatrix;
        #endif
        #ifdef SLICED
          vLocal = position; vPlane = aPlane;
        #endif
        vec4 w = mm * vec4(gfxSway(position, aKind, mm[3].xyz), 1.0), mv = viewMatrix * w, cp = projectionMatrix * mv, cq = projectionMatrix * (mv + vec4(0.0, 0.0, -uBias, 0.0)); float ink = length(aSmooth);
        vec3 wn = normalize(mat3(mm) * (aSmooth + vec3(0.0, 1e-5, 0.0))), n = mat3(viewMatrix) * wn; vec2 d = n.xy; float k = length(d); d /= k + 1e-5; float nl = dot(wn, uSunDir);
        cp.xy += d * smoothstep(0.0, 0.25, k) * uOutPx * uW * min(ink, 1.0) * mix(1.2, 0.72, smoothstep(-0.35, 0.65, nl)) * 2.0 / uView * cp.w; cp.z = cq.z / cq.w * cp.w; gl_Position = cp;
        #ifdef SOLID
          vec3 c = uColor;
        #else
          vec3 c = color;
          #ifdef USE_INSTANCING_COLOR
            c *= instanceColor;
          #endif
          float l = gfxLum(c); c = max(mix(vec3(l), c, 1.35), 0.0); c = (c * 0.42 / (0.35 + l) * vec3(0.92, 0.88, 1.2) + vec3(0.004, 0.002, 0.012)) * (uSkySide * 0.9 + uSunCol * 0.2 * smoothstep(-0.4, 0.6, nl)); // 亮的压得狠，暗的本来就暗
        #endif
        vL = vec4(mix(gfxFog(c, w.xyz), uPale.rgb, uPale.w), 1.0);
      }`,
    fragmentShader: /* glsl */`
      varying vec4 vL;
      #ifdef SLICED
        varying vec3 vLocal; varying vec4 vPlane;
      #endif
      void main() {
        #ifdef SLICED
          if (dot(vLocal, vPlane.xyz) > vPlane.w) discard;
        #endif
        gl_FragColor = vec4(vL.rgb, 0.12);
        #include <gfx_out>
      }`,
  });
  m.defaultAttributeValues = DEF; return m;
}

/**
 * 透视剪影：被别的东西挡在后面时才显形的纯色影子，画在挡它的东西之后、本体之前。
 * near：挡在身前这么多米以内的不算（脚边的草、手里的剑）；fat 往外胖几个像素，胖一圈的那层当描边
 */
export function ghostMat(color, fat = 0, near = 1.3) {
  return new THREE.ShaderMaterial({
    depthFunc: THREE.GreaterDepth, depthWrite: false, uniforms: { uOutPx: U.uOutPx, uView: U.uView, uColor: { value: new THREE.Color(color) }, uFat: { value: fat }, uNear: { value: near } },
    vertexShader: /* glsl */`
      attribute vec3 aSmooth; uniform float uOutPx, uFat, uNear; uniform vec2 uView;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0), cp = projectionMatrix * mv, cq = projectionMatrix * (mv + vec4(0.0, 0.0, uNear, 0.0));
        vec2 d = (mat3(modelViewMatrix) * aSmooth).xy; cp.xy += d / (length(d) + 1e-5) * uOutPx * uFat * 2.0 / uView * cp.w;
        cp.z = cq.z / cq.w * cp.w; gl_Position = cp;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor;
      void main() {
        gl_FragColor = vec4(uColor, 0.0);
        #include <gfx_out>
      }`,
  });
}

/** 普通（非实例化）材质，带受击闪白；主角、Boss、场景大件用。userData.pale 是 vec4：往这个颜色褪多少 */
export function toonMat({ emissive = 0x000000, emissiveIntensity = 1, side = THREE.FrontSide, transparent = false, opacity = 1 } = {}) {
  const u = { flash: { value: 0 }, flashColor: { value: new THREE.Color(1, 1, 1) }, cutFill: { value: new THREE.Vector4(0, 0, 0, 0) }, pale: { value: new THREE.Vector4(0, 0, 0, 0) }, emi: { value: new THREE.Color(emissive).multiplyScalar(emissiveIntensity) }, alpha: { value: transparent ? Math.min(opacity, 0.999) : 1 } };
  const m = new THREE.ShaderMaterial({ vertexColors: true, side, transparent, vertexShader: VERT, fragmentShader: FRAG, uniforms: gfxUniforms({ uFlash: u.flash, uFlashC: u.flashColor, uCutFill: u.cutFill, uEmi: u.emi, uPale: u.pale, uAlpha: u.alpha }) });
  if (transparent) overlay(m); m.defaultAttributeValues = DEF; Object.assign(m.userData, u); return m;
}

const sharedOutline = outlineMat();
/** 场景里的东西描得细一点 */
export const sceneOutline = outlineMat({ width: 0.6, bias: 0.14 });
/** 由 merge() 几何体生成带描边的 Mesh（层级模型用）。共享 mat 便于整体闪白。outline 传 false 不描，传 sceneOutline 描细的 */
export function toonMesh(geo, { mat = toonMat(), outline = true, shadow = true } = {}) {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = shadow;
  if (outline) {
    const o = new THREE.Mesh(geo, outline === true ? sharedOutline : outline);
    o.userData.outline = true;
    mesh.add(o);
  }
  return mesh;
}
