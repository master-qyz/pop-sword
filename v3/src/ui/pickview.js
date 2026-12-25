// 停住划线时的界面：怪头顶挂着它是哪一招；底下三张牌就是三刀，当场演"穿完以后的样子"。
// 牌上写的和真得到的是同一个函数算的（play/stack.js 的 skewer），一点不差。
import { KINDS } from '../content/kinds.js';
import { RANK, shape } from '../play/stack.js';
import { clamp } from '../core/util.js';
import { icon } from './icons.js';
import { beads, kc, cap, KEYS } from './hud.js';
import { h, refs, setText, setCls, setVar, setScaleX, anim, SHAKE } from './dom.js';

const NTH = ['第一刀', '第二刀', '第三刀'];
const TO = '<svg class="to" viewBox="0 0 12 14"><path d="M2 2L10 7L2 12Z" fill="#fff" stroke="#1d1238" stroke-width="3" stroke-linejoin="round" paint-order="stroke"/></svg>';
/** 分三瓣的心，亮着 n 瓣：法棍吃掉的那只算进去以后攒到第几瓣，三瓣满了回一颗 */
const petals = (n) => `<i class="petal" style="--n:${n}">${icon('heart')}${icon('heart')}<svg class="ic" viewBox="0 0 64 64"><path d="M32 33V17M32 33L49 44M32 33L15 44" fill="none" stroke="#1d1238" stroke-width="5"/></svg></i>`;
/** n 只里最大的那只是几级 */
const top = (n) => (n > 0 ? shape(n)[0] : -1);

