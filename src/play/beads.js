// 剑上的糖葫芦：串、合、掉、捡、甩、奇招，以及捡了你断剑反过来砍你的"偷剑贼"。
// 规则见 docs/V2.md。下标 0 靠剑柄，末尾是剑尖；新来的挂在剑尖，有同色同级的就滑过去挨着。
import * as THREE from 'three';
import { ENEMIES } from '../content/enemies/index.js';
import { KINDS, KIND_OF, KIND_IDS, LINKS, BEAD_DMG, RANK, MAX_LV } from '../content/kinds.js';
import { HAND } from './sword.js';
import { SH } from '../render/fx.js';
import { merge, tor, rbox, cone, cyl, sph, ico } from '../render/geo.js';
import { TAU, angDiff, angOf, clamp, damp, dist2, ease, rand } from '../core/util.js';

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), P = new THREE.Vector3(), S = new THREE.Vector3(), V = new THREE.Vector3(), W = new THREE.Vector3();
const C = {}; for (const k in KINDS) C[k] = new THREE.Color(KINDS[k].color);
const INKC = new THREE.Color(0x1d1238), GOLD = new THREE.Color(0xffd21f), GREY = new THREE.Color(0x8f88a8), PALE = new THREE.Color(0xf4f0ff), RED = new THREE.Color(0xff3b4e);

const SIZE = [0.95, 1.45, 2.15, 3.1];    // 各级的个头（米，剑 5 米时）
const ROOM = [1, 1.45, 2, 2.7];          // 各级在剑身上占的宽度权重
const POINTS = [0, 0, 1, 3, 8];   // 合出各级值几分
const LINK_POINTS = 2;
const THROW = [2.6, 7, 17, 42];          // 甩出去砸中的伤害倍率
const BURST_R = [0, 0, 5.2, 8, 12];      // 合体爆发的半径
const SPURT = [0, 0, 0.6, 1.5, 3.6];     // 合体时剑窜长的力度
export const MAX_SLOTS = 9;
const FRESH = 6; // 新串上的一种，几秒内必定见效
const hexOf = (c) => '#' + c.toString(16).padStart(6, '0');
const STEAL_AT = 3, DROP_LIFE = 9;

export class Beads {
  constructor(G) {
    this.G = G; const A = G.arch;
    A.define('slotring', () => merge([{ g: tor(1, 0.17, 6, 20), c: 0xffffff }]), { max: 12, shadow: false });
    A.define('sleeve', () => merge([{ g: rbox(2, 1, 1, 0.18), c: 0xffffff }]), { max: 12, shadow: false });
    A.define('kring', () => merge([{ g: tor(1, 0.09, 5, 26), c: 0xffffff, r: [Math.PI / 2, 0, 0], s: [1, 0.4, 1] }]), { max: 90, shadow: false, outline: false });
    A.define('kmark', () => merge(Array.from({ length: 4 }, (_, i) => { const a = i / 4 * TAU + Math.PI / 4; return { g: cone(0.24, 0.5, 4), c: 0xffffff, p: [Math.sin(a) * 1.25, 0, Math.cos(a) * 1.25], r: [-Math.PI / 2, 0, -a], flat: true }; })), { max: 12, shadow: false });
    A.define('beadcrown', () => merge([{ g: cyl(0.4, 0.36, 0.2, 12), c: 0xffc82e, p: [0, 0.1, 0] }, ...Array.from({ length: 6 }, (_, i) => ({ g: cone(0.11, 0.32, 6), c: 0xffe06a, p: [Math.sin(i / 6 * TAU) * 0.34, 0.32, Math.cos(i / 6 * TAU) * 0.34] })), { g: sph(0.09, 8, 6), c: 0xff4a6e, p: [0, 0.14, 0.38] }]), { max: 12 });
    A.define('tipblade', () => merge([{ g: ico(1, 0), c: 0xf2f8ff, ct: 0xffffff, s: [0.22, 0.09, 1], p: [0, 0, 0.5], flat: true }, { g: cyl(0.06, 0.06, 0.5, 6), c: 0x8a4b2b, p: [0, 0, -0.55], r: [Math.PI / 2, 0, 0] }]), { max: 8 });
    this.list = []; this.links = []; this.drops = []; this.fly = [];
    this.wantK = {}; this.reset();
    G.bus.on('kill', ({ e, hit }) => { if (e.thief) this.thiefDown(e); if (e.steal) e.steal.thief = null; if (G.stats.bite && hit?.tip && !hit.raw) this.bite(e); });
    G.bus.on('tier', ({ first, down }) => { if (first && !down) { this.opened = 1; if (G.stats.hungry) G.game.refreshStats(); } }); // 多了个空孔，噬月更饿
  }
  reset() { this.list.length = this.links.length = 0; this.clearField(); this.merging = null; this.chain = 0; this.gap = 0; this.look = null; this.opened = 0; this.seenLinks = new Set(); this.known = new Set(); this.freshT = {}; this.firedT = {}; this.hold = null; }
  /** 只清地上与空中的（换岛、终结斩） */
  clearField() { this.drops.length = this.fly.length = 0; this.thief = null; }

