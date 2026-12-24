// 情境提示：头一分钟教"斩、串、凑三只合体"，其余的等用得上那一刻再教。一次一句，做到就收，做过的记在 save.data.seen，不再出现。
import { KINDS } from '../content/kinds.js';
import { icon } from './icons.js';
import { keyTag } from './hud.js';
import { h, setCls, css, anim } from './dom.js';

const k = (...a) => a.map((t) => `<kbd>${t}</kbd>`).join('');
/** 凑三只（如意棒是两只）：要几只画几个圈，手里有几只同色的就亮几个 */
const rings = (s) => { const c = s.best, n = Math.min(s.fuse - 1, s.kin); return `<span class="t3">${Array.from({ length: s.fuse }, (_, i) => `<i class="${i < n ? 'on' : ''}" style="--kc:${c ? css(KINDS[c].color) : '#fff'}">${i < n ? icon(KINDS[c].icon) : ''}</i>`).join('')}</span>`; };
const few = (n) => (n === 2 ? '两' : '三');
const tide = (G) => G.director.souls.some((e) => e.alive && !e.soul?.flee);
/**
 * free 随时可以插进来的；其余按顺序一条条教，只在第一座岛。
 * wait 为真才出现；done 为真即完成；gone 为真说明机会过去了，先收起来，下回再教；min / max 为最短、最长停留秒数；must 就算已经会了也要亮一次；key(s) 变了就重画；point 指着 HUD 的哪一块
 */
const STEPS = [
  { id: 'attack', html: { mouse: () => `按住${keyTag('mouse', 'attack')}，朝鼠标砍`, pad: () => `按住${k('RT')}，朝右摇杆砍`, touch: () => '凑近点，剑自己会砍' }, done: (s) => s.hit >= 2, max: 14 },
  { id: 'move', html: { mouse: () => `${k('W', 'A', 'S', 'D')}走两步`, pad: () => `${k('左摇杆')}走两步`, touch: () => `${icon('tap')}左边拖一拖，走两步` }, done: (s) => s.dist > 2, max: 3 },
  { id: 'skewer', html: { all: (s, m) => `对准一只，按${keyTag(m, 'thrust')}串上剑，它的本事归你` }, wait: (s) => s.ripe > 0.25, done: (s) => s.skewer >= 1 },
  { id: 'taste', html: { all: (s) => { const K = KINDS[s.last]; return K ? `${icon(K.icon)}剑有「${K.title}」了：${K.say}，砍一刀看看` : ''; } }, key: (s) => s.last, wait: (s) => !!s.last, done: (s) => s.fired >= 1, must: true, min: 2.6, max: 7, point: 'links' },
  { id: 'merge', html: { all: (s, m) => `${rings(s)}${s.kin >= s.fuse - 1 ? '还差一只同色的，合了更猛' : `凑${few(s.fuse)}只同色的：按住${keyTag(m, 'thrust')}只串同一种`}` }, key: (s) => `${s.best}${s.kin}`, done: (s) => s.merge >= 1, point: 'beads', max: 60 },
  { id: 'goal', html: { all: () => `合体攒讨伐分，攒满了，这儿的老大就出来` }, must: true, min: 3.4, max: 4.6, point: 'goal' },
  { id: 'dash', html: { mouse: () => `站在红圈里？${keyTag('mouse', 'dash')}闪开`, pad: () => `站在红圈里？${k('A')}闪开`, touch: () => `站在红圈里？点${keyTag('touch', 'dash')}闪开` }, wait: (s, G) => (s.merge >= 1 || G.hero.hp <= 2) && (s.hurt >= 1 || s.danger || G.run.time > 50), done: (s) => s.dash >= 1, free: true, max: 6 },
  { id: 'full', html: { all: (s, m) => `孔满了：按住${keyTag(m, 'throw')}瞄准，松手把剑尖那只甩出去` }, wait: (s) => s.jam > 0.6, done: (s) => s.throw >= 1, free: true, max: 10, point: 'beads' },
  { id: 'broke', html: { all: () => `${icon('sword')}剑尖那只被打掉了，踩上去捡回来` }, wait: (s) => s.lost >= 1, done: (s) => s.back >= 1, free: true, max: 8 },
  { id: 'soul', html: { all: (s, m) => `发光的砍不死，${keyTag(m, 'thrust')}串走一只，另外两只会跑` }, wait: (s, G) => tide(G), gone: (s, G) => !tide(G), done: (s) => s.taken >= 1, free: true, must: true, min: 2.4, max: 8 },
  { id: 'toss', html: { all: (s, m) => `按住${keyTag(m, 'throw')}，把剑尖那只砸老大身上` }, wait: (s, G) => G.director.phase === 'boss' && G.director.boss?.state !== 'intro' && G.beads.list.length > 0, done: (s) => s.throw >= 1, free: true, max: 8 },
  { id: 'open', html: { all: (s, m) => `它露破绽了，凑上去${keyTag(m, 'thrust')}扯一块肉下来` }, wait: (s) => s.open >= 1, done: (s) => s.tear >= 1, free: true, must: true, min: 1.2, max: 5 },
  { id: 'ult', html: { all: (s, m) => `剑意满了，${keyTag(m, 'ult')}放「万丈」` }, wait: (s, G) => G.sword.ult >= 1, done: (s) => s.ult >= 1, free: true, max: 14 },
];
const ZERO = { swing: 0, hit: 0, dash: 0, ult: 0, dist: 0, skewer: 0, merge: 0, throw: 0, lost: 0, back: 0, soul: 0, taken: 0, open: 0, tear: 0, hurt: 0, ripe: 0, jam: 0, fired: 0, last: null, danger: false, kin: 0, best: null, fuse: 3 };

