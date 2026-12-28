// 斩断碎块：把一个模型沿世界平面切成两半，各自作为带切割平面的实例飞散。
import * as THREE from 'three';
import { clamp, rand, randSign } from './util.js';
import { lod } from './batch.js';

const M = new THREE.Matrix4(), T = new THREE.Matrix4(), S = new THREE.Vector3(), V = new THREE.Vector3(), N = new THREE.Vector3(), DQ = new THREE.Quaternion();

export class Debris {
  constructor(G) { this.G = G; this.list = []; this.samples = new Map(); this.hues = new Map(); }

  sample(arch) {
    let s = this.samples.get(arch.geo);
    if (s) return s;
    const p = arch.geo.attributes.position, step = Math.max(1, Math.floor(p.count / 90));
    s = [];
    for (let i = 0; i < p.count; i += step) s.push(p.getX(i), p.getY(i), p.getZ(i));
    this.samples.set(arch.geo, s);
    return s;
  }

  /** 这个模型的几种本色，消失时撒的渣用它，看着才是它自己碎掉的 */
  tints(arch) {
    let t = this.hues.get(arch.geo); if (t) return t; const c = arch.geo.attributes.color; t = [];
    if (c) for (let i = 0; i < 7; i++) { const k = Math.floor((i + 0.5) / 7 * c.count), h = new THREE.Color(c.getX(k), c.getY(k), c.getZ(k)), l = h.r + h.g + h.b; if (l > 0.12 && l < 2.4) t.push(h.getHex()); } // 太黑的是眼珠、太白的是高光，都不要
    if (!t.length) t.push(0xffffff); this.hues.set(arch.geo, t); return t;
  }

  /**
   * 切开一个实例。
   * @param arch   原型 (G.arch.get)
   * @param matrix 当前世界矩阵
   * @param point  切面上一点 {x,y,z}
   * @param normal 切面世界法线 {x,y,z}（朝上半块）
   * @param o { dir: 受力方向角, power, life, color, big: 大型物体（落地震动+砸伤）, keepBase: 下半块留在原地, onLand }
   */
  cut(arch, matrix, point, normal, o = {}) {
    const e = matrix.elements;
    N.set(normal.x, normal.y, normal.z);
    // 平面变换到局部空间：n' = M^T n, w' = n·(point - t)
    const nx = e[0] * N.x + e[1] * N.y + e[2] * N.z, ny = e[4] * N.x + e[5] * N.y + e[6] * N.z, nz = e[8] * N.x + e[9] * N.y + e[10] * N.z;
    const w = N.x * (point.x - e[12]) + N.y * (point.y - e[13]) + N.z * (point.z - e[14]);
    const smp = this.sample(arch);
    const half = () => ({ n: 0, x: 0, y: 0, z: 0, lo: 1e9, hi: -1e9, a: [1e9, 1e9], b: [-1e9, -1e9] }), A = half(), B = half();
    for (let i = 0; i < smp.length; i += 3) {
      const x = smp[i], y = smp[i + 1], z = smp[i + 2];
      const h = x * nx + y * ny + z * nz > w ? A : B;
      h.n++; h.x += x; h.y += y; h.z += z; if (y < h.lo) h.lo = y; if (y > h.hi) h.hi = y; h.a[0] = Math.min(h.a[0], x); h.a[1] = Math.min(h.a[1], z); h.b[0] = Math.max(h.b[0], x); h.b[1] = Math.max(h.b[1], z);
    }
    const dir = o.dir ?? rand(Math.PI * 2), pw = o.power ?? 1;
    const out = [];
    if (A.n) out.push(this.spawn(arch, matrix, [-nx, -ny, -nz, -w], A, { ...o, dir, vy: rand(4, 7) * pw, vh: rand(3, 6) * pw, top: true }));
    if (B.n) {
      if (o.keepBase) out.push(this.spawn(arch, matrix, [nx, ny, nz, w], B, { ...o, dir, still: true }));
      else out.push(this.spawn(arch, matrix, [nx, ny, nz, w], B, { ...o, dir: dir + rand(-0.6, 0.6), vy: rand(1.5, 3.5) * pw, vh: rand(1, 3) * pw }));
    }
    return out;
  }

  /** 不切，整块抛飞 */
  toss(arch, matrix, o = {}) {
    return this.spawn(arch, matrix, null, { n: 1, x: 0, y: arch.h / 2, z: 0, lo: 0, hi: arch.h }, { vy: 6, vh: 6, ...o });
  }

