// 世界：浮岛地形、小路与水面、草地、可斩物、碰撞与查询。关卡内容来自 content/stages/*.js 的 build(w, rng)。
import * as THREE from 'three';
import { PROPS } from '../content/props.js';
import { BAL } from '../content/balance.js';
import { Decor } from '../content/decor.js';
import { SliceBatch } from '../render/batch.js';
import { gradientMap, outlineMat, shared } from '../render/toon.js';
import { RNG, TAU, angOf, clamp, dist2, ease, lerp, rand } from '../core/util.js';

const CELL = 4, M = new THREE.Matrix4(), K = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), AX = new THREE.Vector3(), P = new THREE.Vector3(), S = new THREE.Vector3(), C = new THREE.Color();
/** 一段坐标跨哪些格。剑比岛还长时只走岛上那些格 */
const cells = (v, r, R) => { const m = Math.ceil(R * 1.2 / CELL); return [Math.max(-m, Math.floor((v - r) / CELL)), Math.min(m, Math.floor((v + r) / CELL))]; };
const key = (x, z) => ((Math.floor(x / CELL) + 512) << 10) | (Math.floor(z / CELL) + 512);

// ———————————— 遮挡透视：高大物体挡住主角时，在主角周围开一个网点孔；贴脸的东西直接淡掉 ————————————
const uSee = { value: new THREE.Vector4(0, 0, 0, 0) }, uNear = { value: 5 }; // xy 屏幕像素、z 半径、w 主角视深；uNear 近于此视深即隐去
const SEE_DECL = `uniform vec4 uSee; uniform float uNear;
  float bay(vec2 a) { a = floor(a); return fract(a.x * 0.5 + a.y * a.y * 0.75); }
  void seeThrough(float more) {
    float z = 1.0 / gl_FragCoord.w; if (z > uSee.w + more) return;
    float b = bay(gl_FragCoord.xy * 0.5) * 0.25 + bay(gl_FragCoord.xy) + 0.03; if (b > (z - uNear) / 3.0) discard;
    float k = distance(gl_FragCoord.xy, uSee.xy) / max(uSee.z, 1.0); if (k > 1.0) return;
    if (b > 0.14 + 0.9 * smoothstep(0.62, 1.0, k)) discard;
  }`;