  // ———————————— 查询 ————————————
  /** 孔数：本局到过的最高剑阶决定，只增不减（节节高改看剑长，挨打断短了会跟着少） */
  get slots() { const { stats: s, sword: w, run } = this.G; return clamp((s.perSlot ? 2 + Math.floor(w.best / s.perSlot) : 3 + w.tierBest) + s.slot + (run?.slotUp ?? 0), 1, MAX_SLOTS); }
  /** 一次能串几只 */
  get grabN() { const t = this.G.sword.tierBest; return (t >= 5 ? 3 : t >= 3 ? 2 : 1) + (this.G.stats.grab ?? 0); }
  /** 刚串上的新一种，头几秒必定见效，好让人下一刀就看见它干什么 */
  fresh(k) { return this.freshT[k] > this.G.time.now; }
  /** 某种的效果刚刚触发：剑上那颗跟着跳一下，界面也听这个事件，看得出是谁干的 */
  fire(k, gap = 0.35) {
    const now = this.G.time.now; if (now - (this.firedT[k] ?? -9) < gap) return; let b = null; for (const q of this.list) if (q.k === k && (!b || q.lv > b.lv)) b = q; if (!b) return;
    this.firedT[k] = now; b.pop = Math.max(b.pop, 0.75); this.G.bus.emit('fire', { k, bead: b });
  }
  top() { return this.list.reduce((m, b) => Math.max(m, b.lv), 0); }
  best() { let r = null; for (const b of this.list) if (!r || b.lv >= r.lv) r = b; return r; }
  has(k) { return this.list.some((b) => b.k === k); }
  /** 串上一只 (k, lv) 会怎样：'merge' 立刻合体 / 'ok' 有孔 / 'full' 串不下 */
  want(k, lv = 1) {
    let same = 1, n = this.list.length + 1; for (const b of this.list) if (b.k === k && b.lv === lv) same++;
    const { fuse: N, topLv } = this.G.stats; if (same >= N && lv < topLv) return 'merge';
    // 剑上还有没来得及合的，合完会空出孔来
    for (const b of this.list) if (b.lv < topLv && this.kin(b) >= N) { n -= N - 1; break; }
    return n <= this.slots ? 'ok' : 'full';
  }
  /** 剑上和它同种同级的有几颗（含自己） */
  kin(b) { let n = 0; for (const q of this.list) if (q.k === b.k && q.lv === b.lv) n++; return n; }
  kindOf(e) { return KIND_OF[e.id]; }
  /** 这只现在能不能活着串走 */
  ripe(e) {
    if (e.boss || !e.alive || !KIND_OF[e.id] || e.spawnT > 0.2) return false;
    if (e.soul) return true;
    if (e.shield || e.ward) return false;
    return !(e.thief?.foe) && (!(e.elite || e.def.armor || e.thief) || e.hp <= e.maxHp * 0.4);
  }
  /**
   * 沿 ang 找准线上的目标，由近到远。loose：手柄、触屏没有精确准星，放宽成扇形，挑离准线最近的。
   * 返回按先后排好的目标数组（复用，别存）
   */
  scan(ang, reach, loose, only = null) {
    const G = this.G, h = G.hero, s = Math.sin(ang), c = Math.cos(ang), near = this._near ??= []; near.length = 0;
    const slack = 0.55 + G.sword.shown * 0.02; this.pairs = {}; for (const b of this.list) this.pairs[b.k + b.lv] = (this.pairs[b.k + b.lv] ?? 0) + 1;
    for (const t of G.enemies.targets) {
      if (!t.alive || t.noAim) continue;
      if (only && !t.boss && KIND_OF[t.id] !== only) continue; // 按住连着串：只认同一种
      const dx = t.x - h.x, dz = t.z - h.z, f = dx * s + dz * c, side = Math.abs(dx * c - dz * s), d = Math.hypot(dx, dz);
      if (d - t.r > reach || f < -0.3) continue;
      if (loose ? Math.abs(angDiff(ang, angOf(dx, dz))) > 0.62 && side > t.r + slack : side > t.r + slack) continue;
      t._f = loose ? d * 0.35 + side * 1.6 : f + Math.max(0, side - t.r * 0.5) * 1.3;
      // 一堆怪挤在一起时，偏向能凑成的那只
      const k = KIND_OF[t.id]; if (k && !t.boss) { const w = this.pairs[k + (t.lv ?? 1)] ?? 0; t._f -= (w >= G.stats.fuse - 1 ? 3.2 : w ? 1.6 : 0) * (loose ? 1.8 : 1); }
      if (t.owner?.openT > 0) t._f -= 999; // Boss 露着破绽：挡在中间的小怪先不管
      near.push(t);
    }
    near.sort((a, b) => a._f - b._f);
    return near;
  }
  /** 这一下会串到谁：给描边、准星、机器人用 */
  aimAt() {
    const G = this.G, near = this.scan(G.hero.aimAng, G.sword.stabReach, G.input.aim === null || G.input.mode !== 'mouse', G.input.held.thrust ? this.hold : null), t = near[0];
    if (!t) return null;
    const ripe = this.ripe(t); return { t, ripe, want: ripe ? this.want(KIND_OF[t.id], t.lv ?? 1) : 'hard' };
  }

  // ———————————— 串 ————————————
  /** 显示用的假敌人：让各种怪自己的初始化搭好模型 */
  dummy(id) {
    const G = this.G, def = ENEMIES[id], e = { id, def, G, arch: G.arch.get(def.arch ?? id), x: 0, y: 0, z: 0, ang: 0, scale: 1, r: def.r, h: def.h, hp: 1, maxHp: 1, alive: true, t: rand(10), state: 'bead', st: 0, squash: 1, sqV: 0, tiltX: 0, tiltZ: 0, yOff: 0, cd: 9, stun: 9, growMul: 1, speedK: 0, bead: true };
    def.init?.(e, G); e.ward = e.shield = false; e.ammo = 0; e.state = 'bead';
    return e;
  }
  make(k, lv, id, o = {}) { return { k, lv, id: ENEMIES[id] ? id : KINDS[k].food, e: this.dummy(ENEMIES[id] ? id : KINDS[k].food), z: 0, size: 0.6, pop: 0, t: 0, x: 0, y: 0, wz: 0, ...o }; }
  /** 换岛后模型批次重建，剑上的也要重搭 */
  rebuild() { for (const b of this.list) b.e = this.dummy(b.id); for (const d of this.drops) if (d.bead) d.bead.e = this.dummy(d.bead.id); }

