// 卡片：标题、选岛、设置、远征开场、远征成绩单、过关小条、中途收手、单座的岛走完、点怪头像的说明。
// 每个函数都只拿数据、回一段 html，不碰游戏状态（逻辑在 main.js，按钮靠 data-a、data-r、data-k 分辨）。样子在 css/cards.css，零件从 ui.js 拿。
import { ic, btn, dot, mon, monURL, sword, chip, panel, logo, isle, TEX, WHO } from './ui.js';
import { lay } from './hud.js';
const f = (v) => +v.toFixed(1), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), NO = '一二三四五六';
/** 秒数写成人话 */
export const clock = (s) => { s = Math.round(s); return s < 60 ? `${s} 秒` : `${Math.floor(s / 60)} 分 ${s % 60} 秒`; };
const nums = (t) => t.replace(/\d+/g, '<b>$&</b>');
/** 屏幕多大、刘海占多少 */
const room = () => { const p = document.querySelector('.probe'), c = p && getComputedStyle(p), [t, r, b, l] = c ? [c.paddingTop, c.paddingRight, c.paddingBottom, c.paddingLeft].map((v) => parseFloat(v) || 0) : [0, 0, 0, 0]; return { k: lay().k, W: innerWidth - Math.max(l, r) * 2, H: innerHeight - t - b }; };
/** 一段话衬一条两头淡出去的深紫，直接压在画面上 */
const band = (t, cls = '') => `<p class="band ${cls}">${t}</p>`;
/** 走第几重：开了的能点，没开的挂着锁 */
export const ranks = (max, on, top = 4) => `<div class="ranks" role="group" aria-label="走第几重"><em>走第几重</em>${Array.from({ length: top }, (_, i) => (i < max ? `<button type="button" class="rk ${on === i + 1 ? 'on' : ''}" data-k="${i + 1}" aria-label="第${NO[i]}重"><b>${NO[i]}</b></button>` : `<i class="rk shut" role="img" aria-label="第${NO[i]}重，没开">${ic('lock')}</i>`)).join('')}</div>`;

