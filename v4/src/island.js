// 一间房 = 一座浮岛。格子连成一整座：地皮、崖壁、草、花、水、冰各是一次绘制（怎么造见 engine/terrain.js 等），这里管摆放和变化。
import * as THREE from 'three';
import { toonMesh, toonMat, sceneOutline } from './engine/toon.js';
import { buildLand, landUniforms, topMat, bodyMat, Fields } from './engine/terrain.js';
import { waterMesh, fallMesh, iceMesh } from './engine/water.js';
import { growGrass } from './engine/grass.js';
import { dress } from './engine/decor.js';
import { biomeOf, BIOMES } from './engine/biomes.js';
import { TEX } from './engine/mats.js';
import { RNG, ease } from './engine/util.js';
import { T, terr } from './rules.js';
import { rockGeo, gateGeo, slabGeo, woodGeo } from './models.js';
/** 门框、石头这些雕一回就留着，每座岛拿一份抄本：现雕要三十来毫秒，拽岛那一下会顿 */
const KEPT = {}, kept = (k, f) => (KEPT[k] ??= f()), copy = (k, f) => kept(k, f).clone(), rockOf = (n) => kept('rock' + n % 10, () => rockGeo(n % 10 * 7 + 1));
export const C = 1.7;
const D4 = [[0, -1], [1, 0], [0, 1], [-1, 0]], M4 = new THREE.Matrix4(), COL = new THREE.Color();
export class Island {
  constructor(G, lv, pos = { x: 0, z: 0 }) {
    this.G = G; this.lv = lv; this.bx = pos.x; this.bz = pos.z; this.off = { x: 0, z: 0 }; const g = this.group = new THREE.Group(); G.view.scene.add(g); this.ox = (lv.w - 1) / 2; this.oz = (lv.h - 1) / 2; this.t = 0; this.ices = new Map(); this.waters = new Map(); this.rocks = []; this.woods = new Map(); this.decor = []; this.mat = toonMat(); G.view.moodFor?.(lv, pos.x || pos.z ? 2.5 : 0);
    const B = this.biome = biomeOf(lv), s = lv.start, seed = (lv.w * 131 + lv.h * 17 + (lv.def.id ?? 1) * 7) % 997, R = new RNG(seed), at = (x, y) => terr(lv, s, x, y), solid = (x, y) => at(x, y) !== T.void, pool = (t) => t === T.water || t === T.ice, x00 = this.X(0) - C / 2, z00 = this.Z(0) - C / 2, put = (m, to = g) => { if (m) { m.position.x += x00; m.position.z += z00; to.add(m); } return m; };
    const alone = (x, y) => at(x, y) === T.door && !D4.some(([a, b]) => solid(x + a, y + b)), kind = (x, y) => { const t = at(x, y); return t === T.void || alone(x, y) ? null : pool(t) ? 'pool' : 'land'; }; // 隔着云的孤桩单独一块，撞岛时要碎掉
    const F = this.fields = new Fields(lv, s), u = this.uni = landUniforms(lv, F, B, this.mat.userData.pale), tm = topMat(u), bm = bodyMat(u), skin = (L, to) => { const a = put(new THREE.Mesh(L.top, tm), to); a.castShadow = true; put(new THREE.Mesh(L.body, bm), to); return L; };
    const main = skin(buildLand(lv.w, lv.h, kind, { seed }), g), land = [], wet = [], falls = [], rocks = []; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let y = 0; y < lv.h; y++) for (let x = 0; x < lv.w; x++) { const t = at(x, y); if (t === T.void) continue; const X = this.X(x), Z = this.Z(y); x0 = Math.min(x0, X); x1 = Math.max(x1, X); z0 = Math.min(z0, Z); z1 = Math.max(z1, Z);
      if (alone(x, y)) { const q = this.lone ??= new THREE.Group(); if (!q.parent) g.add(q); skin(buildLand(lv.w, lv.h, (a, b) => (a === x && b === y ? 'land' : null), { seed: seed + x, deep: 1.15 }), q); continue; }
      if (pool(t)) { wet.push([x, y]); this.waters.set(y * lv.w + x, { x: X, z: Z }); if (!solid(x, y + 1)) falls.push([x, y, y * lv.w + x, pool(at(x - 1, y)) && !solid(x - 1, y + 1), pool(at(x + 1, y)) && !solid(x + 1, y + 1)]); continue; }
      if (t === T.rock) rocks.push([x, y]); else if (t === T.wood) { const m = toonMesh(copy('wood', woodGeo), { mat: this.mat, outline: sceneOutline }); m.position.set(X, 0, Z); m.rotation.y = R.range(0, 6); g.add(m); this.woods.set(y * lv.w + x, m); }
      else if (t === T.land) { land.push({ x, y, edge: D4.map(([a, b]) => !solid(x + a, y + b)) }); this.decor.push({ x: X, z: Z, cx: x, cy: y, cut: 0, k: 0 }); } } // decor：一格一条，玩法里砍到这格就标 cut，草跟着矮下去
    this.grass = put(growGrass(lv, land, u, B.blade, (this.feet = { value: new THREE.Vector4(0, 0, 0.7, 0) }), seed)); this.flora = put(dress(lv, land, main.rims, B, u, seed)); this.boulders(rocks, B);
    if (wet.length) { this.wet = put(waterMesh(wet, kind, u)); if (falls.length) this.falls = put(fallMesh(falls, u)); this.iceM = put(iceMesh(wet.length, u)); for (const [x, y] of wet) if (at(x, y) === T.ice) this.freeze(x, y, true); this.freezeDraw(); }
    this.press = new Float32Array(lv.w * lv.h); this.swept = new Float32Array(lv.w * lv.h);
    this.box = { x0: x0 - C * 0.55, x1: x1 + C * 0.55, z0: z0 - C * 0.55, z1: z1 + C * 0.55, tall: lv.door ? [[this.X(lv.door[0]) - 1.1, 3, this.Z(lv.door[1])], [this.X(lv.door[0]) + 1.1, 3, this.Z(lv.door[1])]] : [] }; for (let x = 0; x < lv.w; x++) for (let y = 0; y < lv.h; y++) if (at(x, y) === T.land || at(x, y) === T.ice) { this.box.tall.push([this.X(x), 2.7, this.Z(y)]); break; } // 站在最上一排，头也不能被顶栏挡住
    for (const [x, y] of lv.def.float ?? []) this.box.tall.push([this.X(x) + 1, 0, this.Z(y) - 1], [this.X(x) - 1, 1.6, this.Z(y)]); for (const r of this.rocks) this.box.tall.push([this.X(r.x), 2.3, this.Z(r.y)]);
    if (lv.door) { const [x, y] = lv.door, D = [[0, -1], [1, 0], [0, 1], [-1, 0]]; let d = lv.def.face ?? D.findIndex(([a, b]) => at(x - a, y - b) === T.land); if (d < 0) d = 1; const q = this.gate = new THREE.Group(); q.position.set(this.X(x), 0, this.Z(y)); q.rotation.y = [0, -Math.PI / 2, Math.PI, Math.PI / 2][d]; this.frame = toonMesh(copy('gate', gateGeo), { mat: this.mat, outline: sceneOutline }); this.slab = toonMesh(copy('slab', slabGeo), { mat: (this.slabMat = toonMat()), outline: sceneOutline }); this.slab.add(Object.assign(new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), GLOW.clone()), { name: 'glow' })); this.glow = this.slab.getObjectByName('glow'); this.glow.position.set(0, 0.78, 0.26); q.add(this.frame, this.slab); g.add(q); this.gd = d; }
    this.now = s; this.fsig = this.sig(s); G.view.gi?.add(this); // 烘这座岛的反弹光
  }
  X(x) { return (x - this.ox) * C + this.bx; } Z(y) { return (y - this.oz) * C + this.bz; }
  /** 所有石头并成一块画。挨撞那块要晃，就现改它那一段顶点。苔藓换成这座岛的颜色 */
  boulders(L, B) {
    if (!L.length) return; const parts = L.map(([x, y]) => rockOf(x * 7 + y * 3)), n = parts.reduce((a, g) => a + g.attributes.position.count, 0), out = new THREE.BufferGeometry(), moss = Math.round(TEX.grass), m0 = COL.set(B.moss).clone(); let o = 0; const A = { position: new Float32Array(n * 3), normal: new Float32Array(n * 3), color: new Float32Array(n * 3), aSmooth: new Float32Array(n * 3), aMat: new Uint8Array(n * 4), aKind: new Uint8Array(n * 4) }, ix = [];
    parts.forEach((g, i) => { const [x, y] = L[i], a = g.attributes, c = a.position.count; for (const k in A) A[k].set(a[k].array, o * a[k].itemSize); if (B !== BIOMES.meadow) for (let k = o; k < o + c; k++) if (A.aKind[k * 4] === moss) { const l = 0.62 + A.color[k * 3 + 1] * 0.9; A.color[k * 3] = m0.r * l; A.color[k * 3 + 1] = m0.g * l; A.color[k * 3 + 2] = m0.b * l; if (B.mode === 1 || B.mode === 2) A.aKind[k * 4] = B.mode === 1 ? TEX.skin : TEX.sand; } if (g.index) for (const q of g.index.array) ix.push(q + o); else for (let q = 0; q < c; q++) ix.push(q + o); const P = A.position; for (let k = o; k < o + c; k++) { P[k * 3] += this.X(x); P[k * 3 + 2] += this.Z(y); } this.rocks.push({ x, y, shake: 0, o, n: c, base: P.slice(o * 3, (o + c) * 3) }); o += c; });
    for (const k in A) out.setAttribute(k, new THREE.BufferAttribute(A[k], k[0] === 'a' && k !== 'aSmooth' ? 4 : 3, k === 'aMat' || k === 'aKind')); out.setIndex(ix); out.computeBoundingSphere(); const m = this.stone = toonMesh(out, { mat: this.mat, outline: sceneOutline }); this.group.add(m);
  }
  wag(r) { const a = this.stone.geometry.attributes.position, X = this.X(r.x), q = Math.sin(this.t * 60) * 0.07 * r.shake, c = Math.cos(q), s = Math.sin(q); for (let i = 0; i < r.n; i++) { const x = r.base[i * 3] - X, y = r.base[i * 3 + 1]; a.array[(r.o + i) * 3] = X + x * c - y * s; a.array[(r.o + i) * 3 + 1] = x * s + y * c; } a.addUpdateRange(r.o * 3, r.n * 3); a.needsUpdate = true; }
  /** 整座岛挪开多远（拽过来的时候用） */
  slide(x, z) { this.off.x = x; this.off.z = z; this.group.position.set(x, 0, z); }
  /** 走过的岛褪到天色里去，免得跟眼前这座混在一块儿 */
  fade(k) { const h = this.G.view.now.haze, f = (m) => m.userData.pale.value.set(h[0], h[1], h[2], 0.62 * k); f(this.mat); if (this.slabMat) f(this.slabMat); this.pale = k; }
  freeze(x, y, now) { const i = y * this.lv.w + x; if (this.ices.has(i) || !this.iceM) return; this.ices.set(i, { x, y, t: now ? 1 : 0 }); this.iceDirty = this.wetDirty = true; }
  melt(x, y) { if (this.ices.delete(y * this.lv.w + x)) this.iceDirty = this.wetDirty = true; }
  freezeDraw() { const m = this.iceM; if (!m) return; let n = 0; this.iceDirty = false; for (const q of this.ices.values()) { const k = q.t < 1 ? ease.outBack(q.t) : 1; if (q.t < 1) this.iceDirty = true; m.setMatrixAt(n++, M4.makeScale(k, 0.4 + 0.6 * k, k).setPosition((q.x + 0.5) * C, 0.002 - (1 - k) * 0.25, (q.y + 0.5) * C)); } m.count = n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true; }
  /** 倒带、重来：地形照局面摆正 */
  /** 地形的签名：每格是什么。没变就用不着重算场图、重烘反弹光（倒带、重来多半只是怪挪了地方） */
  sig(s) { const { lv } = this; let k = ''; for (let y = 0; y < lv.h; y++) for (let x = 0; x < lv.w; x++) k += String.fromCharCode(48 + terr(lv, s, x, y)); return k; }
  sync(s) { const { lv } = this; this.now = s; if (this.waters.size && this.sig(s) !== this.fsig) this.wetDirty = true; this.G.view.gi?.redo(this); for (const [i, m] of this.woods) m.visible = terr(lv, s, i % lv.w, (i / lv.w) | 0) === T.wood; for (const i of this.waters.keys()) { const x = i % lv.w, y = (i / lv.w) | 0; if (terr(lv, s, x, y) === T.ice) this.freeze(x, y, true); else this.melt(x, y); } for (const d of this.decor) if (d.cut > 0) d.cut = -1; if (this.slab) this.slab.visible = !s[14]; }
  burn(x, y) { this.now = this.G.play?.s ?? this.now; this.G.view.gi?.redo(this); const m = this.woods.get(y * this.lv.w + x); if (m) m.visible = false; }
  bump(x, y) { const r = this.rocks.find((q) => q.x === x && q.y === y); if (r) r.shake = 1; if (this.lv.door && this.lv.door[0] === x && this.lv.door[1] === y) this.knock = 1; }
  /** 草的状态：怪蹲着的压倒，剑扫过的顺着倒、慢慢再起来，砍过怪的那格只剩草茬（倒带才长回来） */
  tread(dt) {
    const { lv, press, swept, fields: F } = this, P = this.G.play, me = P?.isle === this, cd = F.cd; let ch = false; const want = this.occ ??= new Uint8Array(press.length); want.fill(0); if (me) { for (const v of P.vm ?? []) if (!v.gone && !(v.y > 0.6)) { const x = Math.round((v.x - this.X(0)) / C), y = Math.round((v.z - this.Z(0)) / C); if (x >= 0 && y >= 0 && x < lv.w && y < lv.h) want[y * lv.w + x] = 1; }
      const H = P.H, f = this.feet.value; f.set(H.x, H.z, 0.72, H.y < 0.5 ? 1 : 0); if (P.swing) { const a = P.B.a, sx = Math.sin(a), sz = Math.cos(a), dir = Math.atan2(-sx * P.swing.sg, sz * P.swing.sg); for (let r = 0.7; r < P.B.L + 0.6; r += 0.5) { const x = Math.round((H.x + sx * r * C - this.X(0)) / C), y = Math.round((H.z + sz * r * C - this.Z(0)) / C); if (x < 0 || y < 0 || x >= lv.w || y >= lv.h) continue; const i = y * lv.w + x; swept[i] = 1; cd[i * 4 + 2] = ((dir / 6.2832 + 1) % 1) * 255; } } } else this.feet.value.w = 0;
    for (const d of this.decor) { const i = d.cy * lv.w + d.cx, o = i * 4; if (d.cut < 0) d.cut = Math.min(0, d.cut + dt * 2); d.k = Math.abs(d.cut); press[i] += (want[i] - press[i]) * Math.min(1, dt * 9); swept[i] = Math.max(0, swept[i] - dt * 0.16); const r = Math.max(d.k, swept[i] * 0.42) * 255 | 0, g = press[i] * 255 | 0; if (cd[o] !== r || cd[o + 1] !== g) { cd[o] = r; cd[o + 1] = g; ch = true; } } if (ch) F.cells.needsUpdate = true;
  }
  update(dt) {
    this.t += dt; const t = this.t; if (this.gate && this.match) { const q = this.gate.rotation.y, a = this.match * (0.8 + 0.2 * Math.sin(t * 5)); this.G.view.lights.push({ x: this.gate.position.x + this.off.x + Math.sin(q) * 1.1, y: 1, z: this.gate.position.z + this.off.z + Math.cos(q) * 1.1, color: 0xffc890, r: 2.8, k: a * 0.26 }); }
    if (this.wetDirty) { this.wetDirty = false; this.now = this.G.play?.isle === this ? this.G.play.s ?? this.now : this.now; const k = this.sig(this.now); if (k !== this.fsig) { this.fsig = k; this.fields.bake(this.now); } this.G.view.gi?.redo(this); } if (this.iceDirty) { for (const q of this.ices.values()) q.t = Math.min(1, q.t + dt * 4); this.freezeDraw(); }
    for (const r of this.rocks) if (r.shake > 0) { r.shake = Math.max(0, r.shake - dt * 3); this.wag(r); } if (this.gate) { this.knock = Math.max(0, (this.knock ?? 0) - dt * 3); this.slab.position.x = Math.sin(t * 60) * 0.05 * this.knock; this.glow.material.uniforms.uA.value = (this.match ?? 0) * (0.65 + 0.35 * Math.sin(t * 5)); }
    if (this.grass) { const q = this.G.view.gfx?.tier ?? 'high'; this.grass.geometry.instanceCount = Math.round(this.grass.userData.n * (q === 'high' ? 1 : q === 'mid' ? 0.7 : 0.4)); } if (!this.pale) this.tread(dt);
  }
  dispose() { this.G.view.gi?.drop(this); this.G.view.scene.remove(this.group); this.group.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }); this.fields.dispose(); }
}
/** 头一座岛上没有水的话，水、冰、瀑布的着色器先编好，免得走到河边卡一下 */
export function warmers() { copy('gate', gateGeo); copy('slab', slabGeo); copy('wood', woodGeo); for (let i = 0; i < 10; i++) rockOf(i); const lv = { w: 1, h: 1, start: new Array(80).fill(0) }, F = new Fields(lv, lv.start), u = landUniforms(lv, F, BIOMES.meadow, { value: new THREE.Vector4(0, 0, 0, 0) }), ice = iceMesh(1, u); ice.count = 1; return [waterMesh([[0, 0]], () => null, u), fallMesh([[0, 0, 0, 0, 0]], u), ice]; }
const GLOW = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, uniforms: { uA: { value: 0 } }, vertexShader: 'varying vec2 v; void main(){v=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 v; uniform float uA; void main(){float r=length(v); gl_FragColor=vec4(vec3(1.,.72,.2)*2.4,pow(max(0.,1.-r),1.6)*uA);\n#include <gfx_out>\n}' });
