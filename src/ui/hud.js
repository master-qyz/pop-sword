// 局内 HUD：剑长条与剑上的怪（主角）、血量、合体进度 / Boss 血条、连击、技能区与触屏按键。
import { TIERS, tierOf } from '../content/tiers.js';
import { KINDS, RANK } from '../content/kinds.js';
import { BOSSES } from '../content/bosses/index.js';
import { clamp, clamp01, damp, fmtLen } from '../core/util.js';
import { icon } from './icons.js';
import { h, refs, setText, setCls, setVar, setScaleX, setScaleY, css, anim, POP, SHAKE } from './dom.js';

/** 连击评语：[起始连击, 评语, 颜色] */
const PRAISE = [[10, '不错', '#ffffff'], [25, '漂亮', '#ffe14a'], [50, '割草机', '#ffb02e'], [90, '人形风车', '#ff7a2b'], [140, '停不下来', '#ff4a4a'], [220, '草都怕你', '#ff3f9a'], [320, '剑都烫手', '#d44bff'], [500, '你先歇会儿', '#7af6ff']];
/** 按键提示随输入设备切换 */
export const KEYS = {
  mouse: { attack: '左键', thrust: '右键', throw: 'E', dash: '空格', ult: 'Q' },
  pad: { attack: 'RT', thrust: 'LT', throw: 'B', dash: 'A', ult: 'Y' },
  touch: { attack: '', thrust: '', throw: '', dash: '', ult: '' },
};
const HOLD = new Set(['attack', 'thrust', 'throw']); // 按住持续生效的键
const SEG = TIERS.length - 1 + 0.55; // 剑条总格数：每个剑阶一格，末尾留半格给"开天"之后
/** 剑长 → 剑条占比（每个剑阶等宽，超过最后一阶后渐近到满） */
export const barPos = (len) => {
  const t = tierOf(len), a = TIERS[t].min, n = TIERS[t + 1];
  return clamp01((t + (n ? (len - a) / (n.min - a) : 0.5 * (1 - Math.exp(-(len - a) / 30)))) / SEG);
};

export class Hud {
  constructor(ui) {
    this.ui = ui; const G = this.G = ui.G;
    this.el = h(`<div class="hud off">
      <div class="tl">
        <div class="hearts" data-r="hearts"></div>
        <div class="heat" data-r="heat"></div>
        <div class="linkrow" data-r="links"></div>
      </div>
      <div class="tc">
        <div class="quest" data-r="quest"><span class="cap k">合体</span><div class="qbar"><i data-r="qfill"></i></div><div class="qmarks" data-r="marks"></div><span class="qend" data-r="qend">${icon('crown')}</span></div>
        <div class="boss" data-r="boss"><div class="bname"><b class="k" data-r="bname"></b><span class="k" data-r="btitle"></span></div><div class="bbar"><i class="lag" data-r="blag"></i><i class="hp" data-r="bhp"></i></div></div>
      </div>
      <div class="tr"><div class="cnt coin">${icon('coin')}<b class="k" data-r="coin">0</b></div><div class="cnt kill">${icon('skull')}<b class="k" data-r="kill">0</b></div><button class="pz" data-r="pause" aria-label="暂停">${icon('pause')}</button></div>
      <div class="combo" data-r="combo"><div class="cin" data-r="cin"><b class="k" data-r="cn">0</b><span class="k">连击</span></div><div class="ctime"><i data-r="ct"></i></div><em class="k" data-r="praise"></em></div>
      <div class="beads" data-r="beads"></div>
      <div class="sbar" data-r="sbar">
        <div class="track" data-r="track">
          <div class="groove"></div>
          <div class="blade"><div class="bl" data-r="blade"><i class="b1"></i><i class="b2"></i><i class="b3"></i><i class="shine" data-r="shine"></i></div></div>
          <div class="ticks" data-r="ticks"></div>
          <div class="nextflag" data-r="flag"><b class="k" data-r="fnum"></b><span data-r="fcut"></span></div>
        </div>
        <svg class="hilt" viewBox="-4 -4 88 78" aria-hidden="true"><g stroke="#1d1238" stroke-width="6" stroke-linejoin="round"><path d="M14 26H58V44H14Z" fill="#a8562e"/><path d="M27 26V44M41 26V44" stroke-width="4"/><circle cx="10" cy="35" r="10" fill="#ff3b4e"/><path d="M56 4C68 2 76 8 76 16V54C76 62 68 68 56 66Z" fill="#ffc21f"/><circle cx="66" cy="35" r="6" fill="#fff" stroke-width="4"/></g></svg>
        <div class="len" data-r="lenbox"><div class="lnum" data-r="lnum"><b class="k" data-r="len">2.6</b><span class="k">米</span></div><em class="tname" data-r="tname"></em></div>
        <div class="lost k" data-r="lost"></div>
      </div>
      <div class="skills" data-r="skills">
        ${this.skill('attack', 'sword', '斩')}${this.skill('thrust', 'thrust', '串')}${this.skill('throw', 'slam', '甩')}${this.skill('dash', 'dash', '闪')}${this.skill('ult', 'aura', '万丈')}
      </div>
      <div class="stick" data-r="stick"><i data-r="knob"></i></div>
    </div>`);
    this.r = refs(this.el);
    ui.root.append(this.el);
    this.hearts = []; this.hpShown = -1; this.bossLag = 1; this.lenLast = 0; this.pulse = 0; this.jit = 0; this.popT = 0; this.coinN = 0;
    this.buildTicks(); this.bindButtons();
    const on = (t, f) => G.bus.on(t, f);
    on('stageStart', (d) => this.reset(d));
    on('hurt', (e) => this.onHurt(e));
    on('heal', () => anim(this.r.hearts, POP, 300));
    on('combo', (n) => this.onCombo(n)); on('comboEnd', () => { setCls(this.r.combo, 'on', false); this.praiseI = -1; });
    for (const t of ['skewer', 'merge', 'link', 'beadlost', 'beadback', 'throw', 'tier']) on(t, () => { this.beadQ = null; });
    on('goal', () => anim(this.r.qend, POP, 300)); on('heat', (n) => this.drawHeat(n)); on('beadfull', () => anim(this.r.beads, SHAKE, 320, { easing: 'linear' }));
    on('tier', (e) => this.onTier(e));
    on('coin', () => { if (this.popT <= 0) { this.popT = 0.09; anim(this.r.coin, POP, 180); } });
    on('ultReady', () => anim(this.sk.ult.el, [{ transform: 'scale(2.2)', opacity: 0.2 }, { transform: 'scale(1)', opacity: 1 }], 380));
    on('inputmode', () => this.keys());
    on('stick', (s) => this.onStick(s));
    this.keys();
  }