// ———— 标题 ————
const swoop = (d, head, [a, b]) => `<g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${d}" stroke="#fff" stroke-width="31"/><path d="${head}" fill="#fff" stroke="#fff" stroke-width="19"/><path d="${d}" stroke="${b}" stroke-width="18"/><path d="${head}" fill="${b}" stroke="${b}" stroke-width="6"/><path d="${d}" stroke="${a}" stroke-width="7" transform="translate(-2 -3)"/></g>`;
/** 录像还没放进来（或者没载到）的时候，垫底小图上叠的箭头和弧光。坐标照着 504×340 的小图 */
const ART = { // 画在 how_*.webp 上，录像放得出来就盖掉
  skewer: swoop('M236 158H296', 'M346 158L294 120V196Z', ['#b9ffd6', '#1fb87f']),
  cut: `<path d="M172 44C268 48 338 118 346 208L160 208Z" fill="#fff" opacity=".28"/>${swoop('M196 50C272 62 330 112 340 178', 'M344 232L304 178 378 170Z', ['#fff0a0', '#ff9a1c'])}`,
  shake: `<g fill="none" stroke-linecap="round" stroke-linejoin="round">${['#fff 13', '#ff5d6c 6.500'].map((q) => { const [c, w] = q.split(' '); return `<path stroke="${c}" stroke-width="${w}" d="M76 118q8-11 16 0t16 0t16 0t16 0M76 204q8-11 16 0t16 0t16 0t16 0"/>`; }).join('')}</g>${swoop('M196 112C222 86 262 84 288 102', 'M322 134L262 126 296 74Z', ['#ffd0c0', '#ff5d6c'])}`,
};
const HOW = [['skewer', '直着走，串', '<i>剑尖碰到谁，</i><i>就活着串上谁。</i>'], ['cut', '往两边拐，砍', '<i>扫四分之一圈，</i><i>砍一只长一格。</i>'], ['shake', '抖一下', '<i>怪挨个使本事，</i><i>带你冲、转、跳。</i>']];
/** 开了「减少动态效果」就不放录像，留静图和箭头 */
const still = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
const film = ([n, h, t]) => `<div class="how"><div class="film"><img src="${TEX.ui}how_${n}.webp" alt="" draggable="false"><svg viewBox="0 0 504 340" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${ART[n]}</svg>${still() ? '' : `<video src="./assets/how_${n}.mp4" muted loop autoplay playsinline aria-hidden="true"></video>`}</div><div class="cap2"><b>${h}</b><span>${t}</span></div></div>`;
/** old 以前玩过没有；n 一共几座岛；rank 远征开到第几重，pick 选着第几重 */
export const title = ({ old, n, rank = 1, pick = 1 }) => `<section class="card c-title"><div class="ttop"><div class="tlogo">${logo()}</div>${band('剑够长、串得对，就能一剑捅穿石门，把下一座岛拽过来。<br>走一步，它们才走一步，不赶时间。', 'say')}</div>${dot({ icon: 'gear', label: '设置', cls: 'tset', attr: 'data-a="set"' })}
<div class="tbot"><div class="hows">${HOW.map(film).join('')}</div><div class="tacts">${btn({ kind: 'ruby', icon: 'play', text: old ? '接着走' : '开始', size: 'xl', cls: 'go', attr: 'data-a="start"' })}<div class="pair">${btn({ kind: 'sapphire', icon: 'trip', text: '远征', attr: 'data-a="trip"' })}${btn({ kind: 'sapphire', icon: 'bench', text: '拼剑台', attr: 'data-a="bench"' })}</div><div class="band sm"><p>${n} 座岛教你怎么玩。学会了去<b>远征</b><span>：<i>六座岛现抽，</i><i>剑一路带着，</i><i>倒了从头再来。</i></span></p>${rank > 1 ? ranks(rank, pick) : ''}</div></div></div></section>`;
/** 设置：声音、画面档位 */
export const settings = ({ snd, gfx }) => `<section class="card c-set pop-in">${panel({ title: '设置', body: tog(snd, gfx, ''), close: 'data-a="back"' })}</section>`;
const tog = (snd, gfx, size) => (btn({ icon: snd ? 'sound' : 'mute', text: `声音：${snd ? '开' : '关'}`, size, attr: 'data-a="snd"' }) + (gfx ? btn({ icon: 'gfx', text: `画面：${gfx}`, size, attr: 'data-a="gfx"' }) : '')).replace(/：(?=[^<"]*<\/b>)/g, '<i class="co">:</i>');

// ———— 选岛 ————
/** 每座岛上站着谁：这一关的主角。照 rooms.js 的 id 记，门神那座立着门 */
const STAR = { 1: 's', 2: 's', 3: '6', 4: '2', 5: 'ss', 24: 'o', 6: 'o', 7: 'o', 8: 's', 9: '<', 10: '6', 11: 'i', 12: 'ss', 13: 'K', 14: 'K', 15: 'v', 16: '22', 17: 'g', 18: 'K6', 19: 's', 20: 'i', 21: 'g', 22: 'ss' };
const CLOUD = 'M10 40C-2 40 -2 25 9 24 8 12 24 8 30 16 36 3 56 4 59 17 70 11 84 18 80 29 92 30 91 40 80 40Z';
const cloud = (x, y, s, o) => `<path d="${CLOUD}" transform="translate(${f(x)} ${f(y)}) scale(${s})" fill="#fff" opacity="${o}"/>`;
/** 地图：岛蛇一样排下来，一路从白天走到夜里。走过的路是实心金珠，没走的是白点 */
const sea = ({ rooms, done, time, at, W, k }) => {
  const cols = k === 'ph' ? 3 : k === 'tl' ? (W < 740 ? 4 : 5) : k === 'wd' && W < 860 ? 5 : 6, M = k === 'ph' ? (W < 330 ? 7 : 11) : 16, col = (W - M * 2) / cols, /* 两边留一道，号牌往左探出去也不碰纸边 */ big = k === 'wd' || k === 'tl', iw = clamp(col * .66, 74, 150), pl = big ? 72 : 60, rowH = iw * .56 + pl + (big ? 25 : 17), sag = big ? 9 : 6, cr = Math.floor(at / cols), up = iw * (cr > 0 ? .24 : .1), /* 当前这座大一圈、往上探，它那一行往下全让开 */ y0 = big ? 36 : 26;
  const P = rooms.map((r, i) => { const row = Math.floor(i / cols), c = i % cols; return { x: M + col * ((row & 1 ? cols - 1 - c : c) + .5), y: y0 + row * rowH + (row >= cr ? up : 0) + (c & 1 ? sag : 0), row }; }), rows = Math.ceil(rooms.length / cols), H = y0 + rows * rowH + up + (big ? 16 : 10), Y = (p) => p.y + iw * .36, ok = (r) => !!done[r.id];
  const D = ['', '']; for (let i = 0; i + 1 < P.length; i++) { const a = P[i], b = P[i + 1], q = ok(rooms[i]) ? 0 : 1; if (a.row === b.row) D[q] += `M${f(a.x)} ${f(Y(a))}Q${f((a.x + b.x) / 2)} ${f((Y(a) + Y(b)) / 2 + 12)} ${f(b.x)} ${f(Y(b))}`; else { const e = (col / 2 + M - (big ? 12 : 8)) / .75 * (a.x > W / 2 ? 1 : -1); D[q] += `M${f(a.x)} ${f(Y(a))}C${f(a.x + e)} ${f(Y(a) + 6)} ${f(b.x + e)} ${f(Y(b) - 6)} ${f(b.x)} ${f(Y(b))}`; } }
  const B = big ? 1 : .8, dots = (d, L) => (d ? L.map(([w, c, y]) => `<path d="${d}" stroke="${c}" stroke-width="${f(w * B)}" stroke-dasharray="0 ${f(15 * B)}" ${y ? `transform="translate(0 ${y})"` : ''}/>`).join('') : '');
  const road = `<svg class="road" width="${f(W)}" height="${f(H)}" viewBox="0 0 ${f(W)} ${f(H)}" aria-hidden="true">${[[.02, .012, 1.5, .75], [.6, .03, 1.1, .6], [.86, .2, 1.3, .55], [.3, .27, 1.6, .5], [-.05, .4, 1.3, .5], [.63, .47, 1.2, .42], [.16, .62, 1.4, .3], [.8, .69, 1.5, .26], [.42, .86, 1.7, .16], [-.04, .9, 1.4, .16]].map(([x, y, s, o]) => cloud(x * W, y * H, s * (big ? 1.25 : .8), o)).join('')}<g fill="none" stroke-linecap="round">${dots(D[1], [[11, '#6d5b96', 1.5], [9.5, '#fff', 0]])}${dots(D[0], [[13, '#8a4c12', 1.5], [10.5, '#ffbe35', 0], [4, '#fff6c6', -2]])}</g></svg>`;
  return `<div class="sky ${big && col < 176 ? 'nar' : ''}" style="height:${f(H)}px;--iw:${f(iw)}px">${road}${P[at] ? `<i class="halo" style="left:${f(P[at].x)}px;top:${f(P[at].y)}px"></i>` : ''}${rooms.map((r, i) => {
    const p = P[i], d = done[r.id], cur = i === at, best = d && r.exact && d <= r.best, S = [...(STAR[r.id] ?? '')], t = time[r.id]?.s ?? 0, cw = cur ? iw * 1.24 : iw;
    return `<button type="button" class="nd ${d ? 'ok' : 'new'} ${cur ? 'cur' : ''} n${[...r.no].length}" data-r="${i}" style="left:${f(p.x - col / 2)}px;top:${f(p.y)}px;width:${f(col)}px"><span class="land" style="--iw:${f(cw)}px">${isle(r.biome, { gate: !!r.boss, bare: S.length > 1 })}${S.map((c, j) => `<img src="${monURL(c)}" alt="" draggable="false" class="who w${S.length}${j}">`).join('')}${d || cur ? '' : `<svg class="fog" viewBox="-4 0 96 42" aria-hidden="true"><path d="${CLOUD}"/></svg>`}</span><span class="tagp"><i class="no">${best ? ic('crown') : ''}<b>${r.no}</b></i><b class="nm2">${r.name}</b><small>${d ? `<b>${d}</b> 步${r.exact ? ` · 最少 <b>${r.best}</b>` : ''}` : '没玩过'}</small>${d && t >= 1 ? `<small class="tm">${clock(t)}</small>` : ''}</span></button>`;
  }).join('')}</div>`;
};
/**
 * 选岛这一页，「单座的岛到这儿」也用它。intro 头一句话；sum 总用时那几个数（没有就不写）；go 主按钮 { text, icon, a }；close 右上角要不要关
 */
export const map = ({ title: T = '选岛', intro = '', sum = null, go, close = true, snd, gfx, ...d }) => {
  const { W, H, k } = room(), sm = k === 'ph' || k === 'fl', w = Math.min(W - (k === 'ph' ? 16 : k === 'fl' ? 20 : 48), 1260), inner = w - (sm ? 24 : 36);
  const head = `<div class="sum">${intro ? `<p>${intro}</p>` : ''}${sum ? `<div class="nums"><span>${ic('clock')}一共花了 ${nums(clock(sum.s))}</span><span>${ic('foot')}走 <b>${sum.n}</b> 步</span><span>${ic('undo')}倒带 <b>${sum.u}</b> 次</span><span>${ic('hint')}看提示 <b>${sum.h}</b> 次</span></div><p class="note">这页截个图留着，正式版每座岛做多深，就按这些数来定。</p>` : ''}</div>`;
  const small = sm ? 'sm' : '', foot = `${btn({ kind: 'ruby', icon: go.icon ?? 'play', text: go.text, size: 'lg', cls: 'go', attr: `data-a="${go.a}"` })}<div class="more4">${go.a === 'trip' ? '' : btn({ kind: 'sapphire', icon: 'trip', text: '远征', size: small, attr: 'data-a="trip"' })}${btn({ kind: 'sapphire', icon: 'bench', text: '拼剑台', size: small, attr: 'data-a="bench"' })}${tog(snd, gfx, small)}</div>`;
  return `<section class="card c-map pop-in" style="--w:${w}px">${panel({ title: T, body: head + sea({ ...d, W: inner, k }), foot, close: close ? 'data-a="close"' : '' })}</section>`;
};

// ———— 远征 ————
/** 远征六座岛各在什么地方，跟 trip.js 的 LAND 一个次序 */
const LANDS = ['meadow', 'desert', 'autumn', 'snow', 'shroom', 'ruins'], KEY = { r: '_r', f: '_f', s: 's' };
/** 门要的那一串：石头里一条深槽，嵌着几只，左边是靠手 */
const want = (key) => `<span class="want"><svg class="haft" viewBox="0 0 40 40" aria-hidden="true"><path d="M2 14H26V26H2Z" fill="#cdbfe0" opacity=".55"/><path d="M2 13H26V25H2Z" fill="#2c1f4a"/><path d="M27 4C33 3 37 7 35 11 32 13 32 27 35 29 37 33 33 37 27 36 22 34 22 6 27 4Z" fill="#2c1f4a" stroke="#cdbfe0" stroke-opacity=".55" stroke-width="1.500"/></svg>${[...key].map((c) => mon(KEY[c] ?? c, { dir: false })).join('')}</span>`;
/** 出发前这一张。plan 六座 [名字, 门要几格]；key 最后一扇门要的那串；grave 上一趟的剑在第几座（没有就 null） */
export const setout = ({ plan, key, grave, max, on }) => `<section class="card c-go pop-in">${panel({ title: '远征', close: 'data-a="back"', body: `<p class="lead">六座岛现抽，剑一路带着，倒了从头再来。</p><div class="six">${plan.map(([n, need], i) => `<span class="st6 ${i === 5 ? 'last' : ''}"><span class="land">${isle(LANDS[i], { gate: i === 5 })}${grave === i ? `<i class="stuck">${ic('plant')}</i>` : ''}</span><span class="tagp"><i class="no"><b>${NO[i]}</b></i><b class="nm2">${n}</b><small>${need ? `门要 <b>${need}</b> 格` : '什么剑都行'}</small></span></span>`).join('')}</div>
<div class="keyrow"><em>第六座要</em>${want(key)}<p>从靠手往外，谁先谁后都得对。门一开，剑尖断四格留在里头。</p></div>${grave === null ? '' : `<p class="strip">${ic('plant')}<span>上一趟的剑插在第${NO[grave]}座那一带。<b>剑尖碰它一下，整把接上</b></span></p>`}`, foot: `${btn({ kind: 'ruby', icon: 'trip', text: '走一趟', size: 'lg', cls: 'go', attr: 'data-a="set6"' })}${ranks(max, on)}` })}</section>`;

/** 一根柱子：剑插在岛上，越长越高；门要多长是一根横杆，过了的钉一颗金钉 */
const pillar = ({ v, need, st, land, u, z, tag, foot }) => {
  const zero = z * .32, y = (n) => f(zero + n * u), top = v ? v * u + z * .4 : need ? need * u : 0;
  return `<div class="col ${st}"><div class="shaft">${v ? `<span class="bl" style="bottom:0"><span style="transform:translateY(-50%) rotate(-90deg) translateX(${f(-z * .82)}px)">${sword({ cells: '-'.repeat(v), z, cb: u, st: st === 'fail' ? Array(v).fill('no') : [] })}</span></span>` : need ? `<i class="ghost6" style="height:${f(need * u)}px;bottom:${f(zero)}px;width:${f(z * .56)}px"></i>` : ''}${need ? `<i class="bar" style="bottom:${y(need)}px">${st === 'pass' ? '<u></u>' : ''}</i>` : ''}${v ? `<em style="bottom:${f(zero + top + 5)}px">${v}</em>` : ''}${tag && !foot ? `<span class="rec" style="bottom:${f(zero + top + 32)}px">${chip(tag, 'red')}</span>` : ''}</div>${isle(land, { bare: true })}${tag && foot ? `<span class="rec foot">${chip(tag, 'red')}</span>` : ''}<small>${need ? `要 <b>${need}</b>` : '随便'}</small></div>`;
};
const stat = (icon, n, label, rec) => `<span class="stat">${ic(icon)}<b>${n}</b><small>${label}</small>${rec ? chip('新纪录', 'red') : ''}</span>`;
/**
 * 成绩单。head 门楣上的字；why 一句话：怎么倒的、还差多少；L 每座岛过门时剑多长；k 过了几座；all 走完了没有
 * rec 破了哪几项 { far max one chain }；up 开了第几重（没开给 0）；grave 剑留在哪 { where, L, st }
 */
export const tally = ({ head, why, L, plan, k: n, all, max, one, steps, left, rec, up, grave, key, rmax, on }) => {
  const { H, k } = room(), hi = Math.max(12, ...L), slim = k === 'ph', flat = k === 'fl', two = flat || (k === 'wd' && H < 740), tight = flat || (slim && H < 720), more = !!(up || grave), bh = flat ? clamp(H - (more ? 306 : 256), 64, 150) : two ? clamp(H - 506, 120, 220) : slim ? clamp(H - (tight ? 569 : 627) + (more ? 0 : 36), 90, 220) : clamp(H - 640, 120, 300), z = flat ? 22 : slim ? 26 : bh < 170 ? 32 : 40, far = rec.far ? (all ? 5 : n) : -1, u = Math.min((bh - 26 - z * .72) / hi, far < 0 || slim || flat ? 99 : (bh - 56 - z * .72) / (L[far] ?? hi));
  const line = [up ? `<p class="strip gold">${ic('unlock')}<b>开了第${NO[up - 1]}重：最后一扇门多要一只。</b></p>` : '', grave ? `<p class="strip">${ic('plant')}<span>${tight ? `剑插在${grave.where}了，下一趟能接上 <b>${grave.L} 格</b>${grave.st ? '，怪也还在' : ''}` : `剑插在${grave.where}了，下一趟走到那一带能接上：<b>${grave.L} 格</b>${grave.st ? '，串着的怪也还在' : ''}。`}</span>${sword({ cells: grave.st.padEnd(grave.L, '-'), z: slim || flat ? 26 : 32, cb: 15 })}</p>` : ''].join('');
  // 平板：门要的、走第几重都在纸上。手机：走第几重跟「再来一趟」放一起，横着拿就放到右栏，一打开全看得见
  const near = why || rec.chain ? `<p class="near">${why}${rec.chain ? `${why ? ' ' : ''}<span class="ch">${chip('新纪录', 'red')}连环最长</span>` : ''}</p>` : '', cols = `<div class="cols" style="--bh:${f(bh)}px">${plan.map(([, need], i) => pillar({ v: L[i] ?? 0, need, land: LANDS[i], u, z, st: L[i] === undefined ? 'none' : i < n ? 'pass' : 'fail', tag: i === far ? '走得最远' : '', foot: slim || flat })).join('')}</div>`, four = `<div class="four">${stat('sword', max, '剑最长几格', rec.max)}${stat('cut', one, '一下割几只', rec.one)}${stat('foot', steps, '一共几步')}${stat('undo', left, '倒带还剩')}</div>`, kw = `<span class="kw"><em>这一趟的门要</em>${want(key)}</span>`, rk = ranks(rmax, on);
  return `<section class="card c-tally ${two ? 'two' : ''} pop-in">${peek(key)}${panel({ title: head, body: flat ? `<div class="lc">${near}${cols}${line}</div><div class="rc">${four}${kw}${rk}</div>` : `${near}${cols}${four}${line}<div class="keyrow">${kw}${slim ? '' : rk}</div>`,
    foot: `${slim ? rk : ''}${btn({ kind: 'ruby', icon: 'trip', text: '再来一趟', size: 'lg', cls: 'go', attr: 'data-a="trip"' })}${btn({ kind: 'sapphire', icon: 'redo', text: '同样六座再走一遍', attr: 'data-a="same"' })}${btn({ icon: 'isle', text: '去选岛', attr: 'data-a="list"' })}` })}</section>`;
};
/** 石框后头探头的两只：从门要的那串里挑，凑不出两样就拿果冻补 */
const peek = (key) => { const u = [...new Set(key)]; if (u.length < 2) u.push(u[0] === 's' ? 'r' : 's'); return u.slice(0, 2).map((c, i) => `<i class="peek ${'lr'[i]}"><img src="${monURL({ r: '2', f: 'K', s: 's' }[c] ?? c)}" alt="" draggable="false"></i>`).join(''); };
/** 中途收手，问一声。cells 手里的剑 */
export const quit = ({ head, where, cells }) => { const { W, k } = room(), n = cells.length, z = k === 'ph' || k === 'fl' ? 34 : 42, w = Math.min(W - 90, 440); return `<section class="card c-quit pop-in">${panel({ title: head, body: `<div class="hold">${sword({ cells, z, cb: clamp((w - z * 1.6) / n, 9, z * 1.05), cm: Math.min(z, (w - z * 1.6) / n) })}</div><p>剑有 <b>${n} 格</b>，走到${where}。剑会留在这座岛上，下一趟路过能捡回来。</p>`, foot: btn({ kind: 'ruby', icon: 'play', text: '接着走', size: 'lg', cls: 'go', attr: 'data-a="close"' }) + btn({ icon: 'exit', text: '结束这趟', attr: 'data-a="fold"' }) })}</section>`; };

// ———— 过关小条 ————
/** 贴着底，不挡画面。best 是不是正好最少步 */
export const win = ({ head, n, tail, best, boss, last }) => `<section class="card c-win stone-bg pop-in"><div class="paper"><span class="medal">${ic(best ? 'crown' : boss ? 'gate' : 'check')}</span><div class="wtx"><h2>${head}</h2><p><b>${n}</b> 步${nums(tail)}</p></div><div class="wacts">${btn({ kind: 'sapphire', icon: 'redo', text: '再走一遍', attr: 'data-a="again"' })}${btn({ kind: 'ruby', icon: last ? 'check' : 'next', text: last ? '收工' : '下一座', size: 'lg', cls: 'go', attr: 'data-a="next"' })}</div></div></section>`;

// ———— 点怪头像：说它是谁 ————
/** 塞进提示条里的一小段：名字、串在第几格、干什么。回 [html, 左边坐着谁] */
export const about = (c, name, text, at = '') => [`<span class="ab"><b>${name}</b>${at ? `<i>${at}</i>` : ''}</span>${text}`, c === 'W' ? 'plant' : WHO[c] ? c : undefined];

// ———— 卡片放上去以后 ————
/** 选岛滚到正在走的那座（单座走完那张要先让人看见那句话，不滚）；标题的录像载到了再淡进来 */
export const after = (over, k) => {
  if (k === 'title') for (const v of over.querySelectorAll('video')) { v.addEventListener('playing', () => v.parentNode.classList.add('on'), { once: true }); v.addEventListener('error', () => v.remove(), { once: true }); v.play?.().catch(() => {}); }
  const pk = over.querySelectorAll('.peek'); if (pk.length) { const q = over.querySelector('.panel'), t = q.querySelector('.lintel'), side = (q.offsetWidth - t.offsetWidth) / 2 - t.querySelector('.horn').getBoundingClientRect().width * .3; const no = [...pk].some((e) => { const x = e.classList.contains('l') ? e.offsetLeft : q.offsetWidth - e.offsetLeft - e.offsetWidth; return x + e.offsetWidth * .74 > side || e.offsetTop + e.offsetHeight * .68 > q.offsetTop; }); if (no) for (const e of pk) e.remove(); }
  const p = over.querySelector('.paper.scroll'), c = p?.querySelector('.nd.cur'); if (!p) return;
  // 号牌、名牌万一还是碰到纸边，挪回来一点
  { const sky = p.querySelector('.sky'), W = sky?.clientWidth, L = []; if (sky) for (const e of sky.querySelectorAll('.nd')) { const t = e.lastElementChild, n = t.firstElementChild, x = e.offsetLeft + t.offsetLeft, d = Math.max(0, 6 - (x + n.offsetLeft)) - Math.max(0, x + t.offsetWidth + 6 - W); if (Math.abs(d) > .5) L.push([t, d]); } for (const [t, d] of L) t.style.translate = `${d}px`; }
  p.classList.toggle('more', p.scrollHeight > p.clientHeight + 14); p.style.setProperty('--pb', '-' + getComputedStyle(p).paddingBottom); if (c && k !== 'fin') { const y = c.offsetTop + p.querySelector('.sky').offsetTop, h = c.offsetHeight; p.scrollTop = y + h + 24 < p.clientHeight ? 0 : y + h / 2 - p.clientHeight / 2 - 6; }
  const edge = () => p.classList.toggle('end', p.scrollTop + p.clientHeight > p.scrollHeight - 12); p.addEventListener('scroll', edge, { passive: true }); edge();
};
/** 标题页上下各占了多少，镜头照这个把岛摆在空当里。实在不够，宁可让卡片盖住岛脚，不让说明盖住门顶。l r 是左右边界（横着的时候右边有按钮、有齿轮），x 是指定摆在哪儿 */
export const gap = (over) => { const t = over.querySelector('.ttop'), b = over.querySelector('.tbot'); if (!t || !b?.offsetHeight) return null; const H = innerHeight; const k = lay().k, R = (q) => over.querySelector(q).getBoundingClientRect(), acts = R('.tacts'); if (k === 'fl') { const l = Math.max(...[...t.children].map((e) => e.getBoundingClientRect().right)) + 10, r = R('.tset').left - 8; return { top: 8, low: H - acts.top + 12, x: (l + r) / 2, l, r }; } const top = t.offsetTop + t.offsetHeight + 14, low = (k === 'wd' ? H - R('.hows').top : H - b.offsetTop) + 14, d = Math.max(0, 134 - (H - top - low)); return { top, low: low - d, ...(k === 'wd' ? { l: 16, r: acts.left - 18 } : {}) }; };
