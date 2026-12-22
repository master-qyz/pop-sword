// 标题与局外面板：标题、兵器架、设置、怎么玩。
import { ENEMIES } from '../content/enemies/index.js';
import { RANK } from '../content/kinds.js';
import { PRESS } from '../content/press.js';
import { SWORDS, swordList } from '../content/swords.js';
import { TIERS } from '../content/tiers.js';
import { ease, damp, fmtLen } from '../core/util.js';
import { icon } from './icons.js';
import { logoSvg, growBlade } from './logo.js';
import { drawSword } from './swordart.js';
import { h, refs, setText, setCls, setVar, css, anim, esc, SHAKE, POP, fmtTime } from './dom.js';

// ———————————— 公用 ————————————
/** 面板页眉：返回 + 斜切大标题 + 金币 */
export function head(ui, title, sub, coins = true) {
  const G = ui.G, n = h(`<header class="head"><div class="ht"><h1 class="k">${esc(title)}</h1><p>${esc(sub)}</p></div>${coins ? `<div class="purse">${icon('coin')}<b class="k">${G.save.data.coins}</b></div>` : ''}</header>`);
  n.prepend(ui.backBtn());
  const b = n.querySelector('.purse b'); let shown = G.save.data.coins;
  n.tick = (dt) => { if (!b) return; const v = G.save.data.coins; shown = Math.abs(shown - v) < 1 ? v : damp(shown, v, 9, dt); setText(b, String(Math.round(shown))); };
  n.bump = () => b && anim(b, POP, 260);
  return n;
}
/** 从某个节点迸出火花 */
export function sparks(ui, at, colors = ['#ffe14a', '#ff8a2b', '#fff'], n = 16) {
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
/** 以主角为主体的镜头；sx / sy 把主角推向屏幕右侧 / 下方（米） */
function heroShot(G, yaw, { dist, pitch, sx = 0, sy = 0, k = 3 }) { const o = G.hero; G.view.override = { x: o.x - Math.cos(yaw) * sx, y: 1.3 + sy, z: o.z + Math.sin(yaw) * sx, dist, pitch, yaw, k }; }

// ———————————— 标题 ————————————
/** 剑压：左右调层数，下面写着这一层多了什么 */
function pressRow(ui) {
  const G = ui.G, d = G.save.data, n = h('<div class="press"><button class="k" data-n tabindex="-1" aria-label="减一层">－</button><p><b class="k"></b><em></em></p><button class="k" data-n tabindex="-1" aria-label="加一层">＋</button></div>'), b = n.querySelector('b'), e = n.querySelector('em');
  const draw = () => { const p = d.pressNow; b.textContent = `剑压 ${p} 层`; e.textContent = p ? `${PRESS[p - 1].name}：${PRESS[p - 1].desc}` : '不加码'; };
  const [lo, hi] = n.querySelectorAll('button'); ui.tap(lo, () => { G.game.setPress(d.pressNow - 1); draw(); }); ui.tap(hi, () => { G.game.setPress(d.pressNow + 1); draw(); }); draw(); return n;
}
export function title(ui, el, data) {
  const G = ui.G, d = G.save.data, fresh = d.totals.runs === 0, again = data?.again, c = d.carry;
  el.innerHTML = `<div class="logobox ${again ? 'still' : ''}">${logoSvg()}<p class="tagline"><span class="k">把怪串在剑上，越斩越长</span></p></div><nav class="menu"></nav>
    <div class="foot">${G.save.ok ? '' : '<span class="nosave">这里存不了档，关掉页面就从头来</span>'}${d.best.len > 0 ? `<span>${icon('sword')}最长 <b>${fmtLen(d.best.len)}</b> 米</span>` : ''}${d.best.depth > 0 ? `<span>${icon('map')}最远 <b>${d.best.depth}</b> 座岛</span>` : ''}${d.coins > 0 ? `<span>${icon('coin')}<b>${d.coins}</b></span>` : ''}</div>`;
  const m = el.querySelector('.menu');
  m.append(ui.btn(fresh ? '拔剑出发' : '再来一把', () => ui.begin(), { cls: 'big yel', icon: 'sword', first: true, sub: c ? `带着${RANK[Math.max(1, c.lv - 1)]}${ENEMIES[c.id]?.name ?? ''}` : d.foes[0] ? `${d.foes[0].name}还拿着你的剑` : '' }));
  if (d.press > 0) m.append(pressRow(ui));
  const g = h('<div class="mgrid"></div>'); m.append(g);
  g.append(
    ui.btn('剑谱', () => ui.go('dex'), { icon: 'map', cls: 'grn' }),
    ui.btn('兵器架', () => ui.go('swords'), { icon: 'double', cls: 'pnk' + (swordList().some((s) => !d.swords.includes(s.id) && d.coins >= s.price && (!s.unlock || s.unlock(d))) ? ' dot' : '') }),
    ui.btn('设置', () => ui.go('settings'), { icon: 'gear', cls: 'gry' }),
    ui.btn('怎么玩', () => ui.go('help'), { icon: 'help', cls: 'blu' }),
  );
  const svg = el.querySelector('.logo'), yaw = clearYaw(G, 0.5, 13), H = G.hero;
  // 主角横剑亮相：剑伸向画面右侧，长得画面装不下（开局时 sword.reset 会清掉这些演出姿态）
  H.aimAng = yaw + 0.3; G.sword.forced = { ang: yaw + 1.42, pitch: -0.3 }; G.sword.overrideLen = 11; G.sword.hold = 1e9;
  const view = { layout: () => heroShot(G, yaw, ui.portrait ? { dist: 19, pitch: 0.4, sx: 0.5, sy: -0.4 } : innerHeight < 480 ? { dist: 14, pitch: 0.36, sx: -1.6, sy: 1.5 } : { dist: 13.5, pitch: 0.36, sx: 3.2, sy: 1.1 }) };
  view.layout();
  // 剑从"长"字里一路长出屏幕
  let t = again ? 9 : -0.35;
  growBlade(svg, again ? 7000 : 300);
  view.update = (dt) => { if (t > 1) return; t += dt; if (t > 0) growBlade(svg, 300 + 6700 * ease.inCubic(Math.min(1, t / 0.75))); };
  return view;
}

// ———————————— 兵器架 ————————————
export function swords(ui, el) {
  const G = ui.G, d = G.save.data, L = swordList(), top = head(ui, '兵器架', '顺手的那把，就是好剑');
  el.append(top);
  const rack = h('<div class="rack"></div>'), card = h('<div class="scard"></div>'); el.append(rack, card);
  const free = (s) => !s.unlock || s.unlock(d), own = (s) => d.swords.includes(s.id);
  // 主角举剑特写（镜头由 G.view.override 控制）
  let mine; const old = G.view.override, H = G.hero, vis = H.group.visible; if (!vis) { H.visible(true); G.sword.visible(true); }
  const pose = () => {
    const wide = !ui.portrait, yaw = clearYaw(G, 0.5, wide ? 13 : 23); heroShot(G, yaw, wide ? { dist: 13, pitch: 0.2, sx: -0.35, sy: 1.5, k: 5 } : { dist: 23, pitch: 0.24, sx: -1.7, sy: -4.4, k: 5 });
    mine = G.view.override; H.aimAng = yaw + 0.25; G.sword.forced = { ang: yaw + 1.25, pitch: -0.82 }; G.sword.overrideLen = 5.2;
  };
  let sel = null;
  const rows = L.map((s) => {
    const n = h(`<button class="ritem" data-n tabindex="-1"><canvas></canvas><b class="k">${esc(s.name)}</b><span class="rtag"></span></button>`), cv = n.querySelector('canvas');
    const paint = () => { const w = n.clientWidth - 1.6 * ui.u; if (w > 20) drawSword(cv, s, { w: Math.round(w), h: Math.round(3.3 * ui.u), tier: 2, shade: !own(s) && !free(s) }); };
    const draw = () => { const eq = d.sword === s.id, o = own(s); setCls(n, 'eq', eq); setCls(n, 'own', o); n.querySelector('.rtag').innerHTML = eq ? '手里这把' : o ? '已入手' : free(s) ? `${icon('coin')}${s.price}` : icon('lock'); };
    draw(); ui.tap(n, () => pick(s)); rack.append(n); return { n, s, draw, paint };
  });
  const redraw = () => { rows.forEach((r) => r.draw()); pick(sel, true); };
  function pick(s, force) {
    if (sel === s && !force) return; sel = s; const o = own(s), eq = d.sword === s.id, f = free(s);
    rows.forEach((r) => setCls(r.n, 'sel', r.s === s));
    if (G.sword.mesh.skin !== SWORDS[s.id]) { G.sword.setSkin(s.id); G.sword.pulse = 0; G.sword.flash = 1; }
    card.innerHTML = `<h2 class="k">${esc(s.name)}</h2><p class="trait">${icon('star')}<span>${esc(s.trait ?? '')}</span></p><p class="desc">${esc(s.desc ?? '')}</p>`;
    const b = eq ? ui.btn('正拿着', () => {}, { cls: 'gry big', icon: 'check' }) : o ? ui.btn('换上', () => { G.game.equip(s.id); redraw(); sparks(ui, card, ['#fff', '#7ff0ff', '#ffe14a']); }, { cls: 'yel big', icon: 'sword' })
      : f ? ui.btn(`${s.price}`, () => { const lack = s.price - d.coins; if (!G.game.buySword(s.id)) { anim(card, SHAKE, 300, { easing: 'linear' }); ui.toast(`金币不够，还差 ${lack}`); return; } top.bump(); redraw(); sparks(ui, card); ui.toast(`${s.name}，归你了`); }, { cls: `yel big ${d.coins < s.price ? 'poor' : ''}`, icon: 'coin', sub: '买下并换上' })
        : ui.btn('还没解锁', () => { G.audio.play('deny'); anim(card, SHAKE, 300, { easing: 'linear' }); }, { cls: 'locked big', icon: 'lock', sub: s.unlockText ?? '继续闯关试试' });
    b.classList.add('act'); card.append(b); if (!force) anim(card, [{ transform: 'translateX(2rem)', opacity: 0 }, { transform: 'none', opacity: 1 }], 220);
  }
  const view = {
    layout() { pose(); rows.forEach((r) => r.paint()); },
    update: (dt) => top.tick(dt),
    // 选中一把后再按一次确认 = 直接装备 / 购买
    nav(q) { const r = rows.find((x) => x.n === ui.focus); if (q !== 'ok' || !r || sel !== r.s) return false; card.querySelector('.act')?.click(); return true; },
    leave() { G.sword.forced = null; G.sword.overrideLen = null; G.sword.setSkin(d.sword); if (G.view.override === mine) G.view.override = old; if (!vis) { H.visible(false); G.sword.visible(false); } },
  };
  view.layout(); const cur = rows.find((r) => r.s.id === d.sword) ?? rows[0]; pick(cur.s); ui.setFocus(cur.n);
  rack.addEventListener('focusin', (e) => { const r = rows.find((x) => x.n === e.target); if (r) pick(r.s); });
  return view;
}

// ———————————— 设置 ————————————
export function settings(ui, el) {
  const G = ui.G, s = G.save.data.settings, inGame = G.game.state === 'pause', save = () => G.save.write();
  if (inGame) el.classList.add('dim');
  el.append(head(ui, '设置', '调到顺手为止', false)); const box = h('<div class="sets"></div>'); el.append(box);
  const row = (ic, name, ctl) => { const n = h(`<div class="set"><span class="sl">${icon(ic)}<b class="k">${name}</b></span></div>`); n.append(ctl); box.append(n); };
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
  row('sword', '自动挥剑', seg([[true, '开'], [false, '关']], () => G.input.auto, (v) => { G.input.auto = v; }));
  row('edge', '伤害飘字', seg([[true, '开'], [false, '关']], () => s.numbers, (v) => { s.numbers = v; }));
  row('gear', '画质', seg([['auto', '自动'], ['high', '高'], ['low', '低']], () => s.quality, (v) => { s.quality = v; ui.applyQuality(); }));
  if (!inGame) row('skull', '清空存档', ui.sure('重新做人', '真清？点我确认', () => { G.save.wipe(); G.game.refreshStats(); G.sword.setSkin(G.save.data.sword); ui.toast('清干净了，从头再来'); G.game.toTitle(); }, { cls: 'red' }));
  ui.setFocus(box.querySelector('[data-n]'));
  return {};
}

// ———————————— 怎么玩 ————————————
export function help(ui, el) {
  const kb = (...a) => a.map((k) => `<kbd>${k}</kbd>`).join('');
  const T = {
    mouse: ['键鼠', [['走路', kb('W', 'A', 'S', 'D')], ['挥剑', `${icon('mouseL')}按住左键 或 ${kb('J')}`], ['串怪', `${icon('mouseR')}按住右键 或 ${kb('K')}`], ['甩出去', `按住 ${kb('E')} 瞄准，松手`], ['闪避', kb('空格')], ['奥义万丈', kb('Q')], ['自动挥剑', kb('F')], ['暂停', kb('Esc')]]],
    pad: ['手柄', [['走路', kb('左摇杆')], ['瞄准', kb('右摇杆')], ['挥剑', kb('RT', 'X')], ['串怪', kb('LT')], ['甩出去', `按住 ${kb('B')}`], ['闪避', kb('A', 'RB')], ['奥义万丈', kb('Y', 'LB')], ['暂停', kb('Start')]]],
    touch: ['触屏', [['走路', '左边拖动'], ['挥剑', '按住「斩」'], ['串怪', '按住「串」'], ['甩出去', '按住「甩」，松手'], ['闪避', '点「闪」'], ['奥义万丈', '剑意满了点「万丈」'], ['自动挥剑', '靠近敌人就砍']]],
  };
  if (ui.G.game.state === 'pause') el.classList.add('dim');
  el.append(head(ui, '怎么玩', '一句话：砍，别停', false));
  const box = h(`<div class="hbox"><div class="rules">
    <div>${icon('grow')}<p><b class="k">砍中就变长</b><span>剑越长，够得越远，砍得越狠</span></p></div>
    <div>${icon('tip')}<p><b class="k">剑尖最疼</b><span>用最外那一截命中，伤害和生长都更高</span></p></div>
    <div>${icon('hourglass')}<p><b class="k">别停手</b><span>歇太久剑会缩，最多缩到一半</span></p></div>
    <div>${icon('blood')}<p><b class="k">挨打会断</b><span>断下来的碎片，捡回来还能接上</span></p></div></div>
    <div class="hr"><div class="seg tabs"></div><div class="keys"></div><div class="tiers"><h3 class="k">剑多长，砍多大</h3><ol>${TIERS.map((t) => `<li style="--c:${css(t.face)}"><b class="k">${t.min}米</b><i>${t.name}</i><span>${t.cut}</span></li>`).join('')}</ol></div></div></div>`);
  el.append(box); const keys = box.querySelector('.keys'), tabs = box.querySelector('.tabs'); let cur = null;
  const pick = (m) => { cur = m; keys.innerHTML = T[m][1].map(([a, b]) => `<div><b>${a}</b><span>${b}</span></div>`).join(''); bs.forEach((x) => setCls(x.b, 'sel', x.m === m)); };
  const bs = Object.keys(T).map((m) => { const b = h(`<button data-n tabindex="-1"><span>${T[m][0]}</span></button>`); ui.tap(b, () => pick(m)); tabs.append(b); return { b, m }; });
  pick(ui.G.input.mode); ui.setFocus(bs.find((x) => x.m === cur).b);
  return {};
}
