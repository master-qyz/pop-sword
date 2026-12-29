// 把压好的 Blender 模型变成游戏用的几何体。造型、颜色全在模型里，这儿只管套哪种材质。
import * as THREE from 'three'; import RAW1 from './engine/meshes.js'; import RAW2 from './engine/meshes2.js'; import { merge } from './engine/geo.js';
/** 角色和场景在 meshes.js，各关的客人和道具在 meshes2.js */
const RAW = { ...RAW1, ...RAW2 };
/** Blender 里的材质名 → 游戏材质。每件可以另配 */
const MAP = { plain: '', moss: { k: 'leaf', rough: 0.95, sss: 0.4, ink: 0.6 } }, OWN = { jelly: { jelly: 'gel' }, ice: { ice: 'frost' }, boar: { fur: { k: 'skin', sss: 0.35, rough: 0.6, coat: 0.12 }, hair: { k: 'skin', sss: 0.2, rough: 0.5, coat: 0.15 } }, hero: { hair: { k: 'skin', sss: 0.2, rough: 0.42, coat: 0.25 } }, fire: { skin: { k: 'skin', sss: 0.5, rough: 0.5, coat: 0.2 } }, frog: { wet: { k: 'skin', sss: 0.5, rough: 0.42, coat: 0.3 } } };
/** 设定图是正面打光，游戏里太阳从侧上方来，正面会暗一截：按件把底色提回去，脸上的皮肤再多提一点 */
/** 换色表：哪件的哪种料，原色 → 新色。没写的不动。SOFT 是整件往一个浅色靠多少 */
const DYE = {
  'boar.fur': [0x6677dd, 0xb39bf8, 0x6666cc, 0xa88ff4, 0xee6666, 0xffa3b8], 'boar.hair': [0x443399, 0x7d61e6], 'boar.skin': [0xff7777, 0xffb48f, 0xdd5555, 0xe08a70, 0xaa3344, 0xc4695c], 'boar.eye': [0xffffff, 0x2c1e44, 0x111122, 0x2c1e44], 'boar.bone': [0xffeecc, 0xfff6e2], 'boar.plain': [0x333344, 0x5b479c, 0x111122, 0x32264f],
  'frog.wet': [0xff8800, 0xffae57, 0x66bb11, 0x98dc4e, 0x55aa11, 0x86cf44, 0xccdd33, 0xf6f4c0, 0x337744, 0x5b8a3c, 0x220000, 0x5a2b3a], 'frog.eye': [0x66cc11, 0x98dc4e, 0xffffee, 0xffffff, 0x331100, 0x2a1d3a, 0x110000, 0x1c1430],
  'fire.skin': [0xff7733, 0xff9a78, 0xee6622, 0xff8b6c, 0xffdd99, 0xffecc0, 0xdd5511, 0xf57d62, 0x770000, 0xb04a4a, 0x991100, 0xc45850], 'fire.glow': [0xbb4400, 0xff9a4a, 0xff7700, 0xffb84e, 0xffaa00, 0xffd45e, 0xffee33, 0xfff0a0, 0xff4411, 0xff9466], 'fire.eye': [0xffeeee, 0xffffff, 0x331100, 0x2a1d3a, 0x110000, 0x1c1430, 0x663311, 0x4a3050],
  'hero.Head.hair': [0x332233, 0x7a5fe6, 0x443366, 0x8c70f0, 0x554477, 0xa58cfa], 'hero.Head.cloth': [0xdd2233, 0xff6f73], 'hero.Head.skin': [0xffbb88, 0xffd0ac], 'hero.Head.eye': [0x331122, 0x2c1e44],
  'hero.Body.cloth': [0xbb2233, 0xff7a78, 0xffdddd, 0xfff6ea, 0x3333aa, 0x62b4ff, 0x332244, 0x6a58b8], 'hero.Body.leather': [0x663311, 0xc48a62], 'hero.Hand_L.leather': [0x995533, 0xfff0dc], 'hero.Hand_R.leather': [0x995533, 0xfff0dc], 'hero.Foot_L.leather': [0x884433, 0xf4ddba, 0x663311, 0xc99a70, 0x995533, 0xfceacd], 'hero.Foot_R.leather': [0x884433, 0xf4ddba, 0x663311, 0xc99a70, 0x995533, 0xfceacd],
  'guardian.Head.stone': [0xddaa99, 0xf6dccb], 'guardian.Head.cloth': [0x773388, 0xa68cf4], 'guardian.Head.skin': [0xdd3322, 0xff8f84, 0xaa1122, 0xe0686c, 0x551100, 0x8a3a4c], 'guardian.Head.hair': [0xdd2233, 0xffb36b, 0xcc2233, 0xffa35c, 0x443333, 0x6e4a78], 'guardian.Fist.stone': [0xbb9988, 0xf2d6c6], 'guardian.Fist.cloth': [0x773388, 0xa68cf4], 'guardbase.stone': [0x887766, 0xe2d2ea], 'guardbase.cloth': [0x661144, 0xa68cf4, 0x882299, 0xb9a2fa, 0xaa33bb, 0xcfbcff], 'guardbase.moss': [0x557711, 0x98d65a],
  'gate.Frame.stone': [0xaa88bb, 0xdccbf6, 0x885599, 0xb89ce0, 0x664488, 0x9f86d4], 'gate.Frame.moss': [0x88aa11, 0xa6dc60, 0x667733, 0x86c650], 'gate.Door.wood': [0x663311, 0xf0b88a], 'gate.Door.glow': [0xff9900, 0xffd060, 0x000000, 0x5a4a8a],
  'sword.Hilt.leather': [0x663322, 0x9a80f0], 'props_ski.fir.snow': [0xffffff, 0xffffff], 'props_ski.man.snow': [0xffffff, 0xffffff], 'props_ski.stone.snow': [0xffffff, 0xffffff],
}, SOFT = { jelly: [0x86d0ff, 0.6], rock: [0xf2e8e2, 0.45], wood: [0xffdcb0, 0.35], deco_bits: [0xf0e4ee, 0.35], deco_ruins: [0xf4ead8, 0.3], deco_meadow: [0xffffff, 0.12] }, GREEN = { rock: 0xa8dc5c };
const hex = (h) => [h >> 16, h >> 8 & 255, h & 255];
/** 给一件模型染色：返回 (r,g,b) → [r,g,b]，都是 0..255 */
function dye(key, mat) {
  const T = DYE[`${key}.${mat}`], [kind] = key.split('.'), S = SOFT[kind]; if (T) { const L = []; for (let i = 0; i < T.length; i += 2) { const a = hex(T[i]), b = hex(T[i + 1]); L.push([a, b, a[0] + a[1] + a[2] + 24]); } return (r, g, b) => { let q = L[0], bd = 1e9; for (const e of L) { const d = (r - e[0][0]) ** 2 + (g - e[0][1]) ** 2 + (b - e[0][2]) ** 2; if (d < bd) { bd = d; q = e; } } const k = Math.max(0.86, Math.min(1.1, 1 + ((r + g + b + 24) / q[2] - 1) * 0.5)); return q[1].map((v) => Math.min(255, v * k)); }; }
  if (mat === 'moss' && GREEN[kind]) { const m = hex(GREEN[kind]); return (r, g, b) => { const k = 0.82 + 0.3 * (r + g + b) / 500; return m.map((v) => Math.min(255, v * k)); }; }
  if (S && mat !== 'eye' && !(kind === 'jelly' && mat === 'plain')) { const m = hex(S[0]), w = S[1]; return (r, g, b) => [r + (m[0] - r) * w, g + (m[1] - g) * w, b + (m[2] - b) * w]; } return null;
}
const LIFT = { props_ski: 1.18, props_grill: 1.12, props_farm: 1.1, c_cat: 1.12, c_bear: 1.25, c_bunny: 1.12, hero: 1.25, boar: 1.2, ghost: 1.22, ice: 1.15, suction: 1.12, fire: 1.1, frog: 1.08, jelly: 1.15, guardian: 1.15, gate: 1.12, wood: 1.1 }, SKIN = 1.18, LK = globalThis.__lift ?? 1;
const bytes = (s) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }, lin = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
export const parts = (key, { sway, map = {}, sc = 1, dim = 1 } = {}) => { const lift = 1 + ((LIFT[key.split('.')[0]] ?? 1) - 1) * LK, e = RAW[key], own = { ...OWN[key.split('.')[0]], ...map }; if (!e) throw new Error('没有这个模型: ' + key); return e.g.map(([k, n, m, lo, st, d]) => {
  const u = bytes(d), P = new Uint16Array(u.buffer, 0, n * 3), N = new Int8Array(u.buffer, n * 6, n * 3), C = new Uint8Array(u.buffer, n * 9, n * 3), I = new Uint16Array(u.slice(n * 12).buffer, 0, m), p = new Float32Array(n * 3), q = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) { p[i] = (lo[i % 3] + P[i] * st[i % 3]) * sc; q[i] = N[i] / 127; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(q, 3)); g.setIndex(new THREE.BufferAttribute(I, 1)); let [a, no] = k.split('.'), Y = dye(key, a), t = own[a] ?? MAP[a] ?? a, j = 0, D = dim * lift * (t?.d ?? 1) * (a === 'skin' ? 1 + (SKIN - 1) * LK : 1); if (no === 'noink') t = typeof t === 'string' ? { k: t, ink: 0 } : { ...t, ink: 0 };
  return { g, m: t, sway: sway && a === sway[0] ? sway[1] : undefined, paint: (x, y, z, c) => { const q = Y ? Y(C[j], C[j + 1], C[j + 2]) : [C[j], C[j + 1], C[j + 2]]; c.setRGB(lin[q[0] | 0] * D, lin[q[1] | 0] * D, lin[q[2] | 0] * D, THREE.LinearSRGBColorSpace); j += 3; } }; }); };
