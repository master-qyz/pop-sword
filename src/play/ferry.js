// 一局之间的戏台：渡口把剑架成桥，死后断剑横在眼前、怪还活着，通关举着剑庆功。
// 这里只管台上有什么、镜头摆哪；字和点击在 ui/journey.js，它每帧来问 signAt / tipAt / beadAt / foeTop：某样东西落在屏幕哪儿。
import * as THREE from 'three';
import { KINDS, KIND_OF } from '../content/kinds.js';
import { TIERS } from '../content/tiers.js';
import { merge, box, cyl, cone, sph } from '../render/geo.js';
import { shared, toonMat, toonMesh } from '../render/toon.js';
import { SH } from '../render/fx.js';
import { clamp, clamp01, damp, ease, lerp, rand } from '../core/util.js';

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), P = new THREE.Vector3(), S = new THREE.Vector3(), C = new THREE.Color(), WHITE = new THREE.Color(1, 1, 1), DIM = new THREE.Color(0x7a68b0);
const HP = Math.PI / 2, TAN = Math.tan(19 * Math.PI / 180), INK = 0x1d1238;

/** 各岛的门面：[原型, x, z, 倍率, 朝向, y]。原型就是岛上能砍的那些东西，缩小了摆上去 */
const MARKS = {
  s1: [['p_mill', -1.3, -1, 0.66, 0.3], ['hut', 1.9, -1.4, 0.44, -0.5], ['tree', 3.3, 0.1, 0.52, 0], ['tree', -3.4, 0.4, 0.44, 2], ['bush', 0.6, 0.2, 0.7, 0]],
  s2: [['p_elf', 0.3, -1.4, 0.6, 0], ['p_shroomA', -2.7, -0.3, 0.9, 0.4], ['p_shroomB', 2.9, 0, 0.86, 1], ['p_dusk', 2.2, -2.2, 0.66, 2]],
  s3: [['p_sphinx', 0.9, -1.2, 0.62, -0.55], ['p_obel', -2.2, -1.5, 0.52, 0.3], ['p_cact', 3.5, 0.5, 0.62, 0.2], ['p_col', -3.3, 0.5, 0.36, 0]],
  s4: [['p_tomb', 0.2, -1.6, 0.62, 0.1], ['p_swb', -2.5, -0.2, 1.05, 0.4], ['p_sw', 2.8, 0, 0.95, -0.4], ['p_pine', 3.4, -1.4, 0.72, 0], ['p_pine', -3.2, -1.7, 0.62, 1]],
  s5: [['p_king', 0, -1.4, 0.66, 0], ['p_tower', -2.6, -1.1, 0.46, 0.2], ['p_tower', 2.6, -1.1, 0.46, -0.2], ['p_watch', 1.5, -2.4, 0.62, 0], ['p_braz', -1.5, 1.5, 0.55, 0], ['p_braz', 1.5, 1.5, 0.55, 0]],
};
/** 天象在小岛上怎么露一手：n 倍只数、size 倍个头、hop 蹦多高、rate 蹦多快、far 离地 */
const SKY = { tiny: { n: 1.7, size: 0.62 }, giant: { n: 0.6, size: 1.75 }, jump: { hop: 2.6, rate: 0.9 }, souls: { glow: 1, up: 0.5 }, twins: { n: 1.3, crown: 1 }, thieves: { blade: 1 }, meteor: { rocks: 1 }, rush: { rate: 2.6, n: 1.3 }, dusk: { dark: 1 } };
const ROOM = [1, 1.35, 1.8, 2.35], CAP = [1.75, 2.35, 3.1, 4], DECK = [2, 2.7, 3.4, 4.2]; // 断剑上每颗占多宽、最大画多大；剑桥上画多大

const ISLE = {};
/** 小岛的底座：草皮、岩身、倒挂的尖，颜色取自那一关 */
function isleGeo(def) {
  const g = def.ground, top = g.top, side = g.side, s2 = g.side2 ?? side;
  return ISLE[def.id] ??= merge([
    { g: cyl(4.35, 4.2, 0.5, 15), c: top, p: [0, -0.25, 0], s: [1, 1, 0.8], flat: true }, { g: cyl(4.55, 4.25, 0.42, 15), c: g.edge ?? g.top2, ct: g.rim ?? g.top3, p: [0, -0.42, 0], s: [1, 1, 0.8], flat: true },
    { g: cyl(1.9, 1.9, 0.08, 9), c: g.top3 ?? g.top2, p: [-1.9, 0.02, 0.9], s: [1, 1, 0.62], flat: true }, { g: cyl(1.5, 1.5, 0.08, 8), c: g.top2, p: [2.2, 0.02, 0.4], s: [1, 1, 0.8], flat: true },
    { g: box(1.5, 0.1, 3), c: g.path ?? g.top2, p: [0, 0.03, 1.9] },
    { g: cyl(4.05, 2.7, 2, 12), c: s2, ct: side, p: [0, -1.6, 0], s: [1, 1, 0.8], flat: true }, { g: cyl(2.75, 1.1, 2.2, 9), c: g.deep ?? s2, ct: s2, p: [0.2, -3.6, -0.1], s: [1, 1, 0.85], flat: true },
    { g: cone(1.05, 2.4, 7), c: g.deep ?? s2, ct: s2, p: [0.3, -5.6, -0.1], r: [Math.PI, 0, 0], flat: true }, { g: cone(0.8, 2.2, 6), c: s2, ct: side, p: [-2.4, -3.3, 0.4], r: [Math.PI, 0, 0.15], flat: true }, { g: cone(0.7, 1.7, 6), c: s2, ct: side, p: [2.6, -2.9, 0.6], r: [Math.PI, 0, -0.15], flat: true },
  ]);
}
/** 码头：从岛边伸到剑桥底下，剑尖过了它才算到 */
const pier = (len) => merge([...Array.from({ length: Math.round(len / 0.62) }, (_, i) => ({ g: box(1.9, 0.16, 0.52), c: i % 2 ? 0xc98a4a : 0xe0a45e, p: [0, 0, 0.7 - i * 0.62], r: [0, (i % 3 - 1) * 0.04, 0] })), ...[-0.8, 0.8].map((x) => ({ g: cyl(0.16, 0.2, 2.2, 7), c: 0x8a4b2b, p: [x, -0.7, 0.5] }))]);
const flag = (c) => merge([{ g: cyl(0.09, 0.11, 3.2, 7), c: 0xfff6df, p: [0, 1.5, 0] }, { g: sph(0.2, 8, 6), c: 0xffd21f, p: [0, 3.2, 0] }, { g: cone(0.62, 1.5, 3), c, p: [0.78, 2.6, 0], r: [0, 0, -HP], s: [1, 1, 0.12], flat: true }]);

