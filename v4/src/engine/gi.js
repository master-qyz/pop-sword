// 逐岛烘反弹光：岛一建好，在 CPU 上按格子高度算一张 64×64×8 的小体积图（前四层给一座岛，后四层给另一座）。
// 每一处记两样：a 天空露出多少（石头缝里暗），rgb 周围一圈地面石头水面被太阳照亮后映过来的颜色。新岛一口气烘完（几毫秒）；玩着玩着地形变了，就分四帧一层层烘，全好了才换上去；岛滑动只挪盒子，不重算。
import * as THREE from 'three';
import { U } from './light.js';
import { T, terr } from '../rules.js';
const N = 64, PADC = 2, YS = [-0.9, 0.15, 1.2, 2.25], C = 1.7;
// 各种地的样子：[高, 反照颜色(线性), 立面颜色]。云海也往上返一点白光
const lin = (h) => new THREE.Color(h).toArray(), LOOK = { [T.void]: [-4, lin(0xa8c8e8).map((v) => v * 0.55)], [T.land]: [0, lin(0x86d050)], [T.water]: [-0.16, lin(0x3fb4f0)], [T.ice]: [0, lin(0xc4f2ff)], [T.rock]: [2, lin(0xb0a4d0)], [T.wood]: [1.35, lin(0xd89858)], [T.door]: [2.5, lin(0xd8a860)] };
/** 每种地表映什么颜色：地皮照 biomes.js 的 gi，水照它的深浅水色 */
const looks = new Map(), lookOf = (B) => { if (!B) return LOOK; let o = looks.get(B); if (!o) { const a = lin(B.wet[0]), b = lin(B.wet[1]); looks.set(B, (o = { ...LOOK, [T.land]: [0, lin(B.gi)], [T.water]: [-0.2, a.map((v, i) => v * 0.6 + b[i] * 0.4)] })); } return o; };
export class GI {
  constructor() { const d = this.d = new Uint8Array(N * N * 8 * 4); const t = this.tex = new THREE.Data3DTexture(d, N, N, 8); t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true; U.uGI.value = t; this.slots = [null, null]; this.age = 0; for (const v of U.uGIBox.value) v.set(1e6, 1e6, 1e-3, 1e-3); }
  /** 岛要一个槽位，占满了就顶掉旧的 */
  add(isle) { let i = this.slots.indexOf(isle); if (i < 0) { i = this.slots.indexOf(null); if (i < 0) i = this.slots[0].born < this.slots[1].born ? 0 : 1; this.slots[i] = isle; isle.born = ++this.age; } this.dirty = true; isle.giDirty = true; isle.gi = isle.job = null; isle.giSig = isle.sig(isle.now ?? isle.lv.start); return i; }
  drop(isle) { const i = this.slots.indexOf(isle); if (i < 0) return; this.slots[i] = null; U.uGIBox.value[i].set(1e6, 1e6, 1e-3, 1e-3); }
  /** 地形变了才重烘 */
  redo(isle) { const k = isle.sig(isle.now); if (k === isle.giSig) return; isle.giSig = k; isle.giDirty = this.dirty = true; }
  /** 天色换了，太阳方向变了：都重烘一遍 */
  all() { for (const s of this.slots) if (s) s.giDirty = true; this.dirty = true; }
  /** 每帧：该烘的烘，盒子跟着岛走 */
  update() { this.slots.forEach((s, i) => { if (!s) return; if (s.giDirty) { s.giDirty = false; s.job = this.bake(s, i); if (!s.gi) while (!s.job.next().done); } if (s.job && s.job.next().done) s.job = null; const b = s.gi; U.uGIBox.value[i].set(b.x0 + s.off.x, b.z0 + s.off.z, 1 / b.w, 1 / b.d); }); this.dirty = false; }
  *bake(isle, slot) {
    const { lv } = isle, s = isle.now ?? lv.start, LK = lookOf(isle.biome), W = lv.w + PADC * 2, H = lv.h + PADC * 2, hgt = new Float32Array(W * H), alb = new Float32Array(W * H * 3), sun = U.uSunDir.value, k = Math.hypot(sun.x, sun.z) || 1, sx = sun.x / k, sz = sun.z / k, st = sun.y / k; // st：太阳仰角的正切
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const [h, c] = LK[terr(lv, s, x - PADC, y - PADC)] ?? LK[T.void], i = y * W + x; hgt[i] = h; alb.set(c, i * 3); }
    const top = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? -4 : hgt[(y | 0) * W + (x | 0)]);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; let lit = 1; for (let q = 0.55; q < 3.5; q += 0.45) if (top(x + 0.5 + sx * q, y + 0.5 + sz * q) > hgt[i] + 0.3 + q * C * st) { lit = 0.3; break; } if (hgt[i] > -3) for (let j = 0; j < 3; j++) alb[i * 3 + j] *= lit; }
    const per = Math.min(2, N / W, N / H), nx = Math.min(N, Math.ceil(W * per)), nz = Math.min(N, Math.ceil(H * per)), dirs = Array.from({ length: 10 }, (_, i) => [Math.cos(i * 0.6283 + 0.2), Math.sin(i * 0.6283 + 0.2)]), d = (this.tmp ??= [])[slot] ??= new Uint8Array(N * N * 4 * 4), all = this.d;
    for (let l = 0; l < 4; l++) { for (let b = 0; b < nz; b++) for (let a = 0; a < nx; a++) {
      const cx = a / (nx - 1) * W, cy = b / (nz - 1) * H, y = YS[l]; let vis = 0; const own = top(cx, cy) > y ? 0.9 : 0.5; // 自己就在石头里头：别拿自己挡自己
      for (const [dx, dy] of dirs) { let t = 0; for (let q = own; q < 4.2; q += q < 1.5 ? 0.35 : 0.7) { const e = (top(cx + dx * q, cy + dy * q) - y) / (q * C); if (e > t) t = e; } vis += 1 / (1 + t * t); }
      let r = 0, g = 0, B = 0, w = 1e-4; const x0 = Math.max(0, Math.floor(cx - 2.6)), x1 = Math.min(W - 1, Math.floor(cx + 2.6)), y0 = Math.max(0, Math.floor(cy - 2.6)), y1 = Math.min(H - 1, Math.floor(cy + 2.6));
      for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) { const o = j * W + i, ex = i + 0.5 - cx, ey = j + 0.5 - cy, up = hgt[o] > y ? 1.5 : 1, q = up / (0.35 + ex * ex + ey * ey + Math.abs(hgt[o] - y) * 0.12) ** 1.5; r += alb[o * 3] * q; g += alb[o * 3 + 1] * q; B += alb[o * 3 + 2] * q; w += q; }
      const L = (r * 0.2126 + g * 0.7152 + B * 0.0722) * -0.35; r = Math.max(0, r * 1.35 + L); g = Math.max(0, g * 1.35 + L); B = Math.max(0, B * 1.35 + L); // 颜色加浓一点：映过来的绿要看得出是草映的
      const o = ((l * N + b) * N + a) * 4, e = 255 / w; d[o] = Math.min(255, r * e); d[o + 1] = Math.min(255, g * e); d[o + 2] = Math.min(255, B * e); d[o + 3] = vis / dirs.length * 255;
    } if (l < 3) yield; }
    all.set(d, slot * d.length);
    const x0 = isle.X(-PADC) - C / 2 , z0 = isle.Z(-PADC) - C / 2; isle.gi = { x0, z0, w: W * C, d: H * C }; U.uGIUV.value[slot].set((nx - 1) / N, (nz - 1) / N, 0.5 / N, 0.5 / N); this.tex.needsUpdate = true;
  }
}
