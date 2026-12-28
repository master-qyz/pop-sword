// 可切割实例批次 + 原型(archetype)注册表。
// 动态批次每帧 begin → push* → end；静态批次 add 一次、按索引 hide / flash。
import * as THREE from 'three';
import { sliceToon, sliceDepth, outlineMat } from './toon.js';
import { lamps } from './light.js';

const NO_PLANE = [0, 0, 0, 1];
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const WHITE = new THREE.Color(1, 1, 1);
let depthMat = null, outMat = null, outThin = null;
/** 画质档：low 时碎块不画描边与阴影，数量也更少 */
export const lod = { low: false, q: 1 };

export class SliceBatch {
  constructor(parent, geo, { max = 128, cut = 0xff5d73, outline = true, shadow = true, receive = false, emissive = 0, mat = null, order = 0 } = {}) {
    this.parent = parent;
    this.max = max;
    this.n = 0; this.live = 0; // live 之后的实例是碎块
    const g = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'color', 'aSmooth', 'aMat', 'aKind']) if (geo.attributes[k]) g.setAttribute(k, geo.attributes[k]);
    if (geo.index) g.setIndex(geo.index);
    g.boundingBox = geo.boundingBox; g.boundingSphere = geo.boundingSphere;
    this.plane = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.flash = new THREE.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < max; i++) this.plane.array.set(NO_PLANE, i * 4);
    g.setAttribute('aPlane', this.plane);
    g.setAttribute('aFlash', this.flash);
    this.geo = g;
    this.mat = mat ? mat() : sliceToon({ cut, emissive }); // mat：自带着色器的（火苗），不走统一材质
    this.mesh = new THREE.InstancedMesh(g, this.mat, max); this.mesh.renderOrder = order;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3).fill(1), 3).setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = shadow;
    this.mesh.receiveShadow = receive;
    this.mesh.customDepthMaterial = depthMat ??= sliceDepth();
    this.mesh.count = 0;
    this.mesh.onBeforeShadow = () => { if (lod.low) this.mesh.count = this.live; };
    this.mesh.onAfterShadow = () => { this.mesh.count = this.n; };
    parent.add(this.mesh);
    if (outline) {
      this.out = new THREE.InstancedMesh(g, outline === 'thin' ? (outThin ??= outlineMat({ sliced: true, width: 0.6, bias: 0.14 })) : (outMat ??= outlineMat({ sliced: true })), max);
      this.out.instanceMatrix = this.mesh.instanceMatrix;
      this.out.frustumCulled = false;
      this.out.count = 0;
      parent.add(this.out);
    }
  }

  begin() { this.n = 0; this.live = -1; }
  /** 活体推完、碎块开始之前调用 */
  mark() { this.live = this.n; }
  push(matrix, plane, flash = 0, color = WHITE) {
    const i = this.n;
    if (i >= this.max) return -1;
    this.write(i, matrix, plane, flash, color);
    this.n++;
    return i;
  }
  write(i, matrix, plane, flash, color) {
    matrix.toArray(this.mesh.instanceMatrix.array, i * 16);
    const a = this.plane.array, o = i * 4, p = plane || NO_PLANE;
    a[o] = p[0]; a[o + 1] = p[1]; a[o + 2] = p[2]; a[o + 3] = p[3];
    this.flash.array[i] = flash;
    color.toArray(this.mesh.instanceColor.array, i * 3);
  }
  end() {
    if (this.live < 0) this.live = this.n; // 没分过界（Boss 自带的批次）：全是活体
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    if (this.out) { const c = lod.low ? this.live : this.n; this.out.count = c; this.out.visible = c > 0; }
    if (this.n) this.touch();
  }
  touch() {
    for (const a of [this.mesh.instanceMatrix, this.plane, this.flash, this.mesh.instanceColor]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * a.itemSize);
      a.needsUpdate = true;
    }
  }
  // —— 静态用法 ——
  add(matrix, color) { const i = this.push(matrix, null, 0, color); this.live = this.n; this.dirty = true; return i; }
  hide(i) { ZERO.toArray(this.mesh.instanceMatrix.array, i * 16); this.dirty = true; }
  setFlash(i, v) { this.flash.array[i] = v; this.dirty = true; }
  setMatrix(i, m) { m.toArray(this.mesh.instanceMatrix.array, i * 16); this.dirty = true; }
  flush() { if (this.dirty) { this.dirty = false; this.end(); } }

  dispose() {
    this.parent.remove(this.mesh);
    if (this.out) this.parent.remove(this.out);
    this.geo.dispose(); this.mesh.dispose(); // 不要 dispose 材质：three 会删掉着色器程序，下次进关得重编
  }
}

/** 原型注册表：同一模型的"活体"与"碎块"共用一个动态批次 */
export class Archetypes {
  constructor(scene) { this.scene = scene; this.defs = new Map(); this.live = new Map(); }
  /** build: () => BufferGeometry（惰性构建）。opts: { max, cut, outline, shadow } */
  define(name, build, opts = {}) { this.defs.set(name, { build, opts }); }
  has(name) { return this.defs.has(name); }
  get(name) {
    let a = this.live.get(name);
    if (a) return a;
    const d = this.defs.get(name);
    if (!d) throw new Error(`未定义的原型: ${name}`);
    const geo = d.geo ??= d.build();
    const bb = geo.boundingBox;
    a = {
      name, geo, opts: d.opts, h: bb.max.y, box: bb,
      r: Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) / 2,
      dyn: new SliceBatch(this.scene, geo, d.opts),
    };
    a.dyn.mesh.layers.enable(1); a.dyn.out?.layers.enable(1); // 停住时压暗世界，这一层再亮着画一遍
    this.live.set(name, a);
    return a;
  }
  begin() { for (const a of this.live.values()) a.dyn.begin(); }
  mark() { for (const a of this.live.values()) a.dyn.mark(); }
  /** 顺带点灯：opts.light = {color, r, k, p:[x,y,z]}，每个活着的实例在自己的 p 处点一盏（火焰就是这么照亮四周的） */
  end() { for (const a of this.live.values()) { const l = a.opts.light, d = a.dyn; if (l) { const e = d.mesh.instanceMatrix.array, [x, y, z] = l.p ?? [0, 0, 0]; for (let i = 0, n = Math.min(d.live < 0 ? d.n : d.live, 16); i < n; i++) { const o = i * 16; lamps.push({ x: e[o] * x + e[o + 4] * y + e[o + 8] * z + e[o + 12], y: e[o + 1] * x + e[o + 5] * y + e[o + 9] * z + e[o + 13], z: e[o + 2] * x + e[o + 6] * y + e[o + 10] * z + e[o + 14], color: l.color, r: l.r, k: l.k }); } } d.end(); } }
  /** 切关时释放 GPU 资源 */
  clear() { for (const a of this.live.values()) a.dyn.dispose(); this.live.clear(); }
}