export const at = (key) => RAW[key].at, has = (key) => key in RAW;
export const cast = (key, o = {}) => merge(parts(key, o), { ao: o.ao ?? 0.34 });

// —— 游戏要的那些件（hooks.py 按现有模型写的）
export const jelly = () => cast('jelly');
export const ice = () => cast('ice');
export const boar = () => cast('boar');
export const fire = () => cast('fire');
export const frog = () => cast('frog');
export const limp = () => cast('suction');
export const ghost = () => cast('ghost', { sway: ['ghost', (x, y) => { const t = Math.max(0, Math.min(1, (0.75 - y) / 0.7)); return t * t * (3 - 2 * t); }] });
const side = (p, s) => (Math.sign(at(p + '_L')[0]) === s ? p + '_L' : p + '_R');
export const heroBody = () => cast('hero.Body'), heroHead = () => cast('hero.Head'), footGeo = (s = 1) => cast(side('hero.Foot', s)), handGeo = (s = 1) => { const g = cast(side('hero.Hand', s)); g.userData.hand = true; return g; }, NECK = at('hero.Head')[1], STEP = Math.abs(at('hero.Foot_L')[0]);
const GS = { sc: 0.9 }; export const gateGeo = () => cast('gate.Frame', GS), slabGeo = () => cast('gate.Door', GS);
/** 五块石头，再各转半圈，十种样子。seed 是 island.js 给的 1、8、15… */
export const rockGeo = (seed) => { const i = Math.round((seed - 1) / 7) % 10, g = cast('rock.Rock_' + (i % 5 + 1), { map: { moss: 'grass' } }); if (i > 4) { g.rotateY(2.4 + i); const s = g.attributes.aSmooth, v = new THREE.Vector3(), q = new THREE.Matrix4().makeRotationY(2.4 + i); for (let k = 0; k < s.count; k++) { v.fromBufferAttribute(s, k).applyMatrix4(q); s.setXYZ(k, v.x, v.y, v.z); } } return g; };
export const woodGeo = () => cast('wood', { sc: 1.08 });
const HB = { sc: 1.2 };
export const guardHead = () => cast('guardian.Head', HB), pupilGeo = () => cast('guardian.Pupil_L', HB), fistGeo = () => cast('guardian.Fist', { sc: 1.06 }), EYES = [at('guardian.Pupil_L'), at('guardian.Pupil_R')].map((p) => p.map((v) => v * 1.2)).sort((a, b) => a[0] - b[0]);
/** 门两边的肩膀：右边那个照模型，左边镜过来 */
export const guardGeo = () => merge([-1, 1].flatMap((k) => parts('guardbase').map((q) => ({ ...q, p: [k * 2.9, 0, -1.1], mx: false, s: [k, 1, 1] }))), { ao: 0.6 });
/** 夹在怪两边的金箍 */
export const ringGeo_ = () => { const g = cast('deco_bits.clamp', { ao: 0, sc: 0.93 }); g.translate(0, -0.465, 0); return g; };
export const chunkGeo = () => cast('deco_bits.chunkB', { sc: 1.35 });
export const chunk2Geo = () => cast('deco_bits.chunkA', { sc: 1.35 });
