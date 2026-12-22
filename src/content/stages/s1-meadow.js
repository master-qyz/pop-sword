// 第一关：青草浮岛。晴空、花田、小溪；西边两处哥布林营地，东北山坡上一座老风车。
import * as THREE from 'three';

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), R = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);

export default {
  id: 's1', name: '青草浮岛', sub: '剑，才刚刚睡醒', seed: 11, radius: 52,
  look: { sky: 0xd6f4ff, sun: 0xfff0cf, sunI: 2.3, hemiSky: 0xffffff, hemiGround: 0x9fd06a, hemiI: 1.55, fog: [1.6, 4.4] },
  sky: {
    low: 0x5fc4f4, haze: 0xd6f4ff, mid: 0x8fdcff, top: 0x3a9cf0, lay: 'cloud', layC: [0xffffff, 0xf0fbff, 0xd8f2ff, 0xb4e2fb],
    sun: { az: 0.42, el: 0.2, r: 0.075, c: 0xfffbe0, halo: 0xfff2b0 },
    sea: { base: 0x6fcdf6, shade: 0x9fe0fb, puff: 0xdaf5ff, light: 0xffffff }, clouds: { n: 24, c: 0xc4e6fb, c2: 0xffffff }, islet: 'meadow', islets: 11,
    motes: { kind: 'petal', n: 240, c: [0xffb8d8, 0xffffff, 0xffe08a], vel: [2.2, -0.75, 0.8], size: 0.17, h: 14, sway: 1.4 },
  },
  ground: { top: 0x7ed957, top2: 0x68c94c, top3: 0xa4e86a, edge: 0x4fae3e, rim: 0xb8f07a, side: 0xc08050, side2: 0x8a5540, deep: 0x8fd0ee, path: 0xf0d49a, path2: 0xc89a58, water: 0x5fd4fa, water2: 0x3aa8f0 },
  grass: { n: 6200, c0: 0x3d9e3f, c1: 0x9bec5a, c2: 0xffe45c, h: 1 },
  finisher: { pitch: 0.25 },
  music: 'meadow', growL0: 4.8, xpK: 1.9, killK: 0.45, coinK: 0.55, hpMul: 1, bossHpMul: 1.15, coinMul: 1, goalLen: 14,
  // 导演参数：quota 为召出 Boss 所需击杀；alive 为场上同时存在数；
  // rate 为刷怪速率（只/秒，随进度从前到后）；regrow 为风景被砍后几秒重新冒出来（地标除外）；table 按进度(0-1)解锁：{ id, w 权重, from, to, n:[最少,最多] 一群几只, form 队形, max 同屏上限 }
  quota: 540, alive: [16, 48], rate: [4.2, 6], regrow: 34,
  table: [{ id: 'slime', w: 5, from: 0, n: [5, 9] }, { id: 'goblin', w: 4, from: 0.12, n: [4, 7], form: 'arc' }, { id: 'shroom', w: 1.8, from: 0.35, n: [2, 4], max: 7 }],
  elites: [0.38, 0.76],
  boss: 'kingslime',
  build(w) {
    const g = w.rng, tint = () => ({ tint: g.pick([0xffffff, 0xffffff, 0xf0ffd0, 0xd8ffe4, 0xfff2c8]) });
    // 路网：南门 → 中央 → 东北风车；向西通往两处营地，向东通往水潭
    w.path([[-4, 54], [3, 34], [1, 16], [0, 0], [-1, -13], [7, -25], [17, -29]], 3.4);
    w.path([[0, 0], [-13, 5], [-25, 0], [-34, -5]], 2.8); w.path([[-1, -13], [-10, -24], [-17, -31]], 2.4); w.path([[0, 0], [12, 1], [23, 9]], 2.6);
    w.pool(31, 14, 5.4); w.pool(35.5, 10.5, 3.8); w.pool(28, 18.5, 3); w.stream([[32, 16], [34, 25], [40, 33], [47, 41]], 2.8);
    // 风车：叶片是独立零件，每帧转
    const mill = w.addProp('mill', 21.5, -33.5, { rot: -0.35, scale: 1.1 });
    if (mill) {
      const sail = w.addProp('sail', mill.x, mill.z, { ghost: true, scale: 1.1 }), a = -0.35; let spin = 0;
      P.set(mill.x + Math.sin(a) * 2.35, 5.85, mill.z + Math.cos(a) * 2.35); const px = P.x, pz = P.z; Q.setFromAxisAngle(Y, a);
      w.tick.push((dt) => { if (!sail.alive) return; spin += dt * 0.9; sail.batch.setMatrix(sail.i, sail.m.compose(P.set(px, 5.85, pz), R.copy(Q0).multiply(Q.setFromAxisAngle(Z, spin)), S.setScalar(1.1))); });
      const Q0 = Q.clone(); mill.onCut = (p, dir) => { if (sail.alive) w.cutProp(sail, dir, { quiet: true }); };
    }
    w.ring('barrel', 21.5, -33.5, 4.2, 5, { a0: 0.9, arc: 2.2, pad: 0.05 }); w.row('fence', 10, -36, 14, -41, 4); w.row('fence', 28, -26, 34, -27, 4);
    // 哥布林营地
    for (const [x, z, r] of [[-37, -12, 0.9], [-40.5, -2, 1.5], [-33, 5.5, 2.2], [-19, -36.5, 0.4], [-28.5, -31, 0.7]]) w.addProp('hut', x, z, { rot: r, scale: 1 });
    w.ring('fence', -34, -3, 13.5, 9, { a0: 3.4, arc: 2.6, pad: 0.05 }); w.ring('fence', -22, -31, 11, 8, { a0: 2.6, arc: 2.2, pad: 0.05 });
    for (const [x, z] of [[-33.5, -9.5], [-37, 2], [-24, -28.5], [-15.5, -33]]) w.grove('barrel', x, z, 1.7, 3, { pad: 0.02 });
    // 林地：成片分布，留出中央战场与视线
    for (const [x, z, r, n] of [[33, -14, 8, 11], [12, -40, 6, 8], [40, 0, 5, 6], [-14, 24, 7, 10], [-30, 27, 7, 9], [16, 33, 7, 10], [-44, 12, 4, 4], [-6, -42, 5, 6], [20, 22, 4, 5], [-20, -14, 4, 5]]) { const o = tint(); w.grove('tree', x, z, r, n, o); }
    w.scatter('tree', 9, { r0: 13, clump: 2, spread: 3 });
    for (const [x, z, r, n] of [[24, -17, 4, 3], [-15, 14, 3, 2], [8, 23, 3, 2], [-28, -18, 4, 3], [38, 20, 4, 3], [2, -33, 4, 3], [-8, 40, 4, 3], [-24, 14, 3, 2]]) w.grove('rock', x, z, r, n);
    w.scatter('fence', 6, { r0: 10, clump: 3, spread: 2.4 }); w.scatter('bush', 24, { r0: 6, clump: 3, spread: 2.6 }); w.scatter('barrel', 5, { r0: 9 });
    w.grove('flower', 8, 11, 4, 7); w.grove('flower', -10, -7, 4, 7); w.grove('flower', 27, 21, 5, 8); w.scatter('flower', 12, { r0: 8, clump: 2, spread: 1.8 });
    // 花田
    w.addFlora({ n: 760, shape: 'flower', c0: 0x3d9e3f, c2: 0xffe14a, colors: [0xff7ab8, 0xffffff, 0xff9a5e, 0xc79aff], h: 1, patch: [[9, 12, 5], [-11, -7, 5], [27, 22, 6], [-6, 30, 6], [15, -14, 5], [36, 4, 5], [-26, 20, 5]] });
  },
};
