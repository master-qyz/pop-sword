// 标题与局外面板：标题、剑压、兵器架、设置、怎么玩。
import { ENEMIES } from '../content/enemies/index.js';
import { KINDS } from '../content/kinds.js';
import { PRESS } from '../content/press.js';
import { STAGES } from '../content/stages/index.js';
import { SWORDS, swordList, canBuy } from '../content/swords.js';
import { ease, damp, fmtLen } from '../core/util.js';
import { diagram, ruleArt } from './diagrams.js';
import { icon } from './icons.js';
import { chip, dexCount, dexNew } from './journey.js';
import { logoSvg, growBlade } from './logo.js';
import { drawSword } from './swordart.js';
import { KEYS, cap } from './hud.js';
import { h, setText, setCls, anim, esc, SHAKE, POP, fmtTime } from './dom.js';

// ———————————— 公用 ————————————
/** 面板页眉：返回 + 斜切大标题 + 金币 */
export function head(ui, title, sub, coins = true) {
  const G = ui.G, n = h(`<header class="head"><div class="ht"><h1 class="k">${esc(title)}</h1>${sub ? `<p>${esc(sub)}</p>` : ''}</div>${coins ? `<div class="purse">${icon('coin')}<b class="k">${G.save.data.coins}</b></div>` : ''}</header>`);
  n.prepend(ui.backBtn());
  const b = n.querySelector('.purse b'); let shown = G.save.data.coins;
  n.tick = (dt) => { if (!b) return; const v = G.save.data.coins; shown = Math.abs(shown - v) < 1 ? v : damp(shown, v, 9, dt); setText(b, String(Math.round(shown))); };
  n.bump = () => b && anim(b, POP, 260);
  return n;
}
/** 从某个节点迸出火花 */
function sparks(ui, at, colors = ['#ffe14a', '#ff8a2b', '#fff'], n = 16) {
  const a = at.getBoundingClientRect(), x = a.left + a.width / 2, y = a.top + a.height / 2;
  for (let i = 0; i < n; i++) {
    const s = h(`<i class="spk" style="left:${x}px;top:${y}px;background:${colors[i % colors.length]}"></i>`); ui.panelBox.append(s);
    const g = Math.random() * 6.28, d = (4 + Math.random() * 8) * ui.u, an = anim(s, [{ transform: `rotate(${g}rad) translateX(0) scaleX(.6)`, opacity: 1 }, { transform: `rotate(${g}rad) translateX(${d}px) scaleX(1.6)`, opacity: 0 }], 320 + Math.random() * 260, { easing: 'cubic-bezier(.1,.8,.4,1)' });
    if (an) an.onfinish = () => s.remove(); else s.remove();
  }
}
/** 选一个镜头不被树挡住的方位角 */
function clearYaw(G, prefer, dist) {
  const o = G.hero; let best = prefer, bs = 1e9;
  for (let i = 0; i < 12; i++) {
    const a = prefer + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 0.5; let s = Math.abs(a - prefer) * 0.4;
    for (const p of G.world.props) { if (!p.alive || p.def.tier === 0) continue; const dx = p.x - o.x, dz = p.z - o.z, f = dx * Math.sin(a) + dz * Math.cos(a), w = Math.abs(dx * Math.cos(a) - dz * Math.sin(a)); if (f > 0.5 && f < dist + 3 && w < f * 0.45 + 1.5 + p.r) s += 1; }
    if (s < bs) { bs = s; best = a; }
  }
  return best;
}
/** 以主角为主体的镜头；sx / sy 把主角推向屏幕右侧 / 下方（米）。绕不开的高东西先收起来，免得半透明的残影罩在人身上 */
function heroShot(G, yaw, { dist, pitch, sx = 0, sy = 0, k = 3 }) {
  const o = G.hero, s = Math.sin(yaw), c = Math.cos(yaw); for (const p of G.world.props) { const f = (p.x - o.x) * s + (p.z - o.z) * c; if (p.alive && p.batch && p.def.tier > 0 && f > 1.5 && f < dist + 2 && Math.abs((p.x - o.x) * c - (p.z - o.z) * s) < p.r + 1.4 + f * 0.12) p.batch.hide(p.i); }
  G.view.override = { x: o.x - Math.cos(yaw) * sx, y: 1.3 + sy, z: o.z + Math.sin(yaw) * sx, dist, pitch, yaw, k };
}

