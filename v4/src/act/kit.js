// 界面零件：贴纸漫画风。图形全是矢量，深蓝粗描边、白边、厚底；颜色和间距在 css/act.css 的 :root 里改。
const INK = '#141b52';
/** 24 格线条图标：按钮上的小图 */
const P = {
  play: '<path d="M7.500 4.800V19.200L19.500 12Z" fill="currentColor" stroke="currentColor" stroke-width="2.800" stroke-linejoin="round"/>',
  pause: '<path d="M8.200 5.500V18.500M15.800 5.500V18.500" stroke="currentColor" stroke-width="4.600" stroke-linecap="round"/>',
  full: '<path d="M4 9V6A2 2 0 0 1 6 4H9M15 4H18A2 2 0 0 1 20 6V9M20 15V18A2 2 0 0 1 18 20H15M9 20H6A2 2 0 0 1 4 18V15" fill="none" stroke="currentColor" stroke-width="3.600" stroke-linecap="round"/>',
  shrink: '<path d="M9 4V7A2 2 0 0 1 7 9H4M20 9H17A2 2 0 0 1 15 7V4M15 20V17A2 2 0 0 1 17 15H20M4 15H7A2 2 0 0 1 9 17V20" fill="none" stroke="currentColor" stroke-width="3.600" stroke-linecap="round"/>',
  again: '<path d="M18.400 15.800A7.300 7.300 0 1 1 16.800 7.200" fill="none" stroke="currentColor" stroke-width="3.800" stroke-linecap="round"/><path d="M20 3.600 20.800 11.200 13.400 10.200Z" fill="currentColor" stroke="currentColor" stroke-width="1.800" stroke-linejoin="round"/>',
  music: '<path d="M9 17.500V6.500L19 4.500V15.500" fill="none" stroke="currentColor" stroke-width="3.200" stroke-linecap="round" stroke-linejoin="round"/><circle cx="6.600" cy="17.500" r="3.400" fill="currentColor"/><circle cx="16.600" cy="15.500" r="3.400" fill="currentColor"/>',
  sound: '<path d="M4 9.500H7.500L12 5.500V18.500L7.500 14.500H4Z" fill="currentColor" stroke="currentColor" stroke-width="2.600" stroke-linejoin="round"/><path d="M16 8.800A4.600 4.600 0 0 1 16 15.200M18.800 6A8.600 8.600 0 0 1 18.800 18" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
  map: '<path d="M4 7.500 9.500 5 14.500 7.500 20 5V16.500L14.500 19 9.500 16.500 4 19ZM9.500 5V16.500M14.500 7.500V19" fill="none" stroke="currentColor" stroke-width="2.800" stroke-linejoin="round"/>',
  next: '<path d="M4.500 12H18M12 5.500 18.800 12 12 18.500" fill="none" stroke="currentColor" stroke-width="4.200" stroke-linecap="round" stroke-linejoin="round"/>',
  ok: '<path d="M4.500 12.800 9.800 18 19.800 6.600" fill="none" stroke="currentColor" stroke-width="4.800" stroke-linecap="round" stroke-linejoin="round"/>',
  no: '<path d="M6.500 6.500 17.500 17.500M17.500 6.500 6.500 17.500" stroke="currentColor" stroke-width="4.800" stroke-linecap="round"/>',
};
/** edge：外头再描一圈深蓝，压在彩色底上用 */
export const ic = (k, edge) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${edge ? `<g class="bk">${P[k]}</g>` : ''}${P[k]}</svg>`;

/** 三个动作的图：白图形、深蓝边 */
const ACT = {
  slash: 'M8 66C18 34 50 10 95 6 68 20 45 38 31 63L20 58ZM45 68C55 46 73 34 99 32 82 41 71 52 63 66L54 62Z',
  stab: 'M61 2 91 36 73 37 66 72H35L44 38 27 37Z',
  burst: 'M50 3 58 22 75 7 73 28 96 23 80 41 101 51 78 55 87 75 64 64 53 83 44 64 21 76 29 55 0 51 23 41 7 21 32 28 31 7 44 22Z',
};
export const act = (k) => `<svg class="act" viewBox="-6 -4 114 92" aria-hidden="true"><path d="${ACT[k]}" fill="#fff" stroke="${INK}" stroke-width="13" stroke-linejoin="round" paint-order="stroke"/></svg>`;

const HEART = 'M24 41C11 32 6 25 6 17.500A9.500 9.500 0 0 1 24 13 9.500 9.500 0 0 1 42 17.500C42 25 37 32 24 41Z';
export const heart = (on, cls = '') => `<svg class="hrt ${cls}" viewBox="-3 -1 54 52" aria-hidden="true"><g stroke-linejoin="round"><path d="${HEART}" fill="#fff" stroke="#fff" stroke-width="16"/><path d="${HEART}" fill="${INK}" stroke="${INK}" stroke-width="11"/><path d="${HEART}" fill="#fff" stroke="#fff" stroke-width="3"/><path d="${HEART}" fill="${on ? '#ff5a43' : '#d9d4f7'}"/>${on ? '<path d="M11 18A5.500 5.500 0 0 1 16 12.500" fill="none" stroke="#ffc2b4" stroke-width="3.600" stroke-linecap="round"/>' : ''}</g></svg>`;

const SP = Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 19 : 38; return [50 + Math.cos(a) * r, 54 + Math.sin(a) * r].map((v) => v.toFixed(1)).join(' '); });
export const star = (on, cls = '', style = '') => { const d = `M${SP.join('L')}Z`, half = `M50 54L${SP[2]}L${SP[3]}L${SP[4]}L${SP[5]}L${SP[6]}Z`; return `<svg class="star ${cls}" style="${style}" viewBox="0 0 100 104" aria-hidden="true"><g stroke-linejoin="round"><path d="${d}" fill="${INK}" stroke="${INK}" stroke-width="26" transform="translate(0 4)"/><path d="${d}" fill="${INK}" stroke="${INK}" stroke-width="26"/><path d="${d}" fill="${on ? '#ffe01a' : '#d9d4f7'}" stroke="${on ? '#ffe01a' : '#d9d4f7'}" stroke-width="10"/><path d="${half}" fill="${on ? '#ffc40a' : '#c9c2ef'}" stroke="${on ? '#ffc40a' : '#c9c2ef'}" stroke-width="7"/><path d="M50 22 56 38 40 41Z" fill="${on ? '#fff7b8' : '#eeebfd'}" stroke="${on ? '#fff7b8' : '#eeebfd'}" stroke-width="5"/></g></svg>`; };

/** 剑柄：橙色缠绳，黄护手 */
const HG = '<rect x="58" y="5" width="17" height="54" rx="8.500" transform="rotate(7 66 32)"/>', HR = '<rect x="10" y="20" width="56" height="24" rx="12"/>';
export const hilt = () => `<svg class="hilt" viewBox="0 0 84 64" aria-hidden="true"><g fill="#fff" stroke="#fff" stroke-width="18">${HR}${HG}</g><g fill="${INK}" stroke="${INK}" stroke-width="10">${HR}${HG}</g><g fill="#ff7043">${HR}</g><path d="M24 21 20 43M37 20 33 44M50 20 46 44" stroke="${INK}" stroke-width="4"/><g fill="#ffc40a">${HG}</g><rect x="61" y="9" width="6" height="42" rx="3" transform="rotate(7 66 32)" fill="#fff3a0"/></svg>`;

/** 白字深蓝边：边是垫在底下的同一句 */
export const o = (t, cls = '') => `<b class="o ${cls}" data-t="${t}">${t}</b>`;
/** 怪的贴纸头像 */
export const mon = (k, d) => `<img class="mon" src="./assets/mon/${k}.webp" alt="" draggable="false"${d ? ` style="--d:${d}px"` : ''}>`;
/** 先下好，弹出来不闪空 */
const keep = []; export const preload = () => { for (const k of ['jelly', 'boar', 'frog', 'fire', 'fist', 'head', 'cat', 'bear', 'bunny', 'man', 'wheat', 'coin']) { const i = new Image(); i.src = `./assets/mon/${k}.webp`; keep.push(i); } };
/** 长按钮：go 是橙底白字，soft 是白底深蓝字；a 是按下去干什么 */
export const btn = (text, { a, icon, kind = 'soft', cls = '', off = false } = {}) => `<button class="btn sl ${kind} ${cls}${off ? ' off' : ''}" data-a="${a}">${icon ? ic(icon, kind === 'go') : ''}${kind === 'go' ? o(text) : `<b>${text}</b>`}</button>`;
/** 右上的小方钮 */
export const dot = (icon, label, a, cls = '') => `<button class="dot sl ${cls}" data-a="${a}" aria-label="${label}">${ic(icon)}</button>`;
/** 圆钮的脸：底色、高光、网点、图、字 */
const face = (icon, text) => `<span class="face"><i class="ht"></i><i class="gl"></i>${act(icon)}<i class="cool"></i>${o(text)}</span>`;
export const pad = (icon, text, cls, label = text) => `<button class="pad ${cls}" aria-label="${label}">${face(icon, text)}</button>`;
/** 键鼠时的小号，下头挂个键名 */
export const key = (icon, text, k, cls) => `<span class="pad ${cls}">${face(icon, text)}<kbd>${k}</kbd></span>`;
/** 说明里的小圆钮 */
export const mini = (icon, cls) => `<span class="pad mini ${cls}"><span class="face"><i class="gl"></i>${act(icon)}</span></span>`;
/** 一张卡：标题牌歪一点压在上沿，按钮压在下沿 */
export const panel = ({ title, body, foot, top = '' }) => `<section class="panel" role="dialog" aria-label="${title}"><div class="name sl"><h2>${title}</h2></div>${top}<div class="body scroll">${body}</div><div class="foot">${foot}</div></section>`;
