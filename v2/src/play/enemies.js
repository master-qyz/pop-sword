// 敌人管理：生成、AI 调度、拥挤分离、受击 / 死亡 / 切割、渲染。
// 行为与外形在 src/content/enemies/*.js 中定义。
import * as THREE from 'three';
import { ENEMIES } from '../content/enemies/index.js';
import { TAU, angOf, clamp, dampAng, damp, rand, dist2 } from '../core/util.js';

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), P = new THREE.Vector3(), S = new THREE.Vector3(), C = new THREE.Color(), WHITE = new THREE.Color(1, 1, 1);
const FROST = new THREE.Color(0.55, 0.85, 1.35), BURN = new THREE.Color(1.5, 0.75, 0.5);
const CELL = 2.4;
const BREAK = new Set(['thrust', 'throw', 'burst', 'ult', 'boom', 'shatter']); // 能打断前摇的

export class Enemies {
  constructor(G) { this.G = G; this.list = []; this.targets = []; this.grid = new Map(); this.frozen = false; this.acting = null; this.winding = 0; }
  clear() { this.list.length = 0; this.targets.length = 0; this.frozen = false; this.acting = null; }
  get count() { return this.list.length; }

  /** 注册非普通敌人的可命中目标（Boss 部件等）。需含 { x, z, r, h, alive, takeHit(hit) } */
  addTarget(t) { this.targets.push(t); return t; }
  removeTarget(t) { const i = this.targets.indexOf(t); if (i >= 0) this.targets.splice(i, 1); }

  /** 生成敌人。o: { scale, elite, heart 死了掉不掉心, hpMul, instant, y, vx, vz, lv 串上算几级, soul 魂潮里的发光怪 } */
  spawn(id, x, z, o = {}) {
    const def = ENEMIES[id];
    if (!def) throw new Error(`未知敌人: ${id}`);
    const st = this.G.stage?.def ?? {}, scale = (o.scale ?? 1) * (def.scale ?? 1) * (st.size ?? 1) * rand(0.94, 1.06);
    const hp = def.hp * (st.hpMul ?? 1) * (o.hpMul ?? 1) * (o.elite ? 9 : 1);
    const e = {
      id, def, G: this.G, arch: this.G.arch.get(def.arch ?? id), x, z, y: o.y ?? 0, vx: o.vx ?? 0, vz: o.vz ?? 0, vy: 0,
      ang: rand(TAU), hp, maxHp: hp, r: def.r * scale * (o.elite ? 1.5 : 1), h: def.h * scale * (o.elite ? 1.6 : 1),
      scale: scale * (o.elite ? 1.6 : 1), elite: !!o.elite, alive: true, t: rand(10), state: 'idle', st: 0, flash: 0, spawnT: o.instant ? 0 : 0.45,
      squash: 1, sqV: 0, tiltX: 0, tiltZ: 0, yOff: 0, stun: 0, slow: 0, slowT: 0, burn: 0, burnT: 0, burnTick: 0, frozenT: 0, cd: rand(0.4, 1.4), warn: null,
      growMul: (def.growMul ?? 1) * (o.elite ? 4 : 1), ultMul: o.elite ? 8 : def.ultMul ?? 1, tint: null, minion: o.minion,
      lv: o.lv ?? (o.elite ? 2 : 1), soul: o.soul ? { t: 0, flee: false, side: Math.random() < 0.5 ? 1 : -1 } : null, thief: null, steal: null, name: o.name ?? null, heart: !!o.heart,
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
    if (e.soul) { e.squash = 0.8; return { blocked: true, soul: true }; } // 魂潮的怪砍不死，只能串
    if (G.stats.edge >= 2 && (e.def.armor || e.shield) && !hit.raw) hit.tip = true; // 锋：铁甲当纸切
    const r = e.def.onHit?.(e, hit, G);
    if (r?.block) { e.flash = 0.4; e.sqV -= 3; return { blocked: true }; }
    e.hp -= hit.amount * (e.frozenT > 0 ? 1.5 : 1);
    e.flash = 1; e.squash = 0.72; e.sqV = 0;
    // 出手时有霸体：普通挥砍砍不断，得靠串、甩、合体的爆发，或者躲开
    const windup = e.state === 'wind' && !BREAK.has(hit.kind) && e.frozenT <= 0;
    // 韧性：刚挨过一下的，接着挨砍就退得少、愣得短，会顶着剑往前冲
    const st = this.G.stage.def, firm = hit.kind !== 'thrust' && hit.kind !== 'throw' && hit.kind !== 'burst' && e.firmT > 0 ? 1 - (st.tough ?? 0) : 1; e.firmT = 1.4;
    const kb = (windup ? 0.2 : firm) * G.stats.knock * (hit.knock ?? (hit.kind === 'thrust' ? 1.5 : 1)) * 7.5 / (e.def.weight ?? 1) / (e.elite ? 3 : 1);
    // 击退方向：主要沿径向向外，带一点挥砍切向
    const kx = Math.sin(hit.ang) * 0.75 + Math.sin(hit.dir) * 0.55, kz = Math.cos(hit.ang) * 0.75 + Math.cos(hit.dir) * 0.55;
    e.vx += kx * kb; e.vz += kz * kb;
    if (!e.elite && (e.def.weight ?? 1) < 2.5 && !windup) { e.stun = Math.max(e.stun, 0.22 * firm); if (e.state === 'wind' && !e.def.armor) this.cancel(e); }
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
      G.pickups.drop(e.x, e.z, { coin: (Math.random() < (e.def.coinP ?? 0.22) * (st.coinK ?? 1) || e.elite ? (e.def.coin ?? 1) * (st.coinMul ?? 1) : 0) * (e.elite ? 10 : 1), heart: e.heart ? 1 : 0 });
      if (e.elite) { G.time.slow(0.3, 0.25); G.view.shake(0.4); G.audio.play('eliteDown'); G.fx.ring(e.x, e.z, 5, { color: 0xffe14a }); }
      e.def.onDeath?.(e, hit ?? {}, G);
      G.bus.emit('kill', { e, hit });
    }
  }

