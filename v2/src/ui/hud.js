// 局内 HUD。战斗中一眼要读懂四件事：剑上有什么、还差哪只就合体、剑尖下一下串到谁、现在最要紧的是什么。
//   底部是一把横放的小剑：怪从剑柄排到剑尖，剑尖随剑长往下一个孔爬，爬到了就多开一个孔
//   顶部两行赛跑：金格是讨伐分（攒满出 Boss），红格是凶度（待得越久越凶）
import { TIERS, tierOf } from '../content/tiers.js';
import { KINDS, RANK } from '../content/kinds.js';
import { BOSSES } from '../content/bosses/index.js';
import { clamp, clamp01, damp, fmtLen } from '../core/util.js';
import { MAX_SLOTS } from '../play/beads.js';
import { icon } from './icons.js';
import { h, refs, setText, setCls, setVar, setScaleX, setScaleY, css, anim, POP, SHAKE } from './dom.js';

/** 连击评语：[起始连击, 评语, 颜色] */
const PRAISE = [[10, '不错', '#ffffff'], [25, '漂亮', '#ffe14a'], [50, '割草机', '#ffb02e'], [90, '人形风车', '#ff7a2b'], [140, '停不下来', '#ff4a4a'], [220, '草都怕你', '#ff3f9a'], [320, '剑都烫手', '#d44bff'], [500, '你先歇会儿', '#7af6ff']];
/** 按键提示随输入设备切换 */
export const KEYS = {
  mouse: { attack: '左键', thrust: 'F', throw: 'E', dash: '空格', ult: 'Q' }, // 玩家改过键位后由 bindKeys 重写
  pad: { attack: 'RT', thrust: 'LT', throw: 'B', dash: 'A', ult: 'Y' },
  touch: { attack: '', thrust: '', throw: '', dash: '', ult: '' },
};
const MOUSE_IC = { 左键: 'mouseL', 右键: 'mouseR' };
/** 键位改过就重写上面的 KEYS.mouse */
const bindKeys = (input) => { for (const id in KEYS.mouse) KEYS.mouse[id] = input.label(id); };
/** 单独一个键的画法：鼠标左右键画鼠标，其余画键帽 */
export const cap = (name) => (MOUSE_IC[name] ? icon(MOUSE_IC[name]) : `<kbd>${name}</kbd>`);
/** 句子里提到某个键时的写法：触屏画按钮上的图标，鼠标左右键画鼠标 */
export const keyTag = (mode, id) => (mode === 'touch' ? `<span class="tk ${id}">${icon(SK_ICON[id])}</span>` : cap((KEYS[mode] ?? KEYS.mouse)[id]));
const SK_ICON = { attack: 'sword', thrust: 'thrust', throw: 'toss', dash: 'dash', ult: 'aura' };
const HOLD = new Set(['attack', 'thrust', 'throw']); // 按住持续生效的键
const HEATS = 6, POOL = 4;  // 凶度格数；同时最多标几对"差一只"
const TIP = 1.5;            // 剑尖比最后一个孔多伸出去多少（rem）
const same = (a, b) => a && b && a.k === b.k && a.lv === b.lv;

