// 特效：粒子、冲击环、预警圈、飘字、斩击弧光。
import * as THREE from 'three';
import { TAU, clamp, rand, pick, ease } from '../core/util.js';

const MAXP = 2600;
export const SH = { dot: 0, star: 1, shard: 2, ring: 3, puff: 4, leaf: 5, streak: 6, glow: 7 };
const col = new THREE.Color();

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
      transparent: true, depthWrite: false, side: THREE.DoubleSide, // 拉长火花的面朝向不定
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
      vertexShader: /* glsl */`
        attribute vec4 iPos, iCol, iMisc; attribute vec3 iVel;
        varying vec2 vUv; varying vec4 vCol; varying float vShape, vT;
        void main() {
          vUv = position.xy; vCol = iCol; vShape = iMisc.x; vT = iMisc.z;
          vec4 mv = viewMatrix * vec4(iPos.xyz, 1.0);
          vec2 p = position.xy;
          if (vShape > 5.5 && vShape < 6.5) {
            vec3 vv = mat3(viewMatrix) * iVel; float l = length(vv.xy);
            vec2 d = l > 0.001 ? vv.xy / l : vec2(0.0, 1.0);
            p = d * p.y * (1.0 + iMisc.w * l) + vec2(-d.y, d.x) * p.x * 0.32;
          } else { float c = cos(iMisc.y), s = sin(iMisc.y); p = mat2(c, s, -s, c) * p; }
          mv.xy += p * iPos.w;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */`
        varying vec2 vUv; varying vec4 vCol; varying float vShape, vT;
        void main() {
          vec2 p = vUv; float r = length(p); float a = 0.0; vec3 c = vCol.rgb; float add = 0.0;
          if (vShape < 0.5) { a = step(r, 0.95); c = mix(c, vec3(1.0), step(length(p - vec2(-0.3, 0.35)), 0.25) * 0.8); }
          else if (vShape < 1.5) { a = step(pow(abs(p.x), 0.55) + pow(abs(p.y), 0.55), 0.98); c = mix(c, vec3(1.0), step(r, 0.35)); add = 0.4; }
          else if (vShape < 2.5) { a = step(abs(p.x) * 1.7 + p.y * 0.8, 0.75) * step(-0.8, p.y); }
          else if (vShape < 3.5) { float w = mix(0.45, 0.04, vT); a = step(r, 0.97) * step(0.97 - w, r); }
          else if (vShape < 4.5) { float k = smoothstep(0.35, 1.0, vT); a = step(r, 0.96) * step(k * 1.9, length(p - vec2(0.75, 0.75))); c = mix(c * 0.86, c, step(-0.15, p.y + p.x * 0.4)); }
          else if (vShape < 5.5) { a = step(p.x * p.x * 5.0 + p.y * p.y * 1.1, 0.95); c *= 0.9 + 0.2 * step(0.0, p.x); }
          else if (vShape < 6.5) { a = step(abs(p.x) + abs(p.y) * 0.98, 0.98); c = mix(c, vec3(1.0), step(abs(p.x) * 2.4 + abs(p.y), 0.8)); add = 0.5; }
          else { a = pow(max(0.0, 1.0 - r), 2.0); add = 1.0; }
          a *= vCol.a;
          if (a < 0.004) discard;
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - add));
        }`,
    });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 20; this.mesh.layers.enable(1);
    scene.add(this.mesh);
    this.p = [];
  }
  add(o) {
    if (this.p.length >= MAXP) { this.ri = ((this.ri ?? 0) + 1) % MAXP; this.p[this.ri] = o; return; } // 满了就顶掉旧的，新火花不能丢
    this.p.push(o);
  }
  update(dt) {
    const P = this.p; let n = 0;
    const a = this.aPos.array, c = this.aCol.array, m = this.aMisc.array, v = this.aVel.array;
    for (let i = 0; i < P.length; i++) {
      const q = P[i];
      q.t += dt;
      if (q.t >= q.life) continue;
      if (q.t < 0) { P[n++] = q; a[(n - 1) * 4 + 3] = 0; continue; }
      const dr = Math.exp(-q.drag * dt);
      q.vx *= dr; q.vz *= dr; q.vy = q.vy * dr - q.g * dt;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      if (q.y < 0.05 && q.g > 0) { q.y = 0.05; q.vy *= -0.4; q.vx *= 0.6; q.vz *= 0.6; }
      q.rot += q.spin * dt;
      const t = q.t / q.life;
      const size = q.grow ? q.size * (0.35 + 0.65 * ease.outCubic(t)) : q.size * (t < 0.15 ? 0.6 + t / 0.15 * 0.4 : 1 - ((t - 0.15) / 0.85) ** 2);
      const i4 = n * 4, i3 = n * 3;
      a[i4] = q.x; a[i4 + 1] = q.y; a[i4 + 2] = q.z; a[i4 + 3] = size;
      c[i4] = q.r; c[i4 + 1] = q.gg; c[i4 + 2] = q.b; c[i4 + 3] = q.fade ? q.a * (1 - t) : q.a;
      m[i4] = q.shape; m[i4 + 1] = q.rot; m[i4 + 2] = t; m[i4 + 3] = q.stretch;
      v[i3] = q.vx; v[i3 + 1] = q.vy; v[i3 + 2] = q.vz;
      P[n++] = q;
    }
    P.length = n;
    this.geo.instanceCount = n;
    this.mesh.visible = n > 0;
    for (const at of [this.aPos, this.aCol, this.aMisc, this.aVel]) { at.clearUpdateRanges(); at.addUpdateRange(0, n * at.itemSize); at.needsUpdate = true; }
  }
}

/** 贴地图形（冲击环 / 预警）。一个材质一个实例，对象池复用。 */
class Decals {
  constructor(scene) { this.scene = scene; this.pool = []; this.live = []; this.geo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2); }
  get() {
    let res = this.pool.pop();
    if (!res) {
      const m = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
        uniforms: { uC: { value: new THREE.Color() }, uT: { value: 0 }, uK: { value: 0 }, uP: { value: new THREE.Vector4() }, uA: { value: 1 }, uS: { value: new THREE.Vector2(1, 1) } },
        vertexShader: 'varying vec2 vP; uniform vec2 uS; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: /* glsl */`
          varying vec2 vP; uniform vec3 uC; uniform float uT, uK, uA; uniform vec4 uP; uniform vec2 uS;
          void main() {
            float r = length(vP), a = 0.0; vec3 c = uC;
            if (uK < 0.5) { // 冲击环
              float w = uP.x * (1.0 - uT); a = step(r, 0.98) * step(0.98 - w, r); c = mix(c, vec3(1.0), step(0.98 - w * 0.35, r));
            } else if (uK < 3.5) { // 预警：1 圆、2 扇形（uP.x 半角）、3 直线（+z）。墨线 + 白线双描边，里头几乎不透
              float dm = uK < 1.5 ? (1.0 - r) * uS.x : uK < 2.5 ? min((1.0 - r) * uS.x, (uP.x - abs(atan(vP.x, vP.y))) * r * uS.x) : min((1.0 - abs(vP.x)) * uS.x, (1.0 - abs(vP.y)) * uS.y);
              float px = fwidth(length(vP * uS)), hs = min(uS.x, uK < 2.5 ? uS.x : uS.y);
              float ink = min(max(0.12, px * 2.0), hs * 0.2), ln = ink + min(max(0.2, px * 3.0), hs * 0.25);
              if (dm < 0.0) discard;
              float prog = uK < 2.5 ? step(r, uT) : step(vP.y * 0.5 + 0.5, uT);
              if (dm < ink) { c = vec3(0.012, 0.004, 0.03); a = 0.95; } else if (dm < ln) { c = mix(uC, vec3(1.0), 0.82); a = 1.0; } else { c = uC * mix(vec3(0.66, 0.2, 0.4), vec3(1.0), prog); a = mix(0.86, 0.95, prog); } // 底下是绿草、蓝冰、棕地还是自己的招，从头一帧起都得是红的
            } else { // 实心圆斑
              a = step(r, 1.0) * 0.6;
            }
            a *= uA; if (a < 0.01) discard;
            gl_FragColor = vec4(c, clamp(a, 0.0, 1.0));
            #include <colorspace_fragment>
          }`,
      });
      const mesh = new THREE.Mesh(this.geo, m);
      mesh.renderOrder = 5;
      res = { mesh, u: m.uniforms };
    }
    // 句柄每次新建：旧句柄的 cancelled 不会误伤已被复用的贴花
    const d = { mesh: res.mesh, u: res.u };
    this.scene.add(d.mesh);
    this.live.push(d);
    d.t = 0; d.cancelled = false; d.follow = null; d.onDone = null; d.u.uA.value = 1;
    return d;
  }
  update(dt) {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const d = this.live[i];
      d.t += dt;
      const t = d.t / d.life;
      if (t >= 1 || d.cancelled) {
        this.live.splice(i, 1); this.scene.remove(d.mesh); this.pool.push(d);
        if (!d.cancelled) d.onDone?.();
        continue;
      }
      if (d.follow) { d.mesh.position.x = d.follow.x; d.mesh.position.z = d.follow.z; }
      if (d.kind === 'ring') { const k = ease.outCubic(t); d.mesh.scale.set(d.r * k + 0.01, 1, d.r * k + 0.01); d.u.uT.value = t; }
      else if (d.kind === 'spot') { d.u.uA.value = d.alpha * (1 - t); }
      else d.u.uT.value = t;
    }
  }
  clear() { for (const d of this.live) { this.scene.remove(d.mesh); this.pool.push(d); } this.live.length = 0; }
}

/** 弧光拖尾：记录 (角度, 内径, 外径, 高度倾斜) 采样，构建扇形带 */
export class ArcTrail {
  constructor(scene, { life = 0.2, max = 90 } = {}) {
    this.life = life; this.max = max; this.s = [];
    const g = this.geo = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(max * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.dat = new THREE.BufferAttribute(new Float32Array(max * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage); // 年龄, 径向, 沿程
    g.setAttribute('position', this.pos); g.setAttribute('aD', this.dat);
    const idx = [];
    for (let i = 0; i < max - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uC: { value: new THREE.Color(0xffffff) }, uC2: { value: new THREE.Color(0x66ccff) }, uTip: { value: 0.8 }, uA: { value: 1 } },
      vertexShader: 'attribute vec3 aD; varying vec3 vD; void main(){ vD = aD; gl_Position = projectionMatrix * viewMatrix * vec4(position,1.0); }',
      fragmentShader: /* glsl */`
        varying vec3 vD; uniform vec3 uC, uC2; uniform float uTip, uA;
        float h(float x){ return fract(sin(x * 91.7) * 437.5); }
        void main() {
          float age = vD.x, r = vD.y;
          // 径向条纹随年龄被"撕开"，做出笔刷飞白
          float s = floor(r * 26.0); float k = h(s);
          float lim = age * 1.15 + (1.0 - r) * 0.55;
          float a = step(lim, 0.55 + k * 0.5);
          float tip = step(uTip, r);
          vec3 c = mix(uC2, uC, clamp(step(age, 0.24) * 0.5 + tip * 0.65, 0.0, 1.0));
          c = mix(c, vec3(1.0), step(age, 0.05) * 0.5);
          float al = a * (0.3 + 0.45 * smoothstep(0.1, 0.95, r)) * (1.0 - age * 0.55) * uA;
          if (al < 0.01) discard;
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb * al, al * 0.95);
        }`,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 12; this.mesh.visible = false; this.mesh.layers.enable(1);
    scene.add(this.mesh);
    this.scene = scene;
  }
  /** x0..z1: 内端与外端的世界坐标；brk=true 表示与前一采样断开 */
  add(x0, y0, z0, x1, y1, z1, brk = false) {
    if (brk) this.s.length = 0;
    this.s.unshift([x0, y0, z0, x1, y1, z1, 0]);
    if (this.s.length > this.max) this.s.length = this.max;
  }
  update(dt) {
    const S = this.s;
    for (const s of S) s[6] += dt;
    while (S.length && S[S.length - 1][6] > this.life) S.pop();
    const n = S.length;
    this.mesh.visible = n > 1;
    if (n < 2) return;
    const p = this.pos.array, d = this.dat.array;
    for (let i = 0; i < n; i++) {
      const s = S[i], o = i * 6, age = s[6] / this.life;
      p.set(s.slice(0, 6), o);
      d[o] = age; d[o + 1] = 0; d[o + 2] = i / n; d[o + 3] = age; d[o + 4] = 1; d[o + 5] = i / n;
    }
    this.geo.setDrawRange(0, (n - 1) * 6);
    this.pos.needsUpdate = this.dat.needsUpdate = true;
  }
  clear() { this.s.length = 0; this.mesh.visible = false; }
  dispose() { this.scene.remove(this.mesh); this.geo.dispose(); this.mat.dispose(); }
}

/** 飘字：画在覆盖层 2D 画布上 */
/** 上万的伤害写成 1.2万 */
const big = (n) => (n < 10000 ? String(Math.round(n)) : `${(n / 10000).toFixed(n < 1e5 ? 1 : 0)}万`);
class Texts {
  constructor(G) { this.G = G; this.cv = document.getElementById('overlay'); this.cx = this.cv.getContext('2d'); this.list = []; }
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
    this.list.push({ raw: str, key: o.key ?? str, num, on: o.on, n: 1, age: 0, oy, x, y, z, str, t: 0, life: o.life ?? 0.7, size: o.size ?? 22, color: o.color ?? '#fff', stroke: o.stroke ?? '#1d1238', vy: o.vy ?? 2.4, jx: rand(-0.4, 0.4), pop: o.pop ?? 1.6, rot: o.rot ?? rand(-0.12, 0.12) });
  }
  draw(dt) {
    const { cv, cx, G } = this, dpr = Math.min(devicePixelRatio || 1, 2) * Math.max(0.6, G.view.quality);
    const w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    cx.setTransform(1, 0, 0, 1, 0, 0);
    cx.clearRect(0, 0, w, h);
    cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.lineJoin = 'round';
    const o = {}, ks = clamp((G.ui?.u ?? 16) / 16, 0.9, 1.6);
    for (let i = this.list.length - 1; i >= 0; i--) {
      const t = this.list[i];
      t.t += dt; t.age += dt;
      const k = t.t / t.life;
      if (k >= 1) { this.list.splice(i, 1); continue; }
      G.view.toScreen(t.x + t.jx * k, t.y + t.vy * ease.outCubic(k), t.z, o);
      if (o.behind) continue;
      const s = k < 0.18 ? 0.4 + (t.pop - 0.4) * (k / 0.18) : k < 0.34 ? t.pop - (t.pop - 1) * ((k - 0.18) / 0.16) : 1;
      cx.setTransform(dpr * s * ks, 0, 0, dpr * s * ks, o.x * dpr, (o.y - t.oy * ks) * dpr);
      cx.rotate(t.rot);
      cx.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
      cx.font = `${t.size}px PopHei, "PingFang SC", "Microsoft YaHei", sans-serif`;
      cx.lineWidth = t.size * 0.24; cx.strokeStyle = t.stroke; cx.strokeText(t.str, 0, 0);
      cx.fillStyle = t.color; cx.fillText(t.str, 0, 0);
    }
    cx.globalAlpha = 1;
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.G.ui?.drawOverlay?.(cx);
  }
}

export class FX {
  constructor(G) {
    this.G = G;
    this.parts = new Particles(G.view.scene);
    this.decals = new Decals(G.view.scene);
    this.texts = new Texts(G);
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
      col.set(o.colors ? pick(o.colors) : o.color ?? 0xffffff);
      this.parts.add({
        x: x + Math.sin(a) * rr, y: y + rand(-0.1, 0.1), z: z + Math.cos(a) * rr,
        vx: Math.sin(a) * sp, vz: Math.cos(a) * sp, vy: rand(...(o.up ?? [1, 5])),
        g: o.g ?? 14, drag: o.drag ?? 1.5, size: rand(...(o.size ?? [0.1, 0.24])) * vs, life: rand(...(o.life ?? [0.35, 0.7])), t: -(o.delay ?? 0),
        r: col.r, gg: col.g, b: col.b, a: o.a ?? 1, shape: o.shape ?? 0, rot: rand(TAU), spin: rand(-8, 8), grow: o.grow, fade: o.fade, stretch: o.stretch ?? 0.08,
      });
    }
  }
  sizeK() { return clamp(this.G.view.dist / 26, 0.9, 2.2); }

  // —— 常用预设 ——
  pop(x, y, z, color, k = 1) {
    this.burst(x, y, z, { n: 7 * k, color, speed: [3, 9], up: [2, 7], size: [0.12, 0.3], shape: SH.dot });
    this.burst(x, y, z, { n: 1, color: 0xffffff, speed: [0, 0], up: [0, 0], g: 0, size: [0.9 * k, 1.1 * k], life: [0.2, 0.26], shape: SH.ring, grow: true });
  }
  spark(x, y, z, ang, color = 0xffe27a, n = 6) { this.burst(x, y, z, { n, color, ang, spread: 0.7, speed: [8, 18], up: [1, 6], size: [0.14, 0.28], life: [0.12, 0.3], shape: SH.streak, g: 10, drag: 3 }); }
  dust(x, y, z, n = 6, r = 0.4, color = 0xf4ecd8) { this.burst(x, y, z, { n, color, r, speed: [1, 3 + r], up: [0.4, 2], size: [0.25, 0.6], life: [0.35, 0.75], shape: SH.puff, g: -0.5, drag: 3, grow: true }); }
  puff(x, y, z, n, color, size) { this.burst(x, y, z, { n, color, r: size, speed: [0.5, 2], up: [0.5, 2], size: [size * 0.5, size], life: [0.25, 0.45], shape: SH.puff, g: 0, drag: 2, grow: true }); }
  leaves(x, y, z, n, colors) { this.burst(x, y, z, { n, colors, speed: [1, 5], up: [2, 6], size: [0.1, 0.2], life: [0.5, 1.1], shape: SH.leaf, g: 6, drag: 2.5 }); }
  stars(x, y, z, n, color = 0xffe066) { this.burst(x, y, z, { n, color, speed: [2, 7], up: [2, 8], size: [0.22, 0.5], life: [0.4, 0.8], shape: SH.star, g: 6, drag: 2 }); }

  /** 扩散冲击环。同屏最多 14 个，再多就把最老的收掉：每个环一次 draw call，叠多了也看不清敌方的红圈 */
  ring(x, z, r, { color = 0xffffff, life = 0.35, width = 0.4, y = 0.08 } = {}) {
    const L = this.decals.live; let n = 0, old = null; for (const q of L) if (q.kind === 'ring' && !q.cancelled) { n++; old ??= q; } if (n >= 14) old.cancelled = true;
    const d = this.decals.get(); d.mesh.renderOrder = 5;
    d.kind = 'ring'; d.r = r; d.life = life; d.u.uK.value = 0; d.u.uC.value.set(color); d.u.uP.value.x = width; d.u.uT.value = 0;
    d.mesh.position.set(x, y, z); d.mesh.rotation.y = 0; d.mesh.scale.set(0.01, 1, 0.01);
    return d;
  }
  /** 地面实心色斑（渐隐） */
  spot(x, z, r, { color = 0xffffff, life = 0.6, alpha = 1 } = {}) {
    const d = this.decals.get(); d.mesh.renderOrder = 5;
    d.kind = 'spot'; d.life = life; d.alpha = alpha; d.u.uK.value = 4; d.u.uC.value.set(color);
    d.mesh.position.set(x, 0.05, z); d.mesh.rotation.y = 0; d.mesh.scale.set(r, 1, r);
    return d;
  }
  /** 攻击预警。kind: circle(r) / sector(r, ang, half) / line(len, ang, half=半宽)。填满即触发 onDone；返回句柄可 .cancelled = true */
  warn(kind, x, z, o) {
    const d = this.decals.get(); d.mesh.renderOrder = 14; // 盖在自己的剑弧之上
    d.kind = kind; d.life = (o.life ?? 0.8) * (this.G.enemies?.acting ? this.G.stage.def.wind ?? 1 : 1); d.onDone = o.onDone; d.follow = o.follow ?? null;
    d.u.uC.value.set(o.color ?? 0xff3355); d.u.uT.value = 0;
    d.mesh.rotation.y = o.ang ?? 0;
    if (kind === 'circle') { d.u.uK.value = 1; d.u.uS.value.set(o.r, o.r); d.mesh.position.set(x, 0.06, z); d.mesh.scale.set(o.r, 1, o.r); }
    else if (kind === 'sector') { d.u.uK.value = 2; d.u.uP.value.x = o.half ?? 0.6; d.u.uS.value.set(o.r, o.r); d.mesh.position.set(x, 0.06, z); d.mesh.scale.set(o.r, 1, o.r); }
    else { d.u.uK.value = 3; d.u.uS.value.set(o.half, o.len / 2); const a = o.ang ?? 0; d.mesh.position.set(x + Math.sin(a) * o.len / 2, 0.06, z + Math.cos(a) * o.len / 2); d.mesh.scale.set(o.half, 1, o.len / 2); }
    return d;
  }
  text(x, y, z, str, o) { this.texts.add(x, y, z, str, o); }

  update(dt) { this.parts.update(dt); this.decals.update(dt); }
  clear() { this.parts.p.length = 0; this.decals.clear(); this.texts.list.length = 0; }
}
