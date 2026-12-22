// 统一输入：键鼠 / 手柄 / 触屏，输出 move(世界方向)、aim(角度或 null)、attack(按住)、pressed(边沿)。
import * as THREE from 'three';
import { angOf, clamp } from './util.js';

const KEYMAP = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  Space: 'dash', ShiftLeft: 'dash', ShiftRight: 'dash',
  KeyE: 'throw', KeyQ: 'ult', KeyR: 'ult', KeyJ: 'attack', KeyK: 'thrust', KeyL: 'dash', KeyU: 'ult', KeyI: 'throw',
  Escape: 'pause', KeyP: 'pause', KeyF: 'auto',
};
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
    this.mouse = { x: 0, y: 0, seen: false, down: false };
    this.mode = matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse';
    this.stick = { id: null, ox: 0, oy: 0, x: 0, y: 0 };
    this.touchAttack = false;
    this.held = { thrust: false, throw: false }; this.btn = { thrust: false, throw: false }; // 按住状态；btn 来自触屏按钮
    this.navDir = null; this.navT = 0; this.padOff = false;
    this.kbAim = false; this.mdx = 0; // 用 J/K/U 攻击时朝移动方向挥，鼠标动了再交还给光标
    this.taps = 0; // 任意"攻击"按下次数，终结斩用它来数连打
    this.bind();
  }

  /** 自动攻击：玩家没设置过时，触屏默认开启；改动即写入存档 */
  get auto() { return this.G.save.data.settings.auto ?? this.mode === 'touch'; }
  set auto(v) { this.G.save.data.settings.auto = v; this.G.save.write(); }

  bind() {
    addEventListener('keydown', (e) => {
      const k = KEYMAP[e.code];
      if (!k) return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.setMode(this.mode === 'pad' ? 'mouse' : this.mode);
      this.keys.add(k);
      this.edges.add(k);
      if (['KeyJ', 'KeyK', 'KeyL', 'KeyU', 'KeyI'].includes(e.code)) { this.kbAim = true; this.mdx = 0; }
      if (k === 'attack' || k === 'dash') this.taps++;
    });
    addEventListener('keyup', (e) => { const k = KEYMAP[e.code]; if (k) this.keys.delete(k); });
    addEventListener('blur', () => { this.reset(); this.G.bus.emit('hidden'); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) { this.reset(); this.G.bus.emit('hidden'); } });
    document.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return this.stickMove(e);
      if (this.kbAim && (this.mdx += Math.hypot(e.clientX - this.mouse.x, e.clientY - this.mouse.y)) > 6) this.kbAim = false;
      this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.seen = true;
      this.setMode('mouse');
      if (e.button >= 0) this.mouseBtn(e); // 已按着一个键时，其余键的按下和松开只会发 pointermove
    });
    this.el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') { this.setMode('touch'); return this.stickDown(e); }
      this.setMode('mouse'); this.kbAim = false;
      try { this.el.setPointerCapture(e.pointerId); } catch { /* 指针已失效 */ } // 拖出窗口松手也能收到
      this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.seen = true;
      if (e.button === 1) e.preventDefault();
      this.mouseBtn(e);
    });
    const up = (e) => {
      if (e.pointerType === 'touch') return this.stickUp(e);
      this.mouse.down = this.mouse.right = false; // 鼠标的 pointerup 只在所有键都松开时才发
    };
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  }

  /** 左键斩、右键串（都可按住）、中键万丈 */
  mouseBtn(e) {
    const on = e.buttons & [1, 4, 2][e.button];
    if (e.button === 0) this.mouse.down = !!on && e.target === this.el; else if (e.button === 2) this.mouse.right = !!on && e.target === this.el;
    if (!on || e.target !== this.el) return;
    if (e.button === 0) { this.taps++; this.edges.add('attack'); } else if (e.button === 2) this.edges.add('thrust'); else if (e.button === 1) this.edges.add('ult');
  }

  setMode(m) {
    if (this.mode === m) return;
    this.mode = m;
    this.G.bus.emit('inputmode', m);
  }

  // —— 触屏：左侧六成是浮动摇杆（按下处即原点）；右侧空白处点一下当作挥剑，按钮没点准也不会变成走路 ——
  stickDown(e) {
    this.taps++;
    if (this.stick.id !== null || e.clientX > innerWidth * 0.6) { this.edges.add('attack'); return; }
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
  hold(name, on) { if (name === 'attack') { this.touchAttack = on; if (on) this.taps++; } else { this.btn[name] = on; if (on) { this.edges.add(name); if (name === 'thrust') this.taps++; } } }

  pressed(name) { return this.edges.has(name); }
  /** 每个模拟帧结束后清空边沿 */
  flush() { this.edges.clear(); }
  reset() { this.keys.clear(); this.edges.clear(); this.mouse.down = this.mouse.right = this.btn.thrust = this.btn.throw = this.held.thrust = this.held.throw = false; this.touchAttack = false; this.stick.id = null; this.stick.x = this.stick.y = 0; this.G.bus.emit('stick', this.stick); }

  update() {
    let x = 0, z = 0;
    if (this.keys.has('left')) x -= 1;
    if (this.keys.has('right')) x += 1;
    if (this.keys.has('up')) z -= 1;
    if (this.keys.has('down')) z += 1;
    let aim = null;
    let attack = this.keys.has('attack') || this.mouse.down || this.touchAttack;
    let stab = this.keys.has('thrust') || !!this.mouse.right || this.btn.thrust, toss = this.keys.has('throw') || this.btn.throw;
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
