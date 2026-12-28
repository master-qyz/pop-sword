// 特效：粒子、刀光、火、冲击环、飘字，还有几个大场面（砍中、捅穿石门、岛撞岛、拳头砸地）。
// 全部粒子一次绘制画完，连贴地的冲击环也在里头。受不受光分两类：水珠、尘土、叶子、碎块吃太阳和点光；火花、星、闪光自己亮，亮过 1 就溢光。
import * as THREE from 'three';
import { TAU, clamp, rand, pick, ease } from './util.js';
import { overlay } from './toon.js';
import { U, gfxUniforms } from './light.js';
import { terr, T as LAND } from '../rules.js';

const MAXP = 2600;
/** 前八种是老名字。fire 火团，ember 火星，slash 一道切线（往速度方向拉直），flash 十字闪，wave 贴地冲击环，spot 贴地光斑，crack 贴地裂纹 */
export const SH = { dot: 0, star: 1, shard: 2, ring: 3, puff: 4, leaf: 5, streak: 6, glow: 7, fire: 8, slash: 9, flash: 10, wave: 11, spot: 12, crack: 13, ember: 14 };
const col = new THREE.Color();
/** 预乘混合：盖住多少和添多少光分开给，顺手把底下的遮蔽抹掉 */
const MIX = { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor };
const END = /* glsl */`
    if (max(lit, cov) < 0.003) discard;
    gl_FragColor = vec4(c, 1.0);
    #include <gfx_out>
    gl_FragColor = vec4(gl_FragColor.rgb * lit, cov);
  }`;

