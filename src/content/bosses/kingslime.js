// 史莱姆大王：跳、扑、滚着撞、鼓腮喷弹。跌破 2/3、1/3 各裂出一窝小王。
// 破绽三种：腾空那一砸被躲开就摊成一滩；撞上石头屋子或岛沿就晕；鼓腮时挨一发大的就呛着。
import * as THREE from 'three';
import { Boss } from './base.js';
import { merge, dome, sph, cone, cyl, box, tor } from '../../render/geo.js';
import { toonMat, toonMesh } from '../../render/toon.js';
import { TAU, clamp, damp, ease, lerp } from '../../core/util.js';

const EYE = 0x24123f;
const eyes = (s) => [-0.3, 0.3].flatMap((x) => [{ g: sph(0.13, 10, 8), c: EYE, p: [x, 0.62, 0.86], s }, { g: sph(0.045, 6, 5), c: 0xffffff, p: [x + 0.04, 0.62 + 0.1 * s[1] / 1.5, 0.95] }]);
// 三张脸：平时、挨过咬之后（倒竖眉、咬牙）、晕了（叉叉眼、吐舌头）
const FACES = {
  calm: () => [...eyes([0.9, 1.5, 0.5]), { g: sph(0.16, 10, 6), c: 0xff6a8a, p: [0, 0.4, 0.95], s: [1.3, 0.6, 0.4] }],
  mad: () => [...eyes([1, 1.25, 0.5]), ...[-1, 1].map((s) => ({ g: box(0.36, 0.1, 0.14), c: EYE, p: [s * 0.29, 0.86, 0.86], r: [0, 0, s * 0.5] })), { g: box(0.44, 0.17, 0.1), c: EYE, p: [0, 0.36, 0.96] }, ...[-0.13, 0, 0.13].map((x) => ({ g: box(0.1, 0.11, 0.06), c: 0xffffff, p: [x, 0.36, 1.01] }))],
  dizzy: () => [...[-0.3, 0.3].flatMap((x) => [0.78, -0.78].map((r) => ({ g: box(0.36, 0.1, 0.12), c: EYE, p: [x, 0.62, 0.92], r: [0, 0, r] }))), { g: sph(0.15, 10, 8), c: EYE, p: [0, 0.32, 0.95], s: [1, 1, 0.4] }, { g: sph(0.12, 8, 6), c: 0xff6a8a, p: [0.06, 0.2, 1.02], s: [0.9, 1.4, 0.4] }],
};
// 每个阶段一套固定次序，看两轮就能背下来。首站教招，后面几站从第二套打起
const SEQ = [['hop', 'hop', 'soar', 'spit', 'hop', 'slide'], ['slide', 'hops', 'spit', 'soar', 'hop', 'slide'], ['soar', 'slide2', 'hops', 'spit', 'soar', 'slide2']];

