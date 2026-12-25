// 屏外指示：只在"最后几只"和老大跑出屏幕时，在边上画一个箭头。画在飘字画布上。
import { clamp } from '../core/util.js';
const INK = '#1d1238';

export class Marks {
  constructor(ui) { this.ui = ui; this.G = ui.G; this.o = {}; }
  draw(cx) {
    const G = this.G, D = G.director; if (G.game.state !== 'play' || !this.ui.hudOn) return;
    if (D.phase === 'boss' && D.boss?.alive && !D.boss.dying) this.arrow(cx, D.boss, '#ff3b4e'); else if (D.phase === 'fight' && D.left <= 0 && G.enemies.count <= 5) for (const e of G.enemies.list) this.arrow(cx, e, '#ffffff');
  }
  /** 目标不在画面里，就在屏幕中心到它的方向上、离边一点的地方画箭头 */
  arrow(cx, e, col) {
    const s = this.G.view.toScreen(e.x, 1, e.z, this.o), u = this.ui.u, W = innerWidth, H = innerHeight, m = 2.6 * u, top = 5.5 * u, bot = 8 * u; if (s.x > m && s.x < W - m && s.y > top * 0.5 && s.y < H - bot * 0.6) return;
    const x0 = W / 2, y0 = H / 2, dx = s.x - x0, dy = s.y - y0, k = Math.min((x0 - m) / Math.max(1, Math.abs(dx)), (dy < 0 ? y0 - top : H - bot - y0) / Math.max(1, Math.abs(dy))), x = clamp(x0 + dx * k, m, W - m), y = clamp(y0 + dy * k, top, H - bot), r = 1.2 * u;
    cx.save(); cx.translate(x, y); cx.rotate(Math.atan2(dy, dx)); cx.beginPath(); cx.moveTo(r * 1.25, 0); cx.lineTo(-r * 0.7, -r); cx.lineTo(-r * 0.3, 0); cx.lineTo(-r * 0.7, r); cx.closePath(); cx.lineJoin = 'round'; cx.lineWidth = r * 0.55; cx.strokeStyle = INK; cx.stroke(); cx.fillStyle = col; cx.fill(); cx.restore();
  }
}
