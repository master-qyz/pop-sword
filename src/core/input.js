// 统一输入：键鼠 / 手柄 / 触屏，输出 move(世界方向)、aim(角度或 null)、attack(按住)、pressed(边沿)。
import * as THREE from 'three';
import { angOf, clamp } from './util.js';

/** 换不了的键 */
const FIXED = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  Escape: 'pause', KeyP: 'pause',
};
/** 每个动作的主键，玩家可以换（settings.keys）。串不用右键当主键：不少浏览器和插件把"按住右键拖"当成后退、关页面的手势，网页拦不住 */
const KEYS0 = { attack: 'Mouse0', thrust: 'KeyF', throw: 'KeyE', dash: 'Space', ult: 'KeyQ' };
/** 备用键：没被哪个动作占作主键时有效。Mouse2 另受 settings.rmb 管 */
const SPARE = { Mouse0: 'attack', Mouse2: 'thrust', Mouse1: 'ult', ShiftLeft: 'dash', ShiftRight: 'dash', KeyR: 'ult', KeyT: 'auto', KeyJ: 'attack', KeyK: 'thrust', KeyL: 'dash', KeyU: 'ult', KeyI: 'throw' };
const BLIND = new Set(['KeyJ', 'KeyK', 'KeyL', 'KeyU', 'KeyI']); // 右手也离开鼠标的打法：朝移动方向出招
const NAMES = { Mouse0: '左键', Mouse1: '中键', Mouse2: '右键', Mouse3: '侧键1', Mouse4: '侧键2', Space: '空格', ShiftLeft: 'Shift', ShiftRight: '右Shift', ControlLeft: 'Ctrl', AltLeft: 'Alt', Tab: 'Tab', CapsLock: 'Caps', Enter: '回车', Backquote: '~', Comma: '，', Period: '。', Slash: '/', Semicolon: '；', Quote: "'", BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=', Backslash: '\\' };
/** 键的叫法，印在按键提示上 */
const keyName = (code) => NAMES[code] ?? code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, '小键盘');
/** 手机和平板。iPad 默认自称是 Mac，接了键盘、触控板后主指针也报成精细的，得靠"能多点触控的 Mac"认出来：真 Mac 没有触摸屏 */
const tablet = () => { const n = navigator, many = n.maxTouchPoints > 1; return /iPad|iPhone|iPod|Android/i.test(n.userAgent) || (many && /Mac/i.test(n.platform || n.userAgent)); };
const ray = new THREE.Raycaster();
const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.9);
const v3 = new THREE.Vector3();
const v2 = new THREE.Vector2();

