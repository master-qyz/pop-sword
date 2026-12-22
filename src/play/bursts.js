// 合体那一下的九种爆发。每种有自己的形状与节奏，隔着老远也认得出合的是什么：
//   弹 果冻罩，咚、咚、咚往外弹 / 锋 一圈大剑转着切 / 爆 螺旋连环炸，最后来个大的 / 血 一颗心，先吸后炸，扑通扑通 / 岩 石刺一圈圈往外顶
//   雷 地上一颗雷星，哒哒哒点名 / 冰 雪花铺开，全场一静 / 火 火墙往外推 / 气 剑气一层层冲向八方
// 甩出去砸地时也走这里（lv 1 起，小一号）；合体从 2 级起。
import * as THREE from 'three';
import { K } from '../render/glyphs.js';
import { SH } from '../render/fx.js';
import { TAU, dist2, ease, rand } from '../core/util.js';

const C = (h) => new THREE.Color(h), WHITE = C(0xffffff);
const BLUE = C(0x3fa9ff), GREEN = C(0x5fd63a), STEEL = C(0xcdffa6), PINK = C(0xff6fae), ROSE = C(0xffd0e4), CREAM = C(0xfff3b8), GOLD = C(0xffc04a), VIOLET = C(0xa45cff), PALE = C(0xe6d4ff), SKY = C(0x4aa8ff), FLAME = C(0xff5a2a);
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), P0 = new THREE.Vector3(), S = new THREE.Vector3();

