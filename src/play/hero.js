// 主角：移动、闪避、受伤与模型（圆头小勇者 + 飘带）。
import * as THREE from 'three';
import { merge, sph, cyl, rbox, cone, tor, dome } from '../render/geo.js';
import { toonMesh, toonMat, outlineMat, ghostMat, gradientMap } from '../render/toon.js';
import { angOf, clamp, damp, dampAng, wrapAng } from '../core/util.js';

const SKIN = 0xffd9b0, HAIR = 0x4a2a6a, RED = 0xff3b4e, BLUE = 0x2f6bff, NAVY = 0x24307a, GOLD = 0xffc933, WHITE = 0xfdfdff;

function buildBody() {
  return merge([
    { g: rbox(0.62, 0.62, 0.46, 0.18), c: BLUE, ct: 0x5a93ff, p: [0, 0.62, 0] },
    { g: cyl(0.36, 0.42, 0.2, 12), c: NAVY, p: [0, 0.4, 0] },
    { g: tor(0.33, 0.06, 6, 16), c: GOLD, p: [0, 0.52, 0], r: [Math.PI / 2, 0, 0], s: [1, 0.8, 1] },
    { g: rbox(0.16, 0.16, 0.08, 0.03), c: GOLD, p: [0, 0.52, 0.27] },
    { g: sph(0.17, 10, 8), c: WHITE, p: [-0.38, 0.8, 0], s: [1, 0.8, 1] },
    { g: sph(0.17, 10, 8), c: WHITE, p: [0.38, 0.8, 0], s: [1, 0.8, 1] },
  ]);
}
function buildHead() {
  const spikes = [];
  const add = (x, y, z, rx, rz, s) => spikes.push({ g: cone(0.17, 0.5, 6), c: HAIR, ct: 0x7a4ab0, p: [x, y, z], r: [rx, 0, rz], s });
  add(0, 0.52, -0.1, -0.5, 0, 1.1); add(-0.24, 0.44, -0.12, -0.55, 0.6, 1); add(0.24, 0.44, -0.12, -0.55, -0.6, 1);
  add(-0.36, 0.2, -0.24, -1.1, 0.8, 0.95); add(0.36, 0.2, -0.24, -1.1, -0.8, 0.95); add(0, 0.24, -0.42, -1.5, 0, 1.15);
  add(-0.12, 0.5, 0.2, 0.55, 0.3, 0.8); add(0.14, 0.5, 0.2, 0.6, -0.35, 0.8);
  return merge([
    { g: sph(0.44, 18, 14), c: SKIN, s: [1, 0.94, 0.96] },
    { g: dome(0.47, 18, 8, 0.52), c: HAIR, ct: 0x7a4ab0, p: [0, 0.03, -0.03], r: [-0.28, 0, 0] },
    ...spikes,
    { g: tor(0.45, 0.065, 8, 24), c: RED, p: [0, 0.12, 0], r: [Math.PI / 2 - 0.12, 0, 0] },
    { g: sph(0.075, 10, 8), c: 0x2a1840, p: [-0.16, -0.03, 0.4], s: [0.9, 1.35, 0.5] },
    { g: sph(0.075, 10, 8), c: 0x2a1840, p: [0.16, -0.03, 0.4], s: [0.9, 1.35, 0.5] },
    { g: sph(0.028, 6, 5), c: WHITE, p: [-0.135, 0.02, 0.44] },
    { g: sph(0.028, 6, 5), c: WHITE, p: [0.185, 0.02, 0.44] },
    { g: sph(0.07, 8, 6), c: 0xff9a9a, p: [-0.28, -0.14, 0.32], s: [1, 0.6, 0.5] },
    { g: sph(0.07, 8, 6), c: 0xff9a9a, p: [0.28, -0.14, 0.32], s: [1, 0.6, 0.5] },
  ]);
}