export class Input {
  constructor(G, el) {
    this.G = G;
    this.el = el;
    this.keys = new Set();
    this.edges = new Set();
    this.move = { x: 0, z: 0 };
    this.aim = null;
    this.attack = false;
    this.mouse = { x: 0, y: 0, seen: false }; this.mheld = new Map(); // 鼠标上正按着的键 → 动作
    this.right = { t: -1e9, drag: -1e9, x: 0, y: 0 }; // 右键最后一次有动静、最后一次按着拖的时刻，和按下的位置。guard.js 用来判断是不是手势惹的祸
    this.tablet = tablet(); this.fingerT = -1e9; // 手指最后一次碰屏的时刻
    this.mode = this.fit(this.tablet || matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse');
    this.stick = { id: null, ox: 0, oy: 0, x: 0, y: 0 };
    this.touchAttack = false; this.drag = { a: null, k: 0, t: 0 }; // 按住触屏按钮再拖：a 瞄准角，k 拖了多远 0..1，t 松手后还作数到几时
    this.held = { thrust: false, throw: false }; this.btn = { thrust: false, throw: false }; // 按住状态；btn 来自触屏按钮
    this.navDir = null; this.navT = 0; this.padOff = false;
    this.kbAim = false; this.mdx = 0; // 用 J/K/U 攻击时朝移动方向挥，鼠标动了再交还给光标
    this.taps = 0; // 任意"攻击"按下次数，终结斩用它来数连打
    this.remap(); this.bind();
  }

  // ———————————— 用什么操作 ————————————
  /** 设置里选定了触屏或键鼠，就不再自己判断（手柄照旧随时能接手） */
  fit(m) { const c = this.G.save.data.settings.ctrl; return m !== 'pad' && c !== 'auto' ? c : m; }
  get ctrl() { return this.G.save.data.settings.ctrl; }
  set ctrl(v) { this.G.save.data.settings.ctrl = v; this.G.save.write(); this.reset(); this.setMode(v === 'auto' && this.tablet ? 'touch' : this.mode); }
  /** 这一下算不算手指：平板上的笔也算；选定了触屏后，鼠标也当手指用 */
  finger(e) { const c = this.ctrl; return c === 'touch' || (c !== 'mouse' && (e.pointerType === 'touch' || (e.pointerType === 'pen' && this.tablet))); }

  // ———————————— 键位 ————————————
  get rmb() { return this.G.save.data.settings.rmb ?? true; }
  /** 按存档重排键位。存档里认不出或撞车的，退回默认 */
  remap() {
    const own = this.G.save.data.settings.keys ?? {}, k = this.bound = { ...KEYS0 }; for (const id in KEYS0) if (typeof own[id] === 'string' && !FIXED[own[id]]) k[id] = own[id];
    if (new Set(Object.values(k)).size < 5) Object.assign(k, KEYS0);
    this.map = { ...SPARE, ...FIXED }; if (!this.rmb) delete this.map.Mouse2; for (const id in k) this.map[k[id]] = id;
  }
  /** 给动作 id 换主键；这个键原来归别的动作，就两边对调。换不了返回 false */
  rebind(id, code) {
    if (FIXED[code] || /^(Meta|F\d|ContextMenu|Tab$|Control|Alt)/.test(code)) return false; const k = { ...this.bound }, was = k[id];
    for (const o in k) if (o !== id && k[o] === code) k[o] = was; k[id] = code; const s = this.G.save.data.settings; s.keys = k; if (code === 'Mouse2') s.rmb = true;
    this.G.save.write(); this.rekey(); return true;
  }
  rekey() { this.remap(); this.reset(); this.G.bus.emit('keys'); }
  resetKeys() { const s = this.G.save.data.settings; s.keys = null; this.G.save.write(); this.rekey(); }
  setRmb(on) { this.G.save.data.settings.rmb = on; this.G.save.write(); this.rekey(); }
  label(id) { return keyName(this.bound[id]); }

  /** 自动攻击：玩家没设置过时，触屏默认开启；改动即写入存档 */
  get auto() { return this.G.save.data.settings.auto ?? this.mode === 'touch'; }
  set auto(v) { this.G.save.data.settings.auto = v; this.G.save.write(); }

  bind() {
    // 手指碰到哪儿都算，菜单上的按钮也算，这样一开局摇杆和按钮就在
    addEventListener('pointerdown', (e) => { if (this.finger(e)) { this.fingerT = performance.now(); this.setMode('touch'); } }, { capture: true, passive: true });
    addEventListener('keydown', (e) => {
      const k = this.map[e.code];
      if (!k || this.listening || e.metaKey) return;
      if (/^(Space|Arrow|Quote|Slash|Backquote)/.test(e.code)) e.preventDefault(); // 滚动、浏览器的页内搜索
      if (e.repeat) { if (/^(up|down|left|right)$/.test(k)) this.keys.add(k); return; }
      this.setMode(this.mode === 'pad' ? 'mouse' : this.mode);
      this.keys.add(k);
      this.edges.add(k);
      if (BLIND.has(e.code)) { this.kbAim = true; this.mdx = 0; }
      if (k === 'attack' || k === 'dash') this.taps++;
    });
    addEventListener('keyup', (e) => { if (e.key === 'Meta') this.keys.clear(); const k = this.map[e.code]; if (k) this.keys.delete(k); });
    addEventListener('gamepaddisconnected', () => { if (this.mode === 'pad' && this.G.game.state === 'play') { this.G.game.pause(); this.G.ui.toast('手柄断开了', 4); } });
    addEventListener('blur', () => { this.reset(); this.G.bus.emit('hidden'); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) { this.reset(); this.G.bus.emit('hidden'); } });
    document.addEventListener('contextmenu', (e) => e.preventDefault());
    // 侧键是浏览器的后退、前进，中键会弹出滚动罗盘：都不要
    for (const t of ['mousedown', 'mouseup', 'auxclick']) addEventListener(t, (e) => { if (e.button === 1 || e.button > 2) e.preventDefault(); });
    addEventListener('pointermove', (e) => {
      if (this.finger(e)) return this.stickMove(e);
      if (this.mode === 'touch' && performance.now() - this.fingerT < 1000) return; // 有的浏览器在手指点过之后补发一个假的鼠标移动
      if (e.buttons & 2) { const r = this.right; r.t = performance.now(); if (Math.hypot(e.clientX - r.x, e.clientY - r.y) > 24) r.drag = r.t; }
      if (this.kbAim && (this.mdx += Math.hypot(e.clientX - this.mouse.x, e.clientY - this.mouse.y)) > 6) this.kbAim = false;
      this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.seen = true;
      this.setMode('mouse');
      if (e.button >= 0) this.mouseBtn(e); // 已按着一个键时，其余键的按下和松开只会发 pointermove
    });
    this.el.addEventListener('pointerdown', (e) => {
      if (this.finger(e)) return this.stickDown(e);
      this.setMode('mouse'); this.kbAim = false;
      try { this.el.setPointerCapture(e.pointerId); } catch { /* 指针已失效 */ } // 拖出窗口松手也能收到
      this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.seen = true;
      if (e.button === 1) e.preventDefault();
      this.mouseBtn(e);
    });
    const up = (e) => {
      if (e.pointerId === this.stick.id || this.finger(e)) return this.stickUp(e);
      if (e.button === 2) this.right.t = performance.now();
      this.mheld.clear(); // 鼠标的 pointerup 只在所有键都松开时才发
    };
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  }