  /** 活着摘走（被串上剑、逃出岛）：不算死，也不掉东西 */
  remove(e) {
    e.alive = false; if (e.warn) { e.warn.cancelled = true; e.warn = null; } if (e.steal) e.steal.thief = null;
    const i = this.list.indexOf(e); if (i >= 0) this.list.splice(i, 1); this.removeTarget(e);
  }
  /** 静默清场（切换阶段 / 终结斩）：全部变成泡泡 */
  popAll(drop = true) { for (const e of [...this.list]) this.kill(e, drop ? { kind: 'blast', ang: rand(TAU), dir: rand(TAU), amount: 1, raw: 1 } : { kind: 'silent' }); }

  /** 触屏/手柄自动瞄准：射程内角度与距离综合最优的目标 */
  autoAim(h, reach) {
    let best = null, bs = 1e9;
    const lim = (reach + 3.5) ** 2;
    for (const t of this.targets) {
      if (!t.alive || t.noAim || t.soul) continue;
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
    this.winding = 0; for (const e of L) if (e.warn) this.winding++;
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
      if (e.firmT > 0) e.firmT -= dt;
      if (e.slowT > 0) e.slowT -= dt; else e.slow = 0;
      if (e.frozenT > 0) { e.frozenT -= dt; }
      const k = e.frozenT > 0 ? 0 : 1 - e.slow;
      e.speedK = k;
      this.acting = e;
      if (e.leap && this.leapMind(e, dt)) { e.def.pose?.(e, dt, G); continue; }
      if (e.stun > 0) e.stun -= dt;
      else if (k > 0 && !(e.soul ? this.soulMind(e, dt) : (e.thief || e.steal) && G.beads.mind(e, dt * k))) this.think(e, dt * (0.4 + 0.6 * k));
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
      if (e.def.touch !== false && !e.soul && !e.thief && h.alive && e.stun <= 0) {
        const rr = e.r * 0.8 + h.r * h.scale;
        if (dist2(e.x, e.z, h.x, h.z) < rr * rr && (e.yOff + e.y) < 1.2) h.hurt(e.def.dmg ?? 1, e.x, e.z);
      }
      e.def.pose?.(e, dt, G);
    }
    this.acting = null;
  }
  /** 前摇（头顶挂着预警时）按这一站的 wind 加快；同时出手的只数不超过 swarm */
  think(e, dt) {
    const d = this.G.stage.def;
    if (e.warn) dt /= d.wind ?? 1; else dt *= d.haste ?? 1;
    if (!e.warn && e.cd < 0.12 && this.winding >= (d.swarm ?? 99) && !e.elite) e.cd = 0.12 + rand(0.35);
    e.def.ai(e, dt, this.G);
  }
  // ———————————— 飞扑 ————————————
  /** 现在能不能扑：地上走的小怪，手头没在忙 */
  canLeap(e) { return e.alive && !e.leap && !e.elite && !e.soul && !e.thief && !e.steal && !e.warn && !e.act && !e.shield && !e.ward && e.spawnT <= 0 && e.frozenT <= 0 && e.stun <= 0 && !e.def.armor && !e.def.ghost && !e.def.noLeap && e.def.speed > 0 && e.state !== 'wind'; }
  /** 从蹲下到落地要多久，D 为跳多远 */
  leapTime(D) { return 0.28 + clamp(0.66 + D * 0.016, 0.7, 1.1) * (this.G.stage.def.wind ?? 1); }
  /** 蹲一下，然后跳过剑身，砸向 (x,z)。人在天上时砍不着，落地后会摔懵一会儿，正好串走 */
  leap(e, x, z, wait = 0) { const o = { x, z }; this.G.world.clampIn(o, 1.2); e.leap = { t: -wait, phase: 'crouch', x: o.x, z: o.z }; e.stun = 0; }
  leapMind(e, dt) {
    const G = this.G, h = G.hero, q = e.leap, wind = G.stage.def.wind ?? 1; q.t += dt;
    if (q.phase === 'crouch') {
      if (e.stun > 0 || e.frozenT > 0) { e.leap = null; if (e.state === 'leap') ai.set(e, 'idle'); return false; }
      if (q.t < 0) { e.cd = Math.max(e.cd, 0.2); return false; } // 排着队等起跳，别又去干别的
      e.state = 'leap'; e.yOff = 0; e.ang = dampAng(e.ang, angOf(q.x - e.x, q.z - e.z), 16, dt); e.squash = 1 - 0.4 * clamp(q.t / 0.26, 0, 1); e.sqV = 0; e.tiltX = 0; e.flash = Math.max(e.flash, Math.sin(q.t * 40) > 0 ? 0.5 : 0);
      if (q.t < 0.28) return true;
      const D = Math.hypot(q.x - e.x, q.z - e.z), r = 1.25 * (G.stage.def.size ?? 1) + e.r * 0.9; q.phase = 'air'; q.t = 0; q.x0 = e.x; q.z0 = e.z; q.r = r; q.top = 2.6 + D * 0.13; q.dur = this.leapTime(D) - 0.28;
      this.removeTarget(e); e.warn = G.fx.warn('circle', q.x, q.z, { r, life: q.dur / wind, onDone: () => { e.warn = null; } }); e.squash = 1.5; G.fx.dust(e.x, 0.1, e.z, 5, 0.5); G.audio.play('leap', { x: e.x, dur: q.dur });
      return true;
    }
    if (q.phase === 'air') {
      const p = clamp(q.t / q.dur, 0, 1); e.x = q.x0 + (q.x - q.x0) * p; e.z = q.z0 + (q.z - q.z0) * p; e.yOff = Math.sin(p * Math.PI) * q.top; e.tiltX = p * TAU; e.vx = e.vz = 0;
      if (p < 1) return true;
      e.yOff = 0; e.tiltX = 0; e.squash = 0.45; e.sqV = 0; q.phase = 'down'; q.t = 0; this.targets.push(e); if (e.warn) { e.warn.cancelled = true; e.warn = null; }
      G.fx.dust(e.x, 0.1, e.z, 8, q.r * 0.7); G.fx.ring(e.x, e.z, q.r * 1.2, { color: 0xffffff, life: 0.25 }); G.audio.play('plop', { x: e.x }); G.view.shake(0.06);
      if (h.alive && dist2(e.x, e.z, h.x, h.z) < (q.r + h.r * h.scale * 0.5) ** 2) h.hurt(1, e.x, e.z);
      return true;
    }
    if (q.t > 0.7 + (G.stage.def.omen?.daze ?? 0)) { e.leap = null; e.state = 'idle'; e.st = 0; e.cd = rand(0.5, 1.2); return false; }
    e.tiltZ = Math.sin(q.t * 22) * 0.16 * Math.max(0.3, 1 - q.t); e.x += e.vx * dt; e.z += e.vz * dt; const f = Math.exp(-6.5 * dt); e.vx *= f; e.vz *= f;
    return true;
  }
  /** 魂潮里的发光怪：在主角身边绕，不伤人；有一只被串走，其余拔腿就跑 */
  soulMind(e, dt) {
    const G = this.G, h = G.hero, q = e.soul, a = angOf(h.x - e.x, h.z - e.z), d = Math.hypot(h.x - e.x, h.z - e.z); q.t += dt;
    if (q.flee || q.t > 13) {
      q.flee = true; q.out = (q.out ?? 0) + dt; e.ang = a + Math.PI; e.x += Math.sin(e.ang) * 9.5 * dt; e.z += Math.cos(e.ang) * 9.5 * dt; ai.hop(e, 5, 0.4, dt);
      if (q.out > 1.5) { G.fx.pop(e.x, e.h * 0.5, e.z, 0xfff3b0, 1); this.remove(e); }
      return true;
    }
    const R = Math.min(G.sword.reach * 0.8 + 2.4, 11), w = a + Math.PI / 2 * q.side, k = clamp((d - R) * 0.5, -1, 1);
    e.ang = dampAng(e.ang, a, 6, dt); e.x += (Math.sin(a) * k * 4 + Math.sin(w) * 1.6) * dt; e.z += (Math.cos(a) * k * 4 + Math.cos(w) * 1.6) * dt; ai.hop(e, 3, 0.3, dt);
    if (Math.random() < dt * 9) G.fx.burst(e.x, e.h, e.z, { n: 1, color: 0xfff3b0, r: e.r, speed: [0, 0.6], up: [2, 4], size: [0.14, 0.3], shape: 1, g: -2, life: [0.4, 0.7] });
    return true;
  }

  render() {
    for (const e of this.list) {
      this.matrix(e, M);
      let tint = e.tint ?? WHITE;
      if (e.soul) tint = C.setRGB(1.35, 1.3 + 0.2 * Math.sin(e.t * 7), 0.95);
      else if (e.frozenT > 0 || e.slow > 0) tint = FROST; else if (e.burnT > 0) tint = BURN;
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
