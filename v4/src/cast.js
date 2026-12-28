// 把压好的 Blender 模型变成游戏用的几何体。造型、颜色全在模型里，这儿只管套哪种材质。
import * as THREE from 'three'; import RAW from './engine/meshes.js'; import { merge } from './engine/geo.js';
/** Blender 里的材质名 → 游戏材质。每件可以另配 */
const MAP = { plain: '', moss: { k: 'leaf', rough: 0.95, sss: 0.4, ink: 0.6 } }, OWN = { jelly: { jelly: 'gel' }, ice: { ice: 'frost' }, boar: { fur: { k: 'fur', amp: 0.7 } } };
/** 设定图是正面打光，游戏里太阳从侧上方来，正面会暗一截：按件把底色提回去，脸上的皮肤再多提一点 */
const LIFT = { hero: 1.25, boar: 1.2, ghost: 1.22, ice: 1.15, suction: 1.12, fire: 1.1, frog: 1.08, jelly: 1.15, guardian: 1.15, gate: 1.12, wood: 1.1 }, SKIN = 1.18, LK = globalThis.__lift ?? 1;
const bytes = (s) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }, lin = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
export const parts = (key, { sway, map = {}, sc = 1, dim = 1 } = {}) => { const lift = 1 + ((LIFT[key.split('.')[0]] ?? 1) - 1) * LK, e = RAW[key], own = { ...OWN[key.split('.')[0]], ...map }; if (!e) throw new Error('没有这个模型: ' + key); return e.g.map(([k, n, m, lo, st, d]) => {
  const u = bytes(d), P = new Uint16Array(u.buffer, 0, n * 3), N = new Int8Array(u.buffer, n * 6, n * 3), C = new Uint8Array(u.buffer, n * 9, n * 3), I = new Uint16Array(u.slice(n * 12).buffer, 0, m), p = new Float32Array(n * 3), q = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) { p[i] = (lo[i % 3] + P[i] * st[i % 3]) * sc; q[i] = N[i] / 127; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(q, 3)); g.setIndex(new THREE.BufferAttribute(I, 1)); let [a, no] = k.split('.'), t = own[a] ?? MAP[a] ?? a, j = 0, D = dim * lift * (t?.d ?? 1) * (a === 'skin' ? 1 + (SKIN - 1) * LK : 1); if (no === 'noink') t = typeof t === 'string' ? { k: t, ink: 0 } : { ...t, ink: 0 };
  return { g, m: t, sway: sway && a === sway[0] ? sway[1] : undefined, paint: (x, y, z, c) => { c.setRGB(lin[C[j]] * D, lin[C[j + 1]] * D, lin[C[j + 2]] * D, THREE.LinearSRGBColorSpace); j += 3; } }; }); };
export const at = (key) => RAW[key].at, has = (key) => key in RAW;
export const cast = (key, o = {}) => merge(parts(key, o), { ao: o.ao ?? 0.55 });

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
