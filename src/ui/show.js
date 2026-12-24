// 演出层：横幅、边注、名片、登场警告、头一次合体、终结斩连打、黑边、闪白、受伤红边、提示条、转场。
// 战斗中的话分两路，谁也不挡中间：横幅贴着顶上，一次一条，按优先级排队；边注靠右，小事都去那儿。
import { ENEMIES } from '../content/enemies/index.js';
import { KINDS, KIND_OF, RANK } from '../content/kinds.js';
import { TIERS } from '../content/tiers.js';
import { fmtLen } from '../core/util.js';
import { icon } from './icons.js';
import { h, few, refs, setText, setCls, setVar, setScaleX, css, esc, anim, calm } from './dom.js';

const MULTI = { 10: ['一刀十个', '#ff8a2b'], 20: ['一刀二十个', '#ff3f9a'] };
/** 终结斩剑长的参照物：[米, 说法] */
const SCALE = [[0, '举高点，再长点'], [12, '比房子高了'], [24, '比城墙高了'], [45, '塔尖都矮一头'], [90, '鸟开始绕路了'], [180, '捅进云里了'], [400, '山说它认输'], [900, '天被捅了个洞'], [2000, '月亮在往后躲'], [6000, '再长就出图了']];
const MASH_KEY = {
  mouse: () => `${icon('mouseL')}<span class="k">狂点左键</span>`,
  pad: () => '<kbd>A</kbd><kbd>RT</kbd><span class="k">狂按</span>',
  touch: () => `${icon('tap')}<span class="k">狂点屏幕</span>`,
};
const WAIT = 4; // 横幅最多排几秒队，过了就不是新闻了
/** 一颗怪的徽章 */
const pip = (k, lv = 1) => `<span class="bead l${lv}" style="--kc:${css(KINDS[k].color)};--kd:${css(KINDS[k].dark)}">${icon(KINDS[k].icon)}${lv > 1 ? `<b class="k">${RANK[lv]}</b>` : ''}</span>`;
const called = (b) => RANK[b.lv] + (ENEMIES[b.id]?.name ?? KINDS[b.k].name);

