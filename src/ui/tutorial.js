// 头两座岛的情境提示：做到了就消失，做过的记在 save.data.seen，不再出现。
import { icon } from './icons.js';
import { h, setCls, anim } from './dom.js';

const k = (...a) => a.map((t) => `<kbd>${t}</kbd>`).join('');
/** wait(s) 为真才出现；done(s) 为真即完成；min / max 为最短、最长停留秒数；must 表示就算已经做到也要亮一次；s 为本局计数 */
const STEPS = [
  { id: 'move', html: { mouse: `${k('W', 'A', 'S', 'D')}走两步`, pad: `${k('左摇杆')}走两步`, touch: `${icon('tap')}左边拖一拖，走两步` }, done: (s) => s.dist > 4 },
  { id: 'attack', html: { mouse: `${icon('mouseL')}按住左键，朝鼠标砍`, pad: `按住${k('RT')}挥剑`, touch: `按住${icon('sword')}挥剑，靠近也会自动砍` }, done: (s) => s.swing >= 2 },
  { id: 'skewer', html: { mouse: `${icon('mouseR')}右键，把怪串到剑上`, pad: `按${k('LT')}，把怪串到剑上`, touch: `点${icon('thrust')}，把怪串到剑上` }, wait: (s) => s.hit >= 3, done: (s) => s.skewer >= 1 },
  { id: 'merge', html: { mouse: '三只一样颜色的挨着，就合体' }, done: (s) => s.merge >= 1, max: 40 },
  { id: 'full', html: { mouse: `孔满了：按住${k('E')}，把剑尖那只甩出去`, pad: `孔满了：按住${k('B')}，把剑尖那只甩出去`, touch: `孔满了：按住${icon('slam')}，把剑尖那只甩出去` }, wait: (s) => s.full >= 1, done: (s) => s.throw >= 1, free: true, max: 12 },
  { id: 'dash', html: { mouse: `${k('空格')}闪避，这一下打不着你`, pad: `${k('A')}闪避，这一下打不着你`, touch: `点${icon('dash')}闪避，这一下打不着你` }, done: (s) => s.dash >= 1, max: 7 },
  { id: 'broke', html: { mouse: `${icon('blood')}剑尖被打掉了，快去捡，晚了有怪来抢` }, wait: (s) => s.lost >= 1, done: (s) => s.back >= 1, free: true, max: 8 },
  { id: 'soul', html: { mouse: `${icon('star')}发光的三只砍不死，串一只走，另外两只会跑` }, wait: (s) => s.soul >= 1, free: true, must: true, min: 4, max: 9 },
  { id: 'ult', html: { mouse: `剑意满了，${k('Q')}放「万丈」`, pad: `剑意满了，${k('Y')}放「万丈」`, touch: `剑意满了，点${icon('aura')}放「万丈」` }, wait: (s, G) => G.sword.ult >= 1, done: (s) => s.ult >= 1, free: true, max: 20 },
];

export class Tutorial {
  constructor(ui) {
    this.ui = ui; const G = this.G = ui.G; this.on = false; this.cur = null;
    this.el = h('<div class="tut"><div class="tin"></div></div>'); this.in = this.el.firstChild; ui.hudView.el.append(this.el);
    const on = (t, f) => G.bus.on(t, f), s = this.s = {};
    on('stageStart', (d) => this.start(d));
    on('swing', () => s.swing++); on('hit', (e) => { s.hit++; if (e.hit.tip) s.tip++; }); on('dash', () => s.dash++); on('ult', () => s.ult++);
    on('skewer', () => s.skewer++); on('merge', () => s.merge++); on('beadfull', () => s.full++); on('throw', () => s.throw++); on('beadlost', (e) => e.bead && s.lost++); on('beadback', () => s.back++); on('soul', () => s.soul++);
    on('inputmode', () => { if (this.cur) this.fill(); });
  }
  start(def) {
    const seen = this.G.save.data.seen; Object.assign(this.s, { swing: 0, hit: 0, tip: 0, dash: 0, ult: 0, dist: 0, skewer: 0, merge: 0, full: 0, throw: 0, lost: 0, back: 0, soul: 0 });
    this.left = STEPS.filter((q) => !seen['t_' + q.id]); this.on = this.left.length > 0 && def.depth < 2;
    this.gap = 1.6; this.px = this.pz = 0; this.hide();
  }
  hide() { this.cur = null; setCls(this.el, 'on', false); setCls(this.ui.hudView.el, 'pointlen', false); }
  fill() { this.in.innerHTML = this.cur.html[this.G.input.mode] ?? this.cur.html.mouse; }
  update(dt) {
    if (!this.on) return;
    const G = this.G, s = this.s, st = G.game.state;
    if (st === 'finisher' || st === 'over' || st === 'win' || st === 'title') { if (st !== 'finisher') this.on = false; if (this.cur) this.hide(); return; }
    if (st !== 'play') return;
    const shy = this.ui.showView.busy; setCls(this.el, 'shy', shy); // 横幅、名片出场时让一让
    s.dist += Math.min(1, Math.hypot(G.hero.x - this.px, G.hero.z - this.pz)); this.px = G.hero.x; this.pz = G.hero.z;
    if (this.cur) {
      if (!shy) this.t += dt; const c = this.cur, ok = c.done?.(s, G);
      if ((ok && this.t > (c.min ?? 0.7)) || this.t > (c.max ?? 1e9)) {
        G.save.data.seen['t_' + c.id] = 1; G.save.write(); this.left.splice(this.left.indexOf(c), 1); this.gap = 0.75;
        if (ok) { G.audio.play('xp'); anim(this.in, [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(1.18)', opacity: 0 }], 240, { easing: 'ease-in', fill: 'none', fade: true }); }
        this.hide(); if (!this.left.length) this.on = false;
      }
      return;
    }
    if ((this.gap -= dt) > 0) return;
    // 自由提示（条件触发）优先，其余按顺序来
    let n = null;
    for (const q of this.left) if (q.free && q.wait(s, G)) { n = q; break; }
    n ??= this.left.find((q) => !q.free); if (!n || (n.wait && !n.wait(s, G))) return;
    if (!n.must && n.done?.(s, G)) { this.left.splice(this.left.indexOf(n), 1); G.save.data.seen['t_' + n.id] = 1; return; } // 已经会了就跳过
    this.cur = n; this.t = 0; s.tip0 = s.tip; this.fill(); setCls(this.el, 'on', true); setCls(this.ui.hudView.el, 'pointlen', n.point);
  }
}