  /** 把一只活的从场上摘下来，挂到剑尖 */
  grab(t) {
    const G = this.G, k = KIND_OF[t.id], lv = t.lv ?? (t.elite ? 2 : 1), thief = t.thief ? t : null;
    const b = this.make(k, lv, t.def.arch && ENEMIES[t.def.arch] ? t.def.arch : t.id, { z: Math.hypot(t.x - G.hero.x, t.z - G.hero.z) - HAND, size: Math.max(t.h, t.r * 2) });
    G.enemies.remove(t);
    G.fx.pop(t.x, t.h * 0.5, t.z, KINDS[k].color, 1.1); G.fx.burst(t.x, 1, t.z, { n: 8, colors: [0xffffff, KINDS[k].color], speed: [4, 10], up: [2, 7], size: [0.16, 0.36], shape: SH.star });
    G.run.kills++; G.run.skewers++; G.sword.addCombo(); G.sword.addUlt(0.008); G.sword.grow(0.05, t.x, t.z);
    this.push(b); this.tell(b); G.audio.play('skewer', { x: t.x, lv, n: this.kin(b) }); G.bus.emit('skewer', { bead: b, e: t });
    if (t.soul) G.director.soulTaken(t);
    if (thief) this.thiefDown(thief);
    return b;
  }
  /** 挂上去：有同种同级的就滑到它旁边，没有就待在剑尖 */
  push(b) { b.pop = 1; if (!this.has(b.k)) this.freshT[b.k] = this.G.time.now + FRESH; this.slot(b); this.sync(); }
  /** 串上来那一刻，头顶说清楚：新的一种报本事，有同伴的报还差几只 */
  tell(b) {
    const G = this.G, h = G.hero, K = KINDS[b.k], n = this.kin(b), N = G.stats.fuse; if (n >= N && b.lv < G.stats.topLv) return; // 马上就合，让合体去说
    G.fx.text(h.x, 3 * h.scale, h.z, n > 1 && b.lv < G.stats.topLv ? `${K.title} ${n}/${N}` : `＋${b.lv > 1 ? RANK[b.lv] : ''}${K.title}`, { size: 28, color: hexOf(K.color), life: 1.1, pop: 1.6, key: 'tell' });
  }
  slot(b) { const i = this.list.findLastIndex((q) => q.k === b.k && q.lv === b.lv); this.list.splice(i < 0 ? this.list.length : i + 1, 0, b); }

  /** 剑上有变化：重算属性与奇招 */
  sync() {
    const G = this.G, was = this.links, now = [];
    const top = {}; for (const b of this.list) if (b.lv >= G.stats.linkLv) top[b.k] = Math.max(top[b.k] ?? 0, b.lv);
    for (const link of LINKS) if (top[link.a] && top[link.b]) now.push({ link, lv: Math.min(top[link.a], top[link.b]) - G.stats.linkLv + 1 });
    this.links = now; G.game.refreshStats();
    for (const q of now) if (!was.some((o) => o.link === q.link && o.lv >= q.lv) && !(G.stats.volley && this.seenLinks.has(q.link.id))) { // 斩马老是整串来回，凑过的不再报喜
      const d = G.save.data, first = !d.links[q.link.id]; if (first) { d.links[q.link.id] = 1; G.save.write(); }
      if (!this.seenLinks.has(q.link.id)) { this.seenLinks.add(q.link.id); G.director.score(G.stats.linkLv < 2 ? 1 : LINK_POINTS); } // 光剑凑奇招太容易，分减半
      G.fx.ring(G.hero.x, G.hero.z, 6 + G.sword.shown * 0.3, { color: 0xffe14a, life: 0.5, width: 0.4 }); G.audio.play('link', { lv: q.lv });
      G.bus.emit('link', { link: q.link, lv: q.lv, first });
    }
  }
  /** 由 stats.computeStats 调用：同种只算最高的一颗，伤害加成每颗都算 */
  apply(s) {
    let add = 0; if (s.hungry) add = s.hungry * Math.max(0, this.slots - this.list.length); else for (const b of this.list) add += BEAD_DMG[b.lv - 1]; s.dmg *= (1 + add) * (1 + s.linkDmg * this.links.length);
    for (const k of KIND_IDS) { let lv = 0; for (const b of this.list) if (b.k === k && b.lv > lv) lv = b.lv; if (lv) KINDS[k].apply(s, lv); }
    for (const q of this.links) q.link.apply(s, q.lv);
  }

  // ———————————— 合 ————————————
  /** 从剑尖往回找一组够数的（同种同级总是挨着） */
  triple() { const L = this.list, { fuse: N, topLv } = this.G.stats; for (let i = L.length - N; i >= 0; i--) if (L[i].lv < topLv && L[i].k === L[i + N - 1].k && L[i].lv === L[i + N - 1].lv && this.kin(L[i]) >= N) return i; return -1; }
  fuse(i) {
    const G = this.G, L = this.list, S3 = L.splice(i, G.stats.fuse), a = S3[0], m = S3[1], c = S3.at(-1), lv = a.lv + 1, k = a.k, K = KINDS[k], sw = G.sword, h = G.hero;
    const b = this.make(k, lv, c.id, { z: m.z, size: m.size * 1.4, pop: 1.6 }); if (L.some((q) => q.k === k && q.lv === lv)) this.slot(b); else L.splice(i, 0, b); this.chain++;
    const name = RANK[lv] + ENEMIES[b.id].name, r = BURST_R[lv] + sw.shown * 0.42, first = (G.save.data.dex[k] ?? 0) < lv;
    G.run.merges++; if (lv > G.run.best.lv) G.run.best = { lv, k, id: b.id };
    if (first) { G.save.data.dex[k] = lv; G.save.write(); }
    // 剑窜长：按当前关的递减曲线反推，保证越往后合体仍然是主要的长法
    sw.spurt(SPURT[lv] * (1 + 0.25 * (this.chain - 1))); sw.addUlt([0, 0, 0.14, 0.34, 0.8][lv]); sw.hold = Math.max(sw.hold, 4); h.iframe = Math.max(h.iframe, 0.35 + lv * 0.12);
    G.time.hitstop(0.05 + lv * 0.025); if (lv >= 3) G.time.slow(lv >= 4 ? 0.18 : 0.35, lv >= 4 ? 0.7 : 0.3);
    G.view.shake(0.15 + lv * 0.16); G.view.zoomPunch(0.03 + lv * 0.03);
    G.fx.ring(h.x, h.z, r, { color: k === 'fire' ? 0xff8a2b : K.color, life: 0.5, width: 0.45 }); /* 火的圈偏橙，别跟红圈预警混 */ G.fx.ring(h.x, h.z, r * 0.62, { color: 0xffffff, life: 0.38 });
    G.fx.burst(m.x || h.x, m.y + 0.5, m.wz || h.z, { n: 14 + lv * 8, colors: [0xffffff, K.color, 0xffe14a], speed: [5, 12 + lv * 2], up: [3, 10], size: [0.2, 0.3 + lv * 0.08], shape: SH.star });
    if (G.save.data.seen.t_merge) G.fx.text(m.x || h.x, m.y + 1.6 + lv * 0.5, m.wz || h.z, `${RANK[lv]}${K.title}！`, { size: 26 + lv * 6, color: '#ffe14a', life: 1.1 + lv * 0.2, pop: 1.8, key: 'fuse' }); // 头一次合体有大牌子讲规则，别叠在它上面
    G.audio.play('merge', { lv, chain: this.chain });
    G.powers.burst(k, lv, h.x, h.z, r);
    G.director.score(POINTS[lv] + (this.chain > 1 ? 1 : 0));
    G.bus.emit('merge', { bead: b, chain: this.chain, first, name });
    this.sync(); return b;
  }

