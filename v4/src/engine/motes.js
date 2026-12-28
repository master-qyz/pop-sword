// 空气里的微光：白天是晒到太阳才亮的花粉，傍晚是翻着面闪的金尘，夜里是拖着一小截光的萤火虫，风暴天是往上飘的火星。
// 一次绘制，位置全在显卡里算。数量按档位 90 / 60 / 30。棋盘上空压暗，永远不跟怪和标记抢眼。
import * as THREE from 'three';
import { RNG } from './util.js';
import { U, gfxUniforms } from './light.js';

const MAX = 90, LAMP = 0.32, fr = (v) => v - Math.floor(v);

export class Motes {
  constructor(scene) {
    const R = new RNG(77), a = this.a = new Float32Array(MAX * 3), s = this.s = new Float32Array(MAX * 2); for (let i = 0; i < MAX; i++) { a.set([R.next(), R.next(), R.next()], i * 3); s.set([R.next(), R.next()], i * 2); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('iP', new THREE.InstancedBufferAttribute(a, 3)); g.setAttribute('iS', new THREE.InstancedBufferAttribute(s, 2)); g.instanceCount = MAX;
    g.setDrawRange = (_, n) => { g.instanceCount = n; }; // view.js 按档位调数量用的是这个名字，这里一个就是一粒
    this.uM = { value: new THREE.Vector4(1, 1, 1, 0) }; this.uBox = { value: new THREE.Vector4(0, 0, 10, 10) }; // uM：颜色，w=1 是萤火虫；红到过 1 的是火星
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: gfxUniforms({ uM: this.uM, uBox: this.uBox, uView: U.uView }),
      vertexShader: /* glsl */`
        attribute vec3 iP; attribute vec2 iS; uniform vec4 uM, uBox; uniform vec2 uView; varying vec2 vP; varying vec4 vK; /* 亮度 芯多大 尾巴 闪 */
        #include <gfx_pars>
        float fly, ember;
        vec3 at(float T, out vec3 q) {
          float t = T * (0.2 + iS.x * 0.3); q = fract(iP + vec3(t * 0.021, t * mix(0.03 * (1.0 - fly), 0.34, ember), t * 0.016)); vec3 w = vec3(uBox.x + (q.x - 0.5) * uBox.z, 0.35 + q.y * mix(mix(5.0, 2.2, fly), 7.0, ember), uBox.y + (q.z - 0.5) * uBox.w);
          return w + vec3(sin(t * 2.1 + iS.y * 40.0) + 0.35 * sin(t * 6.3 + iS.x * 9.0) * fly, sin(t * 2.9 + iS.x * 30.0) * 0.5, cos(t * 1.7 + iS.y * 20.0) + 0.35 * cos(t * 5.1 + iS.y * 7.0) * fly) * (0.3 + 0.7 * fly + 0.35 * ember);
        }
        void main() {
          fly = uM.w; ember = step(1.05, uM.r) * (1.0 - fly); vec3 q, q0, w = at(uTime, q), v = w - at(uTime - 0.12, q0); vec2 e = min(q.xz, 1.0 - q.xz), d = abs(w.xz - uBox.xy) / max(uBox.zw * 0.5 - 4.0, vec2(1.0)); float edge = smoothstep(0.0, 0.12, min(min(e.x, e.y), min(q.y, 1.0 - q.y) * 1.4)), board = 1.0 - smoothstep(0.85, 1.15, max(d.x, d.y)); if (dot(v, v) > 1.0) v = vec3(0.0);
          float turn = pow(0.5 + 0.5 * sin(uTime * (1.1 + iS.x * 1.7) + iS.y * 60.0), 6.0), breath = pow(0.5 + 0.5 * sin(uTime * (0.7 + iS.x * 0.9) + iS.y * 60.0), 2.5) * step(iS.x, 0.6), sun = gfxSun(w, vec3(0.0, 1.0, 0.0));
          float k = mix(mix((0.16 + 0.3 * iS.y + 1.3 * turn) * (0.12 + 0.88 * sun), 0.55 + 0.45 * sin(uTime * (9.0 + iS.x * 9.0) + iS.y * 40.0), ember), breath, fly); k *= edge * mix(1.0, mix(0.5, 0.45, fly), board);
          float size = mix(mix(0.085 + 0.075 * iS.y * iS.y, 0.12 + 0.06 * iS.y, ember), 0.21, fly), tail = mix(mix(0.0, 1.6, ember), 1.5, fly);
          vec3 eye = normalize(cameraPosition - w), X = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), Y = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]), A = Y, S = X; if (tail > 0.0 && dot(v, v) > 1e-6) { A = normalize(v - eye * dot(v, eye) * 0.9); S = normalize(cross(A, eye)); }
          float px = size * projectionMatrix[1][1] * uView.y / max(-(viewMatrix * vec4(w, 1.0)).z, 0.1) * 0.5, up = max(1.0, 1.6 / px); size *= up; k /= up; // 小到不足两个像素就撑住大小、降亮度，免得一闪一闪地丢
          vP = position.xy; vK = vec4(k, mix(0.34, 0.2, fly), tail, turn); vec3 o = w + (S * position.x + A * (position.y < 0.0 ? position.y * (1.0 + tail) : position.y)) * size; if (k < 0.004) o = vec3(1e5); gl_Position = projectionMatrix * viewMatrix * vec4(o, 1.0);
        }`,
      fragmentShader: /* glsl */`
        uniform vec4 uM; varying vec2 vP; varying vec4 vK;
        void main() {
          vec2 p = vP; float y = p.y < 0.0 ? p.y * (1.0 + vK.z) : p.y, r = length(vec2(p.x, y)), b = max(0.0, 1.0 - r), a = b * b * 0.5 + smoothstep(vK.y, vK.y * 0.45, r) * 1.5; if (vK.z > 0.0 && y < 0.0) { float s = -y / (1.0 + vK.z), w = 0.34 * (1.0 - s); a += max(0.0, 1.0 - abs(p.x) / max(w, 0.01)) * (1.0 - s) * (1.0 - s) * 0.5; } // 尾巴越远越细越淡
          gl_FragColor = vec4(mix(uM.rgb, vec3(1.0), 0.5 * smoothstep(0.6, 1.8, a)), 1.0);
          #include <gfx_out>
          gl_FragColor = vec4(gl_FragColor.rgb * a * vK.x, 0.0); /* 亮度最后才乘：不走高动态的老路先转了显示空间，先乘会亮得像下雪 */
        }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 19; scene.add(this.mesh);
  }
  /** 夜里挑两只飞在岛上的萤火虫真的照亮一小圈草。位置算法跟着色器里的一样 */
  lamps(out, T) {
    if (this.uM.value.w < 0.5) return; const { a, s } = this, B = this.uBox.value; let n = 0;
    for (let i = 0; i < 30 && n < 2; i++) {
      const u = s[i * 2], v = s[i * 2 + 1]; if (u > 0.6) continue; const k = (0.5 + 0.5 * Math.sin(T * (0.7 + u * 0.9) + v * 60)) ** 2.5; if (k < 0.02) continue; const t = T * (0.2 + u * 0.3), x = fr(a[i * 3] + t * 0.021), y = a[i * 3 + 1], z = fr(a[i * 3 + 2] + t * 0.016), X = B.x + (x - 0.5) * B.z + Math.sin(t * 2.1 + v * 40) + 0.35 * Math.sin(t * 6.3 + u * 9), Z = B.y + (z - 0.5) * B.w + Math.cos(t * 1.7 + v * 20) + 0.35 * Math.cos(t * 5.1 + v * 7);
      if (Math.abs(X - B.x) > B.z / 2 - 4 || Math.abs(Z - B.y) > B.w / 2 - 4) continue; n++; out.push({ x: X, y: 0.35 + y * 2.2 + Math.sin(t * 2.9 + u * 30) * 0.5, z: Z, color: 0xc8ff70, r: 2.4, k: k * LAMP });
    }
  }
}
