// 标题与局外面板：标题、选关、铁匠铺、兵器架、设置、怎么玩。
import { STAGES, ENDLESS } from '../content/stages/index.js';
import { BOSSES } from '../content/bosses/index.js';
import { FORGE } from '../content/forge.js';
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
export function title(ui, el, data) {
  const G = ui.G, d = G.save.data, n = G.game.unlocked(), fresh = d.totals.runs === 0, all = G.game.allCleared(), again = data?.again;
  ui.endless = ENDLESS;
  el.innerHTML = `<div class="logobox ${again ? 'still' : ''}">${logoSvg()}<p class="tagline"><span class="k">砍得越多，剑就越长</span></p></div><nav class="menu"></nav>
    <div class="foot">${G.save.ok ? '' : '<span class="nosave">这里存不了档，关掉页面就从头来</span>'}${d.totals.maxLen > 0 ? `<span>${icon('sword')}最长 <b>${fmtLen(d.totals.maxLen)}</b> 米</span>` : ''}${d.totals.maxFinisher > 0 ? `<span>${icon('crown')}终结斩 <b>${fmtLen(d.totals.maxFinisher)}</b> 米</span>` : ''}${d.coins > 0 ? `<span>${icon('coin')}<b>${d.coins}</b></span>` : ''}</div>`;
  const m = el.querySelector('.menu'), open = STAGES[n - 1];
  m.append(ui.btn(fresh ? '拔剑出发' : all ? '再闯一遍' : '继续冒险', () => (all ? ui.go('stages') : ui.play(n - 1)), { cls: 'big yel', icon: 'sword', first: true, sub: fresh ? '' : all ? '挑一关，刷个新纪录' : `第 ${n} 关 ${open.name}` }));
  const g = h('<div class="mgrid"></div>'); m.append(g);
  g.append(
    ui.btn('选关', () => ui.go('stages'), { icon: 'map', cls: 'grn' }),
    all ? ui.btn('无尽剑途', () => ui.play('endless'), { icon: 'infinity', cls: 'pur' }) : ui.btn('无尽剑途', () => { ui.toast('打穿五关才开门'); }, { icon: 'lock', cls: 'locked' }),
    ui.btn('铁匠铺', () => ui.go('forge'), { icon: 'hammer', cls: 'org' + (FORGE.some((f) => (d.forge[f.id] ?? 0) < f.max && d.coins >= f.cost(d.forge[f.id] ?? 0)) ? ' dot' : '') }),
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

// ———————————— 选关 ————————————
const tree = (x, y, s, a, b) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-5 0V-22H5V0Z" fill="#8a4f2a"/><circle cx="0" cy="-36" r="20" fill="${a}"/><circle cx="-6" cy="-42" r="8" fill="${b}" stroke="none"/></g>`;
const shroom = (x, y, s, a) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-7 0L-5 -24H5L7 0Z" fill="#ffe9cf"/><path d="M-26 -22C-26 -48 26 -48 26 -22C16 -16 -16 -16 -26 -22Z" fill="${a}"/><circle cx="-10" cy="-31" r="4.5" fill="#fff" stroke="none"/><circle cx="9" cy="-34" r="5.5" fill="#fff" stroke="none"/></g>`;
const blade = (x, y, s, r, f, k) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})"><path d="M-7 4V-38L0 -52L7 -38V4Z" fill="${f}" transform="scale(1 -1) translate(0 48)"/><path d="M0 0V44L7 34V-8Z" fill="${k}" stroke="none"/><path d="M-15 -8H15" stroke-width="12"/><path d="M-15 -8H15" stroke="#ffc21f" stroke-width="6"/><path d="M0 -10V-26" stroke-width="12"/><path d="M0 -12V-26" stroke="#a8562e" stroke-width="6"/></g>`;
const DECOR = {
  s1: () => tree(58, 84, 1.15, '#3fae4a', '#9bf05a') + `<path d="M116 96V72H156V96Z" fill="#e0a05a"/><path d="M106 74L136 44L166 74Z" fill="#ff5a4e"/><path d="M130 96V82H142V96Z" fill="#4a2a1e"/>` + tree(92, 100, 0.72, '#4fc04a', '#b6ff6a'),
  s2: () => shroom(72, 96, 1.5, '#ff5fa2') + shroom(130, 88, 1.05, '#8b6bff') + shroom(108, 106, 0.62, '#33d6d6'),
  s3: () => `<path d="M66 90L114 28L162 90Z" fill="#ffc97a"/><path d="M114 28L162 90H126Z" fill="#e08a3f" stroke="none"/><path d="M66 90L114 28L162 90Z" fill="none"/><path d="M42 104V74M42 92H30V82M42 86H54V76" stroke-width="16"/><path d="M42 104V74M42 92H30V82M42 86H54V76" stroke="#37b88a" stroke-width="8.5"/>`,
  s4: () => `<path d="M40 96L54 50L68 96Z" fill="#cfefff"/><path d="M54 50L68 96H56Z" fill="#8fd3ff" stroke="none"/>` + blade(98, 58, 1.05, 8, '#f2fbff', '#a9d3ff') + blade(142, 72, 0.8, -12, '#f2fbff', '#a9d3ff'),
  s5: () => `<circle cx="136" cy="38" r="30" fill="#fff0b8"/><path d="M52 98V56H66V66H88V42H112V66H134V56H148V98Z" fill="#8a5fd9"/><path d="M46 58L59 34L72 58ZM82 44L100 12L118 44ZM128 58L141 34L154 58Z" fill="#ff5a7a"/><path d="M92 98V80C92 72 108 72 108 80V98Z" fill="#2a1840"/><path d="M96 54H104V62H96Z" fill="#ffe14a" stroke="none"/>`,
  endless: () => blade(100, 26, 1.7, 0, '#fff', '#ffb0d8') + `<path d="M60 84C40 66 40 104 60 92M140 84C160 66 160 104 140 92" stroke-width="0"/>`,
};
const isle = (def, id, locked) => {
  const g = def.ground ?? {}, C = locked ? ['#7a7396', '#5f587d', '#4a4368', '#3a3356'] : [css(g.top, '#7ed957'), css(g.edge, '#4fae3e'), css(g.side, '#b8754a'), css(g.side2, '#7a4a3a')];
  const T = 'M14 90C14 68 54 58 100 58C146 58 186 68 186 90C186 110 146 118 100 118C54 118 14 110 14 90Z';
  return `<svg viewBox="-6 -24 212 216" aria-hidden="true"><g stroke="#1d1238" stroke-width="6.5" stroke-linejoin="round" stroke-linecap="round" fill="none"><path d="M20 98L38 134L56 140L74 172L94 152L110 182L130 146L154 138L180 98Z" fill="${C[2]}"/><path d="M110 110L110 178L130 146L154 138L177 104Z" fill="${C[3]}" stroke="none"/><path d="${T}" transform="translate(0 11)" fill="${C[1]}"/><path d="${T}" fill="${C[0]}"/>${locked ? `<g transform="translate(66 26) scale(1.06)">${icon('lock').replace(/<svg[^>]*>|<\/svg>/g, '')}</g>` : (DECOR[id] ?? DECOR.s1)()}</g></svg>`;
};
const SPOT = [[10, 60], [26, 28], [42.5, 62], [59, 28], [75, 60], [91, 28]], SPOT_P = [[24, 13], [73, 24], [26, 42], [74, 55], [27, 73], [74, 86]];
export function stages(ui, el) {
  const G = ui.G, d = G.save.data, n = G.game.unlocked(), all = G.game.allCleared(), list = [...STAGES, ENDLESS], ok = (i) => (i < STAGES.length ? i < n : all);
  el.innerHTML = '<div class="sky"><i></i><i></i><i></i></div><div class="map"><svg class="path" preserveAspectRatio="none" viewBox="0 0 100 100"><path fill="none"/><path fill="none"/></svg></div><div class="sinfo"></div>';
  const top = head(ui, '选关', '哪座岛先挨刀'); el.prepend(top);
  const map = el.querySelector('.map'), info = el.querySelector('.sinfo'), sky = el.querySelector('.sky');
  const nodes = list.map((def, i) => {
    const s = d.stages[def.id], st = s?.stars ?? 0, end = i === STAGES.length;
    const b = h(`<button class="isle ${ok(i) ? '' : 'locked'}" data-n tabindex="-1" style="--i:${i}" aria-label="${esc(def.name)}">${isle(def, end ? 'endless' : `s${i + 1}`, !ok(i))}<span class="no k">${i + 1}</span>${end || !ok(i) ? '' : `<span class="st3">${[0, 1, 2].map((q) => icon(q < st ? 'star' : 'staroff')).join('')}</span>`}</button>`);
    if (end) b.querySelector('.no').innerHTML = icon('infinity');
    b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') pick(i); });
    ui.tap(b, () => { if (sel === i && ok(i)) go(); else { pick(i); if (!ok(i)) anim(b, SHAKE, 300, { easing: 'linear' }); } }); map.append(b); return b;
  });
  let sel = -1;
  const go = () => ui.play(sel === STAGES.length ? 'endless' : sel);
  function pick(i) {
    if (sel === i) return; sel = i; const def = list[i], s = d.stages[def.id], end = i === STAGES.length, o = ok(i), e = d.endlessBest, boss = BOSSES[def.boss];
    nodes.forEach((b, j) => setCls(b, 'sel', j === i)); setVar(sky, '--sky', o ? css(def.look?.sky, '#8fdcff') : '#4a4368');
    const cell = (ic, k, v) => `<div>${icon(ic)}<span>${k}</span><b>${v}</b></div>`;
    info.innerHTML = `<div class="sname"><h2 class="k">${esc(def.name)}</h2><p>${o ? esc(def.sub ?? '') : end ? '打穿五关，这扇门才开' : '先把上一座岛砍了再说'}</p></div>
      <div class="sstat">${!o ? '' : end ? cell('sword', '最长', e.len ? `${fmtLen(e.len)} 米` : '还没有') + cell('skull', '斩杀', e.kills || '还没有') + cell('hourglass', '撑了', e.time ? fmtTime(e.time) : '还没有') : cell('crown', '守岛的', boss?.name ?? '？？？') + cell('sword', '最长剑', s ? `${fmtLen(s.bestLen)} 米` : `目标 ${def.goalLen} 米`) + cell('edge', '终结斩', s?.bestFinisher ? `${fmtLen(s.bestFinisher)} 米` : '还没有')}</div>`;
    const b = o ? ui.btn('出发', go, { cls: 'big yel go', icon: 'sword' }) : ui.btn('锁着呢', () => anim(nodes[i], SHAKE, 300, { easing: 'linear' }), { cls: 'big locked go', icon: 'lock' }); info.append(b);
    anim(info.firstChild, [{ transform: 'translateX(-2rem)', opacity: 0 }, { transform: 'none', opacity: 1 }], 240);
  }
  const view = {
    layout() {
      const P = ui.portrait ? SPOT_P : SPOT; nodes.forEach((b, i) => { b.style.left = P[i][0] + '%'; b.style.top = P[i][1] + '%'; });
      let D = `M${P[0]}`; for (let i = 1; i < P.length; i++) { const a = P[i - 1], c = P[i], mx = (a[0] + c[0]) / 2, my = (a[1] + c[1]) / 2; D += ui.portrait ? `C${a[0]} ${my} ${c[0]} ${my} ${c[0]} ${c[1]}` : `C${mx} ${a[1]} ${mx} ${c[1]} ${c[0]} ${c[1]}`; }
      el.querySelectorAll('.path path').forEach((p) => p.setAttribute('d', D));
    },
    update: (dt) => top.tick(dt),
    nav(q) { if (q !== 'ok' || !nodes.includes(ui.focus)) return false; const i = nodes.indexOf(ui.focus); if (sel === i && ok(i)) go(); else pick(i); return true; },
  };
  view.layout(); pick(all ? 0 : n - 1); ui.setFocus(nodes[sel]);
  // 焦点移到岛上即选中
  el.addEventListener('focusin', (e) => { const i = nodes.indexOf(e.target); if (i >= 0 && ui.root.classList.contains('kbd')) pick(i); }); // 只跟键盘和手柄的焦点；点按走 click，头一下只看信息
  return view;
}