  // ———————————— 掉与捡 ————————————
  /** 挨打：剑尖那颗连着断尖飞出去 */
  knock(fx, fz, len) {
    const G = this.G, h = G.hero; this.merging = null;
    if (!this.list.length && len < 0.05) return null;
    const b = this.list.pop() ?? null, a = angOf(h.x - fx, h.z - fz) + rand(-0.9, 0.9), D = rand(3.6, 5) + G.sword.shown * 0.05, to = { x: h.x + Math.sin(a) * D, z: h.z + Math.cos(a) * D }; G.world.clampIn(to, 1.6);
    const d = { bead: b, len, x: b?.x || h.x, z: b?.wz || h.z, x0: b?.x || h.x, z0: b?.wz || h.z, x1: to.x, z1: to.z, y: 1, t: 0, air: 0.55, life: DROP_LIFE, thief: null };
    this.drops.push(d); this.sync(); G.audio.play('beadlost', { lv: b?.lv ?? 0 }); G.bus.emit('beadlost', { bead: b, drop: d });
    return d;
  }
  /** 白送一颗 */
  gift(k, lv) { const b = this.make(k, lv, KINDS[k].food, { size: 0.3, pop: 1.5 }); if (this.kin(b)) this.push(b); else { this.list.unshift(b); this.sync(); } return b; } // 冲着它挑的岛，孔满了也得挤上去；塞在剑柄那头，甩剑尖、挨打都先轮不到它
  /** 贼手里那颗，本来就是你的才算：仇人、路过的贼扛的是战利品，没打赢不算 */
  get loot() { const q = this.thief?.thief; return q && !q.foe && !q.stray ? q.bead : null; }
  /** 收场（终结斩、换岛）：没合完的合完，地上、空中、贼手里的统统回到剑上 */
  settle() {
    this.merging = null; const back = [...this.drops.map((d) => d.bead), ...this.fly.map((f) => f.b), this.loot];
    if (this.thief) this.thief.thief = null; this.clearField();
    for (const b of back) if (b && this.want(b.k, b.lv) !== 'full') { b.pop = 1; this.slot(b); }
    this.sync();
  }
  /** 接回来。返回是否成功（孔被占满时捡不起来） */
  take(d, o = {}) {
    const G = this.G, b = d.bead; if (b && this.want(b.k, b.lv) === 'full') { if (!d.told) { d.told = true; G.fx.text(d.x, 2, d.z, '孔满了，先甩掉一颗', { size: 22, color: '#ffd1d9', life: 1.2 }); } return false; }
    if (d.len > 0) G.sword.give(d.len);
    if (b) { b.z = G.sword.shown * 1.1; b.e.squash = 0.6; this.push(b); }
    G.fx.ring(G.hero.x, G.hero.z, 3.4, { color: b ? KINDS[b.k].color : 0x9ff0ff, life: 0.35 }); G.audio.play('beadback', { lv: b?.lv ?? 0 });
    if (!d.keep) G.fx.text(G.hero.x, 2.8 * G.hero.scale, G.hero.z, o.thief ? '连本带利，还我！' : '接回来了', { size: 26, color: '#9ff0ff' });
    G.bus.emit('beadback', { bead: b, thief: !!o.thief }); return true;
  }

