// 老大基类：血量、受击闪白、晕、被打趴（停住划线那一下）、终结斩交接。
import * as THREE from 'three';
import { TAU, angOf, clamp, damp, dampAng, dist2, rand } from '../../core/util.js';
import { toonMat, toonMesh } from '../../render/toon.js';
import { merge, ext, sph, tor } from '../../render/geo.js';
import { freeOwn } from '../../render/split.js';

const V = new THREE.Vector3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
/** 每个 Boss 在第 1～5 站的血量系数。整体血量在 islands.js 的 DEPTH.bossHp，这里只管这一只打起来该有多长 */
const HP = { kingslime: [0.85, 0.75, 0.5, 0.4, 0.35], treant: [1.3, 0.82, 0.66, 0.44, 0.4], sandworm: [1.75, 1.3, 1.15, 0.95, 0.8], swordsaint: [1, 0.8, 0.68, 0.51, 0.45], demonking: [0.7, 0.7, 0.7, 0.68, 0.66] };

/** 老大打出来的东西一律这个红，和自己人的九种颜色都不撞 */
export const HOT = 0xff2f5f;

let starGeo = null;
const star = (r) => Array.from({ length: 10 }, (_, i) => { const a = i / 10 * TAU, q = i % 2 ? r * 0.46 : r; return [Math.sin(a) * q, Math.cos(a) * q]; });

/** 晕：头上转一圈星星。五个老大共用一套 */
class Mark {
  constructor(G) {
    starGeo ??= merge([{ g: ext(star(0.5), 0.16), c: 0xffb81c, ct: 0xffee7a, flat: true }]); this.G = G; this.k = 0; this.group = new THREE.Group(); this.group.visible = false; G.view.scene.add(this.group);
    this.mat = toonMat({ emissive: 0xff8a10, emissiveIntensity: 0.22 }); this.stars = [0, 1, 2, 3].map(() => toonMesh(starGeo, { mat: this.mat, shadow: false })); this.group.add(...this.stars); this.group.traverse((o) => o.layers.enable(1));
  }
  update(b, dt) {
    const on = b.openT > 0 && !b.dying; this.k = damp(this.k, on ? 1 : 0, on ? 16 : 26, dt); const g = this.group; g.visible = this.k > 0.03; if (!g.visible) return;
    const t = b.t, R = b.body0 * b.gk, H = b.topAt(V); this.stars.forEach((m, i) => { const a = t * 3.6 + i / 4 * TAU; m.position.set(H.x + Math.sin(a) * R * 0.62, H.y + Math.sin(a * 2) * 0.12 * b.gk, H.z + Math.cos(a) * R * 0.62); m.rotation.set(-0.7, 0, t * 5 + i); m.scale.setScalar(b.gk * this.k * 0.8); });
  }
  dispose() { this.G.view.scene.remove(this.group); this.mat.dispose(); }
}

/** 在模型上啃掉一口：c 为缺口球心（模型局部坐标，放在表面稍外侧），球内的顶点压到球的内壁。坑底深色 deep，坑沿一圈断面色 color，才看得出是缺了一块 */
export function carve(mesh, c, r, color, deep = color) {
  if (!mesh.userData.own) { mesh.userData.own = true; mesh.geometry = mesh.geometry.clone(); for (const m of mesh.children) if (m.userData.outline) m.geometry = mesh.geometry; }
  const g = mesh.geometry, P = g.attributes.position, N = g.attributes.normal, C = g.attributes.color, rim = new THREE.Color(color), low = new THREE.Color(deep), a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), hit = new Uint8Array(P.count);
  for (let i = 0; i < P.count; i++) {
    V.fromBufferAttribute(P, i); const dx = V.x - c[0], dy = V.y - c[1], dz = V.z - c[2], l = Math.hypot(dx, dy, dz) || 1e-4, q = r * (1 + 0.1 * Math.sin(Math.atan2(dx + dz, dy) * 7)); // 边缘带点锯齿，像咬的不像挖的
    if (l < q) { P.setXYZ(i, c[0] + dx / l * q, c[1] + dy / l * q, c[2] + dz / l * q); const e = l < q * 0.8 ? low : rim; C.setXYZ(i, e.r, e.g, e.b); hit[i] = 1; }
  }
  for (let i = 0; i < P.count; i += 3) if (hit[i] || hit[i + 1] || hit[i + 2]) {
    a.fromBufferAttribute(P, i); b.fromBufferAttribute(P, i + 1).sub(a); d.fromBufferAttribute(P, i + 2).sub(a); b.cross(d).normalize(); for (let j = 0; j < 3; j++) N.setXYZ(i + j, b.x, b.y, b.z);
  }
  P.needsUpdate = N.needsUpdate = C.needsUpdate = true;
}

