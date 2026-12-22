// 屏外指示：地标 / 精英 / Boss / 爱心的屏幕边缘箭头，以及精英头顶血条。画在飘字画布上。
import { TIERS } from '../content/tiers.js';
import { PATHS } from './icons.js';
import { clamp } from '../core/util.js';

const INK = '#1d1238', FONT = 'PopHei, "PingFang SC", "Microsoft YaHei", sans-serif';
const hex = (c) => '#' + c.toString(16).padStart(6, '0');
const P = {}; for (const k of ['heart', 'crown', 'oni']) P[k] = new Path2D(PATHS[k]);

export class Marks {
  constructor(ui) { this.ui = ui; this.G = ui.G; this.o = {}; this.lm = []; this.box = []; this.boxN = 0; this.boxT = 0; }

  /** 量一遍 HUD 各块的位置（低频），箭头停在它们外面 */
  measure() {
    const H = this.ui.hudView, r = H.r; this.els ??= [H.el.querySelector('.tl'), H.el.querySelector('.tr'), H.el.querySelector('.tc'), r.combo, r.lnum, r.tname, r.flag, H.el.querySelector('.tin'), ...Object.values(H.sk).map((s) => s.el)];
    this.boxN = 0; this.cb = null;
    for (const el of this.els) {
      if (el === r.combo && !el.classList.contains('on')) continue;
      const q = el.getBoundingClientRect(); if (!q.width) continue;
      const b = this.box[this.boxN] ??= {}; this.boxN++; const mx = 36 * this.z, my = 30 * this.z; b.l = q.left - mx; b.r = q.right + mx; b.t = q.top - my; b.b = q.bottom + my; b.cb = el === r.combo; if (b.cb) this.cb = b;
    }
  }

  /** 屏幕边缘的停靠点：从主角屏幕位置沿世界方向射到安全框 */
  edge(dx, dz, inset) {
    const G = this.G, c = G.view.toScreen(G.hero.x, 1, G.hero.z, this.o), cx = c.x, cy = c.y;
    const sx = dx, sy = dz * Math.sin(G.view.pitch), l = Math.hypot(sx, sy) || 1, ux = sx / l, uy = sy / l;
    const tx = ux > 0 ? (innerWidth - inset.r - cx) / ux : ux < 0 ? (inset.l - cx) / ux : 1e9, ty = uy > 0 ? (innerHeight - inset.b - cy) / uy : uy < 0 ? (inset.t - cy) / uy : 1e9;
    let t = Math.min(tx, ty);
    for (let i = 0; i < this.boxN; i++) { // 射线碰到 HUD 就提前停下
      const b = this.box[i], x1 = (b.l - cx) / (ux || 1e-6), x2 = (b.r - cx) / (ux || 1e-6), y1 = (b.t - cy) / (uy || 1e-6), y2 = (b.b - cy) / (uy || 1e-6);
      const near = Math.max(Math.min(x1, x2), Math.min(y1, y2)), far = Math.min(Math.max(x1, x2), Math.max(y1, y2));
      if (near > (b.cb ? 110 : 40) && near < far && near < t) t = near;
    }
    t = Math.max(30, t);
    const x = cx + ux * t, c2 = this.cb; let y = cy + uy * t; if (c2 && x > c2.l + 1 && x < c2.r && y > c2.t && y < c2.b - 1) y = c2.b + 16; // 不停在主角身边，也不压连击数
    return { x, y, a: Math.atan2(uy, ux) };
  }
  /** 屏内牌子被上半屏的 HUD 压住时，往下挪到露出来 */
  clear(x, y) { for (let i = 0; i < this.boxN; i++) { const b = this.box[i]; if (b.t < innerHeight * 0.35 && x > b.l && x < b.r && y - 16 < b.b && y > b.t) y = b.b + 16; } return y; }
  offscreen(x, y, z, inset) { const o = this.G.view.toScreen(x, y, z, this.o); return o.behind || o.x < inset.l * 0.4 || o.x > innerWidth - inset.r * 0.4 || o.y < inset.t * 0.6 || o.y > innerHeight - inset.b * 0.6 ? null : o; }

  arrow(cx, e, R, col) {
    cx.save(); cx.translate(e.x, e.y); cx.rotate(e.a); cx.scale(this.z, this.z);
    cx.beginPath(); cx.moveTo(R + 15, 0); cx.lineTo(R - 4, -13); cx.lineTo(R - 4, 13); cx.closePath();
    cx.lineWidth = 7; cx.strokeStyle = INK; cx.stroke(); cx.fillStyle = col; cx.fill(); cx.restore();
  }
  badge(cx, e, col, path, fill, k = 1) {
    this.arrow(cx, e, 19 * k, col);
    cx.save(); cx.translate(e.x, e.y); cx.scale(this.z, this.z);
    cx.beginPath(); cx.arc(0, 0, 19 * k, 0, 7); cx.lineWidth = 7; cx.strokeStyle = INK; cx.stroke(); cx.fillStyle = col; cx.fill();
    const s = 0.42 * k; cx.scale(s, s); cx.translate(-32, -33); cx.lineWidth = 9; cx.stroke(P[path]); cx.fillStyle = fill; cx.fill(P[path]); cx.restore();
  }
  /** 斜切小牌子 */
  tag(cx, x, y, str, bg, fg, size) {
    cx.save(); cx.translate(x, y); cx.scale(this.z, this.z); x = y = 0;
    cx.font = `${size}px ${FONT}`; const w = str.length * size * 0.42 + size * 1.5, hh = size * 0.82, k = size * 0.22;
    cx.beginPath(); cx.moveTo(x - w / 2 + k, y - hh); cx.lineTo(x + w / 2 + k, y - hh); cx.lineTo(x + w / 2 - k, y + hh); cx.lineTo(x - w / 2 - k, y + hh); cx.closePath();
    cx.lineWidth = 7; cx.strokeStyle = INK; cx.stroke(); cx.fillStyle = bg; cx.fill(); cx.fillStyle = fg; cx.fillText(str, x, y + size * 0.08); cx.restore();
  }

