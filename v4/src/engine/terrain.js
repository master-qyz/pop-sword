// 浮岛的身子：把格子连成一整座岛。先描出外轮廓（拐角磨圆），草皮沿边翻出去一道厚唇，底下土、岩一圈圈往里收成尖；水边是一道斜岸。
// 地面是一整张平皮，格子深浅、压痕、碎叶全在片元里按"岛内坐标"算，所以格子再多也只有一次绘制。规则说哪儿是格子边，轮廓就在哪儿，只磨圆不挪位。
import * as THREE from 'three';
import { gfxUniforms } from './light.js';
import { rock, turf, ROCK, noise2 } from './bake.js';
import { T, terr } from '../rules.js';
const C = 1.7, clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v), ss = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); }, lerp = (a, b, t) => a + (b - a) * t, D4 = [[0, -1], [1, 0], [0, 1], [-1, 0]];
let NA, NB; const wob = (x, z) => ((NA ??= noise2(24, 5))(x / 31, z / 31) - 0.5) * 2, wob2 = (x, z) => ((NB ??= noise2(32, 15))(x / 17, z / 17) - 0.5) * 2;

/** 描边：inside(x,y) 是里头的格子，tag(x,y,外头x,y) 给每条边打个记号。返回一圈圈的点（格角为原点的米），朝外的法线、走了多远、记号 */
export function trace(w, h, inside, tag, { r = 0.36, rin = 0.3, step = 0.2 } = {}) {
  const E = new Map(), all = []; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (inside(x, y)) D4.forEach(([a, b], d) => { if (inside(x + a, y + b)) return; const s = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]][d], e = { x: s[0], y: s[1], d, tag: tag(x, y, x + a, y + b), cx: x, cy: y }, k = s[0] + ',' + s[1]; (E.get(k) ?? E.set(k, []).get(k)).push(e); all.push(e); });
  const loops = [], DX = [1, 0, -1, 0], DY = [0, 1, 0, -1]; // 顺时针走，里头在右手边；两格只碰个角时往右拐，各归各的圈
  for (const e0 of all) { if (e0.used) continue; const L = []; let e = e0; while (e && !e.used) { e.used = true; L.push(e); const c = E.get(e.x + DX[e.d] + ',' + (e.y + DY[e.d])) ?? []; e = c.find((q) => !q.used && q.d === ((e.d + 1) & 3)) ?? c.find((q) => !q.used && q.d === e.d) ?? c.find((q) => !q.used); } loops.push(L); }
  return loops.map((L) => {
    const P = [], n = L.length; let s = 0; const N = (d) => [DY[d], -DX[d]], turn = (i) => { const a = L[i % n], b = L[(i + 1) % n], t = (b.d - a.d + 4) & 3; return t === 0 ? 0 : t === 1 ? 1 : -1; }, rad = (i) => { const t = turn(i); if (!t) return 0; const m = L[i % n].tag !== L[(i + 1) % n].tag; return t > 0 ? (m ? 0.1 : r) : rin; };
    const add = (x, z, nx, nz, e) => { const q = P.at(-1); if (q) s += Math.hypot(x - q.x, z - q.z); P.push({ x, z, nx, nz, s, tag: e.tag, cx: e.cx, cy: e.cy }); };
    for (let i = 0; i < n; i++) { const e = L[i], ra = rad((i + n - 1) % n), rb = rad(i), [nx, nz] = N(e.d), dx = DX[e.d], dz = DY[e.d], ax = e.x * C, az = e.y * C, len = C - ra - rb, m = Math.max(1, Math.round(len / step)); for (let k = 0; k < m; k++) { const t = ra + len * k / m; add(ax + dx * t, az + dz * t, nx, nz, e); } const t = turn(i); if (t) { const b = L[(i + 1) % n], [mx, mz] = N(b.d), cx = ax + dx * (C - rb) - nx * rb * t, cz = az + dz * (C - rb) - nz * rb * t, K = rb > 0.2 ? 5 : 2; for (let k = 0; k < K; k++) { const f = (k / K) * Math.PI / 2, a = Math.cos(f), c = Math.sin(f), ux = nx * a + mx * c, uz = nz * a + mz * c; add(cx + ux * rb * t, cz + uz * rb * t, ux, uz, k < K / 2 ? e : b); } } }
    const f = P[0], q = P.at(-1); P.len = s + Math.hypot(f.x - q.x, f.z - q.z); let A = 0; P.forEach((p, i) => { const o = P[(i + 1) % P.length]; A += p.x * o.z - o.x * p.z; }); P.area = A / 2; return P; // 面积正的是外圈，负的是窟窿
  });
}
/** 沿一圈数值抹匀 */
const smear = (a, k) => { let b = a; for (let j = 0; j < k; j++) b = b.map((v, i) => (b[(i + b.length - 1) % b.length] + v * 2 + b[(i + 1) % b.length]) / 4); return b; };
/** 三角形汤：几段几何拼一个 */
class Soup {
  constructor(keys) { this.k = keys; this.d = Object.fromEntries(Object.keys(keys).map((k) => [k, []])); this.i = []; this.n = 0; }
  v(o) { for (const k in this.k) this.d[k].push(...o[k]); return this.n++; }
  tri(a, b, c) { this.i.push(a, b, c); }
  geo() { const g = new THREE.BufferGeometry(); for (const k in this.k) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(this.d[k]), this.k[k])); g.setIndex(this.n > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.i), 1) : new THREE.BufferAttribute(new Uint16Array(this.i), 1)); g.computeBoundingSphere(); g.computeBoundingBox(); return g; }
}
/** 一圈轮廓 × 一条竖剖面 = 一张帘子。at(j, i) → [往外多少, y, 附带的…]；closed 首尾相接。法线照网格现算；朝镜头背面的扔掉 */
function curtain(S, P, M, at, extra, closed = true, cull = true) {
  const n = P.length, pos = [], ex = []; for (let i = 0; i < n; i++) for (let j = 0; j < M; j++) { const p = P[i], q = at(j, i); pos.push([p.x + p.nx * q[0], q[1], p.z + p.nz * q[0]]); ex.push(q); }
  const I = (i, j) => (closed ? (i + n) % n : clamp(i, 0, n - 1)) * M + clamp(j, 0, M - 1), id = new Array(pos.length);
  for (let i = 0; i < n; i++) for (let j = 0; j < M; j++) { const a = pos[I(i + 1, j)], b = pos[I(i - 1, j)], c = pos[I(i, j - 1)], d = pos[I(i, j + 1)], u = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], v = [d[0] - c[0], d[1] - c[1], d[2] - c[2]]; let nx = v[1] * u[2] - v[2] * u[1], ny = v[2] * u[0] - v[0] * u[2], nz = v[0] * u[1] - v[1] * u[0], l = Math.hypot(nx, ny, nz); const p = P[i]; if (l < 1e-6) { nx = p.nx; ny = 0; nz = p.nz; l = 1; } else if (nx * p.nx + nz * p.nz + ny * 0.8 < 0) l = -l; id[i * M + j] = [nx / l, ny / l, nz / l]; }
  const vi = id.map((N, k) => S.v({ position: pos[k], normal: N, ...extra(ex[k], P[(k / M) | 0], k % M, (k / M) | 0) }));
  for (let i = 0; i < (closed ? n : n - 1); i++) { const i2 = (i + 1) % n; if (cull && P[i].nz < -0.55 && P[i2].nz < -0.55) continue; for (let j = 0; j < M - 1; j++) { const a = i * M + j, b = i2 * M + j, c = a + 1, d = b + 1; S.tri(vi[a], vi[b], vi[c]); S.tri(vi[b], vi[d], vi[c]); } }
}
const inPoly = (P, x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (P[i].z > z !== P[j].z > z && x < (P[j].x - P[i].x) * (z - P[i].z) / (P[j].z - P[i].z) + P[i].x) c = !c; return c; };

