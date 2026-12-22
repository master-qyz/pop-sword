// 准星。三层互补，任何时候都找得到：
//   1 硬件光标：画成 PNG 交给系统，掉帧也不拖影、不延迟
//   2 外圈：跟在光标外的亮色大环，甩得快时变大，停手后缩回；移出窗口时钉在最近的边缘
//   3 指向带：从勇者脚下铺到剑尖的箭头带，看一眼主角就知道会朝哪砍（手柄、触屏也有）
import { clamp, damp } from '../core/util.js';
import { TIERS } from '../content/tiers.js';
import { h, setCls, css } from './dom.js';

const INK = '#1d1238';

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
    this.el = h('<div class="reticle"><i></i></div>'); this.ring = this.el.firstChild; ui.root.append(this.el);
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
    const G = this.G, st = G.game.state, on = G.input.mode === 'mouse' && G.input.mouse.seen && !G.input.kbAim && (st === 'play' || st === 'finisher');
    setCls(document.body, 'aiming', on); setCls(this.el, 'on', on); if (!on) return;
    this.v = Math.max(0, this.v - dt * 1.9); this.hit = Math.max(0, this.hit - dt * 7);
    this.k = damp(this.k, 1 + this.v * 1.25 + (this.out ? 0.5 : 0), 18, dt);
    setCls(this.el, 'out', this.out); this.place();
    const q = Math.round((this.k + this.hit * 0.16) * 100); if (q !== this.q) { this.q = q; this.ring.style.transform = `scale(${q / 100})`; }
  }

  /** 指向带：画在飘字画布上（在单位之上、HUD 之下） */
  drawAim(cx) {
    const G = this.G, H = G.hero, sw = G.sword; if (G.game.state !== 'play' || sw.ultState || !H.alive) return;
    const a = H.aimAng, sa = Math.sin(a), ca = Math.cos(a), R = sw.reach, hw = 0.3 + Math.min(R, 30) * 0.018, p = this.p ??= [{}, {}, {}, {}, {}, {}], V = G.view;
    const at = (o, d, w) => V.toScreen(H.x + sa * d + ca * w, 0.06, H.z + ca * d - sa * w, o);
    const n = clamp(Math.round(R / 1.5), 3, 9), r0 = 1.1 * H.scale, step = (R - r0) / n, flow = (G.time.real * 1.6) % 1;
    cx.save(); cx.lineJoin = 'round'; cx.lineCap = 'round';
    for (let i = 0; i < n; i++) { // 一串往外流动的箭头
      const d = r0 + (i + flow) * step, f = Math.min(1, (i + flow) / 1.2, (n - i - flow) / 0.8), L = Math.min(step * 0.5, hw * 1.3);
      if (f <= 0.02) continue;
      at(p[0], d, hw); at(p[1], d + L, 0); at(p[2], d, -hw); if (p[1].behind) continue;
      cx.globalAlpha = 0.9 * f; cx.beginPath(); cx.moveTo(p[0].x, p[0].y); cx.lineTo(p[1].x, p[1].y); cx.lineTo(p[2].x, p[2].y);
      cx.lineWidth = 9 * this.w; cx.strokeStyle = INK; cx.stroke(); cx.lineWidth = 5 * this.w; cx.strokeStyle = '#ffe14a'; cx.stroke();
    }
    // 剑尖落点：甜区弧
    const b = 0.17, r1 = R * (1 - G.stats.tipZone * 0.5); cx.globalAlpha = 0.85; cx.beginPath();
    for (let i = 0; i <= 8; i++) { const q = a - b + 2 * b * i / 8; V.toScreen(H.x + Math.sin(q) * r1, 0.06, H.z + Math.cos(q) * r1, p[3]); if (i) cx.lineTo(p[3].x, p[3].y); else cx.moveTo(p[3].x, p[3].y); }
    cx.lineWidth = 11 * this.w; cx.strokeStyle = INK; cx.stroke(); cx.lineWidth = 6 * this.w; cx.strokeStyle = css(TIERS[sw.tier].trail2); cx.stroke();
    cx.restore();
  }
  get w() { return clamp(this.ui.u / 16, 0.9, 1.7); }
}
