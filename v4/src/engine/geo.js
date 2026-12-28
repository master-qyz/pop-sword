// 低多边形建模小工具：用带颜色的基本体拼模型，合并成单个 BufferGeometry。
// merge([{ g, c, ct?, m?, p?, r?, s?, flat?, mx?, paint?, sway?, inkf? }], { ao? }) → position / normal / color / aSmooth(描边用平滑法线，长短 = 描边粗细) / aMat / aKind(材质，见 mats.js)，带索引
//   mx 左右翻一份摆到对面；paint(x,y,z,颜色,nx,ny,nz,第几个点) 摆好以后逐点改颜色；sway(x,y,z) 0..1 这一点跟风飘多少（只有 flag/ghost/sprig 材质认）；inkf(x,y,z) 描边粗细逐点乘多少；ao 部件之间互相挡光的暗角烘进顶点色，0..1
import * as THREE from 'three';
import { pack } from './mats.js';

export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
export const sph = (r, ws = 14, hs = 10) => new THREE.SphereGeometry(r, ws, hs);
export const dome = (r, ws = 14, hs = 6, frac = 0.5) => new THREE.SphereGeometry(r, ws, hs, 0, Math.PI * 2, 0, Math.PI * frac);
export const cyl = (rt, rb, h, seg = 12) => new THREE.CylinderGeometry(rt, rb, h, seg);
export const cone = (r, h, seg = 12) => new THREE.ConeGeometry(r, h, seg);
export const cap = (r, l, cs = 5, rs = 12) => new THREE.CapsuleGeometry(r, l, cs, rs);
export const ico = (r, d = 0) => new THREE.IcosahedronGeometry(r, d);
export const tor = (R, r, rs = 8, ts = 18, arc = Math.PI * 2) => new THREE.TorusGeometry(R, r, rs, ts, arc);
/** pts: [[r, y], ...] 旋转体 */
export const lathe = (pts, seg = 14) => new THREE.LatheGeometry((pts[0][1] > pts[pts.length - 1][1] ? [...pts].reverse() : pts).map((p) => new THREE.Vector2(p[0], p[1])), seg); // 从上往下写的倒过来，不然里外翻面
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