// ———————————— 标题 ————————————
/** 兵器架按钮上的小字：能买了就喊一声，差一点就报差多少 */
export function rackHint(d) {
  const L = swordList().filter((s) => !d.swords.includes(s.id)); if (!L.length) return '齐了';
  const open = L.filter((s) => canBuy(s, d)); if (open.some((s) => d.coins >= s.price)) return '有新货';
  return open.length ? `差 ${Math.min(...open.map((s) => s.price)) - d.coins} 金币` : `${swordList().length - L.length}/${swordList().length}`;
}
/** 头一次进来只有一个按钮；没打完的局摆在最前面，另开一局的退到旁边 */
export function title(ui, el, data) {
  const G = ui.G, d = G.save.data, fresh = d.totals.runs === 0, again = data?.again, B = d.best, Q = G.kept.data, c = Q ? null : d.carry;
  el.innerHTML = `<div class="logobox ${again ? 'still' : ''}">${logoSvg()}</div><nav class="menu"></nav>
    <div class="foot">${G.save.ok ? '' : '<span class="nosave">这里存不了档，关掉页面就从头来</span>'}${B.len > 0 ? `<span>${icon('sword')}最长 <b>${fmtLen(B.len)}</b> 米</span>` : ''}${B.time > 0 ? `<span>${icon('trophy')}打穿最快 <b>${fmtTime(B.time)}</b></span>` : B.depth > 0 ? `<span>${icon('map')}打下过 <b>${B.depth}</b> 座岛</span>` : ''}</div>`;
  setCls(el, 'first', fresh); const m = el.querySelector('.menu'), side = h('<div class="mgrid"></div>');
  if (Q) {
    const on = ui.btn('接着打', () => { G.full.again(); ui.wipe(() => G.game.pickUp()); }, { cls: 'big yel start', icon: 'play', first: true, sub: `${Q.isles ? '停在渡口' : STAGES.find((s) => s.id === Q.at.land).name}，剑 ${fmtLen(Q.sword.len)} 米` });
    m.append(on); side.append(ui.sure('重新来', '这局不要了？', () => ui.begin(), { cls: 'org', icon: 'retry' }));
  } else {
    const go = ui.btn(fresh ? '开打' : '再来一把', () => ui.begin(), { cls: 'big yel start', icon: 'sword', first: true }); m.append(go);
    if (c && KINDS[c.k]) go.append(h(`<span class="with">${chip(c.k)}${esc(ENEMIES[c.id]?.name ?? KINDS[c.k].title)}跟着你</span>`));
  }
  if (d.press > 0) side.append(ui.btn(d.pressNow ? `剑压 ${d.pressNow} 层` : '剑压：不加', () => ui.go('press'), { cls: 'red', icon: 'skull' })); if (side.firstChild) m.append(side);
  const g = h('<div class="mgrid"></div>'), x = dexCount(d), hint = rackHint(d); m.append(g);
  if (!fresh) g.append(ui.btn('兵器架', () => ui.go('swords'), { icon: 'double', cls: 'pnk' + (hint === '有新货' ? ' dot' : ''), sub: hint }), ui.btn('剑谱', () => ui.go('dex'), { icon: 'map', cls: 'grn' + (dexNew(d) ? ' dot' : ''), sub: `${x.n}/${x.max}` }));
  g.append(ui.btn('怎么玩', () => ui.go('help'), { icon: 'help', cls: 'blu' }), ui.btn('设置', () => ui.go('settings'), { icon: 'gear', cls: 'gry' }));
  const fs = ui.fullBtn(); if (fs) el.append(fs);
  const svg = el.querySelector('.logo'), yaw = clearYaw(G, 0.5, ui.portrait ? 20 : 14), H = G.hero;
  // 主角横剑亮相：剑伸向画面右侧，长得画面装不下（开局时 sword.reset 会清掉这些演出姿态）
  H.aimAng = yaw + 0.3; G.sword.forced = { ang: yaw + 1.42, pitch: -0.3 }; G.sword.overrideLen = 11;
  const view = { layout: () => heroShot(G, yaw, ui.portrait ? { dist: 20, pitch: 0.4, sx: 0.6, sy: fresh ? -0.6 : -1.2 } : innerHeight < 480 ? { dist: 14, pitch: 0.36, sx: fresh ? -1.6 : -4.4, sy: 1.7 } : { dist: 13.5, pitch: 0.36, sx: 3.2, sy: 1.1 }) };
  view.layout();
  // 剑从"长"字里一路长出屏幕
  let t = again ? 9 : -0.35; growBlade(svg, again ? 7000 : 300);
  view.update = (dt) => { if (t > 1) return; t += dt; if (t > 0) growBlade(svg, 300 + 6700 * ease.inCubic(Math.min(1, t / 0.75))); };
  return view;
}

