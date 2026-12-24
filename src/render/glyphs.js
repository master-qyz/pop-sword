// 招式专用的画法：贴地剪纸图形（Glyphs）、锯齿闪电（Bolts）、冰砖（IceBlocks）、弹跳的果冻罩（Domes）、护盾光泡。
// 每一类都是一次 draw call 画完全部实例；renderOrder 都低于敌方预警圈（fx.warn 是 14），再热闹也盖不住红圈。
import * as THREE from 'three';
import { outlineMat } from './toon.js';
import { merge, rbox } from './geo.js';
import { rand } from '../core/util.js';

const V = new THREE.Vector3(), N = new THREE.Vector3();
const hash = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

/** 贴地剪纸图形：剑气新月、斩痕、地裂、爆裂花、飞剑尾迹、冰花、旋风、护盾符环、心、地上的一滩（冰 / 焦土）、岩浆环、雷星 */
export const K = { moon: 0, slash: 1, crack: 2, blast: 3, tail: 4, frost: 5, swirl: 6, rune: 7, glow: 8, heart: 9, pool: 10, lava: 11, star: 12 };
export class Glyphs {
  constructor(scene, max = 220) {
    const g = this.geo = new THREE.InstancedBufferGeometry(); this.max = max; this.n = 0;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1]), 3)); g.setIndex([0, 2, 1, 0, 3, 2]);
    this.at = ['iA', 'iB', 'iC', 'iD'].map((k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; });
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
      vertexShader: /* glsl */`
        attribute vec4 iA, iB, iC, iD; varying vec2 vP, vS; varying float vK, vT, vA, vQ; varying vec3 vC, vD;
        void main() {
          vP = position.xz; vS = iB.xy; vK = iB.z; vT = iB.w; vC = iC.rgb; vA = iC.a; vD = iD.rgb; vQ = iD.a;
          vec2 q = position.xz * iB.xy; float c = cos(iA.w), s = sin(iA.w);
          gl_Position = projectionMatrix * viewMatrix * vec4(iA.x + q.x * c + q.y * s, iA.y, iA.z - q.x * s + q.y * c, 1.0);
        }`,
      fragmentShader: /* glsl */`
        varying vec2 vP, vS; varying float vK, vT, vA, vQ; varying vec3 vC, vD;
        float h(float x) { return fract(sin(x * 91.7) * 437.5); }
        float jag(float x) { float i = floor(x), f = fract(x); return mix(h(i), h(i + 1.0), f) - 0.5; }
        const vec3 INK = vec3(0.0123, 0.006, 0.0395);
        void main() {
          float a = 0.0, add = 0.35; vec3 c = vC; float r = length(vP), an = atan(vP.x, vP.y);
          if (vK < 0.5) { // 新月剑气：前缘白刃 → 剑阶色 → 尾部撕成飞白
            vec2 q = vP * vS / vS.x; float y0 = -vS.y / vS.x + 0.04, h1 = vQ, h2 = vQ * 0.42;
            float R1 = (1.0 + h1 * h1) / (2.0 * h1), R2 = (1.0 + h2 * h2) / (2.0 * h2);
            float o = R1 - length(q - vec2(0.0, y0 + h1 - R1)), n = length(q - vec2(0.0, y0 + h2 - R2)) - R2;
            if (o > 0.0 && n > 0.0) {
              float e = o / (o + n), u = atan(q.x, q.y - y0 - h2 + R2) * 21.0, s = floor(u), k = 1.0 - abs(fract(u) - 0.5) * 2.0;
              float tear = 0.5 + 0.5 * k * (0.35 + 0.65 * h(s + floor(vT + 0.5) * 3.0));
              c = mix(vD, vC, step(e, 0.5)); c = mix(c, vec3(1.0), step(e, 0.3) * step(0.045, o));
              a = step(e, tear) * (e < 0.5 ? 1.0 : 0.85); add = 0.1;
              if (o < 0.016) c = vD * 0.35;
            }
          } else if (vK < 1.5) { // 斩痕：两头尖的光刃，先抽出再收细
            float y = vP.y, w = pow(max(0.0, 1.0 - y * y), 0.9) * (1.0 - smoothstep(0.25, 1.0, vT)), x = abs(vP.x) / max(w, 0.001);
            a = step(x, 1.0) * step(y, -1.0 + vT * 14.0); c = mix(vD, vC, step(x, 0.72)); c = mix(c, vec3(1.0), step(x, 0.42)); add = 0.25;
          } else if (vK < 2.5) { // 地裂：锯齿裂缝，墨边、内透金光
            float z = vP.y * vS.y, k = (vP.y + 1.0) * 0.5, m = vP.x * vS.x, u = z / vS.x;
            float mid = (jag(u * 1.5 + vQ) * 0.9 + jag(u * 4.0 + vQ * 3.0) * 0.35) * vS.x;
            float w = vS.x * 0.27 * (1.0 - k * 0.55) * (0.7 + 0.6 * h(floor(u * 3.0) + vQ)) * (1.0 - smoothstep(0.55, 1.0, vT)) * step(k, vT * 7.0) * smoothstep(0.0, 0.05, k) * smoothstep(1.0, 0.9, k);
            float x = abs(m - mid), b = max(0.0, abs(jag(u * 2.2 + vQ * 7.0)) - 0.2) * vS.x * 2.2 * step(k, vT * 7.0);
            float br = step(abs(fract(u * 0.9 + vQ) - 0.5 - (m - mid) / vS.x * 0.5), 0.07) * step(x, b + w) * step(vT, 0.7);
            a = max(step(x, w + 0.16), br); c = INK * 2.0; c = mix(c, vD, step(x, w)); c = mix(c, vC, step(x, w * 0.68)); c = mix(c, vec3(1.0), step(x, w * 0.34)); add = 0.0; a *= 0.95 * step(k, vT * 7.0) * (1.0 - smoothstep(0.86, 1.0, vT));
          } else if (vK < 3.5) { // 爆裂花：尖角星盘，中间迅速掏空
            float t = abs(fract(an / 6.28318 * 11.0 + vQ) - 0.5) * 2.0, t2 = abs(fract(an / 6.28318 * 7.0 - vQ) - 0.5) * 2.0;
            float o = 0.7 + 0.22 * t + 0.07 * t2, hole = smoothstep(0.18, 0.95, vT) * 1.02;
            a = step(r, o) * step(hole * (0.72 + 0.28 * t2), r); float e = r / o;
            c = mix(vec3(1.0), vC, step(0.5 - vT * 0.4, e)); c = mix(c, vD, step(0.8 - vT * 0.25, e)); c = mix(c, vD * 0.35, step(1.0 - 0.05 / o, e)); add = 0.1; a *= 0.94;
          } else if (vK < 4.5) { // 飞剑尾迹：vQ 为弧长（弧度），vT 为内径比例
            float d = mod(-an + 6.28318, 6.28318) / vQ; float mid = (1.0 + vT) * 0.5, w = (1.0 - vT) * 0.5 * (1.0 - d);
            a = step(d, 1.0) * step(abs(r - mid), w) * (1.0 - d) * 0.85; c = mix(vD, vC, step(abs(r - mid), w * 0.6)); c = mix(c, vec3(1.0), step(abs(r - mid), w * 0.25)); add = 0.6;
          } else if (vK < 5.5) { // 冰花
            float s = abs(mod(an + 0.5236, 1.0472) - 0.5236), x = r * sin(s), y = r * cos(s), gk = min(1.0, vT * 5.0), w = 0.045;
            a = step(x, w) * step(y, 0.96); a = max(a, step(abs(x - (y - 0.45) * 0.7), w) * step(0.45, y) * step(y, 0.72)); a = max(a, step(abs(x - (y - 0.68) * 0.7), w * 0.9) * step(0.68, y) * step(y, 0.88));
            a = max(a, step(abs(r - 0.3), 0.045)); a *= step(r, gk) * (1.0 - smoothstep(0.6, 1.0, vT)); a = max(a, 0.28 * step(r, gk * 0.92) * (1.0 - smoothstep(0.4, 1.0, vT))); c = mix(vD, vC, step(0.5, a)); add = 0.2;
          } else if (vK < 6.5) { // 旋风：回旋时脚下的风纹
            float s = fract(an / 6.28318 * 4.0 + r * 1.3 - vT), w = 0.42 * smoothstep(0.12, 0.5, r) * smoothstep(1.0, 0.8, r);
            a = step(s, w) * 0.55; c = mix(vC, vec3(1.0), step(s, w * 0.4)); add = 0.4;
          } else if (vK < 7.5) { // 符环
            float d = fract(an / 6.28318 * 6.0 + vT);
            a = step(abs(r - 0.93), 0.035); a = max(a, step(abs(r - 0.76), 0.055) * step(abs(d - 0.5), 0.3)); a = max(a, step(abs(d - 0.5) * 1.05 * r + abs(r - 0.76) * 1.6, 0.13)); c = mix(vC, vec3(1.0), step(0.9, r) * step(0.5, h(floor(d * 4.0)))); add = 0.3;
          } else if (vK < 8.5) { a = pow(max(0.0, 1.0 - r), 1.6); add = 0.8;
          } else if (vK < 9.5) { // 心：先实心一跳，再从里面掏空成一圈
            vec2 p = vec2(abs(vP.x) * 0.64, 0.56 - vP.y * 0.64); float d;
            if (p.y + p.x > 1.0) d = length(p - vec2(0.25, 0.75)) - 0.3536;
            else { vec2 m = p - 0.5 * max(p.x + p.y, 0.0), u = p - vec2(0.0, 1.0); d = sqrt(min(dot(u, u), dot(m, m))) * sign(p.x - p.y); }
            float e = -d; a = step(0.0, e) * step(e, 0.62 * (1.0 - smoothstep(0.3, 1.0, vT)));
            c = mix(vC, vec3(1.0), step(0.16, e) * (1.0 - step(0.3, vT)) + step(0.075, e) * step(e, 0.1)); c = mix(c, vD, step(e, 0.055)); c = mix(c, INK, step(e, 0.018)); add = 0.0; a *= 0.92;
          } else if (vK < 10.5) { // 地上的一滩：边缘参差，里面几道斜光
            float o = 0.86 + 0.07 * sin(an * 5.0 + vQ) + 0.06 * sin(an * 9.0 - vQ * 2.0), e = o - r, s = (vP.x + vP.y * 0.6) * 2.6 + vQ;
            a = step(0.0, e) * (0.7 + 0.25 * step(e, 0.09)); float g = step(abs(fract(s) - 0.5), 0.07) * step(0.16, e); c = mix(vC, vec3(1.0), max(g, step(e, 0.09) * 0.75)); c = mix(c, vD, step(e, 0.03)); a = max(a, g * 0.8); add = 0.0;
            if (vT < 0.0) { float cr = abs(sin(vP.x * 6.0 + vQ + sin(vP.y * 4.0) * 1.4) * sin(vP.y * 5.0 + vQ * 2.0 + sin(vP.x * 5.0))); c = mix(vC, vD, step(0.16, cr) * step(0.07, e)); c = mix(c, INK, step(e, 0.03)); a = step(0.0, e) * 0.92; } // t 传负数：烧焦的地，裂缝里透着火
          } else if (vK < 11.5) { // 岩浆环：vQ 为内径比例；黑壳裂开，里头是流动的亮橙
            float w = (1.0 - vQ) * 0.5, m = 1.0 - w, u = an / 6.28318 * floor(9.0 / max(w, 0.05)), n1 = jag(u * 0.5 + 3.0) * w * 0.7, x = abs(r - m - n1) / w;
            float v = (r - m) / w, cell = sin(u * 1.3 + sin(v * 3.1 + u * 0.37) * 1.7) * sin(v * 3.7 + u * 0.61 + sin(u * 0.9) * 1.3), fl = sin(u * 1.7 + vT * 5.0) * sin((r - m) / w * 4.0 - vT * 3.0);
            a = step(x, 0.86); c = mix(vD, vC, step(x, 0.62)); c = mix(c, vec3(1.0, 0.92, 0.45), step(x, 0.42) * step(-0.1, fl)); c = mix(c, INK * 3.0, step(0.42, cell) * step(x, 0.7)); c = mix(c, INK, step(0.76, x)); add = 0.0; a *= 0.95;
          } else { // 雷星：vQ = 角数 + 跨步 / 10；一笔画成，边走边抖
            float k = floor(vQ), m = floor((vQ - k) * 10.0 + 0.5), st = 6.28318 / k, al = 3.14159 * m / k, best = 9.0, f = floor(vT * 14.0), g = smoothstep(0.7, 1.0, vT);
            for (int i = 0; i < 7; i++) { if (float(i) >= k) break; float t = (float(i) + m * 0.5) * st; vec2 n = vec2(sin(t), cos(t)); float x = dot(vP, vec2(n.y, -n.x)), y = dot(vP, n) - 0.96 * cos(al), l = 0.96 * sin(al); y += (jag(x * 7.0 + f * 5.3 + float(i) * 3.1) * 0.07 + jag(x * 17.0 + f * 9.1) * 0.03) * (1.0 - abs(x) / l); if (abs(x) < l) best = min(best, abs(y)); }
            float w = 0.17 / k * (1.0 - g); a = step(best, w + 0.02 * (1.0 - g)) * step(r, vT * 12.0); c = mix(vD, vC, step(best, w)); c = mix(c, vec3(1.0), step(best, w * 0.5)); c = mix(c, INK, step(w + 0.008, best)); add = 0.0;
          }
          a *= vA; if (a < 0.01) discard;
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - add));
        }`,
    });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 13; this.mesh.layers.enable(1); scene.add(this.mesh);
  }
  begin() { this.n = 0; }
  /** sx, sz 为半宽 / 半长（米）；rot 使图形 +z 指向该角度；t 进度；q 形状参数 */
  add(kind, x, y, z, rot, sx, sz, t, c1, c2, alpha = 1, q = 0) {
    if (this.n >= this.max) return;
    const o = this.n++ * 4, [A, B, C1, C2] = this.at;
    let a = A.array; a[o] = x; a[o + 1] = y; a[o + 2] = z; a[o + 3] = rot;
    a = B.array; a[o] = sx; a[o + 1] = sz; a[o + 2] = kind; a[o + 3] = t;
    a = C1.array; a[o] = c1.r; a[o + 1] = c1.g; a[o + 2] = c1.b; a[o + 3] = alpha;
    a = C2.array; a[o] = c2.r; a[o + 1] = c2.g; a[o + 2] = c2.b; a[o + 3] = q;
  }
  end() {
    this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0;
    if (this.n) for (const a of this.at) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * 4); a.needsUpdate = true; }
  }
}