  draw(cx) {
    const G = this.G, st = G.game.state;
    if (st !== 'play' || !this.ui.hudOn) return;
    const u = this.ui.u, h = G.hero, t = G.time.real, tier = G.sword.tier;
    const z = this.z = clamp(u / 16, 0.95, 1.8), port = this.ui.portrait, inset = this.inset ??= {};
    if (Math.abs(t - this.boxT) > 0.4 || this.run !== G.run) { this.boxT = t; this.run = G.run; this.measure(); }
    inset.l = Math.max(2.6 * u, 46 * z); inset.r = Math.max(2.8 * u, 46 * z); inset.t = (port ? 12.5 : 7) * u; inset.b = (port ? 9.5 : 8.5) * u;
    cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.lineJoin = 'round';
    // 地标：最近的三个
    const L = this.lm; L.length = 0;
    for (const p of G.world.landmarks) if (p.alive) { p._d = Math.hypot(p.x - h.x, p.z - h.z); L.push(p); }
    L.sort((a, b) => a._d - b._d);
    for (let i = 0; i < Math.min(3, L.length); i++) {
      const p = L[i], need = p.def.tier ?? 0, ok = tier >= need, col = ok ? hex(TIERS[need].face) : '#8d86a8', s = this.offscreen(p.x, 0, p.z, inset);
      if (s) {
        const q = G.view.toScreen(p.x, Math.min(p.h ?? 4, 7) + 0.8, p.z, this.o), y = this.clear(q.x, Math.max(inset.t, q.y - (ok ? Math.abs(Math.sin(t * 6)) * 9 : 0)));
        if (ok) { this.arrow(cx, { x: q.x, y: y - 6 * z, a: Math.PI / 2 }, 4, col); this.tag(cx, q.x, y - 29 * z, '可斩', col, INK, 20); } else this.tag(cx, q.x, y - 12 * z, `${TIERS[need].min}米`, '#4a3d6e', '#e6e0fa', 16);
      } else {
        if (!ok && this.ui.tut.cur) continue; // 教程提示亮着时少给一点信息
        const e = this.edge(p.x - h.x, p.z - h.z, inset); cx.globalAlpha = ok ? 1 : 0.86;
        const k = ok ? 1 + Math.max(0, Math.sin(t * 6)) * 0.1 : 1;
        this.arrow(cx, e, 27 * k, col); this.tag(cx, e.x, e.y, ok ? '可斩' : `${TIERS[need].min}米`, ok ? col : '#4a3d6e', ok ? INK : '#fff', (ok ? 20 : 17) * k); cx.globalAlpha = 1;
      }
    }
    // 爱心（受伤时才指）
    if (h.hp < h.maxHp) { let n = 0; for (const p of G.pickups.list) if (p.kind === 'heart' && n < 2 && !this.offscreen(p.x, 0.5, p.z, inset)) { n++; this.badge(cx, this.edge(p.x - h.x, p.z - h.z, inset), '#fff', 'heart', '#ff3b5e', 0.86 + Math.sin(t * 8) * 0.05); } }
    // 精英与 Boss
    for (const e of G.enemies.list) {
      if (!e.elite) continue;
      const s = this.offscreen(e.x, 0.5, e.z, inset);
      if (!s) { this.badge(cx, this.edge(e.x - h.x, e.z - h.z, inset), '#ff3b4e', 'oni', '#ffe14a'); continue; }
      const q = G.view.toScreen(e.x, e.y + e.h + 0.5, e.z, this.o), w = 30, f = clamp(e.hp / e.maxHp, 0, 1);
      cx.save(); cx.translate(q.x, q.y); cx.scale(z, z); q.x = q.y = 0;
      cx.fillStyle = INK; cx.fillRect(q.x - w - 4, q.y - 16, w * 2 + 8, 15); cx.fillStyle = '#5b2140'; cx.fillRect(q.x - w, q.y - 12, w * 2, 7); cx.fillStyle = '#ff3b4e'; cx.fillRect(q.x - w, q.y - 12, w * 2 * f, 7);
      cx.save(); cx.translate(q.x - w - 6, q.y - 9); cx.scale(0.34, 0.34); cx.translate(-32, -32); cx.lineWidth = 12; cx.strokeStyle = INK; cx.stroke(P.oni); cx.fillStyle = '#ffe14a'; cx.fill(P.oni); cx.restore(); cx.restore();
    }
    const b = G.director.boss;
    if (b && b.alive && !b.dying && !this.offscreen(b.x, 1, b.z, inset)) this.badge(cx, this.edge(b.x - h.x, b.z - h.z, inset), '#ff3b4e', 'crown', '#ffd21f', 1.25 + Math.sin(t * 7) * 0.06);
  }
}
