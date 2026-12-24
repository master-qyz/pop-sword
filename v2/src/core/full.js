// 全屏：把浏览器顶上那一堆收走。三种情形：
//   1 浏览器给开（电脑、安卓、iPad 的 Safari）：直接进出，选过一次就记着，下回点开打自动进
//   2 不给开（多数 iPhone、个别内嵌页面）：告诉玩家添加到主屏幕，从桌面打开就没有浏览器的边框
//   3 已经是从桌面打开的：本来就是全屏，按钮不出现
const D = document, R = D.documentElement;

export class Full {
  constructor(G) {
    this.G = G; this.mine = false; // mine：这次退出是玩家点按钮退的
    this.app = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches || (matchMedia('(display-mode: fullscreen)').matches && !this.on);
    this.can = !!(R.requestFullscreen || R.webkitRequestFullscreen) && (D.fullscreenEnabled ?? D.webkitFullscreenEnabled ?? false);
    for (const t of ['fullscreenchange', 'webkitfullscreenchange']) D.addEventListener(t, () => this.changed());
    // Safari 全屏时，手指往下一划就会退出来，跟推摇杆撞上：打斗区里的滑动不交给浏览器
    const own = (e) => { if (this.on && e.cancelable && (e.target === G.input.el || e.target.closest?.('.sk'))) e.preventDefault(); };
    for (const t of ['touchstart', 'touchmove']) D.addEventListener(t, own, { passive: false });
    this.was = this.on;
  }
  get on() { return !!(D.fullscreenElement ?? D.webkitFullscreenElement); }
  get want() { return this.G.save.data.settings.full; }
  set want(v) { if (this.want === v) return; this.G.save.data.settings.full = v; this.G.save.write(); }

  /** 只能在玩家点下去的当口调用，否则浏览器不答应 */
  async enter() {
    if (this.on || !this.can) return this.on;
    try { await (R.requestFullscreen ? R.requestFullscreen({ navigationUI: 'hide' }) : R.webkitRequestFullscreen()); return true; } catch { return false; }
  }
  toggle() {
    if (this.on) { this.mine = true; this.want = false; try { (D.exitFullscreen ?? D.webkitExitFullscreen).call(D)?.catch?.(() => {}); } catch { /* 已经退了 */ } return; }
    this.enter().then((ok) => { if (ok) this.want = true; else this.tip(); });
  }
  /** 上回选了全屏的，开打、接着打时自动回去 */
  again() { if (this.want && !this.app) this.enter(); }
  tip() {
    const inside = self !== top, I = this.G.input, t = !I.tablet && I.mode !== 'touch' ? '这里开不了全屏，试试按 F11' : inside ? '这个页面里开不了全屏，换到浏览器里打开试试' : '点浏览器的分享，选“添加到主屏幕”，从桌面打开就是全屏';
    this.G.ui.toast(t, 6);
  }
  changed() {
    const on = this.on, G = this.G; if (on === this.was) return; this.was = on;
    if (!on) { if (!this.mine) { G.input.edges.delete('pause'); G.game.pause(); if (!G.input.tablet) this.want = false; } this.mine = false; } // 不是点按钮退的（Esc、手指划的）：先停下。平板多半是误划，继续时再回全屏
    G.bus.emit('full', on);
  }
}