/** 闭眼的模型：正面那几小块近黑的就是眼睛，压扁成一条缝，高光一起压 */
function shutEyes(geo) {
  const g = new THREE.BufferGeometry(); for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
  const src = geo.attributes.position, col = geo.attributes.color, p = src.array.slice(), n = src.count, B = geo.boundingBox, H = B.max.y - B.min.y, W = B.max.x - B.min.x, eyes = [];
  for (let i = 0, run = null; i <= n; i++) {
    const dark = i < n && col.getX(i) + col.getY(i) + col.getZ(i) < 0.16;
    if (dark) { run ??= new THREE.Box3(); run.expandByPoint(P.fromBufferAttribute(src, i)); }
    else if (run) { if (run.max.z > B.max.z * 0.3 && run.max.y - run.min.y < H * 0.3 && run.max.x - run.min.x < W * 0.72 && run.min.y > B.min.y + H * 0.22) eyes.push(run); run = null; }
  }
  for (const e of eyes) { const cy = (e.min.y + e.max.y) / 2; for (let i = 0; i < n; i++) { const y = p[i * 3 + 1]; if (p[i * 3] > e.min.x - 0.03 && p[i * 3] < e.max.x + 0.03 && y > e.min.y - 0.03 && y < e.max.y + 0.03 && p[i * 3 + 2] > e.min.z - 0.02) p[i * 3 + 1] = cy + (y - cy) * 0.14; } }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.boundingBox = B; g.boundingSphere = geo.boundingSphere; return g;
}

export class Ferry {
  constructor(G) {
    this.G = G; this.mode = null;
    G.bus.on('skewer', ({ bead }) => { const d = G.save.data.dex; if (bead && !d[bead.k]) d[bead.k] = 1; }); // 串到过就算认识，剑谱里先亮出小的
    G.bus.on('state', ({ state }) => { if (state === 'cross') this.openCross(); else if (state === 'dead' || state === 'result') this.openStage(state); else if (this.mode) this.stop(); });
  }
  /** 窗口变了就重摆（面板的 layout 会叫它） */
  relayout() { if (this.mode === 'cross') this.setCross(); else if (this.mode) this.setStage(); }
  get port() { return innerHeight > innerWidth * 1.05; }

  begin(mode) {
    this.stop(); const G = this.G, sw = G.sword; this.mode = mode; this.t = 0; this.run = null; this.sel = -1; this.glad = new Set(); this.own = [];
    this.group = new THREE.Group(); G.view.scene.add(this.group); G.time.reset(); Object.assign(G.hero, { pose: null, iframe: 0, flash: 0, dash: null });
    Object.assign(sw, { swing: null, thrust: null, raise: null, ultState: null, queue: 0 }); sw.trail.clear(); sw.trail2.clear(); sw.visible(true); G.ui.showView.clear(); // 打架时排着队的横幅别带到台上来
  }
  stop() {
    const G = this.G, sw = G.sword; if (!this.mode) return; this.mode = null;
    G.view.scene.remove(this.group); for (const g of this.own) g.dispose(); this.group = null;
    if (this.skin) { if (sw.mesh.skin === this.fake) sw.mesh.skin = this.skin; this.skin = this.fake = null; }
    for (const b of G.beads.list) if (this.lids?.has(b.e.arch.name)) b.e.arch = G.arch.get(b.e.arch.name.slice(0, -1));
    G.world.group.visible = true; sw.shown = sw.len; sw.vel = 0; sw.overrideLen = sw.forced = null; G.hero.y = 0;
  }
  mesh(geo, mat, own = true) { if (own) this.own.push(geo); const m = toonMesh(geo, { mat }); m.traverse((o) => { o.frustumCulled = false; }); return m; }
  // —— 给面板用的屏幕坐标 ——
  scr(x, y, z, o) { const v = this.G.view; v.camera.updateMatrixWorld(); return v.toScreen(x, y, z, o); }
  /** 岛的牌子该挂在哪：横屏在岛头顶，竖屏在岛右侧 */
  signAt(q, o) { return this.port ? this.scr(q.x + 3.6 * q.k, 1, q.z, o) : this.scr(q.x, Math.max(q.y, -4) + (q.q.final ? 8.4 : 5.9) * q.k, q.z, o); }
  /** 剑尖（鞘口冲过头的那一下不算） */
  tipAt(o) { const L = Math.min(this.G.sword.shown, this.L) + 0.5; return this.scr(this.px + this.ax * L, 0.4, this.pz + this.az * L, o); }
  /** 断剑上第 i 颗的中心与它占的宽（像素） */
  beadAt(i, o) { const c = this.cells[i], b = c.b, p = this.G.beads.onBlade(c.z), x = p.x, y = p.y, z = p.z; this.scr(x, y, z, o); const X = o.x, Y = o.y; if (this.port) { this.scr(x, y + c.w, z, o); o.w = Math.abs(o.y - Y); } else { this.scr(x + c.w, y, z, o); o.w = Math.abs(o.x - X); } o.x = X; o.y = Y; o.s = o.w / c.w * b.size; return o; }
  foeTop(o) { return this.scr(this.foeAt[0], this.foe.top, 1, o); }

