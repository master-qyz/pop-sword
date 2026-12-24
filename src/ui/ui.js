// UI 总入口：面板路由、菜单导航（鼠标 / 键盘 / 手柄 / 触屏）、计时器，并把 HUD、演出层、教程、屏外指示串起来。
// 对外接口见 docs/DESIGN.md「UI 接口」。
import { BOSSES } from '../content/bosses/index.js';
import { clamp } from '../core/util.js';
import { icon } from './icons.js';
import { h, setCls, esc } from './dom.js';
import { Hud } from './hud.js';
import { Marks } from './marks.js';
import { Show } from './show.js';
import { Tutorial } from './tutorial.js';
import { Cursor } from './cursor.js';
import { PickView } from './pickview.js';

const T = (ui, el, name, fn) => { el.append(h(`<h1 class="k">${name}</h1>`), ui.btn('走', fn, { first: true, cls: 'big yel' })); return {}; };
const PANELS = { title: (ui, el) => T(ui, el, '越斩越长', () => ui.begin()), pause: (ui, el) => T(ui, el, '暂停', () => ui.G.game.resume()), ferry: (ui, el, d) => T(ui, el, '渡口', () => ui.G.game.land(d.isles.findIndex((q) => q.ok))), dead: (ui, el) => T(ui, el, '再来', () => ui.begin()), result: (ui, el) => T(ui, el, '通关', () => ui.begin()) };
const MENU_KEYS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', KeyA: 'left', KeyD: 'right', KeyW: 'up', KeyS: 'down', Enter: 'ok', NumpadEnter: 'ok', Space: 'ok', Escape: 'back', Backspace: 'back', KeyR: 'alt' };

export class UI {
  constructor(G) {
    this.G = G; this.root = document.getElementById('ui');
    this.tasks = []; this.stack = []; this.cur = null; this.view = null; this.hudOn = false;
    this.hudView = new Hud(this); this.pickView = new PickView(this); this.showView = new Show(this); this.tut = new Tutorial(this); this.marks = new Marks(this);
    this.panelBox = h('<div class="panels"></div>'); this.root.insertBefore(this.panelBox, this.showView.el.nextSibling);
    this.root.append(this.showView.r.wipe, this.showView.r.flash, this.showView.r.toast); // 转场、闪白、提示条盖在面板之上
    this.cursor = new Cursor(this);
    this.layout(); addEventListener('resize', () => this.layout());
    addEventListener('keydown', (e) => this.onKey(e));
    addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch') setCls(this.root, 'kbd', false); }, { passive: true });
    addEventListener('pointerdown', (e) => { setCls(this.root, 'kbd', false); this.view?.poke?.(e); }, { passive: true });
    G.bus.on('nav', (d) => { setCls(this.root, 'kbd', true); this.nav(d); });
    G.bus.on('full', () => { for (const b of this.root.querySelectorAll('.fsb')) b._draw?.(); });
    G.bus.on('inputmode', (m) => this.setMode(m)); this.setMode(G.input.mode);
    this.applyQuality();
  }

  // ———————————— 布局 ————————————
  /** 全部尺寸用 rem：随窗口缩放，手机上不至于过小 */
  layout() {
    const w = innerWidth, hh = innerHeight, p = this.portrait = hh > w * 1.05 || (w < 640 && hh > w * 0.85);
    const u = this.u = p ? clamp(Math.min(w / 27, hh / 46), 12, 24) : clamp(Math.min(w / 80, hh / 45), 11.5, 30);
    document.documentElement.style.fontSize = `${u.toFixed(2)}px`;
    setCls(this.root, 'port', p); setCls(this.root, 'short', !p && hh < 480); setCls(this.root, 'narrow', !p && w / hh < 1.5);
    this.view?.layout?.();
  }
  setMode(m) { for (const k of ['mouse', 'pad', 'touch']) setCls(this.root, 'm-' + k, k === m); if (m === 'pad') setCls(this.root, 'kbd', true); }
  applyQuality() { const q = this.G.save.data.settings.quality, v = this.G.view; v.resetAdapt(); v.setQuality(v.top = q === 'low' ? 0.6 : q === 'auto' && matchMedia('(pointer: coarse)').matches ? 0.85 : 1); }