/** P 是 Powers；hit 是这次爆发的伤害模板 { kind:'burst', bk 种, dmg, x, z } */
export const BURSTS = {
  slime(P, lv, x, z, r, hit) {
    const n = [1, 1, 2, 3][lv - 1], G = P.G;
    for (let i = 0; i < n; i++) {
      const R = r * (0.55 + 0.45 * (i + 1) / n);
      P.act({ t: -i * 0.24, life: 0.52,
        tick(o) {
          if (o.t < 0 || o.hot) return; o.hot = true;
          P.smite(P.circle(x, z, R), { ...hit, dmg: hit.dmg * (i ? 0.45 : 1), knock: 4.2 - i * 0.6 });
          G.fx.ring(x, z, R * 1.12, { color: 0x3fa9ff, life: 0.34, width: 0.3 }); if (i) { G.view.shake(0.22); P.snd('bossjump', 0.1, { x }); }
        },
        draw(o) { // 弹开、压扁、再鼓一下
          const u = o.t / o.life, k = ease.outBack(Math.min(1, u * 2.6)), h = R * (0.42 + 0.2 * Math.sin(u * 13) * (1 - u)); P.domes.push(x, z, R * k, Math.max(0.3, h * Math.min(1, u * 5)), BLUE, u > 0.6 ? (1 - u) / 0.4 : 1);
        },
      });
    }
    G.fx.burst(x, 0.6, z, { n: 10 + lv * 6, colors: [0xffffff, 0x7fcbff, 0x3fa9ff], r: r * 0.5, speed: [6, 9 + lv * 3], up: [4, 11], size: [0.24, 0.36 + lv * 0.08], shape: SH.dot, g: 16 });
  },

  edge(P, lv, x, z, r, hit) {
    const n = 4 + lv * 2, G = P.G, len = r * 0.62, turns = lv >= 3 ? 1.35 : 0.85, life = 0.44 + lv * 0.05, a0 = rand(TAU); let cut = 0;
    P.act({ life,
      tick(o) {
        while (cut < 2 + (lv >= 3) && o.t >= cut * 0.15) { P.smite(P.circle(x, z, r), { ...hit, dmg: hit.dmg * (cut ? 0.45 : 0.9), knock: 0.9 }); if (cut) P.snd('swing', 0.05, { len: r, pitch: 1.1 + cut * 0.15 }); else P.chop(P.circle(x, z, r), x, z, r, undefined, { max: 8 }); cut++; }
      },
      draw(o) {
        const u = o.t / o.life, k = ease.outCubic(u), out = ease.outBack(Math.min(1, u * 3)), al = u > 0.72 ? (1 - u) / 0.28 : 1, w = r * 0.1 * al, d = r * 0.36 * out;
        for (let i = 0; i < n; i++) { const a = a0 + i / n * TAU + k * turns * TAU, ba = a + 0.75; P.blade(x + Math.sin(a) * d, 1.1, z + Math.cos(a) * d, ba, len * out, w, STEEL); }
        P.glyph.add(K.tail, x, 0.9, z, a0 + k * turns * TAU + 0.55, r, r, 0.45, WHITE, GREEN, 0.7 * al, TAU * 0.9); P.glyph.add(K.tail, x, 0.9, z, a0 + k * turns * TAU + 0.55 + Math.PI, r * 0.94, r * 0.94, 0.5, WHITE, GREEN, 0.55 * al, TAU * 0.45);
      },
      end() { if (lv >= 4) for (let i = 0; i < n; i++) P.dart(x, z, a0 + turns * TAU + i / n * TAU + 0.75, { speed: 34, life: 0.42, len: len * 0.8, w: r * 0.09, dmg: hit.dmg * 0.4, c: STEEL }); }, // 王：转完全甩出去
    });
  },

  boom(P, lv, x, z, r, hit) {
    const n = 4 + lv * 3, a0 = rand(TAU); P.smite(P.circle(x, z, r * 0.5), { ...hit, dmg: hit.dmg * 0.5 });
    for (let i = 0; i < n; i++) { const u = (i + 1) / n, a = a0 + i * 2.4, d = r * 0.92 * Math.sqrt(u); P.later(0.03 + 0.055 * i * (1 - u * 0.3), 'boom', { x: x + Math.sin(a) * d, z: z + Math.cos(a) * d, lv, dmg: hit.dmg * 0.5, soft: true }); }
    if (lv >= 2) P.later(0.09 + n * 0.042, 'bigboom', { x, z, r: r * [0, 0.45, 0.62, 0.95][lv - 1], dmg: hit.dmg * 0.7, lv });
  },

  blood(P, lv, x, z, r, hit) {
    const G = P.G, beats = lv >= 4 ? 3 : 2; let b = 0;
    P.act({ life: 0.3 * beats + 0.25,
      tick(o) {
        while (b < beats && o.t >= b * 0.3) {
          const last = b === beats - 1, R = r * (last ? 1 : 0.8);
          P.mark(K.heart, x, z, 0, R, R, last ? 0.55 : 0.34, ROSE, PINK, { y: 0.1, grow: true }); P.snd('thud', 0.05, { x, pitch: last ? 0.8 : 0.65 });
          // 前几下往里吸，最后一下往外炸
          for (const e of G.enemies.list) if (!last && !e.elite && !e.soul && dist2(e.x, e.z, x, z) < R * R) { const d = Math.hypot(e.x - x, e.z - z) || 1, v = Math.min(22, Math.max(0, d - 2.4) * 5.5) / Math.max(1, e.def.weight ?? 1); e.vx = (x - e.x) / d * v; e.vz = (z - e.z) / d * v; P.sip(e, true); }
          P.smite(P.circle(x, z, R), { ...hit, dmg: hit.dmg * (last ? 1 : 0.4), knock: last ? 2.2 : 0 }); if (last) { G.view.shake(0.2); G.fx.ring(x, z, R * 1.1, { color: 0xff6fae, life: 0.4 }); }
          b++;
        }
      },
    });
    if (lv >= 3) G.hero.heal(lv - 2);
  },

  rock(P, lv, x, z, r, hit) {
    const rings = 2 + lv, hits = new Set(), turn = rand(TAU);
    for (let j = 0; j < rings; j++) { const d = r * (j + 0.9) / rings; P.later(0.02 + j * 0.075, 'stoneRing', { x, z, d, w: r / rings * 0.62, n: 5 + j * 2 + (lv >= 3 ? 1 : 0), a: turn + j * 0.35, s: (0.8 + lv * 0.18) * (0.75 + 0.5 * j / rings), dmg: hit.dmg * 1.5, hits, last: j === rings - 1 }); }
    for (let i = 0; i < 5; i++) { const a = turn + i / 5 * TAU; P.mark(K.crack, x + Math.sin(a) * r * 0.52, z + Math.cos(a) * r * 0.52, a, r * 0.15, r * 0.5, 1, CREAM, GOLD, { y: 0.07 }); } // 裂缝从脚下往五个方向走
  },

  bolt(P, lv, x, z, r, hit) {
    const G = P.G, k = lv >= 4 ? 7 : 5, step = lv >= 4 ? 3 : 2, a0 = rand(TAU), T = G.enemies.targets.filter((t) => t.alive && !t.soul && dist2(t.x, t.z, x, z) < (r * 1.35) ** 2), n = Math.min(T.length, 2 + lv * 3), p = (i, q = r) => [x + Math.sin(a0 + i / k * TAU) * q, z + Math.cos(a0 + i / k * TAU) * q];
    P.smite(P.circle(x, z, r), { ...hit, dmg: hit.dmg * 0.5, knock: 0.6 });
    P.mark(K.star, x, z, a0, r * 1.06, r * 1.06, 0.7 + lv * 0.08, PALE, VIOLET, { y: 0.1, q: k + step / 10 });
    P.mark(K.glow, x, z, 0, r * 0.8, r * 0.8, 0.5, PALE, VIOLET, { a: 0.7, y: 0.09 });
    for (let i = 0; i < n; i++) { const t = T.splice(Math.floor(Math.random() * T.length), 1)[0]; P.later(0.06 + i * 0.055, 'smiteSky', { t, dmg: hit.dmg * 1.25 }); }
    if (lv >= 3) for (let i = 0; i < k; i++) { const [ax, az] = p(i); P.later(0.1 + i * 0.05, 'column', { x: ax, z: az, w: 0.9 + lv * 0.25 }); } // 星角上各落一道
  },

  frost(P, lv, x, z, r, hit) {
    const G = P.G, R = lv >= 4 ? 99 : r; P.smite(P.circle(x, z, r), { ...hit, dmg: hit.dmg * 0.8, knock: 0.15 });
    P.mark(K.frost, x, z, rand(TAU), r * 1.04, r * 1.04, 1.5, WHITE, SKY, { y: 0.1 }); P.pool('ice', x, z, r * 1.05, 1.6 + lv * 0.5);
    for (const t of G.enemies.list) if (t.alive && !t.soul && dist2(t.x, t.z, x, z) < R * R) P.freeze(t, (0.9 + lv * 0.6) * (t.elite ? 0.5 : 1));
    const a = rand(TAU); P.act({ life: 0.9 + lv * 0.12, draw(o) { // 冰棱沿着边缘立起来，再沉回去
      const u = o.t / o.life, k = (u < 0.15 ? ease.outBack(u / 0.15) : u > 0.7 ? Math.max(0.01, 1 - (u - 0.7) / 0.3) : 1) * P.hush(x, z, r), b = G.arch.get('icering').dyn;
      for (let i = 0; i < 1 + (lv >= 3); i++) { const q = r * (0.94 - i * 0.32); Q.setFromEuler(E.set(0, a + i * 0.5, 0)); b.push(M.compose(P0.set(x, 0, z), Q, S.set(q, (1.6 + lv * 0.9) * (1 - i * 0.3) * k, q)), null, u < 0.08 ? 0.7 : 0); }
    } });
    P.snd('freeze', 0.1); G.fx.burst(x, 1.2, z, { n: 12 + lv * 5, colors: [0xffffff, 0xcdf2ff], r: r * 0.8, speed: [0, 2], up: [1, 4], size: [0.2, 0.4], shape: SH.star, g: 1.5, life: [0.6, 1.2] });
  },

  fire(P, lv, x, z, r, hit) {
    P.smite(P.circle(x, z, r * 0.4), { ...hit, dmg: hit.dmg * 0.5 }); const walls = [1, 1, 2, 3][lv - 1];
    for (let i = 0; i < walls; i++) P.front({ x, z, t: -i * 0.17, r0: 1.2, r1: r * (1 - i * 0.12), life: 0.46 + lv * 0.06, n: 9 + lv * 4, s: 1.1 + lv * 0.4, dmg: hit.dmg * (i ? 0.45 : 0.9), kind: 'burst', burn: hit.dmg * 0.3 });
    P.mark(K.glow, x, z, 0, r, r, 0.5, CREAM, FLAME, { a: 0.55, y: 0.09 }); P.snd('burn', 0.1); P.G.view.shake(0.12);
  },

  wave(P, lv, x, z, r, hit) {
    const n = 5 + lv, layers = [1, 1, 2, 3][lv - 1], a0 = rand(TAU); P.smite(P.circle(x, z, r * 0.45), { ...hit, dmg: hit.dmg * 0.4 });
    for (let j = 0; j < layers; j++) P.later(j * 0.13, 'volley', { x, z, n, a: a0 + j * Math.PI / n, k: 0.5 + lv * 0.07, dmg: hit.dmg * (j ? 0.6 : 1) });
    P.mark(K.swirl, x, z, 0, r * 0.7, r * 0.7, 0.4, WHITE, WHITE, { grow: true, a: 0.6 });
  },
};