let seeOut = null;
function patchSee(b) {
  const m = b.mat, base = m.onBeforeCompile;
  m.onBeforeCompile = (s) => { base(s); s.uniforms.uSee = uSee; s.uniforms.uNear = uNear; s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', 'seeThrough(gl_FrontFacing ? 0.0 : 3.0);\n#include <map_fragment>').replace('void main() {', SEE_DECL + '\nvoid main() {'); };
  m.customProgramCacheKey = () => 'sliceToonSee';
  if (!b.out) return;
  if (!seeOut) { seeOut = outlineMat({ sliced: true }); seeOut.uniforms.uSee = uSee; seeOut.uniforms.uNear = uNear; seeOut.fragmentShader = seeOut.fragmentShader.replace('void main() {', SEE_DECL + '\nvoid main() { seeThrough(3.0);'); }
  b.out.material = seeOut;
}

const REGROW = [34, 20, 14, 9, 8]; // 每一站：砍掉的风景几秒后长回来。剑越长一刀扫得越多，得回得越快

export class World {
  constructor(G) {
    this.G = G; this.group = new THREE.Group(); G.view.scene.add(this.group);
    this.found = []; this.tag = 0; this.puddles = []; this.props = []; this.grid = new Map(); this.statics = new Map(); this.grass = null; this.flora = []; this.R = 60; this.wob = []; this.tick = [];
    this.lanes = []; this.popping = []; this.dead = []; this.decor = null; this.moon = null; this.wave = null; this.growT = 0;
    // 突破剑阶：新能砍的东西从脚下向外依次闪一下，"现在能砍它们了"
    G.bus.on('tier', (e) => { if (!e.down && e.first && G.hero) this.wave = { tier: e.tier, x: G.hero.x, z: G.hero.z, r: 0, n: 0 }; });
    G.bus.on('finisher', (e) => this.decor?.onFinisher(e.phase, G.finisher));
  }

  clear() {
    for (const b of this.statics.values()) b.dispose();
    this.statics.clear(); this.props.length = 0; this.grid.clear(); this.tick.length = 0; this.grass = null; this.flora.length = 0; this.lanes.length = 0; this.popping.length = 0; this.dead.length = 0; this.puddles.length = 0; this.wave = null; this.moon = null;
    if (this.G.finisher) this.G.finisher.camLock = false; // 演出中途切关时兜底还原
    this.decor?.dispose(); this.decor = null; this.mask?.dispose(); this.mask = null;
    this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); }); // 不要 dispose 材质：three 会删掉着色器程序，下次进关得重编
    this.group.clear();
  }

  load(def) {
    this.clear();
    this.def = def; this.fits = new Map();
    const rng = this.rng = new RNG(def.seed ?? 7);
    this.R = def.radius ?? 56;
    this.wob = def.shape ?? [[2, 0.05, rng.range(0, TAU)], [3, 0.045, rng.range(0, TAU)], [5, 0.025, rng.range(0, TAU)]];
    this.buildIsland(def.ground);
    this.decor = new Decor(this, def);
    def.build(this, rng);
    if (def.grass) this.buildGrass(def.grass, rng);
    this.decor.finish();
    if (this.mask) this.mask.needsUpdate = true;
    this.landmarks = this.props.filter((p) => p.def.landmark);
  }

  /** 岛屿边缘半径（带起伏）。关卡可用 def.shape = [[波数, 幅度, 相位], ...]，幅度总和 < 0.18 */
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

  // ———————————— 地形 ————————————
  /**
   * ground: { top, top2, top3(斑块), side, side2, edge, deep(崖底融入的云色),
   *   style: 'grass'|'moss'|'sand'|'snow'|'flag', rim(岛沿亮边),
   *   path, path2(小路底色/镶边), wob(路缘毛糙 0..1), water, water2, foam, ice(true=冻湖), tile, tile2, accent(广场) }
   */
  buildIsland(g) {
    const seg = 144, pts = [], rad = [];
    for (let i = 0; i <= seg; i++) { const a = (i / seg) * TAU, r = this.edge(a) + 1.2; rad.push(r); pts.push([Math.sin(a) * r, Math.cos(a) * r]); }
    // 顶面：三角扇 + 同心细分，保证阴影与雾正常；aE 为离岛沿的距离
    const rings = 6, pos = [0, 0, 0], ed = [this.R], idx = [];
    for (let k = 1; k <= rings; k++) for (let i = 0; i < seg; i++) { pos.push(pts[i][0] * k / rings, 0, pts[i][1] * k / rings); ed.push(rad[i] * (1 - k / rings)); }
    for (let i = 0; i < seg; i++) idx.push(0, 1 + i, 1 + (i + 1) % seg);
    for (let k = 1; k < rings; k++) for (let i = 0; i < seg; i++) { const a = 1 + (k - 1) * seg + i, b = 1 + (k - 1) * seg + (i + 1) % seg, c = a + seg, d = b + seg; idx.push(a, c, b, b, c, d); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('aE', new THREE.Float32BufferAttribute(ed, 1)); geo.setIndex(idx); geo.computeVertexNormals();
    this.initMask();
    const mat = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap });
    const c = (h) => ({ value: new THREE.Color(h) }), style = g.style ?? 'grass';
    this.plazaU = { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 0, 0)) };
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, {
        uA: c(g.top), uB: c(g.top2), uC: c(g.top3 ?? g.top2), uE: c(g.edge ?? g.top2), uRim: c(g.rim ?? g.top3 ?? g.top2), uP: c(g.path ?? 0xe8c98a), uP2: c(g.path2 ?? 0xc89a5a),
        uQ: c(g.water ?? 0x5ad0f8), uQ2: c(g.water2 ?? 0x2f9ae8), uFm: c(g.foam ?? 0xffffff), uT: c(g.tile ?? 0xd8d0c0), uT2: c(g.tile2 ?? 0xc0b8a8), uAc: c(g.accent ?? 0xffc82e),
        uM: { value: this.mask }, uS: { value: this.maskS }, uWob: { value: g.wob ?? 1 }, uPl: this.plazaU, uTime: shared.uTime,
      });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aE; varying vec2 vW; varying float vE;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position.xz; vE = aE;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + GROUND_DECL).replace('#include <color_fragment>', '#include <color_fragment>\n' + GROUND_MAIN(style, !!g.ice));
    };
    mat.customProgramCacheKey = () => 'island-' + style + (g.ice ? 'i' : '');
    const mesh = new THREE.Mesh(geo, mat); mesh.receiveShadow = true;
    this.group.add(mesh);
    this.buildCliff(g, seg, pts);
  }

  /** 崖壁：草皮垂边 + 分层岩带，越往下越融进云里 */
  buildCliff(g, seg, pts) {
    const s1 = new THREE.Color(g.side), s2 = new THREE.Color(g.side2 ?? g.side), ed = new THREE.Color(g.edge ?? g.top2), deep = new THREE.Color(g.deep ?? g.side2 ?? g.side);
    const hi = s1.clone().lerp(new THREE.Color(0xffffff), 0.18), lay = [[1, 0, ed], [1.012, -0.45, ed], [1.0, -1.1, ed], [0.985, -1.12, s1], [0.985, -3, s1], [1.0, -3.15, hi], [0.985, -3.9, hi], [0.955, -4.1, s2], [0.93, -7.2, s2], [0.94, -7.4, s1], [0.86, -11.5, s1], [0.72, -17, s2], [0.45, -26, s2], [0.05, -38, s2]];
    const sp = [], sc = [], si = [], h = (i, l) => { const t = Math.sin((i % seg) * 12.9898 + l * 78.233) * 43758.5453; return t - Math.floor(t) - 0.5; };
    lay.forEach(([k, y, col], li) => {
      for (let i = 0; i <= seg; i++) {
        const j = li > 2 ? 1 + 0.045 * h(i, li > 4 ? 3 : 2) + 0.03 * Math.sin((i % seg) / seg * TAU * 9 + li) : 1, dy = li === 2 ? h(i, 1) * 0.9 - 0.2 : li > 6 ? h(i, li) * 1.5 : 0;
        sp.push(pts[i][0] * k * j, y + dy, pts[i][1] * k * j);
        C.copy(col).lerp(deep, clamp((-y - 6) / 22, 0, 0.92)); sc.push(C.r, C.g, C.b);
      }
    });
    for (let l = 0; l < lay.length - 1; l++) for (let i = 0; i < seg; i++) { const a = l * (seg + 1) + i, b = a + 1, c2 = a + seg + 1, d = c2 + 1; si.push(a, c2, b, b, c2, d); }
    let sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sg.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3)); sg.setIndex(si); sg = sg.toNonIndexed(); sg.computeVertexNormals();
    this.group.add(new THREE.Mesh(sg, new THREE.MeshToonMaterial({ vertexColors: true, gradientMap, fog: false })));
  }

  /** 地面蒙版：R 小路 / B 水面，边缘带渐变供着色器取阈值。build() 里用 path / stream / pool 画 */
  initMask() {
    const cv = document.createElement('canvas'); cv.width = cv.height = 1024;
    this.maskS = this.R * 1.25; this.mx = cv.getContext('2d'); this.mx.fillStyle = '#000'; this.mx.fillRect(0, 0, 1024, 1024); this.mx.globalCompositeOperation = 'lighter'; this.mx.lineCap = this.mx.lineJoin = 'round';
    const t = this.mask = new THREE.CanvasTexture(cv); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4;
  }
  lane(pts, width, color) {
    const N = 1024 / (2 * this.maskS), v = pts.map(([x, z]) => new THREE.Vector3(x, 0, z));
    const line = v.length > 2 ? new THREE.CatmullRomCurve3(v).getPoints(v.length * 10) : v;
    this.lanes.push({ p: line, w: width / 2 });
    const cx = this.mx; cx.strokeStyle = color; cx.beginPath();
    line.forEach((q, i) => cx[i ? 'lineTo' : 'moveTo']((q.x + this.maskS) * N, (q.z + this.maskS) * N));
    if (line.length === 1) cx.lineTo((line[0].x + this.maskS) * N + 0.01, (line[0].z + this.maskS) * N);
    for (let i = 0; i < 8; i++) { cx.lineWidth = Math.max(0.5, width + (i - 3.5) * 0.42) * N; cx.stroke(); }
  }
  /** 小路 / 溪流：pts [[x,z],...] 自动圆滑；水潭：圆斑（多次叠加出不规则形状） */
  path(pts, width = 3) { this.lane(pts, width, 'rgb(32,0,0)'); }
  stream(pts, width = 2.4) { this.lane(pts, width, 'rgb(0,0,32)'); }
  pool(x, z, r) { this.lane([[x, z]], r * 2, 'rgb(0,0,32)'); }
  /** 圆形石砌广场（最多 4 个） */
  plaza(x, z, r) { const v = this.plazaU.value.find((q) => q.z === 0); if (v) v.set(x, z, r, 1); this.lanes.push({ p: [{ x, z }], w: r }); }
  /** 是否在小路 / 水面 / 广场上 */
  onLane(x, z, pad = 0) {
    for (const { p, w } of this.lanes) {
      const rr = (w + pad) ** 2;
      if (p.length === 1) { if (dist2(x, z, p[0].x, p[0].z) < rr) return true; continue; }
      for (let i = 1; i < p.length; i++) { const a = p[i - 1], b = p[i], dx = b.x - a.x, dz = b.z - a.z, t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1); if (dist2(x, z, a.x + dx * t, a.z + dz * t) < rr) return true; }
    }
    return false;
  }

  // ———————————— 可斩物 ————————————
  /**
   * 任何一座岛都可能出现在任何一站，可斩物得跟着这一站的剑长走：剑还短时，太大的缩一圈、降到再长一阶就够得着；剑长了，风景也跟着长个儿。
   * grade 直接指定：0 一上岛就能斩，1 得先长一阶；地标是这一站的盼头，一律按它来。标题背景没有站数，原样摆
   */
  fit(id, grade) {
    const b = PROPS[id], d = this.def.depth; if (!b) throw new Error(`未知道具: ${id}`); if (d === undefined) return b;
    const key = id + grade; let q = this.fits.get(key); if (q) return q;
    const lv = d + 1 + (grade ?? (b.landmark ? 0 : 1)), tier = b.landmark ? Math.min(6, lv) : Math.min(b.tier, lv), n = tier - b.tier, k = n < 0 ? 0.86 ** -n : b.landmark ? 1.12 ** n : b.big ? 1 + 0.12 * Math.max(0, d - this.def.home) : 1;
    q = k === 1 && !n ? b : { ...b, tier, r: b.r * k, size: (b.size ?? 1) * k, glow: b.glow && { c: b.glow.c, r: b.glow.r * k } }; this.fits.set(key, q); return q;
  }
  /** o: { rot, scale(在 def.size 之上的随机倍率), lean(歪斜弧度), leanDir, tint(颜色倍乘), ghost(附属件：不参与命中与碰撞), grade(见 fit) } */
  addProp(id, x, z, { rot = this.rng.range(0, TAU), scale = this.rng.range(0.88, 1.15), lean = 0, leanDir = 0, tint, ghost, grade } = {}) {
    const def = this.fit(id, grade);
    const a = this.G.arch.get(def.arch), size = scale * (def.size ?? 1), h = a.h * size;
    let b = this.statics.get(def.arch);
    if (!b) { this.statics.set(def.arch, (b = new SliceBatch(this.group, a.geo, { ...a.opts, max: def.max ?? 420 }))); patchSee(b); }
    Q.setFromAxisAngle(UP, rot); if (lean) Q.premultiply(Q2.setFromAxisAngle(AX.set(Math.cos(leanDir), 0, -Math.sin(leanDir)), lean));
    const m = new THREE.Matrix4().compose(P.set(x, 0, z), Q, S.setScalar(size)), color = tint === undefined ? undefined : new THREE.Color(tint);
    const p = { id, def, arch: a, x, z, r: def.r * scale, h, m, batch: b, i: b.add(m, color), alive: true, flash: 0, scale: size, color, glow: -1, deadT: 0, pop: 1, tag: 0, ghost };
    if (p.i < 0) return null;
    if (def.glow) p.glow = this.decor?.glow(x, z, def.glow.r * scale, def.glow.c) ?? -1;
    this.props.push(p);
    if (ghost) return p;
    // 大物体登记到覆盖的所有格子
    const R = p.r; for (let gx = Math.floor((x - R) / CELL); gx <= Math.floor((x + R) / CELL); gx++) for (let gz = Math.floor((z - R) / CELL); gz <= Math.floor((z + R) / CELL); gz++) { const k = ((gx + 512) << 10) | (gz + 512); let c = this.grid.get(k); if (!c) this.grid.set(k, (c = [])); c.push(p); }
    return p;
  }
  /** 随机散布，避开已有物体与道路。o: { r0, r1, pad, clump(每簇数量), spread, a0, a1(方位范围) } */
  scatter(id, n, o = {}) {
    const rng = this.rng, def = this.fit(id);
    for (let i = 0; i < n; i++) {
      let cx = 0, cz = 0;
      for (let t = 0; t < 12; t++) {
        const a = rng.range(o.a0 ?? 0, o.a1 ?? TAU), r = Math.sqrt(rng.range(((o.r0 ?? 7) / this.R) ** 2, (o.r1 ?? 0.94) ** 2)) * this.edge(a);
        cx = Math.sin(a) * r; cz = Math.cos(a) * r;
        if (!this.taken(cx, cz, def.r + (o.pad ?? 0.5)) && !this.onLane(cx, cz, def.r * 0.5)) break; else cx = NaN;
      }
      if (Number.isNaN(cx)) continue;
      this.addProp(id, cx, cz, o);
      for (let k = 1; k < (o.clump ?? 1); k++) { const a = rng.range(0, TAU), r = rng.range(1, o.spread ?? 4); this.put(id, cx + Math.sin(a) * r, cz + Math.cos(a) * r, o); }
    }
  }
  /** 定点放置：位置被占 / 出岛 / 压路则跳过。o.force 忽略道路 */
  put(id, x, z, o = {}) { const r = this.fit(id, o.grade).r; if (this.outside(x, z, r + 0.8) || this.taken(x, z, r + (o.pad ?? 0.15)) || (!o.force && this.onLane(x, z, r * 0.6))) return null; return this.addProp(id, x, z, o); }
  /** 一片林子：以 (cx, cz) 为心、半径 r 内放 n 个，中心密外围疏 */
  grove(id, cx, cz, r, n, o = {}) { const rng = this.rng; for (let i = 0, t = 0; i < n && t < n * 6; t++) { const a = rng.range(0, TAU), d = r * rng.next() ** 0.75; if (this.put(id, cx + Math.sin(a) * d, cz + Math.cos(a) * d, o)) i++; } }
  /** 沿线等距摆放；朝向默认沿线。o.jit 随机偏移 */
  row(id, x0, z0, x1, z1, n, o = {}) { const a = angOf(x1 - x0, z1 - z0) - Math.PI / 2, j = o.jit ?? 0, g = this.rng; for (let i = 0; i < n; i++) { const t = n > 1 ? i / (n - 1) : 0.5; this.put(id, lerp(x0, x1, t) + g.range(-j, j), lerp(z0, z1, t) + g.range(-j, j), { rot: a, ...o }); } }
  /** 绕圈摆放，正面朝圆心。o.a0 起始角，o.arc 弧长 */
  ring(id, cx, cz, r, n, o = {}) { const arc = o.arc ?? TAU, full = arc >= TAU - 0.01; for (let i = 0; i < n; i++) { const a = (o.a0 ?? 0) + (full ? i / n : n > 1 ? i / (n - 1) : 0.5) * arc; this.put(id, cx + Math.sin(a) * r, cz + Math.cos(a) * r, { rot: a + Math.PI, ...o }); } }
  /** 极坐标定点（角度按度数，0 = 南 +Z，90 = 东 +X，180 = 北 -Z；k 为到岛沿的比例） */
  at(deg, k) { const a = deg / 360 * TAU, r = this.edge(a) * k; return [Math.sin(a) * r, Math.cos(a) * r]; }

  taken(x, z, r) { for (const p of this.near(x, z, r + 3)) if (dist2(x, z, p.x, p.z) < (p.r + r) ** 2) return true; return false; }
  near(x, z, r) {
    const out = this.found, tag = ++this.tag; out.length = 0; // 大家伙占好几格，盖个戳免得重复
    const [x0, x1] = cells(x, r, this.R), [z0, z1] = cells(z, r, this.R);
    for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) { const c = this.grid.get(((gx + 512) << 10) | (gz + 512)); if (c) for (const p of c) if (p.alive && p.tag !== tag) { p.tag = tag; out.push(p); } }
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
    for (const f of this.flora) f.cut(x, z, outer, test);
  }

  cutProp(p, dir, o = {}) {
    const G = this.G, def = p.def;
    p.alive = false; p.batch.hide(p.i); p.deadT = 0; if (!def.landmark && !p.ghost) this.dead.push(p);
    if (p.glow >= 0) this.decor?.glowOff(p.glow);
    const vertical = o.kind === 'thrust';
    const y = clamp(p.h * rand(0.22, 0.42), 0.35, 2.4 + p.h * 0.12);
    const n = vertical ? { x: Math.cos(dir), y: 0.2, z: -Math.sin(dir) } : { x: -Math.sin(dir) * 0.35 + rand(-0.2, 0.2), y: 1, z: -Math.cos(dir) * 0.35 + rand(-0.2, 0.2) };
    const big = !!def.big, parts = G.debris.cut(p.arch, p.m, { x: p.x, y: vertical ? p.h * 0.5 : y, z: p.z }, n, {
      dir, power: big ? 0.9 : 1, life: big ? 2.1 : 1, big, keepBase: !vertical, color: p.color,
      onLand: big ? (d) => G.combat.blast(d.pos.x, d.pos.z, Math.max(1.6, d.size * 0.6), G.stats.dmg * (1.5 + def.tier), { knock: 1.6 }) : undefined,
    });
    for (const d of parts) if (d.still) d.life = 5;
    const H = p.h * 0.5;
    if (def.fx === 'leaf') G.fx.leaves(p.x, H, p.z, big ? 16 : 8, [0x7be35a, 0x3fae4a, 0xc9ff7a]);
    else if (def.fx === 'stone') { G.fx.burst(p.x, H, p.z, { n: 12, colors: [0xdfe6f7, 0x9aa6c4], r: p.r, speed: [2, 8], up: [2, 7], size: [0.14, 0.34], shape: 2, g: 18 }); G.fx.dust(p.x, 0.4, p.z, 6, p.r); }
    else if (def.fx === 'wood') G.fx.burst(p.x, H, p.z, { n: 10, colors: [0xffd9a0, 0xb06a3a], r: p.r, speed: [2, 8], up: [2, 7], size: [0.12, 0.3], shape: 2, g: 18 });
    else if (def.fx) G.fx.burst(p.x, H, p.z, { n: big ? 14 : 8, color: def.fx, r: p.r, speed: [2, 8], up: [2, 7], size: [0.14, 0.32], shape: 2, g: 16 });
    // 大家伙额外崩出碎块，越大越壮观
    if (def.bits) {
      const bit = G.arch.get('p_bit'); C.set(def.bits);
      for (let i = 0, k = o.quiet ? 3 : 3 + def.tier; i < k; i++) { const a = rand(TAU), s = rand(0.35, 0.6) + p.r * 0.14; M.compose(P.set(p.x + Math.sin(a) * p.r * 0.7, rand(0.3, 0.7) * p.h, p.z + Math.cos(a) * p.r * 0.7), Q.setFromAxisAngle(UP, a), S.setScalar(s)); const d = G.debris.toss(bit, M, { dir: a, vh: rand(3, 9), vy: rand(5, 11), life: rand(1, 1.5), color: C.clone() }); d.rad = s * 0.42; }
    }
    if (!o.quiet) G.audio.play(def.fx === 'stone' || def.tier > 3 ? 'cutstone' : big ? 'cutwood' : 'cutsoft', { x: p.x, big: def.tier });
    if (!o.quiet) G.view.shake(0.03 + def.tier * 0.05);
    if (big && !o.quiet) G.time.hitstop(0.02 + def.tier * 0.012);
    // 奥义一招扫半座岛：风景只给四分之一生长，否则会自己滚雪球；复生的东西奖励打折，不能刷
    const again = p.again ? 0.4 : 1;
    G.sword.grow((def.grow ?? 0.03) * BAL.propGrow * (o.kind === 'ult' ? 0.25 : 1) * again); G.sword.feedUlt(0.004 * (1 + def.tier) * (o.kind === 'ult' ? 0.3 : 1));
    G.pickups.drop(p.x, p.z, { coin: def.coin && (big || Math.random() < 0.4) ? def.coin * (def.landmark ? BAL.landmarkCoin : big ? BAL.propCoin : BAL.smallCoin) * again * (G.stage?.def.coinMul ?? 1) : 0, heart: def.heart ?? G.pickups.luck(0.012 + def.tier * 0.006) });
    G.run.cuts++;
    if (def.landmark) {
      G.run.landmarks++;
      if (!p.again && G.game.state === 'play') { // 拆掉一座大目标，剑明显长一截。除掉名剑与连击倍率，保证飘字就是实际数值
        const s = G.sword, g = s.gain(0.4 + 0.12 * def.tier);
        G.fx.text(p.x, 3.5, p.z, `剑长 +${g.toFixed(1)} 米`, { size: 32, color: '#ffe14a', life: 1.4 });
      }
      if (!o.quiet) { G.time.slow(0.3, 0.35); G.view.zoomPunch(0.12); }
      G.fx.ring(p.x, p.z, p.r * 4, { color: 0xffe14a, life: 0.6, width: 0.3 }); G.fx.stars(p.x, H, p.z, 18); G.bus.emit('landmark', p);
    }
    def.onCut?.(p, G); p.onCut?.(p, dir, o);
    G.bus.emit('cut', p);
  }

  /** 让被砍掉的东西重新冒出来 */
  revive(p) { p.alive = true; p.again = true; p.flash = 0; p.pop = 0; this.popping.push(p); if (p.glow >= 0) this.decor?.glowOn(p.glow); }
  /** 每 0.4 秒检查一次：砍掉够久、且附近没人的就长回来 */
  regrow(dt) {
    const G = this.G, D = this.dead; for (const p of D) p.deadT += dt;
    if ((this.growT -= dt) > 0) return; this.growT = 0.4;
    const far = Math.min(9, G.sword.reach * 0.35), T = REGROW[Math.min(this.def.depth, REGROW.length - 1)]; // 别在脚边冒，留到前方去砍
    for (let i = 0, n = 0; i < D.length && n < 9; i++) {
      const p = D[i]; if (p.deadT < T * (1 + p.def.tier * 0.15)) continue;
      if (dist2(p.x, p.z, G.hero.x, G.hero.z) < (p.r + 3.5 + far) ** 2 || G.enemies.targets.some((t) => dist2(p.x, p.z, t.x, t.z) < (p.r + t.r + 0.4) ** 2)) continue;
      D.splice(i--, 1); this.revive(p); G.fx.dust(p.x, 0.2, p.z, 5, p.r); n++;
    }
    this.grass?.regrow(40);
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
    const G = this.G;
    if (this.wave) {
      const w = this.wave, r0 = w.r; w.r += dt * 42; if (w.r > 60) this.wave = null;
      for (const p of this.props) { if (!p.alive || p.def.tier !== w.tier) continue; const d = Math.hypot(p.x - w.x, p.z - w.z); if (d >= r0 && d < w.r) { p.flash = 1.7; if (w.n++ < 26) G.fx.burst(p.x, p.h + 0.4, p.z, { n: 1, shape: 1, color: 0xfff6a0, speed: [0, 0.4], up: [1, 2], g: 0, size: [0.5, 0.8], life: [0.5, 0.7] }); } }
    }
    for (const p of this.props) if (p.flash > 0) { p.flash = Math.max(0, p.flash - dt * 5); p.batch.setFlash(p.i, Math.min(1, p.flash)); }
    for (let i = this.popping.length - 1; i >= 0; i--) { const p = this.popping[i]; p.pop += dt * 2.4; if (!p.alive || p.pop >= 1) { if (p.alive) p.batch.setMatrix(p.i, p.m); this.popping.splice(i, 1); continue; } p.batch.setMatrix(p.i, M.multiplyMatrices(p.m, K.makeScale(ease.outBack(p.pop), ease.outBack(Math.min(1, p.pop * 1.15)), ease.outBack(p.pop)))); }
    if (this.def?.depth !== undefined && G.game.state === 'play') this.regrow(dt);
    for (const b of this.statics.values()) b.flush();
    this.grass?.update(dt); for (const f of this.flora) f.update(dt);
    this.see();
    this.decor?.update(dt);
    for (const f of this.tick) f(dt);
  }
  /** 更新遮挡透视孔的位置 */
  see() {
    const { view, hero } = this.G, cam = view.camera, v = uSee.value, h = innerHeight * view.dpr, w = innerWidth * view.dpr;
    P.set(hero.x, 0.9 * hero.scale, hero.z).applyMatrix4(cam.matrixWorldInverse); const d = -P.z; P.applyMatrix4(cam.projectionMatrix);
    v.set((P.x * 0.5 + 0.5) * w, (P.y * 0.5 + 0.5) * h, 4 * hero.scale * h * 0.5 * cam.projectionMatrix.elements[5] / Math.max(d, 1), d - hero.scale);
    uNear.value = this.G.finisher?.on ? Math.max(5, d - 9) : 5; // 演出低机位：镜头与主角之间不留遮挡
  }

  // ———————————— 草地与小花 ————————————
  /** g: { n, c0 根色, c1 尖色, c2 点缀色, h, shape:'blade'|'shard' }；再用 addFlora 叠加一层花 */
  buildGrass(g, rng) { this.grass = new Grass(this, g, rng); }
  /** 花丛层（同样能被剑扫倒）。g: { n, shape:'flower', c0, colors:[...], h, patch:[[x,z,r],...] } */
  addFlora(g) { this.flora.push(new Grass(this, g, this.rng)); }
}

