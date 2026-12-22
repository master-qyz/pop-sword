// 统一输入：键鼠 / 手柄 / 触屏，输出 move(世界方向)、aim(角度或 null)、attack(按住)、pressed(边沿)。
import * as THREE from 'three';
import { angOf, clamp } from './util.js';

const KEYMAP = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  Space: 'dash', ShiftLeft: 'dash', ShiftRight: 'dash',
  KeyE: 'thrust', KeyQ: 'ult', KeyR: 'ult', KeyJ: 'attack', KeyK: 'thrust', KeyL: 'dash', KeyU: 'ult',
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
    /** 自动攻击：触屏默认开启 */
    this.auto = this.mode === 'touch';
    this.taps = 0; // 任意"攻击"按下次数，终结斩用它来数连打
    this.bind();
  }

  bind() {
    addEventListener('keydown', (e) => {
      const k = KEYMAP[e.code];
      if (!k) return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.setMode(this.mode === 'pad' ? 'mouse' : this.mode);
      this.keys.add(k);
      this.edges.add(k);
      if (k === 'attack' || k === 'dash') this.taps++;
    });
    addEventListener('keyup', (e) => { const k = KEYMAP[e.code]; if (k) this.keys.delete(k); });
    addEventListener('blur', () => this.reset());
    document.addEventListener('visibilitychange', () => { if (document.hidden) { this.reset(); this.G.bus.emit('hidden'); } });
    this.el.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return this.stickMove(e);
      this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.seen = true;
      this.setMode('mouse');
    });
    this.el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') { this.setMode('touch'); return this.stickDown(e); }
      this.setMode('mouse');
      this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.seen = true;
      if (e.button === 0) { this.mouse.down = true; this.taps++; this.edges.add('attack'); }
      if (e.button === 2) this.edges.add('thrust');
      if (e.button === 1) { e.preventDefault(); this.edges.add('ult'); }
    });
    const up = (e) => {
      if (e.pointerType === 'touch') return this.stickUp(e);
      if (e.button === 0) this.mouse.down = false;
    };
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  }

  setMode(m) {
    if (this.mode === m) return;
    this.mode = m;
    if (m === 'touch') this.auto = true;
    this.G.bus.emit('inputmode', m);
  }

  // —— 触屏左侧浮动摇杆：画布上任意位置按下即为摇杆原点 ——
  stickDown(e) {
    this.taps++;
    if (this.stick.id !== null) return;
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
  hold(name, on) { if (name === 'attack') { this.touchAttack = on; if (on) this.taps++; } }

  pressed(name) { return this.edges.has(name); }
  /** 每个模拟帧结束后清空边沿 */
  flush() { this.edges.clear(); }
  reset() { this.keys.clear(); this.edges.clear(); this.mouse.down = false; this.touchAttack = false; this.stick.id = null; this.stick.x = this.stick.y = 0; this.G.bus.emit('stick', this.stick); }

  update() {
    let x = 0, z = 0;
    if (this.keys.has('left')) x -= 1;
    if (this.keys.has('right')) x += 1;
    if (this.keys.has('up')) z -= 1;
    if (this.keys.has('down')) z += 1;
    let aim = null;
    let attack = this.keys.has('attack') || this.mouse.down || this.touchAttack;
    if (this.stick.x || this.stick.y) { x = this.stick.x; z = this.stick.y; }

    const pad = [...(navigator.getGamepads?.() ?? [])].find(Boolean);
    if (pad) {
      const [lx, ly, rx, ry] = pad.axes;
      const dead = 0.22;
      if (Math.hypot(lx, ly) > dead) { x = lx; z = ly; this.setMode('pad'); }
      if (Math.hypot(rx || 0, ry || 0) > 0.35) { aim = angOf(rx, ry); this.setMode('pad'); }
      const b = (i) => pad.buttons[i]?.pressed;
      const prev = this.padPrev || {};
      const cur = { attack: b(7) || b(2), dash: b(0) || b(5), thrust: b(6) || b(1), ult: b(3) || b(4), pause: b(9) };
      for (const k in cur) if (cur[k] && !prev[k]) { this.edges.add(k); this.setMode('pad'); if (k === 'attack' || k === 'dash') this.taps++; }
      if (cur.attack) attack = true;
      this.padPrev = cur;
    }

    const l = Math.hypot(x, z);
    if (l > 1) { x /= l; z /= l; }
    this.move.x = x; this.move.z = z;

    if (this.mode === 'mouse' && this.mouse.seen) {
      const p = this.groundPoint(this.mouse.x, this.mouse.y);
      const h = this.G.hero;
      if (p && h) aim = angOf(p.x - h.x, p.z - h.z);
    }
    this.aim = aim;
    this.attack = attack;
  }

  groundPoint(px, py) {
    v2.set((px / innerWidth) * 2 - 1, -(py / innerHeight) * 2 + 1);
    ray.setFromCamera(v2, this.G.view.camera);
    return ray.ray.intersectPlane(plane, v3);
  }
}
export { clamp };
