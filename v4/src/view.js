// 画面底子：渲染器、太阳和天色、镜头。镜头把整座岛框进来，跟着勇者轻轻偏一点。光在 engine/light.js，后期在 engine/gfx.js。
import * as THREE from 'three';
import { shared, toonMat, sliceToon, outlineMat, sceneOutline, overlay } from './engine/toon.js';
import { U, SKY, SkyCube, lamps } from './engine/light.js';
import { Gfx, probe } from './engine/gfx.js';
import { GI } from './engine/gi.js';
import { Sky } from './engine/sky.js';
import { MOODS, moodOf } from './engine/moods.js';
import { clamp, damp, smooth } from './engine/util.js';
import { warmers } from './island.js';
import { flameMat } from './engine/fx.js';

const V = new THREE.Vector3(), RIGHT = new THREE.Vector3(), UP = new THREE.Vector3(), Q = new THREE.Vector3(), FAR = 90;
const lin = ([h, k]) => new THREE.Color(h).multiplyScalar(k);
/** 一套天色拆成一串数，过渡就是两串数往中间走 */
const flat = (m) => { const o = {}; for (const [k, v] of Object.entries(m)) o[k] = Array.isArray(v) && typeof v[0] === 'number' && v.length === 2 && k !== 'fog' ? lin(v).toArray() : Array.isArray(v) ? [...v] : typeof v === 'number' ? [v] : [v.gain, v.con, v.sat, ...v.lo, ...v.hi]; const a = m.az * Math.PI / 180, e = m.el * Math.PI / 180; o.dir = [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)]; return o; };
export class View {
  constructor(canvas) {
    const lock = new URLSearchParams(location.search).get('q'), cap = probe(), force = new URLSearchParams(location.search).has('nohdr'); if (force) cap.half = false; // ?nohdr 用来检查老机器那条路
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !cap.half, depth: !cap.half, alpha: false, powerPreference: 'high-performance' });
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.NoToneMapping;
    const s = this.scene = new THREE.Scene(); s.matrixWorldAutoUpdate = true; this.camera = new THREE.PerspectiveCamera(30, 1, 1, 400); this.lights = lamps;
    this.sun = new THREE.DirectionalLight(0xffffff, 1); this.sun.castShadow = true; s.add(this.sun, this.sun.target); this.sky = new Sky(s, cap.half); this.env = new SkyCube(cap.half); this.gi = new GI();
    this.gfx = new Gfx(this, cap, ['high', 'mid', 'low'].includes(lock) ? lock : null); this.shadowMap();
    this.moodName = 'day'; this.now = flat(MOODS.day); this.mt = null; this.lit(); this.focus = new THREE.Vector3(); this.want = new THREE.Vector3(); this.lead = { x: 0, z: 0 }; this.dist = 40; this.wantD = 40; this.pitch = 1.06; this.trauma = 0; this.punch = 0; this.kick = { x: 0, z: 0 }; this.time = 0; this.k = 5;
    addEventListener('resize', () => this.resize()); addEventListener('orientationchange', () => setTimeout(() => this.resize(), 250)); this.resize();
  }
  /** 老接口：以前换天空颜色，现在归天色管 */
  look() {}
  /** 换天色。secs 秒内慢慢过去，0 立刻 */
  mood(name, secs = 0) {
    if (!MOODS[name]) { console.warn(`没有这种天色: ${name}`); return; } if (name === this.moodName && !this.mt) return; this.moodName = name; const to = flat(MOODS[name]); if (secs <= 0) { this.now = to; this.mt = null; this.lit(); this.gi.all(); return; } this.mt = { from: this.now, to, t: 0, secs };
  }
  moodFor(lv, secs = 0) { this.mood(moodOf(lv), secs); }
  /** 把当前天色写进 uniform */
  lit() {
    const m = this.now, c = (u, a) => u.value.setRGB(a[0], a[1], a[2]); U.uSunDir.value.fromArray(m.dir).normalize(); c(U.uSunCol, m.sun); c(U.uSkyUp, m.up); c(U.uSkySide, m.side); c(U.uSkyLow, m.low); c(U.uHaze, m.haze); c(U.uHazeSun, m.hazeSun); c(SKY.uZen, m.zen); c(SKY.uHor, m.hor); c(SKY.uLow, m.abyss); c(SKY.uCldA, m.cldA); c(SKY.uCldB, m.cldB); c(SKY.uCldR, m.cldR); this.sky.uSea.value.set(m.sea[0], m.sea[1], m.sea[2], 0); U.uFogP.value.fromArray(m.fog); U.uEnvK.value = m.env[0];
    const b = U.uBounceK.value, y = U.uSunDir.value.y; b.setRGB(m.bounce[0] * (m.sun[0] * y * 0.72 + m.up[0] * 0.35), m.bounce[1] * (m.sun[1] * y * 0.72 + m.up[1] * 0.35), m.bounce[2] * (m.sun[2] * y * 0.72 + m.up[2] * 0.35)); // 地面被太阳和天照亮，再弹出来
    const G = this.gfx, g = m.grade; G.g.uGrade.value.set(g[0], g[1], g[2], 0.34); G.g.uLo.value.setRGB(g[3], g[4], g[5]); G.g.uHi.value.setRGB(g[6], g[7], g[8]); G.uShaft.value.setRGB(...m.shaft); G.bloomK = m.bloom[0]; this.sky.uM.value.set(...m.mote, m.mote[1] > 1.2 ? 1 : 0); this.env.dirty = true;
  }
  /** 阴影贴图自己建好、自己采样，第一帧就能用 */
  shadowMap() { const n = this.gfx.T.map, S = this.sun.shadow; if (S.map?.width === n) return; S.map?.depthTexture?.dispose(); S.map?.dispose(); S.mapSize.set(n, n); S.bias = 0; const t = S.map = new THREE.WebGLRenderTarget(n, n, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, format: THREE.RedFormat }), d = t.depthTexture = new THREE.DepthTexture(n, n, THREE.UnsignedIntType); d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; U.uSunMap.value = d; U.uSunMat.value = S.matrix; }
  /** 太阳的盒子贴着岛：把岛投到太阳眼里取外框，再按贴图格子对齐，镜头怎么动影子都不爬 */
  sunBox() {
    const b = this.box; if (!b) return; const L = U.uSunDir.value, S = this.sun.shadow, n = S.mapSize.x, c = S.camera; let hi = 3; for (const p of b.tall ?? []) hi = Math.max(hi, p[1]); Q.copy(L); UP.set(0, 1, 0); RIGHT.crossVectors(UP, Q).normalize(); UP.crossVectors(Q, RIGHT);
    let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (const x of [b.x0 - 0.6, b.x1 + 0.6]) for (const z of [b.z0 - 0.6, b.z1 + 0.6]) for (const y of [-1.6, hi]) { const u = x * RIGHT.x + y * RIGHT.y + z * RIGHT.z, v = x * UP.x + y * UP.y + z * UP.z; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const step = (w) => Math.ceil(w * 2) / 2, w = step((u1 - u0) / 2), h = step((v1 - v0) / 2), tx = w * 2 / n, ty = h * 2 / n, cu = Math.round((u0 + u1) / 2 / tx) * tx, cv = Math.round((v0 + v1) / 2 / ty) * ty; V.set(0, 0, 0).addScaledVector(RIGHT, cu).addScaledVector(UP, cv); this.sun.target.position.copy(V); this.sun.position.copy(V).addScaledVector(L, FAR);
    if (c.right !== w || c.top !== h) { c.left = -w; c.right = w; c.bottom = -h; c.top = h; c.near = 1; c.far = FAR * 2; c.updateProjectionMatrix(); } U.uSunTx.value.set(1 / n, 1 / n, Math.max(tx, ty), 1);
  }
  /** 平板转屏、分屏、地址栏伸缩会连着喊好几遍：大小和档位都没变就只重新取景，别去碰画布（一赋值就清空重配） */
  resize() { const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight), d = this.dpr = this.gfx.ratio(w, h), key = `${w} ${h} ${d} ${this.gfx.tier}`; if (key === this.rkey) { if (this.box) this.fit(this.box); return; } this.rkey = key; this.renderer.setDrawingBufferSize(w, h, d); const c = this.renderer.domElement; this.gfx.size(c.width, c.height); this.shadowMap(); U.uPCF.value = this.gfx.T.pcf; this.sky.motes.geometry.setDrawRange(0, this.gfx.T.motes); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); shared.uView.value.set(c.width, c.height); if (this.box) this.fit(this.box); }
  /** 把整座岛（连门顶和岛底）框进画面，上头给锁孔、底下给按钮留地方。直接拿投影试，远近都准。上限要够大：竖着的手机、二十几格的剑，得退到两百多米才框得下，封在 160 的话勇者会被切到画面外头 */
  fit(box, now = false) {
    this.box = box; const { fov, aspect } = this.camera, tan = Math.tan(fov * Math.PI / 360), top = this.pad?.top ?? 110, low = this.pad?.low ?? 70, sn = Math.sin(this.pitch), cs = Math.cos(this.pitch), H = innerHeight, y1 = 1 - 2 * top / H, y0 = -1 + 2 * low / H, m = 0.955;
    const P = []; for (const x of [box.x0, box.x1]) P.push([x, 0, box.z0], [x, 0, box.z1], [x, -1.6, box.z1]); for (const q of box.tall ?? []) P.push(q);
    let cx = (box.x0 + box.x1) / 2, cz = (box.z0 + box.z1) / 2; const ext = (D) => { let X0 = 9, X1 = -9, Y0 = 9, Y1 = -9; for (const [x, y, z] of P) { const dy = y - sn * D, dz = z - cz - cs * D, w = -(dy * sn + dz * cs), v = (dy * cs - dz * sn) / w / tan, u = (x - cx) / w / tan / aspect; X0 = Math.min(X0, u); X1 = Math.max(X1, u); Y0 = Math.min(Y0, v); Y1 = Math.max(Y1, v); } return [X0, X1, Y0, Y1]; };
    let lo = 12, hi = 340; for (let k = 0; k < 19; k++) { const D = (lo + hi) / 2; let e; for (let j = 0; j < 5; j++) { e = ext(D); cx += (e[0] + e[1]) / 2 * D * tan * aspect; cz -= ((e[2] + e[3]) / 2 - (y0 + y1) / 2) * D * tan / sn; } e = ext(D); if (e[1] - e[0] < 2 * m && e[3] - e[2] < (y1 - y0)) hi = D; else lo = D; }
    this.wantD = Math.max(hi, 17); this.want.set(cx, 0, cz); if (now) { this.focus.copy(this.want); this.dist = this.wantD; }
  }
  shake(a) { this.trauma = clamp(this.trauma + a, 0, 1); }
  zoomPunch(a) { this.punch = Math.max(this.punch, a); }
  push(ang, amt) { this.kick.x += Math.sin(ang) * amt; this.kick.z += Math.cos(ang) * amt; }
  update(dt) {
    this.time += dt; const f = this.focus, t = this.time; f.x = damp(f.x, this.want.x + this.lead.x, this.k, dt); f.y = damp(f.y, this.want.y, this.k, dt); f.z = damp(f.z, this.want.z + this.lead.z, this.k, dt); this.dist = damp(this.dist, this.wantD, this.k * 0.7, dt);
    this.punch *= Math.exp(-6 * dt); this.trauma = Math.max(0, this.trauma - dt * 1.9); const q = Math.exp(-10 * dt); this.kick.x *= q; this.kick.z *= q;
    const sh = this.trauma ** 2 * this.dist * 0.03, nx = Math.sin(t * 71.3) + Math.sin(t * 37.7 + 1.3), ny = Math.sin(t * 63.1 + 4) + Math.sin(t * 43.9), d = this.dist * (1 - this.punch), c = this.camera, kx = this.kick.x + nx * sh * 0.5, kz = this.kick.z + ny * sh * 0.5;
    c.position.set(f.x + kx, f.y + Math.sin(this.pitch) * d, f.z + Math.cos(this.pitch) * d + kz); c.lookAt(f.x + kx, f.y, f.z + kz); shared.uOutPx.value = clamp(46 / this.dist, 0.9, 2.2) * this.dpr; shared.uTime.value = t; U.uFocus.value.copy(f);
    if (this.mt) { const m = this.mt; m.t = Math.min(1, m.t + dt / m.secs); const k = smooth(m.t), o = {}; for (const n in m.to) o[n] = m.to[n].map((v, i) => m.from[n][i] + (v - m.from[n][i]) * k); this.now = o; if (m.t >= 1) { this.mt = null; } this.lit(); if (!this.mt) this.gi.all(); }
    this.sky.update(dt, this.box);
  }
  toScreen(x, y, z, out = {}) { V.set(x, y, z).project(this.camera); out.x = (V.x * 0.5 + 0.5) * innerWidth; out.y = (-V.y * 0.5 + 0.5) * innerHeight; out.behind = V.z > 1; return out; }
  /** 屏幕上一点落在高 y 的平面上哪儿 */
  ground(sx, sy, y = 0) { const c = this.camera; V.set(sx / innerWidth * 2 - 1, 1 - sy / innerHeight * 2, 0.5).unproject(c).sub(c.position).normalize(); const t = (y - c.position.y) / V.y; return { x: c.position.x + V.x * t, z: c.position.z + V.z * t }; }
  /** 玩法里直接用基础材质画的圈、点、虚影：改一下混合方式，别让遮蔽弄脏它们 */
  adopt() { const L = this.scene.children; if (this.kids === L.length) return; this.kids = L.length; for (const o of L) o.traverse((q) => { const m = q.material; if (m?.isMeshBasicMaterial && m.transparent && m.blending === THREE.NormalBlending) { overlay(m); if (/Circle|Ring/.test(q.geometry.type)) rimmed(m, q.geometry.type[0] === 'R' ? 0.95 : 0.8); } }); }
  /** 点光挑最要紧的六盏 */
  lamp() { const L = lamps, f = this.focus; if (L.length > 6) L.sort((a, b) => (b.k ?? 1) * (b.r ?? 4) / (4 + Math.hypot(b.x - f.x, b.z - f.z)) - (a.k ?? 1) * (a.r ?? 4) / (4 + Math.hypot(a.x - f.x, a.z - f.z))); const n = U.uPLn.value = Math.min(6, L.length); for (let i = 0; i < n; i++) { const q = L[i]; U.uPL.value[i].set(q.x, q.y, q.z, 1 / (q.r ?? 4)); C1.set(q.color ?? 0xffffff).multiplyScalar(q.k ?? 1); U.uPLC.value[i].set(C1.r, C1.g, C1.b, 0); } L.length = 0; }
  /** 显存丢了又回来：重走一遍预编 */
  again() { this.warmed = null; this.back = true; }
  /** 先把着色器编好再开画，编的时候页面不卡（标题卡挡着，看不出来） */
  warm() {
    const w = this.warmed = { t: performance.now(), ok: false, max: this.back ? 10000 : 4000 }, g = new THREE.Group(), geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)); geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(9), 3)); geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(9), 3));
    const im = (m) => { const q = new THREE.InstancedMesh(geo, m, 1); q.setColorAt(0, C1); return q; }; g.add(new THREE.Mesh(geo, toonMat()), new THREE.Mesh(geo, outlineMat()), im(sliceToon()), im(outlineMat({ sliced: true })), im(flameMat()), new THREE.Mesh(geo, sceneOutline), ...warmers()); this.scene.add(g); w.g = g; const r = this.renderer, o = r.getRenderTarget(); if (this.gfx.rt) r.setRenderTarget(this.gfx.rt); r.compileAsync(this.scene, this.camera).then(() => { w.ok = true; }, () => { w.ok = true; }); const G = this.gfx; if (G.hdr) for (const m of [G.mAO, G.mBlur, G.mPre, G.mDown, G.mUp]) { G.tri.material = m; r.compile(G.fs, G.fc); } r.setRenderTarget(null); G.tri.material = G.mFin; if (G.hdr) r.compile(G.fs, G.fc); r.setRenderTarget(o); this.scene.remove(g);
  }
  /**
   * 编好了还不够：显卡后端往往到第一次真画才把管线建起来，头一刀、头一次结冰就会顿一下。所以放行之前把场景里所有东西（藏着的也算）
   * 用正式的目标画一遍，只开一个像素的剪裁框，屏幕上什么也看不见。
   */
  prime(g) {
    const G = this.gfx, R = this.renderer, back = [], Z = new Float32Array(16); if (g) this.scene.add(g); this.scene.traverse((o) => { back.push([o, o.visible, o.count]); o.visible = true; if (o.isInstancedMesh && !o.count) { const a = o.instanceMatrix; back.at(-1).push(a.array.slice(0, 16)); a.array.set(Z); a.needsUpdate = true; o.count = 1; } });
    const rt = G.rt; if (rt) { rt.scissor.set(0, 0, 1, 1); rt.scissorTest = true; } R.setRenderTarget(rt ?? null); if (rt) R.render(this.scene, this.camera); R.setRenderTarget(null); if (rt) { rt.scissorTest = false; rt.scissor.set(0, 0, rt.width, rt.height); }
    for (const [o, v, n, m] of back) { o.visible = v; if (n !== undefined) o.count = n; if (m) { o.instanceMatrix.array.set(m); o.instanceMatrix.needsUpdate = true; } } if (g) this.scene.remove(g);
  }
  render() {
    this.adopt(); if (!this.warmed) this.warm(); const now = performance.now(), W = this.warmed; if (!W.ok) { if (now - W.t < W.max) { lamps.length = 0; return; } W.ok = true; }
    if (W.g) { this.lamp(); this.gi.update(); this.sunBox(); this.env.update(this.renderer); this.prime(W.g); W.g = null; if (this.back) { this.back = false; this.gfx.note(''); } this.gfx.rest(); }
    if (this.gfx.watch(now)) { lamps.length = 0; return; } this.lamp(); this.gi.update(); this.sunBox(); this.env.update(this.renderer); this.sky.draw(this.renderer, this.camera, this.gfx.tier); this.gfx.render(this.scene, this.camera);
  }
  get stats() { return this.gfx.stats; }
}
const C1 = new THREE.Color();
/** 圆点和圆圈镶一道暗边：白点落在白云上、黄圈落在金色草地上，都还看得见 */
const rimmed = (m, r) => { m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vQ;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvQ = uv * 2.0 - 1.0;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vQ;').replace('#include <color_fragment>', `#include <color_fragment>\nfloat q = length(vQ), e = fwidth(q), rm = smoothstep(${r} - e, ${r} + e, q); diffuseColor = mix(diffuseColor, vec4(0.02, 0.04, 0.14, opacity), rm * 0.85); diffuseColor.a = mix(min(1.0, diffuseColor.a * 1.3), diffuseColor.a, rm);`); }; m.customProgramCacheKey = () => 'rimmed' + r; m.needsUpdate = true; };
