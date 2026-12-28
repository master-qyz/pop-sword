// 两件看门的事：打到一半浏览器要把人带走（右键手势、后退键）先拦一下；全屏。
const MARK = 'pop-sword-4', D = document, R = D.documentElement;
export class Guard {
  constructor(G) { this.G = G; this.on = false; this.trapT = -1e9; const arm = () => this.arm(); for (const t of ['pointerdown', 'pointerup', 'keydown']) addEventListener(t, arm, { passive: true }); addEventListener('popstate', (e) => { if (e.state !== MARK) this.back(); }); const ask = (e) => { if (performance.now() - G.inp.rightT < 1500) { e.preventDefault(); e.returnValue = ''; } }; addEventListener('beforeunload', (e) => { if (this.busy) ask(e); }); }
  get busy() { return ['play', 'pause'].includes(this.G.game.state); }
  arm() { if (this.on || !this.busy || performance.now() - this.trapT < 60) return; try { history.pushState(MARK, ''); this.on = true; } catch { /* 沙盒里碰不得历史 */ } }
  back() { this.on = false; this.trapT = performance.now(); if (!this.busy) { history.back(); return; } this.G.game.pause('再退一次就离开'); }
}
export class Full {
  constructor(G) { this.G = G; this.mine = false; this.app = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches; this.can = !!(R.requestFullscreen || R.webkitRequestFullscreen) && (D.fullscreenEnabled ?? D.webkitFullscreenEnabled ?? false); this.was = this.on; for (const t of ['fullscreenchange', 'webkitfullscreenchange']) D.addEventListener(t, () => { const on = this.on; if (on === this.was) return; this.was = on; if (!on && !this.mine) { G.game.pause(); if (!G.inp.tablet) this.want = false; } this.mine = false; G.hud.full(on); }); }
  get on() { return !!(D.fullscreenElement ?? D.webkitFullscreenElement); }
  get want() { return !!this.G.save.d.full; }
  set want(v) { this.G.save.d.full = v; this.G.save.put(); }
  async enter() { if (this.on || !this.can) return this.on; try { await (R.requestFullscreen ? R.requestFullscreen({ navigationUI: 'hide' }) : R.webkitRequestFullscreen()); return true; } catch { return false; } }
  toggle() { if (this.on) { this.mine = true; this.want = false; try { (D.exitFullscreen ?? D.webkitExitFullscreen).call(D)?.catch?.(() => {}); } catch { /* 已经退了 */ } return; } this.enter().then((ok) => { if (ok) this.want = true; else this.G.hud.say(this.G.inp.mode !== 'touch' ? '这里开不了全屏，按 F11 试试' : self !== top ? '这个页面里开不了全屏，换到浏览器里打开' : '点浏览器的分享，选“添加到主屏幕”，从桌面打开就是全屏', 5); }); }
  again() { if (this.want && !this.app) this.enter(); }
}