// ———— 手办那一级的体块 ————
/** 便宜的平滑噪声 0..1，雕形和上色用 */
const hsh = (x, y, z) => { const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return v - Math.floor(v); }, sm = (t) => t * t * (3 - 2 * t);
export const vn = (x, y = 0, z = 0) => { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = sm(x - i), v = sm(y - j), w = sm(z - k), l = (a, b, t) => a + (b - a) * t; return l(l(l(hsh(i, j, k), hsh(i + 1, j, k), u), l(hsh(i, j + 1, k), hsh(i + 1, j + 1, k), u), v), l(l(hsh(i, j, k + 1), hsh(i + 1, j, k + 1), u), l(hsh(i, j + 1, k + 1), hsh(i + 1, j + 1, k + 1), u), v), w); };
/** 由顶点表和三角表造几何体。N 不给就按位置焊起来算光滑法线 */
export function raw(P, I, N) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setIndex(I); if (N) g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(N), 3)); else soften(g); return g; }
/** 重算光滑法线：同一处的点不管属于哪片都算一起，球的接缝和极点不留痕 */
export function soften(g) {
  const p = g.attributes.position.array, n = p.length / 3, I = g.index ? g.index.array : null, m = I ? I.length : n, id = new Int32Array(n), map = new Map(), A = []; for (let i = 0; i < n; i++) { const k = keyOf(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); let e = map.get(k); if (e === undefined) { map.set(k, (e = A.length / 3)); A.push(0, 0, 0); } id[i] = e; }
  for (let t = 0; t < m; t += 3) { const a = I ? I[t] : t, b = I ? I[t + 1] : t + 1, c = I ? I[t + 2] : t + 2, ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2], vx = p[c * 3] - p[a * 3], vy = p[c * 3 + 1] - p[a * 3 + 1], vz = p[c * 3 + 2] - p[a * 3 + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (const q of [a, b, c]) { const e = id[q] * 3; A[e] += x; A[e + 1] += y; A[e + 2] += z; } }
  const N = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const e = id[i] * 3, l = Math.hypot(A[e], A[e + 1], A[e + 2]) || 1; N[i * 3] = A[e] / l; N[i * 3 + 1] = A[e + 1] / l; N[i * 3 + 2] = A[e + 2] / l; } g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); return g;
}
/** 捏一捏：f(v) 改每个点的位置，法线跟着重算 */
export function warp(g, f) { const p = g.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); f(v); p.setXYZ(i, v.x, v.y, v.z); } return soften(g); }
/** 圆滑的旋转体：pts 从下往上 [[r, y], …] 过成圆滑曲线，rings 圈数；f(v, 角, t) 再捏一捏。没有接缝 */
export function turn(pts, seg = 20, rings = 14, f = null) {
  const cv = new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(q[0], q[1], 0)), false, 'centripetal'), P = [], I = [], v = new THREE.Vector3(), R = []; for (let i = 0; i <= rings; i++) { const t = i / rings, q = cv.getPoint(t), r = Math.max(0, q.x), one = r < 1e-3; R.push([P.length / 3, one]); for (let j = 0; j < (one ? 1 : seg); j++) { const a = j / seg * Math.PI * 2; v.set(Math.sin(a) * r, q.y, Math.cos(a) * r); f?.(v, a, t); P.push(v.x, v.y, v.z); } }
  for (let i = 0; i < rings; i++) { const [a, ka] = R[i], [b, kb] = R[i + 1]; for (let j = 0; j < seg; j++) { const k = (j + 1) % seg; if (!ka) I.push(a + j, a + k, kb ? b : b + j); if (!kb) I.push(ka ? a : a + k, b + k, b + j); } } return raw(P, I);
}
/**
 * 沿一条线扫出来的条：头发、獠牙、尾巴、绳子、弹簧。path 几个点，自动过成圆滑曲线；
 * rad 数、[宽, 厚] 或 (t) => 其一；sec(角, t) 截面半径倍数（起棱用）；up 截面"厚"朝哪边（给了就一直朝它，不给就顺着曲线转）；loop 首尾相接
 */