/** 飘带：verlet 链条 + 条带网格 */
class Scarf {
  constructor(scene, n = 9, color = RED) {
    this.n = n; this.p = Array.from({ length: n }, () => ({ x: 0, y: 1, z: 0, px: 0, py: 1, pz: 0 }));
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.smo = new THREE.BufferAttribute(new Float32Array(n * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const g = new THREE.BufferGeometry(), idx = [];
    g.setAttribute('position', this.pos); g.setAttribute('aSmooth', this.smo);
    const nor = new Float32Array(n * 6); for (let i = 1; i < nor.length; i += 3) nor[i] = 1;
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    for (let i = 0; i < n - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.MeshToonMaterial({ color, gradientMap, side: THREE.DoubleSide }));
    const om = outlineMat(); om.side = THREE.DoubleSide;
    this.out = new THREE.Mesh(g, om);
    this.out.position.y = -0.03;
    for (const m of [this.mesh, this.out]) { m.frustumCulled = false; scene.add(m); }
    this.mesh.castShadow = true;
  }
  snap(x, y, z) { for (const q of this.p) { q.x = q.px = x; q.y = q.py = y; q.z = q.pz = z; } }
  update(dt, x, y, z, scale, t) {
    const seg = 0.2 * scale, P = this.p;
    P[0].x = x; P[0].y = y; P[0].z = z;
    const f = Math.min(dt, 0.033);
    for (let i = 1; i < P.length; i++) {
      const q = P[i], vx = (q.x - q.px) * 0.9, vy = (q.y - q.py) * 0.9, vz = (q.z - q.pz) * 0.9;
      q.px = q.x; q.py = q.y; q.pz = q.z;
      q.x += vx + Math.sin(t * 7 + i * 0.9) * 0.35 * f; q.y += vy - 5 * f * f * 8; q.z += vz + Math.cos(t * 6 + i) * 0.3 * f;
      if (q.y < 0.12) q.y = 0.12;
    }
    for (let k = 0; k < 4; k++) for (let i = 1; i < P.length; i++) {
      const a = P[i - 1], b = P[i], dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dx, dy, dz) || 1e-4, e = (d - seg) / d;
      const wa = i === 1 ? 0 : 0.5, wb = 1 - wa;
      a.x += dx * e * wa; a.y += dy * e * wa; a.z += dz * e * wa; b.x -= dx * e * wb; b.y -= dy * e * wb; b.z -= dz * e * wb;
    }
    const arr = this.pos.array, sm = this.smo.array;
    for (let i = 0; i < P.length; i++) {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)];
      let dx = b.x - a.x, dz = b.z - a.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      const w = 0.13 * scale * (i === P.length - 1 ? 1.35 : 0.8 + i * 0.05), q = P[i], o = i * 6;
      arr[o] = q.x - dz * w; arr[o + 1] = q.y; arr[o + 2] = q.z + dx * w; arr[o + 3] = q.x + dz * w; arr[o + 4] = q.y; arr[o + 5] = q.z - dx * w;
      sm[o] = -dz; sm[o + 2] = dx; sm[o + 3] = dz; sm[o + 5] = -dx;
    }
    this.pos.needsUpdate = this.smo.needsUpdate = true;
  }
  visible(v) { this.mesh.visible = this.out.visible = v; }
}

export class Hero {
  constructor(G) {
    this.G = G;
    this.mat = toonMat();
    this.group = new THREE.Group();
    this.body = toonMesh(buildBody(), { mat: this.mat });
    this.head = toonMesh(buildHead(), { mat: this.mat });
    this.head.position.y = 1.3;
    const foot = merge([{ g: rbox(0.22, 0.18, 0.34, 0.08), c: 0x7a3b22, p: [0, 0.09, 0.04] }]);
    this.fl = toonMesh(foot, { mat: this.mat }); this.fr = toonMesh(foot, { mat: this.mat });
    const hand = merge([{ g: sph(0.13, 10, 8), c: WHITE }]);
    this.hl = toonMesh(hand, { mat: this.mat }); this.hr = toonMesh(hand, { mat: this.mat });
    this.group.add(this.body, this.head, this.fl, this.fr);
    G.view.scene.add(this.group, this.hl, this.hr);
    // 站到 Boss、大怪背后时透出一个影子，不然看不见自己在哪儿。画的次序：别的东西 → 影子的边 → 影子 → 本体
    this.ghosts = [[ghostMat(0xfff6df, 2.4), 5], [ghostMat(0x6a4be0), 6]].flatMap(([mat, order]) => [this.body, this.head].map((m) => { const q = new THREE.Mesh(m.geometry, mat); q.renderOrder = order; m.add(q); return q; }));
    for (const o of [this.group, this.hl, this.hr]) o.traverse((q) => { if (q.isMesh && !this.ghosts.includes(q)) q.renderOrder = 7; });
    this.scarf = new Scarf(G.view.scene);
    this.reset(0, 0);
  }

  reset(x, z) {
    Object.assign(this, { x, z, y: 0, vx: 0, vz: 0, face: 0, aimAng: 0, scale: 1, girth: 1, r: 0.42, alive: true, iframe: 0, dash: null, dashCd: 0, dashN: 1, step: 0, lean: 0, flash: 0, speedNow: 0, frozen: false, pose: null });
    this.hp = this.maxHp = this.G.stats?.maxHp ?? 4;
    this.scarf.snap(x, 1, z);
    this.visible(true);
  }
  visible(v) { this.group.visible = this.hl.visible = this.hr.visible = v; this.scarf.visible(v); }