export class KingSlime extends Boss {
  constructor(G, x, z) {
    super(G, x, z, { kind: 'slime', food: 'slime', id: 'kingslime', name: '史莱姆大王', hp: 1500, color: 0x6fc4ff, L: 3, gem: 1.25 });
    const skin = toonMat(), mk = (parts, mat = this.mat) => toonMesh(merge(parts), { mat }); // 脸单用一份材质：全身闪金时表情还得看得清
    this.body = mk([{ g: dome(1, 40, 22, 0.64), c: 0x2a78e8, ct: 0x9fe6ff, p: [0, 0.34, 0] }, { g: sph(0.2, 10, 8), c: 0xf0fcff, p: [-0.4, 1.05, 0.3], s: [1, 0.55, 1] }]);
    this.faces = Object.fromEntries(Object.entries(FACES).map(([k, f]) => { const m = mk(f(), skin); m.visible = false; this.group.add(m); return [k, m]; }));
    this.crown = mk([{ g: cyl(0.4, 0.36, 0.2, 14), c: 0xffc82e, p: [0, 0.1, 0] }, ...Array.from({ length: 6 }, (_, i) => ({ g: cone(0.1, 0.3, 6), c: 0xffd95a, p: [Math.sin(i / 6 * TAU) * 0.35, 0.32, Math.cos(i / 6 * TAU) * 0.35] })), { g: sph(0.09, 8, 6), c: 0xff3b5e, p: [0, 0.12, 0.38] }]);
    this.lip = mk([{ g: tor(1, 0.1, 8, 40), c: 0x6fc4ff, r: [Math.PI / 2, 0, 0] }]); this.lip.visible = false; // 摊开时外缘那一圈
    this.shade = new THREE.Mesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x1d1238, transparent: true, opacity: 0.42, depthWrite: false })); this.shade.visible = false; this.shade.renderOrder = 4; // 飞上天之后追着人走的影子
    this.group.add(this.body, this.crown, this.lip, this.shade);
    // 四处能被咬的地方，按先后：右上、左上、右腰、左腰
    this.sites = [[0.66, 0.6, 0.46], [-0.7, 0.55, 0.46], [-0.45, 0.62, -0.64], [0.6, 0.45, -0.66]].map((n, i) => {
      const at = new THREE.Object3D(); at.position.set(n[0] * 1.05, 0.34 + n[1] * 1.05, n[2] * 1.05); this.body.add(at);
      return { at, mesh: this.body, c: [n[0] * 1.12, 0.34 + n[1] * 1.12, n[2] * 1.12], r: i < 2 ? 0.62 : 0.54, color: 0xd8f6ff, deep: 0x2356c4, chunk: 0x6fc4ff };
    });
    this.size = this.body0 = 3; this.sq = 0.3; this.sqV = 0; this.wide = 1; this.lean = 0; this.splits = 0; this.y = 16; this.loose = 0;
    this.core = this.part({ r: 2.6, h: 3.4 }); this.aim = { x, z }; this.set('intro');
  }
  get phase() { return this.splits; }
  /** 当前体型（米） */
  get R() { return this.size * this.gk; }
  topAt(v) { return v.set(this.x, this.y + this.R * (this.sq * 1.34 + 0.35), this.z); }

  think(dt) {
    const G = this.G, h = G.hero, k = this.gk, fast = this.hasteK * (1 + this.splits * 0.16), ph = Math.max(this.splits, Math.min(this.hard, 1));
    switch (this.state) {
      case 'intro': // 从天而降
        this.y = 16 * (1 - ease.inQuad(clamp(this.st / 0.7, 0, 1)));
        if (this.st >= 0.7) { this.y = 0; this.land(6); this.set('rest'); }
        break;
      case 'rest':
        this.turn(this.toHero(), 5, dt);
        if (this.st > (this.restT ?? 1) / fast) { const L = SEQ[ph]; let m = L[this.seq++ % L.length]; if (this.distHero() > 24 * k && m === 'spit') m = 'soar'; this.start(m); }
        break;
      case 'crouch': // 蹲
        this.sq = damp(this.sq, 0.55, 10, dt); this.turn(this.toHero(), 6, dt);
        if (this.st > (this.hopN < this.hopMax ? 0.22 : this.W(0.42))) this.hop();
        break;
      case 'air': {
        const p = clamp(this.st / this.air, 0, 1);
        this.x = this.from.x + (this.to.x - this.from.x) * p; this.z = this.from.z + (this.to.z - this.from.z) * p; this.y = Math.sin(p * Math.PI) * (6 + this.air * 2) * k;
        if (p >= 1) { this.y = 0; this.land(this.hopR); this.strikeHero(this.x, this.z, this.hopR); if (--this.hopN > 0) this.set('crouch'); else { this.restT = 1.15; this.set('rest'); } }
        break;
      }
      case 'gather': // 大跳前憋一口气：整个压扁，越抖越凶
        this.sq = damp(this.sq, 0.4, 9, dt); this.lean = Math.sin(this.st * 55) * 0.05 * this.st; this.turn(this.toHero(), 6, dt);
        if (this.st > this.W(0.6)) {
          this.lean = 0; this.sqV = 9; this.aim.x = h.x; this.aim.z = h.z; this.lock = false; this.set('soar'); G.audio.play('bossjump', { big: true }); G.fx.dust(this.x, 0.2, this.z, 18, 2 * k);
          this.slamR = this.size * 1.75 * k; this.trackT = this.W(1); this.fallT = this.W(0.85);
        }
        break;
      case 'soar': { // 影子先追着人走，锁定之后才砸下来
        const T = this.trackT + this.fallT, up = clamp(this.st / 0.35, 0, 1), dn = clamp((this.st - T + 0.26) / 0.26, 0, 1);
        if (this.st < this.trackT) { this.aim.x = damp(this.aim.x, h.x, 4.5, dt); this.aim.z = damp(this.aim.z, h.z, 4.5, dt); G.world.clampIn(this.aim, 2.5); this.ang = 0; }
        else if (!this.lock) { this.lock = true; this.warn('circle', this.aim.x, this.aim.z, { r: this.slamR, life: this.fallT }); G.fx.ring(this.aim.x, this.aim.z, this.slamR, { color: 0xffffff, life: 0.3, width: 0.2 }); }
        this.shade.visible = up >= 1; this.shade.position.set(this.aim.x - this.x, 0.07 - this.y, this.aim.z - this.z); this.y = 34 * k * (dn > 0 ? 1 - ease.inQuad(dn) : ease.outQuad(up)); if (up >= 1) { this.x = this.aim.x; this.z = this.aim.z; }
        if (this.st >= T) this.slam();
        break;
      }
      case 'splat': // 摊成一滩，半天收不拢
        if (this.openT <= 0 && this.st > 0.7) { this.sqV = 5; this.restT = 0.5; this.set('rest'); }
        break;
      case 'coil': // 往后缩，准备滚过来。红线画到哪就撞到哪
        this.sq = damp(this.sq, 0.8, 9, dt); this.lean = damp(this.lean, -0.4, 8, dt); this.ang = this.dir;
        if (this.st > this.coilT) { this.lean = 0; this.set('slide'); G.audio.play('bossjump'); this.sqV = 0; }
        break;
      case 'slide': {
        const v = 25 * Math.sqrt(k) * fast, d = Math.min(v * dt, this.run - this.gone); this.x += Math.sin(this.dir) * d; this.z += Math.cos(this.dir) * d; this.gone += d; this.sq = damp(this.sq, 0.62, 14, dt); this.lean = damp(this.lean, 0.35, 12, dt);
        for (const p of G.world.near(this.x, this.z, this.R + 2)) if (p.def.big && p !== this.wall && (p.x - this.x) ** 2 + (p.z - this.z) ** 2 < (this.R * 0.8 + p.r) ** 2) G.world.cutProp(p, this.dir, { kind: 'blast', quiet: true });
        G.fx.dust(this.x, 0.2, this.z, 2, this.R * 0.5, 0xbfeaff); this.strikeHero(this.x, this.z, this.size * 0.8 * k);
        if (this.gone >= this.run - 0.01) this.bonk();
        break;
      }
      case 'bonk':
        this.lean = Math.sin(this.st * 9) * 0.16 * Math.min(1, this.openT + 0.3); this.sq = damp(this.sq, 0.72 + Math.sin(this.st * 9) * 0.05, 8, dt); if (this.openT <= 0 && this.st > 0.6) { this.lean = 0; this.restT = 0.5; this.set('rest'); }
        break;
      case 'puff': // 鼓腮：肚子越憋越大，这时候塞一颗大的进去正好
        this.turn(this.toHero(), 4, dt); this.sq = damp(this.sq, 1.12, 6, dt); this.wide = 1 + 0.3 * ease.outQuad(clamp(this.st / this.W(1.1), 0, 1)) + Math.sin(this.st * 30) * 0.02;
        if (this.st > this.W(1.1)) { this.channel = false; this.n = 0; this.set('spit'); this.st = 1; }
        break;
      case 'spit': {
        this.turn(this.toHero(), 4, dt); this.wide = damp(this.wide, 1, 5, dt); const gap = 0.36 / fast, N = 3 + this.splits;
        if (this.st > gap) {
          this.st = 0; const i = this.n++, m = 10 + this.splits * 2, sp = (6.5 + this.hard) * Math.sqrt(k); this.sq = 0.75;
          for (let j = 0; j < m; j++) G.shots.fire({ x: this.x, z: this.z, y: 1, ang: this.ang + (j + (i % 2) * 0.5) / m * TAU, speed: sp, r: 0.36 * Math.sqrt(k), color: 0xff5aa0, life: 9 });
          if (this.hard && i % 2) for (const s of [-0.16, 0, 0.16]) G.shots.fire({ x: this.x, z: this.z, y: 1, ang: this.toHero() + s, speed: sp * 1.7, r: 0.42 * Math.sqrt(k), color: 0xffa02e, life: 6 }); // 后面几站：环里夹一把直冲着人来的
          G.audio.play('spit'); if (this.n >= N) { this.restT = 1.1; this.set('rest'); }
        }
        break;
      }
      case 'choke':
        this.wide = damp(this.wide, 0.92, 9, dt); this.sq = 0.95 + Math.sin(this.st * 26) * 0.09; if (this.st < 1.4 && Math.random() < dt * 22) G.fx.burst(this.x, this.R, this.z, { n: 1, color: 0xff5aa0, ang: this.ang, spread: 0.7, speed: [4, 9], up: [3, 8], size: [0.3, 0.6], shape: 0 });
        if (this.openT <= 0 && this.st > 0.6) { this.wide = 1; this.restT = 0.4; this.set('rest'); }
        break;
      case 'ouch': // 刚被扯掉一块，疼得原地打摆子
        this.sq = 1 + Math.sin(this.st * 34) * 0.16 * (1 - this.st / 0.8); this.lean = Math.sin(this.st * 40) * 0.2 * (1 - this.st / 0.8); if (this.st > 0.8) { this.lean = 0; this.start('hop'); }
        break;
    }
    if (this.y < 0.5 && this.state !== 'intro' && this.state !== 'slide') this.shove(this.R * 0.75, dt);
    Object.assign(this.core, { x: this.x, z: this.z, r: this.R * (this.state === 'splat' ? 1.25 : 0.88), h: this.R * 1.15, alive: this.y < 3.2 * k });
    if (this.splits < 2 && this.frac < [0.66, 0.33][this.splits] && this.y < 0.5 && !(this.openT > 0)) this.split();
  }
  start(m) {
    const G = this.G;
    if (m === 'hop' || m === 'hops') { this.hopN = this.hopMax = m === 'hops' ? 2 + Math.min(this.hard, 1) : 1; this.set('crouch'); }
    else if (m === 'soar') { this.set('gather'); G.audio.play('charge', { x: this.x }); }
    else if (m === 'spit') { this.channel = true; this.set('puff'); G.audio.play('charge', { x: this.x }); }
    else { this.twice = m === 'slide2' ? 1 : 0; this.coil(); }
  }
  hop() { // 跳多远看人在哪，站再远也够得着；越远在空中越久
    const G = this.G, a = this.toHero(), d = this.distHero(), last = this.hopN === 1; this.from = { x: this.x, z: this.z }; this.to = { x: this.x + Math.sin(a) * d, z: this.z + Math.cos(a) * d }; G.world.clampIn(this.to, 2.5);
    this.air = this.W(0.88) + Math.min(d, 50) * 0.008; this.hopR = this.size * (last ? 1.3 : 1.1) * this.gk; this.warn('circle', this.to.x, this.to.z, { r: this.hopR, life: this.air }); this.sqV = 7; this.set('air'); G.audio.play('bossjump');
  }
  land(r) {
    const G = this.G; this.sq = 0.5; this.sqV = 0;
    G.view.shake(0.5); G.audio.play('slam'); G.fx.ring(this.x, this.z, r * 1.4, { color: 0xd8f4ff, life: 0.5 }); G.fx.dust(this.x, 0.2, this.z, 24, r * 0.6);
  }
  slam() {
    const G = this.G, r = this.slamR; this.y = 0; this.shade.visible = false; this.stake(); this.land(r); this.strikeHero(this.x, this.z, r); this.sq = 0.24; G.view.shake(0.9); G.fx.pop(this.x, 1, this.z, 0x9fe6ff, 3 * this.gk);
    if (this.splits) for (let i = 0, n = 8 + this.hard * 3; i < n; i++) G.shots.fire({ x: this.x, z: this.z, y: 0.9, ang: i / n * TAU, speed: 9 * Math.sqrt(this.gk), r: 0.4 * Math.sqrt(this.gk), color: 0x5fd0ff, life: 5 }); // 血少了之后，砸一下溅一圈
    // 人就在边上却没砸着：摊得太狠，收不回来
    if (this.missed && this.near(this.x, this.z, r + 11 * this.gk)) this.expose(2.3 - this.hard * 0.15); this.set('splat');
  }
  coil() {
    const G = this.G, a = this.dir = this.ang = this.toHero(), k = this.gk, want = this.distHero() + (this.splits ? 13 : 9) * k, q = this.track(a, want, this.size * 0.75 * k);
    this.wall = q.prop; this.edge = q.edge; this.run = Math.max(q.d, 1); this.gone = 0; this.coilT = this.W(this.twice === 0 && this.state === 'slide' ? 0.7 : 0.95); G.audio.play('charge', { x: this.x });
    this.warn('line', this.x, this.z, { ang: a, len: this.run + this.size * 0.8 * k, half: this.size * 0.8 * k, life: this.coilT }); this.set('coil');
  }
  /** 滚到头：前面真有东西就撞晕，没东西就刹住 */
  bonk() {
    const G = this.G, w = this.wall?.alive ? this.wall : null; this.lean = 0;
    if (!w && !this.edge) { this.restT = 0.9; if (this.twice-- > 0) this.coil(); else this.set('rest'); return; }
    if (w) G.world.cutProp(w, this.dir, { kind: 'blast' });
    G.view.shake(0.8); G.audio.play('slam'); G.fx.ring(this.x, this.z, this.R * 2, { color: 0xffffff, life: 0.4 }); G.fx.dust(this.x, 0.2, this.z, 20, this.R * 0.6); this.x -= Math.sin(this.dir) * this.R * 0.35; this.z -= Math.cos(this.dir) * this.R * 0.35; this.sq = 0.5; this.sqV = 0;
    this.expose(2.4 - this.hard * 0.15); this.set('bonk');
  }
  onChoke() { this.G.fx.pop(this.x, this.R, this.z, 0xff5aa0, 3 * this.gk); this.expose(2.2); this.set('choke'); }
  onTear() { this.wide = 1; this.loose = 1; this.set('ouch'); }
  onDefeat() { this.shade.visible = false; this.wide = 1; this.lean = 0; this.set('rest'); this.y = 0; }
  split() {
    const G = this.G, k = this.gk; this.splits++; this.size *= 0.86; this.seq = 0;
    G.time.slow(0.25, 0.35); G.view.shake(0.6); G.audio.play('bosssplit'); G.fx.pop(this.x, 2, this.z, 0x6fc4ff, 4 * k);
    for (let i = 0; i < 7; i++) { const a = i / 7 * TAU; G.enemies.spawn('slime', this.x + Math.sin(a) * 2 * k, this.z + Math.cos(a) * 2 * k, { scale: i % 3 === 0 ? 1.9 : 1.2, hpMul: i % 3 === 0 ? 3 : 1, vx: Math.sin(a) * 14, vz: Math.cos(a) * 14, instant: true, minion: true }); }
    this.sq = 0.4; G.pickups.drop(this.x, this.z, { coin: 4, heart: this.splits > 1 || !this.depth ? 1 : 0 });
  }
  pose(dt) {
    const f = Math.min(dt, 0.03), st = this.state, flat = st === 'splat' || st === 'soar' && this.y < 0.1;
    if (flat && this.openT > 0) this.sq = damp(this.sq, 0.3 + Math.sin(this.t * 8) * 0.015, 9, dt);
    else if (!['crouch', 'gather', 'coil', 'slide', 'bonk', 'choke', 'ouch', 'puff'].includes(st)) { this.sqV += ((1 - this.sq) * 160 - this.sqV * 9) * f; this.sq += this.sqV * f; }
    const s = this.R, q = clamp(this.sq, 0.22, 1.8), w = this.wide / Math.sqrt(Math.max(q, 0.3)), wob = Math.sin(this.t * 4) * 0.02;
    this.body.scale.set(s * (w + wob), s * q, s * (w - wob)); this.body.rotation.x = this.lean;
    const dz = this.openT > 0 || st === 'ouch' || st === 'choke', face = dz ? 'dizzy' : this.tears || this.splits ? 'mad' : 'calm'; for (const n in this.faces) this.faces[n].visible = n === face;
    // 压扁时脸不跟着扁：滑到顶上朝天看着
    const m = this.faces[face], up = clamp((0.72 - q) / 0.38, 0, 1), rx = this.lean - up * 1.2; m.scale.set(s * lerp(w, 1.15, up), s * lerp(q, 1.15, up), s * lerp(w, 1.15, up)); m.rotation.x = rx; m.position.set(0, up * s * (q * 1.2 - 1.12), up * s * 0.55);
    this.lip.visible = up > 0.5; this.lip.scale.set(s * w * 0.99, s * 0.8, s * w * 0.99); this.lip.position.y = 0.1 * s;
    // 王冠：晕了就滑到一边，站起来再扶正；被咬过之后一直歪着
    this.tip = damp(this.tip ?? 0, dz ? 1 : 0, dz ? 9 : 5, dt); const H = s * q * (1.27 - this.tip * 0.12); this.crown.scale.setScalar(s); this.crown.position.set(this.tip * s * 0.42, H * Math.cos(this.lean), H * Math.sin(this.lean) - this.tip * s * 0.1);
    this.crown.rotation.set(this.lean, 0, Math.sin(this.t * 3) * 0.08 - this.tip * 0.5 - this.loose * 0.16);
  }
}