  // ———————————— 渡口 ————————————
  openCross() {
    const G = this.G, D = G.world.decor; this.begin('cross');
    this.isles = G.game.isles.map((q, i) => {
      const o = { q, i, g: new THREE.Group(), mat: toonMat(), y: -16, lift: 0, bump: 0, pets: [] }, L = q.def; this.group.add(o.g);
      o.mat.userData.flashColor.value.set(0x8a78d8); o.flash = q.ok ? 0 : 0.6;
      o.g.add(this.mesh(isleGeo(L), o.mat, false));
      for (const [id, x, z, s, r, y = 0] of MARKS[L.id]) { const m = this.mesh(this.geo(id), o.mat, false); m.position.set(x, y, z); m.rotation.y = r; m.scale.setScalar(s); o.g.add(m); if (id === 'p_mill') { const w = o.sail = this.mesh(this.geo('p_sail'), o.mat, false); w.position.set(x + Math.sin(r) * 2.35 * s, 5.4 * s, z + Math.cos(r) * 2.35 * s); w.rotation.set(0, r, 0, 'YXZ'); w.scale.setScalar(s); o.g.add(w); } }
      this.crowd(o); return o;
    });
    // 远处的浮岛会和这三座混在一起，先收了
    for (const m of D?.group.children ?? []) if (m.instanceMatrix && m.instanceMatrix === D.islets?.instanceMatrix) m.visible = false;
    if (this.isles[0].q.final) this.dusk();
    G.hero.visible(true); G.hero.scale = 1.62; G.hero.speedNow = 0; for (const b of G.beads.list) b.trod = false; G.ui.flash('#fff', 0.24); G.audio.play('ferry');
    this.setCross(); this.camera(1.3); this.hits = 0;
  }
  geo(id) { const d = this.G.arch.defs.get(id); return (d.geo ??= d.build()); }
  /** 岛上站着的怪：当地的一样来一两只，稀客站最前面 */
  crowd(o) {
    const G = this.G, q = o.q, s = o.sky = SKY[q.omen] ?? {}, ids = q.kinds.map((k) => (q.def.table.find((e) => KIND_OF[e.id] === k) ?? { id: KINDS[k].food }).id), n = clamp(Math.round(4.2 * (s.n ?? 1)), 2, 7), big = q.final ? 1.35 : 1.3;
    const add = (id, x, z, k) => o.pets.push({ e: G.beads.dummy(id), x, z, size: big * (s.size ?? 1) * k, t: rand(9), v: rand(0.8, 1.25), a: rand(-0.5, 0.5) });
    for (let i = 0; i < n; i++) { const u = n > 1 ? i / (n - 1) - 0.5 : 0; add(ids[i % ids.length], u * 6.4, 1.75 - Math.abs(u) * 1.5 + (i % 2 ? 0.5 : -0.15), 1); }
    if (q.guest) add(KINDS[q.guest].food, 1.2, 2.7, 1.25);
  }
  /** 最后一站：天先变了颜色，月亮已经在那儿了 */
  dusk() {
    const G = this.G, D = G.world.decor, L = this.isles[0].q.def, s = L.sky, V = G.view, dome = D.group.children.find((m) => m.material?.uniforms?.uD0)?.material.uniforms; if (!dome || G.stage.def.id === L.id) return;
    dome.uD0.value.set(s.haze); dome.uD1.value.set(s.mid); dome.uD2.value.set(s.top); D.haze.value.set(s.haze); D.uDawn.value = 1; dome.uLow.value.set(s.low); dome.uStar.value = 1;
    const u = D.seaMat.uniforms; u.uBase.value.set(s.sea.base); u.uShade.value.set(s.sea.shade); u.uPuff.value.set(s.sea.puff); u.uLight.value.set(s.sea.light);
    V.setLook({ ...L.look, sunDir: [-0.4, 1, 0.6] }); D.addMoon({ az: this.port ? 0.05 : 0.37, el: this.port ? 0.1 : 0.115, dist: 430, r: 92 });
  }
  setCross() {
    const G = this.G, sw = G.sword, port = this.port, asp = innerWidth / innerHeight, last = this.isles.at(-1), fin = last.q.final, W = G.world;
    // 横屏从侧面看，剑是一把横尺；竖屏从背后看，剑往画面上方伸
    const a = port ? Math.PI : HP, r = W.edge(a) - 0.9, ax = port ? 0 : 1, az = port ? -1 : 0, D = fin ? (port ? 26 : 25) : port ? 33 : 34, k = fin ? (port ? 1.3 : 1.55) : port ? 0.84 : 1;
    const best = sw.best, unit = fin ? D / Math.max(best, 4) : D / last.q.need; this.a = a; this.ax = ax; this.az = az; this.px = Math.sin(a) * r; this.pz = Math.cos(a) * r;
    for (const o of this.isles) o.s = fin ? D : Math.max(o.q.need * unit, D * 0.29);
    // 剑按比例画；够得着的一定搭上码头，够不着的一定露出缺口
    let L = best * unit; for (const o of this.isles) L = o.q.ok ? Math.max(L, o.s + 1.3) : Math.min(L, o.s - 1.7);
    this.L = Math.min(L, D * 1.17);
    for (const o of this.isles) {
      const off = 3.7 * k + (fin ? 2.1 : port ? 1.9 : 2.6 + o.i * 0.6), bx = -az, bz = -ax; // 岛在剑桥的里侧（横屏是远处，竖屏是右边）
      o.k = k; o.x = this.px + ax * o.s + bx * off; o.z = this.pz + az * o.s + bz * off; o.g.scale.setScalar(k); o.g.position.set(o.x, o.y, o.z);
      if (o.dock) { this.group.remove(o.dock, o.flag); } const len = off - (port ? 3.6 : 2.9) * k + 0.5, c = o.q.ok ? 0x3fd07a : 0xff4a5a;
      o.dock = this.mesh(pier(Math.max(1.6, len)), o.mat); o.dock.rotation.y = port ? -HP : 0; o.flag = this.mesh(flag(c), toonMat()); this.group.add(o.dock, o.flag);
      o.dx = this.px + ax * o.s; o.dz = this.pz + az * o.s;
    }
    if (this.gap) { this.group.remove(this.gap); this.gap = null; }
    const miss = this.isles.find((o) => !o.q.ok);
    if (miss) { const n = Math.max(1, Math.round((miss.s - this.L - 0.5) / 1.5)); this.gap = this.mesh(merge(Array.from({ length: n }, (_, i) => ({ g: box(0.34, 0.12, 0.8), c: 0xffffff, ct: 0xffffff, p: [0, 0, (i + 0.5) * ((miss.s - this.L) / n)] }))), toonMat({ emissive: 0x888888 })); this.gap.position.set(this.px + ax * (this.L + 0.4), 0.8, this.pz + az * (this.L + 0.4)); this.gap.rotation.y = a; this.group.add(this.gap); }
    // 码头附近的树和石头会挡戏
    for (const p of W.props) if (p.alive && p.batch && (port ? p.z < this.pz + 34 && Math.abs(p.x - this.px) < 17 : p.x > this.px - 17 && Math.abs(p.z) < 30)) p.batch.hide(p.i);
    const mid = this.px + ax * D * 0.5, far = this.pz + az * D * 0.5;
    const pd = Math.max(fin ? 58 : 66, 27 / (2 * TAN * asp)); // 竖屏越瘦长镜头退得越远，台面跟着往下挪，不让底下空一大片
    this.cam = port ? { x: this.px + (fin ? 4 : 9.4), y: fin ? 8 : 0, z: fin ? this.pz - D : far - 1.5 - (pd - 66) * 0.36, dist: pd, pitch: fin ? 0.5 : 0.94, yaw: 0, k: 7 }
      : { x: mid + (fin ? 1.5 : 1.4), y: (fin ? 6.8 : 6.6) + (innerHeight < 480 ? 1.8 : 0), // 矮屏上牌子占得多，台面往下让一让
         z: this.pz - 3, dist: Math.max(fin ? 33 : 37, (D + (fin ? 13 : 14)) / (2 * TAN * asp)), pitch: fin ? 0.13 : 0.26, yaw: 0, k: 7 };
    G.view.override = { ...this.cam };
  }
  /** 直接把镜头放到位（k 倍远处起步，剩下的交给阻尼） */
  camera(k = 1) { const v = this.G.view, c = this.cam; v.focus.set(c.x, c.y, c.z); v.dist = c.dist * k; v.pitch = c.pitch; v.yaw = c.yaw; v.punch = v.trauma = 0; }

