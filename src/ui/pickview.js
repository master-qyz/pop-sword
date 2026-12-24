// 停住划线时的界面：怪头顶挂着它是哪一招；底下三张牌就是三刀，当场演"穿完以后的样子"。
// 牌上写的和真得到的是同一个函数算的（play/stack.js 的 skewer），一点不差。
import { KINDS } from '../content/kinds.js';
import { KING, RANK, SIZE, shape } from '../play/stack.js';
import { fmtLen } from '../core/util.js';
import { icon } from './icons.js';
import { beads, kc, cap, KEYS } from './hud.js';
import { h, refs, setText, setCls, anim } from './dom.js';

const NTH = ['第一刀', '第二刀', '第三刀'];

export class PickView {
  constructor(ui) {
    this.ui = ui; const G = this.G = ui.G;
    this.el = h(`<div class="pick off">
      <div class="tags" data-r="tags"></div>
      <div class="ptag short" data-r="short"><b class="k"></b></div>
      <div class="cards" data-r="cards">${[0, 1, 2].map((i) => `<div class="pcard"><u>${NTH[i]}</u><div class="cb"></div></div>`).join('')}</div>
      <div class="extra k" data-r="extra"></div>
      <button class="go" data-r="go" tabindex="-1"><b class="k">穿</b><span data-r="key"></span></button>
    </div>`);
    const r = this.r = refs(this.el); ui.root.append(this.el); this.cards = [...r.cards.children]; this.items = [];
    r.go.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); G.input.setMode(e.pointerType === 'touch' ? 'touch' : 'mouse'); G.pick.go(); });
    G.bus.on('pick', (e) => this[e.phase]?.(e)); G.bus.on('pickline', () => this.draw());
    G.bus.on('state', ({ state }) => { if (!['pick', 'pause'].includes(state)) this.close(); });
  }
  close() { setCls(this.el, 'off', true); setCls(this.ui.root, 'picking', false); this.r.tags.textContent = ''; this.items.length = 0; }
  in() { setCls(this.el, 'off', false); setCls(this.el, 'aim', false); setCls(this.el, 'stab', false); setCls(this.ui.root, 'picking', true); this.q = []; this.r.cards.style.visibility = 'hidden'; const m = this.G.input.mode; this.r.key.innerHTML = m === 'touch' ? '' : cap((KEYS[m] ?? KEYS.mouse).dash); }
  aim() {
    const P = this.G.pick, box = this.r.tags; box.textContent = ''; this.items = P.list.map((o) => { const el = h(`<div class="ptag" style="${kc(o.k)}"><b class="k">${KINDS[o.k].title}</b></div>`); box.append(el); return { o, el, y: 1.9 * P.r }; });
    if (P.big) { const b = P.big, el = h(`<div class="ptag big ${b.ok ? 'ok' : ''}"><b class="k">${b.def.name}</b><span class="k">${b.ok ? '拔得动' : `要 ${fmtLen(b.need)} 米`}</span></div>`); box.append(el); this.items.push({ o: b, el, y: 5.4 * P.r, big: true }); }
    if (P.body) { const el = h('<div class="ptag foe"><b class="k"></b></div>'); box.append(el); this.items.push({ o: P.body, el, y: P.body.r * 2.2, boss: true }); this.bossEl = el; } else this.bossEl = null;
    this.r.cards.style.visibility = ''; setCls(this.el, 'aim', true); this.draw(); this.place();
  }
  stab() { setCls(this.el, 'aim', false); setCls(this.el, 'stab', true); this.r.tags.textContent = ''; this.items.length = 0; }
  end() { this.close(); }
  place() { const P = this.G.pick; for (const q of this.items) { const s = P.scr(q.o.x, q.o.z, q.y), t = `translate(${Math.round(s.x)}px,${Math.round(s.y)}px)`; if (t !== q.t) { q.t = t; q.el.style.transform = t; } } }
  /** 线变了：重写那几张变了的牌 */
  draw() {
    const G = this.G, P = G.pick, R = P.res; if (!R || P.phase === 'in') return;
    for (const q of this.items) if (q.big) setCls(q.el, 'hot', q.o.hot); else if (!q.boss) setCls(q.el, 'hot', q.o.hot);
    this.cards.forEach((n, i) => {
      const s = R.seats[i], d = R.diff.find((q) => q.i === i), key = `${s?.k}${s?.n}|${d?.from}|${d?.lost?.k}`; if (key === this.q[i]) return; this.q[i] = key;
      n.className = `pcard${s ? '' : ' none'}${d ? ' new' : ''}`; n._c = {}; n.style.cssText = s ? kc(s.k) : ''; const was = d ? (d.from ? shape(d.from).length : 0) : 0;
      n.lastChild.innerHTML = s ? `<b class="k ct">${KINDS[s.k].title}</b><p>${KINDS[s.k].say}</p><div class="bds">${beads(s.k, s.n)}</div><em class="k">${d && d.from ? `${d.from} → ${d.to}` : d ? `新来 ${d.to}` : s.n} 只${s.n >= KING ? '，成王' : ''}</em>` : `<b class="k ct">空着</b><p>串一种新的坐这儿</p>`;
      if (d) anim(n, [{ transform: 'translateY(-.6rem) scale(1.05)' }, { transform: 'none' }], 240);
    });
    const ex = []; if (R.pure) ex.push('清一色，白送一只'); for (const o of R.out) ex.push(`${KINDS[o.k].title}坐不下，化成剑`); if (R.spare) ex.push(`剑 +${(R.spare * G.crew.spareLen).toFixed(1)} 米`); if (P.big?.hot && P.big.ok) ex.push(`${P.big.def.power}归你`); setText(this.r.extra, ex.join('　'));
    if (this.bossEl) { setText(this.bossEl.firstChild, P.bossHit ? `掉 ${Math.round(P.bleed * 100)}% 血` : '捅到它也算'); setCls(this.bossEl, 'hot', P.bossHit); }
    setCls(this.r.go, 'none', !P.hot.length && !P.bossHit);
  }
  update() {
    const P = this.G.pick; if (P.phase !== 'aim') return; this.place();
    const s = P.over > 0.05 ? { d: P.over, x: P.tip.x + Math.sin(P.q.a) * P.over, z: P.tip.z + Math.cos(P.q.a) * P.over } : P.short ? { d: P.short.e, x: P.short.o.x, z: P.short.o.z } : null; setCls(this.r.short, 'on', !!s && s.d < 3 * P.r + 1);
    if (s) { const p = P.scr(s.x, s.z, 0.1); this.r.short.style.transform = `translate(${Math.round(p.x)}px,${Math.round(p.y)}px)`; setText(this.r.short.firstChild, `差 ${Math.max(0.1, s.d).toFixed(1)} 米`); }
  }
}
