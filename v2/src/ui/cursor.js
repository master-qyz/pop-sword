// 准星。三层互补，任何时候都找得到：
//   1 硬件光标：画成 PNG 交给系统，掉帧也不拖影、不延迟
//   2 外圈：跟在光标外的亮色大环，甩得快时变大，停手后缩回；移出窗口时钉在最近的边缘
//   3 指向带：从勇者脚下铺到剑尖的箭头带，看一眼主角就知道会朝哪砍（手柄、触屏也有）
// 外圈和指向带都染成"串这一下会挂上谁"的颜色：种类色能串，金色能合体，红色孔满，灰色得先砍两刀。
import { clamp, damp } from '../core/util.js';
import { TIERS } from '../content/tiers.js';
import { KINDS, RANK } from '../content/kinds.js';
import { icon } from './icons.js';
import { h, setCls, setVar, setText, css } from './dom.js';

const INK = '#1d1238', GOLD = '#ffd21f', FULL = '#ff4a5a', HARD = '#b9b2d6';

/** 画准星图：深色粗描边 + 白十字 + 红心，在任何地貌上都压得住 */
function art(px) {
  const c = document.createElement('canvas'); c.width = c.height = px;
  const g = c.getContext('2d'), k = px / 32; g.scale(k, k); g.translate(16, 16); g.lineCap = 'round';
  const cross = () => { g.beginPath(); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2, s = Math.sin(a), q = Math.cos(a); g.moveTo(s * 6.5, q * 6.5); g.lineTo(s * 12.6, q * 12.6); } g.stroke(); };
  g.strokeStyle = INK; g.lineWidth = 7.4; cross(); g.strokeStyle = '#ffffff'; g.lineWidth = 3.8; cross();
  g.fillStyle = INK; g.beginPath(); g.arc(0, 0, 3.9, 0, 7); g.fill(); g.fillStyle = '#ff4a5a'; g.beginPath(); g.arc(0, 0, 2.3, 0, 7); g.fill();
  return c.toDataURL();
}

