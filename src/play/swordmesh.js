// 剑的模型：剑柄为静态网格，剑身是每帧重写的带弯曲截面条带，剑尖不随长度拉伸。
// 剑身每满 1 米亮一道刻度、每 5 米一道粗刻度——长度直接"长"在剑上。
import * as THREE from 'three';
import { TIERS } from '../content/tiers.js';
import { outlineMat, toonMesh } from '../render/toon.js';
import { clamp } from '../core/util.js';
import { dressSword } from '../content/swords.js';

const N = 60;             // 截面数
const V = 8;              // 每截面顶点（菱形四个面 × 2）
const FACE = [[0, 1], [1, 2], [2, 3], [3, 0]]; // 0 左刃 1 上脊 2 右刃 3 下脊
const NOR = [[-0.45, 0.9], [0.45, 0.9], [0.45, -0.9], [-0.45, -0.9]];
let bladeOutline = null;

export class SwordMesh {
  /** skin: content/swords.js 中的一项 */
  constructor(parent, skin) {
    this.group = new THREE.Group();
    this.group.rotation.order = 'YXZ';
    parent.add(this.group);
    this.parent = parent;
    this.setSkin(skin);
  }

  setSkin(skin) {
    this.skin = skin;
    this.group.clear();
    this.hilt = toonMesh(skin.hilt());
    this.group.add(this.hilt);
    const g = this.geo = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(N * V * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.uvz = new THREE.BufferAttribute(new Float32Array(N * V * 2), 2).setUsage(THREE.DynamicDrawUsage); // 横向 -1..1, 米数
    const nor = new Float32Array(N * V * 3), smo = new Float32Array(N * V * 3), idx = [];
    for (let i = 0; i < N; i++) for (let f = 0; f < 4; f++) for (let k = 0; k < 2; k++) {
      const o = (i * V + f * 2 + k) * 3, p = FACE[f][k];
      nor[o] = NOR[f][0]; nor[o + 1] = NOR[f][1];
      smo[o] = p === 0 ? -1 : p === 2 ? 1 : 0; smo[o + 1] = p === 1 ? 1 : p === 3 ? -1 : 0;
      if (i === N - 1) smo[o + 2] = 1;
    }
    for (let i = 0; i < N - 1; i++) for (let f = 0; f < 4; f++) {
      const a = i * V + f * 2, b = a + 1, c = a + V, d = c + 1;
      idx.push(a, c, b, b, c, d); // 法线朝外，描边的背面壳才不会画到正面
    }
    g.setAttribute('position', this.pos); g.setAttribute('aUZ', this.uvz);
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('aSmooth', new THREE.BufferAttribute(smo, 3));
    g.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: {
        uEdge: { value: new THREE.Color() }, uFace: { value: new THREE.Color() }, uDark: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() },
        uLen: { value: 1 }, uTip: { value: 0.8 }, uPulse: { value: 9 }, uTime: { value: 0 }, uFlash: { value: 0 }, uHeat: { value: 0 }, uTick: { value: skin.ticks === false ? 0 : 1 },
      },
      vertexShader: 'attribute vec2 aUZ; varying vec2 vU; varying vec3 vN; void main(){ vU = aUZ; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: /* glsl */`
        varying vec2 vU; varying vec3 vN;
        uniform vec3 uEdge, uFace, uDark, uGlow; uniform float uLen, uTip, uPulse, uTime, uFlash, uHeat, uTick;
        void main() {
          float z = vU.y, x = abs(vU.x);
          vec3 c = vN.x < 0.0 ? uFace : uDark;
          c = mix(c, uEdge, step(0.7, x));
          float m = fract(z + 0.5) - 0.5, m5 = fract(z / 5.0 + 0.5) - 0.5;
          float tick = step(abs(m), 0.045) * step(x, 0.34) * step(0.4, z);
          float big = step(abs(m5) * 5.0, 0.1) * step(x, 0.72) * step(0.4, z);
          c = mix(c, uGlow, max(tick, big) * uTick * step(z, uLen - 0.3));
          // 剑尖甜区：明亮脉动
          float tz = step(uLen * uTip, z);
          c = mix(c, uGlow, tz * (0.35 + 0.2 * sin(uTime * 9.0)));
          // 生长脉冲：一道光从剑柄冲向剑尖
          float d = abs(z - uPulse * uLen);
          c = mix(c, vec3(1.0), smoothstep(uLen * 0.1 + 0.3, 0.0, d) * step(uPulse, 1.2));
          c = mix(c, vec3(1.0), uFlash);
          c = mix(c, vec3(1.0, 0.35, 0.3), uHeat);
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.blade = new THREE.Mesh(g, this.mat);
    this.blade.frustumCulled = false;
    this.blade.castShadow = true;
    const o = new THREE.Mesh(g, (bladeOutline ??= outlineMat({ width: 1.15, bias: 0.35 })));
    o.frustumCulled = false;
    this.group.add(this.blade, o);
    this.setTier(this.tier ?? 0);
    this.shape(3, 1, 0);
  }

  setTier(i) {
    this.tier = i;
    const t = { ...TIERS[i], ...(this.skin.colors?.(i) ?? {}) }, u = this.mat.uniforms;
    u.uEdge.value.set(t.edge); u.uFace.value.set(t.face); u.uDark.value.set(t.dark); u.uGlow.value.set(t.glow);
  }

  halfWidth(len, widthK = 1) { return (0.15 + Math.min(len, 60) * 0.0155) * (this.skin.width ?? 1) * widthK; }

  /** len: 剑身长度（米）；widthK: 宽度倍率；bend: 剑尖侧向偏移（米），产生甩动弯曲 */
  shape(len, widthK, bend) {
    const hw = this.halfWidth(len, widthK), tipL = Math.min(len * 0.35, hw * (this.skin.tip ?? 4.2));
    const p = this.pos.array, z2 = this.uvz.array, prof = this.skin.profile, th = this.skin.thick ?? 0.34;
    const body = N - 9;
    for (let i = 0; i < N; i++) {
      let z, w;
      if (i <= body) { z = (len - tipL) * (i / body); w = 1; } else { const k = (i - body) / (N - 1 - body); z = len - tipL + tipL * k; w = this.skin.tipShape ? this.skin.tipShape(k) : 1 - k ** 1.35; }
      const q = prof ? prof(z, len) : 1;
      const hwz = hw * w * (typeof q === 'number' ? q : q.w), off = typeof q === 'number' ? 0 : q.x * hw;
      const u = z / len, bx = bend * u * u + off, t = hw * th * Math.max(w, 0.02);
      const px = [bx - hwz, bx, bx + hwz, bx], py = [0, t, 0, -t], ux = [-1, 0, 1, 0];
      for (let f = 0; f < 4; f++) for (let k = 0; k < 2; k++) {
        const c = FACE[f][k], j = i * V + f * 2 + k;
        p[j * 3] = px[c]; p[j * 3 + 1] = py[c]; p[j * 3 + 2] = z;
        z2[j * 2] = ux[c]; z2[j * 2 + 1] = z;
      }
    }
    this.pos.needsUpdate = this.uvz.needsUpdate = true;
    this.mat.uniforms.uLen.value = len;
    const hs = clamp(1 + (len - 3) * 0.035, 0.9, 2.2);
    this.hilt.scale.setScalar(hs);
    dressSword(this, len, widthK, bend); // 竹节、面包等立体刃身
  }

  dispose() { this.dress?.dispose(); this.dress = null; this.parent.remove(this.group); this.geo.dispose(); this.mat.dispose(); }
}