export function sweep(path, rad, { seg = 8, n = Math.max(6, path.length * 3), sec = null, up = null, twist = 0, loop = false, raw: line = false } = {}) {
  const V = path.map((q) => new THREE.Vector3(...q)), cv = line ? null : new THREE.CatmullRomCurve3(V, loop, 'centripetal'), at = (t) => { if (cv) return cv.getPoint(t); const f = t * (V.length - 1), i = Math.min(V.length - 2, Math.floor(f)); return V[i].clone().lerp(V[i + 1], f - i); }, P = [], I = [], K = loop ? n : n + 1, pts = Array.from({ length: K }, (_, i) => at(i / n)), R = typeof rad === 'function' ? rad : () => rad, U = up ? new THREE.Vector3(...up).normalize() : null, S = new THREE.Vector3(), T = new THREE.Vector3(), W = new THREE.Vector3(); let last = null;
  for (let i = 0; i < K; i++) { const t = i / n; T.subVectors(pts[loop ? (i + 1) % K : Math.min(K - 1, i + 1)], pts[loop ? (i + K - 1) % K : Math.max(0, i - 1)]).normalize(); if (U) W.copy(U); else if (last) W.copy(last); else W.set(0, 1, 0).addScaledVector(T, -T.y).lengthSq() < 0.02 ? W.set(0, 0, 1) : W; W.addScaledVector(T, -W.dot(T)).normalize(); last = W.clone(); S.crossVectors(W, T);
    let r = R(t); if (typeof r === 'number') r = [r, r]; for (let j = 0; j < seg; j++) { const a = j / seg * Math.PI * 2, b = a + twist * t, k = sec ? sec(a, t) : 1, c = Math.cos(b) * r[0] * k, d = Math.sin(b) * r[1] * k; P.push(pts[i].x + S.x * c + W.x * d, pts[i].y + S.y * c + W.y * d, pts[i].z + S.z * c + W.z * d); } }
  const q = (i, j) => (i % K) * seg + (j % seg); for (let i = 0; i < (loop ? K : K - 1); i++) for (let j = 0; j < seg; j++) I.push(q(i, j), q(i, j + 1), q(i + 1, j), q(i, j + 1), q(i + 1, j + 1), q(i + 1, j));
  if (!loop) { const a = P.length / 3; P.push(...pts[0].toArray(), ...pts[K - 1].toArray()); for (let j = 0; j < seg; j++) I.push(a, q(0, j + 1), q(0, j), a + 1, q(K - 1, j), q(K - 1, j + 1)); } return raw(P, I);
}
/** 一片布：f(u, v) 给位置，正反两面加边，有厚度。u 横 v 竖，都是 0..1 */
export function sheet(f, nu = 8, nv = 8, th = 0.03) {
  const A = [], B = [], I = [], w = nu + 1, G = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) G.push(new THREE.Vector3(...f(i / nu, j / nv))); const at = (i, j) => G[Math.max(0, Math.min(nv, j)) * w + Math.max(0, Math.min(nu, i))], a = new THREE.Vector3(), b = new THREE.Vector3();
  const NA = [], NB = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const c = at(i, j); a.subVectors(at(i + 1, j), at(i - 1, j)); b.subVectors(at(i, j + 1), at(i, j - 1)); a.cross(b).normalize(); A.push(c.x + a.x * th / 2, c.y + a.y * th / 2, c.z + a.z * th / 2); B.push(c.x - a.x * th / 2, c.y - a.y * th / 2, c.z - a.z * th / 2); NA.push(a.x, a.y, a.z); NB.push(-a.x, -a.y, -a.z); }
  const o = w * (nv + 1); for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const q = j * w + i; I.push(q, q + 1, q + w, q + 1, q + w + 1, q + w, o + q, o + q + w, o + q + 1, o + q + 1, o + q + w, o + q + w + 1); }
  const e = []; for (let i = 0; i < nu; i++) e.push([i, i + 1]); for (let j = 0; j < nv; j++) e.push([j * w + nu, (j + 1) * w + nu]); for (let i = nu; i > 0; i--) e.push([nv * w + i, nv * w + i - 1]); for (let j = nv; j > 0; j--) e.push([j * w, (j - 1) * w]); for (const [x, y] of e) I.push(x, o + x, y, y, o + x, o + y); return raw([...A, ...B], I, [...NA, ...NB]);
}
/** 一堆平面围出来的凸块：面是平的，棱上倒一道圆角，光一照棱上就亮一条。planes: [[nx, ny, nz, 离心多远], …] */
export function hull(planes, bev = 0.05) {
  const L = planes.map((q) => ({ n: new THREE.Vector3(q[0], q[1], q[2]).normalize(), d: q[3] })), P = [], N = [], I = [], edges = new Map(), corner = new Map(), key = (v) => keyOf(v.x, v.y, v.z);
  for (const [i, { n, d }] of L.entries()) {
    const a = new THREE.Vector3(Math.abs(n.y) > 0.9 ? 1 : 0, Math.abs(n.y) > 0.9 ? 0 : 1, 0).cross(n).normalize(), b = n.clone().cross(a), o = n.clone().multiplyScalar(d); let poly = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => o.clone().addScaledVector(a, x * 40).addScaledVector(b, y * 40));
    for (const [j, q] of L.entries()) { if (j === i || !poly.length) continue; const out = []; for (let k = 0; k < poly.length; k++) { const A = poly[k], B = poly[(k + 1) % poly.length], x = A.dot(q.n) - q.d, y = B.dot(q.n) - q.d; if (x <= 1e-6) out.push(A); if ((x < -1e-6 && y > 1e-6) || (x > 1e-6 && y < -1e-6)) out.push(A.clone().lerp(B, x / (x - y))); } poly = out; }
    poly = poly.filter((v, k) => v.distanceTo(poly[(k + 1) % poly.length]) > 2e-3); if (poly.length < 3) continue; const c = poly.reduce((s, v) => s.add(v), new THREE.Vector3()).divideScalar(poly.length), m = poly.length, base = P.length / 3;
    for (let k = 0; k < m; k++) { const v = poly[k], e0 = v.clone().sub(poly[(k + m - 1) % m]).normalize(), e1 = poly[(k + 1) % m].clone().sub(v).normalize(), i0 = n.clone().cross(e0), i1 = n.clone().cross(e1), h = i0.add(i1), s = Math.max(0.25, h.lengthSq() / 2), mv = h.multiplyScalar(bev / s), far = v.distanceTo(c) * 0.55; if (mv.length() > far) mv.setLength(far); const w = v.clone().add(mv); P.push(w.x, w.y, w.z); N.push(n.x, n.y, n.z); const kk = key(v); if (!corner.has(kk)) corner.set(kk, { v, L: [] }); corner.get(kk).L.push(base + k); edges.set(kk + '|' + key(poly[(k + 1) % m]), [base + k, base + (k + 1) % m]); }
    for (let k = 1; k < m - 1; k++) I.push(base, base + k, base + k + 1);
  }
  for (const [k, [a, b]] of edges) { const [x, y] = k.split('|'), q = edges.get(y + '|' + x); if (!q || a > q[0]) continue; I.push(b, a, q[1], b, q[1], q[0]); }
  const w = new THREE.Vector3(), t = new THREE.Vector3(), b = new THREE.Vector3(), r = new THREE.Vector3(); for (const { v, L: S } of corner.values()) { if (S.length < 3) continue; w.set(0, 0, 0); for (const i of S) w.add(r.fromArray(N, i * 3)); w.normalize(); t.set(Math.abs(w.y) > 0.9 ? 1 : 0, Math.abs(w.y) > 0.9 ? 0 : 1, 0).cross(w).normalize(); b.crossVectors(w, t); const ang = (i) => { r.fromArray(P, i * 3).sub(v); return Math.atan2(r.dot(b), r.dot(t)); }; S.sort((x, y) => ang(x) - ang(y)); for (let k = 1; k < S.length - 1; k++) I.push(S[0], S[k], S[k + 1]); }
  return raw(P, I, N);
}
/** 凿出来的方石：六个面微微歪，角上随手敲掉几块。seed 不同长得不同，bev 棱多圆，wob 歪多少，chips 敲几下 */
export function hewn(w, h, d, { bev = 0.05, wob = 0.03, chips = 3, seed = 1 } = {}) {
  const R = (k) => hsh(seed * 3.7 + k * 1.31, k * 7.9, seed) - 0.5, L = [[1, 0, 0, w / 2], [-1, 0, 0, w / 2], [0, 1, 0, h / 2], [0, -1, 0, h / 2], [0, 0, 1, d / 2], [0, 0, -1, d / 2]].map((q, i) => [q[0] + R(i * 3) * wob * 2, q[1] + (i === 3 ? 0 : R(i * 3 + 1) * wob * 2), q[2] + R(i * 3 + 2) * wob * 2, q[3]]);
  for (let k = 0; k < chips; k++) { const sx = R(40 + k) > 0 ? 1 : -1, sy = R(50 + k) > -0.2 ? 1 : -1, sz = R(60 + k) > 0 ? 1 : -1, e = Math.floor((R(70 + k) + 0.5) * 4), n = new THREE.Vector3(e === 1 ? 0 : sx * (0.7 + R(80 + k)), e === 2 ? 0 : sy * (0.7 + R(90 + k)), e === 3 ? 0 : sz * (0.7 + R(95 + k))).normalize(); L.push([n.x, n.y, n.z, Math.abs(n.x) * w / 2 + Math.abs(n.y) * h / 2 + Math.abs(n.z) * d / 2 - Math.min(w, h, d) * (0.08 + 0.16 * (R(100 + k) + 0.5))]); } return hull(L, bev);
}
/** 倒了棱的薄片：浮雕、金饰、甲片。pts 逆时针一圈 [x, y]，厚度沿 z 居中，round 边上的法线揉不揉圆 */
export function plate(pts, dep, bev = 0.03, round = true) {
  const m = pts.length, A = pts.map((p) => new THREE.Vector2(p[0], p[1])); if (THREE.ShapeUtils.area(A) < 0) A.reverse(); const en = A.map((p, i) => { const q = A[(i + 1) % m]; return new THREE.Vector2(q.y - p.y, p.x - q.x).normalize(); }), P = [], N = [], I = []; bev = Math.min(bev, dep / 2);
  const ins = A.map((p, i) => { const a = en[(i + m - 1) % m], b = en[i], h = a.clone().add(b), s = Math.max(0.35, h.lengthSq() / 2); return p.clone().addScaledVector(h, -bev / s); });
  for (const [z, s] of [[dep / 2, 1], [-dep / 2, -1]]) { const o = P.length / 3; for (const p of ins) { P.push(p.x, p.y, z); N.push(0, 0, s); } for (const t of THREE.ShapeUtils.triangulateShape(ins, [])) I.push(o + t[0], o + t[s > 0 ? 1 : 2], o + t[s > 0 ? 2 : 1]); }
  for (let i = 0; i < m; i++) { const j = (i + 1) % m, e = en[i], na = round && e.dot(en[(i + m - 1) % m]) > 0.6 ? e.clone().add(en[(i + m - 1) % m]).normalize() : e, nb = round && e.dot(en[j]) > 0.6 ? e.clone().add(en[j]).normalize() : e, o = P.length / 3, zs = dep / 2 - bev; for (const [p, n] of [[A[i], na], [A[j], nb]]) for (const z of [zs, -zs]) { P.push(p.x, p.y, z); N.push(n.x, n.y, 0); } I.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, i, o, j, j, o, o + 2, m + i, m + j, o + 1, m + j, o + 3, o + 1); }
  return raw(P, I, N);
}
/** 一撮撮毛：L = [{p 根在哪, n 皮面朝哪, d 毛往哪倒, l 多长, w 多宽}]。底下是空的，根要埋进身子里 */
export function tufts(L) {
  const P = [], N = [], I = [], p = new THREE.Vector3(), n = new THREE.Vector3(), d = new THREE.Vector3(), s = new THREE.Vector3(), q = new THREE.Vector3(); for (const t of L) { p.set(...t.p); n.set(...t.n).normalize(); d.set(...t.d).normalize(); s.crossVectors(d, n).normalize(); const o = P.length / 3, w = t.w, l = t.l, add = (a, b, c, e, f, g) => { q.copy(p).addScaledVector(s, a).addScaledVector(n, b).addScaledVector(d, c); P.push(q.x, q.y, q.z); q.copy(n).multiplyScalar(f).addScaledVector(s, e).addScaledVector(d, g).normalize(); N.push(q.x, q.y, q.z); };
    add(-w, -w * 0.3, -w * 0.3, -0.55, 1, -0.1); add(w, -w * 0.3, -w * 0.3, 0.55, 1, -0.1); add(0, w * 0.55, -w * 0.5, 0, 1, -0.35); add(-w * 0.62, w * 0.12, l * 0.5, -0.5, 1, 0.1); add(w * 0.62, w * 0.12, l * 0.5, 0.5, 1, 0.1); add(0, w * 0.5, l * 0.45, 0, 1, 0.1); add(0, w * 0.1 + l * (t.lift ?? 0), l, 0, 0.8, 0.5); add(0, -w * 0.5, l * 0.4, 0, -0.6, 0.2);
    for (const [a, b, c] of [[0, 2, 3], [2, 5, 3], [2, 1, 5], [1, 4, 5], [3, 5, 6], [5, 4, 6], [0, 3, 7], [3, 6, 7], [7, 6, 4], [7, 4, 1]]) I.push(o + a, o + b, o + c); } return raw(P, I, N);
}
/** 单位球上均匀撒 n 个点 */
export const dots = (n, off = 0) => Array.from({ length: n }, (_, i) => { const y = 1 - (i + 0.5) / n * 2, r = Math.sqrt(1 - y * y), a = (i + off) * 2.39996; return [Math.cos(a) * r, y, Math.sin(a) * r]; });
/** 半个球，鼓的那面朝 +z。贴在表面上的眼睛、鼻孔、腮红用它，藏在里头那半省掉 */
export const lens = (ws = 12, hs = 4) => new THREE.SphereGeometry(1, ws, hs, 0, Math.PI * 2, 0, Math.PI * 0.55).rotateX(Math.PI / 2);
/** 左右各来一份 */
export const sym = (...L) => [...L, ...L.map((q) => ({ ...q, mx: !q.mx }))];