export class Boss {
  /**
   * o: { hp, name, id, color, from 最早出现在第几站(0 起), k 个头微调, scaled 整个 group 按 gk 放大 }
   * 子类还要给：body0 身体半径（未放大），sites 伤口 [{ at: 挂点, mesh, c, r, color }]，topAt(v) 头顶的世界坐标
   */
  constructor(G, x, z, o) {
    const d = G.stage?.def ?? {};
    this.G = G; this.x = x; this.z = z; this.y = 0; this.ang = 0; this.o = o; this.id = o.id; this.name = o.name;
    this.depth = d.depth ?? 0; this.windK = d.wind ?? 1; this.hasteK = d.haste ?? 1; this.hard = clamp(this.depth - (o.from ?? 0), 0, 2); // hard：比初登场晚了几站，招式按它加花样
    // 镜头一站比一站远，老大跟着长个。gk 是全身与招式范围的倍数，终结斩里缩回原样好取景
    this.gk = ((d.cam ?? 26) / 26) ** 0.85 * (o.k ?? 1);
    this.maxHp = this.hp = o.hp * (d.bossHpMul ?? 1) * (HP[o.id]?.[this.depth] ?? 1);
    this.group = new THREE.Group(); G.view.scene.add(this.group);
    this.mat = toonMat(); this.mats = [this.mat]; // 全身共享材质，便于整体闪白；另建的材质也放进 mats
    this.parts = []; this.t = 0; this.state = 'intro'; this.st = 0; this.alive = true; this.flash = 0;
    this.dying = false; this.openT = 0; this.openMax = 1; this.openCd = 0; this.downed = false; this.tears = 0; this.channel = false; this.body0 = 3; this.sites = []; this.seq = 0; this.hurt0 = 0;
    this.warns = []; this.held = null; this.mark = new Mark(G);
    if (!G.arch.has('hotball')) G.arch.define('hotball', () => merge([{ g: sph(1, 12, 9), c: HOT, ct: 0xff8098 }, { g: tor(0.96, 0.2, 6, 18), c: 0xffffff, r: [Math.PI / 2, 0, 0] }]), { max: 160, cut: 0xffd0dc, shadow: false }); // 红芯套一道白箍，压在什么地面、什么招上都认得出
  }
  get site() { return this.sites[this.tears % this.sites.length]; }
  topAt(v) { return v.set(this.x, this.body0 * this.gk * 1.6, this.z); }
  /** 趴着时身子铺开多大（半径，米）：停住划线时按它摆盘、判断线捅没捅到 */
  get lying() { return this.body0 * this.gk * (this.o.lying ?? 1); }
  /** 趴着时整个身子往镜头这边挪 r 成（占 lying），头顶那条血条才压不着：返回组内坐标 */
  slump(r) { const q = this.lying / this.gk * r; return { x: -q * Math.sin(this.ang), z: q * Math.cos(this.ang) }; }
  /** 前摇时长：越往后越短，但至少留出反应的工夫 */
  W(t) { return Math.max(Math.min(t, 0.42), t * this.windK); }
  /** 红多大就给多少时间：至少够从正中间跑出去，再加 m 秒反应。越往后老大个子越大，光按 W 缩短会变成跑不掉 */
  fair(t, r, m = 0.46 - this.depth * 0.05) { const G = this.G; return Math.max(this.W(t), (r + G.hero.r * G.hero.scale * 0.5) / (G.stats.speed * G.hero.girth) + m); }
  /** 开始一招：之后用 missed 判断这招有没有打着人 */
  stake() { this.hurt0 = this.G.run.hurts; }
  get missed() { return this.G.run.hurts === this.hurt0; }
  near(x, z, r) { return dist2(x, z, this.G.hero.x, this.G.hero.z) < r * r; }

