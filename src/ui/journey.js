// 一局之间的面板：渡口选岛、死后带走一颗、剑谱。
import { ENEMIES } from '../content/enemies/index.js';
import { KINDS, KIND_IDS, LINKS, LV, RANK, at } from '../content/kinds.js';
import { fmtLen } from '../core/util.js';
import { icon } from './icons.js';
import { head } from './menus.js';
import { h, css, esc, fmtTime } from './dom.js';

/** 一颗怪的徽章：颜色是种，大小是级 */
export const beadTag = (b, cls = '') => `<span class="bead l${b.lv} ${cls}" style="--kc:${css(KINDS[b.k].color)};--kd:${css(KINDS[b.k].dark)}">${icon(KINDS[b.k].icon)}<b class="k">${RANK[b.lv]}</b></span>`;
export const beadTitle = (b) => `${RANK[b.lv]}${ENEMIES[b.id]?.name ?? KINDS[b.k].name}`;

// ———————————— 渡口 ————————————
export function ferryPanel(ui, el, { isles }) {
  const G = ui.G;
  el.innerHTML = '<div class="fh"><h1 class="k">把剑当桥，走</h1><p class="k">剑有多长，就能走多远</p></div><div class="isles"></div>';
  const box = el.querySelector('.isles'); let done = false;
  const go = (i) => { if (done) return; if (!isles[i].ok) { G.audio.play('deny'); ui.toast(`剑还差 ${fmtLen(isles[i].need - G.sword.best)} 米`); return; } done = true; ui.wipe(() => G.game.land(i)); };
  isles.forEach((q, i) => {
    const n = h(`<button class="iscard ${q.ok ? '' : 'far'}" data-n tabindex="-1" ${i === 0 ? 'data-first' : ''} style="--ic:${css(q.def.look?.accent, '#ffd21f')}"><b class="k nm">${esc(q.def.name)}</b><em>${q.need ? `要 ${fmtLen(q.need)} 米` : '抬脚就到'}</em>
      <span class="ks">${q.kinds.map((k) => `<i style="--kc:${css(KINDS[k].color)}">${icon(KINDS[k].icon)}</i>`).join('')}${q.guest ? `<i class="gs" style="--kc:${css(KINDS[q.guest].color)}">${icon(KINDS[q.guest].icon)}</i>` : ''}</span>
      <span class="gift">${icon(q.gift.icon)}<b>${esc(q.gift.id === 'bead' ? `送一颗大${KINDS[q.gift.kind].name}` : q.gift.name)}</b></span></button>`);
    ui.tap(n, () => go(i)); box.append(n);
  });
  return {};
}

// ———————————— 倒下 ————————————
export function dead(ui, el, res) {
  const G = ui.G, L = res.beads; let done = false, lock = 0.5;
  el.innerHTML = `<div class="dh"><h1 class="k">剑断了，挑一颗带走</h1><p class="k">第 ${res.depth + 1} 座岛，剑长 ${fmtLen(res.len)} 米</p></div><div class="dsword"></div><div class="dalm">${res.almost.map((s) => `<p class="k">${esc(s)}</p>`).join('')}${res.foe ? `<p class="k foe">${esc(res.foe.name)}扛走了你的断剑，在${esc(res.land.name)}等你</p>` : ''}</div><nav class="menu dmenu"></nav>`;
  const row = el.querySelector('.dsword'), go = (carry) => { if (done || lock > 0) return; done = true; ui.wipe(() => G.game.begin({ carry })); };
  L.forEach((b, i) => { const n = h(`<button class="dbead" data-n tabindex="-1" ${i === L.length - 1 ? 'data-first' : ''}>${beadTag(b)}<em>${esc(beadTitle(b))}</em></button>`); ui.tap(n, () => go(b)); row.append(n); });
  const m = el.querySelector('.dmenu'); m.append(ui.btn(L.length ? '空手再来' : '再来', () => go(null), { cls: L.length ? 'gry' : 'big yel', icon: 'retry', first: !L.length }), ui.btn('回标题', () => ui.wipe(() => G.game.toTitle()), { cls: 'gry back', icon: 'home' }));
  return { noSpace: true, update(dt) { if (lock > 0) lock -= dt; }, nav(d) { return lock > 0 && (d === 'ok' || d === 'back'); } };
}

// ———————————— 通关 ————————————
export function result(ui, el, res) {
  const G = ui.G, r = res.run;
  el.innerHTML = `<div class="dh"><h1 class="k">一剑开天</h1><p class="k">${fmtTime(r.time)} 打穿五座岛，剑长 ${fmtLen(res.len)} 米</p>${res.pressUp ? `<p class="k">剑压 ${G.save.data.press} 层，开了</p>` : ''}</div><div class="dsword">${res.beads.map((b) => beadTag(b)).join('')}</div><nav class="menu dmenu"></nav>`;
  el.querySelector('.dmenu').append(ui.btn(res.pressUp ? '加压再来' : '再来一把', () => ui.wipe(() => G.game.begin({ carry: null })), { cls: 'big yel', icon: 'sword', first: true }), ui.btn('回标题', () => ui.wipe(() => G.game.toTitle()), { cls: 'gry back', icon: 'home' }));
  return { noSpace: true };
}

// ———————————— 剑谱 ————————————
export function dex(ui, el) {
  const d = ui.G.save.data; el.append(head(ui, '剑谱', '合出来过的，都在这儿'));
  const box = h(`<div class="dexg">${KIND_IDS.map((k) => `<div class="dk"><b class="k">${KINDS[k].title}</b>${[1, 2, 3, 4].map((lv) => ((d.dex[k] ?? 0) >= lv ? beadTag({ k, lv, id: KINDS[k].food }) : '<span class="bead no"></span>')).join('')}<em>${esc(d.dex[k] ? KINDS[k].desc(Math.max(1, d.dex[k])) : '还没合出来过')}</em></div>`).join('')}</div>
    <div class="dexl">${LINKS.map((q) => `<div class="${d.links[q.id] ? '' : 'no'}">${icon(d.links[q.id] ? q.icon : 'lock')}<b class="k">${d.links[q.id] ? q.name : '？？'}</b><em>大${KINDS[q.a].name} + 大${KINDS[q.b].name}</em></div>`).join('')}</div>`);
  el.append(box); return {};
}
export { LV, at };
