// 开局时在 CPU 上算好的几张四方连续贴图：岩面、草皮、冰裂和水底光纹、云海。都只算一次，之后每处顶多采两三下。
// 每张四个通道各有用处，写在各自函数头上。坡度一律存成 0.5 为平，着色器里 *2-1。
import * as THREE from 'three';
const f = (t) => t * t * (3 - 2 * t), clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v), ss = (a, b, v) => f(clamp((v - a) / (b - a)));
const rnd = (seed) => { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
/** 首尾相接的平滑噪声，u v 都是 0..1 一圈，P 是一圈几格 */
export function noise2(P, seed) { const R = rnd(seed), g = Float32Array.from({ length: P * P }, R); return (u, v) => { const a = (u - Math.floor(u)) * P, b = (v - Math.floor(v)) * P, i = a | 0, j = b | 0, x = f(a - i), y = f(b - j), i1 = (i + 1) % P, j1 = (j + 1) % P, p = g[(j % P) * P + (i % P)], q = g[(j % P) * P + i1], r = g[j1 * P + (i % P)], s = g[j1 * P + i1]; return p + (q - p) * x + (r - p) * y + (p - q - r + s) * x * y; }; }
/** 首尾相接的碎块图：nx×ny 个乱点，返回最近、次近的距离（单位：米，W×H 米一圈），o 里带块号和离块心多远 */
function shards(nx, ny, W, H, seed, jit = 0.85) {
  const R = rnd(seed), px = new Float32Array(nx * ny), py = new Float32Array(nx * ny); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { px[j * nx + i] = (i + 0.5 + (R() - 0.5) * jit + (j & 1 ? 0.25 : -0.25)) * W / nx; py[j * nx + i] = (j + 0.5 + (R() - 0.5) * jit) * H / ny; }
  const o = { a: 0, b: 0, id: 0, dx: 0, dy: 0 }; return (x, y) => { const ci = Math.floor(x / W * nx), cj = Math.floor(y / H * ny); let a = 1e9, b = 1e9; for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) { const ii = ((i % nx) + nx) % nx, jj = ((j % ny) + ny) % ny, k = jj * nx + ii, dx = x - px[k] - (i - ii) / nx * W, dy = y - py[k] - (j - jj) / ny * H, d = dx * dx + dy * dy; if (d < a) { b = a; a = d; o.id = k; o.dx = dx; o.dy = dy; } else if (d < b) b = d; } o.a = Math.sqrt(a); o.b = Math.sqrt(b); return o; };
}
function tex(S, d) { const t = new THREE.DataTexture(d, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; }
/** 高低图 → 存坡度。m 一格像素多少米，k 坡度 1 存成多少 */
function slopes(h, S, m, k, put) { const d = new Uint8Array(S * S * 4), at = (x, y) => h[((y + S) % S) * S + ((x + S) % S)]; for (let y = 0, o = 0; y < S; y++) for (let x = 0; x < S; x++, o += 4) { d[o + 1] = clamp(0.5 + (at(x + 1, y) - at(x - 1, y)) / (2 * m) * k * 0.5) * 255; d[o + 2] = clamp(0.5 + (at(x, y + 1) - at(x, y - 1)) / (2 * m) * k * 0.5) * 255; put(d, o, x, y, h[y * S + x]); } return d; }
const once = (fn) => { let v; return () => (v ??= fn()); };

/** 岩面，5.1 米一圈：大块石头挤在一起，每块歪着，缝里凹进去。r 高低 gb 坡度 a 每块一个乱数。CPU 上也留一份高低，悬崖的网格照着凸 */
export const ROCK = 5.1;
export const rock = once(() => {
  const S = 256, h = new Float32Array(S * S), id = new Float32Array(S * S), W = ROCK, big = shards(5, 7, W, W, 11), sm = shards(13, 17, W, W, 29), n1 = noise2(6, 3), n2 = noise2(14, 8), R = rnd(77), L = Array.from({ length: 35 }, () => [R(), R() - 0.5, R() - 0.5, R()]), Q = Array.from({ length: 221 }, () => [R() - 0.5, R() - 0.5, R()]);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const u = x / S, v = y / S, wx = (n1(u, v) - 0.5) * 0.5 + (n2(u, v) - 0.5) * 0.12, wy = (n1(u + 0.4, v + 0.2) - 0.5) * 0.36, X = u * W + wx, Y = v * W + wy; let q = big(((X % W) + W) % W, ((Y % W) + W) % W); const l = L[q.id], e = ss(0, 0.16, q.b - q.a); let z = l[0] * 0.13 + (l[1] * q.dx + l[2] * q.dy) * 0.3; z = z * (0.55 + 0.45 * e) - 0.13 * (1 - e); id[y * S + x] = l[3]; q = sm(((X % W) + W) % W, ((Y % W) + W) % W); const c = Q[q.id], e2 = ss(0, 0.07, q.b - q.a); z += (c[0] * q.dx + c[1] * q.dy) * 0.22 * (c[2] > 0.4 ? 1 : 0.2) - 0.025 * (1 - e2) * (c[2] > 0.5 ? 1 : 0.15); h[y * S + x] = z; }
  let lo = 9, hi = -9; for (const v of h) { lo = Math.min(lo, v); hi = Math.max(hi, v); } const d = slopes(h, S, W / S, 0.75, (d, o, x, y, z) => { d[o] = (z - lo) / (hi - lo) * 255; d[o + 3] = id[y * S + x] * 255; });
  const at = (u, v) => { const x = ((Math.floor(u * S) % S) + S) % S, y = ((Math.floor(v * S) % S) + S) % S; return d[(y * S + x) * 4] / 255; }; return { tex: tex(S, d), at };
});
/** 草皮，3.4 米一圈：几千片草叶一笔一笔叠上去。r 高低 gb 坡度 a 每片一个乱数 */
export const turf = once(() => {
  const S = 512, m = 3.4 / S, h = new Float32Array(S * S), id = new Float32Array(S * S), R = rnd(5), flow = noise2(5, 21);
  for (let i = 0; i < 5200; i++) { const x0 = R() * S, y0 = R() * S, a = flow(x0 / S, y0 / S) * 9 + (R() - 0.5) * 2.4, len = (0.09 + R() * 0.13) / m, w = (0.013 + R() * 0.012) / m, cx = Math.cos(a), sy = Math.sin(a), base = R() * 0.03, r = R(), b = Math.ceil(len / 2 + w); const mx = x0 + cx * len / 2, my = y0 + sy * len / 2; for (let y = Math.floor(my - b); y <= my + b; y++) for (let x = Math.floor(mx - b); x <= mx + b; x++) { const dx = x - x0, dy = y - y0, t = (dx * cx + dy * sy) / len; if (t < 0 || t > 1) continue; const s = Math.abs(dy * cx - dx * sy) / (w * (1.05 - t * t)); if (s > 1) continue; const z = base + t * 0.05 + (1 - s * s) * 0.012, o = ((y + S) % S) * S + ((x + S) % S); if (z > h[o]) { h[o] = z; id[o] = r; } } }
  return tex(S, slopes(h, S, m, 0.9, (d, o, x, y, z) => { d[o] = clamp(z / 0.092) * 255; d[o + 3] = id[y * S + x] * 255; }));
});
/** 冰和水，3.4 米一圈：r 大裂纹 g 细裂纹 b 水底晃动的光网 a 霜 */
export const frost = once(() => {
  const S = 256, W = 3.4, d = new Uint8Array(S * S * 4), a = shards(4, 4, W, W, 41, 1), b = shards(10, 10, W, W, 57, 1), c = shards(7, 7, W, W, 63, 0.9), n1 = noise2(5, 9), n2 = noise2(16, 4), n3 = noise2(40, 6), w = (v) => ((v % W) + W) % W;
  for (let y = 0, o = 0; y < S; y++) for (let x = 0; x < S; x++, o += 4) { const u = x / S, v = y / S, p = n1(u, v) - 0.5, q = n1(u + 0.5, v + 0.3) - 0.5, s = n2(u, v) - 0.5; let e = a(w(u * W + p * 0.5 + s * 0.1), w(v * W + q * 0.5 - s * 0.1)); d[o] = (1 - ss(0.004, 0.05, e.b - e.a)) * 255; e = b(w(u * W + p * 0.4), w(v * W + q * 0.4)); d[o + 1] = (1 - ss(0.002, 0.03, e.b - e.a)) * ss(0.35, 0.6, n1(u + 0.2, v + 0.7)) * 255; e = c(w(u * W + p * 0.7), w(v * W + q * 0.7)); d[o + 2] = Math.exp(-(e.b - e.a) * 9) * 255; d[o + 3] = clamp(n1(u, v) * 0.45 + n2(u, v) * 0.35 + n3(u, v) * 0.35 - 0.08) * 255; }
  return tex(S, d);
});
/** 云海，一圈几十米：大团上长中团，中团上长小团，像菜花。r 高低 gb 坡度 a 褶子里有多暗（0.5 为平） */
export const cloud = once(() => {
  const S = 512, h = new Float32Array(S * S), R = rnd(23), B = [], put = (x0, y0, z0, r, soft) => { for (let y = Math.floor(y0 - r); y <= y0 + r; y++) for (let x = Math.floor(x0 - r); x <= x0 + r; x++) { const q = ((x - x0) ** 2 + (y - y0) ** 2) / (r * r); if (q >= 1) continue; const o = ((y + S * 2) % S) * S + ((x + S * 2) % S), z = z0 + r * Math.sqrt(1 - q) * 0.9, m = h[o], e = Math.max(0, 1 - Math.abs(m - z) / soft); h[o] = Math.max(m, z) + (m > 0 ? soft * 0.25 * e * e : 0); } };
  const grow = (x, y, z, r, k) => { put(x, y, z, r, r * 0.16); if (k === 2) return; const n = k ? 6 : 14; for (let i = 0; i < n; i++) { const a = i * 2.39996 + R() * 0.9, t = Math.sqrt((i + 0.4) / n), q = r * (k ? 0.42 : 0.44) * (0.55 + R() * 0.75), e = r * t * 0.93; grow(x + Math.cos(a) * e, y + Math.sin(a) * e, z + r * Math.sqrt(1 - Math.min(0.98, t * t * 0.86)) * 0.9 - q * 0.45, q, k + 1); } };
  for (let i = 0; i < 9; i++) { let x, y, t = 0; do { x = R() * S; y = R() * S; } while (++t < 40 && B.some(([a, b]) => Math.hypot(((x - a + S * 1.5) % S) - S / 2, ((y - b + S * 1.5) % S) - S / 2) < S * 0.24)); B.push([x, y]); const r = S * (0.085 + R() * 0.075); grow(x, y, 0, r, 0); for (let j = 0; j < 4; j++) { const a = R() * 6.28, q = r * (0.45 + R() * 0.35); grow(x + Math.cos(a) * r * 1.15, y + Math.sin(a) * r * 0.9, -q * 0.15, q, 0); } }
  const t = new Float32Array(S), soft = (b, r) => { for (const dx of [1, 0]) for (let a = 0; a < S; a++) { const I = (k) => { const q = (k + S * 2) % S; return dx ? a * S + q : q * S + a; }; let v = 0; for (let k = -r; k <= r; k++) v += b[I(k)]; for (let k = 0; k < S; k++) { t[k] = v / (r * 2 + 1); v += b[I(k + r + 1)] - b[I(k - r)]; } for (let k = 0; k < S; k++) b[I(k)] = t[k]; } }; soft(h, 1); { const g = new Float32Array(h), a = noise2(7, 61), b = noise2(7, 62), c = noise2(23, 63), e = noise2(23, 64); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const u = x / S, v = y / S, X = x + (a(u, v) - 0.5) * 16 + (c(u, v) - 0.5) * 5, Y = y + (b(u, v) - 0.5) * 16 + (e(u, v) - 0.5) * 5, i = Math.floor(X), j = Math.floor(Y), p = X - i, q = Y - j, G = (k, l) => g[((l + S * 2) % S) * S + ((k + S * 2) % S)]; h[y * S + x] = (G(i, j) * (1 - p) + G(i + 1, j) * p) * (1 - q) + (G(i, j + 1) * (1 - p) + G(i + 1, j + 1) * p) * q; } } soft(h, 1); /* 揉歪：圆球太整齐了像葡萄 */ let hi = 0; for (const v of h) hi = Math.max(hi, v); for (let i = 0; i < h.length; i++) h[i] /= hi; const lo = new Float32Array(h); soft(lo, 9); soft(lo, 7);
  return tex(S, slopes(h, S, 1 / S, 0.16, (d, o, x, y, z) => { d[o] = z * 255; d[o + 3] = clamp(0.5 + (z - lo[y * S + x]) * 4) * 255; }));
});