/** 闪电：每道是一条朝向镜头的锯齿光带，每 0.04 秒重新抖一次 */
const BP = 11, BMAX = 64;
export class Bolts {
  constructor(scene) {
    this.list = [];
    const g = this.geo = new THREE.BufferGeometry(), n = BMAX * BP * 2, idx = [];
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage); this.dat = new THREE.BufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage);
    for (let b = 0; b < BMAX; b++) for (let i = 0; i < BP - 1; i++) { const a = (b * BP + i) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setAttribute('position', this.pos); g.setAttribute('aD', this.dat); g.setIndex(idx);
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uC: { value: new THREE.Color(0xc78bff) }, uD: { value: new THREE.Color(0x6a2cff) } },
      vertexShader: 'attribute vec2 aD; varying vec2 vD; void main(){ vD = aD; gl_Position = projectionMatrix * viewMatrix * vec4(position,1.0); }',
      fragmentShader: /* glsl */`
        varying vec2 vD; uniform vec3 uC, uD;
        void main() {
          float x = abs(vD.x), core = step(x, 0.17), mid = step(x, 0.34), g = pow(max(0.0, 1.0 - x), 2.0) * 0.6;
          vec3 c = mix(uD, uC, mid); c = mix(c, vec3(1.0), core); float a = max(g, mid) * vD.y; if (a < 0.01) discard;
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb * a, a * mix(0.25, 0.9, mid));
        }`,
    });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 13.5; this.mesh.layers.enable(1); scene.add(this.mesh);
  }
  add(x0, y0, z0, x1, y1, z1, w = 0.5, life = 0.22) { if (this.list.length >= BMAX) this.list.shift(); this.list.push({ x0, y0, z0, x1, y1, z1, w, life, t: 0, s: rand(1000) }); }
  update(dt) { const L = this.list; for (let i = L.length - 1; i >= 0; i--) if ((L[i].t += dt) >= L[i].life) L.splice(i, 1); }
  render(cam, wk) {
    const L = this.list; this.mesh.visible = L.length > 0; if (!L.length) return;
    cam.getWorldDirection(V);
    const p = this.pos.array, d = this.dat.array;
    for (let b = 0; b < L.length; b++) {
      const o = L[b], k = o.t / o.life, dx = o.x1 - o.x0, dy = o.y1 - o.y0, dz = o.z1 - o.z0, len = Math.hypot(dx, dy, dz) || 1;
      N.set(dx, dy, dz).cross(V).normalize(); // 屏幕内的垂直方向
      const w = o.w * wk * (1 - k * k * 0.7), s = o.s + Math.floor(o.t / 0.04) * 13.7, amp = Math.min(1.5, len * 0.13), al = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
      for (let i = 0; i < BP; i++) {
        const u = i / (BP - 1), env = Math.sin(u * Math.PI), j = (hash(s + i * 3.1) - 0.5) * 2 * amp * Math.min(1, env * 2.2), h = (hash(s + i * 5.3) - 0.5) * amp * env, ww = w * (0.55 + 0.45 * env), q = (b * BP + i) * 2;
        const x = o.x0 + dx * u + N.x * j, y = o.y0 + dy * u + N.y * j + h * 0.5, z = o.z0 + dz * u + N.z * j;
        p[q * 3] = x + N.x * ww; p[q * 3 + 1] = y + N.y * ww; p[q * 3 + 2] = z + N.z * ww; p[q * 3 + 3] = x - N.x * ww; p[q * 3 + 4] = y - N.y * ww; p[q * 3 + 5] = z - N.z * ww;
        d[q * 2] = 1; d[q * 2 + 1] = al; d[q * 2 + 2] = -1; d[q * 2 + 3] = al;
      }
    }
    this.geo.setDrawRange(0, L.length * (BP - 1) * 6); this.pos.needsUpdate = this.dat.needsUpdate = true;
  }
}