  // ———————————— 对外接口 ————————————
  show(name, data) {
    this.stack.length = 0;
    if (name === 'result' && this.G.save.data.totals.wins === 1) name = 'ending'; // 头一次通关：先看结局
    this.open(name, data);
  }
  hud(on) { this.hudOn = on; setCls(this.hudView.el, 'off', !on); }
  toast(t, life) { this.showView.toast(t, life); }
  banner(o) { this.showView.banner(o); }
  cine(on) { this.showView.cine(on); }
  flash(c, s) { this.showView.flash(c, s); }
  mash(on, len, p) { this.showView.mash(on, len, p); }
  drawOverlay(cx) { this.cursor.drawAim(cx); this.marks.draw(cx); }
  update(real) {
    for (let i = this.tasks.length - 1; i >= 0; i--) { const t = this.tasks[i]; if (t && (t.t -= real) <= 0) { this.tasks.splice(this.tasks.indexOf(t), 1); t.fn(); } }
    if (this.hudOn) { this.hudView.update(real); this.pickView.update(real); }
    this.cursor.update(real);
    this.showView.update(real); this.tut.update(real); this.view?.update?.(real);
  }

  // ———————————— 面板路由 ————————————
  open(name, data) {
    this.view?.leave?.(); this.view = null; this.focus = null;
    this.tasks = this.tasks.filter((t) => t.keep); // 面板自己的计时器随面板作废
    this.panelBox.textContent = ''; this.cur = name; this.curData = data;
    setCls(this.root, 'paneled', !!name); this.root.dataset.panel = name ?? '';
    if (!name) return;
    const el = h(`<div class="panel p-${name}"></div>`); this.panelBox.append(el);
    this.view = PANELS[name](this, el, data) ?? {}; this.view.el = el;
    const f = el.querySelector('[data-first]'); if (f) this.setFocus(f);
  }
  /** 打开子面板；back() 返回上一层 */
  go(name, data) { this.stack.push([this.cur, this.curData]); this.open(name, data); }
  back() { const p = this.stack.pop(); if (p) this.open(p[0], { ...p[1], again: true }); }
  /** 延时执行（真实时间）。keep=true 时切面板也不作废 */
  after(sec, fn, keep = false) { this.tasks.push({ t: sec, fn, keep }); }
  /** 斜切转场后执行，用来遮住场景加载 */
  wipe(fn) { this.showView.wipe(fn); }
  begin(o) { this.G.full.again(); this.G.audio.play('thrust', { len: 9 }); this.wipe(() => this.G.game.begin(o)); }
  bossInfo(b) { const o = BOSSES[b?.id] ?? b?.o ?? {}; return { name: b?.name ?? o.name ?? 'Boss', title: o.title ?? b?.o?.title ?? '' }; }