// ———————————— 剑压 ————————————
/** 十条规则全摊开。选第几层，前面的就都算上 */
export function press(ui, el) {
  const G = ui.G, d = G.save.data; el.append(head(ui, '剑压', `通关一次开一层，选几层，前几条就都算数`, false));
  const box = h('<div class="plist"></div>'), bar = h('<nav class="menu pgo"></nav>'); el.append(box, bar);
  const go = ui.btn('', () => ui.begin(), { cls: 'big yel', icon: 'sword' }); bar.append(go);
  const rows = [{ name: '不加', desc: '该怎么打怎么打' }, ...PRESS].map((q, i) => {
    const lock = i > d.press, n = h(`<button class="prow ${lock ? 'lock' : ''}" data-n tabindex="-1"><i class="k">${lock ? icon('lock') : i}</i><b class="k">${q.name}</b><span>${q.desc}</span></button>`);
    ui.tap(n, () => { if (lock) { G.audio.play('deny'); anim(n, SHAKE, 300, { easing: 'linear' }); ui.toast(i === d.press + 1 ? `顶着 ${d.press} 层通关，就开这层` : '先把前面的打穿'); return; } G.game.setPress(i); draw(); anim(n, [{ transform: 'scale(1.05)' }, { transform: 'none' }], 200); }, null);
    box.append(n); return n;
  });
  const draw = () => { rows.forEach((n, i) => { setCls(n, 'in', i > 0 && i <= d.pressNow); setCls(n, 'sel', i === d.pressNow); }); go.querySelector('span').textContent = d.pressNow ? `顶着 ${d.pressNow} 层开打` : '轻装开打'; };
  draw(); ui.setFocus(rows[d.pressNow]);
  // 选中的那条再按一次确认就开打
  return { nav: (q) => { if (q !== 'ok' || ui.focus !== rows[d.pressNow]) return false; ui.begin(); return true; } };
}

// ———————————— 兵器架 ————————————
/** 左边一排剑，右边画出这把剑改的是划线的哪条规矩 */
export function swords(ui, el) {
  const G = ui.G, d = G.save.data, L = swordList(), top = head(ui, '兵器架', '换把剑，换个划法'); el.append(top);
  const body = h('<div class="arm"><div class="rack"></div><div class="scard"></div></div>'), rack = body.firstChild, card = body.lastChild; el.append(body);
  const free = (s) => canBuy(s, d), own = (s) => d.swords.includes(s.id); let sel = null;
  const rows = L.map((s) => {
    const n = h(`<button class="ritem" data-n tabindex="-1"><span class="rcv"><canvas></canvas></span><p><b>${esc(s.name)}</b><span class="rtag"></span></p></button>`), box = n.firstChild, cv = box.firstChild;
    const paint = () => { const w = box.clientWidth, hh = box.clientHeight; if (w > 20 && hh > 10) drawSword(cv, s, { w, h: Math.round(Math.min(hh, 4.4 * ui.u)), tier: 2, shade: !own(s) && !free(s) }); };
    const draw = () => { const eq = d.sword === s.id, o = own(s); setCls(n, 'eq', eq); setCls(n, 'own', o); n.querySelector('.rtag').innerHTML = eq ? '手里' : o ? icon('check') : free(s) ? `${icon('coin')}${s.price}` : icon('lock'); };
    draw(); ui.tap(n, () => pick(s)); rack.append(n); return { n, s, draw, paint };
  });
  const redraw = () => { const at = card.contains(ui.focus); rows.forEach((r) => { r.draw(); r.paint(); }); pick(sel, true); if (at) ui.setFocus(card.querySelector('.act')); };
  function pick(s, force) {
    if (sel === s && !force) return; sel = s; const o = own(s), eq = d.sword === s.id, f = free(s), q = s.goal; rows.forEach((r) => setCls(r.n, 'sel', r.s === s));
    card.innerHTML = `${ruleArt(s.id)}<h2 class="k">${esc(s.name)}</h2><p class="trait">${esc(s.trait)}</p><p class="cost">${esc(s.cost)}</p>`;
    const no = () => { G.audio.play('deny'); anim(card, SHAKE, 300, { easing: 'linear' }); };
    const b = eq ? ui.btn('正拿着', () => {}, { cls: 'gry big', icon: 'check' }) : o ? ui.btn('换上', () => { G.game.equip(s.id); redraw(); sparks(ui, card, ['#fff', '#7ff0ff', '#ffe14a']); }, { cls: 'yel big', icon: 'sword' })
      : f ? ui.btn(`${s.price}`, () => { if (!G.game.buySword(s.id)) return no(); top.bump(); redraw(); sparks(ui, card); }, { cls: `yel big ${d.coins < s.price ? 'poor' : ''}`, icon: 'coin', sub: d.coins < s.price ? `还差 ${s.price - d.coins}` : '买下' })
        : ui.btn(q.text, no, { cls: 'locked big', icon: 'lock', sub: `${Math.min(q.have(d), q.need)}/${q.need}` });
    b.classList.add('act'); card.append(b); if (!force) anim(card, [{ transform: 'translateX(1.2rem)' }, { transform: 'none' }], 180);
  }
  const view = {
    layout() { rows.forEach((r) => r.paint()); }, update: (dt) => top.tick(dt),
    // 选中一把后再按一次确认 = 直接装备 / 购买
    nav(q) { const r = rows.find((x) => x.n === ui.focus); if (q !== 'ok' || !r || sel !== r.s) return false; card.querySelector('.act')?.click(); return true; },
  };
  view.layout(); const cur = rows.find((r) => r.s.id === d.sword) ?? rows[0]; pick(cur.s); ui.setFocus(cur.n);
  rack.addEventListener('focusin', (e) => { const r = rows.find((x) => x.n === e.target); if (r) pick(r.s); });
  return view;
}

