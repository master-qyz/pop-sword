// 局内面板：暂停、首次通关结局。
import { KINDS, KIND_IDS, LINKS, RANK } from '../content/kinds.js';
import { PRESS } from '../content/press.js';
import { beadTag, beadTitle } from './journey.js';
import { dexCount } from './menus.js';
import { fmtLen } from '../core/util.js';
import { icon } from './icons.js';
import { keyTag } from './hud.js';
import { css, setCls, esc } from './dom.js';

// ———————————— 暂停 ————————————
const KIND = (k, cls = '') => `<i class="kd ${cls}" style="--kc:${css(KINDS[k].color)}">${icon(KINDS[k].icon)}</i>`;
/** 离生效最近的几个奇招：一边算一边报还缺几只小的。两边都没影的不提 */
function near(G) {
  const { linkLv, fuse } = G.stats, L = G.beads.list;
  const lack = (k) => { const own = L.filter((b) => b.k === k); return own.some((b) => b.lv >= linkLv) ? 0 : linkLv < 2 ? 1 : fuse - own.length; }; // 够级就不缺；没够级的全是小的
  return LINKS.filter((q) => !G.beads.links.some((o) => o.link === q)).map((q) => ({ q, a: lack(q.a), b: lack(q.b), none: !L.some((b) => b.k === q.a) && !L.some((b) => b.k === q.b) }))
    .filter((o) => !o.none).sort((x, y) => x.a + x.b - y.a - y.b).slice(0, 3);
}
export function pause(ui, el) {
  const G = ui.G, B = G.beads, L = B.list, def = G.stage.def, om = def.omen, p = G.run.press, free = B.slots - L.length;
  // 每行都能选中：条目多到一屏放不下时，手柄和键盘靠它往下翻
  // 同种只有最高的那颗出力，所以一种一行，其余的跟在徽章后面
  const kinds = KIND_IDS.map((k) => L.filter((b) => b.k === k).sort((a, b) => b.lv - a.lv)).filter((g) => g.length).sort((a, b) => b[0].lv - a[0].lv);
  const row = (g) => `<li data-n><span class="bg">${beadTag(g[0])}${g.length > 1 ? `<u class="k">×${g.length}</u>` : ''}</span><div><b class="k">${esc(beadTitle(g[0]))}</b><em>${KINDS[g[0].k].title}：${esc(KINDS[g[0].k].desc(g[0].lv))}</em></div></li>`;
  const want = (n, k) => (n ? `<i class="lk">${KIND(k, 'off')}差 ${n} 只</i>` : `<i class="lk ok">${KIND(k)}有了</i>`);
  const N = near(G);
  el.innerHTML = `<div class="pbox"><h1 class="k">歇口气</h1><p class="psub">${esc(def.name)}，剑长 ${fmtLen(G.sword.len)} 米，斩了 ${Math.floor(G.run.kills)} 个</p><nav class="menu"></nav></div>
    <div class="pown">
      ${om ? `<div class="pom" style="--oc:${css(om.color)}">${icon(om.icon)}<b class="k">${om.name}</b><em>${esc(om.desc)}</em></div>` : ''}${p ? `<div class="pom pp">${icon('skull')}<b class="k">剑压 ${p} 层</b><em>${PRESS.slice(0, p).map((q) => q.name).join('、')}</em></div>` : ''}
      <h3 class="k">剑上串着的<span class="holes">${Array.from({ length: B.slots }, (_, i) => `<i ${L[i] ? `style="--kc:${css(KINDS[L[i].k].color)}" class="on"` : ''}></i>`).join('')}</span><small>${free > 0 ? `还空 ${free} 个孔` : '孔满了'}</small></h3>
      ${kinds.length ? `<ul class="${kinds.length > 2 ? 'two' : ''}">${kinds.map(row).join('')}</ul>` : `<p class="none">一颗都没有。按${keyTag(ui.G.input.mode, 'thrust')}串一只上来</p>`}
      ${B.links.length ? `<h3 class="k">奇招</h3><ul class="${B.links.length > 1 ? 'two' : ''}">${B.links.map((q) => `<li data-n class="ln"><span class="pic">${icon(q.link.icon)}</span><div><b class="k">${esc(q.link.name)}</b><em>${esc(q.link.desc(q.lv))}</em></div></li>`).join('')}</ul>` : ''}
      ${N.length ? `<h3 class="k">快凑出来了<small>两种都到${RANK[G.stats.linkLv]}的才算</small></h3><ul class="nr">${N.map((o) => `<li data-n><b class="k">${o.q.name}</b>${want(o.a, o.q.a)}${want(o.b, o.q.b)}<em>${esc(o.q.desc(1))}</em></li>`).join('')}</ul>` : ''}
    </div>`;
  const m = el.querySelector('.menu');
  m.append(ui.btn('继续砍', () => { G.full.again(); G.game.resume(); }, { cls: 'big yel back', icon: 'play', first: true }),
    ui.sure('重来', '真的重来？', () => ui.wipe(() => { G.audio.duck(false); G.game.restart(); }), { cls: 'org', icon: 'retry' }),
    ui.btn('设置', () => ui.go('settings'), { cls: 'gry', icon: 'gear' }), ui.btn('怎么玩', () => ui.go('help'), { cls: 'blu', icon: 'help' }),
    ui.btn('回标题', () => ui.wipe(() => { G.audio.duck(false); G.game.toTitle(); }), { cls: 'red', icon: 'home' }));
  const fs = ui.fullBtn(); if (fs) m.lastChild.before(fs);
  return {};
}

