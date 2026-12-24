// 标题与局外面板：标题、剑压、兵器架、设置、怎么玩。
import { ENEMIES } from '../content/enemies/index.js';
import { KINDS, KIND_IDS, LINKS, RANK } from '../content/kinds.js';
import { PRESS } from '../content/press.js';
import { STAGES } from '../content/stages/index.js';
import { SWORDS, swordList, canBuy } from '../content/swords.js';
import { TIERS } from '../content/tiers.js';
import { ease, damp, fmtLen } from '../core/util.js';
import { diagram } from './diagrams.js';
import { icon } from './icons.js';
import { beadTag } from './journey.js';
import { logoSvg, growBlade } from './logo.js';
import { drawSword } from './swordart.js';
import { KEYS, cap } from './hud.js';
import { h, few, setText, setCls, css, anim, esc, SHAKE, POP, fmtTime } from './dom.js';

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
/** 以主角为主体的镜头；sx / sy 把主角推向屏幕右侧 / 下方（米） */
function heroShot(G, yaw, { dist, pitch, sx = 0, sy = 0, k = 3 }) { const o = G.hero; G.view.override = { x: o.x - Math.cos(yaw) * sx, y: 1.3 + sy, z: o.z + Math.sin(yaw) * sx, dist, pitch, yaw, k }; }

