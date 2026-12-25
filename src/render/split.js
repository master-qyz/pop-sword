// 把层级模型（Boss）沿世界平面切成两半并滑开。用裁剪平面实现，背面填充纯色作切口。
import * as THREE from 'three';
import { toonMat } from './toon.js';
import { ease } from '../core/util.js';

/** 被啃过的部件有自己那份几何体，用完要还 */
export const freeOwn = (g) => g.traverse((o) => { if (o.userData.own) o.geometry.dispose(); });

export class Splits {
  constructor(G) {
    this.G = G; this.list = []; this.warmN = 0;
    // Boss 警告时先画几帧带裁剪面的小方块，把着色器编译好，劈中那一帧才不卡
    const g = new THREE.BoxGeometry(1, 1, 1), m = toonMat({ side: THREE.DoubleSide });
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(g.attributes.position.count * 3).fill(1), 3));
    m.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)]; m.clipShadows = true;
    const w = this.warm = new THREE.Mesh(g, m); w.castShadow = w.receiveShadow = true; w.frustumCulled = false; w.scale.setScalar(0.001); w.visible = false; G.view.scene.add(w); w.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false })));
    G.bus.on('stageStart', () => { w.position.set(G.hero.x, 0.1, G.hero.z); w.visible = true; this.warmN = 3; });
  }
  /**
   * @param group THREE.Group（会被隐藏）
   * @param point {x,y,z} @param normal {x,y,z} 世界坐标
   * @param o { cut: 切口颜色, gap: 最终滑开距离, tilt: 倾倒角, life, fall }
   */
  cut(group, point, normal, o = {}) {
    group.updateMatrixWorld(true);
    const n = new THREE.Vector3(normal.x, normal.y, normal.z).normalize(), p = new THREE.Vector3(point.x, point.y, point.z);
    const fill = new THREE.Color(o.cut ?? 0xff5d73);
    for (const side of [1, -1]) {
      const nn = n.clone().multiplyScalar(side), base = new THREE.Plane().setFromNormalAndCoplanarPoint(nn, p), plane = base.clone();
      const wrap = new THREE.Group(); wrap.matrixAutoUpdate = false;
      const c = group.clone(true), drop = [];
      c.traverse((m) => {
        if (!m.isMesh) return;
        if (m.userData.outline || m.isInstancedMesh || !(m.material.isMeshToonMaterial || m.material.isMeshBasicMaterial)) { drop.push(m); return; }
        let mat;
        if (m.material.isMeshToonMaterial) { mat = toonMat({ emissive: m.material.emissive, emissiveIntensity: m.material.emissiveIntensity, side: THREE.DoubleSide, transparent: m.material.transparent, opacity: m.material.opacity }); mat.color.copy(m.material.color); mat.vertexColors = m.material.vertexColors; mat.userData.cutFill.value.set(fill.r, fill.g, fill.b, 1); }
        else mat = m.material.clone();
        mat.clippingPlanes = [plane]; mat.clipShadows = true;
        m.material = mat;
      });
      for (const m of drop) m.parent?.remove(m);
      wrap.add(c); this.G.view.scene.add(wrap);
      this.list.push({ wrap, plane, base, n: nn, p, t: 0, life: o.life ?? 2.4, gap: (o.gap ?? 1.6), tilt: o.tilt ?? 0.5, axis: new THREE.Vector3(0, 1, 0).cross(nn).normalize(), foot: o.foot ?? new THREE.Vector3(p.x, 0, p.z) });
    }
    group.visible = false;
  }
  update(dt) {
    if (this.warmN > 0 && --this.warmN === 0) this.warm.visible = false;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const s = this.list[i]; s.t += dt;
      const k = ease.outCubic(Math.min(1, s.t / 1.1)), f = ease.inQuad(Math.min(1, s.t / 1.5));
      const left = s.life - s.t, sc = left < 0.3 ? Math.max(0.001, left / 0.3) : 1;
      T.makeTranslation(s.foot.x + s.n.x * s.gap * k, s.foot.y + s.n.y * s.gap * k, s.foot.z + s.n.z * s.gap * k);
      R.makeRotationAxis(s.axis, s.tilt * f); B.makeTranslation(-s.foot.x, -s.foot.y, -s.foot.z);
      s.wrap.matrix.copy(T).multiply(R).multiply(K.makeScale(sc, sc, sc)).multiply(B);
      s.wrap.matrixWorldNeedsUpdate = true;
      s.plane.copy(s.base).applyMatrix4(s.wrap.matrix);
      if (left <= 0) { this.drop(s); this.list.splice(i, 1); }
    }
  }
  drop(s) { this.G.view.scene.remove(s.wrap); freeOwn(s.wrap); }
  clear() { for (const s of this.list) this.drop(s); this.list.length = 0; }
}
const T = new THREE.Matrix4(), R = new THREE.Matrix4(), B = new THREE.Matrix4(), K = new THREE.Matrix4();
