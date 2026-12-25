// 局内界面。打的时候只有五样：左上的心、顶上几个小点（第几段）、右上暂停、底下一把剑（多长、三刀各住着谁、轮到谁）、触屏右下一个"闪"。
// 停住划线时，底下那把剑摊开成三张牌，当场演"穿完以后的样子"，见 pickview.js。
import { TIERS } from '../content/tiers.js';
import { KINDS } from '../content/kinds.js';
import { BOSSES } from '../content/bosses/index.js';
import { RANK, shape } from '../play/stack.js';
import { clamp, damp, fmtLen } from '../core/util.js';
import { icon } from './icons.js';
import { h, refs, setText, setCls, setVar, setScaleX, css, anim, POP, SHAKE } from './dom.js';

/** 按键提示随输入设备切换 */
export const KEYS = { mouse: { attack: '左键', dash: '空格' }, pad: { attack: 'RT', dash: 'A' }, touch: { attack: '', dash: '' } }; // mouse 那行在玩家改过键位后由 bindKeys 重写
const bindKeys = (input) => { for (const id in KEYS.mouse) KEYS.mouse[id] = input.label(id); };
/** 单独一个键的画法：鼠标左键画鼠标，其余画键帽 */
export const cap = (name) => (name === '左键' ? icon('mouseL') : `<kbd>${name}</kbd>`);
/** 蹲在剑上的那几只，从大到小：小的是小圆珠，大的、巨的一圈比一圈大，王戴着冠。挤不下时后一颗压着前一颗 */
export const beads = (k, n) => shape(n).map((r) => `<i class="bd r${r}" data-r="${r}"><b>${icon(KINDS[k].icon)}</b>${r === 3 ? icon('crown', 'cr') : r ? `<u class="k">${RANK[r]}</u>` : ''}</i>`).join('');
export const kc = (k) => `--kc:${css(KINDS[k].color)};--kl:${css(KINDS[k].light)};--kd:${css(KINDS[k].dark)}`;