const keyOf = (x, y, z) => ((Math.round(x * 500) + 65536) * 131072 + Math.round(y * 500) + 65536) * 131072 + Math.round(z * 500) + 65536;
const E = new THREE.Euler(), Q = new THREE.Quaternion(), M = new THREE.Matrix4(), MX = new THREE.Matrix4().makeScale(-1, 1, 1);
const P = new THREE.Vector3(), S = new THREE.Vector3(), C = new THREE.Color(), C2 = new THREE.Color();

export function merge(parts, { ao = 0 } = {}) {
  const geos = [];
  let total = 0, tris = 0;
  for (const part of parts) {
    if (!part) continue;
    const g = part.flat ? (part.g.index ? part.g.toNonIndexed() : part.g.clone()) : part.g.clone();
    if (part.flat) g.computeVertexNormals();
    const s = part.s ?? 1;
    M.compose(
      P.set(...(part.p ?? [0, 0, 0])),
      Q.setFromEuler(E.set(...(part.r ?? [0, 0, 0]))),
      typeof s === 'number' ? S.set(s, s, s) : S.set(...s),
    );
    if (part.mx) M.premultiply(MX);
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
    const idx = g.index ? Array.from(g.index.array) : Array.from({ length: n }, (_, i) => i);
    if (M.determinant() < 0) for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; } // 翻了个面，绕向也要翻回来
    const pos = g.attributes.position.array, nor = g.attributes.normal.array;
    if (part.paint) for (let i = 0; i < n; i++) { const o = i * 3; C.fromArray(col, o); part.paint(pos[o], pos[o + 1], pos[o + 2], C, nor[o], nor[o + 1], nor[o + 2], i); C.toArray(col, o); }
    const k = pack(part.m), smo = smoothNormals(g); if (k.ink !== 1) for (let i = 0; i < smo.length; i++) smo[i] *= k.ink;
    if (part.inkf) for (let i = 0; i < n; i++) { const q = part.inkf(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); smo[i * 3] *= q; smo[i * 3 + 1] *= q; smo[i * 3 + 2] *= q; }
    const am = new Uint8Array(n * 4), ak = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { am.set(k.mat, i * 4); ak.set(k.kind, i * 4); if (part.sway) ak[i * 4 + 1] = Math.max(0, Math.min(255, part.sway(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]) * 255)); }
    geos.push({ pos, nor, col, smo, am, ak, idx, n });
    total += n; tris += idx.length;
  }
  const out = new THREE.BufferGeometry(), cat = (k, w, T = Float32Array) => { const a = new T(total * w); let o = 0; for (const g of geos) { a.set(g[k], o); o += g[k].length; } return a; }, I = total > 65535 ? new Uint32Array(tris) : new Uint16Array(tris); let o = 0, b = 0;
  for (const g of geos) { for (let i = 0; i < g.idx.length; i++) I[o++] = g.idx[i] + b; b += g.n; }
  const pos = cat('pos', 3), nor = cat('nor', 3), col = cat('col', 3); if (ao) bakeAO(pos, nor, col, I, ao);
  for (const [k, a] of [['position', pos], ['normal', nor], ['color', col], ['aSmooth', cat('smo', 3)]]) out.setAttribute(k, new THREE.BufferAttribute(a, 3));
  out.setAttribute('aMat', new THREE.BufferAttribute(cat('am', 4, Uint8Array), 4, true)); out.setAttribute('aKind', new THREE.BufferAttribute(cat('ak', 4, Uint8Array), 4, true)); out.setIndex(new THREE.BufferAttribute(I, 1));
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}
/** 部件挨着部件的缝里压暗：把模型填成小格子，每个点往外头十几个方向探一探挡没挡住。几毫秒一个，low 档没有屏幕遮蔽也照样有层次 */
function bakeAO(pos, nor, col, I, k) {
  const R = 30, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < pos.length; i++) { lo[i % 3] = Math.min(lo[i % 3], pos[i]); hi[i % 3] = Math.max(hi[i % 3], pos[i]); }
  const cs = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / (R - 2), G = new Uint8Array(R ** 3), at = (x, y, z) => { const i = ((x - lo[0]) / cs + 1) | 0, j = ((y - lo[1]) / cs + 1) | 0, l = ((z - lo[2]) / cs + 1) | 0; return i < 0 || j < 0 || l < 0 || i >= R || j >= R || l >= R ? -1 : (l * R + j) * R + i; };
  for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, e = Math.max(Math.hypot(pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]), Math.hypot(pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2])), n = Math.min(12, Math.ceil(e / cs * 1.5) + 1); for (let u = 0; u <= n; u++) for (let v = 0; v <= n - u; v++) { const x = u / n, y = v / n, z = 1 - x - y, q = at(pos[a] * z + pos[b] * x + pos[c] * y, pos[a + 1] * z + pos[b + 1] * x + pos[c + 1] * y, pos[a + 2] * z + pos[b + 2] * x + pos[c + 2] * y); if (q >= 0) G[q] = 1; } }
  const D = dots(26); for (let i = 0; i < pos.length; i += 3) { const nx = nor[i], ny = nor[i + 1], nz = nor[i + 2]; let hit = 0, all = 0; for (const [x, y, z] of D) { const w = x * nx + y * ny + z * nz; if (w < 0.25) continue; all += w; for (let s = 1.9; s < 7; s += 1.1) { const q = at(pos[i] + (nx * 0.9 + x * s) * cs, pos[i + 1] + (ny * 0.9 + y * s) * cs, pos[i + 2] + (nz * 0.9 + z * s) * cs); if (q < 0) break; if (G[q]) { hit += w * (1 - s / 9); break; } } } const h = Math.min(1, hit / (all || 1) * 1.25) * k; col[i] *= 1 - h * 0.72; col[i + 1] *= 1 - h * 0.78; col[i + 2] *= 1 - h * 0.62; }
}

function smoothNormals(g) {
  const p = g.attributes.position.array, n = g.attributes.normal.array, c = p.length / 3, map = new Map(), id = new Int32Array(c), A = [];
  for (let i = 0; i < c; i++) { const k = keyOf(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); let e = map.get(k); if (e === undefined) { map.set(k, (e = A.length)); A.push(0, 0, 0); } id[i] = e; A[e] += n[i * 3]; A[e + 1] += n[i * 3 + 1]; A[e + 2] += n[i * 3 + 2]; }
  const out = new Float32Array(c * 3); for (let i = 0; i < c; i++) { const e = id[i], l = Math.hypot(A[e], A[e + 1], A[e + 2]) || 1; out[i * 3] = A[e] / l; out[i * 3 + 1] = A[e + 1] / l; out[i * 3 + 2] = A[e + 2] / l; } return out;
}