// ———————————— 设置 ————————————
export function settings(ui, el) {
  const G = ui.G, s = G.save.data.settings, inGame = G.game.state === 'pause', save = () => G.save.write();
  if (inGame) el.classList.add('dim');
  el.append(head(ui, '设置', '', false)); const box = h('<div class="sets"></div>'); el.append(box);
  const row = (ic, name, ctl, cls = '') => { const n = h(`<div class="set ${cls}"><span class="sl">${icon(ic)}<b class="k">${name}</b></span></div>`); n.append(ctl); box.append(n); };
  const slider = (get, set) => {
    const n = h('<div class="slide" data-n tabindex="-1" role="slider"><div class="rail"><i></i></div><b class="knob"></b><em class="k"></em></div>'), fill = n.querySelector('i'), kn = n.querySelector('.knob'), em = n.querySelector('em');
    const draw = () => { const v = get(); fill.style.transform = `scaleX(${v})`; kn.style.left = `calc((100% - 5rem) * ${v})`; em.textContent = v <= 0.001 ? '关' : Math.round(v * 100); };
    const put = (v) => { v = Math.round(Math.max(0, Math.min(1, v)) * 20) / 20; if (v !== get()) { set(v); draw(); } };
    const at = (e) => { const r = n.querySelector('.rail').getBoundingClientRect(); put((e.clientX - r.left) / r.width); };
    let v0 = 0; n.addEventListener('pointerdown', (e) => { n.setPointerCapture(e.pointerId); n.drag = true; v0 = get(); ui.setFocus(n); at(e); }); n.addEventListener('pointermove', (e) => { if (n.drag) at(e); });
    n.addEventListener('pointerup', () => { if (n.drag) { n.drag = false; save(); G.audio.play('click'); } }); n.addEventListener('pointercancel', () => { if (n.drag) { n.drag = false; put(v0); } }); // 其实是在滑页面：还原
    n._adj = (k) => { put(get() + k * 0.1); save(); G.audio.play('click'); }; draw(); return n;
  };
  const seg = (opts, get, set) => { const n = h('<div class="seg"></div>'); const bs = opts.map(([v, t]) => { const b = h(`<button data-n tabindex="-1"><span>${t}</span></button>`); ui.tap(b, () => { set(v); save(); bs.forEach((x) => setCls(x.b, 'sel', x.v === get())); }); n.append(b); return { b, v }; }); bs.forEach((x) => setCls(x.b, 'sel', x.v === get())); return n; };
  row('music', '音乐', slider(() => s.music, (v) => { s.music = v; G.audio.setVolumes(); }));
  row('sound', '音效', slider(() => s.sfx, (v) => { s.sfx = v; G.audio.setVolumes(); G.audio.play('hit'); }));
  row('shake', '震屏', slider(() => s.shake, (v) => { s.shake = v; G.view.shake(0.4); }));
  row('tap', '操作', seg([['auto', '自动'], ['touch', '触屏'], ['mouse', '键鼠']], () => G.input.ctrl, (v) => { G.input.ctrl = v; }));
  row('sword', '自动挥剑', seg([[true, '开'], [false, '关']], () => G.input.auto, (v) => { G.input.auto = v; }));
  row('gear', '画质', seg([['auto', '自动'], ['high', '高'], ['low', '低']], () => s.quality, (v) => { s.quality = v; ui.applyQuality(); }));
  if (!inGame) row('skull', '清空存档', ui.sure('重新做人', '真清？点我确认', () => { G.kept.clear(); G.save.wipe(); G.game.refreshStats(); G.sword.setSkin(G.save.data.sword); G.game.toTitle(); }, { cls: 'red' }));
  // 键位：点一下，再按想用的键。换到别的动作正用着的键上，两边对调
  const I = G.input, kn = h(`<div class="set keyset"><span class="sl">${icon('gear')}<b class="k">键位</b></span><div class="kcaps"></div></div>`), caps = kn.querySelector('.kcaps'); box.append(kn);
  const cells = Object.entries({ attack: '挥剑', dash: '闪' }).map(([id, t]) => { const b = h(`<button data-n tabindex="-1"><small>${t}</small><span></span></button>`); ui.tap(b, () => listen(id)); caps.append(b); return { id, b, s: b.querySelector('span') }; });
  const drawKeys = () => { for (const c of cells) { setCls(c.b, 'ask', I.listening === c.id); c.s.innerHTML = I.listening === c.id ? '按新键' : cap(KEYS.mouse[c.id]); } };
  const hush = () => { I.listening = null; removeEventListener('keydown', got, true); removeEventListener('pointerdown', got, true); drawKeys(); };
  const got = (e) => {
    const code = e.code ?? 'Mouse' + e.button, id = I.listening; if (e.pointerType === 'touch' || code === 'Escape' || (code === 'Mouse0' && id !== 'attack')) { hush(); if (code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); } return; } // Esc、点别处：不改了
    e.preventDefault(); e.stopImmediatePropagation(); if (e.repeat) return;
    if (I.rebind(id, code)) { hush(); G.audio.play('pick'); } else { G.audio.play('deny'); ui.toast('这个键有别的用处，换一个'); }
  };
  const listen = (id) => { if (I.listening) hush(); setTimeout(() => { if (!box.isConnected) return; I.listening = id; addEventListener('keydown', got, true); addEventListener('pointerdown', got, true); drawKeys(); }); };
  caps.append(ui.btn('还原', () => { I.resetKeys(); drawKeys(); }, { cls: 'gry' })); drawKeys();
  ui.setFocus(box.querySelector('[data-n]'));
  return { leave: () => { if (I.listening) hush(); } };
}