  spawn(arch, matrix, plane, h, o) {
    const c = new THREE.Vector3(h.x / h.n, h.y / h.n, h.z / h.n);
    const d = {
      arch, plane, c, pos: c.clone().applyMatrix4(matrix), q: new THREE.Quaternion(), s: new THREE.Vector3(),
      vx: Math.sin(o.dir ?? 0) * (o.vh ?? 0), vz: Math.cos(o.dir ?? 0) * (o.vh ?? 0), vy: o.vy ?? 0,
      ax: new THREE.Vector3(), av: 0, t: 0, life: o.life ?? rand(0.9, 1.3), flash: o.still ? 0 : 0.6, color: o.color, still: o.still, big: o.big, landed: 0, onLand: o.onLand, dir: o.dir, top: o.top,
    };
    matrix.decompose(V, d.q, d.s);
    const size = (h.hi - h.lo) * d.s.y;
    d.rad = clamp(size * 0.32, 0.08, 6);
    d.size = size; if (h.a && !o.big) d.ext = [(h.b[0] - h.a[0]) / 2 * d.s.x, (c.y - h.lo) * d.s.y, (h.hi - c.y) * d.s.y, (h.b[1] - h.a[1]) / 2 * d.s.z]; // 三个方向各有多厚，落地时按躺着的姿势算离地多高，不陷进地里
    if (!o.still) {
      // 绕"受力方向 × 上"轴翻滚：物体越大转得越慢
      d.ax.set(Math.cos(d.dir ?? 0), rand(-0.3, 0.3), -Math.sin(d.dir ?? 0)).normalize();
      d.av = (o.big ? 2.2 : rand(5, 11)) / Math.max(1, size * 0.35) * (o.top ? 1 : 0.6 * randSign());
    }
    const cap = lod.q > 0.9 ? 220 : lod.q > 0.65 ? 130 : 80; // 满了先丢小碎块，大件不会半空消失
    if (this.list.length >= cap) { const i = this.list.findIndex((q) => !q.big); this.list.splice(Math.max(0, i), 1); }
    this.list.push(d);
    return d;
  }

  update(dt) {
    const G = this.G, L = this.list, landed = [];
    for (let i = L.length - 1; i >= 0; i--) {
      const d = L[i];
      d.t += dt;
      d.flash = Math.max(0, d.flash - dt * 5);
      if (!d.still) {
        d.vy -= 26 * dt;
        d.pos.x += d.vx * dt; d.pos.y += d.vy * dt; d.pos.z += d.vz * dt;
        if (d.av) d.q.premultiply(DQ.setFromAxisAngle(d.ax, d.av * dt));
        if (d.ext && d.pos.y < 1.2) { const q = d.q, [a, lo, hi, c] = d.ext, side = Math.hypot(2 * (q.x * q.y + q.w * q.z) * a, 2 * (q.y * q.z - q.w * q.x) * c), up = 1 - 2 * (q.x * q.x + q.z * q.z); d.rad = up < 0 && d.top ? Math.hypot(side, up * hi) : side * 0.96 + Math.abs(up) * (up < 0 ? hi : lo); } // 圆顶朝下按球算，平面朝下按盘子算
        const fl = d.pos.y < d.rad && d.vy < 0 && !d.fall ? G.fx.floor(d.pos.x, d.pos.z) : 0;
        if (fl < -1 || d.pos.y < -0.8) d.fall = true; // 脚下是云：一直掉下去，不在半空里弹
        else if (d.pos.y < d.rad + fl && d.vy < 0) {
          d.pos.y = d.rad + fl;
          const imp = -d.vy;
          d.vy = imp > 3 ? imp * 0.3 : 0;
          d.vx *= 0.55; d.vz *= 0.55; d.av *= 0.45;
          if (!d.landed++) {
            if (fl < 0) G.fx.splash(d.pos.x, d.pos.z, clamp(d.size, 0.5, 2)); else if (!d.big && imp > 5) G.fx.dust(d.pos.x, 0.12, d.pos.z, 1, 0.2, 0xdde6c4);
            if (d.big) {
              G.fx.dust(d.pos.x, 0.2, d.pos.z, 10 + d.size * 2, d.size * 0.6);
              G.fx.ring(d.pos.x, d.pos.z, d.size * 1.1, { color: 0xffffff, life: 0.4, width: 0.25 });
              G.view.shake(clamp(d.size * 0.035, 0.08, 0.5));
              G.audio.play('thud', { vol: clamp(d.size * 0.12, 0.3, 1), x: d.pos.x });
            }
            if (d.onLand) landed.push(d);
          }
        }
      }
      const left = d.life - d.t;
      if (left <= 0) { L.splice(i, 1); if (!d.fall) G.fx.crumble(d.pos.x, d.pos.y, d.pos.z, d.big ? 9 : 5, this.tints(d.arch), clamp(d.rad, 0.2, 1.4)); continue; }
      const k = left < 0.16 ? (left / 0.16) ** 0.6 : 1;
      S.copy(d.s).multiplyScalar(k);
      M.compose(d.pos, d.q, S);
      M.multiply(T.makeTranslation(-d.c.x, -d.c.y, -d.c.z));
      d.arch.dyn.push(M, d.plane, d.flash, d.color);
    }
    for (const d of landed) d.onLand(d); // 落地伤害会再产生碎块，放到遍历之后
  }
  clear() { this.list.length = 0; }
}