const LIP = [[-0.2, 0], [-0.08, 0.012], [0.02, 0.004], [0.085, -0.045], [0.115, -0.12], [0.1, -0.2], [0.03, -0.25], [-0.08, -0.25]], BANK = [[-0.2, 0], [-0.11, 0.004], [-0.04, -0.012], [0.02, -0.05], [0.06, -0.12], [0.1, -0.22], [0.15, -0.38], [0.2, -0.6]];
/**
 * 造一座岛的几何。kind(x,y) → 'land' | 'pool' | null（null 是空）。hang(x,y) 那格水往外淌（朝镜头那边是空的）。
 * 返回 { top 草皮和水边, body 土和石头, rim 外圈的点（挂藤蔓用） }，坐标都以格子左上角为原点
 */
export function buildLand(w, h, kind, { deep = 1, seed = 1 } = {}) {
  const top = new Soup({ position: 3, normal: 3, aG: 4 }), body = new Soup({ position: 3, normal: 3, aB: 4 }), rk = rock(), land = (x, y) => kind(x, y) === 'land', solid = (x, y) => !!kind(x, y);
  // —— 草皮：平顶 + 翻出去的厚唇（靠空的那边）或者斜岸（靠水那边）
  const loops = trace(w, h, land, (x, y, a, b) => (kind(a, b) === 'pool' ? 1 : 0)); for (const P of loops) { P.w = smear(P.map((p) => p.tag), 2); for (const p of P) { const k = wob(p.x + seed * 3.1, p.z) * 0.045; p.x += p.nx * k; p.z += p.nz * k; } }
  for (const O of loops) if (O.area > 0) { const holes = loops.filter((q) => q.area < 0 && inPoly(O, q[0].x - q[0].nx * 0.2, q[0].z - q[0].nz * 0.2)), R = (P) => P.map((p) => new THREE.Vector2(p.x - p.nx * 0.2, p.z - p.nz * 0.2)), c = R(O), hs = holes.map(R), F = THREE.ShapeUtils.triangulateShape(c, hs), V = [c, ...hs].flat().map((p) => top.v({ position: [p.x, 0, p.y], normal: [0, 1, 0], aG: [p.x, p.y, 0, 0] })); for (const [a, b, d] of F) { const p = [c, ...hs].flat(), A = p[a], B = p[b], D = p[d]; if ((B.x - A.x) * (D.y - A.y) - (B.y - A.y) * (D.x - A.x) > 0) top.tri(V[a], V[d], V[b]); else top.tri(V[a], V[b], V[d]); } }
  for (const P of loops) curtain(top, P, 8, (j, i) => { const p = P[i], k = P.w[i], fat = 1 + 0.28 * wob2(p.x * 1.3, p.z * 1.3), drip = j > 3 ? Math.max(0, wob2(p.x * 3.1 + 5, p.z * 3.1)) * 0.17 * (j - 3) / 3 : 0, a = LIP[j], b = BANK[j]; return [lerp(a[0] * (j > 1 ? fat : 1), b[0], k), lerp(a[1] * fat - drip, b[1], k), j / 7, k]; }, (q, p) => ({ aG: [p.x - p.nx * 0.16, p.z - p.nz * 0.16, q[2], q[3]] }), true, false);
  // —— 身子：沿"有东西的格子"外圈一道道往里收
  const rims = trace(w, h, solid, (x, y) => (kind(x, y) === 'pool' ? 1 : 0)), M = 16;
  for (const P of rims) { P.w = smear(P.map((p) => p.tag), 1); const rep = Math.max(1, Math.round(P.len / ROCK)), U = rep / P.len, ph = wob(seed, 3) * 3; for (const p of P) { const k = wob(p.x + seed * 3.1, p.z) * 0.045; p.x += p.nx * k; p.z += p.nz * k; }
    const dep = smear(P.map((p) => { const a = wob(p.x * 1.6 + seed, p.z * 1.6 + 9), b = wob2(p.x * 1.9, p.z * 1.9 + seed); return (3.1 + a * 1.0 + b * 0.8) * deep; }), 2), hole = P.area < 0;
    curtain(body, P, M, (j, i) => { const p = P[i], D = hole ? 2.4 : dep[i], t = j / (M - 1), k = P.w[i], y0 = lerp(-0.2, p.nz > 0.6 ? -0.27 : -0.13, k); let y = lerp(y0, -D, t ** 1.12), o; const soil = ss(0.95, 0.5, -y), u = p.s * U + ph, v = -y / ROCK, z = wob(p.x * 1.1 + 4, p.z * 1.1), led = 0.8 + 0.18 * z; o = lerp(-0.12, 0, ss(0, 0.12, t)) + (rk.at(u, v) - 0.55) * lerp(0.42, 0.1, soil) * ss(0.02, 0.14, t) * ss(1, 0.86, t); o += (0.13 + 0.09 * z) * ss(led - 0.1, led + 0.12, -y) - 0.12 * ss(led + 0.75, led + 1.0, -y) + 0.04 * (1 - soil) * Math.sin(y * 5.5 + z * 5) - ss(0.42, 1, t) ** 1.3 * 0.72; if (k > 0.3 && j < 3) o = [-0.2, -0.02, 0.05][j] * k + o * (1 - k) * (j ? 1 : 0); return [Math.max(o, -0.74), y, u, v]; }, (q, p, j, i) => ({ aB: [q[2], q[3], -q[1], P.w[i]] }), true, true);
  }
  // —— 底下垂着的石头尖：离边越远垂得越深，从前沿底下露出一层层的影子
  const dist = (x, y) => { let d = 9; for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) if (!solid(x + i, y + j)) d = Math.min(d, Math.max(Math.abs(i), Math.abs(j))); return d; }, nA = (x, y) => (wob(x * 5.3 + seed, y * 7.7) + 1) / 2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { if (!solid(x, y)) continue; const d = dist(x, y), q = nA(x, y); if (d > 1 && q < 0.42) continue; let f = 0; while (solid(x, y + f + 1)) f++; const L = (d < 2 ? 2.1 + q * 1.9 : 2.4 + d * 1.7 + q * 2.6) * deep + 1.2, R = (d < 2 ? 0.74 : 1.0 + q * 0.8); if (-0.49 * (L + 0.6) + 0.87 * (f + 0.5) * C > -0.95) continue; // 前头还隔着好几格，垂下来也看不见的不造
    const cx = (x + 0.5) * C + (q - 0.5) * 0.4, cz = (y + 0.5) * C - (d < 2 ? 0.1 : 0), sg = 12, rg = 9, Q = []; for (let i = 0; i < sg; i++) { const a = i / sg * Math.PI * 2; Q.push({ x: cx, z: cz, nx: Math.cos(a), nz: Math.sin(a), s: i / sg }); } const lx = wob2(x * 3, y * 5) * 0.5, ph = q * 7;
    for (const p of Q) p.L = 0.85 + 0.3 * wob2(p.nx * 3 + x, p.nz * 3 + y); curtain(body, Q, rg, (j, i) => { const t = j / (rg - 1), p = Q[i], yy = -0.8 - t * L, u = p.s + ph, v = -yy / ROCK; let r = R * p.L * (1 - t) ** 0.8 * (1 + (rk.at(u, v) - 0.5) * 0.7); if (j === rg - 1) r = 0.02; return [r, yy, u, v, lx * t * t]; }, (q, p) => ({ aB: [q[2], q[3], -q[1], 0] }), true, true); }
  return { top: top.geo(), body: body.geo(), rims, loops };
}