// ———————————— 铁匠铺 ————————————
export function forge(ui, el) {
  const G = ui.G, d = G.save.data, top = head(ui, '铁匠铺', '金币进炉，剑胚出炉');
  el.append(top); const grid = h('<div class="fgrid"></div>'); el.append(grid);
  const items = FORGE.map((f) => {
    const n = h(`<button class="fitem" data-n tabindex="-1"><span class="fic">${icon(f.icon)}</span><span class="ftx"><b class="k">${esc(f.name)}</b><em>${esc(f.desc)}</em><span class="pips">${'<i></i>'.repeat(f.max)}</span></span><span class="fr"><span class="fval" data-r="val"></span><span class="price" data-r="price"></span></span></button>`), r = refs(n), pips = [...n.querySelectorAll('.pips i')];
    const draw = () => {
      const lv = d.forge[f.id] ?? 0, max = lv >= f.max, c = max ? 0 : f.cost(lv);
      pips.forEach((q, i) => setCls(q, 'on', i < lv)); setCls(n, 'max', max); setCls(n, 'poor', !max && d.coins < c);
      r.val.innerHTML = max ? `<b>${esc(f.val(lv))}</b>` : `<u>${esc(f.val(lv))}</u> <i>&gt;</i> <b>${esc(f.val(lv + 1))}</b>`;
      r.price.innerHTML = max ? '满级' : `${icon('coin')}${c}`;
    };
    draw();
    ui.tap(n, () => {
      const lv = d.forge[f.id] ?? 0;
      if (lv >= f.max) { G.audio.play('deny'); ui.toast('已经锤到头了'); return; }
      const lack = f.cost(lv) - d.coins;
      if (!G.game.buyForge(f.id)) { anim(n, SHAKE, 300, { easing: 'linear' }); ui.toast(`金币不够，还差 ${lack}`); return; }
      items.forEach((q) => q.draw()); top.bump(); sparks(ui, n.querySelector('.fic')); anim(n, [{ transform: 'scale(1.08) rotate(-1.5deg)' }, { transform: 'scale(1)' }], 280); anim(pips[lv], [{ transform: 'scale(3)' }, { transform: 'scale(1)' }], 320);
    });
    grid.append(n); return { n, draw };
  });
  top.querySelector('.purse').before(ui.btn('兵器架', () => ui.open('swords'), { cls: 'pnk side', icon: 'double' }));
  ui.setFocus(items[0].n);
  return { update: (dt) => top.tick(dt) };
}