  /** 鼠标上的某个键按下或松开。右键当备用键时只认"点一下"，不能按着连串：按着拖正是手势 */
  mouseBtn(e) {
    if (e.button === 2) Object.assign(this.right, { t: performance.now(), x: e.clientX, y: e.clientY });
    const k = this.map['Mouse' + e.button], on = !!(e.buttons & [1, 4, 2, 8, 16][e.button]) && e.target === this.el; if (on && (e.button === 0 || k === 'attack' || k === 'dash')) this.taps++; // 左键总算一下：键位对调过的人，终结斩喊的"狂点左键"照样管用
    if (!on || !k) { this.mheld.delete(e.button); return; }
    if (e.button !== 2 || this.bound[k] === 'Mouse2') this.mheld.set(e.button, k); this.edges.add(k);
  }
  mouseHas(k) { for (const v of this.mheld.values()) if (v === k) return true; return false; }

  setMode(m) {
    m = this.fit(m);
    if (this.mode === m) return;
    this.mode = m;
    this.G.bus.emit('inputmode', m);
  }

  // —— 触屏：左侧六成是浮动摇杆（按下处即原点）；右侧空白处点一下当作按了主键（自动挥剑开着时是串，否则是斩），没点准也不会变成走路 ——
  stickDown(e) {
    this.taps++;
    if (this.stick.id !== null || e.clientX > innerWidth * 0.6) { this.edges.add(this.auto ? 'thrust' : 'attack'); return; }
    Object.assign(this.stick, { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 });
    this.G.bus.emit('stick', this.stick);
  }
  stickMove(e) {
    if (e.pointerId !== this.stick.id) return;
    const dx = e.clientX - this.stick.ox, dy = e.clientY - this.stick.oy;
    const R = 56, l = Math.hypot(dx, dy) || 1, k = Math.min(1, l / R);
    this.stick.x = (dx / l) * k; this.stick.y = (dy / l) * k;
    if (l > R * 1.6) { // 摇杆底座跟手
      this.stick.ox = e.clientX - (dx / l) * R * 1.6;
      this.stick.oy = e.clientY - (dy / l) * R * 1.6;
    }
    this.G.bus.emit('stick', this.stick);
  }
  stickUp(e) {
    if (e.pointerId !== this.stick.id) return;
    this.stick.id = null; this.stick.x = this.stick.y = 0;
    this.G.bus.emit('stick', this.stick);
  }

  /** 触屏按钮由 UI 调用 */
  press(name) { this.edges.add(name); if (name === 'attack') this.taps++; }
  hold(name, on) { if (on) this.drag.a = null; if (name === 'attack') { this.touchAttack = on; if (on) this.taps++; } else { this.btn[name] = on; if (on) { this.edges.add(name); if (name === 'thrust') this.taps++; } } }

  /** 按住斩 / 串 / 甩的按钮再拖就是瞄准。松手后多留一会儿，甩是松手才劈下去的，这时方向不能丢。dx 传 null 表示松手 */
  steer(dx, dy) {
    const d = this.drag; if (dx === null) { d.t = this.G.time.real + 0.4; return; }
    const l = Math.hypot(dx, dy); if (l < 18) return; // 手指按下去总会蹭一点，不算拖
    d.a = angOf(dx, dy); d.k = Math.min(1, (l - 18) / 80); d.t = Infinity;
  }