  // ———————————— 甩 ————————————
  /** 把剑尖那颗甩到 ang 方向 dist 米外（斩马是整串一起甩，沿准线砸成一排） */
  throw(ang, dist) {
    const G = this.G, h = G.hero, vol = G.stats.volley, pow = vol ? G.powers.base : 0, all = vol ? this.list.splice(0) : this.list.splice(-1), b = all.at(-1); if (!b) return false; this.merging = null;
    let x1 = h.x + Math.sin(ang) * dist, z1 = h.z + Math.cos(ang) * dist;
    // 朝 Boss 甩就落在它身上，不用算距离
    const boss = G.director.boss; if (boss?.alive) for (const p of boss.parts) if (p.alive && Math.abs(angDiff(ang, angOf(p.x - h.x, p.z - h.z))) < 0.3 + p.r / Math.max(3, Math.hypot(p.x - h.x, p.z - h.z)) && Math.hypot(p.x - h.x, p.z - h.z) < dist + 14) { x1 = p.x; z1 = p.z; break; }
    if (G.stats.eat) { x1 = h.x; z1 = h.z; } // 法棍：抛起来，落进自己嘴里
    const D = Math.hypot(x1 - h.x, z1 - h.z);
    all.forEach((b, i) => {
      const o = Math.max(1.5 - D, (i - (all.length - 1) / 2) * 2.4), p = { x: x1, z: z1 }; if (vol) { p.x += Math.sin(ang) * o; p.z += Math.cos(ang) * o; G.world.clampIn(p, 1.6); }
      this.fly.push({ b, x0: b.x || h.x, y0: b.y || 1, z0: b.wz || h.z, x1: p.x, z1: p.z, t: 0, dur: (G.stats.eat ? 0.42 : 0.24 + D * 0.011) + i * 0.05, top: 2.4 + D * 0.12, k: vol || 1, pow, keep: vol > 0 }); // 斩马按出手那一刻的力气算：整串离了剑，加成也跟着走了
    });
    this.sync(); G.audio.play('throw', { lv: b.lv }); G.bus.emit('throw', { bead: b }); return true;
  }
  /** 砸下来就碎：换一声大响和同样多的讨伐分，空出一个孔 */
  landed(f) {
    const G = this.G, b = f.b, L = Math.min(G.sword.shown, 40), r = 1.7 + b.lv * 1.05 + L * 0.075, dmg = (f.pow || G.powers.base) * THROW[b.lv - 1] * f.k, K = KINDS[b.k];
    if (G.stats.eat) return this.swallow(b);
    G.view.shake(0.18 + b.lv * 0.14); G.time.hitstop(0.03 + b.lv * 0.02); G.fx.ring(f.x1, f.z1, r * 1.25, { color: K.color, life: 0.45, width: 0.4 }); G.fx.pop(f.x1, 1, f.z1, K.color, 1 + b.lv * 0.7); G.fx.dust(f.x1, 0.2, f.z1, 8 + b.lv * 4, r * 0.5); G.audio.play('slam', { x: f.x1 });
    let n = 0; for (const t of G.enemies.targets) if (t.alive && Math.hypot(t.x - f.x1, t.z - f.z1) < r + t.r) n++;
    G.combat.blast(f.x1, f.z1, r, dmg, { kind: 'throw', knock: 1.8 });
    G.fx.stars(f.x1, 1, f.z1, 8 + b.lv * 6, K.color);
    if (f.keep) return this.drops.push({ bead: b, len: 0, x: f.x1, z: f.z1, x0: f.x1, z0: f.z1, x1: f.x1, z1: f.z1, y: 1, t: 0, air: 0.3, life: DROP_LIFE, thief: null, keep: true }); // 斩马：砸不碎，躺在地上等你捡，贼也在等
    G.powers.burst(b.k, Math.max(1, b.lv - 1), f.x1, f.z1, r * 1.1); if (n > 0) G.director.score(POINTS[b.lv]);
  }
  /** 法棍：吃掉。小的顶饱（剑长一截），大的往上回心 */
  swallow(b) {
    const G = this.G, h = G.hero, n = b.lv - 1; if (n) h.heal(n); else G.sword.spurt(0.12);
    h.iframe = Math.max(h.iframe, 0.4); G.audio.play('bite'); G.fx.burst(h.x, 1.4 * h.scale, h.z, { n: 6 + b.lv * 4, colors: [KINDS[b.k].color, 0xffe2a0, 0xffffff], speed: [2, 7], up: [3, 8], size: [0.12, 0.28] });
    G.fx.text(h.x, 2.8 * h.scale, h.z, n ? '真香' : '塞个牙缝', { size: 24, color: '#ffe2a0', life: 1 });
  }
  /** 鲨齿：剑尖砍死的，自己咬上剑 */
  bite(e) {
    const G = this.G, k = KIND_OF[e.id], lv = e.lv ?? 1; if (!k || e.thief || G.game.state !== 'play' || this.want(k, lv) === 'full' || !G.powers.take('bite', 1, 1 / G.stats.bite)) return;
    const b = this.make(k, lv, e.def.arch && ENEMIES[e.def.arch] ? e.def.arch : e.id, { z: Math.hypot(e.x - G.hero.x, e.z - G.hero.z) - HAND, size: Math.max(e.h, e.r * 2) });
    G.run.skewers++; this.push(b); G.audio.play('bite', { x: e.x }); G.bus.emit('skewer', { bead: b, e });
  }

