// 局内界面：血、剑（串着谁、多长、还能串几只）、老大血条、三个大钮、一条短提示、大招横幅、开始/暂停/倒下/打完四张卡。
// 打的时候只有剑条和按钮在动，不弹选项、不刷字。
import { btn, dot, gem, mon, ic, panel } from '../ui.js';
import { logo } from '../logo.js';
import { C } from '../island.js';
import { CD, cost, TOP } from './hero.js';
const $ = (h) => { const t = document.createElement('template'); t.innerHTML = h.trim(); return t.content.firstElementChild; };
const FULL = (on) => `<svg class="ic" viewBox="0 0 48 48"><g fill="none" stroke="#432a86" stroke-width="10.500" stroke-linecap="round" stroke-linejoin="round"><path d="${on ? 'M19 8V19H8M29 8V19H40M19 40V29H8M29 40V29H40' : 'M8 18V8H18M30 8H40V18M8 30V40H18M30 40H40V30'}"/></g><g fill="none" stroke="#8a66dd" stroke-width="6.500" stroke-linecap="round" stroke-linejoin="round"><path d="${on ? 'M19 8V19H8M29 8V19H40M19 40V29H8M29 40V29H40' : 'M8 18V8H18M30 8H40V18M8 30V40H18M30 40H40V30'}"/></g></svg>`;
const HEART = '<svg viewBox="0 0 32 30"><path d="M16 27C6 19.500 2.500 14.500 2.500 9.500A7 7 0 0 1 16 6.800 7 7 0 0 1 29.500 9.500C29.500 14.500 26 19.500 16 27Z" fill="var(--h1)" stroke="var(--h0)" stroke-width="3" stroke-linejoin="round"/><path class="sh" d="M7.500 9.500A3.500 3.500 0 0 1 11 6.500" fill="none" stroke="#fff" stroke-width="2.600" stroke-linecap="round"/></svg>';
const FACE = { jelly: 's', boar: '_r', frog: '_f', fire: '_v' }, NAME = { boar: '野猪冲', frog: '弹簧跳', fist: '飞拳', jelly: '剑浪', fire: '带火' };
const face = (k, d) => (k === 'fist' ? `<span class="mon fistm" style="--d:${d}px"><svg viewBox="0 0 48 48"><path d="M11 20C11 13 16 9 24 9S38 13 38 21V30C38 37 33 41 25 41S11 37 11 30Z" fill="#8a7ab4" stroke="#3a2c5e" stroke-width="3"/><path d="M18 11V24M25 10V24M32 12V24" stroke="#3a2c5e" stroke-width="3" stroke-linecap="round"/><path d="M11 30H38" stroke="#ffcf47" stroke-width="5"/></svg></span>` : mon(FACE[k], { d, dir: false }));
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export class Hud {
  constructor(G, el) {
    this.G = G; this.el = el; el.innerHTML = `<div class="tl"><div class="hearts"></div><b class="len"></b><div class="sw"><i class="hilt"></i><div class="cells"></div><i class="tip"></i></div><div class="xp"><i></i></div></div>
<div class="boss"><span>门神</span><div class="bar"><i class="lag"></i><i class="hp"></i></div></div>
<div class="tr">${dot({ icon: 'gap', label: '全屏', cls: 'fs', attr: 'data-a="full"' })}${dot({ icon: 'gear', label: '暂停', cls: 'ps', attr: 'data-a="pause"' })}</div>
<div class="wall"><p></p><div class="bar"><i></i></div></div><div class="goal"></div><div class="ban"></div><div class="tip2"></div>
<div class="joy"><i></i></div><div class="pads">${gem({ kind: 'grape', text: '放', ring: 'stone', cls: 'b-ult', attr: 'aria-label="大招"' })}${gem({ kind: 'sapphire', text: '刺', ring: 'stone', cls: 'b-stab', attr: 'aria-label="刺"' })}${gem({ kind: 'amber', text: '斩', ring: 'gold', cls: 'b-slash', attr: 'aria-label="斩"' })}</div>
<div class="keys"><span><kbd>左键</kbd>斩</span><span class="ks"><kbd>空格</kbd>刺<i></i></span><span class="ku"><kbd>E</kbd>放大招<em></em></span></div>
<svg class="cross" viewBox="-40 -40 80 80"><g class="o"><circle r="19"/><path d="M0 -30V-14M0 30V14M-30 0H-14M30 0H14"/></g><g class="i"><circle r="19"/><path d="M0 -30V-14M0 30V14M-30 0H-14M30 0H14"/></g><circle class="d" r="3.600"/><circle class="w0" r="29"/><circle class="w" r="29" pathLength="100" transform="rotate(-90)"/></svg>
<div class="edge"></div><div class="blink"></div><div class="over"></div>`;
    const q = (s) => el.querySelector(s); Object.assign(this, { hs: q('.hearts'), sw: q('.sw'), cells: q('.cells'), lenEl: q('.len'), bossEl: q('.boss'), wallEl: q('.wall'), goalEl: q('.goal'), ban: q('.ban'), tipEl: q('.tip2'), joy: q('.joy'), cross: q('.cross'), over: q('.over'), ult: q('.b-ult'), ku: q('.ku'), edge: q('.edge'), blink: q('.blink'), fsb: q('.fs') });
    this.fsb.querySelector('.cap').innerHTML = FULL(false); this.ult.insertAdjacentHTML('beforeend', '<span class="uk"></span>'); this.stabEl = q('.b-stab'); this.stabEl.insertAdjacentHTML('beforeend', '<i class="cool"></i>'); this.cool = q('.cool'); this.ks = q('.ks'); this.ksb = q('.ks i'); this.cw = q('.cross .w'); this.xp = q('.xp i'); this.uk = q('.uk'); this.tipT = 0; this.banT = 0; this.nud = 0; this.lag = 1; this.o = {};
    el.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (!b) return; G.audio.unlock(); G.audio.play(b.classList.contains('go') ? 'tap_go' : 'tap'); G.game.press(b.dataset.a); b.blur(); }); for (const b of el.querySelectorAll('.tr button')) b.addEventListener('pointerdown', (e) => e.stopPropagation());
  }
  bind(inp) { inp.pads(this.el.querySelector('.b-slash'), this.el.querySelector('.b-stab'), this.ult); this.mode(inp.mode); if (inp.tablet && matchMedia('(display-mode: standalone)').matches) this.fsb.style.display = 'none'; }
  mode(m) { document.documentElement.dataset.mode = m; }
  full(on) { this.fsb.querySelector('.cap').innerHTML = FULL(on); }
  stick(s) { const on = s.id !== null; this.joy.classList.toggle('on', on); if (on) { this.joy.style.transform = `translate(${s.ox}px,${s.oy}px)`; this.joy.firstElementChild.style.transform = `translate(${s.x * 54}px,${s.y * 54}px)`; } }
  hearts(pop) { const H = this.G.hero; this.hs.innerHTML = Array.from({ length: H.max }, (_, i) => `<span class="${i < H.hp ? '' : 'off'} ${pop && i === H.hp - 1 ? 'pop' : ''}">${HEART}</span>`).join(''); }
  hurt() { this.hearts(); this.edge.classList.remove('on'); void this.edge.offsetWidth; this.edge.classList.add('on'); }
  /** 剑条：手柄在左，怪一只挨一只往右排，空位是还能串几只 */
  sword(pop, lost) {
    const H = this.G.hero, L = H.pax, n = L.length, cap = Math.max(H.cap, n); this.cells.innerHTML = Array.from({ length: cap }, (_, i) => (i < n ? `<span class="c ${pop && i === n - 1 ? 'pop' : ''}">${face(L[i].k, 34)}</span>` : '<span class="c e"></span>')).join(''); this.sw.classList.toggle('full', n >= H.cap); this.sw.classList.toggle('tight', cap > 9); this.sw.classList.toggle('dense', cap > 14); if (lost) { this.sw.classList.remove('lost'); void this.sw.offsetWidth; this.sw.classList.add('lost'); }
    const kinds = [...new Set(L.map((p) => p.k))].filter((k) => k !== 'jelly'), show = kinds.length ? kinds.slice(0, 3) : n ? ['jelly'] : []; const h = show.map((k) => { const c = L.filter((p) => p.k === k).length; return `<b>${face(k, 38)}${c > 1 ? `<u>${c}</u>` : ''}</b>`; }).join(''); this.uk.innerHTML = h; this.ku.querySelector('em').innerHTML = h; const full = n >= H.cap; for (const b of [this.ult, this.ku]) { b.classList.toggle('dim', !n); b.classList.toggle('glow', full); }
  }
  /** 障碍上头的牌子：剑长几米 / 要几米 */
  wall(w, nudge) { if (nudge) this.nud = 1; }
  /** 刺转好了：亮一下 */
  ready() { for (const e of [this.stabEl, this.ks, this.cross]) { e.classList.remove('rdy'); void e.getBoundingClientRect(); e.classList.add('rdy'); } }
  /** 刺还没好就按了：抖一下 */
  wait() { for (const e of [this.stabEl, this.ks]) { e.classList.remove('no'); void e.offsetWidth; e.classList.add('no'); } }
  flash() { this.blink.classList.remove('on'); void this.blink.offsetWidth; this.blink.classList.add('on'); }
  /** 大招横幅：谁几只，一眼看完 */
  banner(seq, jelly, fire) { const L = seq.map((s) => [s.k, s.n]); if (jelly > 0 || !L.length) L.push(['jelly', jelly]); if (fire) L.push(['fire', fire]); this.ban.innerHTML = L.map(([k, n]) => `<span>${face(k, 58)}<b>${NAME[k]}</b>${n > 1 ? `<u>×${n}</u>` : ''}</span>`).join('<i></i>'); this.ban.classList.remove('on'); void this.ban.offsetWidth; this.ban.classList.add('on'); this.banT = 1.5; }
  say(t, secs = 3.2) { this.tipEl.innerHTML = `<span>${t}</span>`; this.tipEl.classList.add('on'); this.tipT = secs; }
  goal(t) { if (this.gt === t) return; this.gt = t; this.goalEl.innerHTML = t ? `<span>${t}</span>` : ''; this.goalEl.classList.toggle('on', !!t); }
  frame(dt) {
    const { G } = this, H = G.hero, o = this.o; if (this.tipT > 0 && (this.tipT -= dt) <= 0) this.tipEl.classList.remove('on'); if (this.banT > 0 && (this.banT -= dt) <= 0) this.ban.classList.remove('on'); const m = H.len.toFixed(1); if (m !== this.lm) { this.lm = m; this.lenEl.innerHTML = `${m}<small>米</small>`; }
    const cd = Math.ceil(H.cd / CD * 60) / 60; if (cd !== this.cdk) { this.cdk = cd; this.cool.style.setProperty('--k', cd); this.ksb.style.transform = `scaleX(${1 - cd})`; this.cross.classList.toggle('cooling', cd > 0); this.cw.style.strokeDasharray = `${(1 - cd) * 100} 200`; this.ks.classList.toggle('cooling', cd > 0); this.stabEl.classList.toggle('cooling', cd > 0); } const xp = H.grown >= TOP ? 1 : H.xp / cost(H.grown); if (xp !== this.xk) { this.xk = xp; this.xp.style.width = xp * 100 + '%'; }
    const sig = G.game.state === 'play' && G.inp.mode === 'mouse' && !G.inp.blind; if (sig) this.cross.style.transform = `translate(${G.inp.mx}px,${G.inp.my}px)`; if (sig !== this.cs) { this.cs = sig; this.cross.style.display = sig ? '' : 'none'; document.documentElement.classList.toggle('aim', sig); } this.cross.classList.toggle('hot', !!G.aimHit);
    // 牌子
    const w = G.game.state === 'play' && !G.game.quiet && !H.co ? G.game.target() : null; this.nud = Math.max(0, this.nud - dt * 3); if (w) { G.view.toScreen(w.x, w.y, w.z, o); const W = innerWidth, y = Math.max(w.gate ? 104 : 96, Math.min(innerHeight - 40, o.y)), near = o.y > -260; this.wallEl.classList.toggle('on', near); this.wallEl.style.transform = `translate(${Math.max(100, Math.min(W - 100, o.x)) + Math.sin(this.nud * 30) * 8 * this.nud}px,${y}px) translate(-50%,-100%)`; const t = w.html; if (t !== this.wt) { this.wt = t; this.wallEl.firstElementChild.innerHTML = t; } this.wallEl.querySelector('i').style.width = `${Math.min(1, w.k) * 100}%`; this.wallEl.classList.toggle('ok', w.k >= 1 || !!w.gate); } else this.wallEl.classList.remove('on');
    const b = G.boss, on = !!b?.awake; this.bossEl.classList.toggle('on', on); if (on) { const k = b.hp / b.max; this.lag = this.lag < k ? k : Math.max(k, this.lag - dt * 0.25); this.bossEl.querySelector('.hp').style.width = k * 100 + '%'; this.bossEl.querySelector('.lag').style.width = this.lag * 100 + '%'; }
  }
  mash(on) { this.mashEl ??= this.el.insertBefore($('<div class="mash"><b>狂点</b></div>'), this.over); this.mashEl.classList.toggle('on', on); }
  // ———— 卡片 ————
  card(k, html) { this.over.dataset.k = k; this.over.innerHTML = html; this.over.className = `over on k-${k}`; }
  shut() { this.over.classList.remove('on'); }
  title(best) {
    const how = [['斩', '砍到血条变金'], ['刺', '一剑刺穿，串上'], ['放', '串着的一次全放']], K = ['amber', 'sapphire', 'grape'];
    this.card('title', `<div class="ttop"><div class="tlogo">${logo()}</div></div><div class="tbot"><div class="how3">${how.map(([t, s], i) => `<div class="hw ${K[i]}"><b>${t}</b><span>${s}</span></div>`).join('<i></i>')}</div>${btn({ kind: 'ruby', size: 'xl', text: '开打', icon: 'play', cls: 'go', attr: 'data-a="start"' })}${best ? `<p class="best">最快 ${mmss(best.time)}，剑最长 ${best.max.toFixed(1)} 米</p>` : '<p class="best">一座岛，一个门神，四五分钟</p>'}</div>`);
  }
  pause(note, s) { this.card('pause', panel({ title: '歇会儿', body: `${note ? `<p class="note">${note}</p>` : ''}<div class="keysheet">${this.G.inp.mode === 'touch' ? '<p>左边按住<b>走</b></p><p>按住<b>斩</b>，砍到血条变金</p><p>点<b>刺</b>自动对准，按住往外拖自己瞄</p><p>点<b>放</b>，剑上的一次全放</p>' : '<p><kbd>W A S D</kbd>走</p><p><kbd>左键</kbd>按住砍，砍到血条变金</p><p><kbd>空格</kbd>往光标那边刺穿</p><p><kbd>E</kbd>剑上的一次全放</p>'}</div><div class="row">${btn({ text: s.music ? '音乐开' : '音乐关', attr: 'data-a="music"', size: 'sm' })}${btn({ text: s.sfx ? '音效开' : '音效关', attr: 'data-a="sfx"', size: 'sm' })}</div>`, foot: btn({ text: '从头来', attr: 'data-a="again"' }) + btn({ kind: 'ruby', text: '接着打', icon: 'play', cls: 'go', attr: 'data-a="resume"' }) })); }
  dead() { this.card('dead', panel({ title: '倒下了', body: '<p class="note">剑多长还是多长，从这一段接着打。</p>', foot: btn({ text: '从头来', attr: 'data-a="again"' }) + btn({ kind: 'ruby', text: '接着打', icon: 'play', cls: 'go', attr: 'data-a="retry"' }) })); }
  /** 打完：三颗星各有一条，差哪条一眼看见，想再来一把 */
  win(S, best, fresh) {
    const star = [[S.time <= 300, `五分钟以内打完`, mmss(S.time)], [S.stab >= 6, '一剑串六只', `${S.stab} 只`], [S.hurt <= 8, '挨打不超过八下', `${S.hurt} 下`]], n = star.filter((q) => q[0]).length;
    this.card('win', panel({ title: '门神劈开了', body: `<div class="stars3">${[0, 1, 2].map((i) => `<i class="${i < n ? 'on' : ''}" style="animation-delay:${.25 + i * .22}s">${ic('star')}</i>`).join('')}</div><div class="goals">${star.map(([ok, t, v]) => `<p class="${ok ? 'ok' : ''}"><i>${ic(ok ? 'check' : 'cross')}</i><span>${t}</span><b>${v}</b></p>`).join('')}</div><div class="nums"><p><b>${S.max.toFixed(1)}<small>米</small></b>剑最长</p><p><b>${S.ult}<small>只</small></b>一次放最多</p><p><b>${S.skewer}<small>只</small></b>一共串了</p></div>${fresh.length ? `<p class="note gold">新纪录：${fresh.join('、')}</p>` : `<p class="note">最快 ${mmss(best.time)}，最长 ${best.max.toFixed(1)} 米</p>`}`, foot: btn({ kind: 'ruby', size: 'lg', text: '再来一把', icon: 'play', cls: 'go', attr: 'data-a="again"' }) }));
  }
}
export { C, mmss };