export class Hud {
  constructor(ui) {
    this.ui = ui; const G = this.G = ui.G;
    this.el = h(`<div class="hud off">
      <div class="tl">
        <div class="hearts" data-r="hearts"></div>
        <div class="signs" data-r="signs"></div>
        <div class="links" data-r="links"></div>
      </div>
      <div class="tc">
        <div class="quest" data-r="quest">
          <div class="goal" data-r="goal"><span class="ql k">讨伐</span><div class="gcells" data-r="gcells"></div><span class="gend" data-r="gend">${icon('crown')}</span><b class="gnum k" data-r="gnum"></b><b class="gadd k" data-r="gadd"></b></div>
          <div class="rage" data-r="rage"><span class="ql k">凶度</span><div class="hcells" data-r="hcells">${'<i><u></u></i>'.repeat(HEATS)}</div><span class="hface" data-r="hface">${icon('oni')}</span><b class="hnum k" data-r="hnum"></b></div>
        </div>
        <div class="boss" data-r="boss"><div class="bname"><b class="k" data-r="bname"></b><span class="k" data-r="btitle"></span></div><div class="bbar"><i class="lag" data-r="blag"></i><i class="hp" data-r="bhp"></i></div><div class="bopen" data-r="bopen"><i data-r="bot"></i><b class="k">破绽</b><span data-r="bokey"></span></div></div>
      </div>
      <div class="tr"><div class="trip" data-r="trip">${'<i></i>'.repeat(5)}</div><div class="cnt coin">${icon('coin')}<b class="k" data-r="coin">0</b></div><button class="pz" data-r="pause" aria-label="暂停">${icon('pause')}</button></div>
      <div class="combo" data-r="combo"><div class="cin" data-r="cin"><b class="k" data-r="cn">0</b><span class="k">连击</span></div><div class="ctime"><i data-r="ct"></i></div><em class="k" data-r="praise"></em></div>
      <div class="sbar" data-r="sbar"><div class="sjolt" data-r="jolt">
        <div class="track" data-r="track">
          <div class="groove"></div>
          <div class="blade"><div class="bl" data-r="blade"><i class="b1"></i><i class="b2"></i><i class="b3"></i><i class="shine" data-r="shine"></i></div></div>
          <div class="beads" data-r="beads"><div class="holes" data-r="holes">${'<i class="hole"><u></u></i>'.repeat(MAX_SLOTS)}</div><span class="bd ghost" data-r="ghost"><span class="bead l1"></span></span><i class="boom" data-r="boom"></i></div>
          <div class="tags" data-r="tags">${'<span class="tag pair"><b></b></span>'.repeat(POOL)}<span class="tag full" data-r="full"></span><span class="tag next" data-r="flag">${icon('ring')}<b data-r="fnum"></b></span></div>
        </div>
        <svg class="hilt" viewBox="-4 -4 88 78" aria-hidden="true"><g stroke="#1d1238" stroke-width="6" stroke-linejoin="round"><path d="M14 26H58V44H14Z" fill="#a8562e"/><path d="M27 26V44M41 26V44" stroke-width="4"/><circle cx="10" cy="35" r="10" fill="#ff3b4e"/><path d="M56 4C68 2 76 8 76 16V54C76 62 68 68 56 66Z" fill="#ffc21f"/><circle cx="66" cy="35" r="6" fill="#fff" stroke-width="4"/></g></svg></div>
        <div class="len" data-r="lenbox"><div class="lnum" data-r="lnum"><b class="k" data-r="len">2.6</b><span class="k">米</span></div><em class="tname" data-r="tname"></em></div>
        <div class="lost k" data-r="lost"></div>
      </div>
      <div class="skills" data-r="skills">
        ${this.skill('attack', '斩')}${this.skill('thrust', '串')}${this.skill('throw', '甩')}${this.skill('dash', '闪')}${this.skill('ult', '万丈')}
      </div>
      <div class="stick" data-r="stick"><i data-r="knob"></i></div>
    </div>`);
    this.r = refs(this.el); const r = this.r;
    ui.root.append(this.el);
    this.hearts = []; this.nodes = new Map(); this.seat = []; this.gone = new Map(); this.pairs = [];
    this.holes = [...r.holes.children]; this.tagEl = [...r.tags.querySelectorAll('.pair')]; this.heatEl = [...r.hcells.children].map((n) => n.firstChild); this.tripEl = [...r.trip.children];
    this.hpShown = -1; this.bossLag = 1; this.lenLast = 0; this.pulse = 0; this.jit = 0; this.popT = 0; this.coinN = 0; this.cell = 4;
    this.bindButtons(); addEventListener('resize', () => { this.stale = true; });
    const on = (t, f) => G.bus.on(t, f);
    on('stageStart', (d) => this.reset(d));
    on('hurt', (e) => this.onHurt(e)); on('heal', () => anim(r.hearts, POP, 300));
    on('combo', (n) => this.onCombo(n)); on('comboEnd', () => { setCls(r.combo, 'on', false); this.praiseI = -1; });
    // 剑上的变化由 drawBeads 比对出来，这里只记下"因为什么"，好挑对动法
    on('merge', (e) => { this.fused = e.bead; }); on('beadback', (e) => { this.regained = e.bead; });
    on('beadlost', (e) => { if (e.bead) this.gone.set(e.bead, 'lost'); }); on('throw', (e) => { this.gone.set(e.bead, 'toss'); });
    on('beadfull', () => { anim(r.jolt, SHAKE, 320, { easing: 'linear' }); anim(r.full, [{ scale: 1.7 }, { scale: 1 }], 320); anim(this.sk.throw.el, POP, 320); });
    on('link', (e) => { this.linkNew = e.link.id; }); on('fire', (e) => this.onFire(e));
    on('goal', (e) => this.onGoal(e)); on('heat', (n) => this.onHeat(n));
    on('tier', (e) => this.onTier(e));
    on('coin', () => { if (this.popT <= 0) { this.popT = 0.09; anim(r.coin, POP, 180); } });
    on('ultReady', () => anim(this.sk.ult.el, [{ transform: 'scale(2.2)', opacity: 0.2 }, { transform: 'scale(1)', opacity: 1 }], 380));
    on('bossOpen', ({ sec }) => { this.openMax = sec; anim(r.bopen, [{ transform: 'scale(2)' }, { transform: 'scale(1)' }], 300); });
    on('inputmode', () => this.keys()); on('keys', () => this.keys()); on('stick', (s) => this.onStick(s));
    this.keys();
  }

