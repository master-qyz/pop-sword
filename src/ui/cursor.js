// 鼠标光标：打的时候套一个圈，免得在满屏颜色里跟丢。选的时候、菜单里用系统的。
import { h, setCls } from './dom.js';

export class Cursor {
  constructor(ui) { this.ui = ui; this.G = ui.G; this.el = h('<div class="reticle"><i></i></div>'); ui.root.append(this.el); this.x = this.y = 0; addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch') { this.x = e.clientX; this.y = e.clientY; } }, { passive: true }); }
  drawAim() {}
  update() { const G = this.G, on = G.input.mode === 'mouse' && G.game.state === 'play'; setCls(this.el, 'on', on); setCls(document.body, 'nocur', on); if (on) this.el.style.transform = `translate(${this.x}px,${this.y}px)`; }
}
