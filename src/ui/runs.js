// 局内面板：暂停、首次通关的结局。
import { BIGS } from '../content/bigs.js';
import { DEPTH } from '../content/islands.js';
import { fmtLen } from '../core/util.js';
import { icon } from './icons.js';
import { h, setCls, esc } from './dom.js';

// ———————————— 暂停 ————————————
export function pause(ui, el) {
  const G = ui.G, r = G.run, quit = (fn) => ui.wipe(() => { G.audio.duck(false); fn(); });
  el.innerHTML = `<div class="pbox"><h1 class="k">歇口气</h1><p class="psub">${esc(G.stage.def.name)}，第 ${r.depth + 1} 座，一共 ${DEPTH.length} 座。剑长 ${fmtLen(G.sword.len)} 米${r.press ? `，剑压 ${r.press} 层` : ''}</p>${r.bigs.length ? `<ul class="haul">${r.bigs.map((id) => `<li>${icon(BIGS[id].icon)}${esc(BIGS[id].power)}</li>`).join('')}</ul>` : ''}<nav class="menu"></nav></div>`;
  const m = el.querySelector('.menu'), g = h('<div class="mgrid"></div>'), fs = ui.fullBtn();
  m.append(ui.btn('继续', () => { G.full.again(); G.game.resume(); }, { cls: 'big yel back', icon: 'play', first: true }), g);
  g.append(ui.btn('怎么玩', () => ui.go('help'), { cls: 'blu', icon: 'help' }), ui.btn('设置', () => ui.go('settings'), { cls: 'gry', icon: 'gear' }),
    ui.sure('重来', '真的重来？', () => quit(() => G.game.restart()), { cls: 'org', icon: 'retry' }), ui.btn('回标题', () => quit(() => G.game.toTitle()), { cls: 'red', icon: 'home' }));
  if (fs) el.append(fs);
  return {};
}

// ———————————— 结局 ————————————
const TALE = ['魔王倒了，连同他身后的月亮。', '蹲在剑上的那几只睁开眼，发现自己成了英雄。', '勇者把剑扛回家，门没进去。', '五座岛的怪凑了份子，请他再来一趟，这回下手重点。'];
/** 头一次通关：几句话，点一下跳一句，说完接着看这一局的战果 */
export function ending(ui, el, res) {
  const G = ui.G;
  el.innerHTML = `<div class="night">${Array.from({ length: 34 }, (_, i) => `<i style="left:${(i * 37.7) % 100}%;top:${(i * 23.3) % 72}%;--s:${0.5 + (i % 5) * 0.22};--d:${(i % 7) * 0.4}s"></i>`).join('')}</div>
    <svg class="moon" viewBox="0 0 400 400" aria-hidden="true"><g stroke="#1d1238" stroke-width="9" stroke-linejoin="round"><g class="m1"><path d="M52 262A160 160 0 0 1 306 82Z" fill="#fff0b8"/><circle cx="150" cy="140" r="20" fill="#ffd98a" stroke="none"/><circle cx="210" cy="104" r="11" fill="#ffd98a" stroke="none"/><path d="M60 257L298 88" stroke-width="30" stroke-linecap="round"/><path d="M60 257L298 88" stroke="#ffb0d0" stroke-width="14" stroke-linecap="round"/></g><g class="m2"><path d="M94 318A160 160 0 0 0 348 138Z" fill="#fff0b8"/><circle cx="262" cy="262" r="26" fill="#ffd98a" stroke="none"/><circle cx="196" cy="300" r="12" fill="#ffd98a" stroke="none"/><path d="M102 312L340 143" stroke-width="30" stroke-linecap="round"/><path d="M102 312L340 143" stroke="#ffb0d0" stroke-width="14" stroke-linecap="round"/></g></g></svg>
    <i class="cutline"></i><div class="tale">${TALE.map((s) => `<p class="k">${s}</p>`).join('')}</div>`;
  let t = 0, over = false; const L = 2, T0 = 1.4, ps = [...el.querySelectorAll('.tale p')]; G.audio.music('title');
  return {
    update(dt) { t += dt; ps.forEach((p, i) => setCls(p, 'in', t > T0 + i * L)); if (t > T0 + TALE.length * L + 0.6 && !over) { over = true; ui.wipe(() => { G.audio.play('victory'); G.ferry.replay(); ui.open('result', res); }); } },
    poke() { if (t > 0.6) t = Math.max(t, T0 + (Math.floor((t - T0) / L) + 1) * L + 0.01); },
    nav(q) { if (q === 'ok' || q === 'back') this.poke(); return true; },
  };
}
