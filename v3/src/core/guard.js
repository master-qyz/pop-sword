// 看门的：打到一半，浏览器要把人带走时拦一下。
// 起因是右键手势：Edge 自带，国产浏览器和不少插件也有，按住右键一拖就是后退、关页面、切标签。那是浏览器自己的动作，网页拦不住，只能：
//   1 全程不用右键（见 input.js）
//   2 一局开打时往历史里垫一页，"后退"先退到这一页上，游戏停下来问一声；再退一次才真走
//   3 还是没拦住也不要紧，这局存着，回来接着打（见 play/kept.js）
const MARK = 'pop-sword', NEAR = 1500; // 右键动过之后多少毫秒内出的事算它头上

export class Guard {
  constructor(G) {
    this.G = G; this.trapT = -1e9; this.on = false; try { this.on = history.state === MARK; } catch { /* 沙盒里可能碰不得历史 */ }
    const arm = () => this.arm();
    G.bus.on('state', arm);
    for (const t of ['pointerdown', 'pointerup', 'keydown']) addEventListener(t, arm, { passive: true }); // 浏览器只认玩家动过手之后垫的页，拦过一次后要等下一次按键再垫
    addEventListener('popstate', (e) => { if (e.state !== MARK) this.back(); });
    // 右键一动就先挂上"确定要离开吗"，手势关页面、刷新时能救回来；过一会儿就撤，平时关页面不啰嗦
    const ask = (e) => { if (this.fishy) { e.preventDefault(); e.returnValue = ''; } }; let off = 0;
    addEventListener('pointerdown', (e) => { if (e.button !== 2 || e.pointerType === 'touch' || !this.busy) return; addEventListener('beforeunload', ask); clearTimeout(off); const drop = () => { if (this.fishy) off = setTimeout(drop, NEAR); else removeEventListener('beforeunload', ask); }; off = setTimeout(drop, NEAR); });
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
    G.game.pause();
    G.ui.toast(G.save.ok && ['pause', 'finisher', 'cross'].includes(G.game.state) ? '再退一次就离开，这局给你留着' : '再退一次就离开');
  }
}