const PX = 8; /* 场图：每格 8 个像素，外圈多留一格 */
/** 一座岛的两张小图。field：离各种边多远（r 离空的边、g 水岸正负、b 石头地正负、a 冰正负）；cells：每格一像素（r 割短 g 压倒 b 往哪边倒 a 冻没冻） */
export class Fields {
  constructor(lv, s) { const W = this.W = (lv.w + 2) * PX, H = this.H = (lv.h + 2) * PX; this.lv = lv; this.fd = new Uint8Array(W * H * 4); const t = this.field = new THREE.DataTexture(this.fd, W, H); t.minFilter = t.magFilter = THREE.LinearFilter; this.cd = new Uint8Array(lv.w * lv.h * 4); const c = this.cells = new THREE.DataTexture(this.cd, lv.w, lv.h); c.minFilter = c.magFilter = THREE.NearestFilter; this.bake(s); c.needsUpdate = true; }
  /** 地形变了（冻水、化冰）重算 */
  bake(s) {
    const { lv, W, H, fd } = this, near = (px, py, f) => { let m = 1; const cx = Math.floor(px), cy = Math.floor(py); for (let j = cy - 1; j <= cy + 1; j++) for (let i = cx - 1; i <= cx + 1; i++) if (f(i, j)) { const dx = Math.max(i - px, 0, px - i - 1), dy = Math.max(j - py, 0, py - j - 1), d = Math.hypot(dx, dy); if (d < m) m = d; } return m; }, at = (x, y) => terr(lv, s, x, y);
    const isV = (x, y) => at(x, y) === T.void, isW = (x, y) => at(x, y) === T.water, isS = (x, y) => { const t = at(x, y); return t !== T.water && t !== T.void; }, isR = (x, y) => { const t = at(x, y); return t === T.rock || t === T.door; }, notR = (x, y) => !isR(x, y), isI = (x, y) => at(x, y) === T.ice, notI = (x, y) => !isI(x, y);
    for (let j = 0, o = 0; j < H; j++) for (let i = 0; i < W; i++, o += 4) { const x = (i + 0.5) / PX - 1, y = (j + 0.5) / PX - 1, cx = Math.floor(x), cy = Math.floor(y); fd[o] = near(x, y, isV) * 255; fd[o + 1] = isS(cx, cy) ? 127 - near(x, y, isW) * 127 : 128 + near(x, y, isS) * 127; fd[o + 2] = isR(cx, cy) ? 128 + near(x, y, notR) * 127 : 127 - near(x, y, isR) * 127; fd[o + 3] = isI(cx, cy) ? 128 + near(x, y, notI) * 127 : 127 - near(x, y, isI) * 127; } this.field.needsUpdate = true;
    for (let y = 0; y < lv.h; y++) for (let x = 0; x < lv.w; x++) this.cd[(y * lv.w + x) * 4 + 3] = isI(x, y) ? 255 : 0; this.cells.needsUpdate = true;
  }
  dispose() { this.field.dispose(); this.cells.dispose(); }
}
const col = (h) => ({ value: new THREE.Color(h) });
/** 一座岛的一套地表 uniform，草、水、花都并进同一份 */
export const landUniforms = (lv, F, B, pale) => ({ uField: { value: F.field }, uCells: { value: F.cells }, uDim: { value: new THREE.Vector4(lv.w, lv.h, 1 / (lv.w + 2), 1 / (lv.h + 2)) }, uMode: { value: B.mode }, uTa: col(B.ta), uTb: col(B.tb), uTc: col(B.tc), uTip: col(B.tip), uSoilA: col(B.soil[0]), uSoilB: col(B.soil[1]), uRk0: col(B.rock[0]), uRk1: col(B.rock[1]), uRk2: col(B.rock[2]), uBank: col(B.bank), uTrim: col(B.trim), uMoss: col(B.moss), uWetA: col(B.wet[0]), uWetB: col(B.wet[1]), uRock: { value: rock().tex }, uTurf: { value: turf() }, uPale: pale });
/** 地表颜色：地面和草叶共用，草根才跟地皮融在一起。p 岛内坐标（米） */
export const TURF = /* glsl */`
uniform sampler2D uField; uniform vec4 uDim; uniform vec3 uTa, uTb, uTc, uTip; uniform float uMode; uniform vec4 uPale;
vec4 field(vec2 p) { return texture(uField, (p / 1.7 + 1.0) * uDim.zw); }
vec3 turfC(vec2 p, vec4 f) { vec2 id = floor(p / 1.7); float odd = 0.38 + 0.24 * mod(id.x + id.y, 2.0); vec4 a = gfxNoise(vec3(p * 0.05, 0.3)), b = gfxNoise(vec3(p * 0.19, 0.7)); float m = a.r * 0.6 + b.r * 0.4; vec3 c = mix(uTa, uTb, odd); c = mix(c, c * uTc / max(mix(uTa, uTb, 0.5), 0.02), smoothstep(0.42, 0.78, m) * 0.55); c *= 0.93 + 0.16 * smoothstep(0.62, 0.3, m); return mix(c, c * 1.12 + uTc * 0.05, smoothstep(0.35, 0.0, f.r) * 0.6); }
`;
const VS = (a) => /* glsl */`attribute vec4 ${a}; varying vec4 vA; varying vec3 vW, vN; varying vec3 vL; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vL = position; vN = normal; vA = ${a}; gl_Position = projectionMatrix * viewMatrix * w; }`;
const END = /* glsl */`
  float fk = gfxFogK(vW); L.rgb = mix(L.rgb, gfxFogC(vW), fk); L.rgb = mix(L.rgb, uPale.rgb, uPale.w); gl_FragColor = vec4(L.rgb, L.a * (1.0 - fk) * (1.0 - uPale.w));
  #include <gfx_out>
}`;
const TOPF = /* glsl */`
varying vec4 vA; varying vec3 vW, vN, vL; uniform sampler2D uTurf, uRock, uCells; uniform vec3 uBank, uTrim, uMoss, uSoilA;
#include <gfx_pars>
${TURF}
void main() {
  vec2 p = vA.xy, q = p / 1.7, id = floor(q), f = fract(q); vec4 F = field(p); vec3 N = normalize(vN), c; float t = vA.z, wet = vA.w, rough = 0.92, sss = 0.35, ao = 1.0;
  vec4 nz = gfxNoise(vec3(vL.xz * 0.9, 0.1)); vec2 e2 = (0.5 - abs(f - 0.5)) * 1.7 + (nz.gb) * 0.012; float e = min(e2.x, e2.y); vec2 gd = e2.x < e2.y ? vec2(sign(f.x - 0.5), 0.0) : vec2(0.0, sign(f.y - 0.5)); float flatK = smoothstep(0.7, 0.98, N.y) * (1.0 - smoothstep(0.02, 0.2, t));
  float inner = smoothstep(0.02, 0.12, F.r) * smoothstep(0.5, 0.44, F.g); float groove = flatK * inner;
  vec2 gx = dFdx(vL.xz), gy = dFdy(vL.xz); /* 底下几处贴图在分支里采，梯度得先在外头算好，不然分界线上会冒一圈花点 */
  float stone = smoothstep(0.46, 0.54, F.b + (nz.r - 0.5) * 0.16) * (1.0 - wet);
  c = turfC(p, F);
  if (uMode < 0.5) { /* 草皮 */
    vec4 cl = texelFetch(uCells, ivec2(clamp(id, vec2(0.0), uDim.xy - 1.0)), 0); float mow = cl.r * groove * smoothstep(0.86, 0.62, length((f - 0.5) * 1.7) + (nz.r - 0.5) * 0.7); /* 割过的：一圈浅色草茬 */
    vec4 s = texture(uTurf, vL.xz / 3.4 + vL.y * 0.4); vec2 g = s.gb * 2.0 - 1.0; c *= 0.7 + 0.42 * s.r + 0.1 * s.a; c = mix(c, uTip, smoothstep(0.72, 1.0, s.r) * 0.16 * s.a); vec2 sq = vL.xz * 8.0 + nz.gb * 1.6 + s.gb * 0.8, sc = floor(sq), st = fract(sq) - 0.5 + (fract(sin(vec2(dot(sc, vec2(12.98, 78.2)), dot(sc, vec2(39.3, 11.1)))) * 43758.5) - 0.5) * 0.55; c = mix(c, mix(turfC(p, F), uTip, 0.34 + 0.2 * s.r) * (0.82 + 0.3 * smoothstep(0.3, 0.1, length(st))), mow * 0.75); N = normalize(N + vec3(-g.x, 0.0, -g.y) * 0.34 * (1.0 - 0.7 * mow)); c *= mix(vec3(0.66, 0.78, 0.8), vec3(1.0), smoothstep(-0.2, 0.75, N.y)); c = mix(c, uTip * c * 1.5, smoothstep(0.1, 0.35, t) * smoothstep(0.75, 0.4, t) * 0.35 * (1.0 - wet));
  } else if (uMode < 1.5) { /* 雪 */
    vec4 a = gfxNoise(vec3(vL.xz * 0.22, 0.4)), s = texture(uTurf, vL.xz / 6.1); N = normalize(N + vec3(a.g + nz.g * 0.6, 0.0, a.a + nz.a * 0.6) * 0.16); c *= 0.95 + 0.07 * nz.r; sss = 0.55; rough = 0.62; vec3 h = fract(sin(vec3(dot(floor(vL.xz * 26.0), vec2(12.98, 78.2)))) * vec3(43758.5, 22578.1, 19642.3)); c += step(0.985, h.x) * smoothstep(0.34, 0.12, length(fract(vL.xz * 26.0) - 0.5)) * pow(max(0.0, sin(h.y * 40.0 + dot(cameraPosition.xz + vW.xz, vec2(0.7)) * 2.0)), 8.0) * uSunCol * 1.6;
  } else if (uMode < 2.5) { /* 沙：风吹出来的细垄 */
    vec4 a = gfxNoise(vec3(vL.xz * 0.12, 0.8)); float w = dot(vL.xz, vec2(0.45, 0.9)) * 13.0 + a.r * 14.0 + nz.r * 1.6, k = smoothstep(0.35, 0.7, a.a * 0.5 + 0.5); N = normalize(N + vec3(0.45, 0.0, 0.9) * cos(w) * 0.3 * (0.45 + 0.55 * k) + vec3(nz.g, 0.0, nz.a) * 0.08); c *= 0.92 + 0.075 * sin(w) + 0.06 * nz.r; float gr = fract(sin(dot(floor(vL.xz * 60.0), vec2(12.98, 78.2))) * 43758.5); c *= 0.965 + 0.07 * gr; sss = 0.15;
  } else { /* 石板：一格一块，磨圆了边，缝里长苔 */
    vec4 s = texture(uRock, vL.xz / 5.1 + id * 0.37); vec2 g = s.gb * 2.0 - 1.0; float hsh = fract(sin(dot(id, vec2(12.98, 78.2))) * 43758.5); c *= (0.86 + 0.24 * hsh) * (0.8 + 0.34 * s.r) ; N = normalize(N + vec3(-g.x, 0.0, -g.y) * 0.13); rough = 0.8; sss = 0.0; float mo = smoothstep(0.62, 0.8, nz.r * 0.55 + smoothstep(0.24, 0.0, e) * 0.5 * inner + (1.0 - F.r) * 0.25 + smoothstep(0.1, 0.5, t) * 0.4); vec4 m = texture(uTurf, vL.xz / 3.4); c = mix(c, uMoss * (0.6 + 0.6 * m.r), mo * 0.9); 
  }
  /* 石头和门脚下那格：露出夯实的石地 */
  if (stone > 0.0) { vec4 s = textureGrad(uRock, vL.xz / 3.3 + 0.2, gx / 3.3, gy / 3.3); vec2 g = s.gb * 2.0 - 1.0; vec3 k = uTrim * (0.66 + 0.5 * s.r) * (0.9 + 0.2 * s.a); c = mix(c, k, stone); N = normalize(N + vec3(-g.x, 0.0, -g.y) * 0.3 * stone); ao *= 1.0 - 0.25 * stone * (1.0 - stone) * 4.0; sss *= 1.0 - stone; }
  /* 格子的压痕：中间一道浅沟，两边各鼓一点。石板的缝深些 */
  float wd = uMode > 2.5 ? 0.075 : 0.06, gv = (1.0 - smoothstep(0.0, wd, e)) * groove, sh = (1.0 - smoothstep(wd * 0.6, wd * 2.6, e)) * groove; c *= 1.0 - gv * (uMode < 0.5 ? 0.36 : uMode < 1.5 ? 0.38 : uMode < 2.5 ? 0.4 : 0.5); c *= uMode > 0.5 && uMode < 1.5 ? mix(vec3(1.0), vec3(0.86, 0.94, 1.06), sh * 0.6) : vec3(1.0 - 0.07 * sh); N = normalize(N + vec3(gd.x, 0.0, gd.y) * sh * (1.0 - gv) * (uMode > 2.5 ? 0.55 : 0.4));
  /* 水边：草皮收住，露出一圈浅色的沿，越往水里越湿越深 */
  if (wet > 0.01) { mat2 R2 = mat2(0.8, -0.6, 0.6, 0.8); vec4 s = textureGrad(uRock, R2 * vL.xz / 2.2, R2 * gx / 2.2, R2 * gy / 2.2); float k = wet * smoothstep(0.1, 0.24, t + (nz.r - 0.5) * 0.12); vec3 b = uBank * (0.72 + 0.4 * s.r) * mix(1.0, 0.45, smoothstep(0.5, 0.85, t)); c = mix(c, b, k); rough = mix(rough, mix(0.85, 0.35, smoothstep(0.45, 0.7, t)), k); sss *= 1.0 - k; }
  ao *= mix(1.0, 0.45, smoothstep(0.55, 1.0, t) * (1.0 - wet));
  GfxS s; s.c = c * ao; s.n = N; s.g = normalize(vN); s.rough = rough; s.metal = 0.0; s.sss = sss; s.coat = 0.0; s.rim = 0.12; vec4 L = gfxLight(s, vW);
${END}`;
const BODYF = /* glsl */`
varying vec4 vA; varying vec3 vW, vN, vL; uniform sampler2D uTurf, uRock; uniform vec3 uSoilA, uSoilB, uRk0, uRk1, uRk2, uMoss, uBank; uniform vec4 uPale; uniform float uMode;
#include <gfx_pars>
void main() {
  vec3 G = normalize(vN), N = G, T1 = normalize(vec3(G.z, 0.0, -G.x) + 1e-5), B1 = cross(G, T1); float d = vA.z; vec4 a = gfxNoise(vL * 0.33), b = gfxNoise(vL * 1.4), h = gfxNoise(vL * 3.7); float fz = (h.r - 0.5) * 0.6 + (h.g + b.g) * 0.16; vec4 s = texture(uRock, vA.xy), s2 = texture(uRock, vA.xy * 2.63 + 0.31); vec2 g = s.gb * 2.0 - 1.0, g2 = s2.gb * 2.0 - 1.0;
  float ln = 0.72 + (a.r - 0.5) * 0.7 + (s.r - 0.5) * 0.35, so = smoothstep(ln + 0.055, ln - 0.035, d + fz * 0.16) * (1.0 - vA.w); /* 上头一层土，往下露出石头，交界参差 */
  float band = sin((d + a.r * 0.8 + s.a * 0.12) * 7.0) * 0.5 + 0.5; vec3 r = mix(uRk0, uRk1, 0.22 + 0.62 * s.r + 0.16 * (b.r - 0.5)); r = mix(r, r * uRk2 / max(uRk1, 0.05), smoothstep(0.45, 0.9, band * 0.6 + s.a * 0.5)); r *= mix(0.4, 1.0, smoothstep(0.08, 0.5, s.r)) * (0.8 + 0.34 * s.a); r += uRk1 * 0.16 * smoothstep(0.6, 0.85, s.r);
  vec3 e = mix(uSoilA, uSoilB, smoothstep(0.2, 1.1, d + b.r * 0.3)); e *= 0.72 + 0.5 * b.r; float peb = step(0.72, s2.a) * smoothstep(0.42, 0.62, s2.r); e = mix(e, mix(uRk0, uRk1, 0.7) * (0.7 + 0.5 * s2.r), peb * 0.85); e *= 0.94 + 0.1 * sin((d + b.r * 0.1) * 34.0);
  vec3 c = mix(r, e, so); vec2 n2 = mix(g * 0.95 + g2 * 0.2, g2 * 0.55 * peb + b.gb * 0.3, so); N = normalize(G + (T1 * -n2.x + B1 * n2.y) * vec3(1.0)); 
  float ms = smoothstep(uMode == 1.0 ? 0.4 : 0.52, uMode == 1.0 ? 0.85 : 0.7, fz * (uMode == 1.0 ? 0.1 : 0.3) + G.y * 0.8 + N.y * (uMode == 1.0 ? 0.6 : 0.3) + (b.r - 0.5) * (uMode == 1.0 ? 0.3 : 0.7) + (a.r - 0.5) * 0.4) * smoothstep(1.9, 0.9, d) * smoothstep(0.4, 0.7, d); c = mix(c, uMoss * (0.36 + 0.5 * b.r + 0.4 * h.r), ms * (uMode == 1.0 ? 0.7 : 0.9)); c *= mix(1.0, 0.5, smoothstep(0.5, 0.18, d) * (1.0 - vA.w)); /* 草皮的唇压着，紧底下暗 */
  if (vA.w > 0.5) c = mix(c, uBank * (0.6 + 0.5 * s2.r), smoothstep(0.5, 0.2, d)); 
  GfxS q; q.c = c; q.n = N; q.g = G; q.rough = 0.9; q.metal = 0.0; q.sss = 0.0; q.coat = 0.0; q.rim = 0.25; vec4 L = gfxLight(q, vW); L.rgb += c * uSkyLow * smoothstep(0.5, 3.0, d) * 0.7; /* 云海从底下托着一点亮 */
${END}`;
/** 两张皮的材质。u 是 landUniforms 给的那份 */
export const topMat = (u) => new THREE.ShaderMaterial({ uniforms: gfxUniforms(u), vertexShader: VS('aG'), fragmentShader: TOPF });
export const bodyMat = (u) => new THREE.ShaderMaterial({ uniforms: gfxUniforms(u), vertexShader: VS('aB'), fragmentShader: BODYF });
export { C, trace as outline, wob, wob2, ss, inPoly };
