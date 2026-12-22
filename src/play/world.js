// 世界：浮岛地形、草地、可斩物、碰撞与查询。关卡内容来自 content/stages/*.js 的 build(w, rng)。
import * as THREE from 'three';
import { PROPS } from '../content/props.js';
import { SliceBatch } from '../render/batch.js';
import { gradientMap, outlineMat, shared } from '../render/toon.js';
import { RNG, TAU, angOf, clamp, dist2, rand } from '../core/util.js';

const CELL = 4, M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), S = new THREE.Vector3();
const key = (x, z) => ((Math.floor(x / CELL) + 512) << 10) | (Math.floor(z / CELL) + 512);

export class World {
  constructor(G) {
    this.G = G; this.group = new THREE.Group(); G.view.scene.add(this.group);
    this.props = []; this.grid = new Map(); this.statics = new Map(); this.grass = null; this.R = 60; this.wob = []; this.tick = [];
  }

  clear() {
    for (const b of this.statics.values()) b.dispose();
    this.statics.clear(); this.props.length = 0; this.grid.clear(); this.tick.length = 0; this.grass = null;
    this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material?.dispose) o.material.dispose(); });
    this.group.clear();
  }

  load(def) {
    this.clear();
    this.def = def;
    const rng = this.rng = new RNG(def.seed ?? 7);
    this.R = def.radius ?? 56;
    this.wob = [[2, 0.05, rng.range(0, TAU)], [3, 0.045, rng.range(0, TAU)], [5, 0.025, rng.range(0, TAU)]];
    this.buildIsland(def.ground);
    def.build(this, rng);
    if (def.grass) this.buildGrass(def.grass, rng);
    this.landmarks = this.props.filter((p) => p.def.landmark);
  }

  /** 岛屿边缘半径（带起伏） */
  edge(a) { let k = 1; for (const [n, w, p] of this.wob) k += Math.sin(a * n + p) * w; return this.R * k; }
  outside(x, z, pad = 0) { return Math.hypot(x, z) > this.edge(angOf(x, z)) - pad; }
  clampIn(o, pad = 1) {
    const d = Math.hypot(o.x, o.z); if (d < this.R * 0.8) return false;
    const e = this.edge(angOf(o.x, o.z)) - pad; if (d <= e) return false;
    o.x *= e / d; o.z *= e / d; return true;
  }
  /** 主角周围随机点；尽量在 [r0, r1] 环内且不出岛 */
  randomNear(x, z, r0, r1, tries = 14) {
    let bx = 0, bz = 0;
    for (let i = 0; i < tries; i++) { const a = rand(TAU), r = rand(r0, r1); bx = x + Math.sin(a) * r; bz = z + Math.cos(a) * r; if (!this.outside(bx, bz, 2.5) && !this.blocked(bx, bz, 0.8)) return { x: bx, z: bz }; }
    const o = { x: bx, z: bz }; this.clampIn(o, 3); return o;
  }
  blocked(x, z, r) { for (const p of this.near(x, z, r + 3)) if (p.alive && p.def.solid && dist2(x, z, p.x, p.z) < (p.r + r) ** 2) return true; return false; }

  /** ground: { top, top2, top3(斑块), side, side2, edge } */
  buildIsland(g) {
    const seg = 120, top = [], pts = [];
    for (let i = 0; i <= seg; i++) { const a = (i / seg) * TAU, r = this.edge(a) + 1.2; pts.push([Math.sin(a) * r, Math.cos(a) * r]); }
    // 顶面：三角扇 + 同心细分，保证阴影与雾正常
    const rings = 6, pos = [], idx = [];
    pos.push(0, 0, 0);
    for (let k = 1; k <= rings; k++) for (let i = 0; i < seg; i++) pos.push(pts[i][0] * k / rings, 0, pts[i][1] * k / rings);
    for (let i = 0; i < seg; i++) idx.push(0, 1 + i, 1 + (i + 1) % seg);
    for (let k = 1; k < rings; k++) for (let i = 0; i < seg; i++) { const a = 1 + (k - 1) * seg + i, b = 1 + (k - 1) * seg + (i + 1) % seg, c = a + seg, d = b + seg; idx.push(a, c, b, b, c, d); }
    top.push(...pos);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(top, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    const mat = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap });
    const c = (h) => ({ value: new THREE.Color(h) });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uA: c(g.top), uB: c(g.top2), uC: c(g.top3 ?? g.top2), uE: c(g.edge ?? g.top2), uR: { value: this.R } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position.xz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec2 vW; uniform vec3 uA, uB, uC, uE; uniform float uR;
        float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
        { vec2 q = mat2(0.8, -0.6, 0.6, 0.8) * vW + 3.2 * vec2(sin(vW.y * 0.21 + vW.x * 0.07), cos(vW.x * 0.19 - vW.y * 0.05)) + 1.1 * vec2(sin(vW.y * 0.63), cos(vW.x * 0.57));
          float n = vn(q * 0.075) * 0.68 + vn(q * 0.19 + 7.0) * 0.32;
          vec3 g = uA; g = mix(g, uB, step(0.54, n)); g = mix(g, uC, step(0.74, n));
          float d = vn(vW * 1.7) * 0.5 + vn(vW * 4.1) * 0.5; g = mix(g, uB, step(0.72, d) * 0.55);
          diffuseColor.rgb = g; }`);
    };
    mat.customProgramCacheKey = () => 'island';
    const mesh = new THREE.Mesh(geo, mat); mesh.receiveShadow = true;
    this.group.add(mesh);
    // 崖壁：上宽下尖
    const lay = [[1.0, 0, g.edge ?? g.top2], [1.012, -0.7, g.edge ?? g.top2], [1.0, -0.75, g.side], [0.95, -5, g.side], [0.8, -11, g.side2 ?? g.side], [0.45, -24, g.side2 ?? g.side], [0.05, -36, g.side2 ?? g.side]];
    const sp = [], sc = [], si = [], col = new THREE.Color();
    lay.forEach(([k, y, h], li) => { for (let i = 0; i <= seg; i++) { const j = li > 2 ? 1 + 0.05 * Math.sin(i * 1.7 + li * 2) + 0.04 * Math.sin(i * 0.61 + li) : 1; sp.push(pts[i][0] * k * j, y + (li > 3 ? Math.sin(i * 0.9) * 1.6 : 0), pts[i][1] * k * j); col.set(h); sc.push(col.r, col.g, col.b); } });
    for (let l = 0; l < lay.length - 1; l++) for (let i = 0; i < seg; i++) { const a = l * (seg + 1) + i, b = a + 1, c2 = a + seg + 1, d = c2 + 1; si.push(a, c2, b, b, c2, d); }
    let sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sg.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3)); sg.setIndex(si); sg = sg.toNonIndexed(); sg.computeVertexNormals();
    this.group.add(new THREE.Mesh(sg, new THREE.MeshToonMaterial({ vertexColors: true, gradientMap })));
  }

  // ———————————— 可斩物 ————————————
  addProp(id, x, z, { rot = this.rng.range(0, TAU), scale = this.rng.range(0.88, 1.15) } = {}) {
    const def = PROPS[id]; if (!def) throw new Error(`未知道具: ${id}`);
    const a = this.G.arch.get(def.arch);
    let b = this.statics.get(def.arch);
    if (!b) this.statics.set(def.arch, (b = new SliceBatch(this.group, a.geo, { ...a.opts, max: def.max ?? 420 })));
    const m = new THREE.Matrix4().compose(P.set(x, 0, z), Q.setFromAxisAngle(UP, rot), S.setScalar(scale));
    const p = { id, def, arch: a, x, z, r: def.r * scale, h: a.h * scale, m, batch: b, i: b.add(m), alive: true, flash: 0, scale };
    if (p.i < 0) return null;
    this.props.push(p);
    // 大物体登记到覆盖的所有格子
    const R = p.r; for (let gx = Math.floor((x - R) / CELL); gx <= Math.floor((x + R) / CELL); gx++) for (let gz = Math.floor((z - R) / CELL); gz <= Math.floor((z + R) / CELL); gz++) { const k = ((gx + 512) << 10) | (gz + 512); let c = this.grid.get(k); if (!c) this.grid.set(k, (c = [])); c.push(p); }
    return p;
  }
  /** 随机散布，避开已有物体。o: { r0, r1, pad, clump(每簇数量), spread } */
  scatter(id, n, o = {}) {
    const rng = this.rng, def = PROPS[id];
    for (let i = 0; i < n; i++) {
      let cx = 0, cz = 0;
      for (let t = 0; t < 12; t++) {
        const a = rng.range(0, TAU), r = Math.sqrt(rng.range(((o.r0 ?? 7) / this.R) ** 2, (o.r1 ?? 0.94) ** 2)) * this.edge(a);
        cx = Math.sin(a) * r; cz = Math.cos(a) * r;
        if (!this.taken(cx, cz, def.r + (o.pad ?? 0.5))) break; else cx = NaN;
      }
      if (Number.isNaN(cx)) continue;
      this.addProp(id, cx, cz, o);
      for (let k = 1; k < (o.clump ?? 1); k++) { const a = rng.range(0, TAU), r = rng.range(1, o.spread ?? 4), x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r; if (!this.outside(x, z, 2) && !this.taken(x, z, def.r + 0.2)) this.addProp(id, x, z, o); }
    }
  }
  taken(x, z, r) { for (const p of this.near(x, z, r + 3)) if (dist2(x, z, p.x, p.z) < (p.r + r) ** 2) return true; return false; }
  near(x, z, r) {
    const out = this._near ??= new Set(); out.clear();
    for (let gx = Math.floor((x - r) / CELL); gx <= Math.floor((x + r) / CELL); gx++) for (let gz = Math.floor((z - r) / CELL); gz <= Math.floor((z + r) / CELL); gz++) { const c = this.grid.get(((gx + 512) << 10) | (gz + 512)); if (c) for (const p of c) if (p.alive) out.add(p); }
    return out;
  }

  /** 剑扫过的可斩物与草。test(obj, r) >= 0 表示命中 */
  arc(x, z, outer, test, hits, o) {
    const G = this.G;
    for (const p of this.near(x, z, outer + 2)) {
      if (hits.has(p)) continue;
      const d = test(p, p.r);
      if (d < 0) continue;
      hits.add(p);
      const ang = o.ang ?? angOf(p.x - x, p.z - z);
      const tier = o.kind === 'ult' ? G.sword.tier + 2 : G.sword.tier;
      if (tier < p.def.tier) { p.flash = 0.7; G.combat.clang(p, p.def.tier, ang); continue; }
      this.cutProp(p, o.kind === 'thrust' ? ang : ang + (o.sign ?? 1) * Math.PI / 2, o);
    }
    this.grass?.cut(x, z, outer, test);
  }

  cutProp(p, dir, o = {}) {
    const G = this.G, def = p.def;
    p.alive = false; p.batch.hide(p.i);
    const vertical = o.kind === 'thrust';
    const y = clamp(p.h * rand(0.22, 0.42), 0.35, 2.4 + p.h * 0.12);
    const n = vertical ? { x: Math.cos(dir), y: 0.2, z: -Math.sin(dir) } : { x: -Math.sin(dir) * 0.35 + rand(-0.2, 0.2), y: 1, z: -Math.cos(dir) * 0.35 + rand(-0.2, 0.2) };
    const big = !!def.big, parts = G.debris.cut(p.arch, p.m, { x: p.x, y: vertical ? p.h * 0.5 : y, z: p.z }, n, {
      dir, power: big ? 0.9 : 1, life: big ? 2.1 : 1, big, keepBase: !vertical,
      onLand: big ? (d) => G.combat.blast(d.pos.x, d.pos.z, Math.max(1.6, d.size * 0.6), G.stats.dmg * (1.5 + def.tier), { knock: 1.6 }) : undefined,
    });
    for (const d of parts) if (d.still) d.life = 5;
    const H = p.h * 0.5;
    if (def.fx === 'leaf') G.fx.leaves(p.x, H, p.z, big ? 16 : 8, [0x7be35a, 0x3fae4a, 0xc9ff7a]);
    else if (def.fx === 'stone') { G.fx.burst(p.x, H, p.z, { n: 12, colors: [0xdfe6f7, 0x9aa6c4], r: p.r, speed: [2, 8], up: [2, 7], size: [0.14, 0.34], shape: 2, g: 18 }); G.fx.dust(p.x, 0.4, p.z, 6, p.r); }
    else if (def.fx === 'wood') G.fx.burst(p.x, H, p.z, { n: 10, colors: [0xffd9a0, 0xb06a3a], r: p.r, speed: [2, 8], up: [2, 7], size: [0.12, 0.3], shape: 2, g: 18 });
    else if (def.fx) G.fx.burst(p.x, H, p.z, { n: 14, color: def.fx, r: p.r, speed: [2, 8], up: [2, 7], size: [0.14, 0.32], shape: 2, g: 16 });
    if (!o.quiet) G.audio.play(def.fx === 'stone' ? 'cutstone' : big ? 'cutwood' : 'cutsoft', { x: p.x, big: def.tier });
    if (!o.quiet) G.view.shake(0.03 + def.tier * 0.05);
    if (big && !o.quiet) G.time.hitstop(0.02 + def.tier * 0.012);
    G.sword.grow(def.grow ?? 0.03); G.sword.addUlt(0.004 * (1 + def.tier));
    G.pickups.drop(p.x, p.z, { xp: def.xp ?? 0, coin: def.coin && (big || Math.random() < 0.4) ? def.coin * (G.stage?.def.coinMul ?? 1) : 0, heart: def.heart ?? (Math.random() < 0.012 * (1 + def.tier) ? 1 : 0) });
    G.run.cuts++;
    if (def.landmark) { G.run.landmarks++; G.time.slow(0.3, 0.35); G.view.zoomPunch(0.12); G.bus.emit('landmark', p); }
    def.onCut?.(p, G);
    G.bus.emit('cut', p);
  }

  /** 推出实体。返回是否发生碰撞 */
  collide(o, r) {
    let hit = false;
    for (const p of this.near(o.x, o.z, r + 0.5)) {
      if (!p.def.solid) continue;
      const dx = o.x - p.x, dz = o.z - p.z, rr = p.r * 0.85 + r, d2 = dx * dx + dz * dz;
      if (d2 < rr * rr) { const d = Math.sqrt(d2) || 0.01; o.x = p.x + dx / d * rr; o.z = p.z + dz / d * rr; hit = true; }
    }
    return this.clampIn(o, 0.6) || hit;
  }

  update(dt) {
    for (const p of this.props) if (p.flash > 0) { p.flash = Math.max(0, p.flash - dt * 5); p.batch.setFlash(p.i, p.flash); }
    for (const b of this.statics.values()) b.flush();
    this.grass?.update(dt);
    for (const f of this.tick) f(dt);
  }

  // ———————————— 草地 ————————————
  /** g: { n, c0 根色, c1 尖色, c2 点缀色, h } */
  buildGrass(g, rng) { this.grass = new Grass(this, g, rng); }
}

class Grass {
  constructor(w, g, rng) {
    this.w = w; const n = g.n ?? 5000;
    const geo = new THREE.InstancedBufferGeometry(), v = [], t = [];
    // 一簇 5 片草叶
    for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + 0.4, r = 0.13, lx = Math.sin(a) * r, lz = Math.cos(a) * r, w2 = 0.075, px = Math.cos(a) * w2, pz = -Math.sin(a) * w2, h = 0.45 + (i % 3) * 0.14; v.push(lx - px, 0, lz - pz, lx + px, 0, lz + pz, lx * 2.6, h, lz * 2.6); t.push(0, 0, 1); }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); geo.setAttribute('aT', new THREE.Float32BufferAttribute(t, 1));
    const pos = new Float32Array(n * 4), col = new Float32Array(n * 3), c = new THREE.Color();
    this.cell = new Map(); this.x = new Float32Array(n); this.z = new Float32Array(n); this.up = new Uint8Array(n).fill(1);
    let k = 0;
    for (let i = 0; i < n * 3 && k < n; i++) {
      const a = rng.range(0, TAU), r = Math.sqrt(rng.next()) * (w.edge(a) - 0.6), x = Math.sin(a) * r, z = Math.cos(a) * r;
      if (Math.sin(x * 0.17 + 1) + Math.cos(z * 0.15) + Math.sin((x + z) * 0.08) < rng.range(-1.4, 0.9)) continue;
      this.x[k] = x; this.z[k] = z; pos.set([x, z, (g.h ?? 1) * rng.range(0.7, 1.35), rng.range(0, TAU)], k * 4);
      c.set(rng.chance(0.06) ? g.c2 ?? g.c1 : g.c1).toArray(col, k * 3);
      const q = key(x, z); let b = this.cell.get(q); if (!b) this.cell.set(q, (b = [])); b.push(k); k++;
    }
    this.n = k; geo.instanceCount = k;
    this.a = new THREE.InstancedBufferAttribute(pos, 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iP', this.a); geo.setAttribute('iC', new THREE.InstancedBufferAttribute(col, 3));
    const mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, fog: true,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: shared.uTime, u0: { value: new THREE.Color(g.c0) } },
      vertexShader: `attribute float aT; attribute vec4 iP; attribute vec3 iC; varying vec3 vC; uniform float uTime; uniform vec3 u0;
        #include <fog_pars_vertex>
        void main(){ float c = cos(iP.w), s = sin(iP.w); vec3 p = position; p.xz = mat2(c,-s,s,c) * p.xz; p *= vec3(1.0, iP.z, 1.0);
          float sw = sin(uTime * 2.2 + iP.x * 0.35 + iP.y * 0.27) * 0.13 * aT * iP.z; p.x += sw; p.z += sw * 0.6;
          vC = mix(u0, iC, aT); vec4 mvPosition = viewMatrix * vec4(p.x + iP.x, p.y, p.z + iP.y, 1.0); gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `varying vec3 vC;
        #include <fog_pars_fragment>
        void main(){ gl_FragColor = vec4(vC, 1.0);
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; w.group.add(mesh);
    this.col = [g.c1, g.c0, g.c2 ?? g.c1]; this.dirty = false; this.T = { x: 0, z: 0 };
  }
  cut(x, z, R, test) {
    const G = this.w.G, T = this.T; let fx = 0, cut = 0;
    for (let gx = Math.floor((x - R) / CELL); gx <= Math.floor((x + R) / CELL); gx++) for (let gz = Math.floor((z - R) / CELL); gz <= Math.floor((z + R) / CELL); gz++) {
      const b = this.cell.get(((gx + 512) << 10) | (gz + 512)); if (!b) continue;
      for (const i of b) {
        if (!this.up[i]) continue;
        T.x = this.x[i]; T.z = this.z[i];
        if (test(T, 0.15) < 0) continue;
        this.up[i] = 0; this.a.array[i * 4 + 2] *= 0.22; cut++;
        if (fx < 7 && Math.random() < 0.5) { fx++; G.fx.leaves(T.x, 0.4, T.z, 2, this.col); }
        if (Math.random() < 0.008) G.pickups.add('coin', T.x, T.z, 1);
      }
    }
    if (cut) { this.dirty = true; G.sword.grow(0.0012 * Math.min(cut, 25)); G.audio.play('grass', { n: cut }); }
  }
  update() { if (this.dirty) { this.a.needsUpdate = true; this.dirty = false; } }
}
export { outlineMat };
