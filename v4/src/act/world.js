// 地面上的事：哪儿能走、哪儿有障碍、障碍怎么劈开、门怎么轰开、下一座岛怎么拽过来。
import * as THREE from 'three';
import { Island, C } from '../island.js';
import { parse, terr, setTerr, T } from '../rules.js';
import { PATH, ARENA, ZONES } from './level.js';
import { clamp, rand, ease } from '../engine/util.js';
import { SH } from '../engine/fx.js';
export { C };
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1), UP = new THREE.Vector3(0, 1, 0);

export class World {
  constructor(G) { this.G = G; this.isles = []; this.path = null; this.arena = null; }
  /** 重新铺岛。from：从第几段开始（前头的障碍已经开了） */
  load(from = 0) {
    this.clear(); const { G } = this, lv = parse(PATH), isle = (this.path = new Island(G, lv, { x: 0, z: 0 })); isle.s = lv.start.slice(); isle.now = isle.s; this.isles = [isle]; this.walls = [];
    ZONES.forEach((z, i) => { if (z.wall) { const L = []; for (let x = 0; x < lv.w; x++) { const t = terr(lv, isle.s, x, z.wall.row); if (t === T.rock || t === T.wood) L.push({ x, y: z.wall.row, X: isle.X(x), Z: isle.Z(z.wall.row), wood: t === T.wood }); } const w = { zone: i, need: z.wall.need, L, open: false, x: 0, z: isle.Z(z.wall.row) }; this.walls.push(w); if (i < from) this.open(w, true); } });
    this.gate = { x: isle.X(lv.door[0]), z: isle.Z(lv.door[1]), hp: ZONES.at(-1).gate, max: ZONES.at(-1).gate, open: false, shake: 0 }; if (from >= ZONES.length) { this.gate.open = true; isle.slab.visible = false; this.build(true); }
    G.audio.place('meadow'); return isle;
  }
  /** 自带玩法的关：只摆一座岛，没有障碍和石门。bar：柜台那条线，谁都过不去 */
  stage(def, bar) { this.clear(); const { G } = this, lv = parse(def), I = (this.path = new Island(G, lv, { x: 0, z: 0 })); I.s = lv.start.slice(); I.now = I.s; this.isles = [I]; this.none(); if (bar !== undefined) this.bar = I.Z(bar) + C * 0.5; return I; }
  /** 没有岛，只有一块能走的长方形（滑雪：人待在框里，地往后跑） */
  flat(box) { this.clear(); this.none(); this.box = box; }
  /** 没有岛，场子是什么形状由关卡说了算（冰湖）。a：{ walk(x, z), clamp(o, r) } */
  rink(a) { this.clear(); this.none(); this.area = a; }
  none() { this.walls = []; this.gate = { open: true, x: 0, z: -9999, hp: 0, max: 1 }; }
  clear() { this.bar = this.box = this.area = undefined; this.pads = null; this.path?.dispose(); this.arena?.dispose(); this.path = this.arena = null; this.isles = []; this.sink = undefined; this.G.boss?.dispose(); this.G.boss = null; }
  zoneRect(k) { const [a, b] = ZONES[k].rows, I = this.path; return { x0: -8 * C, x1: 8 * C, z0: I.Z(a) - C / 2, z1: I.Z(b) + C / 2 }; }
  cell(x, z) { for (const I of this.isles) { if (I.off.z) continue; const cx = Math.round((x - I.X(0)) / C), cy = Math.round((z - I.Z(0)) / C); if (cx < 0 || cy < 0 || cx >= I.lv.w || cy >= I.lv.h) continue; const t = terr(I.lv, I.s, cx, cy); if (t !== T.void) return t; } return T.void; }
  walk(x, z) { if (this.area) return this.area.walk(x, z); const b = this.box; if (b) return x - (b.mid?.(z) ?? 0) > b.x0 && x - (b.mid?.(z) ?? 0) < b.x1 && z > b.z0 && z < b.z1; if (this.pads && this.pads.some((p) => p.up && Math.hypot(x - p.x, z - p.z) < p.r - 0.15)) return true; return !(z < this.bar) && this.cell(x, z) === T.land; }
  /** 蛙塘：脚下是荷叶或者岸 */
  dry(x, z, m = 0.3) { return this.pads.some((p) => p.up && Math.hypot(x - p.x, z - p.z) < p.r - 0.15) || (this.cell(x - m, z) === T.land && this.cell(x + m, z) === T.land && this.cell(x, z - m) === T.land && this.cell(x, z + m) === T.land); }
  /** 离哪片荷叶、哪段岸最近，就挪到哪儿 */
  shore(o) { let b = null, bd = 1e9; const tr = (x, z) => { const d = Math.hypot(x - o.x, z - o.z); if (d < bd) { bd = d; b = [x, z]; } }; for (const p of this.pads) if (p.up) { const d = Math.hypot(o.x - p.x, o.z - p.z) || 1, k = Math.min(1, (p.r - 0.3) / d); tr(p.x + (o.x - p.x) * k, p.z + (o.z - p.z) * k); } if (o.ox !== undefined) for (const [x, z] of [[o.ox, o.z], [o.x, o.oz], [o.ox, o.oz]]) if (this.dry(x, z)) tr(x, z); return [b, bd]; }
  /** 一个圆别进墙、别掉下去。碰着了回 true */
  clamp(o, r) {
    if (this.area) return this.area.clamp(o, r);
    if (this.pads) { let hit = false; if (!this.dry(o.x, o.z)) { const [b] = this.shore(o); if (b) { o.x = b[0]; o.z = b[1]; } hit = true; } o.ox = o.x; o.oz = o.z; return hit; }
    if (this.box) { const b = this.box, m = b.mid?.(o.z) ?? 0, x = clamp(o.x, m + b.x0 + r, m + b.x1 - r), far = o === this.G.hero ? 0 : 26, z = clamp(o.z, b.z0 + r - far, b.z1 - r + far * 0.2), hit = x !== o.x; o.x = x; o.z = z; return hit; }
    let hit = false; if (!this.walk(o.x, o.z) && o.ox !== undefined && this.walk(o.ox, o.oz)) { if (this.walk(o.x, o.oz)) o.z = o.oz; else if (this.walk(o.ox, o.z)) o.x = o.ox; else { o.x = o.ox; o.z = o.oz; } hit = true; } // 贴着边滑，别粘住
    const I = this.isles[0], ax = I.X(0), az = I.Z(0); // 格子中心从岛算，别从世界原点算：行数是双数的岛差半格
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const X = (Math.round((o.x - ax) / C) + i) * C + ax, Z = (Math.round((o.z - az) / C) + j) * C + az, t = this.cell(X, Z); if (t === T.land) continue; const h = C / 2 - (t === T.void ? 0.34 : t === T.water ? 0.2 : -0.02), nx = clamp(o.x, X - h, X + h), nz = clamp(o.z, Z - h, Z + h), dx = o.x - nx, dz = o.z - nz, d = Math.hypot(dx, dz); if (d < r && d > 1e-4) { o.x = nx + dx / d * r; o.z = nz + dz / d * r; hit = true; } }
    if (o.z < this.bar + r) { o.z = this.bar + r; hit = true; } if (this.walk(o.x, o.z)) { o.ox = o.x; o.oz = o.z; } return hit;
  }
  /** 段里随便挑一块空地，离勇者远点 */
  spot(R, far = 4.5) { const H = this.G.hero; for (let k = 0; k < 40; k++) { const x = rand(R.x0, R.x1), z = rand(R.z0, R.z1); if (this.walk(x, z) && this.walk(x + 0.8, z) && this.walk(x - 0.8, z) && this.walk(x, z + 0.8) && this.walk(x, z - 0.8) && Math.hypot(x - H.x, z - H.z) > far * (1 - k / 60)) return { x, z }; } return { x: 0, z: (R.z0 + R.z1) / 2 }; }
  // ———— 障碍 ————
  /** 剑从 a0 扫到 a1，扫着障碍没有 */
  slash(hx, hz, a0, a1, len) {
    this.G.game.mode?.slash?.(hx, hz, Math.min(a0, a1), Math.max(a0, a1), len);
    for (const w of this.walls) { if (w.open) continue; for (const b of w.L) { const d = Math.hypot(b.X - hx, b.Z - hz); if (d > len + 0.9) continue; const a = Math.atan2(b.X - hx, b.Z - hz), lo = Math.min(a0, a1) - 0.15, hi = Math.max(a0, a1) + 0.15; let q = a; while (q < lo) q += Math.PI * 2; if (q > hi) continue; return { w, b, a }; } } return null;
  }
  open(w, now = false) {
    const { G } = this, I = this.path; w.open = true; for (const b of w.L) { setTerr(I.lv, I.s, b.x, b.y, T.land); if (b.wood) { const m = I.woods.get(b.y * I.lv.w + b.x); if (m) m.visible = false; } else { const r = I.rocks.find((q) => q.x === b.x && q.y === b.y), a = I.stone.geometry.attributes.position; if (r) { for (let i = 0; i < r.n; i++) a.setY(r.o + i, -60); a.needsUpdate = true; } }
      if (now) continue; M.compose(P.set(b.X, 0, b.Z), Q.setFromAxisAngle(UP, rand(6)), S); const arch = G.arch.get(b.wood ? 'wood' : 'rock' + (b.x % 3)); G.debris.cut(arch, M, { x: b.X, y: 0.8, z: b.Z }, { x: rand(-0.4, 0.4), y: 1, z: rand(-0.4, 0.4) }, { dir: Math.PI + rand(-0.9, 0.9), power: 1.5, life: 1.3, big: true }); G.fx.burst(b.X, 0.9, b.Z, { n: 12, colors: b.wood ? [0xd89858, 0xa8683c, 0xffe0a8] : [0x9a8ab8, 0xc8bcd8, 0x6a5a86], shape: SH.shard, speed: [3, 10], up: [3, 10], size: [0.12, 0.32], life: [0.5, 1], g: 22 }); G.fx.dust(b.X, 0.3, b.Z, 5, 0.8, 0xe4d8c8); }
    I.now = I.s; I.fields.bake(I.s); G.view.gi.redo(I); if (now) return; G.view.shake(0.7); G.view.zoomPunch(0.06); G.audio.play('crumble', { i: 1 }); G.audio.play('dock', { i: 1 }); G.fx.ring(w.x, w.z, 7, { color: 0xfff2d8, life: 0.5, width: 0.3 });
  }
  hitGate(n) { const g = this.gate; if (g.open || n <= 0) return; g.hp -= n; g.shake = 1; this.path.knock = 1; const { G } = this; G.view.shake(0.4); G.audio.play('thud', { vol: 1 }); G.fx.burst(g.x, 1.6, g.z + 0.5, { n: 14, colors: [0x9a8ab8, 0xffd84a, 0xc8bcd8], shape: SH.shard, ang: 0, spread: 1.2, speed: [3, 10], up: [3, 9], size: [0.1, 0.26], life: [0.5, 0.9], g: 20 }); if (g.hp <= 0) this.breach(); }
  // ———— 石门碎了，把门神那座岛拽过来 ————
  build(now = false) { const I0 = this.path, lv = parse(ARENA), I = (this.arena = new Island(this.G, lv, { x: 0, z: I0.Z(0) - C - (lv.h - 1) / 2 * C })); I.s = lv.start.slice(); I.now = I.s; this.isles.push(I); if (!now) I.slide(0, -46); return I; }
  breach() {
    const { G } = this, g = this.gate; g.open = true; this.path.slab.visible = false; setTerr(this.path.lv, this.path.s, ...this.path.lv.door, T.land); const m = new THREE.Matrix4().makeTranslation(g.x, 0, g.z); G.debris.cut(G.arch.get('slab'), m, { x: g.x, y: 1, z: g.z }, { x: 0.5, y: 0.8, z: 0.2 }, { dir: Math.PI, power: 1.8, life: 1.4, big: true }); G.fx.breach(g.x, g.z, Math.PI, 7); G.view.shake(1); G.view.zoomPunch(0.1); G.audio.play('unlock'); G.audio.play('crumble', { i: 1 }); G.foes.rout(); G.game.haul();
  }
  /** 拽岛：k 从 0 到 1 */
  haulTo(k) { this.arena.slide(0, -46 * (1 - ease.inCubic(k))); if (k >= 1) this.arena.slide(0, 0); }
  docked() { const { G } = this, g = this.gate; G.fx.crash(0, g.z - C / 2, 0, -1, 3); G.view.shake(1); G.view.zoomPunch(0.08); G.audio.play('dock', { i: 0 }); G.audio.place('ruins'); }
  /** 走上老大那座岛：身后那座沉下去 */
  leave() { const I = this.path; if (this.sink !== undefined) return; this.sink = 0; this.isles = [this.arena]; }
  update(dt) {
    for (const I of [this.path, this.arena]) if (I && (I !== this.path || !(this.sink > 1))) I.update(dt); if (this.sink !== undefined && this.sink <= 1) { this.sink += dt / 1.6; this.path.fade(Math.min(1, this.sink * 1.5)); this.path.group.position.y = -(this.sink ** 2.4) * 22; if (this.sink > 1) this.path.group.visible = false; }
  }
}