  /** 选定：踩着剑跑过去，将近落地时叫 fn 转场 */
  go(i, fn) {
    const o = this.isles[i], G = this.G; if (this.run || !o?.q.ok) return; this.run = { o, t: 0, T: 0.32 + o.s * 0.0135, fn }; o.bump = 1;
    G.audio.play('thrust', { len: 16 }); G.view.override = { ...this.cam, x: this.cam.x + this.ax * (o.s * 0.3 - 3), z: this.cam.z + this.az * o.s * 0.25, dist: this.cam.dist * 0.82, k: 4 };
  }
  focus(i, beads = []) { if (this.sel !== i && this.isles?.[i]) this.isles[i].bump = 1; this.sel = i; this.glad = new Set(beads); }

  /**
   * 接管主角与剑的姿态；返回 true 表示这一帧不用再走 hero.update（它会把人拦在岛上）。
   * 由 game.sim 在 sword.update 之前调用。
   */
  step(real) {
    if (!this.mode) return false; this.t += real;
    if (this.mode === 'cross') this.sail(real); else this.pose(real);
    return true;
  }
  sail(dt) {
    const G = this.G, h = G.hero, sw = G.sword, t = this.t, R = this.run, up = clamp01((t - 0.16) / 0.15), fall = ease.inQuad(up);
    sw.hold = 9; sw.overrideLen = this.L; sw.forced = { ang: this.a, pitch: lerp(-1.15, 0.026, fall), roll: this.port ? 0 : lerp(-HP, 0.62, fall), fan: up > 0 && up < 1 };
    if (up >= 1 && !this.hits) { this.hits = 1; G.view.shake(0.45); G.audio.play('slam'); for (const o of this.isles) if (o.q.ok) { G.fx.dust(o.dx, 0.8, o.dz, 7, 1); G.fx.burst(o.dx, 0.9, o.dz, { n: 8, color: 0xffffff, speed: [3, 8], up: [2, 7], size: [0.16, 0.34], shape: SH.star }); } for (const b of G.beads.list) b.e.sqV -= 9; }
    // 人
    const k0 = clamp01(t / 0.24); h.face = this.a; h.vx = h.vz = 0; let x = this.px - this.ax * (1 - k0) * 8, z = this.pz - this.az * (1 - k0) * 8, y = Math.sin(k0 * Math.PI) * 2; h.speedNow = k0 < 1 ? 12 : 0;
    if (R) {
      R.t += dt; const o = R.o, p = clamp01(R.t / R.T), s = o.s * p, j = clamp01((R.t - R.T) / 0.2); h.speedNow = 17;
      x = this.px + this.ax * s; z = this.pz + this.az * s; y = 0.95;
      // 踩着怪的脑袋过去
      for (const b of G.beads.list) { const d = Math.abs(s - b.z), w = b.size * 0.8 + 0.7; if (d < w) y = Math.max(y, 0.95 + b.size * 0.62 * Math.cos(d / w * HP)); if (d < 0.7 && !b.trod) { b.trod = true; b.e.sqV -= 14; b.pop = 0.6; G.audio.play('pick', { pitch: 1 + s * 0.02 }); } }
      if (j > 0) { x = lerp(x, o.x, j); z = lerp(z, o.z + 1.4 * o.k, j); y = lerp(y, 0.4, j) + Math.sin(j * Math.PI) * 2.6; h.speedNow = 0; }
      if (R.fn && R.t > R.T - 0.04) { const fn = R.fn; R.fn = null; fn(); }
      if (j >= 1 && !R.down) { R.down = true; o.bump = 1.4; G.fx.dust(x, 0.5, z, 12, 1.4); G.view.shake(0.25); }
    }
    h.x = x; h.z = z; h.y = y; h.animate(dt); h.x = this.px; h.z = this.pz; h.y = 0; // 剑钉在岸边，跑的只是人
    for (const o of this.isles) {
      const u = clamp01((t - 0.02 - o.i * 0.07) / 0.34), sel = o.i === this.sel; o.y = lerp(-15, 1, ease.outBack(u)) + (u >= 1 ? Math.sin(t * 1.3 + o.i * 2) * 0.12 : 0); o.lift = damp(o.lift, sel ? 0.55 : 0, 9, dt); o.bump = Math.max(0, o.bump - dt * 4);
      o.g.position.y = o.y + o.lift * 0.5; o.g.scale.setScalar(o.k * (1 + o.lift * 0.09 + Math.sin(o.bump * Math.PI) * 0.06)); if (o.sail) o.sail.rotation.z += dt * (sel ? 3 : 0.9);
      o.mat.userData.flash.value = o.q.ok ? 0 : o.flash - o.lift * 0.35;
      o.dock.position.set(o.dx, Math.min(0.42, o.y + 0.1), o.dz); o.flag.position.set(o.dx + (this.port ? -1.5 : 1.25), Math.min(0.4, o.y), o.dz + (this.port ? 0 : -1)); o.flag.rotation.y = Math.sin(t * 3 + o.i) * 0.25;
      if (o.sky.rocks && u >= 1 && Math.random() < dt * 2.4) o.rock = o.rock?.t < 0.5 ? o.rock : { t: 0, x: rand(-3, 3), z: rand(-1.5, 1.5) };
      if (o.rock && (o.rock.t += dt) >= 0.5 && !o.rock.hit) { o.rock.hit = true; G.fx.burst(o.x + o.rock.x, 0.8, o.z + o.rock.z, { n: 9, colors: [0xff8a2b, 0xffd23a, 0x5a3a52], speed: [2, 6], up: [2, 6], size: [0.16, 0.36] }); }
    }
    if (this.gap) this.gap.visible = t > 0.45 && Math.sin(t * 7) > -0.4;
    if (this.sel >= 0) for (const b of this.glad) b.pop = Math.max(b.pop, 0.35 + 0.35 * Math.sin(t * 8));
  }

