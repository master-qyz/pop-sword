// 剑上的怪、奇招与名剑特性的运行时效果，以及合体那一下的爆发（burst）。读取 G.stats 上的等级字段，监听总线事件。
// 三条原则：
//  1. 一切尺寸都跟着剑长走（剑气弧宽、飞剑、爆裂半径、地裂长度……），让"长"贯穿始终。
//  2. 只有主命中（MAIN）才引出触发效果；衍生伤害一律带 raw 与专属 kind，不会递归。
//  3. 每类触发都有令牌预算（take），同屏 40 敌也不会失控。
import * as THREE from 'three';
import { SwordMesh } from './swordmesh.js';
import { HAND } from './sword.js';
import { LV, at } from '../content/kinds.js';
import { dressSword } from '../content/swords.js';
import { SH } from '../render/fx.js';
import { outlineMat } from '../render/toon.js';
import { merge, box, cone, cyl, ext, ico, lathe, rbox, sph } from '../render/geo.js';
import { TAU, angOf, clamp, damp, dist2, ease, rand } from '../core/util.js';

const MAIN = new Set(['sweep', 'spin', 'back', 'thrust', 'ult']);           // 剑身直接命中
const ELEM = new Set(['wave', 'orbit', 'quake', 'shadow']);                 // 可附带冰火、可引爆的衍生命中
const MINE = new Set([...ELEM, 'zap', 'boom', 'shatter', 'guard', 'phoenix', 'dot', 'bowl', 'burst', 'throw']); // 衍生击杀也喂剑
const WHITE = new THREE.Color(1, 1, 1), GOLD = new THREE.Color(0xffc93a), AMBER = new THREE.Color(0xff9a1f), CYAN = new THREE.Color(0x6fe9ff), SKY = new THREE.Color(0x4aa8ff), CREAM = new THREE.Color(0xfff3b8);
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), P = new THREE.Vector3(), S = new THREE.Vector3(), V = new THREE.Vector3(), N = new THREE.Vector3();
const hash = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

