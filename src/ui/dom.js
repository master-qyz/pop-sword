// DOM 小工具：只在值变化时写 DOM，避免每帧触发样式与布局。
export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** 由 HTML 字符串建一个节点 */
export const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
/** 收集节点内所有 data-r="名字" 的引用 */
export const refs = (root) => { const o = {}; for (const n of root.querySelectorAll('[data-r]')) o[n.dataset.r] = n; return o; };

export const setText = (n, v) => { if (n._t !== v) { n._t = v; n.textContent = v; } };
export const setCls = (n, c, on) => { const m = (n._c ??= {}); on = !!on; if (m[c] !== on) { m[c] = on; n.classList.toggle(c, on); } };
export const setVar = (n, k, v) => { const m = (n._v ??= {}); if (m[k] !== v) { m[k] = v; n.style.setProperty(k, v); } };
/** 数值型 transform：先量化再比较，没变就不拼字符串 */
export const setScaleX = (n, v) => { v = Math.round(v * 500); if (n._x !== v) { n._x = v; n.style.transform = `scaleX(${v / 500})`; } };
export const setScaleY = (n, v) => { v = Math.round(v * 100); if (n._y !== v) { n._y = v; n.style.transform = `scaleY(${v / 100})`; } };

/** 0xRRGGBB 或 css 颜色 → css 颜色 */
export const css = (c, d = '#ffd21f') => (c === undefined || c === null ? d : typeof c === 'number' ? '#' + c.toString(16).padStart(6, '0') : c);

/** 一次性动画（可反复重启）。减弱动态效果时只保留淡入淡出 */
export const calm = matchMedia('(prefers-reduced-motion: reduce)');
export const anim = (n, frames, ms, o = {}) => {
  if (calm.matches && !o.fade) return null;
  return n.animate?.(frames, { duration: ms, easing: 'cubic-bezier(.2,1.5,.4,1)', ...o }) ?? null;
};
export const POP = [{ transform: 'scale(1.5)' }, { transform: 'scale(1)' }];
export const SHAKE = [0, -7, 6, -5, 4, -2, 0].map((x) => ({ transform: `translateX(${x}px) rotate(${x * 0.3}deg)` }));

/** 几只凑一只：一般三只，拿着如意棒是两只 */
export const few = (G) => (G.stats.fuse === 2 ? '两' : '三');

/** 秒 → 3:07 */
export const fmtTime = (s) => { s = Math.max(0, Math.floor(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