  // ———————————— 断剑与庆功 ————————————
  openStage(mode) {
    const G = this.G, sw = G.sword, h = G.hero, res = G.game.result, win = mode === 'result'; this.begin(mode); this.res = res;
    G.world.group.visible = false; G.view.setLook({ sky: win ? 0xff7aa8 : 0x2b1c58, sun: 0xfff4e0, sunI: 2.3, hemiSky: 0xffffff, hemiGround: win ? 0xffa0c0 : 0x8a78d0, hemiI: 1.7, sunDir: [-0.35, 0.75, 1] });
    if (win) { this.skin = sw.mesh.skin; this.fake = sw.mesh.skin = Object.assign(Object.create(this.skin), { width: (this.skin.width ?? 1) * 1.5 }); }
    else { this.skin = sw.mesh.skin; const real = this.skin, step = [1, 0.96, 0.7, 0.86, 0.5, 0.6, 0.3, 0.34, 0.05]; this.fake = sw.mesh.skin = Object.assign(Object.create(real), { width: (real.width ?? 1) * 1.45, tip: 1.9, tipShape: () => 1, profile: (z, len) => { const q = real.profile?.(z, len) ?? 1, w0 = typeof q === 'number' ? q : q.w, x0 = typeof q === 'number' ? 0 : q.x, n = clamp(Math.round((z - this.cut) / Math.max(0.01, len - this.cut) * 8), 0, 8), w = z > this.cut ? step[n] : 1; return { w: w0 * w, x: x0 - (1 - w) * w0 }; } }); }
    this.back = this.backdrop(win); this.group.add(this.back); if (win) { this.moon(); this.perch = this.mesh(isleGeo(res.land), toonMat(), false); this.perch.scale.setScalar(0.42); this.group.add(this.perch); }
    h.visible(win); sw.heat = 0; sw.overrideLen = null; this.lids = new Set(); this.wink = G.beads.list.map(() => ({ t: rand(0.4, 2), w: rand(0.2, 1.4) }));
    if (res.foe) { const e = G.beads.dummy(res.foe.id); this.foe = { e, top: 14 }; } else this.foe = null;
    this.setStage(); sw.shown = this.L; sw.vel = 0; this.camera(win ? 1.25 : 1.12); this.hits = 0; this.conf = 0.3;
  }
  /** 平涂的背景：死了是夜里的斜纹，赢了是月亮后面转的光条 */
  backdrop(win) {
    const g = new THREE.PlaneGeometry(260, 200), m = new THREE.ShaderMaterial({ fog: false, uniforms: { uTime: shared.uTime, uC: { value: new THREE.Vector2() }, uH: { value: 4 }, uT: { value: 0 } },
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 vP; uniform float uTime, uH, uT; uniform vec2 uC; float e(float d){ float w = fwidth(d); return smoothstep(-w, w, d); }
        void main(){ vec3 c; vec2 p = vP - uC;
          ${win ? 'float a = atan(p.x, p.y) * 13.0 / 6.2831853 + uTime * 0.05; c = mix(vec3(1.0, 0.16, 0.36), vec3(1.0, 0.24, 0.44), e(abs(fract(a) - 0.5) - 0.25)); c = mix(vec3(1.0, 0.36, 0.52), c, e(length(p) - 11.5));'
    : `float s = abs(fract((vP.x + vP.y * 0.55) / 7.0 + uTime * 0.02) - 0.5) - 0.25; c = mix(vec3(0.024, 0.011, 0.098), vec3(0.032, 0.016, 0.125), e(s));
          float d = abs(p.y - p.x * 0.05) - uH * uT; float s2 = abs(fract((vP.x - vP.y * 0.3) / 3.4 - uTime * 0.06) - 0.5) - 0.25; vec3 b = mix(vec3(0.082, 0.038, 0.27), vec3(0.103, 0.05, 0.33), e(s2));
          c = mix(c, vec3(0.012, 0.006, 0.04), e(-(d - 0.55))); c = mix(c, b, e(-d));`}
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }` });
    this.own.push(g, m); const q = new THREE.Mesh(g, m); q.frustumCulled = false; q.position.z = -16; return q;
  }
  /** 劈成两半的月亮 */
  moon() {
    const g = this.moonG = new THREE.Group(), flat = (geo, c, z) => { const m = new THREE.MeshBasicMaterial({ color: c, fog: false }), q = new THREE.Mesh(geo, m); this.own.push(geo, m); q.position.z = z; return q; };
    this.halves = [-1, 1].map((s) => {
      const q = new THREE.Group(), a0 = s < 0 ? HP : -HP; q.add(flat(new THREE.CircleGeometry(6.32, 48, a0, Math.PI), INK, 0), flat(new THREE.CircleGeometry(6, 48, a0, Math.PI), 0xffd84a, 0.05));
      const rim = flat(new THREE.PlaneGeometry(0.32, 12.64), INK, 0); rim.position.x = -s * 0.16; q.add(rim);
      for (const [x, y, r] of s < 0 ? [[-3.2, 2.2, 0.95], [-1.6, -2.6, 0.7], [-4.2, -1.2, 0.5]] : [[2.4, 3, 0.7], [3.4, -0.8, 1.05], [1.5, -3.6, 0.55]]) { const c = flat(new THREE.CircleGeometry(r, 24), 0xf0ae2a, 0.08); c.position.x = x; c.position.y = y; q.add(c); }
      g.add(q); return q;
    }); g.position.z = -12; this.group.add(g);
  }
  setStage() {
    const G = this.G, h = G.hero, sw = G.sword, B = G.beads, L = B.list, win = this.mode === 'result', port = this.port, asp = innerWidth / innerHeight, low = !port && innerHeight < 480, X = 400, Y = 12, n = L.length;
    h.x = X; h.z = 0; h.y = Y; h.vx = h.vz = 0; h.scale = 1;
    let cam;
    if (win) { // 人站中间偏下，剑指天上的月亮缝
      const dist = port ? Math.max(33, 13.5 / (2 * TAN * asp)) : 27; h.scale = port ? 1.5 : 1.7; this.L = port ? 12.5 : 13; this.pitch = port ? -1.32 : -0.92; this.ang = HP; this.roll = HP;
      cam = port ? { x: X + 0.6, y: Y + 3.1, z: 0, dist, pitch: 0.03 } : { x: X - (low ? 5 : 4.6) * asp / 1.78, y: Y + 5.6, z: 0, dist, pitch: 0.03 };
      this.moonG.position.set(port ? X + 1.6 : X + 5.2, Y + (port ? 8.6 : 7.4), -12); this.moonG.scale.setScalar(port ? 0.86 : 1.2); this.perch.position.set(X, Y - 0.02, 0); this.back.material.uniforms.uC.value.set(this.moonG.position.x, this.moonG.position.y - Y - 6);
    } else { // 横屏剑横着，竖屏剑竖着，永远占满画面正中
      this.ang = port ? 0 : HP; this.pitch = port ? -HP : -0.045; this.roll = port ? 0 : HP; const [t0, t1] = this.room ?? [0.14, 0.66], mid = (t0 + t1) / 2; // 标题与底下那块牌子之间空出来的那段（占屏高的比例），剑摆在它正中
      const span = 17 + (this.foe ? 8.2 : 4.6);
      const dist = port ? 34 : Math.max(low ? 21 : 23, span / (2 * TAN * asp)); const tall = 2 * TAN * dist; this.L = port ? (t1 - t0) * tall - 3 : 17; this.top = port ? Y - this.L / 2 - 0.5 : Y;
      cam = port ? { x: X + 2.9, y: Y + (mid - 0.5) * tall, z: 0, dist, pitch: 0.02 } : { x: X + span / 2 - 1.9, y: Y + 1.5 + (mid - 0.5) * tall, z: 0, dist, pitch: 0.03 };
      this.back.material.uniforms.uC.value.set(0, port ? 1 : 1.5); this.back.material.uniforms.uH.value = port ? 6.6 : 3.7;
      this.cut = this.L - 1.5;
    }
    this.back.position.set(X, Y + (win ? 6 : 0), -16); if (win) this.back.material.uniforms.uC.value.x -= X;
    // 每颗分到一段剑身
    const z0 = this.L * (win ? 0.2 : 0.09), z1 = this.L * (win ? 0.95 : 0.9); let sum = 0; for (const b of L) sum += ROOM[b.lv - 1]; const per = (z1 - z0) / Math.max(sum, n ? 3.4 : 1), used = per * sum; let z = z0 + (z1 - z0 - used) * (win ? 0.6 : 0.5);
    this.cells = L.map((b) => { const w = per * ROOM[b.lv - 1], c = { z: z + w / 2, w, b, size: Math.min(w * 1.34, CAP[b.lv - 1] * (win ? 0.8 : 1)) }; z += w; return c; });
    this.cam = { yaw: 0, k: 7, ...cam }; G.view.override = { ...this.cam };
  }
  /** 面板告诉台子：上下各被占到哪儿（占屏高的比例） */
  fit(a, b) { this.room = [a, b]; if (this.mode === 'dead') this.setStage(); }
  /** 选中第 i 颗 */
  hold(i) { if (this.sel !== i) { this.sel = i; const b = this.G.beads.list[i]; if (b) { b.e.sqV -= 10; b.pop = 0.8; } } }
  pose(dt) {
    const G = this.G, h = G.hero, sw = G.sword, t = this.t, win = this.mode === 'result', L = G.beads.list; sw.hold = 9; sw.overrideLen = this.L; sw.forced = { ang: this.ang, pitch: this.pitch, roll: this.roll };
    if (win) {
      const u = ease.outCubic(clamp01((t - 0.25) / 0.7)); this.halves.forEach((q, i) => { const s = i ? 1 : -1; q.position.set(s * (0.2 + 1.1 * u), s * 0.7 * u, 0); q.rotation.z = -s * 0.1 * u + Math.sin(t * 0.9 + i) * 0.01; });
      h.face = 0.5; h.speedNow = 0; h.iframe = 0; h.animate(dt); h.head.rotation.x = -0.3; sw.forced.pitch += Math.sin(t * 2.2) * 0.02;
      if (!this.hits) { this.hits = 1; G.ui.flash('#fff', 0.35); G.view.shake(0.5); }
      if ((this.conf -= dt) <= 0) { this.conf = 0.1; const w = this.port ? 7 : 15; G.fx.burst(this.cam.x + rand(-w, w), this.cam.y + 10, rand(-3, 2), { n: 2, colors: [0xffd21f, 0x4be07f, 0x4aa3ff, 0xffffff, 0xa566ff], speed: [0.5, 2.5], up: [-3, 0], size: [0.2, 0.34], shape: pickShape(), g: 3.2, drag: 1.2, life: [3, 4] }); }
      L.forEach((b, i) => { b.hop = Math.max(0, Math.sin(t * 5 - i * 0.7)); });
    } else {
      // 断剑"哐"地砸进画面，上面的怪跟着一震
      const u = clamp01(t / 0.2), y0 = this.top; h.y = y0 + (1 - ease.inQuad(u)) * 11; if (u >= 1 && !this.hits) { this.hits = 1; G.view.shake(0.5); G.audio.play('slam'); for (const b of L) b.e.sqV -= rand(8, 14); }
      this.back.material.uniforms.uT.value = ease.outBack(clamp01((t - 0.12) / 0.22));
      if (u >= 1) h.y = y0 + Math.sin(t * 1.4) * 0.1;
    }
    // 眨眼、扭一扭
    L.forEach((b, i) => {
      const w = (this.wink[i] ??= { t: 1, w: 1 }), name = b.e.arch.name, shut = this.lids.has(name); w.t -= dt; w.w -= dt;
      if (w.t < 0) { w.t = shut ? rand(1.1, 3.4) : 0.13; const to = shut ? name.slice(0, -1) : name + '_', A = G.arch; if (!A.has(to)) A.define(to, () => shutEyes(this.geo(name)), { ...A.defs.get(name).opts, max: 12 }); if (!shut) this.lids.add(to); b.e.arch = A.get(to); }
      if (w.w < 0) { w.w = rand(0.5, 1.7) * (i === this.sel ? 0.45 : 1); b.e.sqV += rand(-9, 9); }
    });
  }
  /** 仇人站的地方 */
  get foeAt() { return this.port ? [406.2, 13.2] : [400 + this.L + 3.7, 12]; }

  // ———————————— 画 ————————————
  put(e, x, y, z, size, ang = 0, tilt = 0, sq = 1, flash = 0, tint = WHITE) {
    const b = e.arch.box, H = Math.max(b.max.y, (b.max.x - b.min.x) * 0.8, (b.max.z - b.min.z) * 0.8), k = size / H, w = 1 / Math.sqrt(sq); e.arch.dyn.push(M.compose(P.set(x, y, z), Q.setFromEuler(E.set(0, ang, tilt)), S.set(k * w, k * sq, k * w)), null, flash, tint); return b.max.y * k;
  }
  /** 由 game.draw 在画剑上的怪之前调用 */
  render() {
    const G = this.G, A = G.arch, B = G.beads, t = this.t; if (!this.mode) return;
    if (this.mode === 'cross') {
      B.cells.length = Math.min(B.cells.length, B.list.length); for (const c of B.cells) if (c.b) { c.b.size = Math.min(DECK[c.b.lv - 1], c.w * 1.2); c.w *= 0.5; } // 空孔不画；怪按级定个头，别挡住后面的岛
      for (const o of this.isles) {
        const s = o.sky, tint = o.q.ok ? WHITE : DIM; if (o.y < -12) continue;
        for (const p of o.pets) {
          const f = (t * 1.7 * p.v * (s.rate ?? 1) + p.t) % 1, u = Math.min(1, f * 1.5), hop = Math.sin(u * Math.PI) * 0.55 * (s.hop ?? 1) * (o.i === this.sel ? 1.5 : 1), sq = u >= 1 ? 0.86 + (f - 0.667) * 0.4 : 1.06, x = o.x + p.x * o.k, z = o.z + p.z * o.k, y = o.g.position.y + hop + (s.up ?? 0), size = p.size * o.k;
          const top = this.put(p.e, x, y, z, size, p.a + Math.sin(t + p.t) * 0.35, 0, sq, s.glow ? 0.35 + 0.2 * Math.sin(t * 5 + p.t) : 0, tint);
          if (s.crown) A.get('beadcrown').dyn.push(M.compose(P.set(x, y + top * 0.95, z), Q.identity(), S.setScalar(size * 0.45)), null, 0, tint);
          if (s.blade) A.get('tipblade').dyn.push(M.compose(P.set(x + size * 0.45, y + size * 0.5, z + 0.2), Q.setFromEuler(E.set(-0.9, 0.9, 0)), S.setScalar(size * 0.75)), null, 0.1, tint);
        }
        if (o.rock && o.rock.t < 0.5) { const k = 1 - o.rock.t / 0.5; A.get('meteor').dyn.push(M.compose(P.set(o.x + o.rock.x + k * 5, 0.8 + k * 13, o.z + o.rock.z), Q.setFromEuler(E.set(t * 7, t * 5, 0)), S.setScalar(0.7)), null, 0.2, tint); }
      }
      return;
    }
    B.cells.length = 0; if (this.mode === 'dead') { G.sword.mesh.mat.uniforms.uTip.value = 9; G.sword.mesh.hilt.scale.multiplyScalar(1.35); } // 断口上没有剑尖那道亮；剑画宽了，柄跟着大一号
    this.cells.forEach((c, i) => { const b = c.b, on = i === this.sel; c.k = damp(c.k ?? 1, on ? 1.2 : 1, 12, 0.016); b.z = c.z; b.size = c.size * c.k * (1 + (b.hop ?? 0) * 0.06); B.cells.push({ z: c.z, w: c.w * 0.42, b }); });
    const F = this.foe; if (F && this.mode === 'dead') {
      const [x, y] = this.foeAt, u = ease.outBack(clamp01((t - 0.35) / 0.3)), size = this.port ? 2.6 : 3.4, hop = Math.abs(Math.sin(t * 4.2)); if (u <= 0) return;
      F.top = y + 0.3 - size * 0.55 + this.put(F.e, x + (1 - u) * 6, y - size * 0.55 + hop * 0.35, 1, size, -0.35 + Math.sin(t * 2.1) * 0.15, Math.sin(t * 4.2) * 0.08, 0.92 + hop * 0.14);
      C.set(TIERS[G.sword.tier].edge); A.get('tipblade').dyn.push(M.compose(P.set(x + (1 - u) * 6 + size * 0.42, y + hop * 0.5, 1.6), Q.setFromEuler(E.set(-1.05 + Math.sin(t * 4.2) * 0.16, HP * 0.9, 0)), S.setScalar(size * 0.6)), null, 0.1 + 0.15 * Math.sin(t * 6), C);
    }
  }
}
const SHAPES = [SH.shard, SH.leaf, SH.star]; const pickShape = () => SHAPES[(Math.random() * 3) | 0];