// ———————————— 兵器架 ————————————
export function swords(ui, el) {
  const G = ui.G, d = G.save.data, L = swordList(), top = head(ui, '兵器架', '顺手的那把，就是好剑');
  el.append(top); top.querySelector('.purse').before(ui.btn('铁匠铺', () => ui.open('forge'), { cls: 'org side', icon: 'hammer' }));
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
    mouse: ['键鼠', [['走路', kb('W', 'A', 'S', 'D')], ['挥剑', `${icon('mouseL')}按住左键 或 ${kb('J')}`], ['突刺', `${icon('mouseR')}右键 或 ${kb('E', 'K')}`], ['闪避', kb('空格')], ['奥义万丈', kb('Q')], ['自动挥剑', kb('F')], ['暂停', kb('Esc')]]],
    pad: ['手柄', [['走路', kb('左摇杆')], ['瞄准', kb('右摇杆')], ['挥剑', kb('RT', 'X')], ['突刺', kb('LT', 'B')], ['闪避', kb('A', 'RB')], ['奥义万丈', kb('Y', 'LB')], ['暂停', kb('Start')]]],
    touch: ['触屏', [['走路', '左边拖动'], ['挥剑', '按住「斩」'], ['突刺', '点「刺」'], ['闪避', '点「闪」'], ['奥义万丈', '剑意满了点「万丈」'], ['自动挥剑', '靠近敌人就砍']]],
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