  // ———————————— 偷剑贼 ————————————
  /** 有贼心的怪走自己的脑子。由 enemies.update 调用，返回 true 表示已接管 */
  mind(e, dt) {
    const G = this.G, h = G.hero;
    if (e.steal) {
      const d = e.steal; if (!this.drops.includes(d) || d.thief !== e) { e.steal = null; return false; }
      const a = angOf(d.x - e.x, d.z - e.z), v = Math.max(4.6, e.def.speed * 1.2); e.ang += angDiff(e.ang, a) * Math.min(1, dt * 10); e.x += Math.sin(a) * v * dt; e.z += Math.cos(a) * v * dt;
      e.hopT = (e.hopT ?? 0) + dt * 5; e.yOff = Math.abs(Math.sin(e.hopT * Math.PI)) * 0.3; e.state = 'idle';
      if (dist2(e.x, e.z, d.x, d.z) < 1) this.arm(e, d);
      return true;
    }
    if (!e.thief) return false;
    e.st += dt; e.cd -= dt; const q = e.thief, R = q.reach, dd = Math.hypot(h.x - e.x, h.z - e.z), a = angOf(h.x - e.x, h.z - e.z);
    if (e.state === 'wind') {
      const T = 0.72 * (G.stage.def.wind ?? 1); q.ang = e.ang + 1.5 * Math.min(1, e.st / (T * 0.7)); // 地上的扇形也按这一站的快慢走，两边得对上
      if (e.st >= T) {
        e.state = 'swing'; e.st = 0; e.warn = null; G.audio.play('swing', { len: R, pitch: 0.8, x: e.x });
        const inside = (o, r) => Math.hypot(o.x - e.x, o.z - e.z) < R + r && Math.abs(angDiff(e.ang, angOf(o.x - e.x, o.z - e.z))) < 0.95;
        if (inside(h, h.r)) h.hurt(1, e.x, e.z);
        for (const o of [...G.enemies.list]) if (o !== e && !o.soul && inside(o, o.r)) G.combat.strike(o, { kind: 'blast', raw: G.powers.base * 3, ang: angOf(o.x - e.x, o.z - e.z), dir: e.ang, sign: 1, knock: 1.6, noGrow: true });
      }
    } else if (e.state === 'swing') { q.ang = e.ang + 1.5 - 3 * ease.outCubic(Math.min(1, e.st / 0.16)); if (e.st > 0.5) { e.state = 'idle'; e.st = 0; e.cd = 0.9; } }
    else {
      e.ang += angDiff(e.ang, a) * Math.min(1, dt * 7); q.ang = e.ang + 0.9;
      if (dd > R * 0.72) { const v = 4.7; e.x += Math.sin(e.ang) * v * dt; e.z += Math.cos(e.ang) * v * dt; e.hopT = (e.hopT ?? 0) + dt * 4; e.yOff = Math.abs(Math.sin(e.hopT * Math.PI)) * 0.25; }
      else if (e.cd <= 0) { e.state = 'wind'; e.st = 0; e.yOff = 0; e.warn = G.fx.warn('sector', e.x, e.z, { r: R, ang: e.ang, half: 0.95, life: 0.72, onDone: () => { e.warn = null; } }); }
    }
    return true;
  }
  arm(e, d) {
    const G = this.G; this.drops.splice(this.drops.indexOf(d), 1); if (e.warn) { e.warn.cancelled = true; e.warn = null; }
    e.steal = null; e.thief = { ...d, reach: 2.6 + Math.min(4, d.len * 0.8 + (d.bead?.lv ?? 0) * 0.5) + e.r, ang: e.ang }; this.thief = e;
    e.state = 'idle'; e.st = 0; e.cd = 0.5; e.scale *= 1.4; e.r *= 1.3; e.h *= 1.4; e.hp = e.maxHp = Math.max(e.maxHp * 4, G.powers.base * 7); e.squash = 0.5; e.shield = e.ward = false;
    G.fx.ring(e.x, e.z, 4, { color: 0xff3b4e, life: 0.5 }); G.fx.text(e.x, e.h + 1.2, e.z, '你的剑，我的了', { size: 26, color: '#ff8a9a', life: 1.6 }); G.audio.play('thief', { x: e.x }); G.bus.emit('thief', { e });
  }
  /** 扛着别的剑的来了：惦记地上那截的先散了，场上只留一个扛剑的 */
  lead(e) { for (const d of this.drops) d.thief = null; this.thief = e; }
  /** 路过的贼：剑上挂着 b，砍死就归你 */
  bandit(id, x, z, b) {
    const G = this.G, e = G.enemies.spawn(id, x, z, { scale: 1.4 }); e.thief = { bead: b, len: 0.12, reach: 3.2 + e.r, ang: e.ang, stray: true }; this.lead(e); e.shield = e.ward = false; e.cd = 1;
    e.hp = e.maxHp = Math.max(e.maxHp * 3, G.powers.base * 7); G.fx.ring(x, z, 4, { color: 0xff3b4e, life: 0.5 }); G.audio.play('thief', { x }); G.bus.emit('thief', { e, stray: true }); return e;
  }
  /** 仇人登场：扛着你上一把的断剑，剑上挂着上把最好的那颗 */
  nemesis(f, x, z) {
    const G = this.G, e = G.enemies.spawn(f.id, x, z, { scale: 1.9, name: f.name }), b = this.make(f.bead.k, f.bead.lv, f.bead.id);
    e.thief = { bead: b, len: 0.4, reach: 3.6 + f.bead.lv * 0.7 + e.r, ang: e.ang, foe: f }; this.lead(e); e.shield = e.ward = false; e.cd = 1.2;
    e.hp = e.maxHp = 260 * G.stage.def.hpMul * (1 + f.bead.lv * 0.35); e.big = true;
    G.fx.ring(x, z, 7, { color: 0xff3b4e, life: 0.7, width: 0.5 }); G.audio.play('thief', { x }); G.bus.emit('foe', { e, foe: f }); return e;
  }
  thiefDown(e) {
    const G = this.G, q = e.thief; e.thief = null; if (this.thief === e) this.thief = null; if (!q) return;
    let b = q.bead; if (q.foe) { const d = G.save.data; d.foes = d.foes.filter((o) => o !== q.foe); d.totals.foes++; G.save.write(); G.run.foe = q.foe; G.bus.emit('foeDown', { foe: q.foe }); }
    else if (b && b.lv < 3 && !q.stray && !q.won) b = this.make(b.k, b.lv + 1, b.id);
    this.drops.push({ bead: b, len: q.won ? q.len : q.len * 2, x: e.x, z: e.z, x0: e.x, z0: e.z, x1: e.x, z1: e.z, y: 1, t: 0, air: 0.3, life: 20, thief: null, home: true, won: true }); // 利息只给一回：孔满了捡不起来，会反复被偷，别越滚越长
    G.fx.ring(e.x, e.z, 6, { color: 0xffe14a, life: 0.5 }); G.time.slow(0.35, 0.2);
  }

