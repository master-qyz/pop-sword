// 火舌。真正落在地上的是剑尖走过的折线。碰撞、合圈、画火都用这条线，转身时也不会断。
import * as THREE from 'three';
import { clamp, damp, rand, wrapAng, ease } from '../../engine/util.js';
import { gfxUniforms } from '../../engine/light.js';
import { SH } from '../../engine/fx.js';
import { Head, put } from './base.js';
const { sin, cos, hypot, atan2, PI, abs, max, min, ceil, sqrt } = Math, TAU = PI * 2;
const SUN = [0xff9524, 0xffca32, 0xfff095], MOUTH = new THREE.Color(0.16, 0.037, 0.1), GAP = 1.75, WALL = 5.1;

// 怪的脚也有宽度。贴边的算进去，凹进去的缺口不算。
function inside(L, i, x, z, r) {
  let in_ = false, p = L[L.length - 1];
  for (; i < L.length; i++) {
    const q = L[i], u = q.x - p.x, v = q.z - p.z, dx = x - p.x, dz = z - p.z;
    const k = clamp((dx * u + dz * v) / (u * u + v * v || 1), 0, 1);
    if ((dx - k * u) ** 2 + (dz - k * v) ** 2 <= r * r) return true;
    if ((p.z > z) !== (q.z > z) && dx < u * dz / v) in_ = !in_;
    p = q;
  }
  return in_;
}
export class Fire extends Head {
  static tag = '烧'; static say = '按住拖火，绕怪一圈，再一刺全串上';
  reset() {
    super.reset(); this.lines ??= []; this.fills ??= []; this.fields ??= []; this.wasN = this.H.pax ? this.n : 0; this.oil = 2.6 + this.wasN * 0.15; this.rest = this.wind = this.sound = this.check = 0; this.dry = this.on = false; this.line = null;
  }
  get tank() { return 2.6 + this.n * 0.15; }
  get cd() { return clamp(1 - this.oil / this.tank, 0, 1); }
  get dim() { return this.dry || !this.on && this.oil < 0.18; }
  stop() { if (!this.on) return; this.H.B.tilt = 0; this.on = false; this.line = null; this.wind = 0; }
  quit(why) { this.stop(); this.rest = 0.21; if (why === 'hit' && this.G.game.mode?.keepFire) return; this.clearLines(); }
  lost() { this.stop(); }
  clearLines() { this.stop(); this.lines.length = this.fills.length = 0; }
  clear() { this.clearLines(); this.fields.length = 0; this.wall = null; if (this.paint) this.paint.mesh.visible = false; }
  dispose() { this.clear(); this.paint?.dispose(); this.paint = null; }
  /** 斩中一下就能看见油往回跳。大群里一刀能再续半圈。 */
  feed() { this.oil = min(this.tank, this.oil + 0.29); }
  step(dt, inp) {
    const { G, H } = this, B = H.B, move = hypot(inp.x, inp.z) > 0.16;
    if (!inp.skill) this.dry = false;
    if (!inp.skill || this.dim || this.rest > 0 || H.ubuf > 0 || H.buf > 0 && H.cd <= 0 || G.game.quiet) { this.stop(); return false; }
    // 右手指哪儿就画哪儿。只推摇杆时拖在背后，停步保持原角度，免得摇杆归零甩出半圈。
    let a = inp.skA ?? inp.aim ?? (move ? atan2(-inp.x, -inp.z) : null);
    if (!this.on) {
      if (a == null) { const c = H.crowd(); a = c ? atan2(c.x - H.x, c.z - H.z) : B.a; }
      this.on = true; this.wind = 0; this.sq = 0.62; this.sound = 0; this.turn = a;
      H.sw = G.play.swing = null; H.cool = 0; G.audio.play('blip', { n: 3, vol: 0.5 });
    }
    this.wind += dt; this.oil = max(0, this.oil - dt);
    H.vx = damp(H.vx, inp.x * 9.2, 21, dt); H.vz = damp(H.vz, inp.z * 9.2, 21, dt);
    H.x += H.vx * dt; H.z += H.vz * dt; G.world.clamp(H, 0.42); G.game.mode.push(H, 1.9);
    H.a += wrapAng((move ? atan2(inp.x, inp.z) : a ?? B.a) - H.a) * min(1, dt * 16);
    if (a != null) this.turn += clamp(wrapAng(a - this.turn), -dt * 12, dt * 12);
    const k = min(1, this.wind / 0.06);
    B.a += wrapAng(this.turn - B.a) * (k < 1 ? k : this.line ? 1 - Math.exp(-24 * dt) : 1);
    B.tilt = k * 0.48 / H.len;
    if (k === 1 && (this.sound -= dt) <= 0) { if (this.wind < 0.12) G.audio.play('voice', { k: 'fire', do: 'use' }); G.audio.play('burn', { vol: 0.65 }); this.sound = 0.32; }
    return true;
  }
  tick(dt) {
    const { G, H } = this; if (!G.game.mode?.heads?.includes('fire')) return;
    if (H.dead) { this.clear(); return; }
    // 一剑能穿过八只以上。串满后多穿的也算命中，剑尖仍留在最后一个位置。
    if (H.st && H.front && !G.game.mode.reserve) H.st.full = false;
    if (H.pax.length > H.cap) {
      H.pax.splice(H.cap - (H.front ? 1 : 0), H.pax.length - H.cap);
      G.stat.max = (H.want + 0.42) * 1.7; G.hud.sword();
    }
    this.rest = max(0, this.rest - dt);
    if (H.hd === this && H.front) {
      this.oil = min(this.tank, this.oil + max(0, this.n - this.wasN) * 0.15 + (!this.on && !G.inp.skill ? dt * 0.34 : 0)); this.wasN = this.n;
      if (this.on && this.wind >= 0.06) {
        const B = H.B, r = (H.len - 0.2) * cos(B.tilt) + B.push, x = H.x + r * sin(B.a), z = H.z + r * cos(B.a);
        if (G.world.walk(x, z)) this.write(x, z); else this.line = null;
      }
      if (this.oil <= 0) { this.stop(); this.dry = true; }
    }
    if (!this.lines.length && !this.fills.length && !this.wall && !this.fields.length) return;
    for (let j = this.lines.length - 1; j >= 0; j--) {
      const L = this.lines[j]; while (L.length && L[0].end <= G.t) L.shift();
      if (!L.length) { this.lines.splice(j, 1); if (L === this.line) this.line = null; }
    }
    while (this.fills.length && this.fills[0].end <= G.t) this.fills.shift();
    for (let j = this.fields.length - 1; j >= 0; j--) if (this.fields[j].end <= G.t) this.fields.splice(j, 1);
    if (this.wall && this.wall.end <= G.t) this.wall = null;
    if ((this.check -= dt) <= 0) { this.check = 0.045; this.scorch(); }
  }
  /** 按路程采样，手腕一甩也要扫过中间。s 记弧长，area 累积叉积，先排除折返和很小的圈。 */
  write(x, z) {
    const t = this.G.t, end = t + 3.1 + this.n * 0.23;
    if (!this.line) { this.line = [{ x, z, s: 0, area: 0, end }]; this.lines.push(this.line); return; }
    const L = this.line, last = L.at(-1), d = hypot(x - last.x, z - last.z);
    if (d < 0.22) { last.end = end; return; }
    const n = ceil(d / 0.33);
    for (let j = 1; j <= n; j++) {
      const p = L.at(-1), X = last.x + (x - last.x) * j / n, Z = last.z + (z - last.z) * j / n;
      const q = { x: X, z: Z, s: p.s + d / n, area: p.area + p.x * Z - p.z * X, end }; L.push(q);
      for (let i = 0; i < L.length - 1; i++) {
        const b = L[i], len = q.s - b.s; if (len < 6.1) break;
        if (abs(b.x - X) > GAP || abs(b.z - Z) > GAP) continue;
        const gap = hypot(X - b.x, Z - b.z); if (gap > (i ? 1.18 : GAP)) continue;
        const area = (q.area - b.area + X * b.z - Z * b.x) / 2;
        if (abs(area) < max(4.65, (len + gap) * 0.48)) continue;
        this.close(L, i, area); this.line = null; return;
      }
    }
  }
  close(L, i, area) {
    const { G, H } = this, F = G.foes, t = G.t, b = L[i], last = L.at(-1), R = sqrt(abs(area) / PI), pack = [];
    let x = 0, z = 0, p = last;
    for (let j = i; j < L.length; j++) {
      const q = L[j], cross = p.x * q.z - p.z * q.x; x += (q.x + p.x) * cross; z += (q.z + p.z) * cross;
      q.flash = t + 0.38; p = q;
    }
    x /= area * 6; z /= area * 6;
    // 刚碰到这条线被弹出去的，按碰火时的脚印算，不能画得越准反而漏怪。
    for (const f of F.L) {
      if (f.k === 'fire' || f.st === 'spawn' && f.y > 3) continue;
      if (inside(L, i, f.x, f.z, f.K.r + 0.32) || f.edge === L && f.edgeS >= b.s - 0.4) pack.push(f);
    }
    const n = pack.length, power = min(1, R * 0.07 + n * 0.044 + this.n * 0.04), low = G.view.gfx.tier === 'low';
    // 填的是实画的轮廓。最后一截补成亮白的火桥，接头炸一颗星。
    const poly = L.slice(i); this.fills.push({ poly, tri: THREE.ShapeUtils.triangulateShape(poly.map((q) => new THREE.Vector2(q.x, q.z)), []), end: t + 0.63, power });
    const steps = max(1, ceil(hypot(b.x - last.x, b.z - last.z) / 0.28));
    for (let j = 1; j <= steps; j++) L.push({ x: last.x + (b.x - last.x) * j / steps, z: last.z + (b.z - last.z) * j / steps, end: last.end, flash: t + 0.58, s: last.s + j * 0.28 });
    G.fx.spark(b.x, 0.45, b.z, atan2(b.x - last.x, b.z - last.z), 0xfff6ac, low ? 4 : 8);
    G.fx.ring(x, z, R + 0.45, { life: 0.36, width: 0.2, color: 0xffe875 }); G.fx.light(x, 1, z, 0xffad36, R + 2, 0.7, 0.32);
    G.audio.play('burn'); this.sq = 1.35;
    if (!n) return;
    G.game.mode.gather(pack, x, z, 9 + this.n * 1.5 + min(7, R * 0.82 + n * 0.32));
    G.stat.pots++; G.stat.pot = max(G.stat.pot, n); G.stat.caught += n;
    // 刺的输入能提前 0.35 秒存着。手快的人在炸响那帧点下去，也等卷到一块儿才出剑。
    H.cd = 0.22; H.sq = 0.78; H.inv = max(H.inv, 0.24);
    G.hold(0.048 + power * 0.061); G.view.shake(0.22 + 0.49 * power); G.view.zoomPunch(0.035 + 0.05 * power);
    G.audio.play('explode', { vol: 0.65 + power * 0.35 }); G.audio.play('thud', { vol: 1 }); G.audio.play('blip', { n: min(15, n + 4) });
    G.fx.ring(x, z, R + 1 + power, { life: 0.45, width: 0.13, color: 0xfffcde });
    G.fx.burst(x, 0.48, z, { n: (10 + power * 24) * (low ? 0.5 : 1), r: R * 0.63, colors: SUN, speed: [1, 5], up: [4, 10], size: [0.1, 0.24], life: [0.32, 0.6], shape: SH.shard, g: 19 });
    G.fx.burst(x, 0.23, z, { n: (6 + power * 14) * (low ? 0.5 : 1), colors: SUN, r: R * 0.85, speed: [0.5, 2], up: [2, 5], size: [0.35, 0.72], life: [0.18, 0.37], shape: SH.fire, g: -2, grow: true });
    if (n >= 3 && !G.game.mode.noText) {
      const top = z < (G.view.focus?.z ?? 0) - 3;
      G.fx.text(x, top ? 2.6 : 3.5, z, `一锅 ${n} 只`, { color: '#ffe264', size: 21 + min(n, 10), pop: 1.24, vy: top ? 0.8 : 2, life: 0.65 });
    }
  }
  /** 放掉的火由蛋接住，下一只火舌上剑时仍在烧。 */
  fence(n) {
    const end = this.G.t + 1.4 + n * 0.56, L = [];
    for (let i = 0; i <= 112; i++) { const a = i / 112 * TAU; L.push({ x: sin(a) * WALL, z: cos(a) * WALL, s: a * WALL, end }); }
    this.wall = { L, end, start: this.G.t };
  }
  // 一次放的尾焰和火墙共用寿命和命中记录。换剑尖只收普通火线，过段才收火墙。
  field(n, power) {
    const w = { n, power, trail: [], arcs: [], seen: new Set(), end: this.G.t + 7 };
    this.fields.push(w); return w;
  }
  trail(w, x, z) {
    const p = w.trail.at(-1), d = p ? hypot(x - p.x, z - p.z) : 0;
    if (!p || d > 0.32) w.trail.push({ x, z, s: (p?.s ?? 0) + d, end: w.end });
  }
  ignite(w, x, z, r) {
    const { G } = this, end = G.t + 5;
    Object.assign(w, { x, z, r, end, start: G.t });
    for (const q of w.trail) q.end = end;
    let arc;
    for (let j = 0; j <= 96; j++) {
      const a = j * TAU / 96, X = x + r * sin(a), Z = z + r * cos(a);
      if (!G.world.walk(X, Z)) { arc = null; continue; }
      if (!arc) w.arcs.push(arc = []);
      arc.push({ x: X, z: Z, s: a * r, end });
    }
  }
  contact(w, f, r, inside = false) {
    if (w.r) {
      const d = hypot(f.x - w.x, f.z - w.z) - w.r;
      if (d < r && (inside || d > -r)) return true;
    }
    for (const q of w.trail) if ((q.x - f.x) ** 2 + (q.z - f.z) ** 2 < r * r) return true;
    return false;
  }
  scorch() {
    const { G } = this, t = G.t, F = G.foes;
    for (const f of F.L) {
      if (f.k === 'fire' || f.st === 'spawn' || f.y > 1.1 || f.pack || f.hot > t || f.k === 'frog' && f.st === 'act') continue;
      const d = hypot(f.x, f.z), wall = this.wall && abs(d - WALL) < f.K.r + 0.53;
      let a = atan2(f.x, f.z), hit = wall;
      if (f.K.small) for (const w of this.fields) if (this.contact(w, f, f.K.r + 0.6)) { hit = true; break; }
      if (!hit) for (let j = this.lines.length - 1; j >= 0; j--) {
        const L = this.lines[j], r = f.K.r + 0.44;
        for (let i = L.length - 1; i >= 0; i--) {
          const p = L[i], dx = f.x - p.x, dz = f.z - p.z; if (dx * dx + dz * dz > r * r) continue;
          hit = true; f.edge = L; f.edgeS = p.s; if (dx * f.x + dz * f.z > 0) a = atan2(dx, dz); break;
        }
        if (hit) break;
      }
      if (!hit) continue;
      a = G.game.mode.bounce?.(f) ?? a; f.hot = t + 0.9; f.fl = 0.7; f.sq = 0.66;
      const rush = f.k === 'boar' && f.st === 'act';
      f.hp = max(1, f.hp - (wall ? 6 : rush ? 5 : 2.4));
      // 冲起来的野猪只减速，不把它送进普通的击飞状态。
      if (rush) { f.burn = 1.4; f.singed = t + 0.7; }
      else { F.drop(f); const ripe = F.ripe(f); F.fling(f, a, wall ? 2.4 : 1.35, ripe); f.dz = max(f.dz, 1.2); f.shy = t + (wall ? 1.55 : 1.06); }
      G.fx.burst(f.x, 0.5, f.z, { n: G.view.gfx.tier === 'low' ? 2 : 4, colors: SUN, up: [2, 4], size: [0.16, 0.32], life: [0.22, 0.39], shape: SH.fire, g: -1 });
      G.audio.play('zap', { vol: 0.28 });
    }
  }
  draw(dt, x, y, z, p) {
    const { G, H } = this, A = G.arch, a = H.B.a, t = G.t, hot = this.on && this.wind >= 0.06;
    const s = (1.24 + this.n * 0.025) * ease.outBack(this.born = min(1, this.born + dt * 4)), q = this.sq = damp(this.sq, (hot ? 1.12 : 1) + 0.045 * sin(t * 11), 20, dt);
    const w = s * (1.5 - q * 0.5), base = max(0.025, y - s * 0.43 * q), h = base + 0.44 * s * q;
    p.wx = x; p.wz = z; p.wob = max(0, p.wob - dt * 1.4);
    A.get('fire').dyn.push(put(x, base, z, a, w, s * q, w, hot ? 0.1 : H.B.tilt, sin(p.ph + t * 8) * (0.05 + p.wob * 0.18)), null, p.wob > 0.83 ? 0.55 : 0);
    const X = x + sin(a) * 0.69 * w, Z = z + cos(a) * 0.69 * w;
    if (hot) A.get('ball_').dyn.push(put(X, h, Z, a, 0.28 * s, 0.19 * s, 0.11 * s), null, 0, MOUTH);
    A.get('flame').dyn.push(put(X, h, Z, a, s * (hot ? 0.89 : 0.47), s, s * ((hot ? 0.72 : 0.35) + 0.07 * sin(t * 21)), hot ? 0.8 : -0.08), null, 0);
    G.view.lights.push({ x, y: 1.1, z, color: 0xffa32b, r: hot ? 4.6 : 2.8, k: hot ? 0.74 : 0.36 });
  }
  ground(dt) {
    const { G, line: L } = this;
    if (!this.paint && (this.lines.length || this.wall || this.fields.length)) this.paint = new Flames(G.view.scene);
    this.paint?.draw(this, dt);
    if (!L?.length) return;
    const b = L[0], p = L.at(-1), near = p.s > 6 && hypot(b.x - p.x, b.z - p.z) < 3.8;
    if (near) for (let j = 1; j < 6; j++) { const k = j / 6; G.arch.get('bead').dyn.push(put(b.x + (p.x - b.x) * k, 0.23, b.z + (p.z - b.z) * k, 0, 0.42, 0.42, 0.42), null, 1); }
  }
}

