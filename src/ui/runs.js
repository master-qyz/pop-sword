// 局内面板：暂停、升级三选一、结算、结局。
import { STAGES } from '../content/stages/index.js';
import { PERKS } from '../content/perks.js';
import { swordList } from '../content/swords.js';
import { TIERS, tierOf } from '../content/tiers.js';
import { ease, fmtLen } from '../core/util.js';
import { icon } from './icons.js';
import { sparks } from './menus.js';
import { h, setText, setCls, css, anim, esc, POP, SHAKE, fmtTime, calm } from './dom.js';

const RARE = { 1: '寻常', 2: '稀罕', 3: '绝世' };
const pips = (lv, max) => `<span class="pips">${Array.from({ length: max }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</span>`;

// ———————————— 暂停 ————————————
export function pause(ui, el) {
  const G = ui.G, own = G.run.perks, ids = Object.keys(own).filter((id) => PERKS[id]), def = G.stage.def;
  el.innerHTML = `<div class="pbox"><h1 class="k">歇口气</h1><p class="psub">${esc(def.name)}，已经斩了 ${Math.floor(G.run.kills)} 个，剑长 ${fmtLen(G.sword.len)} 米</p><nav class="menu"></nav></div>
    <div class="pown"><h3 class="k">这局学会的</h3>${ids.length ? `<ul>${ids.map((id) => { const p = PERKS[id]; return `<li class="rar${p.rarity ?? 1}"><span class="pic">${icon(p.icon)}</span><div><b class="k">${esc(p.name)}</b>${pips(own[id], p.max)}<em>${esc(p.desc(own[id]))}</em></div></li>`; }).join('')}</ul>` : '<p class="none">还没学会什么，先去砍两刀</p>'}</div>`;
  const m = el.querySelector('.menu');
  m.append(ui.btn('继续砍', () => G.game.resume(), { cls: 'big yel back', icon: 'play', first: true }),
    ui.sure('重来', '真的重来？', () => ui.wipe(() => { G.audio.duck(false); G.game.restart(); }), { cls: 'org', icon: 'retry' }),
    ui.btn('设置', () => ui.go('settings'), { cls: 'gry', icon: 'gear' }), ui.btn('怎么玩', () => ui.go('help'), { cls: 'blu', icon: 'help' }),
    ui.sure('回标题', '这局不算数了？', () => ui.wipe(() => { G.audio.duck(false); G.game.toTitle(); }), { cls: 'red', icon: 'home' }));
  return {};
}

// ———————————— 升级三选一 ————————————
export function levelup(ui, el, { choices }) {
  const G = ui.G, LOCK = 0.42; let t = 0, done = false; // 刚弹出时锁一下，免得连点误选
  el.innerHTML = '<div class="rays"></div><div class="luh"><h1 class="k">又长本事了</h1><p>挑一样带走</p></div><div class="cards"></div><div class="luf"></div>';
  const box = el.querySelector('.cards');
  const cards = choices.map(({ perk: p, lv }, i) => {
    const r = p.rarity ?? 1, n = h(`<button class="pcard rar${r}" data-n tabindex="-1" style="--i:${i}"><span class="bg"></span><span class="rk">${RARE[r] ?? RARE[1]}</span><span class="pic"><i></i>${icon(p.icon)}</span><span class="ptx"><b class="k">${esc(p.name)}</b><span class="lvr">${lv > 1 ? `<em>${lv - 1} 级 &gt; ${lv} 级</em>` : '<em class="new">新</em>'}${pips(lv, p.max)}</span><span class="pd">${esc(p.desc(lv))}</span></span><kbd>${i + 1}</kbd></button>`);
    ui.tap(n, () => pick(i), null); box.append(n); return n;
  });
  const left = G.run.rerolls, rr = ui.btn(`重掷 剩 ${left} 次`, () => { if (t > LOCK && !done) G.game.reroll(); }, { cls: left > 0 ? 'pur' : 'locked', icon: 'dice' }); rr.disabled = left <= 0;
  el.querySelector('.luf').append(rr);
  function pick(i) {
    const n = cards[i]; if (!n || t < LOCK || done) return; done = true;
    G.audio.play('click'); setCls(n, 'pick', true); cards.forEach((c, j) => setCls(c, 'drop', j !== i));
    sparks(ui, n.querySelector('.pic'), [getComputedStyle(n).getPropertyValue('--rc') || '#ffe14a', '#fff', '#ffe14a'], 22);
    ui.after(calm.matches ? 0.05 : 0.3, () => G.game.pickPerk(choices[i].perk.id));
  }
  if (ui.root.classList.contains('kbd')) ui.setFocus(cards[1] ?? cards[0]);
  return {
    noSpace: true, update(dt) { t += dt; },
    key(e) { const i = { Digit1: 0, Digit2: 1, Digit3: 2, Numpad1: 0, Numpad2: 1, Numpad3: 2 }[e.code]; if (i === undefined) return false; pick(i); return true; },
    nav(d) { if (t < LOCK) return true; if (d === 'alt' && !rr.disabled) { rr.click(); return true; } return d === 'back'; },
  };
}

