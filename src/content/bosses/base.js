// Boss 基类：血量、受击闪白、阶段、破绽与扯肉、小怪召唤、终结斩交接。
import * as THREE from 'three';
import { TAU, angOf, clamp, damp, dampAng, dist2, rand } from '../../core/util.js';
import { toonMat, toonMesh } from '../../render/toon.js';
import { merge, ext } from '../../render/geo.js';

const GOLD = 0xffc21a, V = new THREE.Vector3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
/** 每个 Boss 在第 1～5 站的血量系数。整体血量在 islands.js 的 DEPTH.bossHp，这里只管这一只打起来该有多长 */
const HP = { kingslime: [0.85, 0.6, 0.42, 0.3, 0.27], treant: [0.8, 0.68, 0.45, 0.3, 0.27], sandworm: [0.85, 0.82, 0.56, 0.35, 0.31], swordsaint: [0.8, 0.68, 0.48, 0.34, 0.3], demonking: [0.5, 0.45, 0.4, 0.34, 0.3] };

let markGeo = null;
const star = (r) => Array.from({ length: 10 }, (_, i) => { const a = i / 10 * TAU, q = i % 2 ? r * 0.46 : r; return [Math.sin(a) * q, Math.cos(a) * q]; });

/** 破绽标记：伤口上顶出一颗金核，头上转星星，脚下一道往里收的金环报时。五个 Boss 共用一套，看见金的就去戳 */
class Mark {
  constructor(G) {
    markGeo ??= {
      gem: merge([{ g: new THREE.OctahedronGeometry(0.62, 0), c: 0xff7a12, ct: 0xffd02e, s: [0.9, 1.25, 0.9], flat: true }]),
      star: merge([{ g: ext(star(0.5), 0.16), c: 0xffb81c, ct: 0xffee7a, flat: true }]),
      ink: new THREE.RingGeometry(0.9, 1.06, 56).rotateX(-Math.PI / 2), ring: new THREE.RingGeometry(0.925, 1.035, 56).rotateX(-Math.PI / 2),
    };
    this.G = G; this.k = 0; this.group = new THREE.Group(); this.group.visible = false; G.view.scene.add(this.group);
    const mat = toonMat({ emissive: 0xff8a10, emissiveIntensity: 0.22 }), flat = (c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, depthWrite: false });
    this.gem = toonMesh(markGeo.gem, { mat, shadow: false }); this.stars = [0, 1, 2, 3].map(() => toonMesh(markGeo.star, { mat, shadow: false }));
    this.ink = new THREE.Mesh(markGeo.ink, flat(0x1d1238)); this.ring = new THREE.Mesh(markGeo.ring, flat(GOLD)); this.ink.renderOrder = 15; this.ring.renderOrder = 16;
    this.group.add(this.gem, ...this.stars, this.ink, this.ring);
  }
  update(b, dt) {
    const on = b.openT > 0 && !b.dying; this.k = damp(this.k, on ? 1 : 0, on ? 16 : 26, dt); const g = this.group; g.visible = this.k > 0.03; if (!g.visible) return;
    const p = b.site.at.getWorldPosition(V), s = b.gk * (b.o.gem ?? 1) * this.k, t = b.t, R = b.body0 * b.gk, q = clamp(b.openT / b.openMax, 0, 1);
    this.gem.position.copy(p); this.gem.rotation.set(-0.95, t * 3.4, 0); this.gem.scale.setScalar(s * 1.25 * (1 + Math.sin(t * 13) * 0.12));
    const H = b.topAt(V); this.stars.forEach((m, i) => { const a = t * 3.6 + i / 4 * TAU; m.position.set(H.x + Math.sin(a) * R * 0.62, H.y + Math.sin(a * 2) * 0.12 * b.gk, H.z + Math.cos(a) * R * 0.62); m.rotation.set(-0.7, 0, t * 5 + i); m.scale.setScalar(s * 0.62); });
    const k = R * (1.05 + 0.85 * q) * this.k; for (const m of [this.ink, this.ring]) { m.position.set(b.foot.x, 0.09, b.foot.z); m.scale.set(k, 1, k); }
  }
  dispose() { this.G.view.scene.remove(this.group); this.gem.material.dispose(); this.ink.material.dispose(); this.ring.material.dispose(); }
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
   * o: { hp, name, id, kind 扯下来是什么种, food 长相用的敌人 id, color, from 最早出现在第几站(0 起), L 模型按多长的剑设计, gem 金核大小, scaled 整个 group 按 gk 放大 }
   * 子类还要给：body0 身体半径（未放大），sites 伤口 [{ at: 挂点, mesh, c, r, color }]，topAt(v) 头顶的世界坐标
   */
  constructor(G, x, z, o) {
    const d = G.stage?.def ?? {};
    this.G = G; this.x = x; this.z = z; this.y = 0; this.ang = 0; this.o = o; this.id = o.id; this.name = o.name;
    this.depth = d.depth ?? 0; this.windK = d.wind ?? 1; this.hasteK = d.haste ?? 1; this.hard = clamp(this.depth - (o.from ?? 0), 0, 2); // hard：比初登场晚了几站，招式按它加花样
    // 镜头随剑长拉远，Boss 跟着长个，免得到后面看着像只小怪。gk 是全身与招式范围的倍数，终结斩里缩回原样好取景
    this.gk = clamp(((18.5 + Math.min(G.sword?.len ?? 3, 46) * 1.34) / (18.5 + (o.L ?? 3) * 1.34)) ** 0.7, 0.9, 1.9);
    this.maxHp = this.hp = o.hp * (d.bossHpMul ?? 1) * (HP[o.id]?.[this.depth] ?? 1) * (G.run?.ease ?? 1);
    this.group = new THREE.Group(); G.view.scene.add(this.group);
    this.mat = toonMat(); this.mats = [this.mat]; // 全身共享材质，便于整体闪白；另建的材质也放进 mats
    this.parts = []; this.t = 0; this.state = 'intro'; this.st = 0; this.alive = true; this.flash = 0;
    this.dying = false; this.openT = 0; this.openMax = 1; this.openCd = 0; this.tears = 0; this.channel = false; this.body0 = 3; this.sites = []; this.seq = 0; this.hurt0 = 0;
    this.warns = []; this.mark = new Mark(G);
  }
  get site() { return this.sites[this.tears % this.sites.length]; }
  topAt(v) { return v.set(this.x, this.body0 * this.gk * 1.6, this.z); }
  /** 脚下金环画在哪儿：默认自己脚下 */
  get foot() { return this; }
  /** 前摇时长：越往后越短，但至少留出反应的工夫 */
  W(t) { return Math.max(Math.min(t, 0.42), t * this.windK); }
  /** 开始一招：之后用 missed 判断这招有没有打着人 */
  stake() { this.hurt0 = this.G.run.hurts; }
  get missed() { return this.G.run.hurts === this.hurt0; }
  near(x, z, r) { return dist2(x, z, this.G.hero.x, this.G.hero.z) < r * r; }

  /**
   * 露破绽：大招被躲开、一头撞墙、运气时挨了一记重砸。sec 秒内挨一下右键（串）会被扯下一块，变成一颗大级的怪挂到剑上。
   * 两次之间至少隔几秒，免得被连着定在原地；没露成返回 false。
   */
  expose(sec) {
    if (this.dying || this.openT > 0 || this.openCd > 0) return false;
    const G = this.G; this.openT = this.openMax = sec; this.openCd = sec + 5; this.channel = false; this.clearWarns();
    const p = this.topAt(V); G.fx.text(p.x, p.y + 0.6, p.z, '破绽', { size: 34, color: '#ffc21a', life: 1.1, pop: 2 }); G.fx.ring(this.x, this.z, this.body0 * this.gk * 2.2, { color: GOLD, life: 0.45, width: 0.3 }); G.fx.stars(p.x, p.y, p.z, 12, GOLD);
    G.audio.play('open', { x: this.x }); G.view.shake(0.3); G.bus.emit('bossOpen', { boss: this, sec }); return true;
  }
  /** 右键捅中时由剑调用：破绽期内返回 { k, lv, id }，否则 null。扯掉 7% 血，留一滴给下一刀 */
  tear(t) {
    if (!(this.openT > 0) || this.dying || !this.o.kind) return null;
    const G = this.G, h = G.hero, s = this.site, a = angOf(h.x - this.x, h.z - this.z), p = s.at.getWorldPosition(V), y = p.y, x = p.x, z = p.z, k = this.gk, dmg = this.maxHp * 0.07;
    this.openT = 0; if (s.mesh && !s.cut) { s.cut = true; carve(s.mesh, s.c, s.r, s.color, s.deep); } this.tears++;
    G.time.slow(0.22, 0.3); G.view.shake(0.7); G.view.zoomPunch?.(0.1); G.audio.play('tear', { x: this.x });
    // 一大块带着断面色飞出来，碎肉跟着往外崩
    const bit = G.arch.get('p_bit'), c0 = new THREE.Color(s.chunk ?? this.o.color ?? 0xffffff), c1 = new THREE.Color(s.color ?? 0xffffff);
    for (let i = 0; i < 9; i++) { const q = (i ? rand(0.45, 0.9) : 1.9) * k, d = a + rand(-1.3, 1.3); M.compose(S.set(x, y, z), Q.setFromAxisAngle(UP, d), V.setScalar(q)); G.debris.toss(bit, M, { dir: d, vh: rand(4, 11) * Math.sqrt(k), vy: rand(6, 13), life: rand(1, 1.6), big: !i, color: (i % 2 ? c1 : c0).clone() }); }
    G.fx.burst(x, y, z, { n: 26, colors: [s.color ?? 0xffffff, this.o.color ?? 0xffffff, GOLD], r: 0.5 * k, ang: a, spread: 1.4, speed: [5, 16], up: [3, 12], size: [0.2, 0.55], shape: 2, g: 20 });
    G.fx.stars(x, y, z, 16, GOLD); G.fx.ring(x, z, 5 * k, { color: 0xffffff, life: 0.35 }); G.fx.text(x, y + 1.6 * k, z, String(Math.round(dmg)), { size: 40, color: '#ffc21a', life: 1, pop: 2.2 });
    this.hp = Math.max(1, this.hp - dmg); this.flash = 1.3; this.onDamage?.({ kind: 'tear', amount: dmg, ang: a, dir: a }, t); this.onTear?.(t);
    G.bus.emit('bossTear', { boss: this }); return { k: this.o.kind, lv: 2, id: this.o.food };
  }
  /** 注册一个可命中部位。p: { r, h, x, z, onHit(hit)->{blocked}?, mul(伤害倍率) } */
  part(p) {
    const boss = this;
    const t = { x: this.x, z: this.z, r: 1, h: 2, alive: true, boss: true, owner: this, growMul: 1.6, ultMul: 1, mul: 1, ...p };
    t.takeHit = (hit) => boss.hit(t, hit);
    this.parts.push(t); this.G.enemies.addTarget(t);
    return t;
  }
  dropPart(t) { t.alive = false; this.G.enemies.removeTarget(t); const i = this.parts.indexOf(t); if (i >= 0) this.parts.splice(i, 1); }

  hit(t, hit) {
    const G = this.G;
    if (G.game.state !== 'play') return { blocked: true }; // 主角倒下后的余波不再结算
    if (!this.alive || this.dying || this.state === 'intro') return { blocked: true };
    // 运气的时候挨了一发大级以上的甩怪：岔气，露破绽
    if (this.channel && hit.kind === 'throw' && hit.raw >= G.powers.base * 5 && this.openCd <= 0) { this.channel = false; this.onChoke?.(hit); }
    const r = t.onHit?.(hit); if (r?.blocked) return r;
    this.hp -= hit.amount * t.mul * (this.openT > 0 ? 1.3 : 1); this.flash = Math.max(this.flash, hit.raw && hit.kind !== 'throw' ? 0.4 : 1); // 灼烧、飞剑这类连着跳的只闪一点，不然整只一直是白的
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
  clearWarns() { for (const w of this.warns) w.cancelled = true; this.warns.length = 0; }
  /** 带自动清理的预警（参数同 fx.warn，时长不再另行缩放：招式计时与它用同一个数） */
  warn(kind, x, z, o) { const w = this.G.fx.warn(kind, x, z, o); this.warns.push(w); if (this.warns.length > 60) this.warns.shift(); return w; }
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
    this.t += dt; this.st += dt; this.flash = Math.max(0, this.flash - dt * 7); if (this.openCd > 0) this.openCd -= dt;
    if (this.openT > 0 && (this.openT -= dt) <= 0) { this.openT = 0; this.onClose?.(); }
    if (this.dying) this.gk = damp(this.gk, 1, 5, dt); else this.think(dt);
    this.pose(dt);
    const open = this.openT > 0; // 破绽期全身一闪一闪发金光，压过挨打的闪白
    for (const m of this.mats) { const u = m.userData; u.flashColor.value.set(open ? GOLD : 0xffffff); u.flash.value = open ? 0.42 + 0.4 * clamp(Math.sin(this.t * 13) * 2, -1, 1) : Math.min(1, this.flash * 0.75); }
    this.group.position.set(this.x, this.y, this.z); this.group.rotation.y = this.ang; if (this.o.scaled) this.group.scale.setScalar(this.gk);
    this.group.updateMatrixWorld(true); if (this.sites.length) this.mark.update(this, dt);
  }
  think() {} pose() {}
  /** 终结斩期间 / 结束后的清理 */
  dispose() { for (const p of [...this.parts]) this.dropPart(p); this.clearWarns(); this.G.view.scene.remove(this.group); this.mark.dispose(); this.alive = false; }
}
