// 天象里需要逐帧跑的那几条：流星、扛剑的贼、天黑。其余的只是数值，已算进关卡定义。
import * as THREE from 'three';
import { KINDS, KIND_IDS } from '../content/kinds.js';
import { ENEMIES } from '../content/enemies/index.js';
import { merge, ico } from '../render/geo.js';
import { damp, dist2, pick, rand } from '../core/util.js';

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3();

export class Omen {
  constructor(G) {
    this.G = G; this.def = null; this.rocks = []; this.dark = 0;
    G.arch.define('meteor', () => merge([{ g: ico(1, 0), c: 0x5a3a52, ct: 0x8a5a62, flat: true }, { g: ico(0.62, 0), c: 0xff8a2b, p: [0.3, -0.42, 0.2], flat: true }, { g: ico(0.5, 0), c: 0xffd23a, p: [-0.4, -0.5, -0.2], flat: true }]), { max: 16, cut: 0xff8a2b });
    this.el = document.createElement('div'); this.el.className = 'dusk'; G.ui?.root.prepend(this.el);
  }
  start(def) { this.def = def.omen ?? null; this.rocks.length = 0; this.t = 0; this.meteorT = 6; this.strayT = 7; }
  clear() { this.def = null; this.rocks.length = 0; }

  update(dt) {
    const G = this.G, o = this.def, hunt = G.game.state === 'play'; this.shade(dt); this.fall(dt);
    if (!o || !hunt) return; this.t += dt;
    if (o.meteor && G.director.phase !== 'warn' && (this.meteorT -= dt) <= 0) { this.meteorT = o.meteor * rand(0.8, 1.2) * (G.director.phase === 'boss' ? 1.7 : 1); this.shower(); }
    if (o.stray && G.director.phase === 'hunt' && !G.beads.thief && (this.strayT -= dt) <= 0) { this.strayT = o.stray; this.stray(); }
  }
  /** 一阵流星：一颗奔着你来，其余落在附近的怪堆里 */
  shower() {
    const G = this.G, h = G.hero, n = 2 + Math.min(3, this.def.meteor && G.stage.def.depth);
    for (let i = 0; i < n; i++) {
      const t = i && G.enemies.list.length ? pick(G.enemies.list) : h, near = dist2(t.x, t.z, h.x, h.z) < 28 * 28 ? t : h, o = { x: near.x + (near.vx ?? 0) * 0.4 + rand(-2, 2), z: near.z + (near.vz ?? 0) * 0.4 + rand(-2, 2) }; G.world.clampIn(o, 1.5);
      const r = rand(2.3, 3.1), life = 1.15 + i * 0.16; G.fx.warn('circle', o.x, o.z, { r, life, color: 0xff7a2b }); this.rocks.push({ ...o, r, t: 0, life, a: rand(6) });
    }
  }
  fall(dt) {
    const G = this.G, h = G.hero;
    for (let i = this.rocks.length - 1; i >= 0; i--) {
      const q = this.rocks[i]; if ((q.t += dt) < q.life) continue; this.rocks.splice(i, 1);
      if (G.game.state !== 'play') continue;
      G.combat.blast(q.x, q.z, q.r, G.powers.base * 6, { knock: 1.4 }); G.fx.pop(q.x, 0.8, q.z, 0xff8a2b, 1.8); G.fx.ring(q.x, q.z, q.r * 1.3, { color: 0xffb35a, life: 0.35 }); G.fx.dust(q.x, 0.1, q.z, 9, q.r * 0.6); G.view.shake(0.16); G.audio.play('explode', { x: q.x });
      if (h.alive && dist2(q.x, q.z, h.x, h.z) < (q.r * 0.9 + h.r * h.scale * 0.4) ** 2) h.hurt(1, q.x, q.z);
    }
  }
  /** 路过的贼：扛着别人的断剑，剑上挂着一颗大的 */
  stray() {
    const G = this.G, own = G.beads.list, k = own.length && Math.random() < 0.5 ? pick(own).k : pick(KIND_IDS), pool = G.director.table.filter((q) => { const d = ENEMIES[q.id]; return !d.armor && !d.noElite; }), id = pool.length ? pick(pool).id : 'goblin', o = G.world.randomNear(G.hero.x, G.hero.z, 9, 14);
    G.beads.bandit(id, o.x, o.z, G.beads.make(k, 2, KINDS[k].food));
  }
  /** 天黑：一圈跟着勇者的亮光，半径就是剑够得到的地方再远一点 */
  shade(dt) {
    const G = this.G, on = this.def?.dusk && (G.game.state === 'play' || G.game.state === 'pause'); this.dark = damp(this.dark, on ? 1 : 0, 2.4, dt || 0.016);
    const s = this.el.style; if (this.dark < 0.01) { if (this.shown) { this.shown = false; s.display = 'none'; } return; }
    if (!this.shown) { this.shown = true; s.display = 'block'; }
    const h = G.hero, R = G.sword.reach + 3.5, c = G.view.toScreen(h.x, 0.5, h.z, (this.a ??= {})), cx = c.x, cy = c.y, e = G.view.toScreen(h.x + R, 0.5, h.z, (this.b ??= {})), rx = Math.max(150, Math.abs(e.x - cx));
    s.opacity = this.dark.toFixed(2); s.background = `radial-gradient(ellipse ${rx.toFixed(0)}px ${(rx * 0.8).toFixed(0)}px at ${cx.toFixed(0)}px ${cy.toFixed(0)}px,rgba(18,10,52,0) 62%,rgba(18,10,52,.55) 84%,rgba(18,10,52,.86) 112%)`;
  }
  render() {
    const d = this.G.arch.get('meteor').dyn;
    for (const q of this.rocks) { const u = q.life - q.t; if (u > 0.75) continue; const k = u / 0.75; d.push(M.compose(P.set(q.x + k * 9, 0.5 + k * 26, q.z - k * 7), Q.setFromEuler(E.set(q.t * 7 + q.a, q.t * 5, 0)), S.setScalar(q.r * 0.42)), null, 0.25); }
  }
}