// ———————————— 结算 ————————————
const LOSE = ['歇会儿，再来就过了', '差一点点，就差亿点点', '是地太滑，不怪你', '剑说它没吃饱', '下回先砍，再看风景'];
export function result(ui, el, res) {
  const G = ui.G, { win, def, run: r, best } = res, i = STAGES.indexOf(def), end = !!def.endless, again = !!res.again, next = win && i >= 0 && i < STAGES.length - 1;
  const cheer = end ? (res.newBest ? '新纪录，剑都给你鼓掌' : '无尽的意思是，下次还能来') : LOSE[Math.floor(r.time) % LOSE.length];
  // 失败时告诉玩家离目标还有多近
  const D = G.director, bn = ui.bossInfo({ id: def.boss }).name, near = win || end || again ? '' : D.boss && D.phase === 'boss' ? `${bn}只剩 ${Math.max(1, Math.ceil(D.boss.frac * 100))}% 的血了` : `再斩 ${Math.max(1, Math.ceil(def.quota - r.kills))} 个，就能见到${bn}`;
  const total = r.coins + (res.bonus ?? 0);
  const big = (k, v, id, tag) => `<div class="rnum ${id}"><span>${k}</span><p><b class="k" data-v="${v}">0</b><i class="k">米</i></p>${tag ? '<em class="stamp">新纪录</em>' : ''}</div>`;
  const cell = (ic, k, v) => `<div>${icon(ic)}<span>${k}</span><b>${v}</b></div>`;
  el.classList.add(win ? 'win' : 'lose'); if (again) el.classList.add('still');
  el.innerHTML = `<div class="rays"></div><div class="rl"><h1 class="k">${win ? '大获全胜' : end ? '到此为止' : '剑断人没断'}</h1><p class="rsub">${win ? `${esc(def.name)}，拿下` : esc(cheer)}</p>${near ? `<p class="rsub">${esc(near)}</p>` : ''}
      ${win ? `<ul class="rstars">${(res.starList ?? []).map((s) => `<li class="${s.ok ? 'ok' : ''}"><span class="sw">${icon(s.ok ? 'star' : 'staroff')}</span><em>${esc(s.text)}</em></li>`).join('')}</ul>` : ''}</div>
    <div class="rr"><div class="rbig">${big('最长剑', best, 'best', end && res.recLen)}${r.finisher > 0 ? big('终结斩', r.finisher, 'fin', win && res.newBest) : ''}</div>
      <div class="rcells">${cell('skull', '斩杀', Math.floor(r.kills) + (end && res.recKills ? '<small class="rec">新纪录</small>' : ''))}${cell('edge', '最高连击', r.maxCombo)}${cell('tip', '剑尖命中', r.tips)}${cell('hourglass', '用时', fmtTime(r.time))}</div>
      <div class="rcoin">${icon('coin')}<b class="k">0</b><span>${res.bonus ? `含过关奖 ${res.bonus}` : '全归你，拿去打铁'}</span></div></div>
    <nav class="menu rmenu"></nav>`;
  const m = el.querySelector('.menu'), redo = () => ui.wipe(() => G.game.restart());
  if (next) m.append(ui.btn('下一关', () => ui.play(i + 1), { cls: 'big yel', icon: 'sword', first: true, sub: STAGES[i + 1].name }));
  else if (win) m.append(ui.btn('无尽剑途', () => ui.play('endless'), { cls: 'big yel', icon: 'infinity', first: true }));
  else m.append(ui.btn('再战', redo, { cls: 'big yel', icon: 'retry', first: true }));
  if (win) m.append(ui.btn('再来一遍', redo, { cls: 'grn', icon: 'retry' }));
  m.append(ui.btn('铁匠铺', () => ui.go('forge', {}), { cls: 'org', icon: 'hammer' }), ui.btn('回标题', () => ui.wipe(() => G.game.toTitle()), { cls: 'gry back', icon: 'home' }));

  // 数字滚动与星星砸落的时间轴（秒）
  const stars = [...el.querySelectorAll('.rstars li')], nums = [...el.querySelectorAll('.rnum')].map((n) => ({ n, b: n.querySelector('b'), v: +n.querySelector('b').dataset.v })), coin = el.querySelector('.rcoin b');
  const T0 = 0.45, TS = 0.36, tn = T0 + stars.length * TS + 0.1, tc = tn + nums.length * 0.55; let t = again ? 99 : 0, hitN = 0;
  nums.forEach((q) => { q.n.style.setProperty('--c', css(TIERS[tierOf(q.v)].face)); });
  const land = (li) => { setCls(li, 'in', true); if (again) return; const ok = li.classList.contains('ok'); if (ok) { G.audio.play('slam'); anim(li.querySelector('.sw'), [{ transform: 'scale(4) rotate(-40deg)', opacity: 0 }, { transform: 'scale(.8) rotate(6deg)', opacity: 1, offset: 0.7 }, { transform: 'scale(1)' }], 330, { easing: 'cubic-bezier(.5,0,.9,.6)' }); ui.after(0.24, () => { sparks(ui, li.querySelector('.sw'), ['#ffe14a', '#fff'], 10); anim(el.querySelector('.rl'), SHAKE, 200, { easing: 'linear' }); }); } else G.audio.play('deny'); };
  const tick = () => {
    while (hitN < stars.length && t >= T0 + hitN * TS) { land(stars[hitN]); hitN++; }
    nums.forEach((q, k) => { const p = Math.max(0, Math.min(1, (t - tn - k * 0.45) / 0.6)); setText(q.b, fmtLen(q.v * ease.outCubic(p))); if (p >= 1 && !q.d) { q.d = true; setCls(q.n, 'done', true); if (!again) { G.audio.play('pick'); anim(q.b, POP, 280); } } });
    const p = Math.max(0, Math.min(1, (t - tc) / 0.8)); setText(coin, String(Math.round(total * p))); if (p > 0 && p < 1 && Math.floor(p * 10) !== el._c) { el._c = Math.floor(p * 10); G.audio.play('coin'); }
  };
  tick();
  let lock = again ? 0 : 0.7; if (lock) m.classList.add('lock'); // 刚倒下时手还在按，先锁一下免得误触重开
  return { noSpace: true, nav(d) { return lock > 0 && (d === 'ok' || d === 'back'); }, update(dt) { if (lock > 0 && (lock -= dt) <= 0) m.classList.remove('lock'); if (t < tc + 1.2) { t += dt; tick(); } }, poke() { if (t < tc) t = Math.max(t, 0.5) + 0.9; } }; // 点一下快进
}