/** 冰块：把冻住的敌人整个裹进半透明的卡通冰砖里 */
export class IceBlocks {
  constructor(scene, max = 48) {
    const g = merge([{ g: rbox(2, 1, 2, 0.22, 3), c: 0xffffff, p: [0, 0.5, 0] }]); this.max = max; this.n = 0;
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: 'varying vec3 vP, vN; void main(){ vP = position; vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */`
        varying vec3 vP, vN;
        void main() {
          float top = step(0.7, vN.y), l = dot(vN, vec3(-0.391, 0.869, 0.304)); vec3 c = mix(vec3(0.07, 0.46, 0.92), vec3(0.3, 0.8, 1.0), step(0.1, l)); c = mix(c, vec3(0.62, 0.93, 1.0), top);
          float s = vP.x * 0.8 + (top > 0.5 ? vP.z : vP.y * 1.6), g = step(abs(s - 0.25), 0.13) + step(abs(s - 0.62), 0.05), e = step(0.8, max(abs(vP.x), abs(vP.z)));
          float a = mix(0.5, 0.42, top) + e * 0.22 * top + g * 0.45; c = mix(c, vec3(1.0), clamp(g + e * top * 0.6, 0.0, 1.0));
          a = min(a, 0.95); gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb * a, a * 0.88);
        }`,
    });
    this.mesh = new THREE.InstancedMesh(g, m, max); this.out = new THREE.InstancedMesh(g, outlineMat({ color: 0x2a6fd0, width: 1.1 }), max); this.out.instanceMatrix = this.mesh.instanceMatrix;
    this.mesh.renderOrder = 8; for (const o of [this.mesh, this.out]) { o.frustumCulled = false; o.count = 0; o.visible = false; o.layers.enable(1); scene.add(o); }
  }
  push(m) { if (this.n < this.max) m.toArray(this.mesh.instanceMatrix.array, this.n++ * 16); }
  end() { for (const o of [this.mesh, this.out]) { o.count = this.n; o.visible = this.n > 0; } if (this.n) this.mesh.instanceMatrix.needsUpdate = true; this.n = 0; }
}

/** 果冻罩：半透明的大圆顶，合体"弹"那一下用；按下去、弹起来由调用方给高度 */
export class Domes {
  constructor(scene, max = 6) {
    this.max = max; this.n = 0; const g = new THREE.InstancedBufferGeometry(), s = new THREE.SphereGeometry(1, 40, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    g.index = s.index; g.setAttribute('position', s.attributes.position);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage); this.b = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('iA', this.a); g.setAttribute('iB', this.b);
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: 'attribute vec4 iA, iB; varying vec3 vP, vN, vV; varying vec4 vB; void main(){ vP = position; vB = iB; vec3 s = vec3(iA.z, iA.w, iA.z), w = position * s + vec3(iA.x, 0.0, iA.y); vN = normalize(position / s); vV = normalize(cameraPosition - w); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }',
      fragmentShader: /* glsl */`
        varying vec3 vP, vN, vV; varying vec4 vB;
        void main() {
          float e = 1.0 - clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0), rim = max(step(0.7, e), step(vP.y, 0.12)), band = step(abs(e - 0.52), 0.05), ra = length(vP.xz), an = atan(vP.x, vP.z), gl = step(abs(ra - 0.7), 0.045) * step(abs(an + 2.35), 0.34) + step(length(vP.xz - vec2(-0.27, -0.64)), 0.045); // 左上角一道弯月高光
          vec3 c = mix(vB.rgb, vec3(1.0), min(1.0, band * 0.45 + gl)); float a = min(0.95, (0.34 + rim * 0.5 + band * 0.2 + gl * 0.6) * vB.a);
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb * a, a * 0.85);
        }`,
    });
    this.mesh = new THREE.Mesh(g, m); this.geo = g; this.mesh.frustumCulled = false; this.mesh.renderOrder = 12; this.mesh.visible = false; scene.add(this.mesh);
  }
  push(x, z, r, h, c, a) { if (this.n >= this.max) return; const o = this.n++ * 4; this.a.array.set([x, z, r, h], o); this.b.array.set([c.r, c.g, c.b, a], o); }
  end() { this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0; if (this.n) this.a.needsUpdate = this.b.needsUpdate = true; this.n = 0; }
}

/** 剑心护盾：罩在主角外的光泡 */
export function bubbleMesh(scene) {
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uT: { value: 0 }, uA: { value: 1 } },
    vertexShader: 'varying float vF; varying vec3 vP; void main(){ vF = normalize(normalMatrix * normal).z; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: /* glsl */`
      varying float vF; varying vec3 vP; uniform float uT, uA;
      void main() {
        float e = 1.0 - clamp(vF, 0.0, 1.0), rim = step(0.62, e), band = step(abs(fract(vP.y * 0.5 - uT * 0.45) - 0.5), 0.05);
        float glint = step(length(vP - vec3(-0.42, 0.72, 0.5)), 0.2);
        vec3 c = mix(vec3(0.22, 0.75, 1.0), vec3(1.0), rim * step(0.8, e) + glint); float a = (0.26 + rim * 0.6 + band * 0.35 + glint * 0.8) * uA;
        a = min(a, 0.95); gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
        gl_FragColor = vec4(gl_FragColor.rgb * a, a * 0.6);
      }`,
  });
  const o = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 18), m); o.renderOrder = 14; o.visible = false; scene.add(o); return o;
}