export class Show {
  constructor(ui) {
    this.ui = ui; const G = this.G = ui.G;
    this.el = h(`<div class="show">
      <div class="hurtv" data-r="hurt"></div><div class="lowv" data-r="low"></div>
      <div class="multi" data-r="multi"><i></i><b class="k" data-r="mt"></b></div>
      <div class="notes" data-r="notes"></div>
      <div class="ban" data-r="ban"><i class="strip"></i><i class="slash"></i><div class="btx"><span class="bpic" data-r="bp"></span><b class="k" data-r="bt"></b><span class="k bsub" data-r="bs"></span></div></div>
      <div class="warnb" data-r="warn"><i class="tape t"></i><i class="tape b"></i><div><b class="k">强敌来袭</b><span class="k" data-r="wn"></span></div></div>
      <div class="card" data-r="card"><i></i><div class="cpic" data-r="cp"></div><div class="ctx"><span class="k" data-r="ct"></span><b class="k" data-r="cn"></b><em class="k" data-r="cs"></em></div></div>
      <div class="first" data-r="first"><i class="frays"></i><div class="fbox"><div class="fb" data-r="fb"></div><b class="k">合体</b></div><span class="k" data-r="fs"></span></div>
      <div class="bars" data-r="bars"><i></i><i></i></div>
      <div class="mash" data-r="mash">
        <div class="mrays"></div>
        <div class="mnum" data-r="mnum"><b class="k" data-r="ml"></b><span class="k">米</span></div>
        <div class="msay k" data-r="msay"></div>
        <div class="mkey" data-r="mkey"></div>
        <div class="mbar"><i data-r="mp"></i></div>
      </div>
      <div class="toast" data-r="toast"><span class="k" data-r="tt"></span></div>
      <div class="flash" data-r="flash"></div>
      <div class="wipe" data-r="wipe"><i></i><i></i></div>
    </div>`);
    this.r = refs(this.el); ui.root.append(this.el);
    this.banT = this.toastT = this.multiT = this.warnT = this.cardT = this.firstT = 0; this.cur = null; this.q = []; this.note1 = []; this.taps = 0; this.mpunch = 0;
    const on = (t, f) => G.bus.on(t, f), play = (f) => (e) => { if (G.game.state === 'play') f(e); };
    on('stageStart', (d) => this.landed(d));
    on('tier', play(({ tier, first, down }) => { if (first && !down) { const t = TIERS[tier]; this.say({ key: 'tier', p: 2, title: t.name, sub: G.beads.slots >= 9 ? '剑又长了一档' : '剑上多开一个孔', color: t.trail2, life: 1.5 }); } }));
    on('mile', play(({ len }) => this.say({ key: 'tier', p: 2, title: `${len} 米`, sub: '剑又长了一档', color: TIERS.at(-1).trail2, life: 1.5 })));
    const said = {}; // 剑尖那颗掉了又接回来，奇招会拆了再生效：刚报过的别又报一遍
    on('link', play(({ link, lv, first }) => { const was = said[link.id], now = G.time.real; said[link.id] = { lv, t: now }; if (was && lv <= was.lv && now - was.t < 20) return; const o = { title: link.name, sub: link.desc(lv), pic: pip(link.a, 2) + pip(link.b, 2), color: '#ffd21f' }; if (first && !this.has('link') && G.director.phase !== 'boss') this.say({ key: 'link', p: 3, ...o, tag: '剑谱', life: 2.8 }); else this.note(o); })); // 一次凑成好几招时只大声说头一招
    on('merge', play(({ bead, first }) => { if (first && G.save.data.seen.t_merge) this.note({ title: called(bead), sub: '剑谱记上了', pic: pip(bead.k, bead.lv), color: css(KINDS[bead.k].color) }); }));
    // 这一把头一回串上某种：边上说一句它干什么
    on('skewer', play(({ bead: b }) => { const B = G.beads; if (B.known.has(b.k)) return; B.known.add(b.k); if (B.known.size === 1 && !G.save.data.seen.t_taste) return; /* 头一只由教学来说 */ this.note({ title: KINDS[b.k].title, sub: KINDS[b.k].say, pic: pip(b.k, 1), color: css(KINDS[b.k].color), life: 3.6 }); }));
    on('soul', play(({ list }) => { const o = { title: '魂潮', sub: '只能带走一只', pic: list.map((e) => pip(KIND_OF[e.id], 2)).join(''), color: '#fff08a' }; if (this.tide) this.note(o); else { this.tide = true; this.say({ key: 'soul', p: 2, ...o, life: 2.4 }); } })); // 每座岛头一回才挂横幅
    on('thief', play(({ e, stray }) => { const b = e.thief?.bead; this.say({ key: 'thief', p: 3, title: stray ? '来了个扛剑的' : '剑被捡走了', sub: !b ? '砍翻它，断剑还你' : stray ? '砍翻它，这颗归你' : b.lv < 3 ? '砍翻它，还你颗更大的' : '砍翻它，抢回来', pic: b ? pip(b.k, b.lv) : icon('o_thieves'), color: '#ff5a6e', life: 2.2 }); }));
    on('foe', play(({ foe }) => { G.time.slow(0.3, 0.7); this.dossier({ top: '冤家路窄', name: foe.name, sub: `扛着你上一把的${called(foe.bead)}`, pic: pip(foe.bead.k, foe.bead.lv), color: '#ff3b4e', life: 3.2, foe: true }); }));
    on('foeDown', play(({ foe }) => this.say({ key: 'foe', p: 4, title: `${foe.name}倒了`, sub: `${called(foe.bead)}还你`, pic: pip(foe.bead.k, foe.bead.lv), color: '#ffd21f', life: 2.4 })));
    on('elite', play((d) => this.note({ title: `小头目${d?.name ?? ''}`, sub: '砍到四成血就能串', pic: icon('oni'), color: '#c98bff' })));
    on('heat', play((n) => { if (n === 3) this.note({ title: '它们不耐烦了', sub: '再磨蹭只会更凶', pic: icon('oni'), color: '#ff5a6e' }); }));
    on('multikill', (n) => this.multi(n));
    on('bossWarn', (b) => this.warn(b));
    on('boss', (b) => { const o = ui.bossInfo(b); this.warnT = 0; setCls(this.r.warn, 'on', false); this.dossier({ top: o.title, name: o.name, sub: '', pic: '', color: css(b.o?.color, '#ff3b4e'), life: 2.6 }); });
    // 等它倒下再提示；延后期间可能进了终结斩，所以要再判断一次
    on('landmark', play((p) => ui.after(0.9, () => { if (G.game.state !== 'play') return; const left = G.world.landmarks.filter((q) => q.alive).length; this.note({ title: `${p.def.landmark}拿下`, sub: left > 0 ? `还剩 ${left} 座` : '全拆了，干净', pic: icon('grow'), color: '#8ef06a' }); }, true)));
    on('hurt', () => { const n = this.r.hurt; n.getAnimations?.().forEach((a) => a.cancel()); anim(n, [{ opacity: 1 }, { opacity: 0.75, offset: 0.3 }, { opacity: 0 }], 620, { fade: true, easing: 'ease-out' }); });
    on('state', ({ state }) => { if (['title', 'over', 'cross', 'win', 'dead', 'result'].includes(state)) this.clear(); });
  }
  clear() { for (const k of ['ban', 'multi', 'warn', 'card', 'mash', 'first']) setCls(this.r[k], 'on', false); this.banT = this.multiT = this.warnT = this.cardT = this.firstT = 0; this.cur = null; this.q.length = 0; for (const n of this.note1) n.el.remove(); this.note1.length = 0; this.mashOn = false; }
  /** 有大动作占着屏幕，小提示该让开 */
  get busy() { return this.banT > 0 || this.warnT > 0 || this.cardT > 0 || this.firstT > 0; }
  /** 重新触发带 .on 的 CSS 动画 */
  fire(n) { n.classList.remove('on'); void n.offsetWidth; n.classList.add('on'); (n._c ??= {}).on = true; }

