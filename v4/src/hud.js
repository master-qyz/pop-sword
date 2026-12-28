// 局内界面：顶上两把剑，门要的在上（石头里挖的空模子），我的在下（真剑），一格对一格，对上的连一道光，错的压个红叉。
// 零件都从 ui.js 拿，样子在 css/ui.css、css/hud.css。这里只管：现在该显示什么、摆在哪。
import { info, fits, sword, lockOf, step, riders } from './rules.js';
import { match } from './run.js';
import { mon, ic, key, keySet, gem, gemText, gemRing, plate, beads, chip, bubble, hand, arrow, duel, btn, WHO } from './ui.js';
/** 怪头像。别处拼 html 用：icon('6')。样子见 ui.js 的 mon */
export const icon = (c) => mon(c);
const el = (t, c, h = '') => { const e = document.createElement(t); e.className = c; e.innerHTML = h; return e; }, make = (h) => { const e = document.createElement('div'); e.innerHTML = h; return e.firstElementChild; };
const G_done = (G, id) => !!G.save.data.done[id], cut = (s) => { let i = s.length; while (i > 0 && s[i - 1] === '-') i--; return i; };
/** 说到谁，提示条左边就坐着谁 */
const TALK = [['野猪', '_r'], ['弹簧蛙', '_f'], ['火舌', '_v'], ['果冻', 's'], ['冰墩', 'i'], ['吸盘', 'o'], ['鬼', 'g']];
let probe = null;
/** 刘海、底条占多少，像素 */
const safe = () => { if (!probe) { probe = el('i', 'probe'); document.body.append(probe); } const c = getComputedStyle(probe); return [c.paddingTop, c.paddingRight, c.paddingBottom, c.paddingLeft].map((v) => parseFloat(v) || 0); };
/**
 * 按屏幕宽高定怎么摆，css 里的断点跟这里一致：
 * ph 手机竖着、fl 手机横着、tl 平板竖着（剑条落到第二行）、wd 平板横着和电脑。
 * z 剑条一行多高；top、low 镜头上下各让出多少（门顶和岛别被压住）
 */
