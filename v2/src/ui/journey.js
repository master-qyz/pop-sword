// 两把之间的画面：渡口选岛、死后带走一颗、通关加压、剑谱。
// 3D 部分由 play/ferry.js 搭台，这里贴字、接点击，并把"剑上有什么"和"岛上有什么"对上号。
import * as THREE from 'three';
import { ENEMIES } from '../content/enemies/index.js';
import { STAGES } from '../content/stages/index.js';
import { BOSSES } from '../content/bosses/index.js';
import { KINDS, KIND_IDS, KIND_OF, LINKS, RANK, MAX_LV } from '../content/kinds.js';
import { DEPTH, kindsOf } from '../content/islands.js';
import { OMENS } from '../content/omens.js';
import { MAX_PRESS, PRESS } from '../content/press.js';
import { shared, toonMat, toonMesh } from '../render/toon.js';
import { clamp, fmtLen } from '../core/util.js';
import { icon } from './icons.js';
import { head, rackHint } from './menus.js';
import { h, css, esc, few, setCls, anim, fmtTime } from './dom.js';

/** 一颗怪的徽章：颜色是种，大小是级 */
export const beadTag = (b, cls = '') => `<span class="bead l${b.lv} ${cls}" style="--kc:${css(KINDS[b.k].color)};--kd:${css(KINDS[b.k].dark)}">${icon(KINDS[b.k].icon)}<b class="k">${RANK[b.lv]}</b></span>`;
export const beadTitle = (b) => `${RANK[b.lv]}${ENEMIES[b.id]?.name ?? KINDS[b.k].name}`;
const kc = (k) => `--kc:${css(KINDS[k].color)};--kd:${css(KINDS[k].dark)}`;
/** 摆位置：只在挪了半个像素以上时才写 */
const put = (n, x, y) => { x = Math.round(x * 2) / 2; y = Math.round(y * 2) / 2; if (n._px !== x || n._py !== y) { n._px = x; n._py = y; n.style.transform = `translate(${x}px,${y}px)`; } };
/** 刚换到这个画面时玩家多半还在狂点：头 sec 秒里按下的一概不算，哪怕过后才松手；一直没停手就一直不算，停一下才认 */
function guard(sec) {
  let t = sec, early = false;
  return { tick(dt) { t -= dt; }, poke() { early = t > 0; if (early) t = Math.max(t, 0.35); }, get ok() { return t <= 0 && !early; }, nav(d) { if (d !== 'ok' && d !== 'back' && d !== 'alt') return false; early = false; return t > 0; } };
}
/** 光标划过就算选中，键盘、手柄、鼠标走的是同一个焦点。牌子自己挪到光标底下不算 */
const hover = (ui, n) => { n.addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch' && (e.movementX || e.movementY)) ui.setFocus(n); }); return n; };

// ———————————— 渡口 ————————————
/** 这座岛上那一种怪叫什么 */
const localName = (q, k) => ENEMIES[q.def.table.find((e) => KIND_OF[e.id] === k)?.id ?? KINDS[k].food].name;
/** 剑上的东西和这座岛对得上号吗？挑最馋人的一条：{ w 分量, text, beads 对上号的那几颗, icon } */
function matchUp(G, q) {
  const L = G.beads.list, fuse = G.stats.fuse ?? 3, top = G.stats.topLv ?? MAX_LV, lv = OMENS[q.omen]?.lv ?? 1, here = [...new Set([...q.kinds, q.guest].filter(Boolean))], known = G.save.data.links, out = [];
  const same = (k, l) => L.filter((b) => b.k === k && b.lv === l), name = (k) => localName(q, k);
  if (q.gift.id === 'bead') { const s = same(q.gift.kind, 2); if (s.length >= fuse - 1) out.push({ w: 100, beads: s, icon: 'star', text: '送的那颗正好凑上' }); }
  for (const k of here) {
    const s = same(k, lv), up = lv === 1 ? same(k, 2) : [];
    if (s.length >= fuse - 1 && lv < top) out.push({ w: 70 + lv * 10, beads: s, icon: KINDS[k].icon, k, text: `有${name(k)}，差一只就合` });
    else if (s.length && s.length === fuse - 2) out.push({ w: 26, beads: s, icon: KINDS[k].icon, k, text: `有${name(k)}，还差两只` });
    if (up.length >= fuse - 1 && top > 2) out.push({ w: 62, beads: up, icon: KINDS[k].icon, k, text: `再养只大的就出巨${ENEMIES[up[0].id].name}` });
  }
  const big = {}; for (const b of L) if (b.lv >= 2 && (big[b.k]?.lv ?? 0) < b.lv) big[b.k] = b;
  for (const q2 of LINKS) for (const [a, b] of [[q2.a, q2.b], [q2.b, q2.a]]) if (big[a] && !big[b] && here.includes(b)) { const one = lv >= 2; out.push({ w: (one ? 66 : 44) + (known[q2.id] ? 0 : 6), beads: [big[a]], icon: known[q2.id] ? q2.icon : 'star', k: b, text: `${one ? `串只${name(b)}就` : `养大${name(b)}，`}出${known[q2.id] ? `「${q2.name}」` : '新招'}` }); }
  return out.sort((a, b) => b.w - a.w)[0] ?? null;
}
const giftName = (g) => (g.id === 'bead' ? `送一颗大${ENEMIES[KINDS[g.kind].food].name}` : g.name);

export function ferryPanel(ui, el, { isles }) {
  const G = ui.G, F = G.ferry, best = G.sword.best, final = isles[0].final, lock = guard(0.42), hints = isles.map((q) => matchUp(G, q)); let done = false, last = -1;
  el.innerHTML = `<header class="fh"><h1 class="k">${final ? '最后一座了' : '把剑当桥，走'}</h1><p class="k">${final ? `剑上这几位，陪你到头` : `第 ${G.run.depth + 1} 座，一共 ${DEPTH.length} 座`}</p></header><div class="signs"></div><div class="dtip"><b class="k">${fmtLen(best)} 米</b></div>`;
  const box = el.querySelector('.signs'), tip = el.querySelector('.dtip'), p = {}, size = [];
  // 默认停在"够得着、又最对得上"的那座
  let def = 0, ds = -1; isles.forEach((q, i) => { const s = q.ok ? (hints[i]?.w ?? 0) + i * 22 : -1; if (s > ds) { ds = s; def = i; } });
  const go = (i) => {
    if (done || !lock.ok) return;
    if (!isles[i].ok) { G.audio.play('deny'); anim(nodes[i].firstElementChild, [0, -8, 7, -5, 3, 0].map((x) => ({ transform: `translateX(${x}px)` })), 300, { easing: 'linear' }); return; }
    done = true; el.classList.add('gone'); G.audio.play('pick'); F.go(i, () => ui.wipe(() => G.game.land(i)));
  };
  const nodes = isles.map((q, i) => {
    const o = OMENS[q.omen], hit = hints[i], here = q.kinds, big = hit?.k;
    const dist = !q.need ? '' : q.ok ? `<em class="dst">${fmtLen(q.need)} 米</em>` : `<em class="dst nay">还差 ${fmtLen(Math.max(0.1, q.need - best))} 米</em>`;
    const n = h(`<button class="isg ${q.ok ? '' : 'off'} ${final ? 'fin' : ''}" data-n tabindex="-1" ${i === def ? 'data-first' : ''} style="--ac:${css(q.def.ground?.rim)};--oc:${o ? css(o.color) : 'var(--paper)'}"><span class="isb">
      <span class="s1"><b class="k">${esc(q.def.name)}</b>${dist}</span>
      ${final ? `<span class="s2 calm"><i>${icon('crown')}</i><b>${esc(BOSSES[q.def.boss].name)}</b><em>坐在月亮底下等你</em></span>` : o ? `<span class="s2"><i>${icon(o.icon)}</i><b>${esc(o.name)}</b><em>${esc(o.desc)}</em></span>` : '<span class="s2 calm"><b>没什么怪事</b><em>照常打就行</em></span>'}
      <span class="s3"><span class="ks">${here.map((k) => `<i class="${k === big ? 'hot' : ''}" style="${kc(k)}">${icon(KINDS[k].icon)}</i>`).join('')}${q.guest ? `<i class="gst ${q.guest === big ? 'hot' : ''}" style="${kc(q.guest)}">${icon(KINDS[q.guest].icon)}<u>稀客</u></i>` : ''}</span></span><span class="gft"><em>见面礼</em>${icon(q.gift.icon)}<b>${esc(giftName(q.gift))}</b></span>
      ${hit ? `<span class="s4 ${hit.w >= 60 ? 'hot2' : ''}">${icon(hit.icon)}<b>${esc(hit.text)}</b></span>` : ''}</span></button>`);
    ui.tap(n, () => go(i), null); hover(ui, n); box.append(n); return n;
  });
  const layout = () => { F.relayout(); nodes.forEach((n, i) => { size[i] = [n.offsetWidth, n.offsetHeight]; }); size.tip = [tip.offsetWidth, tip.offsetHeight]; };
  /** 牌子跟着岛走：横屏挂在岛头顶，竖屏排在岛右边；挤在一起时互相让开 */
  const place = () => {
    const W = innerWidth, H = innerHeight, u = ui.u, port = ui.portrait, m = u * 0.9, at = F.isles.map((o) => F.signAt(o, {}));
    if (port) {
      const y = at.map((a, i) => a.y - size[i][1] * 0.5), foot = H - m * 1.2, lead = u * 3.9;
      if (final) y[0] = u * 4.6;
      for (let i = 0, lim = foot; i < y.length; i++) { y[i] = Math.min(y[i], lim - size[i][1]); lim = y[i] - u * 0.7; } // 近的在下
      for (let i = y.length - 1, lim = lead; i >= 0; i--) { y[i] = Math.max(y[i], lim); lim = y[i] + size[i][1] + u * 0.7; }
      nodes.forEach((n, i) => put(n, W - size[i][0] - m, y[i]));
    } else {
      const x = at.map((a, i) => a.x - size[i][0] / 2), top = u * (final ? 6 : ui.root.classList.contains('short') ? 3.9 : 5.4);
      for (let i = x.length - 1, lim = W - m; i >= 0; i--) { x[i] = Math.min(x[i], lim - size[i][0]); lim = x[i] - u * 0.8; }
      for (let i = 0, lim = m; i < x.length; i++) { x[i] = Math.max(x[i], lim); lim = x[i] + size[i][0] + u * 0.8; }
      if (final) { x[0] = Math.max(m, at[0].x - size[0][0] - u * 9); at[0].y += u * 7; } // 天城只有一座，牌子让到旁边，别挡着城和月亮
      nodes.forEach((n, i) => { put(n, x[i], Math.max(top, at[i].y - size[i][1] - u * 1.1)); n.style.setProperty('--tx', `${Math.round(clamp(at[i].x - x[i], u * 1.6, size[i][0] - u * 1.6))}px`); });
    }
    const e = F.tipAt(p); put(tip, clamp(e.x - size.tip[0] * (port ? 0.5 : 0.62), m, W - size.tip[0] - m), clamp(port ? e.y - size.tip[1] - u * 0.8 : e.y + u * 1.2, m, H - size.tip[1] - m));
  };
  return {
    noSpace: true, layout, poke: lock.poke, nav: (d) => lock.nav(d) || d === 'back',
    update(dt) {
      lock.tick(dt); if (!size.length) layout();
      const i = nodes.indexOf(ui.focus); if (i !== last && i >= 0) { if (last >= 0) G.audio.play('click'); last = i; F.focus(i, hints[i]?.beads ?? []); nodes.forEach((n, j) => setCls(n, 'sel', j === i)); }
      place(); nodes.forEach((n, j) => setCls(n, 'in', F.t > 0.36 + j * 0.06)); setCls(tip, 'in', F.t > 0.5);
    },
  };
}

/** 这一把挣了多少、离下一把剑还差多少 */
const purse = (G, res) => { const n = (res.run.banked ?? 0) + res.bonus, r = rackHint(G.save.data); return n > 0 ? `<div class="dal"><p>+${n} 金币${r === '有新货' ? '，够换把新剑了，回标题就能换' : r.startsWith('差') ? `，再攒 ${r.slice(2, -3)} 就能换把剑` : ''}</p></div>` : ''; };

// ———————————— 倒下 ————————————
export function dead(ui, el, res) {
  const G = ui.G, F = G.ferry, L = res.beads, lock = guard(0.5); let done = false, sel = -1, foeN = null;
  const best = L.reduce((m, b, i) => (m < 0 || b.lv > L[m].lv || (b.lv === L[m].lv && worth(G, b) >= worth(G, L[m])) ? i : m), -1), where = `第 ${res.depth + 1} 座岛，${res.land.name}`;
  el.innerHTML = `<header class="dh"><h1 class="k">剑断了${L.length ? '，它们还活着' : ''}</h1><p class="k">${esc(where)}。剑长 ${fmtLen(res.len)} 米</p>${res.newLen || res.newDepth ? `<div class="recs">${res.newLen ? '<b>从没这么长过</b>' : ''}${res.newDepth ? '<b>从没走这么远</b>' : ''}</div>` : ''}</header>
    <div class="dbs"></div><div class="dlow"><div class="dpl"></div>${res.almost.length ? `<div class="dal"><b>差一步</b>${res.almost.map((s) => `<p>${esc(s)}</p>`).join('')}</div>` : ''}${purse(G, res)}<nav class="dmenu"></nav></div>`;
  const row = el.querySelector('.dbs'), plate = el.querySelector('.dpl'), o = {};
  const go = (carry, sfx = 'forge') => { if (done || !lock.ok) return; done = true; G.audio.play(sfx); ui.wipe(() => G.game.begin({ carry })); };
  const nodes = L.map((b, i) => { const n = h(`<button class="db" data-n tabindex="-1" ${i === best ? 'data-first' : ''} aria-label="${esc(beadTitle(b))}"><span class="nm" style="${kc(b.k)}"><b class="k">${RANK[b.lv]}</b></span></button>`); ui.tap(n, () => go(b), null); hover(ui, n); row.append(n); return n; });
  if (res.foe) { foeN = h(`<div class="dfoe"><b class="k">${esc(res.foe.name)}</b><p>剑归我了，${esc(res.land.name)}见</p></div>`); el.append(foeN); }
  const m = el.querySelector('.dmenu'), main = ui.btn(L.length ? '带它再来' : '再来一把', () => go(L[sel] ?? null), { cls: 'big yel', icon: 'retry', first: !L.length });
  m.append(main); if (L.length) m.append(ui.btn('空手来', () => go(null), { cls: 'gry' })); m.append(ui.btn('回标题', () => { if (lock.ok && !done) { done = true; ui.wipe(() => G.game.toTitle()); } }, { cls: 'gry back home', icon: 'home' }));
  const choose = (i) => {
    if (i === sel) return; const b = L[i], lv = Math.max(1, b.lv - 1); if (sel >= 0) G.audio.play('click'); sel = i; F.hold(i); nodes.forEach((n, j) => setCls(n, 'sel', j === i));
    plate.innerHTML = `<span class="dmv">${beadTag(b)}<b>${esc(beadTitle(b))}</b>${b.lv > 1 ? `<i class="dar"></i>${beadTag({ ...b, lv })}<b>${esc(beadTitle({ ...b, lv }))}</b>` : '<em>原样带走</em>'}</span><p>${esc(KINDS[b.k].desc(lv))}</p>`; anim(plate, [{ transform: 'translateY(.5rem) scale(.97)' }, { transform: 'none' }], 180);
  };
  /** 左右只在剑上走，往下先到「带它再来」，往上回到选中的那颗：按最近的找，最边上那颗会一步跳到「回标题」 */
  const step = (d) => {
    if (!L.length || d === 'ok' || d === 'back') return false; const i = nodes.indexOf(ui.focus), [prev, next] = ui.portrait ? ['down', 'up'] : ['left', 'right'];
    if (i < 0) { if (d !== 'up') return false; ui.setFocus(nodes[sel]); return true; }
    if (d === 'down' && !(ui.portrait && i > 0)) ui.setFocus(main); else if (d === prev || d === next) ui.setFocus(nodes[clamp(i + (d === next ? 1 : -1), 0, L.length - 1)]);
    return true;
  };
  if (L.length) choose(best); else plate.innerHTML = '<p>剑上空空的，没什么可带。</p>';
  let sz = null; const hd = el.querySelector('.dh'), low = el.querySelector('.dlow'), layout = () => { sz = null; F.fit((hd.offsetTop + hd.offsetHeight) / innerHeight, low.offsetTop / innerHeight); };
  return {
    noSpace: true, layout, poke: lock.poke, nav: (d) => { if (lock.nav(d)) return true; if (d === 'alt') { go(L[sel] ?? null); return true; } return step(d); },
    update(dt) {
      lock.tick(dt); if (!sz) { layout(); sz = foeN ? [foeN.offsetWidth, foeN.offsetHeight] : [0, 0]; } const i = nodes.indexOf(ui.focus), port = ui.portrait; if (i >= 0) choose(i);
      nodes.forEach((n, j) => { // 点击区就是剑身上它占的那一段
        const b = F.beadAt(j, o), w = port ? innerWidth * 0.5 : Math.max(b.w, 30), up = port ? Math.max(b.w, 28) / 2 : Math.max(b.s, ui.u * 4) / 2, hh = up + (port ? up : clamp(low.offsetTop - ui.u * 2.6 - b.y, ui.u, up)); /* 级牌别被底下的板子压住 */ if (n._w !== (w | 0) || n._h !== (hh | 0)) { n._w = w | 0; n._h = hh | 0; n.style.width = `${n._w}px`; n.style.height = `${n._h}px`; } put(n, port ? b.x - innerWidth * 0.17 : b.x - w / 2, b.y - up);
      });
      if (foeN) { const f = F.foeTop(o); put(foeN, clamp(f.x - sz[0] / 2, ui.u, innerWidth - sz[0] - ui.u), Math.max(ui.u * 6, f.y - sz[1] - ui.u * 0.6)); }
      setCls(el, 'in', F.t > 0.26);
    },
  };
}
/** 同级的几颗里哪颗更值得带：能跟别的凑出奇招的种类优先，其次带得走两份的 */
const worth = (G, b) => LINKS.filter((q) => q.a === b.k || q.b === b.k).length * 0.1 + G.beads.list.filter((q) => q.k === b.k).length;

// ———————————— 通关 ————————————
export function result(ui, el, res) {
  const G = ui.G, d = G.save.data, r = res.run, at = r.press, next = Math.min(MAX_PRESS, at + 1), rule = PRESS[next - 1], done = at >= MAX_PRESS, lock = guard(0.5); let gone = false;
  const go = (press) => { if (gone || !lock.ok) return; gone = true; G.audio.play('forge'); ui.wipe(() => { G.game.setPress(press); G.game.begin({ carry: null, press }); }); };
  el.innerHTML = `<header class="rh"><h1 class="k">一剑开天</h1><p class="k">${fmtTime(r.time)}，五座岛，剑长 ${fmtLen(res.len)} 米</p><div class="recs">${res.newLen ? '<b>从没这么长过</b>' : ''}${at ? `<b>剑压 ${at} 层，通了</b>` : ''}</div></header>
    <div class="rlow">${done ? '<div class="dlaw hot2"><span><em>剑压</em><b class="k">到顶</b></span><p><b>十层全通了</b><span>魔王托人带话，求你歇两天</span></p></div>'
    : `<div class="dlaw ${res.pressUp ? 'fresh' : ''}"><span><em>剑压</em><b class="k">${next}</b></span><p><b>${esc(rule.name)}</b><span>${esc(rule.desc)}${next > 1 ? '，<i>前面几层照旧</i>' : ''}</span></p></div>`}${purse(G, res)}<nav class="dmenu"></nav></div>`;
  const m = el.querySelector('.dmenu'); m.append(ui.btn(done ? '再来一把' : `带着第 ${next} 层再来`, () => go(done ? at : next), { cls: 'big yel', icon: 'sword', first: true }));
  if (!done) m.append(ui.btn(at ? `还打 ${at} 层` : '先不加', () => go(at), { cls: 'gry' }));
  m.append(ui.btn('回标题', () => { if (lock.ok && !gone) { gone = true; ui.wipe(() => G.game.toTitle()); } }, { cls: 'gry back home', icon: 'home' }));
  return { noSpace: true, layout: () => G.ferry.relayout(), poke: lock.poke, nav: lock.nav, update(dt) { lock.tick(dt); setCls(el, 'in', G.ferry.t > 0.2 || G.ferry.mode !== 'result'); } };
}

// ———————————— 剑谱 ————————————
/** 没见过的招给一句线索，不写死答案 */
const CLUE = {
  orbit: '滑溜的和锋利的，凑一块儿会转圈', back: '一把剑，为什么只能有一头', guard: '软的裹着硬的，挨一下没事', revive: '烧过的血，还能再流一遍', shadow: '人走了，剑气没走', spin: '第三刀停不下来', storm: '冰里头封着雷', blaze: '炸完了，火还没灭', chill: '剑气也怕冷', heaven: '剑往哪儿指，天往哪儿劈',
  curl: '冻硬了，推一把能滑多远', hop: '落了地还不肯消停', gun: '往前一捅，带响的', pole: '打雷天，别往地上插桩子', forge: '让剑歇一会儿，它自己会红', recall: '泼出去的，还能收回来', magnet: '铁器通了电，什么都往上贴', lava: '石头烧久了会化',
};
const lore = (k) => { const s = STAGES.find((q) => kindsOf(q).includes(k)); return s ? `${s.name}有它的脚印` : '谁也没见过它'; };
const GROW = ['', '', '只小的凑一起就是它', '只大的凑一起，它会变样'], grow = (G, lv) => (lv === MAX_LV ? '戴王冠的，全岛就这一只' : few(G) + GROW[lv]);

/** 小像：借主画面的画布画一张，马上抄走（这一帧随后会被正常画面盖掉）。画过的一直留着 */
const SHOTS = new Map(); let rig = null;
function shoot(G, id, look) {
  const V = G.view, R = V.renderer, cv = R.domElement, N = Math.min(192, cv.width, cv.height), arch = G.arch.defs.get(ENEMIES[id].arch ?? id), geo = (arch.geo ??= arch.build()), pr = R.getPixelRatio();
  if (!rig) {
    const s = new THREE.Scene(), sun = new THREE.DirectionalLight(0xfff4e0, 2.4); sun.position.set(-2, 4, 5); s.add(new THREE.HemisphereLight(0xffffff, 0x9a88d0, 1.6), sun); s.background = new THREE.Color();
    rig = { s, cam: new THREE.PerspectiveCamera(22, 1, 0.1, 100), mat: toonMat() }; rig.mat.userData.flashColor.value.set(0x6a55a8);
  }
  const m = toonMesh(geo, { mat: rig.mat, shadow: false }), b = geo.boundingBox, H = b.max.y + (look.crown ? 0.55 : 0), W = Math.max(b.max.x - b.min.x, (b.max.z - b.min.z) * 0.8), F = Math.max(H, W) * 0.57, g = new THREE.Group(); g.add(m);
  if (look.crown) { const cr = G.arch.defs.get('beadcrown'), c = toonMesh((cr.geo ??= cr.build()), { mat: rig.mat, shadow: false }); c.position.y = b.max.y * 0.93; c.scale.setScalar(Math.max(b.max.y, W * 0.7) * 0.44); g.add(c); }
  g.rotation.y = -0.42; rig.s.add(g); rig.mat.userData.flash.value = look.dark ? 1 : 0; rig.s.background.set(look.bg);
  const D = F / Math.tan(11 * Math.PI / 180); rig.cam.position.set(0, H * 0.5 + D * 0.2, D); rig.cam.lookAt(0, H * 0.5, 0);
  const px = shared.uOutPx.value, vw = shared.uView.value.clone(); shared.uOutPx.value = N * 0.017; shared.uView.value.set(N, N);
  R.setViewport(0, 0, N / pr, N / pr); R.setScissor(0, 0, N / pr, N / pr); R.setScissorTest(true); R.render(rig.s, rig.cam);
  const out = document.createElement('canvas'); out.width = out.height = N; out.getContext('2d').drawImage(cv, 0, cv.height - N, N, N, 0, 0, N, N);
  R.setScissorTest(false); R.setViewport(0, 0, innerWidth, innerHeight); shared.uOutPx.value = px; shared.uView.value.copy(vw); rig.s.remove(g);
  return out.toDataURL();
}

export function dex(ui, el) {
  const G = ui.G, d = G.save.data, have = (k, lv) => (d.dex[k] ?? 0) >= lv, total = KIND_IDS.length * MAX_LV + LINKS.length, got = KIND_IDS.reduce((n, k) => n + Math.min(MAX_LV, d.dex[k] ?? 0), 0) + LINKS.filter((q) => d.links[q.id]).length;
  const fresh = (key, on) => on && !d.seen['x_' + key], hd = head(ui, '剑谱', got === total ? '全了，没有漏的' : `${got} / ${total}`, false), jobs = [];
  el.append(hd); hd.append(h(`<div class="prog" aria-hidden="true"><i style="transform:scaleX(${(got / total).toFixed(3)})"></i></div>`));
  const body = h('<div class="dx"><div class="dxs"><div class="dxg"></div><div class="dxls"></div></div><aside class="dxi"></aside></div>'), grid = body.querySelector('.dxg'), lks = body.querySelector('.dxls'), side = body.querySelector('.dxi'); el.append(body);
  const img = (k, lv, on) => { const id = KINDS[k].food, key = `${id}${lv === MAX_LV ? '王' : ''}${on ? 1 : 0}`; if (!SHOTS.has(key) && !jobs.some((j) => j.key === key)) jobs.push({ key, id, look: { crown: lv === MAX_LV, dark: !on, bg: on ? KINDS[k].color : 0x3b2a66 } }); return `<img alt="" data-s="${key}" ${SHOTS.has(key) ? `src="${SHOTS.get(key)}"` : ''}>`; };
  /** 这种怪能凑出哪些奇招：凑出过的亮着，没凑出的留个锁 */
  const kin = (k) => { const L = LINKS.filter((q) => q.a === k || q.b === k), n = L.filter((q) => d.links[q.id]).length; return `<div class="dxr"><b>它的奇招 ${n} / ${L.length}</b><span>${L.map((q) => { const o = KINDS[q.a === k ? q.b : q.a], on = d.links[q.id]; return `<i class="${on ? '' : 'nay'}" style="--b:${css(on || d.dex[o.id] ? o.color : 0x5a4690)}">${icon(on ? q.icon : 'lock')}</i>`; }).join('')}</span></div>`; };
  const cells = [], show = (c) => {
    if (cells.sel === c) return; cells.sel && setCls(cells.sel.n, 'sel', false); cells.sel = c; setCls(c.n, 'sel', true); side.innerHTML = c.info(); setCls(side, 'nay', !c.on); anim(side, [{ transform: 'translateX(.6rem)' }, { transform: 'none' }], 160);
    setCls(c.n, 'fresh', false);
  };
  const cell = (n, c) => { c.n = n; if (fresh(c.key, c.on)) setCls(n, 'fresh', true); cells.push(c); ui.tap(n, () => { ui.setFocus(n); show(c); }, 'click'); hover(ui, n); return n; };
  for (const k of KIND_IDS) {
    const K = KINDS[k], col = h(`<div class="dxc ${d.dex[k] ? '' : 'none'}" style="${kc(k)}"><span class="dxt">${icon(d.dex[k] ? K.icon : 'lock')}<b>${d.dex[k] ? K.title : '？'}</b></span></div>`); grid.append(col);
    for (let lv = 1; lv <= MAX_LV; lv++) {
      const on = have(k, lv), who = ENEMIES[K.food].name;
      col.append(cell(h(`<button class="dxe l${lv} ${on ? '' : 'nay'}" data-n tabindex="-1" aria-label="${on ? RANK[lv] + who : '还没合出来'}"><span>${img(k, lv, on)}</span></button>`), { key: k + lv, on, info: () => `<div class="dxp l${lv}" style="${kc(k)}">${img(k, lv, on)}</div><h2 class="k">${on ? RANK[lv] + who : '？？？'}</h2>${on ? `<p class="dxa"><b style="${kc(k)}">${icon(K.icon)}${K.title}</b>${esc(K.desc(lv))}</p>${lv > 1 ? `<p class="dxb"><b>合体那一下</b>${esc(K.burst)}</p>` : ''}` : `<p class="dxq">${esc(d.dex[k] ? grow(G, lv) : lore(k))}</p>`}${kin(k)}` }));
    }
  }
  for (const q of LINKS) {
    const on = !!d.links[q.id], A = KINDS[q.a], B = KINDS[q.b], known = d.dex[q.a] && d.dex[q.b];
    lks.append(cell(h(`<button class="dxl ${on ? '' : 'nay'}" data-n tabindex="-1" aria-label="${on ? q.name : '没见过的奇招'}"><i style="--a:${css(on || known ? A.color : 0x5a4690)};--b:${css(on || known ? B.color : 0x4a3880)}">${icon(on ? q.icon : 'lock')}</i><b>${on ? esc(q.name) : '？'}</b></button>`), { key: q.id, on, info: () => `<div class="dxp two" style="--a:${css(on || known ? A.color : 0x5a4690)};--b:${css(on || known ? B.color : 0x4a3880)}">${icon(on ? q.icon : 'lock')}</div><h2 class="k">${on ? esc(q.name) : '？？？'}</h2>${on ? `<p class="dxa">${esc(q.desc(1))}</p><p class="dxb"><b>怎么凑</b>剑上同时有大${esc(ENEMIES[A.food].name)}和大${esc(ENEMIES[B.food].name)}，越大越猛</p>` : `<p class="dxq">${esc(CLUE[q.id])}</p><div class="dxr"><b>${known ? '这两位你都认识' : d.dex[q.a] || d.dex[q.b] ? '有一位还没见过' : '两位都还没见过'}</b><span>${[A, B].map((K) => `<i class="${d.dex[K.id] ? '' : 'nay'}" style="--b:${css(d.dex[K.id] ? K.color : 0x5a4690)}">${icon(d.dex[K.id] ? K.icon : 'lock')}</i>`).join('<u>+</u>')}</span></div>`}` }));
  }
  cells[0].n.setAttribute('data-first', ''); show(cells.find((c) => fresh(c.key, c.on)) ?? cells.find((c) => c.on) ?? cells[0]);
  return {
    update(dt) {
      hd.tick(dt); const f = cells.find((c) => c.n === ui.focus); if (f && ui.root.classList.contains('kbd')) show(f); else if (f && f !== cells.sel && ui.focus !== cells[0].n) show(f);
      const j = jobs.shift(); if (!j) return; const url = SHOTS.get(j.key) ?? shoot(G, j.id, j.look); SHOTS.set(j.key, url); for (const n of el.querySelectorAll(`[data-s="${j.key}"]`)) { n.src = url; anim(n, [{ opacity: 0 }, { opacity: 1 }], 140, { fade: true }); }
    },
    leave() { let w = false; for (const c of cells) if (fresh(c.key, c.on)) { d.seen['x_' + c.key] = 1; w = true; } if (w) G.save.write(); }, // 翻过一遍就不算新的了
  };
}
