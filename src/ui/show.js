// 演出层：横幅、多重斩、Boss 名片、登场警告、终结斩连打、黑边、闪白、受伤红边、提示条、转场。
import { TIERS } from '../content/tiers.js';
import { fmtLen } from '../core/util.js';
import { icon } from './icons.js';
import { h, refs, setText, setCls, setVar, setScaleX, css, anim, calm } from './dom.js';

const MULTI = { 5: ['一刀五个', '#ffe14a'], 10: ['一刀十个', '#ff8a2b'], 20: ['一刀二十个', '#ff3f9a'] };
/** 终结斩剑长的参照物：[米, 说法] */
const SCALE = [[0, '举高点，再长点'], [12, '比房子高了'], [24, '比城墙高了'], [45, '塔尖都矮一头'], [90, '鸟开始绕路了'], [180, '捅进云里了'], [400, '山说它认输'], [900, '天被捅了个洞'], [2000, '月亮在往后躲'], [6000, '再长就出图了']];
const MASH_KEY = {
  mouse: () => `${icon('mouseL')}<span class="k">狂点左键</span>`,
  pad: () => '<kbd>A</kbd><kbd>RT</kbd><span class="k">狂按</span>',
  touch: () => `${icon('tap')}<span class="k">狂点屏幕</span>`,
};

export class Show {
  constructor(ui) {
    this.ui = ui; const G = this.G = ui.G;
    this.el = h(`<div class="show">
      <div class="hurtv" data-r="hurt"></div><div class="lowv" data-r="low"></div>
      <div class="multi" data-r="multi"><i></i><b class="k" data-r="mt"></b></div>
      <div class="ban" data-r="ban"><i class="strip"></i><i class="slash"></i><div class="btx"><b class="k" data-r="bt"></b><span class="k" data-r="bs"></span></div></div>
      <div class="warnb" data-r="warn"><i class="tape t"></i><i class="tape b"></i><div><b class="k">强敌来袭</b><span class="k" data-r="wn"></span></div></div>
      <div class="card" data-r="card"><i></i><span class="k" data-r="ct"></span><b class="k" data-r="cn"></b></div>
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
    this.banT = this.toastT = this.multiT = this.warnT = this.cardT = 0; this.taps = 0; this.mpunch = 0;
    const on = (t, f) => G.bus.on(t, f);
    on('tier', ({ tier, first, down }) => { if (first && !down && G.game.state === 'play') { const t = TIERS[tier]; this.banner({ title: t.name, sub: tier === TIERS.length - 1 ? '万物皆可斩' : `可斩${t.cut}`, color: t.trail2, life: 1.3, slim: true }); } });
    on('multikill', (n) => this.multi(n));
    on('elite', (d) => this.banner({ title: `精英${d?.name ?? ''}`, sub: '个头大，掉得也多', color: '#c03bff', life: 1.3, slim: true }));
    on('bossWarn', (b) => this.warn(b));
    on('boss', (b) => this.card(b));
    // 等它倒下再提示；延后期间可能进了终结斩，所以要再判断一次
    const inPlay = () => G.game.state === 'play';
    on('landmark', (p) => { if (inPlay()) ui.after(0.9, () => { if (!inPlay()) return; const left = G.world.landmarks.filter((q) => q.alive).length; ui.toast(left > 0 ? `${p.def.landmark}拿下，还剩 ${left} 座` : `${p.def.landmark}全拆了，干净`); }, true); });
    on('hurt', () => { const n = this.r.hurt; n.getAnimations?.().forEach((a) => a.cancel()); anim(n, [{ opacity: 1 }, { opacity: 0.75, offset: 0.3 }, { opacity: 0 }], 620, { fade: true, easing: 'ease-out' }); });
    on('stageStart', (d) => { this.clear(); this.banner({ title: d.name, sub: d.sub ?? '', color: d.look?.accent ?? '#ffd21f', life: 2.2 }); });
    on('state', ({ state }) => { if (state === 'title' || state === 'over') this.clear(); if (state === 'levelup') { this.toastT = 0; setCls(this.r.toast, 'on', false); } });
  }
  clear() { for (const k of ['ban', 'multi', 'warn', 'card', 'mash']) setCls(this.r[k], 'on', false); this.banT = this.multiT = this.warnT = this.cardT = 0; this.mashOn = false; }
  /** 有大动作占着屏幕，小提示该让开 */
  get busy() { return this.banT > 0 || this.warnT > 0 || this.cardT > 0; }
  /** 重新触发带 .on 的 CSS 动画 */
  fire(n) { n.classList.remove('on'); void n.offsetWidth; n.classList.add('on'); (n._c ??= {}).on = true; }

  /** slim: 战斗中用的窄款，不挡视线 */
  banner({ title = '', sub = '', color, life = 1.8, slim = false } = {}) {
    const r = this.r; if (this.warnT > 0 || (slim && this.cardT > 0)) return; setCls(r.ban, 'slim', slim);
    setText(r.bt, title); setText(r.bs, sub); setVar(r.ban, '--bc', css(color)); setVar(r.ban, '--life', `${life}s`);
    this.fire(r.ban); this.banT = life; setCls(r.multi, 'on', false);
  }
  toast(text) { const r = this.r; setText(r.tt, String(text)); this.fire(r.toast); this.toastT = 1.9; setCls(r.multi, 'on', false); }
  multi(n) {
    const m = MULTI[n]; if (!m || this.G.game.state !== 'play' || this.banT > 0 || this.toastT > 0) return;
    const r = this.r; setText(r.mt, m[0]); setVar(r.multi, '--mc', m[1]); this.fire(r.multi); this.multiT = 1.1;
  }
  warn(b) { this.banT = 0; setCls(this.r.ban, 'on', false); setText(this.r.wn, b?.name ?? ''); this.fire(this.r.warn); this.warnT = 2.5; }
  card(b) { const r = this.r, info = this.ui.bossInfo(b); this.warnT = 0; setCls(r.warn, 'on', false); setText(r.cn, info.name); setText(r.ct, info.title); setVar(r.card, '--bc', css(b.o?.color, '#ff3b4e')); this.fire(r.card); this.cardT = 2.6; }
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
    this.ui.after((ms + 80) / 1000, () => { fn(); play(false, 130, 'cubic-bezier(.6,0,.8,.4)'); this.ui.after((ms + 90) / 1000, () => { this.wiping = false; r.wipe.classList.remove('on'); }, true); }, true);
  }

  update(dt) {
    const r = this.r, G = this.G, st = G.game.state;
    this.mpunch *= Math.exp(-9 * dt);
    if (this.banT > 0 && (this.banT -= dt) <= 0) setCls(r.ban, 'on', false);
    if (this.toastT > 0 && (this.toastT -= dt) <= 0) setCls(r.toast, 'on', false);
    if (this.multiT > 0 && (this.multiT -= dt) <= 0) setCls(r.multi, 'on', false);
    if (this.warnT > 0 && (this.warnT -= dt) <= 0) setCls(r.warn, 'on', false);
    if (this.cardT > 0 && (this.cardT -= dt) <= 0) setCls(r.card, 'on', false);
    setCls(r.low, 'on', st === 'play' && G.hero.hp <= 1 && G.hero.maxHp > 1);
    if (this.mashOn && st !== 'finisher') this.mash(false);
  }
}