class Particles {
  constructor(scene) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const mk = (n) => new THREE.InstancedBufferAttribute(new Float32Array(MAXP * n), n).setUsage(THREE.DynamicDrawUsage);
    this.aPos = mk(4); this.aCol = mk(4); this.aMisc = mk(4); this.aVel = mk(3);
    g.setAttribute('iPos', this.aPos); g.setAttribute('iCol', this.aCol); g.setAttribute('iMisc', this.aMisc); g.setAttribute('iVel', this.aVel);
    this.geo = g;
    const m = new THREE.ShaderMaterial({
      ...MIX, uniforms: gfxUniforms(),
      vertexShader: /* glsl */`
        attribute vec4 iPos, iCol, iMisc; attribute vec3 iVel; /* iMisc：样子+随机数  转角  活了几成  拉伸/环宽 */
        varying vec2 vUv; varying vec4 vCol, vA, vFog; varying vec3 vAmb, vSun, vSd; varying float vX;
        #include <gfx_pars>
        void main() {
          float k = floor(iMisc.x), size = iPos.w; vec2 p = position.xy; vUv = p; vCol = iCol; vX = iMisc.w; vec3 o = iPos.xyz, w;
          vec3 X = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), Y = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]), Z = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]), eye = normalize(cameraPosition - o); vec2 sd = vec2(dot(uSunDir, X), dot(uSunDir, Y)); float bias = 0.0;
          if (k > 10.5 && k < 13.5) { float c = cos(iMisc.y), s = sin(iMisc.y); vec2 q = mat2(c, s, -s, c) * p; w = o + vec3(q.x, 0.0, q.y) * size; bias = 0.42; } // 贴着地：往镜头挪一点，草挡不住
          else if (k == 6.0 || k == 9.0) { // 火花、切线：顺着去的方向拉成一条，头在前、尾在后
            float l = length(iVel); vec3 A = l > 1e-3 ? iVel / l : Y, S = normalize(cross(A, eye)); if (k == 6.0) w = o + (A * (p.y - 1.0) * (1.0 + iMisc.w * l * 1.5) + S * p.x * 0.3) * size; else { w = o + (A * p.y + S * p.x * iMisc.w) * size; bias = 1.2; }
          } else {
            vec2 a = vec2(cos(iMisc.y), sin(iMisc.y)), b = vec2(-a.y, a.x);
            if (k == 0.0) { vec2 v = vec2(dot(iVel, X), dot(iVel, Y)); float l = length(v), e = min(l * 0.055, 0.7); if (l > 0.4) { b = v / l * (1.0 + e); a = vec2(b.y, -b.x) / (1.0 + e) / (1.0 + e) * (1.0 - e * 0.25); } } // 水珠飞着的时候拉长
            w = o + (X * (a.x * p.x + b.x * p.y) + Y * (a.y * p.x + b.y * p.y)) * size; sd = vec2(dot(sd, normalize(a)), dot(sd, normalize(b))); bias = k == 4.0 || k == 8.0 ? size * 0.7 : k == 10.0 || k == 3.0 ? 1.2 : 0.12; // 尘土整团往前挪，不跟怪和石头切出硬边
          }
          vA = vec4(k, iMisc.z, fract(iMisc.x) * 1.12, w.y); vSd = normalize(vec3(sd, dot(uSunDir, Z)));
          if (k < 5.5 && k != 3.0 && k != 1.0) { vSun = uSunCol * gfxSun(o, vec3(0.0, 1.0, 0.0)); vAmb = (uSkyUp + uSkySide) * 0.8 + uSkyLow * 0.4 + gfxLamp(o, vec3(0.0, 1.0, 0.0), 1.0) * 1.3; } else { vSun = vec3(0.0); vAmb = vec3(1.0); }
          vFog = vec4(gfxFogC(o), gfxFogK(o)); vec4 v = viewMatrix * vec4(w, 1.0); gl_Position = projectionMatrix * v; if (bias > 0.0) { vec4 q = projectionMatrix * vec4(v.xyz - normalize(v.xyz) * bias, 1.0); gl_Position.z = q.z / q.w * gl_Position.w; }
        }`,
      fragmentShader: /* glsl */`
        varying vec2 vUv; varying vec4 vCol, vA, vFog; varying vec3 vAmb, vSun, vSd; varying float vX; uniform mediump sampler3D uNoise; uniform float uTime;
        float nz(vec3 p) { return texture(uNoise, p).r; }
        void main() {
          vec2 p = vUv; float r = length(p), T = vA.y, S = vA.z, lit = 0.0, cov = 0.0, soft = smoothstep(-0.12, 0.22, vA.w), px = max(fwidth(r), 0.004); vec3 c = vCol.rgb; int k = int(vA.x + 0.5);
          if (k == 0) { // 水珠：一颗小球，透光，亮点朝太阳
            if (r > 1.0) discard; vec3 n = vec3(p, sqrt(1.0 - r * r)); vec2 sd = normalize(vSd.xy + 1e-3); float u = dot(p, sd), g = 1.0 - smoothstep(0.1, 0.2 + px * 2.0, length((p - sd * 0.46) * vec2(1.0, 1.15))), back = smoothstep(0.1, 0.95, -u * 0.9 + r * 0.25); vec3 alb = c; // 亮点偏在朝太阳那侧，对面透出一弯光
            c = alb * (vAmb + vSun * (0.42 + 0.3 * u)) * (1.0 - 0.28 * smoothstep(0.7, 1.0, r)) + alb * (vSun * 0.75 + 0.2) * back; c = mix(c, vSun * 1.15 + 0.35, g * 0.92); lit = cov = 1.0 - smoothstep(1.0 - px * 1.6, 1.0, r);
          } else if (k == 1) { // 星：胖五角，一瓣亮一瓣暗，外头一圈光
            vec2 q = p * 1.5; float a = atan(q.x, q.y), g = 1.2566371, f = abs(mod(a + g * 0.5, g) - g * 0.5), l = length(q); vec2 u = l * vec2(cos(f), sin(f)); float d = dot(u - vec2(0.92, 0.0), vec2(0.62, 0.785)), s = 1.0 - smoothstep(-px, px, d - 0.04), side = step(0.0, mod(a + g * 0.5, g) - g * 0.5), b = max(0.0, 1.0 - r); c = mix(c, vec3(1.0), 0.04 + 0.4 * smoothstep(-0.1, -0.5, d)) * mix(0.92, 1.35, side) * 1.12; float hal = b * b * 0.5; lit = max(s, hal); cov = max(s, hal * 0.3); c = mix(vCol.rgb * 1.6, c, s);
          } else if (k == 2) { // 碎片：几个切面，转到某个角度闪一下
            float d = -9.0, z = 0.0, m = -9.0; for (int i = 0; i < 5; i++) { float f = float(i), h = fract(sin(f * 12.9 + S * 78.2) * 43758.5), a = (f + h * 0.7) * 1.2566371; vec2 n = vec2(cos(a), sin(a)); float e = dot(p, n) - 0.5 - 0.36 * fract(h * 7.3); if (e > d) { d = e; z = dot(n, vSd.xy); } } // 五条边围出来的一块，边上斜切一刀，露出一圈亮暗不同的侧面
            float top = smoothstep(-0.2 - px, -0.2 + px, d), g = pow(max(0.0, sin(uTime * 12.0 + S * 40.0)), 16.0), br = smoothstep(0.35, 0.8, dot(c, vec3(0.3333))); lit = cov = 1.0 - smoothstep(-px, px, d); vec3 alb = c; c = alb * (vAmb + vSun * (mix(0.85, 0.42 + 0.75 * z, top))) + alb * 0.2 * br; c += (vSun + 0.4) * br * (g * 1.5 * (1.0 - top) + 0.35 * top * max(z, 0.0));
          } else if (k == 3) { float w = mix(0.3, 0.03, T), d = abs(r - 0.94 + w) - w * 0.5; lit = (1.0 - smoothstep(0.0, w * 0.6 + px, d)) * (1.0 - T); c = mix(c, vec3(1.0), 0.5) * 1.7; cov = lit * 0.4; }
          else if (k == 4) { // 尘土：噪声啃出边，受光的一面亮，背光的一面带天色
            vec4 a = texture(uNoise, vec3(p * 0.3 + S * 7.0, S * 3.0 + T * 0.35)); float n = a.r * 0.65 + nz(vec3(p * 0.72 - S * 5.0, S + T * 0.5)) * 0.35, d = smoothstep(0.0, 0.62, 1.0 - r + (n - 0.5) * 0.8 - T * T * 0.5); vec3 u = normalize(vec3(p + (a.gb * 2.0 - 1.0) * 0.5, 0.55)); float l = clamp(dot(u, vSd) * 0.6 + 0.4, 0.0, 1.0); c *= min(vAmb, vec3(1.1)) * 0.95 + vSun * (0.2 + 0.72 * l * l); c = mix(vec3(dot(c, vec3(0.3, 0.6, 0.1))), c, 0.7); lit = cov = d * soft * (1.0 - T) * (1.0 + T * 0.6) * 0.84; // 往灰里收一点：尘土别被橙光染成胡萝卜色
          } else if (k == 5) { // 叶子：绕着自己翻，翻过来是浅的那面
            float f = cos(uTime * (5.0 + S * 6.0) + S * 40.0), w = max(abs(f), 0.16); vec2 q = vec2(p.x / w, p.y); float e = 0.42 * (1.0 - q.y * q.y) * (1.0 + 0.35 * q.y); lit = cov = (1.0 - smoothstep(e - px, e + px * 2.0, abs(q.x))) * step(abs(q.y), 1.0); c = mix(c, mix(c, vec3(1.0, 1.0, 0.7), 0.35), step(f, 0.0)); c = c * (vAmb + vSun * (0.4 + 0.6 * abs(f))) * (1.0 - 0.3 * smoothstep(0.07, 0.0, abs(q.x)));
          } else if (k == 6) { // 火花：头白热，尾巴变色、变细、散掉
            float y = p.y * 0.5 + 0.5, w = y * y * (1.0 - smoothstep(0.94, 1.0, y) * 0.6), x = abs(p.x) / max(w, 0.02), b = max(0.0, 1.0 - x), h = smoothstep(0.55, 1.0, y); lit = b * (0.25 + 0.75 * h) * (1.0 - T * T); c = mix(c * 1.6, vec3(1.0, 0.97, 0.9) * 2.4, smoothstep(0.25, 0.9, b * h)); cov = lit * 0.25;
          } else if (k == 7) { float b = max(0.0, 1.0 - r); lit = b * b; c *= 1.0 + 1.4 * smoothstep(0.45, 0.9, b); cov = 0.0; }
          else if (k == 8) { // 火团：里头白黄，外头红，边上被啃掉，越老越红
            float n = nz(vec3(p.x * 0.42 + S * 5.0, p.y * 0.42 - T * 0.9, S * 3.0 + T * 0.5)) * 0.65 + nz(vec3(p * 0.95 + S * 9.0, T * 1.2 + S)) * 0.35, d = 1.0 - r + (n - 0.5) * 1.15 - T * T * 0.9, a = smoothstep(0.0, 0.3, d), h = clamp(d * 1.5 + (c.g - 0.2) * 0.6 - T * 0.75, 0.0, 1.0); c = mix(mix(vec3(0.7, 0.035, 0.01), vec3(1.2, 0.26, 0.015), smoothstep(0.05, 0.45, h)), vec3(1.8, 1.2, 0.28), smoothstep(0.45, 1.0, h)); lit = a * (1.0 - T * T); cov = lit * 0.9;
          } else if (k == 9) { // 切线：中间粗两头尖，一亮就细下去
            float y = 1.0 - p.y * p.y, w = y * y * (1.0 - T * 0.85), x = abs(p.x) / max(w, 0.01), b = max(0.0, 1.0 - x); lit = min(1.0, b * 1.6) * (1.0 - T * T); c = mix(c * 1.8, vec3(2.6), smoothstep(0.25, 0.8, b)); cov = lit * 0.5;
          } else if (k == 10) { // 十字闪：四长四短的尖，中间一团白
            float a = atan(p.y, p.x), s4 = pow(abs(cos(a * 2.0)), 26.0), s8 = pow(abs(sin(a * 2.0)), 40.0) * 0.55, b = max(0.0, 1.0 - r / (0.24 + 0.76 * (s4 + s8))), g = max(0.0, 1.0 - r * 1.5), f = (1.0 - T); lit = min(1.0, b * b * 1.6 + g * g * g) * f; c = mix(c * 1.7, vec3(2.8), smoothstep(0.3, 0.8, lit)); cov = lit * 0.3;
          } else if (k == 11) { // 冲击环：最外一道亮边，后头拖一截渐淡的气浪，被噪声扯碎
            if (r > 1.0) discard; float a = atan(p.y, p.x); vec2 u = p / max(r, 0.01); float g = nz(vec3(u * 0.8 + S * 7.0, S * 3.0)), n = nz(vec3(u * 1.7 + S, r * 1.1 + S * 5.0)), w = vX * (1.0 - T * 0.5), R = 0.95 - (g - 0.35) * 0.07 * (0.3 + T), q = (R - r) / w, f = (1.0 - T) * (1.0 - T * 0.4), th = (0.012 + 0.03 * f) * (0.4 + 1.1 * n);
            float e = smoothstep(px * 1.5 + th, 0.0, abs(r - R + th)) * (0.35 + 0.8 * smoothstep(0.3, 0.6, g)), tail = q > 0.0 && q < 1.0 ? (1.0 - q) * (1.0 - q * 0.4) * smoothstep(0.28, 0.68, n + (1.0 - q) * 0.22) : 0.0; e = min(e, 1.0); lit = max(e, tail * 0.72) * f; c = mix(c, vec3(1.0), 0.5 * e) * (1.05 + 0.9 * e); cov = lit * 0.6;
          } else if (k == 12) { float b = max(0.0, 1.0 - r); lit = b * b; cov = lit * 0.15; c *= 1.2; }
          else if (k == 13) { // 地裂：几道往外爬的缝，刚裂开时缝里是烫的
            if (r > 1.0) discard; float a = atan(p.y, p.x), n = nz(vec3(p * 0.62 + S * 3.0, S)), g = a + (n - 0.5) * 1.5, m = floor(g / 0.6981317 + S * 9.0), h = fract(sin(m * 45.3 + S * 9.7) * 4375.5), q = abs(fract(g / 0.6981317 + S * 9.0) - 0.5 + (h - 0.5) * 0.4) * r * 0.7, len = 0.45 + 0.55 * h, w = 0.034 * max(0.0, 1.0 - r / len) * (0.5 + n); float s = smoothstep(w + px, w, q) * step(r, len), f = 1.0 - smoothstep(0.55, 1.0, T); cov = s * f * 0.85; float hot = max(0.0, 1.0 - T * 3.0); c = mix(vec3(0.05, 0.03, 0.05), c * 2.2, hot * smoothstep(w, 0.0, q)); lit = cov;
          }
          else if (k == 14) { float b = max(0.0, 1.0 - r), f = 0.75 + 0.25 * sin(uTime * 30.0 + S * 60.0), h = smoothstep(0.5, 0.72, b); lit = max(h, b * b * 0.55) * f; c = mix(c * vec3(1.5, 1.2, 1.0), vec3(2.2, 1.7, 0.8), smoothstep(0.62, 0.95, b)); cov = h * 0.6; }
          lit *= vCol.a; cov *= vCol.a; c = mix(c, vFog.rgb, vFog.a);${END}`,
    });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 20; this.mesh.layers.enable(1); scene.add(this.mesh);
    this.p = [];
  }
  add(o) {
    if (this.p.length >= MAXP) { this.ri = ((this.ri ?? 0) + 1) % MAXP; this.p[this.ri] = o; return; } // 满了就顶掉旧的，新火花不能丢
    this.p.push(o);
  }
  /** floor(x, z) 脚下多高；悬空的地方是一个很低的数，碎屑会一直掉进云里 */
  update(dt, floor) {
    const P = this.p; let n = 0;
    const a = this.aPos.array, c = this.aCol.array, m = this.aMisc.array, v = this.aVel.array;
    for (let i = 0; i < P.length; i++) {
      const q = P[i];
      q.t += dt;
      if (q.t >= q.life) continue;
      if (q.t < 0) { P[n++] = q; a[(n - 1) * 4 + 3] = 0; continue; }
      if (!q.still) {
        const dr = Math.exp(-q.drag * dt); q.vx *= dr; q.vz *= dr; q.vy = q.vy * dr - q.g * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
        if (q.y < 0.05 && q.g > 0 && q.vy < 0) { const h = floor(q.x, q.z); if (h > -1 && q.y < h + 0.05 && q.y > h - 0.5) { q.y = h + 0.05; q.vy *= -0.4; q.vx *= 0.6; q.vz *= 0.6; } }
        q.rot += q.spin * dt;
      }
      const t = q.t / q.life;
      const size = q.wave ? q.size * ease.outCubic(t) + 0.01 : q.still ? q.size : q.grow ? q.size * (0.35 + 0.65 * ease.outCubic(t)) : q.size * (t < 0.15 ? 0.6 + t / 0.15 * 0.4 : 1 - ((t - 0.15) / 0.85) ** 2);
      const i4 = n * 4, i3 = n * 3;
      a[i4] = q.x; a[i4 + 1] = q.y; a[i4 + 2] = q.z; a[i4 + 3] = size;
      c[i4] = q.r; c[i4 + 1] = q.gg; c[i4 + 2] = q.b; c[i4 + 3] = q.fade ? q.a * (1 - t) : q.a;
      m[i4] = q.shape + (q.seed ??= Math.random() * 0.89); m[i4 + 1] = q.rot; m[i4 + 2] = t; m[i4 + 3] = q.stretch;
      v[i3] = q.vx; v[i3 + 1] = q.vy; v[i3 + 2] = q.vz;
      P[n++] = q;
    }
    P.length = n;
    this.geo.instanceCount = n;
    this.mesh.visible = n > 0;
    for (const at of [this.aPos, this.aCol, this.aMisc, this.aVel]) { at.clearUpdateRanges(); at.addUpdateRange(0, n * at.itemSize); at.needsUpdate = true; }
  }
}

