// 局内界面：血、剑（串着谁、多长、还能串几只）、老大血条、三个大钮、一条短提示、大招横幅、开始/暂停/倒下/打完四张卡。
// 打的时候只有剑条和按钮在动，不弹选项、不刷字。
import { btn, dot, heart, hilt, ic, key, mini, mon, pad, panel, preload, star } from './kit.js';
import { C } from '../island.js';
import { CD, cost, TOP } from './hero.js';
import { HEADS } from './heads.js';
const $ = (h) => { const t = document.createElement('template'); t.innerHTML = h.trim(); return t.content.firstElementChild; };
const NAME = { boar: '野猪冲', frog: '弹簧跳', fist: '飞拳', jelly: '剑浪', fire: '带火', ice: '带冰' };
/** 提示里的 <b>斩</b><b>刺</b><b>放</b> 和技能键上的字，垫上各自按钮的颜色，看字就知道按哪个 */
const KEY = { 斩: 'k1', 刺: 'k2', 放: 'k3' }; for (const k in HEADS) KEY[HEADS[k].tag] = 'k4';
const tint = (t) => t.replace(/<b>(.)/g, (_, k) => (KEY[k] ? `<b class="${KEY[k]}">${k}` : _));
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export class Hud {
  constructor(G, el) {
    this.G = G; this.el = el; preload(); el.innerHTML = `<div class="tl"><div class="hearts"></div><b class="len sl"></b><div class="sw">${hilt()}<div class="cells"></div></div><div class="xp"><i></i></div></div>
<div class="boss"><img class="bf" src="./assets/mon/head.webp" alt=""><span class="nm sl">门神</span><div class="bar sl"><i class="lag"></i><i class="hp"></i></div><b class="cn sl"></b></div><div class="ords"></div>
<div class="tr">${dot('full', '全屏', 'full', 'fs')}${dot('pause', '暂停', 'pause', 'ps')}</div>
<div class="wall sl"><p></p><div class="bar"><i></i></div></div><div class="ban sl"></div><div class="tips"><div class="tip2"></div><div class="goal"></div></div>
<div class="joy"><i></i></div><div class="pads">${pad('burst', '放', 'b-ult k3', '大招')}${pad('stab', '刺', 'b-stab k2')}${pad('slash', '斩', 'b-slash k1')}${pad('burst', '技', 'b-skill k4', '技能')}</div>
<div class="keys">${key('burst', '放', 'E', 'ku k3')}${key('burst', '技', 'Q', 'kk k4')}${key('stab', '刺', '空格', 'ks k2')}${key('slash', '斩', '左键', 'k1')}</div>
<svg class="cross" viewBox="-40 -40 80 80"><g class="o"><circle r="17"/><path d="M0 -27V-15M0 27V15M-27 0H-15M27 0H15"/></g><g class="i"><circle r="17"/><path d="M0 -27V-15M0 27V15M-27 0H-15M27 0H15"/></g><circle class="d" r="3.600"/><circle class="w0" r="31"/><circle class="w" r="31" pathLength="100" transform="rotate(-90)"/></svg>
<div class="edge"></div><div class="blink"></div><div class="over"></div>`;
    const q = (s) => el.querySelector(s); Object.assign(this, { hs: q('.hearts'), sw: q('.sw'), cells: q('.cells'), lenEl: q('.len'), bossEl: q('.boss'), bfEl: q('.boss .bf'), nmEl: q('.boss .nm'), cnEl: q('.boss .cn'), ords: q('.ords'), wallEl: q('.wall'), goalEl: q('.goal'), ban: q('.ban'), tipEl: q('.tip2'), joy: q('.joy'), cross: q('.cross'), over: q('.over'), ult: q('.b-ult'), ku: q('.ku'), edge: q('.edge'), blink: q('.blink'), fsb: q('.fs') });
    for (const b of [this.ult, this.ku]) b.insertAdjacentHTML('beforeend', '<span class="uk"></span>'); this.stabEl = q('.b-stab'); this.ks = q('.ks'); this.cools = [this.stabEl, this.ks].map((b) => b.querySelector('.cool')); this.cw = q('.cross .w'); this.xp = q('.xp i'); this.uk = [this.ult, this.ku].map((b) => b.querySelector('.uk')); this.sk = ['.b-skill', '.kk'].map(q); for (const b of this.sk) b.querySelector('.act').outerHTML = '<span class="sf"></span>'; this.scool = this.sk.map((b) => b.querySelector('.cool')); this.tipT = 0; this.banT = 0; this.swR = 340; this.nud = 0; this.lag = 1; this.o = {};
    el.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (!b) return; G.audio.unlock(); G.audio.play(b.classList.contains('go') ? 'tap_go' : 'tap'); G.game.press(b.dataset.a); b.blur(); }); for (const b of el.querySelectorAll('.tr button')) b.addEventListener('pointerdown', (e) => e.stopPropagation());
  }
  bind(inp) { inp.pads(this.el.querySelector('.b-slash'), this.el.querySelector('.b-stab'), this.ult, this.sk[0]); this.mode(inp.mode); if (inp.tablet && matchMedia('(display-mode: standalone)').matches) this.fsb.style.display = 'none'; }
  mode(m) { document.documentElement.dataset.mode = m; }
  full(on) { this.fsb.innerHTML = ic(on ? 'shrink' : 'full'); }
  stick(s) { const on = s.id !== null; this.joy.classList.toggle('on', on); if (on) { this.joy.style.transform = `translate(${s.ox}px,${s.oy}px)`; this.joy.firstElementChild.style.transform = `translate(${s.x * 54}px,${s.y * 54}px)`; } }
  hearts(pop) { const H = this.G.hero; this.hs.innerHTML = Array.from({ length: H.max }, (_, i) => heart(i < H.hp, pop && i === H.hp - 1 ? 'pop' : '')).join(''); }
  hurt() { this.hearts(); this.edge.classList.remove('on'); void this.edge.offsetWidth; this.edge.classList.add('on'); }
  /** 剑条：手柄在左，怪一只挨一只往右排，空位是还能串几只 */
  sword(pop, lost) {
    const H = this.G.hero, L = H.pax, n = L.length, cap = Math.max(H.cap, n), at = L.reduce((a, p, i) => (p.born >= (L[a]?.born ?? -1) ? i : a), 0), hd = H.front?.k ?? ''; if (hd !== this.hd) { this.hd = hd; for (const b of this.sk) { b.classList.toggle('on', !!hd); b.classList.remove('held'); if (!hd) continue; const o = b.querySelector('.o'); o.dataset.t = o.textContent = HEADS[hd].tag; b.querySelector('.sf').innerHTML = mon(hd); } if (!hd) { this.G.inp.skb = false; this.G.inp.skA = null; } } this.cells.innerHTML = Array.from({ length: cap }, (_, i) => (i < n ? `<span class="c ${pop && i === at ? 'pop' : ''}${L[i].head ? ' hd' : ''}">${mon(L[i].k)}</span>` : '<span class="c e"></span>')).join(''); this.sw.classList.toggle('full', n >= H.cap); this.sw.classList.toggle('tight', cap > 9); this.sw.classList.toggle('dense', cap > 14); if (lost) { this.sw.classList.remove('lost'); void this.sw.offsetWidth; this.sw.classList.add('lost'); }
    this.swR = this.sw.getBoundingClientRect().right;
    const order = this.G.game.mode?.ultOrder, kinds = [...new Set(L.map((p) => p.k))].filter((k) => k !== 'jelly');
    if (order) kinds.sort((a, b) => order.indexOf(a) - order.indexOf(b));
    // 四种同时在剑上时，自动扔的拳头留在剑条，三个位置给能操控的招。
    if (kinds.length > 3 && kinds[0] === 'fist') kinds.shift();
    const show = kinds.length ? kinds.slice(0, 3) : n ? ['jelly'] : []; const h = show.map((k) => { const c = L.filter((p) => p.k === k).length; return `<b>${mon(k)}${c > 1 ? `<u>${c}</u>` : ''}</b>`; }).join(''); for (const u of this.uk) { u.dataset.count = show.length; u.innerHTML = h; } const full = n >= H.cap; for (const b of [this.ult, this.ku]) { b.classList.toggle('dim', !n); b.classList.toggle('glow', full); }
  }
  /** 障碍上头的牌子：剑长几米 / 要几米 */
  wall(w, nudge) { if (nudge) this.nud = 1; }
  /** 刺转好了：亮一下 */
  ready() { for (const e of [this.stabEl, this.ks, this.cross]) { e.classList.remove('rdy'); void e.getBoundingClientRect(); e.classList.add('rdy'); } }
  /** 刺还没好就按了：抖一下 */
  wait() { for (const e of [this.stabEl, this.ks]) { e.classList.remove('no'); void e.offsetWidth; e.classList.add('no'); } }
  flash() { this.blink.classList.remove('on'); void this.blink.offsetWidth; this.blink.classList.add('on'); }
  /** 大招横幅：谁几只，一眼看完 */
  banner(seq, jelly, fire, cold) { const L = seq.map((s) => [s.k, s.n]); if (jelly > 0 || !L.length) L.push(['jelly', jelly]); if (fire) L.push(['fire', fire]); if (cold) L.push(['ice', cold]); this.ban.innerHTML = L.map(([k, n]) => `<span>${mon(k)}<b>${NAME[k]}</b>${n > 1 ? `<u>×${n}</u>` : ''}</span>`).join('<i></i>'); this.ban.classList.remove('on'); void this.ban.offsetWidth; this.ban.classList.add('on'); this.banT = 1.5; }
  say(t, secs = 3.2) { this.tipEl.innerHTML = `<span class="sl">${tint(t)}</span>`; this.tipEl.classList.add('on'); this.tipT = secs; }
  goal(t) { if (this.gt === t) return; this.gt = t; this.goalEl.innerHTML = t ? `<span class="sl">${tint(t)}</span>` : ''; this.goalEl.classList.toggle('on', !!t); }
  frame(dt) {
    const { G } = this, H = G.hero, o = this.o; if (this.tipT > 0 && (this.tipT -= dt) <= 0) this.tipEl.classList.remove('on'); if (this.banT > 0 && (this.banT -= dt) <= 0) this.ban.classList.remove('on'); const m = H.len.toFixed(1); if (m !== this.lm) { this.lm = m; this.lenEl.innerHTML = `${m}<small>米</small>`; }
    if (H.front) { const k = Math.ceil(H.hd.cd * 40) / 40, dm = H.hd.dim; if (k !== this.skk) { if (!k && this.skk) for (const b of this.sk) { b.classList.remove('rdy'); void b.offsetWidth; b.classList.add('rdy'); } this.skk = k; for (const c of this.scool) c.style.setProperty('--k', k); } if (dm !== this.skd) { this.skd = dm; for (const b of this.sk) b.classList.toggle('dim', dm); } }
    const cd = Math.ceil(H.cd / CD * 60) / 60; if (cd !== this.cdk) { this.cdk = cd; for (const c of this.cools) c.style.setProperty('--k', cd); this.cross.classList.toggle('cooling', cd > 0); this.cw.style.strokeDasharray = `${(1 - cd) * 100} 200`; this.ks.classList.toggle('cooling', cd > 0); this.stabEl.classList.toggle('cooling', cd > 0); } const xp = H.grown >= TOP ? 1 : H.xp / cost(H.grown); if (xp !== this.xk) { this.xk = xp; this.xp.style.width = xp * 100 + '%'; }
    const sig = G.game.state === 'play' && G.inp.mode === 'mouse' && !G.inp.blind; if (sig) this.cross.style.transform = `translate(${G.inp.mx}px,${G.inp.my}px)`; if (sig !== this.cs) { this.cs = sig; this.cross.style.display = sig ? '' : 'none'; document.documentElement.classList.toggle('aim', sig); } this.cross.classList.toggle('hot', !!G.aimHit);
    // 牌子
    const w = G.game.state === 'play' && !G.game.quiet && !H.co ? G.game.target() : null; this.nud = Math.max(0, this.nud - dt * 3); if (w) { G.view.toScreen(w.x, w.y, w.z, o); const W = innerWidth, y = Math.max(W <= 620 ? 206 : innerHeight <= 480 ? 92 : G.game.mode?.heads ? 136 : 112, Math.min(innerHeight - 40, o.y)), near = o.y > -260; this.wallEl.classList.toggle('on', near); this.wallEl.style.transform = `translate(${Math.max(W > 620 && y < 170 ? this.swR + 104 : 100, Math.min(W - 100, o.x)) + Math.sin(this.nud * 30) * 8 * this.nud}px,${y}px) translate(-50%,-100%)`; const t = w.html; if (t !== this.wt) { this.wt = t; this.wallEl.firstElementChild.innerHTML = tint(t); } this.wallEl.querySelector('i').style.width = `${Math.min(1, w.k) * 100}%`; this.wallEl.classList.toggle('ok', w.k >= 1 || !!w.gate); } else this.wallEl.classList.remove('on');
    // 右上那条：打老大是血条，别的关是进度
    const b = G.game.mode ? (G.game.state === 'play' ? G.game.mode.meter?.() : null) : G.boss?.awake ? { k: G.boss.hp / G.boss.max, n: '门神', img: 'head', red: true } : null; this.bossEl.classList.toggle('on', !!b); if (b) { const k = b.k; if (b.img !== this.mi) { this.mi = b.img; this.bfEl.src = `./assets/mon/${b.img}.webp`; this.bossEl.classList.toggle('red', !!b.red); this.lag = k; } if (b.n !== this.mn) { this.mn = b.n; this.nmEl.textContent = b.n; } this.lag = !b.red || this.lag < k ? k : Math.max(k, this.lag - dt * 0.25); this.bossEl.querySelector('.hp').style.width = k * 100 + '%'; this.bossEl.querySelector('.lag').style.width = this.lag * 100 + '%'; const c = b.coin; if (c !== this.mc) { this.mc = c; this.cnEl.innerHTML = c === undefined ? '' : `${mon(b.ci ?? 'coin')}${c}`; this.cnEl.classList.remove('pop'); void this.cnEl.offsetWidth; this.cnEl.classList.add('pop'); } }
  }
  /** 烤串摊：客人头上的单子。have 剑上有什么；at 牌子挂在世界里哪儿 */
  orders(L, have = {}, at) {
    const M = (this.om ??= new Map()), o = this.o, ids = new Set(L.map((c) => c.id)); for (const [id, e] of M) if (!ids.has(id)) { M.delete(id); e.el.classList.add('out'); setTimeout(() => e.el.remove(), 180); }
    for (const c of L) {
      let e = M.get(c.id); if (!e) { e = { el: $('<div class="ord"><div class="oi"></div><i class="ob"><i></i></i></div>') }; e.oi = e.el.firstElementChild; e.ob = e.el.querySelector('.ob i'); this.ords.append(e.el); M.set(c.id, e); }
      const key = Object.entries(c.need).map(([k, n]) => `${k}${n}${Math.min(n, have[k] ?? 0)}`).join() + c.ok; if (key !== e.key) { e.key = key; e.oi.innerHTML = Object.entries(c.need).map(([k, n]) => { const h = Math.min(n, have[k] ?? 0); return `<span class="${h >= n ? 'full' : ''}">${mon(k)}<b>${h}/${n}</b></span>`; }).join(''); e.el.classList.toggle('ok', !!c.ok); e.el.classList.toggle('big', !!c.big); }
      const q = c.pat / c.top; e.ob.style.width = `${Math.max(0, q) * 100}%`; e.el.classList.toggle('low', q < 0.3); const [x, y, z] = at(c); this.G.view.toScreen(x, y, z, o); const w = e.el.offsetWidth / 2 + 6; e.el.style.transform = `translate(${Math.max(w, Math.min(innerWidth - w, o.x))}px,${Math.max(c.big ? 70 : 60, o.y)}px) translate(-50%,-100%)`;
    }
  }
  /** 有人的单子凑齐了："放"变成上菜 */
  serve(n) { if (n === this.sv) return; this.sv = n; for (const b of [this.ult, this.ku]) { b.classList.toggle('srv', n > 0); b.querySelector('.o').dataset.t = b.querySelector('.o').textContent = n > 0 ? '上菜' : '放'; } }
  mash(on) { this.mashEl ??= this.el.insertBefore($(`<div class="mash">${pad('slash', '狂点', 'k1')}</div>`), this.over); this.mashEl.classList.toggle('on', on); }
  // ———— 卡片 ————
  card(k, html) { this.over.dataset.k = k; this.over.innerHTML = html; this.over.className = `over on k-${k}`; }
  shut() { this.over.classList.remove('on'); }
  title(sv, L) {
    const how = [['斩', 'slash', '砍到血条变金'], ['刺', 'stab', '一剑刺穿，串上'], ['放', 'burst', '串着的一次全放']], n = Object.values(sv).reduce((a, q) => a + q.star, 0), all = L.filter((l) => !l.soon).length;
    this.card('title', `<img class="logo" src="./assets/ui/logo.webp" alt="串串勇者剑长长" draggable="false"><div class="tbot"><div class="how3">${how.map(([t, i, s], n) => `<div class="hw sl">${mini(i, `k${n + 1}`)}<p><b>${t}</b>${s}</p></div>`).join('')}</div><div class="row2">${btn('开打', { kind: 'go', icon: 'play', cls: 'xl', a: 'start' })}${btn('选关', { icon: 'map', a: 'map', cls: 'md' })}</div><p class="best sl">${n ? `拿了 ${n} 颗星，一共 ${all * 3} 颗` : `现在有 ${all} 关，每关玩法都不一样`}</p></div>`);
  }
  /** 选关：一关一张票。做好的都能点，还在做的先占着位置 */
  map(L, sv, next) {
    this.card('map', panel({ title: '选关', body: `<div class="lvs">${L.map((l) => { const q = sv[l.id], n = q?.star ?? 0; return `<button class="lv${l.soon ? ' soon' : ''}${l.id === next ? ' nx' : ''}" ${l.soon ? 'disabled' : `data-a="lv:${l.id}"`}><u class="sl">${l.no}</u>${mon(l.pic)}<b>${l.name}</b>${l.soon ? '<em>还在做</em>' : `<span>${[0, 1, 2].map((i) => star(i < n)).join('')}</span>`}</button>`; }).join('')}</div>`, foot: btn(this.G.game.state === 'title' ? '返回' : this.wasWin ? '再来这关' : '接着打', { a: this.G.game.state === 'title' ? 'home' : this.wasWin ? 'again' : 'resume', icon: this.G.game.state === 'title' ? 'again' : 'play' }) }));
  }
  pause(note, s) {
    const T = this.G.inp.mode === 'touch', L = T ? [['拖左边', '走'], ['按住斩', '砍到血条变金'], ['点刺', '自动对准，按住往外拖自己瞄'], ['点放', '剑上的一次全放']] : [['WASD', '走'], ['左键', '按住砍，砍到血条变金'], ['空格', '往光标那边刺穿'], ['E', '剑上的一次全放']], hs = this.G.game.mode?.heads; if (hs) L.splice(3, 0, ...hs.filter((k) => HEADS[k]).map((k) => [T ? `点${HEADS[k].tag}` : 'Q', HEADS[k].say]));
    this.card('pause', panel({ title: '歇会儿', body: `${note ? `<p class="note">${note}</p>` : ''}<div class="sheet">${L.map(([a, b]) => `<kbd>${a}</kbd><span>${b}</span>`).join('')}</div><div class="row">${btn(s.music ? '音乐开' : '音乐关', { a: 'music', icon: 'music', cls: 'sm', off: !s.music })}${btn(s.sfx ? '音效开' : '音效关', { a: 'sfx', icon: 'sound', cls: 'sm', off: !s.sfx })}</div>`, foot: btn('选关', { a: 'map', icon: 'map' }) + btn('重来', { a: 'again', icon: 'again' }) + btn('接着打', { a: 'resume', kind: 'go', icon: 'play' }) }));
  }
  dead(note) { this.card('dead', panel({ title: '倒下了', body: `<p class="note">${note ?? '剑多长还是多长，从这一段接着打。'}</p>`, foot: btn('选关', { a: 'map', icon: 'map' }) + btn(note ? '再来一次' : '接着打', { a: 'retry', kind: 'go', icon: note ? 'again' : 'play' }) })); }
  /** 打完：三颗星各有一条，差哪条一眼看见，想再来一把 */
  win(lv, S, rows, fresh, more) {
    const n = rows.filter((q) => q[0]).length; this.card('win', panel({ title: lv.win, top: `<div class="crown">${[0, 1, 2].map((i) => star(i < n, i < n ? 'on' : '', `animation-delay:${.25 + i * .22}s`)).join('')}</div>`, body: `<div class="goals">${rows.map(([ok, t, v]) => `<p class="sl ${ok ? 'ok' : ''}">${ic(ok ? 'ok' : 'no')}<span>${t}</span><b>${v}</b></p>`).join('')}</div><div class="nums">${lv.nums(S).map(([v, u, t]) => `<p><b>${v}<small>${u}</small></b><em>${t}</em></p>`).join('')}</div>${fresh.length ? `<p class="note rec sl">新纪录：${fresh.join('、')}</p>` : ''}`, foot: btn('选关', { a: 'map', icon: 'map' }) + btn('再来', { a: 'again', icon: 'again' }) + (more ? btn('下一关', { a: 'next', kind: 'go', icon: 'next' }) : '') }));
  }
}
export { C, mmss };