  /** 晕一会儿：大招被躲开、一头撞墙。只是让人喘口气，这时候挨打疼三成。两次之间至少隔几秒，没晕成返回 false */
  expose(sec) {
    if (this.dying || this.openT > 0 || this.openCd > 0) return false;
    this.openT = this.openMax = sec; this.openCd = sec + 5; this.channel = false; this.clearWarns(); this.G.audio.play('open', { x: this.x }); this.G.view.shake(0.3); return true;
  }
  /** 被打趴：一直晕到 wake()。子类用 onDown() 摆姿势 */
  down() { const G = this.G; this.downed = true; this.openT = this.openMax = 1e9; this.channel = false; this.y = 0; this.clearWarns(); this.onDown?.(); G.time.slow(0.25, 0.8); G.view.shake(0.8); G.audio.play('bosssplit', { x: this.x }); G.fx.dust(this.x, 0.2, this.z, 20, this.body0 * this.gk * 0.7); }
  wake() { if (!this.downed) return; this.downed = false; this.openT = 0; this.openCd = 6; this.onClose?.(); this.onWake?.(); }
  /** 想让它掉 f 成血，真会掉几成（牌上写的就是这个数） */
  bleedable(f) { return Math.min(f, this.frac); }
  /** 那一剑捅进来：掉 frac 这么多血，留一滴给下一刀，身上缺一块 */
  bleed(frac) {
    if (this.dying) return; const G = this.G, h = G.hero, s = this.sites.length ? this.site : null, a = angOf(h.x - this.x, h.z - this.z), p = s ? s.at.getWorldPosition(V) : this.topAt(V), x = p.x, y = p.y, z = p.z, k = this.gk;
    if (s) { if (s.mesh && !s.cut) { s.cut = true; carve(s.mesh, s.c, s.r, s.color, s.deep); } this.tears++; }
    const bit = G.arch.get('p_bit'), c0 = new THREE.Color(s?.chunk ?? this.o.color ?? 0xffffff), c1 = new THREE.Color(s?.color ?? 0xffffff); G.audio.play('tear', { x: this.x });
    for (let i = 0; i < 9; i++) { const q = (i ? rand(0.45, 0.9) : 1.9) * k, d = a + rand(-1.3, 1.3); M.compose(S.set(x, y, z), Q.setFromAxisAngle(UP, d), V.setScalar(q)); G.debris.toss(bit, M, { dir: d, vh: rand(4, 11) * Math.sqrt(k), vy: rand(6, 13), life: rand(1, 1.6), big: !i, color: (i % 2 ? c1 : c0).clone() }); }
    G.fx.burst(x, y, z, { n: 26, colors: [s?.color ?? 0xffffff, this.o.color ?? 0xffffff], r: 0.5 * k, ang: a, spread: 1.4, speed: [5, 16], up: [3, 12], size: [0.2, 0.55], shape: 2, g: 20 });
    this.hp = Math.max(1, this.hp - this.maxHp * this.bleedable(frac)); this.flash = 1.3; this.onTear?.();
  }
  /** 注册一个可命中部位。p: { r, h, x, z, onHit(hit)->{blocked}?, mul(伤害倍率) } */
  part(p) {
    const boss = this;
    const t = { x: this.x, z: this.z, r: 1, h: 2, alive: true, boss: true, owner: this, mul: 1, ...p };
    t.takeHit = (hit) => boss.hit(t, hit);
    this.parts.push(t); this.G.enemies.addTarget(t);
    return t;
  }
  dropPart(t) { t.alive = false; this.G.enemies.removeTarget(t); const i = this.parts.indexOf(t); if (i >= 0) this.parts.splice(i, 1); }