export const lay = () => { const w = innerWidth, h = innerHeight, k = h < 480 ? 'fl' : w <= 700 ? 'ph' : w < 1000 && h >= 700 ? 'tl' : 'wd', [t, , b] = safe(); const o = { ph: { z: 30, top: 180, low: 166 }, fl: { z: 27, top: 104, low: 72 }, tl: { z: 40, top: 224, low: 176 }, wd: { z: w >= 1280 && h >= 900 ? 43 : 40, top: 148, low: 114 } }[k]; if (o.z === 43) o.top = 156; return { k, ...o, top: o.top + t, low: o.low + b }; };
export class Hud {
  constructor(G, root) {
    this.G = G; this.root = root; root.innerHTML = '';
    this.top = el('div', 'top', '<i class="shine"><u></u></i><div class="row lock"></div><div class="row mine"></div><div class="duel"></div><span class="lks"></span><div class="why"></div>'); [, this.lock, this.mine, this.sw, this.lks, this.why] = this.top.children; this.top.setAttribute('role', 'group');
    this.name = el('div', 'name plate'); this.tip = el('div', 'tip'); this.tipBox = el('div', 'tipbox'); this.tipBox.append(this.tip); this.st = el('span', 'steps sub'); this.next = el('div', 'next'); this.bub = el('div', 'bubs');
    const tap = (b, f) => { b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); G.audio.unlock(); f(e); }); return b; };
    this.bUndo = make(key({ kind: 'sapphire', icon: 'undo', text: '倒带', kbd: 'Z', attr: 'data-act="undo"' })); let hold = 0; const stop = () => { clearInterval(hold); hold = 0; };
    tap(this.bUndo, () => { G.undo(); stop(); if (G.play.left !== undefined) return; const t0 = performance.now(); hold = setInterval(() => { if (performance.now() - t0 > 380 && !G.undo()) stop(); }, 110); }); for (const k of ['pointerup', 'pointercancel', 'pointerleave']) this.bUndo.addEventListener(k, stop);
    this.low = el('div', 'low'); this.bRe = tap(make(key({ icon: 'redo', text: '重来', kbd: 'R', cls: 're', attr: 'data-act="reset"' })), () => G.reset()); this.low.append(this.bUndo, this.bRe, tap(make(key({ icon: 'hint', text: '提示', kbd: 'H', cls: 'ask', attr: 'data-act="hint"' })), () => G.hint()));
    this.bThr = tap(make(gem({ kind: 'sapphire', ring: 'stone', text: '甩', cls: 'thr', kbd: '空格', attr: 'data-act="throw" aria-label="甩"' })), () => G.input(4)); this.bShk = make(gem({ text: '抖', cls: 'shk', kbd: '空格', attr: 'data-act="shake" aria-label="抖"' }));
    let tm = 0, down = false; const off = (go) => { if (!down) return; down = false; clearTimeout(tm); this.bShk.classList.remove('held'); gemRing(this.bShk, 0); G.play.peek(false); if (go) G.input(5); }; this.shk = { on: () => { down = true; this.bShk.classList.add('held'); tm = setTimeout(() => { if (down) G.play.peek(true); }, 150); }, off };
    tap(this.bShk, (e) => { this.bShk.setPointerCapture?.(e.pointerId); this.shk.on(); }); this.bShk.addEventListener('pointerup', (e) => { const r = this.bShk.getBoundingClientRect(); off(e.clientX > r.left - 20 && e.clientX < r.right + 20 && e.clientY > r.top - 20 && e.clientY < r.bottom + 20); }); this.bShk.addEventListener('pointercancel', () => off(false));
    this.right = el('div', 'low right'); this.right.append(this.bThr, this.bShk); this.bMenu = tap(make(btn({ icon: 'isle', text: '选岛', cls: 'menu', attr: 'data-act="menu"' })), () => G.menu()); this.bMenu.insertAdjacentHTML('beforeend', '<kbd>Esc</kbd>');
    this.sg = el('div', 'sig', '<b></b><svg viewBox="0 0 18 10"><path d="M1 0H17L9 9Z"/></svg>'); this.hand = el('div', 'hand', hand); this.arrow = el('div', 'arrow', arrow); this.over = el('div', 'over');
    root.append(this.name, this.next, this.top, this.tipBox, this.low, this.right, this.bMenu, this.bub, this.sg, this.hand, this.arrow, this.over);
    this.top.addEventListener('pointerdown', (e) => { const c = e.target.closest('[data-c]'); if (!c) return; e.stopPropagation(); G.audio.unlock(); G.about(c.dataset.c, +c.dataset.i || 0); });
    // 提示条：点一下收掉；从它上头开始拖，照样算走路
    let at = null; this.tip.addEventListener('pointerdown', (e) => { at = [e.clientX, e.clientY, e.pointerId]; e.preventDefault(); }); this.tip.addEventListener('pointerup', () => { if (at) this.quiet(); at = null; }); this.tip.addEventListener('pointercancel', () => { at = null; });
    this.tip.addEventListener('pointermove', (e) => { if (!at || e.pointerId !== at[2] || Math.hypot(e.clientX - at[0], e.clientY - at[1]) < 9) return; const cv = document.getElementById('cv'), [x, y, id] = at; at = null; cv.dispatchEvent(new PointerEvent('pointerdown', { pointerId: id, clientX: x, clientY: y, pointerType: e.pointerType, isPrimary: true, bubbles: true, cancelable: true })); });
  }
  room(def, lv) {
    this.def = def; this.lv = lv; this.cur = lv.start; this.ahead = def.ahead ?? ''; this.big = lv.big; const kept = this.keepSteps ? this.st.textContent : ''; this.name.innerHTML = plate(def.no, def.name); this.name.querySelector('.sub').replaceWith(this.st); if (this.trip) this.st.innerHTML = beads((parseInt(def.no) || 1) - 1); else if (!kept) this.st.textContent = '';
    this.isStuck = undefined; this.stuck(false); this.show(def.tip ?? ''); this.bThr.style.display = lv.thr || lv.plant ? '' : 'none'; this.bShk.style.display = lv.shake ? '' : 'none'; this.right.classList.toggle('duo', !!(lv.shake && (lv.plant || lv.thr))); if (!this.keepSteps) this.steps(0); else this.hideHint(); this.keepSteps = false; this.want = def.want ?? ''; this.root.classList.toggle('goal', !!this.want); this.coach(def.id === 1 && !G_done(this.G, 1) ? def.d === 0 && lv.w < lv.h ? 0 : 1 : null);
    this.ph = undefined; this.fitOn = false; this.lits = null; this.top.className = 'top'; this.n = lv.any || lv.big ? 3 : lv.key ? lv.key.length : lv.boss ? 5 : lv.min; this.mineK = null; this.top.style.display = lv.clear ? 'none' : ''; this.bub.innerHTML = ''; this.hideHint(); this.dead(false); this.hideCard(); this.size();
  }
  /** 门神换下一把锁 */
  lock_(lv, s) { this.cur = s; this.draw(); if (s[16]) this.tell(s[16] === lv.boss.keys.length - 1 ? '最后一把锁<b>走着捅不动</b>。让野猪撞到剑尖上来，抖一下它掉个头，<b>再抖就冲进去</b>' : '第二把锁要<b>靠手那格串着果冻</b>'); }
  get lockNow() { return this.lock; }
  /** 一格格比：回每格什么样、哪格连光哪格打叉、差在哪（一句话）、那句话指着第几格 */
  compare(lv, s) {
    const my = sword(s), L = my.length, goal = !!this.want, ds = [], ms = [], links = [], r = { my, ds, ms, links, n: L, want: '', why: '', at: 0, lack: '', cost: '', off: -1 };
    if (goal) {
      const R = riders(s), [m] = match(R, this.want), slot = []; for (let i = 0; i < L; i++) if (my[i] !== '-') slot.push(i); r.want = [...this.want].map((c) => ('rfv'.includes(c) ? '_' + c : c)); r.n = Math.max(L, lv.min || 0); const need = lv.min && !lv.last ? lv.min : 0, c = L >= need ? this.G.play.def?.cost ?? 0 : 0;
      for (let j = 0; j < m; j++) { ds[j] = 'lit'; ms[slot[j]] = 'lit'; if (slot[j] === j) links[j] = 'lit'; } if (c) { for (let i = Math.max(3, L - c); i < L; i++) { ms[i] = 'cost'; r.cost = `过门断 ${L - Math.max(3, L - c)} 格`; } } if (lv.last && R.length > m) for (let j = m; j < R.length; j++) { ms[slot[j]] = 'no'; links[slot[j]] = 'no'; if (j === m) { r.at = slot[j]; r.why = j < this.want.length ? '串错了' : '多串了'; } } if (!lv.last && m < R.length && m < this.want.length && ms[slot[m]] !== 'cost') r.off = slot[m];
    } else if (lv.any || lv.big) { /* 没有要对的 */ } else {
      const want = lv.boss ? lockOf(lv, s) : lv.key ?? '-'.repeat(lv.min), exact = !!lv.key, kin = (c) => WHO[c]?.[0]; r.want = want; r.n = Math.max(want.length, L); const bad = {}; let over = 0;
      for (let i = 0; i < L; i++) { const w = want[i], c = my[i]; if (!lv.key && !lv.boss) { if (i < want.length) ds[i] = ms[i] = links[i] = 'lit'; continue; } if (w === undefined) { if (c !== '-') { ms[i] = 'no'; bad.extra ??= i; } else if (exact) { ms[i] = 'no'; over++; bad.over ??= i; } continue; } if (c === w) { ds[i] = ms[i] = links[i] = 'lit'; continue; } if (c === '-') { ms[i] = 'need'; bad.need ??= i; continue; } ms[i] = links[i] = 'no'; bad[w === '-' ? 'extra' : kin(c) === kin(w) ? 'face' : 'kind'] ??= i; }
      const lost = [...want].filter((c, i) => ms[i] === 'need').length; for (const [k, t] of [['face', '脸朝反了'], ['kind', '串错了'], ['extra', '多串了'], ['over', `长了 ${over} 格`], ['need', `少 ${lost} 只`]]) if (bad[k] !== undefined && (k !== 'need' || L >= want.length)) { r.why = t; r.at = bad[k]; if (k === 'over') r.at += (over - 1) / 2; break; }
    }
    if (r.n - L >= 4) r.lack = `还差 ${r.n - L} 格`; r.fit = fits(lv, s) && !lv.any; if (r.fit) for (const A of [ds, ms, links]) A.forEach((v, i) => { if (v === 'lit') A[i] = 'gold'; }); return r;
  }
  /** 把剑条画出来。只在局面或者屏幕变了的时候叫；跟上回一样的那块不重写，头像不用一步一挂 */
  draw() {
    const { lv, cur: s } = this; if (!lv || !s || lv.clear) return; const D = lay(), bench = this.root.classList.contains('benching'); if (bench && !this.root.classList.contains('live')) { this.mineK = sword(s); return; } const r = this.compare(lv, s), { my } = r, L = my.length, goal = !!this.want, sm = D.k === 'ph' || D.k === 'fl', T = (a, b = '') => `<em>${a}</em>${b ? `<small>${b}</small>` : ''}`, num = (v) => `<b>${v}</b> 格`, put = (e, h) => { if (e.was !== h) { e.was = h; e.innerHTML = h; } };
    put(this.lks, lv.boss ? lv.boss.keys.map((_, i) => ic(i < s[16] ? 'unlock' : 'lock', i === s[16] ? 'cur' : i < s[16] ? 'ok' : '')).join('') : ''); put(this.lock, lv.boss ? T(`锁 ${s[16] + 1}/${lv.boss.keys.length}`, lv.boss.rush && s[16] === lv.boss.keys.length - 1 ? '得冲着捅' : '再长也行') : goal ? T(lv.last ? '这扇门要' : '第六座要', lv.last ? `${num(lv.min)}以上` : '从靠手往外') : lv.big ? `${T('这座要')}<span class="slot">${ic('cut')}<span>一下割够 <b>${lv.big}</b> 只</span></span>` : T('门要的剑', lv.any ? '' : lv.key ? (L > 4 || r.want.length > 4 ? num(r.want.length) : '') : `${num(lv.min)}以上`));
    const len = goal && lv.min ? `<b>${L}/${lv.min}</b> 格` : num(L); put(this.mine, T('我的剑', len)); this.top.setAttribute('aria-label', ['我的剑 ' + len.replace(/<[^>]+>/g, ''), r.why || r.lack, r.cost].filter(Boolean).join('，'));
    const [, sr, , sl] = safe(), W = innerWidth, side = D.k === 'wd' || D.k === 'fl' ? Math.max(this.name.offsetLeft + this.name.offsetWidth, W - this.bMenu.offsetLeft) + (sm ? 8 : 14) : (sm ? 8 : 14) + Math.max(sl, sr), lab = Math.max(...[this.lock, this.mine].map((e) => { const w = [...e.children].filter((q) => !q.matches('.slot')).map((q) => q.offsetWidth); return D.k === 'fl' && e === this.mine ? w.reduce((a, c) => a + c + 5, -5) : Math.max(...w); })), pad = (sm ? 30 : 42) + (lv.boss ? (sm ? 62 : 84) : 0), room = Math.max(150, W - side * 2 - lab - pad); this.top.style.setProperty('--lab', lab + 'px'); this.top.style.setProperty('--z', D.z + 'px');
    const fresh = r.links.map((v, i) => !!this.lits && v !== this.lits[i] && (v === 'no' || !this.lits[i] || this.lits[i] === 'no')), last = goal && lv.last, free = !goal && !!lv.any, door = free || !goal && lv.big ? '' : last ? [...r.want, ...'-'.repeat(Math.max(0, lv.min - r.want.length))] : r.want;
    const o = { door, say: free && !bench ? '什么剑都行' : '', mine: my, ds: last && r.fit ? door.map(() => 'gold') : r.ds, ms: last && r.fit ? [...my].map(() => 'gold') : r.ms, n: r.n, want: goal ? [] : r.want, links: r.links, lack: r.lack, cost: r.cost, note: last && !r.fit ? '正好这一串' : '', room, z: D.z, only: bench || !goal && !!lv.big, open: goal && !lv.last, off: r.off, span: free && !bench ? 5 : 0 }, sig = JSON.stringify(o); this.lits = r.links; if (sig !== this.sigK) { this.sigK = sig; this.strip = duel({ ...o, fresh }); this.sw.innerHTML = this.strip.svg; } const q = this.strip; this.sw.style.minWidth = !goal && lv.big ? this.lock.querySelector('.slot').offsetWidth + 'px' : ''; this.top.classList.toggle('solo', !!bench); this.top.classList.toggle('split', !goal && !!lv.big);
    this.top.classList.toggle('fit', r.fit); if (r.fit && !this.fitOn) this.flash('sweep'); this.fitOn = r.fit; const on = !!r.why && !bench; this.why.classList.toggle('on', on); if (on) { if (this.why.dataset.t !== r.why) { this.why.dataset.t = r.why; this.why.innerHTML = `${chip(r.why, 'red')}`; } const x = this.sw.offsetLeft + (q.lay.m[Math.floor(r.at)] ?? 0) + (r.at % 1) * (q.lay.w[Math.floor(r.at)] ?? 0), w = this.top.offsetWidth; this.why.style.setProperty('--x', Math.max(this.why.offsetWidth / 2 + 6, Math.min(w - this.why.offsetWidth / 2 - 6, x)) + 'px'); this.why.style.setProperty('--p', x + 'px'); }
    this.mineK = my;
  }
  sword(lv, s) { this.lv = lv; this.cur = s; if (lv.boss && this.ph !== s[16]) { this.ph = s[16]; this.lock_(lv, s); return; } this.draw(); }
  /** 屏幕大小变了、名牌长短变了：剑条和提示条重新找地方 */
  size() {
    const D = lay(), r = this.root; for (const k of ['ph', 'fl', 'tl', 'wd']) r.classList.toggle(k, D.k === k); this.draw(); const W = innerWidth, gap = 14, l = this.low.offsetLeft + this.low.offsetWidth + gap, R = this.right.offsetWidth ? W - this.right.offsetLeft + gap : 0, side = Math.max(l, R), mid = W - l - Math.max(R, 14), up = D.k === 'ph' || D.k === 'tl' || mid < 340;
    // 两边的按钮中间放得下就放中间（尽量居中），放不下就搬到按钮上头，让开「抖」
    r.classList.toggle('tipup', up); const two = (g) => (W - side * 2 >= g ? [side, side] : [l, Math.max(R, 14)]), [a, b] = D.k === 'ph' ? [10, R ? R - 4 : 10] : up ? (W - R * 2 >= 480 ? [Math.max(R, 14), Math.max(R, 14)] : [14, Math.max(R, 14)]) : D.k === 'fl' ? [l, Math.max(R, 14)] : two(420); this.tipBox.style.left = a + 'px'; this.tipBox.style.right = b + 'px'; this.tipBox.style.setProperty('--up', this.low.offsetHeight + 'px'); this.hug();
  }
  /** 提示条的框贴着字：折好行以后量出最长那行，宽度写死。屏幕变了、换了话再量 */
  hug() { const p = this.tip.querySelector('p'); if (!p) return; p.style.width = ''; const W = document.createTreeWalker(p, NodeFilter.SHOW_TEXT), R = document.createRange(); let a = 1e9, b = 0; const see = (r) => { if (r.width > 1) { a = Math.min(a, r.left); b = Math.max(b, r.right); } }; while (W.nextNode()) { R.selectNodeContents(W.currentNode); for (const r of R.getClientRects()) see(r); } for (const e of p.querySelectorAll('.ab>i')) see(e.getBoundingClientRect()); if (b > a) p.style.width = Math.ceil(b - a) + 1 + 'px'; }
  flash(c) { this.top.classList.remove(c); void this.top.offsetWidth; this.top.classList.add(c); }
  grow(L) { this.flash('pop'); this.sword(this.G.play.lv, this.fake(L)); }
  fake(L) { const s = this.G.play.s.slice(); s[2] = L; const top = Math.max(0, ...this.G.play.pax.map((p) => p.slot)); s[3] = Math.min(s[3], top); return s; }
  /** 上一间走了几步；远征里是下一座什么样 */
  last(t) { if (this.trip) this.sign(t); else { this.st.textContent = t; this.size(); } }
  /** 「下一座」小牌：'下一座：割草，门要 8 格' */
  sign(t = '') { const [a, b = ''] = t.split('：'), [n, w = ''] = b.split('，'); this.next.innerHTML = t ? `<span>${b ? `<i><small>${a}</small><b>${n}</b></i>` : `<b>${a}</b>`}${w ? `<small>${w}</small>` : ''}</span>` : ''; this.next.classList.toggle('on', !!t); }
  steps(n) { if (this.trip) this.sign(this.ahead ?? ''); else { this.sign(); const t = n ? `${n} 步` : ''; if (this.st.textContent !== t) { this.st.innerHTML = t && ic('foot') + t; } } if (n) { this.quiet(); this.coach(null); } this.hideHint(); }
  /** 插剑的按钮：手里有剑写"插剑"，插着写"拔剑"，站的地方不对就暗着 */
  hold(lv, s) { this.bShk.classList.toggle('dim', !lv.shake || !step(lv, s, 5) && !s[3]); const put = (t) => { gemText(this.bThr, t); this.bThr.setAttribute('aria-label', t); }; if (!lv.plant) { put('甩'); this.bThr.classList.remove('dim', 'glow'); return; } const q = info(lv, s); put(q.sw ? '拔剑' : '插剑'); this.bThr.classList.toggle('dim', !step(lv, s, 4)); this.bThr.classList.toggle('glow', !!q.sw && !!step(lv, s, 4)); }
  /** 倒带该不该发亮：倒了，或者走死了，还有得倒 */
  beg() { this.bUndo.classList.toggle('glow', (!!this.isStuck || this.root.classList.contains('down')) && this.G.play?.left !== 0); }
  /** 走死了：锁孔当场变灰，说清为什么 */
  stuck(on, why = '') { if (on === this.isStuck) return; this.isStuck = on; this.top.classList.toggle('gone', on); if (on) { this.top.classList.remove('fit'); this.fitOn = false; this.G.audio.play('deny'); const out = this.trip && this.G.play.left === 0; this.tell(`<b>${why || '走到这儿，过不去了'}</b>。${out ? '倒带也用完了' : '倒带吧'}`, 'undo'); this.nudge(); if (this.trip) this.G.fallen(why || '走死了'); } this.beg(); }
  /** 一下割了几只，还差几只 */
  count(n, big) { this.tell(n >= big ? `一下 ${n} 只，够了` : `这一下 <b>${n} 只</b>，要一下 ${big} 只。零碎砍的不算`, 'cut'); }
  /** 剑尖正前头那只头上的小牌子。每帧都来，顺手把「抖」的进度也推一下 */
  sig(p) {
    const P = this.G.play; if (P?.peeking && P.reel?.length && this.bShk.classList.contains('held')) gemRing(this.bShk, Math.min(1, P.reelT % (P.reel.at(-1).t + .9) / P.reel.at(-1).t));
    if (!p) { if (this.sigOn) { this.sg.classList.remove('on'); this.sigOn = false; } return; } const { isle } = this.G.play, q = this.G.view.toScreen(isle.X(p[0]), 1.9, isle.Z(p[1])); this.sg.style.transform = `translate(${q.x.toFixed(1)}px,${q.y.toFixed(1)}px) translate(-50%,-100%)`; if (this.sigT !== p[2]) this.sg.firstChild.textContent = this.sigT = p[2]; if (!this.sigOn) { this.sg.classList.add('on'); this.sigOn = true; }
  }
  /** 头一座：一只手往该走的方向划，照着划一下就没了 */
  coach(a) { this.hand.className = 'hand' + (a === null ? '' : ' on d' + a); }
  /** 远征、拼剑台：有些按钮不一样 */
  mode(m) { this.trip = m === 'trip'; this.root.classList.toggle('trip', m === 'trip'); this.root.classList.toggle('benching', m === 'bench'); keySet(this.bRe, m === 'trip' ? { icon: 'exit', text: '结束这趟' } : { icon: 'redo', text: '重来' }); if (m !== 'trip') { this.want = ''; this.root.classList.remove('goal'); this.sign(); } }
  fit() { this.flash('hey'); }
  wrong() { this.flash('bad'); }
  opened() { if (!this.top.classList.contains('fit')) { this.top.classList.add('fit'); this.flash('sweep'); } }
  dead(on, how = '咬') { this.root.classList.toggle('down', on); this.beg(); if (!on) return; const left = this.G.play.left; this.tell(this.trip ? (left === 0 ? '剑断光了' : `剑断光了。倒带还有 ${left} 次`) : `被${how}倒了。${left === 0 ? '按「重来」再打一次' : '按「倒带」退一步，或者重来'}`, 'undo'); if (this.trip) this.G.fallen('剑断光了'); }
  undos(n) { keySet(this.bUndo, { num: n }); this.bUndo.classList.toggle('out', n === 0); this.beg(); this.size(); }
  snap() { this.flash('bad'); }
  nudge() { this.bUndo.classList.remove('jolt'); void this.bUndo.offsetWidth; this.bUndo.classList.add('jolt'); }
  /** 提示条。who：左边坐着谁（怪的字符）或者哪个图标，不给就从话里找 */
  show(html, who) { if (!html) { this.quiet(); return; } const t = html.replace(/<[^>]+>/g, ''), [, c] = TALK.map(([n, k]) => [t.indexOf(n), k]).filter(([i]) => i >= 0).sort((a, b) => a[0] - b[0])[0] ?? []; const w = who ?? c; this.tip.innerHTML = `${w ? (WHO[w] ? mon(w, { dir: false }) : ic(w)) : ''}<p>${html}</p>`; this.tip.classList.toggle('pic', !!w); this.hug(); this.tip.classList.add('on'); }
  tell(html, who) { this.show(html, who); }
  quiet() { this.tip.classList.remove('on'); }
  say(p, text) { const b = el('div', 'bub', bubble(text)); this.bub.append(b); const t0 = performance.now(), G = this.G, w = b.offsetWidth / 2 + 8; const go = () => { const t = performance.now() - t0; if (t > 1500 || !b.isConnected) { b.remove(); return; } const q = G.view.toScreen(p.wx ?? 0, p.wy ?? 1, p.wz ?? 0), x = Math.max(w, Math.min(innerWidth - w, q.x)); b.style.transform = `translate(${x}px,${q.y}px) translate(-50%,-100%) scale(${t < 120 ? t / 120 : 1})`; b.style.opacity = t > 1250 ? (1500 - t) / 250 : 1; requestAnimationFrame(go); }; go(); }
  hint(a, text) { this.show(text, 'hint'); if (a === null) return; if (a === 4 || a === 5) { (a === 5 ? this.bShk : this.bThr).classList.add('glow'); return; } const H = this.G.play.H, q = this.G.view.toScreen(H.x + [0, 1, 0, -1][a] * 2.1, 1, H.z + [-1, 0, 1, 0][a] * 2.1); this.arrow.style.left = q.x + 'px'; this.arrow.style.top = q.y + 'px'; this.arrow.style.setProperty('--r', a * 90 + 'deg'); this.arrow.classList.add('on'); }
  hideHint() { this.arrow.classList.remove('on'); this.bShk?.classList.remove('glow'); if (!this.G.play?.P) this.bThr?.classList.remove('glow'); }
  /** 摆一张卡。cls 里的 k-什么 是哪张卡，也记到根上，标题页要靠它把局内的东西收起来 */
  card(html, cls = '') { clearTimeout(this.bye); this.over.innerHTML = html; this.over.className = 'over on ' + cls; this.root.dataset.card = /k-(\w+)/.exec(cls)?.[1] ?? 'on'; }
  /** 收掉。淡完就清空：录像、光圈别在看不见的地方接着跑 */
  hideCard() { this.over.className = 'over'; delete this.root.dataset.card; for (const v of this.over.querySelectorAll('video')) v.pause(); clearTimeout(this.bye); this.bye = setTimeout(() => { if (!this.over.classList.contains('on')) this.over.innerHTML = ''; }, 260); }
  /** 键盘走到局内哪个钮上按回车、空格：跟手指点一下一样 */
  press(b) { if (b === this.bShk) { this.shk.on(); this.shk.off(true); return; } for (const k of ['pointerdown', 'pointerup']) b.dispatchEvent(new PointerEvent(k, { bubbles: true, cancelable: true })); }
}
