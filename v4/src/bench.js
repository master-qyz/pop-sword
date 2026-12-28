// 拼剑台：一座没有门的岛，剑上串谁、脸朝哪、谁先谁后，自己拼，拼完抖一下看看。
// 底下一块面板：怪架子、剑、现成搭配。手机上剑搬到顶上那条石板里，面板只留两行。样子在 css/bench.css，零件从 ui.js 拿。
import { monURL, ic, key, keySet, dot, chip, sword, cellsOf, WHO } from './ui.js';
import { lay } from './hud.js';
import { CAP } from './rules.js';
// 每种怪的四个朝向（剑尖朝右画）：外、右手边、朝你、左手边。没有脸的只有一个
const KIN = [['6248', '野猪'], ['LKJI', '弹簧蛙'], ['o', '吸盘'], ['>v<^', '火舌'], ['g', '鬼'], ['i', '冰墩'], ['s', '果冻']], FACE = ['脸朝外', '脸朝右手边', '脸朝你', '脸朝左手边'];
const ROWS = ['                          ', '   ...........#........   ', '  ......................  ', '  ...sss.........sss....  ', '  ...sss.........sss....  ', '  ......................  ', '  ......................  ', '  #.......@............#  ', '  ......................  ', '  ...ss.........~~.sss..  ', '  ...ss.........~~.sss..  ', '   ............#.......   ', '                          '];
// 一抖出去，路上串四只、割十六只
const FIVE = ['                    ',' .................. ',' .................. ',' .................# ',' ...s..........ssss ',' ..............s8ss ',' ..............ssss ',' ..............ssss ',' @.......8.4.2.L#.. ',' .................. ',' .................. ','                    '];
// 名字、串着谁、哪张图、剑多长、人站哪（站的地方是一格格试出来的：抖完落得稳，路上还有东西砍）
const SETS = [['一抖十六只', '6', FIVE, 6], ['先抓后冲', 'o8', , , [14, 11]], ['先冲后抓', '8o', , , [12, 10]], ['脸朝外', '6'], ['脸朝你', '4', , , [18, 7]], ['撑杆', 'o-L', , , [14, 11]], ['冲、蹦、转', '6L-o2', , , [2, 9]], ['空剑', '']];
const LONG = 12, lenOf = ([, st, , L]) => L ?? Math.max(7, st.length + 1), rowsOf = ([, , rows, , at]) => rows ?? (at ? ROWS.map((r, y) => { const q = r.replace('@', '.'); return y === at[1] ? q.slice(0, at[0]) + '@' + q.slice(at[0] + 1) : q; }) : ROWS);
const make = (h) => { const e = document.createElement('div'); e.innerHTML = h; return e.firstElementChild; }, kin = (c) => KIN.find((r) => r[0].includes(c));
export class Bench {
  constructor(G) {
    this.G = G; this.on = false; this.low = false; this.rest = 0; this.age = 0;
    this.el = make(`<section class="bench panel" aria-label="拼剑台"><div class="paper"><div class="bn-kin">${KIN.map((q, i) => { const w = WHO[q[0][0]][0]; return `<button type="button" class="bn-add bn-${w}" data-add="${i}" aria-label="串一只${q[1]}"><img src="${monURL(w)}" alt="" draggable="false"><b>${q[1]}</b></button>`; }).join('')}</div><div class="bn-tray"><div class="bn-rail scroll"></div><div class="bn-ops">${key({ icon: 'pop', text: '去掉一只', attr: 'data-k="pop"' })}${key({ icon: 'gap', text: '空一格', attr: 'data-k="gap"' })}<div class="bn-len">${dot({ icon: 'minus', label: '剑短一格', attr: 'data-k="short"' })}<span></span>${dot({ icon: 'plus', label: '剑长一格', attr: 'data-k="long"' })}</div></div></div><div class="bn-sets scroll"><em>照着来：</em>${SETS.map((q, i) => `<button type="button" class="bn-pick" data-set="${i}">${q[0]}</button>`).join('')}</div></div></section>`);
    this.bar = make('<div class="benchbar"></div>'); const $ = (q) => this.el.querySelector(q); [this.tray, this.rail, this.ops, this.sets, this.len] = ['.bn-tray', '.bn-rail', '.bn-ops', '.bn-sets', '.bn-len>span'].map($); G.hud.root.append(this.bar, this.el);
    for (const e of [this.el, this.bar]) { e.addEventListener('pointerdown', (ev) => ev.stopPropagation()); e.addEventListener('click', (ev) => this.click(ev)); } for (const e of [this.rail, this.sets]) e.addEventListener('scroll', () => this.edge(e), { passive: true });
    this.take(1);
  }
  get lim() { return Math.min(CAP, this.L); }
  /** 用第 i 套现成的 */
  take(i) { const q = SETS[i]; this.st = q[1]; this.L = lenOf(q); this.rows = rowsOf(q); this.at = i; this.sel = this.last(); this.cur = this.free(this.sel); }
  /** 最后串着的那只在第几格；一只没有就 -1 */
  last() { let i = this.st.length; while (i > 0 && this.st[i - 1] === '-') i--; return i - 1; }
  /** 从第 i 格往后找头一个空着的，后头没有就从靠手找起，全满了回 -1 */
  free(i) { const no = (j) => j < this.lim && (this.st[j] ?? '-') === '-'; for (let j = i + 1; j < this.lim; j++) if (no(j)) return j; for (let j = 0; j <= i; j++) if (no(j)) return j; return -1; }
  /** 现在这把剑正好是哪一套；都不是就 -1。同一把剑有两套的，先认刚才按的那套 */
  which() { const same = (q) => q[1] === this.st && lenOf(q) === this.L && (q[2] ?? ROWS) === (this.rows === FIVE ? FIVE : ROWS); return this.at >= 0 && same(SETS[this.at]) ? this.at : SETS.findIndex(same); }
  open() { this.on = true; this.low = false; this.rest = 0; const { hud } = this.G; hud.mode('bench'); keySet(hud.bRe, { icon: 'home', text: '回原处' }); keySet(hud.bMenu, { icon: 'exit', text: '出去' }); hud.root.classList.remove('live', 'duck'); this.layout(true); this.sets.scrollLeft = 0; this.G.pads(); this.put('把怪一只只串上去，<b>按住「抖」</b>先看它要怎么走，松手才算'); }
  off() { if (!this.on) return; this.on = false; const { hud } = this.G; hud.mode(''); keySet(hud.bMenu, { icon: 'isle', text: '选岛' }); hud.root.classList.remove('live', 'duck'); this.G.pads(); }
  click(ev) {
    const { G } = this, b = ev.target.closest('button'); if (G.play.busy || G.lock) return; let i = -1;
    if (!b) { if (!this.lay || !ev.target.closest('.bn-rail')) return; const x = ev.clientX - this.rail.firstElementChild.getBoundingClientRect().left; i = this.lay.e.findIndex((e, k) => x >= e && x < this.lay.e[k + 1]); if (i < 0 || i >= this.lim || (this.st[i] ?? '-') !== '-') return; } else if (b.disabled) return;
    G.audio.unlock(); G.audio.play('click'); if (b) { if (ev.detail) b.blur(); this.press(b.dataset); } else { this.cur = i; this.draw(); }
  }
  press({ add, slot, set, k }) {
    const S = [...this.st]; let say = '', pop = -1;
    if (add !== undefined) { const i = this.cur, q = KIN[add]; if (i < 0 || i >= this.lim) say = '剑上串满了'; else { while (S.length < i) S.push('-'); S[i] = q[0][0]; this.sel = pop = i; say = `${q[1]}串在第 ${i + 1} 格${q[0].length > 1 ? '，再点它一下转个脸' : ''}`; } }
    else if (slot !== undefined) { const i = +slot, q = kin(S[i]); if (!q) return; this.sel = pop = i; if (q[0].length > 1) { const f = (q[0].indexOf(S[i]) + 1) % 4; S[i] = q[0][f]; say = `${q[1]}${FACE[f]}`; } else say = `${q[1]}没有朝向`; }
    else if (set !== undefined) { this.take(+set); this.put(SETS[set][2] ? '一只野猪出去，路上再串四只，挨个接着使劲。按「抖」' : SETS[set][0]); this.show(this.sets, this.sets.querySelector('.on')); return; }
    else if (k === 'pop') { const i = this.sel >= 0 ? this.sel : this.last(); if (i < 0) return; S[i] = '-'; while (S.at(-1) === '-') S.pop(); this.st = S.join(''); this.sel = this.last(); this.cur = i; this.put(''); return; }
    else if (k === 'gap') { const j = this.free(this.cur); if (this.cur < 0 || j <= this.cur) return; this.cur = j; this.put('空一格，那一格是刃'); return; }
    else if (k === 'long') this.L = Math.min(LONG, this.L + 1); else if (k === 'short') this.L = Math.max(Math.max(1, S.length), this.L - 1); else if (k === 'home') { this.put('回到原处'); return; } else if (k === 'out') { this.G.menu(); return; }
    this.st = S.join(''); if (add !== undefined && pop >= 0 || this.cur < 0 || this.cur >= this.lim) this.cur = this.free(this.last()); this.put(say, pop);
  }
  put(say, pop = -1) { const G = this.G; this.at = this.which(); this.age = 0; G.play.load({ id: 900, no: '台', name: '拼剑台', rows: this.rows, d: 1, L: this.L, st: this.st.replace(/-+$/, ''), any: 1, shake: 1, thr: 1, tip: say || '按住「抖」先看，松手才算', free: 1 }); this.draw(pop); }
  /** 屏幕换了：剑和那几个钮放面板里（平板），还是放顶上那条石板里（手机。横着的顶上窄，几个钮留在底下那排） */
  layout(force = false) { const { k, z } = lay(), sm = k === 'ph' || k === 'fl', id = `${k} ${innerWidth} ${innerHeight}`; if (id === this.fitted && !force) return; this.fitted = id; if (k === 'ph') this.bar.append(this.rail, this.ops); else if (sm) { this.bar.append(this.rail); this.sets.prepend(this.ops); } else { this.tray.append(this.rail, this.ops); } this.tray.hidden = sm; for (const b of this.ops.querySelectorAll('.btn:not(.dot)')) { b.classList.toggle('key', k === 'wd'); b.classList.toggle('sm', k !== 'wd'); } this.z = { wd: z > 40 ? 56 : 50, tl: 54, ph: 42, fl: 38 }[k]; this.draw(); }
  /** 镜头给顶上的条子、底下的面板留多少。横屏面板降下去的时候岛可以大一点；竖屏的岛是宽度卡着，镜头就不动了 */
  pads(D) { this.layout(); const H = innerHeight, rest = H - this.el.offsetTop; return { top: D.top + { wd: D.z > 40 ? -48 : -40, tl: -42, ph: 80, fl: -30 }[D.k], low: this.low && D.k === 'wd' ? Math.min(rest, 215) : this.low && D.k === 'fl' ? 40 : rest + { wd: 22, tl: 24, ph: 24, fl: 12 }[D.k] }; }
  /** 每帧来一次：按住「抖」、抖着的时候面板降下去；手里的剑跟台上拼的不一样了（砍长了、串上了），顶上换成手里那把 */
  update(dt) {
    if (!this.on) return; const { play: P, hud } = this.G, C = hud.root.classList, held = P.peeking || hud.bShk.classList.contains('held') && !hud.bShk.classList.contains('dim'), run = P.busy && (this.low || P.path.at(-1) === 5); if (run) this.rest = 0.5; else if (!held) this.rest -= dt;
    const low = held || run || this.low && this.rest > 0; if (low !== this.low) { this.low = low; if (!low) this.rest = 0; C.toggle('duck', low); this.G.pads(); this.G.view.fit(this.G.view.box); }
    const live = hud.mineK !== this.st.padEnd(this.L, '-'); if (live !== C.contains('live')) { C.toggle('live', live); if (live) hud.draw(); } this.age += dt; if (this.age > 3.5 && this.age - dt <= 3.5 && C.contains('fl') && !P.path.length) hud.quiet();
  }
  edge(e) { const m = e.scrollWidth - e.clientWidth; e.classList.toggle('bn-ml', m > 4 && e.scrollLeft > 4); e.classList.toggle('bn-mr', m > 4 && e.scrollLeft < m - 4); }
  /** pop：哪一格刚动过，蹦一下 */
  draw(pop = -1) {
    if (!this.on) return; const { rail, z, L, sel, cur } = this, cells = this.st.padEnd(L, '-'), big = (i) => !!WHO[cells[i]] || i === cur, nb = [...cells].filter((_, i) => big(i)).length, tap = 46, pad = parseFloat(getComputedStyle(rail).paddingLeft) || 0, room = rail.clientWidth - pad * 2 - z * 1.54 - 5; let cb = room / L, cm = cb; if (cb < tap) { cm = tap; cb = L > nb ? Math.max(12, (room - nb * cm) / (L - nb)) : tap; } cb = Math.min(cb, z * 1.14); cm = Math.min(cm, Math.max(tap, z * 1.14));
    const want = [...cells].map((_, i) => (i === cur ? 's' : '')), q = this.lay = cellsOf(L, { cb, cm, big, tips: [L - 1], z }), D = (i) => Math.min(q.w[i] * .94, z * .94), px = (v) => v.toFixed(1) + 'px', at = (i, w) => `left:${px(q.m[i] - w / 2)};width:${px(w)}`;
    rail.innerHTML = `<div class="bn-on-sword" style="width:${px(q.e[L] + 4)};--d:${px(D(Math.max(0, sel)))}">${sel >= 0 ? `<i class="bn-ring" style="left:${px(q.m[sel])}"></i>` : ''}${sword({ cells, z, cb, cm, want })}${[...cells].map((c, i) => { const r = kin(c); return r ? `<button type="button" class="bn-cell ${i === sel ? 'on' : ''}" data-slot="${i}" style="${at(i, Math.max(44, q.w[i]))}" aria-label="第 ${i + 1} 格${r[1]}${r[0].length > 1 ? '，点一下转个脸' : ''}">${i === sel && r[0].length > 1 ? `<i class="bn-turn">${ic('turn')}</i>` : ''}</button>` : ''; }).join('')}${cur >= 0 ? `<i class="bn-here" style="${at(cur, D(cur))}"></i>` : ''}${this.st ? '' : `<span class="bn-none" style="left:${px((q.e[Math.min(1, L - 1)] + q.e[L]) / 2)}">${chip('剑上还空着')}</span>`}</div>`;
    if (pop >= 0) rail.querySelector(`.md[data-i="${pop + 1}"]`)?.classList.add('new');
    this.len.innerHTML = `<small>剑长</small><i><b>${L}</b> 格</i>`; const can = { pop: this.last() >= 0, gap: cur >= 0 && this.free(cur) > cur, short: L > Math.max(1, this.st.length), long: L < LONG }; for (const b of this.ops.querySelectorAll('[data-k]')) b.disabled = !can[b.dataset.k];
    const on = this.which(); for (const b of this.sets.querySelectorAll('.bn-pick')) { const y = +b.dataset.set === on; b.classList.toggle('on', y); b.setAttribute('aria-pressed', y); }
    const s = rail.querySelector('.bn-cell.on') ?? rail.querySelector('.bn-here'); if (s) this.show(rail, s, s.parentNode); this.edge(rail); this.edge(this.sets);
  }
  /** 横滑的一排里，把这个露出来 */
  show(box, e, from = box) { const m = box.scrollWidth - box.clientWidth; if (m <= 0) return; const x = e.offsetLeft + (from === box ? 0 : from.offsetLeft), w = e.offsetWidth; if (x - 40 < box.scrollLeft) box.scrollLeft = x - 40; else if (x + w + 50 > box.scrollLeft + box.clientWidth) box.scrollLeft = x + w + 50 - box.clientWidth; }
}
