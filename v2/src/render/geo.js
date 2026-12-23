// 低多边形建模小工具：用带颜色的基本体拼模型，合并成单个 BufferGeometry。
// merge([{ g, c, ct?, p?, r?, s?, flat? }]) → position / normal / color / aSmooth(描边用平滑法线)
import * as THREE from 'three';

export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
export const sph = (r, ws = 14, hs = 10) => new THREE.SphereGeometry(r, ws, hs);
export const dome = (r, ws = 14, hs = 6, frac = 0.5) => new THREE.SphereGeometry(r, ws, hs, 0, Math.PI * 2, 0, Math.PI * frac);
export const cyl = (rt, rb, h, seg = 12) => new THREE.CylinderGeometry(rt, rb, h, seg);
export const cone = (r, h, seg = 12) => new THREE.ConeGeometry(r, h, seg);
export const cap = (r, l, cs = 5, rs = 12) => new THREE.CapsuleGeometry(r, l, cs, rs);
export const ico = (r, d = 0) => new THREE.IcosahedronGeometry(r, d);
export const tor = (R, r, rs = 8, ts = 18, arc = Math.PI * 2) => new THREE.TorusGeometry(R, r, rs, ts, arc);
/** pts: [[r, y], ...] 旋转体 */
export const lathe = (pts, seg = 14) => new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), seg);
/** pts: [[x, y], ...] 平面轮廓挤出，厚度沿 z 居中 */
export const ext = (pts, depth, bevel = 0) => {
  const s = new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1])));
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1 });
  g.translate(0, 0, -depth / 2);
  return g;
};
/** 圆角方块 */
export const rbox = (w, h, d, r = 0.12, seg = 4) => {
  r = Math.min(r, w / 2, h / 2, d / 2);
  const g = new THREE.BoxGeometry(w, h, d, seg, seg, seg);
  const p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    c.set(THREE.MathUtils.clamp(v.x, -w / 2 + r, w / 2 - r), THREE.MathUtils.clamp(v.y, -h / 2 + r, h / 2 - r), THREE.MathUtils.clamp(v.z, -d / 2 + r, d / 2 - r));
    v.sub(c);
    if (v.lengthSq() < 1e-9) v.fromBufferAttribute(n, i);
    v.normalize();
    n.setXYZ(i, v.x, v.y, v.z);
    p.setXYZ(i, c.x + v.x * r, c.y + v.y * r, c.z + v.z * r);
  }
  return g;
};

const E = new THREE.Euler(), Q = new THREE.Quaternion(), M = new THREE.Matrix4();
const P = new THREE.Vector3(), S = new THREE.Vector3(), C = new THREE.Color(), C2 = new THREE.Color();

export function merge(parts) {
  const geos = [];
  let total = 0;
  for (const part of parts) {
    let g = part.g.index ? part.g.toNonIndexed() : part.g.clone();
    if (part.flat) g.computeVertexNormals();
    const s = part.s ?? 1;
    M.compose(
      P.set(...(part.p ?? [0, 0, 0])),
      Q.setFromEuler(E.set(...(part.r ?? [0, 0, 0]))),
      typeof s === 'number' ? S.set(s, s, s) : S.set(...s),
    );
    // 颜色渐变按部件局部高度计算
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    C.set(part.c ?? 0xffffff); C2.set(part.ct ?? part.c ?? 0xffffff);
    g.computeBoundingBox();
    const y0 = g.boundingBox.min.y, yr = (g.boundingBox.max.y - y0) || 1;
    for (let i = 0; i < n; i++) {
      const t = (g.attributes.position.getY(i) - y0) / yr;
      col[i * 3] = C.r + (C2.r - C.r) * t; col[i * 3 + 1] = C.g + (C2.g - C.g) * t; col[i * 3 + 2] = C.b + (C2.b - C.b) * t;
    }
    g.applyMatrix4(M);
    if (M.determinant() < 0) { flip(g); for (let i = 0; i < col.length; i += 9) for (let j = 0; j < 3; j++) { const t = col[i + 3 + j]; col[i + 3 + j] = col[i + 6 + j]; col[i + 6 + j] = t; } }
    geos.push({ pos: g.attributes.position.array, nor: g.attributes.normal.array, col, smo: smoothNormals(g) });
    total += n;
  }
  const out = new THREE.BufferGeometry();
  const cat = (k) => { const a = new Float32Array(total * 3); let o = 0; for (const g of geos) { a.set(g[k], o); o += g[k].length; } return new THREE.BufferAttribute(a, 3); };
  out.setAttribute('position', cat('pos'));
  out.setAttribute('normal', cat('nor'));
  out.setAttribute('color', cat('col'));
  out.setAttribute('aSmooth', cat('smo'));
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

function flip(g) {
  for (const k of ['position', 'normal']) {
    const a = g.attributes[k].array;
    for (let i = 0; i < a.length; i += 9) for (let j = 0; j < 3; j++) { const t = a[i + 3 + j]; a[i + 3 + j] = a[i + 6 + j]; a[i + 6 + j] = t; }
  }
}

function smoothNormals(g) {
  const p = g.attributes.position, n = g.attributes.normal, map = new Map(), keys = new Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const k = `${Math.round(p.getX(i) * 500)},${Math.round(p.getY(i) * 500)},${Math.round(p.getZ(i) * 500)}`;
    keys[i] = k;
    let e = map.get(k);
    if (!e) map.set(k, (e = [0, 0, 0]));
    e[0] += n.getX(i); e[1] += n.getY(i); e[2] += n.getZ(i);
  }
  const out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const e = map.get(keys[i]), l = Math.hypot(...e) || 1;
    out[i * 3] = e[0] / l; out[i * 3 + 1] = e[1] / l; out[i * 3 + 2] = e[2] / l;
  }
  return out;
}
