// 屏外指示与头顶牌子，画在飘字画布上。
// 屏外的东西先按紧急程度排队，同时只指最要紧的三个（竖屏两个）：断剑 > 快死时的爱心 > 贼 > 仇人 > Boss > 魂怪 > 爱心 > 小头目 > 能砍的地标。
import { TIERS } from '../content/tiers.js';
import { KINDS } from '../content/kinds.js';
import { icon } from './icons.js';
import { clamp, clamp01 } from '../core/util.js';

const INK = '#1d1238', FONT = 'PopHei, "PingFang SC", "Microsoft YaHei", sans-serif', RED = '#ff3b4e', GOLD = '#ffd21f', CYAN = '#7af0ff';
const hex = (c) => '#' + c.toString(16).padStart(6, '0');
const PICS = {};
/** 图标转成画布能画的图片；没载好之前先不画 */
const pic = (name) => {
  let im = PICS[name]; if (!im) { im = PICS[name] = new Image(); im.src = 'data:image/svg+xml;utf8,' + encodeURIComponent(icon(name).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" ')); }
  return im.complete && im.naturalWidth ? im : null;
};

export class Marks {
  constructor(ui) { this.ui = ui; this.G = ui.G; this.o = {}; this.box = []; this.boxN = 0; this.boxT = 0; this.want = []; this.wn = 0; this.done = []; for (const k of ['o_thieves', 'crown', 'heart', 'oni', 'sword', 'grow', 'shield']) pic(k); for (const k in KINDS) pic(KINDS[k].icon); }

  /** 量一遍 HUD 各块的位置（低频），箭头停在它们外面 */
  measure() {
    const H = this.ui.hudView, r = H.r, q = (s) => H.el.querySelector(s); this.els ??= [r.hearts, r.signs, r.links, q('.tr'), q('.tc'), r.combo, r.lnum, q('.tname'), r.track, q('.tin'), ...Object.values(H.sk).map((s) => s.el)];
    this.boxN = 0;
    for (const el of this.els) {
      if (el === r.combo && !el.classList.contains('on')) continue;
      const q = el.getBoundingClientRect(); if (!q.width || !q.height) continue;
      const b = this.box[this.boxN] ??= {}; this.boxN++; const mx = 34 * this.z, my = 30 * this.z; b.l = q.left - mx; b.r = q.right + mx; b.t = q.top - my - (el.classList.contains('sk') ? 1.8 * this.ui.u : 0) /* 按钮头上还顶着键帽 */; b.b = q.bottom + my;
    }
  }
  /** 屏幕边缘的停靠点：从主角屏幕位置沿世界方向射到安全框，碰到 HUD 就提前停下，也不和已经画好的挤在一起 */
  edge(dx, dz, inset) {
    const G = this.G, c = G.view.toScreen(G.hero.x, 1, G.hero.z, this.o), cx = c.x, cy = c.y;
    const sx = dx, sy = dz * Math.sin(G.view.pitch), l = Math.hypot(sx, sy) || 1; let ux = sx / l, uy = sy / l, x = 0, y = 0;
    const a = Math.atan2(uy, ux), gap = 58 * this.z;
    for (let k = 0; k < 5; k++) { // 挤了就往两边各挪一点再试
      const b = a + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.2; ux = Math.cos(b); uy = Math.sin(b);
      const tx = ux > 0 ? (innerWidth - inset.r - cx) / ux : ux < 0 ? (inset.l - cx) / ux : 1e9, ty = uy > 0 ? (innerHeight - inset.b - cy) / uy : uy < 0 ? (inset.t - cy) / uy : 1e9;
      let t = Math.min(tx, ty);
      for (let i = 0; i < this.boxN; i++) {
        const q = this.box[i], x1 = (q.l - cx) / (ux || 1e-6), x2 = (q.r - cx) / (ux || 1e-6), y1 = (q.t - cy) / (uy || 1e-6), y2 = (q.b - cy) / (uy || 1e-6);
        const near = Math.max(Math.min(x1, x2), Math.min(y1, y2)), far = Math.min(Math.max(x1, x2), Math.max(y1, y2));
        if (near > 40 && near < far && near < t) t = near;
      }
      t = Math.max(60, t); x = cx + ux * t; y = cy + uy * t;
      if (!this.done.some((p) => Math.hypot(p.x - x, p.y - y) < gap)) break;
    }
    const e = { x, y, a }; this.done.push(e); return e;
  }
  /** 屏内牌子被上半屏的 HUD 压住时，往下挪到露出来 */
  clear(x, y) { for (let i = 0; i < this.boxN; i++) { const b = this.box[i]; if (b.t < innerHeight * 0.35 && x > b.l && x < b.r && y - 16 < b.b && y > b.t) y = b.b + 16; } return y; }
  /** 在屏内返回屏幕坐标，在屏外返回 null */
  seen(x, y, z, inset) { const o = this.G.view.toScreen(x, y, z, this.o); return o.behind || o.x < inset.l * 0.4 || o.x > innerWidth - inset.r * 0.4 || o.y < inset.t * 0.6 || o.y > innerHeight - inset.b * 0.6 ? null : o; }

  // ———————————— 画法 ————————————
  arrow(cx, e, R, col) {
    cx.save(); cx.translate(e.x, e.y); cx.rotate(e.a); cx.scale(this.z, this.z);
    cx.beginPath(); cx.moveTo(R + 15, 0); cx.lineTo(R - 4, -13); cx.lineTo(R - 4, 13); cx.closePath();
    cx.lineWidth = 7; cx.strokeStyle = INK; cx.stroke(); cx.fillStyle = col; cx.fill(); cx.restore();
  }
  /** 圆徽章。left 为剩余时间 0..1，画成一圈倒数 */
  coin(cx, x, y, col, name, k = 1, left) {
    cx.save(); cx.translate(x, y); cx.scale(this.z * k, this.z * k);
    cx.beginPath(); cx.arc(0, 0, 20, 0, 7); cx.lineWidth = 8; cx.strokeStyle = INK; cx.stroke(); cx.fillStyle = col; cx.fill();
    if (left !== undefined) { cx.beginPath(); cx.arc(0, 0, 25, 0, 7); cx.lineWidth = 9; cx.strokeStyle = INK; cx.stroke(); cx.beginPath(); cx.arc(0, 0, 25, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left); cx.lineWidth = 5; cx.strokeStyle = left < 0.4 ? RED : '#fff'; cx.stroke(); }
    const im = pic(name); if (im) cx.drawImage(im, -15, -15, 30, 30); cx.restore();
  }
  /** 斜切小牌子 */
  tag(cx, x, y, str, bg, fg, size) {
    cx.save(); cx.translate(x, y); cx.scale(this.z, this.z);
    cx.font = `${size}px ${FONT}`; const w = cx.measureText(str).width + size * 0.95, hh = size * 0.76, k = size * 0.2;
    cx.beginPath(); cx.moveTo(-w / 2 + k, -hh); cx.lineTo(w / 2 + k, -hh); cx.lineTo(w / 2 - k, hh); cx.lineTo(-w / 2 - k, hh); cx.closePath();
    cx.lineWidth = 7; cx.strokeStyle = INK; cx.stroke(); cx.fillStyle = bg; cx.fill(); cx.fillStyle = fg; cx.fillText(str, 0, size * 0.08); cx.restore();
  }
  /** 头顶血条。notch 处刻一道：砍到那儿就能活着串走 */
  bar(cx, q, w, f, name, notch) {
    const ripe = notch && f <= notch; cx.save(); cx.translate(q.x, q.y); cx.scale(this.z, this.z);
    cx.fillStyle = INK; cx.fillRect(-w - 4, -16, w * 2 + 8, 15); cx.fillStyle = '#5b2140'; cx.fillRect(-w, -12, w * 2, 7); cx.fillStyle = ripe && Math.sin(this.G.time.real * 14) > 0 ? '#fff' : ripe ? GOLD : RED; cx.fillRect(-w, -12, w * 2 * f, 7);
    if (notch && !ripe) { cx.fillStyle = '#fff'; cx.fillRect(-w + w * 2 * notch - 1.5, -15, 3, 13); }
    const im = pic(name); if (im) cx.drawImage(im, -w - 19, -21, 24, 24); cx.restore();
  }

  // ———————————— 排队 ————————————
  /** 记一个屏外目标，复用对象免得每帧产生垃圾 */
  push(p, x, z, col, name, o) { const q = this.want[this.wn] ??= {}; this.wn++; q.p = p; q.x = x; q.z = z; q.col = col; q.name = name; q.k = o?.k ?? 1; q.left = o?.left; q.say = o?.say ?? null; q.tag = o?.tag ?? null; }

  draw(cx) {
    const G = this.G, st = G.game.state; if (st !== 'play' || !this.ui.hudOn) return;
    const u = this.ui.u, h = G.hero, t = G.time.real, B = G.beads, z = this.z = clamp(u / 16, 0.95, 1.8), port = this.ui.portrait, inset = this.inset ??= {}, beat = Math.sin(t * 8);
    if (Math.abs(t - this.boxT) > 0.4 || this.run !== G.run) { this.boxT = t; this.run = G.run; this.measure(); }
    inset.l = Math.max(2.6 * u, 46 * z); inset.r = Math.max(2.8 * u, 46 * z); inset.t = (port ? 12.5 : 7) * u; inset.b = (port ? 9.5 : 8.5) * u;
    cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.lineJoin = 'round'; this.wn = 0; this.done.length = 0;

    // 掉在地上的断剑：屏内头顶倒数，屏外最高优先级
    for (const d of B.drops) {
      if (d.home || d.t < d.air * 0.8) continue; const K = d.bead ? KINDS[d.bead.k] : null, left = clamp01(1 - d.t / d.life), hunted = !!d.thief, s = this.seen(d.x, 0.5, d.z, inset), o = this.dop ??= {};
      o.k = 1.12 + (hunted ? Math.abs(beat) * 0.16 : 0); o.left = left; o.say = hunted ? '有怪来抢' : null;
      if (!s) { this.push(d.bead ? 100 : 72, d.x, d.z, K ? hex(K.color) : CYAN, K ? K.icon : 'sword', o); continue; }
      const q = G.view.toScreen(d.x, 1.6 + (d.bead?.lv ?? 0) * 0.6, d.z, this.o), y = q.y - 26 * z - Math.abs(beat) * 6; q.y = y;
      this.arrow(cx, { x: q.x, y: y - 2 * z, a: Math.PI / 2 }, 21, hunted ? RED : CYAN); this.coin(cx, q.x, y, K ? hex(K.color) : CYAN, K ? K.icon : 'sword', 0.9, left);
      if (hunted) this.tag(cx, q.x, y - 40 * z, '有怪来抢', RED, '#fff', 17);
    }
    // 扛剑的：贼头上挂血条，仇人还挂名字
    const th = B.thief; if (th?.alive && th.thief) {
      const f = th.thief.foe, s = this.seen(th.x, 0.5, th.z, inset);
      if (!s) this.push(f ? 85 : th.thief.stray ? 60 : 90, th.x, th.z, f ? RED : '#c98bff', 'o_thieves', { k: 1.1 + beat * 0.05, say: f ? th.name : null });
      else { const q = G.view.toScreen(th.x, th.y + th.h + 0.7, th.z, this.o), x = q.x, y = q.y; this.bar(cx, q, f ? 52 : 32, clamp01(th.hp / th.maxHp), 'o_thieves', f ? 0 : 0.4); if (f) this.tag(cx, x, y - 34 * z, th.name, RED, '#fff', 19); }
    }
    const b = G.director.boss; if (b?.alive && !b.dying) {
      const s = this.seen(b.x, 1, b.z, inset);
      if (!s) this.push(80, b.x, b.z, b.openT > 0 ? GOLD : RED, 'crown', { k: 1.25 + beat * 0.05 });
      else if (b.openT > 0) { const p = b.parts[0], q = G.view.toScreen(b.x, Math.min(p?.h ?? 3, 7) + 1, b.z, this.o), y = this.clear(q.x, Math.max(inset.t, q.y)) - Math.abs(beat) * 9; this.arrow(cx, { x: q.x, y, a: Math.PI / 2 }, 6, GOLD); this.tag(cx, q.x, y - 26 * z, '串它', GOLD, INK, 22); }
    }
    // 魂潮那几只：屏内头顶顶着自己的徽章，屏外指过去
    for (const e of G.director.souls) if (e.alive && !e.soul?.flee) {
      const k = B.kindOf(e), hot = B.want2?.[k] === 'merge', col = hex(KINDS[k].color); if (!this.seen(e.x, 0.5, e.z, inset)) { this.push(hot ? 76 : 70 - Math.hypot(e.x - h.x, e.z - h.z) * 0.05, e.x, e.z, col, KINDS[k].icon, { k: hot ? 1.2 : 1, say: hot ? '能合' : null }); continue; }
      if (B.look?.t === e) continue; const q = G.view.toScreen(e.x, e.y + e.h + 0.6, e.z, this.o), x = q.x, y = q.y - 26 * z - Math.abs(Math.sin(t * 5 + e.t)) * 7;
      this.arrow(cx, { x, y: y - 2 * z, a: Math.PI / 2 }, 19, '#fff08a'); this.coin(cx, x, y, col, KINDS[k].icon, 0.85); this.done.push({ x, y }); if (hot) this.tag(cx, x, y - 34 * z, '能合', GOLD, INK, 17);
    }
    if (h.hp < h.maxHp) for (const p of G.pickups.list) if (p.kind === 'heart' && !this.seen(p.x, 0.5, p.z, inset)) this.push((h.hp <= 1 ? 95 : 50) - Math.hypot(p.x - h.x, p.z - h.z) * 0.05, p.x, p.z, '#fff', 'heart', { k: 0.95 + beat * 0.05 });
    // 小头目和伤了的重甲挂血条：准星指着的先画，重甲最多四条，挤在一起的只画近的那条
    const bars = this.bars ??= [], hurt = this.hurt ??= [], aim = B.look?.t, D2 = (e) => (e === aim ? -1 : e.elite ? 0 : Math.hypot(e.x - h.x, e.z - h.z)); bars.length = hurt.length = 0;
    for (const e of G.enemies.list) if (!e.thief && !e.soul && (e.elite || (e.def.armor && e.hp < e.maxHp))) hurt.push(e);
    for (const e of hurt.sort((a, b) => D2(a) - D2(b))) {
      if (!this.seen(e.x, 0.5, e.z, inset)) { if (e.elite) this.push(40, e.x, e.z, '#c98bff', 'oni'); continue; }
      const q = G.view.toScreen(e.x, e.y + e.h + 0.5, e.z, this.o); if (!e.elite && (bars.length >= 4 || bars.some((b) => Math.abs(b.x - q.x) < 66 * z && Math.abs(b.y - q.y) < 22 * z))) continue; bars.push({ x: q.x, y: q.y });
      this.bar(cx, q, e.elite ? 30 : 22, clamp01(e.hp / e.maxHp), e.elite ? 'oni' : 'shield', 0.4);
    }
    // 孔满了：满地都是怪，把离得最近、串上来正好能合的一两只点出来
    if (B.list.length >= B.slots && !B.merging) {
      const near = G.enemies.list.filter((e) => !e.soul && !e.thief && B.look?.t !== e && (e.lv === 2 || e.elite ? B.want2 : B.wantK)?.[B.kindOf(e)] === 'merge' && B.ripe(e)).sort((a, b) => Math.hypot(a.x - h.x, a.z - h.z) - Math.hypot(b.x - h.x, b.z - h.z));
      let n = 0, px = 0, py = 0; for (const e of near) { if (n >= 2 || !this.seen(e.x, 0.5, e.z, inset)) continue; const q = G.view.toScreen(e.x, e.y + e.h + 0.4, e.z, this.o), x = q.x, y = q.y - 16 * z; if (n && Math.hypot(x - px, y - py) < 120 * z) continue; n++; px = x; py = y; this.arrow(cx, { x, y: y - 4 * z, a: Math.PI / 2 }, 2, GOLD); this.tag(cx, x, y - 22 * z, '能合', GOLD, INK, 16); }
    }
    this.lands(cx, inset, t);
    this.prey(cx, inset, t);

    // 屏外的：最要紧的几个
    const L = this.want, max = port ? 2 : 3; for (let i = this.wn; i < L.length; i++) L[i].p = -1; L.sort((a, b) => b.p - a.p);
    for (let i = 0; i < Math.min(max, this.wn); i++) {
      const q = L[i]; if (q.p <= 45 && i > 0) break; // 有更要紧的事时，小头目和地标先不提
      const e = this.edge(q.x - h.x, q.z - h.z, inset), R = (q.left !== undefined ? 27 : 21) * q.k;
      if (q.tag) { cx.globalAlpha = 0.95; this.arrow(cx, e, 27, q.col); this.tag(cx, e.x, e.y, q.tag, q.col, INK, 19); cx.globalAlpha = 1; continue; }
      this.arrow(cx, e, R, q.p >= 90 && beat > 0 ? '#fff' : q.col); this.coin(cx, e.x, e.y, q.col, q.name, q.k, q.left);
      if (q.say) { const w = q.say.length * 9 * z; this.tag(cx, clamp(e.x, w + 14, innerWidth - w - 14), e.y - 42 * z, q.say, q.p === 76 ? GOLD : RED, q.p === 76 ? INK : '#fff', 16); }
    }
  }
  /** 地标：屏内够得着就标"可斩"，屏外只在没别的事时指最近的一座 */
  lands(cx, inset, t) {
    const G = this.G, h = G.hero, tier = G.sword.tier, put = this.put ??= []; let best = null, bd = 1e9; put.length = 0;
    for (const p of G.world.landmarks) {
      if (!p.alive) continue; const need = p.def.tier ?? 0, ok = tier >= need, d = Math.hypot(p.x - h.x, p.z - h.z), s = this.seen(p.x, 0, p.z, inset);
      if (!s) { if (ok && d < bd) { bd = d; best = p; } continue; } if (d > G.sword.reach + 16) continue;
      const q = G.view.toScreen(p.x, Math.min(p.h ?? 4, 7) + 0.8, p.z, this.o), x = q.x, y = this.clear(x, Math.max(inset.t, q.y - (ok ? Math.abs(Math.sin(t * 6)) * 9 : 0)));
      if (put.some((p) => Math.abs(p.x - x) < 76 * this.z && Math.abs(p.y - y) < 44 * this.z)) continue; put.push({ x, y }); // 挤在一处的只标一个
      if (ok) { this.arrow(cx, { x, y: y - 6 * this.z, a: Math.PI / 2 }, 4, GOLD); this.tag(cx, x, y - 29 * this.z, '可斩', GOLD, INK, 20); } else this.tag(cx, x, y - 12 * this.z, `${TIERS[need].min}米才砍得动`, '#4a3d6e', '#e6e0fa', 15);
    }
    if (best && !this.ui.tut.cur) this.push(20, best.x, best.z, GOLD, 'grow');
  }
  /** 手柄和触屏没有准星，把"下一下串到谁"直接挂在它头顶 */
  prey(cx, inset, t) {
    const G = this.G, q = this.ui.cursor.prey(); if (G.input.mode === 'mouse' || !q || q.w === 'hard' || q.w === 'tear') return;
    const e = G.beads.look.t; if (e.thief || e.elite || !this.seen(e.x, 0.5, e.z, inset)) return; const s = G.view.toScreen(e.x, (e.y ?? 0) + e.h + 0.4, e.z, this.o), x = s.x, y = s.y - 24 * this.z;
    this.coin(cx, x, y, q.c, KINDS[q.k].icon, q.w === 'merge' ? 0.95 + Math.sin(t * 12) * 0.08 : 0.72); if (q.w === 'merge') this.tag(cx, x, y - 34 * this.z, '合', GOLD, INK, 19); else if (q.w === 'full') this.tag(cx, x, y - 30 * this.z, this.ui.cursor.short(q.k) ? '小了' : '满', RED, '#fff', 17);
  }
}
