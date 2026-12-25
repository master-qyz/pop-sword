// 两局之间的画面：渡口选岛、倒下带走一只、通关加压、剑谱。
// 3D 部分由 play/ferry.js 搭台，这里贴字、接点击。
import * as THREE from 'three';
import { ENEMIES } from '../content/enemies/index.js';
import { STAGES } from '../content/stages/index.js';
import { BOSSES } from '../content/bosses/index.js';
import { KINDS, KIND_IDS } from '../content/kinds.js';
import { BIGS } from '../content/bigs.js';
import { DEPTH, kindsOf, mainKind } from '../content/islands.js';
import { MAX_PRESS, PRESS } from '../content/press.js';
import { RANK } from '../play/stack.js';
import { shared, toonMat, toonMesh } from '../render/toon.js';
import { clamp, fmtLen } from '../core/util.js';
import { icon } from './icons.js';
import { head, rackHint } from './menus.js';
import { kc } from './hud.js';
import { h, css, esc, setCls, anim, fmtTime, SHAKE } from './dom.js';

/** 一种怪的圆徽，和剑上、牌上的同一个图标 */
export const chip = (k, cls = '') => `<i class="kd ${cls}" style="${kc(k)}">${icon(KINDS[k].icon)}</i>`;
/** 摆位置：只在挪了半个像素以上时才写 */
const put = (n, x, y) => { x = Math.round(x * 2) / 2; y = Math.round(y * 2) / 2; if (n._px !== x || n._py !== y) { n._px = x; n._py = y; n.style.transform = `translate(${x}px,${y}px)`; } };
/** 刚换到这个画面时玩家多半还在狂点：头 sec 秒里按下的一概不算，哪怕过后才松手；一直没停手就一直不算，停一下才认 */
function guard(sec) {
  let t = sec, early = false;
  return { tick(dt) { t -= dt; }, poke() { early = t > 0; if (early) t = Math.max(t, 0.35); }, get ok() { return t <= 0 && !early; }, nav(d) { if (d !== 'ok' && d !== 'back' && d !== 'alt') return false; early = false; return t > 0; } };
}
/** 光标划过就算选中，键盘、手柄、鼠标走的是同一个焦点。牌子自己挪到光标底下不算 */
const hover = (ui, n) => { n.addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch' && (e.movementX || e.movementY)) ui.setFocus(n); }); return n; };
/** 用手指点的人没有"选中"这回事，别给他看焦点框 */
const pointing = (ui) => ui.G.input.mode !== 'touch' || ui.root.classList.contains('kbd');

// ———————————— 渡口 ————————————
/** 三座岛各一块牌子：叫什么、差几米、住着谁、给什么。点牌子或点岛都是出发 */
export function ferryPanel(ui, el, { isles }) {
  const G = ui.G, F = G.ferry, len = G.sword.len, final = isles[0].final, lock = guard(0.35), top = mainKind(G); let done = false, last = -1, shown = '';
  el.innerHTML = `<header class="fh"><h1 class="k">${final ? '最后一座' : '剑当桥，走'}</h1><p class="k">第 ${G.run.depth + 1} 座，一共 ${DEPTH.length} 座</p></header><div class="signs"></div><div class="dtip"><b class="k">${fmtLen(len)} 米</b></div>`;
  const box = el.querySelector('.signs'), tip = el.querySelector('.dtip'), hd = el.querySelector('.fh'), size = [], far = isles.reduce((m, q, i) => (q.ok ? i : m), 0);
  const go = (i) => {
    if (done) return F.hurry(); if (!lock.ok || i < 0) return;
    if (!isles[i].ok) { G.audio.play('deny'); anim(nodes[i].firstElementChild, SHAKE, 300, { easing: 'linear' }); return; }
    done = true; el.classList.add('bye'); G.audio.play('pick'); F.go(i, () => ui.wipe(() => G.game.land(i)));
  };
  const nodes = isles.map((q, i) => {
    const g = q.gift, all = [...q.kinds, ...(q.guest ? [q.guest] : [])].sort((a, b) => (b === top) - (a === top)); // 剑上最多的那种排头一个、套金圈：哪座岛能接着养大它，一眼看出来
    const n = h(`<button class="isg ${q.ok ? '' : 'nay'} ${final ? 'fin' : ''}" data-n tabindex="-1" ${i === far ? 'data-first' : ''} style="--ac:${css(q.def.ground?.rim)}"><span class="isb">
      <span class="s1"><b class="k">${esc(q.def.name)}</b>${q.ok ? '' : `<em>差 ${fmtLen(Math.max(0.1, q.need - len))} 米</em>`}</span>
      <span class="s2">${all.map((k) => chip(k, k === top ? 'mine' : '')).join('')}</span>
      <span class="s3">${final ? `${icon('crown')}<b>${esc(BOSSES[q.def.boss].name)}</b>` : ''}${g.id === 'trio' ? chip(g.kind) : icon(g.icon)}<b>${g.grow ? `剑长 ${fmtLen(g.grow(G.run.depth))} 米` : esc(g.name)}</b></span></span></button>`);
    ui.tap(n, () => go(i), null); hover(ui, n); box.append(n); return n;
  });
  // 岛本身也能点；人已经跑起来了，再点哪儿都算"快点"。点牌子的那一下自己会冒泡上来，不能算第二下
  el.addEventListener('click', (e) => { if (!e.target.closest('button')) go(F.isleAt(e.clientX, e.clientY)); });
  const layout = () => { F.relayout(); nodes.forEach((n, i) => { size[i] = [n.offsetWidth, n.offsetHeight]; }); size.tip = [tip.offsetWidth, tip.offsetHeight]; size.top = hd.offsetTop + hd.offsetHeight; const c = getComputedStyle(el); size.in = [c.paddingLeft, c.paddingRight, c.paddingBottom].map(parseFloat); };
  /** 牌子跟着岛走：横屏挂在岛头顶，竖屏排在岛右边；挤在一起时互相让开 */
  const place = () => {
    const W = innerWidth, H = innerHeight, u = ui.u, port = ui.portrait, m = u * 0.9, [ml, mr, mb] = size.in.map((v) => v + m), at = F.isles.map((o) => F.signAt(o));
    if (port) {
      const y = at.map((a, i) => a.y - size[i][1] * 0.5); if (final) y[0] = size.top + u * 1.6;
      for (let i = 0, lim = H - mb - u * 0.2; i < y.length; i++) { y[i] = Math.min(y[i], lim - size[i][1]); lim = y[i] - u * 0.7; } // 近的在下
      for (let i = y.length - 1, lim = size.top + u * 0.8; i >= 0; i--) { y[i] = Math.max(y[i], lim); lim = y[i] + size[i][1] + u * 0.7; }
      nodes.forEach((n, i) => put(n, W - size[i][0] - mr, y[i]));
    } else {
      const x = at.map((a, i) => a.x - size[i][0] / 2), top = size.top + u * (final ? 1.2 : 0.7);
      for (let i = x.length - 1, lim = W - mr; i >= 0; i--) { x[i] = Math.min(x[i], lim - size[i][0]); lim = x[i] - u * 0.8; }
      for (let i = 0, lim = ml; i < x.length; i++) { x[i] = Math.max(x[i], lim); lim = x[i] + size[i][0] + u * 0.8; }
      if (final) { x[0] = Math.max(ml, at[0].x - size[0][0] - u * 9); at[0].y += u * 7; } // 天城只有一座，牌子让到旁边，别挡着城和月亮
      nodes.forEach((n, i) => { put(n, x[i], Math.max(top, at[i].y - size[i][1] - u * 1.1)); n.style.setProperty('--tx', `${Math.round(clamp(at[i].x - x[i], u * 1.6, size[i][0] - u * 1.6))}px`); });
    }
    const e = F.tipAt(); put(tip, clamp(e.x - size.tip[0] * (port ? 0.5 : 0.62), ml, W - size.tip[0] - mr), clamp(port ? e.y - size.tip[1] - u * 0.8 : e.y + u * 1.2, m, H - size.tip[1] - mb));
  };
  return {
    noSpace: true, layout, poke: lock.poke, nav: (d) => { if (done) { F.hurry(); return true; } return lock.nav(d) || d === 'back'; },
    update(dt) {
      lock.tick(dt); if (!size.length) layout();
      const i = pointing(ui) ? nodes.indexOf(ui.focus) : -1; if (i !== last && !done) { if (last >= 0 && i >= 0) G.audio.play('click'); last = i; if (i >= 0) F.focus(i, [...isles[i].kinds, isles[i].guest]); nodes.forEach((n, j) => setCls(n, 'sel', j === i)); }
      const now = fmtLen(len - (G.run.gain ?? 0) * (1 - F.out)); if (now !== shown) { shown = now; tip.firstElementChild.textContent = `${now} 米`; } // 终结斩点出来的那一截，当着面涨上去
      place(); nodes.forEach((n, j) => setCls(n, 'in', F.t > 0.3 + j * 0.05)); setCls(tip, 'in', F.t > 0.42);
    },
  };
}

// ———————————— 倒下 ————————————
/** 断剑横在眼前，剑上几种怪就是几个大按钮：点一只，直接站进新的一局 */
export function dead(ui, el, res) {
  const G = ui.G, F = G.ferry, L = res.seats, lock = guard(res.again ? 0.1 : 0.5); let done = false, last = -1;
  el.innerHTML = `<header class="dh"><h1 class="k">${L.length ? '剑断了，带一只走' : '剑断了'}</h1><p class="k">第 ${res.depth + 1} 座岛，剑长 ${fmtLen(res.len)} 米${res.newLen ? '，<b>从没这么长过</b>' : ''}</p></header>
    <div class="dbs"></div><div class="dlow">${res.almost.map((s) => `<p class="dal">${esc(s)}</p>`).join('')}<nav class="dmenu"></nav></div>`;
  const row = el.querySelector('.dbs'), low = el.querySelector('.dlow'), hd = el.querySelector('.dh'), menu = el.querySelector('.dmenu'), zones = F.zones;
  const go = (carry, wait) => { if (done || !lock.ok) return; done = true; G.audio.play('forge'); ui.after(wait, () => ui.begin({ carry })); };
  const take = (i) => { if (done || !lock.ok) return; F.take(i); el.classList.add('bye'); go(G.game.carried(L.find((s) => s.k === G.crew.seats[zones[i].seat].k)), 0.16); };
  const top = zones.reduce((m, z, i) => (m < 0 || G.crew.seats[z.seat].n > G.crew.seats[zones[m].seat].n ? i : m), -1);
  const nodes = zones.map((z, i) => {
    const k = G.crew.seats[z.seat].k, n = h(`<button class="db" data-n tabindex="-1" ${i === top ? 'data-first' : ''} aria-label="带${KINDS[k].title}走"><span class="nm" style="${kc(k)}"><b class="k">${KINDS[k].title}</b></span></button>`);
    ui.tap(n, () => take(i), null); hover(ui, n); row.append(n); return n;
  });
  if (!L.length) menu.append(ui.btn('再来', () => go(null, 0), { cls: 'big yel', icon: 'retry', first: true }));
  menu.append(ui.btn('换剑', () => { if (lock.ok && !done) ui.go('swords'); }, { cls: 'gry' + (rackHint(G.save.data) === '有新货' ? ' dot' : ''), icon: 'sword' }),
    ui.btn('回标题', () => { if (lock.ok && !done) { done = true; ui.wipe(() => G.game.toTitle()); } }, { cls: 'gry back', icon: 'home' }));
  /** 剑上按剑的走向挪，出了剑才到底下那排按钮；从按钮往上回到刚才那只 */
  const step = (d) => {
    if (!nodes.length || d === 'ok' || d === 'back' || d === 'alt') return false; const i = nodes.indexOf(ui.focus), [prev, next] = ui.portrait ? ['down', 'up'] : ['left', 'right'];
    if (i < 0) { if (d !== 'up') return false; ui.setFocus(nodes[Math.max(0, last)]); return true; }
    if (d === 'down' && !(ui.portrait && i > 0)) { last = i; ui.setFocus(menu.firstChild); } else if (d === prev || d === next) ui.setFocus(nodes[clamp(i + (d === next ? 1 : -1), 0, nodes.length - 1)]);
    return true;
  };
  const layout = () => F.fit((hd.offsetTop + hd.offsetHeight) / innerHeight, low.offsetTop / innerHeight); layout();
  return {
    noSpace: true, layout, poke: lock.poke, nav: (d) => lock.nav(d) || step(d),
    update(dt) {
      lock.tick(dt); const port = ui.portrait, i = pointing(ui) ? nodes.indexOf(ui.focus) : -1; if (!done) { F.hold(i); nodes.forEach((n, j) => setCls(n, 'sel', j === i)); }
      nodes.forEach((n, j) => { // 点击区就是它在剑身上占的那一段，往两边放宽到手指好点
        const z = F.zoneAt(j), long = Math.max(z.len + ui.u * 0.6, 60), wide = Math.max(z.fat * 1.25, ui.u * 9), w = Math.round(port ? Math.min(wide, innerWidth * 0.7) : long), hh = Math.round(port ? long : wide);
        if (n._w !== w || n._h !== hh) { n._w = w; n._h = hh; n.style.width = `${w}px`; n.style.height = `${hh}px`; } put(n, z.x - w / 2, z.y - hh / 2);
      });
      setCls(el, 'in', F.t > 0.26);
    },
  };
}

// ———————————— 通关 ————————————
export function result(ui, el, res) {
  const G = ui.G, r = res.run, at = r.press, next = Math.min(MAX_PRESS, at + 1), rule = PRESS[next - 1], top = at >= MAX_PRESS, lock = guard(res.again ? 0.1 : 0.5), n = res.seats.reduce((s, q) => s + q.n, 0); let gone = false;
  const go = (press) => { if (gone || !lock.ok) return; gone = true; G.game.setPress(press); ui.begin({ carry: null, press }); };
  el.innerHTML = `<header class="rh"><h1 class="k">一剑开天</h1><ul class="rs">${[[fmtLen(res.len), '米长'], [n, '只在剑上'], [fmtTime(r.time), '打穿']].map(([a, b]) => `<li><b class="k">${a}</b><span class="k">${b}</span></li>`).join('')}</ul></header>
    <div class="rlow">${top ? '<div class="law"><b class="k">十层</b><p><strong>全打穿了</strong><span>魔王托人带话，求你歇两天</span></p></div>'
    : `<div class="law ${res.pressUp ? 'fresh' : ''}"><b class="k">${next}</b><p><strong>剑压：${esc(rule.name)}</strong><span>${esc(rule.desc)}</span></p></div>`}<nav class="dmenu"></nav></div>`;
  const m = el.querySelector('.dmenu'); m.append(ui.btn(top ? '再来一把' : '加上它再来', () => go(next), { cls: 'big yel', icon: 'sword', first: true }));
  if (!top) m.append(ui.btn(at ? `还打 ${at} 层` : '不加', () => go(at), { cls: 'gry' }));
  m.append(ui.btn('回标题', () => { if (lock.ok && !gone) { gone = true; ui.wipe(() => G.game.toTitle()); } }, { cls: 'gry back', icon: 'home' }));
  return { noSpace: true, layout: () => G.ferry.relayout(), poke: lock.poke, nav: lock.nav, update(dt) { lock.tick(dt); } };
}

// ———————————— 剑谱 ————————————
/** 集了多少：九种各有大、巨、王三格，加上拔起过的大家伙 */
export const dexCount = (d) => ({ n: KIND_IDS.reduce((n, k) => n + Math.max(0, (d.dex[k] ?? 0) - 1), 0) + Object.keys(BIGS).filter((id) => d.bigs[id]).length, max: KIND_IDS.length * 3 + Object.keys(BIGS).length });
/** 有没有得了还没翻过的（翻过的记在 seen 里） */
export const dexNew = (d) => KIND_IDS.some((k) => d.dex[k] > 0 && !d.seen[`x_${k}${d.dex[k]}`]) || Object.keys(BIGS).some((id) => d.bigs[id] && !d.seen['x_' + id]);
const landOf = (k) => STAGES.find((q) => kindsOf(q).includes(k))?.name ?? '岛上';

/** 小像：借主画面的画布画一张，马上抄走（这一帧随后会被正常画面盖掉）。画过的一直留着 */
const SHOTS = new Map(); let rig = null;
function shoot(G, id, look) {
  const V = G.view, R = V.renderer, cv = R.domElement, N = Math.min(224, cv.width, cv.height), arch = G.arch.defs.get(id), pr = R.getPixelRatio(); if (!arch) return ''; const geo = (arch.geo ??= arch.build()); if (!geo.boundingBox) geo.computeBoundingBox();
  if (!rig) {
    const s = new THREE.Scene(), sun = new THREE.DirectionalLight(0xfff4e0, 2.4); sun.position.set(-2, 4, 5); s.add(new THREE.HemisphereLight(0xffffff, 0x9a88d0, 1.6), sun); s.background = new THREE.Color();
    rig = { s, cam: new THREE.PerspectiveCamera(22, 1, 0.1, 400), mat: toonMat() }; rig.mat.userData.flashColor.value.set(0x6a55a8);
  }
  const m = toonMesh(geo, { mat: rig.mat, shadow: false }), b = geo.boundingBox, y0 = Math.max(b.min.y, -0.3), top = b.max.y + (look.crown ? (b.max.y - y0) * 0.36 : 0), H = top - y0, W = Math.max(b.max.x - b.min.x, (b.max.z - b.min.z) * 0.8), F = Math.max(H, W) * 0.56, g = new THREE.Group(); g.add(m);
  if (look.crown) { const cr = G.arch.defs.get('kingcrown'), c = toonMesh((cr.geo ??= cr.build()), { mat: rig.mat, shadow: false }); c.position.y = b.max.y * 0.93; c.scale.setScalar(Math.max(b.max.y, W * 0.7) * 0.44); g.add(c); }
  g.rotation.y = -0.42; rig.s.add(g); rig.mat.userData.flash.value = look.dark ? 1 : 0; rig.s.background.set(look.bg);
  const D = F / Math.tan(11 * Math.PI / 180), mid = y0 + H / 2; rig.cam.position.set(0, mid + D * 0.2, D); rig.cam.lookAt(0, mid, 0);
  const px = shared.uOutPx.value, vw = shared.uView.value.clone(); shared.uOutPx.value = N * 0.017; shared.uView.value.set(N, N);
  R.setViewport(0, 0, N / pr, N / pr); R.setScissor(0, 0, N / pr, N / pr); R.setScissorTest(true); R.render(rig.s, rig.cam);
  const out = document.createElement('canvas'); out.width = out.height = N; out.getContext('2d').drawImage(cv, 0, cv.height - N, N, N, 0, 0, N, N);
  R.setScissorTest(false); R.setViewport(0, 0, innerWidth, innerHeight); shared.uOutPx.value = px; shared.uView.value.copy(vw); rig.s.remove(g);
  return out.toDataURL();
}

export function dex(ui, el) {
  const G = ui.G, d = G.save.data, { n, max } = dexCount(d), jobs = [], cells = [], hd = head(ui, '剑谱', `${n} / ${max}`, false); el.append(hd);
  const body = h('<div class="dx"><div class="dxg"></div><aside class="dxi"></aside></div>'), grid = body.querySelector('.dxg'), side = body.querySelector('.dxi'); el.append(body);
  const img = (id, look) => { const key = `${id}${look.crown ? '王' : ''}${look.dark ? 0 : 1}`; if (!SHOTS.has(key) && !jobs.some((j) => j.key === key)) jobs.push({ key, id, look }); return `<img alt="" data-s="${key}" ${SHOTS.get(key) ? `src="${SHOTS.get(key)}"` : 'hidden'}>`; };
  const pips = (lv, txt) => `<span class="pips">${[2, 3, 4].map((v) => `<i class="${lv >= v ? 'got' : ''}">${txt ? RANK[v - 1] : ''}</i>`).join('')}</span>`;
  const show = (c) => { if (cells.sel === c) return; if (cells.sel) setCls(cells.sel.n, 'sel', false); cells.sel = c; setCls(c.n, 'sel', true); setCls(c.n, 'fresh', false); side.innerHTML = c.info(); setCls(side, 'dim2', !c.got); anim(side, [{ transform: 'translateX(.6rem)' }, { transform: 'none' }], 160); };
  const cell = (c) => { c.fresh = c.got && !d.seen['x_' + c.key]; setCls(c.n, 'fresh', c.fresh); cells.push(c); ui.tap(c.n, () => { ui.setFocus(c.n); show(c); }); hover(ui, c.n); grid.append(c.n); };
  grid.append(h('<h2 class="k">怪</h2>'));
  for (const k of KIND_IDS) {
    const K = KINDS[k], lv = d.dex[k] ?? 0, who = ENEMIES[K.food], pic = () => img(who.arch ?? K.food, { crown: lv > 3, dark: !lv, bg: lv ? K.color : 0x3b2a66 });
    cell({ key: k + lv, got: lv > 0, n: h(`<button class="dt r${lv} ${lv ? '' : 'dim2'}" data-n tabindex="-1" style="${kc(k)}"><span class="dp">${pic()}</span><b>${lv ? K.title : '？'}</b>${pips(lv)}</button>`),
      info: () => `<div class="dp r${lv}" style="${kc(k)}">${pic()}</div><h2 class="k">${lv ? RANK[lv - 1] + esc(who.name) : '？？？'}</h2>${lv ? `<p class="dw" style="${kc(k)}"><b>${icon(K.icon)}${K.title}</b></p><p>${esc(K.say)}</p>${pips(lv, true)}` : `<p>${esc(landOf(k))}有它的脚印</p>`}` });
  }
  grid.append(h('<h2 class="k">大家伙</h2>'));
  for (const b of Object.values(BIGS)) {
    const got = !!d.bigs[b.id], land = STAGES.find((s) => s.id === b.land), pic = () => img(b.arch, { dark: !got, bg: got ? land.sky?.mid ?? 0x8fdcff : 0x3b2a66 });
    cell({ key: b.id, got, n: h(`<button class="dt bg ${got ? '' : 'dim2'}" data-n tabindex="-1"><span class="dp">${pic()}</span><b>${got ? esc(b.name) : '？'}</b></button>`),
      info: () => `<div class="dp bg">${pic()}</div><h2 class="k">${got ? esc(b.name) : '？？？'}</h2>${got ? `<p class="dw"><b>${icon(b.icon)}${esc(b.power)}</b></p><p>${esc(b.say)}</p>` : `<p>长在${esc(land.name)}，剑够长才拔得动</p>`}` });
  }
  const first = cells.find((c) => c.fresh) ?? cells.find((c) => c.got) ?? cells[0]; first.n.setAttribute('data-first', ''); show(first);
  return {
    update() {
      const f = cells.find((c) => c.n === ui.focus); if (f && f !== cells.sel) show(f);
      const j = jobs.shift(); if (!j) return; const url = SHOTS.get(j.key) ?? shoot(G, j.id, j.look); SHOTS.set(j.key, url); if (url) for (const n of el.querySelectorAll(`[data-s="${j.key}"]`)) { n.src = url; n.hidden = false; anim(n, [{ opacity: 0 }, { opacity: 1 }], 140, { fade: true }); }
    },
    leave() { let w = false; for (const c of cells) if (c.fresh) { d.seen['x_' + c.key] = 1; w = true; } if (w) G.save.write(); }, // 翻过一遍就不算新的了
  };
}