  /** 上岛：先报岛名，再报天象 */
  landed(d) {
    this.clear(); this.tide = false; const foe = this.G.director.foe, o = d.omen;
    this.put({ key: 'isle', p: 5, title: d.name, sub: foe ? `${foe.name}在这儿等你` : d.sub ?? '', color: d.look?.accent ?? '#ffd21f', life: !this.G.save.data.seen.t_attack ? 1.2 : o ? 1.7 : 2.2, wide: true });
    if (o) this.q.push({ key: 'omen', p: 5, title: o.name, sub: o.desc, pic: icon(o.icon), color: css(o.color), life: 3.4, t: -9 });
  }
  has(key) { return this.cur?.key === key || this.q.some((x) => x.key === key); }
  /**
   * 说一条横幅：{ key 同一件事只更新, p 优先级 1～5, title, sub, pic 图标 HTML, tag 角标, color, life, wide 占满全宽的大款 }
   * 高的打断低的；同级或更低的排队，最多排两条，排久了作废
   */
  say(o) {
    const c = this.cur; if (this.warnT > 0) return;
    if (!this.busy || (c && (c.key === o.key || o.p > c.p) && this.cardT <= 0 && this.firstT <= 0)) return this.put(o);
    const i = this.q.findIndex((x) => x.key === o.key); if (i >= 0) this.q.splice(i, 1);
    this.q.push({ ...o, t: 0 }); this.q.sort((a, b) => b.p - a.p); this.q.length = Math.min(2, this.q.length);
  }
  put({ title = '', sub = '', pic = '', tag = '', color, life = 1.8, wide = false, ...o }) {
    const r = this.r; this.cur = o; setCls(r.ban, 'slim', !wide); setCls(r.ban, 'long', !wide && sub.length + title.length * 1.6 > 19);
    setText(r.bt, title); setText(r.bs, sub); r.bp.innerHTML = pic + (tag ? `<u>${esc(tag)}</u>` : ''); setVar(r.ban, '--bc', css(color)); setVar(r.ban, '--life', `${life}s`);
    this.fire(r.ban); this.banT = life; setCls(r.multi, 'on', false);
  }
  /** 对外接口。slim: 战斗中用的窄款，不挡视线 */
  banner({ slim = false, ...o } = {}) { this.say({ key: o.title, p: slim ? 2 : 4, wide: !slim, ...o }); }
  /** 右侧边注：不急的小事。最多两条，再来就顶掉最早的 */
  note({ title, sub = '', pic = icon('star'), color = '#ffd21f', life = 2.8 }) {
    const L = this.note1, el = h(`<div class="note" style="--c:${color}"><span class="np">${pic}</span><p><b>${esc(title)}</b>${sub ? `<em>${esc(sub)}</em>` : ''}</p></div>`);
    if (L.length >= 2) L.shift().el.remove(); L.push({ el, t: life }); this.r.notes.append(el);
  }
  toast(text, life = 0) { if (this.G.game.state === 'play') return this.note({ title: String(text), life: life || 2 }); const r = this.r; setText(r.tt, String(text)); this.fire(r.toast); this.toastT = life || 1.9; setCls(r.multi, 'on', false); }
  multi(n) {
    const m = MULTI[n]; if (!m || this.G.game.state !== 'play' || this.busy) return;
    const r = this.r; setText(r.mt, m[0]); setVar(r.multi, '--mc', m[1]); this.fire(r.multi); this.multiT = 1.1;
  }
  warn(b) { this.clear(); setText(this.r.wn, b?.name ?? ''); this.fire(this.r.warn); this.warnT = 2.5; }
  /** 名片：Boss 和仇人登场，从左边切进来 */
  dossier({ top, name, sub, pic, color, life, foe = false }) {
    const r = this.r; this.banT = 0; this.cur = null; setCls(r.ban, 'on', false); setText(r.cn, name); setText(r.ct, top); setText(r.cs, sub); r.cp.innerHTML = pic; setVar(r.card, '--bc', color); setVar(r.card, '--life', `${life}s`); setCls(r.card, 'foe', foe); this.fire(r.card); this.cardT = life;
  }
  /** 头一次合体：这个游戏的规则就这一条，值得停下来看一眼 */
  firstMerge(b) {
    const r = this.r, one = pip(b.k, b.lv - 1); this.banT = this.cardT = 0; this.cur = null; setCls(r.ban, 'on', false); setCls(r.card, 'on', false);
    r.fb.innerHTML = `${one.repeat(this.G.stats.fuse)}${pip(b.k, b.lv)}`; setText(r.fs, `${few(this.G)}只合成一只大的，${KINDS[b.k].title}更猛，剑窜一截`); setVar(r.first, '--kc', css(KINDS[b.k].color)); this.fire(r.first); this.firstT = 2.6; this.flash('#fff', 0.35); this.G.time.slow(0.22, 1.3);
  }
  cine(on) { setCls(this.r.bars, 'on', on); setCls(this.ui.root, 'cine', on); if (on) this.clear(); }
  flash(color = '#fff', sec = 0.2) { this.r.flash.style.background = css(color, '#fff'); anim(this.r.flash, [{ opacity: calm.matches ? 0.35 : 0.95 }, { opacity: 0 }], Math.max(60, sec * 1000), { fade: true, easing: 'ease-out' }); }