  // ———————————— 按钮与导航 ————————————
  /** 斜切按钮。o: { cls, icon, sub, first, attr } */
  btn(label, fn, o = {}) {
    const b = h(`<button class="btn ${o.cls ?? ''}" data-n tabindex="-1" ${o.first ? 'data-first' : ''}>${o.icon ? icon(o.icon) : ''}<span>${esc(label)}</span>${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</button>`);
    return this.tap(b, fn);
  }
  /** 给任意节点挂点击：统一音效与防连点。左手还按着摇杆时，右手点按钮是副触点，浏览器不给它发 click，所以自己认 pointerup */
  tap(n, fn, sfx = 'click') {
    let px = 0, py = 0, tp = -1e9;
    const go = () => { if (this.showView.wiping || n.disabled) return; if (sfx) this.G.audio.play(sfx); fn(n); };
    n.addEventListener('pointerdown', (e) => { px = e.clientX; py = e.clientY; });
    n.addEventListener('pointerup', (e) => { if (e.pointerType === 'touch' && !e.isPrimary && Math.hypot(e.clientX - px, e.clientY - py) < 18) { tp = e.timeStamp; go(); } });
    n.addEventListener('click', (e) => { if (e.timeStamp - tp > 500) go(); });
    return n;
  }
  /** 全屏开关。从桌面图标打开的本来就是全屏，返回 null */
  fullBtn(cls = '') {
    const F = this.G.full; if (F.app) return null; const b = this.btn('', () => F.toggle(), { cls: 'fsb blu ' + cls });
    b._draw = () => { b.innerHTML = `${icon(F.on ? 'shrink' : 'full')}<span>${F.on ? '退出全屏' : '全屏'}</span>`; }; b._draw(); return b;
  }
  backBtn(fn = () => this.back()) { return this.btn('返回', fn, { cls: 'back', icon: 'back' }); }
  /** 需要点两次确认的按钮（沙盒里没有 confirm） */
  sure(label, ask, fn, o = {}) {
    let armed = false, at = 0; const b = this.btn(label, () => {
      const s = b.querySelector('span');
      if (armed && performance.now() - at < 400) return; // 手快连点两下不算确认
      if (!armed) { armed = true; at = performance.now(); s.textContent = ask; setCls(b, 'armed', true); this.after(3, () => { armed = false; s.textContent = label; setCls(b, 'armed', false); }); } else fn();
    }, o); return b;
  }

  setFocus(n) { if (this.focus === n) return; if (this.focus) this.focus.classList.remove('on'); this.focus = n; n?.classList.add('on'); n?.focus?.({ preventScroll: true }); if (n && this.root.classList.contains('kbd')) n.scrollIntoView?.({ block: 'nearest' }); }
  /** 方向导航：在可选项里找该方向上最近的一个 */
  nav(d) {
    const el = this.view?.el; if (!el || this.showView.wiping) return;
    if (this.view.nav?.(d)) return;
    if (d === 'ok') { const f = this.focus; if (f?.isConnected && !f.disabled) f.click(); return; }
    if (d === 'back') { const b = el.querySelector('.btn.back'); if (b) b.click(); return; }
    if (d === 'alt') return;
    if (this.focus?._adj && (d === 'left' || d === 'right')) return this.focus._adj(d === 'left' ? -1 : 1);
    const L = [...el.querySelectorAll('[data-n]')].filter((n) => !n.disabled && n.offsetParent);
    if (!L.length) return;
    if (!this.focus?.isConnected) return this.setFocus(L[0]);
    const a = this.focus.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2, hor = d === 'left' || d === 'right', sg = d === 'right' || d === 'down' ? 1 : -1;
    let best = null, bs = 1e9;
    for (const n of L) {
      if (n === this.focus) continue;
      const b = n.getBoundingClientRect(), dx = b.left + b.width / 2 - ax, dy = b.top + b.height / 2 - ay, main = (hor ? dx : dy) * sg, side = Math.abs(hor ? dy : dx);
      const gap = hor ? Math.max(0, Math.abs(dy) - (a.height + b.height) / 2) : Math.max(0, Math.abs(dx) - (a.width + b.width) / 2);
      if (main < Math.max(6, hor ? side * 0.2 : (a.height + b.height) * 0.12)) continue; // 左右键不选几乎在正上方、正下方的；上下键不选同一排的
      const s = main + side * 0.35 + gap * 3; if (s < bs) { bs = s; best = n; }
    }
    if (best) this.setFocus(best);
  }
  onKey(e) {
    if (!this.cur || e.metaKey || e.ctrlKey || e.altKey) return;
    if (this.view?.key?.(e)) { e.preventDefault(); return; }
    let d = MENU_KEYS[e.code]; if (!d) return;
    if (e.code === 'Space' && this.view?.noSpace) return; // 刚倒下时空格多半是在按闪避，不当确认
    e.preventDefault(); setCls(this.root, 'kbd', true);
    if (e.repeat && (d === 'ok' || d === 'back')) return;
    if (d === 'back') this.G.input.edges.delete('pause'); // 由面板自己决定返回到哪
    this.nav(d);
  }
}