/** 攻击预警的贴地图形（老接口 warn 用，眼下没有哪座岛用到）。一个材质一个实例，对象池复用 */
class Decals {
  constructor(scene) { this.scene = scene; this.pool = []; this.live = []; this.geo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2); }
  get() {
    let res = this.pool.pop();
    if (!res) {
      const m = overlay(new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
        uniforms: { uC: { value: new THREE.Color() }, uT: { value: 0 }, uK: { value: 0 }, uP: { value: new THREE.Vector4() }, uS: { value: new THREE.Vector2(1, 1) } },
        vertexShader: 'varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: /* glsl */`
          varying vec2 vP; uniform vec3 uC; uniform float uT, uK; uniform vec4 uP; uniform vec2 uS;
          void main() { // 1 圆、2 扇形（uP.x 半角）、3 直线（+z）。墨线 + 白线双描边，里头几乎不透
            float r = length(vP), a = 0.0; vec3 c = uC; float dm = uK < 1.5 ? (1.0 - r) * uS.x : uK < 2.5 ? min((1.0 - r) * uS.x, (uP.x - abs(atan(vP.x, vP.y))) * r * uS.x) : min((1.0 - abs(vP.x)) * uS.x, (1.0 - abs(vP.y)) * uS.y);
            float px = fwidth(length(vP * uS)), hs = min(uS.x, uK < 2.5 ? uS.x : uS.y), ink = min(max(0.12, px * 2.0), hs * 0.2), ln = ink + min(max(0.2, px * 3.0), hs * 0.25); if (dm < 0.0) discard;
            float prog = uK < 2.5 ? step(r, uT) : step(vP.y * 0.5 + 0.5, uT); if (dm < ink) { c = vec3(0.012, 0.004, 0.03); a = 0.95; } else if (dm < ln) { c = mix(uC, vec3(1.0), 0.82); a = 1.0; } else { c = uC * mix(vec3(0.66, 0.2, 0.4), vec3(1.0), prog); a = mix(0.86, 0.95, prog); }
            gl_FragColor = vec4(c, a);
            #include <gfx_out>
          }`,
      }));
      const mesh = new THREE.Mesh(this.geo, m); mesh.renderOrder = 14; res = { mesh, u: m.uniforms };
    }
    const d = { mesh: res.mesh, u: res.u }; this.scene.add(d.mesh); this.live.push(d); d.t = 0; d.cancelled = false; d.follow = null; d.onDone = null; return d; // 句柄每次新建：旧句柄的 cancelled 不会误伤已被复用的贴花
  }
  update(dt) {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const d = this.live[i]; d.t += dt; const t = d.t / d.life;
      if (t >= 1 || d.cancelled) { this.live.splice(i, 1); this.scene.remove(d.mesh); this.pool.push(d); if (!d.cancelled) d.onDone?.(); continue; }
      if (d.follow) { d.mesh.position.x = d.follow.x; d.mesh.position.z = d.follow.z; } d.u.uT.value = t;
    }
  }
  clear() { for (const d of this.live) { this.scene.remove(d.mesh); this.pool.push(d); } this.live.length = 0; }
}

const SUB = 4, COLS = 5;
/**
 * 刀光：记下剑身每一帧的里外两端，连成一条月牙。
 * 截面是有厚度的：里头薄、往外隆起、外沿一道亮刃，刃下再折下去一条深色的唇，俯视看得出是一片东西而不是一层膜。
 * 剑越长只亮靠外的那几格，越往后里沿越往外收，所以不会糊住棋盘；总共留不到 0.3 秒。
 */
export class ArcTrail {
  constructor(scene, { life = 0.2, max = 90 } = {}) {
    this.life = life; this.max = max; this.s = []; this.glow = null; const V = this.cap = max * SUB, g = this.geo = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(V * COLS * 3), 3).setUsage(THREE.DynamicDrawUsage); this.dat = new THREE.BufferAttribute(new Float32Array(V * COLS * 3), 3).setUsage(THREE.DynamicDrawUsage); // 年龄, 从里到外 0..1（过 1 是唇）, 沿弧走了多远(米)
    g.setAttribute('position', this.pos); g.setAttribute('aD', this.dat); const idx = []; for (let i = 0; i < V - 1; i++) for (let j = 0; j < COLS - 1; j++) { const a = i * COLS + j, b = a + COLS; idx.push(a, a + 1, b, a + 1, b + 1, b); } g.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({
      ...MIX, uniforms: gfxUniforms({ uC: { value: new THREE.Color(0xffffff) }, uC2: { value: new THREE.Color(0x66ccff) }, uA: { value: 1 }, uW: { value: 1 } }),
      vertexShader: 'attribute vec3 aD; varying vec3 vD; void main(){ vD = aD; vec4 v = viewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * v; vec4 q = projectionMatrix * vec4(v.xyz - normalize(v.xyz) * 0.5, 1.0); gl_Position.z = q.z / q.w * gl_Position.w; }',
      fragmentShader: /* glsl */`
        varying vec3 vD; uniform vec3 uC, uC2; uniform float uA, uW, uTime; uniform mediump sampler3D uNoise;
        void main() {
          float a = clamp(vD.x, 0.0, 1.0), v = vD.y, f = 1.0 - a, lit, cov; vec3 c;
          float n = texture(uNoise, vec3(v * uW * 0.34, vD.z * 0.022, 0.31)).r, m = texture(uNoise, vec3(v * uW * 0.12 + 0.4, vD.z * 0.11 - uTime * 0.6, 0.7)).r;
          if (v > 1.0) { float k = v - 1.0; c = uC2 * uC2 * 0.55 + uC2 * 0.12; lit = cov = (1.0 - k * 0.5) * f * 0.75; } // 刃底下那道唇，深一号
          else {
            float w = 0.08 + 0.07 * f, e = smoothstep(w, w * 0.25, (1.0 - v) * uW * 0.5 * (0.6 + a)), body = v * (0.24 + 0.7 * smoothstep(0.32, 0.68, n)) * f * (0.4 + 0.6 * f), wob = (m - 0.5) * (0.12 + 0.5 * a), echo = smoothstep(0.05, 0.0, abs(v - 0.68 - wob * 0.6)) * f * 0.6; // echo 是晃着的残影
            float head = smoothstep(0.16, 0.0, a); c = mix(uC2 * 1.1, uC, clamp(e + head * 0.5 * v, 0.0, 1.0)); c *= 1.0 + 1.3 * e * f + 0.5 * head * v; lit = clamp(max(e * pow(f, 0.7), max(body, echo)) + head * v * v * 0.3, 0.0, 1.0); cov = lit * mix(0.5, 0.8, e);
          }
          lit *= uA; cov *= uA;${END}`,
    });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 12; this.mesh.visible = false; this.mesh.layers.enable(1); scene.add(this.mesh); this.scene = scene;
  }
  /** x0..z1: 内端与外端的世界坐标；brk=true 表示与前一采样断开 */
  add(x0, y0, z0, x1, y1, z1, brk = false) { if (brk) this.s.length = 0; this.s.unshift([x0, y0, z0, x1, y1, z1, 0, 0]); if (this.s.length > this.max) this.s.length = this.max; }
  update(dt) {
    const S = this.s, mv = S.length > 1 ? Math.hypot(S[0][3] - S[1][3], S[0][5] - S[1][5]) / Math.max(dt, 1e-3) : 99, slow = S.length > 1 && S[0][7] === 0 && mv < 5 ? 0.12 : 1; // 砍中顿住的那几帧剑不动，刀光也跟着停，不然弧会断成一小截
    for (const s of S) { s[6] += dt * slow; s[7] += dt; } while (S.length && (S[S.length - 1][6] > this.life || S[S.length - 1][7] > 0.3)) S.pop(); // 不管停没停，0.3 秒必收
    const n = S.length; this.mesh.visible = n > 1; if (n < 2) return; if (this.glow && this.glow !== this.had) this.mat.uniforms.uC2.value.set(this.had = this.glow);
    const p = this.pos.array, d = this.dat.array, q = [0, 0, 0, 0, 0, 0, 0], N = Math.min(this.cap, (n - 1) * SUB + 1); let run = 0, lx, lz; const len = Math.hypot(S[0][3] - S[0][0], S[0][5] - S[0][2]) || 1, s0 = Math.max(0, 1 - 5.2 / len); this.mat.uniforms.uW.value = len * (1 - s0); // 只亮外头三格
    for (let i = 0; i < N; i++) { // 采样之间用平滑曲线补点：一帧转九度，直着连会看出棱角
      const k = i / SUB, i1 = Math.min(n - 2, k | 0), t = k - i1, A = S[Math.max(0, i1 - 1)], B = S[i1], E = S[i1 + 1], F = S[Math.min(n - 1, i1 + 2)], t2 = t * t, t3 = t2 * t; for (let j = 0; j < 6; j++) q[j] = 0.5 * (2 * B[j] + (E[j] - A[j]) * t + (2 * A[j] - 5 * B[j] + 4 * E[j] - F[j]) * t2 + (3 * B[j] - A[j] - 3 * E[j] + F[j]) * t3); q[6] = B[6] + (E[6] - B[6]) * t;
      const age = q[6] / this.life; if (i) run += Math.hypot(q[3] - lx, q[5] - lz); lx = q[3]; lz = q[5]; const r0 = s0 + (1 - s0) * age * 0.72, H = 0.16 * (1 - age);
      for (let c = 0; c < COLS; c++) { const v = [0, 0.4, 0.75, 1, 1][c], r = r0 + (1 - r0) * v, h = [0, 0.5, 0.95, 0.6, -0.9][c] * H, o = (i * COLS + c) * 3; p[o] = q[0] + (q[3] - q[0]) * r; p[o + 1] = q[1] + (q[4] - q[1]) * r + h; p[o + 2] = q[2] + (q[5] - q[2]) * r; d[o] = age; d[o + 1] = c === 4 ? 2 : v; d[o + 2] = run; }
    }
    this.geo.setDrawRange(0, (N - 1) * (COLS - 1) * 6); for (const a of [this.pos, this.dat]) { a.clearUpdateRanges(); a.addUpdateRange(0, N * COLS * 3); a.needsUpdate = true; }
  }
  clear() { this.s.length = 0; this.mesh.visible = false; }
  dispose() { this.scene.remove(this.mesh); this.geo.dispose(); this.mat.dispose(); }
}

/* ———— 火舌嘴前那团火 ———— */
/** 三片顺着火苗方向的带子：两片大的错开高低，一片小的当芯。每片都自己转过来朝着镜头，从哪头看都是一团 */
export const flameGeo = () => {
  const p = [], n = [], idx = [], K = [[1, 0, 0.06], [0.8, 0.37, 0.16], [0.55, 0.71, 0.02]], N = 6; // [大小, 错开的随机数, 抬高]
  for (const [s, r, h] of K) { const b = p.length / 3; for (let i = 0; i <= N; i++) for (const x of [-1, 1]) { p.push(x, h, i / N); n.push(s, r, 0); } for (let i = 0; i < N; i++) { const a = b + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex(idx); g.boundingBox = new THREE.Box3(new THREE.Vector3(-0.42, -0.42, 0), new THREE.Vector3(0.42, 0.42, 1.6)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0.8), 1); return g;
};
/** 噪声往外冒、边上被啃成一条条，里头白黄、外头橙红；一亮一暗的波从根上往尖上跑，像热浪 */
export const flameMat = () => new THREE.ShaderMaterial({
  ...MIX, uniforms: gfxUniforms(),
  vertexShader: /* glsl */`
    varying vec2 vU; varying vec4 vR; uniform float uTime;
    void main() {
      mat4 m = modelMatrix * instanceMatrix; vec3 O = m[3].xyz, D = m[2].xyz; float L = length(D) * 1.6, y = position.z, r = normal.y, ph = fract(sin(dot(O.xz, vec2(1.7, 3.1))) * 43.7) * 6.28; D = normalize(D);
      vec3 eye = normalize(cameraPosition - O), S = normalize(cross(D, eye)); float W = length(m[0].xyz) * 0.56 * normal.x;
      vec3 w = O + D * (L * y * mix(1.0, 0.86, 1.0 - normal.x)) + vec3(0.0, position.y + y * y * 0.42, 0.0) + S * (sin(uTime * 9.0 + ph + y * 4.0 + r * 9.0) * 0.1 * y * y); // 火尖往上舔、左右甩
      w += S * position.x * W; vU = vec2(position.x, y); vR = vec4(r, ph, normal.x, w.y); vec4 v = viewMatrix * vec4(w, 1.0); gl_Position = projectionMatrix * v; vec4 q = projectionMatrix * vec4(v.xyz - normalize(v.xyz) * (0.25 + 0.2 * (1.0 - normal.x)), 1.0); gl_Position.z = q.z / q.w * gl_Position.w;
    }`,
  fragmentShader: /* glsl */`
    varying vec2 vU; varying vec4 vR; uniform float uTime; uniform mediump sampler3D uNoise;
    void main() {
      float y = vU.y, x = vU.x, t = uTime * 1.5 + vR.y; float n = texture(uNoise, vec3(x * 0.36 + vR.x * 3.0, y * 0.5 - t, t * 0.22 + vR.x)).r, m = texture(uNoise, vec3(x * 0.85 + vR.x, y * 1.05 - t * 1.7, 0.4 + vR.x)).r, f = n * 0.62 + m * 0.38;
      float w = mix(0.4, 0.95, smoothstep(0.0, 0.45, y)) * (1.0 - smoothstep(0.4, 1.06, y) * 0.86), e = 1.0 - abs(x) / w, d = e * 0.85 + (f - 0.52) * (0.9 + 1.7 * y) - smoothstep(0.55, 1.0, y) * 0.4 + 0.06, a = smoothstep(0.0, 0.16, d) * smoothstep(0.0, 0.06, y) * smoothstep(1.0, 0.82, y);
      float h = clamp(d * 1.15 + 0.3 * (1.0 - y) - 0.3 + (1.0 - vR.z) * 0.3 + (m - 0.5) * 0.5, 0.0, 1.2), wave = 0.9 + 0.2 * sin(y * 11.0 - uTime * 16.0 + vR.y); vec3 c = mix(vec3(0.8, 0.035, 0.008), vec3(1.12, 0.2, 0.012), smoothstep(0.02, 0.3, h)); c = mix(c, vec3(1.35, 0.5, 0.03), smoothstep(0.3, 0.6, h)); c = mix(c, vec3(1.7, 1.15, 0.24), smoothstep(0.6, 0.95, h)); c = mix(c, vec3(2.0, 1.75, 0.9), smoothstep(1.0, 1.2, h)); c *= wave; // 绿和蓝压得很低：叠亮了也还是火，不发粉
      float lit = a, cov = a * 0.94;${END}`,
});

/* ———— 飘字 ———— */
/** 上万的伤害写成 1.2万 */
const big = (n) => (n < 10000 ? String(Math.round(n)) : `${(n / 10000).toFixed(n < 1e5 ? 1 : 0)}万`);
const css = (c, a = 1) => `rgba(${c.map((v) => Math.round(clamp(v, 0, 255))).join(',')},${a})`, rgb = (h) => { col.set(h); return [col.r, col.g, col.b].map((v) => (v < 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055) * 255); }, blend = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
class Texts {
  constructor(G) { this.G = G; this.cv = document.getElementById('overlay'); this.cx = this.cv.getContext('2d'); this.list = []; this.bank = new Map(); document.fonts?.ready?.then(() => this.bank.clear()); document.fonts?.addEventListener?.('loadingdone', () => this.bank.clear()); }
  add(x, y, z, str, o = {}) {
    const k = this.G.view.dist / 26, num = typeof str === 'number' ? str : 0; let oy = 0;
    if (num) { // 伤害数字：o.on 打的是谁。同一只接连挨的加在一个数上，全场也不多留，免得糊成一片
      const same = this.list.find((q) => q.num && q.on === o.on && q.t < 0.3);
      if (same) { same.num += num; same.str = big(same.num); same.t = Math.min(same.t, 0.06); if (o.color === '#ffe14a') { same.size = o.size; same.color = o.color; } return; }
      let c = 0, all = 0; for (const q of this.list) if (q.num && q.t < q.life * 0.5) { all++; if (Math.abs(q.x - x) < 1.3 * k && Math.abs(q.z - z) < 1.5 * k) c++; }
      if (c > 1 || all > (o.pop ? 9 : 6)) return;
      oy = c * (o.size ?? 22) * 0.85; str = big(num);
    } else { // 同一句话接连出现时合成「原文×n」；带 key 的计数句只留最新一句
      const key = o.key ?? str, q = this.list.find((q) => q.key === key && (q.raw === str && !o.key ? q.age < 0.25 : q.t < q.life * (o.key ? 1 : 0.7)) && Math.hypot(q.x - x, q.z - z) < 3 * k);
      if (q) {
        if (q.raw === str) q.str = `${str}×${++q.n}`; else { q.raw = q.str = str; q.n = 1; q.age = 0; q.size = o.size ?? q.size; q.color = o.color ?? q.color; }
        q.t = 0.04; return;
      }
    }
    if (this.list.length > 70) this.list.shift();
    this.list.push({ raw: str, key: o.key ?? str, num, on: o.on, n: 1, age: 0, oy, x, y, z, str, t: 0, life: o.life ?? 0.7, size: o.size ?? 22, color: o.color ?? '#fff', stroke: o.stroke, vy: o.vy ?? 2.4, jx: rand(-0.4, 0.4), pop: o.pop ?? 1.6, rot: o.rot ?? rand(-0.05, 0.05) });
  }
  /** 一句话先画好存着，以后只贴图：渐变、描边、软影子每帧现画太费。描边是字色压暗的深色，不是黑 */
  card(t, k) {
    const key = `${t.str}|${t.size}|${t.color}|${t.stroke ?? ''}|${k.toFixed(2)}`; let b = this.bank.get(key); if (b) return b; if (this.bank.size > 48) this.bank.delete(this.bank.keys().next().value);
    const cv = document.createElement('canvas'), cx = cv.getContext('2d'), s = t.size * k, font = `900 ${s}px ui-rounded, "PingFang SC", "HarmonyOS Sans SC", "MiSans", "Noto Sans SC", "Microsoft YaHei", sans-serif`; cx.font = font; const w = cx.measureText(t.str).width, m = Math.ceil(s * 0.55); cv.width = Math.ceil(w + m * 2); cv.height = Math.ceil(s * 1.3 + m * 2); const X = cv.width / 2, Y = cv.height / 2, C = rgb(t.color), lum = (C[0] + C[1] + C[2]) / 765, sat = Math.max(...C) - Math.min(...C), dark = t.stroke ? rgb(t.stroke) : sat < 60 ? [104, 92, 170] : C.map((v, i) => clamp(v * v / 255 * 0.42 + [26, 10, 22][i], 0, 150) * (0.75 + 0.25 * lum)); // 白字用靛蓝边，彩字用自己压深的颜色
    cx.font = font; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.lineJoin = 'round'; cx.miterLimit = 2;
    cx.shadowColor = css(dark.map((v) => v * 0.45), 0.42); cx.shadowBlur = s * 0.16; cx.shadowOffsetY = s * 0.08; cx.lineWidth = s * 0.2; cx.strokeStyle = css(dark, 0.96); cx.strokeText(t.str, X, Y); cx.shadowColor = 'transparent';
    const g = cx.createLinearGradient(0, Y - s * 0.46, 0, Y + s * 0.46); g.addColorStop(0, css(blend(C, [255, 255, 255], 0.72))); g.addColorStop(0.45, css(blend(C, [255, 255, 255], 0.16))); g.addColorStop(1, css(blend(C, dark, 0.14))); cx.fillStyle = cx.strokeStyle = g; cx.lineWidth = Math.max(0.4, s * 0.065 - 1.3); cx.strokeText(t.str, X, Y); cx.fillText(t.str, X, Y); // 字身再描细细一圈，压得住花背景
    b = { cv, w: cv.width / k, h: cv.height / k }; this.bank.set(key, b); return b;
  }
  draw(dt) {
    const { cv, cx, G } = this, dpr = Math.min(devicePixelRatio || 1, 1.5) * Math.max(0.6, G.view.quality), idle = !this.list.length && !G.ui?.drawOverlay; if (idle !== this.idle) { this.idle = idle; cv.style.display = idle ? 'none' : ''; } if (idle) return; // 没字的时候这层整个撤掉：白铺一张全屏透明画布，合成也要花显卡
    const w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    cx.setTransform(1, 0, 0, 1, 0, 0);
    cx.clearRect(0, 0, w, h);
    const o = {}, ks = clamp((G.ui?.u ?? 16) / 16, 0.9, 1.6);
    for (let i = this.list.length - 1; i >= 0; i--) {
      const t = this.list[i];
      t.t += dt; t.age += dt;
      const k = t.t / t.life;
      if (k >= 1) { this.list.splice(i, 1); continue; }
      G.view.toScreen(t.x + t.jx * k, t.y + t.vy * ease.outCubic(k), t.z, o);
      if (o.behind) continue;
      const s = k < 0.16 ? 0.4 + (t.pop - 0.4) * ease.outCubic(k / 0.16) : k < 0.34 ? t.pop - (t.pop - 1) * smooth((k - 0.16) / 0.18) : 1, b = this.card(t, dpr * ks * (t.size > 30 ? 1.2 : 1.35)); // 弹出来那一下放大，存的图稍微大一点才不糊
      const half = b.w * ks * s / 2, x = clamp(o.x, Math.min(half + 4, innerWidth / 2), Math.max(innerWidth - half - 4, innerWidth / 2)); // 别出屏幕
      cx.setTransform(dpr * s * ks, 0, 0, dpr * s * ks, x * dpr, (o.y - t.oy * ks) * dpr); cx.rotate(t.rot); cx.globalAlpha = k > 0.72 ? (1 - k) / 0.28 : 1; cx.drawImage(b.cv, -b.w / 2, -b.h / 2, b.w, b.h);
    }
    cx.globalAlpha = 1;
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.G.ui?.drawOverlay?.(cx);
  }
}
const smooth = (k) => k * k * (3 - 2 * k);

export class FX {
  constructor(G) {
    this.G = G; this.lights = [];
    this.parts = new Particles(G.view.scene);
    this.decals = new Decals(G.view.scene);
    this.texts = new Texts(G);
    G.arch?.define('flame', flameGeo, { max: 30, shadow: false, outline: false, mat: flameMat, order: 9, light: { color: 0xff8a38, r: 3.4, k: 0.3, p: [0, 0.35, 0.75] } }); // 火舌嘴前的火换成会烧的，名字不变，play.js 照旧往里推
/** 世界上这一点脚下多高：陆地 0，水面往下一点，悬空是 -99。上一座岛还在就也算 */
    const at = (I, s, x, z) => { const { lv } = I, c = Math.round((x - I.bx - I.off.x) / 1.7 + I.ox), r = Math.round((z - I.bz - I.off.z) / 1.7 + I.oz), t = terr(lv, s, c, r); return t === LAND.void ? -99 : t === LAND.water ? -0.16 : 0; };
    this.floor = (x, z) => { const P = G.play, I = P?.isle; if (!I?.lv || !P.s) return 0; const h = at(I, P.s, x, z); return h < -1 && P.prev?.now ? at(P.prev, P.prev.now, x, z) : h; };
  }

  /**
   * 粒子爆发。o: { n, color|colors, speed:[a,b], up:[a,b], size:[a,b], life:[a,b], shape, g, drag, ang, spread, r(出生半径), grow, fade, stretch, a, delay }
   */
  burst(x, y, z, o = {}) {
    // 粒子尺寸随视距放大一点，远景也看得清
    const vs = this.sizeK();
    const n = Math.round(o.n ?? 8);
    for (let i = 0; i < n; i++) {
      const a = o.ang !== undefined ? o.ang + rand(-(o.spread ?? 0.5), o.spread ?? 0.5) : rand(TAU);
      const sp = rand(...(o.speed ?? [2, 6])), rr = o.r ? rand(o.r) : 0;
      col.set(o.colors ? pick(o.colors) : o.color ?? 0xffffff); let shape = o.shape ?? 0; if (shape === SH.puff && col.r > 0.8 && col.b < 0.12) shape = SH.fire; else if (shape === SH.dot && col.r > 0.8 && col.g > 0.1 && col.b < 0.12) shape = SH.ember; // 火色、金色的不是水：烟团算火，小点算火星，自己发亮
      this.parts.add({
        x: x + Math.sin(a) * rr, y: y + rand(-0.1, 0.1), z: z + Math.cos(a) * rr,
        vx: Math.sin(a) * sp, vz: Math.cos(a) * sp, vy: rand(...(o.up ?? [1, 5])),
        g: o.g ?? 14, drag: o.drag ?? 1.5, size: rand(...(o.size ?? [0.1, 0.24])) * vs * (shape === SH.ember ? 1.5 : 1), life: rand(...(o.life ?? [0.35, 0.7])), t: -(o.delay ?? 0),
        r: col.r, gg: col.g, b: col.b, a: o.a ?? 1, shape, rot: rand(TAU), spin: rand(-8, 8), grow: o.grow, fade: o.fade, stretch: o.stretch ?? 0.08,
      });
    }
  }
  /** 钉在原地的一张：闪光、切线、光斑、裂纹、冲击环。o: { color, size, life, rot, dir:[x,y,z], w, wave, a, delay } */
  stamp(shape, x, y, z, o = {}) {
    col.set(o.color ?? 0xffffff); const [vx, vy, vz] = o.dir ?? [0, 0, 0], q = { x, y, z, vx, vy, vz, g: 0, drag: 0, size: o.size ?? 1, life: o.life ?? 0.12, t: -(o.delay ?? 0), r: col.r, gg: col.g, b: col.b, a: o.a ?? 1, shape, rot: o.rot ?? rand(TAU), spin: 0, still: true, wave: o.wave, fade: o.fade, stretch: o.w ?? 0.1 }; this.parts.add(q); return q;
  }
  /** 一闪就灭的点光，照亮四周的草和怪。k 过 1 草会发荧光黄 */
  light(x, y, z, color, r = 4, k = 0.8, life = 0.16) { if (this.lights.length > 5) this.lights.shift(); this.lights.push({ x, y, z, color, r, k, life, t: 0 }); }
  sizeK() { return clamp(this.G.view.dist / 26, 0.9, 2.2); }

  // —— 常用预设 ——
  pop(x, y, z, color, k = 1) {
    this.burst(x, y, z, { n: 8 * k, color, speed: [3, 9], up: [2, 7], size: [0.08, 0.22], shape: SH.dot }); this.burst(x, y, z, { n: 4 * k, color, speed: [0.5, 2.5], up: [0.4, 1.6], size: [0.35 * k, 0.6 * k], life: [0.25, 0.45], shape: SH.puff, g: -0.5, drag: 3, grow: true, a: 0.75 });
    this.stamp(SH.ring, x, y, z, { size: 1.05 * k, life: 0.24, wave: true, color }); this.stamp(SH.flash, x, y + 0.2, z, { size: 1.1 * k, life: 0.1, color });
  }
  spark(x, y, z, ang, color = 0xffe27a, n = 6) { this.burst(x, y, z, { n, color, ang, spread: 0.7, speed: [8, 18], up: [1, 6], size: [0.14, 0.28], life: [0.12, 0.3], shape: SH.streak, g: 10, drag: 3 }); }
  dust(x, y, z, n = 6, r = 0.4, color = 0xe9dcc0) { this.burst(x, y, z, { n, color, r, speed: [1, 3 + r], up: [0.3, 1.4], size: [0.3, 0.68], life: [0.4, 0.85], shape: SH.puff, g: -0.4, drag: 3.2, grow: true }); }
  puff(x, y, z, n, color, size) { this.burst(x, y, z, { n, color, r: size * 0.6, speed: [0.4, 1.6], up: [0.4, 1.6], size: [size * 0.5, size], life: [0.22, 0.42], shape: SH.puff, g: 0, drag: 2, grow: true, a: 0.8 }); }
  leaves(x, y, z, n, colors) { this.burst(x, y, z, { n, colors, speed: [1, 5], up: [2, 6], size: [0.11, 0.2], life: [0.6, 1.2], shape: SH.leaf, g: 5, drag: 2.5 }); }
  stars(x, y, z, n, color = 0xffe066) { this.burst(x, y, z, { n, color, speed: [2, 7], up: [2, 8], size: [0.18, 0.4], life: [0.4, 0.8], shape: SH.star, g: 6, drag: 2 }); }

  /** 贴地冲击环，width 是气浪占半径的几成。同屏最多 14 个，再多就把最老的收掉：叠多了也看不清敌方的红圈 */
  ring(x, z, r, { color = 0xffffff, life = 0.35, width = 0.4, y = 0.08, a = 1 } = {}) {
    const P = this.parts.p; let n = 0, old = null; for (const q of P) if (q.shape === SH.wave && q.t < q.life) { n++; old ??= q; } if (n >= 14) old.t = old.life;
    return this.stamp(SH.wave, x, y, z, { size: r, life, w: width, wave: true, color, a });
  }
  /** 贴地光斑（渐隐） */
  spot(x, z, r, { color = 0xffffff, life = 0.6, alpha = 1 } = {}) { return this.stamp(SH.spot, x, 0.05, z, { size: r, life, color, a: alpha, fade: true }); }
  /** 攻击预警。kind: circle(r) / sector(r, ang, half) / line(len, ang, half=半宽)。填满即触发 onDone；返回句柄可 .cancelled = true */
  warn(kind, x, z, o) {
    const d = this.decals.get();
    d.kind = kind; d.life = (o.life ?? 0.8) * (this.G.enemies?.acting ? this.G.stage.def.wind ?? 1 : 1); d.onDone = o.onDone; d.follow = o.follow ?? null;
    d.u.uC.value.set(o.color ?? 0xff3355); d.u.uT.value = 0;
    d.mesh.rotation.y = o.ang ?? 0;
    if (kind === 'circle') { d.u.uK.value = 1; d.u.uS.value.set(o.r, o.r); d.mesh.position.set(x, 0.06, z); d.mesh.scale.set(o.r, 1, o.r); }
    else if (kind === 'sector') { d.u.uK.value = 2; d.u.uP.value.x = o.half ?? 0.6; d.u.uS.value.set(o.r, o.r); d.mesh.position.set(x, 0.06, z); d.mesh.scale.set(o.r, 1, o.r); }
    else { d.u.uK.value = 3; d.u.uS.value.set(o.half, o.len / 2); const a = o.ang ?? 0; d.mesh.position.set(x + Math.sin(a) * o.len / 2, 0.06, z + Math.cos(a) * o.len / 2); d.mesh.scale.set(o.half, 1, o.len / 2); }
    return d;
  }
  text(x, y, z, str, o) { this.texts.add(x, y, z, str, o); }

  // —— 几个要有分量的场面 ——
  /** 砍中一只：一道切线、一下闪、一圈短促的环，汁水顺着剑走的方向甩出去。all 这一剑一共砍几只，多了每只就少溅点，免得糊住棋盘 */
  hit(x, y, z, ang, color, all = 1) {
    const k = all > 6 ? 0.55 : all > 3 ? 0.75 : 1, s = Math.sin(ang), c = Math.cos(ang); this.stamp(SH.slash, x + s * 0.2, y + 0.35, z + c * 0.2, { size: 1.75, w: 0.085, life: 0.13, dir: [s, 0.05, c], color }); this.stamp(SH.flash, x, y + 0.3, z, { size: 1.15, life: 0.09, rot: ang, color }); this.ring(x, z, 1.25, { color, life: 0.22, width: 0.34, a: 0.85 });
    this.burst(x, y, z, { n: 11 * k, color, ang, spread: 0.7, speed: [4, 11], up: [2, 7], size: [0.07, 0.2], life: [0.35, 0.65] }); this.spark(x, y + 0.15, z, ang, 0xffffff, 5 * k); this.light(x, 1, z, color, 3.2, 0.55, 0.12);
  }
  /** 碎块没了：散成一小把它自己颜色的渣，跟着一口薄尘 */
  crumble(x, y, z, n, colors, r) { this.burst(x, y, z, { n, colors, r: r * 0.7, speed: [0.6, 2.6], up: [1, 3.4], size: [0.05, 0.12], life: [0.25, 0.5], shape: SH.shard, g: 12, drag: 2 }); if (r > 0.6) this.burst(x, y, z, { n: 3, color: 0xe4dccf, r: r * 0.5, speed: [0.4, 1.4], up: [0.2, 1], size: [r * 0.5, r * 0.8], life: [0.3, 0.55], shape: SH.puff, g: -0.4, drag: 2, grow: true, a: 0.7 }); }
  /** 掉进水里：一圈水纹，几颗水珠跳起来 */
  splash(x, z, k = 1) { this.ring(x, z, 1.1 * k + 0.4, { color: 0xd8f6ff, life: 0.5, width: 0.22, y: -0.08, a: 0.8 }); this.burst(x, 0, z, { n: 8 * k + 2, colors: [0x9fe0ff, 0xffffff, 0x5fc0f0], r: 0.3 * k, speed: [0.8, 3], up: [3.5, 7.5], size: [0.06, 0.15], life: [0.35, 0.65], g: 18 }); }
  /** 串上一只：一道光顺着剑穿过去，前后各闪一下，它自己颜色的星蹦出来 */
  pierce(x, z, ang, color) {
    const s = Math.sin(ang), c = Math.cos(ang); this.stamp(SH.slash, x + s * 0.5, 0.95, z + c * 0.5, { size: 2.1, w: 0.075, life: 0.16, dir: [s, 0, c], color }); this.stamp(SH.flash, x + s * 0.55, 1, z + c * 0.55, { size: 1, life: 0.12, rot: ang, color }); this.ring(x, z, 1.45, { color, life: 0.3, width: 0.38 }); this.stars(x, 1, z, 6, color); this.light(x, 1.1, z, color, 3.4, 0.5, 0.18);
    this.burst(x, 0.9, z, { n: 5, color, ang, spread: 0.35, speed: [5, 11], up: [0.5, 4], size: [0.07, 0.16], life: [0.3, 0.5] });
  }
  /** 一把火烧光：火苗往上窜，火星跟着飘，后头冒一股黑烟，地上落几片炭 */
  blaze(x, y, z, k = 1) {
    this.light(x, y + 0.9, z, 0xff8a38, 5, 0.6, 0.55); this.stamp(SH.spot, x, 0.05, z, { size: 2 * k, life: 0.55, color: 0xff7a20, a: 0.8, fade: true }); const F = [0xff7a1f, 0xffd23a, 0xff3a1a];
    this.burst(x, y, z, { n: 12 * k, colors: F, r: 0.5 * k, speed: [0.2, 1.2], up: [2.4, 5], size: [0.45 * k, 0.8 * k], life: [0.35, 0.65], shape: SH.fire, g: -3, drag: 2, grow: true }); this.burst(x, y, z, { n: 5, colors: F, r: 0.45, speed: [0.2, 0.9], up: [2, 3.6], size: [0.35 * k, 0.6 * k], life: [0.4, 0.6], shape: SH.fire, g: -3, drag: 2, grow: true, delay: 0.16 });
    this.burst(x, y + 0.3, z, { n: 12, colors: [0xffa030, 0xffd23a], r: 0.5, speed: [0.5, 2.6], up: [3, 7], size: [0.07, 0.14], life: [0.6, 1.15], shape: SH.ember, g: -1, drag: 1.4 }); this.burst(x, y + 0.8, z, { n: 5, color: 0x5a5064, r: 0.35, speed: [0.2, 0.8], up: [1.4, 2.6], size: [0.5 * k, 0.85 * k], life: [0.7, 1.1], shape: SH.puff, g: -1.2, drag: 1.6, grow: true, a: 0.7, delay: 0.22 });
    this.burst(x, y, z, { n: 6, colors: [0x2c2230, 0x4a3428], r: 0.4, speed: [1, 3], up: [2, 5], size: [0.09, 0.18], life: [0.6, 1], shape: SH.shard, g: 16 });
  }
  /** 水面冻住：一圈白霜推开，冰屑蹦起来，寒气贴着水面散 */
  frost(x, z) { this.ring(x, z, 1.5, { color: 0xbdf4ff, life: 0.45, width: 0.5 }); this.stamp(SH.flash, x, 0.3, z, { size: 1.3, life: 0.14, color: 0x9fe8ff }); this.burst(x, 0.15, z, { n: 10, colors: [0xd8fbff, 0xffffff, 0x9fe0ff], r: 0.5, speed: [1, 3.6], up: [2.5, 6], size: [0.08, 0.2], life: [0.4, 0.8], shape: SH.shard, g: 15 }); this.burst(x, 0.1, z, { n: 5, color: 0xe4f8ff, r: 0.5, speed: [0.8, 2], up: [0.1, 0.5], size: [0.35, 0.65], life: [0.45, 0.8], shape: SH.puff, g: 0, drag: 2.4, grow: true, a: 0.6 }); }
  /** 石门捅穿：光先从门那头漏出来，碎石和金火星往外喷，烟跟在后头滚 */
  breach(x, z, ang, r = 5) {
    const s = Math.sin(ang), c = Math.cos(ang); this.light(x + s * 0.6, 1.6, z + c * 0.6, 0xffc060, 9, 1.1, 0.5); this.stamp(SH.flash, x, 1.2, z, { size: 4.2, life: 0.2, rot: ang, color: 0xffd070 }); this.stamp(SH.slash, x + s * 2.2, 1.1, z + c * 2.2, { size: 5.4, w: 0.09, life: 0.24, dir: [s, 0.02, c], color: 0xffc850 }); this.ring(x, z, r, { color: 0xffdf90, life: 0.55, width: 0.3 }); this.ring(x, z, r * 0.6, { color: 0xffffff, life: 0.34, width: 0.4 }); this.stamp(SH.spot, x, 0.05, z, { size: 3.6, life: 0.5, color: 0xffa838, a: 0.8, fade: true });
    this.burst(x, 1.1, z, { n: 22, colors: [0xffe08a, 0xffb03a, 0xffffff], ang, spread: 0.95, speed: [9, 24], up: [1, 9], size: [0.14, 0.3], life: [0.25, 0.6], shape: SH.streak, g: 16, drag: 1.8 }); this.burst(x, 1.1, z, { n: 24, colors: [0x8a78b8, 0x5b4a86, 0xb4a4dc], ang, spread: 1.2, speed: [3, 13], up: [3, 10], size: [0.12, 0.34], life: [0.6, 1.1], shape: SH.shard, g: 20 });
    this.burst(x, 0.5, z, { n: 14, color: 0xcfc2dc, ang, spread: 1.5, speed: [1.5, 7], up: [0.3, 2.4], size: [0.6, 1.25], life: [0.5, 1], shape: SH.puff, g: -0.6, drag: 2.8, grow: true, a: 0.9 }); this.stars(x, 1.4, z, 7, 0xffd84a);
  }
  /** 岛撞岛：接缝上一道尘墙往两边翻，土块崩上天，草叶飞起来。dx, dz 是撞过来的方向，half 接缝半长几格 */
  crash(x, z, dx, dz, half = 3) {
    const px = -dz, pz = dx; this.stamp(SH.slash, x, 0.25, z, { size: half * 1.7 + 0.8, w: 0.12, life: 0.24, dir: [px, 0, pz], color: 0xffe6b0 }); this.light(x, 1.4, z, 0xffd8a0, 9, 0.8, 0.35); this.ring(x, z, half * 2.1, { color: 0xfff2d8, life: 0.55, width: 0.3 }); this.ring(x, z, half * 1.2, { color: 0xffffff, life: 0.36, width: 0.42 });
    for (let k = -half; k <= half; k++) {
      const X = x + px * k * 1.7, Z = z + pz * k * 1.7, d = Math.abs(k) * 0.025; if (k && ![0.9, -0.9, 2.4, -2.4].some((q) => this.floor(X + dx * q, Z + dz * q) > -1)) continue; // 两边都是云的地方不起尘
      for (const s of [-1, 1]) this.burst(X, 0.25, Z, { n: 3, colors: [0xe6d6b4, 0xd2bd98], r: 0.7, ang: Math.atan2(dx * s, dz * s), spread: 0.7, speed: [2, 6.5], up: [0.6, 2.8], size: [0.55, 1.15], life: [0.5, 1.05], shape: SH.puff, g: -0.5, drag: 2.6, grow: true, delay: d, a: 0.92 });
      this.burst(X, 0.2, Z, { n: 3, colors: [0xa8683c, 0x7c4a34, 0xc98a5a], speed: [2, 6], up: [6, 13], size: [0.13, 0.32], life: [0.6, 1.15], shape: SH.shard, g: 24, drag: 0.6, delay: d }); this.burst(X, 0.4, Z, { n: 2, colors: [0x8be05a, 0x5cbf4a, 0xd8ff8a], speed: [1, 4], up: [4, 8], size: [0.12, 0.22], life: [0.8, 1.4], shape: SH.leaf, g: 5, drag: 2, delay: d });
    }
    this.burst(x, 0.5, z, { n: 12, colors: [0xffe6a8, 0xffffff], speed: [6, 15], up: [3, 9], size: [0.12, 0.26], life: [0.2, 0.5], shape: SH.streak, g: 14, drag: 2 });
  }
  /** 大拳头砸地：地裂开，一圈尘墙贴地滚出去 */
  slam(x, z, r = 4.6) {
    this.stamp(SH.crack, x, 0.06, z, { size: r * 0.62, life: 1.3, color: 0xff7a3a }); this.ring(x, z, r, { color: 0xfff0dc, life: 0.42, width: 0.3 }); this.ring(x, z, r * 0.55, { color: 0xffffff, life: 0.26, width: 0.5 }); this.light(x, 1, z, 0xff9a60, 7, 0.9, 0.28); this.stamp(SH.flash, x, 0.5, z, { size: 2.6, life: 0.12, color: 0xffc890 }); const vs = this.sizeK();
    for (let i = 0; i < 20; i++) { const a = i / 20 * TAU + rand(0.2), sp = rand(6, 10); col.set(0xd8c8b8); this.parts.add({ x: x + Math.sin(a) * 1.2, y: 0.3, z: z + Math.cos(a) * 1.2, vx: Math.sin(a) * sp, vz: Math.cos(a) * sp, vy: rand(0.3, 1.4), g: -0.4, drag: 3.6, size: rand(0.55, 0.95) * vs, life: rand(0.45, 0.8), t: 0, r: col.r, gg: col.g, b: col.b, a: 0.9, shape: SH.puff, rot: rand(TAU), spin: rand(-3, 3), grow: true, stretch: 0 }); }
    this.burst(x, 0.3, z, { n: 16, colors: [0x8a7a9a, 0x6a5a7a, 0xb09a7a], r: 1, speed: [3, 9], up: [5, 11], size: [0.12, 0.3], life: [0.5, 1], shape: SH.shard, g: 24 });
  }

  update(dt) {
    const L = this.lights; for (let i = L.length - 1; i >= 0; i--) { const q = L[i], k = 1 - q.t / q.life; if (k <= 0) { L.splice(i, 1); continue; } this.G.view.lights.push({ x: q.x, y: q.y, z: q.z, color: q.color, r: q.r, k: q.k * k * k }); q.t += dt; }
    if (this.G.view.lights.length < 5) this.G.view.sky?.flies?.lamps(this.G.view.lights, U.uTime.value);
    this.parts.update(dt, this.floor); this.decals.update(dt);
  }
  clear() { this.parts.p.length = 0; this.decals.clear(); this.texts.list.length = 0; this.lights.length = 0; }
}
