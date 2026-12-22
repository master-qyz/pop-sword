// 敌人管理：生成、AI 调度、拥挤分离、受击 / 死亡 / 切割、渲染。
// 行为与外形在 src/content/enemies/*.js 中定义。
import * as THREE from 'three';
import { ENEMIES } from '../content/enemies/index.js';
import { TAU, angOf, clamp, dampAng, damp, rand, dist2 } from '../core/util.js';

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), P = new THREE.Vector3(), S = new THREE.Vector3(), C = new THREE.Color(), WHITE = new THREE.Color(1, 1, 1);
const FROST = new THREE.Color(0.55, 0.85, 1.35), BURN = new THREE.Color(1.5, 0.75, 0.5);
const CELL = 2.4;

export class Enemies {
  constructor(G) { this.G = G; this.list = []; this.targets = []; this.grid = new Map(); this.frozen = false; }
  clear() { this.list.length = 0; this.targets.length = 0; this.frozen = false; }
  get count() { return this.list.length; }

  /** 注册非普通敌人的可命中目标（Boss 部件等）。需含 { x, z, r, h, alive, takeHit(hit) } */
  addTarget(t) { this.targets.push(t); return t; }
  removeTarget(t) { const i = this.targets.indexOf(t); if (i >= 0) this.targets.splice(i, 1); }

  /** 生成敌人。o: { scale, elite, hpMul, instant, y, vx, vz } */
  spawn(id, x, z, o = {}) {
    const def = ENEMIES[id];
    if (!def) throw new Error(`未知敌人: ${id}`);
    const st = this.G.stage?.def ?? {}, scale = (o.scale ?? 1) * (def.scale ?? 1) * rand(0.94, 1.06);
    const hp = def.hp * (st.hpMul ?? 1) * (o.hpMul ?? 1) * (this.G.run?.ease ?? 1) * (o.elite ? 9 : 1);
    const e = {
      id, def, G: this.G, arch: this.G.arch.get(def.arch ?? id), x, z, y: o.y ?? 0, vx: o.vx ?? 0, vz: o.vz ?? 0, vy: 0,
      ang: rand(TAU), hp, maxHp: hp, r: def.r * scale * (o.elite ? 1.5 : 1), h: def.h * scale * (o.elite ? 1.6 : 1),
      scale: scale * (o.elite ? 1.6 : 1), elite: !!o.elite, alive: true, t: rand(10), state: 'idle', st: 0, flash: 0, spawnT: o.instant ? 0 : 0.45,
      squash: 1, sqV: 0, tiltX: 0, tiltZ: 0, yOff: 0, stun: 0, slow: 0, slowT: 0, burn: 0, burnT: 0, burnTick: 0, frozenT: 0, cd: rand(0.4, 1.4), warn: null,
      growMul: (def.growMul ?? 1) * (o.elite ? 4 : 1), ultMul: o.elite ? 8 : def.ultMul ?? 1, tint: null, minion: o.minion,
      takeHit: null,
    };
    e.takeHit = (hit) => this.damage(e, hit);
    def.init?.(e, this.G);
    this.list.push(e); this.targets.push(e);
    if (!o.instant) this.G.fx.dust(x, 0.1, z, 4, 0.4);
    return e;
  }

  damage(e, hit) {
    const G = this.G;
    if (!e.alive) return {};
    const r = e.def.onHit?.(e, hit, G);
    if (r?.block) { e.flash = 0.4; e.sqV -= 3; return { blocked: true }; }
    e.hp -= hit.amount * (e.frozenT > 0 ? 1.5 : 1);
    e.flash = 1; e.squash = 0.72; e.sqV = 0;
    const kb = (hit.knock ?? (hit.kind === 'thrust' ? 1.5 : 1)) * 7.5 / (e.def.weight ?? 1) / (e.elite ? 3 : 1);
    // 击退方向：主要沿径向向外，带一点挥砍切向
    const kx = Math.sin(hit.ang) * 0.75 + Math.sin(hit.dir) * 0.55, kz = Math.cos(hit.ang) * 0.75 + Math.cos(hit.dir) * 0.55;
    e.vx += kx * kb; e.vz += kz * kb;
    if (!e.elite && (e.def.weight ?? 1) < 2.5) { e.stun = Math.max(e.stun, 0.22); if (e.state === 'wind' && !e.def.armor) this.cancel(e); }
    if (e.hp <= 0) { this.kill(e, hit); return { killed: true }; }
    G.fx.burst(e.x, e.y + e.yOff + e.h * 0.5, e.z, { n: 3, color: e.def.color, ang: hit.dir, spread: 0.8, speed: [3, 8], size: [0.08, 0.18] });
    return {};
  }