// ———————————— 标题 ————————————
/** 剑谱集了多少：每种四级，加上全部奇招 */
/** 有没有合出来了还没翻过的（翻过的由剑谱记在 seen 里） */
const dexNew = (d) => KIND_IDS.some((k) => d.dex[k] > 0 && !d.seen[`x_${k}${d.dex[k]}`]) || LINKS.some((q) => d.links[q.id] && !d.seen['x_' + q.id]);
export const dexCount = (d) => ({ n: KIND_IDS.reduce((n, k) => n + Math.min(4, d.dex[k] ?? 0), 0) + LINKS.filter((q) => d.links[q.id]).length, max: KIND_IDS.length * 4 + LINKS.length });
/** 兵器架按钮上的小字：能买了就喊一声，差一点就报差多少 */
export function rackHint(d) {
  const L = swordList().filter((s) => !d.swords.includes(s.id)); if (!L.length) return '齐了';
  const open = L.filter((s) => canBuy(s, d)); if (open.some((s) => d.coins >= s.price)) return '有新货';
  return open.length ? `差 ${Math.min(...open.map((s) => s.price)) - d.coins} 金币` : `${swordList().length - L.length}/${swordList().length}`;
}
/** 头一次进来只有一个按钮；打过的人，上一把留下的东西都摆在桌面上 */
export function title(ui, el, data) {
  const G = ui.G, d = G.save.data, fresh = d.totals.runs === 0, again = data?.again, B = d.best;
  const Q = G.kept.data, was = d.carry ?? G.kept.best(), c = was && KINDS[was.k] ? { ...was, lv: Math.max(1, was.lv - 1) } : null, foes = d.foes.filter((f) => f.left > 1 && KINDS[f.bead.k]); // left 开局先减一，剩 1 就是等不到了
  el.innerHTML = `<div class="logobox ${again ? 'still' : ''}">${logoSvg()}<p class="tagline"><span class="k">把怪串在剑上，越斩越长</span></p></div>
    <div class="fnotes">${foes.map((f, i) => `<div class="fnote" style="--i:${i}">${beadTag(f.bead)}<p><b class="k">${esc(f.name)}</b><span>扛着你的剑，在${esc(STAGES.find((s) => s.id === f.land)?.name ?? '岛上')}等你</span></p><em class="k">还等 ${f.left - 1} 把</em></div>`).join('')}</div>
    <nav class="menu"></nav>
    <div class="foot">${G.save.ok ? '' : '<span class="nosave">这里存不了档，关掉页面就从头来</span>'}${B.len > 0 ? `<span>${icon('sword')}最长 <b>${fmtLen(B.len)}</b> 米</span>` : ''}${B.time > 0 ? `<span>${icon('trophy')}打穿最快 <b>${fmtTime(B.time)}</b></span>` : B.depth > 0 ? `<span>${icon('map')}打下过 <b>${B.depth}</b> 座岛</span>` : ''}${B.press > 0 ? `<span>${icon('skull')}剑压 <b>${B.press}</b> 层通关</span>` : ''}${d.coins > 0 ? `<span>${icon('coin')}<b>${d.coins}</b></span>` : ''}</div>`;
  setCls(el, 'fresh', fresh);
  const m = el.querySelector('.menu'), go = ui.btn(Q ? '另开一把' : fresh ? '开打' : '再来一把', () => ui.begin(), { cls: Q ? 'org' : 'big yel go', icon: Q ? 'retry' : 'sword', first: !Q });
  if (Q) { // 上一把没打完：摆在最前面
    const on = ui.btn('接着打', () => { G.full.again(); ui.wipe(() => G.game.pickUp()); }, { cls: 'big yel go', icon: 'sword', first: true, sub: `${Q.skin && Q.skin !== d.sword && d.swords.includes(Q.skin) ? `还是那把${SWORDS[Q.skin].name}，` : ''}${Q.isles ? '在渡口' : STAGES.find((s) => s.id === Q.at.land).name}，剑 ${fmtLen(Q.sword.len)} 米` });
    if (Q.beads.length) on.append(h(`<i class="with">${[...Q.beads].sort((a, b) => b.lv - a.lv).slice(0, 3).map((b) => beadTag(b)).join('')}</i>`)); m.append(on); setCls(el, 'mid', true);
  }
  const mr = h('<div class="mrow"></div>'); m.append(mr); mr.append(go);
  if (c) go.append(h(`<i class="with">${beadTag(c)}<small><u>带着</u>${RANK[c.lv]}${esc(ENEMIES[c.id]?.name ?? KINDS[c.k].name)}</small></i>`));
  if (!fresh) {
    const g = h('<div class="mgrid"></div>'), x = dexCount(d), hint = rackHint(d);
    if (d.press > 0) (Q ? mr : m).append(ui.btn(d.pressNow ? `剑压 ${d.pressNow} 层` : '剑压：不加', () => ui.go('press'), { cls: 'red pbtn', icon: 'skull', sub: d.pressNow ? `最狠的一条：${PRESS[d.pressNow - 1].desc}` : `开到 ${d.press} 层了` }));
    m.append(g); g.append(
      ui.btn('剑谱', () => ui.go('dex'), { icon: 'map', cls: 'grn' + (dexNew(d) ? ' dot' : ''), sub: `${x.n}/${x.max}` }),
      ui.btn('兵器架', () => ui.go('swords'), { icon: 'double', cls: 'pnk' + (hint === '有新货' ? ' dot' : ''), sub: hint }),
      ui.btn('设置', () => ui.go('settings'), { icon: 'gear', cls: 'gry' }),
      ui.btn('怎么玩', () => ui.go('help'), { icon: 'help', cls: 'blu' }),
    );
  }
  const fs = ui.fullBtn(); if (fs) el.append(fs);
  const svg = el.querySelector('.logo'), yaw = clearYaw(G, 0.5, 13), H = G.hero;
  // 主角横剑亮相：剑伸向画面右侧，长得画面装不下（开局时 sword.reset 会清掉这些演出姿态）
  H.aimAng = yaw + 0.3; G.sword.forced = { ang: yaw + 1.42, pitch: -0.3 }; G.sword.overrideLen = 11; G.sword.hold = 1e9;
  const view = { layout: () => heroShot(G, yaw, ui.portrait ? { dist: 20, pitch: 0.4, sx: 0.6, sy: d.foes.length ? -1.6 : -0.6 } : innerHeight < 480 ? { dist: 14, pitch: 0.36, ...(Q ? { sx: -4.6, sy: 2 } : { sx: -1.6, sy: 1.5 }) } : { dist: 13.5, pitch: 0.36, sx: 3.2, sy: 1.1 }) };
  view.layout();
  // 剑从"长"字里一路长出屏幕
  let t = again ? 9 : -0.35;
  growBlade(svg, again ? 7000 : 300);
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
export function swords(ui, el) {
  const G = ui.G, d = G.save.data, L = swordList(), top = head(ui, '兵器架', '换把剑，换个打法');
  el.append(top);
  const rack = h('<div class="rack"></div>'), card = h('<div class="scard"></div>'); el.append(rack, card);
  const free = (s) => canBuy(s, d), own = (s) => d.swords.includes(s.id);
  // 主角举剑特写（镜头由 G.view.override 控制）
  let mine; const old = G.view.override, H = G.hero, vis = H.group.visible; if (!vis) { H.visible(true); G.sword.visible(true); }
  const pose = () => {
    const wide = !ui.portrait, low = wide && innerHeight < 480, yaw = clearYaw(G, 0.5, wide ? 13 : 23); heroShot(G, yaw, wide ? { dist: low ? 20 : 19, pitch: 0.2, sx: low ? 4.2 : 3.7, sy: low ? -2.2 : -1.9, k: 5 } : { dist: 23, pitch: 0.24, sx: -1.7, sy: -4.4, k: 5 });
    mine = G.view.override; H.aimAng = yaw + 0.25; G.sword.forced = { ang: yaw + 1.25, pitch: -0.82 }; G.sword.overrideLen = 5.2;
  };
  let sel = null;
  const rows = L.map((s) => {
    const n = h(`<button class="ritem" data-n tabindex="-1"><canvas></canvas><p><b class="k">${esc(s.name)}</b><span class="rtag"></span></p></button>`), cv = n.querySelector('canvas');
    const paint = () => { const w = n.clientWidth - 1.6 * ui.u, hh = n.clientHeight - 2.7 * ui.u; if (w > 20 && hh > 10) drawSword(cv, s, { w: Math.round(w), h: Math.round(Math.min(hh, 3.8 * ui.u)), tier: 2, shade: !own(s) && !free(s) }); };
    const draw = () => { const eq = d.sword === s.id, o = own(s); setCls(n, 'eq', eq); setCls(n, 'own', o); n.querySelector('.rtag').innerHTML = eq ? '手里' : o ? icon('check') : free(s) ? `${icon('coin')}${s.price}` : icon('lock'); };
    draw(); ui.tap(n, () => pick(s)); rack.append(n); return { n, s, draw, paint };
  });
  const redraw = () => { rows.forEach((r) => r.draw()); pick(sel, true); };
  function pick(s, force) {
    if (sel === s && !force) return; sel = s; const o = own(s), eq = d.sword === s.id, f = free(s);
    rows.forEach((r) => setCls(r.n, 'sel', r.s === s));
    if (G.sword.mesh.skin !== SWORDS[s.id]) { G.sword.setSkin(s.id); G.sword.pulse = 0; G.sword.flash = 1; }
    card.innerHTML = `<h2 class="k">${esc(s.name)}<i class="rule k">改 ${s.rule}</i></h2><p class="trait">${icon('star')}<span>${esc(s.trait)}</span></p><p class="trait cost">${icon('skull')}<span>${esc(s.cost)}</span></p><p class="desc">${esc(s.desc)}</p>`;
    const q = s.goal, b = eq ? ui.btn('正拿着', () => {}, { cls: 'gry big', icon: 'check' }) : o ? ui.btn('换上', () => { G.game.equip(s.id); redraw(); sparks(ui, card, ['#fff', '#7ff0ff', '#ffe14a']); }, { cls: 'yel big', icon: 'sword' })
      : f ? ui.btn(`${s.price}`, () => { const lack = s.price - d.coins; if (!G.game.buySword(s.id)) { anim(card, SHAKE, 300, { easing: 'linear' }); ui.toast(`金币不够，还差 ${lack}`); return; } top.bump(); redraw(); sparks(ui, card); ui.toast(`${s.name}，归你了`); }, { cls: `yel big ${d.coins < s.price ? 'poor' : ''}`, icon: 'coin', sub: d.coins < s.price ? `还差 ${s.price - d.coins}` : '买下并换上' })
        : ui.btn(q.text, () => { G.audio.play('deny'); anim(card, SHAKE, 300, { easing: 'linear' }); }, { cls: 'locked big', icon: 'lock', sub: `${Math.min(q.have(d), q.need)}/${q.need}` });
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
  const seg = (opts, get, set) => { const n = h('<div class="seg"></div>'); const bs = opts.map(([v, t]) => { const b = h(`<button data-n tabindex="-1"><span>${t}</span></button>`); ui.tap(b, () => { set(v); save(); bs.forEach((x) => setCls(x.b, 'sel', x.v === get())); }); n.append(b); return { b, v }; }); n.redraw = () => bs.forEach((x) => setCls(x.b, 'sel', x.v === get())); n.redraw(); return n; };
  row('music', '音乐', slider(() => s.music, (v) => { s.music = v; G.audio.setVolumes(); }));
  row('sound', '音效', slider(() => s.sfx, (v) => { s.sfx = v; G.audio.setVolumes(); G.audio.play('hit'); }));
  row('shake', '震屏', slider(() => s.shake, (v) => { s.shake = v; G.view.shake(0.4); }));
  row('tap', '操作', seg([['auto', '自动'], ['touch', '触屏'], ['mouse', '键鼠']], () => G.input.ctrl, (v) => { G.input.ctrl = v; }));
  row('sword', '自动挥剑', seg([[true, '开'], [false, '关']], () => G.input.auto, (v) => { G.input.auto = v; }));
  row('thrust', '右键', seg([[true, '也能串'], [false, '不用']], () => G.input.rmb, (v) => { G.input.setRmb(v); drawKeys(); }), 'keyset1');
  row('edge', '伤害飘字', seg([[true, '开'], [false, '关']], () => s.numbers, (v) => { s.numbers = v; }));
  row('gear', '画质', seg([['auto', '自动'], ['high', '高'], ['low', '低']], () => s.quality, (v) => { s.quality = v; ui.applyQuality(); }));
  if (!inGame) row('skull', '清空存档', ui.sure('重新做人', '真清？点我确认', () => { G.kept.clear(); G.save.wipe(); G.game.refreshStats(); G.sword.setSkin(G.save.data.sword); ui.toast('清干净了，从头再来'); G.game.toTitle(); }, { cls: 'red' }));
  // 键位：点一下，再按想用的键。换到别的动作正用着的键上，两边对调
  const I = G.input, kn = h(`<div class="set keyset"><span class="sl">${icon('gear')}<b class="k">键位</b></span><div class="kcaps"></div></div>`), caps = kn.querySelector('.kcaps'); box.append(kn);
  const cells = Object.entries({ attack: '斩', thrust: '串', throw: '甩', dash: '闪', ult: '万丈' }).map(([id, t]) => { const b = h(`<button data-n tabindex="-1"><small>${t}</small><span></span></button>`); ui.tap(b, () => listen(id)); caps.append(b); return { id, b, s: b.querySelector('span') }; });
  const drawKeys = () => { for (const c of cells) { setCls(c.b, 'ask', I.listening === c.id); c.s.innerHTML = I.listening === c.id ? '按新键' : cap(KEYS.mouse[c.id]); } box.querySelectorAll('.seg').forEach((n) => n.redraw?.()); };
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
/** 三种输入各自的按键：斩 串 甩 闪 万丈 自动 暂停 */
const HAND = {
  get mouse() { const K = KEYS.mouse; return ['键鼠', { cut: `按住${cap(K.attack)}`, stab: `按住${cap(K.thrust)}`, toss: `按住${cap(K.throw)}瞄准，松手`, dash: cap(K.dash), ult: cap(K.ult), auto: kb('T'), pause: kb('Esc') }]; },
  pad: ['手柄', { cut: kb('RT'), stab: kb('LT'), toss: `按住${kb('B')}瞄准，松手`, dash: kb('A'), ult: kb('Y'), pause: kb('Start') }],
  touch: ['触屏', { cut: '凑近就砍', stab: '按住「串」', toss: '按住「甩」，松手', dash: '「闪」', ult: '「万丈」', pause: '右上角' }],
};
export function help(ui, el) {
  if (ui.G.game.state === 'pause') el.classList.add('dim');
  const holes = TIERS.slice(1, 4).map((t) => t.min).join(' / ');
  /** [图, 标题, 按键字段, 说明] */
  const tiles = [
    ['cut', '斩', 'cut', '砍死一个，剑长一点'], ['stab', '串', 'stab', '活着串上剑，它的本事归你'], ['fuse', '合', '', `${few(ui.G)}颗同色、一样大的，合成更大一颗`], ['toss', '甩', 'toss', '剑尖那颗砸出去，砸完就碎'],
    ['hole', '孔', '', `${holes} 米……一路多开孔`], ['snap', '断剑', '', '挨打掉剑尖，怪会捡来砍你'], ['open', '破绽', 'stab', '老大冒星星，扯它一块肉'],
  ];
  el.append(head(ui, '怎么玩', `串${few(ui.G)}个，合一个`, false));
  const tabs = h('<div class="seg tabs"></div>'), box = h(`<div class="hbox"><div class="tiles">${tiles.map(([g, n, k, t]) => `<div class="tile">${diagram(g)}<h3><b class="k">${n}</b><em data-k="${k}"></em></h3><p>${t}</p></div>`).join('')}<div class="tile keys"></div></div>
    <div class="ltab"><h3 class="k">奇招</h3><p>两种都到大的才算</p><ul>${LINKS.map((q) => `<li>${[q.a, q.b].map((k) => `<i style="--kc:${css(KINDS[k].color)}" title="${KINDS[k].name}">${icon(KINDS[k].icon)}</i>`).join('')}<b>${q.name}</b></li>`).join('')}</ul></div></div>`);
  el.querySelector('.head').append(tabs); el.append(box); let cur = null;
  const pick = (m) => {
    cur = m; const K = HAND[m][1]; box.querySelectorAll('[data-k]').forEach((n) => { n.innerHTML = K[n.dataset.k] ?? ''; });
    box.querySelector('.keys').innerHTML = [['闪开', K.dash], ['奥义万丈', K.ult], ['自动挥剑', K.auto], ['暂停', K.pause]].filter((q) => q[1]).map(([a, b]) => `<div><b>${a}</b><span>${b}</span></div>`).join('');
    bs.forEach((x) => setCls(x.b, 'sel', x.m === m));
  };
  const bs = Object.keys(HAND).map((m) => { const b = h(`<button data-n tabindex="-1"><span>${HAND[m][0]}</span></button>`); ui.tap(b, () => pick(m)); tabs.append(b); return { b, m }; });
  pick(ui.G.input.mode); ui.setFocus(bs.find((x) => x.m === cur).b);
  return {};
}