  hit(t, hit) {
    const G = this.G;
    if (G.game.state !== 'play') return { blocked: true }; // 主角倒下后的余波不再结算
    if (!this.alive || this.dying || this.state === 'intro') return { blocked: true };
    const r = t.onHit?.(hit); if (r?.blocked) return r;
    this.hp -= hit.amount * t.mul * (this.openT > 0 ? 1.3 : 1); this.flash = Math.max(this.flash, hit.kind === 'slash' ? 0.8 : 0.4); // 招式连着跳的只闪一点，不然整只一直是白的
    G.fx.burst(t.x, Math.min(t.h * 0.6, 2.5), t.z, { n: 5, color: this.o.color ?? 0xffffff, ang: hit.dir, spread: 0.9, speed: [4, 11], size: [0.12, 0.26] });
    this.onDamage?.(hit, t);
    if (Math.random() < 0.18) G.pickups.drop(t.x, t.z, { coin: 1 });
    if (this.hp <= 0) this.defeat();
    return { killed: false };
  }
  /** 血量归零：清理攻击，进入终结斩 */
  defeat() {
    if (this.dying) return;
    this.dying = true; this.hp = 0; this.openT = 0; this.channel = false;
    this.clearWarns(); this.onDefeat?.();
    this.G.enemies.popAll(true); this.G.shots.clear();
    this.G.finisher.start(this);
  }
  clearWarns() { for (const w of this.warns) w.cancelled = true; this.warns.length = 0; this.held = null; }
  /** 带自动清理的预警（参数同 fx.warn，时长不再另行缩放：招式计时与它用同一个数） */
  warn(kind, x, z, o) { const w = this.G.fx.warn(kind, x, z, o); this.warns.push(w); if (this.warns.length > 60) this.warns.shift(); return w; }
  /** 蓄完力还要扑一阵、扫一阵的招：红的一直亮满到打完，再叫 unbar() */
  bar(kind, x, z, o) { this.unbar(); return (this.held = this.warn(kind, x, z, o)); }
  unbar() { if (this.held) this.held.cancelled = true; this.held = null; }
  /** 打出去的弹，全是红的。o.r 判定半径 */
  ball(o) { return this.G.shots.fire({ x: this.x, z: this.z, y: 1, arch: 'hotball', color: HOT, scale: o.r * 1.1, ...o }); }
  /** 圆形区域伤害主角。以自己为中心的招式会把人推出身体之外，免得贴身连环挨打 */
  strikeHero(x, z, r, dmg = 1) {
    const h = this.G.hero; if (dist2(x, z, h.x, h.z) >= (r + h.r) ** 2) return false;
    return h.hurt(dmg, x, z, { iframe: 1.6, push: Math.abs(x - this.x) + Math.abs(z - this.z) < 0.01 ? (this.size ?? 3) * this.gk * 0.75 + 2.5 : 0 });
  }
  /** 身体只推人，不伤人 */
  shove(r, dt) {
    const h = this.G.hero, dx = h.x - this.x, dz = h.z - this.z, d = Math.hypot(dx, dz) || 0.01, R = r + h.r * h.scale;
    if (d < R && !h.dash && h.alive) { const p = Math.min(R - d, 9 * dt) / d; h.x += dx * p; h.z += dz * p; }
  }
  /** 从身前沿 a 方向走 len 米，半宽 r：返回 { d 能走多远, prop 撞上的大家伙, edge 到了岛沿 }。小东西直接碾过去 */
  track(a, len, r, tier = 2) {
    const W = this.G.world, s = Math.sin(a), c = Math.cos(a);
    for (let d = 1; d <= len; d += 0.5) {
      const x = this.x + s * d, z = this.z + c * d; if (W.outside(x, z, 1.2)) return { d, edge: true };
      if (d > r) for (const p of W.near(x, z, r + 3)) if (p.def.solid && p.def.big && p.def.tier >= tier && dist2(x, z, p.x, p.z) < (p.r + r * 0.7) ** 2 && dist2(this.x, this.z, p.x, p.z) > (p.r + r) ** 2) return { d, prop: p };
    }
    return { d: len };
  }
  set(s) { this.state = s; this.st = 0; }
  toHero() { return angOf(this.G.hero.x - this.x, this.G.hero.z - this.z); }
  distHero() { return Math.hypot(this.G.hero.x - this.x, this.G.hero.z - this.z); }
  turn(a, k, dt) { this.ang = dampAng(this.ang, a, k, dt); }
  get frac() { return clamp(this.hp / this.maxHp, 0, 1); }

  /** 子类实现 think(dt)（出招）与 pose(dt)（动画）；基类处理公共计时 */
  update(dt) {
    const w = this.held; if (w) w.t = Math.min(w.t, w.life - 0.035);
    this.t += dt; this.st += dt; this.flash = Math.max(0, this.flash - dt * 7); if (this.openCd > 0) this.openCd -= dt;
    if (this.openT > 0 && !this.downed && (this.openT -= dt) <= 0) { this.openT = 0; this.onClose?.(); }
    if (this.dying) this.gk = damp(this.gk, 1, 5, dt); else this.think(dt);
    this.pose(dt);
    for (const m of this.mats) m.userData.flash.value = Math.min(1, this.flash * 0.75);
    this.group.position.set(this.x, this.y, this.z); this.group.rotation.y = this.ang; if (this.o.scaled) this.group.scale.setScalar(this.gk);
    this.group.updateMatrixWorld(true); this.mark.update(this, dt); if (!this.lit) { this.lit = true; this.group.traverse((o) => o.layers.enable(1)); }
  }
  think() {} pose() {}
  /** 终结斩期间 / 结束后的清理 */
  dispose() { for (const p of [...this.parts]) this.dropPart(p); this.clearWarns(); this.G.view.scene.remove(this.group); if (this.group.visible) freeOwn(this.group); /* 藏起来的是劈成了两半，等两半演完再还 */ this.mark.dispose(); this.alive = false; }
}