  /** 打断蓄力（取消预警圈） */
  cancel(e) { if (e.warn) { e.warn.cancelled = true; e.warn = null; } e.state = 'idle'; e.st = 0; e.cd = Math.max(e.cd, 0.7); }

  kill(e, hit) {
    const G = this.G;
    e.alive = false;
    if (e.warn) { e.warn.cancelled = true; e.warn = null; }
    const i = this.list.indexOf(e); if (i >= 0) this.list.splice(i, 1);
    this.removeTarget(e);
    this.matrix(e, M);
    const c = new THREE.Color(e.def.color), fy = e.y + e.yOff + e.h * 0.5;
    if (hit && hit.kind !== 'silent') {
      const n = hit.kind === 'thrust' ? { x: Math.cos(hit.ang), y: 0.15, z: -Math.sin(hit.ang) } : { x: rand(-0.5, 0.5), y: 1, z: rand(-0.5, 0.5) };
      const pt = { x: e.x, y: e.y + e.yOff + e.h * rand(0.36, 0.62), z: e.z };
      G.debris.cut(e.arch, M, pt, n, { dir: hit.dir, power: clamp(0.8 + (hit.amount / e.maxHp) * 0.08, 0.8, 1.5) * (e.elite ? 0.8 : 1), life: e.elite ? 1.8 : undefined });
      G.fx.pop(e.x, fy, e.z, e.def.juice ?? e.def.color, e.elite ? 2.6 : 1);
      if (hit.dir !== undefined) G.fx.spark(e.x, fy, e.z, hit.dir, 0xffffff, 3);
    } else G.fx.puff(e.x, fy, e.z, 5, c, 0.6);
    if (!hit || hit.kind !== 'silent') {
      if (!e.minion) G.run.kills++; else G.run.kills += 0.25;
      const st = G.stage?.def ?? {};
      G.pickups.drop(e.x, e.z, { xp: (e.def.xp ?? 1) * (e.elite ? 12 : 1) * (e.minion ? 0.4 : 1), coin: (Math.random() < (e.def.coinP ?? 0.22) * (st.coinK ?? 1) || e.elite ? (e.def.coin ?? 1) * (st.coinMul ?? 1) : 0) * (e.elite ? 10 : 1), heart: e.elite ? 1 : G.pickups.luck((G.hero.hp <= 2 ? 0.02 : 0.006) * (st.killK ? 0.7 : 1)) });
      if (e.elite) { G.time.slow(0.3, 0.25); G.view.shake(0.4); G.audio.play('eliteDown'); G.fx.ring(e.x, e.z, 5, { color: 0xffe14a }); }
      e.def.onDeath?.(e, hit ?? {}, G);
      G.bus.emit('kill', { e, hit });
    }
  }

  /** 静默清场（切换阶段 / 终结斩）：全部变成泡泡 */
  popAll(drop = true) { for (const e of [...this.list]) this.kill(e, drop ? { kind: 'blast', ang: rand(TAU), dir: rand(TAU), amount: 1, raw: 1 } : { kind: 'silent' }); }

  /** 触屏/手柄自动瞄准：射程内角度与距离综合最优的目标 */
  autoAim(h, reach) {
    let best = null, bs = 1e9;
    const lim = (reach + 3.5) ** 2;
    for (const t of this.targets) {
      if (!t.alive || t.noAim) continue;
      const d = dist2(h.x, h.z, t.x, t.z);
      if (d > lim) continue;
      const s = Math.sqrt(d) - t.r - (t.boss ? 3 : 0);
      if (s < bs) { bs = s; best = t; }
    }
    return best;
  }

  matrix(e, out) {
    const k = e.scale * (e.spawnT > 0 ? 1 - (e.spawnT / 0.45) ** 2 : 1), sq = clamp(e.squash, 0.4, 1.7), w = 1 / Math.sqrt(sq);
    E.set(e.tiltX, e.ang, e.tiltZ);
    return out.compose(P.set(e.x, e.y + e.yOff, e.z), Q.setFromEuler(E), S.set(k * w, k * sq, k * w));
  }