const GROUND_DECL = /* glsl */`
  varying vec2 vW; varying float vE; uniform vec3 uA, uB, uC, uE, uRim, uP, uP2, uQ, uQ2, uFm, uT, uT2, uAc; uniform sampler2D uM; uniform float uS, uWob, uTime; uniform vec4 uPl[4];
  float h2(vec2 p){ p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.y * 7.13); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
  float aa(float e, float x){ float w = fwidth(x) * 0.75 + 1e-4; return smoothstep(e - w, e + w, x); }
  /** 碎拼石板：返回 (石缝, 随机值) */
  vec2 slab(vec2 p){ float r = floor(p.y); p.x += 0.5 * mod(r, 2.0) + h2(vec2(r, 3.0)) * 0.4; vec2 i = vec2(floor(p.x), r), f = fract(p); vec2 b = min(f, 1.0 - f); return vec2(min(b.x * 1.5, b.y), h2(i + 17.0)); }`;
const GROUND_STYLE = {
  grass: 'float d = vn(vW * 1.7) * 0.5 + vn(vW * 4.1) * 0.5; g = mix(g, uB, step(0.72, d) * 0.55);',
  moss: 'float d = vn(vW * 1.4) * 0.5 + vn(vW * 3.7) * 0.5; g = mix(g, uB, step(0.7, d) * 0.6); { vec2 i = floor(vW * 1.3), f = fract(vW * 1.3) - 0.5; float k = h2(i); vec2 o = (vec2(h2(i + 5.0), h2(i + 9.0)) - 0.5) * 0.6; g = mix(g, uFm, step(0.86, k) * step(length(f - o), 0.07) * (0.55 + 0.45 * sin(uTime * 2.0 + k * 60.0))); }',
  sand: 'float rp = sin(dot(q, vec2(0.35, 1.9)) + 2.2 * vn(vW * 0.22)); g = mix(g, uB, aa(0.86, rp) * step(0.3, n) * 0.75); g = mix(g, uC, step(0.8, vn(vW * 2.6)) * 0.5);',
  snow: 'float rp = vn(q * 0.42 + 3.0); g = mix(g, uC, aa(0.62, rp) * 0.7); g = mix(g, uB, (1.0 - aa(0.3, rp)) * 0.6); { vec2 i = floor(vW * 1.7); float k = h2(i); vec2 f = fract(vW * 1.7) - 0.5; float tw = max(0.0, sin(uTime * 1.6 + k * 80.0)); g = mix(g, vec3(1.0), step(0.8, k) * step(abs(f.x) + abs(f.y) + abs(f.x * f.y) * 40.0, 0.2 * tw)); }',
  flag: 'vec2 sl = slab(vW / vec2(2.9, 2.0) + 0.05 * vec2(sin(vW.y * 0.8), cos(vW.x * 0.7))); g = mix(g, uB, step(0.55, sl.y) * 0.6); g = mix(g, uC, step(0.86, sl.y) * 0.8); float cr = vn(vW * 0.5); g = mix(uE, g, max(aa(0.045 + 0.02 * vn(vW * 1.6), sl.x), step(0.8, cr))); g = mix(g, uB, step(0.78, vn(vW * 2.3)) * 0.35);',
};
const GROUND_MAIN = (style, icy) => /* glsl */`{
  vec2 q = mat2(0.8, -0.6, 0.6, 0.8) * vW + 3.2 * vec2(sin(vW.y * 0.21 + vW.x * 0.07), cos(vW.x * 0.19 - vW.y * 0.05)) + 1.1 * vec2(sin(vW.y * 0.63), cos(vW.x * 0.57));
  float n = vn(q * 0.075) * 0.68 + vn(q * 0.19 + 7.0) * 0.32;
  vec3 g = uA; ${style === 'flag' ? 'g = mix(g, uB, step(0.6, n) * 0.5);' : 'g = mix(g, uB, aa(0.54, n)); g = mix(g, uC, aa(0.74, n));'}
  ${GROUND_STYLE[style]}
  float wb = ((vn(vW * 0.8) - 0.5) * 0.7 + (vn(vW * 2.7) - 0.5) * 0.3) * uWob;
  // 广场：同心石环，边缘残破
  for (int i = 0; i < 4; i++) { vec4 pl = uPl[i]; if (pl.z < 0.1) continue; vec2 e = vW - pl.xy; float r = length(e); if (r > pl.z + 1.0) continue;
    float ri = floor(r / 1.55), an = atan(e.x, e.y) / 6.2831853 + 0.5, cn = max(1.0, floor(ri * 5.0 + 1.0)), cx = an * cn + ri * 0.37, id = h2(vec2(floor(cx), ri + 41.0 * float(i + 1)));
    float fr = fract(r / 1.55), fc = fract(cx), gr = ri < 0.5 ? (1.0 - fr) * 1.55 : min(min(fr, 1.0 - fr) * 1.55, min(fc, 1.0 - fc) * r * 6.2831853 / cn);
    vec3 t = mix(uT, uT2, step(0.5, id)); t = mix(t, uAc, step(abs(r - pl.z * 0.72), 0.32)); t = mix(t, uAc, step(r, 0.9)); t = mix(mix(g, uT2, 0.35) * 0.82, t, aa(0.09, gr));
    float ok = step(r, pl.z - 0.8 + wb * 2.0) * max(step(0.1, id), step(r, pl.z * 0.5)); g = mix(g, t, ok); }
  vec4 mk = texture2D(uM, vW / (2.0 * uS) + 0.5);
  ${style === 'flag'
    ? `// 红毯：金边 + 内圈金线 + 暗纹菱格
  { vec2 c = fract(vW * 0.42) - 0.5; vec3 pc = mix(uP, uP * 0.74, aa(0.42, abs(c.x) + abs(c.y)) * (1.0 - aa(0.5, abs(c.x) + abs(c.y)))); pc = mix(pc, uP2, step(abs(c.x) + abs(c.y), 0.07)); pc = mix(pc, uP2, aa(0.78, mk.r) * (1.0 - aa(0.9, mk.r)));
    g = mix(g, uE, aa(0.12, mk.r) * 0.55); g = mix(g, uP2, aa(0.34, mk.r)); g = mix(g, pc, aa(0.55, mk.r)); }`
    : `// 小路：深色镶边 + 小石子
  float pm = mk.r + wb * 0.5 * step(0.03, mk.r);
  { vec2 i = floor(vW * 1.15), f = fract(vW * 1.15) - 0.5; float k = h2(i + 3.0); vec2 o = (vec2(h2(i + 5.0), h2(i + 9.0)) - 0.5) * 0.5; vec3 pc = mix(uP, uP2, 0.55 * step(0.72, k) * step(length((f - o) * vec2(1.0, 1.4)), 0.17)); pc = mix(pc, mix(uP, vec3(1.0), 0.25), step(0.62, vn(vW * 0.7 + 4.0)) * 0.6);
    g = mix(g, uP2, aa(0.34, pm)); g = mix(g, pc, aa(0.5, pm)); }`}
  // 水面 / 冰面
  float wm = mk.b + wb * 0.4 * step(0.03, mk.b);
  if (wm > 0.2) { ${icy
    ? 'float cr = abs(vn(vW * 0.55) - 0.5) + abs(vn(vW * 0.9 + 9.0) - 0.5) * 0.5; vec3 w = mix(uQ, uQ2, aa(0.55, vn(q * 0.16))); float sh = sin(dot(vW, vec2(0.7, 0.45)) + vn(vW * 0.3) * 1.5); w = mix(w, uFm, aa(0.9, sh) * 0.45); w = mix(w, uFm, (1.0 - aa(0.028, cr)) * 0.9);'
    : 'float rp = vn(vW * vec2(0.7, 1.5) + vec2(uTime * 0.35, uTime * 0.12)) * 0.6 + vn(vW * vec2(1.6, 2.7) - vec2(uTime * 0.3, 0.0)) * 0.4; vec3 w = mix(uQ, uQ2, aa(0.86, wm)); w = mix(w, mix(uQ, uFm, 0.55), aa(0.66, rp)); w = mix(w, uFm, 1.0 - aa(0.56 + 0.035 * sin(uTime * 1.8 + vW.x * 0.9), wm));'}
    g = mix(g, ${icy ? 'mix(uQ2, uFm, 0.75)' : 'mix(g, uQ2, 0.35) * 0.86'}, aa(0.34, wm)); g = mix(g, w, aa(0.5, wm)); }
  // 岛沿亮边
  float rim = vE + wb * 1.1; g = mix(uE, mix(uRim, g, aa(1.5, rim)), aa(0.75, rim));
  diffuseColor.rgb = g; }`;