  /** 终结斩连打：每帧调用。len 为当前剑长，p 为剩余时间进度 0→1 */
  mash(on, len = 0, p = 0) {
    const r = this.r, G = this.G;
    if (on !== this.mashOn) {
      this.mashOn = on; setCls(r.mash, 'on', on); this.sayI = -1; this.mpunch = 0;
      if (on) { this.taps = G.input.taps; r.mkey.innerHTML = (MASH_KEY[G.input.mode] ?? MASH_KEY.mouse)(); this.fire(r.mash); }
    }
    if (!on) return;
    const n = G.input.taps - this.taps; this.taps = G.input.taps;
    if (n > 0) { this.mpunch = Math.min(1, this.mpunch + 0.45); anim(r.mkey, [{ transform: 'scale(.82) translateY(.5rem)' }, { transform: 'scale(1)' }], 140); this.tilt = Math.random() * 6 - 3; }
    const big = 1 + Math.min(0.62, Math.log10(Math.max(1, len / 6)) * 0.24), s = Math.round(big * (1 + this.mpunch * 0.22) * 200) / 200;
    if (s !== this.ms) { this.ms = s; r.mnum.style.transform = `scale(${s}) rotate(${((this.tilt ?? 0) * this.mpunch).toFixed(1)}deg)`; }
    setText(r.ml, fmtLen(len)); setScaleX(r.mp, 1 - p);
    let i = 0; while (i + 1 < SCALE.length && len >= SCALE[i + 1][0]) i++;
    if (i !== this.sayI) { this.sayI = i; setText(r.msay, SCALE[i][1]); anim(r.msay, [{ transform: 'scale(1.7) rotate(4deg)' }, { transform: 'scale(1) rotate(-3deg)' }], 260); }
  }