  update(dt) {
    const G = this.G, L = this.list, h = G.hero;
    // 网格分离
    const grid = this.grid; grid.clear();
    for (const e of L) { const k = ((Math.floor(e.x / CELL) + 512) << 10) | (Math.floor(e.z / CELL) + 512); let b = grid.get(k); if (!b) grid.set(k, (b = [])); b.push(e); }
    for (let i = L.length - 1; i >= 0; i--) {
      const e = L[i];
      if (!e) continue;
      e.t += dt; e.flash = Math.max(0, e.flash - dt * 7);
      // 挤压回弹
      e.sqV += ((1 - e.squash) * 320 - e.sqV * 16) * Math.min(dt, 0.03); e.squash += e.sqV * Math.min(dt, 0.03);
      if (e.spawnT > 0) { e.spawnT -= dt; continue; }
      if (this.frozen) continue;
      if (e.burnT > 0) {
        e.burnT -= dt; e.burnTick -= dt;
        if (e.burnTick <= 0) { e.burnTick = 0.4; G.fx.burst(e.x, e.h * 0.7, e.z, { n: 2, color: 0xff8a2b, speed: [0, 1], up: [2, 4], size: [0.12, 0.24], shape: 4, g: -3, life: [0.3, 0.5] }); G.combat.strike(e, { kind: 'dot', raw: e.burn * 0.4, ang: 0, dir: 0, knock: 0, noGrow: true }); if (!e.alive) continue; }
      }
      if (e.slowT > 0) e.slowT -= dt; else e.slow = 0;
      if (e.frozenT > 0) { e.frozenT -= dt; }
      const k = e.frozenT > 0 ? 0 : 1 - e.slow;
      e.speedK = k;
      if (e.stun > 0) e.stun -= dt;
      else if (k > 0) e.def.ai(e, dt * (0.4 + 0.6 * k), G);
      if (!e.alive) continue;
      // 击退速度衰减
      e.x += e.vx * dt; e.z += e.vz * dt;
      const f = Math.exp(-6.5 * dt); e.vx *= f; e.vz *= f;
      // 邻居排斥
      const cx = Math.floor(e.x / CELL) + 512, cz = Math.floor(e.z / CELL) + 512;
      for (let gx = cx - 1; gx <= cx + 1; gx++) for (let gz = cz - 1; gz <= cz + 1; gz++) {
        const b = grid.get((gx << 10) | gz); if (!b) continue;
        for (const o of b) {
          if (o === e || !o.alive) continue;
          const dx = e.x - o.x, dz = e.z - o.z, rr = (e.r + o.r) * 0.92, d2 = dx * dx + dz * dz;
          if (d2 > rr * rr || d2 < 1e-6) continue;
          const d = Math.sqrt(d2), p = (rr - d) / d * 0.35 * clamp((o.def.weight ?? 1) / (e.def.weight ?? 1), 0.2, 2) * (o.elite ? 2 : 1);
          e.x += dx * p; e.z += dz * p;
        }
      }
      if (!e.def.ghost) G.world.collide(e, e.r * 0.8);
      else G.world.clampIn(e, 0.5);
      // 接触伤害
      if (e.def.touch !== false && h.alive && e.stun <= 0) {
        const rr = e.r * 0.8 + h.r * h.scale;
        if (dist2(e.x, e.z, h.x, h.z) < rr * rr && (e.yOff + e.y) < 1.2) h.hurt(e.def.dmg ?? 1, e.x, e.z);
      }
      e.def.pose?.(e, dt, G);
    }
  }

  render() {
    for (const e of this.list) {
      this.matrix(e, M);
      let tint = e.tint ?? WHITE;
      if (e.frozenT > 0 || e.slow > 0) tint = FROST; else if (e.burnT > 0) tint = BURN;
      else if (e.elite) tint = C.setRGB(1.25, 0.85 + 0.25 * Math.sin(e.t * 8), 0.75);
      e.arch.dyn.push(M, null, Math.max(e.flash, e.state === 'wind' && Math.sin(e.st * 30) > 0.3 ? 0.35 : 0), tint);
    }
  }
}

// ———————————— AI 积木，供 content/enemies 使用 ————————————
export const ai = {
  toHero(e, G) { return angOf(G.hero.x - e.x, G.hero.z - e.z); },
  distHero(e, G) { return Math.hypot(G.hero.x - e.x, G.hero.z - e.z); },
  turn(e, a, k, dt) { e.ang = dampAng(e.ang, a, k, dt); },
  /** 朝当前朝向移动 */
  walk(e, spd, dt, ang = e.ang) { e.x += Math.sin(ang) * spd * dt; e.z += Math.cos(ang) * spd * dt; },
  /** 小步蹦跳姿态 */
  hop(e, rate, height, dt) { e.hopT = (e.hopT ?? rand(1)) + dt * rate; const s = Math.abs(Math.sin(e.hopT * Math.PI)); e.yOff = s * height; e.tiltZ = Math.sin(e.hopT * Math.PI) * 0.12; },
  set(e, s) { e.state = s; e.st = 0; },
  damp, clamp,
};