  skill(id, name) { return `<button class="sk ${id}" data-sk="${id}" tabindex="-1" aria-label="${name}"><span class="face"><i class="fill"></i>${icon(SK_ICON[id])}<i class="cd"></i></span><span class="nm k">${name}</span><span class="key"></span><span class="num k"></span></button>`; }

  bindButtons() {
    const G = this.G, I = G.input; this.sk = {};
    this.r.pause.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); G.audio.play('click'); G.game.pause(); });
    for (const el of this.el.querySelectorAll('.sk')) {
      const id = el.dataset.sk, hold = HOLD.has(id), s = this.sk[id] = { el, cd: el.querySelector('.cd'), fill: el.querySelector('.fill'), key: el.querySelector('.key'), num: el.querySelector('.num'), ready: true }; let px = 0, py = 0, pid = null;
      // 按下即响应；不冒泡，免得被当成摇杆。斩、串、甩按住再拖就是瞄准
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        try { el.setPointerCapture(e.pointerId); } catch { /* 指针已失效 */ }
        px = e.clientX; py = e.clientY; pid = e.pointerId; setCls(el, 'dn', true);
        if (hold) I.hold(id, true); if (id !== 'attack') I.press(id);
      });
      if (hold) el.addEventListener('pointermove', (e) => { if (e.pointerId === pid) I.steer(e.clientX - px, e.clientY - py); });
      const up = () => { if (pid === null) return; pid = null; setCls(el, 'dn', false); if (hold) { I.hold(id, false); I.steer(null); } };
      for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, up);
    }
  }

  // ———————————— 开局与重建 ————————————
  reset(def) {
    const G = this.G, r = this.r; this.def = def; this.hpShown = -1; this.bossLag = 1; this.lenLast = G.sword.len; this.pulse = this.jit = 0; this.tier = -1; this.praiseI = -1; this.bossRef = null; this.stale = true;
    setCls(r.combo, 'on', false); setCls(r.boss, 'on', false);
    // 剑上那几颗换岛后还是原来的对象，留着节点就行；开新局的才是新的
    this.gone.clear(); this.fused = this.regained = null; this.linkQ = null;
    this.goalN = 0; r.gcells.innerHTML = '<i><u></u></i>'.repeat(def.goal); this.goalEl = [...r.gcells.children].map((n) => n.firstChild); setText(r.gnum, `0/${def.goal}`);
    this.heatN = -1; this.onHeat(0);
    const o = def.omen, p = G.run.press; r.signs.innerHTML = (o ? `<span class="sign" style="--c:${css(o.color)}">${icon(o.icon)}<b>${o.name}</b></span>` : '') + (p ? `<span class="sign press"><b>剑压 ${p}</b></span>` : '');
    this.tripEl.forEach((n, i) => { n.className = i < def.depth ? 'past' : i === def.depth ? 'now' : ''; });
  }
  keys() {
    bindKeys(this.G.input); const m = this.G.input.mode, k = KEYS[m] ?? KEYS.mouse; for (const id in this.sk) setText(this.sk[id].key, k[id]);
    this.r.bokey.innerHTML = keyTag(m, 'thrust') + '扯一块'; this.fullQ = null;
  }
  onGoal({ now, max, add }) {
    const r = this.r; setText(r.gnum, `${now}/${max}`); setText(r.gadd, `+${add}`);
    for (let i = this.goalN; i < now; i++) { const n = this.goalEl[i]; if (n) { setCls(n, 'on', true); anim(n, [{ transform: 'scale(1,2.6)' }, { transform: 'scale(1)' }], 380, { delay: (i - this.goalN) * 55, fill: 'backwards' }); } }
    this.goalN = now; anim(r.gend, POP, 300); anim(r.gadd, [{ transform: 'translateY(.6rem) scale(.4)', opacity: 1 }, { transform: 'translateY(0) scale(1.25)', opacity: 1, offset: 0.25 }, { transform: 'translateY(0) scale(1)', opacity: 1, offset: 0.7 }, { transform: 'translateY(-1rem)', opacity: 0 }], 1100, { fade: true, easing: 'ease-out' });
  }
  /** 凶度：待得越久格子越红，头像也跟着急 */
  onHeat(n) {
    if (n === this.heatN) return; this.heatN = n; const r = this.r;
    this.heatEl.forEach((el, i) => setScaleX(el, i < n ? 1 : 0)); setText(r.hnum, n > HEATS ? `×${n}` : ''); r.hface.style.scale = String(0.8 + Math.min(n, HEATS) * 0.07); setCls(r.hface, 'mad', n >= 4);
    if (n) { anim(r.hface, [{ transform: 'scale(2.1) rotate(-14deg)' }, { transform: 'scale(1) rotate(0)' }], 520); anim(r.hcells, SHAKE, 340, { easing: 'linear' }); }
  }

  // ———————————— 剑上的怪 ————————————
  /** 量一格有多宽：剑身可用的长度除以孔数。只在孔数或窗口变了时量 */
  fit(n) {
    const r = this.r, W = this.W = r.track.clientWidth / this.ui.u; this.stale = false; this.cell = clamp((W - TIP - 0.4) / (n + 0.95), 1.6, 4.3);
    r.beads.style.fontSize = `${(clamp(this.cell / 3.5, 0.46, 1.08)).toFixed(3)}rem`; this.barQ = null;
    if (this.n !== undefined && n > this.n) for (let i = this.n; i < n; i++) { anim(this.holes[i], [{ scale: 0 }, { scale: 2.6, offset: 0.45 }, { scale: 1 }], 620); this.burst(i, '#ffe14a'); }
    this.n = n; this.holes.forEach((e, i) => { setCls(e, 'off', i >= n); e.style.left = `${this.at(i)}rem`; });
    for (const [b, el] of this.nodes) { const i = this.seat.indexOf(b); if (i >= 0) el.style.transform = `translateX(${this.at(i)}rem)`; }
    this.seatPairs(); this.fullQ = null;
  }
  /** 第 i 格的中心（rem） */
  at(i) { return +((i + 0.5) * this.cell).toFixed(2); }
  /** 剑身上炸一朵星。带 scale / rotate 动画的都用 left 定位：用 transform 的话位移会跟着一起放大，满屏乱飞 */
  burst(i, color) { const b = this.r.boom; b.style.left = `${this.at(i)}rem`; b.style.setProperty('--c', color); anim(b, [{ scale: 0.2, opacity: 1, rotate: '0deg' }, { scale: 1.5, opacity: 1, rotate: '20deg', offset: 0.5 }, { scale: 1.8, opacity: 0, rotate: '30deg' }], 460, { easing: 'ease-out' }); }

  /** 每颗怪一个节点：位置变了就滑过去，来和走各有各的动法 */
  drawBeads() {
    const G = this.G, B = G.beads, L = B.list, S = this.seat, m = B.merging, n = Math.min(MAX_SLOTS, Math.max(B.slots, L.length));
    if (this.stale || n !== this.n) this.fit(n);
    let q = L.length === S.length && m === this.mg; for (let i = 0; q && i < L.length; i++) q = L[i] === S[i]; if (q) return;
    this.mg = m; const old = S.length; S.length = 0; for (const b of L) S.push(b);
    for (const [b, el] of this.nodes) if (!S.includes(b)) { this.nodes.delete(b); this.leave(b, el); }
    let came = false;
    S.forEach((b, i) => {
      const x = this.at(m && i >= m.i && i < m.i + G.stats.fuse ? m.i + 1 : i), to = `translateX(${x}rem)`; let el = this.nodes.get(b);
      if (!el) { const K = KINDS[b.k]; el = h(`<span class="bd" style="transform:${to}"><span class="bead l${b.lv}" style="--kc:${css(K.color)};--kd:${css(K.dark)}">${icon(K.icon)}${b.lv > 1 ? `<b class="k">${RANK[b.lv]}</b>` : ''}</span></span>`); this.nodes.set(b, el); this.r.beads.append(el); this.arrive(b, el.firstChild, i); came = true; } else el.style.transform = to;
      setCls(el, 'sq', !!m && i >= m.i && i < m.i + G.stats.fuse);
    });
    if (came && old) anim(this.r.jolt, [{ transform: 'translateX(-.5rem)' }, { transform: 'translateX(0)' }], 220);
    // 差一只就合体的，成对标出来
    const P = this.pairs; P.length = 0; if (!m) for (let i = 0; i + 1 < S.length; i++) if (same(S[i], S[i + 1]) && !same(S[i], S[i - 1]) && !same(S[i], S[i + 2]) && S[i].lv < G.stats.topLv) P.push(i);
    S.forEach((b, i) => setCls(this.nodes.get(b), 'twin', P.includes(i) || P.includes(i - 1)));
    this.seatPairs();
  }
  seatPairs() { this.tagEl.forEach((t, j) => { const i = this.pairs[j]; setCls(t, 'on', i !== undefined); if (i !== undefined) { t.style.left = `${this.at(i) + this.cell / 2}rem`; t.style.setProperty('--w', `${this.cell * 1.7}rem`); } }); }
  arrive(b, el, i) {
    const c = css(KINDS[b.k].color);
    if (b === this.fused) { this.fused = null; this.burst(i, c); anim(el, [{ transform: 'scale(.2)' }, { transform: `scale(${1.5 + b.lv * 0.25})`, offset: 0.4 }, { transform: 'scale(1)' }], 460 + b.lv * 60, { easing: 'ease-out' }); this.gleam(); return; }
    const back = b === this.regained; if (back) { this.regained = null; this.burst(i, '#9ff0ff'); this.gleam(); }
    anim(el, [{ transform: `translate(${back ? 9 : 5}rem,${back ? -2 : -5}rem) scale(.5) rotate(50deg)`, opacity: 0.4 }, { transform: 'translate(-.5rem,0) scale(1.3) rotate(-8deg)', opacity: 1, offset: 0.55 }, { transform: 'none' }], back ? 460 : 320, { easing: 'cubic-bezier(.3,0,.3,1)' });
  }
  leave(b, el) {
    const why = this.gone.get(b); this.gone.delete(b); setCls(el, 'twin', false); setCls(el, 'out', true); let a;
    if (why === 'lost') { anim(this.holes[Math.min(this.seat.length, MAX_SLOTS - 1)], [{ scale: 2.2 }, { scale: 1 }], 500); a = anim(el.firstChild, [{ transform: 'none' }, { transform: 'translate(3.5rem,-3.4rem) rotate(150deg)', offset: 0.35 }, { transform: 'translate(7rem,7rem) rotate(420deg)' }], 720, { easing: 'ease-in', fill: 'forwards' }); }
    else if (why === 'toss') a = anim(el.firstChild, [{ transform: 'none' }, { transform: 'translate(9rem,-9rem) scale(1.5) rotate(200deg)', opacity: 0 }], 340, { easing: 'ease-in', fill: 'forwards' });
    else a = anim(el.firstChild, [{ transform: 'scale(1.15)' }, { transform: 'scale(.3)', opacity: 0 }], 130, { easing: 'ease-in', fill: 'forwards' }); // 合体时原来那三颗缩进新的里
    if (a) a.onfinish = () => el.remove(); else el.remove();
  }
  gleam() { anim(this.r.shine, [{ transform: 'translateX(-100%)', opacity: 1 }, { transform: 'translateX(0)', opacity: 1 }], 300, { easing: 'ease-out' }); }

  /** "满了"的牌子靠剑尖放，不压"差一只"；两头都挤不下就不挂，剑身变色已经说了 */
  seatFull(n) {
    const w = this.r.full.offsetWidth / this.ui.u + 0.4, max = this.W + 0.6 - w, gap = (this.ui.portrait ? 2.9 : 3.5) + w / 2, hit = (x) => this.pairs.some((i) => Math.abs(this.at(i) + this.cell / 2 - x - w / 2) < gap - 0.05);
    const c = [Math.min(n * this.cell - 0.3, max), ...this.pairs.flatMap((i) => [this.at(i) + this.cell / 2 + gap - w / 2, this.at(i) + this.cell / 2 - gap - w / 2])], x = c.find((v) => v >= -0.5 && v <= max + 0.01 && !hit(v) || !this.pairs.length);
    setCls(this.r.full, 'on', x !== undefined); if (x !== undefined) this.r.full.style.left = `${Math.max(0, x).toFixed(2)}rem`;
  }
  /** 剑尖下一下会串到谁、孔满没满：跟着准线随时变，所以每帧看 */
  hint() {
    const G = this.G, B = G.beads, r = this.r, k = B.look, n = this.seat.length, K = k && k.ripe && !k.t.boss ? B.kindOf(k.t) : null, lv = k?.t.lv ?? 1, ok = K && k.want !== 'full';
    const q = ok && n < this.n ? `${K}${lv}${n}` : '';
    if (q !== this.ghostQ) { this.ghostQ = q; setCls(r.ghost, 'on', !!q); if (q) { const b = r.ghost.firstChild; b.className = `bead l${lv}`; b.style.setProperty('--kc', css(KINDS[K].color)); b.innerHTML = icon(KINDS[K].icon); r.ghost.style.transform = `translateX(${this.at(n)}rem)`; } }
    this.pairs.forEach((i, j) => { const t = this.tagEl[j], hot = ok && k.want === 'merge' && this.seat[i].k === K && this.seat[i].lv === lv; if (!t) return; setCls(t, 'hot', hot); setText(t.firstChild, hot ? '就是它' : this.seat[i].lv > 1 ? `缺${RANK[this.seat[i].lv]}的` : '差一只'); });
    const full = n >= this.n && !B.merging, need = full && !this.pairs.length, fq = full ? (need ? '甩' : `${this.pairs}`) : '';
    if (fq !== this.fullQ) {
      this.fullQ = fq; setCls(r.sbar, 'full', full); setCls(r.sbar, 'jam', need); setCls(r.full, 'on', full); setCls(this.sk.throw.el, 'call', need); setCls(r.flag, 'hide', full);
      if (full) { r.full.innerHTML = need ? `<b>满了</b>${keyTag(G.input.mode, 'throw')}<b>甩掉剑尖</b>` : `<b>${this.ui.portrait ? '满了' : (this.pairs.some((i) => this.seat[i].lv === 1) ? '满了，只收同色' : '满了，只收' + (this.pairs.every((i) => this.seat[i].lv === this.seat[this.pairs[0]].lv) ? RANK[this.seat[this.pairs[0]].lv] : '大') + '的')}</b>`; this.seatFull(n); anim(r.full, [{ scale: 1.6 }, { scale: 1 }], 260); }
    }
    // 串的按钮跟着目标变色：触屏和手柄没有准星，看这里
    setVar(this.sk.thrust.el, '--c', ok ? css(KINDS[K].color) : k?.want === 'full' ? '#ff6a7a' : '#6fd3ff'); setCls(this.sk.thrust.el, 'call', ok && k.want === 'merge');
  }
  /** 左上角：剑上现在有什么本事。每种一条：图标、两个字、离合体还差几只；下面接着奇招 */
  drawLinks() {
    const B = this.G.beads, L = B.links, F = this.G.stats.fuse, E = [];
    for (const b of B.list) { let e = E.find((o) => o.k === b.k); if (!e) E.push(e = { k: b.k, lv: 0, n: 0, at: 0 }); if (b.lv > e.lv) e.lv = b.lv; const n = B.kin(b); if (b.lv < this.G.stats.topLv && (n > e.n || (n === e.n && b.lv > e.at))) { e.n = n; e.at = b.lv; } }
    E.sort((a, b) => b.lv - a.lv || b.n - a.n);
    const q = E.map((e) => `${e.k}${e.lv}${e.n}${e.at}`).join() + '|' + L.map((o) => o.link.id + o.lv).join() + F; if (q === this.linkQ) return; this.linkQ = q;
    const had = this.effK ?? new Set(); this.effK = new Set(E.map((e) => e.k));
    this.r.links.innerHTML = E.map((e) => `<span class="eff l${e.lv}" data-k="${e.k}" style="--c:${css(KINDS[e.k].color)}">${icon(KINDS[e.k].icon)}<b class="k">${e.lv > 1 ? `<u>${RANK[e.lv]}</u>` : ''}${KINDS[e.k].title}</b>${e.n ? `<i>${Array.from({ length: F }, (_, i) => `<s class="${i < e.n ? 'on' : ''}"></s>`).join('')}</i>` : ''}</span>`).join('')
      + L.map(({ link, lv }) => `<span class="link" data-id="${link.id}" style="--a:${css(KINDS[link.a].color)};--b:${css(KINDS[link.b].color)}">${icon(link.icon)}<b class="k">${link.name}${lv > 1 ? `<i>${'＋'.repeat(lv - 1)}</i>` : ''}</b></span>`).join('');
    setCls(this.r.links, 'many', E.length + L.length > 5); // 多了就收窄，一条条摞下去会压到剑身条
    for (const k of this.effK) if (!had.has(k)) anim(this.r.links.querySelector(`[data-k="${k}"]`), [{ transform: 'translateX(-12rem) scale(1.3)' }, { transform: 'translateX(.6rem) scale(1.3)', offset: 0.4 }, { transform: 'none' }], 600, { easing: 'ease-out' });
    const n = this.linkNew && this.r.links.querySelector(`[data-id="${this.linkNew}"]`); this.linkNew = null;
    if (n) { anim(n, [{ transform: 'translateX(-12rem) scale(1.4)' }, { transform: 'translateX(1rem) scale(1.4)', offset: 0.3 }, { transform: 'translateX(1rem) scale(1.4)', offset: 0.75 }, { transform: 'none' }], 1100, { easing: 'ease-out' }); this.gleam(); }
  }
  /** 哪种的效果刚触发，它那条和剑身条上那颗就跳一下 */
  onFire({ k, bead }) {
    const n = this.r.links.querySelector(`[data-k="${k}"]`), b = this.nodes.get(bead)?.firstChild;
    if (n) anim(n, [{ transform: 'scale(1.22)', filter: 'brightness(1.5)' }, { transform: 'none', filter: 'none' }], 300); if (b) anim(b, [{ transform: 'translateY(-.7rem) scale(1.25)' }, { transform: 'none' }], 300);
  }
  drawHearts(hp, max) {
    const box = this.r.hearts;
    if (this.hearts.length !== max) {
      const heart = icon('heart');
      box.innerHTML = Array.from({ length: max }, () => `<span>${heart}<i class="hl">${heart}</i><i class="hr">${heart}</i></span>`).join('');
      this.hearts = [...box.children]; this.hpShown = -1; setVar(this.el, '--hr', String(Math.ceil(max / 6) - 1)); setVar(this.ui.root, '--hr', String(Math.ceil(max / 6) - 1)); // 竖屏每行 6 颗，多一行就把下面往下推
    }
    for (let i = 0; i < max; i++) {
      const full = i < hp, n = this.hearts[i];
      setCls(n, 'gone', !full);
      if (this.hpShown > 0 && i >= hp && i < this.hpShown) { n.classList.remove('crack'); void n.offsetWidth; n.classList.add('crack'); } // 重启碎裂动画
      if (this.hpShown >= 0 && full && i >= this.hpShown) anim(n, POP, 350);
    }
    this.hpShown = hp;
  }

  // ———————————— 事件 ————————————
  onTier({ tier, down }) { if (!down) anim(this.r.lnum, [{ transform: 'scale(1.9) rotate(-6deg)' }, { transform: 'scale(1) rotate(0)' }], 480); this.tierCss(tier); }
  tierCss(i) {
    if (this.tier === i) return; this.tier = i;
    const t = TIERS[i], s = this.el; // 剑的颜色只在换阶时改
    setVar(s, '--te', css(t.edge)); setVar(s, '--tf', css(t.face)); setVar(s, '--td', css(t.dark)); setText(this.r.tname, t.name);
  }
  onHurt({ lost }) {
    anim(this.r.hearts, SHAKE, 320, { easing: 'linear' }); anim(this.r.jolt, SHAKE, 360, { easing: 'linear' });
    if (lost > 0.05) {
      setText(this.r.lost, `-${lost.toFixed(1)} 米`); this.jit = 1;
      anim(this.r.lost, [{ opacity: 1, transform: 'translateY(0) scale(1.6)' }, { opacity: 1, transform: 'translateY(-1rem) scale(1)', offset: 0.6 }, { opacity: 0, transform: 'translateY(-3rem) scale(1)' }], 1500, { fade: true });
    }
  }
  onCombo(n) {
    if (n < 5) return;
    const r = this.r; setCls(r.combo, 'on', true); setText(r.cn, String(n));
    if (this.popT <= 0) { this.popT = 0.07; anim(r.cin, [{ transform: 'scale(1.28)' }, { transform: 'scale(1)' }], 190); }
    let i = -1; while (i + 1 < PRAISE.length && n >= PRAISE[i + 1][0]) i++;
    if (i !== this.praiseI) {
      this.praiseI = i; const q = PRAISE[i];
      setText(r.praise, q ? q[1] : ''); setVar(r.combo, '--cc', q ? q[2] : '#fff'); setVar(r.combo, '--cs', String(1 + (i + 1) * 0.07));
      if (q) anim(r.praise, [{ transform: 'translateX(6rem) rotate(8deg)', opacity: 0 }, { transform: 'translateX(0) rotate(-4deg)', opacity: 1 }], 320);
    }
  }
  onStick(s) {
    const r = this.r, on = s.id !== null; setCls(r.stick, 'on', on);
    r.stick.style.transform = on ? `translate(${s.ox}px,${s.oy}px)` : '';
    r.knob.style.transform = `translate(${s.x * 40}px,${s.y * 40}px)`;
  }

  // ———————————— 每帧 ————————————
  update(dt) {
    const G = this.G, r = this.r, sw = G.sword, hero = G.hero, run = G.run, D = G.director;
    if (!run || !this.def) return;
    this.popT -= dt;
    if (hero.hp !== this.hpShown || hero.maxHp !== this.hearts.length) this.drawHearts(hero.hp, hero.maxHp);
    this.drawBeads(); this.drawLinks(); this.hint();
    this.coinN = Math.abs(run.coins - this.coinN) < 1 ? run.coins : damp(this.coinN, run.coins, 12, dt); setText(r.coin, String(Math.round(this.coinN)));
    // —— 讨伐进度 / Boss ——
    const boss = D.boss && D.boss.alive && !D.boss.dying ? D.boss : null;
    setCls(r.boss, 'on', !!boss); setCls(r.quest, 'on', !boss);
    if (boss) {
      if (this.bossRef !== boss) { this.bossRef = boss; this.bossLag = 1; setText(r.bname, boss.name); setText(r.btitle, BOSSES[boss.id]?.title ?? boss.o?.title ?? ''); this.bossF = 1; }
      const f = boss.frac;
      if (f < this.bossF - 0.0005) { this.bossF = f; this.lagT = 0.35; } else if ((this.lagT -= dt) <= 0) this.bossLag = damp(this.bossLag, f, 6, dt); // 白条延迟追上
      setScaleX(r.bhp, f); setScaleX(r.blag, Math.max(f, this.bossLag));
      const o = boss.openT > 0; setCls(r.boss, 'open', o); if (o) setScaleX(r.bot, clamp01(boss.openT / (this.openMax || 1)));
    } else {
      const warn = D.phase === 'warn'; setCls(r.goal, 'hot', warn); setCls(r.goal, 'near', !warn && this.def.goal - run.goal <= 3);
      if (D.phase === 'hunt' && this.heatN < HEATS) setScaleX(this.heatEl[this.heatN], D.t / this.def.heat - this.heatN);
    }
    // —— 连击计时 ——
    if (sw.combo >= 5) setScaleX(r.ct, clamp01(sw.comboT / (2.6 + G.stats.hold * 0.3)));
    this.updateSword(dt, sw);
    this.updateSkills(sw, hero, G.stats);
  }

  updateSword(dt, sw) {
    const r = this.r, len = sw.ultState ? sw.shown : sw.len, d = len - this.lenLast; this.lenLast = len;
    this.tierCss(sw.ultState ? tierOf(len) : sw.tier);
    // 生长弹跳、缩短抖动
    if (d > 0.002) { this.pulse = Math.min(1.25, this.pulse + 0.1 + d * 1.3); if (this.pulse > 0.4 && !this.shone) { this.shone = true; this.gleam(); } }
    if (this.pulse < 0.12) this.shone = false;
    this.pulse = Math.max(0, damp(this.pulse, 0, 9, dt) - dt * 0.05); this.jit = Math.max(0, this.jit - dt * 1.6);
    const down = d < -0.0005 && !sw.ultState;
    setCls(r.lenbox, 'down', down || this.jit > 0.3);
    const j = down || this.jit > 0 ? Math.sin(this.G.time.real * 60) * (0.06 + this.jit * 0.35) : 0, q = Math.round(this.pulse * 60) * 1000 + Math.round(j * 50);
    if (q !== this.numQ) { this.numQ = q; r.lnum.style.transform = `translateX(${j.toFixed(2)}rem) scale(${(1 + this.pulse * 0.26).toFixed(3)}) rotate(${(-this.pulse * 3).toFixed(2)}deg)`; }
    setText(r.len, fmtLen(len));
    // 剑尖往下一个孔爬：到了旗子那儿就多开一个孔
    const a = TIERS[sw.tierBest], nx = this.n < MAX_SLOTS ? TIERS[sw.tierBest + 1] : null, p = nx ? clamp01((sw.len - a.min) / (nx.min - a.min)) : 0, x = (this.n + p) * this.cell + TIP, b = Math.round((sw.ultState ? this.W : x) * 20);
    if (b !== this.barQ) { this.barQ = b; r.blade.style.transform = `translateX(${(b / 20 - this.W).toFixed(2)}rem)`; }
    const f = nx ? `${nx.min}${this.n}${this.cell}` : ''; if (f !== this.flagQ) { this.flagQ = f; setCls(r.flag, 'on', !!nx); if (nx) { const at = (this.n + 1) * this.cell + TIP; setText(r.fnum, `${nx.min}米 开孔`); setCls(r.flag, 'left', at > this.W - 3); r.flag.style.left = `${at.toFixed(2)}rem`; } }
    setCls(r.flag, 'near', p > 0.8);
  }

  updateSkills(sw, hero, s) {
    const k = this.sk, B = this.G.beads; setCls(this.r.skills, 'manual', !this.G.input.auto);
    const cd = (o, f, n) => { setScaleY(o.cd, f); const ready = f <= 0.001; if (ready !== o.ready) { o.ready = ready; setCls(o.el, 'wait', !ready); if (ready) anim(o.el, POP, 240); } if (n !== undefined) setText(o.num, n); };
    cd(k.thrust, clamp(sw.thrustCd / s.thrustCd, 0, 1)); cd(k.throw, B.list.length ? 0 : 1);
    cd(k.dash, hero.dashN > 0 ? 0 : clamp(hero.dashCd / s.dashCd, 0, 1), s.dashN > 1 ? String(hero.dashN) : '');
    setScaleY(k.ult.fill, sw.ultState ? 1 : sw.ult); setCls(k.ult.el, 'full', sw.ult >= 1); setText(k.ult.num, sw.ult >= 1 || sw.ultState ? '' : String(Math.floor(sw.ult * 100)));
  }
}
