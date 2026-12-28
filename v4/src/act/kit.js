// 界面零件：白底、圆角、糖果色，图标都是一笔画的白图形。颜色和间距在 css/act.css 的 :root 里改。
/** 24 格图标 */
const P = {
  slash: '<path d="M2.600 14.800C5.500 5.500 13.500 1.800 21.400 5.800 21.900 6.100 21.600 6.800 21 6.700 14.200 5.900 9 9.500 6.900 18.300 6.700 19.100 5.900 19.300 5.400 18.800 3.800 17.300 2.200 16.100 2.600 14.800Z" fill="currentColor"/><path d="M11.500 19.500C12.300 14.800 15.300 12.200 19.500 12.300" fill="none" stroke="currentColor" stroke-width="2.400" stroke-linecap="round"/>',
  stab: '<path d="M12 2.200 19 11H14.800V20.800H9.200V11H5Z" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
  burst: '<path d="M12 1.500 14.300 7 19.400 4.600 17 9.700 22.500 12 17 14.300 19.400 19.400 14.300 17 12 22.500 9.700 17 4.600 19.400 7 14.300 1.500 12 7 9.700 4.600 4.600 9.700 7Z" fill="currentColor" stroke="currentColor" stroke-width="1.200" stroke-linejoin="round"/>',
  play: '<path d="M7.500 4.800V19.200L19.500 12Z" fill="currentColor" stroke="currentColor" stroke-width="2.800" stroke-linejoin="round"/>',
  pause: '<path d="M8 5.500V18.500M16 5.500V18.500" stroke="currentColor" stroke-width="4.400" stroke-linecap="round"/>',
  full: '<path d="M4 9V6A2 2 0 0 1 6 4H9M15 4H18A2 2 0 0 1 20 6V9M20 15V18A2 2 0 0 1 18 20H15M9 20H6A2 2 0 0 1 4 18V15" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
  shrink: '<path d="M9 4V7A2 2 0 0 1 7 9H4M20 9H17A2 2 0 0 1 15 7V4M15 20V17A2 2 0 0 1 17 15H20M4 15H7A2 2 0 0 1 9 17V20" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
  again: '<path d="M19 12A7 7 0 1 1 16.500 6.600" fill="none" stroke="currentColor" stroke-width="3.200" stroke-linecap="round"/><path d="M13.500 7.800 18.800 8.600 19.400 3.200Z" fill="currentColor" stroke="currentColor" stroke-width="1.600" stroke-linejoin="round"/>',
  check: '<path d="M5 12.500 10 17.500 19.500 7" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>',
  cross: '<path d="M7 7 17 17M17 7 7 17" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>',
  star: '<path d="M12 2.600 14.900 8.700 21.500 9.500 16.600 14.100 17.900 20.800 12 17.500 6.100 20.800 7.400 14.100 2.500 9.500 9.100 8.700Z" fill="currentColor" stroke="currentColor" stroke-width="2.400" stroke-linejoin="round"/>',
  heart: '<path d="M12 20.500C5.500 15.800 2.500 12 2.500 8.300A5 5 0 0 1 12 6.200 5 5 0 0 1 21.500 8.300C21.500 12 18.500 15.800 12 20.500Z" fill="currentColor" stroke="currentColor" stroke-width="1.600" stroke-linejoin="round"/><path class="hl" d="M6 8.400A2.400 2.400 0 0 1 8.200 6.200" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/>',
  music: '<path d="M9 17.500V6.500L19 4.500V15.500" fill="none" stroke="currentColor" stroke-width="2.800" stroke-linecap="round" stroke-linejoin="round"/><circle cx="6.800" cy="17.500" r="3" fill="currentColor"/><circle cx="16.800" cy="15.500" r="3" fill="currentColor"/>',
  sound: '<path d="M4 9.500H7.500L12 5.500V18.500L7.500 14.500H4Z" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M16 8.800A4.600 4.600 0 0 1 16 15.200M18.800 6A8.600 8.600 0 0 1 18.800 18" fill="none" stroke="currentColor" stroke-width="2.600" stroke-linecap="round"/>',
};
export const ic = (k) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${P[k]}</svg>`;
/** 怪的头像 */
export const mon = (k, d) => `<img class="mon" src="./assets/mon/${k}.webp" alt="" draggable="false"${d ? ` style="--d:${d}px"` : ''}>`;
/** 按钮：kind 是颜色（go 珊瑚、soft 白），a 是按下去干什么 */
export const btn = (text, { a, icon, kind = 'soft', cls = '', off = false } = {}) => `<button class="btn ${kind} ${cls}${off ? ' off' : ''}" data-a="${a}">${icon ? ic(icon) : ''}<b>${text}</b></button>`;
/** 圆的小按钮 */
export const dot = (icon, label, a, cls = '') => `<button class="dot ${cls}" data-a="${a}" aria-label="${label}">${ic(icon)}</button>`;
/** 打架的三个大钮 */
export const pad = (icon, text, cls, label = text) => `<button class="pad ${cls}" aria-label="${label}"><span class="face">${ic(icon)}<b>${text}</b></span></button>`;
/** 一张卡：上头一行标题，中间内容，底下按钮 */
export const panel = ({ title, body, foot }) => `<section class="panel" role="dialog" aria-label="${title}"><h2>${title}</h2><div class="body">${body}</div><div class="foot">${foot}</div></section>`;
