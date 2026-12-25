// 头一回停：一只手指按住、拖出一条线，剑跟着它走，压到的怪一只只亮起来。玩家一伸手就收；自己划出过两只以上才算学会，不然下次停住接着演。
import { angDiff, clamp01, ease } from '../core/util.js';
import { icon } from './icons.js';
import { h, setCls } from './dom.js';

const LOOP = 3.6, HOLD = 2.9; // 一遍多长；手指从第几秒起抬起来

export class Tutorial {
  constructor(ui) {
    this.ui = ui; const G = this.G = ui.G; this.t = 0; this.on = false; this.hand = h(`<div class="hand">${icon('tap')}</div>`); this.say = h('<div class="dsay"><b class="k">拖一条线，压到谁串谁</b></div>'); ui.pickView.el.append(this.say, this.hand);
    G.bus.on('pick', ({ phase }) => { if (phase === 'aim') { this.mine = false; if (G.pick.demo) this.begin(); } else if (phase === 'touch') this.rest = 2.5; else if (phase === 'drag') { this.mine = true; this.stop(); } else if (phase === 'stab') { this.stop(); if (this.mine && G.pick.hot.length > 1) this.learn(); } });
    G.bus.on('state', ({ state }) => { if (!['pick', 'pause'].includes(state)) this.stop(); });
  }
  begin() { this.on = true; this.t = -0.35; this.rest = 0; this.home = { ...this.G.pick.q }; setCls(this.say, 'on', true); }
  stop() { if (!this.on) return; this.on = false; this.G.pick.demo = null; setCls(this.say, 'on', false); setCls(this.hand, 'on', false); }
  /** 会了：直接点"穿"的不算，那是还没看见能划 */
  learn() { const G = this.G; if (G.save.data.seen.pick) return; G.save.data.seen.pick = 1; G.save.write(); }
  update(real) {
    const G = this.G, P = G.pick, D = P.demo; if (!this.on || !D || P.phase !== 'aim' || G.game.state !== 'pick') return;
    if ((this.rest -= real) > 0) { setCls(this.hand, 'on', false); this.t = -0.2; return; } // 他伸手了，先让开
    const t0 = this.t, t = this.t = (this.t + real) % LOOP, L = P.L, out = ease.inOutCubic(clamp01((t - 0.35) / 0.6)), turn = ease.inOutCubic(clamp01((t - 1.05) / 0.85)), a = D.a - 0.75 * (1 - turn), far = L * 0.92 * out;
    if (t < t0) { Object.assign(P.q, this.home); P.aim(); } // 一遍演完，剑回到原来那条线
    if (t > 0.4 && t < HOLD && Math.abs(angDiff(P.q.a, a)) + Math.abs(P.q.x - D.x) > 1e-3) { Object.assign(P.q, { x: D.x, z: D.z, a }); P.aim(); }
    const s = P.scr(D.x + Math.sin(a) * far, D.z + Math.cos(a) * far), down = t > 0.3 && t < HOLD; setCls(this.hand, 'on', t > 0 && t < HOLD + 0.3 && G.input.mode !== 'pad'); setCls(this.hand, 'down', down); this.hand.style.transform = `translate(${s.x.toFixed(1)}px,${s.y.toFixed(1)}px)`;
  }
}
