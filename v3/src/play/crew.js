// 剑上的怪：三个座位各住一种（seats[i] 就是第 i 刀），住了几只由 play/stack.js 算，这里管它们长什么样、蹲在哪儿、怎么跳上来。
import * as THREE from 'three';
import { ENEMIES } from '../content/enemies/index.js';
import { KINDS, FOOD } from '../content/kinds.js';
import { BIGS } from '../content/bigs.js';
import { empty, copy, shape, skewer, KING } from './stack.js';
import { merge, tor, rbox, cone, cyl, sph } from '../render/geo.js';
import { clamp, damp, rand } from '../core/util.js';

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), P = new THREE.Vector3(), S = new THREE.Vector3(), V = new THREE.Vector3(), W = new THREE.Vector3();
export const KC = {}; for (const k in KINDS) KC[k] = new THREE.Color(KINDS[k].color);
const SIZE = [0.62, 0.95, 1.4, 1.95]; // 小、大、巨、王蹲在剑上的个头（剑 5 米时，米）
const ROOM = [0.62, 0.95, 1.35, 1.8];

export class Crew {
  constructor(G) {
    this.G = G; const A = G.arch;
    A.define('sleeve', () => merge([{ g: rbox(2, 1, 1, 0.18), c: 0xffffff }]), { max: 40, shadow: false });
    A.define('kring', () => merge([{ g: tor(1, 0.09, 5, 30), c: 0xffffff, r: [Math.PI / 2, 0, 0], s: [1, 0.4, 1] }]), { max: 60, shadow: false, outline: false });
    A.define('disc', () => merge([{ g: cyl(1, 1, 0.04, 34), c: 0xffffff }]), { max: 40, shadow: false, outline: false });
    A.define('kingcrown', () => merge([
      { g: cyl(0.62, 0.56, 0.34, 14), c: 0xffb81c, ct: 0xffe14a, p: [0, 0.17, 0] }, ...Array.from({ length: 5 }, (_, i) => { const a = i / 5 * Math.PI * 2; return { g: cone(0.17, 0.5, 5), c: 0xffd21f, ct: 0xfff3a0, p: [Math.sin(a) * 0.5, 0.5, Math.cos(a) * 0.5] }; }),
      ...Array.from({ length: 5 }, (_, i) => { const a = i / 5 * Math.PI * 2; return { g: sph(0.1, 7, 5), c: 0xff3b6e, p: [Math.sin(a) * 0.6, 0.2, Math.cos(a) * 0.6] }; }),
    ]), { max: 8, shadow: false });
    this.reset();
  }
  reset() { this.seats = empty(); this.list = []; this.known = new Set(); this.fire = [0, 0, 0]; }
  /** 换岛后模型批次重建，剑上的也要重搭 */
  rebuild() { for (const b of this.list) b.e = this.dummy(b.id); }

  // ———————————— 数据 ————————————
  get kinds() { return this.seats.filter(Boolean).map((s) => s.k); }
  get total() { return this.seats.reduce((n, s) => n + (s?.n ?? 0), 0); }
  /** 最多的那种 */
  best() { return this.seats.reduce((m, s) => (s && (!m || s.n > m.n) ? s : m), null); }
  seatOf(k) { return this.seats.findIndex((s) => s?.k === k); }
  bigDef(id) { return BIGS[id]; }
  /** 换成新的一组座位，木偶跟着重摆。jump: 新上来的从哪儿跳过来 [{ k, x, y, z }] */
  set(seats, jump = []) {
    this.seats = copy(seats); const old = [...this.list], L = [];
    seats.forEach((s, i) => { if (!s) return; const R = shape(s.n); R.forEach((r, j) => {
      const at = old.findIndex((b) => b.k === s.k && b.r === r), b = at >= 0 ? old.splice(at, 1)[0] : { k: s.k, r, id: this.idOf(s), e: this.dummy(this.idOf(s)), z: -1, size: 0, pop: 1.4, x: 0, y: 0, wz: 0, from: jump.find((q) => q.k === s.k && !q.used && (q.used = true)) ?? null, ft: 0 };
      Object.assign(b, { seat: i, j, m: R.length, lv: r + 1 }); L.push(b);
    }); });
    this.gone = old; this.list = L; this.sync();
    for (const s of seats) if (s) this.G.bus.emit('crew', s);
  }
  idOf(s) { return ENEMIES[s.id] ? s.id : FOOD[s.k]; }
  /** 白送 n 只 k */
  gift(k, n) { const res = skewer(this.seats, Array.from({ length: n }, () => ({ k, id: FOOD[k] })), { ...this.G.stats.rule, pure: 0, eat: 0 }); this.set(res.seats); if (res.spare) this.G.sword.give(res.spare * this.spareLen); return res; }
  /** 一只化成剑长值几米 */
  get spareLen() { const l = this.G.stage?.def.len ?? [3, 6]; return (l[1] - l[0]) * 0.045; }
  get full() { return this.seats.some((s) => s?.n >= KING); }