// 火墙和锅底共用一块缓冲。横截面两边贴地，中央隆起，火尖随风跳，接缝始终连着。
class Flames {
  constructor(scene) {
    const g = new THREE.BufferGeometry(), buf = (a, n) => new THREE.BufferAttribute(a, n).setUsage(THREE.DynamicDrawUsage);
    this.pos = buf(new Float32Array(8192 * 3), 3); this.dat = buf(new Float32Array(8192 * 3), 3); this.idx = buf(new Uint16Array(49152), 1);
    g.setAttribute('position', this.pos); g.setAttribute('aD', this.dat); g.setIndex(this.idx);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, uniforms: gfxUniforms(),
      vertexShader: 'attribute vec3 aD; varying vec3 D, P; void main(){ D=aD; P=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }',
      fragmentShader: /* glsl */`
        varying vec3 D, P; uniform float uTime; uniform mediump sampler3D uNoise;
        void main(){
          float t=uTime, n=texture(uNoise,vec3(P.xz*.31,t*.47-P.y*.65)).r, w=texture(uNoise,vec3(P.xz*.83,t*.71-P.y*.85)).r;
          float f=(n-.5)*.65+(w-.5)*.4, e=abs(D.x), a, h;
          if(e>5.5) {
            float r=length(vec2(D.x-7.,D.y));
            a=1.-smoothstep(.045,.11,abs(r-.77));
            h=.96;
          } else if(e>2.5) {
            float v=D.y, x=D.x-4.+.21*sin(t*11.+v*6.+P.x*3.)*v;
            float d=1.-abs(x)-v*v+f*.46;
            a=smoothstep(.0,.26,d)*D.z*smoothstep(.0,.14,v);
            h=clamp(d*.92+.36-v*.91,0.,1.);
          } else if(e>1.5) {
            h=clamp(D.y*.76+f+.16*sin((P.x+P.z)*3.+t*11.),0.,1.);
            a=D.y*(.62+.24*D.z);
          } else {
            float edge=e+f*.53;
            a=(1.-smoothstep(.38,1.,edge))*D.y;
            h=clamp(1.18-edge*1.65+f*.86-P.y*.16+D.z*.86,0.,1.);
          }
          vec3 c=mix(vec3(1.,.178,.004),vec3(1.6,.62,.014),smoothstep(.05,.53,h));
          c=mix(c,vec3(2.2,1.95,.54),smoothstep(.46,.94,h));
          gl_FragColor=vec4(c,a);
          #include <gfx_out>
        }`
    });
    const m = this.mesh = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 3; scene.add(m);
  }
  dispose() { const m = this.mesh; m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); }
  vert(x, y, z, e, k, hot) { this.pos.setXYZ(this.v, x, y, z); this.dat.setXYZ(this.v++, e, k, hot); }
  tri(a, b, c) { const I = this.idx.array; I[this.i++] = a; I[this.i++] = b; I[this.i++] = c; }
  strip(L, count, t, scale, G, dt) {
    if (!count) return;
    const low = G.view.gfx.tier === 'low';
    for (let j = -3; j < count + 3 && this.v < 8180; j++) {
      const i = clamp(j, 0, count - 1), p = L[i], l = L[max(0, i - 1)], r = L[min(count - 1, i + 1)];
      const len = hypot(r.x - l.x, r.z - l.z), dx = len ? (r.x - l.x) / len : 1, dz = len ? (r.z - l.z) / len : 0;
      const k = clamp((p.end - t) / 1.25, 0, 1), hot = max(0, (p.flash ?? 0) - t) * 2.6, w = scale * (0.22 + 0.36 * k + 0.09 * hot);
      const cap = (j - i) * PI / 6, x = p.x + dx * w * sin(cap), z = p.z + dz * w * sin(cap), wide = w * cos(cap);
      const h = (0.31 + 0.1 * sin(p.s * 6 - t * 11) + 0.08 * sin(p.s * 13 + t * 16) + 0.18 * hot) * scale * k * cos(cap);
      for (let c = -2; c <= 2; c++) {
        const e = c * 0.5, a = this.v;
        this.vert(x - dz * wide * e, 0.055 + h * (c ? abs(c) === 1 ? 0.34 : 0 : 1), z + dx * wide * e, e, k, hot);
        if (j > -3 && c > -2) { this.tri(a - 6, a - 5, a); this.tri(a - 6, a, a - 1); }
      }
      if (dt && i === j && Math.random() < dt * k * (low ? 0.4 : 0.8)) G.fx.burst(x, h * 0.6, z, { n: 1, colors: SUN, speed: [0.1, 0.52], up: [1.5, 3.8], size: [0.07, 0.15], life: [0.23, 0.52], shape: SH.ember, g: -1 });
    }
    // 火舌朝上舔。用弧长定位置，尾巴熄灭时不能让剩下的火苗跟着跳格。
    let next = 0;
    for (let i = 0; i < count && this.v < 8180; i++) {
      const p = L[i]; if (p.s < next) continue;
      next = p.s + (low ? 0.91 : 0.43);
      const k = clamp((p.end - t) / 1.25, 0, 1), ph = p.s * 8.4, a = this.v;
      const h = (1.13 + 0.42 * sin(ph + t * 14) + 0.17 * cos(t * 21 - ph)) * k * scale;
      const r = (0.36 + 0.08 * sin(ph)) * scale * k, dx = sin(t * 7 + ph * 0.4) * 0.22;
      for (let j = 0; j <= 1; j++) for (let u = -1; u <= 1; u += 2)
        this.vert(p.x + dx * j + u * r, 0.09 + h * j, p.z - h * 0.44 * j, 4 + u, j, k);
      this.tri(a, a + 1, a + 2); this.tri(a + 2, a + 1, a + 3);
    }
  }
  draw(hd, dt) {
    const { G, wall } = hd, t = G.t; this.v = this.i = 0;
    for (const f of hd.fills) {
      const a = this.v; if (a + f.poly.length > 8192) break;
      for (const p of f.poly) this.vert(p.x, 0.04, p.z, 2, min(1, ((f.end - t) * 1.92) ** 2), f.power);
      for (const q of f.tri) this.tri(a + q[0], a + q[1], a + q[2]);
    }
    for (const w of hd.fields) {
      this.strip(w.trail, w.trail.length, t, 1, G, dt);
      for (const arc of w.arcs) this.strip(arc, arc.length, t, 1.15 + w.n * 0.1, G, dt);
    }
    if (wall) this.strip(wall.L, min(wall.L.length, 1 + ceil((t - wall.start) * 490)), t, 1.36, G, dt);
    for (let j = hd.lines.length - 1; j >= 0; j--) this.strip(hd.lines[j], hd.lines[j].length, t, 1, G, dt);
    if (hd.line?.length && this.v < 8184) {
      const p = hd.line[0], a = this.v, r = 1.17 + 0.1 * sin(t * 10);
      for (let j = -1; j <= 1; j += 2) for (let u = -1; u <= 1; u += 2)
        this.vert(p.x + u * r, 0.08, p.z + j * r, 7 + u, j, 1);
      this.tri(a, a + 1, a + 2); this.tri(a + 2, a + 1, a + 3);
    }
    this.mesh.visible = this.i > 0; if (!this.i) return;
    this.mesh.geometry.setDrawRange(0, this.i);
    for (const a of [this.pos, this.dat, this.idx]) { a.clearUpdateRanges(); a.addUpdateRange(0, a === this.idx ? this.i : this.v * 3); a.needsUpdate = true; }
  }
}