/** 贴地剪纸图形：剑气新月、斩痕、地裂、爆裂花、飞剑尾迹、冰花、旋风、护盾符环。全部一次 draw call */
const K = { moon: 0, slash: 1, crack: 2, blast: 3, tail: 4, frost: 5, swirl: 6, rune: 7, glow: 8 };
class Glyphs {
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
          } else { a = pow(max(0.0, 1.0 - r), 1.6); add = 0.8; }
          a *= vA; if (a < 0.01) discard;
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - add));
        }`,
    });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 13; scene.add(this.mesh);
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
const BP = 11, BMAX = 40;
class Bolts {
  constructor(scene) {
    this.list = [];
    const g = this.geo = new THREE.BufferGeometry(), n = BMAX * BP * 2, idx = [];
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage); this.dat = new THREE.BufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage);
    for (let b = 0; b < BMAX; b++) for (let i = 0; i < BP - 1; i++) { const a = (b * BP + i) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setAttribute('position', this.pos); g.setAttribute('aD', this.dat); g.setIndex(idx);
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uC: { value: new THREE.Color(0x39c8ff) }, uD: { value: new THREE.Color(0x3a4cff) } },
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
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 22; scene.add(this.mesh);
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
class IceBlocks {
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
    this.mesh.renderOrder = 8; for (const o of [this.mesh, this.out]) { o.frustumCulled = false; o.count = 0; o.visible = false; scene.add(o); }
  }
  push(m) { if (this.n < this.max) m.toArray(this.mesh.instanceMatrix.array, this.n++ * 16); }
  end() { for (const o of [this.mesh, this.out]) { o.count = this.n; o.visible = this.n > 0; } if (this.n) this.mesh.instanceMatrix.needsUpdate = true; this.n = 0; }
}

/** 剑心护盾：罩在主角外的光泡 */
function bubbleMesh(scene) {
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

function defineArch(arch) {
  // 飞剑：剑身单位长度沿 +Z，剑柄单独成件，长度拉伸时不变形
  arch.define('orbblade', () => merge([
    { g: ext([[-0.34, 0], [-0.5, 0.55], [-0.42, 0.78], [0, 1], [0, 0]], 0.3, 0), c: 0xffffff, r: [Math.PI / 2, 0, 0] }, { g: ext([[0, 0], [0, 1], [0.42, 0.78], [0.5, 0.55], [0.34, 0]], 0.3, 0), c: 0x9adcf5, r: [Math.PI / 2, 0, 0] },
    { g: box(0.16, 0.36, 0.62), c: 0x4ac8ff, p: [0, 0, 0.33] },
  ]), { max: 16, cut: 0xffffff });
  arch.define('orbhilt', () => merge([
    { g: cone(0.17, 0.72, 6), c: 0xffc93a, ct: 0xffe88a, p: [0.36, 0, 0.08], r: [0, 0, -1.35] }, { g: cone(0.17, 0.72, 6), c: 0xffc93a, ct: 0xffe88a, p: [-0.36, 0, 0.08], r: [0, 0, 1.35] },
    { g: cyl(0.13, 0.15, 0.62, 8), c: 0x4a3fd0, ct: 0x7a6af0, p: [0, 0, -0.36], r: [Math.PI / 2, 0, 0] }, { g: sph(0.24, 10, 8), c: 0x7af6ff, p: [0, 0.06, 0.02] }, { g: sph(0.2, 10, 8), c: 0xffc93a, p: [0, 0, -0.74] },
    { g: cone(0.14, 0.6, 5), c: 0xff5a7a, ct: 0xffb0c0, p: [0, 0, -1.12], r: [-Math.PI / 2, 0, 0] },
  ]), { max: 16, cut: 0xffffff });
  // 石刺：三根一簇，尖端透金光
  const spike = (r, h, x, z, rx, rz) => [{ g: cone(r, h, 5), c: 0x8a93b4, ct: 0xe2e8fa, p: [x, h / 2 - 0.1, z], r: [rx, 0, rz], flat: true }];
  arch.define('qspike', () => merge([
    ...spike(0.42, 1.9, 0, 0, 0.1, 0.05), ...spike(0.3, 1.25, 0.42, 0.12, 0.1, -0.4), ...spike(0.28, 1.05, -0.4, 0.1, 0.15, 0.45), ...spike(0.22, 0.8, 0.1, -0.42, -0.45, 0),
    { g: cone(0.14, 0.62, 5), c: 0xffc93a, ct: 0xfff3b8, p: [0.09, 1.62, 0], r: [0.1, 0, 0.05], flat: true }, { g: cone(0.1, 0.4, 5), c: 0xffc93a, ct: 0xfff3b8, p: [0.64, 1.02, 0.17], r: [0.1, 0, -0.4], flat: true },
    { g: ico(0.24, 0), c: 0x6f7896, p: [0.5, 0.06, 0.42], flat: true }, { g: ico(0.2, 0), c: 0x6f7896, p: [-0.5, 0.06, -0.3], flat: true },
  ]), { max: 40, cut: 0xffe9a0 });
  // 小火苗：顶在着火敌人的头上，也沿着业火剑身排开
  arch.define('flame', () => merge([
    { g: lathe([[0, 0], [0.3, 0.1], [0.36, 0.3], [0.24, 0.6], [0.08, 0.92], [0, 1.05]], 8), c: 0xff8a1a, ct: 0xffc94a },
    { g: lathe([[0, 0.05], [0.24, 0.14], [0.22, 0.36], [0.08, 0.62], [0, 0.7]], 7), c: 0xfff3b0, p: [0, 0, 0.17] },
    { g: cone(0.14, 0.42, 6), c: 0xf05a00, ct: 0xffb000, p: [0.24, 0.36, -0.05], r: [0, 0, -0.35] }, { g: cone(0.12, 0.36, 6), c: 0xf05a00, ct: 0xffb000, p: [-0.25, 0.3, 0], r: [0, 0, 0.4] },
  ]), { max: 80, cut: 0xffffff, shadow: false });
  // 冰雕底座：从脚下包上来的冰棱（敌人本体由 enemies.js 染成冰蓝）
  arch.define('icecage', () => merge([
    ...Array.from({ length: 6 }, (_, i) => { const a = i / 6 * TAU + 0.5, h = 0.5 + (i % 3) * 0.2; return { g: cone(0.24, h, 5), c: 0x4ab4f5, ct: 0xf2fdff, p: [Math.sin(a) * 1.02, h / 2 - 0.06, Math.cos(a) * 1.02], r: [0.42 * Math.cos(a), 0, -0.42 * Math.sin(a)], flat: true }; }),
  ]), { max: 48, cut: 0xffffff, shadow: false });
  // 凤羽：不灭触发时在背后展开成翼
  arch.define('feather', () => merge([
    { g: ext([[0, 0], [0.16, 0.35], [0.2, 0.7], [0, 1.25], [-0.2, 0.7], [-0.16, 0.35]], 0.06, 0.015), c: 0xff8a1f, ct: 0xffe14a, r: [Math.PI / 2, 0, 0] },
    { g: ext([[0, 0.12], [0.08, 0.45], [0, 0.95], [-0.08, 0.45]], 0.1, 0), c: 0xffffff, ct: 0xfff3b0, r: [Math.PI / 2, 0, 0] },
  ]), { max: 24, cut: 0xffffff, shadow: false });
}

export class Powers {
  constructor(G) {
    this.G = G;
    defineArch(G.arch);
    this.glyph = new Glyphs(G.view.scene); this.bolts = new Bolts(G.view.scene); this.ice = new IceBlocks(G.view.scene); this.bubble = bubbleMesh(G.view.scene);
    this.back = new SwordMesh(G.view.scene, G.sword.mesh.skin); this.back.group.visible = false;
    // 剑气池：命中测试闭包随对象复用
    this.waves = Array.from({ length: 14 }, () => { const w = { on: false, hits: new Set() }; w.test = (t, r) => { const dx = t.x - w.x, dz = t.z - w.z, side = dx * w.c - dz * w.s, k = side / w.hw; if (Math.abs(side) > w.hw + r) return -1; const f = dx * w.s + dz * w.c + w.sag * k * k; return f < r + 0.35 && f > -w.th - r ? 1 : -1; }; return w; });
    this.marks = []; this.spikes = []; this.queue = []; this.tok = {}; this.last = {};
    // 圆 / 线段命中测试（复用，避免每次新建闭包）
    this.ct = { x: 0, z: 0, r: 0 }; this.inCircle = (t, r) => (dist2(t.x, t.z, this.ct.x, this.ct.z) < (this.ct.r + r) ** 2 ? 1 : -1);
    this.sg = { x: 0, z: 0, s: 0, c: 1, len: 1, hw: 1 }; this.inSeg = (t, r) => { const g = this.sg, dx = t.x - g.x, dz = t.z - g.z, f = dx * g.s + dz * g.c, d = Math.abs(dx * g.c - dz * g.s); return f > -r && f < g.len + r && d < g.hw + r ? 1 : -1; };
    this.reset();
    const on = (t, fn) => G.bus.on(t, (e) => { if (G.game?.state === 'play') fn.call(this, e); });
    on('swing', (w) => { w.wn = w.turns = 0; });
    on('swingEnd', (w) => { this.swingTick(w); if (w.kind === 'spin') this.quake(w.aim, G.sword.shown * 1.1 + 3); });
    on('skewer', () => { if (this.take('quake', 1, 0.9)) this.quake(G.sword.thrust?.ang ?? G.hero.aimAng, G.sword.shown * 0.95 + 4, 0.05); });
    on('dashEnd', this.shadow); on('hit', this.onHit); on('kill', this.onKill); on('prehurt', this.onPrehurt); on('predeath', this.onPredeath);
    on('ult', (u) => { u.wt = 0; });
    G.bus.on('finisher', ({ phase }) => { if (phase === 'start') this.clearFx(); });
  }

  reset() { this.clearFx(); this.orbA = 0; this.orbK = 0; this.guardT = 1.5; this.guardUp = false; this.guardK = 0; this.blood = 0; this.backL = 0; this.wingT = 9; this.propT = 0; this.runeT = 0; }
  clearFx() { for (const w of this.waves) w.on = false; this.marks.length = this.spikes.length = this.queue.length = 0; this.bolts.list.length = 0; }

  // ———————————— 公用 ————————————
  /** 当前"一刀面板伤害"，衍生伤害都以它为基准 */
  get base() { const G = this.G; return G.stats.dmg * (1 + G.sword.len * 0.05); }
  /** 参与尺寸计算的剑长（封顶，避免极端长度下铺满全屏） */
  get L() { return Math.min(this.G.sword.shown, 40); }
  /** 令牌桶：最多连发 cap 次，每秒回复 rate 次 */
  take(k, cap, rate) { const now = this.G.time.now, b = (this.tok[k] ??= { n: cap, t: now }); b.n = Math.min(cap, b.n + (now - b.t) * rate); b.t = now; if (b.n < 1) return false; b.n--; return true; }
  snd(name, gap = 0.06, o) { const now = this.G.time.now; if (now - (this.last[name] ?? -9) < gap) return; this.last[name] = now; this.G.audio.play(name, o); }
  mark(kind, x, z, rot, sx, sz, life, c1, c2, o = {}) { if (this.marks.length > 90) this.marks.shift(); this.marks.push({ kind, x, z, rot, sx, sz, life, c1, c2, t: -(o.delay ?? 0), y: o.y ?? 0.1, q: o.q ?? rand(10), a: o.a ?? 1, grow: o.grow }); }
  later(t, k, o) { if (this.queue.length < 60) { o.k = k; o.t = t; this.queue.push(o); } }
  get c1() { return this.G.sword.trail.mat.uniforms.uC.value; }
  get c2() { return this.G.sword.trail.mat.uniforms.uC2.value; }

  /** 对通过 test 的目标结算衍生伤害。o: { kind, dmg, hits(去重 Set), ang(固定受力方向), x, z, knock, max } */
  smite(test, o) {
    const T = this.G.enemies.targets; let n = 0;
    for (let i = T.length - 1; i >= 0; i--) {
      const t = T[i];
      if (!t || !t.alive || o.hits?.has(t) || test(t, t.r) < 0) continue;
      o.hits?.add(t);
      const ang = o.ang ?? angOf(t.x - o.x, t.z - o.z);
      this.G.combat.strike(t, { kind: o.kind, raw: o.dmg, ang, dir: ang, sign: 1, knock: o.knock ?? 1, noGrow: true });
      if (++n >= (o.max ?? 99)) break;
    }
    return n;
  }
  /** 衍生攻击也能斩断够格的物件（不够格的直接略过，不弹刀） */
  chop(test, x, z, r, dir, { big = true, hits, max = 4, grass = true } = {}) {
    const W = this.G.world, tier = this.G.sword.tier; let n = 0;
    for (const p of W.near(x, z, r + 2)) {
      if (!p.alive || hits?.has(p) || p.def.tier > tier || (!big && p.def.big) || test(p, p.r) < 0) continue;
      hits?.add(p); W.cutProp(p, dir ?? angOf(p.x - x, p.z - z), { kind: 'sweep', sign: 0, quiet: n > 0 }); if (++n >= max) break;
    }
    if (grass) W.grass?.cut(x, z, r, test);
  }
  circle(x, z, r) { const c = this.ct; c.x = x; c.z = z; c.r = r; return this.inCircle; }
  seg(x, z, ang, len, hw) { const g = this.sg; g.x = x; g.z = z; g.s = Math.sin(ang); g.c = Math.cos(ang); g.len = len; g.hw = hw; return this.inSeg; }

  // ———————————— 事件 ————————————
  onHit({ t, hit, res }) {
    const s = this.G.stats, main = MAIN.has(hit.kind);
    if (s.storm && hit.kind === 'zap' && !res.blocked && !res.killed) this.chill(t, 1.5); // 霜雷：被雷劈到也会冻
    if (s.blaze && hit.kind === 'boom' && !res.blocked && !res.killed) this.ignite(t);    // 燎原：炸到就着火
    if (res.blocked || !(main || ELEM.has(hit.kind))) return;
    if (s.chillwave && hit.kind === 'wave' && !res.killed) this.chill(t, 3);              // 寒锋
    if (main) this.spray(t);
    // 冰雕被砍：碎一地，寒气溅给旁边的敌人
    if (s.frost && t.frozenT > 0 && (main || res.killed) && this.take('shatter', 6, 10)) { t.frozenT = 0; t.frost = 0; t.slowT = 0.3; this.later(0.02, 'shatter', { x: t.x, z: t.z, src: t }); if (s.storm && this.take('storm', 3, 2 + s.storm)) this.later(0.08, 'sky', { x: t.x, z: t.z, h: t.h ?? 1 }); }
    else if (!res.killed && s.frost) this.chill(t, main ? 1 : 0.5);
    if (!res.killed && s.burn) this.ignite(t);
    if (main && s.chain && Math.random() < at(LV.chain.p, s.chain) && this.take('chain', 2, 3.5)) this.later(0, 'sky', { x: t.x, z: t.z, h: t.h ?? 1 });
  }

  onKill({ e, hit }) {
    if (!hit || hit.kind === 'blast') return;
    const G = this.G, s = G.stats, sw = G.sword, main = MAIN.has(hit.kind), mine = MINE.has(hit.kind);
    // 衍生击杀：也让剑长一点、续连击、攒剑意（比亲手砍少一半）
    if (mine) { if (this.take('feed', 10, 16)) sw.grow(0.028 * (e.growMul ?? 1), e.x, e.z); sw.addCombo(); sw.addUlt(0.006 * (e.ultMul ?? 1)); this.snd('slice', 0.05, { n: 2, x: e.x }); }
    if (s.boom && (main || ELEM.has(hit.kind) || (s.boom >= 3 && hit.kind === 'boom')) && Math.random() < at(LV.boom.p, s.boom) * (hit.kind === 'boom' ? 0.6 : 1) && this.take('boom', 5, 8)) this.later(0.05 + rand(0.1), 'boom', { x: e.x, z: e.z });
    // 弹：被砍死的怪整只飞出去，一路砸过去
    if (s.bowl && main && !e.soul && this.take('bowl', 3 + s.bowl, 3 + s.bowl * 2)) this.bowl(e, hit.dir);
    // 业火传染
    const sp = s.burn ? at(LV.burn.spread, s.burn) : 0;
    if (sp && e.burnT > 0 && this.take('spread', 5, 8)) { let n = sp; const r = 2.4 + this.L * 0.08; for (const o of G.enemies.list) if (o.alive && !(o.burnT > 0) && dist2(o.x, o.z, e.x, e.z) < r * r) { this.ignite(o); G.fx.burst(e.x, 0.8, e.z, { n: 3, color: 0xffb02e, ang: angOf(o.x - e.x, o.z - e.z), spread: 0.15, speed: [8, 14], up: [2, 4], size: [0.2, 0.36], shape: SH.streak, g: 6 }); if (--n <= 0) break; } }
    // 饮血：满血时改喂剑
    if (s.leech) {
      this.sip(e);
      if (++this.blood >= at(LV.leech.n, s.leech)) { this.blood = 0; const h = G.hero; if (!h.heal(1)) { const g = sw.grow(0.9); G.audio.play('shard'); if (g > 0.05) G.fx.text(h.x, 2.4, h.z, `+${g.toFixed(1)}米`, { size: 24, color: '#ff9ac0' }); } G.fx.ring(h.x, h.z, 2.6, { color: 0xff8ab8, life: 0.4 }); }
    }
    if (s.bread && Math.random() < s.bread) { G.pickups.add('heart', e.x, e.z, 1); G.fx.text(e.x, 1.6, e.z, '掉渣啦', { size: 20, color: '#ffe2a0' }); }
  }

  bowl(e, dir) {
    const G = this.G, s = G.stats; let left = at(LV.bowl.n, s.bowl); const raw = this.base * at(LV.bowl.dmg, s.bowl);
    const q = G.shots.fire({ x: e.x, z: e.z, y: 0.45, ang: dir + rand(-0.2, 0.2), speed: 24 + this.L * 0.5, r: Math.max(0.6, e.r) + this.L * 0.015, arch: e.arch.name, scale: e.scale * 0.9, spin: 22, life: 0.5 + s.bowl * 0.1, friendly: true, pierce: true, color: e.def.color });
    q.onHit = (t) => { G.combat.strike(t, { kind: 'bowl', raw, ang: q.ang, dir: q.ang, sign: 1, knock: 1.6, noGrow: true }); G.fx.pop(q.x, 0.8, q.z, e.def.color, 0.8); this.snd('hit', 0.05, { n: 4, x: q.x }); if (--left <= 0 || t.boss) q.life = 0; };
    q.onEnd = () => G.fx.puff(q.x, 0.6, q.z, 4, e.def.color, 0.6);
  }

  // ———————————— 合体爆发 ————————————
  /** 以 (x,z) 为心按种爆发一圈。lv 为合出来的等级；甩出去砸地时也走这里（lv 1 起） */
  burst(k, lv, x, z, r) {
    const G = this.G, base = this.base * [1.4, 2.4, 5, 12][lv - 1], c = this.circle(x, z, r), o = { kind: 'burst', dmg: base, x, z, knock: 1.4 };
    G.shots.cut(c);
    if (k === 'slime') { this.smite(c, { ...o, knock: 4.5 }); this.mark(K.blast, x, z, 0, r, r, 0.4, WHITE, SKY, { grow: true }); }
    else if (k === 'edge') { this.smite(c, { ...o, dmg: base * 1.6 }); this.mark(K.swirl, x, z, 0, r, r, 0.45, WHITE, new THREE.Color(0x5fd63a), { grow: true }); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; this.mark(K.slash, x + Math.sin(a) * r * 0.5, z + Math.cos(a) * r * 0.5, a + 0.9, 0.5 + lv * 0.25, r * 0.55, 0.32, this.c1, this.c2, { y: 0.95, delay: i * 0.02 }); } this.chop(this.circle(x, z, r), x, z, r, undefined, { max: 8 }); }
    else if (k === 'boom') { const n = 4 + lv * 3; this.smite(c, { ...o, dmg: base * 0.6 }); for (let i = 0; i < n; i++) { const a = i / n * TAU * (1 + Math.floor(lv / 3)) + rand(0.4), d = r * (0.35 + 0.6 * (i % 3) / 2); this.later(0.05 + i * 0.05, 'boom', { x: x + Math.sin(a) * d, z: z + Math.cos(a) * d, lv }); } }
    else if (k === 'blood') { const n = this.smite(c, o); for (let i = 0; i < Math.min(8, n); i++) this.sip(G.enemies.targets[i] ?? { x, z }); this.mark(K.blast, x, z, 0, r, r, 0.4, new THREE.Color(0xffd0e4), new THREE.Color(0xff4a8e), { grow: true }); if (lv >= 3) G.hero.heal(lv - 2); }
    else if (k === 'rock') { this.smite(c, { ...o, dmg: base * 0.7 }); const n = lv >= 3 ? 8 : 6, m = 3 + lv; for (let i = 0; i < n; i++) { const a = i / n * TAU, hits = new Set(); for (let j = 0; j < m; j++) { const d = r * (j + 1) / m; this.later(0.03 + j * 0.05, 'spike', { x: x + Math.sin(a) * d, z: z + Math.cos(a) * d, r: 0.9 + lv * 0.25 + d * 0.07, dmg: base, hits, ang: a, i: j, n: m }); } } this.mark(K.crack, x, z, 0, r * 0.5, r, 1, CREAM, GOLD, { y: 0.07 }); }
    else if (k === 'bolt') { this.smite(c, { ...o, dmg: base * 0.5 }); const T = G.enemies.targets.filter((t) => t.alive && dist2(t.x, t.z, x, z) < (r * 1.3) ** 2), n = Math.min(T.length, 3 + lv * 3); for (let i = 0; i < n; i++) { const t = T.splice(Math.floor(Math.random() * T.length), 1)[0]; this.later(0.04 + i * 0.05, 'smiteSky', { t, dmg: base * 1.3 }); } }
    else if (k === 'frost') { this.smite(c, { ...o, dmg: base * 0.7, knock: 0.2 }); this.mark(K.frost, x, z, rand(TAU), r, r, 0.8, WHITE, CYAN, { y: 0.09 }); for (const t of G.enemies.list) if (t.alive && !t.soul && dist2(t.x, t.z, x, z) < r * r) { t.frozenT = (0.8 + lv * 0.6) * (t.elite ? 0.5 : 1); t.stun = Math.max(t.stun, t.frozenT); t.iceT = 0; t.slow = 0.3; t.slowT = 2; if (t.state === 'wind' && !t.def.armor) G.enemies.cancel(t); } this.snd('freeze', 0.1); }
    else if (k === 'fire') { this.smite(c, { ...o, dmg: base * 0.7 }); this.mark(K.blast, x, z, 0, r, r, 0.45, CREAM, AMBER, { grow: true }); for (const t of G.enemies.targets) if (t.alive && !t.soul && dist2(t.x, t.z, x, z) < (r + t.r) ** 2) { t.burn = Math.max(t.burn ?? 0, base * 0.35); t.burnT = 3; } this.snd('burn', 0.1); }
    else if (k === 'wave') { const n = 4 + lv * 2; this.smite(c, { ...o, dmg: base * 0.4 }); for (let i = 0; i < Math.min(n, 12); i++) this.wave(i / n * TAU, 1, 0.55 + lv * 0.08, { x, z, dmg: base }); }
  }
  /** 点名落雷 */
  smiteSky(q) {
    const G = this.G, t = q.t; if (!t.alive) return;
    this.bolts.add(t.x + rand(-1.5, 1.5), 10 + this.L * 0.35, t.z - 1, t.x, 0.4, t.z, 0.85, 0.3); this.mark(K.glow, t.x, t.z, 0, 2.6, 2.6, 0.3, WHITE, CYAN, { a: 0.9 });
    G.fx.ring(t.x, t.z, 2.2, { color: 0xc79bff, life: 0.25 }); this.snd('zap', 0.05, { x: t.x }); this.smite(this.circle(t.x, t.z, 1.6), { kind: 'zap', dmg: q.dmg, x: t.x, z: t.z, knock: 0.5, max: 4 });
  }

  /** 护盾：抵消一次伤害，震开四周并清掉附近的子弹 */
  onPrehurt(ev) {
    const G = this.G, s = G.stats, h = G.hero; if (ev.cancel) return;
    if (!this.guardUp) return;
    ev.cancel = true; this.guardUp = false; this.guardT = at(LV.guard.cd, s.guard);
    const r = 3.2 + this.L * 0.3;
    G.time.hitstop(0.09); G.time.slow(0.35, 0.18); G.view.shake(0.4); G.audio.play('parry', { x: h.x }); G.audio.play('shield');
    G.fx.ring(h.x, h.z, r * 1.15, { color: 0x7af0ff, life: 0.45, width: 0.35 }); G.fx.ring(h.x, h.z, r * 0.7, { color: 0xffffff, life: 0.35 });
    G.fx.burst(h.x, 1, h.z, { n: 22, colors: [0x8feaff, 0xffffff, 0x4ab8ff], speed: [7, 15], up: [2, 8], size: [0.18, 0.42], shape: SH.shard, r: 1.1 });
    G.fx.text(h.x, 2.6, h.z, '挡住了', { size: 26, color: '#9ff4ff' });
    this.smite(this.circle(h.x, h.z, r), { kind: 'guard', dmg: this.base, x: h.x, z: h.z, knock: 2.4 });
    G.shots.cut(this.circle(h.x, h.z, r));
  }

  /** 不灭：倒下的一瞬浴火重生 */
  onPredeath(ev) {
    const G = this.G, h = G.hero; if (ev.cancel || !G.stats.revive || G.run.revived) return;
    ev.cancel = true; G.run.revived = true; h.hp = Math.max(1, Math.ceil(h.maxHp / 2)); h.iframe = 3; this.wingT = 0;
    const r = 8 + this.L * 0.4;
    G.time.slow(0.15, 0.7); G.view.shake(0.8); G.view.zoomPunch(0.16); G.audio.play('revive'); G.ui.flash?.('#ffe9a0', 0.25);
    G.fx.ring(h.x, h.z, r, { color: 0xffd23f, life: 0.7, width: 0.4 }); G.fx.ring(h.x, h.z, r * 0.65, { color: 0xffffff, life: 0.55 });
    this.mark(K.blast, h.x, h.z, 0, r, r, 0.6, CREAM, GOLD, { grow: true });
    for (let i = 0; i < 40; i++) { const a = i / 40 * TAU; G.fx.burst(h.x + Math.sin(a) * 1.2, 0.6, h.z + Math.cos(a) * 1.2, { n: 1, colors: [0xffd23f, 0xfff3b0, 0xff9a1f], ang: a, spread: 0.1, speed: [9, 18], up: [5, 14], size: [0.3, 0.6], life: [0.6, 1.1], shape: i % 2 ? SH.leaf : SH.streak, g: 9 }); }
    G.fx.text(h.x, 3, h.z, '还没完呢', { size: 34, color: '#ffe14a', life: 1.4 });
    this.later(0.08, 'phoenix', { x: h.x, z: h.z, r });
  }

  // ———————————— 单体附魔 ————————————
  ignite(t) {
    const s = this.G.stats, d = this.base * at(LV.burn.dps, s.burn);
    if (!(t.burnT > 0) && this.take('igfx', 6, 14)) { this.G.fx.burst(t.x, (t.h ?? 1) * 0.6, t.z, { n: 5, colors: [0xffd23f, 0xff9a1f, 0xfff3b0], speed: [0.5, 2.5], up: [3, 6], size: [0.18, 0.36], shape: SH.puff, g: -4, life: [0.3, 0.5] }); this.snd('burn', 0.25, { x: t.x }); }
    t.burn = Math.max(t.burn ?? 0, d); t.burnT = 3; // 普通敌人的灼烧由 enemies.js 结算，Boss 部件由 bossBurn 结算
  }
  chill(t, v) {
    const G = this.G, lv = G.stats.frost;
    if (!t.def) { // Boss 冻不住：攒满 8 层炸一次冰
      if ((t.frost = (t.frost ?? 0) + v) >= 8) { t.frost = 0; this.later(0.03, 'shatter', { x: t.x, z: t.z, boss: t }); }
      return;
    }
    if (t.frozenT > 0) return;
    if (!(t.slowT > 0)) t.frost = 0;
    t.slow = at(LV.frost.slow, lv); t.slowT = 2.2; t.frost = (t.frost ?? 0) + v;
    if (t.frost < (t.elite ? 6 : 3)) { if (this.take('snow', 6, 12)) G.fx.burst(t.x, (t.h ?? 1) * 0.7, t.z, { n: 3, colors: [0xffffff, 0xa8ecff], speed: [1, 4], up: [2, 5], size: [0.12, 0.24], shape: SH.star, g: 5 }); return; }
    t.frost = 0; t.frozenT = at(LV.frost.dur, lv) * (t.elite ? 0.6 : 1); t.stun = Math.max(t.stun, t.frozenT); t.iceT = 0;
    if (t.state === 'wind' && !t.def.armor) G.enemies.cancel(t);
    this.mark(K.frost, t.x, t.z, rand(TAU), t.r * 2 + 0.6, t.r * 2 + 0.6, 0.7, WHITE, CYAN, { y: 0.09 });
    this.snd('freeze', 0.1, { x: t.x });
  }
  /** 饮血的血珠：从敌人身上被剑吸回来（用粒子近似，不参与逻辑） */
  sip(e) { if (!this.take('sip', 6, 14)) return; const h = this.G.hero, dx = h.x - e.x, dz = h.z - e.z, d = Math.hypot(dx, dz) || 1, T = 0.32 + d * 0.012; this.G.fx.burst(e.x, 0.9, e.z, { n: 2, colors: [0xff8ab8, 0xffc2da], ang: angOf(dx, dz), spread: 0.12, speed: [d / T * 0.9, d / T], up: [2.2, 3.4], size: [0.2, 0.32], life: [T, T], drag: 0, g: 11, shape: SH.dot }); }
  /** 名剑命中碎屑：竹叶、面包渣、水花…… */
  spray(t) { const p = this.G.sword.mesh.skin.spray; if (p && this.take('spray', 5, 18)) this.G.fx.burst(t.x, (t.h ?? 1) * 0.6, t.z, { n: 3, colors: p.colors, shape: p.shape, speed: [3, 8], up: [2, 6], size: [0.14, 0.3], life: [0.3, 0.6], g: p.shape === SH.leaf ? 5 : 14 }); }

  // ———————————— 剑气 / 回旋 ————————————
  /** 每帧检查挥砍进度：剑锋扫过瞄准方向时甩出剑气；回旋每满一圈重新结算命中并卷敌 */
  swingTick(w) {
    const G = this.G, s = G.stats, sw = G.sword, ph = Math.abs(w.last - w.from);
    if (s.wave && w.t >= w.wind) {
      const off = s.arc / 2, n = ph >= off ? 1 + Math.floor((ph - off) / TAU) : 0;
      while (w.wn < n) { const fan = w.kind === 'spin' && w.wn === 0 ? at(LV.wave.fan, s.wave) : 1; for (let i = 0; i < fan; i++) this.wave(w.aim + (i - (fan - 1) / 2) * TAU / Math.max(fan, 5), w.sign); w.wn++; }
    }
    if (w.kind !== 'spin' || s.spin <= 1) return;
    const k = Math.floor(ph / TAU + 1e-4);
    if (k > w.turns && k < s.spin) {
      w.turns = k; w.hits.clear(); w.hits2?.clear(); w.dmg = 1;
      const h = G.hero, R = sw.reach + 3;
      for (const e of G.enemies.list) { const dx = h.x - e.x, dz = h.z - e.z, d = Math.hypot(dx, dz); if (e.elite || d > R || d < 2.6 + h.scale) continue; const v = Math.min(15, 6 + d * 0.5) / Math.max(1, (e.def.weight ?? 1) * 0.7); e.vx = dx / d * v; e.vz = dz / d * v; }
      G.audio.play('swing', { len: sw.shown, pitch: 1 + k * 0.12 });
    }
  }
  wave(ang, sign = 1, k = 1, o = null) {
    const G = this.G, s = G.stats, h = G.hero, w = this.waves.find((o) => !o.on); if (!w) return;
    const L = this.L, hw = (0.7 + L * 0.5) * k, r0 = HAND + L * 0.5;
    w.on = true; w.t = 0; w.a = ang; w.s = Math.sin(ang); w.c = Math.cos(ang); w.hw0 = hw; w.hw = hw * 0.7; w.sag = hw * 0.74; w.th = 0.5 + hw * 0.4;
    w.x = (o?.x ?? h.x) + w.s * r0; w.z = (o?.z ?? h.z) + w.c * r0; w.sky = o ? 0 : s.heaven ? s.heaven + 1 : 0; w.skyT = 0.08; w.spd = 17 + L * 0.75; w.life = (6 + L * 0.95) * at(LV.wave.range, Math.max(1, s.wave)) / w.spd; w.sign = sign; w.hits.clear();
    w.dmg = o?.dmg ?? this.base * at(LV.wave.dmg, s.wave) * (1 + s.chillwave * 0.4);
    this.snd('wave', 0.05, { x: h.x });
  }
  waveTick(w, dt) {
    const G = this.G; w.t += dt;
    if (w.t >= w.life) { w.on = false; G.fx.burst(w.x, 0.9, w.z, { n: 6, color: this.c1.getHex(), ang: w.a, spread: 1.2, speed: [3, 8], up: [0, 3], size: [0.16, 0.34], shape: SH.streak, r: w.hw * 0.7 }); return; }
    const k = w.t / w.life, st = w.spd * (1.25 - 0.5 * k) * dt; w.x += w.s * st; w.z += w.c * st;
    w.hw = w.hw0 * (0.7 + 0.38 * ease.outCubic(Math.min(1, w.t / 0.16))); w.sag = w.hw * 0.74; w.th = 0.5 + w.hw * 0.38 + st;
    if (w.sky > 0 && (w.skyT -= dt) <= 0) { w.sky--; w.skyT = w.life * 0.28; if (this.take('heaven', 6, 7)) this.later(0, 'sky', { x: w.x + w.c * w.hw * rand(-0.6, 0.6), z: w.z - w.s * w.hw * rand(-0.6, 0.6), h: 1 }); } // 天罚
    this.smite(w.test, { kind: 'wave', dmg: w.dmg, hits: w.hits, ang: w.a, knock: 0.7 });
    this.chop(w.test, w.x - w.s * w.sag * 0.5, w.z - w.c * w.sag * 0.5, w.hw + 1, w.a, { hits: w.hits, max: 3 });
    G.shots.cut(w.test);
    if (Math.random() < dt * 40) { const j = rand(-1, 1); G.fx.burst(w.x + w.c * w.hw * j - w.s * w.sag * j * j, 0.9, w.z - w.s * w.hw * j - w.c * w.sag * j * j, { n: 1, color: 0xffffff, ang: w.a + Math.PI, spread: 0.3, speed: [1, 4], up: [0, 2], size: [0.14, 0.28], shape: SH.streak, g: 2, life: [0.2, 0.35] }); }
  }

  // ———————————— 裂地 / 燕返 ————————————
  quake(ang, reach, delay = 0) {
    const G = this.G, s = G.stats, h = G.hero; if (!s.quake) return;
    const n = at(LV.quake.n, s.quake), r = 1.0 + s.quake * 0.15 + this.L * 0.075, d0 = 1.6 * h.scale, hits = new Set(), dmg = this.base * at(LV.quake.dmg, s.quake), len = Math.min(reach, 52);
    const x = h.x, z = h.z, S1 = Math.sin(ang), C1 = Math.cos(ang), mid = (d0 + len) / 2;
    this.mark(K.crack, x + S1 * mid, z + C1 * mid, ang, r * 0.95, (len - d0) / 2 + 0.4, 1.25, CREAM, GOLD, { delay, y: 0.07 });
    for (let i = 0; i < n; i++) { const f = d0 + (len - d0) * (i + 0.6) / n, j = (i % 2 ? 1 : -1) * r * 0.22; this.later(delay + 0.03 + i * 0.04, 'spike', { x: x + S1 * f + C1 * j, z: z + C1 * f - S1 * j, r: r * (0.8 + 0.45 * i / n), dmg, hits, ang, i, n }); }
    G.view.push(ang, 0.7); this.snd('explode', 0.1, { x });
  }
  spike(q) {
    const G = this.G; if (G.world.outside(q.x, q.z)) return;
    if (this.spikes.length < 40) this.spikes.push({ x: q.x, z: q.z, a: rand(TAU), s: q.r * 0.78, t: 0, life: 0.75 + rand(0.12) });
    const test = this.circle(q.x, q.z, q.r);
    this.smite(test, { kind: 'quake', dmg: q.dmg, hits: q.hits, ang: q.ang, knock: 1.3 });
    this.chop(test, q.x, q.z, q.r, q.ang, { max: 2 });
    G.fx.burst(q.x, 0.3, q.z, { n: 5, colors: [0xffe9a0, 0xc9d2ea, 0x8a93b4], r: q.r * 0.6, speed: [2, 7], up: [5, 11], size: [0.16, 0.36], shape: SH.shard, g: 20 }); G.fx.dust(q.x, 0.2, q.z, 3, q.r * 0.6);
    G.view.shake(0.07); if (q.i === q.n - 1) { G.fx.ring(q.x, q.z, q.r * 1.8, { color: 0xffe9a0, life: 0.35 }); this.snd('cutstone', 0.1, { x: q.x, big: 1 }); }
  }
  /** 燕返：闪避结束时，沿途空间才被"切开" */
  shadow(d) {
    const G = this.G, s = G.stats, h = G.hero; if (!s.shadow) return;
    const L = this.L, a = d.a, ex = 0.8 + L * 0.3, len = Math.hypot(h.x - d.x0, h.z - d.z0) + ex * 2, hw = 0.8 + L * 0.075, dmg = this.base * at(LV.shadow.dmg, s.shadow);
    const x = d.x0 - Math.sin(a) * ex, z = d.z0 - Math.cos(a) * ex, mx = x + Math.sin(a) * len / 2, mz = z + Math.cos(a) * len / 2;
    this.mark(K.slash, mx, mz, a, hw * 0.75, len / 2, 0.36, this.c1, this.c2, { y: 0.95 });
    this.later(0.07, 'cut', { x, z, a, len, hw, dmg, hits: new Set() });
    if (s.shadow >= 3) { const b = a + Math.PI / 2, l2 = 4 + L * 0.95; this.mark(K.slash, mx, mz, b, hw * 0.75, l2 / 2, 0.36, this.c1, this.c2, { y: 1.0, delay: 0.09 }); this.later(0.16, 'cut', { x: mx - Math.sin(b) * l2 / 2, z: mz - Math.cos(b) * l2 / 2, a: b, len: l2, hw, dmg, hits: new Set() }); }
    G.audio.play('thrust', { len: L });
  }
  cut(q) {
    const G = this.G, test = this.seg(q.x, q.z, q.a, q.len, q.hw), mx = q.x + Math.sin(q.a) * q.len / 2, mz = q.z + Math.cos(q.a) * q.len / 2;
    const n = this.smite(test, { kind: 'shadow', dmg: q.dmg, hits: q.hits, ang: q.a, knock: 0.5 });
    this.chop(test, mx, mz, q.len / 2 + 1, q.a, { max: 5 }); G.shots.cut(test);
    for (let i = 0; i < 7; i++) { const f = q.len * rand(0.1, 0.9); G.fx.burst(q.x + Math.sin(q.a) * f, 1, q.z + Math.cos(q.a) * f, { n: 1, color: 0xffffff, ang: q.a + (i % 2 ? 1 : -1) * 1.5, spread: 0.3, speed: [4, 10], up: [0, 3], size: [0.16, 0.32], shape: SH.streak, g: 3, life: [0.15, 0.3] }); }
    if (n) { G.time.hitstop(0.035); G.view.shake(0.12); this.snd('hit', 0.05, { n: 1, x: mx }); }
  }

  // ———————————— 惊雷 / 爆裂 / 碎冰 ————————————
  sky(q) { // 天雷先劈在命中点，再向外跳
    const G = this.G, s = G.stats, top = 9 + this.L * 0.35;
    this.bolts.add(q.x + rand(-1.5, 1.5), top, q.z - 1, q.x, 0.4, q.z, 0.75, 0.26);
    this.mark(K.glow, q.x, q.z, 0, 2.2, 2.2, 0.3, WHITE, CYAN, { a: 0.9 });
    G.fx.ring(q.x, q.z, 1.9, { color: 0x8fefff, life: 0.25 }); G.fx.burst(q.x, 0.6, q.z, { n: 6, colors: [0xffffff, 0x7af6ff, 0x9a8aff], speed: [5, 12], up: [2, 7], size: [0.14, 0.3], shape: SH.streak });
    this.snd('zap', 0.07, { x: q.x });
    const hits = new Set(), dmg = this.base * at(LV.chain.dmg, Math.max(1, s.chain));
    this.smite(this.circle(q.x, q.z, 1.1), { kind: 'zap', dmg, hits, x: q.x, z: q.z, knock: 0.4, max: 2 });
    this.later(0.05, 'chain', { x: q.x, y: 0.9, z: q.z, left: at(LV.chain.n, Math.max(1, s.chain)), dmg, hits });
  }
  chain(q) {
    const G = this.G, T = G.enemies.targets, R = 4.2 + this.L * 0.17; let best = null, bd = R * R;
    for (const t of T) { if (!t.alive || q.hits.has(t)) continue; const d = dist2(t.x, t.z, q.x, q.z) - t.r * t.r; if (d < bd) { bd = d; best = t; } }
    if (!best) return;
    q.hits.add(best); const y = Math.min(2, (best.h ?? 1) * 0.6), ang = angOf(best.x - q.x, best.z - q.z), x = best.x, z = best.z;
    this.bolts.add(q.x, q.y, q.z, x, y, z, 0.52, 0.24);
    G.fx.burst(x, y, z, { n: 3, colors: [0xffffff, 0x7af6ff], speed: [3, 9], up: [1, 5], size: [0.14, 0.26], shape: SH.streak });
    this.mark(K.glow, x, z, 0, 1.4, 1.4, 0.22, WHITE, CYAN, { a: 0.8 });
    G.combat.strike(best, { kind: 'zap', raw: q.dmg, ang, dir: ang, sign: 1, knock: 0.35, noGrow: true });
    if (best.alive && best.def && !best.elite) best.stun = Math.max(best.stun, 0.35);
    if (--q.left > 0) this.later(0.045, 'chain', { x, y, z, left: q.left, dmg: q.dmg * 0.92, hits: q.hits });
  }
  boom(q) {
    const G = this.G, s = G.stats, lv = Math.max(s.boom, q.lv ?? 0, 1), r = (1.5 + lv * 0.25 + this.L * 0.09) * (1 + s.blaze * 0.25);
    this.mark(K.blast, q.x, q.z, rand(TAU), r * 1.15, r * 1.15, 0.34, CREAM, AMBER, { y: 0.8, grow: true });
    G.fx.burst(q.x, 0.8, q.z, { n: 9, colors: [0xffffff, 0xffe14a, 0xffb02e], speed: [6, 13], up: [2, 8], size: [0.16, 0.38], shape: SH.streak }); G.fx.dust(q.x, 0.5, q.z, 4, r * 0.4, 0xfff3d8);
    G.view.shake(0.13); this.snd('explode', 0.06, { x: q.x });
    this.smite(this.circle(q.x, q.z, r), { kind: 'boom', dmg: this.base * at(LV.boom.dmg, lv), x: q.x, z: q.z, knock: 1.4 });
    this.chop(this.circle(q.x, q.z, r), q.x, q.z, r, undefined, { max: 2 });
  }
  shatter(q) {
    const G = this.G, s = G.stats, r = (q.boss ? 2.4 : 1.7) + this.L * 0.06;
    this.mark(K.frost, q.x, q.z, rand(TAU), r * 1.1, r * 1.1, 0.45, WHITE, CYAN, { y: 0.5 });
    G.fx.burst(q.x, 0.9, q.z, { n: q.boss ? 16 : 11, colors: [0xffffff, 0xa8ecff, 0x5cc8ff], speed: [4, 11], up: [3, 9], size: [0.18, 0.46], shape: SH.shard, g: 18, r: 0.5 });
    this.snd('freeze', 0.08, { x: q.x, pitch: 1.4 }); G.view.shake(0.08);
    const T = G.enemies.targets, dmg = this.base * at(LV.frost.dmg, s.frost) * (q.boss ? 1.6 : 1);
    for (let i = T.length - 1; i >= 0; i--) { const t = T[i]; if (!t?.alive || dist2(t.x, t.z, q.x, q.z) > (r + t.r) ** 2) continue; const ang = angOf(t.x - q.x, t.z - q.z); if (t !== q.src && !t.boss) this.chill(t, 1); G.combat.strike(t, { kind: 'shatter', raw: dmg, ang, dir: ang, sign: 1, knock: 0.6, noGrow: true }); }
  }
  phoenix(q) { this.smite(this.circle(q.x, q.z, q.r), { kind: 'phoenix', dmg: this.base * 6, x: q.x, z: q.z, knock: 2.5 }); for (const t of this.G.enemies.targets) if (t.alive && dist2(t.x, t.z, q.x, q.z) < q.r * q.r) { t.burn = Math.max(t.burn ?? 0, this.base * 0.5); t.burnT = 3; } this.G.shots.cut(this.circle(q.x, q.z, q.r)); }

  // ———————————— 每帧 ————————————
  update(dt) {
    const G = this.G, s = G.stats, sw = G.sword, play = G.game.state === 'play';
    for (const w of this.waves) if (w.on) this.waveTick(w, dt);
    for (let i = this.marks.length - 1; i >= 0; i--) if ((this.marks[i].t += dt) >= this.marks[i].life) this.marks.splice(i, 1);
    for (let i = this.spikes.length - 1; i >= 0; i--) if ((this.spikes[i].t += dt) >= this.spikes[i].life) this.spikes.splice(i, 1);
    this.bolts.update(dt);
    for (let i = 0; i < this.queue.length; i++) { const q = this.queue[i]; if ((q.t -= dt) > 0) continue; this.queue.splice(i--, 1); if (play) this[q.k](q); }
    if (play) {
      if (sw.swing) this.swingTick(sw.swing);
      if (sw.ultState) this.ultTick(sw.ultState, dt);
      if (s.burn) { this.bossBurn(dt); this.flameBlade(dt); }
      this.guardTick(dt);
    }
    for (const e of G.enemies.list) if (e.frozenT > 0) e.iceT = (e.iceT ?? 0) + dt;
    this.orbitTick(dt, play); this.backTick(dt); this.wingT += dt; this.runeT += dt;
  }

  /** 奥义期间：剑气四射，背剑同扫 */
  ultTick(u, dt) {
    const G = this.G, s = G.stats, h = G.hero, sw = G.sword;
    if (s.wave && (u.wt += dt) > 0.19 && u.t > 0.2) { u.wt = 0; this.wave(sw.ang, -1, 0.6); }
    if (s.back > 0 && u.t > 0.18) {
      if (u.bt !== u.turn) { u.bt = u.turn; (u.hits2 ??= new Set()).clear(); }
      const a0 = (u.bl ?? sw.ang) + Math.PI, a1 = sw.ang + Math.PI, L = sw.shown * s.back; u.bl = sw.ang;
      G.combat.arc(h.x, h.z, a0, a1, HAND + L, u.hits2, { kind: 'back', dmg: 1.5, width: s.width * 1.5 });
      sw.addTrail(sw.trail2, a0 - Math.PI, a1 - Math.PI, Math.PI, L);
    }
  }
  bossBurn(dt) { for (const t of this.G.enemies.targets) if (t.boss && t.burnT > 0 && t.alive) { t.burnT -= dt; if ((t.burnTick = (t.burnTick ?? 0) - dt) <= 0) { t.burnTick = 0.4; this.G.fx.burst(t.x, 1.5, t.z, { n: 5, colors: [0xffd23f, 0xff9a1f], r: t.r, speed: [0, 1.5], up: [3, 6], size: [0.2, 0.42], shape: SH.streak, g: -4, fade: true }); this.G.combat.strike(t, { kind: 'dot', raw: t.burn * 0.4, ang: 0, dir: 0, knock: 0, noGrow: true }); if (!t.alive || this.G.game.state !== 'play') break; } } }
  /** 业火在身时剑身带火 */
  flameBlade(dt) {
    const G = this.G, sw = G.sword, h = G.hero, busy = sw.swing || sw.ultState || sw.thrust; let n = dt * (busy ? 80 : 12) + Math.random();
    while (--n > 0) { const f = rand(0.25, 1), r = HAND + sw.shown * f; G.fx.burst(h.x + Math.sin(sw.ang) * r, 0.95 - Math.sin(sw.pitch) * r, h.z + Math.cos(sw.ang) * r, { n: 1, colors: [0xffe14a, 0xffa32a, 0xfff3b0], speed: [0, 0.8], up: [2.5, 5], size: [Math.min(0.32, 0.14 + sw.shown * 0.006), Math.min(0.6, 0.3 + sw.shown * 0.012)], shape: SH.streak, g: -3, life: [0.22, 0.34], fade: true }); }
  }
  guardTick(dt) {
    const G = this.G, s = G.stats, h = G.hero;
    this.guardK = damp(this.guardK, this.guardUp && h.alive ? 1 : 0, this.guardUp ? 9 : 30, dt);
    if (!s.guard) { this.guardUp = false; return; }
    if (!this.guardUp && (this.guardT -= dt) <= 0) { this.guardUp = true; this.snd('shield', 0.5); G.fx.ring(h.x, h.z, 2.4, { color: 0x8feaff, life: 0.4 }); }
  }

  // —— 飞剑 ——
  get orbN() { return this.G.stats.orbit ? at(LV.orbit.n, this.G.stats.orbit) : 0; }
  orbitTick(dt, play) {
    const G = this.G, s = G.stats, h = G.hero, n = play && h.alive ? this.orbN : 0;
    this.orbK = damp(this.orbK, n ? 1 : 0, 6, dt); if (!n) return;
    const L = this.L, R = this.orbR = (1.5 + L * 0.3) * this.orbK, len = this.orbL = 1.15 + L * 0.2; this.orbW = 0.17 + L * 0.0095;
    this.orbA = (this.orbA + dt * (3.7 - Math.min(1.5, L * 0.045))) % TAU;
    const dmg = this.base * at(LV.orbit.dmg, s.orbit), now = G.time.now, prop = (this.propT -= dt) <= 0; if (prop) this.propT = 0.1;
    for (let i = 0; i < n; i++) {
      const a = this.orbA + i / n * TAU, ba = a + 0.62, x = h.x + Math.sin(a) * R, z = h.z + Math.cos(a) * R, test = this.seg(x, z, ba, len, this.orbW + 0.18);
      const T = G.enemies.targets;
      for (let j = T.length - 1; j >= 0; j--) {
        const t = T[j]; if (!t?.alive || now - (t.orbT ?? -9) < 0.42 || test(t, t.r) < 0) continue;
        t.orbT = now; const ang = angOf(t.x - h.x, t.z - h.z);
        G.combat.strike(t, { kind: 'orbit', raw: dmg, ang, dir: ang + Math.PI / 2, sign: 1, knock: 0.55, noGrow: true });
        G.fx.spark(t.x, 1, t.z, ang + Math.PI / 2, 0xbff4ff, 2); this.snd('hit', 0.06, { n: 3, x: t.x });
      }
      if (prop) this.chop(this.seg(x, z, ba, len, this.orbW + 0.18), x, z, len + 1, a + Math.PI / 2, { big: false, max: 1 });
      if (s.orbit >= 3 && G.shots.list.length) G.shots.cut(this.seg(x, z, ba, len, this.orbW + 0.35));
    }
  }

  // —— 双刃背剑 ——
  backTick(dt) {
    const G = this.G, s = G.stats, sw = G.sword, h = G.hero, b = this.back, m = sw.mesh, on = s.back > 0 && m.group.visible && !sw.forced;
    b.group.visible = on; if (!on) { this.backL = 0; return; }
    if (b.skin !== m.skin) { b.setSkin(m.skin); b.setTier(m.tier); }
    if (b.tier !== m.tier) b.setTier(m.tier);
    // 挥砍与奥义时全长弹出，平时缩成一截短刃
    const act = sw.swing || sw.ultState, full = sw.shown * s.back;
    this.backL = damp(this.backL, act ? full : Math.min(full, 0.8 + full * 0.35), act ? 40 : 9, dt);
    const a = sw.ang + Math.PI, g = b.group, k = h.scale, w = s.width * (sw.ultState ? 1.5 : 1) * 0.94;
    g.position.set(h.x + Math.sin(a) * HAND * k, h.y + 0.95 * k, h.z + Math.cos(a) * HAND * k); g.rotation.set(sw.busy ? sw.pitch : 0.02, a, 0);
    b.shape(this.backL, w, sw.bend * s.back); this.backW = w;
    const u = b.mat.uniforms, v = m.mat.uniforms; for (const n of ['uPulse', 'uFlash', 'uHeat', 'uTime', 'uTip']) u[n].value = v[n].value;
  }

  // ———————————— 渲染 ————————————
  render() {
    const G = this.G, L = G.enemies.list, A = G.arch, sw = G.sword, h = G.hero, g = this.glyph, c1 = this.c1, c2 = this.c2, now = G.time.now;
    dressSword(sw.mesh, sw.mesh.mat.uniforms.uLen.value, G.stats.width * (sw.ultState ? 1.5 : 1), sw.bend);
    if (this.back.group.visible) dressSword(this.back, this.backL, this.backW, sw.bend * G.stats.back);
    g.begin();
    for (const m of this.marks) { if (m.t < 0) continue; const t = m.t / m.life, k = m.grow ? 0.45 + 0.55 * ease.outExpo(Math.min(1, t * 1.6)) : 1; g.add(m.kind, m.x, m.y, m.z, m.rot, m.sx * k, m.sz * k, t, m.c1, m.c2, m.kind === K.glow ? m.a * (1 - t) : m.a, m.q); }
    const sd = Math.floor(now * 14) % 61, cm = (this.cm ??= new THREE.Color()).copy(c1).lerp(c2, 0.3);
    for (const w of this.waves) {
      if (!w.on) continue; const t = w.t / w.life, d = w.hw * 0.42, al = (t > 0.7 ? (1 - t) / 0.3 : 1) * clamp(1.08 - w.hw * 0.016, 0.78, 1); // 越宽越透，别盖住敌方预警
      g.add(K.moon, w.x - w.s * (d + w.hw * 0.42), 0.8, w.z - w.c * (d + w.hw * 0.42), w.a, w.hw * 0.84, d * 0.84, sd, c2, c2, al * 0.32, 0.66); // 残影
      g.add(K.moon, w.x - w.s * d, 0.95, w.z - w.c * d, w.a, w.hw * 1.02, d, sd, cm, c2, al, 0.76);
    }
    if (sw.swing?.kind === 'spin' && G.stats.spin > 1) g.add(K.swirl, h.x, 0.14, h.z, 0, sw.reach * 1.08, sw.reach * 1.08, now * -sw.swing.sign * 2.2, c1, c2, 0.85);
    // 飞剑
    const n = this.orbN;
    if (n && this.orbK > 0.05 && h.alive) {
      const R = this.orbR, len = this.orbL * this.orbK, W = this.orbW * 2, bl = A.get('orbblade').dyn, hi = A.get('orbhilt').dyn, rx = R + len * 0.62;
      for (let i = 0; i < n; i++) {
        const a = this.orbA + i / n * TAU, ba = a + 0.62, x = h.x + Math.sin(a) * R, z = h.z + Math.cos(a) * R, y = 1.05 * h.scale + Math.sin(now * 3 + i * 2) * 0.12;
        Q.setFromEuler(E.set(-0.05, ba, 0)); bl.push(M.compose(P.set(x, y, z), Q, S.set(W, W, len)), null, 0); hi.push(M.compose(P, Q, S.setScalar(W * 1.3)), null, 0);
        g.add(K.tail, h.x, y - 0.12, h.z, a + 0.3, rx * 1.06, rx * 1.06, R / rx * 0.98, WHITE, c2, 0.75 * this.orbK, Math.min(1.5, TAU / n * 0.7));
      }
    }
    // 护盾
    const bub = this.bubble; bub.visible = this.guardK > 0.03 && h.alive && !h.frozen;
    if (bub.visible) { const r = 1.18 * h.scale * this.guardK; bub.position.set(h.x, h.y + 0.95 * h.scale, h.z); bub.scale.setScalar(r); bub.material.uniforms.uT.value = now; bub.material.uniforms.uA.value = this.guardK; g.add(K.rune, h.x, 0.09, h.z, 0, r * 1.5, r * 1.5, now * 0.35, CYAN, SKY, 0.8 * this.guardK); }
    g.end();
    // 石刺：猛地顶出，再缩回地里
    if (this.spikes.length) { const b = A.get('qspike').dyn; for (const p of this.spikes) { const t = p.t / p.life, k = t < 0.18 ? ease.outBack(t / 0.18) : t > 0.65 ? 1 - ((t - 0.65) / 0.35) ** 2 : 1; b.push(M.compose(P.set(p.x, 0, p.z), Q.setFromEuler(E.set(0, p.a, 0)), S.set(p.s, Math.max(0.01, p.s * k * 1.15), p.s)), null, t < 0.12 ? 0.8 : 0); } }
    // 冰雕：外裹冰砖、脚下冰棱，快解冻时抖动
    for (const e of L) {
      if (!(e.frozenT > 0)) continue;
      const k = ease.outBack(Math.min(1, e.iceT / 0.14)), r = Math.max(0.6, e.r * 1.2), j = e.frozenT < 0.35 ? Math.sin(e.frozenT * 90) * 0.06 : 0;
      Q.setFromEuler(E.set(0, e.ang + 0.5, j)); this.ice.push(M.compose(P.set(e.x + j, 0, e.z), Q, S.set(r * k, (e.h * 1.12 + 0.25) * k, r * k))); (A.get('icecage').dyn).push(M.compose(P, Q, S.set(r, r * k, r)), null, 0);
    }
    this.ice.end();
    // 火苗：着火的敌人头顶一朵；业火在身时沿剑身排开，挥砍时拉长
    {
      const f = A.get('flame').dyn;
      for (const e of L) if (e.burnT > 0 && !(e.frozenT > 0)) this.flame(f, e.x, e.y + e.yOff + e.h * 0.98 * e.squash, e.z, Math.max(0.6, e.r * 1.25) * Math.min(1, e.burnT * 3), e.t * 9 + e.x, 0, 0);
      if (G.stats.burn && sw.mesh.group.visible && !sw.forced) { const n = Math.min(9, 3 + Math.floor(sw.shown * 0.4)), hw = sw.mesh.halfWidth(sw.shown, G.stats.width), lean = clamp(-sw.angVel * 0.05, -1.1, 1.1); for (let i = 0; i < n; i++) { const r = HAND + sw.shown * (0.22 + 0.76 * (i + 0.5) / n), a = sw.ang + sw.bend * (r / sw.reach) ** 2 / r, y = h.y + 0.95 * h.scale - Math.sin(sw.pitch) * r + hw * 0.1; if (y < 0.1) continue; this.flame(f, h.x + Math.sin(a) * r, y, h.z + Math.cos(a) * r, 0.45 + hw * 1.35, now * 11 + i * 2.3, a + Math.PI / 2, lean); } }
    }
    if (this.wingT < 1.7) this.wings(A.get('feather').dyn);
    this.bolts.render(G.view.camera, G.fx.sizeK());
  }
  /** 一朵跳动的火苗；lean 使其向 dir 方向倒伏（被挥动拖拽） */
  flame(b, x, y, z, k, ph, dir, lean) { const f = Math.sin(ph) * 0.16 + Math.sin(ph * 1.7) * 0.1; Q.setFromEuler(E.set(lean, dir, f * 0.8)); b.push(M.compose(P.set(x, y, z), Q, S.set(k * (1 - f), k * (1.45 + f * 1.8 + Math.abs(lean) * 0.5), k * (1 - f))), null, 0); }
  /** 不灭：背后张开一对凤翼，扇两下后化作羽毛散去 */
  wings(b) {
    const h = this.G.hero, t = this.wingT, open = ease.outBack(clamp(t / 0.3, 0, 1)) * (t > 1.35 ? 1 - (t - 1.35) / 0.35 : 1), flap = Math.sin(t * 9) * 0.22 * clamp(1.4 - t, 0, 1), k = h.scale * 2.1;
    for (let side = -1; side <= 1; side += 2) for (let i = 0; i < 8; i++) {
      const f = i / 7, a = h.face + side * (0.72 + f * 1.75 * open + flap), len = k * (1.35 - Math.abs(f - 0.3) * 0.85) * Math.max(0.05, open), sp = h.face + side * 1.9;
      Q.setFromEuler(E.set(-0.5 + f * 0.5 - flap, a, 0)); b.push(M.compose(P.set(h.x + Math.sin(sp) * 0.3 * k, h.y + (1.25 + (1 - f) * 0.35) * h.scale, h.z + Math.cos(sp) * 0.3 * k), Q, S.set(k * 1.1, k, len)), null, 0.2 + 0.2 * Math.sin(t * 20 + i));
    }
  }
}
