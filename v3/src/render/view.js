// 渲染器、灯光、相机支架（跟随 / 拉远 / 震动 / 演出覆盖）。
import * as THREE from 'three';
import { shared } from './toon.js';
import { lod } from './batch.js';
import { clamp, damp, smooth } from '../core/util.js';

const PITCH = 0.98;           // 打的时候的俯角（弧度，约 56°）
const SIDE = [[1, 0, 0.97], [-1, 0, 0.97], [0, 1, 1], [0, -1, 1], [1, -1, 1.35], [-1, -1, 1.35]]; // 画面右、左、上、下四条边，加上底下两个角（摇杆、闪）

export class View {
  constructor(G, canvas) {
    this.G = G;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.NoToneMapping;
    r.localClippingEnabled = true; // Boss 切半用
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0xffffff, 60, 200);
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.5, 900);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x88aa66, 1.5);
    this.sun = new THREE.DirectionalLight(0xfff2d8, 2.4);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.04;
    this.sunDir = new THREE.Vector3(-0.45, 1, 0.35).normalize();
    this.scene.add(this.hemi, this.sun, this.sun.target); this.hemi.layers.enable(1); this.sun.layers.enable(1);

    this.focus = new THREE.Vector3(); this.pull = { x: 0, z: 0 };
    this.dist = 24;
    this.zoom = 1;            // 额外缩放（演出 / 冲击）
    this.pitch = PITCH;
    this.yaw = 0;
    this.trauma = 0;
    this.kick = new THREE.Vector3();
    this.punch = 0;
    this.override = null;     // { x,y,z, dist, pitch, yaw, k } 演出镜头
    this.lens = { x: 0, z: 0, d: 24 }; // 打的时候镜头对着离主角多远的地方、镜头多远，edge() 用
    this.fogK = [1.35, 3.4];
    this.quality = 1;
    this.top = 1; this.prev = 0; this.resetAdapt(); // 自适应画质的统计窗
    addEventListener('resize', () => this.resize());
    this.resize();
  }

  resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2) * this.quality;
    this.dpr = dpr;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    shared.uView.value.set(innerWidth * dpr, innerHeight * dpr);
  }

  /** 屏幕震动，amount 0..1。小震动只能累积到 0.34，后期砍一地东西也不会晃个不停 */
  shake(a) {
    const k = this.G.save?.data.settings.shake ?? 1;
    if (a < 0.2) { if (this.trauma < 0.34 * k) this.trauma = Math.min(0.34 * k, this.trauma + a * k); return; }
    this.trauma = clamp(this.trauma + a * k, 0, 1);
  }
  /** 方向性镜头推挤 */
  push(ang, amt) { this.kick.x += Math.sin(ang) * amt; this.kick.z += Math.cos(ang) * amt; }
  /** 瞬间拉近再弹回 */
  zoomPunch(a) { this.punch = Math.max(this.punch, a); }

  /** 主题光照：stage.look = { sky, fog:[近倍数,远倍数], sun, sunI, hemiSky, hemiGround, hemiI, sunDir } */
  setLook(l) {
    this.scene.background = new THREE.Color(l.sky);
    this.scene.fog.color.set(l.sky);
    this.fogK = l.fog ?? [1.35, 3.4]; // 相对相机距离的倍数
    this.sun.color.set(l.sun ?? 0xfff2d8); this.sun.intensity = l.sunI ?? 2.4;
    this.hemi.color.set(l.hemiSky ?? 0xffffff); this.hemi.groundColor.set(l.hemiGround ?? 0x88aa66); this.hemi.intensity = l.hemiI ?? 1.5;
    if (l.sunDir) this.sunDir.set(...l.sunDir).normalize();
  }

  update(dt) {
    const { hero, sword } = this.G;
    const def = this.G.stage?.def, cam0 = def?.cam ?? 28, wide = def?.len?.[1] ?? 6, len = Math.min(sword.shown, wide * 1.4);
    // 竖屏时按宽度补偿
    const aspectK = clamp(1.25 / this.camera.aspect, 1, 1.75);
    const o = this.override;
    // 镜头多远按这一站定死，不跟着剑长缩放：剑长了，看着就是更长
    let tx = hero.x, tz = hero.z, ty = 0.8, td = cam0 * aspectK, tp = PITCH, tyaw = 0, k = 5;
    if (!o) {
      const look = Math.min(3 + len * 0.22, 9);
      tz += wide * 0.12; // 画面中心往下挪一点，朝下砍时剑尖不压在底部界面后面
      const tan = Math.tan(this.camera.fov * Math.PI / 360), small = Math.min(1, Math.min(innerWidth, innerHeight) / 820);
      if (this.camera.aspect < 1) td = Math.min(Math.max(td, (wide * 1.15 + 2) / (tan * this.camera.aspect)), 0.52 * (def?.heroK ?? 1) * innerHeight / (tan * 41 * small)); // 竖屏按左右宽度补；但主角不能小过四十像素（手机按屏幕比例折算），宁可剑尖略出画面
      else if (small < 0.6) td *= 0.88; // 手机横屏，两边空得很，凑近一点
      if (sword.finale) td = Math.max(td, sword.shown * 2.6);
      if (this.G.input.mode === 'mouse' && hero.aimAng !== undefined && this.G.input.attack) { tx += Math.sin(hero.aimAng) * look * 0.3; tz += Math.cos(hero.aimAng) * look * 0.3; }
      tx += hero.vx * 0.16; tz += hero.vz * 0.16;
      // Boss 战往 Boss 那边让一让；它在上方时多让些，不然脑袋顶在血条后面。慢慢跟，它一冲镜头别跟着甩
      const b = this.G.director.boss, on = b?.alive && !b.dying, bx = on ? b.x - hero.x : 0, bz = on ? b.z - hero.z : 0, q = Math.min(1, td * 0.42 / (Math.hypot(bx, bz) || 1));
      this.pull.x = damp(this.pull.x, bx * q * 0.24, 2, dt); this.pull.z = damp(this.pull.z, bz * q * (bz < 0 ? 0.45 : 0.18), 2, dt); tx += this.pull.x; tz += this.pull.z; if (!sword.finale) { const L = this.lens; L.x = this.pull.x; L.z = wide * 0.12 + this.pull.z; L.d = td; }
    } else {
      tx = o.x ?? tx; ty = o.y ?? ty; tz = o.z ?? tz; td = o.dist ?? td; tp = o.pitch ?? tp; tyaw = o.yaw ?? 0; k = o.k ?? 5;
    }
    this.focus.x = damp(this.focus.x, tx, k, dt);
    this.focus.y = damp(this.focus.y, ty, k, dt);
    this.focus.z = damp(this.focus.z, tz, k, dt);
    this.dist = damp(this.dist, td, o ? k : 2.6, dt);
    this.pitch = damp(this.pitch, tp, k, dt);
    this.yaw = damp(this.yaw, tyaw, k, dt);
    this.kick.multiplyScalar(Math.exp(-9 * dt));
    this.punch *= Math.exp(-7 * dt);
    this.trauma = Math.max(0, this.trauma - dt * 1.7);

    const t = this.G.time.real;
    const sh = this.trauma * this.trauma * this.dist * 0.035;
    const nx = Math.sin(t * 71.3) + Math.sin(t * 37.7 + 1.3), ny = Math.sin(t * 63.1 + 4) + Math.sin(t * 43.9), nr = Math.sin(t * 55.7 + 2);
    const d = this.dist * (1 - this.punch), c = Math.cos(this.pitch), s = Math.sin(this.pitch);
    const cam = this.camera, f = this.focus;
    const kx = this.kick.x + nx * sh * 0.5, kz = this.kick.z + ny * sh * 0.5;
    cam.position.set(f.x + Math.sin(this.yaw) * c * d + kx, f.y + s * d, f.z + Math.cos(this.yaw) * c * d + kz);
    cam.lookAt(f.x + kx, f.y, f.z + kz);
    cam.rotateZ(nr * this.trauma * this.trauma * 0.025);

    this.scene.fog.near = Math.max(this.dist * this.fogK[0], 45);
    this.scene.fog.far = Math.max(this.dist * this.fogK[1], 150);
    // 描边随视距变细，保证远景干净
    shared.uOutPx.value = clamp(62 / this.dist, 0.9, 2.6) * this.dpr;
    // 阴影相机跟随，范围随视野放大
    const half = Math.min(this.dist * 0.95, 95);
    const sc = this.sun.shadow.camera;
    if (Math.abs(sc.right - half) > half * 0.06) {
      sc.left = sc.bottom = -half; sc.right = sc.top = half; sc.near = 1; sc.far = 320; sc.updateProjectionMatrix();
    }
    const texel = (sc.right * 2) / this.sun.shadow.mapSize.x;
    const sx = Math.round(f.x / texel) * texel, sz = Math.round(f.z / texel) * texel;
    this.sun.target.position.set(sx, 0, sz);
    this.sun.position.set(sx + this.sunDir.x * 140, this.sunDir.y * 140, sz + this.sunDir.z * 140);
    shared.uTime.value = this.G.time.now;
  }

  /**
   * 自适应画质：帧率低就逐档降到底；刚降到底时评判一次，没好转（多半是系统锁帧或瓶颈不在像素）就退回起点，除非以后又慢了两成。
   * raw 为未夹紧的真实帧间隔。孤零零一帧超长是切后台或载入，不算；连着长才是真慢。
   */
  adapt(raw) {
    const lone = raw > 0.25 && this.prev <= 0.25; this.prev = raw;
    if (lone || raw > 2 || this.G.save.data.settings.quality !== 'auto' || !['play', 'pick', 'finisher'].includes(this.G.game.state)) return;
    this.win += raw; this.n++; if (this.win < 2.5) return;
    const fps = this.n / this.win; this.win = this.n = 0;
    if (fps >= (this.floor || 46)) {
      this.base = 0; if (this.trial) this.trial--;
      if (this.quality < this.top && this.fails < 2 && fps >= 54) { if (++this.good >= 4) { this.good = 0; this.trial = 2; this.setQuality(Math.min(this.top, this.quality + 0.15)); } } else this.good = 0;
      return;
    }
    this.good = 0; if (this.trial) { this.trial = 0; this.fails++; }
    if (this.quality > 0.56) { if (!this.base) { this.base = fps; this.q0 = this.quality; } this.setQuality(Math.max(0.55, this.quality - 0.15)); }
    else if (this.base) { if (fps < this.base * 1.15) { this.setQuality(this.q0); this.floor = this.base * 0.8; } this.base = 0; }
  }
  /** 重新选画质时清掉自适应的判断 */
  resetAdapt() { this.win = this.n = this.base = this.floor = this.good = this.trial = this.fails = 0; }
  setQuality(q) {
    this.quality = q; lod.low = q <= 0.71; lod.q = q;
    const size = q > 0.9 ? 2048 : q > 0.6 ? 1024 : 512;
    if (this.sun.shadow.mapSize.x !== size) { this.sun.shadow.mapSize.set(size, size); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; }
    this.resize();
  }

  /**
   * 主角朝 a 这个方向，走多远就出了画面看得清的那块（扣掉底下的剑栏、顶上的小点、两个角上的摇杆和闪）。
   * 刷怪、远程怪站位都拿它封顶：剑比屏幕长的时候，怪就该在剑里面，不能蹲在画面外
   */
  edge(a) {
    const L = this.lens, u = this.G.ui?.u ?? 16, asp = this.camera.aspect, ky = Math.tan(this.camera.fov * Math.PI / 360), kx = ky * asp, s = Math.sin(a), c = Math.cos(a), sp = Math.sin(PITCH), cp = Math.cos(PITCH), low = 1 - 10.4 * u / innerHeight, top = 1 - (asp < 1 ? 12.4 : 6.4) * u / innerHeight;
    const x0 = -L.x / kx, x1 = s / kx, y0 = (L.z * sp - 0.8 * cp) / ky, y1 = -c * sp / ky, d0 = L.d + 0.8 * sp + L.z * cp, d1 = -c * cp; let t = 60; // 屏幕上的横、竖和离镜头多远，都是走出去的米数的一次式
    for (let i = 0; i < 6; i++) { const m = SIDE[i], k = i === 2 ? top : i === 3 ? low : m[2], v = m[0] * x1 + m[1] * y1 - k * d1; if (v > 1e-6) t = Math.min(t, (k * d0 - m[0] * x0 - m[1] * y0) / v); }
    return Math.max(2, t);
  }

  /** 世界坐标 → 屏幕 CSS 像素 */
  toScreen(x, y, z, out = {}) {
    V.set(x, y, z).project(this.camera);
    out.x = (V.x * 0.5 + 0.5) * innerWidth; out.y = (-V.y * 0.5 + 0.5) * innerHeight; out.behind = V.z > 1;
    return out;
  }
  /** 停住时：先照常画，盖一层暗色，再把怪、剑、勇者这一层（layer 1）亮着画一遍 */
  render() {
    const r = this.renderer, c = this.camera, k = this.G.pick?.dim ?? 0; r.render(this.scene, c); if (k < 0.01) return;
    if (!this.veil) { this.veil = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { uK: { value: 0 } }, vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'uniform float uK;void main(){gl_FragColor=vec4(.075,.05,.2,uK);}', transparent: true, depthTest: false, depthWrite: false })); this.veil.frustumCulled = false; this.veilScene = new THREE.Scene(); this.veilScene.add(this.veil); }
    const bg = this.scene.background, mask = c.layers.mask; this.veil.material.uniforms.uK.value = 0.66 * k; r.autoClear = false; r.shadowMap.autoUpdate = false; r.render(this.veilScene, c); r.clearDepth(); this.scene.background = null; c.layers.set(1); r.render(this.scene, c);
    c.layers.mask = mask; this.scene.background = bg; r.autoClear = true; r.shadowMap.autoUpdate = true;
  }
}
const V = new THREE.Vector3();
export { smooth };
