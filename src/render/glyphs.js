// 招式专用的画法：贴地剪纸图形（Glyphs）、锯齿闪电（Bolts）、冰砖（IceBlocks）、护盾光泡。
// 每一类都是一次 draw call 画完全部实例；renderOrder 都低于敌方预警圈（fx.warn 是 14），再热闹也盖不住红圈。
import * as THREE from 'three';
import { outlineMat } from './toon.js';
import { merge, rbox } from './geo.js';
import { rand } from '../core/util.js';

const V = new THREE.Vector3(), N = new THREE.Vector3();
const hash = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

/** 贴地剪纸图形。每种招只用自己那一两样，谁也不跟谁共用轮廓：
 *  月牙 moon（剑气）、残影 arc（连斩）、炸开的星 burst（爆炸）、咬痕 bite（吸血）、犁开的土 furrow（石刺）、电花 spark（落雷）、雪花 snow（冰冻）、彗尾 comet（撞飞的尾巴）；
 *  光刃 slash、圈 ring、光晕 glow 是大家伙和地上的余光用的 */
export const K = { moon: 0, slash: 1, furrow: 2, burst: 3, arc: 4, snow: 5, ring: 6, spark: 7, glow: 8, bite: 9, comet: 10 };
export class Glyphs {
  constructor(scene, max = 160) {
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
        float tri(float x) { return abs(fract(x) - 0.5) * 2.0; }
        void main() {
          float a = 0.0, add = 0.0; vec3 c = vC; float r = length(vP), an = atan(vP.x, vP.y);
          if (vK < 0.5) { // 月牙：前缘一线白刃，后半撕成飞白
            vec2 q = vP * vS / vS.x; float y0 = -vS.y / vS.x + 0.04, h1 = vQ, h2 = vQ * 0.42;
            float R1 = (1.0 + h1 * h1) / (2.0 * h1), R2 = (1.0 + h2 * h2) / (2.0 * h2);
            float o = R1 - length(q - vec2(0.0, y0 + h1 - R1)), n = length(q - vec2(0.0, y0 + h2 - R2)) - R2;
            if (o > 0.0 && n > 0.0) {
              float e = o / (o + n), u = atan(q.x, q.y - y0 - h2 + R2) * 21.0, s = floor(u), k = 1.0 - tri(u);
              float tear = 0.62 + 0.38 * k * (0.35 + 0.65 * h(s + floor(vT + 0.5) * 3.0));
              c = mix(vD, vC, step(e, 0.52)); c = mix(c, vec3(1.0), step(e, 0.24) * step(0.04, o));
              a = step(e, tear) * (e < 0.5 ? 1.0 : 0.88);
              if (o < 0.02) c = vD * 0.3;
            }
          } else if (vK < 1.5) { // 光刃：两头尖，先抽出再收细
            float y = vP.y, w = pow(max(0.0, 1.0 - y * y), 0.9) * (1.0 - smoothstep(0.25, 1.0, vT)), x = abs(vP.x) / max(w, 0.001);
            a = step(x, 1.0) * step(y, -1.0 + vT * 14.0); c = mix(vD, vC, step(x, 0.66)); c = mix(c, vec3(1.0), step(x, 0.3)); add = 0.1;
          } else if (vK < 2.5) { // 犁开的土：一条直直的沟，两边翻起浅色的土
            float k = (vP.y + 1.0) * 0.5, u = vP.y * vS.y / vS.x, w = (0.66 + 0.3 * tri(u * 0.8 + vQ)) * smoothstep(0.0, 0.06, k) * (1.0 - smoothstep(0.86, 1.0, k)) * step(k, vT * 5.0) * (1.0 - smoothstep(0.7, 1.0, vT)), x = abs(vP.x);
            a = step(x, w); c = mix(vC, vD * 0.8, step(x, w * 0.74)); c = mix(vD * 0.45, c, step(x, w * 0.93));
          } else if (vK < 3.5) { // 炸开的星：十一个尖，中间从里往外掏空
            float t = tri(an / 6.28318 * 11.0 + vQ), t2 = tri(an / 6.28318 * 7.0 - vQ), o = 0.64 + 0.28 * t + 0.07 * t2, hole = smoothstep(0.25, 0.95, vT) * 1.02, e = r / o;
            a = step(r, o) * step(hole * (0.72 + 0.28 * t2), r) * 0.94;
            c = mix(vec3(1.0, 0.98, 0.86), vC, step(0.26 - vT * 0.4, e)); c = mix(c, vD, step(0.76 - vT * 0.2, e)); c = mix(c, vD * 0.4, step(1.0 - 0.045 / o, e));
          } else if (vK < 4.5) { // 残影：一片发亮的剑影拖着一弯尾巴。vT 是剑根的位置；vQ = 尾巴的弧长 + 10 × 剑的半宽（千分之五）
            float ar = mod(vQ, 10.0), ww = floor(vQ / 10.0) / 200.0, x = abs(vP.x), wb = ww * smoothstep(vT, mix(vT, 1.0, 0.55), vP.y) * (1.0 - smoothstep(0.7, 1.0, vP.y)), d = -an / ar;
            if (d > 0.0 && d < 1.0) { float in0 = mix(vT + 0.2, 0.99, pow(d, 0.7)); a = step(in0, r) * step(r, 0.985) * (1.0 - d) * 0.85; c = mix(vD, vC, step(mix(in0, 0.985, 0.62), r)); }
            if (x < wb) { a = 0.92; c = mix(vD * 0.42, vC, step(x, wb * 0.74)); c = mix(c, vec3(1.0), step(x, wb * 0.26)); }
          } else if (vK < 5.5) { // 雪花：六根粗枝，深色勾边，底下垫一层薄霜
            float s = abs(mod(an + 0.5236, 1.0472) - 0.5236), x = r * sin(s), y = r * cos(s), gk = min(1.0, vT * 6.0), f = 1.0 - smoothstep(0.62, 1.0, vT), w = 0.062 * (0.35 + 0.65 * f);
            float e = max(x - w, y - 0.95); e = min(e, max(max(abs(x - (y - 0.4) * 0.8) - w, 0.4 - y), y - 0.66)); e = min(e, max(max(abs(x - (y - 0.64) * 0.8) - w * 0.85, 0.64 - y), y - 0.84)); e = min(e, abs(r - 0.24) - w * 0.8);
            a = step(e, 0.03) * step(r, gk); c = mix(vD, vC, step(e, 0.0)); c = mix(c, vec3(1.0), step(e, -w * 0.6)); float bg = step(r, gk * (0.8 + 0.14 * cos(an * 6.0))) * 0.42 * f; if (a < 0.5) { a = bg; c = mix(vD, vC, 0.45); }
          } else if (vK < 6.5) { // 圈：vQ 是内径
            float w = (1.0 - vQ) * (1.0 - smoothstep(0.35, 1.0, vT)), m = 1.0 - (1.0 - vQ) * 0.5, x = abs(r - m) / max(w * 0.5, 0.001);
            a = step(x, 1.0); c = mix(vD * 0.6, vC, step(x, 0.72)); c = mix(c, vec3(1.0), step(x, 0.2));
          } else if (vK < 7.5) { // 电花：七道折线从落点往外窜
            float n = 7.0, id = floor((an / 6.28318 + 0.5) * n), ca = ((id + 0.5) / n - 0.5) * 6.28318 + (h(id + vQ) - 0.5) * 0.35, da = an - ca, f = floor(vT * 9.0), sg = r * 5.0, z = (mix(h(floor(sg) + id * 7.0 + f + vQ), h(floor(sg) + 1.0 + id * 7.0 + f + vQ), fract(sg)) - 0.5) * 0.34;
            float len = 0.72 + 0.28 * h(id * 3.0 + vQ), w = 0.105 * (1.0 - r / len) + 0.028, x = abs(da * r + z * r), in0 = max(0.0, vT * 1.3 - 0.35);
            a = step(x, w) * step(r, len * min(1.0, vT * 7.0)) * step(in0, r); c = mix(vD, vC, step(x, w * 0.66)); c = mix(c, vec3(1.0), step(x, w * 0.24));
            if (r < 0.2 * (1.0 - vT)) { a = 1.0; c = vC; }
          } else if (vK < 8.5) { a = pow(max(0.0, 1.0 - r), 1.4) * 0.8; add = 0.35; c = mix(vD, vC, step(0.62, 1.0 - r));
          } else if (vK < 9.5) { // 咬痕：上下两排牙合上
            float g = 0.5 * (1.0 - smoothstep(0.0, 0.28, vT)) + 0.5 * smoothstep(0.7, 1.0, vT), z = (tri(vP.x * 2.5 + 0.5) - 0.5) * 0.36, up = vP.y - g, dn = -vP.y - g, v = up > z ? up : dn, in0 = up > z ? up - z : dn + z, o = 0.62 * sqrt(max(0.0, 1.0 - vP.x * vP.x)) - v;
            a = step(0.0, in0) * step(0.0, o); c = mix(vC, vD, step(o, 0.2)); c = mix(vec3(1.0), c, step(0.24, v)); c = mix(vD * 0.45, c, step(0.045, in0) * step(0.05, o) * step(0.022, abs(v - 0.24)));
          } else { // 彗尾：头在 +z
            float y = vP.y, hd = 0.62, w = y > hd ? sqrt(max(0.0, 1.0 - pow((y - hd) / 0.38, 2.0))) : pow(max(0.0, (y + 1.0) / (1.0 + hd)), 1.3), x = abs(vP.x) / max(w, 0.001);
            a = step(x, 1.0) * mix(0.35, 0.95, (y + 1.0) * 0.5); c = mix(vD, vC, step(x, 0.5) * step(-0.75 + x, y)); c = mix(vD * 0.6, c, step(x, 0.86));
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

/** 闪电：每道是一条朝向镜头的锯齿光带，每 0.04 秒重新抖一次。自己的是紫的，劈主角的那种（hot）是红的 */
const BP = 11, BMAX = 64;
export class Bolts {
  constructor(scene) {
    this.list = [];
    const g = this.geo = new THREE.BufferGeometry(), n = BMAX * BP * 2, idx = [];
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage); this.dat = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    for (let b = 0; b < BMAX; b++) for (let i = 0; i < BP - 1; i++) { const a = (b * BP + i) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setAttribute('position', this.pos); g.setAttribute('aD', this.dat); g.setIndex(idx);
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uC: { value: new THREE.Color(0xb868ff) }, uD: { value: new THREE.Color(0x5a1fe0) }, uC2: { value: new THREE.Color(0xff2f5f) }, uD2: { value: new THREE.Color(0xd00a3c) } },
      vertexShader: 'attribute vec3 aD; varying vec3 vD; void main(){ vD = aD; gl_Position = projectionMatrix * viewMatrix * vec4(position,1.0); }',
      fragmentShader: /* glsl */`
        varying vec3 vD; uniform vec3 uC, uD, uC2, uD2;
        void main() {
          float x = abs(vD.x), core = step(x, 0.12), mid = step(x, 0.36), g = pow(max(0.0, 1.0 - x), 2.0) * 0.6;
          vec3 c = mix(mix(uD, uD2, vD.z), mix(uC, uC2, vD.z), mid); c = mix(c, vec3(1.0), core); float a = max(g, mid) * vD.y; if (a < 0.01) discard;
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb * a, a * mix(0.25, 0.9, mid));
        }`,
    });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 13.5; this.mesh.layers.enable(1); scene.add(this.mesh);
  }
  add(x0, y0, z0, x1, y1, z1, w = 0.5, life = 0.22, hot = 0) { if (this.list.length >= BMAX) this.list.shift(); this.list.push({ x0, y0, z0, x1, y1, z1, w, life, hot, t: 0, s: rand(1000) }); }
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
        d[q * 3] = 1; d[q * 3 + 3] = -1; d[q * 3 + 1] = d[q * 3 + 4] = al; d[q * 3 + 2] = d[q * 3 + 5] = o.hot;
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

/** 冰罩：罩在主角外的光泡 */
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