export class Cursor {
  constructor(ui) {
    this.ui = ui; const G = this.G = ui.G, one = art(32), two = art(64);
    this.el = h('<div class="reticle"><i></i><span class="rb"></span><em class="k"></em></div>'); [this.ring, this.pin, this.say] = this.el.children; ui.root.append(this.el);
    const s = document.createElement('style');
    s.textContent = `body.aiming,body.aiming #game{cursor:url(${one}) 16 16,crosshair;cursor:image-set(url(${one}) 1x,url(${two}) 2x) 16 16,crosshair}`;
    document.head.append(s);
    this.x = this.y = this.px = this.py = 0; this.v = 0; this.k = 1; this.out = false; this.hit = 0;
    addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      this.v = Math.min(1, this.v + Math.hypot(e.clientX - this.x, e.clientY - this.y) / 420);
      this.x = e.clientX; this.y = e.clientY; this.out = false; this.place();
    }, { passive: true });
    document.documentElement.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') this.out = true; });
    G.bus.on('hit', () => { this.hit = 1; });
  }
  place() {
    const m = this.out ? 26 : 0, x = clamp(this.x, m, innerWidth - m), y = clamp(this.y, m, innerHeight - m);
    this.el.style.transform = `translate(${x}px,${y}px)`;
  }
  update(dt) {
    const G = this.G, st = G.game.state, mouse = G.input.mode === 'mouse' && G.input.mouse.seen && !G.input.kbAim, fin = st === 'finisher', mash = fin && G.finisher.phase === 'mash', on = mouse && st === 'play';
    setCls(document.body, 'aiming', mouse && (on || mash)); setCls(document.body, 'nocur', fin && !mash); setCls(this.el, 'on', on); if (!on) return; // 狂点时留着十字，免得鼠标飘出窗口都不知道；劈下去时什么都不留
    this.v = Math.max(0, this.v - dt * 1.9); this.hit = Math.max(0, this.hit - dt * 7);
    this.k = damp(this.k, 1 + this.v * 1.25 + (this.out ? 0.5 : 0), 18, dt);
    setCls(this.el, 'out', this.out); this.place(); this.tint();
    const q = Math.round((this.k + this.hit * 0.16) * 100); if (q !== this.q) { this.q = q; this.ring.style.transform = `scale(${q / 100})`; }
  }

  /** 串这一下会怎样 → { c 颜色, k 种, w }；没有目标返回 null */
  prey() {
    const q = this.G.beads.look; if (!q) return null; const o = this.pr ??= {}, t = q.t;
    o.w = t.boss ? (t.owner?.openT > 0 ? 'tear' : null) : q.want; if (!o.w) return null;
    o.k = o.w === 'tear' ? null : this.G.beads.kindOf(t) ?? null; o.c = o.w === 'merge' || o.w === 'tear' ? GOLD : o.w === 'ok' ? css(KINDS[o.k].color) : o.w === 'full' ? FULL : HARD; return o;
  }
  /** 孔满时对着同色的怪：剑上缺的是更大的那种，说“小了”而不是“满” */
  short(k) { const B = this.G.beads, lv = B.look?.t.lv ?? 1; return B.list.some((b) => b.k === k && b.lv > lv && b.lv < this.G.stats.topLv && B.kin(b) === this.G.stats.fuse - 1); }
  /** 串这只会得到什么，一两个词：新的一种报本事，有同伴的报第几只 */
  gain(o) {
    const B = this.G.beads, N = this.G.stats.fuse, lv = B.look?.t.lv ?? 1, K = KINDS[o.k]; if (o.w === 'merge') return `合！${RANK[lv + 1]}${K.title}`; if (o.w === 'full') return this.short(o.k) ? '小了' : '满';
    let n = 1; for (const b of B.list) if (b.k === o.k && b.lv === lv) n++; return n > 1 && lv < this.G.stats.topLv ? `${K.title} ${n}/${N}` : `＋${lv > 1 ? RANK[lv] : ''}${K.title}`;
  }
  tint() {
    const o = this.out ? null : this.prey(), w = o?.w ?? ''; setVar(this.el, '--rc', o?.c ?? '#ffd21f'); setCls(this.el, 'merge', w === 'merge' || w === 'tear'); setCls(this.el, 'lock', !!o && w !== 'hard'); setCls(this.el, 'full', w === 'full');
    setText(this.say, w === 'tear' ? '扯' : w && w !== 'hard' ? this.gain(o) : ''); const k = o?.k ?? ''; setCls(this.pin, 'on', !!k);
    if (k && k !== this.pk) { this.pk = k; this.pin.innerHTML = icon(KINDS[k].icon); setVar(this.pin, '--kc', css(KINDS[k].color)); }
  }

  /** 指向带：画在飘字画布上（在单位之上、HUD 之下） */
  drawAim(cx) {
    const G = this.G, H = G.hero, sw = G.sword; if (G.game.state !== 'play' || sw.ultState || !H.alive) return;
    const a = H.aimAng, sa = Math.sin(a), ca = Math.cos(a), R = sw.reach, hw = 0.3 + Math.min(R, 30) * 0.018, p = this.p ??= [{}, {}, {}, {}, {}, {}], V = G.view;
    const pr = this.prey(), col = pr?.c ?? '#ffffff', up = sw.raise; if (up) this.drawToss(cx, up);
    const at = (o, d, w) => V.toScreen(H.x + sa * d + ca * w, 0.06, H.z + ca * d - sa * w, o);
    const n = clamp(Math.round(R / 1.5), 3, 9), r0 = 1.1 * H.scale, step = (R - r0) / n, flow = (G.time.real * 1.6) % 1;
    cx.save(); cx.lineJoin = 'round'; cx.lineCap = 'round';
    for (let i = 0; i < n; i++) { // 一串往外流动的箭头
      const d = r0 + (i + flow) * step, f = Math.min(1, (i + flow) / 1.2, (n - i - flow) / 0.8), L = Math.min(step * 0.5, hw * 1.3);
      if (f <= 0.02) continue;
      const no = pr?.w === 'full' || pr?.w === 'hard'; at(p[0], d, hw); at(p[1], no ? d : d + L, 0); at(p[2], d, -hw); if (p[1].behind) continue;
      cx.globalAlpha = 0.9 * f; cx.beginPath(); cx.moveTo(p[0].x, p[0].y); cx.lineTo(p[1].x, p[1].y); cx.lineTo(p[2].x, p[2].y);
      cx.lineWidth = 9 * this.w; cx.strokeStyle = INK; cx.stroke(); cx.lineWidth = 5 * this.w; cx.strokeStyle = col; cx.stroke();
    }
    // 剑尖落点：甜区弧
    const b = 0.17, r1 = R * (1 - G.stats.tipZone * 0.5); cx.globalAlpha = 0.85; cx.beginPath();
    for (let i = 0; i <= 8; i++) { const q = a - b + 2 * b * i / 8; V.toScreen(H.x + Math.sin(q) * r1, 0.06, H.z + Math.cos(q) * r1, p[3]); if (i) cx.lineTo(p[3].x, p[3].y); else cx.moveTo(p[3].x, p[3].y); }
    cx.lineWidth = 11 * this.w; cx.strokeStyle = INK; cx.stroke(); cx.lineWidth = 6 * this.w; cx.strokeStyle = css(TIERS[sw.tier].trail2); cx.stroke();
    cx.restore();
  }
  /** 举剑要甩时：把落点圈出来，松手砸哪儿一目了然 */
  drawToss(cx, up) {
    const G = this.G, H = G.hero, sw = G.sword, b = G.beads.list.at(-1); if (!b || up.out) return;
    const D = sw.throwDist(), x = H.x + Math.sin(H.aimAng) * D, z = H.z + Math.cos(H.aimAng) * D, r = 1.7 + b.lv * 1.05 + Math.min(sw.shown, 40) * 0.075, p = this.arc ??= [{}, {}], V = G.view, w = this.w;
    cx.save(); cx.lineCap = 'butt'; cx.beginPath(); for (let i = 0; i <= 28; i++) { const a = i / 28 * Math.PI * 2; V.toScreen(x + Math.sin(a) * r, 0.06, z + Math.cos(a) * r, p[0]); if (i) cx.lineTo(p[0].x, p[0].y); else cx.moveTo(p[0].x, p[0].y); }
    cx.globalAlpha = 0.28; cx.fillStyle = css(KINDS[b.k].color); cx.fill(); cx.globalAlpha = 1; cx.lineWidth = 10 * w; cx.strokeStyle = INK; cx.stroke(); cx.lineWidth = 5 * w; cx.strokeStyle = css(KINDS[b.k].color); cx.stroke();
    V.toScreen(H.x, 2, H.z, p[0]); V.toScreen(x, 0.1, z, p[1]); const k = Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y) * 0.35; // 抛物线
    cx.beginPath(); cx.moveTo(p[0].x, p[0].y - 14 * w); cx.quadraticCurveTo((p[0].x + p[1].x) / 2, Math.min(p[0].y, p[1].y) - k, p[1].x, p[1].y); cx.setLineDash([11 * w, 9 * w]); cx.lineDashOffset = -G.time.real * 60;
    cx.lineWidth = 9 * w; cx.strokeStyle = INK; cx.stroke(); cx.lineWidth = 4.5 * w; cx.strokeStyle = '#fff'; cx.stroke(); cx.restore();
  }
  get w() { return clamp(this.ui.u / 16, 0.9, 1.7); }
}
