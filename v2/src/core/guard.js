// 看门的：打到一半，浏览器要把人带走时拦一下。
// 起因是右键手势：Edge 自带，国产浏览器和不少插件也有，按住右键一拖就是后退、关页面、切标签。那是浏览器自己的动作，网页拦不住，只能：
//   1 平时就不靠右键（串的主键是 F，见 input.js）
//   2 一局开打时往历史里垫一页，"后退"先退到这一页上，游戏停下来问一声；再退一次才真走
//   3 看出是右键惹的祸，就把右键停用（玩家自己在设置里开过的不动）
//   4 还是没拦住也不要紧，这局存着，回来接着打（见 play/kept.js）
const MARK = 'pop-sword', NEAR = 1500; // 右键动过之后多少毫秒内出的事算它头上

export class Guard {
  constructor(G) {
    this.G = G; this.trapT = -1e9; this.lost = 0; this.on = false; try { this.on = history.state === MARK; } catch { /* 沙盒里可能碰不得历史 */ }
    const arm = () => this.arm();
    G.bus.on('state', arm);
    for (const t of ['pointerdown', 'pointerup', 'keydown']) addEventListener(t, arm, { passive: true }); // 浏览器只认玩家动过手之后垫的页，拦过一次后要等下一次按键再垫
    addEventListener('popstate', (e) => { if (e.state !== MARK) this.back(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.busy && performance.now() - G.input.right.drag < NEAR) this.blame(); }); // 切走的缘由太多，拖着右键切走的才算
    addEventListener('pagehide', () => { if (this.fishy) this.blame(); });
    // 右键按着按着被系统收走：一次说明不了什么，三次就是了
    addEventListener('pointercancel', (e) => { if (e.pointerType === 'mouse' && this.fishy && ++this.lost >= 3) { this.blame(); this.tell(); } });
    // 右键一动就先挂上"确定要离开吗"，手势关页面、刷新时能救回来；过一会儿就撤，平时关页面不啰嗦
    const ask = (e) => { if (this.fishy) { e.preventDefault(); e.returnValue = ''; } }; let off = 0;
    addEventListener('pointerdown', (e) => { if (e.button !== 2 || e.pointerType === 'touch' || !this.busy) return; addEventListener('beforeunload', ask); clearTimeout(off); const drop = () => { if (this.fishy) off = setTimeout(drop, NEAR); else removeEventListener('beforeunload', ask); }; off = setTimeout(drop, NEAR); });
    this.tell(); // 上回被手势带走了，回来先交代一句
  }
  /** 一局正在进行 */
  get busy() { return this.G.game.state !== 'title'; }
  /** 刚动过右键 */
  get fishy() { return this.busy && performance.now() - this.G.input.right.t < NEAR; }

  arm() { if (this.on || !this.busy || performance.now() - this.trapT < 60) return; try { history.pushState(MARK, ''); this.on = true; } catch { /* 同上 */ } }
  /** 退到垫的那一页上了 */
  back() {
    const G = this.G; this.on = false; this.trapT = performance.now(); // 这时不马上再垫：玩家什么都没碰就又退一次，是真要走
    if (!this.busy) { history.back(); return; }
    G.game.pause(); if (this.fishy) this.blame();
    if (!this.tell()) G.ui.toast(G.save.ok && ['pause', 'finisher', 'cross'].includes(G.game.state) ? '再退一次就离开，这局给你留着' : '再退一次就离开');
  }
  /** 认定是右键手势：停用右键。玩家自己选过的不改 */
  blame() { const s = this.G.save.data.settings; if (s.rmb !== null) return; this.G.input.setRmb(false); s.told = false; this.G.save.write(); }
  /** 跟玩家说一声，只说一次。返回说了没有 */
  tell() {
    const G = this.G, s = G.save.data.settings; if (s.told !== false) return false; s.told = true; G.save.write();
    G.ui.toast(`右键被浏览器手势占了，串改按 ${G.input.label('thrust')}`, 5); return true;
  }
}
