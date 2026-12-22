// 局内面板：暂停、结局。
import { KINDS } from '../content/kinds.js';
import { beadTag, beadTitle } from './journey.js';
import { fmtLen } from '../core/util.js';
import { icon } from './icons.js';
import { setCls, esc } from './dom.js';


// ———————————— 暂停 ————————————
export function pause(ui, el) {
  const G = ui.G, own = G.beads.list, links = G.beads.links, def = G.stage.def;
  el.innerHTML = `<div class="pbox"><h1 class="k">歇口气</h1><p class="psub">${esc(def.name)}，已经斩了 ${Math.floor(G.run.kills)} 个，剑长 ${fmtLen(G.sword.len)} 米</p><nav class="menu"></nav></div>
    <div class="pown"><h3 class="k">剑上串着的</h3>${own.length ? `<ul>${own.map((b) => `<li>${beadTag(b)}<div><b class="k">${esc(beadTitle(b))}</b><em>${esc(KINDS[b.k].desc(b.lv))}</em></div></li>`).join('')}${links.map((q) => `<li><span class="pic">${icon(q.link.icon)}</span><div><b class="k">${esc(q.link.name)}</b><em>${esc(q.link.desc(q.lv))}</em></div></li>`).join('')}</ul>` : '<p class="psub">剑上空着，右键串一只</p>'}</div>`;
  const m = el.querySelector('.menu');
  m.append(ui.btn('继续砍', () => G.game.resume(), { cls: 'big yel back', icon: 'play', first: true }),
    ui.sure('重来', '真的重来？', () => ui.wipe(() => { G.audio.duck(false); G.game.restart(); }), { cls: 'org', icon: 'retry' }),
    ui.btn('设置', () => ui.go('settings'), { cls: 'gry', icon: 'gear' }), ui.btn('怎么玩', () => ui.go('help'), { cls: 'blu', icon: 'help' }),
    ui.sure('回标题', '这局不算数了？', () => ui.wipe(() => { G.audio.duck(false); G.game.toTitle(); }), { cls: 'red', icon: 'home' }));
  return {};
}

// ———————————— 结局 ————————————
const TALE = ['魔王倒了，连同他身后的月亮。', '两半月亮挂在天上，晚上亮了一倍。', '村口铁匠说，他早知道那把剑会长。', '其实他不知道，他只是手抖，多打了一锤。', '勇者把剑扛回家，门没进去。', '于是他接着往前走，剑尖朝着没去过的地方。'];
export function ending(ui, el, res) {
  const G = ui.G, T = G.save.data.totals;
  el.innerHTML = `<div class="night">${Array.from({ length: 34 }, (_, i) => `<i style="left:${(i * 37.7) % 100}%;top:${(i * 23.3) % 72}%;--s:${0.5 + (i % 5) * 0.22};--d:${(i % 7) * 0.4}s"></i>`).join('')}</div>
    <svg class="moon" viewBox="0 0 400 400" aria-hidden="true"><g stroke="#1d1238" stroke-width="9" stroke-linejoin="round"><g class="m1"><path d="M52 262A160 160 0 0 1 306 82Z" fill="#fff0b8"/><circle cx="150" cy="140" r="20" fill="#ffd98a" stroke="none"/><circle cx="210" cy="104" r="11" fill="#ffd98a" stroke="none"/><path d="M60 257L298 88" stroke-width="30" stroke-linecap="round"/><path d="M60 257L298 88" stroke="#ffb0d0" stroke-width="14" stroke-linecap="round"/></g><g class="m2"><path d="M94 318A160 160 0 0 0 348 138Z" fill="#fff0b8"/><circle cx="262" cy="262" r="26" fill="#ffd98a" stroke="none"/><circle cx="196" cy="300" r="12" fill="#ffd98a" stroke="none"/><path d="M102 312L340 143" stroke-width="30" stroke-linecap="round"/><path d="M102 312L340 143" stroke="#ffb0d0" stroke-width="14" stroke-linecap="round"/></g></g></svg>
    <i class="cutline"></i>
    <div class="tale">${TALE.map((s, i) => `<p class="k" style="--i:${i}">${s}</p>`).join('')}</div>
    <div class="estat"><h1 class="k">一剑开天</h1><div class="rcells"><div>${icon('sword')}<span>最长剑</span><b>${fmtLen(T.maxLen)} 米</b></div><div>${icon('crown')}<span>终结斩</span><b>${fmtLen(T.maxFinisher)} 米</b></div><div>${icon('skull')}<span>一共斩了</span><b>${T.kills}</b></div><div>${icon('retry')}<span>出发次数</span><b>${T.runs}</b></div></div>
      <p class="unlock">${icon('sword')}<span class="k">剑压，开了</span></p><nav class="menu"></nav></div>`;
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