// ———————————— 怎么玩 ————————————
const kb = (...a) => a.map((k) => `<kbd>${k}</kbd>`).join('');
/** 手里拿的是什么，就只写它的按键 */
const HAND = {
  get mouse() { const K = KEYS.mouse; return [['走', kb('WASD')], ['挥剑', cap(K.attack)], ['闪', cap(K.dash)], ['划线', `按住${cap('左键')}拖`], ['转线', kb('Q', 'E')], ['穿', kb('回车')], ['暂停', kb('Esc')]]; },
  pad: [['走', '左摇杆'], ['挥剑', kb('RT')], ['闪', kb('A')], ['挪线', '左摇杆'], ['转线', '右摇杆'], ['穿', kb('A')], ['暂停', kb('Start')]],
  touch: [['走', '左边按住拖'], ['闪', '点右下角的圆'], ['划线', '手指按住拖'], ['穿', '点「穿」']],
};
const SAY = [['grow', '砍怪，剑变长。', '挨打，剑断一截。'], ['line', '时间停住时，拿剑划一条线，线上的怪全串走。', '剑多长，线就多长。'], ['echo', '剑上蹲着几个，', '那一刀就来几下。']];
export function help(ui, el) {
  if (ui.G.game.state === 'pause') el.classList.add('dim');
  el.append(head(ui, '怎么玩', '', false), h(`<div class="how">${SAY.map(([g, ...t]) => `<figure>${diagram(g)}<figcaption><p>${t.map((q) => `<span>${q}</span>`).join('')}</p></figcaption></figure>`).join('')}</div>`));
  const box = h('<div class="keys"></div>'), draw = () => { box.innerHTML = HAND[ui.G.input.mode].map(([a, b]) => `<div><b>${a}</b><span>${b}</span></div>`).join(''); }; draw(); el.append(box); let was = ui.G.input.mode;
  ui.setFocus(el.querySelector('.back')); return { update() { if (was !== (was = ui.G.input.mode)) draw(); } };
}