export class Tutorial {
  constructor(ui) {
    this.ui = ui; const G = this.G = ui.G; this.on = false; this.cur = null; this.left = [];
    this.el = h('<div class="tut"><div class="tin"></div></div>'); this.in = this.el.firstChild; ui.hudView.el.append(this.el);
    const s = this.s = { ...ZERO }, on = (t, f) => G.bus.on(t, f), tally = (t, q = t) => on(t, () => s[q]++);
    on('stageStart', (d) => this.start(d));
    for (const t of ['swing', 'hit', 'dash', 'ult', 'skewer', 'throw', 'soul', 'hurt']) tally(t); tally('beadback', 'back'); tally('bossOpen', 'open'); tally('bossTear', 'tear');
    on('beadlost', (e) => { if (e.bead) s.lost++; }); on('skewer', ({ bead, e }) => { if (e?.soul) s.taken++; if (bead.k !== s.last) { s.last = bead.k; s.fired = 0; } }); on('fire', ({ k }) => { if (k === s.last) s.fired++; });
    on('merge', ({ bead }) => { s.merge++; if (!G.save.data.seen.t_merge && G.game.state === 'play') { ui.showView.firstMerge(bead); this.learn(this.left.find((q) => q.id === 'merge')); if (this.cur?.id === 'merge') this.hide(); this.gap = 0.5; } });
    for (const t of ['inputmode', 'keys']) on(t, () => { if (this.cur) this.fill(); });
  }
  start(def) {
    const seen = this.G.save.data.seen; Object.assign(this.s, ZERO);
    this.left = STEPS.filter((q) => !seen['t_' + q.id] && (q.free || def.depth === 0)); this.on = this.left.length > 0;
    this.gap = 0.2; this.px = this.pz = 0; this.hide();
  }
  learn(q) { this.G.save.data.seen['t_' + (q?.id ?? 'merge')] = 1; this.G.save.write(); const i = this.left.indexOf(q); if (i >= 0) this.left.splice(i, 1); if (!this.left.length) this.on = false; }
  hide() { this.cur = null; setCls(this.el, 'on', false); this.point(null); }
  point(w) { setCls(this.ui.hudView.r.quest, 'point', w === 'goal'); setCls(this.ui.hudView.r.sbar, 'point', w === 'beads'); setCls(this.ui.hudView.r.links, 'point', w === 'links'); }
  fill() { const c = this.cur, m = this.G.input.mode; this.in.innerHTML = (c.html.all ?? c.html[m] ?? c.html.mouse)(this.s, m); this.key = c.key?.(this.s); }
  update(dt) {
    if (!this.on) return;
    const G = this.G, s = this.s, st = G.game.state, B = G.beads;
    if (st !== 'play') { if (this.cur && st !== 'pause') this.hide(); return; }
    const shy = this.ui.showView.busy; setCls(this.el, 'shy', shy); // 横幅、名片出场时让一让
    s.dist += Math.min(1, Math.hypot(G.hero.x - this.px, G.hero.z - this.pz)); this.px = G.hero.x; this.pz = G.hero.z;
    s.ripe = B.look?.ripe ? s.ripe + dt : 0; s.jam = B.list.length >= B.slots && !B.merging && !B.list.some((b) => B.kin(b) >= G.stats.fuse - 1) ? s.jam + dt : 0;
    s.fuse = G.stats.fuse; s.kin = 0; s.best = null; for (const b of B.list) if (b.lv === 1) { const n = B.kin(b); if (n > s.kin) { s.kin = n; s.best = b.k; } }
    s.danger = this.left.some((q) => q.id === 'dash') && G.fx.decals.live.some((w) => w.kind === 'circle' && w.mesh && w.t < w.life * 0.7 && Math.hypot(w.mesh.position.x - G.hero.x, w.mesh.position.z - G.hero.z) < w.mesh.scale.x);
    if (this.cur) {
      if (!shy) this.t += dt; const c = this.cur, ok = c.done?.(s, G);
      if (c.key && c.key(s) !== this.key) { this.fill(); anim(this.in, [{ transform: 'scale(1.12)' }, { transform: 'scale(1)' }], 220); }
      // 魂潮和破绽几秒就过，等不得手上这句说完
      const rush = !c.must && this.left.find((q) => q.free && q.must && q.wait(s, G)); if (rush && !shy) { this.hide(); return this.show(rush); }
      if ((!ok || shy) && c.gone?.(s, G)) { if (ok) this.learn(c); this.gap = 0.6; return this.hide(); } // 做到了也别赖着：横幅一来、机会又过了，就收
      if ((ok && this.t > (c.min ?? 0.5)) || this.t > (c.max ?? 1e9)) {
        this.learn(c); this.gap = 0.6; if (ok) G.audio.play('xp');
        this.hide();
      }
      return;
    }
    if ((this.gap -= dt) > 0 || shy) return;
    // 用得上的（条件触发）优先，其余按顺序来
    let n = this.left.find((q) => q.free && q.wait(s, G)) ?? null;
    n ??= this.left.find((q) => !q.free); if (!n || (n.wait && !n.wait(s, G))) return;
    if (!n.must && n.done?.(s, G)) return this.learn(n); // 已经会了就跳过
    this.show(n);
  }
  show(q) { this.cur = q; this.t = 0; this.fill(); setCls(this.el, 'on', true); this.point(q.point); }
}
