// 第五关：魔王天城。绯紫夜空，巨月压城；红毯自南门直铺到魔王雕像脚下。
// 结局演出：一剑把月亮劈成两半，夜被切开，天亮了。
import * as THREE from 'three';
import { clamp01, ease, lerp, rand } from '../../core/util.js';

const NIGHT = { sun: new THREE.Color(0xffd0e0), hs: new THREE.Color(0xd8c8ff), hg: new THREE.Color(0xa04a90) }, DAWN = { sun: new THREE.Color(0xfff0c8), hs: new THREE.Color(0xfff4e8), hg: new THREE.Color(0xf0a878) };
const mix = (a, b, t) => a + (b - a) * ease.inOutCubic(clamp01(t));

export default {
  id: 's5', name: '魔王天城', sub: '月亮借我，砍一下就还', seed: 89, radius: 64, shape: [[4, 0.05, 0.8], [2, 0.03, 1.2], [8, 0.02, 0.2]],
  look: { sky: 0xff6a8c, sun: 0xffd0e0, sunI: 2.0, hemiSky: 0xd8c8ff, hemiGround: 0xa04a90, hemiI: 1.5, fog: [1.6, 4.4], sunDir: [-0.4, 1, -0.35] },
  sky: {
    low: 0x5a1a5c, haze: 0xff7690, mid: 0xb8307e, top: 0x240c50, lay: 'spire', layC: [0x3a1450, 0x64205e, 0xa03a70, 0xffd45a], accent: '1.0', rift: true, dawn: [0xffe2ac, 0xa4d4ff, 0x3f8cf0],
    sun: { az: 0, el: 0.172, r: 0.2, c: 0xfff4b8, halo: 0xffa07a }, stars: 1,
    sea: { base: 0x6a1f66, shade: 0x8e2c70, puff: 0xc44a7c, light: 0xff8a90 }, clouds: { n: 22, c: 0x8a2f78, c2: 0xff8a9c, emissive: 0x300c28 }, islet: 'castle', islets: 12,
    glowA: 0.8, motes: { kind: 'ember', n: 280, c: [0xff7a3a, 0xffb84a, 0xff4a7a], vel: [0.9, 1.7, 0.4], size: 0.16, h: 14, sway: 1.5 },
  },
  ground: { style: 'flag', top: 0x6c58a4, top2: 0x5e4a94, top3: 0x7e6ab8, edge: 0x3c2c6c, rim: 0xa08cd8, side: 0x4e3a86, side2: 0x33225e, deep: 0x7a2668, path: 0xd62a50, path2: 0xffc040, wob: 0.12, water: 0xff7a2a, water2: 0xffb030, foam: 0xfff0a0, tile: 0x8a78c0, tile2: 0x7464ac, accent: 0xffc040 },
  grass: { n: 1500, shape: 'shard', c0: 0x3a2060, c1: 0xc858b0, c2: 0xff8a5a, h: 0.9 },
  // 蓄力更久、封顶更高：这一剑要够得着月亮
  finisher: { time: 6, auto: 0.5, tap: 0.1, cap: 99999, after: 6.2, pitch: 0.24 },
  music: 'castle', growL0: 6.6, xpK: 5.51, killK: 0.25, coinK: 0.55, ultK: 0.65, hpMul: 6.5, bossHpMul: 2.9, coinMul: 2.1, goalLen: 50,
  quota: 1010, alive: [21, 65], rate: [6, 9.6], regrow: 9,
  table: [{ id: 'imp', w: 4, from: 0, n: [9, 14], form: 'flock' }, { id: 'skeleton', w: 2.4, from: 0, n: [6, 9], form: 'line' }, { id: 'knight', w: 2.4, from: 0.26, n: [3, 5], form: 'line', max: 9 }, { id: 'gargoyle', w: 1.6, from: 0.3, n: [2, 4], max: 8 }, { id: 'warlock', w: 1.4, from: 0.42, n: [2, 3], max: 6 }, { id: 'mummy', w: 1.6, from: 0.5, n: [6, 9], form: 'arc' }],
  elites: [0.2, 0.42, 0.62, 0.8, 0.94],
  boss: 'demonking',
  build(w) {
    const g = w.rng, G = w.G;
    // 红毯中轴 + 东西横道
    w.path([[0, 68], [0, 40], [0, 9]], 5); w.path([[0, -9], [0, -30], [0, -47]], 5); w.path([[-9, 0], [-30, 0], [-46, 0]], 3.4); w.path([[9, 0], [30, 0], [46, 0]], 3.4); w.plaza(0, 0, 10.5); w.plaza(-48, 0, 6); w.plaza(48, 0, 6);
    // 熔池
    w.pool(-26, 24, 5); w.pool(-31, 28, 3.6); w.pool(28, -20, 5); w.pool(33, -24, 3.4); w.pool(24, 34, 4);
    w.addProp('idol', 0, -53, { rot: 0, scale: 1 }); w.addProp('watch', -51.5, 0, { rot: 1.57, scale: 1.05 }); w.addProp('watch', 51.5, 0, { rot: -1.57, scale: 1.05 }); w.addProp('watch', 33, 45, { rot: -2.5, scale: 1 });
    // 内城墙：北面两翼 + 四角塔楼，留出中门与侧门
    for (const s of [-1, 1]) {
      w.addProp('tower', s * 9.5, -31, { rot: 0, scale: 1.05 }); w.row('rampart', s * 14.2, -31, s * 29, -31, 4, { scale: 1, pad: -0.3, rot: 0 }); w.addProp('tower', s * 33.5, -32, { rot: 0, scale: 1 });
      w.row('rampart', s * 38, -26, s * 41, -12, 3, { scale: 1, pad: -0.3, rot: s * 1.36 }); w.addProp('tower', s * 41.5, -8.5, { rot: 0, scale: 0.95 }); w.addProp('tower', s * 12, 47, { rot: 3.14, scale: 1 }); w.row('rampart', s * 17, 47, s * 27, 44, 3, { scale: 1, pad: -0.3, rot: s * 0.29 });
      // 夹道：火盆、石像鬼、铁栅
      for (let i = 0; i < 4; i++) w.put('brazier', s * 4.4, 16 + i * 9, { force: true, scale: 1 }); for (let i = 0; i < 2; i++) w.put('brazier', s * 4.4, -15 - i * 9, { force: true, scale: 1 });
      for (let i = 0; i < 3; i++) w.put('imp', s * 6.6, 20.5 + i * 9, { rot: -s * 1.57, scale: 1 }); w.put('imp', s * 6.8, -40, { rot: -s * 0.8, scale: 1.1 }); w.put('imp', s * 7.5, -48, { rot: -s * 0.4, scale: 1.1 });
      w.row('iron', s * 8, 12.6, s * 16, 12.6, 4, { pad: -0.2 }); w.row('iron', s * 8, -13, s * 16, -13, 4, { pad: -0.2 }); w.row('iron', s * 20, 6, s * 27, 6, 3, { pad: -0.2 }); w.row('iron', s * 20, -6, s * 27, -6, 3, { pad: -0.2 });
      w.put('brazier', s * 15, 4, { force: true }); w.put('brazier', s * 34, 4, { force: true }); w.put('brazier', s * 34, -4, { force: true });
    }
    w.ring('brazier', 0, 0, 12.2, 4, { a0: Math.PI / 4, force: true });
    for (const [x, z, r, n] of [[-44, 24, 8, 5], [44, 22, 7, 4], [-20, -46, 7, 4], [21, -48, 7, 4], [-22, 38, 6, 3], [54, -20, 5, 3], [-54, -20, 5, 3], [-20, 17, 4, 2], [21, 20, 4, 2], [-20, -20, 4, 2], [17, -21, 3, 2], [0, 56, 6, 2]]) w.grove('spike', x, z, r, n);
    w.scatter('spike', 7, { r0: 16 }); w.scatter('iron', 7, { r0: 18, clump: 2, spread: 3 }); w.scatter('thorn', 26, { r0: 7, clump: 3, spread: 2.4 }); w.scatter('brazier', 4, { r0: 20 });
    // —— 巨月 ——
    const moon = w.moon = w.decor.addMoon({ az: 0, el: 0.172, dist: 430, r: 86 });
    const fin = G.finisher, view = G.view, look = this.look; let crumb = 0;
    w.tick.push((dt) => {
      if (!fin.on || !fin.camLock) return;
      const t = fin.t, D = w.decor, h = fin.to, cam = view.override ?? (view.override = {});
      if (fin.phase === 'gather' || fin.phase === 'mash') {
        // 从勇者侧脸慢慢绕到身后，镜头抬起，整轮月亮升进画面
        const p = fin.phase === 'gather' ? 0 : clamp01(t / fin.cfg.time), a = mix(0, 1, (p - 0.12) / 0.6);
        Object.assign(cam, { x: h.x + lerp(0.6, 0, a), y: lerp(2.6, 8.6, a), z: h.z - lerp(2, fin.D * 0.55, a), dist: lerp(15, 33, a) + p * 4, pitch: lerp(0.16, -0.075, a), yaw: lerp(0.85, 0.16, a), k: fin.phase === 'gather' ? 6 : 3.2 });
        moon.face = clamp01((p - 0.72) * 9); moon.group.position.x = moon.face > 0 && p < 1 ? Math.sin(t * 46) * 1.1 : 0; // 被吓醒，开始发抖
      } else if (fin.phase === 'hold' || fin.phase === 'slash') { Object.assign(cam, { x: h.x, y: 8.6, z: h.z - fin.D * 0.55, dist: 36, pitch: -0.075, yaw: 0, k: 7 }); moon.face = 1; }
      else if (fin.phase === 'after') {
        // 一拍寂静 → 金线 → 月亮裂开、云海分开、天亮
        const seam = clamp01(t / 0.12), k = clamp01((t - 0.75) / 2.6), dawn = clamp01((t - 1.1) / 3);
        moon.group.position.x = 0; moon.open(k, seam); moon.rays = clamp01((t - 0.9) / 1.2) * 0.9;
        D.uRift.value = seam * 0.05 + ease.outCubic(clamp01((t - 0.7) / 2.4)) * 0.62; D.uDawn.value = ease.inOutCubic(dawn) * 0.92;
        view.sun.color.lerpColors(NIGHT.sun, DAWN.sun, dawn); view.hemi.color.lerpColors(NIGHT.hs, DAWN.hs, dawn); view.hemi.groundColor.lerpColors(NIGHT.hg, DAWN.hg, dawn); view.sun.intensity = lerp(look.sunI, 2.7, dawn); D.haze.value.lerpColors(HAZE, FOG, D.uDawn.value); view.scene.fog.color.copy(D.haze.value);
        if (t > 0.75 && !this.split) { this.split = true; view.shake(0.9); G.ui.flash('#ffe9a0', 0.35); G.audio.play('finisherImpact', { big: true }); }
        // 先仰头看月亮裂开，最后镜头腾空，露出被劈开的云海
        const u = ease.outCubic(clamp01(t / 3)), v = ease.inOutCubic(clamp01((t - 3.1) / 2.2));
        Object.assign(cam, { x: h.x, y: lerp(8.6, 11.5, u) + v * 24, z: h.z - fin.D * 0.55 - v * 20, dist: 36 + t * 2.2 + v * 32, pitch: -0.075 - 0.035 * u + v * 0.135, yaw: 0, k: 5 });
        // 奶酪屑与星光从裂缝里飘下来
        if (t > 0.8 && (crumb -= dt) <= 0) { crumb = 0.05; const x = h.x + rand(-26, 26), z = h.z - rand(12, 60); G.fx.burst(x, rand(14, 34), z, { n: 2, colors: [0xffe14a, 0xfff6b0, 0xffb02e], shape: Math.random() < 0.5 ? 1 : 2, speed: [0.5, 3], up: [-3, 1], g: 5, drag: 0.6, size: [0.25, 0.6], life: [1.4, 2.4] }); }
      }
    });
  },
  onFinisher(phase, fin, G) {
    if (phase === 'start') { fin.camLock = true; this.split = false; }
    else if (phase === 'end') fin.camLock = false;
  },
};
const HAZE = new THREE.Color(0xff7690), FOG = new THREE.Color(0xffe2ac);
