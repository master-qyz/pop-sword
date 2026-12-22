// Boss 基类：血量、受击闪白、阶段、小怪召唤、终结斩交接。
import * as THREE from 'three';
import { angOf, clamp, dampAng, dist2 } from '../../core/util.js';
import { toonMat } from '../../render/toon.js';

export class Boss {
  /** o: { hp, name, id } */
  constructor(G, x, z, o) {
    this.G = G; this.x = x; this.z = z; this.y = 0; this.ang = 0; this.o = o; this.id = o.id; this.name = o.name;
    this.maxHp = this.hp = o.hp * (G.stage?.def.bossHpMul ?? 1) * (G.run?.ease ?? 1);
    this.group = new THREE.Group(); G.view.scene.add(this.group);
    this.mat = toonMat();        // 全身共享材质，便于整体闪白；发光部件可另建
    this.parts = []; this.t = 0; this.state = 'intro'; this.st = 0; this.alive = true; this.flash = 0; this.minionT = 0;
    this.dying = false;
    this.warns = [];
  }
  /** 露破绽：大招放空、撞晕之类的时候调用。sec 秒内挨一下右键（串），会被扯下一块，变成一颗大级的怪挂到剑上。每次破绽只扯一块 */
  expose(sec) { if (this.dying) return; this.openT = sec; this.G.bus.emit('bossOpen', { boss: this, sec }); }
  /** 右键捅中时由剑调用：破绽期内返回 { k, lv, id }，否则 null。子类设 o.kind（种）、o.food（长相用的敌人 id） */
  tear(t) {
    if (!(this.openT > 0) || !this.o.kind) return null; this.openT = 0; const G = this.G;
    G.time.slow(0.3, 0.25); G.view.shake(0.5); G.audio.play('bite', { x: this.x }); this.onTear?.(t); G.bus.emit('bossTear', { boss: this }); return { k: this.o.kind, lv: 2, id: this.o.food };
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
    if (this.G.game.state !== 'play') return { blocked: true }; // 主角倒下后的余波不再结算
    if (!this.alive || this.dying || this.state === 'intro') return { blocked: true };
    const r = t.onHit?.(hit); if (r?.blocked) return r;
    this.hp -= hit.amount * t.mul; this.flash = 1;
    const G = this.G;
    G.fx.burst(t.x, Math.min(t.h * 0.6, 2.5), t.z, { n: 5, color: this.o.color ?? 0xffffff, ang: hit.dir, spread: 0.9, speed: [4, 11], size: [0.12, 0.26] });
    this.onDamage?.(hit, t);
    if (Math.random() < 0.18) G.pickups.drop(t.x, t.z, { coin: 1 });
    if (this.hp <= 0) this.defeat();
    return { killed: false };
  }
  /** 血量归零：清理攻击，进入终结斩 */
  defeat() {
    if (this.dying) return;
    this.dying = true; this.hp = 0;
    this.clearWarns(); this.onDefeat?.();
    this.G.enemies.popAll(true); this.G.shots.clear();
    this.G.finisher.start(this);
  }
  clearWarns() { for (const w of this.warns) w.cancelled = true; this.warns.length = 0; }
  /** 带自动清理的预警（参数同 fx.warn） */
  warn(kind, x, z, o) { const w = this.G.fx.warn(kind, x, z, o); this.warns.push(w); if (this.warns.length > 60) this.warns.shift(); return w; }
  /** 圆形区域伤害主角。以自己为中心的招式会把人推出身体之外，免得贴身连环挨打 */
  strikeHero(x, z, r, dmg = 1) {
    const h = this.G.hero; if (dist2(x, z, h.x, h.z) >= (r + h.r) ** 2) return false;
    return h.hurt(dmg, x, z, { iframe: 1.6, push: Math.abs(x - this.x) + Math.abs(z - this.z) < 0.01 ? (this.size ?? 3) * 0.75 + 2.5 : 0 });
  }
  /** 身体只推人，不伤人 */
  shove(r, dt) {
    const h = this.G.hero, dx = h.x - this.x, dz = h.z - this.z, d = Math.hypot(dx, dz) || 0.01, R = r + h.r * h.scale;
    if (d < R && !h.dash && h.alive) { const p = Math.min(R - d, 9 * dt) / d; h.x += dx * p; h.z += dz * p; }
  }
  set(s) { this.state = s; this.st = 0; }
  toHero() { return angOf(this.G.hero.x - this.x, this.G.hero.z - this.z); }
  distHero() { return Math.hypot(this.G.hero.x - this.x, this.G.hero.z - this.z); }
  turn(a, k, dt) { this.ang = dampAng(this.ang, a, k, dt); }
  get frac() { return clamp(this.hp / this.maxHp, 0, 1); }

  /** 子类实现 think(dt)（AI）与 pose(dt)（动画）；基类处理公共计时 */
  update(dt) {
    this.t += dt; this.st += dt; if (this.openT > 0) this.openT -= dt; this.flash = Math.max(0, this.flash - dt * 7);
    if (!this.dying) this.think(dt);
    this.pose(dt);
    this.mat.userData.flash.value = this.flash * 0.75;
    this.group.position.set(this.x, this.y, this.z); this.group.rotation.y = this.ang;
  }
  think() {} pose() {}
  /** 终结斩期间 / 结束后的清理 */
  dispose() { for (const p of [...this.parts]) this.dropPart(p); this.clearWarns(); this.G.view.scene.remove(this.group); this.alive = false; }
}