  lunge(ang, v) {
    const m = this.G.input.move, k = m.x || m.z ? 0.5 : 1;
    this.vx += Math.sin(ang) * v * k; this.vz += Math.cos(ang) * v * k;
  }

  /** 该朝哪挥：光标或右摇杆 > 最近的敌人 > 移动方向 > 面朝。出招前也要先算一次，否则第一刀用的是上一帧的朝向 */
  takeAim() {
    const { input: inp, enemies, sword } = this.G, m = inp.move, t = inp.aim === null && enemies.autoAim(this, sword.reach);
    this.aimAng = inp.aim ?? (t ? angOf(t.x - this.x, t.z - this.z) : Math.hypot(m.x, m.z) > 0.1 ? angOf(m.x, m.z) : this.face);
  }

  tryDash() {
    if (this.dash || this.dashN <= 0 || this.G.sword.ultState) return false;
    const m = this.G.input.move;
    const a = m.x || m.z ? angOf(m.x, m.z) : this.aimAng;
    this.dashN--; if (this.dashCd <= 0) this.dashCd = this.G.stats.dashCd;
    this.dash = { t: 0, dur: 0.19, a, x0: this.x, z0: this.z };
    this.iframe = Math.max(this.iframe, 0.3);
    this.face = a;
    this.G.audio.play('dash');
    this.G.fx.dust(this.x, 0.2, this.z, 8, 0.4, 0xffffff);
    this.G.bus.emit('dash', this.dash);
    return true;
  }

  heal(n) {
    if (this.hp >= this.maxHp) return false;
    this.hp = Math.min(this.maxHp, this.hp + n);
    this.G.fx.stars(this.x, 1.4, this.z, 8, 0xff7a9a);
    this.G.audio.play('heal'); this.G.bus.emit('heal', n);
    return true;
  }

  /** 受伤：扣血，剑断一截，剑尖那颗跟着飞出去（可捡回）。o.push 把主角推到离 (fx,fz) 至少这么远；o.iframe 无敌秒数 */
  hurt(dmg, fx, fz, o = {}) {
    const G = this.G;
    if (!this.alive || this.iframe > 0 || this.dash || G.game.state !== 'play') return false;
    const ev = { dmg: dmg + G.director.rage, cancel: false, x: fx, z: fz };
    G.bus.emit('prehurt', ev);
    if (ev.cancel) { this.iframe = 0.5; return false; }
    this.hp -= ev.dmg; this.iframe = o.iframe ?? 1.1; this.flash = 1;
    const a = angOf(this.x - fx, this.z - fz);
    const kick = Math.max(11, ((o.push ?? 0) - Math.hypot(this.x - fx, this.z - fz)) * 13);
    this.vx += Math.sin(a) * kick; this.vz += Math.cos(a) * kick;
    const lost = G.sword.chip(G.stats.chipFrac); for (let i = 0; i < (G.stage.def.loseN ?? 1); i++) G.beads.knock(fx, fz, i ? 0 : lost);
    G.sword.swing = G.sword.raise = null; G.run.killer = G.enemies.acting?.id ?? G.director.boss?.id ?? null;
    G.run.hurts++;
    G.time.hitstop(0.1); G.view.shake(0.55); G.audio.play('hurt');
    G.fx.burst(this.x, 1, this.z, { n: 14, color: 0xff4a5e, speed: [4, 11], up: [2, 7], size: [0.12, 0.28] });
    G.bus.emit('hurt', { dmg: ev.dmg, lost });
    if (this.hp <= 0) {
      const d = { cancel: false }; G.bus.emit('predeath', d);
      if (d.cancel) { this.hp = Math.max(1, this.hp); return true; }
      this.hp = 0; this.alive = false; G.game.onHeroDeath();
    }
    return true;
  }