// ———————————— 结局 ————————————
const TALE = ['魔王倒了，连同他身后的月亮。', '两半月亮挂在天上，晚上亮了一倍。', '村口铁匠说，他早知道那把剑会长。', '其实他不知道，他只是手抖，多打了一锤。', '勇者把剑扛回家，门没进去。', '于是他接着往前走，剑尖朝着没去过的地方。'];
export function ending(ui, el, res) {
  const G = ui.G, d = G.save.data, T = d.totals, stars = STAGES.reduce((a, s) => a + (d.stages[s.id]?.stars ?? 0), 0);
  el.innerHTML = `<div class="night">${Array.from({ length: 34 }, (_, i) => `<i style="left:${(i * 37.7) % 100}%;top:${(i * 23.3) % 72}%;--s:${0.5 + (i % 5) * 0.22};--d:${(i % 7) * 0.4}s"></i>`).join('')}</div>
    <svg class="moon" viewBox="0 0 400 400" aria-hidden="true"><g stroke="#1d1238" stroke-width="9" stroke-linejoin="round"><g class="m1"><path d="M52 262A160 160 0 0 1 306 82Z" fill="#fff0b8"/><circle cx="150" cy="140" r="20" fill="#ffd98a" stroke="none"/><circle cx="210" cy="104" r="11" fill="#ffd98a" stroke="none"/><path d="M60 257L298 88" stroke-width="30" stroke-linecap="round"/><path d="M60 257L298 88" stroke="#ffb0d0" stroke-width="14" stroke-linecap="round"/></g><g class="m2"><path d="M94 318A160 160 0 0 0 348 138Z" fill="#fff0b8"/><circle cx="262" cy="262" r="26" fill="#ffd98a" stroke="none"/><circle cx="196" cy="300" r="12" fill="#ffd98a" stroke="none"/><path d="M102 312L340 143" stroke-width="30" stroke-linecap="round"/><path d="M102 312L340 143" stroke="#ffb0d0" stroke-width="14" stroke-linecap="round"/></g></g></svg>
    <i class="cutline"></i>
    <div class="tale">${TALE.map((s, i) => `<p class="k" style="--i:${i}">${s}</p>`).join('')}</div>
    <div class="estat"><h1 class="k">一剑开天</h1><div class="rcells"><div>${icon('sword')}<span>最长剑</span><b>${fmtLen(T.maxLen)} 米</b></div><div>${icon('crown')}<span>终结斩</span><b>${fmtLen(T.maxFinisher)} 米</b></div><div>${icon('skull')}<span>一共斩了</span><b>${T.kills}</b></div><div>${icon('star')}<span>星星</span><b>${stars}/${STAGES.length * 3}</b></div><div>${icon('retry')}<span>出发次数</span><b>${T.runs}</b></div><div>${icon('double')}<span>兵器</span><b>${d.swords.length}/${swordList().length}</b></div></div>
      <p class="unlock">${icon('infinity')}<span class="k">无尽剑途，开了</span></p><nav class="menu"></nav></div>`;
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