  /** 斜切转场：盖满屏幕 → 执行 fn → 掀开 */
  wipe(fn) {
    if (this.wiping) return; this.wiping = true;
    const r = this.r, q = calm.matches, ms = q ? 90 : 230;
    r.wipe.classList.add('on');
    const play = (from, to, easing) => [...r.wipe.children].forEach((n, i) => n.animate(q ? [{ opacity: from ? 0 : 1, transform: 'none' }, { opacity: from ? 1 : 0, transform: 'none' }] : [{ transform: `translateX(${from ? -130 : 0}%) skewX(-14deg)` }, { transform: `translateX(${to}%) skewX(-14deg)` }], { duration: ms, delay: q ? 0 : (from ? i : 1 - i) * 60, easing, fill: 'both' }));
    play(true, 0, 'cubic-bezier(.3,0,.2,1)');
    this.ui.after((ms + 80) / 1000, () => { try { fn(); } finally { play(false, 130, 'cubic-bezier(.6,0,.8,.4)'); this.ui.after((ms + 90) / 1000, () => { this.wiping = false; r.wipe.classList.remove('on'); }, true); } }, true);
  }

  update(dt) {
    const r = this.r, G = this.G, st = G.game.state, live = st === 'play';
    this.mpunch *= Math.exp(-9 * dt);
    if (this.banT > 0 && (this.banT -= dt) <= 0) { setCls(r.ban, 'on', false); this.cur = null; }
    if (this.toastT > 0 && (this.toastT -= dt) <= 0) setCls(r.toast, 'on', false);
    if (this.multiT > 0 && (this.multiT -= dt) <= 0) setCls(r.multi, 'on', false);
    if (this.warnT > 0 && (this.warnT -= dt) <= 0) setCls(r.warn, 'on', false);
    if (this.cardT > 0 && (this.cardT -= dt) <= 0) setCls(r.card, 'on', false);
    if (this.firstT > 0 && (this.firstT -= dt) <= 0) setCls(r.first, 'on', false);
    if (st !== 'pause') for (let i = this.q.length - 1; i >= 0; i--) if ((this.q[i].t += dt) > WAIT) this.q.splice(i, 1);
    if (live && this.q.length && !this.busy && !(G.director.boss?.openT > 0)) this.put(this.q.shift()); // 破绽条占着那块地方时先憋着
    for (let i = this.note1.length - 1; i >= 0; i--) { const n = this.note1[i]; if ((n.t -= dt) <= 0) { this.note1.splice(i, 1); const a = anim(n.el, [{ transform: 'none', opacity: 1 }, { transform: 'translateX(6rem)', opacity: 0 }], 200, { easing: 'ease-in', fade: true, fill: 'forwards' }); if (a) a.onfinish = () => n.el.remove(); else n.el.remove(); } }
    setCls(r.low, 'on', live && G.hero.hp <= 1 && G.hero.maxHp > 1);
    if (this.mashOn && st !== 'finisher') this.mash(false);
  }
}