  // ———————————— 每帧 ————————————
  update(dt) {
    const G = this.G, h = G.hero, sw = G.sword, play = G.game.state === 'play', L = this.list;
    // 落位：每颗按自己的个头分到一段剑身
    const n = this.slots, len = sw.shown, ext = sw.thrust ? sw.thrust.ext : 1; let sum = Math.max(0, n - L.length); for (const b of L) sum += ROOM[b.lv - 1];
    const span = len * 0.85, z0 = len * 0.1; let z = z0; this.cells ??= []; this.cells.length = 0;
    const big = 0.62 + Math.min(len, 46) * 0.05;
    for (let i = 0; i < Math.max(n, L.length); i++) { const b = L[i], w = span * (b ? ROOM[b.lv - 1] : 1) / sum; this.cells.push({ z: z + w / 2, w, b }); z += w; }
    let m = this.merging; if (m && (m.i = this.triple()) < 0) m = this.merging = null; // 挤成一团的那一下里，剑上可能又插进来一颗：每帧重新数一遍位置，不然会拿不相干的三颗去合，合出没有的第五级，剑长变成 NaN
    L.forEach((b, i) => {
      const c = this.cells[i]; b.t += dt; let tz = c.z;
      if (m && i >= m.i && i < m.i + G.stats.fuse) tz += (this.cells[m.i + 1].z - tz) * ease.inCubic(clamp(m.t / 0.17, 0, 1));
      b.z = damp(b.z, tz, m ? 30 : 16, dt); b.size = damp(b.size, Math.min(SIZE[b.lv - 1] * big, Math.max(c.w * 1.25, 0.6)), 12, dt); b.pop = Math.max(0, b.pop - dt * 4);
      const e = b.e; e.t += dt; e.sqV += ((1 - e.squash) * 300 - e.sqV * 13) * Math.min(dt, 0.03); e.squash += e.sqV * Math.min(dt, 0.03);
    });
    if (play) {
      // 合体：等第三颗滑到位，挤成一团，炸开
      this.gap -= dt;
      if (m) { if ((m.t += dt) >= 0.18) { this.merging = null; this.fuse(m.i); this.gap = 0.2; } }
      else if (this.gap <= 0) { const i = this.triple(); if (i >= 0) { const c = L[i + G.stats.fuse - 1]; if (c.t > 0.16) { this.merging = { i, t: 0 }; G.audio.play('squeeze', { lv: c.lv }); } } else this.chain = 0; }
      for (const k of KIND_IDS) this.wantK[k] = this.want(k); this.want2 ??= {}; for (const k of KIND_IDS) this.want2[k] = this.want(k, 2);
      this.look = h.alive && !sw.ultState ? this.aimAt() : null;
    } else this.look = null;
    this.opened = Math.max(0, this.opened - dt * 1.2);
    // 地上的
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i]; if (!d) continue; d.t += dt; const p = clamp(d.t / d.air, 0, 1);
      if (d.home && p >= 1) { const a = angOf(h.x - d.x, h.z - d.z), v = Math.min(34, 8 + (d.t - d.air) * 40); d.x += Math.sin(a) * v * dt; d.z += Math.cos(a) * v * dt; d.y = 1.2; }
      else if (p >= 1 && G.stats.crawl) { const a = angOf(h.x - d.x, h.z - d.z), v = G.stats.crawl * (0.6 + 0.4 * Math.sin(d.t * 9)); d.x += Math.sin(a) * v * dt; d.z += Math.cos(a) * v * dt; d.y = 0.1 + Math.abs(Math.sin(d.t * 4.5)) * 0.18; } // 初心剑：一拱一拱往回爬
      else if (p < 1) { d.x = d.x0 + (d.x1 - d.x0) * p; d.z = d.z0 + (d.z1 - d.z0) * p; d.y = 0.2 + Math.sin(p * Math.PI) * 2.4; if (p >= 1) d.y = 0.1; } else d.y = 0.1;
      if (d.bead) { const e = d.bead.e; e.t += dt; }
      if (!play || !h.alive) continue;
      if (p >= 1 && dist2(d.x, d.z, h.x, h.z) < (1.5 * h.scale + (d.home ? 0.6 : 0.4)) ** 2) { if (this.take(d, { thief: d.home })) { this.drops.splice(i, 1); continue; } if (d.home) d.home = false; }
      if (d.t > d.life) { this.drops.splice(i, 1); G.fx.puff(d.x, 0.6, d.z, 8, 0xffffff, 0.6); continue; }
      if (!d.home && !d.thief && !this.thief && d.t > (G.stage.def.stealT ?? STEAL_AT) && !this.drops.some((o) => o.thief)) this.tempt(d);
    }
    // 空中的
    for (let i = this.fly.length - 1; i >= 0; i--) { const f = this.fly[i]; f.t += dt; if (f.t >= f.dur) { this.fly.splice(i, 1); this.landed(f); } }
  }
  /** 找一只离得近的去捡 */
  tempt(d) {
    let best = null, bd = 17 * 17; for (const e of this.G.enemies.list) { if (e.elite || e.def.armor || e.soul || e.minion || e.spawnT > 0 || e.frozenT > 0 || !e.def.speed || e.def.noElite && e.id !== 'bat') continue; const q = dist2(e.x, e.z, d.x, d.z); if (q < bd) { bd = q; best = e; } }
    if (best) { best.steal = d; d.thief = best; if (best.warn) { best.warn.cancelled = true; best.warn = null; } this.G.fx.text(best.x, best.h + 0.8, best.z, '！', { size: 34, color: '#ff8a9a', life: 0.8 }); }
  }

  // ———————————— 渲染 ————————————
  /** 剑身上 z 米处的世界坐标 → V */
  onBlade(z) { const sw = this.G.sword, g = sw.mesh.group, L = Math.max(0.6, sw.shown), u = clamp(z / L, 0, 1.6); return V.set(sw.bend * u * u, 0, z).applyQuaternion(g.quaternion).add(g.position); }
  /** 画一只：把 e 的模型缩放到 size 高，中心落在 (x,y,z) */
  puppet(b, x, y, z, size, ang, flash = 0, tint) {
    const e = b.e, bx = e.arch.box, H = Math.max(bx.max.y, (bx.max.x - bx.min.x) * 0.8, (bx.max.z - bx.min.z) * 0.8), k = size / H * (1 + b.pop * 0.35), sq = clamp(e.squash, 0.5, 1.5), w = 1 / Math.sqrt(sq);
    const y0 = Math.max(y - bx.max.y * k * 0.5, Math.min(y, 0.04));
    e.x = x; e.z = z; e.y = y0;
    E.set(e.tiltX, ang, e.tiltZ); e.arch.dyn.push(M.compose(P.set(x, y0, z), Q.setFromEuler(E), S.set(k * w, k * sq, k * w)), null, flash, tint);
    if (b.lv >= MAX_LV) this.G.arch.get('beadcrown').dyn.push(M.compose(P.set(x, y0 + bx.max.y * k * 0.94, z), Q, S.setScalar(size * 0.42)), null, 0);
  }
  render() {
    const G = this.G, A = G.arch, sw = G.sword, h = G.hero, t = G.time.now, st = G.game.state, shown = sw.mesh.group.visible, L = this.list;
    if (shown && st !== 'title' && this.cells) {
      const g = sw.mesh.group, hw = sw.mesh.halfWidth(sw.shown, G.stats.width), ring = A.get('slotring').dyn, sl = A.get('sleeve').dyn, lk = this.look, next = lk?.ripe && lk.want !== 'full' ? KIND_OF[lk.t.id] : null;
      this.cells.forEach((c, i) => {
        if (c.b) {
          const b = c.b, p = this.onBlade(b.z), lean = clamp(sw.angVel * 0.035, -0.5, 0.5);
          b.x = p.x; b.y = p.y; b.wz = p.z; b.e.tiltZ = lean + Math.sin(t * 5 + i * 1.7) * 0.07; b.e.tiltX = 0;
          const slope = Math.atan2(2 * sw.bend * b.z / Math.max(1, sw.shown), sw.shown);
          Q2.setFromAxisAngle(W.set(0, 1, 0), slope).premultiply(g.quaternion);
          sl.push(M.compose(P.copy(p), Q2, S.set(hw * 1.22, Math.max(0.12, hw * 0.7), Math.max(0.3, c.w * 0.62))), null, b.pop * 0.4, C[b.k]);
          const px = p.x, py = p.y, pz = p.z; this.puppet(b, px, py, pz, b.size, st === 'finisher' ? 0.5 : 0, b.pop * 0.5);
        } else {
          const p = this.onBlade(c.z), first = i === L.length, k = 1 + (this.opened > 0 && i === this.cells.length - 1 ? this.opened * 2.5 : 0) + (first && next ? 0.25 + Math.sin(t * 12) * 0.2 : 0);
          ring.push(M.compose(P.copy(p), g.quaternion, S.set(hw * 1.5 * k, hw * 1.1 * k, hw * 1.2)), null, first && next ? 0.25 : 0, first && next ? (lk.want === 'merge' ? GOLD : C[next]) : PALE);
        }
      });
    }
    // 怪脚下的种类圆环
    if (st === 'play') {
      const kr = A.get('kring').dyn, mk = A.get('kmark').dyn, far = 1 + 0.35 * clamp((G.view.dist - 50) / 34, 0, 1);
      for (const e of G.enemies.list) {
        const k = KIND_OF[e.id]; if (!k || e.spawnT > 0) continue; const ripe = this.ripe(e), w = (e.lv === 2 || e.elite ? this.want2 : this.wantK)?.[k], hot = ripe && w === 'merge';
        const r = (e.r * 1.25 + 0.18) * far * (hot ? 1.18 + Math.sin(t * 9) * 0.1 : 1);
        kr.push(M.compose(P.set(e.x, 0.07, e.z), Q.identity(), S.set(r, 1, r)), null, hot ? 0.35 + 0.3 * Math.sin(t * 9) : 0, ripe ? (hot ? GOLD : C[k]) : GREY);
      }
      const q = this.look; if (q && !q.t.boss) { const e = q.t, r = e.r + 0.55 + Math.sin(t * 10) * 0.08; mk.push(M.compose(P.set(e.x, 0.3, e.z), Q.setFromAxisAngle(W.set(0, 1, 0), t * 2.4), S.set(r, 1, r)), null, 0, q.want === 'merge' ? GOLD : q.want === 'ok' ? PALE : q.want === 'full' ? RED : GREY); }
    }
    for (const d of this.drops) {
      if (d.life - d.t < 2 && Math.sin(d.t * 26) < 0) continue; const spin = d.t < d.air ? d.t * 16 : 0.4 + Math.sin(d.t * 3) * 0.2;
      if (d.len > 0) A.get('tipblade').dyn.push(M.compose(P.set(d.x, d.y + 0.35, d.z), Q.setFromEuler(E.set(d.t < d.air ? 0 : 0.35, spin, 0)), S.setScalar(clamp(0.9 + d.len * 0.5, 1, 3) * h.scale)), null, 0.3 + 0.3 * Math.sin(d.t * 10));
      if (d.bead) { const s = SIZE[d.bead.lv - 1] * 0.95 * h.scale; this.puppet(d.bead, d.x, d.y + s * 0.5, d.z, s, spin, 0.15 + 0.15 * Math.sin(d.t * 10)); }
      const r = 1.3 + Math.sin(d.t * 7) * 0.12, c = d.bead ? C[d.bead.k] : PALE; A.get('kring').dyn.push(M.compose(P.set(d.x, 0.08, d.z), Q.identity(), S.set(r * h.scale, 1, r * h.scale)), null, 0.4, c);
    }
    for (const f of this.fly) { const p = f.t / f.dur, y = f.y0 * (1 - p) + 0.6 * p + Math.sin(p * Math.PI) * f.top, s = SIZE[f.b.lv - 1] * (0.62 + Math.min(sw.shown, 46) * 0.05); f.b.e.tiltX = f.t * 14; this.puppet(f.b, f.x0 + (f.x1 - f.x0) * p, y, f.z0 + (f.z1 - f.z0) * p, s, 0, 0.3); f.b.e.tiltX = 0; }
    { const k = clamp((G.sword.shown - 14) / 6, 0, 1), r = 1.25 * h.scale; if (k > 0 && h.alive && G.game.state === 'play') { const R = A.get('kring').dyn; R.push(M.compose(P.set(h.x, 0.07, h.z), Q.identity(), S.set(r * 1.1 * k, 1, r * 1.1 * k)), null, 0, INKC); R.push(M.compose(P.set(h.x, 0.1, h.z), Q.identity(), S.set(r * k, 1, r * k)), null, 0.7, PALE); } }
    const th = this.thief; if (th?.alive && th.thief) { const q = th.thief, a = q.ang, k = q.reach * 0.62; A.get('tipblade').dyn.push(M.compose(P.set(th.x + Math.sin(a) * th.r, th.h * 0.55, th.z + Math.cos(a) * th.r), Q.setFromEuler(E.set(0, a, 0)), S.set(k * 1.5, k * 1.5, k)), null, 0.1); if (q.bead) this.puppet(q.bead, th.x + Math.sin(a) * (th.r + k * 0.6), th.h * 0.55, th.z + Math.cos(a) * (th.r + k * 0.6), SIZE[q.bead.lv - 1] * 0.7, a); }
  }
}
export { LINKS };