  pressed(name) { return this.edges.has(name); }
  /** 每个模拟帧结束后清空边沿 */
  flush() { this.edges.clear(); }
  reset() { this.keys.clear(); this.edges.clear(); this.mheld.clear(); this.btn.thrust = this.btn.throw = this.held.thrust = this.held.throw = false; this.touchAttack = false; this.drag.a = null; this.stick.id = null; this.stick.x = this.stick.y = 0; this.G.bus.emit('stick', this.stick); }

  update() {
    let x = 0, z = 0;
    if (this.keys.has('left')) x -= 1;
    if (this.keys.has('right')) x += 1;
    if (this.keys.has('up')) z -= 1;
    if (this.keys.has('down')) z += 1;
    let aim = null;
    let attack = this.keys.has('attack') || this.mouseHas('attack') || this.touchAttack;
    let stab = this.keys.has('thrust') || this.mouseHas('thrust') || this.btn.thrust, toss = this.keys.has('throw') || this.mouseHas('throw') || this.btn.throw;
    if (this.stick.x || this.stick.y) { x = this.stick.x; z = this.stick.y; }

    const pad = this.gamepad();
    if (pad) {
      const [lx = 0, ly = 0, rx, ry] = pad.axes;
      const dead = 0.22;
      if (Math.hypot(lx, ly) > dead) { x = lx; z = ly; this.setMode('pad'); }
      if (Math.hypot(rx || 0, ry || 0) > 0.35) { aim = angOf(rx, ry); this.setMode('pad'); }
      const b = (i) => pad.buttons[i]?.pressed;
      const prev = this.padPrev || {};
      const cur = { attack: b(7) || b(2), dash: b(0) || b(5), thrust: b(6), throw: b(1), ult: b(3) || b(4), pause: b(9) };
      for (const k in cur) if (cur[k] && !prev[k]) { this.edges.add(k); this.setMode('pad'); if (k === 'attack' || k === 'dash') this.taps++; }
      if (cur.attack) attack = true; if (cur.thrust) stab = true; if (cur.throw) toss = true;
      this.padPrev = cur;
      this.padNav(lx, ly, b, prev, cur);
    }

    const l = Math.hypot(x, z);
    if (l > 1) { x /= l; z /= l; }
    this.move.x = x; this.move.z = z;

    if (this.mode === 'mouse' && this.mouse.seen && !this.kbAim) {
      const p = this.groundPoint(this.mouse.x, this.mouse.y);
      const h = this.G.hero;
      if (p && h) aim = angOf(p.x - h.x, p.z - h.z);
    }
    if (this.mode === 'touch' && this.drag.a !== null) { if (this.G.time.real > this.drag.t) this.drag.a = null; else aim = this.drag.a; }
    this.aim = aim;
    this.attack = attack; this.held.thrust = stab; this.held.throw = toss;
  }

  /** 沙盒 iframe 可能禁用手柄接口并抛错，抛过一次就不再读 */
  gamepad() {
    if (this.padOff || !navigator.getGamepads) return null;
    try { for (const p of navigator.getGamepads()) if (p?.connected) return p; } catch { this.padOff = true; }
    return null;
  }
  /** 手柄操作菜单：总线事件 'nav'，值为 left/right/up/down/ok/back/alt；方向按住会连发 */
  padNav(lx, ly, b, prev, cur) {
    const d = b(14) || lx < -0.6 ? 'left' : b(15) || lx > 0.6 ? 'right' : b(12) || ly < -0.6 ? 'up' : b(13) || ly > 0.6 ? 'down' : null;
    const now = this.G.time.real;
    if (d && (d !== this.navDir || now > this.navT)) { this.navT = now + (d !== this.navDir ? 0.4 : 0.14); this.G.bus.emit('nav', d); }
    this.navDir = d;
    const p = prev.nav ?? {}, n = cur.nav = { ok: b(0), back: b(1), alt: b(3) };
    for (const k in n) if (n[k] && !p[k]) { this.setMode('pad'); this.G.bus.emit('nav', k); }
  }

  groundPoint(px, py) {
    v2.set((px / innerWidth) * 2 - 1, -(py / innerHeight) * 2 + 1);
    ray.setFromCamera(v2, this.G.view.camera);
    return ray.ray.intersectPlane(plane, v3);
  }
}
export { clamp };