class Grass {
  constructor(w, g, rng) {
    this.w = w; this.g = g; const n = g.n ?? 5000, shape = g.shape ?? 'blade', flower = shape === 'flower';
    const geo = new THREE.InstancedBufferGeometry(), v = [], t = [];
    if (flower) {
      // 细茎 + 五瓣花 + 花心（aT: 0 根 / 1 瓣 / 2 芯）
      v.push(-0.03, 0, 0, 0.03, 0, 0, 0, 0.5, 0); t.push(0, 0, 0.2);
      for (let i = 0; i < 5; i++) { const a = i / 5 * TAU, a2 = a + 0.5, a3 = a - 0.5; v.push(0, 0.5, 0, Math.sin(a3) * 0.2, 0.55, Math.cos(a3) * 0.2, Math.sin(a) * 0.3, 0.56, Math.cos(a) * 0.3, 0, 0.5, 0, Math.sin(a) * 0.3, 0.56, Math.cos(a) * 0.3, Math.sin(a2) * 0.2, 0.55, Math.cos(a2) * 0.2); t.push(1, 1, 1, 1, 1, 1); }
      for (let i = 0; i < 4; i++) { const a = i / 4 * TAU, b = a + TAU / 4; v.push(0, 0.64, 0, Math.sin(a) * 0.1, 0.57, Math.cos(a) * 0.1, Math.sin(b) * 0.1, 0.57, Math.cos(b) * 0.1); t.push(2, 2, 2); }
    } else {
      // 一簇草叶；shard 更宽更短，用作冰草与荆刺
      const sh = shape === 'shard', m = sh ? 4 : 5;
      for (let i = 0; i < m; i++) { const a = i / m * TAU + 0.4, r = 0.13, lx = Math.sin(a) * r, lz = Math.cos(a) * r, w2 = sh ? 0.13 : 0.075, px = Math.cos(a) * w2, pz = -Math.sin(a) * w2, h = (0.45 + (i % 3) * 0.14) * (sh ? 0.85 : 1), o = sh ? 2.1 : 2.6; v.push(lx - px, 0, lz - pz, lx + px, 0, lz + pz, lx * o, h, lz * o); t.push(0, 0, 1); }
    }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); geo.setAttribute('aT', new THREE.Float32BufferAttribute(t, 1));
    const pos = new Float32Array(n * 4), col = new Float32Array(n * 3), c = new THREE.Color();
    this.cell = new Map(); this.x = new Float32Array(n); this.z = new Float32Array(n); this.up = new Uint8Array(n).fill(1);
    let k = 0;
    for (let i = 0; i < n * 3 && k < n; i++) {
      let x, z;
      if (g.patch) { const q = g.patch[Math.floor(rng.next() * g.patch.length)], a = rng.range(0, TAU), r = Math.sqrt(rng.next()) * q[2]; x = q[0] + Math.sin(a) * r; z = q[1] + Math.cos(a) * r; if (w.outside(x, z, 1.2)) continue; }
      else {
        const a = rng.range(0, TAU), r = Math.sqrt(rng.next()) * (w.edge(a) - 0.6); x = Math.sin(a) * r; z = Math.cos(a) * r;
        if (Math.sin(x * 0.17 + 1) + Math.cos(z * 0.15) + Math.sin((x + z) * 0.08) < rng.range(-1.4, 0.9)) continue;
      }
      if (w.onLane(x, z, 0.15)) continue;
      this.x[k] = x; this.z[k] = z; pos.set([x, z, (g.h ?? 1) * rng.range(0.7, 1.35), rng.range(0, TAU)], k * 4);
      c.set(flower ? rng.pick(g.colors) : rng.chance(0.06) ? g.c2 ?? g.c1 : g.c1).toArray(col, k * 3);
      const q = key(x, z); let b = this.cell.get(q); if (!b) this.cell.set(q, (b = [])); b.push(k); k++;
    }
    this.n = k; geo.instanceCount = k;
    this.a = new THREE.InstancedBufferAttribute(pos, 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iP', this.a); geo.setAttribute('iC', new THREE.InstancedBufferAttribute(col, 3));
    const mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, fog: true,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: shared.uTime, u0: { value: new THREE.Color(g.c0) }, u2: { value: new THREE.Color(g.c2 ?? 0xffe14a) } },
      vertexShader: `attribute float aT; attribute vec4 iP; attribute vec3 iC; varying vec3 vC; uniform float uTime; uniform vec3 u0, u2;
        #include <fog_pars_vertex>
        void main(){ float c = cos(iP.w), s = sin(iP.w); vec3 p = position; p.xz = mat2(c,-s,s,c) * p.xz; p *= vec3(1.0, iP.z, 1.0);
          float sw = sin(uTime * 2.2 + iP.x * 0.35 + iP.y * 0.27) * 0.13 * ${flower ? 'step(0.1, aT)' : shape === 'shard' ? '0.25 * aT' : 'aT'} * iP.z; p.x += sw; p.z += sw * 0.6;
          vC = mix(u0, iC, min(aT, 1.0)); ${flower ? 'if (aT > 1.5) vC = u2;' : ''} vec4 mvPosition = viewMatrix * vec4(p.x + iP.x, p.y, p.z + iP.y, 1.0); gl_Position = projectionMatrix * mvPosition;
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
    this.col = flower ? g.colors : [g.c1, g.c0, g.c2 ?? g.c1]; this.dirty = false; this.T = { x: 0, z: 0 }; this.ri = 0;
  }
  cut(x, z, R, test) {
    const G = this.w.G, T = this.T, [x0, x1] = cells(x, R, this.w.R), [z0, z1] = cells(z, R, this.w.R); let fx = 0, cut = 0;
    for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) {
      const b = this.cell.get(((gx + 512) << 10) | (gz + 512)); if (!b) continue;
      for (const i of b) {
        if (!this.up[i]) continue;
        T.x = this.x[i]; T.z = this.z[i];
        if (test(T, 0.15) < 0) continue;
        this.up[i] = 0; this.a.array[i * 4 + 2] *= 0.22; cut++;
        if (fx < 7 && Math.random() < 0.5) { fx++; G.fx.leaves(T.x, 0.4, T.z, 2, this.col); }
        if (Math.random() < 0.008) G.pickups.add('coin', T.x, T.z, G.stage?.def.coinMul ?? 1);
      }
    }
    if (cut) { this.dirty = true; G.sword.grow(BAL.grassGrow * Math.min(cut, 25)); G.audio.play('grass', { n: cut }); }
  }
  /** 轮流让 n 株被割掉的草长回来 */
  regrow(n) { for (let k = 0; k < 400 && n > 0; k++) { const i = this.ri = (this.ri + 1) % this.n; if (!this.up[i]) { this.up[i] = 1; this.a.array[i * 4 + 2] /= 0.22; this.dirty = true; n--; } } }
  update() { if (this.dirty) { this.a.needsUpdate = true; this.dirty = false; } }
}
export { outlineMat };