export class PickView {
  constructor(ui) {
    this.ui = ui; const G = this.G = ui.G;
    this.el = h(`<div class="pick off">
      <div class="tags" data-r="tags"></div>
      <div class="ptag short" data-r="short"><b class="k"></b></div>
      <div class="pbar"><div class="cards" data-r="cards">${NTH.map((s) => `<div class="pcard"><i class="old"></i><div class="face"></div><u>${s}</u><i class="pure k">清一色 +1</i></div>`).join('')}</div>
      <button class="thru" data-r="go" tabindex="-1"><b class="k">穿</b><span data-r="key"></span></button></div>
      <div class="king" data-r="king"><i></i><b class="k"></b></div>
    </div>`);
    const r = this.r = refs(this.el); ui.root.append(this.el); this.items = []; this.cards = [...r.cards.children].map((el) => ({ el, old: el.children[0], face: el.children[1], key: null }));
    r.go.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); G.input.setMode(e.pointerType === 'touch' ? 'touch' : 'mouse'); if (G.pick.phase === 'stab') G.pick.skip = true; else G.pick.go(); });
    G.bus.on('pick', (e) => this[e.phase]?.(e)); G.bus.on('pickline', () => this.draw()); G.bus.on('inputmode', () => this.keycap());
    G.bus.on('state', ({ state }) => { if (!['pick', 'pause'].includes(state)) this.close(); });
  }
  close() { setCls(this.el, 'off', true); setCls(this.ui.root, 'picking', false); this.r.tags.textContent = ''; this.items.length = 0; }
  keycap() { const m = this.G.input.mode; this.r.key.innerHTML = m === 'touch' ? '' : cap((KEYS[m] ?? KEYS.mouse).dash); }
  /** 盘面能用的那块屏幕（像素）：牌以上，让开暂停；手机横着拿时牌在左边一列 */
  room() {
    const W = innerWidth, u = this.ui.u, box = (n) => n.getBoundingClientRect(), c = box(this.r.cards), g = box(this.r.go), p = box(this.ui.hudView.r.pause), say = this.G.pick.demo ? 1 : 0, m = Math.max(u * 0.8, W - p.right - u * 0.5); // 暂停键离右边多远，安全区就有多宽
    if (this.ui.root.classList.contains('short')) return { x0: c.right + u * 1.4, x1: g.left - u * 0.2, y0: p.top + u * 0.9, y1: g.bottom - u * (0.4 + say * 2.4) };
    return { x0: m, x1: W - m, y0: this.ui.portrait ? p.bottom + u : p.top + u * 0.9, y1: c.top - u * (2 + say * (this.ui.portrait ? 4.5 : 3)) };
  }

  // ———————————— 一次停的几个阶段 ————————————
  in() {
    for (const c of ['aim', 'stab', 'off']) setCls(this.el, c, false); setCls(this.ui.root, 'picking', true); this.keycap(); setCls(this.r.king, 'on', false);
    const lock = this.G.stats.rule.seats < 3; this.cards.forEach((c, i) => { c.key = null; c.n = 0; setCls(c.el, 'lock', lock && i === 1); }); // 只住得下两种的剑没有第二刀的座位
  }
  aim() {
    const P = this.G.pick, box = this.r.tags; box.textContent = ''; this.items = P.list.map((o) => { const el = h(`<div class="ptag" style="${kc(o.k)}"><b class="k"></b></div>`); box.append(el); return { o, el, y: 1.7 * P.r }; });
    if (P.big) { const b = P.big, d = b.def, lack = b.need - this.G.sword.len, el = h(`<div class="ptag big ${b.ok ? 'ok' : ''}">${b.ok ? '' : `<b class="k">差 ${Math.max(0.1, lack).toFixed(1)} 米</b>`}<${b.ok ? 'b' : 'span'} class="k">${icon(d.icon)}${d.power}</${b.ok ? 'b' : 'span'}></div>`); box.append(el); this.items.push({ o: b, el, y: 0, dz: b.r * 1.15, big: true }); }
    if (P.body) { const el = h('<div class="ptag foe"><div class="fbar"><i></i><u></u></div><b class="k"></b></div>'); box.append(el); this.boss = { el, bar: el.querySelector('i'), cut: el.querySelector('u'), text: el.lastChild }; this.items.push({ o: { x: P.body.x, z: P.body.z - P.body.r * 1.2 }, el, y: P.body.r * 0.5, boss: true }); } else this.boss = null;
    setCls(this.el, 'aim', true); this.draw(true); this.place(); this.cards.forEach((c, i) => anim(c.el, [{ transform: 'translateY(14rem)' }, { transform: 'none' }], 260, { delay: i * 45, fill: 'backwards', easing: 'cubic-bezier(.2,1.3,.5,1)' }));
  }
  stab() { setCls(this.el, 'aim', false); setCls(this.el, 'stab', true); this.r.tags.textContent = ''; this.items.length = 0; }
  /** 穿过一只：归它的那张牌跟着蹦一下 */
  hit({ o }) { const i = this.G.pick.res.seats.findIndex((s) => s?.k === o.k); if (i >= 0) anim(this.cards[i].el, [{ transform: 'translateY(-.7rem) scale(1.07)' }, { transform: 'none' }], 200); }
  /** 抱成更大的：那张牌上盖个大戳；抱成王，整个屏幕都知道 */
  grow({ r }) {
    for (const d of this.G.pick.res.diff) { const t = top(d.to); if (!d.k || t < 1 || t <= top(d.from)) continue; const c = this.cards[d.i], n = h(`<b class="k stamp s${t}">${RANK[t]}</b>`); c.face.append(n); anim(n, [{ transform: 'scale(4) rotate(-20deg)', opacity: 0 }, { transform: 'scale(.9) rotate(-8deg)', opacity: 1, offset: 0.6 }, { transform: 'scale(1) rotate(-8deg)' }], 300, { easing: 'ease-in' }); anim(c.el, SHAKE, 320, { easing: 'linear', delay: 180 }); if (t === 3) { this.r.king.style.cssText = kc(d.k); setText(this.r.king.lastChild, `${KINDS[d.k].title}王`); } }
    if (r === 3) { const k = this.r.king; k.classList.remove('on'); void k.offsetWidth; k.classList.add('on'); (k._c ??= {}).on = true; }
  }
  end() { this.close(); }

  // ———————————— 画 ————————————
  /** 标签跟着怪走，但不许跑出能用的那块地方 */
  place() {
    const P = this.G.pick, u = this.ui.u, R = this.room(), disc = P.r * innerHeight / (P.D * Math.tan(this.G.view.camera.fov * Math.PI / 360)); setVar(this.r.tags, '--fs', `${clamp(disc * 0.32, u * 0.95, u * 1.5).toFixed(1)}px`); // 盘子小，字也小，免得一个压着一个
    for (const q of this.items) {
      const s = P.scr(q.o.x, q.o.z + (q.dz ?? 0), q.y), half = q.big ? 5.5 * u : q.boss ? 7 * u : 0; if (half) { s.x = clamp(s.x, R.x0 + half, R.x1 - half); s.y = clamp(s.y, R.y0 + (q.boss ? 3.2 : 1.8) * u, R.y1 - u); } const t = `translate(${Math.round(s.x)}px,${Math.round(s.y)}px)`; if (t !== q.t) { q.t = t; q.el.style.transform = t; }
    }
  }
  /** 线变了：重写变了的那几张牌、那几个标签 */
  draw(fresh) {
    const G = this.G, P = G.pick, R = P.res; if (!R || P.phase !== 'aim') return; const spare = `${icon('grow')}+${G.crew.spareLen.toFixed(1)}米`;
    for (const { o, el, big, boss } of this.items) {
      setCls(el, 'hot', boss ? P.bossHit : o.hot); if (big || boss) continue; const no = o.hot && o.no, eat = o.hot && o.eaten, s = no ? 1 : eat ? 2 : 0; setCls(el, 'no', no || eat); // 坐不下的、被剑吃掉的，标签直接换成你会得到的东西
      if (el._s !== s) { el._s = s; el.firstChild.innerHTML = no ? spare : eat ? petals(Math.min(3, (G.run.ate ?? 0) + 1)) : KINDS[o.k].title; }
    }
    if (this.boss) { const b = this.boss, f = P.boss.frac, d = Math.min(f, P.bleed); setScaleX(b.bar, f); b.cut.style.left = `${(f - d) * 100}%`; b.cut.style.width = `${d * 100}%`; setText(b.text, P.bossHit ? `掉 ${Math.round(P.bleed * 100)}% 血` : ''); }
    this.cards.forEach((c, i) => this.card(c, R.seats[i], R.diff.find((q) => q.i === i), R, fresh)); setCls(this.r.go, 'none', !P.hot.length && !P.bossHit);
  }
  card(c, s, d, R, fresh) {
    const lost = d?.lost, pure = R.pure && d?.to > 0, key = `${s?.k}${s?.n}|${d?.from}|${lost?.k}`; setCls(c.el, 'sole', pure); if (key === c.key) return; const kick = c.key !== null && !fresh; c.key = key;
    c.el.style.cssText = s ? kc(s.k) : ''; for (const [n, on] of [['none', !s], ['new', d], ['swap', lost]]) setCls(c.el, n, !!on);
    c.face.innerHTML = s ? `<b class="k ct">${KINDS[s.k].title}</b><em class="k">${d?.from ? `<s>${d.from}</s>${TO}` : ''}${s.n}<small>只</small></em><div class="bds">${beads(s.k, s.n)}</div>${d && !d.from ? `<p>${KINDS[s.k].say}</p>` : ''}` : '<b class="k ct">空着</b>';
    // 第四种挤进来：旧的那张打着叉，从后头露出半截
    if (lost) { c.old.style.cssText = kc(lost.k); c.old.innerHTML = `<b class="k">${KINDS[lost.k].title}</b><span class="bds">${beads(lost.k, lost.n)}</span>`; }
    if (!d || !kick) return; const up = d.k && top(d.to) > top(d.from) && top(d.to) > 0;
    if (lost) { anim(c.old, [{ transform: 'translateY(6rem) rotate(0) scale(1.9)' }, { transform: 'translateY(6rem) rotate(0) scale(1.9)', offset: 0.35 }, { transform: 'none' }], 420); anim(c.face, [{ transform: 'scaleX(0)' }, { transform: 'scaleX(0)', offset: 0.45 }, { transform: 'none' }], 420); }
    else anim(c.el, [{ transform: 'translateY(-.8rem) scale(1.06)' }, { transform: 'none' }], 220);
    if (d.from || up) { const L = [...c.face.querySelectorAll('.bd')], n0 = shape(d.from); L.forEach((n, i) => { const r = +n.dataset.r; if (r > 0 && up && r === top(d.to) && i === 0) { n.classList.add('up'); anim(n, [{ transform: 'scale(2.1)' }, { transform: 'scale(.9)', offset: 0.6 }, { transform: 'none' }], 340); } else if (i >= n0.length) anim(n, [{ transform: 'translateY(-2.4rem)', opacity: 0 }, { transform: 'none', opacity: 1 }], 220); }); }
  }
  update() {
    const P = this.G.pick; if (P.phase !== 'aim') return; this.place();
    // 差多少米：拖过头了，写手指那头还差多少；没拖，写剑尖前头那一只还差多少
    const s = P.short, far = P.over > 0.05 ? P.over : 0, d = s && (!far || s.e < far) ? s.e : far, on = d > 0.04 && !(P.demo && !far), f = P.L + (far || d) * 0.5; setCls(this.r.short, 'on', on);
    if (on) { const p = P.scr(P.q.x + Math.sin(P.q.a) * f, P.q.z + Math.cos(P.q.a) * f, 0.1), side = Math.abs(Math.sin(P.q.a)) > 0.7 ? [0, 1.9] : [p.x > innerWidth * 0.75 ? -4 : 4, 0], u = this.ui.u; this.r.short.style.transform = `translate(${Math.round(p.x + side[0] * u)}px,${Math.round(p.y + side[1] * u)}px)`; setText(this.r.short.firstChild, `差 ${Math.max(0.1, d).toFixed(1)} 米`); }
  }
}
