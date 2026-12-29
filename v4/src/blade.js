// 剑：一格一节。节与节之间箍一道金，数得清几格。len 以格计，可以是小数（正在长）。
// 截面是真剑的样子：两边开刃、中间一道血槽、收尖处起脊。剑每长一档换一身纹样：素钢、翠藤、火舌、符文、日冕。
import * as THREE from 'three';
import { outlineMat, toonMesh } from './engine/toon.js';
import { gfxUniforms, lamps } from './engine/light.js';
import { cast, at } from './cast.js';
import { ease } from './engine/util.js';
const Z0 = 0.3, TIP = 0.62, MAXR = 24, HC = new THREE.Color();
/** 模型里剑尖朝上、宝石朝前；游戏里剑躺着，剑尖朝 +z、宝石朝天 */
export const lay = (g) => { for (const k of ['position', 'normal', 'aSmooth']) { const a = g.attributes[k]; for (let i = 0; i < a.count; i++) a.setXYZ(i, -a.getX(i), a.getZ(i), a.getY(i)); } g.computeBoundingBox(); g.computeBoundingSphere(); return g; };
const hiltGeo = () => { const g = lay(cast('hilt2.Hilt', { map: { gem: { k: '', rough: 0.45, coat: 0.05, emi: 0.12, d: 1.1 } } })), k = 0.98 / (g.boundingBox.max.x - g.boundingBox.min.x); g.scale(k, k, k); return g; }; // 跟标题字上是同一把：带翅膀的护手
let KIT = null; const kit = () => (KIT ??= (() => { const seg = lay(cast('sword.Segment', { ao: 0 })), tip = lay(cast('sword.Tip', { ao: 0 })), ring = lay(cast('sword.Ring', { ao: 0 })), P = seg.attributes.position, W = seg.boundingBox.max.x, H = Math.max(seg.boundingBox.max.y, 1e-4);
  // 量一量这把剑的血槽多宽、斜刃从哪儿起，纹样跟着落在该在的地方：[|x|/半宽, 高/半厚]
  const X = [...new Set(Array.from({ length: P.count }, (_, i) => Math.round(Math.abs(P.getX(i)) / W * 200) / 200))].sort((p, q) => p - q), top = (x) => { let m = 0; for (let i = 0; i < P.count; i++) if (Math.abs(Math.abs(P.getX(i)) / W - x) < 0.004) m = Math.max(m, P.getY(i) / H); return m; }, flat = X.filter((x) => top(x) > 0.8), ful = X.length > 3 && flat.length ? flat[0] : 0.25, bev = flat.length > 1 ? flat.at(-1) : 0.6;
  const u = (x) => { const v = Math.abs(x) / W, f = Math.max(ful, 0.05), e = Math.max(bev, f + 0.05); return Math.sign(x) * (v <= f ? v / f * 0.25 : v <= e ? 0.25 + (v - f) / (e - f) * 0.35 : Math.min(1, 0.6 + (v - e) / Math.max(1 - e, 0.02) * 0.4)); }; return { seg, tip, ring, u, W }; })());