// ———————————— 结局 ————————————
const TALE = ['魔王倒了，连同他身后的月亮。', '串在剑上的那几只睁开眼，发现自己成了英雄。', '村口铁匠说，他早知道那把剑会长。', '其实他不知道。他手抖，多打了几个孔。', '勇者把剑扛回家，门没进去。', '五座岛的怪凑了份子，请他再来一趟，这回下手重点。'];
export function ending(ui, el, res) {
  const G = ui.G, T = G.save.data.totals, x = dexCount(G.save.data);
  el.innerHTML = `<div class="night">${Array.from({ length: 34 }, (_, i) => `<i style="left:${(i * 37.7) % 100}%;top:${(i * 23.3) % 72}%;--s:${0.5 + (i % 5) * 0.22};--d:${(i % 7) * 0.4}s"></i>`).join('')}</div>
    <svg class="moon" viewBox="0 0 400 400" aria-hidden="true"><g stroke="#1d1238" stroke-width="9" stroke-linejoin="round"><g class="m1"><path d="M52 262A160 160 0 0 1 306 82Z" fill="#fff0b8"/><circle cx="150" cy="140" r="20" fill="#ffd98a" stroke="none"/><circle cx="210" cy="104" r="11" fill="#ffd98a" stroke="none"/><path d="M60 257L298 88" stroke-width="30" stroke-linecap="round"/><path d="M60 257L298 88" stroke="#ffb0d0" stroke-width="14" stroke-linecap="round"/></g><g class="m2"><path d="M94 318A160 160 0 0 0 348 138Z" fill="#fff0b8"/><circle cx="262" cy="262" r="26" fill="#ffd98a" stroke="none"/><circle cx="196" cy="300" r="12" fill="#ffd98a" stroke="none"/><path d="M102 312L340 143" stroke-width="30" stroke-linecap="round"/><path d="M102 312L340 143" stroke="#ffb0d0" stroke-width="14" stroke-linecap="round"/></g></g></svg>
    <i class="cutline"></i>
    <div class="tale">${TALE.map((s, i) => `<p class="k" style="--i:${i}">${s}</p>`).join('')}</div>
    <div class="estat"><h1 class="k">一剑开天</h1><div class="rcells"><div>${icon('sword')}<span>最长剑</span><b>${fmtLen(G.save.data.best.len)} 米</b></div><div>${icon('big')}<span>合体</span><b>${T.merges} 次</b></div><div>${icon('map')}<span>剑谱</span><b>${x.n}/${x.max}</b></div><div>${icon('retry')}<span>出发</span><b>${T.runs} 次</b></div></div>
      <p class="unlock">${icon('skull')}<span class="k">剑压开了第 1 层：${PRESS[0].desc}</span></p><nav class="menu"></nav></div>`;
  let t = 0, stage = 0; const L = 1.9, tEnd = 2 + TALE.length * L, ps = [...el.querySelectorAll('.tale p')];
  el.querySelector('.menu').append(ui.btn('看看战果', () => ui.open('result', res), { cls: 'big yel back', icon: 'star' }));
  G.audio.music('title');
  const finish = () => { if (stage) return; stage = 1; setCls(el, 'stat', true); G.audio.play('victory'); ui.setFocus(el.querySelector('.btn')); };
  return {
    update(dt) { t += dt; ps.forEach((p, i) => setCls(p, 'in', t > 1.6 + i * L)); if (t > tEnd + 0.8) finish(); },
    poke() { if (!stage && t > 0.6) { const i = Math.floor((t - 1.6) / L) + 1; t = Math.max(t, 1.6 + i * L + 0.01); } }, // 点一下跳一句
    nav(q) { if (!stage) { if (q === 'ok' || q === 'back') this.poke(); return true; } return false; },
  };
}