export class Hud {
  constructor(ui) {
    this.ui = ui; const G = this.G = ui.G;
    this.el = h(`<div class="hud off">
      <div class="hearts" data-r="hearts"></div>
      <div class="top"><div class="steps" data-r="steps"></div><div class="boss" data-r="boss"><b class="k" data-r="bname"></b><div class="bbar"><i class="lag" data-r="blag"></i><i class="hp" data-r="bhp"></i><u data-r="bcut"></u></div></div></div>
      <button class="pz" data-r="pause" aria-label="暂停">${icon('pause')}</button>
      <div class="blade" data-r="blade"><i class="hilt"></i><div class="len" data-r="lenbox"><b class="k" data-r="len">2.6</b><span class="k">米</span></div><div class="seats" data-r="seats">${'<span class="seat"></span>'.repeat(3)}</div><i class="tip"></i></div>
      <button class="dash" data-r="dash" tabindex="-1" aria-label="闪"><i class="cd" data-r="cd"></i><b class="k">闪</b></button>
      <div class="stick" data-r="stick"><i data-r="knob"></i></div>
    </div>`);
    const r = this.r = refs(this.el); ui.root.append(this.el); this.seatEl = [...r.seats.children]; this.hearts = []; this.hpShown = -1; this.lag = 1; this.was = 0;
    r.pause.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); G.audio.play('click'); G.game.pause(); });
    r.dash.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); G.input.press('dash'); anim(r.dash, [{ transform: 'scale(.88)' }, { transform: 'scale(1)' }], 160); });
    const on = (t, f) => G.bus.on(t, f);
    on('stageStart', (d) => this.reset(d)); on('hurt', (e) => this.onHurt(e)); on('heal', () => anim(r.hearts, POP, 300));
    on('swing', (w) => { this.seatEl.forEach((n, i) => setCls(n, 'go', i === w.i)); if (G.crew.seats[w.i]) anim(this.seatEl[w.i], [{ transform: 'translateY(-.5rem) scale(1.18)' }, { transform: 'none' }], 260); });
    on('swingEnd', () => this.seatEl.forEach((n) => setCls(n, 'go', false)));
    on('segEnd', () => anim(r.steps, POP, 300)); on('tier', (e) => this.tier(e.tier)); on('stick', (s) => this.onStick(s));
    on('keys', () => bindKeys(G.input)); bindKeys(G.input);
  }
  reset(def) {
    const r = this.r; this.def = def; this.hpShown = -1; this.lag = 1; this.bossRef = null; this.seatQ = null; this.lenQ = null; this.stepQ = null; this.tier(this.G.sword.tier);
    r.steps.innerHTML = def.segs.map(() => '<i><u></u></i>').join('') + `<em>${icon('crown')}</em>`; this.steps = [...r.steps.querySelectorAll('u')];
  }
  tier(i) { const t = TIERS[i], s = this.el; setVar(s, '--te', css(t.edge)); setVar(s, '--tf', css(t.face)); setVar(s, '--td', css(t.dark)); }
  onHurt({ lost }) { anim(this.r.hearts, SHAKE, 320, { easing: 'linear' }); if (lost > 0.05) anim(this.r.blade, SHAKE, 360, { easing: 'linear' }); }
  onStick(s) { const r = this.r, on = s.id !== null; setCls(r.stick, 'on', on); r.stick.style.transform = on ? `translate(${s.ox}px,${s.oy}px)` : ''; r.knob.style.transform = `translate(${s.x * 40}px,${s.y * 40}px)`; }
  drawHearts(hp, max) {
    if (this.hearts.length !== max) { this.r.hearts.innerHTML = Array.from({ length: max }, () => `<span>${icon('heart')}</span>`).join(''); this.hearts = [...this.r.hearts.children]; this.hpShown = -1; }
    this.hearts.forEach((n, i) => { const full = i < hp, was = i < this.hpShown; setCls(n, 'gone', !full); if (this.hpShown < 0 || full === was) return; if (full) anim(n, POP, 350); else { const f = h(`<i>${icon('heart')}</i>`); n.append(f); const a = anim(f, [{ transform: 'scale(1.7)', opacity: 1 }, { transform: 'translateY(1rem) scale(1.3) rotate(14deg)', opacity: 1, offset: 0.35 }, { transform: 'translateY(6rem) scale(.8) rotate(40deg)', opacity: 0 }], 800, { easing: 'ease-in', fade: true }); if (a) a.onfinish = () => f.remove(); else f.remove(); } }); this.hpShown = hp; // 掉的那颗心当场砸下去
  }
  /** 头一回玩、手还没放上来：摇杆自己来回推着，直到他推了为止 */
  beckon() { const G = this.G, on = G.game.idle && G.input.stick.id === null, r = this.r; setCls(r.stick, 'call', on); if (on) r.knob.style.transform = `translate(${(Math.sin(G.time.real * 3.2) * 34).toFixed(1)}px,0)`; else if (this.called) r.knob.style.transform = ''; this.called = on; }
  update(dt) {
    this.beckon(); const G = this.G, r = this.r, h = G.hero, D = G.director, sw = G.sword; if (!G.run || !this.def) return;
    if (h.hp !== this.hpShown || h.maxHp !== this.hearts.length) this.drawHearts(h.hp, h.maxHp);
    const boss = D.boss && D.boss.alive && !D.boss.dying ? D.boss : null, late = D.stage >= this.def.segs.length; setCls(r.boss, 'on', !!boss); setCls(r.steps, 'on', !boss);
    if (boss) {
      if (this.bossRef !== boss) { this.bossRef = boss; this.lag = 1; setText(r.bname, BOSSES[boss.id]?.name ?? boss.name); r.bcut.innerHTML = Array.from({ length: this.def.picks }, (_, i) => `<i style="left:${(1 - (i + 1) / (this.def.picks + 1)) * 100}%"></i>`).join(''); }
      this.lag = damp(this.lag, boss.frac, 5, dt); setScaleX(r.bhp, boss.frac); setScaleX(r.blag, Math.max(boss.frac, this.lag));
    } else {
      const segs = this.def.segs; let k = D.killed; segs.forEach((n, i) => { const f = late || i < D.seg ? 1 : i === D.seg ? clamp(k / n, 0, 1) : 0; k -= n; setScaleX(this.steps[i], f); }); setCls(r.steps, 'king', late);
    }
    const L = fmtLen(sw.finale ? sw.shown : sw.len); if (L !== this.lenQ) { const n = sw.len; if (this.lenQ && n - this.was > 0.12) anim(r.lenbox, [{ transform: 'scale(1.3)' }, { transform: 'scale(1)' }], 260); else if (n < this.was - 0.05) { setCls(r.lenbox, 'cut', true); this.cutT = 0.6; } this.was = n; this.lenQ = L; setText(r.len, L); }
    if (this.cutT > 0 && (this.cutT -= dt) <= 0) setCls(r.lenbox, 'cut', false);
    this.drawSeats(G.crew.seats); const cd = h.dash ? 1 : clamp(h.dashCd / G.stats.dashCd, 0, 1), ready = cd <= 0; r.cd.style.transform = `scaleY(${cd.toFixed(2)})`; if (ready !== this.dashOk) { this.dashOk = ready; setCls(r.dash, 'wait', !ready); }
  }
  /** 三个座位就是三连挥的三刀。空着的是干净的白光 */
  drawSeats(S) {
    const q = S.map((s) => (s ? s.k + s.n : '-')).join() + this.G.stats.rule.seats; if (q === this.seatQ) return; this.seatQ = q;
    this.seatEl.forEach((n, i) => { const s = S[i]; n.className = `seat${s ? '' : ' none'}${i === 1 && this.G.stats.rule.seats < 3 ? ' lock' : ''}`; n._c = {}; n.style.cssText = s ? kc(s.k) : ''; n.innerHTML = s ? beads(s.k, s.n) : ''; });
  }
}