  skill(id, ic, name) { return `<button class="sk ${id}" data-sk="${id}" tabindex="-1" aria-label="${name}"><span class="face"><i class="fill"></i>${icon(ic)}<i class="cd"></i></span><span class="nm k">${name}</span><span class="key"></span><span class="num k"></span></button>`; }

  bindButtons() {
    const G = this.G; this.sk = {};
    this.r.pause.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); G.audio.play('click'); G.game.pause(); });
    for (const el of this.el.querySelectorAll('.sk')) {
      const id = el.dataset.sk, s = this.sk[id] = { el, cd: el.querySelector('.cd'), fill: el.querySelector('.fill'), key: el.querySelector('.key'), num: el.querySelector('.num') };
      // 按下即响应；不冒泡，免得被当成摇杆
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        try { el.setPointerCapture(e.pointerId); } catch { /* 指针已失效 */ }
        if (e.pointerType === 'touch') G.input.setMode('touch');
        setCls(el, 'dn', true);
        if (HOLD.has(id)) G.input.hold(id, true); if (id !== 'attack') G.input.press(id);
      });
      const up = () => { setCls(el, 'dn', false); if (HOLD.has(id)) G.input.hold(id, false); };
      for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, up);
      s.ready = true;
    }
  }

  // ———————————— 开局与重建 ————————————
  buildTicks() {
    this.r.ticks.innerHTML = TIERS.slice(1).map((t, i) => `<i style="left:${((i + 1) / SEG) * 100}%"><b>${t.min}</b></i>`).join('');
    this.tickEl = [...this.r.ticks.children];
  }
  reset(def) {
    this.def = def; this.hpShown = -1; this.bossLag = 1; this.lenLast = this.G.sword.len; this.pulse = this.jit = 0; this.tier = -1; this.praiseI = -1;
    setCls(this.r.combo, 'on', false); setCls(this.r.boss, 'on', false);
    this.r.marks.innerHTML = (def.elites ?? []).map((e) => `<span style="left:${e * 100}%">${icon('oni')}</span>`).join('');
    this.marks = [...this.r.marks.children];
    this.bossRef = null; this.beadQ = null; this.drawHeat(0);
  }
  keys() {
    const k = KEYS[this.G.input.mode] ?? KEYS.mouse;
    for (const id in this.sk) setText(this.sk[id].key, k[id]);
  }
  /** 凶度：待得越久火苗越多 */
  drawHeat(n) { const r = this.r; r.heat.innerHTML = n ? icon('flame').repeat(Math.min(n, 6)) + (n > 6 ? `<b class="k">+${n - 6}</b>` : '') : ''; if (n) anim(r.heat, POP, 400); }
  /** 剑上的怪：一排孔，从剑柄到剑尖 */
  drawBeads() {
    const G = this.G, B = G.beads, L = B.list, n = Math.max(B.slots, L.length), q = `${n}|${L.map((b) => b.k + b.lv).join()}|${B.links.map((o) => o.link.id + o.lv).join()}`;
    if (q === this.beadQ) return; this.beadQ = q;
    const twin = (i) => i >= 0 && i + 1 < L.length && L[i].k === L[i + 1].k && L[i].lv === L[i + 1].lv;
    let out = ''; for (let i = 0; i < n; i++) {
      const b = L[i]; if (!b) { out += '<span class="bead no"></span>'; continue; } const K = KINDS[b.k];
      out += `<span class="bead l${b.lv} ${twin(i) || twin(i - 1) ? 'twin' : ''}" style="--kc:${css(K.color)};--kd:${css(K.dark)}">${icon(K.icon)}${b.lv > 1 ? `<b class="k">${RANK[b.lv]}</b>` : ''}</span>`;
    }
    this.r.beads.innerHTML = out; const last = this.r.beads.children[L.length - 1]; if (last && L.length !== this.beadN) anim(last, POP, 260); this.beadN = L.length;
    this.r.links.innerHTML = B.links.map((o) => `<span>${icon(o.link.icon)}<b class="k">${o.link.name}</b></span>`).join('');
  }
  drawHearts(hp, max) {
    const box = this.r.hearts;
    if (this.hearts.length !== max) {
      const heart = icon('heart');
      box.innerHTML = Array.from({ length: max }, () => `<span>${heart}<i class="hl">${heart}</i><i class="hr">${heart}</i></span>`).join('');
      this.hearts = [...box.children]; this.hpShown = -1; setVar(this.el, '--hr', String(Math.ceil(max / 6) - 1)); // 竖屏每行 6 颗，多一行就把下面往下推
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
    const t = TIERS[i], s = this.el; // 剑条颜色只在换阶时改
    setVar(s, '--te', css(t.edge)); setVar(s, '--tf', css(t.face)); setVar(s, '--td', css(t.dark)); setVar(s, '--tg', css(t.trail2));
    setText(this.r.tname, t.name);
    this.tickEl.forEach((n, k) => { setCls(n, 'past', k + 1 <= i); setCls(n, 'next', k === i); });
    const nx = TIERS[i + 1]; setCls(this.r.flag, 'off', !nx);
    if (nx) { this.r.flag.style.left = `${((i + 1) / SEG) * 100}%`; setCls(this.r.flag, 'left', i >= 4); setText(this.r.fnum, `${nx.min}米`); setText(this.r.fcut, `斩${nx.cut}`); setVar(this.r.flag, '--nf', css(nx.face)); }
  }
  onHurt({ lost }) {
    anim(this.r.hearts, SHAKE, 320, { easing: 'linear' });
    if (lost > 0.05) {
      setText(this.r.lost, `-${lost.toFixed(1)} 米`); this.jit = 1;
      anim(this.r.lost, [{ opacity: 1, transform: 'translateY(0) scale(1.6)' }, { opacity: 1, transform: 'translateY(-1rem) scale(1)', offset: 0.6 }, { opacity: 0, transform: 'translateY(-3rem) scale(1)' }], 1500, { fade: true });
      anim(this.r.sbar, SHAKE, 360, { easing: 'linear' });
    }
  }
  onCombo(n) {
    if (n < 3) return;
    const r = this.r; setCls(r.combo, 'on', true); setText(r.cn, String(n));
    if (this.popT <= 0) { this.popT = 0.07; anim(r.cin, [{ transform: 'scale(1.28)' }, { transform: 'scale(1)' }], 190); }
    let i = -1; while (i + 1 < PRAISE.length && n >= PRAISE[i + 1][0]) i++;
    if (i !== this.praiseI) {
      this.praiseI = i; const q = PRAISE[i];
      setText(r.praise, q ? q[1] : ''); setVar(r.combo, '--cc', q ? q[2] : '#fff'); setVar(r.combo, '--cs', String(1 + (i + 1) * 0.085));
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
    this.drawBeads();
    this.coinN = Math.abs(run.coins - this.coinN) < 1 ? run.coins : damp(this.coinN, run.coins, 12, dt);
    setText(r.coin, String(Math.round(this.coinN))); setText(r.kill, String(Math.floor(run.kills)));
    // —— 讨伐进度 / Boss ——
    const boss = D.boss && D.boss.alive && !D.boss.dying ? D.boss : null;
    setCls(r.boss, 'on', !!boss); setCls(r.quest, 'on', !boss);
    if (boss) {
      if (this.bossRef !== boss) { this.bossRef = boss; this.bossLag = 1; setText(r.bname, boss.name); setText(r.btitle, BOSSES[boss.id]?.title ?? boss.o?.title ?? ''); this.bossF = 1; }
      const f = boss.frac;
      if (f < this.bossF - 0.0005) { this.bossF = f; this.lagT = 0.35; } else if ((this.lagT -= dt) <= 0) this.bossLag = damp(this.bossLag, f, 6, dt); // 白条延迟追上
      setScaleX(r.bhp, f); setScaleX(r.blag, Math.max(f, this.bossLag));
    } else {
      const p = D.progress ?? 0; setScaleX(r.qfill, p); setCls(r.qend, 'hot', D.phase === 'warn');
      for (let i = 0; i < this.marks.length; i++) setCls(this.marks[i], 'done', D.eliteI > i);
    }
    // —— 连击计时 ——
    if (sw.combo >= 3) setScaleX(r.ct, clamp01(sw.comboT / (2.6 + G.stats.hold * 0.3)));
    this.updateSword(dt, sw);
    this.updateSkills(sw, hero, G.stats);
  }

  updateSword(dt, sw) {
    const r = this.r, len = sw.ultState ? sw.shown : sw.len, d = len - this.lenLast; this.lenLast = len;
    this.tierCss(sw.ultState ? tierOf(len) : sw.tier);
    // 生长弹跳、缩短抖动
    if (d > 0.002) { this.pulse = Math.min(1.25, this.pulse + 0.1 + d * 1.3); if (this.pulse > 0.25 && this.popT2 !== true) { this.popT2 = true; anim(r.shine, [{ transform: 'translateX(-100%)', opacity: 1 }, { transform: 'translateX(0)', opacity: 0.9 }], 260, { easing: 'ease-out' }); } }
    if (this.pulse < 0.12) this.popT2 = false;
    this.pulse = Math.max(0, damp(this.pulse, 0, 9, dt) - dt * 0.05); this.jit = Math.max(0, this.jit - dt * 1.6);
    const down = d < -0.0005 && !sw.ultState;
    setCls(r.lenbox, 'down', down || this.jit > 0.3);
    const j = down || this.jit > 0 ? Math.sin(this.G.time.real * 60) * (0.06 + this.jit * 0.35) : 0;
    const q = Math.round(this.pulse * 60) * 1000 + Math.round(j * 50);
    if (q !== this.numQ) { this.numQ = q; r.lnum.style.transform = `translateX(${j.toFixed(2)}rem) scale(${(1 + this.pulse * 0.26).toFixed(3)}) rotate(${(-this.pulse * 3).toFixed(2)}deg)`; }
    setText(r.len, fmtLen(len));
    const b = Math.round(barPos(len) * 1000);
    if (b !== this.barQ) { this.barQ = b; r.blade.style.transform = `translateX(${(b / 10 - 100).toFixed(1)}%)`; }
  }

  updateSkills(sw, hero, s) {
    const k = this.sk;
    const cd = (o, f, n) => { setScaleY(o.cd, f); const ready = f <= 0.001; if (ready !== o.ready) { o.ready = ready; setCls(o.el, 'wait', !ready); if (ready) anim(o.el, POP, 240); } if (n !== undefined) setText(o.num, n); };
    cd(k.thrust, clamp(sw.thrustCd / s.thrustCd, 0, 1)); cd(k.throw, this.G.beads.list.length ? 0 : 1);
    cd(k.dash, hero.dashN > 0 ? 0 : clamp(hero.dashCd / s.dashCd, 0, 1), s.dashN > 1 ? String(hero.dashN) : '');
    setScaleY(k.ult.fill, sw.ultState ? 1 : sw.ult); setCls(k.ult.el, 'full', sw.ult >= 1); setText(k.ult.num, sw.ult >= 1 || sw.ultState ? '' : String(Math.floor(sw.ult * 100)));
  }
}