  update(dt) {
    const G = this.G, s = G.stats, inp = G.input, sw = G.sword;
    this.iframe -= dt; this.flash = Math.max(0, this.flash - dt * 5);
    if (this.dashCd > 0 && (this.dashCd -= dt) <= 0) { this.dashN = Math.min(s.dashN, this.dashN + 1); if (this.dashN < s.dashN) this.dashCd = s.dashCd; }
    this.dashN = Math.min(this.dashN, s.dashN);
    const L4 = Math.min(sw.shown, 40); this.scale = damp(this.scale, 1 + L4 * 0.034, 3, dt); this.girth = 1 + L4 * 0.02; this.r = 0.42 * this.girth / this.scale; // 画大一点好找；挨打的身板（girth）另算，不跟着胖
    const ctl = this.alive && !this.frozen && (G.game.state === 'play' || G.game.state === 'win');
    const mx = ctl ? inp.move.x : 0, mz = ctl ? inp.move.z : 0, moving = Math.hypot(mx, mz);

    if (ctl) this.takeAim();
    const spd = s.speed * this.girth * (sw.swing ? 0.8 : sw.thrust ? 0.45 : sw.raise ? 0.55 : 1);
    if (this.dash) {
      const d = this.dash; d.t += dt;
      const v = spd * 4.1;
      this.vx = Math.sin(d.a) * v; this.vz = Math.cos(d.a) * v;
      if (Math.random() < dt * 60) G.fx.burst(this.x, 0.7, this.z, { n: 1, color: 0xffffff, speed: [0, 1], up: [0, 1], size: [0.3, 0.5], life: [0.2, 0.3], shape: 4, g: 0, grow: true });
      if (d.t >= d.dur) { this.dash = null; this.vx *= 0.3; this.vz *= 0.3; G.bus.emit('dashEnd', d); }
    } else {
      const k = moving > 0.05 ? 16 : 13;
      this.vx = damp(this.vx, mx * spd, k, dt); this.vz = damp(this.vz, mz * spd, k, dt);
    }
    this.x += this.vx * dt; this.z += this.vz * dt;
    G.world.collide(this, this.r * this.scale);
    this.speedNow = Math.hypot(this.vx, this.vz);
    const want = sw.busy ? this.aimAng : moving > 0.1 ? angOf(mx, mz) : this.face;
    if (!this.pose) this.face = dampAng(this.face, want, sw.busy ? 26 : 13, dt);
    this.animate(dt);
  }

  animate(dt) {
    const G = this.G, sw = G.sword, g = this.group, t = G.time.now, k = this.scale;
    const run = clamp(this.speedNow / 6, 0, 1);
    this.step += dt * (6 + this.speedNow * 1.1 / k) * (run > 0.1 ? 1 : 0.3);
    const bob = run > 0.1 ? Math.abs(Math.sin(this.step)) * 0.12 : Math.sin(t * 3) * 0.02;
    g.position.set(this.x, this.y + bob * k, this.z);
    g.rotation.set(0, wrapAng(this.face), 0);
    g.scale.setScalar(k); for (const q of this.ghosts) q.visible = G.game.state === 'play';
    const lean = this.dash ? 0.6 : run * 0.16;
    this.lean = damp(this.lean, lean, 14, dt);
    this.body.rotation.x = this.lean;
    this.head.rotation.x = this.lean * 0.4;
    this.head.position.set(0, 1.3 + Math.sin(this.step * 2) * 0.02, this.lean * 0.45);
    const sL = Math.sin(this.step) * run, sR = -sL;
    this.fl.position.set(-0.17, Math.max(0, sL) * 0.2, sL * 0.26); this.fr.position.set(0.17, Math.max(0, sR) * 0.2, sR * 0.26);
    // 双手跟随剑柄
    const a = sw.ang, hx = Math.sin(a), hz = Math.cos(a), px = Math.cos(a), pz = -Math.sin(a), hy = this.y + 0.92 * k;
    this.hr.position.set(this.x + hx * 0.36 * k, hy + bob, this.z + hz * 0.36 * k);
    if (sw.busy || sw.shown > 9) this.hl.position.set(this.x + (hx * 0.24 - px * 0.05) * k, hy + bob, this.z + (hz * 0.24 - pz * 0.05) * k);
    else { const f = this.face + 1.5; this.hl.position.set(this.x + Math.sin(f) * 0.46 * k, this.y + (0.7 + sL * 0.1) * k, this.z + Math.cos(f) * 0.46 * k); }
    this.hl.scale.setScalar(k); this.hr.scale.setScalar(k);
    const blink = this.iframe > 0 && this.alive && !this.frozen && !this.dash && !sw.ultState && Math.sin(t * 45) > 0.2;
    this.mat.userData.flash.value = Math.max(this.flash, blink ? 0.55 : 0);
    const back = this.face + Math.PI;
    this.scarf.update(dt, this.x + Math.sin(back) * 0.3 * k, this.y + (1.02 + bob) * k, this.z + Math.cos(back) * 0.3 * k, k, t);
  }
}