  // ———————————— 摆位 ————————————
  /** 每个座位占剑身三分之一，里头的木偶从靠剑柄到靠剑尖、从小到大排开 */
  sync(snap) {
    const L = Math.max(1, this.G.sword.shown), K = this.K = 0.72 + Math.min(L, 40) * 0.052, a = L * 0.1, zone = (L * 0.86) / 3;
    for (const b of this.list) {
      const R = this.list.filter((q) => q.seat === b.seat).sort((p, q) => p.r - q.r || p.j - q.j), need = R.reduce((s, q) => s + ROOM[q.r], 0) * K, k = Math.min(1, zone * 0.98 / need); let z = a + zone * b.seat + (zone - need * k) / 2;
      for (const q of R) { const w = ROOM[q.r] * K * k; if (q === b) { b.tz = z + w / 2; b.ts = Math.max(SIZE[b.r] * K * Math.max(k, 0.62), 0.4); b.w = w; break; } z += w; }
      if (b.z < 0 || snap) b.z = b.tz; if (snap) b.size = b.ts;
    }
  }
  update(dt) {
    this.sync(); const G = this.G, sw = G.sword, on = sw.swing?.i ?? -1;
    for (let i = 0; i < 3; i++) this.fire[i] = damp(this.fire[i], i === on ? 1 : 0, i === on ? 30 : 7, dt);
    const P = G.pick, tuck = P.on && P.phase !== 'stab'; // 划线时剑上的怪缩进颜色套里：它们和盘上的长得一样，还盖着剑尖。点了"穿"再冒出来
    for (const b of this.list) {
      b.z = damp(b.z, b.tz, 12, dt); b.size = damp(b.size, tuck ? 0 : b.ts, tuck ? 16 : 11, dt); b.pop = damp(b.pop, 0, 6, dt); if (b.from) b.ft += dt * 3.4; if (b.ft >= 1) { b.from = null; b.ft = 0; b.pop = 1; }
      const e = b.e; e.t += dt; e.sqV += ((1 - e.squash) * 320 - e.sqV * 14) * Math.min(dt, 0.03); e.squash += e.sqV * Math.min(dt, 0.03);
    }
  }
  /** 轮到谁那一刀，谁跳一下 */
  cheer(i) { for (const b of this.list) if (b.seat === i) { b.pop = 0.8; b.e.sqV -= 6; } }

  // ———————————— 画 ————————————
  /** 显示用的假敌人：让各种怪自己的初始化搭好模型 */
  dummy(id) {
    const G = this.G, def = ENEMIES[id], e = { id, def, G, arch: G.arch.get(def.arch ?? id), x: 0, y: 0, z: 0, ang: 0, scale: 1, r: def.r, h: def.h, hp: 1, maxHp: 1, alive: true, t: rand(10), state: 'bead', st: 0, squash: 1, sqV: 0, tiltX: 0, tiltZ: 0, yOff: 0, cd: 9, stun: 9, growMul: 1, speedK: 0, bead: true };
    def.init?.(e, G); e.ward = e.shield = false; e.ammo = 0; e.state = 'bead';
    return e;
  }
  /** 剑身上 z 米处的世界坐标 → V */
  onBlade(z) { const sw = this.G.sword, g = sw.mesh.group, L = Math.max(0.6, sw.shown), u = clamp(z / L, 0, 1.6); return V.set(sw.bend * u * u, 0, z).applyQuaternion(g.quaternion).add(g.position); }
  /** 画一只：把 e 的模型缩放到 size 高，中心落在 (x,y,z)。b: { e, pop, r } */
  puppet(b, x, y, z, size, ang, flash = 0, tint) {
    const e = b.e, bx = e.arch.box, H = Math.max(bx.max.y, (bx.max.x - bx.min.x) * 0.8, (bx.max.z - bx.min.z) * 0.8), k = size / H * (1 + (b.pop ?? 0) * 0.35), sq = clamp(e.squash, 0.5, 1.5), w = 1 / Math.sqrt(sq), y0 = Math.max(y - bx.max.y * k * 0.5, Math.min(y, 0.04));
    e.x = x; e.z = z; e.y = y0;
    E.set(e.tiltX, ang, e.tiltZ); e.arch.dyn.push(M.compose(P.set(x, y0, z), Q.setFromEuler(E), S.set(k * w, k * sq, k * w)), null, flash, tint);
    if ((b.r ?? 0) >= 3) this.G.arch.get('kingcrown').dyn.push(M.compose(P.set(x, y0 + bx.max.y * k * 0.92, z), Q, S.setScalar(size * 0.42)), null, 0);
  }
  render() {
    const G = this.G, A = G.arch, sw = G.sword, st = G.game.state, t = G.time.real; if (!sw.mesh.group.visible || st === 'title') return;
    const g = sw.mesh.group, hw = sw.mesh.halfWidth(sw.shown, G.stats.width), sl = A.get('sleeve').dyn;
    for (const b of this.list) {
      const p = this.onBlade(b.z), on = this.fire[b.seat], lean = clamp(sw.angVel * 0.035, -0.5, 0.5); b.x = p.x; b.y = p.y; b.wz = p.z; b.e.tiltZ = lean + Math.sin(t * 5 + b.z * 1.7) * 0.07; b.e.tiltX = 0;
      const slope = Math.atan2(2 * sw.bend * b.z / Math.max(1, sw.shown), sw.shown); Q2.setFromAxisAngle(W.set(0, 1, 0), slope).premultiply(g.quaternion);
      sl.push(M.compose(P.copy(p), Q2, S.set(hw * 1.2, Math.max(0.12, hw * 0.7), Math.max(0.25, b.w * 0.7))), null, on * 0.5, KC[b.k]);
      let x = p.x, y = p.y, z = p.z; if (b.from) { const u = b.ft, v = 1 - u; x = b.from.x * v + x * u; z = b.from.z * v + z * u; y = b.from.y * v + y * u + Math.sin(u * Math.PI) * 2.2 * (this.K ?? 1); }
      if (b.size > 0.06) this.puppet(b, x, y, z, b.size * (1 + on * 0.22), st === 'finisher' ? 0.5 : 0, Math.min(0.6, b.pop * 0.5 + on * 0.18));
    }
  }
}