// [几格起, 刃, 剑身, 血槽, 光]
const TIER = [[0, 0xffffff, 0xe2eafc, 0xa9c4f8, 0x8fe9ff], [1.9, 0xffffff, 0xd2f5e6, 0x7edcba, 0x9cffb8], [2.9, 0xffffff, 0xffe2d0, 0xffa888, 0xffc070], [3.9, 0xffffff, 0xe8dcff, 0xb294f6, 0xc8a8ff], [5, 0xfffdf0, 0xffeeb0, 0xffc648, 0xfff0a0]];
export class Blade {
  constructor(parent, C) {
    this.C = C; const g = this.group = new THREE.Group(); g.rotation.order = 'YXZ'; parent.add(g); this.roll = new THREE.Group(); g.add(this.roll); this.hilt = toonMesh(hiltGeo()); this.roll.add(this.hilt); this.flash = 0; this.pulse = 9; this.time = 0;
    this.hands = parent.children.filter((o) => o.geometry?.userData.hand); // 手套是单独摆在场景里的，让它们跟着剑转，才像攥着
    const K = kit(), q = this.geo = new THREE.BufferGeometry(), n = (g) => g.attributes.position.count, N = n(K.seg) + n(K.tip) + MAXR * n(K.ring), F = () => new THREE.BufferAttribute(new Float32Array(N * 3), 3).setUsage(THREE.DynamicDrawUsage), idx = []; this.pos = F(); this.nor = F(); this.smo = F(); this.uz = F(); let base = 0; for (const g of [K.seg, K.tip, ...Array(MAXR).fill(K.ring)]) { for (const i of g.index.array) idx.push(i + base); base += n(g); } this.nb = K.seg.index.count + K.tip.index.count; this.nr = K.ring.index.count;
    q.setAttribute('position', this.pos); q.setAttribute('aUZ', this.uz); q.setAttribute('normal', this.nor); q.setAttribute('aSmooth', this.smo); q.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({ uniforms: gfxUniforms({ uE: { value: new THREE.Color() }, uF: { value: new THREE.Color() }, uD: { value: new THREE.Color() }, uG: { value: new THREE.Color() }, uL: { value: 1 }, uP: { value: 9 }, uW: { value: 0 }, uNew: { value: new THREE.Vector2(99, 0) }, uT: { value: 0 }, uUp: { value: 1 } }),
      vertexShader: 'attribute vec3 aUZ; varying vec3 vU, vN, vL, vW, vX; void main(){ vU = aUZ; vX = normalize(modelMatrix[0].xyz); vL = normal; vN = mat3(modelMatrix) * normal; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `varying vec3 vU, vN, vL, vW, vX; uniform vec3 uE, uF, uD, uG; uniform float uL, uP, uW, uT; uniform vec2 uNew;
        #include <gfx_pars>
        float seg(vec2 p, vec2 a, vec2 b) { vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0)); }
        /* 纹样：离线有多近（剑身半宽是 1）。x 横，z 竖着数格 */
        float vine(float x, float z) { float s = sin(z * 12.566), l = abs(x - s * 0.1) * 0.9, q = fract(z * 4.0) - 0.5, d = sign(sin(z * 12.566 + 0.4)); vec2 p = vec2(x - d * 0.2, q * 1.1); return min(l, max(length(p - vec2(d * 0.1, 0.12)), length(p - vec2(-d * 0.06, -0.12))) - 0.17); }
        float fire(float x, float z) { float a = abs(x), t = fract(z * 2.0 + 0.25 - a * 0.8), w = 0.05 + 0.41 * t * t; return min(abs(a - w) * 0.7, max(min(t, 1.0 - t) * 0.45, max(0.06 - a, a - 0.46))); }
        float rune(float x, float z) { float c = floor(z * 3.0), h = fract(sin(c * 41.7 + 3.1) * 9731.3), i = fract(h * 17.3); vec2 p = vec2(x, (fract(z * 3.0) - 0.5) * 0.62); float d = seg(p, vec2(0.0, -0.2), vec2(0.0, 0.2)); d = min(d, seg(p, vec2(0.0, 0.2), vec2(h > 0.5 ? 0.17 : -0.17, 0.06))); d = min(d, seg(p, vec2(0.0, i > 0.4 ? 0.02 : -0.2), vec2(i > 0.5 ? -0.17 : 0.17, i > 0.7 ? 0.14 : -0.1))); if (i > 0.6) d = min(d, seg(p, vec2(0.17, -0.1), vec2(0.0, -0.2))); return d; }
        float sun(float x, float z) { float s = sin(z * 12.566) * 0.17, d = min(abs(x - s), abs(x + s)) * 0.85; vec2 p = vec2(x, (fract(z) - 0.02 - step(0.52, fract(z))) * 1.7); float r = length(p), a = atan(p.x, p.y); return min(d + step(r, 0.2), min(abs(r - 0.2 - 0.07 * cos(a * 8.0)), max(r - 0.1, 0.0))); }
        void main(){ float z = vU.y, u = vU.x, x = abs(u), px = max(fwidth(z), 0.001), pu = max(fwidth(u), 0.002), gold = smoothstep(0.35, 0.65, vU.z), edge = smoothstep(0.6 - pu, 0.6 + pu, x) * (1.0 - gold), ful = (1.0 - smoothstep(0.25 - pu, 0.25 + pu, x)) * (1.0 - gold) * smoothstep(uL - 0.1, uL - 0.55, z); vec3 N = normalize(vN);
          vec4 n = gfxNoise(vec3(u * 0.3, z * 0.13, 0.2)), h = gfxNoise(vec3(u * 2.6, z * 0.1, 0.7)); float dm = gfxNoise(vec3(u * 0.55 + n.r * 0.35, z * 0.5, 0.4)).r, wv = abs(fract(dm * 7.0) - 0.5) * 2.0; // 锻打的水波纹
          vec3 c = mix(uF, uE, edge); /* 开过刃的那条斜面：靠里沉一点，越往口上越亮 */ c = mix(c, uD, ful); float rough = 0.36;
          float near = smoothstep(0.07, 0.2, abs(abs(fract(z) - 0.5))) * step(0.42, z), fade = smoothstep(uL - 0.35, uL - 0.7, z) * near * (1.0 - gold), d = 9.0; if (uT > 3.5) d = sun(u, z); else if (uT > 2.5) d = rune(u, z); else if (uT > 1.5) d = fire(u, z); else if (uT > 0.5) d = vine(u, z);
          float ln = (1.0 - smoothstep(0.024, 0.024 + pu * 1.5, d)) * fade, halo = exp(-max(d, 0.0) * 18.0) * fade * step(0.5, uT); c = mix(c, uG * 0.7, ln * 0.85);
          vec2 gp = vec2(u * 0.42, fract(z) - 0.5); float gem = (1.0 - smoothstep(0.036, 0.036 + px * 1.5, length(gp))) * gold * step(0.5, abs(vL.y)), rib = smoothstep(0.012, 0.0, abs(abs(fract(z) - 0.5) - 0.043)) * gold; c = mix(c, vec3(1.0, 0.7, 0.2) * (1.0 - rib * 0.45), gold); c = mix(c, uG * (0.25 + 0.9 * smoothstep(0.045, 0.0, length(gp - vec2(-0.012, -0.01)))), gem);
          float cv = edge > 0.5 ? (x - 0.8) * 1.5 : (x - 0.43) * 2.4 * step(0.25, x); N = normalize(N + vX * sign(u) * cv * (1.0 - gold) * step(0.1, abs(vL.y)) ); N = normalize(N + cross(vX, N) * sign(vL.y + 0.001) * (fract(z) - 0.5) * 9.0 * gold); /* 箍是鼓的 */ GfxS s; s.c = c; s.n = N; s.g = normalize(vN); s.rough = mix(rough, 0.2, gold); s.metal = 0.04; s.sss = 0.0; s.coat = mix(0.12, 0.5, edge); s.rim = 0.35; vec4 L = gfxLight(s, vW); vec3 V = normalize(cameraPosition - vW), o = L.rgb;
          vec3 R = reflect(-V, N); float ev = gfxLum(gfxEnv(R, 0.1)) / max(gfxLum(uSkySide) * 1.6 + 0.25, 0.1), bd = smoothstep(-0.3, 0.9, R.y + R.x * 0.35 + (n.r - 0.5) * 1.1 + (h.r - 0.5) * 0.35); o *= 1.0 + 0.12 * (bd - 0.5) * (1.0 - gold); // 钢的味道全在明暗反差：照着天的亮，照着地的暗
          float sk = smoothstep(0.35, 0.95, dot(R, uSunDir)); o += uE * uSunCol * sk * sk * 0.3 * (1.0 - ful * 0.7) + c * (0.05 + 0.13 * edge); /* 刃自己带一点亮，什么天色都看得见 */
          o *= 1.0 - 0.1 * ful * smoothstep(0.25, 0.1, abs(x - 0.25)) * 0.8; float gl = fract(uTime * 0.17) * 3.4 - 0.9, sw = exp(-pow((z / uL + u * 0.06 - gl) * uL * 1.7, 2.0)); o += (uE * 0.5 + uG * 0.2) * sw * (0.16 + 0.45 * edge) * (1.0 - gold * 0.5);
          float br = 0.8 + 0.2 * sin(uTime * 2.4 - z * 2.0); o += uG * br * (ln * 0.95 + halo * 0.2 + gem * 0.55) + uG * edge * 0.045 * uT; /* 纹样往外透的微光，越长越亮 */
          float p = abs(z - uP * uL); vec3 hot = mix(vec3(1.0, 0.89, 0.63), uG, 0.18); o += hot * 0.85 * smoothstep(0.55, 0.0, p) * step(uP, 1.3); o += hot * uNew.y * 0.9 * smoothstep(uNew.x - 0.12, uNew.x + 0.12, z); /* 砍中：一道暖白的光顺着剑跑一趟，只有新长出来那格整段亮一下 */ o = mix(o, o * 0.9 + hot * (0.14 + 0.2 * edge), uW); gl_FragColor = vec4(gfxFog(o, vW), L.a * (1.0 - uW) * (1.0 - ln)); // 闪的时候也留着棱，别糊成一条白
          #include <gfx_out>
        }` });
    this.mesh = new THREE.Mesh(q, this.mat); this.mesh.castShadow = true; this.mesh.frustumCulled = false; const o = new THREE.Mesh(q, outlineMat({ width: 1, bias: 0.3, color: 0x7f86cc })); o.frustumCulled = false; this.body = new THREE.Group(); this.body.scale.setScalar(C); this.body.add(this.mesh, o); this.roll.add(this.body); this.shape(1);
  }
  /** 第 0.3 格起是刃，剑尖在 len+0.42。长短没变就不重算 */
  shape(len) {
    const off = this.off ?? 0, bd = this.bend ?? 0; if (len !== this.len || Math.abs(bd - (this.bd ?? 0)) > 0.004) {
      this.bd = bd; if (this.len && len > this.len + 0.001 && !this.calm) { const q = this.mat.uniforms.uNew.value; if (this.time - (this.grew ?? -9) > 0.05) q.x = this.len + 0.36; q.y = 1; this.grew = this.time; } this.len = len; const K = kit(), L = len + 0.42, wk = (0.118 + len * 0.002) / K.W, tip = Math.min(TIP, (L - Z0) * 0.7), zt = L - tip, p = this.pos.array, n = this.nor.array, s = this.smo.array, u = this.uz.array; let o = 0, R = 0;
      const put = (g, z, sz, band) => { const P = g.attributes.position.array, Q = g.attributes.normal.array, S = g.attributes.aSmooth.array; for (let i = 0; i < P.length; i += 3, o += 3) { const zz = z + P[i + 2] * sz; p[o] = P[i] * wk + (bd ? bd * (zz / L) ** 2 : 0); p[o + 1] = P[i + 1] * wk; p[o + 2] = zz; n[o] = Q[i]; n[o + 1] = Q[i + 1]; n[o + 2] = Q[i + 2]; s[o] = S[i]; s[o + 1] = S[i + 1]; s[o + 2] = S[i + 2]; u[o] = band ? P[i] / K.ring.boundingBox.max.x : K.u(P[i]); u[o + 1] = p[o + 2]; u[o + 2] = band; } };
      put(K.seg, Z0, zt - Z0, 0); put(K.tip, zt, tip / K.tip.boundingBox.max.z, 0); for (let k = 1; k + 0.59 < zt && k <= MAXR; k++, R++) put(K.ring, k + 0.5, 1, 1);
      this.geo.setDrawRange(0, this.nb + R * this.nr); for (const a of [this.pos, this.nor, this.smo, this.uz]) { a.clearUpdateRanges(); a.addUpdateRange(0, o); a.needsUpdate = true; } this.mat.uniforms.uL.value = L; let t = 0; TIER.forEach((q, i) => { if (len >= q[0] - 0.01) t = i; }); if (t !== this.ti || this.dye) { this.dye = false; this.ti = t; this.t = this.form?.tint ? [0, ...this.form.tint] : TIER[t]; const m = this.mat.uniforms, q = this.t; m.uE.value.set(q[1]); m.uF.value.set(q[2]); m.uD.value.set(q[3]); m.uG.value.set(q[4]); m.uT.value = t; }
      this.hilt.scale.setScalar(1 + (len - 1) * 0.03); }
    this.hilt.position.z = this.C * 0.33 + off;
  }
  /** 从剑柄数过去 r 米的地方，剑往旁边弯出去几米 */
  side_(r) { const q = r / (this.C * (this.len + 0.42)); return (this.bd ?? 0) * this.C * q * q; }
  /** 换个样子（见 act/lv/forms.js）。不给就变回来 */
  wear(f = null) { if (f === this.form) return; if (this.cap) { this.roll.remove(this.cap); this.cap.geometry.dispose(); this.cap = null; } this.form = f; this.dye = true; this.ck = 0; this.cf = this.side ?? 1; this.cs = 1; this.heat = null; this.bend = this.bv = 0; this.bt = undefined; if (f?.tip) { this.cap = toonMesh(f.tip()); this.cap.scale.setScalar(0.01); this.roll.add(this.cap); } const l = this.len; this.len = undefined; this.shape(l); }
  update(dt) {
    this.time += dt; if (this.cap) { this.ck = Math.min(1, this.ck + dt * 3.4); const k = ease.outBack(this.ck) * (this.cs ?? 1) * (this.form.big ?? 1); this.cf += ((this.side ?? 1) - this.cf) * Math.min(1, dt * 22); this.cap.scale.set(k * (this.form.flip ? -this.cf : 1), k, k); const L = this.C * (this.len + 0.42), z = L - (this.form.inset ?? 0) * Math.min(1, k); this.cap.position.set(this.side_(z), 0, z); this.cap.rotation.y = Math.atan(2 * (this.bd ?? 0) * this.C * z / (L * L)); }
    // 弯：镰刀朝着挥的那边弯；舌头是软的，甩起来尖上慢半拍
    const F = this.form; if (F?.bend || F?.feel?.whip || this.bend) { const want = F?.bend ? F.bend * (this.side ?? 1) * (this.cs ?? 1) : this.bt ?? 0; if (F?.bend) this.bend += (want - this.bend) * Math.min(1, dt * 16); else { this.bv = (this.bv ?? 0) + ((want - this.bend) * 240 - (this.bv ?? 0) * 11) * dt; this.bend += this.bv * dt; if (!F && Math.abs(this.bend) < 0.01) this.bend = 0; } }
    // 烤红的剑：颜色往火红里掺，凉了再掺回来
    const h = this.heat; if (h) { const u = this.mat.uniforms, t = this.t; ['uE', 'uF', 'uD', 'uG'].forEach((n, i) => u[n].value.set(t[i + 1]).lerp(HC.set(h.c[i]), h.k)); u.uW.value = 0; }
    this.flash = Math.max(0, this.flash - dt * 6); this.pulse += dt * 5.4; this.mat.uniforms.uW.value = this.flash * 0.5; const nw = this.mat.uniforms.uNew.value; nw.y = Math.max(0, nw.y - dt * 4); this.mat.uniforms.uP.value = this.pulse; const a = this.group.rotation.y, p = this.group.position; for (const h of this.hands) h.rotation.y = a;
    const k = Math.max(this.flash * 0.28, this.ti > 1 ? 0.05 * this.ti : 0); if (k > 0.02) { const r = this.len * this.C * 0.6; lamps.push({ x: p.x + Math.sin(a) * r, y: p.y + 0.5, z: p.z + Math.cos(a) * r, color: this.flash > 0.02 ? 0xffe6b0 : this.t[4], r: 3 + this.len * (this.flash > 0.02 ? 1 : 0.35), k }); }
  }
}
