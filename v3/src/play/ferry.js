// 一局之间的戏台：渡口把剑架成桥，倒下后断剑横在眼前、怪还活着，通关举着剑庆功。
// 这里只管台上有什么、镜头摆哪；字和点击在 ui/journey.js，它每帧来问 signAt / tipAt / zoneAt：某样东西落在屏幕哪儿。
import * as THREE from 'three';
import { KIND_OF, FOOD } from '../content/kinds.js';
import { roundPlan } from '../content/swords.js';
import { merge, box, cyl, cone, sph } from '../render/geo.js';
import { shared, toonMat, toonMesh } from '../render/toon.js';
import { SH } from '../render/fx.js';
import { clamp, clamp01, damp, ease, lerp, pick, rand } from '../core/util.js';

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), P = new THREE.Vector3(), S = new THREE.Vector3(), WHITE = new THREE.Color(1, 1, 1), DIM = new THREE.Color(0x7a68b0);
const HP = Math.PI / 2, TAN = Math.tan(19 * Math.PI / 180), INK = 0x1d1238;

/** 各岛的门面：[原型, x, z, 倍率, 朝向]。原型就是岛上能砍的那些东西，缩小了摆上去 */
const MARKS = {
  s1: [['p_mill', -1.3, -1, 0.66, 0.3], ['hut', 1.9, -1.4, 0.44, -0.5], ['tree', 3.3, 0.1, 0.52, 0], ['tree', -3.4, 0.4, 0.44, 2], ['bush', 0.6, 0.2, 0.7, 0]],
  s2: [['p_elf', 0.3, -1.4, 0.6, 0], ['p_shroomA', -2.7, -0.3, 0.9, 0.4], ['p_shroomB', 2.9, 0, 0.86, 1], ['p_dusk', 2.2, -2.2, 0.66, 2]],
  s3: [['p_sphinx', 0.9, -1.2, 0.62, -0.55], ['p_obel', -2.2, -1.5, 0.52, 0.3], ['p_cact', 3.5, 0.5, 0.62, 0.2], ['p_col', -3.3, 0.5, 0.36, 0]],
  s4: [['p_tomb', 0.2, -1.6, 0.62, 0.1], ['p_swb', -2.5, -0.2, 1.05, 0.4], ['p_sw', 2.8, 0, 0.95, -0.4], ['p_pine', 3.4, -1.4, 0.72, 0], ['p_pine', -3.2, -1.7, 0.62, 1]],
  s5: [['p_king', 0, -1.4, 0.66, 0], ['p_tower', -2.6, -1.1, 0.46, 0.2], ['p_tower', 2.6, -1.1, 0.46, -0.2], ['p_watch', 1.5, -2.4, 0.62, 0], ['p_braz', -1.5, 1.5, 0.55, 0], ['p_braz', 1.5, 1.5, 0.55, 0]],
};
const ROOM = [1, 1.35, 1.8, 2.35], CAP = [1.75, 2.35, 3.1, 4], DECK = [2, 2.7, 3.4, 4.2]; // 小、大、巨、王：断剑上占多宽、最大画多大；剑桥上最大画多大
const JAG = [1, 0.96, 0.7, 0.86, 0.5, 0.6, 0.3, 0.34, 0.05]; // 断口：最后一截剑身的宽窄
const SNAP = [[0.05, 1], [0.3, 1.1], [0.5, 0.92], [0.62, 1.08], [0.72, 0.8], [0.8, 0.92], [0.9, 0.55], [0.98, 0.5], [1, 0.02]]; // 圆身子的断口：[多远, 多粗]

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
    G.bus.on('state', ({ state }) => { if (state === 'cross') this.openCross(); else if (state === 'dead' || state === 'result') this.openStage(state); else if (this.mode) this.stop(); });
  }
  /** 窗口变了就重摆（面板的 layout 会叫它） */
  relayout() { if (this.mode === 'cross') this.setCross(); else if (this.mode) this.setStage(); }
  get port() { return innerHeight > innerWidth * 1.05; }

  begin(mode) {
    this.stop(); const G = this.G, sw = G.sword; this.mode = mode; this.t = 0; this.run = null; this.sel = -1; this.glad = new Set(); this.own = [];
    this.group = new THREE.Group(); G.view.scene.add(this.group); G.time.reset(); Object.assign(G.hero, { pose: null, iframe: 0, flash: 0, dash: null, frozen: false });
    Object.assign(sw, { swing: null, finale: null, queue: 0 }); sw.trail.clear(); sw.trail2.clear(); sw.visible(true); G.ui.showView.clear(); // 打架时的横幅别带到台上来
  }
  stop() {
    const G = this.G, sw = G.sword; if (!this.mode) return; this.mode = null;
    G.view.scene.remove(this.group); for (const g of this.own) g.dispose(); this.group = null; this.undress();
    for (const b of G.crew.list) if (b.e.arch.name.endsWith('_')) b.e.arch = G.arch.get(b.e.arch.name.slice(0, -1));
    G.world.group.visible = true; sw.shown = sw.len; sw.vel = 0; sw.overrideLen = sw.forced = null; G.hero.y = 0;
  }
  mesh(geo, mat, own = true) { if (own) this.own.push(geo); const m = toonMesh(geo, { mat }); m.traverse((o) => { o.frustumCulled = false; }); return m; }
  geo(id) { const d = this.G.arch.defs.get(id); return (d.geo ??= d.build()); }
  // —— 给面板用的屏幕坐标 ——
  scr(x, y, z, o = {}) { const v = this.G.view; v.camera.updateMatrixWorld(); return v.toScreen(x, y, z, o); }
  /** 岛的牌子该挂在哪：横屏在岛头顶，竖屏在岛右侧 */
  signAt(q) { return this.port ? this.scr(q.x + 3.6 * q.k, 1, q.z) : this.scr(q.x, Math.max(q.y, -4) + (q.q.final ? 8.4 : 5.9) * q.k, q.z); }
  /** 手指点在哪座岛上（没点着返回 -1） */
  isleAt(px, py) { let best = -1, bd = 1e9; for (const o of this.isles) { const c = this.scr(o.x, 1, o.z), r = Math.abs(this.scr(o.x + 5 * o.k, 1, o.z).x - c.x), d = Math.hypot(c.x - px, (c.y - py) * 1.1); if (d < r && d < bd) { bd = d; best = o.i; } } return best; }
  /** 剑尖（冲过头的那一下不算） */
  tipAt() { const L = Math.min(this.G.sword.shown, this.L) + 0.5; return this.scr(this.px + this.ax * L, 0.4, this.pz + this.az * L); }
  /** 断剑上第 i 种占的那一段：中心、长、粗（像素） */
  zoneAt(i) {
    const z = this.zones[i], B = this.G.crew, at = (v) => { const p = B.onBlade(v); return this.scr(p.x, p.y, p.z); }, a = at(z.a), b = at(z.b), len = Math.hypot(b.x - a.x, b.y - a.y);
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, len, fat: len / (z.b - z.a) * z.size };
  }

  // ———————————— 渡口 ————————————
  openCross() {
    const G = this.G, D = G.world.decor; this.begin('cross');
    this.isles = G.game.isles.map((q, i) => {
      const o = { q, i, g: new THREE.Group(), mat: toonMat(), y: -16, lift: 0, bump: 0, pets: [] }, L = q.def; this.group.add(o.g);
      o.mat.userData.flashColor.value.set(0x8a78d8); o.flash = q.ok ? 0 : 0.6;
      o.g.add(this.mesh(isleGeo(L), o.mat, false));
      for (const [id, x, z, s, r] of MARKS[L.id]) { const m = this.mesh(this.geo(id), o.mat, false); m.position.set(x, 0, z); m.rotation.y = r; m.scale.setScalar(s); o.g.add(m); if (id === 'p_mill') { const w = o.sail = this.mesh(this.geo('p_sail'), o.mat, false); w.position.set(x + Math.sin(r) * 2.35 * s, 5.4 * s, z + Math.cos(r) * 2.35 * s); w.rotation.set(0, r, 0, 'YXZ'); w.scale.setScalar(s); o.g.add(w); } }
      this.crowd(o); return o;
    });
    // 远处的浮岛会和这三座混在一起，先收了
    for (const m of D?.group.children ?? []) if (m.instanceMatrix && m.instanceMatrix === D.islets?.instanceMatrix) m.visible = false;
    if (this.isles[0].q.final) this.dusk();
    G.hero.visible(true); G.hero.scale = 1.62; G.hero.speedNow = 0; for (const b of G.crew.list) b.trod = false; G.ui.flash('#fff', 0.24); G.audio.play('ferry');
    this.setCross(); this.camera(1.3); this.hits = 0; this.said = false;
  }
  /** 岛上站着的怪：能串到的每样至少一只，外来的站最前面 */
  crowd(o) {
    const q = o.q, ids = q.kinds.map((k) => q.def.table.find((e) => KIND_OF[e.id] === k)?.id ?? FOOD[k]), n = Math.max(4, ids.length), big = q.final ? 1.35 : 1.3;
    const add = (id, x, z, k) => o.pets.push({ e: this.G.crew.dummy(id), x, z, size: big * k, t: rand(9), v: rand(0.8, 1.25), a: rand(-0.5, 0.5) });
    for (let i = 0; i < n; i++) { const u = i / (n - 1) - 0.5; add(ids[i % ids.length], u * 6.4, 1.75 - Math.abs(u) * 1.5 + (i % 2 ? 0.5 : -0.15), 1); }
    if (q.guest) add(FOOD[q.guest], 1.2, 2.7, 1.25);
  }
  /** 最后一站：天先变了颜色，月亮已经在那儿了 */
  dusk() {
    const G = this.G, D = G.world.decor, L = this.isles[0].q.def, s = L.sky, V = G.view, dome = D.group.children.find((m) => m.material?.uniforms?.uD0)?.material.uniforms; if (!dome || G.stage.def.id === L.id) return;
    dome.uD0.value.set(s.haze); dome.uD1.value.set(s.mid); dome.uD2.value.set(s.top); D.haze.value.set(s.haze); D.uDawn.value = 1; dome.uLow.value.set(s.low); dome.uStar.value = 1; if (dome.uSun) dome.uSun.value.w = -1; // 原来的太阳落了，免得天上两个月亮
   
    const u = D.seaMat.uniforms; u.uBase.value.set(s.sea.base); u.uShade.value.set(s.sea.shade); u.uPuff.value.set(s.sea.puff); u.uLight.value.set(s.sea.light);
    V.setLook({ ...L.look, sunDir: [-0.4, 1, 0.6] }); D.addMoon({ az: this.port ? 0.05 : 0.215, el: this.port ? 0.1 : 0.125, dist: 430, r: this.port ? 92 : 68 });
  }
  setCross() {
    const G = this.G, port = this.port, asp = innerWidth / innerHeight, last = this.isles.at(-1), fin = last.q.final, W = G.world;
    // 横屏从侧面看，剑是一把横尺；竖屏从背后看，剑往画面上方伸
    const a = port ? Math.PI : HP, r = W.edge(a) - 0.9, ax = port ? 0 : 1, az = port ? -1 : 0, D = fin ? (port ? 26 : 25) : port ? 33 : 34, k = fin ? (port ? 1.3 : 1.55) : port ? 0.84 : 1;
    const len = G.sword.len, unit = fin ? D / Math.max(len, 4) : D / last.q.need; this.a = a; this.ax = ax; this.az = az; this.px = Math.sin(a) * r; this.pz = Math.cos(a) * r;
    for (const o of this.isles) o.s = fin ? D : Math.max(o.q.need * unit, D * 0.29); if (this.isles[2]) this.isles[1].s = clamp(this.isles[1].s, this.isles[0].s + 9.6 * k, D - (port ? 12.5 : 10.4) * k); // 按远近摆，但谁也别挡着谁
    // 剑按比例画；够得着的一定搭上码头，够不着的一定露出缺口
    let L = len * unit; for (const o of this.isles) L = o.q.ok ? Math.max(L, o.s + 1.3) : Math.min(L, o.s - 1.7);
    this.L = Math.min(L, D * 1.17); const was = G.sword.len - (G.run.gain ?? 0); let L0 = was * unit; for (const o of this.isles) if (o.q.ok && !fin && was < o.q.need) L0 = Math.min(L0, o.s - 1.7); this.L0 = clamp(L0, D * 0.2, this.L); // 终结斩点出来的那一截：剑先搭到原来的长度，再当着面伸出去
    for (const o of this.isles) {
      const off = 3.7 * k + (fin ? 2.1 : port ? 1.9 : 2.6 + o.i * 0.6), bx = -az, bz = -ax; // 岛在剑桥的里侧（横屏是远处，竖屏是右边）
      o.k = k; o.x = this.px + ax * o.s + bx * off; o.z = this.pz + az * o.s + bz * off; o.g.scale.setScalar(k); o.g.position.set(o.x, o.y, o.z);
      if (o.dock) this.group.remove(o.dock, o.flag); const long = off - (port ? 3.6 : 2.9) * k + 0.5;
      o.dock = this.mesh(pier(Math.max(1.6, long)), o.mat); o.dock.rotation.y = port ? -HP : 0; o.flag = this.mesh(flag(o.q.ok ? 0x3fd07a : 0xff4a5a), toonMat()); this.group.add(o.dock, o.flag);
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
      : { x: mid + (fin ? 1.5 : 1.4), y: (fin ? 6.8 : 5.4) + (innerHeight < 480 ? 1.2 : 0), // 矮屏上牌子占得多，台面往下让一让
         z: this.pz - 3, dist: Math.max(fin ? 33 : 37, (D + (fin ? 13 : 14)) / (2 * TAN * asp)), pitch: fin ? 0.13 : 0.26, yaw: 0, k: 7 };
    G.view.override = { ...this.cam };
  }
  /** 直接把镜头放到位（k 倍远处起步，剩下的交给阻尼） */
  camera(k = 1) { const v = this.G.view, c = this.cam; v.focus.set(c.x, c.y, c.z); v.dist = c.dist * k; v.pitch = c.pitch; v.yaw = c.yaw; v.punch = v.trauma = 0; }

  /** 选定：踩着剑跑过去，将近落地时叫 fn 转场 */
  go(i, fn) {
    const o = this.isles[i], G = this.G; if (this.run || !o?.q.ok) return; this.run = { o, t: 0, T: 0.3 + o.s * 0.011, fn }; o.bump = 1;
    G.audio.play('thrust', { len: 16 }); G.view.override = { ...this.cam, x: this.port ? this.px + 5 : this.cam.x + o.s * 0.3 - 3, z: this.cam.z + this.az * o.s * 0.25, dist: this.cam.dist * 0.82, k: 4 };
  }
  /** 等不及的再点一下：直接落地 */
  hurry() { if (this.run) this.run.t = Math.max(this.run.t, this.run.T - 0.04); }
  /** 看中第 i 座；kinds 是这座岛上有、剑上也住着的种 */
  focus(i, kinds = []) { if (this.sel !== i) this.isles[i].bump = 1; this.sel = i; this.glad = new Set(kinds); }

  /** 接管主角与剑的姿态；返回 true 表示这一帧不用再走 hero.update（它会把人拦在岛上）。由 game.sim 在 sword.update 之前调用 */
  step(real) {
    if (!this.mode) return false; this.t += real;
    if (this.mode === 'cross') this.sail(real); else this.pose(real);
    return true;
  }
  /** 多出来的那一截伸出去几成了 */
  get out() { return ease.outCubic(clamp01((this.t - 0.6) / 0.45)); }
  sail(dt) {
    const G = this.G, h = G.hero, sw = G.sword, L = G.crew.list, t = this.t, R = this.run, up = clamp01((t - 0.16) / 0.15), fall = ease.inQuad(up);
    sw.overrideLen = lerp(this.L0, this.L, this.out); if (t > 0.6 && this.L - this.L0 > 0.4 && !this.said) { this.said = true; G.audio.play('thrust', { len: 9 }); sw.flash = 1; G.view.shake(0.2); } sw.forced = { ang: this.a, pitch: lerp(-1.15, 0.026, fall), roll: this.port ? 0 : lerp(-HP, 0.62, fall), fan: up > 0 && up < 1 };
    if (up >= 1 && !this.hits) { this.hits = 1; G.view.shake(0.45); G.audio.play('slam'); for (const o of this.isles) if (o.q.ok) { G.fx.dust(o.dx, 0.8, o.dz, 7, 1); G.fx.burst(o.dx, 0.9, o.dz, { n: 8, color: 0xffffff, speed: [3, 8], up: [2, 7], size: [0.16, 0.34], shape: SH.star }); } for (const b of L) b.e.sqV -= 9; }
    // 人
    const k0 = clamp01(t / 0.24); h.face = this.a; h.vx = h.vz = 0; let x = this.px - this.ax * (1 - k0) * 8, z = this.pz - this.az * (1 - k0) * 8, y = Math.sin(k0 * Math.PI) * 2; h.speedNow = k0 < 1 ? 12 : 0;
    if (R) {
      R.t += dt; const o = R.o, p = clamp01(R.t / R.T), s = o.s * p, j = clamp01((R.t - R.T) / 0.2); h.speedNow = 17;
      x = this.px + this.ax * s; z = this.pz + this.az * s; y = 0.95;
      // 踩着怪的脑袋过去
      for (const b of L) { const d = Math.abs(s - b.z), w = b.size * 0.8 + 0.7; if (d < w) y = Math.max(y, 0.95 + b.size * 0.62 * Math.cos(d / w * HP)); if (d < 0.7 && !b.trod) { b.trod = true; b.e.sqV -= 14; b.pop = 0.6; G.audio.play('pick', { pitch: 1 + s * 0.02 }); } }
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
    }
    if (this.gap) this.gap.visible = t > 0.45 && Math.sin(t * 7) > -0.4;
    if (this.sel >= 0) for (const b of L) if (this.glad.has(b.k)) b.pop = Math.max(b.pop, 0.35 + 0.35 * Math.sin(t * 8));
  }

  // ———————————— 断剑与庆功 ————————————
  openStage(mode) {
    const G = this.G, sw = G.sword, win = mode === 'result'; this.begin(mode); this.win = win;
    G.world.group.visible = false; G.view.setLook({ sky: win ? 0xff7aa8 : 0x2b1c58, sun: 0xfff4e0, sunI: 2.3, hemiSky: 0xffffff, hemiGround: win ? 0xffa0c0 : 0x8a78d0, hemiI: 1.7, sunDir: [-0.35, 0.75, 1] });
    this.back = this.backdrop(win); this.group.add(this.back); if (win) { this.moon(); this.perch = this.mesh(isleGeo(G.stage.def), toonMat(), false); this.perch.scale.setScalar(0.42); this.group.add(this.perch); }
    G.hero.visible(win); sw.heat = 0; this.wink = G.crew.list.map(() => ({ t: rand(0.4, 2), w: rand(0.2, 1.4) })); this.took = null;
    this.setStage(); this.dress(); sw.shown = this.L; sw.vel = 0; this.camera(win ? 1.25 : 1.12); this.hits = 0; this.conf = 0.3;
  }
  /** 台上的剑画宽一些；倒下时剑身最后一截改成断口 */
  dress() {
    this.undress(); const m = this.G.sword.mesh, real = this.skin = m.skin, wide = Math.min((real.width ?? 1) * 1.45, real.round ? 1.5 : 9), fake = this.fake = m.skin = Object.assign(Object.create(real), { width: wide }), cut = this.win ? 1e9 : this.cut;
    if (!this.win) {
      const jag = (z, len) => (z > cut ? JAG[clamp(Math.round((z - cut) / Math.max(0.01, len - cut) * 8), 0, 8)] : 1);
      fake.tip = 1.9; fake.tipShape = () => 1; fake.profile = (z, len) => { const q = real.profile?.(z, len) ?? 1, w0 = typeof q === 'number' ? q : q.w, x0 = typeof q === 'number' ? 0 : q.x, w = jag(z, len); return { w: w0 * w, x: x0 - (1 - w) * w0 }; };
    }
    if (!real.round) return;
    // 圆身子：压扁一点，怪才露得出来；断口是齐根掰断的，粗细到头还在
    const { sec } = roundPlan(real, 6, 0.3); fake.round = { ...real.round, flat: Math.min(real.round.flat ?? 1, 0.3), plan: (len, hw, u) => {
      const n = real.round.plan(len, hw, u); if (cut > len) return n; let i = 1; while (i < n && sec[i * 3] < cut) i++; const r = Math.min(hw, sec[i * 3 - 2]);
      SNAP.forEach(([z, w], q) => { const o = (i + q) * 3; sec[o] = cut + (len - cut) * z; sec[o + 1] = r * w; sec[o + 2] = 0; }); return i + SNAP.length;
    } };
    if (m.dress) m.dress.def = fake.round;
  }
  undress() { const m = this.G.sword.mesh; if (this.fake && m.dress?.hm) m.dress.hm.visible = true; if (this.fake && m.skin === this.fake) { m.skin = this.skin; if (m.dress) m.dress.def = this.skin.round; } this.skin = this.fake = null; }
  /** 平涂的背景：倒下是夜里的斜纹，赢了是月亮后面转的光条 */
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
    const G = this.G, h = G.hero, L = [...G.crew.list].sort((a, b) => a.seat - b.seat || a.r - b.r || a.j - b.j), win = this.win, port = this.port, asp = innerWidth / innerHeight, low = !port && innerHeight < 480, X = 400, Y = 12, n = L.length;
    h.x = X; h.z = 0; h.y = Y; h.vx = h.vz = 0; h.scale = 1;
    let cam;
    if (win) { // 人站中间偏下，剑指天上的月亮缝
      const dist = port ? Math.max(33, 13.5 / (2 * TAN * asp)) : 27; h.scale = port ? 1.5 : 1.7; this.L = port ? 12.5 : 13; this.pitch = port ? -1.32 : -0.92; this.ang = HP; this.roll = HP;
      cam = port ? { x: X + 0.6, y: Y + (asp > 0.6 ? 1.5 : 3.1), z: 0, dist: dist * (asp > 0.6 ? 1.16 : 1), pitch: 0.03 } : { x: X - (low ? 5 : 4.6) * asp / 1.78, y: Y + 5.6, z: 0, dist, pitch: 0.03 };
      this.moonG.position.set(port ? X + 1.6 : X + 5.2, Y + (port ? 8.6 : 7.4), -12); this.moonG.scale.setScalar(port ? 0.86 : 1.2); this.perch.position.set(X, Y - 0.02, 0); this.back.material.uniforms.uC.value.set(this.moonG.position.x - X, this.moonG.position.y - Y - 6);
    } else { // 横屏剑横着，竖屏剑竖着，永远占满画面正中
      this.ang = port ? 0 : HP; this.pitch = port ? -HP : -0.045; this.roll = port ? 0 : HP; const [t0, t1] = this.room ?? [0.14, 0.66], mid = (t0 + t1) / 2, span = 19.4; // room：标题与底下按钮之间空出来的那段（占屏高的比例），剑摆在它正中
      const dist = port ? 34 : Math.max(low ? 21 : 23, span / (2 * TAN * asp)), tall = 2 * TAN * dist; this.L = port ? (t1 - t0) * tall - 3 : 17; this.top = port ? Y - this.L / 2 - 0.5 : Y;
      cam = port ? { x: X + 2.2, y: Y + (mid - 0.5) * tall, z: 0, dist, pitch: 0.02 } : { x: X + span / 2 - 1.5, y: Y + 1.5 + (mid - 0.5) * tall, z: 0, dist, pitch: 0.03 };
      this.back.material.uniforms.uC.value.set(0, port ? 1 : 1.5); this.back.material.uniforms.uH.value = port ? 6.6 : 3.7; this.cut = this.L - 1.5;
    }
    this.back.position.set(X, Y + (win ? 6 : 0), -16);
    // 一种一段，段与段之间留条缝
    const z0 = this.L * (win ? 0.2 : 0.09), z1 = this.L * (win ? 0.95 : 0.9), seats = [...new Set(L.map((b) => b.seat))], slack = 0.7 * Math.max(0, seats.length - 1); let sum = slack; for (const b of L) sum += ROOM[b.r];
    const per = Math.min((z1 - z0) / Math.max(sum, n ? 3.4 : 1), 3.2), used = per * sum; let z = z0 + (z1 - z0 - used) * (win ? 0.6 : 0.5), was = null; this.zones = [];
    this.cells = L.map((b) => {
      const w = per * ROOM[b.r], size = Math.min(w * 1.34, CAP[b.r] * (win ? 0.8 : 1)); if (was !== null && b.seat !== was) z += per * 0.7;
      if (b.seat !== was) this.zones.push({ seat: b.seat, a: z, b: z, size: 0 }); was = b.seat; const Z = this.zones.at(-1), c = { z: z + w / 2, w, b, size }; z += w; Z.b = z; Z.size = Math.max(Z.size, size); return c;
    });
    this.cam = { yaw: 0, k: 7, ...cam }; G.view.override = { ...this.cam };
  }
  /** 面板告诉台子：上下各被占到哪儿（占屏高的比例） */
  fit(a, b) { this.room = [a, b]; if (this.mode === 'dead') this.setStage(); }
  /** 从头演一遍（看完结局才轮到它） */
  replay() { if (this.mode) { this.t = this.hits = 0; } }
  /** 看中第 i 段 */
  hold(i) { if (this.sel === i) return; this.sel = i; const s = this.zones[i]?.seat; for (const b of this.G.crew.list) if (b.seat === s) { b.e.sqV -= 10; b.pop = 0.6; } }
  /** 带走第 i 段里个头最大的那只：它跳到眼前，别的留在断剑上 */
  take(i) { const s = this.zones[i].seat; this.took = { c: this.cells.filter((c) => c.b.seat === s).at(-1), t: 0 }; }
  pose(dt) {
    const G = this.G, h = G.hero, sw = G.sword, t = this.t, win = this.win, L = G.crew.list; if (sw.mesh.skin !== this.fake) this.dress(); // 台上换了剑
    if (sw.mesh.dress?.hm) sw.mesh.dress.hm.visible = false; // 光剑外头那圈光会把怪照成一片白
    sw.overrideLen = this.L; sw.forced = { ang: this.ang, pitch: this.pitch, roll: this.roll };
    if (win) {
      const u = ease.outCubic(clamp01((t - 0.25) / 0.7)); this.halves.forEach((q, i) => { const s = i ? 1 : -1; q.position.set(s * (0.2 + 1.1 * u), s * 0.7 * u, 0); q.rotation.z = -s * 0.1 * u + Math.sin(t * 0.9 + i) * 0.01; });
      h.face = 0.5; h.speedNow = 0; h.iframe = 0; h.animate(dt); h.head.rotation.x = -0.3; sw.forced.pitch += Math.sin(t * 2.2) * 0.02;
      if (!this.hits) { this.hits = 1; G.ui.flash('#fff', 0.35); G.view.shake(0.5); }
      if ((this.conf -= dt) <= 0) { this.conf = 0.1; const w = this.port ? 7 : 15; G.fx.burst(this.cam.x + rand(-w, w), this.cam.y + 10, rand(-3, 2), { n: 2, colors: [0xffd21f, 0x4be07f, 0x4aa3ff, 0xffffff, 0xa566ff], speed: [0.5, 2.5], up: [-3, 0], size: [0.2, 0.34], shape: pick([SH.shard, SH.leaf, SH.star]), g: 3.2, drag: 1.2, life: [3, 4] }); }
    } else {
      // 断剑"哐"地砸进画面，上面的怪跟着一震
      const u = clamp01(t / 0.2), y0 = this.top; h.y = y0 + (1 - ease.inQuad(u)) * 11; if (u >= 1 && !this.hits) { this.hits = 1; G.view.shake(0.5); G.audio.play('slam'); for (const b of L) b.e.sqV -= rand(8, 14); }
      this.back.material.uniforms.uT.value = ease.outBack(clamp01((t - 0.12) / 0.22)); if (u >= 1) h.y = y0 + Math.sin(t * 1.4) * 0.1;
      if (this.took) this.took.t += dt;
    }
    // 眨眼、扭一扭
    const s = this.zones[this.sel]?.seat;
    L.forEach((b, i) => {
      const w = (this.wink[i] ??= { t: 1, w: 1 }), name = b.e.arch.name, shut = name.endsWith('_'); w.t -= dt; w.w -= dt;
      if (w.t < 0) { w.t = shut ? rand(1.1, 3.4) : 0.13; const to = shut ? name.slice(0, -1) : name + '_', A = G.arch; if (!A.has(to)) A.define(to, () => shutEyes(this.geo(name)), { ...A.defs.get(name).opts, max: 27 }); b.e.arch = A.get(to); }
      if (w.w < 0) { w.w = rand(0.5, 1.7) * (b.seat === s ? 0.45 : 1); b.e.sqV += rand(-9, 9); }
    });
  }

  // ———————————— 画 ————————————
  /** 由 game.draw 在画剑上的怪之前调用：改它们的位置和个头，再画岛上的 */
  render() {
    const G = this.G, L = G.crew.list, t = this.t; if (!this.mode) return;
    if (this.mode === 'cross') {
      for (const b of L) b.size = Math.min(b.size, DECK[b.r]); // 别挡住后面的岛
      for (const o of this.isles) if (o.y > -12) for (const p of o.pets) { const f = (t * 1.7 * p.v + p.t) % 1, u = Math.min(1, f * 1.5), hop = Math.sin(u * Math.PI) * (o.i === this.sel ? 0.82 : 0.55); this.pet(p.e, o.x + p.x * o.k, o.g.position.y + hop, o.z + p.z * o.k, p.size * o.k, p.a + Math.sin(t + p.t) * 0.35, u >= 1 ? 0.86 + (f - 0.667) * 0.4 : 1.06, o.q.ok ? WHITE : DIM); }
      return;
    }
    if (!this.win) { G.sword.mesh.mat.uniforms.uTip.value = 9; G.sword.mesh.hilt.scale.multiplyScalar(1.35); } // 断口上没有剑尖那道亮；剑画宽了，柄跟着大一号
    const s = this.zones[this.sel]?.seat, T = this.took;
    this.cells.forEach((c, i) => { const b = c.b, on = b.seat === s; c.k = damp(c.k ?? 1, on ? 1.16 : 1, 12, 0.016); const hop = this.win ? Math.max(0, Math.sin(t * 5 - i * 0.7)) * 0.06 : 0; b.z = c.z; b.w = c.w * 0.85; b.size = c.size * c.k * (1 + hop); if (T?.c === c) { b.from = null; b.size *= 1 + Math.min(1, T.t / 0.3) * 0.9; b.pop = 0.5; } });
  }
  pet(e, x, y, z, size, ang, sq, tint) { const b = e.arch.box, H = Math.max(b.max.y, (b.max.x - b.min.x) * 0.8, (b.max.z - b.min.z) * 0.8), k = size / H, w = 1 / Math.sqrt(sq); e.arch.dyn.push(M.compose(P.set(x, y, z), Q.setFromEuler(E.set(0, ang, 0)), S.set(k * w, k * sq, k * w)), null, 0, tint); }
}
